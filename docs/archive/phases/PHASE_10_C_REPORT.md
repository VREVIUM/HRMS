# Phase 10-C Report — Frontend foundation

Branch: `feat/frontend-design-overhaul` (local, not pushed)
Date: 2026-12-07
Findings in scope: DS-001, DS-002, DS-003, DS-006, DS-007, DS-008, FE-001,
FE-002, FE-005, FE-006, FE-010, NAV-001…NAV-010, DASH-010, SEC-002, SEC-007
Companion documents: `docs/audit/BUGS_AND_GAPS.md`, `docs/audit/IMPLEMENTATION_PLAN.md`

## Status

- **Delivered:** 15 React primitives with Vitest coverage, the rebuilt shell
  (permission-filtered groups, accessible drawer, account menu, breadcrumbs,
  skip link, persisted collapse, tenant display name), all 12
  `window.confirm` sites replaced, one status-badge system, and the dead CSS
  layer removed.
- **Scope split, recorded in `BUGS_AND_GAPS.md`:** the plan lists DS-001,
  DS-002, FE-001, FE-005 and FE-006 in both C and E. Phase C ships the
  foundation; the per-module adoption (PageHeader on every route, DataTable on
  list pages, toasts on every mutation, skeleton/error replacement) is Phase E.
  This is exactly what this phase's risk register permits: "Freeze scope to the
  15 primitives and the shell; module-by-module adoption happens in Phase E."
- **Not touched:** auth screens, route paths, permissions, API paths.
- **Constraints honoured:** no new dependency, no new env var, `README.md` and
  `PHASE_1_REPORT.md` … `PHASE_9_REPORT.md` untouched, no push.

## Delivered

### Primitives (`frontend/src/components/ui`)

| Primitive | Test |
|---|---|
| `PageHeader` | `States.test.tsx` |
| `EmptyState` / `ErrorState` | `States.test.tsx` |
| `Skeleton` / `SkeletonText` / `SkeletonTable` / `SkeletonCards` | `DataTable.test.tsx` (busy state) |
| `DataTable` (loading/empty/error/sort/pagination) | `DataTable.test.tsx` |
| `Tabs` (roving tabindex, Arrow/Home/End) | `Tabs.test.tsx` |
| `Drawer` (Escape, trap, scroll lock, hidden when closed) | `Drawer.test.tsx` |
| `Toast` + `ToastProvider` + `useToast` | `Toast.test.tsx` |
| `ConfirmDialog` + `useConfirm` | `ConfirmDialog.test.tsx` |
| `Menu` (dropdown) | `Menu.test.tsx` |
| `Tooltip` (escapes scroll containers) | `Tooltip.test.tsx` |
| `Avatar` | `Avatar.test.tsx` |
| `SearchInput` (debounced) | `SearchInput.test.tsx` |
| `StatCard` | `StatCard.test.tsx` |
| `ChartCard` (required text summary) | `ChartCard.test.tsx` |
| `AppErrorBoundary` | `AppErrorBoundary.test.tsx` |

`Button` gained `forwardRef` (needed by the dialog's focus management). The
`toastContext.ts` split keeps the React Fast Refresh lint rule at zero.

### Shell (`layouts/DashboardLayout.tsx`)

- Groups: **Mine / People / Time / Organization / Platform / System**, every
  group filtered by `canAccess` (permission or role). Empty groups disappear.
- `Role`-gated Platform and System items; System Health and platform routes are
  also wrapped in `RequireRole` at the router (SEC-002, SEC-007).
- Mobile: `Drawer` (hidden + `aria-hidden` when closed, Escape, focus trap,
  backdrop, scroll lock, focus restored to the trigger).
- Header: skip link, collapse toggle (`aria-expanded`), breadcrumb
  (Dashboard / section / item, permission-filtered), organisation name,
  account menu (My profile, My team, Sign out; Arrow/Home/End/Escape).
- Collapsed rail: `aria-label` on every link, `sr-only` label, styled tooltip
  rendered with fixed coordinates so the nav's scroll box cannot clip it.
- Collapse preference persists under `vrevium.sidebar.collapsed`.
- The notification bell is removed (no dead control).
- Brand asset corrected to the transparent logo; the previous
  `brightness-0 invert` rendered a solid white block on navy.

### Design-system cleanup

- `styles/components.css` reduced to `.label`, `.input`, table typography,
  focus ring and reduced-motion rules. `.card`, `.btn*`, `.badge*` deleted
  (0 usages).
- Six empty page stylesheets deleted; `globals.css` imports only `auth.css`.
- `StatusBadge` is the single status map (extended with `LATE`, `HALF_DAY`,
  `ON_LEAVE`, `HOLIDAY`, `WEEKLY_OFF`); local badge implementations in
  `ShiftsPage` and `PlatformTenantsPage`, and `statusClass` in
  `attendance/format.ts`, are gone.
- Dashboards dropped their `max-w-*` wrappers; the shell owns the 1440 px
  container (DASH-010).

### `window.confirm` → `ConfirmDialog`

Twelve sites replaced across `HolidaysPage`, `EmployeeUserAccountPanel`,
`EmployeeSubresources` (3), `MyRegularizationPage`, `EmployeeDetailPage`,
`MyLeavePage`, `LeavePoliciesPage`, `LeaveTypesPage`, `ShiftDetailPage`,
`OrgMasterDataPage`. Each now calls `await confirm({...})` with a title,
description, destructive tone and a specific confirm label. Page tests click
through the real dialog instead of spying on `window.confirm`.

## Route-state matrix

Legend: **P** = shared primitive wired in Phase C; **L** = page-local
implementation that Phase E replaces with the primitive; **G** = route guard.

| Route | Loading | Empty | Error | Denied |
|---|---|---|---|---|
| `/dashboard` (role router) | P `SkeletonCards` (D) | L | P `ErrorState` (D) | G `RequirePermission` |
| `/dashboard/health` | L | n/a | L | G `RequireRole` |
| `/dashboard/platform/tenants` | L | L | L | G `RequireRole` |
| `/dashboard/platform/audit` | L | L | L | G `RequireRole` |
| `/dashboard/audit-log` | L | L | L | G `RequirePermission` |
| `/dashboard/my-profile` | L | n/a | L | G `RequirePermission` |
| `/dashboard/my-team` | L | L | L | G `RequirePermission` |
| `/dashboard/my-shift` | L | L | L | G `RequirePermission` |
| `/dashboard/attendance/my` | L | L | L | G `RequirePermission` |
| `/dashboard/attendance/regularization` | L | L | L | G `RequirePermission` |
| `/dashboard/attendance/records` | L | L | L | G `RequireAnyPermission` |
| `/dashboard/attendance/records/:id` | L | n/a | L + 404 | G `RequireAnyPermission` |
| `/dashboard/attendance/regularization/review` | L | L | L | G `RequirePermission` |
| `/dashboard/attendance/policy` | L | L | L | G `RequirePermission` |
| `/dashboard/attendance/holidays` | L | L | L | G `RequirePermission` |
| `/dashboard/attendance/period-locks` | L | L | L | G `RequirePermission` |
| `/dashboard/leave/my` | L | L | L | G `RequireAnyPermission` |
| `/dashboard/leave/approvals` | L | L | L | G `RequirePermission` |
| `/dashboard/leave/types` | L | L | L | G `RequirePermission` |
| `/dashboard/leave/policies` | L | L | L | G `RequirePermission` |
| `/dashboard/leave/balances` | L | L | L | G `RequireAnyPermission` |
| `/dashboard/shifts` | L | L | L | G `RequirePermission` |
| `/dashboard/shifts/new` | n/a | n/a | L | G `RequirePermission` |
| `/dashboard/shifts/:id` | L | n/a | L + 404 | G `RequirePermission` |
| `/dashboard/shifts/:id/edit` | L | n/a | L + 404 | G `RequirePermission` |
| `/dashboard/organization/*` (6) | L | L | L | G `RequirePermission` |
| `/dashboard/employees` | L | L | L | G `RequirePermission` |
| `/dashboard/employees/new` | n/a | n/a | L | G `RequirePermission` |
| `/dashboard/employees/:id` | L | n/a | L + 404 | G `RequireAnyPermission` |
| `/dashboard/employees/:id/edit` | L | n/a | L + 404 | G `RequirePermission` |
| auth routes (`/login` … `/onboarding`) | n/a | n/a | L | public |
| `*` | n/a | n/a | 404 page | n/a |

Every route already has loading, empty (where a list can be empty), error and
denial handling; Phase E replaces the **L** cells with `Skeleton*`,
`EmptyState` and `ErrorState` and records the adoption table per module.
`DataTable` is the target for the list routes.

## Screenshots

Committed under `docs/assets/phase-10/shell/`:

| File | What it proves |
|---|---|
| `01-dashboard-desktop.png` | Sectioned, permission-filtered sidebar; breadcrumb; organisation context; account trigger; full-width dashboard; logo |
| `02-account-menu.png` | Account dropdown with My profile / My team / Sign out, `aria-haspopup` trigger |
| `03-collapsed-sidebar.png` | Icon rail, `aria-label` names and the styled tooltip escaping the scroll box |
| `04-mobile-drawer.png` | 390 px drawer with backdrop, close button, grouped nav |
| `05-mobile-closed.png` | Closed state: content, no drawer, no invisible tab stop |

Captured with a temporary Playwright spec against the local dev backend by
registering a throwaway tenant. The spec was deleted after capture; the images
are the evidence artifact.

The screenshot run also exposed two real defects that were fixed before the
images were accepted: the logo filter produced a white block, and the collapsed
tooltip was clipped by the nav's scroll container.

## Verification

```text
$ cd frontend && npx tsc --noEmit
TSC=0
$ npm run lint
Found 0 warnings and 0 errors. (168 files)
$ npm test -- --run
Test Files  48 passed (48)
Tests       187 passed (187)
$ npm run build
dist/assets/index-*.js   876.19 kB │ gzip: 230.27 kB
dist/assets/index-*.css   36.98 kB │ gzip:   7.55 kB
BUILD=0
```

```text
$ cd backend && mvn -q -DskipTests=false test
EXIT=0
surefire: 48 report files, 233 tests, 0 failures, 0 errors, 0 skipped
```

The backend was not modified in Phase C; the run above is the same full-suite
run that validates the A+B tree.

Gate scans:

```text
$ grep -rn "window.confirm" frontend/src --include=*.tsx
only the ConfirmDialog/useConfirm documentation comments
$ grep -rn "bg-white rounded-xl" frontend/src | wc -l
114   (pre-existing literals; migration is the Phase E workstream)
$ grep -n "max-w" frontend/src/modules/dashboard/*.tsx
(no matches)
$ grep -rn "@Disabled\|TODO\|FIXME\|XXX" backend/src
(no matches)
$ grep -c "Time Handling" docs/DATABASE_DESIGN.md
1
```

Bundle: 876.19 kB (230.27 kB gzip) in one chunk. The 500 kB warning is expected
and is FE-009, which the traceability matrix assigns to Phase F (route-level
`React.lazy`).

## Docs updated

`DESIGN_SYSTEM.md` (Appendix A — component implementation status),
`API_DESIGN.md` (`tenantDisplayName` on `/auth/me`), `MASTER_ROADMAP.md`
(Current State), `BUGS_AND_GAPS.md` (Phase Status + Resolution Log),
`IMPLEMENTATION_PLAN.md` (Phase B and C marked COMPLETED with outcomes), and
this report.

## Known limitations

- DS-001/DS-002/FE-001/FE-005/FE-006 module adoption is not in this phase; the
  plan's Phase E rows own it. The grep gate for literal card wrappers therefore
  still reports 114, unchanged from the audit.
- NAV-007 uses the permission-filtered nav for the trail instead of
  `useMatches()` route handles, so a detail page shows its section root rather
  than a record-specific crumb. Recorded in `BUGS_AND_GAPS.md`.
- Tabs is built and tested but not yet used; DS-005 (employee-detail split) is
  Phase E by the traceability matrix.
- Screenshots were captured against the dev profile with a brand-new tenant, so
  dashboards intentionally show the zero/empty states.

## Next phase

Phase 10-D — Dashboard v2 (DASH-001…DASH-013, BE-005…BE-007, acceptance tests
per role, dashboard screenshots).
