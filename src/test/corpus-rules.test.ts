import { describe, expect, it } from "vitest";

import { countIndependentOrigins, isRestricted, originKey, originKeys, referenceIndex, withoutRestricted } from "@/lib/km";
import { resolveStatements, stripItemNumbers } from "@/lib/km-answer";
import { guessDate, isReferenceFile, matchRegister, parseSourceRegister, promptsIn } from "@/lib/km-import";

describe("source independence", () => {
  it("counts documents in one source family as a single voice", () => {
    const report = { id: "s1", source_family: "FAMILY-VENDOR-A" };
    const deck = { id: "s2", source_family: "family-vendor-a" };
    const pilot = { id: "s3", source_family: "FAMILY-PILOT" };
    const supporters = [
      { id: "a", origin: originKey(report) },
      { id: "b", origin: originKey(deck) },
      { id: "c", origin: originKey(pilot) },
    ];
    expect(countIndependentOrigins(supporters)).toBe(2);
  });
  it("does not count unknown sources as independent; registered source codes establish lineage", () => {
    const supporters = [
      { id: "a", origin: originKey({ id: "s1", source_family: null }) },
      { id: "b", origin: originKey({ id: "s2", source_family: null }) },
      { id: "c", origin: originKey({ id: "s3", source_family: null }) },
    ];
    expect(countIndependentOrigins(supporters)).toBe(0);
    expect(
      countIndependentOrigins([
        { id: "a", origin: originKey({ id: "s1", source_family: null, reference_code: "SRC-001" }) },
        { id: "b", origin: originKey({ id: "s2", source_family: null, reference_code: "SRC-002" }) },
      ]),
    ).toBe(2);
  });
  it("resolves repeated registered source codes, but never promotes an unresolved citation to an origin", () => {
    const sources = [
      { id: "s1", source_family: "family-a", reference_code: "SRC-001" },
      { id: "s2", source_family: null, reference_code: "SRC-002" },
    ];
    const index = referenceIndex(sources);
    expect(originKeys(sources[1], { cites: "SRC-002" }, index)).toEqual(["source:s2"]);
    expect(originKeys(sources[1], { cites: "Unregistered source" }, index)).toEqual([]);
  });
});

describe("restricted knowledge", () => {
  const items = [
    { id: 1, classification: "Internal", details: {} },
    { id: 2, classification: "Highly Restricted", details: {} },
    { id: 3, classification: null, details: { restricted: true } },
  ];
  const restricted = (i: (typeof items)[number]) => isRestricted(i.classification, i.details);
  it("is left out by default and counted", () => {
    const result = withoutRestricted(items, restricted, false);
    expect(result.kept.map((i) => i.id)).toEqual([1]);
    expect(result.excluded).toBe(2);
  });
  it("is included only when asked for", () => {
    expect(withoutRestricted(items, restricted, true)).toEqual({ kept: items, excluded: 0 });
  });
});

describe("answers rest on recorded items", () => {
  const idOf = (n: number) => ({ 1: "id-1", 2: "id-2" })[n];
  it("drops references to items that were never supplied", () => {
    const [s] = resolveStatements([{ text: "Handling time fell 19%.", label: "", items: [1, 7, 1] }], idOf, new Set([1]), new Set());
    expect(s?.item_ids).toEqual(["id-1"]);
    expect(s?.unsupported).toBe(false);
  });
  it("marks a statement with no recorded item as unsupported, never as a finding", () => {
    const [s] = resolveStatements([{ text: "Ownership causes productivity.", label: "", items: [9] }], idOf, new Set(), new Set());
    expect(s?.unsupported).toBe(true);
  });
  it("does not treat a valid item id as evidence until the support check passes", () => {
    const [s] = resolveStatements(
      [{ text: "Ownership causes productivity.", label: "", items: [1] }],
      idOf,
      new Set(),
      new Set(),
    );
    expect(s).toMatchObject({ item_ids: [], unverified_item_ids: ["id-1"], unsupported: true });
  });
  it("distinguishes verified support, unverified citations, and generated proposals", () => {
    const [s] = resolveStatements(
      [{ text: "Roles improved productivity.", label: "", items: [1, 2, 3] }],
      (n) => ({ 1: "evidence", 2: "weak", 3: "proposal" })[n],
      new Set([1]),
      new Set([3]),
    );
    expect(s).toMatchObject({
      item_ids: ["evidence"],
      unverified_item_ids: ["weak"],
      proposal_item_ids: ["proposal"],
      unsupported: false,
    });
  });
});

describe("answer wording", () => {
  it("removes request-only reference numbers from prose", () => {
    expect(stripItemNumbers("Gains were 6-9% (items: 12, 19) in 2026 [3, 4].")).toBe("Gains were 6-9% in 2026.");
    expect(stripItemNumbers("The 19% figure (a pilot result) stands.")).toBe("The 19% figure (a pilot result) stands.");
  });
});

describe("importing a folder", () => {
  const register = parseSourceRegister(
    'source_id,source_name,source_type,source_family,created_date,owner,scope,classification,notes\n' +
      'SRC-003,Vendor Productivity Benchmark,third-party report,FAMILY-VENDOR-A,2024-04-12,Technology Workstream,External,Internal,"Vendor-sponsored, benchmark"\n' +
      "SRC-004,Vendor Benchmark Summary Deck,internal presentation,FAMILY-VENDOR-A,2024-05-03,Technology Workstream,Organisation,Internal,Derived\n" +
      "SRC-010,2026 Benefits Assurance,assurance report,FAMILY-ASSURANCE,2026-10-18,Finance Transformation,Organisation,Restricted,Independent\n",
  );
  it("reads a source register and matches it to files by name", () => {
    expect(register).toHaveLength(3);
    expect(register?.[0]?.notes).toBe("Vendor-sponsored, benchmark");
    const match = matchRegister(register ?? [], "Benefits_Assurance_Report_2026-10.docx", "Horizon Benefits Assurance — 18 October 2026");
    expect(match?.classification).toBe("Restricted");
    expect(matchRegister(register ?? [], "Vendor_Productivity_Benchmark_Extract.docx", "")?.family).toBe("FAMILY-VENDOR-A");
    expect(matchRegister(register ?? [], "RAID_Log_Extract.docx", "Horizon RAID Log")).toBeNull();
  });
  it("does not treat an ordinary table as a register", () => {
    expect(parseSourceRegister("id,type,description\nR-014,Risk,Data defects")).toBeNull();
  });
  it("keeps instructions and test prompts out of the evidence", () => {
    expect(isReferenceFile("START_HERE.md")).toBe(true);
    expect(isReferenceFile("Synthetic_User_Test_Prompts.md")).toBe(true);
    expect(isReferenceFile("SteerCo_Minutes_2025-03-20.docx")).toBe(false);
    expect(promptsIn("# Prompts\n\n1. Was the threshold waived?\n2. Not a question\n")).toEqual(["Was the threshold waived?"]);
  });
  it("reads dates from file names", () => {
    expect(guessDate("SteerCo_Minutes_2025-03-20.docx")).toBe("2025-03-20");
    expect(guessDate("Data_Migration_Readiness_Report_2026-06.docx")).toBe("2026-06-01");
    expect(guessDate("Change_Adoption_Review_2026-Q3.docx")).toBe("2026-07-01");
    expect(guessDate("RAID_Log_Extract.docx")).toBeNull();
  });
});
