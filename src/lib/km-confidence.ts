// Independent-origin counts for the evidence on each side of a hypothesis. Client-safe and deterministic.
// The database function independent_origin_count applies the same selection for the governance gate.
import { CONFIRMED_RELATIONSHIP_STATES, countIndependentOrigins, originKeys, referenceIndex } from "./km";

export interface EvidenceLink {
  source_object_id: string;
  target_object_id: string;
  type: string;
  status: string;
}
export interface EvidenceItem {
  id: string;
  origin: string;
  source_id: string | null;
  /** Carries what the item says it repeats. */
  details?: unknown;
}
export interface EvidenceSource {
  id: string;
  source_family: string | null;
  reference_code?: string | null | undefined;
}
export type EvidenceSide = "support" | "oppose";

function otherEnd(link: EvidenceLink, hypothesisId: string): string {
  return link.source_object_id === hypothesisId ? link.target_object_id : link.source_object_id;
}

/**
 * Items joined to the hypothesis by a confirmed link on one side. Support is "supports" pointing at
 * the hypothesis, or "explains" in either direction; opposition is "contradicts" in either direction.
 * Candidate links never count, and generated items are never evidence.
 */
export function confirmedEvidence(
  hypothesisId: string,
  links: readonly EvidenceLink[],
  itemById: ReadonlyMap<string, EvidenceItem>,
  side: EvidenceSide,
): EvidenceItem[] {
  const ids = new Set<string>();
  for (const link of links) {
    if (link.source_object_id !== hypothesisId && link.target_object_id !== hypothesisId) continue;
    if (!CONFIRMED_RELATIONSHIP_STATES.includes(link.status)) continue;
    const onSide =
      side === "support"
        ? (link.type === "supports" && link.target_object_id === hypothesisId) || link.type === "explains"
        : link.type === "contradicts";
    if (onSide) ids.add(otherEnd(link, hypothesisId));
  }
  return [...ids]
    .map((id) => itemById.get(id))
    .filter((item): item is EvidenceItem => !!item && item.origin !== "generated");
}

/** Independent origins among a set of items: one source family, one repeated source, or a chain of repetition, is one voice. */
export function independentOrigins(
  items: readonly EvidenceItem[],
  sourceById: ReadonlyMap<string, EvidenceSource>,
  links: readonly EvidenceLink[],
): number {
  const index = referenceIndex(sourceById.values());
  return countIndependentOrigins(
    items.map((item) => ({
      id: item.id,
      origin: originKeys(sourceById.get(item.source_id ?? ""), item.id, item.details, index),
    })),
    links
      .filter((l) => l.type === "derived_from" && l.status !== "rejected")
      .map((l) => [l.source_object_id, l.target_object_id] as const),
  );
}

export interface SideSummary {
  item_ids: string[];
  independent_origins: number;
}

export function confirmedSide(
  hypothesisId: string,
  links: readonly EvidenceLink[],
  itemById: ReadonlyMap<string, EvidenceItem>,
  sourceById: ReadonlyMap<string, EvidenceSource>,
  side: EvidenceSide,
): SideSummary {
  const items = confirmedEvidence(hypothesisId, links, itemById, side);
  return { item_ids: items.map((i) => i.id), independent_origins: independentOrigins(items, sourceById, links) };
}
