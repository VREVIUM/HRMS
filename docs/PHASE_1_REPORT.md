# Phase 1 Report: Corrected Foundation

## Status

Phase 1 is complete on branch `feat/phase-1-foundation`. The database stack has
been corrected to PostgreSQL 17 with Flyway enabled, the manual initializer has
been removed, and the README is restored to the full product requirements
document (1,252 lines).

## Delivered

### Database

- Docker Compose service `postgres` using `postgres:17`.
- Container `vrevium-hris-postgres`, database `vrevium_hris`, user
  `vrevium_app`.
- Port bound to `127.0.0.1:5432:5432`.
- Named volume `vrevium_postgres_data`, `pg_isready` healthcheck, and
  `restart: unless-stopped`.
- Local password supplied through `database/.env` (ignored by Git); template at
  `database/.env.example`.
- Flyway owns the schema. `flyway-core` and
  `flyway-database-postgresql` resolve at version 10.20.1.

### Backend

- Java 21, Spring Boot 3.4.2, Maven.
- Package root `com.vrevium.hris` with `config/`, `common/`, `exception/`,
  `security/`, and `platform/`.
- Flyway enabled; no `ddl-auto`; no `DatabaseInitializer`; no manual DDL.
- `V1__create_foundation_schema.sql` creates the eleven `vrmhr_*` module schemas
  and no business tables.
- `GET /api/v1/health` returns `{"status":"UP","service":"vrevium-hris"}`.
- `GET /actuator/health` returns `{"status":"UP"}`.
- OpenAPI at `/v3/api-docs`; Swagger UI at `/swagger-ui/index.html`.
- `GlobalExceptionHandler` returns `code`, `message`, and `correlationId` without
  a stack trace.
- CORS restricted to `http://localhost:5173` by default; configurable through
  `CORS_ALLOWED_ORIGINS`.
- Application default timezone set to `Asia/Kolkata`, matching the product
  requirements and avoiding the legacy `Asia/Calcutta` alias rejected by
  PostgreSQL 17.
- Maven build produces an executable Spring Boot jar.

### Frontend

- Vite + React + TypeScript strict + Tailwind CSS.
- Axios client at `src/services/api.ts` reading `VITE_API_BASE_URL`.
- `AuthLayout` and `DashboardLayout`.
- System Health screen with loading, error, and success states.
- React Router with health route and 404 route.
- TanStack Query provider.
- No business screens.

### Documentation

- `README.md` restored to the full original PRD; it was not shortened.
- `docs/ARCHITECTURE.md` documents the modular monolith, package layout, tenant
  strategy, schema-per-module approach, RLS approach, PostgreSQL 17 + Flyway
  decision, and implementation decisions.
- `docs/DATABASE_DESIGN.md` documents schema/table/primary-key naming, mandatory
  common columns, constraints, Flyway conventions, and Phase 2 tables.
- `docs/API_DESIGN.md` documents only the Phase 1 health, Actuator, and OpenAPI
  endpoints.
- `docs/SECURITY.md` documents password hashing, planned JWT, tenant identity,
  RLS, secrets handling, HTTPS, and CORS restrictions.
- `database/README.md` reflects PostgreSQL 17 and Flyway.

## Corrections Applied

| Previous state | Corrected state |
| --- | --- |
| `postgres:14` | `postgres:17` (locked; no downgrade) |
| Flyway auto-configuration excluded | Flyway enabled and applying migrations |
| Manual `DatabaseInitializer` | Deleted; Flyway-only schema management |
| `V1__init_foundation.sql` with custom `schema_meta` | `V1__create_foundation_schema.sql` with module schemas only |
| Missing PostgreSQL 17 Flyway module | `flyway-database-postgresql` runtime dependency |
| `ddl-auto: validate` | No `ddl-auto` configuration |
| Servlet context path `/api/v1` | Controller maps `/api/v1`; Actuator and OpenAPI stay at root |
| Shortened README | Full 1,252-line PRD restored |
| Docs describing PostgreSQL 14 workaround | Docs describing PostgreSQL 17 + Flyway requirement |

## Verification

| Check | Result |
| --- | --- |
| `docker compose up -d` starts `postgres:17`; container healthy | Pass |
| PostgreSQL reports version 17.12 | Pass |
| Backend boots with Flyway enabled | Pass |
| V1 migration applies exactly once | Pass |
| Flyway does not report "Unsupported Database: PostgreSQL 17" | Pass |
| No `DatabaseInitializer` or manual DDL bootstrap | Pass |
| `GET /api/v1/health` returns 200 with required JSON | Pass |
| `GET /actuator/health` returns UP | Pass |
| `GET /v3/api-docs` returns OpenAPI JSON | Pass |
| Swagger UI is reachable | Pass |
| Frontend health page shows loading, then success | Pass |
| Stopping backend produces error state, not a white screen | Pass |
| `npm run build` succeeds with zero TypeScript errors | Pass |
| `mvn -q -DskipTests package` succeeds | Pass |
| README is the full original PRD | Pass (1,252 lines) |
| No employee/attendance/leave/shift business tables | Pass (0 module tables) |
| No forbidden library in `package.json` or `pom.xml` | Pass |
| Architecture documents PostgreSQL 17 + Flyway decision and no downgrade | Pass |
| Database design documents schema/table/PK naming and common columns | Pass |

## Verification Output

### Database

```text
$ docker inspect --format '{{.State.Health.Status}}' vrevium-hris-postgres
healthy

$ docker exec vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris -tAc "select version();"
PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1) on x86_64-pc-linux-gnu, ...
```

### Flyway

```text
INFO org.flywaydb.core.FlywayExecutor - Database: jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified (PostgreSQL 17.12)
INFO o.f.core.internal.command.DbMigrate - Migrating schema "public" to version "1 - create foundation schema"
INFO o.f.core.internal.command.DbMigrate - Successfully applied 1 migration to schema "public", now at version v1
```

After a backend restart:

```text
INFO o.f.core.internal.command.DbMigrate - Current version of schema "public": 1
INFO o.f.core.internal.command.DbMigrate - Schema "public" is up to date. No migration necessary.
```

```text
 installed_rank | version |       description        | success
----------------+---------+--------------------------+---------
              1 | 1       | create foundation schema | t
```

### Schemas and Tables

```text
vrmhr_att
vrmhr_audit
vrmhr_auth
vrmhr_emp
vrmhr_iam
vrmhr_lev
vrmhr_notif
vrmhr_org
vrmhr_shift
vrmhr_sys
vrmhr_tenant
(11 rows)

table_schema | table_name
-------------+------------
(0 rows)
```

### HTTP Endpoints

```text
GET /api/v1/health      -> 200 {"status":"UP","service":"vrevium-hris"}
GET /actuator/health    -> 200 {"status":"UP"}
GET /v3/api-docs        -> 200 OpenAPI JSON, title "Vrevium HRIS API"
GET /swagger-ui/index.html -> 200
OPTIONS /api/v1/health (Origin: http://localhost:5173) -> 200
```

### Frontend

```text
> frontend@0.0.0 build
> tsc -b && vite build
...
✓ 132 modules transformed.
✓ built in 2.14s
```

Headless browser checks:

```text
/dashboard/health with backend running:
System is healthy
Status: up
Service: vrevium-hris

/dashboard/health with backend stopped:
Failed to connect to backend
Network Error
Retry

/does-not-exist:
404
Page not found
```

### Maven

```text
$ mvn -q -DskipTests package
(no errors)

$ mvn dependency:tree -Dincludes=org.flywaydb:flyway-core,org.flywaydb:flyway-database-postgresql
+- org.flywaydb:flyway-core:jar:10.20.1:compile
\- org.flywaydb:flyway-database-postgresql:jar:10.20.1:runtime
```

## Commands to Reproduce

Windows PowerShell:

```powershell
# 1. Database (PostgreSQL 17)
cd database
Copy-Item .env.example .env
# Edit .env and set DB_PASSWORD
docker compose up -d
docker compose ps

# 2. Backend (Flyway runs automatically)
cd ..\backend
$env:DB_PASSWORD = "the-password-from-database/.env"
$env:DB_USERNAME = "vrevium_app"
$env:DB_URL = "jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified"
mvn spring-boot:run

# 3. Frontend
cd ..\frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Verify:

```powershell
curl.exe http://localhost:8080/api/v1/health
curl.exe http://localhost:8080/actuator/health
curl.exe http://localhost:8080/v3/api-docs
# Open http://localhost:5173/dashboard/health
```

Reset the local database only when intentionally discarding local data:

```powershell
cd database
docker compose down -v
docker compose up -d
```

## Notes and Deferred Work

- Phase 1 has no tenant-owned tables, so RLS policies, a restricted runtime
  `NOBYPASSRLS` role, and cross-tenant isolation tests are gated to Phase 2,
  when `VRMHR_TENANT.TENANT_USERS` and the first tenant tables are introduced.
- No business modules, Swagger annotations, custom metrics, application
  Dockerfiles, CI pipelines, or deployment configuration were added.
- Local `.env` files are not committed.

## Next Phase

Phase 2: SaaS Multi-Tenant Foundation - tenant registration and provisioning,
`VRMHR_TENANT.TENANT_USERS`, platform tables in `VRMHR_SYS`, transaction-local
tenant context, RLS policies, and cross-tenant isolation tests.
