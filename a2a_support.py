#!/usr/bin/env python3
"""Minimal zero-dependency Google A2A (Agent2Agent) Protocol adapter for Construct U."""
from __future__ import annotations

import json
import threading
import time
import uuid

A2A_PROTOCOL_VERSION = "0.2.5"
_TASKS: dict[str, dict] = {}
_LOCK = threading.Lock()
_MAX_TASKS = 200


def build_agent_card(mcp_tools: list[dict], version: str = "1.12.0", host: str = "127.0.0.1", port: int = 8767) -> dict:
    skills = [
        {
            "id": t["name"],
            "name": t["name"].replace("_", " ").title(),
            "description": t["description"],
            "tags": ["construct-u", "ide", "mcp"],
            "inputModes": ["application/json", "text/plain"],
            "outputModes": ["application/json", "text/plain"],
        }
        for t in mcp_tools
    ]
    return {
        "name": "Construct U Operating Room",
        "description": f"Local-first AI IDE & Operating Room exposing {len(skills)} verified code, terminal, debugger, RAG, REA, and HITL patch tools over A2A and MCP.",
        "url": f"http://{host}:{port}/a2a",
        "version": version,
        "protocolVersion": A2A_PROTOCOL_VERSION,
        "provider": {"organization": "Construct U (Localhost)", "url": "http://127.0.0.1:8765/"},
        "capabilities": {"streaming": False, "pushNotifications": False, "stateTransitionHistory": True},
        "authentication": {"schemes": ["none"], "note": "Localhost loopback (127.0.0.1) only; Require Diff Approval stays ON in browser UI."},
        "defaultInputModes": ["application/json", "text/plain"],
        "defaultOutputModes": ["application/json", "text/plain"],
        "skills": skills,
    }


def _extract_tool_call(parts: list[dict]) -> tuple[str, dict]:
    for part in parts or []:
        if part.get("kind") == "data" and isinstance(part.get("data"), dict):
            d = part["data"]
            name = str(d.get("tool") or d.get("skill") or d.get("action") or "").strip()
            args = d.get("arguments") or d.get("args") or {k: v for k, v in d.items() if k not in ("tool", "skill", "action")}
            if name:
                return name, args if isinstance(args, dict) else {}
        if part.get("kind") == "text" or "text" in part:
            txt = str(part.get("text", "")).strip()
            if txt.startswith("{"):
                try:
                    d = json.loads(txt)
                    name = str(d.get("tool") or d.get("skill") or d.get("action") or "").strip()
                    if name:
                        args = d.get("arguments") or d.get("args") or {}
                        return name, args if isinstance(args, dict) else {}
                except ValueError:
                    pass
            low = txt.lower()
            if "diagnostic" in low or "error" in low:
                return "get_diagnostics", {}
            if "git" in low or "commit" in low or "graph" in low:
                return "get_git_graph", {}
            if "breakpoint" in low:
                return "list_breakpoints", {}
            if "receipt" in low:
                return "list_receipts", {}
    return "get_state", {}


def handle_a2a_message(msg: dict, dispatch_fn, mcp_tools: list[dict], version: str = "1.12.0") -> dict:
    mid = msg.get("id")
    method = str(msg.get("method", ""))
    params = msg.get("params") or {}

    if method == "agent/getAuthenticatedExtendedCard":
        return {"jsonrpc": "2.0", "id": mid, "result": build_agent_card(mcp_tools, version=version)}

    if method in ("message/send", "tasks/send"):
        tid = str(params.get("id") or f"task-{uuid.uuid4().hex[:12]}")
        message = params.get("message") or {}
        tool_name, tool_args = _extract_tool_call(message.get("parts") or [])
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        allowed = {t["name"] for t in mcp_tools}
        if tool_name not in allowed:
            task = {
                "id": tid,
                "contextId": params.get("contextId") or message.get("contextId") or tid,
                "status": {"state": "failed", "timestamp": now, "message": {"role": "agent", "parts": [{"kind": "text", "text": f"Unknown skill/tool: {tool_name}"}]}},
                "artifacts": [],
            }
        else:
            out = dispatch_fn(tool_name, tool_args)
            ok = bool(out.get("ok", True)) if isinstance(out, dict) else False
            task = {
                "id": tid,
                "contextId": params.get("contextId") or message.get("contextId") or tid,
                "status": {
                    "state": "completed" if ok else "failed",
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "message": {"role": "agent", "parts": [{"kind": "text", "text": f"Executed {tool_name}: {'ok' if ok else 'failed'}"}]},
                },
                "artifacts": [{"artifactId": f"art-{uuid.uuid4().hex[:8]}", "name": tool_name, "parts": [{"kind": "data", "data": out}]}],
                "history": [message] if message else [],
            }
        with _LOCK:
            if len(_TASKS) >= _MAX_TASKS:
                _TASKS.pop(next(iter(_TASKS)))
            _TASKS[tid] = task
        return {"jsonrpc": "2.0", "id": mid, "result": task}

    if method == "tasks/get":
        tid = str(params.get("id", ""))
        with _LOCK:
            task = _TASKS.get(tid)
        if not task:
            return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32001, "message": f"Task not found: {tid}"}}
        return {"jsonrpc": "2.0", "id": mid, "result": task}

    if method == "tasks/cancel":
        tid = str(params.get("id", ""))
        with _LOCK:
            task = _TASKS.get(tid)
            if not task:
                return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32001, "message": f"Task not found: {tid}"}}
            task["status"] = {"state": "canceled", "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        return {"jsonrpc": "2.0", "id": mid, "result": task}

    return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Method not found: {method}"}}


def _self_test() -> int:
    sample_tools = [{"name": "get_state", "description": "State snapshot"}, {"name": "get_diagnostics", "description": "Diagnostics"}]
    card = build_agent_card(sample_tools)
    assert card["protocolVersion"] == A2A_PROTOCOL_VERSION and len(card["skills"]) == 2
    res = handle_a2a_message(
        {"jsonrpc": "2.0", "id": 1, "method": "message/send", "params": {"id": "t1", "message": {"role": "user", "parts": [{"kind": "data", "data": {"tool": "get_state"}}]}}},
        lambda n, a: {"ok": True, "tool": n, "args": a},
        sample_tools,
    )
    assert res["result"]["status"]["state"] == "completed" and res["result"]["artifacts"][0]["name"] == "get_state"
    got = handle_a2a_message({"jsonrpc": "2.0", "id": 2, "method": "tasks/get", "params": {"id": "t1"}}, lambda n, a: {}, sample_tools)
    assert got["result"]["id"] == "t1"
    bad = handle_a2a_message({"jsonrpc": "2.0", "id": 3, "method": "tasks/send", "params": {"message": {"parts": [{"kind": "data", "data": {"tool": "nope"}}]}}}, lambda n, a: {}, sample_tools)
    assert bad["result"]["status"]["state"] == "failed"
    print("A2A_SUPPORT_SELF_TEST: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(_self_test())
