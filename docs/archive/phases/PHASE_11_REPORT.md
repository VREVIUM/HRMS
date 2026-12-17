# Phase 11 — Global Foundation (V31–V40) — Execution Report

**Date:** 2026-12-09
**Branch:** `feat/frontend-design-overhaul`
**Scope source:** `docs/audit/SAAS_FOUNDATION_PLAN.md` §Phase 11
**Status:** Delivered and verified

---

## 1. Objective

Establish the platform-level global masters that only **PLATFORM_ADMIN** manages,
while tenants reference (read-only) or inherit (defaults) them, and add the
subscription catalog plus tenant subscription/usage state. Payroll, recruitment,
performance and biometrics remain out of scope and were not touched.

---

## 2. Workstream 1 — Database migrations (V31–V40)

| Migration | Contents |
|-----------|----------|
| `V31__create_sys_geography.sql` | `sys_countries` (249 ISO 3166-1 rows, India default), `sys_states` (36 Indian states/UTs), `sys_cities` (67 Indian cities with PIN codes) |
| `V32__create_sys_locale_reference.sql` | `sys_currencies` (INR default), `sys_languages`, `sys_timezones`, `sys_date_formats`, `sys_number_formats` |
| `V33__create_sys_code_sets.sql` | `sys_code_sets` + `sys_codes` with GENDER, ATTENDANCE_STATUS, LEAVE_REQUEST_STATUS, EMPLOYMENT_STATUS, MARITAL_STATUS |
| `V34__create_sys_hr_global_masters.sql` | `sys_employment_types`, `sys_genders`, `sys_marital_statuses` |
| `V35__create_sys_time_leave_masters.sql` | `sys_leave_categories` (10), `sys_punch_types` (6), `sys_attendance_statuses` (8) |
| `V36__create_sys_subscription_catalog.sql` | `sys_features` (5), `sys_subscription_plans` (FREE/STARTER/PROFESSIONAL/ENTERPRISE), `sys_plan_features` (NULL limit = unlimited) |
| `V37__create_tenant_subscriptions.sql` | `tenant_subscriptions`, `tenant_feature_usage` with `tenant_id`, FKs, period/status constraints and **ENABLE + FORCE RLS** |
| `V38__create_sys_notifications.sql` | `sys_notification_templates` (5 seeded), `sys_notification_channels` (4) |
| `V39__create_sys_workflows.sql` | `sys_workflow_templates` (3 seeded), `sys_workflow_steps` (4 seeded) |
| `V40__tenant_onboarding_defaults.sql` | Seeds `sys_app_settings` defaults, adds `org_organization_profiles.currency`, backfills TRIAL subscriptions + usage meters for existing tenants, re-applies platform defaults to legacy profiles |

### Isolation rules honoured

- Every Phase 11 `vrmhr_sys` table is platform-owned, has **no `tenant_id` and no
  RLS**. It is written only by `PLATFORM_ADMIN` endpoints.
- `tenant_subscriptions` and `tenant_feature_usage` carry `tenant_id`, have
  `ENABLE` + `FORCE ROW LEVEL SECURITY`, and a `tenant_id =
  current_setting('app.tenant_id')` policy for `ALL`.
- Runtime grants needed no new statements: V6's `ALTER DEFAULT PRIVILEGES`
  already covers new tables in `vrmhr_sys` / `vrmhr_tenant`.

### Backward compatibility

- V40 backfills idempotently and only for tenants without a live subscription.
- Existing organization profiles keep their values; only rows still holding the
  legacy defaults (`IN`, `Asia/Kolkata`) are refreshed.
- Tenant provisioning (`TenantService.registerTenant`) now also calls
  `TenantSubscriptionService.provisionTrial` inside the existing provisioning
  transaction, so a tenant can never exist without a subscription.
- The organization profile gains `currency` with a `NOT NULL DEFAULT 'INR'`, so
  existing rows and older API clients that omit the field keep working (
  `OrganizationProfileService` preserves the stored currency when the request
  omits it).

---

## 3. Workstream 2 — Platform Admin APIs

All write endpoints require `hasRole('PLATFORM_ADMIN')`; this was asserted by
integration test.

**Controllers**

| Controller | Endpoints |
|------------|-----------|
| `PlatformMasterDataController` | countries, states, cities, currencies, timezones, date formats, employment types, genders, marital statuses, leave categories, punch types, attendance statuses |
| `PlatformSubscriptionController` | subscription plans, feature catalog, tenant subscription assign/read, tenant usage, `/platform/dashboard/billing` |
| `PlatformWorkflowController` | workflow templates (+ steps) and notification templates |

Reads on the master controller additionally accept the tenant permission from
Phase 11.3 (`ORG_PROFILE_READ`, `ORG_EMPLOYMENT_TYPE_READ`, `EMPLOYEE_READ`,
`LEAVE_POLICY_READ`, `ATTENDANCE_POLICY_READ`); writes are PLATFORM_ADMIN only.

`GET /platform/dashboard/billing` returns tenant counts, live status counts, MRR
and a plan/status distribution. Because `tenant_subscriptions` forces RLS, the
summary is aggregated tenant-by-tenant inside tenant-scoped transactions instead
of one cross-tenant query.

---

## 4. Workstream 3 — Tenant read-only APIs

- `GET /api/v1/platform/{countries,states,cities,currencies,timezones,date-formats,employment-types,genders,marital-statuses,leave-categories,punch-types,attendance-statuses}`
- `GET /api/v1/tenant/subscription` and `GET /api/v1/tenant/usage`, both
  requiring `TENANT_SETTINGS_MANAGE` and resolving the tenant from the JWT only.

`MAX_EMPLOYEES` / `MAX_BRANCHES` meters are refreshed from live row counts on
every read; other meters report the stored `tenant_feature_usage` value.

---

## 5. Workstream 4 — Frontend

| Screen | Route | Notes |
|--------|-------|-------|
| Global Masters | `/dashboard/platform/masters` | Tabs: Countries, States, Cities, Employment Types, Genders, Marital Statuses, Leave Categories, Punch Types, Attendance Statuses. Add + activate/deactivate for coded masters; country/state/city creation with dependent selectors |
| Subscription Plans | `/dashboard/platform/plans` | Plan cards, per-feature limit matrix editor (blank = unlimited), inline numeric validation |
| Subscription & Usage | `/dashboard/settings/subscription` | Current plan card, trial countdown, live usage bars |
| Organization Profile | `/dashboard/organization/profile` | Country → State → City cascading dropdowns, plus Currency, Timezone and Date format dropdowns fed by the global APIs |

Routes are nested under `/dashboard`, matching this application's existing
router (the plan's table lists the screens without the dashboard prefix).

Navigation entries were added for all three new screens with the correct
role/permission gates.

---

## 6. Verification

### Backend

```
cd backend
mvn test
```

Result: **260 tests, 0 failures, 0 errors** (Testcontainers PostgreSQL 17).
Includes the new `PlatformGlobalFoundationIT`:

1. `tenantAdminCannotCreateGlobalMasterData` — POST `/api/v1/platform/countries`
   as a tenant administrator returns **403 FORBIDDEN**, and no row is written.
2. `tenantAdminReadsGlobalReferenceData` — GET countries (≥249), states for
   `IN` (36), currencies, timezones and employment types all return 200.
3. `newTenantGetsTrialSubscriptionOnFreePlan` — the new tenant reads
   `TRIAL`/`FREE` with usage meters; one subscription and >0 usage rows exist.
4. `platformAdministratorHasNoTenantSubscription` — a platform admin has no
   tenant context and is rejected on `/api/v1/tenant/subscription`.
5. `platformAdminManagesGlobalMastersAndPlans` — PLATFORM_ADMIN can create a
   country and read plans, features, workflow templates, notification templates
   and the billing summary.

### Frontend

```
cd frontend
npx tsc --noEmit
npm run lint
npm test
```

Result: TypeScript clean, `oxlint` 0 warnings / 0 errors, **212 tests passed**
(50 files).

### Contract snapshot

`docs/audit/openapi.json` was regenerated with
`-Dopenapi.snapshot.write=true` because Phase 11 added endpoints;
`OpenApiContractIT` passes against the new snapshot, and `docs/API_DESIGN.md` was
updated in the same change.

### Test determinism fix (unrelated to Phase 11)

`LeaveRequestIT.previewReturnsServerCalculatedWorkingDays` anchored its 3-day
range on "tomorrow", which lands on a weekend when the suite runs midweek, so it
failed independently of this change. The range now starts on the next Monday.
No production behaviour changed.

### Documentation

- `docs/API_DESIGN.md` — new "Phase 11 Endpoints" section.
- `docs/DATABASE_DESIGN.md` — new "Phase 11: Global Foundation" section.
- This report.

---

## 7. Known limitations / follow-ups

- The Global Masters, Subscription Plans, Notification Templates and Workflow
  Templates screens were completed in the re-enhancement pass below; every
  create/edit flow listed there now exists in the UI.
- States and cities cannot be moved between parents through the API, by design;
  the edit forms keep the parent fixed.
- Deleting global master rows is not exposed: rows are deactivated so tenant
  references never point at a deleted value.
- Actual metered counting is implemented for employees and branches. Other
  meters (`API_CALLS_PER_MONTH`) are stored values waiting for the request
  instrumentation that a later phase can add.
- Phase 12 was not started; it must wait until this phase is accepted.

---

## 8. Re-Enhancement Pass

Phase 11 was functionally complete but only partly followed the design system,
and three gaps from §7 (master-data editing, plan creation, template admin) were
still missing. This pass closes them.

### Design system adoption (frontend)

Every Phase 11 screen now uses the shared primitives from
`docs/DESIGN_SYSTEM.md`; no hand-rolled tables or ad-hoc form controls remain.

| Screen | Primitives used |
|--------|-----------------|
| Global Masters | `PageHeader`, `Tabs`, `Card`, `DataTable` (search, sort, pagination), `Modal`, `SearchInput`, `TextField`/`SelectField`/`TextAreaField`, `Badge`, `Button`, `Toast` |
| Subscription Plans | `PageHeader`, `Card` grid, `Modal`, `TextField` numeric limits, `Badge`, `Button`, `Toast` |
| Notification Templates | `PageHeader`, `Card`, `DataTable`, `Modal`, `SearchInput`, `SelectField`, `TextAreaField`, `Toast` |
| Workflow Templates | `PageHeader`, `Card`, `DataTable`, `Modal`, `SearchInput`, `SelectField`, `TextAreaField` (steps JSON), `Toast` |
| Organization Profile | `PageHeader`, `Card`, `TextField`, `SelectField`, new `Combobox` for country/state/city/timezone/currency/date format |

Two new shared components were added under `components/ui/`:

- **`Modal`** — the design-system dialog (light surface, 12px radius,
  `shadow-2xl`, focus trap, Escape/backdrop close, focus restored to the trigger).
  `Drawer` stays reserved for navigation because it is the navy off-canvas panel.
- **`Combobox`** — searchable single-select with `role="combobox"`/`listbox`,
  type-to-filter, arrow-key navigation and an accessible label. It replaces the
  native `<select>` for long lists such as countries, states and cities.

`useTableState` (module hook) gives every master table the same search, sorting
and pagination behaviour.

### Completed UI flows

- **Global Masters**: every tab lists through `DataTable` with search, sortable
  headers and pagination. Create and edit both run through `Modal` forms for
  countries, states, cities, employment types, genders, marital statuses, leave
  categories, punch types and attendance statuses. The city form is disabled
  until a state is selected, and every successful write raises a toast.
- **Subscription Plans**: plans render as a `Card` grid; the feature matrix uses
  numeric `TextField`s with blank-means-unlimited validation; a "Create plan"
  modal posts the full catalog shape including feature limits.
- **Notification Templates** (`/dashboard/platform/notifications`): table with
  channel filter and search, plus create/edit modal for channel, locale, subject,
  Handlebars body and active flag.
- **Workflow Templates** (`/dashboard/platform/workflows`): table with entity
  filter, plus create/edit modal whose step editor validates the JSON array
  (`stepOrder`, `stepName`, `approverType`, resolver config, escalation).
- **Organization Profile**: country → state → city and the locale fields use the
  `Combobox`, and "week starts on" uses `SelectField`.
- Both new screens are lazy-loaded routes behind `RequireRole('PLATFORM_ADMIN')`
  and appear in the sidebar's Platform group.

### Backend and database fixes

1. **Billing aggregation no longer loops through tenants.** V40.1 adds
   SELECT-only policies on `tenant_subscriptions` and `tenant_feature_usage`
   (keyed on `app.is_platform_admin`), and `billingSummary()` now runs one
   cross-tenant query inside `PlatformAdminTransactionCallback`. Tenant traffic
   is unaffected: the policy is OR-ed with the existing `app.tenant_id` policy
   and the flag is set transaction-locally.
2. **City editing added** — `PUT /api/v1/platform/cities/{cityId}` renames a city
   and updates its PIN code, rejecting duplicates within the state.
3. **Immediate visibility verified** — a new integration test edits a city as the
   platform admin and reads it back through the tenant-facing endpoint in the same
   test, proving no caching sits between the write and the tenant read.
4. **Provisioning atomicity re-checked** — `newTenantGetsTrialSubscriptionOnFreePlan`
   asserts the TRIAL subscription plus its usage meters exist after registration,
   which run in the registration transaction.

### New and updated tests

- `PlatformGlobalFoundationIT` now has 7 tests: the original 5 plus
  `cityEditIsVisibleToTenantsImmediately` and
  `billingSummaryAggregatesEveryTenantAcrossRls` (two tenants, one aggregation
  read, proving the platform policy path).
- `OrgProfilePage.test.tsx` was updated for the combobox controls (the profile
  still loads country/state/timezone/currency from the global APIs).
- OpenAPI snapshot regenerated for the new city endpoint; `API_DESIGN.md` and
  `DATABASE_DESIGN.md` updated alongside.

### Screenshots

`docs/assets/phase-11/` contains the reviewed screens, captured from the real
components with deterministic API fixtures by
`frontend/scripts/phase11-screenshots.mjs`:

`global-masters-countries.png`, `global-masters-country-edit.png`,
`global-masters-leave-categories.png`, `subscription-plans.png`,
`subscription-plans-create.png`, `notification-templates.png`,
`notification-template-edit.png`, `workflow-templates.png`,
`workflow-template-edit.png`, `org-profile.png`,
`org-profile-country-combobox.png`.

### Verification (re-enhancement pass)

- `cd backend && mvn test` — 262 tests, 0 failures, 0 errors.
- `cd frontend && npx tsc --noEmit` — clean.
- `npm run lint` — 0 warnings, 0 errors (191 files).
- `npm test` — 212 tests passed (50 files).
