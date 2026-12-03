#requires -Version 5.1
<#
.SYNOPSIS
    Install or rotate the feedback admin token on the production host.

.EXAMPLE
    $env:LE_SSH_PASSWORD='***'
    powershell -ExecutionPolicy Bypass -File deploy\prod\set-admin-token.ps1
#>
[CmdletBinding()]
param(
    [string]$TokenFile,
    [string]$HostName = '120.25.102.120',
    [string]$User = 'root',
    [string]$SshPassword = $env:LE_SSH_PASSWORD,
    [string]$SshKey,
    [switch]$KeepLocalToken
)

$ErrorActionPreference = 'Continue'

$prodDir = $PSScriptRoot
$deployDir = Split-Path -Path $prodDir -Parent
if ([string]::IsNullOrWhiteSpace($TokenFile)) {
    $TokenFile = Join-Path $deployDir 'artifacts\admin-token.txt'
}
if (-not (Test-Path -LiteralPath $TokenFile)) {
    throw "admin token file not found: $TokenFile"
}
$token = (Get-Content -LiteralPath $TokenFile -Raw).Trim()
if ($token.Length -lt 16) {
    throw "admin token too short: $TokenFile"
}

$installer = Join-Path $prodDir 'install-admin-token.sh'
if (-not (Test-Path -LiteralPath $installer)) {
    throw "installer not found: $installer"
}

$sshOpts = @(
    '-o', 'StrictHostKeyChecking=accept-new',
    '-o', "UserKnownHostsFile=$env:TEMP\land-enclosure-known_hosts",
    '-o', 'ConnectTimeout=20',
    '-o', 'LogLevel=ERROR'
)
if ($SshKey) {
    $sshOpts += @('-i', $SshKey, '-o', 'PreferredAuthentications=publickey')
} elseif ($SshPassword) {
    $askpass = Join-Path $env:TEMP 'le-askpass.cmd'
    [IO.File]::WriteAllText($askpass, "@echo off`r`necho $SshPassword`r`n", [Text.Encoding]::ASCII)
    $env:SSH_ASKPASS = $askpass
    $env:SSH_ASKPASS_REQUIRE = 'force'
    $env:DISPLAY = 'localhost:0'
    $sshOpts += @('-o', 'PreferredAuthentications=password', '-o', 'PubkeyAuthentication=no', '-o', 'NumberOfPasswordPrompts=1')
} else {
    throw 'need -SshPassword / $env:LE_SSH_PASSWORD, or -SshKey'
}

function Assert-LastExit([string]$What) {
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit $LASTEXITCODE)" }
}

$remoteToken = '/root/le-admin-token'
$remoteInstaller = '/root/le-install-admin-token.sh'
& scp -q @sshOpts $TokenFile "${User}@${HostName}:$remoteToken"
Assert-LastExit 'scp admin token'
& scp -q @sshOpts $installer "${User}@${HostName}:$remoteInstaller"
Assert-LastExit 'scp installer'
$remoteCommand = "bash $remoteInstaller; rc=`$?; rm -f $remoteInstaller; exit `$rc"
& ssh @sshOpts "${User}@${HostName}" $remoteCommand
Assert-LastExit 'remote admin token install'

if (-not $KeepLocalToken) {
    Remove-Item -LiteralPath $TokenFile -Force
    Write-Host "removed local admin token: $TokenFile"
}
Write-Host 'Admin token installed; open /v1/admin/ui on the public host.'
