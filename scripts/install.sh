#!/usr/bin/env bash
# Construct U + FEQ v4.7.4 (Qwen4-35B-A3B / Muse-Glimmer-1.5-30B) One-Shot Installer (macOS / Linux / Pi / SteamOS)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash
# Optional env vars:
#   FEQ_MODEL="qwen4-35b-a3b"  (or "muse-glimmer-1.5-30b" / "muse-glimmer")
#   CONSTRUCT_U_DIR="$HOME/.construct-u/studio"
#   FEQ_WEIGHTS_DIR="/path/to/existing/weights"
#   CONSTRUCT_U_NO_LAUNCH=1   (install only, don't auto-launch)
set -euo pipefail

REPO_URL="${CONSTRUCT_U_REPO:-https://github.com/DannyB-bit/construct-u.git}"
INSTALL_DIR="${CONSTRUCT_U_DIR:-$HOME/.construct-u/studio}"
FEQ_MODEL="${FEQ_MODEL:-qwen4-35b-a3b}"

echo ""
echo "================================================================"
echo "  Construct U (v1.35.0) + FEQ v4.7.4 (Qwen4-35B / Muse-Glimmer-30B)"
echo "  by TheAiCollective.art — One-Shot Installer"
echo "================================================================"
echo ""

if ! command -v git >/dev/null 2>&1; then
  echo "ERROR: git is required. Install git and re-run." >&2
  exit 1
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: python3 (3.9+) is required. Install Python 3 and re-run." >&2
  exit 1
fi

mkdir -p "$(dirname "$INSTALL_DIR")"
if [ -d "$INSTALL_DIR/.git" ]; then
  echo "[1/3] Updating Construct U in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" pull --ff-only origin main || true
else
  echo "[1/3] Cloning Construct U into $INSTALL_DIR..."
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

chmod +x "$INSTALL_DIR/scripts/"*.sh 2>/dev/null || true

EXTRA_ARGS=(--model "$FEQ_MODEL")
if [ -n "${FEQ_WEIGHTS_DIR:-}" ]; then
  EXTRA_ARGS+=(--weights-dir "$FEQ_WEIGHTS_DIR")
fi

echo "[2/3] Installing native desktop app icon..."
"$INSTALL_DIR/scripts/install-desktop-icon.sh" "${EXTRA_ARGS[@]}" || echo "Note: desktop icon skipped (headless/unsupported desktop)."

if [ "${CONSTRUCT_U_NO_LAUNCH:-0}" = "1" ]; then
  echo "[3/3] Install complete! Launch anytime with:"
  echo "      $INSTALL_DIR/scripts/start-feq-studio.sh"
  exit 0
fi

echo "[3/3] Installing FEQ v4.6, downloading ${FEQ_MODEL} (if needed), and launching Construct U..."
exec "$INSTALL_DIR/scripts/start-feq-studio.sh" "${EXTRA_ARGS[@]}"
