# Hosted Supabase integration tests

The hosted integration suite checks the deployed database contracts across Capture, Review, Knowledge retrieval, Ask, and History. It is intentionally separate from `bun test`, which remains an offline Vitest suite.

## Safety requirements

- Use a **dedicated, disposable hosted Supabase test project**, never production.
- Apply the repository's migrations to that project before running tests. The test runner does not apply migrations, reset a schema, or truncate tables.
- Set the test-specific variables below in your shell or a secret manager. Do not put keys or database passwords in the repository or paste them into logs.
- The suite requires an explicit confirmation value and checks that the test URL/project reference match and that the URL is not the app's configured project.
- It creates two temporary confirmed auth users and fixture rows, then removes the users and deletable fixture rows. Immutable `knowledge_events` and `audit_logs` rows are intentionally left behind; use a disposable project that can be discarded after testing.

## Configuration and run

Set these variables from the dedicated project's API settings and database connection panel:

```sh
export SUPABASE_TEST_URL="https://<project-ref>.supabase.co"
export SUPABASE_TEST_PROJECT_REF="<project-ref>"
export SUPABASE_TEST_PUBLISHABLE_KEY="<publishable-or-anon-key>"
export SUPABASE_TEST_SERVICE_ROLE_KEY="<service-role-secret>"
export SUPABASE_TEST_DATABASE_URL="<postgres-connection-string>"
export SUPABASE_TEST_CONFIRM_ISOLATED_PROJECT="I_HAVE_VERIFIED_THIS_IS_A_DEDICATED_TEST_PROJECT"
bun run test:hosted
```

The database URL must identify the same project (the project reference must appear in its host or username) and allow a TLS connection. Keep the service-role key and database password private.

The suite seeds known 1,536-dimensional vectors directly and stores a fixed answer fixture. It does not call OpenRouter, AFM, or another LLM/embedding provider. Tests verify user isolation, full-text/semantic/graph retrieval, supported review transitions, inquiry citation persistence, append-only history/audit behavior, the HNSW index, and monthly range partitioning.

## Coverage map

| Cycle stage | Existing offline coverage                                                        | Hosted coverage                                                                |
| ----------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Capture     | Import/register rules, epistemic integrity, embedding response validation        | Source/item provenance, authenticated writes, cross-user denial                |
| Review      | Lifecycle/governance decisions, suggestion caps, waiting count                   | Relationship review, database lifecycle RPCs, resulting history                |
| Knowledge   | Graph/discovery selection and mocked bounded-retrieval behavior                  | Full-text, semantic, and two-hop retrieval with RLS isolation                  |
| Ask         | Citation resolution, restricted-item rules, scope applicability, exchange format | Inquiry persistence, citation references, restricted-count metadata, ownership |
| History     | Deterministic lifecycle rules; no hosted SQL assertions                          | RLS, append-only history/audit behavior, partition and HNSW metadata           |
