// Reads uploaded files into text in the browser. Parsers load only when a file needs them.
import { validIsoDate } from "./km";

export interface ParsedFile {
  path: string;
  name: string;
  text: string;
  error: string | null;
}

export interface RegisterEntry {
  /** The register's own identifier for the source, such as "SRC-010"; empty when it has none. */
  reference: string;
  name: string;
  family: string;
  date: string | null;
  owner: string;
  scope: string;
  classification: string;
  notes: string;
}

const TEXT_EXT = ["md", "markdown", "txt", "csv", "json", "log"];
export const ACCEPTED = ".zip,.docx,.pdf,.pptx,.xlsx,.csv,.md,.markdown,.txt,.json";
export const DOCLING_MIME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

export function isDoclingFile(name: string): boolean {
  return Object.hasOwn(DOCLING_MIME_TYPES, extOf(name));
}

export function baseName(path: string): string {
  return path.split("/").pop() ?? path;
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

export function docxXmlToText(xml: string): string {
  return decodeXml(
    xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function parseBytes(path: string, bytes: Uint8Array): Promise<ParsedFile> {
  const name = baseName(path);
  const ext = extOf(name);
  try {
    if (TEXT_EXT.includes(ext)) {
      return { path, name, text: new TextDecoder().decode(bytes).trim(), error: null };
    }
    if (ext === "docx") {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(bytes);
      const doc = zip.file("word/document.xml");
      if (!doc) return { path, name, text: "", error: "This Word file has no readable text." };
      return { path, name, text: docxXmlToText(await doc.async("string")), error: null };
    }
    if (ext === "pdf") {
      const { extractText } = await import("unpdf");
      const { text } = await extractText(bytes, { mergePages: true });
      return { path, name, text: text.trim(), error: null };
    }
    if (ext === "xlsx") {
      const readXlsxFile = (await import("read-excel-file/browser")).default;
      const sheets = await readXlsxFile(new Blob([bytes as BlobPart]));
      const text = sheets
        .map(
          (s) =>
            `Sheet: ${s.sheet}\n` +
            s.data
              .map((row) =>
                row
                  .map((c) =>
                    c instanceof Date ? c.toISOString().slice(0, 10) : c === null ? "" : String(c),
                  )
                  .join(" | "),
              )
              .join("\n"),
        )
        .join("\n\n");
      return { path, name, text, error: null };
    }
    return { path, name, text: "", error: "This kind of file is not supported." };
  } catch (e) {
    console.error("[import]", path, e);
    return { path, name, text: "", error: "This file could not be read." };
  }
}

/** Expands ZIP archives and reads every supported file inside. */
export async function readFiles(files: readonly File[]): Promise<ParsedFile[]> {
  const out: ParsedFile[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (extOf(file.name) === "zip") {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(bytes);
      const entries = Object.values(zip.files)
        .filter(
          (e) => !e.dir && !e.name.startsWith("__MACOSX") && !baseName(e.name).startsWith("."),
        )
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        out.push(await parseBytes(entry.name, await entry.async("uint8array")));
      }
    } else {
      out.push(await parseBytes(file.name, bytes));
    }
  }
  return out;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

/** A source register is a table with at least a source name and a source family column. */
export function parseSourceRegister(text: string): RegisterEntry[] | null {
  const rows = parseCsv(text);
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const nameCol = col("source_name");
  const familyCol = col("source_family");
  if (nameCol < 0 || familyCol < 0) return null;
  const at = (row: string[], i: number) => (i < 0 ? "" : (row[i] ?? "").trim());
  return rows.slice(1).map((r) => ({
    reference: at(r, col("source_id")),
    name: at(r, nameCol),
    family: at(r, familyCol),
    date: validIsoDate(at(r, col("created_date"))),
    owner: at(r, col("owner")),
    scope: at(r, col("scope")),
    classification: at(r, col("classification")),
    notes: at(r, col("notes")),
  }));
}

function tokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 0),
  );
}

/** A register entry describes a file when every word of its name appears in the file's name or title. */
export function matchRegister(
  entries: readonly RegisterEntry[],
  fileName: string,
  title: string,
): RegisterEntry | null {
  const have = tokens(`${fileName} ${title}`);
  let best: RegisterEntry | null = null;
  let bestSize = 0;
  for (const e of entries) {
    const want = tokens(e.name);
    if (want.size < 2 || ![...want].every((t) => have.has(t))) continue;
    if (want.size > bestSize) {
      best = e;
      bestSize = want.size;
    }
  }
  return best;
}

export function guessDate(name: string): string | null {
  const full = /(\d{4})-(\d{2})-(\d{2})/.exec(name);
  if (full) return validIsoDate(full[0]);
  const quarter = /(\d{4})-Q([1-4])/i.exec(name);
  if (quarter) {
    const month = String((Number(quarter[2]) - 1) * 3 + 1).padStart(2, "0");
    return validIsoDate(`${quarter[1]}-${month}-01`);
  }
  const month = /(\d{4})-(\d{2})(?!\d)/.exec(name);
  return month ? validIsoDate(`${month[1]}-${month[2]}-01`) : null;
}

/** Instructions, indexes and test prompts describe the material; they are not evidence. */
export function isReferenceFile(name: string): boolean {
  return extOf(name) === "json" || /readme|start_here|manifest|source_register|prompt/i.test(name);
}

export function kindOf(name: string): string {
  const ext = extOf(name);
  if (ext === "csv" || ext === "xlsx") return "dataset summary";
  if (/minutes|notes|transcript|townhall|workshop/i.test(name)) return "meeting transcript";
  if (/interaction|elicitation/i.test(name)) return "conversation";
  return "document";
}

export function titleOf(file: ParsedFile): string {
  const ext = extOf(file.name);
  if (ext === "docx" || ext === "pdf" || ext === "md" || ext === "markdown") {
    const first = (file.text.split("\n").find((l) => l.trim()) ?? "").replace(/^#+\s*/, "").trim();
    if (first.length >= 4 && first.length <= 120) return first;
  }
  return file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[_]+/g, " ")
    .trim();
}

/** Numbered questions in a reference file of test prompts. */
export function promptsIn(text: string): string[] {
  return text
    .split("\n")
    .map((l) => /^\s*\d+[.)]\s+(.+\?)\s*$/.exec(l)?.[1] ?? "")
    .filter((q) => q.length > 0);
}
