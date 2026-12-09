<#
.SYNOPSIS
    Vrevium HRIS Universal Launcher - Menu-driven management for database, backend, and frontend

.DESCRIPTION
    Universal script to manage Vrevium HRIS stack with a consistent menu interface.
    Supports Windows (PowerShell) and Linux (Bash) with identical functionality.

.NOTES
    Author: Vrevium HRIS Team
    Version: 1.0.0
    Exit codes: 0=success, 1=error, 2=bad usage, 3=config error, 4=dependency missing, 5=timeout, 6=port in use
#>

[CmdletBinding()]
param(
    [switch]$NoMenu,
    [string]$Action,
    [switch]$Help
)

# ─── Strict mode ────────────────────────────────────────────────────────────
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ─── Colors & Logging ───────────────────────────────────────────────────────
try { $isTTY = -not [System.Console]::IsOutputRedirected } catch { $isTTY = $false }

# ConsoleColor names understood by Write-Host -ForegroundColor.
# Using the native enum avoids raw ANSI escapes (which PowerShell 5.1
# renders literally as "33[36m") and keeps output readable everywhere.
$Color = @{
    RESET  = 'White'
    RED    = 'Red'
    GREEN  = 'Green'
    YELLOW = 'Yellow'
    BLUE   = 'Blue'
    CYAN   = 'Cyan'
    GRAY   = 'DarkGray'
    WHITE  = 'White'
}

function Log {
    param([string]$Component, [string]$Message, [string]$Level = 'INFO')
    $ts = Get-Date -Format 'HH:mm:ss'
    $prefix = "[vrm][$Component]"
    $consoleColor = switch ($Level) {
        'ERROR' { $Color.RED }
        'WARN'  { $Color.YELLOW }
        'DEBUG' { $Color.GRAY }
        default { $Color.GREEN }
    }
    if ($isTTY) {
        Write-Host "$ts $prefix $Message" -ForegroundColor $consoleColor
    } else {
        Write-Host "$ts $prefix [$Level] $Message"
    }
}

function Mask {
    param([string]$Value, [int]$Visible = 4)
    if (-not $Value -or $Value.Length -le $Visible * 2) { return '****' }
    return $Value.Substring(0, $Visible) + '****' + $Value.Substring($Value.Length - $Visible)
}

function Show-Banner {
    if ($isTTY) {
        try { Clear-Host } catch { }
    }
    $rule = '=' * 64
    Write-Host $rule -ForegroundColor $Color.CYAN
    Write-Host '  VREVIUM HRIS LAUNCHER  v1.0.0' -ForegroundColor $Color.CYAN
    Write-Host '  Multi-tenant SaaS HR Platform for India' -ForegroundColor $Color.CYAN
    Write-Host $rule -ForegroundColor $Color.CYAN
}

function Write-Section {
    param([string]$Title)
    Write-Host ''
    Write-Host ("  " + $Title.ToUpper()) -ForegroundColor $Color.YELLOW
    Write-Host ("  " + ('-' * 52)) -ForegroundColor $Color.GRAY
}

# ─── Paths ──────────────────────────────────────────────────────────────────
$ScriptDir = Split-Path -Parent $PSScriptRoot
$RepoRoot  = Resolve-Path $ScriptDir
$BackendDir = Join-Path $RepoRoot 'backend'
$DatabaseDir = Join-Path $RepoRoot 'database'
$FrontendDir = Join-Path $RepoRoot 'frontend'

$DB_ENV = Join-Path $DatabaseDir '.env'
$DB_ENV_EXAMPLE = Join-Path $DatabaseDir '.env.example'
$BE_ENV = Join-Path $BackendDir '.env'
$BE_ENV_EXAMPLE = Join-Path $BackendDir '.env.example'
$FE_ENV = Join-Path $FrontendDir '.env'
$FE_ENV_EXAMPLE = Join-Path $FrontendDir '.env.example'

$PID_DIR = Join-Path $RepoRoot 'tmp\pids'
$LOG_DIR = Join-Path $RepoRoot 'tmp\logs'
$BACKUP_DIR = Join-Path $RepoRoot 'backups'
 foreach ($d in @($PID_DIR, $LOG_DIR)) { if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null } }

# ─── PID Management ─────────────────────────────────────────────────────────
function Get-PidFile { param($name) Join-Path $PID_DIR "$name.pid" }
function Get-LogFile { param($name) Join-Path $LOG_DIR "$name.log" }

function Save-Pid { 
    param($name, $processId) 
    if (-not (Test-Path -LiteralPath $PID_DIR)) { New-Item -ItemType Directory -Path $PID_DIR -Force | Out-Null }
    $processId | Out-File -LiteralPath (Get-PidFile $name) -Encoding ASCII 
}
function Load-Pid { param($name) $f = Get-PidFile $name; if (Test-Path -LiteralPath $f) { return [int](Get-Content -LiteralPath $f) } return $null }
function Remove-Pid { param($name) Remove-Item -LiteralPath (Get-PidFile $name) -ErrorAction SilentlyContinue }

function Is-ProcessRunning {
    param($processId)
    if (-not $processId) { return $false }
    $p = Get-Process -Id $processId -ErrorAction SilentlyContinue
    return $p -ne $null
}

function Stop-ProcessByPid {
    param($name)
    $processId = Load-Pid $name
    if ($processId -and (Is-ProcessRunning $processId)) {
        Stop-Process -Id $processId -Force
        Log $name "Stopped (PID $processId)"
        return $true
    }
    Log $name "Not running" 'WARN'
    return $false
}

function Get-PortOwnerPid {
    param([int]$Port)
    # Preferred: Get-NetTCPConnection (Windows 8+/Server 2012+)
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
        if ($conn) { return [int]$conn.OwningProcess }
    } catch { }
    # Fallback: parse netstat
    try {
        $lines = netstat -ano 2>$null | Select-String -Pattern '^\s*TCP\s'
        foreach ($line in $lines) {
            $parts = $line.Line.Trim() -split '\s+'
            if ($parts.Count -ge 5 -and $parts[1] -match ":$Port$") {
                return [int]$parts[4]
            }
        }
    } catch { }
    return $null
}

function Assert-PortAvailable {
    param([int]$Port, [string]$Name)
    $owner = Get-PortOwnerPid $Port
    if (-not $owner) { return $true }
    $tracked = Load-Pid $Name
    if ($tracked -and (Is-ProcessRunning $tracked)) {
        if ($owner -ne $tracked) { Save-Pid $Name $owner }
        Log $Name "Already running (PID $owner) on port $Port"
        return $false
    }
    Log $Name "Port $Port is already in use by PID $owner (untracked). Run 'Stop All' or stop that process first." 'ERROR'
    exit 6
}

function Stop-PortOwner {
    param([int]$Port, [string]$Name)
    $owner = Get-PortOwnerPid $Port
    if (-not $owner) { return }
    try {
        Stop-Process -Id $owner -Force -ErrorAction Stop
        Log $Name "Stopped process holding port $Port (PID $owner)"
    } catch {
        if (-not (Is-ProcessRunning $owner)) { return }
        Log $Name "Could not stop process PID $owner on port $Port" 'WARN'
    }
}

# ─── Environment Loading ────────────────────────────────────────────────────
function Load-EnvFiles {
    # Backend .env
    if (-not (Test-Path -LiteralPath $BE_ENV)) {
        if (Test-Path -LiteralPath $BE_ENV_EXAMPLE) {
            Copy-Item -LiteralPath $BE_ENV_EXAMPLE -Destination $BE_ENV -Force
            Log 'init' "Created backend/.env from example - PLEASE EDIT SECRETS"
        } else {
            Log 'init' "Missing backend/.env and no .env.example" 'ERROR'
            exit 3
        }
    }
    # Database .env
    if (-not (Test-Path -LiteralPath $DB_ENV)) {
        if (Test-Path -LiteralPath $DB_ENV_EXAMPLE) {
            Copy-Item -LiteralPath $DB_ENV_EXAMPLE -Destination $DB_ENV -Force
            Log 'init' "Created database/.env from example - SET DB_PASSWORD"
        } else {
            Log 'init' "Missing database/.env" 'ERROR'
            exit 3
        }
    }
    # Frontend .env (optional)
    if (-not (Test-Path -LiteralPath $FE_ENV) -and (Test-Path -LiteralPath $FE_ENV_EXAMPLE)) {
        Copy-Item -LiteralPath $FE_ENV_EXAMPLE -Destination $FE_ENV -Force
    }

    # Load into process env
    @($BE_ENV, $DB_ENV, $FE_ENV) | ForEach-Object {
        if (Test-Path -LiteralPath $_) {
            Get-Content -LiteralPath $_ | ForEach-Object {
                $line = $_
                if ($line -match '^\s*#' -or $line -match '^\s*$') { return }
                if ($line -match '^\s*([^#=\s]+)\s*=\s*(.*)$') {
                    $n = $matches[1].Trim()
                    $v = $matches[2].Trim().Trim('"', "'")
                    if ($n -and $v) { [Environment]::SetEnvironmentVariable($n, $v, 'Process') }
                }
            }
        }
    }
}

# ─── Pre-flight Checks ──────────────────────────────────────────────────────
function Check-Dependencies {
    $missing = @()
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { $missing += 'docker' }
    if (-not (Get-Command mvn -ErrorAction SilentlyContinue)) { $missing += 'maven' }
    if (-not (Get-Command java -ErrorAction SilentlyContinue)) { $missing += 'java' }
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $missing += 'node' }
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { $missing += 'npm' }
    if ($missing.Count -gt 0) {
        Log 'init' "Missing dependencies: $($missing -join ', ')" 'ERROR'
        exit 4
    }
    # Java 21 check - stderr doesn't count as error
    $oldEAP = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $jav = java -version 2>&1
    $ErrorActionPreference = $oldEAP
    if ($jav -notmatch '21\.\d+') {
        Log 'init' "Java 21 required, found: $jav" 'ERROR'
        exit 4
    }
    # Docker running
    $oldEAP = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $di = docker info 2>&1
    $ErrorActionPreference = $oldEAP
    if ($LASTEXITCODE -ne 0) {
        Log 'init' 'Docker daemon not running' 'ERROR'
        exit 4
    }
}

function Check-RequiredVars {
    $req = @('DB_URL','DB_USERNAME','DB_PASSWORD','APP_DB_RUNTIME_USERNAME','APP_DB_RUNTIME_PASSWORD','JWT_SECRET')
    $miss = @()
    foreach ($v in $req) {
        $val = [Environment]::GetEnvironmentVariable($v, 'Process')
        if ([String]::IsNullOrWhiteSpace($val)) { $miss += $v }
    }
    if ($miss.Count -gt 0) {
        Log 'init' "Missing required env vars: $($miss -join ', ')" 'ERROR'
        Log 'init' "Edit backend/.env and database/.env" 'ERROR'
        exit 3
    }
    # JWT_SECRET length
    $jwt = [Environment]::GetEnvironmentVariable('JWT_SECRET', 'Process')
    if ([System.Text.Encoding]::UTF8.GetBytes($jwt).Length -lt 32) {
        Log 'init' 'JWT_SECRET must be >= 32 bytes' 'ERROR'
        exit 3
    }
    # Credential split
    $dbUser = [Environment]::GetEnvironmentVariable('DB_USERNAME', 'Process')
    $rtUser = [Environment]::GetEnvironmentVariable('APP_DB_RUNTIME_USERNAME', 'Process')
    if ($dbUser -eq $rtUser) {
        Log 'init' "SECURITY: DB_USERNAME == APP_DB_RUNTIME_USERNAME (must differ: vrevium_app vs vrevium_runtime)" 'ERROR'
        exit 3
    }
}

function Check-Ports {
    $ports = @{ 'backend' = 8080; 'frontend' = 5173; 'database' = 5432 }
    $busy = @()
    try {
        $ipProps = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties()
        $tcp = $ipProps.GetActiveTcpListeners()
        foreach ($k in $ports.Keys) {
            $port = $ports[$k]
            if ($tcp.Port -contains $port) { $busy += $k + ":" + $port }
        }
    } catch { }
    if ($busy.Count -gt 0) {
        Log 'init' "Ports in use: $($busy -join ', ')" 'WARN'
        return $busy
    }
    return @()
}

# ─── Docker Database ────────────────────────────────────────────────────────
function Start-Database {
    Log 'db' "Starting PostgreSQL 17..."
    Push-Location $DatabaseDir
    try {
        docker compose up -d
        Log 'db' 'Waiting for healthcheck...'
        for ($i=0; $i -lt 45; $i++) {
            $st = docker inspect --format='{{.State.Health.Status}}' vrevium-hris-postgres 2>$null
            if ($st -eq 'healthy') { Log 'db' 'PostgreSQL 17 is healthy'; return }
            Start-Sleep 2
        }
        Log 'db' 'Database healthcheck timeout' 'ERROR'
        docker compose logs postgres
        exit 5
    } finally { Pop-Location }
}

function Stop-Database {
    Log 'db' "Stopping PostgreSQL..."
    Push-Location $DatabaseDir
    docker compose stop
    Pop-Location
    Log 'db' 'Stopped'
}

function Remove-Database {
    Log 'db' "Removing database container and volume..."
    Push-Location $DatabaseDir
    docker compose down -v
    Pop-Location
    Log 'db' 'Removed'
}

function Database-Status {
    $st = docker inspect --format='{{.State.Status}} (Health: {{.State.Health.Status}})' vrevium-hris-postgres 2>$null
    if ($st) { Log 'db' "Status: $st" } else { Log 'db' 'Not running' 'WARN' }
}

# ─── Backend ────────────────────────────────────────────────────────────────
function Build-Backend {
    Log 'api' "Building backend JAR..."
    Push-Location $BackendDir
    mvn -DskipTests clean package 2>&1 | Out-File -FilePath (Get-LogFile 'backend-build') -Encoding UTF8
    $jar = Get-ChildItem -Path (Join-Path $BackendDir 'target') -Filter 'vrevium-hris-*.jar' | Where-Object { $_.Name -notmatch 'sources|javadoc' } | Select-Object -First 1
    if (-not $jar) { Log 'api' 'JAR not found after build' 'ERROR'; exit 1 }
    Pop-Location
    Log 'api' "Built: $($jar.Name)"
    return $jar.FullName
}

function Start-Backend {
    if (-not (Assert-PortAvailable 8080 'backend')) { return }
    if (-not (Test-Path (Join-Path $BackendDir 'target\vrevium-hris-*.jar'))) { Build-Backend | Out-Null }
    $jar = Get-ChildItem -Path (Join-Path $BackendDir 'target') -Filter 'vrevium-hris-*.jar' | Where-Object { $_.Name -notmatch 'sources|javadoc' } | Select-Object -First 1

    $dbUrl = [Environment]::GetEnvironmentVariable('DB_URL', 'Process')
    $rtUser = [Environment]::GetEnvironmentVariable('APP_DB_RUNTIME_USERNAME', 'Process')
    $rtPass = [Environment]::GetEnvironmentVariable('APP_DB_RUNTIME_PASSWORD', 'Process')
    $migUser = [Environment]::GetEnvironmentVariable('DB_USERNAME', 'Process')
    $migPass = [Environment]::GetEnvironmentVariable('DB_PASSWORD', 'Process')
    $jwt = [Environment]::GetEnvironmentVariable('JWT_SECRET', 'Process')
    $cors = [Environment]::GetEnvironmentVariable('CORS_ALLOWED_ORIGINS', 'Process')
    $feBase = [Environment]::GetEnvironmentVariable('FRONTEND_BASE_URL', 'Process')
    $platPass = [Environment]::GetEnvironmentVariable('APP_PLATFORM_ADMIN_PASSWORD', 'Process')

    $args = @(
        '-Dspring.profiles.active=dev'
        '-Dspring.datasource.hikari.initialization-fail-timeout=0'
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
        '-jar', $jar.FullName
    )

    # Pre-flight: confirm the runtime role can log in before starting Java, so a
    # password mismatch fails loudly here instead of inside the Spring context.
    # Skip when the role does not exist yet (fresh DB): Flyway V6 creates it.
    $roleExists = docker exec vrevium-hris-postgres psql -U $migUser -d vrevium_hris -tAc "SELECT count(*) FROM pg_roles WHERE rolname='$rtUser';" 2>$null
    $env:PGPASSWORD = $rtPass
    docker exec -e PGPASSWORD vrevium-hris-postgres psql -h 127.0.0.1 -U $rtUser -d vrevium_hris -tAc 'SELECT 1;' *> $null
    $preflightOk = ($LASTEXITCODE -eq 0)
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    if (($roleExists -eq '1') -and (-not $preflightOk)) {
        Log 'api' "PRE-FLIGHT FAILED: $rtUser cannot log in with APP_DB_RUNTIME_PASSWORD. Not starting the backend." 'ERROR'
        exit 1
    }

    $log = Get-LogFile 'backend'
    $err = Get-LogFile 'backend-error'
    $proc = Start-Process -FilePath 'java' -ArgumentList $args -WorkingDirectory $BackendDir `
        -RedirectStandardOutput $log -RedirectStandardError $err -PassThru -WindowStyle Hidden
    Save-Pid 'backend' $proc.Id
    Log 'api' "Started (PID $($proc.Id)) - Log: $log"

    # Wait for health
    for ($i=0; $i -lt 60; $i++) {
        if (-not (Is-ProcessRunning (Load-Pid 'backend'))) {
            Log 'api' 'Process died' 'ERROR'
            $tail = Get-Content (Get-LogFile 'backend') -Tail 80
            if ($tail -match 'password authentication failed') {
                Log 'api' 'Database rejected the configured credentials. A Postgres volume keeps the password from its first initialization: if DB_PASSWORD changed afterwards, restore the old value, reset the role password, or recreate the volume (menu 3 deletes data).' 'ERROR'
            }
            $tail
            exit 1
        }
        try {
            $r = Invoke-RestMethod -Uri 'http://localhost:8080/api/v1/health' -Method Get -TimeoutSec 5 -ErrorAction Stop
            $first = if ($r -is [array]) { $r[0] } else { $r }
            if ($first.status -eq 'UP' -and $first.service -eq 'vrevium-hris') {
                $owner = Get-PortOwnerPid 8080
                if ($owner) { Save-Pid 'backend' $owner }
                Log 'api' 'Health check passed.'
                Show-FlywayStatus
                Write-Host 'Flyway status shown above'
                Write-Host 'Backend Log Tail (last 10 flyway lines):'
                Get-Content -LiteralPath (Get-LogFile 'backend') | Select-String -Pattern 'flyway' -CaseSensitive | Select-Object -Last 10
                Get-Content -LiteralPath (Get-LogFile 'backend') -Tail 20
                return
            }
        } catch { }
        Start-Sleep 2
    }
    Log 'api' 'Health check timeout' 'ERROR'
    Get-Content (Get-LogFile 'backend') -Tail 80
    exit 5
}

function Stop-Backend {
    Stop-ProcessByPid 'backend' | Out-Null
    Remove-Pid 'backend'
    Stop-PortOwner 8080 'backend'
}

function Backend-Status {
    $processId = Load-Pid 'backend'
    if ($processId -and (Is-ProcessRunning $processId)) {
        try {
            $r = Invoke-RestMethod -Uri 'http://localhost:8080/api/v1/health' -Method Get -TimeoutSec 3 -ErrorAction Stop
            Log 'api' "Running (PID $processId) - Healthy"
        } catch {
            Log 'api' "Running (PID $processId) - Health check failed" 'WARN'
        }
    } else {
        $owner = Get-PortOwnerPid 8080
        if ($owner) {
            try {
                $r = Invoke-RestMethod -Uri 'http://localhost:8080/api/v1/health' -Method Get -TimeoutSec 3 -ErrorAction Stop
                Log 'api' "Running (PID $owner, untracked) - Healthy"
            } catch {
                Log 'api' "Port 8080 held by PID $owner (untracked) - health check failed" 'WARN'
            }
        } else { Log 'api' 'Not running' 'WARN' }
    }
}

function Follow-BackendLogs { Get-Content (Get-LogFile 'backend') -Wait -Tail 50 }
function Follow-BackendErrorLogs { Get-Content (Get-LogFile 'backend-error') -Wait -Tail 50 }

# ─── Frontend ───────────────────────────────────────────────────────────────
function Start-Frontend {
    if (-not (Assert-PortAvailable 5173 'frontend')) { return }
    if (-not (Test-Path (Join-Path $FrontendDir 'node_modules'))) {
        Log 'web' 'Installing npm dependencies...'
        Push-Location $FrontendDir
        & npm install 2>&1 | Out-File (Get-LogFile 'frontend-install') -Encoding UTF8
        Pop-Location
    }
    $log = Get-LogFile 'frontend'
    $err = Get-LogFile 'frontend-error'
    if (-not (Test-Path -LiteralPath $LOG_DIR)) { New-Item -ItemType Directory -Path $LOG_DIR -Force | Out-Null }
    # On Windows, npm is a PowerShell script (npm.ps1) - use npm.cmd explicitly
    $npmCmd = Join-Path (Split-Path (Get-Command npm).Source) 'npm.cmd'
    if (-not (Test-Path -LiteralPath $npmCmd)) {
        Log 'web' 'npm.cmd not found, trying npm directly' 'WARN'
        $proc = Start-Process -FilePath 'npm' -ArgumentList 'run dev' -WorkingDirectory $FrontendDir `
            -RedirectStandardOutput $log -RedirectStandardError $err -PassThru -WindowStyle Hidden
    } else {
        $proc = Start-Process -FilePath $npmCmd -ArgumentList 'run dev' -WorkingDirectory $FrontendDir `
            -RedirectStandardOutput $log -RedirectStandardError $err -PassThru -WindowStyle Hidden
    }
    Save-Pid 'frontend' $proc.Id
    Log 'web' "Started (PID $($proc.Id)) - Log: $log, Err: $err"

    for ($i=0; $i -lt 30; $i++) {
        $tracked = Load-Pid 'frontend'
        $owner = Get-PortOwnerPid 5173
        if (-not (Is-ProcessRunning $tracked) -and -not $owner) { Log 'web' 'Process died' 'ERROR'; Get-Content (Get-LogFile 'frontend') -Tail 50; Get-Content (Get-LogFile 'frontend-error') -Tail 50; exit 1 }
        try {
            $r = Invoke-RestMethod -Uri 'http://localhost:5173' -Method Get -TimeoutSec 5 -ErrorAction Stop
            $liveOwner = Get-PortOwnerPid 5173
            if ($liveOwner) { Save-Pid 'frontend' $liveOwner }
            Log 'web' 'Ready'
            return
        } catch { }
        Start-Sleep 2
    }
    Log 'web' 'Health timeout' 'ERROR'
    Get-Content (Get-LogFile 'frontend') -Tail 80
    Get-Content (Get-LogFile 'frontend-error') -Tail 80
    exit 5
}

function Stop-Frontend {
    Stop-ProcessByPid 'frontend' | Out-Null
    Remove-Pid 'frontend'
    Stop-PortOwner 5173 'frontend'
}

function Frontend-Status {
    $processId = Load-Pid 'frontend'
    if ($processId -and (Is-ProcessRunning $processId)) { Log 'web' "Running (PID $processId)" }
    else {
        $owner = Get-PortOwnerPid 5173
        if ($owner) { Log 'web' "Running (PID $owner, untracked)" }
        else { Log 'web' 'Not running' 'WARN' }
    }
}

function Follow-FrontendLogs { Get-Content (Get-LogFile 'frontend') -Wait -Tail 50 }

# ─── Full Stack ─────────────────────────────────────────────────────────────
function Start-All {
    Log 'init' 'Starting full stack...'
    Start-Database
    Start-Backend
    Start-Frontend
    Show-Summary
}

function Stop-All {
    Log 'init' 'Stopping all services...'
    Stop-Frontend
    Stop-Backend
    Stop-Database
    Log 'init' 'All stopped'
}

function Restart-All {
    Stop-All
    Start-Sleep 3
    Start-All
}

function Show-Summary {
    $rule = '=' * 60
    Write-Host ''
    Write-Host $rule -ForegroundColor $Color.CYAN
    Write-Host '  VREVIUM HRIS - Stack Ready' -ForegroundColor $Color.CYAN
    Write-Host $rule -ForegroundColor $Color.CYAN
    Log 'init' 'Backend API:      http://localhost:8080/api/v1'
    Log 'init' 'Swagger UI:       http://localhost:8080/swagger-ui.html'
    Log 'init' 'Actuator Health:  http://localhost:8080/actuator/health'
    Log 'init' 'API Health:       http://localhost:8080/api/v1/health'
    Log 'init' 'Frontend:         http://localhost:5173'
    Log 'init' 'Database:         localhost:5432 (container: vrevium-hris-postgres)'
    $b = Get-PortOwnerPid 8080; if (-not $b) { $b = Load-Pid 'backend' }
    $f = Get-PortOwnerPid 5173; if (-not $f) { $f = Load-Pid 'frontend' }
    if ($b) { Log 'init' "Backend PID:      $b" }
    if ($f) { Log 'init' "Frontend PID:     $f" }
    Write-Host ('-' * 60) -ForegroundColor $Color.GRAY
    # Show Flyway status from backend log
    if (Test-Path -Path (Get-LogFile 'backend')) {
        Write-Host '' -ForegroundColor $Color.CYAN
        Write-Host 'DATABASE MIGRATION STATUS' -ForegroundColor $Color.BOLD
        Write-Host '============================================================' -ForegroundColor $Color.CYAN
        $flywayOutput = Get-Content (Get-LogFile 'backend') | Select-String -Pattern 'flyway' -CaseSensitive | Select-Object -Last 10
        if ($flywayOutput) { $flywayOutput | ForEach-Object { Write-Host $_ -ForegroundColor $Color.GRAY } }
        Write-Host '============================================================' -ForegroundColor $Color.CYAN
    }
    Log 'init' 'Press Ctrl+C to stop all'
    Write-Host $rule -ForegroundColor $Color.CYAN
}

function Show-FlywayStatus {
    $version = docker exec vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris -c "SELECT version, description, success, installed_on FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 5;" 2>$null
    $rows = $version | Select-String -Pattern '^[0-9]' | ForEach-Object { $_ -replace '^\s+', '' }
    if ($rows) {
        Write-Host '' -ForegroundColor $Color.CYAN
        Write-Host 'DATABASE MIGRATION STATUS' -ForegroundColor $Color.BOLD
        Write-Host '============================================================' -ForegroundColor $Color.CYAN
        Write-Host "$rows" -ForegroundColor $Color.GRAY
        Write-Host '============================================================' -ForegroundColor $Color.CYAN
    }
}

function Show-Full-Status {
    Database-Status
    Backend-Status
    Frontend-Status
}

# ─── Backup/Restore ─────────────────────────────────────────────────────────
# NOTE: Never pipe pg_dump/pg_restore through PowerShell's text pipeline
# (">", Get-Content, ...). Windows PowerShell 5.1 decodes native-command stdout
# as text (OEM code page) and rewrites CR/LF bytes, which silently corrupts the
# binary -Fc archive. Write the archive inside the container and copy it with
# docker cp instead - that path is byte-for-byte safe.
function Backup-Database {
    $ts = Get-Date -Format 'yyyyMMdd-HHmmss'
    $name = "vrevium_hris_$ts.dump"
    $file = Join-Path $BACKUP_DIR $name
    $remote = "/tmp/$name"
    if (-not (Test-Path $BACKUP_DIR)) { New-Item -ItemType Directory -Path $BACKUP_DIR -Force | Out-Null }
    Log 'db' "Backing up to $file..."

    docker exec vrevium-hris-postgres pg_dump -U vrevium_app -d vrevium_hris -Fc -f $remote
    if ($LASTEXITCODE -ne 0) {
        docker exec vrevium-hris-postgres rm -f $remote 2>$null | Out-Null
        Log 'db' 'Backup failed: pg_dump returned an error' 'ERROR'
        return
    }

    # Read the TOC back before copying so a truncated/corrupt archive is never
    # reported as a successful backup.
    docker exec vrevium-hris-postgres pg_restore -l $remote | Out-Null
    $valid = ($LASTEXITCODE -eq 0)
    if (-not $valid) {
        docker exec vrevium-hris-postgres rm -f $remote 2>$null | Out-Null
        Log 'db' 'Backup failed: pg_restore cannot read the new archive' 'ERROR'
        return
    }

    docker cp "vrevium-hris-postgres:$remote" $file
    $copied = ($LASTEXITCODE -eq 0)
    docker exec vrevium-hris-postgres rm -f $remote 2>$null | Out-Null
    if (-not $copied) {
        Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
        Log 'db' 'Backup failed: could not copy the archive out of the container' 'ERROR'
        return
    }

    $sizeMb = [Math]::Round((Get-Item -LiteralPath $file).Length / 1MB, 2)
    Log 'db' "Backup complete and verified: $file ($sizeMb MB)"
}

function List-Backups {
    if (Test-Path $BACKUP_DIR) {
        Get-ChildItem $BACKUP_DIR -Filter '*.dump' | Sort-Object LastWriteTime -Descending | ForEach-Object {
            Log 'db' "$($_.Name) - $($_.Length / 1MB) MB - $($_.LastWriteTime)"
        }
    } else { Log 'db' 'No backups found' 'WARN' }
}

function Restore-Database {
    $files = Get-ChildItem $BACKUP_DIR -Filter '*.dump' | Sort-Object LastWriteTime -Descending
    if (-not $files) { Log 'db' 'No backups to restore' 'WARN'; return }
    Write-Host "Available backups:"
    for ($i=0; $i -lt $files.Count; $i++) {
        $mb = [Math]::Round($files[$i].Length / 1MB, 2)
        Write-Host "  $($i+1). $($files[$i].Name) - $mb MB"
    }
    $choice = Read-Host "Select backup number (1-$($files.Count)) or 0 to cancel"
    if ($choice -notmatch '^\d+$' -or [int]$choice -lt 1 -or [int]$choice -gt $files.Count) {
        Log 'db' 'Restore cancelled' 'WARN'
        return
    }
    $file = $files[([int]$choice)-1]
    $remote = '/tmp/vrevium_restore.dump'
    Log 'db' "Restoring from $($file.FullName)..."
    Log 'db' 'Tip: stop the backend first (menu option 6) so it cannot hold locks on objects being replaced.' 'WARN'

    docker cp $file.FullName "vrevium-hris-postgres:$remote"
    if ($LASTEXITCODE -ne 0) {
        Log 'db' 'Restore failed: could not copy the archive into the container' 'ERROR'
        return
    }

    # Validate the archive before touching the live database.
    docker exec vrevium-hris-postgres pg_restore -l $remote | Out-Null
    if ($LASTEXITCODE -ne 0) {
        docker exec vrevium-hris-postgres rm -f $remote 2>$null | Out-Null
        Log 'db' "Restore aborted: $($file.Name) is corrupt or truncated (was it created by an older launcher?)" 'ERROR'
        return
    }

    # --single-transaction makes the restore all-or-nothing: if any object
    # fails, everything rolls back and the current database is left untouched.
    docker exec vrevium-hris-postgres pg_restore -U vrevium_app -d vrevium_hris --clean --if-exists --no-owner --no-privileges --single-transaction $remote
    $ok = ($LASTEXITCODE -eq 0)
    docker exec vrevium-hris-postgres rm -f $remote 2>$null | Out-Null

    if ($ok) {
        $version = docker exec vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris -tAc "select version from public.flyway_schema_history where success order by installed_rank desc limit 1"
        if ($LASTEXITCODE -eq 0) {
            Log 'db' "Restore complete: $($file.Name) (Flyway schema version $(($version -join ' ').Trim()))"
        } else {
            Log 'db' "Restore complete: $($file.Name), but the post-restore check failed" 'WARN'
        }
    } else {
        Log 'db' 'Restore failed; the database was left unchanged (transaction rolled back)' 'ERROR'
    }
}

# ─── Menu System ────────────────────────────────────────────────────────────
function Show-Menu {
    Show-Banner
    Write-Section 'Database'
    Write-Host '    1. Start Database'
    Write-Host '    2. Stop Database'
    Write-Host '    3. Remove Database + Volumes'
    Write-Host '    4. Database Status'

    Write-Section 'Backend'
    Write-Host '    5. Start Backend'
    Write-Host '    6. Stop Backend'
    Write-Host '    7. Backend Status'
    Write-Host '    8. Follow Backend Logs'
    Write-Host '    9. Follow Backend Error Logs'

    Write-Section 'Frontend'
    Write-Host '   10. Start Frontend'
    Write-Host '   11. Stop Frontend'
    Write-Host '   12. Frontend Status'
    Write-Host '   13. Follow Frontend Logs'

    Write-Section 'Full Stack'
    Write-Host '   14. Start All (Database + Backend + Frontend)'
    Write-Host '   15. Stop All'
    Write-Host '   16. Restart All'
    Write-Host '   17. Show Full Status'

    Write-Section 'Database Management'
    Write-Host '   18. Backup Database'
    Write-Host '   19. List Backups'
    Write-Host '   20. Restore Database'

    Write-Host ''
    Write-Host '    0. Exit' -ForegroundColor $Color.RED
    Write-Host ''
}

function Run-Action {
    param([int]$choice)
    switch ($choice) {
        1 { Start-Database }
        2 { Stop-Database }
        3 { Remove-Database }
        4 { Database-Status }
        5 { Start-Backend }
        6 { Stop-Backend }
        7 { Backend-Status }
        8 { Follow-BackendLogs }
        9 { Follow-BackendErrorLogs }
        10 { Start-Frontend }
        11 { Stop-Frontend }
        12 { Frontend-Status }
        13 { Follow-FrontendLogs }
        14 { Start-All }
        15 { Stop-All }
        16 { Restart-All }
        17 { Show-Full-Status }
        18 { Backup-Database }
        19 { List-Backups }
        20 { Restore-Database }
        0 { Log 'init' 'Goodbye!'; exit 0 }
        default { Log 'init' 'Invalid choice' 'WARN' }
    }
}

# ─── Main ───────────────────────────────────────────────────────────────────
function Main {
    if ($Help) {
        Write-Host "Usage: .\vrm-hris-start.ps1 [-NoMenu] [-Action <name>] [-Help]"
        Write-Host ""
        Write-Host "Actions (for non-interactive use):"
        Write-Host "  start-all, stop-all, restart-all, status,"
        Write-Host "  start-db, stop-db, remove-db, db-status,"
        Write-Host "  start-backend, stop-backend, backend-status,"
        Write-Host "  start-frontend, stop-frontend, frontend-status,"
        Write-Host "  backup-db, list-backups, restore-db"
        exit 0
    }

    # Non-interactive action
    if ($Action) {
        Load-EnvFiles
        Check-Dependencies
        Check-RequiredVars
        switch ($Action.ToLower()) {
            'start-all' { Start-All; return }
            'stop-all'  { Stop-All; return }
            'restart-all' { Restart-All; return }
            'status' { Show-Full-Status; return }
            'start-db' { Start-Database; return }
            'stop-db'  { Stop-Database; return }
            'remove-db' { Remove-Database; return }
            'db-status' { Database-Status; return }
            'start-backend' { Start-Backend; return }
            'stop-backend'  { Stop-Backend; return }
            'backend-status' { Backend-Status; return }
            'start-frontend' { Start-Frontend; return }
            'stop-frontend'  { Stop-Frontend; return }
            'frontend-status' { Frontend-Status; return }
            'backup-db' { Backup-Database; return }
            'list-backups' { List-Backups; return }
            'restore-db' { Restore-Database; return }
            default { Log 'init' "Unknown action: $Action" 'ERROR'; exit 2 }
        }
    }

    # Interactive menu
    Load-EnvFiles
    Check-Dependencies
    Check-RequiredVars

    while ($true) {
        Show-Menu
        $choice = Read-Host 'Select option (0-20)'
        if ($choice -match '^\d+$') {
            $c = [int]$choice
            Run-Action -choice $c
        }
        else {
            Log 'init' 'Invalid input' 'WARN'
        }
        if ($choice -ne '0') {
            Write-Host ''
            $null = Read-Host 'Press Enter to continue'
        }
    }
}

# Run only when executed directly (allows dot-sourcing for tests)
if ($MyInvocation.InvocationName -ne '.') { Main }