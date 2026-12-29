CREATE TABLE public.sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL,
  kind text NOT NULL DEFAULT 'document',
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sources_user_created_idx ON public.sources (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sources TO authenticated;
GRANT ALL ON public.sources TO service_role;
ALTER TABLE public.sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their sources" ON public.sources FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE TABLE public.knowledge_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  type text NOT NULL,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  context text NOT NULL DEFAULT '',
  origin text NOT NULL DEFAULT 'human',
  source_id uuid REFERENCES public.sources(id) ON DELETE SET NULL,
  source_excerpt text,
  epistemic_status text NOT NULL DEFAULT 'unverified',
  institutional_status text NOT NULL DEFAULT 'not_reviewed',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX knowledge_objects_user_created_idx ON public.knowledge_objects (user_id, created_at DESC);
CREATE INDEX knowledge_objects_source_idx ON public.knowledge_objects (source_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.knowledge_objects TO authenticated;
GRANT ALL ON public.knowledge_objects TO service_role;
ALTER TABLE public.knowledge_objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their knowledge" ON public.knowledge_objects FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE TABLE public.relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  source_object_id uuid NOT NULL REFERENCES public.knowledge_objects(id) ON DELETE CASCADE,
  target_object_id uuid NOT NULL REFERENCES public.knowledge_objects(id) ON DELETE CASCADE,
  type text NOT NULL,
  origin text NOT NULL DEFAULT 'human',
  status text NOT NULL DEFAULT 'candidate',
  contradiction_type text,
  rationale text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX relationships_user_created_idx ON public.relationships (user_id, created_at DESC);
CREATE INDEX relationships_source_object_idx ON public.relationships (source_object_id);
CREATE INDEX relationships_target_object_idx ON public.relationships (target_object_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.relationships TO authenticated;
GRANT ALL ON public.relationships TO service_role;
ALTER TABLE public.relationships ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their connections" ON public.relationships FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE TABLE public.knowledge_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  event_type text NOT NULL,
  actor text NOT NULL DEFAULT 'user',
  object_id uuid,
  object_title text,
  previous_state text,
  resulting_state text,
  note text NOT NULL DEFAULT '',
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX knowledge_events_user_created_idx ON public.knowledge_events (user_id, created_at DESC);
CREATE INDEX knowledge_events_object_idx ON public.knowledge_events (object_id);
GRANT SELECT, INSERT ON public.knowledge_events TO authenticated;
GRANT ALL ON public.knowledge_events TO service_role;
ALTER TABLE public.knowledge_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read their history" ON public.knowledge_events FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Owners add to their history" ON public.knowledge_events FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));