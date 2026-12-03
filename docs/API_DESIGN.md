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

Registers a new tenant and creates the initial tenant administrator. This is the
**only public non-actuator endpoint** in Phase 2. All other `/api/v1/**` paths
return `401` until Phase 3 introduces authentication.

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

All other `/api/v1/**` endpoints return `401 Unauthorized` in Phase 2.
Authentication (login, JWT, refresh tokens) is delivered in Phase 3.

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

## Phase 2 Scope

Phase 2 delivers only the public tenant registration endpoint
(`POST /api/v1/auth/register`) alongside the Phase 1 health and actuator
endpoints. No authentication, employee, attendance, leave, shift, or other
business endpoints exist in Phase 2. All `/api/v1/**` paths other than
`/api/v1/auth/register` and `/api/v1/health` return `401`. Future endpoints are
defined by the product specification and are added only in their respective
phases.
