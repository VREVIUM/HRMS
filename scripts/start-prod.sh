#!/usr/bin/env bash
# =============================================================================
# start-prod.sh — Vrevium HRIS Production Launcher (Linux)
# =============================================================================
# Starts the production backend (built JAR) and optionally serves the frontend
# static build. Designed to run as a non-root service user; systemd unit snippet
# printed with --help.
#
# Implements:
#   ARCHITECTURE.md — Credential Split (vrevium_app vs vrevium_runtime)
#   ARCHITECTURE.md — Linux JVM uses UTC; URL TimeZone handles Asia/Kolkata
#   SECURITY.md — Six required env vars validated fail-fast
#   SECURITY.md — APP_PLATFORM_ADMIN_PASSWORD required if placeholder hash exists
#   DATABASE_DESIGN.md — PostgreSQL 17 locked; Flyway owns migrations
#   ARCHITECTURE.md — prod profile: only /actuator/health exposed, Secure cookie
#
# Exit codes:
#   0  Success
#   1  Generic failure
#   2  Bad usage
#   3  Missing/invalid configuration
#   4  Missing dependency
#   5  Health check timeout
#   6  Port already in use
# =============================================================================

set -Eeuo pipefail

# ── Colors & logging ────────────────────────────────────────────────────────
if [[ -t 1 ]]; then
    C_RESET='\033[0m'; C_RED='\033[31m'; C_GREEN='\033[32m'; C_YELLOW='\033[33m'; C_BLUE='\033[34m'; C_GRAY='\033[90m'
else
    C_RESET=''; C_RED=''; C_GREEN=''; C_YELLOW=''; C_BLUE=''; C_GRAY=''
fi

log() {   # log <component> <level> <message>
    local comp="$1" level="$2" msg="$3" ts
    ts=$(date '+%H:%M:%S')
    local color="$C_RESET"
    case "$level" in
        INFO)  color="$C_GREEN" ;;
        WARN)  color="$C_YELLOW" ;;
        ERROR) color="$C_RED" ;;
        DEBUG) color="$C_GRAY" ;;
    esac
    printf '%b%s%b [%s][%s] %s%b\n' "$color" "$ts" "$C_RESET" "hris" "$comp" "$msg" "$C_RESET"
}
mask() {  # mask <value> [visible_chars=4]
    local v="$1" vis="${2:-4}"
    [[ -z "$v" ]] && { echo '****'; return; }
    [[ ${#v} -le $((vis*2)) ]] && { echo '****'; return; }
    echo "${v:0:vis}****${v: -vis}"
}

# ── Defaults & CLI ──────────────────────────────────────────────────────────
ENV_FILE="${ENV_FILE:-/etc/vrevium/hris.env}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$REPO_ROOT/backend"
FRONTEND_DIR="$REPO_ROOT/frontend"
PID_FILE="/var/run/vrevium-hris/backend.pid"
LOG_FILE="/var/log/vrevium-hris/backend.log"
FRONTEND_PID_FILE="/var/run/vrevium-hris/frontend.pid"
FRONTEND_LOG_FILE="/var/log/vrevium-hris/frontend.log"
SERVE_FRONTEND=1
FOREGROUND=0
BUILD=0
ACTION="start"

usage() {
    cat <<EOF
Usage: $(basename "$0") [options] [-- command...]

Options:
  --env-file PATH       Production env file (default: $ENV_FILE)
  --build               Build backend JAR before starting (mvn clean package -DskipTests)
  --serve-frontend      Build & serve frontend static files (default: on)
  --no-serve-frontend   Skip frontend; print reverse-proxy instructions instead
  --foreground          Run in foreground (logs to stdout), don't daemonize
  --stop                Gracefully stop the running service (SIGTERM, then SIGKILL)
  --status              Check if service is running and healthy
  --help                Show this help and exit

Environment:
  The env file must contain (at minimum):
    DB_URL, DB_USERNAME, DB_PASSWORD,
    APP_DB_RUNTIME_USERNAME, APP_DB_RUNTIME_PASSWORD, JWT_SECRET
  Optional/production:
    APP_PLATFORM_ADMIN_PASSWORD, FRONTEND_BASE_URL, CORS_ALLOWED_ORIGINS,
    SPRING_PROFILES_ACTIVE=prod (enforced), MAIL_*

  File must be chmod 600; script refuses world-readable files.

Systemd example (run with --help to see this):
  [Unit]
  Description=Vrevium HRIS Backend
  After=network.target postgresql.service
  Requires=postgresql.service

  [Service]
  Type=simple
  User=hrevium
  Group=hrevium
  EnvironmentFile=/etc/vrevium/hris.env
  ExecStart=$REPO_ROOT/scripts/start-prod.sh --foreground
  ExecStop=$REPO_ROOT/scripts/start-prod.sh --stop
  Restart=on-failure
  RestartSec=10
  LimitNOFILE=65536

  [Install]
  WantedBy=multi-user.target

EOF
    exit 2
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --env-file)     ENV_FILE="$2"; shift 2 ;;
            --build)        BUILD=1; shift ;;
            --serve-frontend) SERVE_FRONTEND=1; shift ;;
            --no-serve-frontend) SERVE_FRONTEND=0; shift ;;
            --foreground)   FOREGROUND=1; shift ;;
            --stop)         ACTION="stop"; shift ;;
            --status)       ACTION="status"; shift ;;
            --help)         usage ;;
            *)              log "init" "ERROR" "Unknown option: $1"; usage ;;
        esac
    done
}

# ── Helpers ─────────────────────────────────────────────────────────────────
require_cmd() {
    command -v "$1" >/dev/null 2>&1 || { log "init" "ERROR" "Required command '$1' not in PATH"; exit 4; }
}

load_env() {
    local file="$1"
    [[ -f "$file" ]] || { log "init" "ERROR" "Env file not found: $file"; exit 3; }
    # Check permissions
    local perms
    perms=$(stat -c '%a' "$file" 2>/dev/null || stat -f '%A' "$file" 2>/dev/null)
    if [[ "$perms" != "600" ]]; then
        log "init" "WARN" "Env file $file has permissions $perms (expected 600). Fix: chmod 600 $file"
        # Refuse if world-readable
        if [[ "$perms" =~ ..[4-7] ]]; then
            log "init" "ERROR" "Env file is world-readable — refusing to load secrets"
            exit 3
        fi
    fi
    # shellcheck disable=SC1090
    set -a; source "$file"; set +a
    log "init" "Loaded environment from $file"
}

check_required_vars() {
    local required=(
        DB_URL DB_USERNAME DB_PASSWORD
        APP_DB_RUNTIME_USERNAME APP_DB_RUNTIME_PASSWORD JWT_SECRET
    )
    local missing=()
    for v in "${required[@]}"; do
        val="${!v:-}"
        if [[ -z "$val" ]]; then
            missing+=("$v")
            log "init" "ERROR" "  $v = MISSING"
        else
            log "init" "INFO" "  $v = $(mask "$val")"
        fi
    done
    if [[ ${#missing[@]} -gt 0 ]]; then
        log "init" "ERROR" "Missing required variables: ${missing[*]}"
        exit 3
    fi

    # JWT_SECRET >= 32 bytes (UTF-8)
    local jwt_len
    jwt_len=$(printf '%s' "$JWT_SECRET" | wc -c)
    if [[ $jwt_len -lt 32 ]]; then
        log "init" "ERROR" "JWT_SECRET must be at least 32 bytes (current: $jwt_len bytes)"
        exit 3
    fi
    log "init" "INFO" "JWT_SECRET length OK: $jwt_len bytes"

    # Credential split enforcement
    if [[ "$DB_USERNAME" == "$APP_DB_RUNTIME_USERNAME" ]]; then
        log "init" "ERROR" "SECURITY VIOLATION: DB_USERNAME ($DB_USERNAME) equals APP_DB_RUNTIME_USERNAME ($APP_DB_RUNTIME_USERNAME)"
        log "init" "ERROR" "ARCHITECTURE.md — Credential Split: they MUST be different roles (vrevium_app vs vrevium_runtime)"
        exit 3
    fi
    log "init" "INFO" "Credential split OK: migration owner=$DB_USERNAME, runtime role=$APP_DB_RUNTIME_USERNAME"

    # Enforce prod profile
    if [[ "${SPRING_PROFILES_ACTIVE:-}" != "prod" ]]; then
        log "init" "WARN" "SPRING_PROFILES_ACTIVE is '${SPRING_PROFILES_ACTIVE:-unset}' — overriding to 'prod'"
        export SPRING_PROFILES_ACTIVE=prod
    fi
    log "init" "INFO" "Profile: $SPRING_PROFILES_ACTIVE"

    # APP_PLATFORM_ADMIN_PASSWORD check (warn; hard failure happens in backend if placeholder exists)
    if [[ -z "${APP_PLATFORM_ADMIN_PASSWORD:-}" ]]; then
        log "init" "WARN" "APP_PLATFORM_ADMIN_PASSWORD not set. If the seeded platform admin still has the V4 placeholder hash (CHANGE_ME_AT_RUNTIME), the backend will refuse to start on prod (PlatformAdminSeedGuard)."
    else
        log "init" "INFO" "  APP_PLATFORM_ADMIN_PASSWORD = $(mask "$APP_PLATFORM_ADMIN_PASSWORD")"
    fi
}

check_java() {
    require_cmd java
    local ver
    ver=$(java -version 2>&1 | head -n1)
    if ! echo "$ver" | grep -q 'version "21\.'; then
        log "init" "ERROR" "Java 21 required, found: $ver"
        exit 4
    fi
    log "init" "INFO" "Java OK: $ver"
}

check_maven() {
    require_cmd mvn
    log "init" "INFO" "Maven OK"
}

check_node() {
    if [[ $SERVE_FRONTEND -eq 1 ]]; then
        require_cmd node
        require_cmd npm
        log "init" "INFO" "Node OK: $(node --version)"
    fi
}

check_ports() {
    local backend_port=8080
    local frontend_port=5173
    local occupied=()
    if ss -ltn "sport = :$backend_port" 2>/dev/null | grep -q LISTEN; then
        occupied+=("backend:$backend_port")
    fi
    if [[ $SERVE_FRONTEND -eq 1 ]] && ss -ltn "sport = :$frontend_port" 2>/dev/null | grep -q LISTEN; then
        occupied+=("frontend:$frontend_port")
    fi
    if [[ ${#occupied[@]} -gt 0 ]]; then
        log "init" "ERROR" "Ports in use: ${occupied[*]}"
        exit 6
    fi
}

check_db_connectivity() {
    log "db" "INFO" "Testing database connectivity..."
    # Try to connect using psql if available, else use a quick Java check
    if command -v psql >/dev/null 2>&1; then
        if ! PGPASSWORD="$DB_PASSWORD" psql -h "$(echo "$DB_URL" | sed -E 's|.*//([^:/]+).*|\1|')" \
             -p "$(echo "$DB_URL" | sed -E 's|.*:([0-9]+)/.*|\1|')" \
             -U "$DB_USERNAME" -d "$(echo "$DB_URL" | sed -E 's|.*/([^?]+).*|\1|')" \
             -c "SELECT 1" >/dev/null 2>&1; then
            log "db" "ERROR" "Cannot connect to database at $DB_URL"
            exit 3
        fi
        log "db" "INFO" "Database reachable"
        # Optional: check for placeholder hash if psql available
        if [[ -n "${APP_PLATFORM_ADMIN_PASSWORD:-}" ]]; then
            local hash
            hash=$(PGPASSWORD="$DB_PASSWORD" psql -h "$(echo "$DB_URL" | sed -E 's|.*//([^:/]+).*|\1|')" \
                 -p "$(echo "$DB_URL" | sed -E 's|.*:([0-9]+)/.*|\1|')" \
                 -U "$DB_USERNAME" -d "$(echo "$DB_URL" | sed -E 's|.*/([^?]+).*|\1|')" \
                 -tAc "SELECT password_hash FROM vrmhr_sys.sys_platform_users WHERE email='platform-admin@vrevium.local'" 2>/dev/null || true)
            if [[ "$hash" == "CHANGE_ME_AT_RUNTIME" ]]; then
                log "db" "WARN" "Platform admin still has placeholder hash — APP_PLATFORM_ADMIN_PASSWORD will be used to rotate it on startup"
            fi
        fi
    else
        log "db" "WARN" "psql not available — skipping pre-flight DB connectivity check (backend will fail fast if unreachable)"
    fi
}

build_backend() {
    log "api" "INFO" "Building backend JAR (mvn clean package -DskipTests)..."
    pushd "$BACKEND_DIR" >/dev/null
    mvn -DskipTests clean package 2>&1 | tee -a "$LOG_FILE" | while IFS= read -r line; do
        log "api" "DEBUG" "$line"
    done
    popd >/dev/null
    log "api" "INFO" "Build complete"
}

find_jar() {
    local jar
    jar=$(find "$BACKEND_DIR/target" -maxdepth 1 -name 'vrevium-hris-*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' 2>/dev/null | head -n1)
    [[ -n "$jar" && -f "$jar" ]] || { log "api" "ERROR" "JAR not found in target/ — run with --build first"; exit 1; }
    echo "$jar"
}

start_backend() {
    local jar
    jar=$(find_jar)
    log "api" "INFO" "Starting backend: $jar"

    # Ensure log/pid directories exist
    mkdir -p "$(dirname "$LOG_FILE")" "$(dirname "$PID_FILE")"

    # Java opts: NO -Duser.timezone on Linux (ARCHITECTURE.md Decision 10)
    # URL carries TimeZone=Asia/Kolkata; Linux JVM default is UTC.
    local java_opts=(
        "-Dspring.profiles.active=prod"
        "-Dspring.config.location=file://$ENV_FILE"
    )

    if [[ $FOREGROUND -eq 1 ]]; then
        # Foreground: logs to stdout/stderr (systemd/journald captures)
        exec java "${java_opts[@]}" -jar "$jar"
    else
        # Background: redirect to log file
        nohup java "${java_opts[@]}" -jar "$jar" >>"$LOG_FILE" 2>&1 &
        local pid=$!
        echo "$pid" > "$PID_FILE"
        log "api" "INFO" "Backend started (PID $pid), logs: $LOG_FILE"
    fi
}

wait_for_backend_health() {
    local max_attempts=45  # ~90s
    local attempt=0
    log "api" "INFO" "Waiting for backend health endpoints..."
    while [[ $attempt -lt $max_attempts ]]; do
        if curl -fsS "http://localhost:8080/api/v1/health" >/dev/null 2>&1 \
           && curl -fsS "http://localhost:8080/actuator/health" >/dev/null 2>&1; then
            # Validate JSON content
            local h1 h2
            h1=$(curl -fsS "http://localhost:8080/api/v1/health" 2>/dev/null || echo '{}')
            h2=$(curl -fsS "http://localhost:8080/actuator/health" 2>/dev/null || echo '{}')
            if echo "$h1" | grep -q '"status":"UP"' && echo "$h1" | grep -q '"service":"vrevium-hris"' \
               && echo "$h2" | grep -q '"status":"UP"'; then
                log "api" "INFO" "Backend health checks passed"
                return 0
            fi
        fi
        # Check if process died
        if [[ -f "$PID_FILE" ]] && ! kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
            log "api" "ERROR" "Backend process died during startup"
            tail -n 80 "$LOG_FILE" || true
            return 1
        fi
        sleep 2
        ((attempt++))
    done
    log "api" "ERROR" "Backend health check timeout (90s)"
    tail -n 80 "$LOG_FILE" || true
    return 1
}

build_frontend() {
    log "web" "INFO" "Building frontend (npm ci && npm run build)..."
    pushd "$FRONTEND_DIR" >/dev/null
    npm ci 2>&1 | tee -a "$FRONTEND_LOG_FILE" | while IFS= read -r line; do
        log "web" "DEBUG" "$line"
    done
    npm run build 2>&1 | tee -a "$FRONTEND_LOG_FILE" | while IFS= read -r line; do
        log "web" "DEBUG" "$line"
    done
    popd >/dev/null
    log "web" "INFO" "Frontend build complete: $FRONTEND_DIR/dist"
}

serve_frontend() {
    local port=5173
    log "web" "INFO" "Serving frontend static files on port $port (npx serve)..."
    mkdir -p "$(dirname "$FRONTEND_PID_FILE")"
    nohup npx serve -s "$FRONTEND_DIR/dist" -l "$port" >>"$FRONTEND_LOG_FILE" 2>&1 &
    local pid=$!
    echo "$pid" > "$FRONTEND_PID_FILE"
    log "web" "INFO" "Frontend server PID: $pid, logs: $FRONTEND_LOG_FILE"

    # Quick health check
    local attempt=0
    while [[ $attempt -lt 15 ]]; do
        if curl -fsS "http://localhost:$port" >/dev/null 2>&1; then
            log "web" "INFO" "Frontend server ready"
            return 0
        fi
        sleep 1
        ((attempt++))
    done
    log "web" "ERROR" "Frontend server did not respond in time"
    return 1
}

print_reverse_proxy_instructions() {
    cat <<EOF

================================================================================
Frontend not served by this script (--no-serve-frontend).
Serve $FRONTEND_DIR/dist behind your reverse proxy (nginx, Caddy, Traefik, etc.).
Example nginx location:

    location / {
        root $FRONTEND_DIR/dist;
        try_files \$uri \$uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://localhost:8080;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

Ensure the proxy terminates TLS and sets the Secure flag on cookies.
The backend expects SPRING_PROFILES_ACTIVE=prod and sets refresh-cookie-secure=true.
================================================================================

EOF
}

stop_service() {
    log "init" "INFO" "Stopping Vrevium HRIS..."
    local stopped=0
    if [[ -f "$PID_FILE" ]]; then
        local pid
        pid=$(cat "$PID_FILE")
        if kill -0 "$pid" 2>/dev/null; then
            log "api" "INFO" "Sending SIGTERM to backend (PID $pid)"
            kill -TERM "$pid"
            local t=0
            while kill -0 "$pid" 2>/dev/null && [[ $t -lt 15 ]]; do
                sleep 1; ((t++))
            done
            if kill -0 "$pid" 2>/dev/null; then
                log "api" "WARN" "Backend did not terminate gracefully, sending SIGKILL"
                kill -KILL "$pid"
            fi
            stopped=1
        fi
    fi
    if [[ -f "$FRONTEND_PID_FILE" ]]; then
        local pid
        pid=$(cat "$FRONTEND_PID_FILE")
        if kill -0 "$pid" 2>/dev/null; then
            log "web" "INFO" "Stopping frontend (PID $pid)"
            kill -TERM "$pid"
            sleep 1
            if kill -0 "$pid" 2>/dev/null; then kill -KILL "$pid"; fi
            stopped=1
        fi
    fi
    if [[ $stopped -eq 1 ]]; then
        log "init" "INFO" "Stopped"
    else
        log "init" "WARN" "No running processes found"
    fi
}

status_service() {
    local running=0
    if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
        log "api" "INFO" "Backend running (PID $(cat "$PID_FILE"))"
        if curl -fsS "http://localhost:8080/actuator/health" | grep -q '"status":"UP"'; then
            log "api" "INFO" "Backend health: UP"
        else
            log "api" "WARN" "Backend health: DOWN or unreachable"
        fi
        running=1
    else
        log "api" "INFO" "Backend: not running"
    fi
    if [[ -f "$FRONTEND_PID_FILE" ]] && kill -0 "$(cat "$FRONTEND_PID_FILE")" 2>/dev/null; then
        log "web" "INFO" "Frontend running (PID $(cat "$FRONTEND_PID_FILE"))"
        running=1
    else
        log "web" "INFO" "Frontend: not running"
    fi
    return $running
}

# ── Main ────────────────────────────────────────────────────────────────────
main() {
    parse_args "$@"

    case "$ACTION" in
        stop)
            stop_service
            exit 0
            ;;
        status)
            status_service
            exit $?
            ;;
    esac

    log "init" "INFO" "═══════════════════════════════════════════════════════════"
    log "init" "INFO" "Vrevium HRIS — Production Startup"
    log "init" "INFO" "═══════════════════════════════════════════════════════════"

    # Load env (repo .env as fallback if /etc not found)
    if [[ ! -f "$ENV_FILE" && -f "$BACKEND_DIR/.env" ]]; then
        log "init" "WARN" "Env file $ENV_FILE not found, falling back to $BACKEND_DIR/.env"
        ENV_FILE="$BACKEND_DIR/.env"
    fi
    load_env "$ENV_FILE"

    # Pre-flight
    check_java
    check_maven
    check_node
    check_required_vars
    check_ports
    check_db_connectivity

    # Build if requested or JAR missing
    if [[ $BUILD -eq 1 || ! -f "$(find_jar 2>/dev/null || echo '')" ]]; then
        build_backend
    fi

    # Start backend
    start_backend
    if [[ $FOREGROUND -eq 0 ]]; then
        wait_for_backend_health || exit 5
    fi

    # Frontend
    if [[ $SERVE_FRONTEND -eq 1 ]]; then
        build_frontend
        serve_frontend || exit 5
    else
        print_reverse_proxy_instructions
    fi

    # Summary
    log "init" "INFO" "═══════════════════════════════════════════════════════════"
    log "init" "INFO" "Vrevium HRIS — Production Stack Ready"
    log "init" "INFO" "═══════════════════════════════════════════════════════════"
    log "init" "INFO" "Backend API:      https://<your-domain>/api/v1"
    log "init" "INFO" "Actuator Health:  https://<your-domain>/actuator/health"
    log "init" "INFO" "API Health:       https://<your-domain>/api/v1/health"
    if [[ $SERVE_FRONTEND -eq 1 ]]; then
        log "init" "INFO" "Frontend (direct): http://localhost:5173 (behind reverse proxy in prod)"
    fi
    log "init" "INFO" "Profile:          prod (enforced)"
    log "init" "INFO" "TLS/HTTPS:        Terminated by reverse proxy (Secure cookie, HSTS expected)"
    log "init" "INFO" "PID file:         $PID_FILE"
    log "init" "INFO" "Logs:             $LOG_FILE"
    log "init" "INFO" "═══════════════════════════════════════════════════════════"

    if [[ $FOREGROUND -eq 0 ]]; then
        log "init" "INFO" "Running in background. Use --stop to stop, --status to check."
        # Keep script alive to hold the background job (optional, but useful for debugging)
        # In systemd, Type=simple with ExecStart=... --foreground is preferred.
        wait
    fi
}

main "$@"