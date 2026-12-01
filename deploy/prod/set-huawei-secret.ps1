#requires -Version 5.1
<#
.SYNOPSIS
    Install the Huawei Account Kit OAuth client secret on the production host.

.DESCRIPTION
    The secret is uploaded to /root, one preflight call checks it against Huawei's
    token endpoint, and only a valid secret is installed as a lim-readable 600
    file. A systemd drop-in points the service at it through
    HUAWEI_CLIENT_SECRET_FILE. The local secret file is removed after a
    successful deployment unless -KeepLocalSecret is passed.

.PARAMETER SecretFile
    Local file containing the AGC OAuth 2.0 Client Secret. Default:
    deploy/artifacts/huawei-client-secret.txt

.PARAMETER SshPassword
    SSH password; defaults to $env:LE_SSH_PASSWORD. Use -SshKey instead if a key
    is installed.

.EXAMPLE
    $env:LE_SSH_PASSWORD='***'
    powershell -ExecutionPolicy Bypass -File deploy\prod\set-huawei-secret.ps1
#>
[CmdletBinding()]
param(
    [string]$SecretFile,
    [string]$HostName = '120.25.102.120',
    [string]$User = 'root',
    [string]$SshPassword = $env:LE_SSH_PASSWORD,
    [string]$SshKey,
    [switch]$KeepLocalSecret
)

$ErrorActionPreference = 'Continue'

$prodDir = $PSScriptRoot
$deployDir = Split-Path -Path $prodDir -Parent
if ([string]::IsNullOrWhiteSpace($SecretFile)) {
    $SecretFile = Join-Path $deployDir 'artifacts\huawei-client-secret.txt'
}
if (-not (Test-Path -LiteralPath $SecretFile)) {
    throw "secret file not found: $SecretFile"
}
$secret = (Get-Content -LiteralPath $SecretFile -Raw).Trim()
if ($secret.Length -lt 8) {
    throw "secret file looks empty/too short: $SecretFile"
}

$remoteScriptLocal = Join-Path $prodDir 'install-huawei-secret.sh'
if (-not (Test-Path -LiteralPath $remoteScriptLocal)) {
    throw "remote installer not found: $remoteScriptLocal"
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

$remoteSecret = '/root/le-huawei-secret'
$remoteScriptPath = '/root/le-install-huawei-secret.sh'
& scp -q @sshOpts $SecretFile "${User}@${HostName}:$remoteSecret"
Assert-LastExit 'scp secret'
& scp -q @sshOpts $remoteScriptLocal "${User}@${HostName}:$remoteScriptPath"
Assert-LastExit 'scp installer'
$remoteCommand = "bash $remoteScriptPath; rc=`$?; rm -f $remoteScriptPath; exit `$rc"
& ssh @sshOpts "${User}@${HostName}" $remoteCommand
Assert-LastExit 'remote install'

if (-not $KeepLocalSecret) {
    Remove-Item -LiteralPath $SecretFile -Force
    Write-Host "removed local secret file: $SecretFile"
}
Write-Host 'Huawei client secret installed; service log should say 授权码 + ID Token 校验.'
