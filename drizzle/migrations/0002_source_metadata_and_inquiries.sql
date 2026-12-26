ALTER TABLE public.sources
  ADD COLUMN document_date date,
  ADD COLUMN source_family text,
  ADD COLUMN scope text,
  ADD COLUMN classification text,
  ADD COLUMN owner text,
  ADD COLUMN file_name text,
  ADD COLUMN notes text NOT NULL DEFAULT '',
  ADD COLUMN is_reference boolean NOT NULL DEFAULT false;

ALTER TABLE public.knowledge_objects ADD COLUMN occurred_on date;

CREATE TABLE public.inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  question text NOT NULL,
  answer jsonb NOT NULL DEFAULT '{}'::jsonb,
  model text,
  include_restricted boolean NOT NULL DEFAULT false,
  excluded_restricted integer NOT NULL DEFAULT 0,
  proposals_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inquiries_user_created_idx ON public.inquiries (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inquiries TO authenticated;
GRANT ALL ON public.inquiries TO service_role;
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their questions" ON public.inquiries FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));