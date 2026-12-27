export type EntityKind =
  | "Programme"
  | "Project"
  | "Workstream"
  | "Decision"
  | "Deliverable"
  | "Risk"
  | "Issue"
  | "Person"
  | "Source"
  | "Capability"
  | "Organisation"
  | "Knowledge asset";

export type KnowledgeStatus = "verified" | "inferred" | "proposed" | "disputed" | "superseded" | "unknown";

export type RelationshipDirection = "incoming" | "outgoing";

export type Relationship = {
  id: string;
  /** The relationship verb, e.g. "informs" or "evidenced by". */
  label: string;
  /** Name of the entity at the other end. */
  target: string;
  kind: EntityKind | (string & {});
  status?: KnowledgeStatus;
  direction?: RelationshipDirection;
  /** Date the relationship takes effect, already formatted for display. */
  effectiveFrom?: string;
  /** Why the relationship was recorded or suggested. */
  rationale?: string;
  /** Name of the source that supports it. */
  evidence?: string;
};

export type HeadingLevel = 1 | 2 | 3 | 4;
