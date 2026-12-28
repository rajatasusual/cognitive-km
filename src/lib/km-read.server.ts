// Server-side reads of a person's whole knowledge network, through their own session.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { isRestricted, originKeys, readStatementDetails, referenceIndex, withoutRestricted } from "./km";

export type Db = SupabaseClient<Database>;

/** Reads every row of a list in pages; a response can be shorter than asked, so advance by what arrived. */
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  max = 8000,
): Promise<T[]> {
  const out: T[] = [];
  while (out.length < max) {
    const { data, error } = await page(out.length, out.length + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    out.push(...data);
  }
  return out;
}

export async function loadNetwork(supabase: Db) {
  const [objects, sources, everyLink] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("knowledge_objects")
        .select("id,type,title,content,origin,epistemic_status,institutional_status,source_id,occurred_on,details,updated_at")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("sources")
        .select("id,title,document_date,source_family,scope,classification,reference_code")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("relationships")
        .select("source_object_id,target_object_id,type,status,contradiction_type")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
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
export type Network = Awaited<ReturnType<typeof loadNetwork>>;
export type NetworkObject = Network["objects"][number];

/** Restricted items stay out unless the person asks for them. */
export function visibleObjects(network: Network, includeRestricted: boolean) {
  return withoutRestricted(network.objects, network.restricted, includeRestricted);
}

/** One numbered line describing an item for a model: what it is, where it came from, and its caveats. */
export function describeItem(network: Network, o: NetworkObject, n: number, extra: readonly string[] = [], length = 500): string {
  const src = network.sourceOf.get(o.source_id ?? "");
  const d = readStatementDetails(o.details);
  const facts = [
    network.dateOf(o) ?? "undated",
    o.type,
    o.origin === "human" ? "written by the user" : o.origin,
    `evidence status: ${o.epistemic_status}`,
    `formal approval: ${o.institutional_status}`,
    d.standing && d.standing !== "unstated" ? `source describes it as: ${d.standing}` : "",
    d.said_by ? `said by: ${d.said_by}` : "",
    src ? `source: ${src.title}` : "",
    src?.source_family ? `source family: ${src.source_family}` : "",
    src?.scope ? `scope: ${src.scope}` : "",
    d.cites ? `repeats: ${d.cites}` : "",
    ...extra,
  ].filter((f) => f.length > 0);
  return `[${n}] (${facts.join("; ")}) ${o.title} — ${o.content.slice(0, length)}${d.caveats.length ? ` | caveats: ${d.caveats.join("; ")}` : ""}`;
}
