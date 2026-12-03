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

Phase 2 introduces the following modules and configuration classes:

```text
com.vrevium.hris
  auth/
    controller/   TenantRegistrationController
    dto/          Registration request/response DTOs
    validation/   Password strength, slug format validators
  tenant/
    entity/       Tenant, TenantUser, TenantStatusHistory
    repository/   Spring Data repositories
    service/      TenantService (registration + provisioning), TenantContext
    context/      TenantContext (thread-local), TenantContextFilter (dev/test header)
    transaction/  TenantAwareTransactionCallback (set_config per transaction)
  iam/
    entity/       Role, Permission, RolePermission, UserRoleAssignment
    repository/   Spring Data repositories
    service/      Role/Permission seeding, assignment logic
  platform/
    service/      PlatformTenantService, PlatformAdminSeedGuard
  config/
    DatabaseConfig                 # DataSource, Flyway, Hibernate config
    DatabaseStartupDiagnostics     # Fail-fast validation of all 5 required env vars
```

Future business modules will be introduced when their phase begins:
`organization/`, `corehr/`, `attendance/`, `leave/`, `shift/`, and `audit/`.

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

**Current state (Phase 2 delivered):**
- **Tenant-owned tables (RLS-protected):** `tenant_tenants`, `tenant_users`,
  `tenant_status_history`, `iam_user_role_assignments`
- **Global tables (no RLS, shared across tenants):** `iam_roles`,
  `iam_permissions`, `iam_role_permissions`
- **Platform-scoped tables (no RLS, platform service only):** `sys_platform_users`,
  `sys_app_settings`

The `tenant_tenants` table is a registry table accessed only by platform services
and is not RLS-protected. All other tenant-scoped tables have RLS ENABLE + FORCE
with policies based on `current_setting('app.tenant_id', true)::uuid`.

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

Phase 2 delivered RLS on all tenant-owned tables:

1. `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on every tenant-owned table.
2. Tenant policy uses `tenant_id = current_setting('app.tenant_id', true)::uuid`.
3. Tenant context set per transaction with `set_config('app.tenant_id', ?, true)` (transaction-local), never a session-global `SET`.
4. Application connects as `vrevium_runtime` role: `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`. The Docker bootstrap user (`vrevium_app`) is a local development administrator only; Phase 2 introduced the restricted runtime role.
5. Automated tests prove cross-tenant reads and writes fail for every module before that module is considered complete.

## Credential Split

Phase 2 introduces a strict credential split between database roles:

- **`vrevium_app`** — Flyway migration owner. Owns schemas, runs all DDL, creates
  roles, grants privileges. Used only for migrations at startup.
- **`vrevium_runtime`** — Application runtime role. `NOSUPERUSER NOBYPASSRLS
  NOCREATEDB NOCREATEROLE`. Used by the Spring Boot application for all
  runtime queries. Cannot bypass RLS.

**Five required environment variables** (validated at startup by
`DatabaseStartupDiagnostics`; fail-fast names every missing one):

| Variable | Role | Purpose |
|----------|------|---------|
| `DB_URL` | both | JDBC connection URL |
| `DB_USERNAME` | `vrevium_app` | Migration/user owner credentials |
| `DB_PASSWORD` | `vrevium_app` | Migration/user owner credentials |
| `APP_DB_RUNTIME_USERNAME` | `vrevium_runtime` | Runtime role username |
| `APP_DB_RUNTIME_PASSWORD` | `vrevium_runtime` | Runtime role password |

The backend fails fast at startup if any of the five variables is missing or
empty; there are no credential fallbacks.

## Tenant Context Propagation

Three components manage tenant context end-to-end:

1. **`TenantContext`** — `InheritableThreadLocal<UUID>` holder for the current
   `tenant_id`. Provides `get()`, `set(UUID)`, `clear()`. Used by services and
   repositories to scope queries programmatically.
2. **`TenantContextFilter`** — `OncePerRequestFilter` that runs early in the
   Spring Security chain. Opens a tenant context from a trusted identity source.
   In `dev`/`test` profiles only, it also accepts the `X-Tenant-ID` header
   (guarded by `app.tenant.test-header.enabled=true`) for manual testing. The
   header is **rejected in `prod`**.
3. **`TenantAwareTransactionCallback`** — Executes a callback inside a
   transaction where `set_config('app.tenant_id', ?, true)` is called with the
   tenant ID from `TenantContext`. This sets the RLS context **transaction-locally**
   (the `true` flag means `is_local = true`), so it never leaks across
   transactions or connections.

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
   DB_URL=jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified&TimeZone=Asia%2FKolkata
   DB_USERNAME=vrevium_app
   DB_PASSWORD=change-me
   APP_DB_RUNTIME_USERNAME=vrevium_runtime
   APP_DB_RUNTIME_PASSWORD=change-me-runtime
   CORS_ALLOWED_ORIGINS=http://localhost:5173
   SPRING_PROFILES_ACTIVE=dev
   ```

   All five variables (`DB_URL`, `DB_USERNAME`, `DB_PASSWORD`,
   `APP_DB_RUNTIME_USERNAME`, `APP_DB_RUNTIME_PASSWORD`) are required.
   `DB_PASSWORD` must match the value in `database/.env`. The backend fails
   fast at startup with a message listing every missing variable; there are no
   credential fallbacks.

   ```powershell
   cd backend
   # Export the variables above or load backend/.env into the shell
   mvn spring-boot:run
   ```

   Windows note: the `windows-timezone` Maven profile (activated automatically
   on Windows) configures `spring-boot-maven-plugin` with
   `-Duser.timezone=Asia/Kolkata`. The pgjdbc URL retains `TimeZone=Asia/Kolkata`
   for production correctness on Linux hosts (CI, prod), which use UTC as the
   JVM default and require no flag.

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
5. **RLS is mandatory for tenant tables.** Delivered in Phase 2: ENABLE + FORCE
   on all tenant-owned tables, `vrevium_runtime` role with NOBYPASSRLS, and
   transaction-local `set_config`.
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
   set with the connection URL option `TimeZone=Asia/Kolkata` (pgjdbc property).
   This matches the India market requirement and avoids the legacy `Asia/Calcutta`
   alias, which PostgreSQL 17 rejects. Audit timestamps are `TIMESTAMPTZ`;
   `LocalDateTime` is not used for them.

10. **Windows-only JVM timezone workaround.** Windows JVMs report the legacy
    `Asia/Calcutta` timezone alias, which the PostgreSQL JDBC driver sends as a
    startup parameter before URL options apply, causing PostgreSQL 17 to reject
    the connection. The workaround is `-Duser.timezone=Asia/Kolkata`, provided
    automatically by the `spring-boot-maven-plugin` configuration and the
    `windows-timezone` Maven profile (activated on Windows OS). The pgjdbc URL
    property `TimeZone=Asia/Kolkata` is still set for production correctness.
    Linux hosts (CI, production) use UTC and require no flag.

11. **Credential split (`vrevium_app` vs `vrevium_runtime`).** `vrevium_app` owns
    migrations and schema objects; `vrevium_runtime` (NOSUPERUSER NOBYPASSRLS
    NOCREATEDB NOCREATEROLE) serves all application queries. Five required env
    vars validated at startup.
12. **Tenant context per transaction via `set_config`.** `TenantAwareTransactionCallback`
    calls `set_config('app.tenant_id', ?, true)` per transaction; context never
    leaks across connections.
13. **PlatformAdminSeedGuard blocks prod with placeholder password.** On `prod`
    profile, startup fails if the seeded platform admin still has
    `password_hash='CHANGE_ME_AT_RUNTIME'`.
14. **Phase 2 auth surface limited to `POST /api/v1/auth/register`.** All other
    `/api/v1/**` paths return 401; login, JWT, refresh tokens, email verification
    are Phase 3.
