CREATE OR REPLACE FUNCTION public.knowledge_objects_for_ids(_ids uuid[])
RETURNS TABLE(
  id uuid,
  type text,
  title text,
  content text,
  origin text,
  epistemic_status text,
  institutional_status text,
  source_id uuid,
  occurred_on date,
  details jsonb,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT o.id, o.type, o.title, o.content, o.origin, o.epistemic_status,
         o.institutional_status, o.source_id, o.occurred_on, o.details, o.updated_at
  FROM public.knowledge_objects o
  WHERE o.id = ANY(_ids)
    AND o.user_id = (select auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.knowledge_sources_for_ids(_ids uuid[])
RETURNS TABLE(
  id uuid,
  title text,
  document_date date,
  source_family text,
  scope text,
  classification text,
  reference_code text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT s.id, s.title, s.document_date, s.source_family, s.scope, s.classification, s.reference_code
  FROM public.sources s
  WHERE s.id = ANY(_ids)
    AND s.user_id = (select auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.knowledge_relationships_for_objects(_ids uuid[])
RETURNS TABLE(
  source_object_id uuid,
  target_object_id uuid,
  type text,
  status text,
  contradiction_type text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT r.source_object_id, r.target_object_id, r.type, r.status, r.contradiction_type
  FROM public.relationships r
  WHERE (r.source_object_id = ANY(_ids) OR r.target_object_id = ANY(_ids))
    AND r.user_id = (select auth.uid())
  ORDER BY r.created_at DESC, r.id
  LIMIT 4000;
$$;

REVOKE ALL ON FUNCTION public.knowledge_objects_for_ids(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_sources_for_ids(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_relationships_for_objects(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_objects_for_ids(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.knowledge_sources_for_ids(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.knowledge_relationships_for_objects(uuid[]) TO authenticated;
