CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

ALTER TABLE public.knowledge_objects
  ADD COLUMN embedding extensions.vector;
CREATE INDEX knowledge_objects_embedding_hnsw_idx
  ON public.knowledge_objects
  USING hnsw (embedding extensions.vector_cosine_ops);

ALTER TABLE public.knowledge_events RENAME TO knowledge_events_legacy;
ALTER TABLE public.audit_logs RENAME TO audit_logs_legacy;

CREATE TABLE public.knowledge_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  event_type text NOT NULL,
  actor text NOT NULL DEFAULT 'user',
  object_id uuid,
  object_title text,
  previous_state text,
  resulting_state text,
  note text NOT NULL DEFAULT '',
  model text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE public.audit_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  actor_id uuid,
  actor_email text NOT NULL DEFAULT '',
  actor_role text NOT NULL DEFAULT '',
  tenant_id uuid,
  tenant_name text NOT NULL DEFAULT '',
  target_type text NOT NULL DEFAULT '',
  target_id text NOT NULL DEFAULT '',
  target_label text NOT NULL DEFAULT '',
  action text NOT NULL DEFAULT '',
  previous_value jsonb,
  new_value jsonb,
  outcome text NOT NULL DEFAULT 'success' CHECK (outcome IN ('success','denied','failed')),
  ip text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

DO $$
DECLARE
  target record;
  partition_month timestamp without time zone;
  partition_name text;
  child record;
BEGIN
  FOR target IN
    SELECT *
    FROM (VALUES
      ('knowledge_events'::text, 'knowledge_events_legacy'::text),
      ('audit_logs'::text, 'audit_logs_legacy'::text)
    ) AS targets(parent_name, legacy_name)
  LOOP
    FOR partition_month IN EXECUTE format(
      'SELECT month_start FROM (
         SELECT DISTINCT date_trunc(''month'', created_at AT TIME ZONE ''UTC'') AS month_start FROM public.%I
         UNION
         SELECT date_trunc(''month'', now() AT TIME ZONE ''UTC'')
         UNION
         SELECT date_trunc(''month'', now() AT TIME ZONE ''UTC'') + interval ''1 month''
       ) months ORDER BY month_start',
      target.legacy_name
    )
    LOOP
      partition_name := format('%s_p%s', target.parent_name, to_char(partition_month, 'YYYY_MM'));
      EXECUTE format(
        'CREATE TABLE public.%I PARTITION OF public.%I FOR VALUES FROM (%L::timestamptz) TO (%L::timestamptz)',
        partition_name,
        target.parent_name,
        to_char(partition_month, 'YYYY-MM-DD HH24:MI:SS') || '+00',
        to_char(partition_month + interval '1 month', 'YYYY-MM-DD HH24:MI:SS') || '+00'
      );
    END LOOP;

    EXECUTE format(
      'CREATE TABLE public.%I PARTITION OF public.%I DEFAULT',
      target.parent_name || '_default',
      target.parent_name
    );
  END LOOP;

  FOR child IN
    SELECT child_table.relname AS table_name
    FROM pg_inherits inheritance
    JOIN pg_class parent_table ON parent_table.oid = inheritance.inhparent
    JOIN pg_namespace parent_schema ON parent_schema.oid = parent_table.relnamespace
    JOIN pg_class child_table ON child_table.oid = inheritance.inhrelid
    WHERE parent_schema.nspname = 'public'
      AND parent_table.relname IN ('knowledge_events', 'audit_logs')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', child.table_name);
  END LOOP;
END;
$$;

INSERT INTO public.knowledge_events (
  id, user_id, event_type, actor, object_id, object_title, previous_state,
  resulting_state, note, model, created_at
)
SELECT
  id, user_id, event_type, actor, object_id, object_title, previous_state,
  resulting_state, note, model, created_at
FROM public.knowledge_events_legacy;

INSERT INTO public.audit_logs (
  id, event_type, actor_id, actor_email, actor_role, tenant_id, tenant_name,
  target_type, target_id, target_label, action, previous_value, new_value,
  outcome, ip, created_at
)
SELECT
  id, event_type, actor_id, actor_email, actor_role, tenant_id, tenant_name,
  target_type, target_id, target_label, action, previous_value, new_value,
  outcome, ip, created_at
FROM public.audit_logs_legacy;

DO $$
DECLARE
  old_count bigint;
  new_count bigint;
BEGIN
  SELECT count(*) INTO old_count FROM public.knowledge_events_legacy;
  SELECT count(*) INTO new_count FROM public.knowledge_events;
  IF old_count <> new_count THEN
    RAISE EXCEPTION 'knowledge_events partition copy count mismatch: % old, % new', old_count, new_count;
  END IF;

  SELECT count(*) INTO old_count FROM public.audit_logs_legacy;
  SELECT count(*) INTO new_count FROM public.audit_logs;
  IF old_count <> new_count THEN
    RAISE EXCEPTION 'audit_logs partition copy count mismatch: % old, % new', old_count, new_count;
  END IF;
END;
$$;

DROP TABLE public.knowledge_events_legacy;
DROP TABLE public.audit_logs_legacy;

CREATE INDEX knowledge_events_user_created_idx
  ON public.knowledge_events (user_id, created_at DESC);
CREATE INDEX knowledge_events_object_idx
  ON public.knowledge_events (object_id);
CREATE INDEX audit_logs_created_idx
  ON public.audit_logs (created_at DESC, id);
CREATE INDEX audit_logs_tenant_idx
  ON public.audit_logs (tenant_id, created_at DESC);

ALTER TABLE public.knowledge_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read their history" ON public.knowledge_events FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Owners add to their history" ON public.knowledge_events FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Active accounts only" ON public.knowledge_events AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.account_active()));
CREATE TRIGGER guard_knowledge_event BEFORE INSERT ON public.knowledge_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_knowledge_event();
CREATE FUNCTION public.knowledge_events_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Knowledge history cannot be changed or removed';
END $$;
CREATE TRIGGER knowledge_events_no_change BEFORE UPDATE OR DELETE ON public.knowledge_events
  FOR EACH ROW EXECUTE FUNCTION public.knowledge_events_immutable();
CREATE TRIGGER knowledge_events_no_truncate BEFORE TRUNCATE ON public.knowledge_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.knowledge_events_immutable();
REVOKE ALL ON public.knowledge_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.knowledge_events TO authenticated;
GRANT SELECT, INSERT ON public.knowledge_events TO service_role;
REVOKE ALL ON FUNCTION public.knowledge_events_immutable() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_immutable();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.audit_logs_immutable();
REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.audit_logs TO service_role;
REVOKE ALL ON FUNCTION public.audit_logs_immutable() FROM PUBLIC, anon, authenticated;
