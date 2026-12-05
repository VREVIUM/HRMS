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

## Phase 4 Endpoints

Phase 4 adds organization masters and core HR. Every endpoint requires a tenant
access token; the tenant is taken from the JWT `tenant_id` claim only. Platform
administrators have no tenant claim and receive `403 FORBIDDEN` from every
`/api/v1/employees/**` endpoint (D-24). All list responses use the standard
`content`, `page`, `size`, `totalElements`, `totalPages` shape and clamp `size`
to 1–100.

### Organization Profile

**GET** `/api/v1/org/profile`

Requires `ORG_PROFILE_READ`. Returns the tenant's profile. New tenants receive a
profile during registration; V12 backfills existing tenants.

**PUT** `/api/v1/org/profile`

Requires `ORG_PROFILE_WRITE`.

```json
{
  "legalName": "Acme Pvt Ltd",
  "businessEmail": "hello@acme.example",
  "contactNumber": "+91 90000 00000",
  "addressLine1": "1 MG Road",
  "city": "Pune",
  "state": "Maharashtra",
  "pinCode": "411001",
  "country": "IN",
  "timezone": "Asia/Kolkata",
  "dateFormat": "DD-MM-YYYY",
  "weekStart": 1,
  "financialYearStartMonth": 4,
  "defaultWorkingDays": 5,
  "employeeCodePrefix": "VRE"
}
```

`timezone`, `dateFormat`, `weekStart` (1–7), `financialYearStartMonth` (1–12),
`defaultWorkingDays` (1–7), and `employeeCodePrefix` (letters, digits, hyphens)
are required. The prefix is used for generated employee codes.

### Organization Masters

The same resource pattern is used for:

| Resource | Base path | Read permission | Write permission |
|----------|-----------|-----------------|------------------|
| Departments | `/api/v1/org/departments` | `ORG_DEPARTMENT_READ` | `ORG_DEPARTMENT_WRITE` |
| Designations | `/api/v1/org/designations` | `ORG_DESIGNATION_READ` | `ORG_DESIGNATION_WRITE` |
| Branches | `/api/v1/org/branches` | `ORG_BRANCH_READ` | `ORG_BRANCH_WRITE` |
| Work locations | `/api/v1/org/work-locations` | `ORG_WORK_LOCATION_READ` | `ORG_WORK_LOCATION_WRITE` |
| Employment types | `/api/v1/org/employment-types` | `ORG_EMPLOYMENT_TYPE_READ` | `ORG_EMPLOYMENT_TYPE_WRITE` |

- **GET** `{base}?page=0&size=20&q=eng` — tenant-scoped list. Work locations
  additionally accept `branchId`.
- **GET** `{base}/{id}` — one record; unknown or cross-tenant IDs return
  `404 NOT_FOUND`.
- **POST** `{base}` — create. `201 Created`.
- **PUT** `{base}/{id}` — update. `200 OK`.
- **PATCH** `{base}/{id}/status` — body `{ "status": "ACTIVE" | "INACTIVE" }`.
- **DELETE** `{base}/{id}` — soft delete. `204 No Content`.

Department payload: `departmentCode`, `departmentName`, optional
`parentDepartmentId`, optional `description`. Parent chains are validated
against cycles up to 50 levels. Department deletion is rejected with
`400 VALIDATION_ERROR` while active children exist.

Designation payload: `designationCode`, `designationName`, optional
`description`. Employment type payload: `employmentTypeCode`,
`employmentTypeName`, optional `description`.

Branch payload: `branchCode`, `branchName`, address fields, optional `pinCode`
(six digits, cannot start with 0), two-letter `country`, and `timezone`.

Work location payload: required `branchId`, `workLocationCode`,
`workLocationName`, plus address fields.

Codes are unique per tenant among non-deleted rows; names may repeat. Duplicate codes
return `409 CODE_ALREADY_EXISTS`. A master row referenced by an active employee
cannot be deleted and returns `400 IN_USE_BY_EMPLOYEES`. Branches are considered
in use when an active employee references a work location under the branch.

### Employees

| Endpoint | Permission | Notes |
|----------|------------|-------|
| `GET /api/v1/employees` | `EMPLOYEE_READ` | List/search; summary shape |
| `GET /api/v1/employees/me` | `EMPLOYEE_READ_SELF` | Self record by JWT email |
| `GET /api/v1/employees/me/team` | `EMPLOYEE_READ_TEAM` | Direct reports only |
| `GET /api/v1/employees/{id}` | `EMPLOYEE_READ`, `EMPLOYEE_READ_SELF`, or `EMPLOYEE_READ_TEAM` | Object-level self/team check |
| `GET /api/v1/employees/{id}/history` | `EMPLOYEE_READ`, `EMPLOYEE_READ_SELF`, or `EMPLOYEE_READ_TEAM` | Read-only timeline; object-level self/team check |
| `POST /api/v1/employees` | `EMPLOYEE_WRITE` | `201 Created` |
| `PUT /api/v1/employees/{id}` | `EMPLOYEE_WRITE` | Full update |
| `PATCH /api/v1/employees/{id}/status` | `EMPLOYEE_STATUS_WRITE` | Employment status |
| `DELETE /api/v1/employees/{id}` | `EMPLOYEE_WRITE` | Soft delete, `204` |

List query parameters: `page`, `size`, `q` (name, code, or email),
`departmentId`, `designationId`, `branchId`, `employmentStatus`, and
`reportingManagerId`.

The list and team shapes deliberately omit `personalEmail`, `contactNumber`,
`dateOfBirth`, and emergency contacts (D-22). The detail/self shape includes
the personal profile fields; emergency contacts remain in the contacts
subresource. Team object-level access walks the reporting-manager chain up to
50 levels.

Create/update payload:

```json
{
  "employeeCode": "VRE-0001",
  "firstName": "Asha",
  "middleName": null,
  "lastName": "Rao",
  "dateOfBirth": "1998-04-12",
  "gender": "FEMALE",
  "personalEmail": "asha.personal@example.com",
  "officialEmail": "asha@acme.example",
  "contactNumber": "+91 90000 11111",
  "dateOfJoining": "2026-01-05",
  "departmentId": "uuid",
  "designationId": "uuid",
  "reportingManagerId": "uuid",
  "employmentTypeId": "uuid",
  "workLocationId": "uuid",
  "qualification": "B.E. Computer Science",
  "workExperienceYears": 4.5,
  "profilePhotoUrl": null
}
```

`employeeCode` is optional. When omitted on create, the server generates
`<PREFIX>-0001` from the organization-profile counter under a row lock (D-21).
Official email is unique per tenant (`409 EMAIL_ALREADY_EXISTS`). Joining dates
may be at most 30 days in the future by default
(`EMPLOYEE_JOINING_LOOKAHEAD_DAYS`). `contactNumber`, when present, must be an
Indian mobile number: optional `+91`, `0091`, or `0` prefix, then ten digits
starting with 6–9, with at most one space or hyphen after the prefix and between
the five-digit groups. Referenced masters must exist in the same tenant.
Reporting-manager cycles and self-reporting are rejected.

Status transitions:

- `ACTIVE` → `INACTIVE` or `ON_NOTICE`
- `INACTIVE` → `ACTIVE`
- `ON_NOTICE` → `ACTIVE` or `TERMINATED`
- `TERMINATED` → none

Any other transition returns `400 INVALID_STATUS_TRANSITION`.

### Employee History

**GET** `/api/v1/employees/{id}/history`

Returns the employee's append-only change timeline in ascending
`effectiveFrom` order. The endpoint uses the same read authorities and
object-level self/team check as employee detail, so cross-tenant or unreadable
employee IDs return `404 NOT_FOUND` / `403 FORBIDDEN` consistently.

```json
[
  {
    "employeeHistoryId": "uuid",
    "employeeId": "uuid",
    "changeType": "DEPARTMENT",
    "oldValue": {
      "departmentId": "uuid",
      "departmentName": "Engineering"
    },
    "newValue": {
      "departmentId": "uuid",
      "departmentName": "Product"
    },
    "effectiveFrom": "2026-02-01T10:00:00Z",
    "changedBy": "uuid",
    "changeReason": null
  }
]
```

`changeType` is one of `EMPLOYMENT_STATUS`, `DEPARTMENT`, `DESIGNATION`,
`REPORTING_MANAGER`, `WORK_LOCATION`, or `EMPLOYMENT_TYPE`. One row is written
per changed field inside the same transaction as `PUT /employees/{id}` or
`PATCH /employees/{id}/status`. `oldValue` and `newValue` are JSONB snapshots
that include the display name at the time of the change, so later master-data
renames do not rewrite history. History rows are append-only: the database
rejects `UPDATE` and `DELETE` (D-26).

### Employee Subresources

All are nested under `/api/v1/employees/{employeeId}`:

| Subresource | Path | Write permission |
|-------------|------|------------------|
| Addresses | `/addresses` | `EMPLOYEE_WRITE` |
| Contacts | `/contacts` | `EMPLOYEE_WRITE` |
| Documents | `/documents` | `EMPLOYEE_WRITE` |

Reads use the same any-of read authorities as employee detail and apply the
self/team object check. Only one active address per type (`CURRENT`,
`PERMANENT`) is allowed. Contact types are `PERSONAL_EMAIL`, `PERSONAL_PHONE`,
and `EMERGENCY`; an emergency contact requires a name. Documents store metadata
and an external URL only (no file upload); expiry cannot precede issue date.

Each subresource supports `GET` (list), `POST` (create, `201`), `PUT /{id}`
(update), and `DELETE /{id}` (soft delete, `204`).

### Phase 4 Permissions

| Code | Assigned to |
|------|-------------|
| `ORG_PROFILE_READ` / `ORG_PROFILE_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` (read also to `MANAGER`) |
| `ORG_DEPARTMENT_READ` / `_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` (read also to `MANAGER`) |
| `ORG_DESIGNATION_READ` / `_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` (read also to `MANAGER`) |
| `ORG_BRANCH_READ` / `_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` (read also to `MANAGER`) |
| `ORG_WORK_LOCATION_READ` / `_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` (read also to `MANAGER`) |
| `ORG_EMPLOYMENT_TYPE_READ` / `_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` (read also to `MANAGER`) |
| `EMPLOYEE_READ` / `EMPLOYEE_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` |
| `EMPLOYEE_READ_SELF` | All tenant roles, including `EMPLOYEE` |
| `EMPLOYEE_READ_TEAM` | `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER` |
| `EMPLOYEE_STATUS_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` |

## Phase 5 Endpoints

Phase 5 adds shift master data, effective-dated assignments, and self-service.
Every endpoint requires a tenant access token; the tenant comes from the JWT
`tenant_id` claim only. Platform administrators have no tenant claim and receive
`403 FORBIDDEN`. Shift times are wall-clock `HH:mm:ss` values interpreted in the
organization-profile timezone; no endpoint accepts a per-shift timezone (D-29).
List responses use the standard `content`, `page`, `size`, `totalElements`,
`totalPages` shape and clamp `size` to 1-100.

### Shift Master

| Endpoint | Permission | Notes |
|----------|------------|-------|
| `GET /api/v1/shifts` | `SHIFT_READ` | List/search; `page`, `size`, `q`, `active`, `applicableWorkLocationId`; sorted by name |
| `GET /api/v1/shifts/{shiftId}` | `SHIFT_READ` | One shift with working days |
| `POST /api/v1/shifts` | `SHIFT_WRITE` | `201 Created` |
| `PUT /api/v1/shifts/{shiftId}` | `SHIFT_WRITE` | Full update |
| `PATCH /api/v1/shifts/{shiftId}/status` | `SHIFT_WRITE` | Body `status` is `ACTIVE` or `INACTIVE` |
| `DELETE /api/v1/shifts/{shiftId}` | `SHIFT_WRITE` | Soft delete, `204`; `409 SHIFT_IN_USE` when assignment history exists |
| `GET /api/v1/shifts/{shiftId}/assignments` | `SHIFT_ASSIGNMENT_READ` | Assignment history for the shift |

Create/update payload:

```json
{
  "shiftCode": "NIGHT",
  "shiftName": "Night Shift",
  "startTime": "22:00",
  "endTime": "06:00",
  "breakDurationMinutes": 45,
  "gracePeriodMinutes": 10,
  "workingDays": [1, 2, 3, 4, 5],
  "applicableWorkLocationId": null,
  "description": "Operations night coverage",
  "active": true
}
```

- `shiftCode` is trimmed, uppercased, and must match `^[A-Z0-9-]{2,40}$`;
  duplicates among non-deleted rows return `409 CODE_ALREADY_EXISTS`.
- `shiftName` is required and limited to 150 characters.
- `startTime` and `endTime` are required and must differ. `isOvernight` is
  derived as `endTime <= startTime`; clients cannot set it.
- `breakDurationMinutes` is 0-240 and `gracePeriodMinutes` is 0-120; both
  default to 0 when omitted.
- `workingDays` is required, may contain 1 (Monday) through 7 (Sunday), must
  not contain duplicates, and is returned sorted ascending (D-27).
- `applicableWorkLocationId` is optional. `null` or omission means the shift
  applies to every work location in the tenant. A supplied ID must belong to
  the tenant and be active; otherwise the API returns `404
  WORK_LOCATION_NOT_FOUND` or `400 WORK_LOCATION_INACTIVE` (D-30).
- `active` defaults to `true` on create; update applies it when present.

Response:

```json
{
  "shiftId": "uuid",
  "shiftCode": "NIGHT",
  "shiftName": "Night Shift",
  "startTime": "22:00:00",
  "endTime": "06:00:00",
  "isOvernight": true,
  "breakDurationMinutes": 45,
  "gracePeriodMinutes": 10,
  "workingDays": [1, 2, 3, 4, 5],
  "workingDaysSummary": "Mon, Tue, Wed, Thu, Fri",
  "weeklyOffSummary": "Sat, Sun",
  "applicableWorkLocationId": "uuid-or-null",
  "applicableWorkLocationName": "Pune HQ or null",
  "description": "Operations night coverage",
  "active": true,
  "createdAt": "2026-02-01T10:00:00Z",
  "updatedAt": "2026-02-01T10:00:00Z"
}
```

Overnight shifts keep their entered wall-clock values (`22:00`-`06:00`) and are
never normalized to `22:00`-`30:00`. Editing a shift does not rewrite
assignment rows (D-28). A shift with any assignment history cannot be deleted;
deactivate it with the status endpoint instead. The list filter is an exact
match on the shift's own `applicableWorkLocationId`; shifts with no applicable
location are returned only when the filter is omitted.

### Employee Shift Assignments

| Endpoint | Permission | Notes |
|----------|------------|-------|
| `GET /api/v1/employees/{employeeId}/shift-assignments` | `SHIFT_ASSIGNMENT_READ`, or `SHIFT_SELF_READ` for own record | Full history |
| `GET /api/v1/employees/{employeeId}/shift-assignments/current?asOf=YYYY-MM-DD` | `SHIFT_ASSIGNMENT_READ`, or `SHIFT_SELF_READ` for own record | `200` with current shift, `204` when none is effective |
| `POST /api/v1/employees/{employeeId}/shift-assignments` | `SHIFT_ASSIGNMENT_WRITE` | `201 Created` |
| `PATCH /api/v1/employees/{employeeId}/shift-assignments/{assignmentId}/end` | `SHIFT_ASSIGNMENT_WRITE` | Sets `effectiveTo` |

`asOf` defaults to the current date in the organization-profile timezone. The
self-service path uses `SHIFT_SELF_READ` and an object-level check that the
`employeeId` belongs to the authenticated user's `official_email`; a mismatch
returns `403 FORBIDDEN`.

Assignment payload:

```json
{
  "shiftId": "uuid",
  "effectiveFrom": "2026-02-01",
  "effectiveTo": null,
  "changeReason": "Onboarding"
}
```

- The employee must exist in the tenant and not be deleted; the shift must
  exist and be active. Inactive shifts are rejected.
- When the shift has an `applicableWorkLocationId`, the employee's
  `workLocationId` must equal it. A different or missing employee location is
  rejected with `400 WORK_LOCATION_MISMATCH` (D-31). A shift without an
  applicable location accepts employees at any location.
- `effectiveTo` is optional and must be on or after `effectiveFrom`; ranges are
  inclusive.
- Reassigning with a later `effectiveFrom` auto-closes the employee's open
  assignment on the day before the new start, then creates the new row (D-32).
  Reusing the current start date is not auto-closed and returns
  `409 SHIFT_ASSIGNMENT_OVERLAP`. Auto-close is controlled by
  `app.shift.auto-close-previous-on-reassign` (default `true`).
- Other overlapping assignments for the same employee return
  `409 SHIFT_ASSIGNMENT_OVERLAP`. The GiST exclusion constraint is the
  authoritative concurrency guard.
- `changeReason` is optional and limited to 500 characters.

End payload: `{ "effectiveTo": "2026-03-31" }`. Ending does not delete the
assignment; it closes the effective range and preserves history.

Current-shift response:

```json
{
  "shiftAssignmentId": "uuid",
  "employeeId": "uuid",
  "employeeCode": "VRE-0001",
  "employeeName": "Asha Rao",
  "shiftId": "uuid",
  "shiftCode": "NIGHT",
  "shiftName": "Night Shift",
  "startTime": "22:00:00",
  "endTime": "06:00:00",
  "isOvernight": true,
  "effectiveFrom": "2026-02-01",
  "effectiveTo": null,
  "assignedBy": "uuid",
  "changeReason": "Onboarding",
  "asOfDate": "2026-03-10",
  "endsAtLocal": "2026-03-11T06:00:00",
  "endsAtNextDay": true
}
```

`endsAtLocal` resolves the overnight end to the concrete next calendar day and
`endsAtNextDay` mirrors `isOvernight`. Consumers must not assume `endTime` is on
the same date as `startTime`.

### Self-Service

**GET** `/api/v1/shifts/me`

Requires `SHIFT_SELF_READ`. Resolves the employee by the authenticated user's
email and returns only that employee's current assignment and history. When no
employee profile is linked, the endpoint returns `404 NOT_FOUND`; the frontend
renders a "not linked" state.

```json
{
  "employeeId": "uuid",
  "employeeCode": "VRE-0001",
  "employeeName": "Asha Rao",
  "current": { "...": "current-shift response or null" },
  "history": [ { "...": "assignment response" } ]
}
```

### Phase 5 Permissions

| Code | Assigned to |
|------|-------------|
| `SHIFT_READ` | `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER` |
| `SHIFT_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` |
| `SHIFT_ASSIGNMENT_READ` | `TENANT_ADMIN`, `HR_ADMIN` |
| `SHIFT_ASSIGNMENT_WRITE` | `TENANT_ADMIN`, `HR_ADMIN` |
| `SHIFT_SELF_READ` | `TENANT_ADMIN`, `HR_ADMIN`, `MANAGER`, `EMPLOYEE` |

The legacy Phase 2 codes `SHIFT_MANAGE` and `OWN_SHIFT_VIEW` remain in the
catalog but are not used by Phase 5 endpoints.

### Phase 5 Error Codes

| Code | HTTP | Meaning |
|------|------|---------|
| `VALIDATION_ERROR` | 400 | Invalid times, working days, status, or effective dates |
| `CODE_ALREADY_EXISTS` | 409 | Duplicate shift code in the tenant |
| `WORK_LOCATION_NOT_FOUND` | 404 | Applicable work location does not exist in the tenant or is deleted |
| `WORK_LOCATION_INACTIVE` | 400 | Applicable work location is inactive |
| `WORK_LOCATION_MISMATCH` | 400 | Employee's work location does not match a location-scoped shift |
| `SHIFT_ASSIGNMENT_OVERLAP` | 409 | Overlapping effective dates for the employee |
| `SHIFT_IN_USE` | 409 | Shift has assignment history and cannot be deleted |
| `NOT_FOUND` | 404 | Shift, employee, assignment, or linked employee profile missing |
| `FORBIDDEN` | 403 | Caller lacks the required permission or self object access |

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
restriction with the endpoints documented above. Phase 4 adds the organization
and core-HR endpoints documented above, and Phase 5 adds the shift endpoints
documented above. Attendance and leave endpoints do not exist yet.
