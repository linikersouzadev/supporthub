# Prompt 02 — Identity, Workspace, Authentication, RBAC and Audit

Implemented scope:

- global `User` identity;
- `Workspace` tenant boundary and `WorkspaceMembership`;
- opaque server-side sessions in HttpOnly cookies;
- fixed workspace-scoped RBAC;
- active workspace switching validated by membership;
- internal invitations with single-use hashed tokens;
- new-user activation plus authenticated existing-user acceptance;
- member role/status administration and last-admin invariant;
- append-only audit API;
- login, activation, authenticated shell, user administration and audit screens;
- bootstrap command for the first local administrator;
- cross-tenant integration test, password tests and authenticated UI tests.

Explicitly out of scope: Organization, Project, Contact, Ticket, TechnicalProblem, knowledge, training, reports, WhatsApp/e-mail automation, AI, portal and billing.
