CREATE FUNCTION public.validate_knowledge_object() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE allowed text[];
BEGIN
IF NEW.source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.sources WHERE id = NEW.source_id AND user_id = NEW.user_id) THEN
RAISE EXCEPTION 'Source must belong to the same person';
END IF;
IF TG_OP = 'INSERT' AND NEW.origin IN ('generated','extracted') THEN
IF NEW.type = 'hypothesis' AND NEW.epistemic_status <> 'proposed' THEN RAISE EXCEPTION 'Generated hypotheses must start proposed'; END IF;
IF NEW.type <> 'hypothesis' AND NEW.epistemic_status <> 'unverified' THEN RAISE EXCEPTION 'Generated knowledge must start unverified'; END IF;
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
CREATE TRIGGER validate_knowledge_object BEFORE INSERT OR UPDATE ON public.knowledge_objects FOR EACH ROW EXECUTE FUNCTION public.validate_knowledge_object();
CREATE FUNCTION public.validate_knowledge_relationship() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
IF NEW.source_object_id = NEW.target_object_id THEN RAISE EXCEPTION 'An item cannot connect to itself'; END IF;
IF NOT EXISTS (SELECT 1 FROM public.knowledge_objects WHERE id = NEW.source_object_id AND user_id = NEW.user_id) OR NOT EXISTS (SELECT 1 FROM public.knowledge_objects WHERE id = NEW.target_object_id AND user_id = NEW.user_id) THEN RAISE EXCEPTION 'Connected items must belong to the same person'; END IF;
IF NEW.type = 'contradicts' AND NEW.status = 'supported' AND NEW.contradiction_type IS NULL THEN RAISE EXCEPTION 'Classify a contradiction before confirming it'; END IF;
IF TG_OP = 'INSERT' AND NEW.origin = 'generated' AND NEW.status <> 'candidate' THEN RAISE EXCEPTION 'Generated connections must start as candidates'; END IF;
RETURN NEW;
END;
$$;
CREATE TRIGGER validate_knowledge_relationship BEFORE INSERT OR UPDATE ON public.relationships FOR EACH ROW EXECUTE FUNCTION public.validate_knowledge_relationship();