# Phase 10-A Report — Stabilize (security and error contract)

Branch: `feat/frontend-design-overhaul` (local, not pushed)
Date: 2026-12-07
Findings in scope: API-004, BE-003, BE-004, SEC-001, SEC-004, SEC-006
Companion documents: `docs/audit/BUGS_AND_GAPS.md`, `docs/audit/IMPLEMENTATION_PLAN.md`

## Status

- **Delivered:** one error envelope with a real correlation id on every
  handler and filter, a JSON 401 entry point, `400 VALIDATION_ERROR` for
  unknown scheduled jobs, keyed-hash login-attempt identifiers with a 90-day
  retention, and a loopback management listener for metrics in prod.
- **Out of scope, unchanged:** product UI, schema beyond `V28`, permissions,
  endpoints, required environment variables (no new required var was added;
  `MANAGEMENT_PORT`/`MANAGEMENT_ADDRESS` are optional with defaults).
- **Constraints honoured:** `README.md` and `PHASE_1_REPORT.md` …
  `PHASE_9_REPORT.md` untouched; no applied migration edited; no push.

## Scope closed

| ID | What changed | Proof |
|---|---|---|
| API-004 | `JsonAuthenticationEntryPoint` writes `{code: "UNAUTHORIZED", ...}` with the MDC request id; `SecurityConfig` uses it for the API chain | `GlobalErrorIT.unauthenticatedRequestReturnsDocumentedEnvelope` |
| BE-003 | `GlobalExceptionHandler`, `TenantHeaderRejectionFilter` and `RateLimitFilter` read `CorrelationIdFilter.currentRequestId()` so the body id equals `X-Request-Id` | `GlobalErrorIT` (401, 403, 400 cases) |
| BE-004 | `IllegalArgumentException` → `400 VALIDATION_ERROR` instead of 500 | `GlobalErrorIT.unknownScheduledJobIsAClientErrorNotAServerError` |
| SEC-001 | `auth_login_attempts.email` replaced with `email_hash` (HMAC-SHA-256 of the normalised address, key derived from `JWT_SECRET`); purge older than 90 days on write, at most hourly | `AuthSecurityIT.loginAttemptsStoreOnlyADeterministicKeyedHash`; `V28__hash_login_attempt_identifiers.sql` |
| SEC-004 | Prod-only management listener on `127.0.0.1:9090` with `app.security.metrics-public=true`; the default chain still requires authentication | `MetricsExposureIT` + existing `MetricsEndpointIT` |
| SEC-006 | Root `.env.example` replaced by a pointer to the two canonical templates | `git diff .env.example` |

SEC-005 is not closed in this phase: the audit assigns its startup assertion
to Phase F. `DEPLOYMENT.md` now records the precondition (prod profile name and
`MANAGEMENT_PORT`).

## Delivered

### Backend

- `security/JsonAuthenticationEntryPoint.java` (new) serialises the documented
  error body with `application/json` and the current request id.
- `security/SecurityConfig.java` — uses the entry point on both chains and
  permits `/actuator/health`/`/actuator/prometheus` only when
  `app.security.metrics-public=true` (prod only).
- `observability/CorrelationIdFilter.currentRequestId()` — one static accessor
  for the MDC id, `"no-request"` when absent.
- `exception/GlobalExceptionHandler.java` — MDC id everywhere, and
  `IllegalArgumentException → VALIDATION_ERROR`.
- `security/{TenantHeaderRejectionFilter,RateLimitFilter}.java` — bodies carry
  the same id as the header.
- `auth/service/AuthLoginAttemptService.java` — HMAC key derivation
  (`"vrevium:login-attempt:" + secret`), `RETENTION = 90 days`,
  `purgeExpiredIfDue()` guarded by a one-hour clock, `deleteOlderThan()`.
- `auth/entity/LoginAttempt.java` — `emailHash`; repository queries updated.
- `db/migration/V28__hash_login_attempt_identifiers.sql` — deletes transient
  legacy rows, drops `email`, adds `email_hash`.

### Frontend

No file changed in this phase.

### Configuration and docs

- `application.yml` (`app.security.metrics-public: false`),
  `application-prod.yml` (management port/address, `metrics-public: true`,
  SEC-005 precondition comment).
- `docs/SECURITY.md` — login-attempt hash/retention decision and the metrics
  exposure model with its loopback precondition.
- `docs/OPERATIONS.md` — Prometheus scrape recipe for `127.0.0.1:9090`.
- `docs/DEPLOYMENT.md` — prod metrics/management settings and SEC-005 note.
- `docs/DATABASE_DESIGN.md` — `auth_login_attempts` column change.
- `docs/API_DESIGN.md` — `canLink: false` 404 body includes `correlationId`.

## Verification

Gate run on the combined A+B tree (Phase B changed only dashboard services and
DTOs; the Phase A files were unchanged between the two). Commands and results:

```text
$ cd backend && mvn -q -DskipTests=false test
EXIT=0
surefire: 48 report files, 233 tests, 0 failures, 0 errors, 0 skipped
```

```text
$ cd frontend && npx tsc --noEmit
TSC=0
$ npm run lint
Found 0 warnings and 0 errors. (168 files)
$ npm test -- --run
Test Files  48 passed (48)
Tests       187 passed (187)
$ npm run build
dist/assets/index-*.js   876.19 kB │ gzip: 230.27 kB
BUILD=0
```

Frontend numbers are from the Phase C gate, the first run that included the
Phase C files; Phase A itself touched no frontend source.

Scan gates:

```text
$ grep -rn "@Disabled\|TODO\|FIXME\|XXX" backend/src/main/java backend/src/test/java
(no matches)
$ grep -c "Time Handling" docs/DATABASE_DESIGN.md
1
```

## Docs updated

`SECURITY.md`, `OPERATIONS.md`, `DEPLOYMENT.md`, `DATABASE_DESIGN.md`,
`API_DESIGN.md`, `docs/audit/BUGS_AND_GAPS.md` (Phase Status + Resolution Log),
`docs/audit/IMPLEMENTATION_PLAN.md` (Phase A marked COMPLETED with the corrected
test count of 233), `docs/MASTER_ROADMAP.md`.

## Screenshots / API diff

No UI change; no screenshots. API diff: the 401 body gained `code` and
`correlationId`, and the 404 `canLink` body gained `correlationId` — both are
documented in `API_DESIGN.md`.

## Known limitations

- The management listener was verified by an IT bound to the configured port,
  not by a prod-profile smoke run on a real host. `SECURITY.md` states the
  loopback precondition; Phase F executes the deployment drill.
- `MetricsExposureIT` asserts the public path directly; the authenticated
  default is covered by the pre-existing `MetricsEndpointIT`.

## Next phase

Phase 10-B — Contract and DoD alignment (dashboard aggregates, types, docs).
