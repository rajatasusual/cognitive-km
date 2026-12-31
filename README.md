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

### 4. Run the development server
```sh
bun dev
```
Open [http://localhost:8080](http://localhost:8080) in your browser.

---

## Available scripts

| Command | Action |
| :--- | :--- |
| `bun dev` | Starts Vite dev server with hot reload |
| `bun test` | Runs the test suite via Vitest |
| `bun run test:hosted` | Runs hosted Supabase integration tests (see docs) |
| `bun run typecheck:hosted` | Type-checks the hosted integration suite |
| `bun run test:watch` | Runs Vitest in watch mode |
| `bun run build` | Builds production bundle |
| `bun run lint` | Runs ESLint checks |
| `bun run format` | Formats code with Prettier |

## Database scaling

Phase 1 PostgreSQL retrieval, vector-index preparation, and history partitioning are documented in [PostgreSQL Phase 1 scaling](docs/postgres-phase1.md).

The opt-in hosted Supabase integration suite and its isolated-project safeguards are documented in [Hosted Supabase integration tests](docs/hosted-supabase-tests.md).
