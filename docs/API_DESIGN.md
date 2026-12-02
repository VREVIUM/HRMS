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

Spring Boot Actuator health endpoint. Database health is included.

Response `200 OK`:

```json
{
  "status": "UP"
}
```

### OpenAPI

**GET** `/v3/api-docs`

Returns the OpenAPI JSON document.

**GET** `/swagger-ui/index.html`

Serves the Swagger UI.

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

## Phase 1 Scope

No authentication, tenant, employee, attendance, leave, shift, or other business
endpoints exist in Phase 1. Future endpoints are defined by the product
specification and are added only in their respective phases.
