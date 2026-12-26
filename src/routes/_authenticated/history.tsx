import { LoadError, MissingPage } from "@/components/route-feedback";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { EventList } from "@/components/event-list";
import { eventsQuery } from "@/lib/km-data";

export const Route = createFileRoute("/_authenticated/history")({
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({ meta: [{ title: "History — Cognitive KM" }, { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:title", content: "History — Cognitive KM" }, { property: "og:description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(eventsQuery),
  component: HistoryPage,
});

function HistoryPage() {
  const { data: events } = useSuspenseQuery(eventsQuery);
  return (
    <div>
      <h1 className="text-3xl font-medium">History</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Every material change, who or what made it, and the state before and after. Entries cannot be edited.
      </p>
      {events.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">
          No changes recorded yet. <Link to="/capture" className="text-primary underline underline-offset-4">Capture a source</Link> to begin.
        </p>
      ) : (
        <div className="mt-5">
          <EventList events={events} showObject />
        </div>
      )}
    </div>
  );
}
