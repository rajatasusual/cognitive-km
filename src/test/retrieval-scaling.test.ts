import { describe, expect, it } from "vitest";

import { readAll } from "@/lib/km-read.server";

describe("bounded knowledge reads", () => {
  it("accepts a result that exactly fills the limit", async () => {
    const rows = await readAll(
      async (from, to) =>
        ({ data: from === 0 ? [{ id: "1" }, { id: "2" }, { id: "3" }] : [], error: null }),
      3,
    );
    expect(rows.map((row) => row.id)).toEqual(["1", "2", "3"]);
  });

  it("refuses a silently truncated network that exceeds the limit", async () => {
    await expect(
      readAll(
        async (from) =>
          ({
            data: from === 0 ? [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }] : [{ id: "5" }],
            error: null,
          }),
        3,
      ),
    ).rejects.toThrow("safe server limit");
  });
});
