import { forwardRef, type ReactNode } from "react";

import { EmptyState } from "./EmptyState";
import { Panel, type PanelProps } from "./Panel";
import { Tag } from "./Tag";

export type TimelineEvent = {
  id: string;
  date: string;
  title: string;
  detail?: string;
  /** Date the change takes effect when it differs from the date it was recorded. */
  effectiveFrom?: string;
  /** Kind of change, e.g. "Created" or "Superseded". */
  type?: string;
};

export interface KnowledgeTimelineProps extends Omit<PanelProps, "children"> {
  /** Newest first. */
  events: TimelineEvent[];
  /** Replaces the default message when there are no events. */
  emptyState?: ReactNode;
}

/** The recorded history of a knowledge object. */
export const KnowledgeTimeline = forwardRef<HTMLElement, KnowledgeTimelineProps>(function KnowledgeTimeline(
  { events = [], title = "Knowledge history", emptyState, ...rest },
  ref,
) {
  return (
    <Panel ref={ref} title={title} {...rest}>
      {events.length === 0 ? (
        (emptyState ?? (
          <EmptyState title="No history yet">Edits, reviews and replacements are recorded here.</EmptyState>
        ))
      ) : (
        <ol className="ckm-timeline">
          {events.map((event) => (
            <li key={event.id}>
              <span className="ckm-timeline__date">{event.date}</span>
              <span className="ckm-timeline__mark" aria-hidden="true" />
              <div>
                <div className="ckm-timeline__title">
                  {event.title}
                  {event.type && <Tag>{event.type}</Tag>}
                </div>
                {event.detail && <div className="ckm-caption">{event.detail}</div>}
                {event.effectiveFrom && <div className="ckm-caption">Effective from {event.effectiveFrom}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
});
