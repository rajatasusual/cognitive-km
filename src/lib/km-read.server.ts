// Server-side bounded reads of a person's knowledge network, through their own session.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Tables, TablesInsert } from "@/integrations/supabase/types";
import { embedTexts, EmbeddingUnavailableError, serializeEmbedding } from "./km-embeddings.server";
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

export async function embedKnowledgeObjects(supabase: Db, ids: readonly string[]): Promise<number> {
  const unique = [...new Set(ids)].slice(0, 100);
  if (unique.length === 0) return 0;
  const { data, error } = await supabase
    .from("knowledge_objects")
    .select("id,title,content")
    .in("id", unique)
    .is("embedding", null);
  if (error) throw error;
  if (!data?.length) return 0;

  const embeddings = await embedTexts(data.map((row) => `${row.title}\n${row.content}`));
  const { data: changed, error: saveError } = await supabase.rpc("set_knowledge_embeddings", {
    _entries: data.map((row, index) => ({
      id: row.id,
      embedding: serializeEmbedding(embeddings[index] ?? []),
    })),
  });
  if (saveError) throw saveError;
  return changed ?? 0;
}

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

async function loadNetworkForIds(supabase: Db, ids: string[]) {
  if (ids.length === 0) return buildNetwork([], [], []);
  const { data: objects, error: objectError } = await supabase.rpc("knowledge_objects_for_ids", {
    _ids: ids,
  });
  if (objectError) throw objectError;
  const objectRows: RetrievedObject[] = objects ?? [];
  const sourceIds = [...new Set(objectRows.map((o) => o.source_id).filter((id): id is string => !!id))];
  const [sources, everyLink] = await Promise.all([
    sourceIds.length
      ? supabase.rpc("knowledge_sources_for_ids", { _ids: sourceIds })
      : Promise.resolve({ data: [] as Tables<"sources">[], error: null }),
    supabase.rpc("knowledge_relationships_for_objects", { _ids: objectRows.map((o) => o.id) }),
  ]);
  if (sources.error) throw sources.error;
  if (everyLink.error) throw everyLink.error;
  return buildNetwork(objectRows, sources.data ?? [], everyLink.data ?? []);
}

/** A bounded candidate pool for discovery and shortlisting; it never reads the whole network. */
export async function loadCandidateNetwork(
  supabase: Db,
  options: { limit?: number; query?: string } = {},
) {
  const limit = Math.min(Math.max(options.limit ?? 400, 1), 400);
  const candidateIds: string[] = [];
  let embeddingUnavailable = false;
  if (options.query?.trim()) {
    try {
      const [queryEmbedding] = await embedTexts([options.query.trim()]);
      if (queryEmbedding) {
        const { data, error } = await supabase.rpc("search_knowledge_semantic", {
          _embedding: serializeEmbedding(queryEmbedding),
          _limit: Math.max(1, Math.floor(limit / 2)),
        });
        if (error) throw error;
        if (!data?.length) embeddingUnavailable = true;
        else candidateIds.push(...data.map((row) => row.id));
      }
    } catch (error) {
      if (!(error instanceof EmbeddingUnavailableError)) throw error;
      embeddingUnavailable = true;
    }
    const { data, error } = await supabase.rpc("search_knowledge_candidates", {
      _query: options.query.trim(),
      _limit: limit,
    });
    if (error) throw error;
    const seen = new Set(candidateIds);
    for (const row of data ?? []) {
      if (seen.has(row.id)) continue;
      if (candidateIds.length >= limit) break;
      candidateIds.push(row.id);
      seen.add(row.id);
    }
  }

  const fetchIds = [...candidateIds];
  if (fetchIds.length < limit) {
    const { data: recent, error: recentError } = await supabase
      .from("knowledge_objects")
      .select("id")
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

  return { ...(await loadNetworkForIds(supabase, fetchIds)), embeddingUnavailable };
}

/** A bounded graph pool for one hypothesis, supplemented by semantic and full-text candidates. */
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
  const ids = (graphRows ?? []).map((row: { id: string }) => row.id);
  let embeddingUnavailable = false;
  if (ids.length < bounded && textFallback.trim()) {
    try {
      const [queryEmbedding] = await embedTexts([textFallback.trim()]);
      if (queryEmbedding) {
        const semanticLimit = Math.floor(Math.max(0, bounded - ids.length) / 2);
        if (semanticLimit > 0) {
          const { data, error } = await supabase.rpc("search_knowledge_semantic", {
            _embedding: serializeEmbedding(queryEmbedding),
            _limit: semanticLimit,
          });
          if (error) throw error;
          if (!data?.length) embeddingUnavailable = true;
          const seen = new Set(ids);
          for (const row of data ?? []) {
            if (row.id !== hypothesisId && !seen.has(row.id)) ids.push(row.id);
            if (ids.length >= bounded) break;
          }
        }
      }
    } catch (error) {
      if (!(error instanceof EmbeddingUnavailableError)) throw error;
      embeddingUnavailable = true;
    }
  }
  if (ids.length < bounded && textFallback.trim()) {
    const { data: textRows, error: textError } = await supabase.rpc("search_knowledge_candidates", {
      _query: textFallback,
      _limit: bounded,
    });
    if (textError) throw textError;
    const seen = new Set(ids);
    for (const row of textRows ?? []) {
      if (row.id === hypothesisId) continue;
      if (!seen.has(row.id)) ids.push(row.id);
      if (ids.length >= bounded) break;
    }
  }
  const selectedIds = ids.filter((id) => id !== hypothesisId).slice(0, bounded);
  return {
    ...(await loadNetworkForIds(supabase, [hypothesisId, ...selectedIds])),
    embeddingUnavailable,
  };
}
