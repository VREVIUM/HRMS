-- V6__create_runtime_role.sql
-- The application connects as this restricted runtime role. Flyway connects as
-- the database owner (vrevium_app in local development) because schema and role
-- management require elevated privileges.
--
-- The password is supplied by Flyway as the placeholder ${runtimePassword},
-- sourced from APP_DB_RUNTIME_PASSWORD. It must match backend/.env exactly.

CREATE ROLE vrevium_runtime
    LOGIN
    PASSWORD '${runtimePassword}'
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOBYPASSRLS;

GRANT USAGE ON SCHEMA vrmhr_tenant, vrmhr_iam, vrmhr_sys TO vrevium_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON ALL TABLES IN SCHEMA vrmhr_tenant, vrmhr_iam, vrmhr_sys
    TO vrevium_runtime;

GRANT USAGE
    ON ALL SEQUENCES IN SCHEMA vrmhr_tenant, vrmhr_iam, vrmhr_sys
    TO vrevium_runtime;

-- Future tables created by the migration/owner role inherit the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_tenant
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vrevium_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_iam
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vrevium_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_sys
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vrevium_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_tenant
    GRANT USAGE ON SEQUENCES TO vrevium_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_iam
    GRANT USAGE ON SEQUENCES TO vrevium_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_sys
    GRANT USAGE ON SEQUENCES TO vrevium_runtime;
