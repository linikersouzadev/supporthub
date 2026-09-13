# ADR-006 — RBAC Scoped by Workspace

- Status: Accepted
- Date: 2026-09-11

## Decision

Prompt 02 uses four fixed roles: `ADMIN`, `MANAGER`, `SUPPORT`, and `ANALYST`. Permissions are explicit code, not customizable database tables.

`User` is global. Role belongs to `WorkspaceMembership`. Authorization is always verified in the API through session, active membership and permission guards. Frontend permission checks are UX only.

The initial matrix is:

| Permission | ADMIN | MANAGER | SUPPORT | ANALYST |
| --- | --- | --- | --- | --- |
| workspace.read | yes | yes | yes | yes |
| workspace.manage | yes | no | no | no |
| members.read | yes | yes | no | no |
| members.invite | yes | no | no | no |
| members.change_role | yes | no | no | no |
| members.disable | yes | no | no | no |
| audit.read | yes | no | no | no |

The final active administrator cannot be demoted or disabled. Administrative mutation is serialized per workspace with a PostgreSQL transaction advisory lock to avoid an obvious concurrent last-admin race.
