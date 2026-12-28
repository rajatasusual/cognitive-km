import { describe, expect, it } from "vitest";

import { itemsForSource } from "@/lib/km";

describe("knowledge that belongs to a source", () => {
  it("lists what was extracted from it and what is connected to that, and nothing else", () => {
    const objects = [
      { id: "a", source_id: "s1" },
      { id: "b", source_id: "s1" },
      { id: "h", source_id: null },
      { id: "c", source_id: "s2" },
      { id: "x", source_id: "s2" },
    ];
    const relationships = [
      { source_object_id: "h", target_object_id: "a" },
      { source_object_id: "b", target_object_id: "c" },
      { source_object_id: "a", target_object_id: "b" },
      { source_object_id: "x", target_object_id: "h" },
    ];
    const found = itemsForSource(objects, relationships, "s1");
    expect([...found.extracted].sort()).toEqual(["a", "b"]);
    expect([...found.connected].sort()).toEqual(["c", "h"]);
  });
});
