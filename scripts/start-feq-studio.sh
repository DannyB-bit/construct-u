#!/usr/bin/env bash
# Construct U + FEQ v3.0 (Qwen4-35B-A3B + 27L Vision) — 1-Click Launcher (macOS / Linux)
set -euo pipefail

MODE="turbo"
WEIGHTS_DIR="${QWEN4_ANYWHERE_DIR:-}"
FEQ_PORT="8080"
UI_PORT="8765"
BRIDGE_PORT="8766"
OPEN_BROWSER="1"
FEQ_REPO_SPEC="feq[hub] @ git+https://github.com/DannyB-bit/Framework-Engine-Quantized.git"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode) MODE="${2:-turbo}"; shift 2 ;;
    --weights-dir) WEIGHTS_DIR="${2:-}"; shift 2 ;;
    --port) FEQ_PORT="${2:-8080}"; shift 2 ;;
    --ui-port) UI_PORT="${2:-8765}"; shift 2 ;;
    --no-browser) OPEN_BROWSER="0"; shift ;;
    -h|--help)
      echo "Usage: ./scripts/start-feq-studio.sh [--mode exact|turbo|canp] [--weights-dir DIR] [--port 8080] [--ui-port 8765] [--no-browser]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STUDIO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${STUDIO_DIR}"

# 1. Locate Python & ensure `feq` library is installed
PYTHON_BIN="$(command -v python3 || command -v python)"
if [[ -z "${PYTHON_BIN}" ]]; then
  echo "Error: python3 is required. Please install Python 3.9+." >&2
  exit 1
fi

FEQ_BIN=""
if "${PYTHON_BIN}" -c "import feq" >/dev/null 2>&1; then
  FEQ_PY="${PYTHON_BIN}"
  FEQ_BIN="$(command -v feq || true)"
else
  VENV_DIR="${HOME}/.cache/construct-u/venv"
  if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
    echo "[Construct U] Creating isolated environment at ${VENV_DIR}..."
    mkdir -p "$(dirname "${VENV_DIR}")"
    "${PYTHON_BIN}" -m venv "${VENV_DIR}"
  fi
  FEQ_PY="${VENV_DIR}/bin/python"
  if ! "${FEQ_PY}" -c "import feq" >/dev/null 2>&1; then
    echo "[Construct U] Installing FEQ v3.0 library..."
    "${FEQ_PY}" -m pip install --upgrade pip setuptools wheel
    "${FEQ_PY}" -m pip install "${FEQ_REPO_SPEC}"
  fi
  FEQ_BIN="${VENV_DIR}/bin/feq"
fi

run_feq() {
  if [[ -n "${FEQ_BIN}" && -x "${FEQ_BIN}" ]]; then
    "${FEQ_BIN}" "$@"
  else
    "${FEQ_PY}" -m feq "$@"
  fi
}

# 2. Auto-detect local Qwen4-35B-A3B weights, or auto-download FEQ-NVQ2F-68 + 27L Vision
has_weights() {
  local d="$1"
  [[ -n "${d}" && ( -f "${d}/manifest.json" || -f "${d}/q4_256/manifest.json" ) ]]
}

if ! has_weights "${WEIGHTS_DIR}"; then
  for candidate in \
    "${STUDIO_DIR}/weights" \
    "${HOME}/.cache/feq/weights/TheAiCollectiveART--Qwen4-35b-a3b-Anywhere/weights" \
    "${HOME}/.cache/feq/weights/TheAiCollectiveART--Qwen4-35b-a3b-Anywhere"; do
    if has_weights "${candidate}"; then
      WEIGHTS_DIR="${candidate}"
      break
    fi
  done
fi

if ! has_weights "${WEIGHTS_DIR}"; then
  WEIGHTS_DIR="${HOME}/.cache/feq/weights/TheAiCollectiveART--Qwen4-35b-a3b-Anywhere/weights"
  echo "[Construct U] Downloading default model (TheAiCollectiveART/Qwen4-35b-a3b-Anywhere · NVQ2F-68 + 27L Vision)..."
  run_feq download --nvq2f68 --dest "${WEIGHTS_DIR}"
fi

# 3. Ensure native C11 FEQ engine binary is built
echo "[Construct U] Verifying FEQ native engine build..."
run_feq build || true

# 4. Launch FEQ server (8080), Construct U Bridge (8766), and Static UI (8765)
PIDS=()
cleanup() {
  trap - INT TERM EXIT
  echo ""
  echo "[Construct U] Stopping services..."
  for pid in "${PIDS[@]:-}"; do
    if [[ -n "${pid}" ]] && kill -0 "${pid}" >/dev/null 2>&1; then
      kill "${pid}" >/dev/null 2>&1 || true
    fi
  done
  wait >/dev/null 2>&1 || true
}
trap cleanup INT TERM EXIT

echo "[Construct U] Starting FEQ v3.0 server on http://127.0.0.1:${FEQ_PORT} (mode=${MODE})..."
run_feq serve --weights-dir "${WEIGHTS_DIR}" --mode "${MODE}" --port "${FEQ_PORT}" &
PIDS+=($!)

if [[ -f "${STUDIO_DIR}/server_bridge.py" ]]; then
  echo "[Construct U] Starting local runner bridge on http://127.0.0.1:${BRIDGE_PORT}..."
  "${PYTHON_BIN}" "${STUDIO_DIR}/server_bridge.py" &
  PIDS+=($!)
fi

echo "[Construct U] Serving Construct U Studio on http://127.0.0.1:${UI_PORT}/..."
"${PYTHON_BIN}" -m http.server "${UI_PORT}" --bind 127.0.0.1 --directory "${STUDIO_DIR}" &
PIDS+=($!)

# Wait briefly for FEQ /v1/feq/status
for _ in $(seq 1 30); do
  if "${PYTHON_BIN}" -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${FEQ_PORT}/v1/feq/status', timeout=1)" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

URL="http://127.0.0.1:${UI_PORT}/"
echo ""
echo "================================================================"
echo "  Construct U + FEQ v3.0 Ready!"
echo "  UI:      ${URL}"
echo "  Model:   ${WEIGHTS_DIR}"
echo "  Engine:  http://127.0.0.1:${FEQ_PORT}/v1  (mode=${MODE})"
echo "  Press Ctrl+C to stop all services."
echo "================================================================"
echo ""

if [[ "${OPEN_BROWSER}" == "1" ]]; then
  if [[ "$(uname -s)" == "Darwin" ]]; then
    if [[ -d "/Applications/Google Chrome.app" ]]; then
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --app="${URL}" >/dev/null 2>&1 &
    elif [[ -d "/Applications/Microsoft Edge.app" ]]; then
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" --app="${URL}" >/dev/null 2>&1 &
    else
      open "${URL}" >/dev/null 2>&1 || true
    fi
  else
    if command -v google-chrome >/dev/null 2>&1; then
      google-chrome --app="${URL}" >/dev/null 2>&1 &
    elif command -v chromium >/dev/null 2>&1; then
      chromium --app="${URL}" >/dev/null 2>&1 &
    elif command -v microsoft-edge >/dev/null 2>&1; then
      microsoft-edge --app="${URL}" >/dev/null 2>&1 &
    elif command -v xdg-open >/dev/null 2>&1; then
      xdg-open "${URL}" >/dev/null 2>&1 || true
    fi
  fi
fi

wait
