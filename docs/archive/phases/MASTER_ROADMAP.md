# Master Roadmap

## Purpose

This document is the single source of truth for Vrevium HRIS phase progress,
architecture decisions, and outstanding work. It consolidates information from
phase reports, architecture docs, and the product specification (README.md) into
a living reference for the team and future contributors.

## Current State

**Branch:** `feat/frontend-design-overhaul`
**Last completed phase:** Phase 10-G — Release readiness (2026-12-08)
**Active work:** None. The release is complete, committed and ready to push.
**Next phase:** None planned. Push the branch and open the pull request.

Phase 10 closed the findings in
[`audit/BUGS_AND_GAPS.md`](../../audit/BUGS_AND_GAPS.md) using the order in
[`audit/IMPLEMENTATION_PLAN.md`](../../audit/IMPLEMENTATION_PLAN.md). It adds no
module, endpoint, permission, table, or required environment variable, and it
left no in-scope audit row open. Final evidence:
[`PHASE_10_REPORT.md`](PHASE_10_REPORT.md), [`CHANGELOG.md`](../CHANGELOG.md)
and [`RELEASE_CHECKLIST.md`](../RELEASE_CHECKLIST.md).

## Release 1.0 Complete

The initial release defined by README §25 is complete on
`feat/phase-9-production-readiness`. What shipped:

- **Platform:** SaaS tenant registration, email/password authentication with
  JWT access and rotating refresh tokens, role-based authorization by
  permission code, forced-RLS tenant isolation, and organization settings.
- **Core HR:** departments, designations, branches, work locations, employment
  types, employee management, employee profiles, and reporting-manager
  assignment.
- **Attendance:** check-in/check-out in the tenant timezone (including
  overnight shifts), monthly history and summary, HR correction, append-only
  history, regularization, and manual period locks.
- **Leave:** types, effective-dated policies, application, one approval stage,
  balances and ledger, history, and atomic `ON_LEAVE` attendance sync.
- **Shifts:** shift creation, effective-dated assignment, working days, weekly
  offs, and overnight support.
- **Security and operations:** append-only audit log with a tenant/platform RLS
  boundary, input validation, database role separation, security headers, rate
  limits, full integration test coverage, Playwright full-workflow coverage,
  backup/restore scripts, and deployment/operations runbooks.

Evidence for every capability is in [PHASE_9_REPORT.md](PHASE_9_REPORT.md)
under "Release 1.0 Certification".

## Phase Progress

| Phase | Name | Status | Branch | Key Deliverables |
|-------|------|--------|--------|------------------|
| 1 | Project Foundation | Done | `feat/phase-1-foundation` | Git repo, React/Vite frontend, Spring Boot backend, PostgreSQL 17 Docker Compose, Flyway, health endpoint, global exception handling, initial docs |
| 2 | SaaS Multi-Tenant Foundation | Done | `feat/phase-2-tenant-foundation` | Tenant registration (POST /api/v1/auth/register), provisioning, tenant context, RLS (ENABLE+FORCE), `vrevium_runtime` role, credential split, PlatformAdminSeedGuard, BCrypt(12), dev/test X-Tenant-ID header, 9 backend ITs + 10 frontend tests passing |
| 3 | Authentication and Authorization | Done | `feat/phase-3-auth` | Login, HS256 JWT access tokens, rotating refresh cookies with theft detection, Spring Security filter chain, RBAC, email verification, password reset, platform tenant list/suspend/activate, 23 backend tests + 26 frontend tests |
| 4 | Organization and Core HR | Done | `feat/phase-4-org-corehr` | Organization profile, departments, designations, branches, work locations, employment types, employee CRUD with generated tenant-scoped codes, reporting managers, status transitions, addresses/contacts/documents, field-level visibility, permission-aware UI, 29 backend tests + 46 frontend tests |
| 4.5 | Core HR Hardening | Done | `feat/phase-4.5-corehr-hardening` | Append-only employee history (V13), transactional history writes, read-only history endpoint and timeline, 2 backend ITs |
| 5 | Shift Management | Done | `feat/phase-5-shift` | Shift CRUD with working days, optional applicable work location, grace period, break duration, generated overnight flag, effective-dated assignments with GiST overlap guard, work-location match enforcement, auto-close on reassignment, employee shift panel, My Shift self-service, 18 backend ITs + 21 frontend tests |
| 6 | Attendance Management | Done | `feat/phase-6-attendance` | Tenant policy and holiday calendar, daily records with overnight shift support, server-timed check-in/out, monthly summary, late/early identification, HR entry/correction with append-only history, employee regularization workflow with cancellation, manual period locks, permission-aware frontend, 45 backend ITs + 29 frontend tests |
| 7 | Leave Management | Done | `feat/phase-7-leave` | Leave types and effective-dated policies, employee requests with a single approval stage and HR fallback, self-approval blocked by default, yearly balances, append-only ledger and approval trail, atomic `ON_LEAVE` attendance sync with `LEAVE_APPROVED` history, holiday consumption through `HolidayProvider`, permission-aware frontend, 48 backend ITs + 25 frontend tests |
| 8 | Dashboards and Final Integration | Done | `feat/phase-8-dashboards` | Four read-only, permission-gated dashboards (admin, manager, employee, platform), section-level null gating, recursive team aggregate, recent-activity union, role-aware frontend with no new library, 25 backend ITs + 13 frontend tests + local Playwright smoke, no migration or new permission |
| 9 | Security and Production Readiness | Done ✅ | `feat/phase-9-production-readiness` | Append-only audit log with dual-audience RLS (V24, hardened by V27), employee account provisioning/onboarding, per-tenant scheduled jobs, SMTP email, security headers/rate limiting, Prometheus metrics and correlation logging, backup/restore scripts, deployment and operations docs, full test sweep, Playwright full-workflow coverage, [PHASE_9_REPORT.md](PHASE_9_REPORT.md) |
| 10 | Frontend Design & Module Polish | Done ✅ | `feat/frontend-design-overhaul` | Design system and accessible shell (A–C), four complete role dashboards (D), module polish with toasts/sorting/searchable pickers/tabs (E), hardening with OpenAPI gate, index, code splitting and startup assertion (F), audit retention, executed restore drill, changelog and release checklist (G). All 86 audit IDs resolved or accepted; V1–V30; [PHASE_10_REPORT.md](PHASE_10_REPORT.md) |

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

### Phase 4 — Organization and Core HR (Delivered)

- **Database (V9–V12):** `org_organization_profiles`, `org_departments`, `org_designations`, `org_branches`, `org_work_locations`, `org_employment_types`, `emp_employees`, `emp_employee_addresses`, `emp_employee_contacts`, `emp_employee_documents`; mandatory common columns, composite tenant foreign keys, tenant-leading indexes, tenant-scoped partial unique indexes; `ENABLE` + `FORCE` RLS on all ten tenant tables; runtime grants; per-tenant organization-profile backfill; 17 `ORG_*`/`EMPLOYEE_*` permissions mapped to `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`, and `EMPLOYEE`
- **Backend:** `org` module (profile + department/designation/branch/work-location/employment-type CRUD, soft delete, status toggles, parent-cycle and reference guards); `emp` module (employee list/search/detail/self/team/create/update/status/delete, generated or explicit employee codes, manager-cycle validation, joining lookahead, field-level visibility, address/contact/document subresources); shared `BaseTenantEntity`, `AuditActor`, and `PageResponse`; new tenants receive an organization profile during registration
- **Frontend:** permission-aware navigation; organization profile editor; five master-data pages; employee directory with filters; employee create/edit form; employee detail with status transitions and address/contact/document management; My Profile and My Team; all pages handle loading, empty, and error states; no new UI libraries
- **Tests:** 29 backend ITs (6 new Phase 4 organization/core-HR tests); 46 frontend Vitest tests across 12 files; Playwright Phase 4 `@smoke` flow local-only
- **CI:** frontend job adds `npm run lint` alongside tests, type-check, and build
- **Docs updated:** API_DESIGN.md (Phase 4 endpoints and permissions), ARCHITECTURE.md (module layout, field visibility, decisions D-21–D-25), DATABASE_DESIGN.md (Phase 4 table inventory, RLS, constraints, seeds), SECURITY.md (tenant isolation, platform-admin separation, personal-data visibility), PHASE_4_REPORT.md (evidence, verification, decisions), MASTER_ROADMAP.md

### Phase 4.5 - Core HR Hardening (Delivered)

- **Database (V13):** append-only `emp_employee_history` with a composite tenant FK to `emp_employees`, JSONB old/new snapshots, effective timestamps, RLS ENABLE + FORCE, tenant-leading indexes, and an update/delete-rejecting trigger; Indian mobile CHECK on `emp_employees.contact_number`.
- **Backend:** transactional history recording in `EmployeeService` for employee updates and status changes; `GET /api/v1/employees/{id}/history` uses the same read authorities and self/team object check as employee detail.
- **Frontend:** read-only employee History tab with change type, old/new values, effective timestamp, and actor.
- **Tests:** 2 `EmployeeHistoryIT` tests; the full suite remained green.
- **Docs updated:** API_DESIGN.md, ARCHITECTURE.md, DATABASE_DESIGN.md, SECURITY.md, PHASE_4.5_REPORT.md, MASTER_ROADMAP.md; V1-V12 unchanged.

### Phase 5 - Shift Management (Delivered)

- **Database (V14-V16):** `shift_shifts`, `shift_working_days`, `shift_assignments`; generated `is_overnight`, mandatory working days, effective-date checks, composite tenant FKs (including the optional applicable work location), GiST exclusion constraint for overlapping assignments, tenant-leading indexes, partial unique shift code, partial applicable-location index, `ENABLE` + `FORCE` RLS, runtime grants, and five shift permission seeds.
- **Backend:** `shift` module with shift CRUD/status/delete, working-day replacement, work-location validation and list filtering, effective-dated assignments, work-location mismatch rejection, auto-close of the previous open assignment on reassignment, overlap detection, self-service `/shifts/me`, current-shift resolution with `endsAtLocal`/`endsAtNextDay`, and `ShiftAccessGuard`; D-27 through D-32 enforced.
- **Frontend:** shift list/search/status/work-location filters, create/edit form with working-day and applicable-location selection, detail page with assignment history and location warning, employee Shift tab with mismatch warning, My Shift page, permission-aware routes/navigation; loading, empty, and error states; React Hook Form + Zod; no new UI libraries.
- **Tests:** 18 backend shift ITs across 5 classes; 21 frontend shift Vitest tests across 5 files; full suites 49 backend and 68 frontend tests; Playwright `shift-smoke.spec.ts` executed locally against the dev stack.
- **Docs updated:** API_DESIGN.md, ARCHITECTURE.md, DATABASE_DESIGN.md, SECURITY.md, PHASE_5_REPORT.md, MASTER_ROADMAP.md; V1-V15 unchanged, V16 added in the recheck.

### Phase 6 — Attendance Management (Delivered)

- **Database (V17-V20):** `att_policies`, `att_holidays`, `att_records`, `att_attendance_history`, `att_regularization_requests`, and `att_period_locks`; status matrix checks, one-record-per-employee-per-date uniqueness, holiday null-safe uniqueness, pending-request and active-lock partial unique indexes, composite tenant FKs to employees/shifts/locations/users, tenant-leading indexes, append-only history trigger, `ENABLE` + `FORCE` RLS on all six tables, runtime grants, default-policy backfill, and 13 attendance permission seeds. V20 adds the `CANCELLED` regularization state without weakening the state checks.
- **Backend:** `att` module with policy/holiday/record/regularization/period-lock services, `AttendanceCalculationService` for D-33 derivation and monthly summaries, `AttendanceAccessGuard` for self/team object checks, five controllers, DTO/mapper/validation layers, and transactional history writes; `TenantService.registerTenant` creates the default policy in the same transaction. The recheck adds employee cancellation of own pending requests (D-38).
- **Frontend:** My Attendance, My Regularization (with cancel action), HR attendance list/detail with history, regularization review queue, attendance policy, holidays, and period locks; React Hook Form + Zod; loading/empty/error states; permission-aware Attendance navigation; no new UI libraries.
- **Tests:** 45 backend attendance ITs across 7 classes (`AttendanceSelfServiceIT` 9, `AttendanceHrIT` 15, `AttendanceRegularizationIT` 12, `AttendanceRlsIT` 5, `AttendanceOvernightIT` 2, `AttendanceHolidayIT` 1, `AttendancePeriodLockIT` 1); 29 frontend attendance tests across 5 files; full suites 94 backend and 97 frontend tests; Playwright `attendance-smoke.spec.ts` @smoke executed locally.
- **Docs updated:** API_DESIGN.md, ARCHITECTURE.md, DATABASE_DESIGN.md, SECURITY.md, PHASE_6_REPORT.md, MASTER_ROADMAP.md; V1-V16 unchanged, V20 added in the recheck.

### Phase 7 — Leave Management (Delivered ✅)

Branch: `feat/phase-7-leave` — evidence and verification: [PHASE_7_REPORT.md](PHASE_7_REPORT.md).

- **Database (V21-V23):** `lev_leave_types`, `lev_leave_policies`, `lev_leave_requests`, `lev_leave_balances`, `lev_leave_ledger`, and `lev_leave_approvals`; mandatory common columns on the four mutable tables, append-only ledger and approval triggers, composite tenant FKs to employees/types/locations/users, tenant-leading indexes, `NULLS NOT DISTINCT` active-policy uniqueness, GiST date-overlap exclusion for pending/approved requests, partial duplicate-deduction index, formula check on balances, `ENABLE` + `FORCE` RLS on all six tables, runtime grants, and 13 permission seeds plus the reused `LEAVE_REQUEST_APPROVE`. V23 also extends the authorized attendance-history change types with `LEAVE_APPROVED` and `LEAVE_CANCELLED`.
- **Backend:** `lev` module with type/policy/request/balance services, `LeaveWorkingDayService` for holiday-aware totals, `LeaveAttendanceSyncService` for atomic `ON_LEAVE` sync and lock checks, `LeaveAccessGuard` for self/team/tenant scope, four controllers under `/api/v1/leave`, DTO/mapper/validation layers, `LeaveProperties` for request windows and self-approval, and a shared `HolidayProvider` contract implemented by attendance.
- **Frontend:** My Leave (preview, apply, cancel, ledger-aware balances), Leave Approvals, Leave Types, Leave Policies, and Leave Balances pages; React Hook Form + Zod; loading/empty/error states; permission-filtered Leave navigation and routes; tenant balance actions gated by adjust/initialize permissions; no new UI libraries.
- **Tests:** 55 backend leave ITs across 5 classes (`LeaveRequestIT` 16, `LeaveApprovalIT` 16, `LeaveTypePolicyIT` 10, `LeaveBalanceIT` 9, `LeaveRlsIT` 4), including cross-year, approval-time recompute, balance recheck, initialization ordering, and policy-flag coverage; 25 frontend leave tests across 5 files; Playwright `leave-smoke.spec.ts` @smoke executed locally and passing.
- **Docs updated:** API_DESIGN.md, ARCHITECTURE.md, DATABASE_DESIGN.md, SECURITY.md, PHASE_7_REPORT.md, MASTER_ROADMAP.md; V1-V20 unchanged except the authorized V23 attendance-history change-type extension.

### Phase 8 — Dashboards and Final Integration (Delivered ✅)

Branch: `feat/phase-8-dashboards` — evidence and verification: [PHASE_8_REPORT.md](PHASE_8_REPORT.md).

- **Database:** no migration, table, column, index, constraint, trigger, or RLS policy. Dashboard reads use the existing tenant transactions, forced RLS, and `vrevium_runtime` NOBYPASSRLS boundary.
- **Backend:** `dashboard` module with four `GET /api/v1/dashboard/{admin,manager,employee,platform}` endpoints, DTOs/mapper, section-level permission gating, a shared access guard, a tenant-scoped recursive reporting-chain CTE (depth cap 50), aggregate counts only, recent-activity union capped at 20, and `404 {"canLink": false}` for unlinked self-service accounts.
- **Frontend:** role-aware `/` route (platform, tenant admin/HR, manager, employee), admin/manager/employee/platform views with loading, error, and clean empty states, simple cards and CSS bars only (no chart library), employee check-in/out reusing the existing attendance API, responsive layout, no new dependency.
- **Tests:** 38 backend dashboard ITs across 5 classes (`AdminDashboardIT` 9, `ManagerDashboardIT` 8, `EmployeeDashboardIT` 11, `PlatformDashboardIT` 4, `DashboardPermissionIT` 6) covering aggregate correctness, present/work-from-home/half-day consistency, role/endpoint 403s, partial section nulls, cross-tenant isolation, the recursive chain, overnight-shift `todayShift`/check-in semantics, constant query counts, holiday and activity edge cases, and tenant status mapping; 13 frontend dashboard tests across 5 files; Playwright `dashboard-smoke.spec.ts` @smoke executed locally and passing.
- **Recheck corrections:** admin and manager dashboards now report the same status set and definition (`present = PRESENT + WORK_FROM_HOME`, `HALF_DAY` as its own `halfDays`, `WORK_FROM_HOME` as its own subset); `todayShift` resolves the currently-active shift, including the tail of yesterday's overnight shift (D-53); upcoming holidays deduplicate by calendar date; the platform dashboard exposes `inactiveTenants`; query-count constancy is asserted with Hibernate statistics; and the edge-case tests listed in the decisions log were added.
- **Docs updated:** API_DESIGN.md, ARCHITECTURE.md, DATABASE_DESIGN.md, SECURITY.md, PHASE_8_REPORT.md, MASTER_ROADMAP.md; README.md, PHASE_1-7_REPORT.md, and V1-V23 untouched.

### Phase 9 — Security and Production Readiness (Delivered ✅)

Branch: `feat/phase-9-production-readiness` — evidence and verification: [PHASE_9_REPORT.md](PHASE_9_REPORT.md).

- **Database (V24-V27):** append-only `vrmhr_audit.audit_events` with an explicit action catalogue, dual tenant/platform RLS (platform rows gated by the `app.is_platform_admin` flag in V27), tenant-leading indexes, and no update/delete grants; `emp_employees.tenant_user_id` with a composite tenant FK and partial unique link index; `vrmhr_sys.sys_job_runs` with a one-way status trigger and forced RLS; `att_policies.auto_absent_window_hours`; `lev_leave_policies.last_accrual_run_at`; permissions `AUDIT_LOG_READ`, `EMPLOYEE_PROVISION_USER`, `EMPLOYEE_SELF_PROFILE_WRITE`, and `SCHEDULER_JOB_RUN`.
- **Backend:** transactional audit writes across employee, attendance, leave, shift, organization, tenant, and platform services; tenant and platform audit reads; employee provision/deprovision with onboarding tokens; auto-absent and leave-accrual jobs with per-tenant run rows and failure isolation; manual scheduler trigger; SMTP email with TLS; security headers, rate limiting, CSRF-resistant bearer/refresh design; correlation ids, Micrometer counters, health indicator, and structured logging; verified backup/restore scripts.
- **Frontend:** tenant Audit Log viewer with filters and pagination, platform audit view, employee "User account" provision/deprovision panel, public onboarding page, audit-backed dashboard recent activity, permission-gated navigation and routes, unit tests for the audit viewer.
- **Tests:** new audit recording/access/RLS/platform-boundary, safe-metadata, employee provisioning/self-service identity, auto-absent/accrual/isolation, metrics, health, auth/SQL-injection, security-header, rate-limit, SMTP, recovery, and tenant-table RLS sweep suites, plus the full backend and frontend sweeps and the executed Playwright full workflow.
- **Docs updated:** API_DESIGN.md, ARCHITECTURE.md, DATABASE_DESIGN.md, SECURITY.md, MASTER_ROADMAP.md, PHASE_9_REPORT.md, OPERATIONS.md, DEPLOYMENT.md; README.md receives only the deployment/operations links. V1-V23 and PHASE_1-8_REPORT.md are untouched.

## Decisions Log

| ID | Decision | Phase | Status |
|----|----------|-------|--------|
| D-01 | PostgreSQL 17 locked; Flyway compatibility via `flyway-database-postgresql` | 1 | Accepted |
| D-02 | Flyway only migration mechanism; no `DatabaseInitializer`, no `ddl-auto` | 1 | Accepted |
| D-03 | Schema-per-module, tenant-per-row (shared schema, `tenant_id` isolation) | 1 | Accepted |
| D-04 | Shared schema over schema-per-tenant | 1 | Accepted |
| D-05 | RLS mandatory for tenant tables — delivered in Phase 2 | 2 | Accepted |
| D-06 | No servlet context path; `/api/v1` base keeps Actuator/OpenAPI at root | 1 | Accepted |
| D-07 | CORS restricted; dev origin `http://localhost:5173`, configurable | 1 | Accepted |
| D-08 | No business modules in Phase 1 | 1 | Accepted |
| D-09 | Application timezone `Asia/Kolkata` per layer; pgjdbc URL `TimeZone=Asia/Kolkata` | 1 | Accepted |
| D-10 | Windows JVM timezone workaround via `windows-timezone` Maven profile + `spring-boot-maven-plugin` | 1 | Accepted |
| D-11 | Credential split: `vrevium_app` (migrations) vs `vrevium_runtime` (app, NOBYPASSRLS); 5 env vars | 2 | Accepted |
| D-12 | Tenant context per transaction via `set_config('app.tenant_id', ?, true)` | 2 | Accepted |
| D-13 | PlatformAdminSeedGuard blocks prod with placeholder password | 2 | Accepted |
| D-14 | Phase 2 auth surface limited to `POST /api/v1/auth/register`; all else 401 | 2 | Accepted |
| D-15 | HS256 JWT access tokens (15 min) + opaque rotating refresh tokens (7 days) in `HttpOnly; SameSite=Strict; Path=/api/v1/auth` cookie; `Secure` in prod; access token in memory only | 3 | Accepted |
| D-16 | Refresh tokens stored SHA-256-hashed; rotation on every refresh; reuse of revoked/rotated token revokes the whole family | 3 | Accepted |
| D-17 | Login lockout keyed by normalized email: 5 failures in 15 min -> 30-min lock, HTTP 423; IP recorded for audit only | 3 | Accepted |
| D-18 | JWT `tenant_id` is the only production tenant source; `X-Tenant-ID`/`X-Test-Tenant-Id` dev/test only; prod rejects with 400; platform APIs use `@PreAuthorize("hasRole('PLATFORM_ADMIN')")` | 3 | Accepted |
| D-19 | Email verification 24 h, password reset 60 min, both single-use; reset revokes refresh tokens; forgot-password always 202 | 3 | Accepted |
| D-20 | Four narrow `SECURITY DEFINER` pre-auth lookup functions owned by `NOLOGIN ... BYPASSRLS` role `vrevium_auth_lookup`; runtime has EXECUTE only; PUBLIC revoked | 3 | Accepted |
| D-21 | Employee codes are generated from the organization-profile counter under `SELECT ... FOR UPDATE` as `PREFIX-NNNN`; a partial unique index on `(tenant_id, employee_code) WHERE is_deleted = FALSE` is authoritative | 4 | Accepted |
| D-22 | Employee list/team responses omit `personal_email`, `contact_number`, `date_of_birth`, and emergency contacts; the detail view exposes personal fields only to `EMPLOYEE_READ`, or to `EMPLOYEE_READ_SELF`/`EMPLOYEE_READ_TEAM` after an object-level check | 4 | Accepted |
| D-23 | Permission codes are the authoritative authorization signal in `@PreAuthorize`; role names are never used for tenant business endpoints | 4 | Accepted |
| D-24 | Platform administrators have no `tenant_id` and are rejected with 403 from `/api/v1/employees/**`; this is intentional tenant isolation, not a defect | 4 | Accepted |
| D-25 | Employee self-service identity maps the authenticated user's email to `emp_employees.official_email` because employees have no `tenant_user_id`; tenant-user provisioning for employees is deferred | 4 | Accepted |
| D-26 | Employee history is append-only, one row per changed employment field, written in the same transaction as the employee update, with JSONB snapshots and a database trigger rejecting `UPDATE`/`DELETE` | 4.5 | Accepted |
| D-27 | Every shift requires at least one working day; empty, duplicate, and out-of-range day lists are rejected and accepted days are stored ascending | 5 | Accepted |
| D-28 | Shift edits update only the shift definition and working days; assignment rows are never rewritten or re-dated, and shifts with assignment history are deactivated instead of deleted | 5 | Accepted |
| D-29 | Shift times are wall-clock values in the organization-profile timezone only; there is no per-shift timezone and overnight shifts are never normalized | 5 | Accepted |
| D-30 | A shift may target one optional work location (NULL means all locations); scope is stored on the shift with a tenant-leading composite FK and an exact-match list filter, with no branch scope and no snapshot in assignments | 5 | Accepted |
| D-31 | A location-scoped shift can only be assigned to an employee whose work location matches; a different or missing location returns 400 `WORK_LOCATION_MISMATCH` | 5 | Accepted |
| D-32 | Reassigning with a later effective-from auto-closes the previous open assignment on the day before; same-start-date requests remain 409 `SHIFT_ASSIGNMENT_OVERLAP`, and the GiST constraint stays authoritative | 5 | Accepted |
| D-33 | Attendance date is the shift start date; an overnight-tail check-in belongs to yesterday's shift, the expected window and metrics are snapshotted into the record, and the policy standard window is the no-shift fallback | 6 | Accepted |
| D-34 | `HOLIDAY` and `WEEKLY_OFF` are non-presence statuses only when no check-in exists; explicit presence records are never overwritten, and the summary unions explicit records with derived calendar days | 6 | Accepted |
| D-35 | `ON_LEAVE` was manual in Phase 6; Phase 7 approval now writes it automatically as part of the atomic leave approval (D-41), while HR manual entry remains available | 6 | Accepted |
| D-36 | Period locks are manual month-level episodes; there is no automatic lock or batch job, and reopen ends the episode while preserving the lock/reopen trail | 6 | Accepted |
| D-37 | Attendance history is append-only with JSONB old/new snapshots, `effective_from`, and `changed_by`; the repository exposes insert/read only and a trigger rejects update/delete | 6 | Accepted |
| D-38 | Regularization cancellation is an employee-owned `PENDING`-only withdrawal; it sets `CANCELLED`, writes no attendance history, and is blocked by an active period lock | 6 | Accepted |
| D-39 | Leave working dates exclude holidays (via `HolidayProvider`) and non-working days from the active shift assignment or attendance-policy weekly offs; full-day totals are the working-date count and a half-day is 0.5 | 7 | Accepted |
| D-40 | One leave approval stage: an assigned manager in the reporting chain or tenant-wide HR read; self-approval is blocked unless `app.leave.allow-self-approval=true`; multi-stage approval is deferred | 7 | Accepted |
| D-41 | Approval writes the ledger deduction, balance update, `ON_LEAVE` attendance rows, `LEAVE_APPROVED` history, request status, and approval row in one transaction; locked periods reject the whole approval and `ON_LEAVE` never carries check-in/out stamps | 7 | Accepted |
| D-42 | `lev_leave_balances` is a cache of the append-only ledger; `balance_days` is recomputed from ledger amounts, the formula is a database check, and a partial unique index prevents duplicate deductions per request | 7 | Accepted |
| D-43 | The attendance module owns the holiday calendar; leave consumes it only through the `HolidayProvider` contract and never queries `att_holidays` directly | 7 | Accepted |
| D-44 | Accrual frequency, carry-forward, expiry, encashment, and loss-of-pay are configuration only; Phase 7 runs no batch and initialization writes an opening entitlement only | 7 | Accepted |
| D-45 | Leave cancellation is an employee-owned `PENDING`-only withdrawal; approved cancellation is deferred because it would require a refund and attendance reversal | 7 | Accepted |
| D-46 | Leave requests must start and end in the same calendar year; a cross-year range is rejected with `400 LEAVE_CROSS_YEAR_NOT_ALLOWED` instead of splitting across two yearly balances | 7 | Accepted |
| D-47 | `requires_manager_approval` and `requires_hr_final_approval` are decoration-only in Phase 7; the single approval stage is always enforced and multi-stage routing is deferred | 7 | Accepted |
| D-48 | Dashboards are read-only aggregates over existing tables; Phase 8 adds no migration, table, RLS policy, permission, cache, materialized view, or write path | 8 | Accepted |
| D-49 | Role-to-endpoint mapping is intentional: out-of-scope callers receive 403, while permitted endpoints return only the sections whose read code the caller holds and `null` for the rest | 8 | Accepted |
| D-50 | Recent activity unions employee history, attendance history, and leave decisions, newest first, capped at 20; the dedicated audit log is deferred to Phase 9 | 8 | Accepted |
| D-51 | Employee and manager dashboards reuse attendance/leave rules: all dashboards report the same status set; `present` counts `PRESENT` + `WORK_FROM_HOME`, `WORK_FROM_HOME` is also its own subset, `HALF_DAY` is its own `halfDays` count and is not folded into `present`, monthly present includes WFH, and today's attendance uses the attendance date derivation | 8 | Accepted |
| D-52 | The platform dashboard exposes tenant registry counts (active, suspended, inactive) and recent tenants only, never tenant business data | 8 | Accepted |
| D-53 | The employee dashboard's `todayShift` resolves the shift active at the current instant, applying the same D-33 derivation as attendance; during yesterday's overnight tail it returns that shift with `endsAtLocal` today and `endsAtNextDay=true` | 8 | Accepted |
| D-54 | Audit events are append-only and written in the same transaction as the business write; `safe_metadata` excludes credentials, tokens, contacts, addresses, birth dates, salary, Aadhaar, and PAN | 9 | Accepted |
| D-55 | Audit RLS separates audiences: tenant rows require `app.tenant_id`; platform rows require both `tenant_id IS NULL` and the transaction-local `app.is_platform_admin = 'true'` flag (V27), set only by the platform read path; the tenant endpoint requires `AUDIT_LOG_READ` and the platform endpoint requires `PLATFORM_ADMIN` | 9 | Accepted |
| D-56 | Scheduled jobs run once per tenant in isolated transactions with a `sys_job_runs` row per attempt; one tenant's failure is recorded as `FAILED` and never rolls back another tenant; cron is disabled until backups are verified and manual triggers are audited | 9 | Accepted |
| D-57 | Auto-absent marks only unmarked working days older than `att_policies.auto_absent_window_hours`, skipping locked periods, existing records, holidays, weekly offs, and approved leave; synthetic records carry no stamps or sources | 9 | Accepted |
| D-58 | Leave accrual posts one ledger entry per monthly/quarterly/yearly period and is idempotent through `lev_leave_policies.last_accrual_run_at`; accrual policies open at zero and no zero-amount opening ledger row is written | 9 | Accepted |
| D-59 | Employee provisioning creates and links exactly one tenant user per employee with a random unreturned placeholder password; email delivery happens after commit and the response reports whether it was sent; self-service identity resolves `tenant_user_id` first and falls back to `official_email` only for unprovisioned employees | 9 | Accepted |
| D-60 | First-login onboarding reuses the single-use email-verification token, sets the password, marks the email verified, and revokes existing refresh tokens | 9 | Accepted |
| D-61 | Security headers, per-IP rate limit windows, prod-only HSTS, prod tenant-header rejection, secure cookies, SMTP/TLS configuration, dependency review, and secret scanning form the Phase 9 hardening baseline | 9 | Accepted |
| D-62 | Correlation ids, structured logs, Micrometer Prometheus counters, a scheduled-jobs health indicator, and verified backup/restore scripts complete operational readiness | 9 | Accepted |
| D-63 | Audit retention is a per-tenant scheduled job (`AUDIT_RETENTION`, V30) that deletes tenant events older than `AUDIT_RETENTION_DAYS` (default 365). Append-only is unchanged for every request path: the trigger permits `DELETE` only inside the job's transaction-local `app.audit_purge` flag, `UPDATE` stays forbidden, and platform-level events (`tenant_id IS NULL`) are not purged by a tenant job. Each run is audited as `AUDIT_RETENTION_PURGE` | 10-G | Accepted |
| D-64 | The initial 1.0.0 release ships with `SCHEDULER_ENABLED=false` even after the executed restore drill. Enabling is an operator action with five documented preconditions, a manual pilot run per job, and monitoring on failed runs; the change needs no migration or data edit | 10-G | Accepted |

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

### Phase 4 Carry-over
- **Employee accounts are not provisioned** — `emp_employees` has no `tenant_user_id`; `/employees/me` maps the authenticated email to `official_email`. Tenant-user provisioning for employees is deferred (D-25).
- **Employee documents store metadata only** — `document_url` points to externally stored files; upload/download handling is out of Phase 4 scope.
- **Sensitive identifiers are excluded** — Aadhaar, PAN, bank details, and file uploads are intentionally not implemented.
- **Platform administrators cannot use employee APIs** — they have no tenant context, so `/api/v1/employees/**` returns 403 by design (D-24).
- **No sample organization data is seeded** — departments, designations, and employees start empty per tenant; only the organization profile is provisioned or backfilled.
- **Playwright Phase 4 smoke is local-only** - `frontend/e2e/org-core-hr-smoke.spec.ts` requires the dev backend and is not CI-gated.

### Phase 4.5 Carry-over
- None. Employee history is append-only and read-only by design.

### Phase 5 Carry-over
- **Employee accounts are still not provisioned** - `/shifts/me` and employee-scoped shift reads map the authenticated email to `official_email` (D-25). Tenant-user provisioning remains deferred.
- **Shift edits do not version the shift definition** - assignment rows are preserved, but reading an old assignment uses the shift's current definition. A versioned shift history is deferred.
- **Shift scoping is one location or all** - a shift cannot target multiple named locations or a branch group; that broader targeting model is deferred (D-30).
- **No holiday calendar or weekly-off exceptions** - working days are a fixed weekly pattern; holidays and date-specific overrides belong to later phases.
- **No bulk assignment or roster planning** - assignments are created one employee at a time.
- **No attendance integration yet** - Phase 6 will consume the current-shift contract.
- **Legacy shift permissions remain unused** - `SHIFT_MANAGE` and `OWN_SHIFT_VIEW` stay in the Phase 2 catalog; Phase 5 uses the five new codes.
- **Playwright Phase 5 smoke is local-only** - `frontend/e2e/shift-smoke.spec.ts` was executed against the dev stack but is not CI-gated.

### Phase 6 Carry-over
- **`ON_LEAVE` was manual in Phase 6** - HR could set it through attendance entry/correction. Phase 7 approval now writes it automatically (D-35/D-41).
- **Employee accounts are still not provisioned** - attendance self-service maps the authenticated email to `official_email` (D-25). Tenant-user provisioning for employees remains deferred.
- **No biometric, GPS, selfie, device, or third-party attendance capture** - check-in/check-out uses server time, and HR entry is explicit. These integrations remain out of scope.
- **One session per day** - a single check-in/check-out pair per employee per attendance date is supported; multiple sessions/splits are deferred.
- **No overtime or payroll calculation** - Phase 6 stores worked/late/early minutes only; overtime, penalties, and payroll integration are deferred.
- **No automatic absence or period locking** - absence is an explicit HR status and locks are manual month-level actions (D-34/D-36).
- **Leave integration arrived in Phase 7** - approved leave writes `ON_LEAVE` attendance and `LEAVE_APPROVED` history atomically (D-41).
- **Legacy attendance permissions remain unused** - `ATTENDANCE_MANAGE`, `TEAM_ATTENDANCE_VIEW`, and `OWN_ATTENDANCE_VIEW` stay in the Phase 2 catalog; Phase 6 uses the 13 new codes.
- **Playwright Phase 6 smoke is local-only** - `frontend/e2e/attendance-smoke.spec.ts` was executed against the dev stack but is not CI-gated.

### Phase 8 Carry-over
- **Dashboard data is not cached** - every mount refetches with `staleTime: 0`; there is no cache, materialized view, or scheduled aggregate. If a dashboard query is measured slow at scale, Phase 9 can add caching or a Phase 9 V24+ covering index/materialized view.
- **Recent activity was a history union** - resolved in Phase 9: the feed now reads the append-only `vrmhr_audit.audit_events` table (D-50 delivered).
- **No platform-level recent activity feed** - the platform dashboard lists recently created tenants only; a platform-wide recent-activity view is deferred to Phase 9.
- **Charts and dashboard actions** - Phase 10-D delivered a seven-day attendance trend and a leave-by-type distribution as dependency-free CSS bars (DASH-006), together with a freshness line and Refresh control. The earlier claim that views already used "small CSS bars" was inaccurate and is corrected: before Phase 10-D there were no bars on any dashboard. The chart library, interactive tooltips/zoom, CSV/PDF export, and dashboard notifications remain deferred.
- **Employee and manager role provisioning was manual** - resolved for employees in Phase 9: HR provisions a linked tenant user and the employee completes onboarding (D-25/D-59). The Playwright full workflow now exercises that employee path end to end; manager logins still come from the seeded role model.
- **Approval notification emails are not wired to dashboards** - Phase 9 delivers SMTP and onboarding/verification email, but leave apply/approve/reject and attendance decisions still send no email; they remain post-release work.
- **Playwright Phase 8 smoke is local-only** - `frontend/e2e/dashboard-smoke.spec.ts` is available for the dev stack but is not CI-gated.
- **Half-day reporting remains limited** - half-days are reported as their own `halfDays` count but there is no separate half-day trend or report.

### Phase 7 Carry-over
- **No payroll, loss-of-pay, or encashment** - balances and the ledger are operational data only; payroll integration and LOP calculations are deferred.
- **No accrual, carry-forward, or expiry execution** - policies store the configuration, but Phase 7 runs no batch job and initialization writes an opening entitlement only (D-44).
- **No multi-stage approval or comp-off** - Phase 7 ships one approval stage with an HR fallback; multi-stage routing and compensatory leave are deferred (D-40).
- **Approved cancellation and HR revoke are deferred** - only pending requests can be withdrawn; cancelling or revoking an approved request would need a refund and attendance reversal (D-45).
- **No leave notifications** - apply, approval, rejection, and cancellation do not send email or in-app notifications; the Phase 6 email plumbing is not wired to leave yet.
- **Half-day analytics remain limited** - half-day requests are stored, deducted, and counted in Phase 8 attendance totals, but there is no separate half-day trend or report.
- **No CSV import or bulk entitlement upload** - types, policies, and balances are managed through the API and UI one row at a time.
- **Holiday calendar is not duplicated** - leave consumes attendance holidays through `HolidayProvider`; there is no separate leave holiday table (D-43).
- **Employee accounts are still not provisioned** - leave self-service maps the authenticated email to `official_email` (D-25). Tenant-user provisioning for employees remains deferred.
- **Legacy leave permissions remain unused** - `LEAVE_POLICY_MANAGE`, `LEAVE_REQUEST_APPLY`, and `OWN_LEAVE_BALANCE_VIEW` stay in the Phase 2 catalog; Phase 7 uses the 13 new codes plus the reused `LEAVE_REQUEST_APPROVE`.
- **Playwright Phase 7 smoke is local-only** - `frontend/e2e/leave-smoke.spec.ts` is available for the dev stack but is not CI-gated.

### Phase 10 Audit Remediation Carry-over

The UI items below were deferred by the Phase 8/9 completion claims. All of them
were delivered in Phases 10-C to 10-E; the list is kept for history and points
at the closing workstream.

- **Dashboard completeness** — half-day and work-from-home tiles, a roster-derived "not marked yet" figure, explained check-in states, and a next action for a brand-new tenant (DASH-001, DASH-005, DASH-008, BE-001).
- **Dashboard resilience** — the `canLink:false` 404 panel, 403/500 states, tenant-date-driven calendar, freshness line and refresh control (DASH-004, DASH-007, DASH-011).
- **Navigation** — permission-filtered groups, account menu, drawer keyboard support, accessible collapsed labels, route breadcrumbs, skip link (NAV-001…NAV-010).
- **Design system adoption** — `DataTable`, `PageHeader`, `Toast`, `ConfirmDialog`, `EmptyState`, `ErrorState`, skeletons, `Tabs`, `Drawer`, `Tooltip`, `StatCard`, `ChartCard`; the unused CSS component layer is retired (DS-001, DS-003, FE-002, FE-003, FE-005, FE-006).
- **Module polish** — toasts on every mutation, searchable employee picker, server-side sorting, employee-detail tabs, one form library (FE-001, FE-004, FE-007, DS-004, DS-005).
- **Charts** — delivered in Phase 10-D as two dependency-free CSS/SVG charts (DASH-006); DOC-005 corrected the roadmap's "small CSS bars" claim. Interactive chart features and exports remain deferred.

### Phase 9 Carry-over
- **Rate limiting is per instance** - `RateLimitFilter` uses in-memory fixed windows, so a multi-instance deployment must enforce equivalent limits at the proxy or a shared edge.
- **Scheduler cron is opt-in** - dispatch ships disabled (`SCHEDULER_ENABLED=false`). Phase 10-G executed the backup/restore drill and documented the five enablement preconditions in `OPERATIONS.md`; each operator must repeat the drill in their own environment before flipping the flag. Manual triggers cover emergency runs. Jobs are simple per-tenant posts, not a durable queue, and have no retry/backoff.
- **Onboarding email is not retried** - SMTP delivery happens after commit and the API reports `onboardingEmailSent`; there is no outbox or automatic resend. HR can deprovision and reprovision to issue a new link.
- **Audit retention is implemented; export and analytics are not** - Phase 10-G adds the `AUDIT_RETENTION` job (V30, default 365 days) as the single sanctioned delete path for tenant audit rows. Export, archival to cold storage and cross-tenant analytics remain post-1.0, and the UI still shows actor ids and sanitised metadata rather than resolving every actor to a display name.
- **Backup encryption and off-host retention remain operator duties** - the scripts verify dump readability but do not encrypt, upload, or schedule themselves.
- **Playwright Phase 9 flows are local-only but executed** - the full 14-test suite, including `full-workflow.spec.ts`, passes against the local dev stack. It is not CI-gated, and the local run disables the auth rate limiter because the suite creates several tenants; the limiter is covered by `RateLimitFilterTest`.
- **Distributed rate limiting is post-1.0** - the in-memory limiter is single-node; a shared store or edge limiter is deferred.
- **Cloud deployment artifacts are post-1.0** - the release ships Docker for PostgreSQL and host/JAR deployment guidance; Kubernetes/Helm/Terraform artifacts are not part of the initial release.
- **OAuth/SSO is post-1.0** - only email/password authentication with JWT and refresh rotation is implemented.
- **Payroll, recruitment, performance, expense, asset, project, biometrics/GPS, and AI/BI remain out of scope** - no module, table, endpoint, permission, or UI was added (see PHASE_9_REPORT.md "Scope Verification").
- **Approved-leave cancellation with refund remains deferred (D-45)** - employees can cancel only `PENDING` requests; reversing an approved request needs a ledger refund and attendance reversal.
- **The mobile app and charts are post-1.0** - the frontend is a responsive web app with cards and CSS bars only; no native app or chart library is included.

## Phase 10 — Frontend Design & Module Polish

**Goal:** Deliver the dashboard, sidebar and module screens the product spec
describes — complete data, four states (loading / empty / error / denied), an
actionable next step, and a design system built from shared primitives — while
closing every finding in `docs/audit/BUGS_AND_GAPS.md`.

**Plan:** [`audit/IMPLEMENTATION_PLAN.md`](../../audit/IMPLEMENTATION_PLAN.md)
**Report:** [`PHASE_10_REPORT.md`](PHASE_10_REPORT.md) — per-phase evidence is in
`PHASE_10_A_REPORT.md` … `PHASE_10_F_REPORT.md`
**Release artifacts:** [`CHANGELOG.md`](../CHANGELOG.md),
[`RELEASE_CHECKLIST.md`](../RELEASE_CHECKLIST.md)
**UI contract:** [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md)

**Status:** COMPLETE 2026-12-08. Phases A–G are delivered and committed on
`feat/frontend-design-overhaul`; the full gate is green (255 backend tests, 210
frontend tests, lint 0/0, 188.67 kB gzip initial chunk, OpenAPI snapshot
match). All 86 audit IDs are resolved or accepted as post-1.0 deferrals; the
`## Phase Status` table in `audit/BUGS_AND_GAPS.md` and the traceability matrix
in the plan are the record. The branch is ready to push and open the pull
request.

## Documentation Index

| Document | Purpose | Last Sync |
|----------|---------|-----------|
| README.md | Product requirements (PRD) — **do not modify** | Phase 0 |
| ARCHITECTURE.md | System shape, package layout, tenant strategy, RLS, auth flow, attendance and leave flows, dashboards, audit/provisioning/scheduler decisions, commands | Phase 9 |
| DATABASE_DESIGN.md | Schemas, tables, columns, constraints, RLS classification, audit/provisioning/job tables, dashboard read rules, runtime role, time handling | Phase 9 |
| API_DESIGN.md | Base URL, endpoints per phase, auth surface, audit/provisioning/scheduler APIs, error shape, scope | Phase 9 |
| SECURITY.md | Password hashing, JWT, refresh rotation, lockout, tenant isolation, audit RLS, headers, rate limits, metrics exposure, SMTP/TLS, DB roles, secrets | Phase 10-A |
| DESIGN_SYSTEM.md | **UI/UX contract** — tokens, layout/sidebar/header/breadcrumb, per-role dashboards, component system, accessibility. Every frontend finding is graded against it | Phase 10 (new index entry) |
| PHASE_1_REPORT.md | Historical evidence - **do not modify** | Phase 1 |
| PHASE_2_REPORT.md | Historical evidence + decisions recorded during Phase 2 | Phase 2 |
| PHASE_3_REPORT.md | Phase 3 evidence, verification, decisions, and known limitations | Phase 3 |
| PHASE_4_REPORT.md | Phase 4 evidence, verification, decisions, and known limitations | Phase 4 |
| PHASE_4.5_REPORT.md | Phase 4.5 evidence, verification, decisions, and known limitations | Phase 4.5 |
| PHASE_5_REPORT.md | Phase 5 evidence, verification, decisions, and known limitations | Phase 5 |
| PHASE_6_REPORT.md | Phase 6 evidence, verification, decisions, and known limitations | Phase 6 |
| PHASE_7_REPORT.md | Phase 7 evidence, verification, recheck corrections, and known limitations | Phase 7 |
| PHASE_8_REPORT.md | Phase 8 evidence, verification, gating transcript, and known limitations | Phase 8 |
| PHASE_9_REPORT.md | Phase 9 evidence, verification, DoD transcript, and known limitations | Phase 9 |
| DEPLOYMENT.md | Production prerequisites, configuration, build, migration, and rollout procedure | Phase 9 |
| OPERATIONS.md | Scheduling (including audit retention), backups, executed restore drill, scheduler enablement, monitoring, rate limits, SMTP, and incident runbooks | Phase 10-G |
| CHANGELOG.md | Release history in Keep a Changelog format, baseline and Phase 10 | Phase 10-G |
| RELEASE_CHECKLIST.md | Pre-flight: build gate, env vars, Flyway V30, proxy/rate limits, scheduler flags, backup/rollback, smoke | Phase 10-G |
| MASTER_ROADMAP.md | This file - phase progress, decisions log, outstanding work | Phase 10-G |

## Phase Close Checklist

Before marking a phase complete, verify:

- [ ] All migrations apply cleanly on PostgreSQL 17 (Flyway)
- [ ] Backend integration tests pass (0 skipped, 0 failures)
- [ ] Frontend unit tests + TypeScript compilation + build pass
- [ ] **UI state matrix:** every affected route demonstrates loading, empty, error and permission-denied, with a row per route in the phase report (DOC-006)
- [ ] **Screenshots:** committed under `docs/assets/phase-10/{route}-{state}.png` for every affected route (DOC-006)
- [ ] **Accessibility:** keyboard pass recorded for the sidebar, drawer, dialogs and tables; axe critical/serious violations = 0 from Phase G (DOC-006)
- [ ] **Design system:** no new literal card/button/badge classes; shared primitives used where they exist (DS-001)
- [ ] Cross-tenant isolation tests prove RLS + runtime role enforcement
- [ ] Documentation updated: ARCHITECTURE.md, DATABASE_DESIGN.md, API_DESIGN.md, SECURITY.md, PHASE_N_REPORT.md, MASTER_ROADMAP.md
- [ ] No `@Disabled` tests in backend IT suite
- [ ] No stale phrases in docs (e.g., "Phase 1 has no tenant", "options=-c TimeZone", "Phase 3 will use BCrypt")
- [ ] README.md unchanged (git diff empty)
- [ ] No source code, migration, or test files modified during documentation sync
- [ ] Commit messages follow conventional format: `docs(<area>): <description>`
- [ ] Branch pushed; PR opened against `dev` (not `main`)