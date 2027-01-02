import { ContextHeader, Notice } from "@/design-system/";
import { LoadError, MissingPage } from "@/components/route-feedback";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { toast } from "sonner";

import {
  KEEP_TAB_OPEN,
  longTask,
  useTaskResult,
  useTaskRunning,
} from "@/components/background-tasks";
import { SourceList, StagedFiles, type StagedFile } from "@/components/capture-sections";
import { CollapsiblePanel } from "@/components/collapsible-panel";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { pendingReview } from "@/lib/km";
import { createSource, objectsQuery, relationshipsQuery, sourcesQuery } from "@/lib/km-data";
import {
  ACCEPTED,
  DOCLING_MIME_TYPES,
  extOf,
  guessDate,
  isReferenceFile,
  isDoclingFile,
  kindOf,
  matchRegister,
  parseSourceRegister,
  readFiles,
  titleOf,
  type ParsedFile,
  type RegisterEntry,
} from "@/lib/km-import";
import {
  checkDoclingParser,
  deleteSourceUpload,
  extractFromSource,
  ingestUploadedSource,
  registerSourceUpload,
} from "@/lib/km.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/capture")({
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({
    meta: [
      { title: "Capture — Cognitive KM" },
      { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." },
      { property: "og:title", content: "Capture — Cognitive KM" },
      {
        property: "og:description",
        content: "Your private evidence-grounded Cognitive KM workspace.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(sourcesQuery),
      context.queryClient.ensureQueryData(objectsQuery),
      context.queryClient.ensureQueryData(relationshipsQuery),
    ]),
  component: CapturePage,
});

const KINDS = [
  "document",
  "meeting transcript",
  "email",
  "conversation",
  "note",
  "dataset summary",
];
const MAX_TEXT = 200_000;

/** What the last extraction did, kept on screen until the next one so the next step stays visible. */
interface Handoff {
  outcome: "done" | "partial" | "failed";
  text: string;
  /** How many items existed before, so the new ones can be counted. */
  before: number;
  /** The one source to try again, when a single extraction failed. */
  retry?: string;
}

function CapturePage() {
  const { data: sources } = useSuspenseQuery(sourcesQuery);
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const { data: relationships } = useSuspenseQuery(relationshipsQuery);
  const queryClient = useQueryClient();
  const extract = useServerFn(extractFromSource);
  const ingest = useServerFn(ingestUploadedSource);
  const checkParser = useServerFn(checkDoclingParser);
  const registerUpload = useServerFn(registerSourceUpload);
  const deleteUpload = useServerFn(deleteSourceUpload);
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("document");
  const [content, setContent] = useState("");
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [reading, setReading] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  // Kept outside this screen so the count is still right after leaving Capture and coming back mid-run.
  const [progress, setProgress] = useTaskResult<{ done: number; total: number }>(
    "extraction-progress",
  );
  const [handoff, setHandoff] = useTaskResult<Handoff>("extraction");
  const itemCount = () => queryClient.getQueryData(objectsQuery.queryKey)?.length ?? 0;

  async function extractSource(sourceId: string) {
    const currentSources = queryClient.getQueryData(sourcesQuery.queryKey) ?? sources;
    const source = currentSources.find((item) => item.id === sourceId);
    if (source?.storage_path && source.parse_status !== "parsed") {
      const parsed = await ingest({ data: { sourceId } });
      if (!parsed.ok) return parsed;
    }
    return extract({ data: { sourceId } });
  }

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sources"] }),
      queryClient.invalidateQueries({ queryKey: ["objects"] }),
      queryClient.invalidateQueries({ queryKey: ["relationships"] }),
      queryClient.invalidateQueries({ queryKey: ["events"] }),
    ]);
  }

  /** Extracts several sources, three at a time, and reports how many did not finish. */
  const runQueue = useMutation({
    ...longTask("extraction", "Extraction", "/capture", "Capture"),
    mutationFn: async (ids: string[]) => {
      const before = itemCount();
      setHandoff(null);
      let next = 0;
      let done = 0;
      let failed = 0;
      let embeddingUnavailable = false;
      setProgress({ done: 0, total: ids.length });
      const worker = async () => {
        for (;;) {
          const id = ids[next++];
          if (!id) return;
          try {
            const result = await extractSource(id);
            if (!result.ok) failed += 1;
            else embeddingUnavailable ||= result.embeddingUnavailable ?? false;
          } catch {
            failed += 1;
          }
          done += 1;
          setProgress({ done, total: ids.length });
          void queryClient.invalidateQueries({ queryKey: ["objects"] });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      return { total: ids.length, failed, before, embeddingUnavailable };
    },
    onSettled: async () => {
      setProgress(null);
      await refresh();
    },
    onSuccess: ({ total, failed, before, embeddingUnavailable }) => {
      const done = total - failed;
      if (embeddingUnavailable) {
        toast.warning("Semantic embedding is unavailable; search results may be less relevant.");
      }
      setHandoff({
        outcome: failed === 0 ? "done" : done === 0 ? "failed" : "partial",
        text:
          failed === 0
            ? `Statements were extracted from ${total} ${total === 1 ? "source" : "sources"}.`
            : `${failed} of ${total} sources were not extracted. What was read is saved.`,
        before,
      });
    },
    onError: () =>
      toast.error("Extraction did not finish. Your sources are saved; you can try again."),
  });

  const runExtraction = useMutation({
    ...longTask("extraction", "Extraction", "/capture", "Capture"),
    mutationFn: async (sourceId: string) => {
      const before = itemCount();
      setHandoff(null);
      return { result: await extractSource(sourceId), before, sourceId };
    },
    onSuccess: async ({ result, before, sourceId }) => {
      await refresh();
      if (result.ok && result.embeddingUnavailable) {
        toast.warning("Semantic embedding is unavailable; search results may be less relevant.");
      }
      setHandoff(
        result.ok
          ? { outcome: "done", text: result.summary, before }
          : { outcome: "failed", text: result.error, before, retry: sourceId },
      );
    },
    onError: (_error, sourceId) =>
      setHandoff({
        outcome: "failed",
        text: "Extraction did not finish. The source is saved.",
        before: itemCount(),
        retry: sourceId,
      }),
  });

  const save = useMutation({
    mutationFn: () => createSource({ title: title.trim(), kind, content: content.trim() }),
    onSuccess: async (source) => {
      setTitle("");
      setContent("");
      await refresh();
      runExtraction.mutate(source.id);
    },
    onError: () => toast.error("The source could not be saved. Please try again."),
  });

  async function stageFiles(files: File[]) {
    if (files.length === 0) return;
    setReading(true);
    setImportErrors([]);
    try {
      const parsed: (ParsedFile & { uploadFile: File | null; reference: boolean })[] = [];
      for (const file of files) {
        if (isDoclingFile(file.name)) {
          const reference = isReferenceFile(file.name);
          parsed.push({
            path: file.name,
            name: file.name,
            text: "",
            error: null,
            uploadFile: file,
            reference,
          });
        } else {
          parsed.push(
            ...(await readFiles([file])).map((item) => ({
              ...item,
              uploadFile: null,
              reference: isReferenceFile(item.name),
            })),
          );
        }
      }
      let register: RegisterEntry[] = [];
      for (const f of parsed) {
        const found = f.name.toLowerCase().endsWith(".csv") ? parseSourceRegister(f.text) : null;
        if (found) register = found;
      }
      const known = new Set(sources.map((s) => s.file_name).filter((n): n is string => !!n));
      setStaged(
        parsed.map((f) => {
          const fileTitle = titleOf(f);
          const reference = f.reference;
          const entry = reference ? null : matchRegister(register, f.name, fileTitle);
          return {
            path: f.path,
            title: fileTitle.slice(0, 160),
            kind: kindOf(f.name),
            content: f.text.slice(0, MAX_TEXT),
            uploadFile: f.uploadFile,
            error: f.uploadFile
              ? null
              : (f.error ?? (f.text.trim() ? null : "No text was found in this file.")),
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
      const errors: string[] = [];
      let parseFailed = 0;
      if (importable.some((f) => f.uploadFile)) await checkParser({ data: {} });
      for (const f of importable) {
        if (f.uploadFile) {
          let upload: Awaited<ReturnType<typeof registerUpload>>;
          try {
            upload = await registerUpload({
              data: {
                filename: f.uploadFile.name,
                mimeType: DOCLING_MIME_TYPES[extOf(f.uploadFile.name)],
                fileSize: f.uploadFile.size,
                title: f.title,
                kind: f.kind,
                documentDate: f.date,
                sourceFamily: f.entry?.family || null,
                referenceCode: f.entry?.reference || null,
                scope: f.entry?.scope || null,
                classification: f.entry?.classification || null,
                owner: f.entry?.owner || null,
                notes: f.entry?.notes ?? "",
                isReference: !f.extract,
              },
            });
          } catch (error) {
            errors.push(`${f.path}: ${error instanceof Error ? error.message : String(error)}`);
            continue;
          }
          try {
            const { error } = await supabase.storage
              .from("sources")
              .uploadToSignedUrl(upload.storagePath, upload.token, f.uploadFile, {
                contentType: DOCLING_MIME_TYPES[extOf(f.uploadFile.name)],
                upsert: false,
              });
            if (error) throw new Error(`Storage upload failed: ${error.message}`);
          } catch (error) {
            try {
              await deleteUpload({ data: { sourceId: upload.sourceId } });
            } catch (cleanupError) {
              errors.push(
                `${f.path}: ${error instanceof Error ? error.message : String(error)}; cleanup failed: ${
                  cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
                }`,
              );
              continue;
            }
            errors.push(`${f.path}: ${error instanceof Error ? error.message : String(error)}`);
            continue;
          }
          const parsed = await ingest({ data: { sourceId: upload.sourceId } });
          if (!parsed.ok) {
            parseFailed += 1;
            errors.push(`${f.path}: ${parsed.error}`);
          } else if (f.extract) {
            toExtract.push(parsed.sourceId);
          }
        } else {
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
      }
      return { toExtract, parseFailed, errors };
    },
    onSuccess: async ({ toExtract, parseFailed, errors }) => {
      const count = importable.length;
      setStaged([]);
      setImportErrors(errors);
      await refresh();
      if (toExtract.length > 0) runQueue.mutate(toExtract);
      else if (parseFailed === 0 && errors.length === 0) {
        toast.success(
          `${count} ${count === 1 ? "source" : "sources"} saved as reference material.`,
        );
      }
      if (parseFailed > 0) {
        toast.error(
          `${parseFailed} ${parseFailed === 1 ? "file needs" : "files need"} parsing retry; the uploaded sources are saved.`,
        );
      }
    },
    onError: async (error) => {
      setImportErrors([error instanceof Error ? error.message : "Files could not be imported."]);
      await refresh();
      toast.error(error instanceof Error ? error.message : "Some files could not be saved.");
    },
  });

  // True even when the extraction was started before this page was left and reopened.
  const extracting = useTaskRunning("extraction");
  const working = save.isPending || extracting || importFiles.isPending;
  const perSource = new Map<string, number>();
  for (const o of objects) {
    if (o.source_id) perSource.set(o.source_id, (perSource.get(o.source_id) ?? 0) + 1);
  }
  const remaining = sources.filter((s) => !s.is_reference && !perSource.has(s.id));

  const waiting = pendingReview(objects, relationships);
  const added = handoff ? Math.max(0, objects.length - handoff.before) : 0;
  const reviewLink = (
    <Link
      to="/review"
      className={buttonVariants(handoff?.outcome === "done" ? {} : { variant: "outline" })}
    >
      {waiting.total > 0
        ? `Go to Review (${waiting.total} waiting)`
        : "Go to Review and run discovery"}
    </Link>
  );

  return (
    <div className="km-flow">
      <ContextHeader
        breadcrumbs={["Private knowledge"]}
        title="Capture"
        description="Step 1 of the knowledge flow. Bring in files or paste text; statements are pulled out as unverified items with their exact source passages. Review is the next step."
      />

      {importFiles.isPending ? (
        <div role="status">
          <Notice
            title={
              importable.some((file) => file.uploadFile)
                ? `Uploading and parsing ${importable.length} ${importable.length === 1 ? "file" : "files"}…`
                : `Saving ${importable.length} ${importable.length === 1 ? "source" : "sources"}…`
            }
          >
            Stay on this page until the files are saved; statement extraction starts after parsing.
          </Notice>
        </div>
      ) : progress || extracting ? (
        <div role="status">
          <Notice
            title={
              progress
                ? `Extraction is running: ${progress.done} of ${progress.total} sources done`
                : "Extraction is running…"
            }
          >
            This can take a few minutes. {KEEP_TAB_OPEN} The next step appears here when it
            finishes.
          </Notice>
        </div>
      ) : handoff ? (
        <Notice
          variant={
            handoff.outcome === "done"
              ? "info"
              : handoff.outcome === "partial"
                ? "warning"
                : "error"
          }
          title={
            handoff.outcome === "done"
              ? "Extraction finished — next step: Review"
              : handoff.outcome === "partial"
                ? "Extraction stopped part-way"
                : "Extraction did not work"
          }
          action={
            <span className="flex flex-wrap items-center gap-(--ckm-space-2)">
              {handoff.outcome !== "done" && handoff.retry ? (
                <Button
                  disabled={working}
                  onClick={() => runExtraction.mutate(handoff.retry ?? "")}
                >
                  Try again
                </Button>
              ) : handoff.outcome !== "done" && remaining.length > 0 ? (
                <Button
                  disabled={working}
                  onClick={() => runQueue.mutate(remaining.map((s) => s.id))}
                >
                  Extract remaining ({remaining.length})
                </Button>
              ) : null}
              {handoff.outcome === "failed" ? null : reviewLink}
              {added > 0 ? (
                <Link to="/knowledge" className={buttonVariants({ variant: "outline" })}>
                  See the {added} new items
                </Link>
              ) : null}
            </span>
          }
        >
          {handoff.text}{" "}
          {handoff.outcome === "failed"
            ? "Nothing was changed."
            : waiting.total > 0
              ? `${waiting.hypotheses} ${waiting.hypotheses === 1 ? "hypothesis" : "hypotheses"} and ${waiting.connections} candidate ${waiting.connections === 1 ? "connection" : "connections"} are waiting for your decision in Review.`
              : "New items are unverified. Nothing is waiting for a decision yet: run discovery in Review to look for connections and explanations across them."}
        </Notice>
      ) : null}

      <div className="grid gap-(--ckm-space-2)">
        {importErrors.length > 0 ? (
          <Notice variant="error" title="Some files need attention">
            {importErrors.join(" ")}
          </Notice>
        ) : null}
        <CollapsiblePanel
          title="Import files"
          defaultOpen
          hint="A ZIP folder, or PDF, Word, PowerPoint, Excel, CSV, Markdown and text files."
        >
          <div className="grid gap-(--ckm-space-3) md:grid-cols-2 md:items-center">
            <p className="text-sm text-muted-foreground">
              A ZIP folder, or PDF, Word, PowerPoint, Excel, CSV, Markdown and text files. A source
              register in the folder fills in dates, scope, classification and source family.
            </p>
            <div className="flex flex-wrap items-center gap-3">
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
              {reading ? (
                <span className="text-sm text-muted-foreground" role="status">
                  Reading files…
                </span>
              ) : null}
            </div>
          </div>

          {staged.length > 0 ? (
            <div className="mt-4">
              <p className="text-sm font-medium">
                {staged.length} files found · {importable.length} ready to import
              </p>
              <StagedFiles
                staged={staged}
                onToggle={(index, value) =>
                  setStaged((list) =>
                    list.map((x, j) => (j === index ? { ...x, extract: value } : x)),
                  )
                }
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Unticked files are kept as reference material and are not treated as evidence.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  disabled={working || importable.length === 0}
                  onClick={() => importFiles.mutate()}
                >
                  {importFiles.isPending
                    ? "Saving…"
                    : `Import ${importable.length} files and extract`}
                </Button>
                <Button
                  variant="outline"
                  disabled={importFiles.isPending}
                  onClick={() => setStaged([])}
                >
                  Clear
                </Button>
              </div>
            </div>
          ) : null}
        </CollapsiblePanel>

        <p className="ckm-eyebrow text-center">or</p>

        <CollapsiblePanel
          title="Paste text"
          defaultOpen
          hint="Type or paste a note, transcript or email instead of choosing a file."
        >
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim() && content.trim()) save.mutate();
            }}
          >
            <div className="grid content-start gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="src-title">Source title</Label>
                <Input
                  id="src-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  maxLength={160}
                />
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
              <div>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={working || !title.trim() || !content.trim()}
                >
                  {save.isPending ? "Saving…" : extracting ? "Extracting…" : "Save and extract"}
                </Button>
              </div>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="src-content">Text</Label>
              <Textarea
                id="src-content"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={7}
                required
                maxLength={20000}
              />
              <p className="text-xs text-muted-foreground">Up to 20,000 characters.</p>
            </div>
          </form>
        </CollapsiblePanel>
      </div>

      <CollapsiblePanel
        title={`Sources · ${sources.length}`}
        hint={
          sources.length === 0
            ? "No sources captured yet."
            : remaining.length > 0
              ? `${remaining.length} of ${sources.length} sources have not been extracted yet.`
              : "Every source has been extracted. Open to change details or extract again."
        }
        actions={
          remaining.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              disabled={working}
              onClick={() => runQueue.mutate(remaining.map((s) => s.id))}
            >
              Extract remaining ({remaining.length})
            </Button>
          ) : null
        }
      >
        {sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sources captured yet.</p>
        ) : (
          <SourceList
            sources={sources}
            perSource={perSource}
            working={working}
            extractingId={runExtraction.isPending ? (runExtraction.variables ?? null) : null}
            onExtract={(sourceId) => runExtraction.mutate(sourceId)}
          />
        )}
      </CollapsiblePanel>
    </div>
  );
}
