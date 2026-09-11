# SupportHub — Architecture Overview

## Baseline

Prompt 01 establishes a small modular-monolith foundation. The React web client and Fastify API are separate processes, while the backend remains one deployable modular application.

## Repository boundaries

- `apps/web`: React UI, routes, providers and feature composition.
- `apps/api`: HTTP boundary, application composition, plugins and domain modules.
- `packages/domain`: pure business rules introduced only when their domain prompt arrives.
- `packages/db`: Prisma schema/client, migrations, seed and persistence adapters.
- `packages/ui`: small reusable design-system foundation.
- `packages/config`: shared lint and TypeScript configuration.

## Current request path

```text
Browser
  -> apps/web
  -> GET /health
  -> apps/api
  -> health module
```

Readiness adds the database dependency:

```text
GET /ready
  -> apps/api
  -> DatabaseReadiness
  -> @supporthub/db
  -> Prisma Client + @prisma/adapter-pg
  -> PostgreSQL
```

## Domain boundaries intentionally deferred

Workspace, identity, organizations, projects, contacts, tickets, technical problems, knowledge and training are not modeled in Prompt 01. This is deliberate: infrastructure should not silently decide business rules.

## Cross-cutting foundation

- strict TypeScript;
- structured logging with request IDs;
- stable HTTP error envelope;
- explicit CORS;
- security headers;
- environment validation;
- PostgreSQL readiness;
- CI quality gates;
- minimal design tokens and accessibility defaults.
