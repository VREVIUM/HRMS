# Database Design

## Phase 1: Foundation

Phase 1 creates **no business tables**. Migration
`V1__create_foundation_schema.sql` creates only the module schemas:

```text
vrmhr_sys
vrmhr_tenant
vrmhr_auth
vrmhr_iam
vrmhr_org
vrmhr_emp
vrmhr_att
vrmhr_lev
vrmhr_shift
vrmhr_audit
vrmhr_notif
```

PostgreSQL folds unquoted identifiers to lowercase, so the logical schema name
`VRMHR_<MODULE>` is stored as `vrmhr_<module>`.

No employee, attendance, leave, shift, or other HR business table exists in
Phase 1. Flyway records applied migrations in its own `flyway_schema_history`
table. A separate `schema_meta` table is not used because Flyway already provides
migration tracking.

## Time Handling

- Audit timestamps (`created_at`, `updated_at`, `deleted_at`) use `TIMESTAMPTZ`
  and remain timezone-aware.
- Application code uses `OffsetDateTime` or `Instant` for these values, never
  `LocalDateTime`.
- The JVM default timezone is not changed.
- Jackson renders timestamps in `Asia/Kolkata` through
  `spring.jackson.time-zone`.
- Hibernate binds JDBC timestamps in `Asia/Kolkata` through
  `hibernate.jdbc.time_zone`.
- The PostgreSQL session timezone is set per connection with the JDBC URL
  option:
  `jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified&TimeZone=Asia%2FKolkata`
- PostgreSQL 17 rejects the legacy `Asia/Calcutta` alias. The pgjdbc driver
  sends the JVM default timezone as a startup parameter before URL options are
  applied, so a Windows host whose JVM reports `Asia/Calcutta` must start the
  backend with the launch flag `-Duser.timezone=Asia/Kolkata`. This is a host
  launch workaround for the driver, not an application-level default; Linux
  hosts (CI and production) use `UTC` as the JVM default and rely on the URL
  option alone.
- **Windows dev hosts require `-Duser.timezone=Asia/Kolkata` via the pom
  `windows-timezone` profile; Linux hosts need no flag.**
- Shift start and end times are `TIME` wall-clock values, not `TIMESTAMPTZ`.
  They are interpreted in the organization-profile timezone only; a shift never
  carries its own timezone (D-29).
- `shift_shifts.is_overnight` is generated from the wall-clock values as
  `end_time <= start_time`. Overnight shifts are stored unchanged
  (`22:00`-`06:00`) and are never normalized to a next-day instant.
- Current-shift responses resolve `endsAtLocal` from `asOfDate` plus
  `is_overnight`, so consumers receive the concrete next-day end instant without
  the database rewriting shift history.

## Naming Conventions

### Schemas

Logical schema name: `VRMHR_<MODULE>`.

Examples: `VRMHR_SYS`, `VRMHR_TENANT`, `VRMHR_AUTH`, `VRMHR_IAM`, `VRMHR_ORG`,
`VRMHR_EMP`, `VRMHR_ATT`, `VRMHR_LEV`, `VRMHR_SHIFT`, `VRMHR_AUDIT`,
`VRMHR_NOTIF`.

### Tables

Table name: `<MODULE>_<ENTITY_PLURAL>`.

Examples:

- `VRMHR_TENANT.TENANT_USERS`
- `VRMHR_SYS.SYS_APP_SETTINGS`
- `VRMHR_ORG.ORG_DEPARTMENTS`
- `VRMHR_EMP.EMP_EMPLOYEES`
- `VRMHR_ATT.ATT_RECORDS`
- `VRMHR_LEV.LEV_REQUESTS`
- `VRMHR_SHIFT.SHIFT_SHIFTS`
- `VRMHR_AUDIT.AUDIT_EVENTS`
- `VRMHR_NOTIF.NOTIF_NOTIFICATIONS`

### Primary Keys

Primary key column: `<ENTITY_SINGULAR>_ID`.

Examples: `TENANT_USER_ID`, `SETTING_ID`, `DEPARTMENT_ID`, `EMPLOYEE_ID`,
`ATTENDANCE_ID`, `LEAVE_REQUEST_ID`, `SHIFT_ID`, `AUDIT_ID`, `NOTIFICATION_ID`.

Primary keys are UUIDs. The database default is `gen_random_uuid()`.

## Mandatory Common Columns

Every ordinary, mutable, tenant-owned business master table must contain the
following columns, in addition to its business-specific columns:

| Column | Type | Null | Default |
| --- | --- | --- | --- |
| `<ENTITY>_ID` | `UUID` | NO | `gen_random_uuid()` |
| `tenant_id` | `UUID` | NO | None |
| `status` | `SMALLINT` | NO | `1` |
| `is_active` | `BOOLEAN` | NO | `TRUE` |
| `is_deleted` | `BOOLEAN` | NO | `FALSE` |
| `created_by` | `UUID` | NO | None |
| `created_at` | `TIMESTAMPTZ` | NO | `CURRENT_TIMESTAMP` |
| `updated_by` | `UUID` | NO | None |
| `updated_at` | `TIMESTAMPTZ` | NO | `CURRENT_TIMESTAMP` |
| `deleted_by` | `UUID` | YES | `NULL` |
| `deleted_at` | `TIMESTAMPTZ` | YES | `NULL` |
| `row_version` | `BIGINT` | NO | `1` |
| `remarks` | `TEXT` | YES | `NULL` |

Every table with these columns must enforce:

```sql
CHECK (status IN (0, 1, 2))
CHECK (is_active = (status = 1 AND is_deleted = FALSE))
CHECK (
    (is_deleted = FALSE AND deleted_by IS NULL AND deleted_at IS NULL)
    OR
    (is_deleted = TRUE AND deleted_by IS NOT NULL AND deleted_at IS NOT NULL)
)
CHECK (row_version >= 1)
```

## Tenant-Safe Constraints

- Unique indexes on tenant-scoped business keys must include `tenant_id`.
- Composite foreign keys must include `tenant_id` when the reference stays within
  the same tenant ownership boundary.
- Tenant-owned tables must have an index that starts with `tenant_id`.
- Application queries must be scoped to the authenticated tenant even when RLS is
  enabled.

## Flyway Migration Convention

- Location: `backend/src/main/resources/db/migration/`
- File name: `V{version}__{description}.sql`
- Examples: `V1__create_foundation_schema.sql`,
  `V2__create_tenant_module.sql`, `V7__create_auth_module.sql`,
  `V8__platform_admin_grants.sql`
- Versions are sequential and never edited after being applied.
- Flyway runs automatically at backend startup with `spring.flyway.enabled=true`.
- Hibernate does not create or update the schema; `ddl-auto` is not used.
- There is no Java `DatabaseInitializer` and no manual DDL bootstrap.
- If Flyway reports `Unsupported Database: PostgreSQL 17`, add or update
  `org.flywaydb:flyway-database-postgresql`. Never downgrade PostgreSQL.

## Row-Level Security

Phase 1 has no tenant-owned tables, so no RLS policy is installed yet. Every
tenant-owned table introduced from Phase 2 onward must have:

1. `ENABLE ROW LEVEL SECURITY`.
2. `FORCE ROW LEVEL SECURITY`.
3. A tenant policy based on
   `current_setting('app.tenant_id', true)`.
4. Tenant context set transaction-locally with
   `set_config('app.tenant_id', ?, true)`.
5. An application role with `NOSUPERUSER` and `NOBYPASSRLS`.
6. Cross-tenant isolation tests before the module is considered complete.

## Phase 2: SaaS Multi-Tenant Foundation (Delivered)

Phase 2 delivers the complete multi-tenant foundation via migrations V2–V6.

### Full Table Inventory (Phase 2)

| Schema | Table | Primary Key |
|--------|-------|-------------|
| `vrmhr_tenant` | `tenant_tenants` | `tenant_id` |
| `vrmhr_tenant` | `tenant_users` | `tenant_user_id` |
| `vrmhr_tenant` | `tenant_status_history` | `status_change_id` |
| `vrmhr_iam` | `iam_roles` | `role_id` |
| `vrmhr_iam` | `iam_permissions` | `permission_id` |
| `vrmhr_iam` | `iam_role_permissions` | `role_permission_id` |
| `vrmhr_iam` | `iam_user_role_assignments` | `user_role_assignment_id` |
| `vrmhr_sys` | `sys_platform_users` | `platform_user_id` |
| `vrmhr_sys` | `sys_app_settings` | `setting_id` |

All tenant-owned tables include the mandatory common columns (see **Mandatory Common Columns** above). Global and platform tables omit `tenant_id`.

### RLS Classification

| Table | Classification | RLS | Notes |
|-------|----------------|-----|-------|
| `tenant_tenants` | registry | no | Platform-service-scoped; accessed only by platform services |
| `tenant_users` | tenant-owned | ENABLE + FORCE | Policy: `tenant_id = current_setting('app.tenant_id', true)::uuid` |
| `tenant_status_history` | tenant-owned | ENABLE + FORCE | Append-only; trigger prevents UPDATE/DELETE |
| `iam_user_role_assignments` | tenant-owned | ENABLE + FORCE | Policy: `tenant_id = current_setting('app.tenant_id', true)::uuid` |
| `iam_roles` | global | no | Seeded reference data, `tenant_id` is NULL |
| `iam_permissions` | global | no | Seeded reference data, `tenant_id` is NULL |
| `iam_role_permissions` | global | no | Seeded reference data, `tenant_id` is NULL |
| `sys_platform_users` | platform | no | Platform admin accounts only |
| `sys_app_settings` | platform | no | Global application settings |

### Append-Only Trigger on `tenant_status_history`

```sql
CREATE OR REPLACE FUNCTION vrmhr_tenant.prevent_status_history_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    RAISE EXCEPTION 'tenant_status_history is append-only; % not allowed', TG_OP;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_tenant_status_history_append_only
BEFORE UPDATE OR DELETE ON vrmhr_tenant.tenant_status_history
FOR EACH ROW EXECUTE FUNCTION vrmhr_tenant.prevent_status_history_mutation();
```

**Rationale:** Tenant status changes are an immutable audit trail. Once recorded, a status change must never be modified or deleted, ensuring a complete history for compliance and debugging.

### Seeded Data (Migration V3 + V4)

**Global roles** (`iam_roles`, `tenant_id` = NULL):
1. `PLATFORM_ADMIN` — platform administration
2. `TENANT_ADMIN` — tenant administration
3. `HR_ADMIN` — HR module administration
4. `MANAGER` — team management
5. `EMPLOYEE` — self-service access

**Permission catalog** (`iam_permissions`) covers the four tenant roles (TENANT_ADMIN, HR_ADMIN, MANAGER, EMPLOYEE) with granular permissions per module. `iam_role_permissions` links each role to its permissions.

**Platform admin** (`sys_platform_users`):
- One placeholder record: `email='platform-admin@vrevium.local'`, `password_hash='CHANGE_ME_AT_RUNTIME'`
- `PlatformAdminSeedGuard` (see ARCHITECTURE.md Decision 13) refuses to start on `prod` profile if this hash is unchanged.

### Runtime Role: `vrevium_runtime`

Created by migration V6 (`create_runtime_role.sql`):

```sql
CREATE ROLE vrevium_runtime WITH
  NOSUPERUSER
  NOBYPASSRLS
  NOCREATEDB
  NOCREATEROLE
  LOGIN;

GRANT USAGE ON SCHEMA vrmhr_tenant, vrmhr_iam, vrmhr_sys TO vrevium_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA vrmhr_tenant, vrmhr_iam, vrmhr_sys TO vrevium_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_tenant, vrmhr_iam, vrmhr_sys
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vrevium_runtime;
```

The role cannot bypass RLS, create databases, create roles, or become superuser. All application runtime queries execute as this role.

## Phase 3: Authentication and Authorization (Delivered)

Phase 3 delivers the authentication schema via migrations V7–V8.

### Auth Table Inventory (Phase 3)

| Schema | Table | Primary Key | RLS |
|--------|-------|-------------|-----|
| `vrmhr_auth` | `auth_refresh_tokens` | `refresh_token_id` | ENABLE + FORCE |
| `vrmhr_auth` | `auth_email_verifications` | `verification_id` | ENABLE + FORCE |
| `vrmhr_auth` | `auth_password_resets` | `password_reset_id` | ENABLE + FORCE |
| `vrmhr_auth` | `auth_login_attempts` | `login_attempt_id` | none (pre-auth) |

The three tenant-owned auth tables include the mandatory common columns and a
composite foreign key `(tenant_id, tenant_user_id)` to
`vrmhr_tenant.tenant_users`. Their token hashes are globally unique because
lookups happen before tenant context exists.

### Token Storage

- **Refresh tokens** (`auth_refresh_tokens`): `token_hash` (SHA-256 hex),
  `issued_at`, `expires_at`, `revoked_at`, `replaced_by` (self-referencing FK),
  `user_agent`, and `ip_address`. Rotation writes a new row and sets
  `replaced_by` on the old row. Reuse of a revoked/rotated token revokes the
  whole family.
- **Email verifications** (`auth_email_verifications`): `token_hash`,
  `expires_at`, `verified_at`. Single-use, 24-hour TTL.
- **Password resets** (`auth_password_resets`): `token_hash`, `expires_at`,
  `used_at`. Single-use, 60-minute TTL; a successful reset also revokes all
  refresh tokens for the user.
- Raw tokens are never stored. Only deterministic SHA-256 hex hashes are
  persisted. The tokens are high-entropy `SecureRandom` values, so a fast hash
  is appropriate and allows direct indexed lookup.

### Pre-Authentication Lookup Functions

Migration V7 creates four `SECURITY DEFINER` functions in `vrmhr_auth`:

- `fn_lookup_login_user(email)`
- `fn_lookup_refresh_token(token_hash)`
- `fn_lookup_email_verification(token_hash)`
- `fn_lookup_password_reset(token_hash)`

They are owned by `vrevium_auth_lookup` (`NOLOGIN`, `NOSUPERUSER`,
`NOCREATEDB`, `NOCREATEROLE`, `BYPASSRLS`) and use a fixed
`search_path = pg_catalog, ...`. `vrevium_runtime` receives only `EXECUTE`;
`PUBLIC` privileges are revoked in V8. This is the only path that reads
tenant-owned auth rows without `app.tenant_id`, and it exposes only the
columns required by the pre-authentication flow.

### RLS Classification (Phase 3)

| Table | Classification | RLS | Notes |
|-------|----------------|-----|-------|
| `auth_refresh_tokens` | tenant-owned | ENABLE + FORCE | Policy: `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid` |
| `auth_email_verifications` | tenant-owned | ENABLE + FORCE | Same tenant policy |
| `auth_password_resets` | tenant-owned | ENABLE + FORCE | Same tenant policy |
| `auth_login_attempts` | pre-auth audit | no | No `tenant_id`; written/read only by `AuthLoginAttemptService`; contains no passwords or tokens |

`auth_login_attempts` is intentionally outside RLS because login is
pre-authentication and rate limiting is keyed by normalized email. IP addresses
are recorded for audit but do not affect the lock. The table carries no
credentials.

### Runtime Grants (V8)

V8 grants `vrevium_runtime`:

- `USAGE` on schema `vrmhr_auth`.
- `SELECT, INSERT, UPDATE, DELETE` on all tables in `vrmhr_auth`.
- `USAGE` on all sequences in `vrmhr_auth`.
- `EXECUTE` on the four pre-authentication lookup functions.
- Default privileges for future `vrmhr_auth` tables, sequences, and functions.

The runtime role remains `NOBYPASSRLS`. The lookup functions remain the only
RLS-bypassing path.

### Auth Permission Seeds

V7 seeds five permissions: `AUTH_LOGIN`, `AUTH_LOGOUT`, `AUTH_REFRESH`,
`AUTH_VERIFY_EMAIL`, and `AUTH_RESET_PASSWORD`. They are assigned to the
global `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`, and `EMPLOYEE` roles.
`PLATFORM_ADMIN` deliberately receives none of them because platform
administrators do not use the tenant login flow.

## Phase 4: Organization and Core HR (Delivered)

Phase 4 delivers the organization and core-HR schema via migrations V9–V12.
All ten new tables are tenant-owned and receive the same RLS treatment as the
Phase 2 and Phase 3 tenant tables.

### Organization and Employee Table Inventory (Phase 4)

| Schema | Table | Primary Key | RLS |
|--------|-------|-------------|-----|
| `vrmhr_org` | `org_organization_profiles` | `organization_profile_id` | ENABLE + FORCE |
| `vrmhr_org` | `org_departments` | `department_id` | ENABLE + FORCE |
| `vrmhr_org` | `org_designations` | `designation_id` | ENABLE + FORCE |
| `vrmhr_org` | `org_branches` | `branch_id` | ENABLE + FORCE |
| `vrmhr_org` | `org_work_locations` | `work_location_id` | ENABLE + FORCE |
| `vrmhr_org` | `org_employment_types` | `employment_type_id` | ENABLE + FORCE |
| `vrmhr_emp` | `emp_employees` | `employee_id` | ENABLE + FORCE |
| `vrmhr_emp` | `emp_employee_addresses` | `employee_address_id` | ENABLE + FORCE |
| `vrmhr_emp` | `emp_employee_contacts` | `employee_contact_id` | ENABLE + FORCE |
| `vrmhr_emp` | `emp_employee_documents` | `employee_document_id` | ENABLE + FORCE |

Every table carries the mandatory common columns: surrogate UUID primary key,
`tenant_id`, `status`, `is_active`, `is_deleted`, `created_by`, `created_at`,
`updated_by`, `updated_at`, `deleted_by`, `deleted_at`, `row_version`, and
`remarks`. The active/deleted consistency checks are the same as Phase 2.

### Tenant-Safe Constraints (Phase 4)

- **Composite tenant foreign keys:** child tables reference parents through
  `(tenant_id, <parent_id>)`. Parents expose the required unique key, for
  example `UNIQUE (tenant_id, department_id)`. Cross-tenant references are
  rejected by the database.
- **Organization profile:** one row per tenant via `UNIQUE (tenant_id)`. The
  row also holds `employee_code_prefix` and `employee_code_next_number` for
  generated employee codes.
- **Department hierarchy:** `parent_department_id` is a composite self-FK;
  `CHECK (parent_department_id <> department_id)` blocks direct self-parenting
  and the service validates deeper cycles.
- **Employee references:** `department_id`, `designation_id`,
  `employment_type_id`, `work_location_id`, and `reporting_manager_id` are all
  composite tenant FKs. `CHECK (reporting_manager_id <> employee_id)` blocks
  direct self-management; the service rejects manager cycles.
- **Employment status:** `CHECK` restricts `employment_status` to `ACTIVE`,
  `INACTIVE`, `ON_NOTICE`, and `TERMINATED`. Gender is `MALE`, `FEMALE`,
  `OTHER`, or null. Work experience must be non-negative.
- **Address types:** `CURRENT` or `PERMANENT`; a partial unique index on
  `(tenant_id, employee_id, address_type) WHERE is_deleted = FALSE` allows at
  most one live address per type per employee.
- **Contact types:** `PERSONAL_EMAIL`, `PERSONAL_PHONE`, or `EMERGENCY`.
- **Documents:** `expiry_date >= issued_date` when both are present.
- **PIN codes:** Indian six-digit format `^[1-9][0-9]{5}$` when present;
  countries are two characters.
- **Tenant-scoped business keys:** partial unique indexes on non-deleted rows
  enforce `(tenant_id, department_code)`, `(tenant_id, designation_code)`,
  `(tenant_id, branch_code)`, `(tenant_id, work_location_code)`,
  `(tenant_id, employment_type_code)`, `(tenant_id, employee_code)`, and
  `(tenant_id, lower(official_email))`.
- **Tenant-leading indexes:** every table has a `tenant_id`-leading index, and
  relationship columns have composite indexes such as
  `(tenant_id, reporting_manager_id)`, `(tenant_id, department_id)`,
  `(tenant_id, designation_id)`, `(tenant_id, branch_id)`, and
  `(tenant_id, employee_id)`.

### RLS Classification (Phase 4)

| Table | Classification | RLS | Notes |
|-------|----------------|-----|-------|
| `org_organization_profiles` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `org_departments` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `org_designations` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `org_branches` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `org_work_locations` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `org_employment_types` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `emp_employees` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `emp_employee_addresses` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `emp_employee_contacts` | tenant-owned | ENABLE + FORCE | Standard tenant policy |
| `emp_employee_documents` | tenant-owned | ENABLE + FORCE | Standard tenant policy |

All policies use:

```sql
tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
```

For `ALL` commands with the same `USING` and `WITH CHECK` expression. With no
tenant setting, the right-hand side is `NULL` and no rows are visible. FORCE
applies the policy to the table owner as well.

### Runtime Grants (V12)

V12 grants `vrevium_runtime`:

- `USAGE` on schemas `vrmhr_org` and `vrmhr_emp`.
- `SELECT, INSERT, UPDATE, DELETE` on all tables in both schemas.
- `USAGE` on all sequences in both schemas.
- Default privileges for future tables and sequences in both schemas.

The runtime role remains `NOBYPASSRLS`; the grants never bypass V11 policies.

### Organization Profile Backfill (V12)

V12 loops over non-deleted tenants and inserts a profile with the tenant's
legal name when one does not already exist
(`ON CONFLICT (tenant_id) DO NOTHING`). Because FORCE RLS also applies to the
migration owner, the loop sets `app.tenant_id` per tenant and clears it after
the loop. New tenants receive a profile during registration instead.

### Phase 4 Permission Seeds (V12)

V12 seeds 17 permissions (`...000223`–`...000239`):

| Code | Purpose |
|------|---------|
| `ORG_DEPARTMENT_READ` / `_WRITE` | Department master data |
| `ORG_DESIGNATION_READ` / `_WRITE` | Designation master data |
| `ORG_BRANCH_READ` / `_WRITE` | Branch master data |
| `ORG_WORK_LOCATION_READ` / `_WRITE` | Work-location master data |
| `ORG_EMPLOYMENT_TYPE_READ` / `_WRITE` | Employment-type master data |
| `ORG_PROFILE_READ` / `_WRITE` | Organization profile |
| `EMPLOYEE_READ` / `EMPLOYEE_WRITE` | Full employee directory and administration |
| `EMPLOYEE_READ_SELF` | Own employee record |
| `EMPLOYEE_READ_TEAM` | Direct and indirect reports |
| `EMPLOYEE_STATUS_WRITE` | Employment-status transitions |

Role mapping: `TENANT_ADMIN` and `HR_ADMIN` receive every `ORG_*` and
`EMPLOYEE_*` permission; `MANAGER` receives every `ORG_*_READ` plus
`EMPLOYEE_READ_TEAM` and `EMPLOYEE_READ_SELF`; `EMPLOYEE` receives only
`EMPLOYEE_READ_SELF`. `PLATFORM_ADMIN` receives none because it has no tenant
context.

## Phase 4.5: Core HR Hardening (Delivered)

Phase 4.5 closes the Phase 4 employee-history retention gap with migration
V13. It adds one append-only tenant-owned table and tightens employee contact
validation. V1–V12 are unchanged.

### Employee History Table (V13)

| Schema | Table | Primary Key | RLS |
|--------|-------|-------------|-----|
| `vrmhr_emp` | `emp_employee_history` | `employee_history_id` | ENABLE + FORCE |

`emp_employee_history` stores `tenant_id`, `employee_id`, `change_type`,
`old_value` (JSONB), `new_value` (JSONB), `effective_from`, `changed_by`, and
`change_reason`. It also carries `created_by`, `created_at`, `row_version`, and
`remarks`.

Append-only exception: the table intentionally has no `updated_by`,
`updated_at`, `deleted_by`, `deleted_at`, `is_deleted`, or `is_active` columns,
matching `tenant_status_history`. A `BEFORE UPDATE OR DELETE` trigger
(`trg_emp_employee_history_append_only`) raises unconditionally, so history
rows cannot be rewritten even by the table owner.

`change_type` is restricted to `EMPLOYMENT_STATUS`, `DEPARTMENT`,
`DESIGNATION`, `REPORTING_MANAGER`, `WORK_LOCATION`, and `EMPLOYMENT_TYPE`.
One row is inserted per changed field. `old_value` and `new_value` are JSONB
snapshots that include the display name at the time of the change. The
`(tenant_id, employee_id)` foreign key is composite, so history cannot point at
another tenant's employee.

### History Indexes and RLS (V13)

- `ix_emp_employee_history_tenant_employee_effective` on
  `(tenant_id, employee_id, effective_from DESC, employee_history_id)`.
- `ix_emp_employee_history_tenant_change_type` on
  `(tenant_id, change_type, effective_from DESC)`.
- `ENABLE` + `FORCE ROW LEVEL SECURITY` with the standard policy:
  `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid`,
  using the same `WITH CHECK` for `ALL` commands.

### Employee Contact Check (V13)

`ck_emp_employees_contact_number` requires `contact_number` to be `NULL` or an
Indian mobile number: optional `+91`, `0091`, or `0` prefix, then ten digits
starting with 6-9, with at most one space or hyphen after the prefix and between
the five-digit groups. Existing employee rows must satisfy the constraint when
the migration runs.

## Phase 5: Shift Management (Delivered)

Phase 5 adds shift master data and effective-dated employee assignments in
`vrmhr_shift`. Migration V14 creates the tables, constraints, indexes, and the
`btree_gist` extension; V15 adds runtime grants, forced RLS, and the shift
permission seeds; V16 adds the nullable applicable work location and its
partial index. V1-V13 are unchanged; V14-V16 are the Phase 5 migrations.

### Shift Table Inventory (Phase 5)

| Table | Purpose | Key columns |
|-------|---------|-------------|
| `shift_shifts` | Tenant shift definitions | `shift_id`, `tenant_id`, `shift_code`, `shift_name`, `start_time`, `end_time`, `break_duration_minutes`, `grace_period_minutes`, `applicable_work_location_id`, generated `is_overnight`, `description`, common columns |
| `shift_working_days` | Weekly working-day pattern | `shift_working_day_id`, `tenant_id`, `shift_id`, `day_of_week` (1 Monday - 7 Sunday), common columns |
| `shift_assignments` | Effective-dated employee assignments | `shift_assignment_id`, `tenant_id`, `employee_id`, `shift_id`, `effective_from`, `effective_to`, `assigned_by`, `change_reason`, common columns |

All three tables use UUID primary keys, the mandatory common columns, and
tenant-leading indexes.

### Shift Constraints (V14)

- `shift_shifts.shift_code` is normalized to uppercase and constrained to
  `^[A-Z0-9-]{2,40}$`. A partial unique index
  `uq_shift_shifts_tenant_code` enforces uniqueness per tenant among
  non-deleted rows.
- `start_time <> end_time`. Times are `TIME` wall-clock values with no timezone
  column; the organization profile supplies the tenant timezone (D-29).
- `is_overnight` is `GENERATED ALWAYS AS (end_time <= start_time) STORED`.
  Overnight shifts keep their entered values (for example `22:00`-`06:00`) and
  are never normalized to `22:00`-`30:00`.
- `break_duration_minutes` is 0-240; `grace_period_minutes` is 0-120.
- `day_of_week` is 1-7 and unique per `(tenant_id, shift_id)`.
- `effective_to` is null or `>= effective_from`.
- `shift_shifts.applicable_work_location_id` is nullable. `NULL` means the
  shift applies to every work location in the tenant (D-30).
- Composite tenant foreign keys:
  - `shift_working_days (tenant_id, shift_id)` ->
    `shift_shifts (tenant_id, shift_id)`;
  - `shift_shifts (tenant_id, applicable_work_location_id)` ->
    `vrmhr_org.org_work_locations (tenant_id, work_location_id)`;
  - `shift_assignments (tenant_id, employee_id)` ->
    `vrmhr_emp.emp_employees (tenant_id, employee_id)`;
  - `shift_assignments (tenant_id, shift_id)` ->
    `shift_shifts (tenant_id, shift_id)`;
  - `shift_assignments (tenant_id, assigned_by)` ->
    `vrmhr_tenant.tenant_users (tenant_id, tenant_user_id)`.
- `ex_shift_assignments_no_overlap` is a GiST exclusion constraint over
  `(tenant_id WITH =, employee_id WITH =, daterange(effective_from,
  effective_to, '[]') WITH &&) WHERE is_deleted = FALSE`. `btree_gist`
  supplies the equality operator classes for the UUID columns. The database
  constraint is the authoritative overlap guard; services map SQLState `23P01`
  to `SHIFT_ASSIGNMENT_OVERLAP`.

### Shift Indexes (V14)

- `uq_shift_shifts_tenant_code` - partial unique `(tenant_id, shift_code)
  WHERE is_deleted = FALSE`.
- `ix_shift_shifts_tenant_active` - `(tenant_id, is_active, is_deleted)`.
- `ix_shift_shifts_tenant_applicable_location` (V16) - partial
  `(tenant_id, applicable_work_location_id) WHERE
  applicable_work_location_id IS NOT NULL AND is_deleted = FALSE`.
- `ix_shift_working_days_tenant_shift` - `(tenant_id, shift_id)`.
- `ix_shift_assignments_tenant_employee_from` -
  `(tenant_id, employee_id, effective_from DESC)`.
- `ix_shift_assignments_tenant_shift_from` -
  `(tenant_id, shift_id, effective_from DESC)`.

### RLS Classification (Phase 5)

`shift_shifts`, `shift_working_days`, and `shift_assignments` use `ENABLE` +
`FORCE ROW LEVEL SECURITY` with the standard policy:

```sql
tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
```

The same expression is used for `WITH CHECK`, so cross-tenant inserts and
updates fail even when the runtime role holds table DML grants.

### Runtime Grants (V15)

`vrevium_runtime` receives `USAGE` on `vrmhr_shift`, `SELECT`, `INSERT`,
`UPDATE`, `DELETE` on all tables in the schema, and `USAGE` on sequences.
Default privileges repeat those grants for future tables and sequences.
`vrevium_runtime` remains `NOBYPASSRLS`; the grants do not weaken RLS.

### Phase 5 Permission Seeds (V15)

| Permission ID | Code | Assigned to |
|---------------|------|-------------|
| `...240` | `SHIFT_READ` | `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER` |
| `...241` | `SHIFT_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` |
| `...242` | `SHIFT_ASSIGNMENT_READ` | `TENANT_ADMIN`, `HR_ADMIN` |
| `...243` | `SHIFT_ASSIGNMENT_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` |
| `...244` | `SHIFT_SELF_READ` | `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`, `EMPLOYEE` |

The legacy Phase 2 codes `SHIFT_MANAGE` and `OWN_SHIFT_VIEW` remain in the
catalog untouched; Phase 5 authorizes only the five codes above.

### Shift Design Rules (D-27 to D-32)

- **D-27:** every shift requires at least one working day. The API rejects an
  empty list, duplicate days, and days outside 1-7; the service normalizes the
  accepted list to ascending order.
- **D-28:** editing a shift updates only `shift_shifts` and
  `shift_working_days`. Existing `shift_assignments` rows are not rewritten or
  re-dated; the shift's current definition is used when an assignment is read.
  A shift with any assignment history cannot be deleted; it is deactivated
  instead.
- **D-29:** shift times are wall-clock values interpreted in the
  organization-profile timezone only. There is no per-shift timezone column and
  no timezone field in the API.
- **D-30:** a shift stores one optional applicable work location; `NULL` means
  all locations. The tenant-leading composite FK keeps the referenced location
  inside the tenant. `branch_id` is not used as a shift scope.
- **D-31:** the service rejects assigning a location-scoped shift to an
  employee whose `work_location_id` is null or different with `400
  WORK_LOCATION_MISMATCH`; the GiST constraint remains the overlap authority.
- **D-32:** reassignment with a later `effective_from` closes the previous open
  range on `new.effective_from - 1 day` in the same transaction. The GiST
  exclusion constraint is re-checked before commit and is never disabled or
  weakened.
