// Chooses which items discovery and answers read, from the whole network rather than the newest few.
// Client-safe and deterministic.
import { memoryOf } from "./km";
import { expandKnowledgeNeighborhood, type GraphLink } from "./km-graph";

export interface DiscoveryItem {
  id: string;
  type: string;
  epistemic_status: string;
  title: string;
  content: string;
  /** The day the item refers to, or null when undated. */
  date: string | null;
  /** Independent-origin key: source family, source, or the item itself. */
  origin: string;
}

export interface DiscoveryContext {
  workingMemoryIds: string[];
  thematicIds: string[];
  sourceBalancedIds: string[];
  temporalCoverageIds: string[];
  excludedIds: string[];
  totalCandidates: number;
  selectedCandidates: number;
  /** The final, deduplicated selection in ranked order. */
  selectedIds: string[];
}

export interface DiscoveryOptions {
  maxItems?: number;
  maxWorking?: number;
  /** Most items any one origin may contribute beyond the working set. */
  perOriginCap?: number;
  /** Items per time period guaranteed a place. */
  perPeriod?: number;
  /** Extra text to steer the selection, such as a question being asked. */
  focusText?: string;
  /** Items that must lead the selection, such as a hypothesis under investigation. */
  focusIds?: readonly string[];
}

const STOP = new Set(
  "about above after again against also among been before being below between both cannot could does doing down during each from further have having here into itself more most must once only other over same should some such than that their theirs them then there these they this those through under until very were what when where which while will with within without would your yours across because however including rather whether been than upon".split(
    " ",
  ),
);

/** Significant words of a text, lightly normalised so plural and singular meet. */
export function termsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 4 || STOP.has(raw)) continue;
    out.add(raw.length > 4 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw);
  }
  return out;
}

function periodOf(date: string | null): string | null {
  if (!date) return null;
  const month = Number(date.slice(5, 7));
  return `${date.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`;
}

export function buildDiscoveryContext(
  items: readonly DiscoveryItem[],
  links: readonly GraphLink[],
  options: DiscoveryOptions = {},
): DiscoveryContext {
  const maxItems = options.maxItems ?? 90;
  const maxWorking = options.maxWorking ?? 25;
  const perOriginCap = options.perOriginCap ?? 6;
  const perPeriod = options.perPeriod ?? 2;
  const byId = new Map(items.map((i) => [i.id, i]));

  const terms = new Map(items.map((i) => [i.id, termsOf(`${i.title} ${i.content}`)]));
  const frequency = new Map<string, number>();
  for (const set of terms.values()) for (const t of set) frequency.set(t, (frequency.get(t) ?? 0) + 1);
  const rarity = (t: string) => Math.log(1 + items.length / (frequency.get(t) ?? 1));

  // 1. Working memory: what is actively being investigated leads, with any explicit focus first.
  const focus = (options.focusIds ?? []).filter((id) => byId.has(id));
  const working = items.filter((i) => memoryOf(i.type, i.epistemic_status) === "working").map((i) => i.id);
  const workingMemoryIds = [...new Set([...focus, ...working])].slice(0, Math.max(maxWorking, focus.length));
  const workingSet = new Set(workingMemoryIds);

  // 2. Thematic closeness to that working set (shared uncommon words) and closeness along recorded links.
  const themes: Set<string>[] = workingMemoryIds.map((id) => terms.get(id) ?? new Set<string>());
  if (options.focusText) themes.push(termsOf(options.focusText));
  const linked = new Map(
    expandKnowledgeNeighborhood(links, {
      seedIds: workingMemoryIds,
      maxDepth: 2,
      maxNodes: items.length,
      maxChars: Number.MAX_SAFE_INTEGER,
      includeCandidates: true,
      allowed: new Set(byId.keys()),
    }).map((n) => [n.id, n.score]),
  );
  const score = new Map<string, number>();
  let top = 0;
  for (const item of items) {
    if (workingSet.has(item.id)) continue;
    const own = terms.get(item.id) ?? new Set<string>();
    let bestTheme = 0;
    for (const theme of themes) {
      let shared = 0;
      for (const t of own) if (theme.has(t)) shared += rarity(t);
      if (shared > bestTheme) bestTheme = shared;
    }
    score.set(item.id, bestTheme);
    if (bestTheme > top) top = bestTheme;
  }
  const rank = (id: string) => (top > 0 ? (score.get(id) ?? 0) / top : 0) + (linked.get(id) ?? 0);
  const ranked = items
    .filter((i) => !workingSet.has(i.id))
    .map((i) => i.id)
    .sort((a, b) => rank(b) - rank(a) || a.localeCompare(b));

  const selected = new Set<string>(workingMemoryIds);
  const perOrigin = new Map<string, number>();
  // Live work always leads, and counts towards what its origin may contribute.
  for (const id of workingMemoryIds) {
    const origin = byId.get(id)?.origin ?? id;
    perOrigin.set(origin, (perOrigin.get(origin) ?? 0) + 1);
  }
  const full = (id: string) => (perOrigin.get(byId.get(id)?.origin ?? id) ?? 0) >= perOriginCap;
  const take = (id: string): boolean => {
    if (selected.has(id) || selected.size >= maxItems) return false;
    const origin = byId.get(id)?.origin ?? id;
    perOrigin.set(origin, (perOrigin.get(origin) ?? 0) + 1);
    selected.add(id);
    return true;
  };

  // 3. Coverage across time: every period on record keeps a place, so old baselines are not crowded out.
  const temporalCoverageIds: string[] = [];
  const periods = new Map<string, string[]>();
  for (const id of ranked) {
    const period = periodOf(byId.get(id)?.date ?? null);
    if (!period) continue;
    const list = periods.get(period);
    if (list) list.push(id);
    else periods.set(period, [id]);
  }
  const reserve = Math.max(0, Math.floor((maxItems - selected.size) / 3));
  const ordered = [...periods.keys()].sort();
  for (let round = 0; round < perPeriod; round += 1) {
    for (const period of ordered) {
      if (temporalCoverageIds.length >= reserve) break;
      // The most relevant item of the period whose origin still has room.
      const id = (periods.get(period) ?? []).find((x) => !selected.has(x) && !full(x));
      if (id && take(id)) temporalCoverageIds.push(id);
    }
  }

  // 4. Fill by relevance, with a cap per origin so repeated material cannot dominate.
  const thematicIds: string[] = [];
  const sourceBalancedIds: string[] = [];
  const excludedIds: string[] = [];
  const relevant = ranked.filter((id) => rank(id) > 0);
  const rest = ranked.filter((id) => rank(id) <= 0);
  for (const id of relevant) {
    if (selected.has(id)) continue;
    if (full(id)) {
      excludedIds.push(id);
      continue;
    }
    if (take(id)) thematicIds.push(id);
  }
  // Anything left over goes to origins that have contributed least, when room remains.
  for (const id of rest) {
    if (selected.size >= maxItems) break;
    const origin = byId.get(id)?.origin ?? id;
    if ((perOrigin.get(origin) ?? 0) >= Math.min(perOriginCap, 2)) continue;
    if (take(id)) sourceBalancedIds.push(id);
  }

  return {
    workingMemoryIds,
    thematicIds,
    sourceBalancedIds,
    temporalCoverageIds,
    excludedIds,
    totalCandidates: items.length,
    selectedCandidates: selected.size,
    selectedIds: [...selected],
  };
}
