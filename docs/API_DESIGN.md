# API Design

## Base Path

```
/api/v1
```

## Phase 1 Endpoints

### Health Check

**GET** `/health`

Returns system health status.

#### Response

```json
{
  "status": "UP",
  "service": "vrevium-hris"
}
```

- **200 OK**: Service is healthy
- **500 Internal Server Error**: Service is unhealthy

### Actuator Health

**GET** `/actuator/health`

Spring Boot Actuator health endpoint.

#### Response

```json
{
  "status": "UP"
}
```

### OpenAPI Documentation

**GET** `/v3/api-docs`

Returns OpenAPI 3.1 specification in JSON format.

**GET** `/swagger-ui/index.html`

Swagger UI for interactive API documentation.

## Error Response Format

All error responses follow a consistent structure:

```json
{
  "code": "ERROR_CODE",
  "message": "Human-readable error message",
  "correlationId": "unique-request-id",
  "timestamp": "2026-12-02T11:22:05.198554Z"
}
```

### Common Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| VALIDATION_ERROR | 400 | Request validation failed |
| CONSTRAINT_VIOLATION | 400 | Database constraint violated |
| DATA_INTEGRITY_VIOLATION | 409 | Data integrity constraint violated |
| MALFORMED_REQUEST | 400 | Request body is malformed |
| MISSING_PARAMETER | 400 | Required parameter missing |
| TYPE_MISMATCH | 400 | Parameter type mismatch |
| INTERNAL_ERROR | 500 | Unexpected server error |

## Future Endpoints (Planned)

### Authentication
- `POST /auth/register` - Tenant registration
- `POST /auth/login` - User login
- `POST /auth/refresh` - Refresh access token
- `POST /auth/logout` - Logout
- `POST /auth/verify-email` - Email verification
- `POST /auth/forgot-password` - Password reset request
- `POST /auth/reset-password` - Password reset

### Tenant
- `GET /tenant/profile` - Get tenant profile
- `PUT /tenant/profile` - Update tenant profile
- `GET /tenant/settings` - Get tenant settings
- `PUT /tenant/settings` - Update tenant settings

### Organization
- `GET /departments` - List departments
- `POST /departments` - Create department
- `GET /designations` - List designations
- `POST /designations` - Create designation
- `GET /branches` - List branches
- `POST /branches` - Create branch

### Employees
- `GET /employees` - List employees (paginated, filtered)
- `POST /employees` - Create employee
- `GET /employees/{id}` - Get employee details
- `PUT /employees/{id}` - Update employee
- `PATCH /employees/{id}/status` - Update employee status

### Attendance
- `POST /attendance/check-in` - Employee check-in
- `POST /attendance/check-out` - Employee check-out
- `GET /attendance/me` - My attendance
- `GET /attendance` - Attendance records (HR)
- `POST /attendance/regularization` - Attendance regularization
- `GET /attendance/summary` - Monthly summary

### Leave
- `GET /leave/types` - Leave types
- `POST /leave/requests` - Apply for leave
- `GET /leave/requests` - Leave requests
- `GET /leave/balances` - Leave balances
- `POST /leave/requests/{id}/approve` - Approve leave
- `POST /leave/requests/{id}/reject` - Reject leave
- `POST /leave/requests/{id}/cancel` - Cancel leave

### Shifts
- `GET /shifts` - List shifts
- `POST /shifts` - Create shift
- `PUT /shifts/{id}` - Update shift
- `POST /shifts/assignments` - Assign shift
- `GET /shifts/assignments` - Shift assignments

## Design Principles

- **RESTful**: Standard HTTP methods and status codes
- **JSON**: Request/response bodies in JSON
- **Pagination**: Cursor-based for collections
- **Filtering/Sorting**: Query parameters for collections
- **Versioning**: URL-based (`/api/v1/`)
- **Security**: JWT-based authentication (Phase 3+)
- **Tenant Isolation**: All tenant data scoped by authenticated tenant