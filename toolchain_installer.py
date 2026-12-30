#!/usr/bin/env python3
"""Construct U — Permission-Gated Top-5 & On-Demand Toolchain Installer (v1.20.0)."""
from __future__ import annotations

import os
import platform
import shutil
import subprocess
import time

# Fixed official allowlist — NO arbitrary commands accepted from clients.
CATALOG: list[dict] = [
    {
        "id": "rs", "rank": 1, "tier": "top5", "name": "Rust (rustc + cargo)", "bins": ["rustc", "cargo"],
        "sizeHint": "~1.2 GB", "source": "https://rustup.rs / Winget Rustlang.Rustup",
        "win": ["winget", "install", "--id", "Rustlang.Rustup", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "rustup-init"],
        "linux": ["apt-get", "install", "-y", "rustc", "cargo"],
    },
    {
        "id": "cpp", "rank": 2, "tier": "top5", "name": "C++ (g++ / MinGW-w64)", "bins": ["g++", "clang++"],
        "sizeHint": "~850 MB", "source": "WinLibs POSIX UCRT / build-essential",
        "win": ["winget", "install", "--id", "BrechtSanders.WinLibs.POSIX.UCRT", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["xcode-select", "--install"],
        "linux": ["apt-get", "install", "-y", "g++", "build-essential"],
    },
    {
        "id": "react", "rank": 3, "tier": "top5", "name": "React (Node.js + npm)", "bins": ["node", "npm"],
        "sizeHint": "~90 MB", "source": "https://nodejs.org / OpenJS.NodeJS.LTS",
        "win": ["winget", "install", "--id", "OpenJS.NodeJS.LTS", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "node"],
        "linux": ["apt-get", "install", "-y", "nodejs", "npm"],
    },
    {
        "id": "js", "rank": 4, "tier": "top5", "name": "Node.js / JS / TS", "bins": ["node", "npx"],
        "sizeHint": "~90 MB", "source": "https://nodejs.org / OpenJS.NodeJS.LTS",
        "win": ["winget", "install", "--id", "OpenJS.NodeJS.LTS", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "node"],
        "linux": ["apt-get", "install", "-y", "nodejs", "npm"],
    },
    {
        "id": "c", "rank": 5, "tier": "top5", "name": "C (gcc / clang)", "bins": ["gcc", "clang"],
        "sizeHint": "~850 MB (shared with C++)", "source": "WinLibs POSIX UCRT / build-essential",
        "win": ["winget", "install", "--id", "BrechtSanders.WinLibs.POSIX.UCRT", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["xcode-select", "--install"],
        "linux": ["apt-get", "install", "-y", "gcc", "build-essential"],
    },
    {
        "id": "go", "rank": 6, "tier": "on-demand", "name": "Go (go)", "bins": ["go"],
        "sizeHint": "~180 MB", "source": "https://go.dev / GoLang.Go",
        "win": ["winget", "install", "--id", "GoLang.Go", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "go"],
        "linux": ["apt-get", "install", "-y", "golang-go"],
    },
    {
        "id": "zig", "rank": 8, "tier": "on-demand", "name": "Zig (zig)", "bins": ["zig"],
        "sizeHint": "~140 MB", "source": "https://ziglang.org / zig.zig",
        "win": ["winget", "install", "--id", "zig.zig", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "zig"],
        "linux": ["snap", "install", "zig", "--classic"],
    },
    {
        "id": "blood", "rank": 9, "tier": "on-demand", "name": "Blood (blood pre-alpha)", "bins": ["blood"],
        "sizeHint": "~90 MB", "source": "https://blood-lang.org (anomalyco/blood, Windows experimental)",
        "win": None,
        "mac": ["sh", "-c", "curl -fsSL https://blood-lang.org/install.sh | sh"],
        "linux": ["sh", "-c", "curl -fsSL https://blood-lang.org/install.sh | sh"],
    },
    {
        "id": "java", "rank": 10, "tier": "on-demand", "name": "Java JDK 21", "bins": ["javac", "java"],
        "sizeHint": "~320 MB", "source": "EclipseAdoptium.Temurin.21.JDK",
        "win": ["winget", "install", "--id", "EclipseAdoptium.Temurin.21.JDK", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "--cask", "temurin"],
        "linux": ["apt-get", "install", "-y", "default-jdk"],
    },
    {
        "id": "py", "rank": 99, "tier": "on-demand", "name": "Python 3.12", "bins": ["python", "python3"],
        "sizeHint": "~110 MB", "source": "Python.Python.3.12",
        "win": ["winget", "install", "--id", "Python.Python.3.12", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "python"],
        "linux": ["apt-get", "install", "-y", "python3", "python3-pip"],
    },
    {
        "id": "monty", "rank": 101, "tier": "on-demand", "name": "Monty Rust Python VM", "bins": ["monty"],
        "sizeHint": "~15 MB", "source": "PyPI pydantic-monty",
        "win": ["python", "-m", "pip", "install", "pydantic-monty"],
        "mac": ["python3", "-m", "pip", "install", "pydantic-monty"],
        "linux": ["python3", "-m", "pip", "install", "pydantic-monty"],
    },
    {
        "id": "osv", "rank": 102, "tier": "on-demand", "name": "OSV-Scanner (CVE Audit)", "bins": ["osv-scanner"],
        "sizeHint": "~40 MB", "source": "Google.OSVScanner",
        "win": ["winget", "install", "--id", "Google.OSVScanner", "-e", "--accept-source-agreements", "--accept-package-agreements"],
        "mac": ["brew", "install", "osv-scanner"],
        "linux": ["go", "install", "github.com/google/osv-scanner/cmd/osv-scanner@latest"],
    },
    {
        "id": "ts_lsp", "rank": 103, "tier": "on-demand", "name": "TypeScript / React LSP", "bins": ["typescript-language-server"],
        "sizeHint": "~35 MB", "source": "npm typescript-language-server",
        "win": ["npm", "install", "-g", "typescript", "typescript-language-server"],
        "mac": ["npm", "install", "-g", "typescript", "typescript-language-server"],
        "linux": ["npm", "install", "-g", "typescript", "typescript-language-server"],
    },
]


def _os_key() -> str:
    sys_name = platform.system().lower()
    if sys_name.startswith("win") or os.name == "nt":
        return "win"
    if sys_name == "darwin":
        return "mac"
    return "linux"


def _is_installed(entry: dict) -> tuple[bool, str | None]:
    if entry["id"] == "monty":
        import importlib.util
        if importlib.util.find_spec("pydantic_monty") is not None:
            return True, "python:pydantic_monty"
    for b in entry.get("bins", []):
        p = shutil.which(b)
        if p:
            return True, p
    return False, None


def get_catalog() -> dict:
    ok_key = _os_key()
    items = []
    for e in CATALOG:
        installed, found_path = _is_installed(e)
        argv = e.get(ok_key) or []
        items.append({
            "id": e["id"],
            "rank": e["rank"],
            "tier": e["tier"],
            "name": e["name"],
            "installed": installed,
            "path": found_path,
            "sizeHint": e["sizeHint"],
            "source": e["source"],
            "command": " ".join(argv),
            "managerInstalled": bool(argv and shutil.which(argv[0])),
        })
    return {"ok": True, "os": ok_key, "top5": [i for i in items if i["tier"] == "top5"], "items": items}


def install_toolchain(item_id: str, approved: bool = False) -> dict:
    """Strictly requires approved=True and item_id in CATALOG. Never uses shell=True."""
    tid = str(item_id or "").strip().lower()
    entry = next((e for e in CATALOG if e["id"] == tid), None)
    if not entry:
        return {"ok": False, "exitCode": 404, "error": f"Unknown toolchain id '{tid}' (not in official allowlist)."}
    if approved is not True:
        argv = entry.get(_os_key()) or []
        return {
            "ok": False, "exitCode": 403, "needsApproval": True, "id": tid, "name": entry["name"],
            "command": " ".join(argv), "sizeHint": entry["sizeHint"], "source": entry["source"],
            "error": "Explicit user approval (approved=true) is required before downloading or installing.",
        }
    already, path = _is_installed(entry)
    if already:
        return {"ok": True, "id": tid, "alreadyInstalled": True, "path": path, "exitCode": 0, "stdout": f"{entry['name']} is already installed at {path}.", "stderr": ""}
    argv = entry.get(_os_key()) or []
    if not argv or not shutil.which(argv[0]):
        return {"ok": False, "id": tid, "exitCode": 127, "error": f"Package manager '{argv[0] if argv else 'none'}' not found on this host.", "command": " ".join(argv)}
    t0 = time.perf_counter()
    try:
        proc = subprocess.run(argv, shell=False, capture_output=True, text=True, timeout=180, encoding="utf-8", errors="replace")
        now_inst, now_path = _is_installed(entry)
        return {
            "ok": proc.returncode == 0, "id": tid, "name": entry["name"], "command": " ".join(argv),
            "exitCode": proc.returncode, "installed": now_inst, "path": now_path,
            "stdout": proc.stdout[:8000], "stderr": proc.stderr[:8000],
            "durationMs": round((time.perf_counter() - t0) * 1000),
            "note": "Restart terminal/bridge after PATH updates if newly installed binary isn't visible yet.",
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "id": tid, "exitCode": 124, "error": "Install timed out after 180s."}


def _self_test() -> int:
    cat = get_catalog()
    assert cat["ok"] and len(cat["top5"]) == 5 and len(cat["items"]) >= 10, cat
    refused = install_toolchain("rs", approved=False)
    assert not refused["ok"] and refused["exitCode"] == 403 and refused["needsApproval"] is True, refused
    bad = install_toolchain("rm -rf /", approved=True)
    assert not bad["ok"] and bad["exitCode"] == 404, bad
    print(f"TOOLCHAIN_INSTALLER_SELF_TEST: PASS (os={cat['os']}, top5={[x['id'] + ':' + str(x['installed']) for x in cat['top5']]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(_self_test())
