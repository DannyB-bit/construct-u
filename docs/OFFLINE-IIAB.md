# Offline Knowledge Library — Internet-in-a-Box (`IIAB`) & Kiwix

Pair **Construct U** with **[Internet-in-a-Box (`iiab`)](https://github.com/iiab/iiab)** or **`kiwix-serve`** on your **Raspberry Pi 4** (or any LAN machine) to keep Wikipedia, StackOverflow, DevDocs/MDN, Project Gutenberg, Khan Academy, and OpenStreetMap searchable **100% offline**.

---

## Option 1: Full Internet-in-a-Box on Raspberry Pi 4 (Recommended)

1. Flash **Raspberry Pi OS (64-bit)** to a microSD card or SSD (`>= 64 GB` recommended if storing `.zim` packs).
2. Boot with temporary Ethernet/Wi-Fi and run:
   ```bash
   curl iiab.io/install.txt | bash
   ```
3. Once installed, IIAB serves offline libraries on your LAN (typically `http://box.lan` or `http://192.168.1.207:8080`).
4. Load `.zim` packs inside IIAB Admin Console (start lean: **Wikipedia Mini**, **StackOverflow**, **DevDocs**).

## Option 2: Lightweight `kiwix-serve` (Any PC / Linux / Pi 4)

```bash
kiwix-serve --port 8080 /path/to/wikipedia_en_mini.zim /path/to/stackoverflow.zim
```

---

## Connect to Construct U (`v1.16.0`)

1. Start `python server_bridge.py` (`http://127.0.0.1:8766`).
2. Optionally set `IIAB_URL` before starting the bridge:
   ```powershell
   $env:IIAB_URL="http://192.168.1.207:8080"
   python server_bridge.py
   ```
3. Open Construct U → **Door icon (`FrontEnd`)** → **`Blueprints`** → **IIAB / Kiwix Offline Knowledge Library**:
   - Enter `http://192.168.1.207:8080` (or `http://box.lan`) and click **`Probe Library`** to inspect installed `.zim` books.
   - Use **`Search Offline`** right there — saving the URL automatically enables **`IIAB Offline`** as the **10th search channel** inside Left Panel **Web Research** (`Deep Web`, `Coding Truth`, `Academic`).

## Bridge, MCP & A2A Endpoints

| Interface | Endpoint / Tool | Purpose |
| :--- | :--- | :--- |
| HTTP Bridge (`:8766`) | `GET /iiab/status?url=...` | Probes Kiwix OPDS `/catalog/v2/entries` and lists installed `.zim` books |
| HTTP Bridge (`:8766`) | `GET /iiab/search?q=...&url=...&book=...&limit=8` | Searches `.zim` articles and returns normalized `{title, url, snippet, source}` |
| MCP / A2A (`:8767`) | `iiab_status`, `iiab_search` | Exposes offline library discovery & search to external AI agents (`29` total skills) |

## Security Guard (LAN/Localhost Only)

`iiab_offline.py` enforces an explicit SSRF allowlist allowing **only** `http`/`https` URLs pointing to `localhost`, `127.0.0.1`, `::1`, `.lan`, `.local`, or RFC1918 private LAN IPs (`10.x`, `172.16-31.x`, `192.168.x`). Public internet URLs are rejected automatically.
