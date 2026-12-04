# API Design

## Base URL

```text
http://localhost:8080
```

Business endpoints are versioned under `/api/v1`. Actuator and OpenAPI remain at
their standard root paths.

## Phase 1 Endpoints

### System Health

**GET** `/api/v1/health`

Returns the application health status.

Response `200 OK`:

```json
{
  "status": "UP",
  "service": "vrevium-hris"
}
```

### Actuator Health

**GET** `/actuator/health`

Spring Boot Actuator health endpoint. Database health is included. This is the
only Actuator endpoint exposed in production.

Response `200 OK`:

```json
{
  "status": "UP"
}
```

### Actuator Info

**GET** `/actuator/info`

Exposed in the `dev` profile only. The `prod` profile exposes only
`/actuator/health`.

### OpenAPI

**GET** `/v3/api-docs`

Returns the OpenAPI JSON document in the `dev` profile.

**GET** `/swagger-ui/index.html`

Serves the Swagger UI in the `dev` profile.

The `prod` profile disables springdoc and Swagger UI. Requests to these paths
return `401` or `404`, never `200`.

## Phase 2 Endpoints

### Tenant Registration

**POST** `/api/v1/auth/register`

Registers a new tenant and creates the initial tenant administrator. This was
the **only public non-actuator endpoint** in Phase 2. Phase 3 adds the
authentication endpoints documented above.

Request body:

```json
{
  "organizationName": "string (required, 1-200 chars)",
  "slug": "string (required, lowercase alphanumeric + hyphen, 3-50 chars, unique)",
  "businessEmail": "string (required, valid email format)",
  "contactPerson": "string (required, 1-100 chars)",
  "contactNumber": "string (required, valid phone format, e.g., +91 90000 00000)",
  "adminFullName": "string (required, 1-150 chars)",
  "adminEmail": "string (required, valid email format)",
  "adminPassword": "string (required, min 12 chars, must contain letter + number + symbol)"
}
```

Constraints:
- `slug`: lowercase alphanumeric and hyphen only, 3–50 characters, globally unique
- `adminPassword`: minimum 12 characters, at least one letter, one number, one symbol
- All email fields must be valid email format
- `contactNumber`: E.164-like format expected (e.g., `+91 90000 00000`)

Response `201 Created`:

```json
{
  "tenantId": "uuid",
  "slug": "string",
  "tenantAdminEmail": "string"
}
```

Error responses:

| Code | HTTP Status | Error Code | Message |
|------|-------------|------------|---------|
| 400 | Bad Request | `VALIDATION_ERROR` | Field-level validation message (e.g., "adminPassword: Password must contain at least one letter, one number, and one symbol") |
| 409 | Conflict | `TENANT_SLUG_TAKEN` | "Tenant slug is already taken" |
| 409 | Conflict | `CONSTRAINT_VIOLATION` | Database constraint violation (e.g., duplicate email) |

In Phase 2, all other `/api/v1/**` endpoints returned `401 Unauthorized`.
Phase 3 adds login, JWT access/refresh tokens, email verification, password
reset, and platform tenant administration.

## Phase 3 Endpoints

Phase 3 delivers authentication, authorization, and platform tenant
administration. Access tokens are bearer JWTs. Refresh tokens are opaque
random values sent only in an httpOnly cookie and are never returned in a JSON
body.

### Authentication Endpoints

| Method | Path | Authentication | Success |
|--------|------|----------------|---------|
| POST | `/api/v1/auth/login` | Public | `200 OK` |
| POST | `/api/v1/auth/refresh` | Refresh cookie | `200 OK` |
| POST | `/api/v1/auth/logout` | Refresh cookie (optional) | `204 No Content` |
| GET | `/api/v1/auth/me` | Bearer token | `200 OK` |
| POST | `/api/v1/auth/verify-email` | Public (token in body) | `204 No Content` |
| POST | `/api/v1/auth/forgot-password` | Public | `202 Accepted` |
| POST | `/api/v1/auth/reset-password` | Public (token in body) | `204 No Content` |

Public paths are limited to registration, login, refresh, forgot-password,
reset-password, verify-email, `/api/v1/health`, `/actuator/health`, and (dev
only) Actuator info, OpenAPI, Swagger UI, and the email-capture endpoint. All
other `/api/v1/**` paths require a valid access token.

#### Login

**POST** `/api/v1/auth/login`

```json
{
  "email": "admin@acme.example",
  "password": "StrongPass#2026"
}
```

Response `200 OK`:

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiJ9...",
  "tokenType": "Bearer",
  "expiresInSeconds": 900,
  "email": "admin@acme.example",
  "emailVerified": false,
  "tenantId": "uuid",
  "roles": ["TENANT_ADMIN"]
}
```

The response also sets the refresh cookie:

```text
Set-Cookie: refresh_token=<opaque>; HttpOnly; SameSite=Strict; Path=/api/v1/auth; Max-Age=604800
```

`Secure` is added in the `prod` profile. The access token is valid for 15
minutes. Refresh tokens are valid for 7 days and are rotated on every refresh.

Platform administrators use the same endpoint. Their login is checked against
`sys_platform_users` first, the response has `tenantId: null` and
`roles: ["PLATFORM_ADMIN"]`, and no refresh cookie is issued. Platform admin
access tokens are short-lived and require a new login after 15 minutes.

Login is locked after **5 failed attempts in 15 minutes**. The lock lasts 30
minutes and is keyed by normalized email; IP addresses are recorded for audit
only. A successful login resets the failure window.

| Status | Error Code | Meaning |
|--------|------------|---------|
| 400 | `VALIDATION_ERROR` | Missing or malformed email/password |
| 401 | `INVALID_CREDENTIALS` | Unknown account, bad password, inactive user, or suspended tenant |
| 423 | `ACCOUNT_LOCKED` | Too many failed attempts; retry after the lock expires |

#### Refresh

**POST** `/api/v1/auth/refresh`

No request body. The browser sends the `refresh_token` cookie automatically.
Response `200 OK`:

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiJ9...",
  "expiresInSeconds": 900
}
```

The old refresh token is revoked and replaced by a new cookie on every
successful refresh. Reusing a rotated or revoked token is treated as theft:
**all** refresh tokens for that user are revoked and the request returns `401
INVALID_REFRESH_TOKEN`. A missing, expired, or malformed token returns the same
`401` response.

#### Logout

**POST** `/api/v1/auth/logout`

Revokes the presented refresh token when it exists and always returns `204 No
Content` with a cleared `refresh_token` cookie (`Max-Age=0`). The endpoint is
idempotent and does not require an access token.

#### Current User

**GET** `/api/v1/auth/me`

Requires `Authorization: Bearer <accessToken>`. Response `200 OK`:

```json
{
  "userId": "uuid",
  "tenantId": "uuid",
  "tenantSlug": "acme",
  "email": "admin@acme.example",
  "fullName": "Asha Rao",
  "roles": ["TENANT_ADMIN"],
  "permissions": ["AUTH_LOGIN", "..."],
  "emailVerified": true
}
```

For platform administrators, `tenantId` and `tenantSlug` are `null`.

#### Verify Email

**POST** `/api/v1/auth/verify-email`

```json
{
  "token": "opaque-token-from-email"
}
```

Returns `204 No Content` on success. Tokens are single-use and expire after 24
hours. Invalid, expired, or already-used tokens return `400 INVALID_TOKEN`.

#### Forgot Password

**POST** `/api/v1/auth/forgot-password`

```json
{
  "email": "admin@acme.example"
}
```

Always returns `202 Accepted`, whether or not the account exists, to prevent
account enumeration. If an active tenant user exists, a single-use reset link
is emailed and expires after 60 minutes.

#### Reset Password

**POST** `/api/v1/auth/reset-password`

```json
{
  "token": "opaque-token-from-email",
  "newPassword": "NewStrongPass#2027"
}
```

Returns `204 No Content` on success. The token is single-use, all refresh
tokens for the user are revoked, and the new password must be 12–72 characters
with at least one letter, one number, and one symbol. Invalid, expired, or
used tokens return `400 INVALID_TOKEN`; a weak password returns `400
WEAK_PASSWORD`.

#### Development Email Capture

**GET** `/api/v1/auth/dev/email-links?email=admin@acme.example`

Available only in non-`prod` profiles when `app.email.capture-enabled=true`
and only to loopback callers. Returns the captured verification/reset links for
local automated tests:

```json
[
  {
    "type": "EMAIL_VERIFICATION",
    "token": "opaque-token",
    "link": "http://localhost:5173/verify-email?token=opaque-token",
    "capturedAt": "2026-12-04T00:00:00Z"
  }
]
```

Returns `404` in every other environment.

### Platform Tenant Administration

Both endpoints require a valid `PLATFORM_ADMIN` access token
(`@PreAuthorize("hasRole('PLATFORM_ADMIN')")`). Tenant administrators receive
`403 FORBIDDEN`.

**GET** `/api/v1/platform/tenants?page=0&size=20`

`size` is clamped to 1–100. Response `200 OK`:

```json
{
  "content": [
    {
      "tenantId": "uuid",
      "slug": "acme",
      "displayName": "Acme Pvt Ltd",
      "businessEmail": "hello@acme.example",
      "status": 1,
      "createdAt": "2026-12-04T00:00:00Z"
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1
}
```

**PATCH** `/api/v1/platform/tenants/{tenantId}/status`

```json
{
  "status": "SUSPENDED",
  "reason": "Payment overdue"
}
```

`status` must be `ACTIVE` or `SUSPENDED`; `reason` is optional and limited to
1000 characters. Response `200 OK` returns the updated tenant summary. Status
changes are written to the append-only `tenant_status_history` table. Unknown
tenants return `404 TENANT_NOT_FOUND`; invalid status values return `400
VALIDATION_ERROR`.

Suspending a tenant blocks new logins immediately. Existing access tokens
expire within 15 minutes; refresh attempts fail because the tenant status is
re-checked and the user's refresh tokens are revoked.

## Error Response

Errors handled by the backend use this shape:

```json
{
  "code": "ERROR_CODE",
  "message": "Human-readable error message",
  "correlationId": "unique-request-id"
}
```

Common codes include `VALIDATION_ERROR`, `MALFORMED_REQUEST`,
`DATA_INTEGRITY_VIOLATION`, and `INTERNAL_ERROR`.

## Phase 2 Scope (Historical)

Phase 2 delivered only the public tenant registration endpoint
(`POST /api/v1/auth/register`) alongside the Phase 1 health and actuator
endpoints. No authentication, employee, attendance, leave, shift, or other
business endpoints existed in Phase 2. Phase 3 supersedes the authentication
restriction with the endpoints documented above; no employee, organization,
attendance, leave, or shift endpoints exist yet.
