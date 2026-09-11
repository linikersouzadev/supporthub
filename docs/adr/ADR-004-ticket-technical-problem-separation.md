# ADR-004 — Ticket and Technical Problem Are Separate Domains

- Status: Accepted
- Date: 2026-09-08

## Context

One software defect can generate reports from many customers. Treating every ticket as a unique engineering bug duplicates work and makes impact hard to measure.

## Decision

A future `Ticket` represents a support relationship/need. A future `TechnicalProblem` represents an engineering defect or incident. They will be related many-to-many.

No Ticket or TechnicalProblem model is created in Prompt 01.

## Consequences

- support status can stay understandable without mirroring the engineering workflow;
- engineering can consolidate impact across customers;
- escalation needs explicit linking/search rather than automatic bug creation.
