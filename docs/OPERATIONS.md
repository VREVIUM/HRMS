# Operations

This runbook covers the production operation of Vrevium HRIS after the initial
release: scheduled jobs, backups and restores, monitoring, email, rate limits,
and common incidents.

## Health and metrics

- `GET /actuator/health` is public and returns `UP` or `503`.
- The `scheduledJobs` component reports `DOWN` when scheduler dispatch is
  enabled and any active tenant has no successful run inside roughly twice its
  cron window. When dispatch is disabled it reports `UP` with
  `scheduler=disabled`; this is expected before the scheduler is enabled.
- `GET /actuator/prometheus` is served by a **separate management listener** in
  production: `MANAGEMENT_PORT` (default `9090`) bound to `MANAGEMENT_ADDRESS`
  (default `127.0.0.1`). It is not reachable from another host and must not be
  published by the reverse proxy. The prod profile sets
  `app.security.metrics-public=true` so a local Prometheus agent can scrape it
  without a bearer token; this is safe only because the listener is loopback.
  If `MANAGEMENT_ADDRESS` is ever changed to a non-loopback value, put an
  authenticated proxy in front of it and set
  `app.security.metrics-public=false` in the same deployment.
- Scrape recipe (on the application host):

  ```bash
  curl -fsS http://127.0.0.1:9090/actuator/prometheus | head
  ```

  Prometheus job:

  ```yaml
  - job_name: vrevium-hris
    static_configs:
      - targets: ["127.0.0.1:9090"]
  ```

- In dev and test the management endpoints share the application port and remain
  authenticated; only the prod profile applies the loopback model.
- Key counters:
  - `attendance_check_ins_total`
  - `attendance_check_outs_total`
  - `leave_requests_approved_total`
  - `leave_requests_rejected_total`
  - `scheduled_job_runs_total{job,status}`

## Scheduled jobs

Two tenant jobs exist:

| Job | Default cron (tenant-local) | Purpose |
|-----|-----------------------------|---------|
| `AUTO_ABSENT_MARKER` | `0 15 2 * * *` | Mark overdue unmarked working days absent |
| `LEAVE_ACCRUAL` | `0 30 2 1 * *` | Post the period accrual for accrual policies |

Dispatch is disabled by default (`SCHEDULER_ENABLED=false`). Enable it only
after a verified backup and restore drill. Each run writes a `sys_job_runs` row
per tenant; a failure is terminal for that row and does not stop other tenants.

Manual trigger (tenant administrator/HR with `SCHEDULER_JOB_RUN`):

```bash
curl -X POST https://hris.example.com/api/v1/scheduler/jobs/AUTO_ABSENT_MARKER/run \
  -H "Authorization: Bearer <access-token>"
```

Use manual triggers for recovery or verification. The trigger writes the
`RUNNING` `sys_job_runs` row and the `SCHEDULER_JOB_TRIGGERED` audit event in
the same transaction (DB-004), so an attempt abandoned before dispatch stays
visible as `RUNNING` instead of appearing as an audit event with no run. The
runner executes against that same row and completes it.

### Job failure triage

1. Find the run row:

```sql
SELECT job_run_id, tenant_id, job_name, status, started_at, finished_at,
       processed_count, error_message
FROM vrmhr_sys.sys_job_runs
ORDER BY started_at DESC
LIMIT 20;
```

2. Read the backend log by `job_run_id`/tenant and the job name.
3. Fix the tenant data or configuration (for example a missing attendance
   policy or invalid shift assignment).
4. Re-run manually. `AUTO_ABSENT_MARKER` is idempotent for already-marked days;
   `LEAVE_ACCRUAL` is idempotent through `last_accrual_run_at`.

Do not update terminal job-run rows; the database trigger rejects it.

## Backup

`database/backup.sh` writes a compressed custom-format dump and verifies it
with `pg_restore --list`.

```bash
export PGHOST=db.internal
export PGPORT=5432
export PGDATABASE=vrevium_hris
export PGUSER=vrevium_app
export PGPASSWORD='<secret>'
export BACKUP_DIR=/var/backups/vrevium
./database/backup.sh
```

Run it at least daily, retain several generations, encrypt at rest, and copy
off host. The script does not encrypt, upload, or rotate files.

## Restore drill

`database/restore.sh` restores into a fresh database and runs a smoke query.

```bash
export PGHOST=db.internal
export PGUSER=vrevium_app
export PGPASSWORD='<secret>'
./database/restore.sh /var/backups/vrevium/backup-YYYYMMDD-HHMMSS.dump vrevium_hris_restore
```

The target database is dropped and recreated. Never point the target at the
live database. Verify:

```sql
SELECT count(*) FROM vrmhr_tenant.tenant_users;
SELECT count(*) FROM vrmhr_audit.audit_events;
SELECT max(version) FROM flyway_schema_history WHERE success;
```

Record the drill date, dump name, duration, and row counts. Enable the scheduler
only after a drill passes.

## Migration reversal

Flyway Community is forward-only: there are no `U*` undo scripts, and an
applied migration is never edited (V1–V29). The policy is **expand/contract**
with a compensating migration, not a rollback.

1. **Expand** — ship additive DDL only: new tables, new nullable columns, new
   indexes. The previous application release must still run against the new
   schema, because the old JAR stays deployable during the rollout.
2. **Backfill** — populate the new columns or rows in a separate, idempotent
   step. Do not combine the backfill with the deploy that starts reading the
   new shape.
3. **Switch** — deploy the code that reads and writes the new shape. Leave the
   old column or table in place.
4. **Contract** — after at least one full release, and only with a verified
   backup, ship a migration that drops the old object.

Checklist before any destructive migration:

- [ ] The previous release no longer reads the object
- [ ] `database/backup.sh` produced a dump and the restore drill passed
- [ ] The migration ran against a restored production dump in staging
- [ ] The transcript (timings, row counts, warnings) is attached to the change
- [ ] The previous backend JAR and frontend build remain available

Large tables:

- Flyway runs each migration in a transaction. On a table large enough that a
  blocking `CREATE INDEX` build matters, create the index with
  `CREATE INDEX CONCURRENTLY` in a change window, record it, and keep the
  forward migration for new environments. V29 uses a plain `CREATE INDEX`
  because the leave-request table is currently small; an index rollback is
  simply `DROP INDEX`.
- Backfill in batches (~10k rows per statement) and make every statement
  re-runnable; a failed backfill must not require a restore.

If a committed migration must be undone, write a new compensating migration.
Restoring the last verified dump is the fallback, and it loses everything
written since that dump — see [DEPLOYMENT.md](DEPLOYMENT.md#rollback).

## Email

Production uses SMTP with auth and STARTTLS. Startup fails fast when
`MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, or `MAIL_FROM` is
missing. Onboarding and verification links are one-time tokens; the raw token
is never stored, only its hash.

If SMTP is down:

- Registration and provisioning still succeed; onboarding reports
  `onboardingEmailSent=false`.
- There is no automatic retry/outbox. Fix SMTP, then deprovision and
  reprovision the employee to issue a fresh onboarding link, or use the
  password-reset flow.
- Never log or paste raw onboarding/reset links into tickets.

## Rate limits

`RateLimitFilter` applies per-IP in-memory windows:

| Path | Limit |
|------|-------|
| `/api/v1/auth/login` | 10 requests / 60 seconds |
| `/api/v1/auth/forgot-password` | 5 requests / 300 seconds |
| `/api/v1/auth/register` | 3 requests / 3600 seconds |

The limiter is per application instance (SEC-003). A multi-instance deployment
must add an equivalent limit at the proxy or a shared store before the second
instance receives traffic; the in-memory limiter remains a floor. The first-run
checklist in [DEPLOYMENT.md](DEPLOYMENT.md) enforces the check. Tests set
`RATE_LIMIT_ENABLED=false`; production keeps it enabled.

## Audit investigation

Tenant administrators and HR read `/dashboard/audit-log` (authority
`AUDIT_LOG_READ`). Platform administrators read `/dashboard/platform/audit`.
Audit rows are append-only and include `requestId`, `ipAddress`, `userAgent`,
actor type/id, action, entity, and sanitised metadata.

Useful queries (owner/migration role only; runtime RLS applies):

```sql
SELECT occurred_at, actor_type, actor_user_id, action, entity_type, entity_id,
       request_id, safe_metadata
FROM vrmhr_audit.audit_events
WHERE tenant_id = :tenant_id
ORDER BY occurred_at DESC
LIMIT 100;
```

`safe_metadata` intentionally omits names, emails, phone numbers, addresses,
birth dates, salary, Aadhaar, and PAN. Do not add them to "improve" an
investigation.

## Incident checklist

- **5xx spike:** check `/actuator/health`, database connectivity, recent
  migrations, and logs by `requestId`.
- **Login failures:** check lockout/rate-limit behaviour and the
  `login_attempts` trail; confirm SMTP only if reset mail is involved.
- **Cross-tenant concern:** capture the access token's tenant, the `requestId`,
  and the relevant audit rows. Do not query tenant tables with the owner role
  unless performing a documented recovery.
- **Suspected secret exposure:** rotate `APP_PLATFORM_ADMIN_PASSWORD`, SMTP
  credentials, JWT signing material, and database passwords; invalidate
  sessions by rotating the signing key; preserve logs.
- **Restore required:** follow the restore drill into a fresh database, verify
  row counts and Flyway version, then switch `DB_URL` during a maintenance
  window.

## Logging

Logs are structured; the `requestId`/correlation id is present in the response
header and audit rows. Production emits JSON via `logback-spring.xml`. Never
log passwords, tokens, cookies, or full personal records.
