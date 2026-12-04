-- V8__platform_admin_grants.sql
-- Grant the restricted application runtime role access to the Phase 3 auth
-- module. The runtime role remains NOBYPASSRLS; tenant-owned auth tables are
-- still filtered by the RLS policies created in V7.

GRANT USAGE ON SCHEMA vrmhr_auth TO vrevium_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON ALL TABLES IN SCHEMA vrmhr_auth
    TO vrevium_runtime;

GRANT USAGE
    ON ALL SEQUENCES IN SCHEMA vrmhr_auth
    TO vrevium_runtime;

-- The pre-authentication lookup functions are the only RLS-bypassing path.
-- Runtime can execute them but cannot become their owner.
REVOKE ALL ON FUNCTION vrmhr_auth.fn_lookup_login_user(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION vrmhr_auth.fn_lookup_refresh_token(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION vrmhr_auth.fn_lookup_email_verification(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION vrmhr_auth.fn_lookup_password_reset(TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION vrmhr_auth.fn_lookup_login_user(TEXT) TO vrevium_runtime;
GRANT EXECUTE ON FUNCTION vrmhr_auth.fn_lookup_refresh_token(TEXT) TO vrevium_runtime;
GRANT EXECUTE ON FUNCTION vrmhr_auth.fn_lookup_email_verification(TEXT) TO vrevium_runtime;
GRANT EXECUTE ON FUNCTION vrmhr_auth.fn_lookup_password_reset(TEXT) TO vrevium_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_auth
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vrevium_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_auth
    GRANT USAGE ON SEQUENCES TO vrevium_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA vrmhr_auth
    GRANT EXECUTE ON FUNCTIONS TO vrevium_runtime;
