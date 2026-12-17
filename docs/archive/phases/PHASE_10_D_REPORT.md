# Phase 10-D Report — Dashboard v2

Branch: `feat/frontend-design-overhaul` (local, not pushed)
Date: 2026-12-08
Findings in scope: DASH-001…DASH-013, DOC-005
Companion documents: `docs/audit/BUGS_AND_GAPS.md`, `docs/audit/IMPLEMENTATION_PLAN.md`

## Status

- **Delivered:** all four role dashboards rebuilt on complete payloads, two
  dependency-free charts, a new-tenant setup checklist, the `canLink:false`
  linking panel, tenant-date-driven leave calendar, explained check-in actions,
  platform drill-down, freshness/refresh, linked human activity text, and
  labelled statuses.
- **DASH-010** was already completed in Phase C and is counted in Phase D's 14
  in-scope findings; it is re-verified here, not re-implemented.
- **BE-005** was completed in Phase B and is re-verified through the employee
  month tiles (late/early counts).
- **Not touched:** endpoints, permissions, tables, migrations, required env
  vars, `README.md`, `PHASE_1_REPORT.md` … `PHASE_9_REPORT.md`. Nothing pushed.
- **Constraints honoured:** no new dependency; the two charts are CSS bars on
  the existing `ChartCard` primitive.

## Delivered

### Backend — aggregates inside existing endpoints

No endpoint was added. The four documented dashboard responses gained only
fields that the existing handlers already have permission to compute:

| Response | Addition |
|---|---|
| `AdminDashboardResponse` | `setupProgress` (employees, departments, leave types, shifts), `attendanceTrend` (7 tenant-local days), `leaveByType` (approved leave starting this month) |
| `ManagerDashboardResponse` | top-level `today` (tenant-local date, always present) |
| `PlatformDashboardResponse` | `suspendedTenants` (up to 5, newest first) |

New DTOs: `AttendanceTrendPoint`, `LeaveByType`, `SetupProgress`.

Repository additions are read-only:

- `AttendanceRecordRepository.countByStatusBetween`
- `LeaveRequestRepository.countApprovedByLeaveTypeBetween`
- `DepartmentRepository.countByIsDeletedFalse`
- `LeaveTypeRepository.countByIsDeletedFalseAndIsActiveTrue`
- `ShiftRepository.countByIsDeletedFalse`
- `TenantRepository.findByStatusNewestFirst` — suspended tenants have
  `is_active = false`, so the active-only lookup cannot serve the list.

`notMarked` remains the active-roster remainder from BE-001, and both
`attendanceToday` and the last trend point share one roster count, so the
headline and the trend reconcile. The dashboard query-count tests were raised
from `< 15` to `< 18` because the phase adds a constant number of queries, not
per-employee queries; the test names state that intent.

### Frontend — shared dashboard components

| Component | Responsibility |
|---|---|
| `AttendanceBreakdown` | Eight counts (Present, WFH, Half day, Absent, On leave, Weekly off, Holiday, Not marked) plus the reconciliation line; WFH is labelled as a subset of present |
| `EmployeeLinkRequired` | 404 `{"canLink": false}` panel linking to `/dashboard/my-profile`; no Retry |
| `DashboardError` | 404 → linking panel, 403 → access denied, other → retry |
| `SetupChecklist` | Four linked steps (employees, departments, leave types, shifts), per-tenant permanent dismissal, auto-hide when complete |
| `AttendanceTrendChart` | Seven stacked CSS bars with text summary and empty state |
| `LeaveByTypeChart` | Horizontal CSS bars with total days and empty state |
| `setupStorage` | Tenant-scoped `localStorage` guard for the dismissed checklist |

`DashboardCards.tsx` was deleted. `types.ts`, `contractFixtures.ts` and
`contractFixtures.test.ts` were extended so `tsc` proves every new field is
typed and every fixture reconciles.

### Per dashboard

- **Admin:** all eight counts, seven-day trend, leave by type, setup checklist,
  linked activity, `As of HH:mm` + Refresh.
- **Manager:** same eight-count breakdown; leave calendar built only from the
  server's tenant `today` (no browser-date fallback); approvals/links gated on
  their own permissions; 403/404 states.
- **Employee:** status badge with human labels, always-visible check-in/out row
  with a reason when disabled, month tiles including Late/Early, balances and
  requests, linking panel on 404.
- **Platform:** four counters (total, active, suspended, inactive), recent and
  suspended tenant rows linked to the registry, and a registry filter
  (`?tenant=<slug>`) with a "Show all tenants" reset.

Activity summaries no longer append `(ENTITY_TYPE)`; the client maps
`eventType` to an actor-phrased sentence and links `referenceId` by
`referenceType`.

## Finding closures

| ID | Evidence |
|---|---|
| DASH-001 | `AdminDashboard.test.tsx` "renders all nine attendance counts…" asserts all labels and `6 of 8 accounted for · 2 not marked yet`; `AdminDashboardIT` asserts payload totals. |
| DASH-002 | `ManagerDashboard.test.tsx` "renders the same eight-count breakdown…" (fixture `5 of 6 accounted for · 1 not marked yet`). |
| DASH-003 | `PlatformDashboard.test.tsx` "renders all four counters including inactive tenants"; `PlatformDashboardIT` proves the counters reconcile. |
| DASH-004 | `AdminDashboard`/`ManagerDashboard`/`EmployeeDashboard` tests assert the linking panel on 404 and access denied on 403; generic errors still retry. |
| DASH-005 | `SetupChecklist.test.tsx` (links, dismissal, auto-hide) and `02-admin-new-tenant-checklist.png`. |
| DASH-006 | `Charts.test.tsx` (7 points, text alternative, empty states, one row per leave type); no package added. |
| DASH-007 | `ManagerDashboard.test.tsx` "builds the leave calendar from the tenant date when attendance is not permitted"; `ManagerDashboardIT` asserts `today`. |
| DASH-008 | `EmployeeDashboard.test.tsx` covers the enabled path, unavailable action reason, and missing permission; the action row is never hidden. |
| DASH-009 | `PlatformDashboard.test.tsx` links recent and suspended tenants; `PlatformTenantsPage` reads `?tenant=`; `PlatformDashboardIT` lists a suspended tenant. |
| DASH-010 | Re-verified: `grep -n max-w frontend/src/modules/dashboard/*.tsx` is empty; screenshots show full shell width. |
| DASH-011 | `AdminDashboard.test.tsx` "shows freshness and a working refresh control"; every dashboard uses the same `PageHeader` meta and refresh pattern. |
| DASH-012 | `AdminDashboard.test.tsx` "turns recent activity into a linked, human sentence"; backend summaries carry no entity suffix. |
| DASH-013 | `EmployeeDashboard.test.tsx` "renders profile, shift, late/early tiles, and labelled statuses" asserts human labels, not raw enums. |
| DOC-005 | `MASTER_ROADMAP.md` states two dependency-free charts exist and removes the "small CSS bars" claim. |

BE-005 is re-verified by `EmployeeDashboardIT.monthAttendanceIncludesLateAndEarlyCounts`
and the employee screenshot's Late/Early tiles.

## Acceptance criteria

| Criterion | Result | Evidence |
|---|---|---|
| Admin shows every attendance count and reconciles to headcount | Pass | `AdminDashboard.test.tsx`, `AdminDashboardIT`; `01-admin-dashboard.png` |
| Manager without attendance permission gets a correctly-dated calendar | Pass | `ManagerDashboard.test.tsx`, `ManagerDashboardIT`; `03-manager-dashboard.png` |
| Unlinked manager/employee sees linking guidance, not Retry | Pass | `EmployeeLinkRequired` tests in both dashboards |
| Zero-data tenant sees a four-step checklist with working links | Pass | `SetupChecklist.test.tsx`; `02-admin-new-tenant-checklist.png` |
| Employee action row always present with a reason | Pass | `EmployeeDashboard.test.tsx`; `04-employee-dashboard.png` |
| Trend and leave-by-type render with meaningful empty states, no dependency | Pass | `Charts.test.tsx`; bundle has no chart package |
| Header shows `As of HH:mm` and Refresh | Pass | `AdminDashboard.test.tsx` |
| Dashboard fills the shell at ≥1280 px | Pass | `AdminDashboard.test.tsx`; all 1440 px screenshots |

## Screenshots

Stored in `docs/assets/phase-10/dashboard/` and visually reviewed:

| File | Shows |
|---|---|
| `01-admin-dashboard.png` | Eight counts, stacked 7-day trend, leave-by-type, linked activity, freshness/refresh |
| `02-admin-new-tenant-checklist.png` | Four-step checklist and chart empty states on a blank tenant |
| `03-manager-dashboard.png` | Eight counts and leave calendar dated from the tenant `today` (08 Dec 2026) |
| `04-employee-dashboard.png` | WFH badge, check-in/out row, month tiles with Late/Early, balances |
| `05-platform-dashboard.png` | Four counters, linked recent tenants, suspended tenant list |

The screenshots use a dedicated seeded tenant (`phase10demo`) and a blank tenant
(`phase10blank`) created for this run; no production data was touched. The
temporary seeding script and Playwright harness were deleted before the gate.

## Verification

```text
$ cd backend && mvn -q -DskipTests=false test
MAVEN_EXIT=0
surefire: 48 report files, 234 tests, 0 failures, 0 errors, 0 skipped
```

```text
$ cd frontend && npx tsc --noEmit
TSC_EXIT=0
$ npm run lint
Found 0 warnings and 0 errors. (178 files)
$ npm test
Test Files  50 passed (50)
Tests       210 passed (210)
$ npm run build
dist/assets/index-*.css   38.01 kB │ gzip:   7.69 kB
dist/assets/index-*.js   891.39 kB │ gzip: 233.93 kB
BUILD_EXIT=0
```

Gate scans on the phase diff and new files:

```text
@Disabled / TODO / FIXME / XXX            no matches
window.confirm                           no new matches
bg-white rounded-xl                      no new matches
bg-brand-blue                            no new matches
README.md, PHASE_1…PHASE_9 reports       unmodified
```

The 500 kB build warning is pre-existing FE-009 (route-level `React.lazy`,
Phase F), not a Phase D regression.

## Deviations and decisions

1. **DASH-010 is Phase C work, counted in D.** The plan's own traceability
   matrix lists it under C; Phase D re-verified it. All 14 in-scope IDs are
   nevertheless resolved.
2. **Trend/leave aggregates live in the existing payloads.** The dashboard
   contract already promised a complete overview; adding three fields avoids a
   second request and keeps the no-new-endpoint rule.
3. **Suspended tenants need a separate repository query.** `findByStatusNewestFirst`
   is read-only and additive; no schema change.
4. **Activity phrasing moved to the client.** The backend summary is neutral
   (`Actor did X`), and the client supplies the entity label and link. This
   keeps link routing in the UI where the route table lives.
5. **Bundle guard exceeded in raw bytes.** The build grew 15.20 kB raw
   (876.19 → 891.39) and 3.66 kB gzip (230.27 → 233.93). The plan's mitigation
   targeted < 5 kB gzip; raw bytes exceed a 5 kB raw reading, but no package was
   added and the gzip delta is inside the guard. Recorded here rather than
   hidden.
6. **Query-count bound raised.** `< 15` → `< 18` for the admin and manager
   dashboard tests, with comments explaining that the queries are constant per
   request, not per employee.
7. **Platform drill-down is a registry filter, not a new endpoint.** The page
   loads one 100-row page and filters by slug client-side, with "Show all
   tenants" to reset. A server-side tenant-search endpoint remains out of scope.

## Known limitations

- Charts are static CSS bars: no hover tooltips, range selector, or
  drill-through. Those remain post-release work.
- Setup-checklist dismissal is per tenant in `localStorage`; clearing browser
  storage brings it back.
- The registry drill-down filters the first 100 tenants only, consistent with
  the existing registry page size.
- The dashboard still refetches on mount and focus; there is no cache or
  materialized aggregate.
- Screenshot data is seeded demo data, not a production snapshot.

## Docs updated

`API_DESIGN.md` (admin/manager/platform dashboard tables and semantics),
`MASTER_ROADMAP.md` (Current State, chart claim, Phase 8 carry-over),
`BUGS_AND_GAPS.md` (Phase Status + Resolution Log), `IMPLEMENTATION_PLAN.md`
(Phase D COMPLETED, all exit criteria ticked, outcome recorded), and this
report.

## Next phase

Phase 10-E — Module polish: DS-001/DS-002/FE-001/FE-005/FE-006 per-module
adoption, FE-004/FE-007, DS-004, DS-005. Not started.
