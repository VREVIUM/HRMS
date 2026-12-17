# Phase 12 — Org & Core HR Deepening

Status: **Delivered and verified**
Scope: `docs/audit/SAAS_FOUNDATION_PLAN.md` Phase 12.1–12.3
Branch: `feat/frontend-design-overhaul`

## 1. What shipped

| Area | Delivered |
| --- | --- |
| Migrations | `V41`–`V55` plus `V55.1` audit-action extension; all applied to a clean PostgreSQL 17 database |
| Organization depth | Divisions, teams + membership, job grades, cost centers, positions, org chart, employee hierarchy |
| Employee 360° | Education, family/nominations, bank accounts, statutory IDs, lifecycle events, probation review, exit process + clearance |
| Field-level security | AES-GCM envelope encryption for statutory IDs and bank accounts; masked by default; audited decryption |
| Frontend | Organization Structure tabs, visual Org Chart, Employee detail tabs (Education, Family, Bank, Statutory, Lifecycle, Exit) |
| Docs | `API_DESIGN.md`, `DATABASE_DESIGN.md`, regenerated `docs/audit/openapi.json`, this report, screenshots |

## 2. Database (V41–V55.1)

* `vrmhr_org`: `org_divisions`, `org_teams`, `org_team_members`, `org_job_grades`,
  `org_cost_centers`, `org_positions`.
* `vrmhr_emp`: `emp_employee_education`, `emp_employee_family`,
  `emp_employee_bank_accounts`, `emp_employee_statutory_ids`,
  `emp_employee_lifecycle_events`, `emp_exit_process`, `emp_exit_clearance_items`,
  `emp_tenant_data_keys`.
* Every tenant table has `ENABLE` + `FORCE ROW LEVEL SECURITY` and the
  `tenant_isolation_*` policy on `current_setting('app.tenant_id')::uuid`.
  Runtime grants are least-privilege (soft delete only, no `DELETE` on business tables).
* `vrmhr_org.org_org_chart_mv` materializes the reporting tree with `level` and
  `child_count`. Because PostgreSQL does not apply RLS to materialized views, all
  reads filter `tenant_id` explicitly, and `refresh_org_chart()` is
  `SECURITY DEFINER`. `EmployeeService` refreshes it after every employee write.
* `emp_employee_lifecycle_events` is append-only via trigger.
* `V55` backfills education from the legacy `qualification` string, creates
  positions from designations, and copies explicit grade links back to
  designations. The script is idempotent and per tenant under FORCE RLS.
* `V55.1` extends `ck_audit_events_action` with the Phase 12 audit actions, which
  was required because the original constraint is an allow-list.

## 3. Field-level security

* Per-tenant data-encryption key (DEK) in `vrmhr_emp.emp_tenant_data_keys`,
  wrapped by the application master key (`app.encryption.master-key` /
  `APP_ENCRYPTION_MASTER_KEY`). Startup fails on a blank or malformed key.
* Payload layout `[version=1][12-byte IV][ciphertext + GCM tag]`, with AAD
  `tenantId|employeeId|fieldName` so ciphertext cannot be transplanted.
* The API never returns plaintext for statutory IDs or bank accounts.
  `StatutoryIdResponse.idValue` and `BankAccountResponse.accountNumber` are
  always `null`, and only `maskedValue` / `maskedAccountNumber`
  (e.g. `ABCD****234F`, `****9012`) are sent to the browser.
* A caller with `EMPLOYEE_STATUTORY_READ` / `EMPLOYEE_BANK_READ` who lists the
  records writes `STATUTORY_ID_VIEWED` / `BANK_ACCOUNT_VIEWED` with only the
  employee ID and masked value — never the plaintext.
* Values can be replaced but not read back. A bank edit that leaves the account
  number blank keeps the existing ciphertext and mask.

## 4. Backend surface

New controllers: `DivisionController`, `TeamController` (+ members),
`JobGradeController`, `CostCenterController`, `PositionController`,
`OrgChartController`, `EmployeeHierarchyController`, `EmployeeEducationController`,
`EmployeeFamilyController`, `EmployeeBankAccountController`,
`EmployeeStatutoryIdController`, `EmployeeLifecycleController`,
`EmployeeExitController`.

Permissions seeded in V41–V48: `ORG_DIVISION_READ/WRITE`,
`ORG_TEAM_READ/WRITE`, `ORG_JOB_GRADE_READ/WRITE`,
`ORG_COST_CENTER_READ/WRITE`, `ORG_POSITION_READ/WRITE`, `ORG_CHART_READ`,
`EMPLOYEE_FAMILY_READ`, `EMPLOYEE_BANK_READ`, `EMPLOYEE_STATUTORY_READ`,
`EMPLOYEE_LIFECYCLE_READ`, with Tenant Admin / HR Manager / Manager grants.

Full endpoint tables are in `docs/API_DESIGN.md` § Phase 12 Endpoints.

## 5. Frontend

* `/dashboard/organization/structure` — tabs for Departments (existing master,
  embedded), Divisions, Teams, Job Grades, Cost Centers, Positions. Every list
  uses `DataTable`; create/edit uses `Modal`; search uses `SearchInput`; employee
  pickers use `Combobox`; destructive actions use `useConfirm`; feedback uses `Toast`.
* Teams expose a membership modal (add/remove, `LEAD`/`MEMBER`).
* Positions expose Assign / Reassign and Vacate through the incumbent endpoint,
  and filter by status and department.
* `/dashboard/organization/chart` — recursive CSS tree with collapse/expand,
  search by name or employee code, Expand all / Collapse all, connector lines,
  `aria-expanded` chevrons, status badges, employee meta, refresh, and
  loading/empty/error states.
* Employee detail gains a `PageHeader` (name, code, designation, department,
  join date, edit/delete actions) and Education, Family, Bank, Statutory,
  Lifecycle and Exit tabs built from `Card`, `DataTable`, `Modal` and
  `FormFields`. Bank and statutory lists show only masked values. The Bank edit
  form states that leaving the account number blank keeps the existing number.
  The Exit tab includes a two-step wizard with a visible step indicator and the
  clearance checklist with Clear/Waive actions.
* Navigation gains **Org Structure** and **Org Chart** entries under Organization.
* No hand-rolled tables or bespoke form primitives were added.

## 6. Verification

| Check | Command | Result |
| --- | --- | --- |
| Migration apply | psql loop over V1–V55.1 on fresh `postgres:17` | 55 migrations applied, no errors |
| Backend compile | `mvn -o -DskipTests test-compile` | pass |
| Backend tests | `mvn -o test` | 271 tests, 270 pass; only `OpenApiContractIT` failed on the stale snapshot |
| Contract snapshot | `mvn -o -Dopenapi.snapshot.write=true -Dtest=OpenApiContractIT test` then re-run without write | pass; `docs/audit/openapi.json` regenerated |
| Frontend types | `npx tsc --noEmit` | pass |
| Frontend lint | `npm run lint` | 0 warnings, 0 errors |
| Frontend tests | `npm test` | 50 files / 212 tests pass |
| Phase 12 IT | `Phase12OrgHrIT` | 5 tests pass |

`Phase12OrgHrIT` proves:

1. Statutory and bank responses are masked for every caller, including holders
   of `EMPLOYEE_STATUTORY_READ` / `EMPLOYEE_BANK_READ`.
2. Authorized views still write `STATUTORY_ID_VIEWED` / `BANK_ACCOUNT_VIEWED`
   with masked metadata.
3. Direct owner-connection reads show ciphertext, not plaintext, for both PAN and
   bank account numbers.
4. Editing a bank account without a new number preserves the existing masked
   value, and cross-tenant reads of education, family, bank, statutory,
   lifecycle and exit subresources return `404`.

Additional coverage: org-depth CRUD, team membership, position fill/vacate and
single-position-per-employee, org chart tree, hierarchy endpoint, single highest
education, nomination masked ID, exit initiation (6 default items, `ON_NOTICE`),
clearance progress and duplicate-exit `409`.

## 7. Screenshots

`docs/assets/phase-12/` (captured with `frontend/scripts/phase12-screenshots.mjs`
against deterministic mocked API responses):

* `org-structure-divisions.png`
* `org-structure-positions.png`
* `org-structure-position-modal.png`
* `org-structure-team-members.png`
* `org-chart.png`
* `org-chart-search.png`
* `employee-statutory-ids.png`
* `employee-bank-accounts.png`
* `employee-bank-edit.png`
* `employee-education.png`
* `employee-family.png`
* `employee-lifecycle.png`
* `employee-exit.png`

## 8. Notes and limits

* The `V55.1` migration is a deliberate addition beyond the V41–V55 list: the
  audit action allow-list from V30 rejects any new action string, so Phase 12
  could not record audit events without updating it.
* The org chart is a static, collapsible CSS tree; it does not pan/zoom or export
  an image. That remains out of Phase 12 scope.
* Bank account numbers are never prefilled when editing because the API never
  returns plaintext; leaving the field blank keeps the current number.
* No Phase 13 work was started.

## 9. Re-Enhancement Pass

A post-delivery audit aligned Phase 12 with `DESIGN_SYSTEM.md`, `SECURITY.md`
and `DATABASE_DESIGN.md`.

### Security

* Removed plaintext from every bank-account and statutory-ID response. Only the
  masked value is serialized; `idValue`/`accountNumber` are `null` and `revealed`
  is `false`. The privileged list view still writes `STATUTORY_ID_VIEWED` /
  `BANK_ACCOUNT_VIEWED` with masked metadata, and the frontend Reveal toggle was
  removed.
* `PUT /employees/{id}/bank-accounts/{bankAccountId}` now accepts a blank or
  omitted `accountNumber` and keeps the existing ciphertext and mask, so the
  edit form never requires the operator to know the current number.
* Verified `V55` backfills education with `is_highest = TRUE`, and that V41 grants
  `EMPLOYEE_BANK_READ` / `EMPLOYEE_STATUTORY_READ` only to `TENANT_ADMIN` and
  `HR_ADMIN`.

### UX and design system

* Bank edit form: helper text *“Enter new account number to change. Leave blank
  to keep existing.”*, no required marker on edit, numeric keyboard hint, and a
  DataTable that only ever renders `****1234`.
* Org chart: `SearchInput` filter (matches name or employee code and keeps the
  ancestor path), Expand all / Collapse all, vertical/horizontal connector
  lines, visible chevrons with `aria-expanded`, and an `aria-live` result count.
* Employee Detail now uses the shared `PageHeader`; every record tab uses `Card`,
  `DataTable`, `Modal` and `FormFields`. The Exit wizard has a labelled two-step
  indicator with `aria-current="step"` and stacks on mobile.

### Documentation and verification

* `SECURITY.md` gains a Phase 12 section covering encryption, mask-only
  responses, read auditing and the permission grants.
* `DATABASE_DESIGN.md` now enumerates every Phase 12 audit action by group and
  documents the V41 role grants; `API_DESIGN.md` states the mask-only contract
  and blank-preserving bank update.
* `Phase12OrgHrIT` was updated to assert that plaintext is never returned,
  including to decrypt-permission holders, and to cover the blank-edit case.
* Screenshots were re-captured for the bank edit form and the enhanced org chart;
  `employee-statutory-revealed.png` was removed because reveal no longer exists.

