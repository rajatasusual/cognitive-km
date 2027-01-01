import type { Json } from "@/integrations/supabase/types";

export interface DoclingPage {
  pageNumber: number;
  content: string;
  provenance: Json;
}

export interface DoclingParseResult {
  markdown: string;
  jsonContent: Json;
  pages: DoclingPage[];
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pageNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value) && Number(value) > 0) return Number(value);
  return null;
}

function textFromElement(value: JsonObject): string | null {
  for (const key of ["text", "orig", "label"]) {
    if (typeof value[key] === "string" && value[key].trim()) return value[key].trim();
  }
  return null;
}

function toJson(value: unknown): Json {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(toJson);
  if (isObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, toJson(child)]));
  }
  return null;
}

function doclingJson(value: unknown): JsonObject {
  let decoded = value;
  if (typeof value === "string") {
    try {
      decoded = JSON.parse(value);
    } catch {
      throw new Error("Docling returned document JSON that could not be decoded.");
    }
  }
  if (!isObject(decoded))
    throw new Error("Docling response did not include structured document JSON.");
  return decoded;
}

/** Extracts per-page text and provenance from Docling's document export. */
export function pagesFromDoclingJson(jsonContent: unknown): DoclingPage[] {
  if (!isObject(jsonContent)) return [];

  const textByPage = new Map<number, string[]>();
  const provenanceByPage = new Map<number, unknown[]>();
  const pageData = isObject(jsonContent["pages"]) ? jsonContent["pages"] : {};

  for (const [key, value] of Object.entries(pageData)) {
    const number = pageNumber(key);
    if (number === null) continue;
    textByPage.set(number, []);
    provenanceByPage.set(number, [value]);
  }

  const seen = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!isObject(value)) return;

    const prov = Array.isArray(value["prov"]) ? value["prov"] : [];
    const text = textFromElement(value);
    for (const item of prov) {
      if (!isObject(item)) continue;
      const number = pageNumber(item["page_no"] ?? item["page_number"]);
      if (number === null) continue;
      const texts = textByPage.get(number) ?? [];
      const key = `${number}:${text ?? ""}`;
      if (text && !seen.has(key)) {
        texts.push(text);
        seen.add(key);
      }
      textByPage.set(number, texts);
      const provenance = provenanceByPage.get(number) ?? [];
      provenance.push(item);
      provenanceByPage.set(number, provenance);
    }

    for (const [key, child] of Object.entries(value)) {
      if (key !== "prov") visit(child);
    }
  };
  visit(jsonContent);

  return [...new Set([...textByPage.keys(), ...provenanceByPage.keys()])]
    .sort((a, b) => a - b)
    .map((number) => ({
      pageNumber: number,
      content: (textByPage.get(number) ?? []).join("\n"),
      provenance: toJson({
        page: pageData[String(number)] ?? null,
        elements: provenanceByPage.get(number) ?? [],
      }),
    }));
}

function doclingUrl(path: string): string {
  const baseUrl = process.env["DOCLING_SERVER_URL"] ?? "http://127.0.0.1:8082";
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

export async function checkDoclingHealth(): Promise<void> {
  let response: Response;
  try {
    response = await fetch(doclingUrl("/health"), { signal: AbortSignal.timeout(3_000) });
  } catch (error) {
    throw new Error(
      `Docling is not reachable. Start it with \`bun run parser:dev\` or set DOCLING_SERVER_URL. ${
        error instanceof Error ? error.message : ""
      }`.trim(),
    );
  }
  if (!response.ok) {
    throw new Error(
      `Docling health check failed (HTTP ${response.status}). Start or check the parser server.`,
    );
  }
}

export async function parseWithDocling(
  fileBlob: Blob,
  filename: string,
): Promise<DoclingParseResult> {
  const form = new FormData();
  form.append("files", fileBlob, filename);
  form.append("to_formats", "md");
  form.append("to_formats", "json");
  form.append("do_ocr", "false");
  form.append("do_table_structure", "true");

  let response: Response;
  try {
    response = await fetch(doclingUrl("/v1/convert/file"), { method: "POST", body: form });
  } catch (error) {
    throw new Error(
      `Docling is not reachable. Start it with \`bun run parser:dev\` or set DOCLING_SERVER_URL. ${
        error instanceof Error ? error.message : ""
      }`.trim(),
    );
  }
  if (!response.ok) {
    throw new Error(`Docling failed (HTTP ${response.status}): ${await response.text()}`);
  }

  const payload: unknown = await response.json();
  if (!isObject(payload)) throw new Error("Docling returned an invalid response.");
  const document = isObject(payload["document"])
    ? payload["document"]
    : Array.isArray(payload["documents"]) && isObject(payload["documents"][0])
      ? payload["documents"][0]
      : null;
  if (!document || typeof document["md_content"] !== "string") {
    throw new Error("Docling response did not include document Markdown.");
  }
  const structuredContent = doclingJson(document["json_content"]);

  return {
    markdown: document["md_content"],
    jsonContent: toJson(structuredContent),
    pages: pagesFromDoclingJson(structuredContent),
  };
}

export function citationPages(excerpt: string, pages: readonly DoclingPage[]): number[] {
  const normalize = (text: string) =>
    text
      .replace(/[`*_~|]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase();
  const needle = normalize(excerpt);
  if (!needle) return [];
  return pages
    .filter((page) => {
      const content = normalize(page.content);
      return content !== "" && content.includes(needle);
    })
    .map((page) => page.pageNumber);
}
