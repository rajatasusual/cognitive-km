import { ContextHeader, EmptyState, FilterPill, KnowledgeTimeline } from "@/design-system/design-system---cognitive-km-83294a";
import { LoadError, MissingPage } from "@/components/route-feedback";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { ACTOR_LABELS, actorOf, timelineEvents, type EventActor } from "@/components/event-list";
import { Button, buttonVariants } from "@/components/ui/button";
import { eventsQuery } from "@/lib/km-data";

const ACTORS: EventActor[] = ["you", "decision", "model"];
const PAGE = 6;

export const Route = createFileRoute("/_authenticated/history")({
  validateSearch: (s: Record<string, unknown>): { by?: string } => {
    const by = s["by"];
    return typeof by === "string" && by ? { by } : {};
  },
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({ meta: [{ title: "History — Cognitive KM" }, { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:title", content: "History — Cognitive KM" }, { property: "og:description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(eventsQuery),
  component: HistoryPage,
});

function HistoryPage() {
  const { data: events } = useSuspenseQuery(eventsQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [shown, setShown] = useState(PAGE);
  const by = ACTORS.find((a) => a === search.by) ?? null;
  const matching = by ? events.filter((e) => actorOf(e) === by) : events;
  const visible = matching.slice(0, shown);
  const pick = (next: EventActor | null) => {
    setShown(PAGE);
    void navigate({ to: ".", search: next ? { by: next } : {} });
  };

  return (
    <div className="km-flow">
      <ContextHeader breadcrumbs={["Private knowledge"]} title="History" description="Step 5 of the knowledge flow. Every material change, who or what made it, and the state before and after. Entries cannot be edited." />
      {events.length === 0 ? (
        <EmptyState title="No changes recorded yet" action={<Link to="/capture" className={buttonVariants()}>Capture a source</Link>}>
          Captures, extractions, decisions and approvals are listed here as they happen.
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap gap-(--ckm-space-2)" role="group" aria-label="Filter by who made the change">
            <FilterPill label={`All ${events.length}`} active={!by} onClick={() => pick(null)} />
            {ACTORS.map((a) => (
              <FilterPill
                key={a}
                label={`${ACTOR_LABELS[a]} ${events.filter((e) => actorOf(e) === a).length}`}
                active={by === a}
                onClick={() => pick(a)}
              />
            ))}
          </div>
          <KnowledgeTimeline
            title={`Showing ${visible.length} of ${matching.length} changes, newest first`}
            headingLevel={2}
            events={timelineEvents(visible, true)}
            emptyState={<EmptyState title="No changes of this kind">Choose another filter to see the rest of the history.</EmptyState>}
          />
          {matching.length > shown ? (
            <div>
              <Button variant="outline" onClick={() => setShown(shown + PAGE)}>
                Show {Math.min(PAGE, matching.length - shown)} earlier changes
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
