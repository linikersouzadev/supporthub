# SupportHub — Architecture Overview

## Baseline

SupportHub remains a modular monolith. React/Vite and Fastify run as separate processes, while backend business capabilities live as modules in one API application.

## Authenticated request path

```text
Browser
  -> HttpOnly opaque session cookie
  -> Fastify
  -> requireAuth
       -> hash cookie token
       -> Session + User
  -> requireWorkspace
       -> active WorkspaceMembership
  -> requirePermission
       -> Role -> Permission policy (@supporthub/domain)
  -> workspace-scoped module/service
  -> Prisma
  -> PostgreSQL
```

The browser may request a workspace switch, but tenant context is updated only after the API verifies an active membership. Future business modules must consume the validated `request.auth.workspaceId` rather than trusting a free-form tenant ID in request data.

## Repository boundaries

- `apps/web`: routes, session-aware shell and feature UI (`auth`, `workspace`, `users`, `audit`, `clients`, `tickets`).
- `apps/api`: Fastify composition plus modules (`auth`, `workspaces`, `users`, `audit`, `clients`, `tickets`, `health`).
- `packages/domain`: pure RBAC and ticket workflow policies, shared by the API and ticket UI.
- `packages/db`: Prisma schema/client, migration and database lifecycle.
- `packages/ui`: small reusable UI foundation.
- `packages/config`: shared TypeScript/ESLint configuration.

## Identity model

```text
User (global identity)
  1
  |
  N
WorkspaceMembership (role + status)
  N
  |
  1
Workspace (tenant boundary)

User -> Session -> activeWorkspaceId
Workspace -> WorkspaceInvitation
Workspace/User -> AuditLog

Workspace
  -> Organization
       -> Project
       -> Contact -> optional Project
       -> Ticket -> optional Project / Contact

Workspace -> WorkspaceTicketCounter -> sequential human Ticket number
```

Client entities carry `workspaceId` directly. Project/Contact parent relationships are validated against the same active Workspace, and Contact-to-Project assignment must remain inside the Contact's Organization.

## Security properties

- password hashes use versioned `scrypt`;
- session/invitation raw tokens are random and never persisted;
- token hashes use SHA-256 because source tokens have high entropy;
- session cookie is HttpOnly and Secure in production;
- CORS is explicit with credentials;
- mutating requests reject conflicting browser Origin;
- login has an in-memory fixed-window limiter suitable for the current single-process MVP;
- role is read from membership on later requests, so changes are not frozen inside tokens;
- the final active administrator cannot be demoted/disabled;
- tenant leakage is an explicit integration-test scenario;
- audit data has read-only HTTP exposure.

## Current client domain

Block 3 introduces Organization, Project and Contact with pagination, search, ACTIVE/INACTIVE lifecycle, audit and tenant-leakage tests. User and Contact remain separate concepts.

## Current ticket core

Block 4 adds workspace-scoped Ticket creation, numbering, queue/search/filtering, classification and assignment. UUID remains the API identity while `Ticket.number` is allocated transactionally per Workspace. New tickets validate active client context and always start at `NEW`.

## Deferred domains

TechnicalProblem, KnowledgeArticle, TrainingSession, SLA/dashboard/reporting, channel integrations, AI, portal and billing remain deferred.

## Block 5 conversation and workflow

`TicketMessage` stores plain text and recorder/contact snapshots. `TicketEvent` stores ordered operational history, referencing a message once. `AuditLog` retains administrative request context without duplicating message content. All existing and new ticket writers share a workspace-scoped row lock; mutation, version, sequence, event and audit commit together.

`conversation.service.ts` provides filtered timeline pagination, message idempotency and explicit workflow commands. `ticket-history.ts` owns locking and paired event/audit writes; `ticket-event.schema.ts` validates live payloads. The additive migration imports validated legacy audits and writes an explicit boundary snapshot for each legacy ticket.

Ticket queries include the active Workspace in their cache key. Switching cancels reads, clears previous workspace data and remounts forms. An expected-workspace header detects stale tabs without granting tenant access. The API remains authoritative for permissions, relations and state transitions.

See ADR-010/ADR-011 and `docs/api/ticket-conversation.md` for ordering, migration provenance, visibility and transition contracts.

## Block 6 private attachments

`Attachment` reserves an author/kind/ticket/workspace-bound object before upload. Object bytes live in private S3 storage; the database stores metadata and a server-generated key. READY uploads become ATTACHED in the same transaction as a new message, event and audit. The ticket lock coordinates publication, cancellation and cleanup. Network operations happen outside database transactions.

The API module `attachments` owns upload validation, SigV4 storage, private download authorization and bounded reconciliation. Development and test storage are separate Garage services/volumes. PUBLIC projections filter internal message attachments before pagination. The web composer allows two uploads at a time and includes them in workspace/logout mutation guards. See ADR-012/ADR-013 and `docs/api/ticket-attachments.md`.
