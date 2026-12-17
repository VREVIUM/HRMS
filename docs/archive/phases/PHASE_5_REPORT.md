# Phase 5 Report - Shift Management

## Status

Branch: `feat/phase-5-shift`, created from `dev`. Phase 5 is **complete**,
including the pre-Phase-6 recheck. The shift schema migrations (V14-V16), backend
module, permission and RLS wiring, frontend pages, automated tests, Playwright
smoke flow, and documentation sync are implemented and verified. Phase 6 is not
started.

The final verification run reports **49 backend tests across 12 test classes
(0 skipped, 0 failures, 0 errors)**, including **18 Phase 5 shift tests across 5
classes**, and **68 frontend Vitest tests across 17 files (0 failures)**,
including **21 shift tests across 5 files**. TypeScript type-check, lint, and
the production build pass. The Playwright Phase 5 smoke flow was executed
locally against the dev stack and passed; it remains local-only and is not
CI-gated because it requires a running backend, a running frontend, and the
development email-capture endpoint.

## Delivered

### Database (V14-V16)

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
- **V16** `shift_applicable_work_location.sql` (recheck)
  - Adds nullable `shift_shifts.applicable_work_location_id`. `NULL` means the
    shift applies to every work location in the tenant (D-30).
  - Adds the tenant-leading composite foreign key
    `(tenant_id, applicable_work_location_id)` to
    `vrmhr_org.org_work_locations (tenant_id, work_location_id)`.
  - Adds the partial index
    `ix_shift_shifts_tenant_applicable_location` on
    `(tenant_id, applicable_work_location_id) WHERE
    applicable_work_location_id IS NOT NULL AND is_deleted = FALSE`.
  - The existing forced RLS on `shift_shifts` covers the new column; no policy
    was weakened.
- V1-V15 are unchanged.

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
  - `applicableWorkLocationId` is optional. A supplied location must belong to
    the tenant and be active: `404 WORK_LOCATION_NOT_FOUND` for missing or
    deleted locations and `400 WORK_LOCATION_INACTIVE` for inactive ones. The
    response also resolves `applicableWorkLocationName` with a batched lookup
    so lists and details do not issue a query per row (D-30).
  - The shift list accepts an exact-match `applicableWorkLocationId` filter.
    Without the filter all shifts are returned; a shift with no applicable
    location is not returned when filtering by a specific location.
  - Shift update replaces the working-day rows and never rewrites assignment
    rows (D-28). A shift with any assignment history cannot be deleted; the
    service returns `409 SHIFT_IN_USE` and instructs deactivation instead.
  - Assignment enforces the shift's work-location scope. When the shift names a
    location and the employee's `work_location_id` is null or different, the
    request is rejected with `400 WORK_LOCATION_MISMATCH` before the insert
    (D-31). A shift with no applicable location accepts employees at any
    location.
  - Assignment ranges are inclusive. A service pre-check and the GiST
    exclusion constraint both guard overlap; SQLState `23P01` maps to
    `409 SHIFT_ASSIGNMENT_OVERLAP`.
  - Reassignment with a later `effectiveFrom` auto-closes the employee's
    previous open assignment on `effectiveFrom - 1 day` in the same transaction
    before inserting the new row. Reusing the same start date is not
    auto-closed and returns `409 SHIFT_ASSIGNMENT_OVERLAP` (D-32). The
    behaviour is controlled by
    `app.shift.auto-close-previous-on-reassign` (default `true`); the GiST
    exclusion constraint remains authoritative.
  - Assignment history is ordered `effectiveFrom DESC, createdAt DESC`.
  - `GET .../current` returns `204 No Content` when no assignment is effective
    on the requested date. `asOf` defaults to "today" in the
    organization-profile timezone, falling back to the server date.
  - Current-shift responses include `asOfDate`, `endsAtLocal`, and
    `endsAtNextDay`. For overnight shifts, `endsAtLocal` resolves to the next
    calendar day without changing the stored `start_time`/`end_time`.
  - Shift detail and list responses include `workingDaysSummary` and
    `weeklyOffSummary`; detail tests assert both summaries and the overnight
    list row carries the next-day indicator.
  - `GET /api/v1/shifts/me` returns only the authenticated employee's current
    assignment and history. An account without a linked employee profile
    receives `404 NOT_FOUND`.
  - Shift times carry no timezone. The organization profile is the only
    timezone source (D-29).

### Frontend

- `frontend/src/modules/shifts/` contains the API client, TypeScript types,
  formatting helpers, and five components/pages:
  - `ShiftsPage` - search, status filter, applicable work-location filter,
    pagination, active/inactive badges, and a write-gated "New shift" action;
  - `ShiftFormPage` - create/edit form using React Hook Form and Zod, including
    working-day and applicable work-location selection; the location select is
    enabled only when the user holds `ORG_WORK_LOCATION_READ`;
  - `ShiftDetailPage` - shift summary, working days, weekly offs, applicable
    location, assignment history, status toggle, edit, and delete actions;
  - `EmployeeShiftPanel` - current shift, assignment history, and assign/end
    forms, rendered as a third "Shift" tab on `EmployeeDetailPage` for
    `SHIFT_ASSIGNMENT_READ` or `SHIFT_SELF_READ`; it warns when the employee's
    work location differs from the selected shift's applicable location;
  - `MyShiftPage` - self-service current shift and history with "not linked"
    and empty states, plus the overnight "ends on the next calendar day"
    marker.
- Routes: `/dashboard/shifts`, `/dashboard/shifts/new`,
  `/dashboard/shifts/:shiftId`, `/dashboard/shifts/:shiftId/edit`, and
  `/dashboard/my-shift`, each protected by the matching permission.
- Navigation: "My Shift" in the Main section (`SHIFT_SELF_READ`) and "Shifts"
  in the People section (`SHIFT_READ`).
- All pages handle loading, empty, and error states. No new UI libraries were
  added.

### Tests

- **Backend:** five new integration-test classes, 18 tests total:
  - `ShiftCrudIT` (5) - create/list/update/deactivate/delete, duplicate code
    and working-day validation, history preservation, delete blocking,
    applicable-location validation/resolution/filtering, and the overnight list
    row with the next-day indicator;
  - `ShiftAssignmentIT` (4) - assign/current/history/end lifecycle, inactive
    shift and unknown reference rejection, work-location mismatch rejection,
    and auto-close of the previous open assignment on reassignment;
  - `ShiftOvernightIT` (2) - overnight wall-clock preservation,
    `endsAtLocal`/`endsAtNextDay`, and equal start/end rejection;
  - `ShiftRlsIT` (4) - forced RLS and runtime role, tenant isolation,
    cross-tenant composite foreign keys, and permission seeds;
  - `ShiftVisibilityIT` (3) - self-service own-only access, missing employee
    profile, and platform-administrator rejection.
  - `TenantHeaderRejectionFilterTest` (3, existing) confirms production
    rejects `X-Tenant-ID` and `X-Test-Tenant-Id` with
    `400 TENANT_HEADER_NOT_ALLOWED`.
- **Frontend:** five Vitest files, 21 tests total, covering the shift list,
  form, detail, employee panel, and self-service page.
- **Playwright:** `frontend/e2e/shift-smoke.spec.ts` registers a tenant,
  creates an overnight shift, creates an employee linked to the signed-in
  account, assigns the shift, and verifies the My Shift view. It is tagged
  `@smoke`, remains local-only, and was executed successfully against the dev
  stack.

### Per-Class Test Coverage

| Backend class | Tests | Primary coverage |
|---------------|-------|------------------|
| `ShiftCrudIT` | 5 | CRUD, working days, duplicate code, location scope/filter, overnight list indicator |
| `ShiftAssignmentIT` | 4 | Assignment lifecycle, mismatch rejection, auto-close, inactive/unknown references |
| `ShiftOvernightIT` | 2 | Wall-clock preservation, next-day resolution, equal start/end |
| `ShiftRlsIT` | 4 | Forced RLS, runtime role, tenant isolation, composite FKs, permission seeds |
| `ShiftVisibilityIT` | 3 | Self-service isolation, missing employee profile, platform-admin rejection |
| **Shift total** | **18** | |
| Other backend classes | 31 | Auth, registration, organization, employees, platform health, tenant isolation, tenant-header rejection |
| **Backend total** | **49** | |

| Frontend test file | Tests | Primary coverage |
|--------------------|-------|------------------|
| `ShiftsPage.test.tsx` | 5 | List/search/status/location filter, pagination, permission gating |
| `ShiftFormPage.test.tsx` | 4 | Create/edit validation, working days, applicable location |
| `ShiftDetailPage.test.tsx` | 5 | Summary, working days/offs, location, assignments, status/delete |
| `EmployeeShiftPanel.test.tsx` | 4 | Assign/end, history, location mismatch warning |
| `MyShiftPage.test.tsx` | 3 | Current shift, overnight marker, history, not-linked state |
| **Shift total** | **21** | |
| Other frontend files | 47 | Existing auth, organization, employee, and shared UI tests |
| **Frontend total** | **68** | |

### Docs

Updated `API_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`,
`SECURITY.md`, `MASTER_ROADMAP.md`, and this report. `README.md`,
`docs/PHASE_1_REPORT.md`, `docs/PHASE_2_REPORT.md`, `docs/PHASE_3_REPORT.md`,
`docs/PHASE_4_REPORT.md`, and `docs/PHASE_4.5_REPORT.md` are unchanged.
Migrations V1-V15 are unchanged; V16 is the only new migration in the recheck.

## Recheck Corrections (Before Phase 6)

| Gap found | Resolution |
|-----------|------------|
| A shift had no work-location scope | Added V16 nullable `applicable_work_location_id`, DTO field/name resolution, exact-match list filter, and frontend select/list/detail/warning support (D-30) |
| Assignment did not enforce the shift's location | Added backend rejection with `400 WORK_LOCATION_MISMATCH` when the shift is location-scoped and the employee location is null or different (D-31) |
| Reassigning to a later date required a manual end first | Added same-transaction auto-close of the previous open range to `effectiveFrom - 1 day`; same-start-date remains `409 SHIFT_ASSIGNMENT_OVERLAP`; configurable by `app.shift.auto-close-previous-on-reassign` (D-32) |
| Playwright smoke had been added but never executed | Executed against the local dev stack; tightened two ambiguous selectors (`#employee-shift-panel` scope and `.first()` for the My Shift name) and recorded the passing transcript |
| Shift IT coverage lacked the recheck behaviours | Added location validation/filtering, overnight list indicator, mismatch, and auto-close tests (14 to 18 shift tests) and recorded the per-class table |
| Detail/self-service polish was implicit | Confirmed `workingDaysSummary`/`weeklyOffSummary` on detail, assignment ordering, production tenant-header rejection, and the My Shift overnight marker with explicit assertions/coverage |
| Assembler could throw a null-pointer on a null location key | Added a `locationName(Map, UUID)` helper that returns null without calling `Map.of().get(null)` |

### Corrections Applied During the Original Phase 5

| Issue found | Resolution |
|-------------|------------|
| V15 initially granted `MANAGER` shift write access during development | Corrected before commit: `MANAGER` receives only `SHIFT_READ` and `SHIFT_SELF_READ` |
| Re-inserting working days on shift update could collide with the unique day constraint | Working days are physically deleted for the shift and reinserted inside the same transaction |
| Deleting a shift referenced by assignment history would orphan the history | Deletion is rejected with `SHIFT_IN_USE`; the API directs callers to deactivate the shift |
| A missing current assignment could be confused with a missing employee | `GET .../current` returns `204 No Content`; missing employees and shifts still return `404 NOT_FOUND` |
| `ShiftFormPage` retained an unused `inputClasses` constant | Removed after lint reported it |

## Decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| D-27 | Every shift requires at least one working day; empty, duplicate, and out-of-range day lists are rejected and accepted days are stored ascending | Prevents shifts without a usable weekly pattern while keeping the stored configuration deterministic |
| D-28 | Shift edits update only the shift definition and working days; assignment rows are never rewritten or re-dated, and shifts with assignment history are deactivated instead of deleted | Preserves assignment history and avoids silent changes to past employee schedules |
| D-29 | Shift times are wall-clock values in the organization-profile timezone only; there is no per-shift timezone and overnight shifts are never normalized | Keeps scheduling aligned with the tenant's single timezone and avoids ambiguous stored instants |
| D-30 | A shift may target one optional work location; `NULL` means all locations. The scope is stored on the shift with a tenant-leading composite FK and an exact-match list filter; there is no `branch_id` scope and no snapshot in assignments | Keeps the scope where the definition lives and avoids a branch hierarchy the product has not introduced |
| D-31 | A location-scoped shift can only be assigned to an employee whose `work_location_id` matches; a different or missing location returns `400 WORK_LOCATION_MISMATCH` | Prevents schedules that contradict the employee's actual work location while leaving unscoped shifts flexible |
| D-32 | Reassigning with a later `effectiveFrom` auto-closes the previous open assignment on the day before; same-start-date requests remain `409 SHIFT_ASSIGNMENT_OVERLAP`, and the GiST constraint stays authoritative | Removes a manual step without rewriting history or weakening the overlap guard |

## Known Limitations / Carry-over

- **Employee accounts are not provisioned.** `/shifts/me` and employee-scoped
  shift reads map the authenticated email to `official_email` (D-25).
  Tenant-user provisioning for employees remains deferred.
- **Shift definitions are not versioned.** Assignment rows are preserved, but
  reading an old assignment uses the shift's current definition. A versioned
  shift history is deferred (D-28).
- **Shift scoping is one location or all.** A shift cannot target multiple named
  locations or a branch group; that broader targeting model is deferred (D-30).
- **Working days are a fixed weekly pattern.** There is no holiday calendar or
  date-specific weekly-off override yet.
- **No bulk assignment or roster planning.** Assignments are created one
  employee at a time.
- **No attendance integration yet.** Phase 6 will consume the current-shift
  contract, including `endsAtLocal` and `endsAtNextDay`.
- **Legacy shift permissions remain unused.** `SHIFT_MANAGE` and
  `OWN_SHIFT_VIEW` stay in the Phase 2 catalog; Phase 5 authorizes with the
  five new codes.
- **Playwright Phase 5 smoke is local-only.** The spec was executed against the
  dev stack but is not CI-gated.

## Verification

| Check | Command | Result |
|-------|---------|--------|
| Flyway migrations | Integration-test startup on `postgres:17` | 16 migrations validated and applied through `v16` (PostgreSQL 17.12) |
| Backend tests | `mvn -q -DskipTests=false test` | 49 tests, 0 failures, 0 errors, 0 skipped across 12 test classes |
| Shift backend tests | Surefire aggregate for `Shift*IT` | 18 tests, 0 failures, 0 errors, 0 skipped across 5 test classes |
| Frontend type-check | `npx tsc --noEmit` | Pass |
| Frontend lint | `npm run lint` | Pass (oxlint, no findings) |
| Frontend tests | `npm test` | 17 files, 68 tests passed |
| Shift frontend tests | `npx vitest run src/modules/shifts` | 5 files, 21 tests passed |
| Frontend build | `npm run build` | Pass (`tsc -b` + Vite production build); only the existing chunk-size warning |
| Playwright smoke | `npx playwright test e2e/shift-smoke.spec.ts` | 1 passed against the local dev stack |
| README / Phase 1-4.5 reports | `git diff --name-only -- README.md docs/PHASE_1_REPORT.md docs/PHASE_2_REPORT.md docs/PHASE_3_REPORT.md docs/PHASE_4_REPORT.md docs/PHASE_4.5_REPORT.md` | No changes |
| V1-V15 migrations | `git status --short -- backend/src/main/resources/db/migration` | No changes; V16 is the only new migration |
| Disabled tests | `rg -n "@Disabled" backend/src/test` | No matches |
| Time Handling section | `rg -c "## Time Handling" docs/DATABASE_DESIGN.md` | 1 |
| Mojibake | Search docs and migrations for common mojibake sequences | None |

## Verification Transcript (2026-12-05)

Backend suite:

```text
mvn -q -DskipTests=false test
...
com.vrevium.hris.auth.AuthFlowIT                          Total 11  Fail 0  Err 0  Skip 0
com.vrevium.hris.auth.TenantRegistrationIT                Total  3  Fail 0  Err 0  Skip 0
com.vrevium.hris.emp.EmployeeHistoryIT                    Total  2  Fail 0  Err 0  Skip 0
com.vrevium.hris.org.OrgCoreHrIT                          Total  6  Fail 0  Err 0  Skip 0
com.vrevium.hris.platform.HealthEndpointIT                Total  2  Fail 0  Err 0  Skip 0
com.vrevium.hris.security.TenantHeaderRejectionFilterTest Total  3  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftAssignmentIT                  Total  4  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftCrudIT                        Total  5  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftOvernightIT                   Total  2  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftRlsIT                         Total  4  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftVisibilityIT                  Total  3  Fail 0  Err 0  Skip 0
com.vrevium.hris.tenant.TenantIsolationIT                 Total  4  Fail 0  Err 0  Skip 0
Total: 49 tests, 0 failures, 0 errors, 0 skipped
```

Frontend tests:

```text
npx vitest run src/modules/shifts
Test Files  5 passed (5)
Tests       21 passed (21)

npm test
Test Files  17 passed (17)
Tests       68 passed (68)
```

Playwright smoke:

```text
npx playwright test e2e/shift-smoke.spec.ts --reporter=list

Running 1 test using 1 worker

  ✓  1 [chromium] › e2e\shift-smoke.spec.ts:15:3 › @smoke Phase 5 shift management › creates an overnight shift, assigns it and reads it on My Shift (6.8s)

  1 passed (8.3s)
```

Quality gates:

```text
npx tsc --noEmit   -> PASS
npm run lint       -> PASS (oxlint, no findings)
npm run build      -> PASS (270 modules transformed, built in 3.71s; chunk-size warning only)
rg -n "@Disabled" backend/src/test                 -> no matches
rg -c "## Time Handling" docs/DATABASE_DESIGN.md   -> 1
mojibake scan over docs and migrations             -> no matches
```

## Next Phase

Phase 6 is not started. No Phase 6 code, migrations, or documentation were
added.
