#!/usr/bin/env python3
"""Optional lightweight local compiler/runner bridge for Construct U Studio.
Binds strictly to 127.0.0.1:8766 with a 10s execution timeout and temp cleanup.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

HOST = "127.0.0.1"
PORT = 8766
VERSION = "1.3.0"
TIMEOUT_SEC = 10
MAX_BODY = 512 * 1024
MAX_STATE_FILE = 256 * 1024
ALLOWED_ORIGINS = {"http://127.0.0.1:8765", "http://localhost:8765", "null"}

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
                    timeout=TIMEOUT_SEC, encoding="utf-8", errors="replace",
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
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._send(200, {"ok": True})

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send(200, {"ok": True, "service": "construct-u-bridge", "version": VERSION, "toolchains": detect_toolchains()})
            return
        if self.path == "/state":
            self._send(200, build_state())
            return
        self._send(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        if self.path not in ("/run", "/verify", "/diagnostics"):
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
        lang = str(data.get("lang", "")).strip().lower()
        if self.path == "/diagnostics":
            stderr = str(data.get("stderr", ""))
            self._send(200, {"ok": True, "lang": lang, "diagnostics": parse_diagnostics(lang, stderr)})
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
    print("DIAGNOSTICS_AND_STATE_TEST: PASS ->", len(st["files"]), "files")
    print("BRIDGE_SELF_TEST: PASS")
    return 0


def main() -> None:
    if "--self-test" in sys.argv:
        raise SystemExit(_self_test())
    print(f"Construct U Runner Bridge listening on http://{HOST}:{PORT}")
    print("Toolchains:", detect_toolchains())
    server = HTTPServer((HOST, PORT), BridgeHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down bridge.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
