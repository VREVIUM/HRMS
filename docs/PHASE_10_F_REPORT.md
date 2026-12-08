# Phase 10-F — Hardening

| Field | Value |
|---|---|
| Date | 2026-12-08 |
| Branch | `feat/frontend-design-overhaul` |
| Scope | API-005, BE-006, DB-002, DB-003, DB-004, SEC-003, SEC-005, FE-009 |
| Commit | `fix(hardening): close API-005, BE-006, DB-002, DB-003, DB-004, SEC-003, SEC-005, FE-009 — phase F` |
| Predecessor | Phase 10-E — Module polish (`a6b1871`) |

Phase F makes the polished product cheaper to operate: the API contract is now a
checked-in artifact with a CI diff gate, the attendance summary can no longer be
asked for a multi-year span, the leave-type filter has an index verified by
`EXPLAIN`, the manual scheduler trigger records its run row before dispatch,
production hardening fails fast when the profile is wrong, the rate-limiter's
single-instance limit is a documented deployment gate, migration reversal is a
written expand/contract policy, and the frontend ships per-route chunks.

The plan's Phase F workstream also lists GAP-012 (audit retention) and GAP-013
(scheduler enablement after a restore drill). They are **not** part of this
execution and carry into Phase G, together with the 10k-employee query-count IT
and the executed restore transcript; the scheduler remains disabled.

## Outcome

| ID | Change | Verification |
|---|---|---|
| API-005 | `docs/audit/openapi.json` committed; export/compare IT; CI contract gate | `OpenApiContractIT` (export + compare), `scripts/check-openapi-contract.sh`, CI job `openapi-contract` |
| BE-006 | 366-day span cap with `400 ATTENDANCE_RANGE_TOO_LARGE` | `AttendanceHrIT.summaryRejectsASpanLongerThan366Days` |
| DB-002 | Expand/contract reversal policy | `OPERATIONS.md` "Migration reversal"; `DEPLOYMENT.md` links |
| DB-003 | V29 `(tenant_id, leave_type_id, start_date DESC)` index | `EXPLAIN (ANALYZE, BUFFERS)` on 200k seeded rows |
| DB-004 | RUNNING job-run row committed with the trigger audit event | `SchedulerTenantIsolationIT.manualTriggerCommitsTheRunningRowWithItsAuditEvent`; existing isolation count |
| SEC-003 | Single-instance limitation documented and gated in the deploy checklist | `SECURITY.md`, `DEPLOYMENT.md`, `OPERATIONS.md` |
| SEC-005 | Fail-fast assertion for prod-only flags under a non-prod profile | `StartupConfigValidatorTest` (4 tests) |
| FE-009 | Route-level `React.lazy` + `Suspense` skeleton | Build output: initial chunk 613.60 kB / 188.67 kB gzip |

## API-005 — OpenAPI contract snapshot

`backend/src/test/java/com/vrevium/hris/config/OpenApiContractIT.java` boots the
application on a random port with a Testcontainers PostgreSQL, fetches
`/v3/api-docs`, and normalises the document before comparing it to
`docs/audit/openapi.json`:

- object keys are sorted recursively, so diffs depend only on the contract;
- the `servers` block is removed — springdoc derives it from the random test
  port, and the deployment URL is environment configuration;
- line endings are LF on every platform (Jackson's pretty-printer otherwise
  uses the OS separator).

The committed baseline is OpenAPI **3.1.0** with **93 paths** and **121
schemas** (211 KB). A normal `mvn test` fails when the generated document differs
from the baseline, so a contract change cannot land silently.

`scripts/check-openapi-contract.sh` is the CI gate:

1. regenerates the snapshot with `-Dopenapi.snapshot.write=true`;
2. fails if the file is missing or untracked;
3. if the regenerated file differs from the committed one, requires
   `docs/API_DESIGN.md` in the same change (working-tree diff plus
   `${OPENAPI_BASE_REF}...HEAD`), otherwise fails with instructions.

The workflow job `openapi-contract` runs the script with `fetch-depth: 0` and
`OPENAPI_BASE_REF=origin/<base branch>`. Locally:

```bash
scripts/check-openapi-contract.sh
# regenerate only:
cd backend && mvn -Dopenapi.snapshot.write=true -Dtest=OpenApiContractIT test
```

## BE-006 — Attendance range cap

`AttendanceValidation.validateRange` already bounded ranges to 366 days, but it
returned the generic `VALIDATION_ERROR` and had no test on the summary path. It
now exposes `MAX_RANGE_DAYS = 366` and throws
`400 ATTENDANCE_RANGE_TOO_LARGE` when the span is longer. The cap applies to
every caller (record list, summary, calculations, holiday range), including the
defaulted path where `to` is omitted: `GET /attendance/summary?from=2000-01-01`
used to walk 26 years day by day.

```java
if (ChronoUnit.DAYS.between(from, to) > MAX_RANGE_DAYS) {
    throw new BusinessException(HttpStatus.BAD_REQUEST, "ATTENDANCE_RANGE_TOO_LARGE",
            "Attendance ranges are limited to " + MAX_RANGE_DAYS + " days");
}
```

`AttendanceHrIT.summaryRejectsASpanLongerThan366Days` asserts the status and
code; the pre-existing reversed-range test still asserts `VALIDATION_ERROR`.

## DB-003 — Leave-type index

Migration `V29__add_leave_type_start_index_to_leave_requests.sql`:

```sql
CREATE INDEX ix_lev_leave_requests_tenant_type_start
    ON vrmhr_lev.lev_leave_requests (tenant_id, leave_type_id, start_date DESC);
```

Verified against a scratch PostgreSQL 17 database seeded with **200,000** leave
requests (50 tenants × 10 types, 4,000 rows per tenant, 400 per type) and the
V22 indexes in place. The query mirrors `searchTenant` with the API's default
`applied_at DESC` sort and page size 20:

```sql
SELECT * FROM vrmhr_lev.lev_leave_requests
WHERE is_deleted = false
  AND tenant_id = '00000000-0000-0000-0000-000000000007'
  AND leave_type_id = '20000000-0000-0000-0000-000000000003'
  AND start_date <= DATE '2025-06-30'
ORDER BY applied_at DESC
LIMIT 20;
```

Before V29:

```text
Limit  (cost=3483.23..3483.28 rows=20) (actual time=2.704..2.707 rows=20)
  ->  Sort  (Sort Key: applied_at DESC)
        ->  Bitmap Heap Scan on lev_leave_requests  (actual time=0.631..2.661 rows=296)
              Recheck Cond: (tenant_id = ...)
              Filter: ((NOT is_deleted) AND (start_date <= ...) AND (leave_type_id = ...))
              Rows Removed by Filter: 3704
              Heap Blocks: exact=3174
              ->  Bitmap Index Scan on ix_lev_leave_requests_tenant_status_applied
                    Index Cond: (tenant_id = ...)
Execution Time: 2.730 ms
```

After V29:

```text
Limit  (cost=916.02..916.07 rows=20) (actual time=0.598..0.601 rows=20)
  ->  Sort  (Sort Key: applied_at DESC)
        ->  Bitmap Heap Scan on lev_leave_requests  (actual time=0.087..0.565 rows=296)
              Recheck Cond: ((tenant_id = ...) AND (leave_type_id = ...) AND (start_date <= ...))
              Filter: (NOT is_deleted)
              Heap Blocks: exact=296
              ->  Bitmap Index Scan on ix_lev_leave_requests_tenant_type_start
                    Index Cond: ((tenant_id = ...) AND (leave_type_id = ...) AND (start_date <= ...))
Execution Time: 0.621 ms
```

The tenant scan reads **3,183** buffers and rejects 3,704 rows by filter; the
index plan reads **296** buffers and touches only matching rows — 2.73 ms →
0.62 ms. No sequential scan remains for the leave-type filter.

V29 uses a plain `CREATE INDEX` because the table is small today and Flyway runs
each migration in a transaction. `OPERATIONS.md` records the escalation path
for a large table: build the index with `CREATE INDEX CONCURRENTLY` in a change
window and keep the forward migration for new environments.

## DB-004 — Job-run row before dispatch

`SchedulerController.run` now creates the `sys_job_runs` row and records the
`SCHEDULER_JOB_TRIGGERED` audit event in **one** tenant transaction:

```java
UUID jobRunId = transactionCallback.executeInTenant(tenantId, () -> {
    JobRun run = jobRunRepository.saveAndFlush(
            new JobRun(tenantId, normalized, JobRun.SYSTEM_ACTOR));
    auditService.record("SCHEDULER_JOB_TRIGGERED", "JOB_RUN", run.getJobRunId(),
            Map.of("jobName", normalized, "jobRunId", run.getJobRunId().toString()));
    return run.getJobRunId();
});
return runner.runForTenant(tenantId, normalized, jobRunId);
```

`TenantJobRunner` gained `runForTenant(tenantId, jobName, jobRunId)` and
completes that row instead of inserting another; the scheduled path passes
`null` and keeps creating its own row. An attempt abandoned between commit and
dispatch stays visible as `RUNNING`, and the audit event identifies the same
run. `SchedulerTenantIsolationIT.manualTriggerCommitsTheRunningRowWithItsAuditEvent`
asserts exactly one row for the tenant, `COMPLETED` with a `finished_at`, and an
audit event whose `entityId` equals the row's `job_run_id`. The existing
isolation test still expects exactly one run for the caller's tenant and none
for the other.

## SEC-005 — Profile dependency fails fast

`StartupConfigValidator.assertProfileMatchesHardening` runs with the other
startup checks:

- active profile is `prod`: accepted; warns when `server.ssl.enabled` or
  `app.auth.refresh-cookie-secure` is false (TLS may terminate at the proxy);
- any other profile with either flag true: startup fails with an actionable
  message naming the active profiles and the required `SPRING_PROFILES_ACTIVE=prod`.

`StartupConfigValidatorTest` covers both failure modes and both accepted cases.
`DEPLOYMENT.md` now states the assertion exists instead of promising it.

## SEC-003 — Rate limiter is per instance

`SECURITY.md` gains a "Deployment limitation (SEC-003)" subsection: the
in-memory limits (10/min login, 5/5 min forgot-password, 3/hour registration)
are per instance, horizontal scaling multiplies the per-IP allowance, and any
multi-instance deployment must add an equivalent edge/shared limiter before the
second instance receives traffic. `DEPLOYMENT.md` adds the corresponding
first-run checklist item, and `OPERATIONS.md` points at it. The in-memory
limiter remains a floor.

## DB-002 — Migration reversal policy

`OPERATIONS.md` gains a "Migration reversal" section: Flyway Community is
forward-only, so the policy is expand → backfill → switch → contract with a
compensating migration, never an undo script. It includes the checklist before
a destructive migration (previous release no longer reads the object, verified
backup + restore drill, staging rehearsal against a restored dump, attached
transcript, previous JAR available), batching guidance, the concurrent-index
escalation path, and the restore-as-last-resort warning. `DEPLOYMENT.md`
links to it from Migrations and Rollback.

## FE-009 — Route-level code splitting

`frontend/src/routes/index.tsx` now declares 34 lazy page entries through a
typed `lazyPage(loader, exportName)` helper. Every dashboard module page —
dashboards, health, employees, organization, shifts, attendance, leave,
platform, audit and operations — is a separate chunk. A single `<Suspense>`
boundary in `DashboardLayout` wraps the outlet (`SkeletonPage`: header lines,
four stat cards, a table skeleton), so the shell, sidebar and header stay
mounted while a route chunk loads. Auth pages stay eager so login has no extra
round-trip.

Build results (`npm run build`, Vite 8 / Rolldown):

| Metric | Before | After |
|---|---:|---:|
| Initial `index` chunk (raw) | 864.53 kB | **613.60 kB** |
| Initial `index` chunk (gzip) | 236.73 kB | **188.67 kB** |
| JS chunk files | 1 | 55 (34 lazy pages + shared) |

The gzip figure is the budget the plan defines for this item (< 300 kB gzip) and
is 29 % smaller than before. The raw figure is still above 300 kB because React
19, React Router, TanStack Query and Axios are required by the shell itself;
delaying any of them would only move bytes between chunks, not remove them.

## Verification gate

| Check | Command | Result |
|---|---|---|
| Backend suite | `mvn test` | **249 tests, 0 failures, 0 errors, 0 skipped** — `BUILD SUCCESS` |
| TypeScript | `npm run build` (`tsc -b` + Vite) | pass |
| Lint | `npm run lint` | **0 warnings, 0 errors** (180 files) |
| Frontend tests | `npm test` | **210 passed / 50 files** |
| Production build | `npm run build` | pass — initial 613.60 kB / 188.67 kB gzip |
| OpenAPI snapshot | `OpenApiContractIT` (compare mode) | pass against committed `docs/audit/openapi.json` |
| Contract gate script | `scripts/check-openapi-contract.sh` | exits 0 with an unchanged snapshot |
| Design-contract spot check | `grep -c "bg-white rounded-xl" frontend/src` | 0 |

The backend suite includes the new `OpenApiContractIT`,
`StartupConfigValidatorTest`, the attendance span-cap test and the scheduler
run-row test. Logs: `/tmp/phase10f-mvn2.log` (full suite),
`/tmp/openapi-check2.log` (snapshot comparison).

## Decisions and deviations

1. **Phase F completion scope.** The executed IDs are the eight listed in the
   brief. GAP-012 (audit retention job), GAP-013 (scheduler enablement after a
   restore drill), the 10k-employee dashboard query-count IT and the executed
   restore transcript are carried into Phase G and recorded in
   `IMPLEMENTATION_PLAN.md`. `SCHEDULER_ENABLED` stays explicitly `false`.
2. **OpenAPI snapshot excludes `servers`.** The test port is random; keeping
   the block would make the snapshot unstable without guarding anything. The
   document is otherwise unmodified.
3. **BE-006 was partially present.** The audit text said `validateRange` only
   checked ordering; the code already capped at 366 days but returned
   `VALIDATION_ERROR` and was untested. Phase F adds the stable error code and
   the regression test rather than duplicating the cap.
4. **V29 is a plain `CREATE INDEX`.** Flyway runs migrations in a transaction,
   so `CONCURRENTLY` is not available in-band. The table is small today; the
   large-table escalation is documented instead of adding a migration that
   would fail on a fresh install.
5. **DB-004 keeps `created_by` as the system actor.** The row is created in the
   caller's tenant transaction, but job execution is system work; the human
   actor is in the audit event.

## Files changed

Backend:

- `att/validation/AttendanceValidation.java` — range code and constant.
- `config/StartupConfigValidator.java` — SEC-005 assertion.
- `scheduler/controller/SchedulerController.java` — DB-004 run row.
- `scheduler/service/TenantJobRunner.java` — reuse an existing run id.
- `scheduler/entity/JobRun.java` — shared `SYSTEM_ACTOR`.
- `db/migration/V29__add_leave_type_start_index_to_leave_requests.sql`.
- Tests: `AttendanceHrIT`, `StartupConfigValidatorTest`, `OpenApiContractIT`,
  `SchedulerTenantIsolationIT`.

Frontend:

- `routes/index.tsx` — 34 lazy page entries.
- `layouts/DashboardLayout.tsx` — `Suspense` boundary.
- `components/ui/Skeleton.tsx` — `SkeletonPage`.

Docs and CI:

- `docs/audit/openapi.json` (new baseline), `docs/API_DESIGN.md`,
  `docs/SECURITY.md`, `docs/DEPLOYMENT.md`, `docs/OPERATIONS.md`,
  `docs/audit/BUGS_AND_GAPS.md`, `docs/audit/IMPLEMENTATION_PLAN.md`.
- `scripts/check-openapi-contract.sh`, `.github/workflows/ci.yml`.

## Follow-ups for Phase G

- Execute the backup → restore → verify drill and attach the transcript
  (GAP-013); only then decide on `SCHEDULER_ENABLED=true`.
- Audit retention/purge job (GAP-012).
- Dashboard query-count IT on 10k employees (Hibernate statistics).
- Update the snapshot whenever an endpoint changes; the CI gate now requires
  the `API_DESIGN.md` edit in the same change.
