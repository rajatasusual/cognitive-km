import { LoadError, MissingPage } from "@/components/route-feedback";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { AddKnowledge } from "@/components/add-knowledge";
import { StatusBadge, Tag } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { canConfirmRelationship, CONTRADICTION_HINTS, CONTRADICTION_TYPES, label, ORIGIN_LABELS } from "@/lib/km";
import {
  objectsQuery,
  relationshipsQuery,
  setEpistemicStatus,
  updateRelationship,
  type ObjectSummary,
  type Relationship,
} from "@/lib/km-data";
import { discoverKnowledge } from "@/lib/km.functions";

export const Route = createFileRoute("/_authenticated/review")({
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({ meta: [{ title: "Review — Cognitive KM" }, { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:title", content: "Review — Cognitive KM" }, { property: "og:description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(objectsQuery),
      context.queryClient.ensureQueryData(relationshipsQuery),
    ]),
  component: ReviewPage,
});

function ReviewPage() {
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const { data: relationships } = useSuspenseQuery(relationshipsQuery);
  const queryClient = useQueryClient();
  const discover = useServerFn(discoverKnowledge);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["objects"] }),
      queryClient.invalidateQueries({ queryKey: ["relationships"] }),
      queryClient.invalidateQueries({ queryKey: ["events"] }),
    ]);
  }

  const runDiscovery = useMutation({
    mutationFn: () => discover(),
    onSuccess: async (result) => {
      await refresh();
      if (result.ok) toast.success(result.summary);
      else toast.error(result.error);
    },
    onError: () => toast.error("Discovery did not finish. Please try again."),
  });

  const moveHypothesis = useMutation({
    mutationFn: (v: { object: ObjectSummary; next: string }) =>
      setEpistemicStatus(v.object, v.next, "From the review queue"),
    onSuccess: refresh,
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
  const candidates = relationships.filter(
    (r) =>
      r.status === "candidate" &&
      // Links from a generated hypothesis to the items it was built on are shown with the hypothesis.
      !(r.type === "derived_from" && byId.get(r.source_object_id)?.type === "hypothesis"),
  );

  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-medium">Review</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Proposals wait here until you decide. Nothing generated is treated as knowledge on its own.
          </p>
        </div>
        <AddKnowledge defaultType="hypothesis" triggerLabel="New hypothesis" />
      </div>

      <section className="mt-5 grid gap-3 rounded-md border border-border bg-accent/50 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <h2 className="text-xl font-medium">Look for connections and hypotheses</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Reads your {Math.min(objects.length, 60)} most recent items and proposes links between them
            and explanations that span them. This can take up to a minute.
          </p>
        </div>
        <Button onClick={() => runDiscovery.mutate()} disabled={runDiscovery.isPending || objects.length < 2}>
          {runDiscovery.isPending ? "Exploring…" : "Run discovery"}
        </Button>
      </section>

      <h2 className="mt-10 text-2xl font-medium">
        Proposed hypotheses <span className="font-mono text-base text-muted-foreground">{proposed.length}</span>
      </h2>
      {proposed.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No hypotheses are waiting for a decision.</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {proposed.map((h) => (
            <li key={h.id} className="rounded-md border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge status={h.epistemic_status} />
                <span className="text-xs text-muted-foreground">{ORIGIN_LABELS[h.origin] ?? h.origin}</span>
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
                  variant="outline"
                  disabled={moveHypothesis.isPending}
                  onClick={() => moveHypothesis.mutate({ object: h, next: "archived" })}
                >
                  Archive
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-2xl font-medium">
        Candidate connections <span className="font-mono text-base text-muted-foreground">{candidates.length}</span>
      </h2>
      {candidates.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No connections are waiting for a decision.</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {candidates.map((r) => {
            const from = byId.get(r.source_object_id);
            const to = byId.get(r.target_object_id);
            return (
              <li key={r.id} className="rounded-md border border-border bg-card p-4">
                <div className="grid gap-1 text-sm">
                  <Link
                    to="/knowledge/$id"
                    params={{ id: r.source_object_id }}
                    className="font-medium underline decoration-border underline-offset-4"
                  >
                    {from?.title ?? "An older item"}
                  </Link>
                  <div>
                    <Tag className="border-primary text-primary">{label(r.type)}</Tag>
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
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={assess.isPending}
                    onClick={() => assess.mutate({ rel: r, patch: { status: "rejected" } })}
                  >
                    Reject
                  </Button>
                </div>
                {r.type === "contradicts" && !r.contradiction_type ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Classify the contradiction before confirming it.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
