#requires -Version 5.1
<#
.SYNOPSIS
    Show the Land Enclosure API server status and health.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\status.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$deployDir = $PSScriptRoot
$stateFile = Join-Path $deployDir 'run\server.json'

if (-not (Test-Path -LiteralPath $stateFile)) {
    Write-Host 'STOPPED  no deployment state file'
    exit 1
}

try {
    $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
} catch {
    Write-Host 'STOPPED  state file is unreadable'
    exit 1
}

$process = $null
if ($state.pid) {
    $process = Get-Process -Id $state.pid -ErrorAction SilentlyContinue
}
$running = [bool]$process

$healthy = $false
$healthBody = $null
if ($running) {
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:$($state.port)/v1/health" `
            -UseBasicParsing -TimeoutSec 3
        $healthy = ($response.StatusCode -eq 200 -and $response.Content -match '"ok"\s*:\s*true')
        $healthBody = $response.Content
    } catch {
        $healthy = $false
    }
}

$dataInfo = 'missing'
if (Test-Path -LiteralPath $state.dataFile) {
    $item = Get-Item -LiteralPath $state.dataFile
    $dataInfo = "$($item.Length) bytes, modified $($item.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))"
}

Write-Host "State:      $(if ($running) { 'RUNNING' } else { 'STOPPED' })"
Write-Host "PID:        $($state.pid)"
Write-Host "Port:       $($state.port)"
Write-Host "Started:    $($state.startedAt)"
Write-Host "Dev login:  $(if ($state.devAuth) { 'enabled' } else { 'disabled' })"
Write-Host "Health:     $(if ($healthy) { 'ok' } else { 'unreachable' })$(if ($healthBody) { "  $healthBody" })"
Write-Host "Local API:  http://127.0.0.1:$($state.port)/v1"
Write-Host "Data file:  $($state.dataFile) ($dataInfo)"
Write-Host "Logs:       $($state.stdoutLog)"
Write-Host "            $($state.stderrLog)"

if (-not $running -or -not $healthy) {
    exit 1
}
exit 0
