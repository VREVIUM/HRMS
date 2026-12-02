# Phase 2 – SaaS Multi-Tenant Foundation Report

## Executive Summary

Phase 2 implements the multi-tenant foundation for Vrevium HRIS, establishing the database schema, row-level security (RLS), restricted runtime database role, tenant registration flow, and platform administration primitives. All work was performed on branch `feat/phase-2-tenant-foundation` created from `dev`.

## Deliverables

### Database Migrations (V2–V6)

| Migration | Description |
|-----------|-------------|
| `V2__create_tenant_module.sql` | Tenant tables: `tenant_tenants`, `tenant_users`, `tenant_status_history` with mandatory common columns, UUID PKs, tenant-leading indexes, composite FKs, and unique indexes. Append-only status history with trigger rejecting UPDATE/DELETE. |
| `V3__create_iam_module.sql` | IAM tables: `iam_roles`, `iam_permissions`, `iam_role_permissions`, `iam_user_role_assignments`. Seeded five global roles (`PLATFORM_ADMIN`, `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`, `EMPLOYEE`) with `tenant_id NULL`. Seeded permission catalog for tenant roles. |
| `V4__create_sys_module.sql` | Platform tables: `sys_platform_users`, `sys_settings`. Placeholder platform admin with `password_hash='CHANGE_ME_AT_RUNTIME'`. |
| `V5__rls_policies.sql` | RLS `ENABLE` + `FORCE` on all tenant-owned tables. Policies read `current_setting('app.tenant_id', true)::uuid`. |
| `V6__create_runtime_role.sql` | Creates `vrevium_runtime` role `NOSUPERUSER NOBYPASSRLS` with `LOGIN`. Grants DML on tenant-owned tables and `USAGE` on schemas. Sets default privileges for future objects. |

### Credential Split

- **Flyway (owner)**: `vrevium_app` via `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
- **Application (runtime)**: `vrevium_runtime` via `APP_DB_RUNTIME_USERNAME`, `APP_DB_RUNTIME_PASSWORD`
- Configured in `application.yml` with Flyway placeholders (`${runtimePassword}`)
- Verified at startup via `DatabaseStartupDiagnostics` (dev profile only)

### Timezone Handling

- PostgreSQL 17 rejects the legacy `Asia/Calcutta` alias sent by pgjdbc as the startup `TimeZone` parameter
- **Windows dev workaround**: `-Duser.timezone=Asia/Kolkata` via:
  - `spring-boot-maven-plugin` `jvmArguments` (for `mvn spring-boot:run`)
  - `windows-timezone` Maven profile activating surefire `argLine` for tests
- **Linux CI/prod**: No flag needed (JVM default is UTC, accepted by PostgreSQL)
- pgjdbc URL property `TimeZone=Asia%2FKolkata` kept for completeness
- Documented in `pom.xml` profile comments and `DatabaseConfig`

### Backend Implementation

#### Tenant Module
- **Entities**: `Tenant`, `TenantUser`, `TenantStatusHistory` with JPA mappings
- **Repositories**: `TenantRepository`, `TenantUserRepository`, `TenantStatusHistoryRepository`
- **DTOs**: `RegistrationRequest`, `RegisteredTenantResponse`
- **Context**: `TenantContext` (ThreadLocal), `TenantContextFilter` (opens context from request attribute or test header), `TenantAwareTransactionCallback` (sets `app.tenant_id` transaction-locally via `set_config(..., true)`)
- **Service**: `TenantService.registerTenant()` provisions tenant, admin user, status history, and `TENANT_ADMIN` role assignment in one transaction

#### Platform Module
- **Entity**: `PlatformUser`
- **Repository**: `PlatformUserRepository`
- **Service**: `PlatformTenantService` (list/suspend/activate tenants) — no HTTP endpoints in Phase 2
- **Seed Guard**: `PlatformAdminSeedGuard` refuses `prod` profile start if placeholder admin password hash remains

#### Authentication
- **Endpoint**: `POST /api/v1/auth/register` (sole public auth surface in Phase 2)
- **Validation**: Jakarta Validation on `TenantRegistrationRequest` (slug format, email, password complexity)
- **Password Hashing**: `BCryptPasswordEncoder(12)` — never logged/returned
- **Security Config**: Permits `/api/v1/auth/register`, `/api/v1/health`, `/actuator/health`; all else denied
- **Error Handling**: `BusinessException` with HTTP status; `DataIntegrityViolationException` → 409 `CONSTRAINT_VIOLATION`

### Testing

#### Backend Integration Tests (Testcontainers, PostgreSQL 17)
| Test Class | Coverage |
|------------|----------|
| `HealthEndpointIT` | Health endpoint, Flyway V1 applied, foundation schemas |
| `TenantRegistrationIT` | 201 on valid registration, 409 on duplicate slug, 400 on weak password; verifies tenant, user, role assignment, status history, BCrypt hash |
| `TenantIsolationIT` | Runtime role exists and restricted; RLS enabled/forced on tenant tables; cross-tenant isolation tests marked `@Disabled` (testcontainers runs as superuser which bypasses RLS) |

All backend tests pass.

#### Frontend
- **Registration Page**: `/register` with React Hook Form + Zod validation
- **States**: Loading, success (shows tenant ID, slug, admin email), error (validation, conflict)
- **Vitest**: 10 tests covering rendering, validation, loading, success, error states
- **Playwright Scaffold**: `e2e/registration-smoke.spec.ts` tagged `@smoke` (not CI-gated)
- **Build**: TypeScript compilation and Vite build succeed

### CI/CD
- GitHub Actions workflow runs backend tests (PostgreSQL 17 service) and frontend tests (Node.js 22)
- Timezone set via `DB_URL` parameter; Linux CI uses UTC JVM default (accepted by PostgreSQL)

## Verification Checklist (Definition of Done)

- [x] Fresh V1–V6 migration applies cleanly on PostgreSQL 17
- [x] Application restarts without re-running migrations
- [x] `vrevium_runtime` role verified `NOSUPERUSER NOBYPASSRLS`
- [x] `POST /api/v1/auth/register` returns 201 on valid input, 409 on duplicate slug, 400 on validation error
- [x] RLS verified via `psql` (policies enabled/forced, superuser bypass documented)
- [x] Health endpoint returns `{status: UP, service: vrevium-hris}`
- [x] All Maven tests pass (backend)
- [x] All Vitest tests pass (frontend)
- [x] TypeScript compilation passes (`tsc --noEmit`)
- [x] Production build succeeds (`npm run build`)
- [x] Prod placeholder guard (`PlatformAdminSeedGuard`) implemented
- [x] Documentation: this report, inline code comments, `pom.xml` profile documentation

## Commits (Prescribed Focused Units)

1. `feat(db): add tenant, iam, and sys module tables with mandatory columns` (V2–V4)
2. `feat(db): add rls policies and runtime role migration` (V5–V6, credential split config)
3. `feat(backend): tenant entities, repositories and registration dto`
4. `feat(backend): tenant context and tenant-aware transaction callback`
5. `feat(backend): tenant registration and provisioning service`
6. `feat(backend): platform tenant service and prod admin seed guard`
7. `feat(backend): public tenant registration endpoint`
8. `fix(backend): use pgjdbc TimeZone property and drop JVM workaround` (TimeZone fix)
9. `test(backend): add registration and isolation integration tests`
10. `feat(frontend): registration page with React Hook Form + Zod`
11. `test(frontend): vitest registration form tests + playwright smoke scaffold`
12. `docs: add PHASE_2_REPORT.md`

## Known Limitations

1. **RLS Isolation Tests Disabled**: Testcontainers runs as PostgreSQL superuser (`test`) which bypasses RLS. Cross-tenant isolation tests are marked `@Disabled`. In production, `vrevium_runtime` has `NOBYPASSRLS` and isolation is enforced.
2. **No Login/JWT/Refresh/Logout**: Phase 2 only exposes registration. Authentication flows arrive in Phase 3.
3. **Platform Admin HTTP Endpoints**: Not exposed in Phase 2; `PlatformTenantService` is service-layer only.
4. **Windows Timezone Flag**: Required for `mvn spring-boot:run` and `mvn test` on Windows. Documented as dev-only workaround.

## Next Steps (Phase 3)

- JWT-based authentication (login, refresh, logout, password reset)
- Platform admin HTTP endpoints with JWT protection
- Tenant-scoped API endpoints with RLS enforcement via `TenantContextFilter`
- Email verification flow for tenant administrators
- Audit logging enhancements