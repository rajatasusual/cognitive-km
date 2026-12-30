# PostgreSQL Phase 1 scaling

The Phase 1 migrations keep PostgreSQL as the system of record and add database-side retrieval, vector storage preparation, and time partitioning for immutable history.

## Semantic retrieval

The migrations enable pgvector in the `extensions` schema, constrain `knowledge_objects.embedding` to 1,536 dimensions, add a cosine HNSW index, and expose user-scoped semantic search and embedding-write functions. Embeddings use OpenRouter's `openai/text-embedding-3-small` model at its default 1,536 dimensions. The API response is checked for the exact dimension before any vector is written; each embedded title/content input is limited to 8,000 characters.

Newly extracted and manually added items are embedded through the server. To resume or initially backfill existing records, configure `OPEN_ROUTER_API`, `OPEN_ROUTER_URL` (defaults to the OpenRouter API URL), `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`, then run `bun run embeddings:backfill`. It processes rows with no embedding in batches, so it can be rerun after interruption. If the embedding endpoint or model is unavailable, retrieval continues through bounded full-text and graph search and the UI warns that relevance may be reduced.

Semantic search supplements, rather than replaces, the existing full-text and two-hop graph candidates. Discovery uses active hypotheses as vector-search focus; question answering and hypothesis investigation embed their query text. Every database search is user-scoped. The HNSW index supports up to 2,000 vector dimensions, so the selected model's default dimension fits.

## Immutable history partitions

`knowledge_events` and `audit_logs` are range-partitioned monthly by `created_at` (UTC). Existing rows are copied into monthly partitions, and each table has a default partition. The migration also creates the current and following month partitions; inserts for months without a pre-created partition continue through the default partition.

Pre-create future monthly partitions before their month begins if you want to avoid accumulating rows in the default partition. Keep all existing history: these tables are append-only and this migration adds no retention policy. The partitioned tables use `(id, created_at)` primary keys, as PostgreSQL requires the partition key to be part of a partitioned unique key; application-visible `id` values remain UUIDs, but the database no longer enforces global uniqueness on `id` alone.

The conversion copies both history tables inside the migration and temporarily renames the originals. Schedule it as a database migration with sufficient disk space and a maintenance window appropriate to the existing table sizes.
