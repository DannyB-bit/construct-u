# Troubleshooting & Quick Fixes

Spot a problem? Find the matching message below and copy-paste the fix.

---

### 1. `"python is not recognized"` (Windows)
- Install Python from https://www.python.org/downloads/ and **check `"Add python.exe to PATH"`** on the first screen.
- Close PowerShell, open a new PowerShell window, and try `python --version` (or `py --version`).
- On Mac/Linux, use **`python3`** instead of `python`.

### 2. Blank Screen or Features Missing
- **Did you double-click `index.html`?** That opens `file://...` which browsers restrict.
- Start the server inside `construct-u-studio`:
  ```bash
  python -m http.server 8765 --bind 127.0.0.1
  ```
- Then visit **`http://127.0.0.1:8765/`** (not `file://`).

### 3. `"Bridge: Offline"` or Terminal Says Cannot Connect
- Open a *second* PowerShell/Terminal window in `construct-u-studio` and run:
  ```bash
  python server_bridge.py
  ```
- Keep that window open. Refresh the browser page. You should see **`Bridge: Live`**.

### 4. Ollama Says `"Failed to fetch"` / CORS Error
- Your browser is blocking `http://127.0.0.1:8765` from talking to `http://localhost:11434`.
- Quit Ollama if running in the tray, then start it with:
  ```powershell
  # Windows PowerShell
  $env:OLLAMA_ORIGINS="http://127.0.0.1:8765,http://localhost:8765"
  ollama serve
  ```
  ```bash
  # Mac / Linux
  OLLAMA_ORIGINS="http://127.0.0.1:8765,http://localhost:8765" ollama serve
  ```

### 5. Shell Dropdown Shows `(missing)` (e.g. `PowerShell 7 (missing)`)
- That just means that optional shell is not installed on your PC yet.
- Any enabled shell (`PowerShell`, `CMD`, `Git Bash`, `WSL / Linux`) works immediately.
- To add **Git Bash** on Windows: install Git from https://git-scm.com/download/win.
- To add **PowerShell 7**: `winget install Microsoft.PowerShell`.
- To add **WSL / Linux**: run `wsl --install` in Administrator PowerShell.

### 6. Compiler or LSP Missing (`rustc`, `g++`, `go`, `clangd`, etc.)
- Open **`Deps`** tab inside the right **Code IDE** panel (`Ctrl + J`) to see exactly which tools are installed vs missing and copy the install command.
- See the table in **[ADVANCED-MCP-AND-API.md](ADVANCED-MCP-AND-API.md#5-optional-host-compilers--lsps)**.

### 7. `crates.io` Returns HTTP 403
- Make sure `python server_bridge.py` is running — Construct U routes `crates.io` lookups through `http://127.0.0.1:8766/proxy/crates` automatically to avoid `User-Agent` blocks.

### 8. External MCP or A2A Agent Can't Connect
- Check `python mcp_bridge.py` is running in its own window.
- Verify health: open `http://127.0.0.1:8767/health` or `http://127.0.0.1:8767/.well-known/agent.json`.
- For STDIO clients (Claude/Cursor/Antigravity), verify the path to `mcp_bridge.py` in your JSON config uses forward slashes `/` and matches where your folder lives.

### 9. Microphone / Voice Button Doesn't Listen
- Use **Chrome**, **Edge**, or **Safari** on `http://127.0.0.1:8765/` and click **Allow** when asked for microphone permission.

### 10. Dark Theme Shader Looks Static
- If your computer has **"Reduce Motion"** enabled in OS Accessibility settings, `gpu-backdrop.js` intentionally renders one sharp static frame to stay comfortable and save battery. Everything works normally!

### 11. How Do I Update Construct U?
```bash
git pull origin main
```
Then refresh the browser with **`Ctrl + Shift + R`** (Windows/Linux) or **`Cmd + Shift + R`** (Mac).

### 12. How Do I Reset Broken Settings Without Losing Files?
- Open browser DevTools (`F12`) → **Application** → **Local Storage** → `http://127.0.0.1:8765`, clear entries, and reload. (Files saved to your actual disk folder are never deleted.)
