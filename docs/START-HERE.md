# Start Here — Your First 5 Minutes with Construct U

Never written a line of code? Never used an AI app on your own computer? **You are in the right place.** This guide explains everything in plain English, one small step at a time.

---

## What Is Construct U?

Think of Construct U as a **clean, private workbench** that opens inside your web browser (like Chrome, Edge, Firefox, or Safari). It has three simple areas:

```text
+--------------------+------------------------+-------------------------+
|  LEFT PANEL        |  CENTER CHAT           |  RIGHT PANEL            |
|  (Ctrl + B)        |  (Always visible)      |  (Ctrl + J)             |
|                    |                        |                         |
|  • Files           |  Talk to an AI helper  |  • Code editor          |
|  • Web Research    |  (type or use voice)   |  • Built-in Terminal    |
|                    |                        |  • Live Debugger        |
|  Find answers      |  Ask questions, get    |  • Safety checks        |
|  from 9 live       |  explanations, or send |  • Undo / Checkpoints   |
|  sources at once.  |  code straight to IDE. |  • AI Agent controls    |
+--------------------+------------------------+-------------------------+
```

> **Good to know:** Construct U runs **right on your own computer**. It does not require an account, does not upload your files to a company server, and does not track you.

---

## Step 1: Check If You Have Python (1 Minute)

Construct U uses a tiny helper program called **Python** only to open the webpage cleanly on your computer (just like a mini light switch).

### On Windows
1. Click the **Start Menu**, type **`PowerShell`**, and press **Enter**.
2. Copy and paste this line, then press **Enter**:
   ```powershell
   python --version
   ```
3. **If you see** `Python 3.10...` (or `3.11`, `3.12`, `3.13`), **you're ready!** Skip to Step 2.
4. **If you see an error** (or the Microsoft Store opens):
   - Open your browser and go to https://www.python.org/downloads/
   - Click the yellow **Download Python** button and open the installer.
   - **Important:** Check the box **"Add python.exe to PATH"** at the bottom before clicking **Install Now**.
   - Close and re-open PowerShell, then check `python --version` again.

### On Mac (macOS)
1. Press **Command (⌘) + Space**, type **`Terminal`**, and press **Enter**.
2. Run: `python3 --version`
3. If macOS asks to install Command Line Developer Tools, click **Install** (or install Python from https://www.python.org/downloads/).

### On Linux (Ubuntu / Debian)
1. Open your Terminal and run:
   ```bash
   python3 --version
   ```
2. If missing, run: `sudo apt update && sudo apt install -y python3`

---

## Step 2: Get the Construct U Folder

- **If you already have the `construct-u-studio` folder** on your PC (for example `C:\ZwebUI\construct-u-studio`), skip to Step 3!
- **If you downloaded it from GitHub as a ZIP:** unzip it to a simple folder like `C:\construct-u` (Windows) or `~/construct-u` (Mac/Linux).
- **If you use Git** (note: this repository is private, so you need access to `DannyB-bit/construct-u`):
  ```bash
  git clone https://github.com/DannyB-bit/construct-u.git
  ```

---

## Step 3: Turn Construct U On (1 Command)

1. Open **PowerShell** (Windows) or **Terminal** (Mac/Linux).
2. Move into your Construct U folder (replace the path with yours if different):
   ```powershell
   # Windows PowerShell example:
   cd C:\ZwebUI\construct-u-studio

   # Start the app:
   python -m http.server 8765 --bind 127.0.0.1
   ```
   *(On Mac/Linux, use `python3` instead of `python`.)*
3. **Leave that small black/blue window open.** That window is keeping the webpage turned on.
4. Open your web browser and visit:
   - **http://127.0.0.1:8765/**

> **Why not just double-click `index.html`?** Modern browsers lock certain features when files open directly from disk (`file://`). Visiting `http://127.0.0.1:8765/` unlocks everything safely while staying 100% private on your own computer (`127.0.0.1` always means *"only this computer"*).

---

## Step 4: Take a 30-Second Look Around

1. **Top-right theme buttons:** click **`White`**, **`Grey`**, **`Dark`**, or **`Color`** to pick what feels easiest on your eyes. Construct U remembers your choice.
2. **Left panel (`Ctrl + B`):** click the left toggle icon in the top-left corner to attach files or run live **Web Research** across 9 sources.
3. **Right panel (`Ctrl + J`):** click the right toggle icon in the top-right corner to open the **Code IDE** (*Operating Room*).
4. **Gear icon (`Settings`):** click the gear button in the top-right to connect an AI brain — see **[Connect an AI Brain (`CONNECT-AI.md`)](CONNECT-AI.md)**.
5. **Turn it off anytime:** go back to the PowerShell/Terminal window and press **`Ctrl + C`**. Closing the browser tab alone won't delete anything.

---

## Optional Helper Windows (When You Want Extra Power)

Construct U works right away with just Step 3. Later, when you want the **built-in Terminal**, **real compiler checks**, or **external AI agent tools**, open a *second* PowerShell/Terminal window in the same folder:

```bash
python server_bridge.py   # Unlocks built-in Terminal, real compiler checks, Git Graph & Debugger (port 8766)
python mcp_bridge.py      # Unlocks live connection for external AI tools like Claude/Cursor (port 8767)
```

---

## Plain-English Glossary (No Jargon!)

| Word | What It Actually Means |
| :--- | :--- |
| **AI Model / Brain** | The software that reads your message and writes a reply (free on your PC via Ollama, or online via an API). |
| **API Key** | A private password from an AI company that lets Construct U talk to their AI. Saved **only** in your browser. |
| **Localhost / `127.0.0.1`** | Your own computer talking only to itself — nothing goes out to the internet unless you ask it to. |
| **Terminal (`Term`)** | A text box where you type short computer commands (PowerShell, CMD, Git Bash, or Linux/WSL). |
| **IDE** | *Code Workbench* — the right panel where you read, edit, run, and check code safely. |
| **Bridge (`server_bridge.py`)** | A small local helper that lets your browser run real terminals, compilers, and Git history checks safely. |
| **MCP** | A standard plug that lets outside AI apps (like Claude, Cursor, or Antigravity) see and safely help inside Construct U. |
| **RAG** | A smart reference binder attached to each coding language so answers stay accurate instead of guessing. |
| **Checkpoint** | A *"save point"* (like in a video game) so you can instantly undo changes if something goes wrong. |

---

## Next Step

Ready to make the center chat answer your questions? Open **[CONNECT-AI.md](CONNECT-AI.md)**!
