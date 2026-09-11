# SupportHub

SupportHub is a support-operations platform foundation built as a modular monolith. Prompt 01 intentionally implements **only the technical baseline**: web, API, PostgreSQL/Prisma infrastructure, observability, tests, CI and architecture records. Business domains start in later prompts.

## What exists in Block 1

- pnpm monorepo + Turborepo orchestration;
- React + TypeScript + Vite frontend;
- Fastify + TypeScript API;
- PostgreSQL via Docker Compose;
- Prisma 7 infrastructure using the PostgreSQL driver adapter;
- `/health` and `/ready` endpoints;
- environment validation with Zod;
- request/correlation IDs and structured logging;
- global stable API error envelope;
- explicit CORS and security headers;
- minimal UI tokens and accessible technical landing page;
- Vitest tests for API/config/web plus a DB integration test;
- GitHub Actions quality pipeline;
- ADRs for the initial architecture decisions.

## Prerequisites

- Node.js 22.13+;
- pnpm 12.3.4 (Corepack recommended);
- Docker with Docker Compose.

### Enable pnpm

```bash
corepack enable
corepack prepare pnpm@12.3.4 --activate
```

## Setup

1. Copy the local environment template:

```bash
cp .env.example .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

2. Install dependencies:

```bash
pnpm install
```

The first successful install generates `pnpm-lock.yaml`. Commit that lockfile. The CI workflow uses `--frozen-lockfile` automatically once the file exists.

3. Start PostgreSQL:

```bash
docker compose up -d postgres
```

4. Generate Prisma Client:

```bash
pnpm db:generate
```

5. Run migrations:

```bash
pnpm db:migrate:dev
```

The Prompt 01 schema contains no business models, so an initial run may report that the database is already in sync rather than creating a meaningful migration. Business migrations begin with later domain prompts.

6. Start web and API:

```bash
pnpm dev
```

Defaults:

- Web: http://localhost:5173
- API: http://localhost:3333
- Health: http://localhost:3333/health
- Readiness: http://localhost:3333/ready

## Root commands

```bash
pnpm dev                # build foundation packages and run web + API in watch mode
pnpm build              # build workspace packages/apps in dependency order
pnpm lint               # ESLint for TypeScript/TSX sources
pnpm typecheck          # strict TypeScript checks
pnpm test               # Vitest across the monorepo
pnpm test:e2e           # Playwright Chromium smoke test (requires a prior build)
pnpm format             # format files with Prettier
pnpm format:check       # verify formatting
pnpm security:secrets   # local obvious-secret pattern scan
pnpm security:audit     # production dependency audit
```

### Database commands

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:migrate:dev
pnpm db:migrate:deploy
pnpm db:studio
pnpm db:seed
```

## Architecture

```text
apps/
  web/       React application, routes, providers and future feature folders
  api/       Fastify HTTP boundary and future backend modules

packages/
  domain/    Pure business rules introduced progressively
  db/        Prisma, migrations, generated client and persistence infrastructure
  ui/        Minimal reusable UI foundation
  config/    Shared TypeScript and ESLint configuration

docs/
  adr/       Architectural Decision Records
  architecture/
  specs/     implementation prompts/source specifications
```

The backend is a **modular monolith**. Do not create microservices for future modules without a new architectural decision.

## Environment variables

| Variable | Purpose | Example |
| --- | --- | --- |
| `NODE_ENV` | runtime environment | `development` |
| `HOST` | API bind address | `0.0.0.0` |
| `PORT` | API port | `3333` |
| `LOG_LEVEL` | Pino/Fastify logging level | `info` |
| `BODY_LIMIT` | maximum request body in bytes | `1048576` |
| `WEB_ORIGIN` | only browser origin accepted by CORS | `http://localhost:5173` |
| `VITE_API_URL` | browser API base URL | `http://localhost:3333` |
| `DATABASE_URL` | PostgreSQL connection string | see `.env.example` |
| `POSTGRES_*` | local Docker database settings | see `.env.example` |

Environment values are validated by the API at startup. Invalid required configuration causes startup to fail rather than silently using unsafe values.

## Health semantics

`GET /health` proves the HTTP process is alive and intentionally does not contact dependencies.

`GET /ready` checks PostgreSQL. It returns HTTP 503 when the database cannot be reached, so orchestration/monitoring does not treat a broken process as ready to serve work.

## Error envelope

Unhandled API failures use a stable response shape:

```json
{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "Ocorreu um erro inesperado.",
    "requestId": "..."
  }
}
```

Stack traces are logged server-side where appropriate and are not returned to clients.

## Tests

```bash
pnpm test
```

Covered in Prompt 01:

- `/health` success;
- global error contract;
- request ID response header;
- `/ready` success and failure behavior;
- environment validation;
- frontend application render;
- frontend API online state;
- real PostgreSQL connectivity when `DATABASE_URL` is available.

The PostgreSQL integration test skips only when no `DATABASE_URL` exists. CI provides a real PostgreSQL service, so it runs there.

A Playwright smoke test is also prepared in `apps/web/e2e`. Run `pnpm build` first, then `pnpm test:e2e`; Playwright starts the built API and Vite preview automatically.

## CI

`.github/workflows/ci.yml` runs:

1. install;
2. Prisma Client generation;
3. migration deploy;
4. lint;
5. typecheck;
6. tests with PostgreSQL service;
7. build;
8. Playwright Chromium smoke test against the built web + real API;
9. basic secret scan;
10. dependency audit.

After the first local `pnpm install`, commit the generated `pnpm-lock.yaml`; CI will then enforce frozen installs.

## Troubleshooting

### PostgreSQL unavailable

```bash
docker compose ps
docker compose logs postgres
```

Confirm that `DATABASE_URL` matches the Docker credentials and that `/ready` changes from 503 to 200 after PostgreSQL becomes healthy.

### Port 5432 already in use

Change `POSTGRES_PORT` in `.env`, for example:

```dotenv
POSTGRES_PORT=5433
DATABASE_URL=postgresql://supporthub:supporthub@localhost:5433/supporthub?schema=public
```

Restart Docker Compose.

### API/Web port already in use

Change `PORT`, `WEB_ORIGIN`, and/or `VITE_API_URL` as appropriate. Vite's local port can also be changed in `apps/web/vite.config.ts` if needed.

### Migration pending

Development:

```bash
pnpm db:migrate:dev
```

Deployment/staging:

```bash
pnpm db:migrate:deploy
```

Never edit a migration already applied to production.

### Missing environment

Copy `.env.example` to `.env`. API startup intentionally rejects malformed or missing `WEB_ORIGIN`/`DATABASE_URL`.

## Not implemented yet

Prompt 01 stops before:

- Workspace model;
- authentication/session;
- internal users;
- RBAC;
- customer organizations/projects/contacts;
- tickets;
- technical problems;
- knowledge base;
- training;
- dashboard;
- WhatsApp/e-mail/AI/billing.

The next block is **Workspace + authentication + session + internal users + RBAC + audit baseline**.
