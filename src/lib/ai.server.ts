import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";

export const KM_MODEL = "openai/gpt-6-astra";
export const OPENROUTER_MODEL = "nvidia/nemotron-3.5-super-vl:free";

type StructuredRequest = {
  name: string;
  schema: Record<string, unknown>;
  instructions: string;
  input: string;
};

type OpenRouterResponse = {
  output?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
    }>;
  }>;
};

const AFM_SERVER_URL = process.env["AFM_SERVER_URL"];
const AFM_API_KEY = process.env["AFM_API_KEY"];
const OPEN_ROUTER_API = process.env["OPEN_ROUTER_API"];
const OPEN_ROUTER_URL = process.env["OPEN_ROUTER_URL"];

const INFERENCE = process.env["INFERENCE"];

const JSON_ONLY_INSTRUCTION =
  "TASK: You must respond ONLY with valid JSON conforming strictly to the referred JSON Schema. Do not output markdown, reasoning, or preamble.";

/** Removes a markdown code fence when a local model wraps its JSON output. */
function cleanJsonOutput(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match?.[1]?.trim() ?? trimmed;
}

async function postJson<T>(
  url: string,
  body: unknown,
  authorization: string,
  provider: string,
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authorization,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    const suffix = details ? `: ${details}` : "";
    throw new Error(`${provider} returned HTTP ${response.status}${suffix}`);
  }

  return (await response.json()) as T;
}

function parseJsonOutput(text: string | undefined, provider: string): unknown {
  if (typeof text !== "string" || text.trim() === "") {
    throw new Error(`${provider} did not return JSON output.`);
  }

  try {
    return JSON.parse(text);
  } catch {
    console.error(`[${provider.toLowerCase()}] Failed to parse JSON output:`, text);
    throw new Error(`${provider} returned output that was not valid JSON.`);
  }
}

function getOpenRouterOutput(data: OpenRouterResponse): string | undefined {
  return data.output
    ?.slice()
    .reverse()
    .flatMap((item) => item.content ?? [])
    .find((part) => part.type === "output_text")?.text;
}

/** Calls the configured OpenRouter endpoint. */
async function runOpenRouterCall(
  args: StructuredRequest,
  baseUrl: string,
  apiKey: string,
): Promise<unknown> {
  const input = [args.instructions, "", JSON_ONLY_INSTRUCTION, "", args.input].join(
    "\n",
  );

  const data = await postJson<OpenRouterResponse>(
    `${baseUrl.replace(/\/+$/, "")}/responses`,
    {
      model: OPENROUTER_MODEL,
      input,
      text: {
        format: {
          type: "json_schema",
          name: args.name,
          strict: true,
          schema: args.schema,
        },
      },
    },
    `Bearer ${apiKey}`,
    "OpenRouter server",
  );

  return parseJsonOutput(getOpenRouterOutput(data), "OpenRouter");
}

type LocalAfmResponse = { content?: string };

/** Calls the configured local Swift AFM server. */
async function runLocalAfm(
  args: StructuredRequest,
  serverUrl: string,
  apiKey: string,
): Promise<unknown> {
  const prompt = [
    args.instructions,
    "",
    "TASK: You must respond ONLY with valid JSON conforming strictly to this JSON Schema. Do not output markdown, reasoning, or preamble.",
    `Schema name: ${args.name}`,
    `JSON Schema: ${JSON.stringify(args.schema)}`,
    "",
    args.input,
  ].join("\n");

  const data = await postJson<LocalAfmResponse>(
    `${serverUrl.replace(/\/+$/, "")}/completion`,
    {
      prompt,
      n_predict: 1024,
      temperature: 0.1,
    },
    `Bearer ${apiKey}`,
    "Local AFM server",
  );

  return parseJsonOutput(
    typeof data.content === "string" ? cleanJsonOutput(data.content) : undefined,
    "Local AFM",
  );
}

/** Runs one structured request and returns its parsed JSON. */
export async function runStructured(args: StructuredRequest): Promise<unknown> {
  if (INFERENCE == "openrouter" && OPEN_ROUTER_API && OPEN_ROUTER_URL) {
    return runOpenRouterCall(args, OPEN_ROUTER_URL, OPEN_ROUTER_API);
  }

  if (INFERENCE == "afm" && AFM_SERVER_URL && AFM_API_KEY) {
    return runLocalAfm(args, AFM_SERVER_URL, AFM_API_KEY);
  }

  // defaults to lovable inference
  const stream = await streamResponse({
    model: KM_MODEL,
    instructions: args.instructions,
    input: [{ role: "user", content: args.input }],
    text: {
      format: {
        type: "json_schema",
        name: args.name,
        schema: args.schema,
        strict: true,
      },
    },
  });

  let responseText = "";
  let completed = false;

  for await (const event of stream) {
    if (event.type === "response.output_text.delta") {
      responseText += event.delta;
    } else if (event.type === "response.completed") {
      completed = true;
    }
  }

  if (!completed) {
    throw new Error("The model stopped before finishing its answer.");
  }

  return parseJsonOutput(responseText, "AI gateway");
}

export function describeAiFailure(error: unknown): string {
  console.error("[ai]", error);

  if (error instanceof GatewayError) {
    if (error.httpStatus === 402) {
      return "AI usage for this workspace has run out. Add credits, then try again.";
    }
    if (error.httpStatus === 429) {
      return "The AI service is busy right now. Wait a moment and try again.";
    }
  }

  if (error instanceof Error && error.message.includes("Local AFM")) {
    return `Local inference error: ${error.message}`;
  }

  return "The AI step could not be completed. Nothing was changed; you can try again.";
}
