import { describe, expect, it } from "vitest";

import { isSetAside, memoryOf } from "@/lib/km";
import { validateHypothesisTransition, type TransitionFacts } from "@/lib/km-governance";

const complete = { mechanism: "Clear ownership shortens hand-offs.", assumptions: [], falsifiers: ["Cycle time rises after roles are clarified."] };
const facts = (over: Partial<TransitionFacts>): TransitionFacts => ({
  current: "under_investigation",
  target: "supported",
  details: complete,
  independentSupport: 2,
  triggeredFalsifier: false,
  hasOpposingEvidence: false,
  hasCompletedInvestigation: true,
  ...over,
});

describe("hypothesis decisions (Phase 1.5, section 4.3)", () => {
  it("refuses a step the lifecycle does not allow", () => {
    const check = validateHypothesisTransition(facts({ current: "proposed", target: "supported" }));
    expect(check.allowed).toBe(false);
    expect(check.exceptionAvailable).toBe(false);
  });

  it("needs a mechanism and at least one falsifier before investigation", () => {
    const start = (details: unknown) =>
      validateHypothesisTransition(facts({ current: "proposed", target: "under_investigation", details }));
    expect(start({}).reasons).toEqual([
      "Record the proposed mechanism first.",
      "Record at least one thing that would prove it wrong.",
    ]);
    expect(start({ mechanism: "A mechanism", falsifiers: [] }).allowed).toBe(false);
    expect(start({ mechanism: "  ", falsifiers: ["x happens"] }).allowed).toBe(false);
    expect(start(complete).allowed).toBe(true);
  });

  it("needs two independent origins of confirmed support before supported", () => {
    expect(validateHypothesisTransition(facts({ independentSupport: 0 })).allowed).toBe(false);
    const one = validateHypothesisTransition(facts({ independentSupport: 1 }));
    expect(one.allowed).toBe(false);
    expect(one.reasons[0]).toContain("1 independent origin;");
    expect(validateHypothesisTransition(facts({ independentSupport: 2 })).allowed).toBe(true);
  });

  it("refuses supported while the latest investigation shows a triggered falsifier", () => {
    const check = validateHypothesisTransition(facts({ independentSupport: 5, triggeredFalsifier: true }));
    expect(check.allowed).toBe(false);
    expect(check.exceptionAvailable).toBe(true);
  });

  it("lets a written justification override the evidence rule, and says so", () => {
    const short = validateHypothesisTransition(facts({ independentSupport: 1, exception: "trust me" }));
    expect(short.allowed).toBe(false);
    const justified = validateHypothesisTransition(
      facts({ independentSupport: 1, exception: "A direct operational measurement, authoritative within the Dublin hub." }),
    );
    expect(justified.allowed).toBe(true);
    expect(justified.exceptionUsed).toBe(true);
    expect(justified.warnings.some((w) => w.startsWith("Overridden with your justification"))).toBe(true);
  });

  it("does not let a justification override anything but the evidence rule", () => {
    const check = validateHypothesisTransition(
      facts({ current: "proposed", target: "under_investigation", details: {}, exception: "A long enough justification." }),
    );
    expect(check.allowed).toBe(false);
    expect(check.exceptionUsed).toBe(false);
  });

  it("needs opposing evidence and a reason before contested", () => {
    const none = validateHypothesisTransition(facts({ target: "contested", rationale: "New measurements disagree." }));
    expect(none.allowed).toBe(false);
    const noReason = validateHypothesisTransition(facts({ target: "contested", hasOpposingEvidence: true }));
    expect(noReason.reasons).toEqual(["Give a reason for this decision."]);
    expect(
      validateHypothesisTransition(facts({ target: "contested", hasOpposingEvidence: true, rationale: "New measurements disagree." })).allowed,
    ).toBe(true);
  });

  it("needs a reason for unresolved, rejected and reopened", () => {
    for (const [current, target] of [
      ["under_investigation", "unresolved"],
      ["under_investigation", "rejected"],
      ["rejected", "reopened"],
    ] as const) {
      expect(validateHypothesisTransition(facts({ current, target })).allowed).toBe(false);
      expect(validateHypothesisTransition(facts({ current, target, rationale: "Recorded reason." })).allowed).toBe(true);
    }
  });

  it("needs a scope statement and a reason before acceptance within scope", () => {
    const accept = (over: Partial<TransitionFacts>) =>
      validateHypothesisTransition(facts({ current: "supported", target: "accepted_within_scope", ...over }));
    expect(accept({ rationale: "Reviewed with the PMO." }).reasons).toEqual(["Describe the scope in which it holds."]);
    expect(accept({ rationale: "Reviewed with the PMO.", scope: { statement: "short" } }).allowed).toBe(false);
    expect(accept({ scope: { statement: "Large technology programmes in Ireland with an established PMO." } }).allowed).toBe(false);
    expect(
      accept({ rationale: "Reviewed with the PMO.", scope: { statement: "Large technology programmes in Ireland with an established PMO." } }).allowed,
    ).toBe(true);
  });

  it("warns, without refusing, when no investigation has been completed", () => {
    const check = validateHypothesisTransition(facts({ hasCompletedInvestigation: false }));
    expect(check.allowed).toBe(true);
    expect(check.warnings).toContain("No investigation has been completed for this hypothesis.");
  });
});

describe("set-aside hypotheses", () => {
  it("keeps rejected and archived hypotheses out of every memory view", () => {
    expect(memoryOf("hypothesis", "rejected")).toBeNull();
    expect(memoryOf("hypothesis", "archived")).toBeNull();
    expect(isSetAside("hypothesis", "rejected")).toBe(true);
    expect(isSetAside("claim", "rejected")).toBe(false);
  });
  it("keeps superseded and supported hypotheses in semantic memory", () => {
    expect(memoryOf("hypothesis", "superseded")).toBe("semantic");
    expect(memoryOf("hypothesis", "supported")).toBe("semantic");
    expect(memoryOf("hypothesis", "reopened")).toBe("working");
  });
});
