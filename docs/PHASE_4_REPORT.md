# Phase 4 Report — Organization and Core HR

## Status

Branch: `feat/phase-4-org-corehr`. Phase 4 is **complete**. The database
migrations (V9–V12), organization and employee backend modules, permission and
RLS wiring, frontend organization and employee pages, tests, CI lint step, and
documentation sync are implemented and verified.

The final verification run reports **29 backend tests across 6 test classes
(0 skipped, 0 failures, 0 errors)** and **46 frontend Vitest tests across 12
files (0 failures)**. TypeScript type-check, lint, and the production build
pass. The Playwright Phase 4 smoke flow is added for local execution against
the dev profile; it is not CI-gated because it requires a running backend, a
running frontend, and the development email-capture endpoint.

## Delivered

### Database (V9–V12)

- **V9** `create_org_module.sql`
  - `vrmhr_org.org_organization_profiles` — one profile per tenant, address
    and locale settings, employee-code prefix, and locked code counter.
  - `vrmhr_org.org_departments` — tenant-scoped hierarchy with composite
    self-FK and cycle-safe parent reference.
  - `vrmhr_org.org_designations` — tenant-scoped designation master.
  - `vrmhr_org.org_branches` — tenant-scoped branch master with address.
  - `vrmhr_org.org_work_locations` — branch-scoped work locations.
  - `vrmhr_org.org_employment_types` — tenant-scoped employment types.
- **V10** `create_emp_module.sql`
  - `vrmhr_emp.emp_employees` — personal/official identity, joining date,
    organization references, reporting manager, employment status, and
    profile fields.
  - `vrmhr_emp.emp_employee_addresses` — current/permanent addresses with one
    live address per type.
  - `vrmhr_emp.emp_employee_contacts` — personal email, personal phone, and
    emergency contacts.
  - `vrmhr_emp.emp_employee_documents` — document metadata, external URL,
    issue/expiry dates.
- **V11** `org_emp_rls_policies.sql`
  - `ENABLE` + `FORCE ROW LEVEL SECURITY` on all ten Phase 4 tables.
  - Uniform policy:
    `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid`
    with the same `WITH CHECK`.
- **V12** `org_emp_grants_and_seeds.sql`
  - Runtime grants on `vrmhr_org` and `vrmhr_emp` and default privileges.
  - Per-tenant organization-profile backfill with `app.tenant_id` switched per
    tenant because FORCE RLS also applies to the migration owner.
  - 17 permission seeds (`...000223`–`...000239`) mapped to `TENANT_ADMIN`,
    `HR_ADMIN`, `MANAGER`, and `EMPLOYEE`.

Every Phase 4 table carries the mandatory common columns and CHECKs,
tenant-leading indexes, tenant-scoped partial unique indexes for business
keys, and composite tenant foreign keys for every parent reference. No
department, designation, or employee sample data is seeded.

### Backend

- **`org` module:** organization profile read/update; CRUD and status toggles
  for departments, designations, branches, work locations, and employment
  types; soft deletes; parent-cycle validation; and reference guards that
  reject deleting masters referenced by active employees
  (`400 IN_USE_BY_EMPLOYEES`).
- **`emp` module:** employee list/search/detail, self profile, direct reports,
  create, update, employment-status transitions, and soft delete.
  - Generated employee codes use the organization profile counter under
    `SELECT ... FOR UPDATE` in `PREFIX-NNNN` form. The partial unique index is
    the authoritative uniqueness guard.
  - Manager-cycle and self-reporting checks; joining-date lookahead
    (`app.employee.date-of-joining-lookahead-days`, default 30).
  - Field-level visibility: list and team DTOs omit `personal_email`,
    `contact_number`, `date_of_birth`, and emergency contacts. Detail/self/team
    views expose the personal profile fields only after permission and
    object-level checks; emergency contacts are read through the contacts
    subresource with the same authorization.
  - `EmployeeAccessGuard` resolves self access by official email and team
    access by walking the reporting-manager chain up to 50 levels.
  - Addresses, contacts, and documents as nested subresources with
    `EMPLOYEE_WRITE` for mutations and the same read authorities for reads.
- **Shared infrastructure:** `AuditActor`, `BaseTenantEntity`,
  `common.dto.PageResponse` (the duplicate platform DTO was removed),
  `EmployeeCodeGenerator`, `EmployeeViewAssembler`, and `OrgReferenceGuard`.
- **Registration:** `TenantService.registerTenant` now creates an organization
  profile for every new tenant.
- **Documented intentional behavior:** platform administrators have no
  `tenant_id`, so `/api/v1/employees/**` and organization endpoints return
  `403 FORBIDDEN` (D-24).

### Frontend

- Permission-aware dashboard navigation split into Main, People, Organization,
  and System sections. Organization and employee links appear only when the
  matching read permission is present; platform tenants remain restricted to
  platform administrators.
- `RequirePermission` / `RequireAnyPermission` route guards with an
  access-denied panel; PATCH status and write buttons are hidden without the
  corresponding permission.
- Organization profile editor with React Hook Form and Zod validation.
- Shared `OrgMasterDataPage` powering departments, designations, branches,
  work locations, and employment types, including list/search/pagination,
  create/edit forms, activate/deactivate, and delete.
- Employee directory with search and organization filters; the summary table
  shows no personal email, contact number, date of birth, or emergency
  contacts.
- Employee create/edit form with lookup-backed selects, generated employee
  codes, and validation.
- Employee detail page with profile card, status-transition control, edit and
  delete actions, and address/contact/document management.
- My Profile (read-only self view, graceful "not linked" state) and My Team
  (direct reports only).
- All new pages handle loading, empty, and error states. No new UI libraries
  were added.

### Tests and CI

- **Backend:** six new `OrgCoreHrIT` integration tests:
  - organization profile and master-data lifecycle;
  - employee lifecycle with generated codes, visibility, and status
    transitions;
  - direct reports through `/employees/me/team`;
  - reference guards and department hierarchy protection;
  - platform-administrator rejection from employee APIs;
  - tenant-boundary isolation for organization and employee data.
- **Frontend Vitest:** permission guards, organization profile read/write
  gating, department list/create/status/empty states, employee list privacy and
  write gating, and employee detail rendering/status transitions/read-only
  behavior.
- **Playwright:** `frontend/e2e/org-core-hr-smoke.spec.ts` exercises tenant
  registration, organization profile, department creation, employee creation,
  self profile, and directory privacy. It is tagged `@smoke` and intentionally
  local-only.
- **CI:** the frontend job now runs `npm run lint` after tests and before the
  build.

### Docs

Updated `API_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`,
`SECURITY.md`, `MASTER_ROADMAP.md` (including decisions D-21–D-25 and the
D-14 endpoint typo fix), and added this report. `README.md`,
`docs/PHASE_1_REPORT.md`, `docs/PHASE_2_REPORT.md`, and
`docs/PHASE_3_REPORT.md` are unchanged. Migrations V1–V8 are unchanged.

## Verification

| Check | Command | Result |
|-------|---------|--------|
| Flyway migrations | Integration-test startup on `postgres:17` | 12 migrations validated and applied to `v12` (PostgreSQL 17.12) |
| Backend tests | `mvn -q -DskipTests=false test` | 29 tests, 0 failures, 0 errors, 0 skipped across 6 test classes |
| Frontend type-check | `npx tsc --noEmit` | Pass |
| Frontend lint | `npm run lint` | Pass, no warnings |
| Frontend tests | `npm test` | 12 files, 46 tests passed |
| Frontend build | `npm run build` | Pass (`tsc -b` + Vite production build) |
| Playwright smoke | `npx playwright test e2e/org-core-hr-smoke.spec.ts` | Added; not executed in this verification run (requires dev backend on `:8080` and frontend on `:5173`) |
| README / Phase 1–3 reports | `git diff --name-only -- README.md docs/PHASE_1_REPORT.md docs/PHASE_2_REPORT.md docs/PHASE_3_REPORT.md` | No changes |
| V1–V8 migrations | `git status --short -- backend/src/main/resources/db/migration` | No changes; only V9–V12 are new |
| Disabled tests | Search for `@Disabled` | None |
| Mojibake | Search docs/migrations for common mojibake sequences | None |
| Endpoint typo | Search docs/README for the old dotted registration path | None |
| Time Handling section | `docs/DATABASE_DESIGN.md` heading count | 1 |

## Decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| D-21 | Employee codes are generated from the profile counter under `SELECT ... FOR UPDATE` as `PREFIX-NNNN`; the partial unique index on `(tenant_id, employee_code) WHERE is_deleted = FALSE` is authoritative | Avoids a separate sequence per tenant while remaining concurrency-safe and tenant-scoped |
| D-22 | Employee list/team responses omit `personal_email`, `contact_number`, `date_of_birth`, and emergency contacts; full detail requires `EMPLOYEE_READ`, `EMPLOYEE_READ_SELF`, or `EMPLOYEE_READ_TEAM` plus an object-level check | Prevents bulk exposure of personal data while preserving self/team workflows |
| D-23 | Permission codes are authoritative in `@PreAuthorize("hasAuthority('...')")`; role names are never used for tenant business endpoints | Roles are coarse groups; permission codes make read/write/self/team separation explicit |
| D-24 | Platform administrators are rejected from `/api/v1/employees/**` with `403` because their JWT has no `tenant_id` | Platform administration and tenant HR data are separate authorization planes |
| D-25 | Self-service resolves the employee row by matching the authenticated email to `official_email` | `emp_employees` has no `tenant_user_id`; tenant-user provisioning for employees is deferred |

## Corrections Applied During Phase 4

| Issue found | Resolution |
|-------------|------------|
| A duplicate `PageResponse` existed in `platform/dto` after the shared DTO was introduced | Removed the platform copy and updated `PlatformTenantController` to use `com.vrevium.hris.common.dto.PageResponse` |
| `EmployeeAccessGuard` initially returned an empty result instead of rejecting self access in one branch | Reworked the self/team resolution to use explicit optional handling and covered it in the lifecycle test |
| V12 profile backfill would be blocked by FORCE RLS under the migration owner | Backfill loops tenants with `set_config('app.tenant_id', ..., true)` and clears it afterward |
| React Compiler emitted an advisory for `react-hook-form`'s `watch` API | Replaced form `watch()` calls with `useWatch`, eliminating the lint warning |
| Frontend write actions were rendered from role assumptions | Gating now uses `user.permissions` and the route-level permission guards |

## Known Limitations / Carry-over

- **Employee accounts are not provisioned.** Employees are not `tenant_users`;
  `/employees/me` and self object access map the authenticated email to
  `official_email` (D-25). Provisioning tenant users for employees is deferred.
- **Employee documents store metadata only.** `document_url` points to an
  externally stored file. Upload/download handling is out of Phase 4 scope.
- **Sensitive identifiers are excluded.** Aadhaar, PAN, bank details, and file
  uploads are intentionally not implemented.
- **Platform administrators cannot use employee APIs.** This is intentional
  tenant isolation (D-24), not a missing permission.
- **No sample organization data.** Departments, designations, branches, work
  locations, employment types, and employees start empty per tenant. Only the
  organization profile is provisioned or backfilled.
- **Playwright Phase 4 smoke is local-only.** The spec requires the dev backend
  and frontend and is not run in CI.
- **Employee code gaps are allowed.** Manual employee codes may skip numbers;
  generated codes are unique but not guaranteed gap-free.

## Next Phase

Phase 5 is not started. No Phase 5 code, migrations, or documentation were
added.
