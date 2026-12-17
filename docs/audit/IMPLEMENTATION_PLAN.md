# VREVIUM HRIS — Stabilization Implementation Plan

Input: [`PROJECT_AUDIT.md`](PROJECT_AUDIT.md). Phases run in order. A phase closes only when its gate passes. No new features until S3 is closed.

Branch: `stabilize/2026-12-17`. Migration budget used: `V82`, `V83` (never edit applied migrations).

## Standard gate

```
cd backend  && mvn test
cd frontend && npx tsc -b && npm run lint && npm test && npm run build
bash scripts/check-openapi-contract.sh
```

Last full run (2026-12-17): backend `mvn test` 295 tests passed (0 failures/errors/skipped); `tsc -b` pass; `npm run lint` 0 warnings/0 errors; `npm test` 51 files / 214 tests passed; `npm run build` pass (largest chunk 218.23 kB); OpenAPI contract snapshot matches. Playwright clean-volume suite 30/30 passed.

## S0 — Restore a trustworthy baseline — Complete

| ID | Work | Done when | Status |
|---|---|---|---|
| PA-04 | Update `AuthContext.test.tsx` to mock refresh-then-me for restore, failure and login | 212+ tests pass, 0 unhandled errors | Closed — `cda26d2`; `AuthContext.test.tsx` passes |
| PA-19 | Make date-dependent leave integration helpers independent of year-end/month boundaries (new baseline finding from `mvn test`) | Backend gate independent of calendar date | Closed — `a20edc9`; `LeaveRequestIT`, `LeaveApprovalIT` pass |
| — | Run `mvn test` and record the real result; log any failure as a new PA ID | Result recorded | Done — findings logged as PA-19 and PA-20 |
| PA-05 | Re-enable CI on pull requests and pushes to `dev` and `main`; require it for merge | A PR shows required checks | Closed — `2666289`; `.github/workflows/ci.yml` triggers enabled; required-check configuration remains repository setting |

## S1 — Security — Complete except PA-15 owner actions

| ID | Work | Done when | Status |
|---|---|---|---|
| PA-01 | **Owner:** rotate the password now. Add a new migration that disables the committed credential; bootstrap the platform admin from environment variables. Do not edit V71 (Flyway checksum) | Fresh database has no usable committed login; test proves it | Closed — `c2d9fc4`; `V82`, `PlatformAdminPasswordBootstrap`; `AuthFlowIT.committedPlatformAdminCredentialIsDisabled` passes (13/13). **Owner still must rotate the previously exposed password** |
| PA-02 | Default `DEMO_SEED_ENABLED` to `false`; enable it only in local start scripts; read the demo password from the environment | Startup without the variable creates no demo tenant | Closed — `ce3ddc8`, `03cc871`; `DemoSeedDefaultsTest`, `DemoTenantSeederTest` |
| PA-03 | Use `request.getRemoteAddr()` with a configured trusted-proxy list; drop manual header parsing | Test: varying `X-Forwarded-For` from an untrusted source still gets limited | Closed — `e93afeb`; `RateLimitFilterTest` 6/6 |
| PA-09 | Add `LEAVE_REQUEST_OVERRIDE`, grant it to TENANT_ADMIN and HR_ADMIN, use it for override | Custom role with read + approve gets 403 | Closed — `1cd0250`; `V83`; `Phase13WorkflowIT.customRoleWithReadAndApproveCannotOverrideStage` |
| PA-08 | Apply the same stage check to reject | Line manager rejecting at HR stage gets 403 | Closed — `169cdc6`; `Phase13WorkflowIT.lineManagerCannotRejectAtHrStage` |
| PA-15 | **Owner:** rotate secrets that were in `.env`; move dumps out of the project folder; delete `tmp/`; share code with `git archive` | Archive holds tracked files only | **Deferred — owner actions.** `git archive HEAD \| tar -t` verified tracked files only; owner action pending |

## S2 — Data correctness — Complete

| ID | Work | Done when | Status |
|---|---|---|---|
| PA-06 | Compute expected employee-days per employee from shift working days, holidays and joining/exit dates | Full-month test: present + WFH + half + absent + leave + notMarked = expected days | Closed — `a411b1f`; `AttendanceHrIT.companySummaryExpectedDaysUseWorkingDaysJoiningDatesAndHolidays` passes (17/17) |
| PA-11 | Report upcoming leave in its own field, or end both totals at today | Parts never exceed total | Closed — owner chose separate `upcomingLeaveDays`; `0dde15d`; `LeaveApprovalIT.futureApprovedLeaveIsReportedAsUpcomingLeave`, `MyAttendancePage.test.tsx`, OpenAPI update |
| PA-10 | Reject the conflicting request with a field error, or show the approver which time will be cleared (owner decides) | No silent removal | Closed — owner chose reject with field error; `7e1bb2b`; `AttendanceRegularizationIT.conflictingPartialRegularizationIsRejectedWithoutClearingCheckOut` |
| PA-07 | Seeder inserts only missing rows | Correct a row, restart, correction remains | Closed — `42f323d`; `DemoReseedIT.reseedingPreservesExistingAttendanceCorrection`; also fixed PA-20 audit transaction/action |
| PA-20 | Demo baseline audit rows were written outside the tenant transaction and with the wrong action (new finding while testing PA-07) | Reseed writes valid audit rows inside tenant transaction | Closed — `42f323d`; `DemoReseedIT`, `AuditRlsIT` pass |
| PA-24 | Demo pending leave story crossed the calendar year near year-end and was skipped by the leave policy (new finding on clean-volume verification) | Clean-volume demo seeds all three pending stories on any date | Closed — `f30317b`; `DemoSeedDefaultsTest.pendingStoryEndStaysInsideTheStartCalendarYear`; clean-volume seed created 3 pending stories with 0 skips |
| PA-12 | Create or keep the lead's membership in the same transaction | Lead appears in member list | Closed — `6e0f6f4`; `Phase12OrgHrIT.teamLeadIsAddedAsTeamMemberInTheSameTransaction` (6/6) |
| PA-18 | Pre-check duplicates with an actionable message and a runbook step | Upgrade path documented and tested | Closed — `80cb9c7`; `beforeMigrate.sql`, `DuplicateEmailUpgradeIT.duplicateActiveEmailsFailWithActionableMessageAndUpgradeAfterResolution`, OPERATIONS runbook |

## S3 — Verify every persona — Verified locally; staging scheduler not run

| Work | Done when | Status |
|---|---|---|
| Re-run the Tenant Admin items marked Fixed or Partial in the audit, on a clean volume | Each has a test or screenshot | Done locally — `demo-tenant-audit.spec.ts` passes on clean volume; stale assertions fixed as PA-21; screenshots regenerated by Playwright (not manually reviewed) |
| Manager, HR Admin and Employee journeys as Playwright specs | Specs pass in CI | Done — `frontend/e2e/persona-journeys.spec.ts` (commit `b533e8e`), 3/3 pass locally; full Playwright suite 30/30 on clean volume; CI workflow already includes Playwright job, required-check enforcement is repository setting |
| Month-end, midnight and overnight tests; scheduler jobs enabled on staging | Pass, results recorded | Local integration coverage passes in backend gate: `AttendanceOvernightIT`, `ShiftOvernightIT`, `AttendanceHrIT` full-month summary, `AutoAbsentJobIT`, `LeaveAccrualJobIT`, `ScheduledJobsHealthIT`. Clean-volume demo seeding verified 3 pending leave stories and idempotent second restart (PA-24 fixed). **Staging scheduler run with `SCHEDULER_ENABLED=true` not verified** (no staging access) |
| Backup and restore drill | Restored database passes smoke test | Done locally on temporary Postgres 17: `database/backup.sh` verified dump, `database/restore.sh` restored fresh DB and smoke query `tenant_users` returned 34 |
| Clean-volume E2E stale specs | Full suite green on clean volume | Closed — PA-21 `6830d6d`, PA-22 `5444c1e`, PA-23 `e76ce04`; full Playwright 30/30 |

## S4 — Upkeep and polish — PA-13 deferred pending owner decision

| ID | Work | Done when | Status |
|---|---|---|---|
| PA-13 | Upgrade to a supported Spring Boot line, on its own branch; check spring.io support dates first | Standard gate passes | **Deferred — owner decision on line and timing.** Support checked 2026-12-17: 3.5 OSS ended 2026-06-30; 4.0 OSS ends 2026-12-31; 4.1 OSS ends 2027-07-31; 4.2 OSS ends 2027-12-31. Current project is 3.4.2 (OSS ended 2025-12-31). No major upgrade made without owner approval |
| PA-14 | Keep the README and `MASTER_DEVELOPMENT.md` updated in the same PR as behaviour changes | PR checklist item exists | Closed — `6503539` (docs alignment + README PR checklist) and final audit commit; docs match behaviour |
| PA-16 | Split the vendor chunk | No chunk above 500 kB | Closed — `9b175f6`; `vite build` largest chunk 218.23 kB |
| PA-17 | Mark holidays and weekly offs in the leave date picker | Component test | Closed — `50596bb`; `LeaveDatePicker.test.tsx` 2/2, `MyLeavePage.test.tsx` 6/6 |

## Decisions needed from the owner

1. **PA-10 — answered:** reject the conflicting partial regularization with a field error. Implemented in `7e1bb2b`.
2. **PA-11 — answered:** separate `upcomingLeaveDays` field. Implemented in `0dde15d`.
3. **PA-13 — pending:** move to which Spring Boot line, and when? Supported open-source lines on 2026-12-17 are 4.1 (to 2027-07-31) and 4.2 (to 2027-12-31); 4.0 loses OSS support on 2026-12-31. Recommended: dedicated upgrade branch to 4.2, or 4.1 if a conservative step is preferred. Do not combine with stabilization work.
4. **PA-15 — owner actions:** rotate secrets previously exposed in `.env`; move database dumps out of the project folder; delete `tmp/`; use `git archive` for sharing.
