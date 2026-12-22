# AGENTS.md — AI & Autonomous Agent Operating Manual (Construct U v1.16.0)

> Read this file first if you are an AI agent, LLM, MCP client, or A2A peer working with **Construct U**.

## 1. Identity & Runtime Topology

- **Type:** Zero-build, vanilla HTML/CSS/ES-module 3-column AI IDE & Operating Room (`127.0.0.1` loopback only).
- **Primary Repo:** `https://github.com/DannyB-bit/construct-u` (**private**; branch `main`).
- **Services & Ports (all bind `127.0.0.1`):**
  - `http://127.0.0.1:8765/` — Static UI (`python -m http.server 8765 --bind 127.0.0.1`). Static A2A Card: `/.well-known/agent.json`.
  - `http://127.0.0.1:8766` — `server_bridge.py` (`10s` timeout): `/health`, `/state`, `/shells`, `/lsp/status`, `/rea/status`, `/git/graph`, `/sandbox/status`, `/security/osv`, `/iiab/status`, `/iiab/search`, `/proxy/crates`, `POST /run`, `/verify`, `/diagnostics`, `/exec`, `/lsp/query`, `/rea/analyze`, `/debug/trace`, `/sandbox/monty`.
  - `http://127.0.0.1:8767` — `mcp_bridge.py`: RFC 6455 WS `/ws`, HTTP RPC `/rpc`, **A2A `0.2.5`** `/.well-known/agent.json` + `/.well-known/agent-card.json` + `POST /a2a`, and STDIO MCP (`python mcp_bridge.py --stdio`).

## 2. Recommended Agent Workflow (Safe Surgical Loop)

1. **Discover & Read State:**
   - Via **A2A:** `GET http://127.0.0.1:8767/.well-known/agent.json`, then `POST http://127.0.0.1:8767/a2a` with `method: "message/send"`.
   - Via **MCP:** call `get_state`, `get_diagnostics`, `list_breakpoints`, `get_last_green`, and `read_file`.
2. **Checkpoint Before Mutation:** call `checkpoint` (or use `propose_transaction` for atomic multi-file changes).
3. **Patch Fail-Closed:** use `propose_patch` with exact `{target, replacement}` substrings. Never overwrite blindly; respect `Require Diff Approval` in the browser UI.
4. **Verify Empirically:** call `run_verify` or `run_exec` (check `exitCode === 0` and SHA-256 receipt). Use `debug_trace` for Python step/variable capture.
5. **Rollback on Failure:** if verification or invariants fail, call `rollback` with the checkpoint ID or restore `Last Green`.

## 3. Hard Guardrails (DO NOT)

- **Do NOT** introduce a bundler, `npm install` step, or framework build dependency — keep it zero-build vanilla JS/CSS/HTML + Python stdlib.
- **Do NOT** expose `server_bridge.py` (`:8766`) or `mcp_bridge.py` (`:8767`) on `0.0.0.0` without explicit authentication & TLS.
- **Do NOT** fabricate missing compilers, shells, or LSP outputs — fail closed and report exact `installed: false` status.
- **Do NOT** clobber `localStorage`, switch the user's active theme (`Color`, `White`, `Grey`, `Dark`), or weaken `Require Diff Approval` without operator consent.
- **Do NOT** bypass SHA-256 verification before promoting RSI lessons into a language Expert's RAG pack.
- **Language Priority:** Default language order prioritizes speed & robustness: `#1` Rust → `#2` C++ → `#3` React → `#4` Node.js/JS → `#5` C → `#6` Go → `#7` TypeScript → … → Python last.

## 4. Machine-Readable File Map

- **UI Shell:** `index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `favicon.svg`
- **IDE & Operating Room Engines:** `languages.js` (81 langs), `targets.js` (29 OS + 26 browsers), `ide-tools.js`, `editor-pro.js`, `or-suite.js`, `knowledge-engine.js` (10 channels incl. IIAB Offline), `lang-rag.js` (81 packs, 362 chunks), `lang-rsi.js` (81 Experts), `surgeon.js`, `debugger.js`, `rea-engine.js` (`morluto/rea` v7.1.0), `agent-port.js`, `gpu-backdrop.js`, `frontend-engine.js`, `frontend-portal.js`, `ecosystem-blueprints.js` (19 cards), `frontend-ui.js`
- **Host Bridges & Protocols:** `server_bridge.py`, `security_sandbox.py`, `iiab_offline.py`, `mcp_bridge.py` (29 tools), `a2a_support.py`, `.well-known/agent.json`
- **Docs:** `README.md`, `llms.txt`, `docs/START-HERE.md`, `docs/CONNECT-AI.md`, `docs/IDE-AND-TERMINAL.md`, `docs/ADVANCED-MCP-AND-API.md`, `docs/OFFLINE-IIAB.md`, `docs/TROUBLESHOOTING.md`

## 5. Required Verification After Any Edit

```bash
node --check languages.js targets.js ide-tools.js or-suite.js lang-rag.js lang-rsi.js surgeon.js knowledge-engine.js editor-pro.js agent-port.js rea-engine.js gpu-backdrop.js debugger.js app.js
python server_bridge.py --self-test
python a2a_support.py
python mcp_bridge.py --self-test
```

If you change `MCP_TOOLS` in `mcp_bridge.py`, regenerate `.well-known/agent.json` from `a2a_support.build_agent_card(MCP_TOOLS, version=VERSION, host=HOST, port=PORT)` so A2A discovery stays exact.
