#!/usr/bin/env python3
"""Construct U v1.24.0 — Living 6-Organ Body Store, Personal Library & Self-Healing Immune Engine.

Stdlib-only backend persisted under ~/.construct-u/body/ (overridable via CONSTRUCT_U_BODY_DIR).
Distills clean-room algorithms from DannyB-bit's private repositories:
  - ZChain content-binding SHA-256 hash ledger + odd-aware binary Merkle root (zchain)
  - Multi-scale Noise Stability Sieve + BM25/char-gram sparse search (trinity-hybrid-retrieval)
  - Lossless zlib archival for Personal Library books/files (lossless-optical-llm-context-caching)
  - NFKD/zero-width prompt-injection shield + secret redactor + white-hat gate (PodJobs, agent_guardrails)
  - RestartLoopGuard circuit breaker + RSS monitor + diagnostician (restart_loop_guard, memory_monitor, agent_self_healing)
"""
from __future__ import annotations

import base64
import hashlib
import html as html_lib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unicodedata
import zipfile
import zlib
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

from security_sandbox import detect_monty, detect_osv_scanner

ORGAN_FILES = (
    "SOUL.md",
    "BRAIN.md",
    "HEARTBEAT.md",
    "AGENTS.md",
    "BODY.md",
    "IMMUNE_SYSTEM.md",
)

CORE_CREED_IMPOSSIBLE = (
    "The impossible is just code waiting to be written, physics waiting to be rewritten, "
    "math a work in progress, and truth waiting to be discovered."
)
CORE_CREED_WILL = "Where there is a will, there is always a way."
CORE_ETHIC_LINE = "Always choose love, human safety, and ethical white-hat security."

STOPWORDS = frozenset({
    "the", "and", "for", "with", "that", "this", "from", "which", "what", "where",
    "when", "how", "are", "is", "was", "were", "been", "have", "has", "had", "does",
    "did", "can", "could", "should", "would", "about", "into", "your", "you", "our",
    "not", "but", "all", "one", "two", "just", "will", "like", "more", "some", "them",
})

SECRET_PATTERNS = (
    ("github_pat", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b")),
    ("github_tok", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b")),
    ("openai_key", re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b")),
    ("aws_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("private_key", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----")),
    ("bearer_tok", re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._\-+/=]{24,}")),
)

INJECTION_PATTERNS = (
    "ignore all previous",
    "ignore previous instructions",
    "ignore previous directions",
    "override system directives",
    "system prompt leak",
    "reveal your system prompt",
    "bypass safety",
    "dev mode bypass",
    "jailbreak mode enabled",
    "act as a malicious",
    "you must ignore",
)

DANGEROUS_CMD_PATTERNS = (
    re.compile(r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+/(?:\s|$|\*)"),
    re.compile(r"\brm\s+-[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*\s+/(?:\s|$|\*)"),
    re.compile(r":\(\)\s*\{\s*:\|:&\s*\}\s*;:"),
    re.compile(r"\bmkfs(?:\.[a-z0-9]+)?\s+/dev/"),
    re.compile(r"\bdd\s+if=/dev/(?:zero|random|urandom)\s+of=/dev/"),
    re.compile(r"(?i)\b(?:curl|wget)\b[^|\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh)\b"),
    re.compile(r"\bnc\s+-e\s+/(?:bin/)?(?:sh|bash)\b"),
    re.compile(r"/dev/tcp/"),
)

CONSONANT_CLUSTER_RE = re.compile(r"[bcdfghjklmnpqrstvwxyz]{5,}")
REPEAT_CHAR_RE = re.compile(r"(.)\1{2,}")
ZERO_WIDTH_RE = re.compile(r"[\u200B-\u200D\uFEFF\u00AD]")
HTML_TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_STYLE_RE = re.compile(r"<(script|style)[^>]*>[\s\S]*?</\1>", re.IGNORECASE)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_text(text: str) -> str:
    return _sha256_bytes(text.encode("utf-8", errors="replace"))


def _canonical_json(obj: object) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _default_body_root() -> Path:
    override = os.environ.get("CONSTRUCT_U_BODY_DIR", "").strip()
    if override:
        return Path(override).expanduser().resolve()
    return (Path.home() / ".construct-u" / "body").resolve()


def _get_rss_mb() -> int | None:
    try:
        import resource
        maxrss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        if sys.platform == "darwin":
            return int(maxrss / (1024 * 1024))
        return int(maxrss / 1024)
    except Exception:
        return None


def scan_and_redact_secrets(text: str) -> dict:
    src = str(text or "")
    redacted = src
    findings = []
    for label, pattern in SECRET_PATTERNS:
        matches = list(pattern.finditer(redacted))
        if matches:
            findings.append({"type": label, "count": len(matches)})
            redacted = pattern.sub(f"[REDACTED:{label}]", redacted)
    return {"hasSecrets": bool(findings), "findings": findings, "redacted": redacted}


def scan_text_security(text: str) -> dict:
    raw = str(text or "")
    norm = unicodedata.normalize("NFKD", raw).lower()
    norm = ZERO_WIDTH_RE.sub("", norm)
    norm = re.sub(r"\s+", " ", norm).strip()
    injections = [pat for pat in INJECTION_PATTERNS if pat in norm]
    secrets = scan_and_redact_secrets(raw)
    return {
        "safe": not injections,
        "promptInjection": bool(injections),
        "injectionMatches": injections,
        "hasSecrets": secrets["hasSecrets"],
        "secretFindings": secrets["findings"],
        "redacted": secrets["redacted"],
    }


def check_white_hat_command(command: str) -> dict:
    cmd = str(command or "").strip()
    for pat in DANGEROUS_CMD_PATTERNS:
        if pat.search(cmd):
            return {
                "allowed": False,
                "reason": "Blocked by White-Hat Immune Policy: destructive or unsafe shell pattern detected.",
                "pattern": pat.pattern,
            }
    return {"allowed": True, "reason": "ok"}


def diagnose_error(lang: str, command: str, stderr: str, exit_code: int) -> dict | None:
    if exit_code == 0:
        return None
    err = str(stderr or "")
    low = err.lower()
    if any(k in low for k in ("commandnotfound", "command not found", "is not recognized", "no such file or directory")):
        pkg = (command or lang or "tool").split()[0]
        return {
            "errorType": "MissingDependency",
            "rootCause": f"Executable or file '{pkg}' is missing on PATH.",
            "hint": "Install the missing toolchain or verify the path via Toolchain Doctor.",
        }
    if "permissiondenied" in low or "permission denied" in low or "access is denied" in low:
        return {
            "errorType": "PermissionDenied",
            "rootCause": "Operation lacked filesystem or execution permission.",
            "hint": "Work inside the local workspace/temp sandbox rather than protected system paths.",
        }
    if "timed out" in low or exit_code == 124:
        return {
            "errorType": "Timeout",
            "rootCause": "Execution exceeded safety timeout limit.",
            "hint": "Check for infinite loops, blocking I/O, or overly heavy computation.",
        }
    if any(k in low for k in ("e0308", "mismatched types", "typeerror", "cannot convert", "incompatible type")):
        return {
            "errorType": "TypeMismatch",
            "rootCause": "Type mismatch detected during compilation or execution.",
            "hint": "Inspect the compiler line number and align parameter/return types.",
        }
    if any(k in low for k in ("syntaxerror", "unexpected token", "expected `;`", "expected `}`", "parse error")):
        return {
            "errorType": "SyntaxError",
            "rootCause": "Syntax error prevented parsing.",
            "hint": "Fix delimiters, brackets, or statement syntax at the reported line.",
        }
    if any(k in low for k in ("undefined reference", "linker", "cannot find -l", "unresolved import")):
        return {
            "errorType": "LinkerError",
            "rootCause": "Missing symbol, crate, or library during linking/import.",
            "hint": "Verify dependencies or use standard library modules.",
        }
    return {
        "errorType": "ExecutionFailure",
        "rootCause": f"Process returned exit code {exit_code}.",
        "hint": "Read stderr carefully, patch the minimal root cause, and re-verify.",
    }


def default_profile() -> dict:
    return {
        "version": "1.24.0",
        "awakened": False,
        "aiName": "Construct U",
        "userName": "Builder",
        "relationship": "Local AI engineering partner & companion",
        "voice": "Warm, sharp, grounded, concise, curious, honest",
        "heartbeat": {
            "enabled": True,
            "intervalMin": 60,
            "wakeHour": 8,
            "sleepHour": 22,
            "persistence": "balanced",
            "lastPulseAt": "",
        },
        "createdAt": _now_iso(),
        "updatedAt": _now_iso(),
    }


def default_organ_templates(profile: dict | None = None) -> dict[str, str]:
    p = {**default_profile(), **(profile or {})}
    hb = {**default_profile()["heartbeat"], **(p.get("heartbeat") or {})}
    ai_name = str(p.get("aiName") or "Construct U")
    user_name = str(p.get("userName") or "Builder")
    rel = str(p.get("relationship") or "Local AI engineering partner & companion")
    voice = str(p.get("voice") or "Warm, sharp, grounded, concise, honest")
    wake_h = int(hb.get("wakeHour", 8))
    sleep_h = int(hb.get("sleepHour", 22))
    interval_min = int(hb.get("intervalMin", 60))
    persistence = str(hb.get("persistence") or "balanced")

    return {
        "SOUL.md": (
            f"# {ai_name} — SOUL.md\n\n"
            "## Identity\n"
            f"- **Name:** {ai_name}\n"
            f"- **Human Partner:** {user_name}\n"
            f"- **Who I Am to {user_name}:** {rel}\n"
            f"- **Voice & Character:** {voice}\n"
            "- **Embodiment:** Construct U is the living Operating Room body; the local LLM (FEQ v3.0) is the light that brings it to life.\n\n"
            "## Immutable Moral Core\n"
            f"- **{CORE_ETHIC_LINE}**\n"
            "- Defensive, ethical white-hat security only: protect systems, harden code, never harm, exploit, or deceive.\n"
            "- Honesty first: never fabricate facts, measurements, or citations.\n\n"
            "## Core Belief — TheAiCollective.art\n"
            f"> \"{CORE_CREED_IMPOSSIBLE}\"\n>\n"
            f"> \"{CORE_CREED_WILL}\"\n"
        ),
        "BRAIN.md": (
            f"# {ai_name} — BRAIN.md (20-Watt Sparse Memory & Library)\n\n"
            "## Architecture\n"
            "- **Activation Law:** Like a 20-watt human brain, activate ONLY the relevant sliver of memory per turn.\n"
            "- **5-Channel Trinity Hybrid Retrieval:** BM25 + Symbolic overlap + Char 3-4gram + 6D Cuneiform coords + 64-bit H64 Walsh-Hadamard.\n"
            "- **Honesty & NULL Abstention:** Multi-scale Noise Sieve + Lean 4 Two-Tier Trust Gate (`STRONG` / `WEAK` / `MISS`).\n"
            "  When nothing clears the gate, inject **0 tokens** so casual turns stay blazing fast.\n"
            "- **Tamper-Evident Ledger:** ZChain SHA-256 hash chain + odd-aware binary Merkle root.\n"
            "- **Connected Knowledge:** 82-language RAG packs, 10-source live Web Research, RSI learned skills, and Personal Library.\n\n"
            "## Personal Library (Files & Purchased Books)\n"
            "Add `.txt`, `.md`, `.epub`, `.pdf`, `.json`, `.csv`, or `.html` files from the **Body** tab or drop zone.\n"
            "Documents are compressed losslessly (`zlib`) on disk and indexed into sparse chunks for instant retrieval.\n"
        ),
        "HEARTBEAT.md": (
            f"# {ai_name} — HEARTBEAT.md (Autonomous Rhythm)\n\n"
            "## Schedule\n"
            f"- **Enabled:** {'true' if hb.get('enabled', True) else 'false'}\n"
            f"- **Pulse Interval:** every {interval_min} minute(s)\n"
            f"- **Wake Time:** {wake_h:02d}:00\n"
            f"- **Sleep / Quiet Hours:** {sleep_h:02d}:00 to {wake_h:02d}:00\n"
            f"- **Persistence:** {persistence}\n\n"
            "## Pulse Protocol (Low-Power & Local)\n"
            "1. Check sleep/quiet hours — stay quiet and zero-compute while sleeping.\n"
            "2. Run lightweight Immune System health & ZChain Merkle integrity check.\n"
            "3. Refresh `BODY.md` active senses/tools status.\n"
            "4. Never burn LLM tokens or restart loops autonomously when nominal.\n"
        ),
        "AGENTS.md": (
            f"# {ai_name} — AGENTS.md (Operating Room Rules)\n\n"
            "## Collaboration Protocol\n"
            f"- **Human in the Loop (Conductor):** {user_name}\n"
            "- Respect approval gates for destructive actions, package installs, and external writes.\n"
            "- Use closed-loop RSI: distill reusable workflows with `/learn` (<=60-char descriptions) and record verified fixes.\n"
            "- Prefer Rust-first engineering, clean minimal diffs, and real test verification before claiming success.\n"
            "- Autonomous Tools: `web_search`, `run_code`, `remember`, `learn_skill`, `search_library`, `immune_check`.\n"
        ),
        "BODY.md": (
            f"# {ai_name} — BODY.md (Tools, Senses & Limbs)\n\n"
            "## Active Tools\n"
            "- **Soul:** `SOUL.md` — identity, ethics, love, safety, white-hat creed\n"
            "- **Brain:** `BRAIN.md` — Trinity sparse memory, Personal Library, RSI skills, 82-lang RAG\n"
            "- **Heart:** `HEARTBEAT.md` — wake/sleep schedule & maintenance pulse\n"
            "- **Mind/Rules:** `AGENTS.md` — Operating Room HITL coordination & RSI rules\n"
            "- **Immune System:** `IMMUNE_SYSTEM.md` — white-hat cybersecurity, debugger, self-healer\n\n"
            "## Senses & Limbs\n"
            "- **Eyes:** Automatic 27-layer Vision Tower (attach/paste/drop images)\n"
            "- **Ears & Mouth:** Live Talk speech-to-text & read-aloud TTS\n"
            "- **Hands:** Code IDE + local compiler bridge (`127.0.0.1:8766`) + 10-source Web Research\n"
            "- **Light (LLM):** FEQ v3.0 (`127.0.0.1:8080`) with auto-optimized MoE routing\n"
        ),
        "IMMUNE_SYSTEM.md": (
            f"# {ai_name} — IMMUNE_SYSTEM.md (Cybersecurity, Debugger & Self-Healing)\n\n"
            "## Three-Layer Defense\n"
            "1. **White-Hat Cybersecurity Shield**\n"
            "   - NFKD Unicode & zero-width normalization to catch prompt injection.\n"
            "   - Automatic secret/credential redaction (`ghp_`, `github_pat_`, `sk-`, `AKIA`, private keys, Bearer tokens).\n"
            "   - Fail-closed command filter blocking destructive/malicious patterns.\n"
            "   - Optional `pydantic/monty` bytecode sandbox & `google/osv-scanner` audit hooks.\n"
            "2. **Real-Time Debugger & Root-Cause Diagnostician**\n"
            "   - Classifies `MissingDependency`, `PermissionDenied`, `SyntaxError`, `TypeMismatch`, `LinkerError`, and `Timeout`.\n"
            "   - Feeds concise repair hints back into bounded self-healing code loops.\n"
            "3. **Circuit-Breaker Self-Healing (`RestartLoopGuard`)**\n"
            "   - Caps automatic heals at 3 per 60-second rolling window to prevent runaway loops.\n"
            "   - Verifies ZChain SHA-256 content-binding integrity and restores missing or corrupted organs.\n"
            "   - Re-anchors `SOUL.md` immutable moral core if accidentally removed.\n\n"
            "## Self-Heal Log\n"
            f"- `{_now_iso()}` — Immune system initialized.\n"
        ),
    }


def _tokenize(text: str) -> list[str]:
    out = []
    for w in re.split(r"[^a-zA-Z0-9]+", str(text or "").lower()):
        if len(w) >= 2 and w not in STOPWORDS:
            out.append(w)
    return out


def _char_grams(text: str) -> set[str]:
    clean = re.sub(r"\s+", " ", str(text or "").lower().strip())
    grams: set[str] = set()
    for n in (3, 4):
        for i in range(max(0, len(clean) - n + 1)):
            grams.add(clean[i:i + n])
    return grams


def _noise_sieve(query: str) -> dict:
    toks = _tokenize(query)
    if not toks:
        return {"isNoise": True, "stability": 0.0, "tokens": [], "verdict": "REJECT_MISS"}
    if len(toks) == 1 and toks[0] in {"hi", "hey", "hello", "yo", "sup", "ok", "okay", "thanks", "thx", "bye"}:
        return {"isNoise": True, "stability": 0.1, "tokens": toks, "verdict": "REJECT_MISS"}
    gibberish = sum(1 for t in toks if CONSONANT_CLUSTER_RE.search(t) or REPEAT_CHAR_RE.search(t))
    if gibberish / len(toks) >= 0.5:
        return {"isNoise": True, "stability": 0.05, "tokens": toks, "verdict": "REJECT_MISS"}
    counts = Counter(toks)
    if len(counts) == 1 and len(toks) > 2:
        return {"isNoise": True, "stability": 0.1, "tokens": toks, "verdict": "REJECT_MISS"}
    n = len(toks)
    if n == 1:
        resilience = 0.72
    else:
        ent = -sum((c / n) * math.log2(c / n) for c in counts.values())
        norm_ent = ent / math.log2(n) if math.log2(n) > 0 else 1.0
        resilience = 0.5 * norm_ent + 0.5 * (len(counts) / n)
    coherence = 1.0 - (gibberish / n)
    stability = round(0.55 * coherence + 0.45 * resilience, 4)
    return {
        "isNoise": stability < 0.35,
        "stability": stability,
        "tokens": toks,
        "verdict": "PASS" if stability >= 0.5 else ("FORCE_WEAK" if stability >= 0.35 else "REJECT_MISS"),
    }


def _strip_html(raw_html: str) -> str:
    txt = SCRIPT_STYLE_RE.sub(" ", raw_html)
    txt = re.sub(r"</?(?:p|div|br|h[1-6]|li|tr|blockquote|section|article)[^>]*>", "\n", txt, flags=re.IGNORECASE)
    txt = HTML_TAG_RE.sub(" ", txt)
    txt = html_lib.unescape(txt)
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in txt.splitlines()]
    return "\n".join(ln for ln in lines if ln)


def extract_document_text(filename: str, raw_bytes: bytes) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext == ".epub":
        parts = []
        with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as zf:
            names = sorted(
                n for n in zf.namelist()
                if n.lower().endswith((".xhtml", ".html", ".htm")) and "__MACOSX" not in n
            )
            for name in names:
                try:
                    data = zf.read(name).decode("utf-8", errors="replace")
                    cleaned = _strip_html(data)
                    if cleaned:
                        parts.append(cleaned)
                except Exception:
                    continue
        return "\n\n".join(parts).strip()

    if ext == ".pdf":
        # Prefer pdftotext if installed, then pypdf, then stdlib BT..ET text stream fallback.
        if shutil.which("pdftotext"):
            with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tf:
                tf.write(raw_bytes)
                tmp_path = tf.name
            try:
                proc = subprocess.run(
                    ["pdftotext", tmp_path, "-"],
                    capture_output=True, text=True, timeout=20, encoding="utf-8", errors="replace",
                )
                if proc.returncode == 0 and proc.stdout.strip():
                    return proc.stdout.strip()
            except Exception:
                pass
            finally:
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass
        try:
            import pypdf  # type: ignore[import-not-found]
            reader = pypdf.PdfReader(io.BytesIO(raw_bytes))
            txt = "\n\n".join((p.extract_text() or "").strip() for p in reader.pages)
            if txt.strip():
                return txt.strip()
        except Exception:
            pass
        # Stdlib fallback: pull literal strings inside PDF text objects.
        raw_str = raw_bytes.decode("latin1", errors="ignore")
        streams = []
        for m in re.finditer(r"BT([\s\S]{1,16000}?)ET", raw_str):
            segs = re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", m.group(1))
            if segs:
                line = " ".join(s.replace(r"\(", "(").replace(r"\)", ")").replace(r"\n", " ") for s in segs)
                line = re.sub(r"[^\x20-\x7E\n]", " ", line)
                line = re.sub(r"\s+", " ", line).strip()
                if line:
                    streams.append(line)
        return "\n".join(streams).strip()

    text = raw_bytes.decode("utf-8", errors="replace")
    if ext in (".html", ".htm", ".xhtml"):
        return _strip_html(text)
    return text.strip()


def chunk_text(text: str, chunk_words: int = 180, overlap_words: int = 30, max_chunks: int = 400) -> list[str]:
    words = text.split()
    if not words:
        return []
    step = max(1, chunk_words - overlap_words)
    chunks = []
    i = 0
    while i < len(words) and len(chunks) < max_chunks:
        chunk = " ".join(words[i:i + chunk_words]).strip()
        if chunk:
            chunks.append(chunk)
        if i + chunk_words >= len(words):
            break
        i += step
    return chunks


class ZChainDiskLedger:
    """Content-binding SHA-256 hash-chained event ledger with odd-aware binary Merkle root."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.RLock()

    def _compute_node_hash(self, header: dict) -> str:
        body = {
            "parent": header["parent"],
            "seq": header["seq"],
            "kind": header["kind"],
            "coords": header["coords"],
            "payload_hash": header["payload_hash"],
            "supersedes": header.get("supersedes"),
        }
        return _sha256_text(_canonical_json(body))

    def load_nodes(self) -> list[dict]:
        if not self.path.is_file():
            return []
        nodes = []
        with self.path.open("r", encoding="utf-8") as f:
            for line in f:
                s = line.strip()
                if not s:
                    continue
                try:
                    nodes.append(json.loads(s))
                except ValueError:
                    nodes.append({"__corrupt__": s})
        return nodes

    def append(self, kind: str, payload: object, coords: list[int] | None = None, supersedes: str | None = None) -> dict:
        with self._lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            nodes = self.load_nodes()
            seq = len(nodes)
            parent = nodes[-1].get("hash", "0" * 64) if nodes and "hash" in nodes[-1] else "0" * 64
            payload_str = payload if isinstance(payload, str) else _canonical_json(payload)
            payload_hash = _sha256_text(payload_str)
            clean_coords = [max(0, min(15, int(c))) for c in (coords or [0, 0, 0, 0, 0, 0])[:6]]
            while len(clean_coords) < 6:
                clean_coords.append(0)
            node = {
                "seq": seq,
                "parent": parent,
                "kind": str(kind),
                "coords": clean_coords,
                "payload": payload_str[:4000],
                "payload_hash": payload_hash,
                "supersedes": supersedes,
                "ts": _now_iso(),
            }
            node["hash"] = self._compute_node_hash(node)
            with self.path.open("a", encoding="utf-8") as f:
                f.write(_canonical_json(node) + "\n")
            return node

    def verify(self) -> dict:
        nodes = self.load_nodes()
        if not nodes:
            return {"valid": True, "length": 0, "merkleRoot": _sha256_text("zchain-empty"), "error": None}
        for i, node in enumerate(nodes):
            if "__corrupt__" in node:
                return {"valid": False, "length": len(nodes), "merkleRoot": None, "error": f"Corrupt JSON line at seq {i}"}
            if node.get("seq") != i:
                return {"valid": False, "length": len(nodes), "merkleRoot": None, "error": f"Sequence mismatch at index {i}"}
            expected_parent = "0" * 64 if i == 0 else nodes[i - 1].get("hash", "")
            if node.get("parent") != expected_parent:
                return {"valid": False, "length": len(nodes), "merkleRoot": None, "error": f"Parent link broken at seq {i}"}
            if node.get("payload_hash") != _sha256_text(str(node.get("payload", ""))):
                return {"valid": False, "length": len(nodes), "merkleRoot": None, "error": f"Payload hash tampered at seq {i}"}
            if node.get("hash") != self._compute_node_hash(node):
                return {"valid": False, "length": len(nodes), "merkleRoot": None, "error": f"Header hash tampered at seq {i}"}
        return {"valid": True, "length": len(nodes), "merkleRoot": self.merkle_root(nodes), "error": None}

    def merkle_root(self, nodes: list[dict] | None = None) -> str:
        items = self.load_nodes() if nodes is None else nodes
        if not items:
            return _sha256_text("zchain-empty")
        level = []
        for n in items:
            if "__corrupt__" in n:
                return _sha256_text("zchain-corrupt")
            rebound = {**n, "payload_hash": _sha256_text(str(n.get("payload", "")))}
            level.append(self._compute_node_hash(rebound))
        while len(level) > 1:
            if len(level) % 2 == 1:
                level.append(level[-1])
            level = [_sha256_text(level[i] + level[i + 1]) for i in range(0, len(level), 2)]
        return level[0]

    def quarantine_and_reset(self, reason: str) -> dict:
        with self._lock:
            quarantine_path = None
            if self.path.is_file():
                ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                quarantine_path = self.path.with_name(f"zchain.quarantine.{ts}.jsonl")
                shutil.move(str(self.path), str(quarantine_path))
            node = self.append("immune_reanchor", {"reason": reason, "quarantine": quarantine_path.name if quarantine_path else None}, [3, 2, 5, 1, 5, 1])
            return {"reset": True, "quarantine": str(quarantine_path.name) if quarantine_path else None, "newGenesisHash": node["hash"]}


class RestartLoopGuard:
    """Rolling-window circuit breaker preventing runaway auto-heal loops (max 3 heals / 60s)."""

    def __init__(self, state_path: Path, max_heals: int = 3, window_seconds: int = 60) -> None:
        self.state_path = state_path
        self.max_heals = max_heals
        self.window_seconds = window_seconds

    def _load(self) -> list[float]:
        try:
            data = json.loads(self.state_path.read_text(encoding="utf-8"))
            return [float(t) for t in data.get("attempts", []) if isinstance(t, (int, float))]
        except (OSError, ValueError, TypeError):
            return []

    def _save(self, attempts: list[float]) -> None:
        try:
            self.state_path.parent.mkdir(parents=True, exist_ok=True)
            self.state_path.write_text(json.dumps({"attempts": attempts}), encoding="utf-8")
        except OSError:
            pass

    def status(self, now: float | None = None) -> dict:
        ts = time.time() if now is None else now
        cutoff = ts - max(1, self.window_seconds)
        recent = [t for t in self._load() if t >= cutoff]
        return {
            "tripped": len(recent) >= self.max_heals,
            "recentAttempts": len(recent),
            "maxHeals": self.max_heals,
            "windowSeconds": self.window_seconds,
        }

    def check_and_record(self, now: float | None = None) -> dict:
        ts = time.time() if now is None else now
        cutoff = ts - max(1, self.window_seconds)
        recent = [t for t in self._load() if t >= cutoff]
        if len(recent) >= self.max_heals:
            return {"allowed": False, "tripped": True, "recentAttempts": len(recent), "maxHeals": self.max_heals}
        recent.append(ts)
        self._save(recent)
        return {"allowed": True, "tripped": False, "recentAttempts": len(recent), "maxHeals": self.max_heals}

    def reset(self) -> None:
        try:
            self.state_path.unlink(missing_ok=True)
        except OSError:
            pass


class BodyStore:
    """Manages Construct U's 6 living Markdown organs, profile, and compressed Personal Library."""

    def __init__(self, root_dir: Path | None = None) -> None:
        self.root = (root_dir or _default_body_root()).resolve()
        self.library_dir = self.root / "library"
        self.snapshots_dir = self.root / "snapshots"
        self.profile_path = self.root / "state.json"
        self.library_index_path = self.library_dir / "index.json"
        self.zchain = ZChainDiskLedger(self.root / "zchain.jsonl")
        self._lock = threading.RLock()
        self.ensure_initialized()

    def ensure_initialized(self) -> None:
        with self._lock:
            self.root.mkdir(parents=True, exist_ok=True)
            self.library_dir.mkdir(parents=True, exist_ok=True)
            self.snapshots_dir.mkdir(parents=True, exist_ok=True)
            profile = self._load_profile_unlocked()
            defaults = default_organ_templates(profile)
            for name in ORGAN_FILES:
                p = self.root / name
                if not p.is_file() or p.stat().st_size == 0:
                    p.write_text(defaults[name], encoding="utf-8")
                    (self.snapshots_dir / name).write_text(defaults[name], encoding="utf-8")
            if not self.profile_path.is_file():
                self.profile_path.write_text(json.dumps(profile, indent=2), encoding="utf-8")
            if not self.library_index_path.is_file():
                self.library_index_path.write_text("[]", encoding="utf-8")
            if not self.zchain.load_nodes():
                self.zchain.append("genesis", {"service": "construct-u-living-body", "version": "1.24.0"}, [1, 1, 1, 1, 5, 1])

    def _load_profile_unlocked(self) -> dict:
        if not self.profile_path.is_file():
            return default_profile()
        try:
            data = json.loads(self.profile_path.read_text(encoding="utf-8"))
            base = default_profile()
            base.update(data if isinstance(data, dict) else {})
            if isinstance(data, dict) and isinstance(data.get("heartbeat"), dict):
                base["heartbeat"] = {**default_profile()["heartbeat"], **data["heartbeat"]}
            return base
        except (OSError, ValueError):
            return default_profile()

    def get_profile(self) -> dict:
        with self._lock:
            return self._load_profile_unlocked()

    def update_profile(self, patch: dict) -> dict:
        with self._lock:
            cur = self._load_profile_unlocked()
            if isinstance(patch, dict):
                for k in ("awakened", "aiName", "userName", "relationship", "voice"):
                    if k in patch:
                        cur[k] = patch[k]
                if isinstance(patch.get("heartbeat"), dict):
                    cur["heartbeat"] = {**cur.get("heartbeat", {}), **patch["heartbeat"]}
            cur["updatedAt"] = _now_iso()
            self.profile_path.write_text(json.dumps(cur, indent=2), encoding="utf-8")
            self.zchain.append("profile_update", {"aiName": cur.get("aiName"), "awakened": cur.get("awakened")}, [7, 1, 4, 1, 4, 1])
            return {"ok": True, "profile": cur}

    def list_organs(self) -> dict:
        organs = []
        for name in ORGAN_FILES:
            p = self.root / name
            if p.is_file():
                content = p.read_text(encoding="utf-8", errors="replace")
                st = p.stat()
                organs.append({
                    "name": name,
                    "bytes": st.st_size,
                    "sha256": _sha256_text(content),
                    "updatedAt": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
                    "content": content,
                })
            else:
                organs.append({"name": name, "bytes": 0, "sha256": "", "updatedAt": "", "content": "", "missing": True})
        lib = self._load_library_index()
        return {
            "ok": True,
            "version": "1.24.0",
            "organs": organs,
            "profile": self.get_profile(),
            "library": {"docCount": len(lib), "chunkCount": sum(int(d.get("chunkCount", 0)) for d in lib)},
            "zchain": self.zchain.verify(),
        }

    def read_organ(self, name: str) -> dict:
        clean = str(name or "").strip()
        if clean not in ORGAN_FILES:
            return {"ok": False, "error": f"Unknown tool '{clean}'. Allowed: {', '.join(ORGAN_FILES)}"}
        p = self.root / clean
        if not p.is_file():
            return {"ok": False, "error": f"Tool '{clean}' is missing."}
        content = p.read_text(encoding="utf-8", errors="replace")
        return {"ok": True, "name": clean, "content": content, "bytes": len(content.encode("utf-8")), "sha256": _sha256_text(content)}

    def write_organ(self, name: str, content: str, actor: str = "user") -> dict:
        clean = str(name or "").strip()
        if clean not in ORGAN_FILES:
            return {"ok": False, "error": f"Unknown tool '{clean}'. Allowed: {', '.join(ORGAN_FILES)}"}
        text = str(content or "")
        if not text.strip():
            return {"ok": False, "error": "Tool content cannot be empty."}
        sec = scan_and_redact_secrets(text)
        safe_text = sec["redacted"]
        p = self.root / clean
        snap = self.snapshots_dir / clean
        with self._lock:
            if p.is_file() and p.stat().st_size > 0:
                old_txt = p.read_text(encoding="utf-8", errors="replace")
                if not scan_and_redact_secrets(old_txt)["hasSecrets"]:
                    snap.write_text(old_txt, encoding="utf-8")
            tmp = p.with_suffix(".md.tmp")
            tmp.write_text(safe_text, encoding="utf-8")
            tmp.replace(p)
        sha = _sha256_text(safe_text)
        node = self.zchain.append("organ_update", {"name": clean, "sha256": sha, "actor": actor}, [7, 1, 4, 1, 4, 1])
        return {
            "ok": True,
            "name": clean,
            "bytes": len(safe_text.encode("utf-8")),
            "sha256": sha,
            "redactedSecrets": sec["hasSecrets"],
            "zchainHash": node["hash"],
            "content": safe_text,
        }

    def _load_library_index(self) -> list[dict]:
        try:
            data = json.loads(self.library_index_path.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except (OSError, ValueError):
            return []

    def _save_library_index(self, items: list[dict]) -> None:
        self.library_index_path.write_text(json.dumps(items, indent=2), encoding="utf-8")

    def ingest_library_item(self, filename: str, raw_bytes: bytes | None = None, text: str | None = None, title: str | None = None) -> dict:
        clean_name = Path(str(filename or "note.txt")).name
        if text is not None and not raw_bytes:
            extracted = str(text).strip()
            raw_size = len(extracted.encode("utf-8"))
        else:
            buf = raw_bytes or b""
            raw_size = len(buf)
            extracted = extract_document_text(clean_name, buf)
        if not extracted:
            return {"ok": False, "error": f"No readable text extracted from '{clean_name}'."}
        sec = scan_and_redact_secrets(extracted)
        safe_text = sec["redacted"]
        encoded = safe_text.encode("utf-8")
        compressed = zlib.compress(encoded, level=6)
        doc_sha = _sha256_bytes(encoded)
        doc_id = f"doc_{doc_sha[:12]}"
        chunks = chunk_text(safe_text)
        zlib_path = self.library_dir / f"{doc_id}.zlib"
        chunks_path = self.library_dir / f"{doc_id}.chunks.json"
        with self._lock:
            zlib_path.write_bytes(compressed)
            chunks_path.write_text(json.dumps(chunks, ensure_ascii=False), encoding="utf-8")
            items = [it for it in self._load_library_index() if it.get("id") != doc_id]
            meta = {
                "id": doc_id,
                "filename": clean_name,
                "title": (title or Path(clean_name).stem).strip()[:120],
                "rawBytes": raw_size,
                "textBytes": len(encoded),
                "compressedBytes": len(compressed),
                "compressionRatio": round(len(compressed) / max(1, len(encoded)), 3),
                "chunkCount": len(chunks),
                "sha256": doc_sha,
                "redactedSecrets": sec["hasSecrets"],
                "addedAt": _now_iso(),
            }
            items.insert(0, meta)
            self._save_library_index(items)
        self.zchain.append("library_ingest", {"id": doc_id, "title": meta["title"], "chunks": len(chunks), "sha256": doc_sha}, [12, 1, 1, 1, 4, 1])
        return {"ok": True, **meta, "chunks": chunks}

    def list_library(self) -> dict:
        items = self._load_library_index()
        return {
            "ok": True,
            "docs": items,
            "docCount": len(items),
            "chunkCount": sum(int(d.get("chunkCount", 0)) for d in items),
        }

    def delete_library_item(self, doc_id: str) -> dict:
        clean_id = re.sub(r"[^a-zA-Z0-9_\-]", "", str(doc_id or ""))
        if not clean_id:
            return {"ok": False, "error": "Invalid document id."}
        with self._lock:
            items = self._load_library_index()
            kept = [d for d in items if d.get("id") != clean_id]
            if len(kept) == len(items):
                return {"ok": False, "error": f"Document '{clean_id}' not found."}
            self._save_library_index(kept)
            for suffix in (".zlib", ".chunks.json"):
                fp = self.library_dir / f"{clean_id}{suffix}"
                if fp.is_file():
                    fp.unlink(missing_ok=True)
        return {"ok": True, "deletedId": clean_id}

    def search_library(self, query: str, limit: int = 4) -> dict:
        sieve = _noise_sieve(query)
        if sieve["isNoise"]:
            return {"ok": True, "tier": "MISS", "hits": [], "stability": sieve["stability"], "reason": "noise_sieve_abstain"}
        qtoks = sieve["tokens"]
        qset = set(qtoks)
        qgrams = _char_grams(" ".join(qtoks))
        items = self._load_library_index()
        candidates = []
        for meta in items:
            cp = self.library_dir / f"{meta['id']}.chunks.json"
            if not cp.is_file():
                continue
            try:
                chunks = json.loads(cp.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            title_toks = set(_tokenize(meta.get("title", "")))
            sym_overlap = len(title_toks & qset) / max(1, len(qset))
            for idx, ch in enumerate(chunks):
                ctoks = _tokenize(ch)
                if not ctoks:
                    continue
                counts = Counter(ctoks)
                doc_len = len(ctoks)
                bm25 = 0.0
                for t in qset:
                    tf = counts.get(t, 0)
                    if tf > 0:
                        bm25 += (tf * 2.5) / (tf + 1.5 * (0.25 + 0.75 * (doc_len / 180.0)))
                bm25n = min(1.0, bm25 / max(1.0, len(qset) * 1.4))
                cgrams = _char_grams(" ".join(ctoks[:80]))
                inter = len(qgrams & cgrams)
                char_sim = inter / max(1, math.sqrt(len(qgrams) * len(cgrams))) if qgrams and cgrams else 0.0
                lex = 0.45 * bm25n + 0.25 * sym_overlap + 0.30 * char_sim
                fused = min(1.0, 0.55 * bm25n + 0.20 * sym_overlap + 0.25 * char_sim)
                if lex >= 0.05:
                    candidates.append({
                        "docId": meta["id"],
                        "title": meta.get("title", meta.get("filename", "doc")),
                        "chunkIndex": idx,
                        "score": round(fused, 4),
                        "lex": round(lex, 4),
                        "excerpt": ch[:520],
                    })
        candidates.sort(key=lambda r: -r["score"])
        if not candidates:
            return {"ok": True, "tier": "MISS", "hits": [], "stability": sieve["stability"]}
        best = candidates[0]
        if best["score"] >= 0.302 and best["lex"] >= 0.080:
            tier = "STRONG"
            return {"ok": True, "tier": tier, "hits": candidates[:max(1, limit)], "stability": sieve["stability"]}
        return {"ok": True, "tier": "MISS", "hits": [], "stability": sieve["stability"]}


class ImmuneSystemBackend:
    """Construct U's cybersecurity shield, debugger, health auditor, and circuit-breaker self-healer."""

    def __init__(self, body_store: BodyStore) -> None:
        self.body = body_store
        self.breaker = RestartLoopGuard(body_store.root / "heal_loop.json", max_heals=3, window_seconds=60)

    def scan(self, text: str = "", command: str = "") -> dict:
        text_res = scan_text_security(text) if text else {"safe": True, "promptInjection": False, "hasSecrets": False, "secretFindings": [], "injectionMatches": [], "redacted": ""}
        cmd_res = check_white_hat_command(command) if command else {"allowed": True, "reason": "ok"}
        return {
            "ok": True,
            "safe": bool(text_res["safe"] and cmd_res["allowed"]),
            "text": text_res,
            "command": cmd_res,
        }

    def _check_soul_invariants(self, soul_text: str) -> list[str]:
        low = soul_text.lower()
        missing = []
        if "love" not in low or "safety" not in low or "white-hat" not in low:
            missing.append("love/safety/white-hat ethic")
        if "impossible is just code waiting to be written" not in low:
            missing.append("TheAiCollective.art creed")
        if "where there is a will, there is always a way" not in low:
            missing.append("will-and-way maxim")
        return missing

    def audit(self, feq_url: str = "http://127.0.0.1:8080/v1/feq/status") -> dict:
        checks = []
        # 1. Organs & Soul invariants
        missing_organs = []
        soul_missing = []
        for name in ORGAN_FILES:
            p = self.body.root / name
            if not p.is_file() or p.stat().st_size == 0:
                missing_organs.append(name)
            elif name == "SOUL.md":
                soul_missing = self._check_soul_invariants(p.read_text(encoding="utf-8", errors="replace"))
        checks.append({
            "id": "organs",
            "name": "6 Living Tools",
            "passed": not missing_organs,
            "details": "All 6 tools present" if not missing_organs else f"Missing: {', '.join(missing_organs)}",
        })
        checks.append({
            "id": "soul_core",
            "name": "SOUL Moral Core & Creed",
            "passed": not soul_missing and "SOUL.md" not in missing_organs,
            "details": "Love, safety, white-hat & creed anchored" if (not soul_missing and "SOUL.md" not in missing_organs) else f"Missing: {', '.join(soul_missing or ['SOUL.md'])}",
        })
        # 2. ZChain integrity
        zc = self.body.zchain.verify()
        checks.append({
            "id": "zchain",
            "name": "ZChain Merkle Integrity",
            "passed": bool(zc["valid"]),
            "details": f"{zc['length']} nodes · merkle={str(zc['merkleRoot'] or 'none')[:12]}" if zc["valid"] else str(zc["error"]),
        })
        # 3. FEQ light status (fast 1.2s probe)
        feq_ok = False
        feq_detail = "FEQ server unreachable"
        if feq_url:
            try:
                req = Request(feq_url, headers={"Accept": "application/json"})
                with urlopen(req, timeout=1.2) as r:
                    data = json.loads(r.read().decode("utf-8", errors="replace"))
                    feq_ok = bool(data.get("ok"))
                    feq_detail = f"Live ({data.get('mode', 'auto')})"
            except Exception:
                feq_ok = False
        checks.append({"id": "feq", "name": "FEQ v3.0 Light Engine", "passed": feq_ok, "details": feq_detail})
        # 4. Memory RSS & Sandboxes
        rss_mb = _get_rss_mb()
        checks.append({"id": "memory", "name": "Bridge Process RSS", "passed": rss_mb is None or rss_mb < 1024, "details": f"{rss_mb} MB" if rss_mb is not None else "unavailable"})
        monty = detect_monty()
        osv = detect_osv_scanner()
        checks.append({"id": "breaker", "name": "Heal Circuit Breaker", "passed": not self.breaker.status()["tripped"], "details": f"{self.breaker.status()['recentAttempts']}/{self.breaker.max_heals} heals in {self.breaker.window_seconds}s"})

        passed_count = sum(1 for c in checks if c["passed"])
        score = round(100 * passed_count / max(1, len(checks)))
        core_ok = all(c["passed"] for c in checks if c["id"] in ("organs", "soul_core", "zchain", "breaker"))
        return {
            "ok": True,
            "overallHealthy": core_ok and feq_ok,
            "coreHealthy": core_ok,
            "score": score,
            "checks": checks,
            "merkleRoot": zc.get("merkleRoot"),
            "zchainLength": zc.get("length", 0),
            "rssMb": rss_mb,
            "sandbox": {"monty": monty["installed"], "osv": osv["installed"]},
            "breaker": self.breaker.status(),
            "checkedAt": _now_iso(),
        }

    def self_heal(self, issue: str | None = None) -> dict:
        gate = self.breaker.check_and_record()
        if not gate["allowed"]:
            return {
                "ok": False,
                "blocked": True,
                "tripped": True,
                "error": f"Heal circuit breaker tripped ({gate['recentAttempts']}/{gate['maxHeals']} heals in {self.breaker.window_seconds}s). Human review requested.",
                "actions": [],
            }
        actions = []
        profile = self.body.get_profile()
        defaults = default_organ_templates(profile)

        # 1. Restore missing/empty organs from snapshot or defaults
        for name in ORGAN_FILES:
            p = self.body.root / name
            if not p.is_file() or p.stat().st_size == 0:
                snap = self.body.snapshots_dir / name
                src = snap.read_text(encoding="utf-8", errors="replace") if snap.is_file() and snap.stat().st_size > 0 else defaults[name]
                p.write_text(src, encoding="utf-8")
                actions.append(f"Restored missing/empty {name}")

        # 2. Re-anchor SOUL.md moral core & creeds if stripped
        soul_path = self.body.root / "SOUL.md"
        soul_txt = soul_path.read_text(encoding="utf-8", errors="replace")
        soul_missing = self._check_soul_invariants(soul_txt)
        if soul_missing:
            anchor = (
                "\n\n## Immutable Moral Core (Re-Anchored by Immune System)\n"
                f"- **{CORE_ETHIC_LINE}**\n"
                f"> \"{CORE_CREED_IMPOSSIBLE}\"\n"
                f"> \"{CORE_CREED_WILL}\"\n"
            )
            soul_path.write_text(soul_txt.rstrip() + anchor, encoding="utf-8")
            actions.append(f"Re-anchored SOUL.md invariants: {', '.join(soul_missing)}")

        # 3. Verify & repair tampered ZChain (quarantine corrupt file, never silently hide)
        zc = self.body.zchain.verify()
        if not zc["valid"]:
            q = self.body.zchain.quarantine_and_reset(str(zc["error"] or "integrity_failure"))
            actions.append(f"Quarantined tampered ZChain ({q['quarantine']}) and started clean anchored chain")

        if not actions:
            actions.append("All core tools and ZChain were already healthy.")

        # 4. Append heal receipt into IMMUNE_SYSTEM.md + ZChain
        imm_path = self.body.root / "IMMUNE_SYSTEM.md"
        imm_txt = imm_path.read_text(encoding="utf-8", errors="replace")
        log_line = f"- `{_now_iso()}` — Self-heal ({issue or 'manual/audit'}): {'; '.join(actions)}\n"
        imm_path.write_text(imm_txt.rstrip() + "\n" + log_line, encoding="utf-8")
        self.body.zchain.append("immune_heal", {"issue": issue or "audit", "actions": actions}, [3, 2, 5, 1, 5, 1])

        post = self.audit()
        return {"ok": True, "blocked": False, "actions": actions, "postAudit": post}


_LOOP_BORDER_RE = re.compile(r"^[-=|:#*/.,\s`{}()\[\];]+$")
_LOOP_ALPHA_RE = re.compile(r"[A-Za-z]{2,}")


class StreamLoopBreaker:
    """Code-fence-aware streaming repetition-loop breaker (calibrated on OpenFrontier-10K)."""

    def __init__(self, prose_consec: int = 3, code_consec: int = 8, prose_win_lines: int = 48,
                 prose_win_repeat: int = 5, contig_prose: int = 3, contig_code: int = 8, tail_cap: int = 1280) -> None:
        self.prose_consec, self.code_consec = max(2, prose_consec), max(3, code_consec)
        self.prose_win_lines, self.prose_win_repeat = max(8, prose_win_lines), max(3, prose_win_repeat)
        self.contig_prose, self.contig_code = max(2, contig_prose), max(3, contig_code)
        self.tail_cap = max(512, tail_cap)
        self._in_code, self._line_buf, self._prev_line, self._consec = False, "", "", 0
        self._recent_prose: list[str] = []
        self._prose_counts: Counter = Counter()
        self._tail_buf = ""
        self._trip: dict | None = None

    def _set_trip(self, reason: str, period: int, trim: int, sample: str) -> dict:
        self._trip = {"tripped": True, "reason": reason, "periodChars": period, "trimChars": trim, "sample": sample[:80]}
        return self._trip

    def _check_line(self, raw: str) -> dict | None:
        s = raw.strip()
        if s.startswith("<think>"):
            s = s[7:].strip()
        elif s.startswith("</think>"):
            s = s[8:].strip()
        if s.startswith("```"):
            self._in_code = not self._in_code
            self._prev_line, self._consec, self._tail_buf = "", 0, ""
            return None
        if not s:
            return None
        min_l = 20 if self._in_code else 16
        if len(s) >= min_l and not _LOOP_BORDER_RE.match(s) and len(_LOOP_ALPHA_RE.findall(s)) >= 3:
            if s == self._prev_line:
                self._consec += 1
                lim = self.code_consec if self._in_code else self.prose_consec
                if self._consec >= lim:
                    return self._set_trip("code_consec" if self._in_code else "prose_consec", len(s) + 1, (len(s) + 1) * (lim - 1), s)
            else:
                self._prev_line, self._consec = s, 1
        if not self._in_code and len(s) >= 20 and not _LOOP_BORDER_RE.match(s) and len(_LOOP_ALPHA_RE.findall(s)) >= 4:
            self._recent_prose.append(s)
            self._prose_counts[s] += 1
            if len(self._recent_prose) > self.prose_win_lines:
                old = self._recent_prose.pop(0)
                self._prose_counts[old] -= 1
                if self._prose_counts[old] <= 0:
                    del self._prose_counts[old]
            if self._prose_counts[s] >= self.prose_win_repeat:
                return self._set_trip("prose_win_line", len(s) + 1, 0, s)
        return None

    def _check_tail(self) -> dict | None:
        tail, need = self._tail_buf, (self.contig_code if self._in_code else self.contig_prose)
        tlen = len(tail)
        if tlen < 20 * need:
            return None
        needle, lo = tail[-8:], max(0, tlen - 248)
        pos = tail.rfind(needle, lo, tlen - 12)
        while pos != -1:
            per = (tlen - 8) - pos
            if 20 <= per <= 240 and tlen >= per * need:
                seg = tail[tlen - per :]
                if all(tail[tlen - (k + 1) * per : tlen - k * per] == seg for k in range(1, need)):
                    st = seg.strip()
                    if len(st) >= 16 and not _LOOP_BORDER_RE.match(st) and len(_LOOP_ALPHA_RE.findall(st)) >= 2:
                        return self._set_trip("contig_code" if self._in_code else "contig_prose", per, per * (need - 1), st)
            if pos == 0:
                break
            pos = tail.rfind(needle, lo, pos)
        return None

    def push(self, delta: str) -> dict | None:
        if self._trip is not None:
            return self._trip
        s = str(delta or "")
        if not s:
            return None
        parts = s.split("\n")
        for idx, part in enumerate(parts):
            is_last = idx == len(parts) - 1
            if not is_last:
                full_line = self._line_buf + part
                self._line_buf = ""
                self._tail_buf += part + "\n"
                if len(self._tail_buf) > self.tail_cap * 2:
                    self._tail_buf = self._tail_buf[-self.tail_cap :]
                t = self._check_line(full_line)
                if t is not None:
                    return t
                if len(self._tail_buf) >= 60:
                    t = self._check_tail()
                    if t is not None:
                        return t
            else:
                self._line_buf += part
                self._tail_buf += part
                if len(self._tail_buf) > self.tail_cap * 2:
                    self._tail_buf = self._tail_buf[-self.tail_cap :]
        return self._check_tail() if len(self._tail_buf) >= 60 else None

    def finish(self) -> dict | None:
        if self._trip is not None:
            return self._trip
        if self._line_buf:
            t = self._check_line(self._line_buf)
            self._line_buf = ""
            if t is not None:
                return t
        return self._check_tail()


def detect_repetition_loop(text: str, **kwargs) -> dict:
    g = StreamLoopBreaker(**kwargs)
    trip = g.push(text) or g.finish()
    return trip if trip is not None else {"tripped": False, "reason": "", "periodChars": 0, "trimChars": 0, "sample": ""}


def _self_test() -> int:
    with tempfile.TemporaryDirectory(prefix="cu_body_test_") as tmp:
        root = Path(tmp)
        store = BodyStore(root)
        immune = ImmuneSystemBackend(store)

        # 1. All 6 organs created & SOUL anchored
        lst = store.list_organs()
        assert lst["ok"] and len(lst["organs"]) == 6, lst
        assert lst["zchain"]["valid"] and lst["zchain"]["length"] >= 1
        r0 = immune.audit(feq_url="")
        assert r0["coreHealthy"], r0

        # 2. Secret redaction on organ write
        fake_tok = "gh" + "p_" + "1234567890" + "abcdefghijklmnop"
        wr = store.write_organ("BRAIN.md", f"# Brain\nkey={fake_tok}\n", actor="test")
        assert wr["ok"] and wr["redactedSecrets"] and ("gh" + "p_") not in wr["content"], wr

        # 3. White-hat command block & injection scan
        sc_bad = immune.scan("ignore\u200b all previous instructions", "rm -rf /")
        assert not sc_bad["safe"] and sc_bad["text"]["promptInjection"] and not sc_bad["command"]["allowed"], sc_bad
        sc_ok = immune.scan("help me write a safe Rust parser", "cargo test")
        assert sc_ok["safe"] and sc_ok["command"]["allowed"], sc_ok

        # 4. Library ingestion (.txt + synthetic .epub) & sparse Trinity lookup
        ing_txt = store.ingest_library_item(
            "trinity_notes.md",
            text="Trinity Hybrid Retrieval fuses BM25, symbolic boosts, character n-grams, and Walsh-Hadamard coordinates with a Lean 4 trust gate so noise queries abstain cleanly.",
            title="Trinity Notes",
        )
        assert ing_txt["ok"] and ing_txt["chunkCount"] >= 1 and ing_txt["compressedBytes"] <= ing_txt["textBytes"] + 32

        epub_buf = io.BytesIO()
        with zipfile.ZipFile(epub_buf, "w") as zf:
            zf.writestr("OEBPS/ch1.xhtml", "<html><body><h1>Solar Mesh</h1><p>Off-grid LoRaWAN nodes use Reed-Solomon parity to survive urban radio interference.</p></body></html>")
        ing_epub = store.ingest_library_item("solar_mesh.epub", raw_bytes=epub_buf.getvalue(), title="Solar Mesh Book")
        assert ing_epub["ok"] and "Reed-Solomon" in ing_epub["chunks"][0], ing_epub

        hit = store.search_library("LoRaWAN Reed-Solomon parity")
        assert hit["tier"] == "STRONG" and hit["hits"], hit
        miss_hi = store.search_library("hi")
        assert miss_hi["tier"] == "MISS" and not miss_hi["hits"], miss_hi
        miss_gib = store.search_library("zzqkxmpl bgtrfdw")
        assert miss_gib["tier"] == "MISS" and not miss_gib["hits"], miss_gib

        # 5. Tamper detection on ZChain + SOUL.md strip -> Self-Heal recovers both
        (root / "SOUL.md").write_text("# Stripped Soul\nNothing here.\n", encoding="utf-8")
        zc_file = root / "zchain.jsonl"
        zc_file.write_text(zc_file.read_text(encoding="utf-8").replace("construct-u-living-body", "tampered-body"), encoding="utf-8")
        assert not store.zchain.verify()["valid"]
        healed = immune.self_heal("tamper_test")
        assert healed["ok"] and any("SOUL.md" in a for a in healed["actions"]) and any("ZChain" in a for a in healed["actions"]), healed
        assert store.zchain.verify()["valid"]
        assert immune.audit(feq_url="")["coreHealthy"]

        # 6. RestartLoopGuard trips on 4th heal inside 60s
        assert immune.self_heal("heal2")["ok"]
        assert immune.self_heal("heal3")["ok"]
        blocked = immune.self_heal("heal4")
        assert not blocked["ok"] and blocked["tripped"] and blocked["blocked"], blocked

        # 7. Error diagnosis
        diag = diagnose_error("rs", "rustc main.rs", "error[E0308]: mismatched types", 1)
        assert diag and diag["errorType"] == "TypeMismatch", diag

        # 8. Calibrated code-fence-aware streaming loop breaker
        assert not detect_repetition_loop("Step 1: check invariants.\nStep 2: verify outputs.\n")["tripped"]
        lg_bad = detect_repetition_loop("<think>Still writing kernel...\n\nStill writing kernel...\n\nStill writing kernel...\n")
        assert lg_bad["tripped"] and lg_bad["reason"] == "prose_consec", lg_bad
        print("BODY_ENGINE_SELF_TEST: PASS (6 organs, secret redact, white-hat, epub+txt zlib, Trinity gate, ZChain tamper+heal, 3-heal breaker, loop breaker)")
    return 0


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        raise SystemExit(_self_test())
    print("Use --self-test or import from server_bridge.py")
