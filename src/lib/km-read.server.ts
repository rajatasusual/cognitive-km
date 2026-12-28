// Server-side reads of a person's whole knowledge network, through their own session.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, TablesInsert } from "@/integrations/supabase/types";
import { isRestricted, originKeys, readStatementDetails, referenceIndex, withoutRestricted } from "./km";

export type Db = SupabaseClient<Database>;

export const NO_SERVER_KEY_MESSAGE =
  "Investigations are not available when the app runs on a local machine. Use the Lovable preview or the published app.";

/**
 * The privileged client, for records only the server may write: investigation reports and history
 * entries attributed to the model. Every row written through it must carry the signed-in person's
 * `user_id`, and every update must be filtered by it. Null in a local copy, which has no private key.
 */
export function serverWriter(): Db | null {
  return process.env["SUPABASE_SERVICE_ROLE_KEY"] ? (supabaseAdmin as Db) : null;
}

/**
 * Records what the model did. The database lets only the server attribute an entry to the model;
 * without the private key the entry goes through the person's session and is recorded as theirs.
 */
export async function recordModelEvents(
  session: Db,
  userId: string,
  events: Omit<TablesInsert<"knowledge_events">, "user_id">[],
): Promise<void> {
  if (events.length === 0) return;
  const writer = serverWriter();
  const { error } = writer
    ? await writer.from("knowledge_events").insert(events.map((e) => ({ ...e, user_id: userId })))
    : await session.from("knowledge_events").insert(events);
  if (error) throw error;
}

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
