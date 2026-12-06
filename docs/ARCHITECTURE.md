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

Current package layout (through Phase 6):

```text
com.vrevium.hris
  VreviumHRISApplication.java
  att/
    controller/   AttendanceController, AttendanceRegularizationController,
                  AttendancePolicyController, AttendanceHolidayController,
                  AttendancePeriodLockController
    dto/          Check-in/out, manual entry, correction, record, summary,
                  regularization, policy, holiday, lock, and history DTOs
    entity/       AttendanceRecord, AttendancePolicy, AttendanceHoliday,
                  AttendanceRegularizationRequest, AttendancePeriodLock,
                  AttendanceHistory
    mapper/       AttendanceMapper
    repository/   Spring Data repositories; the history repository is
                  insert/read only
    service/      AttendanceRecordService, AttendanceRegularizationService,
                  AttendancePolicyService, AttendanceHolidayService,
                  AttendancePeriodLockService, AttendanceCalculationService,
                  AttendanceAccessGuard
    validation/   AttendanceValidation
  auth/
    controller/   TenantRegistrationController, AuthController, DevEmailCaptureController
    dto/          Registration, login, refresh, me, verification, reset DTOs
    entity/       RefreshToken, EmailVerification, PasswordReset, LoginAttempt
    exception/    Auth-specific error codes
    repository/   JPA repositories + AuthLookupRepository (pre-auth functions)
    service/      AuthService, AuthLoginAttemptService, PasswordPolicy,
                  EmailService, LoggingEmailService, SmtpEmailService,
                  EmailCaptureService
  common/
    audit/        AuditActor
    dto/          PageResponse
    persistence/  BaseTenantEntity (mandatory tenant columns)
  config/         JwtProperties, StartupConfigValidator, OpenAPI configuration
  emp/
    controller/   EmployeeController, EmployeeAddressController,
                  EmployeeContactController, EmployeeDocumentController
    dto/          Employee detail/summary/request/status, address, contact,
                  document DTOs
    entity/       Employee, EmployeeAddress, EmployeeContact, EmployeeDocument
    mapper/       EmpMapper
    repository/   Spring Data repositories
    service/      EmployeeService, EmployeeAddressService, EmployeeContactService,
                  EmployeeDocumentService, EmployeeAccessGuard,
                  EmployeeCodeGenerator, EmployeeViewAssembler
    validation/   EmpValidation
  exception/      Global exception handling and error responses
  org/
    controller/   OrganizationProfileController, DepartmentController,
                  DesignationController, BranchController, WorkLocationController,
                  EmploymentTypeController
    dto/          Profile and master-data request/response DTOs
    entity/       OrganizationProfile, Department, Designation, Branch,
                  WorkLocation, EmploymentType
    mapper/       OrgMapper
    repository/   Spring Data repositories
    service/      OrganizationProfileService, DepartmentService,
                  DesignationService, BranchService, WorkLocationService,
                  EmploymentTypeService, OrgReferenceGuard
    validation/   OrgValidation
  platform/
    config/       PlatformAdminSeedGuard
    controller/   PlatformTenantController
    dto/          PlatformTenantSummary, TenantStatusUpdateRequest
    entity/       PlatformUser
    repository/   PlatformUserRepository
    service/      PlatformTenantService, PlatformAdminPasswordBootstrap
  security/
    SecurityConfig, AuthenticatedUser, TokenHasher, TenantHeaderRejectionFilter
    jwt/          JwtService, JwtAuthenticationFilter, JwtValidationException
  shift/
    controller/   ShiftController, EmployeeShiftAssignmentController
    dto/          Shift request/response, assignment request/response,
                  current-shift and self-service DTOs
    entity/       Shift, ShiftWorkingDay, ShiftAssignment
    mapper/       ShiftMapper, ShiftViewAssembler
    repository/   Spring Data repositories
    service/      ShiftService, ShiftAssignmentService, ShiftAccessGuard
    validation/   ShiftValidation
  tenant/
    dto/          Registration request/response DTOs
    entity/       Tenant, TenantUser, TenantStatusHistory
    repository/   Spring Data repositories
    service/      TenantService (registration + provisioning)
    TenantContext, TenantContextFilter, TenantAwareTransactionCallback
```

Phase 2 added tenant registration and the tenant/user/role model. Phase 3 adds
the auth module, JWT security, platform tenant administration, and the
pre-authentication lookup path. Phase 4 adds the `org` and `emp` modules plus
shared tenant persistence helpers. Phase 5 adds the `shift` module for shift
definitions, weekly working days, and effective-dated employee assignments.
Phase 6 adds the `att` module for daily attendance, policy and holiday
configuration, regularization requests, append-only attendance history, and
manual period locks. Future business modules will be introduced when their
phase begins: `leave/` and `audit/`.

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
  auth/         AuthContext, ProtectedRoute, in-memory token store
  hooks/        TanStack Query hooks
  layouts/      AuthLayout and DashboardLayout
  modules/
    auth/       Login, registration, forgot/reset password, verify email
    dashboard/  Dashboard home and system health
    employees/  Directory, create/edit, detail, self/team, subresources
    attendance/ My attendance, regularization, HR records, review, policy,
                holidays, and period locks
    org/        Organization profile and master-data pages
    platform/   Platform tenant administration
    shifts/     Shift list/create/edit/detail, employee panel, My Shift
  routes/       React Router route definitions
  services/     Axios API client + refresh interceptor
  types/        Shared TypeScript types
```

Public routes are `/login`, `/register`, `/forgot-password`,
`/reset-password`, and `/verify-email`. Everything under `/dashboard` is
protected. Dashboard navigation is permission-aware: organization and employee
sections appear only when the user holds the matching read permission, shift
links appear with `SHIFT_READ` / `SHIFT_SELF_READ`, attendance links appear with
the matching attendance permission, while platform administrators see the
tenant registry. Page-level route guards show an access-denied panel for direct
URLs outside the user's permissions.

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

**Current state (Phase 6 delivered):**
- **Tenant-owned tables (RLS-protected):** `tenant_users`,
  `tenant_status_history`, `iam_user_role_assignments`,
  `auth_refresh_tokens`, `auth_email_verifications`, `auth_password_resets`,
  `org_organization_profiles`, `org_departments`, `org_designations`,
  `org_branches`, `org_work_locations`, `org_employment_types`,
  `emp_employees`, `emp_employee_addresses`, `emp_employee_contacts`,
  `emp_employee_documents`, `emp_employee_history`, `shift_shifts`,
  `shift_working_days`, `shift_assignments`, `att_policies`, `att_holidays`,
  `att_records`, `att_attendance_history`, `att_regularization_requests`,
  `att_period_locks`
- **Global tables (no RLS, shared across tenants):** `iam_roles`,
  `iam_permissions`, `iam_role_permissions`
- **Platform-scoped tables (no RLS, platform service only):**
  `tenant_tenants`, `sys_platform_users`, `sys_app_settings`
- **Pre-authentication audit table (no RLS):** `auth_login_attempts`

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
| Shift | `VRMHR_SHIFT` | `SHIFT_SHIFTS` | `SHIFT_ID` |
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

Phase 2 delivered RLS on the tenant/user/role tables; Phase 3 extended the same
model to the auth tables, Phase 4 applies it to all organization and employee
tables, Phase 5 applies it to the three shift tables, and Phase 6 applies it to
the six attendance tables:

1. `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on every tenant-owned table.
2. Tenant policy uses `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid`.
3. Tenant context set per transaction with `set_config('app.tenant_id', ?, true)` (transaction-local), never a session-global `SET`.
4. Application connects as `vrevium_runtime` role: `NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`. The Docker bootstrap user (`vrevium_app`) is a local development administrator only; Phase 2 introduced the restricted runtime role.
5. Automated tests prove cross-tenant reads and writes fail for every module before that module is considered complete.

Pre-authentication operations (login, refresh, verify, reset) cannot open a
tenant context before the user or token is known. Migration V7 therefore adds
four narrow `SECURITY DEFINER` lookup functions owned by
`vrevium_auth_lookup` (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS`).
The runtime role can only `EXECUTE` these exact-match functions; it is not a
member of the lookup role. See DATABASE_DESIGN.md and SECURITY.md for details.

## Credential Split

Phase 2 introduced a strict credential split between database roles; Phase 3
adds a narrow pre-authentication lookup role:

- **`vrevium_app`** — Flyway migration owner. Owns schemas, runs all DDL, creates
  roles, grants privileges. Used only for migrations at startup.
- **`vrevium_runtime`** — Application runtime role. `NOSUPERUSER NOBYPASSRLS
  NOCREATEDB NOCREATEROLE`. Used by the Spring Boot application for all
  runtime queries. Cannot bypass RLS.
- **`vrevium_auth_lookup`** — `NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  BYPASSRLS` owner of the four pre-authentication lookup functions. It cannot
  log in and is not used for application traffic; the runtime role receives
  only `EXECUTE` on those functions.

**Six required environment variables** (validated at startup by
`StartupConfigValidator`; fail-fast names every missing one):

| Variable | Role | Purpose |
|----------|------|---------|
| `DB_URL` | both | JDBC connection URL |
| `DB_USERNAME` | `vrevium_app` | Migration/user owner credentials |
| `DB_PASSWORD` | `vrevium_app` | Migration/user owner credentials |
| `APP_DB_RUNTIME_USERNAME` | `vrevium_runtime` | Runtime role username |
| `APP_DB_RUNTIME_PASSWORD` | `vrevium_runtime` | Runtime role password |
| `JWT_SECRET` | application | HS256 signing secret, at least 32 bytes |

`APP_PLATFORM_ADMIN_PASSWORD` is optional in dev/test but must be supplied for
a production deployment that still has the V4 placeholder hash. The backend
fails fast at startup if any required variable is missing or empty; there are
no credential fallbacks.

## Tenant Context Propagation

Three components manage tenant context end-to-end:

1. **`JwtAuthenticationFilter`** — Validates the bearer access token, builds an
   `AuthenticatedUser`, sets the Spring Security context, and opens
   `TenantContext` from the JWT `tenant_id` claim. A client header cannot
   override it.
2. **`TenantContextFilter`** — `OncePerRequestFilter` installed only outside
   `prod`. When no JWT context is already open and
   `app.tenant.test-header.enabled=true`, it accepts `X-Tenant-ID` (or legacy
   `X-Test-Tenant-Id`) for manual testing. In `prod` the filter is not
   installed; `TenantHeaderRejectionFilter` returns `400` if either header is
   present.
3. **`TenantAwareTransactionCallback`** — Executes a callback inside a
   transaction where `set_config('app.tenant_id', ?, true)` is called with the
   tenant ID from `TenantContext`. This sets the RLS context
   **transaction-locally** (the `true` flag means `is_local = true`), so it
   never leaks across transactions or connections.

## Attendance Flow

Phase 6 attendance is built around one live `att_records` row per employee per
attendance date. The attendance date is the date the shift starts (D-33): an
overnight shift that starts on 2026-01-01 and ends on 2026-01-02 is stored with
`attendance_date = 2026-01-01`, and a 00:30 check-in during the tail of
yesterday's overnight shift is attributed to yesterday. The derivation reads the
shift assignment in force on the *previous* calendar day (not the current day),
so a night-to-day shift switch or a check-in immediately after a weekly off is
attributed correctly.

1. **Check-in** resolves the employee from the JWT email, derives the attendance
   date, rejects a locked period or an existing live record, snapshots the
   expected shift window and break minutes, and records the server time with
   source `SELF`. A second check-in with an open record returns `409
   ATTENDANCE_ALREADY_CHECKED_IN`; a completed record for the date returns `409
   ATTENDANCE_ALREADY_EXISTS`.
2. **Check-out** finds the employee's open check-in, recomputes worked minutes as
   elapsed minutes minus the snapshotted break, and derives `PRESENT` /
   `WORK_FROM_HOME` at or above the policy full-day threshold or `HALF_DAY`
   below it. Late and early-departure minutes use the shift/policy grace
   thresholds.
3. **HR entry and correction** accept an explicit status and optional local
   timestamps. The status matrix requires a check-in for presence statuses and
   forbids timestamps for `ABSENT`, `WEEKLY_OFF`, `HOLIDAY`, `ON_LEAVE`, and
   `NOT_MARKED` (D-34/D-35). `NOT_MARKED` cannot be set manually and a conflict
   with an existing non-placeholder record directs the caller to correction.
4. **Regularization** lets an employee request a missing/incorrect stamp within
   the policy look-back window and cancel their own pending request. HR or an
   authorized manager reviews it; approval updates or creates the record and
   writes history in the same transaction, while rejection and cancellation
   leave attendance untouched (D-38).
5. **Period locks** are manual month-level episodes (D-36). An active lock blocks
   employee self check-in/check-out, self-service regularization creation, and
   cancellation, and blocks regularization approval. HR `ATTENDANCE_WRITE` may
   still enter or correct records in a locked month, with history.
6. **History** is append-only (D-37). `att_attendance_history` stores JSONB
   old/new snapshots, `effective_from`, `changed_by`, and an optional reason; a
   trigger rejects `UPDATE` and `DELETE`, and the repository exposes insert/read
   only.

## Authentication and Authorization

- **Access tokens:** HS256 JWT, 15-minute lifetime, issuer `vrevium-hris`.
  Claims include `sub`, `email`, `roles`, `permissions`, and `tenant_id` for
  tenant users. The frontend holds the token in memory only.
- **Refresh tokens:** opaque 48-byte random values in an `HttpOnly`,
  `SameSite=Strict` cookie scoped to `/api/v1/auth`, with `Secure` in `prod`.
  Stored as SHA-256 hashes, rotated on every refresh, 7-day lifetime. Reuse of
  a revoked or rotated token revokes the whole family (theft detection).
- **Public paths:** registration, login, refresh, forgot-password,
  reset-password, verify-email, `/api/v1/health`, `/actuator/health`, and
  dev-only API docs/email capture. Everything else requires a valid token.
- **RBAC:** `@EnableMethodSecurity` and `@PreAuthorize` guard
  `/api/v1/platform/**` with `hasRole('PLATFORM_ADMIN')`. JWT roles become
  `ROLE_<name>` authorities; permissions become authorities of the same code.
- **Platform administrators:** checked against `sys_platform_users` before
  tenant users; they have `tenantId=null`, no refresh token, and a 15-minute
  access token that requires re-login.
- **Login protection:** five failures in 15 minutes lock the email for 30
  minutes and return `423 ACCOUNT_LOCKED`.
- **Email verification / reset:** single-use tokens, 24-hour and 60-minute TTLs
  respectively. Reset revokes all refresh tokens; forgot-password always
  returns `202` to prevent account enumeration.
- **Permission codes:** tenant business endpoints are authorized with
  `@PreAuthorize("hasAuthority('...')")`; role names are not used. Phase 4
  separates read/write permissions per organization resource and separates
  employee read, write, self, team, and status permissions. Phase 5 adds
  `SHIFT_READ`, `SHIFT_WRITE`, `SHIFT_ASSIGNMENT_READ`,
  `SHIFT_ASSIGNMENT_WRITE`, and `SHIFT_SELF_READ`; employee-scoped assignment
  reads allow `SHIFT_ASSIGNMENT_READ` or self access through `SHIFT_SELF_READ`.
  Phase 6 adds 13 attendance codes covering self read/check-in/check-out,
  tenant and team reads, HR writes, self-service and reviewed regularization,
  policy/holiday configuration, and period locks. Attendance detail, summary,
  and regularization reads run an object-level self/team check in
  `AttendanceAccessGuard`, and platform administrators are rejected by the
  tenant check even if a code is granted.
- **Field-level visibility:** employee list and team responses omit
  `personal_email`, `contact_number`, `date_of_birth`, and emergency contacts.
  The full detail shape is returned only to `EMPLOYEE_READ`,
  `EMPLOYEE_READ_SELF`, or `EMPLOYEE_READ_TEAM` after an object-level self/team
  check. Platform administrators have no tenant context and are rejected with
  `403` from `/api/v1/employees/**` (D-22, D-24).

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
   JWT_SECRET=change-me-at-least-32-bytes-long-please
   APP_PLATFORM_ADMIN_PASSWORD=change-me-platform-admin
   FRONTEND_BASE_URL=http://localhost:5173
   CORS_ALLOWED_ORIGINS=http://localhost:5173
   SPRING_PROFILES_ACTIVE=dev
   ```

   Six variables (`DB_URL`, `DB_USERNAME`, `DB_PASSWORD`,
   `APP_DB_RUNTIME_USERNAME`, `APP_DB_RUNTIME_PASSWORD`, `JWT_SECRET`) are
   required. `DB_PASSWORD` must match the value in `database/.env`;
   `JWT_SECRET` must be at least 32 bytes. `APP_PLATFORM_ADMIN_PASSWORD` is
   optional in dev but must be set for a production deployment that still has
   the placeholder platform-admin hash. The backend fails fast at startup with
   a message listing every missing required variable; there are no credential
   fallbacks.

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
    NOCREATEDB NOCREATEROLE) serves all application queries. Six required env
    vars validated at startup, including `JWT_SECRET`.
12. **Tenant context per transaction via `set_config`.** `TenantAwareTransactionCallback`
    calls `set_config('app.tenant_id', ?, true)` per transaction; context never
    leaks across connections.
13. **PlatformAdminSeedGuard blocks prod with placeholder password.** On `prod`
    profile, startup fails if the seeded platform admin still has
    `password_hash='CHANGE_ME_AT_RUNTIME'`.
14. **Phase 2 auth surface limited to `POST /api/v1/auth/register`.** All other
    `/api/v1/**` paths returned 401; login, JWT, refresh tokens, email
    verification, and platform administration were delivered in Phase 3.
15. **HS256 JWT access tokens with rotating refresh cookies.** Access tokens
    last 15 minutes and are held in memory by the frontend. Refresh tokens are
    48-byte opaque values, valid 7 days, stored SHA-256-hashed, rotated on every
    refresh, and sent only in an `HttpOnly; SameSite=Strict; Path=/api/v1/auth`
    cookie (`Secure` in `prod`).
16. **Refresh-token reuse revokes the whole family.** A revoked or already
    rotated refresh token is treated as theft: every refresh token for that
    user is revoked, including the replacement.
17. **Email-keyed login lockout.** Five failures in 15 minutes lock the email
    for 30 minutes and return `423 ACCOUNT_LOCKED`. IP addresses are recorded
    for audit but do not weaken the lock.
18. **JWT is the only production tenant source.** Tenant context comes from the
    `tenant_id` claim. `X-Tenant-ID`/`X-Test-Tenant-Id` are dev/test-only and
    production rejects them with `400 TENANT_HEADER_NOT_ALLOWED`. Platform
    endpoints use `@PreAuthorize("hasRole('PLATFORM_ADMIN')")`.
19. **Single-use email verification and password reset.** Verification tokens
    expire after 24 hours; reset tokens after 60 minutes. Reset revokes all
    refresh tokens. Forgot-password always returns `202` to avoid account
    enumeration.
20. **Narrow `SECURITY DEFINER` pre-auth lookups.** Four exact-match functions
    owned by `NOLOGIN ... BYPASSRLS` role `vrevium_auth_lookup` let login,
    refresh, verify, and reset find rows before tenant context exists.
    `vrevium_runtime` receives only `EXECUTE`; `PUBLIC` is revoked.
21. **Locked profile counter for employee codes.** `EmployeeCodeGenerator`
    locks the tenant organization profile with `SELECT ... FOR UPDATE` and
    formats `PREFIX-NNNN`. The partial unique index on
    `(tenant_id, employee_code) WHERE is_deleted = FALSE` is the authoritative
    duplicate guard.
22. **Field-level employee visibility.** List and team responses never include
    personal email, contact number, date of birth, or emergency contacts; the
    detail shape is permission-gated and self/team access is checked against
    the reporting-manager chain.
23. **Permission codes are authoritative.** Tenant business endpoints use
    `hasAuthority` checks only. Role names remain grouping metadata and are
    used solely by the pre-existing platform-admin endpoint.
24. **Platform administrators are outside tenant employee APIs.** Their JWT has
    no `tenant_id`; `AuditActor.requireTenantId` rejects them with `403`. This
    is intentional isolation rather than a missing grant.
25. **Self-service maps JWT email to `official_email`.** Employees are not
    tenant users, so `/employees/me`, `/shifts/me`, and self object access
    resolve the employee row by the authenticated email. Tenant-user
    provisioning for employees is deferred.
26. **Employee history is append-only and transactional (D-26).** `PUT
    /employees/{id}` and `PATCH /employees/{id}/status` write one
    `emp_employee_history` row per changed employment field inside the same
    transaction as the employee update. Each row stores JSONB old/new snapshots
    with display names, `effective_from`, `changed_by`, and an optional reason.
    A database trigger rejects `UPDATE` and `DELETE`, RLS is ENABLE + FORCE, and
    `GET /employees/{id}/history` uses the same read authorities and
    self/team object check as employee detail. This closes the Phase 4
    "employee history is retained" acceptance gap without changing V1-V12.
27. **Every shift has at least one working day (D-27).** The request DTO
    requires a non-empty `workingDays` list and the service rejects duplicate
    or out-of-range days. Accepted days are stored as `1` (Monday) through `7`
    (Sunday) in ascending order.
28. **Shift edits never rewrite assignment history (D-28).** Updating a shift
    changes only the shift definition and its working-day rows. Existing
    `shift_assignments` rows are not rewritten or re-dated. A shift with any
    assignment history cannot be deleted; it is deactivated instead.
29. **Shift times use the tenant timezone only (D-29).** `start_time` and
    `end_time` are wall-clock `TIME` values interpreted in the
    organization-profile timezone. There is no per-shift timezone. The
    generated `is_overnight` flag and the current-shift `endsAtLocal` /
    `endsAtNextDay` fields make the next-day end explicit without normalizing
    the stored times.
30. **A shift may target one work location (D-30).** `shift_shifts`.
    `applicable_work_location_id` is nullable and references
    `vrmhr_org.org_work_locations` through a tenant-leading composite foreign
    key. `NULL` means the shift applies to every location in the tenant. The
    list endpoint accepts an exact-match `applicableWorkLocationId` filter.
    There is no `branch_id` scope and shift definitions are not snapshotted
    into assignments; the work location belongs to the shift definition.
31. **An assignment must match the shift's work location (D-31).** When the
    shift names a location, the employee's `work_location_id` must equal it.
    A different or missing employee location returns `400
    WORK_LOCATION_MISMATCH`; an unscoped shift accepts any employee. The check
    runs inside the tenant transaction before the insert.
32. **Reassignment auto-closes the previous open range (D-32).** When an
    employee already has an open assignment and the new `effectiveFrom` is
    later, the previous range is closed on `effectiveFrom - 1 day` before the
    new row is inserted. Reusing the same start date remains `409
    SHIFT_ASSIGNMENT_OVERLAP` because it would create an empty previous range.
    The GiST exclusion constraint stays authoritative, and the behaviour is
    controlled by `app.shift.auto-close-previous-on-reassign` (default `true`).

33. **Attendance date is the shift start date (D-33).** One live record exists
    per employee per attendance date. A check-in during the early-morning tail
    of yesterday's overnight shift is attributed to yesterday; otherwise it is
    attributed to the current tenant date. The shift assignment effective on
    the attendance date supplies the expected window, and the policy standard
    window is the fallback. Each record snapshots the shift window and metrics
    so later shift edits never rewrite history.

    Each attendance record snapshots the shift id, code, name, wall-clock
    window, overnight flag, expected start/end instants, break minutes, and
    calculated metrics at check-in time. The shift's live definition is used
    only to populate the snapshot at the moment of first check-in (or HR
    entry). Later shift edits do not rewrite the snapshot. This is the Phase 6
    equivalent of D-28 for assignments: history is preserved by what was
    applied, not by what the shift definition says today.

34. **Holiday and weekly-off statuses never overwrite presence (D-34).**
    `HOLIDAY` and `WEEKLY_OFF` are explicit non-presence statuses only when the
    employee has no check-in. A manual presence record always wins, and the
    monthly summary unions explicit records with derived calendar days without
    losing either.

35. **`ON_LEAVE` is an HR-managed status in Phase 6 (D-35).** HR may set
    `ON_LEAVE` through manual entry or correction. Phase 6 does not create
    leave integration, leave balances, or automatic leave status; Phase 7 wires
    approved leave to attendance.

36. **Period locks are manual month-level episodes (D-36).** HR locks or
    reopens a year/month explicitly; there is no automatic month-end lock and no
    scheduled batch. One active lock exists per tenant per month, reopened
    episodes remain as history, and employee self-service writes and
    regularization approval are blocked while the month is locked.

    Locked periods block self-service check-in/check-out and self-service
    regularization creation, and block regularization approval. HR holders of
    ATTENDANCE_WRITE may still enter or correct records in a locked period;
    every such change is written to att_attendance_history. This reading of
    README §8.7 keeps HR operations smooth without exposing locked data to
    employee edits, and the append-only history makes every HR override
    auditable.

37. **Attendance history is append-only (D-37).** `att_attendance_history`
    stores JSONB old/new snapshots, `effective_from`, `changed_by`, and an
    optional reason. The repository exposes insert/read only and a database
    trigger rejects `UPDATE` and `DELETE`, matching the Phase 4 employee-history
    pattern.
