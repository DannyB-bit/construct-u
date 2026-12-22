# Construct U + FEQ v3.0 (Qwen4-35B-A3B + 27L Vision) — 1-Click Launcher (Windows PowerShell)
param(
  [ValidateSet("exact", "turbo", "canp")]
  [string]$Mode = "turbo",
  [string]$WeightsDir = $env:QWEN4_ANYWHERE_DIR,
  [int]$Port = 8080,
  [int]$UiPort = 8765,
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$StudioDir = Split-Path -Parent $ScriptDir
Set-Location $StudioDir

$FeqRepoSpec = "feq[hub] @ git+https://github.com/DannyB-bit/Framework-Engine-Quantized.git"

# 1. Locate Python
$PythonBin = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $PythonBin) {
  $PythonBin = (Get-Command python3 -ErrorAction SilentlyContinue).Source
}
if (-not $PythonBin) {
  throw "Python 3.9+ is required. Install Python and re-run this script."
}

# 2. Ensure FEQ library is installed (reuse if available, else isolated venv in LOCALAPPDATA)
$FeqPy = $PythonBin
$FeqArgsPrefix = @("-m", "feq")
$FeqCmd = Get-Command feq -ErrorAction SilentlyContinue
& $PythonBin -c "import feq" 2>$null
if ($LASTEXITCODE -eq 0) {
  if ($FeqCmd) { $FeqExe = $FeqCmd.Source; $FeqArgsPrefix = @() } else { $FeqExe = $PythonBin }
} else {
  $VenvDir = Join-Path $env:LOCALAPPDATA "ConstructU\venv"
  $VenvPy = Join-Path $VenvDir "Scripts\python.exe"
  if (-not (Test-Path $VenvPy)) {
    Write-Host "[Construct U] Creating isolated environment at $VenvDir..."
    New-Item -ItemType Directory -Force -Path (Split-Path $VenvDir) | Out-Null
    & $PythonBin -m venv $VenvDir
  }
  $FeqPy = $VenvPy
  & $FeqPy -c "import feq" 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[Construct U] Installing FEQ v3.0 library..."
    & $FeqPy -m pip install --upgrade pip setuptools wheel
    & $FeqPy -m pip install $FeqRepoSpec
  }
  $VenvFeq = Join-Path $VenvDir "Scripts\feq.exe"
  if (Test-Path $VenvFeq) { $FeqExe = $VenvFeq; $FeqArgsPrefix = @() } else { $FeqExe = $FeqPy }
}

function Test-HasWeights([string]$Dir) {
  if ([string]::IsNullOrWhiteSpace($Dir)) { return $false }
  return (Test-Path (Join-Path $Dir "manifest.json")) -or (Test-Path (Join-Path $Dir "q4_256\manifest.json"))
}

# 3. Auto-detect local weights or download FEQ-NVQ2F-68 + 27L Vision
if (-not (Test-HasWeights $WeightsDir)) {
  $Candidates = @(
    (Join-Path $StudioDir "weights"),
    (Join-Path $env:USERPROFILE ".cache\feq\weights\TheAiCollectiveART--Qwen4-35b-a3b-Anywhere\weights"),
    (Join-Path $env:USERPROFILE ".cache\feq\weights\TheAiCollectiveART--Qwen4-35b-a3b-Anywhere")
  )
  foreach ($c in $Candidates) {
    if (Test-HasWeights $c) { $WeightsDir = $c; break }
  }
}

if (-not (Test-HasWeights $WeightsDir)) {
  $WeightsDir = Join-Path $env:USERPROFILE ".cache\feq\weights\TheAiCollectiveART--Qwen4-35b-a3b-Anywhere\weights"
  Write-Host "[Construct U] Downloading default model (TheAiCollectiveART/Qwen4-35b-a3b-Anywhere · NVQ2F-68 + 27L Vision)..."
  & $FeqExe @($FeqArgsPrefix + @("download", "--nvq2f68", "--dest", $WeightsDir))
}

# 4. Ensure native FEQ binary is compiled
Write-Host "[Construct U] Verifying FEQ native engine build..."
try { & $FeqExe @($FeqArgsPrefix + @("build")) } catch {}

# 5. Start FEQ server, local bridge, and static UI server
$Procs = @()
try {
  Write-Host "[Construct U] Starting FEQ v3.0 server on http://127.0.0.1:$Port (mode=$Mode)..."
  $feqProc = Start-Process -FilePath $FeqExe -ArgumentList ($FeqArgsPrefix + @("serve", "--weights-dir", $WeightsDir, "--mode", $Mode, "--port", "$Port")) -PassThru -NoNewWindow
  $Procs += $feqProc

  if (Test-Path (Join-Path $StudioDir "server_bridge.py")) {
    Write-Host "[Construct U] Starting local runner bridge on http://127.0.0.1:8766..."
    $bridgeProc = Start-Process -FilePath $PythonBin -ArgumentList @((Join-Path $StudioDir "server_bridge.py")) -PassThru -NoNewWindow
    $Procs += $bridgeProc
  }

  Write-Host "[Construct U] Serving Construct U Studio on http://127.0.0.1:$UiPort/..."
  $uiProc = Start-Process -FilePath $PythonBin -ArgumentList @("-m", "http.server", "$UiPort", "--bind", "127.0.0.1", "--directory", $StudioDir) -PassThru -NoNewWindow
  $Procs += $uiProc

  for ($i = 0; $i -lt 30; $i++) {
    try {
      Invoke-WebRequest -Uri "http://127.0.0.1:$Port/v1/feq/status" -UseBasicParsing -TimeoutSec 1 | Out-Null
      break
    } catch { Start-Sleep -Milliseconds 500 }
  }

  $Url = "http://127.0.0.1:$UiPort/"
  Write-Host ""
  Write-Host "================================================================"
  Write-Host "  Construct U + FEQ v3.0 Ready!"
  Write-Host "  UI:      $Url"
  Write-Host "  Model:   $WeightsDir"
  Write-Host "  Engine:  http://127.0.0.1:$Port/v1  (mode=$Mode)"
  Write-Host "  Press Ctrl+C to stop all services."
  Write-Host "================================================================"
  Write-Host ""

  if (-not $NoBrowser) {
    $Edge = (Get-Command msedge -ErrorAction SilentlyContinue).Source
    $Chrome = (Get-Command chrome -ErrorAction SilentlyContinue).Source
    if ($Chrome) { Start-Process -FilePath $Chrome -ArgumentList "--app=$Url" }
    elseif ($Edge) { Start-Process -FilePath $Edge -ArgumentList "--app=$Url" }
    else { Start-Process $Url }
  }

  Wait-Process -Id ($Procs | ForEach-Object { $_.Id })
} finally {
  Write-Host "`n[Construct U] Stopping services..."
  foreach ($p in $Procs) {
    if ($p -and -not $p.HasExited) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
  }
}
