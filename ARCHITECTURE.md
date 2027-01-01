# Cognitive KM workflow technical workflow

## System model

The system keeps a person's knowledge in one network:

| Record | Purpose |
| --- | --- |
| `sources` | Captured source text and metadata such as date, family, scope, classification, and reference code. |
| `knowledge_objects` | Extracted or human-entered observations, claims, hypotheses, questions, decisions, and other items. |
| `relationships` | Directed, typed connections between knowledge items. Model-created connections begin as `candidate`. |
| `knowledge_events` | Append-only history of source, item, investigation, and decision activity. |
| `hypothesis_investigations` | Server-written, numbered investigation runs with `running`, `completed`, or `failed` status and a JSON report. |
| `hypothesis_investigation_evidence` | Item-level assessments saved with a completed investigation. |
| `knowledge_scope_definitions` | Versioned scope records for hypotheses accepted within a scope. |
| `inquiries` | Saved answers, citations, and optional proposals waiting to be sent to Review. |

All ordinary knowledge reads and writes use the signed-in Supabase browser client under row-level security. AI calls and server-only investigation writes use TanStack Start server functions. Each row is scoped to the signed-in user; server-role writes include an explicit `user_id` and updates also filter by that user.

Memory labels (`working`, `semantic`, and so on) are derived by `memoryOf()` from item type and status. They are not separate stores or persisted columns. Formal institutional approval is also distinct from epistemic status: an item can be supported by evidence and still not be approved.

## Capture

### Inputs and source creation

The Capture route is [`src/routes/_authenticated/capture.tsx`](https://github.com/rajatasusual/cognitive-km/blob/main/src/routes/_authenticated/capture.tsx). It supports pasted text and file import.

`km-import.ts` reads files in the browser, converts them to text, and sends text plus metadata to the normal source insert. It accepts ZIP, DOCX, PDF, XLSX, CSV, Markdown, text, and JSON. ZIP contents are expanded client-side. JSON and files whose names look like instructions, manifests, prompt lists, or source registers are references by default; they are saved but not extracted unless the user changes the staged choice. A CSV source register is recognized by `source_name` and `source_family` columns and can fill source metadata when its name matches a file. File-name dates are also used as a fallback.

Pasted text is capped by the UI at 20,000 characters. Imported file text is staged up to 200,000 characters per file. Extraction itself sends at most the first 20,000 characters of source text to the model. The file bytes are not sent to a server-side document parser; only the resulting text is stored and used.

### Extraction sequence

1. `createSource()` inserts the source through the signed-in browser client and writes a `source_registered` history event.
2. `extractFromSource` is a signed-in server function. It reads that user's source and calls the extraction request in `km-prompts.ts` through `runStructured()`.
3. The prompt asks for up to 16 distinct items, preserving what the source says, its exact excerpt, date, speaker, standing, caveats, references, and restricted flag. The item schema is checked with Zod after model output is decoded.
4. `verifiedExcerpt()` retains an excerpt only when the exact text occurs in the source. Dates are normalized as real `YYYY-MM-DD` dates; an item date falls back to the source date.
5. Extracted non-hypotheses are inserted as `origin = extracted`, `epistemic_status = unverified`. A testable extracted hypothesis starts `proposed`. If the source offers a hypothesis without both a mechanism and at least one non-empty falsifier, the shared rule converts it to a `claim` instead. Database validation enforces initial state and testability for generated or extracted hypotheses.
6. New items are embedded where configured, then `evidence_extracted` events are recorded. With a service-role key, those events are attributed to the model; without it, the session trigger records them as the signed-in user. An unavailable embedding is reported as a warning; the extracted items remain available to full-text/recent retrieval.

The source and its extracted items are separate records. Extraction does not verify claims or promote evidence status. Reference-only behavior is enforced by the Capture UI: `extractFromSource` checks the source ID and the user's access, but does not reject a source whose `is_reference` flag is true if called directly. The Capture page hands off to Review when there are proposed hypotheses or candidate links; otherwise it points the user to run discovery.

### Failure and persistence behavior

The model request completes before item insertion, so a failed model call does not create extracted items. After insertion, embedding, source-date update, and history writes are separate operations. A later database error can therefore produce an error response after some rows have already been saved. The UI refreshes its lists and supports retrying a source or extracting remaining sources; imported files are de-duplicated by stored `file_name` path when the staging list is rebuilt.

For a multi-file import, the UI inserts each source sequentially, then extracts in batches of three concurrent workers. If an insert fails part-way through, already-saved sources remain. The error path refreshes state so a reselected file can be skipped by path. Extraction has no idempotency key or per-source uniqueness check: an explicit re-extract, or a retry after rows were inserted but a later write failed, can create another set of extracted items.

## Review

The Review page is [`src/routes/_authenticated/review.tsx`](https://github.com/rajatasusual/cognitive-km/blob/main/src/routes/_authenticated/review.tsx). It presents four queues in this order:

1. **Investigated, awaiting decision:** the newest completed report for each live hypothesis in `under_investigation`, `reopened`, `contested`, or `unresolved`.
2. **Under investigation:** `under_investigation` or `reopened` hypotheses without a completed report, including currently running work.
3. **Proposed hypotheses:** hypotheses in `proposed`; the reviewer can start an investigation or archive one.
4. **Candidate connections:** relationships in `candidate`, except `derived_from` links from a hypothesis (those are presented with the hypothesis that generated them). The reviewer can confirm or dismiss a connection. A contradiction must first have a contradiction classification.

Discovery is available from the page and adds model-created hypotheses and candidate connections to queues 3 and 4. A candidate is not an established connection and does not count as evidence. Confirming a link changes its relationship status to `supported`; dismissal changes it to `rejected`. Database triggers record these status changes in history. Model proposals and a person's decision remain separate actions.

Review reads through `objectsQuery`, `relationshipsQuery`, and the recent investigation query in `km-data.ts`. The helper `pendingReview()` used by Capture counts proposed hypotheses plus candidate connections, omitting a hypothesis's own `derived_from` links. Review's main count also includes investigation reports awaiting a decision.

## Hypothesis lifecycle and decisions

The client-safe state vocabulary and transition map are in `km.ts`; `km-governance.ts` mirrors the validation rules for the dialog. The authoritative operation is the `transition_hypothesis` Postgres function called by `transitionHypothesisState` in `km-hypothesis.functions.ts`.

```mermaid
stateDiagram-v2
  proposed --> under_investigation
  proposed --> archived
  under_investigation --> supported
  under_investigation --> contested
  under_investigation --> unresolved
  under_investigation --> rejected
  supported --> accepted_within_scope
  supported --> contested
  accepted_within_scope --> superseded
  accepted_within_scope --> contested
  contested --> under_investigation
  unresolved --> under_investigation
  unresolved --> superseded
  rejected --> reopened
  reopened --> under_investigation
```

The transition RPC locks the user's hypothesis row, checks the caller's expected current state to reject stale decisions, and changes status plus history in one database transaction. Important gates:

- Starting investigation requires a mechanism and at least one falsifier.
- Marking `supported` requires confirmed support from at least two independent origins and no triggered falsifier in the latest completed investigation. A written exception of at least 10 characters can override the evidence gate and creates a separate `policy_exception_recorded` event. A missing investigation is a warning, not a hard block.
- Marking `contested` requires confirmed opposing evidence or opposing evidence in the latest completed report.
- Marking `accepted_within_scope` requires a valid scope object with a statement of at least 10 characters. Scope dimensions can describe geography, programme, workstream, organisation/team type, maturity, operating conditions, exclusions, assumptions, and time period.
- Decisions to contest, leave unresolved, reject, accept within scope, reopen, or supersede require a reason.

Independent support counts only confirmed (`assessed` or `supported`) links. For support, `supports` must point at the hypothesis; `explains` counts in either direction. Opposition uses `contradicts`. Generated items never count. Source families, named repeated references, and `derived_from` chains collapse to one origin. The TypeScript implementation in `km-confidence.ts` and the database function `independent_origin_count` are intended to match.

Settled hypotheses (`supported`, `accepted_within_scope`, `rejected`, `superseded`, `archived`) have their proposition, mechanism, assumptions, and falsifiers locked by the database trigger. Reopen or contest before editing those terms. Scope changes append a new version and retain the prior version. The evidence status and institutional approval remain separate.

Other knowledge items use `set_evidence_status`, which checks the expected old state and records the new state and history atomically. Approval changes use a separate field and a trigger-generated history row.

## Investigate

Investigation begins from the hypothesis detail page or Review. The UI helper `useStartInvestigation()` keeps the task alive across navigation and suppresses a duplicate request in the same client. Server-side uniqueness also prevents two `running` rows for the same hypothesis.

### Run sequence

1. `investigateHypothesis` authenticates the user and requires `SUPABASE_SERVICE_ROLE_KEY` for server-only report writes. Without it, it returns a setup message before creating a run. It reads the caller's hypothesis through the session client.
2. `loadHypothesisNetwork()` gathers a bounded pool of at most 70 other items: a two-hop non-rejected graph neighborhood first, then semantic and full-text candidates. `investigationSelection()` keeps linked items and supplements them with wording-based candidates, then orders the chosen items oldest first. Restricted items are excluded unless the user opts in.
3. The fingerprint includes the proposition, mechanism, assumptions, falsifiers, selected item IDs and `updated_at` values, restricted setting, and investigation scope. An unchanged completed run is returned unless the user requests a forced refresh.
4. A new `running` investigation row is inserted with explicit `user_id`, fingerprint, and model label. The DB trigger assigns its run number and enforces the running-to-completed/failed-only lifecycle. Runs older than ten minutes are marked failed as interrupted; a partial unique index allows only one running run per hypothesis.
5. The model assesses the numbered items against the hypothesis. It does not decide the hypothesis status. `assembleInvestigation()` drops references to items not sent in the request, makes generated items context rather than evidence, resets unsupported falsifier/assumption judgments, and prevents a recommendation from outrunning recorded evidence. No support or opposition forces `insufficient_evidence` / `continue_investigation`; support recommendations require at least two independent origins and are downgraded if a falsifier was triggered.
6. The server writes item assessments and the report, then marks the run completed. If the model or report save fails, it marks the run failed, records an error, and leaves hypothesis status unchanged. The assessment insert and completed-status update are separate calls; if the assessment insert succeeds but the completion update fails, assessment rows can remain attached to a failed run.
7. Eligible report assessments can become candidate links in Review. Only `supports`, `contradicts`, and `qualifies` assessments with relevance above `weak` are considered. Selection is balanced by stance and origin, limited to five per run and eight still-open suggestions per hypothesis. Items held back remain visible in the report. Creating suggestions never changes hypothesis status.

`hypothesis_investigations` and `hypothesis_investigation_evidence` are readable by the owner, but client insert/update permissions and owner-write policies are removed by the server-only migration. Only the server writer can create or finish them. Finished runs cannot be changed by the validation trigger. If the service-role key is absent, ordinary source extraction can still run, but it cannot attribute model events as model; `recordModelEvents()` falls back to the signed-in session and the DB records the actor as the user.

## Discovery

`discoverKnowledge` is a signed-in server function in `km.functions.ts`, launched from Review. It uses `loadCandidateNetwork()` to build a pool of at most 400 items. The text of up to ten active hypotheses seeds semantic and full-text retrieval. Recent items fill remaining capacity, or the whole pool when there is no query. This is intentionally bounded: the Review copy says “all” items, but the model does not receive the entire database.

`discoverySelection()` in `km-discovery.ts` selects at most 90 items for the model. Live working memory leads, then selection balances thematic and graph relevance, temporal coverage, and origins. Defaults include up to 25 working items, a six-item total cap per origin (working items count toward that cap), and two per time period where capacity allows. Graph expansion follows recorded links up to two steps; candidate links have half the strength of established links, and rejected links are not followed.

The prompt asks for up to eight connections and three explanations. Every returned connection is saved as `origin = generated`, `status = candidate`; duplicate directed source/target/type combinations are skipped. A generated hypothesis is saved as `origin = generated`, `status = proposed` only when it has a mechanism and a falsifier. Its `based_on` items become candidate `derived_from` links. DB validation repeats the testability and initial-state checks. A failed model call writes no proposals; after successful model output, inserts for hypotheses, relationships, embeddings, and events are separate database calls rather than one transaction.

## Ask as a Review input

Ask is adjacent to the requested flow because it can produce proposals. `askQuestion` uses the same bounded network, excludes restricted items by default, includes the recorded scope for accepted hypotheses, and builds an eight-part answer. For networks above 110 items it first asks a model to shortlist up to 50 items, then expands along graph links within a 90-item / 70,000-character budget.

`resolveStatements()` converts model item numbers to real knowledge IDs. A statement with no valid item reference is marked unsupported in the saved answer and rendered as “Not found in your knowledge.” The answer is stored in `inquiries`; it is not itself knowledge. Hypotheses and connections remain proposals until the person presses “Send suggestions to Review.” That client operation creates proposed hypotheses and candidate relationships, adds model events, then stamps `proposals_sent_at`. These are separate writes, so a failure between writes may leave some proposals saved before the inquiry is marked sent; retry behavior should be considered when changing this path. This path does not request embeddings for the newly created proposals; they can still enter later candidate pools through full-text, graph, or recent-item retrieval, and the backfill script can populate missing embeddings.

## AI and retrieval configuration

`ai.server.ts` requires `INFERENCE=openrouter` or `INFERENCE=afm` and the matching server URL/key. There is no provider failover. Each model request carries a JSON schema and a Zod parse function. TOON replies are decoded and checked; an unreadable TOON reply is retried once as JSON, but provider failures are not retried. Extraction and shortlist default to JSON; discovery, answer, and investigation default to TOON for non-local inference. Local AFM defaults to JSON.

Embeddings are a separate capability: `km-embeddings.server.ts` always uses OpenRouter's `openai/text-embedding-3-small` model with 1,536 dimensions, regardless of the inference provider. Embedding input is clipped to 8,000 characters. `set_knowledge_embeddings` only fills null embedding columns and accepts up to 100 entries. Semantic lookup is per-user cosine nearest-neighbor search; full-text lookup and recent items are the fallback/companion candidates. The migration rejects existing vectors with dimensions other than 1,536 before converting the column and adding the HNSW index.

**Format setting detail:** `STEP_DEFAULTS` sets TOON replies for discovery, answer, and investigation. However, the `TOON_ALLOWED` entries currently set `reply: false` for every step. Therefore `EXCHANGE_FORMAT=toon` requests TOON for the knowledge sent to the model but JSON for the reply; leaving the override unset uses the step defaults (except on AFM). Check this interaction before changing format configuration or its measurements.

## Security and history invariants

- Session reads and writes are user-scoped with RLS; server reads of network objects and sources use `SECURITY INVOKER` RPCs that check `auth.uid()`.
- User-supplied event inserts cannot claim model authorship. `guard_knowledge_event` stamps session events with the caller, refuses event types reserved for actual state changes, and checks object ownership/state. Service-role model events require a user/model actor and explicit owner attribution.
- `knowledge_events` is insert/read only and has update, delete, and truncate guards. Checked database functions and triggers create authoritative transition, approval, connection, and scope events.
- Generated relationships must start as candidates; a contradiction cannot be confirmed without a classification. A source must belong to the same user as its item, and relationship endpoints must belong to the same user.
- `knowledge_objects` direct updates are restricted to an explicit column list. Status changes that need lifecycle checks go through database functions.

## Where to start when changing this workflow

| Concern | Primary files |
| --- | --- |
| Capture UI and background handoff | [`capture.tsx`](https://github.com/rajatasusual/cognitive-km/blob/main/src/routes/_authenticated/capture.tsx), [`km-import.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-import.ts) |
| Extraction / discovery / answer server functions | [`km.functions.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km.functions.ts), [`km-prompts.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-prompts.ts) |
| Shared types, status rules, provenance | [`km.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km.ts), [`km-confidence.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-confidence.ts) |
| Review queue | [`review.tsx`](https://github.com/rajatasusual/cognitive-km/blob/main/src/routes/_authenticated/review.tsx), [`km-data.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-data.ts) |
| Hypothesis transitions / scope | [`km-hypothesis.functions.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-hypothesis.functions.ts), [`km-governance.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-governance.ts), [`hypothesis governance migration`](https://github.com/rajatasusual/cognitive-km/blob/main/drizzle/migrations/20261228111739_hypothesis_governance/migration.sql), [`phase 1.5 gap fixes`](https://github.com/rajatasusual/cognitive-km/blob/main/drizzle/migrations/20261228121107_phase_1_5_gap_fixes/migration.sql) |
| Investigation selection / report / suggestions | [`km-investigation.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-investigation.ts), [`km-evidence.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-evidence.ts), [`km-read.server.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-read.server.ts) |
| Discovery selection / graph walk | [`km-discovery.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-discovery.ts), [`km-graph.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-graph.ts), [`km-network.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-network.ts) |
| Inference format / provider / embeddings | [`ai.server.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/ai.server.ts), [`km-exchange.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-exchange.ts), [`km-embeddings.server.ts`](https://github.com/rajatasusual/cognitive-km/blob/main/src/lib/km-embeddings.server.ts) |
| Database truth for ownership, transitions, and history | `drizzle/migrations/` (especially core, knowledge boundaries, hypothesis governance, investigation/scope, trustworthy history, server-only model records, and retrieval migrations) |

Relevant existing unit suites include `knowledge-cycle.test.ts`, `investigation-rules.test.ts`, `hypothesis-governance.test.ts`, `hypothesis-lifecycle.test.ts`, `graph-discovery.test.ts`, `exchange-format.test.ts`, `review-count.test.ts`, and `km-embeddings.test.ts`. This document task did not run the suite.
