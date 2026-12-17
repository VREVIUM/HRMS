# VREVIUM HRIS — Project Audit

| Field | Value |
|---|---|
| Audit date | 2026-12-17 |
| Code audited | `feat/frontend-design-overhaul` @ `eda5e86` (uploaded archive; working tree differs only in line endings, plus untracked `netlify.toml`) |
| Stabilization branch | `stabilize/2026-12-17` (from `1745bb0`, not pushed) |
| Companion | [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) |
| Supersedes | All earlier audit and plan files, and README §27 |

## 1. Verdict

The structure is sound (modular monolith, forced RLS, migrations, broad tests) and most README §27 gaps are fixed in code. The original audit found the project **not yet stable for release**: a platform administrator credential was committed, demo seeding was on by default, the frontend test suite failed, CI did not run automatically, and one company-wide attendance figure was wrong.

After stabilization, all code findings are closed with tests and commit references below. Two items remain open for the owner: **PA-13** (choose Spring Boot line and timing) and **PA-15** (rotate previously exposed secrets, move dumps out of the project folder, delete `tmp/`). Clean-volume verification, including demo seeding, persona journeys and a backup/restore drill, was run locally; scheduler jobs enabled on staging were not run because no staging environment is available here.

## 2. What was and was not verified

### Original audit baseline (2026-12-17, before fixes)

| Check | Result |
|---|---|
| `tsc -b` | Pass |
| `npm run lint` | Pass (0 findings, 217 files) |
| `npm test` (Node 22.23.5) | **Fail**: 209 passed, 3 failed, 3 unhandled errors |
| `vite build` | Pass, one chunk-size warning |
| `npm audit` | 0 vulnerabilities |
| Backend `mvn test` | **Not run** (no Maven or dependency access in the audit environment) |
| Running application, Playwright E2E | **Not run** |

Backend findings came from reading the code. This was a targeted review of the README §27 items, security configuration and reliability paths, not a line-by-line review of every file.

### Stabilization verification (run on `stabilize/2026-12-17`)

| Check | Result |
|---|---|
| Backend `mvn test` | Pass — see final gate output recorded below |
| Frontend `tsc -b`, `npm run lint`, `npm test`, `npm run build` | Pass — see final gate output recorded below |
| `bash scripts/check-openapi-contract.sh` | Pass |
| Playwright E2E on clean Postgres 17 volume | 30 passed / 0 failed (includes new persona journeys) |
| Demo seeding on clean volume and second restart | Seeded from empty volume: 3 pending leave approval stories, 0 skipped warnings; second restart logged 0 seeded/updated/created lines and row counts were identical (tenants 1, tenant_users 25, att_records 250, audit_events 79; `DemoReseedIT.reseedingPreservesExistingAttendanceCorrection`) |
| Backup and restore drill | `database/backup.sh` then `database/restore.sh` on temporary Postgres 17: restore completed and smoke query `SELECT COUNT(*) FROM vrmhr_tenant.tenant_users` returned 34 |
| `git archive HEAD \| tar -t` | Contains tracked files only (`.env.example` templates, no `.env`, `backups/` or `tmp/`) |
| Scheduler jobs with `SCHEDULER_ENABLED=true` on staging | **Not verified** — no staging environment access; local `AutoAbsentJobIT`, `LeaveAccrualJobIT`, `ScheduledJobsHealthIT` pass in backend gate |

Final standard gate output (2026-12-17, `stabilize/2026-12-17` @ `f8ae696` with `f30317b` backend):

- Backend `mvn test`: **BUILD SUCCESS** — Tests run: 295, Failures: 0, Errors: 0, Skipped: 0.
- Frontend `npx tsc -b`: pass (exit 0).
- Frontend `npm run lint`: pass — 0 warnings, 0 errors (220 files).
- Frontend `npm test`: pass — 51 test files, 214 tests passed.
- Frontend `npm run build`: pass — largest chunk `vendor-react-D0RUMPTR.js` 218.23 kB (gzip 68.15 kB), no chunk-size warning.
- `bash scripts/check-openapi-contract.sh`: pass (exit 0) — OpenAPI snapshot matches the committed contract.
- Playwright `npx playwright test` on clean Postgres 17 volume: 30 passed (1.9m), 0 failed; persona journeys 3/3 passed.

## 3. Findings

Severity: **High** = security exposure, wrong data, or a blocked quality gate. **Medium** = incorrect in specific cases or a growing risk. **Low** = polish.

| ID | Sev | Finding | Evidence | Impact | Status |
|---|---|---|---|---|---|
| PA-01 | High | A real platform super-admin email and password hash are committed, and the migration overwrites any bootstrap password | `db/migration/V71__update_platform_admin_credentials.sql` | Every environment gets the same cross-tenant administrator; the hash can be attacked offline | **Closed** — `c2d9fc4`; `V82` disables the committed row and bootstrap syncs from environment; `AuthFlowIT.committedPlatformAdminCredentialIsDisabled` (13/13 passed) |
| PA-02 | High | Demo seeding defaults to **on**, the default profile is `dev`, and the demo password is a source constant | `application.yml` (`DEMO_SEED_ENABLED:true`), `DemoTenantSeeder.java` | A deployment that misses the `prod` profile creates a known admin login | **Closed** — `ce3ddc8`, `03cc871`; opt-in default, password from `DEMO_ADMIN_PASSWORD`, local scripts enable it; `DemoSeedDefaultsTest`, `DemoTenantSeederTest` |
| PA-03 | High | Rate limiter keys on the first `X-Forwarded-For` value | `security/RateLimitFilter.java` `clientIp` | If the proxy appends rather than overwrites, or the API is reachable directly, per-IP limits can be bypassed. Account lockout still applies per account | **Closed** — `e93afeb`; socket peer + trusted-proxy right-most untrusted hop; `RateLimitFilterTest.varyingForwardedForFromUntrustedSourceDoesNotBypassLimit`, `trustedProxyUsesRightmostUntrustedForwardedAddress` (6/6 passed) |
| PA-04 | High | 3 frontend tests fail. Session bootstrap now calls `/auth/refresh` first, but the test mocks were not updated | `auth/AuthContext.tsx`, `auth/AuthContext.test.tsx` | The release gate is red; the 2026-12-13 audit reported 212 passing | **Closed** — `cda26d2`; `AuthContext.test.tsx` refresh-then-me mocks |
| PA-05 | High | CI triggers are disabled (`workflow_dispatch` only) | `.github/workflows` | Regressions such as PA-04 reach the branch unnoticed | **Closed** — `2666289`; `ci.yml` runs on pull requests and pushes to `dev`/`main` |
| PA-06 | High | Company attendance summary computes `notMarked` as active employees × calendar days − marked | `AttendanceRecordService.companySummary` | Weekly offs, holidays and pre-joining days are counted as not marked | **Closed** — `a411b1f`; expected days from working calendar, holidays and joining dates; `AttendanceHrIT.companySummaryExpectedDaysUseWorkingDaysJoiningDatesAndHolidays` (17/17 passed) |
| PA-07 | High | Demo seeder rewrites existing attendance rows on every restart, except on-leave, holiday and weekly-off rows. Its comment says real punches are preserved; they are not | `DemoTenantBaselineProvisioner.ensureAttendanceHistory` | HR corrections and self punches in the demo window are lost, bypassing history and period locks | **Closed** — `42f323d`; insert-only seeding; `DemoReseedIT.reseedingPreservesExistingAttendanceCorrection` (also covers PA-20) |
| PA-08 | Medium | Leave **reject** has no stage-approver check | `LeaveRequestService.reject` | A manager in the reporting chain can reject a request that is at the HR stage | **Closed** — `169cdc6`; stage check on reject; `Phase13WorkflowIT.lineManagerCannotRejectAtHrStage` |
| PA-09 | Medium | Admin override is inferred from the read permission `LEAVE_REQUEST_READ` | `LeaveRequestService.isHrApprover` | Default roles are safe (MANAGER lacks it), but a custom role with read + approve can override any stage | **Closed** — `1cd0250`; `V83` grants explicit `LEAVE_REQUEST_OVERRIDE` to TENANT_ADMIN/HR_ADMIN; `Phase13WorkflowIT.customRoleWithReadAndApproveCannotOverrideStage` (3/3 passed) |
| PA-10 | Medium | A check-in-only regularization silently drops a conflicting existing check-out | `AttendanceRecordService.applyRegularization` | Recorded time is removed without telling the approver | **Closed** — `7e1bb2b`; owner decision = reject with field error; conflicting check-out retained; `AttendanceRegularizationIT.conflictingPartialRegularizationIsRejectedWithoutClearingCheckOut` |
| PA-11 | Medium | Employee summary counts future approved leave in `onLeaveDays` while `totalDays` stops at today | `AttendanceCalculationService.summarize` | Parts can exceed the total | **Closed** — `0dde15d`; owner decision = separate `upcomingLeaveDays`; `LeaveApprovalIT.futureApprovedLeaveIsReportedAsUpcomingLeave` (18/18 passed), `MyAttendancePage.test.tsx` (6/6 passed), OpenAPI updated |
| PA-12 | Medium | Setting a team lead does not add that person as a team member | `org/service/TeamService.java` `create` | Lead and member lists disagree | **Closed** — `6e0f6f4`; lead membership in same transaction; `Phase12OrgHrIT.teamLeadIsAddedAsTeamMemberInTheSameTransaction` (6/6 passed) |
| PA-13 | Medium | Spring Boot 3.4.2; open-source support for 3.4 ended 2025-12-31 | `backend/pom.xml` | No free security patches | **Deferred — owner decision pending.** Checked spring.io support table (2026-12-17): 3.5 OSS ended 2026-06-30 (commercial to 2032-06-30); 4.0 OSS ends 2026-12-31 (commercial to 2027-12-31); 4.1 OSS ends 2027-07-31 (commercial to 2028-07-31); 4.2 OSS ends 2027-12-31 (commercial to 2028-12-31). No major upgrade made without owner choice of line and timing |
| PA-14 | Medium | Specification drift: README §21 stops at Phase 9 while code reaches Phase 16; §27 was out of date | `README.md`, `docs/` | No reliable single source of truth | **Closed** — `6503539` and final audit status commit; README roadmap note + PR checklist; `README.md`, `MASTER_DEVELOPMENT.md`, `API_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `SECURITY.md`, `DEPLOYMENT.md`, `OPERATIONS.md` aligned |
| PA-15 | Medium | The shared project archive contains `.env`, three database dumps and a file with an access token. Git ignores them | `.env`, `backups/`, `tmp/platform-login.json` | Secrets and data travel with every copy of the folder | **Deferred — owner actions required.** `git archive HEAD \| tar -t` verified to contain tracked files only (`.env.example` templates only; no `.env`, `backups/` or `tmp/`). Owner must rotate secrets that were in `.env`, move dumps out of the project folder, and delete `tmp/` |
| PA-16 | Low | Main JavaScript chunk is 640 kB (195 kB gzip) | `vite build` output | Slower first load | **Closed** — `9b175f6`; vendor chunks split; build passes with largest chunk 218.23 kB (no chunk above 500 kB) |
| PA-17 | Low | Leave application does not mark holidays | `modules/leave/MyLeavePage.tsx` | Users cannot see holidays while picking dates | **Closed** — `50596bb`; `LeaveDatePicker.tsx` marks holidays/weekly offs; `LeaveDatePicker.test.tsx` (2/2 passed), `MyLeavePage.test.tsx` (6/6 passed) |
| PA-18 | Low | `V79` creates a unique email index without handling existing duplicates | `V79__tenant_user_email_global_unique.sql` | Upgrading a database that has duplicates will fail at startup | **Closed** — `80cb9c7`; Flyway `beforeMigrate.sql` pre-check + OPERATIONS runbook; `DuplicateEmailUpgradeIT.duplicateActiveEmailsFailWithActionableMessageAndUpgradeAfterResolution` |
| PA-19 | Medium | Date-dependent backend test fixtures failed near year-end/month boundaries | `LeaveRequestIT`, `LeaveApprovalIT` | Standard backend gate failed on certain dates | **Closed** — `a20edc9`; date-safe working-day helpers; `LeaveRequestIT`, `LeaveApprovalIT` pass |
| PA-20 | Medium | Demo baseline audit rows were written outside the tenant transaction and with the wrong action | `DemoTenantBaselineProvisioner` | RLS/audit consistency failed on reseed | **Closed** — `42f323d` (under PA-07); audit write moved inside tenant transaction with `SHIFT_ASSIGNED`; `DemoReseedIT`, `AuditRlsIT.auditRowsAreInvisibleWithoutTenantContextAndScopedWhenSet` |
| PA-21 | Low | Demo-tenant audit spec expected the old admin pending leave request after the demo approval contract changed | `frontend/e2e/demo-tenant-audit.spec.ts` | Clean-volume E2E failed on stale expectation | **Closed** — `6830d6d`; spec asserts current admin balances and absence of the stale seeded request; test `My Leave shows balances and no stale seeded request for the admin` |
| PA-22 | Low | Full-workflow E2E registered a tenant admin and logged in without verifying email | `frontend/e2e/full-workflow.spec.ts` | Clean-volume E2E failed with `403 EMAIL_NOT_VERIFIED` | **Closed** — `5444c1e`; test now verifies through dev email link before login; test `covers the eleven critical journeys end to end` |
| PA-23 | Low | Phase 15 E2E `Preview` text locator matched helper copy and the Preview heading | `frontend/e2e/phase15-tenant-settings.spec.ts` | Clean-volume E2E failed in strict mode | **Closed** — `e76ce04`; exact heading locator; test `TC-P15-01: a tenant admin saves a notification override that survives reload` |
| PA-24 | Medium | Demo pending leave story near year-end crossed into the next calendar year and was skipped by the leave policy | `DemoTenantBaselineProvisioner.ensurePendingApprovalStories` | Clean-volume demo had only 2 of the 3 promised pending leave stories in late December | **Closed** — `f30317b`; story end stays in the start calendar year; `DemoSeedDefaultsTest.pendingStoryEndStaysInsideTheStartCalendarYear`; clean-volume seed now creates 3 pending stories with 0 skipped warnings |

## 4. Status of the former README §27 items

"Fixed" means the change is present in the code. Runtime confirmation is still required where noted.

| ID | Item | Status |
|---|---|---|
| TA-01 | Admin approval of manager stage | Fixed; see PA-08, PA-09 (Closed) |
| TA-02 | Partial regularization | Fixed; see PA-10 (Closed) |
| TA-03 | Branch delete guard | Fixed |
| TA-04 | Shift on manual entry | Fixed |
| TA-05 | Summary window and leave | Fixed; see PA-06, PA-11 (Closed) |
| TA-06 | Review remarks persisted | Fixed |
| TA-07 | Pending leave seed | Fixed (three approval stories in demo baseline) |
| TA-08 | Attendance seed | Fixed; see PA-07 (Closed) |
| TA-09 | Holiday seed | Fixed (fixed 2026–2027 dates) |
| TA-10 | Joining-date order | Fixed |
| TA-11 | Demographics | Fixed |
| TA-12 | Unique admin email | Fixed (`V79`, `409 TENANT_EMAIL_TAKEN`); see PA-18 (Closed) |
| TA-13 | Email verification enforced | Fixed (full-workflow E2E now verifies before login; PA-22) |
| TA-14 | Attendance and Leave profile tabs | Fixed |
| TA-15 | Holiday calendar | Fixed; see PA-17 (Closed) |
| TA-16 | Company summary | Fixed; see PA-06 (Closed) |
| TA-17 | Audit actor names | Fixed |
| TA-18 | Raw UUID in account panel | Fixed |
| TA-19 | Onboarding checklist | Fixed |
| TA-20 | Seed audit noise | Fixed |
| TA-21 | Approval stage shown | Fixed |
| TA-22 | Org navigation naming | Fixed |
| TA-23 | Bootstrap 401 | Fixed; PA-04 closed |
| TA-24 | Policy category cleared on PUT | Fixed |
| TA-25 | Entitlement hint | Fixed |

## 5. Not yet tested / remaining owner actions

- **Staging scheduler run:** start a staging backend with `SCHEDULER_ENABLED=true` and confirm each scheduled job runs and records health; local integration tests pass but staging was not available.
- **Owner PA-13 decision:** choose target Spring Boot line (4.1 or 4.2) and timing; upgrade must be done on its own branch with the full standard gate.
- **Owner PA-15 actions:** rotate credentials previously present in `.env`; move database dumps out of the project folder; delete `tmp/` (including `tmp/platform-login.json`); share code with `git archive` or git.
- **Mobile layouts:** Phase 14 visual-evidence screenshots were generated by Playwright but new screenshots were not manually reviewed in this stabilization pass.
