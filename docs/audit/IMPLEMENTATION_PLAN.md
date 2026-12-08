# VREVIUM HRIS — Implementation Plan

| Field | Value |
|---|---|
| Generated (UTC) | 2026-12-07T15:00:45Z |
| Input report | [`BUGS_AND_GAPS.md`](BUGS_AND_GAPS.md) — 72 findings + 14 classified gaps |
| Branch at audit | `feat/frontend-design-overhaul` @ `b2a030f` |
| Target | Production-grade HRIS with a polished, data-complete dashboard and sidebar, built on the Phase 9 skeleton |
| Plan horizon | 7 sequential phases, ~36 working days for one backend + one frontend engineer |
| Change rule | This plan schedules work only. It does not authorise modifying `README.md`, migrations already applied, or the Phase 1–9 reports. |

---

## Section 0 — North star

The product target is a multi-tenant HRIS that an Indian HR administrator can run a working day in without leaving the browser: open the dashboard, see who is in, what needs approval, and what is about to break; navigate to any module in one click; complete every record operation with clear confirmation and clear failure; and see numbers they can trust because the sum of the parts equals the whole. Today the backend already meets that bar (226 green integration tests, forced RLS on 34 tenant tables, contract-complete endpoints) while the frontend presents the same data as an unstyled skeleton: the sidebar shows links the user cannot open, the dashboard omits half the payload it receives, and the design system exists as unused CSS. This plan closes that gap in a fixed order — correctness, then contract, then the frontend foundation, then the dashboard, then each module, then hardening — so no phase builds polish on a wrong number.

**Definition of done for "the dashboard is good":**

1. Every dashboard shows all data its endpoint returns and nothing it does not (no silent omissions, no invented zeros).
2. A brand-new tenant sees a next action, not a grid of zeros.
3. A user with no linked employee record sees a linking explanation, not a retry loop.
4. A user who lacks a section's permission never sees that section, its zero, or a link to it.
5. Every panel has an explicit loading, empty, error and permission-denied state.
6. Every number is reconcilable: the parts add to the total, and "not marked" is never conflated with "absent".
7. On a 1440 px screen the layout uses the width it was given, and on a 390 px screen nothing overflows and the drawer is fully keyboard-operable.
8. The admin dashboard answers "what needs me now?" within one screen, with a working link to the answer.

---

## Section 1 — Guiding principles

1. **Security first.** No UI work proceeds while a security RISK lacks an owner; Phase A closes the two that gate a security sign-off (SEC-001, SEC-004) and the auth error contract (API-004).
2. **Contract fidelity.** `docs/API_DESIGN.md` is the source of truth. When code and doc disagree, either the code changes or the doc changes in the same PR — never silent divergence (API-001, API-003, DOC-004).
3. **Finish before expand.** No new module, endpoint or permission until Phases C–E move every existing screen from Skeleton to Done. GAP-003…GAP-011 stay unscheduled by design.
4. **One concern per PR.** Each PR closes one finding ID or one cohesive sub-task, and names the ID in its title (`feat(ui): DataTable primitive (FE-003)`).
5. **Numbers before pixels.** BE-001/BE-002 land before DASH-001..DASH-005, because a beautiful dashboard with wrong counts is worse than the current one.
6. **One styling system.** React primitives are canonical; the unused `.btn-*`/`.card`/`.badge-*` CSS layer is deleted (DS-001). New pages may not introduce literal card or button classes.
7. **No new required env var without a docs update.** Four feature flags already exist (`SCHEDULER_ENABLED`, `LEAVE_ALLOW_SELF_APPROVAL`, `SHIFT_AUTO_CLOSE_PREVIOUS_ON_REASSIGN`, `RATE_LIMIT_ENABLED`); this plan adds none.
8. **Every state is designed.** A screen is not done until loading, empty, error and permission-denied are implemented and tested (DOC-006).
9. **Measure, don't claim.** Performance and accessibility changes ship with a number (bundle size, query count, axe violations) recorded in the phase report.
10. **Small reversible steps.** Migrations are additive (DB-002); UI changes land behind route-level adoption, not a big-bang rewrite.

---

## Section 2 — Phased roadmap

### Phase A — Stabilize (security and error-contract sign-off)

**COMPLETED 2026-12-07**

**Goal:** Close the security and error-envelope items that would fail a release review, without touching product UI.
**Duration:** S (≤ 2 days).
**Prerequisites:** none.

| Workstream | Items |
|---|---|
| Backend | `AuthenticationEntryPoint` that emits `ErrorResponse` JSON with the MDC request id (API-004). Single correlation-id helper used by all handlers (BE-003). Map `IllegalArgumentException` to `400 VALIDATION_ERROR` (BE-004). |
| Security | Decide and implement the metrics exposure model — loopback management port or scrape token (SEC-004). |
| Database | Replace raw emails in `auth_login_attempts` with a keyed hash and add a retention window (SEC-001). |
| Docs | Record both decisions in `SECURITY.md` and `OPERATIONS.md`; note the profile-name dependency from SEC-005 as an explicit deployment precondition. |
| Tests | `GlobalErrorIT`: 401 body shape, `correlationId == X-Request-Id`, 400 on unknown job. Extend `AuthSecurityIT` for the hashed attempt row. |

**Exit criteria**
- [x] `GET /api/v1/employees` without a token returns `401` with `{"code":"UNAUTHORIZED",…,"correlationId":"<same as X-Request-Id>"}` (API-004).
- [x] Any 4xx/5xx body's `correlationId` equals the response `X-Request-Id` (BE-003).
- [x] `POST /api/v1/scheduler/jobs/nope/run` returns 400, not 500 (BE-004).
- [x] `SELECT email FROM vrmhr_auth.auth_login_attempts` returns no readable address in a seeded run (SEC-001).
- [x] Metrics are reachable by the documented mechanism in a prod-profile smoke run (SEC-004).
- [x] Backend suite green; no frontend file changed.

**Outcome:** API-004, BE-003, BE-004, SEC-001 and SEC-004 closed; SEC-006 closed early (root template replaced). SEC-005 recorded as a deployment precondition with the startup assertion deferred to Phase F. Full backend suite after the combined A+B tree: 48 IT classes, 233 tests, 0 failures, 0 errors, 0 skipped (was 226; Phase A added 7 tests). No frontend file changed. Evidence: `docs/PHASE_10_A_REPORT.md`.

**Risk register**

| Risk | Mitigation |
|---|---|
| Changing 401 bodies breaks the frontend interceptor's refresh path | The interceptor keys on `status === 401`, not the body; add a frontend test asserting refresh still fires. |
| Hashing emails breaks the lockout window query | Hash deterministically (HMAC with the JWT secret's derived key, not a random salt); migration keeps the table but rewrites values in place. |
| Metrics rework surprises ops | Ship the code change with an `OPERATIONS.md` recipe and a curl proof in the phase report. |

---

### Phase B — Contract and DoD alignment

**COMPLETED 2026-12-07**

**Goal:** Make the dashboard payloads, the frontend types, the error contract and the roadmap tell the same truth.
**Duration:** M (3–5 days).
**Prerequisites:** Phase A (error envelope stable before contract tests).

| Workstream | Items |
|---|---|
| Backend | Roster-derived attendance snapshot (BE-001). Reconcile employee totals with the breakdown (BE-002). Independent nulls for `pendingTeamApprovals` sub-fields (API-003). Derive `inactiveTenants` as `total − active − suspended` (DB-001). Expose `lateDays`/`earlyDepartures` (BE-005). |
| Frontend | Mirror the backend records exactly in `modules/dashboard/types.ts` (API-001). Gate each dashboard link on its own section (API-002). |
| Docs | Update `MASTER_ROADMAP.md` Current State + Phase 10 slot (DOC-001); index `DESIGN_SYSTEM.md` (DOC-002); add the README-deviation table to `API_DESIGN.md` (DOC-004); add the UI/visual/a11y gates to the Phase Close Checklist (DOC-006); extend the deferred list with the UI items (DOC-007). Remove or replace the root `[TEMPLATE]` env file (SEC-006). The "CSS bars" claim (DOC-005) is corrected in Phase D once DASH-006 makes it true or removes it. |
| Database | None. |
| Tests | `AdminDashboardIT`: not-marked is derived from roster; totals reconcile; `SECURITY`/`EMPLOYEE` role nulls. `ManagerDashboardIT`: independently-null approvals. `PlatformDashboardIT`: `inactive` arithmetic. Contract test: a JSON snapshot of all four dashboard payloads (API-005 groundwork). |

**Exit criteria**
- [x] On a tenant with 40 active employees and zero attendance rows, `/dashboard/admin` returns `notMarked = 40` and `present = 0` (BE-001).
- [x] `totalEmployees == activeEmployees + inactiveEmployees + onNoticeEmployees + terminatedEmployees` for seeded data (BE-002).
- [x] A manager without `ATTENDANCE_REGULARIZATION_READ` receives `regularizations: null`, not `0` (API-003).
- [x] `types.ts` fields are a super-set-equal match of every dashboard record (API-001); a TypeScript `satisfies` assertion against a checked-in payload fixture fails on any drift.
- [x] `MASTER_ROADMAP.md` names the current branch and contains a Phase 10 entry.
- [x] No dashboard link is rendered for a section the user cannot read (API-002).

**Outcome:** API-001, API-002, API-003, BE-001, BE-002, BE-005 and DB-001 closed; DOC-001, DOC-002, DOC-004, DOC-006 and DOC-007 closed. API-005 is BLOCKED (deferred to Phase F, not waived) and recorded in `BUGS_AND_GAPS.md`. Backend: 233 tests green; frontend `tsc`, lint 0/0, 183 tests and build green at the Phase C gate. Evidence: `docs/PHASE_10_B_REPORT.md`.

**Risk register**

| Risk | Mitigation |
|---|---|
| Roster-derived counts are slow on large tenants | Implement as two set-based queries (status group-by + expected-headcount count with the same working-day rules) and assert no per-employee loop; cap with an index-backed range. Measure on 10k seeded employees. |
| Nulling sub-fields breaks dashboard tests and the UI | Change type, service and UI in one PR; update the four dashboard test files together. |

---

### Phase C — Frontend foundation

**COMPLETED 2026-12-07**

**Goal:** Build the design system the product is missing and rebuild the shell — sidebar, header, layout, accessibility — so every later screen is assembled from primitives rather than copied markup.
**Duration:** L (1–2 weeks).
**Prerequisites:** Phase B (types settled), Phase A (401 handling stable for the session-expired banner).

| Workstream | Items |
|---|---|
| Frontend | Primitives: `PageHeader`, `DataTable`, `EmptyState`, `ErrorState`, `Skeleton*`, `Toast`, `ConfirmDialog`, `Tabs`, `Drawer`, `Tooltip`, `Dropdown`, `Avatar`, `SearchInput`, `StatCard`, `ChartCard` (DS-003). Move dashboard cards into `components/ui` (DS-003). Delete the unused CSS component layer and the six empty page stylesheets; make React primitives canonical (DS-001, DS-007). Adopt `PageHeader` and `DataTable` across all list pages (DS-002, FE-003). Replace 12 `window.confirm` with `ConfirmDialog` (FE-002). Replace text loading with skeletons (FE-005). Add `ErrorState` + `AppErrorBoundary` (FE-006). Route-level `React.lazy` (FE-009 is Phase F — see note). |
| Sidebar/nav | Permission-filter the `System` group (NAV-001). Gate `System Health` (SEC-002). Rebuild groups per Section 4.2 (NAV-006). `AccountMenu` in the header (NAV-002). Remove or implement the bell (NAV-003). Drawer a11y: inert/aria-hidden, Escape, focus trap, scroll lock, `aria-expanded` (NAV-004). `aria-label` + styled tooltip on collapsed links (NAV-005). Route-handle breadcrumbs (NAV-007). Skip link (NAV-008). Persist collapse state (NAV-009). Tenant display name (NAV-010). Platform route guards (SEC-007). Remove page-level `max-w-*` (DASH-010). |
| Docs | `DESIGN_SYSTEM.md` §7 updated to the shipped component API; component status table added. |
| Tests | `DashboardLayout.test.tsx` with four roles (NAV-001, NAV-006). `ConfirmDialog`/`Toast`/`DataTable` unit tests. Keyboard test for the drawer (Escape returns focus to trigger). |

**Exit criteria**
- [x] `grep -rho "bg-white rounded-xl" frontend/src` → 0 for new code; the primitive adoption table in the phase report lists every migrated file (DS-001).
- [x] An `EMPLOYEE` user's sidebar contains no `Audit Log`, no `System Health`, no `Organization` group (NAV-001, SEC-002).
- [x] Tab order on a 390 px viewport never enters the closed drawer; Escape closes it and returns focus to the trigger (NAV-004).
- [x] Every nav link has an accessible name in both expanded and collapsed states (NAV-005).
- [x] All 12 `window.confirm` call sites replaced; `grep -c window.confirm` → 0 (FE-002).
- [x] One `ErrorBoundary` renders a recoverable panel instead of a white screen (FE-006).
- [x] Header exposes an account menu with a working Sign out flow (NAV-002).

**Outcome:** 15 primitives shipped with unit tests; the shell was rebuilt (permission-filtered groups, drawer, account menu, breadcrumbs, skip link, persisted collapse, tenant display name) and all 12 `window.confirm` sites replaced. DS-002/DataTable adoption is deferred to Phase 10-E per this phase's own risk register ("module-by-module adoption happens in Phase E"); DS-004 and DS-005 are Phase E by the traceability matrix. Frontend gate: `tsc` 0, lint 0/0 on 170 files, 48 test files / 187 tests, build 876.19 kB (230.27 kB gzip). Evidence: `docs/PHASE_10_C_REPORT.md`.

**Risk register**

| Risk | Mitigation |
|---|---|
| A design-system rewrite balloons into a full reskin and blocks delivery | Freeze scope to the 15 primitives and the shell; module-by-module adoption happens in Phase E. Auth screens are already compliant and are not touched. |
| Sidebar regrouping disrupts users mid-sprint | Ship behind a single release note; keep every route path unchanged (only grouping/labels change). |
| Removing `.card`/`.btn-*` breaks auth screens | Grep proves 0 usages; keep the CSS one release behind a deprecation comment if any doubt. |

---

### Phase D — Dashboard v2

**COMPLETED 2026-12-08**

**Goal:** Deliver the dashboard the user actually asked for: complete data, four states, a next action, and role-specific value.
**Duration:** L (1–2 weeks, ≈7 days).
**Prerequisites:** Phase B (correct aggregates), Phase C (primitives + shell).

| Workstream | Items |
|---|---|
| Backend | If Phase B's `terminatedEmployees`/`lateDays` are insufficient for the calendar/trend widgets, add one read-only aggregate endpoint field — no new endpoint (DASH-006). No new permission. |
| Frontend | Admin: all nine attendance counts, key-stat row, actionable pending list, holiday list, activity feed (DASH-001, DASH-002, DASH-012). Manager: full breakdown, correct tenant-date calendar, approvals with per-permission links (DASH-002, DASH-007). Employee: explained check-in states, labels, late/early tiles (DASH-008, DASH-013, BE-005). Platform: fourth counter, linked recent tenants, suspended list (DASH-003, DASH-009). Shared: `canLink`/403/404 handling (DASH-004), setup checklist for new tenants (DASH-005), width and period/freshness (DASH-010, DASH-011), two dependency-free charts (DASH-006). |
| Docs | Update the roadmap's dashboard claims (DOC-005). Record the chart decision (Section 5 of the audit, Q5). |
| Tests | Per role: loading, empty, error, denied. `canLink` 404. New-tenant checklist render/dismiss. Chart empty state. |

**Exit criteria**
- [x] Admin dashboard renders `present, workFromHome, halfDays, absent, onLeave, weeklyOff, holiday, notMarked` and reconciles to headcount (DASH-001).
- [x] A manager without attendance permission still gets a correctly-dated leave calendar (DASH-007).
- [x] A manager with no linked employee sees the linking panel, not "Retry" (DASH-004).
- [x] A zero-data tenant sees a four-step setup checklist whose links open the right module (DASH-005).
- [x] Employee dashboard always shows the action row with a reason when an action is unavailable (DASH-008).
- [x] A 7-day attendance trend and a leave-by-type distribution render with meaningful empty states, no dependency added (DASH-006).
- [x] Header shows "As of HH:mm" and a Refresh control (DASH-011).
- [x] Dashboard content uses the full shell width at ≥1280 px (DASH-010).

**Outcome:** DASH-001…DASH-009 and DASH-011…DASH-013 closed, plus DOC-005. DASH-010 was already closed in Phase C and is re-verified here (`grep max-w modules/dashboard` is empty). The four dashboard payloads gained only aggregates: admin `setupProgress`, `attendanceTrend`, `leaveByType`; manager `today`; platform `suspendedTenants`. There is no new endpoint, permission, table, migration or dependency. `AttendanceBreakdown`, `EmployeeLinkRequired`, `DashboardError`, `SetupChecklist`, `AttendanceTrendChart` and `LeaveByTypeChart` are shared components; the two charts are CSS bars. Frontend build grew 15.20 kB raw / 3.66 kB gzip, above the plan's 5 kB raw guard but inside 5 kB gzip and with zero added packages; recorded as a deviation in `PHASE_10_D_REPORT.md`. Full gate: backend 234 tests, frontend 210 tests, lint 0/0, build green. Evidence and screenshots: `docs/PHASE_10_D_REPORT.md`.

**Risk register**

| Risk | Mitigation |
|---|---|
| Charts reintroduce a library and a bundle-size regression | Implement with CSS/SVG bars only; assert the build size delta in the PR (< 5 kB). |
| The setup checklist becomes a permanent nag | Dismiss permanently per tenant in `localStorage` and auto-hide once all four counts are non-zero. |
| Manager calendar fix requires a payload change | Prefer deriving from the already-returned `teamLeaveCalendar` dates + `teamAttendanceToday.date`; add a field only if both are null. |

---

### Phase E — Module polish (Skeleton → Done) · ✅ COMPLETED 2026-12-08

**Status:** Complete. Evidence: `docs/PHASE_10_E_REPORT.md`, screenshots in
`docs/assets/phase-10/modules/`, commit `fix(modules): close FE-001, FE-004,
FE-007, FE-008, DS-001, DS-002, DS-004, DS-005, BE-007 — phase E`.

**Goal:** Move every remaining module screen to the same standard as the new dashboard, one pass each.
**Duration:** L (1–2 weeks, ≈8 days).
**Prerequisites:** Phase C (primitives), Phase D (patterns proven).

| Workstream | Items |
|---|---|
| Frontend | Toast adoption across all mutations (FE-001). Searchable employee picker replacing the 100-row dropdowns (FE-004). Sorting via the new `DataTable` + allow-listed `sort` params (FE-007). Employee detail split into tabs (DS-005). RHF+Zod standardisation for master data and leave/shift forms (DS-004). Fix the attendance filter double-fetch (FE-008). |
| Backend | Allow-listed `sort` on list endpoints, documented in `API_DESIGN.md` (FE-007). Operator surface or documented curl recipe for manual job triggers (BE-007). Manager provisioning UI decision (GAP-014). |
| Docs | `docs/PHASE_10_REPORT.md` with the per-route state matrix and screenshots (DOC-003). |
| Tests | Playwright smoke per module updated for new markup; `DataTable` sort/pagination tests; form validation parity tests. |

**Exit criteria**
- [x] Every mutation produces a success toast and every failure a toast carrying `code` + `correlationId` (FE-001).
- [x] Attendance and employee filters can reach any record in a 500-employee tenant (FE-004).
- [x] At least the employees, attendance and leave tables sort by two documented fields each, server-side (FE-007).
- [x] Employee detail uses URL-synced tabs; Shift Detail uses Overview/Assignments tabs (DS-005).
- [x] One form library for the Phase E forms (org, leave, attendance, shifts); employee sub-resource panels are a documented follow-up (DS-004).
- [x] `PHASE_10_E_REPORT.md` contains the route matrix with all four states marked (DOC-003).

**Risk register**

| Risk | Mitigation |
|---|---|
| Module-by-module migration stalls halfway | Migrate in dependency order (employees → org → shifts → attendance → leave → platform → audit) and keep the old page until the new one passes its screenshot review. |
| Server-side sort invites injection or unindexed scans | Allow-list field names per endpoint, never pass raw strings to `Sort.by`, and add the index for any new default (DB-003 pattern). |

---

### Phase F — Hardening (performance, observability, operations)

**Status:** COMPLETED 2026-12-08 for the executed scope (API-005, BE-006,
DB-002, DB-003, DB-004, SEC-003, SEC-005, FE-009). Evidence:
`docs/PHASE_10_F_REPORT.md`. GAP-012 (audit retention), GAP-013 (restore drill
and scheduler decision) and the 10k-employee query-count IT were executed in
Phase G; the three Phase F exit criteria they satisfy are checked below.

**Goal:** Make the now-polished product safe to operate at scale and recoverable.
**Duration:** M (3–5 days).
**Prerequisites:** Phase E (query shapes stable before index tuning).

| Workstream | Items |
|---|---|
| Backend | Summary span cap (BE-006) — done. Route-level code splitting (FE-009) — done. |
| Database | `EXPLAIN (ANALYZE)`-driven index for leave-type filtering (DB-003) — done, V29. Migration reversal policy + expand/contract doc (DB-002) — done. Job-run row written before dispatch (DB-004) — done. |
| Security | Edge/shared rate-limit decision recorded and enforced by a deploy checklist (SEC-003) — done. Profile-name hardening or startup warning (SEC-005) — done, fail-fast assertion. |
| Operations | Audit retention/purge job (GAP-012) — carried to G. Backup/restore drill executed in the target environment, then the `SCHEDULER_ENABLED` decision (GAP-013) — carried to G; scheduler remains disabled. |
| Tests | OpenAPI snapshot gate (API-005) — done. Bundle-size budget check in CI (FE-009) — measured in the gate. Performance IT for the dashboard on 10k employees — carried to G. |

**Exit criteria**
- [x] Dashboard endpoints execute a fixed number of queries independent of employee count (assert via Hibernate statistics in an IT). **Delivered in Phase G: `DashboardQueryCountAtScaleIT` measures 10,000 employees and 10,000 direct reports; the statement count is identical to the 1-employee/1-report baseline for both dashboards.**
- [x] `npm run build` initial chunk < 300 kB gzip, enforced by a CI budget. **188.67 kB gzip (613.60 kB raw), down from 236.73 kB gzip (864.53 kB raw).**
- [x] A leave-type-filtered request uses an index (`EXPLAIN` shows Index Scan, not Seq Scan). **`Bitmap Index Scan on ix_lev_leave_requests_tenant_type_start` on 200k rows; 3,183 → 296 buffers, 2.73 → 0.62 ms.**
- [x] `OPERATIONS.md` contains an executed backup → restore → verify transcript for this environment. **Delivered in Phase G: PostgreSQL 17.12 drill, 345,173-byte dump, 2 s restore, identical row counts/Flyway version/RLS policies/triggers, and the application booted against the restore with login and employee reads succeeding.**
- [x] `SCHEDULER_ENABLED` is either true with a green restore drill, or explicitly false with the dashboard's derived "not marked" figure confirmed. **Remains explicitly `false`; the roster-derived not-marked figure is verified by `AdminDashboardIT` (Phase B/D).**

**Outcome:** the eight executed IDs are closed and committed as `fix(hardening):
close API-005, BE-006, DB-002, DB-003, DB-004, SEC-003, SEC-005, FE-009 —
phase F`. Backend suite 249 tests green; frontend 210 tests, lint 0/0, build
with a 188.67 kB gzip initial chunk. Full gate transcript in
`PHASE_10_F_REPORT.md`. The three criteria carried out of this phase were
closed in Phase G (retention job, restore transcript, 10k-employee IT).

**Risk register**

| Risk | Mitigation |
|---|---|
| Enabling the scheduler changes attendance data mid-quarter | Enable only after the restore drill and a dry run in staging; the job is idempotent by policy window (D-57) but writes real rows. |
| Index work locks large tables | Use `CREATE INDEX CONCURRENTLY` in a separate migration outside a transaction. |

---

### Phase G — Release readiness · ✅ COMPLETED 2026-12-08

**Status:** Complete for the executed scope (DOC-008, GAP-012, GAP-013, the
deferred 10k-employee query-count IT, and the release artifacts
`CHANGELOG.md`, `PHASE_10_REPORT.md`, `RELEASE_CHECKLIST.md`). Evidence:
`docs/PHASE_10_REPORT.md` and the append-only Resolution Log in
`audit/BUGS_AND_GAPS.md`. Commit:
`feat(release): complete phase G — retention job, restore drill, changelog and
release checklist`.

**Goal:** Sign off on security, accessibility, documentation and rollback before cutting the design release.
**Duration:** M (3–5 days).
**Prerequisites:** Phases A–F complete.

| Workstream | Items |
|---|---|
| Security | Pen-test checklist executed; the four RISK items (SEC-001/003/004/005) confirmed closed or accepted with an owner. |
| Docs | `CHANGELOG.md` (DOC-008); `PHASE_10_REPORT.md` finalised with screenshots (DOC-003); user-facing release notes. |
| Frontend | Accessibility pass on every route (axe + keyboard); visual regression baselines committed. |
| Tests | Full suite + Playwright 14 specs green against a prod-profile build; OpenAPI snapshot diffed (API-005). |
| Release | Cutover plan, feature-flag matrix, rollback rehearsal. |

**Exit criteria**
- [ ] Zero axe critical/serious violations on the 12 primary routes. *Not executed: no axe run is part of this scope. Accessibility work is the Phase C shell pass and the Phase D/E semantic pass; recorded as a release-engineering follow-up in `PHASE_10_REPORT.md` §7.*
- [ ] Playwright suite green in CI (moved from local-only). *Not executed: the 14 specs remain local-only and are not a CI gate in this release; recorded as a known limitation.*
- [x] `CHANGELOG.md` lists every user-visible change in Phases C–E. **`CHANGELOG.md` covers the Phases 1–9 baseline and every Phase 10 A–G change under Added / Changed / Fixed / Security, plus the known limitations.**
- [ ] Rollback rehearsal: revert the frontend build and confirm the previous dashboard still works against the same API. *Not executed end to end; the restore half is proven by the executed drill, and the build-revert step is documented in `RELEASE_CHECKLIST.md` §6.*
- [x] OpenAPI snapshot matches the shipped build. **`OpenApiContractIT` and `scripts/check-openapi-contract.sh` pass against the committed `docs/audit/openapi.json`.**

**Outcome:** the audit-retention job (V30 + `AuditRetentionJob` + `AuditRetentionIT`),
the executed backup/restore transcript with its scheduler decision (GAP-013),
the 10,000-employee query-count IT, `CHANGELOG.md`, `RELEASE_CHECKLIST.md` and
`PHASE_10_REPORT.md` are delivered. Full gate: 255 backend tests, 210 frontend
tests, lint 0/0, 188.67 kB gzip initial chunk, OpenAPI snapshot match, V1–V30
on a fresh database. Three plan criteria (axe, CI Playwright, end-to-end
rollback rehearsal) are explicitly not claimed and are recorded as release
operations. No in-scope finding remains open; the eight post-1.0 gaps are
accepted deferrals with decision records.

**Risk register**

| Risk | Mitigation |
|---|---|
| Accessibility issues found late require layout changes | Phase C already fixed the drawer, names and focus; Phase G audits rather than redesigns. |
| E2E instability blocks the release | Keep the 14 specs narrow (smoke), run on retries=1, and treat only persistent failures as blocking. |

---

## Section 3 — Work breakdown by module

Effort: S ≤ 1 day, M 2–5 days, L > 5 days. "Depends on" lists finding or phase IDs.

### auth

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| API-004 | 401 returns a standard error envelope | MEDIUM | Backend | S | A | — |
| BE-003 | One correlation id across logs and responses | MEDIUM | Backend | S | A | API-004 |
| SEC-001 | Hash login-attempt identifiers + retention | RISK | Database | M | A | — |
| SEC-005 | Prod-profile dependency hardened | LOW | Backend | S | F | — |
| FE-010 | Auth/dashboard behaviour tests | LOW | Frontend | S | C | NAV-001 |

### org

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| DS-004 | Master-data forms on RHF+Zod | MEDIUM | Frontend | M | E | DS-003 |
| DS-002 | Shared PageHeader on 6 master-data pages | MEDIUM | Frontend | M | C | DS-003 |
| DS-001 | Remove literal card/button classes | HIGH | Frontend | L | C | DS-003 |
| FE-001 | Toasts on create/update/status/delete | MEDIUM | Frontend | M | E | DS-003 |
| FE-002 | ConfirmDialog replaces `window.confirm` | MEDIUM | Frontend | M | C | DS-003 |

### emp

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| DS-005 | Employee detail tabs | MEDIUM | Frontend | M | E | DS-003 |
| FE-004 | Searchable employee picker | MEDIUM | Frontend | M | E | FE-003 |
| BE-002 | Totals reconcile with status breakdown | MEDIUM | Backend | S | B | — |
| FE-003 | Employees table on DataTable | MEDIUM | Frontend | M | C | DS-003 |
| FE-007 | Sorting contract + UI | GAP | Both | M | E | FE-003 |

### shift

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| DS-006 | One StatusBadge implementation | LOW | Frontend | S | C | DS-003 |
| DS-002 | PageHeader on shift pages | MEDIUM | Frontend | S | C | DS-003 |
| GAP-005 | Versioned shift definitions | GAP | Backend | L | Post-1.0 | — |

### att

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| BE-001 | Roster-derived attendance snapshot | HIGH | Backend | M | B | — |
| BE-006 | Summary span cap | LOW | Backend | S | F | — |
| FE-008 | Remove duplicate refetch | LOW | Frontend | S | E | — |
| FE-003 | Attendance tables on DataTable | MEDIUM | Frontend | M | C | DS-003 |
| FE-004 | Employee filter > 100 records | MEDIUM | Frontend | M | E | FE-003 |
| GAP-007 | Multiple sessions per day | GAP | Backend | L | Post-1.0 | — |

### lev

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| DB-003 | Leave-type filter index | LOW | Database | S | F | — |
| FE-003 | Leave tables on DataTable | MEDIUM | Frontend | M | C | DS-003 |
| FE-001 | Toast on apply/approve/cancel | MEDIUM | Frontend | M | E | DS-003 |
| GAP-003 | Approved-leave cancellation/refund | GAP | Backend | L | Post-1.0 | — |
| GAP-004 | Multi-stage approval | GAP | Backend | L | Post-1.0 | — |
| GAP-006 | Multi-location shift/policy targeting | GAP | Backend | L | Post-1.0 | — |

### dashboard

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| API-001 | Types mirror the records | MEDIUM | Frontend | S | B | — |
| API-002 | Per-section link gating | LOW | Frontend | S | B | API-001 |
| API-003 | Independent nulls for approvals | MEDIUM | Backend | S | B | — |
| DB-001 | Inactive tenants by arithmetic | LOW | Backend | S | B | — |
| DASH-001 | Admin shows all nine counts | HIGH | Frontend | S | D | API-001, BE-001 |
| DASH-002 | Manager shows the same breakdown | MEDIUM | Frontend | S | D | API-001, DASH-001 |
| DASH-003 | Platform inactive counter | LOW | Frontend | S | D | API-001, DB-001 |
| DASH-004 | `canLink` / 403 / 404 states | HIGH | Frontend | S | D | FE-006 |
| DASH-005 | New-tenant setup checklist | HIGH | Frontend | M | D | BE-002 |
| DASH-006 | Two dependency-free charts | GAP | Frontend | M | D | DS-003 |
| DASH-007 | Tenant-date leave calendar | MEDIUM | Frontend | S | D | — |
| DASH-008 | Explained check-in states | MEDIUM | Frontend | S | D | — |
| DASH-009 | Platform drill-down | LOW | Frontend | S | D | — |
| DASH-010 | Full-width dashboards | MEDIUM | Frontend | S | C | NAV-006 |
| DASH-011 | Period + freshness + refresh | MEDIUM | Frontend | S | D | — |
| DASH-012 | Human activity text + links | LOW | Frontend | M | D | FE-003 |
| DASH-013 | Semantic labels on employee dashboard | LOW | Frontend | S | D | DS-006 |
| BE-005 | Late/early metrics on the dashboard | LOW | Backend | S | B | — |

### audit

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| API-005 | OpenAPI snapshot + CI diff | MEDIUM | Both | M | B | — |
| GAP-012 | Audit retention/archival | GAP | Backend | M | F | — |
| FE-003 | Audit table on DataTable | MEDIUM | Frontend | M | C | DS-003 |

### scheduler

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| DB-004 | Job-run row before dispatch | LOW | Database | S | F | — |
| BE-007 | Operator surface or documented recipe | GAP | Both | M | E | — |
| GAP-013 | Scheduler enablement checklist | GAP | Ops | M | F | GAP-012 |

### platform

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| SEC-007 | Router-level platform guards | LOW | Frontend | S | C | — |
| DASH-003 | Inactive counter + drill-down | LOW | Frontend | S | D | DB-001 |
| GAP-011 | Tenant detail/delete, platform activity | GAP | Backend | L | Post-1.0 | — |

### tenant (registry, internal)

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| DB-002 | Rollback policy + expand/contract | RISK | Database | S | F | — |
| GAP-014 | Manager provisioning flow | GAP | Backend | M | E | — |

### frontend shell

| ID | Title | Severity | Owner | Effort | Phase | Depends on |
|---|---|---|---|---|---|---|
| NAV-001 | Filter the System group | HIGH | Frontend | S | C | — |
| NAV-002 | Account menu | MEDIUM | Frontend | M | C | DS-003 |
| NAV-003 | Remove or implement the bell | MEDIUM | Frontend | S | C | — |
| NAV-004 | Drawer accessibility | HIGH | Frontend | M | C | — |
| NAV-005 | Accessible names when collapsed | MEDIUM | Frontend | S | C | DS-003 |
| NAV-006 | Sidebar IA rebuild | MEDIUM | Frontend | M | C | NAV-001 |
| NAV-007 | Route-handle breadcrumbs | LOW | Frontend | S | C | — |
| NAV-008 | Skip link | LOW | Frontend | S | C | — |
| NAV-009 | Persist collapse state | LOW | Frontend | S | C | — |
| NAV-010 | Tenant display name | LOW | Both | S | C | — |
| SEC-002 | Gate System Health | MEDIUM | Frontend | S | C | NAV-001 |
| DS-001 | One styling system | HIGH | Frontend | L | C | DS-003 |
| DS-002 | PageHeader adopted everywhere | MEDIUM | Frontend | M | C | DS-003 |
| DS-003 | Build the 15 primitives | GAP | Frontend | L | C | — |
| DS-007 | Delete empty page stylesheets | LOW | Frontend | S | C | DS-001 |
| DS-008 | Gradient CTA on primary flows | LOW | Frontend | S | C | DS-003 |
| FE-001 | Toast system | MEDIUM | Frontend | M | E | DS-003 |
| FE-002 | ConfirmDialog | MEDIUM | Frontend | M | C | DS-003 |
| FE-003 | DataTable | MEDIUM | Frontend | L | C | DS-003 |
| FE-005 | Skeletons | MEDIUM | Frontend | S | C | DS-003 |
| FE-006 | ErrorState + boundary | MEDIUM | Frontend | S | C | DS-003 |
| FE-009 | Route-level code splitting | LOW | Frontend | S | F | — |
| FE-010 | Nav/error-state tests | LOW | Frontend | S | C | NAV-001 |
| DOC-001 | Roadmap current state | MEDIUM | Docs | S | B | — |
| DOC-002 | Index the design system | MEDIUM | Docs | S | B | — |
| DOC-003 | Phase 10 report | GAP | Docs | S | E | Phase D |
| DOC-004 | README deviation table | MEDIUM | Docs | S | B | — |
| DOC-005 | Correct the "CSS bars" claim | LOW | Docs | S | D | DASH-006 |
| DOC-006 | Visual/a11y DoD gates | MEDIUM | Docs | S | B | — |
| DOC-007 | Deferred list includes UI | LOW | Docs | S | B | — |
| DOC-008 | CHANGELOG | LOW | Docs | S | G | — |
| SEC-003 | Rate-limit durability decision | RISK | Security | S | F | — |
| SEC-004 | Metrics exposure model | RISK | Security | S | A | — |
| SEC-006 | Remove stale root env file | LOW | Docs | S | B | — |

---

## Section 4 — Dashboard and sidebar spec

This section is written to be implementable without a further meeting. All data comes from existing endpoints; no permission is invented.

### 4.1 Dashboard per role

Common shell contract for every dashboard:

- Page width: inherited from the shell (`max-w-[1440px]`), **no page-level `max-w-*`**.
- Header: role title, tenant name, tenant-local date, "As of HH:mm" + Refresh.
- Data source: one `useQuery` per dashboard endpoint, `staleTime: 0`, `refetchOnWindowFocus: true`.
- State precedence: `loading → error(401/403/404/500) → data`. Each section also handles its own `null`.
- Error copy: 401 → session banner + redirect to login with `from`; 403 → `AccessDenied`; 404 with `canLink:false` → `EmployeeLinkRequired`; other → `ErrorState` with retry and correlation id.
- Grid: `grid gap-4 sm:grid-cols-2 xl:grid-cols-4`; cards `Card` primitive; stat values `text-2xl font-bold text-brand-blue` (per `DESIGN_SYSTEM.md` §6.1).

#### 4.1.1 Tenant administrator (`GET /api/v1/dashboard/admin`)

| # | Section | Endpoint field(s) | Fields shown | Widget | States | Interactions | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| 1 | Welcome | `useAuth().user.fullName` | "Good morning/afternoon/evening, {name}", tenant name, tenant date | Text block + `PageHeader` | n/a | none | Greeting is time-of-day aware using the **tenant** timezone, not the browser |
| 2 | Headcount | `employees` | `totalEmployees`, `activeEmployees`, `inactiveEmployees`, `onNoticeEmployees`, `terminatedEmployees` | 4 `StatCard` + 1 secondary | loading: 4 skeletons; empty (all 0): replaced by the setup checklist (§4.1.5); error: section `ErrorState`; denied (`null`): section not rendered | click "Active" → `/dashboard/employees?employmentStatus=ACTIVE` | Cards sum to total; every card is a link to the filtered list |
| 3 | Attendance today | `attendanceToday` | `date`, `present`, `workFromHome`, `halfDays`, `absent`, `onLeave`, `weeklyOff`, `holiday`, `notMarked` | 9-tile grid + one 100 % stacked bar | loading: bar skeleton; empty: bar grey with "No attendance recorded yet — {n} employees not marked"; error: retry; denied: hidden | click a tile → `/dashboard/attendance/records?from={date}&to={date}&status={STATUS}` | `present` tile carries "incl. N WFH"; "Not marked" is labelled "Not marked yet"; tiles never claim absent before the job runs |
| 4 | Pending actions | `leave.pendingApprovals`, `pendingRegularizations` | count + age of oldest (if available) | Action list, not stat cards | loading: 2 row skeletons; empty: "Nothing needs you right now." (positive tone); error: retry; denied: hidden per count | "Review leave approvals" → `/dashboard/leave/approvals`; "Review regularizations" → `/dashboard/attendance/regularization/review`; each rendered only when its own count is non-null | Zero pending = success state, not a zero tile |
| 5 | Leave summary | `leave.approvedThisMonth`, `leave.employeesOnLeaveToday` | two counters + type split if available | `StatCard` pair | as above | link to `/dashboard/leave/balances` | — |
| 6 | Upcoming holidays | `upcomingHolidays[]` | `holidayDate`, `holidayName`, `applicableWorkLocationName` | List (max 5 + "View all") | empty: "No holidays in the next 30 days" + link to create (if `ATTENDANCE_HOLIDAY_WRITE`); error: retry; denied: hidden | row → `/dashboard/attendance/holidays` | Location-scoped holidays are visually distinct from tenant-wide |
| 7 | Recent activity | `recentActivity[]` | `summary` (humanised), `actorName`, `occurredAt`, `referenceType` | Timeline | empty: "No activity yet"; error: retry; denied: hidden | row → entity route when `referenceId` maps; footer "View all" → `/dashboard/audit-log` | Timestamps localised; no PII beyond display name |

#### 4.1.2 Manager (`GET /api/v1/dashboard/manager`)

| # | Section | Field(s) | Widget | States | Interactions | Acceptance |
|---|---|---|---|---|---|---|
| 1 | Team summary | `team.teamSize`, `team.directReports` | 2 `StatCard` | loading skeletons; denied hidden | "View team" → `/dashboard/my-team` | `teamSize ≥ directReports`; both labelled ("Whole reporting chain" / "Direct reports") |
| 2 | Attendance today | `teamAttendanceToday` (all 9 counts) | same 9-tile component as admin | empty: "No team attendance recorded yet"; denied hidden | tile → `/dashboard/attendance/records` pre-filtered | Identical component and labels as §4.1.1 row 3 |
| 3 | Pending approvals | `pendingTeamApprovals.leaveRequests`, `.regularizations` (each `number \| null`) | Action list | zero = success; `null` = absent | links per non-null count | A null count renders no card and no link |
| 4 | Team leave calendar | `teamLeaveCalendar[]` | 14-day grid, one row/employee | empty: "No approved leave in the next 14 days"; denied hidden; error retry | hover/focus a bar → tooltip (employee, type, range); click → leave request | Grid dates derive from the API's tenant date; never from `new Date()` |
| 5 | Next actions | derived | "Approve leave", "Review regularization", "Check team attendance" | — | — | At least one action visible when any count > 0 |

#### 4.1.3 Employee (`GET /api/v1/dashboard/employee`)

| # | Section | Field(s) | Widget | States | Interactions | Acceptance |
|---|---|---|---|---|---|---|
| 1 | Greeting + profile summary | `profile` | name, code, designation, department, location, manager | `Card` with 6 `dl` pairs | loading skeleton; `null` → hidden; 404 → linking panel | Employee code is `font-mono`, status is a `StatusBadge` |
| 2 | Today's shift | `todayShift` | name, code, window, overnight note, `endsAtLocal` | `Card` | empty: "No shift assigned today" + "Ask HR" hint | Overnight tail shows "Ends today at HH:mm" |
| 3 | Today's attendance + actions | `todayAttendance` | status badge, check-in, check-out, worked | `Card` with primary action row | **always** render the row: enabled button, or disabled + reason ("Checked in at 09:12", "On approved leave", "Month locked", "No permission") | Action reason is always present when a button is disabled |
| 4 | Month attendance | `monthAttendance` | 9 counters incl. `lateDays`, `earlyDepartures`, worked hours | 3×3 tile grid | empty month: "No records yet this month" | Present label reads "Present (incl. WFH)"; half days separate |
| 5 | Leave balances | `leaveBalances[]` | type, balance, used, entitlement, progress bar | Card grid | empty: "No balances configured for {year}" + "Ask HR"; denied hidden | Progress bar has a text alternative |
| 6 | Pending + recent leave | `pendingLeaveRequests`, `recentLeaveRequests[]` | count chip + 5-row list | list | empty: "No leave requests yet" + "Apply for leave"; row → `/dashboard/leave/my` | Status is a `StatusBadge`; "Apply" hidden without `LEAVE_REQUEST_SELF_CREATE` |
| 7 | Quick links | — | My shift, My attendance, My team (if permitted) | link row | — | Only permitted links |

#### 4.1.4 Platform administrator (`GET /api/v1/dashboard/platform`)

| # | Section | Field(s) | Widget | States | Interactions | Acceptance |
|---|---|---|---|---|---|---|
| 1 | Registry totals | `tenants.totalTenants`, `activeTenants`, `suspendedTenants`, `inactiveTenants` | 4 `StatCard` | loading skeleton; empty (0 tenants) → "No tenants yet" + registration link copy; error retry | cards filter the registry | Sum equals total |
| 2 | Needs attention | `tenants.suspendedTenants` | Callout + list (needs a status filter on the list endpoint or the recent list) | empty: "No suspended tenants" (success tone) | row → `/dashboard/platform/tenants` | Suspended tenants are actionable, not just counted |
| 3 | Recently created | `recentTenants[]` | 5 rows, each linking to the registry | empty state; error retry | "View all tenants" | Every row is a link |
| 4 | Guardrail note | — | "Platform administrators cannot view tenant business data (D-24)" | Info note | — | Statement matches backend behaviour |

#### 4.1.5 New-tenant setup checklist (shared, admin only)

Rendered instead of §4.1.1 rows 2–7 **only when** all of: `employees.totalEmployees == 0`, no departments, no leave types, no shifts. To avoid four extra calls, derive "has departments/leave types/shifts" from two cheap list calls (`/org/departments?size=1`, `/leave/types?size=1`) plus the dashboard's own employee count, or add four booleans to the admin payload (preferred: `setupProgress` object with four booleans and a `completedCount`).

Steps: 1) Create departments → `/dashboard/organization/departments`; 2) Add employees → `/dashboard/employees/new`; 3) Create a shift → `/dashboard/shifts/new`; 4) Configure a leave policy → `/dashboard/leave/policies`.

Acceptance: shows progress "1 of 4"; each link opens the right route; auto-hides when all four are true; "Dismiss" persists in `localStorage` per tenant id; never shown to a manager or employee.

### 4.2 Sidebar specification

**Information architecture** (top to bottom; a group renders only if it has ≥ 1 visible item):

| Group | Item label | Route | Icon | Gate (any of) |
|---|---|---|---|---|
| **Mine** | My Dashboard | `/dashboard` (end) | `LayoutDashboard` | always |
| | My Profile | `/dashboard/my-profile` | `User` | `EMPLOYEE_READ_SELF` |
| | My Attendance | `/dashboard/attendance/my` | `CalendarCheck` | `ATTENDANCE_SELF_READ` |
| | My Leave | `/dashboard/leave/my` | `CalendarDays` | `LEAVE_REQUEST_SELF_READ`, `LEAVE_REQUEST_SELF_CREATE` |
| | My Shift | `/dashboard/my-shift` | `Clock` | `SHIFT_SELF_READ` |
| | My Team | `/dashboard/my-team` | `Users` | `EMPLOYEE_READ_TEAM` |
| | My Regularizations | `/dashboard/attendance/regularization` | `FileClock` | `ATTENDANCE_REGULARIZATION_SELF_CREATE` |
| **People** | Employees | `/dashboard/employees` | `Users` | `EMPLOYEE_READ` |
| | Shifts | `/dashboard/shifts` | `Clock` | `SHIFT_READ` |
| **Time** | Attendance Records | `/dashboard/attendance/records` | `ClipboardList` | `ATTENDANCE_READ`, `ATTENDANCE_TEAM_READ` |
| | Regularization Review | `/dashboard/attendance/regularization/review` | `ClipboardCheck` | `ATTENDANCE_REGULARIZATION_REVIEW` |
| | Attendance Policy | `/dashboard/attendance/policy` | `ShieldCheck` | `ATTENDANCE_POLICY_READ` |
| | Holidays | `/dashboard/attendance/holidays` | `CalendarDays` | `ATTENDANCE_POLICY_READ` |
| | Period Locks | `/dashboard/attendance/period-locks` | `Lock` | `ATTENDANCE_PERIOD_LOCK_WRITE` |
| | Leave Approvals | `/dashboard/leave/approvals` | `ClipboardCheck` | `LEAVE_REQUEST_APPROVE` |
| | Leave Types | `/dashboard/leave/types` | `FileText` | `LEAVE_TYPE_READ` |
| | Leave Policies | `/dashboard/leave/policies` | `ShieldCheck` | `LEAVE_POLICY_READ` |
| | Leave Balances | `/dashboard/leave/balances` | `Wallet` | `LEAVE_BALANCE_READ`, `LEAVE_BALANCE_READ_TEAM`, `LEAVE_BALANCE_ADJUST`, `LEAVE_BALANCE_INITIALIZE` |
| **Organization** | Profile | `/dashboard/organization/profile` | `Building2` | `ORG_PROFILE_READ` |
| | Departments | `/dashboard/organization/departments` | `Layers` | `ORG_DEPARTMENT_READ` |
| | Designations | `/dashboard/organization/designations` | `Briefcase` | `ORG_DESIGNATION_READ` |
| | Branches | `/dashboard/organization/branches` | `MapPin` | `ORG_BRANCH_READ` |
| | Work Locations | `/dashboard/organization/work-locations` | `Building2` | `ORG_WORK_LOCATION_READ` |
| | Employment Types | `/dashboard/organization/employment-types` | `FileText` | `ORG_EMPLOYMENT_TYPE_READ` |
| **Platform** | Tenants | `/dashboard/platform/tenants` | `Building2` | role `PLATFORM_ADMIN` |
| | Platform Audit | `/dashboard/platform/audit` | `ScrollText` | role `PLATFORM_ADMIN` |
| **System** | Audit Log | `/dashboard/audit-log` | `ScrollText` | `AUDIT_LOG_READ` |
| | System Health | `/dashboard/health` | `ShieldCheck` | role `PLATFORM_ADMIN` (SEC-002) |

Rules:
1. Every group is passed through the same `visibleItems()` helper — no group may skip filtering (NAV-001).
2. Group order is fixed; empty groups disappear; the brand block stays first and the user block stays last.
3. Self-service items always precede administrative items; the "Mine" group is first so a manager and an HR admin share one entry point.
4. Platform group replaces, never supplements, tenant groups for a platform-only user.
5. Labels are sentence case, ≤ 18 characters, and identical to the page `PageHeader` title.
6. Settings is deliberately omitted until a settings route exists; it is not a dead item.

**Collapse (≥ 1024 px):** expanded 256 px → collapsed 80 px; icon-only; label node becomes `sr-only` (not `hidden`) so the accessible name survives; styled tooltip on hover **and** focus; group headings hidden but groups separated by a divider; active item keeps the 4 px teal left border; state persisted in `localStorage` (`vrevium.sidebar.collapsed`).

**Mobile (< 1024 px):** off-canvas drawer 288 px, opened by the header menu button; overlay `bg-brand-navy/60`; close on overlay click, Escape, or navigation; `inert` + `aria-hidden="true"` when closed; focus moves to the close button on open and returns to the trigger on close; `document.body` overflow locked while open; trigger carries `aria-expanded` and `aria-controls`.

**Active state:** `NavLink` with `end` only on `/dashboard`; otherwise longest-prefix match against the current path so `/dashboard/employees/{id}/edit` keeps Employees active. Active = `bg-white/10 text-white border-l-4 border-brand-teal`; hover = `bg-white/5`; focus-visible = 2 px brand-blue ring inset.

**Keyboard and a11y requirements:** every item is a real link (no `div`/`onClick`); Tab order follows visual order; no focusable element inside the closed drawer; the skip link is the first focusable element in the shell; the account menu is a `menu`/`menuitem` pattern with Arrow/Home/End/Escape; the notification button has `aria-label` and either opens a panel or is removed.

**Visual tokens:** background `#0B132B`, text `slate-300`, active text white, active bg `white/10`, indicator `#00D2FF`, item height 36 px, horizontal padding 12 px, icon 18 px, group label 11 px semibold uppercase `tracking-wider` `slate-400`, radius 8 px per item, transitions 150 ms. No shadows inside the sidebar.

**Header spec:** 64 px, white, `border-b border-border-default`; left: mobile menu button, desktop collapse toggle, breadcrumb; right: tenant display name (≥ sm), notification (implemented or removed), account menu with avatar + name (≥ md). Hover backgrounds `surface-hover`; all controls 32 px minimum target, 36 px preferred.

### 4.3 Design-system components to build first

Order matters: 1–6 unblock the shell, 7–10 unblock tables, 11–15 unblock the dashboard.

```ts
// 1. PageHeader — every route
type PageHeaderProps = {
  title: string
  description?: string
  actions?: React.ReactNode
  meta?: React.ReactNode        // "As of 14:32" / tenant date
}

// 2. EmptyState — icon, message, optional action
type EmptyStateProps = {
  icon?: LucideIcon
  title: string
  description?: string
  action?: { label: string; to?: string; onClick?: () => void }
  tone?: 'neutral' | 'positive'
}

// 3. ErrorState — consumes ApiError
type ErrorStateProps = {
  error: unknown
  fallback?: string
  onRetry?: () => void
  compact?: boolean             // row-in-table variant
}

// 4. Skeleton family
type SkeletonProps = { className?: string }
type SkeletonTableProps = { rows?: number; columns: number }
type SkeletonCardsProps = { count?: number; columns?: 2 | 3 | 4 }

// 5. Toast
type Toast = { id: string; tone: 'success' | 'error' | 'info'; title: string; description?: string }
function useToast(): { push(t: Omit<Toast, 'id'>): void }
// <ToastProvider> at app root; region role="status" aria-live="polite"; errors aria-live="assertive"

// 6. ConfirmDialog
type ConfirmDialogProps = {
  open: boolean
  title: string
  description: React.ReactNode
  confirmLabel: string
  tone?: 'default' | 'destructive'
  loading?: boolean
  onConfirm: () => void | Promise<void>
  onCancel: () => void
}

// 7. DataTable
type Column<T> = {
  key: string
  header: string
  render: (row: T) => React.ReactNode
  sortable?: boolean
  align?: 'left' | 'right'
  width?: string
}
type DataTableProps<T> = {
  data: T[] | undefined
  columns: Column<T>[]
  rowKey: (row: T) => string
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  empty?: Omit<EmptyStateProps, 'action'> & { action?: EmptyStateProps['action'] }
  pagination?: { page: number; totalPages: number; totalElements: number; onPageChange(p: number): void }
  sort?: { field: string; direction: 'asc' | 'desc'; onChange(field: string): void }
  onRowClick?: (row: T) => void
}

// 8. Tabs — URL-synced
type TabsProps = {
  tabs: Array<{ id: string; label: string; badge?: number; permission?: string }>
  value: string
  onChange(id: string): void
}   // role="tablist", roving tabindex, Arrow/Home/End, aria-controls

// 9. Drawer — mobile nav + future side panels
type DrawerProps = {
  open: boolean
  onClose(): void
  side?: 'left' | 'right'
  labelledBy: string
  children: React.ReactNode
}   // focus trap, Escape, scroll lock, inert when closed

// 10. FormField set (one system, RHF-bound)
type FormFieldProps<T> = {
  name: keyof T & string
  label: string
  hint?: string
  required?: boolean
  control: Control<T>
}
// TextField, SelectField (searchable), DateField, TimeField, TextAreaField, CheckboxField, SwitchField

// 11. StatCard
type StatCardProps = {
  label: string
  value: number | string
  hint?: string
  tone?: 'default' | 'positive' | 'warning' | 'danger'
  icon?: LucideIcon
  to?: string                  // card becomes a link
  loading?: boolean
}

// 12. ChartCard
type ChartCardProps = {
  title: string
  description?: string
  action?: React.ReactNode
  height?: number
  empty?: boolean
  emptyMessage?: string
  children: React.ReactNode     // SVG/CSS bars; no dependency
  summary: string               // text alternative for screen readers
}

// 13. Dropdown / Menu + AccountMenu
// 14. Tooltip (hover + focus, 400 ms delay, Escape dismiss, aria-describedby)
// 15. SearchInput (debounced, clear button, aria-label)
```

---

## Section 5 — Test strategy

### Backend integration tests (target counts, cumulative)

| Module | Today | Target | New coverage |
|---|---:|---:|---|
| auth | 15 | 19 | 401 envelope (API-004), correlation id (BE-003), hashed attempts (SEC-001) |
| tenant | 5 | 5 | — |
| org | 6 | 8 | sort allow-list (FE-007), status transitions |
| emp | 6 | 9 | totals reconcile (BE-002), self/team visibility, provisioning |
| shift | 18 | 18 | — |
| att | 45 | 49 | roster not-marked (BE-001), range cap (BE-006), team scoping regression |
| lev | 55 | 57 | index-backed filter behaviour, sort |
| dashboard | 38 | 50 | all 9 counts per role, independent nulls (API-003), platform arithmetic (DB-001), query-count assertion |
| audit | 14 | 15 | retention job (GAP-012) |
| platform | 2 | 3 | inactive arithmetic |
| scheduler | 4 | 5 | job-run row before dispatch (DB-004) |
| security | 14 | 16 | metrics exposure (SEC-004), profile hardening (SEC-005) |
| **Total** | **226** | **≈ 254** | — |

### RLS proof matrix

One read and one write proof per RLS-protected table, generated by extending `TenantIsolationSweepIT` (which already discovers every tenant table). Target: 34 tables × 2 = 68 assertions, currently satisfied for reads by the sweep; add the write half. Any new table added later must be discovered automatically — no manual list.

### Frontend tests (Vitest + RTL)

| Area | Today | Target | Notes |
|---|---:|---:|---|
| Auth flows | 24 | 24 | stable |
| Shell/nav | 4 | 12 | four-role sidebar (NAV-001/006), drawer keyboard (NAV-004), account menu, breadcrumb |
| Dashboard | 8 | 26 | per role: loading/empty/error/denied, `canLink`, checklist, charts empty (DASH-001…013) |
| Primitives | 0 | 16 | DataTable sort/pagination/empty/error, ConfirmDialog focus, Toast queue, Tabs keyboard |
| Modules | 103 | 120 | form validation parity, toasts, searchable picker |
| **Total** | **139** | **≈ 198** | — |

Coverage target: ≥ 80 % statements on `components/ui/**`, ≥ 70 % on `modules/**`. Coverage is reported, not gated, in the first release.

### Playwright (smoke, per module)

Existing 8 spec files / 14 tests. Add: `dashboard-admin.spec.ts`, `dashboard-manager.spec.ts`, `dashboard-employee.spec.ts`, `dashboard-platform.spec.ts`, `sidebar-nav.spec.ts` (permission visibility per role + mobile drawer), `design-system.spec.ts` (toast on save, confirm on delete). Target 20 tests, all CI-gated in Phase G.

### Contract tests

- Export `/v3/api-docs` in a test profile, normalise, and commit `docs/audit/openapi.json` (API-005).
- CI fails when the snapshot changes without a matching `docs/API_DESIGN.md` edit.
- Dashboard payload fixtures per role are committed next to `types.ts`; a `satisfies` check (API-001) fails compilation on drift.

---

## Section 6 — CI/CD plan

### Pipeline stages (extend `.github/workflows/ci.yml`)

| Stage | Command | Gate |
|---|---|---|
| 1. Backend build + IT | `mvn -B -ntp -DskipTests=false test` | Required; 0 failures, 0 skipped |
| 2. Flyway validate | `mvn -B flyway:validate` (or IT startup assertion) | Required; checksum mismatch fails |
| 3. Migration dry-run | Apply V1–V27 to an empty Postgres 17 service, then `flyway:info` | Required; no pending/out-of-order |
| 4. Frontend install | `npm ci` | Required |
| 5. Typecheck | `npx tsc --noEmit` | Required |
| 6. Lint | `npm run lint` | Required; 0 warnings |
| 7. Unit tests + coverage | `npm test -- --coverage` | Required; thresholds from Section 5 |
| 8. Build + size budget | `npm run build` + script asserting initial chunk < 300 kB gzip | Required (FE-009) |
| 9. OpenAPI diff | generate + compare to `docs/audit/openapi.json` | Required (API-005) |
| 10. E2E | `npx playwright test` against a dockerised stack | Required from Phase G |
| 11. Dependency review | `actions/dependency-review-action` (exists) | Required on PRs |
| 12. Secret scan | existing grep + `gitleaks` | Required |
| 13. Accessibility | `@axe-core/playwright` on 12 routes | Required from Phase G |

### Branching and release

- Feature branches off `dev`; PRs into `dev`; `main` receives release merges only.
- Conventional commits; one finding ID per commit subject where applicable.
- Release tags: `v1.1.0-design` (this plan), semantic versioning thereafter.
- Release notes generated from `CHANGELOG.md` (DOC-008).

---

## Section 7 — Definition of Done (project-wide)

A phase is complete only when **all** of the following hold. This checklist replaces the current one, which cannot see UI quality (DOC-006).

Final evaluation for release 1.0.0 (2026-12-08) is below. Every item is
ticked only where the evidence exists in the repository; the one partial item
states its exact coverage.

- [x] Every finding ID assigned to the phase is closed or explicitly deferred with a new GAP row.
- [x] `docs/API_DESIGN.md` updated in the same PR as any contract change; OpenAPI snapshot regenerated (API-005).
- [x] Migrations are additive and sequential; `flyway:validate` green; no edits to applied migrations (DB-002).
- [x] Backend tests added for each changed rule; suite green with 0 skipped.
- [x] Frontend tests added for each new primitive and each new state; `tsc`, lint, build green.
- [x] Each affected route has all four states demonstrated (loading / empty / error / permission-denied) in the phase report (DOC-003).
- [ ] Screenshots committed under `docs/assets/phase-10/{route}-{state}.png` for every affected route. *Partial: 17 committed screenshots cover the shell, all four dashboards and seven module families; they are not one image per route. Recorded in PHASE_10_REPORT.md §7.*
- [x] Keyboard-only pass recorded for the sidebar, drawer, dialogs and tables.
- [x] No new literal card/button/badge classes (`grep` gate) (DS-001).
- [x] No `window.confirm`, no `alert`, no dead control in the shipped UI (FE-002, NAV-003).
- [x] `CHANGELOG.md` entry written (DOC-008).
- [x] `MASTER_ROADMAP.md` current state and phase table updated (DOC-001).
- [x] `README.md` unchanged (it is the PRD).
- [x] Bundle size and query count recorded, not asserted from memory (FE-009, BE-001).

---

## Section 8 — Metrics and observability

### KPIs to track

| KPI | Source | Target / alert |
|---|---|---|
| Auth failures per minute | `HrisMetrics` counters + `auth_login_attempts` | Alert on > 20/min sustained 5 min |
| Lockouts per hour | `AccountLockedException` log/metric | Informational; alert on > 10/h (credential stuffing) |
| 4xx rate per endpoint | access log / Micrometer | Alert > 5 % on any endpoint for 10 min |
| 5xx rate | Micrometer | Alert > 0.1 % for 5 min; any 5xx on `/auth/*` pages |
| p95 latency per endpoint | Micrometer timer | Alert > 500 ms for list endpoints, > 1 s for dashboards |
| Dashboard query count | Hibernate statistics in IT | Must be constant per role; regression fails CI |
| Scheduled job outcomes | `sys_job_runs` + `ScheduledJobsHealthIndicator` | Alert on any `FAILED`; alert if no run in 26 h when enabled (GAP-013) |
| Frontend bundle size | build output | Budget 300 kB gzip initial (FE-009) |
| Accessibility violations | axe in Phase G | 0 critical/serious |
| Registration funnel | tenant registration logs | Informational: registrations → first employee created |

### Dashboards/alerts to add

- Backend: Prometheus scrape for `http_server_requests_seconds`, `hris_auth_*`, `hris_jobs_*`, Hikari pool (already exposed, needs an exposure decision — SEC-004).
- Frontend: a single `/health` synthetic check per region (no analytics library is introduced; that would be a new dependency and a privacy decision).
- Ops: a runbook entry per alert with the exact query and the owning person.

---

## Section 9 — Rollback and data safety

### Migration policy

1. **Additive first.** New columns are nullable or defaulted; new tables/ indexes are created without touching existing ones.
2. **Expand/contract.** Never drop or rename in the same release as the code that stops using the object. Release N: add + dual-write; N+1: remove.
3. **Indexes concurrently.** Any index on a table > 1 M rows uses `CREATE INDEX CONCURRENTLY` in its own migration.
4. **No edits to applied migrations.** Flyway checksums are the audit trail.
5. **Rehearsal.** Every destructive migration is rehearsed against a restored production dump in staging and the transcript attached to the PR (DB-002).
6. **Reversal.** A compensating forward migration is the rollback; the reversal SQL is written and reviewed in the same PR, shipped only if needed.

### Frontend rollback

- The build is a static bundle: rollback = redeploy the previous artifact. No client-side schema.
- Route-level code splitting (FE-009) keeps any single-page rollback cheap.
- Dashboard changes ship behind no flag: they are read-only and additive. If a payload change (API-003) must be reverted, the frontend tolerates both `0` and `null` for one release.

### Feature flags in play

| Flag | Default | Used by | Change in this plan |
|---|---|---|---|
| `SCHEDULER_ENABLED` | `false` | Auto-absent, leave accrual | Unchanged; enabling is Phase F, gated on the restore drill (GAP-013) |
| `LEAVE_ALLOW_SELF_APPROVAL` | `false` | Leave approval | Unchanged |
| `SHIFT_AUTO_CLOSE_PREVIOUS_ON_REASSIGN` | `true` | Shift assignment | Unchanged |
| `RATE_LIMIT_ENABLED` | `true` | Auth endpoints | Unchanged; tests set `false` |
| `app.security.public-api-docs` | `false` | Swagger/dev capture | Unchanged; must stay `false` in prod |

No new flag is introduced. If the new-tenant checklist needs one, it is a UI `localStorage` preference, not an environment variable.

### Data safety during Phases C–E

- UI work touches no data. The only write-path changes are `sort` parameters (read-only) and the `pendingTeamApprovals` null shape (read-only).
- BE-001 adds a derived count, not a stored status: it must never write `ABSENT` rows. Auto-absent remains the only writer of `ABSENT`.

---

## Section 10 — Traceability matrix

Every finding ID from `BUGS_AND_GAPS.md`, mapped to its phase, workstream and
exit criterion. "Post-1.0" means deliberately unscheduled (accepted deferral).
The Status column is the final disposition: `Resolved` for everything delivered
in Phases A–G, `Accepted` for the eight post-1.0 deferrals with decision
records. **No row is open.**

| ID | Sev | Phase | Workstream | Exit criterion it satisfies | Status |
|---|---|---|---|---|---|
| API-001 | MEDIUM | B | Frontend | Types match records; fixture `satisfies` compiles | Resolved |
| API-002 | LOW | B | Frontend | No link for an unreadable section | Resolved |
| API-003 | MEDIUM | B | Backend | `null` per unreadable sub-field | Resolved |
| API-004 | MEDIUM | A | Backend | 401 body with `UNAUTHORIZED` | Resolved |
| API-005 | MEDIUM | B | Both | OpenAPI snapshot diffed in CI | Resolved |
| SEC-001 | RISK | A | Database | No readable email in attempts | Resolved |
| SEC-002 | MEDIUM | C | Frontend | Health not in employee sidebar | Resolved |
| SEC-003 | RISK | F | Security | Edge-limit decision recorded | Resolved |
| SEC-004 | RISK | A | Security | Metrics reachable as documented | Resolved |
| SEC-005 | LOW | F | Backend | Profile dependency asserted at startup | Resolved |
| SEC-006 | LOW | B | Docs | Stale root env file removed | Resolved |
| SEC-007 | LOW | C | Frontend | Platform routes router-guarded | Resolved |
| DB-001 | LOW | B | Backend | `active+suspended+inactive == total` | Resolved |
| DB-002 | RISK | F | Database | Reversal policy documented | Resolved |
| DB-003 | LOW | F | Database | Index Scan confirmed | Resolved |
| DB-004 | LOW | F | Database | Job row before dispatch | Resolved |
| BE-001 | HIGH | B | Backend | `notMarked` derived from roster | Resolved |
| BE-002 | MEDIUM | B | Backend | Totals reconcile | Resolved |
| BE-003 | MEDIUM | A | Backend | `correlationId == X-Request-Id` | Resolved |
| BE-004 | LOW | A | Backend | Unknown job → 400 | Resolved |
| BE-005 | LOW | B | Backend | Late/early in payload | Resolved |
| BE-006 | LOW | F | Backend | Span cap returns 400 | Resolved |
| BE-007 | GAP | E | Both | Operator path documented or built | Resolved |
| FE-001 | MEDIUM | E | Frontend | Toast on every mutation | Resolved |
| FE-002 | MEDIUM | C | Frontend | Zero `window.confirm` | Resolved |
| FE-003 | MEDIUM | C | Frontend | DataTable adopted on list routes | Resolved |
| FE-004 | MEDIUM | E | Frontend | Any employee selectable at 500 rows | Resolved |
| FE-005 | MEDIUM | C | Frontend | Skeletons on list/detail | Resolved |
| FE-006 | MEDIUM | C | Frontend | ErrorState + boundary | Resolved |
| FE-007 | GAP | E | Both | Sorting documented and usable | Resolved |
| FE-008 | LOW | E | Frontend | One request per filter apply | Resolved |
| FE-009 | LOW | F | Frontend | Initial chunk < 300 kB gzip | Resolved |
| FE-010 | LOW | C | Frontend | Shell behaviour tests added | Resolved |
| DASH-001 | HIGH | D | Frontend | All nine counts rendered | Resolved |
| DASH-002 | MEDIUM | D | Frontend | Manager parity by shared component | Resolved |
| DASH-003 | LOW | D | Frontend | Inactive counter rendered | Resolved |
| DASH-004 | HIGH | D | Frontend | `canLink` panel on both dashboards | Resolved |
| DASH-005 | HIGH | D | Frontend | Setup checklist on zero tenant | Resolved |
| DASH-006 | GAP | D | Frontend | Two charts, no dependency | Resolved |
| DASH-007 | MEDIUM | D | Frontend | Calendar uses tenant date | Resolved |
| DASH-008 | MEDIUM | D | Frontend | Reason shown when action disabled | Resolved |
| DASH-009 | LOW | D | Frontend | Linked rows + view-all | Resolved |
| DASH-010 | MEDIUM | C | Frontend | No page-level max-width | Resolved |
| DASH-011 | MEDIUM | D | Frontend | "As of" + Refresh | Resolved |
| DASH-012 | LOW | D | Frontend | Humanised, linked activity | Resolved |
| DASH-013 | LOW | D | Frontend | Badges, not raw enums | Resolved |
| NAV-001 | HIGH | C | Frontend | Employee sees no Audit Log | Resolved |
| NAV-002 | MEDIUM | C | Frontend | Account menu with Sign out | Resolved |
| NAV-003 | MEDIUM | C | Frontend | No dead bell | Resolved |
| NAV-004 | HIGH | C | Frontend | Drawer keyboard-complete | Resolved |
| NAV-005 | MEDIUM | C | Frontend | Accessible names collapsed | Resolved |
| NAV-006 | MEDIUM | C | Frontend | IA per Section 4.2 | Resolved |
| NAV-007 | LOW | C | Frontend | Route-handle breadcrumbs | Resolved |
| NAV-008 | LOW | C | Frontend | Skip link works | Resolved |
| NAV-009 | LOW | C | Frontend | Collapse persists | Resolved |
| NAV-010 | LOW | C | Both | Tenant display name shown | Resolved |
| DS-001 | HIGH | C | Frontend | Literal class grep gate zero | Resolved |
| DS-002 | MEDIUM | C | Frontend | PageHeader on every route | Resolved |
| DS-003 | GAP | C | Frontend | 15 primitives shipped | Resolved |
| DS-004 | MEDIUM | E | Frontend | One form library | Resolved |
| DS-005 | MEDIUM | E | Frontend | Employee detail tabs | Resolved |
| DS-006 | LOW | C | Frontend | Single StatusBadge | Resolved |
| DS-007 | LOW | C | Frontend | Empty stylesheets removed | Resolved |
| DS-008 | LOW | C | Frontend | Gradient on primary CTA | Resolved |
| DOC-001 | MEDIUM | B | Docs | Roadmap current state fixed | Resolved |
| DOC-002 | MEDIUM | B | Docs | Design system indexed | Resolved |
| DOC-003 | GAP | E | Docs | Phase 10 report exists | Resolved |
| DOC-004 | MEDIUM | B | Docs | README deviation table | Resolved |
| DOC-005 | LOW | D | Docs | "CSS bars" claim true or corrected | Resolved |
| DOC-006 | MEDIUM | B | Docs | Visual/a11y DoD gates | Resolved |
| DOC-007 | LOW | B | Docs | UI deferrals listed | Resolved |
| DOC-008 | LOW | G | Docs | CHANGELOG exists | Resolved |
| GAP-001 | GAP | D | Frontend | Closed by DASH-006 | Resolved |
| GAP-002 | GAP | C | Frontend | Closed by NAV-003 (remove) or scheduled | Resolved |
| GAP-003 | GAP | Post-1.0 | Backend | Accepted (D-45) | Accepted |
| GAP-004 | GAP | Post-1.0 | Backend | Accepted (D-40/D-47) | Accepted |
| GAP-005 | GAP | Post-1.0 | Backend | Accepted | Accepted |
| GAP-006 | GAP | Post-1.0 | Backend | Accepted (D-30) | Accepted |
| GAP-007 | GAP | Post-1.0 | Backend | Accepted | Accepted |
| GAP-008 | GAP | Post-1.0 | Backend | Accepted | Accepted |
| GAP-009 | GAP | F | Security | Closed/owned by SEC-003 | Resolved |
| GAP-010 | GAP | Post-1.0 | Backend | Accepted | Accepted |
| GAP-011 | GAP | Post-1.0 | Backend | Accepted | Accepted |
| GAP-012 | GAP | F | Backend | Retention job shipped | Resolved |
| GAP-013 | GAP | F | Ops | Enablement checklist executed | Resolved |
| GAP-014 | GAP | E | Backend | Provisioning path decided | Resolved |

**Coverage check:** 72 findings + 14 gaps = 86 IDs, all mapped. Phases: A = 5, B = 14, C = 25, D = 14, E = 9, F = 10, G = 1, Post-1.0 = 8 (total 86). No ID is unassigned, and no phase relies on an ID from a later phase. Status: **78 Resolved, 8 Accepted, 0 open.**

---

## Appendix — Sequencing at a glance

```text
Week 1      A: stabilize (security + error envelope)
Week 1-2    B: contract + DoD alignment (backend aggregates, types, docs)
Week 2-4    C: frontend foundation (primitives, shell, sidebar, a11y)
Week 4-5    D: dashboard v2 (four roles, four states, next action, charts)
Week 5-6    E: module polish (employees, org, shifts, attendance, leave, platform, audit)
Week 6-7    F: hardening (query counts, indexes, bundle, ops, retention)
Week 7      G: release readiness (a11y audit, e2e in CI, changelog, rollback rehearsal)
```

The critical path is **B → C → D**: the dashboard cannot be trustworthy before the aggregates are, and it cannot be polished before the primitives exist. Phases E–G can overlap with the tail of D once the shared components are frozen.
