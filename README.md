# HRIS
Vrevium HRIS is a modern, secure, multi-tenant SaaS HR platform for Indian businesses. Built on React, Java Spring Boot and PostgreSQL, it centralizes employee records, org structures, attendance, leave and shifts—with isolated tenants, role-based access and configurable policies for simple, scalable HR operations.


# VREVIUM HRIS
## Product Requirements, Technical Architecture & Development Guide

**Project:** Vrevium HRIS  
**Organization:** Vrevium  
**Product Type:** Multi-Tenant SaaS HR Management Platform  
**Target Market:** India  
**Development Approach:** Modular Monolith  
**Document Version:** 1.0  
**Status:** Initial Development Specification

---

# 1. PROJECT OVERVIEW

## 1.1 Introduction

Vrevium HRIS is a multi-tenant SaaS Human Resource Management System designed for Indian businesses.

The platform will provide essential HR management capabilities through a centralized web application.

The initial product will focus on:

1. Basic SaaS Platform Foundation
2. Core HR / Employee Management
3. Attendance Management
4. Leave Management
5. Shift Management

The objective is to build a stable, secure, maintainable and easy-to-use HRIS without introducing unnecessary enterprise features.

## 1.2 Product Principles

- Simplicity over unnecessary complexity.
- Security from the beginning.
- Strict tenant-level data isolation.
- Indian business requirements as the primary focus.
- Configurable HR policies instead of hardcoded rules.
- Reliable attendance and leave calculations.
- Clean and maintainable architecture.
- Responsive user interface.
- API-first backend development.
- No premature microservices architecture.

## 1.3 Initial Product Boundaries

The first release will NOT include:

- Payroll processing.
- Salary calculations.
- Recruitment and applicant tracking.
- Performance management.
- Employee appraisal.
- Expense management.
- Asset management.
- Project management.
- Biometric hardware integrations.
- AI-based HR features.
- Advanced business intelligence.

These features must not be introduced into the initial development scope.

---

# 2. TECHNOLOGY STACK

## 2.1 Frontend

- React 18+
- TypeScript
- Vite
- Tailwind CSS
- React Router
- TanStack Query
- React Hook Form
- Zod
- Axios

Responsibilities:

- SaaS onboarding interface.
- Tenant administration dashboard.
- Employee self-service dashboard.
- HR management screens.
- Attendance interface.
- Leave application and approval interface.
- Shift management interface.
- API communication.
- Form validation and error handling.

## 2.2 Backend

- Java 21 LTS
- Spring Boot 3.x
- Spring Web
- Spring Security
- Spring Data JPA
- Hibernate
- Jakarta Validation
- Spring Boot Actuator
- Springdoc OpenAPI

Responsibilities:

- Authentication and authorization.
- Tenant management.
- Employee management.
- Attendance processing.
- Leave policy and balance calculations.
- Shift assignments.
- Data validation.
- Business rules.
- Audit logging.
- Database transactions.

## 2.3 Database

PostgreSQL.

Use Docker Compose exclusively for running PostgreSQL during the initial development environment.

The frontend and Spring Boot backend will run directly in their respective development environments.

Database requirements:

- Persistent storage.
- Database constraints.
- Foreign keys.
- Indexed tenant identifiers.
- Transactional operations.
- Proper date and time handling.
- Database migrations.
- Backup and restore capability.

## 2.4 Development Tools

- Git
- GitHub
- IntelliJ IDEA or VS Code
- Node.js 22
- Java 21
- Maven
- Docker Engine / Docker Desktop
- PostgreSQL client
- Postman or Bruno

---

# 3. SYSTEM ARCHITECTURE

## 3.1 Architecture Decision

Use a Modular Monolith.

The entire backend will run as one Spring Boot application.

Each business domain must have its own package, service layer, controller and repository.

Do not create separate microservices.

## 3.2 Application Architecture

Frontend:
React + TypeScript + Vite

Backend:
Spring Boot REST API

Database:
PostgreSQL

Infrastructure:
Docker Compose for PostgreSQL only.

Communication:
HTTPS REST APIs using JSON.

## 3.3 Backend Modules

1. Platform Module
2. Authentication Module
3. Tenant Module
4. Organization Module
5. Core HR Module
6. Attendance Module
7. Leave Module
8. Shift Module
9. Audit Module
10. Shared/Common Module

Each module must maintain clear ownership of its business logic.

Avoid circular dependencies between modules.

---

# 4. MULTI-TENANT SAAS FOUNDATION

This is the most important part of the platform.

Vrevium HRIS must support multiple independent organizations using the same application.

Each organization is called a Tenant.

Example:

- Organization A: ABC Technologies
- Organization B: XYZ Enterprises
- Organization C: Demo Solutions

All three organizations use the same application but must never access each other's business data.

## 4.1 Tenant Architecture

For the initial release, use:

**Shared PostgreSQL Database + Shared Schema + Tenant ID Isolation.**

Every tenant-owned business table must contain a tenant_id column.

Example:

employees:
- id
- tenant_id
- employee_code
- first_name
- last_name
- email
- department_id
- designation_id
- employment_status
- created_at
- updated_at

The tenant_id must be mandatory for tenant-owned records.

## 4.2 Tenant Isolation Rules

1. Every authenticated tenant user must have a valid tenant context.
2. Tenant identity must be established from the authenticated server-side identity, not trusted from request input.
3. Every tenant-owned query must be scoped to the authenticated tenant.
4. Every create operation must assign the authenticated tenant ID.
5. Update and delete operations must validate tenant ownership.
6. Cross-tenant record access must return an appropriate not-found or authorization response.
7. Background jobs must explicitly establish tenant context.
8. Cache keys must include tenant identity.
9. File storage, if introduced later, must be tenant-scoped.
10. Tests must verify cross-tenant isolation.

Use composite database constraints and indexes involving tenant_id wherever appropriate.

Consider PostgreSQL Row-Level Security as an additional defence-in-depth mechanism. Do not rely exclusively on application-level filtering.

## 4.3 Tenant Registration

Public SaaS onboarding should support:

1. Organization registration.
2. Organization name.
3. Organization email.
4. Contact person.
5. Contact number.
6. Organization-specific identifier/slug.
7. Password creation.
8. Email verification.
9. Tenant provisioning.
10. Initial Tenant Administrator creation.

The initial administrator must belong to the newly created tenant.

Tenant provisioning and administrator creation must happen transactionally.

Do not allow an organization to register another organization using an existing tenant slug.

## 4.4 Platform Administration

The Vrevium Platform Administrator must be separate from tenant administrators.

Platform Administrator capabilities:

- View registered tenants.
- View tenant status.
- Activate tenants.
- Suspend tenants.
- View basic platform statistics.
- Manage basic platform configuration.

Platform administrators must not automatically receive access to tenant employee records.

Sensitive tenant access must never be provided through unrestricted platform administrator permissions.

---

# 5. AUTHENTICATION AND ROLE MANAGEMENT

## 5.1 Authentication

Implement:

- Email and password login.
- Secure password hashing using BCrypt or Argon2.
- JWT access tokens.
- Refresh token rotation.
- Logout and refresh-token revocation.
- Email verification.
- Password reset.
- Login failure handling.
- Account activation and suspension.

Use secure, HttpOnly, Secure and appropriate SameSite cookie settings for refresh tokens where the deployment architecture permits.

Never store plaintext passwords or refresh tokens.

## 5.2 Initial User Roles

### Platform Level

- PLATFORM_ADMIN

### Tenant Level

- TENANT_ADMIN
- HR_ADMIN
- MANAGER
- EMPLOYEE

## 5.3 Role Permissions

PLATFORM_ADMIN:
- Platform-level administration.
- Tenant lifecycle management.

TENANT_ADMIN:
- Manage organization settings.
- Manage users and HR administrators.
- Access all permitted tenant HR modules.

HR_ADMIN:
- Manage employees.
- Manage departments and designations.
- Manage attendance.
- Manage leave policies.
- Manage shifts.

MANAGER:
- View authorized team members.
- Approve or reject assigned leave requests.
- Review team attendance.

EMPLOYEE:
- View own profile.
- View own attendance.
- Apply for leave.
- View leave balances.
- View assigned shift.

Implement permission checks on the backend. Hiding buttons in React is not authorization.

---

# 6. ORGANIZATION MANAGEMENT

Each tenant must be able to configure its organization.

## 6.1 Organization Profile

Fields:

- Organization name.
- Legal name.
- Organization logo.
- Business email.
- Contact number.
- Website.
- Address.
- State.
- City.
- PIN code.
- Country.
- Time zone.
- Date format.
- Financial year start.
- Default working days.

India must be the default country.

Default time zone:
Asia/Kolkata.

## 6.2 Organizational Structure

Support:

- Departments.
- Designations.
- Reporting managers.
- Employment types.
- Employment statuses.
- Branches / Work Locations.

These should be simple master-data modules.

Avoid building complicated organizational hierarchy engines in the first release.

---

# 7. CORE HR MODULE

## 7.1 Employee Management

This is the primary HR module.

HR administrators must be able to:

- Create employees.
- Edit employee information.
- View employee profiles.
- Search employees.
- Filter employees.
- Activate employees.
- Deactivate employees.
- Manage employee departments.
- Assign designations.
- Assign managers.
- Assign work locations.
- Assign joining dates.
- Manage employee documents metadata.

## 7.2 Employee Information

### Personal Information

- First name.
- Middle name.
- Last name.
- Date of birth.
- Gender (optional where appropriate).
- Personal email.
- Contact number.
- Address.
- Emergency contact.

### Employment Information

- Employee code.
- Official email.
- Date of joining.
- Department.
- Designation.
- Reporting manager.
- Employment type.
- Work location.
- Employment status.

### Additional Information

- Qualification (optional).
- Work experience (optional).
- Profile photograph (optional).

Collect only information necessary for the product's stated HR purposes.

Aadhaar, PAN, bank information and other highly sensitive identifiers are outside the initial scope.

## 7.3 Employee Status

- ACTIVE
- INACTIVE
- ON_NOTICE
- TERMINATED

Employee deactivation must not automatically delete historical attendance, leave or audit records.

## 7.4 Employee Code

Employee codes must be unique within a tenant.

Example:

VRE-0001
VRE-0002
VRE-0003

Allow tenants to configure their employee-code prefix.

---

# 8. ATTENDANCE MANAGEMENT

## 8.1 Objective

Provide a simple and reliable attendance tracking system.

## 8.2 Attendance Features

- Employee check-in.
- Employee check-out.
- Daily attendance records.
- Attendance history.
- Monthly attendance summary.
- HR attendance correction.
- Attendance regularization requests.
- Late arrival identification.
- Early departure identification.
- Half-day identification.
- Absent-day identification.
- Holiday identification.
- Weekly-off identification.

## 8.3 Attendance Methods

Initial release:

1. Employee self-service check-in/check-out.
2. HR administrator attendance entry.
3. HR administrator attendance correction.

Do not implement biometric devices, GPS tracking or facial recognition initially.

## 8.4 Attendance Status

- PRESENT
- ABSENT
- HALF_DAY
- WEEKLY_OFF
- HOLIDAY
- ON_LEAVE
- WORK_FROM_HOME
- NOT_MARKED

## 8.5 Attendance Calculation

Attendance calculations must consider:

- Assigned shift.
- Shift start time.
- Shift end time.
- Grace period.
- Late arrival.
- Early departure.
- Total working duration.
- Break duration.
- Overnight shifts.
- Weekly offs.
- Holidays.
- Approved leave.

Use configurable tenant attendance policies.

Never hardcode a universal working-hour threshold for all organizations.

## 8.6 Attendance Regularization

Employees can request attendance corrections.

Example:

An employee forgets to check out.

The employee submits a correction request with:

- Attendance date.
- Requested check-in.
- Requested check-out.
- Reason.

HR or an authorized manager reviews the request.

Upon approval, update the attendance record while retaining the original values and audit history.

## 8.7 Attendance Locking

Implement a basic attendance period lock.

Once HR finalizes a month, ordinary employees cannot modify historical attendance.

Only authorized administrators may reopen or correct locked periods, with audit records.

---

# 9. LEAVE MANAGEMENT

## 9.1 Objective

Provide a simple leave application, balance and approval system.

## 9.2 Initial Leave Types

Support configurable leave types, such as:

- Casual Leave.
- Sick Leave.
- Earned Leave.
- Privilege Leave.
- Unpaid Leave.
- Compensatory Off.

These are examples, not universal statutory entitlements.

Each tenant must configure applicable leave categories according to its establishment, employee categories and applicable law.

## 9.3 Leave Policy Configuration

HR administrators can configure:

- Leave name.
- Leave code.
- Paid or unpaid classification.
- Annual entitlement.
- Accrual frequency.
- Carry-forward rules.
- Maximum carry-forward.
- Maximum consecutive days.
- Half-day availability.
- Applicable employee categories.
- Applicable locations.
- Effective date.
- Active/inactive status.

Avoid hardcoding leave entitlements.

## 9.4 Leave Application

Employees can:

- View leave balances.
- Apply for leave.
- Select leave type.
- Select start date.
- Select end date.
- Select full-day or half-day.
- Enter reason.
- View application status.
- Cancel eligible pending requests.

## 9.5 Leave Approval

Approval workflow:

Employee → Assigned Manager → HR (where configured).

For the initial release, support one manager approval stage and an optional HR approval stage.

Status:

- PENDING
- APPROVED
- REJECTED
- CANCELLED

## 9.6 Leave Balance

Maintain a proper leave ledger.

Example:

Opening balance: 12 days
Accrued: 2 days
Approved leave: 3 days
Available balance: 11 days

Do not calculate leave balances using only a manually edited numeric field.

Use transactional leave ledger entries.

Approved leave must affect attendance appropriately.

Prevent duplicate deductions, negative balances where prohibited, overlapping approved leave and invalid date ranges.

---

# 10. SHIFT MANAGEMENT

## 10.1 Objective

Allow organizations to define working shifts and assign them to employees.

## 10.2 Shift Configuration

Fields:

- Shift name.
- Shift code.
- Start time.
- End time.
- Break duration.
- Grace period.
- Working days.
- Weekly offs.
- Applicable location.
- Active status.

Example:

General Shift:
09:00 AM - 06:00 PM

Morning Shift:
06:00 AM - 02:00 PM

Night Shift:
10:00 PM - 06:00 AM

## 10.3 Shift Assignment

HR administrators can:

- Assign a shift to an employee.
- Change an employee's shift.
- Set shift effective dates.
- View current assignments.
- View historical assignments.

## 10.4 Shift Rules

- Support overnight shifts.
- Support effective-dated assignments.
- Validate overlapping assignments.
- Consider assigned shifts during attendance calculations.
- Respect employee work locations.
- Preserve historical shift assignments.

Shift changes must not silently rewrite previously calculated attendance.

---

# 11. DASHBOARD

## 11.1 Tenant Admin Dashboard

Display:

- Total employees.
- Active employees.
- Present today.
- Absent today.
- Employees on leave.
- Pending leave approvals.
- Attendance summary.
- Upcoming holidays.
- Recent HR activities.

## 11.2 Employee Dashboard

Display:

- Employee profile summary.
- Today's shift.
- Check-in/check-out status.
- Monthly attendance.
- Leave balances.
- Pending leave requests.
- Recent leave history.

## 11.3 Manager Dashboard

Display:

- Team size.
- Team attendance.
- Pending approvals.
- Team leave calendar.
- Assigned team members.

All dashboard statistics must be tenant-scoped and permission-aware.

---

# 12. INDIAN MARKET REQUIREMENTS

Vrevium HRIS is intended for the Indian market.

Indian compliance must be considered from the initial database and policy architecture.

## 12.1 Localization

Defaults:

- Country: India.
- Currency: INR.
- Time zone: Asia/Kolkata.
- Date format: DD-MM-YYYY.
- Week start: Monday (configurable).
- Language: English initially.

Support Indian mobile number validation, PIN codes and Indian state/UT master data.

## 12.2 Working Hours and Attendance

Provide configurable controls for:

- Daily working schedules.
- Weekly working days.
- Weekly rest days.
- Overtime identification.
- Night shifts.
- Rest intervals.
- Attendance records.
- Holiday calendars.
- Work location.

Do not treat a generic default shift as legally compliant for every Indian establishment.

## 12.3 Leave and Holidays

Support state-specific and establishment-specific holiday calendars.

Allow separate holiday configurations for branches.

Provide configurable leave entitlements, carry-forward, accrual and eligibility.

Do not assume every organization or employee category has identical leave entitlements.

## 12.4 Indian Labour Compliance

The platform must be designed with the four Indian Labour Codes in mind:

1. Code on Wages, 2019.
2. Industrial Relations Code, 2020.
3. Code on Social Security, 2020.
4. Occupational Safety, Health and Working Conditions Code, 2020.

The Codes came into effect on 21 November 2025. Central Rules were notified on 8 May 2026, while relevant state-level rules and transition requirements must also be considered.

The application must therefore use configurable rules based on:

- State/UT.
- Establishment type.
- Employee category.
- Applicable working conditions.
- Effective date.
- Applicable exemptions.

The initial release is an HR operations system, not a statutory compliance certification engine.

Before production use, validate policy configurations against the applicable central and state rules with qualified Indian labour-law professionals.

## 12.5 Data Protection

Design the platform with the Digital Personal Data Protection Act, 2023 and applicable DPDP Rules, 2025 in mind.

Implement:

- Purpose-based personal data collection.
- Appropriate notices.
- Access restrictions.
- Data accuracy controls.
- Secure storage.
- Data retention configuration.
- Audit trails.
- Data export capability.
- Secure deletion workflows where legally permissible.
- Personal data breach response procedures.

Do not assume that a privacy policy alone establishes compliance.

---

# 13. DATABASE DESIGN

Use PostgreSQL with Flyway migrations.

All tables must have proper primary keys, foreign keys, indexes and constraints.

Use UUID primary keys for major business entities.

Use TIMESTAMPTZ for audit timestamps and carefully distinguish date-only fields from timestamps.

## 13.1 Platform Tables

- platform_users
- tenants
- tenant_subscriptions
- tenant_settings

## 13.2 Authentication Tables

- users
- roles
- permissions
- user_roles
- role_permissions
- refresh_tokens
- email_verification_tokens
- password_reset_tokens

## 13.3 Organization Tables

- organizations
- branches
- departments
- designations
- employment_types
- work_locations

## 13.4 Core HR Tables

- employees
- employee_addresses
- employee_contacts
- employee_documents

## 13.5 Attendance Tables

- attendance_records
- attendance_regularization_requests
- attendance_policies
- attendance_period_locks

## 13.6 Leave Tables

- leave_types
- leave_policies
- leave_balances
- leave_ledger
- leave_requests
- leave_approvals

## 13.7 Shift Tables

- shifts
- shift_assignments
- shift_working_days

## 13.8 Common Tables

- holidays
- audit_logs
- notifications

## 13.9 Database Standards

Every tenant-owned table must have tenant_id.

Important constraints:

- Unique tenant slug.
- Unique employee code per tenant.
- Unique employee official email per tenant, where applicable.
- Unique attendance record per employee per attendance date.
- Valid foreign key relationships.
- Valid leave date ranges.
- Valid shift assignment periods.
- Non-negative balances where policy requires them.

Use composite foreign keys where necessary to prevent references between records belonging to different tenants.

Never allow tenant data isolation to depend solely on frontend filtering.

---

# 14. BACKEND PROJECT STRUCTURE

Recommended structure:

backend/
  src/
    main/
      java/
        com/
          vrevium/
            HRIS/
              VreviumHRISApplication.java

              config/
              common/
              security/
              exception/

              platform/
              auth/
              tenant/
              organization/
              corehr/
              attendance/
              leave/
              shift/
              audit/

      resources/
        application.yml
        application-dev.yml
        db/
          migration/

    test/
      java/
        com/
          vrevium/
            HRIS/

  pom.xml

Each module should use a consistent internal structure:

module/
  controller/
  service/
  repository/
  entity/
  dto/
  mapper/
  validation/

Keep controllers thin.

Business logic belongs in service classes.

Use DTOs for API requests and responses.

Never expose JPA entities directly through public APIs.

---

# 15. FRONTEND PROJECT STRUCTURE

frontend/
  src/
    app/
    assets/
    components/
    layouts/
    routes/
    services/
    hooks/
    utils/
    types/

    modules/
      auth/
      dashboard/
      organization/
      employees/
      attendance/
      leave/
      shifts/
      settings/

    styles/

  public/
  package.json
  vite.config.ts
  tsconfig.json

## Frontend Standards

- TypeScript strict mode.
- Reusable UI components.
- Responsive layouts.
- Centralized API client.
- Centralized error handling.
- Protected routes.
- Permission-based navigation.
- Form validation.
- Loading states.
- Empty states.
- Error states.
- Confirmation before destructive actions.

Build a clean and professional SaaS dashboard.

Avoid unnecessary animations and complicated UI interactions.

---

# 16. REST API DESIGN

Base path:

/api/v1

## Authentication

POST /api/v1/auth/register

POST /api/v1/auth/login

POST /api/v1/auth/refresh

POST /api/v1/auth/logout

POST /api/v1/auth/verify-email

POST /api/v1/auth/forgot-password

POST /api/v1/auth/reset-password

## Tenant

GET /api/v1/tenant/profile

PUT /api/v1/tenant/profile

GET /api/v1/tenant/settings

PUT /api/v1/tenant/settings

## Organization

GET /api/v1/departments

POST /api/v1/departments

GET /api/v1/designations

POST /api/v1/designations

GET /api/v1/branches

POST /api/v1/branches

## Employees

GET /api/v1/employees

POST /api/v1/employees

GET /api/v1/employees/{id}

PUT /api/v1/employees/{id}

PATCH /api/v1/employees/{id}/status

## Attendance

POST /api/v1/attendance/check-in

POST /api/v1/attendance/check-out

GET /api/v1/attendance/me

GET /api/v1/attendance

POST /api/v1/attendance/regularization

GET /api/v1/attendance/summary

## Leave

GET /api/v1/leave/types

POST /api/v1/leave/requests

GET /api/v1/leave/requests

GET /api/v1/leave/balances

POST /api/v1/leave/requests/{id}/approve

POST /api/v1/leave/requests/{id}/reject

POST /api/v1/leave/requests/{id}/cancel

## Shifts

GET /api/v1/shifts

POST /api/v1/shifts

PUT /api/v1/shifts/{id}

POST /api/v1/shifts/assignments

GET /api/v1/shifts/assignments

These endpoints are the initial API contract proposal. Final request and response schemas must be documented through OpenAPI.

Use pagination, filtering and sorting for collection endpoints.

Use consistent HTTP status codes and structured error responses.

---

# 17. SECURITY REQUIREMENTS

Security is mandatory from the first development phase.

Implement:

1. Secure password hashing.
2. JWT validation.
3. Refresh token rotation.
4. Role-based authorization.
5. Tenant-level data isolation.
6. Input validation.
7. SQL injection protection.
8. CORS restrictions.
9. Rate limiting for authentication endpoints.
10. Secure error handling.
11. Audit logging.
12. Secure session management.
13. Secrets outside source control.
14. Database least-privilege access.
15. Secure production HTTPS configuration.

Never trust tenant_id, role_id, user_id or employee_id provided by the frontend without validating them against the authenticated identity and authorized context.

Avoid logging passwords, tokens, personal identifiers or sensitive employee data.

---

# 18. AUDIT LOGGING

Important actions must be recorded.

Examples:

- Tenant created.
- User created.
- Employee created.
- Employee updated.
- Employee deactivated.
- Attendance corrected.
- Leave approved.
- Leave rejected.
- Shift assigned.
- Organization settings changed.
- Role or permission changed.

Audit fields:

- id
- tenant_id (nullable for platform events)
- actor_user_id
- action
- entity_type
- entity_id
- timestamp
- request/correlation ID
- safe metadata

Audit history must not be editable through ordinary tenant interfaces.

Avoid storing unnecessary sensitive data in audit metadata.

---

# 19. DOCKER DATABASE CONFIGURATION

Use Docker Compose for PostgreSQL only.

Example docker-compose.yml:

services:
  postgres:
    image: postgres:17
    container_name: vrevium-HRIS-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: vrevium_HRIS
      POSTGRES_USER: vrevium_app
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - vrevium_postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U vrevium_app -d vrevium_HRIS"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  vrevium_postgres_data:

Keep database credentials in a local .env file.

Never commit .env files.

Pin and update PostgreSQL image versions through a controlled upgrade process.

The application backend and frontend will run outside Docker during initial development.

Production infrastructure can be evaluated separately without changing the initial architecture.

---

# 20. ENVIRONMENT CONFIGURATION

## Backend

Example application-dev.yml configuration:

spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/vrevium_HRIS
    username: ${DB_USERNAME}
    password: ${DB_PASSWORD}

  jpa:
    hibernate:
      ddl-auto: validate
    open-in-view: false

  flyway:
    enabled: true

server:
  port: 8080

Never use Hibernate schema auto-update in production.

Use Flyway for all database schema changes.

## Frontend

VITE_API_BASE_URL=http://localhost:8080/api/v1

Frontend environment variables must never contain database passwords, JWT signing secrets or other backend secrets.

---

# 21. DEVELOPMENT ROADMAP

Development must follow the sequence below.

Do not develop all modules simultaneously.

## Phase 1 — Project Foundation

Deliverables:

- Git repository.
- React/Vite frontend.
- Spring Boot backend.
- PostgreSQL Docker configuration.
- Database connection.
- Flyway integration.
- Health check API.
- Basic frontend layout.
- Global exception handling.
- Initial project documentation.

Acceptance criteria:

- Frontend runs successfully.
- Backend starts successfully.
- PostgreSQL is accessible.
- Database migrations execute.
- Backend health endpoint responds.
- No unnecessary business modules are introduced.

## Phase 2 — SaaS Multi-Tenant Foundation

Deliverables:

- Tenant registration.
- Tenant provisioning.
- Tenant database model.
- Tenant administrator creation.
- Tenant context resolution.
- Tenant isolation.
- Platform administrator.
- Tenant status management.

Acceptance criteria:

- Multiple organizations can register.
- Each organization gets its own tenant.
- Tenant users cannot access another tenant.
- Platform administrator cannot access tenant records without explicitly authorized functionality.
- Cross-tenant isolation tests pass.

## Phase 3 — Authentication and Authorization

Deliverables:

- Login.
- Logout.
- JWT access tokens.
- Refresh token rotation.
- Password hashing.
- Role management.
- Permission checks.
- Email verification.
- Password recovery.

Acceptance criteria:

- Unauthorized requests are rejected.
- Expired tokens are handled.
- Revoked refresh tokens cannot be reused.
- Roles are enforced on backend endpoints.
- Tenant context is securely resolved.

## Phase 4 — Organization and Core HR

Deliverables:

- Organization profile.
- Departments.
- Designations.
- Branches.
- Work locations.
- Employee creation.
- Employee profile.
- Employee listing.
- Employee search.
- Employee status management.
- Reporting managers.

Acceptance criteria:

- HR can manage employees.
- Employee codes are unique per tenant.
- Employee records are isolated.
- Employee history is retained.
- Role permissions work correctly.

## Phase 5 — Shift Management

Deliverables:

- Shift creation.
- Shift configuration.
- Working days.
- Weekly offs.
- Grace period.
- Break duration.
- Shift assignment.
- Effective-date management.
- Overnight shift support.

Acceptance criteria:

- HR can create shifts.
- Employees can receive shifts.
- Historical assignments are preserved.
- Invalid overlapping assignments are rejected.
- Attendance can identify the correct assigned shift.

## Phase 6 — Attendance Management

Deliverables:

- Check-in.
- Check-out.
- Attendance records.
- Attendance history.
- Monthly summary.
- Late arrival.
- Early departure.
- Attendance correction.
- Regularization requests.
- Attendance period locking.

Acceptance criteria:

- Duplicate check-ins are prevented.
- Invalid check-outs are prevented.
- Working duration is correctly calculated.
- Overnight shifts are supported.
- Attendance correction requires authorization.
- Historical records are retained.
- Attendance calculations respect tenant policies.

## Phase 7 — Leave Management

Deliverables:

- Leave types.
- Leave policies.
- Leave entitlement.
- Leave balances.
- Leave ledger.
- Leave application.
- Leave approval.
- Leave rejection.
- Leave cancellation.
- Leave history.
- Holiday calendar.

Acceptance criteria:

- Employees can apply for leave.
- Managers can approve assigned requests.
- Leave balances update transactionally.
- Duplicate deductions are prevented.
- Overlapping approved leave is prevented.
- Approved leave is reflected in attendance.
- Policy changes do not silently rewrite historical transactions.

## Phase 8 — Dashboards and Final Integration

Deliverables:

- Tenant admin dashboard.
- HR dashboard.
- Manager dashboard.
- Employee dashboard.
- Attendance summaries.
- Leave summaries.
- Pending approvals.
- Upcoming holidays.
- Recent activity.

Acceptance criteria:

- All dashboard statistics are tenant-scoped.
- Data respects role permissions.
- All modules work together.
- Dashboard data is accurate.
- Responsive UI is functional.

## Phase 9 — Security and Production Readiness

Deliverables:

- Security testing.
- Tenant isolation testing.
- API validation.
- Database backup procedures.
- Logging.
- Monitoring.
- Production environment configuration.
- Deployment documentation.
- Recovery procedures.

Acceptance criteria:

- No known critical or high-severity security vulnerabilities remain unresolved.
- Tenant isolation tests pass.
- Database recovery is verified.
- Production secrets are protected.
- Application health monitoring works.
- All essential workflows pass end-to-end tests.

---

# 22. TESTING STRATEGY

## Backend

Use:

- JUnit 5.
- Mockito.
- Spring Boot Test.
- Testcontainers.

Test:

- Service logic.
- Repository queries.
- Authentication.
- Authorization.
- Tenant isolation.
- Employee CRUD.
- Attendance calculations.
- Overnight shifts.
- Leave calculations.
- Leave approvals.
- Shift assignment.
- Audit logging.

## Frontend

Use:

- Vitest.
- React Testing Library.

Test:

- Login.
- Route protection.
- Employee forms.
- Attendance screens.
- Leave application.
- Leave approval.
- Role-based navigation.
- API error handling.

## End-to-End

Use Playwright.

Critical user journeys:

1. Register a new tenant.
2. Verify tenant administrator login.
3. Create departments.
4. Create designations.
5. Add employees.
6. Configure shifts.
7. Assign shifts.
8. Mark attendance.
9. Apply for leave.
10. Approve leave.
11. Verify attendance and leave summaries.
12. Verify that another tenant cannot access the records.

---

# 23. INITIAL REPOSITORY STRUCTURE

vrevium-HRIS/
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
│
├── backend/
│   ├── src/
│   └── pom.xml
│
├── database/
│   ├── docker-compose.yml
│   └── README.md
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── API_DESIGN.md
│   └── SECURITY.md
│
├── .gitignore
├── .env.example
└── README.md

The root README.md must remain the primary project specification.

Supporting documents should contain implementation details only when they become necessary. Do not create duplicate or conflicting product specifications.

---

# 24. DEVELOPMENT RULES

Every development task must follow these rules.

1. Follow this README as the primary development specification.
2. Do not introduce features outside the agreed initial scope.
3. Do not introduce microservices.
4. Do not add payroll.
5. Do not add unnecessary dependencies.
6. Do not hardcode tenant-specific business rules.
7. Do not hardcode Indian leave entitlements or statutory thresholds.
8. Do not trust tenant identifiers supplied by clients.
9. Do not expose database entities directly through APIs.
10. Use DTOs and validation.
11. Use database migrations.
12. Write tests for business-critical logic.
13. Maintain tenant isolation across every module.
14. Preserve historical attendance and leave records.
15. Use transactions for sensitive multi-step operations.
16. Handle errors consistently.
17. Document important architecture decisions.
18. Keep the application easy to maintain.
19. Never store secrets in Git.
20. Do not claim a feature is complete without validation.

## Git Development Rules

- Use feature branches.
- Keep commits focused.
- Never push directly to the main branch.
- Review changes before committing.
- Run relevant tests before merging.
- Never remove existing functionality without approval.

---

# 25. INITIAL RELEASE DEFINITION

The first production-ready version of Vrevium HRIS will be considered complete when the following capabilities work together:

### Platform

- SaaS tenant registration.
- Secure authentication.
- Role-based authorization.
- Tenant isolation.
- Organization settings.

### Core HR

- Department management.
- Designation management.
- Employee management.
- Employee profiles.
- Reporting manager assignment.

### Attendance

- Check-in and check-out.
- Attendance history.
- Monthly attendance summary.
- Attendance correction.

### Leave

- Leave policies.
- Leave application.
- Leave approval.
- Leave balances.
- Leave history.

### Shifts

- Shift creation.
- Shift assignment.
- Working days.
- Weekly offs.
- Overnight shift support.

### Security

- Secure authentication.
- Tenant data isolation.
- Audit logging.
- Input validation.
- Database security.
- Automated testing.

**The first release must do these things reliably before additional modules are considered.**

---

# 26. FINAL ARCHITECTURAL DECISION

Vrevium HRIS will follow the following fixed initial architecture:

| Layer | Technology |
|---|---|
| Frontend | React 18+ |
| Language | TypeScript |
| Build | Vite |
| Node Runtime | Node.js 22 |
| Backend | Java 21 |
| Framework | Spring Boot |
| API | REST |
| Security | Spring Security + JWT |
| Database | PostgreSQL |
| Database ORM | Hibernate / Spring Data JPA |
| Migration | Flyway |
| Infrastructure | Docker for PostgreSQL only |
| Architecture | Modular Monolith |
| Tenant Strategy | Shared Database / Shared Schema |
| Market | India |
| Product | Multi-Tenant SaaS HRIS |

**Product identity: Vrevium HRIS**

**Primary objective: Build a simple, secure, reliable and scalable HR management platform for Indian businesses.**

No unnecessary complexity. No premature enterprise features. No scope expansion without a clear business requirement.

---

## Deployment and Operations

- [Deployment guide](docs/DEPLOYMENT.md)
- [Operations runbook](docs/OPERATIONS.md)

---

# 27. CURRENT STATE & GAP ANALYSIS (TENANT ADMIN FOCUS)

**Audit date:** 2026-12-13  
**Auditor role:** Lead System Architect / QA Analyst  
**Scope:** Tenant Admin persona only (`asha.rao@vrevium.org`, tenant `vrevium-demo`)  
**Method:** live stack (PostgreSQL 17, Spring Boot on `:8080`, Vite/React on `:5173`), full sidebar route crawl in Chromium (37 routes), direct API probes with a real JWT, and SQL verification of the seeded tenant  
**Evidence:** detection screenshots in [`docs/assets/tenant-admin-audit/`](docs/assets/tenant-admin-audit/)

> This section reports observations. It contains **no code changes**. Existing PRD sections 1–26 are unchanged.

## 27.1 Executive summary

The Tenant Admin module is **structurally complete and stable to navigate**: all 37 sidebar destinations load without a crash, empty state, or unhandled React error, and the 25-employee organization renders correctly everywhere it is used (directory, org chart, org structure, teams, dashboards). Master-data CRUD, employee create/edit/delete, shift assignment, holiday creation, manual attendance entry and attendance correction all work end to end.

The two **core approval loops are not usable by the Tenant Admin**, however. A tenant administrator can see every pending leave request and is shown an **Approve** button, but the API rejects the action with `403 LEAVE_STAGE_NOT_ASSIGNED` because the request is at a manager stage. Regularization approval fails with `400` when the request supplies only a check-in time. In addition, the seeded demo has **no pending leave, almost no attendance history, and no holidays**, so the dashboard trend chart, monthly summary and “upcoming holidays” tile are empty or misleading. These four items are the difference between “demo tenant exists” and “demo tenant demonstrates the product”.

Separately, the earlier findings on authentication (duplicate admin email across tenants, unverified email login) remain open and apply to this tenant: all 25 seeded users are stored with `email_verified = false` and receive full sessions.

**Readiness verdict:** the Tenant Admin surface is **demo-ready for browse and master-data stories**, and **not demo-ready for approval and analytics stories** until the P0 items below are closed.

## 27.2 Demo environment status

### 27.2.1 Seeded tenant (verified in PostgreSQL and through the API)

| Entity | Expected | Actual | Status |
|---|---:|---:|---|
| Employees (active) | 25 | 25 | Pass |
| Departments | 5 | 5 (`EXEC`, `HR`, `ENG`, `SALES`, `MKT`) | Pass |
| Designations | 10 | 10 (`CEO` … `MS`) | Pass |
| Teams | 5 | 5 (`EXEC-CORE`, `HR-CORE`, `ENG-CORE`, `SALES-CORE`, `MKT-CORE`) | Pass |
| Tenant users with roles | 25 | 25 (`TENANT_ADMIN` 1, `HR_ADMIN` 1, `MANAGER` 3, `EMPLOYEE` 20) | Pass |
| Shift | 1 (`General Shift`, 09:00–18:00, Mon–Fri) | 1 | Pass |
| Shift assignments | 25 | 25 | Pass |
| Leave balances | 200 (25 × 8 types) | 200 | Pass |
| Holidays (seeded) | — | **0** | Gap |
| Attendance records (seeded) | — | **3** | Gap |
| Leave requests (seeded) | at least 1 pending | **1 approved, 0 pending** | Gap |
| Email-verified users | 25 | **0** | Gap |

### 27.2.2 Hierarchy (org chart and database agree)

| Level | Employee | Reports |
|---|---|---|
| 1 | **Asha Rao** `VRE-0001` — CEO, Executive | — (no reporting manager) |
| 2 | Priya Sharma `VRE-0002` — HR Manager | Asha |
| 3 | Rahul Verma `VRE-0003`, Neha Gupta `VRE-0004` | Priya |
| 2 | Rohan Desai `VRE-0005` — Engineering Manager | Asha |
| 3 | 8 employees `VRE-0006` … `VRE-0013` | Rohan |
| 2 | Vikram Singh `VRE-0014` — Sales Manager | Asha |
| 3 | 5 employees `VRE-0015` … `VRE-0019` | Vikram |
| 2 | Sneha Patel `VRE-0020` — Marketing Manager | Asha |
| 3 | 5 employees `VRE-0021` … `VRE-0025` | Sneha |

The chart, `/org/chart` API and database all agree: 1 root, 4 direct reports, 20 third-level employees, no cycles, no orphan managers. RLS is enforced (`ENABLE` + `FORCE`) on `emp_employees` and `org_departments`.

### 27.2.3 Changes made to demo data during this audit (for transparency)

| Change | Detail | Kept? |
|---|---|---|
| Approved one leave request | Rahul Verma `VRE-0003`, 21–22 Dec 2026, approved as Priya Sharma (manager stage). Balance Casual 12 → 8, attendance `ON_LEAVE` created for both days | Kept as approval-loop evidence |
| Created one pending leave request | Kavya Nair `VRE-0007`, 28–29 Dec 2026, reason “Family function in Bengaluru” | **Kept** — gives the demo one pending approval |
| Cancelled one earlier pending request | Kavya Nair, 24 Dec 2026 (audit test) | Cancelled |
| Manual attendance | Arjun Mehta `VRE-0006`, 10 Dec 2026, `PRESENT` 09:02–18:05, then corrected with reason (history has `HR_ENTRY` + `HR_CORRECTION`) | Kept |
| Temp master data | Department `AUDIT`, designation `AUDE`, branch `TMPB`, work location `TMPW`, employee `VRE-9026` | Deleted |
| Temp holidays | `Audit Diwali Holiday` (08-11-2026), `Christmas Audit` (25-12-2026) | Deleted |

## 27.3 What was verified working

| Area | Check | Result |
|---|---|---|
| Navigation | 37 Tenant Admin routes opened in Chromium | All render a page; 0 React page errors |
| Dashboard | `/dashboard/admin` | 25 total / 25 active / 5 departments / 10 leave types / 1 shift; pending tile and quick links resolve |
| Org chart | CEO at top, 4 managers, 20 staff | Correct |
| Departments / Designations / Branches / Work locations | Create → update → delete via API and UI | 201 / 200 / 204 |
| Employee directory | 25 rows, 10 per page, search `Rao` = 2, department filter `ENG` = 9 | Correct |
| Employee profile | CEO reporting manager empty; `VRE-0006` shows Rohan Desai; 9 tabs render | Correct |
| Employee create | Empty submit shows inline field errors (no toast); full create returns 201; duplicate code returns `409 CODE_ALREADY_EXISTS` | Correct |
| Employee edit | Prefilled form saves and returns to profile; audit row written | Correct |
| Shift assignment | `POST /employees/{id}/shift-assignments` assigns `GEN` from 01-12-2026 | Correct |
| Leave apply | Employee apply returns 201 `PENDING` | Correct |
| Leave approval by manager | Priya approves Rahul’s request: status `APPROVED`, remarks ignored, balance 12 → 8, `ON_LEAVE` attendance for 21–22 Dec | Correct (except remarks) |
| Holiday create | UI form saves, toast “Holiday created.”, row appears, `/dashboard/admin.upcomingHolidays` returns it | Correct |
| Attendance manual entry | 201, `HR_MANUAL` source, status `PRESENT`; duplicate date returns `409` | Correct (shift not linked) |
| Attendance correction | 200 with `changeReason`; history shows `HR_ENTRY` then `HR_CORRECTION` | Correct |
| Leave policy entitlement | `PUT /leave/policies/{id}` 10 → 11 → 10 days | Correct |
| Roles & Permissions | 4 built-in roles: 85 / 80 / 41 / 20 permissions, 1 / 1 / 3 / 20 members | Correct |
| Audit log | Captures this audit’s creates, deletes, updates and approvals | Correct (actor naming gap) |

## 27.4 Discovered gaps and bugs

Legend — **Broken**: API error or dead action. **Missing UI**: API exists but no screen. **Missing backend**: screen expects data the API does not provide. **UX/Polish**: works but confuses. Severity: **High**, **Med**, **Low**; two items carry the earlier **Critical** security rating.

### 27.4.1 Broken behaviour

| ID | Sev | Area | Screen / API | Expected (PRD) | Actual | Recommended plan |
|---|---|---|---|---|---|---|
| TA-01 | **High** | Leave / approvals | Leave Approvals → Approve; `POST /leave/requests/{id}/approve` | §5.3 Tenant Admin has access to all tenant HR modules; §9.5 Employee → Manager → HR | Admin sees the request and an **Approve** button, then gets `403 LEAVE_STAGE_NOT_ASSIGNED` (“You are not an approver for the current leave approval stage”). Only the reporting manager can act. | Add an explicit admin override: `TENANT_ADMIN`/`HR_ADMIN` may approve/reject any open stage, recorded as `action=OVERRIDE` with actor, stage and remarks. Keep the self-approval guard. Add an integration test for admin approval of a manager-stage request. |
| TA-02 | **High** | Attendance / regularization | Regularization Review → Approve; `POST /attendance/regularization/{id}/approve` | §8.6 HR reviews a correction and approves it | `400 VALIDATION_ERROR “Check-out time must be after check-in time”` when the request supplies only a check-in (the existing record’s check-out is kept, so the merged pair is invalid). | Define merge semantics for partial regularization: missing requested time falls back to the existing record, and when both exist validate order before the mutation. Cover check-in-only, check-out-only and both-times cases. |
| TA-03 | **Med** | Org / master data | Branches → Delete; `DELETE /org/branches/{id}` | §6.2 master data must stay consistent | Delete returns `204` while child work locations remain active with a dangling `branch_id` (verified with `TMPB` → `TMPW`). Departments, teams and cost centers already guard children. | Add the same child guard (`referenceGuard` / count active work locations) before soft delete, and return `409` with an actionable message. |
| TA-04 | **Med** | Attendance | Attendance Records → manual entry; `POST /attendance` | §8.5 calculations must consider the assigned shift | Created record has `shiftId`, `shiftCode`, `shiftName` = `null` although the employee has `GEN` assigned; only the default policy window is applied. | Resolve the effective shift assignment for the attendance date in manual entry and correction, and persist the same shift snapshot as self-service punches. |
| TA-05 | **Med** | Attendance / summary | `GET /attendance/summary?from=…&to=…`; My Attendance monthly card | §8.2 monthly attendance summary | For 01–31 Dec: `totalDays=31` but components only account for 13 days (`expectedWorkingDays=9`, `weeklyOffDays=4`); approved leave on 21–22 Dec is **not** counted (`onLeaveDays=0`). | Cap `totalDays` at the accounted window, or count approved future leave as on-leave so the response is internally consistent. Add a July-style full-range test. |
| TA-06 | **Med** | Leave / audit | Approve / Reject with remarks | §9.5 review remarks; §18 audit trail | Remarks typed in “Review remarks” are stored as `null` on both the approval row and the request, for stage and final approval. | Thread `reviewRemarks` through the final-approval path; assert in the workflow test that remarks persist. |
| TA-07 | **High** | Demo data | Leave Approvals, dashboard pending tile | A demo must show the approval loop | Seed has **1 approved request and 0 pending**, so “Pending leave approvals” is 0 and the page is empty on a clean database. | Seed 3 pending requests (one per manager) with different leave types and dates; keep one needing HR final approval to demo the two-stage flow. |
| TA-08 | **High** | Demo data | Dashboard trend chart, My Attendance, summaries | §11.1 attendance summary and trend | Seed has **3 attendance records** for 25 employees. The 7-day trend is 100 % “not marked”; present/absent/on-leave are all 0; monthly summaries show 9 not-marked days and 0 worked minutes. | Seed the last 10 working days for all 25 employees: mostly present, some late, 1 half-day, 1 absent, 1 on-leave, 1 WFH. This also exercises late/early-departure counters. |
| TA-09 | **High** | Demo data | Holidays, “Upcoming holidays · next 30 days” | §8.2 holiday identification; §12.3 Indian holiday calendar | **0 holidays seeded.** The page is empty and the dashboard tile says “No holidays scheduled in the next 30 days”. Adding one via the UI works and immediately appears on the dashboard. | Seed 2026–2027 holidays (Diwali, Christmas, New Year, Republic Day, Holi, Independence Day) globally and one location-specific holiday. |
| TA-10 | **Med** | Demo data | Employee profile, org chart chronology | §7.2 employment information | CEO `VRE-0001` `date_of_joining = 2026-12-13`; all 24 reports joined 2026-11-14 … 2026-12-07. The CEO joined after every subordinate. | Derive dates relative to a single anchor (CEO earliest, managers next, staff after) and keep them in the past. |
| TA-11 | **Med** | Demo data | Employee profiles | Realistic directory | All 24 seeded employees share DOB `1990-01-01`, gender `FEMALE`, qualification `B.Tech / M.Tech`, experience `3.0`. Male employees display as Female. | Add per-employee demographics to the employee spec and stop defaulting gender. |
| TA-12 | **Critical** | Security / IAM | Registration, login | §4.3 tenant registration; §5.1 authentication | Duplicate tenant-admin email across tenants still succeeds and locks the second admin out (`AUD-01`, open). This audit’s tenant is unaffected because its email is unique. | Implement global uniqueness (or tenant-scoped login) as previously planned; add the duplicate-email test. |
| TA-13 | **High** | Security / auth | Login | §4.3 item 8 email verification | All 25 seeded users have `email_verified = false` yet receive full sessions; verification is advisory (`AUD-02`, open). | Enforce verification (or issue a restricted session). Mark demo users verified inside the demo provisioning transaction. |

### 27.4.2 Missing UI

| ID | Sev | Area | Screen / API | Expected (PRD) | Actual | Recommended plan |
|---|---|---|---|---|---|---|
| TA-14 | **Med** | Employee profile | `/dashboard/employees/{id}` | Profile shows the employee’s work record (attendance, leave, documents) | Tabs are Overview, History, Shift, Education, Family, Bank, Statutory, Lifecycle, Exit. Documents live on Overview; **attendance and leave have no tab** although the APIs exist. | Add read-only Attendance and Leave tabs (reuse `/attendance?employeeId=` and `/leave/requests?employeeId=`), gated by `ATTENDANCE_READ` / `LEAVE_REQUEST_READ`. |
| TA-15 | **Med** | Holidays | `/dashboard/attendance/holidays` | “Add a holiday and see it reflected in the calendar” | Only a list + year filter; there is no month/week calendar view anywhere, so “reflected in the calendar” cannot be demonstrated. Leave apply also does not show holidays. | Add a month calendar view (holidays + weekly offs) on the Holidays page, and mark holidays in the leave date picker. |
| TA-16 | **Med** | Attendance | Attendance Records | §11.1 company attendance summary | Only a per-employee summary endpoint exists; the admin sees raw records and no company-wide Present / Absent / Half-day / On-leave totals for a month. | Add a summary strip or tab on Attendance Records (present, absent, half-day, on-leave, not-marked, late) for the selected month. |
| TA-17 | **Low** | Audit log | `/dashboard/audit-log` | §18 readable audit trail | “Actor” shows `USER` plus the raw `actor_user_id` UUID; no name or email. | Resolve actor display names server-side (or join on user) and show “System” for system actions. |
| TA-18 | **Low** | Employee profile | Overview → User account | Clear, safe account information | Panel prints “Provisioned (`fecf5414-…`)”, exposing a raw tenant user UUID. | Replace the UUID with the sign-in email and a short status line. |
| TA-19 | **Low** | Onboarding | Tenant Admin dashboard | §4.3 first-run experience | A fresh tenant lands on mostly empty cards with no next-step guidance (`AUD-04`, open). | Post-registration checklist: organization profile, branch, work location, department, designation, shift, leave balance init. Hide it once complete. |

### 27.4.3 UX and polish

| ID | Sev | Area | Screen / API | Expected (PRD) | Actual | Recommended plan |
|---|---|---|---|---|---|---|
| TA-20 | **Med** | Dashboard activity | Recent activity | §11.1 recent HR activities | Seeder writes 25 identical “Shift assigned” events, which dominate the feed (4 of the first 10 rows). Meaningful actions scroll away. | Do not emit per-employee audit events for bulk baseline work, or collapse consecutive identical events into one summary row. |
| TA-21 | **Med** | Leave approvals | Review panel | Clear approver context | The admin cannot see which stage the request is at or who must act; the panel offers Approve/Reject that will fail (TA-01). | Show “Stage 1 · Manager (Priya Sharma)” and disable actions the current user cannot perform, with an inline reason. |
| TA-22 | **Low** | Navigation | Org Structure vs Departments | Clear information architecture | “Org Structure” opens on a Departments tab that duplicates the Departments page almost exactly. | Rename to “Org Masters”, or default to Teams and keep departments under one entry. |
| TA-23 | **Low** | Session bootstrap | Every hard page load | No failed requests in the console | Each hard load fires `GET /auth/me` without an access token (`401`) before the refresh cookie restores the session; the retry then succeeds. | Bootstrap through `/auth/refresh` first, or treat the first 401 as expected and silent. |
| TA-24 | **Low** | Leave policies | `PUT /leave/policies/{id}` | Editable policy without losing links | PUT is replace-all: omitting `leaveCategoryId` clears it (`leaveCategoryName` becomes null). | Use PATCH semantics, or always round-trip the category from the edit form and validate required links. |
| TA-25 | **Low** | Leave policy UX | Leave Types | §9.3 configurable entitlements | Entitlement is not on the Leave Type screen (it is on Leave Policies). Admins look for “annual entitlement” on the wrong page. | Add a hint/link from Leave Types to the matching policy, or show entitlement inline. |

### 27.4.4 Counts and severity summary

| Severity | Count | IDs |
|---|---:|---|
| Critical | 1 | TA-12 |
| High | 6 | TA-01, TA-02, TA-07, TA-08, TA-09, TA-13 |
| Medium | 11 | TA-03, TA-04, TA-05, TA-06, TA-10, TA-11, TA-14, TA-15, TA-16, TA-20, TA-21 |
| Low | 7 | TA-17, TA-18, TA-19, TA-22, TA-23, TA-24, TA-25 |

## 27.5 Prioritized implementation plan (no code)

### P0 — Blockers for a stable demo (do first, in this order)

1. **Make Tenant Admin approvals authoritative (TA-01 / TA-21).**
   - Decide the rule: `TENANT_ADMIN` and `HR_ADMIN` may act on any open stage as an override; self-approval stays forbidden.
   - Record the override as its own approval action with actor, stage and remarks; write an audit event.
   - Show the current stage and required approver in the Leave Approvals panel; hide or disable actions the user cannot perform.
   - Acceptance: admin approves a manager-stage request; status, balance, attendance and audit all update; manager approval still works; self-approval still returns 403.
2. **Fix regularization approval for partial times (TA-02).**
   - Define merge rules for check-in only, check-out only and both.
   - Validate the merged times before applying; return a field-level error the UI can display.
   - Acceptance: the existing pending regularization for Ananya Reddy (`VRE-0009`) approves without a 400.
3. **Seed a demo-complete month (TA-07 / TA-08 / TA-09 / TA-10).**
   - 10 working days of attendance for all 25 employees, with late, half-day, absent, on-leave and WFH samples.
   - 3 pending leave requests across departments, one requiring a two-stage approval.
   - 1 pending regularization, 1 missing punch, 1 overtime entry, 1 period lock example.
   - 6–8 holidays for the next 12 months, at least one location-specific.
   - Correct joining-date chronology and remove the identical-dob/gender defaults.
   - Acceptance: dashboard trend is non-grey, summary totals reconcile, upcoming holidays show, approval lists are non-empty, and a restart does not duplicate rows.
4. **Restore session bootstrap quietness (TA-23).** Startup should not log a 401 on every page load; verify the login → refresh → protected-route path still works.

### P1 — High-value missing behaviour

1. **Attendance correctness:** link the assigned shift on manual entry/correction (TA-04); fix the summary window and future-leave accounting (TA-05); add a company-wide monthly summary (TA-16).
2. **Data integrity:** block branch deletion when active work locations exist (TA-03); thread review remarks through final approval (TA-06).
3. **Demo realism:** unique demographics per employee (TA-11); collapse or suppress baseline audit noise (TA-20).
4. **Employee profile completeness:** Attendance and Leave tabs (TA-14); holiday calendar view (TA-15).
5. **Security carry-overs:** global tenant-user email uniqueness (TA-12) and enforced email verification with a verified demo seed (TA-13).
6. **Onboarding:** post-registration checklist and next-best-action on the dashboard (TA-19).

### P2 — UX polish and edge cases

1. Audit log actor names instead of UUIDs (TA-17); remove the UUID from the user-account panel (TA-18).
2. Approval panel copy for “awaiting manager” (TA-21); clarify Leave Types vs Leave Policies (TA-25).
3. Policy update semantics (TA-24); navigation overlap between Org Structure and Departments (TA-22).
4. Empty-state copy for missing punches, overtime and period locks when no seed exists.
5. Responsive review of the org chart at 1280 px and below (the chart is a tall vertical tree).

### Suggested execution order and gates

| Phase | Contents | Gate |
|---|---|---|
| A | TA-01, TA-02, TA-06 | Backend workflow + regularization tests pass; manual admin approval verified through the UI |
| B | TA-07, TA-08, TA-09, TA-10, TA-11, TA-20 | Clean-volume seed run; dashboard, summaries and lists visually verified |
| C | TA-04, TA-05, TA-03, TA-16 | Attendance and org tests pass; summary reconciles for a full month |
| D | TA-12, TA-13, TA-19 | Auth tests pass; onboarding checklist visible on a fresh tenant |
| E | TA-14, TA-15, TA-17, TA-18, TA-21 … TA-25 | UI review against `docs/DESIGN_SYSTEM.md`; screenshot evidence |

## 27.6 Next steps after the Tenant Admin scope

Once P0 is closed, test the same tenant from the other personas. The seed already provides the accounts (shared demo password, documented in the demo seeder).

1. **Manager scope** (`rohan.desai@vrevium.org`, `vikram.singh@vrevium.org`, `sneha.patel@vrevium.org`, `priya.sharma@vrevium.org`): team-only visibility, team attendance, approval of own team only, escalation, team leave calendar, My Team counts.
2. **HR Admin scope** (`priya.sharma@vrevium.org`): parity with Tenant Admin minus tenant settings; verify every permission difference between 85 and 80 permissions is intentional.
3. **Employee scope** (`rahul.verma@vrevium.org` and others): self check-in/out, shift view, leave apply/cancel, balance ledger view, regularization request, shift swap request, profile edit restrictions.
4. **Cross-cutting checks:** timezone and date-boundary behaviour around midnight and month end, overnight shift punches, notifications for approved/rejected leave, escalation scheduler, and mobile/responsive layouts.
5. **Re-run this audit** after Phase B so the dashboard, trend, summary and holiday tiles are validated with real data, not empty states.
