import { describe, expect, it } from "vitest";

import { canTransitionHypothesis, memoryOf, nextHypothesisStates } from "@/lib/km";

describe("hypothesis lifecycle (specification 8.1)", () => {
  it("lets a proposed hypothesis only be investigated or archived", () => {
    expect([...nextHypothesisStates("proposed")].sort()).toEqual(["archived", "under_investigation"]);
    expect(canTransitionHypothesis("proposed", "supported")).toBe(false);
    expect(canTransitionHypothesis("proposed", "accepted_within_scope")).toBe(false);
  });

  it("requires support before acceptance within scope", () => {
    expect(canTransitionHypothesis("under_investigation", "accepted_within_scope")).toBe(false);
    expect(canTransitionHypothesis("supported", "accepted_within_scope")).toBe(true);
  });

  it("sends a rejected hypothesis through reopening before investigation", () => {
    expect(canTransitionHypothesis("rejected", "under_investigation")).toBe(false);
    expect(canTransitionHypothesis("rejected", "reopened")).toBe(true);
    expect(canTransitionHypothesis("reopened", "under_investigation")).toBe(true);
  });

  it("treats superseded and archived as final", () => {
    expect(nextHypothesisStates("superseded")).toEqual([]);
    expect(nextHypothesisStates("archived")).toEqual([]);
  });
});

describe("memory views", () => {
  it("keeps a live hypothesis in working memory and a settled one in semantic memory", () => {
    expect(memoryOf("hypothesis", "under_investigation")).toBe("working");
    expect(memoryOf("hypothesis", "accepted_within_scope")).toBe("semantic");
  });

  it("files lessons, commitments and episodes under their own memory", () => {
    expect(memoryOf("lesson", "unverified")).toBe("procedural");
    expect(memoryOf("commitment", "unverified")).toBe("prospective");
    expect(memoryOf("episode", "unverified")).toBe("episodic");
  });
});
