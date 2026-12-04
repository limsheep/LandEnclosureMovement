#requires -Version 5.1
<#
.SYNOPSIS
    Bump version + build the HarmonyOS HAP for a device.

.DESCRIPTION
    Every invocation writes a new versionName/versionCode/buildNumber and a
    CHANGELOG entry, then builds with the local DevEco Studio SDK.
    Use -SkipBump only for a byte-for-byte rebuild of the same version.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts\build-device.ps1 -Note "修复定位刷新"
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Note,
    [ValidateSet('patch', 'minor', 'major')]
    [string]$VersionKind = 'patch',
    [string]$DevEcoHome = 'C:\Program Files\Huawei\DevEco Studio',
    [string]$TempName = 'le-device-build',
    [switch]$SkipBump
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Path $PSScriptRoot -Parent
$project = Join-Path $repo 'code\harmony'

if (-not $SkipBump) {
    & node (Join-Path $repo 'scripts\version.mjs') bump "--$VersionKind" --note $Note
    if ($LASTEXITCODE -ne 0) { throw 'version bump failed' }
}

$temp = Join-Path $env:TEMP $TempName
if (Test-Path $temp) { Remove-Item -Recurse -Force $temp }
New-Item -ItemType Directory -Force -Path $temp | Out-Null
robocopy $project $temp /E /XD build .hvigor .idea /NFL /NDL /NJH /NJS /NP | Out-Null
Copy-Item (Join-Path $DevEcoHome 'plugins\openharmony\lib\templates\project\New Project\code template\hvigor\hvigor-wrapper.js') (Join-Path $temp 'hvigor\hvigor-wrapper.js') -Force
Copy-Item (Join-Path $DevEcoHome 'tools\hvigor\bin\hvigorw.bat') (Join-Path $temp 'hvigorw.bat') -Force
Copy-Item (Join-Path $DevEcoHome 'tools\hvigor\bin\hvigorw.js') (Join-Path $temp 'hvigorw.js') -Force
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $temp 'local.properties'),
    ('sdk.dir=' + ($DevEcoHome + '\sdk').Replace('\', '\\').Replace(':', '\:')), $utf8)
$log = Join-Path $env:TEMP ($TempName + '.log')
$command = "cd /d `"$temp`" && set `"DEVECO_SDK_HOME=$DevEcoHome\sdk`" && set `"JAVA_HOME=$DevEcoHome\jbr`" && set `"PATH=$DevEcoHome\jbr\bin;%PATH%`" && `"$DevEcoHome\tools\hvigor\bin\hvigorw.bat`" --mode module -p module=entry@default -p product=default assembleHap --no-daemon > `"$log`" 2>&1"
cmd /c $command
$exit = $LASTEXITCODE
Write-Host "build exit=$exit"
$hap = Get-ChildItem (Join-Path $temp 'entry\build\default\outputs\default') -Filter 'entry-default-signed.hap' -ErrorAction SilentlyContinue
if ($hap) { Write-Host ('HAP: ' + $hap.FullName + ' (' + $hap.Length + ' bytes)') }
Get-Content $log -Tail 10
exit $exit
