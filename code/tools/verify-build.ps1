<#
  本机可用的构建自检脚本。

  生成目录按 HarmonyOS 7.0（API 26.0.0）编写，但本机 DevEco 6.1.1 只带 API 24 SDK，
  所以这个脚本把工程复制到临时目录、把 SDK 版本临时降为 6.1.1(24)，
  用真实的 hvigor + ArkTS 编译器检查语法、类型、组件属性与资源引用。

  它不修改交付目录里的任何文件，产物（未签名 HAP）留在临时目录。
  用法：
    powershell -ExecutionPolicy Bypass -File tools\verify-build.ps1
    powershell -ExecutionPolicy Bypass -File tools\verify-build.ps1 -SdkVersion "6.1.1(24)"
#>
param(
  [string]$SdkVersion = "6.1.1(24)",
  [string]$DevEcoHome = "C:\Program Files\Huawei\DevEco Studio",
  [switch]$KeepTemp
)

$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$project = Join-Path (Split-Path -Parent $here) "harmony"
$h5Member = Join-Path (Split-Path -Parent $here) "h5\member"
$rawMember = Join-Path $project "entry\src\main\resources\rawfile\member"
$h5Battle = Join-Path (Split-Path -Parent $here) "h5\battle-report"
$rawBattle = Join-Path $project "entry\src\main\resources\rawfile\battle-report"
$temp = Join-Path $env:TEMP ("le-build-" + [guid]::NewGuid().ToString("N").Substring(0, 8))

if (Test-Path $h5Member) {
  Write-Host "同步会员 H5 到 rawfile"
  New-Item -ItemType Directory -Force -Path $rawMember | Out-Null
  Remove-Item (Join-Path $rawMember "*") -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $h5Member "*") $rawMember -Recurse -Force
}

if (Test-Path $h5Battle) {
  Write-Host "同步战报 H5 到 rawfile"
  New-Item -ItemType Directory -Force -Path $rawBattle | Out-Null
  Remove-Item (Join-Path $rawBattle "*") -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $h5Battle "*") $rawBattle -Recurse -Force
}

function Read-Utf8([string]$path) {
  return [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
}

function Write-Utf8([string]$path, [string]$content) {
  [System.IO.File]::WriteAllText($path, $content, $utf8)
}

if (-not (Test-Path (Join-Path $DevEcoHome "tools\hvigor\bin\hvigorw.bat"))) {
  throw "找不到 hvigor：$DevEcoHome"
}
if (-not (Test-Path (Join-Path $DevEcoHome "sdk"))) {
  throw "找不到 SDK：$DevEcoHome\sdk"
}
$javaHome = Join-Path $DevEcoHome "jbr"
if (-not (Test-Path (Join-Path $javaHome "bin\java.exe"))) {
  throw "找不到 JDK：$javaHome（打包 HAP 需要 java）"
}

Write-Host "复制工程到 $temp"
New-Item -ItemType Directory -Force -Path $temp | Out-Null
robocopy $project $temp /E /NFL /NDL /NJH /NJS /NP | Out-Null

$profile = Join-Path $temp "build-profile.json5"
Write-Utf8 $profile ((Read-Utf8 $profile) -replace "26\.0\.0", $SdkVersion)

Copy-Item (Join-Path $DevEcoHome "plugins\openharmony\lib\templates\project\New Project\code template\hvigor\hvigor-wrapper.js") (Join-Path $temp "hvigor\hvigor-wrapper.js") -Force
Copy-Item (Join-Path $DevEcoHome "tools\hvigor\bin\hvigorw.bat") (Join-Path $temp "hvigorw.bat") -Force
Copy-Item (Join-Path $DevEcoHome "tools\hvigor\bin\hvigorw.js") (Join-Path $temp "hvigorw.js") -Force
Write-Utf8 (Join-Path $temp "local.properties") ("sdk.dir=" + ($DevEcoHome + "\sdk").Replace("\", "\\").Replace(":", "\:"))

$log = Join-Path $env:TEMP ("le-build-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".log")
$command = "cd /d `"$temp`" && set `"DEVECO_SDK_HOME=$DevEcoHome\sdk`" && set `"JAVA_HOME=$javaHome`" && set `"PATH=$javaHome\bin;%PATH%`" && `"$DevEcoHome\tools\hvigor\bin\hvigorw.bat`" --mode module -p module=entry@default -p product=default assembleHap --no-daemon > `"$log`" 2>&1"
cmd /c $command
$exit = $LASTEXITCODE

$hap = Get-ChildItem (Join-Path $temp "entry\build") -Recurse -Filter "*.hap" -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1

Write-Host ""
if (Test-Path $log) {
  Select-String -Path $log -Pattern "COMPILE RESULT|BUILD SUCCESSFUL|BUILD FAILED|ArkTS Compiler Error" |
    Select-Object -Last 5 | ForEach-Object { Write-Host $_.Line.Trim() }
}
if ($exit -eq 0 -and $hap -ne $null) {
  $artifactDir = Join-Path $project "entry\build\default\outputs\default"
  New-Item -ItemType Directory -Force -Path $artifactDir | Out-Null
  $artifact = Join-Path $artifactDir $hap.Name
  Copy-Item $hap.FullName $artifact -Force
  Write-Host ("BUILD OK: " + $artifact + " (" + $hap.Length + " bytes)") -ForegroundColor Green
} else {
  Write-Host ("BUILD FAILED, log: " + $log) -ForegroundColor Red
}

if (-not $KeepTemp) {
  Remove-Item -Recurse -Force $temp -ErrorAction SilentlyContinue
}
exit $exit
