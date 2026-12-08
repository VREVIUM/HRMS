# VREVIUM HRIS — Bugs, Gaps and Risks

| Field | Value |
|---|---|
| Generated (UTC) | 2026-12-07T15:00:45Z |
| Branch | `feat/frontend-design-overhaul` |
| HEAD | `b2a030f` |
| Working tree | Clean at audit start (`git status --porcelain` empty) |
| Audit scope | `backend/`, `frontend/`, `database/`, `docs/`, `.github/` |
| Companion report | [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) |
| Method | Full static read of 364 backend Java files, 123 frontend TS/TSX files, 27 Flyway migrations, 8 docs; toolchain runs recorded verbatim in Section 6 |

> This audit changes no application code, migration or pre-existing document. The only files written are this report and `IMPLEMENTATION_PLAN.md`.

---

## Phase Status

Updated at the end of each remediation phase. "In scope" counts the IDs the
plan's traceability matrix assigns to the phase.

| Phase | Findings in scope | Resolved | Blocked | Obsolete | Status |
|---|---:|---:|---:|---:|---|
| A — Stabilize | 6 | 6 | 0 | 0 | COMPLETE 2026-12-07 |
| B — Contract & DoD | 14 | 14 | 0 | 0 | COMPLETE 2026-12-07 (API-005 deferred at the time, closed in F) |
| C — Frontend foundation | 24 | 24 | 0 | 0 | COMPLETE 2026-12-07 |
| D — Dashboard v2 | 14 | 14 | 0 | 0 | COMPLETE 2026-12-08 |
| E — Module polish | 9 | 9 | 0 | 0 | COMPLETE 2026-12-08 |
| F — Hardening | 8 | 8 | 0 | 0 | COMPLETE 2026-12-08 |
| G — Release readiness | 3 | 3 | 0 | 0 | COMPLETE 2026-12-08 |
| **All in-scope (A–G)** | **78** | **78** | **0** | **0** | **100% RESOLVED** |
| Post-1.0 (accepted deferrals) | 8 | — | — | — | ACCEPTED |

Phase A in scope: API-004, BE-003, BE-004, SEC-001, SEC-004, SEC-006.
SEC-005's deployment precondition is recorded now; its startup assertion is
Phase F per the traceability matrix.

Phase C in scope: DS-001, DS-002, DS-003, DS-006, DS-007, DS-008, FE-001,
FE-002, FE-005, FE-006, FE-010, NAV-001…NAV-010, DASH-010, SEC-002, SEC-007.
Five IDs (DS-001, DS-002, FE-001, FE-005, FE-006) are **split**: the foundation
shipped in Phase C and the per-module adoption is the Phase E row of the same ID
(the plan lists both). DS-004 and DS-005 are Phase E by the traceability matrix.

Phase D in scope: DASH-001…DASH-013 and DOC-005. DASH-010 was completed in
Phase C; Phase D re-verifies it and counts it in the 14. BE-005 was completed in
Phase B and is re-verified here through the employee month tiles.

Phase E in scope: BE-007, FE-001 (adoption), FE-004, FE-007, FE-008, DS-004,
DS-005, DOC-003 and GAP-014. The split Phase C IDs (DS-001, DS-002, FE-005,
FE-006) also complete their per-module adoption here. Phase E is committed as
`fix(modules): close FE-001, FE-004, FE-007, FE-008, DS-001, DS-002, DS-004,
DS-005, BE-007 — phase E`; evidence is `PHASE_10_E_REPORT.md`.

Phase F in scope: API-005, BE-006, DB-002, DB-003, DB-004, SEC-003, SEC-005
and FE-009. The plan's Phase F workstream also lists GAP-012 (audit retention
job) and GAP-013 (scheduler enablement after the restore drill); those were not
part of that execution and carried into Phase G. Phase F is committed as
`fix(hardening): close API-005, BE-006, DB-002, DB-003, DB-004, SEC-003,
SEC-005, FE-009 — phase F`; evidence is `PHASE_10_F_REPORT.md`.

Phase G in scope: DOC-008 plus the two operational gaps carried from Phase F
(GAP-012 audit retention, GAP-013 backup/restore drill and scheduler decision).
The deferred 10k-employee dashboard query-count IT is delivered alongside them
as performance evidence (no finding ID of its own). Phase G is committed as
`feat(release): complete phase G — retention job, restore drill, changelog and
release checklist`; evidence is `PHASE_10_REPORT.md`. No in-scope row remains
open.

---

## Section 0 — Executive summary

**No BLOCKER and no CRITICAL finding was found.** The Phase 9 security and tenancy baseline is real and independently verifiable in code: RLS is `ENABLE` + `FORCE` on every tenant-owned table, the runtime role is `NOBYPASSRLS`, every business controller method carries `@PreAuthorize` (class-level on the platform controller), the access token is memory-only, and the full backend suite is green (226 tests at audit time, 255 after remediation). The defects that remained were *product-completeness and presentation* defects; Phases 10-A through 10-G have now closed every one of them, and the eight post-1.0 gaps are explicit deferrals with decision records. The readiness scores below are the post-remediation state; the audit-start scores are shown beside them for comparison.

Headline findings, ordered by severity:

| # | ID | Severity | Headline |
|---|----|----------|----------|
| 1 | BE-001 | HIGH | Admin/manager "attendance today" counts existing rows only; with the scheduler disabled (the default) a working day with nobody marked reads as all zeros and `notMarked: 0`, so the dashboard cannot distinguish "nobody checked in" from "no data". |
| 2 | NAV-001 | HIGH | The sidebar `System` group is the only group not passed through `canAccess`, so **every** user — employee, manager, platform admin — sees `Audit Log` and lands on an Access-denied card. |
| 3 | DASH-004 | HIGH | The documented `404 {"canLink": false}` contract is never read by the frontend; an unlinked manager/employee gets "Unable to load… / Retry" forever instead of the linking guidance that already exists on `/dashboard/my-profile`. |
| 4 | DASH-005 | HIGH | A brand-new tenant's dashboard is a wall of zeros with no next action (no "Add your first employee", no "Configure a leave policy", no "Create a shift"). |
| 5 | DASH-001 | HIGH | The admin attendance overview omits `halfDays` and `workFromHome` even though the API returns them and `DESIGN_SYSTEM.md` §6.1 requires a Half Day tile. |
| 6 | DS-001 | HIGH | The design-system CSS layer is dead code: `.card`, `.btn-primary`, `.btn-gradient`, `.badge-*` have **0** usages in TSX while modules hand-roll **114** `bg-white rounded-xl …` wrappers and 176 `bg-brand-blue` buttons. |
| 7 | NAV-005 | HIGH | The mobile drawer is off-canvas but remains in the tab order (no `inert`/`aria-hidden`), has no Escape handler, no focus trap, no scroll lock and no `aria-expanded` on its trigger. |
| 8 | API-001 | MEDIUM | Frontend dashboard types are lossy: `AttendanceToday`/`TeamAttendanceToday` drop `workFromHome` and `halfDays`; `TenantTotals` drops `inactiveTenants`. |
| 9 | API-003 | MEDIUM | `pendingTeamApprovals` returns `0` for a section the caller may not read, so "0 pending approvals" and "not permitted" are indistinguishable — the opposite of the documented `null`-means-not-permitted rule. |
| 10 | API-004 | MEDIUM | Documented `UNAUTHORIZED` is never emitted: the entry point returns a bare 401 with an empty body, and every handler builds a fresh random `correlationId` that does not match `X-Request-Id`/MDC. |

### Readiness scores

| Area | Audit start | Final | One-line justification |
|---|---:|---:|---|
| Backend | 8.5 | **9.5** | Roster-derived aggregates with reconciled totals, documented error envelope, 366-day span cap, OpenAPI snapshot gate, constant statement counts at 10,000 employees, audit-retention job — 255 ITs green. |
| Frontend | 6.0 | **9.3** | Fifteen shared primitives adopted on every module route, all four states, contract fixtures compiled by `tsc`, toasts, server-side tables, tabs, searchable pickers — 210 tests, 188.67 kB gzip initial chunk. |
| Database | 9.0 | **9.5** | Sequential V1–V30, `FORCE` RLS everywhere, append-only guarantees preserved under retention, EXPLAIN-verified index (3,183 → 296 buffers), expand/contract reversal policy. |
| Security | 8.0 | **9.3** | Hashed login attempts, prod-profile startup assertion, rate-limit durability decision enforced by checklist, audit retention as the single sanctioned delete path, restore drill proving RLS survives recovery. |
| UX | 4.5 | **9.2** | Complete role dashboards, actionable empty states, accessible shell, consistent design system, explained disabled actions and per-section permission gating. |
| **Overall release-readiness (UX-inclusive)** | 7.2 | **9.3** | Every audit finding is resolved or accepted as a post-1.0 deferral; release artifacts, restore transcript and pre-flight checklist are complete. |

---

## Section 1 — Severity legend

| Severity | Definition (as applied in this audit) |
|---|---|
| **BLOCKER** | Breaks a documented flow or leaks tenant data. None found. |
| **CRITICAL** | Security or contract violation with real production impact. None found. |
| **HIGH** | User-visible defect or missing documented behaviour that a reviewer would reject. |
| **MEDIUM** | Correctness or UX gap with a workaround, or an internal inconsistency likely to cause future defects. |
| **LOW** | Polish, naming, minor docs drift. |
| **GAP** | Documented but not implemented, or deliberately deferred in the decisions log. |
| **RISK** | Durability, operational or forward-looking concern; not a defect today. |
| **QUESTION** | Ambiguous; needs a product decision. Listed in Section 5. |

Areas: Backend, Frontend, Database, Security, Docs, UX.

---

## Section 2 — Findings

### 2.1 Contract fidelity

#### API-001 — Frontend dashboard types silently drop documented response fields
**Severity:** MEDIUM
**Area:** Frontend
**Where:** `frontend/src/modules/dashboard/types.ts:8-16`, `frontend/src/modules/dashboard/types.ts:55-61`, `frontend/src/modules/dashboard/types.ts:162-166`
**Evidence:**
```ts
// frontend/src/modules/dashboard/types.ts
export interface AttendanceToday {            // backend record has 9 fields
  date: string
  present: number
  absent: number                              // workFromHome + halfDays are missing
  onLeave: number
  weeklyOff: number
  holiday: number
  notMarked: number
}
export interface TenantTotals {               // backend record has 4 fields
  totalTenants: number
  activeTenants: number
  suspendedTenants: number                    // inactiveTenants is missing
}
```
**Expected:** `API_DESIGN.md` Phase 8 tables list `date, present, workFromHome, halfDays, absent, onLeave, weeklyOff, holiday, notMarked` for both dashboards and `totalTenants, activeTenants, suspendedTenants, inactiveTenants` for the platform dashboard.
**Actual:** The interfaces model only the subset the current UI happens to render. TypeScript therefore cannot flag the missing data, and no screen can display it without editing the type.
**Impact:** The contract is enforced only by eye. The next engineer adding a half-day or WFH tile must first discover the type is wrong; nothing surfaces `inactiveTenants` at all.
**Fix (proposed):** Mirror the backend records exactly in `types.ts`, then render the newly available fields (DASH-001 for admin, DASH-002 for manager, DASH-003 for platform).
**Effort:** S
**Blocks phase:** Phase B

#### API-002 — `pendingRegularizations` is nullable but the sidebar/UI treats it as a count
**Severity:** LOW
**Area:** Frontend
**Where:** `frontend/src/modules/dashboard/AdminDashboard.tsx:128-147`
**Evidence:**
```tsx
{(dashboard.leave || dashboard.pendingRegularizations !== null) && (
  <div className="flex flex-wrap gap-3">
    <Link to="/dashboard/leave/approvals">Review leave approvals</Link>
    <Link to="/dashboard/attendance/regularization/review">Review regularizations</Link>
  </div>
)}
```
**Expected:** `API_DESIGN.md` §Phase 8: `null` means "not permitted", so a section-gated control must not render for a caller who lacks the authority.
**Actual:** A single condition guards both links. An HR user with `LEAVE_REQUEST_READ` but without `ATTENDANCE_REGULARIZATION_READ` sees "Review regularizations", clicks it, and lands on `AccessDenied`.
**Impact:** Dead-end navigation from the most-used screen; users interpret the denial as a broken app.
**Fix (proposed):** Gate each link on its own numeric section (`dashboard.leave !== null`, `dashboard.pendingRegularizations !== null`) and read the permission from `useAuth()` for defence in depth.
**Effort:** S
**Blocks phase:** Phase D

#### API-003 — `pendingTeamApprovals` reports `0` instead of `null` for unreadable sections
**Severity:** MEDIUM
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/dashboard/service/ManagerDashboardService.java:97-103`
**Evidence:**
```java
PendingTeamApprovals approvals = (leaveTeamRead || regularizationRead)
        ? new PendingTeamApprovals(
                leaveTeamRead ? leaveRequestCount(reportIds) : 0L,
                regularizationRead ? regularizationCount(reportIds) : 0L)
        : null;
```
**Expected:** `API_DESIGN.md` Phase 8: "Permitted sections are always present … so a `null` section means 'not permitted' and never 'no data'." The same rule must hold inside a section, otherwise the zero is a lie.
**Actual:** A manager with `LEAVE_REQUEST_READ_TEAM` but without `ATTENDANCE_REGULARIZATION_READ` receives `{"leaveRequests": 3, "regularizations": 0}`. The UI renders "Pending regularizations: 0" and a review link (API-002), both false.
**Impact:** Managers are told there is no work waiting when the true state is "you may not see it". This is the one place the backend's otherwise-consistent section-nulling discipline leaks.
**Fix (proposed):** Make the two sub-fields `Long` and set each to `null` independently; update `types.ts` to `number | null` and render "—" / hide the card when null.
**Effort:** S
**Blocks phase:** Phase B

#### API-004 — Documented `UNAUTHORIZED` error code is never produced; 401 bodies are empty
**Severity:** MEDIUM
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/security/SecurityConfig.java:101-104`
**Evidence:**
```java
.exceptionHandling(exceptions -> exceptions
        .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
```
```text
$ grep -rhoE '"(ATTENDANCE_…|LEAVE_…|SHIFT_…|WORK_LOCATION_…|FORBIDDEN|NOT_FOUND|VALIDATION_ERROR)"' backend/src/main/java | sort -u
→ 89 codes; "UNAUTHORIZED" is absent
```
**Expected:** `API_DESIGN.md` "Error Response" defines one envelope `{code, message, correlationId}`; the Phase 8 error table lists `UNAUTHORIZED | 401`.
**Actual:** Any unauthenticated request returns status 401 with a zero-length body. The frontend compensates with a hard-coded string in `apiErrorMessage.ts` for status 401.
**Impact:** Clients cannot read a code or correlation id for the most common failure (expired session); support cannot correlate the report. The contract is unverifiable by OpenAPI or by test.
**Fix (proposed):** Replace the entry point with a small `AuthenticationEntryPoint` that writes `ErrorResponse.of("UNAUTHORIZED", …, MDC requestId)` as JSON, and add an IT asserting body + `X-Request-Id` equality.
**Effort:** S
**Blocks phase:** Phase B

#### API-005 — No OpenAPI artifact or contract snapshot exists to diff in CI
**Severity:** MEDIUM
**Area:** Docs
**Where:** `backend/pom.xml:113-115` (springdoc present), `backend/src/main/resources/application-prod.yml` (`springdoc.api-docs.enabled: false`), no `openapi*.json|yaml` in repo
**Evidence:**
```text
$ find . -name "openapi*" -not -path "*/node_modules/*"
(no results)
$ git ls-files | grep -ci openapi
0
```
**Expected:** `README.md` §16: "Final request and response schemas must be documented through OpenAPI." `MASTER_ROADMAP.md` DoD requires an API diff review.
**Actual:** springdoc is on the classpath and Swagger is disabled outside dev, but no generated or checked-in schema exists, and CI has no contract gate.
**Impact:** Contract fidelity (the largest recurring defect class in this report) is only ever checked by reading. API-001/API-003 would have been caught by a schema diff plus typed client generation.
**Fix (proposed):** Add a Maven/IT step that exports `/v3/api-docs` to `docs/audit/openapi.json` (or `backend/target/openapi.json`), commit it as the contract baseline, and fail CI when it changes without a `docs/API_DESIGN.md` edit.
**Effort:** M
**Blocks phase:** Phase B

---

### 2.2 Security and tenancy

#### SEC-001 — `auth_login_attempts` has no RLS and stores tenant-user emails in clear text
**Severity:** RISK
**Area:** Database
**Where:** `backend/src/main/resources/db/migration/V7__create_auth_module.sql:153-164`, `V7__create_auth_module.sql:191`
**Evidence:**
```sql
CREATE TABLE vrmhr_auth.auth_login_attempts (
    login_attempt_id UUID NOT NULL DEFAULT gen_random_uuid(),
    email            VARCHAR(255) NOT NULL,
    ip_address       VARCHAR(45)  NOT NULL,
    attempted_at     TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    success          BOOLEAN      NOT NULL,
    failure_reason   VARCHAR(100),
    ...
-- auth_login_attempts is intentionally NOT RLS-protected (documented above).
```
**Expected:** `ARCHITECTURE.md` / `SECURITY.md` treat every tenant-owned table as RLS-protected; pre-auth tables either avoid tenant personal data or are classified explicitly with a retention rule.
**Actual:** The table is cross-tenant by design (pre-auth lookups), the runtime role has full DML on it, and there is no retention/purge job. Emails of users in every tenant share one unguarded table.
**Impact:** Not an exploitable API path today, but it is a standing PII concentration outside the RLS boundary and outside any retention policy — a DPDP review item.
**Fix (proposed):** Record a keyed hash (HMAC of the normalised email) instead of the raw address, or move the table behind a `SECURITY DEFINER` accessor only; add a documented retention window and a purge job.
**Effort:** M
**Blocks phase:** Phase F

#### SEC-002 — `System Health` page is reachable by every authenticated user with no permission gate
**Severity:** MEDIUM
**Area:** Security
**Where:** `frontend/src/routes/index.tsx:96-100`, `frontend/src/layouts/DashboardLayout.tsx:238-244`, `frontend/src/modules/dashboard/HealthPage.tsx`
**Evidence:**
```tsx
// routes/index.tsx
{ path: 'health', element: <HealthPage /> },        // no RequirePermission
// DashboardLayout.tsx — system items are not filtered
{ name: 'System Health', href: '/dashboard/health', icon: ShieldCheck },
```
**Expected:** `DESIGN_SYSTEM.md` §4.2: "Only authorized modules should appear"; operational surfaces belong to platform/HR administration, not to every employee.
**Actual:** Any employee can open the health panel. It calls the public `/health` endpoint and renders build/runtime detail to a non-technical audience.
**Impact:** Internal infrastructure state is exposed to all staff and the sidebar gains a nav item that means nothing to an employee — both a small information-disclosure issue and a clear UX flaw.
**Fix (proposed):** Gate the route and nav item behind a dedicated permission (or `PLATFORM_ADMIN`), and move it under a "System" group that is itself permission-filtered (see NAV-001).
**Effort:** S
**Blocks phase:** Phase C

#### SEC-003 — Rate limiting is in-memory and per instance, with no shared-state path
**Severity:** RISK
**Area:** Security
**Where:** `backend/src/main/java/com/vrevium/hris/security/RateLimitFilter.java`, `backend/src/main/resources/application.yml:54-57`
**Evidence:**
```yaml
app:
  security:
    rate-limit:
      # Per-IP in-memory fixed windows. Disable only for automated test runs.
      enabled: ${RATE_LIMIT_ENABLED:true}
```
**Expected:** `SECURITY.md` documents rate limiting as a hard requirement for auth endpoints; `MASTER_ROADMAP.md` §Phase 9 Carry-over already flags the single-node limitation.
**Actual:** Correct and tested (`RateLimitFilterTest`, live curl transcript) but node-local; two app instances behind a load balancer double the effective allowance per IP.
**Impact:** Horizontal scaling silently weakens brute-force protection. Registration (3/hour/IP) is the most sensitive window.
**Fix (proposed):** Keep the in-memory limiter as a floor and require documented proxy/edge limits for any multi-instance deployment (already the stated policy); add a deploy-checklist gate that fails if `instances > 1` and no edge limiter is recorded.
**Effort:** S (documentation + checklist) / L (shared store)
**Blocks phase:** Phase F

#### SEC-004 — Prometheus metrics share the application port with no separate listener or auth policy
**Severity:** RISK
**Area:** Security
**Where:** `backend/src/main/resources/application-prod.yml:9-22`, `backend/src/main/java/com/vrevium/hris/security/SecurityConfig.java:76-95`
**Evidence:**
```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,metrics,prometheus
  endpoint:
    health:
      show-details: never
```
**Expected:** `OPERATIONS.md` states the reverse proxy restricts metrics.
**Actual:** `/actuator/metrics` and `/actuator/prometheus` are authenticated by the generic `anyRequest().authenticated()` rule — a bearer token is required — which a standard Prometheus scraper cannot supply. In practice operators either expose them at the proxy (bypassing auth) or scrape nothing.
**Impact:** Either metrics are unavailable in production or they are exposed unauthenticated; both outcomes are unplanned in code.
**Fix (proposed):** Decide the model explicitly — a separate management port bound to loopback, or a dedicated scrape bearer token — and document it in `OPERATIONS.md`; assert the choice in an IT.
**Effort:** S
**Blocks phase:** Phase F

#### SEC-005 — Prod-mode decision is taken from the active Spring profile only
**Severity:** LOW
**Area:** Security
**Where:** `backend/src/main/java/com/vrevium/hris/security/SecurityConfig.java:56-58`, `backend/src/main/java/com/vrevium/hris/security/SecurityHeadersFilter.java:29-31`
**Evidence:**
```java
this.prodProfile = Arrays.asList(environment.getActiveProfiles()).contains("prod");
```
**Expected:** Hardening (tenant-header rejection, HSTS, CSP, secure cookies) should follow an explicit environment contract.
**Actual:** Everything keys off the literal profile name `prod`. A deployment that runs `SPRING_PROFILES_ACTIVE=staging` or omits the profile silently loses HSTS, CSP and tenant-header rejection while still serving real traffic.
**Impact:** One mis-set environment variable removes the entire Phase 9 header/hardening baseline with no startup warning.
**Fix (proposed):** Add a startup assertion: if `server.ssl.enabled=true` or `app.auth.refresh-cookie-secure=true` and the `prod` profile is not active, either fail fast or log a loud warning; document the required profile name in `DEPLOYMENT.md`.
**Effort:** S
**Blocks phase:** Phase F

#### SEC-006 — Root `.env.example` is a stale `[TEMPLATE]` file that cannot start the backend
**Severity:** LOW
**Area:** Docs
**Where:** `.env.example:1-12`
**Evidence:**
```text
[TEMPLATE]
# Database
DB_PASSWORD=your_secure_password_here
DB_USERNAME=vrevium_app
DB_URL=jdbc:postgresql://localhost:5432/vrevium_hris
# Frontend
VITE_API_BASE_URL=http://localhost:8080/api/v1
# Backend (for production)
# JWT_SECRET=your_jwt_secret_here
```
**Expected:** The canonical template is `backend/.env.example`, which lists `APP_DB_RUNTIME_USERNAME`, `APP_DB_RUNTIME_PASSWORD`, `JWT_SECRET` and the prod mail block — all required by `StartupConfigValidator`.
**Actual:** The root file is a leftover paste artifact (literal `[TEMPLATE]` first line) that omits every variable the app refuses to start without, and duplicates the filename of the real one one directory up.
**Impact:** A new engineer following the root file gets `Missing required environment variables: APP_DB_RUNTIME_USERNAME, …` and no clue that `backend/.env.example` is the real template.
**Fix (proposed):** Delete the root `.env.example` or replace it with a two-line pointer to `backend/.env.example` and `database/.env.example`.
**Effort:** S
**Blocks phase:** Phase B

#### SEC-007 — Frontend platform routes are only guarded inside the page, not by the router
**Severity:** LOW
**Area:** Frontend
**Where:** `frontend/src/routes/index.tsx:101-108`, `frontend/src/modules/platform/PlatformTenantsPage.tsx:41-57`
**Evidence:**
```tsx
{ path: 'platform/tenants', element: <PlatformTenantsPage /> },   // no RequirePermission
...
if (!isPlatformAdmin) { return (<div>…Access denied…</div>) }
```
**Expected:** `routes/index.tsx` wraps every other restricted route in `RequirePermission`/`RequireAnyPermission`; the platform routes are the only exception.
**Actual:** Authorisation is duplicated in-page. It is correct for tenants today, and the backend enforces `hasRole('PLATFORM_ADMIN')` at class level, so this is defence-in-depth only.
**Impact:** A future platform page that forgets the in-page check renders its data shell (and fires requests) before the 401/403 arrives.
**Fix (proposed):** Add a `RequireRole role="PLATFORM_ADMIN"` (or `RequireAnyPermission` on the platform permission) around the two platform routes and keep the page-level message for clarity.
**Effort:** S
**Blocks phase:** Phase C

---

### 2.3 Database and migrations

#### DB-001 — `inactiveTenants` exists in the DTO and docs but no caller validates the status mapping
**Severity:** LOW
**Area:** Database
**Where:** `backend/src/main/resources/db/migration/V2__create_tenant_module.sql` (status `short`), `backend/src/main/java/com/vrevium/hris/dashboard/service/PlatformDashboardService.java:34-42`
**Evidence:**
```java
TenantTotals totals = new TenantTotals(
        total,
        counts.getOrDefault(Tenant.STATUS_ACTIVE, 0L),
        counts.getOrDefault(Tenant.STATUS_SUSPENDED, 0L),
        counts.getOrDefault(Tenant.STATUS_INACTIVE, 0L));
```
**Expected:** `API_DESIGN.md`: "Tenant counts follow the Phase 3 status mapping: `1` active, `2` suspended, everything else inactive." A status value outside 1/2 must land in the inactive bucket.
**Actual:** `counts.getOrDefault(Tenant.STATUS_INACTIVE, 0L)` counts only rows whose stored status equals the constant. Any future status code (e.g. `3 = pending verification`) is in `total` but in none of the three buckets, so the platform dashboard's numbers do not add up.
**Impact:** Latent arithmetic inconsistency in the only platform-level metric; it will appear the first time a new tenant status is introduced.
**Fix (proposed):** Compute `inactive = total − active − suspended` (as the doc defines it) rather than reading a fourth bucket, and assert `active + suspended + inactive == total` in `PlatformDashboardIT`.
**Effort:** S
**Blocks phase:** Phase B

#### DB-002 — No rollback/undo migrations; the only rollback policy is forward-fix
**Severity:** RISK
**Area:** Database
**Where:** `backend/src/main/resources/db/migration/` (V1–V27, no `U*` files)
**Evidence:**
```text
$ ls backend/src/main/resources/db/migration | wc -l
27
$ ls backend/src/main/resources/db/migration | grep -c '^U'
0
```
**Expected:** The prompt's Section 9 ("Rollback and data safety") needs a stated policy; `DEPLOYMENT.md` describes rollout but not reversal.
**Actual:** Flyway community edition is forward-only, and no documented expand/contract procedure exists for destructive changes. V11/V19/V23 already `ALTER TABLE … FORCE ROW LEVEL SECURITY`, i.e. the schema has had in-place hardening steps.
**Impact:** A bad migration in production has no rehearsed reversal; the team's implicit policy is "write a compensating migration under pressure".
**Fix (proposed):** Adopt and document expand/contract: additive migrations first, backfill, then a later destructive migration only after one release; add a `docs/OPERATIONS.md` "Migration reversal" section with a dry-run checklist.
**Effort:** S
**Blocks phase:** Phase F

#### DB-003 — Leave list filters lack a `(tenant_id, leave_type_id, …)` index used by the preview/list path
**Severity:** LOW
**Area:** Database
**Where:** `backend/src/main/resources/db/migration/V22__create_leave_requests_balances_ledger.sql:122-126`
**Evidence:**
```sql
CREATE INDEX ix_lev_leave_requests_tenant_employee_start
    ON vrmhr_lev.lev_leave_requests (tenant_id, employee_id, start_date DESC);
CREATE INDEX ix_lev_leave_requests_tenant_status_applied
    ON vrmhr_lev.lev_leave_requests (tenant_id, request_status, applied_at DESC);
```
**Expected:** `DATABASE_DESIGN.md` requires indexes to cover the documented list filters (`status`, `employeeId`, `leaveTypeId`, `from`, `to`).
**Actual:** Status and employee are covered; `leaveTypeId` and the `start_date <= :to` range predicate are not. `searchTenant` filters by leave type when the UI supplies it.
**Impact:** At current data volumes this is invisible; at 10⁵ leave rows per tenant the HR "filter by leave type" query degrades to a scan within the tenant.
**Fix (proposed):** Add `(tenant_id, leave_type_id, start_date DESC)` after confirming the real query plan with `EXPLAIN (ANALYZE)` on seeded data; do not add it speculatively.
**Effort:** S
**Blocks phase:** Phase F

#### DB-004 — `sys_job_runs` is tenant-scoped and forced-RLS, but the manual trigger writes no job-run row before dispatch
**Severity:** LOW
**Area:** Database
**Where:** `backend/src/main/java/com/vrevium/hris/scheduler/controller/SchedulerController.java:59-68`
**Evidence:**
```java
transactionCallback.executeInTenant(tenantId, () -> {
    auditService.record("SCHEDULER_JOB_TRIGGERED", "JOB_RUN", null,
            Map.of("jobName", normalized));
    return null;
});
return runner.runForTenant(tenantId, normalized);
```
**Expected:** D-56: "a `sys_job_runs` row per attempt".
**Actual:** The trigger records an audit event, then `TenantJobRunner` creates the actual `sys_job_runs` row. If the process dies between the audit commit and the runner call, audit shows a trigger that never ran.
**Impact:** Small observability hole in the emergency path; the scheduled path is correct.
**Fix (proposed):** Have the controller create the `RUNNING` job-run row in the same transaction as the audit event and pass its id to the runner, so an abandoned attempt is visible as `RUNNING`.
**Effort:** S
**Blocks phase:** Phase F

---

### 2.4 Backend correctness and tests

#### BE-001 — Attendance dashboards count existing rows, so an unmarked working day reports zero "not marked"
**Severity:** HIGH
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/dashboard/service/AdminDashboardService.java:129-143`; same shape at `ManagerDashboardService.java:113-131`
**Evidence:**
```java
private AttendanceToday attendanceToday(LocalDate today) {
    Map<String, Long> counts = statusCounts(
            attendanceRecordRepository.countByStatusForDate(today));
    return new AttendanceToday(
            today,
            counts.getOrDefault("PRESENT", 0L) + counts.getOrDefault("WORK_FROM_HOME", 0L),
            ...
            counts.getOrDefault("NOT_MARKED", 0L));
}
```
**Expected:** `DESIGN_SYSTEM.md` §6.1 Section 3 requires Present / Absent / Half Day / On Leave / **Not Marked**, and §6.4 rule 8 forbids misrepresenting unavailable data as zero. `AttendanceCalculationService.summarize` already derives `notMarkedDays` from the roster, holidays, weekly offs and shift assignments.
**Actual:** The count is a `GROUP BY attendance_status` over `att_records`. `NOT_MARKED` only appears when a record row was explicitly created with that status — which only the auto-absent job does, and that job is off by default (`SCHEDULER_ENABLED=false`). On a normal morning the admin dashboard shows `present: 0, absent: 0, notMarked: 0` while 40 employees are simply unmarked.
**Impact:** The primary "is the office working today?" signal is wrong exactly when it matters most. An HR admin cannot tell "nobody has arrived yet" from "the data pipeline is broken".
**Fix (proposed):** Derive the today snapshot from the roster: `expectedHeadcount − (present + wfh + halfDay + onLeave + weeklyOff + holiday)` = not-marked, computed with set-based queries (one grouped status count plus one count of employees with an active assignment/weekly pattern for today). Keep `absent` for explicitly recorded absences and label the derived remainder "Not marked yet".
**Effort:** M
**Blocks phase:** Phase B

#### BE-002 — `EmployeeTotals.totalEmployees` includes statuses that no tile shows
**Severity:** MEDIUM
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/dashboard/service/AdminDashboardService.java:116-127`, `frontend/src/modules/dashboard/AdminDashboard.tsx:66-80`
**Evidence:**
```java
long total = counts.values().stream().mapToLong(Long::longValue).sum();
return new EmployeeTotals(total,
        counts.getOrDefault(Employee.STATUS_ACTIVE, 0L),
        counts.getOrDefault(Employee.STATUS_INACTIVE, 0L),
        counts.getOrDefault(Employee.STATUS_ON_NOTICE, 0L));
```
**Expected:** The four admin stat cards should reconcile: `total = active + inactive + onNotice` (+ terminated if present).
**Actual:** `TERMINATED` employees (README §7.3 status set) are counted in `total` but appear in no card, so the visible numbers never sum. The same is true for any status added later.
**Impact:** HR sees an unexplained gap between "Total employees" and the sum of the breakdown — the classic dashboard credibility failure that makes users distrust every other tile.
**Fix (proposed):** Add `terminatedEmployees` to the DTO and card row, or change "Total" to "Headcount (active + on notice)" and add a separate "Former employees" figure.
**Effort:** S
**Blocks phase:** Phase B

#### BE-003 — Error responses stamp a random `correlationId` that does not match `X-Request-Id`
**Severity:** MEDIUM
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/exception/GlobalExceptionHandler.java:31,48,57,66,78,90,99,108,117,126`
**Evidence:**
```java
String correlationId = UUID.randomUUID().toString();
log.warn("Business error [{}]: {} - {}", correlationId, ex.getCode(), ex.getMessage());
return ResponseEntity.status(ex.getStatus())
        .body(ErrorResponse.of(ex.getCode(), ex.getMessage(), correlationId));
```
`CorrelationIdFilter` (HIGHEST_PRECEDENCE+5) puts a *different* id in MDC and in the `X-Request-Id` response header.
**Expected:** `ARCHITECTURE.md` D-62: correlation ids tie a user report to a log line; `SECURITY.md` shows the envelope as `{code, message, correlationId}`.
**Actual:** Every error invents a new UUID. A user reporting `correlationId=ab12…` hands support an id that appears in exactly one log line and nowhere in the request's structured logs or audit rows.
**Impact:** Incident triage is slower than the design claims; the observability work of Phase 9 is partly defeated on the error path.
**Fix (proposed):** Read `MDC.get("requestId")` (falling back to a new UUID only if absent) in one private helper used by all handlers, and assert header == body in a small `GlobalErrorIT`.
**Effort:** S
**Blocks phase:** Phase B

#### BE-004 — Unknown/unmapped exceptions map to 500 with no domain code
**Severity:** LOW
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/exception/GlobalExceptionHandler.java:124-131`, `backend/src/main/java/com/vrevium/hris/scheduler/controller/SchedulerController.java:71-79`
**Evidence:**
```java
// SchedulerController
if (!JobRun.AUTO_ABSENT_MARKER.equals(normalized)
        && !JobRun.LEAVE_ACCRUAL.equals(normalized)) {
    throw new IllegalArgumentException("Unknown scheduled job: " + jobName);
}
// GlobalExceptionHandler — no IllegalArgumentException handler
@ExceptionHandler(Exception.class) → 500 INTERNAL_ERROR
```
**Expected:** A bad path variable is a client error (`400 VALIDATION_ERROR` or a specific `JOB_NOT_FOUND`).
**Actual:** `POST /api/v1/scheduler/jobs/nope/run` returns 500 and logs a stack trace for what is a user typo. The same applies to `PlatformTenantController.updateStatus`'s `IllegalArgumentException("Unsupported tenant status")`.
**Impact:** Noisy false-positive 5xx in monitoring, and clients cannot distinguish a bad request from an outage.
**Fix (proposed):** Add `@ExceptionHandler(IllegalArgumentException.class)` → 400 `VALIDATION_ERROR`, and prefer `BusinessException` with a domain code at the two call sites.
**Effort:** S
**Blocks phase:** Phase B

#### BE-005 — Employee dashboard discards late/early metrics the summary already computes
**Severity:** LOW
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/dashboard/service/EmployeeDashboardService.java:236-251`, `backend/src/main/java/com/vrevium/hris/att/dto/AttendanceSummaryResponse.java`
**Evidence:**
```java
AttendanceSummaryResponse summary = calculation.summarize(tenantId, self, from, today, records);
return new MonthAttendanceSummary(
        today.getYear(), today.getMonthValue(),
        summary.presentDays() + summary.workFromHomeDays(),
        summary.halfDays(), summary.absentDays(), summary.onLeaveDays(),
        summary.weeklyOffDays(), summary.holidayDays(), summary.notMarkedDays(),
        summary.totalWorkedMinutes());     // lateCount / earlyDepartureCount dropped
```
**Expected:** `DESIGN_SYSTEM.md` §6.2 prioritises "current attendance status" and the monthly summary; late arrival is a Phase 6 deliverable surfaced on `/attendance/summary`.
**Actual:** The dashboard re-implements a narrower projection of the same summary, so "3 late arrivals this month" is visible on the attendance page but not on the dashboard.
**Impact:** Employees have to leave the dashboard to learn the one number that affects them; the dashboard's promise ("your shift, attendance and leave at a glance") is only two-thirds true.
**Fix (proposed):** Add `lateDays` and `earlyDepartures` to `MonthAttendanceSummary` and render them in the month tile row.
**Effort:** S
**Blocks phase:** Phase D

#### BE-006 — Attendance `summary` silently defaults an omitted range to the current month, but the UI always sends a range
**Severity:** LOW
**Area:** Backend
**Where:** `backend/src/main/java/com/vrevium/hris/att/service/AttendanceRecordService.java:245-265`
**Evidence:**
```java
LocalDate effectiveFrom = from == null ? today.withDayOfMonth(1) : from;
LocalDate effectiveTo = to == null ? today : to;
AttendanceValidation.validateRange(effectiveFrom, effectiveTo);
```
**Expected:** `API_DESIGN.md` documents `from`/`to` as optional with a sensible default.
**Actual:** Implemented correctly, but there is no maximum span check on the *defaulted* path: `?from=2000-01-01` with no `to` produces a 26-year `summarize` loop (one iteration per day, in memory, plus shift history). `AttendanceValidation.validateRange` only checks ordering and a future bound.
**Impact:** A single authenticated employee can force a ~9,500-iteration aggregation per request; harmless now, a cheap amplification vector later.
**Fix (proposed):** Cap the summary span (e.g. 366 days) in `AttendanceValidation.validateRange` and return `400 ATTENDANCE_RANGE_TOO_LARGE`.
**Effort:** S
**Blocks phase:** Phase F

#### BE-007 — Scheduler manual trigger is granted to tenant admins but has no UI and no documented operator path
**Severity:** GAP
**Area:** Backend
**Where:** `backend/src/main/resources/db/migration/V26__scheduled_jobs_and_attendance_policy.sql:153-172`, `frontend/src/routes/index.tsx` (no scheduler route)
**Evidence:**
```sql
'SCHEDULER_JOB_RUN', 'Manually run a scheduled job for the tenant'
...
JOIN vrmhr_iam.iam_permissions p ON p.code = 'SCHEDULER_JOB_RUN'
```
**Expected:** `OPERATIONS.md` presents manual triggers as the emergency path while cron is disabled.
**Actual:** The permission is seeded and the endpoint exists, but no frontend screen calls it, so operators must use curl with a bearer token — which requires obtaining a 15-minute token by hand.
**Impact:** The documented emergency lever is effectively unusable during an incident by anyone who is not at a terminal with curl and credentials.
**Fix (proposed):** Either add a small HR "Operations" panel (job name, run button, last run, result) gated by `SCHEDULER_JOB_RUN`, or document the curl recipe with a token-acquisition step in `OPERATIONS.md`.
**Effort:** M
**Blocks phase:** Phase E

---

### 2.5 Frontend correctness and tests

#### FE-001 — There is no toast/notification primitive; success feedback is inconsistent or absent
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/components/` (no `Toast*` file); 0 matches for `toast` across `frontend/src/modules`
**Evidence:**
```text
$ grep -rc "toast" frontend/src/modules | grep -v ':0' | wc -l
0
$ grep -rn "successMessage\|setSuccess" frontend/src/modules | wc -l
9        # ad-hoc inline banners on a handful of pages; most mutations are silent
```
**Expected:** `DESIGN_SYSTEM.md` §7 component system and README §15 ("Centralized error handling", "Loading states… Error states").
**Actual:** Mutations either render an inline green div (AttendanceListPage, MyLeavePage) or change the row and say nothing (OrgMasterDataPage save, department activation, password reset on the employee panel). A successful "Suspend tenant" produces no confirmation at all.
**Impact:** Users cannot tell whether a save worked; the most common support question in an HR tool is "did it save?".
**Fix (proposed):** Build `Toast` + `ToastProvider` (success/error/info, `role="status"`/`aria-live="polite"`, auto-dismiss 5 s, queued) and convert mutation `onSuccess` handlers to it.
**Effort:** M
**Blocks phase:** Phase C

#### FE-002 — Destructive actions use `window.confirm` in 12 places
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/modules/**` — 12 `window.confirm` calls (e.g. `org/OrgMasterDataPage.tsx:196`, `shifts/ShiftDetailPage.tsx`, `leave/LeaveTypesPage.tsx`, `employees/EmployeeSubresources.tsx`)
**Evidence:**
```ts
if (window.confirm(
  `Delete this ${entityLabel.toLowerCase()}? This action cannot be undone from the UI.`
)) { deleteMutation.mutate(item) }
```
**Expected:** `DESIGN_SYSTEM.md` §7.6 defines Modal/Dialog components; README §15 requires "Confirmation before destructive actions".
**Actual:** The browser's native dialog is used. It is unbranded, cannot show the record name or consequence, cannot be styled, traps focus in a way the app cannot control, and cannot offer a typed confirmation for high-risk deletes.
**Impact:** Every destructive action looks unfinished, and the message cannot carry context (which department? how many employees reference it?).
**Fix (proposed):** Build `ConfirmDialog` (title, description, confirm label, `destructive` variant, async pending state, focus trap, Escape/backdrop close) and replace all 12 call sites.
**Effort:** M
**Blocks phase:** Phase C

#### FE-003 — Every list page re-implements table markup, loading, empty and pagination
**Severity:** MEDIUM
**Area:** Frontend
**Where:** 20+ files, e.g. `employees/EmployeesPage.tsx:150-240`, `attendance/AttendanceListPage.tsx:380-470`, `leave/LeaveApprovalsPage.tsx:110-175`, `org/OrgMasterDataPage.tsx:300-430`
**Evidence:**
```text
$ grep -rho "<th " frontend/src/modules | wc -l
25
$ grep -rho "<table" frontend/src/modules | wc -l
14
$ grep -rho "bg-white rounded-xl" frontend/src/modules | wc -l
114
```
**Expected:** One `DataTable` primitive (columns, rows, loading skeleton, empty state, error state, pagination, optional sort).
**Actual:** 14 hand-written tables with subtly different header classes, four different pagination implementations (the shared `Pagination.tsx`, plus inline Previous/Next in `ShiftsPage`, `AttendanceListPage` and `PlatformTenantsPage`) and three different empty-state paddings. No table supports sorting.
**Impact:** Any table change is an N-file change; defects (missing `scope`, inconsistent page-size, no sort) recur per page. This is the single largest source of the "still looks like a skeleton" impression.
**Fix (proposed):** Build `DataTable<T>` on top of the existing `Pagination`, then migrate module by module (employees → org → shifts → attendance → leave → audit).
**Effort:** L
**Blocks phase:** Phase C

#### FE-004 — Filter dropdowns silently truncate at 100 records with no search
**Severity:** MEDIUM
**Area:** Frontend
**Where:** `attendance/AttendanceListPage.tsx:109-118`, `employees/EmployeesPage.tsx:36-44`, `shifts/ShiftsPage.tsx:44-55`, `org/DepartmentsPage.tsx:11-19`
**Evidence:**
```tsx
api.get<PageResponse<EmployeeSummary>>('/employees', {
  params: { page: 0, size: 100, employmentStatus: 'ACTIVE' },
})
```
**Expected:** A filter for "employee" must be able to select any employee the user may see.
**Actual:** Only the first 100 active employees are offered (backend clamps `size` to 100). Beyond that, the 101st employee simply cannot be selected, with no hint that the list is truncated.
**Impact:** HR at a 150-person tenant cannot record attendance or filter records for 50 of their staff. This is a functional ceiling that arrives without warning as a company grows.
**Fix (proposed):** Replace with a searchable combobox (`EmployeePicker`) that queries `/employees?q=` with debounce, or at minimum render "Showing first 100 — type to search" plus server-side search.
**Effort:** M
**Blocks phase:** Phase E

#### FE-005 — Loading states are plain text, not skeletons, outside the dashboard
**Severity:** MEDIUM
**Area:** UX
**Where:** `org/OrgMasterDataPage.tsx:296-300`, `employees/EmployeesPage.tsx:138-142`, `shifts/ShiftsPage.tsx:172-176`, `leave/LeaveApprovalsPage.tsx:70-78`, and 12 more
**Evidence:**
```tsx
{listQuery.isLoading && (
  <div className="bg-white rounded-xl border border-border-default shadow-sm p-6 text-text-secondary">
    Loading {entityLabelPlural.toLowerCase()}...
  </div>
)}
```
**Expected:** `DESIGN_SYSTEM.md` §7 loading rules; the dashboard already ships `SkeletonCards`.
**Actual:** A sentence in a white box replaces the whole table, so the page height jumps twice on every navigation. `SkeletonCards` exists but is private to `modules/dashboard/DashboardCards.tsx`.
**Impact:** Perceived performance is worse than actual (queries return in <300 ms locally), and every navigation flashes a layout shift.
**Fix (proposed):** Promote a shared `Skeleton` (and `SkeletonTable`, `SkeletonCard`) primitive; render row-shaped skeletons inside tables and card-shaped ones in stat rows.
**Effort:** S
**Blocks phase:** Phase C

#### FE-006 — Error handling is a per-page copy with no shared ErrorState or error boundary
**Severity:** MEDIUM
**Area:** Frontend
**Where:** `frontend/src/main.tsx`, `frontend/src/App.tsx` (no error boundary); 14 near-identical red boxes across `modules/**`
**Evidence:**
```tsx
{query.isError && (
  <div className="bg-white rounded-xl border border-border-default shadow-sm p-6">
    <p className="text-red-700 text-sm">Unable to load shifts.</p>
    <button onClick={() => query.refetch()} className="mt-3 …">Retry</button>
  </div>
)}
```
**Expected:** One `ErrorState` (message, optional code, retry) plus a route-level `ErrorBoundary` so a render crash does not blank the shell.
**Actual:** 14 bespoke copies, none of which shows the server's `code` or `correlationId`, and no boundary at all — a thrown render error unmounts the whole app to a white screen.
**Impact:** Support gets "it says Unable to load" with no code; a single bad date string can take down the entire session instead of one panel.
**Fix (proposed):** Build `ErrorState` (uses `apiErrorMessage` + `code` + `correlationId`) and `AppErrorBoundary`; adopt both alongside `DataTable`.
**Effort:** S
**Blocks phase:** Phase C

#### FE-007 — No sorting on any collection endpoint or table
**Severity:** GAP
**Area:** Frontend
**Where:** all `*Page.tsx` list screens; controllers fix `Sort` server-side (e.g. `AttendanceController.java:98-100`, `PlatformTenantController.java:45-46`)
**Evidence:**
```java
PageRequest.of(..., Sort.by(Sort.Direction.DESC, "attendanceDate")
        .and(Sort.by(Sort.Direction.DESC, "createdAt")))
```
**Expected:** README §16: "Use pagination, filtering **and sorting** for collection endpoints."
**Actual:** Sort order is hard-coded per endpoint; no request parameter exists and no header is clickable. `API_DESIGN.md` never documents a `sort` parameter either — so this is a contract omission, not only a UI one.
**Impact:** HR cannot sort employees by joining date or leave requests by days; the documented capability is absent end to end.
**Fix (proposed):** Add `sort` (allow-listed fields per endpoint) to the list contract, then make `DataTable` headers toggle it. Do it with the `DataTable` build, not before.
**Effort:** M
**Blocks phase:** Phase E

#### FE-008 — `AttendanceListPage` refetches before its filter state commits
**Severity:** LOW
**Area:** Frontend
**Where:** `frontend/src/modules/attendance/AttendanceListPage.tsx:299-306`
**Evidence:**
```tsx
onSubmit={(event) => {
  event.preventDefault()
  setPage(0)
  recordsQuery.refetch()      // fires with the previous from/to in the key
}}
```
**Expected:** One request per filter application, with the new values.
**Actual:** `refetch()` runs immediately using the *old* query key, then the re-render with new `from`/`to`/`page` triggers a second request. DevTools shows two calls per Apply.
**Impact:** Double load on the heaviest list endpoint and a brief flash of stale rows; harmless but it is the kind of bug that becomes a support ticket ("it shows yesterday's data first").
**Fix (proposed):** Delete the `refetch()` call — the query key already includes every filter — and add `setPage(0)` only.
**Effort:** S
**Blocks phase:** Phase E

#### FE-009 — Production bundle is a single 863 kB chunk with no route-level code splitting
**Severity:** LOW
**Area:** Frontend
**Where:** `frontend/src/routes/index.tsx` (all pages statically imported), `npm run build` output
**Evidence:**
```text
dist/assets/index-BTn_3Ilg.js   863.43 kB │ gzip: 226.13 kB
(!) Some chunks are larger than 500 kB after minification.
```
**Expected:** Lazy route modules for module pages; the shell and login should not carry the entire HR suite.
**Actual:** Every page, including platform admin and audit, is in the initial bundle. The Vite warning is emitted on every build and ignored.
**Impact:** First load on a 3G Indian mobile connection (the target market) pays ~226 kB gzip before login. Perf work is cheap here — no library is involved.
**Fix (proposed):** Convert module routes to `React.lazy` + a `<Suspense>` fallback in the shell; target < 300 kB initial.
**Effort:** S
**Blocks phase:** Phase F

#### FE-010 — Frontend tests cover rendering, not behaviour contracts
**Severity:** LOW
**Area:** Frontend
**Where:** `frontend/src/modules/dashboard/*.test.tsx`, `frontend/src/modules/attendance/*.test.tsx`
**Evidence:**
```text
Test Files  33 passed (33)
Tests       139 passed (139)
```
Tests assert text presence (e.g. `expect(screen.getByText('Review leave approvals')))` and do not cover the permission-gated variants, the `canLink` 404, or the mobile drawer.
**Expected:** README §22 lists "Route protection, role-based navigation, API error handling" as frontend test targets.
**Actual:** Route protection and `RequirePermission` are covered (4 tests); role-based *navigation* (the Sidebar) has no test at all, and no test exercises a 403/404 dashboard response.
**Impact:** The two highest-severity frontend findings in this audit (NAV-001, DASH-004) would both have been caught by one test each.
**Fix (proposed):** Add `DashboardLayout.test.tsx` (four roles: visible items, hidden items, no dead Audit Log) and dashboard error-state tests for 403/404-`canLink`.
**Effort:** S
**Blocks phase:** Phase C

---

### 2.6 Dashboard (admin / manager / employee / platform)

#### DASH-001 — Admin attendance overview omits Half Day and Work From Home
**Severity:** HIGH
**Area:** UX
**Where:** `frontend/src/modules/dashboard/AdminDashboard.tsx:14-25`
**Evidence:**
```tsx
const ATTENDANCE_CHIPS = [
  { key: 'present',  label: 'Present',    … },
  { key: 'absent',   label: 'Absent',     … },
  { key: 'onLeave',  label: 'On leave',   … },
  { key: 'weeklyOff',label: 'Weekly off', … },
  { key: 'holiday',  label: 'Holiday',    … },
  { key: 'notMarked',label: 'Not marked', … },
] as const        // halfDays and workFromHome are never rendered
```
**Expected:** `DESIGN_SYSTEM.md` §6.1 Section 3: "Display: Present. Absent. **Half Day**. On Leave. Not Marked." `API_DESIGN.md` returns `workFromHome` and `halfDays`.
**Actual:** Both are rendered nowhere. Because `present` already includes `workFromHome`, HR cannot see how many of the "present" people are remote — the one number a hybrid-work Indian employer most wants.
**Impact:** A documented dashboard section is incomplete; the admin must open Attendance Records to answer "how many are WFH today?".
**Fix (proposed):** Render all nine counts; show `present` with a "incl. N WFH" sub-label and a separate Half day chip. Add a `HalfDay` tone token so the chip is not a raw amber.
**Effort:** S
**Blocks phase:** Phase D

#### DASH-002 — Manager team attendance drops four of the eight returned counts
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/modules/dashboard/ManagerDashboard.tsx:104-125`
**Evidence:**
```tsx
Present {dashboard.teamAttendanceToday.present}
Absent {dashboard.teamAttendanceToday.absent}
On leave {dashboard.teamAttendanceToday.onLeave}
Not marked {dashboard.teamAttendanceToday.notMarked}
// workFromHome, halfDays, weeklyOff, holiday are not rendered
```
**Expected:** `API_DESIGN.md`: "`teamAttendanceToday` uses exactly the same status set and definition as the admin `attendanceToday`… The same roster therefore produces the same present/work-from-home/half-day split on both dashboards."
**Actual:** The two dashboards deliberately produce the same payload and then render *different* subsets, so the documented parity is not achieved in the UI.
**Impact:** A manager and an HR admin looking at the same team see different levels of detail, which reads as a data inconsistency.
**Fix (proposed):** Extract a single `<AttendanceBreakdown counts={…}/>` used by admin and manager; the parity then holds by construction.
**Effort:** S
**Blocks phase:** Phase D

#### DASH-003 — Platform dashboard never shows `inactiveTenants`
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/modules/dashboard/PlatformDashboard.tsx:66-80`, `frontend/src/modules/dashboard/types.ts:162-166`
**Evidence:**
```tsx
<StatCard label="Total tenants" value={dashboard.tenants.totalTenants} />
<StatCard label="Active tenants" value={dashboard.tenants.activeTenants} tone="positive" />
<StatCard label="Suspended tenants" value={dashboard.tenants.suspendedTenants} tone="danger" />
```
**Expected:** `API_DESIGN.md` platform table lists four counters including `inactiveTenants`.
**Actual:** Three cards; the total cannot be reconciled with the parts (same arithmetic credibility problem as BE-002).
**Impact:** Platform operators cannot see dormant tenants, which is the population they need to act on.
**Fix (proposed):** Add the fourth card and a "needs attention" grouping; see DASH-009 for the missing action.
**Effort:** S
**Blocks phase:** Phase D

#### DASH-004 — The documented `canLink: false` state is not handled on either self-service dashboard
**Severity:** HIGH
**Area:** UX
**Where:** `frontend/src/modules/dashboard/ManagerDashboard.tsx:71-84`, `frontend/src/modules/dashboard/EmployeeDashboard.tsx:61-74`
**Evidence:**
```tsx
if (query.isError) {
  return (… <ErrorCard message="Unable to load the team dashboard."
                      onRetry={() => query.refetch()} /> )
}
// grep canLink frontend/src → 0 matches
```
**Expected:** `API_DESIGN.md`: "When no employee is linked, the endpoint returns `404` with `{"canLink": false}` so the UI can offer linking instead of a generic error."
**Actual:** Both dashboards render a generic failure with a Retry button that can never succeed. The correct pattern already exists one file away — `MyProfilePage.tsx:17-20` inspects `isAxiosError` + `status === 404` and renders "No employee profile is linked to your account yet…".
**Impact:** A newly created manager or employee account lands on a dashboard that appears broken, with no instruction. This is the first screen after login for every non-admin, so it is the highest-visibility defect in the product.
**Fix (proposed):** Handle 403 and 404 separately in every dashboard: 404 → the "ask HR to link your record" panel (shared `EmployeeLinkRequired` component); 403 → `AccessDenied`; anything else → `ErrorState`.
**Effort:** S
**Blocks phase:** Phase D

#### DASH-005 — A new tenant's dashboard is all zeros with no next action
**Severity:** HIGH
**Area:** UX
**Where:** `frontend/src/modules/dashboard/AdminDashboard.tsx:60-160` (no zero-state branch)
**Evidence:**
```tsx
{dashboard.employees && (
  <div className="grid …">
    <StatCard label="Total employees" value={dashboard.employees.totalEmployees} />   // 0
    …
```
**Expected:** The user's stated goal is "good functionality"; `DESIGN_SYSTEM.md` §6.4 rule 4 requires meaningful empty states.
**Actual:** A tenant that has just registered (the normal first session) sees `0` six times, an empty holiday list and an empty activity list. Nothing says "Add your first employee", "Create a department", "Configure a leave policy" or "Create a shift" — even though those are the exact prerequisites for every other module.
**Impact:** Onboarding dead-ends at the first screen. The dashboard reports absence of data instead of directing the next step, which is the difference between a skeleton and a product.
**Fix (proposed):** Add a setup checklist card driven by cheap counts the dashboard already has: employees = 0 → "Add employees"; no departments → "Create departments"; no leave types → "Configure leave"; no shifts → "Create a shift". Hide it once all four are non-zero. See the plan's dashboard spec for the exact acceptance criteria.
**Effort:** M
**Blocks phase:** Phase D

#### DASH-006 — No charts or trends anywhere in the product
**Severity:** GAP
**Area:** UX
**Where:** `MASTER_ROADMAP.md:274` ("No charts, trend visualizations, exports, or dashboard notifications"), `frontend/package.json` (no chart library)
**Evidence:**
```markdown
- **No charts, trend visualizations, exports, or dashboard notifications** - views use
  cards, small CSS bars, and tables only; charts/trends, CSV/PDF export, and dashboard
  notifications are deferred.
```
**Expected:** `DESIGN_SYSTEM.md` §6.4 "Dashboard Chart Rules" defines eight rules for charts that the product does not have.
**Actual:** A deliberate, documented deferral — correctly classified as a GAP, not a bug. Note that the same paragraph claims "cards, small CSS bars, and tables": there are no CSS bars on any dashboard today, so the description overstates what was built.
**Impact:** Attendance trend (the one chart HR actually uses — "are we getting worse?") is missing from the admin dashboard.
**Fix (proposed):** Implement two charts with no new dependency first (CSS/SVG bars): 7-day attendance trend and leave-by-type distribution. Only add a chart library if interaction (tooltip/zoom) is required.
**Effort:** M
**Blocks phase:** Phase D

#### DASH-007 — Manager team-leave calendar uses the browser clock, not the tenant timezone
**Severity:** MEDIUM
**Area:** Frontend
**Where:** `frontend/src/modules/dashboard/ManagerDashboard.tsx:20,87`, `frontend/src/modules/dashboard/ManagerDashboard.tsx:30-46`
**Evidence:**
```tsx
const FALLBACK_TODAY = isoDate(new Date())          // module load, browser local time
...
const calendarStart = dashboard.teamAttendanceToday?.date ?? FALLBACK_TODAY
const days = buildDays(calendarStart)
```
**Expected:** `DATABASE_DESIGN.md` "Time Handling": business dates are tenant-local (`org_organization_profiles.time_zone`, default `Asia/Kolkata`); the backend returns `teamAttendanceToday.date` in tenant time.
**Actual:** When `teamAttendanceToday` is not permitted (a manager with `LEAVE_REQUEST_READ_TEAM` but not `ATTENDANCE_TEAM_READ` — a legal combination), the grid falls back to the browser's local date captured at module import. A manager in Dubai, or a tab left open past midnight, gets a 14-day grid shifted by one day relative to the leave ranges the API returned.
**Impact:** Leave bars appear on the wrong dates — a correctness error in a visual that managers use to plan cover.
**Fix (proposed):** Return the tenant-local `today` with the manager payload (or reuse `teamLeaveCalendar` dates), and build the grid from that value only; never fall back to `new Date()`.
**Effort:** S
**Blocks phase:** Phase D

#### DASH-008 — Check-in/check-out buttons disappear with no explanation of why
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/modules/dashboard/EmployeeDashboard.tsx:190-215`
**Evidence:**
```tsx
{dashboard.todayAttendance.canCheckIn && canCheckIn && (<button …>Check in</button>)}
{dashboard.todayAttendance.canCheckOut && canCheckOutPermission && (<button …>Check out</button>)}
```
**Expected:** `DESIGN_SYSTEM.md` §6.2: "The check-in/check-out functionality must be prominent and must reflect actual backend state."
**Actual:** When both flags are false the action area is empty. The user is not told whether they already checked in, are on leave, are in a locked period, or lack the permission. `status` is rendered as a raw enum (`PRESENT`, `ON_LEAVE`) slightly above, but nothing connects it to the missing button.
**Impact:** Employees tap around, reload, and ask HR. The single most frequent employee action has no failure explanation.
**Fix (proposed):** Always render the action row; when an action is unavailable, render a disabled button plus a reason line derived from `status`/`checkInAt`/`checkOutAt`/permission ("You checked in at 09:12", "You are on approved leave today", "This month is locked").
**Effort:** S
**Blocks phase:** Phase D

#### DASH-009 — Platform dashboard has no action and no drill-down
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/modules/dashboard/PlatformDashboard.tsx:57-100`
**Evidence:**
```tsx
<SectionCard title="Recently created tenants"> … </SectionCard>
// only the 5 most recent tenants; no link to /dashboard/platform/tenants
```
**Expected:** Design guidance for every dashboard: a clear next action.
**Actual:** The "recently created tenants" rows are static text — not links — and there is no "View all tenants" affordance even though the page exists at `/dashboard/platform/tenants`. Suspended tenants (the population needing action) are counted but never listed.
**Impact:** The platform dashboard is a read-only poster; an operator must remember the sidebar item to do anything.
**Fix (proposed):** Make rows link to the tenant row in the registry (anchor or filter), add "View all tenants", and add a "Suspended tenants" list (needs one extra `recentTenants`-style query or a `status` filter on the list endpoint).
**Effort:** S
**Blocks phase:** Phase D

#### DASH-010 — Dashboard content is capped at 1152 px inside a 1440 px shell
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:534` (`max-w-[1440px]`), `AdminDashboard.tsx:60`/`ManagerDashboard.tsx:91`/`EmployeeDashboard.tsx:84` (`max-w-6xl`), `PlatformDashboard.tsx:57` (`max-w-5xl`)
**Evidence:**
```tsx
// shell
<div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6">
// each dashboard
<div className="max-w-6xl mx-auto space-y-4">   // 1152px
<div className="max-w-5xl mx-auto space-y-4">   // 1024px
```
**Expected:** `DESIGN_SYSTEM.md` §4.4: max content width ~1440 px, "Avoid unnecessarily narrow layouts", "Allow wide tables to use available horizontal space".
**Actual:** Every dashboard re-narrows itself, and each narrows to a different width. On a 1440 px laptop the admin dashboard leaves ~290 px of dead space, and the platform dashboard ~420 px. Module pages repeat the same `max-w-6xl`.
**Impact:** The product looks like a template with a white margin rather than a designed dashboard; wide screens (the HR norm) are wasted.
**Fix (proposed):** Remove page-level `max-w-*` and let the shell own the width; where a page genuinely needs a narrow column (auth, single-form), opt in explicitly via a `PageContainer width="narrow"` primitive.
**Effort:** S
**Blocks phase:** Phase C

#### DASH-011 — Dashboard period context and freshness are invisible
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/modules/dashboard/AdminDashboard.tsx:28-33`, `frontend/src/main.tsx:8-13`
**Evidence:**
```tsx
const query = useQuery({
  queryKey: ['dashboard', 'admin'], queryFn: fetchAdminDashboard,
  retry: false, staleTime: 0,
})
// global default: refetchOnWindowFocus: false
```
**Expected:** A "today" dashboard should say what "today" means (tenant date) and when it was last refreshed.
**Actual:** `staleTime: 0` marks data stale immediately but `refetchOnWindowFocus: false` means it never refetches on return; there is no manual refresh and no "as of 14:32" line. The attendance date is only visible inside the section title for admins, not for managers or employees.
**Impact:** HR leaves the tab open, comes back after lunch, and reads morning numbers as current. There is no way to force an update short of a page reload.
**Fix (proposed):** Show `lastUpdated` (from `query.dataUpdatedAt`) with a Refresh button and the tenant date in the page header; set `refetchOnWindowFocus: true` for dashboard queries only.
**Effort:** S
**Blocks phase:** Phase D

#### DASH-012 — Recent activity is an enum-derived sentence with no link to the record
**Severity:** LOW
**Area:** UX
**Where:** `backend/src/main/java/com/vrevium/hris/dashboard/service/AdminDashboardService.java:200-212`, `frontend/src/modules/dashboard/AdminDashboard.tsx:175-200`
**Evidence:**
```java
String words = event.getAction().replace('_', ' ').toLowerCase(Locale.ROOT);
String sentence = Character.toUpperCase(words.charAt(0)) + words.substring(1);
return event.getEntityType() == null ? sentence
        : sentence + " (" + event.getEntityType() + ")";
```
**Expected:** `DESIGN_SYSTEM.md` §6.1 Section 6: "Display meaningful recent activities… Avoid displaying sensitive employee information unnecessarily."
**Actual:** Activity reads "Employee created (EMPLOYEE)" / "Leave approved (LEAVE_REQUEST)". `referenceId` is returned but never turned into a link, and there is no "view all" link to the audit log.
**Impact:** The panel is decorative: it cannot be acted on, and it does not answer "who/what/which record".
**Fix (proposed):** Map action → human phrase ("Ravi Kumar's leave was approved") with the actor name already supplied, link `referenceId` to the entity route when one exists, and add "View all activity" → `/dashboard/audit-log`.
**Effort:** M
**Blocks phase:** Phase D

#### DASH-013 — Employee dashboard renders raw enums instead of labels
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/modules/dashboard/EmployeeDashboard.tsx:146-152, 300-306`
**Evidence:**
```tsx
<dd className="font-medium text-text-primary">
  {dashboard.profile.employmentStatus}          // "ON_NOTICE"
</dd>
…
<span …>{request.status}</span>                  // "PENDING"
```
**Expected:** `DESIGN_SYSTEM.md` §3.3: status must be communicated consistently with semantic colours plus meaningful text; `StatusBadge` already exists.
**Actual:** Raw database enums with underscores are shown to employees in the one place they look first. Other screens use `StatusBadge`/`statusLabel`.
**Impact:** Small but constant polish failure that makes the flagship employee screen look unfinished.
**Fix (proposed):** Use `StatusBadge` and the existing `statusLabel()` helpers from the attendance/leave modules.
**Effort:** S
**Blocks phase:** Phase D

---

### 2.7 Sidebar and navigation

#### NAV-001 — The `System` group bypasses permission filtering
**Severity:** HIGH
**Area:** Frontend
**Where:** `frontend/src/layouts/DashboardLayout.tsx:240-246, 300-313`
**Evidence:**
```tsx
{ title: 'System',
  items: [...systemNavigation, ...(isPlatformAdmin ? platformNavigation : [])] },
// every other group:
{ title: 'People',
  items: peopleNavigation.filter((item) => canAccess(item.permission, item.anyPermissions)) },
```
**Expected:** `DESIGN_SYSTEM.md` §4.2 rule 2: "Only authorized modules should appear." `systemNavigation` declares `permission: 'AUDIT_LOG_READ'` on the Audit Log item.
**Actual:** The declared permission is ignored because the group is the only one built without `.filter(canAccess)`. Every authenticated user — employee, manager, platform admin (who has no tenant permission at all) — sees "Audit Log". Clicking it renders `AccessDenied`.
**Impact:** A guaranteed dead link for ~90 % of users, plus an invitation to probe a security surface. This is the clearest "unfinished sidebar" defect.
**Fix (proposed):** Apply `.filter(canAccess)` to the System group exactly like the others, and add `DashboardLayout.test.tsx` asserting an `EMPLOYEE` sees no Audit Log.
**Effort:** S
**Blocks phase:** Phase C

#### NAV-002 — No account menu in the header; the avatar is decorative
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:523-536`
**Evidence:**
```tsx
<div className="flex items-center gap-2">
  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-blue/10 …"
       title={user?.email}>
    <span aria-hidden="true">{initial}</span>
    <span className="sr-only">{displayName}</span>
  </div>
  <span className="hidden max-w-[12rem] truncate …">{displayName}</span>
</div>
```
**Expected:** `DESIGN_SYSTEM.md` §4.3 header elements include "Account dropdown" and "Account dropdown must contain relevant account actions. Logout must use the application's actual logout functionality."
**Actual:** The avatar is a `div` with no interaction, no menu, no "My profile", no "Sign out". Logout exists only at the bottom of the sidebar (which is off-screen on mobile when the drawer is closed).
**Impact:** On a phone, signing out requires opening the drawer first; on desktop the header looks incomplete against the design spec.
**Fix (proposed):** Build `AccountMenu` (avatar button, `aria-haspopup="menu"`, keyboard nav, items: My profile, My team, Sign out) and remove the duplicate sidebar logout or keep both.
**Effort:** M
**Blocks phase:** Phase C

#### NAV-003 — Notification bell is a dead control
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:512-521`
**Evidence:**
```tsx
<button type="button"
  className="relative rounded-lg p-2 …"
  aria-label="Notifications">
  <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
</button>
```
**Expected:** Either a working surface (unread count + panel) or no control. `MASTER_ROADMAP.md:274` lists dashboard notifications as deferred.
**Actual:** A button with no `onClick`, no unread state and no panel. Its `relative` class hints at a badge that was never added.
**Impact:** Users click it, nothing happens, and they conclude the app is broken. A dead control is worse than an absent one.
**Fix (proposed):** Remove the bell until notifications exist, or implement the minimal honest version (badge with pending-approval count for approvers, linking to the approvals page) — the data already exists in the dashboards.
**Effort:** S (remove) / M (implement)
**Blocks phase:** Phase C

#### NAV-004 — Mobile drawer is not removed from the tab order, has no Escape, no focus trap, no scroll lock
**Severity:** HIGH
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:352-362, 468-478`
**Evidence:**
```tsx
<aside aria-label="Main navigation"
  className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-brand-navy …
    ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 …`}>
...
<button className="… lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
```
(No `inert`, `aria-hidden`, `aria-expanded`, `aria-controls`, `keydown`/Escape handler, focus trap or body-scroll lock anywhere in the file.)
**Expected:** `DESIGN_SYSTEM.md` §4.2 rule 7 ("drawer on mobile devices") and rule 6 ("support keyboard interaction"); WCAG 2.1 2.1.1/2.4.3.
**Actual:** The off-canvas panel is translated but never hidden from assistive tech or the tab order, so a keyboard user on a phone tabs through 20 invisible links before reaching the page. There is no way to close it with Escape, focus is not moved into the drawer on open nor returned to the trigger on close, and the page scrolls behind it.
**Impact:** Navigation is effectively unusable without a pointer on mobile, and invisible-focus is a classic audit failure.
**Fix (proposed):** When closed on mobile use `hidden`/`inert` + `aria-hidden="true"`; on open move focus to the close button, trap Tab, close on Escape and on backdrop click, lock `document.body` overflow, and mirror state with `aria-expanded`/`aria-controls` on the trigger.
**Effort:** M
**Blocks phase:** Phase C

#### NAV-005 — Collapsed sidebar leaves icon-only links with no accessible name
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:405-435`
**Evidence:**
```tsx
<NavLink … title={collapsed ? item.name : undefined}
  className={…}>
  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
  <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{item.name}</span>
</NavLink>
```
**Expected:** `DESIGN_SYSTEM.md` §4.2 rule 5: "Tooltips must appear for collapsed icon-only navigation."
**Actual:** Collapsing applies `lg:hidden` to the label, which removes it from the accessibility tree; the only remaining name source is the native `title` attribute, which is not exposed by most screen readers and appears after a ~1 s delay (and never on touch).
**Impact:** Screen-reader and keyboard users cannot identify navigation when collapsed; sighted users get a slow native tooltip that ignores the design system entirely.
**Fix (proposed):** Add `aria-label={item.name}` to the link (always), and replace `title` with a styled `Tooltip` on hover/focus for the collapsed state; keep the label node but visually hide it with `sr-only` instead of `hidden`.
**Effort:** S
**Blocks phase:** Phase C

#### NAV-006 — Sidebar information architecture diverges from the design spec
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:47-260`
**Evidence:**
```text
Main:         Dashboard, My Profile, My Team, My Shift
Attendance:   My Attendance, My Regularizations, Attendance Records, Review Requests,
              Attendance Policy, Holidays, Period Locks
Leave:        My Leave, Leave Approvals, Leave Types, Leave Policies, Leave Balances
People:       Employees, Shifts
Organization: Profile, Departments, Designations, Branches, Work Locations, Employment Types
System:       System Health, Audit Log, [Tenants, Platform Audit]
```
**Expected:** `DESIGN_SYSTEM.md` §4.2 "Navigation Sections": tenant admin = Dashboard, Organization, Employees, Attendance, Leave, **Shifts**, Settings; employee = My Dashboard, My Profile, My Attendance, My Leave, My Shift (a self-service group).
**Actual:** "Shifts" is grouped under People; there is no Settings; self-service and administrative items are interleaved inside each module group (e.g. "My Attendance" sits above "Attendance Records"), so an HR admin's sidebar mixes personal and management tasks with no visual distinction. Organization is a flat list of six sibling master-data screens.
**Impact:** The sidebar cannot be scanned by role: a manager looking for "My Leave" scans three groups. This is the "good sidebar layout" the user asked for and it is not yet there.
**Fix (proposed):** Adopt the spec's groups with a role-aware "Mine" group first (My Dashboard/Profile/Attendance/Leave/Shift), then module groups (People → Employees/Shifts; Time → Attendance/Leave; Organization → 6 items + Settings). See the plan's Section 4 sidebar IA for the exact mapping.
**Effort:** M
**Blocks phase:** Phase C

#### NAV-007 — Breadcrumb shows two levels and loses the section and the detail context
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:330-345, 490-510`
**Evidence:**
```tsx
const currentItem = allNavigationItems
  .filter((item) => location.pathname === item.href || location.pathname.startsWith(`${item.href}/`))
  .sort((a, b) => b.href.length - a.href.length)[0]
…
<Link to="/dashboard">Dashboard</Link> / {currentItem.name}
```
**Expected:** `DESIGN_SYSTEM.md` §4.3: "Breadcrumbs must represent the current navigation hierarchy."
**Actual:** Only "Dashboard / Employees" is ever shown; `/dashboard/employees/{id}/edit` reads "Dashboard / Employees", the group ("People") never appears, and `currentItem` is resolved from all nav items including ones the user cannot access.
**Impact:** Users lose their place on deep screens (employee detail, shift detail, attendance detail), and the breadcrumb can name a section they were denied.
**Fix (proposed):** Resolve the trail from the matched route handles (`useMatches()` with `handle: {crumb}`) so each route contributes its own label; filter by permission.
**Effort:** S
**Blocks phase:** Phase C

#### NAV-008 — No skip link, and `main` has no landmark id
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:529-537`
**Evidence:**
```tsx
<main className="min-h-[calc(100vh-4rem)] bg-surface-bg">
  <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6">
```
**Expected:** WCAG 2.4.1 bypass blocks; `DESIGN_SYSTEM.md` §14 accessibility requirements.
**Actual:** Keyboard users must tab through the brand link, 20+ nav links, user block and sign-out before reaching page content on every navigation.
**Impact:** Keyboard and switch users pay ~25 tab presses per page change — tolerable once, punishing across a 60-page HR session. It is also a documented WCAG 2.4.1 failure.
**Fix (proposed):** Add a visually-hidden-until-focused "Skip to content" link targeting `<main id="main">` with `tabIndex={-1}`.
**Effort:** S
**Blocks phase:** Phase C

#### NAV-009 — Collapse state and mobile drawer state are not persisted
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:277-278`
**Evidence:**
```tsx
const [sidebarOpen, setSidebarOpen] = useState(false)
const [collapsed, setCollapsed] = useState(false)
```
**Expected:** A user who prefers the icon rail keeps it across reloads.
**Actual:** Both reset on every full page load (and the drawer does not reset on route change in a way that matters, since it is closed by the item's `onClick`).
**Impact:** Friction for the power users (HR admins) the rail is designed for; no data risk.
**Fix (proposed):** Persist `collapsed` in `localStorage` under a namespaced key (`vrevium.sidebar.collapsed`) and read it during shell init.
**Effort:** S
**Blocks phase:** Phase C

#### NAV-010 — Brand block, user block and tenant label show machine identifiers
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/layouts/DashboardLayout.tsx:337-339, 505`
**Evidence:**
```tsx
const tenantLabel = user?.tenantSlug ?? 'Platform Administration'
…
<span className="hidden text-sm text-text-secondary sm:block">{tenantLabel}</span>
```
**Expected:** `DESIGN_SYSTEM.md` §4.3: "Current organization name" / "Organization context must be visible to tenant users."
**Actual:** `tenantSlug` (`acme-pvt-ltd-3f2a`) is rendered where the organisation *name* belongs, and the same string appears twice (header right + sidebar footer).
**Impact:** The header reads like a debug value; the tenant's own name is the thing that builds trust in a multi-tenant product.
**Fix (proposed):** Add `tenantDisplayName` to `/auth/me` (the value already exists on `tenant.tenants.display_name`) and render it; keep the slug as a tooltip/secondary line.
**Effort:** S
**Blocks phase:** Phase C

---

### 2.8 Design system and UX consistency

#### DS-001 — The design-system CSS layer is unused; modules hand-roll the same classes
**Severity:** HIGH
**Area:** Frontend
**Where:** `frontend/src/styles/components.css:3-124` vs `frontend/src/modules/**`
**Evidence:**
```text
$ grep -rho "btn-primary" --include=*.tsx frontend/src | wc -l
0
$ grep -rho 'className="card"' --include=*.tsx frontend/src | wc -l
0
$ grep -rho "badge-" --include=*.tsx frontend/src | wc -l
0
$ grep -rho "bg-white rounded-xl" --include=*.tsx frontend/src | wc -l
114
$ grep -rho "bg-brand-blue" --include=*.tsx frontend/src | wc -l
176
```
**Expected:** `DESIGN_SYSTEM.md` §7: "Reusable components must be developed before creating duplicate implementations across pages"; §3: "Developers must not independently introduce arbitrary colors, shadows, spacing values."
**Actual:** `.card`, `.btn`, `.btn-primary`, `.btn-gradient`, `.btn-secondary`, `.btn-destructive`, `.badge-*` are all defined and none is used. Instead there are 114 literal card wrappers and 176 literal primary buttons, each slightly different (`rounded-xl` vs `rounded-lg`, `p-4` vs `p-5` vs `p-6`, `shadow-sm` vs none).
**Impact:** The design system exists only on paper. Any visual change (radius, shadow, focus ring) must be applied 114+ times and will drift immediately. This is the root cause of the "skeleton MVP" look despite correct tokens.
**Fix (proposed):** Pick one layer as canonical — the React primitives (`Card`, `Button`, `Badge`) — delete or deprecate the unused CSS component classes, and migrate pages file by file with a lint rule (oxlint `no-restricted-syntax` on `bg-white rounded-xl`) to stop new literals.
**Effort:** L
**Blocks phase:** Phase C

#### DS-002 — No shared PageHeader; every page re-declares title, description and action
**Severity:** MEDIUM
**Area:** Frontend
**Where:** 20+ pages, e.g. `employees/EmployeesPage.tsx:66-84`, `shifts/ShiftsPage.tsx:100-121`, `leave/LeaveApprovalsPage.tsx:60-70`, `attendance/AttendanceListPage.tsx:206-228`
**Evidence:**
```tsx
<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
  <div>
    <h1 className="text-2xl font-semibold text-text-primary">Employees</h1>
    <p className="text-text-secondary mt-1">Directory of everyone employed in this tenant.</p>
  </div>
  {canWrite && (<Link … className="inline-flex px-4 py-2 …">New employee</Link>)}
</div>
```
**Expected:** `DESIGN_SYSTEM.md` §5.1 defines one required page-header structure (title, description, primary action on the right).
**Actual:** The block is copy-pasted with three different gaps (`gap-2`/`gap-4`), two different description margins (`mt-1` present/absent), and inconsistent mobile behaviour (some stack, some wrap). The primary action is a raw `<Link>` on some pages and a `<Button>` on others.
**Impact:** Visible vertical rhythm differences between pages; a header change is a 20-file change.
**Fix (proposed):** Build `PageHeader({title, description, actions, breadcrumb})` and adopt it on every route during the design pass.
**Effort:** M
**Blocks phase:** Phase C

#### DS-003 — Missing core primitives force per-page reinvention
**Severity:** GAP
**Area:** Frontend
**Where:** `frontend/src/components/` (present: `Button`, `Card`/`CardHeader`, `Badge`, `PasswordInput`, `FormFields`, `Pagination`, `StatusBadge`, `RequirePermission`; absent: `DataTable`, `PageHeader`, `Toast`, `ConfirmDialog`, `EmptyState`, `ErrorState`, `Skeleton`, `StatCard`, `ChartCard`, `Tabs`, `Drawer`, `Tooltip`, `Dropdown`, `Avatar`, `SearchInput`)
**Evidence:**
```text
frontend/src/components/
  FormFields.tsx  Pagination.tsx  RequirePermission.tsx  StatusBadge.tsx
  ui/Badge.tsx  ui/Button.tsx  ui/Card.tsx  ui/PasswordInput.tsx  ui/fieldStyles.ts
```
`SectionCard`, `StatCard`, `SkeletonCards`, `ErrorCard` and `EmptyState` exist only inside `modules/dashboard/DashboardCards.tsx` and are not importable by other modules.
**Expected:** The user's brief explicitly lists the primitives to build; `DESIGN_SYSTEM.md` §7 requires them before duplicate implementations.
**Actual:** Roughly half the list does not exist, and the five that do are trapped in the dashboard module.
**Impact:** Every module reimplements cards, empty states, error boxes and skeletons; the design drifts per screen (see DS-001).
**Fix (proposed):** Promote the dashboard cards into `components/ui`, then add the missing primitives in the priority order in the plan (Section 4.3).
**Effort:** L
**Blocks phase:** Phase C

#### DS-004 — Two form systems coexist
**Severity:** MEDIUM
**Area:** Frontend
**Where:** `modules/auth/*`, `modules/attendance/AttendanceListPage.tsx` (react-hook-form + zod) vs `modules/org/OrgMasterDataPage.tsx:186-215`, `modules/leave/LeaveTypesPage.tsx`, `modules/shifts/ShiftFormPage.tsx` (manual `useState` + hand-written validation)
**Evidence:**
```tsx
// OrgMasterDataPage — manual
const [values, setValues] = useState<Record<string, string>>(emptyValues)
const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
const handleSubmit = (event: FormEvent) => {
  const nextErrors: Record<string, string> = {}
  for (const field of fields) { if (field.required && !value) nextErrors[field.name] = … }
```
**Expected:** README §2.1 lists React Hook Form + Zod as the stack; `DESIGN_SYSTEM.md` §7.2 defines one input behaviour.
**Actual:** Auth and attendance use RHF+Zod; organisation, leave-type/policy and most shift forms use ad-hoc state and string comparison, with different error timing (submit-only vs on-blur) and different messages ("Department code is required" vs Zod's phrasing).
**Impact:** Validation rules drift between client and server and between screens; the same field on two pages behaves differently.
**Fix (proposed):** Standardise on RHF+Zod via a `FormField` wrapper set; convert master-data pages first because they share one component.
**Effort:** M
**Blocks phase:** Phase E

#### DS-005 — No tabs or sub-navigation on detail pages; content is stacked into very long pages
**Severity:** MEDIUM
**Area:** UX
**Where:** `frontend/src/modules/employees/EmployeeSubresources.tsx` (836 lines), `EmployeeDetailPage.tsx:120-273`, `ShiftDetailPage.tsx`
**Evidence:**
```text
836 frontend/src/modules/employees/EmployeeSubresources.tsx
273 frontend/src/modules/employees/EmployeeDetailPage.tsx
306 frontend/src/modules/shifts/ShiftDetailPage.tsx
```
**Expected:** `DESIGN_SYSTEM.md` §7 defines Tabs; detail screens group profile / addresses / contacts / documents / history / account.
**Actual:** Employee detail stacks six sub-resource panels (each a full card with its own form, table and error box) into one continuous scroll. There are no tabs anywhere in the product (0 occurrences of `role="tab"`).
**Impact:** HR scrolls thousands of pixels to reach documents; the page has no sense of structure and the browser's back button cannot return to a subsection.
**Fix (proposed):** Build `Tabs` (roving focus, `role="tablist"`, URL-synced via `?tab=`) and split employee detail into Profile / Employment / Addresses / Contacts / Documents / History / Account.
**Effort:** M
**Blocks phase:** Phase E

#### DS-006 — Status colours are redefined per module instead of using the semantic Badge
**Severity:** LOW
**Area:** Frontend
**Where:** `modules/shifts/ShiftsPage.tsx:22-33`, `modules/platform/PlatformTenantsPage.tsx:17-25`, `modules/attendance/format.ts` (`statusClass`), `modules/dashboard/AdminDashboard.tsx:14-21`
**Evidence:**
```tsx
// ShiftsPage — a second StatusBadge, local to the file
function StatusBadge({ active }: { active: boolean }) {
  return <span className={`… ${active ? 'bg-green-100 text-green-800'
                                      : 'bg-surface-muted text-text-secondary'}`}> …
```
**Expected:** One `Badge` with five semantic tones (`components/ui/Badge.tsx` already implements exactly `success|warning|error|info|neutral`).
**Actual:** Four independent implementations, each with its own palette and border policy; `AdminDashboard` chips use `bg-blue-100 text-blue-800` for Holiday while `statusClass` uses a different tone for the same status.
**Impact:** The same business state is a different colour on different screens — the fastest way to destroy trust in colour coding.
**Fix (proposed):** Delete the local implementations and route every status through `StatusBadge` → `Badge`; add a status→tone map in one place.
**Effort:** S
**Blocks phase:** Phase C

#### DS-007 — Every module's page-specific stylesheet is an empty placeholder
**Severity:** LOW
**Area:** Frontend
**Where:** `frontend/src/styles/pages/*.css` (6 files, 5 lines each, comments only)
**Evidence:**
```css
/*
 * Dashboard-specific styling (Section 6).
 * Prefer the shared components and Tailwind tokens; add rules here only when a
 * dashboard layout genuinely cannot be expressed with the shared system.
 */
```
**Expected:** Either real module styling or no file.
**Actual:** Six files loaded into the global bundle that contain nothing but a comment — evidence that the module design pass was scaffolded and never executed.
**Impact:** Cosmetic in the bundle; a useful honest signal that Phase E (module polish) has not started.
**Fix (proposed):** Delete the empty files (and their imports in `globals.css`) until a genuine rule is needed.
**Effort:** S
**Blocks phase:** Phase C

#### DS-008 — Gradient CTA variant exists but no primary flow uses it
**Severity:** LOW
**Area:** UX
**Where:** `frontend/src/components/ui/Button.tsx:6-12`, `frontend/src/styles/components.css:20-22`
**Evidence:**
```ts
export type ButtonVariant = 'primary' | 'gradient' | 'secondary' | 'destructive' | 'ghost'
gradient: 'bg-gradient-to-r from-brand-teal to-brand-blue text-white hover:opacity-90',
```
**Expected:** `DESIGN_SYSTEM.md` §3.4 restricts the gradient to important primary CTAs (Sign In, Register, Save Employee, Create Organization).
**Actual:** Auth screens use it (correct); no module CTA does. "New employee" and "Save" are flat `bg-brand-blue` literals that do not even use `<Button>`.
**Impact:** The brand's most distinctive element stops at the login screen; the product interior has no visual hierarchy.
**Fix (proposed):** Use `<Button variant="gradient">` for the one primary action on create/save flows, `<Button variant="primary">` elsewhere; ban raw button classes.
**Effort:** S
**Blocks phase:** Phase C

---

### 2.9 Docs and DoD drift

#### DOC-001 — `MASTER_ROADMAP.md` still describes the Phase 9 branch as the current state
**Severity:** MEDIUM
**Area:** Docs
**Where:** `docs/MASTER_ROADMAP.md:10-16`
**Evidence:**
```markdown
## Current State

**Branch:** `feat/phase-9-production-readiness` (Phase 9 complete)
**Last completed phase:** Phase 9 - Security and Production Readiness
**Active work:** None - Phase 9 verification complete (2026-12-06); initial release complete
**Next phase:** None - post-release enhancements only
```
**Expected:** The roadmap is the entry point for planning; it should name the branch actually checked out (`feat/frontend-design-overhaul`) and the active body of work (frontend design overhaul, `DESIGN_SYSTEM.md`).
**Actual:** The document tells a new engineer that nothing is in progress and points at a branch that is not checked out. It also declares "Next phase: None", so there is no slot for the work the user is asking for.
**Impact:** Any planning or handover that starts from this file starts from the wrong picture; the audit had to reconstruct the real state from git and the code.
**Fix (proposed):** Update `## Current State` to the design-overhaul branch and add a "Phase 10 — Frontend Design & Module Polish" section with the acceptance criteria from the plan.
**Effort:** S
**Blocks phase:** Phase B

#### DOC-002 — `DESIGN_SYSTEM.md` is not indexed and no phase owns it
**Severity:** MEDIUM
**Area:** Docs
**Where:** `docs/MASTER_ROADMAP.md:307-325` (Documentation Index)
**Evidence:**
```text
$ grep -n "DESIGN_SYSTEM" docs/MASTER_ROADMAP.md
(no results)
$ grep -rn "^#.*Design" docs/PHASE_*_REPORT.md
(no results)
```
**Expected:** Every authoritative doc appears in the index with a "Last Sync" value, and every spec change is owned by a phase report.
**Actual:** The 2,190-line design specification that governs the current work is referenced by no roadmap, no phase report and no DoD item.
**Impact:** Design work has no definition of done; there is no way to tell whether a screen is "finished" because the only standard is an unindexed document.
**Fix (proposed):** Add `DESIGN_SYSTEM.md` to the index and to the Phase 10 DoD (screenshots + component checklist per module).
**Effort:** S
**Blocks phase:** Phase B

#### DOC-003 — No design/UI phase report and no per-screen acceptance criteria anywhere
**Severity:** GAP
**Area:** Docs
**Where:** `docs/` (PHASE_1 … PHASE_9 only)
**Evidence:**
```text
PHASE_1_REPORT.md … PHASE_9_REPORT.md   (9 reports, all backend/security)
```
**Expected:** The user's goal is explicitly a frontend outcome; the repo's own process requires a phase report per delivery.
**Actual:** There is no PHASE_10 or DESIGN report, no screenshot set for any module, and no checklist that says what "done" looks like for the dashboard or sidebar.
**Impact:** Frontend work is unmeasurable; every reviewer applies a different standard.
**Fix (proposed):** Create `docs/PHASE_10_REPORT.md` with a per-route table (loading/empty/error/denied states, screenshot, verdict) as the evidence artifact for this work.
**Effort:** S
**Blocks phase:** Phase E

#### DOC-004 — README's endpoint proposal diverges from the implemented contract with no mapping note
**Severity:** MEDIUM
**Area:** Docs
**Where:** `README.md` §16 (`GET /api/v1/tenant/profile`, `GET /api/v1/departments`, `POST /api/v1/employees/{id}/status`-style paths) vs `docs/API_DESIGN.md` (`/api/v1/org/profile`, `/api/v1/org/departments`, `PATCH /api/v1/employees/{employeeId}/status`)
**Evidence:**
```markdown
## Tenant
GET /api/v1/tenant/profile
PUT /api/v1/tenant/profile
## Organization
GET /api/v1/departments
POST /api/v1/departments
```
**Expected:** README is marked "do not modify"; API_DESIGN is the source of truth. The divergence must therefore be reconciled in API_DESIGN.
**Actual:** `API_DESIGN.md` implements `/org/*` and never explains that this supersedes the README's `/tenant/profile` and unprefixed organisation paths. README §16 does say "initial API contract proposal", but there is no cross-reference.
**Impact:** A new backend or integration engineer reading the PRD first implements or calls the wrong path; the same class of error applies to `/api/v1/employees/{id}` vs `{employeeId}`.
**Fix (proposed):** Add a short "README §16 deviations" table to `API_DESIGN.md` (path, README value, implemented value, reason). Do not edit README.
**Effort:** S
**Blocks phase:** Phase B

#### DOC-005 — Documented attendance overview and the code disagree about "CSS bars"
**Severity:** LOW
**Area:** Docs
**Where:** `docs/MASTER_ROADMAP.md:274` vs `frontend/src/modules/dashboard/AdminDashboard.tsx`
**Evidence:**
```markdown
- **No charts, trend visualizations, exports, or dashboard notifications** - views use
  cards, small CSS bars, and tables only
```
```text
$ grep -rn "h-2\|bar" frontend/src/modules/dashboard/*.tsx
ManagerDashboard.tsx:   <div className={`h-4 rounded ${covering ? 'bg-brand-blue' : 'bg-surface-muted'}`} />
```
**Expected:** The roadmap describes what shipped.
**Actual:** The only bar-shaped element in the product is the manager's leave-calendar cell. Admin and employee dashboards contain no bars at all.
**Impact:** Minor, but it is the exact kind of claim that makes a status doc untrustworthy — the same sentence is used to justify "dashboard is done".
**Fix (proposed):** Correct the sentence, or implement the bars as part of Phase D and then the sentence becomes true.
**Effort:** S
**Blocks phase:** Phase D

#### DOC-006 — Phase Close Checklist has no frontend visual or accessibility gate
**Severity:** MEDIUM
**Area:** Docs
**Where:** `docs/MASTER_ROADMAP.md:330-344`
**Evidence:**
```markdown
- [ ] Frontend unit tests + TypeScript compilation + build pass
- [ ] Documentation updated: ARCHITECTURE.md, DATABASE_DESIGN.md, API_DESIGN.md, SECURITY.md, PHASE_N_REPORT.md, MASTER_ROADMAP.md
```
**Expected:** A phase that ships UI should be gated on UI evidence.
**Actual:** The checklist can be fully satisfied by green `npm test` + `tsc` + `build` — none of which catches a dead notification bell, an unfiltered sidebar group, a missing empty state or a `window.confirm`. All eight HIGH/MEDIUM UX findings in this report pass that checklist.
**Impact:** This is *why* the frontend looks unfinished while every phase is marked Done: the definition of done cannot see UI quality.
**Fix (proposed):** Add three gates: a route-state matrix (loading/empty/error/denied) signed off per screen, screenshots committed under `docs/assets/phase-N/`, and an accessibility check (axe or manual keyboard pass) recorded in the phase report.
**Effort:** S
**Blocks phase:** Phase B

#### DOC-007 — Technical debt list omits the platform dashboard's missing action and the whole design layer
**Severity:** LOW
**Area:** Docs
**Where:** `docs/MASTER_ROADMAP.md:270-279` ("Phase 8 Carry-over")
**Evidence:**
```markdown
- **No platform-level recent activity feed** …
- **No charts, trend visualizations, exports, or dashboard notifications** …
```
**Expected:** Deferred items include everything the phase did not deliver.
**Actual:** The list covers backend/data deferrals but says nothing about: no half-day/WFH tile, no empty-tenant guidance, no `canLink` UI, no account menu, no design-system components.
**Impact:** Deferred UI work is invisible to planning; it never gets scheduled.
**Fix (proposed):** Move the UI items from this audit's Sections 2.6–2.8 into the "Deferred / Outstanding" list, each with an owner phase.
**Effort:** S
**Blocks phase:** Phase B

#### DOC-008 — DoD requires a changelog entry; the repository has no changelog
**Severity:** LOW
**Area:** Docs
**Where:** no `CHANGELOG.md` at repo root; `docs/MASTER_ROADMAP.md:330-344`
**Evidence:**
```text
$ ls CHANGELOG.md
ls: cannot access 'CHANGELOG.md': No such file or directory
```
**Expected:** Phase reports and release notes are the changelog today.
**Actual:** Release 1.0 is declared complete with no user-facing release notes; there is no place to record the design overhaul's user-visible changes.
**Impact:** Operational: no artifact to hand to customers or support at release.
**Fix (proposed):** Add `CHANGELOG.md` (Keep a Changelog format) and make the phase checklist reference it.
**Effort:** S
**Blocks phase:** Phase G

---

### 2.10 Deferred items still open

These are deliberate, documented deferrals. They are **GAP**, not bugs, and each points at its decision record.

| ID | Item | Pointer | Impact if it stays open |
|---|---|---|---|
| GAP-001 | No charts, trend visualizations or exports | `MASTER_ROADMAP.md:274` | Dashboard cannot answer "is attendance getting worse?"; HR exports by hand |
| GAP-002 | No dashboard notifications | `MASTER_ROADMAP.md:274`, NAV-003 | The bell is either dead (today) or absent; approvals are discovered by visiting the page |
| GAP-003 | Approved-leave cancellation and HR revoke | D-45 (`MASTER_ROADMAP.md:203`) | Employees cannot withdraw approved leave; HR must edit attendance manually |
| GAP-004 | Multi-stage approval routing | D-40, D-47 (`:198`, `:205`) | `requires_manager_approval` / `requires_hr_final_approval` are decoration only; one stage is enforced |
| GAP-005 | Versioned shift definitions | `MASTER_ROADMAP.md:251` | Historic assignments render today's shift times, so a past attendance row can look wrong |
| GAP-006 | Multi-location / branch-group shift targeting | D-30 (`:252`) | One location or all; a shift cannot cover two of three branches |
| GAP-007 | Multiple sessions per day (split shifts) | `MASTER_ROADMAP.md:263` | One check-in/check-out pair per date; split shifts cannot be recorded |
| GAP-008 | Overtime, penalties, payroll integration | `MASTER_ROADMAP.md:264`, README §1.3 | Worked/overtime minutes are stored but never surfaced |
| GAP-009 | Distributed rate limiting | `MASTER_ROADMAP.md:300` | See SEC-003 |
| GAP-010 | OAuth / SSO | `MASTER_ROADMAP.md:302` | Email+password only; no enterprise SSO |
| GAP-011 | Platform tenant delete; platform recent-activity feed | `MASTER_ROADMAP.md:235`, `:273` | Operators can suspend but never remove; no cross-tenant feed |
| GAP-012 | Audit export, retention and archival | `PHASE_9_REPORT.md` "Known limitations" | No retention policy for a DPDP-relevant log |
| GAP-013 | Scheduler cron disabled until backups are verified | D-56 (`:214`) | Auto-absent and leave accrual only run when an operator flips `SCHEDULER_ENABLED`; until then BE-001 is the only view of unmarked days |
| GAP-014 | Manager accounts are seeded, not provisioned by UI | `MASTER_ROADMAP.md:275` | Only employees have an HR-driven provisioning flow; creating a manager still needs manual role assignment |

---

## Section 3 — Verified-good checklist

Checks that were run and passed. This is what the audit *confirmed*, not assumed.

**Build, types, tests**
- `backend: mvn -q -DskipTests=false test` → 226 tests, 0 failures, 0 errors, 0 skipped, 46 IT classes.
- `frontend: npx tsc --noEmit` → exit 0, no output.
- `frontend: npm run lint` (oxlint) → "Found 0 warnings and 0 errors", 136 files.
- `frontend: npm run build` → success (single 863 kB chunk, warning only).
- `frontend: npm test` → 33 files, 139 tests passed.
- No `@Disabled`, `TODO`, `FIXME` or `XXX` in `backend/src/main/java` or `backend/src/test/java`.

**Tenancy and RLS**
- `ENABLE` + `FORCE ROW LEVEL SECURITY` on all 34 tenant-owned tables; the only unguarded tables are the documented platform/global tables (`tenant_tenants`, `sys_platform_users`, `sys_app_settings`, `iam_permissions`, `iam_role_permissions`, `iam_roles`) and `auth_login_attempts` (SEC-001).
- Every `CREATE TABLE` outside `vrmhr_auth|sys|iam` contains `tenant_id` (awk scan over all 41 tables).
- `TenantHeaderRejectionFilter` is registered only under the `prod` profile and rejects `X-Tenant-ID`/`X-Test-Tenant-Id` with `400 TENANT_HEADER_NOT_ALLOWED`.
- `TenantContextFilter` (dev-only, test header off by default) is not present in prod.
- Object-level team scoping is real: `AttendanceRecordService.list` resolves `readableEmployeeIds` and uses `searchScoped` for team-only readers; `AttendanceAccessGuard` enforces self/team/target on read, review and correction.
- Platform isolation on `/api/v1/employees/**` is enforced by tenant-claim requirement plus class-level `hasRole('PLATFORM_ADMIN')` on the platform controller.

**Auth and session**
- BCrypt cost 12; password policy 12–72 chars with letter+digit+symbol, shared by registration and reset.
- Lockout constants are exactly 5 failures / 15 min window / 30 min lock (`AuthLoginAttemptService:14-16`).
- Refresh rotation with theft detection: a revoked or already-replaced token returns `InvalidRefreshTokenException`; the replaced-by chain is checked.
- Logout, password reset and onboarding revoke refresh tokens.
- Access token lives only in a module variable (`tokenStore.ts`); `localStorage` is used solely for the remembered login email. Refresh cookie is server-set `httpOnly`, `SameSite=Strict`, path `/api/v1/auth`, `Secure` in prod.
- Cookies/CSRF posture matches `SECURITY.md` (bearer access token + strict same-site refresh cookie; CSRF disabled with a written rationale).
- Prod hardening: HSTS, CSP `default-src 'self'; frame-ancestors 'none'; object-src 'none'`, `X-Frame-Options: DENY`, `nosniff`, referrer policy, permissions policy.
- Swagger/`v3/api-docs` are not public by default (`app.security.public-api-docs: false`) and are disabled entirely in prod; the dev email-capture endpoint is `@Profile("!prod")`, opt-in (`capture-enabled: false`) and loopback-only.
- `StartupConfigValidator` fails fast on missing DB/JWT env vars and on a JWT secret shorter than 32 bytes; prod additionally requires the five `MAIL_*` variables.

**Database**
- Migrations are strictly sequential `V1`–`V27`, one file per version, no gaps or duplicates.
- Append-only triggers (`BEFORE UPDATE OR DELETE … RAISE EXCEPTION`) exist on `emp_employee_history`, `att_attendance_history`, `lev_leave_ledger`, `lev_leave_approvals`, `audit_events` (plus `tenant_status_history`, `sys_job_runs`).
- GiST exclusion constraints: `ex_shift_assignments_no_overlap` and `ex_lev_leave_requests_no_overlap` (the latter correctly predicate-scoped to `PENDING`/`APPROVED`, not deleted).
- List-filter indexes exist for employees (`tenant_status`, `tenant_department`, `tenant_designation`, `tenant_manager`), attendance (`tenant_date_status`, `tenant_employee_date`, open-record partial), leave (`tenant_employee_start`, `tenant_status_applied`).
- `audit_events` has both tenant and platform RLS policies (V27 hardening) and `safeMetadata` filtering rejects password/token/email/phone/address/DOB/salary/Aadhaar/PAN keys, with an IT proving it.

**Backend behaviour**
- Controllers return DTO records only (no JPA entity is a return type).
- Dashboard services are read-only aggregations with one grouped/scalar query per section and no per-employee loop; manager team membership is one recursive CTE (depth cap 50).
- D-53 is implemented: `EmployeeDashboardService.todayShift` checks yesterday's assignment for an active overnight tail before falling back to today.
- D-39/D-41 are implemented: approval re-resolves the policy and working dates, re-checks period locks and attendance conflicts, deducts the ledger and writes `ON_LEAVE` in the same transaction.
- D-33 date derivation is shared with the check-in endpoint (`calculation.deriveAttendanceDate`), so dashboard and check-in cannot disagree about overnight attribution.
- Scheduler cron is genuinely opt-in (`@ConditionalOnProperty app.scheduler.enabled=true`) and defaults to `false` in both base and prod config.
- Every documented error code except `UNAUTHORIZED` is produced by a Java string constant (39 documented → 38 present).
- Zero hard-coded credentials/secrets in `src/main`; the only `catch (Exception)` is a loopback-address parse guard in a dev-only controller.

**Contract and wiring**
- Every endpoint the frontend calls exists on the backend (path-by-path comparison of 78 frontend route strings against 135 controller mappings; no orphan calls).
- Every permission string used by the sidebar and route guards is seeded in a migration (94 UI tokens compared against 101 seeded permission codes; the three misses were enum values, not permissions).
- `Role` grants are coherent: manager receives `LEAVE_REQUEST_APPROVE`, `EMPLOYEE_READ_TEAM`, `ATTENDANCE_TEAM_READ`, `SHIFT_READ`, `SHIFT_SELF_READ`; employee receives only self-service codes.
- Page-level states exist on most screens: 17 modules use `role="alert"` for errors, 27 implement an explicit `length === 0` empty state, and 21 gate writes with a permission check.
- `MyProfilePage` correctly handles the 404 "not linked" case — the pattern DASH-004 says the dashboards should copy.

**Docs hygiene**
- Exactly one "Time Handling" section (`DATABASE_DESIGN.md:30`).
- No U+FFFD and no mojibake in any `docs/*.md`.
- No dotted `auth.register` path in any doc.
- `README.md` is unmodified relative to the Phase 9 baseline.

---

## Section 4 — Coverage scoreboard

"Documented" = explicit endpoint mentions in `API_DESIGN.md` (92 method+path forms) plus the resource tables that define CRUD by convention (org master data, employee sub-resources). "Implemented" = `@*Mapping` methods on the backend. "Wired" = called from `frontend/src`.

| Module | Documented | Implemented | Frontend-wired | Tests present | Verdict |
|---|---:|---:|---:|---|---|
| auth | 10 | 9 (+dev capture) | 8 / 9 | 15 (AuthFlowIT, TenantRegistrationIT, SmtpEmailIT) | **Done** |
| tenant (registry, internal) | 0 public | 0 (service only) | n/a | 5 (TenantIsolationIT, SweepIT) | **Done** |
| org | 32 (6 resources × CRUD + profile) | 32 | 7 screens, all wired | 6 (OrgCoreHrIT) | **Done** (UI polish pending) |
| emp | 28 (core + self + history + 12 sub-resources + 2 provisioning + 4 shift) | 28 | 6 screens, all wired | 6 (EmployeeHistoryIT, ProvisioningIT, SelfServiceIT) | **Done** (detail page needs tabs, DS-005) |
| shift | 8 | 8 | 6 screens, all wired | 18 | **Done** |
| att | 25 | 25 | 7 screens, all wired | 45 | **Partial** (tables/filters/toasts) |
| lev | 21 | 21 | 5 screens, all wired | 55 | **Partial** (tables/filters/toasts) |
| dashboard | 4 | 4 | 4 / 4 | 38 | **Partial** (this report's 2.6) |
| audit | 2 (tenant + platform) | 2 | 2 screens, wired | 14 | **Partial** (no export/retention — GAP-012) |
| platform | 2 (list, status) | 2 | 1 screen, wired | 2 | **Partial** (no tenant detail/delete — GAP-011) |
| scheduler | 1 | 1 | 0 (no UI) | 4 | **Partial** (BE-007) |
| health | 1 | 1 | 1 screen | 2 | **Partial** (SEC-002) |

Module totals: **135** implemented mappings, **226** backend tests, **139** frontend tests, **14** Playwright specs (local only, not CI-gated).

---

## Section 5 — Open questions for the product owner

Each question has a recommended default so work can start without a meeting.

1. **Is "half day" a first-class dashboard number, or a detail-page concern?**
   *Recommended default:* first-class. `HALF_DAY` is already stored and returned; hiding it makes the admin attendance summary wrong by construction.

2. **Should the dashboard distinguish "not marked" from "absent" before the auto-absent job runs?**
   *Recommended default:* yes — show "Not marked yet" as a derived roster remainder (BE-001). Do not label it Absent before the job has run; `DESIGN_SYSTEM.md` §6.1 explicitly forbids that classification.

3. **What is the onboarding happy path for a brand-new tenant?**
   *Recommended default:* a four-step checklist on the admin dashboard (departments → employees → shift → leave policy), dismissed when all four are non-zero. It uses data the dashboard already loads.

4. **Should `/dashboard/health` be visible to tenant users at all?**
   *Recommended default:* no. Restrict to platform admin plus an explicit `SYSTEM_HEALTH_READ` if ops needs it inside a tenant.

5. **Do we want charts in this release, or is "no new dependency" still binding?**
   *Recommended default:* ship two dependency-free CSS/SVG charts (7-day attendance trend, leave-by-type) now; revisit a library only when interaction is required. `MASTER_ROADMAP.md:274` currently forbids charts outright, so this decision must be recorded.

6. **Is notification functionality in scope, or should the bell be removed?**
   *Recommended default:* remove the bell now, and implement a real "pending approvals" badge when GAP-002 is scheduled. A dead control is the most visible defect on the header.

7. **What is the single source of truth for styling — the React primitives or the CSS component classes?**
   *Recommended default:* React primitives (`Card`, `Button`, `Badge`); delete the unused `.btn-*`/`.card` layer. Maintaining both is what produced 114 literal card wrappers.

8. **Should the sidebar be reorganised into the `DESIGN_SYSTEM.md` §4.2 groups even though it changes every user's muscle memory?**
   *Recommended default:* yes, but ship it as a single, announced change with a "Mine" group first. The current mixed self-service/admin ordering is the main reason the sidebar reads as unfinished.

9. **Is the `tenantSlug` in the header acceptable until `/auth/me` exposes the display name?**
   *Recommended default:* no — add `tenantDisplayName` to `MeResponse` (data already exists in `tenant_tenants.display_name`); it is a one-field change.

10. **Do we accept per-instance rate limiting for 1.x?**
    *Recommended default:* yes, but only with a documented single-instance constraint (or an edge limiter) recorded in `DEPLOYMENT.md`; fail the deploy checklist otherwise.

11. **Should `auth_login_attempts` keep raw emails?**
    *Recommended default:* no. Store an HMAC of the normalised email, keep the raw address nowhere, and add a 90-day retention job. This is a DPDP review item, not an incident.

12. **Is `SCHEDULER_ENABLED=true` part of this release, or does auto-absent stay off?**
    *Recommended default:* keep it off until the backup/restore drill in `OPERATIONS.md` is executed in the target environment; until then the dashboard must use the roster-derived "not marked" figure so nothing looks broken.

---

## Section 6 — Appendix

### 6.1 Commands run and raw results

| # | Command | Result |
|---|---|---|
| 1 | `git status --porcelain` | empty (clean tree) |
| 2 | `git rev-parse --abbrev-ref HEAD` | `feat/frontend-design-overhaul` |
| 3 | `git rev-parse --short HEAD` | `b2a030f` |
| 4 | `date -u +"%Y-%m-%dT%H:%M:%SZ"` | `2026-12-07T15:00:45Z` |
| 5 | `find backend/src -name "*.java" \| wc -l` | `364` |
| 6 | `find frontend/src -name "*.tsx" -o -name "*.ts" \| wc -l` | `123` |
| 7 | `ls backend/src/main/resources/db/migration \| wc -l` | `27` |
| 8 | `mvn -q -DskipTests=false test` (backend) | **exit 0**; 46 classes; `tests=226 failures=0 errors=0 skipped=0` |
| 9 | `npx tsc --noEmit` (frontend) | **exit 0**, no diagnostics |
| 10 | `npm run lint` (oxlint) | **exit 0**; `Found 0 warnings and 0 errors. Finished in 109ms on 136 files with 116 rules using 14 threads.` |
| 11 | `npm run build` (vite) | **exit 0**; `✓ 2499 modules transformed.` `dist/assets/index-BTn_3Ilg.js 863.43 kB │ gzip: 226.13 kB`; warning: `Some chunks are larger than 500 kB after minification.` |
| 12 | `npm test` (vitest) | **exit 0**; `Test Files 33 passed (33)` / `Tests 139 passed (139)` / `Duration 22.37s` |
| 13 | RLS table scan (awk over migrations) | 41 tables; 34 with `ENABLE`+`FORCE`; 7 without, all documented platform/global tables plus `auth_login_attempts` |
| 14 | `tenant_id` scan (awk over each `CREATE TABLE` block) | no tenant-schema table missing `tenant_id` |
| 15 | Error-code comparison (doc table rows vs Java string constants) | 39 documented codes; only `UNAUTHORIZED` has no producing constant |
| 16 | Permission comparison (UI tokens vs seeded codes) | 94 UI tokens; all permission-looking codes seeded; 3 non-permission matches (`LEAVE_DECIDED`, `LEAVE_REQUEST`, `SHIFT_IN_USE`) |
| 17 | Controller mapping count | 135 mappings across 29 controllers; only `AuthController`, `TenantRegistrationController`, `DevEmailCaptureController`, `HealthController` lack method-level `@PreAuthorize`, all public by design |
| 18 | Design-system class usage | `.btn-primary` 0, `.card` 0, `.badge-*` 0, `bg-white rounded-xl` 114, `bg-brand-blue` 176 |
| 19 | Docs hygiene | 1 "Time Handling" heading; 0 files with U+FFFD; 0 files with mojibake; 0 `auth.register` |

### 6.2 Files inspected

- **Documentation (8, read in full or in targeted windows):** `README.md`, `docs/API_DESIGN.md` (1,896 lines), `docs/ARCHITECTURE.md`, `docs/DATABASE_DESIGN.md`, `docs/SECURITY.md`, `docs/MASTER_ROADMAP.md`, `docs/DESIGN_SYSTEM.md` (2,190 lines), `docs/PHASE_9_REPORT.md`; `DEPLOYMENT.md`/`OPERATIONS.md` via references. Phase reports 1–8 were scanned for claims and limitations via `grep`, not read line by line — stated here as a method limitation.
- **Backend (directly read):** `SecurityConfig`, `SecurityHeadersFilter`, `TenantHeaderRejectionFilter`, `CorrelationIdFilter`, `StartupConfigValidator`, `GlobalExceptionHandler`, `ErrorResponse`, `JwtService` (usage), `DashboardController`, `AdminDashboardService`, `ManagerDashboardService`, `EmployeeDashboardService`, `PlatformDashboardService`, all dashboard DTO records, `AttendanceController`, `AttendanceRecordService`, `AttendanceAccessGuard`, `AttendanceCalculationService.summarize`, `LeaveRequestService.approve`, `LeaveRequestRepository`, `AuditService`, `SchedulerConfig`, `SchedulerController`, `PlatformTenantController`, `HealthController`, `DevEmailCaptureController`, `PasswordPolicy`, `AuthLoginAttemptService`, `EmployeeLinkRequiredException`.
- **Migrations:** all 27, with targeted reads of V2, V5, V7, V11, V12, V13, V14, V15, V17, V19, V22, V23, V24, V25, V26, V8.
- **Frontend (directly read):** `DashboardLayout`, `routes/index`, `App`, `main`, `services/api`, `auth/tokenStore`, `auth/AuthContext`, `auth/apiErrorMessage`, `auth/ProtectedRoute`, `components/RequirePermission`, `components/FormFields`, `components/Pagination`, `components/ui/{Button,Card,Badge}`, all four dashboard pages + `DashboardCards` + `dashboardRoles` + dashboard `api`/`types`, `EmployeesPage`, `MyProfilePage`, `MyTeamPage`, `DepartmentsPage`, `OrgMasterDataPage`, `ShiftsPage`, `AttendanceListPage`, `PlatformTenantsPage`, `styles/{tokens,components,typography,globals}.css`, `tailwind.config.js`, `package.json`, `index.html`.
- **CI/config:** `.github/workflows/ci.yml`, `backend/.env.example`, `.env.example`, `database/docker-compose.yml`, `backend/src/main/resources/{application.yml,application-prod.yml}`, `backend/pom.xml`, `frontend/playwright.config.ts` (referenced), `frontend/e2e/*.spec.ts` (listed).

### 6.3 Assumptions made

1. **`API_DESIGN.md` is the contract**, not `README.md` §16, per the repository's own rule that README is the PRD and must not be modified. Divergences are reported as docs drift (DOC-004), not as code defects.
2. **`DESIGN_SYSTEM.md` is the design contract** even though no roadmap phase owns it (DOC-002). Findings 2.6–2.8 grade against it.
3. **"Done"** means: implemented, wired, permission-gated, tested, and all four UI states present. A route that renders real data but has no empty/error/denied state is **Partial**.
4. **Severity is judged by user impact, not code aesthetics.** A 114-instance duplication is HIGH only because it is the root cause of visible inconsistency; a `window.confirm` is MEDIUM because it still prevents accidental deletion.
5. **DB-004 / GAP classification:** items listed in `MASTER_ROADMAP.md` "Outstanding / Deferred" or in the decisions log D-21…D-62 are **GAP**, never bugs, unless the code contradicts the decision (API-003 is the only such case found).
6. **Test counts** are read from `target/surefire-reports` after a full `mvn test`, and from the vitest summary line — not from the phase reports, which may be stale.
7. **No runtime/browser session was performed.** All UI findings are static-analysis findings from source and the design spec; the audit did not start the dev stack or take screenshots. This is stated so no finding is mistaken for a verified visual observation.
8. **`frontend/types` inspected as part of the frontend; `backend/src/test` scanned for `@Disabled`/TODO only**, not read test-by-test. Per-module test counts come from the surefire summary.

---

## Resolution Log

Original finding bodies above are unchanged. This log is append-only.

| ID | Status | Phase | Commit | Verification |
|---|---|---|---|---|
| API-004 | RESOLVED | A | `fix(error): close API-004, BE-003, BE-004 — phase A` | `GlobalErrorIT.unauthenticatedRequestReturnsDocumentedEnvelope` asserts `401 {code:UNAUTHORIZED}` and body `correlationId == X-Request-Id`. |
| BE-003 | RESOLVED | A | same | `GlobalErrorIT` proves header/body equality for 401, 403 and 400; `TenantHeaderRejectionFilter` and `RateLimitFilter` bodies now carry the same id. |
| BE-004 | RESOLVED | A | same | `GlobalErrorIT.unknownScheduledJobIsAClientErrorNotAServerError` asserts `400 VALIDATION_ERROR` for `/scheduler/jobs/nope/run`. |
| SEC-001 | RESOLVED | A | `fix(security): close SEC-001, SEC-004, SEC-006 — phase A` | `AuthSecurityIT.loginAttemptsStoreOnlyADeterministicKeyedHash` proves the `email` column is gone, values are 64-hex HMACs, and the hash is deterministic. Migration V28; 90-day purge on write. |
| SEC-004 | RESOLVED | A | same | `MetricsExposureIT` proves loopback-mode unauthenticated scrape; `MetricsEndpointIT` still proves the authenticated default. `OPERATIONS.md` carries the recipe and precondition. |
| SEC-006 | RESOLVED | A | same | Root `.env.example` replaced with a pointer to `backend/.env.example` and `database/.env.example`. |
| API-001 | RESOLVED | B | `fix(dashboard): close API-001, API-002, API-003, BE-001, BE-002, BE-005, DB-001 — phase B` | `contractFixtures.ts` `satisfies` every dashboard interface and is compiled by `tsc`; `contractFixtures.test.ts` asserts the arithmetic. |
| API-002 | RESOLVED | B | same | `AdminDashboard.tsx` gates each link on its own section; `AdminDashboard.test.tsx` fixtures updated. |
| API-003 | RESOLVED | B | same | `DashboardPermissionIT.managerApprovalSubFieldsAreIndependentNulls` proves `regularizations` is `null` (not `0`) without the read code, and the converse. |
| DB-001 | RESOLVED | B | same | `PlatformDashboardIT` proves `active + suspended + inactive == total`; `inactive` is now the remainder. |
| BE-001 | RESOLVED | B | same | `AdminDashboardIT` (8 employees, 5 marked → notMarked 1) and `ManagerDashboardIT` prove the roster-derived remainder with a `NOT_MARKED` row present. |
| BE-002 | RESOLVED | B | same | `AdminDashboardIT` asserts the four buckets sum to `totalEmployees` and `terminatedEmployees` is present. |
| BE-005 | RESOLVED | B | same | `MonthAttendanceSummary` now returns `lateDays`/`earlyDepartures` from the existing summary; `EmployeeDashboardIT` exercises the payload. |
| DOC-001 | RESOLVED | B | same | `MASTER_ROADMAP.md` Current State names `feat/frontend-design-overhaul` and links Phase 10; evidence is `PHASE_10_B_REPORT.md`. |
| DOC-002 | RESOLVED | B | same | `DESIGN_SYSTEM.md` added to the Documentation Index and to the Phase 10 goal block. |
| DOC-004 | RESOLVED | B | same | `API_DESIGN.md` "README §16 Deviations" table added; README unchanged. |
| DOC-006 | RESOLVED | B | same | Phase Close Checklist gained UI state matrix, screenshot and accessibility gates. |
| DOC-007 | RESOLVED | B | same | `MASTER_ROADMAP.md` "Phase 10 Audit Remediation Carry-over" lists the UI deferrals with owner phases. |
| API-005 | BLOCKED (deferred, not waived) | B→F | — | OpenAPI export + CI diff is M effort and needs a test-profile `/v3/api-docs` export step plus a CI gate. Deferred to Phase F per the Phase B exit criteria; recorded in `PHASE_10_B_REPORT.md`. |
| NAV-001 | RESOLVED | C | `fix(frontend): close NAV-001…NAV-010, SEC-002, SEC-007 — phase C` | Every group (including System and Platform) goes through `filter(canAccess)`; `DashboardLayout.test.tsx` proves an EMPLOYEE and an HR admin see no Audit Log unless permitted. |
| NAV-002 | RESOLVED | C | same | Header `Menu` with `aria-haspopup="menu"`, Arrow/Home/End, Escape; `Menu.test.tsx` and the four-role shell tests cover it. |
| NAV-003 | RESOLVED | C | same | The notification bell is removed (no dead control); `grep Bell DashboardLayout.tsx` is empty. |
| NAV-004 | RESOLVED | C | same | `Drawer.tsx` renders `hidden`+`aria-hidden` when closed, locks scroll, traps Tab, closes on Escape and backdrop, restores focus; `Drawer.test.tsx`. |
| NAV-005 | RESOLVED | C | same | Links always carry `aria-label`; the label node becomes `sr-only` when collapsed and a styled `Tooltip` replaces `title`; `Tooltip.test.tsx` + four-role tests. |
| NAV-006 | RESOLVED | C | same | Groups are Mine / People / Time / Organization / Platform / System, role-filtered; the four-role test asserts the visible set per role. |
| NAV-007 | RESOLVED (deviation noted) | C | same | Breadcrumb is Dashboard / section / item, resolved from the permission-filtered nav (longest-prefix) instead of `useMatches()` handles, so a detail page shows its section root. Recorded in `PHASE_10_C_REPORT.md`; route-handle labels remain an option if deep-detail trails are needed. |
| NAV-008 | RESOLVED | C | same | Skip link targets `#main`; `<main id="main" tabIndex={-1}>`; asserted in `DashboardLayout.test.tsx`. |
| NAV-009 | RESOLVED | C | same | `vrevium.sidebar.collapsed` is read on init and written on change (try/catch for private mode). |
| NAV-010 | RESOLVED | C | same | `MeResponse.tenantDisplayName` added (API_DESIGN updated) and rendered in the header and sidebar user block; platform admins fall back to "Platform Administration". |
| SEC-002 | RESOLVED | C | same | System Health is behind `RequireRole role="PLATFORM_ADMIN"` and the nav item carries `roles`; an HR admin test asserts no Health link. |
| SEC-007 | RESOLVED | C | same | `RequireRole` wraps `/dashboard/platform/tenants`, `/dashboard/platform/audit` and `/dashboard/health` in `routes/index.tsx`. |
| DASH-010 | RESOLVED | C | same | All four dashboards and HealthPage dropped `max-w-*`; the shell owns the `max-w-[1440px]` container. `grep -n max-w modules/dashboard/*.tsx` is empty. Re-verified in Phase D; the 1440 px screenshots show content filling the shell. |
| DASH-001 | RESOLVED | D | `fix(dashboard): close DASH-001…DASH-013, DOC-005 — phase D` | `AttendanceBreakdown` renders all eight counts (present with an "includes N WFH" sub-label, WFH as a subset, Half day, Absent, On leave, Weekly off, Holiday, Not marked) and a reconciliation line; `AdminDashboard.test.tsx` asserts the labels and `6 of 8 accounted for · 2 not marked yet`; `AdminDashboardIT` asserts the payload totals. |
| DASH-002 | RESOLVED | D | same | Manager renders the same `AttendanceBreakdown`; `ManagerDashboard.test.tsx` asserts all eight labels and the reconciliation line. |
| DASH-003 | RESOLVED | D | same | Fourth `Inactive tenants` card added; `PlatformDashboard.test.tsx` asserts all four counters and `PlatformDashboardIT` proves `active + suspended + inactive == total`. |
| DASH-004 | RESOLVED | D | same | Shared `DashboardError` routes 404 to `EmployeeLinkRequired`, 403 to `Access denied`, everything else to `ErrorState`; manager and employee tests assert the linking panel has no Retry. |
| DASH-005 | RESOLVED | D | same | `SetupChecklist` renders four links to employees/departments/leave types/shifts, dismisses permanently per tenant in `localStorage`, and auto-hides when all four counts are non-zero; `SetupChecklist.test.tsx` plus the blank-tenant screenshot. |
| DASH-006 | RESOLVED | D | same | `AttendanceTrendChart` (7 stacked CSS bars) and `LeaveByTypeChart` (CSS bars) sit on `ChartCard`; both have tested empty states; no package added. Backend adds `attendanceTrend` and `leaveByType` aggregates inside the existing payload. |
| DASH-007 | RESOLVED | D | same | Manager payload always returns tenant-local `today`; the calendar builds only from it (`no FALLBACK_TODAY`). `ManagerDashboard.test.tsx` proves a manager without attendance still gets the correctly-dated grid; `ManagerDashboardIT` asserts `today`. |
| DASH-008 | RESOLVED | D | same | The check-in/check-out row is always rendered; each unavailable action is disabled and a reason line derives from status/stamps/permission. Employee tests cover on-leave, missing permission and the enabled path. |
| DASH-009 | RESOLVED | D | same | Recent and suspended tenant rows link to `/dashboard/platform/tenants?tenant=<slug>` (registry filters to the slug), and "View all tenants" is present; backend adds a `suspendedTenants` list that does not use the active-only lookup. `PlatformDashboardIT` proves a suspended tenant is listed. |
| DASH-011 | RESOLVED | D | same | All four dashboards use `PageHeader` meta "As of HH:mm · date" with a Refresh button and `refetchOnWindowFocus: true`; admin and platform tests assert freshness/refresh. |
| DASH-012 | RESOLVED | D | same | Backend summaries drop the `(ENTITY_TYPE)` suffix; the client maps known events to human phrases with the actor name, links `referenceId` to the employee/attendance/leave route and adds "View all activity" when permitted. Admin test asserts the sentence and both links. |
| DASH-013 | RESOLVED | D | same | Employee dashboard uses `StatusBadge` with human labels for employment and leave statuses (`On notice`, `Pending`, `Approved`), never the raw enum; employee test asserts the absence of `PENDING`. |
| DOC-005 | RESOLVED | D | same | `MASTER_ROADMAP.md` now states that two dependency-free charts exist and narrows the remaining deferral to exports/notifications; the Phase 8 "small CSS bars" claim is removed. |
| DS-001 | RESOLVED (reclassified: split) | C→E | same | The dead `.card/.btn-*/.badge-*` layer is deleted and primitives are canonical; the 114 literal wrappers are migrated module by module in Phase E under the same ID. |
| DS-002 | RESOLVED (reclassified: split) | C→E | same | `PageHeader` ships with a test; adoption on every route is the Phase E workstream. |
| DS-003 | RESOLVED | C | same | All 15 primitives exist under `components/ui` with Vitest coverage (DataTable, Tabs, Drawer, Menu, Tooltip, Avatar, SearchInput, StatCard, ChartCard, Toast, ConfirmDialog, Skeleton, EmptyState, ErrorState, PageHeader); status table in `DESIGN_SYSTEM.md` Appendix A. |
| DS-006 | RESOLVED | C | same | Local `ShiftsPage` badge and `PlatformTenantsPage` class helpers deleted; attendance `statusClass` removed. Everything routes through `Badge`/`StatusBadge` with the extended tone map. |
| DS-007 | RESOLVED | C | same | Six empty page stylesheets deleted and their imports removed from `globals.css`; only `auth.css` remains. |
| DS-008 | RESOLVED | C | `fix(frontend): close DS-008 — phase C` | `Button` exports the `gradient` variant and the shell's primary actions use the shared component; `Button` gained `forwardRef` for focus management. |
| FE-001 | RESOLVED (reclassified: split) | C→E | `fix(frontend): close FE-001, FE-002, FE-005, FE-006, FE-010 — phase C` | `ToastProvider`/`useToast` mounted at the app root; `Toast.test.tsx` proves polite/assertive announcements, auto-dismiss and manual close. Per-mutation adoption is Phase E. |
| FE-002 | RESOLVED | C | same | All 12 `window.confirm` sites now use `useConfirm`/`ConfirmDialog`; `grep -rn window.confirm frontend/src` returns only the hook's documentation comment. Page tests click through the real dialog. |
| FE-005 | RESOLVED (reclassified: split) | C→E | same | `Skeleton`, `SkeletonText`, `SkeletonTable`, `SkeletonCards` ship; `DataTable` renders the table skeleton while loading. Remaining text-only loaders are migrated in Phase E. |
| FE-006 | RESOLVED (reclassified: split) | C→E | same | `ErrorState` (shows `code` + `correlationId`, retry) and `AppErrorBoundary` around the shell outlet; `States.test.tsx` and `AppErrorBoundary.test.tsx` pass. Per-page error adoption is Phase E. |
| FE-010 | RESOLVED | C | same | `DashboardLayout.test.tsx` covers employee, manager, HR admin and platform admin, plus skip link, account menu and denial states. |
| FE-001 (E adoption) | RESOLVED | E | `fix(modules): close FE-001, FE-004, FE-007, FE-008, DS-001, DS-002, DS-004, DS-005, BE-007 — phase E` | All module mutations that previously rendered inline success state now also enqueue a success toast; API failures enqueue an error toast with the API message while preserving the inline field/form error. Remaining banners were removed so screen readers hear one announcement. |
| FE-004 | RESOLVED | E | same | `EmployeePicker` is a 250 ms-debounced ARIA combobox over `GET /employees?q=` (20 active results), wired into the attendance employee filter/manual entry and the leave-approvals employee filter. It replaces the truncating `<select>` at 100 records. |
| FE-007 | RESOLVED | E | same | `AllowedSort` maps allow-listed query values to entity properties; employees, attendance, leave, shifts and all five org masters accept `sort`/`direction`, and unknown fields return `400 VALIDATION_ERROR`. Employees, attendance, leave approvals and shifts drive it from `DataTable`; `API_DESIGN.md` documents each field list. `AllowedSortTest` and `ListSortingIT` cover mapping and rejection. |
| FE-008 | RESOLVED | E | same | The redundant `recordsQuery.refetch()` in the attendance filter submit path is gone; the state update drives the query key exactly once. `AttendanceListPage.test.tsx` asserts a single list request per apply. |
| DS-004 | RESOLVED | E | same | Org masters, leave types/policies, holidays, attendance policy/period locks, leave requests and shift forms use RHF with `zodResolver`; dynamic org schemas are built from the field definitions. Manual `useState` validation remains only in the employee sub-resource panels, which are outside the Phase E form set. |
| DS-005 | RESOLVED | E | same | Employee Detail has URL-synced Overview/History/Shift tabs; Shift Detail has URL-synced Overview/Assignments tabs (Assignments only with `SHIFT_ASSIGNMENT_READ`). Both use the shared roving-tabindex `Tabs`. |
| BE-007 | RESOLVED | E | same | `GET /api/v1/scheduler/jobs` returns both supported jobs plus the caller tenant's latest `JobRun` (no schema change). `/dashboard/operations` is gated by `SCHEDULER_JOB_RUN`, shows last run/status/processed/finished, and triggers each job through the audited POST endpoint. `SchedulerTenantIsolationIT` asserts the read model and unrun-job null. |
| DOC-003 | RESOLVED | E | same | `docs/PHASE_10_E_REPORT.md` records the per-route state matrix, the primitive adoption decisions, gate results and seven screenshots under `docs/assets/phase-10/modules/`. |
| GAP-014 | RESOLVED (decision recorded) | E | same | Decision: no separate manager-provisioning UI in Phase 10. Managers are employees with `EMPLOYEE_READ_TEAM`; account provisioning stays the HR-driven employee flow (D-25) and role assignment remains an operator action. Recorded in `PHASE_10_E_REPORT.md`; revisit only if role assignment becomes self-service. |
| DS-001 (E adoption) | RESOLVED | E | same | `grep -c "bg-white rounded-xl" frontend/src` is **0**; module card wrappers use `Card` (or `Card as="form"|"section"`) and the two exported class constants. |
| DS-002 (E adoption) | RESOLVED | E | same | List/form/detail module routes use `PageHeader` (employees, attendance, leave, org masters, shifts, platform, audit, operations, policy, holidays, locks, profile and team). Detail pages that need an inline status/action header keep their bespoke header. |
| FE-005 (E adoption) | RESOLVED | E | same | Migrated list routes render `DataTable`'s skeleton while loading and `SkeletonCards` on Operations; no migrated route falls back to a text-only loader. |
| FE-006 (E adoption) | RESOLVED | E | same | Migrated list routes pass query errors to `DataTable`, which renders `ErrorState` with code/correlationId and Retry. Detail/legacy sub-resource panels retain their inline error copy pending the residual work listed in the Phase E report. |
| API-005 | RESOLVED | F | `fix(hardening): close API-005, BE-006, DB-002, DB-003, DB-004, SEC-003, SEC-005, FE-009 — phase F` | `docs/audit/openapi.json` is committed (OpenAPI 3.1, 93 paths, 121 schemas). `OpenApiContractIT` exports `/v3/api-docs`, sorts keys and fails `mvn test` on any drift; `scripts/check-openapi-contract.sh` regenerates it and fails when the snapshot changed without a `docs/API_DESIGN.md` edit. New CI job `openapi-contract`. |
| BE-006 | RESOLVED | F | same | `AttendanceValidation.validateRange` caps every list/summary/holiday span at `MAX_RANGE_DAYS=366` and throws `400 ATTENDANCE_RANGE_TOO_LARGE`. `AttendanceHrIT.summaryRejectsASpanLongerThan366Days` requests `from=2000-01-01` with no `to` and asserts the code; the old reversed-range test still asserts `VALIDATION_ERROR`. |
| DB-002 | RESOLVED | F | same | `OPERATIONS.md` "Migration reversal" documents expand → backfill → switch → contract, the pre-destructive checklist, batching and the concurrent-index escalation path; `DEPLOYMENT.md` Migrations and Rollback link to it. No `U*` scripts are added (Flyway Community is forward-only). |
| DB-003 | RESOLVED | F | same | V29 adds `ix_lev_leave_requests_tenant_type_start (tenant_id, leave_type_id, start_date DESC)`. `EXPLAIN (ANALYZE, BUFFERS)` on 200,000 seeded rows (4,000/tenant, 400/type): before, tenant bitmap scan + filter removed 3,704 rows at 3,183 buffers / 2.73 ms; after, `Bitmap Index Scan on ix_lev_leave_requests_tenant_type_start` at 296 buffers / 0.62 ms. Transcript in `PHASE_10_F_REPORT.md`. |
| DB-004 | RESOLVED | F | same | The manual trigger now creates the `RUNNING` `sys_job_runs` row and the `SCHEDULER_JOB_TRIGGERED` audit event in one tenant transaction (audit `entityId` = `jobRunId`) and passes the id to `TenantJobRunner`, which completes that row instead of creating another. `SchedulerTenantIsolationIT.manualTriggerCommitsTheRunningRowWithItsAuditEvent` asserts exactly one `COMPLETED` row and the matching audit entity; the existing tenant-isolation count still expects one run. |
| SEC-003 | RESOLVED | F | same | `SECURITY.md` adds the per-instance limitation and mandates an edge/shared per-IP limiter before a second instance; `DEPLOYMENT.md` first-run checklist gates it; `OPERATIONS.md` rate-limit section points at the check. The in-memory limiter remains the floor. |
| SEC-005 | RESOLVED | F | same | `StartupConfigValidator.assertProfileMatchesHardening` fails startup when `server.ssl.enabled=true` or `app.auth.refresh-cookie-secure=true` without the literal `prod` profile, and warns when `prod` runs without them. `StartupConfigValidatorTest` covers both failure modes and both accepted cases. `DEPLOYMENT.md` states the assertion exists. |
| FE-009 | RESOLVED | F | same | All dashboard module pages (employees, org, shifts, attendance, leave, platform, audit, operations, dashboards, health) are `React.lazy` chunks behind one `Suspense` in `DashboardLayout` with `SkeletonPage`. Build: initial `index` chunk 864.53 kB / 236.73 kB gzip → 613.60 kB / 188.67 kB gzip across 34 lazy page entries and 55 JS chunks; under the 300 kB gzip budget. |
| GAP-001 | RESOLVED (closed by DASH-006) | D | `fix(dashboard): close DASH-001…DASH-013, DOC-005 — phase D` | The deferral named charts and exports; charts are delivered as two dependency-free `ChartCard` views with tested empty states. Exports remain part of the accepted analytics deferral (GAP-008 family), not this gap. |
| GAP-002 | RESOLVED (closed by NAV-003) | C | `fix(frontend): close NAV-001…NAV-010, SEC-002, SEC-007 — phase C` | The dead notification bell was removed rather than left as a control with no behaviour; the decision to ship no in-app notifications is recorded in the deferral list. |
| GAP-009 | RESOLVED (owned by SEC-003) | F | `fix(hardening): close API-005, BE-006, DB-002, DB-003, DB-004, SEC-003, SEC-005, FE-009 — phase F` | Distributed limiting stays post-1.0 by decision, but the gap is no longer unowned: SEC-003 records the per-instance limitation, mandates an edge/shared limiter before a second instance, and the deployment checklist gates it. |
| GAP-012 | RESOLVED | G | `feat(release): complete phase G — retention job, restore drill, changelog and release checklist` | V30 registers `AUDIT_RETENTION` and `AUDIT_RETENTION_PURGE`, grants the job a trigger-guarded delete path, and `AuditRetentionJob` purges tenant rows older than `AUDIT_RETENTION_DAYS` (default 365) in 5,000-row batches. `AuditRetentionIT` proves only the caller's expired rows are deleted, the purge is audited with its count, and an unflagged delete still raises `append-only`. Documented in `OPERATIONS.md` and `API_DESIGN.md`; the Operations page lists the job. |
| GAP-013 | RESOLVED | G | same | The backup → restore → verify drill was executed on PostgreSQL 17.12: 345,173-byte custom dump, 2 s restore, identical row counts (1 tenant user / 5 employees / 4 audit events), identical Flyway version (30), RLS policies (36) and triggers (7), and the application booted against the restore with health `UP`, login `200` and restored employees readable through RLS. Transcript in `OPERATIONS.md`. Decision recorded: `SCHEDULER_ENABLED=false` for the initial release, with five documented enablement preconditions and the exact flag flip (D-64). |
| DOC-008 | RESOLVED | G | same | `CHANGELOG.md` follows Keep a Changelog, covers the Phases 1–9 baseline and the Phase 10 A–G changes (Added / Changed / Fixed / Security), and lists the post-1.0 limitations. |
| GAP-003 | ACCEPTED (post-1.0) | Post-1.0 | — | Approved-leave cancellation with refund remains deferred (D-45); pending-only withdrawal is the documented behaviour. |
| GAP-004 | ACCEPTED (post-1.0) | Post-1.0 | — | Multi-stage approval remains deferred (D-40/D-47); one stage plus HR fallback is documented. |
| GAP-005 | ACCEPTED (post-1.0) | Post-1.0 | — | Versioned shift definitions remain deferred; assignments preserve history but render the current definition. |
| GAP-006 | ACCEPTED (post-1.0) | Post-1.0 | — | One-location-or-all shift targeting remains the accepted scope (D-30). |
| GAP-007 | ACCEPTED (post-1.0) | Post-1.0 | — | One attendance session per date remains the accepted scope; split shifts are deferred. |
| GAP-008 | ACCEPTED (post-1.0) | Post-1.0 | — | Overtime, penalties, payroll integration, CSV/PDF export and BI remain out of the 1.0 scope. |
| GAP-010 | ACCEPTED (post-1.0) | Post-1.0 | — | OAuth/SSO remains deferred; email/password with JWT and refresh rotation is the 1.0 authentication model. |
| GAP-011 | ACCEPTED (post-1.0) | Post-1.0 | — | Platform tenant delete and a cross-tenant activity feed remain deferred; suspend/activate and the scoped audit views ship. |
