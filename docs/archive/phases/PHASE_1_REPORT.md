# Phase 1 Report: Corrected Foundation

## Status

Phase 1 is complete on branch `feat/phase-1-foundation`. The database stack has
been corrected to PostgreSQL 17 with Flyway enabled, the manual initializer has
been removed, and the README is restored to the full product requirements
document (1,252 lines). A post-review hardening pass closed the six PR #2
findings: profile-scoped Actuator/OpenAPI exposure, fail-fast database
configuration, explicit timezone handling, CSRF and exposure documentation, CI,
and automated backend/frontend tests.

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
- `dev` exposes `/actuator/health`, `/actuator/info`, `/v3/api-docs`, and
  `/swagger-ui`; `prod` exposes only `/actuator/health` and denies the docs
  paths with `401`.
- `GlobalExceptionHandler` returns `code`, `message`, and `correlationId` without
  a stack trace.
- CORS restricted to `http://localhost:5173` by default; configurable through
  `CORS_ALLOWED_ORIGINS`.
- `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` are required. Startup fails with one
  message listing every missing variable; there are no credential fallbacks.
- Timezone handling is explicit per layer: Jackson and Hibernate use
  `Asia/Kolkata`, the JDBC URL sets the PostgreSQL session timezone, and the
  application does not mutate the JVM default timezone.
- Maven build produces an executable Spring Boot jar.

### Frontend

- Vite + React + TypeScript strict + Tailwind CSS.
- Axios client at `src/services/api.ts` reading `VITE_API_BASE_URL`.
- `AuthLayout` and `DashboardLayout`.
- System Health screen with loading, error, and success states.
- React Router with health route and 404 route.
- TanStack Query provider.
- Vitest, jsdom, and Testing Library cover the health success and failure states.
- No business screens.

### CI

- `.github/workflows/ci.yml` runs backend Maven tests on Java 21 with a
  PostgreSQL 17 service and frontend install, test, build, and type-check on
  Node 22.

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
  RLS, CSRF intent, Actuator/OpenAPI exposure, secrets handling, HTTPS, and CORS
  restrictions.
- `docs/DATABASE_DESIGN.md` documents the timezone handling per layer.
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

## Hardening Pass (PR #2 Review)

| Finding | Change |
| --- | --- |
| Actuator and Swagger exposure was not profile-scoped | `dev` enables health, info, and API docs; `prod` exposes only health, and Spring Security denies the docs paths with `401` |
| No environment template and no fail-fast database validation | `backend/.env.example` added; `DatabaseConfig` validates all three database variables before DataSource creation |
| JVM-wide timezone mutation | Removed `TimeZone.setDefault`; Jackson, Hibernate, and the JDBC session are configured explicitly |
| CSRF intent and production exposure were undocumented | CSRF rationale recorded in `SecurityConfig`; exposure policy documented in `SECURITY.md` and `API_DESIGN.md` |
| No CI | `.github/workflows/ci.yml` verifies the backend and frontend |
| No automated tests | Testcontainers `HealthEndpointIT` and Vitest `Health.test.tsx` added |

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
| `dev`: `/actuator/info`, `/v3/api-docs`, `/swagger-ui/index.html` return 200 | Pass |
| `prod`: `/actuator/health` returns 200; info and docs paths return 401 | Pass |
| Missing database variables fail startup with one combined message | Pass |
| `mvn -q -DskipTests=false test` runs the Testcontainers integration test | Pass (2/2) |
| `npm test` runs the frontend health component test | Pass (2/2) |
| `npx tsc --noEmit` reports no type errors | Pass |
| No `TimeZone.setDefault` remains in backend source | Pass |
| Frontend health page shows loading, then success | Pass |
| Stopping backend produces error state, not a white screen | Pass |
| `npm run build` succeeds with zero TypeScript errors | Pass |
| `mvn -q -DskipTests package` succeeds | Pass |
| README is the full original PRD | Pass (1,252 lines) |
| No employee/attendance/leave/shift business tables | Pass (0 module tables) |
| No forbidden library in `package.json` or `pom.xml` | Pass |
| Architecture documents PostgreSQL 17 + Flyway decision and no downgrade | Pass |
| Database design documents schema/table/PK naming and common columns | Pass |
| CI workflow covers backend and frontend verification | Pass (workflow committed; same commands pass locally) |

## Verification Output

### Database

```text
$ docker inspect --format '{{.State.Health.Status}}' vrevium-hris-postgres
healthy

$ docker exec vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris -tAc "select version();"
PostgreSQL 17.12 (Debian 17.12-1.pgdg13+1) on x86_64-pc-linux-gnu, ...
```

### Flyway

Initial apply:

```text
INFO org.flywaydb.core.FlywayExecutor - Database: jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified (PostgreSQL 17.12)
INFO o.f.core.internal.command.DbMigrate - Migrating schema "public" to version "1 - create foundation schema"
INFO o.f.core.internal.command.DbMigrate - Successfully applied 1 migration to schema "public", now at version v1
```

Current startup with the session timezone option in the JDBC URL:

```text
INFO org.flywaydb.core.FlywayExecutor - Database: jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified&options=-c%20TimeZone%3DAsia%2FKolkata (PostgreSQL 17.12)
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

`dev` profile:

```text
GET /api/v1/health      -> 200 {"status":"UP","service":"vrevium-hris"}
GET /actuator/health    -> 200 {"status":"UP"}
GET /actuator/info      -> 200
GET /v3/api-docs        -> 200 OpenAPI JSON, title "Vrevium HRIS API"
GET /swagger-ui/index.html -> 200
OPTIONS /api/v1/health (Origin: http://localhost:5173) -> 200
```

`prod` profile:

```text
GET /api/v1/health      -> 200
GET /actuator/health    -> 200 {"status":"UP"}
GET /actuator/info      -> 401
GET /v3/api-docs        -> 401
GET /swagger-ui/index.html -> 401
```

### Fail-Fast Database Configuration

```text
# No database variables set
java.lang.IllegalStateException: Missing required database environment variables:
DB_URL, DB_USERNAME, DB_PASSWORD. Copy backend/.env.example to backend/.env or
export the variables before starting the backend.

# Only DB_URL missing
java.lang.IllegalStateException: Missing required database environment variables:
DB_URL. Copy backend/.env.example to backend/.env or export the variables before
starting the backend.
```

### Timezone

```text
JVM_TZ=Asia/Kolkata
SESSION_TZ=Asia/Kolkata
```

The JDBC URL sets the PostgreSQL session timezone. A source scan finds no
`TimeZone`, `setDefault`, or `LocalDateTime` usage under `backend/src`.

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

### Automated Tests

```text
$ cd backend
$ mvn -q -DskipTests=false test
Test set: com.vrevium.hris.platform.HealthEndpointIT
Tests run: 2, Failures: 0, Errors: 0, Skipped: 0

$ cd ..\frontend
$ npm test
Test Files  1 passed (1)
Tests       2 passed (2)

$ npx tsc --noEmit
(no output)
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
$env:DB_URL = "jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified&options=-c%20TimeZone%3DAsia%2FKolkata"
# On Windows hosts whose JVM reports the legacy Asia/Calcutta alias, pgjdbc
# sends it before URL options apply. Start the JVM with the explicit zone:
mvn spring-boot:run "-Dspring-boot.run.jvmArguments=-Duser.timezone=Asia/Kolkata"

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

Run the automated tests:

```powershell
cd backend
mvn -q -DskipTests=false test

cd ..\frontend
npm test
npm run build
npx tsc --noEmit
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
  Dockerfiles, or deployment configuration were added. CI only tests and builds;
  it does not deploy.
- On Windows hosts whose JVM reports the legacy `Asia/Calcutta` alias, pgjdbc
  sends it as a startup parameter before URL options apply, and PostgreSQL 17
  rejects it. Start the backend with `-Duser.timezone=Asia/Kolkata`; the
  application itself never changes the JVM default.
- Local `.env` files are not committed.

## Next Phase

Phase 2: SaaS Multi-Tenant Foundation - tenant registration and provisioning,
`VRMHR_TENANT.TENANT_USERS`, platform tables in `VRMHR_SYS`, transaction-local
tenant context, RLS policies, and cross-tenant isolation tests.
