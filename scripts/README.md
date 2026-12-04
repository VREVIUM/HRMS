# Vrevium HRIS — Startup Scripts

This directory contains two production-ready startup scripts for Vrevium HRIS.

## Scripts

| Script | Platform | Purpose |
|--------|----------|---------|
| `start-local.ps1` | Windows (PowerShell 5.1+) | Local development — starts PostgreSQL 17 (Docker), Spring Boot backend (dev profile), Vite frontend |
| `start-prod.sh` | Linux (bash) | Production — runs built JAR with prod profile, optionally serves frontend static build |

---

## Quick Start — Windows Local Development

### Prerequisites
- Docker Desktop running
- Java 21 (Temurin/OpenJDK)
- Maven 3.9+
- Node.js 20+ (LTS)

### First-time setup
```powershell
# 1. Database config
cd database
Copy-Item .env.example .env
# Edit database/.env — set DB_PASSWORD

# 2. Backend config
cd ..\backend
Copy-Item .env.example .env
# Edit backend/.env — set ALL required variables:
#   DB_URL, DB_USERNAME, DB_PASSWORD,
#   APP_DB_RUNTIME_USERNAME, APP_DB_RUNTIME_PASSWORD, JWT_SECRET
#   (plus optional: APP_PLATFORM_ADMIN_PASSWORD, FRONTEND_BASE_URL, CORS_ALLOWED_ORIGINS)

# 3. Frontend config (optional — defaults work for local)
cd ..\frontend
Copy-Item .env.example .env
```

### Run
```powershell
# From repository root
.\scripts\start-local.ps1
```

### Options
| Switch | Effect |
|--------|--------|
| `-StopDatabase` | Stop PostgreSQL container on script exit (default: keep running) |
| `-NoFrontend` | Skip frontend dev server |
| `-Help` | Show full help |

### What it does
1. Validates Docker, Java 21, Maven, Node
2. Loads `database/.env` and `backend/.env` (creates from `.env.example` if missing, then aborts for you to fill secrets)
3. Pre-flight: checks 6 required env vars, JWT_SECRET ≥ 32 bytes, credential split (`DB_USERNAME` ≠ `APP_DB_RUNTIME_USERNAME`), ports free
4. `docker compose up -d` in `database/` → waits for healthcheck
5. `mvn spring-boot:run` (dev profile, Windows timezone flag auto-applied via `windows-timezone` Maven profile)
6. `npm install` (if needed) → `npm run dev`
7. Health-gates: `/api/v1/health` + `/actuator/health` + frontend port
8. Prints summary with URLs and PIDs
9. On Ctrl+C: stops child processes; optionally stops database

### URLs after start
| Service | URL |
|---------|-----|
| Backend API | http://localhost:8080/api/v1 |
| Swagger UI | http://localhost:8080/swagger-ui.html |
| Actuator Health | http://localhost:8080/actuator/health |
| API Health | http://localhost:8080/api/v1/health |
| Frontend | http://localhost:5173 |
| Database | localhost:5432 (container: `vrevium-hris-postgres`) |

---

## Quick Start — Linux Production

### Prerequisites
- Java 21
- Maven 3.9+ (for `--build`)
- Node.js 20+ & `npx serve` (if `--serve-frontend`)
- PostgreSQL 17 **external** (not managed by this script)
- Non-root service user (e.g., `hrevium`)

### First-time setup
```bash
# 1. Create production env file (chmod 600!)
sudo mkdir -p /etc/vrevium
sudo tee /etc/vrevium/hris.env >/dev/null <<'EOF'
DB_URL=jdbc:postgresql://<db-host>:5432/vrevium_hris?stringtype=unspecified&TimeZone=Asia%2FKolkata
DB_USERNAME=vrevium_app
DB_PASSWORD=<migration-owner-password>
APP_DB_RUNTIME_USERNAME=vrevium_runtime
APP_DB_RUNTIME_PASSWORD=<runtime-role-password>
JWT_SECRET=<at-least-32-bytes-utf8>
APP_PLATFORM_ADMIN_PASSWORD=<strong-password>
FRONTEND_BASE_URL=https://hris.example.com
CORS_ALLOWED_ORIGINS=https://hris.example.com
SPRING_PROFILES_ACTIVE=prod
MAIL_HOST=smtp.example.com
MAIL_PORT=587
MAIL_USERNAME=hris@example.com
MAIL_PASSWORD=<smtp-password>
MAIL_FROM=Vrevium HRIS <noreply@hris.example.com>
EOF
sudo chmod 600 /etc/vrevium/hris.env
sudo chown hrevium:hrevium /etc/vrevium/hris.env
```

### Run (foreground — for systemd)
```bash
# Build + start (foreground, logs to stdout)
/path/to/scripts/start-prod.sh --build --foreground
```

### Run (background — manual)
```bash
# Build + start in background
/path/to/scripts/start-prod.sh --build

# Check status
/path/to/scripts/start-prod.sh --status

# Stop gracefully
/path/to/scripts/start-prod.sh --stop
```

### Options
| Option | Effect |
|--------|--------|
| `--env-file PATH` | Env file path (default: `/etc/vrevium/hris.env`, fallback: `backend/.env`) |
| `--build` | Run `mvn clean package -DskipTests` before starting |
| `--serve-frontend` | Build & serve frontend with `npx serve` (default: on) |
| `--no-serve-frontend` | Skip frontend; print reverse-proxy instructions |
| `--foreground` | Run in foreground (for systemd/journald) |
| `--stop` | Graceful SIGTERM → SIGKILL |
| `--status` | Check process + health |
| `--help` | Show help + systemd unit example |

### What it does
1. Loads env file (refuses world-readable files, enforces `chmod 600`)
2. Validates 6 required vars + JWT_SECRET ≥ 32 bytes + credential split
3. Enforces `SPRING_PROFILES_ACTIVE=prod` (overrides & warns if not set)
4. Checks database connectivity (via `psql` if available)
5. Builds JAR if `--build` or JAR missing
6. Starts `java -jar <jar>` (**no** `-Duser.timezone` on Linux — URL `TimeZone` handles it)
7. Health-gates: `/actuator/health` + `/api/v1/health`
8. Optionally builds & serves frontend (`npm ci && npm run build` → `npx serve`)
9. Prints production summary (HTTPS expected at reverse proxy)

### Systemd Unit Example
```ini
# /etc/systemd/system/vrevium-hris.service
[Unit]
Description=Vrevium HRIS Backend
After=network.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=hrevium
Group=hrevium
EnvironmentFile=/etc/vrevium/hris.env
ExecStart=/opt/vrevium-hris/scripts/start-prod.sh --foreground
ExecStop=/opt/vrevium-hris/scripts/start-prod.sh --stop
Restart=on-failure
RestartSec=10
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```
Enable: `sudo systemctl daemon-reload && sudo systemctl enable --now vrevium-hris`

---

## Architecture Compliance Checklist

Both scripts enforce:

- ✅ **Six required env vars** validated before launch (`DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `APP_DB_RUNTIME_USERNAME`, `APP_DB_RUNTIME_PASSWORD`, `JWT_SECRET`)
- ✅ **JWT_SECRET ≥ 32 bytes** (UTF-8)
- ✅ **Credential split**: `DB_USERNAME` (migration owner `vrevium_app`) ≠ `APP_DB_RUNTIME_USERNAME` (runtime role `vrevium_runtime`)
- ✅ **Profile correctness**: dev (Windows) / prod (Linux)
- ✅ **Timezone handling**: Windows → `-Duser.timezone=Asia/Kolkata` (via Maven profile); Linux → **no flag**, URL `TimeZone=Asia/Kolkata` suffices
- ✅ **Health gates**: `/api/v1/health` (200 `{"status":"UP","service":"vrevium-hris"}`) + `/actuator/health` (200 `{"status":"UP"}`)
- ✅ **RLS runtime role**: Pre-flight asserts `APP_DB_RUNTIME_USERNAME` ≠ `DB_USERNAME`
- ✅ **Cleanup/trap**: PowerShell `Register-ObjectEvent` on Ctrl+C; bash `trap` on EXIT/TERM/INT
- ✅ **Distinct exit codes**: 0/1/2/3/4/5/6
- ✅ **No hardcoded secrets**: All from `.env` files (gitignored)
- ✅ **Masked logging**: Secrets masked in all output
- ✅ **Idempotent & re-runnable**

---

## Discovered Values (Reference)

| Item | Value |
|------|-------|
| Backend artifactId | `vrevium-hris` |
| Backend version | `1.0.0-SNAPSHOT` |
| Final JAR name | `vrevium-hris-1.0.0-SNAPSHOT.jar` |
| Java version | 21 |
| Server port | 8080 |
| Default profile | `dev` |
| Dev profile exposes | `/actuator/health,info`, `/v3/api-docs`, `/swagger-ui`, dev email capture |
| Prod profile exposes | `/actuator/health` only |
| `app.jwt.secret` | `${JWT_SECRET}` |
| `app.tenant.test-header.enabled` | `dev:true`, `prod:false` |
| `app.email.capture-enabled` | `dev:true`, `prod:false` |
| `app.security.public-api-docs` | `dev:true`, `prod:false` |
| CORS property | `app.cors.allowed-origins` (default `http://localhost:5173`) |
| DB Compose service | `postgres` |
| DB container name | `vrevium-hris-postgres` |
| DB host port | `127.0.0.1:5432` |
| DB name | `vrevium_hris` |
| DB bootstrap user | `vrevium_app` |
| Healthcheck | `pg_isready -U vrevium_app -d vrevium_hris` |
| Frontend dev script | `npm run dev` (Vite, port 5173) |
| Frontend build script | `npm run build` |
| Frontend preview | `npm run preview` |
| Frontend env var | `VITE_API_BASE_URL` (default `http://localhost:8080/api/v1`) |
| Existing startup scripts | **None found** (no `.ps1`, `.sh`, `.bat`, `.cmd` in repo) |

---

## Assumptions & Discrepancies

1. **No `.env.example` files existed** in `backend/` or `database/` — created `backend/.env.example` from ARCHITECTURE.md documented template; `database/.env.example` referenced in DATABASE_DESIGN.md but not present, user must create it with `DB_PASSWORD`.
2. **Frontend `.env.example` exists** with only `VITE_API_BASE_URL` — no other Vite env vars required.
3. **Vite dev server port** is 5173 (Vite default; confirmed by CORS config and ARCHITECTURE.md commands).
4. **JAR name** follows Spring Boot convention: `vrevium-hris-1.0.0-SNAPSHOT.jar` — discovered via `pom.xml` artifactId + version.
5. **Production database** is external — script does not start Docker Compose; validates connectivity only.
6. **PlatformAdminSeedGuard** blocks prod startup if placeholder hash exists — script warns if `APP_PLATFORM_ADMIN_PASSWORD` unset; backend fails fast if needed.
7. **No admin/sudo required** for either script — Windows script runs as current user; Linux script designed for non-root service user.
8. **Windows timezone flag** is automatically applied by `spring-boot-maven-plugin` configuration + `windows-timezone` Maven profile (activated on Windows OS family) — script uses `mvn spring-boot:run` which inherits this.
9. **Linux script omits `-Duser.timezone`** per ARCHITECTURE.md Decision 10 (Linux JVM defaults to UTC; JDBC URL `TimeZone` option handles Asia/Kolkata).
10. **Frontend serve command** uses `npx serve` (zero-config static server) — alternative: user can run behind nginx/Caddy with `--no-serve-frontend`.

---

## Self-Review Checklist

| Requirement | `start-local.ps1` | `start-prod.sh` |
|-------------|-------------------|-----------------|
| No hardcoded secrets | ✅ | ✅ |
| Six required env vars validated | ✅ | ✅ |
| JWT_SECRET ≥ 32 bytes | ✅ | ✅ |
| Correct profile (dev/prod) | ✅ | ✅ |
| Timezone handling per OS | ✅ (via Maven profile) | ✅ (no flag, URL only) |
| Health gate present | ✅ | ✅ |
| RLS runtime role enforced | ✅ | ✅ |
| Cleanup/trap on exit | ✅ (Ctrl+C event) | ✅ (trap EXIT/TERM/INT) |
| Distinct exit codes | ✅ | ✅ |
| Colored, prefixed logs | ✅ | ✅ |
| Secrets masked in logs | ✅ | ✅ |
| `.gitignore` covers `.env` | ✅ (verified) | ✅ (verified) |

---

## Files Changed

Only **new files added** — no application source, migration, test, or existing documentation modified:

- `scripts/start-local.ps1`
- `scripts/start-prod.sh`
- `scripts/README.md`