# Phase 14 — Global Master Synchronization

Status: **Delivered and verified**
Scope: `docs/audit/GLOBAL_FOUNDATION_IMPLEMENTATION_PLAN.md` §14.1–14.6
Branch: `feat/frontend-design-overhaul`
Date: 2026-12-12

## 1. What shipped

| Area | Delivered |
| --- | --- |
| Migrations | `V72` schema links, `V73` backfill/seed, `V74` audit actions |
| Provisioning | Every new tenant receives platform employment types, leave types and default leave policies |
| Pattern A | Copy-with-provenance for employment types and leave types; tenant import and explicit platform broadcast |
| Pattern B | Live validation and FKs for gender, marital status, document categories, punch types, country/state/city, currency, timezone and date format |
| Employees | Gender/marital ids with legacy gender projection; family-member gender/marital ids; document categories |
| Attendance | Punch-type ids and derived source labels while retaining the code snapshot |
| Notifications | Locale-aware notification template resolution with `en` fallback and `{{token}}` substitution |
| Frontend | Platform-backed dropdowns, document-category combobox, import empty states, attendance punch labels |
| Docs | `DATABASE_DESIGN.md`, `API_DESIGN.md`, OpenAPI snapshot and this report |

## 2. Database (V72–V74)

### V72 — schema and platform defaults

* Added `sys_employment_type_id` to `org_employment_types` and
  `sys_leave_category_id` to `lev_leave_types`, with FKs and partial unique
  indexes per active tenant row.
* Added `gender_id` to `emp_employees` and `gender_id`/`marital_status_id` to
  `emp_family_members`.
* Added `document_category_id` to `emp_documents`.
* Added `check_in_punch_type_id`/`check_out_punch_type_id` to `att_records`,
  widened the legacy source columns to `VARCHAR(40)` and replaced the value-list
  CHECKs with null-pair CHECKs. The legacy source text remains the snapshot.
* Added `country_id`, `state_id` and `city_id` to `org_organization_profiles`.
* Added `OTHER` to `sys_genders` and default-entitlement columns used by the
  provisioning seed.
* Legacy `gender` and `document_type` columns were retained. Application code
  derives them from the new references, so no legacy data is dropped.

### V73 — backfill and seed existing tenants

* Runs inside a per-tenant `DO $$` block that sets `app.tenant_id`, so all
  reads and writes remain subject to RLS.
* Backfills employment-type and leave-type provenance by matching active tenant
  codes to platform codes, maps legacy gender values to the new ids, maps
  document type text to document categories where a match exists, and links
  attendance sources and organization geography where unambiguous.
* Seeds tenants that have no employment-type and no leave-type rows, including
  default policies for categories flagged `seed_default_policy`.
* Every insert uses `NOT EXISTS`/`ON CONFLICT` guards and the migration is safe
  to re-run.

### V74 — audit catalogue

Adds the Phase 14 actions to `ck_audit_events_action` while preserving the
complete existing whitelist: `TENANT_MASTERS_SEEDED`,
`PLATFORM_MASTER_BROADCAST`, `ORG_EMPLOYMENT_TYPES_IMPORTED` and
`LEAVE_TYPES_IMPORTED`.

## 3. Backend

### Provisioning seed

`TenantMasterSeedService` has two entry points:

* `seedDefaults(tenantId, actorId)` runs during
  `TenantService.registerTenant`, after the attendance policy is created. It
  skips a master family when the tenant already has any row for it, including a
  soft-deleted row.
* `seedMissing(tenantId, actorId, kinds)` is used by imports and broadcasts. It
  inserts only missing active codes and never updates or deletes tenant rows.

The inserts are native idempotent `INSERT … SELECT` statements. A seed run
records `TENANT_MASTERS_SEEDED` only when rows were inserted. Seeding can be
disabled with `app.master.seed.enabled=false`.

Default policies are created for every seeded leave type whose platform
category has `seed_default_policy = TRUE`, using the category entitlement and
`NONE` accrual. These are starter values, not statutory advice.

### Imports and broadcast

* `POST /api/v1/org/employment-types/import-platform-defaults`
* `POST /api/v1/leave/types/import-platform-defaults`
* `POST /api/v1/platform/masters/{master}/broadcast`, where `{master}` is
  `EMPLOYMENT_TYPES` or `LEAVE_TYPES`

Imports and broadcasts are additive. The broadcast processes tenants page by
page in their own tenant transactions, reports per-tenant failures without
aborting the run, and never retroactively edits a tenant's renamed or
deactivated copies. Platform calls require `PLATFORM_ADMIN`.

### Pattern B validation

`PlatformReferenceLookup` fails closed on every write path. Invalid ids or
values return `400 VALIDATION_ERROR`:

* Employee gender and family-member gender/marital status must be active,
  non-deleted platform rows.
* Document categories must be active, non-deleted platform rows; legacy
  free-text document types remain accepted when no category is supplied.
* Attendance manual entries and corrections accept punch-type ids and derive
  the source code from them. If only a legacy source code is supplied, it is
  matched to a platform punch type where possible.
* Organization profile country, state and city must exist and be consistent;
  currency and date format must exist in `vrmhr_sys`. A timezone must either be
  in `sys_timezones` or be a valid IANA zone, so sites in a valid zone that the
  platform picker does not yet carry are not blocked.
* Employee responses expose both ids and display code/name; legacy fields are
  derived, not removed.

### Documents, attendance and notifications

* `EmployeeDocumentService` maps document categories in list responses with a
  null-safe fallback for legacy documents. Category names can supply the legacy
  document type when the old field is absent.
* `AttendanceRecordService` links punch types, derives source text from the
  linked type, and keeps the legacy source snapshot for history.
* `NotificationTemplateResolver` resolves a template by key and locale, falls
  back to `en`, and substitutes `{{token}}` values. SMTP and logging email
  services use it; existing hardcoded account-email copy remains the final
  fallback because only account emails have templates today.
* `sys_document_categories` gained entity, repository, platform CRUD and
  reference lookup support.

## 4. Frontend

* Employee create/edit uses platform gender and marital-status selects. Family
  members use the same sources.
* Employee documents use a searchable category combobox while still accepting
  free-text legacy document types.
* Employment-type and leave-type pages show an import-defaults empty state and
  an explicit import action; repeated imports add only missing rows.
* Attendance lists resolve punch labels from `/api/v1/platform/punch-types`,
  falling back to the stored source code if the lookup is unavailable.
* Organization master-data screens expose the platform-backed reference values
  used by the profile form.
* Types and API helpers were extended for the new ids, import endpoints and
  broadcast metadata.

## 5. Verification

All commands were run from the repository root after the final code changes.

| Check | Command | Result |
| --- | --- | --- |
| Backend compile + full tests | `cd backend && mvn -q test` | **276 tests, 60 classes, 0 failures, 0 errors, 0 skipped** |
| OpenAPI contract | `bash scripts/check-openapi-contract.sh` | pass; `docs/audit/openapi.json` regenerated (+234 lines) |
| TypeScript | `cd frontend && npx tsc --noEmit` | pass |
| ESLint | `cd frontend && npm run lint` | 0 warnings, 0 errors (208 files) |
| Frontend unit tests | `cd frontend && npm test` | **50 files, 212 tests passed** |
| Playwright | `cd frontend && npx playwright test` | **22 tests passed**, including TC-GF-15/15b/15c/15d and the visual-evidence suite |

Backend integration coverage includes TC-GF-01 in
`PlatformGlobalFoundationIT`, which registers a tenant with seeding enabled and
asserts the employment-type baseline, seeded leave types and default policies,
plus repeat-run idempotency. The remaining integration suites run with
`app.master.seed.enabled=false` so unrelated attendance/leave/dashboard tests
keep their empty-tenant fixtures; the platform global-foundation suite opts back
in with `@TestPropertySource`.

Test-suite repairs made during verification:

* Raw attendance fixtures now set `check_in_source`/`check_out_source`, as
  required by the V72 null-pair CHECK.
* Fixed a null-category `NullPointerException` in the employee-document list
  mapper.
* `PlatformAdminPasswordBootstrap` now treats `APP_PLATFORM_ADMIN_PASSWORD` as
  authoritative on startup when it is set. This repairs the pre-existing V71
  mismatch between the seeded hash and the test/deployment password.
* Platform-admin test fixtures now use the V71 seeded email
  `vrevium@gmail.com`.
* The OpenAPI snapshot was regenerated for the new endpoints and fields.

## 6. Known limitations and follow-ups

* The Playwright suites need the local stack on `:8080`/`:5173` with tenant
  registration enabled; they are not wired into this repository's CI pipeline.
  The local backend runs with `RATE_LIMIT_ENABLED=false` for the full suite (the
  configuration already documents disabling the limiter for automated runs).
* Geography ids cover the organization profile only. Branch/location geography
  ids are deferred to Phase 15, as planned.
* Tenant-level notification-template overrides remain Phase 15 work; Phase 14
  only resolves the platform templates.
* A platform broadcast inserts missing Pattern A rows but intentionally does not
  repair a tenant row whose code exists with different content. Tenant copies
  remain tenant-owned by design.
* Seeding is disabled in the shared backend test profile. TC-GF-01 enables it
  explicitly; other suites that need provisioning behavior should do the same.

## 7. Re-Enhancement Pass

Date: 2026-12-12. Scope: browser verification, DESIGN_SYSTEM enforcement, the
missing Playwright acceptance spec and evidence capture. No backend contract or
schema was changed in this pass.

### 7.1 Clean stack and data

* `stop-all` was followed by `remove-db` and `start-all`. The fresh volume
  applied **76 migrations**, current schema version **74**; the launcher printed
  the Flyway status table, including V72–V74.
* Platform administration signed in as `vrevium@gmail.com`. A fresh tenant was
  registered through `/register`, verified through the dev email capture and
  signed in as its administrator, which exercised the provisioning seed.
* Confirmed platform data: 8 document categories, 5 genders (including
  `NON_BINARY`, `PREFER_NOT_TO_SAY` and `OTHER`), 6 punch types, 5 employment
  types and 10 leave categories.
* Automated runs locally use `RATE_LIMIT_ENABLED=false`. This is a local `.env`
  setting only; no default was changed in the repository.

### 7.2 Screens verified

Every screen was inspected in Chromium at 1440px and 390px. The evidence spec
asserts `documentElement.scrollWidth` does not exceed the viewport at 390px, and
the following states were exercised or code-reviewed:

| # | Screen | Result |
| --- | --- | --- |
| 1 | `/dashboard/employees/new` | `PageHeader`, full-width form, `SelectField` gender from `/platform/genders` (Non-binary, Prefer not to say), `Permanent` provisioned without visiting settings. Loading uses `SkeletonText`; load errors use `ErrorState`. |
| 2 | Employee detail → Family | Gender and marital-status selects load from platform masters; short form dialog; skeleton/empty/error states come from `DataTable`. |
| 3 | Employee detail → Documents | Category is a searchable `Combobox` with all 8 categories; keyboard Up/Down/Enter/Escape works; empty state offers an add action; document rows show the category name. |
| 4 | `/dashboard/attendance/records` | Source column resolves `SELF_WEB` to **Self (Web)** from `/platform/punch-types`; filter controls now use `TextField`/`SelectField`/`Button`; table scrolls horizontally on mobile without page overflow. |
| 5 | `/dashboard/organization/profile` | Country → State → City combobox chain; a stale reference returning `400` is mapped to the owning field (`aria-invalid`) as well as the page alert; loading uses skeletons and errors use `ErrorState`. |
| 6 | `/dashboard/organization/employment-types` | Empty tenant shows **Import platform defaults**; importing adds `PERMANENT`, `CONTRACT`, `INTERN`, `TRAINEE`, `CONSULTANT`; repeated import is additive. |
| 7 | `/dashboard/leave/types` | Seeded list (including Sick Leave and Maternity Leave) and the import action are present; full-width table; mobile has no page overflow. |
| 8 | `/dashboard/platform/masters` → Document Categories | New tab wired to `/platform/document-categories`; lists the 8 seeded categories; add/edit modal uses the standard primitives. |

### 7.3 DESIGN_SYSTEM deviations fixed

* Added the missing **Document Categories** tab to Global Masters. It was a real
  user-visible gap: the endpoint and employee combobox existed, but platform
  administration could not manage or inspect the categories.
* Removed narrow `max-w-4xl`/`max-w-5xl` wrappers from the employee form, employee
  detail, organization profile and leave types pages so the 1440px shell is the
  only content constraint (DS §4.4).
* Replaced hand-rolled headers with `PageHeader` on the employee form (DS §5.1).
* Replaced raw action/filter controls with `Button`, `TextField`, and
  `SelectField` on the audited screens (DS §7).
* Replaced text-only loading/error states with `SkeletonText`/`ErrorState`, and
  the document empty state with `EmptyState` (DS §11).
* Added visible focus rings to `Tabs` and verified the combobox keyboard model
  (Enter/Space/Arrow keys/Escape) (DS §14).
* Added `ErrorState.fallbackForUnknownError` so converted pages keep their
  page-owned copy for non-API runtime errors instead of exposing internal
  messages. Documented in DESIGN_SYSTEM Appendix A.
* Corrected the import endpoint names in this report to
  `…/import-platform-defaults`.

### 7.4 Playwright coverage added

`frontend/e2e/phase14-global-foundation.spec.ts`:

* **TC-GF-15** — registers a tenant through `/register`, verifies the email,
  signs in, opens `/dashboard/employees/new` directly, and asserts `Permanent`
  plus `Non-binary`/`Prefer not to say`; also asserts only the expected
  anonymous `/auth/me` and `/auth/refresh` 401 probes occur and no other console
  or page errors are logged.
* **TC-GF-15b** — deletes the seeded employment types to create a genuinely
  empty tenant state, asserts the empty-state import action, imports, and
  confirms the table is populated.
* **TC-GF-15c** — creates an employee, opens the document form, selects a
  category with the keyboard only, saves, and confirms the document shows the
  platform category.
* **TC-GF-15d** — self check-in, then asserts the HR attendance row contains
  `Self (Web)` and not the raw `SELF_WEB` code.

`frontend/e2e/phase14-visual-evidence.spec.ts` holds the screenshot flow and the
organization-profile geography `400` field-mapping check.

Existing smoke specs were repaired against the current shell: `support/sidebar.ts`
expands a collapsed navigation group before clicking its links (collapsed groups
are `inert`), stale labels were updated (`Organization Profile`, `Regularization
Review`, `Attendance Review`), and the leave-cancel confirmation dialog, balance
row scoping, platform-administrator seed credentials and dashboard stat-card
markup were aligned with the shipped UI. No assertion was weakened.

### 7.5 Evidence screenshots

All files are in `docs/assets/phase-14/`:

* `employee-form-gender-dropdown.png` + `-mobile.png`
* `employee-family-marital-status.png` + `-mobile.png`
* `employee-document-category-combobox.png` + `-mobile.png`
* `attendance-punch-labels.png` + `-mobile.png`
* `employment-types-empty-import-state.png` + `-mobile.png`
* `employment-types-after-import.png` + `-mobile.png`
* `document-categories-platform-tab.png` + `-mobile.png`

### 7.6 Verification after the pass

| Check | Command | Result |
| --- | --- | --- |
| Backend tests | `cd backend && mvn -q test` | 276 tests, 60 classes, 0 failures, 0 errors, 0 skipped |
| TypeScript | `cd frontend && npx tsc --noEmit` | pass |
| ESLint | `cd frontend && npm run lint` | 0 warnings, 0 errors (208 files) |
| Frontend unit tests | `cd frontend && npm test` | 50 files, 212 tests passed |
| Playwright | `cd frontend && npx playwright test` | 22 tests passed |
| OpenAPI contract | `bash scripts/check-openapi-contract.sh` | pass; snapshot unchanged |
