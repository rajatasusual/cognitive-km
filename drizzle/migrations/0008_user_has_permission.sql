CREATE FUNCTION public.user_has_permission(_user uuid, _perm text, _tenant uuid DEFAULT NULL::uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id AND r.status = 'active'
    JOIN public.role_permissions rp ON rp.role_id = r.id AND rp.permission_key = _perm
    LEFT JOIN public.tenants t ON t.id = ur.tenant_id
    LEFT JOIN public.profiles p ON p.id = ur.user_id
    WHERE _user IS NOT NULL
      AND ur.user_id = _user
      AND ur.status = 'active'
      AND COALESCE(p.status, 'active') = 'active'
      AND ((r.scope = 'platform' AND ur.tenant_id IS NULL)
        OR (r.scope = 'tenant' AND _tenant IS NOT NULL AND ur.tenant_id = _tenant AND t.status = 'active'))
  )
$$;

COMMENT ON FUNCTION public.user_has_permission(uuid, text, uuid) IS
  'Server-only twin of has_permission for a named person; used to re-check an inviter when an invitation is taken up.';

REVOKE ALL ON FUNCTION public.user_has_permission(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_permission(uuid, text, uuid) TO service_role;