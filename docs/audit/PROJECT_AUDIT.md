# VREVIUM HRIS — Project Audit

| Field | Value |
|---|---|
| Audit date | 2026-12-17 |
| Code audited | `feat/frontend-design-overhaul` @ `eda5e86` (uploaded archive; working tree differs only in line endings, plus untracked `netlify.toml`) |
| Companion | [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) |
| Supersedes | All earlier audit and plan files, and README §27 |

## 1. Verdict

The structure is sound (modular monolith, forced RLS, migrations, broad tests) and most README §27 gaps are fixed in code. The project is **not yet stable for release**: a platform administrator credential is committed, demo seeding is on by default, the frontend test suite fails, CI does not run automatically, and one company-wide attendance figure is wrong.

## 2. What was and was not verified

| Check | Result |
|---|---|
| `tsc -b` | Pass |
| `npm run lint` | Pass (0 findings, 217 files) |
| `npm test` (Node 22.23.5) | **Fail**: 209 passed, 3 failed, 3 unhandled errors |
| `vite build` | Pass, one chunk-size warning |
| `npm audit` | 0 vulnerabilities |
| Backend `mvn test` | **Not run** (no Maven or dependency access in the audit environment) |
| Running application, Playwright E2E | **Not run** |

Backend findings come from reading the code. This was a targeted review of the README §27 items, security configuration and reliability paths, not a line-by-line review of every file.

## 3. Findings

Severity: **High** = security exposure, wrong data, or a blocked quality gate. **Medium** = incorrect in specific cases or a growing risk. **Low** = polish.

| ID | Sev | Finding | Evidence | Impact |
|---|---|---|---|---|
| PA-01 | High | A real platform super-admin email and password hash are committed, and the migration overwrites any bootstrap password | `db/migration/V71__update_platform_admin_credentials.sql` | Every environment gets the same cross-tenant administrator; the hash can be attacked offline |
| PA-02 | High | Demo seeding defaults to **on**, the default profile is `dev`, and the demo password is a source constant | `application.yml` (`DEMO_SEED_ENABLED:true`), `DemoTenantSeeder.java` | A deployment that misses the `prod` profile creates a known admin login |
| PA-03 | High | Rate limiter keys on the first `X-Forwarded-For` value | `security/RateLimitFilter.java` `clientIp` | If the proxy appends rather than overwrites, or the API is reachable directly, per-IP limits can be bypassed. Account lockout still applies per account |
| PA-04 | High | 3 frontend tests fail. Session bootstrap now calls `/auth/refresh` first, but the test mocks were not updated | `auth/AuthContext.tsx`, `auth/AuthContext.test.tsx` | The release gate is red; the 2026-12-13 audit reported 212 passing |
| PA-05 | High | CI triggers are disabled (`workflow_dispatch` only) | `.github/workflows` | Regressions such as PA-04 reach the branch unnoticed |
| PA-06 | High | Company attendance summary computes `notMarked` as active employees × calendar days − marked | `AttendanceRecordService.companySummary` | Weekly offs, holidays and pre-joining days are counted as not marked |
| PA-07 | High | Demo seeder rewrites existing attendance rows on every restart, except on-leave, holiday and weekly-off rows. Its comment says real punches are preserved; they are not | `DemoTenantBaselineProvisioner.ensureAttendanceHistory` | HR corrections and self punches in the demo window are lost, bypassing history and period locks |
| PA-08 | Medium | Leave **reject** has no stage-approver check | `LeaveRequestService.reject` | A manager in the reporting chain can reject a request that is at the HR stage |
| PA-09 | Medium | Admin override is inferred from the read permission `LEAVE_REQUEST_READ` | `LeaveRequestService.isHrApprover` | Default roles are safe (MANAGER lacks it), but a custom role with read + approve can override any stage |
| PA-10 | Medium | A check-in-only regularization silently drops a conflicting existing check-out | `AttendanceRecordService.applyRegularization` | Recorded time is removed without telling the approver |
| PA-11 | Medium | Employee summary counts future approved leave in `onLeaveDays` while `totalDays` stops at today | `AttendanceCalculationService.summarize` | Parts can exceed the total |
| PA-12 | Medium | Setting a team lead does not add that person as a team member | `org/service/TeamService.java` `create` | Lead and member lists disagree |
| PA-13 | Medium | Spring Boot 3.4.2; open-source support for 3.4 ended 2025-12-31 | `backend/pom.xml` | No free security patches |
| PA-14 | Medium | Specification drift: README §21 stops at Phase 9 while code reaches Phase 16; §27 was out of date | `README.md`, `docs/` | No reliable single source of truth |
| PA-15 | Medium | The shared project archive contains `.env`, three database dumps and a file with an access token. Git ignores them | `.env`, `backups/`, `tmp/platform-login.json` | Secrets and data travel with every copy of the folder |
| PA-16 | Low | Main JavaScript chunk is 640 kB (195 kB gzip) | `vite build` output | Slower first load |
| PA-17 | Low | Leave application does not mark holidays | `modules/leave/MyLeavePage.tsx` | Users cannot see holidays while picking dates |
| PA-18 | Low | `V79` creates a unique email index without handling existing duplicates | `V79__tenant_user_email_global_unique.sql` | Upgrading a database that has duplicates will fail at startup |

## 4. Status of the former README §27 items

"Fixed" means the change is present in the code. Runtime confirmation is still required.

| ID | Item | Status |
|---|---|---|
| TA-01 | Admin approval of manager stage | Fixed; see PA-08, PA-09 |
| TA-02 | Partial regularization | Partial; see PA-10 |
| TA-03 | Branch delete guard | Fixed |
| TA-04 | Shift on manual entry | Fixed |
| TA-05 | Summary window and leave | Partial; see PA-11 |
| TA-06 | Review remarks persisted | Fixed |
| TA-07 | Pending leave seed | Fixed |
| TA-08 | Attendance seed | Fixed; see PA-07 |
| TA-09 | Holiday seed | Fixed (fixed 2026–2027 dates) |
| TA-10 | Joining-date order | Fixed |
| TA-11 | Demographics | Fixed |
| TA-12 | Unique admin email | Fixed (`V79`, `409 TENANT_EMAIL_TAKEN`); see PA-18 |
| TA-13 | Email verification enforced | Fixed |
| TA-14 | Attendance and Leave profile tabs | Fixed |
| TA-15 | Holiday calendar | Partial; see PA-17 |
| TA-16 | Company summary | Partial; see PA-06 |
| TA-17 | Audit actor names | Fixed |
| TA-18 | Raw UUID in account panel | Fixed |
| TA-19 | Onboarding checklist | Fixed |
| TA-20 | Seed audit noise | Fixed |
| TA-21 | Approval stage shown | Fixed |
| TA-22 | Org navigation naming | Fixed |
| TA-23 | Bootstrap 401 | Fixed; introduced PA-04 |
| TA-24 | Policy category cleared on PUT | Fixed |
| TA-25 | Entitlement hint | Fixed |

## 5. Not yet tested

Manager, HR Admin and Employee journeys; midnight, month-end and overnight behaviour in a running system; scheduler jobs with `SCHEDULER_ENABLED=true`; backup restore; mobile layouts.
