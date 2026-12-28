import { describe, expect, it } from "vitest";

import {
  ENTITIES,
  canAssignInTenant,
  canChangeTenantStatus,
  checkRecord,
  confirmedEmail,
  invitationStands,
  isEmail,
  isSlug,
  permissionFitsRole,
  slugify,
  tenantStatusPermission,
} from "@/lib/admin-rules";

const ID = "3f2c1a9e-7b4d-4c2a-9e1f-0a1b2c3d4e5f";

describe("role restrictions", () => {
  it("never lets a platform role such as Super User be assigned inside an organisation", () => {
    expect(canAssignInTenant({ scope: "platform", status: "active" })).toBe(false);
    expect(canAssignInTenant({ scope: "tenant", status: "active" })).toBe(true);
  });

  it("refuses roles that are switched off or missing", () => {
    expect(canAssignInTenant({ scope: "tenant", status: "inactive" })).toBe(false);
    expect(canAssignInTenant(null)).toBe(false);
  });

  it("keeps platform permissions out of organisation roles", () => {
    expect(permissionFitsRole("platform", "tenant")).toBe(false);
    expect(permissionFitsRole("tenant", "platform")).toBe(false);
    expect(permissionFitsRole("tenant", "tenant")).toBe(true);
  });
});

describe("organisation lifecycle", () => {
  it("allows suspension and reactivation without any deletion step", () => {
    expect(canChangeTenantStatus("active", "suspended")).toBe(true);
    expect(canChangeTenantStatus("suspended", "active")).toBe(true);
  });

  it("makes archiving final", () => {
    expect(canChangeTenantStatus("archived", "active")).toBe(false);
    expect(canChangeTenantStatus("archived", "suspended")).toBe(false);
  });

  it("does not suspend a draft, and rejects unknown statuses", () => {
    expect(canChangeTenantStatus("draft", "suspended")).toBe(false);
    expect(canChangeTenantStatus("active", "deleted")).toBe(false);
  });

  it("asks for a separate permission to suspend, archive and activate", () => {
    expect(tenantStatusPermission("active", "suspended")).toBe("tenant.suspend.platform");
    expect(tenantStatusPermission("suspended", "active")).toBe("tenant.suspend.platform");
    expect(tenantStatusPermission("active", "archived")).toBe("tenant.archive.platform");
    expect(tenantStatusPermission("draft", "active")).toBe("tenant.update.platform");
  });
});

describe("identifiers and emails", () => {
  it("builds a valid identifier from an organisation name", () => {
    expect(slugify("Northstar Mutual Group")).toBe("northstar-mutual-group");
    expect(isSlug(slugify("Crédit Agricole & Co."))).toBe(true);
  });

  it("rejects malformed identifiers and emails", () => {
    expect(isSlug("No Spaces")).toBe(false);
    expect(isSlug("a")).toBe(false);
    expect(isEmail("someone@example.com")).toBe(true);
    expect(isEmail("someone@")).toBe(false);
  });
});

describe("organisation records", () => {
  const engagement = { name: "Claims redesign", code: "ENG-1", classification: "Confidential" };

  it("drops fields that are not part of the record, such as another organisation's id", () => {
    const res = checkRecord(ENTITIES.engagements, { ...engagement, tenant_id: ID, status: "archived" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.columns).not.toHaveProperty("tenant_id");
      expect(res.columns).not.toHaveProperty("status");
    }
  });

  it("requires a name and an identifier", () => {
    expect(checkRecord(ENTITIES.engagements, { ...engagement, name: " " }).ok).toBe(false);
    expect(checkRecord(ENTITIES.engagements, { ...engagement, code: "" }).ok).toBe(false);
  });

  it("rejects an end date before the start date", () => {
    expect(checkRecord(ENTITIES.engagements, { ...engagement, start_date: "2026-05-01", end_date: "2026-04-01" }).ok).toBe(false);
    expect(checkRecord(ENTITIES.engagements, { ...engagement, start_date: "2026-04-01", end_date: "2026-05-01" }).ok).toBe(true);
  });

  it("rejects references that are not identifiers and classifications outside the list", () => {
    expect(checkRecord(ENTITIES.engagements, { ...engagement, manager_id: "anyone" }).ok).toBe(false);
    expect(checkRecord(ENTITIES.engagements, { ...engagement, team_ids: ["x"] }).ok).toBe(false);
    expect(checkRecord(ENTITIES.engagements, { ...engagement, classification: "Top Secret" }).ok).toBe(false);
  });

  it("keeps delivery teams separate from the record's own columns", () => {
    const res = checkRecord(ENTITIES.engagements, { ...engagement, team_ids: [ID, ID] });
    expect(res.ok && res.multi["team_ids"]).toEqual([ID]);
  });
});

describe("invitations are matched only against a confirmed email", () => {
  const confirmed = {
    email: "Asha@Example.com",
    email_confirmed_at: "2026-12-28T10:00:00Z",
    identities: [{ identity_data: { email: "asha@example.com", email_verified: true } }],
  };

  it("accepts an address confirmed on the account and by the sign-in method", () => {
    expect(confirmedEmail(confirmed)).toBe("asha@example.com");
  });

  it("refuses an address the account has not confirmed", () => {
    expect(confirmedEmail({ ...confirmed, email_confirmed_at: null })).toBe("");
  });

  it("refuses an address the sign-in method reports as unconfirmed or does not report on", () => {
    expect(confirmedEmail({ ...confirmed, identities: [{ identity_data: { email: "asha@example.com", email_verified: false } }] })).toBe("");
    expect(confirmedEmail({ ...confirmed, identities: [{ identity_data: { email: "asha@example.com" } }] })).toBe("");
    expect(confirmedEmail({ ...confirmed, identities: [] })).toBe("");
  });

  it("refuses when the confirmed sign-in method belongs to a different address", () => {
    expect(confirmedEmail({ ...confirmed, identities: [{ identity_data: { email: "someone@else.com", email_verified: true } }] })).toBe("");
  });

  it("refuses a missing account", () => {
    expect(confirmedEmail(null)).toBe("");
  });
});

describe("an invitation only stands while its sender may still give the role", () => {
  const member = { key: "contributor", scope: "tenant", status: "active" };
  const admin = { key: "admin", scope: "tenant", status: "active" };
  const none = { assignsRoles: false, managesPeople: false, assignsAdmins: false };
  const orgAdmin = { assignsRoles: true, managesPeople: true, assignsAdmins: false };
  const superUser = { assignsRoles: false, managesPeople: false, assignsAdmins: true };
  const inv = { invitedBy: ID, tenantId: ID, role: member };

  it("stands while the sender can still assign roles and manage people in that organisation", () => {
    expect(invitationStands(inv, orgAdmin)).toBe(true);
  });

  it("lapses once the sender has lost that right", () => {
    expect(invitationStands(inv, none)).toBe(false);
    expect(invitationStands(inv, { ...orgAdmin, assignsRoles: false })).toBe(false);
    expect(invitationStands(inv, { ...orgAdmin, managesPeople: false })).toBe(false);
    expect(invitationStands(inv, null)).toBe(false);
  });

  it("lets a platform sender stand behind Admin invitations only", () => {
    expect(invitationStands({ ...inv, role: admin }, superUser)).toBe(true);
    expect(invitationStands(inv, superUser)).toBe(false);
  });

  it("lapses when the sender is unknown or the role is switched off, missing or a platform role", () => {
    expect(invitationStands({ ...inv, invitedBy: null }, orgAdmin)).toBe(false);
    expect(invitationStands({ ...inv, role: { ...member, status: "inactive" } }, orgAdmin)).toBe(false);
    expect(invitationStands({ ...inv, role: null }, orgAdmin)).toBe(false);
    expect(invitationStands({ ...inv, role: { key: "super_user", scope: "platform", status: "active" } }, orgAdmin)).toBe(false);
  });

  it("honours a platform invitation only when setup created it, never one sent by a person", () => {
    const platform = { key: "super_user", scope: "platform", status: "active" };
    expect(invitationStands({ invitedBy: null, tenantId: null, role: platform }, null)).toBe(true);
    expect(invitationStands({ invitedBy: ID, tenantId: null, role: platform }, superUser)).toBe(false);
    expect(invitationStands({ invitedBy: null, tenantId: null, role: member }, null)).toBe(false);
  });
});

describe("a role manager cannot widen their own powers", () => {
  const base = { callerHoldsRole: false, roleScope: "platform", added: [] as string[], callerPlatformPermissions: ["role.manage.platform"], reactivates: false };
  it("refuses adding permissions to a role the person holds", async () => {
    const { roleChangeRefusal } = await import("@/lib/admin-rules");
    expect(roleChangeRefusal({ ...base, callerHoldsRole: true, added: ["role.manage.platform"] })).toMatch(/hold yourself/);
  });
  it("refuses switching a held role back on", async () => {
    const { roleChangeRefusal } = await import("@/lib/admin-rules");
    expect(roleChangeRefusal({ ...base, callerHoldsRole: true, reactivates: true })).toMatch(/back on/);
  });
  it("refuses putting an unheld permission into a platform role", async () => {
    const { roleChangeRefusal } = await import("@/lib/admin-rules");
    expect(roleChangeRefusal({ ...base, added: ["tenant.manage.platform"] })).toMatch(/tenant\.manage\.platform/);
  });
  it("allows removing permissions from a held role, and configuring roles the person does not hold", async () => {
    const { roleChangeRefusal } = await import("@/lib/admin-rules");
    expect(roleChangeRefusal({ ...base, callerHoldsRole: true })).toBeNull();
    expect(roleChangeRefusal({ ...base, added: ["role.manage.platform"] })).toBeNull();
    expect(roleChangeRefusal({ ...base, roleScope: "tenant", added: ["user.manage.tenant"] })).toBeNull();
  });
});
