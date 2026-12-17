# Phase 10 E — Module Polish

**Status:** COMPLETE · 2026-12-08
**Branch:** `feat/frontend-design-overhaul`
**Scope:** FE-001, FE-004, FE-007, FE-008, DS-001, DS-002, DS-004, DS-005, BE-007, DOC-003 (plus the split Phase C adoption IDs).
**Commit:** `fix(modules): close FE-001, FE-004, FE-007, FE-008, DS-001, DS-002, DS-004, DS-005, BE-007 — phase E`

---

## 1. What changed

### Backend

| Item | Implementation |
|---|---|
| Allow-listed sorting (FE-007) | New `common/sort/AllowedSort` resolves `sort` + `direction` against a per-controller map and throws `VALIDATION_ERROR` for unknown fields or directions. No raw string reaches `Sort.by`. |
| Endpoints | `GET /employees`, `/attendance`, `/leave/requests`, `/shifts`, `/org/branches`, `/org/departments`, `/org/designations`, `/org/employment-types`, `/org/work-locations`. Accepted fields are documented in `API_DESIGN.md`. |
| Scheduler read model (BE-007) | `GET /scheduler/jobs` (still `SCHEDULER_JOB_RUN`) returns `AUTO_ABSENT_MARKER` and `LEAVE_ACCRUAL` with the tenant's latest `JobRun` or `lastRun: null`. No migration. |
| Tests | `AllowedSortTest` (4), `ListSortingIT` (name/code/date sorting, unknown-field 400), `SchedulerTenantIsolationIT` extended with the read-model/latest-run/unrun assertions. |

### Frontend primitives adoption

- **DS-001** — `grep -c "bg-white rounded-xl" frontend/src` is **0**. Module wrappers use `Card`, with polymorphic `Card as="form"` / `as="section"` for semantics.
- **DS-002** — `PageHeader` on employees, attendance records, policy, holidays, period locks, my attendance, my regularizations, regularization review, leave approvals/types/policies/balances/my leave, org masters, shifts, my shift, platform tenants, audit, operations, profile and team.
- **FE-005 / FE-006** — Migrated list routes render `DataTable`'s skeleton and `ErrorState` (code + correlationId + Retry). Operations uses `SkeletonCards` and toast errors.
- **FE-001** — Toast adoption across module mutations; API failures enqueue an error toast while the inline form/field error stays for correction. The old inline success banners were removed so the message is announced once.
- **FE-004** — `EmployeePicker` is a 250 ms-debounced ARIA combobox querying `GET /employees?q=` (20 active results). It replaces the employee `<select>` in attendance filters/manual entry and in Leave Approvals.
- **FE-008** — The duplicate `recordsQuery.refetch()` is removed from attendance filter submission; state drives one query.
- **DS-004** — Org masters, leave types/policies, holidays, attendance policy, period locks and shift forms use RHF + Zod (dynamic schemas for org masters).
- **DS-005** — Employee Detail: URL-synced Overview / History / Shift tabs. Shift Detail: URL-synced Overview / Assignments tabs, with the Assignments tab hidden without `SHIFT_ASSIGNMENT_READ`.
- **Sorting UI** — Employees, Attendance, Leave Approvals and Shifts pass `DataTable` sort state to the new server parameters; sortable headers show direction and reset pagination.

### Operations panel

`/dashboard/operations` is a System-nav route gated by `SCHEDULER_JOB_RUN`. Each card shows description, last run, processed count, status, finished time and a Run now action. Successful runs toast the processed count; read-model refetch follows the run. The scheduler itself stays disabled unless the operator sets `SCHEDULER_ENABLED=true`.

---

## 2. Screenshots

All images are committed under [`docs/assets/phase-10/modules/`](../../assets/phase-10/modules/). Captured against the local demo tenant at 1440×1000.

| Screen | Evidence |
|---|---|
| Employees list with server sort + filters | ![Employees](../../assets/phase-10/modules/employees.png) |
| Attendance records with searchable employee picker | ![Attendance](../../assets/phase-10/modules/attendance.png) |
| Employee Detail — URL-synced tabs | ![Employee detail](../../assets/phase-10/modules/employee-detail-tabs.png) |
| Employee Detail — History tab | ![Employee history](../../assets/phase-10/modules/employee-detail-history.png) |
| Org master (departments) with DataTable | ![Departments](../../assets/phase-10/modules/org-master-data.png) |
| Leave Types — RHF form + DataTable | ![Leave types](../../assets/phase-10/modules/leave-types.png) |
| Operations — completed run and last result | ![Operations](../../assets/phase-10/modules/operations.png) |

---

## 3. Route state matrix (DOC-003)

Legend: **D** default/loaded · **L** loading · **E** empty · **X** error (or permission denied where that is the only error state).

| Route | Primitive | D | L | E | X |
|---|---|:-:|:-:|:-:|:-:|
| `/dashboard` (all four roles) | PageHeader, Cards, SkeletonCards, DashboardError | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/employees` | DataTable, PageHeader, skeleton/error | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/employees/new` · `/:id/edit` | Card form, RHF/Zod, inline errors | ✅ | — | — | ✅ |
| `/dashboard/employees/:id` | Tabs, Card, toast, ErrorState | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/my-profile` | PageHeader, Card | ✅ | ✅ | — | ✅ |
| `/dashboard/my-team` | DataTable, PageHeader | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/attendance/records` | DataTable, PageHeader, EmployeePicker, toasts | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/attendance/records/:id` | Cards, toast, inline error | ✅ | ✅ | — | ✅ |
| `/dashboard/attendance/my` | PageHeader, Card table | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/attendance/regularization` | PageHeader, Card, toast | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/attendance/regularization/review` | PageHeader, Card table, toast | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/attendance/policy` | PageHeader, Card form, toast | ✅ | ✅ | — | ✅ |
| `/dashboard/attendance/holidays` | PageHeader, Card form, toast | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/attendance/period-locks` | PageHeader, Card form, toast | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/leave/my` | PageHeader, Card tables, toast | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/leave/approvals` | DataTable, PageHeader, EmployeePicker, toasts | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/leave/types` | DataTable, PageHeader, RHF/Zod, toasts | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/leave/policies` | PageHeader, Card, RHF/Zod, toast | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/leave/balances` | PageHeader, Card tables, toast | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/organization/*` | DataTable (lists), PageHeader, RHF/Zod forms, toasts | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/shifts` | DataTable, PageHeader, server sort | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/shifts/new` · `/:id/edit` | Card form, RHF/Zod | ✅ | — | — | ✅ |
| `/dashboard/shifts/:id` | URL-synced Tabs, Card | ✅ | ✅ | — | ✅ |
| `/dashboard/my-shift` | PageHeader, Card | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/operations` | PageHeader, SkeletonCards, toast | ✅ | ✅ | ✅ (never run) | ✅ |
| `/dashboard/audit` | DataTable, PageHeader | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/platform/tenants` | DataTable, PageHeader, toasts | ✅ | ✅ | ✅ | ✅ |
| `/dashboard/platform/audit` · `/health` | PageHeader, Cards | ✅ | ✅ | ✅ | ✅ |
| Auth routes | Existing auth shell, RHF/Zod, inline errors | ✅ | ✅ | — | ✅ |

Permission-denied states are covered by `RequirePermission` / `RequireRole` and the shell tests; routes that cannot be empty (detail/form) use `—` in the empty column by design.

---

## 4. Verification gate

| Check | Result |
|---|---|
| `mvn test` | **242 tests, 0 failures, 0 errors, 0 skipped** |
| `npx tsc -b` / `npm run build` | **pass** (Vite production build, 7.2 s) |
| `npm run lint` | **0 warnings, 0 errors** (180 files) |
| `npm test` | **210 tests passed** (50 files) |
| `grep -c "bg-white rounded-xl" frontend/src` | **0** |
| `grep -rn "window.confirm" frontend/src` | only the two replacement-hook comments |
| Screenshot capture | Playwright run against backend `:8081` + Vite `:5174`; seven images committed |

Backend count: Phase D baseline 234 tests + 4 `AllowedSortTest` + 3 `ListSortingIT` + 1 scheduler read-model test = **242**, matching the full-suite JUnit total.

---

## 5. Decisions and residual notes

- **GAP-014 (manager provisioning).** No separate manager-provisioning UI is added in Phase 10. Managers are employees with `EMPLOYEE_READ_TEAM`; accounts come from the HR-driven employee provisioning flow (D-25) and role assignment remains an operator action. Revisit only if role assignment becomes self-service.
- **DS-004 scope.** The request named Org masters, Leave Types and Shifts. Those plus the adjacent attendance/leave forms now use RHF + Zod. The employee address/contact/document sub-resource panels still use their local `useState` validation; they are not part of the Phase E form set and remain a follow-up.
- **Tables.** Every module list, history and assignment table now uses `DataTable` (Employees, Attendance list/detail/my, Holidays, Period Locks, Regularization review, Leave approvals/types/policies/balances/my, Org masters, Shifts/detail/my, employee shift panel, My Team, Platform tenants and Audit). The Manager dashboard leave timeline remains a purpose-built seven-day calendar grid, not a list table.
- **Operations read model.** The GET returns the latest run by `startedAt`. A job that is mid-flight is shown as `RUNNING`; the page refreshes after a manual run, and the next poll/reload shows `COMPLETED`.
- **No Phase F work started.** No code-splitting, index tuning, retention job, backup drill or scheduler enablement is included.
