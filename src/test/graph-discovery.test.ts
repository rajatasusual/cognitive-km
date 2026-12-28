import { describe, expect, it } from "vitest";

import { buildDiscoveryContext, termsOf, type DiscoveryItem } from "@/lib/km-discovery";
import { describeLink, expandKnowledgeNeighborhood, linkStrength } from "@/lib/km-graph";

const link = (from: string, to: string, type: string, status = "supported") => ({
  source_object_id: from,
  target_object_id: to,
  type,
  status,
});
const walk = (links: ReturnType<typeof link>[], over: Partial<Parameters<typeof expandKnowledgeNeighborhood>[1]> = {}) =>
  expandKnowledgeNeighborhood(links, {
    seedIds: ["seed"],
    maxDepth: 2,
    maxNodes: 90,
    maxChars: 1_000_000,
    includeCandidates: true,
    ...over,
  });

describe("weighted walk over connections (Phase 1.5, section 6.4)", () => {
  it("ranks contradiction, explanation, support and qualification above loose relation, and repetition last", () => {
    const order = walk([
      link("seed", "rel", "relates_to"),
      link("seed", "der", "derived_from"),
      link("seed", "sup", "supports"),
      link("seed", "con", "contradicts"),
      link("seed", "exp", "explains"),
      link("seed", "qua", "qualifies"),
    ]).map((n) => n.id);
    expect(order).toEqual(["seed", "con", "exp", "sup", "qua", "rel", "der"]);
  });

  it("lets a repeated item fall out when room is short", () => {
    const ids = walk([link("seed", "der", "derived_from"), link("seed", "sup", "supports"), link("seed", "con", "contradicts")], {
      maxNodes: 3,
    }).map((n) => n.id);
    expect(ids).toEqual(["seed", "con", "sup"]);
  });

  it("never follows a rejected link and follows a candidate at half strength, labelled", () => {
    expect(linkStrength("supports", "rejected")).toBe(0);
    expect(linkStrength("supports", "candidate")).toBeCloseTo(0.45);
    const nodes = walk([link("seed", "x", "supports", "rejected"), link("seed", "y", "supports", "candidate"), link("seed", "z", "supports")]);
    expect(nodes.map((n) => n.id)).toEqual(["seed", "z", "y"]);
    expect(nodes.find((n) => n.id === "y")?.via?.candidate).toBe(true);
    expect(nodes.find((n) => n.id === "z")?.via?.candidate).toBe(false);
    expect(walk([link("seed", "y", "supports", "candidate")], { includeCandidates: false }).map((n) => n.id)).toEqual(["seed"]);
  });

  it("keeps the direction of the link that brought an item in", () => {
    const nodes = walk([link("seed", "out", "supports"), link("in", "seed", "supports")]);
    expect(nodes.find((n) => n.id === "out")?.via?.direction).toBe("outgoing");
    expect(nodes.find((n) => n.id === "in")?.via?.direction).toBe("incoming");
  });

  it("goes two steps and no further", () => {
    const chain = [link("seed", "one", "supports"), link("one", "two", "supports"), link("two", "three", "supports")];
    expect(walk(chain).map((n) => n.id)).toEqual(["seed", "one", "two"]);
    expect(walk(chain, { maxDepth: 1 }).map((n) => n.id)).toEqual(["seed", "one"]);
  });

  it("stays within the item and size budgets, and within what may be read", () => {
    const fan = Array.from({ length: 30 }, (_, i) => link("seed", `n${String(i).padStart(2, "0")}`, "supports"));
    expect(walk(fan, { maxNodes: 10 })).toHaveLength(10);
    expect(walk(fan, { maxChars: 500, sizeOf: () => 100 })).toHaveLength(5);
    expect(walk(fan, { allowed: new Set(["seed", "n00", "n01"]) }).map((n) => n.id)).toEqual(["seed", "n00", "n01"]);
  });

  it("describes a candidate link as a suggestion, not as an established connection", () => {
    const numberOf = (id: string) => ({ a: 1, b: 2 })[id];
    expect(describeLink({ ...link("a", "b", "contradicts", "candidate"), contradiction_type: null }, numberOf)).toBe(
      "[1] contradicts [2] (candidate suggestion, not assessed by anyone)",
    );
    expect(describeLink({ ...link("a", "b", "contradicts"), contradiction_type: "temporal" }, numberOf)).toBe(
      "[1] contradicts [2] (supported, temporal)",
    );
    expect(describeLink(link("a", "zz", "supports"), numberOf)).toBeNull();
  });
});

const make = (id: string, over: Partial<DiscoveryItem> = {}): DiscoveryItem => ({
  id,
  type: "observation",
  epistemic_status: "unverified",
  title: `Routine status note ${id}`,
  content: "Weekly update on catering and travel bookings.",
  date: "2026-11-01",
  origin: `source:${id}`,
  ...over,
});

describe("what discovery reads", () => {
  it("normalises words so singular and plural meet, and ignores filler", () => {
    expect(termsOf("Teams with their productivity")).toEqual(new Set(["team", "productivity"]));
  });

  it("finds an old baseline observation among hundreds of newer items (scenario F)", () => {
    const newer = Array.from({ length: 300 }, (_, i) => make(`new${i}`));
    const baseline = make("baseline", {
      title: "Baseline: operating model maturity and assistant productivity",
      content: "In early 2024 squads with a mature operating model saw higher productivity from the AI assistant.",
      date: "2024-02-10",
    });
    const hypothesis = make("hyp", {
      type: "hypothesis",
      epistemic_status: "under_investigation",
      title: "Operating model maturity drives AI assistant productivity",
      content: "Mature operating model squads gain more productivity.",
    });
    const context = buildDiscoveryContext([...newer, baseline, hypothesis], []);
    expect(context.totalCandidates).toBe(302);
    expect(context.selectedCandidates).toBeLessThanOrEqual(90);
    expect(context.workingMemoryIds).toEqual(["hyp"]);
    expect(context.selectedIds).toContain("baseline");
    expect(context.thematicIds.concat(context.temporalCoverageIds)).toContain("baseline");
  });

  it("puts live hypotheses and open questions first, and leaves settled or set-aside ones out of that group", () => {
    const context = buildDiscoveryContext(
      [
        make("q", { type: "question" }),
        make("live", { type: "hypothesis", epistemic_status: "contested" }),
        make("done", { type: "hypothesis", epistemic_status: "accepted_within_scope" }),
        make("gone", { type: "hypothesis", epistemic_status: "rejected" }),
      ],
      [],
    );
    expect(context.workingMemoryIds.sort()).toEqual(["live", "q"]);
  });

  it("caps how much one origin can contribute, so repeated material cannot dominate", () => {
    const hypothesis = make("hyp", { type: "hypothesis", epistemic_status: "proposed", title: "Vendor benchmark productivity uplift", content: "" });
    const repeats = Array.from({ length: 40 }, (_, i) =>
      make(`rep${i}`, { title: "Vendor benchmark productivity uplift", content: "Repeats the vendor benchmark.", origin: "family:vendor", date: null }),
    );
    const other = make("other", { title: "Internal productivity measurement uplift", content: "", origin: "family:internal", date: null });
    const context = buildDiscoveryContext([hypothesis, ...repeats, other], [], { perOriginCap: 6 });
    expect(context.selectedIds.filter((id) => id.startsWith("rep"))).toHaveLength(6);
    expect(context.excludedIds).toHaveLength(34);
    expect(context.selectedIds).toContain("other");
  });

  it("keeps every period on record in view", () => {
    const hypothesis = make("hyp", { type: "hypothesis", epistemic_status: "proposed", title: "Zebra", content: "" });
    const recent = Array.from({ length: 200 }, (_, i) => make(`r${i}`, { date: "2026-10-05" }));
    const old = make("old", { date: "2024-01-15" });
    const context = buildDiscoveryContext([hypothesis, ...recent, old], []);
    expect(context.temporalCoverageIds).toContain("old");
  });

  it("follows recorded links from live work even when the wording differs", () => {
    const hypothesis = make("hyp", { type: "hypothesis", epistemic_status: "proposed", title: "Zebra", content: "" });
    const filler = Array.from({ length: 200 }, (_, i) => make(`f${i}`, { date: null, origin: "family:filler" }));
    const linked = make("linked", { title: "Quarterly figures", content: "Numbers.", date: null, origin: "family:filler" });
    const context = buildDiscoveryContext([hypothesis, ...filler, linked], [link("linked", "hyp", "contradicts", "candidate")]);
    expect(context.thematicIds[0]).toBe("linked");
  });
});
