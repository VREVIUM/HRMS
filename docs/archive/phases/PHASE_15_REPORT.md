# Phase 15 — Global Foundation Finalization & CI Hardening

Date: 2026-12-12. Branch: `feat/frontend-design-overhaul`.

This phase closes the items explicitly deferred in
`docs/audit/GLOBAL_FOUNDATION_IMPLEMENTATION_PLAN.md` §14.8 that were not tied to
long-running background jobs: tenant notification overrides, branch/work-location
geography, code-set-driven labels, statutory leave provisioning verification,
legacy-column retirement in the UI, and Playwright CI. The legacy
`emp_employees.gender` and `emp_employee_documents.document_type` columns remain
in the schema for one more release; no destructive migration was added.

## 1. What shipped

* **Tenant notification overrides (V75, V77).** Copy-on-write overrides for
  platform templates, a tenant-admin API, resolver precedence, auth-email tenant
  wiring, and a Handlebars-preview settings page.
* **Branch and work-location geography (V76).** Nullable country/state/city ids
  with parent-chain validation, exact-match backfill, and shared frontend
  comboboxes. Existing text address fields remain supported.
* **Code-set labels.** A read-only reference endpoint backed by `sys_codes`, with
  frontend fallbacks while the request loads. Attendance, regularization and
  employee list/detail views now prefer server labels.
* **Statutory provisioning check.** The existing tenant provisioning path already
  copies the platform starter policies. Registration now verifies MATERNITY
  (182 days) and PATERNITY (15 days) policies are present.
* **UI deprecations.** Employee create/edit sends `genderId`, not `gender`.
  Documents present the platform category instead of relying on the legacy
  `documentType`, while response fallbacks remain for old records.
* **Playwright CI.** A pull-request workflow provisions PostgreSQL, builds and
  starts the backend, starts Vite through Playwright, runs the full suite with
  rate limiting disabled, and uploads reports/logs.

## 2. Database (V75–V77)

### V75 — `tenant_notification_templates`

`vrmhr_sys.tenant_notification_templates` stores a tenant copy that points at a
platform row through `sys_template_id`. `subject_template` and
`body_template` are nullable: a null field inherits the platform value. An
inactive override falls back to the platform row.

The table uses `template_id` as its primary key and a partial unique index on
`(tenant_id, sys_template_id)` for live rows. It has both
`ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with the standard
`app.tenant_id` policy, plus runtime DML grants. `TENANT_NOTIFICATION_READ` and
`TENANT_NOTIFICATION_WRITE` are granted to the global `TENANT_ADMIN` role.

### V76 — branch and work-location geography

`org_branches` and `org_work_locations` gain nullable `country_id`, `state_id`,
and `city_id` foreign keys, each with a supporting `(tenant_id, <fk>)` index.
The backfill runs per tenant with `app.tenant_id` set because the tables use
forced RLS. It matches country ISO codes and exact state/city names inside the
parent scope, and copies a branch's country to its work locations. Unmatched
text values stay NULL rather than being guessed. Re-running the migration is
safe.

### V77 — auth notification defaults

Seeds `EMAIL_VERIFICATION`, `PASSWORD_RESET`, and `EMPLOYEE_ONBOARDING` into
`sys_notification_templates`. These codes are used by the auth email path but
had no platform row, so an override could never resolve. Existing rows are not
overwritten (`ON CONFLICT DO NOTHING`).

### Statutory leave provisioning

No schema change was needed. `TenantMasterSeedService` copies the starter
policies from `sys_leave_categories` during registration, including MATERNITY
and PATERNITY. The live API check confirmed policies of 182 and 15 days for a
freshly registered tenant.

## 3. Backend

### Notification overrides

* `NotificationTemplateResolver` accepts an explicit tenant id and checks the
  active tenant override before the platform template. Empty fields inherit
  individually; an inactive override is ignored.
* `GET /api/v1/tenant/notifications/templates` merges every platform template
  with the tenant's override and returns both platform and effective copy.
* `POST` creates or upserts an override (`201`); `PUT
  /{sysTemplateId}` upserts (`200`). Both require
  `TENANT_NOTIFICATION_WRITE`.
* `LoggingEmailService`, `SmtpEmailService`, and the auth notification path pass
  the user's tenant id, so verification, reset, and onboarding emails honour
  tenant copy.

### Geography

`BranchRequest`, `WorkLocationRequest`, the organization-profile request, and
their responses accept `countryId`, `stateId`, and `cityId`. Services validate
the chain through `PlatformReferenceLookup`:

* state must belong to the supplied country,
* city must belong to the supplied state,
* invalid combinations return `400 VALIDATION_ERROR`.

The two-letter country code is derived from the selected country row. IDs are
optional, so existing clients that only send text addresses keep working.

The branch/work-location search repositories' nullable `:q` predicate was
changed to `coalesce(:q, '') = ''`, fixing a PostgreSQL parameter-type error
found while exercising the new screens.

### Code-set labels

`GET /api/v1/reference/code-sets/{codeSetCode}` returns active,
non-deleted `(code, label)` pairs in sort order. Reads are uncached by design.
`CodeSetLabelResolver` is also available to server-side presentation code.

## 4. Frontend

* `/dashboard/settings/notifications` lists platform templates with override
  state, provides a modal editor, validates required copy, previews Handlebars
  placeholders, and resets to platform copy by deactivating the override.
* Branch and work-location forms use a shared `GeographyFields` control for
  country/state/city. State and city clear when their parent changes. The list
  and detail views keep the legacy text fields for display.
* `useCodeSetLabel` fetches labels and falls back to the existing static map
  while loading or on error. My Attendance, attendance lists/details,
  regularizations and employee views use it.
* Employee create/edit no longer submits the legacy `gender`; documents use
  `documentCategoryName` with `documentType` only as a read fallback for old
  records.
* The settings route and sidebar item are permission-gated by
  `TENANT_NOTIFICATION_READ`.

## 5. CI

`.github/workflows/e2e.yml` runs on pull requests and manual dispatch:

1. Starts PostgreSQL 17 as a service.
2. Builds the backend with Java 21 and starts the packaged jar; Flyway applies
   all migrations from an empty database, including V6 which creates the
   restricted `vrevium_runtime` role with the configured password.
3. Waits for `/api/v1/health` (up to two minutes), failing with the backend log
   if it does not become healthy.
4. Installs frontend dependencies and Chromium, then runs `npx playwright test`
   with `RATE_LIMIT_ENABLED=false` and `CI=true`.
5. Uploads the Playwright report and, on failure, the backend log; stops the
   backend in an `always()` step.

The Phase 14 visual-evidence spec now reads the platform password from
`APP_PLATFORM_ADMIN_PASSWORD`, so the workflow can use its own credential.

## 6. Verification

| Check | Command | Result |
| --- | --- | --- |
| Backend tests | `cd backend && mvn -B -ntp test` | 278 tests, 61 classes, 0 failures, 0 errors, 0 skipped |
| TypeScript | `cd frontend && npx tsc --noEmit` | pass |
| ESLint | `cd frontend && npm run lint` | 0 warnings, 0 errors (212 files) |
| Frontend unit tests | `cd frontend && npm test` | 50 files, 212 tests passed |
| Playwright | `cd frontend && npx playwright test` | 24 tests passed |
| OpenAPI contract | `bash scripts/check-openapi-contract.sh` | pass; snapshot updated with the Phase 15 endpoints |
| V75–V77 application | launcher Flyway run | V75, V76 and V77 applied; schema version 77 |
| Empty-database CI path | packaged jar against fresh PostgreSQL 17 | health 200; schema 77; 3 auth templates; 8 attendance labels |
| Notification API smoke | authenticated script | 8 templates; override saved and reloaded |
| Tenant override resolution | password reset against the running stack | email log used the tenant subject |
| Auth template seeds | password reset flow | `PASSWORD_RESET` resolved after V77 |
| Geography API smoke | branch create/read | `countryId`/`stateId` persisted and reloaded |
| Code-set API smoke | `GET /reference/code-sets/ATTENDANCE_STATUS` | 8 labels; `PRESENT` → `Present` |
| Statutory provisioning | leave types/policies for a new tenant | MATERNITY 182 days, PATERNITY 15 days |

The full Playwright suite initially failed one assertion that still expected the
old hardcoded label `Half day`. Phase 15 intentionally renders the code-set
label `Half Day`; the assertion was updated and the test passed on rerun, then
the full suite passed.

## 7. Known limitations and follow-ups

* The Playwright workflow has been exercised through the same local steps
  (empty database, packaged backend, Vite, full suite) but has not yet run on
  GitHub Actions. The first pull request will be its first hosted run.
* Geography backfill is deliberately exact-match only. Rows whose text does not
  match platform reference data remain null until an administrator selects the
  values.
* Legacy `gender` and `document_type` columns and request/response fields remain
  for compatibility and reporting. A later migration can retire them after
  exports are moved.
* Notification overrides are stored per tenant and platform template; locale
  variants remain platform-owned until a tenant-specific locale workflow is
  designed.
* Large-tenant broadcast background jobs remain out of scope, as noted in §14.8.
