#requires -Version 5.1
<#
.SYNOPSIS
    Install the Huawei Account Kit OAuth client secret on the production host.

.DESCRIPTION
    The secret is uploaded to /tmp, then installed as a root-only 600 file at
    /etc/land-enclosure/huawei-client-secret. A systemd drop-in points the
    service at it through HUAWEI_CLIENT_SECRET_FILE, so the secret never appears
    in the unit file or command line. The local secret file is removed after a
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

$remoteTmp = '/root/le-huawei-secret'
& scp -q @sshOpts $SecretFile "${User}@${HostName}:$remoteTmp"
Assert-LastExit 'scp secret'

$remote = @'
set -e
install -d -m 700 /etc/land-enclosure
install -m 600 -o root -g root /root/le-huawei-secret /etc/land-enclosure/huawei-client-secret
rm -f /root/le-huawei-secret
mkdir -p /etc/systemd/system/land-enclosure.service.d
cat > /etc/systemd/system/land-enclosure.service.d/huawei-secret.conf <<'EOF'
[Service]
Environment=HUAWEI_CLIENT_SECRET_FILE=/etc/land-enclosure/huawei-client-secret
EOF
chmod 600 /etc/systemd/system/land-enclosure.service.d/huawei-secret.conf
systemctl daemon-reload
systemctl restart land-enclosure
sleep 1
curl -fsS http://127.0.0.1:8787/v1/health
echo
journalctl -u land-enclosure -n 4 --no-pager | grep -E '华为登录|Started' || true
'@
& ssh @sshOpts "${User}@${HostName}" $remote
Assert-LastExit 'remote install'

if (-not $KeepLocalSecret) {
    Remove-Item -LiteralPath $SecretFile -Force
    Write-Host "removed local secret file: $SecretFile"
}
Write-Host 'Huawei client secret installed; service log should say 授权码 + ID Token 校验.'
