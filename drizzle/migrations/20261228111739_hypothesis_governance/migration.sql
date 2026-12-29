CREATE OR REPLACE FUNCTION public.validate_knowledge_object() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE allowed text[];
BEGIN
IF NEW.source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.sources WHERE id = NEW.source_id AND user_id = NEW.user_id) THEN
RAISE EXCEPTION 'Source must belong to the same person';
END IF;
IF TG_OP = 'INSERT' THEN
IF NEW.type = 'hypothesis' AND NEW.epistemic_status <> 'proposed' THEN RAISE EXCEPTION 'A hypothesis must start proposed'; END IF;
IF NEW.type <> 'hypothesis' AND NEW.origin IN ('generated','extracted') AND NEW.epistemic_status <> 'unverified' THEN RAISE EXCEPTION 'Generated knowledge must start unverified'; END IF;
END IF;
IF TG_OP = 'UPDATE' AND NEW.type <> OLD.type AND (OLD.type = 'hypothesis' OR NEW.type = 'hypothesis') THEN
RAISE EXCEPTION 'An item cannot be turned into or out of a hypothesis';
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

REVOKE UPDATE ON public.knowledge_objects FROM authenticated;
GRANT UPDATE (type, title, content, context, source_id, source_excerpt, institutional_status, details, updated_at, occurred_on) ON public.knowledge_objects TO authenticated;

CREATE FUNCTION public.independent_origin_count(_hypothesis uuid, _side text) RETURNS integer
LANGUAGE sql STABLE SET search_path = public AS $$
WITH RECURSIVE sup AS (
  SELECT DISTINCT o.id,
    CASE WHEN s.id IS NULL THEN 'item:' || o.id::text
         WHEN btrim(COALESCE(s.source_family, '')) <> '' THEN 'family:' || lower(btrim(s.source_family))
         ELSE 'source:' || s.id::text END AS k
  FROM public.relationships r
  JOIN public.knowledge_objects o ON o.id = CASE WHEN r.source_object_id = _hypothesis THEN r.target_object_id ELSE r.source_object_id END
  LEFT JOIN public.sources s ON s.id = o.source_id
  WHERE (r.source_object_id = _hypothesis OR r.target_object_id = _hypothesis)
    AND r.status IN ('assessed','supported')
    AND o.origin <> 'generated'
    AND CASE _side
      WHEN 'support' THEN (r.type = 'supports' AND r.target_object_id = _hypothesis) OR r.type = 'explains'
      WHEN 'oppose' THEN r.type = 'contradicts'
      ELSE false END
),
edges AS (
  SELECT a.k AS ka, b.k AS kb FROM public.relationships d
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
REVOKE EXECUTE ON FUNCTION public.independent_origin_count(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.independent_origin_count(uuid, text) TO authenticated, service_role;

CREATE FUNCTION public.transition_hypothesis(
  _id uuid, _expected text, _target text, _rationale text DEFAULT '', _scope jsonb DEFAULT NULL,
  _investigation uuid DEFAULT NULL, _exception text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  h public.knowledge_objects%ROWTYPE;
  allowed text[];
  why text := btrim(COALESCE(_rationale, ''));
  exc text := btrim(COALESCE(_exception, ''));
  origins integer := 0;
  latest jsonb;
  run integer;
  used_exception boolean := false;
  ver integer;
  problems text[] := ARRAY[]::text[];
BEGIN
  IF uid IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501'; END IF;
  SELECT * INTO h FROM public.knowledge_objects WHERE id = _id AND user_id = uid FOR UPDATE;
  IF NOT FOUND OR h.type <> 'hypothesis' THEN RAISE EXCEPTION 'That hypothesis was not found.' USING ERRCODE = 'KM404'; END IF;
  IF h.epistemic_status <> _expected THEN
    RAISE EXCEPTION 'This hypothesis was changed elsewhere. Reload it and decide again.' USING ERRCODE = 'KM409';
  END IF;
  allowed := CASE h.epistemic_status
    WHEN 'proposed' THEN ARRAY['under_investigation','archived']
    WHEN 'under_investigation' THEN ARRAY['supported','contested','unresolved','rejected']
    WHEN 'supported' THEN ARRAY['accepted_within_scope','contested']
    WHEN 'accepted_within_scope' THEN ARRAY['superseded','contested']
    WHEN 'contested' THEN ARRAY['under_investigation']
    WHEN 'unresolved' THEN ARRAY['under_investigation','superseded']
    WHEN 'rejected' THEN ARRAY['reopened']
    WHEN 'reopened' THEN ARRAY['under_investigation']
    ELSE ARRAY[]::text[] END;
  IF NOT _target = ANY(allowed) THEN
    RAISE EXCEPTION 'That step is not allowed from the current status.' USING ERRCODE = 'KM001';
  END IF;

  SELECT result INTO latest FROM public.hypothesis_investigations
    WHERE hypothesis_id = _id AND status = 'completed' ORDER BY run_number DESC LIMIT 1;

  IF _target = 'under_investigation' THEN
    IF btrim(COALESCE(h.details->>'mechanism', '')) = '' THEN
      problems := problems || 'Record the proposed mechanism first.'::text;
    END IF;
    IF (CASE WHEN jsonb_typeof(h.details->'falsifiers') = 'array' THEN jsonb_array_length(h.details->'falsifiers') ELSE 0 END) = 0 THEN
      problems := problems || 'Record at least one thing that would prove it wrong.'::text;
    END IF;
  ELSIF _target = 'supported' THEN
    origins := public.independent_origin_count(_id, 'support');
    IF origins < 2 THEN
      problems := problems || format('Confirmed support comes from %s independent origin%s; two are needed.', origins, CASE WHEN origins = 1 THEN '' ELSE 's' END);
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(latest->'falsifier_results') = 'array' THEN latest->'falsifier_results' ELSE '[]'::jsonb END) f
      WHERE f->>'status' = 'triggered'
    ) THEN
      problems := problems || 'The latest investigation found that something which would prove it wrong has happened.'::text;
    END IF;
    IF array_length(problems, 1) > 0 AND length(exc) >= 10 THEN
      used_exception := true;
      problems := ARRAY[]::text[];
    END IF;
  ELSIF _target = 'contested' THEN
    IF public.independent_origin_count(_id, 'oppose') = 0
       AND (CASE WHEN jsonb_typeof(latest->'opposing_evidence'->'item_ids') = 'array' THEN jsonb_array_length(latest->'opposing_evidence'->'item_ids') ELSE 0 END) = 0 THEN
      problems := problems || 'Confirm a contradicting connection first, or run an investigation that finds opposing evidence.'::text;
    END IF;
  ELSIF _target = 'accepted_within_scope' THEN
    IF jsonb_typeof(_scope) IS DISTINCT FROM 'object' OR length(btrim(COALESCE(_scope->>'statement', ''))) < 10 THEN
      problems := problems || 'Describe the scope in which it holds.'::text;
    END IF;
  END IF;
  IF _target IN ('contested','unresolved','rejected','accepted_within_scope','reopened','superseded') AND length(why) < 3 THEN
    problems := problems || 'Give a reason for this decision.'::text;
  END IF;
  IF array_length(problems, 1) > 0 THEN
    RAISE EXCEPTION '%', array_to_string(problems, ' ') USING ERRCODE = 'KM001';
  END IF;

  IF _investigation IS NOT NULL THEN
    SELECT run_number INTO run FROM public.hypothesis_investigations WHERE id = _investigation AND hypothesis_id = _id AND status = 'completed';
    IF run IS NULL THEN RAISE EXCEPTION 'That investigation does not belong to this hypothesis.' USING ERRCODE = 'KM001'; END IF;
    why := btrim(why || format(' (after investigation run %s)', run));
  END IF;

  UPDATE public.knowledge_objects SET epistemic_status = _target, updated_at = now() WHERE id = _id;
  INSERT INTO public.knowledge_events (user_id, event_type, object_id, object_title, previous_state, resulting_state, note)
    VALUES (uid, 'hypothesis_transitioned', _id, h.title, h.epistemic_status, _target, why);
  IF used_exception THEN
    INSERT INTO public.knowledge_events (user_id, event_type, object_id, object_title, resulting_state, note)
      VALUES (uid, 'policy_exception_recorded', _id, h.title, _target, exc);
  END IF;
  IF _target = 'accepted_within_scope' THEN
    UPDATE public.knowledge_scope_definitions SET superseded_at = now() WHERE knowledge_object_id = _id AND superseded_at IS NULL;
    SELECT COALESCE(MAX(version), 0) + 1 INTO ver FROM public.knowledge_scope_definitions WHERE knowledge_object_id = _id;
    INSERT INTO public.knowledge_scope_definitions (user_id, knowledge_object_id, version, scope_definition, rationale, created_by)
      VALUES (uid, _id, ver, _scope, why, uid);
    INSERT INTO public.knowledge_events (user_id, event_type, object_id, object_title, resulting_state, note)
      VALUES (uid, 'scope_defined', _id, h.title, _target, format('Version %s: %s', ver, left(btrim(_scope->>'statement'), 300)));
  END IF;
  RETURN jsonb_build_object('status', _target, 'exception_used', used_exception, 'independent_origins', origins);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.transition_hypothesis(uuid, text, text, text, jsonb, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.transition_hypothesis(uuid, text, text, text, jsonb, uuid, text) TO authenticated, service_role;

CREATE FUNCTION public.revise_scope(_id uuid, _scope jsonb, _rationale text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  h public.knowledge_objects%ROWTYPE;
  why text := btrim(COALESCE(_rationale, ''));
  ver integer;
BEGIN
  IF uid IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501'; END IF;
  SELECT * INTO h FROM public.knowledge_objects WHERE id = _id AND user_id = uid FOR UPDATE;
  IF NOT FOUND OR h.type <> 'hypothesis' THEN RAISE EXCEPTION 'That hypothesis was not found.' USING ERRCODE = 'KM404'; END IF;
  IF h.epistemic_status <> 'accepted_within_scope' THEN
    RAISE EXCEPTION 'Scope can be revised only while the hypothesis is accepted within scope.' USING ERRCODE = 'KM001';
  END IF;
  IF jsonb_typeof(_scope) IS DISTINCT FROM 'object' OR length(btrim(COALESCE(_scope->>'statement', ''))) < 10 THEN
    RAISE EXCEPTION 'Describe the scope in which it holds.' USING ERRCODE = 'KM001';
  END IF;
  IF length(why) < 3 THEN RAISE EXCEPTION 'Give a reason for changing the scope.' USING ERRCODE = 'KM001'; END IF;
  UPDATE public.knowledge_scope_definitions SET superseded_at = now() WHERE knowledge_object_id = _id AND superseded_at IS NULL;
  SELECT COALESCE(MAX(version), 0) + 1 INTO ver FROM public.knowledge_scope_definitions WHERE knowledge_object_id = _id;
  INSERT INTO public.knowledge_scope_definitions (user_id, knowledge_object_id, version, scope_definition, rationale, created_by)
    VALUES (uid, _id, ver, _scope, why, uid);
  UPDATE public.knowledge_objects SET updated_at = now() WHERE id = _id;
  INSERT INTO public.knowledge_events (user_id, event_type, object_id, object_title, resulting_state, note)
    VALUES (uid, 'scope_revised', _id, h.title, h.epistemic_status, format('Version %s: %s', ver, why));
  RETURN jsonb_build_object('version', ver);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.revise_scope(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.revise_scope(uuid, jsonb, text) TO authenticated, service_role;

CREATE FUNCTION public.set_evidence_status(_id uuid, _expected text, _target text, _note text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  o public.knowledge_objects%ROWTYPE;
BEGIN
  IF uid IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM public.knowledge_objects WHERE id = _id AND user_id = uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item was not found.' USING ERRCODE = 'KM404'; END IF;
  IF o.type = 'hypothesis' THEN RAISE EXCEPTION 'A hypothesis changes status through its own checked steps.' USING ERRCODE = 'KM001'; END IF;
  IF o.epistemic_status <> _expected THEN
    RAISE EXCEPTION 'This item was changed elsewhere. Reload it and decide again.' USING ERRCODE = 'KM409';
  END IF;
  IF _target NOT IN ('unverified','supported','contested','superseded') OR _target = o.epistemic_status THEN
    RAISE EXCEPTION 'That status is not available for this item.' USING ERRCODE = 'KM001';
  END IF;
  UPDATE public.knowledge_objects SET epistemic_status = _target, updated_at = now() WHERE id = _id;
  INSERT INTO public.knowledge_events (user_id, event_type, object_id, object_title, previous_state, resulting_state, note)
    VALUES (uid, 'evidence_status_changed', _id, o.title, o.epistemic_status, _target, btrim(COALESCE(_note, '')));
  RETURN jsonb_build_object('status', _target);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_evidence_status(uuid, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_evidence_status(uuid, text, text, text) TO authenticated, service_role;