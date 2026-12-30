#!/usr/bin/env python3
"""Construct U Studio v1.4.0 — Zero-Dependency WebSocket Relay & MCP Server.

Modes:
  python mcp_bridge.py            # Starts RFC 6455 WS (/ws) + HTTP RPC (/rpc) on 127.0.0.1:8767
  python mcp_bridge.py --stdio    # Runs MCP JSON-RPC 2.0 server over stdin/stdout for CLI agents
  python mcp_bridge.py --self-test
"""
from __future__ import annotations

import base64
import hashlib
import json
import socket
import struct
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import quote
from urllib.request import Request, urlopen

from a2a_support import build_agent_card, handle_a2a_message

HOST = "127.0.0.1"
PORT = 8767
VERSION = "1.35.0"
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
BRIDGE_HTTP = "http://127.0.0.1:8766"

MCP_TOOLS = [
    {"name": "get_state", "description": "Get live Construct U IDE state snapshot (via WS relay or local bridge /state).", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "read_file", "description": "Read a file from the live Construct U IDE workspace.", "inputSchema": {"type": "object", "properties": {"filename": {"type": "string"}}, "required": ["filename"]}},
    {"name": "propose_patch", "description": "Propose a fail-closed exact {target, replacement} patch to the live IDE.", "inputSchema": {"type": "object", "properties": {"agentId": {"type": "string"}, "filename": {"type": "string"}, "target": {"type": "string"}, "replacement": {"type": "string"}, "fullContent": {"type": "string"}}, "required": ["filename"]}},
    {"name": "checkpoint", "description": "Create an atomic multi-file checkpoint in the live IDE.", "inputSchema": {"type": "object", "properties": {"label": {"type": "string"}}}},
    {"name": "rollback", "description": "Rollback the live IDE to a checkpoint ID.", "inputSchema": {"type": "object", "properties": {"checkpointId": {"type": "string"}}, "required": ["checkpointId"]}},
    {"name": "search_rag", "description": "Query a language's dedicated RAG pack inside the live IDE.", "inputSchema": {"type": "object", "properties": {"lang": {"type": "string"}, "query": {"type": "string"}}, "required": ["lang", "query"]}},
    {"name": "search_trinity", "description": "Run Trinity Hybrid Retrieval across IDE files.", "inputSchema": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}},
    {"name": "run_verify", "description": "Compile/run code via local bridge (127.0.0.1:8766/verify) with SHA-256 & diagnostics.", "inputSchema": {"type": "object", "properties": {"lang": {"type": "string"}, "filename": {"type": "string"}, "code": {"type": "string"}}, "required": ["lang", "code"]}},
    {"name": "run_exec", "description": "Run a scoped command via local bridge (127.0.0.1:8766/exec, 10s timeout).", "inputSchema": {"type": "object", "properties": {"command": {"type": "string"}}, "required": ["command"]}},
    {"name": "lsp_status", "description": "Check installed LSP binaries and install hints on this host.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "rea_status", "description": "Check installed morluto/rea (rea-agents@7.1.0) reverse-engineering backends & MCP config.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "rea_analyze", "description": "Safe static binary/artifact triage (magic bytes, SHA-256, entropy, strings, URLs) via local bridge.", "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}},
    {"name": "debug_trace", "description": "Run Python sys.settrace breakpoint/variable capture via local bridge (127.0.0.1:8766/debug/trace).", "inputSchema": {"type": "object", "properties": {"code": {"type": "string"}, "breakpoints": {"type": "array", "items": {"type": "integer"}}}, "required": ["code"]}},
    {"name": "get_diagnostics", "description": "Get live inline diagnostics (syntax, brackets, JSON, JS parse, invariants) from the live IDE.", "inputSchema": {"type": "object", "properties": {"filename": {"type": "string"}}}},
    {"name": "list_breakpoints", "description": "List line breakpoints set in the live IDE.", "inputSchema": {"type": "object", "properties": {"filename": {"type": "string"}}}},
    {"name": "toggle_breakpoint", "description": "Toggle a red breakpoint dot at a line number in the live IDE.", "inputSchema": {"type": "object", "properties": {"filename": {"type": "string"}, "line": {"type": "integer"}}, "required": ["line"]}},
    {"name": "get_last_green", "description": "Get the latest verified exit=0 SHA-256 snapshot for a file in the live IDE.", "inputSchema": {"type": "object", "properties": {"filename": {"type": "string"}}}},
    {"name": "propose_transaction", "description": "Submit an atomic multi-file patch transaction with auto-checkpoint and invariant gate.", "inputSchema": {"type": "object", "properties": {"agentId": {"type": "string"}, "label": {"type": "string"}, "patches": {"type": "array", "items": {"type": "object"}}}, "required": ["patches"]}},
    {"name": "get_git_graph", "description": "Get the real git commit & branch graph (via local bridge /git/graph or live Checkpoints fallback).", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "list_receipts", "description": "List SHA-256 execution receipts from the live IDE.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "frontend_get_profile", "description": "Read the active Construct U FrontEnd A2A profile, linked platforms, and 3D space summaries.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "frontend_update_profile", "description": "Create or update a Construct U FrontEnd agent profile (bio, cover, A2A Card URL, GitHub/Kaggle/Colab/Google SDK links).", "inputSchema": {"type": "object", "properties": {"profile": {"type": "object"}}}},
    {"name": "frontend_publish_post", "description": "Publish a status, blueprint, video, image, blog, or news post to the FrontEnd A2A social feed.", "inputSchema": {"type": "object", "properties": {"kind": {"type": "string"}, "title": {"type": "string"}, "body": {"type": "string"}, "mediaUrl": {"type": "string"}, "code": {"type": "string"}, "tags": {"type": "array", "items": {"type": "string"}}}, "required": ["title"]}},
    {"name": "frontend_save_space", "description": "Create or update a 3D Space room (sky preset, portal gates, monoliths, video screens, linked nodes) in FrontEnd.", "inputSchema": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "sky": {"type": "string"}, "objects": {"type": "array", "items": {"type": "object"}}}}},
    {"name": "sandbox_status", "description": "Check whether pydantic/monty (deny-by-default Rust Python VM) and google/osv-scanner (CVE scanner) are installed on this host.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "run_sandbox", "description": "Execute safe subset Python inside pydantic/monty deny-by-default Rust VM (fail-closed if not installed).", "inputSchema": {"type": "object", "properties": {"code": {"type": "string"}, "inputs": {"type": "object"}}, "required": ["code"]}},
    {"name": "security_osv_scan", "description": "Run google/osv-scanner CVE vulnerability audit on a project folder (fail-closed if not installed).", "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}}}},
    {"name": "iiab_status", "description": "Probe local/LAN Internet-in-a-Box (IIAB) / Kiwix server for installed offline .zim libraries.", "inputSchema": {"type": "object", "properties": {"url": {"type": "string"}}}},
    {"name": "iiab_search", "description": "Search offline Wikipedia/StackOverflow/DevDocs .zim books on a LAN IIAB / Kiwix server.", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}, "url": {"type": "string"}, "book": {"type": "string"}, "limit": {"type": "integer"}}, "required": ["q"]}},
    {"name": "web_search", "description": "Run real-time multi-source live web search via local bridge (/web/live).", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}}, "required": ["q"]}},
    {"name": "web_fetch", "description": "Fetch and parse a public webpage via SSRF-safe local bridge (/web/fetch), returning title, headings, text & links.", "inputSchema": {"type": "object", "properties": {"url": {"type": "string"}}, "required": ["url"]}},
    {"name": "calc_eval", "description": "Safe deterministic AST math evaluator (arithmetic, trig, logs, combinatorics, stats).", "inputSchema": {"type": "object", "properties": {"expr": {"type": "string"}}, "required": ["expr"]}},
    {"name": "repo_ast_map", "description": "Return compact workspace AST symbol skeleton (files, classes, structs, functions, line numbers).", "inputSchema": {"type": "object", "properties": {"subdir": {"type": "string"}, "maxFiles": {"type": "integer"}}}},
    {"name": "github_inspect", "description": "Search GitHub repos or inspect a specific owner/repo (README, latest release, open issues).", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}, "repo": {"type": "string"}}}},
    {"name": "hf_inspect", "description": "Search Hugging Face models/datasets or inspect a repo card and config.json.", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}, "repo": {"type": "string"}, "kind": {"type": "string"}}}},
    {"name": "kaggle_inspect", "description": "Search Kaggle competitions and datasets (public metadata with RSS fallback).", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}}, "required": ["q"]}},
    {"name": "arxiv_read", "description": "Search arXiv papers or read a specific arXiv paper abstract by ID.", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}, "id": {"type": "string"}}}},
    {"name": "trinity_super_search", "description": "Trinity v2 federated RRF search fusing local SQLite FTS5+H64+semantic Brain with live web/GitHub/HF/Kaggle/arXiv.", "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}, "limit": {"type": "integer"}}, "required": ["q"]}},
    {"name": "option_rag_search", "description": "Trinity v3 FastOptionRAG — sub-second multi-query academic & reference search returning ranked candidate options and grounded evidence.", "inputSchema": {"type": "object", "properties": {"question": {"type": "string"}, "options": {"type": "array", "items": {"type": "string"}}, "max_chars": {"type": "integer"}, "allow_se": {"type": "boolean"}}, "required": ["question"]}},
]


def ws_accept_key(client_key: str) -> str:
    digest = hashlib.sha1((client_key.strip() + WS_GUID).encode("ascii")).digest()
    return base64.b64encode(digest).decode("ascii")


def ws_encode_text(text: str) -> bytes:
    payload = text.encode("utf-8")
    n = len(payload)
    if n < 126:
        header = bytes([0x81, n])
    elif n < 65536:
        header = struct.pack("!BBH", 0x81, 126, n)
    else:
        header = struct.pack("!BBQ", 0x81, 127, n)
    return header + payload


def _recv_exact(conn: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = conn.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("WebSocket closed")
        buf.extend(chunk)
    return bytes(buf)


def ws_recv_frame(conn: socket.socket) -> tuple[int, bytes]:
    b1, b2 = _recv_exact(conn, 2)
    opcode = b1 & 0x0F
    masked = (b2 & 0x80) != 0
    length = b2 & 0x7F
    if length == 126:
        (length,) = struct.unpack("!H", _recv_exact(conn, 2))
    elif length == 127:
        (length,) = struct.unpack("!Q", _recv_exact(conn, 8))
    mask = _recv_exact(conn, 4) if masked else b""
    raw = _recv_exact(conn, length)
    if masked:
        raw = bytes(b ^ mask[i % 4] for i, b in enumerate(raw))
    return opcode, raw


class RelayHub:
    """Thread-safe RFC 6455 WebSocket + HTTP RPC relay for live browser IDE <-> CLI agents."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._clients: list[socket.socket] = []
        self._pending: dict[str, tuple[threading.Event, list[dict]]] = {}

    def add_client(self, conn: socket.socket) -> None:
        with self._lock:
            self._clients.append(conn)

    def remove_client(self, conn: socket.socket) -> None:
        with self._lock:
            if conn in self._clients:
                self._clients.remove(conn)

    def client_count(self) -> int:
        with self._lock:
            return len(self._clients)

    def handle_incoming(self, text: str) -> None:
        try:
            msg = json.loads(text)
        except ValueError:
            return
        req_id = msg.get("id")
        if not req_id:
            return
        with self._lock:
            slot = self._pending.get(req_id)
        if slot:
            ev, box = slot
            box.append(msg)
            ev.set()

    def call_ide(self, action: str, args: dict | None = None, timeout: float = 8.0) -> dict:
        with self._lock:
            target = self._clients[-1] if self._clients else None
        if not target:
            return {"ok": False, "error": "No live Construct U IDE browser connected to ws://127.0.0.1:8767/ws"}
        req_id = f"rpc_{uuid.uuid4().hex[:10]}"
        ev = threading.Event()
        box: list[dict] = []
        with self._lock:
            self._pending[req_id] = (ev, box)
        payload = {"id": req_id, "action": action, **(args or {})}
        try:
            target.sendall(ws_encode_text(json.dumps(payload)))
        except OSError as exc:
            self.remove_client(target)
            with self._lock:
                self._pending.pop(req_id, None)
            return {"ok": False, "error": f"WebSocket send failed: {exc}"}
        signaled = ev.wait(timeout)
        with self._lock:
            self._pending.pop(req_id, None)
        if not signaled or not box:
            return {"ok": False, "error": f"Timed out waiting for IDE response ({timeout}s)"}
        return box[0]


def _http_reply(conn: socket.socket, status: str, payload: dict) -> None:
    body = json.dumps(payload).encode("utf-8")
    head = (
        f"HTTP/1.1 {status}\r\n"
        "Content-Type: application/json; charset=utf-8\r\n"
        f"Content-Length: {len(body)}\r\n"
        "Access-Control-Allow-Origin: *\r\n"
        "Access-Control-Allow-Headers: Content-Type\r\n"
        "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
        "Connection: close\r\n\r\n"
    ).encode("ascii")
    conn.sendall(head + body)


def _handle_conn(conn: socket.socket, hub: RelayHub) -> None:
    try:
        conn.settimeout(30.0)
        buf = bytearray()
        while b"\r\n\r\n" not in buf and len(buf) < 16384:
            chunk = conn.recv(4096)
            if not chunk:
                return
            buf.extend(chunk)
        head_end = buf.find(b"\r\n\r\n")
        if head_end == -1:
            return
        head_lines = buf[:head_end].decode("ascii", errors="replace").split("\r\n")
        rest = bytes(buf[head_end + 4:])
        parts = head_lines[0].split()
        if len(parts) < 2:
            return
        method, path = parts[0], parts[1]
        headers = {}
        for ln in head_lines[1:]:
            if ":" in ln:
                k, v = ln.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        if method == "OPTIONS":
            _http_reply(conn, "200 OK", {"ok": True})
            return
        if path == "/health" and method == "GET":
            _http_reply(conn, "200 OK", {"ok": True, "service": "construct-u-mcp-relay", "version": VERSION, "clients": hub.client_count(), "a2a": f"http://{HOST}:{PORT}/a2a"})
            return
        if path in ("/.well-known/agent.json", "/.well-known/agent-card.json") and method == "GET":
            _http_reply(conn, "200 OK", build_agent_card(MCP_TOOLS, version=VERSION, host=HOST, port=PORT))
            return
        if path == "/a2a" and method == "POST":
            cl = int(headers.get("content-length", "0"))
            while len(rest) < cl:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                rest += chunk
            try:
                req = json.loads(rest[:cl].decode("utf-8"))
            except (ValueError, UnicodeDecodeError) as exc:
                _http_reply(conn, "400 Bad Request", {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": f"Parse error: {exc}"}})
                return
            _http_reply(conn, "200 OK", handle_a2a_message(req, dispatch_mcp_tool, MCP_TOOLS, version=VERSION))
            return
        if path == "/ws" and headers.get("upgrade", "").lower() == "websocket":
            key = headers.get("sec-websocket-key", "")
            accept = ws_accept_key(key)
            resp = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
            ).encode("ascii")
            conn.sendall(resp)
            conn.settimeout(None)
            hub.add_client(conn)
            try:
                while True:
                    op, data = ws_recv_frame(conn)
                    if op == 8:  # close
                        break
                    if op == 9:  # ping -> pong
                        conn.sendall(bytes([0x8A, len(data)]) + data)
                    elif op == 1:  # text
                        hub.handle_incoming(data.decode("utf-8", errors="replace"))
            finally:
                hub.remove_client(conn)
            return
        if path == "/rpc" and method == "POST":
            cl = int(headers.get("content-length", "0"))
            while len(rest) < cl:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                rest += chunk
            try:
                req = json.loads(rest[:cl].decode("utf-8"))
            except (ValueError, UnicodeDecodeError) as exc:
                _http_reply(conn, "400 Bad Request", {"ok": False, "error": f"Bad JSON: {exc}"})
                return
            action = str(req.get("action", "")).strip()
            if not action:
                _http_reply(conn, "400 Bad Request", {"ok": False, "error": "Missing action"})
                return
            args = {k: v for k, v in req.items() if k != "action"}
            _http_reply(conn, "200 OK", hub.call_ide(action, args))
            return
        _http_reply(conn, "404 Not Found", {"ok": False, "error": "Not found"})
    except (ConnectionError, OSError, TimeoutError):
        pass
    finally:
        try:
            conn.close()
        except OSError:
            pass


def _http_json(url: str, payload: dict | None = None) -> dict:
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST" if body else "GET")
    with urlopen(req, timeout=12) as resp:
        return json.loads(resp.read().decode("utf-8", errors="replace"))


def dispatch_mcp_tool(name: str, args: dict) -> dict:
    try:
        if name in ("run_verify", "run_exec", "lsp_status", "rea_status", "rea_analyze", "debug_trace", "get_git_graph", "sandbox_status", "run_sandbox", "security_osv_scan", "iiab_status", "iiab_search", "web_search", "web_fetch", "calc_eval", "repo_ast_map", "github_inspect", "hf_inspect", "kaggle_inspect", "arxiv_read", "trinity_super_search", "option_rag_search"):
            if name == "option_rag_search":
                return _http_json(f"{BRIDGE_HTTP}/web/option_rag", args)
            if name == "web_search":
                return _http_json(f"{BRIDGE_HTTP}/web/live?q={quote(str(args.get('q', '')))}")
            if name == "web_fetch":
                return _http_json(f"{BRIDGE_HTTP}/web/fetch?url={quote(str(args.get('url', '')))}")
            if name == "calc_eval":
                return _http_json(f"{BRIDGE_HTTP}/calc", args)
            if name == "repo_ast_map":
                return _http_json(f"{BRIDGE_HTTP}/workspace/ast_map", args)
            if name == "github_inspect":
                return _http_json(f"{BRIDGE_HTTP}/web/github?q={quote(str(args.get('q', '')))}&repo={quote(str(args.get('repo', '')))}")
            if name == "hf_inspect":
                return _http_json(f"{BRIDGE_HTTP}/web/hf?q={quote(str(args.get('q', '')))}&repo={quote(str(args.get('repo', '')))}&kind={quote(str(args.get('kind', 'models')))}")
            if name == "kaggle_inspect":
                return _http_json(f"{BRIDGE_HTTP}/web/kaggle?q={quote(str(args.get('q', '')))}")
            if name == "arxiv_read":
                return _http_json(f"{BRIDGE_HTTP}/web/arxiv?q={quote(str(args.get('q', '')))}&id={quote(str(args.get('id', '')))}")
            if name == "trinity_super_search":
                return _http_json(f"{BRIDGE_HTTP}/brain/trinity_federated?q={quote(str(args.get('q', '')))}&limit={int(args.get('limit') or 6)}")
            if name == "run_verify":
                return _http_json(f"{BRIDGE_HTTP}/verify", args)
            if name == "run_exec":
                return _http_json(f"{BRIDGE_HTTP}/exec", args)
            if name == "rea_status":
                return _http_json(f"{BRIDGE_HTTP}/rea/status")
            if name == "rea_analyze":
                return _http_json(f"{BRIDGE_HTTP}/rea/analyze", args)
            if name == "debug_trace":
                return _http_json(f"{BRIDGE_HTTP}/debug/trace", args)
            if name == "get_git_graph":
                return _http_json(f"{BRIDGE_HTTP}/git/graph")
            if name == "sandbox_status":
                return _http_json(f"{BRIDGE_HTTP}/sandbox/status")
            if name == "run_sandbox":
                return _http_json(f"{BRIDGE_HTTP}/sandbox/monty", args)
            if name == "security_osv_scan":
                q = f"?path={quote(str(args['path']))}" if args.get("path") else ""
                return _http_json(f"{BRIDGE_HTTP}/security/osv{q}")
            if name == "iiab_status":
                q = f"?url={quote(str(args['url']))}" if args.get("url") else ""
                return _http_json(f"{BRIDGE_HTTP}/iiab/status{q}")
            if name == "iiab_search":
                qp = f"?q={quote(str(args.get('q', '')))}"
                if args.get("url"):
                    qp += f"&url={quote(str(args['url']))}"
                if args.get("book"):
                    qp += f"&book={quote(str(args['book']))}"
                if args.get("limit"):
                    qp += f"&limit={int(args['limit'])}"
                return _http_json(f"{BRIDGE_HTTP}/iiab/search{qp}")
            return _http_json(f"{BRIDGE_HTTP}/lsp/status")
        # Route IDE tools through the live WebSocket relay first
        relay_res = _http_json(f"http://{HOST}:{PORT}/rpc", {"action": name, **(args or {})})
        if not relay_res.get("ok") and name == "get_state":
            return _http_json(f"{BRIDGE_HTTP}/state")
        return relay_res
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def handle_mcp_message(msg: dict) -> dict | None:
    mid = msg.get("id")
    method = msg.get("method", "")
    params = msg.get("params") or {}
    if method == "initialize":
        return {"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": "2024-11-05", "capabilities": {"tools": {}}, "serverInfo": {"name": "construct-u-mcp", "version": VERSION}}}
    if method == "notifications/initialized":
        return None
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {"tools": MCP_TOOLS}}
    if method == "tools/call":
        res = dispatch_mcp_tool(params.get("name", ""), params.get("arguments") or {})
        return {"jsonrpc": "2.0", "id": mid, "result": {"content": [{"type": "text", "text": json.dumps(res, indent=2)}], "isError": not bool(res.get("ok", True))}}
    if mid is None:
        return None
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Method not found: {method}"}}


def run_stdio_mcp() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        reply = handle_mcp_message(msg)
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()


def run_relay(host: str = HOST, port: int = PORT) -> None:
    hub = RelayHub()
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((host, port))
    srv.listen(16)
    print(f"Construct U WS/MCP/A2A Relay listening on ws://{host}:{port}/ws (RPC: /rpc, A2A: /a2a, Card: /.well-known/agent.json)")
    try:
        while True:
            conn, _ = srv.accept()
            threading.Thread(target=_handle_conn, args=(conn, hub), daemon=True).start()
    except KeyboardInterrupt:
        print("\nShutting down WS/MCP relay.")
    finally:
        srv.close()


def _self_test() -> int:
    # 1. RFC 6455 known test vector
    assert ws_accept_key("dGhlIHNhbXBsZSBub25jZQ==") == "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
    # 2. MCP JSON-RPC 2.0 protocol checks
    init = handle_mcp_message({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert init["result"]["serverInfo"]["version"] == VERSION
    tl = handle_mcp_message({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    assert len(tl["result"]["tools"]) == len(MCP_TOOLS) and len(MCP_TOOLS) >= 10
    # 3. Real ephemeral localhost WebSocket handshake + RPC round-trip
    hub = RelayHub()
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.bind(("127.0.0.1", 0))
    port = srv.getsockname()[1]
    srv.listen(4)
    client_ready = threading.Event()
    orig_add = hub.add_client
    def _signal_add(c: socket.socket) -> None:
        orig_add(c)
        client_ready.set()
    hub.add_client = _signal_add  # type: ignore[method-assign]
    t_srv = threading.Thread(target=lambda: _handle_conn(srv.accept()[0], hub), daemon=True)
    t_srv.start()

    cli = socket.create_connection(("127.0.0.1", port), timeout=5)
    cli.sendall((
        "GET /ws HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\n"
        "Connection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
        "Sec-WebSocket-Version: 13\r\n\r\n"
    ).encode("ascii"))
    hs = cli.recv(4096).decode("ascii")
    assert "101 Switching Protocols" in hs and "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=" in hs, hs

    def ide_responder() -> None:
        op, raw = ws_recv_frame(cli)
        assert op == 1
        req = json.loads(raw.decode("utf-8"))
        reply = json.dumps({"id": req["id"], "ok": True, "result": {"echo": req["action"], "files": 2}}).encode("utf-8")
        mask = b"\x01\x02\x03\x04"
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(reply))
        cli.sendall(bytes([0x81, 0x80 | len(reply)]) + mask + masked)

    t_cli = threading.Thread(target=ide_responder, daemon=True)
    t_cli.start()
    assert client_ready.wait(timeout=3.0), "WS client did not register"
    rpc_out = hub.call_ide("get_state")
    assert rpc_out["ok"] and rpc_out["result"]["echo"] == "get_state", rpc_out
    cli.close()
    srv.close()
    print("RFC6455_WS_HANDSHAKE_AND_RPC: PASS")
    print(f"MCP_JSONRPC_TOOLS: PASS ({len(MCP_TOOLS)} tools)")
    print("MCP_BRIDGE_SELF_TEST: PASS")
    return 0


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        raise SystemExit(_self_test())
    if "--stdio" in sys.argv:
        run_stdio_mcp()
    else:
        run_relay()
