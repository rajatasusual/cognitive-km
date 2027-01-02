# Cognitive KM

An evidence-grounded knowledge workspace: capture sources, review extracted statements, connect and challenge claims, ask questions with citations, and maintain an immutable audit trail.

**Stack**: TanStack Start (React 19, Vite), Tailwind CSS, Supabase (Postgres, Google OAuth), and OpenRouter or Apple Foundation Models (AFM) for inference.  
**Package Manager**: [Bun](https://bun.sh) (v1.2+)

---

## Quick start on macOS

### 1. Prerequisites

- [Bun](https://bun.sh) installed (`curl -fsSL https://bun.sh/install | bash`)
- A Supabase project with database migrations applied (see [docs/self-hosting.md](docs/self-hosting.md))

### 2. Install dependencies

```sh
bun install
```

### 3. Environment configuration

Create your `.env` file with your Supabase keys and inference settings:

```sh
cp .env.example .env # or configure matching docs/self-hosting.md
```

### 4. Run the development servers

In separate terminals:

```sh
bun run parser:dev
```

```sh
bun dev
```

Open [http://localhost:8080](http://localhost:8080) in your browser.

Standalone PDF, DOCX, PPTX, and XLSX files are uploaded directly to the private Supabase
`sources` bucket and parsed by Docling on the server. Start the parser with `bun run parser:dev`;
set `DOCLING_SERVER_URL` when the parser is not at `http://127.0.0.1:8082`. CSV, text/Markdown,
and ZIP imports keep their existing import flow. If Docling is unavailable, the Capture page
shows the parser startup/configuration error and does not switch supported files to browser parsing.
Hosted ingestion tests require `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `TEST_USER_ACCESS_TOKEN`,
and `TEST_SECOND_USER_ACCESS_TOKEN`, plus a reachable Docling parser (`DOCLING_SERVER_URL` defaults
to `http://127.0.0.1:8082`); the test removes its uploaded object after completion.

---

## Available scripts

| Command                    | Action                                              |
| :------------------------- | :-------------------------------------------------- |
| `bun dev`                  | Starts Vite dev server with hot reload              |
| `bun test`                 | Runs the test suite via Vitest                      |
| `bun run test:hosted`      | Runs hosted Supabase integration tests (see docs)   |
| `bun run parser:dev`       | Starts the local Docling parser on `127.0.0.1:8082` |
| `bun run typecheck:hosted` | Type-checks the hosted integration suite            |
| `bun run test:watch`       | Runs Vitest in watch mode                           |
| `bun run build`            | Builds production bundle                            |
| `bun run lint`             | Runs ESLint checks                                  |
| `bun run format`           | Formats code with Prettier                          |

## Database scaling

Phase 1 PostgreSQL retrieval, vector-index preparation, and history partitioning are documented in [PostgreSQL Phase 1 scaling](docs/postgres-phase1.md).

The opt-in hosted Supabase integration suite and its isolated-project safeguards are documented in [Hosted Supabase integration tests](docs/hosted-supabase-tests.md).
