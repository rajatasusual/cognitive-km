# Cognitive KM prototype

- [x] Private sign-in, sources, knowledge objects, links and history
- [x] Capture pasted sources and extract statements
- [x] Propose and review hypotheses and candidate links
- [x] Verify screens and persistence in a signed-in browser (temporary test account)

## Northstar corpus (approved plan, 26 Dec 2026)

- [x] Source dates, scope, classification, family; item dates; saved questions
- [x] Import ZIP / DOCX / PDF / XLSX / CSV / Markdown with preview and source register
- [x] Richer extraction (type, date, speaker, standing, caveats, repeats)
- [x] Independence and restricted rules, with tests
- [x] Ask screen with eight-part answers, saved
- [x] Timeline on item screens; answer suggestions go to Review
- [x] Loaded the corpus in a temporary test account (29 files, 210 items); first exercise and one further prompt answered

## Administration layer (specification v1.0, 27 Dec 2026)

Knowledge stays private per person for now; krajat4@gmail.com is the first Super User.

### Phase 1 — Core administration
- [x] Organisations, roles, permissions, role assignments, invitations, structure, teams, programmes, engagements, repositories, audit log (server-only access, permission checked in the database)
- [x] Super User workspace: dashboard, tenant management (directory, five-step creation, detail, suspend / reactivate / archive, assign Admin), global users, roles and permissions, audit
- [x] Admin workspace: dashboard, organisation structure, users and invitations, teams, programmes, engagements, repositories, audit
- [x] Verified in a signed-in browser with three temporary test accounts: tenant creation, isolation between two organisations (forged requests and direct database requests refused), role restrictions, organisation and account suspension, archive, audit and CSV export, phone width
- [ ] Bulk user import from CSV (13.3)
- [ ] Invitation emails — waits on email sending being set up for the project
- [ ] Revoke a suspended person's live sessions at once (today: sign-in and renewal are blocked and data access is refused immediately)

### Later phases (not started)
- [ ] Phase 2 — approval queue, lifecycle, taxonomy and metadata, quality monitoring, engagement closure workflow, governance reports (needs knowledge shared inside an organisation)
- [ ] Phase 3 — AI provider and capability settings, usage monitoring, integrations, background jobs, error console
- [ ] Phase 4 — configurable workflows and notifications, advanced analytics, retention automation, privileged content access with recorded justification

## Attached design system
- [x] Load the Cognitive KM theme and map existing presentation tokens
- [x] Use the shared shell, buttons, status labels, search, panels and headers
- [x] Check public entry, sign-in, knowledge search and dialog, core navigation, platform dashboard and directory, and phone menu

## Phase 1.5, first release (approved plan, 28 Dec 2026)
- [x] Written: checked status changes in the database, scope versions, investigation runs, whole-network discovery and weighted link traversal, item and Review screens
- [x] Tests for the new rules (governance, scope, investigation, graph and discovery): 83 tests pass
- [x] Checked in the running app with a temporary test account: status decisions and refusals, scope save and revision, two investigation runs, discovery, Ask with scope labels
- [x] Scenarios A–D and F on the Northstar corpus: all pass; results in docs/phase-1-5-scenario-results.md
- [x] Governance rules recorded in project rules and memory
- [x] Collapse repetition that is recorded only as a named source (reference code on sources; used by the screen, the investigation and the database count)
- [x] Limit the connections an investigation sends to Review (5 per run, 8 waiting per hypothesis)
- [x] Enforce in the database that a settled hypothesis's wording, mechanism, assumptions and falsifiers cannot be edited
- [x] Extracted and generated hypotheses must arrive with a mechanism and a falsifier; otherwise recorded as a claim
- [ ] Match more corpus sources to the register (21 of 29 have no family or reference code) and resolve citations written in words; until then, unknown provenance cannot satisfy the independent-support gate
- [ ] Not yet checked: a failed model call during an investigation, phone layout of the new screens

## UI flow and design-system alignment (28 Dec 2026)
- [x] Navigation follows Capture → Review → Knowledge → Ask → History, with a Review waiting count
- [x] Capture explains the next step and links extraction results to Review
- [x] Review separates investigated decisions, proposed hypotheses and candidate connections; discovery is secondary
- [x] Knowledge uses shared entity cards; item pages use shared evidence, provenance, relationship and timeline views
- [x] Ask distinguishes generated answers and proposals for Review
- [x] Checked the updated flows at desktop and 390px phone widths; all 108 tests pass

## Result states and foldable sections (28 Dec 2026)
- [x] Capture shows progress, then the result of an extraction with the next step (Review, new items, or retry)
- [x] Answers open with their next step; the eight parts and the suggestions fold
- [x] Review, Knowledge, Ask, History and item pages fold long sections and show the first few entries
- [x] Knowledge filters by kind of item; item pages have Investigate, Scope and Change status beside the title
- [x] History uses the shared timeline with who made each change; menu order confirmed as Capture first
- [ ] Not exercised live: a real extraction and a new answer (both use AI credits)

## Folding, source links and warning buttons (28 Dec 2026)
- [x] Pages no longer start low or slide down when a section folds on windows under 1050px
- [x] Capture shows Import and Paste side by side with "or", both open; Sources folded
- [x] Source titles and counts on Capture open Knowledge filtered to that source; Knowledge has a Source filter
- [x] Archive, Dismiss, Decline, Delete, Suspend and Deactivate use the warning button style
- [ ] The narrow-window row placement should also be corrected in the design system project itself

## TOON for model exchanges (approved plan, 29 Dec 2026)
- [x] M1 Measure each step on real saved items; log tokens used by every model call
- [x] M2 One exchange module, per-step format setting, `EXCHANGE_FORMAT` override, JSON fallback
- [x] M3 Knowledge sent as source, item and connection tables
- [x] M4 TOON replies for investigation, discovery and answers
- [x] M5 Compared results in both formats (docs/toon-measurements.md); investigation, answer and discovery now default to TOON
- [ ] Run one investigation, one discovery and one question in the app itself with TOON on (not run: they save to the account)
- [ ] Time TOON on the local AFM model before switching it on there (needs the user's machine)
