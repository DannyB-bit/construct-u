#!/usr/bin/env python3
"""Construct U v1.25.0 — Unified SQLite FTS5 Brain, Background Heartbeat Daemon,
Workspace-Sandboxed Arms & Legs, and Active FEQ Resurrection (stdlib only).
"""
from __future__ import annotations

import difflib
import hashlib
import json
import math
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

from body_engine import (
    BodyStore,
    ImmuneSystemBackend,
    _char_grams,
    _noise_sieve,
    _now_iso,
    _sha256_text,
    _tokenize,
    scan_and_redact_secrets,
)

SKIP_DIRS = frozenset({
    ".git", "node_modules", "__pycache__", ".venv", "venv", "target", "dist", ".cache",
})
BLOCKED_NAME_PATTERNS = (
    re.compile(r"(?i)^\.env(?:\.|$)"),
    re.compile(r"(?i)^id_(?:rsa|ed25519|ecdsa|dsa)"),
    re.compile(r"(?i)\.(?:pem|key|p12|pfx|keystore)$"),
    re.compile(r"(?i)^credentials\.json$"),
)


def _fnv1a_32(text: str, seed: int) -> int:
    h = seed & 0xFFFFFFFF
    for ch in text:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def project_h64_u64(text: str) -> tuple[int, int]:
    """Return two 32-bit unsigned ints (lo, hi) representing a 64-bit H64 sign hypercube."""
    toks = _tokenize(text)
    acc = [0] * 64
    for tok in toks:
        h1 = _fnv1a_32(tok, 0x811C9DC5)
        h2 = _fnv1a_32(tok, 0x9E3779B1)
        for i in range(32):
            acc[i] += 1 if ((h1 >> i) & 1) else -1
            acc[i + 32] += 1 if ((h2 >> i) & 1) else -1
    step = 1
    while step < 64:
        for i in range(0, 64, step * 2):
            for j in range(i, i + step):
                u, v = acc[j], acc[j + step]
                acc[j] = u + v
                acc[j + step] = u - v
        step <<= 1
    lo = 0
    hi = 0
    for i in range(32):
        if acc[i] >= 0:
            lo |= (1 << i)
        if acc[i + 32] >= 0:
            hi |= (1 << i)
    return lo & 0xFFFFFFFF, hi & 0xFFFFFFFF


def h64_resonance(a: tuple[int, int], b: tuple[int, int]) -> float:
    dist = bin(a[0] ^ b[0]).count("1") + bin(a[1] ^ b[1]).count("1")
    return max(0.0, math.cos((math.pi * dist) / 64.0))


class BrainDatabase:
    """Unified SQLite FTS5 + H64 persistent brain surviving browser clears & scaling to whole libraries."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path.resolve()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._fts_enabled = False
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS chats (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    eval_summary TEXT DEFAULT '',
                    top_topics TEXT DEFAULT '[]',
                    messages_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS memories (
                    id TEXT PRIMARY KEY,
                    category TEXT NOT NULL,
                    text TEXT NOT NULL,
                    source_chat_id TEXT DEFAULT '',
                    source_title TEXT DEFAULT '',
                    hits INTEGER DEFAULT 1,
                    h64_lo INTEGER DEFAULT 0,
                    h64_hi INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS skills (
                    name TEXT PRIMARY KEY,
                    description TEXT NOT NULL,
                    instructions TEXT NOT NULL,
                    tags_json TEXT DEFAULT '[]',
                    source TEXT DEFAULT 'rsi',
                    pinned INTEGER DEFAULT 0,
                    use_count INTEGER DEFAULT 0,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS library_chunks (
                    chunk_id TEXT PRIMARY KEY,
                    doc_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    chunk_idx INTEGER NOT NULL,
                    text TEXT NOT NULL,
                    h64_lo INTEGER DEFAULT 0,
                    h64_hi INTEGER DEFAULT 0
                );
                """
            )
            try:
                conn.execute(
                    "CREATE VIRTUAL TABLE IF NOT EXISTS brain_fts "
                    "USING fts5(kind UNINDEXED, ref_id UNINDEXED, title, body, tokenize='unicode61')"
                )
                self._fts_enabled = True
            except sqlite3.OperationalError:
                self._fts_enabled = False

    def _fts_upsert(self, conn: sqlite3.Connection, kind: str, ref_id: str, title: str, body: str) -> None:
        if not self._fts_enabled:
            return
        conn.execute("DELETE FROM brain_fts WHERE kind = ? AND ref_id = ?", (kind, ref_id))
        conn.execute("INSERT INTO brain_fts(kind, ref_id, title, body) VALUES (?, ?, ?, ?)", (kind, ref_id, title, body))

    def _fts_delete(self, conn: sqlite3.Connection, kind: str, ref_id: str) -> None:
        if not self._fts_enabled:
            return
        conn.execute("DELETE FROM brain_fts WHERE kind = ? AND ref_id = ?", (kind, ref_id))

    # --- Chats ---
    def upsert_chat(self, chat: dict) -> dict:
        cid = str(chat.get("id") or "").strip()
        if not cid:
            return {"ok": False, "error": "chat id required"}
        title = str(chat.get("title") or "Untitled Chat")[:120]
        msgs = chat.get("messages") if isinstance(chat.get("messages"), list) else []
        now = _now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO chats(id, title, eval_summary, top_topics, messages_json, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET title=excluded.title, eval_summary=excluded.eval_summary, "
                "top_topics=excluded.top_topics, messages_json=excluded.messages_json, updated_at=excluded.updated_at",
                (
                    cid, title, str(chat.get("evalSummary") or ""),
                    json.dumps(chat.get("topTopics") or []),
                    json.dumps(msgs, ensure_ascii=False),
                    str(chat.get("createdAt") or now),
                    str(chat.get("updatedAt") or now),
                ),
            )
            user_txt = " ".join(str(m.get("content") or "") for m in msgs if isinstance(m, dict) and m.get("role") == "user")
            self._fts_upsert(conn, "chat", cid, title, user_txt[:4000])
        return {"ok": True, "id": cid}

    def list_chats(self, limit: int = 100) -> dict:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, eval_summary, top_topics, messages_json, created_at, updated_at "
                "FROM chats ORDER BY updated_at DESC LIMIT ?",
                (max(1, min(500, limit)),),
            ).fetchall()
        chats = []
        for r in rows:
            try:
                msgs = json.loads(r["messages_json"])
            except ValueError:
                msgs = []
            try:
                topics = json.loads(r["top_topics"])
            except ValueError:
                topics = []
            chats.append({
                "id": r["id"], "title": r["title"], "evalSummary": r["eval_summary"],
                "topTopics": topics, "messages": msgs,
                "createdAt": r["created_at"], "updatedAt": r["updated_at"],
            })
        return {"ok": True, "chats": chats, "count": len(chats), "fts5": self._fts_enabled}

    def delete_chat(self, cid: str) -> dict:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM chats WHERE id = ?", (cid,))
            self._fts_delete(conn, "chat", cid)
        return {"ok": True, "deletedId": cid}

    # --- Memories ---
    def upsert_memory(self, mem: dict) -> dict:
        raw_text = str(mem.get("text") or "").strip()
        if len(raw_text) < 4:
            return {"ok": False, "error": "memory text too short"}
        sec = scan_and_redact_secrets(raw_text)
        text = sec["redacted"][:300]
        mid = str(mem.get("id") or f"mem_{_sha256_text(text.lower())[:12]}")
        cat = str(mem.get("category") or "note")[:32]
        lo, hi = project_h64_u64(text)
        now = _now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO memories(id, category, text, source_chat_id, source_title, hits, h64_lo, h64_hi, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET text=excluded.text, category=excluded.category, hits=excluded.hits, h64_lo=excluded.h64_lo, h64_hi=excluded.h64_hi",
                (
                    mid, cat, text,
                    str(mem.get("sourceChatId") or ""),
                    str(mem.get("sourceTitle") or "Brain"),
                    int(mem.get("hits") or 1), lo, hi,
                    str(mem.get("createdAt") or now),
                ),
            )
            self._fts_upsert(conn, "memory", mid, cat, text)
        return {"ok": True, "id": mid, "redactedSecrets": sec["hasSecrets"], "text": text}

    def list_memories(self, limit: int = 200) -> dict:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, category, text, source_chat_id, source_title, hits, created_at "
                "FROM memories ORDER BY created_at DESC LIMIT ?",
                (max(1, min(1000, limit)),),
            ).fetchall()
        mems = [{
            "id": r["id"], "category": r["category"], "text": r["text"],
            "sourceChatId": r["source_chat_id"], "sourceTitle": r["source_title"],
            "hits": r["hits"], "createdAt": r["created_at"],
        } for r in rows]
        return {"ok": True, "memories": mems, "count": len(mems)}

    def delete_memory(self, mid: str) -> dict:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM memories WHERE id = ?", (mid,))
            self._fts_delete(conn, "memory", mid)
        return {"ok": True, "deletedId": mid}

    # --- RSI Skills ---
    def upsert_skill(self, sk: dict) -> dict:
        name = re.sub(r"[^a-z0-9\-]+", "-", str(sk.get("name") or "").lower()).strip("-")[:64]
        instr = str(sk.get("instructions") or "").strip()
        if not name or not instr:
            return {"ok": False, "error": "skill name and instructions required"}
        desc = str(sk.get("description") or instr.split("\n")[0])[:80]
        tags = sk.get("tags") if isinstance(sk.get("tags"), list) else []
        now = _now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO skills(name, description, instructions, tags_json, source, pinned, use_count, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT(name) DO UPDATE SET description=excluded.description, instructions=excluded.instructions, "
                "tags_json=excluded.tags_json, pinned=excluded.pinned, use_count=excluded.use_count, updated_at=excluded.updated_at",
                (
                    name, desc, instr[:2000], json.dumps(tags[:8]),
                    str(sk.get("source") or "rsi"),
                    1 if sk.get("pinned") else 0,
                    int(sk.get("useCount") or 0),
                    str(sk.get("updatedAt") or now),
                ),
            )
            self._fts_upsert(conn, "skill", name, f"{name} {' '.join(tags)}", f"{desc}\n{instr[:1000]}")
        return {"ok": True, "name": name}

    def list_skills(self) -> dict:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT name, description, instructions, tags_json, source, pinned, use_count, updated_at "
                "FROM skills ORDER BY pinned DESC, use_count DESC, updated_at DESC"
            ).fetchall()
        skills = []
        for r in rows:
            try:
                tags = json.loads(r["tags_json"])
            except ValueError:
                tags = []
            skills.append({
                "name": r["name"], "description": r["description"], "instructions": r["instructions"],
                "tags": tags, "source": r["source"], "pinned": bool(r["pinned"]),
                "useCount": r["use_count"], "updatedAt": r["updated_at"],
            })
        return {"ok": True, "skills": skills, "count": len(skills)}

    def delete_skill(self, name: str) -> dict:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM skills WHERE name = ?", (name,))
            self._fts_delete(conn, "skill", name)
        return {"ok": True, "deletedName": name}

    # --- Library Chunks ---
    def index_library_chunks(self, doc_id: str, title: str, chunks: list[str]) -> int:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM library_chunks WHERE doc_id = ?", (doc_id,))
            if self._fts_enabled:
                conn.execute("DELETE FROM brain_fts WHERE kind = 'library' AND ref_id LIKE ?", (f"{doc_id}#%",))
            for idx, ch in enumerate(chunks):
                cid = f"{doc_id}#{idx}"
                lo, hi = project_h64_u64(f"{title} {ch}")
                conn.execute(
                    "INSERT INTO library_chunks(chunk_id, doc_id, title, chunk_idx, text, h64_lo, h64_hi) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (cid, doc_id, title, idx, ch, lo, hi),
                )
                self._fts_upsert(conn, "library", cid, title, ch)
        return len(chunks)

    def delete_library_chunks(self, doc_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM library_chunks WHERE doc_id = ?", (doc_id,))
            if self._fts_enabled:
                conn.execute("DELETE FROM brain_fts WHERE kind = 'library' AND ref_id LIKE ?", (f"{doc_id}#%",))

    # --- Unified 5-channel Trinity FTS5 Search ---
    def search_trinity(self, query: str, kinds: list[str] | None = None, limit: int = 5) -> dict:
        sieve = _noise_sieve(query)
        if sieve["isNoise"]:
            return {"ok": True, "tier": "MISS", "hits": [], "stability": sieve["stability"], "fts5": self._fts_enabled}
        qtoks = sieve["tokens"]
        qset = set(qtoks)
        qgrams = _char_grams(" ".join(qtoks))
        qh64 = project_h64_u64(" ".join(qtoks))
        allowed = set(kinds) if kinds else None

        candidates = []
        with self._lock, self._connect() as conn:
            if self._fts_enabled and qtoks:
                match_expr = " OR ".join(f'"{t}"' for t in qtoks[:12])
                try:
                    rows = conn.execute(
                        "SELECT kind, ref_id, title, body, bm25(brain_fts) AS rank "
                        "FROM brain_fts WHERE brain_fts MATCH ? ORDER BY rank LIMIT 40",
                        (match_expr,),
                    ).fetchall()
                except sqlite3.OperationalError:
                    rows = []
            else:
                rows = []
            for r in rows:
                k = r["kind"]
                if allowed and k not in allowed:
                    continue
                title = r["title"] or ""
                body = r["body"] or ""
                bm_raw = float(r["rank"]) if r["rank"] is not None else 0.0
                if bm_raw < 0:
                    pos = -bm_raw
                    bm25n = pos / (0.8 + pos)
                else:
                    btoks = set(_tokenize(body))
                    bm25n = len(btoks & qset) / max(1, len(qset))
                ttoks = set(_tokenize(title))
                symn = len(ttoks & qset) / max(1, len(qset))
                bgrams = _char_grams(f"{title} {body[:360]}")
                inter = len(qgrams & bgrams)
                gcos = inter / math.sqrt(len(qgrams) * len(bgrams)) if qgrams and bgrams else 0.0
                gcon = inter / max(1, len(qgrams))
                charn = min(1.0, 0.45 * gcos + 0.55 * gcon)
                h64n = max(0.0, (h64_resonance(qh64, project_h64_u64(f"{title} {body[:300]}")) - 0.30) / 0.70)
                lex = 0.38 * bm25n + 0.22 * symn + 0.28 * charn
                fused = min(1.0, lex + 0.12 * h64n)
                candidates.append({
                    "kind": k, "id": r["ref_id"], "title": title,
                    "excerpt": body[:420], "score": round(fused, 4), "lex": round(lex, 4),
                })

        candidates.sort(key=lambda x: -x["score"])
        if not candidates or candidates[0]["score"] < 0.302 or candidates[0]["lex"] < 0.080:
            return {"ok": True, "tier": "MISS", "hits": [], "stability": sieve["stability"], "fts5": self._fts_enabled}
        return {
            "ok": True, "tier": "STRONG", "hits": candidates[:max(1, limit)],
            "stability": sieve["stability"], "fts5": self._fts_enabled,
        }

    def stats(self) -> dict:
        with self._lock, self._connect() as conn:
            return {
                "fts5": self._fts_enabled,
                "chats": conn.execute("SELECT COUNT(*) FROM chats").fetchone()[0],
                "memories": conn.execute("SELECT COUNT(*) FROM memories").fetchone()[0],
                "skills": conn.execute("SELECT COUNT(*) FROM skills").fetchone()[0],
                "libraryChunks": conn.execute("SELECT COUNT(*) FROM library_chunks").fetchone()[0],
                "dbBytes": self.db_path.stat().st_size if self.db_path.is_file() else 0,
            }


class WorkspaceSandbox:
    """Strictly jailed Arms & Legs tools (list/read/search/patch/git_diff) with HITL & secret redaction."""

    def __init__(self, body_store: BodyStore, root_dir: Path | None = None) -> None:
        self.body = body_store
        self.root = (root_dir or Path.cwd()).resolve()

    def _is_blocked_name(self, path: Path) -> bool:
        parts = set(path.parts)
        if ".git" in parts:
            return True
        name = path.name
        return any(p.search(name) for p in BLOCKED_NAME_PATTERNS)

    def _safe_resolve(self, rel_path: str) -> tuple[Path | None, str | None]:
        raw = str(rel_path or "").strip()
        if "\x00" in raw:
            return None, "Null byte rejected"
        cand = (self.root / raw).resolve()
        try:
            cand.relative_to(self.root)
        except ValueError:
            return None, f"Path traversal blocked outside workspace: {raw}"
        if cand != self.root and self._is_blocked_name(cand.relative_to(self.root)):
            return None, f"Sensitive file blocked by White-Hat policy: {raw}"
        return cand, None

    def list_files(self, subdir: str = "", max_entries: int = 120) -> dict:
        base, err = self._safe_resolve(subdir)
        if err or not base or not base.is_dir():
            return {"ok": False, "error": err or f"Not a directory: {subdir}", "files": []}
        out = []
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
            for fn in sorted(filenames):
                fp = Path(dirpath) / fn
                rel = fp.relative_to(self.root)
                if self._is_blocked_name(rel):
                    continue
                try:
                    sz = fp.stat().st_size
                except OSError:
                    sz = 0
                out.append({"path": rel.as_posix(), "bytes": sz})
                if len(out) >= max_entries:
                    return {"ok": True, "root": self.root.name, "files": out, "truncated": True}
        return {"ok": True, "root": self.root.name, "files": out, "truncated": False}

    def read_file(self, rel_path: str, start_line: int = 1, end_line: int = 160) -> dict:
        fp, err = self._safe_resolve(rel_path)
        if err or not fp or not fp.is_file():
            return {"ok": False, "error": err or f"File not found: {rel_path}"}
        try:
            lines = fp.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        s = max(1, int(start_line or 1))
        e = min(len(lines), max(s, int(end_line or s + 159)))
        chunk = "\n".join(f"{i}: {lines[i - 1]}" for i in range(s, e + 1))
        sec = scan_and_redact_secrets(chunk)
        return {
            "ok": True, "path": fp.relative_to(self.root).as_posix(),
            "startLine": s, "endLine": e, "totalLines": len(lines),
            "redactedSecrets": sec["hasSecrets"], "content": sec["redacted"][:16000],
        }

    def search_files(self, pattern: str, subdir: str = "", max_hits: int = 30) -> dict:
        q = str(pattern or "").strip()
        if not q:
            return {"ok": False, "error": "Empty search pattern", "hits": []}
        base, err = self._safe_resolve(subdir)
        if err or not base or not base.is_dir():
            return {"ok": False, "error": err or f"Not a directory: {subdir}", "hits": []}
        try:
            rx = re.compile(q, re.IGNORECASE)
        except re.error:
            rx = re.compile(re.escape(q), re.IGNORECASE)
        hits = []
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
            for fn in sorted(filenames):
                fp = Path(dirpath) / fn
                rel = fp.relative_to(self.root)
                if self._is_blocked_name(rel):
                    continue
                try:
                    if fp.stat().st_size > 512 * 1024:
                        continue
                    text = fp.read_text(encoding="utf-8", errors="ignore")
                except OSError:
                    continue
                for idx, line in enumerate(text.splitlines(), 1):
                    if rx.search(line):
                        sec = scan_and_redact_secrets(line.strip()[:200])
                        hits.append({"path": rel.as_posix(), "line": idx, "text": sec["redacted"]})
                        if len(hits) >= max_hits:
                            return {"ok": True, "hits": hits, "truncated": True}
        return {"ok": True, "hits": hits, "truncated": False}

    def patch_file(self, rel_path: str, new_content: str, approved: bool = False) -> dict:
        if not approved:
            return {"ok": False, "needsApproval": True, "error": "HITL approval required to write workspace files."}
        fp, err = self._safe_resolve(rel_path)
        if err or not fp:
            return {"ok": False, "error": err or "Invalid path"}
        old_text = fp.read_text(encoding="utf-8", errors="replace") if fp.is_file() else ""
        sec = scan_and_redact_secrets(str(new_content or ""))
        safe_new = sec["redacted"]
        # Save rollback snapshot
        snap_dir = self.body.snapshots_dir / "patches"
        snap_dir.mkdir(parents=True, exist_ok=True)
        if fp.is_file():
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            (snap_dir / f"{fp.name}.{stamp}.bak").write_text(old_text, encoding="utf-8")
        fp.parent.mkdir(parents=True, exist_ok=True)
        tmp = fp.with_suffix(fp.suffix + ".tmp")
        tmp.write_text(safe_new, encoding="utf-8")
        tmp.replace(fp)
        diff = "".join(difflib.unified_diff(
            old_text.splitlines(True), safe_new.splitlines(True),
            fromfile=f"a/{rel_path}", tofile=f"b/{rel_path}", n=2,
        ))[:4000]
        sha = _sha256_text(safe_new)
        self.body.zchain.append("workspace_patch", {"path": rel_path, "sha256": sha}, [4, 2, 4, 1, 5, 1])
        return {"ok": True, "path": fp.relative_to(self.root).as_posix(), "sha256": sha, "redactedSecrets": sec["hasSecrets"], "diff": diff}

    def git_diff(self, max_chars: int = 8000) -> dict:
        try:
            st = subprocess.run(["git", "status", "-s"], cwd=str(self.root), capture_output=True, text=True, timeout=8)
            df = subprocess.run(["git", "diff", "--stat"], cwd=str(self.root), capture_output=True, text=True, timeout=8)
            full = subprocess.run(["git", "diff"], cwd=str(self.root), capture_output=True, text=True, timeout=8)
            return {
                "ok": st.returncode == 0,
                "status": st.stdout[:2000],
                "stat": df.stdout[:2000],
                "diff": scan_and_redact_secrets(full.stdout[:max_chars])["redacted"],
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc)}


def resurrect_feq_daemon(body_store: BodyStore, port: int = 8080, wait_s: float = 4.0) -> dict:
    """Best-effort detached relaunch of FEQ server when offline."""
    url = f"http://127.0.0.1:{port}/v1/feq/status"
    try:
        with urlopen(Request(url, headers={"Accept": "application/json"}), timeout=1.0) as r:
            if r.status == 200:
                return {"ok": True, "alreadyOnline": True, "message": "FEQ server is already online."}
    except Exception:
        pass

    venv_feq = Path.home() / ".cache" / "construct-u" / "venv" / "bin" / "feq"
    feq_bin = str(venv_feq) if venv_feq.is_file() else (shutil.which("feq") or "")
    if not feq_bin:
        return {"ok": False, "error": "feq executable not found in ~/.cache/construct-u/venv/bin/feq or PATH."}

    prof = body_store.get_profile()
    cand_dirs = []
    if prof.get("weightsDir"):
        cand_dirs.append(Path(str(prof["weightsDir"])).expanduser())
    cand_dirs.extend([
        Path.cwd().parent / "qwen4-model",
        Path.home() / ".cache" / "feq" / "weights" / "TheAiCollectiveART--Qwen4-35b-a3b-Anywhere" / "weights",
    ])
    weights_dir = next((d.resolve() for d in cand_dirs if (d / "q4_256" / "dense_q4_256.bin").is_file() or (d / "dense_q4_256.bin").is_file()), None)
    if not weights_dir:
        return {"ok": False, "error": "Local FEQ weights directory not found; configure weightsDir or run start-feq-studio launcher."}

    log_path = body_store.root / "feq_resurrect.log"
    with log_path.open("a", encoding="utf-8") as lf:
        proc = subprocess.Popen(
            [feq_bin, "serve", "--weights-dir", str(weights_dir), "--mode", "auto", "--port", str(port)],
            stdout=lf, stderr=lf, start_new_session=True,
        )
    deadline = time.time() + max(1.0, wait_s)
    online = False
    while time.time() < deadline:
        try:
            with urlopen(Request(url, headers={"Accept": "application/json"}), timeout=0.6) as r:
                if r.status == 200:
                    online = True
                    break
        except Exception:
            time.sleep(0.4)
    return {"ok": True, "spawnedPid": proc.pid, "online": online, "weightsDir": str(weights_dir.name)}


class HeartbeatDaemon:
    """Autonomous background Heartbeat respecting wake/sleep hours + 'While you were away' briefings."""

    def __init__(self, body_store: BodyStore, immune: ImmuneSystemBackend, workspace: WorkspaceSandbox) -> None:
        self.body = body_store
        self.immune = immune
        self.workspace = workspace
        self.briefings_path = body_store.root / "briefings.json"
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_pulse_monotonic = 0.0
        self._lock = threading.Lock()

    def _load_briefings(self) -> list[dict]:
        try:
            data = json.loads(self.briefings_path.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except (OSError, ValueError):
            return []

    def _save_briefings(self, items: list[dict]) -> None:
        self.briefings_path.write_text(json.dumps(items[:30], indent=2), encoding="utf-8")

    def list_briefings(self) -> dict:
        items = self._load_briefings()
        unread = sum(1 for b in items if b.get("unread"))
        return {"ok": True, "briefings": items, "unreadCount": unread}

    def ack_briefings(self) -> dict:
        with self._lock:
            items = self._load_briefings()
            for b in items:
                b["unread"] = False
            self._save_briefings(items)
        return {"ok": True, "unreadCount": 0}

    def is_awake_now(self, now_dt: datetime | None = None) -> bool:
        hb = self.body.get_profile().get("heartbeat") or {}
        if not hb.get("enabled", True):
            return False
        dt = now_dt or datetime.now()
        day_codes = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
        days_off = {str(x).strip().lower()[:3] for x in (hb.get("daysOff") or []) if str(x).strip()}
        if day_codes[dt.weekday()] in days_off:
            return False
        hour = dt.hour
        wake = int(hb.get("wakeHour", 8))
        sleep = int(hb.get("sleepHour", 22))
        if wake == sleep:
            return True
        if wake < sleep:
            return wake <= hour < sleep
        return hour >= wake or hour < sleep

    def _pending_tasks_from_heartbeat_md(self) -> list[str]:
        p = self.body.root / "HEARTBEAT.md"
        if not p.is_file():
            return []
        tasks = []
        for line in p.read_text(encoding="utf-8", errors="replace").splitlines():
            m = re.match(r"^\s*-\s*\[\s*\]\s+(.+)", line)
            if m:
                tasks.append(m.group(1).strip())
        return tasks[:10]

    def pulse_now(self, force: bool = True) -> dict:
        awake = self.is_awake_now()
        if not force and not awake:
            return {"ok": True, "skipped": True, "reason": "sleep_hours"}
        self._last_pulse_monotonic = time.monotonic()
        aud = self.immune.audit()
        healed = None
        if not aud.get("coreHealthy"):
            healed = self.immune.self_heal(issue="heartbeat_daemon")
        tasks = self._pending_tasks_from_heartbeat_md()
        gd = self.workspace.git_diff(max_chars=500)
        dirty_count = len([ln for ln in (gd.get("status") or "").splitlines() if ln.strip()])
        summary_parts = [f"Immune {aud['score']}/100 ({'healthy' if aud['overallHealthy'] else 'attention'})"]
        if healed and healed.get("actions"):
            summary_parts.append(f"Auto-healed: {', '.join(healed['actions'])}")
        if dirty_count:
            summary_parts.append(f"{dirty_count} modified file(s) in workspace")
        if tasks:
            summary_parts.append(f"{len(tasks)} pending task(s): {tasks[0][:60]}")
        ts = _now_iso()
        entry = {
            "id": f"brf_{int(time.time() * 1000)}",
            "ts": ts,
            "kind": "heal" if healed else "pulse",
            "title": "Autonomous Heartbeat Pulse" if not healed else "Heartbeat Auto-Heal",
            "summary": " · ".join(summary_parts),
            "pendingTasks": tasks,
            "unread": True,
        }
        with self._lock:
            items = self._load_briefings()
            items.insert(0, entry)
            self._save_briefings(items)
        prof = self.body.get_profile()
        hb = dict(prof.get("heartbeat") or {})
        hb["lastPulseAt"] = ts
        self.body.update_profile({"heartbeat": hb})
        return {"ok": True, "skipped": False, "awake": awake, "briefing": entry, "auditScore": aud["score"]}

    def _loop(self) -> None:
        while not self._stop.wait(30.0):
            try:
                hb = self.body.get_profile().get("heartbeat") or {}
                iv_sec = max(300.0, float(hb.get("intervalMin", 60)) * 60.0)
                if hb.get("enabled", True) and self.is_awake_now():
                    if time.monotonic() - self._last_pulse_monotonic >= iv_sec:
                        self.pulse_now(force=False)
            except Exception:
                pass

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._last_pulse_monotonic = time.monotonic()
        self._thread = threading.Thread(target=self._loop, name="construct-u-heartbeat", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()


def _self_test() -> int:
    with tempfile.TemporaryDirectory(prefix="cu_brain_rt_") as tmp:
        root = Path(tmp)
        body = BodyStore(root / "body")
        immune = ImmuneSystemBackend(body)
        ws_dir = root / "ws"
        ws_dir.mkdir()
        (ws_dir / "main.rs").write_text("fn main() {\n    println!(\"hello\");\n}\n", encoding="utf-8")
        (ws_dir / ".env").write_text("SECRET=nope\n", encoding="utf-8")
        ws = WorkspaceSandbox(body, ws_dir)
        brain = BrainDatabase(root / "body" / "brain.sqlite")
        hb = HeartbeatDaemon(body, immune, ws)

        # 1. SQLite FTS5 Brain CRUD + Trinity search + noise MISS
        assert brain.upsert_chat({"id": "c1", "title": "LoRa Notes", "messages": [{"role": "user", "content": "Reed-Solomon parity helps off-grid solar mesh"}]} )["ok"]
        assert brain.upsert_memory({"id": "m1", "category": "pref", "text": "Always prefer Rust over Python for systems tools"})["ok"]
        assert brain.upsert_skill({"name": "rust-fmt", "description": "Format Rust cleanly.", "instructions": "Run cargo fmt and clippy."})["ok"]
        brain.index_library_chunks("doc1", "Solar Mesh Book", ["Off-grid LoRaWAN nodes use Reed-Solomon parity to survive radio noise."])
        st = brain.stats()
        assert st["chats"] == 1 and st["memories"] == 1 and st["skills"] == 1 and st["libraryChunks"] == 1, st
        hit = brain.search_trinity("Reed-Solomon parity LoRaWAN")
        assert hit["tier"] == "STRONG" and hit["hits"], hit
        miss = brain.search_trinity("hi")
        assert miss["tier"] == "MISS" and not miss["hits"], miss
        miss_gib = brain.search_trinity("zzqkxmpl bgtrfdw")
        assert miss_gib["tier"] == "MISS" and not miss_gib["hits"], miss_gib

        # 2. Workspace Sandbox traversal & dotfile blocks + HITL patch
        assert not ws.read_file("../../etc/passwd")["ok"]
        assert not ws.read_file(".env")["ok"]
        lf = ws.list_files()
        assert lf["ok"] and [f["path"] for f in lf["files"]] == ["main.rs"], lf
        rd = ws.read_file("main.rs")
        assert rd["ok"] and "hello" in rd["content"], rd
        sf = ws.search_files("println")
        assert sf["ok"] and sf["hits"][0]["path"] == "main.rs", sf
        deny = ws.patch_file("main.rs", "fn main() {}", approved=False)
        assert not deny["ok"] and deny.get("needsApproval"), deny
        okp = ws.patch_file("main.rs", "fn main() { println!(\"patched\"); }\n", approved=True)
        assert okp["ok"] and "patched" in okp["diff"], okp

        # 3. Heartbeat pulse & briefings
        (body.root / "HEARTBEAT.md").write_text(
            body.read_organ("HEARTBEAT.md")["content"] + "\n## Autonomous Tasks\n- [ ] Check Cargo audit\n",
            encoding="utf-8",
        )
        p = hb.pulse_now(force=True)
        assert p["ok"] and p["briefing"]["pendingTasks"] == ["Check Cargo audit"], p
        br = hb.list_briefings()
        assert br["unreadCount"] == 1, br
        assert hb.ack_briefings()["unreadCount"] == 0

        print(f"BRAIN_RUNTIME_SELF_TEST: PASS (fts5={st['fts5']}, trinity-hit, noise-miss, sandbox-jail, hitl-patch, heartbeat-briefing)")
    return 0


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        raise SystemExit(_self_test())
    print("Use --self-test or import from server_bridge.py")
