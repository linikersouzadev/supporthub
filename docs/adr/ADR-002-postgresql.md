# ADR-002 — PostgreSQL as the Transactional Source of Truth

- Status: Accepted
- Date: 2026-09-08

## Context

SupportHub will contain strongly related transactional data: tenants, users, customers, projects, tickets, messages, technical problems and knowledge links. Consistency and queryability matter more than schema-free flexibility.

## Decision

Use PostgreSQL as the primary transactional database, accessed through Prisma and the PostgreSQL driver adapter.

## Alternatives considered

- MySQL.
- MongoDB/document store.
- SQLite as the production database.

## Consequences

- relational constraints and transactions are available for critical rules;
- local development needs PostgreSQL, provided through Docker Compose;
- schema changes must use controlled migrations.
