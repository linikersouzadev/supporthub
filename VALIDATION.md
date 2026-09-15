# Prompt 04 — Validation record

Date: 2026-09-12

## Base

Prompt 04 was applied on top of the Block 3 v0.3.0 source package and includes the locally identified `FormEvent` lint cleanup in `ClientDetailPage.tsx`.

## Implemented

- Prisma `TicketType`, `TicketPriority`, `TicketChannel`, `TicketStatus`, `Ticket` and `WorkspaceTicketCounter`;
- incremental migration `20260912234000_add_ticket_core`;
- human ticket number unique/sequential per Workspace;
- `tickets.read`, `tickets.create`, `tickets.update`, `tickets.assign`;
- Fastify ticket list/create/detail/classification/assignment endpoints;
- server-side validation of Organization/Project/Contact and assignable member context;
- transactional audit for ticket creation, classification, priority and assignment;
- React ticket queue, creation and basic detail pages;
- ticket queries under `workspace-scoped` so Workspace switching invalidates them;
- integration tests for numbering, search/filtering, relation integrity, RBAC, audit and cross-tenant leakage;
- frontend queue behavior test, including client/channel/assignee filters;
- Playwright ticket smoke flow;
- README, Prompt 04 spec and ADR-009.

## Intentional boundaries

Block 4 does **not** implement `TicketMessage`, `TicketEvent`, attachments, status-transition endpoints, resolution/reopen rules, technical problems, knowledge links or SLA calculations. Status starts at `NEW`. The immutable operational timeline comes next.

## Required local acceptance sequence

Development database:

```powershell
docker compose up -d postgres
pnpm db:generate
pnpm db:migrate:dev
pnpm lint
pnpm typecheck
pnpm build
```

Dedicated test database:

```powershell
$env:TEST_DATABASE_URL="postgresql://supporthub:supporthub@localhost:5432/supporthub_test?schema=public"
$env:DATABASE_URL=$env:TEST_DATABASE_URL
pnpm db:migrate:deploy
pnpm test
```

Critical expectations:

- existing Prompt 02 identity/tenant tests remain green;
- `clients.integration.test.ts` remains green;
- `tickets.integration.test.ts` executes, not skipped;
- Workspace A cannot read/update/assign Workspace B tickets;
- first ticket number is independent per Workspace;
- relation mismatch and foreign assignee cases are rejected;
- API/frontend ticket tests pass.

Restore development overrides:

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
pnpm dev
```

Browser smoke:

1. login;
2. open **Chamados**;
3. create a ticket for an active client;
4. confirm human number and `Novo` status;
5. change priority/classification;
6. assign a support/manager/admin member;
7. search by `#number` and subject;
8. reload and confirm persistence;
9. switch Workspace and confirm queue isolation;
10. verify `/health` and `/ready`.

Optional E2E after build/bootstrap:

```powershell
$env:E2E_ADMIN_EMAIL="your-admin@example.com"
$env:E2E_ADMIN_PASSWORD="your-local-password"
pnpm test:e2e
```

## Sandbox validation status

Static validation completed in the artifact environment:

- 84 TypeScript/TSX files parsed with zero syntax diagnostics;
- repository JSON files parsed successfully;
- relative source imports resolve except the expected generated Prisma client, which is created by `pnpm db:generate`;
- repository secret scan passed;
- a direct RBAC smoke check confirmed the new Ticket permission matrix.

Full `pnpm`/Prisma/Vitest execution is **not** claimed in this environment because the archived dependency tree does not contain the complete pnpm transitive layout (`@prisma/config` and other root-store links are missing). The Windows quality gates above remain authoritative and must be run before committing Block 4.
