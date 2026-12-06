# Phase 8 Report — Dashboards and Final Integration

Branch: `feat/phase-8-dashboards` (branched from `dev`, not pushed)
Date: 2026-12-06

## Outcome

Phase 8 delivers four **read-only, permission-gated, tenant-scoped**
dashboards:

- tenant admin/HR (`/dashboard/admin`)
- manager (`/dashboard/manager`)
- employee self-service (`/dashboard/employee`)
- platform (`/dashboard/platform`)

The work introduces **no migration, table, column, index, constraint, trigger,
RLS policy, permission seed, business rule, audit table, chart library, cache,
materialized view, CSV/PDF export, or notification**. It stops before Phase 9.

Implementation commits:

```text
2cb5eb7 feat(dashboard): add dashboard module, DTOs, and aggregate services
a52a8d3 test(dashboard): cover aggregate correctness, permission gating, cross-tenant isolation
360062c feat(web): add role-aware dashboard routing and four dashboard views
```

Documentation and the local Playwright smoke are committed after this report.

## API and gating

All endpoints are under `/api/v1/dashboard` and use the tenant from the JWT
`tenant_id` claim only.

| Endpoint | Required authority (any of) |
|----------|-----------------------------|
| `GET /admin` | `EMPLOYEE_READ`, `ATTENDANCE_READ`, `LEAVE_REQUEST_READ` |
| `GET /manager` | `EMPLOYEE_READ_TEAM`, `ATTENDANCE_TEAM_READ`, `LEAVE_REQUEST_READ_TEAM` |
| `GET /employee` | `ATTENDANCE_SELF_READ`, `LEAVE_BALANCE_SELF_READ`, `EMPLOYEE_READ_SELF` |
| `GET /platform` | `hasRole('PLATFORM_ADMIN')` |

Role-to-endpoint mapping is intentional (D-49): a manager calling the admin
endpoint receives `403`, not a filtered admin payload; HR without team codes
calling the manager endpoint receives `403`. Inside a permitted endpoint, only
the sections whose read code the caller holds are populated. Unpermitted
sections are JSON `null`; permitted sections are always present and use zeros
or empty arrays on an empty tenant.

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

- `present` counts `PRESENT` + `WORK_FROM_HOME`; the manager view also counts
  `HALF_DAY`. Monthly `presentDays` includes `WORK_FROM_HOME`.
- Today's attendance uses `AttendanceCalculationService.deriveAttendanceDate`
  for overnight-shift tails rather than a second date calculation.
- Manager team membership is one recursive CTE with a depth cap of 50. There
  are no per-employee query loops.
- Recent activity unions employee history, attendance history, and leave
  decisions, newest first, capped at 20, with actor names batch-loaded. Phase 9
  replaces this with the audit log (D-50).
- The platform service reads `tenant_tenants` directly and returns counts plus
  recently created tenants. It returns no tenant business data.

An account with no linked employee receives `404` with `{"canLink": false}` on
the employee/manager endpoints. The response deliberately omits identifiers.

## Changes

Backend:

- `dashboard/controller/DashboardController.java` — four GET endpoints.
- `dashboard/service/` — admin, manager, employee, and platform services; shared
  `DashboardAccessGuard`; `EmployeeLinkRequiredException`.
- `dashboard/dto/` and `dashboard/mapper/DashboardMapper.java` — response
  records and mapping.
- Existing repositories gained aggregate queries only: employee status counts,
  recursive reports, attendance status group counts, leave counts/calendar,
  regularization counts, recent histories, and tenant counts/recent tenants.
- `GlobalExceptionHandler` maps the unlinked-account case to `404
  {"canLink": false}`.

Frontend:

- `modules/dashboard/` — `types.ts`, `api.ts`, `DashboardCards.tsx`,
  `AdminDashboard.tsx`, `ManagerDashboard.tsx`, `EmployeeDashboard.tsx`,
  `PlatformDashboard.tsx`, `DashboardRouter.tsx`, and `dashboardRoles.ts`.
- `routes/index.tsx` renders `DashboardRouter` at `/`; the old
  `DashboardHomePage` was removed.
- Dashboard queries use `staleTime: 0` so a remount reflects changes made in
  other modules instead of serving a five-minute-old aggregate.
- Employee check-in/check-out reuse `POST /attendance/check-in` and
  `POST /attendance/check-out`; the dashboard only reads
  `canCheckIn`/`canCheckOut` and existing permissions.
- Loading skeletons, retry error cards, and clean empty states are provided.
  Visuals are cards, simple CSS bars, and tables; no chart dependency.

## Verification

### Backend

```text
cd backend && mvn -q -DskipTests=false test
tests=174 failures=0 errors=0 skipped=0 suites=29
```

The 25 dashboard ITs all passed:

```text
AdminDashboardIT        5
ManagerDashboardIT      6
EmployeeDashboardIT     7
PlatformDashboardIT     3
DashboardPermissionIT   4
```

They cover aggregate correctness, partial-permission section nulls, role 403s
(manager→admin, HR-without-team→manager, admin→platform), cross-tenant
isolation, the recursive reporting chain, overnight shift handling, and the
unlinked-account 404.

### Frontend

```text
cd frontend && npm test
Test Files  32 passed (32)
     Tests  135 passed (135)
```

The 13 dashboard tests (5 files) cover section rendering and empty/error
states, overnight shift display, check-in via the existing attendance API,
tenant counts, and role routing. TypeScript build and lint:

```text
npm run build   # tsc -b && vite build — success
npm run lint    # Found 0 warnings and 0 errors
```

The build reports only the existing Vite chunk-size warning (823 kB main
chunk); it does not fail.

### Playwright smoke

`frontend/e2e/dashboard-smoke.spec.ts` is local-only and tagged `@smoke`. It
registers a tenant, verifies the admin email, signs in, checks the admin cards,
creates an employee, confirms the total refreshes to 1, signs out, then signs in
as the platform administrator and checks tenant counts and the recent tenant
list.

```text
cd frontend && npx playwright test e2e/dashboard-smoke.spec.ts --grep @smoke --reporter=line --workers=1

Running 1 test using 1 worker
[1/1] [chromium] › e2e\dashboard-smoke.spec.ts:19:3 › @smoke Phase 8 dashboards › tenant admin sees live cards and platform admin sees tenant counts
  1 passed (11.0s)
```

Manager and employee views are not exercised by this local smoke because the
product has no UI to mint those logins (D-25); they are covered by the backend
ITs and Vitest suites.

### psql cross-checks

For the smoke tenant `8ee0d9c1-4a65-4fc4-b5f7-f9f2c54255cf` on 2026-12-06:

```text
DB employees (not deleted)                    1   API employees.totalEmployees   1
DB attendance today                           0   API attendanceToday total     0
DB pending leave requests                     0   API leave.pendingApprovals    0
DB tenants total/active/suspended       7/7/0   API tenants 7/7/0
```

### curl authorization transcript

```text
tenant admin -> GET /api/v1/dashboard/platform
403 {"code":"FORBIDDEN","message":"You do not have permission to perform this action",...}

platform admin -> GET /api/v1/dashboard/admin
403 {"code":"FORBIDDEN","message":"You do not have permission to perform this action",...}

platform admin -> GET /api/v1/dashboard/platform
200 {"tenants":{"totalTenants":7,"activeTenants":7,"suspendedTenants":0},"recentTenants":[...]}

no token -> GET /api/v1/dashboard/admin
401
```

Partial-permission section gating is additionally pinned by
`DashboardPermissionIT` with a custom role that holds only `EMPLOYEE_READ`,
because the local seed roles do not provide a partial-tenant-admin login.

### Definition-of-Done checks

```text
@Disabled in backend/src/test, frontend/src, frontend/e2e   -> 0
"## Time Handling" in docs/DATABASE_DESIGN.md               -> 1
UTF-8 mojibake sequence in docs/source                       -> 0
README.md, PHASE_1-7_REPORT.md, V1-V23 changed              -> none
```

## Constraints honored

- No migrations, tables, RLS policies, append-only triggers, or permissions.
- `vrevium_runtime` remains `NOBYPASSRLS`; dashboard queries run in the existing
  tenant transaction.
- No business logic was added; the dashboards only aggregate existing data.
- No chart library, CSV/PDF, notifications, caching, materialized views, or
  `audit_logs` table.
- README.md, `docs/PHASE_1` through `docs/PHASE_7_REPORT.md`, and V1-V23 are
  untouched.
- Phase 9 has not started.

## Known limitations

- There is no cache or scheduled aggregate; each dashboard mount refetches.
- Recent activity is a union of existing histories, not a unified audit log.
- The platform dashboard is deliberately limited to tenant registry counts.
- Employee/manager logins are not provisioned by any UI, so the Playwright smoke
  covers admin and platform dashboards; the other views rely on ITs and Vitest.
- No charts, exports, or dashboard notifications.
- The Playwright smoke is local-only and not CI-gated.
