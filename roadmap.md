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
