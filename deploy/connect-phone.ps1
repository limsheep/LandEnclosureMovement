#requires -Version 5.1
<#
.SYNOPSIS
    Re-establish the USB reverse port forward used by the device-test build.

.DESCRIPTION
    The HarmonyOS device-test build points API_BASE at http://127.0.0.1:8787/v1
    and reaches the PC through `hdc rport tcp:8787 tcp:8787`.
    That forward is lost when the USB cable is unplugged or the hdc server
    restarts, and the app then reports "网络不可用". Run this script after
    reconnecting the phone.

.PARAMETER Port
    Port to forward. Default 8787.

.PARAMETER HdcPath
    Optional explicit path to hdc.exe.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\connect-phone.ps1
#>
[CmdletBinding()]
param(
    [int]$Port = 8787,
    [string]$HdcPath
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($HdcPath)) {
    $candidates = @(
        'C:\Program Files\Huawei\DevEco Studio\sdk\default\openharmony\toolchains\hdc.exe',
        (Join-Path $env:LOCALAPPDATA 'Huawei\Sdk\openharmony\toolchains\hdc.exe')
    )
    $HdcPath = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $HdcPath) {
        $cmd = Get-Command hdc -ErrorAction SilentlyContinue
        if ($cmd) { $HdcPath = $cmd.Source }
    }
}
if (-not $HdcPath -or -not (Test-Path -LiteralPath $HdcPath)) {
    throw 'hdc.exe not found. Pass -HdcPath "C:\...\hdc.exe".'
}

$targets = & $HdcPath list targets -v 2>&1
$usbTarget = $targets |
    Where-Object { $_ -match '\bConnected\b' -and $_ -notmatch 'COM\d' } |
    ForEach-Object { ($_ -split '\s+')[0] } |
    Select-Object -First 1
if (-not $usbTarget) {
    throw 'No HarmonyOS device found. Connect the phone with USB debugging enabled, then run this script again.'
}
Write-Host "Device: $usbTarget"

$forwards = & $HdcPath fport ls 2>&1
$needle = "tcp:$Port tcp:$Port"
$existing = $forwards | Where-Object { $_ -match [regex]::Escape($needle) -and $_ -match '\[Reverse\]' }
if ($existing) {
    Write-Host "Reverse forward already active: $needle"
} else {
    $result = & $HdcPath rport "tcp:$Port" "tcp:$Port" 2>&1
    Write-Host ($result -join ' ')
    # 以 fport ls 的实际结果为准：不同 PowerShell 版本下 hdc 的退出码/流向不稳定。
    $forwards = & $HdcPath fport ls 2>&1
    $created = $forwards | Where-Object {
        $_ -match [regex]::Escape($needle) -and $_ -match '\[Reverse\]'
    }
    if (-not $created) {
        throw "Failed to create the reverse port forward. hdc output: $($result -join ' ')"
    }
    Write-Host "Reverse forward created: $needle"
}

try {
    $health = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/v1/health" -UseBasicParsing -TimeoutSec 3
    Write-Host "Server health: $($health.Content)"
} catch {
    Write-Warning "Server health check failed: $($_.Exception.Message)"
    Write-Warning 'Start the server with deploy\start.ps1 first.'
}

Write-Host ''
Write-Host 'Now retry login in the app; it should reach the PC over USB.'
