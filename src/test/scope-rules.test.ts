import { describe, expect, it } from "vitest";

import { resolveStatements } from "@/lib/km-answer";
import { cleanScope, nextScopeVersion, readScopeDefinition, scopeLines } from "@/lib/km-governance";

describe("scope of an accepted hypothesis (Phase 1.5, section 5)", () => {
  it("requires a real scope statement", () => {
    expect(readScopeDefinition(null)).toBeNull();
    expect(readScopeDefinition({})).toBeNull();
    expect(readScopeDefinition({ statement: "Ireland" })).toBeNull();
    expect(readScopeDefinition({ statement: "Large technology transformation programmes in Ireland." })).not.toBeNull();
  });

  it("keeps only the boundaries that were stated", () => {
    const scope = cleanScope({
      statement: "  Large technology transformation programmes in Ireland.  ",
      dimensions: { geography: ["Ireland", " "], programme: [], exclusions: ["Small standalone projects"] },
      from: "2024-01-01",
    });
    expect(scope).toEqual({
      statement: "Large technology transformation programmes in Ireland.",
      geography: ["Ireland"],
      exclusions: ["Small standalone projects"],
      time_period: { from: "2024-01-01" },
    });
    expect(readScopeDefinition(scope)).not.toBeNull();
  });

  it("rejects a period that is not a calendar date", () => {
    expect(readScopeDefinition({ statement: "Large programmes in Ireland.", time_period: { from: "last year" } })).toBeNull();
  });

  it("describes a scope with its statement first, then each boundary", () => {
    const scope = readScopeDefinition({
      statement: "Large technology transformation programmes.",
      geography: ["Ireland"],
      maturity_level: ["Established PMO"],
      exclusions: ["Small standalone projects", "Programmes without central governance"],
      time_period: { from: "2024-01-01", to: "2026-12-31" },
    });
    expect(scope && scopeLines(scope)).toEqual([
      "Large technology transformation programmes.",
      "Geography: Ireland",
      "Maturity level: Established PMO",
      "Exclusions: Small standalone projects; Programmes without central governance",
      "Period: 2024-01-01 to 2026-12-31",
    ]);
  });

  it("numbers a revised scope after every earlier version, never reusing one", () => {
    expect(nextScopeVersion([])).toBe(1);
    expect(nextScopeVersion([{ version: 1 }])).toBe(2);
    expect(nextScopeVersion([{ version: 3 }, { version: 1 }, { version: 2 }])).toBe(4);
  });
});

describe("where an answer's statement applies", () => {
  const idOf = (n: number) => (n === 1 ? "a" : undefined);
  it("carries the applicability of a statement that rests on recorded items", () => {
    const [s] = resolveStatements(
      [{ text: "Holds in large Irish programmes.", label: "validated", items: [1], applies: "different_scope" }],
      idOf,
      new Set([1]),
      new Set(),
    );
    expect(s?.applicability).toBe("different_scope");
    expect(s?.unsupported).toBe(false);
  });
  it("gives no applicability to a statement with nothing behind it", () => {
    const [s] = resolveStatements([{ text: "Holds everywhere.", label: "validated", items: [9], applies: "direct" }], idOf, new Set(), new Set());
    expect(s?.unsupported).toBe(true);
    expect(s?.applicability).toBe("");
  });
});
