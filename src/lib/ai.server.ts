import { decodeToonReply, toonReplyGuide, type ExchangeFormat } from "./km-exchange";

/** Used when OPEN_ROUTER_MODEL is not set. */
export const DEFAULT_OPENROUTER_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
/** The name recorded for answers from the Apple Foundation Models server, unless AFM_MODEL says otherwise. */
export const DEFAULT_AFM_MODEL = "apple-foundation-model";

/** One request to a model. `parse` is the check the reply must pass, whatever format it arrived in. */
type StructuredRequest<T> = {
  name: string;
  schema: Record<string, unknown>;
  instructions: string;
  input: string;
  /** How the model is asked to write its reply. Defaults to JSON checked against `schema` by the provider. */
  reply?: ExchangeFormat;
  parse: (raw: unknown) => T;
  /** Called once per model call with what it cost. */
  onUsage?: (usage: ModelUsage) => void;
};

export interface ModelUsage {
  step: string;
  provider: Provider;
  reply: ExchangeFormat;
  /** False when the reply could not be read and the request was sent again in JSON. */
  readable: boolean;
  input_tokens: number | null;
  output_tokens: number | null;
  /** Tokens the model spent thinking; they are part of output_tokens and no reply format changes them. */
  reasoning_tokens: number | null;
  reply_chars: number;
  ms: number;
}

export type Provider = "openrouter" | "afm";
type ModelText = { text: string | undefined; input: number | null; output: number | null; reasoning: number | null };

type OpenRouterResponse = {
  output?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
    }>;
  }>;
  usage?: { input_tokens?: number; output_tokens?: number; output_tokens_details?: { reasoning_tokens?: number } };
};

/** The provider answered with a failure, or stopped early: asking again in another format would not help. */
class ProviderError extends Error {
  override readonly name = "ProviderError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** No inference provider is set up on this server. The message names what is missing. */
export class ProviderSetupError extends Error {
  override readonly name = "ProviderSetupError";
}

type Env = Record<string, string | undefined>;
const REQUIRED: Record<Provider, string[]> = {
  openrouter: ["OPEN_ROUTER_URL", "OPEN_ROUTER_API"],
  afm: ["AFM_SERVER_URL", "AFM_API_KEY"],
};

/** Which provider the settings name, or what is missing. There is no default provider. */
export function selectProvider(env: Env): { provider: Provider } | { problem: string } {
  const wanted = env["INFERENCE"];
  if (wanted !== "openrouter" && wanted !== "afm") {
    return { problem: 'AI is not set up on this server: set INFERENCE to "openrouter" or "afm".' };
  }
  const missing = REQUIRED[wanted].filter((name) => !env[name]);
  if (missing.length > 0) {
    return { problem: `AI is not set up on this server: INFERENCE is "${wanted}" but ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} missing.` };
  }
  return { provider: wanted };
}

/** The provider in use, or null when none is set up. */
export function configuredProvider(): Provider | null {
  const chosen = selectProvider(process.env);
  return "provider" in chosen ? chosen.provider : null;
}

function provider(): Provider {
  const chosen = selectProvider(process.env);
  if ("problem" in chosen) throw new ProviderSetupError(chosen.problem);
  return chosen.provider;
}

/** The model name stored beside what a model produced. */
export function modelLabel(): string {
  return configuredProvider() === "afm"
    ? process.env["AFM_MODEL"] || DEFAULT_AFM_MODEL
    : process.env["OPEN_ROUTER_MODEL"] || DEFAULT_OPENROUTER_MODEL;
}

/** True when a small model on the person's own machine answers; it keeps JSON unless told otherwise. */
export function localModel(): boolean {
  return configuredProvider() === "afm";
}

const JSON_ONLY_INSTRUCTION =
  "TASK: You must respond ONLY with valid JSON conforming strictly to the referred JSON Schema. Do not output markdown, reasoning, or preamble.";

/** Removes a markdown code fence when a local model wraps its JSON output. */
function cleanJsonOutput(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match?.[1]?.trim() ?? trimmed;
}

async function postJson<T>(url: string, body: unknown, authorization: string, name: string): Promise<T> {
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
    throw new ProviderError(`${name} returned HTTP ${response.status}${suffix}`, response.status);
  }

  return (await response.json()) as T;
}

function parseJsonOutput(text: string | undefined, name: string): unknown {
  if (typeof text !== "string" || text.trim() === "") {
    throw new Error(`${name} did not return JSON output.`);
  }

  try {
    return JSON.parse(text);
  } catch {
    console.error(`[${name.toLowerCase()}] Failed to parse JSON output:`, text);
    throw new Error(`${name} returned output that was not valid JSON.`);
  }
}

function getOpenRouterOutput(data: OpenRouterResponse): string | undefined {
  return data.output
    ?.slice()
    .reverse()
    .flatMap((item) => item.content ?? [])
    .find((part) => part.type === "output_text")?.text;
}

type Call = Pick<StructuredRequest<unknown>, "name" | "schema" | "instructions" | "input">;

/** Calls the configured OpenRouter endpoint. */
async function runOpenRouterCall(args: Call, reply: ExchangeFormat): Promise<ModelText> {
  const baseUrl = process.env["OPEN_ROUTER_URL"] ?? "";
  const input = [args.instructions, "", reply === "toon" ? toonReplyGuide(args.schema) : JSON_ONLY_INSTRUCTION, "", args.input].join("\n");

  const data = await postJson<OpenRouterResponse>(
    `${baseUrl.replace(/\/+$/, "")}/responses`,
    {
      model: process.env["OPEN_ROUTER_MODEL"] || DEFAULT_OPENROUTER_MODEL,
      input,
      ...(reply === "toon"
        ? {}
        : {
            text: {
              format: {
                type: "json_schema",
                name: args.name,
                strict: true,
                schema: args.schema,
              },
            },
          }),
    },
    `Bearer ${process.env["OPEN_ROUTER_API"] ?? ""}`,
    "OpenRouter server",
  );

  return {
    text: getOpenRouterOutput(data),
    input: data.usage?.input_tokens ?? null,
    output: data.usage?.output_tokens ?? null,
    reasoning: data.usage?.output_tokens_details?.reasoning_tokens ?? null,
  };
}

type LocalAfmResponse = { content?: string; tokens_evaluated?: number; tokens_predicted?: number };

/** Calls the configured local Swift AFM server. */
async function runLocalAfm(args: Call, reply: ExchangeFormat): Promise<ModelText> {
  const serverUrl = process.env["AFM_SERVER_URL"] ?? "";
  const prompt = [
    args.instructions,
    "",
    ...(reply === "toon"
      ? [toonReplyGuide(args.schema)]
      : [
          "TASK: You must respond ONLY with valid JSON conforming strictly to this JSON Schema. Do not output markdown, reasoning, or preamble.",
          `Schema name: ${args.name}`,
          `JSON Schema: ${JSON.stringify(args.schema)}`,
        ]),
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
    `Bearer ${process.env["AFM_API_KEY"] ?? ""}`,
    "Local AFM server",
  );

  return {
    text: typeof data.content === "string" ? (reply === "toon" ? data.content : cleanJsonOutput(data.content)) : undefined,
    input: data.tokens_evaluated ?? null,
    output: data.tokens_predicted ?? null,
    reasoning: null,
  };
}

const PROVIDER_NAMES: Record<Provider, string> = { openrouter: "OpenRouter", afm: "Local AFM" };

/**
 * Runs one request and returns its checked reply. A reply asked for in TOON is read strictly and
 * checked like any other; when it cannot be read or fails the check, the request is sent once more
 * in JSON, which the provider enforces. A provider failure is never retried in another format.
 */
export async function runStructured<T>(args: StructuredRequest<T>): Promise<T> {
  const which = provider();
  const call = (reply: ExchangeFormat) =>
    which === "openrouter" ? runOpenRouterCall(args, reply) : runLocalAfm(args, reply);
  const record = (reply: ExchangeFormat, readable: boolean, out: ModelText, started: number) => {
    const usage: ModelUsage = {
      step: args.name,
      provider: which,
      reply,
      readable,
      input_tokens: out.input,
      output_tokens: out.output,
      reasoning_tokens: out.reasoning,
      reply_chars: out.text?.length ?? 0,
      ms: Date.now() - started,
    };
    console.info("[ai-usage]", JSON.stringify(usage));
    args.onUsage?.(usage);
  };

  if (args.reply === "toon") {
    const started = Date.now();
    const out = await call("toon");
    try {
      const value = args.parse(decodeToonReply(out.text ?? "", args.schema));
      record("toon", true, out, started);
      return value;
    } catch (e) {
      record("toon", false, out, started);
      console.warn(`[ai] ${args.name}: the TOON reply could not be used, asking again in JSON.`, e instanceof Error ? e.message.slice(0, 300) : e);
    }
  }

  const started = Date.now();
  const out = await call("json");
  const value = args.parse(parseJsonOutput(out.text, PROVIDER_NAMES[which]));
  record("json", true, out, started);
  return value;
}

export function describeAiFailure(error: unknown): string {
  console.error("[ai]", error);

  if (error instanceof ProviderSetupError) return error.message;

  if (error instanceof ProviderError) {
    if (error.status === 401 || error.status === 403) {
      return "The AI provider refused the key configured on this server. Check it, then try again.";
    }
    if (error.status === 402) {
      return "The AI provider account has run out of credit. Add credit with the provider, then try again.";
    }
    if (error.status === 429) {
      return "The AI service is busy right now. Wait a moment and try again.";
    }
  }

  if (error instanceof Error && error.message.includes("Local AFM")) {
    return `Local inference error: ${error.message}`;
  }

  return "The AI step could not be completed. Nothing was changed; you can try again.";
}
