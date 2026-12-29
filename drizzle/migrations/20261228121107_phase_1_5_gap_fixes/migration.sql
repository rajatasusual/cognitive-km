ALTER TABLE public.sources ADD COLUMN reference_code text;
COMMENT ON COLUMN public.sources.reference_code IS 'Identifier other documents use to name this source, such as its source register id.';
CREATE INDEX sources_user_reference_idx ON public.sources (user_id, lower(btrim(reference_code))) WHERE reference_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.independent_origin_count(_hypothesis uuid, _side text) RETURNS integer
LANGUAGE sql STABLE SET search_path = public AS $$
WITH RECURSIVE ev AS (
  SELECT DISTINCT o.id, o.user_id, o.source_id, lower(COALESCE(o.details->>'cites', '')) AS cites
  FROM public.relationships r
  JOIN public.knowledge_objects o ON o.id = CASE WHEN r.source_object_id = _hypothesis THEN r.target_object_id ELSE r.source_object_id END
  WHERE (r.source_object_id = _hypothesis OR r.target_object_id = _hypothesis)
    AND r.status IN ('assessed','supported')
    AND o.origin <> 'generated'
    AND CASE _side
      WHEN 'support' THEN (r.type = 'supports' AND r.target_object_id = _hypothesis) OR r.type = 'explains'
      WHEN 'oppose' THEN r.type = 'contradicts'
      ELSE false END
),
-- The sources an item says it repeats, one per row.
tok AS (
  SELECT ev.id, ev.user_id, btrim(t.part, E' .\t\r\n') AS ref
  FROM ev CROSS JOIN LATERAL regexp_split_to_table(ev.cites, '[;,\n]') AS t(part)
),
-- A named source the person holds gives its own origin; an identifier nobody holds is an origin of its own.
named AS (
  SELECT tok.id,
    CASE WHEN btrim(COALESCE(cs.source_family, '')) <> '' THEN 'family:' || lower(btrim(cs.source_family))
         ELSE 'source:' || cs.id::text END AS k
  FROM tok JOIN public.sources cs ON cs.user_id = tok.user_id AND lower(btrim(cs.reference_code)) = tok.ref
  WHERE tok.ref <> ''
  UNION
  SELECT tok.id, 'cited:' || tok.ref
  FROM tok
  WHERE tok.ref ~ '^[a-z]{1,12}[- ]?[0-9]{1,6}[a-z]?$'
    AND NOT EXISTS (SELECT 1 FROM public.sources cs WHERE cs.user_id = tok.user_id AND lower(btrim(cs.reference_code)) = tok.ref)
),
sup AS (
  SELECT id, k FROM named
  UNION
  SELECT ev.id,
    CASE WHEN s.id IS NULL THEN 'item:' || ev.id::text
         WHEN btrim(COALESCE(s.source_family, '')) <> '' THEN 'family:' || lower(btrim(s.source_family))
         ELSE 'source:' || s.id::text END
  FROM ev LEFT JOIN public.sources s ON s.id = ev.source_id
  WHERE NOT EXISTS (SELECT 1 FROM named n WHERE n.id = ev.id)
),
edges AS (
  SELECT a.k AS ka, b.k AS kb FROM sup a JOIN sup b ON a.id = b.id AND a.k <> b.k
  UNION
  SELECT a.k, b.k FROM public.relationships d
    JOIN sup a ON a.id = d.source_object_id JOIN sup b ON b.id = d.target_object_id
    WHERE d.type = 'derived_from' AND d.status <> 'rejected'
  UNION
  SELECT b.k, a.k FROM public.relationships d
    JOIN sup a ON a.id = d.source_object_id JOIN sup b ON b.id = d.target_object_id
    WHERE d.type = 'derived_from' AND d.status <> 'rejected'
),
reach AS (
  SELECT k, k AS r FROM sup
  UNION
  SELECT reach.k, e.kb FROM reach JOIN edges e ON e.ka = reach.r
)
SELECT count(DISTINCT m)::integer FROM (SELECT k, min(r) AS m FROM reach GROUP BY k) x;
$$;

CREATE OR REPLACE FUNCTION public.validate_knowledge_object() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE allowed text[];
BEGIN
IF NEW.source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.sources WHERE id = NEW.source_id AND user_id = NEW.user_id) THEN
RAISE EXCEPTION 'Source must belong to the same person';
END IF;
IF TG_OP = 'INSERT' THEN
IF NEW.type = 'hypothesis' AND NEW.epistemic_status <> 'proposed' THEN RAISE EXCEPTION 'A hypothesis must start proposed'; END IF;
IF NEW.type <> 'hypothesis' AND NEW.origin IN ('generated','extracted') AND NEW.epistemic_status <> 'unverified' THEN RAISE EXCEPTION 'Generated knowledge must start unverified'; END IF;
-- A hypothesis a person did not write must arrive ready to be tested.
IF NEW.type = 'hypothesis' AND NEW.origin IN ('generated','extracted') AND (
  btrim(COALESCE(NEW.details->>'mechanism', '')) = ''
  OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(NEW.details->'falsifiers') = 'array' THEN NEW.details->'falsifiers' ELSE '[]'::jsonb END) f
    WHERE btrim(f) <> ''
  )
) THEN
  RAISE EXCEPTION 'An extracted or generated hypothesis needs a mechanism and at least one thing that would prove it wrong.' USING ERRCODE = 'KM001';
END IF;
END IF;
IF TG_OP = 'UPDATE' AND NEW.type <> OLD.type AND (OLD.type = 'hypothesis' OR NEW.type = 'hypothesis') THEN
RAISE EXCEPTION 'An item cannot be turned into or out of a hypothesis';
END IF;
-- A settled hypothesis keeps the terms it was judged on.
IF TG_OP = 'UPDATE' AND OLD.type = 'hypothesis'
   AND OLD.epistemic_status IN ('supported','accepted_within_scope','rejected','superseded','archived')
   AND (NEW.title IS DISTINCT FROM OLD.title
     OR NEW.content IS DISTINCT FROM OLD.content
     OR (NEW.details->'mechanism') IS DISTINCT FROM (OLD.details->'mechanism')
     OR (NEW.details->'assumptions') IS DISTINCT FROM (OLD.details->'assumptions')
     OR (NEW.details->'falsifiers') IS DISTINCT FROM (OLD.details->'falsifiers')) THEN
  RAISE EXCEPTION 'A settled hypothesis keeps the terms it was judged on. Reopen it or mark it contested to change them.' USING ERRCODE = 'KM001';
END IF;
IF TG_OP = 'UPDATE' AND OLD.type = 'hypothesis' AND NEW.epistemic_status <> OLD.epistemic_status THEN
allowed := CASE OLD.epistemic_status
WHEN 'proposed' THEN ARRAY['under_investigation','archived']
WHEN 'under_investigation' THEN ARRAY['supported','contested','unresolved','rejected']
WHEN 'supported' THEN ARRAY['accepted_within_scope','contested']
WHEN 'accepted_within_scope' THEN ARRAY['superseded','contested']
WHEN 'contested' THEN ARRAY['under_investigation']
WHEN 'unresolved' THEN ARRAY['under_investigation','superseded']
WHEN 'rejected' THEN ARRAY['reopened']
WHEN 'reopened' THEN ARRAY['under_investigation']
ELSE ARRAY[]::text[] END;
IF NOT NEW.epistemic_status = ANY(allowed) THEN RAISE EXCEPTION 'Invalid hypothesis state transition'; END IF;
END IF;
RETURN NEW;
END;
$$;