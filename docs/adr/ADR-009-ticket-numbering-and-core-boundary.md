# ADR-009 — Workspace-scoped ticket numbering and core boundary

## Status
Accepted for Block 4.

## Context
Support staff need a short human identifier such as `#42`, while internal primary keys remain UUIDs. Tickets also need client context before conversation/timeline and technical escalation are implemented.

## Decision

- `Ticket.id` remains UUID.
- `Ticket.number` is an integer unique together with `workspaceId`.
- `WorkspaceTicketCounter` allocates the next number transactionally per Workspace, avoiding a global sequence and a race-prone `MAX(number) + 1` query.
- Organization is required; Project and Contact are optional but validated inside the same Workspace/Organization.
- `Ticket.description` stores the initial request snapshot for Block 4.
- Status always starts as `NEW`. Block 4 defines the baseline status enum but does not expose transition endpoints.
- Classification and assignment changes use existing `AuditLog`. Operational `TicketEvent` timeline is intentionally deferred to the next block rather than creating a partial timeline model.

## Consequences

- Two Workspaces may both have ticket `#1` without collision.
- Ticket URLs continue to use UUIDs; human numbers are for display/search.
- Number allocation is transactional and safe under concurrent creation.
- Status transitions, messages, notes and attachments can be added without redefining client ownership or numbering.
