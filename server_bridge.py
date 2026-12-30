#!/usr/bin/env python3
"""Optional lightweight local compiler/runner bridge for Construct U Studio.
Binds strictly to 127.0.0.1:8766 with a 10s execution timeout and temp cleanup.
"""
from __future__ import annotations

import ast
import base64
import concurrent.futures
import hashlib
import html
import ipaddress
import json
import math
import operator
import os
import re
import shutil
import socket
import statistics
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urljoin, urlparse
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

from security_sandbox import detect_monty, detect_osv_scanner, run_monty_sandbox, run_osv_scan
from iiab_offline import detect_iiab, search_kiwix
from toolchain_installer import get_catalog as get_toolchain_catalog, install_toolchain
from updater import check_all as check_updates, apply_update
from body_engine import BodyStore, ImmuneSystemBackend, detect_repetition_loop
from brain_runtime import BrainDatabase, HeartbeatDaemon, WorkspaceSandbox, resurrect_feq_daemon
from option_rag import FastOptionRAG
from knowledge_merkle import (
    BLUEPRINT_JSON as KNOWLEDGE_BP_JSON,
    BLUEPRINT_MD as KNOWLEDGE_BP_MD,
    allowlisted_fetch as knowledge_allowlisted_fetch,
    get_inclusion_proof as knowledge_inclusion_proof,
    load_blueprint as load_knowledge_blueprint,
    route_query as knowledge_route_query,
    verify_blueprint as verify_knowledge_blueprint,
)

HOST = "127.0.0.1"
PORT = 8766
VERSION = "1.36.0"

BODY_STORE = BodyStore()
IMMUNE = ImmuneSystemBackend(BODY_STORE)
BRAIN_DB = BrainDatabase(BODY_STORE.root / "brain.sqlite")
OPTION_RAG = FastOptionRAG(brain_db=BRAIN_DB)
WORKSPACE = WorkspaceSandbox(BODY_STORE, Path(__file__).resolve().parent)
HEARTBEAT_DAEMON = HeartbeatDaemon(BODY_STORE, IMMUNE, WORKSPACE)


def _load_verified_blueprint() -> tuple[dict | None, dict]:
    try:
        if not KNOWLEDGE_BP_JSON.is_file():
            return None, {"valid": False, "error": f"Missing {KNOWLEDGE_BP_JSON.name}"}
        bp = load_knowledge_blueprint(KNOWLEDGE_BP_JSON)
        ver = verify_knowledge_blueprint(bp)
        return bp, ver
    except Exception as exc:
        return None, {"valid": False, "error": str(exc)}


def _anchor_knowledge_blueprint() -> dict:
    bp, ver = _load_verified_blueprint()
    if not bp or not ver.get("valid"):
        return {"anchored": False, "error": ver.get("error")}
    root_hash = ver["globalMerkleRoot"]
    try:
        nodes = BODY_STORE.zchain.load_nodes()
        def _payload_root(node: dict) -> str:
            p = node.get("payload")
            if isinstance(p, str):
                try:
                    p = json.loads(p)
                except ValueError:
                    return ""
            return p.get("globalMerkleRoot", "") if isinstance(p, dict) else ""

        already = any(
            n.get("kind") == "knowledge_anchor" and _payload_root(n) == root_hash
            for n in nodes
        )
        if not already:
            BODY_STORE.zchain.append(
                "knowledge_anchor",
                {
                    "globalMerkleRoot": root_hash,
                    "leafCount": bp.get("leafCount"),
                    "domainCount": bp.get("domainCount"),
                    "file": KNOWLEDGE_BP_JSON.name,
                },
                [12, 1, 2, 1, 5, 1],
            )
            return {"anchored": True, "newlyAdded": True, "globalMerkleRoot": root_hash}
        return {"anchored": True, "newlyAdded": False, "globalMerkleRoot": root_hash}
    except Exception as exc:
        return {"anchored": False, "error": str(exc)}


def _augment_path() -> None:
    """Ensure user-local Rust (.cargo/bin) and WinLibs MinGW bins are discoverable without shell restart."""
    extra = [Path.home() / ".cargo" / "bin", Path(r"C:\mingw64\bin"), Path(r"C:\msys64\ucrt64\bin"), Path(r"C:\msys64\mingw64\bin")]
    winget_root = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
    if winget_root.is_dir():
        for pkg in winget_root.glob("BrechtSanders.WinLibs*"):
            for bdir in pkg.glob("**/mingw64/bin"):
                extra.append(bdir)
    cur = os.environ.get("PATH", "")
    parts = cur.split(os.pathsep) if cur else []
    add = [str(p) for p in extra if p.is_dir() and str(p) not in parts]
    if add:
        os.environ["PATH"] = os.pathsep.join(add + parts)


_augment_path()
TIMEOUT_SEC = 10
COMPILE_TIMEOUT_SEC = 30
MAX_BODY = 8 * 1024 * 1024
MAX_STATE_FILE = 256 * 1024
MAX_REA_BYTES = 2 * 1024 * 1024
ALLOWED_ORIGINS = {
    "http://127.0.0.1:8765",
    "http://localhost:8765",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
    "null",
}
LOCAL_ORIGIN_RE = re.compile(r"^(?:https?://(?:127\.0\.0\.1|localhost|tauri\.localhost)|tauri://localhost)(?::\d+)?$")


def _is_allowed_origin(origin: str) -> bool:
    return origin in ALLOWED_ORIGINS or bool(LOCAL_ORIGIN_RE.match(origin))
CRATES_UA = "ConstructU-Studio/1.5.0 (https://github.com/DannyB-bit/construct-u)"

REA_VERSION = "7.1.0"
REA_TOOLS = {
    "npx": "winget install OpenJS.NodeJS.LTS",
    "rea": "npx -y rea-agents@7.1.0 setup",
    "ghidra": "https://ghidra-sre.org/ (or winget install NationalSecurityAgency.Ghidra)",
    "analyzeHeadless": "Included with Ghidra support/",
    "frida": "pip install frida-tools",
    "jadx": "winget install skylot.jadx",
    "r2": "https://github.com/radareorg/radare2/releases",
    "objdump": "winget install BrechtSanders.WinLibs.POSIX.UCRT",
    "nm": "winget install BrechtSanders.WinLibs.POSIX.UCRT",
    "strings": "winget install Microsoft.Sysinternals.Strings",
    "readelf": "winget install BrechtSanders.WinLibs.POSIX.UCRT",
    "dumpbin": "Included with Visual Studio C++ Build Tools",
    "ilspycmd": "dotnet tool install -g ilspycmd",
    "tshark": "winget install WiresharkFoundation.Wireshark",
    "mitmdump": "pip install mitmproxy",
    "gdb": "winget install BrechtSanders.WinLibs.POSIX.UCRT",
    "lldb": "winget install LLVM.LLVM",
    "asar": "npm i -g @electron/asar",
    "7z": "winget install 7zip.7zip",
}

LSP_SPECS = {
    "rs": {"cmd": ["rust-analyzer"], "install": "rustup component add rust-analyzer"},
    "cpp": {"cmd": ["clangd"], "install": "winget install LLVM.LLVM"},
    "c": {"cmd": ["clangd"], "install": "winget install LLVM.LLVM"},
    "ts": {"cmd": ["typescript-language-server", "--stdio"], "install": "npm i -g typescript-language-server typescript"},
    "js": {"cmd": ["typescript-language-server", "--stdio"], "install": "npm i -g typescript-language-server typescript"},
    "react": {"cmd": ["typescript-language-server", "--stdio"], "install": "npm i -g typescript-language-server typescript"},
    "go": {"cmd": ["gopls"], "install": "go install golang.org/x/tools/gopls@latest"},
    "blood": {"cmd": ["blood", "lsp"], "install": "curl -fsSL https://blood-lang.org/install.sh | sh"},
    "py": {"cmd": ["pyright-langserver", "--stdio"], "install": "npm i -g pyright"},
    "java": {"cmd": ["jdtls"], "install": "winget install EclipseAdoptium.Temurin.21.JDK"},
}

TOOLCHAIN_INSTALL = {
    "rs": "winget install Rustlang.Rustup",
    "cpp": "winget install LLVM.LLVM",
    "c": "winget install LLVM.LLVM",
    "go": "winget install GoLang.Go",
    "js": "winget install OpenJS.NodeJS.LTS",
    "ts": "npm i -g typescript",
    "py": "winget install Python.Python.3.12",
    "java": "winget install EclipseAdoptium.Temurin.21.JDK",
    "swift": "winget install Swift.Toolchain",
    "kt": "sdk install kotlin  # or IntelliJ/Gradle",
    "blood": "curl -fsSL https://blood-lang.org/install.sh | sh  # Windows experimental",
}

TOOLCHAINS = {
    "rs": "rustc",
    "cpp": "g++",
    "c": "gcc",
    "go": "go",
    "js": "node",
    "ts": "npx",
    "py": "python",
    "java": "javac",
    "swift": "swiftc",
    "kt": "kotlinc",
    "blood": "blood",
}


def detect_toolchains() -> dict[str, bool]:
    out: dict[str, bool] = {}
    for lang, cmd in TOOLCHAINS.items():
        if lang == "cpp" and not shutil.which(cmd) and shutil.which("clang++"):
            out[lang] = True
        elif lang == "c" and not shutil.which(cmd) and shutil.which("clang"):
            out[lang] = True
        else:
            out[lang] = shutil.which(cmd) is not None
    return out


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="replace")).hexdigest()


def parse_diagnostics(lang: str, stderr: str) -> list[dict]:
    """Extract structured {file, line, col, severity, message} diagnostics."""
    text = stderr or ""
    if not text.strip():
        return []
    out: list[dict] = []
    # Rust: error[E0308]: mismatched types\n --> main.rs:4:12
    rs_err = None
    for raw in text.splitlines():
        line = raw.strip()
        m_rs_head = re.match(r"^(error|warning)(?:\[[^\]]+\])?:\s*(.+)$", line)
        if m_rs_head and lang == "rs":
            rs_err = (m_rs_head.group(1), m_rs_head.group(2))
            continue
        m_rs_loc = re.match(r"^-->\s*([^:]+):(\d+):(\d+)$", line)
        if m_rs_loc and rs_err:
            out.append({
                "file": Path(m_rs_loc.group(1)).name,
                "line": int(m_rs_loc.group(2)),
                "col": int(m_rs_loc.group(3)),
                "severity": rs_err[0],
                "message": rs_err[1],
            })
            rs_err = None
            continue
        # C/C++/Go/JS/TS/Java: file:line:col: error: msg
        m_gen = re.match(r"^([^:\n]+?):(\d+)(?::(\d+))?:\s*(error|warning|note|fatal error)?\s*:?\s*(.+)$", line, re.I)
        if m_gen and lang != "py" and not line.startswith("at ") and ("error" in line.lower() or "warning" in line.lower() or "syntaxerror" in line.lower()):
            sev = (m_gen.group(4) or "error").lower()
            if "warn" in sev:
                sev = "warning"
            elif "note" in sev:
                sev = "info"
            else:
                sev = "error"
            out.append({
                "file": Path(m_gen.group(1)).name,
                "line": int(m_gen.group(2)),
                "col": int(m_gen.group(3) or 1),
                "severity": sev,
                "message": m_gen.group(5).strip(),
            })
            continue
        # Python: File "a.py", line 7
        m_py = re.match(r'^File\s+"([^"]+)",\s+line\s+(\d+)', line)
        if m_py:
            out.append({
                "file": Path(m_py.group(1)).name,
                "line": int(m_py.group(2)),
                "col": 1,
                "severity": "error",
                "message": "Traceback frame",
            })
    if not out and re.search(r"error|exception|panic|undefined|failed", text, re.I):
        last = next((l.strip() for l in reversed(text.splitlines()) if l.strip()), text.strip()[:200])
        out.append({"file": "", "line": 1, "col": 1, "severity": "error", "message": last[:240]})
    return out[:25]


def build_state(base_dir: Path | None = None) -> dict:
    """Return a safe, bounded non-recursive workspace snapshot for agents."""
    root_dir = (base_dir or Path.cwd()).resolve()
    files: list[dict] = []
    skip = {".git", "__pycache__", "node_modules"}
    for entry in sorted(root_dir.iterdir(), key=lambda p: p.name.lower()):
        if entry.name in skip or not entry.is_file():
            continue
        size = entry.stat().st_size
        sha = None
        if size <= MAX_STATE_FILE:
            try:
                sha = hashlib.sha256(entry.read_bytes()).hexdigest()
            except OSError:
                sha = None
        files.append({"name": entry.name, "bytes": size, "sha256": sha})
    return {
        "ok": True,
        "service": "construct-u-bridge",
        "version": VERSION,
        "ts": datetime.now(timezone.utc).isoformat(),
        "cwd": str(root_dir),
        "toolchains": detect_toolchains(),
        "files": files[:100],
    }


def detect_lsp() -> dict[str, dict]:
    out: dict[str, dict] = {}
    for lang, spec in LSP_SPECS.items():
        binary = spec["cmd"][0]
        path = shutil.which(binary)
        out[lang] = {"binary": binary, "installed": path is not None, "path": path, "install": spec["install"]}
    return out


def detect_rea_tools() -> dict:
    tools = {}
    for name, install in REA_TOOLS.items():
        path = shutil.which(name)
        tools[name] = {"installed": path is not None, "path": path, "install": install}
    installed_count = sum(1 for v in tools.values() if v["installed"])
    return {
        "ok": True,
        "repo": "https://github.com/morluto/rea",
        "reaVersion": REA_VERSION,
        "mcpConfig": {"mcpServers": {"rea": {"command": "npx", "args": ["-y", f"rea-agents@{REA_VERSION}", "mcp"]}}},
        "installedCount": installed_count,
        "totalCount": len(tools),
        "tools": tools,
    }


def _entropy(data: bytes) -> float:
    import math
    if not data:
        return 0.0
    freq = [0] * 256
    for b in data:
        freq[b] += 1
    n = len(data)
    return round(-sum((c / n) * math.log2(c / n) for c in freq if c), 3)


def analyze_local_artifact(file_path: str) -> dict:
    p = Path(str(file_path or "")).expanduser()
    if not p.is_file():
        return {"ok": False, "error": f"File not found: {p}"}
    total_size = p.stat().st_size
    with p.open("rb") as fh:
        raw = fh.read(MAX_REA_BYTES)
    magic = raw[:16].hex()
    fmt = "Unknown Binary / Text"
    if raw.startswith(b"MZ"):
        fmt = "PE/MZ (Windows EXE/DLL)"
    elif raw.startswith(b"\x7fELF"):
        fmt = "ELF (Linux/Android/BSD)"
    elif raw.startswith(b"\x00asm"):
        fmt = "WebAssembly (WASM)"
    elif raw.startswith(b"PK\x03\x04"):
        fmt = f"ZIP/Container ({p.suffix.lower() or '.zip'})"
    elif raw.startswith(b"dex\n"):
        fmt = "Android DEX"
    elif raw.startswith(b"SQLite format 3"):
        fmt = "SQLite 3 Database"
    strings_found = [m.group(0).decode("ascii", errors="ignore") for m in re.finditer(rb"[\x20-\x7e]{5,}", raw[:262144])]
    urls = sorted({s for s in strings_found if "http://" in s or "https://" in s})[:15]
    return {
        "ok": True,
        "name": p.name,
        "path": str(p.resolve()),
        "bytes": total_size,
        "inspectedBytes": len(raw),
        "truncated": total_size > MAX_REA_BYTES,
        "sha256": hashlib.sha256(raw).hexdigest(),
        "magicHex": magic,
        "format": fmt,
        "entropy": _entropy(raw),
        "stringCount": len(strings_found),
        "sampleStrings": strings_found[:30],
        "urls": urls,
        "reaCli": f"npx -y rea-agents@{REA_VERSION} mcp",
    }


def proxy_crates(query: str, per_page: int = 5) -> dict:
    q = str(query or "").strip()
    if not q:
        return {"ok": False, "error": "Missing q parameter", "crates": []}
    url = f"https://crates.io/api/v1/crates?q={quote(q)}&per_page={max(1, min(10, int(per_page)))}"
    req = Request(url, headers={"User-Agent": CRATES_UA, "Accept": "application/json"})
    try:
        with urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
            data["ok"] = True
            return data
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        return {"ok": False, "error": str(exc), "crates": []}


def _find_git_bash() -> str | None:
    if os.name != "nt":
        return None
    for cand in (r"C:\Program Files\Git\bin\bash.exe", r"C:\Program Files (x86)\Git\bin\bash.exe"):
        if Path(cand).is_file():
            return cand
    return None


def detect_shells() -> dict:
    candidates = [
        ("powershell", "PowerShell", shutil.which("powershell")),
        ("pwsh", "PowerShell 7", shutil.which("pwsh")),
        ("cmd", "CMD", shutil.which("cmd") if os.name == "nt" else None),
        ("git-bash", "Git Bash", _find_git_bash()),
        ("wsl", "WSL / Linux", shutil.which("wsl") if os.name == "nt" else None),
        ("bash", "Bash", shutil.which("bash") if os.name != "nt" else None),
        ("zsh", "Zsh", shutil.which("zsh")),
        ("sh", "sh", shutil.which("sh")),
    ]
    shells = [
        {"id": sid, "label": lbl, "path": path, "installed": path is not None}
        for sid, lbl, path in candidates
        if path is not None or sid in ("powershell", "pwsh", "cmd", "git-bash", "wsl", "bash")
    ]
    default_id = next((s["id"] for s in shells if s["installed"] and s["id"] in ("powershell", "pwsh", "bash", "zsh", "sh", "cmd")), "cmd")
    return {"ok": True, "os": os.name, "defaultShell": default_id, "shells": shells}


def run_shell_exec(command: str, cwd: Path | str | None = None, shell_id: str = "auto") -> dict:
    cmd = str(command or "").strip()
    if not cmd:
        return {"ok": False, "exitCode": 2, "stdout": "", "stderr": "Empty command.", "durationMs": 0}
    wh = IMMUNE.scan(command=cmd)["command"]
    if not wh.get("allowed", True):
        return {
            "ok": False, "exitCode": 126, "blockedByImmune": True,
            "stdout": "", "stderr": wh.get("reason", "Blocked by Immune System."),
            "durationMs": 0, "command": cmd, "sha256": _sha256(cmd),
        }
    target_cwd = Path(str(cwd or Path.cwd())).expanduser()
    if not target_cwd.is_dir():
        target_cwd = Path.cwd()
    target_cwd = target_cwd.resolve()

    sh_info = detect_shells()
    sid = str(shell_id or "auto").strip().lower()
    if sid == "auto":
        sid = sh_info["defaultShell"]
    chosen = next((s for s in sh_info["shells"] if s["id"] == sid and s["installed"]), None)
    if not chosen:
        return {"ok": False, "exitCode": 127, "stdout": "", "stderr": f"Shell '{sid}' not installed on this host.", "durationMs": 0, "shell": sid, "cwd": str(target_cwd)}

    marker = "__CU_PWD_MARKER__:"
    rc_marker = "__CU_RC__:"
    exe = chosen["path"]
    if sid == "cmd":
        wrapped = f'{cmd} & (echo {rc_marker}!ERRORLEVEL!& echo {marker}!CD!)'
        argv = [exe, "/d", "/v:on", "/c", wrapped]
    elif sid in ("powershell", "pwsh"):
        wrapped = f'{cmd}; $__cu_ok=$?; $__cu_rc=if ($__cu_ok) {{ 0 }} elseif ($LASTEXITCODE) {{ $LASTEXITCODE }} else {{ 1 }}; Write-Output ("{rc_marker}" + $__cu_rc); Write-Output ("{marker}" + (Get-Location).Path); exit $__cu_rc'
        argv = [exe, "-NoProfile", "-NonInteractive", "-Command", wrapped]
    elif sid == "wsl":
        wrapped = f'{cmd}; __cu_rc=$?; printf "\\n{rc_marker}%d\\n{marker}%s\\n" "$__cu_rc" "$(pwd)"; exit "$__cu_rc"'
        argv = [exe, "--cd", str(target_cwd), "sh", "-lc", wrapped]
    elif sid == "git-bash":
        wrapped = f'{cmd}; __cu_rc=$?; printf "\\n{rc_marker}%d\\n{marker}%s\\n" "$__cu_rc" "$(pwd -W 2>/dev/null || pwd)"; exit "$__cu_rc"'
        argv = [exe, "-lc", wrapped]
    else:
        # bash, zsh, sh
        wrapped = f'{cmd}; __cu_rc=$?; printf "\\n{rc_marker}%d\\n{marker}%s\\n" "$__cu_rc" "$(pwd)"; exit "$__cu_rc"'
        argv = [exe, "-lc", wrapped]

    start = time.perf_counter()
    try:
        proc = subprocess.run(
            argv, cwd=str(target_cwd), capture_output=True, text=True,
            timeout=TIMEOUT_SEC, encoding="utf-8", errors="replace",
        )
        out_lines = []
        next_cwd = str(target_cwd)
        exit_code = proc.returncode
        for line in proc.stdout.splitlines():
            if line.startswith(marker):
                cand = line[len(marker):].strip()
                if cand and (sid == "wsl" or Path(cand).is_dir()):
                    next_cwd = cand
            elif line.startswith(rc_marker):
                raw_rc = line[len(rc_marker):].strip()
                if raw_rc.lstrip("-").isdigit():
                    exit_code = int(raw_rc)
            else:
                out_lines.append(line)
        stdout = "\n".join(out_lines)[:16000]
        stderr = proc.stderr[:16000]
        return {
            "ok": exit_code == 0, "shell": sid, "shellLabel": chosen["label"],
            "command": cmd, "cwd": next_cwd,
            "exitCode": exit_code, "stdout": stdout, "stderr": stderr,
            "durationMs": round((time.perf_counter() - start) * 1000),
            "sha256": _sha256(f"{sid}:{cmd}"), "stdoutSha256": _sha256(stdout + stderr),
        }
    except subprocess.TimeoutExpired:
        err = f"Command timed out after {TIMEOUT_SEC}s."
        return {
            "ok": False, "shell": sid, "command": cmd, "cwd": str(target_cwd), "exitCode": 124,
            "stdout": "", "stderr": err, "durationMs": TIMEOUT_SEC * 1000,
            "sha256": _sha256(f"{sid}:{cmd}"), "stdoutSha256": _sha256(err),
        }


def _lsp_send(proc: subprocess.Popen, payload: dict) -> None:
    body = json.dumps(payload).encode("utf-8")
    proc.stdin.write(f"Content-Length: {len(body)}\r\n\r\n".encode("ascii") + body)
    proc.stdin.flush()


def _lsp_recv(proc: subprocess.Popen, expected_id: int | None = None) -> dict | None:
    deadline = time.time() + 6.0
    while time.time() < deadline:
        headers: dict[str, str] = {}
        while True:
            line = proc.stdout.readline()
            if not line:
                return None
            if line in (b"\r\n", b"\n"):
                break
            if b":" in line:
                k, v = line.decode("ascii", errors="replace").split(":", 1)
                headers[k.strip().lower()] = v.strip()
        cl = int(headers.get("content-length", "0"))
        if cl <= 0:
            continue
        msg = json.loads(proc.stdout.read(cl).decode("utf-8", errors="replace"))
        if expected_id is None or msg.get("id") == expected_id:
            return msg
    return None


def query_lsp(lang: str, method: str, filename: str, code: str, line: int = 0, col: int = 0) -> dict:
    spec = LSP_SPECS.get(lang)
    if not spec:
        return {"ok": False, "installed": False, "error": f"No LSP configured for '{lang}'."}
    binary = shutil.which(spec["cmd"][0])
    if not binary:
        return {"ok": False, "installed": False, "binary": spec["cmd"][0], "install": spec["install"], "error": f"LSP '{spec['cmd'][0]}' not installed on this host."}
    proc = None
    try:
        with tempfile.TemporaryDirectory(prefix="cu_lsp_") as tmp:
            fp = Path(tmp) / Path(filename or f"main.{lang}").name
            fp.write_text(code, encoding="utf-8")
            uri = fp.resolve().as_uri()
            proc = subprocess.Popen([binary, *spec["cmd"][1:]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=tmp)
            _lsp_send(proc, {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"processId": os.getpid(), "rootUri": Path(tmp).resolve().as_uri(), "capabilities": {}}})
            _lsp_recv(proc, 1)
            _lsp_send(proc, {"jsonrpc": "2.0", "method": "initialized", "params": {}})
            _lsp_send(proc, {"jsonrpc": "2.0", "method": "textDocument/didOpen", "params": {"textDocument": {"uri": uri, "languageId": lang, "version": 1, "text": code}}})
            if method == "hover":
                _lsp_send(proc, {"jsonrpc": "2.0", "id": 2, "method": "textDocument/hover", "params": {"textDocument": {"uri": uri}, "position": {"line": int(line), "character": int(col)}}})
            elif method == "definition":
                _lsp_send(proc, {"jsonrpc": "2.0", "id": 2, "method": "textDocument/definition", "params": {"textDocument": {"uri": uri}, "position": {"line": int(line), "character": int(col)}}})
            else:
                _lsp_send(proc, {"jsonrpc": "2.0", "id": 2, "method": "textDocument/completion", "params": {"textDocument": {"uri": uri}, "position": {"line": int(line), "character": int(col)}}})
            reply = _lsp_recv(proc, 2)
            return {"ok": True, "installed": True, "binary": spec["cmd"][0], "method": method, "result": reply.get("result") if reply else None}
    except Exception as exc:
        return {"ok": False, "installed": True, "error": str(exc)}
    finally:
        if proc:
            try:
                proc.terminate()
                proc.wait(timeout=2)
            except Exception:
                proc.kill()


def trace_python(code: str, breakpoints: list[int] | None = None, max_steps: int = 400) -> dict:
    """Real Python sys.settrace step & variable capture in an isolated temp subprocess."""
    py = _pick_cmd("python", "python3")
    if not py:
        return {"ok": False, "error": "Python interpreter not found on host.", "frames": []}
    bps = sorted({int(x) for x in (breakpoints or []) if int(x) >= 1})
    harness = r'''
import json, sys, io, contextlib, traceback
code = sys.stdin.read()
bps = set(json.loads(sys.argv[1]))
max_steps = int(sys.argv[2])
frames = []
buf = io.StringIO()
target_name = "<cu_target>"

def _safe(v):
    try:
        s = repr(v)
        return s[:80]
    except Exception:
        return "<unrepr>"

def _tracer(frame, event, arg):
    if frame.f_code.co_filename == target_name and event == "line":
        ln = frame.f_lineno
        if (not bps) or (ln in bps):
            if len(frames) < max_steps:
                locs = {k: _safe(v) for k, v in list(frame.f_locals.items())[:12] if not k.startswith("__")}
                frames.append({"line": ln, "event": "line", "func": frame.f_code.co_name, "locals": locs})
    return _tracer

err = None
try:
    compiled = compile(code, target_name, "exec")
    sys.settrace(_tracer)
    with contextlib.redirect_stdout(buf):
        exec(compiled, {"__name__": "__main__"})
except Exception:
    err = traceback.format_exc(limit=4)
finally:
    sys.settrace(None)

print(json.dumps({"ok": err is None, "frames": frames, "stdout": buf.getvalue()[:4000], "error": err, "truncated": len(frames) >= max_steps}))
'''
    try:
        with tempfile.TemporaryDirectory(prefix="cu_dbg_") as tmp:
            hp = Path(tmp) / "tracer.py"
            hp.write_text(harness, encoding="utf-8")
            proc = subprocess.run(
                [py, str(hp), json.dumps(bps), str(max(1, min(400, int(max_steps))))],
                input=code, capture_output=True, text=True, timeout=TIMEOUT_SEC,
                encoding="utf-8", errors="replace", cwd=tmp,
            )
            if proc.returncode != 0 or not proc.stdout.strip():
                return {"ok": False, "frames": [], "error": proc.stderr[:2000] or "Tracer exited with error."}
            return json.loads(proc.stdout.strip().splitlines()[-1])
    except subprocess.TimeoutExpired:
        return {"ok": False, "frames": [], "error": f"Trace timed out after {TIMEOUT_SEC}s."}
    except Exception as exc:
        return {"ok": False, "frames": [], "error": str(exc)}


def get_git_graph(base_dir: Path | None = None, limit: int = 24) -> dict:
    """Return structured real git commit graph (read-only, safe bounded log)."""
    git_bin = shutil.which("git")
    if not git_bin:
        return {"ok": False, "error": "git not installed", "commits": []}
    cwd = (base_dir or Path.cwd()).resolve()
    try:
        br = subprocess.run(
            [git_bin, "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=str(cwd), capture_output=True, text=True, timeout=5, encoding="utf-8", errors="replace",
        )
        head_proc = subprocess.run(
            [git_bin, "rev-parse", "HEAD"],
            cwd=str(cwd), capture_output=True, text=True, timeout=5, encoding="utf-8", errors="replace",
        )
        head_hash = head_proc.stdout.strip() if head_proc.returncode == 0 else ""
        log_proc = subprocess.run(
            [git_bin, "log", "--all", "--date-order", f"-n{max(1, min(50, int(limit)))}",
             "--pretty=format:%H%x1f%P%x1f%D%x1f%an%x1f%ar%x1f%s"],
            cwd=str(cwd), capture_output=True, text=True, timeout=5, encoding="utf-8", errors="replace",
        )
        if log_proc.returncode != 0:
            return {"ok": False, "error": log_proc.stderr.strip() or "Not a git repository", "commits": []}
        commits = []
        for raw in log_proc.stdout.splitlines():
            parts = raw.split("\x1f")
            if len(parts) < 6:
                continue
            h, parents, refs, author, rel, subj = parts[:6]
            commits.append({
                "hash": h,
                "short": h[:7],
                "parents": [p for p in parents.split() if p],
                "refs": [r.strip() for r in refs.split(",") if r.strip()],
                "author": author,
                "relTime": rel,
                "subject": subj,
                "isHead": h == head_hash,
            })
        return {"ok": True, "branch": br.stdout.strip() or "HEAD", "head": head_hash, "commits": commits}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "commits": []}


def _pick_cmd(primary: str, fallback: str | None = None) -> str | None:
    if shutil.which(primary):
        return primary
    if fallback and shutil.which(fallback):
        return fallback
    return None


def execute_code(lang: str, filename: str, code: str) -> dict:
    start = time.perf_counter()
    safe_name = Path(filename or f"main.{lang or 'txt'}").name
    with tempfile.TemporaryDirectory(prefix="cu_ide_") as tmp:
        src = Path(tmp) / safe_name
        src.write_text(code, encoding="utf-8")
        exe = Path(tmp) / ("prog.exe" if os.name == "nt" else "prog")
        compile_cmd: list[str] | None = None
        run_cmd: list[str] | None = None

        if lang == "rs":
            cc = _pick_cmd("rustc")
            if cc:
                compile_cmd = [cc, str(src), "-o", str(exe)]
                run_cmd = [str(exe)]
        elif lang == "cpp":
            cc = _pick_cmd("g++", "clang++")
            if cc:
                compile_cmd = [cc, "-O2", "-std=c++20", str(src), "-o", str(exe)]
                run_cmd = [str(exe)]
        elif lang == "c":
            cc = _pick_cmd("gcc", "clang")
            if cc:
                compile_cmd = [cc, "-O2", str(src), "-o", str(exe)]
                run_cmd = [str(exe)]
        elif lang == "blood":
            bl = _pick_cmd("blood")
            if bl:
                run_cmd = [bl, "test", str(src)] if 'test "' in code else [bl, "run", str(src)]
        elif lang == "go":
            go = _pick_cmd("go")
            if go:
                run_cmd = [go, "run", str(src)]
        elif lang == "js":
            node = _pick_cmd("node")
            if node:
                run_cmd = [node, str(src)]
        elif lang == "ts":
            node = _pick_cmd("node")
            if node:
                run_cmd = [node, "--experimental-strip-types", str(src)]
        elif lang == "py":
            py = _pick_cmd("python", "python3")
            if py:
                run_cmd = [py, str(src)]
        elif lang == "java":
            jc = _pick_cmd("javac")
            jv = _pick_cmd("java")
            if jc and jv:
                compile_cmd = [jc, str(src)]
                run_cmd = [jv, "-cp", tmp, src.stem]
        elif lang == "swift":
            sw = _pick_cmd("swiftc")
            if sw:
                compile_cmd = [sw, str(src), "-o", str(exe)]
                run_cmd = [str(exe)]
        elif lang == "kt":
            kt = _pick_cmd("kotlinc")
            jv = _pick_cmd("java")
            if kt and jv:
                jar = Path(tmp) / "prog.jar"
                compile_cmd = [kt, str(src), "-include-runtime", "-d", str(jar)]
                run_cmd = [jv, "-jar", str(jar)]

        if not run_cmd:
            err = f"No local compiler/runtime found for '{lang}'."
            return {
                "ok": False, "exitCode": 127, "stdout": "", "stderr": err,
                "durationMs": 0, "lang": lang,
                "sha256": _sha256(code), "stdoutSha256": _sha256(err),
                "diagnostics": parse_diagnostics(lang, err),
            }

        try:
            if compile_cmd:
                c = subprocess.run(
                    compile_cmd, cwd=tmp, capture_output=True, text=True,
                    timeout=COMPILE_TIMEOUT_SEC, encoding="utf-8", errors="replace",
                )
                if c.returncode != 0:
                    return {
                        "ok": False, "exitCode": c.returncode,
                        "stdout": c.stdout, "stderr": c.stderr,
                        "durationMs": round((time.perf_counter() - start) * 1000),
                        "lang": lang, "phase": "compile",
                        "sha256": _sha256(code), "stdoutSha256": _sha256(c.stdout + c.stderr),
                        "diagnostics": parse_diagnostics(lang, c.stderr),
                    }
            r = subprocess.run(
                run_cmd, cwd=tmp, capture_output=True, text=True,
                timeout=TIMEOUT_SEC, encoding="utf-8", errors="replace",
            )
            return {
                "ok": r.returncode == 0, "exitCode": r.returncode,
                "stdout": r.stdout, "stderr": r.stderr,
                "durationMs": round((time.perf_counter() - start) * 1000),
                "lang": lang, "phase": "run",
                "sha256": _sha256(code), "stdoutSha256": _sha256(r.stdout + r.stderr),
                "diagnostics": parse_diagnostics(lang, r.stderr),
            }
        except subprocess.TimeoutExpired:
            err = f"Execution timed out after {TIMEOUT_SEC}s."
            return {
                "ok": False, "exitCode": 124, "stdout": "", "stderr": err,
                "durationMs": TIMEOUT_SEC * 1000, "lang": lang,
                "sha256": _sha256(code), "stdoutSha256": _sha256(err),
                "diagnostics": parse_diagnostics(lang, err),
            }


class BridgeHandler(BaseHTTPRequestHandler):
    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        origin = self.headers.get("Origin", "")
        self.send_response(status)
        if _is_allowed_origin(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    def do_OPTIONS(self) -> None:
        self._send(200, {"ok": True})

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self._send(200, {
                "ok": True, "service": "construct-u-bridge", "version": VERSION,
                "toolchains": detect_toolchains(), "toolchainInstall": TOOLCHAIN_INSTALL,
                "lsp": detect_lsp(),
            })
            return
        if parsed.path == "/state":
            self._send(200, build_state())
            return
        if parsed.path == "/lsp/status":
            self._send(200, {"ok": True, "lsp": detect_lsp()})
            return
        if parsed.path == "/rea/status":
            self._send(200, detect_rea_tools())
            return
        if parsed.path == "/git/graph":
            self._send(200, get_git_graph())
            return
        if parsed.path == "/shells":
            self._send(200, detect_shells())
            return
        if parsed.path == "/sandbox/status":
            self._send(200, {"ok": True, "monty": detect_monty(), "osv": detect_osv_scanner()})
            return
        if parsed.path == "/security/osv":
            qs = parse_qs(parsed.query)
            target = qs.get("path", [None])[0]
            self._send(200, run_osv_scan(target))
            return
        if parsed.path == "/iiab/status":
            qs = parse_qs(parsed.query)
            url = qs.get("url", [None])[0]
            self._send(200, detect_iiab(url))
            return
        if parsed.path == "/iiab/search":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            url = qs.get("url", [None])[0]
            book = qs.get("book", [""])[0]
            lim = int(qs.get("limit", ["8"])[0] or "8")
            self._send(200, search_kiwix(q, url, book, lim))
            return
        if parsed.path == "/toolchain/catalog":
            self._send(200, get_toolchain_catalog())
            return
        if parsed.path == "/updates/check":
            qs = parse_qs(parsed.query)
            fast = qs.get("fast", ["0"])[0] == "1"
            self._send(200, check_updates(fast=fast))
            return
        if parsed.path == "/proxy/crates":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            pp = int(qs.get("per_page", ["5"])[0] or "5")
            self._send(200, proxy_crates(q, pp))
            return
        if parsed.path == "/web/live":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            self._send(200, live_web_search(q))
            return
        if parsed.path == "/web/github":
            qs = parse_qs(parsed.query)
            self._send(200, live_github_search_or_inspect(qs.get("q", [""])[0], qs.get("repo", [""])[0]))
            return
        if parsed.path == "/web/hf":
            qs = parse_qs(parsed.query)
            self._send(200, live_hf_search_or_inspect(qs.get("q", [""])[0], qs.get("repo", [""])[0], qs.get("kind", ["models"])[0]))
            return
        if parsed.path == "/web/kaggle":
            qs = parse_qs(parsed.query)
            self._send(200, live_kaggle_search(qs.get("q", [""])[0]))
            return
        if parsed.path == "/web/arxiv":
            qs = parse_qs(parsed.query)
            self._send(200, live_arxiv_search_or_read(qs.get("q", [""])[0], qs.get("id", [""])[0]))
            return
        if parsed.path == "/web/option_rag":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            max_chars = max(400, min(4000, int(qs.get("max_chars", ["1750"])[0] or "1750")))
            allow_se = qs.get("allow_se", ["1"])[0] not in ("0", "false", "False")
            self._send(200, OPTION_RAG.search(q, allow_se=allow_se, max_chars=max_chars))
            return
        if parsed.path == "/brain/trinity_federated":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            lim = max(1, min(12, int(qs.get("limit", ["6"])[0] or "6")))
            self._send(200, trinity_federated_search(q, limit=lim))
            return
        if parsed.path == "/web/fetch":
            qs = parse_qs(parsed.query)
            u = qs.get("url", [""])[0]
            data = live_web_fetch(u)
            self._send(200 if data.get("ok") else 400, data)
            return
        if parsed.path == "/body/list":
            self._send(200, BODY_STORE.list_organs())
            return
        if parsed.path == "/body/read":
            qs = parse_qs(parsed.query)
            name = qs.get("name", [""])[0]
            self._send(200, BODY_STORE.read_organ(name))
            return
        if parsed.path == "/body/library/list":
            self._send(200, BODY_STORE.list_library())
            return
        if parsed.path == "/body/library/search":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            lim = int(qs.get("limit", ["4"])[0] or "4")
            self._send(200, BODY_STORE.search_library(q, lim))
            return
        if parsed.path == "/immune/audit":
            self._send(200, IMMUNE.audit())
            return
        if parsed.path == "/brain/chats":
            self._send(200, BRAIN_DB.list_chats())
            return
        if parsed.path == "/brain/memories":
            self._send(200, BRAIN_DB.list_memories())
            return
        if parsed.path == "/brain/skills":
            self._send(200, BRAIN_DB.list_skills())
            return
        if parsed.path == "/brain/stats":
            self._send(200, {"ok": True, **BRAIN_DB.stats()})
            return
        if parsed.path == "/brain/search":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            kinds_raw = qs.get("kinds", [""])[0]
            kinds = [k.strip() for k in kinds_raw.split(",") if k.strip()] or None
            lim = int(qs.get("limit", ["5"])[0] or "5")
            self._send(200, BRAIN_DB.search_trinity(q, kinds=kinds, limit=lim))
            return
        if parsed.path == "/body/briefings":
            self._send(200, HEARTBEAT_DAEMON.list_briefings())
            return
        if parsed.path == "/workspace/git_diff":
            self._send(200, WORKSPACE.git_diff())
            return
        if parsed.path == "/knowledge/blueprint":
            bp, ver = _load_verified_blueprint()
            if not bp:
                self._send(404, {"ok": False, "valid": False, "error": ver.get("error")})
                return
            self._send(200, {
                "ok": bool(ver.get("valid")),
                "valid": bool(ver.get("valid")),
                "error": ver.get("error"),
                "schema": bp.get("schema"),
                "globalMerkleRoot": bp.get("globalMerkleRoot"),
                "leafCount": bp.get("leafCount"),
                "domainCount": bp.get("domainCount"),
                "liveApiCount": bp.get("liveApiCount"),
                "offlineFallbackCount": bp.get("offlineFallbackCount"),
                "groups": bp.get("groups", []),
                "domains": bp.get("domains", []),
                "allowlistedApiHosts": bp.get("allowlistedApiHosts", []),
                "markdownPath": f"docs/{KNOWLEDGE_BP_MD.name}",
                "updatedAt": bp.get("updatedAt"),
            })
            return
        if parsed.path == "/knowledge/route":
            qs = parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            intent = qs.get("intent", [""])[0] or None
            try:
                lim = max(1, min(12, int(qs.get("limit", ["6"])[0] or "6")))
            except ValueError:
                lim = 6
            bp, ver = _load_verified_blueprint()
            if not bp or not ver.get("valid"):
                self._send(409, {"ok": False, "valid": False, "error": f"Blueprint integrity failed: {ver.get('error')}"})
                return
            self._send(200, knowledge_route_query(bp, q, intent=intent, limit=lim))
            return
        if parsed.path == "/knowledge/proof":
            qs = parse_qs(parsed.query)
            lid = qs.get("id", [""])[0].strip()
            bp, ver = _load_verified_blueprint()
            if not bp or not ver.get("valid"):
                self._send(409, {"ok": False, "valid": False, "error": f"Blueprint integrity failed: {ver.get('error')}"})
                return
            pr = knowledge_inclusion_proof(bp, lid)
            self._send(200 if pr.get("ok") else 404, pr)
            return
        self._send(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        if self.path not in (
            "/run", "/verify", "/diagnostics", "/exec", "/lsp/query", "/rea/analyze",
            "/debug/trace", "/sandbox/monty", "/toolchain/install", "/updates/apply",
            "/body/write", "/body/profile", "/body/library/ingest", "/body/library/delete",
            "/body/briefings/ack", "/body/heartbeat/pulse",
            "/brain/chats/upsert", "/brain/chats/delete",
            "/brain/memories/upsert", "/brain/memories/delete",
            "/brain/skills/upsert", "/brain/skills/delete", "/brain/web_cache/upsert",
            "/workspace/list", "/workspace/read", "/workspace/search", "/workspace/patch", "/workspace/ast_map",
            "/calc", "/web/option_rag",
            "/immune/scan", "/immune/heal", "/immune/loop-check",
            "/knowledge/fetch",
        ):
            self._send(404, {"ok": False, "error": "Not found"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BODY:
            self._send(400, {"ok": False, "error": "Invalid payload size"})
            return
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError) as exc:
            self._send(400, {"ok": False, "error": f"Bad JSON: {exc}"})
            return
        if self.path == "/body/write":
            self._send(200, BODY_STORE.write_organ(
                str(data.get("name", "")),
                str(data.get("content", "")),
                str(data.get("actor", "user")),
            ))
            return
        if self.path == "/body/profile":
            self._send(200, BODY_STORE.update_profile(data.get("profile") or {}))
            return
        if self.path == "/body/library/ingest":
            raw_b64 = data.get("contentB64")
            raw_bytes = base64.b64decode(raw_b64) if raw_b64 else None
            txt = data.get("text") if raw_bytes is None else None
            res = BODY_STORE.ingest_library_item(
                str(data.get("filename", "note.txt")),
                raw_bytes=raw_bytes,
                text=str(txt) if txt is not None else None,
                title=data.get("title"),
            )
            if res.get("ok") and isinstance(res.get("chunks"), list):
                BRAIN_DB.index_library_chunks(res["id"], res["title"], res["chunks"])
            self._send(200, res)
            return
        if self.path == "/body/library/delete":
            did = str(data.get("id", ""))
            res = BODY_STORE.delete_library_item(did)
            if res.get("ok"):
                BRAIN_DB.delete_library_chunks(did)
            self._send(200, res)
            return
        if self.path == "/body/briefings/ack":
            self._send(200, HEARTBEAT_DAEMON.ack_briefings())
            return
        if self.path == "/body/heartbeat/pulse":
            self._send(200, HEARTBEAT_DAEMON.pulse_now(force=True))
            return
        if self.path == "/brain/chats/upsert":
            self._send(200, BRAIN_DB.upsert_chat(data))
            return
        if self.path == "/brain/chats/delete":
            self._send(200, BRAIN_DB.delete_chat(str(data.get("id", ""))))
            return
        if self.path == "/brain/memories/upsert":
            self._send(200, BRAIN_DB.upsert_memory(data))
            return
        if self.path == "/brain/memories/delete":
            self._send(200, BRAIN_DB.delete_memory(str(data.get("id", ""))))
            return
        if self.path == "/brain/skills/upsert":
            self._send(200, BRAIN_DB.upsert_skill(data))
            return
        if self.path == "/brain/skills/delete":
            self._send(200, BRAIN_DB.delete_skill(str(data.get("name", ""))))
            return
        if self.path == "/brain/web_cache/upsert":
            items = data.get("items") if isinstance(data.get("items"), list) else []
            ttl = int(data.get("ttl_s") or 86400)
            cnt = BRAIN_DB.upsert_web_cache(items, default_ttl_s=ttl)
            self._send(200, {"ok": True, "stored": cnt})
            return
        if self.path == "/workspace/ast_map":
            self._send(200, WORKSPACE.ast_map(
                str(data.get("subdir", "")),
                int(data.get("maxFiles", 45)),
                int(data.get("maxChars", 3600)),
            ))
            return
        if self.path == "/calc":
            self._send(200, safe_calc_eval(str(data.get("expr") or data.get("expression") or "")))
            return
        if self.path == "/web/option_rag":
            q = str(data.get("question") or data.get("q") or "").strip()
            opts = data.get("options") if isinstance(data.get("options"), list) else None
            max_chars = max(400, min(4000, int(data.get("max_chars") or 1750)))
            allow_se = data.get("allow_se") is not False
            self._send(200, OPTION_RAG.search(q, options=opts, allow_se=allow_se, max_chars=max_chars))
            return
        if self.path == "/workspace/list":
            self._send(200, WORKSPACE.list_files(str(data.get("subdir", "")), int(data.get("maxEntries", 120))))
            return
        if self.path == "/workspace/read":
            self._send(200, WORKSPACE.read_file(
                str(data.get("path", "")),
                int(data.get("startLine", 1)),
                int(data.get("endLine", 160)),
            ))
            return
        if self.path == "/workspace/search":
            self._send(200, WORKSPACE.search_files(
                str(data.get("pattern", "")),
                str(data.get("subdir", "")),
                int(data.get("maxHits", 30)),
            ))
            return
        if self.path == "/workspace/patch":
            res = WORKSPACE.patch_file(
                str(data.get("path", "")),
                str(data.get("content", "")),
                approved=data.get("approved") is True,
            )
            code = 200 if res.get("ok") else (403 if res.get("needsApproval") else 200)
            self._send(code, res)
            return
        if self.path == "/immune/scan":
            self._send(200, IMMUNE.scan(str(data.get("text", "")), str(data.get("command", ""))))
            return
        if self.path == "/immune/loop-check":
            self._send(200, {"ok": True, **detect_repetition_loop(str(data.get("text", "")))})
            return
        if self.path == "/immune/heal":
            res = IMMUNE.self_heal(data.get("issue"))
            if data.get("resurrectFeq") is True and res.get("ok"):
                feq_res = resurrect_feq_daemon(BODY_STORE)
                res["feqResurrection"] = feq_res
                if feq_res.get("spawnedPid"):
                    res.setdefault("actions", []).append(f"Resurrected FEQ server (PID {feq_res['spawnedPid']}, online={feq_res.get('online')})")
            self._send(200, res)
            return
        if self.path == "/knowledge/fetch":
            bp, ver = _load_verified_blueprint()
            if not bp or not ver.get("valid"):
                self._send(409, {"ok": False, "valid": False, "error": f"Blueprint integrity failed: {ver.get('error')}"})
                return
            lid = str(data.get("id", "")).strip()
            q = str(data.get("query", "")).strip()
            res = knowledge_allowlisted_fetch(bp, lid, q)
            self._send(200 if res.get("ok") else 403, res)
            return
        if self.path == "/debug/trace":
            self._send(200, trace_python(str(data.get("code", "")), data.get("breakpoints") or []))
            return
        if self.path == "/sandbox/monty":
            self._send(200, run_monty_sandbox(str(data.get("code", "")), data.get("inputs")))
            return
        if self.path == "/toolchain/install":
            res = install_toolchain(str(data.get("id", "")), data.get("approved") is True)
            code = 200 if res.get("ok") else (403 if res.get("needsApproval") else 200)
            self._send(code, res)
            return
        if self.path == "/updates/apply":
            res = apply_update(str(data.get("id", "")), data.get("approved") is True)
            code = 200 if res.get("ok") else (403 if res.get("needsApproval") else 200)
            self._send(code, res)
            return
        if self.path == "/rea/analyze":
            self._send(200, analyze_local_artifact(str(data.get("path", ""))))
            return
        if self.path == "/exec":
            self._send(200, run_shell_exec(
                str(data.get("command", "")),
                data.get("cwd"),
                str(data.get("shell", "auto")),
            ))
            return
        lang = str(data.get("lang", "")).strip().lower()
        if self.path == "/diagnostics":
            stderr = str(data.get("stderr", ""))
            self._send(200, {"ok": True, "lang": lang, "diagnostics": parse_diagnostics(lang, stderr)})
            return
        if self.path == "/lsp/query":
            self._send(200, query_lsp(
                lang, str(data.get("method", "hover")),
                str(data.get("filename", f"main.{lang or 'txt'}")),
                str(data.get("code", "")),
                int(data.get("line", 0)), int(data.get("col", 0)),
            ))
            return
        filename = str(data.get("filename", f"main.{lang or 'txt'}"))
        code = str(data.get("code", ""))
        result = execute_code(lang, filename, code)
        if self.path == "/verify":
            result["verified"] = bool(result["ok"] and result["exitCode"] == 0)
        self._send(200, result)

    def log_message(self, fmt: str, *args) -> None:
        sys.stdout.write(f"[bridge] {fmt % args}\n")


def _self_test() -> int:
    tc = detect_toolchains()
    print("DETECTED_TOOLCHAINS:", tc)
    assert isinstance(tc, dict) and "js" in tc and "rs" in tc
    if tc.get("js"):
        res = execute_code("js", "t.js", "console.log('bridge-ok:' + (2+3));")
        assert res["ok"] and "bridge-ok:5" in res["stdout"], res
        assert len(res["sha256"]) == 64 and len(res["stdoutSha256"]) == 64, res
        assert isinstance(res["diagnostics"], list), res
        print("JS_EXEC_TEST: PASS ->", res["stdout"].strip(), "sha:", res["sha256"][:8])
    miss = execute_code("nonexistent_lang", "a.xyz", "x")
    assert not miss["ok"] and miss["exitCode"] == 127 and len(miss["sha256"]) == 64
    d_rs = parse_diagnostics("rs", "error[E0308]: mismatched types\n --> main.rs:4:12\n")
    assert len(d_rs) == 1 and d_rs[0]["line"] == 4 and d_rs[0]["col"] == 12, d_rs
    d_cpp = parse_diagnostics("cpp", "main.cpp:9:5: error: undeclared identifier")
    assert len(d_cpp) == 1 and d_cpp[0]["severity"] == "error" and d_cpp[0]["line"] == 9, d_cpp
    d_py = parse_diagnostics("py", '  File "app.py", line 7, in <module>')
    assert len(d_py) == 1 and d_py[0]["file"] == "app.py" and d_py[0]["line"] == 7, d_py
    st = build_state(Path(__file__).resolve().parent)
    assert st["ok"] and st["version"] == VERSION and len(st["files"]) >= 10, st
    lsp = detect_lsp()
    assert "rs" in lsp and "install" in lsp["rs"], lsp
    ex = run_shell_exec("echo term-ok")
    assert ex["ok"] and "term-ok" in ex["stdout"] and len(ex["sha256"]) == 64, ex
    lq = query_lsp("rs", "hover", "main.rs", "fn main() {}", 0, 3)
    assert "installed" in lq, lq
    cr = proxy_crates("serde", 2)
    print("CRATES_PROXY_TEST:", "PASS ->" if cr.get("ok") else "OFFLINE/ERR ->", len(cr.get("crates", [])), cr.get("error", ""))
    print("LSP_DETECT:", {k: v["installed"] for k, v in lsp.items()})
    print("DIAGNOSTICS_AND_STATE_TEST: PASS ->", len(st["files"]), "files")
    print("TERM_EXEC_TEST: PASS ->", ex["stdout"].strip())
    rea_st = detect_rea_tools()
    assert rea_st["ok"] and rea_st["reaVersion"] == REA_VERSION and rea_st["totalCount"] >= 15
    rea_self = analyze_local_artifact(str(Path(__file__).resolve()))
    assert rea_self["ok"] and len(rea_self["sha256"]) == 64 and rea_self["stringCount"] > 10, rea_self
    print(f"REA_HOST_TEST: PASS -> {rea_st['installedCount']}/{rea_st['totalCount']} tools installed, self entropy={rea_self['entropy']}")
    tr = trace_python("x = 2\ny = x * 5\nprint(y)\n", [2, 3])
    assert tr["ok"] and len(tr["frames"]) == 2 and tr["frames"][0]["locals"].get("x") == "2", tr
    print(f"PY_DEBUG_TRACE_TEST: PASS -> {len(tr['frames'])} bp frame(s), stdout={tr['stdout'].strip()}")
    gg = get_git_graph(Path(__file__).resolve().parent, 8)
    assert gg["ok"] and len(gg["commits"]) >= 1 and gg["commits"][0]["hash"], gg
    print(f"GIT_GRAPH_TEST: PASS -> branch={gg['branch']}, commits={len(gg['commits'])}")
    shs = detect_shells()
    inst = [s["id"] for s in shs["shells"] if s["installed"]]
    assert shs["ok"] and len(inst) >= 1, shs
    if "powershell" in inst:
        ps = run_shell_exec("Write-Output 'ps-ok'", shell_id="powershell")
        assert ps["ok"] and "ps-ok" in ps["stdout"], ps
    print(f"MULTI_SHELL_TEST: PASS -> installed={inst}, default={shs['defaultShell']}")
    with tempfile.TemporaryDirectory(prefix="cu_bridge_body_") as btmp:
        bs = BodyStore(Path(btmp))
        im = ImmuneSystemBackend(bs)
        assert len(bs.list_organs()["organs"]) == 6
        assert im.audit(feq_url="")["coreHealthy"]
        blk = run_shell_exec("rm -rf /")
        assert not blk["ok"] and blk["exitCode"] == 126 and blk.get("blockedByImmune"), blk
    print("BODY_AND_IMMUNE_BRIDGE_TEST: PASS")
    bp, bp_ver = _load_verified_blueprint()
    assert bp and bp_ver["valid"], bp_ver
    pr = knowledge_inclusion_proof(bp, "osv-dev")
    assert pr["ok"] and pr["verified"], pr
    rt = knowledge_route_query(bp, "rust E0308 mismatched types")
    assert rt["ok"] and any(r["id"] == "rust-error-index" for r in rt["routes"]), rt
    bad_fetch = knowledge_allowlisted_fetch(bp, "evil-unknown", "test")
    assert not bad_fetch["ok"], bad_fetch
    print(f"KNOWLEDGE_MERKLE_BRIDGE_TEST: PASS (leaves={bp['leafCount']}, root={bp_ver['globalMerkleRoot'][:16]}…)")
    c_ok = safe_calc_eval("round(sqrt(144) * 25.5 + comb(6, 2), 2)")
    assert c_ok["ok"] and c_ok["result"] == 321.0, c_ok
    c_bad = safe_calc_eval("__import__('os').system('id')")
    assert not c_bad["ok"], c_bad
    am = WORKSPACE.ast_map(max_files=5, max_chars=800)
    assert am["ok"] and am["fileCount"] >= 1, am
    from option_rag import extract_mc_options, is_contaminated
    _, _opts = extract_mc_options("Test?\n\nAnswer Choices:\nA. Alpha\nB. Beta")
    assert len(_opts) == 2 and is_contaminated("cais/hle") and not is_contaminated("Poincare conjecture")
    print(f"TRINITY_V2_TOOLS_TEST: PASS (calc=321.0, safe-reject, ast_files={am['fileCount']}, option_rag_unit=ok)")
    print("BRIDGE_SELF_TEST: PASS")
    return 0


def _is_public_http_url(url: str) -> tuple[bool, str]:
    try:
        parsed = urlparse(str(url or "").strip())
    except Exception:
        return False, "Invalid URL"
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False, "Only http:// and https:// URLs are allowed"
    host = parsed.hostname.lower().strip("[]")
    if host in ("localhost",) or host.endswith(".local") or host.endswith(".internal"):
        return False, "Local/internal hosts are blocked"
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except Exception as exc:
        return False, f"DNS resolution failed: {exc}"
    if not infos:
        return False, "No IP addresses resolved"
    for info in infos:
        ip_str = info[4][0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            continue
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
            return False, f"Blocked non-public IP: {ip_str}"
    return True, ""


def _weather_code_label(code: int) -> str:
    table = {
        0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
        45: "Fog", 48: "Rime fog", 51: "Light drizzle", 53: "Drizzle", 55: "Dense drizzle",
        61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Heavy freezing rain",
        71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
        80: "Rain showers", 81: "Moderate showers", 82: "Violent showers",
        85: "Snow showers", 86: "Heavy snow showers", 95: "Thunderstorm",
        96: "Thunderstorm with hail", 99: "Severe thunderstorm with hail",
    }
    return table.get(int(code), f"Weather code {code}")


def _live_weather_lookup(query: str) -> dict | None:
    if not re.search(r"\b(weather|forecast|temperature|rain|snow|humid|wind)\b", query, re.I):
        return None
    m = re.search(r"\b(?:in|for|at)\s+([A-Za-z][A-Za-z .,'-]{1,40})", query, re.I)
    loc = m.group(1) if m else re.sub(
        r"\b(what|is|the|weather|forecast|temperature|like|today|tonight|tomorrow|right|now|outside|current|in|for|at|rain|snow)\b",
        " ",
        query,
        flags=re.I,
    )
    loc = re.sub(r"\s+", " ", loc).strip(" ?.,!")
    if not loc:
        return None
    try:
        geo_url = f"https://geocoding-api.open-meteo.com/v1/search?name={quote(loc)}&count=1&format=json"
        with urlopen(Request(geo_url, headers={"User-Agent": "ConstructU/1.28"}), timeout=4) as r:
            geo = json.loads(r.read().decode("utf-8", errors="ignore"))
        places = geo.get("results") or []
        if not places:
            return None
        p = places[0]
        lat, lon = p["latitude"], p["longitude"]
        name = ", ".join(x for x in [p.get("name"), p.get("admin1"), p.get("country_code")] if x)
        fc_url = (
            f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
            "&current_weather=true&temperature_unit=fahrenheit"
            "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto"
        )
        with urlopen(Request(fc_url, headers={"User-Agent": "ConstructU/1.28"}), timeout=4) as r:
            fc = json.loads(r.read().decode("utf-8", errors="ignore"))
        cw = fc.get("current_weather") or {}
        temp_f = cw.get("temperature")
        if temp_f is None:
            return None
        temp_c = round((float(temp_f) - 32.0) * 5.0 / 9.0, 1)
        desc = _weather_code_label(cw.get("weathercode", 0))
        wind = cw.get("windspeed", "?")
        daily = fc.get("daily") or {}
        hi = (daily.get("temperature_2m_max") or [None])[0]
        lo = (daily.get("temperature_2m_min") or [None])[0]
        precip = (daily.get("precipitation_probability_max") or [None])[0]
        extra = ""
        if hi is not None and lo is not None:
            extra += f" · Today High {hi}°F / Low {lo}°F"
        if precip is not None:
            extra += f" · Precip {precip}%"
        return {
            "title": f"Weather in {name}: {temp_f}°F ({temp_c}°C), {desc}",
            "url": f"https://open-meteo.com/en/docs#latitude={lat}&longitude={lon}",
            "snippet": f"Current: {temp_f}°F ({temp_c}°C), {desc}, wind {wind} km/h{extra}.",
            "source": "Live Weather",
        }
    except Exception:
        return None


def _classify_search_intent(q: str) -> str:
    low = str(q or "").lower()
    if re.search(r"\b(kaggle|competition|leaderboard|dataset|benchmark)\b", low):
        return "datasets"
    if re.search(r"\b(arxiv|paper|preprint|theorem|ablation|transformer|quantiz|speculative|lora|moe|diffusion|huggingface|hugging face|gguf|safetensors|model card)\b", low):
        return "ml-research"
    if re.search(r"\b(github|repo|rust|python|typescript|javascript|c\+\+|compiler|crate|npm|pypi|stack|exception|bug|error|api|sdk)\b", low):
        return "code"
    if re.search(r"\b(news|headlines?|top stories|u\.?s\.?\s*news|world news|today|tonight|weather|score|kickoff|game|price|bitcoin|btc|eth|stock)\b", low):
        return "live-news"
    return "general"


_SAFE_BINOPS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod, ast.Pow: operator.pow,
}
_SAFE_UNARY = {ast.UAdd: operator.pos, ast.USub: operator.neg}
_SAFE_CMP = {
    ast.Eq: operator.eq, ast.NotEq: operator.ne, ast.Lt: operator.lt,
    ast.LtE: operator.le, ast.Gt: operator.gt, ast.GtE: operator.ge,
}
_SAFE_FUNCS = {
    "sqrt": math.sqrt, "sin": math.sin, "cos": math.cos, "tan": math.tan,
    "asin": math.asin, "acos": math.acos, "atan": math.atan, "atan2": math.atan2,
    "log": math.log, "log10": math.log10, "log2": math.log2, "exp": math.exp,
    "pow": math.pow, "abs": abs, "round": round, "floor": math.floor, "ceil": math.ceil,
    "factorial": math.factorial, "comb": math.comb, "perm": math.perm,
    "gcd": math.gcd, "lcm": math.lcm, "sum": sum, "min": min, "max": max, "len": len,
    "mean": statistics.mean, "median": statistics.median, "stdev": statistics.stdev,
}
_SAFE_CONSTS = {"pi": math.pi, "e": math.e, "tau": math.tau}


def safe_calc_eval(expr: str) -> dict:
    raw = str(expr or "").strip()
    if not raw or len(raw) > 256:
        return {"ok": False, "error": "Expression must be 1-256 characters."}
    norm = raw.replace("^", "**")
    try:
        tree = ast.parse(norm, mode="eval")
    except SyntaxError as exc:
        return {"ok": False, "error": f"Syntax error: {exc}"}

    def _eval(node: ast.AST):
        if isinstance(node, ast.Expression):
            return _eval(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float, bool)):
            return node.value
        if isinstance(node, ast.Name) and node.id in _SAFE_CONSTS:
            return _SAFE_CONSTS[node.id]
        if isinstance(node, (ast.List, ast.Tuple)):
            return [_eval(el) for el in node.elts]
        if isinstance(node, ast.UnaryOp) and type(node.op) in _SAFE_UNARY:
            return _SAFE_UNARY[type(node.op)](_eval(node.operand))
        if isinstance(node, ast.BinOp) and type(node.op) in _SAFE_BINOPS:
            left = _eval(node.left)
            right = _eval(node.right)
            if isinstance(node.op, ast.Pow) and abs(right) > 1000:
                raise ValueError("Exponent too large")
            return _SAFE_BINOPS[type(node.op)](left, right)
        if isinstance(node, ast.Compare) and len(node.ops) == 1 and type(node.ops[0]) in _SAFE_CMP:
            return _SAFE_CMP[type(node.ops[0])](_eval(node.left), _eval(node.comparators[0]))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _SAFE_FUNCS:
            args = [_eval(a) for a in node.args]
            return _SAFE_FUNCS[node.func.id](*args)
        raise ValueError(f"Disallowed expression element: {type(node).__name__}")

    try:
        val = _eval(tree)
        if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
            return {"ok": False, "error": "Result is non-finite"}
        return {"ok": True, "expr": raw, "result": val}
    except Exception as exc:
        return {"ok": False, "expr": raw, "error": str(exc)}


def _http_get_json(url: str, timeout: float = 4.0, headers: dict | None = None):
    hdrs = {"User-Agent": f"ConstructU/{VERSION} (+https://TheAiCollective.art)", "Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    with urlopen(Request(url, headers=hdrs), timeout=timeout) as r:
        return json.loads(r.read(300_000).decode("utf-8", errors="ignore"))


def live_github_search_or_inspect(q: str = "", repo: str = "") -> dict:
    repo = str(repo or "").strip().strip("/")
    q = str(q or "").strip()
    if repo and re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", repo):
        def _gh_meta():
            return _http_get_json(f"https://api.github.com/repos/{repo}", timeout=4.0)
        def _gh_readme():
            rd = _http_get_json(f"https://api.github.com/repos/{repo}/readme", timeout=3.5)
            if rd.get("encoding") == "base64" and rd.get("content"):
                return base64.b64decode(rd["content"]).decode("utf-8", errors="ignore")[:3500]
            return ""
        def _gh_issues():
            iss = _http_get_json(f"https://api.github.com/repos/{repo}/issues?state=open&per_page=5", timeout=3.5)
            if isinstance(iss, list):
                return [{"number": it.get("number"), "title": it.get("title"), "url": it.get("html_url")} for it in iss[:5] if "pull_request" not in it]
            return []
        def _gh_rel():
            rel = _http_get_json(f"https://api.github.com/repos/{repo}/releases/latest", timeout=3.0)
            if isinstance(rel, dict) and rel.get("tag_name"):
                return {"tag": rel.get("tag_name"), "name": rel.get("name"), "url": rel.get("html_url")}
            return None
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                f_meta = pool.submit(_gh_meta)
                f_rd = pool.submit(_gh_readme)
                f_iss = pool.submit(_gh_issues)
                f_rel = pool.submit(_gh_rel)
                meta = f_meta.result(timeout=4.5)
                try: readme_txt = f_rd.result(timeout=4.0)
                except Exception: readme_txt = ""
                try: issues = f_iss.result(timeout=4.0)
                except Exception: issues = []
                try: latest_rel = f_rel.result(timeout=3.5)
                except Exception: latest_rel = None
            out_items = [{
                "title": f"{meta.get('full_name', repo)} (★ {meta.get('stargazers_count', 0)})",
                "url": meta.get("html_url") or f"https://github.com/{repo}",
                "snippet": f"{meta.get('language') or 'multi'} · forks {meta.get('forks_count', 0)} · open issues {meta.get('open_issues_count', 0)} · {meta.get('description') or ''}",
                "source": "Open Code",
            }]
            return {"ok": True, "repo": repo, "results": out_items, "latestRelease": latest_rel, "issues": issues, "readme": readme_txt}
        except Exception as exc:
            return {"ok": False, "repo": repo, "results": [], "error": str(exc)}
    if not q:
        return {"ok": True, "query": "", "results": []}
    try:
        d = _http_get_json(f"https://api.github.com/search/repositories?q={quote(q)}&sort=stars&per_page=5", timeout=4.0)
        results = [{
            "title": r.get("full_name") or "",
            "url": r.get("html_url") or "",
            "snippet": f"{r.get('language') or 'multi'} · ★ {r.get('stargazers_count', 0)} · {r.get('description') or 'Repository'}",
            "source": "Open Code",
        } for r in (d.get("items") or [])[:5] if r.get("html_url")]
        if results:
            BRAIN_DB.upsert_web_cache(results, default_ttl_s=86400)
        return {"ok": True, "query": q, "results": results}
    except Exception as exc:
        return {"ok": False, "query": q, "results": [], "error": str(exc)}


def live_hf_search_or_inspect(q: str = "", repo: str = "", kind: str = "models") -> dict:
    repo = str(repo or "").strip().strip("/")
    q = str(q or "").strip()
    kind_norm = "datasets" if str(kind or "").lower().startswith("data") else "models"
    if repo and re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", repo):
        def _hf_meta():
            return _http_get_json(f"https://huggingface.co/api/{kind_norm}/{repo}", timeout=4.0)
        def _hf_cfg():
            if kind_norm != "models":
                return None
            return _http_get_json(f"https://huggingface.co/{repo}/resolve/main/config.json", timeout=3.0)
        def _hf_readme():
            base_path = f"datasets/{repo}" if kind_norm == "datasets" else repo
            with urlopen(Request(f"https://huggingface.co/{base_path}/resolve/main/README.md", headers={"User-Agent": f"ConstructU/{VERSION}"}), timeout=3.5) as r:
                return r.read(12_000).decode("utf-8", errors="ignore")[:3500]
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
                f_meta = pool.submit(_hf_meta)
                f_cfg = pool.submit(_hf_cfg)
                f_rd = pool.submit(_hf_readme)
                meta = f_meta.result(timeout=4.5)
                try: cfg = f_cfg.result(timeout=3.5)
                except Exception: cfg = None
                try: readme = f_rd.result(timeout=4.0)
                except Exception: readme = ""
            item = {
                "title": f"{repo} ({meta.get('pipeline_tag') or kind_norm})",
                "url": f"https://huggingface.co/{'datasets/' if kind_norm == 'datasets' else ''}{repo}",
                "snippet": f"downloads={meta.get('downloads', 0)} · likes={meta.get('likes', 0)} · tags={','.join((meta.get('tags') or [])[:6])}",
                "source": "Model Hub",
            }
            return {"ok": True, "repo": repo, "kind": kind_norm, "results": [item], "config": cfg, "readme": readme}
        except Exception as exc:
            return {"ok": False, "repo": repo, "results": [], "error": str(exc)}
    if not q:
        return {"ok": True, "query": "", "results": []}
    results: list[dict] = []
    try:
        rows = _http_get_json(f"https://huggingface.co/api/models?search={quote(q)}&sort=downloads&direction=-1&limit=5", timeout=4.0)
        if isinstance(rows, list):
            for m in rows[:5]:
                mid = m.get("id") or m.get("modelId")
                if mid:
                    results.append({
                        "title": mid,
                        "url": f"https://huggingface.co/{mid}",
                        "snippet": f"model · downloads={m.get('downloads', 0)} · likes={m.get('likes', 0)} · {m.get('pipeline_tag') or 'llm'}",
                        "source": "Model Hub",
                    })
        if re.search(r"\b(dataset|benchmark|eval|corpus|csv|parquet)\b", q, re.I):
            ds = _http_get_json(f"https://huggingface.co/api/datasets?search={quote(q)}&sort=downloads&direction=-1&limit=3", timeout=3.5)
            if isinstance(ds, list):
                for d in ds[:3]:
                    did = d.get("id")
                    if did:
                        results.append({
                            "title": f"[Dataset] {did}",
                            "url": f"https://huggingface.co/datasets/{did}",
                            "snippet": f"dataset · downloads={d.get('downloads', 0)} · likes={d.get('likes', 0)}",
                            "source": "Model Hub",
                        })
        if results:
            BRAIN_DB.upsert_web_cache(results, default_ttl_s=86400)
        return {"ok": True, "query": q, "results": results}
    except Exception as exc:
        return {"ok": False, "query": q, "results": [], "error": str(exc)}


def live_kaggle_search(q: str = "") -> dict:
    q = str(q or "").strip()
    if not q:
        return {"ok": True, "query": "", "results": []}
    results: list[dict] = []
    hdrs: dict[str, str] = {}
    ku = os.environ.get("KAGGLE_USERNAME", "").strip()
    kk = os.environ.get("KAGGLE_KEY", "").strip()
    if ku and kk:
        hdrs["Authorization"] = "Basic " + base64.b64encode(f"{ku}:{kk}".encode("utf-8")).decode("ascii")
    for kind, ep, prefix in (
        ("competition", f"https://www.kaggle.com/api/v1/competitions/list?search={quote(q)}", "https://www.kaggle.com/competitions/"),
        ("dataset", f"https://www.kaggle.com/api/v1/datasets/list?search={quote(q)}&sortBy=hottest", "https://www.kaggle.com/datasets/"),
    ):
        try:
            rows = _http_get_json(ep, timeout=3.5, headers=hdrs)
            if isinstance(rows, list):
                for r in rows[:4]:
                    ref = str(r.get("ref") or r.get("url") or "").strip()
                    title = str(r.get("title") or ref).strip()
                    if not title:
                        continue
                    url = ref if ref.startswith("http") else (prefix + ref.lstrip("/"))
                    if kind == "competition":
                        snip = f"Competition · reward={r.get('reward') or 'Knowledge'} · metric={r.get('evaluationMetric') or 'N/A'} · teams={r.get('teamCount', 0)}"
                    else:
                        snip = f"Dataset · votes={r.get('voteCount', 0)} · downloads={r.get('downloadCount', 0)} · usability={r.get('usabilityRating', '')}"
                    results.append({"title": title, "url": url, "snippet": snip, "source": "ML Benchmarks"})
        except Exception:
            pass
    # Fallback cleanly to site:kaggle.com RSS search when Kaggle API rejects unauthenticated access
    if not results:
        try:
            rss_url = f"https://news.google.com/rss/search?q={quote('site:kaggle.com ' + q)}&hl=en-US&gl=US&ceid=US:en"
            with urlopen(Request(rss_url, headers={"User-Agent": f"Mozilla/5.0 ConstructU/{VERSION}"}), timeout=3.5) as r:
                xml_bytes = r.read(150_000)
            root = ET.fromstring(xml_bytes)
            for item in root.findall("./channel/item")[:5]:
                t = html.unescape((item.findtext("title") or "").strip())
                u = (item.findtext("link") or "").strip()
                if t and u:
                    results.append({"title": t, "url": u, "snippet": "Indexed competition/dataset reference", "source": "ML Benchmarks"})
        except Exception:
            pass
    if results:
        BRAIN_DB.upsert_web_cache(results, default_ttl_s=86400)
    return {"ok": True, "query": q, "results": results}


def _parse_arxiv_atom(xml_bytes: bytes) -> list[dict]:
    ns = {"a": "http://www.w3.org/2005/Atom"}
    root = ET.fromstring(xml_bytes)
    out = []
    for entry in root.findall("a:entry", ns)[:6]:
        title = re.sub(r"\s+", " ", (entry.findtext("a:title", "", ns) or "")).strip()
        summary = re.sub(r"\s+", " ", (entry.findtext("a:summary", "", ns) or "")).strip()
        aid = (entry.findtext("a:id", "", ns) or "").strip()
        pub = (entry.findtext("a:published", "", ns) or "")[:10]
        authors = [a.findtext("a:name", "", ns) for a in entry.findall("a:author", ns)][:4]
        if title and aid:
            out.append({
                "title": title,
                "url": aid,
                "snippet": f"{pub} · {', '.join(x for x in authors if x)} — {summary[:320]}",
                "body": summary[:2500],
                "source": "Preprints",
            })
    return out


def live_arxiv_search_or_read(q: str = "", arxiv_id: str = "") -> dict:
    aid = str(arxiv_id or "").strip()
    q = str(q or "").strip()
    if aid:
        url = f"https://export.arxiv.org/api/query?id_list={quote(aid)}"
    elif q:
        url = f"https://export.arxiv.org/api/query?search_query=all:{quote(q)}&start=0&max_results=5&sortBy=relevance"
    else:
        return {"ok": True, "query": "", "results": []}
    try:
        with urlopen(Request(url, headers={"User-Agent": f"ConstructU/{VERSION}"}), timeout=4.5) as r:
            xml_bytes = r.read(300_000)
        results = _parse_arxiv_atom(xml_bytes)
        if results:
            BRAIN_DB.upsert_web_cache(results, default_ttl_s=2592000)
        return {"ok": True, "query": q or aid, "results": results}
    except Exception as exc:
        return {"ok": False, "query": q or aid, "results": [], "error": str(exc)}


def _news_rss_url_for_query(q: str) -> str:
    norm = re.sub(r"\s+", " ", str(q or "")).strip().lower()
    clean = re.sub(r"[^a-z0-9\s]", " ", norm)
    toks = [t for t in clean.split() if t]
    generic_words = {
        "top", "latest", "breaking", "today", "todays", "current", "daily", "main", "major",
        "live", "news", "headline", "headlines", "story", "stories", "update", "updates",
        "u", "s", "us", "usa", "america", "american", "national", "world", "global",
        "international", "tech", "technology", "ai", "business", "economy", "finance",
        "market", "markets", "sports", "sport", "science", "health", "entertainment",
        "in", "the", "of", "for", "and", "whats", "what", "is", "happening", "right", "now",
    }
    has_news_word = any(t in ("news", "headline", "headlines", "stories", "happening") for t in toks)
    is_generic_headline_req = has_news_word and all(t in generic_words for t in toks)
    if is_generic_headline_req or not norm:
        tset = set(toks)
        if tset & {"u", "us", "usa", "america", "american", "national"} or re.search(r"\bu\.?\s*s\.?\b", norm):
            return "https://news.google.com/rss/headlines/section/topic/NATION?hl=en-US&gl=US&ceid=US:en"
        if tset & {"world", "global", "international"}:
            return "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en"
        if tset & {"tech", "technology", "ai"}:
            return "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en"
        if tset & {"business", "economy", "finance", "market", "markets"}:
            return "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en"
        if tset & {"sports", "sport"}:
            return "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en"
        if "science" in tset:
            return "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=en-US&gl=US&ceid=US:en"
        if "health" in tset:
            return "https://news.google.com/rss/headlines/section/topic/HEALTH?hl=en-US&gl=US&ceid=US:en"
        return "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en"
    return f"https://news.google.com/rss/search?q={quote(q)}&hl=en-US&gl=US&ceid=US:en"


def _live_news_rss(q: str) -> list[dict]:
    rss_url = _news_rss_url_for_query(q)
    fallback_url = "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en"
    xml_bytes = b""
    for url in (rss_url, fallback_url):
        try:
            with urlopen(Request(url, headers={"User-Agent": f"Mozilla/5.0 ConstructU/{VERSION}"}), timeout=4.5) as r:
                xml_bytes = r.read(1_000_000)
            root = ET.fromstring(xml_bytes)
            break
        except Exception:
            root = None
    if root is None:
        return []
    out = []
    for item in root.findall("./channel/item")[:6]:
        title = html.unescape((item.findtext("title") or "").strip())
        link = (item.findtext("link") or "").strip()
        pub = (item.findtext("pubDate") or "").strip()
        src_el = item.find("source")
        src_name = html.unescape((src_el.text or "").strip()) if src_el is not None else "Live News"
        if title and link:
            out.append({
                "title": title,
                "url": link,
                "snippet": f"{src_name} · {pub}" if pub else src_name,
                "source": "Live News",
            })
    return out


def live_web_search(query: str) -> dict:
    q = str(query or "").strip()
    if not q:
        return {"ok": True, "query": "", "intent": "general", "results": [], "sourcesCount": 0}
    intent = _classify_search_intent(q)
    tasks = [("weather", lambda: ([_live_weather_lookup(q)] if _live_weather_lookup(q) else []))]
    tasks.append(("news", lambda: _live_news_rss(q)))
    if intent in ("code", "ml-research", "datasets"):
        tasks.append(("github", lambda: live_github_search_or_inspect(q).get("results", [])[:3]))
    if intent in ("ml-research", "datasets"):
        tasks.append(("hf", lambda: live_hf_search_or_inspect(q).get("results", [])[:3]))
        tasks.append(("arxiv", lambda: live_arxiv_search_or_read(q).get("results", [])[:3]))
    if intent == "datasets":
        tasks.append(("kaggle", lambda: live_kaggle_search(q).get("results", [])[:3]))

    results: list[dict] = []
    seen_urls: set[str] = set()
    sources_ok = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(tasks)) as pool:
        futs = {pool.submit(fn): name for name, fn in tasks}
        done, _ = concurrent.futures.wait(futs.keys(), timeout=4.2)
        for f in done:
            try:
                rows = f.result() or []
                if rows:
                    sources_ok += 1
                for r in rows:
                    u = str(r.get("url") or "").strip()
                    if u and u not in seen_urls:
                        seen_urls.add(u)
                        results.append(r)
            except Exception:
                pass
    if results:
        BRAIN_DB.upsert_web_cache(results, default_ttl_s=0)
    return {
        "ok": bool(results) or sources_ok > 0,
        "query": q,
        "intent": intent,
        "results": results[:12],
        "sourcesCount": sources_ok,
    }


def trinity_federated_search(query: str, limit: int = 6) -> dict:
    q = str(query or "").strip()
    local_res = BRAIN_DB.search_trinity(q, limit=limit)
    live_res = live_web_search(q)
    intent = live_res.get("intent", "general")
    opt_res = None
    if intent in ("ml-research", "datasets") or re.search(
        r"\b(theorem|lemma|equation|manifold|invariant|protein|gene|enzyme|molecule|reaction|proof|century|dynasty|who wrote|which of the following|answer choices)\b",
        q,
        re.I,
    ):
        try:
            opt_res = OPTION_RAG.search(q, allow_se=True, max_chars=1750, soft_deadline_s=1.1, hard_deadline_s=1.8)
        except Exception:
            opt_res = None
    fused: dict[str, dict] = {}
    for rank, h in enumerate(local_res.get("hits") or []):
        key = str(h.get("url") or f"{h.get('kind')}:{h.get('id')}")
        fused[key] = {**h, "rrf": 1.25 / (60.0 + rank + 1.0)}
    for rank, r in enumerate(live_res.get("results") or []):
        key = str(r.get("url") or r.get("title"))
        score_add = 1.0 / (60.0 + rank + 1.0)
        if key in fused:
            fused[key]["rrf"] += score_add
        else:
            fused[key] = {
                "kind": "web", "id": key, "title": r.get("title"), "excerpt": r.get("snippet", ""),
                "url": r.get("url"), "source": r.get("source", "Live Web"), "freshness": "LIVE", "rrf": score_add,
            }
    if opt_res and opt_res.get("passages"):
        for rank, p in enumerate(opt_res["passages"][:6]):
            key = str(p.get("url") or p.get("title"))
            score_add = 1.15 / (60.0 + rank + 1.0)
            if key in fused:
                fused[key]["rrf"] += score_add
            else:
                fused[key] = {
                    "kind": "academic", "id": key, "title": p.get("title"), "excerpt": p.get("text", ""),
                    "url": p.get("url"), "source": p.get("source", "Research Abstracts"), "freshness": "LIVE", "rrf": score_add,
                }
    hits = sorted(fused.values(), key=lambda x: -x["rrf"])[:max(1, limit)]
    for h in hits:
        h["score"] = round(h["rrf"], 4)
    return {
        "ok": True, "query": q, "intent": intent,
        "tier": "STRONG" if hits else "MISS", "hits": hits,
        "localCount": len(local_res.get("hits") or []),
        "liveCount": len(live_res.get("results") or []),
        "optionRag": (
            {
                "confidence": opt_res.get("evidence_confidence"),
                "candidates": (opt_res.get("candidate_options") or [])[:5],
                "promptPack": opt_res.get("prompt_pack", ""),
                "latencyMs": opt_res.get("latency_ms", 0),
            }
            if opt_res
            else None
        ),
    }


def live_web_fetch(url: str) -> dict:
    clean_url = str(url or "").strip()
    allowed, reason = _is_public_http_url(clean_url)
    if not allowed:
        return {"ok": False, "url": clean_url, "error": reason}
    try:
        req = Request(clean_url, headers={"User-Agent": "Mozilla/5.0 ConstructU/1.29", "Accept": "text/html,text/plain;q=0.9,*/*;q=0.5"})
        with urlopen(req, timeout=5) as r:
            raw_bytes = r.read(200_000)
        raw = raw_bytes.decode("utf-8", errors="ignore")
        domain = (urlparse(clean_url).hostname or "").lower()
        title_m = re.search(r"<title[^>]*>(.*?)</title>", raw, re.I | re.S)
        title = html.unescape(re.sub(r"\s+", " ", title_m.group(1)).strip()) if title_m else clean_url

        # Strip script/style/noscript/svg before DOM extraction
        body_html = re.sub(r"<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw, flags=re.I | re.S)

        # Extract up to 8 deduplicated headings (h1-h3)
        headings: list[str] = []
        seen_h: set[str] = set()
        for hm in re.finditer(r"<h[1-3][^>]*>(.*?)</h[1-3]>", body_html, re.I | re.S):
            htxt = html.unescape(re.sub(r"<[^>]+>", " ", hm.group(1)))
            htxt = re.sub(r"\s+", " ", htxt).strip()
            if htxt and len(htxt) >= 3 and htxt.lower() not in seen_h:
                seen_h.add(htxt.lower())
                headings.append(htxt[:100])
                if len(headings) >= 8:
                    break

        # Extract up to 18 deduplicated public http/https clickable links
        links: list[dict] = []
        seen_urls: set[str] = set()
        for lm in re.finditer(r'<a\s[^>]*?href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', body_html, re.I | re.S):
            href_raw = html.unescape(lm.group(1)).strip()
            if not href_raw or href_raw.startswith(("#", "javascript:", "mailto:", "tel:")):
                continue
            abs_url = urljoin(clean_url, href_raw)
            if not abs_url.startswith(("http://", "https://")):
                continue
            norm_u = abs_url.split("#", 1)[0]
            if norm_u in seen_urls:
                continue
            ok_u, _ = _is_public_http_url(norm_u)
            if not ok_u:
                continue
            label = html.unescape(re.sub(r"<[^>]+>", " ", lm.group(2)))
            label = re.sub(r"\s+", " ", label).strip()
            if not label or len(label) < 2:
                continue
            seen_urls.add(norm_u)
            links.append({"id": len(links) + 1, "text": label[:72], "url": norm_u})
            if len(links) >= 18:
                break

        # Preserve paragraph breaks for clean viewport scrolling & find highlights
        para_html = re.sub(r"</?(?:p|div|li|tr|h[1-6]|section|article|header|footer|br)\b[^>]*>", "\n", body_html, flags=re.I)
        cleaned = re.sub(r"<[^>]+>", " ", para_html)
        cleaned = html.unescape(cleaned)
        lines = [re.sub(r"[ \t\r\f\v]+", " ", ln).strip() for ln in cleaned.split("\n")]
        cleaned_text = "\n".join(ln for ln in lines if ln)[:10_000]
        return {
            "ok": True,
            "url": clean_url,
            "domain": domain,
            "title": title[:200],
            "headings": headings,
            "links": links,
            "text": cleaned_text,
            "totalChars": len(cleaned_text),
            "bytes": len(raw_bytes),
        }
    except Exception as exc:
        return {"ok": False, "url": clean_url, "error": str(exc)}


def main() -> None:
    if "--self-test" in sys.argv:
        raise SystemExit(_self_test())
    anchor = _anchor_knowledge_blueprint()
    if anchor.get("anchored"):
        print(f"Knowledge Merkle Root anchored: {anchor['globalMerkleRoot'][:16]}… (new={anchor.get('newlyAdded')})")
    HEARTBEAT_DAEMON.start()
    print(f"Construct U Runner Bridge v{VERSION} listening on http://{HOST}:{PORT}")
    print("Toolchains:", detect_toolchains())
    server = ThreadingHTTPServer((HOST, PORT), BridgeHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down bridge.")
    finally:
        HEARTBEAT_DAEMON.stop()
        server.server_close()


if __name__ == "__main__":
    main()
