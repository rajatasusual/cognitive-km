REVOKE ALL ON public.tenants, public.roles, public.permissions, public.role_permissions, public.user_roles, public.invitations,
  public.business_units, public.teams, public.team_members, public.programmes, public.engagements, public.engagement_teams,
  public.repositories, public.audit_logs FROM anon, authenticated;
REVOKE ALL ON public.profiles FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM service_role;