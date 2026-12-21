# VREVIUM HRIS — Master Development Document

One place for what has been built, in which phase, and what comes next.

## 1. Source of truth

| Question | Authority |
|---|---|
| What the product must do | [`README.md`](../README.md) (PRD) |
| What was built and in which phase | This document |
| What is wrong now | [`audit/PROJECT_AUDIT.md`](audit/PROJECT_AUDIT.md) |
| What to do next | [`audit/IMPLEMENTATION_PLAN.md`](audit/IMPLEMENTATION_PLAN.md) |
| API contract | [`audit/openapi.json`](audit/openapi.json) (checked by tests), explained in [`API_DESIGN.md`](API_DESIGN.md) |
| Schema | Flyway migrations, explained in [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md) |
| Design, operations | `ARCHITECTURE.md`, `SECURITY.md`, `DESIGN_SYSTEM.md`, `DEPLOYMENT.md`, `OPERATIONS.md` |

Rules: behaviour changes update the README in the same PR. Do not create new per-phase report files; add an entry here. If code and docs disagree, record it in the audit and resolve it.

## 2. Phase summary

Statuses and test counts are as reported at the time by each phase report. The reports were consolidated into this document (see "Historical phase record (consolidated)") and the archive was removed. They are history, not current verification.

| Phase | Scope | Migrations | Reported |
|---|---|---|---|
| 1 | Foundation | — | Complete |
| 2 | Multi-tenant foundation | V1–V6 | Complete |
| 3 | Authentication and authorization | V7–V8 | Complete |
| 4 | Organization and Core HR | V9–V12 | Complete |
| 4.5 | Core HR hardening | V13 | Complete |
| 5 | Shift management | V14–V16 | Complete |
| 6 | Attendance | V17–V20 | Complete |
| 7 | Leave | V21–V23 | Complete |
| 8 | Dashboards | — | Complete |
| 9 | Security and production readiness | V24–V27 | Complete |
| 10 A–F | Stabilization, design and module polish | V28–V30 | Complete |
| 11 | Global platform masters | V31–V40.1 | Verified |
| 12 | Org and Core HR depth | V41–V55.1 | Verified |
| 13 | Advanced time and leave | V56–V71 | Verified |
| 14 | Global master synchronization | V72–V74 | Verified |
| 15 | Global foundation finalization, CI | V75–V77 | Delivered |
| 16 | Admin auto-provisioning, RBAC UI | — | Verified |
| After 16 | Demo tenant, gap fixes | V78–V81 | See audit |
| Stabilization S0 | Gate baseline, date-safe tests | — | Complete (PA-04, PA-19) |
| Stabilization S1 | Security hardening | V82–V83 | Complete; PA-15 owner actions deferred |
| Stabilization S2 | Attendance, leave and demo data correctness | — | Complete (PA-06, PA-07, PA-10, PA-11, PA-12, PA-18) |
| Stabilization S3 | Persona, overnight/month-end, backup verification | — | Complete locally; staging scheduler run not available |
| Stabilization S4 | Docs, chunking, date picker, dependency line | — | PA-14/PA-16/PA-17 closed; PA-13 deferred for owner decision |

## 3. Phase detail

**Phase 1 — Foundation.** React/Vite and Spring Boot skeleton, PostgreSQL 17 in Docker, Flyway, health check, fail-fast configuration, CI and first tests.

**Phase 2 — Tenancy.** Tenant registration and provisioning, tenant context, forced row-level security, non-bypass runtime database role, IAM roles and permissions.

**Phase 3 — Auth.** Login/logout, JWT access tokens, rotating refresh tokens, email verification, password recovery, platform administrator.

**Phase 4 — Organization and Core HR.** Organization profile, departments, designations, branches, work locations, employees and reporting managers.

**Phase 4.5 — Hardening.** Append-only employee history with timeline.

**Phase 5 — Shifts.** Shift definitions, working days, grace and breaks, effective-dated assignments, overnight shifts.

**Phase 6 — Attendance.** Check-in/out, records and summaries, regularization, holidays, period locks, policy.

**Phase 7 — Leave.** Types, policies, balances, ledger, apply/approve/reject/cancel, attendance sync.

**Phase 8 — Dashboards.** Tenant/HR, manager, employee and platform dashboards.

**Phase 9 — Production readiness.** Audit log, employee account provisioning, scheduled jobs, SMTP, HTTP hardening, observability, backup/restore.

**Phase 10 — Stabilize and polish.** A: security and error contract. B: API contract alignment. C: UI primitives and shell. D: dashboards v2. E: module polish. F: OpenAPI contract gate, range caps, code splitting.

**Phase 11 — Global foundation.** Geography, locale and HR masters, code sets, subscription catalogue, notification and workflow masters.

**Phase 12 — Org and Core HR depth.** Divisions, teams, grades, cost centers, positions, org chart, employee 360 (education, family, bank, statutory, lifecycle, exit), encrypted sensitive fields.

**Phase 13 — Advanced time and leave.** Overtime, missing punches, comp-off, multi-stage approvals, carry-forward, encashment, maternity/paternity, shift rotation and swap. Startup failure (Flyway placeholder clash) was fixed by using `#{...}` placeholders.

**Phase 14 — Master synchronization.** New tenants receive platform defaults; copy-with-provenance and live-linked masters.

**Phase 15 — Finalization.** Tenant notification overrides, branch geography, code-set labels, Playwright CI job.

**Phase 16 — Admin experience.** Tenant admin gets an employee profile at registration; roles and permissions UI.

**After Phase 16.** 25-employee demo tenant; `V78` admin permission parity, `V79` globally unique login email, `V80`–`V81` audited leave-approval override.

**Dev email verification toggle (2026-12-18).** `app.email.verification-required` (`EMAIL_VERIFICATION_REQUIRED`) defaults to `false` in `dev` and `true` in `prod`; the `prod` profile forces it on and startup rejects `false`. When disabled, registration marks the tenant administrator verified and skips token generation and email delivery; when enabled, the existing 24-hour token and capture flow applies. Launcher start actions now reload `.env` so edits made while the menu is open reach the JVM (fixes the stale-env demo-seed skip).

**Dashboard redesign recheck (2026-12-20).** Rechecked the Tenant Admin Dashboard redesign against the code and live app. Verified reuse of `GET /api/v1/dashboard/admin` only (no new endpoint, table or migration), tenant-scoped and permission-gated new fields (`today`, `timezone`, `newJoinersThisMonth`, `employeeTrend`, `departmentOverview`, `upcomingLeaves`) with `null` sections when not permitted, a constant 18 statements at 1 and 10,000 employees, the OpenAPI snapshot and `docs/API_DESIGN.md`, frontend contract fixtures and null-safe KPIs, and no horizontal overflow at 768/390 px. Applied targeted polish: Quick Actions and header search now name real destinations (`Audit Log` or `Attendance Records`, `My Leave` for self-service, `View Approvals` only for approvers); trend caption, legend and tooltips state that Active reflects current status by joining month; donut status colors follow semantic tokens; department bars use one brand hue; upcoming leaves are captioned as including ongoing leave; activity timestamps use the tenant timezone in DD-MM-YYYY, AM/PM format; notification popover is a focus-managed dialog with Escape restore and honest unloaded-count copy; the header account menu shows tenant context on narrow layouts; the welcome banner uses a solid tint; and leave/regularization approvals invalidate the shared dashboard cache. Updated `dashboard-smoke.spec.ts` for the dev email-verification toggle, strict locators and dashboard sections; the smoke test passes. Accepted gaps remain: no notifications backend (cached pending approval counts only), no reports module (labels name the actual destination), no tenant switching, trend active series uses current status by joining month, and 3M/6M/1Y ranges only. The saved notification screenshot shows the real zero-pending demo state; unit tests cover populated notification rows.

**Workflow remediation batch 1 (2026-12-21).** Started remediation of `docs/audit/WORKFLOW_AUDIT.md` (83 findings). V85 adds the notification inbox (`notif_notifications`) and email outbox (`notif_outbox`) in `vrmhr_notif`, seeds workflow templates and the `NOTIFICATION_READ` permission, and extends the audit action whitelist. Workflow events for leave, attendance regularization, shift swap, employee lifecycle/exit/provisioning and tenant suspend/activate now emit in-app and email notifications in the business transaction. The 2026-12-20 "no notifications backend" accepted gap is now closed for these events; the header bell still reads cached pending counts until the frontend inbox panel is wired. Also fixed: regularization self-review block, missing-punch regularization state validation, exit completion endpoint, login revocation on employee INACTIVE/TERMINATED and delete, tenant session revocation and platform-scoped audit on suspend, shift swap self-review block. Remaining findings are listed as `DEFERRED` in the audit document's `Remediation Status` section.

**Org chart UX upgrade (2026-12-20).** Frontend-only upgrade of `/dashboard/organization/chart` to a center-oriented interactive tree: centered root with CSS connectors, deterministic initials avatars, designation/department labels, employment status badges, direct-reports count, per-node expand/collapse chevrons (`aria-expanded`), Expand all / Collapse all, search with match highlighting and auto-expanded ancestors, centered skeleton tree, and a right-side employee detail drawer fetching `GET /api/v1/employees/{id}` on open with graceful 403/404/loading handling and an `EMPLOYEE_READ`-gated full-profile link. No backend DTO, endpoint or migration change; the `OrgChartNode` payload and existing permissions remain authoritative. Added `OrgChartPage.test.tsx`, `e2e/org-chart.spec.ts`, and deterministic screenshots in `docs/assets/org-chart/`; `DESIGN_SYSTEM.md` gained section 7.8.

**Stabilization (2026-12-17, `stabilize/2026-12-17`).** S0: fixed frontend bootstrap tests (PA-04), re-enabled PR CI (PA-05), made working-day tests date-safe (PA-19). S1: `V82` disables the committed platform-admin credential and `PlatformAdminPasswordBootstrap` syncs from environment (PA-01); demo seeding is opt-in with password from environment (PA-02); rate limiting uses socket peer and trusted proxies only (PA-03); leave reject enforces stage assignment (PA-08); `V83` adds explicit `LEAVE_REQUEST_OVERRIDE` (PA-09). S2: company expected days use working calendar and joining dates (PA-06); demo seeder inserts only missing attendance rows and writes baseline audit in the tenant transaction (PA-07, PA-20); conflicting partial regularization rejects (PA-10); upcoming leave is reported separately (PA-11); team leads become members in the same transaction (PA-12); `beforeMigrate.sql` pre-checks duplicate emails before `V79` (PA-18); demo pending leave stories stay inside the calendar year at year-end (PA-24). S3: persona Playwright journeys for Manager, HR Admin and Employee (PA-21–PA-23 fix stale clean-volume specs); clean-volume demo seed (3 pending stories, idempotent restart) and backup/restore drill verified locally; scheduler integration tests pass, staging scheduler run remains owner/staging verification. S4: docs aligned (PA-14), vendor chunks split (PA-16), leave date picker marks holidays/weekly offs (PA-17), Spring Boot line decision pending owner (PA-13); secrets/dumps/`tmp/` cleanup pending owner (PA-15).

## Historical phase record (consolidated)

All former archived phase reports (Phases 1–16, 4.5, 10-A–10-F, the Phase 13 root-cause analysis, the QA sign-off, and the archived master roadmap) were read line by line and consolidated here, in `ARCHITECTURE.md`, `API_DESIGN.md`, `DATABASE_DESIGN.md`, `SECURITY.md`, and `MASTER_ROADMAP.md`. Facts already present in the current docs were not duplicated. The archive directory was then deleted.

| Phase | Scope | Outcome and durable facts |
|---|---|---|
| 1 | Foundation | PostgreSQL 17 + Flyway only, 11 module schemas, health endpoint, fail-fast DB config, global error shape, dev/prod exposure split, CI. Decisions D-01–D-10 (ARCHITECTURE §Decisions). Local `.env` files are never committed. Windows JVM timezone workaround is documented in ARCHITECTURE. |
| 2 | Multi-tenant foundation | V1–V6: tenant/users/status history, IAM roles/permissions, platform users/settings, forced RLS on tenant tables, restricted `vrevium_runtime` role, `PlatformAdminSeedGuard`, registration `POST /api/v1/auth/register` (201/409 `TENANT_SLUG_TAKEN`/400). Password policy 12–72 chars with letter, number and symbol. Decisions D-11–D-14. |
| 3 | Authentication and authorization | V7–V8: auth tables, four `SECURITY DEFINER` lookup functions owned by `NOLOGIN BYPASSRLS` role `vrevium_auth_lookup`, `AUTH_*` permissions. HS256 15-minute access token, 7-day rotating refresh cookie (`HttpOnly; SameSite=Strict; Path=/api/v1/auth`), refresh theft revocation, email-keyed lockout (5 failures/15 min → 30 min, 423), email verification 24 h, reset 60 min, platform admin password bootstrap. Decisions D-15–D-20. Limitations: platform admins have no refresh token; login email was globally unique (now enforced by V79); tenant delete is not implemented; access-token revocation is bounded by the 15-minute lifetime. |
| 4 | Organization and Core HR | V9–V12: organization profile and masters, employees, addresses, contacts, documents, RLS and 17 permission seeds. `org` and `emp` modules, generated codes `PREFIX-NNNN` under `SELECT … FOR UPDATE`, joining-date lookahead default 30 days, field-level privacy, parent-cycle guards, `400 IN_USE_BY_EMPLOYEES` reference guard, platform admin rejected from tenant endpoints (403). Decisions D-21–D-25. Limitations: documents store metadata only; sensitive identifiers were excluded in Phase 4 (added encrypted in Phase 12); no sample master data. |
| 4.5 | Core HR hardening | V13: append-only `emp_employee_history` with composite tenant FK, JSONB snapshots, trigger rejecting UPDATE/DELETE; Indian mobile CHECK on `contact_number`; `EmployeeHistoryRecorder` writes in the employee transaction; `GET /api/v1/employees/{id}/history` uses the detail read authorities and object checks. Decision D-26. `change_reason` is reserved and currently null; contact-number violations surface as a constraint conflict rather than a field error. |
| 5 | Shift management | V14–V16: shift definitions, working days, effective-dated assignments, generated `is_overnight`, GiST overlap exclusion, optional work-location scope, permissions `SHIFT_READ/WRITE`, `SHIFT_ASSIGNMENT_READ/WRITE`, `SHIFT_SELF_READ`. Error codes `409 CODE_ALREADY_EXISTS`, `409 SHIFT_IN_USE`, `409 SHIFT_ASSIGNMENT_OVERLAP`, `404 WORK_LOCATION_NOT_FOUND`, `400 WORK_LOCATION_INACTIVE`, `400 WORK_LOCATION_MISMATCH`; `GET .../current` returns 204 when none; `app.shift.auto-close-previous-on-reassign` defaults true. Decisions D-27–D-32. Limitations: shifts are not versioned; one-location-or-all scoping; no bulk roster planning. |
| 6 | Attendance management | V17–V20: policy, holidays, records, append-only history, regularizations incl. `CANCELLED` (V20), manual period locks; 13 attendance permissions. Server-timed check-in/out, D-33 overnight derivation, status matrix, monthly summary, `AttendanceAccessGuard` with 50-level reporting chain. Decisions D-33–D-38. Limitations: one session per day; presence statuses require check-in; no overtime/payroll (overtime came in Phase 13); period locks are manual. |
| 7 | Leave management | V21–V23: types, effective-dated policies, requests, balances cache, append-only ledger and approvals, GiST request-overlap constraint, 13 permissions plus reused `LEAVE_REQUEST_APPROVE`, attendance-history extension `LEAVE_APPROVED`/`LEAVE_CANCELLED`. Cross-year requests rejected (`400 LEAVE_CROSS_YEAR_NOT_ALLOWED`); approval recomputes working days, re-checks balance, writes ledger/balance/`ON_LEAVE`/history in one transaction; initialization reconciles cache from ledger. Decisions D-39–D-47. Limitations at delivery: single approval stage, no accrual/carry-forward execution, no comp-off, no approved-leave revoke, no leave email notifications; Phase 13 added multi-stage workflows, carry-forward, encashment and comp-off. |
| 8 | Dashboards and final integration | Four read-only dashboards (`/dashboard/admin`, `/manager`, `/employee`, `/platform`) with role-to-endpoint matching (403 on mismatch), section-level null gating, recursive team CTE (depth cap 50), 20-event recent activity, 404 `{"canLink":false}` for unlinked accounts, tenant-date calendar and overnight `todayShift` (D-53), constant query counts asserted with Hibernate statistics. No migration or permission. Decisions D-48–D-53. |
| 9 | Security and production readiness | V24–V27: append-only `audit_events` with dual tenant/platform RLS (`app.is_platform_admin` flag in V27), employee `tenant_user_id` link, `sys_job_runs`, `att_policies.auto_absent_window_hours`, `lev_leave_policies.last_accrual_run_at`, permission seeds `AUDIT_LOG_READ`, `EMPLOYEE_PROVISION_USER`, `EMPLOYEE_SELF_PROFILE_WRITE`, `SCHEDULER_JOB_RUN`. Audit in the business transaction with PII filtering, tenant/platform audit APIs, employee provision/deprovision and onboarding, auto-absent and leave-accrual jobs, manual scheduler trigger, SMTP/TLS, security headers and rate limits, correlation ids, Prometheus metrics, backup/restore scripts. API errors: `EMPLOYEE_ALREADY_PROVISIONED`, `USER_EMAIL_TAKEN`, `EMPLOYEE_NOT_PROVISIONED`, `INVALID_TOKEN`. Decisions D-54–D-62. Limitations: in-memory per-instance rate limiter; scheduler disabled by default; onboarding email not retried; no bootstrap provisioning of managers. |
| 10 A–G | Frontend design and module polish | A: `JsonAuthenticationEntryPoint` 401 envelope with correlation id, unknown job `400 VALIDATION_ERROR`, login attempts hashed (V28 `email_hash`, HMAC key derived from `JWT_SECRET`, 90-day retention), prod metrics on loopback `127.0.0.1:9090` with `app.security.metrics-public=true`, root `.env.example` pointer. B: dashboard contract fields reconciled (`terminatedEmployees`, `lateDays`, `earlyDepartures`, abstract nullable `PendingTeamApprovals`, `inactiveTenants`, README §16 deviations recorded). C: 15 UI primitives under `components/ui`, permission-filtered shell groups (Mine/People/Time/Organization/Platform/System), accessible drawer/breadcrumbs/skip link, persisted collapse (`vrevium.sidebar.collapsed`), `window.confirm` replaced by `ConfirmDialog`, single `StatusBadge`. D: dashboard v2 fields (`setupProgress`, `attendanceTrend`, `leaveByType`, manager `today`, platform `suspendedTenants`), dependency-free CSS-bar charts, setup checklist (tenant-scoped `localStorage`), `DashboardCards.tsx` removed. E: allow-listed sorting (`AllowedSort`), searchable `EmployeePicker` (250 ms debounce, 20 results), RHF+Zod on module forms, URL-synced tabs on employee/shift detail, single attendance fetch, Operations page read model + manual trigger, GAP-014 no manager-provisioning UI. F: OpenAPI snapshot `docs/audit/openapi.json` + contract gate (`scripts/check-openapi-contract.sh`), 366-day cap `400 ATTENDANCE_RANGE_TOO_LARGE`, V29 leave-type index, RUNNING job row + `SCHEDULER_JOB_TRIGGERED` committed before dispatch, migration reversal policy, startup profile assertion (SEC-005), route-level `React.lazy` (34 page entries, one Suspense boundary). G: `AUDIT_RETENTION` job + V30 trigger purge path, backup→restore drill transcript, `CHANGELOG.md`, `RELEASE_CHECKLIST.md`, scheduler stays disabled at 1.0.0 (D-64). Known gaps recorded: no automated axe run; rollback rehearsal documented but not run end to end; restore drill ran on local disposable PostgreSQL 17, not staging; frontend budget is gzip-based (<300 kB; raw initial chunk 613.60 kB at the time); audit retention does not purge platform rows; screenshots by route family rather than per route. Decisions D-63–D-64 added to ARCHITECTURE §Decisions (63–64). |
| 11 | Global foundation | V31–V40.1: platform-owned global masters (geography 249 countries/36 Indian states/67 cities, locale masters, 5 code sets, HR/time masters, subscription catalogue 4 plans/5 features, notification 5 templates/4 channels, workflow 3 templates/4 steps) with no `tenant_id`/RLS and PLATFORM_ADMIN-only writes; tenant subscriptions/usage RLS-protected; V40 backfills TRIAL/FREE subscriptions and currency; V40.1 adds SELECT-only platform RLS policies for billing aggregation. Registration provisions a trial subscription in the same transaction. Tenant reads use `/api/v1/platform/*`; subscription/usage use `TENANT_SETTINGS_MANAGE`; employees/branches meters refresh from live counts, other meters report stored values (`API_CALLS_PER_MONTH` awaits request instrumentation). Limitations: states/cities cannot move parents; masters are deactivated, not deleted. |
| 12 | Org and Core HR depth | V41–V55.1: divisions, teams/members, job grades, cost centers, positions, org chart materialized view (no RLS on MV, explicit `tenant_id` filter, `SECURITY DEFINER` refresh), employee 360° records (education/family, bank accounts, statutory IDs, append-only lifecycle, exit process/clearance); envelope encryption (AES-256-GCM, per-tenant DEK wrapped by `APP_ENCRYPTION_MASTER_KEY`, AAD `tenantId|employeeId|fieldName`); mask-only API responses and read-audit events; V55 idempotent backfill; V55.1 audit-action allow-list extension. Permissions `ORG_DIVISION/TEAM/JOB_GRADE/COST_CENTER/POSITION_READ/WRITE`, `ORG_CHART_READ`, `EMPLOYEE_FAMILY/BANK/STATUTORY/LIFECYCLE_READ`; bank/statutory read only to `TENANT_ADMIN`/`HR_ADMIN`. Limitations: org chart is a static CSS tree (no pan/zoom/export); bank numbers are never prefilled. |
| 13 | Advanced time and leave | V56–V70: overtime policies/entries, missing punches, comp-off settings, encashment, multi-stage approval workflows/stages, maternity/paternity policies, shift rotation/swap, department-scoped shifts. Leave workflow engine: parallel stages share `stageOrder`; server-resolved `MANAGER`/`SKIP_LEVEL`/`HR`/`DESIGNATION`/`USER_GROUP`; lazy escalation; ledger and `ON_LEAVE` only after the final mandatory stage; early HR action rejected `403 LEAVE_STAGE_NOT_ASSIGNED`; custom roles need `LEAVE_REQUEST_OVERRIDE` (V83). Scheduler jobs `LEAVE_CARRY_FORWARD`, `OVERTIME_CALCULATION`, `MISSING_PUNCH_DETECTION` with cron env vars `SCHEDULER_*_CRON`. Shift resolution order: approved swap, rotation, plain assignment. V70 idempotent backfill and `SHIFT_SWAP_CREATE`/`SHIFT_SWAP_REVIEW`. Flyway placeholder syntax is `#{...}` (RCA: Spring `${...}` collision); `spring.flyway.placeholders.runtimePassword` supplies the runtime password; launchers strip CR and pre-flight `vrevium_runtime` login; reset local volume only on Flyway checksum/history mismatch. Limitations: payroll, biometric ingestion, workflow drag-and-drop, per-accrual expiry scheduler are out of scope. |
| 14 | Global master synchronization | V72–V74: Pattern A copy-with-provenance (`org_employment_types.sys_employment_type_id`, `lev_leave_types.sys_leave_category_id`) and Pattern B live references/FKs (gender, marital status, document categories, punch types, profile geography, currency/timezone/date format). Provisioning seeds employment types, leave types and starter policies for `seed_default_policy` categories in the registration transaction; `app.master.seed.enabled=false` disables seeding (test profile disables it; TC-GF-01 opts in). Import and platform broadcast are additive and idempotent; broadcast runs per-tenant transactions and reports failures. Pattern B validation fails closed (`400 VALIDATION_ERROR`); timezone accepts a valid IANA zone. Notification resolver falls back to locale `en`. Limitations: broadcast does not repair an existing tenant row with different content; geography ids initially covered the org profile only (Phase 15 adds branch/location). |
| 15 | Finalization and CI | V75–V77: tenant notification overrides (copy-on-write, empty field inherits platform, inactive override falls back; `TENANT_NOTIFICATION_READ/WRITE` granted to `TENANT_ADMIN`), branch/work-location geography (nullable country/state/city ids, chain validation, exact-match idempotent backfill), auth template seeds (`EMAIL_VERIFICATION`, `PASSWORD_RESET`, `EMPLOYEE_ONBOARDING`). Code-set read endpoint `/reference/code-sets/{codeSetCode}` (read-only, uncached) with frontend fallback. Statutory provision check MATERNITY 182 days/PATERNITY 15 days. Legacy `gender` and `document_type` columns remain for compatibility. Playwright CI workflow `.github/workflows/e2e.yml` (PR + manual, PostgreSQL 17, Java 21, backend, Vite, `RATE_LIMIT_ENABLED=false`, uploads report/logs). Limitations: geography backfill exact-match only; locale variants remain platform-owned; large-tenant broadcast jobs out of scope. |
| 16 | Admin experience and RBAC UI | Admin employee auto-provisioned in the registration transaction after the role assignment (name split, official email, joining date = registration date, ACTIVE, `tenant_user_id` linked, `VRE-0001`, system-actor `EMPLOYEE_CREATED`; request-bound validation skipped; existing email linked). Read-only RBAC APIs `GET /tenant/roles` and `GET /tenant/roles/{roleCode}/permissions` require `TENANT_SETTINGS_MANAGE` or `TENANT_USER_MANAGE`, fixed order `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`, `EMPLOYEE`, 404 for unknown/platform roles. V78 makes `TENANT_ADMIN` the highest-privilege tenant role (85 permissions vs 80/41/23). Frontend `/dashboard/settings/roles` with permission drawer grouped by module; My Profile linking guidance. OpenAPI contract script uses a here-string to avoid SIGPIPE false negatives. Limitations: role assignment promote/demote is not in the API; admin employee starts without team/department/designation/employment type/work location. |
| Stabilization | S0–S4 (2026-12-17) | See `audit/PROJECT_AUDIT.md`, `audit/IMPLEMENTATION_PLAN.md`, and `audit/STABILIZATION_STATUS.md`. V82 removes the committed platform admin credential; V83 adds `LEAVE_REQUEST_OVERRIDE`; demo seeding is opt-in with `DEMO_ADMIN_PASSWORD`; rate limiting keys on socket peer plus trusted proxies; leave override/stage checks; company expected days; insert-only attendance seeding with transactional audit; partial regularization conflict rejection; `upcomingLeaveDays`; team lead membership; duplicate-email pre-check; year-safe demo pending stories; persona journeys; docs/chunks/date picker. PA-13 and PA-15 remain deferred for owner decision. |

QA sign-off (Phase 10-G, 2026-12-08) verified all 78 in-scope Phase 10 findings and recorded residual items: 16 detail/form pages with local error copy (two later upgraded), 42 literal primary-button class sites, no automated axe run, no CI-gated Playwright at that time (the e2e workflow arrived in Phase 15), restore drill not on staging, scheduler disabled. These are history; `PROJECT_AUDIT.md` and `STABILIZATION_STATUS.md` are current.

## 4. Backend modules

`tenant`, `auth`, `security`, `platform`, `org`, `emp`, `shift`, `att`, `lev`, `dashboard`, `audit`, `scheduler`, `observability`, `common`, `exception`, `config`.

## 5. Next phases

| Phase | Goal | Status |
|---|---|---|
| S0 | Green, enforced quality gate | Complete |
| S1 | Close security findings | Complete; PA-15 owner actions deferred |
| S2 | Correct attendance and demo data | Complete |
| S3 | Verify all personas | Complete locally; staging scheduler run not verified |
| S4 | Supported dependencies and polish | PA-14/16/17 complete; PA-13 deferred pending owner decision |

Detail and acceptance criteria: [`audit/IMPLEMENTATION_PLAN.md`](audit/IMPLEMENTATION_PLAN.md).
