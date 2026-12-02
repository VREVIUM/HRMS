# Architecture Documentation

## Overview

Vrevium HRIS is a **Modular Monolith** built with:
- **Frontend**: React 18+, TypeScript (strict), Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod, Axios
- **Backend**: Java 21, Spring Boot 3.x, Spring Web, Spring Security, Spring Data JPA, Hibernate, Jakarta Validation, Spring Boot Actuator, Springdoc OpenAPI, Flyway, Maven
- **Database**: PostgreSQL (running in Docker Compose)

## Package Layout

```
backend/
  src/main/java/com/vrevium/hris/
    VreviumHRISApplication.java
    config/          # Configuration classes (OpenAPI, etc.)
    common/          # Shared utilities
    exception/       # Global exception handling
    security/        # Security configuration (scaffold)
    platform/        # Platform-level endpoints (health)
    auth/            # Authentication module (Phase 3)
    tenant/          # Tenant management (Phase 2)
    organization/    # Organization module (Phase 4)
    corehr/          # Core HR module (Phase 4)
    attendance/      # Attendance module (Phase 6)
    leave/           # Leave module (Phase 7)
    shift/           # Shift module (Phase 5)
    audit/           # Audit logging (Phase 9)

frontend/
  src/
    app/             # App providers, routing
    assets/          # Static assets
    components/      # Reusable UI components
    layouts/         # Layout components (AuthLayout, DashboardLayout)
    routes/          # Route definitions
    services/        # API client (axios)
    hooks/           # Custom React hooks
    utils/           # Utility functions
    types/           # TypeScript types
    modules/         # Feature modules (auth, dashboard, employees, etc.)
    styles/          # Global styles
```

## Tenant Strategy

**Shared PostgreSQL Database + Shared Schema + tenant_id Isolation**

- Every tenant-owned business table contains a `tenant_id` column
- Tenant identity is established from authenticated server-side identity (never trusted from client)
- Every query is scoped to the authenticated tenant
- Composite database constraints and indexes involving `tenant_id` where appropriate
- PostgreSQL Row-Level Security considered as additional defense-in-depth

## Environments

- **Development**: `application-dev.yml`, `.env` files (not committed)
- **Production**: Environment variables, HTTPS, restricted CORS

## Decisions

1. **PostgreSQL Version**: Phase 1 uses PostgreSQL 14 (via Docker) due to Flyway/Spring Boot compatibility. PostgreSQL 17 will be adopted when Flyway versions align.
2. **Flyway**: Disabled auto-configuration due to PostgreSQL version compatibility; using manual `DatabaseInitializer` for Phase 1 schema_meta table creation.
3. **Spring Boot Version**: 3.4.2 (stable) with Springdoc OpenAPI 2.8.0 for OpenAPI compatibility.
4. **No Flyway Migration**: Phase 1 uses programmatic initialization instead of Flyway migrations to avoid PostgreSQL version compatibility issues.