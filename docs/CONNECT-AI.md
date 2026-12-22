# Connect an AI Brain to Construct U

Construct U comes pre-wired with **FEQ v3.0 (`Qwen4-35B-A3B` + 27L Vision)** as its **default local brain** — running a 35B MoE model + multimodal vision in **8 GiB RAM** with live mode switching (`Exact K=8` / `Turbo K=6` / `CANP M=6`), `<think>` reasoning toggle, and real-time telemetry HUD.

| Option | Cost | Privacy | Best For |
| :--- | :--- | :--- | :--- |
| **0. FEQ v3.0 — Default (`Qwen4-35B-A3B` + 27L Vision)** | Free forever | 100% local & offline | Built-in flagship brain (`8 GiB+` RAM, text + vision) |
| **A. Ollama (Local)** | Free forever | 100% on your PC (works offline!) | Alternative lightweight local models |
| **B. OpenAI-Compatible API** | Pay-per-use or free tier (depends on provider) | Sent to the provider you choose | Older/low-RAM laptops, or top cloud models |
| **C. WebLLM (In-Browser)** | Free | 100% in your browser | Experimental GPU-in-browser setups |

> **Zero lock-in:** You can switch between options anytime from the inline **Model Picker** pill inside the chat composer or the **Settings** gear icon (top-right corner).

---

## Option 0: FEQ v3.0 (Default Built-In Brain + 27L Vision)

Run the 1-click launcher — it automatically installs `feq[hub]`, downloads `TheAiCollectiveART/Qwen4-35b-a3b-Anywhere` (`FEQ-NVQ2F-68` + 27L Vision, resumable) if missing, builds the native engine, starts all local services (`8080`, `8766`, `8765`), and opens Construct U in app mode:

- **macOS / Linux:**
  ```bash
  ./scripts/start-feq-studio.sh
  # Optional flags: --mode exact|turbo|canp  --weights-dir /path/to/weights  --no-browser
  ```
- **Windows PowerShell:**
  ```powershell
  .\scripts\start-feq-studio.ps1
  # Optional flags: -Mode exact|turbo|canp  -WeightsDir C:\path\to\weights  -Detached  -NoBrowser
  ```

### Install Desktop App Icon (macOS / Windows / Linux)
Want a double-click **Construct U** desktop icon using the official Signature crest logo?
- **macOS / Linux:** `./scripts/install-desktop-icon.sh` (pass `--weights-dir /path/to/weights` if you already have weights; `--daemon` mode runs automatically when clicked; stop with `./scripts/start-feq-studio.sh --stop`).
- **Windows:** `.\scripts\install-desktop-icon.ps1` (creates Desktop + Start Menu `Construct U.lnk` with `.ico` logo).
- **Direct Python (any OS):** `python3 scripts/install_desktop_app.py` (pass `--uninstall` to remove).

### Built-In FEQ Controls (Above the Composer)
- **`FEQ v3.0 · Auto`:** Automatically chooses the optimal routing tier per prompt and hardware headroom:
  - **`Exact K=8`** when RAM is abundant or a prompt demands high-precision rigor (proofs, math derivations, security audits, verification).
  - **`CANP M=6`** for short fast-burst casual turns (`Think OFF`, no image/code).
  - **`Turbo K=6`** (EMNLP Eq. 4) for coding, debugging, vision, and general reasoning (`100%` exam accuracy, faster decode, lower SSD I/O).
- **`Think ON / OFF`:** Toggle `<think>` reasoning (rendered inside collapsible **Thinking** cards and automatically stripped during Live Talk voice playback).
- **Automatic 27L Vision:** Attach an image with the **paperclip icon**, paste a screenshot (`Ctrl/Cmd+V`), or drag-and-drop it onto the chat box — images route automatically to FEQ's built-in 27-layer Vision Tower + 3D M-RoPE (no separate button needed).
- **Live Telemetry:** Displays active tier (`NVQ2F-68`), `tok/s`, `LRU hit%`, and `NVMe GiB` after each turn.

---

## Option A: Ollama (Free & Private on Your Computer)

1. Go to https://ollama.com/download and install **Ollama** for Windows, Mac, or Linux.
2. Open **PowerShell** (Windows) or **Terminal** (Mac/Linux) and download a model that fits your computer's memory (RAM):

   | Your Computer's RAM | Recommended Starter Command | Why |
   | :--- | :--- | :--- |
   | **6–8 GB RAM** | `ollama pull qwen2.5-coder:1.5b` | Fast & light — won't freeze your PC |
   | **16 GB RAM** | `ollama pull qwen2.5-coder:7b` | Great balance of smarts and speed |
   | **32 GB+ RAM** | `ollama pull qwen2.5-coder:14b` | Strong coding & reasoning quality |

   *(Want general chat instead of coding? Try `ollama pull llama3.2:1b` on small PCs or `llama3.2:3b` on 16 GB PCs.)*

3. Make sure Ollama allows your local Construct U page (`http://127.0.0.1:8765`) to talk to it:
   - **Windows PowerShell (for current session):**
     ```powershell
     $env:OLLAMA_ORIGINS="http://127.0.0.1:8765,http://localhost:8765"
     ollama serve
     ```
     *(If Ollama is already running in your system tray, quit it first or set `OLLAMA_ORIGINS` in Windows Environment Variables.)*
   - **Mac / Linux:**
     ```bash
     OLLAMA_ORIGINS="http://127.0.0.1:8765,http://localhost:8765" ollama serve
     ```

4. In **Construct U**, click the **Settings gear icon** (top-right) and fill in:
   - **Provider:** `Ollama (Local Streaming)`
   - **Endpoint:** `http://localhost:11434/api/chat`
   - **Model:** exact name you pulled (e.g. `qwen2.5-coder:1.5b` or `qwen2.5-coder:7b`)
   - **API Key:** leave blank (not needed!)
5. Click **Save**, type `"Say hello!"` in the bottom chat bar, and press **Enter**!

---

## Option B: OpenAI-Compatible APIs (Cloud or LM Studio)

Use this option if your PC has low RAM/storage, or if you want to connect **OpenAI**, **OpenRouter**, **Groq**, **DeepSeek**, **Together**, **LM Studio**, or **vLLM**.

1. Click the **Settings gear icon** (top-right).
2. Choose **Provider:** `OpenAI-Compatible (/v1/chat/completions)`.
3. Fill in the matching row below:

| Service | Endpoint URL | Example Model Name | API Key Needed? |
| :--- | :--- | :--- | :--- |
| **LM Studio (local)** | `http://localhost:1234/v1/chat/completions` | *(your loaded model)* | Leave blank |
| **OpenAI** | `https://api.openai.com/v1/chat/completions` | `gpt-4o-mini` | Yes (`sk-...`) |
| **OpenRouter** | `https://openrouter.ai/api/v1/chat/completions` | `anthropic/claude-sonnet-4` | Yes |
| **Groq** | `https://api.groq.com/openai/v1/chat/completions` | `llama-3.3-70b-versatile` | Yes |
| **DeepSeek** | `https://api.deepseek.com/v1/chat/completions` | `deepseek-chat` | Yes |

4. Paste your **API Key** (if required) and click **Save**.

> **Where is my API key stored?** Only inside your browser's own `localStorage` on this computer. Construct U has no central server and never sends your key anywhere except directly to the Endpoint URL you entered.

---

## Option C: WebLLM (In-Browser, Optional)

If you have a WebGPU-capable browser and want to run a model directly inside Chrome/Edge without installing Ollama:
1. Place your `web-llm.js` module one folder above `construct-u-studio` (`../web-llm.js`).
2. In **Settings**, choose **Provider:** `WebLLM (In-Browser, ../web-llm.js)`.
3. Enter your model ID and click **Save**.

---

## Extra Chat Superpowers (Built In)

Look at the small icons inside the bottom message box:

- **Paperclip (`Attach file`):** send a text or code file along with your question.
- **Globe (`Live Web Research on send`):** automatically searches **9 live sources** (Wikipedia, DuckDuckGo, HackerNews, StackOverflow, GitHub, OpenAlex, MDN Docs, crates.io, npm) and attaches cited answers `[1]..[n]` so the AI gives up-to-date facts instead of guessing!
- **Code brackets (`Open Code IDE`):** opens the right panel (`Ctrl + J`).
- **Speaker icon (`Read responses aloud`):** turns live voice playback on/off.
- **Microphone (`Live Talk`):** speak your question instead of typing *(requires Chrome/Edge/Safari microphone permission)*.

---

## Automatic Live IDE Awareness (`v1.11.0+`)

When you send a message while the **Code IDE** is open, Construct U automatically attaches a compact **`[LIVE IDE STATE]`** snapshot so your AI sees:
- Active filename & language
- Current live syntax/invariant errors & line numbers
- Any red breakpoint dots you placed
- Your **Last Green** (last verified working) state

You don't have to copy-paste errors anymore — just ask *"Why is this failing?"* and the AI already knows!

---

## Still Stuck?

Check **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** for copy-paste fixes for CORS, blank replies, or `"Failed to fetch"`.
