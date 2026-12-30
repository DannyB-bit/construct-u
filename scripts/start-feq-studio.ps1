# Construct U + FEQ v4.7.4 (Qwen4-35B-A3B / Muse-Glimmer-1.5-30B) — 1-Click Launcher (Windows PowerShell)
param(
  [ValidateSet("qwen4-35b-a3b", "qwen4", "muse-glimmer-1.5-30b", "muse-glimmer", "muse")]
  [string]$Model = $(if ($env:FEQ_MODEL) { $env:FEQ_MODEL } else { "qwen4-35b-a3b" }),
  [ValidateSet("auto", "exact", "turbo", "canp")]
  [string]$Mode = "auto",
  [string]$WeightsDir = $env:QWEN4_ANYWHERE_DIR,
  [int]$Port = 8080,
  [int]$UiPort = 8765,
  [int]$BridgePort = 8766,
  [switch]$Detached,
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$StudioDir = Split-Path -Parent $ScriptDir
Set-Location $StudioDir

$FeqRepoSpec = "feq[hub] @ git+https://github.com/DannyB-bit/Framework-Engine-Quantized.git"
$StateDir = Join-Path $env:LOCALAPPDATA "ConstructU"
$LogDir = Join-Path $StateDir "logs"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Test-PortOpen([string]$HostName, [int]$TargetPort) {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $iar = $client.BeginConnect($HostName, $TargetPort, $null, $null)
    $ok = $iar.AsyncWaitHandle.WaitOne(350, $false)
    if ($ok -and $client.Connected) {
      $client.EndConnect($iar)
      $client.Close()
      return $true
    }
    $client.Close()
    return $false
  } catch { return $false }
}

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
$VenvDir = Join-Path $StateDir "venv"
$VenvPy = Join-Path $VenvDir "Scripts\python.exe"
$VenvFeq = Join-Path $VenvDir "Scripts\feq.exe"

if (Test-Path $VenvPy) {
  & $VenvPy -c "import feq" 2>$null
  if ($LASTEXITCODE -eq 0) {
    $FeqPy = $VenvPy
    if (Test-Path $VenvFeq) { $FeqExe = $VenvFeq; $FeqArgsPrefix = @() } else { $FeqExe = $FeqPy }
  }
}

if (-not $FeqExe) {
  & $PythonBin -c "import feq" 2>$null
  if ($LASTEXITCODE -eq 0) {
    if ($FeqCmd) { $FeqExe = $FeqCmd.Source; $FeqArgsPrefix = @() } else { $FeqExe = $PythonBin }
  } else {
    if (-not (Test-Path $VenvPy)) {
      Write-Host "[Construct U] Creating isolated environment at $VenvDir..."
      New-Item -ItemType Directory -Force -Path $StateDir | Out-Null
      & $PythonBin -m venv $VenvDir
    }
    $FeqPy = $VenvPy
    & $FeqPy -c "import feq" 2>$null
    if ($LASTEXITCODE -ne 0) {
      Write-Host "[Construct U] Installing FEQ v4.7.4 library..."
      & $FeqPy -m pip install --upgrade pip setuptools wheel
      & $FeqPy -m pip install $FeqRepoSpec
    }
    if (Test-Path $VenvFeq) { $FeqExe = $VenvFeq; $FeqArgsPrefix = @() } else { $FeqExe = $FeqPy }
  }
}

$IsMuse = $Model -like "muse*"
$ModelSlug = if ($IsMuse) { "TheAiCollectiveART--Muse-Glimmer-1.5-30B-Anywhere" } else { "TheAiCollectiveART--Qwen4-35b-a3b-Anywhere" }
$ModelLabel = if ($IsMuse) { "TheAiCollectiveART/Muse-Glimmer-1.5-30B-Anywhere · NVQ2F-68" } else { "TheAiCollectiveART/Qwen4-35b-a3b-Anywhere · NVQ2F-68 + 27L Vision" }

function Test-HasWeights([string]$Dir) {
  if ([string]::IsNullOrWhiteSpace($Dir)) { return $false }
  if ($IsMuse) {
    return (Test-Path (Join-Path $Dir "exact_norms.bin")) -or (Test-Path (Join-Path $Dir "weights\exact_norms.bin"))
  }
  return (Test-Path (Join-Path $Dir "q4_256\dense_q4_256.bin")) -or (Test-Path (Join-Path $Dir "dense_q4_256.bin")) -or (Test-Path (Join-Path $Dir "manifest.json")) -or (Test-Path (Join-Path $Dir "q4_256\manifest.json"))
}

# 3. Auto-detect local weights or download selected FEQ model
if (-not (Test-HasWeights $WeightsDir)) {
  $Candidates = @(
    (Join-Path $StudioDir "weights"),
    (Join-Path $env:USERPROFILE ".cache\feq\weights\$ModelSlug\weights"),
    (Join-Path $env:USERPROFILE ".cache\feq\weights\$ModelSlug")
  )
  foreach ($c in $Candidates) {
    if (Test-HasWeights $c) { $WeightsDir = $c; break }
  }
}

if (-not (Test-HasWeights $WeightsDir)) {
  $WeightsDir = Join-Path $env:USERPROFILE ".cache\feq\weights\$ModelSlug\weights"
  Write-Host "[Construct U] Downloading $Model ($ModelLabel)..."
  & $FeqExe @($FeqArgsPrefix + @("download", "--model", $Model, "--nvq2f68", "--weights-dir", $WeightsDir))
}

# 4. Ensure native FEQ binary is compiled (skip if server already running)
if (-not (Test-PortOpen "127.0.0.1" $Port)) {
  Write-Host "[Construct U] Verifying FEQ native engine build..."
  try { & $FeqExe @($FeqArgsPrefix + @("build")) } catch {}
}

# 5. Start only missing services (idempotent for desktop shortcut clicks)
$Procs = @()
$WinStyle = if ($Detached) { "Hidden" } else { "Normal" }
try {
  if (Test-PortOpen "127.0.0.1" $Port) {
    Write-Host "[Construct U] FEQ v3.0 server already listening on 127.0.0.1:$Port — reusing."
  } else {
    Write-Host "[Construct U] Starting FEQ v3.0 server on http://127.0.0.1:$Port (mode=$Mode)..."
    $spArgs = @{
      FilePath = $FeqExe
      ArgumentList = ($FeqArgsPrefix + @("serve", "--weights-dir", $WeightsDir, "--mode", $Mode, "--port", "$Port"))
      PassThru = $true
      WindowStyle = $WinStyle
    }
    if ($Detached) {
      $spArgs["RedirectStandardOutput"] = (Join-Path $LogDir "feq.out.log")
      $spArgs["RedirectStandardError"] = (Join-Path $LogDir "feq.err.log")
    } else {
      $spArgs.Remove("WindowStyle")
      $spArgs["NoNewWindow"] = $true
    }
    $Procs += (Start-Process @spArgs)
  }

  if (Test-PortOpen "127.0.0.1" $BridgePort) {
    Write-Host "[Construct U] Local runner bridge already listening on 127.0.0.1:$BridgePort — reusing."
  } elseif (Test-Path (Join-Path $StudioDir "server_bridge.py")) {
    Write-Host "[Construct U] Starting local runner bridge on http://127.0.0.1:$BridgePort..."
    $bArgs = @{
      FilePath = $PythonBin
      ArgumentList = @((Join-Path $StudioDir "server_bridge.py"))
      PassThru = $true
      WindowStyle = $WinStyle
    }
    if ($Detached) {
      $bArgs["RedirectStandardOutput"] = (Join-Path $LogDir "bridge.out.log")
      $bArgs["RedirectStandardError"] = (Join-Path $LogDir "bridge.err.log")
    } else {
      $bArgs.Remove("WindowStyle")
      $bArgs["NoNewWindow"] = $true
    }
    $Procs += (Start-Process @bArgs)
  }

  function Test-IsConstructU([int]$TargetPort) {
    try {
      $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$TargetPort/" -UseBasicParsing -TimeoutSec 1
      return ($resp.Content -match "Construct U")
    } catch { return $false }
  }

  if ((Test-PortOpen "127.0.0.1" $UiPort) -and (-not (Test-IsConstructU $UiPort))) {
    Write-Host "[Construct U] Port $UiPort is used by another app — selecting a free port..."
    foreach ($cand in @(8768, 8769, 8770, 8771, 8772, 8773, 8774, 8775, 8780, 8790)) {
      if ((-not (Test-PortOpen "127.0.0.1" $cand)) -or (Test-IsConstructU $cand)) {
        $UiPort = $cand
        break
      }
    }
  }

  if (Test-PortOpen "127.0.0.1" $UiPort) {
    Write-Host "[Construct U] Studio UI already listening on 127.0.0.1:$UiPort — reusing."
  } else {
    Write-Host "[Construct U] Serving Construct U Studio on http://127.0.0.1:$UiPort/..."
    $uArgs = @{
      FilePath = $PythonBin
      ArgumentList = @("-m", "http.server", "$UiPort", "--bind", "127.0.0.1", "--directory", $StudioDir)
      PassThru = $true
      WindowStyle = $WinStyle
    }
    if ($Detached) {
      $uArgs["RedirectStandardOutput"] = (Join-Path $LogDir "ui.out.log")
      $uArgs["RedirectStandardError"] = (Join-Path $LogDir "ui.err.log")
    } else {
      $uArgs.Remove("WindowStyle")
      $uArgs["NoNewWindow"] = $true
    }
    $Procs += (Start-Process @uArgs)
  }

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
  Write-Host "================================================================"
  Write-Host ""

  if (-not $NoBrowser) {
    $Edge = (Get-Command msedge -ErrorAction SilentlyContinue).Source
    $Chrome = (Get-Command chrome -ErrorAction SilentlyContinue).Source
    if ($Chrome) { Start-Process -FilePath $Chrome -ArgumentList "--app=$Url" }
    elseif ($Edge) { Start-Process -FilePath $Edge -ArgumentList "--app=$Url" }
    else { Start-Process $Url }
  }

  if (-not $Detached -and $Procs.Count -gt 0) {
    Wait-Process -Id ($Procs | ForEach-Object { $_.Id })
  }
} finally {
  if (-not $Detached) {
    Write-Host "`n[Construct U] Stopping services..."
    foreach ($p in $Procs) {
      if ($p -and -not $p.HasExited) {
        Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
      }
    }
  }
}
