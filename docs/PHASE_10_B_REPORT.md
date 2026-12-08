# Phase 10-B Report — Contract and DoD alignment

Branch: `feat/frontend-design-overhaul` (local, not pushed)
Date: 2026-12-07
Findings in scope: API-001, API-002, API-003, BE-001, BE-002, BE-005, DB-001,
DOC-001, DOC-002, DOC-004, DOC-006, DOC-007, plus API-005 (blocked, deferred)
Companion documents: `docs/audit/BUGS_AND_GAPS.md`, `docs/audit/IMPLEMENTATION_PLAN.md`

## Status

- **Delivered:** roster-derived attendance counts, reconciled employee and
  tenant totals, independently-null approval sub-fields, `lateDays` /
  `earlyDepartures`, exact frontend mirrors of the four dashboard payloads, and
  the roadmap/DoD documents that make Phase 10 ownable.
- **Contract decision:** the code was fixed to the documented contract in every
  case except the two README §16 deviations recorded in `API_DESIGN.md`
  (README is the PRD and is not edited).
- **Constraints honoured:** no endpoint, permission, table or env var added;
  `README.md` and the Phase 1–9 reports untouched; no push.

## Scope closed

| ID | What changed | Proof |
|---|---|---|
| API-001 | `modules/dashboard/types.ts` mirrors every record field: `halfDays`, `workFromHome`, `lateDays`, `earlyDepartures`, `terminatedEmployees`, `inactiveTenants` | `contractFixtures.ts` uses `satisfies` (compiled by `tsc`) and `contractFixtures.test.ts` asserts the arithmetic |
| API-002 | Each dashboard link is gated on its own section, not on the page | `AdminDashboard.test.tsx` renders a user with one section and asserts only that link exists |
| API-003 | `PendingTeamApprovals(Long, Long)`; each sub-field is `null` without its read permission | `DashboardPermissionIT.managerApprovalSubFieldsAreIndependentNulls` |
| BE-001 | `notMarked = max(0, activeWorkforce − marked)`; explicit statuses are never relabelled | `AdminDashboardIT` (8 active, 5 marked → 3 not marked with a `NOT_MARKED` row present) |
| BE-002 | `terminatedEmployees = total − active − inactive − onNotice` | `AdminDashboardIT` asserts the four buckets sum to the total |
| BE-005 | `MonthAttendanceSummary` returns `lateDays` and `earlyDepartures` from the existing summary query | `EmployeeDashboardIT` |
| DB-001 | `inactiveTenants = total − active − suspended` | `PlatformDashboardIT` |
| DOC-001 | `MASTER_ROADMAP.md` Current State names the branch and Phase 10 | `docs/MASTER_ROADMAP.md:10-20` |
| DOC-002 | `DESIGN_SYSTEM.md` added to the Documentation Index and the Phase 10 goal | `docs/MASTER_ROADMAP.md` index row |
| DOC-004 | README §16 deviations table in `API_DESIGN.md`; README unchanged | `git diff README.md` empty |
| DOC-006 | Phase Close Checklist gained the UI state, screenshot and accessibility gates | `docs/MASTER_ROADMAP.md` checklist |
| DOC-007 | UI deferrals listed with their owner phase | `docs/MASTER_ROADMAP.md` carry-over section |
| API-005 | OpenAPI snapshot + CI diff | **BLOCKED, deferred to Phase F** — M effort: the test profile does not expose `/v3/api-docs`, so the export step and CI gate are new infrastructure, not a finding fix |

## Delivered

### Backend

- `dashboard/dto/EmployeeTotals.java` — adds `terminatedEmployees`.
- `dashboard/dto/MonthAttendanceSummary.java` — adds `lateDays`,
  `earlyDepartures`.
- `dashboard/dto/PendingTeamApprovals.java` — boxed `Long`s, both nullable.
- `dashboard/service/AdminDashboardService.java` — roster-derived `notMarked`,
  terminated remainder, explicit statuses preserved.
- `dashboard/service/ManagerDashboardService.java` — nullable approval
  sub-fields and roster remainder.
- `dashboard/service/PlatformDashboardService.java` — inactive remainder.
- `dashboard/service/EmployeeDashboardService.java` — passes late/early counts.
- `emp/repository/EmployeeRepository.countActiveWorkforce()` — the roster
  denominator used by the two dashboards.

### Frontend

- `modules/dashboard/types.ts` — exact mirror of the four records.
- `modules/dashboard/contractFixtures.ts` + `contractFixtures.test.ts` — the
  contract snapshot the Phase B exit criteria asked for (JSON payload fixtures
  with `satisfies` and arithmetic assertions).
- `AdminDashboard.tsx` — terminated card, per-section link gating.
- `ManagerDashboard.tsx` — `null` means "not permitted", rendered as an
  explanatory line rather than `0`.
- Dashboard test fixtures updated for the new fields.

### Docs

`API_DESIGN.md` (field tables, derivations, nullable approvals, README §16
deviations), `MASTER_ROADMAP.md` (Current State, Phase 10, index, deferrals,
gates), `BUGS_AND_GAPS.md` (Phase Status + Resolution Log), and this report.
`DATABASE_DESIGN.md` and `SECURITY.md` were unchanged by this phase.

## Verification

```text
$ cd backend && mvn -q -DskipTests=false test
EXIT=0
surefire: 48 report files, 233 tests, 0 failures, 0 errors, 0 skipped
```

```text
$ cd frontend && npx tsc --noEmit
TSC=0
$ npm run lint
Found 0 warnings and 0 errors. (168 files)
$ npm test -- --run
Test Files  48 passed (48)
Tests       187 passed (187)
$ npm run build
✓ built; dist/assets/index-*.js 876.19 kB │ gzip: 230.27 kB
BUILD=0
```

The frontend numbers were produced after Phase C landed (the gate was re-run
once on the combined tree to avoid a stale green); no Phase B frontend file
changed after that run.

## Contract diff (before → after)

```text
EmployeeTotals      active, inactive, onNotice                → + terminated
MonthAttendanceSummary  present, absent, leaveDays, ...        → + lateDays, earlyDepartures
PendingTeamApprovals    long regularizations, long leaveRequests → Long (nullable each)
TenantTotals            total, active, suspended              → + inactive (derived)
```

`API_DESIGN.md` carries the same table and the derivation rules.

## Known limitations

- **API-005** is deferred, not waved: the plan's Phase B exit criteria allowed
  this when the snapshot is a M-effort item. The checked-in
  `contractFixtures.ts` is the partial substitute until Phase F adds the
  generated OpenAPI diff.
- The contract snapshot covers dashboard payloads only, as scoped; other
  endpoints rely on their ITs.

## Next phase

Phase 10-C — Frontend foundation (primitives and shell).
