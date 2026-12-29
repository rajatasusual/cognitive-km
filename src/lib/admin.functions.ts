import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { configuredProvider } from "./ai.server";
import {
  ENTITY_KEYS,
  MEMBER_STATUSES,
  PAGE_SIZE,
  SUPER_USER_REQUIRED,
  roleChangeRefusal,
  canAssignInTenant,
  canChangeTenantStatus,
  checkRecord,
  entityDef,
  isEmail,
  isSlug,
  normaliseEmail,
  permissionFitsRole,
  tenantDetailsSchema,
  tenantGovernanceSchema,
  tenantSettingsSchema,
  tenantStatusPermission,
  type Cell,
  type EntityKey,
  type Row,
  type TenantGovernance,
  type TenantSettings,
} from "./admin-rules";
import {
  Problem,
  addMember,
  attempt,
  audit,
  auditRows,
  db,
  directory,
  guard,
  holds,
  loadAccess,
  must,
  numbers,
  safeSearch,
  type AuditRow,
  type DirectoryUser,
} from "./admin.server";

const uuid = z.string().uuid();
const page = z.number().int().min(1).max(10000).default(1);
const text = (max: number) => z.string().trim().max(max);
const entityKey = z.enum(ENTITY_KEYS as [EntityKey, ...EntityKey[]]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null);

export const getMyAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadAccess(context));

// ---------------- Platform: dashboard ----------------

export const platformDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid.nullable().default(null), from: day, to: day }).parse(d))
  .handler(async ({ data, context }) => {
    await guard(context, "tenant.view.platform", null, "Open the platform dashboard");
    const metrics = numbers(must(await db().rpc("admin_platform_metrics")));
    const canAudit = await holds(context, "audit.view.platform", null);
    const activity = canAudit
      ? (await auditRows({ tenantId: data.tenantId, q: "", outcome: "", from: data.from, to: data.to, limit: 25, offset: 0 })).rows
      : [];
    return {
      metrics,
      activity,
      health: [
        { name: "Database", status: "Healthy", note: "Answered this request" },
        configuredProvider()
          ? { name: "AI service", status: "Healthy", note: "Configured; calls are made when people extract, discover or ask" }
          : { name: "AI service", status: "Unavailable", note: "Not configured" },
      ],
    };
  });

// ---------------- Platform: organisations ----------------

export interface TenantListRow {
  id: string;
  name: string;
  slug: string;
  tenant_type: string;
  industry: string;
  region: string;
  status: string;
  created_at: string;
  primary_admin: string;
  users: number;
  engagements: number;
  repositories: number;
  last_activity: string | null;
}

export const listTenants = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ q: text(80).default(""), status: text(20).default(""), page, pageSize: z.number().int().min(1).max(500).default(PAGE_SIZE) }).parse(d))
  .handler(async ({ data, context }): Promise<{ rows: TenantListRow[]; total: number }> => {
    await guard(context, "tenant.view.platform", null, "List organisations");
    const rows = must(
      await db().rpc("admin_list_tenants", { _search: data.q, _status: data.status, _limit: data.pageSize, _offset: (data.page - 1) * data.pageSize }),
    ) as (TenantListRow & { total: number })[];
    return {
      total: Number(rows[0]?.total ?? 0),
      rows: rows.map(({ total: _t, ...r }) => ({ ...r, users: Number(r.users), engagements: Number(r.engagements), repositories: Number(r.repositories) })),
    };
  });

export interface TenantDetail {
  id: string;
  name: string;
  slug: string;
  tenant_type: string;
  industry: string;
  country: string;
  region: string;
  contact_name: string;
  contact_email: string;
  description: string;
  status: string;
  created_at: string;
  settings: TenantSettings;
  governance: TenantGovernance;
  admins: { user_id: string; email: string; full_name: string; status: string }[];
  invitedAdmins: { id: string; email: string }[];
  metrics: Record<string, number>;
  activity: AuditRow[];
}

export const getTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<TenantDetail | null> => {
    await guard(context, "tenant.view.platform", null, "Open an organisation");
    const d = db();
    const t = must(await d.from("tenants").select("*").eq("id", data.id).maybeSingle()) as Record<string, unknown> | null;
    if (!t) return null;
    const adminRole = must(await d.from("roles").select("id").eq("key", "admin").single()) as { id: string };
    const admins = await directory({ tenantId: data.id, q: "", status: "", roleId: adminRole.id, limit: 50, offset: 0 });
    const invited = must(
      await d.from("invitations").select("id,email").eq("tenant_id", data.id).eq("role_id", adminRole.id).eq("status", "pending").order("created_at"),
    ) as { id: string; email: string }[];
    const canAudit = await holds(context, "audit.view.platform", null);
    const s = (k: string) => (typeof t[k] === "string" ? (t[k] as string) : "");
    return {
      id: s("id"),
      name: s("name"),
      slug: s("slug"),
      tenant_type: s("tenant_type"),
      industry: s("industry"),
      country: s("country"),
      region: s("region"),
      contact_name: s("contact_name"),
      contact_email: s("contact_email"),
      description: s("description"),
      status: s("status"),
      created_at: s("created_at"),
      settings: tenantSettingsSchema.parse(t["settings"] ?? {}),
      governance: tenantGovernanceSchema.parse(t["governance"] ?? {}),
      admins: admins.rows.map((u) => ({ user_id: u.user_id, email: u.email, full_name: u.full_name, status: u.memberships[0]?.status ?? "" })),
      invitedAdmins: invited,
      metrics: numbers(must(await d.rpc("admin_tenant_metrics", { _tenant: data.id }))),
      activity: canAudit ? (await auditRows({ tenantId: data.id, q: "", outcome: "", from: null, to: null, limit: 10, offset: 0 })).rows : [],
    };
  });

const adminInput = z.object({ email: text(254), fullName: text(120).default(""), designation: text(120).default("") });

export const createTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        details: tenantDetailsSchema,
        slug: z.string(),
        settings: tenantSettingsSchema,
        governance: tenantGovernanceSchema,
        admin: adminInput,
        activate: z.boolean(),
      })
      .parse(d),
  )
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor } = await guard(context, "tenant.create.platform", null, "Create an organisation");
      if (!isSlug(data.slug)) throw new Problem("The identifier needs 3–50 lowercase letters, digits or hyphens.");
      const email = normaliseEmail(data.admin.email);
      if (!isEmail(email)) throw new Problem("Enter a valid email address for the primary Admin.");
      if (data.details.contact_email && !isEmail(data.details.contact_email)) throw new Problem("The contact email is not valid.");
      const d = db();
      const taken = must(await d.from("tenants").select("id").eq("slug", data.slug)) as unknown[];
      if (taken.length > 0) throw new Problem("That identifier is already used by another organisation.");
      const adminRole = must(await d.from("roles").select("id").eq("key", "admin").single()) as { id: string };
      const row = must(
        await d
          .from("tenants")
          .insert({
            ...data.details,
            slug: data.slug,
            settings: data.settings,
            governance: data.governance,
            status: data.activate ? "active" : "draft",
            activated_at: data.activate ? new Date().toISOString() : null,
            created_by: actor.id,
          })
          .select("id,name,status")
          .single(),
      ) as { id: string; name: string; status: string };
      await audit(actor, {
        event_type: "tenant.created",
        action: data.activate ? "Created and activated an organisation" : "Created an organisation as a draft",
        tenant: row,
        target_type: "tenant",
        target_id: row.id,
        target_label: row.name,
        next: { identifier: data.slug, status: row.status, settings: data.settings, governance: data.governance },
      });
      const added = await addMember(actor, row, { email, fullName: data.admin.fullName, designation: data.admin.designation, department: "", roleId: adminRole.id });
      return { id: row.id, adminMode: added.mode };
    }),
  );

export const updateTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: uuid, details: tenantDetailsSchema, settings: tenantSettingsSchema, governance: tenantGovernanceSchema }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor, tenant } = await guard(context, "tenant.update.platform", data.id, "Edit an organisation");
      if (data.details.contact_email && !isEmail(data.details.contact_email)) throw new Problem("The contact email is not valid.");
      if (tenant?.status === "archived") throw new Problem("An archived organisation can no longer be edited.");
      const d = db();
      const before = must(await d.from("tenants").select("name,tenant_type,industry,country,region,contact_name,contact_email,description,settings,governance").eq("id", data.id).single());
      const next = { ...data.details, settings: data.settings, governance: data.governance };
      must(await d.from("tenants").update({ ...next, updated_at: new Date().toISOString() }).eq("id", data.id));
      await audit(actor, {
        event_type: "tenant.updated",
        action: "Changed organisation details or configuration",
        tenant: tenant ? { ...tenant, name: data.details.name } : null,
        target_type: "tenant",
        target_id: data.id,
        target_label: data.details.name,
        previous: before,
        next,
      });
      return {};
    }),
  );

export const setTenantStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: uuid, status: z.enum(["active", "suspended", "archived"]), confirmed: z.literal(true) }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const d = db();
      const current = must(await d.from("tenants").select("status").eq("id", data.id).maybeSingle()) as { status: string } | null;
      const from = current?.status ?? "";
      const { actor, tenant } = await guard(context, tenantStatusPermission(from, data.status), data.id, `Change an organisation to ${data.status}`);
      if (!canChangeTenantStatus(from, data.status)) throw new Problem(`An organisation that is ${from} cannot become ${data.status}.`);
      must(
        await d
          .from("tenants")
          .update({ status: data.status, updated_at: new Date().toISOString(), ...(from === "draft" ? { activated_at: new Date().toISOString() } : {}) })
          .eq("id", data.id),
      );
      const event = data.status === "archived" ? "tenant.archived" : data.status === "suspended" ? "tenant.suspended" : from === "draft" ? "tenant.activated" : "tenant.reactivated";
      await audit(actor, {
        event_type: event,
        action: data.status === "suspended" ? "Suspended the organisation; its data is kept" : `Organisation is now ${data.status}`,
        tenant,
        target_type: "tenant",
        target_id: data.id,
        target_label: tenant?.name ?? "",
        previous: { status: from },
        next: { status: data.status },
      });
      return {};
    }),
  );

export const assignTenantAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid, email: text(254), fullName: text(120).default("") }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor, tenant } = await guard(context, "tenant.update.platform", data.tenantId, "Assign an organisation Admin");
      if (!tenant) throw new Problem("That organisation no longer exists.");
      if (!isEmail(normaliseEmail(data.email))) throw new Problem("Enter a valid email address.");
      const adminRole = must(await db().from("roles").select("id").eq("key", "admin").single()) as { id: string };
      return addMember(actor, tenant, { email: data.email, fullName: data.fullName, designation: "", department: "", roleId: adminRole.id });
    }),
  );

// ---------------- People ----------------

export type { DirectoryUser };

export const listUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ tenantId: uuid.nullable().default(null), q: text(80).default(""), status: text(20).default(""), roleId: uuid.nullable().default(null), page, pageSize: z.number().int().min(1).max(500).default(PAGE_SIZE) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    // Across organisations only with the platform permission; otherwise strictly inside the caller's own organisation.
    await guard(context, data.tenantId ? ["user.view.tenant", "user.view.platform"] : "user.view.platform", data.tenantId, "List people");
    return directory({ tenantId: data.tenantId, q: data.q, status: data.status, roleId: data.roleId, limit: data.pageSize, offset: (data.page - 1) * data.pageSize });
  });

export interface InvitationRow {
  id: string;
  email: string;
  full_name: string;
  role_name: string;
  created_at: string;
}

export const listInvitations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<InvitationRow[]> => {
    await guard(context, "user.view.tenant", data.tenantId, "List invitations");
    const rows = must(
      await db().from("invitations").select("id,email,full_name,created_at,roles(name)").eq("tenant_id", data.tenantId).eq("status", "pending").order("created_at", { ascending: false }).limit(200),
    ) as { id: string; email: string; full_name: string; created_at: string; roles: { name: string } | null }[];
    return rows.map((r) => ({ id: r.id, email: r.email, full_name: r.full_name, created_at: r.created_at, role_name: r.roles?.name ?? "" }));
  });

export const inviteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid, email: text(254), fullName: text(120).default(""), designation: text(120).default(""), department: text(120).default(""), roleId: uuid }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor, tenant } = await guard(context, "user.manage.tenant", data.tenantId, "Invite a person");
      if (!tenant) throw new Problem("That organisation no longer exists.");
      await guard(context, "role.assign.tenant", data.tenantId, "Assign a role");
      if (!isEmail(normaliseEmail(data.email))) throw new Problem("Enter a valid email address.");
      return addMember(actor, tenant, data);
    }),
  );

export const revokeInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid, id: uuid }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor, tenant } = await guard(context, ["user.manage.tenant", "tenant.update.platform"], data.tenantId, "Withdraw an invitation");
      const rows = must(
        await db().from("invitations").update({ status: "revoked" }).eq("id", data.id).eq("tenant_id", data.tenantId).eq("status", "pending").select("email"),
      ) as { email: string }[];
      const row = rows[0];
      if (!row) throw new Problem("That invitation is no longer pending.");
      await audit(actor, { event_type: "invitation.revoked", action: "Withdrew an invitation", tenant, target_type: "user", target_label: row.email });
      return {};
    }),
  );

export const updateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid, userId: uuid, roleId: uuid, designation: text(120), department: text(120) }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor, tenant } = await guard(context, "user.manage.tenant", data.tenantId, "Edit a person");
      const d = db();
      const current = must(
        await d.from("user_roles").select("id,role_id,designation,department,roles(name)").eq("tenant_id", data.tenantId).eq("user_id", data.userId).maybeSingle(),
      ) as { id: string; role_id: string; designation: string; department: string; roles: { name: string } | null } | null;
      if (!current) throw new Problem("That person is not in this organisation.");
      const role = must(await d.from("roles").select("id,name,scope,status").eq("id", data.roleId).maybeSingle()) as { id: string; name: string; scope: string; status: string } | null;
      const roleChanged = current.role_id !== data.roleId;
      if (roleChanged) {
        await guard(context, "role.assign.tenant", data.tenantId, "Assign a role");
        if (!canAssignInTenant(role)) {
          await audit(actor, { event_type: "role.assignment_refused", action: "Tried to assign a role that cannot be given inside an organisation", tenant, target_type: "user", target_id: data.userId, next: { role: role?.name ?? data.roleId }, outcome: "denied" });
          throw new Problem("That role cannot be assigned inside an organisation.");
        }
        if (data.userId === actor.id) throw new Problem("You cannot change your own role.");
      }
      must(
        await d.from("user_roles").update({ role_id: data.roleId, designation: data.designation, department: data.department, updated_at: new Date().toISOString() }).eq("id", current.id),
      );
      const person = (await directory({ tenantId: data.tenantId, q: "", status: "", roleId: null, limit: 500, offset: 0 })).rows.find((u) => u.user_id === data.userId);
      await audit(actor, {
        event_type: roleChanged ? "role.assigned" : "user.updated",
        action: roleChanged ? "Changed a person's role" : "Changed a person's details",
        tenant,
        target_type: "user",
        target_id: data.userId,
        target_label: person?.email ?? "",
        previous: { role: current.roles?.name ?? "", designation: current.designation, department: current.department },
        next: { role: role?.name ?? "", designation: data.designation, department: data.department },
      });
      return {};
    }),
  );

export const setMemberStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid, userId: uuid, status: z.enum(MEMBER_STATUSES), confirmed: z.literal(true) }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor, tenant } = await guard(context, "user.manage.tenant", data.tenantId, `Set a person to ${data.status}`);
      if (data.userId === actor.id) throw new Problem("You cannot change your own access.");
      const rows = must(
        await db().from("user_roles").select("id,status").eq("tenant_id", data.tenantId).eq("user_id", data.userId),
      ) as { id: string; status: string }[];
      const current = rows[0];
      if (!current) throw new Problem("That person is not in this organisation.");
      must(await db().from("user_roles").update({ status: data.status, updated_at: new Date().toISOString() }).eq("id", current.id));
      const person = (await directory({ tenantId: data.tenantId, q: "", status: "", roleId: null, limit: 500, offset: 0 })).rows.find((u) => u.user_id === data.userId);
      await audit(actor, {
        event_type: data.status === "active" ? "user.reactivated" : data.status === "suspended" ? "user.suspended" : "user.deactivated",
        action: `Access to the organisation is now ${data.status}`,
        tenant,
        target_type: "user",
        target_id: data.userId,
        target_label: person?.email ?? "",
        previous: { status: current.status },
        next: { status: data.status },
      });
      return {};
    }),
  );

export const setAccountStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: uuid, status: z.enum(MEMBER_STATUSES), confirmed: z.literal(true) }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor } = await guard(context, "user.manage.platform", null, `Set an account to ${data.status}`);
      if (data.userId === actor.id) throw new Problem("You cannot change your own account.");
      const d = db();
      const found = await d.auth.admin.getUserById(data.userId);
      const email = found.data.user?.email ?? "";
      if (found.error || !found.data.user) throw new Problem("That account no longer exists.");
      const before = must(await d.from("profiles").select("status").eq("id", data.userId).maybeSingle()) as { status: string } | null;
      must(await d.from("profiles").upsert({ id: data.userId, email, status: data.status, updated_at: new Date().toISOString() }));
      // Blocks new sign-ins and session renewal; data access is already refused by the status above.
      const banned = await d.auth.admin.updateUserById(data.userId, { ban_duration: data.status === "active" ? "none" : "876000h" });
      if (banned.error) console.error("[admin] sign-in block", banned.error.message);
      await audit(actor, {
        event_type: data.status === "active" ? "account.activated" : data.status === "suspended" ? "account.suspended" : "account.deactivated",
        action: data.status === "active" ? "Account can sign in again" : "Account blocked from signing in; sessions can no longer be renewed",
        target_type: "user",
        target_id: data.userId,
        target_label: email,
        previous: { status: before?.status ?? "active" },
        next: { status: data.status, sign_in_blocked: data.status !== "active" && !banned.error },
      });
      return {};
    }),
  );

// ---------------- Roles and permissions ----------------

export interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string;
  scope: string;
  is_system: boolean;
  status: string;
  updated_at: string;
  permissions: string[];
  assignments: number;
}
export interface PermissionRow {
  key: string;
  category: string;
  scope: string;
  description: string;
}

export const listRoles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid.nullable().default(null) }).parse(d))
  .handler(async ({ data, context }): Promise<{ roles: RoleRow[]; permissions: PermissionRow[] }> => {
    const { granted } = await guard(context, data.tenantId ? ["user.view.tenant", "role.view.platform"] : "role.view.platform", data.tenantId, "List roles");
    const platform = granted === "role.view.platform";
    const d = db();
    const roles = must(await d.from("roles").select("*,role_permissions(permission_key)").order("scope").order("name")) as (Omit<RoleRow, "permissions" | "assignments"> & {
      role_permissions: { permission_key: string }[];
    })[];
    const visible = platform ? roles : roles.filter((r) => r.scope === "tenant" && r.status === "active");
    let counts = d.from("user_roles").select("role_id");
    if (!platform && data.tenantId) counts = counts.eq("tenant_id", data.tenantId);
    const assigned = must(await counts.limit(10000)) as { role_id: string }[];
    const permissions = must(await d.from("permissions").select("*").order("category").order("key")) as PermissionRow[];
    return {
      roles: visible.map(({ role_permissions, ...r }) => ({
        ...r,
        permissions: role_permissions.map((p) => p.permission_key),
        assignments: assigned.filter((a) => a.role_id === r.id).length,
      })),
      permissions: platform ? permissions : permissions.filter((p) => p.scope === "tenant"),
    };
  });

export const saveRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: uuid.nullable(),
        name: z.string().trim().min(2).max(80),
        description: text(400),
        scope: z.enum(["platform", "tenant"]),
        status: z.enum(["active", "inactive"]),
        permissions: z.array(z.string().max(80)).max(200),
      })
      .parse(d),
  )
  .handler(({ data, context }) =>
    attempt(async () => {
      const { actor } = await guard(context, "role.manage.platform", null, "Change a role");
      const d = db();
      const catalog = must(await d.from("permissions").select("key,scope")) as { key: string; scope: string }[];
      const existing = data.id
        ? ((must(await d.from("roles").select("id,key,name,description,scope,status,is_system,role_permissions(permission_key)").eq("id", data.id).maybeSingle()) as
            | { id: string; key: string; name: string; description: string; scope: string; status: string; is_system: boolean; role_permissions: { permission_key: string }[] }
            | null) ?? null)
        : null;
      if (data.id && !existing) throw new Problem("That role no longer exists.");
      const scope = existing?.scope ?? data.scope;
      const wanted = [...new Set(data.permissions)];
      for (const key of wanted) {
        const p = catalog.find((c) => c.key === key);
        if (!p) throw new Problem(`Unknown permission: ${key}`);
        if (!permissionFitsRole(p.scope, scope))
          throw new Problem(scope === "tenant" ? "An organisation role cannot hold platform permissions." : "A platform role cannot hold organisation permissions.");
      }
      if (existing?.key === "super_user") {
        if (data.status !== "active") throw new Problem("The Super User role cannot be switched off.");
        for (const key of SUPER_USER_REQUIRED) if (!wanted.includes(key)) throw new Problem(`The Super User role must keep ${key}.`);
      }
      const had = existing?.role_permissions.map((p) => p.permission_key) ?? [];
      const remove = had.filter((k) => !wanted.includes(k));
      const add = wanted.filter((k) => !had.includes(k));
      // A role manager must not be able to widen their own powers.
      const mine = must(await d.from("user_roles").select("role_id,tenant_id,status,roles(scope,status,role_permissions(permission_key))").eq("user_id", actor.id)) as {
        role_id: string;
        tenant_id: string | null;
        status: string;
        roles: { scope: string; status: string; role_permissions: { permission_key: string }[] } | null;
      }[];
      const refusal = roleChangeRefusal({
        callerHoldsRole: !!existing && mine.some((m) => m.role_id === existing.id),
        roleScope: scope,
        added: add,
        callerPlatformPermissions: mine
          .filter((m) => m.status === "active" && m.tenant_id === null && m.roles?.scope === "platform" && m.roles.status === "active")
          .flatMap((m) => m.roles?.role_permissions.map((p) => p.permission_key) ?? []),
        reactivates: !!existing && existing.status !== "active" && data.status === "active",
      });
      if (refusal) {
        await audit(actor, {
          event_type: "role.change_refused",
          action: "Tried to widen their own powers through a role",
          target_type: "role",
          target_id: existing?.id ?? "",
          target_label: existing?.name ?? data.name,
          outcome: "denied",
          previous: existing ? { permissions: [...had].sort() } : null,
          next: { permissions: [...wanted].sort() },
        });
        throw new Problem(refusal);
      }
      let id = existing?.id ?? "";
      if (existing) {
        must(await d.from("roles").update({ name: data.name, description: data.description, status: data.status, updated_at: new Date().toISOString() }).eq("id", existing.id));
      } else {
        const key = `${data.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")}_${Date.now().toString(36)}`;
        const row = must(await d.from("roles").insert({ key, name: data.name, description: data.description, scope, status: data.status }).select("id").single()) as { id: string };
        id = row.id;
      }
      if (remove.length) must(await d.from("role_permissions").delete().eq("role_id", id).in("permission_key", remove));
      if (add.length) must(await d.from("role_permissions").insert(add.map((permission_key) => ({ role_id: id, permission_key }))));
      await audit(actor, {
        event_type: existing ? "role.updated" : "role.created",
        action: existing ? "Changed a role or its permissions" : "Created a role",
        target_type: "role",
        target_id: id,
        target_label: data.name,
        previous: existing ? { name: existing.name, status: existing.status, permissions: had.sort() } : null,
        next: { name: data.name, scope, status: data.status, permissions: wanted.sort() },
      });
      return { id };
    }),
  );

// ---------------- Organisation records ----------------

export interface Option {
  id: string;
  label: string;
}
export type TenantOptions = Record<"members" | "teams" | "programmes" | "engagements" | "business_units", Option[]>;

export const tenantOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<TenantOptions> => {
    await guard(context, "dashboard.view.tenant", data.tenantId, "Read organisation lists");
    const d = db();
    const named = async (table: string) =>
      (must(await d.from(table).select("id,name").eq("tenant_id", data.tenantId).order("name").limit(1000)) as { id: string; name: string }[]).map((r) => ({ id: r.id, label: r.name }));
    const people = await directory({ tenantId: data.tenantId, q: "", status: "", roleId: null, limit: 500, offset: 0 });
    return {
      members: people.rows.map((u) => ({ id: u.user_id, label: u.full_name || u.email })),
      teams: await named("teams"),
      programmes: await named("programmes"),
      engagements: await named("engagements"),
      business_units: await named("business_units"),
    };
  });

const cell = (v: unknown): Cell => (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : null);

export const listRecords = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ entity: entityKey, tenantId: uuid, q: text(80).default(""), status: text(20).default(""), page }).parse(d))
  .handler(async ({ data, context }): Promise<{ rows: Row[]; total: number }> => {
    const def = entityDef(data.entity);
    await guard(context, def.viewPermission, data.tenantId, `List ${def.plural.toLowerCase()}`);
    const d = db();
    let query = d.from(def.table).select("*", { count: "exact" }).eq("tenant_id", data.tenantId);
    if (data.status && def.statuses.includes(data.status)) query = query.eq("status", data.status);
    const q = safeSearch(data.q);
    if (q) query = query.or(def.search.map((c) => `${c}.ilike.%${q}%`).join(","));
    const from = (data.page - 1) * PAGE_SIZE;
    const res = await query.order("name").order("id").range(from, from + PAGE_SIZE - 1);
    const raw = must(res) as Record<string, unknown>[];
    const rows: Row[] = raw.map((r) => {
      const out: Row = {};
      for (const [k, v] of Object.entries(r)) if (k !== "tenant_id") out[k] = cell(v);
      return out;
    });
    const ids = rows.map((r) => String(r["id"]));
    for (const f of def.fields) {
      if (f.type !== "multi" || !f.join) continue;
      const links = ids.length
        ? (must(await d.from(f.join.table).select(`${f.join.own},${f.join.other}`).eq("tenant_id", data.tenantId).in(f.join.own, ids)) as unknown as Record<string, string>[])
        : [];
      for (const r of rows) r[f.name] = links.filter((l) => l[f.join?.own ?? ""] === r["id"]).map((l) => l[f.join?.other ?? ""] ?? "");
    }
    return { rows, total: res.count ?? 0 };
  });

const REF_TABLES = { teams: "teams", programmes: "programmes", engagements: "engagements", business_units: "business_units" } as const;

/** Every person or record a form points at must belong to the same organisation. */
async function assertInTenant(tenantId: string, ref: string, ids: string[], label: string): Promise<void> {
  if (ids.length === 0) return;
  const d = db();
  const found =
    ref === "members"
      ? (must(await d.from("user_roles").select("user_id").eq("tenant_id", tenantId).in("user_id", ids)) as { user_id: string }[]).map((r) => r.user_id)
      : (must(await d.from(REF_TABLES[ref as keyof typeof REF_TABLES]).select("id").eq("tenant_id", tenantId).in("id", ids)) as { id: string }[]).map((r) => r.id);
  if (ids.some((id) => !found.includes(id))) throw new Problem(`${label} refers to something outside this organisation.`);
}

export const saveRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ entity: entityKey, tenantId: uuid, id: uuid.nullable(), values: z.record(z.string(), z.unknown()) }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const def = entityDef(data.entity);
      const { actor, tenant } = await guard(context, def.managePermission, data.tenantId, `${data.id ? "Edit" : "Create"} a ${def.singular}`);
      const checked = checkRecord(def, data.values);
      if (!checked.ok) throw new Problem(checked.error);
      for (const f of def.fields) {
        if (!f.ref) continue;
        const value = f.type === "multi" ? (checked.multi[f.name] ?? []) : checked.columns[f.name];
        const ids = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
        await assertInTenant(data.tenantId, f.ref, ids, f.label);
      }
      if (data.entity === "business_units" && data.id && checked.columns["parent_id"] === data.id) throw new Problem("A unit cannot sit under itself.");
      const d = db();
      let id = data.id ?? "";
      let before: unknown = null;
      if (data.id) {
        const prev = must(await d.from(def.table).select("*").eq("id", data.id).eq("tenant_id", data.tenantId).maybeSingle()) as Record<string, unknown> | null;
        if (!prev) throw new Problem(`That ${def.singular} is not in this organisation.`);
        before = Object.fromEntries(Object.keys(checked.columns).map((k) => [k, prev[k] ?? null]));
        must(await d.from(def.table).update({ ...checked.columns, updated_at: new Date().toISOString() }).eq("id", data.id).eq("tenant_id", data.tenantId));
      } else {
        const row = must(await d.from(def.table).insert({ ...checked.columns, tenant_id: data.tenantId }).select("id").single()) as { id: string };
        id = row.id;
      }
      for (const f of def.fields) {
        if (f.type !== "multi" || !f.join) continue;
        const wanted = checked.multi[f.name] ?? [];
        const had = (must(await d.from(f.join.table).select(f.join.other).eq(f.join.own, id).eq("tenant_id", data.tenantId)) as unknown as Record<string, string>[]).map(
          (r) => r[f.join?.other ?? ""] ?? "",
        );
        const remove = had.filter((x) => !wanted.includes(x));
        const add = wanted.filter((x) => !had.includes(x));
        if (remove.length) must(await d.from(f.join.table).delete().eq(f.join.own, id).eq("tenant_id", data.tenantId).in(f.join.other, remove));
        if (add.length) must(await d.from(f.join.table).insert(add.map((other) => ({ [f.join?.own ?? ""]: id, [f.join?.other ?? ""]: other, tenant_id: data.tenantId }))));
      }
      await audit(actor, {
        event_type: `${def.singular}.${data.id ? "updated" : "created"}`,
        action: `${data.id ? "Changed" : "Created"} a ${def.singular}`,
        tenant,
        target_type: def.singular,
        target_id: id,
        target_label: String(checked.columns["name"] ?? ""),
        previous: before,
        next: { ...checked.columns, ...checked.multi },
      });
      return { id };
    }),
  );

export const setRecordStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ entity: entityKey, tenantId: uuid, id: uuid, status: text(20), confirmed: z.literal(true) }).parse(d))
  .handler(({ data, context }) =>
    attempt(async () => {
      const def = entityDef(data.entity);
      const { actor, tenant } = await guard(context, def.managePermission, data.tenantId, `Set a ${def.singular} to ${data.status}`);
      if (!def.statuses.includes(data.status)) throw new Problem("That status is not available.");
      const d = db();
      const current = must(await d.from(def.table).select("name,status").eq("id", data.id).eq("tenant_id", data.tenantId).maybeSingle()) as { name: string; status: string } | null;
      if (!current) throw new Problem(`That ${def.singular} is not in this organisation.`);
      must(await d.from(def.table).update({ status: data.status, updated_at: new Date().toISOString() }).eq("id", data.id).eq("tenant_id", data.tenantId));
      await audit(actor, {
        event_type: `${def.singular}.status_changed`,
        action: `${def.singular.charAt(0).toUpperCase()}${def.singular.slice(1)} is now ${data.status.replace(/_/g, " ")}`,
        tenant,
        target_type: def.singular,
        target_id: data.id,
        target_label: current.name,
        previous: { status: current.status },
        next: { status: data.status },
      });
      return {};
    }),
  );

// ---------------- Organisation dashboard and audit ----------------

export const tenantDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tenantId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    await guard(context, "dashboard.view.tenant", data.tenantId, "Open the organisation dashboard");
    const raw = must(await db().rpc("admin_tenant_metrics", { _tenant: data.tenantId })) as Record<string, unknown>;
    const canAudit = await holds(context, "audit.view.tenant", data.tenantId);
    return {
      metrics: numbers(raw),
      engagementsByStatus: numbers(raw["engagements_by_status"]),
      activity: canAudit ? (await auditRows({ tenantId: data.tenantId, q: "", outcome: "", from: null, to: null, limit: 12, offset: 0 })).rows : [],
    };
  });

export type { AuditRow };

export const listAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        scope: z.enum(["platform", "tenant"]),
        tenantId: uuid.nullable().default(null),
        q: text(80).default(""),
        outcome: z.enum(["", "success", "denied", "failed"]).default(""),
        from: day,
        to: day,
        page,
        forExport: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // An organisation Admin is always held to their own organisation; the organisation is never optional for them.
    if (data.scope === "tenant") {
      if (!data.tenantId) throw new Error("An organisation is required.");
      await guard(context, data.forExport ? "audit.export.tenant" : "audit.view.tenant", data.tenantId, data.forExport ? "Export the audit trail" : "Read the audit trail");
    } else {
      await guard(context, data.forExport ? "audit.export.platform" : "audit.view.platform", null, data.forExport ? "Export the audit trail" : "Read the audit trail");
    }
    const size = data.forExport ? 1000 : PAGE_SIZE;
    return auditRows({ tenantId: data.tenantId, q: data.q, outcome: data.outcome, from: data.from, to: data.to, limit: size, offset: data.forExport ? 0 : (data.page - 1) * size });
  });
