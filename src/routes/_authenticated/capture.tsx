import { ContextHeader } from "@/design-system/design-system---cognitive-km-83294a";
import { LoadError, MissingPage } from "@/components/route-feedback";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { SourceDetails } from "@/components/source-details";
import { formatWhen, Tag } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatDay, isRestricted } from "@/lib/km";
import { createSource, objectsQuery, sourcesQuery } from "@/lib/km-data";
import {
  ACCEPTED,
  guessDate,
  isReferenceFile,
  kindOf,
  matchRegister,
  parseSourceRegister,
  readFiles,
  titleOf,
  type RegisterEntry,
} from "@/lib/km-import";
import { extractFromSource } from "@/lib/km.functions";

export const Route = createFileRoute("/_authenticated/capture")({
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({ meta: [{ title: "Capture — Cognitive KM" }, { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:title", content: "Capture — Cognitive KM" }, { property: "og:description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(sourcesQuery),
      context.queryClient.ensureQueryData(objectsQuery),
    ]),
  component: CapturePage,
});

const KINDS = ["document", "meeting transcript", "email", "conversation", "note", "dataset summary"];
const MAX_TEXT = 200_000;

interface StagedFile {
  path: string;
  title: string;
  kind: string;
  content: string;
  error: string | null;
  duplicate: boolean;
  extract: boolean;
  entry: RegisterEntry | null;
  date: string | null;
}

function CapturePage() {
  const { data: sources } = useSuspenseQuery(sourcesQuery);
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const queryClient = useQueryClient();
  const extract = useServerFn(extractFromSource);
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("document");
  const [content, setContent] = useState("");
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sources"] }),
      queryClient.invalidateQueries({ queryKey: ["objects"] }),
      queryClient.invalidateQueries({ queryKey: ["events"] }),
    ]);
  }

  /** Extracts several sources, three at a time, and reports how many did not finish. */
  const runQueue = useMutation({
    mutationFn: async (ids: string[]) => {
      let next = 0;
      let done = 0;
      let failed = 0;
      setProgress({ done: 0, total: ids.length });
      const worker = async () => {
        for (;;) {
          const id = ids[next++];
          if (!id) return;
          try {
            const result = await extract({ data: { sourceId: id } });
            if (!result.ok) failed += 1;
          } catch {
            failed += 1;
          }
          done += 1;
          setProgress({ done, total: ids.length });
          void queryClient.invalidateQueries({ queryKey: ["objects"] });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      return { total: ids.length, failed };
    },
    onSettled: async () => {
      setProgress(null);
      await refresh();
    },
    onSuccess: ({ total, failed }) => {
      if (failed === 0) toast.success(`Statements extracted from ${total} ${total === 1 ? "source" : "sources"}.`);
      else toast.error(`${failed} of ${total} sources were not extracted. Use “Extract remaining” to continue.`);
    },
  });

  const runExtraction = useMutation({
    mutationFn: (sourceId: string) => extract({ data: { sourceId } }),
    onSuccess: async (result) => {
      await refresh();
      if (result.ok) toast.success(result.summary);
      else toast.error(result.error);
    },
    onError: () => toast.error("Extraction did not finish. The source is saved; you can try again."),
  });

  const save = useMutation({
    mutationFn: () => createSource({ title: title.trim(), kind, content: content.trim() }),
    onSuccess: async (source) => {
      setTitle("");
      setContent("");
      await refresh();
      toast.success("Source saved. Extracting statements…");
      runExtraction.mutate(source.id);
    },
    onError: () => toast.error("The source could not be saved. Please try again."),
  });

  async function stageFiles(files: File[]) {
    if (files.length === 0) return;
    setReading(true);
    try {
      const parsed = await readFiles(files);
      let register: RegisterEntry[] = [];
      for (const f of parsed) {
        const found = f.name.toLowerCase().endsWith(".csv") ? parseSourceRegister(f.text) : null;
        if (found) register = found;
      }
      const known = new Set(sources.map((s) => s.file_name).filter((n): n is string => !!n));
      setStaged(
        parsed.map((f) => {
          const fileTitle = titleOf(f);
          const reference = isReferenceFile(f.name);
          const entry = reference ? null : matchRegister(register, f.name, fileTitle);
          return {
            path: f.path,
            title: fileTitle.slice(0, 160),
            kind: kindOf(f.name),
            content: f.text.slice(0, MAX_TEXT),
            error: f.error ?? (f.text.trim() ? null : "No text was found in this file."),
            duplicate: known.has(f.path),
            extract: !reference,
            entry,
            date: entry?.date ?? guessDate(f.name),
          };
        }),
      );
    } catch {
      toast.error("Those files could not be opened.");
    } finally {
      setReading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const importable = staged.filter((f) => !f.error && !f.duplicate);
  const importFiles = useMutation({
    mutationFn: async () => {
      const toExtract: string[] = [];
      for (const f of importable) {
        const source = await createSource({
          title: f.title,
          kind: f.kind,
          content: f.content,
          file_name: f.path,
          is_reference: !f.extract,
          document_date: f.date,
          source_family: f.entry?.family || null,
          reference_code: f.entry?.reference || null,
          scope: f.entry?.scope || null,
          classification: f.entry?.classification || null,
          owner: f.entry?.owner || null,
          notes: f.entry?.notes ?? "",
        });
        if (f.extract) toExtract.push(source.id);
      }
      return toExtract;
    },
    onSuccess: async (toExtract) => {
      const count = importable.length;
      setStaged([]);
      await refresh();
      toast.success(`${count} ${count === 1 ? "source" : "sources"} saved.`);
      if (toExtract.length > 0) runQueue.mutate(toExtract);
    },
    onError: async () => {
      await refresh();
      toast.error("Some files could not be saved. Choose the files again to continue; saved ones are skipped.");
    },
  });

  const working = save.isPending || runExtraction.isPending || runQueue.isPending || importFiles.isPending;
  const perSource = new Map<string, number>();
  for (const o of objects) {
    if (o.source_id) perSource.set(o.source_id, (perSource.get(o.source_id) ?? 0) + 1);
  }
  const remaining = sources.filter((s) => !s.is_reference && !perSource.has(s.id));

  return (
    <div>
      <ContextHeader breadcrumbs={["Private knowledge"]} title="Capture" description="Bring in files or paste text. Statements are pulled out as unverified items, each tied to the exact passage it came from. The original text is kept unchanged." />

      <section className="mt-5 rounded-md border border-border bg-card p-4 sm:p-5">
        <h2 className="text-xl font-medium">Import files</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          A ZIP folder, or Word, PDF, Excel, CSV, Markdown and text files. A source register in the
          folder fills in dates, scope, classification and source family.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Label htmlFor="src-files" className="sr-only">
            Files to import
          </Label>
          <Input
            id="src-files"
            ref={fileInput}
            type="file"
            multiple
            accept={ACCEPTED}
            disabled={reading || working}
            className="max-w-sm cursor-pointer"
            onChange={(e) => void stageFiles(Array.from(e.target.files ?? []))}
          />
          {reading ? <span className="text-sm text-muted-foreground">Reading files…</span> : null}
        </div>

        {staged.length > 0 ? (
          <div className="mt-4">
            <p className="text-sm font-medium">
              {staged.length} files found · {importable.length} ready to import
            </p>
            <ul className="mt-2 max-h-96 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {staged.map((f, i) => (
                <li key={f.path} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-sm">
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
                          {f.entry?.classification ? (
                            <Tag className={isRestricted(f.entry.classification) ? "border-negative text-negative" : ""}>
                              {f.entry.classification}
                            </Tag>
                          ) : null}
                          {f.entry?.family ? <span>{f.entry.family}</span> : null}
                        </>
                      )}
                    </p>
                  </div>
                  {f.error || f.duplicate ? null : (
                    <label className="flex shrink-0 items-center gap-2 text-xs">
                      <Checkbox
                        checked={f.extract}
                        onCheckedChange={(v) =>
                          setStaged((list) => list.map((x, j) => (j === i ? { ...x, extract: v === true } : x)))
                        }
                      />
                      Extract statements
                    </label>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              Unticked files are kept as reference material and are not treated as evidence.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={working || importable.length === 0} onClick={() => importFiles.mutate()}>
                {importFiles.isPending ? "Saving…" : `Import ${importable.length} files`}
              </Button>
              <Button variant="outline" disabled={importFiles.isPending} onClick={() => setStaged([])}>
                Clear
              </Button>
            </div>
          </div>
        ) : null}

        {progress ? (
          <p className="mt-4 text-sm" role="status">
            Extracting statements: {progress.done} of {progress.total} sources done. This can take a
            few minutes; keep this page open.
          </p>
        ) : null}
      </section>

      <form
        className="mt-5 grid gap-4 rounded-md border border-border bg-card p-4 sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && content.trim()) save.mutate();
        }}
      >
        <h2 className="text-xl font-medium">Paste text</h2>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
          <div className="grid gap-1.5">
            <Label htmlFor="src-title">Source title</Label>
            <Input id="src-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="src-kind">Kind of source</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger id="src-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {k.charAt(0).toUpperCase() + k.slice(1)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="src-content">Text</Label>
          <Textarea
            id="src-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={8}
            required
            maxLength={20000}
          />
          <p className="text-xs text-muted-foreground">Up to 20,000 characters.</p>
        </div>
        <div>
          <Button type="submit" disabled={working || !title.trim() || !content.trim()}>
            {save.isPending ? "Saving…" : runExtraction.isPending ? "Extracting…" : "Save and extract"}
          </Button>
        </div>
      </form>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <h2 className="text-2xl font-medium">
          Sources <span className="font-mono text-base text-muted-foreground">{sources.length}</span>
        </h2>
        {remaining.length > 0 ? (
          <Button
            variant="outline"
            size="sm"
            disabled={working}
            onClick={() => runQueue.mutate(remaining.map((s) => s.id))}
          >
            Extract remaining ({remaining.length})
          </Button>
        ) : null}
      </div>
      {sources.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No sources captured yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
          {sources.map((s) => (
            <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{s.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Tag>{s.kind}</Tag>
                  {s.is_reference ? <Tag>Reference</Tag> : null}
                  {s.classification ? (
                    <Tag className={isRestricted(s.classification) ? "border-negative text-negative" : ""}>
                      {s.classification}
                    </Tag>
                  ) : null}
                  <span>{s.document_date ? formatDay(s.document_date) : `Added ${formatWhen(s.created_at)}`}</span>
                  {s.source_family ? <span>{s.source_family}</span> : null}
                  {s.is_reference ? null : <span>{perSource.get(s.id) ?? 0} items extracted</span>}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <SourceDetails key={`${s.id}-${s.document_date}-${s.classification}-${s.source_family}-${s.reference_code}-${s.is_reference}`} source={s} />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={working}
                  onClick={() => runExtraction.mutate(s.id)}
                >
                  {runExtraction.isPending && runExtraction.variables === s.id
                    ? "Extracting…"
                    : perSource.has(s.id)
                      ? "Extract again"
                      : "Extract"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
