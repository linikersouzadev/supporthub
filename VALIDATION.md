# Prompt 03 — Validation record

Date: 2026-09-12

## Source used

Prompt 03 was applied to the uploaded current `supporthub(1).rar`, which already contains the locally validated Block 2 fixes (including the advisory-lock correction and uncached Turbo integration-test task).

## Implemented

- Prisma `ClientEntityStatus`, `Organization`, `Project` and `Contact` models;
- incremental migration `20260912173000_add_client_entities`;
- `clients.read`, `clients.write`, `clients.disable` Role/Permission policy;
- Fastify client module with Organization/Project/Contact list/create/read/update/enable/disable endpoints;
- pagination, bounded page size, simple PostgreSQL/Prisma search and status filtering;
- explicit tenant scoping from `request.auth.workspaceId`;
- cross-Organization Project/Contact relation validation;
- ACTIVE/INACTIVE parent rules without cascade deletion;
- transactional audit events for client mutations;
- React Clients list, create page and client detail with Project/Contact operation;
- client queries under the `workspace-scoped` TanStack Query prefix so Workspace switching invalidates them;
- integration tests for CRUD/lifecycle/search/pagination, RBAC, cross-tenant leakage, cross-Organization relation integrity and Workspace switching;
- frontend behavior test for the Clients list;
- Playwright Block 3 flow for Organization -> Project -> Contact -> Contact edit;
- README, architecture overview and ADR-008.

## Sandbox validation limitation

This execution environment does not have the repository's pnpm dependencies and cannot download pnpm/packages from the public registry. Therefore full Prisma generation, ESLint, Vitest, production build and Playwright execution are **not claimed as passed here**.

The source package must be validated on the user's complete Windows/pnpm environment before Block 3 is declared complete.

## Checks executed in this sandbox

- repository package/turbo JSON parse: **passed**;
- TypeScript/TSX syntax transpile scan: **76 files, 0 syntax errors**;
- relative TypeScript import scan (excluding generated/build/vendor content): **0 unresolved imports**;
- pure RBAC TypeScript compile: **passed**;
- RBAC runtime smoke for ADMIN/SUPPORT/ANALYST client permissions: **passed**;
- built-in secret scan: **passed**;
- scope scan: no Ticket model/routes were introduced.

Prisma CLI validation could not run because the uploaded archive's reconstructed pnpm vendor tree is missing `@prisma/config`; the sandbox also cannot download packages. This is the same archive-environment limitation seen in the previous block, so migration/schema must be validated by `pnpm db:generate` and `pnpm db:migrate:*` locally.

## Required local acceptance sequence

With the development database active:

```powershell
docker compose up -d postgres
pnpm db:generate
pnpm db:migrate:dev
pnpm lint
pnpm typecheck
pnpm build
```

For integration tests, use the dedicated test database already established during Block 2:

```powershell
$env:TEST_DATABASE_URL="postgresql://supporthub:supporthub@localhost:5432/supporthub_test?schema=public"
$env:DATABASE_URL=$env:TEST_DATABASE_URL
pnpm db:migrate:deploy
pnpm test
```

Critical expectations:

- `prisma-client.integration.test.ts` executes, not skipped;
- Block 2 identity/tenant tests remain green;
- `clients.integration.test.ts` executes, not skipped;
- cross-tenant client test passes;
- Workspace switching shows only data from the newly selected Workspace.

Then restore normal development environment overrides:

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
pnpm dev
```

Validate browser flow:

1. login;
2. open **Clientes**;
3. create a client;
4. create an enterprise/project;
5. create and edit a contact;
6. disable/reactivate according to role;
7. reload and confirm the session remains valid;
8. verify `/health` and `/ready`.

Optional E2E after `pnpm build` / bootstrap:

```powershell
$env:E2E_ADMIN_EMAIL="your-admin@example.com"
$env:E2E_ADMIN_PASSWORD="your-local-password"
pnpm test:e2e
```

## Acceptance status

Implementation: **complete for Prompt 03 source scope**.

Deployment/local quality gates: **pending execution in the user's complete pnpm environment**.
