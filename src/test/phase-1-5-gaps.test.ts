import { describe, expect, it } from "vitest";

import { HYPOTHESIS_STATES, extractedItemType, hasTestableTerms } from "@/lib/km";
import { confirmedSide } from "@/lib/km-confidence";
import { canEditHypothesisTerms } from "@/lib/km-governance";
import { parseSourceRegister } from "@/lib/km-import";
import { MAX_OPEN_SUGGESTIONS, SUGGESTIONS_PER_RUN, chooseSuggestions } from "@/lib/km-investigation";

const H = "h";
const link = (from: string) => ({ source_object_id: from, target_object_id: H, type: "supports", status: "supported" });
const item = (id: string, source: string, cites = "") => ({ id, origin: "extracted", source_id: source, details: { cites } });
const origins = (
  items: ReturnType<typeof item>[],
  sources: { id: string; source_family: string | null; reference_code?: string | null }[],
) =>
  confirmedSide(
    H,
    items.map((i) => link(i.id)),
    new Map(items.map((i) => [i.id, i])),
    new Map(sources.map((s) => [s.id, s])),
    "support",
  ).independent_origins;

describe("repetition recorded only as a named source", () => {
  const assurance = { id: "s10", source_family: "FAMILY-ASSURANCE", reference_code: "SRC-010" };
  const register = { id: "ber", source_family: null };
  const metrics = { id: "ops", source_family: null };
  const raid = { id: "raid", source_family: null };

  it("counts documents that repeat one named source as that source's single voice", () => {
    const items = [
      item("a", "s10"),
      item("b", "ber", "SRC-010"),
      item("c", "ops", "src-010."),
      item("d", "raid", " SRC-010 "),
    ];
    expect(origins(items, [assurance, register, metrics, raid])).toBe(1);
  });

  it("collapses repeats of an identifier even when the named source is not held", () => {
    const items = [item("a", "ber", "ADR-017"), item("b", "ops", "ADR-017"), item("c", "raid", "adr-017")];
    expect(origins(items, [register, metrics, raid])).toBe(1);
  });

  it("still counts an item that repeats nothing as its own document's voice", () => {
    const items = [item("a", "ber", "SRC-010"), item("b", "ber"), item("c", "s10")];
    expect(origins(items, [assurance, register])).toBe(2);
  });

  it("does not treat a description in words as a named source", () => {
    const items = [item("a", "ber", "pilot readout"), item("b", "ops", "pilot readout")];
    expect(origins(items, [register, metrics])).toBe(2);
  });

  it("joins the origins an item says it repeats together", () => {
    const pilot = { id: "s6", source_family: "FAMILY-PILOT", reference_code: "SRC-006" };
    const items = [item("a", "s10"), item("b", "s6")];
    expect(origins(items, [assurance, pilot, raid])).toBe(2);
    expect(origins([...items, item("c", "raid", "SRC-006;SRC-010")], [assurance, pilot, raid])).toBe(1);
  });

  it("reads the register's identifier for each source", () => {
    const entries = parseSourceRegister(
      "source_id,source_name,source_family\nSRC-010,2026 Benefits Assurance,FAMILY-ASSURANCE\n",
    );
    expect(entries?.[0]?.reference).toBe("SRC-010");
    expect(parseSourceRegister("source_name,source_family\nBenefits Assurance,FAMILY-A\n")?.[0]?.reference).toBe("");
  });
});

describe("connections an investigation sends to Review", () => {
  const finding = (id: string, stance: string, relevance = "direct", falsifier: number | null = null, origin = `source:${id}`) => ({
    item_id: id,
    stance,
    relevance,
    falsifier_index: falsifier,
    origin_key: origin,
  });
  const none = () => false;
  const many = Array.from({ length: 12 }, (_, i) => finding(`s${i}`, "supports"));

  it("sends at most five from one investigation and reports the rest as held back", () => {
    expect(SUGGESTIONS_PER_RUN).toBe(5);
    const { chosen, held } = chooseSuggestions(many, { alreadyLinked: none, openSuggestions: 0 });
    expect(chosen).toHaveLength(5);
    expect(held).toBe(7);
  });

  it("never lets more than eight wait in Review for one hypothesis", () => {
    expect(MAX_OPEN_SUGGESTIONS).toBe(8);
    expect(chooseSuggestions(many, { alreadyLinked: none, openSuggestions: 6 }).chosen).toHaveLength(2);
    expect(chooseSuggestions(many, { alreadyLinked: none, openSuggestions: 8 }).chosen).toHaveLength(0);
    expect(chooseSuggestions(many, { alreadyLinked: none, openSuggestions: 11 }).held).toBe(12);
  });

  it("never sends background or weak findings, or a connection that already exists", () => {
    const findings = [finding("a", "context"), finding("b", "supports", "weak"), finding("c", "supports"), finding("d", "contradicts")];
    const { chosen, held } = chooseSuggestions(findings, { alreadyLinked: (a) => a.item_id === "c", openSuggestions: 0 });
    expect(chosen.map((a) => a.item_id)).toEqual(["d"]);
    expect(held).toBe(0);
  });

  it("keeps opposing and qualifying evidence from being crowded out by support", () => {
    const { chosen } = chooseSuggestions([...many, finding("x", "contradicts", "partial"), finding("q", "qualifies", "partial")], {
      alreadyLinked: none,
      openSuggestions: 0,
    });
    expect(chosen.map((a) => a.item_id)).toEqual(["x", "s0", "q", "s1", "s2"]);
  });

  it("puts findings that bear on a falsifier first, then direct evidence, and prefers a new origin", () => {
    const findings = [
      finding("p", "supports", "partial"),
      finding("d1", "supports", "direct", null, "family:a"),
      finding("d2", "supports", "direct", null, "family:a"),
      finding("d3", "supports", "direct", null, "family:b"),
      finding("f", "supports", "partial", 0),
    ];
    const { chosen } = chooseSuggestions(findings, { alreadyLinked: none, openSuggestions: 0, perRun: 3 });
    expect(chosen.map((a) => a.item_id)).toEqual(["f", "d1", "d3"]);
  });
});

describe("a settled hypothesis keeps the terms it was judged on", () => {
  it("allows its terms to change only while it is live", () => {
    const editable = HYPOTHESIS_STATES.filter((s) => canEditHypothesisTerms(s));
    expect([...editable].sort()).toEqual(["contested", "proposed", "reopened", "under_investigation", "unresolved"]);
  });
});

describe("extracted hypotheses arrive ready to be tested", () => {
  const complete = { mechanism: "Single ownership removes hand-offs.", falsifiers: ["Escalations fall without an owner."] };

  it("keeps a hypothesis that has a mechanism and something that would prove it wrong", () => {
    expect(hasTestableTerms(complete)).toBe(true);
    expect(extractedItemType("hypothesis", complete)).toBe("hypothesis");
  });

  it("records a proposed explanation as a claim when either is missing", () => {
    expect(extractedItemType("hypothesis", { ...complete, mechanism: "  " })).toBe("claim");
    expect(extractedItemType("hypothesis", { ...complete, falsifiers: [] })).toBe("claim");
    expect(extractedItemType("hypothesis", { ...complete, falsifiers: [" "] })).toBe("claim");
    expect(extractedItemType("hypothesis", null)).toBe("claim");
  });

  it("leaves other kinds of item as they are", () => {
    expect(extractedItemType("observation", {})).toBe("observation");
  });
});
