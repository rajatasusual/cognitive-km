// Server-only helpers for the administration layer: permission checks, the audit trail and privileged data access.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { type AccountEmailRecord, type InviterStanding, canAssignInTenant, confirmedEmail, invitationStands, normaliseEmail } from "./admin-rules";

/** The private server key exists only in the Lovable Cloud runtime; a copy run on a local machine has none. */
export function hasPrivilegedClient(): boolean {
  return Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]);
}

export const LOCAL_ADMIN_MESSAGE =
  "Administration is not available when the app runs on a local machine. Use the Lovable preview or the published app.";

/** Privileged client. Every use must follow a successful `guard` for the same organisation. */
export function db(): SupabaseClient {
  if (!hasPrivilegedClient()) throw new Problem(LOCAL_ADMIN_MESSAGE);
  return supabaseAdmin as unknown as SupabaseClient;
}

export interface Ctx {
  supabase: SupabaseClient<Database>;
  userId: string;
  claims: object;
}

export interface Actor {
  id: string;
  email: string;
  role: string;
  ip: string;
}

export interface TenantRef {
  id: string;
  name: string;
  status: string;
}

export class Denied extends Error {
  constructor() {
    super("Not permitted");
  }
}
/** A failure the person can act on; its message is shown as written. */
export class Problem extends Error {}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

// Rows from the privileged client are untyped; each caller states the shape it selected.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function must(res: { data: unknown; error: { message: string; code?: string } | null }): any {
  if (res.error) {
    if (res.error.code === "23505") throw new Problem("That name or identifier is already in use.");
    throw new Error(res.error.message);
  }
  return res.data;
}

export async function attempt<T extends object>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (e) {
    if (e instanceof Denied) return { ok: false, error: "You do not have permission to do this." };
    if (e instanceof Problem) return { ok: false, error: e.message };
    console.error("[admin]", e);
    return { ok: false, error: "That could not be completed. Nothing was changed." };
  }
}

export function emailOf(claims: object): string {
  const email = (claims as { email?: unknown }).email;
  return typeof email === "string" ? normaliseEmail(email) : "";
}

function nameOf(claims: object): string {
  const meta = (claims as { user_metadata?: unknown }).user_metadata;
  if (!meta || typeof meta !== "object") return "";
  const m = meta as Record<string, unknown>;
  const name = m["full_name"] ?? m["name"];
  return typeof name === "string" ? name.slice(0, 120) : "";
}

function requestIp(): string {
  try {
    return getRequestIP({ xForwardedFor: true }) ?? "";
  } catch {
    return "";
  }
}

export interface AuditEntry {
  event_type: string;
  action: string;
  tenant?: TenantRef | null;
  target_type?: string;
  target_id?: string;
  target_label?: string;
  previous?: unknown;
  next?: unknown;
  outcome?: "success" | "denied" | "failed";
}

export async function audit(actor: Actor, e: AuditEntry): Promise<void> {
  must(
    await db().from("audit_logs").insert({
      event_type: e.event_type,
      action: e.action,
      actor_id: actor.id,
      actor_email: actor.email,
      actor_role: actor.role,
      tenant_id: e.tenant?.id ?? null,
      tenant_name: e.tenant?.name ?? "",
      target_type: e.target_type ?? "",
      target_id: e.target_id ?? "",
      target_label: e.target_label ?? "",
      previous_value: e.previous ?? null,
      new_value: e.next ?? null,
      outcome: e.outcome ?? "success",
      ip: actor.ip,
    }),
  );
}

async function actorOf(ctx: Ctx, tenantId: string | null): Promise<Actor> {
  const rows = must(
    await db().from("user_roles").select("tenant_id,roles(name)").eq("user_id", ctx.userId),
  ) as { tenant_id: string | null; roles: { name: string } | null }[];
  const match = rows.find((r) => r.tenant_id === tenantId) ?? rows.find((r) => r.tenant_id === null);
  return { id: ctx.userId, email: emailOf(ctx.claims), role: match?.roles?.name ?? "No role", ip: requestIp() };
}

/**
 * Deny-by-default permission check. The decision is made by the database for the signed-in caller
 * (account active, role active, role holds the permission, organisation matches and is active);
 * the privileged client is only used after it passes. Refusals are written to the audit trail.
 */
export async function guard(
  ctx: Ctx,
  anyOf: string | readonly string[],
  tenantId: string | null,
  attempted: string,
): Promise<{ actor: Actor; tenant: TenantRef | null; granted: string }> {
  const perms = typeof anyOf === "string" ? [anyOf] : anyOf;
  let granted = "";
  for (const perm of perms) {
    const args = tenantId ? { _perm: perm, _tenant: tenantId } : { _perm: perm };
    const { data, error } = await ctx.supabase.rpc("has_permission", args);
    if (error) throw new Error(error.message);
    if (data === true) {
      granted = perm;
      break;
    }
  }
  let tenant: TenantRef | null = null;
  if (tenantId) {
    tenant = (must(await db().from("tenants").select("id,name,status").eq("id", tenantId).maybeSingle()) as TenantRef | null) ?? null;
  }
  const actor = await actorOf(ctx, tenantId);
  if (!granted || (tenantId && !tenant)) {
    await audit(actor, {
      event_type: "access.denied",
      action: attempted,
      // The organisation's name is not written for a refused caller who may not belong to it.
      tenant: tenantId ? { id: tenantId, name: "", status: "" } : null,
      target_type: "permission",
      target_label: perms.join(" or "),
      outcome: "denied",
    });
    throw new Denied();
  }
  return { actor, tenant, granted };
}

export async function holds(ctx: Ctx, perm: string, tenantId: string | null): Promise<boolean> {
  const args = tenantId ? { _perm: perm, _tenant: tenantId } : { _perm: perm };
  const { data, error } = await ctx.supabase.rpc("has_permission", args);
  if (error) throw new Error(error.message);
  return data === true;
}

export interface Access {
  email: string;
  blocked: "account" | "organisation" | null;
  platform: string[];
  tenants: { id: string; name: string; role: string; permissions: string[] }[];
}

const accessShape = z.object({
  blocked: z.enum(["account", "organisation"]).nullable(),
  platform: z.array(z.string()),
  tenants: z.array(z.object({ id: z.string(), name: z.string(), role: z.string(), permissions: z.array(z.string()) })),
});

/**
 * Resolves what the signed-in person may reach. The answer comes from the database function
 * `get_my_access`, called with the person's own session, so it needs no private server key.
 * Where the privileged client exists, their profile is kept up to date and pending invitations
 * are taken up first; a local copy without the key skips that step and only reads.
 */
export async function loadAccess(ctx: Ctx): Promise<Access> {
  if (hasPrivilegedClient()) await syncMembership(ctx);
  const { data, error } = await ctx.supabase.rpc("get_my_access");
  if (error) throw new Error(error.message);
  return { email: emailOf(ctx.claims), ...accessShape.parse(data) };
}

/** Records the person's profile and joins them to organisations they were invited to. */
async function syncMembership(ctx: Ctx): Promise<void> {
  const d = db();
  const email = emailOf(ctx.claims);
  const profile = must(await d.from("profiles").select("status,email").eq("id", ctx.userId).maybeSingle()) as
    | { status: string; email: string }
    | null;
  if (!profile) must(await d.from("profiles").insert({ id: ctx.userId, email, full_name: nameOf(ctx.claims) }));
  else if (email && profile.email !== email) must(await d.from("profiles").update({ email }).eq("id", ctx.userId));
  const accountStatus = profile?.status ?? "active";

  // An invitation grants a role, so it is matched only against an address the account has confirmed,
  // read from the account record itself rather than from what the session says.
  const invitedAs = accountStatus === "active" ? await confirmedAccountEmail(ctx.userId) : "";
  if (invitedAs) {
    const email = invitedAs;
    const invites = must(
      await d.from("invitations").select("id,tenant_id,role_id,invited_by,designation,department,full_name,roles(name,key,scope,status),tenants(id,name,status)").eq("email", email).eq("status", "pending"),
    ) as {
      id: string;
      tenant_id: string | null;
      role_id: string;
      invited_by: string | null;
      designation: string;
      department: string;
      full_name: string;
      roles: { name: string; key: string; scope: string; status: string } | null;
      tenants: TenantRef | null;
    }[];
    for (const inv of invites) {
      // An invitation is a role given in advance: it takes effect only while its sender could still give that role.
      const standing = inv.invited_by && inv.tenant_id ? await inviterStanding(inv.invited_by, inv.tenant_id) : null;
      if (!invitationStands({ invitedBy: inv.invited_by, tenantId: inv.tenant_id, role: inv.roles }, standing)) {
        must(await d.from("invitations").update({ status: "revoked" }).eq("id", inv.id).eq("status", "pending"));
        await audit(
          { id: ctx.userId, email, role: "No role", ip: requestIp() },
          {
            event_type: "invitation.refused",
            action: "Invitation withdrawn: the person who sent it may no longer give this role",
            tenant: inv.tenant_id ? { id: inv.tenant_id, name: "", status: "" } : null,
            target_type: "user",
            target_id: ctx.userId,
            target_label: email,
            next: { role: inv.roles?.name ?? "" },
            outcome: "denied",
          },
        );
        continue;
      }
      const existing = d.from("user_roles").select("id").eq("user_id", ctx.userId);
      const found = must(await (inv.tenant_id ? existing.eq("tenant_id", inv.tenant_id) : existing.is("tenant_id", null))) as unknown[];
      if (found.length === 0) {
        must(
          await d.from("user_roles").insert({
            user_id: ctx.userId,
            role_id: inv.role_id,
            tenant_id: inv.tenant_id,
            designation: inv.designation,
            department: inv.department,
          }),
        );
      }
      must(await d.from("invitations").update({ status: "accepted", accepted_at: new Date().toISOString() }).eq("id", inv.id));
      if (inv.full_name && !profile) must(await d.from("profiles").update({ full_name: inv.full_name }).eq("id", ctx.userId).eq("full_name", ""));
      await audit(
        { id: ctx.userId, email, role: inv.roles?.name ?? "", ip: requestIp() },
        {
          event_type: "invitation.accepted",
          action: "Joined by signing in with the invited email",
          tenant: inv.tenants,
          target_type: "user",
          target_id: ctx.userId,
          target_label: email,
          next: { role: inv.roles?.name ?? "" },
        },
      );
    }
  }
}

async function inviterStanding(inviterId: string, tenantId: string): Promise<InviterStanding> {
  const d = db();
  const has = async (perm: string, tenant: string | null): Promise<boolean> =>
    must(await d.rpc("user_has_permission", tenant ? { _user: inviterId, _perm: perm, _tenant: tenant } : { _user: inviterId, _perm: perm })) === true;
  const [assignsRoles, managesPeople, assignsAdmins] = await Promise.all([
    has("role.assign.tenant", tenantId),
    has("user.manage.tenant", tenantId),
    has("tenant.update.platform", null),
  ]);
  return { assignsRoles, managesPeople, assignsAdmins };
}

async function confirmedAccountEmail(userId: string): Promise<string> {
  const { data, error } = await db().auth.admin.getUserById(userId);
  if (error) throw new Error(error.message);
  return confirmedEmail(data.user as AccountEmailRecord | null);
}

export interface DirectoryUser {
  user_id: string;
  email: string;
  full_name: string;
  account_status: string;
  created_at: string;
  last_sign_in_at: string | null;
  provider: string;
  mfa: boolean;
  memberships: {
    id: string;
    tenant_id: string | null;
    tenant_name: string;
    role_id: string;
    role_key: string;
    role_name: string;
    status: string;
    designation: string;
    department: string;
  }[];
}

export async function directory(args: {
  tenantId: string | null;
  q: string;
  status: string;
  roleId: string | null;
  limit: number;
  offset: number;
}): Promise<{ rows: DirectoryUser[]; total: number }> {
  const data = must(
    await db().rpc("admin_list_users", {
      _tenant: args.tenantId,
      _search: args.q,
      _status: args.status,
      _role: args.roleId,
      _limit: args.limit,
      _offset: args.offset,
    }),
  ) as (DirectoryUser & { total: number })[];
  return {
    total: Number(data[0]?.total ?? 0),
    rows: data.map(({ total: _t, ...u }) => ({ ...u, provider: u.provider.replace(/^custom:/, "") })),
  };
}

/**
 * Gives a person a role in an organisation: directly when they already have an account,
 * otherwise as an invitation that takes effect when they first sign in with that email.
 */
export async function addMember(
  actor: Actor,
  tenant: TenantRef,
  input: { email: string; fullName: string; designation: string; department: string; roleId: string },
): Promise<{ mode: "added" | "invited" }> {
  const d = db();
  const email = normaliseEmail(input.email);
  const role = must(await d.from("roles").select("id,name,scope,status").eq("id", input.roleId).maybeSingle()) as
    | { id: string; name: string; scope: string; status: string }
    | null;
  if (!canAssignInTenant(role) || !role) {
    await audit(actor, {
      event_type: "role.assignment_refused",
      action: "Tried to assign a role that cannot be given inside an organisation",
      tenant,
      target_type: "user",
      target_label: email,
      next: { role: role?.name ?? input.roleId },
      outcome: "denied",
    });
    throw new Problem("That role cannot be assigned inside an organisation.");
  }
  const { rows } = await directory({ tenantId: null, q: email, status: "", roleId: null, limit: 20, offset: 0 });
  const match = rows.find((u) => u.email.toLowerCase() === email);
  // A role is given straight away only to an account whose address is confirmed; anyone else is
  // invited, and the invitation is taken up only once that address has been confirmed.
  const user = match && (await confirmedAccountEmail(match.user_id)) === email ? match : undefined;
  if (user) {
    const existing = must(await d.from("user_roles").select("id").eq("user_id", user.user_id).eq("tenant_id", tenant.id)) as unknown[];
    if (existing.length > 0) throw new Problem("That person already belongs to this organisation.");
    must(
      await d.from("user_roles").insert({
        user_id: user.user_id,
        role_id: role.id,
        tenant_id: tenant.id,
        designation: input.designation,
        department: input.department,
        created_by: actor.id,
      }),
    );
    await audit(actor, {
      event_type: "user.added",
      action: "Added an existing account to the organisation",
      tenant,
      target_type: "user",
      target_id: user.user_id,
      target_label: email,
      next: { role: role.name },
    });
    return { mode: "added" };
  }
  const res = await d.from("invitations").insert({
    tenant_id: tenant.id,
    email,
    full_name: input.fullName,
    designation: input.designation,
    department: input.department,
    role_id: role.id,
    invited_by: actor.id,
  });
  if (res.error?.code === "23505") throw new Problem("That person has already been invited.");
  must(res);
  await audit(actor, {
    event_type: "user.invited",
    action: "Invited a person to the organisation",
    tenant,
    target_type: "user",
    target_label: email,
    next: { role: role.name },
  });
  return { mode: "invited" };
}

export interface AuditRow {
  id: string;
  event_type: string;
  actor_email: string;
  actor_role: string;
  tenant_id: string | null;
  tenant_name: string;
  target_type: string;
  target_id: string;
  target_label: string;
  action: string;
  previous: string | null;
  next: string | null;
  outcome: string;
  ip: string;
  created_at: string;
}

export async function auditRows(args: {
  tenantId: string | null;
  q: string;
  outcome: string;
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
}): Promise<{ rows: AuditRow[]; total: number }> {
  let query = db().from("audit_logs").select("*", { count: "exact" });
  if (args.tenantId) query = query.eq("tenant_id", args.tenantId);
  if (args.outcome) query = query.eq("outcome", args.outcome);
  if (args.from) query = query.gte("created_at", `${args.from}T00:00:00Z`);
  if (args.to) query = query.lte("created_at", `${args.to}T23:59:59.999Z`);
  const q = safeSearch(args.q);
  if (q) query = query.or(["event_type", "actor_email", "target_label", "action", "tenant_name"].map((c) => `${c}.ilike.%${q}%`).join(","));
  const res = await query.order("created_at", { ascending: false }).order("id").range(args.offset, args.offset + args.limit - 1);
  const data = must(res) as Record<string, unknown>[];
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    total: res.count ?? 0,
    rows: data.map((r) => ({
      id: text(r["id"]),
      event_type: text(r["event_type"]),
      actor_email: text(r["actor_email"]),
      actor_role: text(r["actor_role"]),
      tenant_id: typeof r["tenant_id"] === "string" ? r["tenant_id"] : null,
      tenant_name: text(r["tenant_name"]),
      target_type: text(r["target_type"]),
      target_id: text(r["target_id"]),
      target_label: text(r["target_label"]),
      action: text(r["action"]),
      previous: r["previous_value"] == null ? null : JSON.stringify(r["previous_value"], null, 2),
      next: r["new_value"] == null ? null : JSON.stringify(r["new_value"], null, 2),
      outcome: text(r["outcome"]),
      ip: text(r["ip"]),
      created_at: text(r["created_at"]),
    })),
  };
}

/** Keeps a search term from being read as filter syntax. */
export function safeSearch(value: string): string {
  return value.replace(/[,()%*\\"':]/g, " ").trim().slice(0, 80);
}

export function numbers(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) if (typeof v === "number") out[k] = v;
  return out;
}
