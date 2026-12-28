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

/** Rejected and archived hypotheses are set aside: kept for history, never offered as live or settled knowledge. */
export const SET_ASIDE_HYPOTHESIS_STATES: readonly string[] = ["rejected", "archived"];

export function isSetAside(type: string, epistemicStatus: string): boolean {
  return type === "hypothesis" && SET_ASIDE_HYPOTHESIS_STATES.includes(epistemicStatus);
}

/**
 * Memory categories are views over the one knowledge network, not separate stores.
 * Returns null for an item that is set aside and belongs to no memory view.
 */
export function memoryOf(type: string, epistemicStatus: string): Memory | null {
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
      if (isSetAside(type, epistemicStatus)) return null;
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

/** Initial engineering parameters for how far each kind of link carries context. Not evidence-quality scores. */
export const RELATIONSHIP_WEIGHTS: Record<RelationshipType, number> = {
  contradicts: 1.0,
  explains: 0.95,
  supports: 0.9,
  qualifies: 0.85,
  relates_to: 0.45,
  derived_from: 0.1,
};

/** A link counts as evidence only after a person has assessed or confirmed it. */
export const CONFIRMED_RELATIONSHIP_STATES: readonly string[] = ["assessed", "supported"];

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
  hypothesis_transitioned: "Status decided",
  policy_exception_recorded: "Evidence rule overridden",
  scope_defined: "Scope recorded",
  scope_revised: "Scope revised",
  investigation_started: "Investigation started",
  investigation_completed: "Investigation completed",
  investigation_failed: "Investigation failed",
  falsifier_assessed: "Falsifier assessed",
  hypothesis_details_changed: "Hypothesis details changed",
  not_tested: "Not tested",
  evidence_found: "Evidence found",
  not_triggered: "Not triggered",
  insufficient_evidence: "Insufficient evidence",
  continue_investigation: "Continue investigating",
  consider_supported: "Consider marking supported",
  consider_contested: "Consider marking contested",
  consider_rejected: "Consider rejecting",
  revise_hypothesis: "Revise the hypothesis",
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
    case "triggered":
    case "challenging":
    case "challenged":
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
    case "mixed":
    case "inconclusive":
    case "evidence_found":
      return "warning";
    case "supporting":
    case "not_triggered":
    case "completed":
      return "positive";
    case "running":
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

/** A hypothesis can be tested only when it says how it works and what would prove it wrong. */
export function hasTestableTerms(details: unknown): boolean {
  const d = readHypothesisDetails(details);
  return d.mechanism.trim().length > 0 && d.falsifiers.some((f) => f.trim().length > 0);
}

/**
 * A proposed explanation found in a source is recorded as a hypothesis only when it arrives with a
 * mechanism and something that would prove it wrong; otherwise it is kept as a claim someone made.
 */
export function extractedItemType(type: string, details: unknown): string {
  return type === "hypothesis" && !hasTestableTerms(details) ? "claim" : type;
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

export interface OriginSource {
  id: string;
  source_family: string | null;
  /** The identifier other documents use to name this source, such as its source register id. */
  reference_code?: string | null | undefined;
}

/** Documents in one source family share an origin and speak with one voice. */
export function originKey(source: OriginSource | null | undefined, itemId: string): string {
  if (!source) return `item:${itemId}`;
  const family = (source.source_family ?? "").trim().toLowerCase();
  return family ? `family:${family}` : `source:${source.id}`;
}

/** The sources an item says it repeats: one entry per name, lower-cased, as the item recorded them. */
export function citedReferences(cites: string): string[] {
  return [
    ...new Set(
      cites
        .toLowerCase()
        .split(/[;,\n]/)
        .map((part) => part.replace(/^[ .\t\r\n]+|[ .\t\r\n]+$/g, ""))
        .filter((part) => part.length > 0),
    ),
  ];
}

/** A short identifier such as "SRC-010" or "ADR-017", as opposed to a description in words. */
const REFERENCE_CODE = /^[a-z]{1,12}[- ]?[0-9]{1,6}[a-z]?$/;

export type ReferenceIndex = ReadonlyMap<string, readonly OriginSource[]>;

/** The person's sources by reference code, for resolving what an item says it repeats. */
export function referenceIndex(sources: Iterable<OriginSource>): ReferenceIndex {
  const index = new Map<string, OriginSource[]>();
  for (const source of sources) {
    const code = (source.reference_code ?? "").trim().toLowerCase();
    if (!code) continue;
    index.set(code, [...(index.get(code) ?? []), source]);
  }
  return index;
}

/**
 * The origins an item speaks for. An item that names the source it repeats takes that source's
 * origin instead of its own document's: a named source the person holds gives its family or itself,
 * and an identifier nobody holds is an origin of its own, shared by everything that repeats it.
 * A description in words that matches no source changes nothing. The database function
 * independent_origin_count applies the same rule.
 */
export function originKeys(
  source: OriginSource | null | undefined,
  itemId: string,
  details: unknown,
  index: ReferenceIndex,
): string[] {
  const keys = new Set<string>();
  for (const ref of citedReferences(readStatementDetails(details).cites)) {
    const named = index.get(ref);
    if (named) for (const s of named) keys.add(originKey(s, itemId));
    else if (REFERENCE_CODE.test(ref)) keys.add(`cited:${ref}`);
  }
  return keys.size > 0 ? [...keys].sort() : [originKey(source, itemId)];
}

/**
 * Counts independent origins among supporting items. Items from the same source family,
 * repeating the same named source, or joined by an "is derived from" link, are one origin
 * however many documents repeat them. An item repeating several sources joins them into one.
 */
export function countIndependentOrigins(
  supporters: readonly { id: string; origin: string | readonly string[] }[],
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
  const keysOf = (s: { origin: string | readonly string[] }): readonly string[] =>
    typeof s.origin === "string" ? [s.origin] : s.origin;
  const firstKey = new Map<string, string>();
  for (const s of supporters) {
    const [first, ...rest] = keysOf(s);
    if (first === undefined) continue;
    firstKey.set(s.id, first);
    if (!parent.has(first)) parent.set(first, first);
    for (const k of rest) {
      if (!parent.has(k)) parent.set(k, k);
      parent.set(find(k), find(first));
    }
  }
  for (const [a, b] of derivedLinks) {
    const oa = firstKey.get(a);
    const ob = firstKey.get(b);
    if (oa && ob) parent.set(find(oa), find(ob));
  }
  return new Set([...firstKey.values()].map((k) => find(k))).size;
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

/**
 * What is waiting for a decision in Review. Links from a generated hypothesis to the items it was
 * built on are shown with the hypothesis, so they are not counted on their own.
 */
/**
 * What belongs to one source: the items extracted from it, and the items linked to those
 * (discovered hypotheses and connected items), kept apart so they are never confused.
 */
export function itemsForSource(
  objects: { id: string; source_id: string | null }[],
  relationships: { source_object_id: string; target_object_id: string }[],
  sourceId: string,
): { extracted: Set<string>; connected: Set<string> } {
  const extracted = new Set(objects.filter((o) => o.source_id === sourceId).map((o) => o.id));
  const known = new Set(objects.map((o) => o.id));
  const connected = new Set<string>();
  for (const r of relationships) {
    const from = extracted.has(r.source_object_id);
    const to = extracted.has(r.target_object_id);
    if (from && !to && known.has(r.target_object_id)) connected.add(r.target_object_id);
    if (to && !from && known.has(r.source_object_id)) connected.add(r.source_object_id);
  }
  return { extracted, connected };
}

export function pendingReview(
  objects: { id: string; type: string; epistemic_status: string }[],
  relationships: { status: string; type: string; source_object_id: string }[],
): { hypotheses: number; connections: number; total: number } {
  const typeById = new Map(objects.map((o) => [o.id, o.type]));
  const hypotheses = objects.filter((o) => o.type === "hypothesis" && o.epistemic_status === "proposed").length;
  const connections = relationships.filter(
    (r) => r.status === "candidate" && !(r.type === "derived_from" && typeById.get(r.source_object_id) === "hypothesis"),
  ).length;
  return { hypotheses, connections, total: hypotheses + connections };
}
