// Weighted, direction-aware walk over recorded connections. Client-safe and deterministic.
import { RELATIONSHIP_WEIGHTS, type RelationshipType } from "./km";

export interface GraphLink {
  source_object_id: string;
  target_object_id: string;
  type: string;
  status: string;
}

export interface NeighborhoodOptions {
  seedIds: readonly string[];
  maxDepth: number;
  maxNodes: number;
  /** Total size budget for the selected items, in characters. */
  maxChars: number;
  /** Candidate links are suggestions nobody has assessed; they are followed at half strength when included. */
  includeCandidates: boolean;
  /** Items that may be selected at all (for example, everything that is not restricted). */
  allowed?: ReadonlySet<string>;
  sizeOf?: (id: string) => number;
}

export interface NeighborhoodNode {
  id: string;
  depth: number;
  score: number;
  /** The link that brought this item in, with its direction kept. Null for a seed. */
  via: { from: string; type: string; direction: "outgoing" | "incoming"; candidate: boolean } | null;
}

/** How much a link's review state reduces its pull. A candidate is not an established connection. */
export function linkStrength(type: string, status: string): number {
  const weight = RELATIONSHIP_WEIGHTS[type as RelationshipType] ?? 0;
  if (status === "rejected") return 0;
  if (status === "candidate") return weight * 0.5;
  if (status === "contested" || status === "superseded") return weight * 0.75;
  return weight;
}

export function expandKnowledgeNeighborhood(
  links: readonly GraphLink[],
  options: NeighborhoodOptions,
): NeighborhoodNode[] {
  const permitted = (id: string) => !options.allowed || options.allowed.has(id);
  const best = new Map<string, NeighborhoodNode>();
  for (const id of new Set(options.seedIds)) {
    if (permitted(id)) best.set(id, { id, depth: 0, score: 1, via: null });
  }

  const touching = new Map<string, GraphLink[]>();
  for (const link of links) {
    if (link.status === "rejected") continue;
    if (link.status === "candidate" && !options.includeCandidates) continue;
    for (const end of [link.source_object_id, link.target_object_id]) {
      const list = touching.get(end);
      if (list) list.push(link);
      else touching.set(end, [link]);
    }
  }

  let frontier = [...best.values()];
  for (let depth = 1; depth <= options.maxDepth && frontier.length > 0; depth += 1) {
    const reached = new Map<string, NeighborhoodNode>();
    for (const node of frontier) {
      for (const link of touching.get(node.id) ?? []) {
        const outgoing = link.source_object_id === node.id;
        const other = outgoing ? link.target_object_id : link.source_object_id;
        if (other === node.id || !permitted(other)) continue;
        const score = node.score * linkStrength(link.type, link.status);
        if (score <= 0) continue;
        const known = best.get(other) ?? reached.get(other);
        if (known && known.score >= score) continue;
        if (best.has(other)) continue;
        reached.set(other, {
          id: other,
          depth,
          score,
          via: {
            from: node.id,
            type: link.type,
            direction: outgoing ? "outgoing" : "incoming",
            candidate: link.status === "candidate",
          },
        });
      }
    }
    for (const [id, node] of reached) best.set(id, node);
    frontier = [...reached.values()];
  }

  const ranked = [...best.values()].sort(
    (a, b) => b.score - a.score || a.depth - b.depth || a.id.localeCompare(b.id),
  );
  const selected: NeighborhoodNode[] = [];
  let used = 0;
  for (const node of ranked) {
    if (selected.length >= options.maxNodes) break;
    const size = options.sizeOf ? options.sizeOf(node.id) : 0;
    if (node.depth > 0 && used + size > options.maxChars) continue;
    used += size;
    selected.push(node);
  }
  return selected;
}

/** One line describing a recorded connection for a model, keeping direction, type and review state. */
export function describeLink(link: GraphLink & { contradiction_type?: string | null }, numberOf: (id: string) => number | undefined): string | null {
  const from = numberOf(link.source_object_id);
  const to = numberOf(link.target_object_id);
  if (!from || !to) return null;
  const state = link.status === "candidate" ? "candidate suggestion, not assessed by anyone" : link.status;
  return `[${from}] ${link.type} [${to}] (${state}${link.contradiction_type ? `, ${link.contradiction_type}` : ""})`;
}
