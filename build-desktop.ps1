param(
  [string]$OutputDir = "",
  [switch]$Install,
  [switch]$SkipTest,
  [switch]$ChinaMirror
)

$ErrorActionPreference = "Stop"
$RootDir = $PSScriptRoot
Set-Location $RootDir

$ParentDir = Split-Path $RootDir -Parent
if (-not $OutputDir) {
  $OutputDir = Join-Path $ParentDir "memoir-release"
}

function Run-Step {
  param([string]$Title, [scriptblock]$Action)
  Write-Host ""
  Write-Host "========================================" -ForegroundColor Cyan
  Write-Host "  $Title" -ForegroundColor Cyan
  Write-Host "========================================" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) {
    throw "Step failed: $Title (exit code $LASTEXITCODE)"
  }
}

Write-Host "Starting Family Memoir desktop build (official registry / proxy mode)..." -ForegroundColor Green

# 代理模式下使用官方源，避免国内镜像绕路超时（如需国内镜像可加 -ChinaMirror）
if ($ChinaMirror) {
  $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
  $env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
  $NpmRegistryArgs = @("--registry=https://registry.npmmirror.com/")
} else {
  Remove-Item Env:ELECTRON_MIRROR -ErrorAction SilentlyContinue
  Remove-Item Env:ELECTRON_BUILDER_BINARIES_MIRROR -ErrorAction SilentlyContinue
  $NpmRegistryArgs = @("--registry=https://registry.npmjs.org/")
}

# Prepare local offline Electron runtime using built-in tar.exe (avoids Expand-Archive ZIP64 bugs & network timeouts)
$ElectronDistDir = Join-Path $ParentDir ".electron-dist"
$ElectronExe = Join-Path $ElectronDistDir "electron.exe"
$MarkerFile = Join-Path $ElectronDistDir ".ok-tar"

$NeedExtract = $true
if ((Test-Path $MarkerFile) -and (Test-Path $ElectronExe)) {
  $exeSize = (Get-Item $ElectronExe).Length
  if ($exeSize -gt 100MB) {
    $NeedExtract = $false
  }
}

if ($NeedExtract) {
  $NodeElectronDist = Join-Path $RootDir "node_modules\electron\dist"
  $NodeElectronExe = Join-Path $NodeElectronDist "electron.exe"
  if ((Test-Path $NodeElectronExe) -and ((Get-Item $NodeElectronExe).Length -gt 100MB)) {
    $ElectronDistDir = $NodeElectronDist
    $ElectronExe = $NodeElectronExe
  } else {
    $CacheRoots = @(
      (Join-Path $env:LOCALAPPDATA "electron\Cache"),
      (Join-Path $env:LOCALAPPDATA "electron-builder\Cache")
    ) | Where-Object { $_ -and (Test-Path $_) }
    $CachedZip = $null
    foreach ($cRoot in $CacheRoots) {
      $hit = Get-ChildItem -Path $cRoot -Recurse -Filter "electron-v*-win32-x64.zip" -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -gt 80MB } |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if ($hit) {
        $CachedZip = $hit.FullName
        break
      }
    }
    if ($CachedZip) {
      Write-Host "Extracting cached Electron zip (via tar.exe): $CachedZip" -ForegroundColor Yellow
      if (Test-Path $ElectronDistDir) { Remove-Item -Recurse -Force $ElectronDistDir }
      New-Item -ItemType Directory -Path $ElectronDistDir -Force | Out-Null
      & tar.exe -xf $CachedZip -C $ElectronDistDir
      if ($LASTEXITCODE -eq 0 -and (Test-Path $ElectronExe) -and ((Get-Item $ElectronExe).Length -gt 100MB)) {
        Set-Content -Path $MarkerFile -Value "ok"
      } else {
        Write-Host "Cached zip extraction incomplete, cleaning up..." -ForegroundColor Yellow
        Remove-Item -Recurse -Force $ElectronDistDir -ErrorAction SilentlyContinue
      }
    }
  }
}

if ($Install -or -not (Test-Path (Join-Path $RootDir "node_modules"))) {
  Run-Step "Install root dependencies" { npm install @NpmRegistryArgs }
}
if ($Install -or -not (Test-Path (Join-Path $RootDir "frontend\node_modules\@vladmandic\face-api"))) {
  Run-Step "Install frontend dependencies" { npm --prefix frontend install @NpmRegistryArgs }
}
if ($Install -or -not (Test-Path (Join-Path $RootDir "backend\node_modules\ffmpeg-static")) -or -not (Test-Path (Join-Path $RootDir "backend\node_modules\ffprobe-static"))) {
  Run-Step "Install backend dependencies" { npm --prefix backend install --legacy-peer-deps @NpmRegistryArgs }
}

if (-not $SkipTest) {
  Run-Step "[1/4] Run backend tests" { npm --prefix backend test }
}

Run-Step "[2/4] Build frontend" { npm run build:fe }
Run-Step "[3/4] Build backend" { npm run build:be }

$OutputDirForward = $OutputDir -replace "\\", "/"

# 打包前先关闭从输出目录启动的旧应用：win-unpacked 下的 exe / debug.log 正被占用时，
# electron-builder 清理旧产物会报 EBUSY: resource busy or locked。
$running = @(Get-CimInstance Win32_Process | Where-Object {
  $_.ExecutablePath -and $_.ExecutablePath.StartsWith($OutputDir, [StringComparison]::OrdinalIgnoreCase)
})
if ($running.Count -gt 0) {
  Write-Host "检测到免安装版正在运行，先关闭再打包..." -ForegroundColor Yellow
  foreach ($p in $running) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 1200
  # 停掉可能残留的渲染/后端子进程
  Get-CimInstance Win32_Process | Where-Object {
    $_.ExecutablePath -and $_.ExecutablePath.StartsWith($OutputDir, [StringComparison]::OrdinalIgnoreCase)
  } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
}

# electron-builder v26 对 --config.directories.output=... 这类 CLI 参数解析不可靠，
# 改为生成临时 JSON 配置，打包结束自动清理。
$TmpConfig = Join-Path $RootDir "electron-builder.tmp.json"
$pkg = Get-Content (Join-Path $RootDir "package.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$buildConfig = $pkg.build
if (-not $buildConfig.directories) {
  $buildConfig | Add-Member -NotePropertyName directories -NotePropertyValue ([pscustomobject]@{})
}
$buildConfig.directories | Add-Member -NotePropertyName output -NotePropertyValue $OutputDirForward -Force
if ((Test-Path $ElectronExe) -and ((Get-Item $ElectronExe).Length -gt 100MB)) {
  $ElectronDistForward = $ElectronDistDir -replace "\\", "/"
  $buildConfig | Add-Member -NotePropertyName electronDist -NotePropertyValue $ElectronDistForward -Force
  Write-Host "Using local offline Electron runtime: $ElectronDistDir" -ForegroundColor Green
}
[IO.File]::WriteAllText($TmpConfig, ($buildConfig | ConvertTo-Json -Depth 20), (New-Object Text.UTF8Encoding $false))

try {
  Run-Step "[4/4] Package Windows installer -> $OutputDir" {
    & npx electron-builder --config $TmpConfig
  }
} finally {
  Remove-Item $TmpConfig -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "BUILD SUCCEEDED! Output folder:" -ForegroundColor Green
Write-Host "  $OutputDir" -ForegroundColor Yellow
Write-Host ""

if (Test-Path $OutputDir) {
  Start-Process explorer.exe $OutputDir
}
