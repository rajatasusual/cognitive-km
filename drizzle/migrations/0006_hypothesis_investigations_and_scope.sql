CREATE TABLE public.hypothesis_investigations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  hypothesis_id uuid NOT NULL REFERENCES public.knowledge_objects(id) ON DELETE CASCADE,
  run_number integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  result jsonb,
  model text,
  error text,
  fingerprint text NOT NULL DEFAULT '',
  include_restricted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (hypothesis_id, run_number)
);
CREATE INDEX hypothesis_investigations_user_created_idx ON public.hypothesis_investigations (user_id, created_at DESC);
CREATE UNIQUE INDEX hypothesis_investigations_one_running_idx ON public.hypothesis_investigations (hypothesis_id) WHERE status = 'running';
GRANT SELECT, INSERT, UPDATE ON public.hypothesis_investigations TO authenticated;
GRANT ALL ON public.hypothesis_investigations TO service_role;
ALTER TABLE public.hypothesis_investigations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read their investigations" ON public.hypothesis_investigations FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Owners start their investigations" ON public.hypothesis_investigations FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Owners finish their investigations" ON public.hypothesis_investigations FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Active accounts only" ON public.hypothesis_investigations AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));

CREATE FUNCTION public.validate_hypothesis_investigation() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM public.knowledge_objects WHERE id = NEW.hypothesis_id AND user_id = NEW.user_id AND type = 'hypothesis') THEN
      RAISE EXCEPTION 'Only your own hypotheses can be investigated';
    END IF;
    IF NEW.status <> 'running' THEN RAISE EXCEPTION 'An investigation must start as running'; END IF;
    NEW.result := NULL;
    NEW.completed_at := NULL;
    NEW.created_at := now();
    SELECT COALESCE(MAX(run_number), 0) + 1 INTO NEW.run_number FROM public.hypothesis_investigations WHERE hypothesis_id = NEW.hypothesis_id;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'running' THEN RAISE EXCEPTION 'A finished investigation cannot be changed'; END IF;
  IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR NEW.hypothesis_id <> OLD.hypothesis_id OR NEW.run_number <> OLD.run_number
     OR NEW.created_at <> OLD.created_at OR NEW.fingerprint <> OLD.fingerprint THEN
    RAISE EXCEPTION 'Only the outcome of an investigation can be recorded';
  END IF;
  IF NEW.status NOT IN ('completed','failed') THEN RAISE EXCEPTION 'An investigation can only be completed or failed'; END IF;
  IF NEW.status = 'completed' AND NEW.result IS NULL THEN RAISE EXCEPTION 'A completed investigation needs its report'; END IF;
  IF NEW.status = 'failed' THEN NEW.result := NULL; END IF;
  NEW.completed_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER validate_hypothesis_investigation BEFORE INSERT OR UPDATE ON public.hypothesis_investigations FOR EACH ROW EXECUTE FUNCTION public.validate_hypothesis_investigation();

CREATE TABLE public.hypothesis_investigation_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  investigation_id uuid NOT NULL REFERENCES public.hypothesis_investigations(id) ON DELETE CASCADE,
  knowledge_object_id uuid NOT NULL REFERENCES public.knowledge_objects(id) ON DELETE CASCADE,
  stance text NOT NULL CHECK (stance IN ('supports','contradicts','qualifies','context')),
  relevance text NOT NULL CHECK (relevance IN ('direct','partial','weak')),
  origin_key text NOT NULL DEFAULT '',
  falsifier_index integer,
  rationale text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (investigation_id, knowledge_object_id)
);
CREATE INDEX hypothesis_investigation_evidence_object_idx ON public.hypothesis_investigation_evidence (knowledge_object_id);
CREATE INDEX hypothesis_investigation_evidence_user_idx ON public.hypothesis_investigation_evidence (user_id);
GRANT SELECT, INSERT ON public.hypothesis_investigation_evidence TO authenticated;
GRANT ALL ON public.hypothesis_investigation_evidence TO service_role;
ALTER TABLE public.hypothesis_investigation_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read their investigation evidence" ON public.hypothesis_investigation_evidence FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Owners record their investigation evidence" ON public.hypothesis_investigation_evidence FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Active accounts only" ON public.hypothesis_investigation_evidence AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));

CREATE FUNCTION public.validate_investigation_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.hypothesis_investigations WHERE id = NEW.investigation_id AND user_id = NEW.user_id AND status = 'running') THEN
    RAISE EXCEPTION 'Evidence can only be recorded while your investigation is running';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.knowledge_objects WHERE id = NEW.knowledge_object_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Assessed items must belong to the same person';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER validate_investigation_evidence BEFORE INSERT ON public.hypothesis_investigation_evidence FOR EACH ROW EXECUTE FUNCTION public.validate_investigation_evidence();

CREATE TABLE public.knowledge_scope_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  knowledge_object_id uuid NOT NULL REFERENCES public.knowledge_objects(id) ON DELETE CASCADE,
  version integer NOT NULL,
  scope_definition jsonb NOT NULL,
  rationale text NOT NULL DEFAULT '',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  superseded_at timestamptz,
  UNIQUE (knowledge_object_id, version)
);
CREATE UNIQUE INDEX knowledge_scope_definitions_current_idx ON public.knowledge_scope_definitions (knowledge_object_id) WHERE superseded_at IS NULL;
CREATE INDEX knowledge_scope_definitions_user_idx ON public.knowledge_scope_definitions (user_id);
GRANT SELECT ON public.knowledge_scope_definitions TO authenticated;
GRANT ALL ON public.knowledge_scope_definitions TO service_role;
ALTER TABLE public.knowledge_scope_definitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read their scope definitions" ON public.knowledge_scope_definitions FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Active accounts only" ON public.knowledge_scope_definitions AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));