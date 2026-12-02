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
  `jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified&options=-c%20TimeZone%3DAsia%2FKolkata`
- PostgreSQL 17 rejects the legacy `Asia/Calcutta` alias. The pgjdbc driver
  sends the JVM default timezone as a startup parameter before URL options are
  applied, so a Windows host whose JVM reports `Asia/Calcutta` must start the
  backend with the launch flag `-Duser.timezone=Asia/Kolkata`. This is a host
  launch workaround for the driver, not an application-level default; Linux
  hosts (CI and production) use `UTC` as the JVM default and rely on the URL
  option alone.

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

## Phase 2: SaaS Multi-Tenant Foundation

Phase 2 introduces the tenant and platform tables, including:

- `VRMHR_TENANT.TENANT_USERS` with primary key `TENANT_USER_ID`
- Platform tables in `VRMHR_SYS`, starting with settings such as
  `VRMHR_SYS.SYS_APP_SETTINGS` with primary key `SETTING_ID`
- Tenant records and tenant-scoped roles/permissions

Those tables must follow the naming, common-column, tenant-safe constraint, and
RLS rules above.
