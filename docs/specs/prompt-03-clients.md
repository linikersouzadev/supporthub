# Prompt 03 — Clients: Organizations, Projects and Contacts

## Goal

Introduce the minimum reliable client context required before Ticket exists.

## Entities

- `Organization`: contracting client inside one Workspace.
- `Project`: enterprise/unit/work site inside one Organization and Workspace.
- `Contact`: external person inside one Organization, optionally associated with one Project.

All use `ACTIVE` / `INACTIVE` lifecycle. No normal hard delete is exposed.

## Permissions

- `clients.read`: all four roles.
- `clients.write`: ADMIN, MANAGER, SUPPORT.
- `clients.disable`: ADMIN, MANAGER.

Authorization is server-side. Frontend permissions are UX only.

## Security invariants

- tenant derives from `request.auth.workspaceId`;
- no body/query `workspaceId` determines tenant;
- IDs from another Workspace behave as not found;
- Contact Project must belong to the Contact Organization;
- parent status is validated on creation/reactivation;
- Workspace switching invalidates all `workspace-scoped` client queries.

## Scope boundary

Ticket and all conversation/timeline behavior remain out of Block 3. Block 4 may reference `organizationId`, `projectId` and `contactId` once this block is validated.
