ALTER TABLE public.hypothesis_investigations
  ADD COLUMN investigation_scope text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.validate_hypothesis_investigation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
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
     OR NEW.created_at <> OLD.created_at OR NEW.fingerprint <> OLD.fingerprint
     OR NEW.model IS DISTINCT FROM OLD.model OR NEW.include_restricted IS DISTINCT FROM OLD.include_restricted
     OR NEW.investigation_scope IS DISTINCT FROM OLD.investigation_scope THEN
    RAISE EXCEPTION 'Only the outcome of an investigation can be recorded';
  END IF;
  IF NEW.status NOT IN ('completed','failed') THEN RAISE EXCEPTION 'An investigation can only be completed or failed'; END IF;
  IF NEW.status = 'completed' AND NEW.result IS NULL THEN RAISE EXCEPTION 'A completed investigation needs its report'; END IF;
  IF NEW.status = 'failed' THEN NEW.result := NULL; END IF;
  NEW.completed_at := now();
  RETURN NEW;
END;
$$;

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
tok AS (
  SELECT ev.id, ev.user_id, btrim(t.part, E' .\t\r\n') AS ref
  FROM ev CROSS JOIN LATERAL regexp_split_to_table(ev.cites, '[;,\n]') AS t(part)
  WHERE btrim(t.part, E' .\t\r\n') <> ''
),
named AS (
  SELECT tok.id,
    CASE WHEN btrim(COALESCE(cs.source_family, '')) <> '' THEN 'family:' || lower(btrim(cs.source_family))
         ELSE 'source:' || cs.id::text END AS k
  FROM tok JOIN public.sources cs
    ON cs.user_id = tok.user_id AND lower(btrim(cs.reference_code)) = tok.ref
  WHERE btrim(COALESCE(cs.source_family, '')) <> '' OR btrim(COALESCE(cs.reference_code, '')) <> ''
),
sup AS (
  SELECT id, k FROM named
  UNION
  SELECT ev.id,
    CASE WHEN btrim(COALESCE(s.source_family, '')) <> '' THEN 'family:' || lower(btrim(s.source_family))
         ELSE 'source:' || s.id::text END
  FROM ev JOIN public.sources s ON s.id = ev.source_id AND s.user_id = ev.user_id
  WHERE (btrim(COALESCE(s.source_family, '')) <> '' OR btrim(COALESCE(s.reference_code, '')) <> '')
    AND NOT EXISTS (SELECT 1 FROM tok WHERE tok.id = ev.id)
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

CREATE OR REPLACE FUNCTION public.guard_hypothesis_terms_during_investigation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.type = 'hypothesis'
     AND (NEW.title IS DISTINCT FROM OLD.title
       OR NEW.content IS DISTINCT FROM OLD.content
       OR (NEW.details->'mechanism') IS DISTINCT FROM (OLD.details->'mechanism')
       OR (NEW.details->'assumptions') IS DISTINCT FROM (OLD.details->'assumptions')
       OR (NEW.details->'falsifiers') IS DISTINCT FROM (OLD.details->'falsifiers'))
     AND EXISTS (
       SELECT 1 FROM public.hypothesis_investigations
       WHERE hypothesis_id = OLD.id AND status = 'running'
     ) THEN
    RAISE EXCEPTION 'Hypothesis terms cannot be edited while an investigation is running.'
      USING ERRCODE = 'KM409';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_hypothesis_terms_during_investigation
  BEFORE UPDATE OF title, content, details ON public.knowledge_objects
  FOR EACH ROW EXECUTE FUNCTION public.guard_hypothesis_terms_during_investigation();

CREATE OR REPLACE FUNCTION public.guard_report_dependent_hypothesis_decisions()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.type = 'hypothesis'
     AND NEW.epistemic_status IS DISTINCT FROM OLD.epistemic_status
     AND NEW.epistemic_status IN ('supported','contested')
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'A current investigation is required for this decision.'
      USING ERRCODE = 'KM409';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_report_dependent_hypothesis_decisions
  BEFORE UPDATE OF epistemic_status ON public.knowledge_objects
  FOR EACH ROW EXECUTE FUNCTION public.guard_report_dependent_hypothesis_decisions();

CREATE FUNCTION public.transition_hypothesis_current(
  _id uuid, _user_id uuid, _expected text, _target text, _current_fingerprint text,
  _rationale text DEFAULT '', _exception text DEFAULT '', _investigation uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := _user_id;
  h public.knowledge_objects%ROWTYPE;
  allowed text[];
  why text := btrim(COALESCE(_rationale, ''));
  exc text := btrim(COALESCE(_exception, ''));
  origins integer := 0;
  latest jsonb;
  latest_fingerprint text;
  latest_id uuid;
  run integer;
  used_exception boolean := false;
  problems text[] := ARRAY[]::text[];
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501'; END IF;
  IF uid IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501'; END IF;
  IF _target NOT IN ('supported','contested') THEN
    RAISE EXCEPTION 'That step requires the ordinary hypothesis transition.' USING ERRCODE = 'KM001';
  END IF;
  SELECT * INTO h FROM public.knowledge_objects WHERE id = _id AND user_id = uid FOR UPDATE;
  IF NOT FOUND OR h.type <> 'hypothesis' THEN RAISE EXCEPTION 'That hypothesis was not found.' USING ERRCODE = 'KM404'; END IF;
  IF h.epistemic_status <> _expected THEN
    RAISE EXCEPTION 'This hypothesis was changed elsewhere. Reload it and decide again.' USING ERRCODE = 'KM409';
  END IF;
  allowed := CASE h.epistemic_status
    WHEN 'under_investigation' THEN ARRAY['supported','contested']
    WHEN 'supported' THEN ARRAY['contested']
    ELSE ARRAY[]::text[] END;
  IF NOT _target = ANY(allowed) THEN
    RAISE EXCEPTION 'That step is not allowed from the current status.' USING ERRCODE = 'KM001';
  END IF;

  SELECT id, run_number, result, fingerprint
    INTO latest_id, run, latest, latest_fingerprint
    FROM public.hypothesis_investigations
    WHERE hypothesis_id = _id AND status = 'completed'
    ORDER BY run_number DESC LIMIT 1;
  IF latest_id IS NULL OR _current_fingerprint IS NULL OR latest_fingerprint IS DISTINCT FROM _current_fingerprint THEN
    RAISE EXCEPTION 'The latest investigation is stale. Run it again before deciding.' USING ERRCODE = 'KM409';
  END IF;
  IF _investigation IS NOT NULL AND _investigation <> latest_id THEN
    RAISE EXCEPTION 'Only the latest investigation can support this decision.' USING ERRCODE = 'KM409';
  END IF;

  IF _target = 'supported' THEN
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
  ELSE
    IF public.independent_origin_count(_id, 'oppose') = 0
       AND (CASE WHEN jsonb_typeof(latest->'opposing_evidence'->'item_ids') = 'array' THEN jsonb_array_length(latest->'opposing_evidence'->'item_ids') ELSE 0 END) = 0 THEN
      problems := problems || 'Confirm a contradicting connection first, or run an investigation that finds opposing evidence.'::text;
    END IF;
    IF length(why) < 3 THEN problems := problems || 'Give a reason for this decision.'::text; END IF;
  END IF;
  IF array_length(problems, 1) > 0 THEN
    RAISE EXCEPTION '%', array_to_string(problems, ' ') USING ERRCODE = 'KM001';
  END IF;

  why := btrim(why || format(' (after investigation run %s)', run));
  UPDATE public.knowledge_objects SET epistemic_status = _target, updated_at = now() WHERE id = _id;
  INSERT INTO public.knowledge_events (user_id, event_type, object_id, object_title, previous_state, resulting_state, note)
    VALUES (uid, 'hypothesis_transitioned', _id, h.title, h.epistemic_status, _target, why);
  IF used_exception THEN
    INSERT INTO public.knowledge_events (user_id, event_type, object_id, object_title, resulting_state, note)
      VALUES (uid, 'policy_exception_recorded', _id, h.title, _target, exc);
  END IF;
  RETURN jsonb_build_object('status', _target, 'exception_used', used_exception, 'independent_origins', origins);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.transition_hypothesis_current(uuid, uuid, text, text, text, text, text, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_hypothesis_current(uuid, uuid, text, text, text, text, text, uuid) TO service_role;
