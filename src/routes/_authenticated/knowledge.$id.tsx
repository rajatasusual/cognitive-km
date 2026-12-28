import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, type ErrorComponentProps } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { EventList } from "@/components/event-list";
import { canEditHypothesisTerms } from "@/lib/km-governance";
import {
  HypothesisDetailsDialog,
  InvestigationSection,
  ScopeSection,
} from "@/components/hypothesis-sections";
import { TransitionDialog } from "@/components/transition-dialog";
import { formatWhen, StatusBadge, Tag } from "@/components/status-badge";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  RELATIONSHIP_TYPES,
  TYPE_LABELS,
  type HypothesisState,
  type ObjectType,
} from "@/lib/km";
import { confirmedSide } from "@/lib/km-confidence";
import { hasTriggeredFalsifier, readInvestigationResult } from "@/lib/km-evidence";
import {
  createRelationship,
  deleteObject,
  investigationsQuery,
  objectEventsQuery,
  objectQuery,
  objectsQuery,
  Refused,
  relationshipsQuery,
  scopeVersionsQuery,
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-medium">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function DetailPage() {
  const { id } = Route.useParams();
  const { data: object } = useSuspenseQuery(objectQuery(id));
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const { data: relationships } = useSuspenseQuery(relationshipsQuery);
  const { data: events } = useSuspenseQuery(objectEventsQuery(id));
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [relType, setRelType] = useState<string>("supports");
  const [relTarget, setRelTarget] = useState<string>("");
  const [relWhy, setRelWhy] = useState("");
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
  const addLink = useMutation({
    mutationFn: () =>
      createRelationship(
        {
          source_object_id: object.id,
          target_object_id: relTarget,
          type: relType,
          origin: "human",
          status: "assessed",
          rationale: relWhy.trim(),
        },
        object.title,
      ),
    onSuccess: async () => {
      setRelTarget("");
      setRelWhy("");
      await refresh();
      toast.success("Connection added");
    },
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
  const dateOf = (o: { occurred_on: string | null; source_id: string | null }) =>
    o.occurred_on ?? sourceById.get(o.source_id ?? "")?.document_date ?? null;

  // Support is counted by origin: one source family, or a chain of repetition, is one voice.
  // Only connections a person has assessed or confirmed count; candidates wait in Review.
  const support = confirmedSide(id, relationships, byId, sourceById, "support");
  const opposition = confirmedSide(id, relationships, byId, sourceById, "oppose");
  const candidateLinks = links.filter((r) => r.status === "candidate").length;

  const investigations = useQuery({ ...investigationsQuery(id), enabled: isHypothesis });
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
      <h1 className="mt-3 text-3xl leading-tight font-medium">{object.title}</h1>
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
        <Section title="Where this came from">
          <div className="rounded-md border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              Source: <span className="font-medium text-foreground">{source?.title ?? "A source that was removed"}</span>
            </p>
            {object.source_excerpt ? (
              <blockquote className="mt-3 border-l-2 border-primary pl-3 font-serif text-lg leading-snug">
                “{object.source_excerpt}”
              </blockquote>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                No exact passage could be matched in the source for this item.
              </p>
            )}
            <dl className="mt-3 grid gap-2 text-sm">
              {statement.said_by ? (
                <div>
                  <dt className="inline font-medium">Said or decided by: </dt>
                  <dd className="inline text-muted-foreground">{statement.said_by}</dd>
                </div>
              ) : null}
              {statement.standing && statement.standing !== "unstated" ? (
                <div>
                  <dt className="inline font-medium">The source describes it as: </dt>
                  <dd className="inline text-muted-foreground">{label(statement.standing)}</dd>
                </div>
              ) : null}
              {statement.cites ? (
                <div>
                  <dt className="inline font-medium">Repeats or derives from: </dt>
                  <dd className="inline text-muted-foreground">{statement.cites} — not independent of it</dd>
                </div>
              ) : null}
              {source?.source_family ? (
                <div>
                  <dt className="inline font-medium">Source family: </dt>
                  <dd className="inline text-muted-foreground">{source.source_family}</dd>
                </div>
              ) : null}
              {statement.caveats.length ? (
                <div>
                  <dt className="font-medium">Caveats the source attaches</dt>
                  <dd className="mt-1 text-muted-foreground">
                    <ul className="list-disc pl-5">
                      {statement.caveats.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              ) : null}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              This shows the statement was made, and how the source itself describes it. It does not show the
              statement is accurate.
            </p>
          </div>
        </Section>
      ) : null}

      {isHypothesis ? (
        <Section title="The hypothesis">
          <dl className="grid gap-4 rounded-md border border-border bg-card p-4 text-sm">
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
        </Section>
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
          {isHypothesis ? (
            nextStates.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {nextStates.map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant="outline"
                    onClick={() => setDeciding(s)}
                  >
                    Mark {label(s).toLowerCase()}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">This is a final state.</p>
            )
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {GENERAL_STATES.filter((s) => s !== object.epistemic_status).map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant="outline"
                  disabled={changeEvidence.isPending}
                  onClick={() => changeEvidence.mutate(s)}
                >
                  Mark {s}
                </Button>
              ))}
            </div>
          )}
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
              <Button size="sm" variant="outline" disabled={changeApproval.isPending} onClick={() => changeApproval.mutate("declined")}>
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
        <Section title="Scope">
          <ScopeSection object={object} versions={scopes.data ?? []} />
        </Section>
      ) : null}

      {isHypothesis ? (
        <Section title="Investigation">
          <InvestigationSection object={object} investigations={investigations.data ?? []} />
        </Section>
      ) : null}

      {deciding ? (
        <TransitionDialog hypothesis={object} target={deciding} facts={facts} onClose={() => setDeciding(null)} />
      ) : null}
      {editing ? <HypothesisDetailsDialog object={object} onClose={() => setEditing(false)} /> : null}

      <Section title="Connections">
        {links.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not connected to anything yet.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
            {links.map((r) => {
              const outgoing = r.source_object_id === id;
              const otherId = outgoing ? r.target_object_id : r.source_object_id;
              const other = byId.get(otherId);
              return (
                <li key={r.id} className="px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground">{outgoing ? "This" : "↳"}</span>
                    <Tag className="border-primary text-primary">{label(r.type)}</Tag>
                    {outgoing ? null : <span className="text-muted-foreground">this:</span>}
                    <StatusBadge status={r.status} />
                    {r.contradiction_type ? <Tag>{r.contradiction_type}</Tag> : null}
                    {r.origin === "generated" ? <span className="text-xs text-muted-foreground">Generated</span> : null}
                  </div>
                  <Link
                    to="/knowledge/$id"
                    params={{ id: otherId }}
                    className="mt-1 block font-medium underline decoration-border underline-offset-4"
                  >
                    {other?.title ?? "An older item"}
                  </Link>
                  {r.rationale ? <p className="mt-1 text-muted-foreground">{r.rationale}</p> : null}
                </li>
              );
            })}
          </ul>
        )}

        {others.length > 0 ? (
          <form
            className="mt-4 grid gap-3 rounded-md border border-border bg-card p-4 sm:grid-cols-[11rem_minmax(0,1fr)]"
            onSubmit={(e) => {
              e.preventDefault();
              if (relTarget) addLink.mutate();
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="rel-type">This item…</Label>
              <Select value={relType} onValueChange={setRelType}>
                <SelectTrigger id="rel-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RELATIONSHIP_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {label(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor="rel-target">…this other item</Label>
              <Select value={relTarget} onValueChange={setRelTarget}>
                <SelectTrigger id="rel-target" className="min-w-0 [&>span]:truncate">
                  <SelectValue placeholder="Choose an item" />
                </SelectTrigger>
                <SelectContent className="max-w-[90vw]">
                  {others.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="rel-why">Why, and under what conditions</Label>
              <Input id="rel-why" value={relWhy} onChange={(e) => setRelWhy(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" variant="outline" disabled={!relTarget || addLink.isPending}>
                {addLink.isPending ? "Adding…" : "Add connection"}
              </Button>
            </div>
          </form>
        ) : null}
      </Section>

      {timeline.length > 1 ? (
        <Section title="Timeline">
          <p className="-mt-1 mb-3 text-xs text-muted-foreground">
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
        </Section>
      ) : null}

      <Section title="Change history">
        {events.length ? <EventList events={events} /> : <p className="text-sm text-muted-foreground">No changes recorded.</p>}
      </Section>

      <div className="mt-10 border-t border-border pt-5">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" className="text-negative hover:text-negative">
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
              <AlertDialogAction onClick={() => remove.mutate()}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </article>
  );
}
