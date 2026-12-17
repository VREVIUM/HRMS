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

Statuses and test counts are as reported at the time by each phase report (archived under `docs/archive/phases/`). They are history, not current verification.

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

**Stabilization (2026-12-17, `stabilize/2026-12-17`).** S0: fixed frontend bootstrap tests (PA-04), re-enabled PR CI (PA-05), made working-day tests date-safe (PA-19). S1: `V82` disables the committed platform-admin credential and `PlatformAdminPasswordBootstrap` syncs from environment (PA-01); demo seeding is opt-in with password from environment (PA-02); rate limiting uses socket peer and trusted proxies only (PA-03); leave reject enforces stage assignment (PA-08); `V83` adds explicit `LEAVE_REQUEST_OVERRIDE` (PA-09). S2: company expected days use working calendar and joining dates (PA-06); demo seeder inserts only missing attendance rows and writes baseline audit in the tenant transaction (PA-07, PA-20); conflicting partial regularization rejects (PA-10); upcoming leave is reported separately (PA-11); team leads become members in the same transaction (PA-12); `beforeMigrate.sql` pre-checks duplicate emails before `V79` (PA-18); demo pending leave stories stay inside the calendar year at year-end (PA-24). S3: persona Playwright journeys for Manager, HR Admin and Employee (PA-21–PA-23 fix stale clean-volume specs); clean-volume demo seed (3 pending stories, idempotent restart) and backup/restore drill verified locally; scheduler integration tests pass, staging scheduler run remains owner/staging verification. S4: docs aligned (PA-14), vendor chunks split (PA-16), leave date picker marks holidays/weekly offs (PA-17), Spring Boot line decision pending owner (PA-13); secrets/dumps/`tmp/` cleanup pending owner (PA-15).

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
