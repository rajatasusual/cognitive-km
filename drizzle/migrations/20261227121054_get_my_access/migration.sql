CREATE FUNCTION public.get_my_access() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT (SELECT auth.uid()) AS id
  ), acct AS (
    SELECT COALESCE((SELECT p.status FROM public.profiles p WHERE p.id = (SELECT id FROM me)), 'active') AS status
  ), mine AS (
    SELECT ur.status, ur.tenant_id, r.id AS role_id, r.name AS role_name, r.status AS role_status,
      t.name AS tenant_name, t.status AS tenant_status
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    LEFT JOIN public.tenants t ON t.id = ur.tenant_id
    WHERE ur.user_id = (SELECT id FROM me)
  ), verdict AS (
    SELECT CASE
      WHEN (SELECT status FROM acct) <> 'active' THEN 'account'
      WHEN EXISTS (SELECT 1 FROM mine)
        AND NOT EXISTS (SELECT 1 FROM mine m WHERE m.status = 'active'
          AND (m.tenant_id IS NULL OR m.tenant_status IN ('active', 'draft'))) THEN 'organisation'
      ELSE NULL END AS blocked
  )
  SELECT jsonb_build_object(
    'blocked', v.blocked,
    'platform', CASE WHEN v.blocked IS NOT NULL THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(DISTINCT rp.permission_key)
      FROM mine m JOIN public.role_permissions rp ON rp.role_id = m.role_id
      WHERE m.tenant_id IS NULL AND m.status = 'active' AND m.role_status = 'active'), '[]'::jsonb) END,
    'tenants', CASE WHEN v.blocked IS NOT NULL THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.tenant_id, 'name', m.tenant_name, 'role', m.role_name,
        'permissions', COALESCE((SELECT jsonb_agg(rp.permission_key ORDER BY rp.permission_key)
          FROM public.role_permissions rp WHERE rp.role_id = m.role_id), '[]'::jsonb)
      ) ORDER BY m.tenant_name, m.tenant_id)
      FROM mine m
      WHERE m.tenant_id IS NOT NULL AND m.tenant_status = 'active'
        AND m.status = 'active' AND m.role_status = 'active'), '[]'::jsonb) END
  )
  FROM verdict v
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_access() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_access() TO authenticated, service_role;