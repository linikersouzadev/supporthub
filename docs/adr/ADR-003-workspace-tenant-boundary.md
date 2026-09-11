# ADR-003 — Workspace as the Tenant Boundary

- Status: Accepted
- Date: 2026-09-08

## Context

The first deployment may use a single company, but SupportHub may later become a SaaS product. Retrofitting tenant isolation after business data exists is expensive and risky.

## Decision

`Workspace` will be introduced as the tenant boundary in Prompt 02. Every business entity must belong to a workspace directly or through an unambiguous structural relationship. Server-side authorization and persistence queries must enforce the active workspace.

## Alternatives considered

- Add tenancy only after the product becomes SaaS.
- Separate database per customer from day one.

## Consequences

- the MVP carries a small amount of tenant-awareness early;
- cross-tenant leakage becomes a first-class security test;
- billing, plans and complex tenant provisioning remain out of scope.
