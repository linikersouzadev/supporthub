# ADR-001 — Modular Monolith for the MVP

- Status: Accepted
- Date: 2026-09-08

## Context

SupportHub is an early product whose primary risk is validating operational workflows, not independent service scaling. Microservices would add network contracts, distributed observability, deployments and consistency problems before the product has evidence that those costs are justified.

## Decision

Use a modular monolith for the backend. `apps/api` is one deployable application with explicit domain modules and infrastructure boundaries. The React web client remains a separate process/application.

## Alternatives considered

- Microservices per domain.
- Serverless functions per endpoint.
- Unstructured single application with no module boundaries.

## Consequences

Positive:
- lower operational cost;
- simpler transactions and local development;
- easier refactoring while the domain is still being learned.

Negative:
- module discipline must be enforced in code review;
- a future module that needs independent scaling may require extraction.
