#!/usr/bin/env bash
# Construct U + FEQ v4.7.5 (Qwen4-35B-A3B / Muse-Glimmer-1.5-30B) — 1-Click Launcher (macOS / Linux)
set -euo pipefail

FEQ_MODEL="${FEQ_MODEL:-qwen4-35b-a3b}"
MODE="auto"
WEIGHTS_DIR="${QWEN4_ANYWHERE_DIR:-}"
FEQ_PORT="8080"
UI_PORT="8765"
BRIDGE_PORT="8766"
OPEN_BROWSER="1"
DAEMON_MODE="0"
STOP_MODE="0"
FEQ_REPO_SPEC="feq[hub] @ git+https://github.com/DannyB-bit/Framework-Engine-Quantized.git"

STATE_DIR="${HOME}/.cache/construct-u"
LOG_DIR="${STATE_DIR}/logs"
PID_FILE="${STATE_DIR}/pids"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --model) FEQ_MODEL="${2:-qwen4-35b-a3b}"; shift 2 ;;
    --mode) MODE="${2:-auto}"; shift 2 ;;
    --weights-dir) WEIGHTS_DIR="${2:-}"; shift 2 ;;
    --port) FEQ_PORT="${2:-8080}"; shift 2 ;;
    --ui-port) UI_PORT="${2:-8765}"; shift 2 ;;
    --no-browser) OPEN_BROWSER="0"; shift ;;
    --daemon) DAEMON_MODE="1"; shift ;;
    --stop) STOP_MODE="1"; shift ;;
    -h|--help)
      echo "Usage: ./scripts/start-feq-studio.sh [--model qwen4-35b-a3b|muse-glimmer-1.5-30b] [--mode auto|exact|turbo|canp] [--weights-dir DIR] [--port 8080] [--ui-port 8765] [--daemon] [--stop] [--no-browser]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STUDIO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${STUDIO_DIR}"

if [[ "${STOP_MODE}" == "1" ]]; then
  if [[ -f "${PID_FILE}" ]]; then
    while IFS= read -r pid; do
      if [[ -n "${pid}" ]] && kill -0 "${pid}" >/dev/null 2>&1; then
        kill "${pid}" >/dev/null 2>&1 || true
      fi
    done < "${PID_FILE}"
    rm -f "${PID_FILE}"
  fi
  echo "[Construct U] Stopped background services."
  exit 0
fi

# 1. Locate Python & ensure `feq` library is installed
PYTHON_BIN="$(command -v python3 || command -v python)"
if [[ -z "${PYTHON_BIN}" ]]; then
  echo "Error: python3 is required. Please install Python 3.9+." >&2
  exit 1
fi

port_listening() {
  local p="$1"
  "${PYTHON_BIN}" -c "import socket, sys; s = socket.socket(); s.settimeout(0.35); ok = s.connect_ex(('127.0.0.1', int(sys.argv[1]))) == 0; s.close(); sys.exit(0 if ok else 1)" "${p}" >/dev/null 2>&1
}

FEQ_BIN=""
VENV_DIR="${STATE_DIR}/venv"
if [[ -x "${VENV_DIR}/bin/python" ]] && "${VENV_DIR}/bin/python" -c "import feq" >/dev/null 2>&1; then
  FEQ_PY="${VENV_DIR}/bin/python"
  FEQ_BIN="${VENV_DIR}/bin/feq"
elif "${PYTHON_BIN}" -c "import feq" >/dev/null 2>&1; then
  FEQ_PY="${PYTHON_BIN}"
  FEQ_BIN="$(command -v feq || true)"
else
  if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
    echo "[Construct U] Creating isolated environment at ${VENV_DIR}..."
    mkdir -p "${STATE_DIR}"
    "${PYTHON_BIN}" -m venv "${VENV_DIR}"
  fi
  FEQ_PY="${VENV_DIR}/bin/python"
  if ! "${FEQ_PY}" -c "import feq" >/dev/null 2>&1; then
    echo "[Construct U] Installing FEQ v4.7.5 library..."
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

# 2. Auto-detect local FEQ weights, or auto-download the selected model
MODEL_SLUG="TheAiCollectiveART--Qwen4-35b-a3b-Anywhere"
MODEL_LABEL="TheAiCollectiveART/Qwen4-35b-a3b-Anywhere · NVQ2F-68 + 27L Vision"
if [[ "${FEQ_MODEL}" == muse* ]]; then
  MODEL_SLUG="TheAiCollectiveART--Muse-Glimmer-1.5-30B-Anywhere"
  MODEL_LABEL="TheAiCollectiveART/Muse-Glimmer-1.5-30B-Anywhere · NVQ2F-68"
fi

has_weights() {
  local d="$1"
  if [[ "${FEQ_MODEL}" == muse* ]]; then
    [[ -n "${d}" && ( -f "${d}/exact_norms.bin" || -f "${d}/weights/exact_norms.bin" ) ]]
  else
    [[ -n "${d}" && ( -f "${d}/q4_256/dense_q4_256.bin" || -f "${d}/dense_q4_256.bin" || -f "${d}/manifest.json" || -f "${d}/q4_256/manifest.json" ) ]]
  fi
}

if ! has_weights "${WEIGHTS_DIR}"; then
  for candidate in \
    "${STUDIO_DIR}/weights" \
    "${HOME}/.cache/feq/weights/${MODEL_SLUG}/weights" \
    "${HOME}/.cache/feq/weights/${MODEL_SLUG}"; do
    if has_weights "${candidate}"; then
      WEIGHTS_DIR="${candidate}"
      break
    fi
  done
fi

if ! has_weights "${WEIGHTS_DIR}"; then
  WEIGHTS_DIR="${HOME}/.cache/feq/weights/${MODEL_SLUG}/weights"
  echo "[Construct U] Downloading ${FEQ_MODEL} (${MODEL_LABEL})..."
  run_feq download --model "${FEQ_MODEL}" --nvq2f68 --weights-dir "${WEIGHTS_DIR}"
fi

# 3. Ensure native C11 FEQ engine binary is built (skip if FEQ server is already running)
if ! port_listening "${FEQ_PORT}"; then
  echo "[Construct U] Verifying FEQ native engine build..."
  run_feq build || true
fi

mkdir -p "${LOG_DIR}"
PIDS=()
if [[ "${DAEMON_MODE}" == "0" ]]; then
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
fi

start_service() {
  local name="$1"
  shift
  if [[ "${DAEMON_MODE}" == "1" ]]; then
    nohup "$@" >>"${LOG_DIR}/${name}.log" 2>&1 </dev/null &
    local spid=$!
    PIDS+=("${spid}")
    echo "${spid}" >>"${PID_FILE}"
  else
    "$@" &
    PIDS+=($!)
  fi
}

# 4. Launch only missing services (idempotent for desktop app icon double-clicks)
if port_listening "${FEQ_PORT}"; then
  echo "[Construct U] FEQ v3.0 server already listening on 127.0.0.1:${FEQ_PORT} — reusing."
else
  echo "[Construct U] Starting FEQ v3.0 server on http://127.0.0.1:${FEQ_PORT} (mode=${MODE})..."
  if [[ -n "${FEQ_BIN}" && -x "${FEQ_BIN}" ]]; then
    start_service "feq" "${FEQ_BIN}" serve --weights-dir "${WEIGHTS_DIR}" --mode "${MODE}" --port "${FEQ_PORT}"
  else
    start_service "feq" "${FEQ_PY}" -m feq serve --weights-dir "${WEIGHTS_DIR}" --mode "${MODE}" --port "${FEQ_PORT}"
  fi
fi

if port_listening "${BRIDGE_PORT}"; then
  echo "[Construct U] Local runner bridge already listening on 127.0.0.1:${BRIDGE_PORT} — reusing."
elif [[ -f "${STUDIO_DIR}/server_bridge.py" ]]; then
  echo "[Construct U] Starting local runner bridge on http://127.0.0.1:${BRIDGE_PORT}..."
  start_service "bridge" "${PYTHON_BIN}" "${STUDIO_DIR}/server_bridge.py"
fi

is_construct_u_ui() {
  local p="$1"
  "${PYTHON_BIN}" -c "import sys, urllib.request; b = urllib.request.urlopen(f'http://127.0.0.1:{sys.argv[1]}/', timeout=1).read(4096).decode('utf-8', 'ignore'); sys.exit(0 if 'Construct U' in b else 1)" "${p}" >/dev/null 2>&1
}

if port_listening "${UI_PORT}" && ! is_construct_u_ui "${UI_PORT}"; then
  echo "[Construct U] Port ${UI_PORT} is used by another app — selecting a free port..."
  for cand in 8768 8769 8770 8771 8772 8773 8774 8775 8780 8790; do
    if ! port_listening "${cand}" || is_construct_u_ui "${cand}"; then
      UI_PORT="${cand}"
      break
    fi
  done
fi

if port_listening "${UI_PORT}"; then
  echo "[Construct U] Studio UI already listening on 127.0.0.1:${UI_PORT} — reusing."
else
  echo "[Construct U] Serving Construct U Studio on http://127.0.0.1:${UI_PORT}/..."
  start_service "ui" "${PYTHON_BIN}" -m http.server "${UI_PORT}" --bind 127.0.0.1 --directory "${STUDIO_DIR}"
fi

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
if [[ "${DAEMON_MODE}" == "1" ]]; then
  echo "  Mode:    background (--stop to shut down)"
else
  echo "  Press Ctrl+C to stop all services."
fi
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

if [[ "${DAEMON_MODE}" == "1" ]]; then
  exit 0
fi

if [[ ${#PIDS[@]} -gt 0 ]]; then
  wait
fi
