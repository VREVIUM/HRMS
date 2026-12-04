# Master Roadmap

## Purpose

This document is the single source of truth for Vrevium HRIS phase progress,
architecture decisions, and outstanding work. It consolidates information from
phase reports, architecture docs, and the product specification (README.md) into
a living reference for the team and future contributors.

## Current State

**Branch:** `feat/phase-3-auth` (Phase 3 implemented; final documentation sync)
**Last completed phase:** Phase 3 — Authentication and Authorization
**Active work:** Documentation sync and commit
**Next phase:** Phase 4 — Organization and Core HR

## Phase Progress

| Phase | Name | Status | Branch | Key Deliverables |
|-------|------|--------|--------|------------------|
| 1 | Project Foundation | ✅ Done | `feat/phase-1-foundation` | Git repo, React/Vite frontend, Spring Boot backend, PostgreSQL 17 Docker Compose, Flyway, health endpoint, global exception handling, initial docs |
| 2 | SaaS Multi-Tenant Foundation | ✅ Done | `feat/phase-2-tenant-foundation` | Tenant registration (POST /api/v1/auth/register), provisioning, tenant context, RLS (ENABLE+FORCE), `vrevium_runtime` role, credential split, PlatformAdminSeedGuard, BCrypt(12), dev/test X-Tenant-ID header, 9 backend ITs + 10 frontend tests passing |
| 3 | Authentication and Authorization | ✅ Done | `feat/phase-3-auth` | Login, HS256 JWT access tokens, rotating refresh cookies with theft detection, Spring Security filter chain, RBAC, email verification, password reset, platform tenant list/suspend/activate, 23 backend tests + 26 frontend tests |
| 4 | Organization and Core HR | 📋 Planned | — | Organization profile, departments, designations, branches, work locations, employee CRUD, employee code uniqueness, reporting managers |
| 5 | Shift Management | 📋 Planned | — | Shift CRUD, working days, weekly offs, grace period, break duration, overnight shifts, effective-dated assignments, overlap validation |
| 6 | Attendance Management | 📋 Planned | — | Check-in/out, daily records, monthly summary, late/early identification, corrections, regularization requests, period locking, overnight shift support |
| 7 | Leave Management | 📋 Planned | — | Leave types, policies, entitlement, balances, ledger, application, approval (manager + optional HR), cancellation, holiday calendar, carry-forward rules |
| 8 | Dashboards and Final Integration | 📋 Planned | — | Tenant admin dashboard, HR dashboard, manager dashboard, employee dashboard, attendance/leave summaries, pending approvals, recent activity, responsive UI |
| 9 | Security and Production Readiness | 📋 Planned | — | Security testing, tenant isolation testing, API validation, DB backup procedures, logging, monitoring, production config, deployment docs, recovery procedures |

## Per-Phase Summary

### Phase 1 — Project Foundation (Delivered)

- Initialized Git repository with conventional commits
- Spring Boot 3.x (Java 21) backend with Maven
- React 18 + TypeScript + Vite frontend with Tailwind CSS
- PostgreSQL 17 via Docker Compose (locked version)
- Flyway migration `V1__create_foundation_schema.sql` creating 11 module schemas
- Health endpoint `GET /api/v1/health` + Actuator `/actuator/health`
- Global exception handling with stable error shape (`code`, `message`, `correlationId`)
- CORS restricted to `http://localhost:5173` (configurable)
- OpenAPI/Swagger UI in `dev` profile only
- Documentation: README.md (PRD), ARCHITECTURE.md, DATABASE_DESIGN.md, API_DESIGN.md, SECURITY.md, PHASE_1_REPORT.md

### Phase 2 — SaaS Multi-Tenant Foundation (Delivered)

- **Database (V2–V6):** `tenant_tenants`, `tenant_users`, `tenant_status_history` (append-only trigger); `iam_roles`, `iam_permissions`, `iam_role_permissions`, `iam_user_role_assignments`; `sys_platform_users`, `sys_app_settings`; RLS ENABLE+FORCE on 3 tenant-owned tables; `vrevium_runtime` role (NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE) with grants and default privileges
- **Backend:** `TenantRegistrationController` (POST /api/v1/auth/register, 201/409/400), `TenantService` (registration + provisioning in single transaction), `TenantContext` (InheritableThreadLocal), `TenantContextFilter` (dev/test X-Tenant-ID header), `TenantAwareTransactionCallback` (set_config per transaction), `PlatformTenantService`, `PlatformAdminSeedGuard`, `DatabaseConfig`, `DatabaseStartupDiagnostics` (fail-fast on 5 env vars)
- **Frontend:** `/register` page with React Hook Form + Zod (password: 12+ chars, letter+number+symbol), TanStack Query mutation, accessible markup
- **Tests:** 9 backend ITs (3 registration, 2 health, 4 isolation) — 0 skipped; 10 frontend tests; Playwright smoke scaffold (not CI-gated)
- **CI:** Maven Surefire + Testcontainers (PostgreSQL 17); Windows `windows-timezone` profile auto-activates `-Duser.timezone=Asia/Kolkata`; Linux uses UTC
- **Docs updated:** ARCHITECTURE.md (package layout, tenant strategy, RLS, credential split, tenant context, commands, decisions D-11–D-14), DATABASE_DESIGN.md (Phase 2 delivered section with table inventory, RLS classification, append-only trigger, seeded data, runtime role), SECURITY.md (Phase 2 status, BCrypt(12), database roles, seed guard, dev/test header), API_DESIGN.md (Phase 2 endpoints, Phase 2 scope), PHASE_2_REPORT.md (evidence, verification table, curl transcripts)

### Phase 3 — Authentication and Authorization (Delivered)

- **Database (V7–V8):** `auth_refresh_tokens`, `auth_email_verifications`, `auth_password_resets` (ENABLE + FORCE RLS), `auth_login_attempts` (pre-auth audit, no RLS), four `SECURITY DEFINER` pre-auth lookup functions owned by `vrevium_auth_lookup` (`NOLOGIN ... BYPASSRLS`), runtime grants, and `AUTH_*` permission seeds for tenant roles
- **Backend:** `SecurityConfig` stateless chain, `JwtService` (HS256, 15-min access), `JwtAuthenticationFilter`, `TenantHeaderRejectionFilter`, rewritten `TenantContextFilter`, `TokenHasher` (SHA-256), `AuthService` (login, refresh rotation/theft detection, logout, me, verify, forgot/reset), `AuthLoginAttemptService` (5 failures/15 min → 30-min lock, 423), `PasswordPolicy`, `EmailService` (logging/SMTP), `AuthController`, `DevEmailCaptureController`, `PlatformTenantController`, `PlatformAdminPasswordBootstrap`
- **Frontend:** in-memory access token store, axios refresh interceptor with shared promise, `AuthContext` session bootstrap, `ProtectedRoute`, login/forgot/reset/verify pages, auth-aware `DashboardLayout`, dashboard home, platform tenant registry page
- **Tests:** 23 backend tests (11 auth flow, 3 registration, 2 health, 3 tenant-header filter, 4 isolation) — 0 skipped; 26 frontend Vitest tests across 7 files; Playwright login `@smoke` local-only
- **CI:** backend env supplies `JWT_SECRET` and `APP_PLATFORM_ADMIN_PASSWORD`; frontend `npm test`, `npx tsc --noEmit`, `npm run build`
- **Docs updated:** API_DESIGN.md (Phase 3 endpoints), ARCHITECTURE.md (package layout, auth flow, RLS/lookup role, decisions D-15–D-20), DATABASE_DESIGN.md (Phase 3 tables, token storage, lookup functions, grants, permission seeds), SECURITY.md (JWT, refresh rotation, lockout, email/reset, roles, secrets), PHASE_3_REPORT.md (evidence, verification, decisions), MASTER_ROADMAP.md

### Phase 4 — Organization and Core HR (Planned)

Organization profile, departments, designations, branches, work locations, employee CRUD with tenant-scoped unique codes, reporting managers, employment types/statuses.

### Phase 5 — Shift Management (Planned)

Shift CRUD, working days, weekly offs, grace period, break duration, overnight shifts, effective-dated assignments, overlap validation, historical assignment preservation.

### Phase 6 — Attendance Management (Planned)

Check-in/out, daily records, monthly summary, late/early identification, corrections, regularization requests, period locking, overnight shift support, configurable tenant policies.

### Phase 7 — Leave Management (Planned)

Leave types, policies, entitlement, balances, transactional ledger, application, approval (manager + optional HR), cancellation, holiday calendar, carry-forward rules, negative balance prevention.

### Phase 8 — Dashboards and Final Integration (Planned)

Tenant admin, HR, manager, employee dashboards with tenant-scoped statistics, permission-aware data, responsive UI, cross-module integration.

### Phase 9 — Security and Production Readiness (Planned)

Security testing, tenant isolation testing, API validation, DB backup/restore procedures, logging, monitoring, production configuration, deployment documentation, recovery procedures.

## Decisions Log

| ID | Decision | Phase | Status |
|----|----------|-------|--------|
| D-01 | PostgreSQL 17 locked; Flyway compatibility via `flyway-database-postgresql` | 1 | ✅ |
| D-02 | Flyway only migration mechanism; no `DatabaseInitializer`, no `ddl-auto` | 1 | ✅ |
| D-03 | Schema-per-module, tenant-per-row (shared schema, `tenant_id` isolation) | 1 | ✅ |
| D-04 | Shared schema over schema-per-tenant | 1 | ✅ |
| D-05 | RLS mandatory for tenant tables — delivered in Phase 2 | 2 | ✅ |
| D-06 | No servlet context path; `/api/v1` base keeps Actuator/OpenAPI at root | 1 | ✅ |
| D-07 | CORS restricted; dev origin `http://localhost:5173`, configurable | 1 | ✅ |
| D-08 | No business modules in Phase 1 | 1 | ✅ |
| D-09 | Application timezone `Asia/Kolkata` per layer; pgjdbc URL `TimeZone=Asia/Kolkata` | 1 | ✅ |
| D-10 | Windows JVM timezone workaround via `windows-timezone` Maven profile + `spring-boot-maven-plugin` | 1 | ✅ |
| D-11 | Credential split: `vrevium_app` (migrations) vs `vrevium_runtime` (app, NOBYPASSRLS); 5 env vars | 2 | ✅ |
| D-12 | Tenant context per transaction via `set_config('app.tenant_id', ?, true)` | 2 | ✅ |
| D-13 | PlatformAdminSeedGuard blocks prod with placeholder password | 2 | ✅ |
| D-14 | Phase 2 auth surface limited to `POST /api/v1/auth.register`; all else 401 | 2 | ✅ |
| D-15 | HS256 JWT access tokens (15 min) + opaque rotating refresh tokens (7 days) in `HttpOnly; SameSite=Strict; Path=/api/v1/auth` cookie; `Secure` in prod; access token in memory only | 3 | ✅ |
| D-16 | Refresh tokens stored SHA-256-hashed; rotation on every refresh; reuse of revoked/rotated token revokes the whole family | 3 | ✅ |
| D-17 | Login lockout keyed by normalized email: 5 failures in 15 min → 30-min lock, HTTP 423; IP recorded for audit only | 3 | ✅ |
| D-18 | JWT `tenant_id` is the only production tenant source; `X-Tenant-ID`/`X-Test-Tenant-Id` dev/test only; prod rejects with 400; platform APIs use `@PreAuthorize("hasRole('PLATFORM_ADMIN')")` | 3 | ✅ |
| D-19 | Email verification 24 h, password reset 60 min, both single-use; reset revokes refresh tokens; forgot-password always 202 | 3 | ✅ |
| D-20 | Four narrow `SECURITY DEFINER` pre-auth lookup functions owned by `NOLOGIN ... BYPASSRLS` role `vrevium_auth_lookup`; runtime has EXECUTE only; PUBLIC revoked | 3 | ✅ |

## Outstanding / Deferred

### Phase 1 Carry-over
- None

### Phase 2 Carry-over
- **Playwright `@smoke` tests are local-only** — `frontend/e2e/login-smoke.spec.ts` and `registration-smoke.spec.ts` require a running dev server and backend; they are not CI-gated.
- **`X-Tenant-ID` header blocked outside dev/test** — enforced by `app.tenant.test-header.enabled`; prod rejects either tenant header with `400 TENANT_HEADER_NOT_ALLOWED`.

### Phase 3 Carry-over
- **Platform admins have no refresh token** — their 15-minute access token requires re-login. This is by design because platform users have no `tenant_users` row.
- **Login email is treated as globally unique** — `fn_lookup_login_user` deterministically selects the earliest-created active, non-deleted tenant user for an email. Multi-tenant membership per email is deferred.
- **Public tenant self-registration remains enabled** — registration is still `POST /api/v1/auth/register`; platform-admin-gated provisioning is deferred.
- **Tenant delete is not implemented** — platform administration currently supports list, suspend, and activate only.
- **Production email delivery requires SMTP configuration** — dev/test use the logging provider and the local capture endpoint.

## Documentation Index

| Document | Purpose | Last Sync |
|----------|---------|-----------|
| README.md | Product requirements (PRD) — **do not modify** | Phase 0 |
| ARCHITECTURE.md | System shape, package layout, tenant strategy, RLS, auth flow, commands, decisions | Phase 3 |
| DATABASE_DESIGN.md | Schemas, tables, columns, constraints, RLS classification, auth tables, runtime role, time handling | Phase 3 |
| API_DESIGN.md | Base URL, endpoints per phase, auth surface, error shape, scope | Phase 3 |
| SECURITY.md | Password hashing, JWT, refresh rotation, lockout, tenant isolation, DB roles, secrets | Phase 3 |
| PHASE_1_REPORT.md | Historical evidence — **do not modify** | Phase 1 |
| PHASE_2_REPORT.md | Historical evidence + decisions recorded during Phase 2 | Phase 2 |
| PHASE_3_REPORT.md | Phase 3 evidence, verification, decisions, and known limitations | Phase 3 |
| MASTER_ROADMAP.md | This file — phase progress, decisions log, outstanding work | Phase 3 |

## Phase Close Checklist

Before marking a phase complete, verify:

- [ ] All migrations apply cleanly on PostgreSQL 17 (Flyway)
- [ ] Backend integration tests pass (0 skipped, 0 failures)
- [ ] Frontend unit tests + TypeScript compilation + build pass
- [ ] Cross-tenant isolation tests prove RLS + runtime role enforcement
- [ ] Documentation updated: ARCHITECTURE.md, DATABASE_DESIGN.md, API_DESIGN.md, SECURITY.md, PHASE_N_REPORT.md, MASTER_ROADMAP.md
- [ ] No `@Disabled` tests in backend IT suite
- [ ] No stale phrases in docs (e.g., "Phase 1 has no tenant", "options=-c TimeZone", "Phase 3 will use BCrypt")
- [ ] README.md unchanged (git diff empty)
- [ ] No source code, migration, or test files modified during documentation sync
- [ ] Commit messages follow conventional format: `docs(<area>): <description>`
- [ ] Branch pushed; PR opened against `dev` (not `main`)