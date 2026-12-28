// Administration vocabulary and rules shared by screens and server code. Client-safe: no server imports.
import { z } from "zod";

import { validIsoDate } from "./km";

export type Cell = string | number | boolean | null | string[];
export type Row = Record<string, Cell>;

export const PAGE_SIZE = 20;

export const CLASSIFICATIONS = ["Public", "Internal", "Confidential", "Highly Confidential", "Restricted"] as const;

export const TENANT_STATUSES = ["draft", "active", "suspended", "archived"] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

/** Organisations are never deleted here: suspension keeps the data, archiving is final. */
export const TENANT_TRANSITIONS: Record<TenantStatus, readonly TenantStatus[]> = {
  draft: ["active", "archived"],
  active: ["suspended", "archived"],
  suspended: ["active", "archived"],
  archived: [],
};

export function isTenantStatus(v: string): v is TenantStatus {
  return (TENANT_STATUSES as readonly string[]).includes(v);
}

export function canChangeTenantStatus(from: string, to: string): boolean {
  return isTenantStatus(from) && (TENANT_TRANSITIONS[from] as readonly string[]).includes(to);
}

/** The permission a status change needs; each kind of change is granted separately. */
export function tenantStatusPermission(from: string, to: string): string {
  if (to === "archived") return "tenant.archive.platform";
  if (from === "draft") return "tenant.update.platform";
  return "tenant.suspend.platform";
}

export const MEMBER_STATUSES = ["active", "suspended", "deactivated"] as const;

export type RoleScope = "platform" | "tenant";

/** Inside an organisation only organisation roles can be handed out — never a platform role such as Super User. */
export function canAssignInTenant(role: { scope: string; status: string } | null | undefined): boolean {
  return !!role && role.scope === "tenant" && role.status === "active";
}

/** A role may only hold permissions of its own scope, so an organisation role can never gain platform powers. */
export function permissionFitsRole(permissionScope: string, roleScope: string): boolean {
  return permissionScope === roleScope;
}

export interface RoleChange {
  /** The person making the change holds this role themselves, in any organisation or on the platform. */
  callerHoldsRole: boolean;
  roleScope: string;
  /** Permission keys the change would add to the role. */
  added: readonly string[];
  /** Platform permission keys the person already holds. */
  callerPlatformPermissions: readonly string[];
  /** The change would switch an inactive role back on. */
  reactivates: boolean;
}

/**
 * A person who manages roles must not be able to widen their own powers: they cannot add permissions to,
 * or switch back on, a role they hold, and cannot put into a platform role a permission they lack.
 * Returns the reason for refusing, or null when the change may go ahead.
 */
export function roleChangeRefusal(c: RoleChange): string | null {
  if (c.callerHoldsRole && c.added.length > 0) return "You cannot add permissions to a role you hold yourself. Ask another Super User to make this change.";
  if (c.callerHoldsRole && c.reactivates) return "You cannot switch a role you hold yourself back on. Ask another Super User to make this change.";
  if (c.roleScope === "platform") {
    const lacking = c.added.filter((k) => !c.callerPlatformPermissions.includes(k));
    if (lacking.length > 0) return `You cannot grant platform permissions you do not hold yourself: ${lacking.join(", ")}.`;
  }
  return null;
}

/** Permissions the Super User role must keep, so the platform cannot be locked out of its own governance. */
export const SUPER_USER_REQUIRED = ["role.view.platform", "role.manage.platform", "tenant.view.platform"] as const;

export function normaliseEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 254;
}

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export function isSlug(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(value);
}

// ---------- Organisation configuration ----------

export const MODULES = ["Knowledge", "Capture", "Ask", "Review", "History"] as const;
export const AI_CAPABILITIES = ["Statement extraction", "Hypothesis and connection discovery", "Question answering"] as const;

export const tenantSettingsSchema = z.object({
  timezone: z.string().max(60).default("Europe/London"),
  language: z.string().max(40).default("English"),
  date_format: z.string().max(20).default("DD MMM YYYY"),
  currency: z.string().max(10).default("EUR"),
  user_allocation: z.number().int().min(1).max(100000).default(50),
  storage_gb: z.number().int().min(1).max(100000).default(10),
  modules: z.array(z.string().max(60)).max(20).default([...MODULES]),
  ai_capabilities: z.array(z.string().max(80)).max(20).default([...AI_CAPABILITIES]),
  retention: z.string().max(120).default("Keep until archived"),
  authentication: z.string().max(120).default("Google or Lovable sign-in"),
});
export type TenantSettings = z.infer<typeof tenantSettingsSchema>;

export const tenantGovernanceSchema = z.object({
  categories: z.array(z.string().max(80)).max(60).default(["Observation", "Claim", "Hypothesis", "Decision", "Lesson"]),
  metadata: z.array(z.string().max(80)).max(60).default(["Owner", "Source", "Date", "Classification"]),
  classification_levels: z.array(z.string().max(60)).max(20).default([...CLASSIFICATIONS]),
  approval_required: z.boolean().default(true),
  default_access: z.string().max(80).default("Private to the contributor"),
  retention_years: z.number().int().min(1).max(100).default(7),
});
export type TenantGovernance = z.infer<typeof tenantGovernanceSchema>;

export const tenantDetailsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  tenant_type: z.string().trim().max(80),
  industry: z.string().trim().max(80),
  country: z.string().trim().max(80),
  region: z.string().trim().max(80),
  contact_name: z.string().trim().max(120),
  contact_email: z.string().trim().max(254),
  description: z.string().trim().max(2000),
});
export type TenantDetails = z.infer<typeof tenantDetailsSchema>;

// ---------- Organisation records (teams, programmes, engagements, repositories, structure) ----------

export type RefKind = "members" | "teams" | "programmes" | "engagements" | "business_units";
export type FieldType = "text" | "textarea" | "date" | "number" | "select" | "ref" | "multi" | "bool";

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: readonly string[];
  ref?: RefKind;
  join?: { table: string; own: string; other: string };
  hint?: string;
}

export interface EntityDef {
  table: string;
  singular: string;
  plural: string;
  viewPermission: string;
  managePermission: string;
  statuses: readonly string[];
  search: readonly string[];
  list: readonly string[];
  fields: readonly FieldDef[];
  /** Label of the action that sets each status, shown as a button on the record. */
  statusActions: Record<string, string>;
}

const classification: FieldDef = { name: "classification", label: "Access classification", type: "select", options: CLASSIFICATIONS, required: true };

export const ENTITIES = {
  business_units: {
    table: "business_units",
    singular: "unit",
    plural: "Organisation structure",
    viewPermission: "dashboard.view.tenant",
    managePermission: "organisation.manage.tenant",
    statuses: ["active", "inactive"],
    search: ["name"],
    list: ["name", "kind", "parent_id", "status"],
    statusActions: { active: "Reactivate", inactive: "Deactivate" },
    fields: [
      { name: "name", label: "Name", type: "text", required: true },
      { name: "kind", label: "Kind", type: "select", required: true, options: ["business_unit", "service_line", "department", "capability", "geography"] },
      { name: "parent_id", label: "Sits under", type: "ref", ref: "business_units" },
    ],
  },
  teams: {
    table: "teams",
    singular: "team",
    plural: "Teams",
    viewPermission: "team.view.tenant",
    managePermission: "team.manage.tenant",
    statuses: ["active", "inactive"],
    search: ["name", "description", "service_line"],
    list: ["name", "lead_id", "business_unit_id", "member_ids", "status"],
    statusActions: { active: "Reactivate", inactive: "Deactivate" },
    fields: [
      { name: "name", label: "Team name", type: "text", required: true },
      { name: "description", label: "Description", type: "textarea" },
      { name: "lead_id", label: "Team lead", type: "ref", ref: "members" },
      { name: "business_unit_id", label: "Business unit", type: "ref", ref: "business_units" },
      { name: "service_line", label: "Service line", type: "text" },
      { name: "member_ids", label: "Members", type: "multi", ref: "members", join: { table: "team_members", own: "team_id", other: "user_id" } },
    ],
  },
  programmes: {
    table: "programmes",
    singular: "programme",
    plural: "Programmes",
    viewPermission: "programme.view.tenant",
    managePermission: "programme.manage.tenant",
    statuses: ["planned", "active", "on_hold", "completed", "archived"],
    search: ["name", "code", "client"],
    list: ["name", "code", "client", "manager_id", "start_date", "end_date", "status"],
    statusActions: { planned: "Mark planned", active: "Mark active", on_hold: "Put on hold", completed: "Mark completed", archived: "Archive" },
    fields: [
      { name: "name", label: "Programme name", type: "text", required: true },
      { name: "code", label: "Programme identifier", type: "text", required: true, hint: "Unique within the organisation" },
      { name: "client", label: "Client or business unit", type: "text" },
      { name: "description", label: "Description", type: "textarea" },
      { name: "sponsor", label: "Programme sponsor", type: "text" },
      { name: "manager_id", label: "Programme manager", type: "ref", ref: "members" },
      { name: "start_date", label: "Start date", type: "date" },
      { name: "end_date", label: "End date", type: "date" },
      classification,
    ],
  },
  engagements: {
    table: "engagements",
    singular: "engagement",
    plural: "Engagements",
    viewPermission: "engagement.view.tenant",
    managePermission: "engagement.manage.tenant",
    statuses: ["planned", "active", "on_hold", "closed", "archived"],
    search: ["name", "code", "client"],
    list: ["name", "code", "programme_id", "manager_id", "team_ids", "end_date", "status"],
    statusActions: { planned: "Mark planned", active: "Mark active", on_hold: "Put on hold", closed: "Close", archived: "Archive" },
    fields: [
      { name: "name", label: "Engagement name", type: "text", required: true },
      { name: "code", label: "Engagement identifier", type: "text", required: true, hint: "Unique within the organisation" },
      { name: "programme_id", label: "Parent programme", type: "ref", ref: "programmes" },
      { name: "client", label: "Client", type: "text" },
      { name: "partner", label: "Engagement partner", type: "text" },
      { name: "manager_id", label: "Engagement manager", type: "ref", ref: "members" },
      { name: "team_ids", label: "Delivery teams", type: "multi", ref: "teams", join: { table: "engagement_teams", own: "engagement_id", other: "team_id" } },
      { name: "start_date", label: "Start date", type: "date" },
      { name: "end_date", label: "End date", type: "date" },
      { name: "industry", label: "Industry", type: "text" },
      { name: "service_line", label: "Service line", type: "text" },
      { name: "engagement_type", label: "Engagement type", type: "text" },
      { name: "theme", label: "Transformation theme", type: "text" },
      classification,
    ],
  },
  repositories: {
    table: "repositories",
    singular: "repository",
    plural: "Knowledge repositories",
    viewPermission: "repository.view.tenant",
    managePermission: "repository.manage.tenant",
    statuses: ["active", "archived"],
    search: ["name", "description", "purpose"],
    list: ["name", "engagement_id", "programme_id", "owner_id", "classification", "status"],
    statusActions: { active: "Restore", archived: "Archive" },
    fields: [
      { name: "name", label: "Repository name", type: "text", required: true },
      { name: "description", label: "Description", type: "textarea" },
      { name: "purpose", label: "Purpose", type: "text" },
      { name: "programme_id", label: "Programme", type: "ref", ref: "programmes" },
      { name: "engagement_id", label: "Engagement", type: "ref", ref: "engagements" },
      { name: "owner_id", label: "Repository owner", type: "ref", ref: "members" },
      classification,
      { name: "retention_policy", label: "Retention policy", type: "text" },
      { name: "review_months", label: "Review every (months)", type: "number", required: true },
      { name: "approval_required", label: "Contributions need approval", type: "bool" },
    ],
  },
} as const satisfies Record<string, EntityDef>;

export type EntityKey = keyof typeof ENTITIES;
export const ENTITY_KEYS = Object.keys(ENTITIES) as EntityKey[];

export function entityDef(key: EntityKey): EntityDef {
  return ENTITIES[key];
}

export type RecordCheck =
  | { ok: true; columns: Record<string, string | number | boolean | null>; multi: Record<string, string[]> }
  | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Checks a submitted record against its definition. Unknown fields are dropped, never saved. */
export function checkRecord(def: EntityDef, values: Record<string, unknown>): RecordCheck {
  const columns: Record<string, string | number | boolean | null> = {};
  const multi: Record<string, string[]> = {};
  for (const f of def.fields) {
    const raw = values[f.name];
    const missing = `${f.label} is required.`;
    switch (f.type) {
      case "text":
      case "textarea": {
        const text = typeof raw === "string" ? raw.trim() : "";
        if (f.required && !text) return { ok: false, error: missing };
        if (text.length > (f.type === "text" ? 200 : 4000)) return { ok: false, error: `${f.label} is too long.` };
        columns[f.name] = text;
        break;
      }
      case "select": {
        const text = typeof raw === "string" ? raw : "";
        if (!(f.options ?? []).includes(text)) return { ok: false, error: `Choose a value for ${f.label}.` };
        columns[f.name] = text;
        break;
      }
      case "date": {
        if (raw === null || raw === undefined || raw === "") {
          if (f.required) return { ok: false, error: missing };
          columns[f.name] = null;
          break;
        }
        const day = validIsoDate(typeof raw === "string" ? raw : "");
        if (!day) return { ok: false, error: `${f.label} is not a valid date.` };
        columns[f.name] = day;
        break;
      }
      case "number": {
        const n = typeof raw === "number" ? raw : Number(raw);
        if (!Number.isInteger(n) || n < 1 || n > 120) return { ok: false, error: `${f.label} must be a whole number from 1 to 120.` };
        columns[f.name] = n;
        break;
      }
      case "bool":
        columns[f.name] = raw === true;
        break;
      case "ref": {
        if (raw === null || raw === undefined || raw === "") {
          if (f.required) return { ok: false, error: missing };
          columns[f.name] = null;
          break;
        }
        if (typeof raw !== "string" || !UUID.test(raw)) return { ok: false, error: `${f.label} is not valid.` };
        columns[f.name] = raw;
        break;
      }
      case "multi": {
        const list = Array.isArray(raw) ? raw : [];
        if (list.length > 500 || !list.every((x): x is string => typeof x === "string" && UUID.test(x)))
          return { ok: false, error: `${f.label} is not valid.` };
        multi[f.name] = [...new Set(list)];
        break;
      }
    }
  }
  const start = columns["start_date"];
  const end = columns["end_date"];
  if (typeof start === "string" && typeof end === "string" && end < start)
    return { ok: false, error: "The end date is before the start date." };
  return { ok: true, columns, multi };
}

// ---------- Screen helpers ----------

/** Table state kept in the page address so a filtered view can be shared or reloaded. */
export const adminSearch = z.object({
  q: z.string().optional().catch(undefined),
  status: z.string().optional().catch(undefined),
  tenant: z.string().optional().catch(undefined),
  role: z.string().optional().catch(undefined),
  outcome: z.string().optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
});
export type AdminSearch = z.infer<typeof adminSearch>;

export function adminHead(title: string, description: string) {
  const full = `${title} — Cognitive KM`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}

/** The parts of a sign-in account record that show whether its email address was confirmed. */
export interface AccountEmailRecord {
  email?: string | null | undefined;
  email_confirmed_at?: string | null | undefined;
  identities?: { identity_data?: Record<string, unknown> | null | undefined }[] | null | undefined;
}

/**
 * The address an invitation may be matched against, or "" when there is none.
 * An invitation grants a role, so the address must be confirmed on the account and by the
 * sign-in method that supplied it; an address someone merely typed or claimed never counts.
 */
export function confirmedEmail(account: AccountEmailRecord | null | undefined): string {
  if (!account?.email || !account.email_confirmed_at) return "";
  const email = normaliseEmail(account.email);
  if (!email) return "";
  const confirmedBySignIn = (account.identities ?? []).some((identity) => {
    const data = identity.identity_data;
    return (
      !!data &&
      data["email_verified"] === true &&
      typeof data["email"] === "string" &&
      normaliseEmail(data["email"]) === email
    );
  });
  return confirmedBySignIn ? email : "";
}

/** What the person who sent an invitation may do today, in the invitation's organisation. */
export interface InviterStanding {
  /** Holds "assign organisation roles" in that organisation. */
  assignsRoles: boolean;
  /** Holds "manage people" in that organisation. */
  managesPeople: boolean;
  /** Holds the platform right to assign an organisation's Admins. */
  assignsAdmins: boolean;
}

/**
 * Whether a waiting invitation may still take effect. An invitation is a role given in advance,
 * so it only stands while the person who sent it could still give that role today.
 * An invitation with no sender is honoured only for a platform role: those are created by setup alone.
 */
export function invitationStands(
  invitation: {
    invitedBy: string | null;
    tenantId: string | null;
    role: { key: string; scope: string; status: string } | null | undefined;
  },
  inviter: InviterStanding | null,
): boolean {
  const role = invitation.role;
  if (!role || role.status !== "active") return false;
  if (!invitation.tenantId) return role.scope === "platform" && !invitation.invitedBy;
  if (!canAssignInTenant(role) || !invitation.invitedBy || !inviter) return false;
  if (inviter.assignsRoles && inviter.managesPeople) return true;
  return inviter.assignsAdmins && role.key === "admin";
}
