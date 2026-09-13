# ADR-005 — Server-side Opaque Sessions

- Status: Accepted
- Date: 2026-09-11

## Context

The web application needs durable authentication, immediate revocation and role/workspace changes that take effect without forcing a new login. Storing bearer JWTs in browser storage would enlarge the impact of XSS and makes immediate server-side revocation more complicated.

## Decision

Use an opaque random session token in an `HttpOnly` cookie. Only a SHA-256 hash of that high-entropy token is persisted in `Session`. The session row stores expiry, revocation and active workspace. Passwords are independently protected with versioned `scrypt`; SHA-256 is used only for random opaque tokens.

Cookies use `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` in production. CORS accepts only `WEB_ORIGIN` with credentials. Mutating requests reject a conflicting `Origin` header.

## Alternatives

- stateless JWT bearer token in local/session storage;
- JWT in cookie with server-side denylist;
- external OIDC provider from the first internal deployment.

## Consequences

- logout and administrative access changes can invalidate future use immediately;
- every authenticated request performs a small database lookup;
- a distributed deployment can keep the same data model because session state already lives in PostgreSQL;
- OIDC/SSO can replace the credential entry point later without changing the workspace authorization model.
