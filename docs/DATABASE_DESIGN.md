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
  `V2__create_tenant_module.sql`, `V3__create_auth_module.sql`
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

### Time Handling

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
