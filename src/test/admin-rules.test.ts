import { describe, expect, it } from "vitest";

import {
  ENTITIES,
  canAssignInTenant,
  canChangeTenantStatus,
  checkRecord,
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
