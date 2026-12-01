#requires -Version 5.1
<#
.SYNOPSIS
    Start the Land Enclosure API server as a detached background process.

.DESCRIPTION
    The server is created through WMI (Win32_Process.Create) so it is not a
    child of this shell and survives the terminal / job that started it.
    State goes to deploy/run, logs go to deploy/logs, and the script waits
    for /v1/health before reporting success.

.PARAMETER Port
    Listen port. Default 8787.

.PARAMETER DataFile
    JSON snapshot path. Default code/server/data/db.json.

.PARAMETER NoDevAuth
    Disable POST /v1/auth/dev. By default dev login is enabled for v1
    local / LAN integration; turn it off for a hardened deployment.

.PARAMETER HealthTimeoutSeconds
    How long to wait for the health check. Default 30.

.PARAMETER SkipTests
    Skip the experience test gate. Use only for local debugging: releases and
    deployments must keep the gate on.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\start.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\start.ps1 -Port 9000 -NoDevAuth
#>
[CmdletBinding()]
param(
    [int]$Port = 8787,
    [string]$DataFile,
    [switch]$NoDevAuth,
    [int]$HealthTimeoutSeconds = 30,
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'

$deployDir = $PSScriptRoot
$repoRoot = Split-Path -Path $deployDir -Parent
$serverDir = Join-Path $repoRoot 'code\server'
$entry = Join-Path $serverDir 'src\server.js'
$runDir = Join-Path $deployDir 'run'
$logDir = Join-Path $deployDir 'logs'
$stateFile = Join-Path $runDir 'server.json'

if (-not (Test-Path -LiteralPath $entry)) {
    throw "Server entry not found: $entry"
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    throw 'node was not found in PATH. Install Node.js >= 20 first.'
}
$nodePath = $node.Source
if (-not $nodePath) {
    $nodePath = $node.Path
}

if ([string]::IsNullOrWhiteSpace($DataFile)) {
    $DataFile = Join-Path $serverDir 'data\db.json'
}
$DataFile = [System.IO.Path]::GetFullPath($DataFile)

New-Item -ItemType Directory -Path $runDir -Force | Out-Null
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
New-Item -ItemType Directory -Path (Split-Path -Path $DataFile -Parent) -Force | Out-Null

function Test-Health {
    param([int]$TimeoutSeconds = 2)
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/v1/health" `
            -UseBasicParsing -TimeoutSec $TimeoutSeconds
        if ($response.StatusCode -ne 200) { return $false }
        return ($response.Content -match '"ok"\s*:\s*true')
    } catch {
        return $false
    }
}

function Get-NodePid {
    param([int]$LauncherPid)
    $child = Get-CimInstance Win32_Process -Filter "ParentProcessId=$LauncherPid" `
        -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'server\.js' } |
        Select-Object -First 1
    if ($child) { return [int]$child.ProcessId }
    return $null
}

# Refuse to start a second instance on the same state file.
if (Test-Path -LiteralPath $stateFile) {
    try {
        $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
        $existing = Get-Process -Id $state.pid -ErrorAction SilentlyContinue
        if ($existing -and $existing.ProcessName -eq 'node') {
            if (Test-Health) {
                Write-Host "Server is already running (PID $($state.pid)) on port $($state.port)."
                Write-Host "Local API: http://127.0.0.1:$($state.port)/v1"
                exit 0
            }
            Write-Warning "State file points to node PID $($state.pid), but the health check failed."
            Write-Warning "Run deploy\stop.ps1 first if it is a stale instance."
            exit 1
        }
    } catch {
        Write-Warning "Ignoring unreadable state file: $stateFile"
    }
}

# Fail fast if the port is already taken by something else.
$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    $owner = ($listener | Select-Object -First 1).OwningProcess
    throw "Port $Port is already in use by PID $owner. Choose another -Port or stop that process."
}

# Experience gate: every deployment must pass the automated tests first.
if (-not $SkipTests) {
    $gate = Join-Path $repoRoot 'test\run-all.mjs'
    if (-not (Test-Path -LiteralPath $gate)) {
        throw "Test gate not found: $gate"
    }
    Write-Host '=== experience test gate ===' -ForegroundColor Cyan
    & $nodePath $gate --gate
    if ($LASTEXITCODE -ne 0) {
        throw 'Experience test gate failed; server was not started.'
    }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stdoutLog = Join-Path $logDir "server-$stamp.out.log"
$stderrLog = Join-Path $logDir "server-$stamp.err.log"
$launcher = Join-Path $runDir 'launch.cmd'
$devAuthValue = if ($NoDevAuth) { '0' } else { '1' }

# cmd wrapper: WMI cannot pass per-process environment variables, so the
# launcher sets them, changes to the server directory, and runs node with
# its output appended to this start's log files.
$launcherLines = @(
    '@echo off',
    'setlocal',
    "set `"PORT=$Port`"",
    "set `"DATA_FILE=$DataFile`"",
    "set `"ALLOW_DEV_AUTH=$devAuthValue`"",
    "cd /d `"$serverDir`"",
    "`"$nodePath`" `"$entry`" 1>>`"$stdoutLog`" 2>>`"$stderrLog`""
)
Set-Content -LiteralPath $launcher -Value $launcherLines -Encoding ASCII

$startup = New-CimInstance -ClassName Win32_ProcessStartup -Namespace root/cimv2 `
    -ClientOnly -Property @{ ShowWindow = [uint16]0 }
$commandLine = 'cmd.exe /d /c ""' + $launcher + '""'
$created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine              = $commandLine
    CurrentDirectory         = $repoRoot
    ProcessStartupInformation = $startup
}

if ($created.ReturnValue -ne 0) {
    throw "WMI process creation failed with code $($created.ReturnValue)."
}
$launcherPid = [int]$created.ProcessId

$nodePid = $null
$discoverDeadline = (Get-Date).AddSeconds(15)
while ((Get-Date) -lt $discoverDeadline) {
    $nodePid = Get-NodePid -LauncherPid $launcherPid
    if ($nodePid) { break }
    if (-not (Get-Process -Id $launcherPid -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 200
}

$state = [ordered]@{
    pid             = $nodePid
    launcherPid     = $launcherPid
    port            = $Port
    dataFile        = $DataFile
    devAuth         = (-not $NoDevAuth)
    startedAt       = (Get-Date).ToString('o')
    stdoutLog       = $stdoutLog
    stderrLog       = $stderrLog
}
$state | ConvertTo-Json | Set-Content -LiteralPath $stateFile -Encoding UTF8

if (-not $nodePid) {
    Write-Host '--- stdout ---'
    if (Test-Path -LiteralPath $stdoutLog) { Get-Content -LiteralPath $stdoutLog -Tail 30 }
    Write-Host '--- stderr ---'
    if (Test-Path -LiteralPath $stderrLog) { Get-Content -LiteralPath $stderrLog -Tail 30 }
    Stop-Process -Id $launcherPid -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue
    throw 'The node server process did not start. See the logs above.'
}

$deadline = (Get-Date).AddSeconds($HealthTimeoutSeconds)
$healthy = $false
while ((Get-Date) -lt $deadline) {
    if ($null -eq (Get-Process -Id $nodePid -ErrorAction SilentlyContinue)) { break }
    if (Test-Health) { $healthy = $true; break }
    Start-Sleep -Milliseconds 300
}

if (-not $healthy) {
    Write-Host '--- stdout ---'
    if (Test-Path -LiteralPath $stdoutLog) { Get-Content -LiteralPath $stdoutLog -Tail 30 }
    Write-Host '--- stderr ---'
    if (Test-Path -LiteralPath $stderrLog) { Get-Content -LiteralPath $stderrLog -Tail 30 }
    Stop-Process -Id $nodePid -Force -ErrorAction SilentlyContinue
    Stop-Process -Id $launcherPid -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue
    throw "Server did not become healthy within $HealthTimeoutSeconds seconds."
}

$lanAddresses = @()
try {
    $lanAddresses = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
        Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork } |
        ForEach-Object { $_.IPAddressToString } |
        Where-Object { $_ -ne '127.0.0.1' -and -not $_.StartsWith('169.254.') }
} catch {
    $lanAddresses = @()
}

Write-Host ''
Write-Host 'Land Enclosure server is running.'
Write-Host "  PID:        $nodePid"
Write-Host "  Port:       $Port"
Write-Host "  Data file:  $DataFile"
Write-Host "  Dev login:  $(if ($NoDevAuth) { 'disabled' } else { 'enabled (POST /v1/auth/dev)' })"
Write-Host "  Health:     http://127.0.0.1:$Port/v1/health"
Write-Host "  Local API:  http://127.0.0.1:$Port/v1"
foreach ($address in ($lanAddresses | Sort-Object -Unique)) {
    Write-Host "  LAN API:    http://${address}:$Port/v1"
}
Write-Host "  Logs:       $stdoutLog"
Write-Host "              $stderrLog"
Write-Host ''
Write-Host "Stop with: powershell -ExecutionPolicy Bypass -File deploy\stop.ps1"
