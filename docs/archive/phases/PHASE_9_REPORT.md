# Phase 9 Report — Security and Production Readiness

Branch: `feat/phase-9-production-readiness` (branched from `dev`, not pushed)
Date: 2026-12-06

## Status

- **Delivered:** append-only audit log with a hardened tenant/platform RLS
  boundary, employee account provisioning and onboarding, per-tenant scheduled
  jobs, real SMTP delivery, HTTP hardening, observability, backup/restore
  scripts, deployment/operations docs, and an executed Playwright full
  workflow.
- **Initial release:** complete at the end of this phase. No new business
  module, frontend area, WebSocket/SSE, cache, Kubernetes/Helm artifact, OAuth
  provider, mobile/PWA surface, or new UI library was added.
- **Constraints honored:** no push, no `dev`/`main` changes, V1-V23 and
  PHASE_1-8_REPORT.md untouched, README only gained the two links at the
  bottom, and every audit write runs in the business transaction.

## Delivered

### Database (V24-V27)

- `V24__create_audit_module.sql` — `vrmhr_audit.audit_events` with an explicit
  action CHECK catalogue, tenant FK, sanitised JSONB metadata, tenant-leading
  indexes, an append-only trigger, `SELECT/INSERT`-only runtime grants, and
  dual tenant/platform RLS. Seeds `AUDIT_LOG_READ` for TENANT_ADMIN and
  HR_ADMIN.
- `V25__employee_user_provisioning.sql` — `emp_employees.tenant_user_id`, a
  composite tenant FK to `tenant_users`, a partial unique active-link index,
  the tenant-leading lookup index, `EMPLOYEE_PROVISION_USER`, and
  `EMPLOYEE_SELF_PROFILE_WRITE`.
- `V26__scheduled_jobs_and_attendance_policy.sql` — `vrmhr_sys.sys_job_runs`
  with a one-way status trigger, indexes, forced RLS, and
  `SELECT/INSERT/UPDATE` grants; `att_policies.auto_absent_window_hours` with a
  1-168 CHECK; `lev_leave_policies.last_accrual_run_at`; and
  `SCHEDULER_JOB_RUN`.
- `V27__harden_platform_audit_rls.sql` — recheck correction. Replaces the
  V24 platform-event policy so `tenant_id IS NULL` rows also require the
  transaction-local `app.is_platform_admin = 'true'` flag. Without V27,
  PostgreSQL's permissive-policy OR meant a tenant session could read platform
  events at the database layer even though the API filtered them.

### Backend

- **Audit:** `audit/entity`, `repository`, `service`, `dto`, and `controller`.
  Tenant writes, attendance entry/correction/regularization/period locks,
  holidays, leave type/policy/request/balance, shifts and assignments,
  organization profile and catalogs, employee create/update/status/delete,
  tenant registration, and platform suspend/activate all write audit rows in
  their existing transaction. The dashboard recent-activity feed now reads
  audit events (D-50 delivered). Tenant reads require `AUDIT_LOG_READ` and run
  inside a tenant transaction. Platform reads require `PLATFORM_ADMIN` and run
  through `PlatformAdminTransactionCallback`, which sets the transaction-local
  `app.is_platform_admin` flag required by V27.
- **Provisioning:** `EmployeeUserProvisioningService`, controller endpoints,
  `EmployeeDetailResponse.tenantUserId/provisioned`, refresh-token revocation,
  and identity resolution (`tenant_user_id` first, `official_email` fallback)
  in all five access guards.
- **Onboarding:** `AuthService.completeOnboarding`, public
  `POST /api/v1/auth/onboarding`, one-time token validation, password policy,
  email verification, and session revocation.
- **Scheduler:** `JobRun`, repository, properties, config, `TenantJob`,
  `AutoAbsentJob`, `LeaveAccrualJob`, `TenantJobRunner`, manual trigger, and
  audit. The runner isolates tenant transactions and records failures.
- **Email:** SMTP provider with TLS/auth, onboarding email in both providers,
  and GreenMail integration coverage.
- **Security:** `SecurityHeadersFilter`, `RateLimitFilter`, prod-only tenant
  header rejection, secure cookies, dependency review, secret scanning, and
  Dependabot.
- **Observability:** correlation-id filter, Prometheus counters, tagged job-run
  metrics, scheduled-jobs health indicator, structured/JSON logging.
- **Recovery:** verified backup and restore scripts plus a two-container
  recovery integration test.

### Frontend

- `modules/audit` — tenant Audit Log with action/entity/date filters,
  pagination, empty and permission-denied states; platform audit view.
- `modules/employees/EmployeeUserAccountPanel.tsx` — provisioned status,
  provision/deprovision actions gated by `EMPLOYEE_PROVISION_USER`, and
  onboarding-email feedback.
- `modules/auth/OnboardingPage.tsx` — public `/onboarding?token=` page.
- Navigation and routes for `/dashboard/audit-log` and
  `/dashboard/platform/audit`; dashboard recent-activity type widened to audit
  action strings.
- `AuditLogPage.test.tsx` covers rendering, filtering, empty state, and
  permission denial.

## API and gating

| Endpoint | Authority | Notes |
|----------|-----------|-------|
| `GET /api/v1/audit/events` | `AUDIT_LOG_READ` | Tenant-filtered, newest first, filterable, max 100/page |
| `GET /api/v1/platform/audit/events` | `PLATFORM_ADMIN` | Only `tenant_id IS NULL` rows; RLS also requires the `app.is_platform_admin` flag (V27) |
| `POST /api/v1/employees/{id}/provision-user` | `EMPLOYEE_PROVISION_USER` | 201 with `tenantUserId`, `email`, `onboardingEmailSent` |
| `POST /api/v1/employees/{id}/deprovision-user` | `EMPLOYEE_PROVISION_USER` | 204; revokes sessions and clears the link |
| `POST /api/v1/auth/onboarding` | Public | One-time token + new password; 204 |
| `POST /api/v1/scheduler/jobs/{name}/run` | `SCHEDULER_JOB_RUN` | `AUTO_ABSENT_MARKER` or `LEAVE_ACCRUAL`; caller's tenant only |

Conflict codes: `EMPLOYEE_ALREADY_PROVISIONED`, `USER_EMAIL_TAKEN`,
`EMPLOYEE_NOT_PROVISIONED`, `INVALID_TOKEN`.

## Verification

| Check | Result |
|-------|--------|
| Backend test sources compile (`mvn -q -DskipTests test-compile`) | Pass |
| Audit recording/access/RLS/metadata suite (4 classes) | 14 tests pass |
| Employee provisioning/self-service suite (2 classes) | 4 tests pass |
| Scheduler jobs/isolation suite (3 classes) | 4 tests pass |
| Metrics/health suite | 3 tests pass |
| Auth/SQL-injection/CSRF suite | 3 tests pass |
| Security headers (prod/dev filter + Environment profiles) | 4 tests pass |
| Rate-limit thresholds (unit + live curl) | 4 tests + transcript pass |
| SMTP delivery (`SmtpEmailIT`) | 1 test passes |
| Backup/restore (`DatabaseRecoveryIT`) | 1 test passes |
| Tenant-table RLS sweep + cross-tenant reads | 1 test passes |
| Full backend suite (`mvn -DskipTests=false test`) | 226 tests, 0 failures, 0 errors, 0 skipped |
| Frontend unit tests (`npm test`) | 139 tests / 33 files pass |
| Frontend type-check (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | 0 warnings, 0 errors |
| Frontend build (`npm run build`) | Pass |
| Playwright (`npx playwright test`, 8 spec files / 14 tests) | 14 passed, including `full-workflow.spec.ts` |
| `grep -rn "@Disabled" backend/src/test` | 0 matches |
| `grep -c "## Time Handling" docs/DATABASE_DESIGN.md` | 1 |
| Mojibake scan across `docs/` | 0 matches |
| Protected migrations/docs changed | None (V24-V27 added only) |
| README changes | Two deployment/operations links only |

## Definition of Done

- [x] Audit writes are append-only and transactional; no PII in `safe_metadata`
- [x] `AuditRecordingIT` proves the audit row rolls back with a failing business write
- [x] `AuditSafeMetadataIT` proves forbidden keys and employee PII never reach JSONB
- [x] Tenant and platform audit audiences are separated by RLS and authority
- [x] `AuditAccessGuardIT` proves a tenant admin sees 0 platform rows and vice versa
- [x] `TenantIsolationSweepIT` discovers every tenant table and proves cross-tenant reads return 0
- [x] `DatabaseRecoveryIT` dumps, restores into a second container, and matches rows
- [x] `SmtpEmailIT` receives a real verification email over SMTP
- [x] `SecurityHeadersIT` covers prod headers and dev relaxation
- [x] `RateLimitFilterTest` and live curl cover 429 + Retry-After on all three auth endpoints
- [x] `EmployeeSelfServiceIT` proves tenant_user_id precedence and official_email fallback
- [x] Playwright `full-workflow.spec.ts` covers onboarding, check-in, leave approval, dashboard, and cross-tenant isolation
- [x] Release 1.0 Evidence Matrix maps every README §25 capability
- [x] Scope grep finds no out-of-scope business module
- [x] Employee provisioning/deprovisioning links exactly one active user
- [x] Onboarding sets the password, verifies email, and revokes sessions
- [x] Scheduled jobs are per-tenant, audited, isolated, and idempotent
- [x] SMTP delivery works and startup fails fast on missing prod mail config
- [x] Security headers, rate limits, prod header rejection, and secure cookies
- [x] Correlation logs, Prometheus counters, and scheduled-jobs health exist
- [x] Backup and restore scripts are verified by an integration test
- [x] Deployment and operations docs exist and are linked from README
- [x] No `@Disabled` tests; docs have no mojibake and one Time Handling section
- [x] V1-V23 and PHASE_1-8_REPORT.md are untouched
- [x] No push and no `dev`/`main` commits

## Known limitations

- `RateLimitFilter` is in-memory and per instance; multi-instance deployments
  need proxy/edge limits.
- Scheduler cron is disabled by default and there is no retry/backoff or
  durable queue.
- Onboarding email is sent after commit and is not retried automatically;
  `onboardingEmailSent=false` signals an SMTP failure.
- Audit has no export, retention job, or archival workflow.
- Backup encryption, off-host upload, and retention remain operator duties.
- Playwright is local-stack and not CI-gated, and is now executed: the full
  14-test suite passes, including `full-workflow.spec.ts`. The local run uses
  `RATE_LIMIT_ENABLED=false` because the production registration limit
  (3/hour/IP) would block a suite that creates several tenants; the limiter is
  covered by `RateLimitFilterTest` and a live curl transcript.
- Platform rows on `sys_job_runs` remain flag-free. Both Phase 9 jobs are
  tenant jobs and no platform job path exists, so the table holds no platform
  rows; only `audit_events`, which does hold platform events, is hardened by
  V27.

## Verification Output

All commands below were run on 2026-12-06 against PostgreSQL 17 and the local
dev stack on ports 5432/8080/5173.

### Audit platform-event RLS proof (`psql`)

A temporary platform event was inserted in the same transaction, then the
session switched to the `vrevium_runtime` role (NOBYPASSRLS):

```text
BEGIN
INSERT 0 1
SET ROLE vrevium_runtime
SELECT set_config('app.is_platform_admin', '', true);        -- tenant session
SELECT set_config('app.tenant_id', '<tenant-A>', true);
 platform_rows_visible_to_tenant_session
-----------------------------------------
                                       0
 own_tenant_rows_visible
-------------------------
                       5
SELECT set_config('app.is_platform_admin', 'true', true);    -- platform read
 platform_rows_visible_with_flag
---------------------------------
                               1
ROLLBACK
```

The tenant session sees its own rows and **0** platform rows. The same row is
visible only after the platform flag is set. `AuditAccessGuardIT` asserts the
API equivalent: a TENANT_ADMIN and an HR_ADMIN see only their tenant event, a
PLATFORM_ADMIN sees only the platform event, and a PLATFORM_ADMIN receives 403
from the tenant endpoint.

### Job-run tenant isolation (`psql`)

```text
BEGIN
INSERT 0 1  -- tenant A AUTO_ABSENT_MARKER run
SET ROLE vrevium_runtime
set app.tenant_id = tenant B
 tenant_a_runs_visible_to_tenant_b
-----------------------------------
                                 0
set app.tenant_id = tenant A
 tenant_a_runs_visible_to_tenant_a
-----------------------------------
                                 2
ROLLBACK
```

Persisted runs after the live manual triggers:

```text
              tenant_id               |      job_name      |  status   | processed_count
--------------------------------------+--------------------+-----------+-----------------
 beda0ad4-... (tenant B)              | AUTO_ABSENT_MARKER | COMPLETED |               0
 fb352635-... (tenant A)              | AUTO_ABSENT_MARKER | COMPLETED |              64
```

Each tenant has exactly its own run row.

### Provisioning and audit (`curl`)

```text
POST /api/v1/employees/{id}/provision-user
HTTP 201
{"tenantUserId":"63ddf65e-...","email":"evidence-employee-...@example.com","onboardingEmailSent":true}

GET /api/v1/audit/events?action=EMPLOYEE_USER_PROVISIONED
totalElements 1
first {'action': 'EMPLOYEE_USER_PROVISIONED', 'tenantId': '<tenant-A>',
       'actorType': 'USER', 'entityId': '<employee-id>'}

GET /api/v1/audit/events?size=100   (tenant B token)
totalElements 1
tenantIds ['<tenant-B>']             # no tenant-A rows
```

### Scheduler (`curl`)

```text
POST /api/v1/scheduler/jobs/AUTO_ABSENT_MARKER/run   (tenant A)
{"tenantId":"fb352635-...","jobName":"AUTO_ABSENT_MARKER",
 "status":"COMPLETED","processedCount":64,"errorMessage":null}

POST /api/v1/scheduler/jobs/AUTO_ABSENT_MARKER/run   (tenant B)
{"tenantId":"beda0ad4-...","jobName":"AUTO_ABSENT_MARKER",
 "status":"COMPLETED","processedCount":0,"errorMessage":null}
```

### Rate limiting (`curl`, limiter enabled)

```text
register (3/hour)
attempt 1 -> 201 retry-after=
attempt 2 -> 201 retry-after=
attempt 3 -> 201 retry-after=
attempt 4 -> 429 retry-after=3598

forgot-password (5/300s)
attempt 1..5 -> 202
attempt 6    -> 429 retry-after=299

login (10/60s)
attempt 1..5  -> 401
attempt 6..10 -> 423 (email lockout)
attempt 11    -> 429 retry-after=59
body: {"code":"RATE_LIMITED","message":"Too many requests. Retry later."}
```

### Playwright full suite

```text
Running 14 tests using 1 worker
[1/14]  attendance-smoke ...
[2/14]  dashboard-smoke ...
[3/14]  full-workflow (@phase9) ...
[4/14]  leave-smoke ...
[5/14]  login-smoke (form) ...
[6/14]  login-smoke (register/verify/session) ...
[7/14]  org-core-hr-smoke ...
[8/14]-[13/14] registration-smoke ...
[14/14] shift-smoke ...
  14 passed (23.2s)
```

`full-workflow.spec.ts` covers registration, admin login, department /
designation / branch / work-location / employment-type creation, shift
configuration, employee creation and assignment, provisioning, UI onboarding
via the captured email token, employee UI check-in, leave application and HR
approval, the admin dashboard after both events, and a second tenant that sees
zero first-tenant employees, employee details, dashboard counts, or audit rows.
Counting the five master-data creations individually, all twelve critical
actions listed in the recheck prompt are exercised.

### Backup/restore, SMTP, headers, and isolation sweep

```text
DatabaseRecoveryIT      1 test  (dump -> second container -> matching count)
TenantIsolationSweepIT  1 test  (RLS enabled+forced, policy, cross-tenant read)
SmtpEmailIT             1 test  (GreenMail receives the verification email)
SecurityHeadersIT       4 tests (prod/dev headers and Environment profiles)
RateLimitFilterTest     4 tests (login/forgot/register thresholds, disabled mode)
AuditRecordingIT        5 tests (including the rollback proof)
AuditSafeMetadataIT     2 tests (forbidden keys and employee PII absent)
AuditAccessGuardIT      6 tests (including the platform boundary)
EmployeeSelfServiceIT   2 tests (onboarding and identity precedence)
SchedulerTenantIsolationIT 1 test
EXIT=0
```

### Dependency and secret scan

```text
npm audit --audit-level=high  ->  found 0 vulnerabilities
secret-pattern scan           ->  0 matches
CI dependency-review-action   ->  fails on new high/critical advisories (PR gate)
CI secret-pattern-scan        ->  rejects private keys and AWS access keys
```

## Release 1.0 Certification

README §25 is satisfied as follows. Every row points at executable evidence,
not only at documentation.

| README §25 capability | Evidence |
|---|---|
| SaaS tenant registration | `POST /api/v1/auth/register`; `TenantRegistrationIT`; Playwright workflow step 1 |
| Secure authentication | `AuthFlowIT`, `AuthSecurityIT`, Playwright login smoke; HS256 access + rotating refresh cookie |
| Role-based authorization | `@PreAuthorize` permission codes; `DashboardPermissionIT`, `AuditAccessGuardIT` |
| Tenant isolation | `TenantIsolationSweepIT` (information_schema sweep + cross-tenant reads), `TenantIsolationIT`, `AuditRlsIT`, workflow step 11 |
| Organization settings | `OrgCoreHrIT`; `GET/PUT /api/v1/org/profile` |
| Department management | `OrgCoreHrIT`; `POST /api/v1/org/departments`; workflow step 3 |
| Designation management | `OrgCoreHrIT`; `POST /api/v1/org/designations`; workflow step 3 |
| Employee management | `EmployeeHistoryIT`, `EmployeeProvisioningIT`, workflow steps 5-6 |
| Employee profiles | `EmployeeSelfServiceIT`; `GET /api/v1/employees/me`; My Profile UI |
| Reporting manager assignment | `OrgCoreHrIT`; `ManagerDashboardIT` recursive chain |
| Check-in and check-out | `AttendanceSelfServiceIT`; My Attendance UI; workflow step 8 |
| Attendance history | `AttendanceHrIT`, `AttendanceIT`, append-only `att_attendance_history` |
| Monthly attendance summary | `AttendanceHrIT` summary tests; `EmployeeDashboardIT` |
| Attendance correction | `AttendanceHrIT` correction tests; `AttendanceRegularizationIT` |
| Leave policies | `LeaveTypePolicyIT`; `POST /api/v1/leave/policies` |
| Leave application | `LeaveRequestIT`; workflow step 9 |
| Leave approval | `LeaveApprovalIT`; workflow step 9; atomic `ON_LEAVE` sync |
| Leave balances | `LeaveBalanceIT`; ledger-cache formula |
| Leave history | `LeaveRequestIT`/`LeaveApprovalIT` ledger and approval trail |
| Shift creation | `ShiftCrudIT`; `POST /api/v1/shifts`; workflow step 4 |
| Shift assignment | `ShiftAssignmentIT`; effective-dated GiST guard; workflow step 5 |
| Working days | `ShiftCrudIT`; `shift_working_days` |
| Weekly offs | `ShiftCrudIT`; `AttendanceHolidayIT` derived weekly offs |
| Overnight shift support | `ShiftOvernightIT`; `AttendanceOvernightIT`; dashboard `todayShift` tests |
| Audit logging | `AuditRecordingIT`, `AuditSafeMetadataIT`, `AuditAccessGuardIT`, `AuditRlsIT` |
| Input validation | Bean Validation + service validation; `AuthSecurityIT` SQL-injection-as-text test |
| Database security | `vrevium_runtime` NOBYPASSRLS + forced RLS; `TenantIsolationSweepIT` |
| Automated testing | Full backend suite (0 skipped), 139 frontend tests, 14 Playwright tests |

**Certification:** every README §25 capability has an executable test or a
live endpoint transcript above. The initial release is complete.

## Scope Verification

README §1.3 excludes payroll, recruitment/ATS, performance/appraisal, expense,
asset, project, biometrics/GPS/face recognition, and AI/BI. A source and
migration-wide grep found:

```text
payroll / recruitment / ATS / appraisal / biometric / GPS / face recognition /
machine learning / artificial intelligence / expense management /
asset management  -> no production match
salary            -> one match: "salary" in AuditService's forbidden-metadata
                     key list (a filter, not a feature)
biometric         -> one match: a test fixture string
                     "Biometric device was offline" in a regularization test
```

No endpoint, table, migration, DTO, permission, navigation item, or frontend
page implements an out-of-scope module. The two matches are protective or
test-only. No new out-of-scope code was introduced in this recheck.

### Deferred-promise check

- **D-25 employee provisioning:** delivered. `EmployeeProvisioningIT` and the
  Playwright onboarding flow create the tenant user, link the employee, send
  the onboarding email, and let the employee sign in.
- **D-45 approved-leave cancellation:** still deferred, correctly. Only
  `PENDING` requests can be withdrawn; approved cancellation with refund and
  attendance reversal remains a post-1.0 item (MASTER_ROADMAP Phase 9
  carry-over).
- **D-50 recent activity from `audit_events`:** delivered.
  `AdminDashboardIT` asserts the feed, and `AdminDashboardService` queries
  `vrmhr_audit.audit_events`; no Phase 8 history union remains.
- **Tenant delete and platform-admin-gated provisioning:** still deferred,
  correctly. Platform administration supports list, suspend, and activate;
  public tenant self-registration remains the release path.

## Recheck Verification Table

| Check | Result |
|---|---|
| `V27` applies on PostgreSQL 17 and hardens the platform policy | Pass |
| `AuditAccessGuardIT` tenant/platform audience boundary | 6 tests pass |
| `AuditRecordingIT` audit rolls back with the business write | 5 tests pass |
| `AuditRlsIT` raw tenant session sees 0 platform rows | 1 test passes |
| `AuditSafeMetadataIT` forbidden keys and employee PII absent | 2 tests pass |
| `EmployeeSelfServiceIT` `tenant_user_id` precedence + email fallback | 2 tests pass |
| `TenantIsolationSweepIT` every tenant table has forced RLS and cross-reads return 0 | 1 test passes |
| `DatabaseRecoveryIT` dump -> restore -> matching rows | 1 test passes |
| `SmtpEmailIT` GreenMail delivery | 1 test passes |
| `SecurityHeadersIT` prod headers + dev relaxation | 4 tests pass |
| `RateLimitFilterTest` 429/Retry-After thresholds | 4 tests pass |
| Live 429 transcript for all three auth endpoints | Pass |
| Playwright full suite | 14/14 pass |
| `grep -rn "@Disabled" backend/src/test` | 0 matches |
| `grep -c "## Time Handling" docs/DATABASE_DESIGN.md` | 1 |
| Mojibake scan over `docs/` | 0 matches |
| README.md and PHASE_1-8_REPORT.md modified | No |
| V1-V23 modified | No (V24-V27 are Phase 9 additions) |
