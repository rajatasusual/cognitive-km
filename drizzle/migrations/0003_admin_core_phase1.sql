-- ===== Profiles =====
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL DEFAULT '',
  full_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deactivated')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "People read their own profile" ON public.profiles FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));

-- ===== Tenants =====
CREATE TABLE public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  tenant_type text NOT NULL DEFAULT '',
  industry text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT '',
  region text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','suspended','archived')),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  governance jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz
);
GRANT ALL ON public.tenants TO service_role;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

-- ===== RBAC =====
CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  scope text NOT NULL CHECK (scope IN ('platform','tenant')),
  is_system boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.permissions (
  key text PRIMARY KEY,
  category text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('platform','tenant')),
  description text NOT NULL DEFAULT ''
);
CREATE TABLE public.role_permissions (
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES public.permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_key)
);
CREATE INDEX role_permissions_permission_idx ON public.role_permissions (permission_key);

CREATE TABLE public.business_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'business_unit' CHECK (kind IN ('business_unit','service_line','department','capability','geography')),
  parent_id uuid REFERENCES public.business_units(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX business_units_tenant_idx ON public.business_units (tenant_id, name);
CREATE INDEX business_units_parent_idx ON public.business_units (parent_id);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deactivated')),
  designation text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  business_unit_id uuid REFERENCES public.business_units(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX user_roles_one_per_scope ON public.user_roles (user_id, COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX user_roles_tenant_idx ON public.user_roles (tenant_id);
CREATE INDEX user_roles_role_idx ON public.user_roles (role_id);
CREATE INDEX user_roles_bu_idx ON public.user_roles (business_unit_id);

CREATE TABLE public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE RESTRICT,
  email text NOT NULL CHECK (email = lower(email)),
  full_name text NOT NULL DEFAULT '',
  designation text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked')),
  invited_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);
CREATE UNIQUE INDEX invitations_one_pending ON public.invitations (email, COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE status = 'pending';
CREATE INDEX invitations_tenant_idx ON public.invitations (tenant_id);
CREATE INDEX invitations_role_idx ON public.invitations (role_id);

-- ===== Teams, programmes, engagements, repositories =====
CREATE TABLE public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  lead_id uuid,
  business_unit_id uuid REFERENCES public.business_units(id) ON DELETE SET NULL,
  service_line text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teams_tenant_idx ON public.teams (tenant_id, name);
CREATE INDEX teams_bu_idx ON public.teams (business_unit_id);

CREATE TABLE public.team_members (
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX team_members_user_idx ON public.team_members (user_id);
CREATE INDEX team_members_tenant_idx ON public.team_members (tenant_id);

CREATE TABLE public.programmes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  name text NOT NULL,
  code text NOT NULL,
  client text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  sponsor text NOT NULL DEFAULT '',
  manager_id uuid,
  start_date date,
  end_date date,
  classification text NOT NULL DEFAULT 'Internal',
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','on_hold','completed','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE public.engagements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  programme_id uuid REFERENCES public.programmes(id) ON DELETE SET NULL,
  name text NOT NULL,
  code text NOT NULL,
  client text NOT NULL DEFAULT '',
  partner text NOT NULL DEFAULT '',
  manager_id uuid,
  start_date date,
  end_date date,
  industry text NOT NULL DEFAULT '',
  service_line text NOT NULL DEFAULT '',
  engagement_type text NOT NULL DEFAULT '',
  theme text NOT NULL DEFAULT '',
  classification text NOT NULL DEFAULT 'Internal',
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','on_hold','closed','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);
CREATE INDEX engagements_programme_idx ON public.engagements (programme_id);

CREATE TABLE public.engagement_teams (
  engagement_id uuid NOT NULL REFERENCES public.engagements(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  PRIMARY KEY (engagement_id, team_id)
);
CREATE INDEX engagement_teams_team_idx ON public.engagement_teams (team_id);
CREATE INDEX engagement_teams_tenant_idx ON public.engagement_teams (tenant_id);

CREATE TABLE public.repositories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  programme_id uuid REFERENCES public.programmes(id) ON DELETE SET NULL,
  engagement_id uuid REFERENCES public.engagements(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  purpose text NOT NULL DEFAULT '',
  owner_id uuid,
  classification text NOT NULL DEFAULT 'Internal',
  retention_policy text NOT NULL DEFAULT '',
  review_months integer NOT NULL DEFAULT 12 CHECK (review_months BETWEEN 1 AND 120),
  approval_required boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX repositories_tenant_idx ON public.repositories (tenant_id, name);
CREATE INDEX repositories_programme_idx ON public.repositories (programme_id);
CREATE INDEX repositories_engagement_idx ON public.repositories (engagement_id);

-- ===== Audit =====
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  actor_id uuid,
  actor_email text NOT NULL DEFAULT '',
  actor_role text NOT NULL DEFAULT '',
  tenant_id uuid,
  tenant_name text NOT NULL DEFAULT '',
  target_type text NOT NULL DEFAULT '',
  target_id text NOT NULL DEFAULT '',
  target_label text NOT NULL DEFAULT '',
  action text NOT NULL DEFAULT '',
  previous_value jsonb,
  new_value jsonb,
  outcome text NOT NULL DEFAULT 'success' CHECK (outcome IN ('success','denied','failed')),
  ip text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON public.audit_logs (created_at DESC, id);
CREATE INDEX audit_logs_tenant_idx ON public.audit_logs (tenant_id, created_at DESC);

GRANT ALL ON public.roles, public.permissions, public.role_permissions, public.user_roles, public.invitations,
  public.business_units, public.teams, public.team_members, public.programmes, public.engagements,
  public.engagement_teams, public.repositories TO service_role;
GRANT SELECT, INSERT ON public.audit_logs TO service_role;

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engagements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engagement_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repositories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Audit records cannot be changed or removed';
END $$;
CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_immutable();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.audit_logs_immutable();

-- A role assignment must match its role's scope.
CREATE FUNCTION public.validate_user_role() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE s text;
BEGIN
  SELECT scope INTO s FROM public.roles WHERE id = NEW.role_id;
  IF s = 'platform' AND NEW.tenant_id IS NOT NULL THEN
    RAISE EXCEPTION 'A platform role cannot be assigned inside an organisation';
  ELSIF s = 'tenant' AND NEW.tenant_id IS NULL THEN
    RAISE EXCEPTION 'An organisation role needs an organisation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER user_roles_scope BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.validate_user_role();
CREATE TRIGGER invitations_scope BEFORE INSERT OR UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.validate_user_role();

-- ===== Permission evaluation (deny by default) =====
CREATE FUNCTION public.has_permission(_perm text, _tenant uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id AND r.status = 'active'
    JOIN public.role_permissions rp ON rp.role_id = r.id AND rp.permission_key = _perm
    LEFT JOIN public.tenants t ON t.id = ur.tenant_id
    LEFT JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.status = 'active'
      AND COALESCE(p.status, 'active') = 'active'
      AND ((r.scope = 'platform' AND ur.tenant_id IS NULL)
        OR (r.scope = 'tenant' AND _tenant IS NOT NULL AND ur.tenant_id = _tenant AND t.status = 'active'))
  )
$$;
REVOKE EXECUTE ON FUNCTION public.has_permission(text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(text, uuid) TO authenticated, service_role;

-- Suspended accounts and members of suspended organisations lose ordinary access.
CREATE FUNCTION public.account_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT status = 'active' FROM public.profiles WHERE id = (SELECT auth.uid())), true)
    AND (
      NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (SELECT auth.uid()))
      OR EXISTS (
        SELECT 1 FROM public.user_roles ur
        LEFT JOIN public.tenants t ON t.id = ur.tenant_id
        WHERE ur.user_id = (SELECT auth.uid()) AND ur.status = 'active'
          AND (ur.tenant_id IS NULL OR t.status IN ('active','draft'))
      )
    )
$$;
REVOKE EXECUTE ON FUNCTION public.account_active() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.account_active() TO authenticated, service_role;

CREATE POLICY "Active accounts only" ON public.sources AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));
CREATE POLICY "Active accounts only" ON public.knowledge_objects AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));
CREATE POLICY "Active accounts only" ON public.relationships AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));
CREATE POLICY "Active accounts only" ON public.knowledge_events AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));
CREATE POLICY "Active accounts only" ON public.inquiries AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.account_active()));

-- ===== Server-only directory and metric functions =====
CREATE FUNCTION public.admin_list_users(_tenant uuid, _search text, _status text, _role uuid, _limit int, _offset int)
RETURNS TABLE (user_id uuid, email text, full_name text, account_status text, created_at timestamptz,
  last_sign_in_at timestamptz, provider text, mfa boolean, memberships jsonb, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH base AS (
    SELECT u.id, COALESCE(u.email, '')::text AS email, COALESCE(p.full_name, '') AS full_name,
      COALESCE(p.status, 'active') AS account_status, u.created_at, u.last_sign_in_at,
      COALESCE(u.raw_app_meta_data->>'provider', '') AS provider,
      EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified') AS mfa,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', ur.id, 'tenant_id', ur.tenant_id, 'tenant_name', COALESCE(t.name, 'Platform'),
          'role_id', r.id, 'role_key', r.key, 'role_name', r.name, 'status', ur.status,
          'designation', ur.designation, 'department', ur.department) ORDER BY t.name NULLS FIRST)
        FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
        LEFT JOIN public.tenants t ON t.id = ur.tenant_id
        WHERE ur.user_id = u.id AND (_tenant IS NULL OR ur.tenant_id = _tenant)
          AND (_role IS NULL OR ur.role_id = _role)
          AND (_tenant IS NULL OR _status = '' OR ur.status = _status)
      ), '[]'::jsonb) AS memberships
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
  ), filtered AS (
    SELECT * FROM base b
    WHERE ((_tenant IS NULL AND _role IS NULL) OR jsonb_array_length(b.memberships) > 0)
      AND (_tenant IS NOT NULL OR _status = '' OR b.account_status = _status)
      AND (_search = '' OR b.email ILIKE '%' || _search || '%' OR b.full_name ILIKE '%' || _search || '%')
  )
  SELECT f.id, f.email, f.full_name, f.account_status, f.created_at, f.last_sign_in_at, f.provider, f.mfa, f.memberships,
    (SELECT count(*) FROM filtered)
  FROM filtered f ORDER BY f.email, f.id LIMIT _limit OFFSET _offset
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_users(uuid, text, text, uuid, int, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users(uuid, text, text, uuid, int, int) TO service_role;

CREATE FUNCTION public.admin_list_tenants(_search text, _status text, _limit int, _offset int)
RETURNS TABLE (id uuid, name text, slug text, tenant_type text, industry text, region text, status text,
  created_at timestamptz, primary_admin text, users bigint, engagements bigint, repositories bigint,
  last_activity timestamptz, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH filtered AS (
    SELECT t.* FROM public.tenants t
    WHERE (_status = '' OR t.status = _status)
      AND (_search = '' OR t.name ILIKE '%' || _search || '%' OR t.slug ILIKE '%' || _search || '%')
  )
  SELECT f.id, f.name, f.slug, f.tenant_type, f.industry, f.region, f.status, f.created_at,
    COALESCE((SELECT COALESCE(NULLIF(p.full_name, ''), u.email::text) FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id AND r.key = 'admin'
      JOIN auth.users u ON u.id = ur.user_id LEFT JOIN public.profiles p ON p.id = u.id
      WHERE ur.tenant_id = f.id AND ur.status = 'active' ORDER BY ur.created_at LIMIT 1),
     (SELECT i.email || ' (invited)' FROM public.invitations i JOIN public.roles r ON r.id = i.role_id AND r.key = 'admin'
      WHERE i.tenant_id = f.id AND i.status = 'pending' ORDER BY i.created_at LIMIT 1), ''),
    (SELECT count(*) FROM public.user_roles ur WHERE ur.tenant_id = f.id),
    (SELECT count(*) FROM public.engagements e WHERE e.tenant_id = f.id),
    (SELECT count(*) FROM public.repositories r WHERE r.tenant_id = f.id),
    (SELECT max(a.created_at) FROM public.audit_logs a WHERE a.tenant_id = f.id),
    (SELECT count(*) FROM filtered)
  FROM filtered f ORDER BY f.name, f.id LIMIT _limit OFFSET _offset
$$;
REVOKE EXECUTE ON FUNCTION public.admin_list_tenants(text, text, int, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_tenants(text, text, int, int) TO service_role;

CREATE FUNCTION public.admin_platform_metrics() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'tenants', (SELECT count(*) FROM public.tenants),
    'tenants_active', (SELECT count(*) FROM public.tenants WHERE status = 'active'),
    'tenants_suspended', (SELECT count(*) FROM public.tenants WHERE status = 'suspended'),
    'tenants_draft', (SELECT count(*) FROM public.tenants WHERE status = 'draft'),
    'users', (SELECT count(*) FROM auth.users),
    'users_active_30d', (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '30 days'),
    'users_suspended', (SELECT count(*) FROM public.profiles WHERE status <> 'active'),
    'invitations_pending', (SELECT count(*) FROM public.invitations WHERE status = 'pending'),
    'programmes', (SELECT count(*) FROM public.programmes),
    'engagements', (SELECT count(*) FROM public.engagements),
    'repositories', (SELECT count(*) FROM public.repositories),
    'knowledge_items', (SELECT count(*) FROM public.knowledge_objects),
    'sources', (SELECT count(*) FROM public.sources),
    'ai_interactions', (SELECT count(*) FROM public.knowledge_events WHERE actor = 'model'),
    'denied_30d', (SELECT count(*) FROM public.audit_logs WHERE outcome = 'denied' AND created_at > now() - interval '30 days'),
    'admin_changes_30d', (SELECT count(*) FROM public.audit_logs WHERE outcome = 'success' AND created_at > now() - interval '30 days')
  )
$$;
REVOKE EXECUTE ON FUNCTION public.admin_platform_metrics() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_platform_metrics() TO service_role;

CREATE FUNCTION public.admin_tenant_metrics(_tenant uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'users', (SELECT count(*) FROM public.user_roles WHERE tenant_id = _tenant),
    'users_active', (SELECT count(*) FROM public.user_roles WHERE tenant_id = _tenant AND status = 'active'),
    'invitations_pending', (SELECT count(*) FROM public.invitations WHERE tenant_id = _tenant AND status = 'pending'),
    'teams', (SELECT count(*) FROM public.teams WHERE tenant_id = _tenant AND status = 'active'),
    'programmes', (SELECT count(*) FROM public.programmes WHERE tenant_id = _tenant),
    'engagements', (SELECT count(*) FROM public.engagements WHERE tenant_id = _tenant),
    'engagements_active', (SELECT count(*) FROM public.engagements WHERE tenant_id = _tenant AND status = 'active'),
    'engagements_closing', (SELECT count(*) FROM public.engagements WHERE tenant_id = _tenant AND status = 'active' AND end_date <= current_date + 30),
    'engagements_without_repository', (SELECT count(*) FROM public.engagements e WHERE e.tenant_id = _tenant AND e.status IN ('active','closed')
        AND NOT EXISTS (SELECT 1 FROM public.repositories r WHERE r.engagement_id = e.id)),
    'engagements_by_status', COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT status, count(*) AS n FROM public.engagements WHERE tenant_id = _tenant GROUP BY status) s), '{}'::jsonb),
    'repositories', (SELECT count(*) FROM public.repositories WHERE tenant_id = _tenant AND status = 'active'),
    'repositories_without_owner', (SELECT count(*) FROM public.repositories WHERE tenant_id = _tenant AND status = 'active' AND owner_id IS NULL)
  )
$$;
REVOKE EXECUTE ON FUNCTION public.admin_tenant_metrics(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_tenant_metrics(uuid) TO service_role;

-- ===== Starting permissions and roles =====
INSERT INTO public.permissions (key, category, scope, description) VALUES
  ('tenant.view.platform','Tenant','platform','See all organisations and platform figures'),
  ('tenant.create.platform','Tenant','platform','Create an organisation'),
  ('tenant.update.platform','Tenant','platform','Edit an organisation and assign its Admins'),
  ('tenant.suspend.platform','Tenant','platform','Suspend or reactivate an organisation'),
  ('tenant.archive.platform','Tenant','platform','Archive an organisation'),
  ('user.view.platform','User','platform','See people across all organisations'),
  ('user.manage.platform','User','platform','Activate, suspend or deactivate any account'),
  ('role.view.platform','Role','platform','See roles and their permissions'),
  ('role.manage.platform','Role','platform','Create roles and change their permissions'),
  ('audit.view.platform','Audit','platform','See the platform-wide audit trail'),
  ('audit.export.platform','Audit','platform','Export the platform-wide audit trail'),
  ('dashboard.view.tenant','Governance','tenant','See the organisation dashboard'),
  ('user.view.tenant','User','tenant','See people in the organisation'),
  ('user.manage.tenant','User','tenant','Invite, edit, suspend and deactivate people in the organisation'),
  ('role.assign.tenant','Role','tenant','Assign organisation roles'),
  ('organisation.manage.tenant','Governance','tenant','Manage business units and structure'),
  ('team.view.tenant','User','tenant','See teams'),
  ('team.manage.tenant','User','tenant','Create and manage teams and their members'),
  ('programme.view.tenant','Engagement','tenant','See programmes'),
  ('programme.manage.tenant','Engagement','tenant','Create and manage programmes'),
  ('engagement.view.tenant','Engagement','tenant','See engagements'),
  ('engagement.manage.tenant','Engagement','tenant','Create, edit, close and archive engagements'),
  ('repository.view.tenant','Repository','tenant','See repositories'),
  ('repository.manage.tenant','Repository','tenant','Create, configure and archive repositories'),
  ('knowledge.view.tenant','Knowledge','tenant','Find and read knowledge'),
  ('knowledge.upload.tenant','Knowledge','tenant','Contribute knowledge'),
  ('knowledge.approve.tenant','Knowledge','tenant','Approve or reject knowledge'),
  ('audit.view.tenant','Audit','tenant','See the organisation audit trail'),
  ('audit.export.tenant','Audit','tenant','Export the organisation audit trail');

INSERT INTO public.roles (key, name, description, scope, is_system) VALUES
  ('super_user','Super User','Governs the whole platform. Has no automatic access to organisations'' knowledge.','platform',true),
  ('admin','Admin','Runs one organisation: people, teams, programmes, engagements and repositories.','tenant',true),
  ('knowledge_manager','Knowledge Manager','Looks after assigned repositories and approves knowledge.','tenant',true),
  ('engagement_manager','Engagement Manager','Manages assigned engagements and their repositories.','tenant',true),
  ('contributor','Contributor','Contributes knowledge.','tenant',true),
  ('consumer','Consumer','Finds and reads knowledge.','tenant',true),
  ('auditor','Auditor','Read-only access to governance and the audit trail.','tenant',true);

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, p.key FROM public.roles r JOIN public.permissions p ON
  (r.key = 'super_user' AND p.scope = 'platform')
  OR (r.key = 'admin' AND p.scope = 'tenant')
  OR (r.key = 'knowledge_manager' AND p.key IN ('dashboard.view.tenant','repository.view.tenant','repository.manage.tenant','knowledge.view.tenant','knowledge.upload.tenant','knowledge.approve.tenant','engagement.view.tenant','programme.view.tenant'))
  OR (r.key = 'engagement_manager' AND p.key IN ('dashboard.view.tenant','engagement.view.tenant','engagement.manage.tenant','programme.view.tenant','repository.view.tenant','repository.manage.tenant','team.view.tenant','knowledge.view.tenant','knowledge.upload.tenant'))
  OR (r.key = 'contributor' AND p.key IN ('knowledge.view.tenant','knowledge.upload.tenant'))
  OR (r.key = 'consumer' AND p.key IN ('knowledge.view.tenant'))
  OR (r.key = 'auditor' AND p.key IN ('dashboard.view.tenant','user.view.tenant','team.view.tenant','programme.view.tenant','engagement.view.tenant','repository.view.tenant','audit.view.tenant','audit.export.tenant'));

INSERT INTO public.profiles (id, email, full_name)
SELECT u.id, COALESCE(u.email, ''), COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')
FROM auth.users u ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role_id)
SELECT u.id, r.id FROM auth.users u, public.roles r WHERE lower(u.email) = 'krajat4@gmail.com' AND r.key = 'super_user';

INSERT INTO public.invitations (email, role_id)
SELECT 'krajat4@gmail.com', r.id FROM public.roles r
WHERE r.key = 'super_user' AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = 'krajat4@gmail.com');

INSERT INTO public.audit_logs (event_type, actor_email, actor_role, target_type, target_label, action, new_value)
VALUES ('role.assigned', 'system', 'Setup', 'user', 'krajat4@gmail.com', 'First Super User assigned at the owner''s request', '{"role":"Super User"}'::jsonb);