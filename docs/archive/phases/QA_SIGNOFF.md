# QA Sign-off — Vrevium HRIS 1.0.0 Release Candidate

| Field | Value |
|---|---|
| Date (UTC) | 2026-12-08 |
| Branch | `feat/frontend-design-overhaul` |
| Baseline audited | HEAD `400dc14` (Phase 10-G) |
| Auditor role | Principal Engineer / QA Lead |
| Scope | `docs/audit/BUGS_AND_GAPS.md`, `docs/audit/IMPLEMENTATION_PLAN.md`, `docs/PHASE_10_A_REPORT.md` … `docs/PHASE_10_REPORT.md`, `MASTER_ROADMAP.md`, `CHANGELOG.md`, `RELEASE_CHECKLIST.md`, `docs/OPERATIONS.md`, and the codebase |
| Method | Static cross-reference of every phase report against the code, full gate re-run on the audited tree, dependency audit, then a final polish pass |

---

## 1. Executive Summary

**All 78 in-scope findings (Phases A–G) are verified resolved in the codebase.**
The 8 post-1.0 GAPs remain accepted deferrals with decision records. No
BLOCKER, CRITICAL or HIGH finding is open, and the full verification gate is
green on this tree.

Confirmation is based on three independent checks, not on the reports'
self-assessment:

1. **Artifact existence and behaviour.** Each phase's headline claim was
   located in the code and exercised by a test, grep or transcript that I
   re-ran. Section 1.1 lists the check performed per phase.
2. **Process-level gates.** The complete backend suite, TypeScript, lint, unit
   tests, production build and the OpenAPI contract gate were run from scratch
   on this tree (Section 2).
3. **Hygiene scans.** No `TODO`/`FIXME`/`XXX`, no `console.log` /
   `System.out.println`, no hardcoded credentials, no design-system literal
   regression, no `window.confirm` call, no unstaged artifacts.

### 1.1 Phase-by-phase verification

| Phase | Claim checked | Result |
|---|---|---|
| **A** | `JsonAuthenticationEntryPoint` emits `{code,message,correlationId}` for 401; `GlobalExceptionHandler` / filters use `CorrelationIdFilter.currentRequestId()` so body id == `X-Request-Id`; unknown job → `400 VALIDATION_ERROR`; login attempts store an HMAC hash; metrics listener is prod-only loopback; root `.env.example` is a pointer file | **Verified.** Entry point used in `SecurityConfig`; 10 handler branches read the MDC id; `V28` renamed `email` → `email_hash`; `/` `.env.example` is the pointer; `GlobalErrorIT`/`AuthSecurityIT` pass in the suite |
| **B** | Roster-derived `notMarked`; reconciled `EmployeeTotals` (`terminatedEmployees = total − active − inactive − onNotice`); independently-null `PendingTeamApprovals` sub-fields; `TenantTotals.inactiveTenants = total − active − suspended`; frontend `types.ts` mirrors every field | **Verified.** `AdminDashboardService` lines 119-182, `ManagerDashboardService` 107-143, `PlatformDashboardService`, `EmployeeTotals`/`TenantTotals` records match the frontend contract fixtures compiled by `tsc` |
| **C** | 15 primitive rows exist under `components/ui`; sidebar groups all pass `canAccess`, empty groups drop; drawer traps focus, closes on Escape, locks scroll, is `hidden` + `aria-hidden` when closed; `RequireRole` guards platform/health routes; all 12 `window.confirm` sites replaced | **Verified.** `canAccess` applied to all six groups including System/Platform; `Drawer.tsx` implements the trap/scroll-lock/restore; `RequireRole PLATFORM_ADMIN` wraps health and both platform routes; `grep window.confirm` returns only the two replacement-hook comments |
| **D** | All four role dashboards render the full payload: eight/eight attendance counts with reconciliation, four platform counters, setup checklist, seven-day trend, leave-by-type, linking panel on `404 {canLink:false}`, tenant-date calendar, freshness + refresh | **Verified.** `AttendanceBreakdown`, `SetupChecklist`, `AttendanceTrendChart`, `LeaveByTypeChart`, `EmployeeLinkRequired`, `PlatformDashboard` counters all present; no `max-w-*` remains on dashboards (DASH-010) |
| **E** | `grep -c "bg-white rounded-xl"` = 0; `DataTable` on module lists; `Tabs` on the two detail pages; toasts on mutations; searchable `EmployeePicker`; server-side sorting; single attendance fetch; Operations page gated by `SCHEDULER_JOB_RUN` | **Verified.** Grep count 0; `DataTable` imported by 21 module files (the one remaining `<table>` is the manager dashboard's intentional seven-day calendar grid); `Tabs` in `EmployeeDetailPage` and `ShiftDetailPage`; 15 module files use `useToast`; no `refetch()` in the attendance filter submit path |
| **F** | `OpenApiContractIT` compares against `docs/audit/openapi.json`; `V29` creates the leave-type index; `React.lazy` per route; 366-day span cap returns `ATTENDANCE_RANGE_TOO_LARGE`; startup asserts the `prod` profile; single-instance rate limit documented | **Verified.** `OpenApiContractIT` passes in the suite; `V29__add_leave_type_start_index_to_leave_requests.sql` present; 34 lazy page entries behind one `Suspense`; error code documented in `API_DESIGN.md:1226`; `StartupConfigValidatorTest` passes; `SECURITY.md` carries the per-instance warning |
| **G** | `V30` permits `DELETE` only when `app.audit_purge='on'` inside the job's transaction; `AuditRetentionJob` is the sole setter; `AUDIT_RETENTION` registered in the job-name constraint; CHANGELOG/RELEASE_CHECKLIST accurate | **Verified.** Trigger logic read in full (`V30` lines 76-95): `UPDATE` always raises, unflagged `DELETE` raises, `current_setting(..., true)` is transaction-local; `AuditRetentionIT` passes. Two release-note inaccuracies were corrected — see Section 3 |

The total 78 is the Phase Status sum: A 6 + B 14 + C 24 + D 14 + E 9 + F 8 +
G 3. The Resolution Log in `BUGS_AND_GAPS.md` carries 82 resolved rows because
five IDs (DS-001, DS-002, FE-001, FE-005, FE-006) are split across C and E and
are listed twice, as the plan documents.

---

## 2. Verification Log (verbatim)

All commands were run from this tree after the polish in Section 3. Nothing was
run against a stale build.

### 2.1 Backend

```text
$ cd backend && mvn -DskipTests=false test
...
[INFO] Tests run: 255, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  10:03 min
EXIT=0
```

Includes `OpenApiContractIT` (contract compare), `DashboardQueryCountAtScaleIT`
(10,000 employees), `AuditRetentionIT`, `SchedulerTenantIsolationIT`,
`StartupConfigValidatorTest` and the full attendance/leave/dashboard IT matrix.

### 2.2 Frontend — type check

```text
$ cd frontend && npx tsc --noEmit
TSC_EXIT=0
```

### 2.3 Frontend — lint

```text
$ cd frontend && npm run lint
> frontend@0.0.0 lint
> oxlint

Found 0 warnings and 0 errors.
Finished in 64ms on 180 files with 116 rules using 14 threads.
LINT_EXIT=0
```

### 2.4 Frontend — unit tests

```text
$ cd frontend && npm test -- --run
...
 Test Files  50 passed (50)
      Tests  210 passed (210)
   Duration  40.30s
TEST_EXIT=0
```

### 2.5 Frontend — production build

```text
$ cd frontend && npm run build
dist/assets/index-CXxvcXHj.js                     613.80 kB │ gzip: 188.69 kB
✓ built in 2.31s
BUILD_EXIT=0
```

Initial chunk is 188.69 kB gzip against the < 300 kB gzip budget; the raw
figure is above 300 kB for the shell runtime (React, Router, Query, Axios) and
is the documented FE-009 trade-off. 55 JS chunks, one per lazy route family.

### 2.6 OpenAPI contract gate

```text
$ bash scripts/check-openapi-contract.sh
...
OpenAPI snapshot matches the committed contract.
CONTRACT_EXIT=0
```

`docs/audit/openapi.json` is unchanged by the regeneration (OpenAPI 3.1.0,
93 paths, 121 schemas).

### 2.7 Dependency audits

```text
$ cd frontend && npm audit --production
npm warn config production Use `--omit=dev` instead.
found 0 vulnerabilities
AUDIT_EXIT=0
```

```text
$ cd backend && mvn dependency:tree -Dincludes=org.postgresql:postgresql,\
    org.springframework.security:spring-security-web,\
    com.fasterxml.jackson.core:jackson-databind,ch.qos.logback
[INFO] +- org.springframework.boot:spring-boot-starter-web:jar:3.4.2:compile
[INFO] |  \- org.springframework.boot:spring-boot-starter:jar:3.4.2:compile
[INFO] |     \- org.springframework.boot:spring-boot-starter-logging:jar:3.4.2:compile
[INFO] |        \- ch.qos.logback:logback-classic:jar:1.5.16:compile
[INFO] |           \- ch.qos.logback:logback-core:jar:1.5.16:compile
[INFO] +- org.springframework.boot:spring-boot-starter-security:jar:3.4.2:compile
[INFO] |  \- org.springframework.security:spring-security-web:jar:6.4.2:compile
[INFO] +- net.logstash.logback:logstash-logback-encoder:jar:8.0:compile
[INFO] |  \- com.fasterxml.jackson.core:jackson-databind:jar:2.18.2:compile
[INFO] \- org.postgresql:postgresql:jar:42.7.5:runtime
TREE_EXIT=0
```

No dependency was added in Phase 10: `git diff 096ec07 -- backend/pom.xml
frontend/package.json frontend/package-lock.json` is empty. The Maven tree is the
unchanged baseline. A full CVE scan (`dependency-check`) was **not** run — it
requires a network NVD sync — so this audit confirms *no new dependency or lock
change* rather than a scanner-clean bill of materials.

### 2.8 Hygiene and design-contract scans

```text
$ grep -ro "bg-white rounded-xl" frontend/src | wc -l
0

$ grep -rn "window.confirm" frontend/src
frontend/src/components/ui/ConfirmDialog.tsx:18: * Replacement for `window.confirm` (FE-002). ...
frontend/src/components/ui/useConfirm.tsx:17: * Promise-based replacement for `window.confirm` (FE-002): ...

$ grep -rn "TODO\|FIXME\|XXX\|HACK" backend/src/main/java backend/src/test/java frontend/src
(no matches)

$ grep -rn "console\.log\|System\.out\.println" backend/src/main/java frontend/src
(no matches)

$ grep -rniE "(password|secret|api[_-]?key|token)\s*[:=]\s*['\"][^'\"]{6,}['\"]" ...
(excluding tests/placeholders: no matches)

$ grep -rn "<table" frontend/src/modules
frontend/src/modules/dashboard/ManagerDashboard.tsx:206:  <table className="min-w-full text-xs">
    (intentional seven-day calendar grid; not a list table)

$ grep -c "lazyPage(" frontend/src/routes/index.tsx
35   (34 page entries + the helper definition)
```

### 2.9 Working tree

Before the polish pass, `git status --porcelain` was empty at HEAD `400dc14`.
After it, the tree contains only the three files listed in Section 3; no build
output, dumps, `.env` files or generated snapshot are staged or untracked.

---

## 3. Enhancements Applied

Scope was deliberately limited to closing residual inconsistencies; no
behaviour, endpoint, permission, migration or dependency changed.

- **`frontend/src/modules/employees/EmployeeSubresources.tsx`** — the three
  legacy sub-resource panels (addresses, contacts, documents) no longer render
  text-only "Loading …" lines or the local `ErrorAlert`. They now use the shared
  `SkeletonText` for loading and `ErrorState compact` for failures, which adds
  the server `code` and `correlationId` plus a Retry action. This closes the
  last of the acknowledged FE-005/FE-006 residual panels.
- **`frontend/src/modules/shifts/EmployeeShiftPanel.tsx`** — the current-shift
  panel follows the same pattern (`SkeletonText` on load, `ErrorState compact`
  with Retry and correlation id on failure), replacing a hand-rolled red block
  and a literal primary button.
- **`CHANGELOG.md`** — the design-system entry said "15 shared primitives" and
  then listed 18 components. It now reads "a shared component library" so the
  release note is internally consistent; the count in `DESIGN_SYSTEM.md`
  Appendix A (15 rows, several exporting more than one component) is unchanged
  and correct.
- **`.env.example` / contract snapshot / build artifacts** — confirmed
  unmodified by the audit run; the temporary backend test log used during the
  sweep was removed.

No source file was reformatted, no comment-only file was added, and no test or
assertion was weakened.

### Residual, explicitly documented items (not finding rows)

These are consistent with the phase reports, not regressions, and are recorded
so the sign-off is exact:

1. **Detail-page error blocks.** Sixteen detail/form pages still render their
   own inline "Unable to load …" copy rather than `ErrorState`. The
   `FE-006 (E adoption)` resolution row explicitly scopes adoption to migrated
   *list* routes and records the detail/sub-resource panels as residual; two of
   those panels were upgraded in this pass (above). This is cosmetic
   centralisation, not a functional gap.
2. **Primary-button literals.** 42 elements (mostly `<button>`, a few `<Link>`)
   still carry the canonical
   `text-white bg-brand-blue rounded-lg hover:bg-brand-blue/90` classes instead
   of importing `Button`. The class string is identical at every site, so there
   is no visual drift (the DS-001 failure mode); migrating them is a mechanical
   follow-up that should be done with visual review rather than at sign-off.
3. **Tooling limitations carried from the phase reports.** No automated axe run
   and no CI-gated Playwright job; the rollback rehearsal was documented but not
   executed end to end; the restore drill ran against a local disposable
   PostgreSQL 17, not staging. Each is listed in `CHANGELOG.md` "Known
   limitations" and `PHASE_10_REPORT.md` §7.
4. **Scheduler remains disabled** (`SCHEDULER_ENABLED=false`) by decision, with
   the enablement procedure and five preconditions in `docs/OPERATIONS.md`.

---

## 4. Release Sign-off

Every in-scope finding in `docs/audit/BUGS_AND_GAPS.md` is verified resolved in
the code, the 8 post-1.0 GAPs are accepted deferrals with decision records, the
documentation matches the implementation (`AUDIT_RETENTION`, the
`ATTENDANCE_RANGE_TOO_LARGE` error code, the single-instance rate-limit warning
and the restore-drill transcript all read correctly), no dependency changed, and
the full gate — backend 255 tests, TypeScript, lint, 210 unit tests, production
build, OpenAPI contract — is green on this tree.

**The branch `feat/frontend-design-overhaul` is production-ready.**

Two operational steps remain, and neither can be done by this audit:

1. **Merge the branch** into the release/main line.
2. **Push to GitHub** (and open the pull request if the team reviews via PR).
   Nothing from this work has been pushed; the commits and this sign-off are
   local.

Before enabling the scheduler in production, repeat the backup → restore drill
in that environment and complete `RELEASE_CHECKLIST.md` §5.
