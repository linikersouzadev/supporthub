# SupportHub

SupportHub is a modular-monolith support operations platform. Blocks 1–3 established the technical foundation, identity/Workspace security and client context. **Block 4 introduces the first operational Ticket core: creation, workspace-scoped numbering, queue/search/filtering, classification, assignment and basic detail.**

## Current scope

- React + TypeScript + Vite frontend;
- Fastify + TypeScript API;
- PostgreSQL + Prisma;
- `User`, `Workspace`, `WorkspaceMembership`, `Session`, `WorkspaceInvitation`, `AuditLog`;
- `Organization` (client company), `Project` (enterprise/unit/work site) and `Contact` (external person);
- opaque high-entropy sessions in `HttpOnly` cookies; only token hashes are stored;
- versioned Node.js `crypto.scrypt` password hashing;
- active Workspace selected and validated server-side;
- server-side RBAC (`ADMIN`, `MANAGER`, `SUPPORT`, `ANALYST`);
- client-domain pagination, search, active/inactive lifecycle and audit events;
- `Ticket` with UUID identity plus sequential human number per Workspace;
- ticket type/channel, subject, initial description, optional priority and assignee, initial `NEW` status;
- ticket queue search/filter/pagination, creation and basic detail/classification UI;
- explicit Workspace isolation on client and ticket queries/mutations;
- cross-tenant, RBAC and relationship-integrity integration tests;
- `/health` and `/ready` remain intact.

Still intentionally out of scope: ticket messages/notes/timeline, status-transition workflow, attachments, technical problems, knowledge, training sessions, SLA/dashboard/reporting, WhatsApp/e-mail integration, AI, external client portal and billing.

## Prerequisites

- Node.js 22.13+ (the validated local environment also uses Node 24);
- pnpm 12.3.4;
- Docker with Docker Compose.

## Local setup

```powershell
Copy-Item .env.example .env
pnpm install
docker compose up -d postgres
pnpm db:generate
pnpm db:migrate:dev
```

When Prisma asks for a migration name on a fresh working copy, use a descriptive name such as `add_ticket_core`. Existing repositories should apply the committed migration normally.

Create the first Workspace + Administrator when needed:

```powershell
pnpm bootstrap:admin
```

Start the application:

```powershell
pnpm dev
```

Defaults:

- Web: `http://localhost:5173`
- API: `http://localhost:3333`
- Health: `http://localhost:3333/health`
- Readiness: `http://localhost:3333/ready`
- Login: `http://localhost:5173/login`
- Clients: `http://localhost:5173/clients`
- Tickets: `http://localhost:5173/tickets`

## Client hierarchy

```text
Workspace
  └─ Organization (client)
       ├─ Project (enterprise/unit/work site)
       └─ Contact (external person)
            └─ optional Project
```

`User` and `Contact` are intentionally different concepts. A `User` is an authenticated internal SupportHub identity. A `Contact` is an external person connected to a client and does not receive login credentials in this block.

Every Organization, Project and Contact stores `workspaceId`. Projects additionally store `organizationId`; Contacts store `organizationId` and an optional `projectId`. The API validates that referenced parents belong to the same active Workspace and that a Contact's Project belongs to the same Organization.

## Client lifecycle

Organizations, Projects and Contacts use `ACTIVE` / `INACTIVE` rather than normal hard deletion.

- disabling preserves data and future historical references;
- disabling an Organization does not cascade status to Projects/Contacts;
- new Projects/Contacts cannot be created below an inactive Organization;
- new Contacts cannot be assigned to an inactive Project;
- reactivating a Project requires an active parent Organization;
- reactivating a Contact requires its Organization, and its Project when present, to be active.

There are no client-domain `DELETE` endpoints.

## Authentication design

The browser never receives a reusable bearer token in JSON and no auth token is stored in `localStorage` or `sessionStorage`.

Login creates a random opaque token. The browser receives it only in an `HttpOnly` cookie; PostgreSQL stores only SHA-256 of that random token. Session expiry, revocation and active workspace are server-side. Role/membership changes are re-evaluated on subsequent requests instead of being frozen inside a long-lived JWT.

Cookie defaults:

- `HttpOnly`;
- `SameSite=Lax`;
- `Path=/`;
- `Secure` in production.

CORS accepts only `WEB_ORIGIN` with credentials. Mutating browser requests reject an incompatible `Origin` header.

## Workspace isolation

A protected workspace request validates:

1. session token;
2. session expiry/revocation;
3. global user status;
4. active Workspace from the server-side session;
5. active membership;
6. role/permission.

Client endpoints never accept a body `workspaceId` as tenant authority. IDs from another Workspace return not-found behavior rather than revealing that the resource exists elsewhere.

Changing Workspace through `POST /auth/select-workspace` invalidates frontend queries under the shared `workspace-scoped` query key, including Organizations, Projects, Contacts and Tickets.

## Roles and permissions

| Permission | Administrador | Gestor | Suporte | Analista/Dev |
| --- | ---: | ---: | ---: | ---: |
| workspace.read | yes | yes | yes | yes |
| workspace.manage | yes | no | no | no |
| members.read | yes | yes | no | no |
| members.invite | yes | no | no | no |
| members.change_role | yes | no | no | no |
| members.disable | yes | no | no | no |
| audit.read | yes | no | no | no |
| clients.read | yes | yes | yes | yes |
| clients.write | yes | yes | yes | no |
| clients.disable | yes | yes | no | no |
| tickets.read | yes | yes | yes | yes |
| tickets.create | yes | yes | yes | no |
| tickets.update | yes | yes | yes | no |
| tickets.assign | yes | yes | yes | no |

Frontend permission checks alter UX only. Fastify guards remain authoritative.

## Client API routes

```text
GET   /organizations
POST  /organizations
GET   /organizations/:organizationId
PATCH /organizations/:organizationId
POST  /organizations/:organizationId/disable
POST  /organizations/:organizationId/enable

GET   /organizations/:organizationId/projects
POST  /organizations/:organizationId/projects
GET   /projects/:projectId
PATCH /projects/:projectId
POST  /projects/:projectId/disable
POST  /projects/:projectId/enable

GET   /contacts
POST  /contacts
GET   /contacts/:contactId
PATCH /contacts/:contactId
POST  /contacts/:contactId/disable
POST  /contacts/:contactId/enable
```

Lists are paginated. Organization search covers name; Project search covers name/code; Contact search covers name/e-mail/phone. No external search engine is introduced.

## Ticket core

Ticket creation requires a valid ACTIVE Organization and optionally accepts Project/Contact references from the same Workspace and Organization. Priority and assignee may be left empty at opening so triage remains low-friction.

Human numbering is scoped to the Workspace through `WorkspaceTicketCounter`; UUIDs remain the internal/API identity. This means Workspace A and Workspace B can both legitimately have a ticket `#1`.

```text
GET   /tickets
GET   /tickets/assignees
POST  /tickets
GET   /tickets/:ticketId
PATCH /tickets/:ticketId
POST  /tickets/:ticketId/assign
```

The list supports bounded pagination and filters for client context, type, priority, channel, status and assignee. Search accepts human number (`#42`/`42`), subject, client, project and contact text.

Status is always `NEW` on creation in Block 4. The baseline status enum exists so the next state-machine block can add validated transitions and immutable `TicketEvent` timeline without another conceptual rewrite. No status mutation endpoint exists yet.

Audit actions introduced here:

```text
TICKET_CREATED
TICKET_UPDATED
TICKET_PRIORITY_CHANGED
TICKET_ASSIGNEE_CHANGED
```

## Audit events added by Block 3

```text
ORGANIZATION_CREATED
ORGANIZATION_UPDATED
ORGANIZATION_DISABLED
ORGANIZATION_ENABLED
PROJECT_CREATED
PROJECT_UPDATED
PROJECT_DISABLED
PROJECT_ENABLED
CONTACT_CREATED
CONTACT_UPDATED
CONTACT_DISABLED
CONTACT_ENABLED
```

The existing `AuditLog` remains append-only over HTTP. Client and Ticket mutations covered by this block write their audit entries transactionally.

## Test database safety

Integration tests run only when `TEST_DATABASE_URL` exists. Use a dedicated local database, for example:

```powershell
$env:TEST_DATABASE_URL="postgresql://supporthub:supporthub@localhost:5432/supporthub_test?schema=public"
$env:DATABASE_URL=$env:TEST_DATABASE_URL
pnpm db:migrate:deploy
pnpm test
```

When finished:

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
```

Do not point integration tests at production. The repository does not run `prisma migrate reset` automatically.

The Turborepo `test` task is intentionally uncached and receives `DATABASE_URL` / `TEST_DATABASE_URL`, preventing critical integration tests from silently reusing a previous skipped result.

## Quality commands

From the repository root:

```powershell
pnpm db:generate
pnpm db:migrate:dev
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Then run:

```powershell
pnpm dev
```

and verify `/health`, `/ready`, login/session, Clients and Tickets in the browser.

For E2E, build/bootstrap first and provide the local administrator credentials through environment variables:

```powershell
$env:E2E_ADMIN_EMAIL="your-admin@example.com"
$env:E2E_ADMIN_PASSWORD="your-local-password"
pnpm test:e2e
```

The Playwright flow covers authentication/session, client context, and a basic ticket creation/classification flow.

## Architecture

```text
apps/
  api/
    src/modules/
      auth/
      workspaces/
      users/
      audit/
      clients/
      tickets/
      health/
  web/
    src/features/
      auth/
      workspace/
      users/
      audit/
      clients/
      tickets/
      home/

packages/
  domain/   pure Role/Permission policy
  db/       Prisma schema/client/migrations
  ui/       base UI tokens/components
  config/   TypeScript/ESLint configuration
```

Architectural decisions are documented under `docs/adr`.

## Troubleshooting

### Client data from another Workspace appears

This is a blocking security defect. Confirm the session's active Workspace and run the `clients.integration.test.ts` suite against `supporthub_test`. Every client query must scope by `request.auth.workspaceId`.

### Cannot create a Project or Contact

Check parent status. An inactive Organization blocks new Projects and Contacts. An inactive Project cannot be selected for a new Contact.

### Integration tests are skipped

`TEST_DATABASE_URL` is missing from the process. Configure a dedicated test database and apply migrations before running `pnpm test`.

### Browser retains old workspace data after switching Workspace

The Workspace selector must invalidate the `workspace-scoped` TanStack Query tree. Client and Ticket queries stay under that prefix.

### Ticket creation rejects a relation

Confirm the Organization is active and that selected Project/Contact belong to the same Workspace and Organization. A project-specific Contact cannot be combined with another Project.

## Next block

**Block 5 — Ticket detail, timeline and conversation** should add `TicketEvent`, public responses/internal notes, validated status transitions, resolution/reopen history and the operational timeline. Attachments can follow immediately after that core conversation slice.
