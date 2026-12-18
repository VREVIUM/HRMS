# Release Checklist — Vrevium HRIS 1.0.0

Pre-flight for pushing `feat/frontend-design-overhaul` and deploying the release.
Every item is a check an operator or reviewer can perform; tick it only with the
evidence in hand. Procedure details live in [DEPLOYMENT.md](docs/DEPLOYMENT.md)
and [OPERATIONS.md](docs/OPERATIONS.md).

## 1. Repository and build gate

- [ ] Working tree is clean; the release commit is on
  `feat/frontend-design-overhaul` and nothing is pushed yet.
- [ ] `cd backend && mvn test` — BUILD SUCCESS, 0 failures, 0 errors, 0 skipped.
- [ ] `cd frontend && npx tsc --noEmit` (or `npm run build`, which runs `tsc -b`)
  — exit 0.
- [ ] `cd frontend && npm run lint` — 0 warnings, 0 errors.
- [ ] `cd frontend && npm test` — all files and tests pass.
- [ ] `cd frontend && npm run build` — success; initial chunk **< 300 kB gzip**
  (recorded 188.67 kB gzip / 613.60 kB raw).
- [ ] `bash scripts/check-openapi-contract.sh` — "OpenAPI snapshot matches the
  committed contract". Any API change ships with a `docs/API_DESIGN.md`
  edit in the same commit.
- [ ] `README.md` is byte-identical to the pre-Phase-10 baseline (`096ec07`);
  historical phase reports were consolidated into
  `docs/MASTER_DEVELOPMENT.md` "Historical phase record (consolidated)" and the
  archive was removed.
- [ ] No secrets, `.env` files, dumps or build output are staged.

## 2. Environment variables

Required at startup (startup fails fast when one is missing):

- [ ] `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` — migration/owner credentials.
- [ ] `APP_DB_RUNTIME_USERNAME=vrevium_runtime`,
  `APP_DB_RUNTIME_PASSWORD` — NOBYPASSRLS runtime role.
- [ ] `JWT_SECRET` — at least 32 bytes of random material.
- [ ] `APP_PLATFORM_ADMIN_PASSWORD` — strong, not the documented placeholder.
- [ ] `CORS_ALLOWED_ORIGINS`, `FRONTEND_BASE_URL`.
- [ ] `EMAIL_VERIFICATION_REQUIRED` is dev-only: in dev it defaults to `false`
  (registration marks the admin verified and skips the verification email);
  the `prod` profile forces verification on and startup rejects `false`. Do not
  rely on the dev toggle in production.

Production profile (`SPRING_PROFILES_ACTIVE=prod` is load-bearing, SEC-005):

- [ ] `SPRING_PROFILES_ACTIVE=prod` is set; startup did not fail the
  profile/SSL/secure-cookie assertion.
- [ ] `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM`
  are set and SMTP delivers a test message.
- [ ] `RATE_LIMIT_ENABLED=true`.
- [ ] `MANAGEMENT_ADDRESS` stays loopback (`127.0.0.1`) and
  `MANAGEMENT_PORT` is not published by the proxy.
- [ ] `TLS_ENABLED=false` when TLS terminates at the proxy, with
  `X-Forwarded-Proto: https` forwarded.
- [ ] Optional, recorded decisions: `SCHEDULER_ENABLED=false`,
  `AUDIT_RETENTION_DAYS=365`, `SCHEDULER_*_CRON` overrides,
  `LEAVE_ALLOW_SELF_APPROVAL=false`.

## 3. Database and migrations

- [ ] A baseline backup exists if the target database is not empty.
- [ ] Flyway applies V1–V30 in order on an empty PostgreSQL 17 database;
  `flyway_schema_history` shows **V30** as the latest successful version.
- [ ] `vrevium_runtime` exists, is `NOBYPASSRLS`, and the application connects
  with it (not as the owner).
- [ ] V30 applied: `ck_sys_job_runs_job_name` includes `AUDIT_RETENTION`,
  `ck_audit_events_action` includes `AUDIT_RETENTION_PURGE`, and the
  append-only trigger is present.
- [ ] No applied migration was edited; reversal is forward-fix only
  (expand → backfill → switch → contract).

## 4. Proxy and rate limiting (SEC-003)

- [ ] TLS terminates with a valid certificate; HTTP redirects to HTTPS.
- [ ] `/api` is proxied to the backend and `frontend/dist` is served statically.
- [ ] The proxy sets `X-Forwarded-For`, `X-Forwarded-Proto` and does not forward
  `X-Tenant-ID` / `X-Test-Tenant-Id`.
- [ ] **Single instance, or** an edge/shared per-IP limiter is configured and
  recorded for `/api/v1/auth/login` (10/min),
  `/api/v1/auth/forgot-password` (5/5 min) and
  `/api/v1/auth/register` (3/hour) before a second instance receives
  traffic.
- [ ] `/actuator/health` is reachable; `/actuator/prometheus` is not reachable
  from another host.

## 5. Scheduler flags (GAP-013)

- [ ] `SCHEDULER_ENABLED=false` for the initial release.
- [ ] `/actuator/health` reports `scheduledJobs` `UP` with
  `scheduler=disabled`; this is the expected state, not a fault.
- [ ] The backup → restore → verify drill has been executed in this
  environment, with row-count, schema and functional checks recorded
  (`OPERATIONS.md` "Executed drill").
- [ ] If enabling: all five enablement preconditions in
  `OPERATIONS.md` are satisfied, each job has been run manually for a pilot
  tenant, and monitoring alerts on `FAILED` runs and a `DOWN` health
  component.

## 6. Backup, restore and rollback

- [ ] `database/backup.sh` produces a compressed dump and `pg_restore --list`
  succeeds; the schedule, off-host copy, encryption and retention are
  configured.
- [ ] `database/restore.sh` into a scratch database matches the source row
  counts, Flyway version, RLS policy and trigger counts, and the application
  boots against the restored database.
- [ ] The previous backend JAR and frontend build are retained for rollback.
- [ ] Rollback path is rehearsed: redeploy the previous JAR/build; if the schema
  must be undone, restore the verified dump and repoint `DB_URL`.

## 7. Post-deploy smoke

- [ ] `/actuator/health` returns `UP`.
- [ ] Platform administrator login succeeds and the platform dashboard renders.
- [ ] Tenant registration and tenant administrator login succeed (after
  email verification in production).
- [ ] An employee can be created and appears in the directory.
- [ ] Check-in and check-out succeed; the employee dashboard and admin
  dashboard show consistent today counts.
- [ ] A leave request can be applied and approved; the balance and attendance
  sync update.
- [ ] A mutation shows a success toast; a forced 4xx shows a toast carrying the
  code and correlation id.
- [ ] `/dashboard/audit-log` shows the smoke changes.
- [ ] No 5xx in the first-hour logs; no unexpected `FAILED` job runs.
