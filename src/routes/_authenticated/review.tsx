import { ContextHeader, Notice, Panel, RelationshipChip } from "@/design-system/";
import { LoadError, MissingPage } from "@/components/route-feedback";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";


import { AddKnowledge } from "@/components/add-knowledge";
import { KEEP_TAB_OPEN, longTask, useTaskResult, useTaskRunning } from "@/components/background-tasks";
import { CollapsiblePanel, LimitedList } from "@/components/collapsible-panel";
import { InvestigationRunningLine, useRunningInvestigations, useStartInvestigation } from "@/components/investigation-status";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  canConfirmRelationship,
  CONTRADICTION_HINTS,
  CONTRADICTION_TYPES,
  label,
  ORIGIN_LABELS,
  type HypothesisState,
} from "@/lib/km";
import { readInvestigationResult } from "@/lib/km-evidence";
import { transitionHypothesisState } from "@/lib/km-hypothesis.functions";
import {
  objectsQuery,
  recentInvestigationsQuery,
  relationshipsQuery,
  updateRelationship,
  type ObjectSummary,
  type Relationship,
} from "@/lib/km-data";
import { discoverKnowledge } from "@/lib/km.functions";

export const Route = createFileRoute("/_authenticated/review")({
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({
    meta: [
      { title: "Review — Cognitive KM" },
      { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." },
      { property: "og:title", content: "Review — Cognitive KM" },
      { property: "og:description", content: "Your private evidence-grounded Cognitive KM workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(objectsQuery),
      context.queryClient.ensureQueryData(relationshipsQuery),
      context.queryClient.ensureQueryData(recentInvestigationsQuery),
    ]),
  component: ReviewPage,
});

function ReviewPage() {
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const { data: relationships } = useSuspenseQuery(relationshipsQuery);
  const queryClient = useQueryClient();
  const { data: reports } = useSuspenseQuery(recentInvestigationsQuery);
  const discover = useServerFn(discoverKnowledge);
  const transition = useServerFn(transitionHypothesisState);
  const [discovery, setDiscovery] = useTaskResult<{ ok: boolean; text: string }>("discovery");

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["objects"] }),
      queryClient.invalidateQueries({ queryKey: ["relationships"] }),
      queryClient.invalidateQueries({ queryKey: ["events"] }),
    ]);
  }

  const running = useRunningInvestigations();
  const startInvestigation = useStartInvestigation();
  const discovering = useTaskRunning("discovery");
  const runDiscovery = useMutation({
    ...longTask("discovery", "Discovery", "/review", "Review"),
    mutationFn: () => discover(),
    onSuccess: async (result) => {
      await refresh();
      setDiscovery(result.ok ? { ok: true, text: result.summary } : { ok: false, text: result.error });
      if (result.ok && result.embeddingUnavailable) {
        toast.warning("Semantic embedding is unavailable; discovery may be less relevant.");
      }
    },
    onError: () =>
      setDiscovery({ ok: false, text: "Discovery did not finish. Nothing was changed; please try again." }),
  });

  const moveHypothesis = useMutation({
    mutationFn: (v: { object: ObjectSummary; next: HypothesisState }) =>
      transition({
        data: {
          hypothesisId: v.object.id,
          expected: v.object.epistemic_status as HypothesisState,
          targetState: v.next,
          rationale: "From the review queue",
        },
      }),
    onSuccess: async (result, v) => {
      await refresh();
      if (!result.ok) {
        toast.error(`${result.error} Open the hypothesis to complete it.`);
        return;
      }
      if (v.next === "under_investigation") {
        startInvestigation(v.object.id);
        toast.success("Now under investigation. The investigation has started; follow it in queue 2.");
      }
    },
    onError: () => toast.error("That change could not be saved."),
  });

  const assess = useMutation({
    mutationFn: (v: { rel: Relationship; patch: { status?: string; contradiction_type?: string | null } }) =>
      updateRelationship(v.rel, v.patch, byId.get(v.rel.source_object_id)?.title ?? ""),
    onSuccess: refresh,
    onError: () => toast.error("That change could not be saved."),
  });

  const byId = new Map(objects.map((o) => [o.id, o]));
  const proposed = objects.filter((o) => o.type === "hypothesis" && o.epistemic_status === "proposed");
  // The newest finished report for each hypothesis that is still live and waiting for a decision.
  const awaiting = reports
    .filter((r, i, all) => all.findIndex((x) => x.hypothesis_id === r.hypothesis_id) === i)
    .map((r) => ({ report: r, hypothesis: byId.get(r.hypothesis_id), result: readInvestigationResult(r.result) }))
    .filter(
      (x) =>
        x.hypothesis &&
        ["under_investigation", "reopened", "contested", "unresolved"].includes(x.hypothesis.epistemic_status),
    );
  // Under investigation with no finished report yet: kept in view so a started hypothesis never disappears.
  const reported = new Set(awaiting.map((x) => x.report.hypothesis_id));
  const investigating = objects
    .filter(
      (o) =>
        o.type === "hypothesis" && ["under_investigation", "reopened"].includes(o.epistemic_status) && !reported.has(o.id),
    )
    .sort((a, b) => Number(running.has(b.id)) - Number(running.has(a.id)));
  const candidates = relationships.filter(
    (r) =>
      r.status === "candidate" &&
      // Links from a generated hypothesis to the items it was built on are shown with the hypothesis.
      !(r.type === "derived_from" && byId.get(r.source_object_id)?.type === "hypothesis"),
  );

  const waiting = awaiting.length + proposed.length + candidates.length;
  const discoverButton = (text: string, secondary: boolean) => (
    <Button
      {...(secondary ? { variant: "outline" as const } : {})}
      onClick={() => runDiscovery.mutate()}
      disabled={discovering || objects.length < 2}
    >
      {text}
    </Button>
  );

  return (
    <div className="km-flow">
      <ContextHeader
        breadcrumbs={["Private knowledge"]}
        title="Review"
        description={`${awaiting.length + proposed.length} hypotheses and ${candidates.length} candidate connections are waiting. Work from investigated decisions to new proposals, then confirm or dismiss connections.`}
        actions={<AddKnowledge defaultType="hypothesis" triggerLabel="New hypothesis" />}
      />

      {discovering ? (
        <div role="status">
          <Notice title="Discovery is running: looking for connections and hypotheses…">
            Reading across all {objects.length} of your items. This can take up to a minute. {KEEP_TAB_OPEN} New
            proposals will appear in queues 3 and 4.
          </Notice>
        </div>
      ) : discovery ? (
        <Notice
          variant={discovery.ok ? "info" : "error"}
          title={discovery.ok ? "Discovery finished — next step: decide below" : "Discovery did not work"}
          action={discoverButton(discovery.ok ? "Run discovery again" : "Try again", discovery.ok)}
        >
          {discovery.text}
          {discovery.ok
            ? " New hypotheses are in queue 3 and new connections in queue 4; none of them count until you decide."
            : " Nothing was changed."}
        </Notice>
      ) : waiting > 0 ? (
        <Notice title={`Next step: decide on the ${waiting} waiting below`} action={discoverButton("Run discovery", true)}>
          Work from investigated decisions to new proposals, then connections. When you want more to consider, discovery
          reads across all {objects.length} of your items and adds proposed links and explanations to these queues.
        </Notice>
      ) : (
        <Notice title="Next step: look for connections and hypotheses" action={discoverButton("Run discovery", false)}>
          Nothing is waiting for a decision. Discovery reads across all {objects.length} of your items, starting from
          live hypotheses and open questions, and proposes links and explanations for you to decide on here. It can
          take up to a minute.
        </Notice>
      )}

      <CollapsiblePanel
        title={`1. Investigated, awaiting your decision · ${awaiting.length}`}
        defaultOpen={awaiting.length > 0}
        hint={
          awaiting.length === 0
            ? "No investigation report is waiting for a decision."
            : "Hypotheses with a finished investigation report. Open to decide."
        }
      >
        {awaiting.length === 0 ? (
          <p className="ckm-body">No investigation report is waiting for a decision.</p>
        ) : (
          <LimitedList items={awaiting} limit={2} noun="reports">
            {({ report, hypothesis, result }) => (
              <li key={report.id}>
                <Panel variant="muted">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={hypothesis?.epistemic_status ?? "unknown"} />
                    {result ? <StatusBadge status={result.overall_assessment} /> : null}
                    <span className="ckm-caption">
                      Run {report.run_number}
                      {result ? ` · suggested: ${label(result.recommended_action).toLowerCase()}` : ""}
                    </span>
                  </div>
                  <Link
                    to="/knowledge/$id"
                    params={{ id: report.hypothesis_id }}
                    className="mt-2 block font-medium underline decoration-border underline-offset-4"
                  >
                    {hypothesis?.title ?? "A hypothesis"}
                  </Link>
                  {running.get(report.hypothesis_id) ? (
                    <div className="mt-2">
                      <InvestigationRunningLine run={running.get(report.hypothesis_id)!} />
                    </div>
                  ) : null}
                  <div className="mt-3">
                    <Link to="/knowledge/$id" params={{ id: report.hypothesis_id }} className={buttonVariants()}>
                      Review decision
                    </Link>
                  </div>
                </Panel>
              </li>
            )}
          </LimitedList>
        )}
      </CollapsiblePanel>
      <CollapsiblePanel
        key={investigating.length > 0 ? "has-investigating" : "no-investigating"}
        title={`2. Under investigation · ${investigating.length}`}
        defaultOpen={investigating.length > 0}
        hint={
          investigating.length === 0
            ? "No hypothesis is under investigation without a report."
            : `${[...running.keys()].filter((id) => investigating.some((h) => h.id === id)).length} running now. A hypothesis moves to queue 1 when its report is saved.`
        }
      >
        {investigating.length === 0 ? (
          <p className="ckm-body">No hypothesis is under investigation without a report.</p>
        ) : (
          <LimitedList items={investigating} limit={3} noun="hypotheses">
            {(h) => {
              const run = running.get(h.id);
              return (
                <li key={h.id}>
                  <Panel variant="muted">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={h.epistemic_status} />
                      <span className="ckm-caption">{run ? "Investigation running" : "No report yet"}</span>
                    </div>
                    <Link
                      to="/knowledge/$id"
                      params={{ id: h.id }}
                      className="mt-2 block font-medium underline decoration-border underline-offset-4"
                    >
                      {h.title}
                    </Link>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {run ? (
                        <InvestigationRunningLine run={run} />
                      ) : (
                        <Button size="sm" onClick={() => startInvestigation(h.id)}>
                          Run investigation
                        </Button>
                      )}
                      <Link
                        to="/knowledge/$id"
                        params={{ id: h.id }}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        Open hypothesis
                      </Link>
                    </div>
                  </Panel>
                </li>
              );
            }}
          </LimitedList>
        )}
      </CollapsiblePanel>
      <CollapsiblePanel
        title={`3. Proposed hypotheses · ${proposed.length}`}
        defaultOpen={proposed.length > 0}
        hint={
          proposed.length === 0
            ? "No hypotheses are waiting for a decision."
            : "New explanations to investigate or archive."
        }
      >
        {proposed.length === 0 ? (
          <p className="ckm-body">No hypotheses are waiting for a decision.</p>
        ) : (
          <LimitedList items={proposed} limit={2} noun="hypotheses">
            {(h) => (
              <li key={h.id}>
                <Panel variant="muted">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={h.epistemic_status} />
                    <span className="ckm-caption">{ORIGIN_LABELS[h.origin] ?? h.origin}</span>
                  </div>
                  <Link
                    to="/knowledge/$id"
                    params={{ id: h.id }}
                    className="mt-2 block font-medium underline decoration-border underline-offset-4"
                  >
                    {h.title}
                  </Link>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={moveHypothesis.isPending}
                      onClick={() => moveHypothesis.mutate({ object: h, next: "under_investigation" })}
                    >
                      Start investigating
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={moveHypothesis.isPending}
                      onClick={() => moveHypothesis.mutate({ object: h, next: "archived" })}
                    >
                      Archive
                    </Button>
                  </div>
                </Panel>
              </li>
            )}
          </LimitedList>
        )}
      </CollapsiblePanel>

      <CollapsiblePanel
        title={`4. Candidate connections · ${candidates.length}`}
        defaultOpen={candidates.length > 0}
        hint={
          candidates.length === 0
            ? "No connections are waiting for a decision."
            : "Suggested links between items. Confirm or dismiss each one."
        }
      >
        {candidates.length === 0 ? (
          <p className="ckm-body">No connections are waiting for a decision.</p>
        ) : (
          <LimitedList items={candidates} limit={2} noun="connections">
            {(r) => {
              const from = byId.get(r.source_object_id);
              const to = byId.get(r.target_object_id);
              return (
                <li key={r.id}>
                  <Panel variant="muted">
                    <div className="grid gap-2 text-sm">
                      <Link
                        to="/knowledge/$id"
                        params={{ id: r.source_object_id }}
                        className="font-medium underline decoration-border underline-offset-4"
                      >
                        {from?.title ?? "An older item"}
                      </Link>
                      <div>
                        <RelationshipChip verb={label(r.type)} direction="outgoing" status="proposed" />
                      </div>
                      <Link
                        to="/knowledge/$id"
                        params={{ id: r.target_object_id }}
                        className="font-medium underline decoration-border underline-offset-4"
                      >
                        {to?.title ?? "An older item"}
                      </Link>
                    </div>
                    {r.rationale ? <p className="mt-2 text-sm text-muted-foreground">{r.rationale}</p> : null}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {r.type === "contradicts" ? (
                        <Select
                          value={r.contradiction_type ?? ""}
                          onValueChange={(v) => assess.mutate({ rel: r, patch: { contradiction_type: v } })}
                        >
                          <SelectTrigger aria-label="Kind of contradiction" className="h-9 w-56">
                            <SelectValue placeholder="Classify the contradiction" />
                          </SelectTrigger>
                          <SelectContent>
                            {CONTRADICTION_TYPES.map((c) => (
                              <SelectItem key={c} value={c}>
                                {label(c)} — {CONTRADICTION_HINTS[c]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : null}
                      <Button
                        size="sm"
                        disabled={assess.isPending || !canConfirmRelationship(r.type, r.contradiction_type)}
                        onClick={() => assess.mutate({ rel: r, patch: { status: "supported" } })}
                      >
                        Confirm link
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={assess.isPending}
                        onClick={() => assess.mutate({ rel: r, patch: { status: "rejected" } })}
                      >
                        Dismiss
                      </Button>
                    </div>
                    {r.type === "contradicts" && !r.contradiction_type ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Classify the contradiction before confirming it.
                      </p>
                    ) : null}
                  </Panel>
                </li>
              );
            }}
          </LimitedList>
        )}
      </CollapsiblePanel>
    </div>
  );
}
