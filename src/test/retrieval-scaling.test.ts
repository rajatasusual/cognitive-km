import { afterEach, describe, expect, it, vi } from "vitest";

import type { Db } from "@/lib/km-read.server";
import { loadCandidateNetwork } from "@/lib/km-read.server";

describe("bounded knowledge reads", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("passes large candidate ID sets through RPC bodies instead of PostgREST URL filters", async () => {
    vi.stubEnv("OPEN_ROUTER_API", "");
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
    expect(network.embeddingUnavailable).toBe(true);
    expect(rpc).toHaveBeenCalledWith("knowledge_objects_for_ids", { _ids: ids });
    expect(rpc).toHaveBeenCalledWith("knowledge_relationships_for_objects", { _ids: ids });
    expect(from).not.toHaveBeenCalled();
  });

  it("ranks semantic matches before text matches without exceeding the candidate budget", async () => {
    const semanticId = "00000000-0000-4000-8000-000000000001";
    const textId = "00000000-0000-4000-8000-000000000002";
    vi.stubEnv("OPEN_ROUTER_API", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ data: [{ index: 0, embedding: Array.from({ length: 1536 }, () => 0.1) }] }),
          { status: 200 },
        ),
      ),
    );
    const rpc = vi.fn(async (name: string, args: { _embedding?: string; _ids?: string[]; _query?: string; _limit?: number }) => {
      if (name === "search_knowledge_semantic") return { data: [{ id: semanticId, similarity: 0.9 }], error: null };
      if (name === "search_knowledge_candidates") return { data: [{ id: textId, rank: 0.5 }], error: null };
      if (name === "knowledge_objects_for_ids") {
        return {
          data: (args._ids ?? []).map((id) => ({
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
      throw new Error("The candidate budget was already filled.");
    });
    const supabase = { rpc, from } as unknown as Db;

    const network = await loadCandidateNetwork(supabase, { limit: 2, query: "question" });

    expect(network.objects.map((row) => row.id)).toEqual([semanticId, textId]);
    expect(network.embeddingUnavailable).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });
});
