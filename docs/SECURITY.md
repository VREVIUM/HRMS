# Security

## Phase 2 Status

Phase 2 introduces tenant registration (`POST /api/v1/auth/register`),
BCrypt(12) password hashing on tenant-admin creation, the `vrevium_runtime`
NOBYPASSRLS role, and RLS on every tenant-owned table. Login, JWT, refresh
tokens, and email verification are Phase 3.

## Password Hashing

- User passwords are never stored in plaintext.
- BCrypt(12) is wired in Phase 2 for record creation (tenant admin password
  during registration via `PasswordEncoder.encode`). Validation flow
  (`PasswordEncoder.matches`) is Phase 3.
- Password hashes are never logged or returned by an API.
- Password policy and reset flows are part of Phase 3.

## CSRF

CSRF protection is intentionally disabled because authentication will be
bearer-token (JWT) only and sessions are stateless; revisit if cookie-based
refresh tokens are introduced in Phase 3.

## JWT Authentication (Planned)

- Short-lived JWT access tokens and rotating refresh tokens are planned for
  Phase 3.
- Refresh tokens are stored hashed and can be revoked.
- Tokens and secrets are never logged.
- JWT signing keys come from environment/secret storage, never source control.

## Tenant Identity and Isolation

- `tenant_id` is derived only from authenticated server-side identity.
- Client-supplied `tenant_id`, `user_id`, `role_id`, or `employee_id` values are
  never trusted without authorization checks.
- Every tenant-owned query is scoped to the authenticated tenant.
- Tenant-scoped unique keys and composite foreign keys include `tenant_id`.
- PostgreSQL Row-Level Security is active on all tenant-owned tables (Phase 2):
  - `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on
    `tenant_users`, `tenant_status_history`, `iam_user_role_assignments`.
  - Policy based on `current_setting('app.tenant_id', true)`.
  - Tenant context set with transaction-local
    `set_config('app.tenant_id', ?, true)` per transaction.
  - The runtime application role `vrevium_runtime` is `NOSUPERUSER` and
    `NOBYPASSRLS`.
- Cross-tenant isolation tests are required for every module before it is
  considered complete.

## Database Roles

Phase 2 enforces a strict credential split between two PostgreSQL roles:

- **`vrevium_app`** — Flyway migration owner. Creates schemas, tables, roles,
  grants privileges. Used only at startup for migrations. Has full DDL rights.
- **`vrevium_runtime`** — Application runtime role. `NOSUPERUSER NOBYPASSRLS
  NOCREATEDB NOCREATEROLE`. Used by the Spring Boot application for all
  runtime queries. **Cannot bypass RLS.**

**Why the split exists:** If the application connected as `vrevium_app` (a
superuser-equivalent role), RLS policies would be silently bypassed because
`BYPASSRLS` is the default for superusers and role owners. By forcing the
runtime connection through `vrevium_runtime` with `NOBYPASSRLS`, RLS is
guaranteed to apply to every query. The migration role is never used for
application traffic.

Five environment variables are required (validated at startup):

| Variable | Role | Purpose |
|----------|------|---------|
| `DB_URL` | both | JDBC connection URL |
| `DB_USERNAME` | `vrevium_app` | Migration owner username |
| `DB_PASSWORD` | `vrevium_app` | Migration owner password |
| `APP_DB_RUNTIME_USERNAME` | `vrevium_runtime` | Runtime role username |
| `APP_DB_RUNTIME_PASSWORD` | `vrevium_runtime` | Runtime role password |

## Platform Admin Seed Guard

On `prod` profile, `PlatformAdminSeedGuard` runs at startup and **refuses to
start the application** if the seeded platform admin (inserted by migration V4)
still has `password_hash = 'CHANGE_ME_AT_RUNTIME'`. This ensures the default
platform admin password is rotated before any production deployment. The guard
is a `CommandLineRunner` that checks `sys_platform_users` and throws an
`IllegalStateException` if the placeholder hash is detected.

## Dev/Test-Only Tenant Header

`TenantContextFilter` accepts an `X-Tenant-ID` header **only when**
`app.tenant.test-header.enabled=true` (active in `dev` and `test` profiles
only). This allows manual testing of tenant-scoped endpoints without a full
authentication flow. The header is **rejected in `prod`** — the filter throws
`401` if the header is present when the flag is false. Production tenant
context is derived exclusively from authenticated identity (Phase 3).

## Input Validation and Error Handling

- Backend request DTOs use Jakarta Validation.
- Frontend forms use React Hook Form with Zod.
- Errors are returned as `code`, `message`, and `correlationId` without stack
  traces or sensitive values.
- Correlation IDs support diagnosis without exposing internals.

## SQL Injection

- Spring Data JPA / Hibernate parameterized queries are used.
- Raw SQL with string concatenation is prohibited.

## CORS

- CORS is restricted to explicitly configured origins.
- Local development allows `http://localhost:5173` only.
- Production origins must be set through `CORS_ALLOWED_ORIGINS`; wildcard
  origins are not acceptable for production.

## Actuator and API Documentation Exposure

- The `dev` profile exposes `/actuator/health`, `/actuator/info`,
  `/v3/api-docs`, and `/swagger-ui` for local development.
- The `prod` profile exposes only `/actuator/health`. Springdoc API docs and
  Swagger UI are disabled, and their paths are denied by Spring Security.
- `/actuator/health` returns only `{"status":"UP"}` in both profiles; health
  details are not exposed publicly.
- `app.security.public-api-docs` drives the Spring Security allowlist so the
  same configuration class is safe in both profiles.

## Secrets

- Five variables are required backend environment variables:
  `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `APP_DB_RUNTIME_USERNAME`,
  `APP_DB_RUNTIME_PASSWORD`. Startup fails fast with a message listing every
  missing variable; there are no credential fallbacks.
- Database passwords and future JWT secrets are supplied through environment
  variables or local `.env` files.
- `.env` files are ignored by Git.
- Secrets are never committed, logged, or exposed to the frontend. Frontend
  environment variables must not contain database or JWT secrets.

## Transport and Production Hardening

- Development uses HTTP on localhost.
- Production requires HTTPS.
- Phase 9 covers secure headers, rate limiting, dependency scanning, least
  privilege, encryption at rest/in transit, and production security testing.

## Audit Logging (Planned)

- Security-relevant actions will be recorded in `VRMHR_AUDIT`.
- Audit records are append-only and not editable through tenant interfaces.
- Audit metadata must not contain unnecessary sensitive data.

## Security Rules

1. Never trust client-supplied tenant or identity identifiers.
2. Never log passwords, tokens, or unnecessary personal data.
3. Never commit secrets or `.env` files.
4. Always use parameterized queries.
5. Always validate input on the backend.
6. Always scope tenant data to the authenticated tenant.
7. Always use DTOs rather than exposing JPA entities.
8. Always return errors without leaking internal details.
