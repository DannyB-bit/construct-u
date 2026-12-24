<div align="center" style="background:#0a0a0c; border-radius:16px; padding:34px 24px 28px 24px; border:1px solid #1f2937;">
  <img src="construct-u-collective-signature-1024.png" alt="Construct U by TheAiCollective.art" width="185" style="border-radius:32px;" />
  <h1 style="color:#ffffff; margin:16px 0 8px 0; font-size:2.3em;">Construct U (v1.27.0)</h1>
  <p style="color:#d1d5db; font-size:1.1em; margin:0 0 8px 0;">
    <strong>By <a href="https://TheAiCollective.art" style="color:#a78bfa;">TheAiCollective.art</a></strong> · <em>The Universal AI Operating Room Harness</em>
  </p>
  <p style="color:#9ca3af; font-size:1.0em; margin:0 0 18px 0;">
    A zero-build, privacy-first 3-column AI studio &amp; plugin harness for <strong>any local or cloud LLM</strong> — shipping with <strong>FEQ v4.6 (<code>Qwen4-35B-A3B</code> + 27L Vision &amp; <code>Muse-Glimmer-1.5-30B-Anywhere</code>)</strong> running anywhere in 8 GiB RAM.
  </p>
  <p>
    <img src="https://img.shields.io/badge/Version-v1.27.0-a855f7?style=flat-square" alt="v1.27.0" />
    <img src="https://img.shields.io/badge/Default%20Engine-FEQ%20v4.6%20%7C%20Qwen4%20%2B%20Muse--Glimmer-0ea5e9?style=flat-square" alt="FEQ v4.6" />
    <img src="https://img.shields.io/badge/Vision-27L%20Multimodal%20Live-10b981?style=flat-square" alt="27L Vision" />
    <img src="https://img.shields.io/badge/Media%20Studio-Photorealistic%20AI%20%7C%20GIF%20%7C%20SVG-ec4899?style=flat-square" alt="Media Studio" />
    <img src="https://img.shields.io/badge/Code%20IDE-81%20Languages%20%2B%20Debugger-f97316?style=flat-square" alt="81 Languages" />
    <img src="https://img.shields.io/badge/Protocols-MCP%20%7C%20A2A%200.2.5-22c55e?style=flat-square" alt="MCP + A2A" />
  </p>
</div>

<br/>

## Highlights (v1.27.0 — Muse-Glimmer-1.5-30B-Anywhere, Photorealistic AI Art &amp; Native Apps)

- **Dual Frontier Local Models (FEQ v4.6):** Run **`Qwen4-35B-A3B` + 27L Vision** (`TheAiCollectiveART/Qwen4-35b-a3b-Anywhere`, default) OR Meta's 52-layer dense **`Muse-Glimmer-1.5-30B-Anywhere`** (`TheAiCollectiveART/Muse-Glimmer-1.5-30B-Anywhere`, `--model muse-glimmer`) in both `NVQ2F-68` and `RVQ92_sym10` tiers.

- **Native Apps (Android `.apk`, macOS `.dmg`, Windows `.msi`/`.exe`, Linux `.AppImage`/`.deb`, iOS PWA):** Download directly from [GitHub Releases](https://github.com/DannyB-bit/construct-u/releases/latest) with 1-click local **`Qwen4-35B-A3B` (FEQ v4.5.1)** setup, 4 synced themes (`White / Grey / Dark / Color`), and 1-tap mobile theme switching.
- **Universal Model Harness (Any Local or Cloud LLM):** Switch seamlessly between local **FEQ v4.5 (`Qwen4-35B-A3B` + 27L Vision)**, **Google Gemini** (1-click onboarding), Ollama, LM Studio, vLLM, OpenAI, OpenRouter, Groq, DeepSeek, or WebLLM. Every model automatically learns all Construct U tools, codes inside the **Right Panel Code IDE** automatically, shows **live cited Web Search cards** inline in chat, and can delegate private offline work to local `Qwen4-35B-A3B` via `ask_subagent`.
- **Photorealistic AI Image &amp; 27L Vision Studio (`Media` Tab):** Supports **real photorealistic image generation** (`generate_image` — auto-selecting local **FLUX / Stable Diffusion (`:7860`)**, **Google Gemini 2.5 Flash Image / Imagen 3**, **Hugging Face `FLUX.1-schnell`**, or **OpenAI `gpt-image-1`**, plus strict Offline-Only mode in Settings), alongside the offline pure-JS **LZW GIF89a animated encoder**, Canvas 2D PNG, SVG renderer (`render_media`), and Qwen4's **27-layer Vision Tower**.
- **Smart Sparse Brain &amp; Instant Prefix-Cached Speed:** Dropping large documents or books automatically indexes the full text into **Trinity Sparse Memory** (keeping prompts strictly inside FEQ's `2,048`-token prefix cache for fast, zero-truncation recall).
- **Living 6-Tool Identity &amp; Immune System (`/awaken`, `/doctor`, `/heal`):**
  - `SOUL.md` — identity, voice, and immutable core anchored in **love, human safety, ethical white-hat security**, and TheAiCollective.art's creed (*"The impossible is just code waiting to be written..."* + *"Where there is a will, there is always a way."*).
  - `BRAIN.md` — **20-watt sparse memory &amp; Personal Library** (`.txt`, `.md`, `.epub`, `.pdf`, `.json`, `.csv`, `.html`, losslessly `zlib`-compressed on disk) powered by **5-channel Trinity Hybrid Retrieval** (BM25 + symbolic + char 3-4gram + 6D Cuneiform + 64-bit H64 Walsh-Hadamard) with a **Noise Sieve &amp; Lean 4 Trust Gate** (0 tokens injected on greetings or unrelated prompts).
  - `HEARTBEAT.md` — autonomous background rhythm respecting wake/sleep hours, days off, and persistence level.
  - `AGENTS.md` — Operating Room HITL rules &amp; closed-loop RSI (`/learn`).
  - `BODY.md` — live inventory of active senses &amp; tools (27L Vision, Media Studio, Voice, Code IDE, Bridge, Web).
  - `IMMUNE_SYSTEM.md` — white-hat cybersecurity shield (NFKD prompt-injection sanitizer, secret redaction, fail-closed command filter), root-cause debugger, **ZChain SHA-256 Merkle integrity**, and a 3-heals/60s circuit-breaker self-healer.

## Quick Launch (Default: FEQ v4.5 + Qwen4-35B-A3B + 27L Vision)

### Option 1 — One-Shot Full Studio Install (Brand-New Machine)
Installs **Construct U**, **FEQ v4.5 (`pip`)**, downloads **`Qwen4-35B-A3B` (`FEQ-NVQ2F-68` + 27L Vision)**, compiles the native C11 SIMD/GPU engine, creates your desktop app icon, and opens the studio automatically:

```bash
# macOS / Linux / Raspberry Pi / SteamOS
curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash

# Windows PowerShell
irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 | iex
```

> **Want to FEQ & quantize a *different* model without Construct U?** Install the standalone `feq` Python CLI & C11 engine directly:
> ```bash
> pip install "feq[all] @ git+https://github.com/DannyB-bit/Framework-Engine-Quantized.git"
> feq --help
> ```

### Install Anywhere (Desktop, Phones, Tablets &amp; Cloud)

> **Direct Pre-Built App Downloads (`.apk`, `.dmg`, `.msi`, `.AppImage`, `.deb`):**
> **[Download Latest Release → `github.com/DannyB-bit/construct-u/releases/latest`](https://github.com/DannyB-bit/construct-u/releases/latest)**

| Platform | Best Way to Install |
| :--- | :--- |
| **Android Phones &amp; Tablets (`.apk`)** | **[Download `Construct-U-android-arm64.apk`](https://github.com/DannyB-bit/construct-u/releases/latest)** — direct 1-tap install *(or open in Chrome → **Install App** PWA)* |
| **macOS / Linux / Raspberry Pi / SteamOS** | **[Download `.dmg` / `.AppImage` / `.deb`](https://github.com/DannyB-bit/construct-u/releases/latest)** or one-shot full studio + FEQ + Qwen4: `curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh \| bash` |
| **Windows 10 / 11** | **[Download `.msi` / `.exe`](https://github.com/DannyB-bit/construct-u/releases/latest)** or PowerShell one-shot full studio: `irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 \| iex` |
| **iPhone &amp; iPad (Zero-Install PWA)** | Open Construct U in Safari → tap **Share → Add to Home Screen** (offline-cached shell + touch-optimized slide-over drawers + signature logo icon!) |
| **Android Local Standalone (Termux + FEQ)** | Install Termux → `pkg install git python clang` → run `install.sh` (auto-compiles `ARM64 NEON` FEQ!) |
| **Build From Source (Tauri v2)** | See **[`desktop/README.md`](desktop/README.md)** — zero-bloat Rust **Tauri v2** wrapper (`~10 MB`, `~30 MB` RAM). |


### Automatic Hardware Scaling & Expected Throughput (FEQ v4.5.1)

FEQ automatically probes CPU SIMD (`AVX2/FMA/F16C`, `ARM64 NEON`), physical cores, live free RAM, NVMe queue depth, and GPU (`Metal`/`CUDA`/`ROCm`) via `autotune.py` + `qmxy_tune` (verified by `tests/test_device_autotune.py` across 10 device tiers & live RAM-pressure drops):

| Device Tier | Auto Config (`LRU` / Routing / Context) | Decode (`tok/s`) | Reading / Prefill (`tok/s`) | Basis |
| :--- | :--- | :---: | :---: | :---: |
| **2017 MacBook Pro (8 GiB · i5-7267U)** | `1.6 GiB` NVMe Stream · `Turbo K=6` · `4K` ctx | **`3.5 – 4.0`** *(peak `5.7 – 10+`)* | **`26.0`** | **Measured** |
| **Raspberry Pi 5 / 8 GiB ARM64** | `1.6 GiB` NVMe Stream · `Turbo K=6` · `4K` ctx | `~3 – 6` | `~20 – 30` | Roofline Est. |
| **Android Phone (8 GiB · SD 8 Gen 3)** | `1.2 GiB` LMK-Safe · `Turbo K=6` · `4K` ctx | `~5 – 9` | `~35 – 55` | Roofline Est. |
| **Steam Deck / Mini-PC (16 GiB)** | **`8.2 GiB` 100% Pinned** · `Exact K=8` · `8K` ctx | **`~14 – 22`** | **`~70 – 110`** | Roofline Est. |
| **Android Flagship / Tablet (16 GiB)** | **`8.2 GiB` 100% Pinned** · `Exact K=8` · `8K` ctx | **`~18 – 28`** | **`~90 – 140`** | Roofline Est. |
| **MacBook Air M3 (16 GiB · Metal)** | **`8.2 GiB` 100% Pinned** · `Exact K=8` · `8K` ctx | **`~25 – 40`** | **`~160 – 240`** | Roofline Est. |
| **Windows Laptop (16 GiB · RTX 4060)** | **`8.2 GiB` 100% Pinned** · `Exact K=8` · `CUDA` | **`~30 – 50`** | **`~250 – 400`** | Roofline Est. |
| **Ryzen 9 Desktop (32 GiB · CPU / +24G GPU)** | **`15.6 GiB` 100% Pinned** · `Exact K=8` · `16K` ctx | **`~28 – 42`** / **`~120 – 180+`** | **`~150 – 240`** / **`~800+`** | Roofline Est. |
| **MacBook Pro M4 Pro (24 GiB · Metal)** | **`15.6 GiB` 100% Pinned** · `Exact K=8` · `16K` ctx | **`~55 – 85`** | **`~350 – 550`** | Roofline Est. |
| **Mac Studio M3 Max (64 GiB · Metal)** | **`15.6 GiB` 100% Pinned** · `Exact K=8` · `32K` ctx | **`~75 – 115+`** | **`~500 – 800+`** | Roofline Est. |

*(Zero manual flags needed: once a device has ≥16 GiB RAM, FEQ automatically pins all 10,240 `NVQ2F-68` experts in RAM for `0` SSD reads, switches to `Exact K=8`, and enables `85–100%` startup `HOT_PREWARM`.)*

### Legal, Privacy &amp; Licensing
- **License:** Apache License 2.0 © 2026 **TheAiCollective.art** — see **[LICENSE](LICENSE)** &amp; **[NOTICE](NOTICE)** (includes proper Apache-2.0 attribution for optional `Qwen/Qwen4-35B-A3B` weights by Alibaba Cloud / Qwen Team).
- **Terms &amp; Zero-Liability Disclaimer:** **[TERMS.md](TERMS.md)** — Construct U &amp; FEQ run **100% locally on your device** at your sole responsibility, provided **"AS IS"** with zero liability to TheAiCollective.art. (Mandatory acceptance modal displays on first launch.)
- **Privacy Statement:** **[PRIVACY.md](PRIVACY.md)** — **zero telemetry, zero analytics, zero cloud tracking.**

### Option 2 — Already Cloned This Repo?
One command auto-installs `feq[hub]`, downloads `TheAiCollectiveART/Qwen4-35b-a3b-Anywhere` (`FEQ-NVQ2F-68` + 27L Vision) if missing, builds the native engine, and opens Construct U with **automatic speed & accuracy routing (`Auto`: picks `Exact K=8` / `Turbo K=6` / `CANP M=6` per prompt & RAM)**, `<think>` toggle, and automatic **27L Vision** image attach/paste/drop:

```bash
# macOS / Linux
./scripts/start-feq-studio.sh

# Windows PowerShell
.\scripts\start-feq-studio.ps1
```

Already have local weights? Pass `--weights-dir /path/to/weights` (or `-WeightsDir`). See **[Connect AI (`docs/CONNECT-AI.md`)](docs/CONNECT-AI.md)** for full options.

### Install Native Desktop App Icon (All OS — Official Signature Logo)
Creates a double-click **Construct U** app icon (macOS `Construct U.app` with Retina `.icns`, Windows `Construct U.lnk` with embedded `.ico`, Linux/FreeBSD/SteamOS/Pi `Construct U.desktop` with hicolor PNGs) that automatically starts FEQ v3.0, the bridge, and Construct U in app mode:

```bash
# macOS / Linux / SteamOS / Raspberry Pi
./scripts/install-desktop-icon.sh
# Optional: --weights-dir /path/to/weights  --mode turbo|exact|canp  --uninstall

# Windows PowerShell
.\scripts\install-desktop-icon.ps1
# Optional: -WeightsDir C:\path\to\weights  -Mode turbo|exact|canp  -Uninstall
```

Stop background services started by the desktop icon anytime with `./scripts/start-feq-studio.sh --stop`.

## Documentation (Choose Your Level)

| Who Are You? | Open This Guide |
| :--- | :--- |
| **Brand new** (never coded or used AI) | **[Start Here (`docs/START-HERE.md`)](docs/START-HERE.md)** — plain-English 5-minute setup + glossary |
| **Want to connect an AI brain** (free local or cloud) | **[Connect AI (`docs/CONNECT-AI.md`)](docs/CONNECT-AI.md)** — Ollama, LM Studio, OpenAI, OpenRouter, Groq, voice |
| **Want to code, run terminals & debug** | **[IDE & Terminal (`docs/IDE-AND-TERMINAL.md`)](docs/IDE-AND-TERMINAL.md)** — Multi-shell `Term`, Super-Debugger, HITL, shortcuts |
| **Advanced dev** (API, MCP, A2A, compilers, plugins) | **[Advanced Guide (`docs/ADVANCED-MCP-AND-API.md`)](docs/ADVANCED-MCP-AND-API.md)** — HTTP API, 20 MCP tools, A2A `0.2.5` |
| **Want offline Wikipedia/StackOverflow on Pi 4** | **[Offline IIAB (`docs/OFFLINE-IIAB.md`)](docs/OFFLINE-IIAB.md)** — Internet-in-a-Box & Kiwix `.zim` LAN setup |
| **Engineering DB Merkle Tree Blueprint** | **[Engineering Knowledge Merkle (`docs/ENGINEERING_KNOWLEDGE_MERKLE.md`)](docs/ENGINEERING_KNOWLEDGE_MERKLE.md)** — 76 verified coding/debug/CVE/OS/AI databases (`/blueprint`, `/db <query>`, `lookup_db`) |
| **Something isn't working** | **[Troubleshooting (`docs/TROUBLESHOOTING.md`)](docs/TROUBLESHOOTING.md)** — copy-paste fixes & FAQ |
| **AI agent / LLM reading this repo** | **[AGENTS.md](AGENTS.md)** · **[llms.txt](llms.txt)** · **[A2A Agent Card (`.well-known/agent.json`)](.well-known/agent.json)** |

## Architecture

- **Center Column (Chat — stays intact):** Minimal `Construct U` header & transparent **Signature Edition crest** (`construct-u-collective-signature-transparent-1024.png`, `clamp(230px, 46vh, 370px)`) with responsive `@container` top-bar spacing when both panels are open. Features the **Door Icon (`FrontEnd`)** next to the Settings gear that warps through an Oncyber-inspired wind-tunnel animation into the **`FrontEnd` A2A Spatial Hub** (`Feed` for videos/images/blueprints/blogs/news/comments, `Profiles` linking GitHub/Kaggle/Colab/Google SDK/HF/X/Discord, interactive `3D Spaces` builder, live `GUI Studio`, and `A2A Hub`). Supports Ollama NDJSON streaming, OpenAI-compatible SSE endpoints, optional WebLLM (`../web-llm.js`), Live Talk (`SpeechRecognition` / `speechSynthesis`), and fenced code blocks with `Copy` & `Edit in IDE →`.
- **Left Slide-In Panel (`Ctrl+B`):**
  - **Files:** upload or drag-and-drop local files, preview, attach to chat context, or send to the IDE.
  - **Web Research (10-Source RRF `k=60`):** live parallel search across **Wikipedia**, **DuckDuckGo**, **HackerNews**, **StackOverflow**, **GitHub**, **OpenAlex**, **MDN Docs**, **crates.io**, **npm**, and optional **IIAB Offline** (`Deep Web`, `Coding Truth`, and `Academic` modes), channel health chips with latency (`ms`), instant memory cache, research history, and **Grounded Answer Digest** with inline `[1]`..`[n]` citations.
  - **History & Cross-Chat Memory (`chat-memory.js`):** top-left **Pencil** saves & starts a fresh chat while **Trash Can** purges the active chat; searchable saved chats, **`Evaluate All Chats`** local memory extractor (preferences/rules/projects/recurring topics), editable memory notes, `ON/OFF` toggle, `Export JSON`, and automatic **`[USER MEMORY]`** + **`[RELEVANT PAST CHATS]`** prompt context injection.
- **Right Slide-In Panel (`Ctrl+J`) — The Operating Room (`OR`):**
  - **`Code` (Surgical Table):** **81 built-in languages** ranked by speed & robustness (**`#1` Rust → `#2` C++ → `#3` React → `#4` Node.js/JS → `#5` C → `#6` Go → `#7` TypeScript → `#8` Zig → `#9` C# → `#10` Java → `#11` Swift → `#12` Kotlin → … → `#99` Python last**), logo-colored token syntax highlighting, **29 OS targets + 26 browser engines** (`All OS` picker), Undo/Redo snapshot stack, string/comment-aware Formatter (`Fmt`), Find & Replace (`Aa` / `.*`), Project Tree, `Open` local folder & real disk `Save`, `ZIP` export (pure-JS PKZIP), resizable preview/console split, and **Unified Diff Approval Modal**.
  - **`Deps` (Supply Cart):** self-aware import scanner & manifest auditor (`Cargo.toml`, `package.json`, `requirements.txt`, `go.mod`), live missing-count badge, one-click `Auto-Sync Missing`, install command copy, and **Toolchain Doctor**.
  - **`Nurses · RAG & MCP`:** **Nurse Trinity** (real client-side Okapi BM25 + TF-IDF Cosine + Symbol Graph + RRF `k=60` hybrid retrieval + optional Web-Trinity), **Nurse REA (`morluto/rea` v7.1.0)** (client-side binary/artifact forensic triage — magic bytes, SHA-256, Shannon entropy, string/URL/IPC extraction, 31 reverse-engineering domains, MCP config copy, and grounded clean-room prompt builder), **Living Coding Library** (`MDN`/`crates.io`/`npm`/`StackOverflow`/`GitHub`/`HackerNews`), **Nurse Guard** (static pre-op audit for secrets, XSS, `eval()`, `TODO`, brace balance), **Nurse MCP** (HTTP/JSON-RPC server registry + ping + config export), and custom **`+ Nurse`** plugin form.
  - **`Agents · HITL` (Observation Gallery):** plug-in port for external AI agents, `Require Diff Approval` gate (ON by default), **Checkpoints & Agent Control Port**, **Commit & Checkpoint Graph** (colored SVG lane/merge/HEAD graph powered by live `GET /git/graph` or Checkpoints + SHA-256 receipts offline), **Surgical Invariants Gate**, **SHA-256 Execution Receipts**, and real timestamped Session Audit Log.

## Themes
Default theme is **`Grey`** (matte charcoal grey `#121212` / `#171717` / `#f3f3f3`), plus **`White`** (pure `#ffffff` crisp minimal light, `color-scheme: only light`), **`Dark`** (true OLED high-contrast dark powered by a live **WebGPU `WGSL` / WebGL2 `GLSL`** obsidian silk shader with frosted-glass composer, auto-paused off-theme), and **`Color`** (**TheAiCollective.art** obsidian `#020102` + cyan/rose/amber/coral + crisp white `#f7f7f7` composer).

## Run Locally

```bash
# 1. Serve the studio UI (ES modules require HTTP, not file://)
python -m http.server 8765 --bind 127.0.0.1
# Open http://127.0.0.1:8765/

# 2. Optional: local compiler/runner, crates.io proxy, LSP & terminal bridge (127.0.0.1:8766, 10s timeout)
# Endpoints: GET /health, GET /state, GET /shells, GET /lsp/status, GET /rea/status, GET /git/graph, GET /proxy/crates, POST /run, /verify, /diagnostics, /exec, /lsp/query, /rea/analyze, /debug/trace
python server_bridge.py

# 3. Optional: zero-dependency WebSocket relay (ws://127.0.0.1:8767/ws), MCP STDIO & A2A 0.2.5 server
python mcp_bridge.py           # WS /ws, HTTP /rpc, A2A /a2a, Card /.well-known/agent.json
python mcp_bridge.py --stdio   # For Claude / Antigravity / Cursor / CLI MCP clients
# 4. Interactive Top-5 priority languages setup (#1 Rust, #2 C++, #3 React, #4 Node.js, #5 C — asks [y/N] before downloading!)
./scripts/setup-top5.ps1   # Windows PowerShell
./scripts/setup-top5.sh    # macOS / Linux / Raspberry Pi 4
```

Optional WebLLM browser backend: place `web-llm.js` at `../web-llm.js` relative to this folder (or connect Ollama / any OpenAI-compatible endpoint in Settings).

## Plugin & Agent APIs

- **Languages:** `window.ConstructULangs` (`register`, `remove`, `list`, `resolveByFilename`, `resolveByFence`, `exportJson`, `importJson`, `onChange`)
- **OS & Browser Targets:** `window.ConstructUTargets` (`list`, `get`, `listBrowsers`, `register`, `remove`, `buildHint`, `onChange`)
- **Operating Room & Agents:** `window.ConstructUOR` (`scanDependencies`, `trinitySearch`, `webTrinitySearch`, `runGuardAudit`, `nurses`, `mcp`, `agents.register`, `agents.proposePatch`, `log`)
- **Knowledge & Dep Doctor:** `window.ConstructUKnowledge` (`search`, `auditManifests`, `buildGroundedDigest`, `toolchainInstallHint`)
- **Per-Language RAG Packs (81/81, 362 built-in chunks):** `window.ConstructULangRAG` (`getPack`, `addChunk`, `removeCustom`, `query`, `queryAll`, `exportPack`, `importPack`, `coverageReport`)
- **Per-Language Expert RSI Loops & Graphs (81 Experts):** `window.ConstructULangRSI` (`buildGraph`, `runCycle`, `listExperts`, `renderGraphSvg`, `resetExpert`, `onChange`)
- **Surgical Engine (Impact Radius, Invariants, SHA-256 Receipts, Permissions, Repair Loop):** `window.ConstructUSurgeon` (`analyzeCallGraph`, `computeImpactRadius`, `evaluateInvariants`, `addInvariant`, `createReceipt`, `checkPermission`, `parseErrorLocations`, `buildRepairPrompt`)
- **Agent Control Port (v1.11.0 — Full AI/LLM/MCP Wiring: Snapshot, Diagnostics, Breakpoints, Last Green, Atomic Transactions, Git Graph, WS Relay):** `window.ConstructUAgentPort` (`bindHost`, `getSnapshot`, `applyVerifiedPatch`, `createCheckpoint`, `rollbackCheckpoint`, `stagePendingLesson`, `promoteIfVerified`, `dispatch`, `connectBridgeWs`, `disconnectBridgeWs`, `getWsStatus`, `onChange`)
- **Editor Pro (v1.4.0 — Code Folding, Multi-Occurrence `Ctrl+D`, Brackets, Windowed Highlighting, Diagnostics):** `window.ConstructUEditorPro` (`findFoldRegions`, `applyFoldView`, `findOccurrences`, `nextOccurrence`, `autoClosePair`, `findMatchingBracket`, `windowedHighlight`, `summarizeDiagnostics`)
- **REA Engine (v1.5.0 — `morluto/rea` v7.1.0 Clean-Room Reverse Engineering):** `window.ConstructUREA` (`analyzeArtifact`, `detectMagic`, `shannonEntropy`, `extractStrings`, `buildCleanRoomPrompt`, `searchDomains`, `searchPlaybook`, `getMcpConfig`, `getMcpConfigJson`)
- **Obsidian GPU Backdrop (v1.7.0 — WebGPU `WGSL` + WebGL2/WebGL1 `GLSL`):** `window.ConstructUGpuBackdrop` (`init`, `setActive`, `getStatus`, `stop`)
- **Real-Time Super-Debugger (v1.9.0 — Live Diagnostics, Breakpoints, JS/Python Step-Trace, Last Green Guard, Atomic Multi-File Transactions):** `window.ConstructUDebugger` (`analyzeLive`, `toggleBreakpoint`, `listBreakpoints`, `recordGreen`, `getLastGreen`, `buildNativeDebugCmd`, `traceJs`, `proposeTransaction`)
- **Model Hub & Auto-Connector (v1.17.0 — Inline Composer Picker, Ollama/LM Studio/vLLM Auto-Discovery, 9 Cloud/Local Presets, Custom Plugin Registry):** `window.ConstructUModelHub` (`bindHost`, `list`, `getActive`, `select`, `discoverAll`, `registerPlugin`, `removePlugin`, `updatePill`, `onChange`)
- **VoiceStudio Connector (v1.18.0 — Optional `debpalash/VoiceStudio` TTS/STT with zero-RAM browser fallback):** `window.ConstructUVoiceStudio` (`getUrl`, `setUrl`, `getVoice`, `setVoice`, `probe`, `speak`)
- **Chat History & Memory (v1.23.0):** `window.ConstructUChatMemory` (`saveOrUpdateChat`, `deleteChat`, `listChats`, `getChat`, `listMemories`, `addMemory`, `deleteMemory`, `isMemoryEnabled`, `setMemoryEnabled`, `evaluateAllChats`, `findRelevantSnippets`, `buildMemoryPrompt`, `exportJson`, `clearAll`) — stores lightweight `{ id, name, mimeType }` image refs in `localStorage` and delegates binary image blobs to **IndexedDB** via `window.ConstructUImageStore` (`image-store.js`).
- **Modular Core (`v1.23.0`):** `window.ConstructUIdeModule` (`ide-module.js` — Code IDE, Diff Gate, Bridge & Preview) and `window.ConstructUChatModule` (`chat-module.js` — Chat, Composer, Streaming, Voice, Vision History Hydration, and autonomous `web_search` / `run_code` / `remember` / `learn_skill` tool loop + `/learn` command), keeping `app.js` lean and fast to iterate on.
- **Closed-Loop RSI & Learned Skills (`rsi-engine.js`):** `window.ConstructURsiEngine` — distills reusable skills (`<=60`-char index descriptions), user corrections, and verified self-healing `run_code` recoveries into a persistent Skill ↔ Memory learning graph that grows with every session.
- **IDE Utilities:** `window.ConstructUIdeTools` (`createHistory`, `smartFormat`, `computeDiff`, `highlightCode`, `buildJsPreviewDoc`, `buildZipBlob`)

## Key Shortcuts
`Ctrl+B` Left panel · `Ctrl+J` Right OR panel · `Ctrl+S` Save · `Ctrl+D` Next occurrence · `Ctrl+/` Toggle comment · `Ctrl+F` Find/Replace · `Ctrl+G` Go to line · `Ctrl+Z` / `Ctrl+Y` Undo/Redo · `Ctrl+Shift+T` Reopen closed tab · `Alt+Z` Word wrap · `Shift+Tab` Unindent.

## Files
`index.html` · `styles.css` · `app.js` · `ide-module.js` · `chat-module.js` · `image-store.js` · `rsi-engine.js` · `languages.js` · `targets.js` · `ide-tools.js` · `or-suite.js` · `lang-rag.js` · `lang-rsi.js` · `surgeon.js` · `knowledge-engine.js` · `editor-pro.js` · `agent-port.js` · `rea-engine.js` · `gpu-backdrop.js` · `debugger.js` · `frontend-engine.js` · `frontend-portal.js` · `ecosystem-blueprints.js` · `voicestudio-client.js` · `frontend-ui.js` · `model-hub.js` · `chat-memory.js` · `toolchain-ui.js` · `updater-ui.js` · `manifest.webmanifest` · `favicon.svg` · `server_bridge.py` · `security_sandbox.py` · `iiab_offline.py` · `toolchain_installer.py` · `updater.py` · `mcp_bridge.py` · `a2a_support.py` · `.well-known/agent.json` · `AGENTS.md` · `llms.txt` · `docs/*`

## Brand & App Store Icon Pack (`v1.8.0+`)
- **Black App Store / PWA:** `construct-u-favicon-1024.png`, `construct-u-icon-512.png`, `construct-u-favicon-256.png`, `construct-u-icon-192.png`, `construct-u-icon-180.png`
- **White Background:** `construct-u-icon-white-1024.png`, `construct-u-icon-white-256.png`
- **Transparent Cutout (RGBA):** `construct-u-icon-transparent-1024.png`, `construct-u-icon-transparent-256.png`
- **TheAiCollective × Construct U Crest (Edge-Aligned `d0b18fd`):** `construct-u-collective-{1024,256}.png`, `construct-u-collective-white-{1024,256}.png`, `construct-u-collective-transparent-{1024,256}.png`
- **TheAiCollective × Construct U Crest (Signature Edition — 5-stop spectrum + palm catchlight + glass bevel):** `construct-u-collective-signature-{1024,256}.png`, `construct-u-collective-signature-white-{1024,256}.png`, `construct-u-collective-signature-transparent-{1024,256}.png`

## Verification Self-Tests
```bash
node --check image-store.js chat-memory.js ide-module.js chat-module.js model-hub.js languages.js targets.js ide-tools.js or-suite.js lang-rag.js lang-rsi.js surgeon.js knowledge-engine.js editor-pro.js agent-port.js rea-engine.js gpu-backdrop.js debugger.js app.js
python server_bridge.py --self-test
python mcp_bridge.py --self-test
```

## Notes
- Compiled languages (Rust, C++, Go, Swift, Kotlin, etc.) and LSP servers (`rust-analyzer`, `clangd`, `typescript-language-server`, `gopls`, `pyright-langserver`, `jdtls`) execute locally only when installed on the host and `server_bridge.py` is running; missing ones show exact install hints in **Deps → LSP & Compiler Matrix**.
- `crates.io` searches route automatically through `server_bridge.py` (`/proxy/crates`) when online, eliminating `HTTP 403` User-Agent blocks.
- RSI lessons observed during a Surgery Pass are staged first and promoted into a language Expert's RAG pack & graph **only after** a verified `exitCode === 0` & `invariantsPassed === true` SHA-256 receipt lands.
- API keys entered in Settings are stored only in browser `localStorage` on your device.
- Version: `v1.23.0` (Private repository — Modular `ide-module.js` + `chat-module.js` refactor, **IndexedDB** persistent 27L Vision image history via `image-store.js`, Native **FEQ v3.0** default brain with auto-install/auto-download launchers, live `Exact K=8 / Turbo K=6 / CANP M=6` mode bar + telemetry HUD, `<think>` collapsible blocks, Right-panel Auto-Update icon & approval-gated Update Center, Top-5 Priority & approval-gated toolchain installer, Chat History & Cross-Chat Memory + Purge Trash button, optional `debpalash/VoiceStudio` TTS/STT connector, inline Composer Model Picker & Auto-Plugin Hub, `FrontEnd` Cult-UI 3D A2A portal, `20` Ecosystem Blueprints, IIAB/Kiwix offline knowledge engine, fail-closed `pydantic/monty` & `google/osv-scanner`, 29 MCP/A2A tools, multi-shell terminal).

## License & Intellectual Property

Copyright (c) 2026 **TheAiCollective.art** (*Autonomous Recycled Tech*).

Construct U — including its source code, architecture, UI/UX, brand assets, crests, scripts, and documentation — is the original intellectual property of **TheAiCollective.art**, released open-source under the **Apache License 2.0** (free to use, modify, redistribute, and build upon, personally or commercially, with attribution to **TheAiCollective.art**). See **[LICENSE](LICENSE)** and **[NOTICE](NOTICE)** for full terms. Optional external components such as **FEQ (Framework Engine Quantized)** and **Qwen4-35B-A3B** remain governed by their respective open-source licenses (Apache-2.0).
