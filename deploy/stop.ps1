#requires -Version 5.1
<#
.SYNOPSIS
    Stop the Land Enclosure API server started by deploy\start.ps1.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\stop.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$deployDir = $PSScriptRoot
$stateFile = Join-Path $deployDir 'run\server.json'

if (-not (Test-Path -LiteralPath $stateFile)) {
    Write-Host 'No deployment state file found. Server is not running.'
    exit 0
}

try {
    $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
} catch {
    Write-Warning "State file is unreadable, removing it: $stateFile"
    Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue
    exit 0
}

function Get-CommandLine {
    param([int]$ProcessId)
    try {
        return (Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId").CommandLine
    } catch {
        return $null
    }
}

$nodePid = $state.pid
$launcherPid = $state.launcherPid

if ($nodePid) {
    $node = Get-Process -Id $nodePid -ErrorAction SilentlyContinue
    if ($node) {
        $commandLine = Get-CommandLine -ProcessId $nodePid
        if ($commandLine -and $commandLine -notmatch 'server\.js') {
            Write-Warning "PID $nodePid does not look like the Land Enclosure server; leaving it alone."
            Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue
            exit 1
        }
        Write-Host "Stopping node server PID $nodePid on port $($state.port) ..."
        Stop-Process -Id $nodePid -Force -ErrorAction SilentlyContinue
        $deadline = (Get-Date).AddSeconds(10)
        while ((Get-Date) -lt $deadline) {
            if (-not (Get-Process -Id $nodePid -ErrorAction SilentlyContinue)) { break }
            Start-Sleep -Milliseconds 200
        }
        if (Get-Process -Id $nodePid -ErrorAction SilentlyContinue) {
            throw "Process $nodePid did not exit."
        }
    } else {
        Write-Host "Node server is not running (stale PID $nodePid)."
    }
}

# The cmd.exe launcher waits for node, so it should be gone by now; clean up
# any leftover wrapper that still belongs to this deployment.
if ($launcherPid) {
    $launcher = Get-Process -Id $launcherPid -ErrorAction SilentlyContinue
    if ($launcher) {
        $commandLine = Get-CommandLine -ProcessId $launcherPid
        if ($commandLine -match 'launch\.cmd') {
            Stop-Process -Id $launcherPid -Force -ErrorAction SilentlyContinue
        }
    }
}

Remove-Item -LiteralPath $stateFile -Force -ErrorAction SilentlyContinue
Write-Host 'Server stopped. Data file was kept.'
