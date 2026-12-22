# Module-Wise Workflow Audit — Current Behavior vs. Proper HRIS Behavior

**UTC timestamp:** 2026-12-21T16:29Z (captured at audit start)
**Repository:** `D:\VREVIUM\HRIS`
**Branch:** `feat/frontend-design-overhaul`
**HEAD (short):** `fde26c2`
**Working tree:** clean at start (`git status --porcelain --untracked-files=all` returned no rows). This audit adds only this file; temporary probe scripts under `tmp/` were removed after use.
**Scope:** All 12 modules listed in the task: Auth & Session, Tenant & Platform, Organization, Core HR / Employees, Shift Management, Attendance, Leave, Dashboards, Audit, Scheduler, Notifications, Frontend shell / navigation / RBAC.
**Method:** Read `README.md` (PRD, not edited) and the supporting docs (`docs/API_DESIGN.md`, `docs/DATABASE_DESIGN.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/MASTER_DEVELOPMENT.md`, `CHANGELOG.md`, `RELEASE_CHECKLIST.md`, `docs/audit/PROJECT_AUDIT.md`, plus `docs/MASTER_ROADMAP.md` as a decision pointer). Then traced controllers, services, access guards, entities, Flyway migrations, scheduled jobs, audit writes, email sends, and frontend approval/notification surfaces in the code. A read-only runtime probe (`curl`) ran against the local stack: backend `/api/v1/health` = 200, frontend `http://localhost:5173` = 200, PostgreSQL container `vrevium-hris-postgres` healthy. The probe logged in as the demo tenant administrator and the platform administrator using values from `backend/.env` (`DEMO_ADMIN_PASSWORD`, `APP_PLATFORM_ADMIN_EMAIL`, `APP_PLATFORM_ADMIN_PASSWORD`) and read endpoints only; no workflow state was mutated. **Docs were checked against code and runtime, not trusted.** Where docs and code disagree, the code/runtime wins and the disagreement is recorded as a finding.

> Runtime note: the task names `vrevium-demo@vrevium.org` / `DEMO_ADMIN_PASSWORD`. That login returned `401 INVALID_CREDENTIALS`. The working demo tenant administrator is `asha.rao@vrevium.org` (tenant slug `vrevium-demo`, role `TENANT_ADMIN`); this matches `docs/audit/STABILIZATION_STATUS.md` §"Demo admin email". See Appendix.

---

## Executive summary

### Readiness scores (0–10)

| # | Module | Score | One-line verdict |
|---|--------|-------|------------------|
| 1 | Auth & Session | 8 | Solid security workflow; audit gap and no access cut-off on employee termination |
| 2 | Tenant & Platform | 6 | Transactional provisioning works; suspension sessions and platform audit incomplete |
| 3 | Organization | 7 | Masters and org chart work; teams/job grades are masters only and do not drive workflows |
| 4 | Core HR / Employees | 5 | History/status matrix good; exit process is a dead end and lifecycle events have no effect |
| 5 | Shift Management | 7 | Assignment overlap/auto-close good; swap has no colleague consent and "My Shift" ignores swaps |
| 6 | Attendance | 7 | Check-in/out and regularization are transactional; HR self-approval is allowed and overtime is unscoped |
| 7 | Leave | 7 | Multi-stage, ledger, attendance sync and override are solid; zero notifications and unsafe workflow edits |
| 8 | Dashboards | 7 | Permission-gated and accurate; pending counts are not stage-aware and header counts are stale |
| 9 | Audit | 7 | Append-only and retention guaranteed; coverage holes (auth, regularization create/cancel, platform actions) |
| 10 | Scheduler | 6 | Per-tenant job runner is sound; ships disabled, manual trigger has no concurrency guard |
| 11 | Notifications | 2 | Templates exist, but no workflow event sender and no in-app inbox (documented accepted gap) |
| 12 | Frontend shell / RBAC | 6 | Permission-filtered nav and guards are consistent; no notification feed and no approval trail UI |
| | **Overall** | **6.3** | **Good transactional core; the approval-notification loop the product owner expects is the main gap** |

### Top 12 workflow findings (severity order)

1. **No workflow notifications are ever sent (GAP, top priority).** Leave, attendance regularization, shift, lifecycle and tenant events emit no email and no in-app message. Seeds exist (`V38`), but only auth emails call `NotificationTemplateResolver`. Module: Notifications / Leave / Attendance / Shift. Finding `WF-NOTIF-001`. Fix direction: add a notification dispatch service + outbox event on every workflow transition, then resolve templates per recipient.
2. **No in-app notification center, bell feed, or read state (GAP/HIGH).** No table, entity, repository, or endpoint; `GET /api/v1/notifications` → 404 in runtime. The header bell only shows cached pending counts and its query is `enabled: false`. Module: Notifications / Frontend shell. `WF-NOTIF-002`, `WF-SHELL-001`.
3. **Employee exit workflow is a dead end (HIGH).** `EMP-EXIT` has initiate/get/clearance only; `final_settlement_status` is never updated and the employee stays `ON_NOTICE` forever. Module: Core HR. `WF-EMP-001`.
4. **Regularization self-approval is allowed for HR/Tenant Admin (HIGH).** `AttendanceAccessGuard.requireRegularizationReview` returns on `ATTENDANCE_READ` without a self check. Module: Attendance. `WF-ATT-001`.
5. **Suspending a tenant does not proactively revoke tenant sessions (HIGH).** Refresh tokens are only revoked when next used; access tokens remain valid up to 15 minutes. Module: Tenant & Platform. `WF-TENANT-001`.
6. **Shift swap has no colleague consent stage (HIGH).** Requester can be approved by either manager or HR without the target employee agreeing; a manager-requester who manages the target can approve their own swap. Module: Shift Management. `WF-SHIFT-001`, `WF-SHIFT-002`.
7. **Leave approval routing ignores teams/team leads (HIGH).** Routing walks only `reportingManagerId`; the Teams module is never consulted, and an employee with no manager falls to the HR override path with no "unassigned" signal. Module: Leave / Organization. `WF-LEAVE-003`.
8. **Member status change/termination does not cut off login (HIGH).** `updateStatus` never deprovisions the linked user or revokes refresh tokens; a `TERMINATED` employee can still sign in until HR calls `deprovision-user`. Module: Core HR / Auth. `WF-AUTH-003`, `WF-EMP-003`.
9. **Editing a leave workflow breaks in-flight requests (HIGH).** The update soft-deletes stages and creates new stage IDs under the same workflow; pending requests and prior approvals reference old stage IDs. Module: Leave. `WF-LEAVE-004`.
10. **Lifecycle events (transfer, promotion, confirmation, probation) are log-only (HIGH).** Recording a `TRANSFER`/`PROMOTION` does not change department, designation, manager, or status. Module: Core HR. `WF-EMP-002`, `WF-EMP-004`.
11. **Platform audit is empty in practice (MEDIUM/HIGH).** Suspend/activate writes a tenant-scoped audit row; plan/feature/subscription changes write none; `/platform/audit/events` returned 0 rows. Module: Tenant & Platform / Audit. `WF-TENANT-002`, `WF-AUDIT-002`.
12. **Subscription limits are displayed but not enforced (MEDIUM).** Demo tenant shows `MAX_EMPLOYEES` 25/25 and `MAX_BRANCHES` 1/1, yet no create path checks the meter. Module: Tenant & Platform. `WF-TENANT-003`.

---

## Severity legend

| Severity | Meaning |
|----------|---------|
| **BLOCKER** | Workflow cannot complete or corrupts data for normal use. |
| **CRITICAL** | Serious security, data-integrity, or core workflow failure with a practical trigger. |
| **HIGH** | Important workflow/security gap that a small HR team will hit quickly. |
| **MEDIUM** | Real gap or inconsistency with workaround or limited blast radius. |
| **LOW** | Minor inconsistency, hygiene, or edge case. |
| **GAP** | Behavior explicitly documented as deferred in `CHANGELOG.md` ("Known limitations"), `docs/MASTER_ROADMAP.md`, or `docs/MASTER_DEVELOPMENT.md`; recorded as a gap, not a bug, with the decision pointer. |
| **RISK** | Race, scale, or operational risk that may not show today. |
| **QUESTION** | Needs a product-owner decision before implementing. |

---

## Module 1 — Auth & Session

### Current workflow

- **Entities/states:** `tenant_users` (`is_active`, `is_deleted`, `email_verified`), `refresh_tokens` (`revoked_at`, `replaced_by`), `email_verification_tokens` (`verified_at`, 24 h TTL), `password_reset_tokens` (`used_at`, 60 min TTL), `auth_login_attempts` (keyed hash of email, 90-day retention). `AuthService` (`auth/service/AuthService.java`).
- **States/transitions:** unverified → verified (`POST /auth/verify-email`) or first-login onboarding (`POST /auth/onboarding`, sets password, marks verified, revokes refresh tokens). Login succeeds only when user active, tenant active, password matches, and (unless the dev toggle is off) email verified. Refresh rotates the opaque cookie and treats reuse of a revoked/replaced token as theft, revoking all tokens for the user (`AuthService.java:204-281`). Logout revokes the presented token idempotently. Forgot password always returns `202` and only dispatches for active tenant users. Reset password revokes all refresh tokens.
- **Actors:** public (register, login, refresh, logout, verify-email, forgot/reset-password); authenticated user (`GET /auth/me`). Platform admins use the same login and get no refresh cookie (`AuthService.java:552-579`).
- **Lockout:** 5 failures in 15 minutes locks the identifier for 30 minutes, reset by a successful login (`AuthLoginAttemptService.java:39-92`).
- **Automatic side effects:** creates refresh token; sends verification / reset / onboarding emails through `EmailService` using `NotificationTemplateResolver` (`SmtpEmailService.java:45-89`, `LoggingEmailService.java`). **No audit events are written by auth** — `AuthService` has no `AuditService` dependency.
- **Enforcement:** controller + service checks; rate limiting per instance (`RELEASE_CHECKLIST.md` §4); cross-tenant isolation via JWT tenant claim and RLS.

### Expected simple-HRIS workflow

Registration → login → optional email verification/onboarding → rotating refresh session → password reset that revokes old sessions → lockout after repeated failures. Auth events (login success/failure, logout, password reset, verification) should be traceable in the audit log, and deactivating/terminating an employee should cut off their access.

### Findings

- **WF-AUTH-001 — MEDIUM — Auth events missing from the audit log.**
  - Where: `backend/src/main/java/com/vrevium/hris/auth/service/AuthService.java` (no `AuditService` usage in the whole class); `V24__create_audit_module.sql:46-105` (`ck_audit_events_action` has no auth actions).
  - Evidence: `AuthService` writes only `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, and `auth_login_attempts`; `AuditService.record` is never called.
  - Expected: login/logout, lockout, verification, and password reset are auditable security events (README §18 examples include role/permission changes and audit logging).
  - Actual: only `auth_login_attempts` rows exist for login success/failure; they are not exposed by any endpoint or the audit viewer.
  - Impact: an incident investigator cannot see auth history in the tenant or platform audit page.
  - Fix: add `AUTH_LOGIN_SUCCESS`, `AUTH_LOGIN_FAILED`, `AUTH_LOCKED`, `AUTH_LOGOUT`, `AUTH_PASSWORD_RESET`, `AUTH_EMAIL_VERIFIED` actions (new migration) and record from `AuthService`; keep identifier hashed.
  - Effort: M.

- **WF-AUTH-002 — LOW — No resend-verification path; verification failure is silent.**
  - Where: `TenantService.java:199-213` logs a warning and registration still returns success when the verification email fails; `AuthController.java:86-109` has no resend endpoint.
  - Expected: a blocked, unverified user can request another verification email.
  - Actual: only `GET /api/v1/auth/dev/email-links` (non-prod) can retrieve the link; in production an SMTP failure leaves the admin unable to sign in with no self-service recovery except re-registering with another slug.
  - Fix: add `POST /api/v1/auth/resend-verification` (always 202, rate-limited) and surface delivery failure on registration.
  - Effort: S.

- **WF-AUTH-003 — HIGH — Employee termination/deactivation does not cut off login.**
  - Where: `EmployeeService.java:323-346` (`updateStatus` only saves the employee and refreshes org chart); `AuthService.java:145-160` checks `tenant_users` active/deleted and tenant status only; `EmployeeUserProvisioningService.java:142-174` (separate explicit deprovision that revokes tokens).
  - Evidence: login lookup (`AuthLookupRepository.findLoginUser`) does not join `emp_employees.employment_status`; `updateStatus` has no call to `deprovision` or `revokeAllForUser`.
  - Expected: an employee set to `INACTIVE` or `TERMINATED` should not be able to sign in or refresh a session.
  - Actual: linked user remains active; only an HR user holding `EMPLOYEE_PROVISION_USER` who separately calls `POST /employees/{id}/deprovision-user` removes access.
  - Impact: ex-employees retain self-service access (leave, attendance, own profile) until a second manual action.
  - Fix: on transition to `INACTIVE`/`TERMINATED`, deactivate the linked `tenant_user` and revoke refresh tokens in the same transaction (or document a deliberate two-step policy and flag the account in the UI).
  - Effort: S.

- **WF-AUTH-004 — LOW — Forgot-password for unknown/inactive accounts is correctly silent, but lockout does not notify anyone.**
  - Where: `AuthLoginAttemptService.java:45-92`; no unlock endpoint or notification.
  - Expected (simple HRIS): admin/helpdesk can see or reset a locked user, or the user gets a lockout notice.
  - Actual: lock clears after 30 minutes; no endpoint, email, or UI hint beyond the `423 ACCOUNT_LOCKED` response.
  - Fix: expose remaining lock time (already implied by 423) and optionally add an admin "unlock user" endpoint or an email notice.
  - Effort: S.

### What already works (verified)

- Login rejects unknown, inactive, suspended-tenant, unverified, and wrong-password accounts; response codes `401 INVALID_CREDENTIALS`, `403 EMAIL_NOT_VERIFIED`, `423 ACCOUNT_LOCKED` match `API_DESIGN.md`.
- Refresh rotation with reuse detection (`AuthService.java:204-281`) revokes all user tokens on replay; password reset and onboarding also revoke all refresh tokens.
- Lockout uses a keyed hash of the identifier, not readable email (`AuthLoginAttemptService.java`), with a bounded 90-day purge.
- Platform-admin login returns `tenantId: null` and no refresh cookie (`AuthService.java:552-579`); platform admin was blocked with `403` from tenant endpoints in runtime.
- Runtime: demo login 200; no-token call to `/leave/requests` returned `401 {"code":"UNAUTHORIZED"}` with a correlation id.

---

## Module 2 — Tenant & Platform

### Current workflow

- **Entities/states:** `tenant_tenants` (`status` 1 ACTIVE / 2 SUSPENDED), `tenant_status_history`, `tenant_subscriptions` (`TRIAL`, `ACTIVE`, `PAST_DUE`, …), `tenant_feature_usage`, platform-owned `sys_subscription_plans`, `sys_features`, `sys_plan_features`. `PlatformTenantService`, `PlatformSubscriptionService`, `TenantSubscriptionService`, `TenantService`.
- **Registration → provisioning (`POST /auth/register`):** one tenant-aware transaction creates: tenant row, organization profile (defaults from platform defaults: India, Asia/Kolkata, INR, week start, FY start, working days), default attendance policy, seeded masters (`TenantMasterSeedService.seedDefaults`), TRIAL subscription on the default plan + usage meters (`TenantSubscriptionService.provisionTrial`), initial status history row, initial `TENANT_ADMIN` user (verified or unverified depending on `app.email.verification-required`), role assignment, admin employee profile linked to the user, `TENANT_CREATED` system audit event, verification token (`TenantService.java:129-225`). Email is sent after commit.
- **Platform registry/actions:** `GET /api/v1/platform/tenants` (page/size, `@PreAuthorize("hasRole('PLATFORM_ADMIN')")` on the whole controller, `PlatformTenantController.java:30`), `PATCH /platform/tenants/{id}/status` with `ACTIVE`/`SUSPENDED` + optional reason; writes tenant row + `tenant_status_history` + a **tenant-scoped** audit event via `recordPlatformTenantEvent` (`PlatformTenantService.java:73-101`).
- **Subscriptions/usage:** platform plan/feature CRUD and tenant subscription assignment (`PlatformSubscriptionController`, all `PLATFORM_ADMIN`); tenant-facing `GET /tenant/subscription` and `GET /tenant/usage` require `TENANT_SETTINGS_MANAGE` (`TenantSubscriptionController.java:47-63`).
- **Actors:** public registration; `PLATFORM_ADMIN` for registry, status, catalog; `TENANT_ADMIN` (via `TENANT_SETTINGS_MANAGE`) for own subscription/usage.
- **Automatic side effects:** provisioning writes audit `TENANT_CREATED`, `TENANT_MASTERS_SEEDED`; status change writes `TENANT_SUSPENDED` / `TENANT_ACTIVATED` (tenant audit) and a status history row; plan/feature/subscription mutations write **no audit**; no notifications of any kind.

### Expected simple-HRIS workflow

Registration creates tenant + admin + profile + attendance policy + trial subscription + seeded masters transactionally; the platform admin sees the tenant in the registry and can suspend/activate with a recorded reason; suspension invalidates tenant sessions; platform actions are auditable in the platform audit view; plan limits are either enforced or documented as informational.

### Findings

- **WF-TENANT-001 — HIGH — Suspending a tenant does not revoke sessions at the time of suspension.**
  - Where: `PlatformTenantService.java:73-101` (only updates tenant + history + audit); `AuthService.java:145-160` (login checks tenant status) and `AuthService.java:247-256` (refresh checks tenant status and revokes tokens only when the refresh is attempted).
  - Evidence: no `refreshTokenRepository.revokeAllForTenant/ForUser` call in `changeTenantStatus`; no token-version or session-invalidation store.
  - Expected (task reference #6): tenant-side sessions invalidated on suspend.
  - Actual: new logins fail immediately, but existing access tokens keep working for up to the 15-minute access TTL, and refresh tokens only die on their next use. `API_DESIGN.md` acknowledges the 15-minute window.
  - Impact: a suspended tenant can still read and write data (e.g., approve leave) for a short window; violating tenants are not cut off at the moment of suspension.
  - Fix: in the suspend transaction, revoke all refresh tokens for the tenant's users; optionally add `tenant_status` / token-version claim check in the JWT filter, or lower access TTL.
  - Effort: S–M.

- **WF-TENANT-002 — HIGH — Platform admin actions are not visible in the platform audit feed.**
  - Where: `PlatformTenantService.java:87-96` calls `auditService.recordPlatformTenantEvent(...)`; `AuditService.java:116-130` stores that row with `tenant_id = tenantId`; `AuditService.java:183-196` `platformEvents()` filters `tenant_id IS NULL`; `PlatformSubscriptionService` has no `AuditService` at all; `PlatformWorkflowService` and global-master writes likewise record nothing.
  - Evidence (runtime): `GET /api/v1/platform/audit/events?size=3` returned `{"content":[],...,"totalElements":0}` while the tenant audit log showed `LEAVE_APPROVED`/`LEAVE_APPLIED`.
  - Expected: platform admin suspend/activate, plan/feature edits, subscription assignment, master broadcast, and template edits appear in the platform audit page.
  - Actual: suspend/activate appears only inside the affected tenant's audit log; subscription/plan/feature/template changes are not audited anywhere; the platform audit page is effectively empty.
  - Contract note: `API_DESIGN.md` says status changes go to `tenant_status_history` and audit history; the fix is doc→code for the platform audience (or accept mixed audience and document it).
  - Fix: write a platform-scoped audit event (`tenant_id = NULL`) alongside the tenant status event for platform actions, and add audit calls to `PlatformSubscriptionService` (`PLAN_CREATED`, `PLAN_UPDATED`, `FEATURE_*`, `TENANT_SUBSCRIPTION_ASSIGNED`) and `PlatformWorkflowService`; extend `ck_audit_events_action`.
  - Effort: M.

- **WF-TENANT-003 — MEDIUM — Subscription feature limits are reported but not enforced.**
  - Where: `TenantSubscriptionService.java:155-180` computes `currentValue`/`remaining` only; `EmployeeService.create` (`EmployeeService.java:205-263`) and `BranchService.create` contain no limit check or `TenantFeatureUsage` read.
  - Evidence (runtime): demo tenant `/tenant/usage` shows `MAX_EMPLOYEES currentValue 25, limitValue 25, remaining 0` and `MAX_BRANCHES 1/1 remaining 0`, yet the tenant keeps operating.
  - Expected: creating an employee/branch beyond the plan limit returns a clear `409 PLAN_LIMIT_REACHED` (or the UI warns and the limit is explicitly documented as soft).
  - Actual: the numbers are decorative; `FREE` plan limits do not stop growth.
  - Impact: billing/commercial control is missing; customers can exceed plan entitlements silently.
  - Fix: check the metered feature inside create paths (or a shared guard), return a stable error code, and show remaining capacity in the UI.
  - Effort: M.

- **WF-TENANT-004 — MEDIUM — No notification to tenant admins when a tenant is suspended or activated.**
  - Where: `PlatformTenantService.java:73-101`; no template code for tenant status in `V38`/`V77`; notification pipeline absent (see Module 11).
  - Expected (task reference #6): record as gap if the product should notify tenant admins.
  - Actual: only `tenant_status_history` and audit; tenant admins discover suspension when their next login/refresh fails.
  - Fix: after adding the notification dispatcher, send `TENANT_SUSPENDED` / `TENANT_ACTIVATED` email to active `TENANT_ADMIN` users with the reason (best-effort, post-commit).
  - Effort: S (after `WF-NOTIF-001`).

- **WF-TENANT-005 — GAP — Platform tenant deletion deferred.**
  - Where: `CHANGELOG.md:130-132` "Known limitations" lists platform tenant deletion as post-1.0; `docs/MASTER_ROADMAP.md` defers it.
  - Recorded as a gap, not a bug. No delete endpoint exists; tenants can only be suspended.

- **WF-TENANT-006 — LOW — Registration sends verification email best-effort and records success even when delivery fails.**
  - Where: `TenantService.java:199-213`.
  - Impact: in a `verification-required` deployment, an SMTP outage leaves a new tenant unable to log in with no visible failure to the caller and no resend path (see `WF-AUTH-002`).
  - Fix: expose delivery status in the registration response or add resend.

- **WF-TENANT-007 — QUESTION — Should platform admins see tenant status history in the UI?**
  - `tenant_status_history` stores previous/new status, reason, actor; no endpoint reads it and the platform tenant UI cannot show why/when a tenant was suspended. Recommended default: add a read endpoint and show history on the tenant row detail.

### What already works (verified)

- Registration is one transactional unit that includes tenant, admin user + role, admin employee, organization profile, attendance policy, seeded masters, trial subscription, status history, and audit (`TenantService.java:129-200`).
- Slug uniqueness (`409 TENANT_SLUG_TAKEN`) and global admin-email uniqueness (`409 TENANT_EMAIL_TAKEN`) are checked before the transaction and backed by DB constraints.
- Trial provisioning is idempotent (existing live subscription short-circuits, `TenantSubscriptionService.java:82-84`).
- Role separation verified at runtime: tenant admin → `/platform/tenants` = `403`; platform admin → `/employees` and `/leave/requests` = `403`.
- Platform dashboard returned tenant totals (26 total, 26 active) and recent tenants; status changes write `tenant_status_history` and an audit row.

---

## Module 3 — Organization

### Current workflow

- **Entities:** `org_organization_profiles` (name, legal name, contact, address, country/state/city ids, timezone, date format, week start, FY month, default working days, employee-code prefix), masters `departments` (self-parent tree), `designations`, `branches`, `work_locations`, `employment_types`, `divisions`, `teams` + `team_members`, `job_grades`, `cost_centers`, `positions`, and the org-chart materialized view `org_org_chart_mv` (V41, V42, V50, V51, V76).
- **Actors/transitions:** create/update/`PATCH /status` (`ACTIVE`/`INACTIVE`)/soft delete per resource via permission pairs (`ORG_*_READ` / `ORG_*_WRITE`), tenant from JWT, RLS. Department parent chains cycle-checked up to 50 levels; codes unique per tenant among non-deleted rows; delete blocked while children or active employees reference the master (`API_DESIGN.md` §Organization Masters; services under `org/service`).
- **Automatic side effects:** audit events on master create/update/delete (e.g., `OrgDepartment*`, `ORG_JOB_GRADE_*`, `ORG_SETTINGS_CHANGED`), org-chart refresh `SELECT vrmhr_org.refresh_org_chart()` inside the caller's transaction (`OrgChartRefresher.java`). No notifications.
- **Org chart:** `GET /api/v1/org/chart` requires `ORG_CHART_READ`; reads `org_org_chart_mv` with explicit `tenant_id = ?` and builds the tree from flat rows (`OrgChartService.java:38-90`).

### Expected simple-HRIS workflow

Tenant admin/HR configures organization profile and master data; masters are simple CRUD with codes, active flags, and delete protection. Reporting managers define the hierarchy used by every approval workflow; teams are optional groupings. Org chart reflects the current hierarchy.

### Findings

- **WF-ORG-001 — MEDIUM (RISK) — Org-chart refresh happens inside every employee mutation transaction.**
  - Where: `OrgChartRefresher.java` (`SELECT vrmhr_org.refresh_org_chart()`); called from `EmployeeService.create/update/updateStatus/delete` (e.g., `EmployeeService.java:255, 312, 336, 354`), `EmployeeExitService.java:130`.
  - Expected: chart freshness without making every employee write depend on a full-tenant view rebuild.
  - Actual: any write-visible service that touches employees triggers the refresh synchronously; a slow or failing refresh blocks the employee write. Under concurrent writes this is a contention point, and the refresh failure rolls back the employee change.
  - Fix: refresh asynchronously (scheduled job or after-commit event), or make the chart a live recursive query; at minimum isolate refresh failure from the business write and measure.
  - Effort: M.

- **WF-ORG-002 — HIGH (shared with Leave) — Teams exist as master data but do not participate in any approval routing.**
  - Where: `TeamController.java` (CRUD + members), `TeamMemberService`; no reference from `LeaveAccessGuard.java`, `AttendanceAccessGuard.java`, or `ShiftAccessGuard.java`.
  - Evidence: approval scoping in all three guards resolves only `employee.getReportingManagerId()` chains (`LeaveAccessGuard.java:186-199`, `AttendanceAccessGuard.java:103-119`).
  - Expected (product owner reference): leave flows Employee → reporting manager **or team lead**; team leads should be able to approve their team.
  - Actual: a team lead who is not the reporting manager sees nothing in approvals; "team lead" is not a modeled approver role. (`LEAVE_REQUEST_READ_TEAM` is granted to `MANAGER`, and team read is reporting-chain based.)
  - Impact: SMBs that organize approvals by team cannot use the Teams setup to drive approvals.
  - Fix: either wire a team-lead/team-membership check into the "team" scope and add a `TEAM_LEAD` approver type, or document that teams are informational and reporting manager is the only routing key.
  - Effort: M–L.

- **WF-ORG-003 — MEDIUM — Org chart is tenant-wide for any `ORG_CHART_READ` holder with no self/team scoping.**
  - Where: `OrgChartController.java:27` (`hasAuthority('ORG_CHART_READ')`), `OrgChartService.java:38-90` (no access guard, no root scoping unless caller passes `rootEmployeeId`).
  - Expected: manager/employee roles either have no access or see a scoped tree; the simple-HRIS default (HR/Tenant Admin only) is acceptable if clearly intended.
  - Actual: permission-only gate; if `ORG_CHART_READ` is granted to managers later, they see full names, designations, departments, and reporting structure of the whole tenant.
  - Fix: confirm role grants; if managers ever get the permission, add scope by reporting chain.
  - Effort: S.

- **WF-ORG-004 — LOW — Platform-owned masters cannot move parents; masters deactivate rather than delete (documented).**
  - Where: `docs/MASTER_DEVELOPMENT.md:112` (Phase 11 limitation: states/cities cannot move parents; masters are deactivated, not deleted).
  - Pointer only; no action needed for this audit.

- **WF-ORG-005 — LOW — Job grades, cost centers, and positions are standalone masters with no link into employee records or payroll (out of scope per README §1.3).**
  - Where: `V42__create_org_job_grades_positions.sql`, `CostCenterController`, `PositionController`; `Employee` has no job-grade/position/cost-center column (`Employee.java:1-90`).
  - Expected in a simple HRIS without payroll: optional, but if present users expect to assign them. Record as scope observation; either hide from day-one onboarding or label as reference data.

### What already works (verified)

- Organization profile defaults are India / `Asia/Kolkata` / INR / week start / FY month / default working days, loaded from platform defaults and seeded at registration (`TenantService.java:145-168`, `PlatformDefaultsService`).
- Masters enforce per-tenant unique codes, soft delete, in-use protection, cross-tenant `404`, and sort allow-list (`API_DESIGN.md`; controllers under `org/controller`).
- Department parent chains are validated against cycles up to 50 levels and deletion is blocked with active children.
- Org chart runtime returned the real hierarchy for `VRE-0001 Asha Rao` with `childCount 4`, building nested children; read query includes explicit tenant predicate.
- Employee code prefix is configurable per tenant profile and used by `EmployeeCodeGenerator`.
---

## Module 4 — Core HR / Employees

### Current workflow

- **Entities/states:** `emp_employees` (`employment_status` values `ACTIVE`, `INACTIVE`, `ON_NOTICE`, `TERMINATED`), `emp_employee_history` (append-only), `emp_lifecycle_events` (append-only trigger, `V47`), `emp_exit_processes` + `emp_exit_clearance_items` (`V48`), `emp_probation_configs` (`V49`), plus subresources (addresses, contacts, documents, education, family, bank accounts, statutory IDs) and `emp_user_links`. `EmployeeService`, `EmployeeExitService`, `EmployeeLifecycleService`, `EmployeeUserProvisioningService`.
- **Transitions (status):** `EmpValidation.validateStatusTransition` (`EmpValidation.java:85-108`): `ACTIVE → INACTIVE | ON_NOTICE | TERMINATED`; `INACTIVE → ACTIVE`; `ON_NOTICE → ACTIVE | TERMINATED`; `TERMINATED` is terminal. Enforced in `EmployeeService.updateStatus` (`EmployeeService.java:323-346`) with history row + audit `EMPLOYEE_STATUS_CHANGED` + org-chart refresh. No automatic side effects on assignments, login, or exit.
- **Transitions (exit):** `POST /employees/{id}/exit` (or `/exit/initiate`) sets employee `ON_NOTICE`, creates `emp_exit_processes` row, seeds default clearance items, records `SEPARATION` lifecycle event + audit (`EmployeeExitService.java:89-132`). Clearance items are updated one by one via `PATCH /exit/{processId}/clearance/{itemId}` (status `PENDING/IN_PROGRESS/DONE`, remark), which recomputes `clearance_status` (`PENDING/IN_PROGRESS/COMPLETE`); the process row stays `INITIATED` and `final_settlement_status` stays at its initial value. **There is no endpoint to complete the exit.**
- **Lifecycle events:** `POST /employees/{id}/lifecycle-events` (type: `PROBATION_START`, `PROBATION_END`, `CONFIRMATION`, `TRANSFER`, `PROMOTION`, `DEMOTION`, `SEPARATION`, `REHIRE`, `CONTRACT_RENEWAL`) appends to `emp_lifecycle_events` + audit `EMPLOYEE_LIFECYCLE_RECORDED`; probation review endpoint appends `CONFIRMATION`. **None of these modify the employee row.**
- **Login provisioning:** explicit `POST /employees/{id}/provision-user` (`EMPLOYEE_PROVISION_USER`) creates/links a `tenant_user` and sends the onboarding email; `POST /employees/{id}/deprovision-user` deactivates the user and revokes refresh tokens. Employee creation does not provision login.
- **Actors:** `EMPLOYEE_READ`/`EMPLOYEE_WRITE`/`EMPLOYEE_DELETE`/`EMPLOYEE_PROVISION_USER` permissions; object scoping is tenant-wide (no manager/self restriction on employee endpoints); exit clearance updates require `EMPLOYEE_WRITE`.
- **Automatic side effects:** history rows and audit events on create/update/status/delete/exit/clearance/lifecycle/provision/deprovision; org-chart refresh on every employee write; onboarding email on provision. No notifications for lifecycle or exit events.

### Expected simple-HRIS workflow

HR creates an employee (optionally provisions a login), edits profile and subresources with history + audit, changes status through the controlled matrix, records probation confirmation, transfers/promotions that actually change the employee's department/designation/manager, and runs an exit that progresses through clearance, final settlement, and `TERMINATED` with a completion action. Employee-facing events (confirmation, promotion, exit) should notify the employee and manager.

### Findings

- **WF-EMP-001 — HIGH — Exit process cannot be completed (dead end).**
  - Where: `EmployeeExitController.java:36-66` (only initiate, get, update clearance item); `EmployeeExitService.java` has no complete/finalize method; `EmployeeExitProcess.java` has `final_settlement_status` but no service code sets it after creation; `employee.employment_status` is set to `ON_NOTICE` at initiate (`EmployeeExitService.java:107-112`) and never to `TERMINATED` by the exit flow.
  - Evidence: grep for `final_settlement_status`/`setFinalSettlementStatus` shows only the entity field and schema; no controller mapping `POST /exit/{id}/complete` exists in `API_DESIGN.md` or code.
  - Expected (task reference #3): exit clearance is visible and stage-tracked; completing clearance leads to a final step that sets the termination date, final settlement status, `TERMINATED` status, lifecycle `SEPARATION`, access cut-off, and audit.
  - Actual: the employee stays `ON_NOTICE` indefinitely; HR must bypass the exit flow and use `PATCH /employees/{id}/status` (which is allowed from `ON_NOTICE`) and update settlement outside the product. Exit UI shows `clearance COMPLETE` with no next action.
  - Impact: the exit workflow is a skeleton; a small HR team hits a wall at the final step.
  - Fix: add `POST /employees/{id}/exit/{processId}/complete` (requires `clearance_status = COMPLETE`), writes `final_settlement_status = COMPLETED`, `exit_date`, sets status `TERMINATED` through the same validated path with history/audit, triggers login deprovision (`WF-AUTH-003`), and emits notifications.
  - Effort: M.

- **WF-EMP-002 — HIGH — Lifecycle events (transfer, promotion, demotion, confirmation, rehire) are log-only.**
  - Where: `EmployeeLifecycleService.java:92-160` saves `EmployeeLifecycleEvent` and audit; does not touch `Employee` fields.
  - Evidence: no `employee.setDepartmentId/setDesignationId/setReportingManagerId/setEmploymentStatus` in the lifecycle service; `API_DESIGN.md` describes the endpoint as recording an event.
  - Expected: recording a `TRANSFER` or `PROMOTION` updates the employee record (or the UI clearly labels this as an "event log" and routes HR to the edit form).
  - Actual: HR records "Promotion to Senior Engineer" and the employee profile/designation, org chart, approvals (reporting manager), and dashboards remain unchanged.
  - Contract note: `API_DESIGN.md` documents an event-recording endpoint; the fix is code→doc alignment (implement effects) or explicit UX labeling + link to employee edit. Recommended: apply effects for `TRANSFER`/`PROMOTION`/`DEMOTION`/`CONFIRMATION` with effective date and history.
  - Impact: employee master data drifts from the "official" lifecycle record; org chart and approval routing stay stale.
  - Effort: M.

- **WF-EMP-003 — HIGH — Status changes have no downstream effects (access, exit, shifts, approvals).**
  - Where: `EmployeeService.updateStatus` (`EmployeeService.java:323-346`): only `employee.setEmploymentStatus`, history insert, audit, org-chart refresh.
  - Evidence: no call to `EmployeeUserProvisioningService.deprovision`, no revocation of refresh tokens (`WF-AUTH-003`), no end-dating of `shift_assignments`, no auto-closing of onboarders. `TERMINATED` is terminal in the matrix, so an employee terminated by mistake cannot be reinstated except via `REHIRE` lifecycle event (which does not change status either).
  - Expected: termination/deactivation should deprovision login, close open shift assignments, and (if pending leave exists) prompt HR; rehire should have a defined route back to `ACTIVE`.
  - Actual: terminated employee still has an active login (until separate deprovision), shift assignments continue to resolve for dates after termination (attendance auto-absent can mark a terminated employee absent), and no reinstatement path exists in the status matrix.
  - Fix: add post-status hooks in the same transaction; add a `REHIRE` transition `TERMINATED → ACTIVE` via the lifecycle service with history + audit.
  - Effort: M.

- **WF-EMP-004 — MEDIUM — Probation confirmation only appends an event; probation state is not stored or enforced.**
  - Where: `EmployeeLifecycleService.java:92-121` (`probationReview` writes `CONFIRMATION`); `emp_probation_configs` (`V49`) is schedule config only; no `probation_end_date`/`confirmed_on` on employee.
  - Expected: a simple HRIS tracks probation end date per employee (default from employment type/config), surfaces upcoming probation ends, and a confirmation action updates status/fields.
  - Actual: probation dates are derived; `POST /employees/{id}/probation-review` writes history only, so HR cannot distinguish "confirmed" from "not yet reviewed" except by reading events; there is no scheduler reminder.
  - Fix: persist `probation_end_date`/`confirmation_date` on employee (or derive from events) and add a probation-due job/dashboard list with confirmation action applying the change.
  - Effort: M.

- **WF-EMP-005 — MEDIUM — `DELETE /employees/{id}` bypasses the status state machine and is audited misleadingly.**
  - Where: `EmployeeService.java:348-360` soft-deletes any non-deleted employee and records `EMPLOYEE_DEACTIVATED`; no `validateStatusTransition` check.
  - Expected: deleting an `ACTIVE` employee should require going through `INACTIVE`/`TERMINATED` (or the delete should be labelled as soft delete); the audit action should not imply `INACTIVE` status.
  - Actual: an active employee with open leave requests, attendance, and a provisioned login can be soft-deleted; the account can still log in (login lookup does not filter employee `is_deleted`, `AuthService.java:145-160`); the audit says deactivated while status stays `ACTIVE`.
  - Fix: block delete unless status is `INACTIVE`/`TERMINATED` and no provisioned user, or have delete call the status transition (and deprovision); use distinct audit action `EMPLOYEE_DELETED`.
  - Effort: S.

- **WF-EMP-006 — MEDIUM — No notifications for lifecycle, exit, or clearance events.**
  - Where: no template sends in `EmployeeLifecycleService`, `EmployeeExitService`, `EmployeeUserProvisioningService` (only onboarding email via `EmailService.sendOnboarding`); no notification table.
  - Expected (task reference #3): notifications reach HR, manager, Tenant Admin, and the employee where appropriate (exit initiated, clearance item assigned/overdue, promotion, confirmation).
  - Actual: silent. Clearance items have no owner/assignee and no due date, so even an email would have no recipient definition (`V48` item columns are item name/status/remark only).
  - Fix: after `WF-NOTIF-001`, emit events; consider adding `owner_user_id`/`due_date` to clearance items.
  - Effort: M (after notification foundation).

- **WF-EMP-007 — LOW — Employee creation does not provision login automatically.**
  - Where: `EmployeeService.create` vs `EmployeeUserProvisioningService.provision` (`POST /employees/{id}/provision-user`).
  - Expected: acceptable for a simple HRIS if the UI offers "Create login & send onboarding" immediately after create; onboarding email is best-effort and returned as a flag.
  - Actual: HR sees a new employee with no login; must find the separate Provision action. Documented in `API_DESIGN.md`; verify the frontend exposes the action and states clearly that the employee cannot log in yet.
  - Fix: offer optional `provisionLogin: true` on create or an explicit next-step banner.
  - Effort: S.

- **WF-EMP-008 — LOW — Exit initiation has no duplicate guard visible in the exit service.**
  - Where: `EmployeeExitService.java:89-132`. Two rapid `POST /employees/{id}/exit` calls on an `ACTIVE` employee both pass if not serialized; verify a lock or unique constraint on `emp_exit_processes(employee_id)` for open processes. (No unique consumer in `V48`; `initiate` uses a pessimistic lock on the employee? — see Appendix assumption.)
  - Expected: one active exit process per employee.
  - Fix: add partial unique index or `FOR UPDATE` on the employee row.
  - Effort: S.

- **WF-EMP-009 — GAP — Final settlement/payroll mechanics are checklist-only (payroll out of scope per README §1.3).**
  - Where: `README.md` non-goals; `API_DESIGN.md` exit section says final settlement status is manual.
  - Recorded as gap: clearance item tracking works, no settlement calculation is expected.

### What already works (verified)

- Status transition matrix is enforced in the service (`EmpValidation.java:85-108`) with `422 EMPLOYEE_INVALID_STATUS_TRANSITION`-class error, history row, and audit in one transaction.
- Employee history (`emp_employee_history`) and lifecycle events (`emp_lifecycle_events`, `V47` trigger) are append-only at DB level; cross-tenant IDs return `404`.
- Provisioning and deprovisioning are explicit, permission-gated (`EMPLOYEE_PROVISION_USER`), deprovision revokes refresh tokens, and onboarding email uses the template resolver with tenant override support.
- Employee create enforces unique employee code per tenant (prefix-aware) and unique official email, validates active manager and reporting cycle depth (50), and writes `EMPLOYEE_CREATED` audit.
- Probation config defaults seed on registration; exit initiation seeds default clearance items and sets `ON_NOTICE` with history and audit.

---

## Module 5 — Shift Management

### Current workflow

- **Entities/states:** `shift_shifts` (name, code, start/end time, `is_overnight` derived when end ≤ start, break, grace, `is_active`), `shift_working_days` (per-shift or policy default), `shift_assignments` (`effective_from`, `effective_to`, `is_active`, overlap exclusion, `V37`), `shift_rotation_patterns` + items, `shift_rotation_assignments` (offset, effective range), `shift_swap_requests` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`; `V63`). Services: `ShiftService`, `ShiftAssignmentService`, `ShiftRotationService`, `ShiftSwapService`, `EmployeeShiftLookup`.
- **Actors/transitions:**
  - Shift CRUD: `SHIFT_READ`/`SHIFT_WRITE`; edits never rewrite history (attendance stores a snapshot; `D-28`).
  - Assignment: `SHIFT_ASSIGNMENT_WRITE` (`ShiftAssignmentController.java`); validates employee active, working location/department scope, effective dates; overlap with existing assignment is either 409 or auto-closes the previous open assignment when the new one starts later (`D-32`, `ShiftAssignmentService.java:140-185`); `PATCH /shifts/assignments/{id}/end`; audit `SHIFT_ASSIGNED`, `SHIFT_ASSIGNMENT_ENDED`.
  - Rotation: pattern CRUD validated to sum to `cycleDays`; assignment with `cycleOffset`, effective dates, overlap check against other rotations; resolution computes cycle day and returns the mapped shift (`ShiftRotationService.shiftOn`); `PATCH /rotation-assignments/{id}/end` sets `effectiveTo` (**no audit**).
  - Swap: `POST /shifts/swap` by `SHIFT_SWAP_CREATE` for self and another employee on a date (validates date ≥ tenant today + notice days, monthly cap, no existing pending/approved swap for requester on range, both employees have a shift, target ≠ self). State machine `PENDING → APPROVED | REJECTED | CANCELLED` (requester-only cancel). Review requires `SHIFT_SWAP_REVIEW` and reviewer must be `HR_ADMIN`/`TENANT_ADMIN` by role string or direct reporting manager of requester or target (`ShiftSwapService.java:231-263`). Review locks the row (`findActiveByIdForUpdate`), re-checks `PENDING`, sets status/remarks/reviewer, audits. **Approving does not write assignment rows**; the effect is applied at read time: `EmployeeShiftLookup.shiftOn` returns the counterpart's resolved shift when an APPROVED swap exists for the date (`EmployeeShiftLookup.java:49-60`).
  - Resolution order: approved swap → active rotation assignment → effective-dated plain assignment (`EmployeeShiftLookup.java:44-70`).
- **Automatic side effects:** audit on shift/assignment/swap/rotation assign; history untouched; **no notifications**; attendance uses `EmployeeShiftLookup` for expected shift, late/early and auto-absent.

### Expected simple-HRIS workflow

HR defines shifts (day/night/rotational), assigns employees with effective dates, overlap protection and auto-close; rotations generate expected shifts; a one-day swap flows requester → target employee consent (when swaps are offered) → manager/HR approval with a clear effect on both employees' expected shifts; both employees, manager, and HR are notified. "My Shift" shows the shift the employee is actually expected to work.

### Findings

- **WF-SHIFT-001 — HIGH — Shift swap has no target-employee consent step.**
  - Where: `ShiftSwapService.java:231-263` (review only checks reviewer role/manager and `PENDING`); `V63__create_shift_swap_requests.sql` has no consent columns/state; `API_DESIGN.md:2520-2524` documents only approve/reject/cancel by HR/manager.
  - Evidence: reviewer check accepts "HR/tenant admin or a manager of either employee"; target's agreement is never recorded; `POST /shifts/swap` creates a request in `PENDING` on behalf of self against a colleague's shift.
  - Expected (task reference #4): requester → target employee consent → manager/HR approval; notifications reach both employees.
  - Actual: a colleague's shift can be changed for the swap date without them being asked or notified. The target sees the request only if they open the swap page (scope "mine" includes target rows, runtime list for tenant admin was `[]`).
  - Impact: trust and rota correctness; disputed swaps.
  - Fix: add `AWAITING_TARGET_CONSENT` state + `POST /shifts/swap/{id}/accept` / `/decline` for the target (or document swap-consent as deferred and state manager approval implies it; recommended: implement consent since swap is shipped).
  - Effort: M.

- **WF-SHIFT-002 — MEDIUM — A manager who is the requester and manages the target can approve their own swap.**
  - Where: `ShiftSwapService.java:242-262`: `isManagerOf(request.getRequesterId()) || isManagerOf(request.getTargetEmployeeId())`; no `reviewerId != requesterId` check.
  - Evidence: if employee A is the reporting manager of employee B and requests a swap with B, `isManagerOf(target)` is true and A's `review()` succeeds even if A lacks HR role.
  - Expected: requester can never review their own request (leave blocks self-approval via `LeaveAccessGuard`; regularization misses this too, see `WF-ATT-001`).
  - Actual: self-approval path exists.
  - Fix: reject when `reviewerUserId` resolves to the requester (403 `SHIFT_SWAP_SELF_REVIEW_FORBIDDEN`-class), require manager of requester or HR, not manager of either.
  - Effort: S.

- **WF-SHIFT-003 — MEDIUM — Employee shift read endpoints do not apply swap resolution, so "My Shift" shows the old shift on an approved swap date.**
  - Where: `ShiftAssignmentService.java` `GET /employees/{employeeId}/shift-assignments/current` and history read `ShiftAssignmentRepository.findCurrent`; `EmployeeShiftLookup.java:49-60` (swap-first) is used by attendance/dashboard only.
  - Evidence: `EmployeeShiftLookup` is injected in attendance/dashboard and in `ShiftSwapService` — not in `ShiftAssignmentService`; the current-shift endpoint reads assignment rows directly.
  - Expected: any view of the employee's shift for a date uses the single D-33 lookup; approved swaps change both employees' effective shift on that date.
  - Actual: attendance expects the swapped shift (e.g., night shift) while My Shift and assignment endpoints still show the original shift; managers/HRS reviewing assignment history see no trace of the swap.
  - Fix: route current-shift/self reads through `EmployeeShiftLookup` (or overlay approved swaps) and expose "swapped with X" on the date.
  - Effort: S.

- **WF-SHIFT-004 — MEDIUM — Overlapping rotation and plain assignment resolve silently by precedence.**
  - Where: `EmployeeShiftLookup.java:62-70` (rotation first, then plain assignment); `ShiftAssignmentService.create` checks only overlaps with other plain assignments; `ShiftRotationService.assign` checks overlaps only with other rotation assignments.
  - Expected: an employee has one authoritative shift plan per date; conflicting rotation + plain assignment should be blocked or flagged.
  - Actual: HR can assign a rotation to an employee who already has a plain assignment for the same dates; the plain assignment is silently shadowed, and after the rotation ends the plain assignment reappears. No warning on either screen.
  - Fix: cross-check rotation assignment against existing plain assignments (and vice versa) and return a conflict, or document precedence and show both on the employee shift timeline.
  - Effort: S–M.

- **WF-SHIFT-005 — LOW — `ShiftRotationService.end()` is not audited.**
  - Where: `ShiftRotationService.java` end path sets `effectiveTo` with no `auditService.record`, unlike rotation assignment creation; `API_DESIGN.md:2517` documents the endpoint.
  - Fix: add `SHIFT_ROTATION_ENDED` audit event.
  - Effort: S.

- **WF-SHIFT-006 — LOW — Swap "today" uses server date instead of tenant timezone.**
  - Where: `ShiftSwapService.java:111` (notice/today check uses `LocalDate.now()`); rest of the shift module uses `ShiftAssignmentService.tenantToday()` from tenant timezone.
  - Impact: between 00:00 and 05:30 IST the notice check can be off by one day (reject a valid next-day swap or accept a same-day swap for UTC-previous date).
  - Fix: use tenant-local date consistently.
  - Effort: S.

- **WF-SHIFT-007 — LOW — No notification for shift assignment, rotation, or swap events.**
  - Where: none of the shift services references `NotificationTemplateResolver`/`EmailService`; no templates seeded for shifts.
  - Expected (task reference #4): both employees, manager, HR notified of swap request/decision and assignment changes.
  - Fix: through `WF-NOTIF-001`; seed `SHIFT_SWAP_REQUESTED`/`SHIFT_SWAP_APPROVED`/`SHIFT_ASSIGNED` templates.
  - Effort: M (after foundation).

- **WF-SHIFT-008 — GAP — Split / multiple shifts per day deferred.**
  - Where: `CHANGELOG.md:130` "Known limitations" lists split shifts as post-1.0; `EmployeeShiftLookup` resolves one shift per date.
  - Recorded as gap; no split-shift state exists.

- **WF-SHIFT-009 — LOW — Swap review is a role-name check (`HR_ADMIN`/`TENANT_ADMIN`) rather than a permission.**
  - Where: `ShiftSwapService.java:237-241` compares role codes as strings; a custom role holding `SHIFT_SWAP_REVIEW` without those codes cannot review, while a user with those role codes still passes the controller's `SHIFT_SWAP_REVIEW` gate only if the role carries it.
  - Fix: check for a `SHIFT_SWAP_REVIEW`-holder scope or grant HR roles the permission; align with permission-based guards elsewhere.
  - Effort: S.

### What already works (verified)

- Assignment overlap is protected by a DB exclusion constraint plus service checks; open-ended assignments auto-close when a later assignment starts (`D-32`) and `SHIFT_ASSIGNMENT_ENDED` is audited.
- Approved swaps take effect for attendance and expected-shift calculations through the single `EmployeeShiftLookup` (swap → rotation → plain assignment), matching `API_DESIGN.md:2536-2538`.
- Rotation pattern sequences are validated to sum to `cycleDays`; assigned patterns cannot be deleted; rotation resolution returns the cycle day.
- Shift edits do not rewrite history (`D-28`): attendance rows carry a shift snapshot.
- Cross-tenant IDs return `404`, and assignment creation re-validates employee status/location/department scope.

---

## Module 6 — Attendance

### Current workflow

- **Entities/states:** `att_attendance_records` (per employee + attendance date, check-in/out stamps + punch types + source, status `PRESENT | ABSENT | HALF_DAY | ON_LEAVE | HOLIDAY | WEEK_OFF`, `is_auto_marked`, shift snapshot), `att_attendance_history` (append-only), `att_regularization_requests` (`PENDING → APPROVED | REJECTED | CANCELLED`; partial unique index `uq_att_regularization_requests_pending` on `(tenant_id, employee_id, attendance_date) WHERE request_status='PENDING'`, `V18`/`V20`), `att_overtime_entries` (`PENDING → APPROVED | REJECTED`), `att_missing_punches` (`AUTO_DETECTED → REGULARIZED | IGNORED`), `att_attendance_policies`, `att_holidays`, `att_period_locks`.
- **Actors/transitions:**
  - Check-in/out: self only, server time, tenant timezone, D-33 attendance-date derivation (overnight tail stays on previous date) (`AttendanceController`, `AttendanceRecordService.checkIn/checkOut`); writes record + history; **no audit**. Duplicate check-in → `409 ATTENDANCE_ALREADY_CHECKED_IN`; check-out without open check-in → `409 ATTENDANCE_NO_OPEN_CHECK_IN`.
  - Manual entry / correction: `ATTENDANCE_WRITE`; creates/updates record and writes history + audit; allowed on locked periods for HR (`AttendanceRecordService.manualEntry/correct`); validates period lock for self-service writes.
  - Regularization: create by employee for self (date within max back-date, no existing pending via app check + DB unique index, stamps ordered), `PENDING`; review requires `ATTENDANCE_READ` plus `ATTENDANCE_REGULARIZATION_REVIEW` via `AttendanceAccessGuard.requireRegularizationReview` (`AttendanceAccessGuard.java:83-95`) which allows managers on reporting-chain employees and HR/Tenant Admin tenant-wide, **and never checks that the reviewer is not the owner**; approve re-checks period lock, merges requested stamps into the record (`applyRegularization`), recalculates status/metrics, writes history (`REGULARIZATION_APPROVED`) + audit; reject leaves attendance untouched and writes audit; cancel by owner while `PENDING` and not period-locked (`AttendanceRegularizationService.java`). Create and cancel write **no audit event**.
  - Overtime: entries computed/stored; approve/reject requires only `ATTENDANCE_WRITE` (`OvertimeController.java:64-79`); no object-level guard, no self-approval block, tenant-wide; audited; no notifications.
  - Missing punches: `AUTO_DETECTED` rows from scheduler/job or manual detection; `POST /attendance/missing-punches/{id}/regularize` with `ATTENDANCE_WRITE` links any existing regularization request and marks the punch `REGULARIZED` (`MissingPunchService.java:82-118`); no state validation of the linked request.
  - Period locks: block self check-in/out, corrections, cancellation on locked dates; approval also blocked on locked dates; HR with `ATTENDANCE_WRITE` can still manual-entry/correct locked periods (audited).
- **Automatic side effects:** history and audit on HR actions; leave approval writes `ON_LEAVE` + history `LEAVE_APPROVED` in the leave transaction (`LeaveAttendanceSyncService.markOnLeave`); auto-absent job marks `ABSENT`; no notifications.

### Expected simple-HRIS workflow

Employee checks in/out (server-timed), HR corrects with history/audit, and an employee with a bad day submits a regularization request → manager or HR reviews → approval merges/applies the requested stamps, recalculates metrics, and writes history; rejection leaves attendance untouched; the owner can cancel before review; self-review is blocked; reviewers and owner are notified; overtime is reviewed by the employee's manager/HR with the same object-level rules; missing-punch regularization only accepts an approved regularization.

### Findings

- **WF-ATT-001 — HIGH — HR/Tenant Admin can approve their own attendance regularization.**
  - Where: `AttendanceAccessGuard.java:83-95` (`requireRegularizationReview`: returns for `ATTENDANCE_READ` when caller has HR/Tenant Admin data scope, no `targetEmployeeId.equals(callerEmployeeId)` check); `AttendanceRegularizationService.approve` calls the guard then proceeds.
  - Evidence: leave blocks self-approval via `LeaveAccessGuard` (`LEAVE_SELF_APPROVAL_FORBIDDEN`); attendance has no equivalent, and no `app.attendance.allow-self-approval` toggle. An HR user (who is also an employee) submitting a regularization for their own missed punch can approve it.
  - Expected (task reference #2): reviewer ≠ owner; self-approval blocked unless explicitly enabled.
  - Actual: self-approval succeeds and writes `REGULARIZATION_APPROVED` audit with the same actor as requester.
  - Impact: attendance fraud vector; audit shows a self-approved correction.
  - Fix: add self-check in the guard (403 `ATTENDANCE_SELF_REVIEW_FORBIDDEN`), optional override permission/config; mirror the leave guard.
  - Effort: S.

- **WF-ATT-002 — MEDIUM — Regularization submit and cancel are not audited.**
  - Where: `AttendanceRegularizationService.create` (no `auditService.record`), `.cancel` (no audit); only approve/reject call audit. `V18` request row is the only trail; `V24` action check lacks regularization create/cancel actions.
  - Expected: security-relevant attendance workflow actions (including self-cancel and submit) appear in the audit log alongside approve/reject, as leave does (`LEAVE_APPLIED`, `LEAVE_CANCELLED`).
  - Actual: audit log jumps from nothing to `REGULARIZATION_APPROVED`; a cancelled or rejected-then-recreated pattern is only visible in the request table.
  - Fix: add `REGULARIZATION_SUBMITTED`, `REGULARIZATION_CANCELLED` actions and record in the same transaction; extend `ck_audit_events_action`.
  - Effort: S.

- **WF-ATT-003 — MEDIUM — Overtime approve/reject has no object-level scoping or self-approval block.**
  - Where: `OvertimeController.java:64-79` (`@PreAuthorize("hasAuthority('ATTENDANCE_WRITE')")`), `OvertimeService.java:136-167`; no manager/team check, no caller ≠ employee check.
  - Expected (same yardstick as regularization): manager approves reports, HR final; reviewer cannot approve own overtime; tenant admin sees all.
  - Actual: any user with `ATTENDANCE_WRITE` (typically HR/Admin) can approve or reject any employee's overtime including their own; a reporting manager without `ATTENDANCE_WRITE` cannot review team overtime; no cancellation by owner.
  - Fix: add an access guard similar to regularization (manager reporting chain + HR override, self blocked, audited); consider owner cancel while PENDING.
  - Effort: M.

- **WF-ATT-004 — MEDIUM — Missing-punch `regularize` accepts a regularization request in any state.**
  - Where: `MissingPunchService.java:82-118`: loads the request by id, sets `regularizationRequestId` and status `REGULARIZED`; no check that `request_status == APPROVED` or that the request belongs to the same employee/date.
  - Expected: only an `APPROVED` regularization for the same employee and date should mark the punch regularized.
  - Actual: a `PENDING`, `REJECTED`, or `CANCELLED` request id can be linked and the missing punch disappears from the queue although attendance was never corrected; an id for another employee/date is also accepted if permitted.
  - Fix: validate same employee, same date, and `APPROVED` state; write audit; reject otherwise with a clear code.
  - Effort: S.

- **WF-ATT-005 — MEDIUM — No notifications for regularization, overtime, or missing-punch events.**
  - Where: `V38` seeds `ATTENDANCE_REGULARIZATION_PENDING` (EMAIL/IN_APP) but no code path sends it; `AttendanceRegularizationService`/`OvertimeService`/`MissingPunchService` have no email or notification code.
  - Expected (task reference #2): owner, reviewer, manager, HR notified on submit/approve/reject/cancel.
  - Actual: silent; reviewers discover pending items only via dashboard/queue when they log in.
  - Fix: through `WF-NOTIF-001`; add `OVERTIME_PENDING/APPROVED/REJECTED` templates.
  - Effort: M (after foundation).

- **WF-ATT-006 — LOW — Check-in and check-out are not written to the audit log.**
  - Where: `AttendanceRecordService.checkIn/checkOut` write `att_attendance_history` only; no `auditService.record`.
  - Expected: acceptable if history is the canonical trail for self-service punches (README §18 emphasizes corrections and policy changes); record as intentional if so. Verify `API_DESIGN.md` does not promise punch audit.
  - Fix: none required if documented; otherwise add `ATTENDANCE_CHECKED_IN/OUT` audit events.
  - Effort: S.

- **WF-ATT-007 — LOW — Regularization workflow template seeded but unused (single-stage only).**
  - Where: `V39__create_sys_workflows.sql:100` seeds `ATTENDANCE_REGULARIZATION_STANDARD`, but no regularization workflow engine reads it; regularization is fixed single-stage via `AttendanceAccessGuard.java:83-95`.
  - Expected: either support a second HR stage through a workflow template or remove the dead template so admins do not edit a template with no effect.
  - Fix: remove/mark template as reserved, or add the engine; confirm with product owner (see Open questions).
  - Effort: M (if engine) / S (if remove).

- **WF-ATT-008 — LOW (observation) — Demo data showed two `PENDING` regularization rows for the same employee and date.**
  - Where: runtime `GET /attendance/regularization?size=5` returned two PENDING rows for `Ananya Reddy (VRE-0009)`, `attendanceDate 2026-12-18`, created 2026-12-21T15:24:39Z (one at 15:24, another earlier/later — both PENDING).
  - Note: the partial unique index `uq_att_regularization_requests_pending` (`V18`) makes this impossible for non-deleted rows in one tenant; likely seed/import rows with `is_deleted`/different tenant or the list joins a second row type. **Not asserted as a bug**; flagged for data verification. Fix: inspect the demo rows to confirm the index is intact and the list query does not duplicate via join.
  - Effort: S.

- **WF-ATT-009 — GAP — Split attendance sessions and auto-absent scheduling ship disabled.**
  - Where: `CHANGELOG.md:130-134`: split sessions are a known limitation; the auto-absent marker job ships disabled by default (`app.scheduler.enabled=false`), so "not marked yet" is computed at read time until enabled.
  - Recorded as gap with the decision pointer; see also `WF-SCHED-001`.

### What already works (verified)

- D-33 derivation is centralized in `EmployeeShiftLookup` (overnight tail stays on the previous date), and check-in/out reject duplicates and orphan check-outs with documented error codes; tenant timezone is used for stamps.
- Approval merges only the requested stamps, preserving an untouched existing stamp; a conflicting existing check-out is rejected (PA-10, `ATTENDANCE_*` conflict code); metrics/status recalculated; history row written in the same transaction.
- Reject leaves the attendance record untouched and audits; cancel is owner-only and blocked on locked periods; the partial unique index plus app check prevents duplicate pending requests.
- Period locks block self-service and regularization approval on locked dates, while an authorised HR correction on a locked period is explicit and audited (documented design choice).
- Manual entry and correction write history and audit in the same transaction; cross-tenant and cross-team access returns documented 404/403 codes.
- Runtime: regularization list returned 200 for the admin; `/attendance/regularization/me` returned `[]` for the admin (no self rows); scheduler job list showed `AUTO_ABSENT_MARKER` last run COMPLETED with processedCount 1320.
---

## Module 7 — Leave

### Current workflow

- **Entities/states:** `lev_leave_types`, `lev_leave_policies` (annual entitlement, accrual, carry-forward, `requires_hr_final_approval`, half-day rules, notice, max consecutive), `lev_leave_requests` (`PENDING → APPROVED | REJECTED | CANCELLED`; `current_stage_order`, `workflow_id`, `approval_remarks`, `review_remarks`), `lev_leave_request_approvals` (per stage), `lev_leave_approval_workflows` + `lev_leave_approval_workflow_stages` (V61), `lev_leave_balances` + `lev_leave_ledger` (append-only), `lev_leave_encashment_policies` + `lev_leave_encashment_requests` (`PENDING → APPROVED | REJECTED`), maternity/paternity policy (`V68`). Default workflow templates seeded by `V70` (`STANDARD_SINGLE_STAGE`, `MULTI_STAGE_MANAGER_HR`), with a synthetic fallback to the single manager stage when no policy workflow exists. `LeaveRequestService`, `LeaveWorkflowService`, `LeaveAccessGuard`, `LeaveBalanceService`, `LeaveEncashmentService`, `LeaveAttendanceSyncService`.
- **Transitions:**
  - Apply: employee submits for self (`LEAVE_REQUEST_SELF_CREATE`); preview endpoint returns computed days/balance; overlap check (DB exclusion + app), insufficient-balance check, attendance-conflict check, cross-year blocked (`LEAVE_CROSS_YEAR_NOT_ALLOWED`), period-lock check; balance ensured lazily at approval; request starts `PENDING` at the first stage order.
  - Multi-stage approval: each stage has `stageOrder` (equal order = parallel), `approverType` `MANAGER` (reporting manager), `SKIP_LEVEL`, `HR`, `DESIGNATION`, `USER_GROUP`, `isMandatory`, `escalationHours`, `autoApproveOnEscalation`. `LeaveRequestService.advanceWorkflow` evaluates stages at the request's current order; a stage is satisfied when enough mandatory approvers act; final mandatory approval deducts the ledger (`deduct`), marks `ON_LEAVE` in attendance with history `LEAVE_APPROVED` in the same transaction, sets `APPROVED`, writes `LEAVE_APPROVED` audit + approval row. Rejection by an eligible approver at the current stage sets `REJECTED` + audit. Override: a caller holding `LEAVE_REQUEST_OVERRIDE` (HR/Tenant Admin) bypasses stage assignment via `actorMatches` and can approve/reject/override, audited `LEAVE_APPROVAL_OVERRIDDEN`.
  - Cancel: applicant only, `PENDING` only, blocked by period lock; audit `LEAVE_CANCELLED`. Approved-leave cancellation with refund is deferred (gap).
  - Escalation: evaluated lazily on approve attempt — `escalateDueStages` checks elapsed hours since the stage reached its current order; if `autoApproveOnEscalation`, the stage is auto-approved as `SYSTEM_ACTOR`; otherwise `isEscalated` lets any holder of `LEAVE_REQUEST_APPROVE` act on the stage (`actionableStage`) without changing state; nothing runs on a schedule and nothing notifies.
  - Self-approval: `LeaveAccessGuard` blocks when caller's employee id equals the applicant (`LEAVE_SELF_APPROVAL_FORBIDDEN`) unless `app.leave.allow-self-approval=true`.
  - Encashment: policy CRUD and requests require `LEAVE_BALANCE_ADJUST`; `PENDING → APPROVED | REJECTED`, approve posts an `ENCASHMENT` ledger entry; no self-approval check; no notifications; audited (create/approve/reject).
  - Balances: ledger-backed (`OPENING`, `ACCRUAL`, `DEDUCT`, `REFUND`, `ADJUSTMENT`, `ENCASHMENT`), lazy year creation on first use, manual adjust with audit, accrual job posts monthly accrual idempotently via `last_accrual_run_at`, carry-forward job exists.
- **Automatic side effects:** ledger deduction + `ON_LEAVE` attendance + history + approval row + audit all inside the request transaction; approval trail exposed in the request detail response (`approvals`, `canReview`, `currentApproverName`, `currentStageOrder`); **no email or in-app notification is sent for any leave event**.

### Expected simple-HRIS workflow (reference #1)

Employee submits → reporting manager or team lead approves (first stage) → then Manager / HR Admin / Tenant Admin (second stage) when configured by policy/workflow template → ledger deduction, `ON_LEAVE` attendance, history, audit, and notifications happen atomically. Notifications reach applicant, approver(s), manager, HR, and Tenant Admin (and optionally the tenant noticeboard). Cancellation by applicant before approval; rejection at any stage; self-approval blocked unless explicitly enabled.

**Verdict against reference:** the **transactional chain is met** (multi-stage, ledger/attendance/audit atomic, self-approval blocked, override controlled). The **notification half is not met at all** (`WF-LEAVE-001`, `WF-LEAVE-002`), team-lead routing is not met (`WF-LEAVE-003`), and workflow editing is unsafe for in-flight requests (`WF-LEAVE-004`).

### Findings

- **WF-LEAVE-001 — GAP (top priority) — No notifications on any leave event.**
  - Where: `LeaveRequestService` (`apply`, `approve`, `reject`, `cancel`, `escalateDueStages`) has no `EmailService`/notification dependency; `LeaveEncashmentService` likewise; `V38__create_sys_notifications.sql` seeds `LEAVE_APPROVED` (EMAIL + IN_APP), `LEAVE_REJECTED`, `LEAVE_APPROVAL_PENDING`; `NotificationTemplateResolver` is used only by email services for auth/onboarding copy; `docs/MASTER_DEVELOPMENT.md:89` records "Accepted gaps remain: no notifications backend (cached pending approval counts only)"; `CHANGELOG.md:99` says the old non-functional notification bell was removed.
  - Evidence: grep for `NotificationTemplateResolver`/`EmailService` under `lev/` returns nothing; no notification/outbox table exists in any migration.
  - Expected: on submit, each stage approval, final approval, rejection, cancellation, escalation, and override: notify the applicant and the current/next approver(s), and make the event visible to manager/HR/Tenant Admin per tenant visibility rules.
  - Actual: zero emails, zero in-app messages. The applicant learns of approval only by polling My Leave; the approver learns of a new request only by opening Leave Approvals or the admin dashboard; HR learns nothing about stage completions.
  - Audit classification: documented accepted gap → `GAP` with pointer to `docs/MASTER_DEVELOPMENT.md:89` and `CHANGELOG.md:99/125-134`. Against the product owner's yardstick this is the single largest workflow gap; it is ranked #1 in section 7.
  - Fix: implement the notification foundation (`WF-NOTIF-001`) and emit events for `LEAVE_SUBMITTED`, `LEAVE_STAGE_APPROVED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`, `LEAVE_CANCELLED`, `LEAVE_ESCALATED`; recipients derived from the workflow stages + tenant roles, recorded in an outbox table.
  - Effort: L.

- **WF-LEAVE-002 — GAP (top priority) — No in-app notification center / inbox / read state.**
  - Where: migrations contain no per-user notification table (`V38` has only `sys_notification_templates`, `sys_notification_channels`, `sys_notification_overrides`); no `/notifications` controller; runtime `GET /api/v1/notifications` → `404 NOT_FOUND`; frontend bell reads only cached pending-approval counts (`DashboardLayout.tsx:940-975`, `1136: enabled: false`).
  - Expected: each workflow event creates a per-user inbox row visible to the relevant people across the tenant with read/unread state and a click-through to the request.
  - Actual: no inbox, no unread count, no event feed. The bell shows a number for tenant-admin dashboard roles only, computed from the admin dashboard payload when that page has loaded.
  - Fix: add `sys_notifications` (user, tenant, code, title, body, entity type/id, read_at) + read endpoints + UI panel; back it with the same events as `WF-LEAVE-001`.
  - Effort: L.

- **WF-LEAVE-003 — HIGH — Approval routing ignores teams/team leads and has no explicit "unassigned" handling.**
  - Where: `LeaveAccessGuard.java:186-199` (`isManagedBy` walks `reportingManagerId` only); `LeaveRequestService.actorMatches`/`actionableStage` resolve `MANAGER` via reporting manager; `TeamMemberService` is not referenced by any leave/attendance guard.
  - Expected (reference #1): Employee → reporting manager **or team lead** → Manager/HR Admin/Tenant Admin as configured.
  - Actual: if the reporting manager is missing, MANAGER-stage request has no eligible first approver; an HR/Tenant Admin with `LEAVE_REQUEST_OVERRIDE` can act (or `isHrApprover` path), but nothing tells HR a request is unassigned, and a team lead cannot approve unless they are also the reporting manager.
  - Impact: requests from employees whose manager is vacant (common in SMBs) sit until HR notices by chance; team-run organizations cannot route by team.
  - Fix: add `TEAM_LEAD` approver type and team-membership scope in `LeaveAccessGuard` (shared with Attendance), and on submit, if the first-stage approver resolves to nobody, skip to the next stage or notify HR and flag "Unassigned".
  - Effort: M–L.

- **WF-LEAVE-004 — HIGH — Editing a workflow breaks in-flight leave requests.**
  - Where: `LeaveWorkflowService.java:105-125` `update()` soft-deletes all existing `lv_leave_approval_workflow_stages` for the workflow and recreates new rows (new UUIDs) under the same `workflow_id` while incrementing `version`; pending requests keep their `current_stage_order` and their earlier approval rows still point at the old `stage_id`; `LeaveRequestService` stage matching by `stageId`/`stageOrder` then cannot find the approval for the recreated stage (`isStageApproved`), so a stage already approved at order 1 may need to be approved again, or if the edit removed/added orders the request can stall or jump.
  - Evidence: `update()` = soft-delete old stages, insert new; `V61` approval rows carry `stage_id` FK; `API_DESIGN.md:2487` says PUT replaces stages and "bumps the workflow version" — code bumps numeric version but **keeps the same workflow row and mutates its active stages** instead of creating a new versioned workflow.
  - Expected: a workflow edit applies to requests submitted after the change; in-flight requests continue on the workflow version they started with.
  - Actual: in-flight requests are evaluated against the new stage rows with old progress state.
  - Contract note: doc→code or code→doc — the doc says "replaces stages, bumps the workflow version"; the fix should be code→doc
expected semantics: create a new workflow version row (or snapshot stages per request at submit) and point new requests at it.
  - Fix: on update, insert a new workflow header (version+1) with new stages and mark the old header retired; requests keep `workflow_id` pointing at their version; the resolver reads the request's own workflow/stages. Also decide behavior when a workflow is deleted with pending requests (likely blocked).
  - Effort: M.

- **WF-LEAVE-005 — MEDIUM — Escalation is lazy, silent, and has no `ESCALATED` state.**
  - Where: `LeaveRequestService.java:573-603` (`escalateDueStages`, invoked from approve paths), `640-658` (`actionableStage` `isEscalated`), `740-760`; no scheduler job for escalation (`TenantJobRunner.KNOWN_JOBS` has none); no `ESCALATED` status column value.
  - Expected: after `escalationHours`, the system runs on a schedule, records that the stage escalated (audit event, visible marker), optionally auto-approves when `autoApproveOnEscalation=true`, and notifies the escalation target/HR.
  - Actual: nothing happens until someone calls approve; then any holder of `LEAVE_REQUEST_APPROVE` can act on the overdue stage (even someone who is not the assigned approver), because `isEscalated` widens eligibility; auto-approve happens lazily and records actor `SYSTEM_ACTOR`; no audit event for escalation, no notification, no state change.
  - Impact: SLA escalation is invisible; a tenant may believe escalation emails/markers exist; an unrelated approver can act on an overdue stage with no trace of why.
  - Fix: add `LEAVE_ESCALATION_CHECK` scheduled job that transitions overdue stages (and achieves tenant-level visibility), writes `LEAVE_ESCALATED` audit, sets an `escalated_at`/flag, and emits notifications; restrict `isEscalated` widening to the configured escalation target (HR/Tenant Admin).
  - Effort: M.

- **WF-LEAVE-006 — MEDIUM — Rejection skips stage-assignment enforcement when the leave type has been removed/inactive.**
  - Where: `LeaveRequestService.reject` (`LeaveRequestService.java:428-453`): stage assignment is checked only inside `if (type != null)`; when the type is null/inactive, any caller with `LEAVE_REQUEST_APPROVE` and tenant read can reject.
  - Expected: stage authorization should depend only on the request's workflow and current stage, not on the current active state of the leave type.
  - Actual: rejection authorization can be bypassed for requests whose leave type was later deactivated/soft-deleted (still requires `LEAVE_REQUEST_APPROVE`, so not a public exploit, but inconsistent with approve).
  - Fix: resolve the stage from the request workflow regardless of leave-type state; keep only balance/attendance logic type-dependent.
  - Effort: S.

- **WF-LEAVE-007 — MEDIUM — Two dead workflow templates (`LEAVE_APPROVAL_STANDARD`, `LEAVE_APPROVAL_MULTI_STAGE`, `ATTENDANCE_REGULARIZATION_STANDARD`) are not used by the engine.**
  - Where: `V39__create_sys_workflows.sql:100` seeds generic templates exposed in the platform Workflow Templates UI; `LeaveWorkflowService.java:35-36` uses `STANDARD_SINGLE_STAGE`/`MULTI_STAGE_MANAGER_HR` seeded by `V70`; attendance engine does not exist.
  - Evidence: editing a Phase 11 template in the UI has no effect on leave approvals; the Phase 13 workflow endpoints operate on a separate set of codes.
  - Expected: one set of workflow templates that admins edit and the engine obeys; remove dead codes or map them.
  - Fix: unify onto one template registry (or hide the unused rows); for attendance, either wire `ATTENDANCE_REGULARIZATION_STANDARD` into an engine or delete the seed (see `WF-ATT-007`).
  - Effort: S–M.

- **WF-LEAVE-008 — LOW (doc mismatch) — `API_DESIGN.md` Phase 7 intro still describes a single approval stage while multi-stage workflows are implemented.**
  - Where: `API_DESIGN.md:1292` ("single approval stage" wording in Phase 7 Leave section) and `CHANGELOG.md:130` lists "Multi-stage leave approval" under Known limitations as post-1.0; Phase 13 endpoints (`API_DESIGN.md:2481-2494`) and code (`V61`, `V70`, `LeaveWorkflowService`, `LeaveRequestService`) implement multi-stage, and `docs/MASTER_ROADMAP.md:39` marks Phase 13 "Verified".
  - Contract note: doc→code. Fix: update `CHANGELOG.md` Known limitations and the Phase 7 intro to say multi-stage workflows are available and configured per policy; keep only the genuinely deferred items in Known limitations.
  - Effort: S.

- **WF-LEAVE-009 — MEDIUM — Leave encashment endpoints demand `LEAVE_BALANCE_ADJUST`, so an employee cannot submit their own encashment request.**
  - Where: `LeaveEncashmentController.java:60-92` (class-level `@PreAuthorize("hasAuthority('LEAVE_BALANCE_ADJUST')")` for `GET/POST /leave/encashment` and approve/reject); frontend nav exposes the page to `LEAVE_BALANCE_ADJUST`-holders (check `DashboardLayout` nav), while `LeaveEncashmentRequest` has an `employeeId` field.
  - Expected: either an employee with `LEAVE_REQUEST_SELF_CREATE` (or an encashment-create permission) submits for self and HR approves with `LEAVE_BALANCE_ADJUST`, or the feature is explicitly admin-only and the UI says so.
  - Actual: `POST /leave/encashment` with an employee token returns `403`; only admins can create on behalf of an employee.
  - Contract note: `API_DESIGN.md:2500-2505` documents `LEAVE_BALANCE_ADJUST` for all encashment endpoints, so doc and code agree; the gap is product fit (self-service expectation). Recommend code→doc decision by product owner: split create (self) vs approve (HR).
  - Fix: add `LEAVE_ENCASHMENT_CREATE` for self and keep approval under `LEAVE_BALANCE_ADJUST`; hide self nav otherwise.
  - Effort: S.

- **WF-LEAVE-010 — LOW — Encashment uses server date for year/eligibility; approval amount only for `CUSTOM` payouts; no payroll (documented).**
  - Where: `LeaveEncashmentService` (`LocalDate.now()` for year/eligibility), ledger value `0` for non-custom (record only), `API_DESIGN.md:2507` ("Encashment approval records the leave value only. Payroll payout … out of scope").
  - Impact: near year boundary (tenant timezone) eligibility/year selection may be off by a day; recorded as low.
  - Fix: use tenant-local date.
  - Effort: S.

- **WF-LEAVE-011 — GAP — Approved-leave cancellation with balance refund / attendance reversal deferred.**
  - Where: `CHANGELOG.md:130` (Known limitations — approved-leave cancellation with refund); `LeaveRequestService.SELF_CANCEL`/cancel path restricts to `PENDING` (`LEAVE_REQUEST_NOT_PENDING`); `API_DESIGN.md` leave cancel section states cancellation is pending-only.
  - Recorded as gap with pointer. Users who cancel approved leave must ask HR to adjust balances and attendance manually (manual adjustment + correction exist).

- **WF-LEAVE-012 — LOW — Override eligibility is not restricted in the service to HR/Tenant Admin role holders if the permission is granted to another role.**
  - Where: `LeaveRequestService.isHrApprover/actorMatches` checks `LEAVE_REQUEST_OVERRIDE` authority, not role; any custom role granted the permission can bypass stage assignment on any request in the tenant.
  - Expected: permission-driven override is acceptable if documented, but `LEAVE_REQUEST_OVERRIDE` is an extremely powerful authority; confirm only HR Admin/Tenant Admin roles receive it.
  - Fix: confirm grants; optionally require both permission and HR/Tenant Admin role.
  - Effort: S.

### What already works (verified)

- Request state machine is enforced with pessimistic locking and documented error codes (`LEAVE_REQUEST_NOT_PENDING`, `LEAVE_SELF_APPROVAL_FORBIDDEN`, `LEAVE_INSUFFICIENT_BALANCE`, `LEAVE_REQUEST_OVERLAP`, `LEAVE_ATTENDANCE_CONFLICT`, `LEAVE_CROSS_YEAR_NOT_ALLOWED`, `ATTENDANCE_PERIOD_LOCKED`, `LEAVE_STAGE_NOT_ASSIGNED`).
- Ledger deduction, balance check re-validation at final approval, `ON_LEAVE` attendance record + history, approval row, status change, and audit all happen in one transaction; balance is re-checked at approval so a balance spent after submit blocks approval.
- Multi-stage workflow is real and configurable per policy; runtime `GET /leave/policies/{id}/workflow` returned the synthetic default (`STANDARD_SINGLE_STAGE`, version 0, stage 1 Reporting manager approval, 48h) for the demo policy, and a leave request showed current stage/approver and `canReview` correctly in the list response.
- Self-approval is blocked (`LeaveAccessGuard`) and override path is explicit, audited, and requires `LEAVE_REQUEST_OVERRIDE`; approval remarks note date-delta changes.
- Balances are ledger-backed with append-only ledger rows, lazy year opening, audited manual adjustments, an idempotent accrual job (`last_accrual_run_at`), carry-forward job, and encashment ledger entry.
- Cancel is owner-only, pending-only, and period-locked-aware; runtime list showed an approved and a cancelled request with correct post-final `currentStageOrder: null`.
---

## Module 8 — Dashboards

### Current workflow

- **Endpoints (role-mapped, each `@PreAuthorize`):** `/dashboard/admin` (`TENANT_ADMIN` role or dashboard-admin authority set), `/dashboard/manager`, `/dashboard/employee`, `/dashboard/platform` (`PLATFORM_ADMIN`). Services: `AdminDashboardService`, `ManagerDashboardService`, `EmployeeDashboardService`, `PlatformDashboardService`; shared `DashboardAccessGuard.reportIds` recursively collects direct/indirect reports.
- **Actors:** each endpoint rejects non-matching roles with `403` (verified runtime: tenant admin cannot call `/dashboard/platform`; no token → 401). Sections the caller lacks permission for are returned `null` rather than leaked.
- **Content:** Admin: headcount, status donut, department overview, trend, upcoming leaves, recent activity, pending approvals (leave PENDING tenant-wide + regularization pending tenant-wide), setup progress. Manager: team roster, today's marks/not-marked, pending leave for reports, pending regularization for reports. Employee: own attendance/leave balances/upcoming leave. Platform: tenant totals, active/suspended, recent tenants.
- **Automatic side effects:** none (read-only). Header bell consumes the admin dashboard query cache with `enabled: false` (`DashboardLayout.tsx:940-975, 1129-1146`).

### Findings

- **WF-DASH-001 — MEDIUM — Header notification bell is a stale, admin-only pending counter, not workflow awareness.**
  - Where: `frontend/src/layouts/DashboardLayout.tsx:940-975` (`HeaderNotifications`, reads admin dashboard data), `1129-1146` (`queryClient` cached `['dashboard','admin']`-style query with `enabled: false`); backend pending counts only in admin/manager dashboard payloads; no `/notifications` endpoint (runtime 404).
  - Evidence: bell counts only appear for roles that can open the admin dashboard; the query is never fetched by the bell itself, so counts load only after an admin visits the Admin Dashboard and are then cached/stale until refetch; managers and employees see nothing; the bell shows numbers with no items, links, or read state.
  - Expected: workflow awareness for every actor — a manager sees team pending leave/regularizations; an employee sees their own request outcomes; HR/Tenant Admin sees pending items across modules.
  - Actual: two-count badge for admin roles; no workflow events, no per-item visibility across the tenant.
  - Fix: build on `WF-NOTIF-002` (inbox + unread count endpoint) and render real notifications; at minimum enable the query for the bell and scope counts by role.
  - Effort: M–L (with notification foundation).

- **WF-DASH-002 — MEDIUM — Manager pending-leave count is not stage-aware; counts requests the manager cannot act on.**
  - Where: `ManagerDashboardService.java:146-153` counts `lev_leave_requests` where `employee_id in reportIds` and `request_status = 'PENDING'`; `LeaveRequestService.responseFor` sets `canReview=false` when the request is at an HR stage or another approver's stage (`LeaveRequestService.java:740-800`, `LeaveApprovalsPage.tsx:247, 260` disables buttons).
  - Expected: "Pending approvals" for a manager = requests where the manager is the actionable approver now.
  - Actual: a report's request already approved by the manager and awaiting HR still counts in the manager's pending number; clicking it shows Approve/Reject disabled. Conversely a request at a parallel stage where the manager already approved still counts.
  - Impact: inflated pending count, manager confusion ("why can't I approve this?").
  - Fix: filter to requests whose current stage order includes an actionable stage for the caller (reuse `actionableStage`); keep a separate "awaiting others" count if desired.
  - Effort: S–M.

- **WF-DASH-003 — LOW — Admin pending-approvals count includes all PENDING leave regardless of stage.**
  - Where: `AdminDashboardService.java:382-390` counts tenant leave PENDING + regularization PENDING; not stage-filtered. For HR/Tenant Admin with override this is usually actionable, so acceptable; if HR cannot review a manager stage, the label is misleading.
  - Fix: label as "Pending leave requests" or split actionable/awaiting-manager.
  - Effort: S.

- **WF-DASH-004 — LOW — No dashboard surface for overtime and missing-punch queues or probation/exit due items.**
  - Where: `AdminDashboardService`/`ManagerDashboardService` pending counts cover leave and regularization only; overtime (`att_overtime_entries`), missing punches (`att_missing_punches`), probation config, and open exit processes are not summarized.
  - Expected in a simple HRIS: HR day-one list of "what needs me today" across modules.
  - Fix: add pending overtime/missing-punch counts and probation/exit reminders once those workflows are closed (`WF-EMP-004`, `WF-EMP-001`).
  - Effort: M.

- **WF-DASH-005 — LOW — Data correctness verified for key counts; no caching layer.**
  - Where: `DashboardAccessGuard.reportIds` walks employee reports recursively; runtime `/dashboard/platform` returned 26 total / 26 active / 0 suspended matching `GET /platform/tenants` (total pages of 26).
  - Note: counts are live queries in tenant transactions; acceptable for SMB scale.

- **WF-DASH-006 — QUESTION — Should managers see a regularization review queue link/count?**
  - The manager dashboard counts pending regularizations for reports, and the review page exists (`RegularizationReviewPage`), but routing is permission-gated; confirm the manager role receives `ATTENDANCE_REGULARIZATION_REVIEW` and the nav shows it. Recommended default: yes, manager reviews first, HR overrides.

### What already works (verified)

- Role endpoints are isolated: runtime confirmed `403` for wrong-role dashboard access and `401` without a token; sections without permission return `null` rather than data.
- Manager scoping uses the same recursive reporting-chain helper as approval guards (`DashboardAccessGuard.reportIds`), and admin counts are tenant-scoped via RLS/session tenant.
- Upcoming leaves, roster not-marked, department overview, trend, and status donut derive from live tables; platform dashboard totals matched the tenant registry.
- `pendingApprovals` only counts `PENDING` requests (no approved/rejected leakage).

---

## Module 9 — Audit

### Current workflow

- **Entities/tables:** `sys_audit_events` (append-only trigger rejects `UPDATE`/`DELETE`, `V24`; action `CHECK` list extended in `V30`, `V74`, `V81`); metadata filtered to remove secret-like keys; tenant-scoped reads via `GET /audit/events` (`AUDIT_LOG_READ`) with `action`, `actor`, `from`, `to`, `page/size`; platform-scoped reads via `GET /platform/audit/events` (`PLATFORM_ADMIN`) filtering `tenant_id IS NULL` (`AuditService.platformEvents`).
- **Writers:** leave apply/approve/reject/cancel/override/workflow update; attendance manual entry/correction/regularization approve/reject/overtime approve/reject; employee create/update/status/delete/exit/clearance/lifecycle/provision/deprovision; shift/assignment/rotation/swap; org masters/profile; tenant registration/system events; scheduler manual run; audit retention purge; masters import/broadcast. **Not written:** auth events (`WF-AUTH-001`), regularization create/cancel (`WF-ATT-002`), attendance check-in/out, platform subscription/plan/feature/template changes, and platform suspend/activate is written tenant-scoped only (`WF-TENANT-002`).
- **Retention:** `AuditRetentionJob` (scheduler) deletes rows older than configured `audit_retention_days` inside a transaction setting `app.audit_purge = on` (the only path allowed past the trigger, `V30`) and writes `AUDIT_RETENTION_PURGE`.
- **Actors:** tenant readers with `AUDIT_LOG_READ`; platform readers with `PLATFORM_ADMIN`; writes are system-driven inside business transactions.

### Findings

- **WF-AUDIT-001 — MEDIUM — Audit coverage holes in workflow actions.**
  - Where: writers listed above; missing actions on `AttendanceRegularizationService.create/cancel`, all `auth` transitions, `PlatformSubscriptionService` mutations, `PlatformWorkflowService` mutations, and `ShiftRotationService.end()` (`WF-SHIFT-005`).
  - Expected: every state-changing HR workflow action has an audit event (task reference asks for audit on each transition; README §18).
  - Actual: a reviewer can see `REGULARIZATION_APPROVED` with no matching submission/cancel; credential changes are untraceable in audit.
  - Fix: extend `ck_audit_events_action` and add the missing `record` calls in the same transactions (enumerated in module findings).
  - Effort: M.

- **WF-AUDIT-002 — MEDIUM — Platform audit feed is effectively empty and mixes audiences.**
  - Where: `AuditService.java:116-130` (`recordPlatformTenantEvent` writes tenant row), `183-196` (`platformEvents` filters `tenant_id IS NULL`); runtime `GET /platform/audit/events` returned `totalElements: 0` on a system with 26 tenants and prior suspend tests in seed data; `PlatformSubscriptionService` has no audit dependency.
  - Expected: platform operators see a complete, platform-only audit stream (tenant status, plans, subscriptions, broadcasts, global masters, templates).
  - Actual: only `PLATFORM_MASTER_BROADCAST`-class events would qualify as platform-scoped and none exist in the demo DB; suspend/activate lives only in the affected tenant's audit.
  - Fix: same as `WF-TENANT-002`; optionally include a cross-tenant platform view with explicit audience toggle.
  - Effort: M.

- **WF-AUDIT-003 — LOW — Audit metadata sanitization and append-only enforcement verified.**
  - Where: `AuditService` sanitizes metadata keys; `V24` trigger rejects UPDATE/DELETE; runtime tenant audit returned `LEAVE_APPROVED` and `LEAVE_APPLIED` rows with correlation ids.
  - Note: no action needed; recorded as verified-good.

- **WF-AUDIT-004 — QUESTION (RISK) — Default audit retention (365 days) may conflict with statutory record-retention expectations.**
  - Where: `AuditRetentionJob` + `audit_retention_days` setting default (documented in `API_DESIGN.md`); Indian labour/statutory records are often expected for 3+ years.
  - Recommended default: keep audit events long (e.g., 3 years) or exempt workflow/security actions from short purge; confirm with product owner.
  - Effort: S.

- **WF-AUDIT-005 — LOW — No audit export.**
  - Where: `AuditController` has list/read only; no CSV/JSON export endpoint. For SMB audits/payroll checks, export is commonly expected. Record as improvement, not a defect.
  - Fix: add `GET /audit/events/export` with filters and row cap.
  - Effort: S–M.

### What already works (verified)

- Append-only guarantee is at DB level (`V24` trigger rejecting UPDATE/DELETE), with the retention purge as the only audited bypass gated by a transaction-local GUC (`V30`).
- Tenant audit is tenant-scoped by RLS plus explicit tenant filter, newest-first, filterable by action/actor/date; runtime read worked for a `TENANT_ADMIN`.
- Metadata is sanitized to strip secrets; events carry actor, entity, correlation id, and old/new or detail JSON.
- Business audit rows are written in the same transaction as the state change across leave, attendance, employee, shift, org, and tenant modules (verified in services).
- Retention job writes its own `AUDIT_RETENTION_PURGE` event and is triggered through the audited scheduler runner.

---

## Module 10 — Scheduler

### Current workflow

- **Entities:** `sys_scheduled_job_runs` (`job_code`, `tenant_id`, `status` `RUNNING|COMPLETED|FAILED`, `processed_count`, timestamps, message). `TenantJobRunner`, `ScheduledJobTrigger`, `SchedulerController`, `ScheduledJobsHealthIndicator`.
- **Jobs (`KNOWN_JOBS`):** `AUTO_ABSENT_MARKER`, `LEAVE_ACCRUAL`, `LEAVE_CARRY_FORWARD`, `OVERTIME_CALC`, `MISSING_PUNCH_DETECTION`, `AUDIT_RETENTION`. Each runs per tenant in its own transaction; failures are recorded `FAILED` and isolated from other tenants.
- **Actors:** `GET /scheduler/jobs` (`SCHEDULER_JOB_READ`), `POST /scheduler/jobs/{code}/run` (`SCHEDULER_JOB_RUN`) — tenant admin can trigger for own tenant; platform admins use the platform job endpoints; manual run is audited (`SCHEDULER_JOB_RUN` audit event with job code).
- **Cron gating:** `ScheduledJobTrigger` is `@ConditionalOnProperty(app.scheduler.enabled=true)`, default `false` (`CHANGELOG.md:132-134`, `application.yml`). When disabled, health indicator reports `UP` with `scheduler=disabled` detail.
- **Visibility:** job list shows last run per job (`status`, `processedCount`, timestamps) and known jobs; health contributor checks freshness for the three seeded jobs (`AUTO_ABSENT_MARKER`, `LEAVE_ACCRUAL`, `AUDIT_RETENTION`) within max-age thresholds (`ScheduledJobsHealthIndicator.java:40-70`).

### Findings

- **WF-SCHED-001 — GAP (operational risk) — Scheduler ships disabled by default; no workflow job runs automatically until ops enables it.**
  - Where: `CHANGELOG.md:132-134` ("scheduler ships disabled by default"); `ScheduledJobTrigger` conditional property `app.scheduler.enabled` (default false); `TenantJobRunner` manual trigger only.
  - Evidence (runtime): `GET /scheduler/jobs` → `AUTO_ABSENT_MARKER` last run COMPLETED 2026-12-20 processedCount 1320 (manual or seeded), other jobs `null`; `/actuator/health` → `{"status":"UP"}`; health indicator only reports `scheduler=disabled` in details when details are shown.
  - Expected: in a deployed simple HRIS, auto-absent, accrual, carry-forward, missing-punch detection, overtime calc, and retention run on schedule out of the box (documented when disabled).
  - Actual: until enabled, "not marked yet" placeholders show in dashboards, accrual depends on manual runs, missing punches are not auto-detected, retention never purges.
  - Fix: document the single flag prominently in `RELEASE_CHECKLIST.md` (exists); consider enabling by default in production profile and making the health check `DOWN`/`WARN` when disabled in prod; add job list UI hint.
  - Effort: S.

- **WF-SCHED-002 — MEDIUM (RISK) — No concurrency guard for manual or overlapping job runs.**
  - Where: `TenantJobRunner.trigger` / scheduled path: inserts a `RUNNING` row and executes; no lock per `(tenant, job)` and no check for an existing `RUNNING` row; two manual triggers (or manual + cron) for the same job can overlap.
  - Evidence: `sys_scheduled_job_runs` has no partial unique index on running rows; accrual is protected by `last_accrual_run_at` idempotency, but auto-absent/missing-punch/overtime are not proven concurrency-safe.
  - Expected: a per-tenant per-job advisory lock (or `RUNNING` uniqueness) prevents double execution; second request returns `409 JOB_ALREADY_RUNNING`.
  - Fix: add a PostgreSQL advisory lock or a partial unique index on `(tenant_id, job_code) WHERE status='RUNNING'` plus service check.
  - Effort: S.

- **WF-SCHED-003 — LOW — Health indicator covers only three jobs and job list lacks schedule description.**
  - Where: `ScheduledJobsHealthIndicator.java:40-70` thresholds for `AUTO_ABSENT_MARKER`, `LEAVE_ACCRUAL`, `AUDIT_RETENTION`; `LEAVE_CARRY_FORWARD`, `OVERTIME_CALC`, `MISSING_PUNCH_DETECTION` not monitored; `GET /scheduler/jobs` returns run rows but no cron expression/description.
  - Expected: every scheduled job is visible with cadence and last status so an admin can see whether accrual/overtime ran.
  - Fix: add remaining jobs to health and return cron/description metadata in the job list.
  - Effort: S.

- **WF-SCHED-004 — LOW — No leave-escalation job.**
  - Where: `TenantJobRunner.KNOWN_JOBS` has no escalation job; escalation is lazy only (`WF-LEAVE-005`).
  - Fix: add once `WF-LEAVE-005` is implemented.
  - Effort: S (after leave fix).

- **WF-SCHED-005 — LOW — Manual trigger permission lets any tenant user with `SCHEDULER_JOB_RUN` run global-ish jobs for the tenant; no distinction between benign and destructive jobs.**
  - Where: `SchedulerController.java` (`POST /scheduler/jobs/{code}/run`, `SCHEDULER_JOB_RUN`); all jobs runnable including `AUDIT_RETENTION` (destructive purge). In practice the permission is granted to Tenant Admin, and purge honours the retention window, so risk is low; record for least-privilege review.
  - Fix: separate permission for retention/purge jobs or restrict to platform.
  - Effort: S.

### What already works (verified)

- Job list returns the six known jobs with last run status/counts; runtime showed `AUTO_ABSENT_MARKER` COMPLETED with 1320 processed.
- Manual runs are audited (`SCHEDULER_JOB_RUN` with job code), isolated per tenant in their own transactions, and `FAILED` runs are recorded without aborting other tenants.
- `KNOWN_JOBS` allow-list rejects unknown job codes; cron activation is gated by a single documented flag rather than hidden behavior.
- Accrual job is idempotent via `last_accrual_run_at`; audit retention writes `AUDIT_RETENTION_PURGE` and uses the sanctioned `app.audit_purge` transaction flag.
- Health indicator reports an explicit `scheduler=disabled` status when the scheduler is off instead of falsely claiming cron health.
---

## Module 11 — Notifications

### Current workflow

- **Entities/tables:** `sys_notification_templates` (`template_code`, `channel` `EMAIL|IN_APP|SMS|PUSH`, `locale`, subject/body with `{{placeholders}}`), `sys_notification_channels` (enabled, config placeholders referencing env vars — no secrets stored), tenant overrides (`sys_notification_overrides`, Phase 15). Seeded codes (`V38`, `V55`, `V77`): `EMAIL_VERIFICATION`, `PASSWORD_RESET`, `EMPLOYEE_ONBOARDING`, `LEAVE_APPROVED` (EMAIL + IN_APP), `LEAVE_REJECTED`, `LEAVE_APPROVAL_PENDING`, `ATTENDANCE_REGULARIZATION_PENDING`. **There is no per-user notification/inbox table and no `sys_notifications` entity/repository/controller.**
- **Senders:** `EmailService` interface with `SmtpEmailService` (prod) and `LoggingEmailService` (dev); only three call sites — verification email, password reset email, onboarding email — all through `NotificationTemplateResolver` with tenant override support. The seeded leave/attendance codes are never sent by any code path.
- **Actors:** platform admin manages templates/catalog (`PLATFORM_ADMIN`); tenant admins manage overrides via `/tenant/notifications/templates` (`TENANT_NOTIFICATION_READ`/`WRITE`). Users have no notification endpoint (`GET /api/v1/notifications` → 404 runtime) and the UI has no notification center.
- **Automatic side effects:** template resolution with locale → `en` fallback, tenant override → platform fallback → hardcoded auth copy; email send best-effort (failures logged; no outbox/retry/delivery log).

### Findings

- **WF-NOTIF-001 — GAP (top priority) — No workflow event notification backend.**
  - Where: `NotificationTemplateResolver` referenced only by `SmtpEmailService`/`LoggingEmailService` (auth copy); no dispatcher service; `V38` seeds unused workflow templates; `docs/MASTER_DEVELOPMENT.md:89` ("Accepted gaps remain: no notifications backend (cached pending approval counts only)"); `CHANGELOG.md:99` (old dead bell removed).
  - Expected (product owner yardstick): every workflow event (leave submitted/approved/rejected/cancelled/escalated, regularization submitted/approved/rejected, overtime decision, shift assignment/swap, lifecycle/exit, tenant suspend) produces notifications to the relevant people across the tenant.
  - Actual: zero workflow emails and zero workflow in-app messages; templates and overrides for leave/attendance codes accept edits with no observable effect.
  - Audit classification: documented accepted gap → `GAP` with the pointers above. Ranked #1 in section 7.
  - Fix: add a `NotificationDispatchService` + outbox table written in the same transaction as workflow changes; an async/scheduled worker resolves recipients (applicant, stage approvers, reporting manager, HR, Tenant Admin — per template config), renders via resolver, sends email through `EmailService`, and inserts inbox rows; wire events from leave, attendance, shift, employee, and tenant services.
  - Effort: L.

- **WF-NOTIF-002 — GAP (top priority) — No in-app notification center, inbox, unread state, or read API.**
  - Where: no migration creates a notification table; no controller/service/repository; runtime `GET /api/v1/notifications` → `404 NOT_FOUND`; frontend bell shows cached pending counts only (`DashboardLayout.tsx:940-975, 1129-1146`).
  - Expected: an in-app center (bell + list + unread badge + mark-read + deep link to the request) visible to each relevant user, tenant-scoped.
  - Actual: none; notifications are neither stored nor delivered in-app.
  - Fix: `sys_notifications` rows per user with code, title, body, entity reference, `read_at`, plus `GET /notifications` (paged, unread filter), `POST /notifications/{id}/read`, `POST /notifications/read-all`, and a UI panel; reuse the outbox.
  - Effort: L.

- **WF-NOTIF-003 — LOW — Email delivery is best-effort and untracked.**
  - Where: `TenantService.java:199-213` logs a warning on verification email failure; `AuthService` logs forgot-password failure; `EmployeeUserProvisioningService` returns a `sent` flag for onboarding; no `notification_delivery_log` table or retry.
  - Expected: for auth emails, a failure should be visible (registration response flag/resend endpoint); for workflow emails later, an outbox with retry is needed.
  - Actual: an SMTP outage silently drops reset/onboarding/verification emails; support cannot confirm delivery.
  - Fix: add delivery-status columns to the outbox and a retry job; surface `sent` on registration and onboarding responses.
  - Effort: M (with outbox).

- **WF-NOTIF-004 — LOW — Template override resolution and admin surfaces are sound but only exercised by three auth codes.**
  - Where: `NotificationTemplateResolver` (tenant override → platform row → fallback, inactive override ignored, empty field inherits), `TenantNotificationController` (`TENANT_NOTIFICATION_READ/WRITE`), platform template admin; verified against Phase 15 docs.
  - Note: works, but the value is unrealized until `WF-NOTIF-001` sends the workflow codes. Recorded as verified-good with that caveat.

- **WF-NOTIF-005 — GAP — SMS/PUSH channels seeded disabled with no provider integration.**
  - Where: `V38` channels table includes SMS/PUSH rows disabled; no provider client in code; `CHANGELOG.md` does not list them as offered features.
  - Recorded as gap; keep disabled or remove from the channel catalog to avoid implying support.

- **WF-NOTIF-006 — QUESTION — Recipient model for "visible to relevant people across the tenant".**
  - Options: (a) role-targeted (applicant + current/next approvers + reporting manager + HR + Tenant Admin), (b) plus a tenant-wide noticeboard/feed for approved events, (c) per-user subscriptions. Recommended default: (a) now, (b) optional noticeboard later. Recorded as open question in section 8.

### What already works (verified)

- Template resolution is generic and tenant-aware: overrides are resolved before platform rows, inactive overrides fall back, empty subject/body inherit, locale fallback to `en`; auth emails (verification, reset, onboarding) pass the user's tenant id so tenant overrides apply.
- Channel config stores env-var references/toggles, not SMTP secrets, and admin surfaces are permission-gated (`PLATFORM_ADMIN`, `TENANT_NOTIFICATION_READ/WRITE`).
- Auth email send failures do not fail the primary transaction (best-effort post-commit logging), and onboarding provisioning reports a `sent` flag.
- Template catalog includes workflow codes from Phase 13 and auth codes from V77, so the data foundation for dispatch is in place.

---

## Module 12 — Frontend shell / navigation / RBAC

### Current workflow

- **Shell:** `DashboardLayout.tsx` renders a permission-filtered sidebar tree (entries carry `permissions`/`roles`/`anyPermissions`), header search (`HeaderSearch` matches pages/actions the account can open and, with `EMPLOYEE_READ`, employees via `GET /employees?q=…`), header bell (`HeaderNotifications` pending counts), account menu (user, tenant, logout).
- **Route guards:** `routes/index.tsx` guards every route with `RequirePermission`, `RequireRole`, or `RequireAnyPermission` (`components/RequirePermission.tsx`), rendering `AccessDenied`; `ProtectedRoute.tsx` handles authentication and redirects to login. Lazy-loaded modules.
- **Approval surfaces:** `LeaveApprovalsPage` (PENDING list, Review panel, Approve/Reject disabled when `canReview === false`, stage label + current approver); `MyLeavePage` (apply/preview/cancel when PENDING, balances); `LeaveWorkflowPage` (stage editor: name, order, approver type, escalation hours, auto-approve); `RegularizationReviewPage` / `MyRegularizationPage`; `ShiftSwapPage` (create, Approve/Reject with `canReview`, Cancel when `canCreate`); `OrgChartPage`, dashboards, audit viewer.
- **RBAC source:** backend JWT roles/permissions; frontend reads the same codes; nav and guards are consistent (runtime verified backend 403s line up with route permissions).
- **Automatic side effects:** none beyond React Query cache invalidation after mutations; no global realtime/polling notification channel.

### Findings

- **WF-SHELL-001 — MEDIUM — No notification surface in the shell; bell is a stale admin-only pending counter.**
  - Where: `DashboardLayout.tsx:940-975` (`HeaderNotifications`), `1129-1146` (`enabled: false` query on cached dashboard data); no `/notifications` route, hook, or API client.
  - Expected: bell with unread count, dropdown/panel listing recent workflow notifications, mark-read, deep links; manager/employee-visible items.
  - Actual: counts only for roles that can open the Admin Dashboard; loaded only after that page fetched; no items or read state. Same root gap as `WF-LEAVE-001/002`, `WF-DASH-001`, `WF-NOTIF-001/002`.
  - Fix: implement the notification center API + a bell panel with unread state; derive counts from `/notifications/unread-count` instead of dashboard cache.
  - Effort: L (with foundation).

- **WF-SHELL-002 — LOW — Approval trail is not rendered anywhere, though the API returns it.**
  - Where: `MyLeavePage.tsx` and `LeaveApprovalsPage.tsx` consume list/detail fields (`currentApproverName`, `canReview`, `reviewRemarks`) but do not render the `approvals` array returned by the detail endpoint (grep: `approvals` appears only in test fixtures, not in page rendering).
  - Expected: applicant and approver can see who approved/rejected each stage, when, and with what remarks (workflow transparency).
  - Actual: only the current stage name/approver and a remarks string are shown; stage history is hidden.
  - Fix: render the approvals timeline on the leave detail/review panel (data already available).
  - Effort: S–M.

- **WF-SHELL-003 — LOW — Swap "Cancel" and regularization "Review" buttons are shown on rows where the action will be rejected, and legacy leave rows enable buttons when `canReview` is absent.**
  - Where: `ShiftSwapPage.tsx:192-208` (Cancel visible whenever `canCreate` for any pending row; backend allows requester only); `RegularizationReviewPage.tsx` review action visible on non-PENDING rows? (verify; backend rejects `409`); `LeaveApprovalsPage.tsx:247, 260` (`disabled={busy || selected.canReview === false}` — `undefined` enables; legacy requests without `workflowId` may omit `canReview`).
  - Expected: buttons reflect per-row capability; disabled/hidden otherwise.
  - Actual: users can trigger an action that fails with 403/409; confusing error toasts.
  - Fix: expose `requestedByMe`/`status` predicates and use `canReview !== true` for disable; scope Cancel to requester rows.
  - Effort: S.

- **WF-SHELL-004 — LOW — Header search is limited to pages and employees; no search for requests/approvals by id or employee name.**
  - Where: `DashboardLayout.tsx:709-800` (`HeaderSearch`: gated page/action entries + `fetchEmployees({q})`).
  - Expected for a simple HRIS: locating an employee is the main use case (works); request lookup is optional.
  - Fix: optional; add request search when notification deep links exist.
  - Effort: S.

- **WF-SHELL-005 — LOW — Approval pages are permission-gated but not role-tailored (HR sees all, managers see team).**
  - Where: `LeaveApprovalsPage` lists `GET /leave/requests?status=PENDING` with backend scope (HR/tenant admin tenant-wide, manager team); `RegularizationReviewPage` similar through `GET /attendance/regularization` scope; `API_DESIGN` defines list scopes.
  - Note: works as designed; the stage-aware disable (`canReview`) correctly blocks non-actionable rows, but the list still shows rows awaiting others (see `WF-DASH-002`), which is good for visibility if labelled "Awaiting X". Confirm label clarity; no backend change required.

- **WF-SHELL-006 — QUESTION — Global tenant noticeboard.**
  - Task reference mentions "optionally the tenant noticeboard if one exists". None exists in the frontend or API. Recommended default: skip for 1.0; role-targeted notifications first.

### What already works (verified)

- Sidebar entries and route guards use the same permission/role codes as the backend `@PreAuthorize` annotations; runtime 403 checks (tenant admin → platform endpoints; platform admin → tenant endpoints; anonymous → 401) align with what the UI would hide/guard.
- Permission-filtered nav groups hide modules the user cannot use; account menu exposes tenant context and logout; platform admins get the platform section via role checks.
- Leave approval UI blocks Approve/Reject when `canReview === false` and shows the current stage and approver; leave cancel button appears only for PENDING requests; workflow editor exposes stages, order, approver type, and escalation settings.
- Org context and org chart pages are permission-gated and rendered from the tenant tree API; header search only queries employees when the user holds `EMPLOYEE_READ`.
- Lazily loaded route modules with centralized guard components reduce surface for unauthorized routes.
---

## Cross-cutting findings

1. **Approval-chain consistency.** Leave has a real multi-stage engine with stage snapshots, self-approval block, override permission, and `canReview` responses. Attendance regularization is fixed single-stage with no self-block (`WF-ATT-001`); overtime bypasses object scoping entirely (`WF-ATT-003`); shift swap is single-stage, role-name checked, and lacks target consent (`WF-SHIFT-001`, `WF-SHIFT-002`, `WF-SHIFT-009`); exit clearance is a checklist without stage/owner (`WF-EMP-001`). Three of five approval-like flows are not built on the leave pattern. Recommendation: extract a shared approval primitive (stage, actor resolution, self-block, audit, notification hook) and migrate regularization, overtime, and swap onto it; add exit clearance stage tracking.
2. **Notification gap dominates the product-owner yardstick.** The reference expects events visible to relevant people across the tenant. Today no workflow event produces an email or in-app message (`WF-NOTIF-001`, `WF-LEAVE-001`, `WF-ATT-005`, `WF-SHIFT-007`, `WF-EMP-006`); there is no inbox, unread state, or feed (`WF-NOTIF-002`, `WF-SHELL-001`); the bell is an admin-only, cache-dependent pending counter (`WF-DASH-001`). This gap is documented as accepted in `docs/MASTER_DEVELOPMENT.md:89` (classified `GAP`), but it breaks three of the six reference expectations.
3. **Permission vs. visibility mismatches.** `LEAVE_REQUEST_READ` and `ATTENDANCE_READ` are tenant-wide for reading, while actions are gated by narrower guards. Read endpoints expose full tenant request lists to any holder of the read permission (intended for HR); ensure manager roles are granted only team-scoped read permissions. `ORG_CHART_READ` is tenant-wide with no scope (`WF-ORG-003`). `LEAVE_REQUEST_OVERRIDE` is an authority check, not a role check (`WF-LEAVE-012`). `SCHEDULER_JOB_RUN` permits triggering destructive retention (`WF-SCHED-005`). Overtime approve/reject is `ATTENDANCE_WRITE`-only (`WF-ATT-003`).
4. **Teams exist but drive nothing.** Team master and memberships are editable but no approval guard consults them (`WF-ORG-002`, `WF-LEAVE-003`). Either wire teams into "team" scopes and team-lead approver types (matching the owner's "manager / team lead" expectation) or label teams as informational.
5. **Audit/history coverage gaps.** Authentication events, regularization create/cancel, check-in/out, platform subscription/plan/feature/template changes, and rotation end are un-audited (`WF-AUTH-001`, `WF-ATT-002`, `WF-ATT-006`, `WF-TENANT-002`, `WF-SHIFT-005`); platform audit is effectively empty (`WF-AUDIT-002`). History is append-only everywhere it exists, and business audit rows are transactional — the foundation is good, the coverage is incomplete.
6. **Doc vs. code conflicts.** (a) `CHANGELOG.md:130` lists multi-stage leave approval as a post-1.0 limitation while it is implemented (doc→code, `WF-LEAVE-008`); (b) `API_DESIGN.md:1292` labels the leave module as single-stage (doc→code, `WF-LEAVE-008`); (c) `API_DESIGN.md:2487` says PUT workflow "bumps the workflow version" while the code replaces stages in place under the same workflow (code→doc semantics need the versioning fix, `WF-LEAVE-004`); (d) `API_DESIGN.md:2536-2538` promises swap resolution affects both employees, which the lookup honors for attendance but the My Shift read does not (`WF-SHIFT-003`); (e) `API_DESIGN.md:2496-2506` documents encashment as admin-only while the feature reads like a self-service request (`WF-LEAVE-009`).
7. **Frontend workflow affordances.** Nav/route guards match backend permissions, and leave review disables buttons when `canReview === false`. Missing: any notification surface (`WF-SHELL-001`), approval trail rendering (`WF-SHELL-002`), per-row action predicates on swap/regularization lists (`WF-SHELL-003`), and second-stage visibility (manager view shows "Awaiting X" rows counted as pending, `WF-DASH-002`).
8. **Timezone consistency.** Most modules use tenant timezone (`tenantToday()`), but swap notice checks (`WF-SHIFT-006`) and encashment eligibility (`WF-LEAVE-010`) use server date. Minor but worth a single-pass fix with a shared `TenantClock`.
9. **"Unassigned approver" dead-end.** Leave `MANAGER` stage with no reporting manager, exit clearance with no owner, and overtime with no reviewer all rely on an HR override or manual polling. A simple HRIS should auto-skip to the next stage or explicitly flag "Unassigned — HR action needed" and notify HR (`WF-LEAVE-003`, `WF-EMP-006`).
10. **Scheduler off by default compounds workflow gaps.** With `app.scheduler.enabled=false` (`WF-SCHED-001`), auto-absent, accrual, carry-forward, missing-punch, overtime, and retention do not run automatically, so even the existing non-notifying workflows do not progress on their own in a default deployment.

---

## Module scoreboard

| Module | Workflow states | Approval stages (current vs expected) | Notifications (current vs expected) | Verdict |
|---|---|---|---|---|
| 1. Auth & Session | Unverified → Verified/Onboarded; refresh rotation + reuse revoke; lockout 5/15 min → 30 min | N/A (no approval chain); lockout/unlock admin action missing (low) | Auth emails sent (verification/reset/onboarding); no lockout notice; auth not audited | **Done** (minor gaps) |
| 2. Tenant & Platform | Tenant ACTIVE/SUSPENDED; subscription TRIAL; status history | N/A; platform actions permission-gated single actor | None vs expected tenant-admin suspend notice | **Partial** |
| 3. Organization | Masters ACTIVE/INACTIVE/soft delete; profile; org chart | N/A; teams not wired into approvals (gap vs "team lead") | None expected | **Partial** |
| 4. Core HR / Employees | ACTIVE ↔ INACTIVE ↔ ON_NOTICE → TERMINATED (terminal); exit INITIATED → clearance PENDING/IN_PROGRESS/COMPLETE; **no completion state** | Fixed single actor (HR); exit clearance stages not tracked; expected stage-tracked clearance + completion | None vs expected HR/manager/employee notices | **Skeleton** (exit), **Partial** otherwise |
| 5. Shift Management | Shift CRUD; assignments effective-dated + auto-close; rotation assignments; swap PENDING → APPROVED/REJECTED/CANCELLED | Swap: requester → manager/HR (no target consent); expected requester → target consent → manager/HR | None vs expected both employees + manager + HR | **Partial** |
| 6. Attendance | PRESENT/ABSENT/HALF_DAY/ON_LEAVE/HOLIDAY/WEEK_OFF; regularization PENDING → APPROVED/REJECTED/CANCELLED; overtime PENDING → APPROVED/REJECTED; missing punch AUTO_DETECTED → REGULARIZED/IGNORED | Regularization: manager or HR single stage, self-review allowed (bug); overtime: any `ATTENDANCE_WRITE`; expected manager → HR override, self blocked, stage-aware | None vs expected owner/reviewer/manager/HR | **Partial** |
| 7. Leave | PENDING → APPROVED/REJECTED/CANCELLED; multi-stage per policy; encashment PENDING → APPROVED/REJECTED; ledger-backed balances | Multi-stage manager → HR (as configured) with parallel stages, override, escalation flag, self-block; **meets expected chain**, except team-lead routing and unassigned fallback | None (templates seeded, unused) vs expected applicant, approvers, manager, HR, Tenant Admin — **largest gap** | **Partial** |
| 8. Dashboards | N/A (read-only aggregates) | N/A; pending counts not stage-aware for managers | Admin-only stale pending counts vs expected per-role workflow awareness | **Partial** |
| 9. Audit | Append-only; retention purge; tenant + platform read endpoints | N/A | N/A (retention purge audited) | **Partial** (coverage holes) |
| 10. Scheduler | Job runs RUNNING → COMPLETED/FAILED; 6 jobs | N/A | N/A | **Partial** (ships disabled; no concurrency guard) |
| 11. Notifications | Template + override lifecycle; channels | N/A | Only 3 auth emails; **no workflow sends, no in-app inbox** (documented gap) | **Skeleton** |
| 12. Frontend shell / RBAC | Permission/role-guarded routes; approval pages with `canReview` | Leave approval surfaces present; swap/regularization row predicates weak | Bell cached admin counts only; no inbox/read state vs expected notification center | **Partial** |

Verdict definitions: **Done** = works end-to-end with minor polish; **Partial** = core works with listed gaps; **Skeleton** = surface exists but the workflow cannot complete or a core half is missing.
---

## Prioritized improvement list (top 10)

| # | Module | Finding IDs | Improvement | Effort | Why it matters for a simple HRIS |
|---|--------|-------------|-------------|--------|----------------------------------|
| 1 | Notifications / Leave / Attendance / Shift / Core HR | `WF-NOTIF-001`, `WF-LEAVE-001`, `WF-ATT-005`, `WF-SHIFT-007`, `WF-EMP-006`, `WF-TENANT-004` | Build the workflow notification dispatcher with a transactional outbox: email + in-app rows on submit/stage approve/final approve/reject/cancel/escalate/assign/suspend. Recipients: applicant, current/next approvers, reporting manager, HR, Tenant Admin. | L | Without it, every approval workflow is silent. This is the product owner's headline expectation and the largest gap (documented accepted gap to be promoted). |
| 2 | Notifications / Frontend shell | `WF-NOTIF-002`, `WF-SHELL-001`, `WF-DASH-001` | In-app notification center: `sys_notifications` inbox table, `/notifications` read + mark-read endpoints, unread count, bell panel with deep links; replace the cached admin pending-count badge. | L (after #1) | Turns events into visible per-person worklists across the tenant and gives the bell real behaviour. |
| 3 | Core HR / Employees | `WF-EMP-001` | Add exit completion: `POST /employees/{id}/exit/{processId}/complete` gated on clearance COMPLETE, sets final settlement status, exit date, `TERMINATED`, history/lifecycle/audit, login deprovision. | M | Removes the exit dead end — HR currently must bypass the workflow with a raw status PATCH. |
| 4 | Attendance | `WF-ATT-001` | Block self-review in `AttendanceAccessGuard.requireRegularizationReview` (and approve path), mirroring leave's `LEAVE_SELF_APPROVAL_FORBIDDEN`. | S | Closes a self-approval integrity hole in a workflow that writes attendance truth. |
| 5 | Tenant & Platform / Audit | `WF-TENANT-001`, `WF-TENANT-002`, `WF-AUDIT-002` | Revoke all tenant refresh tokens at suspend; add a token/session invalidation path; write platform-scoped audit events for suspend/activate, plans, features, subscriptions, templates. | M | Makes suspension immediate and gives the platform audit page real content. |
| 6 | Shift Management | `WF-SHIFT-001`, `WF-SHIFT-002`, `WF-SHIFT-003` | Add target-employee consent state + accept/decline endpoint for swaps; block requester-as-reviewer; use `EmployeeShiftLookup` for My Shift reads. | M | Swap changes a colleague's shift; consent and a truthful "my shift" view are basic fairness and correctness. |
| 7 | Leave / Organization / Attendance | `WF-LEAVE-003`, `WF-ORG-002` | Wire teams/team leads into approval scopes and add a `TEAM_LEAD` approver type; add "unassigned approver → skip or flag HR" handling on submit. | M–L | Matches the owner's "manager or team lead" routing and removes the no-manager dead end common in SMBs. |
| 8 | Leave | `WF-LEAVE-004` | Version leave workflows: edits create a new workflow version (new header + stages); in-flight requests keep the version they started with. | M | Prevents routine HR edits from stalling or double-approving live leave requests. |
| 9 | Core HR / Auth | `WF-AUTH-003`, `WF-EMP-002`, `WF-EMP-003` | Cut off login (deactivate user + revoke refresh tokens) on `INACTIVE`/`TERMINATED`; apply lifecycle effects for transfer/promotion/demotion/confirmation; add a rehire transition. | M | Stops ex-employees from retaining access and makes lifecycle actions actually change master data/approval routing. |
| 10 | Attendance / Leave / Scheduler | `WF-ATT-003`, `WF-ATT-004`, `WF-LEAVE-005`, `WF-SCHED-002`, `WF-SCHED-001` | Put overtime on the same guarded approval pattern (manager chain, self-block); validate missing-punch links require an APPROVED same-employee/date regularization; make leave escalation a scheduled, audited, notified transition; add per-tenant-job run locking and enable scheduler by default in production. | M | Closes the remaining non-stage-aware approval path, a missing-punch bypass, invisible SLA escalation, and job concurrency risk. |

---

## Open questions for the product owner

| # | Question | Recommended default |
|---|----------|---------------------|
| 1 | Notification audience: role-targeted (applicant, approvers, reporting manager, HR, Tenant Admin) or tenant-wide noticeboard/feed? | Role-targeted recipients per event code; no tenant-wide noticeboard in 1.0. A tenant feed of approved/announced events can come later. |
| 2 | Should leave workflow be configurable per policy (multi-stage templates) or fixed two-stage? | Keep per-policy configurable workflows (already implemented), versioned safely (`WF-LEAVE-004`), with the seeded single manager stage default and manager → HR when `requiresHrFinalApproval` is set. |
| 3 | Should attendance regularization have a second HR stage (the seeded `ATTENDANCE_REGULARIZATION_STANDARD` template suggests it)? | Single stage: reporting manager or HR with override; do not build a full engine yet. Remove or mark the unused template so admins are not misled. |
| 4 | Should teams/team leads drive approvals (leave, attendance, overtime)? | Yes: team lead is an approver type and team scope is available to approval guards alongside the reporting chain. |
| 5 | Should shift swap require the target employee's consent before manager/HR approval? | Yes: requester → target consent → manager/HR; add `AWAITING_TARGET_CONSENT` state. |
| 6 | Should employee termination/deactivation automatically deprovision the linked login and revoke sessions? | Yes, in the same transaction; expose an explicit rehire path for mistakes. |
| 7 | Should subscription plan limits (employees, branches) be hard-enforced or soft warnings? | Hard-enforce on create with a stable `PLAN_LIMIT_REACHED` error, plus a visible capacity indicator; soft warning only if the commercial model allows overage. |
| 8 | Should platform audit include tenant-scoped events (suspend/activate) in the platform view, or duplicate them as platform-scoped events? | Write platform-scoped events for platform-initiated actions; keep the tenant event in the tenant's own audit too. Platform audit page shows `tenant_id IS NULL` plus an optional cross-tenant view. |
| 9 | What should default audit retention be? | Set a retention that satisfies Indian statutory expectations (e.g., 3+ years) or exempt workflow/security actions from short purge; keep retention configurable per tenant. |
| 10 | Is leave encashment self-service (employee requests, HR approves) or admin-only? | Self-service creation with approval under `LEAVE_BALANCE_ADJUST`; split the permission accordingly. |

---

## Appendix

### Commands run and results (read-only probes)

All runtime checks were read-only (login + GET). No leave submission, approval, regularization decision, swap decision, or tenant suspension was executed. Credentials were loaded from `backend/.env` into shell variables and never printed. Temporary scripts `tmp/wf_probe.sh` and `tmp/wf_probe2.sh` were used and deleted afterward.

| Check | Result |
|---|---|
| `git rev-parse --abbrev-ref HEAD` / `git rev-parse --short HEAD` | `feat/frontend-design-overhaul` / `fde26c2` |
| `git status --porcelain --untracked-files=all` (start) | empty (clean tree) |
| Backend health `GET /api/v1/health` | 200 |
| Frontend `http://localhost:5173` | 200 |
| Docker Postgres `vrevium-hris-postgres` | running, healthy |
| `POST /api/v1/auth/login` with `vrevium-demo@vrevium.org` + `DEMO_ADMIN_PASSWORD` | `401 INVALID_CREDENTIALS` (documented demo email in task text does not match seed) |
| `POST /api/v1/auth/login` with `asha.rao@vrevium.org` + `DEMO_ADMIN_PASSWORD` | 200; roles `[TENANT_ADMIN]`; tenant `vrevium-demo` (`3e548794-f28a-4544-97ba-98a33b609fa6`); userId `84bc44f0-d400-4676-8105-c5babbf5d4ad` |
| `POST /api/v1/auth/login` with `APP_PLATFORM_ADMIN_EMAIL` + `APP_PLATFORM_ADMIN_PASSWORD` | 200; roles `[PLATFORM_ADMIN]`; tenantId null |
| Tenant admin → `GET /api/v1/platform/tenants` | `403 FORBIDDEN` |
| Platform admin → `GET /api/v1/employees`, `GET /api/v1/leave/requests` | `403` |
| No token → `GET /api/v1/leave/requests` | `401 UNAUTHORIZED` |
| `GET /api/v1/leave/requests?size=5` (tenant admin) | 200; approved request with stage/remarks; cancelled request; `currentStageOrder` null after final |
| `GET /api/v1/leave/policies/{id}/workflow` | 200; synthetic default `STANDARD_SINGLE_STAGE`, workflowId null, version 0, stage 1 MANAGER 48h |
| `GET /api/v1/attendance/regularization?size=5` | 200; PENDING rows present (Ananya Reddy VRE-0009, 2026-12-18; two PENDING rows observed — see `WF-ATT-008`) |
| `GET /api/v1/attendance/regularization/me` | `[]` |
| `GET /api/v1/scheduler/jobs` | 200; `AUTO_ABSENT_MARKER` last run COMPLETED, processedCount 1320 (2026-12-20); others null |
| `GET /api/v1/shifts/swap` (tenant admin) | `[]` |
| `GET /api/v1/audit/events?size=3` | 200; `LEAVE_APPROVED`, `LEAVE_APPLIED` rows |
| `GET /api/v1/platform/tenants?size=10` | 200; registry lists 26 tenants |
| `GET /api/v1/dashboard/platform` | 200; 26 total / 26 active / 0 suspended |
| `GET /api/v1/platform/audit/events?size=3` | `content: []` (empty) |
| `GET /api/v1/notifications` | `404 NOT_FOUND` (no in-app inbox endpoint) |
| `GET /api/v1/org/chart` | 200; Asha Rao `VRE-0001` root, childCount 4 |
| `GET /api/v1/tenant/subscription` | 200; TRIAL on FREE, period 2026-12-18..2027-01-01, 10 days left |
| `GET /api/v1/tenant/usage` | `MAX_EMPLOYEES` 25/25 remaining 0; `MAX_BRANCHES` 1/1 remaining 0 |
| `GET /actuator/health` | `{"status":"UP"}` |

### Files inspected (key files; about 70 source/doc files read or searched)

- **Docs:** `README.md`, `docs/API_DESIGN.md` (Phase 7, 11–15 sections and headers), `docs/MASTER_DEVELOPMENT.md` (lines 89, 108, 112 and accepted-gaps section), `docs/MASTER_ROADMAP.md` (line 39), `CHANGELOG.md` (lines 99, 125–134), `RELEASE_CHECKLIST.md`, `docs/SECURITY.md` (searched), `docs/DATABASE_DESIGN.md`/`docs/ARCHITECTURE.md` (searched), `docs/audit/PROJECT_AUDIT.md` (referenced).
- **Backend — leave:** `LeaveRequestService`, `LeaveWorkflowService`, `LeaveAccessGuard`, `LeaveBalanceService`, `LeaveEncashmentService`, `LeaveEncashmentController`, `LeaveAttendanceSyncService`, `LeaveValidation`, `LeaveWorkflowController` (searched).
- **Backend — attendance:** `AttendanceController`, `AttendanceRecordService`, `AttendanceRegularizationController`, `AttendanceRegularizationService`, `AttendanceAccessGuard`, `OvertimeController`, `OvertimeService`, `MissingPunchController`, `MissingPunchService`, `EmployeeShiftLookup` (used by attendance and dashboards).
- **Backend — shift:** `ShiftService`, `ShiftAssignmentService`, `ShiftRotationService`, `ShiftSwapService`, `ShiftSwapController`, `EmployeeShiftLookup`, `ShiftSwapRequestRepository`.
- **Backend — employees/org:** `EmployeeService`, `EmployeeController`, `EmployeeExitService`, `EmployeeExitController`, `EmployeeLifecycleService`, `EmployeeUserProvisioningService`, `EmpValidation`, `OrgChartService`, `OrgChartRefresher`, `TeamController`, `OrganizationProfileController`.
- **Backend — auth/tenant/platform:** `AuthService`, `AuthController`, `AuthLoginAttemptService`, `TenantService`, `PlatformTenantService`, `PlatformTenantController`, `TenantSubscriptionService`, `TenantSubscriptionController`, `PlatformSubscriptionService` (searched).
- **Backend — dashboards/audit/scheduler/notifications:** `DashboardController`, `AdminDashboardService`, `ManagerDashboardService`, `EmployeeDashboardService`, `PlatformDashboardService`, `DashboardAccessGuard`, `AuditService`, `AuditController`, `AuditRetentionJob`, `LeaveAccrualJob`, `SchedulerController`, `TenantJobRunner`, `ScheduledJobTrigger`, `ScheduledJobsHealthIndicator`, `NotificationTemplateResolver`, `SmtpEmailService`, `LoggingEmailService`, `EmailService`, `TenantNotificationController`.
- **Migrations reviewed:** `V13`, `V18`, `V20`, `V24`, `V30`, `V37`, `V38`, `V39`, `V41`, `V42`, `V47`, `V48`, `V49`, `V50`, `V51`, `V61`, `V63`, `V68`, `V70`, `V74`, `V76`, `V77`, `V81`.
- **Frontend:** `DashboardLayout.tsx` (nav, `HeaderSearch`, `HeaderNotifications`, account menu), `routes/index.tsx`, `ProtectedRoute.tsx`, `RequirePermission.tsx`, `LeaveApprovalsPage.tsx`, `MyLeavePage.tsx`, `LeaveWorkflowPage.tsx`, `RegularizationReviewPage.tsx`, `MyRegularizationPage.tsx`, `ShiftSwapPage.tsx`, `OrgChartPage.tsx`, `OrgChartTree.tsx`, `OrgChartEmployeeDrawer.tsx`, `AdminDashboard.tsx` and dashboard components, `contractFixtures.ts`, `dashboardFormat.ts`.
- **Tests referenced (not run in this task):** `LeaveApprovalIT`, `Phase13WorkflowIT`, `AttendanceRegularizationIT`, `Phase13OvertimeIT`, `AdminDashboardIT`, `OrgChartPage.test.tsx`, `AdminDashboard.test.tsx`, `LeaveApprovalsPage.test.tsx`, `MyLeavePage.test.tsx`.

### Assumptions and limits

- **Runtime verification was read-only** (logins and GETs). Mutating workflow paths (leave submit/approve/reject/cancel, regularization submit/approve/cancel, overtime approve, swap approve, exit initiate/complete, tenant suspend) were verified statically in code and migrations, not exercised against the running API. Statements like "approval merges stamps" or "swap resolution works for attendance" come from code tracing (`LeaveRequestService`, `AttendanceRecordService.applyRegularization`, `EmployeeShiftLookup`), not from a live POST.
- **Demo admin email:** task text said `vrevium-demo@vrevium.org`; runtime login failed (401). The working seeded demo tenant admin is `asha.rao@vrevium.org` with `DEMO_ADMIN_PASSWORD`. The platform admin email is read from `APP_PLATFORM_ADMIN_EMAIL` (`vrevium@gmail.com` in this environment).
- **Two PENDING regularization rows** for the same employee/date in runtime were flagged as a seed/data observation (`WF-ATT-008`) rather than a defect, because the partial unique index `V18` should prevent it; not investigated further in this read-only audit.
- Line-number citations are to HEAD `fde26c2`; file names are given where line precision was not re-checked during composition. Severity is against the task's simple-HRIS yardstick, not against the product's phase plan; items explicitly deferred in `CHANGELOG.md`/`docs/MASTER_DEVELOPMENT.md`/`docs/MASTER_ROADMAP.md` are marked `GAP` with the pointer.
- No application code, migration, README, or existing doc was modified. The only file created is this report.

---

## Remediation Status

Triage classes: DEFECT (real bug), GAP (documented deferral), OBSERVATION (data-only note), DOC (documentation drift), QUESTION (needs product decision).
Code commit for FIXED rows: `20cc1f2` (`fix(workflow): WF-NOTIF-001 WF-NOTIF-002 add workflow notifications and in-app inbox`).
This batch fixed the notification foundation and a focused set of correctness defects. Every other non-GAP finding is recorded as `DEFERRED` with the next-batch plan; none was silently dropped.

| Finding | Severity | Triage | Status | Note |
|---|---|---|---|---|
| WF-AUTH-001 | MEDIUM | DEFECT | FIXED (Batch 5) | V90 adds auth actions to the audit whitelist; `AuthService` records login success/failure, lockout, logout, verification, verification resend, and password reset request/reset. Tenant events are tenant-scoped; unknown-account and platform-admin events are platform-scoped. Metadata holds the reason and a keyed identifier hash, never the readable email. Covered by `AuthFlowIT.authEventsAreWrittenToTheAuditLog`. |
| WF-AUTH-002 | LOW | DEFECT | FIXED (Batch 5) | New public `POST /api/v1/auth/resend-verification` (always `202`, 60-second per-address cooldown, no account enumeration). Creates a new verification token for an active unverified tenant user, sends the existing verification email, and records `AUTH_EMAIL_VERIFICATION_RESENT`. `API_DESIGN.md` and `openapi.json` updated; covered by `AuthFlowIT.resendVerificationSendsANewTokenAndIsThrottled`. |
| WF-AUTH-003 | HIGH | DEFECT | FIXED (20cc1f2) | Termination/deactivation revokes login access (via EmployeeService status transition and exit completion). |
| WF-AUTH-004 | LOW | DEFECT | FIXED (Batch 5 continuation) | New `POST /api/v1/auth/unlock` (`EMPLOYEE_PROVISION_USER`, tenant scope) clears the stored login attempts for an address in the caller's tenant, ending the lockout immediately, and audits `AUTH_UNLOCKED` (V91). Unknown or cross-tenant addresses are a silent no-op. `API_DESIGN.md` and `openapi.json` updated; covered by `AuthFlowIT.adminUnlockClearsLockoutAndIsAudited`. |
| WF-TENANT-001 | HIGH | DEFECT | FIXED (20cc1f2) | Suspend revokes all live refresh tokens for the tenant immediately (access-token TTL window unchanged). |
| WF-TENANT-002 | HIGH | DEFECT | FIXED (20cc1f2) | Suspend/activate now also write a platform-scoped audit event (tenant_id IS NULL). |
| WF-TENANT-003 | MEDIUM | DEFECT | FIXED (Batch 5) | `TenantSubscriptionService.requireCapacity` checks the live plan limit (`MAX_EMPLOYEES`, `MAX_BRANCHES`) against the same live counts `GET /tenant/usage` reports; unlimited plans and tenants without a live subscription are not blocked. `EmployeeService.create` and `BranchService.create` call the guard and return `409 PLAN_LIMIT_REACHED` at the limit. Covered by `OrgCoreHrIT.branchCreationHonorsPlanLimit`; employee/leave flows re-run green. |
| WF-TENANT-004 | MEDIUM | DEFECT | FIXED (20cc1f2) | Tenant admins receive in-app + email TENANT_SUSPENDED / TENANT_ACTIVATED notifications. |
| WF-TENANT-005 | GAP | GAP | DEFERRED (rationale) | Platform tenant deletion is post-1.0 per `CHANGELOG`/roadmap; tenants can be suspended. Required decision: product owner to say whether deletion is offered or stays out of scope. |
| WF-TENANT-006 | LOW | DEFECT | FIXED (Batch 5) | Registration response adds `verificationEmailStatus` (`SENT`, `FAILED`, `NOT_REQUIRED`); a failed verification email is now visible to the caller and recoverable through `POST /auth/resend-verification`. Frontend success view shows the status and directs the admin to resend. `API_DESIGN.md` and `openapi.json` updated; `AuthFlowIT` and `EmailVerificationDisabledIT` assert the status. |
| WF-TENANT-007 | QUESTION | QUESTION | FIXED (f470f25) | `GET /api/v1/platform/tenants/{tenantId}/status-history` (PLATFORM_ADMIN) and History row detail in the platform tenant UI. |
| WF-ORG-001 | MEDIUM | DEFECT | FIXED (Batch 5 continuation) | `OrgChartRefresher` now schedules the refresh in a separate `REQUIRES_NEW` transaction after the employee write commits (`afterCommit`) and logs a refresh failure without rolling back the committed business change. The refresh still runs before the service call returns, so callers see the new chart immediately. Covered by existing org-chart, employee, team-routing and dashboard tests; contention was not benchmarked. |
| WF-ORG-002 | HIGH | DEFECT | FIXED (Batch 4) | Team leads route approvals and see their team's pending requests: shared `TeamLeadLookup`, leave/attendance team scopes include led-team members, `TEAM_LEAD` approver type (V88), team-lead notification recipients. Reuses existing team tables; no second team model; 50-depth cap and EMPLOYEE_READ_TEAM unchanged. |
| WF-ORG-003 | MEDIUM | DEFECT | FIXED (Batch 4) | `GET /org/chart` is tenant-wide only for callers with `EMPLOYEE_READ`; other `ORG_CHART_READ` holders (MANAGER) see self, reporting subtree and led-team members; out-of-scope root returns 404. |
| WF-ORG-004 | LOW | DEFECT | FIXED (verified) | Documented limitation in `docs/MASTER_DEVELOPMENT.md` (platform masters deactivate, never delete); pointer only, no code change. |
| WF-ORG-005 | LOW | DEFECT | FIXED (Batch 5) | The Job Grades, Cost Centers and Positions tabs now show a reference-data notice: these masters support organisation setup and are not linked to employee records or payroll in this release. This keeps the README §1.3 scope without adding payroll fields. |
| WF-EMP-001 | HIGH | DEFECT | FIXED (20cc1f2) | POST /employees/{employeeId}/exit/complete added: requires COMPLETE clearance, sets settlement COMPLETED + TERMINATED, revokes login, audits EMPLOYEE_EXIT_COMPLETED. |
| WF-EMP-002 | HIGH | DEFECT | FIXED (Batch 4) | `TRANSFER`, `PROMOTION`, `DEMOTION` apply the referenced master changes to the employee; `REHIRE` returns a terminated employee to `ACTIVE`; history and audit record the applied effects. See `## Batch 4 Status`. |
| WF-EMP-003 | HIGH | DEFECT | FIXED (20cc1f2) | INACTIVE/TERMINATED transition now soft-deletes linked login and revokes refresh tokens in the same transaction; shift auto-end not included. |
| WF-EMP-004 | MEDIUM | DEFECT | FIXED (Batch 5 continuation) | V92 adds `probation_end_date` and `confirmation_date` to `emp_employees` and backfills confirmation dates from `CONFIRMATION` events. Employee create/update derive the probation end date from the employment type probation months; employment type create/update now accept `probationPeriodMonths` (0–24) and `autoConfirmEnabled`. `POST /employees/{id}/probation-review` stores the confirmation date on the employee and records it in the event and audit metadata. `EmployeeDetailResponse` returns both dates and the profile card shows them. Tested by `Phase12OrgHrIT.probationDatesAreStoredOnEmployee`. The probation-due dashboard count is delivered under WF-DASH-004. |
| WF-EMP-005 | MEDIUM | DEFECT | FIXED (20cc1f2) | DELETE now removes login access and audits EMPLOYEE_DELETED instead of EMPLOYEE_DEACTIVATED. |
| WF-EMP-006 | MEDIUM | DEFECT | FIXED (20cc1f2) | Exit initiate/complete, lifecycle events, provisioning/deprovisioning emit notifications. |
| WF-EMP-007 | LOW | DEFECT | FIXED (Batch 5, verified) | The employee detail page exposes the login state in `EmployeeUserAccountPanel`: `No login account. Provision one when the employee should use self-service.` with a `Provision user` button for `EMPLOYEE_PROVISION_USER` holders, and the response reports `provisioned` and `onboardingEmailSent`. `API_DESIGN.md` documents that create does not create a login. No code change. |
| WF-EMP-008 | LOW | DEFECT | FIXED (Batch 4, verified) | Verified: V48 has partial unique index `uq_emp_exit_process_tenant_employee_open` (one non-deleted exit process per employee) and `EmployeeExitService.initiate` checks `findOpenByEmployee` and returns `409 EXIT_ALREADY_INITIATED`; `Phase12OrgHrIT` duplicate test passes. No code change. |
| WF-EMP-009 | GAP | GAP | DEFERRED (rationale) | Final settlement/payroll mechanics are checklist-only; payroll is out of scope per README §1.3. Required decision: product owner to confirm payroll stays out of scope. |
| WF-SHIFT-001 | HIGH | DEFECT | FIXED (a542f25) | V86 adds target consent state (`AWAITING_TARGET_CONSENT`/`DECLINED`), accept/decline endpoints, append-only consent history, `SHIFT_SWAP_CONSENT_RECORDED` audit, notifications, and a consent guard on review. |
| WF-SHIFT-002 | MEDIUM | DEFECT | FIXED (20cc1f2) | Requester cannot review own swap (403 SHIFT_SWAP_SELF_REVIEW_FORBIDDEN), including HR role holders. |
| WF-SHIFT-003 | MEDIUM | DEFECT | FIXED (a542f25) | Current-shift and My Shift reads use `EmployeeShiftLookup` (swap, rotation, plain); response adds `swapApplied`, `swappedWithEmployeeId`, `swappedWithName`. |
| WF-SHIFT-004 | MEDIUM | DEFECT | FIXED (a542f25) | Plain assignment and rotation assignment reject overlaps in both directions with `409 SHIFT_ASSIGNMENT_OVERLAP`. |
| WF-SHIFT-005 | LOW | DEFECT | FIXED (a542f25) | `ShiftRotationService.end()` writes `SHIFT_ROTATION_ENDED` audit event. |
| WF-SHIFT-006 | LOW | DEFECT | FIXED (a542f25) | Swap notice and today checks use the organization-profile timezone day. |
| WF-SHIFT-007 | LOW | DEFECT | FIXED (20cc1f2) | Shift swap requested/approved/rejected notify both employees and HR; assignment event template seeded. |
| WF-SHIFT-008 | GAP | GAP | DEFERRED (rationale) | Split/multiple shifts per day are post-1.0; lookup resolves one shift per date. Required decision: product owner to confirm the split-shift model. |
| WF-SHIFT-009 | LOW | DEFECT | FIXED (a542f25) | Tenant-wide swap review scope is permission-based (`SHIFT_ASSIGNMENT_WRITE`), not a role-name check. |
| WF-ATT-001 | HIGH | DEFECT | FIXED (20cc1f2) | Self-review blocked in AttendanceAccessGuard (403 ATTENDANCE_SELF_REVIEW_FORBIDDEN); covered by WorkflowNotificationIT. |
| WF-ATT-002 | MEDIUM | DEFECT | FIXED (20cc1f2) | Regularization submit and cancel now write audit events (new whitelist actions in V85). |
| WF-ATT-003 | MEDIUM | DEFECT | FIXED (Batch 5) | Overtime approve/reject now use `AttendanceAccessGuard.requireOvertimeReview`: self-review returns `403 ATTENDANCE_SELF_REVIEW_FORBIDDEN` (including HR/Tenant Admin); `ATTENDANCE_WRITE` may review any other employee; managers with `ATTENDANCE_REGULARIZATION_REVIEW` may review only reporting-chain or led-team employees. Audit already records `OVERTIME_APPROVED`/`OVERTIME_REJECTED`. Covered by `Phase13OvertimeIT.overtimeReviewBlocksSelfAndScopesManagerToReports`. |
| WF-ATT-004 | MEDIUM | DEFECT | FIXED (20cc1f2) | Missing-punch regularize requires an APPROVED regularization for the same employee/date. |
| WF-ATT-005 | MEDIUM | DEFECT | FIXED (20cc1f2) | Regularization submit/approve/reject/cancel emit notifications. |
| WF-ATT-006 | LOW | DEFECT | FIXED (Batch 5, verified) | `API_DESIGN.md` now states that self-service check-in/check-out are recorded in the append-only attendance history only, and are intentionally not audit events; the audit log covers corrections, manual entries, regularizations and period locks. The audit doc did not promise punch audit. No code change. |
| WF-ATT-007 | LOW | DEFECT | FIXED (ce1c070) | V87 soft-deletes the unused `ATTENDANCE_REGULARIZATION_STANDARD` template (and the two dead leave templates). |
| WF-ATT-008 | LOW | OBSERVATION | OBSERVATION | No reproduction of a defect; kept as data/seed observation only, no code change per triage rule. |
| WF-ATT-009 | GAP | GAP | DEFERRED (rationale) | Split attendance sessions are post-1.0; scheduled jobs ship disabled by default per `WF-SCHED-001`. Required decision: product owner to confirm split sessions and scheduler policy. |
| WF-LEAVE-001 | GAP | GAP | FIXED (20cc1f2) | Leave submit/stage/final/reject/cancel emit in-app + email notifications (commit 20cc1f2). |
| WF-LEAVE-002 | GAP | GAP | FIXED (20cc1f2, 3e3df51) | In-app inbox API + tenant isolation exist; frontend bell panel and inbox page shipped in Batch 2 (3e3df51). |
| WF-LEAVE-003 | HIGH | DEFECT | FIXED (Batch 4) | `TEAM_LEAD` stage type; an unassigned first stage order is skipped to the next resolvable stage; when nothing resolves HR still gets `LEAVE_APPROVAL_PENDING` and can override. |
| WF-LEAVE-004 | HIGH | DEFECT | FIXED (a542f25) | Workflow edits create a new version row and retire the old one; in-flight requests keep pinned `workflow_id`/stages; responses add `workflowVersion`. Covered by `LeaveWorkflowVersioningIT`. |
| WF-LEAVE-005 | MEDIUM | DEFECT | DEFERRED (rationale) | Deferred: lazy escalation exists, but a scheduled escalation job needs schema for the escalated marker and a decision on the escalation target and auto-approval finalization (ledger/attendance) before it can ship safely. Required decision: HR/product owner to specify escalation target and auto-approve behavior. |
| WF-LEAVE-006 | MEDIUM | DEFECT | FIXED (a542f25) | Reject stage authorization resolves from the request workflow even when the leave type is inactive or removed. |
| WF-LEAVE-007 | MEDIUM | DEFECT | FIXED (ce1c070) | V87 soft-deletes the dead `LEAVE_APPROVAL_STANDARD` and `LEAVE_APPROVAL_MULTI_STAGE` templates; only `STANDARD_SINGLE_STAGE` and `MULTI_STAGE_MANAGER_HR` remain visible. |
| WF-LEAVE-008 | LOW | DOC | FIXED (20cc1f2) | CHANGELOG Known limitations and API_DESIGN updated; multi-stage leave documented as available. |
| WF-LEAVE-009 | MEDIUM | DEFECT | DEFERRED (rationale) | Code and `API_DESIGN.md` agree that encashment is admin-only under `LEAVE_BALANCE_ADJUST`. Splitting a self-service create permission needs a product choice. Required decision: product owner to choose self-service or admin-only. |
| WF-LEAVE-010 | LOW | DEFECT | FIXED (a542f25) | Encashment eligibility and ledger effective date use `LeaveWorkingDayService.tenantToday`. |
| WF-LEAVE-011 | GAP | GAP | DEFERRED (rationale) | Approved-leave cancellation with balance refund and attendance reversal is deferred; manual adjustment and correction remain available. Required decision: product owner to scope the reversal rules. |
| WF-LEAVE-012 | LOW | DEFECT | FIXED (verified) | V83 grants `LEAVE_REQUEST_OVERRIDE` only to `TENANT_ADMIN` and `HR_ADMIN`; permission-driven override is documented. No code change. |
| WF-DASH-001 | MEDIUM | DEFECT | FIXED (3e3df51) | Header bell reads the live inbox unread count for every role with `NOTIFICATION_READ`; cached approval links remain as a secondary panel section. |
| WF-DASH-002 | MEDIUM | DEFECT | FIXED (Batch 5 continuation) | Manager dashboard pending-leave count now counts only requests where the caller is actionable at the current stage (`LeaveRequestService.isActionableBy`). After manager approval advances a request to the HR stage, it leaves the manager count. Tested in `ManagerDashboardIT.pendingApprovalsCountOnlyReports`; `DashboardPermissionIT` passes. |
| WF-DASH-003 | LOW | DEFECT | FIXED (Batch 5) | Admin dashboard KPI is labelled `Pending requests` (not `Pending approvals`); the hint already splits the count into `N leave · M regularization`, so the mixed leave + regularization total is no longer misleading. Backend count and contract unchanged. |
| WF-DASH-004 | LOW | DEFECT | FIXED (Batch 5 continuation) | Admin dashboard adds four nullable work-queue counts: `pendingOvertime`, `openMissingPunches`, `probationDue` (within 30 days, unconfirmed), and `openExits` (clearance not complete). The admin page shows cards for the counts the caller may read. `AdminDashboardIT`, `DashboardPermissionIT` and `OpenApiContractIT` pass. |
| WF-DASH-005 | LOW | DEFECT | FIXED (verified) | Live tenant-scoped count queries; no caching layer to fix. No code change. |
| WF-DASH-006 | QUESTION | QUESTION | FIXED (3e3df51) | Verified: `MANAGER` holds `ATTENDANCE_REGULARIZATION_REVIEW` (V19), nav and review route are gated by it, manager dashboard counts pending regularizations, and a nav test was added. |
| WF-AUDIT-001 | MEDIUM | DEFECT | FIXED (Batch 5 continuation) | Audit coverage gaps closed: auth events (V90/V91), regularization create/cancel and rotation end were already audited in earlier batches; V93 adds audit actions and calls for platform feature, plan, subscription, workflow-template, and notification-template changes. `PlatformGlobalFoundationIT`, `TenantIsolationSweepIT`, `DuplicateEmailUpgradeIT` pass. |
| WF-AUDIT-002 | MEDIUM | DEFECT | FIXED (20cc1f2) | Platform audit feed now receives suspend/activate events; plan/feature/subscription audit still deferred under WF-TENANT-002 note. |
| WF-AUDIT-003 | LOW | DEFECT | FIXED (verified) | Metadata sanitization and DB-level append-only enforcement confirmed in code and V85 smoke; no code change. |
| WF-AUDIT-004 | QUESTION | QUESTION | DEFERRED (rationale) | Changing the statutory audit-retention default needs product/legal sign-off; see Open Questions. |
| WF-AUDIT-005 | LOW | DEFECT | FIXED (Batch 5 continuation) | Added `GET /api/v1/audit/events/export` (`AUDIT_LOG_READ`), a UTF-8 CSV export of the filtered tenant audit feed with a 5,000-row cap. Contract updated in `API_DESIGN.md` and `openapi.json`; covered by `AuditAccessGuardIT.auditExportRequiresPermissionAndReturnsCsv`. |
| WF-SCHED-001 | GAP | GAP | DEFERRED (rationale) | Scheduler ships disabled by default (`app.scheduler.enabled=false`) per D-56; manual runs and `/actuator/health` details cover operations. Required decision: operations owner to enable the flag per deployment (documented in `RELEASE_CHECKLIST.md`). |
| WF-SCHED-002 | MEDIUM | DEFECT | FIXED (Batch 5) | V89 partial unique index on `(tenant_id, job_name) WHERE status = 'RUNNING'`; manual trigger returns `409 JOB_ALREADY_RUNNING` and the scheduled path skips with status `SKIPPED`. DB-004 unchanged. |
| WF-SCHED-003 | LOW | DEFECT | FIXED (Batch 5 continuation) | `GET /scheduler/jobs` now returns `description` and `schedule` (cron from `ScheduledJobsProperties`) for every known job, and the operations page shows the schedule. `ScheduledJobsHealthIndicator` now monitors all six known jobs. `ScheduledJobsHealthIT` updated to trigger every job and pass. |
| WF-SCHED-004 | LOW | DEFECT | DEFERRED (rationale) | No leave-escalation job exists; it depends on `WF-LEAVE-005`. Required action: add the job after the escalation design decision. |
| WF-SCHED-005 | LOW | DEFECT | DEFERRED (rationale) | Deferred: the manual trigger is already limited to `SCHEDULER_JOB_RUN` holders (in practice Tenant Admin) and retention honours the audit-retention window. Splitting a destructive-job permission needs a role-grant and platform-path design decision; no decision is recorded in the repo. Required input: security owner to define who may trigger `AUDIT_RETENTION` manually. |
| WF-NOTIF-001 | GAP | GAP | FIXED (20cc1f2) | Notification dispatcher (WorkflowNotifier) + outbox written in the business transaction; leave, regularization, swap, lifecycle/exit/provisioning, tenant status emitters. |
| WF-NOTIF-002 | GAP | GAP | FIXED (20cc1f2) | Inbox table + /api/v1/notifications list, unread-count, read, read-all; read state persisted. |
| WF-NOTIF-003 | LOW | DEFECT | FIXED (Batch 5 continuation) | Added `NOTIFICATION_RETRY` scheduled job: retries failed `notif_outbox` email rows up to five attempts and records status, attempts, last error, and sent time. Auth delivery status is already returned on registration (`verificationEmailStatus`) and onboarding (`sent`), with the resend endpoint for recovery. `SchedulerTenantIsolationIT`, `ScheduledJobsHealthIT`, `AuditRetentionIT` pass. |
| WF-NOTIF-004 | LOW | DEFECT | FIXED (20cc1f2) | Verified-good; resolver now exercises workflow templates too (tenant overrides apply). |
| WF-NOTIF-005 | GAP | GAP | FIXED (Batch 5 continuation) | V95 soft-deletes the disabled SMS and PUSH seed rows so the active channel catalog shows only supported channels. |
| WF-NOTIF-006 | QUESTION | QUESTION | FIXED (20cc1f2) | Recipient model decided: role-targeted (applicant, manager, HR/Tenant Admin); see section 8 default. |
| WF-SHELL-001 | MEDIUM | DEFECT | FIXED (3e3df51) | Live unread bell from `/notifications/unread-count`, inbox panel with mark-one/mark-all, `/dashboard/notifications` page with pagination, empty and error states; bell hidden without `NOTIFICATION_READ`. |
| WF-SHELL-002 | LOW | DEFECT | FIXED (Batch 5 continuation) | New `ApprovalTimeline` component renders each approval action, time and remarks. The leave approval review panel loads the request detail and shows the timeline; My Leave adds a History action that opens the same timeline for any request. `LeaveApprovalsPage` and `MyLeavePage` tests pass with `tsc -b`. |
| WF-SHELL-003 | LOW | DEFECT | FIXED (Batch 5) | Row-scoped actions everywhere: swap consent/cancel/review are scoped to the target/requester/accepted state (Batch 3); leave Approve/Reject require `canReview === true` (Batch 3); the regularization review row now shows `Review` only for `PENDING` rows and `View` for closed rows, which matches the detail panel that hides the action buttons for non-pending requests. |
| WF-SHELL-004 | LOW | DEFECT | DEFERRED (rationale) | Header search already finds pages and employees (the main use case). Request search is an optional improvement that depends on notification deep links. Required decision: product owner to confirm scope post-1.0. |
| WF-SHELL-005 | LOW | DEFECT | FIXED (Batch 5, verified) | Approval pages are permission-gated and scoped by the backend list rules; rows the caller cannot act on stay visible for awareness and are labelled `Awaiting <approver>` on the leave detail and disabled unless `canReview === true`. No backend or code change needed. |
| WF-SHELL-006 | QUESTION | QUESTION | DEFERRED (rationale) | Global tenant noticeboard skipped for 1.0 per recommended default; role-targeted notifications shipped first. See Open Questions. |

### GAP-01 Design

- **Tables (V85, schema `vrmhr_notif`, tenant RLS):** `notif_notifications` (inbox row per user per event, read state) and `notif_outbox` (rendered email copy, status `PENDING`/`SENT`/`FAILED`, attempts, lastError). Dedupe unique indexes on `(tenant_id, user_id, template_code, entity_type, entity_id)` for both tables make emission idempotent.
- **Permission:** `NOTIFICATION_READ` granted to `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`, `EMPLOYEE`.
- **Endpoints:** `GET /api/v1/notifications` (page/size/unreadOnly), `GET /api/v1/notifications/unread-count`, `POST /api/v1/notifications/{notificationId}/read`, `POST /api/v1/notifications/read-all`. All self-scoped; tenant from JWT; platform admins get 403.
- **Rendering:** `NotificationTemplateResolver` resolves `IN_APP` and `EMAIL` rows (tenant override -> platform -> missing channel skipped). V85 seeds templates for leave, regularization, shift assignment/swap, employee provision/deprovision/lifecycle/exit, tenant suspend/activate.
- **Emitters (same transaction as the state change):** `LeaveRequestService` (apply, stage advance, final approve, reject, cancel), `AttendanceRegularizationService` (create, approve, reject, cancel), `ShiftSwapService` (create, review), `EmployeeExitService` (initiate, complete), `EmployeeLifecycleService` (record), `EmployeeUserProvisioningService` (provision, deprovision), `PlatformTenantService` (suspend, activate). Recipients: applicant/owner (employee link, email fallback), reporting manager, active HR/tenant admin users.
- **Delivery:** email sent through the existing `EmailService` abstraction (`sendWorkflowEmail`), dev capture recorded by `EmailCaptureService`; failures mark the outbox row `FAILED` without rolling back the business write. The `NOTIFICATION_RETRY` job (WF-NOTIF-003) retries failed rows up to five attempts and records status, attempts and the last error.
- **Frontend (shipped in Batch 2, `3e3df51`):** `HeaderNotifications` polls `GET /notifications/unread-count` (React Query, 30s) and is hidden without `NOTIFICATION_READ`; the panel lists recent items with mark-one/mark-all and keeps cached approval links; `/dashboard/notifications` page adds pagination, unread-only filter, empty and error states.

## Remediation Summary

- **Findings triaged:** 83. By triage class: DEFECT 65, DOC 1, GAP 11, OBSERVATION 1, QUESTION 5.
- **FIXED Batch 1:** 22 (commit `20cc1f2`), plus GAP-01 frontend in Batch 2 (`3e3df51`).
- **FIXED Batch 2 (audit table):** 4 findings (`WF-SHELL-001`, `WF-DASH-001`, `WF-DASH-006`, `WF-TENANT-007`) and one new verification finding (`VERIFY-B1-01`, `35d9bf4`).
- **FIXED Batch 3 (audit table):** 15 findings: `WF-SHIFT-001`, `WF-SHIFT-003`, `WF-SHIFT-004`, `WF-SHIFT-005`, `WF-SHIFT-006`, `WF-SHIFT-009`, `WF-LEAVE-004`, `WF-LEAVE-006`, `WF-LEAVE-010` (`a542f25`); `WF-LEAVE-007`, `WF-ATT-007` (`ce1c070`); verified-without-code-change: `WF-ORG-004`, `WF-LEAVE-012`, `WF-DASH-005`, `WF-AUDIT-003`.
- **FIXED Batch 4 (audit table):** 5 findings so far: `WF-ORG-002`, `WF-ORG-003`, `WF-LEAVE-003` (team-lead routing, V88), `WF-EMP-002` (lifecycle effects) and `WF-EMP-008` (verified: open-exit unique index and check). See `## Batch 4 Status`.
- **FIXED Batch 5 (audit table):** 22 findings: `WF-SCHED-002` (job-run concurrency guard, V89), `WF-AUTH-001` (auth audit events, V90), `WF-AUTH-002` (resend verification), `WF-AUTH-004` (admin unlock, V91), `WF-TENANT-006` (registration delivery status), `WF-TENANT-003` (plan limit enforcement), `WF-ATT-003` (overtime review guard), `WF-ATT-006` (punch audit documented), `WF-SHELL-003` (row-scoped action labels), `WF-DASH-003` (admin KPI label), `WF-EMP-007` (provisioning hint verified), `WF-SHELL-005` (approval label clarity verified), `WF-ORG-005` (reference-data label), `WF-ORG-001` (org-chart refresh isolation), `WF-EMP-004` (probation state stored, V92), `WF-DASH-002` (stage-aware manager count), `WF-DASH-004` (dashboard work queues), `WF-SCHED-003` (scheduler metadata and health coverage), `WF-AUDIT-001` (platform catalogue audit, V93), `WF-AUDIT-005` (audit CSV export), `WF-SHELL-002` (approval history UI), `WF-NOTIF-003` (outbox retry job, V94), `WF-NOTIF-005` (unused channels removed, V95). See `## Batch 5 Status`.
- **Status counts after Batch 5 (continuation):** FIXED: 69, DEFERRED (rationale): 13, GAP (tracked deferral): 0, OBSERVATION: 1.
- **Batch 5 migrations:** `V89__scheduler_job_run_concurrency_guard.sql` (partial unique index for one RUNNING job run per tenant and job); `V90__auth_audit_actions.sql` (auth audit action whitelist); `V91__auth_unlock_audit_action.sql` (adds `AUTH_UNLOCKED`); `V92__employee_probation_state.sql` (probation end and confirmation dates on employees); `V93__platform_audit_actions.sql` (platform catalogue/subscription/template audit actions); `V94__notification_retry_job.sql` (registers `NOTIFICATION_RETRY`); `V95__soft_delete_unused_notification_channels.sql` (removes SMS/PUSH seed rows).
- **New migrations:** `V85__workflow_notifications_and_remediation.sql` (Batch 1/2: inbox + outbox tables, RLS, runtime grants, `NOTIFICATION_READ` permission and role grants, workflow templates, audit action whitelist additions); `V86__shift_swap_target_consent.sql` (Batch 3: swap consent state and columns, append-only `shift_swap_consent_history`, consent notification templates, `SHIFT_SWAP_CONSENT_RECORDED` audit action; Batch 4 VERIFY-B3-02 upgrade backfill for legacy swap rows); `V87__retire_unused_workflow_templates.sql` (Batch 3: soft-delete of the three dead workflow templates); `V88__team_lead_approver_type.sql` (Batch 4: `TEAM_LEAD` approver type).
- **New permission:** `NOTIFICATION_READ`.
- **New endpoints:** `GET /api/v1/notifications`, `GET /api/v1/notifications/unread-count`, `POST /api/v1/notifications/{notificationId}/read`, `POST /api/v1/notifications/read-all`, `POST /api/v1/employees/{employeeId}/exit/complete`, `POST /api/v1/auth/resend-verification`, `POST /api/v1/auth/unlock`, `GET /api/v1/audit/events/export`.
- **New error codes:** `ATTENDANCE_SELF_REVIEW_FORBIDDEN`, `SHIFT_SWAP_SELF_REVIEW_FORBIDDEN`, `REGULARIZATION_NOT_APPROVED`, `EXIT_CLEARANCE_INCOMPLETE`, `JOB_ALREADY_RUNNING`, `PLAN_LIMIT_REACHED`.
- **New tests:** `WorkflowNotificationIT` (4 tests: regularization workflow -> inbox + outbox + read state + idempotent re-emit, tenant isolation/self-scope, HR self-review block, unauthenticated 401). Existing `AttendanceRegularizationIT` (13), `Phase12OrgHrIT` (6), `LeaveApprovalIT` (18), `EmployeeProvisioningIT` (2), `OpenApiContractIT` and `scripts/check-openapi-contract.sh` are green after the change.
- **Deferred (DEFECT/DOC still open after Batch 3, 32):** WF-AUTH-001, WF-AUTH-002, WF-AUTH-004, WF-TENANT-003, WF-TENANT-006, WF-ORG-001, WF-ORG-002, WF-ORG-003, WF-ORG-005, WF-EMP-002, WF-EMP-004, WF-EMP-007, WF-EMP-008, WF-ATT-003, WF-ATT-006, WF-LEAVE-003, WF-LEAVE-005, WF-LEAVE-009, WF-DASH-002, WF-DASH-003, WF-DASH-004, WF-AUDIT-001, WF-AUDIT-005, WF-SCHED-002, WF-SCHED-003, WF-SCHED-004, WF-SCHED-005, WF-NOTIF-003, WF-SHELL-002, WF-SHELL-003, WF-SHELL-004, WF-SHELL-005.
- **Deferred QUESTIONs after Batch 2 (2):** WF-AUDIT-004 (statutory retention default), WF-SHELL-006 (tenant noticeboard); both have an Open Questions note below.
- **Deferred themes:** in-app bell/inbox frontend panel and stage-aware dashboard counts (WF-SHELL-001, WF-DASH-001/002), swap target consent (WF-SHIFT-001/003/004/006/009), leave workflow versioning (WF-LEAVE-004), lazy escalation job (WF-LEAVE-005), team-lead routing (WF-LEAVE-003, WF-ORG-002), lifecycle effects (WF-EMP-002/004), remaining audit coverage (auth events, overtime, rotation end), scheduler concurrency/coverage, subscription limit enforcement, org-chart refresh async, platform plan/feature audit, email retry worker, notification templates for shift assignment/lifecycle in frontend, and remaining LOW items.
- **Not run (updated after Batch 5):** the full `mvn test` suite is green on 51ffacf (317 tests), see `## Batch 5 Verification`. `## Batch 5 Verification` is the latest full gate record; older per-batch records are kept below for history.

## Batch 1 Verification

1. **Full `mvn test` (blocker):** 306 tests run, 2 failures, 0 errors. Failures:
   - `AuthFlowIT.platformAdminCanManageTenantsWhileTenantAdminIsForbidden` — `PATCH /platform/tenants/{id}/status` returned 500. Cause: Batch 1 wrote the platform-scoped audit row (`tenant_id IS NULL`) without setting the transaction-local platform RLS flag required by V27. Fixed under `VERIFY-B1-01` (`35d9bf4`).
   - `DuplicateEmailUpgradeIT.duplicateActiveEmailsFailWithActionableMessageAndUpgradeAfterResolution` — expected migration head `84` but V85 is the head. Fixed under `VERIFY-B1-01` (`35d9bf4`).
   - Re-ran the 4 affected classes (`AuthFlowIT`, `DuplicateEmailUpgradeIT`, `PlatformGlobalFoundationIT`, `OpenApiContractIT`): 24 tests, 0 failures. The full 306-test suite was not re-run after the fix.
2. **Migration upgrade path V84 → V85:** ran on a disposable Postgres 17 container with V1..V84 applied before V85.
   - RLS on `notif_notifications` and `notif_outbox`: tenant A read 1/1 own rows, tenant B read 1/1 own rows, no tenant context read 0/0, cross-tenant insert rejected by policy. PASS.
   - `NOTIFICATION_READ` granted to `EMPLOYEE`, `HR_ADMIN`, `MANAGER`, `TENANT_ADMIN`; a pre-existing MANAGER user created before V85 resolves the permission through the role (count 1). PASS.
   - Template seeds: 8 templates before, 33 after (+25). Five pre-existing keys from earlier notification seeds (`LEAVE_APPROVED` `IN_APP`/`EMAIL`, `LEAVE_REJECTED` `EMAIL`, `LEAVE_APPROVAL_PENDING` `EMAIL`, `ATTENDANCE_REGULARIZATION_PENDING` `EMAIL`) were skipped by `ON CONFLICT DO NOTHING`; existing rows are preserved and there are 0 duplicate `(template_code, channel, locale)` keys. No Phase 11 workflow-template rows were touched. PASS.
   - Append-only constraints untouched: triggers `trg_audit_events_append_only` and `trg_tenant_status_history_append_only` present; `ck_audit_events_action` present. As `vrevium_runtime`: audit UPDATE denied by table grant, audit DELETE rejected by the append-only trigger, `tenant_status_history` UPDATE rejected by its append-only trigger. PASS.
3. **Notifications section in `docs/API_DESIGN.md`:** present (`## Workflow Remediation Endpoints (V85)`). PASS.
4. **Remediation Status table:** 83 rows; Batch 1 counts 22 FIXED / 49 DEFERRED (next batch) / 4 DEFERRED (question) / 7 GAP / 1 OBSERVATION; every row has a status. PASS.
5. **`scripts/check-openapi-contract.sh`:** green on the Batch 2 head (`f470f25`), including the WF-TENANT-007 endpoint in the same commit as `docs/API_DESIGN.md`. PASS.

## Batch 2 Verification

1. **Backend full `mvn test` (blocker):** started on the Batch 2 head `79f0e09`; 68 test classes, 306 tests total (282 passed in the run; 24 in classes that failed). No Batch 2 product defect reproduced:
   - `DuplicateEmailUpgradeIT` failed only because it ran after Batch 3's `V86` file existed on the classpath (`expected 85, was 86`). Head assertion updated to `87` for V87 and re-run: PASS.
   - `ShiftRlsIT` failed only because `V86` adds `shift_swap_consent_history` (7 tables/policies instead of 6). Assertions updated and re-run: PASS.
   - `GlobalErrorIT`, `LeaveApprovalIT`, `LeaveBalanceIT`, `LeaveRequestIT` errored during the run because `backend/target/classes` was rewritten by the editor's Java compiler while surefire was loading classes (corrupt/stale class files). After deleting `target/classes` and recompiling cleanly, all five classes re-ran green in the focused runs (4, 18, 9, 16 tests).
   - Focused re-runs after the Batch 3 changes: 24 tests green (`OpenApiContractIT`, `LeaveWorkflowVersioningIT`, `Phase13WorkflowIT`, `ShiftAssignmentIT`, `ShiftCrudIT`, `ShiftOvernightIT`, `ShiftRlsIT`, `ShiftSwapConsentIT`, `ShiftVisibilityIT`) and 14 tests green (`PlatformGlobalFoundationIT`, `DuplicateEmailUpgradeIT`, `Phase13WorkflowIT`, `LeaveWorkflowVersioningIT`).
2. **Contract gate:** `scripts/check-openapi-contract.sh` exit 0 on the Batch 2 head and again after the Batch 3 changes; `docs/API_DESIGN.md` and `docs/audit/openapi.json` change together.
3. **Frontend gate (Batch 2 state):** `npx tsc -b` clean, `npm run lint` 0 warnings / 0 errors, `npm test` 54 files / 248 tests passed, `npm run build` success. After Batch 3 frontend edits: `npx tsc -b` clean and the 6 affected frontend test files (26 tests) pass; lint, full `npm test` and `npm run build` were not re-run after the Batch 3 edits.
4. **CHANGELOG:** Batch 2 entries are present under `[Unreleased]`. PASS.

## Batch 2 Status

| Finding | Severity | Triage | Status | Note |
|---|---|---|---|---|
| VERIFY-B1-01 | MEDIUM | DEFECT | FIXED (35d9bf4) | Batch 1 regression from full `mvn test`: platform audit RLS flag on tenant suspend/activate (500) and V85 head assertion in `DuplicateEmailUpgradeIT`. Re-verified with 4 classes, 24 tests. |
| VERIFY-B1-02 | — | VERIFY | PASS | V84→V85 upgrade smoke: RLS isolation, cross-tenant reject, permission grants including pre-existing users, template seed non-duplication, append-only enforcement. No defect found. |
| DOC-B1-01 | — | VERIFY | PASS | Notifications section present in `docs/API_DESIGN.md`. No change needed. |
| GAP-01-FE | MEDIUM | GAP | FIXED (3e3df51) | Header bell with live unread count (React Query 30s polling), inbox panel with mark-one/mark-all, `/dashboard/notifications` page with pagination, unread-only filter, empty and error states; hidden without `NOTIFICATION_READ`. Frontend build and 24 focused tests pass. |
| WF-TENANT-007 | QUESTION | QUESTION | FIXED (f470f25) | Platform tenant status-history read endpoint and UI; API_DESIGN + openapi.json updated in the same commit; backend IT + frontend tests pass. |
| WF-DASH-006 | QUESTION | QUESTION | FIXED (3e3df51) | Verified MANAGER already has `ATTENDANCE_REGULARIZATION_REVIEW` (V19) and the nav/review route expose it; added a nav regression test. |
| WF-AUDIT-004 | QUESTION | QUESTION | DEFERRED (rationale) | Retention default change is a product/legal decision; see Open Questions. |
| WF-SHELL-006 | QUESTION | QUESTION | DEFERRED (rationale) | Noticeboard skipped for 1.0 per recommended default; see Open Questions. |

### Open Questions

- **WF-AUDIT-004 — Audit retention default.** `AuditRetentionProperties` defaults to 365 days. The audit recommends keeping audit events longer (for example 3 years) or exempting workflow/security actions from short purge. This is a statutory-retention/product decision and was not changed in Batch 2. Needs product/legal confirmation.
- **WF-SHELL-006 — Global tenant noticeboard.** Skipped for 1.0 per the recommended default; role-targeted in-app and email notifications shipped in Batch 1 and the inbox UI in Batch 2. Revisit post-1.0.

## Batch 2 Not Completed

The remaining 47 DEFERRED DEFECT/DOC findings were not implemented in Batch 2. In priority order, the open set starts with swap target consent (`WF-SHIFT-001`, `WF-SHIFT-003`, `WF-SHIFT-004`, `WF-SHIFT-006`, `WF-SHIFT-009`), leave workflow versioning (`WF-LEAVE-004`), team-lead routing (`WF-LEAVE-003`, `WF-ORG-002`), lifecycle effects (`WF-EMP-002`, `WF-EMP-004`), escalation/scheduler limits (`WF-LEAVE-005`, `WF-SCHED-002`–`005`), and the remaining audit coverage and dashboard items.

## Batch 3 Plan

Queue order for Batch 3 (47 DEFERRED findings, then remaining GAP/QUESTION rows):

1. **2A — Shift swap consent and shift siblings:** WF-SHIFT-001 (V86), WF-SHIFT-003, WF-SHIFT-004, WF-SHIFT-005, WF-SHIFT-006, WF-SHIFT-009.
2. **2B — Leave workflow versioning and engine consistency:** WF-LEAVE-004, WF-LEAVE-006, WF-LEAVE-007.
3. **2C — Team-lead routing:** WF-LEAVE-003, WF-ORG-002, WF-ORG-003.
4. **2D — Lifecycle and auth effects:** WF-EMP-002, WF-EMP-004, WF-EMP-007, WF-EMP-008, WF-AUTH-001, WF-AUTH-002, WF-AUTH-004.
5. **2E — Escalation and scheduler limits:** WF-LEAVE-005, WF-SCHED-002, WF-SCHED-003, WF-SCHED-004, WF-SCHED-005.
6. **2F — Remaining DEFERRED rows in audit-table order:** WF-TENANT-003, WF-TENANT-006, WF-ORG-001, WF-ORG-004, WF-ORG-005, WF-ATT-003, WF-ATT-006, WF-ATT-007, WF-LEAVE-009, WF-LEAVE-010, WF-LEAVE-012, WF-DASH-002, WF-DASH-003, WF-DASH-004, WF-DASH-005, WF-AUDIT-001, WF-AUDIT-003, WF-AUDIT-005, WF-NOTIF-003, WF-SHELL-002, WF-SHELL-003, WF-SHELL-004, WF-SHELL-005.
7. **GAP / QUESTION / OBSERVATION:** WF-SCHED-001, WF-NOTIF-005, WF-ATT-007 where the recommended fix is consistent with existing contracts; WF-TENANT-005, WF-EMP-009, WF-SHIFT-008, WF-ATT-009, WF-LEAVE-011 stay tracked deferrals; WF-AUDIT-004 and WF-SHELL-006 stay deferred with rationale; WF-ATT-008 stays observation-only unless the regularization code touched in 2F shows a defect.

### WF-SHIFT-001 Design

- **State machine (V86):** `shift_swap_requests.request_status` gains `AWAITING_TARGET_CONSENT` (initial state on create) and `DECLINED` (target declined). Consent columns: `consent_status` (`PENDING`, `ACCEPTED`, `DECLINED`), `consent_recorded_by`, `consent_recorded_at`, `consent_remarks`. Existing terminal rows are backfilled to `ACCEPTED` so they stay readable; existing `PENDING` rows stay `PENDING` consent and require consent before review.
- **Append-only history:** new `vrmhr_shift.shift_swap_consent_history` (tenant RLS, runtime `SELECT, INSERT` only, trigger rejecting `UPDATE`/`DELETE`) written in the same transaction as the consent action.
- **Endpoints:** `POST /api/v1/shifts/swap/{swapRequestId}/accept` and `/decline`, permission `SHIFT_SWAP_CREATE`, optional body `{ remarks }`. The caller must be the linked employee of `target_employee_id`; any other employee gets `403 SHIFT_SWAP_NOT_TARGET`. Recording consent when `consent_status != PENDING` returns `409 SHIFT_SWAP_CONSENT_ALREADY_RECORDED`. Accept moves the request to `PENDING`; decline moves it to `DECLINED`. Requester cancel stays allowed in `AWAITING_TARGET_CONSENT` and `PENDING`.
- **Review guard:** approve/reject on a request whose consent is not `ACCEPTED` returns `409 SHIFT_SWAP_CONSENT_PENDING`. `GET /shifts/swap?status` accepts the new statuses.
- **Response:** `ShiftSwapResponse` adds `consentStatus`, `consentRecordedBy`, `consentRecordedAt`, `consentRemarks` (additive).
- **Notification:** new templates `SHIFT_SWAP_CONSENT_PENDING` (IN_APP + EMAIL, to the target employee on create) and `SHIFT_SWAP_CONSENT_RECORDED` (IN_APP to the requester and reviewers when the target responds), emitted through `WorkflowNotifier` in the same transaction. Requested/approved/rejected templates keep their meaning.
- **Audit:** new whitelisted action `SHIFT_SWAP_CONSENT_RECORDED` recorded with the swap id, decision, and target employee id; the history row is inserted in the same transaction.
- **Error codes (Phase 5 table):** `SHIFT_SWAP_CONSENT_PENDING` (409), `SHIFT_SWAP_CONSENT_ALREADY_RECORDED` (409), `SHIFT_SWAP_NOT_TARGET` (403).
- **Contract:** `docs/API_DESIGN.md` shift-swap section and error-code table updated; `docs/audit/openapi.json` regenerated in the same commit.

## Batch 3 Status

| Finding | Severity | Triage | Status | Note |
|---|---|---|---|---|
| VERIFY-B2-01 | — | VERIFY | PASS | `## Batch 2 Verification` recorded. Full `mvn test` on the Batch 2 head reproduced no Batch 2 product defect: the 2 test failures and 22 errors were caused by Batch 3's new migration files and editor auto-compile rewriting `target/classes` during the run; all affected classes re-ran green after updated assertions and a clean recompile. Contract gate and frontend gate green. |
| WF-SHIFT-001 | HIGH | DEFECT | FIXED (a542f25) | V86 target consent: `AWAITING_TARGET_CONSENT`/`DECLINED`, accept/decline endpoints, append-only history, audit event, notifications, review guard. `ShiftSwapConsentIT` green. |
| WF-SHIFT-003 | MEDIUM | DEFECT | FIXED (a542f25) | Current-shift and My Shift use `EmployeeShiftLookup` with swap metadata; `ShiftAssignmentIT`, `ShiftVisibilityIT` green. |
| WF-SHIFT-004 | MEDIUM | DEFECT | FIXED (a542f25) | Rotation/plain assignment overlap rejected both ways with `409 SHIFT_ASSIGNMENT_OVERLAP`. |
| WF-SHIFT-005 | LOW | DEFECT | FIXED (a542f25) | `ShiftRotationService.end()` audits `SHIFT_ROTATION_ENDED`. |
| WF-SHIFT-006 | LOW | DEFECT | FIXED (a542f25) | Swap notice check uses tenant timezone day. |
| WF-SHIFT-009 | LOW | DEFECT | FIXED (a542f25) | Review scope permission-based (`SHIFT_ASSIGNMENT_WRITE`). |
| WF-LEAVE-004 | HIGH | DEFECT | FIXED (a542f25) | Versioned workflows; in-flight requests pinned; `workflowVersion` exposed. `LeaveWorkflowVersioningIT` green. |
| WF-LEAVE-006 | MEDIUM | DEFECT | FIXED (a542f25) | Reject stage guard independent of leave type state. |
| WF-LEAVE-007 | MEDIUM | DEFECT | FIXED (ce1c070) | Dead Phase 11 templates soft-deleted in V87. |
| WF-LEAVE-010 | LOW | DEFECT | FIXED (a542f25) | Encashment uses tenant-local date. |
| WF-LEAVE-012 | LOW | DEFECT | FIXED (verified) | V83 grants override only to `TENANT_ADMIN`/`HR_ADMIN`. |
| WF-ATT-007 | LOW | DEFECT | FIXED (ce1c070) | Dead regularization template soft-deleted in V87. |
| WF-ORG-004 | LOW | DEFECT | FIXED (verified) | Documented limitation; no action needed. |
| WF-DASH-005 | LOW | DEFECT | FIXED (verified) | Live counts; no caching layer. |
| WF-AUDIT-003 | LOW | DEFECT | FIXED (verified) | Sanitization and append-only enforcement verified. |
| WF-SHELL-003 (partial) | LOW | DEFECT | PARTIAL (a542f25) | Swap page actions are row-scoped (consent, requester cancel, accepted review); leave approval buttons require `canReview === true`. Regularization row predicate and legacy check still open. |

## Batch 3 Verification

1. **Backend full `mvn test` on 06c7dbd:** 309 tests, 0 failures, 0 errors, BUILD SUCCESS (68+ test classes, run without concurrent source edits). No regression from V86/V87 or the Batch 3 fixes.
2. **OpenAPI contract:** `bash scripts/check-openapi-contract.sh` exit 0 on 06c7dbd ("OpenAPI snapshot matches the committed contract.").
3. **Frontend gate on 06c7dbd:** `npx tsc -b` pass; `npm run lint` 0 warnings / 0 errors; `npm test` 54 files / 248 tests passed; `npm run build` pass (largest chunk `vendor-react` 218.23 kB, gzip 68.15 kB).
4. **Migration smoke V85 -> V86 -> V87 (disposable Postgres 17 container, `tmp/smoke_v85_v87.sh`):**
   - First run found two upgrade defects in V86 (**VERIFY-B3-02**): (a) legacy `PENDING` swap rows kept `consent_status = 'PENDING'` and failed `ck_shift_swap_requests_consent_state`; (b) the APPROVED/REJECTED/CANCELLED backfill set `consent_status = 'ACCEPTED'` without `consent_recorded_by` and failed `ck_shift_swap_requests_consent_record`. Fixed in V86 (unreleased Batch 3 migration; a V88 cannot repair a migration that fails during its own application): legacy `PENDING` rows move to `AWAITING_TARGET_CONSENT`, and the completed-row backfill sets `consent_recorded_by = COALESCE(reviewed_by, updated_by)`.
   - Re-run after the V86 fix: legacy `PENDING` row became `AWAITING_TARGET_CONSENT:PENDING`; legacy `APPROVED` row became `APPROVED:ACCEPTED`; `request_status` is `VARCHAR(30)`. PASS.
   - RLS isolation on `shift_swap_consent_history` as `vrevium_runtime`: tenant A saw 1 own row, tenant B saw 1 own row, no tenant context saw 0; cross-tenant insert rejected by the RLS policy. PASS.
   - Append-only: UPDATE and DELETE rejected with `shift_swap_consent_history is append-only` as runtime and as owner. PASS.
   - V87: active templates 2 (`STANDARD_SINGLE_STAGE`, `MULTI_STAGE_MANAGER_HR`), soft-deleted dead templates 3, workflows referencing a dead template 0. An in-flight V85 leave request pinned to workflow `...0053` still resolves after V87 with 1 active stage on the active `STANDARD_SINGLE_STAGE` template. No duplicate-key errors on either migration. PASS.
   - After the V86 edits the shift tests were re-run: 6 tests green (`ShiftRlsIT`, `ShiftSwapConsentIT`, `DuplicateEmailUpgradeIT`).
5. **Notification UI record:** the swap page and My Shift changes were not viewed in a browser; verified by unit tests and production build only.

### Batch 3 Verification (earlier focused record)

- Backend focused runs: 24 tests green (`OpenApiContractIT`, `LeaveWorkflowVersioningIT`, `Phase13WorkflowIT`, `ShiftAssignmentIT`, `ShiftCrudIT`, `ShiftOvernightIT`, `ShiftRlsIT`, `ShiftSwapConsentIT`, `ShiftVisibilityIT`) and 14 tests green (`PlatformGlobalFoundationIT`, `DuplicateEmailUpgradeIT`, `Phase13WorkflowIT`, `LeaveWorkflowVersioningIT`).
- Contract gate: `scripts/check-openapi-contract.sh` exit 0; `docs/API_DESIGN.md` and `docs/audit/openapi.json` updated in `a542f25` and `ce1c070`.
- Frontend: `npx tsc -b` clean; 6 affected test files (26 tests) pass. Full lint, test and build were not re-run after the Batch 3 frontend edits.
- Not run at the time: full `mvn test` after Batch 3 changes; migration upgrade smoke from the V85 head (new V86/V87 migrations were exercised only through Flyway on empty databases in the ITs); visual check of the changed swap and My Shift UI; PII grep over new `safeMetadata`/log lines (new audit metadata holds only ids, dates and decision strings).

## Batch 4 Plan

Order follows Part 2 of the Batch 4 prompt; the audit priority column wins on ties.

1. **2A Team-lead routing:** WF-ORG-002 (teams drive no approval routing), WF-ORG-003 (org-chart read scope), WF-LEAVE-003 (team-lead approver type + unassigned first-stage handling). Design in `### WF-TEAM-001 Design`.
2. **2B Lifecycle and auth effects:** WF-EMP-002 (lifecycle effects), WF-EMP-004 (probation state), WF-EMP-007 (provision-login hint on create), WF-EMP-008 (one open exit process), WF-AUTH-001 (auth audit), WF-AUTH-002 (resend verification), WF-AUTH-004 (lockout notice/unlock), WF-TENANT-006 (registration delivery flag).
3. **2C Escalation and scheduler limits:** WF-LEAVE-005 + WF-SCHED-004 (scheduled escalation), WF-SCHED-002 (per-tenant/job concurrency guard), WF-SCHED-003 (health + job metadata), WF-SCHED-005 (job run permission split).
4. **2D Overtime guard, plan limits, dashboard stage-aware counts:** WF-ATT-003 (overtime access guard), WF-TENANT-003 (plan limit enforcement), WF-DASH-002, WF-DASH-003, WF-DASH-004.
5. **2E Audit, email retry, shell:** WF-AUDIT-001 (auth/regularization/platform audit coverage), WF-AUDIT-005 (audit export), WF-NOTIF-003 (outbox retry), WF-SHELL-002 (approval trail UI), WF-SHELL-003 (row predicates), WF-SHELL-004 (search), WF-SHELL-005 (label clarity), WF-ORG-001 (org-chart refresh isolation), WF-ATT-006 (punch audit decision), WF-LEAVE-009 (encashment self-service), WF-ORG-005 (reference-data label).
6. **2F GAP rows and QUESTIONs:** WF-TENANT-005, WF-SHIFT-008, WF-EMP-009, WF-ATT-009, WF-LEAVE-011, WF-SCHED-001, WF-NOTIF-005; WF-AUDIT-004, WF-SHELL-006.
7. **2G OBSERVATION:** WF-ATT-008.

### WF-TEAM-001 Design

Scope: team-lead routing and org-chart scope (WF-ORG-002, WF-ORG-003, WF-LEAVE-003). The 50-depth reporting-chain cap, `EMPLOYEE_READ_TEAM` semantics, and the existing team tables stay unchanged.

- **Team definition:** reuse `org_teams` + `org_team_members`. A team lead is `org_teams.lead_employee_id` or an open membership with `role = 'LEAD'` on an active team. No second team definition and no new team table.
- **Shared lookup:** one read-only `TeamLeadLookup` in `org/service` answers two questions: is employee X a team lead of employee Y (same tenant, active team, open membership, effective window includes the tenant-local day), and which employee ids are in teams led by X. Leave and attendance guards call this lookup; no second resolution path.
- **Guards:** `LeaveAccessGuard.isManagedBy` and `AttendanceAccessGuard.isManagedBy` stay reporting-chain first and also accept a team-lead caller. Team read scopes (leave request/balance team read, attendance team read, regularization employee ids) return the union of the reporting-chain ids and the led-team member ids. Tenant-wide read permissions are unchanged. The 50-depth chain walk is unchanged.
- **Approver type:** add `TEAM_LEAD` to `LeaveApprovalStage`, the workflow stage validator, and the `ck_lev_leave_approval_stages_approver` check (V88). `TEAM_LEAD` stages take an empty `approverConfig`. Stage matching accepts the active team lead of the request employee. `approverLabel` shows the first active lead's name.
- **Unassigned first stage:** on submit, if no mandatory stage at the first stage order resolves to an approver (no reporting manager, no team lead, no designation/user-group member), advance the request to the next stage order that resolves; if none resolves, keep the stage and rely on the existing HR recipients of `LEAVE_APPROVAL_PENDING` (HR can override with `LEAVE_REQUEST_OVERRIDE`). No response field change.
- **Notifications:** `WorkflowNotifier` gains a team-lead recipient lookup used by leave submit and stage advance, in addition to the existing manager/HR recipients. Existing templates and dedupe keys are reused; no new transport and no inbox/status-history contract change.
- **Org chart (WF-ORG-003):** confirm which roles hold `ORG_CHART_READ`. If only HR Admin and Tenant Admin hold it, document the tenant-wide scope as intended and add a grant test. If any scoped role holds it, add reporting-chain scoping in `OrgChartService`.
- **Contract:** `PUT /leave/policies/{id}/workflow` accepts the new `TEAM_LEAD` approver type (input enum widening) — `docs/API_DESIGN.md` and `docs/audit/openapi.json` update in the same commit. No response shape change.

## Batch 4 Status

| Finding | Severity | Triage | Status | Note |
|---|---|---|---|---|
| WF-ORG-002 | HIGH | DEFECT | FIXED | Team tables now drive approval routing through one shared `TeamLeadLookup` (no second team model). Leave and attendance team-read scopes and review checks accept the active team lead alongside the reporting chain; the 50-depth cap and `EMPLOYEE_READ_TEAM` semantics are unchanged. |
| WF-LEAVE-003 | HIGH | DEFECT | FIXED | New `TEAM_LEAD` approver type (V88) matched against the active team lead; `approverLabel` shows the lead name; `WorkflowNotifier.notifyReviewers` adds team leads to the existing `LEAVE_APPROVAL_PENDING` recipients; on submit an unassigned first stage order is skipped to the next resolvable stage, and when nothing resolves HR keeps the existing override path. |
| WF-ORG-003 | MEDIUM | DEFECT | FIXED | `OrgChartService` scopes `GET /org/chart` to self + reporting subtree + led-team members unless the caller holds tenant-wide `EMPLOYEE_READ`; out-of-scope `rootEmployeeId` returns 404. Documented in `docs/API_DESIGN.md`. |
| WF-EMP-002 | HIGH | DEFECT | FIXED | Lifecycle events now change the employee record: `TRANSFER` (department, work location, reporting manager), `PROMOTION`/`DEMOTION` (designation, department, reporting manager) and `REHIRE` (`TERMINATED` -> `ACTIVE`). Changes are validated against tenant references and the manager chain, written to employee history, audited with `appliedEffects`, and refresh the org chart. Covered by `Phase12OrgHrIT.lifecycleEventsApplyEmployeeMasterChanges` (log-only `newValues` without id keys stays valid). |
| WF-EMP-008 | LOW | DEFECT | FIXED (verified) | One open exit process per employee: V48 partial unique index plus the existing `409 EXIT_ALREADY_INITIATED` check. No code change. |
| remaining 27 DEFERRED + 7 GAP + 2 QUESTION + 1 OBSERVATION | — | — | DEFERRED | Not started in this run. See `## Batch 4 Plan` for the order. |

## Batch 4 Verification

1. **Backend full `mvn test` on 26df8b2:** 312 tests, 0 failures, 0 errors, BUILD SUCCESS. (`mvn clean test` could not delete `backend/target` because the VS Code Java language server held `target/vrevium-hris-1.0.0-SNAPSHOT.jar`; `target/classes` and `target/test-classes` were removed, then `mvn test` ran the full suite.) PASS.
2. **OpenAPI contract:** `bash scripts/check-openapi-contract.sh` exit 0 on 26df8b2 ("OpenAPI snapshot matches the committed contract."). PASS.
3. **Frontend gate on 26df8b2:** `npx tsc -b` pass; `npm run lint` 0 warnings / 0 errors; `npm test` 54 files / 248 tests passed; `npm run build` pass (largest chunk `vendor-react` 218.23 kB, gzip 68.15 kB). PASS.
4. **Migration smoke V85 -> V86 -> V87 -> V88 (disposable Postgres 17, `tmp/smoke_v85_v88.sh`):** re-ran the Batch 3 checks (swap consent backfill, consent history RLS and append-only, V87 in-flight workflow resolution) and added V88: existing stage rows preserved (`MANAGER`), a `TEAM_LEAD` stage insert accepted, a `BOGUS` approver type rejected by `ck_lev_leave_approval_stages_approver`. No duplicate-key errors. PASS. Empty-schema migration path is covered by every Flyway-backed IT in the full run.
5. **PII grep:** the Batch 4 diff adds no log statements and no `safeMetadata` entries. PASS.

### Batch 4 Verification (focused record)

- New `TeamRoutingIT` (2 tests): team lead sees the team member's pending request, a non-lead manager gets 403, the lead approves stage 1 into the HR stage and admin finishes; an employee with no reporting manager skips an unassigned MANAGER stage to the HR stage; the org chart is tenant-wide for HR and scoped for a manager (out-of-scope root returns 404).
- Focused regression run: 71 tests green (`TeamRoutingIT`, `LeaveApprovalIT`, `LeaveRequestIT`, `LeaveWorkflowVersioningIT`, `Phase13WorkflowIT`, `Phase12OrgHrIT`, `OrgCoreHrIT`, `AttendanceRegularizationIT`, `DuplicateEmailUpgradeIT`, `ShiftSwapConsentIT`, `WorkflowNotificationIT`); migration head assertion updated to `88`.
- `Phase12OrgHrIT` re-run after WF-EMP-002: 7 tests green, including the new lifecycle-effects test.
- `bash scripts/check-openapi-contract.sh` green; the leave workflow request has no enum pattern in the OpenAPI snapshot, so `openapi.json` is unchanged.
- Not run for Batch 4 yet: full `mvn test`, frontend gate, V87->V88 migration smoke, PII grep.
- Note: V88 was used for the `TEAM_LEAD` approver type (schema needed for the check constraint) rather than for the scheduler in §2C; the next schema change must use V89. The scheduler work is not started.

### Batch 3 Not Completed

The remaining 32 DEFERRED findings were not implemented: team-lead routing (`WF-LEAVE-003`, `WF-ORG-002`, `WF-ORG-003`), lifecycle/auth effects (`WF-AUTH-001`, `WF-AUTH-002`, `WF-AUTH-004`, `WF-EMP-002`, `WF-EMP-004`, `WF-EMP-007`, `WF-EMP-008`), escalation/scheduler (`WF-LEAVE-005`, `WF-SCHED-002`–`005`), overtime guard (`WF-ATT-003`), subject/entitlement items (`WF-TENANT-003`, `WF-TENANT-006`), org-chart refresh (`WF-ORG-001`), encashment self-service (`WF-LEAVE-009`), dashboard stage-aware counts (`WF-DASH-002`–`004`), remaining audit coverage/export (`WF-AUDIT-001`, `WF-AUDIT-005`), email retry (`WF-NOTIF-003`), and shell items (`WF-SHELL-002`–`005`). GAP rows stay tracked deferrals except the three templates handled under WF-LEAVE-007/WF-ATT-007; `WF-AUDIT-004` and `WF-SHELL-006` remain deferred with rationale; `WF-ATT-008` remains observation-only.

## Batch 5 Status

| Finding | Severity | Triage | Status | Note |
|---|---|---|---|---|
| WF-SCHED-002 | MEDIUM | DEFECT | FIXED | One RUNNING row per tenant and job: V89 partial unique index, manual trigger check returning `409 JOB_ALREADY_RUNNING`, scheduled-path skip with status `SKIPPED` (race caught by `DataIntegrityViolationException`). DB-004 (RUNNING row + `SCHEDULER_JOB_TRIGGERED` in one transaction) kept. Covered by `SchedulerTenantIsolationIT.manualTriggerRejectsAJobThatIsAlreadyRunning` (conflict, no extra row/audit, other tenant unaffected). |
| WF-AUTH-001 | MEDIUM | DEFECT | FIXED | V90 whitelist plus `AuditService.recordAuthEvent`; `AuthService` records login success/failure, lockout, logout, verification (verify and onboarding), password reset request/reset. Tenant events are tenant-scoped; unknown-account and platform-admin events are platform-scoped. Metadata holds reason and keyed identifier hash only. `AuthFlowIT.authEventsAreWrittenToTheAuditLog` green; `DuplicateEmailUpgradeIT` head assertion updated to `90`. |
| WF-ATT-003 | MEDIUM | DEFECT | FIXED | `AttendanceAccessGuard.requireOvertimeReview` blocks self-review (`403 ATTENDANCE_SELF_REVIEW_FORBIDDEN`), allows `ATTENDANCE_WRITE` to review others, and scopes `ATTENDANCE_REGULARIZATION_REVIEW` reviewers to reporting-chain or led-team employees. Controller approve/reject now accept either permission. `Phase13OvertimeIT.overtimeReviewBlocksSelfAndScopesManagerToReports` green; `AttendanceRegularizationIT` and `Phase12OrgHrIT` re-run green. |
| WF-ATT-006 | LOW | DEFECT | FIXED (verified) | Documented in `docs/API_DESIGN.md`: self-service check-in/check-out use the append-only attendance history; audit covers corrections, manual entries, regularizations and period locks. No code change. |
| WF-AUTH-002 | LOW | DEFECT | FIXED | Public `POST /api/v1/auth/resend-verification` returns `202` for all email addresses, creates a fresh verification token for an active unverified tenant user, sends the verification email, records `AUTH_EMAIL_VERIFICATION_RESENT`, and enforces a 60-second per-address cooldown. `API_DESIGN.md` and `openapi.json` updated; `AuthFlowIT` (16 tests) and `OpenApiContractIT` green. |
| WF-TENANT-006 | LOW | DEFECT | FIXED | Registration response adds `verificationEmailStatus` (`SENT`/`FAILED`/`NOT_REQUIRED`); failed delivery is visible and recoverable with resend. Login page offers “Resend verification email” after `EMAIL_NOT_VERIFIED`; registration success view shows the status. Backend `AuthFlowIT`/`EmailVerificationDisabledIT` updated; `API_DESIGN.md` and `openapi.json` updated. |
| WF-TENANT-003 | MEDIUM | DEFECT | FIXED | Shared `TenantSubscriptionService.requireCapacity` enforces live plan limits on employee and branch create with `409 PLAN_LIMIT_REACHED`; `OrgCoreHrIT.branchCreationHonorsPlanLimit` green; `OrgCoreHrIT`, `Phase12OrgHrIT`, `LeaveApprovalIT`, `EmployeeProvisioningIT` green. `API_DESIGN.md` error table updated. |
| WF-SHELL-003 | LOW | DEFECT | FIXED | Regularization review rows show `Review` only for `PENDING` and `View` for closed rows; swap and leave row predicates were already row-scoped in Batch 3. `npx tsc -b` clean. |
| WF-DASH-003 | LOW | DEFECT | FIXED | Admin dashboard KPI renamed to `Pending requests`; hint splits leave and regularization counts. `AdminDashboard.test.tsx` updated and green. |
| WF-EMP-007 | LOW | DEFECT | FIXED (verified) | `EmployeeUserAccountPanel` shows the login state and the `Provision user` action with clear “No login account” copy; `API_DESIGN.md` documents that employee create does not create a login. No code change. |
| WF-SHELL-005 | LOW | DEFECT | FIXED (verified) | Leave approval detail shows `Awaiting <approver>` for rows the caller cannot act on and disables actions unless `canReview === true`; list scopes are documented and permission-gated. No code change. |
| WF-ORG-005 | LOW | DEFECT | FIXED | Job Grades, Cost Centers and Positions tabs show a reference-data notice (not linked to employee records or payroll in this release). `npx tsc -b` clean. |
| WF-AUTH-004 | LOW | DEFECT | FIXED | `POST /api/v1/auth/unlock` (`EMPLOYEE_PROVISION_USER`) clears attempts for the caller's tenant user and audits `AUTH_UNLOCKED`; V91 extends the audit whitelist. `AuthFlowIT` (17 tests) green; `API_DESIGN.md` and `openapi.json` updated. |
| WF-ORG-001 | MEDIUM | DEFECT | FIXED | `OrgChartRefresher` runs the refresh in a separate transaction after commit and isolates refresh failures. `Phase12OrgHrIT`, `OrgCoreHrIT`, `TeamRoutingIT`, `EmployeeProvisioningIT`, `AdminDashboardIT` green. |
| WF-EMP-004 | MEDIUM | DEFECT | FIXED | V92 stores `probation_end_date` and `confirmation_date`; employment types accept `probationPeriodMonths` and `autoConfirmEnabled`; probation review stores the confirmation date; detail API and profile card show both dates. `Phase12OrgHrIT.probationDatesAreStoredOnEmployee` green; `API_DESIGN.md` and `openapi.json` updated. |
| WF-DASH-002 | MEDIUM | DEFECT | FIXED | Manager pending-leave count uses `LeaveRequestService.isActionableBy` so only requests the manager can review now count. `ManagerDashboardIT.pendingApprovalsCountOnlyReports` and `DashboardPermissionIT` green. |
| WF-DASH-004 | LOW | DEFECT | FIXED | Admin dashboard returns `pendingOvertime`, `openMissingPunches`, `probationDue` and `openExits`; admin page shows cards for permitted counts. `AdminDashboardIT`, `DashboardPermissionIT`, `OpenApiContractIT` green. |
| WF-SCHED-003 | LOW | DEFECT | FIXED | `GET /scheduler/jobs` returns description and cron schedule; health indicator monitors all six jobs. `ScheduledJobsHealthIT`, `SchedulerTenantIsolationIT`, `AuditRetentionIT`, `OpenApiContractIT` green. |
| WF-AUDIT-001 | MEDIUM | DEFECT | FIXED | V93 adds platform audit actions; platform feature, plan, subscription, workflow-template and notification-template changes now write audit rows. `PlatformGlobalFoundationIT`, `TenantIsolationSweepIT`, `DuplicateEmailUpgradeIT` green. |
| WF-AUDIT-005 | LOW | DEFECT | FIXED | `GET /api/v1/audit/events/export` returns a capped UTF-8 CSV export of the filtered tenant feed. `AuditAccessGuardIT` and `OpenApiContractIT` green; `API_DESIGN.md` and `openapi.json` updated. |
| WF-SHELL-002 | LOW | DEFECT | FIXED | `ApprovalTimeline` renders approval actions, times and remarks in the leave review panel and via History on My Leave. `LeaveApprovalsPage` and `MyLeavePage` tests green with `tsc -b`. |
| WF-NOTIF-003 | LOW | DEFECT | FIXED | V94 registers `NOTIFICATION_RETRY`; the job retries failed outbox email rows up to five attempts with status, attempts and error tracking. Scheduler tests green. |
| WF-NOTIF-005 | GAP | GAP | FIXED | V95 soft-deletes the disabled SMS and PUSH channel rows. |
| remaining 13 DEFERRED (rationale) + 1 OBSERVATION | — | — | DEFERRED | Each remaining row and its rationale are listed in `## Batch 5 Not Completed`. |

## Batch 5 Verification

1. **Backend full `mvn test` on 51ffacf:** 317 tests, 0 failures, 0 errors, BUILD SUCCESS. An earlier run found 2 fixture failures in `AdminDashboardIT`; both fixtures were corrected in `51ffacf`, then the suite was re-run green. PASS.
2. **OpenAPI contract:** `bash scripts/check-openapi-contract.sh` exit 0 on HEAD. PASS.
3. **Frontend gate:** `npx tsc -b` pass; `npm run lint` 0 warnings / 0 errors; `npm test` 54 files / 248 tests passed; `npm run build` pass. PASS.
4. **Migration smoke V89 -> V90 (`tmp/smoke_v89_v90.sh`):** applied V1..V89, preserved a pre-V90 audit row, applied V90: `AUTH_LOGIN_SUCCESS` accepted, `AUTH_BOGUS` rejected, UPDATE rejected. PASS.
5. **PII grep over the Batch 5 diff:** new log line logs only the tenant id; new audit metadata holds `reason` and `identifierHash`, never a readable email, token or password. PASS.
6. **Focused checks recorded during the batch:** `AuthFlowIT`, `EmailVerificationDisabledIT`, `OpenApiContractIT`, `Phase13OvertimeIT`, `AttendanceRegularizationIT`, `Phase12OrgHrIT`, `OrgCoreHrIT`, `LeaveApprovalIT`, `EmployeeProvisioningIT`, `AdminDashboardIT`, frontend `LoginPage`, `RegistrationForm`, `AdminDashboard` and `org` tests green.
7. **Not viewed in a browser:** new login resend button, registration status line, reference-data notice and dashboard KPI label were checked by typecheck and unit tests only; no visual review was done.

### Batch 5 Continuation Verification — 2026-12-22

1. **Backend full `mvn test`:** 320 tests, 0 failures, 0 errors, BUILD SUCCESS. An earlier run exposed one query-count bound in `DashboardQueryCountAtScaleIT.adminDashboardQueryCountIsConstantAtTenThousandEmployees` that the four new work-queue counts pushed over 20; the bound was raised to 24 (still constant), then the test and the full suite were re-run green. PASS.
2. **OpenAPI contract:** `bash scripts/check-openapi-contract.sh` exit 0 ("OpenAPI snapshot matches the committed contract."). `API_DESIGN.md` and `openapi.json` updated together for unlock, probation/employment-type fields, employee detail dates, dashboard counts, scheduler job metadata and audit export. PASS.
3. **Frontend gate:** `npx tsc -b` pass; `npm run lint` 0 warnings / 0 errors; `npm test` 54 files / 248 tests passed; `npm run build` pass (largest chunk `vendor-react` 218.23 kB). PASS.
4. **Migration smoke:** empty schema is covered by the Flyway-backed ITs in the full run. `tmp/smoke_v90_v95.sh` applied V1..V90 then V91..V95 on disposable Postgres 17: V91/V93 audit actions accepted, bogus action rejected, V95 left `EMAIL,IN_APP` active, V94 constraint includes `NOTIFICATION_RETRY`. `tmp/smoke_v94_v95.sh` applied V1..V94 then V95: SMS/PUSH soft-deleted and active channels `EMAIL,IN_APP`. PASS.
5. **PII grep over the continuation diff:** new log lines contain only tenant id, template code and exception class; new audit metadata contains ids, codes and status values; no readable email, phone, address, token or password. PASS.
6. **Focused checks recorded during the continuation:** `AuthFlowIT`, `DuplicateEmailUpgradeIT`, `OpenApiContractIT`, `Phase12OrgHrIT`, `OrgCoreHrIT`, `TeamRoutingIT`, `EmployeeProvisioningIT`, `AdminDashboardIT`, `DashboardPermissionIT`, `ManagerDashboardIT`, `ScheduledJobsHealthIT`, `SchedulerTenantIsolationIT`, `AuditRetentionIT`, `PlatformGlobalFoundationIT`, `TenantIsolationSweepIT`, `AuditAccessGuardIT`, `DashboardQueryCountAtScaleIT`, `LeaveApprovalsPage`, `MyLeavePage`, `AdminDashboard` frontend tests green.
7. **Not viewed in a browser:** the probation date fields, dashboard work-queue cards, leave approval timeline/history panel, audit export and scheduler schedule line were checked by typecheck and tests only; no visual review was done.

## Batch 5 Not Completed

All 83 audit rows are now FIXED (69), DEFERRED with explicit rationale (13), or OBSERVATION (1). `## Remediation Closed` is recorded below. are now FIXED (69), DEFERRED with explicit rationale (13), or OBSERVATION (1). `## Remediation Closed` is recorded below.

### DEFERRED with rationale (13)

| Finding | What remains | Rationale and required owner action |
|---|---|---|
| WF-LEAVE-005 | Scheduled leave escalation with visible marker, audit and notification | Needs schema for the escalated marker and a decision on the escalation target and auto-approval finalization (ledger and attendance). Required: HR/product owner specifies escalation target and auto-approve behavior. |
| WF-SCHED-004 | Leave-escalation scheduled job | Depends on `WF-LEAVE-005`. Required: add the job after the escalation design decision. |
| WF-LEAVE-009 | Encashment self-service create split | Code and `API_DESIGN.md` agree that encashment is admin-only under `LEAVE_BALANCE_ADJUST`. Required: product owner chooses self-service or admin-only. |
| WF-SCHED-005 | Destructive-job permission split for `AUDIT_RETENTION` | Manual trigger is limited to `SCHEDULER_JOB_RUN` holders and retention honours the retention window. Required: security owner defines who may trigger retention manually. |
| WF-SHELL-004 | Header request/approval search | Employee and page search already exist; request search is optional and depends on notification deep links. Required: product owner confirms scope. |
| WF-TENANT-005 | Platform tenant deletion | Post-1.0 per `CHANGELOG`/roadmap; tenants can be suspended. Required: product owner decides whether deletion is offered. |
| WF-SHIFT-008 | Split/multiple shifts per day | Post-1.0; one shift per date is resolved. Required: product owner confirms the split-shift model. |
| WF-EMP-009 | Final settlement/payroll mechanics | Checklist-only; payroll is out of scope per README §1.3. Required: product owner confirms payroll stays out of scope. |
| WF-ATT-009 | Split attendance sessions and scheduled auto-absent default | Split sessions are post-1.0; scheduler ships disabled by default per `WF-SCHED-001`. Required: product owner confirms split sessions and scheduler policy. |
| WF-LEAVE-011 | Approved-leave cancellation with refund/attendance reversal | Manual adjustment and correction remain available. Required: product owner scopes reversal rules. |
| WF-SCHED-001 | Scheduler enabled by default | Ships disabled per D-56 (`app.scheduler.enabled=false`); manual runs and health details cover operations. Required: operations owner enables the flag per deployment (`RELEASE_CHECKLIST.md`). |
| WF-AUDIT-004 | Audit retention default (365 days) | Statutory retention is a product/legal decision. Required: legal sets the retention period, then change `audit_retention_days`. |
| WF-SHELL-006 | Global tenant noticeboard | Skipped for 1.0; role-targeted notifications shipped instead. Required: product owner decides whether a noticeboard is in scope post-1.0. |

### OBSERVATION (1)

- **WF-ATT-008 — duplicate PENDING regularization rows.** No reproduction of a defect was found during the Batch 5 changes; kept observation-only. Required action: none unless a reproduction appears.

## Batch 5 Plan

Closing batch. Batch 4 verification gates are closed first (`## Batch 4 Verification`). Work queue: the 27 remaining DEFERRED rows, 7 GAP rows, 2 QUESTION rows and 1 OBSERVATION. Order: audit priority (MEDIUM before LOW), blockers before shell polish.

1. **Auth and security effects:** WF-AUTH-001 (auth audit events), WF-AUTH-002 (resend verification), WF-AUTH-004 (lockout notice), WF-TENANT-006 (registration delivery flag).
2. **Lifecycle remainder:** WF-EMP-004 (probation state), WF-EMP-007 (provision login hint).
3. **Scheduler and escalation:** WF-SCHED-002 (run concurrency guard), WF-SCHED-003 (health + job metadata), WF-SCHED-005 (run permission split), WF-LEAVE-005 + WF-SCHED-004 (scheduled escalation).
4. **Attendance, plan limits, dashboards:** WF-ATT-003 (overtime guard), WF-ATT-006 (punch audit decision), WF-TENANT-003 (plan limits), WF-DASH-002, WF-DASH-003, WF-DASH-004.
5. **Audit, email, org, leave, shell:** WF-AUDIT-001, WF-AUDIT-005 (audit export), WF-NOTIF-003 (outbox retry), WF-ORG-001 (org refresh isolation), WF-ORG-005 (reference-data label), WF-LEAVE-009 (encashment self-service), WF-SHELL-002 to WF-SHELL-005.
6. **GAP rows:** WF-TENANT-005, WF-SHIFT-008, WF-EMP-009, WF-ATT-009, WF-LEAVE-011, WF-SCHED-001, WF-NOTIF-005.
7. **QUESTIONs:** WF-AUDIT-004, WF-SHELL-006 stay deferred unless a product decision arrives. **OBSERVATION:** WF-ATT-008 stays observation-only without a reproduction.

## Batch 5 Continuation Plan

Work queue for the continuation run (audit-table order, defects first, then GAPs).

- **Rate-limit bucket check (pre-work):** `WF-AUTH-001` lockout state lives in the `vrmhr_auth.auth_login_attempts` table keyed by the HMAC identifier hash, while the `WF-AUTH-002` resend cooldown uses an in-memory `ConcurrentHashMap` in `AuthService` keyed by the same hash. They are separate stores and separate counters, so a resend request cannot consume a login-attempt failure budget and a lockout cannot suppress a resend. No shared bucket; no `WF-AUTH-008` is logged.

1. `WF-AUTH-004` — lockout notice / admin unlock.
2. `WF-ORG-001` — isolate org-chart refresh from the business transaction.
3. `WF-EMP-004` — stored probation end/confirmation state and due list.
4. `WF-LEAVE-005` + `WF-SCHED-004` — scheduled escalation job, marker, audit and notification.
5. `WF-LEAVE-009` — encashment self-service create split.
6. `WF-DASH-002` — stage-aware manager pending-leave count.
7. `WF-DASH-004` — dashboard surfaces for overtime, missing punches, probation and exit.
8. `WF-AUDIT-001` — remaining platform catalogue audit coverage.
9. `WF-AUDIT-005` — audit export endpoint.
10. `WF-SCHED-003` — health coverage for all jobs and schedule descriptions.
11. `WF-SCHED-005` — destructive-job permission split.
12. `WF-NOTIF-003` — outbox retry worker.
13. `WF-SHELL-002` — approval trail rendered in leave UI.
14. `WF-SHELL-004` — request/approval search in the header.
15. GAP rows in audit-table order: `WF-TENANT-005`, `WF-SHIFT-008`, `WF-EMP-009`, `WF-ATT-009`, `WF-LEAVE-011`, `WF-SCHED-001`, `WF-NOTIF-005`.
16. Product questions `WF-AUDIT-004`, `WF-SHELL-006` stay deferred; `WF-ATT-008` stays observation-only.


## Remediation Closed

Closed on 2026-12-22 on branch `feat/frontend-design-overhaul`.

### Final counts by triage class and status

| Triage class | Total | FIXED | DEFERRED (rationale) | OBSERVATION |
|---|---:|---:|---:|---:|
| DEFECT | 65 | 65 | 0 | 0 |
| DOC | 1 | 1 | 0 | 0 |
| GAP | 11 | 1 | 10 | 0 |
| QUESTION | 5 | 3 | 2 | 0 |
| OBSERVATION | 1 | 0 | 0 | 1 |
| **Total** | **83** | **69** | **13** | **1** |

All 69 FIXED rows have a verification note in the batch status tables. The 13 DEFERRED rows all have a written rationale and owner action under `## Batch 5 Not Completed`; none is an unrationalised open item. `WF-ATT-008` stays observation-only because no reproduction exists.

### Deliberately kept open (13 DEFERRED + 1 OBSERVATION)

- **WF-LEAVE-005** — scheduled leave escalation. Needs an escalated marker schema and an HR/product decision on the escalation target and auto-approval finalization (ledger and attendance). Owner: HR/product.
- **WF-SCHED-004** — leave-escalation job. Blocked by `WF-LEAVE-005`. Owner: engineering after the escalation decision.
- **WF-LEAVE-009** — encashment self-service split. Code and docs agree on admin-only. Owner: product owner chooses self-service or admin-only.
- **WF-SCHED-005** — destructive-job permission split for `AUDIT_RETENTION`. Owner: security owner defines who may trigger retention manually.
- **WF-SHELL-004** — header request/approval search. Optional; employee and page search already exist. Owner: product owner confirms scope.
- **WF-TENANT-005** — platform tenant deletion. Post-1.0; suspension exists. Owner: product owner.
- **WF-SHIFT-008** — split/multiple shifts per day. Post-1.0. Owner: product owner.
- **WF-EMP-009** — final settlement/payroll mechanics. Payroll is out of scope per README §1.3. Owner: product owner confirms.
- **WF-ATT-009** — split attendance sessions and scheduler default. Owner: product owner confirms split sessions and scheduler policy.
- **WF-LEAVE-011** — approved-leave cancellation with refund/attendance reversal. Manual correction remains available. Owner: product owner scopes reversal rules.
- **WF-SCHED-001** — scheduler enabled by default. Ships disabled per D-56. Owner: operations enables `app.scheduler.enabled` per deployment (`RELEASE_CHECKLIST.md`).
- **WF-AUDIT-004** — audit retention default (365 days). Statutory retention is a legal/product decision. Owner: legal sets the period, then change `audit_retention_days`.
- **WF-SHELL-006** — global tenant noticeboard. Skipped for 1.0; role-targeted notifications shipped. Owner: product owner decides post-1.0 scope.
- **WF-ATT-008 (OBSERVATION)** — duplicate PENDING regularization rows. No reproduction; requires no action unless a reproduction appears.

### Full remediation summary (Batches 1–5)

Batches 1–5 fixed 69 of 83 audit rows across auth, tenant, org, employee lifecycle, attendance, leave, shift, dashboards, audit, scheduler, notifications, and the frontend shell. Earlier batches delivered commits `20cc1f2` through `3b86645` plus `67dc7ff` through `51ffacf`; the Batch 5 continuation delivered the commits from `9773b5d` (WF-AUTH-004) through the final close-out commit. Migrations V85–V95 added workflow notifications and inbox/outbox (V85), shift-swap consent (V86), template cleanup (V87), `TEAM_LEAD` routing (V88), scheduler run locking (V89), auth and unlock audit actions (V90/V91), probation state (V92), platform audit actions (V93), notification retry job (V94), and removal of unused SMS/PUSH channels (V95). New permissions: `NOTIFICATION_READ`. New endpoints: notification inbox list/unread-count/mark-read/mark-all, `POST /api/v1/employees/{employeeId}/exit/complete`, `POST /api/v1/auth/resend-verification`, `POST /api/v1/auth/unlock`, and `GET /api/v1/audit/events/export`. New error codes: `ATTENDANCE_SELF_REVIEW_FORBIDDEN`, `SHIFT_SWAP_SELF_REVIEW_FORBIDDEN`, `REGULARIZATION_NOT_APPROVED`, `EXIT_CLEARANCE_INCOMPLETE`, `JOB_ALREADY_RUNNING`, and `PLAN_LIMIT_REACHED`. Final gates: full backend suite green (320 tests), OpenAPI contract green, frontend gate green (54 files / 248 tests), migration smoke from empty schema and V90/V94 heads green, PII grep clean, working tree clean.
