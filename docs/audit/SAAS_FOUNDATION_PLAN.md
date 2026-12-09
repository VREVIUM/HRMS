# Vrevium HRIS — SaaS Foundation Implementation Plan

**Plan Version:** 1.0  
**Date:** 2026-12-09  
**Based on Audit:** `docs/audit/SAAS_FOUNDATION_GAPS.md`  
**Traceability:** Every gap from the audit report maps to a specific Phase, Workstream, and Migration below.

---

## Phase 11 — Global Foundation (Migrations V31–V40)

**Objective:** Establish Platform-level global masters that **Platform Administrators** manage. Tenants **reference** (FK) or **inherit** (defaults) — never overwrite.

### 11.1 Database Migrations

| Migration | Tables Created | Schema | Key Design Decisions |
|-----------|----------------|--------|---------------------|
| **V31** | `sys_countries`, `sys_states`, `sys_cities` | `vrmhr_sys` | ISO 3166-1 (249 countries), 36 Indian States/UTs seeded. `sys_states.country_id` FK. `sys_cities.state_id` FK. PIN code → city mapping (optional). RLS: **DISABLED** (global reference data). |
| **V32** | `sys_currencies`, `sys_languages`, `sys_timezones`, `sys_date_formats`, `sys_number_formats` | `vrmhr_sys` | ISO 4217, ISO 639-1, IANA tzdb. `sys_timezones` includes `utc_offset`, `dst_flag`. No RLS. |
| **V33** | `sys_code_sets`, `sys_codes` | `vrmhr_sys` | Hierarchical lookup replacement for hardcoded enums. `sys_code_sets`: `code` (e.g., `GENDER`, `ATTENDANCE_STATUS`), `description`. `sys_codes`: `code_set_id`, `code`, `label`, `sort_order`, `is_active`, `parent_code_id` (for nested). Seeded: Gender, Attendance Status, Leave Request Status, Employment Status, Marital Status. **No RLS.** |
| **V34** | `sys_employment_types`, `sys_genders`, `sys_marital_statuses` | `vrmhr_sys` | **Global masters replacing tenant-owned equivalents.** Seeded: Employment Types (Permanent, Contract, Intern, Trainee, Consultant), Genders (Male, Female, Non-binary, Prefer not to say), Marital Statuses. **No RLS.** |
| **V35** | `sys_leave_categories`, `sys_punch_types`, `sys_attendance_statuses` | `vrmhr_sys` | Statutory leave categories (Earned, Sick, Casual, Maternity, Paternity, Compensatory, Bereavement, Marriage, Study). Punch Types (SELF_MOBILE, SELF_WEB, KIOSK, BIOMETRIC, API, HR_MANUAL). Attendance Statuses (global version of current check constraint). **No RLS.** |
| **V36** | `sys_subscription_plans`, `sys_features` | `vrmhr_sys` | Plans: FREE, STARTER, PROFESSIONAL, ENTERPRISE. `sys_features`: `feature_code` (e.g., `MAX_EMPLOYEES`, `MAX_BRANCHES`, `API_ACCESS`, `ADVANCED_REPORTS`), `default_limit`, `is_metered`. Plan-feature limits via `sys_plan_features` (plan_id, feature_id, limit_value). **No RLS.** |
| **V37** | `tenant_subscriptions`, `tenant_feature_usage` | `vrmhr_tenant` | **Tenant-owned.** `tenant_subscriptions`: tenant_id, plan_id, status (TRIAL/ACTIVE/PAST_DUE/CANCELLED), current_period_start/end, trial_ends_at, payment_ref. `tenant_feature_usage`: tenant_id, feature_code, current_value, limit_value, period_start, period_end. **RLS ENABLED + FORCE.** |
| **V38** | `sys_notification_templates`, `sys_notification_channels` | `vrmhr_sys` | Templates: `template_code` (e.g., `LEAVE_APPROVED`, `ATTENDANCE_REGULARIZATION_PENDING`), `channel` (EMAIL/SMS/PUSH/IN_APP), `subject_template`, `body_template` (Handlebars), `locale`. Channels: provider config (SendGrid, Twilio, Firebase). **No RLS.** |
| **V39** | `sys_workflow_templates`, `sys_workflow_steps` | `vrmhr_sys` | Template: `template_code` (e.g., `LEAVE_APPROVAL_STANDARD`, `LEAVE_APPROVAL_MULTI_STAGE`), `entity_type` (LEAVE_REQUEST), `version`, `is_active`. Steps: `step_order`, `approver_type` (MANAGER, SKIP_LEVEL, HR, DESIGNATION, USER_GROUP), `approver_resolver_config` (JSON), `is_mandatory`, `escalation_hours`. **No RLS.** |
| **V40** | **Tenant Onboarding Defaults** — Update `tenant_tenants` provisioning to auto-create subscription (TRIAL, FREE plan), copy platform defaults to `org_organization_profiles` (timezone, date_format, country, currency from `sys_app_settings`). Add `sys_app_settings` keys for platform defaults. | — | No new tables. Data migration + provisioning logic update. |

### 11.2 Backend APIs (Platform Admin)

| Endpoint | Permission | Description |
|----------|------------|-------------|
| `GET /api/v1/platform/countries` | `PLATFORM_ADMIN` | List all countries (paginated, searchable) |
| `POST /api/v1/platform/countries` | `PLATFORM_ADMIN` | Create country (ISO code validation) |
| `PUT /api/v1/platform/countries/{id}` | `PLATFORM_ADMIN` | Update country |
| `GET /api/v1/platform/states?countryCode=IN` | `PLATFORM_ADMIN` | List states for country |
| `POST /api/v1/platform/states` | `PLATFORM_ADMIN` | Create state |
| `GET /api/v1/platform/cities?stateId=` | `PLATFORM_ADMIN` | List cities |
| `GET/POST/PUT /api/v1/platform/employment-types` | `PLATFORM_ADMIN` | Global employment type CRUD |
| `GET/POST/PUT /api/v1/platform/genders` | `PLATFORM_ADMIN` | Global gender CRUD |
| `GET/POST/PUT /api/v1/platform/marital-statuses` | `PLATFORM_ADMIN` | Global marital status CRUD |
| `GET/POST/PUT /api/v1/platform/leave-categories` | `PLATFORM_ADMIN` | Global leave category CRUD |
| `GET/POST/PUT /api/v1/platform/punch-types` | `PLATFORM_ADMIN` | Global punch type CRUD |
| `GET/POST/PUT /api/v1/platform/subscription-plans` | `PLATFORM_ADMIN` | Plan CRUD + feature limits matrix |
| `GET/POST/PUT /api/v1/platform/features` | `PLATFORM_ADMIN` | Feature catalog CRUD |
| `GET/POST/PUT /api/v1/platform/notification-templates` | `PLATFORM_ADMIN` | Template CRUD with locale variants |
| `GET/POST/PUT /api/v1/platform/workflow-templates` | `PLATFORM_ADMIN` | Workflow template CRUD (JSON definition) |
| `POST /api/v1/platform/tenants/{tenantId}/subscription` | `PLATFORM_ADMIN` | Assign/change tenant plan, override limits |
| `GET /api/v1/platform/tenants/{tenantId}/usage` | `PLATFORM_ADMIN` | Tenant feature usage vs limits |
| `GET /api/v1/platform/dashboard/billing` | `PLATFORM_ADMIN` | MRR, churn, plan distribution, overdue |

### 11.3 Backend APIs (Tenant — Read-Only Reference)

| Endpoint | Permission | Description |
|----------|------------|-------------|
| `GET /api/v1/platform/countries` | `ORG_PROFILE_READ` | Tenant reads global countries for dropdowns |
| `GET /api/v1/platform/states?countryCode=IN` | `ORG_PROFILE_READ` | Tenant reads states |
| `GET /api/v1/platform/cities?stateId=` | `ORG_PROFILE_READ` | Tenant reads cities |
| `GET /api/v1/platform/employment-types` | `ORG_EMPLOYMENT_TYPE_READ` | Tenant references global types |
| `GET /api/v1/platform/genders` | `EMPLOYEE_READ` | Dropdown for employee forms |
| `GET /api/v1/platform/marital-statuses` | `EMPLOYEE_READ` | Dropdown for family/nominee |
| `GET /api/v1/platform/leave-categories` | `LEAVE_POLICY_READ` | Policy links to category |
| `GET /api/v1/platform/timezones` | `ORG_PROFILE_READ` | Valid IANA timezones |
| `GET /api/v1/platform/currencies` | `ORG_PROFILE_READ` | ISO 4217 list |
| `GET /api/v1/tenant/subscription` | `TENANT_SETTINGS_MANAGE` | **Tenant Admin** views own plan, limits, usage |
| `GET /api/v1/tenant/usage` | `TENANT_SETTINGS_MANAGE` | Current usage vs limits (meters) |

### 11.4 Frontend UI (Platform Admin)

| Screen | Route | Components |
|--------|-------|------------|
| **Global Masters Dashboard** | `/platform/masters` | Tabbed: Countries, States, Cities, Employment Types, Genders, Marital Statuses, Leave Categories, Punch Types, Attendance Statuses |
| **Subscription Plans** | `/platform/plans` | Plan cards, feature limit matrix editor, inline validation |
| **Features Catalog** | `/platform/features` | Feature code, description, default limit, metered flag |
| **Notification Templates** | `/platform/notifications/templates` | Template editor with Handlebars preview, locale tabs |
| **Workflow Templates** | `/platform/workflows/templates` | Visual step builder (sequential/parallel), approver type selector |
| **Tenant Subscription Management** | `/platform/tenants/{id}/subscription` | Plan dropdown, custom limit overrides, trial extension button |
| **Billing Dashboard** | `/platform/billing` | KPI cards, charts (MRR, ARR, Churn), tenant table with status badges |

### 11.5 Frontend UI (Tenant Admin)

| Screen | Route | Components |
|--------|-------|------------|
| **Subscription & Usage** | `/settings/subscription` | Current plan card, usage bars (employees, branches, API calls), "Upgrade" CTA (redirects to billing portal or Platform Admin contact) |
| **Organization Profile** | `/settings/organization` | **Updated**: Country/State/City dropdowns from global APIs. Timezone from global list. Currency from global list. |

---

## Phase 12 — Org & Core HR Deepening (Migrations V41–V55)

**Objective:** Complete the Organization model and Employee 360° profile with statutory compliance.

### 12.1 Database Migrations

| Migration | Tables Created | Schema | Key Design Decisions |
|-----------|----------------|--------|---------------------|
| **V41** | `org_divisions`, `org_teams`, `org_team_members` | `vrmhr_org` | Division: tenant-owned, distinct from Department. Team: hierarchical (parent_team_id), lead_employee_id FK. Team Members: many-to-many (employee_id, team_id, role: LEAD/MEMBER, effective_from/to). **RLS ENABLED.** |
| **V42** | `org_job_grades`, `org_cost_centers`, `org_positions` | `vrmhr_org` | Grade: grade_code, level (1-20), salary_band_min/max, currency_id FK (sys_currencies). Cost Center: hierarchical, manager_employee_id. Position: title, grade_id, department_id, location_id, fte_budget, status (OPEN/FILLED/ON_HOLD), incumbent_employee_id (unique when FILLED). **RLS ENABLED.** |
| **V43** | `emp_employee_education` | `vrmhr_emp` | degree, institution, field_of_study, start_date, end_date, grade/cgpa, is_highest (partial unique per employee). **RLS ENABLED.** |
| **V44** | `emp_employee_family` | `vrmhr_emp` | relation (SPOUSE/CHILD/PARENT/SIBLING/DOMESTIC_PARTNER/OTHER), name, date_of_birth, gender_id FK (sys_genders), marital_status_id FK (sys_marital_statuses), is_nominee, is_dependent, contact_number, id_type (PAN/AADHAAR/PASSPORT), id_value_encrypted, verification_status. **RLS ENABLED.** |
| **V45** | `emp_employee_bank_accounts` | `vrmhr_emp` | account_holder_name, account_number_encrypted, ifsc, bank_name, branch, account_type (SAVINGS/CURRENT), is_primary (partial unique), is_verified, verified_at, verified_by. **RLS ENABLED.** `account_number_encrypted` uses AES-GCM with tenant-specific DEK (envelope encryption). |
| **V46** | `emp_employee_statutory_ids` | `vrmhr_emp` | id_type (PAN/AADHAAR/UAN/PASSPORT/DRIVING_LICENSE/VOTER_ID), id_value_encrypted, masked_value (e.g., `ABCD****1234`), verification_status (UNVERIFIED/VERIFIED/REJECTED), verified_at, verified_by, source (EMPLOYEE_UPLOAD/HR_VERIFIED). **RLS ENABLED.** **Field-level security:** `EMPLOYEE_STATUTORY_READ` permission required to decrypt. Audit on every decrypt. |
| **V47** | `emp_employee_lifecycle_events` | `vrmhr_emp` | event_type (PROBATION_START, PROBATION_END, CONFIRMATION, TRANSFER, PROMOTION, DEMOTION, SEPARATION, REHIRE, CONTRACT_RENEWAL), effective_date, old_values_JSON, new_values_JSON, initiated_by, approved_by, approved_at, workflow_instance_id, remarks. **RLS ENABLED.** Append-only (trigger like `emp_employee_history`). |
| **V48** | `emp_exit_process`, `emp_exit_clearance_items` | `vrmhr_emp` | Exit: employee_id, resignation_date, last_working_day, exit_type (RESIGNATION/TERMINATION/RETIREMENT/DEATH/ABSCONDING), notice_period_days, clearance_status (PENDING/IN_PROGRESS/COMPLETE), final_settlement_status, exit_interview_notes. Clearance Items: category (ASSET/ACCESS/FINANCE/HR/IT), item_name, status, cleared_by, cleared_at. **RLS ENABLED.** |
| **V49** | **Probation Configuration** — Add to `org_employment_types` (or new `org_probation_policies`): `probation_period_months`, `confirmation_review_before_days`, `auto_confirm_enabled`. | `vrmhr_org` | Tenant configures per employment type. Scheduler job triggers review reminders. |
| **V50** | **Org Chart Materialized View** — `org_org_chart_mv` (employee_id, employee_code, name, designation, department, manager_id, level, path, child_count). Refreshed on employee/manager change. | `vrmhr_org` | Read-optimized for chart rendering. **RLS ENABLED** via underlying tables. |
| **V51** | **Department/Designation/Grade Sync** — Add `job_grade_id` FK to `org_designations`. Add `cost_center_id` FK to `org_departments`. | `vrmhr_org` | Enables position budgeting and cost center reporting. |
| **V52** | **Employee Profile Extension** — Add to `emp_employees`: `marital_status_id` FK, `blood_group`, `disability_status`, `ex_serviceman`, `passport_number_encrypted`, `passport_expiry`, `driving_license_encrypted`, `driving_license_expiry`. | `vrmhr_emp` | Sensitive fields encrypted. Field-level permissions. |
| **V53** | **Nomination for Statutory Benefits** — Add `nomination_details_JSON` to `emp_employee_family` (PF nominee %, Gratuity nominee %, Life Insurance nominee %). | `vrmhr_emp` | JSONB for flexible nomination rules per benefit. |
| **V54** | **Document Categories (Global)** — `sys_document_categories` (seeded: ID_PROOF, ADDRESS_PROOF, EDUCATION, EXPERIENCE, BANK, STATUTORY, MEDICAL, OTHER). `emp_employee_documents` adds `document_category_id` FK. | `vrmhr_sys` / `vrmhr_emp` | Global category, tenant document links to it. |
| **V55** | **Data Migration & Backfill** — Migrate existing `Employee.qualification` → `emp_employee_education` (one row). Populate `org_positions` from current designations (one position per designation). Backfill `job_grade_id` from designation mapping. | — | One-time migration. Idempotent. |

### 12.2 Backend APIs (Tenant)

| Endpoint | Permission | Description |
|----------|------------|-------------|
| `GET/POST/PUT /api/v1/org/divisions` | `ORG_DIVISION_READ/WRITE` | Division CRUD |
| `GET/POST/PUT /api/v1/org/teams` | `ORG_TEAM_READ/WRITE` | Team CRUD + hierarchy |
| `POST /api/v1/org/teams/{id}/members` | `ORG_TEAM_WRITE` | Add member (role, effective dates) |
| `GET/POST/PUT /api/v1/org/job-grades` | `ORG_JOB_GRADE_READ/WRITE` | Grade CRUD with salary bands |
| `GET/POST/PUT /api/v1/org/cost-centers` | `ORG_COST_CENTER_READ/WRITE` | Cost center CRUD |
| `GET/POST/PUT /api/v1/org/positions` | `ORG_POSITION_READ/WRITE` | Position CRUD, incumbent assignment |
| `GET /api/v1/org/chart?rootEmployeeId=` | `ORG_CHART_READ` | Nested org chart JSON |
| `GET /api/v1/employees/{id}/hierarchy?depth=3` | `EMPLOYEE_READ_TEAM` | Ancestors + descendants |
| `GET/POST/PUT /api/v1/employees/{id}/education` | `EMPLOYEE_WRITE` | Education subresource |
| `GET/POST/PUT /api/v1/employees/{id}/family` | `EMPLOYEE_WRITE` + `EMPLOYEE_FAMILY_READ` | Family/nominee subresource (HR only for nominee fields) |
| `GET/POST/PUT /api/v1/employees/{id}/bank-accounts` | `EMPLOYEE_WRITE` + `EMPLOYEE_BANK_READ` | Bank accounts (encrypted, HR only) |
| `GET/POST/PUT /api/v1/employees/{id}/statutory-ids` | `EMPLOYEE_WRITE` + `EMPLOYEE_STATUTORY_READ` | **Field-level**: only HR_ADMIN with `EMPLOYEE_STATUTORY_READ` sees decrypted values |
| `GET/POST /api/v1/employees/{id}/lifecycle-events` | `EMPLOYEE_WRITE` + `EMPLOYEE_LIFECYCLE_READ` | Lifecycle event log |
| `POST /api/v1/employees/{id}/probation-review` | `EMPLOYEE_WRITE` | Trigger confirmation review |
| `POST /api/v1/employees/{id}/exit` | `EMPLOYEE_WRITE` | Initiate exit process |
| `GET/PUT /api/v1/employees/{id}/exit/clearance` | `EMPLOYEE_WRITE` | Clearance checklist |

### 12.3 Frontend UI (Tenant)

| Screen | Route | Components |
|--------|-------|------------|
| **Organization Structure** | `/organization/structure` | Tabs: Departments, Divisions, Teams, Job Grades, Cost Centers, Positions |
| **Org Chart** | `/organization/chart` | Interactive D3/React Flow chart (zoom, pan, search, expand/collapse). Data from `/api/v1/org/chart`. |
| **Employee Profile — Education** | `/employees/{id}/education` | Timeline view, add/edit degree, "Highest" badge |
| **Employee Profile — Family & Nominees** | `/employees/{id}/family` | Card grid, nominee badges (PF, Gratuity, Insurance %), encrypted ID fields (masked) |
| **Employee Profile — Bank Accounts** | `/employees/{id}/bank-accounts` | Masked account numbers, "Verify" action (HR only), primary badge |
| **Employee Profile — Statutory IDs** | `/employees/{id}/statutory-ids` | **Restricted**: Only HR_ADMIN with permission sees "Reveal" button (audit logged). Masked by default. |
| **Employee Lifecycle** | `/employees/{id}/lifecycle` | Timeline: Probation → Confirmation → Transfers → Promotions → Exit. Actions: "Start Probation Review", "Record Promotion", "Initiate Exit". |
| **Exit Process** | `/employees/{id}/exit` | Wizard: Resignation details → Clearance checklist (IT, Finance, HR, Assets) → Final settlement → Exit interview. |
| **Position Management** | `/organization/positions` | Table: Position, Grade, Department, Location, FTE, Incumbent, Status. "Create Position", "Assign Incumbent". |

---

## Phase 13 — Advanced Time & Leave (Migrations V56–V70)

**Objective:** Production-grade attendance, leave, and shift features for Indian compliance.

### 13.1 Database Migrations

| Migration | Tables Created | Schema | Key Design Decisions |
|-----------|----------------|--------|---------------------|
| **V56** | `att_overtime_policies`, `att_overtime_entries` | `vrmhr_att` | Policy: eligibility (employment_type_ids), daily/weekly/monthly caps, rates (multiplier: 1.5x/2x/3x), approval_required. Entry: employee_id, attendance_date, ot_minutes, ot_type (WEEKDAY/WEEKEND/HOLIDAY), policy_id, approval_status (PENDING/APPROVED/REJECTED), approved_by, approved_at. **RLS ENABLED.** |
| **V57** | `att_missing_punches` | `vrmhr_att` | employee_id, attendance_date, expected_check_in, expected_check_out, actual_check_in, actual_check_out, gap_in_minutes, gap_out_minutes, status (AUTO_DETECTED, REGULARIZED, IGNORED), detected_at, regularization_request_id FK. Scheduler job populates daily. **RLS ENABLED.** |
| **V58** | **Check-in Source Enhancement** — Alter `att_records`: `check_in_source`/`check_out_source` enum expanded: `SELF_MOBILE`, `SELF_WEB`, `KIOSK`, `BIOMETRIC`, `API`, `HR_MANUAL`. Add `device_id`, `ip_address`, `geo_lat`, `geo_lng` (nullable). | `vrmhr_att` | Backward compatible: existing `SELF` → `SELF_WEB`. Mobile app sends `SELF_MOBILE`. |
| **V59** | **Leave Category Link** — Alter `lev_leave_policies`: add `leave_category_id` FK to `sys_leave_categories`. Seed tenant policies with category mapping. | `vrmhr_lev` | Enables statutory reporting (e.g., "Maternity leave days used"). |
| **V60** | `lev_leave_encashment_requests`, `lev_leave_encashment_policies` | `vrmhr_lev` | Policy: leave_type_id, max_encashment_percent, eligibility_months, encashment_rate (BASIC/GROSS/CUSTOM), financial_year_applicability. Request: employee_id, leave_type_id, days_requested, encashment_value, status (PENDING/APPROVED/REJECTED/PROCESSED), approved_by, approved_at, processed_at. Ledger `entry_type` adds `ENCASHMENT`. **RLS ENABLED.** |
| **V61** | `lev_leave_approval_stages`, `lev_leave_approval_workflows` | `vrmhr_lev` | Workflow: policy_id, workflow_template_id (FK sys_workflow_templates), version. Stages: stage_order, approver_type (MANAGER, SKIP_LEVEL, HR, DESIGNATION, USER_GROUP), approver_config_JSON, is_mandatory, escalation_hours, auto_approve_on_escalation. Replaces decoration-only flags. **RLS ENABLED.** |
| **V62** | `shift_rotation_patterns`, `shift_rotation_assignments` | `vrmhr_shift` | Pattern: name, cycle_days, shift_sequence_JSON (array of {shift_id, days_count}). Assignment: employee_id, pattern_id, pattern_offset (start day in cycle), effective_from, effective_to. Attendance calc resolves shift per date via pattern. **RLS ENABLED.** |
| **V63** | `shift_swap_requests` | `vrmhr_shift` | requester_id, target_employee_id, requester_assignment_id, target_assignment_id, swap_date, status (PENDING/APPROVED/REJECTED/CANCELLED), requested_at, approved_by, approved_at, reason. Policy: max_swaps_per_month, min_notice_hours. **RLS ENABLED.** |
| **V64** | **Department-wise Shift** — Alter `shift_shifts`: add `applicable_department_id` FK (nullable). Assignment validates employee's department matches. | `vrmhr_shift` | Complements existing `applicable_work_location_id`. Both can be set (AND logic). |
| **V65** | **Compensatory Off Auto-Generation** — Add to `att_policies`: `comp_off_enabled`, `comp_off_expiry_days`, `comp_off_requires_approval`. Scheduler job: on HOLIDAY/WEEKLY_OFF attendance with PRESENT status → create COMP_OFF leave ledger entry (ACCRUAL). | `vrmhr_att` / `vrmhr_lev` | Integrates attendance + leave. Comp-off leave type linked to `sys_leave_categories` (COMPENSATORY). |
| **V66** | **Maternity/Paternity Leave Entitlement** — `lev_maternity_paternity_policies` (leave_type_id, max_weeks, eligibility_months, salary_percent, requires_medical_certificate, pre_delivery_weeks, post_delivery_weeks). | `vrmhr_lev` | Statutory compliance. Separate from general leave policy. |
| **V67** | **Leave Carry-Forward & Expiry Job** — Scheduler job (monthly/yearly) processes `lev_leave_policies` with `carryForwardEnabled`. Creates `CARRY_FORWARD_IN/OUT` ledger entries. Expiry creates `EXPIRY` entries. Idempotent via `last_accrual_run_at` (already in V26). | `vrmhr_lev` | Uses existing `lev_leave_policies.last_accrual_run_at`. |
| **V68** | **Attendance Overtime Auto-Calculation** — Scheduler job (daily) calculates OT per `att_overtime_policies` for completed attendance records. Creates `att_overtime_entries` in PENDING. | `vrmhr_att` | Runs after attendance period lock or daily for unlocked periods. |
| **V69** | **Missing Punch Detection Job** — Scheduler job (daily, early morning) scans previous day attendance: expected check-in/out from shift vs actual. Creates `att_missing_punches` rows. | `vrmhr_att` | Configurable grace via policy. |
| **V70** | **Data Migration & Seeding** — Seed `sys_leave_categories` with Indian statutory defaults. Map existing tenant `lev_leave_policies` to categories. Seed `sys_workflow_templates` (STANDARD_SINGLE_STAGE, MULTI_STAGE_MANAGER_HR). Create default workflows for existing tenants. | — | Idempotent. Platform Admin can re-run. |

### 13.2 Backend APIs (Tenant)

| Endpoint | Permission | Description |
|----------|------------|-------------|
| `GET/PUT /api/v1/attendance/policies/overtime` | `ATTENDANCE_POLICY_READ/WRITE` | OT policy CRUD |
| `GET /api/v1/attendance/overtime?employeeId&from&to` | `ATTENDANCE_READ` | OT entries list |
| `POST /api/v1/attendance/overtime/{id}/approve` | `ATTENDANCE_WRITE` | Approve OT |
| `GET /api/v1/attendance/missing-punches?from&to` | `ATTENDANCE_READ` | Missing punch list |
| `POST /api/v1/attendance/missing-punches/{id}/regularize` | `ATTENDANCE_WRITE` | Link to regularization |
| `GET/PUT /api/v1/leave/policies/{id}/workflow` | `LEAVE_POLICY_WRITE` | Configure approval stages |
| `GET/POST /api/v1/leave/encashment` | `LEAVE_BALANCE_ADJUST` | Encashment requests |
| `POST /api/v1/leave/encashment/{id}/approve` | `LEAVE_BALANCE_ADJUST` | Approve encashment |
| `GET/POST/PUT /api/v1/shifts/rotation-patterns` | `SHIFT_WRITE` | Rotation pattern CRUD |
| `POST /api/v1/shifts/rotation-assignments` | `SHIFT_ASSIGNMENT_WRITE` | Assign rotation to employee |
| `POST /api/v1/shifts/swap` | `SHIFT_SWAP_CREATE` (Employee) | Request shift swap |
| `GET /api/v1/shifts/swap?status=` | `SHIFT_SWAP_REVIEW` (Manager/HR) | Review swaps |
| `POST /api/v1/shifts/swap/{id}/approve` | `SHIFT_SWAP_REVIEW` | Approve swap |
| `GET/PUT /api/v1/leave/policies/maternity-paternity` | `LEAVE_POLICY_WRITE` | Statutory leave policy |

### 13.3 Frontend UI (Tenant)

| Screen | Route | Components |
|--------|-------|------------|
| **Overtime Management** | `/attendance/overtime` | Policy config card, OT entries table (filter by status), bulk approve |
| **Missing Punches** | `/attendance/missing-punches` | Auto-detected list, "Regularize" action (links to regularization flow) |
| **Leave Approval Workflow Builder** | `/leave/policies/{id}/workflow` | Visual stage editor (drag-drop), approver type selector, escalation timer |
| **Leave Encashment** | `/leave/encashment` | Policy config, employee requests table, approve/process |
| **Shift Rotation Patterns** | `/shifts/rotation-patterns` | Pattern designer (calendar view), assignment wizard |
| **Shift Swap** | `/shifts/swap` | Employee: "Request Swap" (date picker, colleague search). Manager/HR: review queue. |
| **Maternity/Paternity Policy** | `/leave/policies/maternity` | Statutory config form (weeks, eligibility, salary %, medical cert). |
| **Compensatory Off** | `/attendance/policies/comp-off` | Toggle, expiry days, approval requirement. Dashboard shows accrued comp-off. |

---

## 4. Traceability Matrix

| Audit Gap ID (from SAAS_FOUNDATION_GAPS.md) | Phase | Workstream | Migration(s) | API(s) | Frontend |
|---------------------------------------------|-------|------------|--------------|--------|----------|
| **Global Masters: Countries** | 11 | Global Masters | V31 | `GET /api/v1/platform/countries` | Platform: `/platform/masters` (Countries tab) |
| **Global Masters: Indian States/UTs** | 11 | Global Masters | V31 | `GET /api/v1/platform/states` | Platform: `/platform/masters` (States tab); Tenant: Org Profile dropdowns |
| **Global Masters: Cities** | 11 | Global Masters | V31 | `GET /api/v1/platform/cities` | Tenant: Org Profile dropdowns |
| **Global Masters: Currencies** | 11 | Global Masters | V32 | `GET /api/v1/platform/currencies` | Tenant: Org Profile dropdown |
| **Global Masters: Languages** | 11 | Global Masters | V32 | `GET /api/v1/platform/languages` | Future i18n |
| **Global Masters: TimeZones** | 11 | Global Masters | V32 | `GET /api/v1/platform/timezones` | Tenant: Org Profile dropdown |
| **Global Masters: Date/Number Formats** | 11 | Global Masters | V32 | `GET /api/v1/platform/date-formats` | Tenant: Org Profile dropdown |
| **System Codes / Lookups** | 11 | Global Masters | V33 | `GET /api/v1/platform/codes/{setCode}` | Replaces hardcoded enums in FE |
| **Employment Types (Global)** | 11 | Global Masters | V34 | `GET /api/v1/platform/employment-types` | Tenant: Employment Type dropdown references global |
| **Gender Master** | 11 | Global Masters | V34 | `GET /api/v1/platform/genders` | Employee form dropdown |
| **Marital Status Master** | 11 | Global Masters | V34 | `GET /api/v1/platform/marital-statuses` | Family form dropdown |
| **Attendance Punch Types** | 11 | Global Masters | V35 | `GET /api/v1/platform/punch-types` | Check-in source tracking (V58) |
| **Leave Categories (Global)** | 11 | Global Masters | V35 | `GET /api/v1/platform/leave-categories` | Leave Policy links to category |
| **Workflow Templates** | 11 | Global Masters | V39 | `GET/POST/PUT /api/v1/platform/workflow-templates` | Platform: `/platform/workflows/templates` |
| **Notification Templates** | 11 | Global Masters | V38 | `GET/POST/PUT /api/v1/platform/notification-templates` | Platform: `/platform/notifications/templates` |
| **Tenant Subscriptions** | 11 | SaaS Commerce | V36, V37 | `POST /api/v1/platform/tenants/{id}/subscription` | Platform: `/platform/tenants/{id}/subscription` |
| **Subscription Plans** | 11 | SaaS Commerce | V36 | `GET/POST/PUT /api/v1/platform/subscription-plans` | Platform: `/platform/plans` |
| **Feature Limits / Usage** | 11 | SaaS Commerce | V37 | `GET /api/v1/tenant/subscription`, `GET /api/v1/tenant/usage` | Tenant: `/settings/subscription` |
| **Trial Management** | 11 | SaaS Commerce | V37 | `POST /api/v1/platform/tenants/{id}/trial-extend` | Platform: Tenant detail → Extend Trial |
| **Divisions** | 12 | Org Depth | V41 | `GET/POST/PUT /api/v1/org/divisions` | `/organization/structure` (Divisions tab) |
| **Teams** | 12 | Org Depth | V41 | `GET/POST/PUT /api/v1/org/teams` | `/organization/structure` (Teams tab) |
| **Job Grades/Levels** | 12 | Org Depth | V42 | `GET/POST/PUT /api/v1/org/job-grades` | `/organization/structure` (Grades tab) |
| **Cost Centers** | 12 | Org Depth | V42 | `GET/POST/PUT /api/v1/org/cost-centers` | `/organization/structure` (Cost Centers tab) |
| **Positions** | 12 | Org Depth | V42 | `GET/POST/PUT /api/v1/org/positions` | `/organization/positions` |
| **Org Chart API** | 12 | Org Depth | V50 | `GET /api/v1/org/chart` | `/organization/chart` (interactive) |
| **Reporting Hierarchy API** | 12 | Org Depth | — | `GET /api/v1/employees/{id}/hierarchy` | Manager dashboard → Team hierarchy |
| **Employee Education** | 12 | Core HR | V43 | `GET/POST/PUT /api/v1/employees/{id}/education` | `/employees/{id}/education` |
| **Family/Nominee Details** | 12 | Core HR | V44, V53 | `GET/POST/PUT /api/v1/employees/{id}/family` | `/employees/{id}/family` |
| **Bank Account Details** | 12 | Core HR | V45 | `GET/POST/PUT /api/v1/employees/{id}/bank-accounts` | `/employees/{id}/bank-accounts` |
| **Statutory IDs (PAN/Aadhaar/UAN)** | 12 | Core HR | V46, V52 | `GET/POST/PUT /api/v1/employees/{id}/statutory-ids` | `/employees/{id}/statutory-ids` (restricted) |
| **Employee Lifecycle Events** | 12 | Core HR | V47 | `GET/POST /api/v1/employees/{id}/lifecycle-events` | `/employees/{id}/lifecycle` |
| **Probation Management** | 12 | Core HR | V49 | `POST /api/v1/employees/{id}/probation-review` | Lifecycle screen → "Start Review" |
| **Exit/Separation Workflow** | 12 | Core HR | V48 | `POST /api/v1/employees/{id}/exit`, `GET/PUT /api/v1/employees/{id}/exit/clearance` | `/employees/{id}/exit` |
| **Overtime Tracking** | 13 | Advanced Time | V56, V68 | `GET/PUT /api/v1/attendance/policies/overtime`, `GET/POST /api/v1/attendance/overtime` | `/attendance/overtime` |
| **Missing Punch Management** | 13 | Advanced Time | V57, V69 | `GET /api/v1/attendance/missing-punches` | `/attendance/missing-punches` |
| **Check-in Source Tracking** | 13 | Advanced Time | V58 | — (extends existing) | Mobile app sends `SELF_MOBILE`; Web sends `SELF_WEB` |
| **Standard Leave Types (Maternity/Paternity/Comp-off)** | 13 | Advanced Leave | V35, V59, V65, V66 | `GET /api/v1/platform/leave-categories`, `GET/PUT /api/v1/leave/policies/maternity-paternity` | Leave Policy → Category dropdown; Maternity policy screen |
| **Leave Encashment** | 13 | Advanced Leave | V60 | `GET/POST /api/v1/leave/encashment` | `/leave/encashment` |
| **Complex Approval Hierarchies** | 13 | Advanced Leave | V39, V61 | `GET/PUT /api/v1/leave/policies/{id}/workflow` | `/leave/policies/{id}/workflow` (visual builder) |
| **Rotational Shifts** | 13 | Advanced Shift | V62 | `GET/POST/PUT /api/v1/shifts/rotation-patterns` | `/shifts/rotation-patterns` |
| **Shift Swapping** | 13 | Advanced Shift | V63 | `POST /api/v1/shifts/swap`, `POST /api/v1/shifts/swap/{id}/approve` | `/shifts/swap` |
| **Department-wise Shift Allocation** | 13 | Advanced Shift | V64 | — (extends shift assignment validation) | Shift create/edit → Department dropdown |

---

## 5. Test Strategy

### 5.1 Global Masters — Tenant Non-Editability

**Objective:** Prove tenants **cannot** create/update/delete global master records.

| Test Case | Method | Expected Result |
|-----------|--------|-----------------|
| **TC-GM-01** | Tenant JWT + `POST /api/v1/platform/countries` | `403 FORBIDDEN` (requires `PLATFORM_ADMIN`) |
| **TC-GM-02** | Tenant JWT + `PUT /api/v1/platform/states/{id}` | `403 FORBIDDEN` |
| **TC-GM-03** | Tenant JWT + `DELETE /api/v1/platform/employment-types/{id}` | `403 FORBIDDEN` |
| **TC-GM-04** | Tenant JWT + `POST /api/v1/platform/leave-categories` | `403 FORBIDDEN` |
| **TC-GM-05** | Direct DB `INSERT INTO vrmhr_sys.sys_countries ...` as `vrevium_runtime` | **FAILS** — `vrevium_runtime` has no DML grants on `vrmhr_sys` tables (only `SELECT` via default privileges). |
| **TC-GM-06** | Tenant JWT + `GET /api/v1/platform/countries` | `200 OK` — read-only access works |
| **TC-GM-07** | Tenant creates `org_employment_types` with same code as global | **ALLOWED** — tenant-owned table, no conflict. But UI should suggest global reference. |
| **TC-GM-08** | Platform Admin creates global record, verifies tenant sees it in dropdown | `200 OK` — tenant `GET` returns global + any tenant-local overrides |

**Automation:** Add to `PlatformMasterDataIT` (Spring Boot Test + Testcontainers). Run in CI on every PR.

### 5.2 Field-Level Security — PAN/Aadhaar/UAN (Statutory IDs)

**Objective:** Prove only authorized roles can **decrypt** sensitive identifier values.

| Test Case | Method | Expected Result |
|-----------|--------|-----------------|
| **TC-FLS-01** | `EMPLOYEE` JWT + `GET /api/v1/employees/{id}/statutory-ids` | `200 OK` — returns **masked values only** (`ABCD****1234`). No `id_value_encrypted` in response. |
| **TC-FLS-02** | `MANAGER` JWT (no `EMPLOYEE_STATUTORY_READ`) + same endpoint | `200 OK` — masked only. |
| **TC-FLS-03** | `HR_ADMIN` JWT **without** `EMPLOYEE_STATUTORY_READ` + same endpoint | `200 OK` — masked only. |
| **TC-FLS-04** | `HR_ADMIN` JWT **with** `EMPLOYEE_STATUTORY_READ` + same endpoint | `200 OK` — **decrypted values** in `id_value` field. Audit event `STATUTORY_ID_VIEWED` recorded with `actor_user_id`, `entity_id`, `ip_address`. |
| **TC-FLS-05** | `HR_ADMIN` with permission + `PUT /api/v1/employees/{id}/statutory-ids` (update) | `200 OK` — new value encrypted. Audit `STATUTORY_ID_UPDATED`. |
| **TC-FLS-06** | Direct DB `SELECT id_value_encrypted FROM emp_employee_statutory_ids` as `vrevium_runtime` | Returns ciphertext. **No plaintext in DB.** |
| **TC-FLS-07** | `PLATFORM_ADMIN` + same endpoint | `403 FORBIDDEN` — no tenant context. |
| **TC-FLS-08** | Tenant user with `EMPLOYEE_STATUTORY_READ` accesses **another tenant's** employee | `404 NOT_FOUND` — RLS blocks cross-tenant. |

**Encryption Verification:**
- Unit test: `StatutoryIdEncryptionService` — encrypt → decrypt roundtrip.
- Integration test: Verify `id_value_encrypted` ≠ plaintext, `masked_value` matches regex `^[A-Z0-9]{4}\*{4}[A-Z0-9]{4}$`.
- Penetration test: Attempt SQL injection via `id_value` input — parameterized queries prevent.

### 5.3 Tenant Isolation — Cross-Tenant Access Attempts

**Objective:** Verify RLS + composite FKs block all cross-tenant vectors.

| Test Case | Vector | Expected |
|-----------|--------|----------|
| **TC-TI-01** | Tenant A JWT + `GET /api/v1/employees/{tenantB_employee_id}` | `404 NOT_FOUND` |
| **TC-TI-02** | Tenant A JWT + `POST /api/v1/employees` with `department_id` from Tenant B | `400 VALIDATION_ERROR` (FK violation) |
| **TC-TI-03** | Tenant A JWT + `GET /api/v1/attendance?employeeId={tenantB_emp}` | `404 NOT_FOUND` (employee not found in tenant A) |
| **TC-TI-04** | Tenant A JWT + `POST /api/v1/leave/requests` with `leaveTypeId` from Tenant B | `400 VALIDATION_ERROR` (FK violation) |
| **TC-TI-05** | Direct DB: `SET LOCAL app.tenant_id = 'tenantA'; SELECT * FROM emp_employees WHERE tenant_id = 'tenantB'` | **0 rows** — RLS filters. |
| **TC-TI-06** | Background job (scheduler) runs without `app.tenant_id` set | Job **fails fast** — `TenantAwareTransactionCallback` enforces context. |

### 5.4 Subscription & Feature Limits Enforcement

| Test Case | Scenario | Expected |
|-----------|----------|----------|
| **TC-SUB-01** | Tenant on FREE plan (max 10 employees) creates 11th employee | `409 FEATURE_LIMIT_EXCEEDED` — `tenant_feature_usage` check in `EmployeeService.create` |
| **TC-SUB-02** | Tenant exceeds API calls limit (metered feature) | `429 TOO_MANY_REQUESTS` — rate limiter checks `tenant_feature_usage` |
| **TC-SUB-03** | Platform Admin upgrades tenant to PROFESSIONAL (max 500) | Subsequent employee creates succeed. `tenant_subscriptions.plan_id` updated. |
| **TC-SUB-04** | Tenant trial expires, status → `PAST_DUE` | Login blocked (`423 ACCOUNT_LOCKED` with `TRIAL_EXPIRED` code). Platform Admin can extend. |

### 5.5 Leave Approval Workflow — Multi-Stage

| Test Case | Scenario | Expected |
|-----------|----------|----------|
| **TC-WF-01** | Policy with 2 stages: Manager → HR. Employee applies. | Request `PENDING_STAGE_1`. Manager approves → `PENDING_STAGE_2`. HR approves → `APPROVED`. Ledger deduction on final approval. |
| **TC-WF-02** | Escalation: Manager doesn't act in 24h. | Auto-escalate to HR (if `auto_approve_on_escalation=true`) or skip to next stage. Audit `WORKFLOW_ESCALATED`. |
| **TC-WF-03** | Parallel approval: Two managers (dotted line). | Both must approve (AND logic). Request moves to next stage only when all parallel approvers act. |
| **TC-WF-04** | Rejection at stage 2. | Request `REJECTED`. Ledger **no deduction**. Notification to employee. |

### 5.6 Shift Rotation & Swap — Correctness

| Test Case | Scenario | Expected |
|-----------|----------|----------|
| **TC-SR-01** | 4-on-4-off pattern assigned to employee. Attendance date = day 3 of cycle. | `att_records.shift_id` = correct shift from pattern. |
| **TC-SR-02** | Shift swap approved. Both employees' assignments updated for swap date only. | Original assignments unchanged. New `att_records` on swap date use swapped shifts. |
| **TC-SR-03** | Swap request during locked attendance period. | `409 ATTENDANCE_PERIOD_LOCKED` — blocked. |

### 5.7 Audit Trail Integrity

| Test Case | Table | Expected |
|-----------|-------|----------|
| **TC-AUD-01** | `emp_employee_history`, `att_attendance_history`, `lev_leave_ledger`, `lev_leave_approvals`, `audit_events` | `UPDATE`/`DELETE` → **Exception** (`restrict_violation`). Only `AuditRetentionJob` with `app.audit_purge=on` can delete `audit_events`. |
| **TC-AUD-02** | `tenant_status_history` | Append-only. Platform Admin status change → new row. No update/delete. |

---

## 6. Implementation Sequencing & Dependencies

```mermaid
graph TD
    V31[V31: Countries/States/Cities] --> V32[V32: Currencies/Languages/TimeZones]
    V32 --> V33[V33: Code Sets]
    V33 --> V34[V34: Employment Types/Genders/Marital]
    V34 --> V35[V35: Leave Categories/Punch Types/Att Statuses]
    V35 --> V36[V36: Subscription Plans/Features]
    V36 --> V37[V37: Tenant Subscriptions/Usage]
    V37 --> V38[V38: Notification Templates]
    V38 --> V39[V39: Workflow Templates]
    V39 --> V40[V40: Onboarding Defaults]

    V40 --> V41[V41: Divisions/Teams]
    V41 --> V42[V42: Job Grades/Cost Centers/Positions]
    V42 --> V43[V43: Employee Education]
    V43 --> V44[V44: Family/Nominee]
    V44 --> V45[V45: Bank Accounts]
    V45 --> V46[V46: Statutory IDs]
    V46 --> V47[V47: Lifecycle Events]
    V47 --> V48[V48: Exit Process]
    V48 --> V49[V49: Probation Config]
    V49 --> V50[V50: Org Chart MV]
    V50 --> V51[V51: Dept/Designation/Grade Sync]
    V51 --> V52[V52: Employee Profile Extensions]
    V52 --> V53[V53: Nomination JSON]
    V53 --> V54[V54: Document Categories]
    V54 --> V55[V55: Data Migration]

    V35 --> V56[V56: Overtime Policy/Entries]
    V56 --> V57[V57: Missing Punches]
    V57 --> V58[V58: Check-in Source Enhancement]
    V58 --> V59[V59: Leave Category Link]
    V59 --> V60[V60: Leave Encashment]
    V60 --> V61[V61: Approval Workflows]
    V61 --> V62[V62: Shift Rotation]
    V62 --> V63[V63: Shift Swap]
    V63 --> V64[V64: Dept-wise Shift]
    V64 --> V65[V65: Comp-Off Auto-Gen]
    V65 --> V66[V66: Maternity/Paternity Policy]
    V66 --> V67[V67: Carry-Forward/Expiry Job]
    V67 --> V68[V68: OT Auto-Calc Job]
    V68 --> V69[V69: Missing Punch Detection Job]
    V69 --> V70[V70: Data Migration/Seeding]
```

**Critical Path:** V31–V40 (Global Foundation) → V41–V55 (Org/HR Deepening) → V56–V70 (Advanced Time/Leave).  
**Parallelizable:** V31–V35 can run in parallel (independent tables). V41–V48 can run in parallel after V40. V56–V64 can run in parallel after V35+V39.

---

## 7. Rollback & Migration Safety

| Migration | Rollback Strategy | Data Risk |
|-----------|-------------------|-----------|
| V31–V35 (Global Masters) | `DROP TABLE` — no tenant data references yet. | **None** — new tables only. |
| V36–V37 (Subscriptions) | `DROP TABLE` — but `tenant_subscriptions` will have data after V40. **Do not rollback after V40 runs.** | **Medium** — backup `tenant_subscriptions` before V37. |
| V38–V39 (Templates) | `DROP TABLE` — no tenant data. | **None**. |
| V40 (Onboarding Defaults) | **Irreversible** — updates provisioning logic. Test in staging first. | **Low** — logic change only. |
| V41–V48 (Org/HR Tables) | `DROP TABLE` — but V55 migrates data. **Rollback only before V55.** | **High after V55** — backup `emp_employees` before V55. |
| V49–V55 (Extensions/Migration) | V55 is data migration — provide `DOWN` script to reverse (delete inserted education rows, drop positions). | **Medium** — test DOWN script. |
| V56–V70 (Time/Leave) | Mostly additive. V65/V67/V68/V69 add scheduler jobs — disable via config if rollback needed. | **Low** — scheduler jobs configurable. |

**Pre-Migration Checklist (per migration):**
1. Run on staging clone of production DB.
2. Verify `vrevium_runtime` grants applied.
3. Verify RLS policies enabled + `FORCE`.
4. Run cross-tenant isolation test suite.
5. Run OpenAPI contract test (`OpenApiContractIT`).
6. Only then promote to production.

---

## 8. Out-of-Scope Enforcement (Per PRD §1.3)

The following **will NOT be implemented** in any phase above. If they appear in future requests, they must be rejected with "Out of Scope per PRD".

| Feature | Explicit PRD Exclusion | Audit Reference |
|---------|------------------------|-----------------|
| Payroll Processing | §1.3: "Payroll processing" | Gap Report §4 |
| Salary Calculations | §1.3: "Salary calculations" | Gap Report §4 |
| Recruitment / ATS | §1.3: "Recruitment and applicant tracking" | Gap Report §4 |
| Performance Management | §1.3: "Performance management" / "Employee appraisal" | Gap Report §4 |
| Expense Management | §1.3: "Expense management" | Gap Report §4 |
| Asset Management | §1.3: "Asset management" | Gap Report §4 |
| Project Management | §1.3: "Project management" | Gap Report §4 |
| Biometric Hardware Integration | §1.3: "Biometric hardware integrations" / §8.3 | Gap Report §4 |
| AI-based HR Features | §1.3: "AI-based HR features" | Gap Report §4 |
| Advanced BI / Analytics | §1.3: "Advanced business intelligence" | Gap Report §4 |

> **Note:** "Check-in source tracking" (V58) includes `BIOMETRIC` as a **source type enum value** for software-level attribution only. No hardware driver, SDK, or device communication is included. This distinction is intentional and compliant.