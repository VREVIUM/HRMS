# Phase 3 Report — Authentication and Authorization

## Status

Branch: `feat/phase-3-auth`. Phase 3 is **complete**. The database migrations
(V7–V8), JWT security infrastructure, authentication services, auth and
platform controllers, frontend session handling and auth screens, backend and
frontend tests, CI environment, and documentation sync are implemented and
verified.

The final verification run reports **23 backend tests (0 skipped, 0 failures)**
and **26 frontend Vitest tests across 7 files (0 failures)**. TypeScript
type-check, lint, and the production build pass. The local Playwright login
smoke flow passes end-to-end against the dev profile.

## Delivered

### Database

- **V7** `create_auth_module.sql`
  - `vrmhr_auth.auth_refresh_tokens` — hashed refresh tokens, expiry,
    revocation, rotation linkage, user agent/IP audit, mandatory common
    columns.
  - `vrmhr_auth.auth_email_verifications` — hashed verification tokens,
    expiry, `verified_at`.
  - `vrmhr_auth.auth_password_resets` — hashed reset tokens, expiry,
    `used_at`.
  - `vrmhr_auth.auth_login_attempts` — pre-authentication audit/rate-limit
    rows; intentionally not tenant-scoped and not RLS-protected.
  - `ENABLE` + `FORCE ROW LEVEL SECURITY` on the three tenant-owned auth
    tables with `NULLIF(current_setting('app.tenant_id', true), '')::uuid`
    policies.
  - Four narrow `SECURITY DEFINER` lookup functions for login, refresh, email
    verification, and password reset.
  - `vrevium_auth_lookup` role (`NOLOGIN`, `NOSUPERUSER`, `NOCREATEDB`,
    `NOCREATEROLE`, `BYPASSRLS`) owning those functions.
  - Five `AUTH_*` permissions assigned to `TENANT_ADMIN`, `HR_ADMIN`,
    `MANAGER`, and `EMPLOYEE`; `PLATFORM_ADMIN` receives none.
- **V8** `platform_admin_grants.sql`
  - `vrmhr_auth` schema usage, table/sequence grants, and default privileges
    for `vrevium_runtime`.
  - `PUBLIC` execute revoked on the lookup functions; `vrevium_runtime`
    receives `EXECUTE` only.
  - Runtime role remains `NOBYPASSRLS`.

### Backend

- **Security infrastructure**
  - `SecurityConfig`: stateless chain, public-path allowlist, method security,
    CORS with credentials, `401` entry point, dev/test vs prod filter wiring.
  - `JwtService`: HS256 signing, 15-minute access tokens, `SecureRandom`
    refresh-token generation, issuer validation, minimum 32-byte secret.
  - `JwtAuthenticationFilter`: validates bearer tokens, builds
    `AuthenticatedUser`, maps roles/permissions to authorities, opens tenant
    context from the `tenant_id` claim.
  - `TokenHasher`: deterministic SHA-256 hex for high-entropy tokens.
  - `TenantHeaderRejectionFilter`: production rejects `X-Tenant-ID` and
    `X-Test-Tenant-Id` with `400 TENANT_HEADER_NOT_ALLOWED`.
  - Rewritten `TenantContextFilter`: dev/test-only header support, never
    overrides an authenticated JWT tenant.
  - `StartupConfigValidator`: requires `JWT_SECRET` in addition to the five
    database variables.
- **Authentication**
  - `AuthService`: tenant and platform login, refresh rotation with theft
    detection, logout, `/me`, email verification, forgot/reset password.
  - `AuthLoginAttemptService`: five failures in 15 minutes lock the email for
    30 minutes; IPs are audit-only.
  - `PasswordPolicy`: 12–72 characters, letter + number + symbol.
  - `EmailService` with logging (dev/test) and SMTP (prod) implementations;
    `EmailCaptureService` for local tests.
  - `AuthController`: login/refresh/logout/me/verify/forgot/reset, refresh
    cookie construction and clearing.
  - `DevEmailCaptureController`: loopback-only, non-prod, capture-enabled.
- **Platform administration**
  - `PlatformTenantController`: `PLATFORM_ADMIN`-guarded list and status
    endpoints.
  - `PlatformTenantService`: suspend/activate with append-only status history.
  - `PlatformAdminPasswordBootstrap`: initializes the seeded platform admin
    password from `APP_PLATFORM_ADMIN_PASSWORD` before the seed guard runs.
  - `PlatformTenantSummary`, `PageResponse`, `TenantStatusUpdateRequest`.

### Frontend

- `tokenStore`: access token kept in memory only.
- `services/api.ts`: bearer injection, shared refresh promise, single retry,
  `auth:session-expired` event.
- `AuthContext`: session bootstrap via `/auth/me`, login/logout, StrictMode-safe
  shared bootstrap promise.
- `ProtectedRoute`: loading, anonymous redirect, authenticated render.
- Pages: login, registration, forgot password, reset password, verify email.
- Auth-aware `DashboardLayout` with platform navigation and logout.
- `DashboardHomePage` and `PlatformTenantsPage` (list, pagination,
  suspend/activate).
- Router restructured into public auth routes and protected dashboard routes.

### Tests

- **Backend (23 total, 0 skipped):**
  - `AuthFlowIT` (11): cookie/claim issuance, rotation and theft revocation,
    logout, invalid/expired tokens, lockout, verification, reset, platform
    RBAC and tenant status, header-vs-JWT tenant, auth-table RLS.
  - `TenantRegistrationIT` (3)
  - `HealthEndpointIT` (2)
  - `TenantHeaderRejectionFilterTest` (3)
  - `TenantIsolationIT` (4)
- **Frontend (26 tests, 7 files):** registration form, health, login page,
  protected route, reset page, verify page, auth context/session behavior.
- **Playwright (local only):** `frontend/e2e/login-smoke.spec.ts` covers the
  login form validation and the full register → verify → login → reload
  session-restore flow through the dev email capture endpoint.

### CI

`.github/workflows/ci.yml` supplies `JWT_SECRET` and
`APP_PLATFORM_ADMIN_PASSWORD` to the backend job in addition to the database
variables. The frontend job runs `npm test`, `npx tsc --noEmit`, and
`npm run build`. Playwright remains local-only and is not CI-gated.

### Docs

Updated `API_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`,
`SECURITY.md`, `MASTER_ROADMAP.md`, and added this report. `README.md`,
`docs/PHASE_1_REPORT.md`, and `docs/PHASE_2_REPORT.md` are unchanged.

## Corrections Applied During Phase 3

| Issue found | Resolution |
|-------------|------------|
| Login lock was initially keyed by email + IP, which allowed an attacker to reset the counter by changing IP | Lock is keyed by normalized email; IP is recorded for audit only. V7 index changed to `(email, attempted_at DESC)` and the local Flyway checksum was repaired after the edit |
| V7 granted the lookup role to hard-coded `vrevium_app` | Changed to `GRANT vrevium_auth_lookup TO CURRENT_USER` so migration works under any owner role |
| Refresh, verification, and reset did not re-check tenant suspension/deletion | All three now reject and revoke refresh tokens when the user or tenant is inactive/deleted/suspended |
| Platform admin login could attempt to set an empty refresh cookie | `AuthController` sets the cookie only when the service returns a raw refresh token |
| Method-security denials surfaced as generic 500s | `GlobalExceptionHandler` maps `AccessDeniedException` to `403 FORBIDDEN` and `AuthenticationException` to `401 UNAUTHORIZED` |
| Auth pages rendered only the layout shell | `AuthLayout` now renders `<Outlet />` (found by the Playwright smoke run) |
| Playwright used a nested label/input locator that does not match the markup | Switched to `getByLabel('Email')` / `getByLabel('Password')` and raised the flow timeout |
| React StrictMode could double-run session bootstrap | Shared module-level promise deduplicates the `/auth/me` bootstrap |
| Lint warnings in `VerifyEmailPage` and `AuthContext` | Missing-token state is initialized during render; the hook export is explicitly exempted from the fast-refresh warning |

## Verification Table

| DoD Item | Pass/Fail | Evidence |
|----------|-----------|----------|
| V1–V8 migrations apply cleanly on PostgreSQL 17 | **Pass** | Local `flyway_schema_history` shows V7 and V8 `success = t`; every Testcontainers IT starts from a fresh database and applies all migrations |
| Auth tenant tables have RLS ENABLE + FORCE | **Pass** | `psql`: `auth_refresh_tokens`, `auth_email_verifications`, `auth_password_resets` all `rls = t`, `force_rls = t` |
| `auth_login_attempts` is intentionally non-RLS | **Pass** | `psql`: `rls = f`, `force_rls = f`; documented as pre-auth audit data |
| Runtime role remains NOBYPASSRLS | **Pass** | `psql`: `vrevium_runtime` → `rolsuper = f`, `rolbypassrls = f`, `rolcanlogin = t` |
| Lookup role is NOLOGIN + BYPASSRLS and owns the functions | **Pass** | `psql`: `vrevium_auth_lookup` → `rolcanlogin = f`, `rolbypassrls = t`; all four functions owned by it with `prosecdef = t` |
| Login issues 15-minute JWT and 7-day refresh cookie with required flags | **Pass** | `AuthFlowIT.loginIssuesAccessTokenAndSecureRefreshCookie` asserts `expiresInSeconds=900`, `Path=/api/v1/auth`, `Max-Age=604800`, `HttpOnly`, `SameSite=Strict`, no `Secure` in dev |
| Refresh rotates the token; reuse revokes all sessions | **Pass** | `AuthFlowIT.refreshRotatesTokenAndReusedTokenRevokesAllSessions` asserts new cookie, `401 INVALID_REFRESH_TOKEN` on reuse, and zero active tokens |
| Logout revokes the refresh token and clears the cookie | **Pass** | `AuthFlowIT.logoutRevokesRefreshTokenAndClearsCookie` asserts `204`, `Max-Age=0`, and refresh rejection |
| Invalid/tampered/expired access tokens return 401 | **Pass** | `AuthFlowIT.protectedEndpointsRequireAValidUnexpiredAccessToken` |
| Five failures in 15 minutes → 30-minute lock, 423 | **Pass** | `AuthFlowIT.loginLocksAfterFiveFailuresForFifteenMinutes` asserts `423 ACCOUNT_LOCKED` |
| Email verification marks the user verified and is single-use | **Pass** | `AuthFlowIT.emailVerificationFlowMarksUserVerifiedAndTokenIsSingleUse` |
| Password reset changes the password, revokes sessions, and is single-use | **Pass** | `AuthFlowIT.passwordResetChangesPasswordRevokesSessionsAndTokenIsSingleUse` |
| Forgot-password does not reveal unknown accounts | **Pass** | `AuthFlowIT.forgotPasswordDoesNotRevealUnknownAccounts` asserts `202` |
| Tenant admin receives 403 on platform endpoints; platform admin can list/suspend/activate | **Pass** | `AuthFlowIT.platformAdminCanManageTenantsWhileTenantAdminIsForbidden` |
| JWT tenant cannot be overridden by tenant header | **Pass** | `AuthFlowIT.tenantHeaderCannotOverrideAuthenticatedJwtTenant` |
| Auth refresh tokens are isolated by RLS | **Pass** | `AuthFlowIT.authRefreshTokensAreIsolatedByRowLevelSecurity` (0 rows without context, 1 per tenant, cross-tenant insert rejected) |
| Production rejects tenant-selection headers | **Pass** | `TenantHeaderRejectionFilterTest` (3 tests, `400 TENANT_HEADER_NOT_ALLOWED`) |
| Backend suite: 0 skipped, 0 failures | **Pass** | `Tests run: 11+3+2+3+4 = 23`, all `Failures: 0, Errors: 0, Skipped: 0` |
| Frontend tests pass | **Pass** | `Test Files 7 passed (7)`, `Tests 26 passed (26)` |
| TypeScript type-check passes | **Pass** | `npx tsc --noEmit` exits 0 |
| Lint passes | **Pass** | `npm run lint` emits no warnings/errors |
| Production build succeeds | **Pass** | `tsc -b && vite build` completes; Vite emits the existing >500 kB chunk-size advisory only |
| Local Playwright login smoke passes | **Pass** | 2 tests passed in 6.2 s (register → verify → login → reload restore) |
| No `@Disabled`, `TODO`, or `FIXME` in backend tests | **Pass** | `grep` over `backend/src/test` returns no matches |
| No employee/org/attendance/leave/shift endpoints added | **Pass** | Only auth and platform-tenant controllers were added |
| README and Phase 1/2 reports unchanged | **Pass** | `git diff --name-only` contains none of those files |

## Verification Output

### Flyway and role/RLS evidence

```text
 version |      description      | success
---------+-----------------------+---------
 7       | create auth module    | t
 8       | platform admin grants | t

         relname          | rls | force_rls
--------------------------+-----+-----------
 auth_email_verifications | t   | t
 auth_login_attempts      | f   | f
 auth_password_resets     | t   | t
 auth_refresh_tokens      | t   | t

       rolname       | rolsuper | rolbypassrls | rolcanlogin
---------------------+----------+--------------+-------------
 vrevium_auth_lookup | f        | t            | f
 vrevium_runtime     | f        | f            | t

           proname            |        owner        | security_definer
------------------------------+---------------------+------------------
 fn_lookup_email_verification | vrevium_auth_lookup | t
 fn_lookup_login_user         | vrevium_auth_lookup | t
 fn_lookup_password_reset     | vrevium_auth_lookup | t
 fn_lookup_refresh_token      | vrevium_auth_lookup | t
```

### Backend test output

```text
com.vrevium.hris.auth.AuthFlowIT:                    Tests run: 11, Failures: 0, Errors: 0, Skipped: 0
com.vrevium.hris.auth.TenantRegistrationIT:          Tests run: 3,  Failures: 0, Errors: 0, Skipped: 0
com.vrevium.hris.platform.HealthEndpointIT:          Tests run: 2,  Failures: 0, Errors: 0, Skipped: 0
com.vrevium.hris.security.TenantHeaderRejectionFilterTest: Tests run: 3, Failures: 0, Errors: 0, Skipped: 0
com.vrevium.hris.tenant.TenantIsolationIT:           Tests run: 4,  Failures: 0, Errors: 0, Skipped: 0
Total: 23 tests, 0 failures, 0 errors, 0 skipped
```

### Frontend test output

```text
Test Files  7 passed (7)
     Tests  26 passed (26)
```

### Frontend build output

```text
> frontend@0.0.0 build
> tsc -b && vite build
✓ built in 4.34s
dist/assets/index-DP8naMr0.css   12.92 kB │ gzip:   3.42 kB
dist/assets/index-DNBaBGS_.js   563.98 kB │ gzip: 173.93 kB
```

### Playwright login smoke output

```text
Running 2 tests using 2 workers
✓ renders the login form and validation errors
✓ registers, verifies, signs in, and restores the session
2 passed (6.2s)
```

## Known Limitations

- Platform administrators have no refresh token because they have no
  `tenant_users` row; their 15-minute access token requires a new login.
- Login email is treated as globally unique. `fn_lookup_login_user` selects the
  earliest-created active, non-deleted tenant user for an email. Multi-tenant
  membership per email is deferred.
- Public tenant self-registration remains enabled; platform-admin-gated
  provisioning is deferred.
- Platform tenant administration supports list, suspend, and activate only;
  delete is not implemented.
- Access-token revocation is bounded by the 15-minute token lifetime. Password
  reset and refresh-token reuse revoke refresh tokens immediately.
- Production email delivery requires SMTP configuration. Dev/test use the
  logging provider and the loopback-only capture endpoint.
- The Playwright login smoke test is local-only and not CI-gated.
- No employee, organization, attendance, leave, or shift endpoints exist;
  those are Phase 4 and later.

## Commands to Reproduce

### Backend

```powershell
cd backend
mvn -q test
```

The test profile uses Testcontainers PostgreSQL 17 and supplies test-only
`JWT_SECRET` and `APP_PLATFORM_ADMIN_PASSWORD` values through Maven Surefire.

### Frontend

```powershell
cd frontend
npm ci
npm test
npm run lint
npx tsc --noEmit
npm run build
```

### Local Playwright smoke

Requires the backend on `:8080` with the `dev` profile (email capture enabled)
and the Playwright Chromium binary:

```powershell
cd frontend
npx playwright install chromium
npx playwright test e2e/login-smoke.spec.ts
```

`playwright.config.ts` starts/reuses the Vite dev server on `:5173`. The test
is tagged `@smoke` and is intentionally excluded from CI.

## Decisions Recorded During Phase 3

Cross-referenced in [MASTER_ROADMAP.md](MASTER_ROADMAP.md#decisions-log):

- **D-15** HS256 JWT access tokens (15 min) + opaque rotating refresh tokens
  (7 days) in an `HttpOnly; SameSite=Strict; Path=/api/v1/auth` cookie;
  `Secure` in prod; access token kept in memory only.
- **D-16** Refresh tokens stored SHA-256-hashed; rotation on every refresh;
  reuse of a revoked/rotated token revokes the whole family.
- **D-17** Login lockout keyed by normalized email: five failures in 15 minutes
  → 30-minute lock, HTTP 423; IP recorded for audit only.
- **D-18** JWT `tenant_id` is the only production tenant source;
  `X-Tenant-ID`/`X-Test-Tenant-Id` are dev/test only and production rejects
  them with 400; platform APIs use `@PreAuthorize("hasRole('PLATFORM_ADMIN')")`.
- **D-19** Email verification 24 h, password reset 60 min, both single-use;
  reset revokes refresh tokens; forgot-password always returns 202.
- **D-20** Four narrow `SECURITY DEFINER` pre-auth lookup functions owned by
  `NOLOGIN ... BYPASSRLS` role `vrevium_auth_lookup`; runtime has `EXECUTE`
  only; `PUBLIC` revoked.

## Phase 4 Next Steps

Phase 4 is **not started**. It covers organization profile, departments,
designations, branches, work locations, employee CRUD, tenant-scoped employee
code uniqueness, reporting managers, and employment types/statuses. Phase 3
added no employee, organization, attendance, leave, or shift endpoints.
