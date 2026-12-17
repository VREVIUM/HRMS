# Stabilization Status

## 1. Header

| Field | Value |
|---|---|
| Report generated (UTC) | `2026-12-17T18:52:05Z` |
| Branch | `stabilize/2026-12-17` |
| HEAD at report generation | `c875c94` |
| Working tree at report generation | Clean (`git status --porcelain --untracked-files=all` is empty) |
| Start-of-task tree | Clean at `cb39d2a` (`git status --porcelain --untracked-files=all` was empty) |
| Task commits on branch | `e73c1cc` (env), `0c2b4d6` (archive consolidation), `c875c94` (Playwright platform-email fix), plus this report commit |

The report itself is added after the header snapshot; no other file is modified
by Commit 3. Nothing was pushed.

## 2. Environment

- `backend/.env` exists and is gitignored (`git check-ignore backend/.env`
  prints `backend/.env`).
- `APP_PLATFORM_ADMIN_PASSWORD` is set in `backend/.env` to a newly generated
  strong password (12+ characters, letter, number and symbol; value not recorded
  here or in logs). `APP_PLATFORM_ADMIN_EMAIL=vrevium@gmail.com` is set so the
  required platform-admin login works.
- `DEMO_ADMIN_PASSWORD` is set in `backend/.env` (value not recorded here or in
  logs) and `DEMO_SEED_ENABLED=true` is set for local demo seeding.
- `scripts/vrm-hris-start.ps1` and `scripts/vrm-hris-start.sh` load
  `backend/.env` into the launcher process environment, which the backend JVM
  inherits; they do not place the password values on the Java command line.
  Both scripts warn when `APP_PLATFORM_ADMIN_PASSWORD` or `DEMO_ADMIN_PASSWORD`
  is missing. `backend/.env.example` documents the new variables.
- Clean-volume startup (`stop-all` → `remove-db` → `start-all`) succeeded:
  Flyway applied 85 migrations (current schema version 83, V1–V83);
  `PlatformAdminPasswordBootstrap` logged `platform admin credential
  synchronized from environment`; `DemoTenantSeeder` logged demo tenant
  `vrevium-demo` provisioned and `Demo administrator employee verified:
  code=VRE-0001 ... email=asha.rao@vrevium.org`; the application logged
  `Started VreviumHRISApplication`.
- Backend restart without dropping the database (idempotency check): Flyway
  applied 0 migrations, `DemoTenantSeeder` reported the demo tenant already
  exists and verified baseline, baseline shift assignment inserted 0 new rows,
  and the run logged 0 seeded/created/updated lines.
- Admin login verification (`POST /api/v1/auth/login`; response fields checked
  without printing credentials):
  - `vrevium@gmail.com` with the new platform-admin password → `200 OK`,
    `roles: ["PLATFORM_ADMIN"]`.
  - `asha.rao@vrevium.org` with `DEMO_ADMIN_PASSWORD` → `200 OK`,
    `roles: ["TENANT_ADMIN"]`, `tenantId` present; `GET /api/v1/auth/me`
    returns `tenantSlug: "vrevium-demo"`.
  - `vrevium-demo@vrevium.org` → `401 INVALID_CREDENTIALS`.

### Environment and task contradictions recorded

1. **Demo admin email.** The task names `vrevium-demo@vrevium.org`, but the
   authoritative code (`DemoTenantSeeder.DEMO_ADMIN_EMAIL`) uses
   `asha.rao@vrevium.org`. The code value logs in with `200`; the task email
   returns `401`. Recorded, not silently changed.
2. **`tenantSlug` on login.** The task expects `tenantSlug: "vrevium-demo"` in
   the login response. `LoginResponse` returns `tenantId` only; `tenantSlug` is
   returned by `GET /api/v1/auth/me` (`MeResponse`). Verified both responses.
3. **`tmp/` and dumps still on disk.** Task 3.5 asks to confirm no `tmp/` or
   database dumps remain in the repo. Tracked files and `git archive HEAD`
   contain none, but the gitignored `tmp/` directory and `backups/` dumps remain
   on disk because deleting/moving them is an explicit PA-15 owner action that
   the task defers. They were not touched.
4. **Launcher forwarding shape.** The task allows forwarding via
   `-Dapp.platform-admin.password=` / `-Dapp.demo.admin-password=` **or via
   environment**; the launcher uses the environment form so credentials never
   appear in the Java command line.
5. **Stale current-doc facts corrected during consolidation.**
   `DATABASE_DESIGN.md` previously said the billing summary iterated tenants;
   V40.1 adds SELECT-only platform-read RLS policies and the code/API doc use a
   single cross-tenant read. `API_DESIGN.md` listed only three scheduler jobs
   while the code supports six. Both docs were corrected and the changes are
   recorded in the archive consolidation section below.
6. **Remaining archive reference in migration V29.** The comment in
   `V29__add_leave_type_start_index_to_leave_requests.sql` references the
   removed `docs/PHASE_10_F_REPORT.md`. It was not edited because migrations
   V1–V83 are frozen by task constraint; the fact is now documented in
   `DATABASE_DESIGN.md`. This is the only remaining reference in the repo.

## 3. Archive consolidation

### Archived files read line by line (26 files)

`MASTER_ROADMAP.md`, `PHASE_1_REPORT.md`, `PHASE_2_REPORT.md`,
`PHASE_3_REPORT.md`, `PHASE_4_REPORT.md`, `PHASE_4.5_REPORT.md`,
`PHASE_5_REPORT.md`, `PHASE_6_REPORT.md`, `PHASE_7_REPORT.md`,
`PHASE_8_REPORT.md`, `PHASE_9_REPORT.md`, `PHASE_10_REPORT.md`,
`PHASE_10_A_REPORT.md`, `PHASE_10_B_REPORT.md`, `PHASE_10_C_REPORT.md`,
`PHASE_10_D_REPORT.md`, `PHASE_10_E_REPORT.md`, `PHASE_10_F_REPORT.md`,
`PHASE_11_REPORT.md`, `PHASE_12_REPORT.md`, `PHASE_13_REPORT.md`,
`PHASE_13_RCA.md`, `PHASE_14_REPORT.md`, `PHASE_15_REPORT.md`,
`PHASE_16_REPORT.md`, `QA_SIGNOFF.md`.

### Durable facts added per current document

| Current document | Facts added (not already present) |
|---|---|
| `docs/MASTER_DEVELOPMENT.md` | “Historical phase record (consolidated)” section covering Phases 1–16, 4.5, Phase 10 A–G, Stabilization S0–S4, QA sign-off, outcomes, deferrals; archive reference line updated. |
| `docs/ARCHITECTURE.md` | Frontend/UI architecture notes; Flyway placeholder/upgrade RCA and operator notes; decisions D-63 (audit retention) and D-64 (scheduler disabled at 1.0.0); “Phase 10–16 — Consolidated Architecture Notes” (auth/refresh flow, contract gate, global masters, encryption, workflow, scheduler, notification overrides, RBAC). |
| `docs/API_DESIGN.md` | List sorting allow-list section (FE-007) with each endpoint group’s accepted `sort` fields and `400 VALIDATION_ERROR` rules; scheduler `GET /scheduler/jobs` example and supported-name list corrected from three to the six code-supported jobs (`AUTO_ABSENT_MARKER`, `LEAVE_ACCRUAL`, `AUDIT_RETENTION`, `LEAVE_CARRY_FORWARD`, `OVERTIME_CALCULATION`, `MISSING_PUNCH_DETECTION`). |
| `docs/DATABASE_DESIGN.md` | V29 index `ix_lev_leave_requests_tenant_type_start (tenant_id, leave_type_id, start_date DESC)` with its measured effect; V40.1 SELECT-only platform-read policies on `tenant_subscriptions` and `tenant_feature_usage`; corrected the Phase 11 billing statement from “iterate tenants” to the V40.1 cross-tenant read; `sys_job_runs.job_name` CHECK extended to the six jobs by V67. |
| `docs/SECURITY.md` | “Phases 13–16 Status (consolidated)” security rules (explicit `LEAVE_REQUEST_OVERRIDE`, stage checks, server-side approver resolution, self-approval guard, override audit, fail-closed master validation, notification override permissions, geography chain validation, code-set read auth, system-actor provisioning audit, read-only RBAC role APIs and V78 permission parity, no automated axe, Playwright CI); secrets/env notes for `APP_ENCRYPTION_MASTER_KEY`, `SCHEDULER_*`, demo-seed variables; SEC-005 startup profile assertion. |
| `docs/MASTER_ROADMAP.md` | Recreated (it was absent from current docs) with full phase table through Phase 16 and Stabilization, migration ranges, outcomes, decisions pointer (D-01–D-64), deferred/owner actions, and documentation index. |
| `docs/DESIGN_SYSTEM.md` | Updated the dangling Phase 10-C report reference to the consolidated historical record. |
| `RELEASE_CHECKLIST.md` | Replaced references to removed `docs/PHASE_1_REPORT.md` … `docs/PHASE_9_REPORT.md` with the consolidated historical record and README-unchanged check. |

Facts already present in the current docs were not duplicated.

### References updated before deletion

- `docs/DESIGN_SYSTEM.md` — Phase 10-C report pointer → consolidated historical
  record.
- `RELEASE_CHECKLIST.md` — removed Phase 1–9 report paths → consolidated
  historical record.
- `docs/MASTER_DEVELOPMENT.md` — archive path note rewritten without a dangling
  link.
- `docs/MASTER_ROADMAP.md` — archive path note rewritten without a dangling
  link.
- `docs/API_DESIGN.md`, `docs/DATABASE_DESIGN.md`, `docs/SECURITY.md`,
  `docs/ARCHITECTURE.md` — cross-references checked; no remaining archive links.
- Repo-wide grep found only the frozen migration comment in V29 (see
  contradictions).

### Archive deletion

- `docs/archive/phases/` (26 files) deleted.
- `docs/archive/` became empty and was deleted.
- No files outside `docs/archive/` were deleted by the consolidation.

## 4. Stabilization verification

Every claimed closure commit object was checked with `git cat-file -t` and is
an ancestor of HEAD. Findings were re-verified in source/tests, not only in the
audit prose, and the full gate below was re-run.

| Finding | Severity | Claimed closure | Verification method | Result |
|---|---|---|---|---|
| PA-01 | High | `c2d9fc4`; V82 disables committed row; bootstrap syncs env; `AuthFlowIT.committedPlatformAdminCredentialIsDisabled` | Read V82 and bootstrap; confirmed test exists; clean startup logs rotation; login with new env password 200 | Verified |
| PA-02 | High | `ce3ddc8`, `03cc871`; opt-in default, password from `DEMO_ADMIN_PASSWORD`; `DemoSeedDefaultsTest`, `DemoTenantSeederTest` | `application.yml` has `seed-enabled: ${DEMO_SEED_ENABLED:false}` and `admin-password: ${DEMO_ADMIN_PASSWORD:}`; both tests exist; clean seed ran and restart was idempotent | Verified |
| PA-03 | High | `e93afeb`; socket peer + trusted-proxy right-most untrusted hop; `RateLimitFilterTest` two named tests | Read `RateLimitFilter.clientIp`; both named tests exist; mvn gate passed | Verified |
| PA-04 | High | `cda26d2`; `AuthContext.test.tsx` refresh-then-me mocks | Test exists and verifies `/auth/refresh` then `/auth/me`; frontend suite 51 files / 214 tests pass | Verified |
| PA-05 | High | `2666289`; `ci.yml` runs on pull requests and pushes to `dev`/`main` | Read `.github/workflows/ci.yml` triggers | Verified |
| PA-06 | High | `a411b1f`; working calendar, holidays, joining dates; `AttendanceHrIT.companySummaryExpectedDaysUseWorkingDaysJoiningDatesAndHolidays` | Named test exists; code `companySummary` present; mvn gate passed | Verified |
| PA-07 | High | `42f323d`; insert-only seeding; `DemoReseedIT.reseedingPreservesExistingAttendanceCorrection` | Read `DemoTenantBaselineProvisioner` insert-only logic; named test exists; mvn gate passed | Verified |
| PA-08 | Medium | `169cdc6`; stage check on reject; `Phase13WorkflowIT.lineManagerCannotRejectAtHrStage` | `LEAVE_STAGE_NOT_ASSIGNED` in `LeaveRequestService.reject`; named test exists; mvn gate passed | Verified |
| PA-09 | Medium | `1cd0250`; V83 grants `LEAVE_REQUEST_OVERRIDE`; `Phase13WorkflowIT.customRoleWithReadAndApproveCannotOverrideStage` | V83 grants to `TENANT_ADMIN`/`HR_ADMIN`; override permission used in service; named test exists; mvn gate passed | Verified |
| PA-10 | Medium | `7e1bb2b`; reject conflicting partial regularization, retain check-out; `AttendanceRegularizationIT.conflictingPartialRegularizationIsRejectedWithoutClearingCheckOut` | Comment and branch in `applyRegularization`; named test exists; mvn gate passed | Verified |
| PA-11 | Medium | `0dde15d`; separate `upcomingLeaveDays`; `LeaveApprovalIT.futureApprovedLeaveIsReportedAsUpcomingLeave`, `MyAttendancePage.test.tsx`, OpenAPI update | Field in backend DTO/service and frontend type/page/test; named backend test exists; OpenAPI contract matches | Verified |
| PA-12 | Medium | `6e0f6f4`; lead membership in same transaction; `Phase12OrgHrIT.teamLeadIsAddedAsTeamMemberInTheSameTransaction` | Read `TeamService` lead-membership insert; named test exists; mvn gate passed | Verified |
| PA-13 | Medium | Deferred — owner decision on Spring Boot line and timing | `backend/pom.xml` still Spring Boot 3.4.2; no upgrade attempted | Deferred |
| PA-14 | Medium | `6503539`; README roadmap note + PR checklist; docs aligned | README contains PA-14 roadmap note and PR checklist line; commit exists; `git diff cb39d2a -- README.md` empty | Verified |
| PA-15 | Medium | Deferred — owner must rotate secrets, move dumps, delete `tmp/` | `git cat-file -t` commit not applicable; `git ls-tree`/`git archive HEAD` show no tracked `.env`, `backups/`, `tmp/`, or dumps; ignored `tmp/` and `backups/` still exist on disk | Deferred |
| PA-16 | Low | `9b175f6`; vendor chunks split; build largest 218.23 kB | `vite build` passed; largest chunk `vendor-react` 218.23 kB / 68.15 kB gzip; no chunk over 500 kB | Verified |
| PA-17 | Low | `50596bb`; `LeaveDatePicker.tsx` marks holidays/weekly offs; `LeaveDatePicker.test.tsx`, `MyLeavePage.test.tsx` | Component and test files exist; test asserts holiday and weekly-off labels; frontend suite passed | Verified |
| PA-18 | Low | `80cb9c7`; `beforeMigrate.sql` pre-check + runbook; `DuplicateEmailUpgradeIT.duplicateActiveEmailsFailWithActionableMessageAndUpgradeAfterResolution` | Both files exist; test is in backend gate (295 passed) | Verified |
| PA-19 | Medium | `a20edc9`; date-safe working-day helpers; `LeaveRequestIT`, `LeaveApprovalIT` pass | Date-safe tests exist and pass in backend gate on 2026-12-17 near year-end | Verified |
| PA-20 | Medium | `42f323d`; audit write inside tenant transaction with `SHIFT_ASSIGNED`; `DemoReseedIT`, `AuditRlsIT` test | Read `DemoTenantBaselineProvisioner` tenant-transaction audit write; tests exist; mvn gate passed | Verified |
| PA-21 | Low | `6830d6d`; demo-tenant audit spec asserts current balances and absence of stale seeded request | Spec assertion present; Playwright clean-volume suite passed 30/30 | Verified |
| PA-22 | Low | `5444c1e`; full-workflow spec verifies via dev email link before login | Spec calls dev email links and `/auth/verify-email`; Playwright clean-volume suite passed 30/30 | Verified |
| PA-23 | Low | `e76ce04`; exact `Preview` heading locator; `TC-P15-01` | Exact locator present in `phase15-tenant-settings.spec.ts`; Playwright clean-volume suite passed 30/30 | Verified |
| PA-24 | Medium | `f30317b`; story end stays in start calendar year; `DemoSeedDefaultsTest.pendingStoryEndStaysInsideTheStartCalendarYear` | Named test exists; `DemoTenantBaselineProvisioner` clamps story end to start year; clean-volume seed completed baseline | Verified |

Additional checks required by Task 3:

- Three persona Playwright journeys are present in
  `frontend/e2e/persona-journeys.spec.ts` (Manager, HR Admin, Employee) and
  passed in the clean-volume suite. The demo seeding story is present in
  `DemoTenantSeeder`/`DemoTenantBaselineProvisioner` and was exercised by the
  clean-volume startup and Playwright suite.
- `README.md` is untouched since the task start (`git diff cb39d2a -- README.md`
  is empty). The archived Phase 1–9 reports were **not modified**; they were
  read line by line and then deleted as required by Task 2, with their facts
  recorded in `docs/MASTER_DEVELOPMENT.md` and the other current docs.
- `frontend/e2e/dashboard-smoke.spec.ts` and
  `frontend/e2e/phase14-visual-evidence.spec.ts` hardcoded
  `platform.admin@vrevium.local`; with the required local
  `APP_PLATFORM_ADMIN_EMAIL=vrevium@gmail.com` those two specs failed. Fixed
  them to read `process.env.APP_PLATFORM_ADMIN_EMAIL` with the CI default as
  fallback (commit `c875c94`); assertions were not weakened. The final
  clean-volume run passes 30/30.
- Tracked screenshots regenerated by Playwright were restored to their
  committed baseline so this task does not churn binary evidence that was not
  manually reviewed.

## 5. Gate results

All commands were run on `stabilize/2026-12-17` at `c875c94` (with the final
e2e env fix present). Output below is the verbatim final output from each
command (long Maven/HTTP log lines are omitted from the transcription, not
changed).

### `cd backend && mvn test` — exit 0

```text
[INFO] Tests run: 295, Failures: 0, Errors: 0, Skipped: 0
[INFO]
[INFO] ------------------------------------------------------------------------
[INFO] BUILD SUCCESS
[INFO] ------------------------------------------------------------------------
[INFO] Total time:  11:59 min
[INFO] Finished at: 2026-12-17T23:57:33+05:30
[INFO] ------------------------------------------------------------------------
```

### `cd frontend && npx tsc -b` — exit 0

```text
(no output; TSC_EXIT=0)
```

### `cd frontend && npm run lint` — exit 0

```text
> frontend@0.0.0 lint
> oxlint

Found 0 warnings and 0 errors.
Finished in 1.1s on 220 files with 116 rules using 14 threads.
```

### `cd frontend && npm test` — exit 0

```text
 Test Files  51 passed (51)
      Tests  214 passed (214)
   Start at  23:46:43
   Duration  32.63s (environment 58%, import 16%, setup 12%, tests 11%, transform 2%)
```

### `cd frontend && npm run build` — exit 0

```text
dist/assets/index-Bmx5FdlJ.js                             97.28 kB │ gzip: 23.59 kB
dist/assets/vendor-forms-BLE2F74P.js                     128.51 kB │ gzip: 38.66 kB
dist/assets/vendor-react-D0RUMPTR.js                     218.23 kB │ gzip: 68.15 kB

✓ built in 3.20s
```

Largest chunk: `vendor-react-D0RUMPTR.js` — 218.23 kB raw, 68.15 kB gzip.

### `bash scripts/check-openapi-contract.sh` — exit 0

```text
Regenerating docs/audit/openapi.json from /v3/api-docs ...
OpenAPI snapshot matches the committed contract.
```

### `cd frontend && npx playwright test` on clean volume — exit 0

Run after `stop-all` → `remove-db` → `start-all`; launcher scripts loaded
`backend/.env` so the demo seed and platform-admin password were present.

```text
Running 30 tests using 1 worker
...
  30 passed (2.0m)
```

The first clean-volume run failed the two hardcoded-email specs above. The
next run after commit `c875c94` hit six demo-tenant failures because a stray
backend process had started without `DEMO_ADMIN_PASSWORD`, so the demo seed
was skipped. After clearing project Java/Vite processes, resetting the volume
again, and starting through the launcher (which loads `backend/.env`), demo
admin login returned 200 once baseline provisioning completed and the final
clean-volume run passed 30/30.

## 6. Deferred items

### PA-13 — Spring Boot support line (deferred, owner decision needed)

Current `backend/pom.xml` pins `spring-boot.version` `3.4.2`. Open-source
support for 3.4 ended 2025-12-31. Checked support options as of 2026-12-17:

- 3.5 OSS ended 2026-06-30 (commercial to 2032-06-30).
- 4.0 OSS ends 2026-12-31 (commercial to 2027-12-31).
- 4.1 OSS ends 2027-07-31 (commercial to 2028-07-31).
- 4.2 OSS ends 2027-12-31 (commercial to 2028-12-31).

Owner must choose the target line and timing. No upgrade, branch, or pom edit
was made in this task. The recommended path remains a dedicated upgrade branch
(4.2, or 4.1 if a smaller step is preferred) followed by the full gate.

### PA-15 — Secret rotation, dump move, tmp deletion (deferred, owner actions needed)

The owner must decide and perform:

1. Rotate credentials that were exposed in the local project folder (database
   owner/runtime passwords, JWT secret, and any other credentials that were in
   the shared `.env`), then update local env files and roles.
2. Move the database dumps in `backups/` outside the project folder.
3. Delete `tmp/`, which still holds local logs/tokens, and use `git archive` or
   a git clone to share code.

The tracked tree, history (`git ls-tree -r HEAD`), and `git archive HEAD`
contain no `.env`, dumps, `tmp/`, or `backups/`; the remaining exposure is the
ignored working folder on disk. Not attempted here because it is deferred.

## 7. Next immediate action

**Recommendation: (a) close the PA-15 owner actions.**

Reason: the working folder still contains exposed local credentials in
`.env`, database dumps in `backups/`, and `tmp/` artifacts. Those are active
secret/data exposure on disk and are the highest-value quick action. PA-13 is
a larger compatibility change that should follow on its own branch after the
owner picks Spring Boot 4.1 or 4.2; Playwright is already wired into CI via
`.github/workflows/e2e.yml`.

**First concrete step:** the owner rotates the database owner/runtime and JWT
credentials that were stored in the shared `.env`, updates the local env files
and PostgreSQL roles, moves `backups/` outside the project folder, and then
deletes `tmp/`. After that, re-run the standard gate once and update this
report's PA-15 row to Verified.
