import { Link } from "@tanstack/react-router";

import { SourceDetails } from "@/components/source-details";
import { formatWhen, Tag } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDay } from "@/lib/km";
import type { SourceSummary } from "@/lib/km-data";
import type { RegisterEntry } from "@/lib/km-import";

export interface StagedFile {
  path: string;
  title: string;
  kind: string;
  content: string;
  uploadFile: File | null;
  error: string | null;
  duplicate: boolean;
  extract: boolean;
  entry: RegisterEntry | null;
  date: string | null;
}

/** Files read in the browser, waiting for the person to confirm the import. */
export function StagedFiles({
  staged,
  onToggle,
}: {
  staged: StagedFile[];
  onToggle: (index: number, extract: boolean) => void;
}) {
  return (
    <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
      {staged.map((f, i) => (
        <li
          key={f.path}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-sm"
        >
          <div className="min-w-0">
            <p className="truncate font-medium">{f.title}</p>
            <p className="truncate text-xs text-muted-foreground">{f.path}</p>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {f.error ? (
                <span className="text-negative">{f.error}</span>
              ) : f.duplicate ? (
                <span>Already imported — will be skipped</span>
              ) : (
                <>
                  <Tag>{f.kind}</Tag>
                  {f.date ? <span>{formatDay(f.date)}</span> : null}
                  {f.entry?.classification ? <Tag>{f.entry.classification}</Tag> : null}
                  {f.entry?.family ? <span>{f.entry.family}</span> : null}
                </>
              )}
            </p>
          </div>
          {f.error || f.duplicate ? null : (
            <label className="flex shrink-0 items-center gap-2 text-xs">
              <Checkbox checked={f.extract} onCheckedChange={(v) => onToggle(i, v === true)} />
              Extract statements
            </label>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Every captured source, with how much was extracted from it. */
export function SourceList({
  sources,
  perSource,
  working,
  extractingId,
  onExtract,
}: {
  sources: SourceSummary[];
  perSource: Map<string, number>;
  working: boolean;
  extractingId: string | null;
  onExtract: (id: string) => void;
}) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
      {sources.map((s) => (
        <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate font-medium">
              <Link
                to="/knowledge"
                search={{ source: s.id }}
                className="ckm-link"
                title="See the knowledge from this source"
              >
                {s.title}
              </Link>
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Tag>{s.kind}</Tag>
              {s.is_reference ? <Tag>Reference</Tag> : null}
              {s.storage_path ? <Tag>{s.parse_status}</Tag> : null}
              {s.classification ? <Tag>{s.classification}</Tag> : null}
              <span>
                {s.document_date ? formatDay(s.document_date) : `Added ${formatWhen(s.created_at)}`}
              </span>
              {s.source_family ? <span>{s.source_family}</span> : null}
              {s.is_reference ? null : (
                <Link to="/knowledge" search={{ source: s.id }} className="ckm-link">
                  {perSource.get(s.id) ?? 0} items extracted
                </Link>
              )}
            </p>
          </div>
          {s.parse_status === "failed" && s.parse_error ? (
            <p className="col-span-2 text-xs text-negative" role="alert">
              {s.parse_error}
            </p>
          ) : null}
          <div className="flex shrink-0 items-center gap-1">
            <SourceDetails
              key={`${s.id}-${s.document_date}-${s.classification}-${s.source_family}-${s.reference_code}-${s.is_reference}`}
              source={s}
            />
            <Button variant="outline" size="sm" disabled={working} onClick={() => onExtract(s.id)}>
              {extractingId === s.id
                ? s.storage_path && s.parse_status !== "parsed"
                  ? "Parsing…"
                  : "Extracting…"
                : s.storage_path && s.parse_status !== "parsed"
                  ? "Retry parse"
                  : perSource.has(s.id)
                    ? "Extract again"
                    : "Extract"}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
