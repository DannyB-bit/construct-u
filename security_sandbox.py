#!/usr/bin/env python3
"""Fail-closed optional integrations: pydantic/monty sandbox & google/osv-scanner."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import shutil
import subprocess
import time
from pathlib import Path


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="replace")).hexdigest()


def detect_monty() -> dict:
    has_py = importlib.util.find_spec("pydantic_monty") is not None
    cli = shutil.which("monty")
    return {
        "ok": True,
        "installed": has_py or bool(cli),
        "backend": "pydantic_monty" if has_py else ("cli" if cli else None),
        "cliPath": cli,
        "repo": "https://github.com/pydantic/monty",
        "install": "pip install pydantic-monty",
        "altInstall": "npm install @pydantic/monty  |  cargo add monty",
        "mode": "deny-by-default Rust bytecode VM (no host fs/env/network)",
    }


def run_monty_sandbox(code: str, inputs: dict | None = None) -> dict:
    src = str(code or "")
    if not src.strip():
        return {"ok": False, "exitCode": 2, "error": "Empty Python code."}
    status = detect_monty()
    if not status["installed"]:
        return {
            "ok": False, "installed": False, "exitCode": 127,
            "error": "pydantic-monty is not installed on this host.",
            "install": status["install"], "sha256": _sha256(src),
        }
    t0 = time.perf_counter()
    if status["backend"] == "pydantic_monty":
        try:
            import pydantic_monty  # type: ignore[import-not-found]
            inp = inputs if isinstance(inputs, dict) else {}
            m = pydantic_monty.Monty(src, inputs=list(inp.keys()))
            out = m.run(inputs=inp) if inp else m.run()
            txt = json.dumps(out, default=str)
            return {
                "ok": True, "installed": True, "backend": "pydantic_monty", "exitCode": 0,
                "result": txt, "durationMs": round((time.perf_counter() - t0) * 1000, 2),
                "sha256": _sha256(src), "stdoutSha256": _sha256(txt),
            }
        except Exception as exc:
            err = str(exc)
            return {
                "ok": False, "installed": True, "backend": "pydantic_monty", "exitCode": 1,
                "error": err, "durationMs": round((time.perf_counter() - t0) * 1000, 2),
                "sha256": _sha256(src), "stdoutSha256": _sha256(err),
            }
    return {
        "ok": False, "installed": True, "backend": "cli", "exitCode": 1,
        "error": "CLI-only monty detected; install pydantic-monty for Python VM embedding.",
        "install": status["install"], "sha256": _sha256(src),
    }


def detect_osv_scanner() -> dict:
    path = shutil.which("osv-scanner")
    return {
        "ok": True,
        "installed": path is not None,
        "path": path,
        "repo": "https://github.com/google/osv-scanner",
        "install": "winget install Google.OSVScanner",
        "altInstall": "brew install osv-scanner  |  go install github.com/google/osv-scanner/cmd/osv-scanner@latest",
    }


def run_osv_scan(target_dir: str | Path | None = None) -> dict:
    status = detect_osv_scanner()
    target = str(Path(target_dir or Path.cwd()).expanduser().resolve())
    if not status["installed"]:
        return {
            "ok": False, "installed": False, "target": target, "exitCode": 127,
            "error": "osv-scanner is not installed on this host.",
            "install": status["install"], "vulns": [], "vulnCount": 0,
        }
    t0 = time.perf_counter()
    try:
        proc = subprocess.run(
            [status["path"], "scan", "--format", "json", target],
            capture_output=True, text=True, timeout=15, encoding="utf-8", errors="replace",
        )
        vulns = []
        if proc.stdout.strip().startswith("{"):
            parsed = json.loads(proc.stdout)
            for res in parsed.get("results", []):
                for pkg in res.get("packages", []):
                    for v in pkg.get("vulnerabilities", []):
                        vulns.append({"id": v.get("id"), "summary": v.get("summary", ""), "package": pkg.get("package", {}).get("name", ""), "source": res.get("source", {}).get("path", "")})
        return {
            "ok": proc.returncode in (0, 1), "installed": True, "target": target,
            "exitCode": proc.returncode, "vulnCount": len(vulns), "vulns": vulns[:50],
            "stderr": proc.stderr[:2000], "durationMs": round((time.perf_counter() - t0) * 1000),
            "sha256": _sha256(target + ":" + str(len(vulns))),
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "installed": True, "target": target, "exitCode": 124, "error": "osv-scanner timed out after 15s.", "vulns": [], "vulnCount": 0}


def _self_test() -> int:
    ms = detect_monty()
    assert ms["ok"] and "install" in ms and "installed" in ms
    osv = detect_osv_scanner()
    assert osv["ok"] and "install" in osv and "installed" in osv
    if not ms["installed"]:
        r = run_monty_sandbox("1 + 2")
        assert not r["ok"] and r["exitCode"] == 127 and r["installed"] is False
    if not osv["installed"]:
        s = run_osv_scan(".")
        assert not s["ok"] and s["exitCode"] == 127 and s["installed"] is False
    print(f"SECURITY_SANDBOX_SELF_TEST: PASS (monty={ms['installed']}, osv={osv['installed']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(_self_test())
