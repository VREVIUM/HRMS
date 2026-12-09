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
* Only `EMPLOYEE_STATUTORY_READ` / `EMPLOYEE_BANK_READ` receive plaintext.
  Everyone else receives `maskedValue` / `maskedAccountNumber`
  (e.g. `ABCD****234F`, `****9012`).
* Each decrypted statutory list response writes `STATUTORY_ID_VIEWED` with only
  employee ID, ID type and masked value — never the plaintext.
* The frontend Reveal toggle only renders for holders of the decrypt permission
  and only flips between the masked and decrypted values already returned by the API.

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
  status badges, employee meta, refresh, loading/empty/error states.
* Employee detail gains Education, Family, Bank, Statutory, Lifecycle and Exit
  tabs. Bank and statutory lists are masked; statutory has a permission-gated
  Reveal/Hide toggle. The Exit tab includes a two-step start wizard and the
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

1. Masked statutory response for a caller without `EMPLOYEE_STATUTORY_READ`.
2. Decrypted response plus a `STATUTORY_ID_VIEWED` audit event for an authorized caller.
3. Direct owner-connection reads show ciphertext, not plaintext, for both PAN and
   bank account numbers.
4. Cross-tenant reads of education, family, bank, statutory, lifecycle and exit
   subresources return `404`.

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
* `employee-statutory-ids.png`
* `employee-statutory-revealed.png`
* `employee-bank-accounts.png`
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
* Bank account numbers must be re-entered when editing because the API never
  returns plaintext to populate the form.
* No Phase 13 work was started.
