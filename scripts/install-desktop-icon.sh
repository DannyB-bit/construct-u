#!/usr/bin/env bash
# Install Construct U Desktop App Icon (macOS .app / Linux .desktop) using the official logo
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PYTHON_BIN="$(command -v python3 || command -v python)"
exec "${PYTHON_BIN}" "${SCRIPT_DIR}/install_desktop_app.py" "$@"
