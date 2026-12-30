// Server-side reads of a person's whole knowledge network, through their own session.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Tables, TablesInsert } from "@/integrations/supabase/types";
import { buildNetwork } from "./km-network";

export type Db = SupabaseClient<Database>;

export const NO_SERVER_KEY_MESSAGE =
  "Investigations are not available: SUPABASE_SERVICE_ROLE_KEY is not set on this server.";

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
    const room = max - out.length;
    out.push(...data.slice(0, room));
    if (data.length > room) break;
  }
  if (out.length === max) {
    const { data, error } = await page(max, max + 999);
    if (error) throw error;
    if (data && data.length > 0) {
      throw new Error(`Knowledge network exceeded the safe server limit of ${max} rows. Use a targeted read.`);
    }
  }
  return out;
}

const OBJECT_SELECT =
  "id,type,title,content,origin,epistemic_status,institutional_status,source_id,occurred_on,details,updated_at";
const SOURCE_SELECT =
  "id,title,document_date,source_family,scope,classification,reference_code";
const LINK_SELECT =
  "source_object_id,target_object_id,type,status,contradiction_type";

interface RetrievedObject {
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

async function networkAroundObjects(supabase: Db, objects: RetrievedObject[]) {
  const sourceIds = [...new Set(objects.map((o) => o.source_id).filter((id): id is string => !!id))];
  const objectIds = objects.map((o) => o.id);
  const [sources, everyLink] = await Promise.all([
    sourceIds.length
      ? supabase.from("sources").select(SOURCE_SELECT).in("id", sourceIds)
      : Promise.resolve({ data: [] as Tables<"sources">[], error: null }),
    objectIds.length
      ? supabase
          .from("relationships")
          .select(LINK_SELECT)
          .or(`source_object_id.in.(${objectIds.join(",")}),target_object_id.in.(${objectIds.join(",")})`)
          .limit(4000)
      : Promise.resolve({ data: [] as Tables<"relationships">[], error: null }),
  ]);
  if (sources.error) throw sources.error;
  if (everyLink.error) throw everyLink.error;
  return buildNetwork(objects, sources.data ?? [], everyLink.data ?? []);
}

/** A bounded candidate pool for discovery and shortlisting; it never reads the whole network. */
export async function loadCandidateNetwork(
  supabase: Db,
  options: { limit?: number; query?: string } = {},
) {
  const limit = Math.min(Math.max(options.limit ?? 400, 1), 400);
  let candidateIds: string[] = [];
  if (options.query?.trim()) {
    const { data, error } = await supabase.rpc("search_knowledge_candidates", {
      _query: options.query.trim(),
      _limit: limit,
    });
    if (error) throw error;
    candidateIds = (data ?? []).map((row: { id: string }) => row.id);
  }

  const fetchIds = [...candidateIds];
  if (fetchIds.length < limit) {
    const { data: recent, error: recentError } = await supabase
      .from("knowledge_objects")
      .select(OBJECT_SELECT)
      .order("updated_at", { ascending: false })
      .order("id")
      .limit(limit);
    if (recentError) throw recentError;
    const seen = new Set(fetchIds);
    for (const object of recent ?? []) {
      if (seen.has(object.id)) continue;
      fetchIds.push(object.id);
      seen.add(object.id);
      if (fetchIds.length >= limit) break;
    }
  }

  const { data: objects, error } = fetchIds.length
    ? await supabase
        .from("knowledge_objects")
        .select(OBJECT_SELECT)
        .in("id", fetchIds)
        .order("updated_at", { ascending: false })
        .order("id")
    : await supabase
        .from("knowledge_objects")
        .select(OBJECT_SELECT)
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(limit);
  if (error) throw error;
  return networkAroundObjects(supabase, objects ?? []);
}

/** A bounded two-hop graph pool for one hypothesis, with SQL-ranked text fallback in the application. */
export async function loadHypothesisNetwork(
  supabase: Db,
  hypothesisId: string,
  textFallback: string,
  limit = 70,
) {
  const bounded = Math.min(Math.max(limit, 1), 70);
  const { data: graphRows, error: graphError } = await supabase.rpc("knowledge_neighborhood", {
    _seed: hypothesisId,
    _max_depth: 2,
    _limit: bounded,
  });
  if (graphError) throw graphError;
  let ids = (graphRows ?? []).map((row: { id: string }) => row.id);
  if (ids.length < bounded && textFallback.trim()) {
    const { data: textRows, error: textError } = await supabase.rpc("search_knowledge_candidates", {
      _query: textFallback,
      _limit: bounded,
    });
    if (textError) throw textError;
    const seen = new Set(ids);
    for (const row of textRows ?? []) {
      if (!seen.has(row.id)) ids.push(row.id);
      if (ids.length >= bounded) break;
    }
  }
  ids = ids.filter((id) => id !== hypothesisId).slice(0, bounded);
  const { data: objects, error } = await supabase
    .from("knowledge_objects")
    .select(OBJECT_SELECT)
    .in("id", [hypothesisId, ...ids]);
  if (error) throw error;
  return networkAroundObjects(supabase, objects ?? []);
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
  return buildNetwork(objects, sources, everyLink);
}
