// Chooses the evidence an investigation reads and identifies a run by its inputs. Client-safe.
import { termsOf } from "./km-discovery";
import { expandKnowledgeNeighborhood, type GraphLink } from "./km-graph";

export interface InvestigationCandidate {
  id: string;
  title: string;
  content: string;
}

export const INVESTIGATION_MAX_ITEMS = 70;

/**
 * The items an investigation reads: everything within two steps of the hypothesis along recorded
 * links, then the items whose wording is closest to the hypothesis, so evidence nobody has linked
 * yet is still considered. The hypothesis itself is never its own evidence.
 */
export function evidenceNeighbourhood(
  hypothesis: { id: string; text: string },
  candidates: readonly InvestigationCandidate[],
  links: readonly GraphLink[],
  maxItems: number = INVESTIGATION_MAX_ITEMS,
): string[] {
  const allowed = new Set(candidates.map((c) => c.id));
  allowed.add(hypothesis.id);
  const linked = expandKnowledgeNeighborhood(links, {
    seedIds: [hypothesis.id],
    maxDepth: 2,
    maxNodes: Math.ceil(maxItems * 0.6) + 1,
    maxChars: Number.MAX_SAFE_INTEGER,
    includeCandidates: true,
    allowed,
  })
    .map((n) => n.id)
    .filter((id) => id !== hypothesis.id);

  const theme = termsOf(hypothesis.text);
  const frequency = new Map<string, number>();
  const terms = new Map(candidates.map((c) => [c.id, termsOf(`${c.title} ${c.content}`)]));
  for (const set of terms.values()) for (const t of set) frequency.set(t, (frequency.get(t) ?? 0) + 1);
  const closeness = (id: string) => {
    let shared = 0;
    for (const t of terms.get(id) ?? []) if (theme.has(t)) shared += Math.log(1 + candidates.length / (frequency.get(t) ?? 1));
    return shared;
  };
  const chosen = new Set(linked);
  const byWording = candidates
    .filter((c) => c.id !== hypothesis.id && !chosen.has(c.id))
    .map((c) => ({ id: c.id, score: closeness(c.id) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  for (const c of byWording) {
    if (chosen.size >= maxItems) break;
    chosen.add(c.id);
  }
  return [...chosen].slice(0, maxItems);
}

/** Identifies a run by what it read, so an unchanged request returns the saved report. */
export function investigationFingerprint(parts: {
  proposition: string;
  mechanism: string;
  assumptions: readonly string[];
  falsifiers: readonly string[];
  evidence: readonly { id: string; updated_at: string }[];
  includeRestricted: boolean;
  scope: string;
}): string {
  const text = JSON.stringify([
    parts.proposition,
    parts.mechanism,
    parts.assumptions,
    parts.falsifiers,
    [...parts.evidence].sort((a, b) => a.id.localeCompare(b.id)).map((e) => [e.id, e.updated_at]),
    parts.includeRestricted,
    parts.scope,
  ]);
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

/** How many connections one investigation may send to Review, and how many may wait there per hypothesis. */
export const SUGGESTIONS_PER_RUN = 5;
export const MAX_OPEN_SUGGESTIONS = 8;

export interface SuggestionCandidate {
  item_id: string;
  stance: string;
  relevance: string;
  falsifier_index: number | null;
  origin_key: string;
}

const SUGGESTED_STANCES = ["contradicts", "supports", "qualifies"] as const;

/**
 * Chooses which of an investigation's findings go to Review as suggested connections. Background
 * and weak findings, and links that already exist, are never sent. The rest are limited so Review
 * stays readable: opposing, supporting and qualifying evidence take turns, findings that bear on a
 * falsifier and direct evidence come first, and a new origin is preferred over a repeated one.
 * Everything held back stays in the saved report.
 */
export function chooseSuggestions<T extends SuggestionCandidate>(
  assessments: readonly T[],
  options: {
    alreadyLinked: (assessment: T) => boolean;
    /** Suggested connections for this hypothesis that are still waiting in Review. */
    openSuggestions: number;
    perRun?: number;
    maxOpen?: number;
  },
): { chosen: T[]; held: number } {
  const eligible = assessments.filter(
    (a) => (SUGGESTED_STANCES as readonly string[]).includes(a.stance) && a.relevance !== "weak" && !options.alreadyLinked(a),
  );
  const room = Math.max(
    0,
    Math.min(options.perRun ?? SUGGESTIONS_PER_RUN, (options.maxOpen ?? MAX_OPEN_SUGGESTIONS) - options.openSuggestions),
  );
  const rank = (a: T) => (a.falsifier_index === null ? 2 : 0) + (a.relevance === "direct" ? 0 : 1);
  const queues = SUGGESTED_STANCES.map((stance) =>
    eligible
      .map((a, order) => ({ a, order }))
      .filter((x) => x.a.stance === stance)
      .sort((x, y) => rank(x.a) - rank(y.a) || x.order - y.order)
      .map((x) => x.a),
  );
  const chosen: T[] = [];
  const origins = new Set<string>();
  while (chosen.length < room && queues.some((q) => q.length > 0)) {
    for (const queue of queues) {
      if (chosen.length >= room || queue.length === 0) continue;
      const fresh = queue.findIndex((a) => !origins.has(a.origin_key));
      const [next] = queue.splice(fresh >= 0 ? fresh : 0, 1);
      if (!next) continue;
      origins.add(next.origin_key);
      chosen.push(next);
    }
  }
  return { chosen, held: eligible.length - chosen.length };
}
