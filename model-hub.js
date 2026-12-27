/* Construct U — Automatic Universal Model Hub, FEQ v3.0 Telemetry Bar & Composer Picker (v1.22.0) */
(function (global) {
  'use strict';

  const PLUGINS_KEY = 'construct_u_model_plugins_v1';
  const LAST_STATS_KEY = 'construct_u_feq_last_stats_v1';
  const PRESETS = [
    { id: 'feq', name: 'FEQ v4.7.3 (Qwen4-35B + Vision)', provider: 'openai', modelsUrl: 'http://127.0.0.1:8080/v1/models', chatUrl: 'http://127.0.0.1:8080/v1/chat/completions', statusUrl: 'http://127.0.0.1:8080/v1/feq/status', modeUrl: 'http://127.0.0.1:8080/v1/feq/mode', needsKey: false, defaultModel: 'qwen4-35b-a3b', badge: 'Local Default' },
    { id: 'feq-muse', name: 'FEQ v4.7.3 (Muse-Glimmer-1.5-30B)', provider: 'openai', modelsUrl: 'http://127.0.0.1:8080/v1/models', chatUrl: 'http://127.0.0.1:8080/v1/chat/completions', statusUrl: 'http://127.0.0.1:8080/v1/feq/status', modeUrl: 'http://127.0.0.1:8080/v1/feq/mode', needsKey: false, defaultModel: 'muse-glimmer-1.5-30b', badge: 'Local · 30B Dense' },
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
  let embeddedStatus = null;
  let userPinnedModel = false;
  let userPinnedMode = false;
  let lastPillModel = '';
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
      if (data && data.embedded) {
        embeddedStatus = data;
      }
      if (data && data.ok) {
        data.last_stats = mergeAndPersistStats(data.last_stats);
        feqStatus = data;
        if (hostApi) {
          const cur = hostApi.getSettings();
          const patch = {};
          if (data.mode && ['auto', 'exact', 'turbo', 'canp'].includes(data.mode)) {
            if (cur.feqMode === data.mode) {
              userPinnedMode = false;
            } else if (!userPinnedMode) {
              patch.feqMode = data.mode;
            }
          }
          if (data.active_model && /:8080\b/.test(cur.endpoint || '')) {
            if (cur.model === data.active_model) {
              userPinnedModel = false;
            } else if (!userPinnedModel) {
              patch.model = data.active_model;
            }
          }
          if (Object.keys(patch).length) hostApi.applySettings(patch);
        }
      } else {
        feqStatus = null;
      }
    } catch (_e) {
      feqStatus = null;
      // Fallback: query Tauri IPC directly if HTTP server is still binding
      if (hasTauriInvoke()) {
        try {
          const ipc = await global.__TAURI__.core.invoke('feq_embedded_status');
          if (ipc && ipc.embedded) {
            embeddedStatus = ipc;
            if (ipc.ok) feqStatus = ipc;
          }
        } catch (_ipcErr) { }
      }
    }
    renderFeqBar();
    renderNativeModalProgress();
    updatePill();
    emit();
    return feqStatus;
  }

  const FEQ_MODE_META = {
    turbo: { label: 'Turbo', desc: 'Turbo (Eq. 4 K=6) · Fastest daily driver, 8/8 accuracy.' },
    auto:  { label: 'Auto',  desc: 'Auto · Hardware-adaptive routing based on live RAM.' },
    canp:  { label: 'CANP',  desc: 'CANP · Cache-aware tail routing for high LRU hit rates.' },
    exact: { label: 'Exact', desc: 'Exact · Full top-8 MoE experts per token (highest compute).' },
  };

  function syncFeqModeUi(mode) {
    const clean = ['auto', 'exact', 'turbo', 'canp'].includes(mode)
      ? mode
      : ((hostApi && hostApi.getSettings().feqMode) || 'turbo');
    const info = FEQ_MODE_META[clean] || FEQ_MODE_META.turbo;
    document.querySelectorAll('[data-feq-mode]').forEach((btn) => {
      const active = btn.dataset.feqMode === clean;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const pill = document.getElementById('body-feq-mode-pill');
    if (pill) pill.textContent = info.label;
    const desc = document.getElementById('body-feq-mode-desc');
    if (desc) desc.textContent = info.desc;
    const sel = document.getElementById('feq-mode-select');
    const modal = document.getElementById('settings-modal');
    if (sel && (!modal || modal.classList.contains('hidden'))) {
      sel.value = clean;
    }
  }

  async function setFeqMode(mode, opts) {
    const clean = String(mode || '').trim().toLowerCase();
    if (!['auto', 'exact', 'turbo', 'canp'].includes(clean)) return null;
    userPinnedMode = true;
    if (hostApi) hostApi.applySettings({ feqMode: clean });
    syncFeqModeUi(clean);
    renderFeqBar();
    if (!(opts && opts.silent)) {
      notifyToast(`FEQ Mode: ${(FEQ_MODE_META[clean] || FEQ_MODE_META.turbo).label}`, 'ok');
    }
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
        if (data && data.ok) {
          feqStatus = data;
          if (data.mode === clean) userPinnedMode = false;
        }
      }
    } catch (_e) {
      // Keep desired mode locally so the next request applies it once FEQ is online.
    } finally {
      clearTimeout(timer);
    }
    syncFeqModeUi(clean);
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
    const rawFound = [...results.flat(), ...extra];
    const seenKeys = new Set();
    discovered = rawFound.filter((d) => {
      const k = `${d.provider}|${d.endpoint}|${d.model}`;
      if (seenKeys.has(k)) return false;
      seenKeys.add(k);
      return true;
    });
    scanning = false;
    await fetchFeqStatus();
    return getSummary();
  }

  function getSummary() {
    return {
      scanning,
      active: hostApi ? hostApi.getSettings() : { provider: 'openai', model: 'qwen4-35b-a3b', endpoint: 'http://127.0.0.1:8080/v1/chat/completions', feqMode: 'turbo', feqThink: false },
      discovered,
      customPlugins,
      probeStatus,
      presets: PRESETS,
      feqStatus,
    };
  }

  function notifyToast(msg, kind) {
    if (global.ConstructUToast && typeof global.ConstructUToast === 'function') {
      global.ConstructUToast(msg, kind);
    }
  }

  function syncSettingsModalInputs(next) {
    const modal = document.getElementById('settings-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    const pSel = document.getElementById('provider-select');
    const epIn = document.getElementById('endpoint-input');
    const mIn = document.getElementById('model-input');
    if (pSel && next.provider) pSel.value = next.provider;
    if (epIn && next.endpoint !== undefined) epIn.value = next.endpoint;
    if (mIn && next.model) mIn.value = next.model;
  }

  function selectModel(entry) {
    if (!hostApi) return;
    const targetModel = String(entry.model || '').trim();
    const targetEndpoint = entry.endpoint !== undefined ? entry.endpoint : '';
    const targetProvider = entry.provider || 'openai';
    const nextPatch = {
      provider: targetProvider,
      endpoint: targetEndpoint,
      model: targetModel,
      apiKey: entry.apiKey !== undefined ? entry.apiKey : (hostApi.getSettings().apiKey || ''),
    };
    userPinnedModel = true;
    hostApi.applySettings(nextPatch);
    syncSettingsModalInputs(nextPatch);
    updatePill({ flash: true });
    renderFeqBar();
    if (isFeqActive()) {
      const isLocalFeqPair = /^(qwen4-35b-a3b|muse-glimmer-1\.5-30b)$/i.test(targetModel);
      if (isEmbeddedRuntime() && isLocalFeqPair) {
        const es = embeddedStatus || {};
        const installed = Array.isArray(es.installed_models) && es.installed_models.includes(targetModel);
        if (installed && es.active_model !== targetModel && es.loading_model !== targetModel) {
          userPinnedModel = false;
          notifyToast(`Loading ${targetModel}…`, 'info');
          loadNativeModel(targetModel, 'nvq2f68');
        } else if (!installed) {
          notifyToast(`Selected ${targetModel} — tap Download & Start`, 'info');
          openFeqSetupSheet();
        } else {
          notifyToast(`Switched to ${targetModel}`, 'ok');
        }
      } else if (feqStatus && feqStatus.ok && feqStatus.active_model && feqStatus.active_model !== targetModel && isLocalFeqPair) {
        notifyToast(`Selected ${targetModel} · click Models in the FEQ bar to load it on :8080`, 'warn');
      } else {
        notifyToast(`Switched to ${targetModel}`, 'ok');
      }
      fetchFeqStatus();
    } else {
      notifyToast(`Switched to ${targetModel || targetProvider}`, 'ok');
    }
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
    if (!feqStatus) feqStatus = { ok: true, mode: 'turbo', last_stats: {} };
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

  function hasTauriInvoke() {
    return !!(global.__TAURI__ && global.__TAURI__.core && typeof global.__TAURI__.core.invoke === 'function');
  }

  function hasDesktopTauriInvoke() {
    return !isMobileDevice() && hasTauriInvoke();
  }

  function isEmbeddedRuntime() {
    return !!(embeddedStatus && embeddedStatus.embedded) || hasTauriInvoke();
  }

  function formatGib(bytes) {
    return (Number(bytes || 0) / 1073741824).toFixed(2);
  }

  async function callEmbeddedAction(httpPath, tauriCmd, payload) {
    const base = getFeqBaseUrl();
    try {
      const r = await fetch(`${base}${httpPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
      });
      if (r.ok) return await r.json();
    } catch (_e) { }
    if (hasTauriInvoke()) {
      return await global.__TAURI__.core.invoke(tauriCmd, payload || {});
    }
    throw new Error('Embedded FEQ runtime unavailable');
  }

  async function startNativeModelDownload(modelId, tier) {
    try {
      await callEmbeddedAction('/v1/feq/download', 'feq_start_download', { model: modelId, tier: tier || 'nvq2f68' });
      startSetupAutoPoll();
      await fetchFeqStatus();
    } catch (err) {
      const st = document.getElementById('cu-setup-status');
      if (st) st.textContent = `Could not start download: ${err.message || err}`;
    }
  }

  async function loadNativeModel(modelId, tier) {
    try {
      await callEmbeddedAction('/v1/feq/load', 'feq_load_model', { model: modelId, tier: tier || 'nvq2f68' });
      const st = document.getElementById('cu-setup-status');
      if (st) st.textContent = `Loading ${modelId} into native C11 engine…`;
      startSetupAutoPoll();
      await fetchFeqStatus();
    } catch (err) {
      const st = document.getElementById('cu-setup-status');
      if (st) st.textContent = `Could not load model: ${err.message || err}`;
    }
  }

  async function cancelNativeDownload() {
    try {
      await callEmbeddedAction('/v1/feq/cancel-download', 'feq_cancel_download', {});
      await fetchFeqStatus();
    } catch (_e) { }
  }

  async function deleteNativeModel(modelId) {
    const ok = typeof global.confirm === 'function'
      ? global.confirm(`Delete ${modelId} from this device to free storage? You can re-download anytime.`)
      : true;
    if (!ok) return;
    try {
      await callEmbeddedAction('/v1/feq/delete', 'feq_delete_model', { model: modelId });
      await fetchFeqStatus();
    } catch (err) {
      const st = document.getElementById('cu-setup-status');
      if (st) st.textContent = `Could not delete model: ${err.message || err}`;
    }
  }

  function renderNativeModelCardHtml(spec) {
    const es = embeddedStatus || {};
    const installed = Array.isArray(es.installed_models) && es.installed_models.includes(spec.id);
    const active = es.ok && es.active_model === spec.id;
    const loadingThis = es.loading_model === spec.id;
    const dl = es.download || {};
    const dlThis = !!(dl.active && dl.model === spec.id);
    const dlOther = !!(dl.active && dl.model !== spec.id);
    const pct = Number(dl.pct || 0).toFixed(1);
    const errText = (!dl.active && dl.model === spec.id && dl.error) ? dl.error : '';

    let actionHtml = '';
    if (loadingThis) {
      actionHtml = `<span class="cu-native-badge">⏳ Loading into engine…</span>`;
    } else if (active) {
      actionHtml = `<span class="cu-native-badge ready">● Running Live</span> <button type="button" class="pill-btn small" data-cu-del-model="${esc(spec.id)}">Delete</button>`;
    } else if (dlThis) {
      actionHtml = `
        <div class="cu-dl-bar"><div class="cu-dl-fill" style="width:${Math.max(1, Number(dl.pct || 0))}%"></div></div>
        <div class="cu-dl-meta">
          <span>${esc(pct)}% · ${esc(formatGib(dl.bytes_done))} / ${esc(formatGib(dl.bytes_total))} GiB · ${esc(Number(dl.speed_mbps || 0).toFixed(1))} MB/s</span>
          <button type="button" class="pill-btn small" data-cu-dl-cancel="1">Cancel</button>
        </div>
        <div class="cu-dl-file">${esc(dl.files_done || 0)}/${esc(dl.files_total || 0)} · ${esc(dl.file || '')}</div>
      `;
    } else if (installed) {
      actionHtml = `<button type="button" class="pill-btn small primary" data-cu-load-model="${esc(spec.id)}">▶ Load &amp; Start</button> <button type="button" class="pill-btn small" data-cu-del-model="${esc(spec.id)}">Delete</button>`;
    } else {
      actionHtml = `<button type="button" class="pill-btn small primary" data-cu-dl-model="${esc(spec.id)}" ${dlOther ? 'disabled' : ''}>⬇ Download &amp; Start (${esc(spec.sizeLabel)})</button>`;
    }

    return `
      <div class="cu-native-model-card ${active ? 'active' : ''}">
        <div class="cu-native-model-head">
          <strong>${esc(spec.title)}</strong>
          <span class="cu-native-tag">${esc(spec.tag)}</span>
        </div>
        <p class="cu-native-model-desc">${esc(spec.desc)}</p>
        <div class="cu-native-model-actions">${actionHtml}</div>
        ${errText ? `<div class="cu-dl-err">${esc(errText)}</div>` : ''}
      </div>
    `;
  }

  const NATIVE_MODELS = [
    {
      id: 'muse-glimmer-1.5-30b',
      title: 'Muse-Glimmer-1.5-30B-Anywhere',
      tag: 'Recommended · Android & Laptops',
      sizeLabel: '9.15 GiB',
      desc: 'Meta 30B dense model quantized to FEQ NVQ2F-68 (2.125 bpw, ~520 MiB RAM). Zero Termux, runs natively inside Construct U.',
    },
    {
      id: 'qwen4-35b-a3b',
      title: 'Qwen4-35B-A3B-Anywhere',
      tag: '35B MoE · High Storage',
      sizeLabel: '29.4 GiB',
      desc: 'Full 40-layer Qwen4 MoE quantized to FEQ NVQ2F-68. Best for desktops & devices with 35+ GiB free storage.',
    },
  ];

  function bindNativeCardButtons(container) {
    container.querySelectorAll('[data-cu-dl-model]').forEach((b) => {
      b.addEventListener('click', () => startNativeModelDownload(b.dataset.cuDlModel, 'nvq2f68'));
    });
    container.querySelectorAll('[data-cu-load-model]').forEach((b) => {
      b.addEventListener('click', () => loadNativeModel(b.dataset.cuLoadModel, 'nvq2f68'));
    });
    container.querySelectorAll('[data-cu-dl-cancel]').forEach((b) => {
      b.addEventListener('click', () => cancelNativeDownload());
    });
    container.querySelectorAll('[data-cu-del-model]').forEach((b) => {
      b.addEventListener('click', () => deleteNativeModel(b.dataset.cuDelModel));
    });
  }

  function renderNativeModalProgress() {
    const wrap = document.getElementById('cu-native-models-wrap');
    if (!wrap) return;
    wrap.innerHTML = NATIVE_MODELS.map(renderNativeModelCardHtml).join('');
    bindNativeCardButtons(wrap);
    const st = document.getElementById('cu-setup-status');
    if (st && embeddedStatus) {
      const diskNote = (typeof embeddedStatus.free_disk_gib === 'number' && embeddedStatus.free_disk_gib >= 0)
        ? ` · Free storage: ${embeddedStatus.free_disk_gib.toFixed(1)} GiB`
        : '';
      if (embeddedStatus.loading_model) {
        st.textContent = `Loading ${embeddedStatus.loading_model} into native C11 engine…${diskNote}`;
      } else if (embeddedStatus.ok) {
        st.textContent = `Ready — ${embeddedStatus.active_model || 'local model'} is live inside Construct U!${diskNote}`;
      } else if (embeddedStatus.download && embeddedStatus.download.active) {
        st.textContent = `Downloading directly inside Construct U (resumable if paused)…${diskNote}`;
      } else if (embeddedStatus.error) {
        st.textContent = `${embeddedStatus.error}${diskNote}`;
      } else {
        st.textContent = `100% Built-In Native C11 Engine — zero Termux or terminal commands needed.${diskNote}`;
      }
    }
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
      const dlActive = !!(embeddedStatus && embeddedStatus.download && embeddedStatus.download.active);
      if (st && st.ok) {
        closeFeqSetupSheet();
        discoverAll();
      } else if (!dlActive && !document.getElementById('cu-feq-setup-modal')) {
        stopSetupAutoPoll();
      }
    }, 1000);
  }

  function openFeqSetupSheet() {
    closeFeqSetupSheet();

    const embedded = isEmbeddedRuntime();
    const mobile = isMobileDevice();
    const isWin = /Windows/i.test(navigator.userAgent || '');
    const desktopCmd = isWin
      ? 'irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 | iex'
      : 'curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash';
    const desktopMuseCmd = isWin
      ? '$env:FEQ_MODEL="muse-glimmer"; irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 | iex'
      : 'FEQ_MODEL=muse-glimmer curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash';

    const modal = document.createElement('div');
    modal.id = 'cu-feq-setup-modal';
    modal.className = 'cu-legal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="cu-legal-card" style="max-width:540px;">
        <div class="cu-legal-head">
          <div class="cu-legal-brand">
            <img class="cu-legal-crest" src="construct-u-collective-signature-1024.png" alt="Construct U" />
            <div>
              <h2>${embedded ? 'Local AI Models · Built-In FEQ v4.7.3' : 'Setup Local FEQ v4.7.3 · Qwen4-35B &amp; Muse-Glimmer-30B'}</h2>
              <div class="cu-legal-sub">${embedded ? 'Zero Termux · Zero Terminal · 100% Native On-Device' : '100% Local on Your Own Hardware · Zero Cloud Tracking'}</div>
            </div>
          </div>
          <button type="button" class="icon-btn" id="cu-feq-setup-close" aria-label="Close">&times;</button>
        </div>
        <div class="cu-legal-body">
          ${embedded ? `
            <div id="cu-native-models-wrap">${NATIVE_MODELS.map(renderNativeModelCardHtml).join('')}</div>
            <details style="margin-top:12px;">
              <summary class="or-muted small" style="cursor:pointer;">Connect Home PC / Mac on Wi-Fi instead</summary>
              <div class="cu-setup-cmd-row" style="margin-top:8px;">
                <input type="text" id="cu-setup-lan-input" class="panel-input" placeholder="http://192.168.1.50:8080" />
                <button type="button" class="pill-btn small primary" id="cu-setup-lan-btn">Connect</button>
              </div>
            </details>
          ` : mobile ? `
            <h3>Connect Your Own Home PC / Mac on Wi-Fi</h3>
            <p>Enter your computer's local Wi-Fi FEQ address (or install the native Construct U APK for built-in zero-Termux download &amp; inference):</p>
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
          <div id="cu-setup-status" class="or-muted small" style="margin-top:10px;">${embedded ? '100% Built-In Native C11 Engine — zero Termux or terminal commands needed.' : 'Waiting for local FEQ on :8080…'}</div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    if (embedded) bindNativeCardButtons(modal);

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

  async function triggerDefaultFeqSetup(_btnEl) {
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
    const thinkOn = s.feqThink === true;
    syncFeqModeUi(s.feqMode || 'turbo');
    const ls = (online && feqStatus.last_stats) ? feqStatus.last_stats : {};
    const dl = (embeddedStatus && embeddedStatus.download) ? embeddedStatus.download : null;
    const installedCount = (embeddedStatus && Array.isArray(embeddedStatus.installed_models)) ? embeddedStatus.installed_models.length : 0;
    const badgeText = online ? 'FEQ v4.7.3' : (embeddedStatus && embeddedStatus.embedded ? 'FEQ v4.7.3 Ready' : 'FEQ Offline');
    const badgeTitle = online
      ? 'FEQ v4.7.3 native engine connected — automatic hardware & routing optimization active'
      : 'Click to download & start Muse-Glimmer-1.5-30B or Qwen4-35B natively';
    const telemetryText = online ? formatTelemetry(ls) : '';
    let rightHtml = '';
    if (online) {
      rightHtml = `<span class="feq-telemetry" title="${esc(telemetryText)}">${esc(telemetryText)}</span>`;
      if (embeddedStatus && embeddedStatus.embedded) {
        rightHtml += `<button type="button" class="feq-pill" id="feq-setup-btn" title="Manage built-in local models">Models</button>`;
      }
    } else if (embeddedStatus && embeddedStatus.loading_model) {
      rightHtml = `<button type="button" class="feq-pill active" id="feq-setup-btn" title="Loading model into native C11 engine">⏳ Loading ${esc(embeddedStatus.loading_model)}…</button>`;
    } else if (dl && dl.active) {
      rightHtml = `<button type="button" class="feq-pill active" id="feq-setup-btn" title="Click to view download progress">⬇ ${esc(dl.model || 'model')} ${esc(Number(dl.pct || 0).toFixed(1))}% · ${esc(Number(dl.speed_mbps || 0).toFixed(1))} MB/s</button>`;
    } else if (embeddedStatus && embeddedStatus.embedded) {
      rightHtml = `<button type="button" class="feq-pill active" id="feq-setup-btn" title="1-tap built-in native model manager">${installedCount > 0 ? '▶ Load Local AI' : '⬇ Get Local AI (1-Tap)'}</button>`;
    } else {
      rightHtml = `<button type="button" class="feq-pill active" id="feq-setup-btn" title="Setup local FEQ v4.7.3">⬇ Setup Local AI</button>`;
    }
    feqBar.innerHTML = `
      <span class="feq-badge ${online ? 'on' : 'off'}" title="${esc(badgeTitle)}">
        <span class="mp-dot ${online ? 'on' : ''}"></span>${esc(badgeText)}
      </span>
      <button type="button" class="feq-pill ${thinkOn ? 'on' : ''}" id="feq-think-btn" aria-pressed="${thinkOn}" title="Toggle reasoning">Think ${thinkOn ? 'ON' : 'OFF'}</button>
      ${rightHtml}
    `;
    const thinkBtn = feqBar.querySelector('#feq-think-btn');
    if (thinkBtn) thinkBtn.addEventListener('click', () => setFeqThink(!thinkOn));
    const setupBtn = feqBar.querySelector('#feq-setup-btn');
    if (setupBtn) setupBtn.addEventListener('click', () => triggerDefaultFeqSetup(setupBtn));
  }

  function updatePill(opts) {
    if (!pickerBtn || !hostApi) return;
    const s = hostApi.getSettings();
    const curModel = String(s.model || 'Pick Model');
    const isLive = discovered.some((d) => d.model === s.model && d.provider === s.provider);
    const loadingThis = !!(embeddedStatus && embeddedStatus.loading_model && embeddedStatus.loading_model === s.model);
    const feqMismatch = !!(isFeqActive() && feqStatus && feqStatus.ok && feqStatus.active_model && feqStatus.active_model !== s.model);
    const shortName = curModel.split('/').pop().slice(0, 24);
    let dotCls = '';
    let statusHint = `Active: ${s.provider} · ${curModel}`;
    if (loadingThis) {
      dotCls = 'loading';
      statusHint = `Loading ${curModel} into native C11 engine…`;
    } else if (feqMismatch) {
      dotCls = 'warn';
      statusHint = `Selected ${curModel} (:8080 is currently serving ${feqStatus.active_model} — click to switch or download)`;
    } else if (isLive || (isFeqActive() && feqStatus && feqStatus.ok && (!feqStatus.active_model || feqStatus.active_model === s.model))) {
      dotCls = 'on';
      statusHint = `Live: ${s.provider} · ${curModel} (Click to switch)`;
    }
    pickerBtn.innerHTML = `<span class="mp-dot ${dotCls}"></span><span class="mp-name">${esc(shortName)}</span><span class="mp-caret">▾</span>`;
    pickerBtn.title = statusHint;
    const chatInput = document.getElementById('chat-input');
    if (chatInput) {
      chatInput.placeholder = `Message Construct U · ${shortName}`;
    }
    if ((opts && opts.flash) || (lastPillModel && lastPillModel !== curModel)) {
      pickerBtn.classList.remove('mp-switched');
      void pickerBtn.offsetWidth;
      pickerBtn.classList.add('mp-switched');
    }
    lastPillModel = curModel;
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
        <div class="mp-sec">Local FEQ v4.7.3 Models (1-Click)</div>
        ${(() => {
          const emb = isEmbeddedRuntime();
          const es = embeddedStatus || {};
          const inst = Array.isArray(es.installed_models) ? es.installed_models : [];
          const tagFor = (id) => {
            if (!emb) return '';
            if (feqStatus && feqStatus.ok && feqStatus.active_model === id) return ' · Running';
            if (es.loading_model === id) return ' · Loading…';
            if (inst.includes(id)) return ' · Installed';
            return ' · Tap to Download';
          };
          return `
        <button type="button" class="mp-item ${s.model === 'qwen4-35b-a3b' && /:8080\b/.test(s.endpoint || '') ? 'active' : ''}" data-feq-quick="qwen4-35b-a3b"><span class="mp-dot ${feqStatus && feqStatus.ok && (!feqStatus.active_model || feqStatus.active_model === 'qwen4-35b-a3b') ? 'on' : (es.loading_model === 'qwen4-35b-a3b' ? 'loading' : '')}"></span><span class="mp-item-main"><strong>qwen4-35b-a3b</strong><small>FEQ v4.7.3 · 35B MoE + 27L Vision (Default)${tagFor('qwen4-35b-a3b')}</small></span></button>
        <button type="button" class="mp-item ${s.model === 'muse-glimmer-1.5-30b' && /:8080\b/.test(s.endpoint || '') ? 'active' : ''}" data-feq-quick="muse-glimmer-1.5-30b"><span class="mp-dot ${feqStatus && feqStatus.ok && feqStatus.active_model === 'muse-glimmer-1.5-30b' ? 'on' : (es.loading_model === 'muse-glimmer-1.5-30b' ? 'loading' : '')}"></span><span class="mp-item-main"><strong>muse-glimmer-1.5-30b</strong><small>FEQ v4.7.3 · Meta 30B Dense (NVQ2F-68)${tagFor('muse-glimmer-1.5-30b')}</small></span></button>`;
        })()}
        ${liveMatches.length ? `<div class="mp-sec">Auto-Detected (${liveMatches.length})</div>
          ${liveMatches.map((m) => `<button type="button" class="mp-item ${s.model === m.model && s.provider === m.provider ? 'active' : ''}" data-live="${esc(m.id)}"><span class="mp-dot on"></span><span class="mp-item-main"><strong>${esc(m.label)}</strong><small>${esc(m.source)}${m.meta ? ' · ' + esc(m.meta) : ''}</small></span></button>`).join('')}` : `<div class="mp-empty">${scanning ? 'Scanning FEQ v4.7.3, Ollama, LM Studio & vLLM...' : 'No local server detected yet. Pick a connector below or click + Connect.'}</div>`}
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
    popover.querySelectorAll('[data-feq-quick]').forEach((b) => b.addEventListener('click', () => {
      const mid = b.dataset.feqQuick;
      selectModel({ provider: 'openai', endpoint: 'http://127.0.0.1:8080/v1/chat/completions', model: mid, apiKey: '' });
      closePopover();
    }));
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
        const chosenModel = model || (found[0] && found[0].model) || selPreset.defaultModel;
        selectModel({ provider: selPreset.provider, endpoint: selPreset.chatUrl, model: chosenModel, apiKey: key });
        stEl.className = 'mp-note';
        stEl.textContent = found.length ? `✓ Switched to ${chosenModel}!` : `✓ Saved ${chosenModel}!`;
        setTimeout(() => { closePopover(); }, 500);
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
    syncFeqModeUi();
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
    VERSION: '1.28.9',
    PRESETS,
    bindHost,
    openPopover,
    openFeqSetupSheet,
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
