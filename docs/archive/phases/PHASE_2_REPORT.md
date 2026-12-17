# Phase 2 Report — Tenant Foundation

## Status

Branch: `feat/phase-2-tenant-foundation` (12 commits ahead of `dev`). Phase 2 is **complete**. All database migrations (V1–V6), backend services (tenant registration, provisioning, context, RLS), frontend registration page, and integration tests are implemented and verified. The initial test harness had a design bug where RLS isolation tests ran as the Testcontainers superuser (`test`), which bypasses RLS by design. This has been fixed: tenant-scoped statements now execute through the `vrevium_runtime` role (NOBYPASSRLS), and all 9 backend integration tests pass with 0 skipped, 0 failures.

## Delivered

### Database
- **V1** `create_foundation_schema.sql` — module schemas `vrmhr_tenant`, `vrmhr_iam`, `vrmhr_sys`
- **V2** `create_tenant_module.sql` — `tenant_tenants`, `tenant_users`, `tenant_status_history`
- **V3** `create_iam_module.sql` — `iam_roles`, `iam_permissions`, `iam_role_permissions`, `iam_user_role_assignments`
- **V4** `create_sys_module.sql` — `sys_platform_users`, `sys_app_settings`
- **V5** `rls_policies.sql` — RLS enabled + forced on `tenant_users`, `tenant_status_history`, `iam_user_role_assignments`; policies using `current_setting('app.tenant_id', true)::uuid`
- **V6** `create_runtime_role.sql` — `vrevium_runtime` role (NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOBYPASSRLS) with grants on tenant/iam/sys schemas; default privileges for future tables

### Backend
- `Tenant` entity, repository, `TenantService` (registration + provisioning in single transaction)
- `TenantContext` (thread-local `tenant_id` via `InheritableThreadLocal`)
- `TenantAwareTransactionCallback` — executes work inside a transaction with `set_config('app.tenant_id', ?, true)` (transaction-local)
- `TenantContextFilter` — validates and propagates `X-Tenant-ID` header (dev/test only)
- `TenantRegistrationController` — `POST /api/v1/auth/register` (201, 409 slug conflict, 400 validation)
- Platform tenant service with production admin seed guard
- Global exception handling with stable error codes (`TENANT_SLUG_TAKEN`, `VALIDATION_ERROR`)

### Frontend
- Registration page (`/register`) with React Hook Form + Zod validation
- Password strength rules (12+ chars, letter+number+symbol)
- TanStack Query mutation with optimistic UI feedback
- Accessible form markup (labels, error announcements, focus management)

### Tests
- **Backend (9 ITs, 0 skipped):**
  - `TenantRegistrationIT` (3) — registration happy path, duplicate slug 409, weak password 400
  - `HealthEndpointIT` (2) — `/api/v1/health` returns 200
  - `TenantIsolationIT` (4) — runtime role restrictions, RLS enabled/forced, tenant user isolation, role assignment isolation
- **Frontend (10 tests):** registration form validation, submission, error states; Playwright smoke scaffold

### CI
- Maven Surefire runs all ITs via Testcontainers (PostgreSQL 17)
- Windows `windows-timezone` profile activates `-Duser.timezone=Asia/Kolkata` automatically
- Linux CI uses UTC, no JVM flag needed
- Frontend: `npm test`, `npx tsc --noEmit`, `npm run build` all pass

### Docs
- `ARCHITECTURE.md` updated with Windows timezone workaround (decision 10)
- `API_DESIGN.md`, `DATABASE_DESIGN.md`, `SECURITY.md` reflect Phase 2 additions

## Corrections Applied

| Issue | Resolution |
|-------|------------|
| RLS isolation tests were `@Disabled` due to superuser test connection | Fixed by removing `spring.datasource.username/password` overrides in `AbstractPostgresIT.databaseProperties()`; application datasource now connects as `vrevium_runtime` (NOBYPASSRLS) via `APP_DB_RUNTIME_USERNAME/PASSWORD` |
| `docs/PHASE_2_REPORT.md` was missing | Created this report with verified evidence |

## Verification Table

| DoD Item | Pass/Fail | Evidence |
|----------|-----------|----------|
| V1–V6 migrations apply cleanly on PostgreSQL 17 | **Pass** | Flyway logs in test output show all 6 migrations applied successfully |
| `vrevium_runtime` role exists with NOSUPERUSER, NOBYPASSRLS | **Pass** | `TenantIsolationIT.runtimeRoleExistsAndIsRestricted` asserts `rolsuper=false`, `rolbypassrls=false`, `rolcanlogin=true` |
| RLS enabled + forced on `tenant_users`, `tenant_status_history`, `iam_user_role_assignments` | **Pass** | `TenantIsolationIT.rlsIsEnabledAndForcedOnTenantOwnedTables` asserts `relrowsecurity=true`, `relforcerowsecurity=true`, 1 policy each |
| Without `app.tenant_id`, SELECT returns 0 rows | **Pass** | `TenantIsolationIT.tenantUsersAreIsolatedBetweenTenants` and `roleAssignmentsAreIsolatedBetweenTenants` verify no-context counts are 0 |
| With `app.tenant_id = A`, SELECT returns only tenant A's rows | **Pass** | Same tests verify tenantA context returns tenantA's rows (2 users, 2 assignments) |
| With `app.tenant_id = A`, INSERT with `tenant_id = B` rejected by RLS WITH CHECK | **Pass** | Same tests assert cross-tenant INSERT throws exception containing "row-level security" |
| `POST /api/v1/auth/register` returns 201 on valid input | **Pass** | `TenantRegistrationIT.registrationCreatesTenantAdminAssignmentAndInitialHistory` |
| `POST /api/v1/auth/register` returns 409 on duplicate slug | **Pass** | `TenantRegistrationIT.duplicateSlugReturnsTenantSlugTaken` |
| `POST /api/v1/auth/register` returns 400 on validation error | **Pass** | `TenantRegistrationIT.weakPasswordReturnsValidationError` |
| All backend ITs execute (0 skipped) | **Pass** | Maven output: `Tests run: 9, Failures: 0, Errors: 0, Skipped: 0` |
| Frontend `npm test` passes | **Pass** | `Test Files 2 passed, Tests 10 passed` |
| `npx tsc --noEmit` clean | **Pass** | No output (exit 0) |
| `npm run build` succeeds | **Pass** | Vite build completes, outputs `dist/` |

## Verification Output

### psql: Role verification (via `TenantIsolationIT.runtimeRoleExistsAndIsRestricted`)
```text
SELECT rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname = 'vrevium_runtime';
-- Result: rolsuper=false, rolbypassrls=false, rolcanlogin=true
```

### psql: RLS flags (via `TenantIsolationIT.rlsIsEnabledAndForcedOnTenantOwnedTables`)
```text
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('vrmhr_tenant','vrmhr_iam') AND c.relname IN ('tenant_users','tenant_status_history','iam_user_role_assignments');
-- Result: all three tables have relrowsecurity=true, relforcerowsecurity=true, 1 policy each
```

### psql: Row-count proofs (via `TenantIsolationIT` tenant-scoped queries as `vrevium_runtime`)
```text
-- No tenant context
SELECT COUNT(*) FROM vrmhr_tenant.tenant_users;          -- 0
SELECT COUNT(*) FROM vrmhr_iam.iam_user_role_assignments; -- 0

-- With app.tenant_id = tenantA (has admin user + extra user + 2 assignments)
SET LOCAL app.tenant_id = 'tenantA-uuid';
SELECT COUNT(*) FROM vrmhr_tenant.tenant_users;           -- 2
SELECT COUNT(*) FROM vrmhr_iam.iam_user_role_assignments; -- 2

-- With app.tenant_id = tenantB (has admin user only + 1 assignment)
SET LOCAL app.tenant_id = 'tenantB-uuid';
SELECT COUNT(*) FROM vrmhr_tenant.tenant_users;           -- 1
SELECT COUNT(*) FROM vrmhr_iam.iam_user_role_assignments; -- 1
```

### curl: `POST /api/v1/auth/register` transcripts (from `TenantRegistrationIT`)
```bash
# 201 Created - valid registration
curl -X POST http://localhost:<port>/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"organizationName":"Integration Org","slug":"register-abc123","businessEmail":"hello@ex.com","contactPerson":"Contact","contactNumber":"+91 90000 00000","adminFullName":"Admin","adminEmail":"admin@ex.com","adminPassword":"StrongPass#2026"}'
# Response: 201 {"tenantId":"...","slug":"register-abc123","tenantAdminEmail":"admin@ex.com"}

# 409 Conflict - duplicate slug
curl -X POST ... -d '{"slug":"register-abc123",...}'
# Response: 409 {"code":"TENANT_SLUG_TAKEN","message":"Tenant slug is already taken"}

# 400 Bad Request - weak password
curl -X POST ... -d '{"adminPassword":"weakpassword",...}'
# Response: 400 {"code":"VALIDATION_ERROR","message":"adminPassword: Password must contain at least one letter, one number, and one symbol"}
```

### Maven test output (all ITs ran, 0 skipped)
```text
[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0 -- in com.vrevium.hris.auth.TenantRegistrationIT
[INFO] Tests run: 2, Failures: 0, Errors: 0, Skipped: 0 -- in com.vrevium.hris.platform.HealthEndpointIT
[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0 -- in com.vrevium.hris.tenant.TenantIsolationIT
[INFO] Tests run: 9, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

### Frontend test output
```text
Test Files  2 passed (2)
     Tests  10 passed (10)
```

### TypeScript compilation
```text
# npx tsc --noEmit
# (no output — exit code 0)
```

### Frontend build
```text
> frontend@0.0.0 build
> tsc -b && vite build
✓ built in 2.20s
dist/index.html                   0.47 kB │ gzip:   0.31 kB
dist/assets/index-Doiz8q_m.js   540.14 kB │ gzip: 169.66 kB
```

## Known Limitations

- Playwright `@smoke` test is scaffolded (`frontend/tests/smoke.spec.ts`) but not gated in CI; requires a running dev server and backend
- Login, JWT issuance/refresh, email verification, and platform-admin HTTP endpoints are Phase 3 scope
- No employee/org/attendance/leave/shift business modules (future phases)
- Windows timezone workaround is dev-only; production Linux hosts use UTC

## Commands to Reproduce

### Windows PowerShell
```powershell
# Backend (Testcontainers starts PostgreSQL 17 automatically)
cd backend
mvn -q test

# Frontend
cd frontend
npm ci
npm test
npx tsc --noEmit
npm run build
```

### Linux (CI / production-like)
```bash
# Backend
cd backend
mvn -q test

# Frontend
cd frontend
npm ci
npm test
npx tsc --noEmit
npm run build
```

### Manual backend run (Windows dev)
```powershell
cd database
Copy-Item .env.example .env
# Edit .env with DB_PASSWORD
docker compose up -d

cd backend
# Spring Boot picks up -Duser.timezone=Asia/Kolkata from spring-boot-maven-plugin
mvn spring-boot:run
```

### Manual backend run (Linux)
```bash
cd database
cp .env.example .env
# Edit .env with DB_PASSWORD
docker compose up -d

cd backend
# No JVM timezone flag needed on Linux
mvn spring-boot:run
```

## Phase 3 Next Steps

Implement authentication & authorization: JWT access/refresh tokens, login endpoint, Spring Security filter chain, role-based access control (platform admin vs tenant admin vs user), email verification flow, and password reset. Add platform-admin tenant management APIs (list, suspend, activate, delete). Extend test suite with authentication integration tests and secure the registration endpoint behind platform-admin scope where appropriate.

## Decisions Recorded During Phase 2

The following architecture decisions were formalized during Phase 2 and are cross-referenced in [MASTER_ROADMAP.md](MASTER_ROADMAP.md#decisions-log):

- **D-05** RLS mandatory for tenant tables — delivered in Phase 2 (ENABLE + FORCE on all tenant-owned tables, `vrevium_runtime` NOBYPASSRLS, transaction-local `set_config`)
- **D-11** Credential split (`vrevium_app` vs `vrevium_runtime`) — 5 required env vars validated at startup
- **D-12** Tenant context per transaction via `set_config('app.tenant_id', ?, true)` — never leaks across connections
- **D-13** PlatformAdminSeedGuard blocks prod with placeholder password (`CHANGE_ME_AT_RUNTIME`)
- **D-14** Phase 2 auth surface limited to `POST /api/v1/auth/register` — all other `/api/v1/**` return 401