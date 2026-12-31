DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.knowledge_objects
    WHERE embedding IS NOT NULL
      AND extensions.vector_dims(embedding) <> 1536
  ) THEN
    RAISE EXCEPTION 'Existing knowledge embeddings must be 1536-dimensional before this migration';
  END IF;
END;
$$;

ALTER TABLE public.knowledge_objects
  ALTER COLUMN embedding TYPE extensions.vector(1536)
  USING embedding::extensions.vector(1536);

CREATE INDEX knowledge_objects_embedding_hnsw_idx
  ON public.knowledge_objects
  USING hnsw (embedding extensions.vector_cosine_ops)
  WHERE embedding IS NOT NULL;

CREATE OR REPLACE FUNCTION public.search_knowledge_semantic(
  _embedding extensions.vector(1536),
  _limit integer DEFAULT 20
)
RETURNS TABLE(id uuid, similarity real)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
SET hnsw.ef_search = 100
AS $$
  SELECT o.id,
         (1 - (o.embedding <=> _embedding))::real AS similarity
  FROM public.knowledge_objects o
  WHERE o.user_id = (select auth.uid())
    AND o.embedding IS NOT NULL
  ORDER BY o.embedding <=> _embedding
  LIMIT greatest(1, least(coalesce(_limit, 20), 100));
$$;

CREATE OR REPLACE FUNCTION public.set_knowledge_embeddings(_entries jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, extensions
AS $$
DECLARE
  changed integer;
BEGIN
  IF _entries IS NULL OR jsonb_typeof(_entries) <> 'array' THEN
    RAISE EXCEPTION 'Expected an array of at most 100 knowledge embeddings';
  END IF;

  IF jsonb_array_length(_entries) > 100 THEN
    RAISE EXCEPTION 'Expected at most 100 knowledge embeddings';
  END IF;

  WITH entries AS (
    SELECT id, embedding::extensions.vector(1536) AS embedding
    FROM jsonb_to_recordset(_entries) AS row_data(id uuid, embedding text)
  )
  UPDATE public.knowledge_objects AS o
  SET embedding = entries.embedding
  FROM entries
  WHERE o.id = entries.id
    AND o.embedding IS NULL
    AND (
      o.user_id = (select auth.uid())
      OR (select auth.role()) = 'service_role'
    );

  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END;
$$;

REVOKE ALL ON FUNCTION public.search_knowledge_semantic(extensions.vector, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_knowledge_embeddings(jsonb) FROM PUBLIC, anon;
-- The earlier governance migration limits direct updates to an explicit column list.
-- Keep that restriction and allow this invoker RPC to write only the embedding column.
GRANT UPDATE (embedding) ON TABLE public.knowledge_objects TO authenticated;
GRANT USAGE ON SCHEMA extensions TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_knowledge_semantic(extensions.vector, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_knowledge_embeddings(jsonb) TO authenticated, service_role;
