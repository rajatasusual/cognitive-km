// Server-side reads of a person's whole knowledge network, through their own session.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, TablesInsert } from "@/integrations/supabase/types";
import { buildNetwork } from "./km-network";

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
  return buildNetwork(objects, sources, everyLink);
}
