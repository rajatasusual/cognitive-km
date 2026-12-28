CREATE FUNCTION public.guard_knowledge_event() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE o record;
BEGIN
  -- Entries written by the database's own checked functions and triggers run as their owner and are trusted.
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF NEW.event_type IN ('hypothesis_transitioned', 'evidence_status_changed', 'policy_exception_recorded',
       'scope_defined', 'scope_revised', 'approval_granted', 'approval_declined', 'approval_reset',
       'connection_assessed', 'contradiction_classified') THEN
    RAISE EXCEPTION 'That kind of history entry is recorded only when the change itself is made.' USING ERRCODE = 'KM001';
  END IF;
  IF NEW.actor NOT IN ('user', 'model') THEN
    RAISE EXCEPTION 'A history entry is made by a person or by the model.' USING ERRCODE = 'KM001';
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
$$;
CREATE TRIGGER guard_knowledge_event BEFORE INSERT ON public.knowledge_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_knowledge_event();

CREATE FUNCTION public.record_approval_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.knowledge_events (user_id, event_type, actor, object_id, object_title, previous_state, resulting_state)
  VALUES (NEW.user_id,
    CASE NEW.institutional_status WHEN 'approved' THEN 'approval_granted' WHEN 'declined' THEN 'approval_declined' ELSE 'approval_reset' END,
    'user', NEW.id, NEW.title, OLD.institutional_status, NEW.institutional_status);
  RETURN NULL;
END;
$$;
CREATE TRIGGER record_approval_event AFTER UPDATE ON public.knowledge_objects
  FOR EACH ROW WHEN (OLD.institutional_status IS DISTINCT FROM NEW.institutional_status)
  EXECUTE FUNCTION public.record_approval_event();

CREATE FUNCTION public.record_connection_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text;
BEGIN
  SELECT k.title INTO t FROM public.knowledge_objects k WHERE k.id = NEW.source_object_id;
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.knowledge_events (user_id, event_type, actor, object_id, object_title, previous_state, resulting_state, note)
    VALUES (NEW.user_id, 'connection_assessed', 'user', NEW.source_object_id, COALESCE(t, ''), OLD.status, NEW.status, NEW.type);
  END IF;
  IF OLD.contradiction_type IS DISTINCT FROM NEW.contradiction_type AND NEW.contradiction_type IS NOT NULL THEN
    INSERT INTO public.knowledge_events (user_id, event_type, actor, object_id, object_title, resulting_state, note)
    VALUES (NEW.user_id, 'contradiction_classified', 'user', NEW.source_object_id, COALESCE(t, ''), NEW.contradiction_type, NEW.type);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER record_connection_event AFTER UPDATE ON public.relationships
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.contradiction_type IS DISTINCT FROM NEW.contradiction_type)
  EXECUTE FUNCTION public.record_connection_event();

REVOKE ALL ON FUNCTION public.guard_knowledge_event(), public.record_approval_event(), public.record_connection_event() FROM PUBLIC, anon, authenticated;