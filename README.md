# Setbox — Personal, Home & Lightweight Team Productivity

![Setbox — Calm, clutter-free, multi-tenant productivity app with built-in MCP server](docs/assets/setbox-banner.svg)

All-in-one productivity app (**tasks, My Day, Moment, Smart Grocery, Kanban, and calendar**), **multi-tenant from day one** (`user_id` + `workspace_id`), zero ads, deployable as a **single Docker container** (self-hosted VPS or Google Cloud Run), with a **built-in MCP server**.

## MVP Scope

- **Tasks, subtasks, and lists:** fast CRUD with notes, tags, due dates, recurrence, and priority.
- **My Day:** unified daily planner combining tasks and calendar events.
- **Unlimited Moment:** guided daily review ritual (do today, snooze, schedule, or dismiss) without artificial monthly caps.
- **Smart Grocery by aisle:** shopping lists with automatic aisle classification (produce, dairy, pantry, household, etc.) kept separate from work tasks.
- **List, Kanban, and Calendar views:** multiple views over the same multi-tenant data, with shared boards for home or team workspaces.
- **Google Calendar sync:** bidirectional OAuth 2.0 integration (with internal reminders via `pg-boss` / `/api/internal/dispatch-reminders`).
- **Built-in MCP server with OAuth 2.0 (`/mcp`):** Streamable HTTP transport to connect AI clients (Antigravity, Claude, ChatGPT, Cursor) directly to your lists and tasks.

> **Out of MVP:** Gantt charts, task dependencies, relational wiki/docs, Redis, SSR/Next.js, native background geofencing, and Apple Watch widgets.

## Monorepo Structure

```text
.
├── apps/
│   ├── web/            # Frontend PWA (React + Vite + Tailwind + TanStack Query)
│   └── api/            # Backend (Hono on Node.js/TS: /api/*, /mcp, webhooks, and static web assets)
├── packages/
│   └── db/             # Multi-tenant schema with Drizzle ORM + PostgreSQL 16
├── docs/
│   └── STACK.md        # Architecture and deployment decisions (internal docs)
├── vitest.config.ts    # Unified Vitest project config (apps/api + apps/web)
├── Dockerfile          # Multi-stage production build (single portable container)
└── docker-compose.yml  # Local PostgreSQL 16 (+ optional "prod" profile for the single container)
```

## Local Setup

### Prerequisites

- Node.js 22+ and npm 10+
- Docker and Docker Compose

### 1. Environment variables

```bash
cp .env.example .env
```

Update `BETTER_AUTH_SECRET` and `INTERNAL_CRON_SECRET` before exposing the service outside your machine.

### 2. Start PostgreSQL 16 with Docker

```bash
docker compose up -d postgres
```

### 3. Install dependencies and apply the schema

```bash
npm install
npm run db:push
```

### 4. Start development (Web + API)

```bash
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- API (Hono): `http://localhost:3000/api/health`
- MCP endpoint: `http://localhost:3000/mcp`

*(If ports `3000` or `5432` are already in use locally, adjust `PORT`, `POSTGRES_PORT`, `DATABASE_URL`, `BETTER_AUTH_URL`, and `VITE_API_PROXY_TARGET` in `.env`.)*

## Running Tests (`setbox_test`)

Both `@setbox/api` and `@setbox/web` run on **Vitest**. Tests live under `apps/<app>/tests/` (outside `src/`), and API integration tests run against an **isolated logical database (`setbox_test`)** inside the same `setbox-postgres` container so dev data and `pg-boss` never interfere.

### 1. Create the test database (one-time per fresh Postgres volume)

```bash
docker exec setbox-postgres psql -U setbox -d postgres -c "CREATE DATABASE setbox_test;"
```

### 2. Apply migrations to `setbox_test`

Run this once after creating the database, and again whenever a new SQL migration is added under `packages/db/drizzle/`:

```bash
DATABASE_URL="postgresql://setbox:setbox_dev_change_me@localhost:<POSTGRES_PORT>/setbox_test" npm run db:migrate
```

*(Replace `<POSTGRES_PORT>` with `5432` or whatever port you set in `.env`. By default, `apps/api/vitest.config.ts` derives `/setbox_test` from `DATABASE_URL`, disables `ENABLE_BG_WORKER`, and refuses to run against any database whose name does not end with `_test`. You can override the full URL via `TEST_DATABASE_URL`.)*

### 3. Run the suite

```bash
npm test
```

## Testing the Single Production Container

```bash
docker compose --profile prod up --build
```

The multi-stage image builds `packages/db`, `apps/web`, and `apps/api`, and starts a single Hono server on `PORT` (default `3000`) serving `/api/*`, `/mcp`, webhooks, and the static build of `apps/web` with SPA fallback.

## Deployment: Google Cloud Run vs VPS

- **VPS (Docker Compose / Coolify / Dokploy):** set `ENABLE_BG_WORKER=true` to process queues and reminders with `pg-boss` on PostgreSQL.
- **Google Cloud Run:** keep `ENABLE_BG_WORKER=false` (Cloud Run throttles CPU outside requests) and point **Cloud Scheduler** every minute to `POST /api/internal/dispatch-reminders` with header `x-internal-secret: <INTERNAL_CRON_SECRET>`.

## Main Scripts

- `npm run dev` — start `apps/api` and `apps/web` in parallel
- `npm run build` — build `packages/db`, `apps/web`, and `apps/api`
- `npm run typecheck` — run strict TypeScript checks across all workspaces (including `tsconfig.test.json`)
- `npm test` — run the unified Vitest suite (`apps/api` + `apps/web`)
- `npm run db:generate` — generate SQL migrations with Drizzle Kit
- `npm run db:push` — push the schema directly to PostgreSQL
- `npm run db:migrate` — apply pending SQL migrations
