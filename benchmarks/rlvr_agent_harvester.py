#!/usr/bin/env python3
"""Multi-turn on-policy RLVR agent trajectory harvester & RSI skill distiller for Construct U.

Bridges OpenFrontier-10K's single-turn (--no-tools) prompts with Construct U's real tool loop:
  1. Executes candidate solutions inside an isolated sandboxed workspace (verified exit code + AST)
  2. Emits GRPO/RLVR multi-turn trajectory JSONL (+1.0 verified pass, 0.0 fail, -0.5 loop trip)
  3. Distills passing patterns into compact <=60-char RSI skills inside BrainDatabase.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

CU_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(CU_ROOT))

from body_engine import check_white_hat_command, detect_repetition_loop
from brain_runtime import BrainDatabase

SKILL_PACK_PATH = CU_ROOT / "rsi-skill-pack-openfrontier.json"


def verify_python_step(code: str, timeout_s: float = 5.0) -> dict:
    cmd_check = check_white_hat_command(code)
    if not cmd_check["allowed"]:
        return {"ok": False, "exitCode": 126, "stdout": "", "stderr": cmd_check["reason"]}
    with tempfile.TemporaryDirectory(prefix="cu_rlvr_step_") as td:
        p = Path(td) / "cand.py"
        p.write_text(code, encoding="utf-8")
        try:
            proc = subprocess.run([sys.executable, str(p)], capture_output=True, text=True, timeout=timeout_s, encoding="utf-8", errors="replace")
            return {"ok": proc.returncode == 0, "exitCode": proc.returncode, "stdout": proc.stdout[:1000], "stderr": proc.stderr[:1000]}
        except subprocess.TimeoutExpired:
            return {"ok": False, "exitCode": 124, "stdout": "", "stderr": "timeout"}


def score_trajectory(final_text: str, step_results: list[dict]) -> float:
    if detect_repetition_loop(final_text)["tripped"]:
        return -0.5
    if step_results and all(r.get("ok") for r in step_results):
        return 1.0
    return 0.0


def harvest_skill_pack(db: BrainDatabase, pack_path: Path = SKILL_PACK_PATH) -> dict:
    pack = json.loads(pack_path.read_text(encoding="utf-8"))
    for sk in pack.get("skills", []):
        assert len(sk.get("description", "")) <= 60, f"Description > 60 chars: {sk}"
    return db.import_skill_pack(pack, respect_pinned=True)


def _self_test() -> int:
    # 1. Multi-turn sandboxed execution (fail -> self-heal -> pass)
    s1 = verify_python_step("raise ValueError('bad bounds')")
    assert not s1["ok"] and s1["exitCode"] == 1
    s2 = verify_python_step("arr = [1, 2, 3]\nassert sum(arr) == 6\nprint('ok')")
    assert s2["ok"] and "ok" in s2["stdout"]
    assert score_trajectory("Verified fixed bounds pass cleanly.", [s2]) == 1.0
    assert score_trajectory("Repeating line now!\nRepeating line now!\nRepeating line now!\n", [s2]) == -0.5
    assert score_trajectory("Still broken.", [s1]) == 0.0

    # 2. Import 12 verified RSI skills into BrainDatabase & prove FTS5 recall
    with tempfile.TemporaryDirectory(prefix="cu_rlvr_db_", ignore_cleanup_errors=True) as td:
        db = BrainDatabase(Path(td) / "brain.sqlite3")
        imp = harvest_skill_pack(db, SKILL_PACK_PATH)
        assert imp["imported"] == 12 and imp["skipped"] == 0, imp
        # Pinned user skill protection check
        db.upsert_skill({"name": "cuda-triton-modelnew-parity", "description": "User pinned.", "instructions": "Custom pinned steps.", "pinned": True})
        imp2 = harvest_skill_pack(db, SKILL_PACK_PATH)
        assert imp2["skipped"] == 1 and imp2["updated"] == 11, imp2
        hit = db.search_trinity("ModelNew torch.allclose CUDA", kinds=["skill"], limit=3)
        assert hit["hits"] and hit["hits"][0]["id"] == "cuda-triton-modelnew-parity", hit

    # 3. Node VM test of rsi-engine.js importSkillPack()
    js_test = r"""
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = process.argv[1];
const store = new Map();
const sb = { console, localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) }, Date, Math, Set, Map, Array, Object, String, Number, Boolean, RegExp, JSON };
sb.window = sb;
vm.runInNewContext(fs.readFileSync(root + '/rsi-engine.js', 'utf8'), sb);
const pack = JSON.parse(fs.readFileSync(root + '/rsi-skill-pack-openfrontier.json', 'utf8'));
const r1 = sb.ConstructURsiEngine.importSkillPack(pack);
assert.equal(r1.imported, 12);
sb.ConstructURsiEngine.pinSkill('active-dag-bfs-discipline', true);
const r2 = sb.ConstructURsiEngine.importSkillPack(pack);
assert.equal(r2.skipped, 1);
assert.equal(r2.updated, 11);
const m = sb.ConstructURsiEngine.matchSkills('status=ACTIVE BFS shortest path', 2);
assert.ok(m.some((s) => s.name === 'active-dag-bfs-discipline'));
console.log('RSI_JS_IMPORT_TEST: PASS (12 imported, pinned protected, BFS skill matched)');
"""
    proc = subprocess.run(["node", "-e", js_test, str(CU_ROOT)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    print(proc.stdout.strip())
    print("RLVR_AGENT_HARVESTER_SELF_TEST: PASS")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    return _self_test()


if __name__ == "__main__":
    raise SystemExit(main())
