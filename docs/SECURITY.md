# Security

## Phase 1 Status

Phase 1 is a foundation release with a public health endpoint and no business
data or authentication flow. All other request paths are denied by default until
authentication is implemented in Phase 3. Security controls that depend on tenant
tables or user accounts are defined here and enforced in the phase that introduces
them.

## Password Hashing

- User passwords are never stored in plaintext.
- Phase 3 will use BCrypt (Spring Security `PasswordEncoder`) or Argon2.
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
- PostgreSQL Row-Level Security is mandatory for tenant-owned tables:
  - `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
  - Policy based on `current_setting('app.tenant_id', true)`.
  - Tenant context set with transaction-local
    `set_config('app.tenant_id', ?, true)`.
  - The runtime application role is `NOSUPERUSER` and `NOBYPASSRLS`.
- Cross-tenant isolation tests are required for every module before it is
  considered complete.
- Phase 1 has no tenant tables; these controls become active with the first
  tenant table in Phase 2.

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

- `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` are required backend environment
  variables. Startup fails fast with a message listing any missing variable;
  there are no credential fallbacks.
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
