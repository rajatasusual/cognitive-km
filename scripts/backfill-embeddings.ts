import { createClient } from "@supabase/supabase-js";

import type { Database } from "../src/integrations/supabase/types";
import { embedTexts, serializeEmbedding } from "../src/lib/km-embeddings.server";

const url = process.env["SUPABASE_URL"];
const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || !serviceRoleKey) {
  throw new Error(
    "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running the embedding backfill.",
  );
}

const supabase = createClient<Database>(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const batchSize = 32;
let total = 0;

for (;;) {
  const { data, error } = await supabase
    .from("knowledge_objects")
    .select("id,title,content")
    .is("embedding", null)
    .order("id")
    .limit(batchSize);
  if (error) throw error;
  if (!data?.length) break;

  const vectors = await embedTexts(data.map((row) => `${row.title}\n${row.content}`));
  const { data: updated, error: updateError } = await supabase.rpc("set_knowledge_embeddings", {
    _entries: data.map((row, index) => ({
      id: row.id,
      embedding: serializeEmbedding(vectors[index] ?? []),
    })),
  });
  if (updateError) throw updateError;
  if (updated !== data.length) {
    throw new Error(`Expected to backfill ${data.length} embeddings, but updated ${updated ?? 0}.`);
  }
  total += updated;
  console.info(`[embedding-backfill] ${total} knowledge objects embedded`);
}

console.info(`[embedding-backfill] complete: ${total} knowledge objects embedded`);
