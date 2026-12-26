import { describe, expect, it } from "vitest";
import { initialEpistemicState, canConfirmRelationship, verifiedExcerpt } from "@/lib/km";

describe("capture does not establish truth", () => {
  it("starts every hypothesis as proposed and extracted claims as unverified", () => {
    expect(initialEpistemicState("hypothesis")).toBe("proposed");
    expect(initialEpistemicState("claim")).toBe("unverified");
    expect(initialEpistemicState("observation")).toBe("unverified");
  });
  it("requires classification before confirming a contradiction", () => {
    expect(canConfirmRelationship("contradicts", null)).toBe(false);
    expect(canConfirmRelationship("contradicts", "other")).toBe(false);
    expect(canConfirmRelationship("contradicts", "temporal")).toBe(true);
    expect(canConfirmRelationship("supports", null)).toBe(true);
  });
  it("only quotes exact source text, never invented or empty passages", () => {
    const source = "The team lead said the checklist improved productivity.";
    expect(verifiedExcerpt(source, "the checklist improved productivity")).toBe("the checklist improved productivity");
    expect(verifiedExcerpt(source, "The checklist caused better productivity")).toBeNull();
    expect(verifiedExcerpt(source, "")).toBeNull();
  });
});
