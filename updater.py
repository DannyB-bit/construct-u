#!/usr/bin/env python3
"""Construct U — Auto-Update Checker & Approval-Gated Updater (v1.21.0)."""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent


def _run(argv: list[str], timeout: int = 12, cwd: Path | None = None) -> tuple[int, str, str]:
    try:
        p = subprocess.run(argv, shell=False, cwd=str(cwd) if cwd else None, capture_output=True, text=True, timeout=timeout, encoding="utf-8", errors="replace")
        return p.returncode, p.stdout, p.stderr
    except FileNotFoundError:
        return 127, "", f"Not found: {argv[0]}"
    except subprocess.TimeoutExpired:
        return 124, "", f"Timed out after {timeout}s"


def check_construct_u(fetch_remote: bool = True) -> dict:
    if not (ROOT / ".git").exists():
        return {"id": "construct-u", "name": "Construct U Studio", "installed": True, "hasUpdate": False, "note": "Not a git checkout"}
    if fetch_remote:
        _run(["git", "fetch", "origin", "main", "--quiet"], timeout=10, cwd=ROOT)
    rc_h, local_h, _ = _run(["git", "rev-parse", "--short", "HEAD"], timeout=4, cwd=ROOT)
    rc_r, remote_h, _ = _run(["git", "rev-parse", "--short", "origin/main"], timeout=4, cwd=ROOT)
    rc_c, behind_s, _ = _run(["git", "rev-list", "--count", "HEAD..origin/main"], timeout=4, cwd=ROOT)
    behind = int(behind_s.strip()) if rc_c == 0 and behind_s.strip().isdigit() else 0
    return {
        "id": "construct-u", "name": "Construct U Studio", "installed": True,
        "current": local_h.strip() if rc_h == 0 else "unknown",
        "latest": remote_h.strip() if rc_r == 0 else "unknown",
        "behindCount": behind, "hasUpdate": behind > 0,
        "note": f"{behind} commit(s) behind origin/main" if behind > 0 else "Up to date with origin/main",
        "command": "git pull --ff-only origin main",
    }


def _find_rustup() -> str | None:
    p = shutil.which("rustup")
    if p:
        return p
    if os.name == "nt":
        cand = Path.home() / ".cargo" / "bin" / "rustup.exe"
        if cand.is_file():
            return str(cand)
    return None


def _check_rust(fast: bool) -> dict:
    rp = _find_rustup()
    if not rp:
        return {"id": "rs", "name": "Rust (rustup)", "installed": False, "hasUpdate": False, "note": "Not installed"}
    if fast:
        rc, out, _ = _run([rp, "--version"], timeout=4)
        return {"id": "rs", "name": "Rust (rustup)", "installed": rc == 0, "current": out.strip(), "hasUpdate": False, "note": "Installed (click Check Now for remote check)", "command": "rustup update"}
    rc, out, err = _run([rp, "check"], timeout=12)
    has_upd = "update available" in (out + err).lower()
    return {
        "id": "rs", "name": "Rust (rustup)", "installed": True, "hasUpdate": has_upd,
        "note": (out.strip().splitlines() or ["Checked"])[0][:140], "command": "rustup update",
    }


def _check_ts_npm(fast: bool) -> dict:
    tsc = shutil.which("tsc")
    if not tsc:
        return {"id": "ts", "name": "TypeScript / LSP (npm)", "installed": False, "hasUpdate": False, "note": "tsc not installed", "command": "npm install -g typescript typescript-language-server"}
    rc_v, cur_v, _ = _run(["cmd", "/c", "tsc", "--version"] if os.name == "nt" else ["tsc", "--version"], timeout=5)
    cur_str = cur_v.strip()
    if fast:
        return {"id": "ts", "name": "TypeScript / LSP (npm)", "installed": True, "current": cur_str, "hasUpdate": False, "note": "Ready (click Check Now for npm check)", "command": "npm update -g typescript typescript-language-server"}
    # Fast direct npm registry check (<1s) instead of slow `npm outdated -g` subprocess (~21s)
    m = re.search(r"(\d+\.\d+\.\d+)", cur_str)
    cur_sem = m.group(1) if m else ""
    try:
        req = Request("https://registry.npmjs.org/typescript/latest", headers={"User-Agent": "ConstructU-Updater/1.21.0"})
        with urlopen(req, timeout=4.0) as resp:
            latest = str(json.loads(resp.read().decode("utf-8")).get("version", "")).strip()
        has_upd = bool(cur_sem and latest and cur_sem != latest)
        return {
            "id": "ts", "name": "TypeScript / LSP (npm)", "installed": True,
            "current": cur_str, "latest": latest, "hasUpdate": has_upd,
            "note": f"Update available: {cur_sem} -> {latest}" if has_upd else f"Up to date ({latest or cur_str})",
            "command": "npm update -g typescript typescript-language-server",
        }
    except Exception as exc:
        return {
            "id": "ts", "name": "TypeScript / LSP (npm)", "installed": True,
            "current": cur_str, "hasUpdate": False, "note": f"Registry check skipped ({type(exc).__name__})",
            "command": "npm update -g typescript typescript-language-server",
        }


def _check_cpp() -> dict:
    gpp = shutil.which("g++") or shutil.which("clang++")
    if not gpp:
        return {"id": "cpp", "name": "C / C++ (g++)", "installed": False, "hasUpdate": False, "note": "Not installed"}
    _, out, _ = _run([gpp, "--version"], timeout=4)
    return {"id": "cpp", "name": "C / C++ (g++)", "installed": True, "current": (out.splitlines() or [""])[0][:80], "hasUpdate": False, "note": "Managed via winget/brew/apt", "command": "winget upgrade --id BrechtSanders.WinLibs.POSIX.UCRT"}


def check_all(fast: bool = False) -> dict:
    if fast:
        items = [check_construct_u(fetch_remote=False), _check_rust(True), _check_ts_npm(True), _check_cpp()]
    else:
        with ThreadPoolExecutor(max_workers=3) as pool:
            f_git = pool.submit(check_construct_u, True)
            f_rs = pool.submit(_check_rust, False)
            f_ts = pool.submit(_check_ts_npm, False)
            items = [f_git.result(), f_rs.result(), f_ts.result(), _check_cpp()]
    updates_avail = sum(1 for i in items if i.get("hasUpdate"))
    return {"ok": True, "fast": fast, "updatesAvailable": updates_avail, "items": items, "checkedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}


def apply_update(target_id: str, approved: bool = False) -> dict:
    tid = str(target_id or "").strip().lower()
    allowed = {"construct-u", "rs", "ts"}
    if tid not in allowed:
        return {"ok": False, "exitCode": 404, "error": f"Unknown update target '{tid}'. Allowed: {sorted(allowed)}"}
    if approved is not True:
        return {"ok": False, "exitCode": 403, "needsApproval": True, "id": tid, "error": "Explicit approval (approved=true) is required to apply updates."}
    t0 = time.perf_counter()
    if tid == "construct-u":
        rc, out, err = _run(["git", "pull", "--ff-only", "origin", "main"], timeout=30, cwd=ROOT)
    elif tid == "rs":
        rp = _find_rustup()
        if not rp:
            return {"ok": False, "exitCode": 127, "error": "rustup not installed."}
        rc, out, err = _run([rp, "update"], timeout=120)
    else:
        argv = ["cmd", "/c", "npm", "update", "-g", "typescript", "typescript-language-server"] if os.name == "nt" else ["npm", "update", "-g", "typescript", "typescript-language-server"]
        rc, out, err = _run(argv, timeout=60)
    return {
        "ok": rc == 0, "id": tid, "exitCode": rc, "stdout": out[:6000], "stderr": err[:6000],
        "durationMs": round((time.perf_counter() - t0) * 1000),
    }


def _self_test() -> int:
    res = check_all(fast=True)
    assert res["ok"] and len(res["items"]) == 4 and res["items"][0]["id"] == "construct-u", res
    denied = apply_update("construct-u", approved=False)
    assert not denied["ok"] and denied["exitCode"] == 403 and denied["needsApproval"] is True, denied
    bad = apply_update("rm -rf /", approved=True)
    assert not bad["ok"] and bad["exitCode"] == 404, bad
    print(f"UPDATER_SELF_TEST: PASS (items={len(res['items'])}, updates={res['updatesAvailable']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(_self_test())
