# Phase 4.5 Report — Core HR Hardening

## Status

Branch: `feat/phase-4.5-corehr-hardening`, created from `dev`. Phase 4.5 is
**complete**. It closes the Phase 4 README §21 acceptance gap “Employee history
is retained” with an append-only history table, transactional history writes,
a read-only history endpoint and timeline, one new integration-test class, and
documentation sync. Phase 5 is not started.

`README.md`, `docs/PHASE_1_REPORT.md`, `docs/PHASE_2_REPORT.md`,
`docs/PHASE_3_REPORT.md`, `docs/PHASE_4_REPORT.md`, and migrations V1–V12 are
unchanged.

## Delivered

### Database (V13)

- **V13** `emp_history_and_contact_check.sql`
  - `vrmhr_emp.emp_employee_history` with `tenant_id`, `employee_id`,
    `change_type`, `old_value` JSONB, `new_value` JSONB, `effective_from`,
    `changed_by`, and `change_reason`, plus append-only `created_by`,
    `created_at`, `row_version`, and `remarks`.
  - Composite tenant foreign key `(tenant_id, employee_id)` to
    `emp_employees`, so history cannot reference another tenant's employee.
  - `change_type` CHECK restricted to `EMPLOYMENT_STATUS`, `DEPARTMENT`,
    `DESIGNATION`, `REPORTING_MANAGER`, `WORK_LOCATION`, and
    `EMPLOYMENT_TYPE`.
  - `ENABLE` + `FORCE ROW LEVEL SECURITY` with the standard tenant policy.
  - Tenant-leading indexes on
    `(tenant_id, employee_id, effective_from DESC, employee_history_id)` and
    `(tenant_id, change_type, effective_from DESC)`.
  - `BEFORE UPDATE OR DELETE` trigger
    `trg_emp_employee_history_append_only` that raises unconditionally.
  - `ck_emp_employees_contact_number` CHECK requiring an Indian mobile number
    (optional `+91`, `0091`, or `0` prefix; ten digits starting 6–9; optional
    single space or hyphen separators).

### Backend

- `EmployeeHistory` entity and `EmployeeHistoryRepository`.
- `EmployeeHistoryRecorder` snapshots the employee before an update and writes
  one history row per changed field. Values are JSONB snapshots containing the
  id and display name at the time of the change.
- `EmployeeService` invokes the recorder inside the existing tenant transaction
  for both `PUT /api/v1/employees/{id}` and
  `PATCH /api/v1/employees/{id}/status`. A history failure rolls back the
  employee update.
- `GET /api/v1/employees/{id}/history` returns the timeline in ascending
  `effectiveFrom` order. It uses `EMPLOYEE_READ`, `EMPLOYEE_READ_SELF`, or
  `EMPLOYEE_READ_TEAM` and the same object-level self/team check as employee
  detail. Cross-tenant or unreadable IDs return the same `404` / `403` behavior
  as detail.

### Frontend

- Employee detail now has `Overview` and `History` tabs. Overview preserves the
  existing profile and subresource behavior; History is a read-only timeline
  with change type, old → new value, effective timestamp, and actor.
- History loading, empty, and error states are handled. No new UI libraries
  were added.
- `fetchEmployeeHistory` and `EmployeeHistoryEntry` types added.

### Tests and CI

- One new backend integration-test class: `EmployeeHistoryIT`.
  - status change row with old/new status values;
  - department change row with old/new names;
  - reporting-manager change row;
  - tenant isolation (`404` for another tenant);
  - append-only trigger rejects both `UPDATE` and `DELETE`.
- Existing employee detail Vitest coverage now also verifies the read-only
  history tab. No CI workflow changes were required.

## Verification

| Check | Command | Result |
|-------|---------|--------|
| Flyway migrations | Integration-test startup on `postgres:17` | 13 migrations validated and applied to `v13` (PostgreSQL 17.12) |
| New integration test | `mvn -q -Dtest=EmployeeHistoryIT test` | 2 tests, 0 failures, 0 errors, 0 skipped |
| Full backend tests | `mvn -q test` | 31 tests across 7 classes, 0 failures, 0 errors, 0 skipped |
| Frontend type-check | `npx tsc --noEmit` | Pass |
| Frontend lint | `npm run lint` | Pass |
| Frontend tests | `npm test` | 12 files, 47 tests passed |
| Frontend build | `npm run build` | Pass (`tsc -b` + Vite production build) |
| Protected docs | `git diff --name-only -- README.md docs/PHASE_1_REPORT.md docs/PHASE_2_REPORT.md docs/PHASE_3_REPORT.md docs/PHASE_4_REPORT.md` | No changes |
| V1–V12 migrations | `git status --short -- backend/src/main/resources/db/migration` | Only V13 is new; V1–V12 unchanged |

## Decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| D-26 | Employee history is append-only, one row per changed employment field, written in the same transaction as the employee update, with JSONB snapshots and a database trigger rejecting `UPDATE`/`DELETE` | Retains an immutable timeline without weakening tenant RLS or relying on application discipline alone |

## Known Limitations / Carry-over

- History covers status, department, designation, reporting manager, work
  location, and employment type. Other profile fields are not part of the
  Phase 4.5 retention scope.
- `change_reason` is reserved in the schema but the current PUT/status payloads
  do not collect a reason, so rows store `null`.
- `changed_by` stores the tenant-user id; there is no user-directory join in the
  timeline yet.
- Contact-number validation is enforced by the V13 database CHECK. The existing
  API does not add a field-level error for invalid numbers, so an invalid value
  surfaces as a constraint conflict rather than `400 VALIDATION_ERROR`.

## Next Phase

Phase 5 is not started. No Phase 5 code, migrations, or documentation were
added.
