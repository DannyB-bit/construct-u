# Construct U — Interactive Top-5 Priority Languages Setup (Windows)
# Order: #1 Rust -> #2 C++ -> #3 React -> #4 Node.js -> #5 C
# Always asks explicit confirmation before downloading any toolchain.

$ErrorActionPreference = "Stop"
Write-Host "=== Construct U Top-5 Priority Languages Setup ===" -ForegroundColor Cyan

$items = @(
  @{ Name = "#1 Rust (rustc + cargo)"; Bin = "rustc"; Id = "Rustlang.Rustup"; Size = "~1.2 GB" },
  @{ Name = "#2/#5 C & C++ (MinGW-w64 WinLibs)"; Bin = "g++"; Id = "BrechtSanders.WinLibs.POSIX.UCRT"; Size = "~850 MB" },
  @{ Name = "#3/#4 React & Node.js (LTS)"; Bin = "node"; Id = "OpenJS.NodeJS.LTS"; Size = "~90 MB" },
  @{ Name = "Python 3.12 (Optional / Bridge)"; Bin = "python"; Id = "Python.Python.3.12"; Size = "~110 MB" }
)

foreach ($it in $items) {
  if (Get-Command $it.Bin -ErrorAction SilentlyContinue) {
    Write-Host "[OK] $($it.Name) already installed." -ForegroundColor Green
    continue
  }
  $ans = Read-Host "Missing $($it.Name) ($($it.Size)). Download & install via winget ($($it.Id))? [y/N]"
  if ($ans -match '^(y|yes)$') {
    winget install --id $it.Id -e --accept-source-agreements --accept-package-agreements
  } else {
    Write-Host "[SKIP] $($it.Name)" -ForegroundColor Yellow
  }
}

Write-Host "Done! Restart Construct U / server_bridge.py to pick up any updated PATH." -ForegroundColor Cyan
