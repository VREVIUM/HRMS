-- V1__create_foundation_schema.sql
-- Phase 1 creates the module schemas only. No HR business tables are created.
-- PostgreSQL folds unquoted identifiers to lowercase, so the logical schema
-- names VRMHR_<MODULE> are stored as vrmhr_<module>.

CREATE SCHEMA IF NOT EXISTS vrmhr_sys;
CREATE SCHEMA IF NOT EXISTS vrmhr_tenant;
CREATE SCHEMA IF NOT EXISTS vrmhr_auth;
CREATE SCHEMA IF NOT EXISTS vrmhr_iam;
CREATE SCHEMA IF NOT EXISTS vrmhr_org;
CREATE SCHEMA IF NOT EXISTS vrmhr_emp;
CREATE SCHEMA IF NOT EXISTS vrmhr_att;
CREATE SCHEMA IF NOT EXISTS vrmhr_lev;
CREATE SCHEMA IF NOT EXISTS vrmhr_shift;
CREATE SCHEMA IF NOT EXISTS vrmhr_audit;
CREATE SCHEMA IF NOT EXISTS vrmhr_notif;
