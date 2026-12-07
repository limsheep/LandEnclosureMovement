#requires -Version 5.1
<#
.SYNOPSIS
    Deploy code/server to the production host (Alibaba Cloud Linux 3 + systemd + nginx).

.DESCRIPTION
    0. Run the experience test gate (test/run-all.mjs --gate)
    1. Pack code/server locally (src, package.json, package-lock.json, README.md)
    2. scp the tarball, provision.sh and a one-shot password file to /tmp
    3. Run provision.sh remotely (idempotent), then delete the password file
    4. Verify /v1/health over the public address

    The password only ever reaches ssh/scp through SSH_ASKPASS; it is never a
    command-line argument and never written into this repository.

    This file is deliberately ASCII-only: Windows PowerShell 5.1 parses
    non-BOM UTF-8 scripts as ANSI and mangles quoted strings.

.PARAMETER HostName
    Public address of the server. Default 120.25.102.120.

.PARAMETER User
    SSH login user. Default root (needs to install packages and create users).

.PARAMETER SshPassword
    SSH password; defaults to $env:LE_SSH_PASSWORD. Use -SshKey instead if you
    have a key installed.

.PARAMETER LimPassword
    Password to set for the service account "lim"; defaults to $env:LIM_PASSWORD.
    When empty the existing password is left alone.

.PARAMETER SkipTests
    Skip the experience test gate. Do not use for releases: the gate must pass.

.PARAMETER WithDevice
    Run the real-device UI smoke test as part of the gate (sets LE_TEST_DEVICE=1).
    Requires a connected HarmonyOS device with the app installed.

.PARAMETER Port
    Public HTTP port served by nginx. Default 80.

.EXAMPLE
    $env:LE_SSH_PASSWORD='***'; $env:LIM_PASSWORD='***'
    powershell -ExecutionPolicy Bypass -File deploy\prod\deploy.ps1
#>
[CmdletBinding()]
param(
    [string]$HostName = '120.25.102.120',
    [string]$User = 'root',
    [string]$SshPassword = $env:LE_SSH_PASSWORD,
    [string]$LimPassword = $env:LIM_PASSWORD,
    [string]$SshKey,
    [int]$Port = 80,
    [switch]$SkipVerify,
    [switch]$SkipTests,
    [switch]$WithDevice
)

# Native tools (ssh/scp/tar) write progress and warnings to stderr; Windows
# PowerShell 5.1 turns that into a terminating error under EAP=Stop.  Relax it
# and check $LASTEXITCODE explicitly instead.
$ErrorActionPreference = 'Continue'

$prodDir = $PSScriptRoot
$repoRoot = Split-Path -Path (Split-Path -Path $prodDir -Parent) -Parent
$serverDir = Join-Path $repoRoot 'code\server'

if (-not (Test-Path -LiteralPath (Join-Path $serverDir 'src\server.js'))) {
    throw "missing $serverDir\src\server.js"
}

# ---- 0. experience gate: no release without all automated tests ----
if (-not $SkipTests) {
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) {
        throw 'node was not found in PATH; the experience test gate needs Node 22.7+'
    }
    $gate = Join-Path $repoRoot 'test\run-all.mjs'
    if (-not (Test-Path -LiteralPath $gate)) {
        throw "missing test gate $gate"
    }
    Write-Host '=== 0/5 experience test gate ===' -ForegroundColor Cyan
    if ($WithDevice) { $env:LE_TEST_DEVICE = '1' }
    & $node.Source $gate --gate
    if ($LASTEXITCODE -ne 0) {
        throw 'experience test gate failed; deployment aborted'
    }
}

# ---- SSH options: key first, otherwise a throwaway askpass helper ----
# Paths must stay ASCII: Windows OpenSSH fails to spawn an askpass helper living
# under a profile directory with non-ASCII characters (CreateProcessW error 2).
$sshTmp = $env:PUBLIC
if ([string]::IsNullOrWhiteSpace($sshTmp)) { $sshTmp = $env:TEMP }
$sshOpts = @(
    '-o', 'StrictHostKeyChecking=accept-new',
    '-o', "UserKnownHostsFile=$sshTmp\le-known_hosts",
    '-o', 'ConnectTimeout=20',
    '-o', 'LogLevel=ERROR'
)
if ($SshKey) {
    $sshOpts += @('-i', $SshKey, '-o', 'PreferredAuthentications=publickey')
} elseif ($SshPassword) {
    # Windows OpenSSH refuses to spawn a .cmd as SSH_ASKPASS (posix_spawnp: No such
    # file), so compile a tiny console helper that echoes the password from the
    # environment. The password never touches the disk.
    $askpassExe = Join-Path $sshTmp 'le-askpass.exe'
    $askpassSource = 'using System; public class AskPass { ' +
        'public static int Main(string[] a) { ' +
        'Console.Out.Write(Environment.GetEnvironmentVariable("LE_ASKPASS_SECRET") ?? ""); ' +
        'return 0; } }'
    $askpassReady = $false
    try {
        if (Test-Path -LiteralPath $askpassExe) { Remove-Item -LiteralPath $askpassExe -Force }
        Add-Type -TypeDefinition $askpassSource -OutputAssembly $askpassExe `
            -OutputType ConsoleApplication -ErrorAction Stop
        $askpassReady = Test-Path -LiteralPath $askpassExe
    } catch {
        $askpassReady = $false
    }
    if ($askpassReady) {
        $env:LE_ASKPASS_SECRET = $SshPassword
        $env:SSH_ASKPASS = $askpassExe
    } else {
        # Fallback for older OpenSSH builds that still accept a batch file.
        $askpass = Join-Path $env:TEMP 'le-askpass.cmd'
        [IO.File]::WriteAllText($askpass, "@echo off`r`necho $SshPassword`r`n", [Text.Encoding]::ASCII)
        $env:SSH_ASKPASS = $askpass
    }
    $env:SSH_ASKPASS_REQUIRE = 'force'
    $env:DISPLAY = 'localhost:0'
    $sshOpts += @('-o', 'PreferredAuthentications=password', '-o', 'PubkeyAuthentication=no', '-o', 'NumberOfPasswordPrompts=1')
} else {
    throw 'need -SshPassword / $env:LE_SSH_PASSWORD, or -SshKey'
}

function Assert-LastExit([string]$What) {
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit $LASTEXITCODE)" }
}

# ---- 1. package ----
Write-Host '=== 1/5 pack ===' -ForegroundColor Cyan
$tarPath = Join-Path $env:TEMP 'land-enclosure.tar.gz'
if (Test-Path -LiteralPath $tarPath) { Remove-Item -LiteralPath $tarPath -Force }
$items = @('src', 'version.json', 'package.json', 'package-lock.json', 'README.md') |
    Where-Object { Test-Path -LiteralPath (Join-Path $serverDir $_) }
& tar.exe -czf $tarPath -C $serverDir @items
Assert-LastExit 'tar'
$size = [math]::Round((Get-Item -LiteralPath $tarPath).Length / 1KB, 1)
Write-Host "  $tarPath ($size KB) <- $($items -join ', ')"

# ---- 2. upload ----
Write-Host '=== 2/5 upload ===' -ForegroundColor Cyan
$provScript = Join-Path $prodDir 'provision.sh'
# Upload with LF endings: a CRLF shell script dies on the server at
# `set -euo pipefail` ("invalid option name") because core.autocrlf rewrites it
# in the Windows working tree.
$provUpload = Join-Path $sshTmp 'le-provision.sh'
$provText = [IO.File]::ReadAllText($provScript).Replace("`r`n", "`n")
[IO.File]::WriteAllText($provUpload, $provText, (New-Object Text.UTF8Encoding $false))
$envFile = Join-Path $sshTmp 'land-enclosure.env'
$envLines = @()
if ($LimPassword) {
    $escaped = $LimPassword -replace "'", "'\''"
    $envLines += "LIM_PASSWORD='$escaped'"
}
[IO.File]::WriteAllText($envFile, ($envLines -join "`n") + "`n", (New-Object Text.UTF8Encoding $false))

& scp -q @sshOpts $tarPath $envFile "${User}@${HostName}:/tmp/"
Assert-LastExit 'scp'
& scp -q @sshOpts $provUpload "${User}@${HostName}:/tmp/provision.sh"
Assert-LastExit 'scp provision'

# ---- 3. provision ----
Write-Host '=== 3/5 provision ===' -ForegroundColor Cyan
$remote = 'chmod 600 /tmp/land-enclosure.env /tmp/land-enclosure.tar.gz; ' +
          'set -a; . /tmp/land-enclosure.env; set +a; ' +
          'bash /tmp/provision.sh; rc=$?; ' +
          'rm -f /tmp/land-enclosure.env; exit $rc'
& ssh @sshOpts "${User}@${HostName}" $remote
Assert-LastExit 'provision'

# ---- 4. verify over the public address ----
if (-not $SkipVerify) {
    Write-Host '=== 4/5 verify ===' -ForegroundColor Cyan
    # 443 由 nginx 的 TLS 站点提供，必须用 https；80 走 ACME/明文跳转。
    $scheme = if ($Port -eq 443) { 'https' } else { 'http' }
    $base = "${scheme}://${HostName}"
    if ($Port -ne 80 -and $Port -ne 443) { $base = "${scheme}://${HostName}:$Port" }
    $deadline = (Get-Date).AddSeconds(120)
    $health = $null
    while ((Get-Date) -lt $deadline) {
        try {
            $health = Invoke-RestMethod -Uri "$base/v1/health" -TimeoutSec 8
            if ($health.ok -eq $true) { break }
        } catch { Start-Sleep -Seconds 3 }
    }
    if (-not $health -or $health.ok -ne $true) {
        throw "public $base/v1/health is not reachable; check the cloud security group allows TCP $Port"
    }
    Write-Host "  GET $base/v1/health -> ok"
    $root = Invoke-RestMethod -Uri "$base/" -TimeoutSec 8
    Write-Host "  GET $base/ -> $($root.service)/$($root.status)"
    try {
        Invoke-RestMethod -Uri "$base/v1/auth/dev" -Method Post -Body '{"nickname":"x"}' `
            -ContentType 'application/json' -TimeoutSec 8 | Out-Null
        Write-Host '  POST /v1/auth/dev -> ENABLED (production expects disabled)' -ForegroundColor Yellow
    } catch {
        Write-Host '  POST /v1/auth/dev -> disabled (expected)'
    }
    Write-Host ''
    Write-Host "API: $base/v1" -ForegroundColor Green
}
