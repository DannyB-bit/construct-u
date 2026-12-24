/* Construct U — Automatic Universal Model Hub, FEQ v3.0 Telemetry Bar & Composer Picker (v1.22.0) */
(function (global) {
  'use strict';

  const PLUGINS_KEY = 'construct_u_model_plugins_v1';
  const LAST_STATS_KEY = 'construct_u_feq_last_stats_v1';
  const PRESETS = [
    { id: 'feq', name: 'FEQ v4.6 (Qwen4-35B + Vision)', provider: 'openai', modelsUrl: 'http://127.0.0.1:8080/v1/models', chatUrl: 'http://127.0.0.1:8080/v1/chat/completions', statusUrl: 'http://127.0.0.1:8080/v1/feq/status', modeUrl: 'http://127.0.0.1:8080/v1/feq/mode', needsKey: false, defaultModel: 'qwen4-35b-a3b', badge: 'Local Default' },
    { id: 'feq-muse', name: 'FEQ v4.6 (Muse-Glimmer-1.5-30B)', provider: 'openai', modelsUrl: 'http://127.0.0.1:8080/v1/models', chatUrl: 'http://127.0.0.1:8080/v1/chat/completions', statusUrl: 'http://127.0.0.1:8080/v1/feq/status', modeUrl: 'http://127.0.0.1:8080/v1/feq/mode', needsKey: false, defaultModel: 'muse-glimmer-1.5-30b', badge: 'Local · 30B Dense' },
    { id: 'gemini', name: 'Google Gemini', provider: 'openai', modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/models', chatUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', needsKey: true, defaultModel: 'gemini-2.5-flash', badge: 'Free Key · Cloud', keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'Get free Gemini API key ↗' },
    { id: 'ollama', name: 'Ollama (Local)', provider: 'ollama', modelsUrl: 'http://localhost:11434/api/tags', chatUrl: 'http://localhost:11434/api/chat', needsKey: false, defaultModel: 'qwen2.5-coder:1.5b', badge: 'Local Free' },
    { id: 'lmstudio', name: 'LM Studio (Local)', provider: 'openai', modelsUrl: 'http://localhost:1234/v1/models', chatUrl: 'http://localhost:1234/v1/chat/completions', needsKey: false, defaultModel: 'local-model', badge: 'Local Free' },
    { id: 'vllm', name: 'vLLM / llama.cpp', provider: 'openai', modelsUrl: 'http://localhost:8000/v1/models', chatUrl: 'http://localhost:8000/v1/chat/completions', needsKey: false, defaultModel: 'default', badge: 'Local' },
    { id: 'openai', name: 'OpenAI', provider: 'openai', modelsUrl: 'https://api.openai.com/v1/models', chatUrl: 'https://api.openai.com/v1/chat/completions', needsKey: true, defaultModel: 'gpt-4o-mini', badge: 'Cloud', keyUrl: 'https://platform.openai.com/api-keys', keyHint: 'Get OpenAI key ↗' },
    { id: 'openrouter', name: 'OpenRouter', provider: 'openai', modelsUrl: 'https://openrouter.ai/api/v1/models', chatUrl: 'https://openrouter.ai/api/v1/chat/completions', needsKey: true, defaultModel: 'anthropic/claude-sonnet-4', badge: 'Multi-Model', keyUrl: 'https://openrouter.ai/keys', keyHint: 'Get OpenRouter key ↗' },
    { id: 'groq', name: 'Groq', provider: 'openai', modelsUrl: 'https://api.groq.com/openai/v1/models', chatUrl: 'https://api.groq.com/openai/v1/chat/completions', needsKey: true, defaultModel: 'llama-3.3-70b-versatile', badge: 'Ultra-Fast', keyUrl: 'https://console.groq.com/keys', keyHint: 'Get free Groq key ↗' },
    { id: 'deepseek', name: 'DeepSeek', provider: 'openai', modelsUrl: 'https://api.deepseek.com/v1/models', chatUrl: 'https://api.deepseek.com/v1/chat/completions', needsKey: true, defaultModel: 'deepseek-chat', badge: 'Cloud', keyUrl: 'https://platform.deepseek.com/api_keys', keyHint: 'Get DeepSeek key ↗' },
    { id: 'webllm', name: 'WebLLM (Browser)', provider: 'webllm', modelsUrl: '', chatUrl: '', needsKey: false, defaultModel: 'SmolLM2-135M-Instruct-q4f16_1-MLC', badge: 'In-Browser' },
  ];

  let discovered = [];
  let probeStatus = {};
  let customPlugins = loadPlugins();
  let hostApi = null;
  let scanning = false;
  let feqStatus = null;
  let telemetryTimer = null;
  let cachedLastStats = loadCachedStats();
  const listeners = new Set();

  function loadCachedStats() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(LAST_STATS_KEY);
      const obj = raw ? JSON.parse(raw) : null;
      return (obj && typeof obj === 'object') ? obj : {};
    } catch (_e) { return {}; }
  }

  function hasTelemetryNumbers(ls) {
    if (!ls || typeof ls !== 'object') return false;
    return Number(ls.decode_tps ?? ls.tok_s ?? 0) > 0
      || Number(ls.prefill_done ?? 0) > 0
      || Number(ls.nvme_gib ?? 0) > 0
      || (ls.lru_hit_pct !== undefined && ls.lru_hit_pct !== null && Number(ls.lru_hit_pct) > 0);
  }

  function mergeAndPersistStats(incoming) {
    const src = (incoming && typeof incoming === 'object') ? incoming : {};
    const merged = Object.assign({}, cachedLastStats);
    for (const k of Object.keys(src)) {
      const v = src[k];
      if (v === undefined || v === null) continue;
      if ((k === 'decode_tps' || k === 'tok_s' || k === 'nvme_gib') && Number(v) === 0 && Number(merged[k] || 0) > 0 && !hasTelemetryNumbers(src)) {
        continue;
      }
      merged[k] = v;
    }
    if (hasTelemetryNumbers(merged)) {
      const toStore = Object.assign({}, merged);
      delete toStore.phase;
      delete toStore.prefill_done;
      delete toStore.prefill_total;
      cachedLastStats = toStore;
      try { if (global.localStorage) global.localStorage.setItem(LAST_STATS_KEY, JSON.stringify(cachedLastStats)); } catch (_e) { }
    }
    return merged;
  }

  function loadPlugins() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(PLUGINS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_e) { return []; }
  }
  function savePlugins() {
    try { if (global.localStorage) global.localStorage.setItem(PLUGINS_KEY, JSON.stringify(customPlugins)); }
    catch (_e) { }
  }
  function emit() { listeners.forEach((fn) => { try { fn(getSummary()); } catch (_e) { } }); }

  function extractApiError(rawText, status) {
    try {
      const parsed = JSON.parse(rawText);
      const item = Array.isArray(parsed) ? parsed[0] : parsed;
      const msg = item?.error?.message || item?.message || item?.detail;
      if (msg) return String(msg).slice(0, 140);
    } catch (_e) { }
    return `HTTP ${status}`;
  }

  async function fetchJson(url, apiKey, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 2200);
    try {
      const headers = { Accept: 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const r = await fetch(url, { headers, signal: ctrl.signal });
      if (!r.ok) {
        const txt = await r.text().catch(() => '');
        throw new Error(extractApiError(txt, r.status));
      }
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  async function probePreset(preset, apiKey) {
    if (preset.provider === 'webllm') {
      probeStatus[preset.id] = { online: false, count: 0, note: 'Optional ../web-llm.js' };
      return [];
    }
    if (preset.needsKey && !apiKey) {
      probeStatus[preset.id] = { online: false, count: 0, note: 'Needs API key' };
      return [];
    }
    try {
      const data = await fetchJson(preset.modelsUrl, apiKey, preset.needsKey ? 3500 : 1800);
      let items = [];
      if (preset.provider === 'ollama' && Array.isArray(data.models)) {
        items = data.models.map((m) => ({
          id: `${preset.id}:${m.name}`, model: m.name, label: m.name,
          provider: 'ollama', endpoint: preset.chatUrl, apiKey: '',
          source: preset.name, online: true, meta: m.details?.parameter_size || '',
        }));
      } else if (Array.isArray(data.data)) {
        let rows = data.data;
        if (preset.id === 'gemini') {
          const chatOnly = rows.filter((m) => /gemini/i.test(String(m.id || '')) && !/embedding|imagen|veo|aqa/i.test(String(m.id || '')));
          if (chatOnly.length) rows = chatOnly;
        }
        items = rows.slice(0, 60).map((m) => {
          const cleanId = preset.id === 'gemini' ? String(m.id || '').replace(/^models\//, '') : String(m.id || '');
          return {
            id: `${preset.id}:${cleanId}`, model: cleanId, label: cleanId,
            provider: 'openai', endpoint: preset.chatUrl, apiKey: apiKey || '',
            source: preset.name, online: true, meta: '',
          };
        });
      }
      probeStatus[preset.id] = { online: true, count: items.length, note: `${items.length} model(s)` };
      return items;
    } catch (err) {
      probeStatus[preset.id] = { online: false, count: 0, note: err.name === 'AbortError' ? 'Offline' : err.message };
      return [];
    }
  }

  function getFeqBaseUrl() {
    const cur = hostApi ? hostApi.getSettings() : {};
    const ep = String(cur.endpoint || '');
    try {
      if (ep) {
        const u = new URL(ep);
        if (u.port === '8080' || /^(qwen4-35b-a3b|muse-glimmer)/i.test(cur.model || '')) return `${u.protocol}//${u.host}`;
      }
    } catch (_e) { }
    return 'http://127.0.0.1:8080';
  }

  function isFeqActive() {
    const cur = hostApi ? hostApi.getSettings() : {};
    if ((cur.provider || 'openai') !== 'openai') return false;
    return /:8080\b/.test(cur.endpoint || '') || /^(qwen4-35b-a3b|muse-glimmer)/i.test(cur.model || '');
  }

  async function fetchFeqStatus() {
    const base = getFeqBaseUrl();
    try {
      const data = await fetchJson(`${base}/v1/feq/status`, '', 2000);
      if (data && data.ok) {
        data.last_stats = mergeAndPersistStats(data.last_stats);
        feqStatus = data;
        if (hostApi && data.mode && ['auto', 'exact', 'turbo', 'canp'].includes(data.mode)) {
          const cur = hostApi.getSettings();
          if (cur.feqMode !== data.mode) hostApi.applySettings({ feqMode: data.mode });
        }
      } else {
        feqStatus = null;
      }
    } catch (_e) {
      feqStatus = null;
    }
    renderFeqBar();
    updatePill();
    emit();
    return feqStatus;
  }

  async function setFeqMode(mode) {
    const clean = String(mode || '').trim().toLowerCase();
    if (!['auto', 'exact', 'turbo', 'canp'].includes(clean)) return null;
    if (hostApi) hostApi.applySettings({ feqMode: clean });
    renderFeqBar();
    const base = getFeqBaseUrl();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      const r = await fetch(`${base}/v1/feq/mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: clean }),
        signal: ctrl.signal,
      });
      if (r.ok) {
        const data = await r.json();
        if (data && data.ok) feqStatus = data;
      }
    } catch (_e) {
      // Keep desired mode locally so the next request applies it once FEQ is online.
    } finally {
      clearTimeout(timer);
    }
    renderFeqBar();
    emit();
    return feqStatus;
  }

  function setFeqThink(enabled) {
    if (hostApi) hostApi.applySettings({ feqThink: !!enabled });
    renderFeqBar();
    emit();
  }

  async function discoverAll() {
    if (scanning) return getSummary();
    scanning = true; emit();
    const cur = hostApi ? hostApi.getSettings() : {};
    const localPresets = PRESETS.filter((p) => !p.needsKey && p.provider !== 'webllm');
    const results = await Promise.all(localPresets.map((p) => probePreset(p, '')));
    // Also probe the currently configured cloud endpoint if it has an API key
    const extra = [];
    if (cur.provider === 'openai' && cur.apiKey && cur.endpoint) {
      const match = PRESETS.find((p) => p.chatUrl === cur.endpoint);
      if (match) extra.push(...await probePreset(match, cur.apiKey));
      else {
        const mUrl = cur.endpoint.replace(/\/chat\/completions\/?$/, '/models');
        extra.push(...await probePreset({ id: 'custom-active', name: 'Active API', provider: 'openai', modelsUrl: mUrl, chatUrl: cur.endpoint, needsKey: true }, cur.apiKey));
      }
    }
    discovered = [...results.flat(), ...extra];
    scanning = false;
    await fetchFeqStatus();
    return getSummary();
  }

  function getSummary() {
    return {
      scanning,
      active: hostApi ? hostApi.getSettings() : { provider: 'openai', model: 'qwen4-35b-a3b', endpoint: 'http://127.0.0.1:8080/v1/chat/completions', feqMode: 'auto', feqThink: true },
      discovered,
      customPlugins,
      probeStatus,
      presets: PRESETS,
      feqStatus,
    };
  }

  function selectModel(entry) {
    if (!hostApi) return;
    hostApi.applySettings({
      provider: entry.provider || 'openai',
      endpoint: entry.endpoint || '',
      model: entry.model || '',
      apiKey: entry.apiKey !== undefined ? entry.apiKey : (hostApi.getSettings().apiKey || ''),
    });
    updatePill();
    renderFeqBar();
    if (isFeqActive()) fetchFeqStatus();
    emit();
  }

  function registerPlugin(plugin) {
    const id = plugin.id || `plug_${Date.now().toString(36)}`;
    const item = {
      id,
      name: String(plugin.name || plugin.model || 'Custom Model').trim(),
      model: String(plugin.model || '').trim(),
      provider: plugin.provider || 'openai',
      endpoint: String(plugin.endpoint || '').trim(),
      apiKey: String(plugin.apiKey || '').trim(),
    };
    if (!item.model) throw new Error('Model ID is required');
    const idx = customPlugins.findIndex((p) => p.id === id);
    if (idx >= 0) customPlugins[idx] = item; else customPlugins.push(item);
    savePlugins();
    emit();
    return item;
  }

  function removePlugin(id) {
    customPlugins = customPlugins.filter((p) => p.id !== id);
    savePlugins();
    emit();
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let popover = null, pickerBtn = null, feqBar = null, searchQ = '', activePresetId = null, addOpen = false;

  function formatTelemetry(ls) {
    const src = (ls && hasTelemetryNumbers(ls)) ? ls : cachedLastStats;
    const lru = (src.lru_hit_pct !== undefined && src.lru_hit_pct !== null) ? Number(src.lru_hit_pct) : 0;
    const gib = Number(src.nvme_gib ?? 0);
    if (src.phase === 'prefill' && Number(src.prefill_total || 0) > 0) {
      return `Reading ${Number(src.prefill_done || 0)}/${Number(src.prefill_total)} · ${lru.toFixed(0)}% LRU · ${gib.toFixed(2)} GiB`;
    }
    const tps = Number(src.decode_tps ?? src.tok_s ?? 0);
    return `${tps.toFixed(2)} tok/s · ${lru.toFixed(0)}% LRU · ${gib.toFixed(2)} GiB`;
  }

  function updateLiveTelemetry(stats) {
    if (!stats || typeof stats !== 'object') return;
    if (!feqStatus) feqStatus = { ok: true, mode: 'auto', last_stats: {} };
    feqStatus.last_stats = mergeAndPersistStats(stats);
    if (!feqBar) return;
    const el = feqBar.querySelector('.feq-telemetry');
    if (el) {
      const txt = formatTelemetry(feqStatus.last_stats);
      el.textContent = txt;
      el.title = txt;
    }
  }

  function startTelemetryPolling() {
    stopTelemetryPolling();
    if (!isFeqActive()) return;
    const fn = () => { fetchFeqStatus().catch(() => { }); };
    if (typeof global.setInterval === 'function') {
      telemetryTimer = global.setInterval(fn, 1000);
    }
  }

  function stopTelemetryPolling() {
    if (telemetryTimer !== null) {
      if (typeof global.clearInterval === 'function') global.clearInterval(telemetryTimer);
      telemetryTimer = null;
    }
  }

  let setupPollTimer = null;
  let setupEscHandler = null;

  function isMobileDevice() {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  }

  function hasDesktopTauriInvoke() {
    return !isMobileDevice() && !!(global.__TAURI__ && global.__TAURI__.core && typeof global.__TAURI__.core.invoke === 'function');
  }

  function stopSetupAutoPoll() {
    if (setupPollTimer) {
      global.clearInterval(setupPollTimer);
      setupPollTimer = null;
    }
    if (setupEscHandler) {
      document.removeEventListener('keydown', setupEscHandler);
      setupEscHandler = null;
    }
  }

  function closeFeqSetupSheet() {
    stopSetupAutoPoll();
    const m = document.getElementById('cu-feq-setup-modal');
    if (m) m.remove();
  }

  async function copyTextSafe(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_e) { }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_e) {
      return false;
    }
  }

  function startSetupAutoPoll() {
    if (setupPollTimer) return;
    setupPollTimer = global.setInterval(async () => {
      const st = await fetchFeqStatus();
      if (st && st.ok) {
        closeFeqSetupSheet();
        discoverAll();
      }
    }, 3000);
  }

  function openFeqSetupSheet() {
    closeFeqSetupSheet();

    const mobile = isMobileDevice();
    const isWin = /Windows/i.test(navigator.userAgent || '');
    const desktopCmd = isWin
      ? 'irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 | iex'
      : 'curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash';
    const desktopMuseCmd = isWin
      ? '$env:FEQ_MODEL="muse-glimmer"; irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 | iex'
      : 'FEQ_MODEL=muse-glimmer curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash';
    const termuxCmd = 'pkg install git python clang && curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash';
    const termuxMuseCmd = 'pkg install git python clang && FEQ_MODEL=muse-glimmer curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash';

    const modal = document.createElement('div');
    modal.id = 'cu-feq-setup-modal';
    modal.className = 'cu-legal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="cu-legal-card" style="max-width:520px;">
        <div class="cu-legal-head">
          <div class="cu-legal-brand">
            <img class="cu-legal-crest" src="construct-u-collective-signature-1024.png" alt="Construct U" />
            <div>
              <h2>Setup Local FEQ v4.6 · Qwen4-35B &amp; Muse-Glimmer-30B</h2>
              <div class="cu-legal-sub">100% Local on Your Own Hardware · Zero Cloud Tracking</div>
            </div>
          </div>
          <button type="button" class="icon-btn" id="cu-feq-setup-close" aria-label="Close">&times;</button>
        </div>
        <div class="cu-legal-body">
          ${mobile ? `
            <h3>Option 1 · Run Locally on Android (Termux)</h3>
            <p>Install <strong>Termux</strong>, then paste either 1-line command to run <strong>Qwen4-35B-A3B</strong> or <strong>Muse-Glimmer-1.5-30B-Anywhere</strong> right on your phone:</p>
            <div class="cu-setup-cmd-row">
              <code id="cu-setup-cmd-text">${esc(termuxCmd)}</code>
              <button type="button" class="pill-btn small primary" id="cu-setup-copy-btn">Copy</button>
            </div>
            <div class="cu-setup-cmd-row">
              <code id="cu-setup-muse-cmd-text">${esc(termuxMuseCmd)}</code>
              <button type="button" class="pill-btn small primary" id="cu-setup-muse-copy-btn">Copy</button>
            </div>
            <h3>Option 2 · Connect Your Own Home PC / Mac on Wi-Fi</h3>
            <p>If FEQ is running on your own computer at home, enter its local Wi-Fi address:</p>
            <div class="cu-setup-cmd-row">
              <input type="text" id="cu-setup-lan-input" class="panel-input" placeholder="http://192.168.1.50:8080" />
              <button type="button" class="pill-btn small primary" id="cu-setup-lan-btn">Connect</button>
            </div>
          ` : `
            <h3>1-Click Local · Qwen4-35B-A3B + 27L Vision (Default)</h3>
            <p>Downloads <code>TheAiCollectiveART/Qwen4-35b-a3b-Anywhere</code> and starts <code>:8080</code> automatically:</p>
            <div class="cu-setup-cmd-row">
              <code id="cu-setup-cmd-text">${esc(desktopCmd)}</code>
              <button type="button" class="pill-btn small primary" id="cu-setup-copy-btn">Copy</button>
            </div>
            <h3>1-Click Local · Muse-Glimmer-1.5-30B-Anywhere (Meta 30B Dense)</h3>
            <p>Downloads <code>TheAiCollectiveART/Muse-Glimmer-1.5-30B-Anywhere</code> (<code>NVQ2F-68</code> + <code>RVQ92_sym10</code>) and starts <code>:8080</code> automatically:</p>
            <div class="cu-setup-cmd-row">
              <code id="cu-setup-muse-cmd-text">${esc(desktopMuseCmd)}</code>
              <button type="button" class="pill-btn small primary" id="cu-setup-muse-copy-btn">Copy</button>
            </div>
          `}
          <h3>Or Use Any Other Local / Cloud Model Instantly</h3>
          <p>Switch to Ollama, LM Studio, OpenAI, Gemini, OpenRouter, Groq, or in-browser WebLLM anytime.</p>
          <div style="margin-top:8px;">
            <button type="button" class="pill-btn small" id="cu-setup-picker-btn">Open Model Picker</button>
          </div>
          <div id="cu-setup-status" class="or-muted small" style="margin-top:10px;">Waiting for local FEQ on :8080…</div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    setupEscHandler = (e) => { if (e.key === 'Escape') closeFeqSetupSheet(); };
    document.addEventListener('keydown', setupEscHandler);

    const closeBtn = modal.querySelector('#cu-feq-setup-close');
    if (closeBtn) closeBtn.addEventListener('click', closeFeqSetupSheet);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeFeqSetupSheet(); });

    const copyBtn = modal.querySelector('#cu-setup-copy-btn');
    const cmdText = modal.querySelector('#cu-setup-cmd-text');
    if (copyBtn && cmdText) {
      copyBtn.addEventListener('click', async () => {
        const ok = await copyTextSafe(cmdText.textContent || '');
        copyBtn.textContent = ok ? 'Copied!' : 'Select & Copy';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1800);
      });
    }

    const museCopyBtn = modal.querySelector('#cu-setup-muse-copy-btn');
    const museCmdText = modal.querySelector('#cu-setup-muse-cmd-text');
    if (museCopyBtn && museCmdText) {
      museCopyBtn.addEventListener('click', async () => {
        const ok = await copyTextSafe(museCmdText.textContent || '');
        museCopyBtn.textContent = ok ? 'Copied!' : 'Select & Copy';
        setTimeout(() => { museCopyBtn.textContent = 'Copy'; }, 1800);
      });
    }

    const lanBtn = modal.querySelector('#cu-setup-lan-btn');
    const lanInput = modal.querySelector('#cu-setup-lan-input');
    const statusEl = modal.querySelector('#cu-setup-status');
    if (lanBtn && lanInput) {
      lanBtn.addEventListener('click', async () => {
        const raw = (lanInput.value || '').trim().replace(/\/+$/, '');
        if (!raw) return;
        const base = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
        if (statusEl) statusEl.textContent = `Testing ${base}/v1/feq/status…`;
        lanBtn.disabled = true;
        try {
          const st = await fetchJson(`${base}/v1/feq/status`, '', 3000);
          if (st && st.ok) {
            if (hostApi) {
              hostApi.applySettings({ provider: 'openai', endpoint: `${base}/v1/chat/completions`, model: st.arch === 'muse_glimmer_1_5_30b' ? 'muse-glimmer-1.5-30b' : 'qwen4-35b-a3b' });
            }
            feqStatus = st;
            closeFeqSetupSheet();
            discoverAll();
            return;
          }
        } catch (_e) { }
        lanBtn.disabled = false;
        if (statusEl) {
          statusEl.textContent = `Could not reach ${base} yet — make sure FEQ is running on your computer's Wi-Fi.`;
        }
      });
    }

    const pickBtn = modal.querySelector('#cu-setup-picker-btn');
    if (pickBtn) {
      pickBtn.addEventListener('click', () => {
        closeFeqSetupSheet();
        if (pickerBtn) pickerBtn.click();
      });
    }

    startSetupAutoPoll();
  }

  async function triggerDefaultFeqSetup(btnEl) {
    if (hasDesktopTauriInvoke()) {
      if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Launching installer…'; }
      try {
        const res = await global.__TAURI__.core.invoke('setup_default_feq');
        if (res === 'mobile') {
          openFeqSetupSheet();
          return;
        }
        if (btnEl) btnEl.textContent = 'Downloading Qwen4-35B… (auto-connects)';
        startSetupAutoPoll();
        return;
      } catch (_e) {
        if (btnEl) { btnEl.disabled = false; btnEl.textContent = '⬇ Download Qwen4-35B'; }
      }
    }
    openFeqSetupSheet();
  }

  function renderFeqBar() {
    if (!feqBar || !hostApi) return;
    if (!isFeqActive()) {
      feqBar.classList.add('hidden');
      feqBar.innerHTML = '';
      return;
    }
    feqBar.classList.remove('hidden');
    const s = hostApi.getSettings();
    const online = !!(feqStatus && feqStatus.ok);
    const thinkOn = s.feqThink !== false;
    const ls = (online && feqStatus.last_stats) ? feqStatus.last_stats : {};
    const badgeText = online ? 'FEQ v4.5' : 'FEQ Offline';
    const badgeTitle = online
      ? 'FEQ v4.5.1 engine connected — automatic hardware & routing optimization active'
      : 'Click to download & start the default Qwen4-35B-A3B model locally';
    const telemetryText = online ? formatTelemetry(ls) : '';
    feqBar.innerHTML = `
      <span class="feq-badge ${online ? 'on' : 'off'}" title="${esc(badgeTitle)}">
        <span class="mp-dot ${online ? 'on' : ''}"></span>${esc(badgeText)}
      </span>
      <button type="button" class="feq-pill ${thinkOn ? 'on' : ''}" id="feq-think-btn" aria-pressed="${thinkOn}" title="Toggle Qwen4 <think> reasoning">Think ${thinkOn ? 'ON' : 'OFF'}</button>
      ${online
        ? `<span class="feq-telemetry" title="${esc(telemetryText)}">${esc(telemetryText)}</span>`
        : `<button type="button" class="feq-pill active" id="feq-setup-btn" title="1-click download & start Qwen4-35B-A3B (FEQ v4.5.1)">⬇ ${hasDesktopTauriInvoke() ? 'Download & Start Qwen4-35B' : 'Setup Qwen4-35B'}</button>`
      }
    `;
    const thinkBtn = feqBar.querySelector('#feq-think-btn');
    if (thinkBtn) thinkBtn.addEventListener('click', () => setFeqThink(!thinkOn));
    const setupBtn = feqBar.querySelector('#feq-setup-btn');
    if (setupBtn) setupBtn.addEventListener('click', () => triggerDefaultFeqSetup(setupBtn));
  }

  function updatePill() {
    if (!pickerBtn || !hostApi) return;
    const s = hostApi.getSettings();
    const isLive = discovered.some((d) => d.model === s.model && d.provider === s.provider);
    const shortName = String(s.model || 'Pick Model').split('/').pop().slice(0, 22);
    pickerBtn.innerHTML = `<span class="mp-dot ${isLive ? 'on' : ''}"></span><span class="mp-name">${esc(shortName)}</span><span class="mp-caret">▾</span>`;
    pickerBtn.title = `Active: ${s.provider} · ${s.model} (Click to switch or auto-connect)`;
  }

  function renderPopover() {
    if (!popover) return;
    const s = hostApi ? hostApi.getSettings() : {};
    const q = searchQ.toLowerCase();
    const liveMatches = discovered.filter((d) => !q || d.model.toLowerCase().includes(q) || d.source.toLowerCase().includes(q));
    const plugMatches = customPlugins.filter((p) => !q || p.name.toLowerCase().includes(q) || p.model.toLowerCase().includes(q));
    const selPreset = activePresetId ? PRESETS.find((p) => p.id === activePresetId) : null;

    popover.innerHTML = `
      <div class="mp-head">
        <input id="mp-search" class="mp-input" placeholder="Search or switch any model..." value="${esc(searchQ)}" autocomplete="off" />
        <button type="button" class="mp-icon-btn" id="mp-refresh-btn" title="Auto-scan local & connected APIs">${scanning ? '…' : '↻'}</button>
      </div>
      <div class="mp-body">
        ${liveMatches.length ? `<div class="mp-sec">Auto-Detected (${liveMatches.length})</div>
          ${liveMatches.map((m) => `<button type="button" class="mp-item ${s.model === m.model && s.provider === m.provider ? 'active' : ''}" data-live="${esc(m.id)}"><span class="mp-dot on"></span><span class="mp-item-main"><strong>${esc(m.label)}</strong><small>${esc(m.source)}${m.meta ? ' · ' + esc(m.meta) : ''}</small></span></button>`).join('')}` : `<div class="mp-empty">${scanning ? 'Scanning FEQ v3.0, Ollama, LM Studio & vLLM...' : 'No local server detected yet. Pick a connector below or click + Connect.'}</div>`}
        ${plugMatches.length ? `<div class="mp-sec">Saved Model Plugins</div>
          ${plugMatches.map((p) => `<div class="mp-plug-row"><button type="button" class="mp-item ${s.model === p.model ? 'active' : ''}" data-plug="${esc(p.id)}"><span class="mp-dot custom"></span><span class="mp-item-main"><strong>${esc(p.name)}</strong><small>${esc(p.provider)} · ${esc(p.model)}</small></span></button><button type="button" class="mp-del" data-del-plug="${esc(p.id)}" title="Remove">×</button></div>`).join('')}` : ''}
        <div class="mp-sec">Auto-Connect Providers</div>
        <div class="mp-presets">
          ${PRESETS.map((p) => {
      const st = probeStatus[p.id];
      return `<button type="button" class="mp-preset ${activePresetId === p.id ? 'active' : ''} ${st && st.online ? 'online' : ''}" data-preset="${p.id}"><span>${esc(p.name)}</span><small>${st && st.online ? `${st.count} live` : esc(p.badge)}</small></button>`;
    }).join('')}
        </div>
        ${selPreset ? `
          <form class="mp-quick-form" id="mp-preset-form">
            <div class="mp-form-row">
              <strong>Connect ${esc(selPreset.name)}</strong>
              ${selPreset.keyUrl ? `<a class="mp-key-link" href="${esc(selPreset.keyUrl)}" target="_blank" rel="noopener">${esc(selPreset.keyHint || 'Get API key ↗')}</a>` : ''}
            </div>
            ${selPreset.needsKey ? `<input id="mp-pf-key" type="password" class="mp-input" placeholder="Paste API key (stays only on your device)..." value="${esc(s.endpoint === selPreset.chatUrl ? (s.apiKey || '') : '')}" autocomplete="off" />` : ''}
            <input id="mp-pf-model" class="mp-input" placeholder="Model ID (e.g. ${esc(selPreset.defaultModel)})" value="${esc(selPreset.defaultModel)}" />
            <div class="mp-form-row"><span class="mp-note" id="mp-pf-status"></span><button type="submit" class="mp-save-btn">Connect &amp; Use</button></div>
          </form>` : ''}
        <button type="button" class="mp-add-toggle" id="mp-add-toggle">${addOpen ? '− Hide Custom Model Form' : '+ Connect Any Custom Model / URL'}</button>
        ${addOpen ? `
          <form class="mp-quick-form" id="mp-custom-form">
            <input id="mp-cf-name" class="mp-input" placeholder="Display name (e.g. My GPU Server)" required />
            <input id="mp-cf-model" class="mp-input" placeholder="Exact model ID" required />
            <select id="mp-cf-prov" class="mp-input"><option value="openai">OpenAI-Compatible (/v1/chat/completions)</option><option value="ollama">Ollama (/api/chat)</option><option value="webllm">WebLLM (Browser)</option></select>
            <input id="mp-cf-url" class="mp-input" placeholder="Endpoint URL (e.g. http://localhost:1234/v1/chat/completions)" />
            <input id="mp-cf-key" type="password" class="mp-input" placeholder="API Key (optional)" />
            <div class="mp-form-row"><button type="submit" class="mp-save-btn">Save &amp; Switch</button></div>
          </form>` : ''}
      </div>`;

    const si = popover.querySelector('#mp-search');
    si.addEventListener('input', (e) => {
      const posStart = e.target.selectionStart;
      const posEnd = e.target.selectionEnd;
      searchQ = e.target.value;
      renderPopover();
      const nextSi = popover.querySelector('#mp-search');
      if (nextSi) {
        nextSi.focus();
        try { if (posStart !== null) nextSi.setSelectionRange(posStart, posEnd); } catch (_e) { }
      }
    });
    popover.querySelector('#mp-refresh-btn').addEventListener('click', () => discoverAll().then(renderPopover));
    popover.querySelectorAll('[data-live]').forEach((b) => b.addEventListener('click', () => {
      const m = discovered.find((x) => x.id === b.dataset.live);
      if (m) { selectModel(m); closePopover(); }
    }));
    popover.querySelectorAll('[data-plug]').forEach((b) => b.addEventListener('click', () => {
      const p = customPlugins.find((x) => x.id === b.dataset.plug);
      if (p) { selectModel(p); closePopover(); }
    }));
    popover.querySelectorAll('[data-del-plug]').forEach((b) => b.addEventListener('click', () => { removePlugin(b.dataset.delPlug); renderPopover(); }));
    popover.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      activePresetId = activePresetId === b.dataset.preset ? null : b.dataset.preset;
      addOpen = false;
      renderPopover();
      const pfEl = popover.querySelector('#mp-preset-form');
      if (pfEl) pfEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }));
    popover.querySelector('#mp-add-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      addOpen = !addOpen;
      activePresetId = null;
      renderPopover();
      const cfEl = popover.querySelector('#mp-custom-form');
      if (cfEl) cfEl.scrollIntoView({ block: 'end', behavior: 'smooth' });
    });

    const pf = popover.querySelector('#mp-preset-form');
    if (pf && selPreset) {
      pf.addEventListener('submit', async (e) => {
        e.preventDefault();
        const key = ((popover.querySelector('#mp-pf-key') || {}).value || '').trim();
        const model = popover.querySelector('#mp-pf-model').value.trim() || selPreset.defaultModel;
        const stEl = popover.querySelector('#mp-pf-status');
        if (selPreset.needsKey && !key) {
          stEl.className = 'mp-note err';
          stEl.textContent = 'Paste your API key above first.';
          const ki = popover.querySelector('#mp-pf-key');
          if (ki) ki.focus();
          return;
        }
        stEl.className = 'mp-note';
        stEl.textContent = 'Testing connection…';
        const found = selPreset.provider === 'webllm' ? [] : await probePreset(selPreset, key);
        const st = probeStatus[selPreset.id];
        if (selPreset.needsKey && st && !st.online) {
          stEl.className = 'mp-note err';
          stEl.textContent = `Could not connect: ${st.note || 'Check API key'}`;
          return;
        }
        if (found.length) discovered = [...discovered.filter((d) => !d.id.startsWith(`${selPreset.id}:`)), ...found];
        const chosenModel = (found.some((f) => f.model === model) || !found.length) ? model : found[0].model;
        selectModel({ provider: selPreset.provider, endpoint: selPreset.chatUrl, model: chosenModel, apiKey: key });
        stEl.className = 'mp-note';
        stEl.textContent = found.length ? `✓ Connected (${found.length} models)!` : '✓ Saved & active!';
        setTimeout(() => { closePopover(); }, 650);
      });
    }
    const cf = popover.querySelector('#mp-custom-form');
    if (cf) {
      cf.addEventListener('submit', (e) => {
        e.preventDefault();
        const item = registerPlugin({
          name: popover.querySelector('#mp-cf-name').value.trim(),
          model: popover.querySelector('#mp-cf-model').value.trim(),
          provider: popover.querySelector('#mp-cf-prov').value,
          endpoint: popover.querySelector('#mp-cf-url').value.trim(),
          apiKey: popover.querySelector('#mp-cf-key').value.trim(),
        });
        selectModel(item);
        addOpen = false;
        closePopover();
      });
    }
  }

  function openPopover(presetId) {
    if (!popover) return;
    if (presetId) {
      activePresetId = presetId;
      addOpen = false;
    }
    popover.classList.remove('hidden');
    pickerBtn && pickerBtn.setAttribute('aria-expanded', 'true');
    renderPopover();
    if (presetId) {
      const pfEl = popover.querySelector('#mp-preset-form');
      if (pfEl) pfEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    if (!discovered.length) {
      discoverAll().then(() => {
        if (!popover || popover.classList.contains('hidden')) return;
        const active = document.activeElement;
        if (active && popover.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'SELECT')) return;
        renderPopover();
      });
    }
  }
  function closePopover() {
    if (!popover) return;
    popover.classList.add('hidden');
    pickerBtn && pickerBtn.setAttribute('aria-expanded', 'false');
  }

  function bindHost(api) {
    hostApi = api;
    pickerBtn = document.getElementById('model-picker-btn');
    popover = document.getElementById('model-popover');
    feqBar = document.getElementById('feq-bar');
    if (!pickerBtn || !popover) return;
    updatePill();
    renderFeqBar();
    pickerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (popover.classList.contains('hidden')) openPopover(); else closePopover();
    });
    popover.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', (e) => {
      if (popover.classList.contains('hidden')) return;
      const path = e.composedPath ? e.composedPath() : [];
      if (!path.includes(popover) && !path.includes(pickerBtn) && !popover.contains(e.target) && !pickerBtn.contains(e.target)) closePopover();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePopover(); });
    discoverAll().then(updatePill);
  }

  global.ConstructUModelHub = {
    VERSION: '1.26.3',
    PRESETS,
    bindHost,
    openPopover,
    openForPreset: (id) => openPopover(id),
    list: getSummary,
    getActive: () => (hostApi ? hostApi.getSettings() : null),
    select: selectModel,
    discoverAll,
    registerPlugin,
    removePlugin,
    updatePill,
    fetchFeqStatus,
    setFeqMode,
    setFeqThink,
    renderFeqBar,
    updateLiveTelemetry,
    startTelemetryPolling,
    stopTelemetryPolling,
    formatTelemetry,
    getFeqStatus: () => feqStatus,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window);
