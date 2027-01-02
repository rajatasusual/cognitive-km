ALTER TABLE public.sources
  ADD COLUMN storage_path text,
  ADD COLUMN content_hash text,
  ADD COLUMN docling_json jsonb,
  ADD COLUMN parse_status text NOT NULL DEFAULT 'parsed'
    CHECK (parse_status IN ('pending', 'processing', 'parsed', 'failed')),
  ADD COLUMN parse_error text;

CREATE FUNCTION public.prevent_source_hash_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.content_hash IS NOT NULL AND NEW.content_hash IS DISTINCT FROM OLD.content_hash THEN
    RAISE EXCEPTION 'A source content hash cannot be changed once recorded';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sources_content_hash_immutable
  BEFORE UPDATE OF content_hash ON public.sources
  FOR EACH ROW EXECUTE FUNCTION public.prevent_source_hash_change();

CREATE TABLE public.source_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  page_number integer NOT NULL CHECK (page_number > 0),
  content text NOT NULL DEFAULT '',
  provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, page_number)
);

CREATE INDEX source_pages_user_source_idx ON public.source_pages (user_id, source_id, page_number);
GRANT SELECT, INSERT, DELETE ON public.source_pages TO authenticated;
GRANT ALL ON public.source_pages TO service_role;
ALTER TABLE public.source_pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their source pages" ON public.source_pages FOR ALL TO authenticated
  USING (
    user_id = (select auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sources s
      WHERE s.id = source_pages.source_id AND s.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    user_id = (select auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sources s
      WHERE s.id = source_pages.source_id AND s.user_id = (select auth.uid())
    )
  );
