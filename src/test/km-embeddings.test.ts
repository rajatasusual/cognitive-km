import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EMBEDDING_DIMENSIONS,
  EmbeddingUnavailableError,
  embedTexts,
  parseEmbeddingResponse,
  serializeEmbedding,
} from "@/lib/km-embeddings.server";

describe("knowledge embeddings", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("orders provider embeddings by their input index", () => {
    const first = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.1);
    const second = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.2);

    expect(
      parseEmbeddingResponse(
        {
          data: [
            { index: 1, embedding: second },
            { index: 0, embedding: first },
          ],
        },
        2,
      ),
    ).toEqual([first, second]);
  });

  it("rejects wrong dimensions and non-finite values before writing", () => {
    expect(() => serializeEmbedding([1, 2])).toThrow(EmbeddingUnavailableError);
    expect(() =>
      serializeEmbedding(
        Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === 0 ? Infinity : 0)),
      ),
    ).toThrow(EmbeddingUnavailableError);
    expect(() => parseEmbeddingResponse({ data: [{ embedding: [1, 2] }] }, 1)).toThrow(
      EmbeddingUnavailableError,
    );
  });

  it("reports an unavailable OpenRouter endpoint as a typed fallback condition", async () => {
    vi.stubEnv("OPEN_ROUTER_API", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 503 })),
    );

    await expect(embedTexts(["knowledge item"])).rejects.toBeInstanceOf(EmbeddingUnavailableError);
  });
});
