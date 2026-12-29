<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Knowledge vocabulary, lifecycle transitions and memory mapping live in `src/lib/km.ts` and stay client-safe; screens and server code import from it. Why: one source of truth for the specification's rules, covered by `src/test/hypothesis-lifecycle.test.ts`.
- Ordinary knowledge reads and writes go through the browser client in `src/lib/km-data.ts` under row-level access rules; AI steps and all administration are server functions (`km.functions.ts`, `admin.functions.ts`). Why: every signed-in page is client-rendered behind `_authenticated`.
- Every material change writes a row to `knowledge_events`; that table is insert-and-read only. Why: the specification requires an immutable history.
- History entries that record a change of state (status, approval, scope, connection decision) are written only by database functions and triggers; `guard_knowledge_event` refuses them from a session and corrects the time, title and state of the rest. Why: the history must show only changes that happened.
- Memory categories are derived views (`memoryOf`), never stored columns. Why: the specification prefers one authoritative knowledge network.
- Uploaded files (ZIP, DOCX, PDF, XLSX, CSV, text) are read to plain text in the browser by `src/lib/km-import.ts`, with parsers loaded on demand; the server only ever receives text. Why: the server runtime cannot run Node-only document parsers.
- Answers are stored in `inquiries` in the shape defined by `src/lib/km-answer.ts`; item references from the model are resolved and checked there before saving. Why: a statement must never be shown as a finding without a recorded item behind it.
- Administration tables (tenants, roles, permissions, role assignments, invitations, structure, teams, programmes, engagements, repositories, audit log) have no browser grants. Every operation in `src/lib/admin.functions.ts` calls `guard()` from `admin.server.ts` first, which asks the database `has_permission(permission, organisation)` for the signed-in caller, and only then uses the privileged client with an explicit `tenant_id` filter. Why: the specification requires deny-by-default checks on the backend and no unrestricted database access from the frontend.
- Every administrative change, and every refused attempt, writes a row through `audit()`; `audit_logs` rejects update, delete and truncate for every role. Why: the audit trail must be tamper-resistant.
- Roles and permissions are data (`roles`, `permissions`, `role_permissions`, `user_roles`), with permission keys shaped `resource.action.scope`; code checks permission keys, never role names. Why: new roles must not need code changes.
- Organisation record types are defined once in `ENTITIES` in `src/lib/admin-rules.ts`; forms, validation (`checkRecord`) and server saves all read that definition. Rules there are covered by `src/test/admin-rules.test.ts`.
- What a signed-in person may reach is read from the database function `get_my_access()` through their own session (`loadAccess`); the privileged client is optional there and required everywhere else in administration, where `db()` fails with a clear message when `SUPABASE_SERVICE_ROLE_KEY` is absent. Why: a local copy has no private server key and must still load the signed-in app.

- The attached Cognitive KM library owns presentation tokens and reusable component skins; import its full theme after utility setup and use app-owned adapters only for legacy APIs and layout. Why: library updates must remain safe without changing application behaviour or vendor files.
- Origin counting lives in `originKeys` (`km.ts`) and the database function `independent_origin_count`; change both together. Why: screen and status gate must agree.
- Evidence status changes only through the database functions `transition_hypothesis`, `set_evidence_status` and `revise_scope`; `km-governance.ts` mirrors their rules. Why: the lifecycle must hold against direct requests.
- Investigation reports and history entries attributed to the model are written only through `serverWriter()` / `recordModelEvents()` in `km-read.server.ts` (privileged client, explicit `user_id` on every row and filter); the database coerces session-written history to the person and refuses session writes to investigations. Why: a person must not be able to forge model output that gates a status decision.
- `saveRole` runs `roleChangeRefusal` (`admin-rules.ts`) before writing: nobody adds permissions to, or reactivates, a role they hold, or puts an unheld permission into a platform role. Why: managing roles must not let someone widen their own powers.
- Every model request is defined in `km-prompts.ts` (items read, instructions, reply schema, reply check) and sent through `runStructured`; how knowledge is written for a model and how a TOON reply is read live only in `km-exchange.ts`, the one file that imports the TOON package. A step's format is set in `STEP_DEFAULTS` there, overridable with `EXCHANGE_FORMAT`, and changes only with numbers recorded in `docs/toon-measurements.md`. Why: prompts, formats and their fallback to JSON stay testable and measurable in one place.
