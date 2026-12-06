# Phase 7 Report - Leave Management

## Status

Branch: `feat/phase-7-leave`, based on `dev`. Phase 7 is **complete and
recheck-verified**. It was originally delivered in five commits (`0a88227`,
`a151d10`, `8be9eac`, `6e01033`, `85ec866`); this pass closed the remaining
edge cases and documentation deltas without starting Phase 8.

The final verification run reports **149 backend tests across 24 test classes
(0 skipped, 0 failures, 0 errors)**, including **55 Phase 7 leave tests across
5 classes**, and **122 frontend Vitest tests across 27 files (0 failures)**. The
Playwright Phase 7 leave smoke flow was executed locally against the dev stack
and passed. TypeScript type-check, lint, and the production build pass. The
working tree contains no skip annotations (`@Disabled`) and no encoding damage
in `docs/`.

This recheck pass covered cross-year requests, approval-time working-date
recomputation, balance re-checking at approval, initialization ordering,
decoration-only policy fields, error-code naming, and the missing Phase 7
report.

## Delivered

### Database (V21-V23)

- **V21** `create_leave_types_and_policies.sql`
  - `vrmhr_lev.lev_leave_types` - tenant leave categories with code, name, paid
    flag, description, mandatory common columns, soft delete, and a partial
    unique index on `(tenant_id, leave_type_code) WHERE is_deleted = FALSE`.
  - `vrmhr_lev.lev_leave_policies` - effective-dated entitlement and eligibility
    per type and optional work location: entitlement, accrual frequency,
    carry-forward configuration, maximum consecutive days, half-day and
    negative-balance flags, approval flags, effective range. A partial unique
    index with `NULLS NOT DISTINCT` enforces one active policy per type and
    location scope; policy overlap is also rejected by the service.
- **V22** `create_leave_requests_balances_ledger.sql`
  - `vrmhr_lev.lev_leave_requests` - employee application with inclusive dates,
    half-day shape checks, `total_days > 0`, reason length, request-status state
    matrix, and a GiST exclusion constraint preventing overlapping `PENDING` or
    `APPROVED` requests per employee.
  - `vrmhr_lev.lev_leave_balances` - one yearly cache row per employee, type,
    and year, with the `balance_days = opening + accrued + carried_forward +
    adjusted - used` check.
  - `vrmhr_lev.lev_leave_ledger` - append-only movements (`OPENING`,
    `DEDUCTION`, `ADJUSTMENT`, and the reserved future entry types), a partial
    unique index preventing a second `DEDUCTION` for one request, and a
    `BEFORE UPDATE OR DELETE` trigger that raises unconditionally.
  - `vrmhr_lev.lev_leave_approvals` - append-only approval/rejection/cancel
    trail with the same update/delete trigger.
  - Composite tenant foreign keys to tenants, employees, leave types, work
    locations, requests, and tenant users; tenant-leading indexes.
- **V23** `leave_rls_grants_and_seeds.sql`
  - `ENABLE` + `FORCE ROW LEVEL SECURITY` on all six leave tables with the
    standard tenant policy and matching `WITH CHECK`.
  - Runtime grants for `vrevium_runtime` with `NOBYPASSRLS` preserved.
  - 13 new leave permission seeds plus the reused `LEAVE_REQUEST_APPROVE`.
  - Authorized extension of `att_attendance_history.change_type` with
    `LEAVE_APPROVED` and the reserved `LEAVE_CANCELLED`.
- V1-V20 are unchanged except the authorized V23 attendance-history
  change-type extension.

### Backend

Package `com.vrevium.hris.lev`:

- **Entities and repositories:** `LeaveType`, `LeavePolicy`, `LeaveRequest`,
  `LeaveBalance`, `LeaveLedger`, `LeaveApproval` with insert/read-only
  repositories for the append-only tables.
- **Services:** `LeaveTypeService`, `LeavePolicyService`, `LeaveRequestService`,
  `LeaveBalanceService`, `LeaveWorkingDayService`,
  `LeaveAttendanceSyncService`, and `LeaveAccessGuard` for self, reporting-chain,
  and tenant-wide object scopes.
- **Controllers:** leave types, policies, requests, approvals, cancellation,
  preview, balances, initialization, adjustment, and ledger under
  `/api/v1/leave`.
- **Behavior:**
  - Working dates exclude holidays via the shared `HolidayProvider`, non-working
    days from the effective-dated shift assignment, and the attendance policy
    weekly offs as fallback.
  - Application rejects cross-year ranges, over-long/look-back windows, empty
    working ranges, overlapping requests, attendance stamps, locked periods,
    policy half-day violations, and non-negative balance overdraw.
  - Approval is one tenant transaction: recompute working dates, re-check the
    balance, write the ledger `DEDUCTION`, update the balance cache, write or
    convert `ON_LEAVE` attendance rows with `LEAVE_APPROVED` history, update the
    request total to the approval-time value, mark it `APPROVED`, and append the
    approval row (with a delta note when the total changed).
  - Initialization creates an opening entitlement for uninitialized
    employee/type/year rows, recomputes `balance_days` from the ledger, and
    skips existing rows.

### Frontend

- My Leave (preview, apply, cancel, balances, ledger), Leave Approvals, Leave
  Types, Leave Policies, and Leave Balances pages.
- React Hook Form + Zod validation, loading/empty/error states,
  permission-filtered navigation and routes, and gated initialize/adjust
  actions. No new UI libraries.

### Tests

- 55 backend leave ITs across 5 classes: `LeaveRequestIT` 16,
  `LeaveApprovalIT` 16, `LeaveTypePolicyIT` 10, `LeaveBalanceIT` 9,
  `LeaveRlsIT` 4.
- 25 frontend leave tests across 5 files; 122 frontend tests overall.
- Playwright `frontend/e2e/leave-smoke.spec.ts` @smoke executed locally.

### CI and Docs

- `.github/workflows/ci.yml` runs the backend suite on PostgreSQL 17 and the
  frontend Vitest suite. Playwright remains local-only because it needs a
  running backend, frontend, and the development email-capture endpoint.
- `API_DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `SECURITY.md`,
  `MASTER_ROADMAP.md`, and this report are synced for Phase 7. `README.md` and
  the Phase 1-6 reports are unchanged.

## Recheck Corrections Applied (2026-12-06)

| Item | Correction | Verification |
|------|------------|--------------|
| Cross-year requests | Rejected in `LeaveRequestService.plan` with `400 LEAVE_CROSS_YEAR_NOT_ALLOWED`; D-46 added to architecture, API, database, and roadmap docs | `LeaveRequestIT.crossYearRequestIsRejected` and a live curl 400 transcript |
| Snapshot vs recompute at approval | Approval now resolves working dates again, updates `total_days`, deducts the recomputed value, and records the delta in the approval row | `shiftChangeBetweenApplyAndApproveDeductsRecomputedDays` (3 -> 2) and `shiftChangeMakesDayWorkingIncreasesDeduction` (2 -> 3) |
| Balance re-check at approval | Approval re-checks the current balance inside the deduction transaction; a consumed balance returns `409 LEAVE_INSUFFICIENT_BALANCE` and rolls back | `approvalRechecksBalanceAndRejects` asserts one deduction only and a still-`PENDING` request |
| Initialization ordering | Documented apply -> first approval creates the balance -> initialize skips it; `createBalance` now recomputes the cache from the ledger | `initializeAfterApprovedLeaveReconcilesLedgerCache` asserts opening 12.00, used 1.00, balance 11.00, one `OPENING` row |
| Decoration-only policy fields | `requires_manager_approval` and `requires_hr_final_approval` do not change routing; D-47 added | `requiresManagerApprovalFalseStillRequiresApproval` and `requiresHrFinalApprovalDoesNotAddStage` |
| Error-code naming | Documented `LEAVE_POLICY_NOT_CONFIGURED` (409), `LEAVE_HALF_DAY_INVALID` (400), `LEAVE_BALANCE_ADJUSTMENT_INVALID` (400), `LEAVE_REQUEST_WINDOW` (400), and `LEAVE_CROSS_YEAR_NOT_ALLOWED` (400) with a naming-notes subsection | `API_DESIGN.md` Phase 7 error table and naming notes |
| Playwright smoke | Executed against the dev stack | 1 passed (15.4s), output below |
| Phase 7 report | Created this document | Present in `docs/` and linked from the roadmap |

No RLS policy, exclusion constraint, append-only trigger, or other security
control was weakened to make a test pass. No Phase 8 work was started.

## Verification Table

| Phase 7 Definition of Done | Result | Evidence |
|----------------------------|--------|----------|
| `docs/PHASE_7_REPORT.md` exists with the required sections | Pass | This document |
| Roadmap marks Phase 7 done, records D-39 to D-47, carry-over list, doc index | Pass | `MASTER_ROADMAP.md` Phase 7 section, Decisions Log, Phase 7 Carry-over, Documentation Index |
| `SECURITY.md` has Phase 7 status, permissions, self-approval, append-only, attendance/lock notes | Pass | `SECURITY.md` "Phase 7 Status" and "Leave and Attendance Integration" |
| `DATABASE_DESIGN.md` has the Phase 7 section, tables, RLS classification, append-only exceptions, balance invariant, exclusion constraint | Pass | `DATABASE_DESIGN.md` "Phase 7: Leave Management (Delivered)" |
| `grep -c "## Time Handling" docs/DATABASE_DESIGN.md` returns 1 | Pass | `1` |
| Playwright leave smoke executed and passed | Pass | `1 passed (15.4s)` below |
| Cross-year behavior explicit, tested, documented | Pass | 400 `LEAVE_CROSS_YEAR_NOT_ALLOWED` + D-46 |
| Working-day snapshot vs recompute tested and documented | Pass | Approval-time totals 3 -> 2 and 2 -> 3 with delta in approval remarks |
| Balance re-check at approval rejects with 409 and rolls back | Pass | `approvalRechecksBalanceAndRejects` |
| Initialization after ledger entries recomputes cache from ledger | Pass | `initializeAfterApprovedLeaveReconcilesLedgerCache` |
| Decoration-only policy fields proven by tests | Pass | Two flag tests and D-47 |
| Delivered error codes documented with reasons | Pass | `API_DESIGN.md` Phase 7 error table and naming notes |
| `app.leave.allow-self-approval` documented | Pass | `ARCHITECTURE.md` Leave Flow step 4 and D-40 |
| New cross-year code documented and tested | Pass | API table, D-46, IT and curl transcript |
| `mvn -q -DskipTests=false test` all pass, 0 skipped | Pass | 149 tests, 0 failures, 0 errors, 0 skipped; BUILD SUCCESS |
| `npm test` all pass | Pass | 122 passed (27 files) |
| `npx tsc --noEmit` clean | Pass | No output |
| `npm run lint` clean | Pass | 0 warnings, 0 errors (109 files) |
| `npm run build` succeeds | Pass | Built in 4.73s |
| `grep -rn "@Disabled" backend/src/test` returns nothing | Pass | No matches |
| Grep for mojibake replacement sequences in `docs/` returns nothing | Pass | No matches |
| `README.md`, `PHASE_1`-`6_REPORT.md`, V1-V20 unchanged | Pass | No edits in this pass except the authorized V23 attendance-history extension delivered earlier |
| Working tree clean after commits | Pass | See final commit state |

## Verification Output

### RLS flags on all six leave tables

```text
       relname       | rls_enabled | rls_forced
---------------------+-------------+------------
 lev_leave_approvals | t           | t
 lev_leave_balances  | t           | t
 lev_leave_ledger    | t           | t
 lev_leave_policies  | t           | t
 lev_leave_requests  | t           | t
 lev_leave_types     | t           | t
(6 rows)
```

### Exclusion constraint on `lev_leave_requests`

```text
             conname              |                                                           definition
----------------------------------+----------------------------------------------------------------------------------------------------------------------------------
 ex_lev_leave_requests_no_overlap | EXCLUDE USING gist (tenant_id WITH =, employee_id WITH =, daterange(start_date, end_date, '[]'::text) WITH &&) WHERE ((((request_status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying])::text[])) AND (is_deleted = false)))
(1 row)
```

### Append-only trigger proof

```text
UPDATE vrmhr_lev.lev_leave_ledger SET amount_days = amount_days
  WHERE leave_ledger_id = (SELECT leave_ledger_id FROM vrmhr_lev.lev_leave_ledger LIMIT 1);

ERROR:  lev_leave_ledger is append-only
CONTEXT:  PL/pgSQL function vrmhr_lev.fn_lev_leave_ledger_append_only() line 3 at RAISE
```

`lev_leave_approvals` uses the same `BEFORE UPDATE OR DELETE` pattern and is
covered by the RLS IT class.

### Ledger reconciliation (`balance_days` = ledger sum)

```text
             employee_id              | leave_type_code | balance_year | opening_days | used_days | balance_days | ledger_sum
--------------------------------------+-----------------+--------------+--------------+-----------+--------------+------------
 24d4dcd7-7ee1-42fa-8c43-752bd32de33b | SMK             |         2026 |         5.00 |      0.00 |         7.00 |       7.00
(1 row)

 mismatches
------------
          0
(1 row)
```

The row is the Playwright smoke tenant: entitlement 5.00 plus the auditable
2.00 adjustment equals the ledger sum and the cached balance.

### HTTP transcript (live dev stack)

Tokens are omitted from this transcript. The reviewer is an `HR_ADMIN` tenant
user; the applicant is the tenant administrator's linked employee profile.

```text
### POST /auth/register -> HTTP 201
### POST /auth/verify-email -> HTTP 204
### POST /auth/login (admin) -> HTTP 200
{email: curl-admin-...@example.com, tenantId: ..., roles: [TENANT_ADMIN], token: <redacted>}

### POST /employees (admin profile) -> HTTP 201
{"employeeId":"71ce2630-...","employeeCode":"VRE-0001",...}

### POST /leave/types -> HTTP 201
{"leaveTypeId":"72d44103-...","leaveTypeCode":"EVD","leaveTypeName":"Evidence Leave","paid":true,"active":true}

### POST /leave/policies -> HTTP 201
{"leavePolicyId":"6d89f5e6-...","leaveTypeId":"72d44103-...","annualEntitlementDays":12.00,"accrualFrequency":"NONE","halfDayAllowed":true,"allowsNegativeBalance":false,"requiresManagerApproval":true,"requiresHrFinalApproval":false,"effectiveFrom":"2026-01-01","active":true}

### POST /leave/balances/initialize -> HTTP 200
{"year":2026,"created":1,"skipped":0}

### GET /leave/requests/preview?leaveTypeId=...&startDate=2026-12-07&endDate=2026-12-08&halfDay=false -> HTTP 200
{"startDate":"2026-12-07","endDate":"2026-12-08","halfDay":false,"halfDaySide":null,"totalDays":2.00,"workingDates":["2026-12-07","2026-12-08"]}

### POST /leave/requests -> HTTP 201
{"request":{"leaveRequestId":"e7493009-...","totalDays":2.00,"status":"PENDING",...},"approvals":[]}

### POST /auth/login (reviewer) -> HTTP 200
{email: curl-reviewer-...@example.com, tenantId: ..., roles: [HR_ADMIN], token: <redacted>}

### POST /leave/requests/e7493009-.../approve -> HTTP 200
{"request":{"leaveRequestId":"e7493009-...","totalDays":2.00,"status":"APPROVED","reviewedBy":"71f0d236-...","reviewRemarks":"Curl approval"},"approvals":[{"action":"APPROVED","remarks":"Curl approval"}]}

### POST /leave/requests (cross-year 2026-12-30 to 2027-01-03) -> HTTP 400
{"code":"LEAVE_CROSS_YEAR_NOT_ALLOWED","message":"A leave request must start and end in the same calendar year","correlationId":"..."}
```

### Backend suite

```text
[INFO] Tests run: 149, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  08:25 min
```

Phase 7 classes:

```text
com.vrevium.hris.lev.LeaveApprovalIT   16  errors=0 skipped=0 failures=0
com.vrevium.hris.lev.LeaveBalanceIT     9  errors=0 skipped=0 failures=0
com.vrevium.hris.lev.LeaveRequestIT    16  errors=0 skipped=0 failures=0
com.vrevium.hris.lev.LeaveRlsIT         4  errors=0 skipped=0 failures=0
com.vrevium.hris.lev.LeaveTypePolicyIT 10  errors=0 skipped=0 failures=0
```

### Frontend gates

```text
$ npm test
 Test Files  27 passed (27)
      Tests  122 passed (122)

$ npx tsc --noEmit
(no output)

$ npm run lint
Found 0 warnings and 0 errors.
Finished in 158ms on 109 files with 116 rules using 14 threads.

$ npm run build
dist/index.html                   0.47 kB | gzip:   0.30 kB
dist/assets/index-DQ_t15r8.css   18.36 kB | gzip:   4.20 kB
dist/assets/index-BH8hIjlr.js   806.73 kB | gzip: 214.25 kB
✓ built in 4.73s
```

The build reports the pre-existing advisory that the main chunk is larger than
500 kB; it is a warning, not a failure.

### Playwright leave smoke

```text
Running 1 test using 1 worker

[1/1] [chromium] › e2e\leave-smoke.spec.ts:25:3 › @smoke Phase 7 leave management › configures leave, applies and cancels, then initializes and adjusts balances
  1 passed (15.4s)
```

## Known Limitations / Carry-over

- **No accrual batch, carry-forward, or expiry execution** - policies store the
  configuration; Phase 7 runs no scheduled job and initialization writes an
  opening entitlement only (D-44). Phase 9.
- **No multi-stage approval** - one stage with manager/HR fallback is enforced;
  `requires_manager_approval` and `requires_hr_final_approval` are
  decoration-only (D-40, D-47). Phase 8.
- **No HR revoke of approved leave** - only the employee can withdraw a
  `PENDING` request; approved cancellation/revocation needs a ledger refund and
  attendance reversal (D-45). Phase 8.
- **No comp-off** - compensatory leave is not modeled. Phase 8.
- **No leave notifications** - apply/approve/reject/cancel do not send email or
  in-app notifications. Phase 8 or later.
- **No CSV import or bulk entitlement upload** - types, policies, balances, and
  adjustments are one row at a time through the API and UI.
- **No half-day analytics** - half-days are stored and deducted correctly, but
  reporting aggregates are deferred to the Phase 8 dashboards.
- **No payroll, loss-of-pay, or encashment** - balances and the ledger are
  operational data only.
- **Cross-year requests are rejected, not split** - employees submit one request
  per calendar year until cross-year splitting is designed (D-46).
- **Playwright smoke is local-only** - it needs the dev email-capture endpoint
  and a running backend/frontend, so it is not CI-gated.
- **Employee account provisioning is still manual** - self-service maps the
  authenticated email to `official_email`; tenant-user invitations remain
  deferred.

## Commands to Reproduce

Backend:

```bash
cd backend
docker compose -f ../database/docker-compose.yml up -d
mvn -q -DskipTests=false test
mvn -q spring-boot:run -Dspring-boot.run.profiles=dev
```

Frontend:

```bash
cd frontend
npm install
npm test
npx tsc --noEmit
npm run lint
npm run build
npx playwright install chromium
npx playwright test e2e/leave-smoke.spec.ts --reporter=line
```

Database evidence (with `DB_PASSWORD` sourced from `database/.env`):

```sql
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'vrmhr_lev' AND c.relkind = 'r'
ORDER BY c.relname;

SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'vrmhr_lev.lev_leave_requests'::regclass AND contype = 'x';

UPDATE vrmhr_lev.lev_leave_ledger SET amount_days = amount_days
WHERE leave_ledger_id = (SELECT leave_ledger_id FROM vrmhr_lev.lev_leave_ledger LIMIT 1);
```

## Phase 8 Next Steps

Phase 8 is dashboards and final integration, not a continuation of leave
execution:

1. Tenant admin, HR, manager, and employee dashboards with tenant-scoped,
   permission-aware statistics.
2. Leave aggregates for dashboards, including half-day counts and balance
   utilization.
3. Multi-stage approval routing, if Phase 8 pulls the deferred D-47 flags
   forward.
4. HR revoke of approved leave with ledger refund and attendance reversal, if
   scoped into Phase 8 (D-45).
5. Cross-module integration views that combine attendance, shifts, and leave.

Phase 7 does not add accrual jobs, carry-forward, expiry, comp-off, CSV import,
or notifications; those remain future work listed above.
