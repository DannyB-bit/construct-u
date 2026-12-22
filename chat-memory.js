/* Construct U — Chat History & Cross-Chat Memory Evaluator (v1.23.0, 100% local & editable) */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'construct_u_chat_memory_v1';
  const MAX_CHATS = 100;
  const MAX_MEMORIES = 60;
  const MAX_IMAGES_PER_MSG = 8;

  const TECH_TERMS = [
    'rust', 'c++', 'cpp', 'react', 'node', 'nodejs', 'typescript', 'javascript', 'go', 'golang',
    'zig', 'java', 'kotlin', 'swift', 'python', 'sql', 'wasm', 'webgpu', 'webgl',
    'a2a', 'mcp', 'rag', 'ollama', 'lm studio', 'gemini', 'openai', 'colab', 'kaggle',
    'github', 'iiab', 'kiwix', 'voicestudio', 'monty', 'osv-scanner', 'linux', 'windows',
    'android', 'ios', 'raspberry pi', 'pi 4', 'docker', 'git', 'css', 'html', '3d',
  ];

  const PREF_PATTERNS = [
    { cat: 'preference', re: /\b(?:i\s+prefer|i\s+like\s+to\s+use|i\s+always\s+want|please\s+always)\s+([^.!?\n]{4,90})/gi },
    { cat: 'rule', re: /\b(?:always|never|don't\s+ever|do\s+not)\s+([^.!?\n]{6,90})/gi },
    { cat: 'memory', re: /\b(?:remember(?:\s+that)?|note\s+that|keep\s+in\s+mind)\s+([^.!?\n]{4,110})/gi },
    { cat: 'project', re: /\b(?:i'?m\s+building|we'?re\s+building|my\s+project\s+is|my\s+stack\s+is|i\s+use)\s+([^.!?\n]{4,90})/gi },
  ];

  let state = loadState();
  const listeners = new Set();

  function uid(p) {
    return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function defaultState() {
    return { version: '1.23.0', memoryEnabled: true, chats: [], memories: [], lastEvalAt: '' };
  }

  function sanitizeImages(imgs) {
    if (!Array.isArray(imgs)) return [];
    const out = [];
    for (const item of imgs) {
      if (!item || !item.id) continue;
      // Strip any accidental dataUrl so localStorage stays strictly text-light.
      out.push({
        id: String(item.id),
        name: String(item.name || 'image.png'),
        mimeType: String(item.mimeType || 'image/png'),
      });
      if (out.length >= MAX_IMAGES_PER_MSG) break;
    }
    return out;
  }

  function sanitizeMessage(m) {
    const images = sanitizeImages(m.images);
    const clean = { role: m.role, content: String(m.content || '') };
    if (images.length) clean.images = images;
    return clean;
  }

  function loadState() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed, {
        chats: Array.isArray(parsed.chats) ? parsed.chats : [],
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      });
    } catch (_e) { return defaultState(); }
  }

  function persist() {
    try { if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (_e) {}
    listeners.forEach((fn) => { try { fn(state); } catch (_e) {} });
  }

  function makeTitle(messages) {
    const firstUser = (messages || []).find((m) => m.role === 'user' && String(m.content || '').trim());
    if (!firstUser) return 'Untitled Chat';
    const clean = String(firstUser.content).replace(/\s+/g, ' ').trim();
    return clean.length > 46 ? clean.slice(0, 46) + '…' : clean;
  }

  function detectTopics(text) {
    const low = String(text || '').toLowerCase();
    const hits = [];
    for (const term of TECH_TERMS) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(low)) hits.push(term);
    }
    return hits.slice(0, 6);
  }

  function evaluateChat(chat) {
    const msgs = chat.messages || [];
    const userText = msgs.filter((m) => m.role === 'user').map((m) => String(m.content || '')).join('\n');
    const allText = msgs.map((m) => String(m.content || '')).join('\n');
    const topics = detectTopics(allText);
    const codeBlocks = Math.floor((allText.match(/```/g) || []).length / 2);
    const imageCount = msgs.reduce((n, m) => n + (Array.isArray(m.images) ? m.images.length : 0), 0);
    const userTurns = msgs.filter((m) => m.role === 'user').length;
    const summary = `${userTurns} prompt${userTurns === 1 ? '' : 's'}`
      + (imageCount ? ` · ${imageCount} img` : '')
      + (codeBlocks ? ` · ${codeBlocks} code` : '')
      + (topics.length ? ` · ${topics.slice(0, 3).join(', ')}` : '');

    const extracted = [];
    for (const pat of PREF_PATTERNS) {
      pat.re.lastIndex = 0;
      let m;
      while ((m = pat.re.exec(userText)) !== null) {
        const snippet = m[0].replace(/\s+/g, ' ').trim().slice(0, 120);
        if (snippet.length >= 10) extracted.push({ category: pat.cat, text: snippet });
        if (extracted.length >= 6) break;
      }
    }
    return { topics, codeBlocks, userTurns, summary, extracted };
  }

  const BRIDGE_URL = 'http://127.0.0.1:8766';

  function pushToBridge(path, payload) {
    if (typeof global.fetch !== 'function') return;
    global.fetch(`${BRIDGE_URL}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }).catch(() => {});
  }

  async function syncFromBridge() {
    if (typeof global.fetch !== 'function') return false;
    try {
      const [cRes, mRes] = await Promise.all([
        global.fetch(`${BRIDGE_URL}/brain/chats`),
        global.fetch(`${BRIDGE_URL}/brain/memories`),
      ]);
      let changed = false;
      if (cRes.ok) {
        const cd = await cRes.json();
        if (cd && cd.ok && Array.isArray(cd.chats)) {
          const map = new Map(state.chats.map((c) => [c.id, c]));
          for (const rc of cd.chats) {
            if (!rc || !rc.id) continue;
            const loc = map.get(rc.id);
            if (!loc || String(rc.updatedAt || '') > String(loc.updatedAt || '')) {
              map.set(rc.id, rc);
              changed = true;
            }
          }
          state.chats = Array.from(map.values()).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, MAX_CHATS);
        }
      }
      if (mRes.ok) {
        const md = await mRes.json();
        if (md && md.ok && Array.isArray(md.memories)) {
          const seen = new Set(state.memories.map((m) => String(m.text || '').toLowerCase()));
          for (const rm of md.memories) {
            const key = String(rm.text || '').toLowerCase();
            if (rm && rm.id && key && !seen.has(key)) {
              state.memories.push(rm);
              seen.add(key);
              changed = true;
            }
          }
          state.memories = state.memories.slice(0, MAX_MEMORIES);
        }
      }
      if (changed) persist();
      return true;
    } catch (_e) { return false; }
  }

  function upsertMemory(text, category, sourceChatId, sourceTitle) {
    let raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (global.ConstructUImmuneSystem && typeof global.ConstructUImmuneSystem.scanAndRedactSecrets === 'function') {
      raw = global.ConstructUImmuneSystem.scanAndRedactSecrets(raw).redacted;
    }
    const clean = raw.slice(0, 140);
    if (clean.length < 6) return null;
    const key = clean.toLowerCase();
    const existing = state.memories.find((m) => m.text.toLowerCase() === key);
    if (existing) {
      existing.hits = (existing.hits || 1) + 1;
      return existing;
    }
    const item = {
      id: uid('mem'),
      text: clean,
      category: category || 'note',
      sourceChatId: sourceChatId || '',
      sourceTitle: sourceTitle || 'Manual note',
      hits: 1,
      createdAt: new Date().toISOString(),
    };
    state.memories.unshift(item);
    if (state.memories.length > MAX_MEMORIES) state.memories = state.memories.slice(0, MAX_MEMORIES);
    if (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.appendNode === 'function') {
      global.ConstructUTrinityMemory.appendNode('memory', { id: item.id, category: item.category, text: item.text });
    }
    pushToBridge('/brain/memories/upsert', item);
    return item;
  }

  function saveOrUpdateChat(chatId, messages, autoEval) {
    const cleanMsgs = (messages || [])
      .filter((m) => m && m.role && (String(m.content || '').trim() || (Array.isArray(m.images) && m.images.length)))
      .map(sanitizeMessage);
    if (!cleanMsgs.length) return null;
    const id = chatId || uid('chat');
    const now = new Date().toISOString();
    let chat = state.chats.find((c) => c.id === id);
    if (!chat) {
      chat = { id, title: makeTitle(cleanMsgs), createdAt: now, updatedAt: now, messages: cleanMsgs };
      state.chats.unshift(chat);
    } else {
      chat.messages = cleanMsgs;
      chat.title = makeTitle(cleanMsgs);
      chat.updatedAt = now;
      state.chats = [chat, ...state.chats.filter((c) => c.id !== id)];
    }
    if (state.chats.length > MAX_CHATS) state.chats = state.chats.slice(0, MAX_CHATS);

    const ev = evaluateChat(chat);
    chat.evalSummary = ev.summary;
    chat.topTopics = ev.topics;
    chat.codeBlocks = ev.codeBlocks;
    if (autoEval !== false && state.memoryEnabled) {
      for (const ex of ev.extracted) upsertMemory(ex.text, ex.category, chat.id, chat.title);
      state.lastEvalAt = now;
    }
    persist();
    pushToBridge('/brain/chats/upsert', chat);
    return chat;
  }

  function evaluateAllChats() {
    let added = 0;
    const before = state.memories.length;
    const topicCounts = {};
    for (const chat of state.chats) {
      const ev = evaluateChat(chat);
      chat.evalSummary = ev.summary;
      chat.topTopics = ev.topics;
      chat.codeBlocks = ev.codeBlocks;
      for (const tp of ev.topics) topicCounts[tp] = (topicCounts[tp] || 0) + 1;
      for (const ex of ev.extracted) upsertMemory(ex.text, ex.category, chat.id, chat.title);
    }
    const recurring = Object.entries(topicCounts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (recurring.length) {
      upsertMemory(`Recurring focus areas across chats: ${recurring.map(([t, n]) => `${t} (${n} chats)`).join(', ')}`, 'profile', '', 'Cross-Chat Evaluator');
    }
    added = Math.max(0, state.memories.length - before);
    state.lastEvalAt = new Date().toISOString();
    persist();
    return { chatCount: state.chats.length, memoryCount: state.memories.length, added, recurring };
  }

  function findRelevantSnippets(query, excludeChatId, limit) {
    const tokens = String(query || '').toLowerCase().split(/[^a-z0-9+#._-]+/).filter((t) => t.length >= 3);
    if (!tokens.length) return [];
    const scored = [];
    for (const chat of state.chats) {
      if (chat.id === excludeChatId) continue;
      const joined = (chat.messages || []).map((m) => String(m.content || '')).join(' ').toLowerCase();
      let score = 0;
      for (const tok of tokens) if (joined.includes(tok)) score += 1;
      if (score > 0) {
        const snippet = (chat.messages || []).find((m) => m.role === 'user' && tokens.some((tk) => String(m.content || '').toLowerCase().includes(tk)));
        scored.push({ chatId: chat.id, title: chat.title, score, excerpt: snippet ? String(snippet.content).slice(0, 140) : chat.title });
      }
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, limit || 2);
  }

  function buildMemoryPrompt(query, activeChatId) {
    if (!state.memoryEnabled) return '';
    const q = String(query || '').trim();
    if (!q) return '';

    // 20-Watt Sparse Brain Activation via Trinity Hybrid Retrieval + Noise Sieve + Trust Gate
    const tm = global.ConstructUTrinityMemory;
    if (tm && typeof tm.searchSparse === 'function') {
      const memDocs = state.memories.map((m) => ({
        id: m.id,
        title: m.category || 'memory',
        text: m.text || '',
        kind: 'memory',
        raw: m,
      }));
      const res = tm.searchSparse(q, memDocs, { limit: 3 });
      const lines = [];
      if (res && res.tier === 'STRONG' && res.hits && res.hits.length) {
        lines.push('\n\n[SPARSE MEMORY — TRINITY HIT]');
        for (const h of res.hits) lines.push(`- (${h.doc.raw.category}) ${h.doc.raw.text}`);
      }
      const chatDocs = state.chats
        .filter((c) => c.id !== activeChatId)
        .slice(0, 30)
        .map((c) => ({
          id: c.id,
          title: c.title || 'chat',
          text: (c.messages || []).filter((m) => m.role === 'user').map((m) => String(m.content || '')).join(' ').slice(0, 400),
          kind: 'chat',
          raw: c,
        }));
      if (chatDocs.length) {
        const cres = tm.searchSparse(q, chatDocs, { limit: 2 });
        if (cres && cres.tier === 'STRONG' && cres.hits && cres.hits.length) {
          lines.push('\n[RELEVANT PAST CHATS]');
          for (const h of cres.hits) lines.push(`- "${h.doc.title}": ${String(h.doc.text || '').slice(0, 140)}`);
        }
      }
      return lines.join('\n');
    }

    // Fallback when trinity-memory.js is not loaded
    const rel = findRelevantSnippets(q, activeChatId, 2);
    if (!rel.length) return '';
    return '\n\n[RELEVANT PAST CHATS]\n' + rel.map((r) => `- "${r.title}": ${r.excerpt}`).join('\n');
  }

  global.ConstructUChatMemory = {
    VERSION: '1.23.0',
    saveOrUpdateChat,
    deleteChat: (id) => {
      state.chats = state.chats.filter((c) => c.id !== id);
      pushToBridge('/brain/chats/delete', { id });
      if (global.ConstructUImageStore && typeof global.ConstructUImageStore.deleteChatImages === 'function') {
        Promise.resolve(global.ConstructUImageStore.deleteChatImages(id)).catch(() => {});
      }
      persist();
    },
    listChats: () => state.chats.slice(),
    getChat: (id) => state.chats.find((c) => c.id === id) || null,
    listMemories: () => state.memories.slice(),
    addMemory: (text, category) => { const m = upsertMemory(text, category || 'manual', '', 'Manual'); persist(); return m; },
    deleteMemory: (id) => { state.memories = state.memories.filter((m) => m.id !== id); pushToBridge('/brain/memories/delete', { id }); persist(); },
    syncFromBridge,
    isMemoryEnabled: () => Boolean(state.memoryEnabled),
    setMemoryEnabled: (v) => { state.memoryEnabled = Boolean(v); persist(); },
    getLastEvalAt: () => state.lastEvalAt || '',
    evaluateAllChats,
    findRelevantSnippets,
    buildMemoryPrompt,
    exportJson: () => JSON.stringify(state, null, 2),
    clearAll: () => {
      state = defaultState();
      if (global.ConstructUImageStore && typeof global.ConstructUImageStore.clearAll === 'function') {
        Promise.resolve(global.ConstructUImageStore.clearAll()).catch(() => {});
      }
      persist();
    },
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window);
