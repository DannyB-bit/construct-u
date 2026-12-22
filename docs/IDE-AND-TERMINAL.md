# Inside the Operating Room: Code IDE, Terminal & Debugger

Open the right-hand **Code IDE** panel anytime with **`Ctrl + J`** (or the right panel toggle icon in the top-right corner). It is organized like a calm, super-clean **Operating Room (`OR`)** with 4 tabs:

| Tab | Plain-English Role | What You Can Do |
| :--- | :--- | :--- |
| **`Code`** | Your workbench | Write/edit code in **81 languages**, preview HTML/JS, pick OS targets, use **Terminal (`Term`)** & **Debugger (`Watch` / `Dbg`)** |
| **`Deps`** | Supply cart | Automatically spots missing libraries (`Cargo.toml`, `package.json`, `requirements.txt`, `go.mod`) and shows installed compilers/LSPs |
| **`Nurses · RAG & MCP`** | Specialist helpers | Hybrid code search (**Nurse Trinity**), binary/file inspection (**Nurse REA**), safety scanner (**Nurse Guard**), **Nurse MCP**, 81 Language RAG packs & Expert RSI graphs |
| **`Agents · HITL`** | Observation gallery | Human-in-the-loop safety gate (`Require Diff Approval`), save points (**Checkpoints**), **Commit & Checkpoint Graph**, **SHA-256 receipts**, and audit log |

---

## 1. Using the Built-In Multi-Shell Terminal (`Term`)

Requires `python server_bridge.py` running in a background window (`http://127.0.0.1:8766`).

1. Open the right panel (`Ctrl + J`) and make sure you are on the **`Code`** tab.
2. Click **`Term`** in the editor toolbar.
3. Pick your shell from the dropdown menu:
   - **`PowerShell`** (`PS>`) — default on Windows
   - **`PowerShell 7`** — enabled automatically if `pwsh` is installed
   - **`CMD`** (`C:\>`) — Windows Command Prompt
   - **`Git Bash`** (`BASH>`) — Unix-style tools on Windows (`C:/...` paths)
   - **`WSL / Linux`** (`WSL>`) — real Linux environment inside Windows
   - **`Bash` / `Zsh` / `sh`** — automatically detected on macOS / Linux
   *(Shells not installed on your computer appear greyed out with `(missing)` — nothing crashes or fakes output.)*
4. Type any command and press **Enter** (or click **`Run`**).
   - **Folder persists:** running `cd ..` remembers your new folder for the next command.
   - **Command history:** press **Up Arrow (`↑`)** and **Down Arrow (`↓`)** to recall earlier commands.
   - **Clear screen:** click **`Clr`** anytime.
   - **Verified receipts:** every command shows its exact exit code (`exit 0` = success), duration (`ms`), and short SHA-256 fingerprint.
   - **Safety timeout:** commands automatically stop after **10 seconds** so a stuck command can never freeze your PC.

> **Safety reminder:** The terminal runs real commands on your computer. Only run commands you understand or trust.

---

## 2. Real-Time Super-Debugger (`Watch` & `Dbg`)

- **Live error strip (`#ide-diag-bar`):** checks brackets, strings, JSON, JS syntax, and safety invariants **while you type** — no waiting for a crash.
- **Line breakpoints:** click any **line number** in the gutter to toggle a red breakpoint dot. Breakpoints are saved automatically and visible to connected AI agents.
- **`Last Green` safety net:** every time a file verifies with `exit 0`, Construct U saves a **Last Green** copy. Use **`Diff Green`** to compare what changed or **`Restore`** to jump right back to working code.
- **Step & variable tracing (`Dbg`):**
  - **JavaScript:** browser-side step/variable capture (`traceJs`).
  - **Python:** real `sys.settrace` step/variable capture via `server_bridge.py` (`POST /debug/trace`).
  - **Native / Compiled:** one-click command builder for `lldb`, `gdb`, `node --inspect-brk`, and `pdb`.
- **`Watch` mode:** keeps diagnostics refreshing cleanly as you edit.

---

## 3. Working With Safety Nets (`Agents · HITL` Tab)

- **`Require Diff Approval` (ON by default):** AI agents **cannot silently overwrite your files**. Every proposed edit opens a side-by-side **Unified Diff** modal so you approve or reject it.
- **Checkpoints & Rollback:** create an atomic multi-file save point before big changes and roll back in one click.
- **Commit & Checkpoint Graph:** visual colored branch/lane dot graph showing your real Git commits (`GET /git/graph` when `server_bridge.py` is running) or your in-browser Checkpoints & SHA-256 receipts when offline.
- **Surgical Invariants Gate:** blocks risky patches unless invariants pass.
- **SHA-256 Execution Receipts:** tamper-evident proof showing *what* ran, *whether it passed*, *how fast*, and *its exact hash*.

---

## 4. `Deps` & `Nurses · RAG & MCP` Highlights

- **`Deps`:** scans imports in your open file and highlights missing packages (`Cargo.toml`, `package.json`, `requirements.txt`, `go.mod`). Click **`Auto-Sync Missing`** to update manifests or view exact install commands in **LSP & Compiler Matrix**.
- **Nurse Trinity:** instant hybrid code search across your workspace (Okapi BM25 + TF-IDF Cosine + Symbol Graph + RRF `k=60`).
- **Nurse REA (`morluto/rea` v7.1.0):** safe static inspection of binaries/files (magic bytes, SHA-256, Shannon entropy, strings, URLs, IPC, APIs) across 31 reverse-engineering domains — never executes unknown files.
- **Nurse Guard:** quick pre-op check for leaked secrets, XSS, `eval()`, leftover `TODO`s, and unbalanced braces.
- **81 Language RAG Packs & Expert RSI Graphs:** every supported language (ranked **`#1` Rust → `#2` C++ → `#3` React → `#4` Node.js/JS → … → Python last**) has its own dedicated knowledge pack and visual learning graph.

---

## 5. Essential Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + B` | Open / close Left Panel (`Files` & `Web Research`) |
| `Ctrl + J` | Open / close Right Panel (`Code IDE` / Operating Room) |
| `Ctrl + S` | Save active file |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo |
| `Ctrl + F` | Find & Replace (`Aa` case, `.*` regex) |
| `Ctrl + D` | Select next occurrence (multi-occurrence edit) |
| `Ctrl + G` | Go to line number |
| `Ctrl + /` | Toggle comment |
| `Ctrl + Shift + T` | Reopen closed tab |
| `Alt + Z` | Toggle word wrap |
| `Shift + Tab` | Unindent line / selection |
