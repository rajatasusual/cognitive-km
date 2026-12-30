import { describe, expect, it, vi } from "vitest";

import type { Db } from "@/lib/km-read.server";
import { loadCandidateNetwork, readAll } from "@/lib/km-read.server";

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

  it("passes large candidate ID sets through RPC bodies instead of PostgREST URL filters", async () => {
    const ids = Array.from({ length: 400 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const rpc = vi.fn(async (name: string, args: { _ids?: string[]; _query?: string; _limit?: number }) => {
      if (name === "search_knowledge_candidates") {
        return { data: ids.map((id) => ({ id, rank: 1 })), error: null };
      }
      if (name === "knowledge_objects_for_ids") {
        return {
          data: ids.map((id) => ({
            id,
            type: "claim",
            title: "title",
            content: "content",
            origin: "human",
            epistemic_status: "unverified",
            institutional_status: "not_reviewed",
            source_id: null,
            occurred_on: null,
            details: {},
            updated_at: "2026-01-01T00:00:00Z",
          })),
          error: null,
        };
      }
      if (name === "knowledge_relationships_for_objects") return { data: [], error: null };
      throw new Error(`Unexpected RPC: ${name}`);
    });
    const from = vi.fn(() => {
      throw new Error("Candidate retrieval must not use a URL-based list filter.");
    });
    const supabase = { rpc, from } as unknown as Db;

    const network = await loadCandidateNetwork(supabase, { limit: 400, query: "question" });

    expect(network.objects).toHaveLength(400);
    expect(rpc).toHaveBeenCalledWith("knowledge_objects_for_ids", { _ids: ids });
    expect(rpc).toHaveBeenCalledWith("knowledge_relationships_for_objects", { _ids: ids });
    expect(from).not.toHaveBeenCalled();
  });
});
