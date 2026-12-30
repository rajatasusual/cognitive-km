export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;
const MAX_EMBEDDING_TEXT_CHARS = 8000;

export class EmbeddingUnavailableError extends Error {
  override readonly name = "EmbeddingUnavailableError";
}

export function serializeEmbedding(values: readonly number[]): string {
  if (values.length !== EMBEDDING_DIMENSIONS || values.some((value) => !Number.isFinite(value))) {
    throw new EmbeddingUnavailableError(
      `Expected a finite ${EMBEDDING_DIMENSIONS}-dimensional embedding.`,
    );
  }
  return `[${values.join(",")}]`;
}

export function parseEmbeddingResponse(payload: unknown, expectedCount: number): number[][] {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("data" in payload) ||
    !Array.isArray(payload.data)
  ) {
    throw new EmbeddingUnavailableError("OpenRouter returned an invalid embedding response.");
  }
  const rows = payload.data as { index?: unknown; embedding?: unknown }[];
  if (rows.length !== expectedCount) {
    throw new EmbeddingUnavailableError("OpenRouter returned an incomplete embedding response.");
  }
  const indexed = rows
    .map((row, fallbackIndex) => ({
      index: typeof row.index === "number" ? row.index : fallbackIndex,
      embedding: row.embedding,
    }))
    .sort((a, b) => a.index - b.index);
  if (indexed.some((row, index) => row.index !== index || !Array.isArray(row.embedding))) {
    throw new EmbeddingUnavailableError("OpenRouter returned an invalid embedding response.");
  }
  return indexed.map((row) => {
    const values = row.embedding as unknown[];
    if (
      values.length !== EMBEDDING_DIMENSIONS ||
      values.some((value) => typeof value !== "number" || !Number.isFinite(value))
    ) {
      throw new EmbeddingUnavailableError(
        `OpenRouter must return ${EMBEDDING_DIMENSIONS}-dimensional embeddings.`,
      );
    }
    return values as number[];
  });
}

export async function embedTexts(texts: readonly string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const apiKey = process.env["OPEN_ROUTER_API"];
  if (!apiKey) throw new EmbeddingUnavailableError("OpenRouter embeddings are not configured.");

  const baseUrl = (process.env["OPEN_ROUTER_URL"] || "https://openrouter.ai/api/v1").replace(
    /\/+$/,
    "",
  );
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: texts.map((text) => text.slice(0, MAX_EMBEDDING_TEXT_CHARS)),
      }),
    });
  } catch {
    throw new EmbeddingUnavailableError("OpenRouter embeddings could not be reached.");
  }
  if (!response.ok) {
    throw new EmbeddingUnavailableError(
      `OpenRouter embeddings are unavailable (HTTP ${response.status}).`,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new EmbeddingUnavailableError("OpenRouter returned an invalid embedding response.");
  }
  return parseEmbeddingResponse(payload, texts.length);
}
