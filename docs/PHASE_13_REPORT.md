# Phase 13 — Advanced Time & Leave

Status: **Delivered and verified**
Scope: `docs/audit/SAAS_FOUNDATION_PLAN.md` Phase 13.1–13.3
Branch: `feat/frontend-design-overhaul`

## 1. What shipped

| Area | Delivered |
| --- | --- |
| Migrations | `V56`–`V70`, applied in order to a fresh PostgreSQL 17 database |
| Attendance | Overtime policies and entries, missing-punch detection, comp-off configuration, expanded check-in sources |
| Leave | Multi-stage approval workflows, carry-forward/expiry, encashment, statutory maternity/paternity policy, leave categories |
| Shifts | Rotation patterns and assignments, one-day shift swaps, department-scoped shifts |
| Scheduler | `LEAVE_CARRY_FORWARD`, `OVERTIME_CALCULATION`, `MISSING_PUNCH_DETECTION` via `TenantJobRunner` |
| Frontend | Overtime, Missing Punches, Workflow builder, Encashment, Statutory Leave, Rotation Patterns, Shift Swap |
| Docs | `API_DESIGN.md`, `DATABASE_DESIGN.md`, this report |

## 2. Database (V56–V70)

* `vrmhr_att.att_overtime_policies`, `att_overtime_entries`,
  `att_missing_punches`.
* `vrmhr_lev.lev_leave_encashment_policies`,
  `lev_leave_encashment_requests`, `lev_leave_approval_workflows`,
  `lev_leave_approval_stages`, `lev_maternity_paternity_policies`.
* `vrmhr_shift.shift_rotation_patterns`, `shift_rotation_assignments`,
  `shift_swap_requests`.
* Every new tenant table has `ENABLE` and `FORCE ROW LEVEL SECURITY`; the runtime
  role has no `DELETE` grant.
* Existing tables were extended, not replaced: attendance sources
  (`SELF_WEB`, `SELF_MOBILE`, `KIOSK`, `BIOMETRIC`, `API`, `HR_MANUAL`),
  attendance comp-off/swap settings, `lev_leave_policies.leave_category_id`,
  `shift_shifts.applicable_department_id`,
  `lev_leave_requests.workflow_id/current_stage_order`,
  `lev_leave_approvals.stage_id/stage_order`, carry-forward run marker, and the
  new ledger entry types (`CARRY_FORWARD_IN/OUT`, `EXPIRY`, `ENCASHMENT`).
* `V70` backfills categories and default workflows and seeds the two workflow
  templates, the Phase 13 audit actions, and `SHIFT_SWAP_CREATE` /
  `SHIFT_SWAP_REVIEW`. It is idempotent.

The full chain was applied with `psql -v ON_ERROR_STOP=1` against a fresh
`postgres:17` container after substituting the runtime password. Result: all
migrations applied, no errors.

## 3. Approval workflow engine

`LeaveWorkflowService` creates a one-stage manager workflow by default. A policy
with `requiresHrFinalApproval` gets two stages (manager order 1, HR order 2).
`LeaveWorkflowController` exposes `GET/PUT /leave/policies/{id}/workflow` for a
custom stage list.

Approval is staged:

* Stages sharing `stage_order` form a parallel group. Every mandatory stage in
  the group must approve before the next order opens.
* `MANAGER`, `SKIP_LEVEL`, `HR`, `DESIGNATION`, and `USER_GROUP` approvers are
  resolved server-side. The applicant cannot approve their own request unless
  the existing `allow-self-approval` property is enabled.
* Escalation is evaluated lazily during approval. Once `escalation_hours` has
  elapsed, HR may act on the overdue stage; with
  `auto_approve_on_escalation` the stage is recorded as approved by the system
  actor.
* The ledger deduction and attendance `ON_LEAVE` sync happen only after the final
  mandatory stage approves. Rejections stop the request immediately.
* HR cannot skip an earlier stage before it is due; the API returns
  `403 LEAVE_STAGE_NOT_ASSIGNED`.
* Requests created before the engine continue through the legacy single-stage
  path when no workflow is assigned.

## 4. Scheduler jobs

All jobs implement `TenantJob`, run inside a tenant transaction, and record a
`sys_job_runs` row plus a `*_JOB_RUN` audit event. They are registered in
`ScheduledJobTrigger`, `JobRun`, and the scheduler controller allow-list.

| Job | Schedule | Behaviour |
| --- | --- | --- |
| `LEAVE_CARRY_FORWARD` | 1 January, tenant-local | Moves the previous year's remaining balance up to the policy cap with `CARRY_FORWARD_OUT`/`IN` entries and expires the remainder. Idempotent per policy via `last_carry_forward_run_at`. |
| `OVERTIME_CALCULATION` | Daily 01:10, tenant-local | Reads yesterday's completed attendance, classifies the day as weekday/weekend/holiday, caps overtime daily/weekly/monthly, and creates idempotent PENDING entries. When comp-off is enabled and the employee worked a holiday/weekly off, credits one `COMP_OFF` day through the leave ledger. |
| `MISSING_PUNCH_DETECTION` | Daily 01:05, tenant-local | Flags yesterday's records that have an expected shift but no check-in or check-out, excluding leave, holiday and weekly-off statuses. |

`SCHEDULER_ENABLED` remains `false` by default. The jobs can be triggered for a
tenant through `POST /api/v1/scheduler/jobs/{jobName}/run`.

## 5. Backend APIs

New controllers:

* `OvertimeController`, `MissingPunchController`
* `LeaveWorkflowController`, `LeaveEncashmentController`,
  `MaternityPaternityPolicyController`
* `ShiftRotationController`, `ShiftSwapController`

Overtime approval is separated from calculation. Missing punches link an
existing regularization request rather than editing attendance directly.
Encashment approval writes a negative `ENCASHMENT` ledger entry and marks the
request approved; payroll payout is explicitly out of scope.

Shift resolution order is approved swap, then rotation, then the plain
effective-dated assignment. Rotation and swap writes reject overlaps and enforce
the attendance policy's notice period and monthly swap limit. Approved shifts
are resolved at lookup time, so the assignment table's exclusion constraint is
not rewritten.

The full endpoint table is in `docs/API_DESIGN.md` § Phase 13 Endpoints.

## 6. Frontend

Routes and navigation:

* `/dashboard/attendance/overtime` — policy card, date/status/employee filters,
  approve and reject with a reason.
* `/dashboard/attendance/missing-punches` — auto-detected list, expected vs
  actual times, and a Regularize dialog that creates the linked regularization.
* `/dashboard/leave/policies/{id}/workflow` — stage editor with approver type,
  order (parallel groups), mandatory and escalation fields, reordering and
  removal. Reachable from each policy row.
* `/dashboard/leave/encashment` — encashment policy, request dialog, approve and
  reject.
* `/dashboard/leave/policies/maternity` — statutory maternity/paternity form.
* `/dashboard/shifts/rotation-patterns` — sequence editor and employee
  assignment dialog.
* `/dashboard/shifts/swap` — employee request dialog and reviewer queue.
* The Leave Policy form now includes the global leave category and workflow
  entry point; the Attendance Policy form includes comp-off and swap settings so
  saving it no longer resets those Phase 13 fields.

Every list uses `DataTable`; short forms use `Modal`; employee/leave-type
pickers use `Combobox`; feedback uses `Toast`; loading uses `Skeleton`; pages use
`PageHeader` and `Card`. No new table or form primitive was introduced.

## 7. Verification

| Check | Command | Result |
| --- | --- | --- |
| Migration chain | Fresh `postgres:17`, V1–V70 with `ON_ERROR_STOP` | pass |
| Backend compile | `mvn -q -DskipTests compile` | pass |
| Phase 13 integration tests | `mvn -Dtest='Phase13WorkflowIT,Phase13RotationIT,Phase13OvertimeIT' test` | 4 tests pass |
| Existing approval regression | `mvn -Dtest='LeaveApprovalIT#managerApprovalDeductsBalanceAndMarksAttendance' test` | pass |
| Frontend types | `npx tsc -b` (project references; root `--noEmit` has no files) | pass |
| Frontend lint | `npm run lint` | 0 warnings, 0 errors |
| Frontend tests | `npm test` | 50 files / 212 tests pass |
| Backend suite | `mvn test` | 275 tests, 0 failures, 0 errors |

Phase 13 integration coverage:

1. **`Phase13WorkflowIT`** — a manager -> HR policy rejects an early HR
   approval, keeps the request `PENDING` after the manager stage, and writes no
   ledger deduction until HR approves; the final approval writes exactly one
   deduction and two approval rows.
2. **`Phase13RotationIT`** — a 2-early/2-late four-day pattern resolves the
   correct shift and cycle day for each date from the assignment offset.
3. **`Phase13OvertimeIT`** — a completed holiday shift with 630 worked minutes
   and a 480-minute expected day produces a 150-minute HOLIDAY entry, credits one
   comp-off day exactly once, and can be approved; a second tenant receives
   `404` when reviewing the overtime entry or reading the workflow.

The full backend suite (275 tests across unit and integration classes) passes.
The OpenAPI snapshot was regenerated with
`mvn -Dopenapi.snapshot.write=true -Dtest=OpenApiContractIT test` and the
contract test passes without write mode. Existing tests were updated where the
Phase 13 contract intentionally changed: check-in sources now report
`SELF_WEB`/`HR_MANUAL`, the attendance and shift RLS inventories grew, the
scheduler read model lists six jobs, and the employee dashboard's constant query
budget now includes rotation/swap resolution.

## 8. Re-Enhancement Pass

A visual and design-system pass was run after the functional delivery. The app
was launched against deterministic mocked API responses (the same approach as
the Phase 12 screenshot harness), and each screen and form was opened in
Chromium at 1440×1000. Screenshots are in `docs/assets/phase-13/` and can be
regenerated with:

```bash
cd frontend
npm run dev
node scripts/phase13-screenshots.mjs
SCREENSHOT_STATE=empty node scripts/phase13-screenshots.mjs
SCREENSHOT_STATE=error node scripts/phase13-screenshots.mjs
```

Captured evidence:

| Screen | Files |
| --- | --- |
| Overtime | `overtime.png`, `overtime-reject-modal.png`, `overtime-empty.png`, `overtime-error.png` |
| Missing punches | `missing-punches.png`, `missing-punches-regularize-modal.png` |
| Workflow builder | `leave-workflow.png` |
| Leave encashment | `leave-encashment.png`, `leave-encashment-policy-modal.png`, `leave-encashment-request-modal.png` |
| Statutory leave | `statutory-leave.png` |
| Rotation patterns | `rotation-patterns.png`, `rotation-pattern-modal.png` |
| Shift swaps | `shift-swaps.png`, `shift-swap-request-modal.png` |

### UI findings and fixes

1. **Workflow sequence clarity.** The editor now renders stages as numbered
   step groups. A step with several approvers is labelled “N approvers run in
   parallel”, and the up/down controls move the whole group so parallel stages
   are no longer flattened into separate steps. The editor uses `Card`,
   `TextField`, `SelectField` and buttons; it does not use drag-and-drop, so
   there are no drag targets to discover.
2. **Shared form primitives.** Raw labels/inputs in the overtime policy and
   filters, missing-punch filters and dialog, encashment dialogs, statutory
   policy, rotation dialog and shift-swap filters/dialog were replaced with
   `TextField`, `SelectField` and `TextAreaField`.
3. **Empty reason bug found visually.** `TextAreaField` reports a string, not a
   DOM event. The reject, regularize and swap dialogs were reading
   `event.target.value`, leaving the textarea empty and the primary action
   disabled. All four call sites now consume the string value; the screenshots
   show the entered reason and enabled action.
4. **Statutory form layout.** The two checkboxes now share a full-width row below
   the numeric fields instead of sitting awkwardly in the two-column grid.
5. **Swap table readability.** Date and employee columns no longer wrap
   mid-value; the reason column has a bounded width.
6. **Operations labels.** The three Phase 13 jobs now have human labels and
   descriptions on `/dashboard/operations`, with a six-card loading skeleton.
   The page already calls `POST /scheduler/jobs/{jobName}/run` under
   `SCHEDULER_JOB_RUN`, so all six jobs can be triggered manually per tenant.
7. **Check-in source labels.** The attendance list maps the expanded enum to
   readable labels (`HR manual`, `Self service (web)`, etc.) instead of exposing
   raw constants.
8. **Overtime policy actions.** The approval checkbox and save action now sit in
   a full-width footer row, aligned with the form's right edge, instead of
   leaving the button stranded under a grid cell.
9. **List states verified visually.** The Overtime list was captured with mocked
   empty and failing responses. `DataTable` renders the shared `EmptyState` and
   `ErrorState` (with the server code/correlation reference and Retry), and its
   loading path uses `SkeletonTable`; Shift Swaps uses the same component.

### Scheduler verification

* `LeaveCarryForwardJob`, `OvertimeCalculationJob` and
  `MissingPunchDetectionJob` implement `TenantJob`, are injected into
  `TenantJobRunner`, and are scheduled by `ScheduledJobTrigger`.
* `ScheduledJobTrigger` and `SchedulingEnabled` are both conditional on
  `app.scheduler.enabled=true`; `SCHEDULER_ENABLED` defaults to `false` in both
  `application.yml` and `application-prod.yml`.
* The three jobs are in the scheduler controller allow-list and in
  `JobRun`, so `GET /api/v1/scheduler/jobs` returns six jobs and the Operations
  page renders and triggers them.
* The new cron expressions are now exposed as
  `SCHEDULER_LEAVE_CARRY_FORWARD_CRON`, `SCHEDULER_OVERTIME_CALCULATION_CRON`
  and `SCHEDULER_MISSING_PUNCH_DETECTION_CRON` with the documented defaults.

### Verification after the pass

| Check | Command | Result |
| --- | --- | --- |
| Frontend types | `npx tsc -b` | pass |
| Frontend lint | `npm run lint` | 0 warnings, 0 errors |
| Frontend tests | `npm test` | 50 files / 212 tests pass |
| Backend suite | `mvn test` | 275 tests, 0 failures, 0 errors |
| Screenshot capture | `node scripts/phase13-screenshots.mjs` | 15 screenshots, all seven routes, forms, empty and error states |

The meaningful typecheck is `tsc -b`: the root `tsconfig.json` has
`"files": []` and only project references, so `npx tsc --noEmit` checks no
files. Running the project build exposed stale Phase 12 fixtures
(`HR`/`SELF` source enums, missing leave-category fields) and missing
`noUncheckedIndexedAccess` guards; these were fixed rather than suppressed.

## 9. Notes and limits

* Payroll and salary calculations are out of scope; encashment records only the
  leave value and ledger movement.
* Biometric device ingestion is out of scope; the expanded source enum is ready
  for the mobile/kiosk clients.
* The workflow builder uses ordered step groups and buttons rather than
  drag-and-drop. Parallel stages are expressed by giving them the same order
  number; the group header states how many approvers run together.
* Carry-forward expiry applies to the previous year's remaining balance. The
  `EXPIRY` entry is written when unused days are not carried; there is no
  separate per-accrual expiry scheduler beyond the yearly run.
* The screenshots use deterministic mocked API data rather than a seeded
  database. They verify layout and component states, not tenant data access;
  tenant isolation remains covered by the backend integration tests.
