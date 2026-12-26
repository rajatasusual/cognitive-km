import { Link } from "@tanstack/react-router";

import { formatWhen, StatusBadge } from "@/components/status-badge";
import { label } from "@/lib/km";
import type { KnowledgeEvent } from "@/lib/km-data";

export function EventList({ events, showObject = false }: { events: KnowledgeEvent[]; showObject?: boolean }) {
  return (
    <ol className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
      {events.map((e) => (
        <li key={e.id} className="px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium">{label(e.event_type)}</span>
            {e.previous_state ? (
              <>
                <StatusBadge status={e.previous_state} />
                <span aria-hidden="true" className="text-muted-foreground">→</span>
              </>
            ) : null}
            {e.resulting_state ? <StatusBadge status={e.resulting_state} /> : null}
          </div>
          {showObject && e.object_title ? (
            e.object_id ? (
              <Link
                to="/knowledge/$id"
                params={{ id: e.object_id }}
                className="mt-1 block truncate text-foreground underline decoration-border underline-offset-4"
              >
                {e.object_title}
              </Link>
            ) : (
              <p className="mt-1 truncate">{e.object_title}</p>
            )
          ) : null}
          <p className="mt-1 text-xs text-muted-foreground">
            {formatWhen(e.created_at)} · {e.actor === "model" ? `Model (${e.model ?? "unknown"})` : "You"}
            {e.note ? ` · ${/^[a-z_]+$/.test(e.note) ? label(e.note) : e.note}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}
