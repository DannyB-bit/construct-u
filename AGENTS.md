# AGENTS.md — AI & Autonomous Agent Operating Manual (Construct U v1.35.0)

> Read this file first if you are an AI agent, LLM, MCP client, or A2A peer working with **Construct U**.

## 1. Identity & Runtime Topology

- **Type:** Zero-build, vanilla HTML/CSS/JS 3-column AI studio & Operating Room, plus native Tauri v2 Desktop (macOS/Windows/Linux) & Android ARM64 `.apk` packages.
- **Primary Repo:** `https://github.com/DannyB-bit/construct-u` (**public**, Apache-2.0; branch `main`).
- **Services & Ports (all bind `127.0.0.1`):**
  - `http://127.0.0.1:8080` — Embedded/local **FEQ v4.7.4** inference server (`qwen4-35b-a3b` + `muse-glimmer-1.5-30b-anywhere`, OpenAI-compatible `/v1/chat/completions`, `/v1/web/search`, `/v1/web/fetch`, `/v1/web/option_rag`, `mode=turbo` default).
  - `http://127.0.0.1:8765/` — Static UI (`python -m http.server 8765 --bind 127.0.0.1`). Static A2A Card: `/.well-known/agent.json`.
  - `http://127.0.0.1:8766` — `server_bridge.py` (`10s` timeout): `/health`, `/state`, `/shells`, `/lsp/status`, `/rea/status`, `/git/graph`, `/sandbox/status`, `/security/osv`, `/iiab/status`, `/iiab/search`, `/web/live`, `/web/fetch`, `/proxy/crates`, `POST /run`, `/verify`, `/diagnostics`, `/exec`, `/lsp/query`, `/rea/analyze`, `/debug/trace`, `/sandbox/monty`.
  - `http://127.0.0.1:8791` — Optional `voice/tinyasr-sttd` v0.2.0 (vendored Apache-2.0 `tinyasr` INT4 Zipformer offline STT, allowlisted CORS, fail-closed).
  - `http://127.0.0.1:8767` — `mcp_bridge.py`: RFC 6455 WS `/ws`, HTTP RPC `/rpc`, **A2A `0.2.5`** `/.well-known/agent.json` + `/.well-known/agent-card.json` + `POST /a2a`, and STDIO MCP (`python mcp_bridge.py --stdio`).

## 2. Recommended Agent Workflow (Safe Surgical Loop)

1. **Discover & Read State:**
   - Via **A2A:** `GET http://127.0.0.1:8767/.well-known/agent.json`, then `POST http://127.0.0.1:8767/a2a` with `method: "message/send"`.
   - Via **MCP:** call `get_state`, `get_diagnostics`, `list_breakpoints`, `get_last_green`, and `read_file`.
2. **Research Live Web (Optional):** call `web_search` (`:8766/web/live`) or `web_fetch` (`:8766/web/fetch`, SSRF-safe structured DOM extractor with headings + links). In chat UI, models can use autonomous browser tools: `web_search`, `web_navigate`, `web_click`, `web_scroll`, `web_find`.
3. **Checkpoint Before Mutation:** call `checkpoint` (or use `propose_transaction` for atomic multi-file changes).
4. **Patch Fail-Closed:** use `propose_patch` with exact `{target, replacement}` substrings. Never overwrite blindly; respect `Require Diff Approval` in the browser UI.
5. **Verify Empirically:** call `run_verify` or `run_exec` (check `exitCode === 0` and SHA-256 receipt). Use `debug_trace` for Python step/variable capture.
6. **Rollback on Failure:** if verification or invariants fail, call `rollback` with the checkpoint ID or restore `Last Green`.

## 3. Hard Guardrails (DO NOT)

- **Do NOT** introduce a bundler, `npm install` step, or framework build dependency — keep it zero-build vanilla JS/CSS/HTML + Python stdlib.
- **Do NOT** expose `server_bridge.py` (`:8766`) or `mcp_bridge.py` (`:8767`) on `0.0.0.0` without explicit authentication & TLS.
- **Do NOT** add third-party brand names to the Left Panel Web Browser UI (keep generic labels: `Live Sports`, `Live News`, `Markets`, `Reference`, `Dev Docs`, `Research`).
- **Do NOT** fabricate missing compilers, shells, or LSP outputs — fail closed and report exact `installed: false` status.
- **Do NOT** clobber `localStorage`, switch the user's active theme (`White`, `Grey`, `Dark`, `Color`), or weaken `Require Diff Approval` without operator consent.
- **Do NOT** bypass SHA-256 verification before promoting RSI lessons into a language Expert's RAG pack.
- **IDE Anti-Drift Rule:** Keep `.ide-editor` transparent (`color: transparent; -webkit-text-fill-color: transparent;`) over `.ide-highlight` with `font-weight: 400; font-style: normal;` on ALL `.tok-*` token classes across all 4 themes so highlight and caret never drift.
- **Language Priority:** Default language order prioritizes speed & robustness: `#1` Rust → `#2` C++ → `#3` React → `#4` Node.js/JS → `#5` C → `#6` Go → `#7` TypeScript → … → Python last.

## 4. Machine-Readable File Map

- **UI Shell:** `index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `favicon.svg`
- **Chat, Voice & Browser Modules:** `chat-voice.js` (`ConstructUVoice` v2.1.0 + Android `ConstructUNativeVoice` + offline TinyASR STT routing), `tinyasr-client.js` (v0.2.0), `chat-module.js` (streaming chat & tool loop), `web-navigator.js` (autonomous browser tools & page surface), `api-highway.js` (brand-free WebGL2 overview + `apt`-style telemetry stream), `model-hub.js` (FEQ/Gemini/OpenAI/Ollama switcher & Turbo/Auto/CANP/Exact modes), `media-studio.js`, `image-store.js`, `chat-memory.js`, `voicestudio-client.js`
- **Living Body & Security:** `body-organs.js` (6-organ identity/awakening), `trinity-memory.js` (5-channel Trinity Hybrid Retrieval library), `immune-system.js` (white-hat shield, self-healer, ZChain Merkle), `legal-gate.js`
- **IDE & Operating Room Engines:** `ide-module.js` (Code IDE, Cmd/Ctrl shortcuts, live SVG/CSS/HTML/JS/JSON/MD previews, Pointer Events resizer), `ide-tools.js` (syntax highlighter incl. HTML/XML/SVG/CSS, formatter, diff, ZIP writer), `editor-pro.js`, `languages.js` (81 langs), `targets.js` (29 OS + 26 browsers), `or-suite.js`, `knowledge-engine.js`, `lang-rag.js`, `lang-rsi.js`, `rsi-engine.js`, `surgeon.js`, `debugger.js`, `rea-engine.js`, `agent-port.js`, `gpu-backdrop.js`, `frontend-engine.js`, `frontend-portal.js`, `ecosystem-blueprints.js`, `frontend-ui.js`, `toolchain-ui.js`, `updater-ui.js`
- **Host Bridges & Protocols:** `server_bridge.py`, `security_sandbox.py`, `iiab_offline.py`, `mcp_bridge.py` (31 tools), `a2a_support.py`, `.well-known/agent.json`
- **Native Apps:** `desktop/src-tauri/` (Tauri v2 Rust host + embedded C11 FEQ engine + Android `MainActivity.kt` `ConstructUNativeVoice` bridge patched in `.github/workflows/release-apps.yml`)
- **Docs:** `README.md`, `llms.txt`, `docs/START-HERE.md`, `docs/CONNECT-AI.md`, `docs/IDE-AND-TERMINAL.md`, `docs/ADVANCED-MCP-AND-API.md`, `docs/OFFLINE-IIAB.md`, `docs/TROUBLESHOOTING.md`

## 5. Required Verification After Any Edit

```bash
# On macOS (or `node --check *.js` if Node is installed):
for f in *.js; do /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc -e "new Function(readFile('$f'))" >/dev/null || echo "FAIL $f"; done
python3 -m py_compile *.py
python3 server_bridge.py --self-test
python3 a2a_support.py
python3 mcp_bridge.py --self-test
```

If you change `MCP_TOOLS` in `mcp_bridge.py`, regenerate `.well-known/agent.json` from `a2a_support.build_agent_card(MCP_TOOLS, version=VERSION, host=HOST, port=PORT)` so A2A discovery stays exact.
