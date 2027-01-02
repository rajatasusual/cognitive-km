import { describe, expect, it } from "vitest";

import { confirmedSide, independentOrigins } from "@/lib/km-confidence";
import { assembleInvestigation, hasTriggeredFalsifier, type RawInvestigation, type ReadItem } from "@/lib/km-evidence";
import { evidenceNeighbourhood, investigationFingerprint } from "@/lib/km-investigation";

const H = "h";
const sources = new Map([
  ["s1", { id: "s1", source_family: "SteerCo-2024-02" }],
  ["s2", { id: "s2", source_family: "steerco-2024-02 " }],
  ["s3", { id: "s3", source_family: "SteerCo-2024-02" }],
  ["s4", { id: "s4", source_family: "SteerCo-2024-02" }],
  ["s5", { id: "s5", source_family: "SteerCo-2024-02" }],
  ["m1", { id: "m1", source_family: "Ops-dashboard" }],
  ["n1", { id: "n1", source_family: null }],
]);
const item = (id: string, source: string | null, origin = "extracted") => ({ id, origin, source_id: source });
const items = new Map(
  [item("a", "s1"), item("b", "s2"), item("c", "s3"), item("d", "s4"), item("e", "s5"), item("m", "m1"), item("n", "n1"), item("g", null, "generated"), item(H, null, "human")].map(
    (i) => [i.id, i],
  ),
);
const link = (from: string, to: string, type: string, status = "supported") => ({
  source_object_id: from,
  target_object_id: to,
  type,
  status,
});

describe("independent origins (scenario A: false corroboration)", () => {
  it("counts five documents repeating one steering committee statement as one origin", () => {
    const links = ["a", "b", "c", "d", "e"].map((id) => link(id, H, "supports"));
    const side = confirmedSide(H, links, items, sources, "support");
    expect(side.item_ids).toHaveLength(5);
    expect(side.independent_origins).toBe(1);
  });

  it("counts a second origin only when it is really separate", () => {
    const links = [link("a", H, "supports"), link("b", H, "supports"), link("m", H, "supports")];
    expect(confirmedSide(H, links, items, sources, "support").independent_origins).toBe(2);
  });

  it("joins two origins when one item is derived from the other", () => {
    const links = [link("a", H, "supports"), link("m", H, "supports"), link("m", "a", "derived_from", "candidate")];
    expect(confirmedSide(H, links, items, sources, "support").independent_origins).toBe(1);
    const rejected = [link("a", H, "supports"), link("m", H, "supports"), link("m", "a", "derived_from", "rejected")];
    expect(confirmedSide(H, rejected, items, sources, "support").independent_origins).toBe(2);
  });

  it("never counts candidate links or generated items as evidence", () => {
    const links = [link("a", H, "supports", "candidate"), link("g", H, "supports"), link("m", H, "supports", "assessed")];
    const side = confirmedSide(H, links, items, sources, "support");
    expect(side.item_ids).toEqual(["m"]);
    expect(side.independent_origins).toBe(1);
  });

  it("reads direction: support points at the hypothesis, contradiction counts either way", () => {
    const links = [link(H, "a", "supports"), link(H, "m", "contradicts"), link("n", H, "contradicts")];
    expect(confirmedSide(H, links, items, sources, "support").item_ids).toEqual([]);
    expect(confirmedSide(H, links, items, sources, "oppose").item_ids.sort()).toEqual(["m", "n"]);
  });
});

const read: ReadItem[] = [
  { id: "a", title: "SteerCo minute", origin: "extracted", origin_key: "family:steerco-2024-02", standing: "reported" },
  { id: "b", title: "Deck repeating the minute", origin: "extracted", origin_key: "family:steerco-2024-02", standing: "reported" },
  { id: "m", title: "Ops measurement", origin: "extracted", origin_key: "family:ops-dashboard", standing: "measured" },
  { id: "g", title: "Generated idea", origin: "generated", origin_key: "item:g", standing: "" },
];
const raw = (over: Partial<RawInvestigation>): RawInvestigation => ({
  items: [],
  supporting_explanation: "",
  opposing_explanation: "",
  limitations: [],
  falsifiers: [],
  assumptions: [],
  overall_assessment: "supporting",
  recommended_action: "consider_supported",
  unresolved_questions: [],
  evidence_gaps: [],
  ...over,
});
const assemble = (r: RawInvestigation, falsifiers = ["Cycle time rises after roles are clarified."], assumptions = ["Teams use the new roles."]) =>
  assembleInvestigation({
    hypothesisId: H,
    proposition: "Clear roles raise productivity.",
    mechanism: "Fewer hand-offs.",
    falsifiers,
    assumptions,
    items: read,
    raw: r,
    originsOf: (ids) =>
      independentOrigins(
        ids.map((id) => items.get(id)).filter((i): i is NonNullable<typeof i> => !!i),
        sources,
        [],
      ),
    excludedRestricted: 3,
    generatedAt: "2026-12-28T00:00:00.000Z",
  });
const assessed = (n: number, stance: RawInvestigation["items"][number]["stance"], falsifier = 0) => ({
  n,
  stance,
  relevance: "direct" as const,
  falsifier,
  rationale: "Applies to 2025.",
});

describe("investigation report", () => {
  it("drops references to items that were not supplied", () => {
    const result = assemble(raw({ items: [assessed(1, "supports"), assessed(99, "supports"), assessed(0, "contradicts")] }));
    expect(result.supporting_evidence.item_ids).toEqual(["a"]);
    expect(result.opposing_evidence.item_ids).toEqual([]);
    expect(result.assessments).toHaveLength(1);
  });

  it("reports origins separately from the number of items", () => {
    const result = assemble(raw({ items: [assessed(1, "supports"), assessed(2, "supports")] }));
    expect(result.supporting_evidence.item_ids).toHaveLength(2);
    expect(result.supporting_evidence.independent_origins).toBe(1);
    expect(result.recommended_action).toBe("continue_investigation");
  });

  it("never treats a generated item as evidence", () => {
    const result = assemble(raw({ items: [assessed(4, "supports")] }));
    expect(result.supporting_evidence.item_ids).toEqual([]);
    expect(result.assessments[0]?.stance).toBe("context");
    expect(result.overall_assessment).toBe("insufficient_evidence");
  });

  it("gives every recorded falsifier and assumption an explicit assessment", () => {
    const result = assemble(raw({ items: [assessed(1, "supports")] }), ["First falsifier", "Second falsifier"], ["One", "Two"]);
    expect(result.falsifier_results.map((f) => f.status)).toEqual(["not_tested", "not_tested"]);
    expect(result.assumption_assessment.map((a) => a.status)).toEqual(["untested", "untested"]);
  });

  it("marks a judgement with no recorded item behind it as unsupported, not as a finding", () => {
    const result = assemble(
      raw({
        items: [assessed(1, "supports")],
        falsifiers: [{ index: 1, status: "triggered", items: [42], explanation: "It happened." }],
        assumptions: [{ index: 1, status: "supported", items: [], explanation: "Seems fine." }],
      }),
    );
    expect(result.falsifier_results[0]).toMatchObject({ status: "not_tested", unsupported: true, supporting_item_ids: [] });
    expect(result.assumption_assessment[0]).toMatchObject({ status: "untested", unsupported: true });
    expect(hasTriggeredFalsifier(result)).toBe(false);
  });

  it("flags a triggered falsifier and recommends reassessment, never support (scenario C)", () => {
    const result = assemble(
      raw({
        items: [assessed(1, "supports"), assessed(3, "contradicts", 1)],
        falsifiers: [{ index: 1, status: "triggered", items: [3], explanation: "Cycle time rose in 2025." }],
      }),
    );
    expect(hasTriggeredFalsifier(result)).toBe(true);
    expect(result.falsifier_results[0]?.supporting_item_ids).toEqual(["m"]);
    expect(result.recommended_action).toBe("revise_hypothesis");
    expect(result.overall_assessment).toBe("mixed");
    // The report carries no status: deciding is left to a person.
    expect(Object.keys(result)).not.toContain("epistemic_status");
  });

  it("does not recommend contesting or rejecting without opposing evidence", () => {
    const result = assemble(raw({ items: [assessed(1, "supports")], overall_assessment: "challenging", recommended_action: "consider_rejected" }));
    expect(result.overall_assessment).toBe("mixed");
    expect(result.recommended_action).toBe("continue_investigation");
  });

  it("records a gap when nothing that would prove it wrong has been written down", () => {
    expect(assemble(raw({}), []).evidence_gaps[0]).toContain("prove this hypothesis wrong");
  });

  it("keeps the count of restricted items left out", () => {
    expect(assemble(raw({})).excluded_restricted).toBe(3);
  });
});

describe("what an investigation reads", () => {
  const candidates = [
    { id: "near", title: "Operating model maturity and AI productivity", content: "Mature teams adopted the assistant faster." },
    { id: "linked", title: "Unrelated wording", content: "Canteen menu." },
    { id: "far", title: "Office move", content: "Desks were relocated." },
  ];
  it("takes linked items and items close in wording, and never the hypothesis itself", () => {
    const ids = evidenceNeighbourhood(
      { id: H, text: "Operating model maturity drives AI productivity" },
      candidates,
      [link(H, "linked", "derived_from", "candidate")],
    );
    expect(ids).toContain("near");
    expect(ids).toContain("linked");
    expect(ids).not.toContain("far");
    expect(ids).not.toContain(H);
  });

  it("identifies an unchanged request so the saved report is reused, and a changed one so it is not", () => {
    const base = {
      request: { input: "complete prompt input", instructions: "prompt v1" },
      hypothesis: { id: H, proposition: "p", mechanism: "m", assumptions: ["a"], falsifiers: ["f"] },
      evidence: [{ id: "1", content: "evidence", updated_at: "t1" }, { id: "2", content: "more", updated_at: "t2" }],
      relationships: [{ from: "1", to: H, type: "supports", status: "supported" }],
      sources: [{ id: "s1", title: "Report", family: "family-a", reference_code: "SRC-001" }],
      excludedRestricted: 2,
      includeRestricted: false,
      scope: "",
      model: "model-a",
      provider: "openrouter",
      promptVersion: "1",
    };
    expect(investigationFingerprint({ ...base, evidence: base.evidence.map((item) => ({ ...item })) })).toBe(
      investigationFingerprint(base),
    );
    expect(investigationFingerprint({ ...base, request: { input: "complete prompt input", instructions: "prompt v2" } })).not.toBe(
      investigationFingerprint(base),
    );
    expect(investigationFingerprint({ ...base, relationships: [{ ...base.relationships[0], status: "rejected" }] })).not.toBe(
      investigationFingerprint(base),
    );
    expect(investigationFingerprint({ ...base, sources: [{ ...base.sources[0], family: "family-b" }] })).not.toBe(
      investigationFingerprint(base),
    );
    expect(investigationFingerprint({ ...base, includeRestricted: true })).not.toBe(investigationFingerprint(base));
    expect(investigationFingerprint({ ...base, excludedRestricted: 3 })).not.toBe(investigationFingerprint(base));
    expect(investigationFingerprint({ ...base, evidence: [{ ...base.evidence[0], updated_at: "t9" }, base.evidence[1]!] })).not.toBe(
      investigationFingerprint(base),
    );
    expect(investigationFingerprint({ ...base, model: "model-b" })).not.toBe(
      investigationFingerprint(base),
    );
    expect(investigationFingerprint({ ...base, promptVersion: "2" })).not.toBe(
      investigationFingerprint(base),
    );
  });
});
