# Phase 13 RCA: "Services Unavailable" on Local Startup

## Summary

The frontend showed "Services Unavailable" because the backend never finished starting. Flyway stopped during the migration chain, so the Spring context failed and nothing answered on port 8080. The fix has three parts: a Flyway placeholder syntax change, a corrected V6 migration, and a runtime-credential sync in the launcher scripts. Local startup now applies V1–V71 on a fresh database and the backend comes up.

## Root causes

### 1. Flyway placeholder collided with Spring's `${...}` syntax

`V6__create_runtime_role.sql` set the runtime role password with `PASSWORD '${runtimePassword}'`. Spring resolves `${...}` in `application.yml`, and Flyway also treats `${...}` as a placeholder. The SQL comment in V6 mentioned the same placeholder text. Flyway substitutes placeholders inside comments too, so the migration failed with a syntax error at V6 during startup.

Fix:
- `application.yml` now sets Flyway's placeholder delimiters to `#{` and `}`, so Flyway no longer shares Spring's syntax.
- `V6__create_runtime_role.sql` uses `PASSWORD '#{runtimePassword}'`.
- The V6 header comment no longer contains the placeholder text.

### 2. Runtime credential was sent with a trailing carriage return

`backend/.env` uses CRLF line endings. The bash launcher's `.env` loader used `read`, which kept the trailing `\r` on each value. `APP_DB_RUNTIME_PASSWORD` therefore reached Postgres with an extra character, so `vrevium_runtime` failed `password authentication failed` even though the role had been created from the correct value.

Fix: the bash loader strips a trailing `\r` from each line before parsing. The PowerShell loader already trims values.

### 3. Flyway did not receive the runtime password placeholder

The launcher passed the migration owner's credentials to Flyway but not `runtimePassword`, so V6 had no value to substitute.

Fix: both launchers pass `-Dspring.flyway.placeholders.runtimePassword=$rtPass`.

## Earlier symptom: V46 checksum mismatch

An earlier local database failed Flyway validation with a checksum mismatch on migration V46, meaning the applied history no longer matched the files. Dropping the local database volume and reapplying the chain from V1 resolved it. The clean reset is needed only for local databases where the applied history no longer matches the files.

## Runtime-role pre-flight

Both launchers now check that `vrevium_runtime` can log in before starting Java, so a credential mismatch fails at startup with a clear message. The check is skipped when the role does not exist yet (a fresh database), because Flyway V6 creates the role.

## Platform admin seed

`V71__update_platform_admin_credentials.sql` updates seed row `…0301` to `vrevium@gmail.com`, the BCrypt hash for the platform admin password, the display name `Vrevium Super Admin`, and ACTIVE status. The role stays `PLATFORM_ADMIN`.

## Verification

- Clean database volume, `start-all`: Flyway reports `Successfully applied 73 migrations ... now at version v71`.
- Spring context starts and `/api/v1/health` returns 200.
- `vrevium_runtime` logs in with the `.env` password.
- `POST /api/v1/auth/login` for `vrevium@gmail.com` returns 200 with a JWT whose payload includes `PLATFORM_ADMIN`.
- CORS preflight from `http://localhost:5173` returns `Access-Control-Allow-Origin: http://localhost:5173`.

Not verified: no browser session was run, so the absence of the "Services Unavailable" banner was not observed visually.

## Operator notes

- Do not put the runtime password in comments in any migration; Flyway substitutes placeholders everywhere.
- Keep `APP_DB_RUNTIME_PASSWORD` in `backend/.env` and `database/.env` consistent with the role; the pre-flight will catch a mismatch on an existing database.
- Reset the local volume with `docker compose down -v` in `database/` only if the Flyway history does not match the migration files.
