#!/usr/bin/env bash
# =============================================================================
# vrm-hris-start.sh - Vrevium HRIS Universal Launcher (Linux)
# =============================================================================
# Universal menu-driven script to manage Vrevium HRIS stack.
# Identical functionality to vrm-hris-start.ps1 (Windows PowerShell).
# =============================================================================

set -Eeuo pipefail

# ─── Colors & Logging ────────────────────────────────────────────────────────
if [[ -t 1 ]]; then
    C_RESET='\033[0m'; C_RED='\033[31m'; C_GREEN='\033[32m'; C_YELLOW='\033[33m'
    C_BLUE='\033[34m'; C_CYAN='\033[36m'; C_GRAY='\033[90m'; C_BOLD='\033[1m'
else
    C_RESET=''; C_RED=''; C_GREEN=''; C_YELLOW=''; C_BLUE=''; C_CYAN=''; C_GRAY=''; C_BOLD=''
fi

log() {
    local comp="$1" msg="$2" level="${3:-INFO}" ts
    ts=$(date '+%H:%M:%S')
    local color="$C_RESET"
    case "$level" in
        INFO)  color="$C_GREEN" ;;
        WARN)  color="$C_YELLOW" ;;
        ERROR) color="$C_RED" ;;
        DEBUG) color="$C_GRAY" ;;
    esac
    printf '%b%s%b [%s][%s] %s%b\n' "$color" "$ts" "$C_RESET" "vrm" "$comp" "$msg" "$C_RESET"
}
mask() { local v="$1" vis="${2:-4}"; [[ -z "$v" ]] && { echo '****'; return; }; [[ ${#v} -le $((vis*2)) ]] && { echo '****'; return; }; echo "${v:0:vis}****${v: -vis}"; }

# ─── Paths ────────────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="$REPO_ROOT/backend"
DATABASE_DIR="$REPO_ROOT/database"
FRONTEND_DIR="$REPO_ROOT/frontend"

DB_ENV="$DATABASE_DIR/.env"
DB_ENV_EXAMPLE="$DATABASE_DIR/.env.example"
BE_ENV="$BACKEND_DIR/.env"
BE_ENV_EXAMPLE="$BACKEND_DIR/.env.example"
FE_ENV="$FRONTEND_DIR/.env"
FE_ENV_EXAMPLE="$FRONTEND_DIR/.env.example"

PID_DIR="$REPO_ROOT/tmp/pids"
LOG_DIR="$REPO_ROOT/tmp/logs"
BACKUP_DIR="$REPO_ROOT/backups"

mkdir -p "$PID_DIR" "$LOG_DIR" "$BACKUP_DIR"

# ─── PID Management ──────────────────────────────────────────────────────────
pid_file() { echo "$PID_DIR/$1.pid"; }
log_file() { echo "$LOG_DIR/$1.log"; }

save_pid() { echo "$2" > "$(pid_file "$1")"; }
load_pid() { local f=$(pid_file "$1"); [[ -f "$f" ]] && cat "$f" || echo ""; }
remove_pid() { rm -f "$(pid_file "$1")"; }

is_running() { local pid="$1"; [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; }

stop_by_pid() {
    local name="$1" pid
    pid=$(load_pid "$name")
    if [[ -n "$pid" ]] && is_running "$pid"; then
        kill -TERM "$pid" 2>/dev/null
        local t=0
        while is_running "$pid" && [[ $t -lt 10 ]]; do sleep 1; t=$((t+1)); done
        is_running "$pid" && kill -KILL "$pid" 2>/dev/null
        log "$name" "Stopped (PID $pid)"
        return 0
    fi
    log "$name" "Not running" "WARN"
    return 0
}

port_owner() {
    local port="$1" pid=""
    if command -v ss >/dev/null 2>&1; then
        pid=$(ss -ltnpH "sport = :$port" 2>/dev/null | sed -n 's/.*pid=\([0-9]\+\).*/\1/p' | head -1 || true)
    fi
    if [[ -z "$pid" ]] && command -v lsof >/dev/null 2>&1; then
        pid=$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null | head -1 || true)
    fi
    if [[ -z "$pid" ]] && command -v fuser >/dev/null 2>&1; then
        pid=$(fuser -n tcp "$port" 2>/dev/null | tr -dc '0-9' || true)
    fi
    echo "$pid"
}

assert_port_free() {
    local port="$1" name="$2" owner tracked
    owner=$(port_owner "$port")
    [[ -z "$owner" ]] && return 0
    tracked=$(load_pid "$name")
    if [[ -n "$tracked" ]] && is_running "$tracked"; then
        if [[ "$owner" != "$tracked" ]]; then save_pid "$name" "$owner"; fi
        log "$name" "Already running (PID $owner) on port $port"
        return 1
    fi
    log "$name" "Port $port is already in use by PID $owner (untracked). Run 'Stop All' or stop that process first." "ERROR"
    exit 6
}

stop_port_owner() {
    local port="$1" name="$2" owner t=0
    owner=$(port_owner "$port")
    [[ -z "$owner" ]] && return 0
    is_running "$owner" || return 0
    kill -TERM "$owner" 2>/dev/null || true
    while is_running "$owner" && [[ $t -lt 5 ]]; do sleep 1; t=$((t+1)); done
    if is_running "$owner"; then
        kill -KILL "$owner" 2>/dev/null || true
    fi
    if is_running "$owner"; then
        log "$name" "Could not stop process PID $owner on port $port" "WARN"
    else
        log "$name" "Stopped process holding port $port (PID $owner)"
    fi
}

# ─── Environment Loading ─────────────────────────────────────────────────────
load_env_files() {
    # Backend .env
    [[ -f "$BE_ENV" ]] || { [[ -f "$BE_ENV_EXAMPLE" ]] && cp "$BE_ENV_EXAMPLE" "$BE_ENV" && log "init" "Created backend/.env from example - EDIT SECRETS" || { log "init" "Missing backend/.env" "ERROR"; exit 3; } }
    # Database .env
    [[ -f "$DB_ENV" ]] || { [[ -f "$DB_ENV_EXAMPLE" ]] && cp "$DB_ENV_EXAMPLE" "$DB_ENV" && log "init" "Created database/.env from example - SET DB_PASSWORD" || { log "init" "Missing database/.env" "ERROR"; exit 3; } }
    # Frontend .env
    [[ -f "$FE_ENV" ]] || [[ ! -f "$FE_ENV_EXAMPLE" ]] || cp "$FE_ENV_EXAMPLE" "$FE_ENV"

    # Load into environment
    for f in "$BE_ENV" "$DB_ENV" "$FE_ENV"; do
        [[ -f "$f" ]] || continue
        while IFS= read -r line; do
            line="${line%$'\r'}"  # .env files may use CRLF; drop the trailing CR
            [[ "$line" =~ ^\s*# ]] && continue
            [[ "$line" =~ ^\s*$ ]] && continue
            if [[ "$line" =~ ^\s*([^#=\s]+)\s*=\s*(.*)$ ]]; then
                local n="${BASH_REMATCH[1]}" v="${BASH_REMATCH[2]}"
                v="${v%%#*}"  # strip inline comments
                v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"  # strip quotes
                [[ -n "$n" && -n "$v" ]] && export "$n"="$v"
            fi
        done < "$f"
    done
}

# ─── Pre-flight Checks ──────────────────────────────────────────────────────
check_deps() {
    local miss=()
    for c in docker mvn java node npm; do command -v "$c" >/dev/null 2>&1 || miss+=("$c"); done
    [[ ${#miss[@]} -eq 0 ]] || { log "init" "Missing: ${miss[*]}" "ERROR"; exit 4; }
    java -version 2>&1 | grep -q 'version "21\.' || { log "init" "Java 21 required" "ERROR"; exit 4; }
    docker info >/dev/null 2>&1 || { log "init" "Docker daemon not running" "ERROR"; exit 4; }
}

check_required_vars() {
    local req=(DB_URL DB_USERNAME DB_PASSWORD APP_DB_RUNTIME_USERNAME APP_DB_RUNTIME_PASSWORD JWT_SECRET)
    local miss=()
    for v in "${req[@]}"; do [[ -z "${!v:-}" ]] && miss+=("$v"); done
    [[ ${#miss[@]} -eq 0 ]] || { log "init" "Missing: ${miss[*]}" "ERROR"; log "init" "Edit backend/.env and database/.env" "ERROR"; exit 3; }
    local jwt_len; jwt_len=$(printf '%s' "$JWT_SECRET" | wc -c)
    [[ $jwt_len -ge 32 ]] || { log "init" "JWT_SECRET must be >= 32 bytes" "ERROR"; exit 3; }
    [[ "$DB_USERNAME" != "$APP_DB_RUNTIME_USERNAME" ]] || { log "init" "SECURITY: DB_USERNAME == APP_DB_RUNTIME_USERNAME (must differ: vrevium_app vs vrevium_runtime)" "ERROR"; exit 3; }
}

check_ports() {
    local busy=()
    for port in 8080 5173 5432; do ss -ltn "sport = :$port" 2>/dev/null | grep -q LISTEN && busy+=("$port"); done
    [[ ${#busy[@]} -eq 0 ]] || log "init" "Ports busy: ${busy[*]}" "WARN"
}

# ─── Docker Database ────────────────────────────────────────────────────────
start_database() {
    log "db" "Starting PostgreSQL 17..."
    cd "$DATABASE_DIR"
    docker compose up -d
    log "db" "Waiting for healthcheck..."
    for i in {1..45}; do
        local st; st=$(docker inspect --format='{{.State.Health.Status}}' vrevium-hris-postgres 2>/dev/null || true)
        [[ "$st" == "healthy" ]] && { log "db" "PostgreSQL 17 is healthy"; return; }
        sleep 2
    done
    log "db" "Healthcheck timeout" "ERROR"; docker compose logs postgres; exit 5
}

stop_database() {
    log "db" "Stopping PostgreSQL..."
    cd "$DATABASE_DIR" && docker compose stop
    log "db" "Stopped"
}

remove_database() {
    log "db" "Removing database container and volume..."
    cd "$DATABASE_DIR" && docker compose down -v
    log "db" "Removed"
}

database_status() {
    local st; st=$(docker inspect --format='{{.State.Status}} (Health: {{.State.Health.Status}})' vrevium-hris-postgres 2>/dev/null || true)
    [[ -n "$st" ]] && log "db" "Status: $st" || log "db" "Not running" "WARN"
}

# ─── Backend ────────────────────────────────────────────────────────────────
build_backend() {
    log "api" "Building backend JAR..."
    cd "$BACKEND_DIR"
    mvn -DskipTests clean package 2>&1 | tee "$(log_file backend-build)" | tail -20
    local jar; jar=$(find "$BACKEND_DIR/target" -maxdepth 1 -name 'vrevium-hris-*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' | head -1)
    [[ -f "$jar" ]] || { log "api" "JAR not found after build" "ERROR"; exit 1; }
    echo "$jar"
}

start_backend() {
    assert_port_free 8080 backend || return 0
    if ! find "$BACKEND_DIR/target" -maxdepth 1 -name 'vrevium-hris-*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' 2>/dev/null | grep -q .; then
        build_backend >/dev/null
    fi
    local jar; jar=$(find "$BACKEND_DIR/target" -maxdepth 1 -name 'vrevium-hris-*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' | head -1)

    local dbUrl="$DB_URL" rtUser="$APP_DB_RUNTIME_USERNAME" rtPass="$APP_DB_RUNTIME_PASSWORD"
    local migUser="$DB_USERNAME" migPass="$DB_PASSWORD" jwt="$JWT_SECRET"
    local cors="${CORS_ALLOWED_ORIGINS:-}" feBase="${FRONTEND_BASE_URL:-}" platPass="${APP_PLATFORM_ADMIN_PASSWORD:-}"

    local args=(
        "-Dspring.profiles.active=dev"
        "-Dspring.datasource.hikari.initialization-fail-timeout=0"
        "-Dspring.datasource.url=$dbUrl"
        "-Dspring.datasource.username=$rtUser"
        "-Dspring.datasource.password=$rtPass"
        "-Dspring.flyway.url=$dbUrl"
        "-Dspring.flyway.user=$migUser"
        "-Dspring.flyway.password=$migPass"
        "-Dspring.flyway.placeholders.runtimePassword=$rtPass"
        "-Dapp.jwt.secret=$jwt"
        "-Dapp.cors.allowed-origins=$cors"
        "-Dapp.auth.frontend-base-url=$feBase"
        "-Dapp.platform-admin.password=$platPass"
        -jar "$jar"
    )

    # Pre-flight: confirm the runtime role can log in before starting Java, so a
    # password mismatch fails loudly here instead of inside the Spring context.
    # Skip when the role does not exist yet (fresh DB): Flyway V6 creates it.
    local roleExists; roleExists=$(docker exec vrevium-hris-postgres psql -U "$DB_USERNAME" -d vrevium_hris -tAc "SELECT count(*) FROM pg_roles WHERE rolname='$rtUser';" 2>/dev/null || echo 0)
    if [[ "$roleExists" == "1" ]] && ! PGPASSWORD="$rtPass" docker exec -e PGPASSWORD vrevium-hris-postgres psql -h 127.0.0.1 -U "$rtUser" -d vrevium_hris -tAc "SELECT 1;" >/dev/null 2>&1; then
        log "api" "PRE-FLIGHT FAILED: $rtUser cannot log in with APP_DB_RUNTIME_PASSWORD. Not starting the backend." "ERROR"
        exit 1
    fi

    local logf=$(log_file backend) errf=$(log_file backend-error)
    nohup java "${args[@]}" >"$logf" 2>"$errf" &
    local pid=$!
    save_pid backend "$pid"
    log "api" "Started (PID $pid) - Log: $logf"

    for i in {1..60}; do
        kill -0 "$(load_pid backend)" 2>/dev/null || { log "api" "Process died" "ERROR"; tail -50 "$(log_file backend)"; exit 1; }
        if curl -fsS "http://localhost:8080/api/v1/health" >/dev/null 2>&1; then
            local h1; h1=$(curl -fsS "http://localhost:8080/api/v1/health" 2>/dev/null || echo '{}')
            if echo "$h1" | grep -q '"status":"UP"' && echo "$h1" | grep -q '"service":"vrevium-hris"'; then
                local owner; owner=$(port_owner 8080)
                if [[ -n "$owner" ]]; then save_pid backend "$owner"; fi
                log "api" "Health check passed."
    # Show Flyway migration status
    local fver
    fver=$(docker exec vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris -c 'SELECT version, description, success, installed_on FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 5;' 2>/dev/null | tail -n +2)
    if [[ -n "$fver" ]]; then
        echo -e "${C_BOLD} DATABASE MIGRATION STATUS${C_RESET}"
        echo -e "${C_GRAY}============================================================${C_RESET}"
        echo -e "$fver"
        echo -e "${C_GRAY}============================================================${C_RESET}"
    else
        echo -e "${C_YELLOW}Flyway status: unavailable${C_RESET}"
    fi
    echo -e "${C_BOLD} Backend Log Tail (last 10 flyway lines)${C_RESET}"
    grep -i "flyway" "$LOG_DIR/backend.log" | tail -n 10
    log "api" "Last 20 lines of backend log:"; tail -n 20 "$(log_file backend)"; return
            fi
        fi
        sleep 2
    done
    log "api" "Health check timeout" "ERROR"; tail -80 "$(log_file backend)"; exit 5
}

stop_backend() { stop_by_pid backend; remove_pid backend; stop_port_owner 8080 backend; }

backend_status() {
    local pid owner; pid=$(load_pid backend)
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
        if curl -fsS "http://localhost:8080/api/v1/health" | grep -q '"status":"UP"'; then
            log "api" "Running (PID $pid) - Healthy"
        else
            log "api" "Running (PID $pid) - Health check failed" "WARN"
        fi
    else
        owner=$(port_owner 8080)
        if [[ -n "$owner" ]]; then
            if curl -fsS "http://localhost:8080/api/v1/health" | grep -q '"status":"UP"'; then
                log "api" "Running (PID $owner, untracked) - Healthy"
            else
                log "api" "Port 8080 held by PID $owner (untracked) - health check failed" "WARN"
            fi
        else
            log "api" "Not running" "WARN"
        fi
    fi
}

follow_backend_logs() { tail -f "$(log_file backend)"; }
follow_backend_error_logs() { tail -f "$(log_file backend-error)"; }

# ─── Frontend ───────────────────────────────────────────────────────────────
start_frontend() {
    assert_port_free 5173 frontend || return 0
    [[ -d "$FRONTEND_DIR/node_modules" ]] || { log "web" "Installing npm deps..."; cd "$FRONTEND_DIR"; npm install 2>&1 | tee "$(log_file frontend-install)" | tail -10; }
    local logf=$(log_file frontend) errf=$(log_file frontend-error)
    cd "$FRONTEND_DIR"
    nohup npm run dev >"$logf" 2>"$errf" &
    local pid=$!
    save_pid frontend "$pid"
    log "web" "Started (PID $pid) - Log: $logf"

    for i in {1..30}; do
        local tracked owner
        tracked=$(load_pid frontend)
        owner=$(port_owner 5173)
        if ! is_running "$tracked" && [[ -z "$owner" ]]; then
            log "web" "Process died" "ERROR"; tail -50 "$(log_file frontend)"; tail -20 "$(log_file frontend-error)"; exit 1
        fi
        if curl -fsS "http://localhost:5173" >/dev/null 2>&1; then
            owner=$(port_owner 5173)
            if [[ -n "$owner" ]]; then save_pid frontend "$owner"; fi
            log "web" "Ready"; return
        fi
        sleep 2
    done
    log "web" "Health timeout" "ERROR"; tail -80 "$(log_file frontend)"; exit 5
}

stop_frontend() { stop_by_pid frontend; remove_pid frontend; stop_port_owner 5173 frontend; }

frontend_status() {
    local pid owner; pid=$(load_pid frontend)
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
        log "web" "Running (PID $pid)"
    else
        owner=$(port_owner 5173)
        if [[ -n "$owner" ]]; then
            log "web" "Running (PID $owner, untracked)"
        else
            log "web" "Not running" "WARN"
        fi
    fi
}
follow_frontend_logs() { tail -f "$(log_file frontend)"; }

# ─── Full Stack ─────────────────────────────────────────────────────────────
start_all() { log "init" "Starting full stack..."; start_database; start_backend; start_frontend; show_summary; }
stop_all() { log "init" "Stopping all..."; stop_frontend; stop_backend; stop_database; log "init" "All stopped"; }
restart_all() { stop_all; sleep 3; start_all; }

show_summary() {
    echo ""
    echo -e "${C_CYAN}============================================================${C_RESET}"
    echo -e "${C_CYAN}  VREVIUM HRIS - Stack Ready${C_RESET}"
    echo -e "${C_CYAN}============================================================${C_RESET}"
    log "init" "Backend API:      http://localhost:8080/api/v1"

    log "init" "Swagger UI:       http://localhost:8080/swagger-ui.html"
    log "init" "Actuator Health:  http://localhost:8080/actuator/health"
    log "init" "API Health:       http://localhost:8080/api/v1/health"
    log "init" "Frontend:         http://localhost:5173"
    log "init" "Database:         localhost:5432 (container: vrevium-hris-postgres)"
    local b; b=$(port_owner 8080); [[ -z "$b" ]] && b=$(load_pid backend)
    local f; f=$(port_owner 5173); [[ -z "$f" ]] && f=$(load_pid frontend)
    [[ -n "$b" ]] && log "init" "Backend PID:      $b"
    [[ -n "$f" ]] && log "init" "Frontend PID:     $f"
    echo -e "${C_GRAY}------------------------------------------------------------${C_RESET}"
    # Show Flyway migration summary from backend log
    if [[ -f "$LOG_DIR/backend.log" ]]; then
        echo -e "${C_BOLD} Flyway${C_RESET}"
        grep -i "flyway" "$LOG_DIR/backend.log" | tail -n 10
    fi
    log "init" "Press Ctrl+C to stop all"
    echo -e "${C_CYAN}============================================================${C_RESET}"
}

show_full_status() { database_status; backend_status; frontend_status; }

# ─── Backup/Restore ─────────────────────────────────────────────────────────
backup_database() {
    local ts; ts=$(date '+%Y%m%d-%H%M%S')
    local name="vrevium_hris_$ts.dump"
    local file="$BACKUP_DIR/$name"
    local remote="/tmp/$name"
    log "db" "Backing up to $file..."
    if ! docker exec vrevium-hris-postgres pg_dump -U vrevium_app -d vrevium_hris -Fc -f "$remote"; then
        docker exec vrevium-hris-postgres rm -f "$remote" 2>/dev/null || true
        log "db" "Backup failed: pg_dump returned an error" "ERROR"
        return 1
    fi
    # Verify the archive is readable before reporting success.
    if ! docker exec vrevium-hris-postgres pg_restore -l "$remote" >/dev/null; then
        docker exec vrevium-hris-postgres rm -f "$remote" 2>/dev/null || true
        log "db" "Backup failed: pg_restore cannot read the new archive" "ERROR"
        return 1
    fi
    if ! docker cp "vrevium-hris-postgres:$remote" "$file"; then
        docker exec vrevium-hris-postgres rm -f "$remote" 2>/dev/null || true
        rm -f "$file"
        log "db" "Backup failed: could not copy the archive out of the container" "ERROR"
        return 1
    fi
    docker exec vrevium-hris-postgres rm -f "$remote" 2>/dev/null || true
    log "db" "Backup complete and verified: $file ($(du -h "$file" | cut -f1))"
}

list_backups() {
    [[ -d "$BACKUP_DIR" ]] || { log "db" "No backups found" "WARN"; return; }
    find "$BACKUP_DIR" -name '*.dump' -printf '%f\t%s\t%TY-%Tm-%Td %TH:%TM\n' | sort -r | while IFS=$'\t' read -r name size date; do
        log "db" "$name - $((size/1024/1024)) MB - $date"
    done
}

restore_database() {
    local files=($(find "$BACKUP_DIR" -name '*.dump' -printf '%T@\t%p\n' | sort -rn | cut -f2-))
    [[ ${#files[@]} -eq 0 ]] && { log "db" "No backups" "WARN"; return; }
    echo "Available backups:"
    for i in "${!files[@]}"; do echo "  $((i+1)). $(basename "${files[i]}")"; done
    read -p "Select (1-${#files[@]}) or 0: " choice
    [[ "$choice" =~ ^[0-9]+$ ]] && [[ $choice -ge 1 && $choice -le ${#files[@]} ]] || { log "db" "Cancelled" "WARN"; return; }
    local file="${files[$((choice-1))]}"
    local remote="/tmp/vrevium_restore.dump"
    log "db" "Restoring from $file..."
    log "db" "Tip: stop the backend first (menu option 6) so it cannot hold locks on objects being replaced." "WARN"
    if ! docker cp "$file" "vrevium-hris-postgres:$remote"; then
        log "db" "Restore failed: could not copy the archive into the container" "ERROR"
        return 1
    fi
    # Validate the archive before touching the live database.
    if ! docker exec vrevium-hris-postgres pg_restore -l "$remote" >/dev/null; then
        docker exec vrevium-hris-postgres rm -f "$remote" 2>/dev/null || true
        log "db" "Restore aborted: $(basename "$file") is corrupt or truncated" "ERROR"
        return 1
    fi
    # --single-transaction makes the restore all-or-nothing.
    if docker exec vrevium-hris-postgres pg_restore -U vrevium_app -d vrevium_hris --clean --if-exists --no-owner --no-privileges --single-transaction "$remote"; then
        local version
        version=$(docker exec vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris -tAc "select version from public.flyway_schema_history where success order by installed_rank desc limit 1" 2>/dev/null || echo "?")
        log "db" "Restore complete: $(basename "$file") (Flyway schema version $version)"
    else
        log "db" "Restore failed; the database was left unchanged (transaction rolled back)" "ERROR"
    fi
    docker exec vrevium-hris-postgres rm -f "$remote" 2>/dev/null || true
}

# ─── Menu System ────────────────────────────────────────────────────────────
show_banner() {
    if [[ -t 1 ]]; then clear; fi
    echo -e "${C_CYAN}================================================================${C_RESET}"
    echo -e "${C_CYAN}  VREVIUM HRIS LAUNCHER  v1.0.0${C_RESET}"
    echo -e "${C_CYAN}  Multi-tenant SaaS HR Platform for India${C_RESET}"
    echo -e "${C_CYAN}================================================================${C_RESET}"
}

section() {
    echo ""
    echo -e "${C_YELLOW}  ${1^^}${C_RESET}"
    echo -e "${C_GRAY}  ----------------------------------------------------${C_RESET}"
}

show_menu() {
    show_banner
    section "Database"
    echo "    1. Start Database"
    echo "    2. Stop Database"
    echo "    3. Remove Database + Volumes"
    echo "    4. Database Status"

    section "Backend"
    echo "    5. Start Backend"
    echo "    6. Stop Backend"
    echo "    7. Backend Status"
    echo "    8. Follow Backend Logs"
    echo "    9. Follow Backend Error Logs"

    section "Frontend"
    echo "   10. Start Frontend"
    echo "   11. Stop Frontend"
    echo "   12. Frontend Status"
    echo "   13. Follow Frontend Logs"

    section "Full Stack"
    echo "   14. Start All (Database + Backend + Frontend)"
    echo "   15. Stop All"
    echo "   16. Restart All"
    echo "   17. Show Full Status"

    section "Database Management"
    echo "   18. Backup Database"
    echo "   19. List Backups"
    echo "   20. Restore Database"

    echo ""
    echo -e "${C_RED}    0. Exit${C_RESET}"
    echo ""
}

run_action() {
    case "$1" in
        1) start_database ;;
        2) stop_database ;;
        3) remove_database ;;
        4) database_status ;;
        5) start_backend ;;
        6) stop_backend ;;
        7) backend_status ;;
        8) follow_backend_logs ;;
        9) tail -f "$(log_file backend-error)" ;;
        10) start_frontend ;;
        11) stop_frontend ;;
        12) frontend_status ;;
        13) tail -f "$(log_file frontend)" ;;
        14) start_all ;;
        15) stop_all ;;
        16) restart_all ;;
        17) show_full_status ;;
        18) backup_database ;;
        19) list_backups ;;
        20) restore_database ;;
        0) log "init" "Goodbye!"; exit 0 ;;
        *) log "init" "Invalid choice" "WARN" ;;
    esac
}

# ─── Non-interactive Actions ────────────────────────────────────────────────
run_non_interactive() {
    case "$ACTION" in
        start-all) start_all ;;
        stop-all) stop_all ;;
        restart-all) restart_all ;;
        status) show_full_status ;;
        start-db) start_database ;;
        stop-db) stop_database ;;
        remove-db) remove_database ;;
        db-status) database_status ;;
        start-backend) start_backend ;;
        stop-backend) stop_backend ;;
        backend-status) backend_status ;;
        start-frontend) start_frontend ;;
        stop-frontend) stop_frontend ;;
        frontend-status) frontend_status ;;
        backup-db) backup_database ;;
        list-backups) list_backups ;;
        restore-db) restore_database ;;
        *) log "init" "Unknown action: $ACTION" "ERROR"; exit 2 ;;
    esac
}

# ─── Main ───────────────────────────────────────────────────────────────────
usage() {
    cat <<EOF
Usage: $0 [options] [action]

Options:
  --no-menu       Run non-interactive action
  --action NAME   Non-interactive action to run
  --help          Show this help

Actions (for non-interactive use):
  start-all, stop-all, restart-all, status
  start-db, stop-db, remove-db, db-status
  start-backend, stop-backend, backend-status
  start-frontend, stop-frontend, frontend-status
  backup-db, list-backups, restore-db

Interactive mode (default): Shows menu with options 1-20.
EOF
    exit 0
}

# Parse args
ACTION=""
NO_MENU=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --help|-h) usage ;;
        --no-menu) NO_MENU=1 ;;
        --action) ACTION="$2"; shift ;;
        *) log "init" "Unknown option: $1" "ERROR"; usage ;;
    esac
    shift
done

# ─── Entry Point ────────────────────────────────────────────────────────────
load_env_files
check_deps
check_required_vars

if [[ -n "$ACTION" ]]; then
    run_non_interactive
    exit 0
fi

# Interactive menu
while true; do
    show_menu
    read -p "Select option (0-20): " choice
    [[ "$choice" =~ ^[0-9]+$ ]] && run_action "$choice" || log "init" "Invalid input" "WARN"
    [[ "$choice" != "0" ]] && { echo ""; read -p "Press Enter to continue..."; }
done