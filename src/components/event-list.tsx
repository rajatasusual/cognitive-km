import { formatWhen } from "@/components/status-badge";
import { label } from "@/lib/km";
import type { KnowledgeEvent } from "@/lib/km-data";

// Changes of state are written by the database itself at the moment they happen.
const RECORDED_BY_DATABASE = new Set([
  "hypothesis_transitioned",
  "evidence_status_changed",
  "policy_exception_recorded",
  "scope_defined",
  "scope_revised",
  "approval_granted",
  "approval_declined",
  "approval_reset",
  "connection_assessed",
  "contradiction_classified",
]);

export type EventActor = "model" | "decision" | "you";

export const ACTOR_LABELS: Record<EventActor, string> = {
  you: "You",
  model: "AI model",
  decision: "Recorded decision",
};

export function actorOf(e: Pick<KnowledgeEvent, "actor" | "event_type">): EventActor {
  if (e.actor === "model") return "model";
  return RECORDED_BY_DATABASE.has(e.event_type) ? "decision" : "you";
}

/** History rows in the shape the shared timeline shows: who, what changed, and from which state to which. */
export function timelineEvents(events: KnowledgeEvent[], showObject = false) {
  return events.map((e) => {
    const actor = actorOf(e);
    const who =
      actor === "model"
        ? `AI model (${e.model ?? "unknown"})`
        : actor === "decision"
          ? "Your decision, recorded by the database"
          : "You";
    const states =
      e.previous_state && e.resulting_state
        ? `${label(e.previous_state)} → ${label(e.resulting_state)}`
        : e.resulting_state
          ? `Now ${label(e.resulting_state).toLowerCase()}`
          : null;
    const note = e.note ? (/^[a-z_]+$/.test(e.note) ? label(e.note) : e.note) : null;
    return {
      id: e.id,
      date: formatWhen(e.created_at),
      title: showObject && e.object_title ? `${label(e.event_type)}: ${e.object_title}` : label(e.event_type),
      detail: [who, states, note].filter(Boolean).join(" · "),
      type: ACTOR_LABELS[actor],
    };
  });
}
