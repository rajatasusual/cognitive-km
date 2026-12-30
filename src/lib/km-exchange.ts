// How knowledge is written for a model and how a model's reply is read back. Client-safe.
// The only module that imports the TOON package: every other file asks for a format by name.
import { decode, encode } from "@toon-format/toon";

export const EXCHANGE_FORMATS = ["json", "toon"] as const;
/** "json" is the format in use before TOON: numbered lines on the way out, schema-checked JSON on the way back. */
export type ExchangeFormat = (typeof EXCHANGE_FORMATS)[number];

export const EXCHANGE_STEPS = ["extraction", "discovery", "shortlist", "answer", "investigation"] as const;
export type ExchangeStep = (typeof EXCHANGE_STEPS)[number];

export interface StepFormats {
  /** How recorded knowledge is written into the request. */
  send: ExchangeFormat;
  /** How the model is asked to write its reply. */
  reply: ExchangeFormat;
}

/**
 * Where TOON may be used at all. Extraction quotes its source word for word and the shortlist
 * returns a bare list of numbers, so neither gains from it.
 */
const TOON_ALLOWED: Record<ExchangeStep, { send: boolean; reply: boolean }> = {
  extraction: { send: true, reply: false },
  shortlist: { send: true, reply: false },
  discovery: { send: true, reply: false },
  answer: { send: true, reply: false },
  investigation: { send: true, reply: false },
};

/** The format each step uses when nothing overrides it. Change only with measurements (docs/toon-measurements.md). */
export const STEP_DEFAULTS: Record<ExchangeStep, StepFormats> = {
  extraction: { send: "json", reply: "json" },
  shortlist: { send: "json", reply: "json" },
  discovery: { send: "toon", reply: "toon" },
  answer: { send: "toon", reply: "toon" },
  investigation: { send: "toon", reply: "toon" },
};

/**
 * The formats one step uses. `override` is the EXCHANGE_FORMAT setting: "json" keeps every exchange as
 * it was before TOON, "toon" uses TOON wherever a step allows it. A small local model stays on JSON
 * unless the setting asks for TOON, because it can be slower on it.
 */
export function stepFormats(step: ExchangeStep, override?: string | null, localModel = false): StepFormats {
  const wanted = (override ?? "").trim().toLowerCase();
  if (wanted === "json") return { send: "json", reply: "json" };
  if (wanted === "toon") {
    const allowed = TOON_ALLOWED[step];
    return { send: allowed.send ? "toon" : "json", reply: allowed.reply ? "toon" : "json" };
  }
  return localModel ? { send: "json", reply: "json" } : STEP_DEFAULTS[step];
}

// ---------------------------------------------------------------------------------------------
// Sending: recorded knowledge as numbered lines (before TOON) or as tables (TOON)
// ---------------------------------------------------------------------------------------------

export interface ItemFacts {
  n: number;
  date: string | null;
  type: string;
  origin: string;
  evidence_status: string;
  formal_approval: string;
  /** How the source itself describes the item; empty when unstated. */
  standing: string;
  said_by: string;
  /** The source this item says it repeats. */
  repeats: string;
  title: string;
  content: string;
  caveats: readonly string[];
  /** Anything else the model must be told about this item, such as the scope it was accepted in. */
  notes: readonly string[];
  source: { id: string; title: string; family: string; scope: string; code: string } | null;
}

export interface LinkFacts {
  from: number;
  to: number;
  type: string;
  status: string;
  contradiction: string;
}

const originLabel = (origin: string) => (origin === "human" ? "written by the user" : origin);
const linkState = (status: string) => (status === "candidate" ? "candidate suggestion" : status);

/** One numbered line describing an item: what it is, where it came from, and its caveats. */
export function itemLine(f: ItemFacts): string {
  const facts = [
    f.date ?? "undated",
    f.type,
    originLabel(f.origin),
    `evidence status: ${f.evidence_status}`,
    `formal approval: ${f.formal_approval}`,
    f.standing ? `source describes it as: ${f.standing}` : "",
    f.said_by ? `said by: ${f.said_by}` : "",
    f.source ? `source: ${f.source.title}` : "",
    f.source?.family ? `source family: ${f.source.family}` : "",
    f.source?.scope ? `scope: ${f.source.scope}` : "",
    f.repeats ? `repeats: ${f.repeats}` : "",
    ...f.notes,
  ].filter((x) => x.length > 0);
  return `[${f.n}] (${facts.join("; ")}) ${f.title} — ${f.content}${f.caveats.length ? ` | caveats: ${f.caveats.join("; ")}` : ""}`;
}

/** One line describing a recorded connection, keeping direction, type and review state. */
export function linkLine(l: LinkFacts): string {
  const state = l.status === "candidate" ? "candidate suggestion, not assessed by anyone" : l.status;
  return `[${l.from}] ${l.type} [${l.to}] (${state}${l.contradiction ? `, ${l.contradiction}` : ""})`;
}

/** Removes the columns no row uses, so an unused field costs nothing. */
function withoutEmptyColumns<T extends Record<string, string | number>>(rows: readonly T[], optional: readonly (keyof T)[]): Record<string, string | number>[] {
  const unused = optional.filter((key) => rows.every((r) => r[key] === ""));
  return rows.map((r) => Object.fromEntries(Object.entries(r).filter(([key]) => !unused.includes(key))));
}

/**
 * Items, their sources and their connections as TOON tables. Each source is listed once and items
 * point at it, instead of repeating its title, family and scope on every line. Values are quoted
 * and escaped by the encoder, so text inside an item cannot start a row of its own.
 */
export function knowledgeTables(items: readonly ItemFacts[], links?: readonly LinkFacts[]): string {
  const sourceNumber = new Map<string, number>();
  const sources: { s: number; title: string; family: string; scope: string; code: string }[] = [];
  const rows = items.map((f) => {
    let src: number | "" = "";
    if (f.source) {
      src = sourceNumber.get(f.source.id) ?? 0;
      if (!src) {
        src = sources.length + 1;
        sourceNumber.set(f.source.id, src);
        sources.push({ s: src, title: f.source.title, family: f.source.family, scope: f.source.scope, code: f.source.code });
      }
    }
    return {
      n: f.n,
      date: f.date ?? "undated",
      type: f.type,
      origin: originLabel(f.origin),
      evidence_status: f.evidence_status,
      formal_approval: f.formal_approval,
      source_describes_it_as: f.standing,
      said_by: f.said_by,
      src,
      repeats: f.repeats,
      title: f.title,
      content: f.content,
      caveats: f.caveats.join("; "),
      note: f.notes.join("; "),
    };
  });
  const connections = (links ?? []).map((l) => ({ from: l.from, type: l.type, to: l.to, state: linkState(l.status), contradiction: l.contradiction }));

  const data: Record<string, unknown> = {};
  if (sources.length > 0) data["sources"] = withoutEmptyColumns(sources, ["family", "scope", "code"]);
  data["items"] = withoutEmptyColumns(rows, ["formal_approval", "source_describes_it_as", "said_by", "src", "repeats", "caveats", "note"]);
  if (connections.length > 0) data["connections"] = withoutEmptyColumns(connections, ["contradiction"]);

  const reading = [
    "The knowledge is written as TOON tables: each header names its columns once, then one tab-separated row per entry.",
    'In "items", "n" is the item\'s number.',
    sources.length > 0
      ? '"src" is the row "s" of the item\'s source in "sources"; items with the same source, or whose sources share a "family", are one voice.'
      : "",
    links === undefined
      ? ""
      : connections.length > 0
        ? 'In "connections", "from" and "to" are item numbers, and the state "candidate suggestion" means nobody has assessed it.'
        : "No connections are recorded between these items.",
  ].filter((x) => x.length > 0);
  return `${reading.join(" ")}\n\`\`\`toon\n${encode(data, { delimiter: "\t" })}\n\`\`\``;
}

// ---------------------------------------------------------------------------------------------
// Replies: a TOON template built from the JSON schema, and a reader that checks it strictly
// ---------------------------------------------------------------------------------------------

type Schema = Record<string, unknown>;

const typeOf = (s: Schema | undefined): string => (typeof s?.["type"] === "string" ? s["type"] : "");
const propsOf = (s: Schema | undefined): [string, Schema][] =>
  Object.entries((s?.["properties"] as Record<string, Schema> | undefined) ?? {});
const itemsOf = (s: Schema | undefined): Schema | undefined => s?.["items"] as Schema | undefined;
const isNumber = (s: Schema | undefined) => typeOf(s) === "integer" || typeOf(s) === "number";
const isNumberList = (s: Schema | undefined) => typeOf(s) === "array" && isNumber(itemsOf(s));

/** A list of records fits a table when every field is a single value or a list of numbers. */
function fitsTable(record: Schema | undefined): boolean {
  const props = propsOf(record);
  return typeOf(record) === "object" && props.length > 0 && props.every(([, p]) => (typeOf(p) !== "array" && typeOf(p) !== "object") || isNumberList(p));
}

function placeholder(s: Schema): string {
  if (isNumberList(s)) return "<numbers>";
  if (isNumber(s)) return "<number>";
  if (typeOf(s) === "boolean") return "<true / false>";
  const allowed = s["enum"];
  if (Array.isArray(allowed)) return `<${allowed.join(" / ")}>`;
  return '"<text>"';
}

function templateLines(schema: Schema, indent: string): string[] {
  const out: string[] = [];
  for (const [key, prop] of propsOf(schema)) {
    const kind = typeOf(prop);
    if (kind === "object") {
      out.push(`${indent}${key}:`, ...templateLines(prop, `${indent}  `));
    } else if (kind === "array") {
      const each = itemsOf(prop);
      if (fitsTable(each)) {
        const fields = propsOf(each);
        out.push(`${indent}${key}[N|]{${fields.map(([name]) => name).join("|")}}:`);
        out.push(`${indent}  ${fields.map(([, p]) => placeholder(p)).join("|")}`);
      } else if (typeOf(each) === "object") {
        const lines = templateLines(each ?? {}, `${indent}    `);
        const first = lines[0];
        out.push(`${indent}${key}[N|]:`);
        if (first) out.push(`${indent}  - ${first.trimStart()}`, ...lines.slice(1));
      } else {
        const one = placeholder(each ?? {});
        out.push(`${indent}${key}[N|]: ${one}|${one}`);
      }
    } else {
      out.push(`${indent}${key}: ${placeholder(prop)}`);
    }
  }
  return out;
}

/** The reply a model must fill in, as a TOON template that follows the JSON schema field for field. */
export function toonTemplate(schema: Schema): string {
  return templateLines(schema, "").join("\n");
}

/** Instructions that replace the JSON schema when a reply is asked for in TOON. */
export function toonReplyGuide(schema: Schema): string {
  return [
    "REPLY FORMAT: answer in TOON, not JSON. Return only the block below, filled in, with nothing before or after it.",
    "- Keep every key and every header exactly as written, in the same order.",
    "- [N|] gives the number of rows or values that follow: replace N with the real count. For an empty list write 0 and nothing after the colon.",
    "- A table has one row per line, indented two spaces further than its header, with the values in the header's order separated by |.",
    '- Write every free-text value in double quotes on one line, with " written as \\" and \\ as \\\\.',
    "- <numbers> is a list of item numbers separated by single spaces, or nothing when there are none.",
    "- Where a placeholder lists choices separated by /, write exactly one of them.",
    "```toon",
    toonTemplate(schema),
    "```",
  ].join("\n");
}

export class ExchangeDecodeError extends Error {
  override readonly name = "ExchangeDecodeError";
}

/**
 * Shapes a decoded value as its JSON schema describes: TOON reads an unquoted 2024 as a number and
 * carries a list of item numbers in one cell, so both are put back. Anything it cannot shape is
 * left as it is for the caller's own check to refuse.
 */
export function coerceToSchema(value: unknown, schema: Schema): unknown {
  switch (typeOf(schema)) {
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return value;
      const record = value as Record<string, unknown>;
      const known = new Set(propsOf(schema).map(([key]) => key));
      // A misnamed field must not be dropped quietly: the reply is refused and asked for again.
      const unknown = Object.keys(record).find((key) => !known.has(key));
      if (unknown !== undefined) throw new ExchangeDecodeError(`The reply holds a field that was not asked for: ${unknown.slice(0, 60)}`);
      return Object.fromEntries(
        propsOf(schema)
          .map(([key, prop]) => [key, coerceToSchema(record[key], prop)] as const)
          .filter(([, v]) => v !== undefined),
      );
    }
    case "array": {
      const each = itemsOf(schema) ?? {};
      if (Array.isArray(value)) return value.map((v) => coerceToSchema(v, each));
      // A list the reply left out stays missing, so the reply check refuses it; an empty cell is an empty list.
      if (value === undefined) return undefined;
      if (value === null || value === "") return [];
      if (isNumber(each)) {
        if (typeof value === "number") return [value];
        if (typeof value === "string") {
          const parts = value.split(/[\s,;|]+/).filter((p) => p.length > 0);
          const numbers = parts.map(Number);
          return numbers.every((n) => Number.isFinite(n)) ? numbers : value;
        }
      }
      return value;
    }
    case "string":
      if (value === null) return "";
      return typeof value === "number" || typeof value === "boolean" ? String(value) : value;
    case "integer":
    case "number":
      return typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : value;
    case "boolean":
      return value === "true" ? true : value === "false" ? false : value;
    default:
      return value;
  }
}

/**
 * Reads a TOON reply. Declared row counts and field lists must match what was written, so a reply
 * that was cut short or has a misplaced value is refused rather than half-read.
 */
export function decodeToonReply(text: string, schema: Schema): unknown {
  const fenced = text.match(/```(?:toon)?[ \t]*\r?\n([\s\S]*?)\r?\n?```/i);
  const body = (fenced?.[1] ?? text).replace(/\r\n/g, "\n").replace(/^\n+|\s+$/g, "");
  if (body === "") throw new ExchangeDecodeError("The reply was empty.");
  let decoded: unknown;
  try {
    decoded = decode(body, { strict: true });
  } catch (e) {
    throw new ExchangeDecodeError(e instanceof Error ? e.message : "The reply was not valid TOON.");
  }
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
    throw new ExchangeDecodeError("The reply did not hold the expected fields.");
  }
  return coerceToSchema(decoded, schema);
}

/** A value written the way a model is asked to write it; used to measure sizes and in tests. */
export function encodeToonReply(value: unknown, schema: Schema): string {
  return encode(tableShaped(value, schema), { delimiter: "|" });
}

function tableShaped(value: unknown, schema: Schema): unknown {
  if (typeOf(schema) === "object" && value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(propsOf(schema).map(([key, prop]) => [key, tableShaped(record[key], prop)]));
  }
  if (typeOf(schema) === "array" && Array.isArray(value)) {
    const each = itemsOf(schema);
    if (!fitsTable(each)) return value.map((v) => tableShaped(v, each ?? {}));
    return value.map((row) =>
      Object.fromEntries(
        propsOf(each).map(([key, prop]) => {
          const cell = (row as Record<string, unknown>)[key];
          return [key, isNumberList(prop) && Array.isArray(cell) ? cell.join(" ") : cell];
        }),
      ),
    );
  }
  return value;
}
