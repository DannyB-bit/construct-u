#!/usr/bin/env bash
# Construct U — Interactive Top-5 Priority Languages Setup (macOS / Linux / Raspberry Pi 4)
# Order: #1 Rust -> #2 C++ -> #3 React -> #4 Node.js -> #5 C
# Always asks explicit confirmation before downloading any toolchain.
set -euo pipefail

echo "=== Construct U Top-5 Priority Languages Setup ==="
OS="$(uname -s)"

ask_install() {
  local label="$1" bin="$2" size="$3" cmd="$4"
  if command -v "$bin" >/dev/null 2>&1; then
    echo "[OK] $label already installed."
    return 0
  fi
  read -r -p "Missing $label ($size). Run: $cmd ? [y/N] " ans
  case "$ans" in
    y|Y|yes|YES) eval "$cmd" ;;
    *) echo "[SKIP] $label" ;;
  esac
}

if [[ "$OS" == "Darwin" ]]; then
  ask_install "#1 Rust (rustup)" "rustc" "~1.2 GB" "brew install rustup-init && rustup-init -y"
  ask_install "#2/#5 C & C++ (Xcode CLI)" "g++" "~1 GB" "xcode-select --install"
  ask_install "#3/#4 React & Node.js" "node" "~90 MB" "brew install node"
else
  ask_install "#1 Rust (rustc + cargo)" "rustc" "~1.2 GB" "sudo apt-get update && sudo apt-get install -y rustc cargo"
  ask_install "#2/#5 C & C++ (build-essential)" "g++" "~350 MB" "sudo apt-get install -y build-essential g++ gcc"
  ask_install "#3/#4 React & Node.js" "node" "~90 MB" "sudo apt-get install -y nodejs npm"
fi

echo "Done! Restart server_bridge.py to pick up newly installed toolchains."
