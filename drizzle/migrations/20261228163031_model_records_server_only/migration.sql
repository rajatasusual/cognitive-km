CREATE OR REPLACE FUNCTION public.guard_knowledge_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE o record;
BEGIN
  -- Entries written by the database's own checked functions and triggers run as their owner and are trusted.
  IF current_user NOT IN ('authenticated', 'anon', 'service_role') THEN RETURN NEW; END IF;
  IF NEW.event_type IN ('hypothesis_transitioned', 'evidence_status_changed', 'policy_exception_recorded',
       'scope_defined', 'scope_revised', 'approval_granted', 'approval_declined', 'approval_reset',
       'connection_assessed', 'contradiction_classified') THEN
    RAISE EXCEPTION 'That kind of history entry is recorded only when the change itself is made.' USING ERRCODE = 'KM001';
  END IF;
  IF current_user = 'service_role' THEN
    -- Only the server, which ran the model, may attribute an entry to it.
    IF NEW.actor IS DISTINCT FROM 'user' AND NEW.actor IS DISTINCT FROM 'model' THEN
      RAISE EXCEPTION 'A history entry is made by a person or by the model.' USING ERRCODE = 'KM001';
    END IF;
    IF NEW.actor IS DISTINCT FROM 'model' THEN NEW.model := NULL; END IF;
  ELSE
    -- A person's own session can only ever speak for that person.
    IF current_user = 'anon' OR auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Sign in before adding a history entry.' USING ERRCODE = 'KM001';
    END IF;
    NEW.user_id := auth.uid();
    NEW.actor := 'user';
    NEW.model := NULL;
  END IF;
  NEW.created_at := now();
  NEW.previous_state := NULL;
  IF NEW.object_id IS NULL THEN
    NEW.resulting_state := NULL;
    RETURN NEW;
  END IF;
  SELECT k.title, k.epistemic_status INTO o FROM public.knowledge_objects k
    WHERE k.id = NEW.object_id AND k.user_id = NEW.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A history entry must be about one of your own items.' USING ERRCODE = 'KM001';
  END IF;
  NEW.object_title := o.title;
  IF NEW.resulting_state IS NOT NULL THEN
    IF NEW.event_type IN ('connection_created', 'connection_inferred') THEN
      IF NOT EXISTS (SELECT 1 FROM public.relationships r WHERE r.source_object_id = NEW.object_id
          AND r.user_id = NEW.user_id AND r.status = NEW.resulting_state) THEN
        RAISE EXCEPTION 'That connection does not exist in that state.' USING ERRCODE = 'KM001';
      END IF;
    ELSE
      NEW.resulting_state := o.epistemic_status;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS "Owners start their investigations" ON public.hypothesis_investigations;
DROP POLICY IF EXISTS "Owners finish their investigations" ON public.hypothesis_investigations;
DROP POLICY IF EXISTS "Owners record their investigation evidence" ON public.hypothesis_investigation_evidence;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.hypothesis_investigations FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.hypothesis_investigation_evidence FROM authenticated, anon;
-- The core migration granted service_role ALL; revoke that first so the following
-- grants actually limit it to the operations used by the server writer.
REVOKE ALL ON public.hypothesis_investigations, public.hypothesis_investigation_evidence FROM service_role;
GRANT SELECT, INSERT, UPDATE ON public.hypothesis_investigations TO service_role;
GRANT SELECT, INSERT ON public.hypothesis_investigation_evidence TO service_role;
