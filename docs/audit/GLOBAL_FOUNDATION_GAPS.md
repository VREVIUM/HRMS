# Global Foundation Gaps — Platform Master → Tenant Inheritance Audit

**Audit date:** 2026-12-12  
**Auditor role:** Principal SaaS Architect / Lead Systems Auditor  
**Scope:** `vrmhr_sys` global masters vs. tenant modules (`vrmhr_org`, `vrmhr_emp`, `vrmhr_att`, `vrmhr_lev`, `vrmhr_tenant`), tenant provisioning, tenant-facing read APIs and frontend dropdowns  
**Out of scope:** payroll/statutory calculation masters, third-party integrations, performance tuning  
**Companion document:** `docs/audit/GLOBAL_FOUNDATION_IMPLEMENTATION_PLAN.md`

---

## 1. Executive Summary

The platform has built a complete **platform-owned reference-data plane** (`vrmhr_sys`, migrations V31–V39, V54) but has not connected it to the **tenant operating plane**. The primary connection is missing in one place — tenant provisioning — and several secondary links are only half-built (FKs without APIs or UI, enums without validation). That combination cascades into every HR module.

`TenantService.registerTenant` currently provisions:

1. the `tenant_tenants` row,
2. the organization profile with platform *scalar* defaults (`PlatformDefaultsService`),
3. the default attendance policy (`AttendancePolicyService.createDefaultForTenant`),
4. the TRIAL subscription (`TenantSubscriptionService.provisionTrial`),
5. the tenant administrator, role assignment, status history and audit event.

It seeds **no structured master data**. Consequently a newly registered tenant starts with:

| Tenant surface | State after registration | Consequence |
|---|---|---|
| `org_employment_types` | 0 rows | Employee form employment-type dropdown is empty; every tenant retypes Permanent / Contract / Intern |
| `lev_leave_types` / `lev_leave_policies` | 0 rows | Leave cannot be requested at all (a type **and** an active policy are required); onboarding checklist stays incomplete |
| `emp_employees.gender` | Free-string enum `MALE / FEMALE / OTHER` | Diverges from `sys_genders` (which has `NON_BINARY`, `PREFER_NOT_TO_SAY`); no platform governance |
| `emp_employees.marital_status_id` | Column exists (V52), never read or written | Column permanently `NULL`; no UI, no API |
| `emp_employee_documents.document_category_id` | Column exists (V54), never read or written | Documents remain free text; category taxonomy is dead data; **no API exists for document categories** |
| `att_records.check_in_source` | Hardcoded `VARCHAR` check list | Platform punch-type master is advisory only; new punch types require a migration |
| `org_organization_profiles.country/state/city` | Text fields, validated client-side only | API clients can write arbitrary geography; no referential integrity |
| Notification/email content | Hardcoded Java strings | `sys_notification_templates` edits have no effect on any email sent |

### Impact

**1. Onboarding UX and time-to-value (primary).** A tenant administrator who registers and immediately tries to add an employee sees an empty employment-type picker; to use leave they must first invent leave types *and* policies. This is the difference between a self-service SaaS signup and a guided implementation project. The admin dashboard's setup checklist (`AdminDashboardService.setupProgress`) reports `leaveTypes = 0` on a brand-new tenant, which reads as "the product is not configured" rather than "the platform default is missing."

**2. Duplicate and divergent data entry.** Each tenant recreates its own version of the same employment types and leave categories. Because codes are free text (e.g. `FULL`, `FULL_TIME`, `FT`, `PERM`), cross-tenant reporting, benchmarking and support diagnostics cannot rely on codes. `sys_employment_types` and `sys_leave_categories` become documentation rather than a source of truth.

**3. Compliance and audit risk.** Statutory leave categories exist centrally, but a tenant can operate without maternity/paternity/compensatory categories at all. Leave policies only link to a statutory category if an administrator remembers to choose one, and the only automated category mapping is the best-effort name heuristic in `V70__phase13_backfill_and_seed.sql`, which runs once against existing rows. Employee gender and document types are not governed by any platform taxonomy, which weakens EEO reporting and document audit trails.

**4. Architecture drift.** The Phase 11 design documents promise that tenants *reference* or *inherit* global masters. `API_DESIGN.md` even states that "tenants see an edit on their next reference call" for the coded masters. That is true for geography and leave categories, but false for employment types, because the tenant writes to a different table. The longer this persists, the more tenant data accumulates in the wrong shape to retrofit.

### Finding summary

**12 gaps:** 2 Critical, 2 High, 4 Medium, 4 Low. No gap requires a redesign of the tenancy model; all are addressable inside one phase (Phase 14) using the two patterns already present in the codebase: provisioned copy (as used by the attendance policy and organization-profile defaults) and live FK link (used by leave categories and job-grade currency; already modelled but unused for family gender/marital status, employee marital status and document categories).

---

## 2. How the Platform Works Today

### 2.1 Two planes, one missing bridge

| Plane | Schema | Ownership | RLS | Examples |
|---|---|---|---|---|
| Platform reference | `vrmhr_sys` | `PLATFORM_ADMIN` writes; tenants read through `/api/v1/platform/*` | none (shared rows) | `sys_employment_types`, `sys_genders`, `sys_leave_categories`, `sys_document_categories`, `sys_punch_types`, `sys_attendance_statuses`, `sys_countries`, `sys_currencies` |
| Tenant operating | `vrmhr_org`, `vrmhr_emp`, `vrmhr_att`, `vrmhr_lev`, `vrmhr_shift`, `vrmhr_tenant` | tenant | `ENABLE` + `FORCE`, `tenant_id = current_setting('app.tenant_id')` | `org_employment_types`, `emp_employees`, `att_records`, `lev_leave_types` |

A tenant row may legally hold a foreign key to a `vrmhr_sys` row (this is already done in V44, V52, V54, V59 and V42). Therefore both SaaS patterns are technically available today; the problem is that neither has been applied systematically.

### 2.2 The provisioning sequence (evidence)

`backend/src/main/java/com/vrevium/hris/tenant/service/TenantService.java`, `registerTenant`:

```
tenant row → organization profile (scalar defaults) → attendance policy →
TRIAL subscription → status history → tenant admin user → TENANT_ADMIN role →
TENANT_CREATED audit
```

No call seeds `org_employment_types`, `lev_leave_types`, `lev_leave_policies`, or any other tenant master. There is also no seeding service anywhere in `backend/src/main/java` (the only "seed" classes are platform-admin bootstrap guards).

### 2.3 What the frontend actually calls

| Dropdown | Frontend source | Backed by |
|---|---|---|
| Employment type (employee form) | `useLookupOptions('/org/employment-types')` in `EmployeeFormPage.tsx` | tenant table `org_employment_types` (empty for new tenant) |
| Gender (employee form) | hardcoded `<option>` list `MALE / FEMALE / OTHER` | no API call |
| Gender / marital status (family form) | not rendered at all | DB FKs exist, never populated |
| Leave type (leave apply / policy) | `fetchLeaveTypes('/leave/types')` | tenant table `lev_leave_types` (empty for new tenant) |
| Leave category (policy) | `/platform/leave-categories` | `sys_leave_categories` ✅ (live link) |
| Document type (employee docs) | free text input | `emp_employee_documents.document_type` |
| Punch source labels (attendance list) | hardcoded `CHECK_IN_SOURCE_LABELS` | no API call |
| Country / state / currency / timezone / date format (org profile) | `/platform/*` | `vrmhr_sys` ✅ (live read, but no server-side validation) |

The platform endpoints are already tenant-readable (for example `GET /api/v1/platform/employment-types` accepts `ORG_EMPLOYMENT_TYPE_READ`, and `GET /api/v1/platform/genders` accepts `EMPLOYEE_READ`), so the missing piece is not authorization. It is that the tenant UI reads the tenant table for editable masters and never reads the platform table as a fallback.

### 2.4 Evidence that the intended design is "inherit"

- `docs/audit/SAAS_FOUNDATION_PLAN.md` §11.1: V34 is described as "**Global masters replacing tenant-owned equivalents**"; §11.3 lists tenant read access to those masters for dropdowns.
- `docs/API_DESIGN.md` "Global masters": "Reads and writes share the same tables, so tenants see an edit on their next reference call without any cache invalidation step."
- `docs/DATABASE_DESIGN.md` §Phase 11: every `vrmhr_sys` master is "PLATFORM-owned… tenants read the same rows through the read-only endpoints."
- `PlatformGlobalFoundationIT` already asserts a tenant admin can read global employment types, which proves the read path and permissions exist. The gap is that nothing provisions the tenant-owned table that the UI actually reads.

---

## 3. Gap Analysis Table

Severity scale: **Critical** = blocks a core workflow on day one for every new tenant; **High** = forces duplicate entry or breaks a compliance/reporting requirement; **Medium** = data quality or governance gap with a workaround; **Low** = latent inconsistency, no near-term user impact.

| Feature | Platform Table | Tenant Table | Current Behavior | Missing Implementation | Recommended Pattern (A or B) | Severity |
|---|---|---|---|---|---|---|
| **G1. Employment Types** | `vrmhr_sys.sys_employment_types` (5 seeded: PERMANENT, CONTRACT, INTERN, TRAINEE, CONSULTANT) | `vrmhr_org.org_employment_types` (`tenant_id NOT NULL`, V9), referenced by `emp_employees.employment_type_id` | Tenant table starts empty; employee form dropdown `/org/employment-types` has no options; tenant admin must create types manually. Platform edits never reach tenants. | Provisioning copy, provenance column (`sys_employment_type_id`), idempotent re-seed, tenant "import platform defaults" endpoint for existing tenants, UI fallback/empty-state | **A** (copy on provision) | **Critical** |
| **G2. Leave Types & Leave Categories** | `vrmhr_sys.sys_leave_categories` (10 seeded incl. MATERNITY, PATERNITY, COMPENSATORY) | `vrmhr_lev.lev_leave_types` (empty), `vrmhr_lev.lev_leave_policies` (`leave_category_id` FK to sys, V59) | Tenant must invent leave types and policies; until then `apply` is impossible (needs active type + policy). Policy→category link works only if the admin picks a category; automatic mapping runs once in V70 by name heuristic. | Seed leave types from active categories at registration, seed default policies from configurable platform entitlement defaults, provenance column, map policy category on seed | **A** for types/policies, **B** for the statutory category link (already present) | **Critical** |
| **G3. Genders** | `vrmhr_sys.sys_genders` (MALE, FEMALE, NON_BINARY, PREFER_NOT_TO_SAY) | `vrmhr_emp.emp_employees.gender VARCHAR(20)` with `CHECK IN ('MALE','FEMALE','OTHER')` (V10) | Two divergent value sets (`OTHER` vs `NON_BINARY`/`PREFER_NOT_TO_SAY`); employee form hardcodes 3 options; platform master unused; reports store free strings. | Nullable `gender_id` FK to `sys_genders`, backfill mapping, platform-driven dropdown, request validation by id, deprecate string column | **B** (live link) | **High** |
| **G4. Marital Statuses** | `vrmhr_sys.sys_marital_statuses` (5 seeded) | `emp_employees.marital_status_id` (V52 FK, unused) and `emp_employee_family.marital_status_id` (V44 FK) | Columns and FKs exist but no entity field, no API, no UI. Family form omits gender and marital status entirely, so they are always `NULL`. | Employee/family entity + DTO + request fields, dropdowns on both forms, validation, optional backfill from legacy data | **B** (live link — DB already designed for it) | **Medium** |
| **G5. Document Categories** | `vrmhr_sys.sys_document_categories` (8 seeded) | `vrmhr_emp.emp_employee_documents.document_type VARCHAR(50)` free text; `document_category_id` FK (V54) unused | Category column is never written; entity/DTO/service do not map it; **no `/platform/document-categories` endpoint exists**; UI requires free-text "Document type". | Read/write endpoint for the master, entity/DTO/service mapping, category combobox, backfill from free text, keep legacy text as description | **B** (live link — FK already exists) | **High** |
| **G6. Attendance Punch Types** | `vrmhr_sys.sys_punch_types` (6 seeded) | `vrmhr_att.att_records.check_in_source` / `check_out_source` `VARCHAR(20)` + hardcoded CHECK (V58) | Codes duplicate the master but there is no FK and no API use; attendance list labels are hardcoded; adding a platform punch type breaks at the DB CHECK. | Nullable `check_in_punch_type_id` / `check_out_punch_type_id` FKs, write-time validation, label lookup from master, keep code snapshot for reporting | **B** (live link + code snapshot) | **Medium** |
| **G7. Attendance Statuses** | `vrmhr_sys.sys_attendance_statuses` (8 seeded) | `att_records.attendance_status VARCHAR(20)` + hardcoded CHECK (V17) | Engine-owned statuses duplicated as a check constraint; dashboards and services hardcode the same 8 values; platform table only feeds the admin screen. | Use the master as the label/reporting source; validate engine codes against it; do **not** copy into tenants. Schema change optional. | **B** (read-only reference, engine stays authoritative) | **Low** |
| **G8. Geography (Country / State / City)** | `sys_countries` (249), `sys_states` (36), `sys_cities` (67) | `org_organization_profiles.country VARCHAR(2)`, `state`, `city` text; `org_branches` / `org_work_locations` text fields | UI loads country/state dropdowns from the platform, but state/city are stored as names and the API accepts any string; no `country_id`/`state_id`/`city_id`; branches duplicate the same loose text. | Server-side validation of country/state/city against `vrmhr_sys`; optional nullable FK ids on profile, branch and work location; migration of existing text | **B** (live link with validation) | **Medium** |
| **G9. Currencies** | `vrmhr_sys.sys_currencies` (10 seeded) | `org_organization_profiles.currency CHAR(3)`; `org_job_grades.currency_id` FK (already B) | Profile currency is only length-checked (`~ '^[A-Z]{3}$'`); API can store `XXX`. Job grades already link correctly. | Validate profile currency against `sys_currencies.iso_code` (service-level); keep FK pattern for grades | **B** (validated reference; FK where a row exists) | **Low** |
| **G10. Timezones / Date Formats / Number Formats** | `sys_timezones` (12), `sys_date_formats` (4), `sys_number_formats` (3) | `org_organization_profiles.timezone VARCHAR(50)`, `date_format VARCHAR(20)`; number format unused | UI dropdowns from platform; API accepts arbitrary timezone/date-format strings; number-format master has no consumer anywhere. | Validate timezone against `sys_timezones.zone_name` and date format against `sys_date_formats.code`; wire or retire number formats | **B** (validated reference) | **Low** |
| **G11. Coded status sets** | `sys_code_sets` + `sys_codes` (GENDER, ATTENDANCE_STATUS, LEAVE_REQUEST_STATUS, EMPLOYMENT_STATUS, MARITAL_STATUS) | Enum constants and DB CHECKs across `emp`, `att`, `lev` modules | Code-set tables are seeded but have no consumer; statuses remain hardcoded in Java and in constraints, so labels cannot be localized or extended centrally. | Use code sets for labels/reporting/API presentation only; keep engine state machines as Java enums in this phase | **B** (read-only reference for labels) | **Low** |
| **G12. Notification Templates** | `sys_notification_templates` (5 seeded, EMAIL + IN_APP), `sys_notification_channels` | No tenant table; email subjects/bodies hardcoded in `SmtpEmailService` / `LoggingEmailService`; in-app notifications not template-driven | Platform template CRUD is cosmetic: editing LEAVE_APPROVED changes nothing that is sent. Tenants cannot override wording or locale. | Template resolver (master lookup by code/channel/locale with fallback), optional tenant override table (copy-on-write), use it in email sends | **B** (live lookup, optional tenant override) | **Medium** |

### 3.1 Patterns that already work (keep as-is)

| Area | Implementation | Why it is the model to follow |
|---|---|---|
| **Workflow templates** | `lev_leave_approval_workflows.workflow_template_id` → `sys_workflow_templates`; `LeaveWorkflowService.ensureDefaultWorkflow` resolves the default by code and copies the steps into `lev_leave_approval_stages` | Live link to the platform template + tenant-owned instantiated copy. New tenants work lazily, with no provisioning step. |
| **Attendance policy** | `AttendancePolicyService.createDefaultForTenant`, called by `TenantService.registerTenant` (and lazily on first read) | Exact precedent for Pattern A: a small, idempotent, code-defined default created inside the provisioning transaction. |
| **Organization profile scalar defaults** | `PlatformDefaultsService.load()` + `sys_app_settings` (V40) | Pattern A for scalars: defaults copied at registration; tenant may edit afterwards without affecting the platform. |
| **Job grade currency** | `org_job_grades.currency_id` FK → `sys_currencies` | Pattern B for a closed platform list: no tenant table, no drift. |

### 3.2 Non-gaps (do not "fix")

- **Departments, designations, branches, work locations, shifts, holidays** — there is no global master for these and there should not be: they are tenant-specific organization design. They stay tenant-owned.
- **`sys_platform_users`, `sys_job_runs`, `sys_subscription_plans`, `sys_features`** — platform operational data, not tenant master data.
- **`sys_languages`** — no tenant locale field exists yet; add only when localization is in scope.

---

## 4. Detailed Findings

### G1 — Employment types (Critical, Pattern A)

**Evidence.** `V34` seeds five global types. `V9` creates `org_employment_types` with a mandatory `tenant_id` and a per-tenant unique code. `V10` points `emp_employees.employment_type_id` at the tenant table, not at the platform table. `EmployeeFormPage` loads options from `/org/employment-types`. `TenantService.registerTenant` seeds nothing. `PlatformGlobalFoundationIT.tenantAdminReadsGlobalReferenceData` proves the tenant *can* read `/platform/employment-types`; the UI simply never does, and the writable source of truth stays empty.

**Why it matters.** This is the literal example in the request: a new tenant reaches the employee form and has no employment type to choose. Because the employee field is optional, nothing fails loudly — the tenant silently creates employees with `NULL` employment type until someone notices, degrading workforce reporting.

**Design note.** Pattern A is correct here, not because copy is easier, but because the tenant table carries tenant-specific configuration: `V49` adds probation period, confirmation review window and auto-confirm flag per employment type. A live link would require either a second FK on every employee or a union dropdown, and would make probation configuration impossible without shadow rows. A copy with a `sys_employment_type_id` provenance column gives the best of both: platform-curated starting point, tenant-owned lifecycle.

### G2 — Leave types and statutory categories (Critical, hybrid A + B)

**Evidence.** `V35` seeds ten categories; `MATERNITY` is marked statutory (`is_statutory = TRUE`) and the flag is available for others. `V21` creates `lev_leave_types` and `lev_leave_policies` as tenant-owned; `V59` adds `leave_category_id` with an FK to `sys_leave_categories`. The frontend policy form already reads `/platform/leave-categories` (a working Pattern B). But `lev_leave_types` starts empty, and `LeaveRequestService.apply` requires an active leave type **and** resolves a policy. `V70` maps categories only for policies that already exist, by matching leave type names/codes (`%MATERNITY%`, `ML`, …) — a one-time migration, not a provisioning rule.

**Why it matters.** Leave is the most-used self-service feature after attendance. A tenant that cannot raise leave on day one is not "onboarded", and the statutory category taxonomy exists precisely to prevent a tenant from silently omitting maternity cover.

**Design note.** The category is a compliance taxonomy with no tenant variance → Pattern B (keep the FK). The *leave type* and *policy* are operational objects with tenant-specific entitlements, accrual and approval → Pattern A. Seeding a type without a policy would leave leave still unusable, so the seed must create both, using platform-configurable default entitlements (not hardcoded statutory promises).

### G3 — Genders (High, Pattern B)

**Evidence.** `V34` seeds four genders, including `NON_BINARY` and `PREFER_NOT_TO_SAY`. `V10` stores gender as `VARCHAR(20)` with `CHECK (gender IN ('MALE','FEMALE','OTHER'))`; `EmployeeRequest` enforces `^$|MALE|FEMALE|OTHER`; `EmployeeFormPage` hardcodes the same three options. `V44` already demonstrates the correct pattern for family members: `gender_id` FK → `sys_genders`. Dashboard/report output and `EmployeeDetailPage` display the raw string.

**Why it matters.** A tenant cannot offer the platform's non-binary option, and adding it requires a DB migration. A platform administrator's gender master is decorative. This is a governance/D&I and localization issue rather than an onboarding blocker, hence High not Critical.

**Design note.** Pattern B, with **no tenant table**. Add `gender_id`, keep the legacy `gender` code during the transition (derived from the master so exports do not break), and add a legacy `OTHER` row to `sys_genders` so existing data maps without reinterpreting employees' identities.

### G4 — Marital statuses (Medium, Pattern B — finish what V44/V52 started)

**Evidence.** `V52` adds `emp_employees.marital_status_id` with an FK to `sys_marital_statuses`, but `Employee.java` has no field for it; `EmployeeDetailResponse` and `EmployeeRequest` have no property. `V44` gives `emp_employee_family` both `gender_id` and `marital_status_id`, and the family DTO exposes them, but `EmployeeRecordPanels.tsx` never renders the fields, so they are always `NULL`.

**Why it matters.** Marital status feeds statutory nomination and insurance workflows. The schema is ready; the product surface is not. This is the cheapest high-value gap to close because Pattern B is already implemented at the database layer.

### G5 — Document categories (High, Pattern B — endpoint missing)

**Evidence.** `V54` creates `sys_document_categories` with eight seeds and adds `emp_employee_documents.document_category_id` with an FK. `EmployeeDocument` has only `document_type`; `EmployeeDocumentRequest` validates a free-text `documentType`; `EmployeeDocumentService` never touches the category. A repository-wide search finds **no `document-categories` endpoint** in `PlatformMasterDataController`, and no frontend consumer.

**Why it matters.** Document categories are the backbone of an audit-ready employee file. Free-text values ("Aadhaar", "aadhar card", "ID proof") make document completeness checks and expiry reporting impossible. Because the FK column is already present and empty, every day of operation creates data that will need heuristic backfilling later.

### G6 — Punch types (Medium, Pattern B)

**Evidence.** `V35` seeds six punch types. `V58` rewrites `att_records.check_in_source`/`check_out_source` to the identical six codes with a hardcoded CHECK list. `AttendanceRecordService` accepts and stores the string; `AttendanceListPage` maps labels with a hardcoded object. There is no FK and no call to `/platform/punch-types`.

**Why it matters.** The platform master is a parallel copy of a DB constraint. Adding `FACE_RECOGNITION` centrally fails at write time until a migration changes the CHECK. The code values themselves are stable, so severity is Medium rather than High.

### G7 — Attendance statuses (Low, Pattern B labels)

**Evidence.** `V35` seeds eight statuses matching the `V17` CHECK in `att_records`. The derivation engine, dashboards and report queries deliberately hardcode these states because they carry semantics (`counts_as_present` affects payroll-adjacent logic). The master is only used by the platform admin screen.

**Design note.** Do not copy and do not let tenants extend this enumeration: a new status would silently bypass calculation semantics. Use the master as the single labeling/reporting source and validate that engine codes exist there; keep the check constraint.

### G8 — Geography (Medium, Pattern B with validation)

**Evidence.** `V31` seeds 249 countries, 36 Indian states/UTs and 67 cities. `OrgProfilePage` fetches countries, states, currencies, timezones and date formats from `/platform/*`, but submits `country` (2 chars), `state` (name) and `city` (name) as free text; `OrganizationProfileService` only uppercases the country and `V9` only checks `char_length(country) = 2`. `org_branches` and `org_work_locations` repeat the same text fields with the same loose checks, and their frontend forms do not load state/city masters at all.

**Why it matters.** "Maharashtra" vs "Maharastra" vs "MH" breaks statutory state-wise reporting and address validation. Because country already round-trips through the platform, this is a validation gap rather than a data-model gap.

### G9–G11 — Closed reference lists (Low, Pattern B validation)

- **Currency:** `org_job_grades.currency_id` already does this correctly; the organization profile does not validate its 3-letter code.
- **Timezone / date format:** frontend-only validation; `OrganizationProfileService` calls `.trim()` and persists. An invalid IANA zone will fail later in `WorkingDayService.tenantToday`, far from the offending write.
- **Number formats / code sets:** seeded with no consumer. Leave request statuses, employment statuses and attendance statuses remain Java enums and DB CHECKs — appropriate for engine semantics, but labels are not platform-managed.

### G12 — Notification templates (Medium, Pattern B)

**Evidence.** `V38` seeds five templates (four EMAIL, one IN_APP) with Handlebars placeholders. `PlatformWorkflowService` exposes CRUD. `SmtpEmailService` and `LoggingEmailService` build subject/body strings in Java; no code reads `sys_notification_templates` at send time.

**Why it matters.** Tenants reasonably expect to edit "your leave was approved" wording and locale. Today a platform admin edit has zero effect, which is worse than not offering the screen: it implies a control that does not exist.

---

## 5. Architectural Recommendations

### 5.1 Definitions

| Pattern | Mechanism | Failure modes |
|---|---|---|
| **A — Copy on provision** | At registration, active `sys_*` rows are inserted into the tenant table. The tenant owns the rows and may rename, deactivate or extend them. A nullable provenance column (`sys_<master>_id`) records the origin. | Copies drift from the platform by design; renames do not propagate; duplicates if seeding is not idempotent; existing tenants need an explicit import path. |
| **B — Live link** | The tenant row keeps a nullable `sys_<master>_id` FK. Reads join or batch-load the platform row; dropdowns call the platform endpoints. | Platform deactivation/renaming changes history semantics; union queries when a tenant may also add local values; platform availability becomes a runtime dependency. |

### 5.2 Decision rule for this application

1. **Does the tenant need to edit, extend, or attach tenant-only configuration to the record?** → **A**, with provenance.
2. **Is it a closed compliance taxonomy with no legitimate tenant variance?** → **B**.
3. **Is it high-volume transactional data that references a small closed list?** → **B** with a code snapshot and FK/validation, so historical records remain readable even if the master retires a code.
4. **Does the platform need to push a new standard to every tenant without operator action?** → A with an **additive-only broadcast** (insert missing, never overwrite or delete) plus a tenant-level import endpoint for recovery. B needs no broadcast.

### 5.3 Applied to this codebase

- **A for employment types.** Already tenant-owned, already carries probation configuration, already the target of `emp_employees.employment_type_id`. Copying resolves the empty-table problem with zero changes to employee FKs or reporting joins. Provenance preserves an upgrade path.
- **A for leave types and policies; B for the statutory leave category.** The category is the compliance anchor (`sys_leave_categories`, referenced by `lev_leave_policies.leave_category_id`). Types and policies are operational and must be tenant-editable. This hybrid is why the platform's existing `V59` design should be kept and only the provisioning half added.
- **B for genders, marital statuses, document categories, punch types.** Each is a small, closed list with no tenant-specific columns. Marital status and document categories already have FKs (V52/V54), and family gender already links to `sys_genders`; employee gender and punch sources need new nullable FKs. Creating tenant copies would add four tables, four provisioning paths and four drift risks for zero product benefit.
- **B (validated) for geography, currency, timezone and date format.** Country/currency are already read from the platform by the UI; the missing half is server-side validation so API clients cannot write values the UI would never offer.
- **B for notification templates, with optional copy-on-write tenant overrides.** A tenant should only store a row when it actually customizes a template; otherwise the platform row (and future platform edits) applies.
- **B (labels only) for attendance statuses and code sets.** Engine semantics stay in code. The platform tables govern presentation, localization and reporting vocabulary, not state transitions.

### 5.4 Cross-cutting rules

1. **Seeding is idempotent and provenance-aware.** Every Pattern A table gets a nullable `sys_*_id`, a partial unique index on `(tenant_id, sys_*_id)`, and inserts use `ON CONFLICT DO NOTHING` against the tenant business key. Re-running a seed or broadcast must be a no-op.
2. **Provisioning stays inside one tenant transaction.** `TenantService.registerTenant` already runs under `TenantAwareTransactionCallback`; seeding must reuse it so `FORCE ROW LEVEL SECURITY` is satisfied without any bypass role.
3. **Never retro-mutate tenant-owned copies.** A platform rename/deactivation affects only future provisioning. Tenants may have renamed "Permanent" to "Regular" and attached probation rules; overwriting that is data loss.
4. **Broadcast is additive and observable.** Push new platform rows to existing tenants only on explicit platform action, with per-tenant audit entries and a failure-tolerant summary. Large tenant counts should move to a background job, not an HTTP request.
5. **Existing tenants are a first-class population.** A conservative, one-time backfill should seed only tenants whose master table is completely empty. Tenants with any custom rows must use the explicit import action; guessing and merging by name would corrupt configured data.
6. **Live links must fail closed.** A `gender_id`, `document_category_id` or punch-type FK that does not exist in `vrmhr_sys` must produce a `400 VALIDATION_ERROR`, not a database `500`.
7. **Backward compatibility during transition.** For gender and document type, keep the existing text/code column and derive it from the linked master until reports and exports are migrated. Do not drop legacy columns in Phase 14.

### 5.5 Why not one pattern everywhere?

A uniform Pattern A would duplicate geography (249 rows × N tenants), genders, document categories and punch types into every tenant, creating thousands of clone rows that no tenant edits, and freezing compliance taxonomies at signup time. A uniform Pattern B would force the employee→employment-type and policy→leave-type relationships through nullable dual FKs and union queries, break the existing composite tenant FKs and `V49` probation configuration, and make tenant-specific naming impossible. The hybrid above matches each master's actual ownership semantics, keeps RLS boundaries intact, and uses patterns already proven in this repository (attendance policy = A; leave category = B).

---

## 6. Verification Performed for This Audit

- Read migrations V1–V71, focusing on V9, V10, V17, V21, V31–V40, V44, V49, V52, V54, V58, V59, V70.
- Read `TenantService.registerTenant`, `AttendancePolicyService.createDefaultForTenant`, `PlatformDefaultsService`, `OrganizationProfileService`, `LeaveRequestService`, `LeaveWorkflowService`, `PlatformMasterDataService`, `PlatformMasterDataController`, `EmployeeService`, `EmployeeDocumentService`, `AttendanceRecordService`, `AuditService`.
- Read frontend `EmployeeFormPage`, `EmployeeRecordPanels`, `EmployeeSubresources`, `EmploymentTypesPage`, `LeavePoliciesPage`, `LeaveTypesPage`, `OrgProfilePage`, `GlobalMastersPage`, `AttendanceListPage`, platform and leave API clients.
- Cross-checked delivered behavior against `docs/DATABASE_DESIGN.md`, `docs/API_DESIGN.md`, `docs/audit/SAAS_FOUNDATION_PLAN.md` and the Phase 11–13 reports.
- Confirmed the absence of a seeding service and of a document-category API by repository-wide search.

No runtime verification (registration against a live database, UI walkthrough) was performed for this report; the findings are static-analysis conclusions with cited code paths. The companion plan defines the runtime tests that prove each fix.
