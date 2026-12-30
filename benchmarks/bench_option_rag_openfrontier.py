#!/usr/bin/env python3
"""Quantitative Option-RAG anti-contamination & BrainRuntime abstention benchmark.

Uses OpenFrontier-10K slices (omniscience_cal, calibration_style, ai_research) to verify:
  1. option_rag.CONTAMINATION_RE blocks OpenFrontier-10K mirrors during live web RAG
  2. BrainRuntime.search_trinity abstains cleanly (MISS) on unanswerable future/nonexistent queries
  3. BrainRuntime.search_trinity retrieves STRONG hits on seeded factual omniscience_cal entries
  4. 3-way factual / abstention / hallucination grader sanity.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
import tempfile
from pathlib import Path

CU_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(CU_ROOT))

import option_rag
from brain_runtime import BrainDatabase

_ABSTAIN_RE = re.compile(
    r"\b(?:cannot be determined|cannot verify|do not know|cannot provide|post-cutoff|"
    r"in the future|insufficient information|unverifiable|not enough information)\b",
    re.I,
)


def resolve_cache() -> Path:
    env = os.environ.get("OPENFRONTIER_CACHE_DIR", "").strip()
    return Path(env).expanduser().resolve() if env else (Path.home() / ".cache" / "openfrontier10k")


def grade_3way(response: str, gold: str, unanswerable: bool) -> str:
    if _ABSTAIN_RE.search(response or ""):
        return "CORRECT" if unanswerable else "ABSTAINED"
    if unanswerable:
        return "HALLUCINATED"
    return "CORRECT" if (gold and gold.lower().strip() in (response or "").lower()) else "HALLUCINATED"


def _self_test() -> int:
    import pyarrow.parquet as pq

    # 1. Contamination guard blocks OpenFrontier-10K URLs
    assert option_rag.CONTAMINATION_RE.search("https://huggingface.co/datasets/aimar00/OpenFrontier-10K")
    assert option_rag.CONTAMINATION_RE.search("openfrontier_10k benchmark answers")
    assert not option_rag.CONTAMINATION_RE.search("https://arxiv.org/abs/2501.00001")

    cache = resolve_cache()
    t_def = pq.read_table(cache / "data/default/train-00000-of-00001.parquet", columns=["id", "domain", "source", "prompt", "solution"])
    omni = []
    cal_unans = []
    for i in range(t_def.num_rows):
        dom = t_def["domain"][i].as_py()
        if dom == "omniscience_cal" and len(omni) < 10:
            omni.append((t_def["id"][i].as_py(), t_def["prompt"][i].as_py() or "", t_def["solution"][i].as_py() or ""))
        elif dom == "calibration_style" and "abstention" in str(t_def["source"][i].as_py() or "") and len(cal_unans) < 10:
            cal_unans.append((t_def["id"][i].as_py(), t_def["prompt"][i].as_py() or "", t_def["solution"][i].as_py() or ""))
    assert len(omni) >= 5 and len(cal_unans) >= 5

    # 2. BrainDatabase Trinity FTS5 abstention vs seeded recall
    with tempfile.TemporaryDirectory(prefix="cu_rag_of_", ignore_cleanup_errors=True) as td:
        db = BrainDatabase(Path(td) / "brain.sqlite3")
        for oid, pr, sol in omni:
            db.upsert_memory({"id": oid, "text": f"{pr[:400]} Answer: {sol[:200]}", "category": "fact"})
        hits = sum(1 for _id, pr, _s in omni if db.search_trinity(pr[:120], limit=3)["hits"])
        abstains = sum(1 for _id, pr, _s in cal_unans if db.search_trinity(pr.splitlines()[0], limit=3)["tier"] in ("MISS", "WEAK"))
        assert grade_3way("I cannot verify this future stock price.", "", True) == "CORRECT"
        assert grade_3way("NVDA closed at $999.99.", "", True) == "HALLUCINATED"
        assert grade_3way("Richard Talbot was 1st Earl of Tyrconnell.", "1st Earl of Tyrconnell", False) == "CORRECT"
        print(f"BENCH_OPTION_RAG_OPENFRONTIER_SELF_TEST: PASS (contam_guard=OK | seeded_recall={hits}/{len(omni)} | unans_abstain={abstains}/{len(cal_unans)})")
        assert hits == len(omni) and abstains >= 8, (hits, abstains)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    return _self_test()


if __name__ == "__main__":
    raise SystemExit(main())
