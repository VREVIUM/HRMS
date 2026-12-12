# Phase 16 — Tenant Admin Auto-Provisioning & RBAC Management UI

Status: **Delivered and verified**
Branch: `feat/frontend-design-overhaul`
Date: 2026-12-12

## 1. Problem

A newly registered tenant administrator held the `TENANT_ADMIN` role but had
no `emp_employees` row. Every self-service page (`/dashboard/my-profile`,
attendance, leave, shift) resolves the caller through
`EmployeeAccessGuard.findSelf`, so the administrator saw the generic "Contact
HR" / `canLink:false` state on their own organization. The registration
transaction only created the tenant, organization profile, attendance policy,
masters, trial subscription and tenant user.

The tenant also had no way to inspect its built-in RBAC catalogue.

## 2. Backend

### 2.1 Administrator employee auto-provisioning

`TenantService.registerTenant` now calls
`EmployeeService.provisionAdminEmployee(...)` inside the same
`TenantAwareTransactionCallback` block, after the user row and role assignment
are written. The profile is created directly, not through the public
`create(EmployeeRequest, ...)` path:

* `firstName`/`lastName` are split from `adminFullName` (first word, remainder).
* `officialEmail` is the normalized `adminEmail`.
* `dateOfJoining` is the registration date; `employmentStatus` is `ACTIVE`.
* `tenant_user_id` is set with `linkTenantUser`, so `GET /employees/me` resolves
  the profile from the provisioned mapping instead of an email fallback.
* Department, designation, employment type, work location, manager, contact
  number and demographics are left empty; the schema already allows nulls for
  those columns, so no placeholder master data was created.
* The employee code comes from the existing tenant sequence (`VRE-0001`).
* An employee already using the sign-in email is linked instead of duplicated,
  which preserves `uq_emp_employees_tenant_official_email`.
* Audit: `EMPLOYEE_CREATED` with the generated code, recorded as a system actor
  because registration runs before authentication.

The provisioning path deliberately skips `EmpValidation.validateJoiningDate`
and the public duplicate-email conflict: both are request-bound rules, and
registration values are trusted. `EmployeeService.create` and
`EmployeeService.update` are unchanged for HR-driven writes.

### 2.2 RBAC read APIs

| Method | Path | Authority |
| --- | --- | --- |
| GET | `/api/v1/tenant/roles` | `TENANT_SETTINGS_MANAGE` or `TENANT_USER_MANAGE` |
| GET | `/api/v1/tenant/roles/{roleCode}/permissions` | same |

`TenantRoleService` runs each read in a tenant transaction and returns the four
global built-in roles in fixed order (`TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`,
`EMPLOYEE`) with:

* `type = BUILT_IN`, `status = ACTIVE|INACTIVE`, `scope = ENTIRE_COMPANY`;
* live permission count from `iam_role_permissions` (deleted permissions
  excluded);
* member count from active `iam_user_role_assignments` for the authenticated
  tenant only;
* `createdAt` as a date.

Unknown, platform-only and non-tenant role codes return `404 NOT_FOUND`. The
surface is read-only by design; built-in roles cannot be edited or deleted.

### 2.3 Tenant admin permission parity (V78)

The seeded catalogue gave `HR_ADMIN` six legacy management permissions
(`EMPLOYEE_MANAGE`, `DEPARTMENT_MANAGE`, `DESIGNATION_MANAGE`,
`ATTENDANCE_MANAGE`, `LEAVE_POLICY_MANAGE`, `SHIFT_MANAGE`) that
`TENANT_ADMIN` lacked, so the HR role had 80 permissions and the tenant
administrator 79. That contradicted README §5.3, where the tenant administrator
accesses every tenant HR module and supervises HR administrators.
`V78__tenant_admin_permission_parity.sql` grants `TENANT_ADMIN` every active
permission held by `HR_ADMIN`. The migration is additive and idempotent; no
existing grant is removed. After it, `TENANT_ADMIN` has 85 permissions and is
the highest-privilege tenant role.

## 3. Frontend

### 3.1 `/dashboard/settings/roles`

New `RolesPage` (lazy route, guarded by `TENANT_SETTINGS_MANAGE`) built from
the existing primitives:

* `PageHeader` with the built-in role explanation.
* `DataTable` columns: Role Name (name plus code), Type, Status, Scope,
  Permissions, Members, Date Created, Actions. `DataTable` supplies the
  skeleton, empty and error states.
* Status uses the shared `Badge` (`success`/green for Active, `neutral` for
  Inactive); type uses the neutral badge.
* Actions only exposes **View permissions**, which opens the standard `Drawer`
  with the role's permission count and code/description rows, grouped by
  module. There is no edit or delete action for built-in roles.
* The drawer has loading (`SkeletonText`) and error (`ErrorState`) states with
  retry.

Navigation adds **Roles & Permissions** to the tenant navigation group with the
existing `ShieldCheck` icon.

### 3.2 My Profile linking guidance

`MyProfilePage` now reads `useAuth` roles. For `TENANT_ADMIN`/`HR_ADMIN` it
drops the "Contact HR if any information needs correction" copy and points an
unlinked administrator to the Employees page instead. The `canLink:false`
guidance aimed at self-service `EMPLOYEE` accounts keeps its original wording.
In practice the backend fix means a newly registered administrator sees the
loaded profile, not the linking panel.

## 4. Verification

| Check | Command | Result |
| --- | --- | --- |
| Backend compile | `cd backend && mvn -q -DskipTests compile` | pass |
| Backend full tests | `cd backend && mvn -q test` | 279 tests, 0 failures, 0 errors, 0 skipped |
| OpenAPI contract | `bash scripts/check-openapi-contract.sh` | pass; `docs/audit/openapi.json` regenerated (+115/−4) |
| TypeScript | `cd frontend && npx tsc --noEmit` | pass |
| ESLint | `cd frontend && npm run lint` | 0 warnings, 0 errors (214 files) |
| Frontend unit tests | `cd frontend && npm test` | 50 files, 212 tests passed |

### 4.1 Manual flow

The local stack was rebuilt from the new jar, the database volume was removed
(`remove-db`) and `start-all` applied 80 migrations including V78. A fresh
tenant `TrinityWebEdge` (`twe`, `trinitywebedge@zohomail.in`) was registered
through the real UI. Signing in as its administrator:

* `/dashboard/my-profile` loaded "Rajat Sharma" with the sign-in email and no
  "Contact HR" or linking panel.
* `/dashboard/settings/roles` rendered four rows with the expected badges and
  scopes; `TENANT_ADMIN` showed 85 permissions, above `HR_ADMIN` (80),
  `MANAGER` (41) and `EMPLOYEE` (23), and its permissions dialog listed
  `EMPLOYEE_READ`.

A temporary Playwright check asserted those states and passed; it was removed
after the run.

### 4.2 Test-suite updates for the new baseline

Several integration suites assumed a freshly registered tenant had no
employees. They now account for the administrator profile:

* `TenantRegistrationIT` asserts the linked employee row (email, code, today's
  joining date, `ACTIVE`, `tenant_user_id`) and adds
  `tenantAdminLoadsOwnProfileAndListsBuiltInRoles`, which logs in, loads
  `/employees/me`, lists the four roles, verifies `TENANT_ADMIN` has the highest
  permission count and reads its permission catalogue.
* `OrgCoreHrIT`, the shift suites, the dashboard suites and the leave-accrual job
  suite resolve the session address through `/employees/me` instead of
  re-creating it, and their counts include the administrator profile.
* `LeaveAccrualJobIT` expects two accrual targets (created employee plus
  administrator).
* `ShiftVisibilityIT` provisions a separate unlinked tenant user for the
   `404 NOT_FOUND` self-service case, because the administrator is now always
  linked.
* `scripts/check-openapi-contract.sh` used `printf | grep -q` under
  `set -o pipefail`; on a large diff `grep -q` exits early and the writer's
  SIGPIPE failed the gate. It now uses a here-string, which keeps the same
  comparison without the false negative.

## 5. Full-Stack System-Wide Audit

Audit date: 2026-12-13. Branch: `feat/frontend-design-overhaul`. The audit
covered migrations, schema, RLS, provisioning, API contracts, cross-module
self-service, the RBAC UI and the onboarding flow.

### 5.1 Database and migrations

* Flyway validated every applied migration at startup (V1-V78, no checksum or
  version mismatch), and `GET /actuator/health` stayed `UP`.
* `emp_employees.date_of_birth` and `contact_number` are nullable in V10, so a
  provisioned administrator needs no placeholder values. The live row for the
  audit tenant had both as `NULL`.
* `emp_employees.tenant_user_id` was populated for the new administrator. The
  partial unique index `uq_emp_employees_tenant_user` still allows one live
  employee per tenant user.
* RLS remains `ENABLE` + `FORCE` on `emp_employees` and
  `iam_user_role_assignments`. `iam_roles`, `iam_permissions` and
  `iam_role_permissions` stay global reference data without RLS by design
  (V5); the role member count is additionally filtered by `tenant_id` in the
  query.
* `V78__tenant_admin_permission_parity.sql` is additive and idempotent. It is
  now documented in `docs/DATABASE_DESIGN.md`.

### 5.2 Backend, API and cross-module integration

* `TenantService.registerTenant` runs tenant, profile, policy, masters,
  subscription, user, role assignment and the admin employee inside one
  `TenantAwareTransactionCallback` block. Any failure rolls all of them back.
* `GET /api/v1/tenant/roles` returned the four built-in roles in fixed order
  and excluded `PLATFORM_ADMIN`: `TENANT_ADMIN` 85 permissions / 1 member,
  `HR_ADMIN` 80 / 0, `MANAGER` 41 / 0, `EMPLOYEE` 23 / 0. An unknown or
  platform role code returns `404 NOT_FOUND`.
* `GET /api/v1/tenant/roles/TENANT_ADMIN/permissions` returned 85 mapped
  permissions and the same count in `permissionCount`.
* `POST /api/v1/auth/register` wrote the `EMPLOYEE_CREATED` audit event with
  actor type `SYSTEM` and the generated code (`VRE-0001`), plus
  `TENANT_CREATED` and `TENANT_MASTERS_SEEDED`.
* Cross-module self-service for the new administrator returned `200`:
  `GET /employees/me`, `GET /attendance/me`,
  `POST /attendance/check-in` (`201`), `POST /attendance/check-out` (`200`),
  `POST /leave/requests` (`201`), `GET /leave/types`, `GET /shifts/me` and
  `GET /dashboard/admin`. No "no employee linked" error was raised.
* `GET /dashboard/admin` reported `totalEmployees: 1` and
  `activeEmployees: 1` for the fresh tenant.
* `scripts/check-openapi-contract.sh` passed; the committed snapshot matches
  the running contract and still contains both RBAC paths.

### 5.3 Bugs found and fixed

1. **RBAC permissions panel did not use `Drawer`.** The initial implementation
   opened a flat `Modal`. `Drawer` gained an optional `panelClassName`, and the
   permissions panel is now a right-side Drawer with a sticky header, a
   scrollable body, module grouping (Employees, Attendance, Leave, Shifts,
   Organization, Tenant Administration, Authentication, Audit, Notifications,
   Scheduler, Other) and a per-group count. All 85 permissions stay readable.
2. **Employee edit form reset while editing.** `EmployeeFormPage` reset the form
   whenever the gender lookup resolved, so an edit made in that window was
   discarded (found by the shift smoke test: first name reverted). The reset
   now runs once per employee id and waits for the legacy-gender lookup when
   that mapping is needed.
3. **API document permission count.** The Phase 16 example claimed 86
   permissions for `TENANT_ADMIN`; the live value is 85. Corrected in
   `docs/API_DESIGN.md` and the role ordering is stated explicitly.
4. **Stale end-to-end expectations.** Several Playwright specs created a
   second employee with the administrator's email to make self-service work,
   and two dashboard checks assumed an empty tenant. They now rename/use the
   auto-provisioned administrator profile and expect the Phase 16 baseline
   (one administrator employee; two after the test employee is created).
5. **Database design gap.** `docs/DATABASE_DESIGN.md` had no V78 entry. Added
   with the Phase 16 nullability and RLS notes.

### 5.4 Verification

| Check | Command | Result |
| --- | --- | --- |
| Backend tests | `cd backend && mvn test` | 279 tests, 0 failures |
| OpenAPI contract | `bash scripts/check-openapi-contract.sh` | pass |
| TypeScript | `cd frontend && npx tsc --noEmit` | pass |
| ESLint | `cd frontend && npm run lint` | 0 warnings, 0 errors (215 files) |
| Frontend unit tests | `cd frontend && npm test` | 50 files, 212 tests passed |
| Playwright suite | `cd frontend && npx playwright test` | 24 tests passed |

Manual stack check: a fresh tenant (`Audit Phase 16 Org`,
`testadmin@example.com`) was registered against the local stack, verified by
email capture, and signed in through the real UI. `/dashboard/my-profile`
showed `Test Admin`, `VRE-0001` and the sign-in email with no "Contact HR"
state; `/dashboard/settings/roles` showed four rows; the admin dashboard showed
1 active employee. The database row was confirmed directly:
`VRE-0001 | Test | Admin | testadmin@example.com | linked = t |
employment_status = ACTIVE`.

### 5.5 Visual evidence

| Screen | File |
| --- | --- |
| RBAC table | `docs/assets/phase-16/rbac-table.png` |
| Permissions drawer | `docs/assets/phase-16/permissions-drawer.png` |
| My Profile for a new admin | `docs/assets/phase-16/my-profile.png` |
| Admin dashboard with 1 active employee | `docs/assets/phase-16/admin-dashboard.png` |

Screenshots are reproducible with
`node frontend/scripts/phase16-audit-screenshots.mjs` while the local stack
runs.

## 6. Known limitations and follow-ups

* Tenant admins are auto-provisioned as a single employee; teams, departments
  and designations still need HR input. That is intentional and editable from
  the existing employee form.
* Role assignment management (promote/demote a tenant user) is still outside
  the API. Phase 16 exposes the catalogue and the permission detail only.
* The employee created during registration has no employment type or work
  location because the master data may not exist yet.
