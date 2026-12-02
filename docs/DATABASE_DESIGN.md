# Database Design

## Phase 1: Foundation (Current)

Phase 1 has **no business tables**. The only table created is a minimal `schema_meta` table to verify database connectivity and migration capability.

### schema_meta Table

```sql
CREATE TABLE IF NOT EXISTS schema_meta (
    version VARCHAR(50) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    description VARCHAR(255) NOT NULL
);

INSERT INTO schema_meta (version, description)
VALUES ('1.0.0', 'Phase 1 foundation migration')
ON CONFLICT (version) DO NOTHING;
```

### Flyway Convention

- Migration files: `src/main/resources/db/migration/V{version}__{description}.sql`
- Version format: `V1`, `V2`, etc. (sequential)
- Phase 2 will replace the manual initialization with proper Flyway migrations

## Phase 2: SaaS Multi-Tenant Foundation (Planned)

The following tables will be created in Phase 2:

### Platform Tables
- `platform_users` - Platform administrators
- `tenants` - Tenant organizations
- `tenant_subscriptions` - Subscription plans
- `tenant_settings` - Tenant-specific settings

### Authentication Tables
- `users` - User accounts (tenant-scoped)
- `roles` - Role definitions
- `permissions` - Permission definitions
- `user_roles` - User-role mappings
- `role_permissions` - Role-permission mappings
- `refresh_tokens` - JWT refresh tokens
- `email_verification_tokens` - Email verification
- `password_reset_tokens` - Password reset

## Database Standards

- **Primary Keys**: UUID for major business entities
- **Timestamps**: `TIMESTAMPTZ` for audit timestamps
- **Tenant Isolation**: Every tenant-owned table has `tenant_id` column
- **Constraints**: Composite foreign keys to prevent cross-tenant references
- **Indexes**: Indexed tenant identifiers for query performance
- **Row-Level Security**: Considered as additional defense-in-depth

## Naming Conventions

- Tables: snake_case, plural (e.g., `employees`, `leave_requests`)
- Columns: snake_case (e.g., `employee_code`, `created_at`)
- Primary Keys: `id` (UUID)
- Foreign Keys: `{table}_id` (e.g., `tenant_id`, `department_id`)
- Audit Fields: `created_at`, `updated_at`, `created_by`, `updated_by`