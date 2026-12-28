import { describe, expect, it } from "vitest";

import { pendingReview } from "@/lib/km";

describe("what is waiting in Review", () => {
  it("counts proposed hypotheses and candidate connections, but not a generated hypothesis's own basis links", () => {
    const objects = [
      { id: "h1", type: "hypothesis", epistemic_status: "proposed" },
      { id: "h2", type: "hypothesis", epistemic_status: "supported" },
      { id: "c1", type: "claim", epistemic_status: "unverified" },
    ];
    const relationships = [
      { status: "candidate", type: "supports", source_object_id: "c1" },
      { status: "candidate", type: "derived_from", source_object_id: "h1" },
      { status: "candidate", type: "derived_from", source_object_id: "c1" },
      { status: "supported", type: "supports", source_object_id: "c1" },
    ];
    expect(pendingReview(objects, relationships)).toEqual({ hypotheses: 1, connections: 2, total: 3 });
  });
});
