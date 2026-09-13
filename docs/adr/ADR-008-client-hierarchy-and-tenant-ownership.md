# ADR-008 — Client hierarchy and tenant ownership

- Status: Accepted
- Date: 2026-09-12

## Context

Future tickets need reliable client context before ticket workflow is introduced. The product distinguishes the contracting client, its operational units/work sites and the external people who contact support.

The existing security model already establishes `Workspace` as the tenant boundary. Client data therefore must not rely on a global UUID alone and must be safe to reference from future modules.

## Decision

The client hierarchy is:

```text
Workspace
  -> Organization
       -> Project
       -> Contact
            -> optional Project
```

`Organization` is the client company. `Project` is an enterprise/unit/work site belonging to one Organization. `Contact` is an external person belonging to one Organization and may optionally be scoped to one Project.

`User` is not reused for Contact. User remains the global authenticated internal identity; Contact does not receive credentials in this block.

Organization, Project and Contact each store `workspaceId` to make tenant scoping explicit. Project also stores `organizationId`; Contact stores `organizationId` and optional `projectId`. Services validate that related records belong to the active Workspace and that a Contact's Project belongs to the same Organization.

Normal lifecycle is `ACTIVE` / `INACTIVE`; there are no client-domain hard-delete HTTP endpoints. Inactivation does not cascade status to children.

## Consequences

- future Ticket can safely reference real client-context entities instead of placeholder strings;
- knowing another tenant's UUID is insufficient to read or mutate it;
- redundant workspace ownership improves explicit query scoping but requires service-level relation validation;
- parent inactivation prevents creation/reactivation states that would produce inconsistent active children;
- client history remains limited to registration/audit until Ticket exists; no fake ticket history is shown;
- PostgreSQL RLS remains deferred; application-layer Workspace scoping continues as the MVP enforcement strategy.
