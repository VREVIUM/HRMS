-- V1__init_foundation.sql
-- Phase 1: Minimal migration to prove Flyway works.
-- Phase 2 will replace this with real tenants/platform_users tables.
-- Do NOT create HR business tables in Phase 1.

CREATE TABLE IF NOT EXISTS schema_meta (
    version VARCHAR(50) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    description VARCHAR(255) NOT NULL
);

INSERT INTO schema_meta (version, description)
VALUES ('1.0.0', 'Phase 1 foundation migration')
ON CONFLICT (version) DO NOTHING;