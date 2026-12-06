# Phase 9 Report — Security and Production Readiness

Branch: `feat/phase-9-production-readiness` (branched from `dev`, not pushed)
Date: 2026-12-06

## Status

- **Delivered:** append-only audit log, employee account provisioning and
  onboarding, per-tenant scheduled jobs, real SMTP delivery, HTTP hardening,
  observability, backup/restore scripts, and deployment/operations docs.
- **Initial release:** complete at the end of this phase. No new business
  module, frontend area, WebSocket/SSE, cache, Kubernetes/Helm artifact, OAuth
  provider, mobile/PWA surface, or new UI library was added.
- **Constraints honored:** no push, no `dev`/`main` changes, V1-V23 and
  PHASE_1-8_REPORT.md untouched, README only gained the two links at the
  bottom, and every audit write runs in the business transaction.

## Delivered

### Database (V24-V26)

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

### Backend

- **Audit:** `audit/entity`, `repository`, `service`, `dto`, and `controller`.
  Tenant writes, attendance entry/correction/regularization/period locks,
  holidays, leave type/policy/request/balance, shifts and assignments,
  organization profile and catalogs, employee create/update/status/delete,
  tenant registration, and platform suspend/activate all write audit rows in
  their existing transaction. The dashboard recent-activity feed now reads
  audit events (D-50 delivered). Tenant reads require `AUDIT_LOG_READ`; platform
  reads require `PLATFORM_ADMIN`; reads run inside a tenant transaction so
  forced RLS applies.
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
| `GET /api/v1/platform/audit/events` | `PLATFORM_ADMIN` | Only `tenant_id IS NULL` rows |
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
| Audit recording/access/RLS suite | 10 tests pass |
| Employee provisioning/self-service suite | 3 tests pass |
| Scheduler jobs/isolation suite | 4 tests pass |
| Metrics/health suite | 3 tests pass |
| Auth/SQL-injection/CSRF suite | 3 tests pass |
| Tenant-table RLS sweep | 1 test passes |
| Full backend suite (`mvn -DskipTests=false test`) | 219 tests, 0 failures, 0 errors, 0 skipped |
| Frontend unit tests (`npm test`) | 139 tests / 33 files pass |
| Frontend lint (`npm run lint`) | 0 warnings, 0 errors |
| Frontend build (`npm run build`) | Pass |
| `grep -rn "@Disabled" backend/src/test` | 0 matches |
| `grep -c "## Time Handling" docs/DATABASE_DESIGN.md` | 1 |
| Mojibake scan across `docs/` | 0 matches |
| Protected migrations/docs changed | None (V24-V26 added only) |
| README changes | Two deployment/operations links only |

## Definition of Done

- [x] Audit writes are append-only and transactional; no PII in `safe_metadata`
- [x] Tenant and platform audit audiences are separated by RLS and authority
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
- Playwright smoke specs remain local-stack checks and were not executed in
  this verification pass; frontend behaviour is covered by Vitest and the
  backend by integration tests.
