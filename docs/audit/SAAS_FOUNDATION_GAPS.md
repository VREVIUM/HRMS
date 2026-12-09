# Vrevium HRIS — SaaS Foundation & Master Data Audit Report

**Audit Date:** 2026-12-09  
**Auditor:** Principal SaaS Architect & Lead Systems Auditor  
**Scope:** Database (Migrations V1–V30), Backend APIs (`platform`, `tenant`, `org`, `emp`, `att`, `lev`, `shift` modules), Frontend Structure  
**Reference Documents:** `README.md` (Sections 1.3, 4, 12), `docs/API_DESIGN.md`, `docs/DATABASE_DESIGN.md`

---

## 1. Executive Summary

### Overall Readiness Assessment: **Standalone App → Enterprise SaaS Gap: HIGH**

The Vrevium HRIS codebase (Phases 1–10 complete) is a **functionally stable, well-architected multi-tenant HR operations system** with strong tenant isolation (RLS + composite FKs), append-only audit trails, and clean modular boundaries. However, it **lacks the Global/Platform-level foundation and standard HR masters** required to operate as a true Enterprise SaaS platform.

| Dimension | Current State | Enterprise SaaS Expectation | Gap Severity |
|-----------|---------------|----------------------------|--------------|
| **Global Masters** | Only `sys_app_settings` (key-value JSON) and global roles/permissions | Structured master tables for Country, State, Currency, Language, TimeZone, Employment Types, Gender, Marital Status, Leave Categories, Punch Types, etc. | **Critical** |
| **Tenant SaaS Commerce** | Tenant registry + status (ACTIVE/SUSPENDED) | Subscription plans, feature limits, usage metering, billing integration points | **Critical** |
| **Organization Depth** | Departments, Designations, Branches, Work Locations, Employment Types (all tenant-owned) | Divisions, Teams, Job Grades/Levels, Cost Centers, Positions, Org Chart API | **High** |
| **Core HR Completeness** | Basic profile, address, contacts, documents, qualification, experience | Education, Family/Nominee, Bank Accounts, Statutory IDs (PAN/Aadhaar/UAN) with field-level security, Full Lifecycle (Probation→Confirmation→Transfer→Promotion→Exit) | **High** |
| **Time & Leave Maturity** | Attendance (check-in/out, regularization, policy, locks), Leave (types, policies, balances, ledger, single-stage approval), Shifts (definitions, assignments) | Overtime tracking, Missing punch workflow, Maternity/Paternity/Comp-off leave types, Leave encashment, Multi-stage approval hierarchies, Rotational shifts, Shift swapping | **Medium-High** |

**Key Architectural Strength:** Tenant isolation is correctly enforced at the database layer (RLS + composite FKs + `vrevium_runtime` role with `NOBYPASSRLS`). No cross-tenant leakage vectors found in current code.

**Key Architectural Risk:** All "master data" (Employment Types, Gender, Leave Types, Shift codes, etc.) is **tenant-owned**, forcing every new tenant to re-create standard reference data. No global seeding or inheritance mechanism exists. This violates SaaS efficiency and compliance (e.g., Indian State/UT master must be consistent).

---

## 2. Gap Analysis Table

### 2.1 Platform / Global Masters (System Level)

| Feature/Module | Current State (DB/Backend/Frontend) | Missing Implementation | Severity |
|----------------|-------------------------------------|------------------------|----------|
| **Countries** | Not present. `org_organization_profiles` has free-text `country` (CHAR(2)). No validation, no master. | `sys_countries` table (ISO 3166-1), API: `GET /api/v1/platform/countries`, seeded with 249 codes. Platform Admin CRUD. | **Critical** |
| **Indian States/UTs** | Not present. `org_branches`, `org_work_locations`, `emp_employee_addresses` have free-text `state`. No master, no PIN code validation. | `sys_states` table (36 States/UTs), FK to `sys_countries`. API: `GET /api/v1/platform/states?countryCode=IN`. Seeded. | **Critical** |
| **Cities/Locations** | Not present. Free-text `city` in branches, work locations, addresses. | `sys_cities` table (major Indian cities), FK to `sys_states`. Optional: PIN code mapping. | **High** |
| **Currencies** | Not present. `sys_app_settings` could store default but no structured master. | `sys_currencies` table (ISO 4217), symbol, decimal places, API. Seeded. | **High** |
| **Languages** | Not present. English only hardcoded in UI. | `sys_languages` table (ISO 639-1), RTL flag, API. Seeded. | **Medium** |
| **Time Zones** | Org profile stores `timezone` (IANA string), no validation/master. Default `Asia/Kolkata`. | `sys_timezones` table (IANA tzdb), offset, DST rules, API. Platform Admin manageable. | **High** |
| **Date/Number Formats** | Org profile stores `dateFormat` (e.g., `DD-MM-YYYY`), `weekStart` (1-7). No master. | `sys_date_formats`, `sys_number_formats` tables, locale binding. | **Medium** |
| **System Codes / Lookups** | Not present. Every module uses inline enums or free text. | `sys_code_sets` + `sys_codes` (parent-child), API for dropdowns. Replaces hardcoded enums. | **High** |
| **Employment Types (Global)** | Tenant-owned `org_employment_types`. Each tenant re-creates "Full-time", "Contract", "Intern". | Global `sys_employment_types` (seeded: Permanent, Contract, Intern, Trainee, Consultant). Tenant can *reference* or *extend*. | **Critical** |
| **Gender Master** | Employee.gender = free-text VARCHAR(20). Values: MALE/FEMALE/OTHER (check constraint only in DB). | `sys_genders` table (seeded: Male, Female, Non-binary, Prefer not to say). Localization support. | **High** |
| **Marital Status Master** | Not present. | `sys_marital_statuses` (Single, Married, Divorced, Widowed, Domestic Partner). | **Medium** |
| **Attendance Punch Types** | Implicit: `checkInSource`/`checkOutSource` = `SELF` or `HR`. No master. | `sys_punch_types` (Self Mobile, Self Web, Biometric, Kiosk, HR Manual, API Integration). Extensible. | **Medium** |
| **Leave Categories (Global)** | Tenant-owned `lev_leave_types`. No standard categories. | `sys_leave_categories` (Statutory: Earned, Sick, Casual, Maternity, Paternity; Compensatory; Special). Tenant policies reference category. | **Critical** |
| **Workflow Templates** | Not present. Leave approval is hardcoded single-stage. | `sys_workflow_templates` (JSON definition), versioning, tenant instantiation. | **Medium** |
| **Notification Templates** | Not present. `vrmhr_notif` schema exists but no tables yet. | `sys_notification_templates` (channel: EMAIL/SMS/PUSH/IN_APP), variables, locale variants. | **Medium** |

### 2.2 Tenant Management & SaaS Foundation

| Feature/Module | Current State | Missing Implementation | Severity |
|----------------|---------------|------------------------|----------|
| **Tenant Subscriptions** | `tenant_tenants` has status (ACTIVE/SUSPENDED) only. No plan, no billing cycle, no trial. | `tenant_subscriptions` table (plan_id, status, current_period_start/end, trial_ends_at, payment_method_ref). | **Critical** |
| **Subscription Plans** | Not present. | `sys_subscription_plans` (code, name, price, currency, billing_interval, feature_limits JSON, max_employees, max_branches, is_active). Seeded: Free, Starter, Professional, Enterprise. | **Critical** |
| **Feature Limits / Entitlements** | Not enforced. All tenants get all features. | `tenant_feature_usage` (tenant_id, feature_code, current_value, limit_value, reset_period). API: `GET /api/v1/tenant/usage`. | **Critical** |
| **Tenant Admin Plan/Usage UI** | Not present. Tenant Admin sees only profile/settings. | Tenant Settings → "Subscription" tab: current plan, limits, usage bars, upgrade CTA. | **High** |
| **Platform Billing Admin** | Not present. | Platform Admin → "Billing" dashboard: MRR, churn, plan distribution, overdue tenants. | **Medium** |
| **Trial Management** | Not present. | Trial period (14/30 days), auto-suspend on expiry, trial extension by Platform Admin. | **Medium** |

### 2.3 Organization Management Gaps

| Feature/Module | Current State | Missing Implementation | Severity |
|----------------|---------------|------------------------|----------|
| **Divisions** | Not present. Only Departments (with parent_department_id for hierarchy). | `org_divisions` table (tenant-owned), distinct from Departments. API + UI. | **High** |
| **Teams** | Not present. Manager sees "direct/indirect reports" via recursive CTE on `reporting_manager_id`. No team entity. | `org_teams` (team_id, name, lead_employee_id, parent_team_id). Many-to-many `org_team_members`. API: `GET /api/v1/org/teams`, org chart data. | **High** |
| **Job Grades / Levels** | Not present. Designation is free-text master. No grade/band structure. | `org_job_grades` (grade_code, grade_name, level, min_salary, max_salary, currency_ref). Designation FK to grade. | **High** |
| **Cost Centers** | Not present. | `org_cost_centers` (code, name, parent_cost_center_id, manager_employee_id). Employee FK to cost_center. | **Medium** |
| **Positions** | Not present. Employee has designation but no position control (headcount budget). | `org_positions` (title, grade_id, department_id, location_id, fte_budget, incumbent_employee_id, status: OPEN/FILLED/ON_HOLD). | **High** |
| **Organization Chart API** | Only `GET /api/v1/employees/me/team` (direct reports). No visual hierarchy data. | `GET /api/v1/org/chart?rootEmployeeId=` → nested JSON (employee + children). Supports multiple roots. | **High** |
| **Reporting Hierarchy API** | Recursive CTE used in dashboards. No dedicated API. | `GET /api/v1/employees/{id}/hierarchy?depth=3` → ancestors + descendants. | **Medium** |

### 2.4 Core HR Gaps

| Feature/Module | Current State | Missing Implementation | Severity |
|----------------|---------------|------------------------|----------|
| **Employee Education** | `Employee.qualification` (VARCHAR(200)) + `workExperienceYears` (DECIMAL). Single field. | `emp_employee_education` (degree, institution, field_of_study, start_date, end_date, grade, is_highest). Multiple rows per employee. | **High** |
| **Family / Nominee Details** | Not present. | `emp_employee_family` (relation, name, dob, gender, is_nominee, is_dependent, contact, id_type, id_value). Nomination for PF/Gratuity/Life Insurance. | **High** |
| **Bank Account Details** | Not present. | `emp_employee_bank_accounts` (account_holder_name, account_number, ifsc, bank_name, branch, account_type, is_primary, is_verified). Encryption at rest for account_number. | **Critical** |
| **Statutory Identifiers (PAN, Aadhaar, UAN)** | **Explicitly excluded** in README §7.2: "Aadhaar, PAN, bank information and other highly sensitive identifiers are outside the initial scope." | `emp_employee_statutory_ids` (id_type: PAN/AADHAAR/UAN/PASSPORT/DRIVING_LICENSE, id_value_encrypted, masked_value, verification_status, verified_at, verified_by). **Field-level access control**: only HR_ADMIN + specific permission `EMPLOYEE_STATUTORY_READ` can decrypt/view full value. Audit on every access. | **Critical** |
| **Employee Lifecycle Events** | Only `employment_status` (ACTIVE/INACTIVE/ON_NOTICE/TERMINATED) + `emp_employee_history` for field changes. No structured lifecycle. | `emp_employee_lifecycle_events` (event_type: PROBATION_START/PROBATION_END/CONFIRMATION/TRANSFER/PROMOTION/DEMOTION/SEPARATION/REHIRE, effective_date, old_values_JSON, new_values_JSON, workflow_instance_id, approved_by, approved_at). Probation tracking with auto-reminders. | **High** |
| **Probation Management** | Not present. | Probation period config per employment type/grade. Auto-schedule confirmation review. | **Medium** |
| **Exit / Separation Workflow** | Status change to TERMINATED only. No checklist, no clearance. | `emp_exit_process` (employee_id, resignation_date, last_working_day, exit_type, clearance_checklist_JSON, exit_interview_notes, final_settlement_status). | **High** |

### 2.5 Attendance, Leave, and Shift Gaps

| Feature/Module | Current State | Missing Implementation | Severity |
|----------------|---------------|------------------------|----------|
| **Overtime Tracking** | Attendance policy has `fullDayMinimumMinutes` but no OT calculation, no OT ledger, no approval. | `att_overtime_entries` (employee_id, attendance_date, ot_minutes, ot_type: WEEKDAY/WEEKEND/HOLIDAY, approval_status, approved_by). Policy: OT eligibility, rates, max daily/monthly. | **High** |
| **Missing Punch Management** | Regularization handles forgotten check-out. No "missing punch" detection, no auto-flag, no dedicated workflow. | `att_missing_punches` (employee_id, expected_check_in/out, actual_check_in/out, gap_minutes, status: AUTO_DETECTED/REGULARIZED/IGNORED). Scheduler job to detect daily. | **Medium** |
| **Check-in Source Tracking** | Partial: `checkInSource` = `SELF` or `HR`. No distinction between Mobile/Web/Kiosk. | Extend `checkInSource`/`checkOutSource` enum: `SELF_MOBILE`, `SELF_WEB`, `KIOSK`, `BIOMETRIC`, `API`, `HR_MANUAL`. Capture device_id, IP, geo (optional). | **Medium** |
| **Standard Leave Types (Maternity, Paternity, Comp-off)** | Tenant creates own `lev_leave_types`. No statutory templates. Comp-off mentioned in README but not seeded. | Global `sys_leave_categories` with statutory defaults. Tenant policy links to category. Maternity: 26 weeks (configurable), Paternity: 15 days, Comp-off: auto-generated from OT/holiday work. | **High** |
| **Leave Encashment** | Not present. Ledger has `ENTRY_TYPE` = OPENING/ACCRUAL/DEDUCTION/REFUND/ADJUSTMENT/CARRY_FORWARD_IN/OUT/EXPIRY. No ENCAshment. | Add `ENCASHMENT` to `entry_type`. `lev_leave_encashment_requests` (employee_id, leave_type_id, days_requested, encashment_value, status, approved_by). Policy: max encashment %, eligibility. | **High** |
| **Complex Approval Hierarchies** | Single stage: Manager → (optional) HR. Flags `requiresManagerApproval`, `requiresHrFinalApproval` are decoration-only (D-47). | Multi-stage workflow engine: `lev_leave_approval_stages` (policy_id, stage_order, approver_type: MANAGER/SKIP_LEVEL/HR/DESIGNATION/USER_GROUP, approver_id, is_mandatory). Parallel/sequential. Escalation timers. | **High** |
| **Rotational Shifts** | Shift has fixed `workingDays` (Mon-Fri). No rotation pattern (e.g., 4-on-4-off, weekly rotation). | `shift_rotation_patterns` (pattern_name, cycle_days, shift_sequence_JSON). Assignment links to pattern + offset. Attendance calc respects rotation. | **Medium** |
| **Shift Swapping (with approval)** | Not present. Only HR reassignment. | `shift_swap_requests` (requester_id, target_employee_id, requester_assignment_id, target_assignment_id, swap_date, status, approved_by). Policy: max swaps/month, notice period. | **Medium** |
| **Department-wise Shift Allocation** | Shift has optional `applicableWorkLocationId`. No department scope. | Shift `applicableDepartmentId` (nullable). Assignment validates employee's department. | **Medium** |

---

## 3. Architecture & Rule Gaps

### 3.1 Global Configurations Hardcoded Instead of Seeded

| Location | Hardcoded Value | Risk | Remediation |
|----------|-----------------|------|-------------|
| `README.md` §12.1 | `Country: India`, `Currency: INR`, `Time zone: Asia/Kolkata`, `Date format: DD-MM-YYYY`, `Week start: Monday` | New tenants cannot override; Platform Admin cannot change defaults without code change. | Move to `sys_app_settings` with platform-level defaults; tenant profile inherits but can override. |
| `Employee.gender` | Check constraint `CHECK (gender IN ('MALE','FEMALE','OTHER'))` in V10 | Adding "Non-binary", "Prefer not to say" requires migration. No localization. | Replace with FK to `sys_genders`. |
| `AttendanceRecord.attendanceStatus` | Check constraint with 8 hardcoded values (V17) | Adding "ON_DUTY", "TRAINING" requires migration. | Replace with FK to `sys_attendance_statuses`. |
| `LeaveRequest.requestStatus` | Check constraint `PENDING/APPROVED/REJECTED/CANCELLED` (V22) | Adding "ESCALATED", "PENDING_HR" requires migration. | Replace with FK to `sys_request_statuses` (workflow-driven). |
| `Shift.startTime`/`endTime` | Wall-clock `TIME`, no timezone. Org profile timezone used (D-29). | Multi-location tenants in different timezones cannot have correct shift times. | Add `timezone` to Shift (nullable, defaults to org profile). |
| Indian State validation | Free-text `state` in Branch, WorkLocation, Address. PIN code regex only. | Typos → reporting errors. No dropdown in UI. | FK to `sys_states` (seeded 36 States/UTs). |

### 3.2 Tenant Isolation Bypass Risks via Master Data

| Vector | Current State | Risk | Mitigation |
|--------|---------------|------|------------|
| **Global Roles/Permissions** | `iam_roles`, `iam_permissions`, `iam_role_permissions` have `tenant_id = NULL` (global). Seeded once. | **LOW** — Correct design. Platform controls RBAC catalog. Tenants cannot modify. | Keep as-is. Add `sys_` prefix to schema for clarity. |
| **Employment Types** | `org_employment_types` is tenant-owned (`tenant_id` NOT NULL). | **MEDIUM** — Every tenant re-creates "Full-time", "Contract". Inconsistent codes → reporting friction. | Create global `sys_employment_types` (tenant_id NULL). Tenant `org_employment_types` adds `sys_employment_type_id` FK (nullable). Tenant can reference global or create local. |
| **Leave Types** | `lev_leave_types` tenant-owned. | **HIGH** — No statutory baseline. Tenant may omit Maternity/Paternity → compliance risk. | Global `sys_leave_categories` (statutory). Tenant `lev_leave_policies` FK to category. Platform seeds Indian statutory categories. |
| **Holidays** | `att_holidays` tenant-owned. No shared calendar. | **MEDIUM** — Multi-state tenants manually duplicate state holidays. | Global `sys_holiday_calendars` (year, state_id, holidays_JSON). Tenant subscribes to calendar(s). |
| **Shift Codes** | `shift_shifts.shiftCode` tenant-owned, unique per tenant. | **LOW** — Acceptable. Tenant-specific shift naming is normal. | No change needed. |
| **Organization Profile Defaults** | Created in V12 backfill with tenant's legal name. Timezone hardcoded to `Asia/Kolkata`. | **MEDIUM** — Non-India tenants (future) forced to IST. | Profile creation reads `sys_app_settings` platform defaults. |

### 3.3 Missing Platform-Level APIs

| Missing API | Purpose | Current Workaround |
|-------------|---------|-------------------|
| `GET /api/v1/platform/countries` | Populate country dropdowns globally | Frontend hardcodes or fetches from static JSON |
| `GET /api/v1/platform/states?countryCode=IN` | Populate Indian state dropdowns | Frontend embeds 36 states |
| `GET /api/v1/platform/employment-types` | Global employment type reference | Tenant re-creates on onboarding |
| `GET /api/v1/platform/leave-categories` | Statutory leave category reference | Tenant guesses |
| `GET /api/v1/platform/timezones` | Valid IANA timezone list | Frontend uses static list |
| `GET /api/v1/platform/currencies` | ISO 4217 currency list | Hardcoded INR |
| `POST /api/v1/platform/tenants/{id}/subscription` | Assign plan to tenant | Manual DB update |
| `GET /api/v1/tenant/subscription` | Tenant Admin views own plan/usage | Not available |

---

## 4. Out-of-Scope Summary (Per PRD §1.3)

The following features were **explicitly requested in the audit scope** but are **FORBIDDEN by the PRD (README Section 1.3)**. They are marked **"Out of Scope per PRD"** and **must not appear in the implementation plan**.

| Feature | PRD Reference | Status |
|---------|---------------|--------|
| **Payroll Processing** | §1.3: "Payroll processing" / "Salary calculations" | **Out of Scope per PRD** |
| **Salary Calculations** | §1.3: "Salary calculations" | **Out of Scope per PRD** |
| **Recruitment / Applicant Tracking** | §1.3: "Recruitment and applicant tracking" | **Out of Scope per PRD** |
| **Performance Management** | §1.3: "Performance management" / "Employee appraisal" | **Out of Scope per PRD** |
| **Expense Management** | §1.3: "Expense management" | **Out of Scope per PRD** |
| **Asset Management** | §1.3: "Asset management" | **Out of Scope per PRD** |
| **Project Management** | §1.3: "Project management" | **Out of Scope per PRD** |
| **Biometric Hardware Integrations** | §1.3: "Biometric hardware integrations" / §8.3: "Do not implement biometric devices" | **Out of Scope per PRD** |
| **AI-based HR Features** | §1.3: "AI-based HR features" | **Out of Scope per PRD** |
| **Advanced Business Intelligence** | §1.3: "Advanced business intelligence" | **Out of Scope per PRD** |

> **Note:** The audit scope asked for "Biometric Hardware" under Attendance gaps. This is explicitly excluded. The check-in source tracking enhancement (`SELF_MOBILE`, `SELF_WEB`, `KIOSK`, `BIOMETRIC`) is **software source tracking only** — no hardware integration. This distinction is critical.

---

## 5. Risk Heatmap (Summary)

| Area | Critical | High | Medium | Low |
|------|----------|------|--------|-----|
| Global Masters | 5 | 4 | 3 | 0 |
| Tenant SaaS Commerce | 3 | 1 | 1 | 0 |
| Organization Depth | 0 | 5 | 1 | 0 |
| Core HR Completeness | 2 | 3 | 1 | 0 |
| Time & Leave Maturity | 0 | 4 | 3 | 0 |
| **TOTAL** | **10** | **17** | **9** | **0** |

**Recommendation:** Prioritize **Phase 11 (Global Foundation)** to unblock all downstream phases. Without global masters, every tenant onboarding requires manual data entry, and compliance (Indian States, Statutory Leave) cannot be enforced.