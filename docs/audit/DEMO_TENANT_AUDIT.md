# VREVIUM HRIS — Demo Tenant Full-Stack Audit

| Field | Value |
|---|---|
| Audit date | 2026-12-13 |
| Branch | `feat/frontend-design-overhaul` |
| Audit-start HEAD | `453d558` (`fix(phase-16): full-stack audit, fix auto-provisioning edge cases, and enforce system-wide integration`) |
| Source of truth | [`README.md`](../../README.md) |
| Scope | Clean-slate database reset, automatic `vrevium-demo` provisioning, Tenant Admin self-service journey, onboarding/admin gaps, API/DB/RLS defects, and README conformance |
| Demo tenant | `0aaeabd1-35f7-4d3e-bbf5-e5b80a528ccf` (`vrevium-demo`) |
| Demo admin user | `23ec1d41-65b3-4966-9539-40d5d776be4e` (`vrevium-demo@vrevium.org`) |
| Demo admin employee | `VRE-0001` (`d4ca470b-7545-4e48-9620-03bff104edac`) |
| Method | Runtime verification against the real PostgreSQL stack, Spring Boot API and React UI; code inspection for root cause; repeat clean-volume runs for idempotency |

> The demo tenant is created by the non-production `DemoTenantSeeder` and completed by
> `DemoTenantBaselineProvisioner`. The audit was performed after deleting the database
> volume with `docker compose down -v`, not by editing a pre-populated database.

---

## 1. Executive summary

The requested demo journey is **operational on a clean database**:

1. Flyway applies 80 migrations (schema version 78) and the backend starts healthy.
2. `DemoTenantSeeder` registers `vrevium-demo` through the production
   `TenantService.registerTenant` path.
3. The linked `VRE-0001` employee is verified through `tenant_user_id`.
4. The baseline provisioner creates the branch, work location, departments,
   designations, team, shift assignment and leave balances, and applies a two-day
   pending leave request.
5. The Tenant Admin logs in and reaches My Profile, My Attendance and My Leave
   without the “Contact HR” or “employee not linked” state.
6. A second startup does not duplicate any baseline record.

The audit also found and fixed three defects that directly affected the tenant
master-data and onboarding experience, and identified four important open gaps,
including one critical authentication issue.

### 1.1 Finding summary

| ID | Severity | Area | Status | Headline |
|---|---|---|---|---|
| AUD-01 | **Critical** | Security / IAM | Open | Tenant-admin email is not globally unique; a second tenant can register the same admin email and its administrator can never log in. |
| AUD-02 | **High** | Security / Auth | Open | Email verification is emitted but never enforced; an unverified tenant administrator receives a full session. |
| AUD-03 | **High** | Leave / UX | Open (mitigated for demo) | A sole Tenant Admin cannot approve their own leave and has no manager/delegate, so the demo request stays `PENDING` forever. |
| AUD-04 | **High** | Onboarding | Open (mitigated for demo) | A generic new tenant gets an admin employee with no department, designation, work location or shift, and no leave balances; the first shift assignment fails with `WORK_LOCATION_MISMATCH`. |
| AUD-05 | **Medium** | Backend / API | **Fixed** | Filtered searches for nine master-data endpoints returned HTTP 500 because of an untyped `:q is null` HQL predicate. |
| AUD-06 | **Medium** | Backend / API | **Fixed** | Unknown API routes returned HTTP 500 instead of HTTP 404. |
| AUD-07 | **Medium** | Onboarding | **Fixed** | Registration accepted a business email and contact number but dropped both from the organization profile and the admin employee. |
| AUD-08 | **Medium** | UX | Open | Leave Approvals lets a sole admin select and submit their own request; the API correctly returns 403, but only after the action. |
| AUD-09 | **Medium** | Data consistency | Open | Creating a team with a `leadEmployeeId` does not create a team-member row for that lead; a second membership call is required. |
| AUD-10 | **Low** | Environment | Open | README specifies Node 22; the verified environment is Node 26.7.0. |
| AUD-11 | **Low** | Demo tooling | Accepted | The baseline provisioner uses `PageRequest.of(0, 1000)` instead of dedicated find-by-code repository methods. |
| AUD-12 | **Info** | Demo tooling | Accepted | The demo seeder intentionally enforces `Asia/Kolkata` on every startup and only fills missing admin profile fields. |

### 1.2 Readiness snapshot

| Area | Assessment |
|---|---|
| Clean-slate demo provisioning | **Pass** — one startup creates the complete demo tenant; restart is idempotent. |
| Tenant Admin self-service | **Pass** — profile, attendance punches, leave balances, pending leave, dashboard. |
| Tenant isolation / RLS | **Pass** — `ENABLE` + `FORCE` RLS on tenant tables; random tenant context returns zero rows; cross-tenant object reads return 404. |
| Onboarding correctness | **Partial** — demo is turnkey; generic tenants still need a guided completion step. |
| Authentication edge cases | **Fail (open)** — duplicate email and unverified-email login need product decisions/fixes. |
| Leave workflow completeness | **Partial** — self-service apply works; sole-admin approval has no valid approver. |

---

## 2. Environment and method

### 2.1 Toolchain

| Tool | Verified version |
|---|---|
| Java | OpenJDK 21.0.12.1 LTS |
| Maven | 3.9.9 |
| Node.js | v26.7.0 |
| npm | 11.19.0 |
| PostgreSQL | 17 (container `vrevium-hris-postgres`) |

The README specifies Node 22. The stack runs on Node 26, but this remains an
environment drift risk for a future clean machine or CI image.

### 2.2 Runtime topology

- Backend: `http://localhost:8080/api/v1`, Spring Boot, schema-per-module PostgreSQL.
- Frontend: `http://localhost:5173`, Vite + React.
- Database owner: `vrevium_app` (Flyway).
- Application runtime role: `vrevium_runtime` (`NOSUPERUSER NOBYPASSRLS`).
- Flyway: 80 migrations, current schema version **78**.

### 2.3 Verification method

1. Stop the stack and remove the PostgreSQL volume.
2. Start the stack with `scripts/vrm-hris-start.ps1 -NoMenu -Action start-all`.
3. Inspect `tmp/logs/backend.log` for seeder and baseline events.
4. Query the database directly for tenant, user, employee, RLS and baseline rows.
5. Exercise the API as the demo administrator with a real access token.
6. Exercise the UI with Playwright (Chromium) and retain screenshots under
   `docs/assets/demo-tenant-audit/`.
7. Repeat startup without deleting the volume to prove idempotency.
8. Run backend and frontend gates.

---

## 3. Phase 1 — Clean environment reset

The previous database container and named volume were removed. On restart:

```text
[vrm][migrate] [INFO] [flyway] Migrations applied: 80
[vrm][migrate] [INFO] [flyway] Current schema version: 78
[vrm][api] [INFO] Health check passed.
```

Verified endpoints:

| Check | Result |
|---|---|
| `GET /api/v1/health` | 200 |
| `GET /actuator/health` | 200 |
| Flyway schema | V78 |
| Runtime role | `vrevium_runtime` |
| Tenant tables RLS | `ENABLE` + `FORCE` |

Evidence for the RLS check:

```text
without tenant context:              employees = 0, departments = 0
with demo tenant context:            employees = 1, departments = 4
with random (all-zero) tenant id:    employees = 0
```

This confirms that the runtime connection does not bypass row-level security.

---

## 4. Phase 2 — Automatic demo tenant provisioning

### 4.1 Components

| Component | Responsibility |
|---|---|
| `com.vrevium.hris.config.DemoTenantSeeder` | Non-production `ApplicationRunner`; checks the demo slug, calls `TenantService.registerTenant` when missing, verifies the linked admin employee, then invokes the baseline provisioner. |
| `com.vrevium.hris.config.DemoTenantBaselineProvisioner` | Idempotently completes organization timezone, branch, work location, departments, designations, admin profile fields, team/lead, shift/assignment, leave balances and a sample pending leave request. |
| `TenantService.registerTenant` | Existing production registration transaction: tenant, org profile, attendance policy, HR masters, trial subscription, status history, tenant admin user/role and linked admin employee. |
| `TenantRepository.findBySlugIgnoreCase` | Slug lookup used by the seeder. |

### 4.2 Guards

```java
@Profile("!prod")
@ConditionalOnProperty(
        name = "app.demo.seed-enabled",
        havingValue = "true",
        matchIfMissing = true)
@Order(100)
public class DemoTenantSeeder implements ApplicationRunner
```

- `application.yml`: `app.demo.seed-enabled: ${DEMO_SEED_ENABLED:true}`.
- `application-prod.yml`: `app.demo.seed-enabled: false`.
- `backend/pom.xml` Surefire: `app.demo.seed-enabled=false` so integration
  tests create their own tenants and never inherit the demo tenant.
- `@Profile("!prod")` is the primary guard; the property is defence in depth.

### 4.3 Idempotency strategy

Every baseline step is a read-then-create operation:

| Step | Idempotency key / check |
|---|---|
| Timezone | Compare current organization timezone to `Asia/Kolkata`. |
| Branch | Find active branch by normalized code `PUNE-HQ`. |
| Work location | Find active location by code `PUNE-F1` under the branch. |
| Departments | Find each of `ENG`, `HR`, `SALES`, `MKT` by code. |
| Designations | Find each of `SWE`, `HRM`, `SALES-EXEC`, `MKT-SPEC` by code. |
| Admin profile | Only fill missing contact/department/designation/work location. |
| Team | Find active team by code `ENG-CORE`. |
| Team lead | Check for an open `LEAD` membership; if another open membership exists, log a warning and do not duplicate. |
| Shift | Find active shift by code `GEN`. |
| Shift assignment | Check `findCurrent(employeeId, today)` before assigning. |
| Leave balances | `LeaveBalanceService.initialize(year, principal)` is naturally idempotent. |
| Sample leave | Skip when the employee already has any leave request. |

All service calls run under a temporary `SecurityContext` containing an
`AuthenticatedUser` for the demo admin. This means validation, audit rows,
history rows and tenant-scoped transactions behave as they do through the HTTP
API rather than as raw SQL inserts.

### 4.4 First-run evidence

```text
Demo tenant 'vrevium-demo' is missing; provisioning through TenantService.registerTenant
Demo tenant provisioned: tenantId=0aaeabd1-35f7-4d3e-bbf5-e5b80a528ccf, adminUserId=23ec1d41-65b3-4966-9539-40d5d776be4e, slug=vrevium-demo
Demo administrator employee verified: code=VRE-0001, tenantUserId=23ec1d41-65b3-4966-9539-40d5d776be4e
Demo baseline: created branch PUNE-HQ
Demo baseline: created work location PUNE-F1
Demo baseline: created department Engineering
Demo baseline: created department Human Resources
Demo baseline: created department Sales
Demo baseline: created department Marketing
Demo baseline: created designation Software Engineer
Demo baseline: created designation HR Manager
Demo baseline: created designation Sales Executive
Demo baseline: created designation Marketing Specialist
Demo baseline: completed administrator employee profile for VRE-0001
Demo baseline: created team Engineering Core
Demo baseline: added administrator as LEAD of team Engineering Core
Demo baseline: created shift General Shift
Demo baseline: assigned General Shift to administrator
Demo baseline: initialized 8 leave balances for 2026
Demo baseline: applied sample casual leave 2026-12-14 to 2026-12-15
Demo baseline is ready for tenant __TENANT_ID__ (branch=PUNE-HQ, location=PUNE-F1, shift=GEN)
```

### 4.5 Second-run evidence

A restart with the volume retained logged:

```text
Demo tenant 'vrevium-demo' already exists (tenantId=0aaeabd1-35f7-4d3e-bbf5-e5b80a528ccf); verifying baseline
Demo administrator employee verified: code=VRE-0001, tenantUserId=23ec1d41-65b3-4966-9539-40d5d776be4e
Demo baseline is ready for tenant 0aaeabd1-35f7-4d3e-bbf5-e5b80a528ccf (branch=PUNE-HQ, location=PUNE-F1, shift=GEN)
```

Database counts after the restart:

| Record | Count |
|---|---:|
| Branches | 1 |
| Work locations | 1 |
| Departments | 4 |
| Designations | 4 |
| Teams | 1 |
| Team members | 1 |
| Shifts | 1 |
| Shift assignments | 1 |
| Leave balances | 8 |
| Leave requests | 1 |

No duplicate was created.

---

## 5. Phase 3 — Demo baseline and Tenant Admin journey

### 5.1 Tenant data

| Item | Value |
|---|---|
| Company | `Vrevium Demo` |
| Slug | `vrevium-demo` |
| Admin email | `vrevium-demo@vrevium.org` |
| Admin password | `Forbidden@321!` |
| Admin name | `Demo Admin` |
| Admin contact | `+91 99999 99999` |
| Timezone | `Asia/Kolkata` |
| Branch | `Pune HQ` (`PUNE-HQ`) |
| Work location | `Pune Office Floor 1` (`PUNE-F1`) |
| Departments | Engineering (`ENG`), Human Resources (`HR`), Sales (`SALES`), Marketing (`MKT`) |
| Designations | Software Engineer (`SWE`), HR Manager (`HRM`), Sales Executive (`SALES-EXEC`), Marketing Specialist (`MKT-SPEC`) |
| Team | `Engineering Core` (`ENG-CORE`), admin as `LEAD` |
| Shift | `General Shift` (`GEN`), 09:00–18:00, Mon–Fri, assigned from today |
| Admin employee | `VRE-0001`, Engineering, Software Engineer, Pune Office Floor 1 |
| Leave types | 10 seeded types: Bereavement, Casual, Compensatory Off, Earned, Marriage, Maternity, Paternity, Sick, Study, Unpaid |
| Leave balances | 8 rows initialized for the current year |
| Sample leave | 2-day Casual Leave (`PENDING`) |

Database verification:

```text
employee_code | official_email              | contact_number     | dept | designation | location
VRE-0001      | vrevium-demo@vrevium.org    | +91 99999 99999    | ENG  | SWE         | PUNE-F1
```

### 5.2 Self-service API checks

All checks below were executed as the demo administrator with a real JWT:

| Check | Result |
|---|---|
| `POST /auth/login` | 200 |
| `GET /auth/me` | 200 |
| `GET /employees/me` | 200, `VRE-0001`, `Demo Admin` |
| `GET /org/profile` | 200, timezone `Asia/Kolkata` |
| `GET /leave/types` | 200 (10 seeded types) |
| `GET /leave/balances/me?year=2026` | 200 (8 balances) |
| `GET /leave/requests?size=100` | 200 (1 pending request) |
| `GET /attendance/me` | 200 |
| `POST /attendance/check-in` | 201 |
| `POST /attendance/check-out` | 200 |
| `GET /attendance/summary` | 200 |
| `GET /dashboard/admin` | 200, `pendingApprovals: 1` |
| `POST /leave/requests/{id}/approve` (own request) | 403 `LEAVE_SELF_APPROVAL_FORBIDDEN` |

> The clean-slate check-in/check-out is performed outside the 09:00–18:00 shift
> window, so the recorded day is `HALF_DAY` with zero worked minutes and a large
> early-departure value. That is the correct shift calculation for the actual
> punch times, not an attendance defect. With the shift assigned before the first
> punch, the attendance record also carries the shift ID, code and times.

### 5.3 UI evidence

Playwright passed all three demo-tenant scenarios:

- My Profile shows `Demo Admin`, `VRE-0001`, the demo email, and no “Contact HR”
  state.
- My Attendance shows the recorded punches.
- My Leave shows the two-day pending request and the initialized balances.

Screenshots:

- [`my-profile.png`](../assets/demo-tenant-audit/my-profile.png)
- [`my-attendance.png`](../assets/demo-tenant-audit/my-attendance.png)
- [`my-leave.png`](../assets/demo-tenant-audit/my-leave.png)
- [`departments-search.png`](../assets/demo-tenant-audit/departments-search.png) — filtered search after AUD-05 fix
- [`leave-self-approval.png`](../assets/demo-tenant-audit/leave-self-approval.png) — 403 self-approval feedback

---

## 6. Phase 4 — Findings

### AUD-01 — Tenant-admin email is not globally unique

**Severity:** Critical  
**Status:** Open  
**Affected contract:** README §4.3 “Email and password login”, §4.4 tenant administration, global tenant login

**Evidence**

Two tenants were registered with the same administrator email:

```text
201 POST /auth/register  — Register tenant A with shared admin email
201 POST /auth/register  — Register tenant B with same admin email
200 POST /auth/login    — Login with first password
401 POST /auth/login    — Login with second password
```

The second registration returned a tenant ID but its administrator could never
authenticate. The login lookup is email-only and resolves the oldest user:

```sql
SELECT ...
FROM vrmhr_tenant.tenant_users tu
JOIN vrmhr_tenant.tenant_tenants t ON t.tenant_id = tu.tenant_id
WHERE lower(tu.email) = lower(p_email)
  AND tu.is_deleted = FALSE
ORDER BY tu.created_at ASC, tu.tenant_user_id ASC
LIMIT 1;
```

The registration check is ineffective because it scopes the lookup to a
brand-new tenant ID:

```java
if (tenantUserRepository.existsByTenantIdAndEmailIgnoreCase(tenantId, adminEmail)) {
    // tenantId was just generated, so this is always false
}
```

**Impact**

- A second organization can hijack the email identity of an existing tenant
  administrator (registration succeeds, login always lands in the first tenant).
- The second administrator is permanently locked out; password reset or support
  intervention is required.
- Employee account provisioning has the same per-tenant-only check, so the
  collision can also occur when an existing employee email is provisioned in
  another tenant.

**Recommended fix**

1. Add a database-level global unique index on `lower(email)` for active
   `tenant_users` (partial index `WHERE is_deleted = FALSE`), or require a tenant
   slug at login and make login explicitly tenant-scoped.
2. Add a `SECURITY DEFINER` preflight lookup (same pattern as
   `fn_lookup_login_user`) so registration can return a clean `409
   TENANT_ADMIN_EMAIL_TAKEN` before insert without weakening RLS.
3. Map the unique-index violation to the same 409 code for the race path.
4. Add an integration test that registers two tenants with the same admin email
   and asserts the second returns 409.

**Demo status:** not triggered because the demo email is unique. The fix is
required before exposing public registration to multiple real organizations.

---

### AUD-02 — Email verification is not enforced

**Severity:** High  
**Status:** Open  
**Affected contract:** README §4.3 item 8 “Email verification”; §4.4 login/security expectations

**Evidence**

Registration creates an email-verification token and sends it, but the tenant
user is stored with `email_verified = false`. Login still succeeds:

```text
vrevium-demo@vrevium.org|f|t|1        (email_verified | is_active | status)
200 POST /auth/login                  (emailVerified: false)
```

`AuthService.login` checks active flags, tenant status and the password, then
issues a full access token. It never checks `user.emailVerified()`.

**Impact**

- The documented verification step is advisory, not enforced.
- A typo-squatted or mistyped business email can register and receive a full
  tenant-administrator session without proving inbox control.
- Password reset and notification destinations may be unverified.

**Recommended fix**

- Enforce verification before issuing a normal tenant session, or issue a
  restricted “verify first” session that can only call `/auth/verify-email`,
  `/auth/resend-verification` and logout.
- Keep the demo tenant exempt only through an explicit seed flag that marks the
  demo user verified (for example, set `email_verified = true` in the demo
  provisioning transaction), not by weakening the global login rule.
- Update frontend copy and tests for the unverified state.

---

### AUD-03 — Sole Tenant Admin cannot approve their own leave

**Severity:** High (operational)  
**Status:** Open; documented workaround for the demo  
**Affected contract:** README §9.5 “Employee → Assigned Manager → HR”; §9.4 leave status

**Evidence**

The seeded two-day Casual Leave remains `PENDING`. Approving it as the demo
admin returns:

```json
{
  "code": "LEAVE_SELF_APPROVAL_FORBIDDEN",
  "message": "You cannot approve or reject your own leave request"
}
```

HTTP status: `403`.

The UI surfaces this as an error toast after the admin clicks **Approve**:

![Self-approval error](../assets/demo-tenant-audit/leave-self-approval.png)

There is no second employee, reporting manager, delegate or HR approver in the
demo baseline. The leave therefore cannot reach `APPROVED` through the product.

**Impact**

- The demo shows a permanently pending request and a dashboard
  `pendingApprovals: 1` that cannot be cleared.
- A single-admin tenant has no valid leave approval path at all.
- Attendance cannot be marked `ON_LEAVE` for the approved period.

**Recommended fix**

1. For the demo, provision a second employee (for example `Demo Manager`) and set
   them as the admin’s reporting manager or leave approver, then keep the admin
   as the demo approver for that manager. This preserves the segregation-of-duties
   guard while giving the demo a complete workflow.
2. Alternatively, add an explicit tenant-level policy for single-administrator
   tenants that allows a named delegate to approve, never unconditional
   self-approval.
3. In the Codes UI, hide or disable the admin’s own row in Leave Approvals with an
   inline explanation.

**Demo workaround applied:** the request is intentionally left `PENDING` as
evidence; the self-service apply flow is fully functional.

---

### AUD-04 — Generic tenant onboarding stops short of a usable admin profile

**Severity:** High for production onboarding; mitigated for the demo  
**Status:** Open  
**Affected contract:** README §4.3 tenant provisioning; §8.5 attendance calculation; §9.6 leave balance

**Evidence**

A fresh tenant registered through the public API has:

- Linked `VRE-0001` admin employee, but `departmentId`, `designationId`,
  `workLocationId` and `employmentTypeId` are `null`.
- No branch, work location, department, designation or shift.
- No leave balances until `POST /leave/balances/initialize`.
- A shift assignment attempt before the work location exists returns
  `400 WORK_LOCATION_MISMATCH`.

The demo is healthy only because `DemoTenantBaselineProvisioner` completes those
fields. A real tenant administrator lands on a tenant with masters but no
organization structure and no first shift.

**Impact**

- The first attendance punch has no assigned shift, producing misleading
  `HALF_DAY`/zero-duration calculations.
- My Leave shows “No leave balances are configured”.
- HR cannot assign a shift until the employee has a work location; the error is
  technically correct but not an onboarding step.
- The first-run admin dashboard is mostly empty and does not explain the next
  action.

**Recommended fix**

- Add a post-registration onboarding checklist/wizard: organization profile,
  branch, work location, department, designation, shift, leave balance
  initialization.
- Pre-create at least one branch/location or make the admin employee’s location
  selection part of registration.
- Surface the onboarding checklist on the tenant-admin dashboard until all
  prerequisites are complete.
- Keep the demo baseline separately, as implemented, so the demo remains a
  one-command turnkey path.

---

### AUD-05 — Filtered master-data searches returned HTTP 500 (fixed)

**Severity:** Medium  
**Status:** **Fixed and verified**

**Affected endpoints**

- `GET /org/departments?q=…`
- `GET /org/designations?q=…`
- `GET /org/teams?q=…`
- `GET /shifts?q=…`
- `GET /org/divisions?q=…`
- `GET /org/positions?q=…`
- `GET /org/cost-centers?q=…`
- `GET /org/employment-types?q=…`
- `GET /org/job-grades?q=…`

**Evidence before**

```text
500 GET /org/departments?q=ENG
500 GET /org/designations?q=SWE
500 GET /org/teams?q=ENG-CORE
500 GET /org/shifts?q=GEN
500 GET /org/divisions?q=ENG
500 GET /org/positions?q=Engineer
500 GET /org/cost-centers?q=ENG
500 GET /org/employment-types?q=Full
500 GET /org/job-grades?q=L1
```

PostgreSQL error:

```text
ERROR: could not determine data type of parameter $1
```

The HQL predicate was:

```hql
and (:q is null
     or lower(d.departmentName) like :q
     or lower(d.departmentCode) like :q)
```

`q` is a `String` and PostgreSQL/Hibernate cannot infer a type for the bare
parameter in `is null`.

**Fix applied**

The predicate now uses the same typed pattern already proven by Branch and Work
Location repositories:

```hql
and (coalesce(:q, '') = ''
     or lower(d.departmentName) like :q
     or lower(d.departmentCode) like :q)
```

`PositionRepository` also had an untyped `:status is null`; it was changed to
`coalesce(:status, '') = ''`.

**Verification after**

```text
200 GET /org/departments?q=ENG
200 GET /org/designations?q=SWE
200 GET /org/teams?q=ENG-CORE
200 GET /org/shifts?q=GEN
200 GET /org/divisions?q=ENG
200 GET /org/positions?q=Engineer
200 GET /org/cost-centers?q=ENG
200 GET /org/employment-types?q=Full
200 GET /org/job-grades?q=L1
```

The existing `OrgCoreHrIT.organizationProfileAndMasterDataLifecycle` test also
searches departments with `?q=engineering`, so this fix restores the intended
test contract. UI evidence is in
[`departments-search.png`](../assets/demo-tenant-audit/departments-search.png).

---

### AUD-06 — Unknown API routes returned HTTP 500 (fixed)

**Severity:** Medium  
**Status:** **Fixed and verified**

**Evidence before**

```text
500 GET /does-not-exist
{"code":"INTERNAL_ERROR","message":"An unexpected error occurred", ...}
```

`NoResourceFoundException` fell through to the generic `Exception` handler.

**Fix applied**

`GlobalExceptionHandler` now maps `NoResourceFoundException` to:

```json
{
  "code": "NOT_FOUND",
  "message": "The requested resource was not found",
  "correlationId": "..."
}
```

with HTTP **404**.

**Verification after**

```text
404 GET /does-not-exist
```

---

### AUD-07 — Registration dropped business email and contact number (fixed)

**Severity:** Medium  
**Status:** **Fixed and verified**

**Evidence before**

Registration accepted:

```json
{
  "businessEmail": "hq@example.com",
  "contactNumber": "+91 77777 77777",
  "adminEmail": "admin@example.com"
}
```

but `GET /org/profile` and `GET /employees/me` returned `null` for both
`businessEmail` and `contactNumber`. The values existed only on the tenant row.

**Fix applied**

- `OrganizationProfile.applyRegistrationContact(...)` copies the registration
  business email and contact number onto the organization profile.
- `EmployeeService.provisionAdminEmployee(...)` now receives the contact number
  and stores it on the linked admin employee.
- The demo baseline still backfills missing contact data for previously
  provisioned tenants.

**Verification after**

```text
organizationProfile.businessEmail = hq-<suffix>@vrevium.org
organizationProfile.contactNumber = +91 77777 77777
adminEmployee.contactNumber        = +91 77777 77777
```

---

### AUD-08 — Leave Approvals exposes the admin’s own pending request

**Severity:** Medium  
**Status:** Open (backend guard is correct)  
**Affected contract:** README §9.5 approval workflow

**Evidence**

The sole admin sees their own request in Leave Approvals, clicks **Review**, then
**Approve**, and only then receives:

```text
Unable to approve leave
You cannot approve or reject your own leave request
```

HTTP 403. The backend is correctly enforcing segregation of duties; the UI does
not prevent the invalid action.

**Impact**

- Confusing dead-end for single-admin tenants.
- Extra round trip and error state for a request the user can never approve.
- The demo’s pending-approval tile cannot be cleared (see AUD-03).

**Recommended fix**

- Filter own requests out of the approval list (or mark them “Awaiting another
  approver” and disable the actions).
- Keep the server-side guard; never rely on the UI.

---

### AUD-09 — Team lead is not automatically a team member

**Severity:** Medium  
**Status:** Open  
**Affected contract:** README §11.3 manager dashboard “Assigned team members”

**Evidence**

`POST /org/teams` stores `leadEmployeeId` on the team row, but does not insert an
`org_team_members` row:

```java
Team team = new Team(..., request.leadEmployeeId(), ...);
teamRepository.saveAndFlush(team);
```

The demo baseline had to call `POST /org/teams/{teamId}/members` separately with
role `LEAD`. Without that call, team-member-derived views do not include the lead.

**Impact**

- A team can have a lead who is not a member.
- Manager dashboards and “my team” queries that derive membership from
  `org_team_members` may omit the lead.
- Two sources of truth (team.lead_employee_id and team members) can diverge.

**Recommended fix**

- On create/update with a lead, upsert an open `LEAD` membership in the same
  transaction (idempotently), or derive the lead exclusively from membership.
- Add an integration test asserting the lead appears in the team member list.

---

### AUD-10 — Node runtime differs from README

**Severity:** Low  
**Status:** Open  
**Evidence:** `node --version` = `v26.7.0`; README specifies Node 22.

**Impact:** The verified gates pass, but a future dependency or native module may
assume Node 22 semantics. CI and developer onboarding should pin one version.

**Recommended fix:** add `.nvmrc`/`engines` and align README, CI and local
bootstrap.

---

### AUD-11 — Demo provisioner uses page-size lookups

**Severity:** Low  
**Status:** Accepted (demo-only)  
**Evidence:** `PageRequest.of(0, 1000)` followed by an in-memory code match.

**Impact:** Fine for a demo tenant; a tenant with more than 1,000 records could
miss a match and attempt a duplicate create. The create would then fail its
unique-code validation rather than duplicate silently.

**Recommended fix (optional):** add explicit `findActiveByCode` repository
methods for Branch, WorkLocation, Department, Designation, Team and Shift.

---

### AUD-12 — Demo baseline intentionally overwrites timezone drift

**Severity:** Info  
**Status:** Accepted  
**Evidence:** `ensureTimezone` compares to `Asia/Kolkata` and updates the profile
when different.

**Impact:** A demo user cannot permanently change the demo organization timezone;
the next restart restores the documented demo value. This is intentional for a
turnkey environment, but should be stated in demo documentation.

---

## 7. Phase 5 — Clean-slate reproducibility and gates

### 7.1 Clean-slate sequence

```powershell
powershell -ExecutionPolicy Bypass -File scripts/vrm-hris-start.ps1 -NoMenu -Action stop-all
docker compose -f database/docker-compose.yml down -v --remove-orphans
powershell -ExecutionPolicy Bypass -File scripts/vrm-hris-start.ps1 -NoMenu -Action start-all
```

Observed:

```text
[vrm][migrate] [INFO] [flyway] Migrations applied: 80
[vrm][migrate] [INFO] [flyway] Current schema version: 78
[vrm][api] [INFO] Health check passed.
[vrm][web] [INFO] Vite dev server is ready on http://localhost:5173
```

Final database counts and identifiers are recorded in Section 5. A second
startup without volume deletion produced the same counts and no duplicates.

### 7.2 Gate results

| Gate | Command | Result |
|---|---|---|
| Backend tests | `cd backend && mvn test` | **Pass** — 279 tests, 0 failures |
| TypeScript | `cd frontend && npx tsc --noEmit` | **Pass** (0 errors) |
| Lint | `cd frontend && npm run lint` | **Pass** (oxlint, 0 findings) |
| Frontend unit tests | `cd frontend && npm test -- --run` | **Pass** — 50 files, 212 tests |
| Demo-tenant E2E | `cd frontend && npx playwright test e2e/demo-tenant-audit.spec.ts` | **Pass** — 3/3 Chromium tests |

---

## 8. Recommended next actions

### Before public SaaS registration

1. **AUD-01** — implement global tenant-user email uniqueness (or tenant-scoped
   login) and add the duplicate-email integration test.
2. **AUD-02** — enforce email verification or explicitly document and accept the
   current behaviour.
3. **AUD-04** — add a post-registration onboarding checklist and make the first
   shift/leave-balance setup discoverable.

### Before a complete demo approval story

4. **AUD-03 / AUD-08** — provision a second demo employee as the admin’s manager
   (or a named delegate), and hide/disable self-approval actions in the UI.

### Follow-ups

5. **AUD-09** — keep team lead and team membership consistent.
6. **AUD-10** — pin Node 22 or update the documented requirement.
7. **AUD-11** — replace page-size lookups with explicit code lookups if the
   provisioner is ever reused outside the demo tenant.

---

## Appendix A — Reproduction commands

```powershell
# Clean slate
powershell -ExecutionPolicy Bypass -File scripts/vrm-hris-start.ps1 -NoMenu -Action stop-all
docker compose -f database/docker-compose.yml down -v --remove-orphans
powershell -ExecutionPolicy Bypass -File scripts/vrm-hris-start.ps1 -NoMenu -Action start-all

# Gate checks
cd backend
mvn test

cd ..\frontend
npx tsc --noEmit
npm run lint
npm test -- --run
npx playwright test e2e/demo-tenant-audit.spec.ts
```

## Appendix B — Evidence index

| Evidence | Location |
|---|---|
| Seeder startup log | `tmp/logs/backend.log` (runtime artifact, not committed) |
| Demo-tenant API evidence | `tmp/audit/clean-slate-evidence.json` (runtime artifact, not committed) |
| Demo-tenant summary | `tmp/audit/clean-slate-summary.json` (runtime artifact, not committed) |
| Search/404/contact fix verification | `tmp/audit/fix-verification.json` (runtime artifact, not committed) |
| Duplicate-email proof | `tmp/audit/email-uniqueness-evidence.json` (runtime artifact, not committed) |
| UI screenshots | `docs/assets/demo-tenant-audit/` (committed) |
| E2E regression test | `frontend/e2e/demo-tenant-audit.spec.ts` (committed) |

---

## Appendix C — Files changed by this audit

| File | Change |
|---|---|
| `backend/src/main/java/com/vrevium/hris/config/DemoTenantSeeder.java` | New non-production demo tenant runner. |
| `backend/src/main/java/com/vrevium/hris/config/DemoTenantBaselineProvisioner.java` | New idempotent baseline provisioner. |
| `backend/src/main/java/com/vrevium/hris/tenant/repository/TenantRepository.java` | Added `findBySlugIgnoreCase`. |
| `backend/src/main/java/com/vrevium/hris/tenant/service/TenantService.java` | Propagate registration business email/contact number. |
| `backend/src/main/java/com/vrevium/hris/org/entity/OrganizationProfile.java` | Added `applyRegistrationContact`. |
| `backend/src/main/java/com/vrevium/hris/emp/service/EmployeeService.java` | Persist admin contact on provisioning. |
| `backend/src/main/java/com/vrevium/hris/exception/GlobalExceptionHandler.java` | Map unmatched routes to 404. |
| `backend/src/main/java/com/vrevium/hris/org/repository/*.java` | Typed search predicates (`coalesce`). |
| `backend/src/main/java/com/vrevium/hris/shift/repository/ShiftRepository.java` | Typed search predicate. |
| `backend/src/main/resources/application.yml` / `application-prod.yml` | Demo seeding flags. |
| `backend/pom.xml` | Disable demo seeding in tests. |
| `frontend/e2e/demo-tenant-audit.spec.ts` | Tenant Admin self-service E2E and screenshots. |
| `docs/assets/demo-tenant-audit/` | My Profile, My Attendance, My Leave, search and self-approval screenshots. |
| `docs/audit/DEMO_TENANT_AUDIT.md` | This report. |
