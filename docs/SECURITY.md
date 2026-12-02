# Security Documentation

## Overview

Security is mandatory from the first development phase. This document outlines the security measures implemented and planned for Vrevium HRIS.

## Implemented (Phase 1)

### Password Hashing
- **Planned**: Argon2 or BCrypt for password hashing (Phase 3)
- Never store plaintext passwords

### JWT Tokens
- **Planned**: JWT access tokens with short expiry (Phase 3)
- **Planned**: Refresh token rotation with revocation (Phase 3)
- Never log tokens or refresh tokens

### Tenant Isolation
- **Implemented**: `tenant_id` derived from authenticated server-side identity only
- Never trust `tenant_id`, `role_id`, `user_id`, or `employee_id` from client
- Every query scoped to authenticated tenant
- Composite database constraints with `tenant_id`

### Input Validation
- **Implemented**: Jakarta Validation on backend DTOs
- **Implemented**: Zod validation on frontend forms
- Global exception handler for consistent error responses

### SQL Injection Protection
- **Implemented**: Spring Data JPA / Hibernate parameterized queries
- No raw SQL with string concatenation

### CORS Configuration
- **Planned**: Restricted to known frontend origins (Phase 3+)
- Development allows localhost

### Secrets Management
- **Implemented**: `.env` files for local development (not committed)
- **Implemented**: Environment variables for production
- Database passwords, JWT secrets never in source control

### HTTPS
- **Planned**: HTTPS enforced in production (Phase 9)
- Development uses HTTP

### Audit Logging
- **Planned**: Comprehensive audit trail (Phase 2+)
- Important actions recorded: tenant created, user created, employee created, etc.
- Audit fields: id, tenant_id (nullable), actor_user_id, action, entity_type, entity_id, timestamp, correlation_id, safe_metadata
- Audit history not editable through tenant interfaces

### Error Handling
- **Implemented**: Structured error responses without sensitive data
- No stack traces in production responses
- Correlation IDs for debugging

## Planned (Future Phases)

### Phase 3: Authentication & Authorization
- Email/password login with BCrypt/Argon2
- JWT access tokens (15-30 min expiry)
- Refresh token rotation with secure storage
- Role-based access control (RBAC)
- Permission checks on all backend endpoints
- Email verification flow
- Password reset flow
- Login failure handling (rate limiting, account lockout)

### Phase 9: Production Hardening
- Security testing (OWASP Top 10)
- Penetration testing
- Dependency scanning
- Rate limiting on auth endpoints
- Secure headers (CSP, HSTS, etc.)
- Database least-privilege access
- Encryption at rest and in transit
- Secure production HTTPS configuration

## Security Rules (Enforced)

1. **Never** trust client-supplied identifiers (`tenant_id`, `user_id`, etc.)
2. **Never** log passwords, tokens, or PII
3. **Never** commit `.env` files or secrets
4. **Always** use parameterized queries
5. **Always** validate input on both frontend and backend
6. **Always** scope queries to authenticated tenant
7. **Always** use DTOs for API requests/responses (never expose entities)
8. **Always** handle errors consistently without information leakage

## Compliance Considerations

- **Indian Labour Codes**: Configurable rules (Phase 4+)
- **DPDP Act 2023**: Purpose-based data collection, access restrictions, data retention, audit trails, data export, secure deletion (Phase 2+)
- **GDPR**: Data subject rights (if applicable)