# Advanced Developer Guide: Bridges, MCP, HTTP API & Plugins

This guide covers connecting external AI agents (Claude, Cursor, Antigravity, CLI scripts) to **Construct U `v1.16.0`**, calling the local HTTP/WS/MCP bridges directly, installing optional compilers/LSPs, and extending the studio via `window.ConstructU*` APIs.

---

## 1. Runtime Architecture

```mermaid
flowchart LR
  UI["Browser Studio UI<br/>127.0.0.1:8765"] <-->|HTTP JSON| SB["server_bridge.py<br/>127.0.0.1:8766 (10s timeout)"]
  UI <-->|"RFC 6455 WS (/ws)"| MB["mcp_bridge.py<br/>127.0.0.1:8767"]
  AGENT["External AI / CLI Agent<br/>(Claude, Cursor, Antigravity)"] <-->|"MCP JSON-RPC 2.0<br/>(--stdio or POST /rpc)"| MB
  MB <-->|"HTTP fallback"| SB
  SB --> SH["Host Shells & Toolchains<br/>(pwsh, powershell, cmd, git-bash, wsl, LSP, git, py trace)"]
```

- **Localhost only:** both Python bridges bind strictly to `127.0.0.1` with zero external dependencies (stdlib only).
- **Fail-closed:** missing compilers, shells, or LSP binaries report exact `"installed": false` / install hints rather than fabricating output.
- **Safety:** `POST /exec` enforces a **10s** timeout; `propose_patch` requires exact `{target, replacement}` match and honors `Require Diff Approval` in the browser UI.

---

## 2. `server_bridge.py` HTTP API (`http://127.0.0.1:8766`)

Start with: `python server_bridge.py` (`python3` on macOS/Linux).

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Liveness check & detected host toolchains |
| `GET` | `/state` | Bridge version (`1.16.0`), cwd, file inventory, toolchains |
| `GET` | `/sandbox/status` | Host `pydantic/monty` & `google/osv-scanner` detection |
| `GET` | `/security/osv` | Fail-closed `osv-scanner` CVE scan |
| `GET` | `/iiab/status` | Probe LAN/Pi 4 IIAB/Kiwix OPDS `.zim` catalog |
| `GET` | `/iiab/search` | Search offline `.zim` libraries (SSRF-guarded LAN only) |
| `POST` | `/sandbox/monty` | Fail-closed `pydantic/monty` Rust Python VM exec |
| `GET` | `/shells` | Detected host shells (`powershell`, `pwsh`, `cmd`, `git-bash`, `wsl`, `bash`, `zsh`, `sh`) |
| `GET` | `/lsp/status` | Installed LSP binaries & install hints |
| `GET` | `/rea/status` | Host `morluto/rea` (`rea-agents@7.1.0`) RE tool status |
| `GET` | `/git/graph` | Live commit/branch/tag graph for the SVG Commit Graph card |
| `GET` | `/proxy/crates?q=...` | User-Agent proxy for `crates.io` API (avoids HTTP 403) |
| `POST` | `/run` | Execute active snippet with host toolchain |
| `POST` | `/verify` | Compile/run code with SHA-256 receipt & parsed diagnostics |
| `POST` | `/diagnostics` | Run static/compiler diagnostics for submitted code |
| `POST` | `/exec` | Multi-shell exec `{command, cwd, shell}` with persistent `cwd`, exact `exitCode`, `stdoutSha256` |
| `POST` | `/lsp/query` | Query an installed host LSP server |
| `POST` | `/rea/analyze` | Safe static binary/artifact triage (magic bytes, SHA-256, entropy, strings, URLs) |
| `POST` | `/debug/trace` | Python `sys.settrace` line/variable capture at breakpoints |

### Quick PowerShell / `curl` Test
```powershell
Invoke-RestMethod http://127.0.0.1:8766/shells | ConvertTo-Json -Depth 4

$body = @{ shell = "powershell"; command = "Write-Output 'hello'" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8766/exec -ContentType "application/json" -Body $body
```

---

## 3. Connecting External MCP Agents (`mcp_bridge.py`)

### Mode A: Live WS/HTTP Relay
```bash
python mcp_bridge.py
# WebSocket relay: ws://127.0.0.1:8767/ws
# HTTP RPC:        http://127.0.0.1:8767/rpc
# Health check:    http://127.0.0.1:8767/health
```

### Mode B: STDIO MCP Server (Claude Desktop, Cursor, Antigravity, CLI Clients)
Add this entry to your MCP client config (replace the path to match your install):

```json
{
  "mcpServers": {
    "construct-u": {
      "command": "python",
      "args": ["C:/ZwebUI/construct-u-studio/mcp_bridge.py", "--stdio"]
    }
  }
}
```
*(On macOS/Linux, set `"command": "python3"` and use your Unix path like `/home/you/construct-u-studio/mcp_bridge.py`.)*

### All 29 Verified MCP Tools

*(Plus the 9 `v1.13.0`–`v1.16.0` skills listed below: `frontend_get_profile`, `frontend_update_profile`, `frontend_publish_post`, `frontend_save_space`, `sandbox_status`, `run_sandbox`, `security_osv_scan`, `iiab_status`, `iiab_search`.)*

| Tool | Purpose |
| :--- | :--- |
| `get_state` | Live IDE state snapshot (WS relay or `/state` fallback) |
| `read_file` | Read a file from the live IDE workspace |
| `propose_patch` | Fail-closed exact `{target, replacement}` patch proposal |
| `propose_transaction` | Atomic multi-file patch transaction with auto-checkpoint & invariant gate |
| `checkpoint` | Create an atomic multi-file checkpoint |
| `rollback` | Roll back the live IDE to a checkpoint ID |
| `search_rag` | Query a language's dedicated RAG pack (81 packs) |
| `search_trinity` | Run Trinity Hybrid Retrieval (BM25 + TF-IDF + Symbol RRF `k=60`) |
| `run_verify` | Compile/run via `/verify` with SHA-256 & parsed diagnostics |
| `run_exec` | Scoped command execution via `/exec` (10s timeout) |
| `lsp_status` | Host LSP binary inventory & install hints |
| `rea_status` | Host `morluto/rea` (`rea-agents@7.1.0`) backend status |
| `rea_analyze` | Static binary/artifact triage (magic bytes, SHA-256, entropy, strings) |
| `debug_trace` | Python `sys.settrace` breakpoint/variable capture via `/debug/trace` |
| `get_diagnostics` | Live inline syntax/bracket/JSON/JS/invariant diagnostics |
| `list_breakpoints` | List active line breakpoints in the IDE |
| `toggle_breakpoint` | Toggle a red breakpoint dot at a line number |
| `get_last_green` | Fetch latest verified `exit 0` SHA-256 snapshot for a file |
| `get_git_graph` | Real Git commit/branch graph (`/git/graph` or Checkpoints fallback) |
| `list_receipts` | List SHA-256 execution receipts from the live IDE |

---

## 4. Browser Plugin Globals (`window.ConstructU*`)

`ConstructULangs` · `ConstructUTargets` · `ConstructUOR` · `ConstructUKnowledge` · `ConstructULangRAG` · `ConstructULangRSI` · `ConstructUSurgeon` · `ConstructUAgentPort` · `ConstructUEditorPro` · `ConstructUREA` · `ConstructUGpuBackdrop` · `ConstructUDebugger` · `ConstructUIdeTools`

## 5. Optional Host Compilers & LSPs

| Language | Windows (`winget`) | macOS (`brew`) | Linux (`apt`) |
| :--- | :--- | :--- | :--- |
| **Rust** | `winget install Rustlang.Rustup` | `brew install rustup` | `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh` |
| **C / C++** | `winget install BrechtSanders.WinLibs.POSIX.UCRT` | `xcode-select --install` | `sudo apt install build-essential clangd` |
| **Go** | `winget install GoLang.Go` | `brew install go` | `sudo apt install golang-go` |
| **Node.js / TS** | `winget install OpenJS.NodeJS.LTS` | `brew install node` | `sudo apt install nodejs npm` |
| **Python** | `winget install Python.Python.3.12` | `brew install python` | `sudo apt install python3` |
| **Java** | `winget install EclipseAdoptium.Temurin.21.JDK` | `brew install openjdk` | `sudo apt install default-jdk` |

## 6. Verification Self-Tests

```bash
node --check languages.js targets.js ide-tools.js or-suite.js lang-rag.js lang-rsi.js surgeon.js knowledge-engine.js editor-pro.js agent-port.js rea-engine.js gpu-backdrop.js debugger.js app.js
python server_bridge.py --self-test
python mcp_bridge.py --self-test
```

---

## 7. A2A Protocol (Agent2Agent `v0.2.5` — Agent ↔ Agent)

Construct U pairs **MCP** (*Agent → Tools*) with **A2A** (*Agent ↔ Agent*) so peer orchestrators, multi-agent teams, and remote planners can discover Construct U's 29 skills automatically and delegate verified tasks.

| Role | Protocol | Endpoint |
| :--- | :--- | :--- |
| **Discovery (Agent Card)** | HTTP `GET` | `http://127.0.0.1:8765/.well-known/agent.json` & `http://127.0.0.1:8767/.well-known/agent.json` (alias: `/.well-known/agent-card.json`) |
| **Task Execution** | JSON-RPC 2.0 `POST` | `http://127.0.0.1:8767/a2a` |
| **Supported Methods** | A2A `0.2.5` | `agent/getAuthenticatedExtendedCard`, `message/send`, `tasks/send`, `tasks/get`, `tasks/cancel` |

### Send an A2A Task (`message/send`)
```powershell
$a2a = @{
  jsonrpc = "2.0"
  id      = 1
  method  = "message/send"
  params  = @{
    id      = "task-demo-1"
    message = @{
      role  = "user"
      parts = @(@{ kind = "data"; data = @{ skill = "get_git_graph" } })
    }
  }
} | ConvertTo-Json -Depth 8

Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8767/a2a -ContentType "application/json" -Body $a2a
```

Plain-text parts also route automatically (e.g. `"diagnostics"` → `get_diagnostics`, `"git"` → `get_git_graph`, `"breakpoints"` → `list_breakpoints`, `"receipts"` → `list_receipts`, default → `get_state`). Each completed task stores its real output under `result.artifacts[0].parts[0].data` and is queryable via `tasks/get` or cancelable via `tasks/cancel` (loopback-only; in-memory ring cap of 200 tasks).

> **Keep `.well-known/agent.json` synced:** It is generated directly from `build_agent_card(MCP_TOOLS)` in `a2a_support.py`. Note `authentication.schemes` is `["none"]` strictly because both servers bind to `127.0.0.1` only. Never expose ports `8766`/`8767` directly to the public internet without adding authentication and TLS.
