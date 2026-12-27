import type { TagVariant } from "../components/Tag";
import type { KnowledgeStatus } from "./types";

export const statusLabels: Record<KnowledgeStatus, string> = {
  verified: "Verified",
  inferred: "AI inferred",
  proposed: "Proposed",
  disputed: "Disputed",
  superseded: "Superseded",
  unknown: "Unknown",
};

/** Red is reserved for critical risk, so superseded knowledge stays neutral. */
export const statusVariants: Record<KnowledgeStatus, TagVariant> = {
  verified: "verified",
  inferred: "inferred",
  proposed: "review",
  disputed: "disputed",
  superseded: "neutral",
  unknown: "outline",
};
