# Phase 5 Report - Shift Management

## Status

Branch: `feat/phase-5-shift`, created from `dev`. Phase 5 is **complete**. The
shift schema migrations (V14-V15), backend module, permission and RLS wiring,
frontend pages, automated tests, and documentation sync are implemented and
verified. Phase 6 is not started.

The final verification run reports **45 backend tests across 12 test classes
(0 skipped, 0 failures, 0 errors)**, including **14 Phase 5 shift tests across 5
classes**, and **64 frontend Vitest tests across 17 files (0 failures)**,
including **17 shift tests across 5 files**. TypeScript type-check, lint, and
the production build pass. The Playwright Phase 5 smoke flow is added for local
execution against the dev profile; it is not CI-gated because it requires a
running backend, a running frontend, and the development email-capture
endpoint.

## Delivered

### Database (V14-V15)

- **V14** `create_shift_module.sql`
  - `vrmhr_shift.shift_shifts` - tenant shift definitions with
    `shift_code`, `shift_name`, `start_time`, `end_time`,
    `break_duration_minutes`, `grace_period_minutes`, `description`, and the
    mandatory common columns.
  - `is_overnight` is `GENERATED ALWAYS AS (end_time <= start_time) STORED`.
    Overnight shifts are stored exactly as entered (`22:00`-`06:00`) and are
    never normalized to a next-day instant.
  - `vrmhr_shift.shift_working_days` - one row per working day, with
    `day_of_week` constrained to 1 (Monday) through 7 (Sunday) and unique per
    `(tenant_id, shift_id)`.
  - `vrmhr_shift.shift_assignments` - effective-dated assignments with
    `effective_from`, optional `effective_to`, `assigned_by`, and
    `change_reason`.
  - Composite tenant foreign keys to `tenant_tenants`, `emp_employees`,
    `shift_shifts`, and `tenant_users`; a cross-tenant employee, shift, or
    assigning user cannot be referenced.
  - `ex_shift_assignments_no_overlap` GiST exclusion constraint over
    `(tenant_id WITH =, employee_id WITH =, daterange(effective_from,
    effective_to, '[]') WITH &&) WHERE is_deleted = FALSE`. The `btree_gist`
    extension supplies the equality operator classes for the UUID columns.
  - Tenant-leading indexes for active-shift lookup, working-day lookup,
    employee assignment history, and shift assignment history; a partial
    unique index on `(tenant_id, shift_code) WHERE is_deleted = FALSE`.
- **V15** `shift_rls_grants_and_seeds.sql`
  - `ENABLE` + `FORCE ROW LEVEL SECURITY` on all three shift tables with the
    standard policy `tenant_id = NULLIF(current_setting('app.tenant_id', true),
    '')::uuid` and the same `WITH CHECK`.
  - `vrevium_runtime` receives schema usage, table DML grants, sequence usage,
    and matching default privileges. The runtime role remains `NOBYPASSRLS`.
  - Five new permission codes: `SHIFT_READ` (ID `...240`), `SHIFT_WRITE`
    (`...241`), `SHIFT_ASSIGNMENT_READ` (`...242`),
    `SHIFT_ASSIGNMENT_WRITE` (`...243`), and `SHIFT_SELF_READ` (`...244`).
  - Role mapping: `TENANT_ADMIN` and `HR_ADMIN` receive all five; `MANAGER`
    receives `SHIFT_READ` and `SHIFT_SELF_READ`; `EMPLOYEE` receives
    `SHIFT_SELF_READ`. The legacy Phase 2 codes `SHIFT_MANAGE` and
    `OWN_SHIFT_VIEW` remain untouched and unused by Phase 5 endpoints.
- V1-V13 are unchanged.

### Backend

Package `com.vrevium.hris.shift`:

- **Entities and repositories:** `Shift`, `ShiftWorkingDay`, `ShiftAssignment`
  with `ShiftRepository`, `ShiftWorkingDayRepository`, and
  `ShiftAssignmentRepository`.
- **Services:** `ShiftService` for shift CRUD, status changes, and deletion;
  `ShiftAssignmentService` for effective-dated assignment lifecycle and
  self-service; `ShiftAccessGuard` for object-level self/assignment access.
- **Mapping and validation:** `ShiftMapper`, `ShiftViewAssembler`, and
  `ShiftValidation` for normalization, stable error codes, and database
  constraint translation.
- **Controllers:** `ShiftController` and `EmployeeShiftAssignmentController`.
- **Endpoints:**
  - `GET/POST /api/v1/shifts`, `GET/PUT/DELETE /api/v1/shifts/{shiftId}`,
    `PATCH /api/v1/shifts/{shiftId}/status`;
  - `GET /api/v1/shifts/{shiftId}/assignments`;
  - `GET/POST /api/v1/employees/{employeeId}/shift-assignments`,
    `GET .../current`, and `PATCH .../{assignmentId}/end`;
  - `GET /api/v1/shifts/me` for self-service.
- **Behavior:**
  - Shift codes are trimmed, uppercased, and unique per tenant among
    non-deleted rows. Duplicate codes return `409 CODE_ALREADY_EXISTS`.
  - `workingDays` is required; empty, duplicate, and out-of-range lists are
    rejected. Accepted days are stored ascending (D-27).
  - Shift update replaces the working-day rows and never rewrites assignment
    rows (D-28). A shift with any assignment history cannot be deleted; the
    service returns `409 SHIFT_IN_USE` and instructs deactivation instead.
  - Assignment ranges are inclusive. A service pre-check and the GiST
    exclusion constraint both guard overlap; SQLState `23P01` maps to
    `409 SHIFT_ASSIGNMENT_OVERLAP`.
  - `GET .../current` returns `204 No Content` when no assignment is effective
    on the requested date. `asOf` defaults to "today" in the
    organization-profile timezone, falling back to the server date.
  - Current-shift responses include `asOfDate`, `endsAtLocal`, and
    `endsAtNextDay`. For overnight shifts, `endsAtLocal` resolves to the next
    calendar day without changing the stored `start_time`/`end_time`.
  - `GET /api/v1/shifts/me` returns only the authenticated employee's current
    assignment and history. An account without a linked employee profile
    receives `404 NOT_FOUND`.
  - Shift times carry no timezone. The organization profile is the only
    timezone source (D-29).

### Frontend

- `frontend/src/modules/shifts/` contains the API client, TypeScript types,
  formatting helpers, and five components/pages:
  - `ShiftsPage` - search, status filter, pagination, active/inactive badges,
    and a write-gated "New shift" action;
  - `ShiftFormPage` - create/edit form using React Hook Form and Zod, including
    working-day selection and client-side time validation;
  - `ShiftDetailPage` - shift summary, working days, weekly offs, assignment
    history, status toggle, edit, and delete actions;
  - `EmployeeShiftPanel` - current shift, assignment history, and assign/end
    forms, rendered as a third "Shift" tab on `EmployeeDetailPage` for
    `SHIFT_ASSIGNMENT_READ` or `SHIFT_SELF_READ`;
  - `MyShiftPage` - self-service current shift and history with "not linked"
    and empty states.
- Routes: `/dashboard/shifts`, `/dashboard/shifts/new`,
  `/dashboard/shifts/:shiftId`, `/dashboard/shifts/:shiftId/edit`, and
  `/dashboard/my-shift`, each protected by the matching permission.
- Navigation: "My Shift" in the Main section (`SHIFT_SELF_READ`) and "Shifts"
  in the People section (`SHIFT_READ`).
- All pages handle loading, empty, and error states. No new UI libraries were
  added.

### Tests

- **Backend:** five new integration-test classes, 14 tests total:
  - `ShiftCrudIT` (3) - create/list/update/deactivate/delete, duplicate code
    and working-day validation, history preservation, and delete blocking;
  - `ShiftAssignmentIT` (2) - assign/current/history/end lifecycle, inactive
    shift and unknown reference rejection;
  - `ShiftOvernightIT` (2) - overnight wall-clock preservation,
    `endsAtLocal`/`endsAtNextDay`, and equal start/end rejection;
  - `ShiftRlsIT` (4) - forced RLS and runtime role, tenant isolation,
    cross-tenant composite foreign keys, and permission seeds;
  - `ShiftVisibilityIT` (3) - self-service own-only access, missing employee
    profile, and platform-administrator rejection.
- **Frontend:** five Vitest files, 17 tests total, covering the shift list,
  form, detail, employee panel, and self-service page.
- **Playwright:** `frontend/e2e/shift-smoke.spec.ts` registers a tenant,
  creates an overnight shift, creates an employee linked to the signed-in
  account, assigns the shift, and verifies the My Shift view. It is tagged
  `@smoke` and intentionally local-only.

### Docs

Updated `API_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`,
`SECURITY.md`, and `MASTER_ROADMAP.md`, and added this report. `README.md`,
`docs/PHASE_1_REPORT.md`, `docs/PHASE_2_REPORT.md`, `docs/PHASE_3_REPORT.md`,
`docs/PHASE_4_REPORT.md`, and `docs/PHASE_4.5_REPORT.md` are unchanged.
Migrations V1-V13 are unchanged.

## Verification

| Check | Command | Result |
|-------|---------|--------|
| Flyway migrations | Integration-test startup on `postgres:17` | 15 migrations validated and applied to `v15` (PostgreSQL 17.12) |
| Backend tests | `mvn test` | 45 tests, 0 failures, 0 errors, 0 skipped across 12 test classes |
| Shift backend tests | `mvn -Dtest='Shift*IT' test` | 14 tests, 0 failures, 0 errors, 0 skipped across 5 test classes |
| Frontend type-check | `npx tsc --noEmit` | Pass |
| Frontend lint | `npm run lint` | Pass, no warnings |
| Frontend tests | `npm test` | 17 files, 64 tests passed |
| Frontend build | `npm run build` | Pass (`tsc -b` + Vite production build) |
| Playwright smoke | `npx playwright test e2e/shift-smoke.spec.ts` | Added; not executed in this verification run (requires dev backend on `:8080` and frontend on `:5173`) |
| README / Phase 1-4.5 reports | `git diff --name-only -- README.md docs/PHASE_1_REPORT.md docs/PHASE_2_REPORT.md docs/PHASE_3_REPORT.md docs/PHASE_4_REPORT.md docs/PHASE_4.5_REPORT.md` | No changes |
| V1-V13 migrations | `git status --short -- backend/src/main/resources/db/migration` | No changes; only V14-V15 are new |
| Disabled tests | `grep -rn "@Disabled" backend/src/test` | No matches |
| Time Handling section | `grep -c "## Time Handling" docs/DATABASE_DESIGN.md` | 1 |
| Mojibake | Search docs and migrations for common mojibake sequences | None |

## Decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| D-27 | Every shift requires at least one working day; empty, duplicate, and out-of-range day lists are rejected and accepted days are stored ascending | Prevents shifts without a usable weekly pattern while keeping the stored configuration deterministic |
| D-28 | Shift edits update only the shift definition and working days; assignment rows are never rewritten or re-dated, and shifts with assignment history are deactivated instead of deleted | Preserves assignment history and avoids silent changes to past employee schedules |
| D-29 | Shift times are wall-clock values in the organization-profile timezone only; there is no per-shift timezone and overnight shifts are never normalized | Keeps scheduling aligned with the tenant's single timezone and avoids ambiguous stored instants |

## Corrections Applied During Phase 5

| Issue found | Resolution |
|-------------|------------|
| V15 initially granted `MANAGER` shift write access during development | Corrected before commit: `MANAGER` receives only `SHIFT_READ` and `SHIFT_SELF_READ` |
| Re-inserting working days on shift update could collide with the unique day constraint | Working days are physically deleted for the shift and reinserted inside the same transaction |
| Deleting a shift referenced by assignment history would orphan the history | Deletion is rejected with `SHIFT_IN_USE`; the API directs callers to deactivate the shift |
| A missing current assignment could be confused with a missing employee | `GET .../current` returns `204 No Content`; missing employees and shifts still return `404 NOT_FOUND` |
| `ShiftFormPage` retained an unused `inputClasses` constant | Removed after lint reported it |

## Known Limitations / Carry-over

- **Employee accounts are not provisioned.** `/shifts/me` and employee-scoped
  shift reads map the authenticated email to `official_email` (D-25).
  Tenant-user provisioning for employees remains deferred.
- **Shift definitions are not versioned.** Assignment rows are preserved, but
  reading an old assignment uses the shift's current definition. A versioned
  shift history is deferred (D-28).
- **Working days are a fixed weekly pattern.** There is no holiday calendar or
  date-specific weekly-off override yet.
- **No bulk assignment or roster planning.** Assignments are created one
  employee at a time.
- **No attendance integration yet.** Phase 6 will consume the current-shift
  contract, including `endsAtLocal` and `endsAtNextDay`.
- **Legacy shift permissions remain unused.** `SHIFT_MANAGE` and
  `OWN_SHIFT_VIEW` stay in the Phase 2 catalog; Phase 5 authorizes with the
  five new codes.
- **Playwright Phase 5 smoke is local-only.** The spec requires the dev backend
  and frontend and is not run in CI.

## Next Phase

Phase 6 is not started. No Phase 6 code, migrations, or documentation were
added.
