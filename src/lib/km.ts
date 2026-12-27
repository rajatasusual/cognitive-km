// Shared vocabulary and rules of the knowledge model. Client-safe: no server imports.

export const OBJECT_TYPES = [
  "observation",
  "claim",
  "hypothesis",
  "question",
  "episode",
  "decision",
  "lesson",
  "commitment",
] as const;
export type ObjectType = (typeof OBJECT_TYPES)[number];

export const TYPE_LABELS: Record<ObjectType, string> = {
  observation: "Observation",
  claim: "Claim",
  hypothesis: "Hypothesis",
  question: "Open question",
  episode: "Episode",
  decision: "Decision",
  lesson: "Lesson",
  commitment: "Commitment",
};

export const TYPE_HINTS: Record<ObjectType, string> = {
  observation: "Something you noticed or measured",
  claim: "A statement someone made — not yet verified",
  hypothesis: "A proposition to investigate",
  question: "Something unresolved you are working on",
  episode: "A meeting, conversation or event",
  decision: "A choice that was made, and why",
  lesson: "A reusable method or lesson learned",
  commitment: "Something to follow up or revisit later",
};

export const MEMORIES = ["episodic", "semantic", "working", "procedural", "prospective"] as const;
export type Memory = (typeof MEMORIES)[number];

export const MEMORY_LABELS: Record<Memory, string> = {
  episodic: "Episodic",
  semantic: "Semantic",
  working: "Working",
  procedural: "Procedural",
  prospective: "Prospective",
};

export const MEMORY_HINTS: Record<Memory, string> = {
  episodic: "Events, conversations and decisions",
  semantic: "Facts, claims and settled understanding",
  working: "Active questions and live hypotheses",
  procedural: "Methods and lessons",
  prospective: "Commitments and future follow-ups",
};

export const HYPOTHESIS_STATES = [
  "proposed",
  "under_investigation",
  "supported",
  "contested",
  "unresolved",
  "rejected",
  "accepted_within_scope",
  "superseded",
  "reopened",
  "archived",
] as const;
export type HypothesisState = (typeof HYPOTHESIS_STATES)[number];

/** Hypothesis lifecycle, section 8.1 of the architecture specification. */
export const HYPOTHESIS_TRANSITIONS: Record<HypothesisState, readonly HypothesisState[]> = {
  proposed: ["under_investigation", "archived"],
  under_investigation: ["supported", "contested", "unresolved", "rejected"],
  supported: ["accepted_within_scope", "contested"],
  accepted_within_scope: ["superseded", "contested"],
  contested: ["under_investigation"],
  unresolved: ["under_investigation", "superseded"],
  rejected: ["reopened"],
  reopened: ["under_investigation"],
  superseded: [],
  archived: [],
};

export function isHypothesisState(value: string): value is HypothesisState {
  return (HYPOTHESIS_STATES as readonly string[]).includes(value);
}

export function nextHypothesisStates(current: string): readonly HypothesisState[] {
  return isHypothesisState(current) ? HYPOTHESIS_TRANSITIONS[current] : [];
}

export function canTransitionHypothesis(from: string, to: string): boolean {
  return (nextHypothesisStates(from) as readonly string[]).includes(to);
}

const ACTIVE_HYPOTHESIS_STATES: readonly string[] = [
  "proposed",
  "under_investigation",
  "contested",
  "unresolved",
  "reopened",
];

/** Memory categories are views over the one knowledge network, not separate stores. */
export function memoryOf(type: string, epistemicStatus: string): Memory {
  switch (type) {
    case "episode":
    case "decision":
      return "episodic";
    case "lesson":
      return "procedural";
    case "commitment":
      return "prospective";
    case "question":
      return "working";
    case "hypothesis":
      return ACTIVE_HYPOTHESIS_STATES.includes(epistemicStatus) ? "working" : "semantic";
    default:
      return "semantic";
  }
}

export const GENERAL_STATES = ["unverified", "supported", "contested", "superseded"] as const;

export const INSTITUTIONAL_STATES = ["not_reviewed", "approved", "declined"] as const;

export const RELATIONSHIP_TYPES = [
  "supports",
  "contradicts",
  "qualifies",
  "explains",
  "derived_from",
  "relates_to",
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

export const RELATIONSHIP_STATES = [
  "candidate",
  "assessed",
  "supported",
  "contested",
  "rejected",
  "superseded",
] as const;

export const CONTRADICTION_TYPES = [
  "factual",
  "temporal",
  "contextual",
  "definitional",
  "evidential",
  "interpretative",
  "measurement",
] as const;

export const CONTRADICTION_HINTS: Record<(typeof CONTRADICTION_TYPES)[number], string> = {
  factual: "Incompatible under the same conditions",
  temporal: "Each valid at a different time",
  contextual: "Each valid in different circumstances",
  definitional: "Different meanings of the same term",
  evidential: "Sources report conflicting observations",
  interpretative: "Different explanations of the same evidence",
  measurement: "Different methods or metrics",
};

const LABELS: Record<string, string> = {
  under_investigation: "Under investigation",
  accepted_within_scope: "Accepted within scope",
  not_reviewed: "Not reviewed",
  derived_from: "is derived from",
  relates_to: "relates to",
  supports: "supports",
  contradicts: "contradicts",
  qualifies: "qualifies",
  explains: "explains",
};

export function label(value: string): string {
  const known = LABELS[value];
  if (known) return known;
  const spaced = value.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export const ORIGIN_LABELS: Record<string, string> = {
  human: "Written by you",
  extracted: "Extracted from a source",
  generated: "Generated — not evidence",
};

export type Tone = "neutral" | "positive" | "warning" | "negative" | "info";

export function toneOf(status: string): Tone {
  switch (status) {
    case "supported":
    case "accepted_within_scope":
    case "approved":
    case "active":
    case "success":
    case "accepted":
      return "positive";
    case "suspended":
    case "on_hold":
    case "pending":
      return "warning";
    case "denied":
    case "failed":
    case "deactivated":
      return "negative";
    case "draft":
    case "planned":
      return "info";
    case "contested":
    case "unresolved":
    case "candidate":
    case "proposed":
      return "warning";
    case "rejected":
    case "declined":
      return "negative";
    case "under_investigation":
    case "reopened":
    case "assessed":
      return "info";
    default:
      return "neutral";
  }
}

export interface HypothesisDetails {
  mechanism: string;
  assumptions: string[];
  falsifiers: string[];
}

export function readHypothesisDetails(details: unknown): HypothesisDetails {
  const d = details && typeof details === "object" ? (details as Record<string, unknown>) : {};
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    mechanism: typeof d["mechanism"] === "string" ? d["mechanism"] : "",
    assumptions: list(d["assumptions"]),
    falsifiers: list(d["falsifiers"]),
  };
}

export function linesToList(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

/** Capture records a statement without deciding it is true. */
export function initialEpistemicState(type: string): string {
  return type === "hypothesis" ? "proposed" : "unverified";
}

export function canConfirmRelationship(type: string, contradictionType: string | null): boolean {
  return type !== "contradicts" || (CONTRADICTION_TYPES as readonly string[]).includes(contradictionType ?? "");
}

/** Never display a generated passage as a quotation unless it is present verbatim. */
export function verifiedExcerpt(source: string, excerpt: string): string | null {
  return excerpt.trim().length > 0 && source.includes(excerpt) ? excerpt : null;
}

/** How a source itself describes a statement. This is the source's wording, not a verdict. */
export const STANDINGS = [
  "exploratory",
  "proposed",
  "target",
  "forecast",
  "measured",
  "reported",
  "approved",
  "unresolved",
  "unstated",
] as const;

export interface StatementDetails {
  said_by: string;
  standing: string;
  caveats: string[];
  cites: string;
  restricted: boolean;
}

export function readStatementDetails(details: unknown): StatementDetails {
  const d = details && typeof details === "object" ? (details as Record<string, unknown>) : {};
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const caveats = d["caveats"];
  return {
    said_by: text(d["said_by"]),
    standing: text(d["standing"]),
    caveats: Array.isArray(caveats) ? caveats.filter((x): x is string => typeof x === "string") : [],
    cites: text(d["cites"]),
    restricted: d["restricted"] === true,
  };
}

/** Restricted material is labelled by its source, or flagged on the statement itself. */
export function isRestricted(classification: string | null | undefined, details?: unknown): boolean {
  return /restricted|confidential/i.test(classification ?? "") || readStatementDetails(details).restricted;
}

/** Restricted items stay out of answers and discovery unless the person asks for them. */
export function withoutRestricted<T>(
  items: readonly T[],
  restricted: (item: T) => boolean,
  include: boolean,
): { kept: T[]; excluded: number } {
  if (include) return { kept: [...items], excluded: 0 };
  const kept = items.filter((i) => !restricted(i));
  return { kept, excluded: items.length - kept.length };
}

/** Documents in one source family share an origin and speak with one voice. */
export function originKey(
  source: { id: string; source_family: string | null } | null | undefined,
  itemId: string,
): string {
  if (!source) return `item:${itemId}`;
  const family = (source.source_family ?? "").trim().toLowerCase();
  return family ? `family:${family}` : `source:${source.id}`;
}

/**
 * Counts independent origins among supporting items. Items from the same source family,
 * or joined by an "is derived from" link, are one origin however many documents repeat them.
 */
export function countIndependentOrigins(
  supporters: readonly { id: string; origin: string }[],
  derivedLinks: readonly (readonly [string, string])[] = [],
): number {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  const originOf = new Map(supporters.map((s) => [s.id, s.origin]));
  for (const s of supporters) parent.set(s.origin, s.origin);
  for (const [a, b] of derivedLinks) {
    const oa = originOf.get(a);
    const ob = originOf.get(b);
    if (oa && ob) parent.set(find(oa), find(ob));
  }
  return new Set(supporters.map((s) => find(s.origin))).size;
}

/** Accepts only a real calendar date written as YYYY-MM-DD. */
export function validIsoDate(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

export function formatDay(iso: string | null | undefined): string {
  const v = validIsoDate(iso);
  if (!v) return "Undated";
  return new Date(`${v}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
