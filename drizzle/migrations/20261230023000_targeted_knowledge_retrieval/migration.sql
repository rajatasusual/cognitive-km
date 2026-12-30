CREATE INDEX IF NOT EXISTS knowledge_objects_user_status_updated_idx
  ON public.knowledge_objects (user_id, epistemic_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS knowledge_objects_user_occurred_idx
  ON public.knowledge_objects (user_id, occurred_on DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS knowledge_objects_search_idx
  ON public.knowledge_objects
  USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content, '')));
CREATE INDEX IF NOT EXISTS relationships_source_status_idx
  ON public.relationships (source_object_id, status);
CREATE INDEX IF NOT EXISTS relationships_target_status_idx
  ON public.relationships (target_object_id, status);

CREATE OR REPLACE FUNCTION public.search_knowledge_candidates(_query text, _limit integer DEFAULT 400)
RETURNS TABLE(id uuid, rank real)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT o.id,
         ts_rank(
           to_tsvector('english', coalesce(o.title, '') || ' ' || coalesce(o.content, '')),
           plainto_tsquery('english', _query)
         )::real AS rank
  FROM public.knowledge_objects o
  WHERE o.user_id = (select auth.uid())
    AND to_tsvector('english', coalesce(o.title, '') || ' ' || coalesce(o.content, ''))
      @@ plainto_tsquery('english', _query)
  ORDER BY rank DESC, o.updated_at DESC, o.id
  LIMIT greatest(1, least(coalesce(_limit, 400), 400));
$$;

CREATE OR REPLACE FUNCTION public.knowledge_neighborhood(
  _seed uuid,
  _max_depth integer DEFAULT 2,
  _limit integer DEFAULT 70
)
RETURNS TABLE(id uuid, depth integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH RECURSIVE walk(id, depth) AS (
    SELECT o.id, 0
    FROM public.knowledge_objects o
    WHERE o.id = _seed
      AND o.user_id = (select auth.uid())
    UNION
    SELECT CASE
             WHEN r.source_object_id = walk.id THEN r.target_object_id
             ELSE r.source_object_id
           END,
           walk.depth + 1
    FROM walk
    JOIN public.relationships r
      ON r.source_object_id = walk.id OR r.target_object_id = walk.id
    WHERE walk.depth < greatest(1, least(coalesce(_max_depth, 2), 2))
      AND r.status <> 'rejected'
      AND r.user_id = (select auth.uid())
  ),
  bounded AS (
    SELECT walk.id, min(walk.depth) AS depth
    FROM walk
    WHERE walk.id <> _seed
    GROUP BY walk.id
  )
  SELECT b.id, b.depth
  FROM bounded b
  ORDER BY b.depth, b.id
  LIMIT greatest(1, least(coalesce(_limit, 70), 70));
$$;
