# Install Construct U Desktop App Icon (Windows .lnk + Signature logo .ico)
param(
  [ValidateSet("auto", "exact", "turbo", "canp")]
  [string]$Mode = "auto",
  [string]$WeightsDir = "",
  [switch]$NoBrowser,
  [switch]$NoDesktop,
  [switch]$Uninstall
)
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonBin = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $PythonBin) { $PythonBin = (Get-Command python3 -ErrorAction SilentlyContinue).Source }
if (-not $PythonBin) { throw "Python 3.9+ is required." }

$PyArgs = @((Join-Path $ScriptDir "install_desktop_app.py"), "--mode", $Mode)
if ($WeightsDir) { $PyArgs += @("--weights-dir", $WeightsDir) }
if ($NoDesktop) { $PyArgs += "--no-desktop" }
if ($Uninstall) { $PyArgs += "--uninstall" }

& $PythonBin @PyArgs
