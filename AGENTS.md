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
- Ordinary reads and writes go through the browser client in `src/lib/km-data.ts` under row-level access rules; only AI steps are server functions (`src/lib/km.functions.ts`, helpers in `ai.server.ts`). Why: every signed-in page is client-rendered behind `_authenticated`.
- Every material change writes a row to `knowledge_events`; that table is insert-and-read only. Why: the specification requires an immutable history.
- Memory categories are derived views (`memoryOf`), never stored columns. Why: the specification prefers one authoritative knowledge network.
- Uploaded files (ZIP, DOCX, PDF, XLSX, CSV, text) are read to plain text in the browser by `src/lib/km-import.ts`, with parsers loaded on demand; the server only ever receives text. Why: the server runtime cannot run Node-only document parsers.
- Answers are stored in `inquiries` in the shape defined by `src/lib/km-answer.ts`; item references from the model are resolved and checked there before saving. Why: a statement must never be shown as a finding without a recorded item behind it.
