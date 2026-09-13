# ADR-007 — Invitation Flow Without E-mail Integration

- Status: Accepted
- Date: 2026-09-11

## Context

Internal user onboarding is required before e-mail integration exists.

## Decision

Administrators create `WorkspaceInvitation` records containing only a hash of a random invitation token. The raw token is returned once as an activation URL for manual sharing and is never persisted or written to audit data.

New identities provide name/password during acceptance. If the invited e-mail already belongs to an active SupportHub identity, the user must authenticate with that identity before accepting the invitation; token possession alone cannot reset or take over an existing account.

Invitations expire, can be revoked, and are single-use.

## Consequences

- administrators must copy/share activation URLs manually for now;
- e-mail delivery can be added later without changing invitation validation semantics;
- existing users can join additional workspaces without duplicated `User` records.
