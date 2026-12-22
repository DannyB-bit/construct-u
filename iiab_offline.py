#!/usr/bin/env python3
"""Construct U — Robust Offline Internet-in-a-Box (IIAB) / Kiwix LAN Knowledge Connector."""
from __future__ import annotations

import html
import ipaddress
import os
import re
import threading
import time
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen

DEFAULT_CANDIDATES = [
    os.environ.get("IIAB_URL", "").strip(),
    "http://192.168.1.207:8080",
    "http://box.lan",
    "http://127.0.0.1:8080",
]
HTTP_TIMEOUT = 2.5

RECOMMENDED_ZIMS = [
    {"id": "wikipedia", "name": "Wikipedia (Mini / Maxi)", "category": "Encyclopedia", "note": "Core offline knowledge base for general QA & RAG"},
    {"id": "stackoverflow", "name": "StackOverflow", "category": "Coding", "note": "Offline Q&A mirroring high-value engineering fixes"},
    {"id": "devdocs", "name": "DevDocs / MDN", "category": "Docs", "note": "Rust, C++, JS/TS, React, Node.js, Go & Web API docs"},
    {"id": "gutenberg", "name": "Project Gutenberg", "category": "Books", "note": "Classic literature & public-domain reference texts"},
    {"id": "khanacademy", "name": "Khan Academy", "category": "STEM", "note": "Offline math, physics & CS learning modules"},
    {"id": "openstreetmap", "name": "OpenStreetMap / Maps", "category": "Geo", "note": "Offline regional & world maps"},
]


def is_allowed_lan_url(raw_url: str) -> bool:
    """SSRF guard: allow only http/https targeting loopback, .lan/.local, or RFC1918 private LAN."""
    try:
        p = urlparse(str(raw_url or "").strip())
        if p.scheme not in ("http", "https") or not p.hostname:
            return False
        host = p.hostname.lower().rstrip(".")
        if host in ("localhost", "127.0.0.1", "::1") or host.endswith((".lan", ".local")):
            return True
        ip = ipaddress.ip_address(host)
        return ip.is_loopback or ip.is_private
    except ValueError:
        return False


def _normalize_base(url: str) -> str:
    return str(url or "").strip().rstrip("/")


def _fetch_text(url: str, timeout: float = HTTP_TIMEOUT) -> str:
    req = Request(url, headers={"User-Agent": "Construct-U-IIAB/1.16.0", "Accept": "application/atom+xml,text/html,*/*"})
    with urlopen(req, timeout=timeout) as resp:
        return resp.read(512_000).decode("utf-8", errors="replace")


def parse_opds_entries(xml_text: str, limit: int = 24) -> list[dict]:
    books: list[dict] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return books
    for entry in root.iter():
        if not entry.tag.endswith("entry"):
            continue
        item = {"id": "", "name": "", "title": "", "summary": "", "language": "", "articleCount": 0}
        for child in entry:
            tag = child.tag.split("}", 1)[-1]
            txt = (child.text or "").strip()
            if tag == "id":
                item["id"] = txt
            elif tag == "name":
                item["name"] = txt
            elif tag == "title":
                item["title"] = txt
            elif tag == "summary":
                item["summary"] = txt[:180]
            elif tag == "language":
                item["language"] = txt
            elif tag == "articleCount" and txt.isdigit():
                item["articleCount"] = int(txt)
        if item["title"] or item["name"]:
            books.append(item)
            if len(books) >= limit:
                break
    return books


def parse_kiwix_search_html(raw_html: str, base_url: str, limit: int = 8) -> list[dict]:
    """Extract clean result entries from Kiwix /search HTML output."""
    hits: list[dict] = []
    # Matches Kiwix result anchors inside <li> blocks or direct href="/content/..." / "/<book>/A/..."
    blocks = re.findall(r"<li[^>]*>([\s\S]*?)</li>", raw_html, flags=re.I)
    if not blocks:
        blocks = [raw_html]
    seen: set[str] = set()
    for blk in blocks:
        m = re.search(r'<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)</a>', blk, flags=re.I)
        if not m:
            continue
        href = html.unescape(m.group(1).strip())
        if href.startswith(("javascript:", "#", "/search")):
            continue
        title = re.sub(r"<[^>]+>", "", html.unescape(m.group(2))).strip()
        if not title:
            continue
        full_url = href if href.startswith(("http://", "https://")) else f"{base_url}/{href.lstrip('/')}"
        if full_url in seen:
            continue
        seen.add(full_url)
        snip_m = re.search(r"<cite[^>]*>[\s\S]*?</cite>|<div[^>]*>([\s\S]*?)</div>|<p[^>]*>([\s\S]*?)</p>", blk, flags=re.I)
        raw_snip = (snip_m.group(1) or snip_m.group(2) or "") if snip_m else ""
        snippet = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(raw_snip))).strip()[:220]
        hits.append({"title": title[:140], "url": full_url, "snippet": snippet, "source": "IIAB Offline"})
        if len(hits) >= limit:
            break
    return hits


def detect_iiab(base_url: str | None = None) -> dict:
    candidates = [_normalize_base(base_url)] if base_url else [_normalize_base(u) for u in DEFAULT_CANDIDATES if u]
    probed = []
    for cand in candidates:
        if not cand:
            continue
        if not is_allowed_lan_url(cand):
            probed.append({"url": cand, "reachable": False, "error": "Blocked by LAN/localhost SSRF allowlist"})
            continue
        t0 = time.perf_counter()
        try:
            xml = _fetch_text(f"{cand}/catalog/v2/entries?count=24", timeout=HTTP_TIMEOUT)
            books = parse_opds_entries(xml)
            return {
                "ok": True, "reachable": True, "baseUrl": cand,
                "latencyMs": round((time.perf_counter() - t0) * 1000),
                "bookCount": len(books), "books": books,
                "recommendedZims": RECOMMENDED_ZIMS, "repo": "https://github.com/iiab/iiab",
            }
        except (HTTPError, URLError, TimeoutError, OSError) as exc:
            probed.append({"url": cand, "reachable": False, "error": str(exc)})
    return {
        "ok": True, "reachable": False, "baseUrl": candidates[0] if candidates else None,
        "bookCount": 0, "books": [], "probed": probed,
        "recommendedZims": RECOMMENDED_ZIMS, "repo": "https://github.com/iiab/iiab",
        "install": "curl iiab.io/install.txt | bash  # on Raspberry Pi OS 64-bit",
    }


def search_kiwix(query: str, base_url: str | None = None, book: str = "", limit: int = 8) -> dict:
    q = str(query or "").strip()
    if not q:
        return {"ok": False, "reachable": False, "error": "Empty query", "results": []}
    target = _normalize_base(base_url or os.environ.get("IIAB_URL", "") or "http://192.168.1.207:8080")
    if not is_allowed_lan_url(target):
        return {"ok": False, "reachable": False, "error": "URL blocked by LAN/localhost SSRF allowlist", "results": []}
    lim = max(1, min(20, int(limit)))
    bparam = f"&books.name={quote(book)}" if book else ""
    search_url = f"{target}/search?pattern={quote(q)}{bparam}&pageLength={lim}"
    t0 = time.perf_counter()
    try:
        raw = _fetch_text(search_url, timeout=HTTP_TIMEOUT)
        results = parse_kiwix_search_html(raw, target, limit=lim)
        return {
            "ok": True, "reachable": True, "baseUrl": target, "query": q,
            "latencyMs": round((time.perf_counter() - t0) * 1000),
            "resultCount": len(results), "results": results,
        }
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        return {
            "ok": False, "reachable": False, "baseUrl": target, "query": q,
            "error": str(exc), "results": [],
        }


def _self_test() -> int:
    assert is_allowed_lan_url("http://127.0.0.1:8080") is True
    assert is_allowed_lan_url("http://192.168.1.207:8080") is True
    assert is_allowed_lan_url("http://box.lan") is True
    assert is_allowed_lan_url("http://example.com") is False

    sample_opds = """<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>z1</id><name>wikipedia_en_mini</name><title>Wikipedia Mini</title><summary>Offline encyc</summary><language>eng</language><articleCount>1234</articleCount></entry></feed>"""
    sample_html = """<ul><li><a href="/content/wikipedia_en_mini/A/Rust">Rust (language)</a><div>Systems language focused on safety.</div></li></ul>"""

    class _MockKiwix(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            if self.path.startswith("/catalog/"):
                body = sample_opds.encode("utf-8")
                ctype = "application/atom+xml"
            else:
                body = sample_html.encode("utf-8")
                ctype = "text/html"
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def log_message(self, *args) -> None:
            pass

    srv = HTTPServer(("127.0.0.1", 0), _MockKiwix)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    try:
        base = f"http://127.0.0.1:{port}"
        st = detect_iiab(base)
        assert st["reachable"] and st["bookCount"] == 1 and st["books"][0]["title"] == "Wikipedia Mini", st
        sr = search_kiwix("Rust", base)
        assert sr["reachable"] and sr["resultCount"] == 1 and "Rust (language)" in sr["results"][0]["title"], sr
        bad = search_kiwix("Rust", "http://example.com")
        assert not bad["ok"] and "SSRF" in bad["error"], bad
    finally:
        srv.shutdown()
        srv.server_close()
    print("IIAB_OFFLINE_SELF_TEST: PASS (OPDS, search HTML, SSRF guard)")
    return 0


if __name__ == "__main__":
    raise SystemExit(_self_test())
