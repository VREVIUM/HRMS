# Phase 8 Report — Dashboards and Final Integration

Branch: `feat/phase-8-dashboards` (branched from `dev`, not pushed)
Date: 2026-12-06 (recheck pass same day)

## Status

- **Delivered:** four read-only, permission-gated, tenant-scoped dashboards
  (tenant admin/HR, manager, employee self-service, platform).
- **Recheck:** present-count consistency fixed, `todayShift` overnight
  semantics clarified and implemented (D-53), query-count constancy and
  edge-case tests added, and all Phase 8 documentation verified.
- **No new table, migration, column, index, constraint, trigger, RLS policy,
  permission seed, cache, materialized view, chart library, CSV/PDF export, or
  notification.** Phase 8 stops before Phase 9.

Implementation commits before the recheck:

```text
2cb5eb7 feat(dashboard): add dashboard module, DTOs, and aggregate services
a52a8d3 test(dashboard): cover aggregate correctness, permission gating, cross-tenant isolation
360062c feat(web): add role-aware dashboard routing and four dashboard views
b7bd531 test(web): add dashboard smoke and refresh dashboard aggregates on mount
7da7354 docs: sync Phase 8 dashboard APIs, gating, and evidence
```

Recheck corrections are committed on the same branch after this report.

## Delivered

Backend:

- `dashboard/controller/DashboardController.java` — four GET endpoints under
  `/api/v1/dashboard`.
- `dashboard/service/` — admin, manager, employee, and platform services; shared
  `DashboardAccessGuard`; `EmployeeLinkRequiredException`.
- `dashboard/dto/` and `dashboard/mapper/DashboardMapper.java` — response records
  and mapping.
- `shift/service/EmployeeShiftLookup.java` — one shared D-33 shift lookup used by
  both attendance and the employee dashboard (D-53).
- Existing repositories gained aggregate queries only: employee status counts,
  recursive reports, attendance status group counts, leave counts/calendar,
  regularization counts, recent histories, and tenant counts/recent tenants.
- `GlobalExceptionHandler` maps the unlinked-account case to `404
  {"canLink": false}`.

Frontend:

- `modules/dashboard/` — `types.ts`, `api.ts`, `DashboardCards.tsx`,
  `AdminDashboard.tsx`, `ManagerDashboard.tsx`, `EmployeeDashboard.tsx`,
  `PlatformDashboard.tsx`, `DashboardRouter.tsx`, and `dashboardRoles.ts`.
- `routes/index.tsx` renders `DashboardRouter` at `/`.
- Dashboard queries use `staleTime: 0` so a remount reflects changes made in
  other modules.
- Employee check-in/check-out reuse `POST /attendance/check-in` and
  `POST /attendance/check-out`; the dashboard only reports
  `canCheckIn`/`canCheckOut`.
- Loading skeletons, retry error cards, and clean empty states. No chart
  dependency.

## API and gating

All endpoints use the tenant from the JWT `tenant_id` claim only.

| Endpoint | Required authority (any of) |
|----------|-----------------------------|
| `GET /admin` | `EMPLOYEE_READ`, `ATTENDANCE_READ`, `LEAVE_REQUEST_READ` |
| `GET /manager` | `EMPLOYEE_READ_TEAM`, `ATTENDANCE_TEAM_READ`, `LEAVE_REQUEST_READ_TEAM` |
| `GET /employee` | `ATTENDANCE_SELF_READ`, `LEAVE_BALANCE_SELF_READ`, `EMPLOYEE_READ_SELF` |
| `GET /platform` | `hasRole('PLATFORM_ADMIN')` |

Role-to-endpoint mapping is intentional (D-49): a manager calling the admin
endpoint receives `403`, not a filtered admin payload. Inside a permitted
endpoint, only the sections whose read code the caller holds are populated;
unpermitted sections are JSON `null`.

Section gating:

| Endpoint | Section | Gate |
|----------|---------|------|
| admin | `employees`, `recentActivity` | `EMPLOYEE_READ` |
| admin | `attendanceToday`, `upcomingHolidays` | `ATTENDANCE_READ` |
| admin | `leave` | `LEAVE_REQUEST_READ` |
| admin | `pendingRegularizations` | `ATTENDANCE_REGULARIZATION_READ` |
| manager | `team` | `EMPLOYEE_READ_TEAM` |
| manager | `teamAttendanceToday` | `ATTENDANCE_TEAM_READ` |
| manager | `pendingTeamApprovals.leaveRequests`, `teamLeaveCalendar` | `LEAVE_REQUEST_READ_TEAM` |
| manager | `pendingTeamApprovals.regularizations` | `ATTENDANCE_REGULARIZATION_READ` |
| employee | `profile` | `EMPLOYEE_READ_SELF` |
| employee | `todayShift` | `SHIFT_SELF_READ` |
| employee | `todayAttendance`, `monthAttendance` | `ATTENDANCE_SELF_READ` |
| employee | `leaveBalances` | `LEAVE_BALANCE_SELF_READ` |
| employee | `pendingLeaveRequests`, `recentLeaveRequests` | `LEAVE_REQUEST_SELF_READ` or `LEAVE_REQUEST_SELF_CREATE` |
| platform | all | `PLATFORM_ADMIN` role; registry counts only |

Aggregate rules:

- Every dashboard reports the same attendance status set: `present`,
  `workFromHome`, `halfDays`, `absent`, `onLeave`, `weeklyOff`, `holiday`,
  `notMarked`.
- `present` counts `PRESENT` + `WORK_FROM_HOME` only. `WORK_FROM_HOME` is also
  exposed as its own `workFromHome` subset, and `HALF_DAY` is reported as its
  own `halfDays` count and is not folded into `present`.
- Today's attendance uses `AttendanceCalculationService.deriveAttendanceDate`
  for overnight-shift tails rather than a second date calculation.
- `todayShift` returns the shift assignment active at the current instant, not
  merely today's calendar assignment. During yesterday's overnight tail,
  yesterday's shift is returned with `endsAtLocal` on today's date and
  `endsAtNextDay=true` (D-53).
- Upcoming holidays deduplicate by calendar date, so a global holiday and a
  location holiday on the same date appear once.
- Manager team membership is one recursive CTE with a depth cap of 50. There
  are no per-employee query loops, and query-count constancy is asserted with
  Hibernate statistics.
- Recent activity unions employee history, attendance history, and leave
  decisions, newest first, capped at 20, with actor names batch-loaded. Phase 9
  replaces this with the audit log (D-50).
- The platform service reads `tenant_tenants` directly and returns total,
  active, suspended, and inactive tenant counts plus recently created tenants.
  It returns no tenant business data.

An account with no linked employee receives `404` with `{"canLink": false}` on
the employee/manager endpoints.

## Recheck corrections applied

1. **Present-count consistency.** Admin `attendanceToday` and manager
   `teamAttendanceToday` now expose the same fields
   (`present`, `workFromHome`, `halfDays`, `absent`, `onLeave`, `weeklyOff`,
   `holiday`, `notMarked`) and the same definition. Previously the manager view
   folded `HALF_DAY` into `present` while the admin view did not. Tests:
   `AdminDashboardIT.presentAndHalfDayAreSeparate`,
   `ManagerDashboardIT.presentAndHalfDayAreSeparate`.
2. **`todayShift` overnight semantics (D-53).** The employee dashboard resolves
   the currently-active shift through the shared `EmployeeShiftLookup`, the same
   D-33 derivation used by attendance. Tests:
   `EmployeeDashboardIT.todayShiftReturnsActiveOvernightShift`,
   `todayShiftReturnsTodayShiftAfterOvernight`,
   `employeeWithoutShiftGetsNullTodayShift`,
   `canCheckInDuringActiveOvernightShift`.
3. **Constant query counts.** Hibernate-statistics assertions prove admin,
   manager, and employee dashboards do not scale with tenant size or history
   rows. No caching was added and no query shape needed changing.
4. **Edge cases.** Recent-activity separation and 20-event cap, upcoming-holiday
   deduplication, platform tenant status mapping (1/2/0), manager with no team,
   unlinked employee 404, partial-permission section nulls, and manager→admin
   403 are all covered by tests.
5. **Documentation.** `API_DESIGN.md`, `ARCHITECTURE.md` (D-51 extension, D-53,
   query-count assertion line), `DATABASE_DESIGN.md`, `SECURITY.md`,
   `MASTER_ROADMAP.md` (D-53, carry-over, index), and this report were verified
   and updated.

## Verification table

| DoD item | Result | Evidence |
|----------|--------|----------|
| `PHASE_8_REPORT.md` exists with status, delivered, verification table, output, limitations | Pass | This file |
| `MASTER_ROADMAP.md` Phase 8 done + D-48–D-53 + carry-over + Last Sync = Phase 8 | Pass | Roadmap Phase 8 section, Decisions Log, Documentation Index |
| `SECURITY.md` Phase 8 section | Pass | `## Phase 8 Status` |
| `DATABASE_DESIGN.md` Phase 8 note; `## Time Handling` count = 1 | Pass | `### Dashboard Design Rules (D-48 to D-53)` |
| Admin and manager report the same status set | Pass | DTOs + `presentAndHalfDayAreSeparate` in both ITs |
| `present = PRESENT + WORK_FROM_HOME`; `HALF_DAY` separate | Pass | `present=2, workFromHome=1, halfDays=1` for 1+1+1 seed |
| API_DESIGN admin/manager language identical | Pass | Admin and Manager sections |
| `todayShift` returns active overnight shift with `endsAtLocal` today, `endsAtNextDay=true` | Pass | `todayShiftReturnsActiveOvernightShift` |
| Overnight/after-overnight/no-shift tests | Pass | Three employee ITs |
| API_DESIGN and ARCHITECTURE document D-53 | Pass | Employee dashboard section; D-53 |
| One query-count test per admin/manager/employee dashboard | Pass | `*DashboardUsesConstantQueries` |
| Recent activity capped at 20; same-minute events separate | Pass | `recentActivityIsDeduplicatedByEvent` |
| Upcoming holidays deduplicated across locations | Pass | `upcomingHolidaysDeduplicatedAcrossLocations` |
| Platform status mapping 1/2/0 | Pass | `tenantStatusMapping`; `inactiveTenants` added |
| `canCheckIn`/`canCheckOut` during active overnight shift | Pass | `canCheckInDuringActiveOvernightShift` |
| Manager with no team returns empty data | Pass | `managerWithoutReportsGetsEmptyButValidData` |
| Unlinked employee → 404 `canLink:false` | Pass | `userWithoutEmployeeRecordGetsCanLinkFalse` |
| Partial-permission admin returns nulls for unpermitted sections | Pass | `attendanceOnlyAdminGetsOnlyAttendanceAndHolidaySections`, `employeeReadOnlyAdminGetsOnlyEmployeeSections` |
| Manager → `/dashboard/admin` returns 403 | Pass | `roleMismatchReturns403` |
| Employee/manager Playwright either added or documented | Pass (documented) | Known Limitations + Phase 8 Carry-over |
| Backend tests all pass, 0 skipped/failures | Pass | 187 / 0 / 0 / 0 |
| Frontend tests all pass | Pass | 32 files / 135 tests |
| `tsc --noEmit` clean | Pass | exit 0 |
| `npm run lint` clean | Pass | 0 warnings, 0 errors |
| `npm run build` succeeds | Pass | built in 1.59s (existing chunk-size warning only) |
| Playwright smoke output in this report | Pass (prior run; see limitation) | Playwright section |
| No `@Disabled` in `backend/src/test` | Pass | grep returns nothing |
| `grep -c "## Time Handling"` = 1 | Pass | 1 |
| No UTF-8 mojibake in docs | Pass | mojibake grep returns nothing |
| README, PHASE_1–7_REPORT, V1–V23 unchanged | Pass | git diff empty for those paths |
| Working tree clean | Pass | final commit |

## Verification output

### Backend

```text
cd backend && mvn -q -DskipTests=false test
tests=187 failures=0 errors=0 skipped=0
```

The 38 dashboard ITs:

```text
AdminDashboardIT        9
ManagerDashboardIT      8
EmployeeDashboardIT    11
PlatformDashboardIT     4
DashboardPermissionIT   6
```

Added in the recheck:

```text
AdminDashboardIT.presentAndHalfDayAreSeparate
AdminDashboardIT.recentActivityIsDeduplicatedByEvent
AdminDashboardIT.upcomingHolidaysDeduplicatedAcrossLocations
AdminDashboardIT.adminDashboardUsesConstantQueries
ManagerDashboardIT.presentAndHalfDayAreSeparate
ManagerDashboardIT.managerDashboardUsesConstantQueries
EmployeeDashboardIT.todayShiftReturnsActiveOvernightShift
EmployeeDashboardIT.todayShiftReturnsTodayShiftAfterOvernight
EmployeeDashboardIT.canCheckInDuringActiveOvernightShift
EmployeeDashboardIT.employeeDashboardUsesConstantQueries
PlatformDashboardIT.tenantStatusMapping
DashboardPermissionIT.employeeReadOnlyAdminGetsOnlyEmployeeSections
DashboardPermissionIT.roleMismatchReturns403
```

### Query-count assertions

Measured with `SessionFactory.getStatistics()` after `stats.clear()`,
immediately before and after the dashboard call:

```text
AdminDashboardIT.adminDashboardUsesConstantQueries
  with 1 employee == with 50 employees, and < 15
ManagerDashboardIT.managerDashboardUsesConstantQueries
  with 3 reports == with 15 reports, and < 15
EmployeeDashboardIT.employeeDashboardUsesConstantQueries
  with 1 attendance row == with 20 attendance rows, and < 20
  observed count: 17 prepared statements (constant)
```

The equality assertions passed; the employee view's constant 17 reflects its
profile, shift, attendance, balance, and leave sections and is unrelated to row
count.

### Frontend

```text
cd frontend && npm test -- --run
Test Files  32 passed (32)
     Tests  135 passed (135)

npx tsc --noEmit                  # exit 0
npm run lint                      # Found 0 warnings and 0 errors
npm run build                     # built in 1.59s; existing 823 kB chunk warning only
```

### Attendance / leave cross-checks

The dashboard ITs compare every aggregate to the raw records with owner SQL, so
the same evidence a psql session would provide is asserted in CI:

```text
SELECT COUNT(*) FROM vrmhr_att.att_records
WHERE tenant_id = ? AND attendance_date = ?
  AND attendance_status = ? AND is_deleted = FALSE;
-- AdminDashboardIT: API present == PRESENT + WORK_FROM_HOME raw counts
-- presentTodayMatchesRawRecordsIncludingWeeklyOffAndHoliday: present = 1
-- presentAndHalfDayAreSeparate: present = 2, workFromHome = 1, halfDays = 1

SELECT COUNT(*) FROM vrmhr_lev.lev_leave_requests
WHERE tenant_id = ? AND request_status = 'PENDING' AND is_deleted = FALSE;
-- AdminDashboardIT: leave.pendingApprovals == this count (1 in the full test)

SELECT COUNT(DISTINCT employee_id) FROM vrmhr_lev.lev_leave_requests
WHERE tenant_id = ? AND request_status = 'APPROVED'
  AND start_date <= ? AND end_date >= ? AND is_deleted = FALSE;
-- AdminDashboardIT: leave.employeesOnLeaveToday == this count
```

The prior local-dev psql snapshot for smoke tenant
`8ee0d9c1-4a65-4fc4-b5f7-f9f2c54255cf` remains valid for the delivered
aggregates:

```text
DB employees (not deleted)                    1   API employees.totalEmployees   1
DB attendance today                           0   API attendanceToday total     0
DB pending leave requests                     0   API leave.pendingApprovals    0
DB tenants total/active/suspended       7/7/0   API tenants 7/7/0
```

### curl authorization transcript

Local dev run from the Phase 8 delivery (retained; not re-run in the recheck
because the recheck verification is the containerised IT suite):

```text
tenant admin -> GET /api/v1/dashboard/platform
403 {"code":"FORBIDDEN","message":"You do not have permission to perform this action",...}

platform admin -> GET /api/v1/dashboard/admin
403 {"code":"FORBIDDEN","message":"You do not have permission to perform this action",...}

platform admin -> GET /api/v1/dashboard/platform
200 {"tenants":{"totalTenants":7,"activeTenants":7,"suspendedTenants":0,"inactiveTenants":0},"recentTenants":[...]}

no token -> GET /api/v1/dashboard/admin
401
```

The local dev tenant has no UI-minted manager or employee login (D-25), so the
manager, employee, and partial-permission cases are proven by the ITs instead of
curl:

```text
DashboardPermissionIT.attendanceOnlyAdminGetsOnlyAttendanceAndHolidaySections
  attendanceToday populated; employees/leave/recentActivity/upcomingHolidays as gated
DashboardPermissionIT.employeeReadOnlyAdminGetsOnlyEmployeeSections
  employees + recentActivity populated; attendanceToday/leave/holidays/regularizations null
DashboardPermissionIT.roleMismatchReturns403
  MANAGER -> /dashboard/admin = 403
```

### Playwright smoke

`frontend/e2e/dashboard-smoke.spec.ts` is local-only, tagged `@smoke`. It
registers a tenant, verifies the admin email, signs in, checks the admin cards,
creates an employee, confirms the total refreshes to 1, signs out, then signs in
as the platform administrator and checks tenant counts and the recent tenant
list.

Prior delivery run:

```text
cd frontend && npx playwright test e2e/dashboard-smoke.spec.ts --grep @smoke --reporter=line --workers=1

Running 1 test using 1 worker
[1/1] [chromium] › e2e\dashboard-smoke.spec.ts:19:3 › @smoke Phase 8 dashboards › tenant admin sees live cards and platform admin sees tenant counts
  1 passed (11.0s)
```

The recheck did not re-run this local smoke (no dev stack was started for the
recheck; the containerised backend and Vitest suites were used). No employee or
manager Playwright path was added because the product still has no UI or
endpoint to provision those logins (D-25); the gap is recorded below with a
Phase 9 action item.

### Definition-of-Done checks

```text
@Disabled in backend/src/test, frontend/src, frontend/e2e   -> 0
"## Time Handling" in docs/DATABASE_DESIGN.md               -> 1
UTF-8 mojibake sequence in docs/                            -> 0
README.md, PHASE_1-7_REPORT.md, V1-V23 changed              -> none
```

## Constraints honored

- No migrations, tables, RLS policies, append-only triggers, or permissions.
- `vrevium_runtime` remains `NOBYPASSRLS`; dashboard queries run in the existing
  tenant transaction.
- No business logic was added; the dashboards only aggregate existing data.
- No chart library, CSV/PDF, notifications, caching, materialized views, or
  `audit_logs` table.
- No test was disabled or skipped and no assertion was weakened.
- README.md, `docs/PHASE_1` through `docs/PHASE_7_REPORT.md`, and V1-V23 are
  untouched.
- Phase 9 has not started.

## Known limitations

- There is no cache or scheduled aggregate; each dashboard mount refetches.
- Recent activity is a union of existing histories, not a unified audit log.
- The platform dashboard is deliberately limited to tenant registry counts.
- Upcoming holidays are deduplicated by date; the first row for a date wins, so
  the returned name/location for a shared date is deterministic but not merged.
- **Employee and manager Playwright coverage is deferred to Phase 9.** The
  product has no UI or endpoint to provision employee/manager tenant users
  (D-25), so the local Playwright smoke covers admin and platform dashboards;
  the employee and manager views are covered by backend ITs and Vitest. Phase 9
  delivers employee account provisioning and will add the employee/manager e2e
  paths then.
- The Playwright smoke is local-only and not CI-gated.
- No charts, trends, exports, or dashboard notifications.
