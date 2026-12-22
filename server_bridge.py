#!/usr/bin/env python3
"""Optional lightweight local compiler/runner bridge for Construct U Studio.
Binds strictly to 127.0.0.1:8766 with a 10s execution timeout and temp cleanup.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

HOST = "127.0.0.1"
PORT = 8766
TIMEOUT_SEC = 10
MAX_BODY = 512 * 1024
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
            return {
                "ok": False, "exitCode": 127, "stdout": "",
                "stderr": f"No local compiler/runtime found for '{lang}'.",
                "durationMs": 0, "lang": lang,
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
            }
        except subprocess.TimeoutExpired:
            return {
                "ok": False, "exitCode": 124, "stdout": "",
                "stderr": f"Execution timed out after {TIMEOUT_SEC}s.",
                "durationMs": TIMEOUT_SEC * 1000, "lang": lang,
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
            self._send(200, {"ok": True, "service": "construct-u-bridge", "toolchains": detect_toolchains()})
            return
        self._send(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        if self.path != "/run":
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
        filename = str(data.get("filename", f"main.{lang or 'txt'}"))
        code = str(data.get("code", ""))
        self._send(200, execute_code(lang, filename, code))

    def log_message(self, fmt: str, *args) -> None:
        sys.stdout.write(f"[bridge] {fmt % args}\n")


def _self_test() -> int:
    tc = detect_toolchains()
    print("DETECTED_TOOLCHAINS:", tc)
    assert isinstance(tc, dict) and "js" in tc and "rs" in tc
    if tc.get("js"):
        res = execute_code("js", "t.js", "console.log('bridge-ok:' + (2+3));")
        assert res["ok"] and "bridge-ok:5" in res["stdout"], res
        print("JS_EXEC_TEST: PASS ->", res["stdout"].strip())
    miss = execute_code("nonexistent_lang", "a.xyz", "x")
    assert not miss["ok"] and miss["exitCode"] == 127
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
