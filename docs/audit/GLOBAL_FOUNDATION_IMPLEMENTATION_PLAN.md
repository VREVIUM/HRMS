# Phase 14 — Global Master Synchronization Implementation Plan

**Plan date:** 2026-12-12  
**Source audit:** `docs/audit/GLOBAL_FOUNDATION_GAPS.md` (gaps G1–G12)  
**Goal:** A newly registered tenant starts with a usable, platform-curated HR baseline; platform-owned compliance taxonomies stay live; existing tenants can be repaired safely.  
**Constraint:** Additive, idempotent, RLS-safe. No tenant-owned data is overwritten or deleted.

---

## 0. Scope, Assumptions, Definition of Done

### 0.1 In scope

- Tenant provisioning seed for employment types, leave types and default leave policies (Pattern A).
- Live links for gender, marital status, document categories, punch types, geography, currency, timezone and date format (Pattern B).
- Platform broadcast for Pattern A masters; tenant self-service import for existing tenants.
- Validation on every Pattern B write path so live links fail closed.
- Backfill migration for existing tenants and existing free-text data.
- Frontend dropdowns and import actions.

### 0.2 Out of scope (defer)

- Payroll/statutory calculation masters and wage ceilings.
- Tenant overrides of notification templates (Phase 14 delivers live template resolution only; override table is Phase 15).
- Localization of labels (`sys_languages` has no tenant locale yet).
- Reworking engine state machines to database-driven statuses.
- Adding global masters for departments, designations, shifts or holidays (tenant-specific by design).

### 0.3 Assumptions to confirm during build

- The platform master set at build time is: 5 employment types, 4 genders (plus legacy `OTHER`), 5 marital statuses, 10 leave categories, 6 punch types, 8 attendance statuses, 8 document categories.
- Default leave entitlements are **operational starter values**, not a legal opinion. They must be signed off by product/compliance and remain tenant-editable.
- Existing tenants with at least one row in a master table are treated as "configured" and are not auto-seeded.

### 0.4 Definition of Done

1. Registering a tenant returns `201`, and `GET /api/v1/org/employment-types` immediately returns every active platform employment type, including `PERMANENT`.
2. `GET /api/v1/leave/types` immediately returns the seeded types, and `GET /api/v1/leave/policies` returns a default policy for each type flagged `seed_default_policy`.
3. Re-running the seed, the broadcast, or the import endpoint inserts zero duplicate rows.
4. Tenant edits never change `vrmhr_sys`; platform edits never retroactively change tenant copies.
5. Invalid `genderId`, `documentCategoryId`, punch-type id, country/state/city, currency, timezone or date format produce `400 VALIDATION_ERROR`.
6. All new backend paths are covered by integration tests; the acceptance flow is covered by one Playwright spec.
7. `ck_audit_events_action` includes the new actions; `flyway migrate` is clean from V71 and from an empty database.

---

## 1. Phase 14 Workstreams

| WS | Workstream | Effort | Depends on |
|---|---|---|---|
| 14.1 | Database: schema links, platform defaults, backfill | M | — |
| 14.2 | Backend: provisioning seed, broadcast, tenant import, validation, template resolver | L | 14.1 |
| 14.3 | Frontend: dropdowns, empty states, import actions | M | 14.2 |
| 14.4 | Existing-tenant remediation | S | 14.1, 14.2 |
| 14.5 | Test strategy and traceability | M | 14.1–14.4 |
| 14.6 | Rollout, rollback, risks | S | all |

---

## 14.1 Database

Three migrations, following the repository convention of separating schema, data backfill and audit-action whitelist changes.

### 14.1.1 `V72__global_master_links.sql` — schema and platform defaults

**Pattern A provenance (copy sources).**

```sql
ALTER TABLE vrmhr_org.org_employment_types
    ADD COLUMN sys_employment_type_id UUID;

ALTER TABLE vrmhr_org.org_employment_types
    ADD CONSTRAINT fk_org_employment_types_sys
        FOREIGN KEY (sys_employment_type_id)
        REFERENCES vrmhr_sys.sys_employment_types (employment_type_id);

CREATE UNIQUE INDEX uq_org_employment_types_tenant_sys
    ON vrmhr_org.org_employment_types (tenant_id, sys_employment_type_id)
    WHERE sys_employment_type_id IS NOT NULL AND is_deleted = FALSE;

ALTER TABLE vrmhr_lev.lev_leave_types
    ADD COLUMN sys_leave_category_id UUID;

ALTER TABLE vrmhr_lev.lev_leave_types
    ADD CONSTRAINT fk_lev_leave_types_sys_category
        FOREIGN KEY (sys_leave_category_id)
        REFERENCES vrmhr_sys.sys_leave_categories (leave_category_id);

CREATE UNIQUE INDEX uq_lev_leave_types_tenant_sys
    ON vrmhr_lev.lev_leave_types (tenant_id, sys_leave_category_id)
    WHERE sys_leave_category_id IS NOT NULL AND is_deleted = FALSE;
```

**Pattern B live links.**

```sql
-- Gender: replaces the free-string enum over time; legacy column is retained.
ALTER TABLE vrmhr_emp.emp_employees
    ADD COLUMN gender_id UUID;

ALTER TABLE vrmhr_emp.emp_employees
    ADD CONSTRAINT fk_emp_employees_gender
        FOREIGN KEY (gender_id) REFERENCES vrmhr_sys.sys_genders (gender_id);

CREATE INDEX ix_emp_employees_tenant_gender
    ON vrmhr_emp.emp_employees (tenant_id, gender_id);

-- Punch types: keep the code snapshot, add the governed reference.
ALTER TABLE vrmhr_att.att_records
    ALTER COLUMN check_in_source  TYPE VARCHAR(40),
    ALTER COLUMN check_out_source TYPE VARCHAR(40),
    ADD COLUMN check_in_punch_type_id  UUID,
    ADD COLUMN check_out_punch_type_id UUID;

ALTER TABLE vrmhr_att.att_records
    ADD CONSTRAINT fk_att_records_check_in_punch_type
        FOREIGN KEY (check_in_punch_type_id)
        REFERENCES vrmhr_sys.sys_punch_types (punch_type_id),
    ADD CONSTRAINT fk_att_records_check_out_punch_type
        FOREIGN KEY (check_out_punch_type_id)
        REFERENCES vrmhr_sys.sys_punch_types (punch_type_id);

CREATE INDEX ix_att_records_tenant_check_in_punch
    ON vrmhr_att.att_records (tenant_id, check_in_punch_type_id);
CREATE INDEX ix_att_records_tenant_check_out_punch
    ON vrmhr_att.att_records (tenant_id, check_out_punch_type_id);

-- Geography: ids for the profile; branches/locations are validated in the
-- service layer in this phase and get ids in Phase 15.
ALTER TABLE vrmhr_org.org_organization_profiles
    ADD COLUMN country_id UUID,
    ADD COLUMN state_id   UUID,
    ADD COLUMN city_id    UUID;

ALTER TABLE vrmhr_org.org_organization_profiles
    ADD CONSTRAINT fk_org_profiles_country
        FOREIGN KEY (country_id) REFERENCES vrmhr_sys.sys_countries (country_id),
    ADD CONSTRAINT fk_org_profiles_state
        FOREIGN KEY (state_id) REFERENCES vrmhr_sys.sys_states (state_id),
    ADD CONSTRAINT fk_org_profiles_city
        FOREIGN KEY (city_id) REFERENCES vrmhr_sys.sys_cities (city_id);
```

**Relax the punch-source value lists; the FK becomes authoritative.** Keep the null-pair rules so a status/timestamp mismatch is still rejected.

```sql
ALTER TABLE vrmhr_att.att_records
    DROP CONSTRAINT ck_att_records_check_in_source,
    DROP CONSTRAINT ck_att_records_check_out_source;

ALTER TABLE vrmhr_att.att_records
    ADD CONSTRAINT ck_att_records_check_in_source_pair CHECK (
        (check_in_at IS NULL AND check_in_source IS NULL)
        OR (check_in_at IS NOT NULL AND check_in_source IS NOT NULL)
    ),
    ADD CONSTRAINT ck_att_records_check_out_source_pair CHECK (
        (check_out_at IS NULL AND check_out_source IS NULL)
        OR (check_out_at IS NOT NULL AND check_out_source IS NOT NULL)
    );
```

Pre-flight check (must return zero rows before applying):

```sql
SELECT 'check_in' AS column_name, check_in_source AS code, count(*)
FROM vrmhr_att.att_records
WHERE check_in_source IS NOT NULL
  AND check_in_source NOT IN (SELECT code FROM vrmhr_sys.sys_punch_types WHERE is_deleted = FALSE)
GROUP BY check_in_source
UNION ALL
SELECT 'check_out', check_out_source, count(*)
FROM vrmhr_att.att_records
WHERE check_out_source IS NOT NULL
  AND check_out_source NOT IN (SELECT code FROM vrmhr_sys.sys_punch_types WHERE is_deleted = FALSE)
GROUP BY check_out_source;
```

**Platform master data adjustments.**

```sql
-- Preserve existing employee values: the API and DB already accept OTHER.
INSERT INTO vrmhr_sys.sys_genders
    (code, name, sort_order, created_by, updated_by)
VALUES
    ('OTHER', 'Other', 45,
     '00000000-0000-0000-0000-000000000000',
     '00000000-0000-0000-0000-000000000000')
ON CONFLICT DO NOTHING;

-- Starter entitlements for provisioning. NULL + FALSE = type only, no policy.
ALTER TABLE vrmhr_sys.sys_leave_categories
    ADD COLUMN default_entitlement_days NUMERIC(5,2),
    ADD COLUMN seed_default_policy     BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE vrmhr_sys.sys_leave_categories
SET default_entitlement_days = v.days,
    seed_default_policy      = TRUE
FROM (VALUES
    ('EARNED',      18.00),
    ('SICK',        12.00),
    ('CASUAL',      12.00),
    ('MATERNITY',  182.00),
    ('PATERNITY',   15.00),
    ('BEREAVEMENT',  5.00),
    ('MARRIAGE',     5.00),
    ('STUDY',       10.00)
) AS v(code, days)
WHERE sys_leave_categories.code = v.code;

-- COMPENSATORY is earned through work, UNPAID has no fixed entitlement.
UPDATE vrmhr_sys.sys_leave_categories
SET default_entitlement_days = NULL,
    seed_default_policy      = FALSE
WHERE code IN ('COMPENSATORY', 'UNPAID');
```

Add a CHECK that a seeded policy always has an entitlement:

```sql
ALTER TABLE vrmhr_sys.sys_leave_categories
    ADD CONSTRAINT ck_sys_leave_categories_default_entitlement CHECK (
        seed_default_policy = FALSE
        OR (default_entitlement_days IS NOT NULL
            AND default_entitlement_days > 0
            AND default_entitlement_days <= 365)
    );
```

### 14.1.2 `V73__global_master_backfill.sql` — existing data

Runs as the migration role with `FORCE RLS` on tenant tables, so it must loop tenants and set `app.tenant_id`, exactly like V12/V40/V70. Every statement is idempotent.

**Provenance backfill (Pattern A).**

```sql
-- A tenant may already hold two rows that map to the same platform record
-- (codes are case-sensitively unique per tenant). Link only the oldest row so
-- the (tenant_id, sys_*) unique index cannot be violated.
WITH candidate AS (
    SELECT t.employment_type_id,
           s.employment_type_id AS sys_id,
           row_number() OVER (
               PARTITION BY t.tenant_id, s.employment_type_id
               ORDER BY t.created_at, t.employment_type_id
           ) AS rn
    FROM vrmhr_org.org_employment_types t
    JOIN vrmhr_sys.sys_employment_types s
      ON upper(t.employment_type_code) = s.code
     AND s.is_deleted = FALSE
    WHERE t.sys_employment_type_id IS NULL
)
UPDATE vrmhr_org.org_employment_types t
SET sys_employment_type_id = c.sys_id
FROM candidate c
WHERE t.employment_type_id = c.employment_type_id
  AND c.rn = 1;

WITH candidate AS (
    SELECT t.leave_type_id,
           c.leave_category_id AS sys_id,
           row_number() OVER (
               PARTITION BY t.tenant_id, c.leave_category_id
               ORDER BY t.created_at, t.leave_type_id
           ) AS rn
    FROM vrmhr_lev.lev_leave_types t
    JOIN vrmhr_sys.sys_leave_categories c
      ON (upper(t.leave_type_code) = c.code
          OR upper(t.leave_type_name) = upper(c.name))
     AND c.is_deleted = FALSE
    WHERE t.sys_leave_category_id IS NULL
)
UPDATE vrmhr_lev.lev_leave_types t
SET sys_leave_category_id = c.sys_id
FROM candidate c
WHERE t.leave_type_id = c.leave_type_id
  AND c.rn = 1;
```

**Gender backfill.** `OTHER` maps to the new legacy `sys_genders` row; unknown values stay `NULL` so they can be reviewed.

```sql
UPDATE vrmhr_emp.emp_employees e
SET gender_id = g.gender_id
FROM vrmhr_sys.sys_genders g
WHERE upper(e.gender) = g.code
  AND e.gender_id IS NULL
  AND g.is_deleted = FALSE;
```

**Punch-type backfill.** V58 already normalized `SELF`→`SELF_WEB` and `HR`→`HR_MANUAL`, so a direct code join is exact.

```sql
UPDATE vrmhr_att.att_records r
SET check_in_punch_type_id = p.punch_type_id
FROM vrmhr_sys.sys_punch_types p
WHERE r.check_in_source = p.code
  AND r.check_in_punch_type_id IS NULL;

UPDATE vrmhr_att.att_records r
SET check_out_punch_type_id = p.punch_type_id
FROM vrmhr_sys.sys_punch_types p
WHERE r.check_out_source = p.code
  AND r.check_out_punch_type_id IS NULL;
```

**Document-category backfill.** Normalize free text (`ID Proof`, `id-proof`, `ID_PROOF` → `ID_PROOF`) and leave unmatched rows `NULL` for manual review.

```sql
UPDATE vrmhr_emp.emp_employee_documents d
SET document_category_id = c.document_category_id
FROM vrmhr_sys.sys_document_categories c
WHERE d.document_category_id IS NULL
  AND (
        upper(regexp_replace(d.document_type, '[^a-zA-Z0-9]+', '_', 'g')) = c.code
        OR upper(trim(d.document_type)) = upper(c.name)
      )
  AND c.is_deleted = FALSE;
```

**Profile geography backfill.** Country ids resolve from the ISO code; state/city ids resolve only on an exact name match inside the parent scope. Never guess a fuzzy match.

```sql
UPDATE vrmhr_org.org_organization_profiles p
SET country_id = c.country_id
FROM vrmhr_sys.sys_countries c
WHERE upper(p.country) = c.iso_code
  AND p.country_id IS NULL
  AND c.is_deleted = FALSE;

UPDATE vrmhr_org.org_organization_profiles p
SET state_id = s.state_id
FROM vrmhr_sys.sys_states s
WHERE p.country_id = s.country_id
  AND upper(trim(p.state)) = upper(s.name)
  AND p.state_id IS NULL
  AND s.is_deleted = FALSE;

UPDATE vrmhr_org.org_organization_profiles p
SET city_id = ci.city_id
FROM vrmhr_sys.sys_cities ci
WHERE p.state_id = ci.state_id
  AND upper(trim(p.city)) = upper(ci.name)
  AND p.city_id IS NULL
  AND ci.is_deleted = FALSE;
```

**Existing-tenant seeding (only when the master table has no rows at all, including soft-deleted).**

```sql
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN
        SELECT tenant_id FROM vrmhr_tenant.tenant_tenants
        WHERE is_deleted = FALSE ORDER BY tenant_id
    LOOP
        PERFORM set_config('app.tenant_id', t.tenant_id::text, true);

        INSERT INTO vrmhr_org.org_employment_types
            (tenant_id, employment_type_code, employment_type_name,
             description, sys_employment_type_id, created_by, updated_by)
        SELECT t.tenant_id, s.code, s.name, s.description,
               s.employment_type_id,
               '00000000-0000-0000-0000-000000000000',
               '00000000-0000-0000-0000-000000000000'
        FROM vrmhr_sys.sys_employment_types s
        WHERE s.is_active = TRUE AND s.is_deleted = FALSE
          AND NOT EXISTS (
              SELECT 1 FROM vrmhr_org.org_employment_types e
              WHERE e.tenant_id = t.tenant_id   -- include soft-deleted rows
          )
        ON CONFLICT (tenant_id, employment_type_code)
            WHERE is_deleted = FALSE DO NOTHING;

        -- Leave types only when the tenant has none.
        INSERT INTO vrmhr_lev.lev_leave_types
            (tenant_id, leave_type_code, leave_type_name, is_paid,
             description, sys_leave_category_id, created_by, updated_by)
        SELECT t.tenant_id, c.code, c.name, c.is_paid, c.description,
               c.leave_category_id,
               '00000000-0000-0000-0000-000000000000',
               '00000000-0000-0000-0000-000000000000'
        FROM vrmhr_sys.sys_leave_categories c
        WHERE c.is_active = TRUE AND c.is_deleted = FALSE
          AND NOT EXISTS (
              SELECT 1 FROM vrmhr_lev.lev_leave_types lt
              WHERE lt.tenant_id = t.tenant_id   -- include soft-deleted rows
          )
        ON CONFLICT (tenant_id, leave_type_code)
            WHERE is_deleted = FALSE DO NOTHING;
    END LOOP;

    PERFORM set_config('app.tenant_id', '', true);
END $$;
```

Default policies for existing tenants are created by the same idempotent query pattern, but only where the tenant had no leave types before this run. Implementation note: capture the set of tenants seeded above in a `CREATE TEMP TABLE` (or a CTE-driven `INSERT ... RETURNING tenant_id`) and join policies to it, so a tenant with pre-existing custom types never receives surprise policies. Policy columns: `effective_from = CURRENT_DATE`, `accrual_frequency = 'NONE'`, `requires_manager_approval = TRUE`, `is_paid` inherited from the category, entitlement from `default_entitlement_days`.

### 14.1.3 `V74__phase14_audit_actions.sql`

Extends the allow-list, following V55.1/V70: drop and re-add `ck_audit_events_action` with the existing list plus

- `TENANT_MASTERS_SEEDED`
- `PLATFORM_MASTER_BROADCAST`
- `ORG_EMPLOYMENT_TYPES_IMPORTED`
- `LEAVE_TYPES_IMPORTED`
- `EMPLOYEE_GENDER_LINKED` (optional, if gender changes are audited separately)

---

## 14.2 Backend

### 14.2.1 New `TenantMasterSeedService`

Location: `com.vrevium.hris.tenant.service` (it spans `vrmhr_org` and `vrmhr_lev`, and belongs to provisioning).

```java
public interface TenantMasterSeedService {
    SeedResult seedDefaults(UUID tenantId, UUID actorId);     // registration path
    SeedResult seedMissing(UUID tenantId, UUID actorId, EnumSet<MasterKind> kinds); // import/broadcast
}
```

Behavior:

1. `seedDefaults` runs inside the caller's tenant transaction (`TenantAwareTransactionCallback` already set `app.tenant_id`). Do **not** open a nested transaction or use a bypass role.
2. Read active platform rows through `SysEmploymentTypeRepository.findAllByIsDeletedFalseOrderBySortOrderAsc()` and the equivalent leave-category repository. Use entities, not `MasterResponse`: provisioning needs `description`, `is_paid` and the platform id, and should not depend on a presentation DTO. Tenant list endpoints keep their existing alphabetical ordering (`EmploymentTypeRepository.findAllActive`), so copied rows appear in the same order as hand-created ones.
3. Treat a tenant as "already configured" when the master table contains **any** row, including soft-deleted rows, so a deliberate deletion is never undone by provisioning. Insert with native idempotent SQL (`INSERT ... SELECT ... ON CONFLICT (tenant_id, employment_type_code) WHERE is_deleted = FALSE DO NOTHING`) and always set the provenance column.
4. Seed leave policies only for categories with `seed_default_policy = TRUE`, using `default_entitlement_days`; guard with `NOT EXISTS` on `(tenant_id, leave_type_id)` where `is_deleted = FALSE AND is_active = TRUE`.
5. Emit one audit event: `auditService.recordSystem(tenantId, "TENANT_MASTERS_SEEDED", "TENANT", tenantId, Map.of("employmentTypes", n, "leaveTypes", m, "leavePolicies", k))`.
6. Return `SeedResult(employmentTypesInserted, leaveTypesInserted, leavePoliciesInserted, skippedExisting)` so callers (import/broadcast) can report.
7. Governed by `app.master.seed.enabled` (default `true`) so operations can disable seeding without a deployment.

**Why native inserts.** The seed must copy platform `description`, `is_paid` and the provenance id without per-row entity churn; a set-based insert keeps provisioning O(rows) with one round trip per master and avoids partial-entity validation noise. Tenant list ordering is unchanged (the tenant endpoints order alphabetically by name).

### 14.2.2 `TenantService.registerTenant` wiring

Insert one call after the default attendance policy (masters do not depend on it, but this keeps the existing provisioning narrative intact):

```java
attendancePolicyService.createDefaultForTenant(tenantId, actorId);
tenantMasterSeedService.seedDefaults(tenantId, actorId);   // Phase 14
tenantSubscriptionService.provisionTrial(tenantId, actorId);
```

Consequences to handle:

- `TenantService` constructor gains the dependency; update any direct unit tests.
- Seeding failure must fail registration (it is in the same transaction). A tenant without its baseline is exactly the defect being fixed, so partial success is not acceptable.
- Registration latency grows by roughly 25 indexed inserts (5 employment types, 10 leave types, 8 default policies) plus 2 platform reads. Measure and record; no N+1.

### 14.2.3 Tenant import endpoints (recovery path for existing tenants)

| Method | Path | Permission | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/org/employment-types/import-platform-defaults` | `ORG_EMPLOYMENT_TYPE_WRITE` | Insert missing active platform types; never update existing codes |
| `POST` | `/api/v1/leave/types/import-platform-defaults` | `LEAVE_TYPE_WRITE` | Insert missing active types + policies for `seed_default_policy` |

Both return `{ "inserted": n, "skipped": m }`, are idempotent, write `ORG_EMPLOYMENT_TYPES_IMPORTED` / `LEAVE_TYPES_IMPORTED`, and are audit-visible to the tenant. The frontend uses them from the empty state of the existing master pages.

### 14.2.4 Platform broadcast (Pattern A only)

| Method | Path | Permission | Behavior |
|---|---|---|---|
| `POST` | `/api/v1/platform/masters/{master}/broadcast` | `PLATFORM_ADMIN` | `master` ∈ `EMPLOYMENT_TYPES`, `LEAVE_TYPES`. For every live tenant, insert missing rows from active platform masters. |

`PlatformMasterBroadcastService`:

- Paginates tenants (never loads all into memory).
- Opens one `TenantAwareTransactionCallback` transaction per tenant and calls `seedMissing`.
- Catches and records per-tenant failures; returns `{ "master": "...", "tenantsScanned": n, "tenantsUpdated": n, "rowsInserted": n, "failures": [...] }`.
- Writes a platform audit event plus one `recordPlatformTenantEvent` per changed tenant.
- Never updates, deactivates or deletes tenant rows. A tenant that renamed `PERMANENT` keeps its rename.
- Threshold: above a configurable tenant count (e.g. `app.master.broadcast.sync-threshold`), the endpoint queues a background job and returns `202` with a job reference rather than holding the HTTP request.

**Why broadcast is an explicit action, not an implicit side effect of `PUT /platform/employment-types`.** An implicit broadcast on every platform edit would silently overwrite or resurrect tenant-owned rows and turn a routine master correction into a cross-tenant data migration. The safer contract is: the `PUT` changes the platform master only; a separate platform-admin action (`broadcast`) adds rows that tenants do not yet have, never updates existing ones, and reports exactly what it changed. This still satisfies the "optionally broadcast" requirement while keeping the blast radius auditable. If a future product decision wants opt-in auto-broadcast, it should be a per-master platform setting that calls the same service — not logic embedded in the CRUD update.

### 14.2.5 Read endpoints and validation (Pattern B)

| Area | Change |
|---|---|
| Document categories | Add `SysDocumentCategory` entity, repository, `PlatformMasterDataService` list/create/update (mirror the coded-master pattern), and `GET/POST/PUT /api/v1/platform/document-categories`. Tenant read permission: `EMPLOYEE_READ`. |
| Gender | `EmployeeRequest` gains `UUID genderId` (optional, mutually consistent with legacy `gender`). `EmployeeService` validates `genderId` against active `sys_genders`; derives the legacy `gender` column (`MALE`/`FEMALE`/everything else → `OTHER`) so the existing CHECK and exports keep working. `EmployeeDetailResponse` gains `genderId`, `genderCode`, `genderName`. |
| Marital status | `emp_employees.marital_status_id` maps in `Employee`/`EmployeeRequest`/`EmployeeDetailResponse`; family already supports both FKs — validate they are active platform rows. |
| Documents | `EmployeeDocumentRequest` gains `UUID documentCategoryId`. Service validates it and, when `documentType` is blank, derives it from the category name. Response includes `documentCategoryId`, code and name. `documentCategoryId` stays nullable for legacy rows. |
| Punch types | `AttendanceRecordRequest` accepts optional `checkInPunchTypeId`/`checkOutPunchTypeId`; service maps them to codes and rejects unknown ids. Existing code-only clients keep working. Legacy rows without ids remain valid. |
| Org profile | `OrganizationProfileService` validates `country`, `state`, `city`, `currency`, `timezone`, `dateFormat` against `vrmhr_sys` (new `PlatformReferenceLookup` with `requireCountry`, `requireState`, `requireCityName`, `requireCurrency`, `requireTimezone`, `requireDateFormat`). Resolve and store the matching ids when possible. Branch/work-location services reuse the same lookup for their text fields. |
| Leave policy | Already validates `leaveCategoryId`; add a guard that a policy's category matches the leave type's `sys_leave_category_id` when both are set (warn/fill rather than reject on legacy data). |

Validation errors use the existing `BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", ...)` convention. No new exception type.

### 14.2.6 Notification template resolution (G12)

- Add `NotificationTemplateResolver` that loads `sys_notification_templates` by `(templateCode, channel, locale)` with fallback to `locale = 'en'`, then to the current hardcoded string.
- Replace the body strings in `SmtpEmailService` / `LoggingEmailService` with resolver calls for `LEAVE_APPROVED`, `LEAVE_REJECTED`, `LEAVE_APPROVAL_PENDING`, `ATTENDANCE_REGULARIZATION_PENDING` (the seeded codes).
- Render `{{placeholder}}` tokens with a simple map substitution; do not add a template-engine dependency.
- Tenant overrides are explicitly deferred; the resolver reads the platform row live, so platform edits take effect on the next send (matching the "next reference call" promise in `API_DESIGN.md`).

### 14.2.7 Caching decision

No cache is added in Phase 14. All lookups are small indexed reads on tables with fewer than 300 rows, and the platform read path already has no cache. If profiling shows pressure, add a request-scoped or short-TTL cache with explicit eviction on platform writes in Phase 15 — never a cache that can serve a deactivated master indefinitely.

---

## 14.3 Frontend

| Screen | Change |
|---|---|
| `EmployeeFormPage` | Replace the hardcoded gender `<option>` list with options from `GET /platform/genders` (`fetchMasterRows('genders')`). Submit `genderId`. On edit, prefer `employee.genderId` and fall back to the legacy code mapping. Keep a "Not specified" option. |
| `EmployeeRecordPanels` (family) | Add gender and marital-status selects wired to `genderId` / `maritalStatusId` (the request DTO already supports them). |
| `EmployeeSubresources` (documents) | Replace free-text "Document type" with a `Combobox` of `/platform/document-categories`; submit `documentCategoryId`. Keep a free-text fallback only when editing legacy rows without a category. |
| `EmploymentTypesPage` | Empty state renders "Import platform defaults" (calls the new import endpoint, confirms, invalidates `org-employment-types`). Add an optional `actions` slot to `OrgMasterDataPage` rather than a new page. |
| `LeaveTypesPage` | Same import action (types + policies), invalidates `leave-types` and `leave-policies`. |
| `LeavePoliciesPage` | No structural change: categories already come from `/platform/leave-categories`, and types now exist after seeding. Show the category pre-selected when it matches the type's inherited category. |
| `AttendanceListPage` | Build `CHECK_IN_SOURCE_LABELS` from `GET /platform/punch-types` with the current hardcoded map as fallback. Optional in Phase 14 but keeps G6 end-to-end. |
| `OrgProfilePage` | No new calls needed (already reads platform masters); country/state/city now persist ids too, and the server validates. Surface `400` field errors through the existing form error path. |

Shared work: extend `frontend/src/modules/platform/api.ts` with `fetchDocumentCategories()` and a `fetchMasterOptions` helper; add types to `frontend/src/types` for the new id fields.

---

## 14.4 Existing-Tenant Remediation

Three layers, in order of safety:

1. **V73 auto-seed** for tenants whose master table has no rows at all (including soft-deleted). Conservative: any existing row — custom or deliberately deleted — disables auto-seeding for that tenant/master.
2. **Tenant import button** (14.2.3) for tenants that already have some custom data and want the rest.
3. **Platform broadcast** (14.2.4) for a coordinated rollout (e.g. after adding a new statutory leave category).

Operational query to size the population before deployment:

```sql
SELECT
  (SELECT count(*) FROM vrmhr_tenant.tenant_tenants WHERE is_deleted = FALSE) AS tenants,
  (SELECT count(DISTINCT tenant_id) FROM vrmhr_org.org_employment_types WHERE is_deleted = FALSE) AS with_employment_types,
  (SELECT count(DISTINCT tenant_id) FROM vrmhr_lev.lev_leave_types WHERE is_deleted = FALSE) AS with_leave_types;
```

The difference is the population V73 will seed. Report it in the release notes.

---

## 14.5 Test Strategy

### 14.5.1 Layers and tooling

| Layer | Tool | Purpose |
|---|---|---|
| Migration | Testcontainers `postgres:17` + Flyway `target=71` then `migrate()` | Prove V72–V74 apply cleanly to a populated pre-Phase-14 schema and backfill correctly |
| Backend integration | `@SpringBootTest(RANDOM_PORT)` + `AbstractPostgresIT`, reusing the `registerAndLogin` helper from `PlatformGlobalFoundationIT` | Prove provisioning, idempotency, isolation, permissions, validation |
| Frontend unit | Vitest + RTL, existing mocked-api pattern | Prove dropdowns render platform values and submit ids |
| End-to-end | Playwright, reusing `registerTenant` from `frontend/e2e/full-workflow.spec.ts` | Prove the user-visible acceptance criterion |
| Regression | Existing suites (`TenantIsolationIT`, `LeaveRlsIT`, `PlatformGlobalFoundationIT`, `Phase12OrgHrIT`, `AttendanceHrIT`) | Prove the new FKs/validation did not change existing contracts |

### 14.5.2 Required test cases

| ID | Layer | Scenario | Assertion |
|---|---|---|---|
| **TC-GF-01** | Backend IT | Register tenant, immediately `GET /api/v1/org/employment-types` | `200`; count equals active `sys_employment_types`; contains `PERMANENT` with name `Permanent`; response matches the ordering of the existing tenant endpoint (alphabetical by name) |
| **TC-GF-02** | Backend IT | Register tenant, `GET /api/v1/leave/types` and `/leave/policies` | 10 types incl. `MATERNITY`; a policy exists for every `seed_default_policy` category; `COMPENSATORY`/`UNPAID` have no seeded policy; each policy `leaveCategoryId` matches its type provenance |
| **TC-GF-03** | Backend IT | Tenant A renames `PERMANENT` → `Regular`, deactivates `INTERN`; tenant B registers | `vrmhr_sys` unchanged; tenant B sees `Permanent` and `Intern`; tenant A sees its edits; A's changes do not leak |
| **TC-GF-04** | Backend IT | Run `seedMissing` twice and platform broadcast twice | Second run inserts `0`; counts stable; no unique-index violation |
| **TC-GF-05** | Backend IT | Platform deactivates `CONSULTANT`, then provisions a new tenant | Existing tenants keep the copy (active); the new tenant does not receive `CONSULTANT` |
| **TC-GF-06** | Backend IT | Platform creates `APPRENTICE`, broadcast `EMPLOYMENT_TYPES` | Every live tenant gains exactly one row; tenant-customized names/types untouched; summary counts match |
| **TC-GF-07** | Backend IT | Existing tenant with one custom type calls import | Only missing platform types inserted; custom row untouched; employee role gets `403` |
| **TC-GF-08** | Backend IT | Create employee with `genderId` = valid / random UUID / inactive master | Valid stores id and derives `gender`; random → `400 VALIDATION_ERROR`; inactive → `400` |
| **TC-GF-09** | Backend IT | Create family member with `genderId` + `maritalStatusId` | Persisted and returned; unknown ids rejected |
| **TC-GF-10** | Backend IT | `GET /platform/document-categories` as tenant admin; create document with `documentCategoryId` only; with unknown id | List returns 8; `documentType` derived from category; unknown → `400`; legacy null-category row still readable |
| **TC-GF-11** | Backend IT | HR records attendance with `checkInPunchTypeId = BIOMETRIC`; add a new platform punch type and record with it | `check_in_source` derives `BIOMETRIC`; new code accepted (CHECK relaxed, FK valid); unknown id → `400` |
| **TC-GF-12** | Backend IT | Update org profile with invalid currency / timezone / country / state / city | Each returns `400`; valid values persist and ids resolve |
| **TC-GF-13** | Backend IT | Owner-level count of seeded rows per tenant; tenant B lists employment types | Exactly the seeded count per tenant; B never sees A's rows (RLS) |
| **TC-GF-14** | Migration IT | Flyway to V71, insert a tenant with a custom type, a tenant with a soft-deleted type, and a tenant with none; add free-text gender/document rows; migrate to latest | Only the empty tenant is seeded; custom and soft-deleted tenants are untouched; provenance, gender, punch and category backfills correct; second migrate is a no-op |
| **TC-GF-15** | Playwright | Register tenant → create employee → open employment type → open leave apply | "Permanent" selectable without visiting settings; leave types present; no console/API errors |
| **TC-GF-16** | Backend IT | Platform edits `LEAVE_APPROVED` body; trigger approval email via the capture service | Captured body uses the edited template, not the hardcoded string; missing template falls back safely |
| **TC-GF-17** | Backend IT (non-functional) | Registration on a cold tenant | Registration succeeds within the existing IT timeout; seeded row counts are as expected; log the measured duration (no invented SLA) |

### 14.5.3 Explicit acceptance test for the original defect

`TC-GF-01` is the contract from the request: **a newly registered tenant sees "Permanent" immediately, with no manual step.** It must be written as a black-box HTTP test (register → login → tenant endpoint), not only as a repository-level assertion, because the defect was partly a frontend/API wiring gap.

### 14.5.4 Test data notes

- Reuse the registration helper that logs in immediately after `POST /api/v1/auth/register`; it already works without an email-verification gate in `PlatformGlobalFoundationIT`.
- Use unique slugs/emails per test (`UUID` suffix) because tenant slug uniqueness is global.
- Do not assert exact monetary or statutory values; assert that seeded entitlements equal `sys_leave_categories.default_entitlement_days`, so the test survives a product change to the starter values.

---

## 14.6 Traceability Matrix

| Gap | DB (V72–V74) | Backend | Frontend | Tests |
|---|---|---|---|---|
| **G1 Employment Types** | `sys_employment_type_id` + FK + unique index (V72); backfill + empty-tenant seed (V73) | `TenantMasterSeedService`, `TenantService`, import endpoint, broadcast | Empty-state import on `EmploymentTypesPage`; dropdown now populated | TC-GF-01, 03, 04, 05, 06, 07, 13, 14, 15 |
| **G2 Leave Types / Categories** | `sys_leave_category_id` + FK; `default_entitlement_days`, `seed_default_policy` (V72); backfill + seed types/policies (V73) | Seed service + default policy creation; import endpoint; category/type consistency guard | Import action on `LeaveTypesPage`; policies page pre-selects inherited category | TC-GF-02, 03, 04, 07, 14, 15 |
| **G3 Genders** | `emp_employees.gender_id` + FK + index; legacy `OTHER` master row; backfill (V72/V73) | `EmployeeRequest/Response`, `EmployeeService` validation + legacy derivation | Gender dropdown from `/platform/genders`; edit mapping | TC-GF-08, 15 |
| **G4 Marital Statuses** | Existing FK (V52/V44) reused; no new column | Map `maritalStatusId` in employee entity/DTOs; family validation | Marital select on employee and family forms; gender on family form | TC-GF-09 |
| **G5 Document Categories** | Existing FK (V54) reused; category backfill (V73) | New entity/repo/service/controller; DTO + service mapping; derive legacy `documentType` | Category combobox in `EmployeeSubresources` | TC-GF-10, 14 |
| **G6 Punch Types** | `check_in/out_punch_type_id` + FKs; relax value CHECKs; backfill (V72/V73) | `AttendanceRecordService` id→code mapping and validation; response fields | Punch labels from `/platform/punch-types` with fallback | TC-GF-11 |
| **G7 Attendance Statuses** | None | Validate engine status against `sys_attendance_statuses`; no tenant copy | No change (labels may later come from master) | Existing attendance suites (regression) |
| **G8 Geography** | `country_id`/`state_id`/`city_id` on profile + FKs; backfill (V72/V73) | `PlatformReferenceLookup` validation on profile, branch, work location | Existing dropdowns; field-level `400` display | TC-GF-12, 14 |
| **G9 Currencies** | Existing `currency` column; no FK added | Validate profile currency against `sys_currencies` | Existing dropdown | TC-GF-12 |
| **G10 Timezones / Date Formats** | None | Validate against `sys_timezones` / `sys_date_formats` | Existing dropdowns | TC-GF-12 |
| **G11 Code Sets** | None | Label lookup for API presentation (read-only) | Optional label consumption; no behavior change | Regression only |
| **G12 Notification Templates** | None (live lookup) | `NotificationTemplateResolver` + email service integration | None | TC-GF-16 |

---

## 14.7 Rollout, Rollback, Risks

### 14.7.1 Deployment order

1. Apply `V72`, `V73`, `V74` to staging; run the population query from 14.4 and record it.
2. Deploy backend with `app.master.seed.enabled=true`; run TC-GF-01 and TC-GF-02 manually against a staging registration.
3. Deploy frontend (it depends on `/platform/document-categories`, so backend first).
4. Run the Playwright acceptance spec.
5. Production: migrations, backend, frontend. Announce the V73 auto-seed in release notes (existing empty tenants will see new master data on next login).

### 14.7.2 Rollback

- All migrations are additive; no columns or tables are dropped. Keep `gender` and `document_type` for at least one release.
- `app.master.seed.enabled=false` disables new-tenant seeding without reverting schema; existing seeded rows are valid tenant data and should not be deleted.
- Broadcast is additive; a rollback only needs to disable the endpoint/flag.
- The legacy punch-source CHECKs are intentionally replaced by FKs; rollback would require re-adding the value lists. Validate the pre-flight query before production.

### 14.7.3 Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Duplicate codes vs. tenant customs | Medium | Medium | Seed only tenants with no rows (including soft-deleted); `ON CONFLICT` on `(tenant_id, code)`; provenance unique index; import never updates |
| Starter entitlements wrong for a jurisdiction | Medium | High (compliance perception) | Configurable platform values, tenant-editable, explicit "starter default" wording, product/compliance sign-off |
| Gender `OTHER` mapping misrepresents identity | Low | Medium | Add `OTHER` as a first-class master row; never coerce `NON_BINARY`/`PREFER_NOT_TO_SAY` into `OTHER` in the new id; only the legacy projection uses `OTHER` |
| Audit action whitelist missed | Medium | High (runtime 500 on audit write) | V74 in the same release; TC-GF-01 exercises the seed audit path |
| Broadcast load / long request | Low today, grows with tenants | Medium | Pagination, per-tenant transactions, failure isolation, background job threshold |
| V73 runtime on many tenants | Medium | Medium | Set-based per-tenant inserts, idempotent, staging timing; move tenant seeding to a one-off admin job if it exceeds the migration window |
| Frontend holds stale master lists after broadcast | Medium | Low | Invalidate `org-employment-types` / `leave-types` queries after import; platform broadcast is admin-side |
| Provenance backfill hits duplicate tenant codes/names | Medium | High (migration failure) | Deterministic `row_number()` backfill links only the oldest match; run the population query on staging first and review duplicates |
| Live-link lookups fail on platform outage | Low (same DB) | Low | Single database; FKs are local; no external dependency |
| RLS bypass introduced accidentally | Low | Critical | Seeding only inside `TenantAwareTransactionCallback`; TC-GF-13 asserts cross-tenant isolation |

### 14.7.4 Release checklist addendum

- [ ] `ck_audit_events_action` includes all Phase 14 actions (V74).
- [ ] Pre-flight punch-source query returns zero unknown codes.
- [ ] `sys_genders` contains `OTHER`; existing `gender = 'OTHER'` rows map 1:1.
- [ ] Every new FK has a supporting `(tenant_id, <fk>)` index.
- [ ] Registration IT proves `PERMANENT` is present before any admin action.
- [ ] Documented starter entitlements reviewed by product/compliance.
- [ ] `docs/DATABASE_DESIGN.md`, `docs/API_DESIGN.md` and `docs/MASTER_ROADMAP.md` updated to describe "inherit on provision" vs "live link" per master.

---

## 14.8 Phase 15 Candidates (explicitly deferred)

- Tenant notification-template overrides (copy-on-write with locale fallback).
- `country_id`/`state_id`/`city_id` on branches and work locations, plus a single address model.
- Attendance-status labels and code-set-driven API presentation.
- Retirement of `emp_employees.gender` and `emp_employee_documents.document_type` after reports/exports are migrated.
- Maternity/paternity policy auto-provisioning from `sys_leave_categories` defaults.
- Background job infrastructure for large-tenant broadcasts.
