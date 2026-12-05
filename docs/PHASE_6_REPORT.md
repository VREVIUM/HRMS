# Phase 6 Report - Attendance Management

## Status

Branch: `feat/phase-6-attendance`, created from `dev`. Phase 6 is **complete**.
The attendance schema migrations (V17-V19), backend `att` module, permission and
RLS wiring, frontend pages, automated tests, Playwright smoke flow, and
documentation sync are implemented and verified. Phase 7 is not started.

The final verification run reports **87 backend tests across 16 test classes (0
skipped, 0 failures, 0 errors)**, including **38 Phase 6 attendance tests across
4 classes**, and **96 frontend Vitest tests across 22 files (0 failures)**,
including **28 attendance tests across 5 files**. TypeScript type-check, lint,
and the production build pass. The Playwright Phase 6 smoke flow was executed
locally against the dev stack and passed; it remains local-only and is not
CI-gated because it requires a running backend, a running frontend, and the
development email-capture endpoint.

## Delivered

### Database (V17-V19)

- **V17** `create_attendance_core.sql`
  - `vrmhr_att.att_policies` - one attendance policy per tenant with standard
    start/end times, grace and early-departure grace, half/full-day thresholds,
    `weekly_off_days` (`INT[]`), regularization look-back days, description, and
    the mandatory common columns. `UNIQUE (tenant_id)` enforces one policy and
    doubles as the tenant-leading lookup index.
  - `vrmhr_att.att_holidays` - tenant-wide or location-scoped holidays with a
    nullable `applicable_work_location_id` and a composite tenant FK to
    `vrmhr_org.org_work_locations`. A `NULLS NOT DISTINCT` partial unique index
    on `(tenant_id, holiday_date, applicable_work_location_id) WHERE is_deleted
    = FALSE` enforces one row per date and scope.
  - `vrmhr_att.att_records` - one live record per employee per attendance date
    (`UNIQUE (tenant_id, employee_id, attendance_date)`), snapshotting the shift
    id/code/name, wall-clock times, overnight flag, expected instants, break
    minutes, check-in/check-out instants and sources, worked/late/early minutes,
    and the attendance status. Status matrix checks enforce D-34/D-35.
  - `vrmhr_att.att_attendance_history` - append-only audit trail with JSONB
    `old_value`/`new_value`, `effective_from`, `changed_by`, `change_reason`,
    and no update/delete/active columns. A `BEFORE UPDATE OR DELETE` trigger
    raises unconditionally (D-37).
  - Composite tenant FKs to `tenant_tenants`, `emp_employees`, and
    `shift_shifts`; tenant-leading indexes for status/date queries, employee
    history, and the open-check-in lookup.
- **V18** `create_attendance_workflow.sql`
  - `vrmhr_att.att_regularization_requests` - employee correction workflow with
    requested check-in/check-out, `PENDING`/`APPROVED`/`REJECTED` state, reason,
    reviewer fields, and a nullable `attendance_id`. Review-state checks require
    an approved request to point at its record and reject a pending/rejected one
    from doing so. A partial unique index allows one pending request per
    employee per date.
  - `vrmhr_att.att_period_locks` - manual lock episodes with `lock_year`,
    `lock_month`, `locked`, lock/reopen actor and timestamp fields. A partial
    unique index allows one active lock per tenant per month; reopened episodes
    remain as history (D-36).
  - Composite tenant FKs to employees, attendance records, and reviewing/locking
    tenant users.
- **V19** `attendance_rls_grants_and_seeds.sql`
  - `ENABLE` + `FORCE ROW LEVEL SECURITY` on all six attendance tables with the
    standard policy `tenant_id = NULLIF(current_setting('app.tenant_id', true),
    '')::uuid` and the same `WITH CHECK`.
  - `vrevium_runtime` receives schema usage, table DML grants, sequence usage,
    trigger-function execute, and matching default privileges. The runtime role
    remains `NOBYPASSRLS`.
  - Default-policy backfill for every non-deleted tenant using
    `ON CONFLICT (tenant_id) DO NOTHING`, with per-tenant `app.tenant_id` set
    because FORCE RLS applies to the migration owner.
  - 13 attendance permissions (`...245`-`...257`) mapped to `TENANT_ADMIN` and
    `HR_ADMIN` (all 13), `MANAGER` (8), and `EMPLOYEE` (4). No sample attendance
    records, holidays, or locks are seeded.
- V1-V16 are unchanged.

### Backend

Package `com.vrevium.hris.att`:

- **Entities and repositories:** `AttendanceRecord`, `AttendancePolicy`,
  `AttendanceHoliday`, `AttendanceRegularizationRequest`,
  `AttendancePeriodLock`, and `AttendanceHistory` with Spring Data repositories.
  The history repository exposes insert/read only.
- **Services:** `AttendancePolicyService`, `AttendanceHolidayService`,
  `AttendanceRecordService`, `AttendanceRegularizationService`,
  `AttendancePeriodLockService`, `AttendanceCalculationService`, and
  `AttendanceAccessGuard`.
- **Mapping and validation:** `AttendanceMapper` and `AttendanceValidation` for
  normalization, the status matrix, stable error codes, and unique-violation
  translation.
- **Controllers:** `AttendanceController`, `AttendanceRegularizationController`,
  `AttendancePolicyController`, `AttendanceHolidayController`, and
  `AttendancePeriodLockController`.
- **Endpoints:**
  - `POST /api/v1/attendance/check-in`, `POST /api/v1/attendance/check-out`,
    `GET /api/v1/attendance/me`, `GET /api/v1/attendance/summary`;
  - `GET /api/v1/attendance`, `GET /api/v1/attendance/{attendanceId}`,
    `GET /api/v1/attendance/{attendanceId}/history`;
  - `POST /api/v1/attendance`, `PUT /api/v1/attendance/{attendanceId}`;
  - `POST /api/v1/attendance/regularization`,
    `GET /api/v1/attendance/regularization/me`,
    `GET /api/v1/attendance/regularization`,
    `GET /api/v1/attendance/regularization/{requestId}`,
    `POST .../{requestId}/approve`, `POST .../{requestId}/reject`;
  - `GET/PUT /api/v1/attendance/policies/current`;
  - `GET/POST /api/v1/attendance/holidays`, `PUT/DELETE
    /api/v1/attendance/holidays/{holidayId}`;
  - `GET/POST /api/v1/attendance/period-locks`, `POST
    /api/v1/attendance/period-locks/{periodLockId}/reopen`.
- **Behavior:**
  - Check-in derives the attendance date with D-33: the previous day's overnight
    tail wins when the local time is before yesterday's shift end; otherwise the
    current tenant date is used. The policy standard window is the no-shift
    fallback. The record snapshots the expected window and break minutes.
  - Check-out recomputes worked minutes as elapsed minutes minus the snapshotted
    break and derives `PRESENT`/`WORK_FROM_HOME` at or above the policy full-day
    threshold, otherwise `HALF_DAY`. Late minutes use the shift grace; early
    departure uses the policy early-departure grace.
  - Manual entry and correction enforce the status matrix. Presence statuses
    require a check-in; non-presence statuses cannot carry timestamps;
    `NOT_MARKED` cannot be set manually; a conflicting non-placeholder record
    returns `409 ATTENDANCE_ALREADY_EXISTS`.
  - Regularization creation enforces the future-date, policy look-back, locked
    period, timestamp order, and one-pending-per-date rules. Approval applies the
    requested stamps, recalculates metrics, writes a
    `REGULARIZATION_APPROVED` history row, and updates the request in one
    transaction. Rejection writes no attendance change.
  - Period locks are manual. Self check-in/check-out and self-service
    regularization creation are blocked by an active lock, and approval is
    blocked until reopen. Authorized HR corrections remain possible and audited.
  - Monthly summaries derive calendar holidays and weekly offs from the holiday
    calendar, active shift pattern (or policy weekly offs), and the policy up to
    today, while counting explicit records by their stored status. Future dates
    are excluded from derived counts.
  - `AttendanceAccessGuard` resolves self by `official_email`, enforces self and
    reporting-chain object access, and limits team readers to direct/indirect
    reports up to 50 levels.
  - `TenantService.registerTenant` creates the default attendance policy in the
    same provisioning transaction.
  - Tenant identity comes from the JWT only; platform administrators receive
    `403 FORBIDDEN` through the tenant check.

### Frontend

- `frontend/src/modules/attendance/` contains the API client, TypeScript types,
  formatting helpers, and eight pages:
  - `MyAttendancePage` - today's status, check-in/check-out, monthly records and
    summary, loading/empty/error states;
  - `MyRegularizationPage` - own request history and a validated create form;
  - `AttendanceListPage` - HR/team record list with date, employee, and status
    filters, pagination, and permission-aware actions;
  - `AttendanceDetailPage` - record summary, metrics, expected window, and
    append-only history, with an HR correction form;
  - `RegularizationReviewPage` - pending/reviewed queue with approve/reject
    actions and review remarks;
  - `AttendancePolicyPage` - policy view/edit with React Hook Form + Zod;
  - `HolidaysPage` - holiday list and create/edit/delete actions;
  - `PeriodLocksPage` - lock list, month lock, and reopen actions.
- Routes registered under `/dashboard/attendance/*`: `my`,
  `regularization`, `records`, `records/:attendanceId`,
  `regularization/review`, `policy`, `holidays`, and `period-locks`, each
  protected by the matching permission.
- Navigation: an "Attendance" section appears only when the user holds the
  matching permissions, with separate self-service, HR/review, and
  configuration links. `DashboardLayout` supports `anyPermissions`.
- All pages handle loading, empty, and error states. No new UI libraries were
  added; React Hook Form, Zod, the shared `FormFields`, and the existing API
  client are reused.

### Tests

- **Backend:** four new integration-test classes, 38 tests total:
  - `AttendanceSelfServiceIT` (9) - check-in/check-out, overnight date
    derivation, duplicate/open-session handling, own records and summary,
    locked-period rejection, and unlinked-account handling;
  - `AttendanceHrIT` (15) - list/filter, detail/history, manual entry/correction,
    status matrix, non-presence statuses, summary aggregation, policy read/write,
    holiday CRUD and duplicate scope, and platform-admin rejection;
  - `AttendanceRegularizationIT` (9) - create/list/detail, look-back and pending
    rules, approve/reject lifecycle, history writes, locked-period blocking,
    and team-scoped review;
  - `AttendanceRlsIT` (5) - forced RLS and runtime role, cross-tenant reads and
    writes, composite tenant FKs, append-only history, and permission seeds.
- **Frontend:** five Vitest files, 28 tests total, covering the attendance list,
  my attendance, my regularization, policy, and period locks.
- **Playwright:** `frontend/e2e/attendance-smoke.spec.ts` registers a tenant,
  creates an employee linked to the signed-in account, checks in and out,
  submits a regularization request, and reviews it. It is tagged `@smoke`,
  remains local-only, and was executed successfully against the dev stack.

### Per-Class Test Coverage

| Backend class | Tests | Primary coverage |
|---------------|-------|------------------|
| `AttendanceSelfServiceIT` | 9 | Check-in/out, D-33 derivation, duplicates, own records/summary, locks, unlinked account |
| `AttendanceHrIT` | 15 | List/filter, detail/history, manual entry/correction, status matrix, summary, policy, holidays, platform-admin rejection |
| `AttendanceRegularizationIT` | 9 | Create/list/detail, window/pending rules, approve/reject, history, locks, team scope |
| `AttendanceRlsIT` | 5 | Forced RLS, runtime role, tenant isolation, composite FKs, append-only history, permission seeds |
| **Attendance total** | **38** | |
| Other backend classes | 49 | Auth, registration, organization, employees/history, shifts, platform health, tenant isolation, tenant-header rejection |
| **Backend total** | **87** | |

| Frontend test file | Tests | Primary coverage |
|--------------------|-------|------------------|
| `AttendanceListPage.test.tsx` | 6 | Filters, pagination, permission gating |
| `MyAttendancePage.test.tsx` | 6 | Check-in/out, summary, record list, empty/error states |
| `MyRegularizationPage.test.tsx` | 6 | Validation, create, own history |
| `AttendancePolicyPage.test.tsx` | 5 | View/edit, validation, permission gating |
| `PeriodLocksPage.test.tsx` | 5 | Lock/reopen, list, validation |
| **Attendance total** | **28** | |
| Other frontend files | 68 | Existing auth, organization, employee, shift, layout, and shared UI tests |
| **Frontend total** | **96** | |

### Docs

Updated `API_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`,
`SECURITY.md`, `MASTER_ROADMAP.md`, and this report. `README.md`,
`docs/PHASE_1_REPORT.md`, `docs/PHASE_2_REPORT.md`, `docs/PHASE_3_REPORT.md`,
`docs/PHASE_4_REPORT.md`, `docs/PHASE_4.5_REPORT.md`, and
`docs/PHASE_5_REPORT.md` are unchanged. V1-V16 migrations are unchanged; V17-V19
are the only new migrations.

## Decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| D-33 | Attendance date is the shift start date; an overnight-tail check-in belongs to yesterday's shift, the expected window and metrics are snapshotted, and the policy standard window is the no-shift fallback | Keeps overnight attendance deterministic and immune to later shift edits |
| D-34 | `HOLIDAY` and `WEEKLY_OFF` are non-presence statuses only when no check-in exists; explicit presence records are never overwritten, and the summary unions explicit records with derived calendar days | Preserves real work on a calendar holiday/weekly off and avoids losing manual statuses |
| D-35 | `ON_LEAVE` is manually set by HR in Phase 6; Phase 7 will wire approved leave to attendance | Keeps Phase 6 free of leave balances and approval coupling |
| D-36 | Period locks are manual month-level episodes; there is no automatic lock or batch job, and reopen ends the episode while preserving the lock/reopen trail | Keeps control with HR and avoids a scheduled job that the scope forbids |
| D-37 | Attendance history is append-only with JSONB old/new snapshots, `effective_from`, and `changed_by`; the repository exposes insert/read only and a trigger rejects update/delete | Provides a complete, non-repudiable attendance audit trail |

## Corrections Applied During Phase 6

| Issue found | Resolution |
|-------------|------------|
| Nullable `status`, `employeeId`, `from`, and `to` parameters in the regularization review query caused PostgreSQL `could not determine data type of parameter` | Added explicit HQL casts (`cast(:status as string)`, `cast(:employeeId as uuid)`, `cast(:from as date)`, `cast(:to as date)`) to both tenant and scoped queries |
| Nullable attendance-list filters had the same untyped-parameter risk | Added the same explicit casts to `AttendanceRecordRepository.searchTenant` and `searchScoped` |
| The Phase 5 employee search could fail on null filters with untyped parameters | Added explicit casts to `EmployeeRepository.search` |
| Holiday and period-lock null filters could be ambiguous | Added explicit casts to the holiday existence checks and the period-lock year filter |
| Playwright smoke initially expected `PRESENT` after a sub-threshold quick checkout | Corrected the assertion to `HALF_DAY`; a short pair never silently becomes `ABSENT` |
| The frontend form used `watch` where React Compiler/lint expected `useWatch` | Replaced it and moved lazy `Date` initialization out of render |

## Known Limitations / Carry-over

- **`ON_LEAVE` is manual.** HR sets it through attendance entry/correction;
  approved leave does not yet update attendance automatically. Phase 7 will
  wire the leave workflow (D-35).
- **Employee accounts are still not provisioned.** Attendance self-service maps
  the authenticated email to `official_email` (D-25). Tenant-user provisioning
  for employees remains deferred.
- **No biometric, GPS, selfie, device, or third-party attendance capture.**
  Check-in/check-out uses server time, and HR entry is explicit.
- **One session per day.** A single check-in/check-out pair per employee per
  attendance date is supported; multiple sessions/splits are deferred.
- **No overtime or payroll calculation.** Phase 6 stores worked/late/early
  minutes only; overtime, penalties, and payroll integration are deferred.
- **No automatic absence or period locking.** Absence is an explicit HR status
  and locks are manual month-level actions (D-34/D-36).
- **No leave integration yet.** Phase 7 will consume attendance and provide
  approved-leave status.
- **Legacy attendance permissions remain unused.** `ATTENDANCE_MANAGE`,
  `TEAM_ATTENDANCE_VIEW`, and `OWN_ATTENDANCE_VIEW` stay in the Phase 2 catalog;
  Phase 6 authorizes with the 13 new codes.
- **Playwright Phase 6 smoke is local-only.** The spec was executed against the
  dev stack but is not CI-gated.

## Verification

| Check | Command | Result |
|-------|---------|--------|
| Flyway migrations | Integration-test startup on `postgres:17` | 19 migrations validated and applied through `v19` (PostgreSQL 17.12) |
| Backend tests | `mvn -q -DskipTests=false test` | 87 tests, 0 failures, 0 errors, 0 skipped across 16 test classes |
| Attendance backend tests | Surefire aggregate for `Attendance*IT` | 38 tests, 0 failures, 0 errors, 0 skipped across 4 test classes |
| Frontend type-check | `npx tsc -b` | Pass |
| Frontend lint | `npm run lint` | Pass (no findings) |
| Frontend tests | `npm test` | 22 files, 96 tests passed |
| Attendance frontend tests | `npx vitest run src/modules/attendance` | 5 files, 28 tests passed |
| Frontend build | `npm run build` | Pass (`tsc -b` + Vite production build); only the existing chunk-size warning |
| Playwright smoke | `npx playwright test e2e/attendance-smoke.spec.ts --grep "@smoke"` | 1 passed against the local dev stack |
| README / Phase 1-5 reports | `git diff --name-only -- README.md docs/PHASE_1_REPORT.md docs/PHASE_2_REPORT.md docs/PHASE_3_REPORT.md docs/PHASE_4_REPORT.md docs/PHASE_4.5_REPORT.md docs/PHASE_5_REPORT.md` | No changes |
| V1-V16 migrations | `git status --short -- backend/src/main/resources/db/migration` | No changes; V17-V19 are the only new migrations |
| Disabled tests | `rg -n "@Disabled" backend/src/test` | No matches |

## Verification Transcript (2026-12-05)

Backend suite:

```text
mvn -q -DskipTests=false test
...
com.vrevium.hris.att.AttendanceHrIT                 Total 15  Fail 0  Err 0  Skip 0
com.vrevium.hris.att.AttendanceRegularizationIT     Total  9  Fail 0  Err 0  Skip 0
com.vrevium.hris.att.AttendanceRlsIT                Total  5  Fail 0  Err 0  Skip 0
com.vrevium.hris.att.AttendanceSelfServiceIT        Total  9  Fail 0  Err 0  Skip 0
com.vrevium.hris.auth.AuthFlowIT                    Total 11  Fail 0  Err 0  Skip 0
com.vrevium.hris.auth.TenantRegistrationIT          Total  3  Fail 0  Err 0  Skip 0
com.vrevium.hris.emp.EmployeeHistoryIT              Total  2  Fail 0  Err 0  Skip 0
com.vrevium.hris.org.OrgCoreHrIT                    Total  6  Fail 0  Err 0  Skip 0
com.vrevium.hris.platform.HealthEndpointIT          Total  2  Fail 0  Err 0  Skip 0
com.vrevium.hris.security.TenantHeaderRejectionFilterTest Total 3 Fail 0 Err 0 Skip 0
com.vrevium.hris.shift.ShiftAssignmentIT            Total  4  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftCrudIT                  Total  5  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftOvernightIT             Total  2  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftRlsIT                   Total  4  Fail 0  Err 0  Skip 0
com.vrevium.hris.shift.ShiftVisibilityIT            Total  3  Fail 0  Err 0  Skip 0
com.vrevium.hris.tenant.TenantIsolationIT           Total  4  Fail 0  Err 0  Skip 0
Total: 87 tests, 0 failures, 0 errors, 0 skipped
```

Frontend tests:

```text
npx vitest run src/modules/attendance
Test Files  5 passed (5)
Tests       28 passed (28)

npm test
Test Files  22 passed (22)
Tests       96 passed (96)
```

Playwright smoke:

```text
npx playwright test e2e/attendance-smoke.spec.ts --grep "@smoke" --reporter=line

Running 1 test using 1 worker

[1/1] [chromium] › e2e\attendance-smoke.spec.ts:14:3 › @smoke Phase 6 attendance management › checks in and out, submits a regularization, and reviews the queue
  1 passed (9.0s)
```

Quality gates:

```text
npx tsc -b        -> PASS
npm run lint      -> PASS (no findings)
npm run build     -> PASS (chunk-size warning only)
rg -n "@Disabled" backend/src/test -> no matches
```

## Next Phase

Phase 7 (Leave Management) is not started. No Phase 7 code, migrations, or
documentation were added.
