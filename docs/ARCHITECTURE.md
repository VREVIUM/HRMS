# Architecture

## System Shape

Vrevium HRIS is a **Modular Monolith**:

- One Spring Boot backend (Java 21) exposing a versioned REST API.
- One React + TypeScript frontend built with Vite.
- One PostgreSQL 17 database running in Docker Compose.
- Backend and frontend run on the host during development.

Business modules will be added inside the single backend deployment. They must not
be split into microservices. Each module owns its controllers, services, repositories,
entities, DTOs, and validation.

## Repository Layout

```text
backend/                 Spring Boot application (Maven)
database/                PostgreSQL 17 Docker Compose configuration
docs/                    Implementation documentation
frontend/                React application (Vite)
```

## Backend Package Layout

Package root: `com.vrevium.hris`

Phase 1 creates only the foundation packages:

```text
com.vrevium.hris
  VreviumHRISApplication.java
  config/       OpenAPI configuration
  common/       Shared code (reserved for cross-module helpers)
  exception/    Global exception handling and error responses
  security/     Spring Security and CORS scaffold
  platform/     Platform-level endpoints (health)
```

Future business modules are not scaffolded in Phase 1 and will be introduced only
when their phase begins: `auth/`, `tenant/`, `organization/`, `corehr/`,
`attendance/`, `leave/`, `shift/`, and `audit/`.

A module will use a consistent internal structure when it is introduced:

```text
module/
  controller/
  service/
  repository/
  entity/
  dto/
  mapper/
  validation/
```

Controllers stay thin; business logic belongs in services; JPA entities are never
returned directly from APIs.

## Frontend Layout

```text
frontend/src/
  hooks/        TanStack Query hooks
  layouts/      AuthLayout and DashboardLayout
  modules/      Feature screens (Phase 1: health only)
  routes/       React Router route definitions
  services/     Axios API client
  types/        Shared TypeScript types
```

Only the System Health screen exists in Phase 1.

## Tenant Strategy

**Shared PostgreSQL database + shared schema + `tenant_id` isolation.**

- A tenant is an independent organization using the same application and database.
- Every tenant-owned business table includes a non-null `tenant_id`.
- `tenant_id` is derived only from authenticated server-side identity. A
  client-supplied tenant identifier is never trusted.
- Every tenant-owned query is scoped to the authenticated tenant.
- Unique business keys are tenant-scoped (`tenant_id` is part of the index).
- Composite foreign keys include `tenant_id` when the reference stays inside the
  same ownership boundary.
- PostgreSQL Row-Level Security (RLS) is applied as defense in depth, in addition
  to application-level filtering.

Phase 1 has no tenant-owned tables, so no tenant context or RLS policies are
active yet. The first tenant tables and the tenant context mechanism arrive in
Phase 2.

## Schema per Module

PostgreSQL schemas organize tables by module inside the shared database. This is
**not** schema-per-tenant isolation; tenants share the same schemas and are
separated by `tenant_id`.

- Logical schema name: `VRMHR_<MODULE>` (stored lowercase by PostgreSQL).
- Table name: `<MODULE>_<ENTITY_PLURAL>`.
- Primary key: `<ENTITY_SINGULAR>_ID`.
- Schema ownership follows the module, not the tenant.

Examples:

| Module | Schema | Table | Primary key |
| --- | --- | --- | --- |
| Platform | `VRMHR_SYS` | `SYS_APP_SETTINGS` | `SETTING_ID` |
| Tenant | `VRMHR_TENANT` | `TENANT_USERS` | `TENANT_USER_ID` |
| Auth | `VRMHR_AUTH` | `AUTH_REFRESH_TOKENS` | `TOKEN_ID` |
| Attendance | `VRMHR_ATT` | `ATT_RECORDS` | `ATTENDANCE_ID` |

See [DATABASE_DESIGN.md](DATABASE_DESIGN.md) for the mandatory common columns and
constraint rules.

## Database Migrations

**PostgreSQL 17 is locked. Flyway is required.**

- Compose runs `postgres:17`; no downgrade to 14, 15, or 16 is allowed.
- Flyway owns every schema change. Migrations live in
  `backend/src/main/resources/db/migration/` and are named
  `V{version}__{description}.sql`.
- PostgreSQL 17 support is provided by the
  `org.flywaydb:flyway-database-postgresql` runtime dependency. If Flyway reports
  an unsupported PostgreSQL 17 database, the dependency is fixed — never the
  database version.
- No `DatabaseInitializer`, manual DDL bootstrap, or ad-hoc schema creation exists.
- Hibernate schema generation is not used (`ddl-auto` is not configured), so the
  database schema comes only from Flyway.
- Phase 1 migration `V1__create_foundation_schema.sql` creates the module schemas
  and no business tables. Flyway's `flyway_schema_history` table is the migration
  record; no custom `schema_meta` table is needed.

## Row-Level Security Approach

Phase 2, when the first tenant-owned tables are introduced:

1. Enable RLS and `FORCE ROW LEVEL SECURITY` on every tenant-owned table.
2. Add a tenant policy using
   `tenant_id = current_setting('app.tenant_id', true)::uuid`.
3. Set the tenant context per transaction with
   `set_config('app.tenant_id', ?, true)` (transaction-local), never a
   session-global `SET`.
4. Connect the application with a role that is `NOSUPERUSER` and `NOBYPASSRLS`.
   The Docker bootstrap user is a local development administrator only; Phase 2
   introduces the restricted runtime role.
5. Add automated tests that prove cross-tenant reads and writes fail for every
   module before that module is considered complete.

## API Conventions

- Base path: `/api/v1`.
- The servlet context path is not changed, so operational endpoints remain at
  `/actuator/health` and documentation at `/v3/api-docs` and `/swagger-ui`.
- Errors use a stable JSON shape: `code`, `message`, `correlationId`.
- JSON over HTTP; HTTPS is required in production.
- India defaults: INR, `Asia/Kolkata`, `DD-MM-YYYY`, Monday week start, English.

## Commands to Reproduce

Local development, from the repository root:

1. Start PostgreSQL 17:

   ```powershell
   cd database
   Copy-Item .env.example .env
   # Set DB_PASSWORD in database/.env
   docker compose up -d
   docker compose ps
   ```

2. Configure the backend from `backend/.env.example`:

   ```text
   DB_URL=jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified&options=-c%20TimeZone%3DAsia%2FKolkata
   DB_USERNAME=vrevium_app
   DB_PASSWORD=change-me
   CORS_ALLOWED_ORIGINS=http://localhost:5173
   SPRING_PROFILES_ACTIVE=dev
   ```

   `DB_PASSWORD` must match the value in `database/.env`. The backend fails
   fast at startup with a message listing any missing `DB_URL`, `DB_USERNAME`,
   or `DB_PASSWORD`; there are no credential fallbacks.

   ```powershell
   cd backend
   # Export the variables above or load backend/.env into the shell
   mvn spring-boot:run
   ```

   Windows note: if the JVM reports the legacy `Asia/Calcutta` alias, the
   PostgreSQL JDBC driver sends it as a startup parameter before the URL
   `options` apply, and PostgreSQL 17 rejects it. In that case start the
   backend with `-Duser.timezone=Asia/Kolkata` (for example
   `mvn spring-boot:run -Dspring-boot.run.jvmArguments="-Duser.timezone=Asia/Kolkata"`).
   The application itself does not mutate the JVM default timezone.

3. Start the frontend:

   ```powershell
   cd frontend
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```

The dev profile is the default when `SPRING_PROFILES_ACTIVE` is unset. Set
`SPRING_PROFILES_ACTIVE=prod` explicitly for production packaging and runs.

## Decisions

1. **PostgreSQL 17 is locked.** The image is `postgres:17`. The previous
   PostgreSQL 14 workaround is removed. Flyway compatibility is handled with
   `flyway-database-postgresql`; a database downgrade is explicitly forbidden.
2. **Flyway is the only migration mechanism.** The manual `DatabaseInitializer`
   was deleted, Flyway auto-configuration is enabled, and `ddl-auto` is not used.
   No manual initializer is allowed.
3. **Schema-per-module, tenant-per-row.** Module schemas provide physical
   organization; tenant isolation remains `tenant_id` based inside the shared
   database.
4. **Shared schema over schema-per-tenant.** This matches the product requirement
   for a shared PostgreSQL database and keeps cross-tenant migrations and
   operations simple.
5. **RLS is mandatory for tenant tables, deferred only because Phase 1 has none.**
   The tenant policy and restricted database role are part of the Phase 2 gate.
6. **No servlet context path.** Mapping the health controller under `/api/v1`
   keeps Actuator and OpenAPI at the root paths required by the specification.
7. **CORS is restricted.** The development origin is `http://localhost:5173`,
   configurable through `CORS_ALLOWED_ORIGINS`; production origins must be
   explicitly configured.
8. **No business modules in Phase 1.** Only the foundation, health endpoint, and
   System Health screen are present.
9. **Application timezone is `Asia/Kolkata`, set per layer.** The JVM default
   timezone is never mutated. Jackson uses `spring.jackson.time-zone`,
   Hibernate uses `hibernate.jdbc.time_zone`, and the JDBC session timezone is
   set with the connection URL option
   `options=-c%20TimeZone%3DAsia%2FKolkata`. This matches the India market
   requirement and avoids the legacy `Asia/Calcutta` alias, which PostgreSQL 17
   rejects. Audit timestamps are `TIMESTAMPTZ`; `LocalDateTime` is not used for
   them.

10. **Windows-only JVM timezone workaround.** Windows JVMs report the legacy
    `Asia/Calcutta` timezone alias, which the PostgreSQL JDBC driver sends as a
    startup parameter before URL options apply, causing PostgreSQL 17 to reject
    the connection. The workaround is `-Duser.timezone=Asia/Kolkata`, provided
    automatically by the `spring-boot-maven-plugin` configuration and the
    `windows-timezone` Maven profile (activated on Windows OS). The pgjdbc URL
    property `TimeZone=Asia/Kolkata` is still set for production correctness.
    Linux hosts (CI, production) use UTC and require no flag.
