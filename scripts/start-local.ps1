<#
.SYNOPSIS
    Starts Vrevium HRIS for local Windows development.
    Spins up PostgreSQL 17 via Docker Compose, then launches the Spring Boot backend (dev profile)
    and the Vite frontend dev server.

.DESCRIPTION
    This script is idempotent and re-runnable. It performs pre-flight checks, validates
    required environment variables, starts the database, waits for health, then starts
    the backend and frontend with proper cleanup on exit.

    Implements:
    - ARCHITECTURE.md - Credential Split (vrevium_app vs vrevium_runtime)
    - ARCHITECTURE.md - Windows-only JVM timezone workaround
    - SECURITY.md - Six required env vars validated fail-fast
    - DATABASE_DESIGN.md - PostgreSQL 17 locked, Flyway owns migrations

.PARAMETER StopDatabase
    If set, `docker compose stop` is called in the database/ directory on script exit.
    Default: database keeps running for faster subsequent starts.

.PARAMETER NoFrontend
    Skip starting the frontend dev server. Useful when only backend work is needed.

.PARAMETER Help
    Shows this help and exits.

.EXAMPLE
    .\scripts\start-local.ps1

.EXAMPLE
    .\scripts\start-local.ps1 -StopDatabase

.EXAMPLE
    .\scripts\start-local.ps1 -NoFrontend

.NOTES
    Exit codes:
      0  Success
      1  Generic failure
      2  Bad usage
      3  Missing/invalid configuration (.env files or required vars)
      4  Missing dependency (Docker, Java, Maven, Node)
      5  Health check timeout
      6  Port already in use
#>

[CmdletBinding()]
param(
    [switch]$StopDatabase,
    [switch]$NoFrontend,
    [switch]$Help
)

if ($Help) {
    Get-Help $MyInvocation.MyCommand.Definition -Full
    exit 0
}

# Strict mode & error handling
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# Colors & logging helpers
$isTTY = [System.Console]::IsOutputRedirected -eq $false
function Write-Log {
    param([string]$Component, [string]$Message, [string]$Level = 'INFO')
    $timestamp = Get-Date -Format 'HH:mm:ss'
    $prefix = "[hris][$Component]"
    $colored = $isTTY
    $colorMap = @{
        'INFO'  = 'Green'
        'WARN'  = 'Yellow'
        'ERROR' = 'Red'
        'DEBUG' = 'Gray'
    }
    $color = if ($colored -and $colorMap.ContainsKey($Level)) { $colorMap[$Level] } else { 'White' }
    if ($colored) {
        Write-Host "$timestamp $prefix $Message" -ForegroundColor $color
    } else {
        Write-Host "$timestamp $prefix [$Level] $Message"
    }
}
function Mask-Secret {
    param([string]$Value, [int]$Visible = 4)
    if (-not $Value -or $Value.Length -le $Visible * 2) { return '****' }
    return $Value.Substring(0, $Visible) + '****' + $Value.Substring($Value.Length - $Visible)
}

# Resolve repo root from script location
$ScriptDir = Split-Path -Parent $PSScriptRoot
$RepoRoot  = Resolve-Path $ScriptDir
$BackendDir = Join-Path $RepoRoot 'backend'
$DatabaseDir = Join-Path $RepoRoot 'database'
$FrontendDir = Join-Path $RepoRoot 'frontend'
$ScriptsDir = Join-Path $RepoRoot 'scripts'

Write-Log 'init' "Repository root: $RepoRoot"

# Load .env files (create from .env.example if missing, then abort)
function Load-EnvFile {
    param([string]$EnvPath, [string]$ExamplePath, [string]$Component)
    if (-not (Test-Path -LiteralPath $EnvPath)) {
        if (Test-Path -LiteralPath $ExamplePath) {
            Write-Log $Component "Creating $EnvPath from $ExamplePath - PLEASE EDIT AND SET SECRETS"
            Copy-Item -LiteralPath $ExamplePath -Destination $EnvPath -Force
        } else {
            Write-Log $Component "Missing $EnvPath and no $ExamplePath found" 'ERROR'
            exit 3
        }
        Write-Log $Component "Aborting: fill in secrets in $EnvPath then re-run" 'ERROR'
        exit 3
    }
    # Load into process environment - parse each line safely
    try {
        Get-Content -LiteralPath $EnvPath | ForEach-Object {
            $line = $_
            # Skip comments and empty lines
            if ($line -match '^\s*#' -or $line -match '^\s*$') { return }
            # Parse KEY=VALUE (handle values with = and &)
            if ($line -match '^\s*([^#=\s]+)\s*=\s*(.*)$') {
                $name = $matches[1].Trim()
                $value = $matches[2].Trim()
                # Remove surrounding quotes if present (single or double)
                if ($value.StartsWith('"') -and $value.EndsWith('"')) { $value = $value.Substring(1, $value.Length - 2) }
                if ($value.StartsWith("'") -and $value.EndsWith("'")) { $value = $value.Substring(1, $value.Length - 2) }
                if ($name -and $value) {
                    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
                }
            }
        }
    } catch {
        $errMsg = $_.Message
        Write-Log $Component ("Failed to parse " + $EnvPath + ": " + $errMsg) 'ERROR'
        exit 3
    }
    Write-Log $Component "Loaded environment from $EnvPath"
}

$DbEnvExample = Join-Path $DatabaseDir '.env.example'
$DbEnv      = Join-Path $DatabaseDir '.env'
$BeEnvExample = Join-Path $BackendDir '.env.example'
$BeEnv      = Join-Path $BackendDir '.env'

# Create backend/.env.example if missing (documented in ARCHITECTURE.md)
if (-not (Test-Path -LiteralPath $BeEnvExample)) {
    Write-Log 'init' "Creating backend/.env.example from documented template"
    $envTemplate = @(
        'DB_URL=jdbc:postgresql://localhost:5432/vrevium_hris?stringtype=unspecified&TimeZone=Asia%2FKolkata'
        'DB_USERNAME=vrevium_app'
        'DB_PASSWORD=change-me'
        'APP_DB_RUNTIME_USERNAME=vrevium_runtime'
        'APP_DB_RUNTIME_PASSWORD=change-me-runtime'
        'JWT_SECRET=change-me-at-least-32-bytes-long-please'
        'APP_PLATFORM_ADMIN_PASSWORD=change-me-platform-admin'
        'FRONTEND_BASE_URL=http://localhost:5173'
        'CORS_ALLOWED_ORIGINS=http://localhost:5173'
        'SPRING_PROFILES_ACTIVE=dev'
    ) -join "`r`n"
    $envTemplate | Set-Content -LiteralPath $BeEnvExample -Encoding UTF8
}

Load-EnvFile -EnvPath $DbEnv -ExamplePath $DbEnvExample -Component 'db'
Load-EnvFile -EnvPath $BeEnv -ExamplePath $BeEnvExample -Component 'api'

# Frontend .env is optional (VITE_API_BASE_URL has a default in code)
$FeEnvExample = Join-Path $FrontendDir '.env.example'
$FeEnv = Join-Path $FrontendDir '.env'
if (Test-Path -LiteralPath $FeEnvExample -and -not (Test-Path -LiteralPath $FeEnv)) {
    Copy-Item -LiteralPath $FeEnvExample -Destination $FeEnv -Force
    Write-Log 'web' "Created frontend/.env from example"
}

# Pre-flight checks
Write-Log 'init' 'Running pre-flight checks...'

# Docker
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Log 'init' 'Docker not found in PATH' 'ERROR'
    exit 4
}
if (-not (docker info > $null 2>&1)) {
    Write-Log 'init' 'Docker daemon not running' 'ERROR'
    exit 4
}
Write-Log 'init' 'Docker OK'

# Java 21
try {
    $javaVersion = java -version 2>&1 | Select-String 'version'
    if (-not $javaVersion -or $javaVersion -notmatch '21\.') {
        Write-Log 'init' "Java 21 required, found: $($javaVersion.ToString().Trim())" 'ERROR'
        exit 4
    }
    Write-Log 'init' "Java OK: $($javaVersion.ToString().Trim())"
} catch {
    Write-Log 'init' "Java check failed: $($_.Exception.Message)" 'ERROR'
    exit 4
}

# Maven
if (-not (Get-Command mvn -ErrorAction SilentlyContinue)) {
    Write-Log 'init' 'Maven not found in PATH' 'ERROR'
    exit 4
}
Write-Log 'init' 'Maven OK'

# Node
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Log 'init' 'Node.js not found in PATH' 'ERROR'
    exit 4
}
$nodeVer = node --version
Write-Log 'init' "Node OK: $nodeVer"

# Required env vars (validated by StartupConfigValidator at startup; we pre-check here)
$requiredVars = @(
    'DB_URL',
    'DB_USERNAME',
    'DB_PASSWORD',
    'APP_DB_RUNTIME_USERNAME',
    'APP_DB_RUNTIME_PASSWORD',
    'JWT_SECRET'
)
$missing = @()
foreach ($v in $requiredVars) {
    $val = [Environment]::GetEnvironmentVariable($v, 'Process')
    if (-not [String]::IsNullOrWhiteSpace($val)) {
        Write-Log 'init' "  $v = $(Mask-Secret $val)"
    } else {
        $missing += $v
        Write-Log 'init' "  $v = MISSING" 'ERROR'
    }
}
if ($missing.Count -gt 0) {
    Write-Log 'init' "Missing required variables: $($missing -join ', ')" 'ERROR'
    Write-Log 'init' "Edit backend/.env and database/.env then re-run" 'ERROR'
    exit 3
}

# JWT_SECRET length >= 32 bytes (UTF-8)
$jwtSecret = [Environment]::GetEnvironmentVariable('JWT_SECRET', 'Process')
$jwtBytes = [System.Text.Encoding]::UTF8.GetBytes($jwtSecret)
if ($jwtBytes.Length -lt 32) {
    Write-Log 'init' "JWT_SECRET must be at least 32 bytes (current: $($jwtBytes.Length) bytes)" 'ERROR'
    exit 3
}
Write-Log 'init' "JWT_SECRET length OK: $($jwtBytes.Length) bytes"

# Credential split: DB_USERNAME (migration owner) != APP_DB_RUNTIME_USERNAME (runtime role)
$dbUser = [Environment]::GetEnvironmentVariable('DB_USERNAME', 'Process')
$rtUser = [Environment]::GetEnvironmentVariable('APP_DB_RUNTIME_USERNAME', 'Process')
if ($dbUser -eq $rtUser) {
    Write-Log 'init' "SECURITY VIOLATION: DB_USERNAME ($dbUser) equals APP_DB_RUNTIME_USERNAME ($rtUser)." 'ERROR'
    Write-Log 'init' "ARCHITECTURE.md - Credential Split: they MUST be different roles (vrevium_app vs vrevium_runtime)." 'ERROR'
    exit 3
}
Write-Log 'init' "Credential split OK: migration owner=$dbUser, runtime role=$rtUser"

# Port checks
$backendPort = 8080
$frontendPort = 5173
$occupied = @()
if (Get-NetTCPListener -LocalPort $backendPort -ErrorAction SilentlyContinue) { $occupied += "backend:$backendPort" }
if (Get-NetTCPListener -LocalPort $frontendPort -ErrorAction SilentlyContinue) { $occupied += "frontend:$frontendPort" }
if ($occupied.Count -gt 0) {
    Write-Log 'init' "Ports in use: $($occupied -join ', ')" 'ERROR'
    exit 6
}

# Start PostgreSQL via Docker Compose
Write-Log 'db' "Starting PostgreSQL 17 in $DatabaseDir"
Push-Location $DatabaseDir
try {
    docker compose up -d
    Write-Log 'db' 'Container started, waiting for healthcheck...'
    $healthy = $false
    for ($i = 0; $i -lt 45; $i++) {  # ~90s with 2s interval
        $status = docker inspect --format='{{.State.Health.Status}}' vrevium-hris-postgres 2>$null
        if ($status -eq 'healthy') { $healthy = $true; break }
        Start-Sleep -Seconds 2
    }
    if (-not $healthy) {
        Write-Log 'db' 'Database did not become healthy within 90s' 'ERROR'
        docker compose logs postgres
        exit 5
    }
    Write-Log 'db' 'PostgreSQL 17 is healthy'
} catch {
    Write-Log 'db' "Failed to start database: $($_.Exception.Message)" 'ERROR'
    exit 1
} finally {
    Pop-Location
}

# Start Backend (mvn spring-boot:run with dev profile)
Write-Log 'api' "Starting Spring Boot backend (dev profile) in $BackendDir"
$backendLog = Join-Path $env:TEMP 'vrevium-hris-backend.log'
$backendPidFile = Join-Path $env:TEMP 'vrevium-hris-backend.pid'

# Use spring-boot:run which picks up the windows-timezone profile automatically
$backendArgs = @(
    'spring-boot:run'
    '-Dspring.profiles.active=dev'
)

$procInfo = Start-Process -FilePath 'mvn' -ArgumentList $backendArgs -WorkingDirectory $BackendDir `
    -RedirectStandardOutput $backendLog -RedirectStandardError $backendLog -PassThru -WindowStyle Hidden
$backendPid = $procInfo.Id
$backendPid | Out-File -LiteralPath $backendPidFile -Encoding ASCII
Write-Log 'api' "Backend PID: $backendPid (logs: $backendLog)"

# Wait for backend health
Write-Log 'api' 'Waiting for /api/v1/health and /actuator/health...'
$backendReady = $false
for ($i = 0; $i -lt 45; $i++) {  # ~90s
    try {
        $h1 = Invoke-WebRequest -Uri "http://localhost:8080/api/v1/health" -Method GET -TimeoutSec 3 -ErrorAction Stop
        $h2 = Invoke-WebRequest -Uri "http://localhost:8080/actuator/health" -Method GET -TimeoutSec 3 -ErrorAction Stop
        if ($h1.StatusCode -eq 200 -and $h2.StatusCode -eq 200) {
            $body1 = $h1.Content | ConvertFrom-Json
            $body2 = $h2.Content | ConvertFrom-Json
            if ($body1.status -eq 'UP' -and $body1.service -eq 'vrevium-hris' -and $body2.status -eq 'UP') {
                $backendReady = $true
                break
            }
        }
    } catch { }
    # Check if process died
    $proc = Get-Process -Id $backendPid -ErrorAction SilentlyContinue
    if (-not $proc) {
        Write-Log 'api' 'Backend process exited unexpectedly' 'ERROR'
        Get-Content -LiteralPath $backendLog -Tail 50
        exit 1
    }
    Start-Sleep -Seconds 2
}
if (-not $backendReady) {
    Write-Log 'api' 'Backend health check timeout (90s)' 'ERROR'
    Get-Content -LiteralPath $backendLog -Tail 80
    exit 5
}
Write-Log 'api' 'Backend is healthy'

# Start Frontend (npm run dev)
$frontendPid = $null
if (-not $NoFrontend) {
    Write-Log 'web' "Starting Vite frontend dev server in $FrontendDir"
    $frontendLog = Join-Path $env:TEMP 'vrevium-hris-frontend.log'
    $frontendPidFile = Join-Path $env:TEMP 'vrevium-hris-frontend.pid'

    # npm install only if node_modules missing
    if (-not (Test-Path -LiteralPath (Join-Path $FrontendDir 'node_modules'))) {
        Write-Log 'web' 'node_modules missing, running npm install...'
        Push-Location $FrontendDir
        try {
            npm install 2>&1 | Tee-Object -FilePath $frontendLog -Append | Write-Log 'web'
        } catch {
            Write-Log 'web' "npm install failed: $($_.Exception.Message)" 'ERROR'
            exit 1
        } finally {
            Pop-Location
        }
    }

    $procInfo = Start-Process -FilePath 'npm' -ArgumentList 'run dev' -WorkingDirectory $FrontendDir `
        -RedirectStandardOutput $frontendLog -RedirectStandardError $frontendLog -PassThru -WindowStyle Hidden
    $frontendPid = $procInfo.Id
    $frontendPid | Out-File -LiteralPath $frontendPidFile -Encoding ASCII
    Write-Log 'web' "Frontend PID: $frontendPid (logs: $frontendLog)"

    # Wait for frontend dev server
    Write-Log 'web' "Waiting for frontend on http://localhost:$frontendPort ..."
    $frontendReady = $false
    for ($i = 0; $i -lt 30; $i++) {  # ~60s
        try {
            $resp = Invoke-WebRequest -Uri "http://localhost:$frontendPort" -Method GET -TimeoutSec 3 -ErrorAction Stop
            if ($resp.StatusCode -eq 200) { $frontendReady = $true; break }
        } catch { }
        $proc = Get-Process -Id $frontendPid -ErrorAction SilentlyContinue
        if (-not $proc) {
            Write-Log 'web' 'Frontend process exited unexpectedly' 'ERROR'
            Get-Content -LiteralPath $frontendLog -Tail 50
            exit 1
        }
        Start-Sleep -Seconds 2
    }
    if (-not $frontendReady) {
        Write-Log 'web' 'Frontend health check timeout (60s)' 'ERROR'
        Get-Content -LiteralPath $frontendLog -Tail 80
        exit 5
    }
    Write-Log 'web' 'Frontend is ready'
}

# Summary
Write-Log 'init' '================================================================================'
Write-Log 'init' 'Vrevium HRIS - Local Development Stack Ready'
Write-Log 'init' '================================================================================'
Write-Log 'init' "Backend API:      http://localhost:8080/api/v1"
Write-Log 'init' "Swagger UI:       http://localhost:8080/swagger-ui.html"
Write-Log 'init' "Actuator Health:  http://localhost:8080/actuator/health"
Write-Log 'init' "API Health:       http://localhost:8080/api/v1/health"
if (-not $NoFrontend) {
    Write-Log 'init' "Frontend:         http://localhost:5173"
}
Write-Log 'init' "Database:         localhost:5432 (container: vrevium-hris-postgres)"
Write-Log 'init' "Backend PID:      $backendPid"
if ($frontendPid) { Write-Log 'init' "Frontend PID:     $frontendPid" }
Write-Log 'init' '--------------------------------------------------------------------------------'
Write-Log 'init' 'Press Ctrl+C to stop all started processes.'
if ($StopDatabase) {
    Write-Log 'init' 'Database will be stopped on exit (-StopDatabase specified).'
} else {
    Write-Log 'init' 'Database stays running. Use "docker compose stop" in database/ to stop it.'
}
Write-Log 'init' '================================================================================'

# Cleanup on exit
function Stop-Children {
    Write-Log 'init' 'Shutting down...'
    if ($frontendPid) {
        $proc = Get-Process -Id $frontendPid -ErrorAction SilentlyContinue
        if ($proc) { Stop-Process -Id $frontendPid -Force; Write-Log 'web' "Stopped frontend (PID $frontendPid)" }
    }
    if ($backendPid) {
        $proc = Get-Process -Id $backendPid -ErrorAction SilentlyContinue
        if ($proc) { Stop-Process -Id $backendPid -Force; Write-Log 'api' "Stopped backend (PID $backendPid)" }
    }
    if ($StopDatabase) {
        Push-Location $DatabaseDir
        docker compose stop
        Write-Log 'db' 'Database stopped'
        Pop-Location
    }
    Remove-Item -LiteralPath $backendPidFile -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $frontendPidFile -ErrorAction SilentlyContinue
    Write-Log 'init' 'Shutdown complete'
    exit 0
}

# Trap Ctrl+C and exit
$global:cleanupAction = { Stop-Children }
Register-ObjectEvent -InputIdentifier ([System.Console]::CancelKeyPress) -Action $global:cleanupAction -SourceIdentifier 'CtrlC' | Out-Null

# Keep script alive while children run
try {
    while ($true) {
        $b = Get-Process -Id $backendPid -ErrorAction SilentlyContinue
        $f = if ($frontendPid) { Get-Process -Id $frontendPid -ErrorAction SilentlyContinue } else { $true }
        if (-not $b -or (-not $f -and $frontendPid)) {
            Write-Log 'init' 'A child process exited unexpectedly' 'ERROR'
            Stop-Children
            exit 1
        }
        Start-Sleep -Seconds 5
    }
} catch {
    Stop-Children
    throw
}