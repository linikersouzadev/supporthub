# Prompt 04 — Ticket core

## Goal

Introduce the first operational Ticket vertical without implementing conversation/timeline, attachments, technical problems, knowledge or SLA automation.

## Scope

- Workspace-scoped `Ticket` model with a human sequential number per Workspace;
- required Organization and optional Project/Contact references;
- ticket type, origin/channel, subject and initial description;
- optional priority and assignee so triage can enrich the record later;
- initial status `NEW` and the complete baseline status enum, but **no status-transition endpoint yet**;
- list/search/filter/pagination, basic detail and controlled classification/assignment updates;
- `tickets.read`, `tickets.create`, `tickets.update`, `tickets.assign` permissions;
- transactional audit for create, classification, priority and assignee changes;
- tenant-isolation, relational-integrity and RBAC integration tests;
- React queue, creation and basic detail pages.

## Explicitly deferred

`TicketMessage`, `TicketEvent` timeline, public/internal responses, attachments, resolution/reopen workflow, technical-problem links, knowledge links, SLA calculations, notifications and channel automation.

## Business rules

- `workspaceId` always comes from the validated server session;
- ticket number is unique and sequential inside a Workspace, not globally;
- new tickets require an ACTIVE Organization;
- selected Project/Contact must belong to the same Workspace and Organization;
- project-specific Contact cannot be combined with a different Project;
- assignee must be an ACTIVE internal member of the same Workspace with an operational role;
- status starts at `NEW`; transition rules are introduced only with the timeline/state-machine block;
- initial description is preserved in this block rather than silently rewritten during classification.
