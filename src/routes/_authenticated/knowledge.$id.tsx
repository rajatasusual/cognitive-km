import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useRunningInvestigations } from "@/components/investigation-status";
import { createFileRoute, Link, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { AddConnection } from "@/components/add-connection";
import { CollapsiblePanel } from "@/components/collapsible-panel";
import { timelineEvents } from "@/components/event-list";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { canEditHypothesisTerms } from "@/lib/km-governance";
import {
  HypothesisDetailsDialog,
  InvestigationSection,
  ScopeSection,
} from "@/components/hypothesis-sections";
import { TransitionDialog } from "@/components/transition-dialog";
import { formatWhen, knowledgeStatus, StatusBadge, Tag } from "@/components/status-badge";
import { EvidencePanel, KnowledgeTimeline, Notice, RelationshipExplorer } from "@/design-system/design-system---cognitive-km-83294a";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  formatDay,
  GENERAL_STATES,
  isRestricted,
  readStatementDetails,
  label,
  MEMORY_LABELS,
  memoryOf,
  nextHypothesisStates,
  ORIGIN_LABELS,
  readHypothesisDetails,
  TYPE_LABELS,
  type HypothesisState,
  type ObjectType,
} from "@/lib/km";
import { confirmedSide } from "@/lib/km-confidence";
import { hasTriggeredFalsifier, readInvestigationResult } from "@/lib/km-evidence";
import {
  deleteObject,
  investigationsQuery,
  objectEventsQuery,
  objectQuery,
  objectsQuery,
  Refused,
  relationshipsQuery,
  scopeVersionsQuery,
  type Relationship,
  setEvidenceStatus,
  setInstitutionalStatus,
  sourcesQuery,
} from "@/lib/km-data";

export const Route = createFileRoute("/_authenticated/knowledge/$id")({
  head: () => ({ meta: [{ title: "Knowledge item — Cognitive KM" }] }),
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(objectQuery(params.id)),
      context.queryClient.ensureQueryData(objectsQuery),
      context.queryClient.ensureQueryData(relationshipsQuery),
      context.queryClient.ensureQueryData(objectEventsQuery(params.id)),
      context.queryClient.ensureQueryData(sourcesQuery),
    ]),
  component: DetailPage,
  notFoundComponent: () => (
    <div>
      <h1 className="text-2xl font-medium">This item no longer exists</h1>
      <p className="mt-2 text-sm text-muted-foreground">It may have been deleted.</p>
      <Link to="/knowledge" className="mt-4 inline-block text-sm text-primary underline underline-offset-4">
        Back to knowledge
      </Link>
    </div>
  ),
  errorComponent: ({ error }: ErrorComponentProps) => (
    <div>
      <h1 className="text-2xl font-medium">This item could not be loaded</h1>
      <p className="mt-2 text-sm text-muted-foreground">{"Your knowledge is unchanged. Please try again."}</p>
      <Link to="/knowledge" className="mt-4 inline-block text-sm text-primary underline underline-offset-4">
        Back to knowledge
      </Link>
    </div>
  ),
});

function DetailPage() {
  const { id } = Route.useParams();
  const { data: object } = useSuspenseQuery(objectQuery(id));
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const { data: relationships } = useSuspenseQuery(relationshipsQuery);
  const { data: events } = useSuspenseQuery(objectEventsQuery(id));
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [openSection, setOpenSection] = useState<Record<string, boolean>>({});
  /** Opens a folded section and brings it into view; used by the actions beside the title. */
  const reveal = (section: string) => {
    setOpenSection((s) => ({ ...s, [section]: true }));
    requestAnimationFrame(() => document.getElementById(`item-${section}`)?.scrollIntoView({ block: "start" }));
  };
  const section = (name: string, startOpen = false) => ({
    id: `item-${name}`,
    open: openSection[name] ?? startOpen,
    onOpenChange: (open: boolean) => setOpenSection((s) => ({ ...s, [name]: open })),
    className: "km-section",
  });
  const [deciding, setDeciding] = useState<HypothesisState | null>(null);
  const [editing, setEditing] = useState(false);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["objects"] }),
      queryClient.invalidateQueries({ queryKey: ["relationships"] }),
      queryClient.invalidateQueries({ queryKey: ["events"] }),
    ]);
  }
  const failed = () => toast.error("That change could not be saved.");

  const changeEvidence = useMutation({
    mutationFn: (next: string) => setEvidenceStatus(object, next, ""),
    onSuccess: refresh,
    onError: (e) => (e instanceof Refused ? toast.error(e.message) : failed()),
  });
  const changeApproval = useMutation({
    mutationFn: (next: string) => setInstitutionalStatus(object, next),
    onSuccess: refresh,
    onError: failed,
  });
  const remove = useMutation({
    mutationFn: () => deleteObject(object),
    onSuccess: async () => {
      await navigate({ to: "/knowledge" });
      queryClient.removeQueries({ queryKey: ["objects", id] });
      await refresh();
      toast.success("Deleted");
    },
    onError: failed,
  });

  const isHypothesis = object.type === "hypothesis";
  const details = readHypothesisDetails(object.details);
  const nextStates = nextHypothesisStates(object.epistemic_status);
  const byId = new Map(objects.map((o) => [o.id, o]));
  const links = relationships.filter(
    (r) => r.source_object_id === id || r.target_object_id === id,
  );
  const others = objects.filter((o) => o.id !== id);
  const { data: sources } = useSuspenseQuery(sourcesQuery);
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const source = sourceById.get(object.source_id ?? "") ?? null;
  const statement = readStatementDetails(object.details);
  const restricted = isRestricted(source?.classification, object.details);
  const evidenceDetail = [
    source?.source_family ? `Source family: ${source.source_family}` : null,
    statement.said_by ? `Said or decided by: ${statement.said_by}` : null,
    statement.standing && statement.standing !== "unstated" ? `Source standing: ${label(statement.standing)}` : null,
    statement.cites ? `Repeats or derives from: ${statement.cites} — not independent of it` : null,
    !object.source_excerpt ? "No exact passage was matched in the source" : null,
  ].filter((value): value is string => !!value).join(" · ");
  const dateOf = (o: { occurred_on: string | null; source_id: string | null }) =>
    o.occurred_on ?? sourceById.get(o.source_id ?? "")?.document_date ?? null;

  // Support is counted by origin: one source family, or a chain of repetition, is one voice.
  // Only connections a person has assessed or confirmed count; candidates wait in Review.
  const support = confirmedSide(id, relationships, byId, sourceById, "support");
  const opposition = confirmedSide(id, relationships, byId, sourceById, "oppose");
  const candidateLinks = links.filter((r) => r.status === "candidate").length;
  const explorerItems = links.map((r) => {
    const outgoing = r.source_object_id === id;
    const otherId = outgoing ? r.target_object_id : r.source_object_id;
    const other = byId.get(otherId);
    const otherSource = other?.source_id ? sourceById.get(other.source_id) : undefined;
    return {
      id: r.id,
      label: label(r.type),
      target: other?.title ?? "An older item",
      kind: other ? TYPE_LABELS[other.type as ObjectType] ?? other.type : "Knowledge asset",
      status: r.status === "candidate" ? (r.origin === "generated" ? "inferred" as const : "proposed" as const) : knowledgeStatus(r.status),
      direction: outgoing ? "outgoing" as const : "incoming" as const,
      ...(r.rationale ? { rationale: r.rationale } : {}),
      ...(otherSource?.title ? { evidence: otherSource.title } : {}),
    };
  });

  const statusChoices: readonly string[] = isHypothesis
    ? nextStates
    : GENERAL_STATES.filter((s) => s !== object.epistemic_status);
  const investigations = useQuery({ ...investigationsQuery(id), enabled: isHypothesis });
  const investigationRunning = useRunningInvestigations().has(id);
  const scopes = useQuery({ ...scopeVersionsQuery(id), enabled: isHypothesis });
  const latestRun = (investigations.data ?? []).find((i) => i.status === "completed");
  const latestResult = latestRun ? readInvestigationResult(latestRun.result) : null;
  const facts = {
    independentSupport: support.independent_origins,
    triggeredFalsifier: hasTriggeredFalsifier(latestResult),
    hasOpposingEvidence: opposition.item_ids.length > 0 || (latestResult?.opposing_evidence.item_ids.length ?? 0) > 0,
    hasCompletedInvestigation: !!latestRun,
    investigationId: latestRun?.id,
  };

  const timeline = [object, ...links.map((r) => byId.get(r.source_object_id === id ? r.target_object_id : r.source_object_id))]
    .filter((o): o is NonNullable<typeof o> => !!o)
    .filter((o, i, all) => all.findIndex((x) => x.id === o.id) === i)
    .map((o) => ({ item: o, date: dateOf(o) }))
    // Dated items in order; items whose source gives no date follow, marked as undated.
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));

  return (
    <article>
      <Link to="/knowledge" className="text-sm text-muted-foreground hover:text-foreground">
        ← Knowledge
      </Link>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Tag>{TYPE_LABELS[object.type as ObjectType] ?? object.type}</Tag>
        <Tag>
          {(() => {
            const memory = memoryOf(object.type, object.epistemic_status);
            return memory ? `${MEMORY_LABELS[memory]} memory` : "Set aside";
          })()}
        </Tag>
        {source?.scope ? <Tag>{source.scope}</Tag> : null}
        {restricted ? (
          <Tag className="border-negative text-negative">{source?.classification ?? "Restricted"}</Tag>
        ) : source?.classification ? (
          <Tag>{source.classification}</Tag>
        ) : null}
        <span className="text-xs text-muted-foreground">
          {ORIGIN_LABELS[object.origin] ?? object.origin}
          {dateOf(object) ? ` · refers to ${formatDay(dateOf(object))}` : ""} · added {formatWhen(object.created_at)}
        </span>
      </div>
      <div className="mt-3 grid gap-(--ckm-space-3) md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
        <h1 className="text-3xl leading-tight font-medium">{object.title}</h1>
        <div className="flex flex-wrap items-center gap-(--ckm-space-2)">
          {isHypothesis ? (
            <Button size="sm" onClick={() => reveal("investigation")}>
              {investigationRunning ? "Investigating… see progress" : "Investigate"}
            </Button>
          ) : null}
          {isHypothesis && (scopes.data ?? []).length > 0 ? (
            <Button size="sm" variant="outline" onClick={() => reveal("scope")}>
              Scope
            </Button>
          ) : null}
          {statusChoices.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={changeEvidence.isPending}>
                  Change status
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {statusChoices.map((s) => (
                  <DropdownMenuItem
                    key={s}
                    {...(["rejected", "archived", "superseded"].includes(s) ? { className: "text-(--ckm-danger)" } : {})}
                    onSelect={() => (isHypothesis ? setDeciding(s as HypothesisState) : changeEvidence.mutate(s))}
                  >
                    Mark {label(s).toLowerCase()}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
      {object.content && object.content !== object.title ? (
        <p className="mt-3 max-w-3xl whitespace-pre-wrap leading-relaxed">{object.content}</p>
      ) : null}
      {object.context ? (
        <p className="mt-3 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Context: </span>
          {object.context}
        </p>
      ) : null}

      {object.origin === "extracted" ? (
        <CollapsiblePanel bare title="Where this came from" {...section("evidence", true)}>
          <EvidencePanel
            title=""
            sources={[{
              id: source?.id ?? object.id,
              name: source?.title ?? "A source that was removed",
              type: source?.kind ?? "Source",
              ...(evidenceDetail ? { detail: evidenceDetail } : {}),
              capturedAt: formatWhen(object.created_at),
              ...(object.source_excerpt ? { excerpt: object.source_excerpt } : {}),
              state: "extracted",
            }]}
            provenance={[
              { label: "Source captured", detail: `${source?.title ?? "Source"} · ${formatWhen(object.created_at)}`, state: "complete" },
              { label: "Statement extracted", detail: "AI extraction; the exact passage is available above", state: "complete" },
              {
                label: "Human review",
                detail: object.epistemic_status === "unverified" ? "Still needed before this counts as verified" : label(object.epistemic_status),
                state: object.epistemic_status === "unverified" ? "current" : "complete",
              },
            ]}
          />
          {statement.caveats.length ? (
            <Notice variant="warning" title="Caveats the source attaches" className="mt-3">
              <ul className="list-disc pl-5">
                {statement.caveats.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </Notice>
          ) : null}
        </CollapsiblePanel>
      ) : null}

      {isHypothesis ? (
        <CollapsiblePanel
          title="The hypothesis"
          hint={details.mechanism ? `Mechanism: ${details.mechanism.slice(0, 140)}${details.mechanism.length > 140 ? "…" : ""}` : "No mechanism stated yet."}
          {...section("terms")}
        >
          <dl className="grid gap-4 text-sm">
            <div>
              <dt className="font-medium">Proposed mechanism</dt>
              <dd className="mt-1 text-muted-foreground">{details.mechanism || "Not stated yet."}</dd>
            </div>
            <div>
              <dt className="font-medium">Assumptions</dt>
              <dd className="mt-1 text-muted-foreground">
                {details.assumptions.length ? (
                  <ul className="list-disc pl-5">
                    {details.assumptions.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                ) : (
                  "None recorded."
                )}
              </dd>
            </div>
            <div>
              <dt className="font-medium">What would prove it wrong</dt>
              <dd className="mt-1 text-muted-foreground">
                {details.falsifiers.length ? (
                  <ul className="list-disc pl-5">
                    {details.falsifiers.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                ) : (
                  "None recorded."
                )}
              </dd>
            </div>
          </dl>
          {canEditHypothesisTerms(object.epistemic_status) ? (
            <div className="mt-3">
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                Edit hypothesis details
              </Button>
            </div>
          ) : null}
        </CollapsiblePanel>
      ) : null}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <section className="rounded-md border border-border bg-card p-4">
          <h2 className="text-xl font-medium">Evidence status</h2>
          <p className="mt-1 text-xs text-muted-foreground">How well the evidence supports this.</p>
          <div className="mt-3">
            <StatusBadge status={object.epistemic_status} className="text-xs" />
          </div>
          {support.item_ids.length > 0 || isHypothesis ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Confirmed support: {support.item_ids.length} {support.item_ids.length === 1 ? "item" : "items"} from{" "}
              <span className="font-medium text-foreground">
                {support.independent_origins} independent {support.independent_origins === 1 ? "origin" : "origins"}
              </span>
              .
              {support.item_ids.length > support.independent_origins ? " Items repeated from the same origin are counted once." : ""}
              {opposition.item_ids.length > 0 ? ` Confirmed opposition: ${opposition.item_ids.length}.` : ""}
              {candidateLinks > 0 ? ` ${candidateLinks} suggested ${candidateLinks === 1 ? "connection does" : "connections do"} not count until assessed in Review.` : ""}
            </p>
          ) : null}
          <p className="mt-3 text-sm text-muted-foreground">
            {statusChoices.length > 0 ? "Use “Change status” beside the title to record a decision." : "This is a final state."}
          </p>
        </section>

        <section className="rounded-md border border-border bg-card p-4">
          <h2 className="text-xl font-medium">Formal approval</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Kept separate from the evidence: something can be supported but not adopted.
          </p>
          <div className="mt-3">
            <StatusBadge status={object.institutional_status} className="text-xs" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {object.institutional_status !== "approved" ? (
              <Button size="sm" variant="outline" disabled={changeApproval.isPending} onClick={() => changeApproval.mutate("approved")}>
                Approve
              </Button>
            ) : null}
            {object.institutional_status !== "declined" ? (
              <Button size="sm" variant="destructive" disabled={changeApproval.isPending} onClick={() => changeApproval.mutate("declined")}>
                Decline
              </Button>
            ) : null}
            {object.institutional_status !== "not_reviewed" ? (
              <Button size="sm" variant="ghost" disabled={changeApproval.isPending} onClick={() => changeApproval.mutate("not_reviewed")}>
                Clear
              </Button>
            ) : null}
          </div>
        </section>
      </div>

      {isHypothesis && (scopes.data ?? []).length > 0 ? (
        <CollapsiblePanel bare title="Scope" hint="Where and when this hypothesis is accepted." {...section("scope", true)}>
          <ScopeSection object={object} versions={scopes.data ?? []} />
        </CollapsiblePanel>
      ) : null}

      {isHypothesis ? (
        <CollapsiblePanel
          bare
          title={`Investigation · ${(investigations.data ?? []).length} ${(investigations.data ?? []).length === 1 ? "run" : "runs"}`}
          hint={latestRun ? "A finished report is ready. Open to read it or run another." : "No report yet. Open to run an investigation."}
          {...section("investigation", true)}
        >
          <InvestigationSection object={object} investigations={investigations.data ?? []} />
        </CollapsiblePanel>
      ) : null}

      {deciding ? (
        <TransitionDialog hypothesis={object} target={deciding} facts={facts} onClose={() => setDeciding(null)} />
      ) : null}
      {editing ? <HypothesisDetailsDialog object={object} onClose={() => setEditing(false)} /> : null}

      <CollapsiblePanel
        bare
        title={`Connections · ${links.length}`}
        hint={links.length === 0 ? "Nothing is connected to this item yet." : `${links.length - candidateLinks} recorded and ${candidateLinks} suggested. Open for the map, the list and each reason.`}
        {...section("connections", true)}
      >
        <RelationshipExplorer
          center={object.title}
          items={explorerItems}
          defaultView="list"
          title="Relationship map and list"
          onOpen={(item) => {
            const relationship = links.find((r) => r.id === item.id);
            if (!relationship) return;
            const otherId = relationship.source_object_id === id ? relationship.target_object_id : relationship.source_object_id;
            void navigate({ to: "/knowledge/$id", params: { id: otherId } });
          }}
        />
        {others.length > 0 ? (
          <CollapsiblePanel title="Add a connection" headingLevel={3} className="mt-4" hint="Record a link from this item to another, with the reason.">
            <AddConnection object={object} others={others} />
          </CollapsiblePanel>
        ) : null}
      </CollapsiblePanel>

      {timeline.length > 1 ? (
        <CollapsiblePanel title={`Timeline · ${timeline.length}`} hint="This item and everything connected to it, in the order it happened." {...section("timeline")}>
          <p className="mb-3 text-xs text-muted-foreground">
            This item and everything connected to it, in the order it happened. Undated items come last.
          </p>
          <ol className="grid gap-0 border-l-2 border-border pl-4">
            {timeline.map(({ item: t, date }) => (
              <li key={t.id} className="relative pb-4 text-sm last:pb-0">
                <span
                  aria-hidden="true"
                  className={`absolute top-1.5 -left-[1.4rem] size-2.5 rounded-full ${t.id === id ? "bg-primary" : "bg-border"}`}
                />
                <p className="font-mono text-xs text-muted-foreground">
                  {formatDay(date)} · {TYPE_LABELS[t.type as ObjectType] ?? t.type}
                </p>
                {t.id === id ? (
                  <p className="font-medium">{t.title} (this item)</p>
                ) : (
                  <Link
                    to="/knowledge/$id"
                    params={{ id: t.id }}
                    className="font-medium underline decoration-border underline-offset-4"
                  >
                    {t.title}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </CollapsiblePanel>
      ) : null}

      <CollapsiblePanel
        bare
        title={`Change history · ${events.length}`}
        hint={events[0] ? `Last change: ${label(events[0].event_type)}, ${formatWhen(events[0].created_at)}.` : "No changes recorded yet."}
        {...section("history")}
      >
        <KnowledgeTimeline title="" events={timelineEvents(events)} />
      </CollapsiblePanel>

      <div className="mt-10 border-t border-border pt-5">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">
              Delete this item
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this item?</AlertDialogTitle>
              <AlertDialogDescription>
                The item and its connections are removed for good. The history keeps a note that it was deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction asChild>
                <Button variant="destructive" onClick={() => remove.mutate()}>Delete</Button>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </article>
  );
}
