# ADR-003 — Workspace as the Tenant Boundary

- Status: Accepted
- Date: 2026-09-08
- Updated: 2026-09-12 (Prompt 03)

## Context

SupportHub starts internal-first, but may later become multi-tenant/SaaS. Adding tenant isolation after operational data exists would be expensive and security-sensitive.

## Decision

`Workspace` is the tenant boundary. `User` is global and participates in a workspace through `WorkspaceMembership`; role and membership status therefore belong to the membership, not to the global user.

The active workspace is stored on the server-side `Session`. A browser may request a workspace switch, but the server only accepts it when an `ACTIVE` membership exists. Workspace-scoped HTTP handlers derive the tenant from the validated session and scope persistence queries by that workspace.

Application-layer authorization is the enforcement mechanism in the MVP. PostgreSQL RLS is intentionally deferred as a future hardening option rather than adding a second authorization system immediately.

## Security invariant

Knowing a UUID from another workspace must never be sufficient to read or mutate that workspace. Cross-workspace access is an automated integration-test case.

## Consequences

- client entities introduced in Prompt 03 carry `workspaceId` directly, while Project/Contact parent relations are additionally validated within the same Workspace;
- server-side guards require authentication, active workspace and permission before protected operations;
- role changes immediately affect subsequent requests because role is read from membership, not embedded in a token;
- multi-workspace users are supported without duplicating identity;
- billing, plans and public workspace provisioning remain out of scope.
