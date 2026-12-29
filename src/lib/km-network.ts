// A person's knowledge network as plain data, and the facts about one item a model is told. Client-safe.
import { isRestricted, originKeys, readStatementDetails, referenceIndex, withoutRestricted, type OriginSource } from "./km";
import type { ItemFacts, LinkFacts } from "./km-exchange";

interface ObjectRow {
  id: string;
  type: string;
  title: string;
  content: string;
  origin: string;
  epistemic_status: string;
  institutional_status: string;
  source_id: string | null;
  occurred_on: string | null;
  details: unknown;
  updated_at: string;
}
interface SourceRow extends OriginSource {
  title: string;
  document_date: string | null;
  scope: string | null;
  classification: string | null;
}
interface LinkRow {
  source_object_id: string;
  target_object_id: string;
  type: string;
  status: string;
  contradiction_type: string | null;
}

export function buildNetwork<O extends ObjectRow, S extends SourceRow, L extends LinkRow>(objects: O[], sources: S[], everyLink: L[]) {
  // Rejected links are never followed, but are remembered so the same suggestion is not made twice.
  const relationships = everyLink.filter((r) => r.status !== "rejected");
  const linkKeys = new Set(everyLink.map((r) => `${r.source_object_id}|${r.target_object_id}|${r.type}`));
  const sourceOf = new Map(sources.map((s) => [s.id, s]));
  const dateOf = (o: { occurred_on: string | null; source_id: string | null }) =>
    o.occurred_on ?? sourceOf.get(o.source_id ?? "")?.document_date ?? null;
  const references = referenceIndex(sources);
  // An item that names the source it repeats is grouped with that source, not with the document it sits in.
  const originOf = (o: { id: string; source_id: string | null; details: unknown }) =>
    originKeys(sourceOf.get(o.source_id ?? ""), o.id, o.details, references)[0] ?? `item:${o.id}`;
  const restricted = (o: { source_id: string | null; details: unknown }) =>
    isRestricted(sourceOf.get(o.source_id ?? "")?.classification, o.details);
  return { objects, sources, relationships, linkKeys, sourceOf, dateOf, originOf, restricted };
}
export type Network = ReturnType<typeof buildNetwork<ObjectRow, SourceRow, LinkRow>>;
export type NetworkObject = Network["objects"][number];

/** Restricted items stay out unless the person asks for them. */
export function visibleObjects<N extends Network>(network: N, includeRestricted: boolean): { kept: N["objects"]; excluded: number } {
  return withoutRestricted(network.objects, network.restricted, includeRestricted);
}

/** What a model is told about one item. `n` is its number within one request. */
export function itemFacts(network: Network, o: NetworkObject, n: number, notes: readonly string[] = [], length = 500): ItemFacts {
  const src = network.sourceOf.get(o.source_id ?? "");
  const d = readStatementDetails(o.details);
  return {
    n,
    date: network.dateOf(o),
    type: o.type,
    origin: o.origin,
    evidence_status: o.epistemic_status,
    formal_approval: o.institutional_status,
    standing: d.standing && d.standing !== "unstated" ? d.standing : "",
    said_by: d.said_by,
    repeats: d.cites,
    title: o.title,
    content: o.content.slice(0, length),
    caveats: d.caveats,
    notes: notes.filter((x) => x.length > 0),
    source: src
      ? { id: src.id, title: src.title, family: src.source_family ?? "", scope: src.scope ?? "", code: src.reference_code ?? "" }
      : null,
  };
}

/** Recorded connections between the numbered items of one request, with direction kept. */
export function linkFacts(links: readonly LinkRow[], numberOf: (id: string) => number | undefined): LinkFacts[] {
  const out: LinkFacts[] = [];
  for (const link of links) {
    const from = numberOf(link.source_object_id);
    const to = numberOf(link.target_object_id);
    if (from && to) out.push({ from, to, type: link.type, status: link.status, contradiction: link.contradiction_type ?? "" });
  }
  return out;
}
