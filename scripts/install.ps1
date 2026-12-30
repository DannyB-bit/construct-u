# Construct U + FEQ v4.7.4 (Qwen4-35B-A3B / Muse-Glimmer-1.5-30B) One-Shot Installer (Windows PowerShell)
# Usage:
#   irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 | iex
$ErrorActionPreference = "Stop"

$RepoUrl = if ($env:CONSTRUCT_U_REPO) { $env:CONSTRUCT_U_REPO } else { "https://github.com/DannyB-bit/construct-u.git" }
$InstallDir = if ($env:CONSTRUCT_U_DIR) { $env:CONSTRUCT_U_DIR } else { Join-Path $HOME ".construct-u\studio" }
$FeqModel = if ($env:FEQ_MODEL) { $env:FEQ_MODEL } else { "qwen4-35b-a3b" }

Write-Host ""
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  Construct U (v1.35.0) + FEQ v4.7.4 (Qwen4-35B / Muse-Glimmer-30B)" -ForegroundColor White
Write-Host "  by TheAiCollective.art — One-Shot Installer" -ForegroundColor Gray
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw "git is required. Install Git for Windows (winget install Git.Git) and re-run."
}
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    throw "Python 3.9+ is required. Install Python (winget install Python.Python.3.12) and re-run."
}

$ParentDir = Split-Path -Parent $InstallDir
if (-not (Test-Path $ParentDir)) { New-Item -ItemType Directory -Path $ParentDir -Force | Out-Null }

if (Test-Path (Join-Path $InstallDir ".git")) {
    Write-Host "[1/3] Updating Construct U in $InstallDir..." -ForegroundColor Green
    git -C $InstallDir pull --ff-only origin main
} else {
    Write-Host "[1/3] Cloning Construct U into $InstallDir..." -ForegroundColor Green
    git clone --depth 1 $RepoUrl $InstallDir
}

$ExtraArgs = @("-Model", $FeqModel)
if ($env:FEQ_WEIGHTS_DIR) {
    $ExtraArgs += @("-WeightsDir", $env:FEQ_WEIGHTS_DIR)
}

Write-Host "[2/3] Installing native Windows desktop app shortcut..." -ForegroundColor Green
try {
    & (Join-Path $InstallDir "scripts\install-desktop-icon.ps1") @ExtraArgs
} catch {
    Write-Host "Note: desktop icon skipped ($($_.Exception.Message))." -ForegroundColor Yellow
}

if ($env:CONSTRUCT_U_NO_LAUNCH -eq "1") {
    Write-Host "[3/3] Install complete! Launch anytime with:" -ForegroundColor Green
    Write-Host "      $(Join-Path $InstallDir 'scripts\start-feq-studio.ps1')"
    exit 0
}

Write-Host "[3/3] Installing FEQ v4.6, downloading $FeqModel (if needed), and launching Construct U..." -ForegroundColor Green
& (Join-Path $InstallDir "scripts\start-feq-studio.ps1") @ExtraArgs
