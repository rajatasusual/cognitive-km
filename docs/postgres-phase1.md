# PostgreSQL Phase 1 scaling

The Phase 1 migrations keep PostgreSQL as the system of record and add database-side retrieval, vector storage preparation, and time partitioning for immutable history.

## Semantic vector preparation

The vector migration enables pgvector in the `extensions` schema and adds a nullable, unconstrained `embedding` column to `knowledge_objects`. Existing records remain unembedded. No embedding provider, model, dimension policy, HNSW index, backfill, or semantic-search endpoint is configured yet. HNSW requires a fixed vector dimension; after selecting one provider/model and consistent dimension (at most 2,000 dimensions for `vector`), add the corresponding cosine HNSW index.

If a previous run stopped while creating an HNSW index on the unconstrained column, the extension and column setup may already exist; both statements are safe to retry.

## Immutable history partitions

`knowledge_events` and `audit_logs` are range-partitioned monthly by `created_at` (UTC). Existing rows are copied into monthly partitions, and each table has a default partition. The migration also creates the current and following month partitions; inserts for months without a pre-created partition continue through the default partition.

Pre-create future monthly partitions before their month begins if you want to avoid accumulating rows in the default partition. Keep all existing history: these tables are append-only and this migration adds no retention policy. The partitioned tables use `(id, created_at)` primary keys, as PostgreSQL requires the partition key to be part of a partitioned unique key; application-visible `id` values remain UUIDs, but the database no longer enforces global uniqueness on `id` alone.

The conversion copies both history tables inside the migration and temporarily renames the originals. Schedule it as a database migration with sufficient disk space and a maintenance window appropriate to the existing table sizes.
