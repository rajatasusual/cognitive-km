import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";

export const KM_MODEL = "openai/gpt-6-astra";

const AFM_SERVER_URL = process.env["AFM_SERVER_URL"];
const AFM_API_KEY = process.env["AFM_API_KEY"];

/** Strips markdown fences if the local model wrapped its JSON response */
function cleanJsonOutput(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\(\S\)]*?)\s*```$/i);
  return match?.[1]?.trim() ?? trimmed;
}

/** Calls your local Swift AFM Vapor server */
async function runLocalAfm(args: {
  name: string;
  schema: Record<string, unknown>;
  instructions: string;
  input: string;
}): Promise<unknown> {
  const prompt = [
    args.instructions,
    "",
    "TASK: You must respond ONLY with valid JSON conforming strictly to this JSON Schema. Do not output markdown, reasoning, or preamble.",
    `Schema name: ${args.name}`,
    `JSON Schema: ${JSON.stringify(args.schema)}`,
    "",
    args.input,
  ].join("\n");

  const res = await fetch(`${AFM_SERVER_URL}/completion`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${AFM_API_KEY}`,
    },
    body: JSON.stringify({
      prompt,
      n_predict: 1024,
      temperature: 0.1,
    }),
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(`Local AFM server returned HTTP ${res.status}: ${errorText}`);
  }

  const data = (await res.json()) as { content: string };
  const cleaned = cleanJsonOutput(data.content);

  try {
    return JSON.parse(cleaned);
  } catch (err) {
    console.error("[afm] Failed to parse JSON output:", data.content);
    throw new Error("Local model returned output that was not valid JSON.");
  }
}

/** Runs one structured request and returns the parsed JSON */
export async function runStructured(args: {
  name: string;
  schema: Record<string, unknown>;
  instructions: string;
  input: string;
}): Promise<unknown> {
  // Use local AFM inference if configured locally
  if (AFM_SERVER_URL && AFM_API_KEY) {
    return runLocalAfm(args);
  }

  // Otherwise fall back to Lovable AI Gateway
  const stream = await streamResponse({
    model: KM_MODEL,
    instructions: args.instructions,
    input: [{ role: "user", content: args.input }],
    text: {
      format: { type: "json_schema", name: args.name, schema: args.schema, strict: true },
    },
  });

  let text = "";
  let completed = false;
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") text += event.delta;
    else if (event.type === "response.completed") completed = true;
  }
  if (!completed) throw new Error("The model stopped before finishing its answer.");
  return JSON.parse(text);
}

export function describeAiFailure(error: unknown): string {
  console.error("[ai]", error);
  if (error instanceof GatewayError) {
    if (error.httpStatus === 402) return "AI usage for this workspace has run out. Add credits, then try again.";
    if (error.httpStatus === 429) return "The AI service is busy right now. Wait a moment and try again.";
  }
  if (error instanceof Error && error.message.includes("Local AFM")) {
    return `Local inference error: ${error.message}`;
  }
  return "The AI step could not be completed. Nothing was changed; you can try again.";
}
