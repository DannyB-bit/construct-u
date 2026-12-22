/* Construct U — Operating Room Suite (window.ConstructUOR)
 * Real client-side engines: Deps Scanner, Trinity Hybrid Retrieval (BM25 + TF-IDF Cosine + Symbol Graph + RRF k=60),
 * Web-Trinity Multi-Engine RRF Search, Nurse Guard Static Audit, MCP Port, Nurse Registry & AI Agent HITL Port.
 */
(function (root) {
  'use strict';

  const STORE_MCP = 'cu-or-mcp-servers';
  const STORE_AGENTS = 'cu-or-agents';
  const STORE_NURSES = 'cu-or-custom-nurses';
  const RRF_K = 60;

  /* 1. REAL DEPENDENCY SCANNER & MANIFEST GENERATOR */
  const STD_RUST = new Set(['std', 'core', 'alloc', 'proc_macro', 'test']);
  const STD_NODE = new Set(['fs', 'path', 'os', 'http', 'https', 'crypto', 'util', 'stream', 'events', 'url', 'buffer', 'child_process', 'net', 'tls', 'zlib', 'assert']);
  const STD_PY = new Set(['os', 'sys', 're', 'json', 'math', 'time', 'datetime', 'pathlib', 'typing', 'collections', 'itertools', 'functools', 'subprocess', 'tempfile', 'shutil', 'logging', 'http', 'urllib', 'asyncio', 'unittest']);

  function scanDependencies(files) {
    const found = new Map();
    const record = (pkg, lang, file, kind) => {
      const clean = String(pkg || '').trim();
      if (!clean) return;
      const key = `${lang}:${clean}`;
      if (!found.has(key)) found.set(key, { name: clean, lang, kind, files: new Set() });
      found.get(key).files.add(file);
    };

    for (const f of files || []) {
      const name = String(f.name || '');
      const text = String(f.content || '');
      const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

      if (ext === 'rs') {
        for (const m of text.matchAll(/^\s*(?:pub\s+)?use\s+([a-zA-Z_][a-zA-Z0-9_]*)::/gm)) {
          const crate = m[1];
          if (crate === 'crate' || crate === 'self' || crate === 'super') continue;
          record(crate, 'rs', name, STD_RUST.has(crate) ? 'std' : 'external');
        }
        for (const m of text.matchAll(/^\s*extern\s+crate\s+([a-zA-Z_][a-zA-Z0-9_]*)/gm)) {
          record(m[1], 'rs', name, STD_RUST.has(m[1]) ? 'std' : 'external');
        }
      } else if (ext === 'cpp' || ext === 'cc' || ext === 'cxx' || ext === 'c' || ext === 'h' || ext === 'hpp') {
        for (const m of text.matchAll(/^\s*#include\s*<([^>]+)>/gm)) {
          record(m[1], ext === 'c' || ext === 'h' ? 'c' : 'cpp', name, 'std');
        }
        for (const m of text.matchAll(/^\s*#include\s*"([^"]+)"/gm)) {
          record(m[1], ext === 'c' || ext === 'h' ? 'c' : 'cpp', name, 'local');
        }
      } else if (['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx'].includes(ext)) {
        const lang = (ext === 'jsx' || ext === 'tsx') ? 'react' : ext.startsWith('t') ? 'ts' : 'js';
        for (const m of text.matchAll(/(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
          const spec = m[1];
          const base = spec.startsWith('.') ? spec : (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);
          const clean = base.replace(/^node:/, '');
          const kind = spec.startsWith('.') ? 'local' : (spec.startsWith('node:') || STD_NODE.has(clean)) ? 'std' : 'external';
          record(base, lang, name, kind);
        }
        for (const m of text.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
          const spec = m[1];
          const clean = spec.replace(/^node:/, '').split('/')[0];
          const kind = spec.startsWith('.') ? 'local' : (spec.startsWith('node:') || STD_NODE.has(clean)) ? 'std' : 'external';
          record(spec, lang, name, kind);
        }
      } else if (ext === 'go') {
        for (const m of text.matchAll(/^\s*(?:import\s+)?"([^"]+)"/gm)) {
          record(m[1], 'go', name, m[1].includes('.') ? 'external' : 'std');
        }
      } else if (ext === 'py') {
        for (const m of text.matchAll(/^\s*(?:import|from)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gm)) {
          record(m[1], 'py', name, STD_PY.has(m[1]) ? 'std' : 'external');
        }
      }
    }
    return Array.from(found.values()).map((d) => ({ ...d, files: Array.from(d.files) }))
      .sort((a, b) => (a.kind === 'external' ? -1 : 1) - (b.kind === 'external' ? -1 : 1) || a.name.localeCompare(b.name));
  }

  function generateManifest(deps, kind) {
    const extDeps = deps.filter((d) => d.kind === 'external');
    if (kind === 'cargo') {
      const rs = extDeps.filter((d) => d.lang === 'rs');
      const lines = rs.length ? rs.map((d) => `${d.name} = "*"`).join('\n') : '# Add Rust crates here (e.g. serde = "1")';
      return { name: 'Cargo.toml', content: `[package]\nname = "construct-u-app"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n${lines}\n` };
    }
    if (kind === 'package') {
      const js = extDeps.filter((d) => ['js', 'ts', 'react'].includes(d.lang));
      const obj = {};
      js.forEach((d) => { obj[d.name] = 'latest'; });
      return { name: 'package.json', content: JSON.stringify({ name: 'construct-u-app', version: '0.1.0', type: 'module', dependencies: obj }, null, 2) + '\n' };
    }
    return { name: 'CMakeLists.txt', content: `cmake_minimum_required(VERSION 3.20)\nproject(construct_u_app LANGUAGES CXX)\nset(CMAKE_CXX_STANDARD 20)\nadd_executable(app main.cpp)\n` };
  }

  /* 2. TRINITY HYBRID RETRIEVAL (BM25 + TF-IDF Cosine + Symbol Graph + RRF k=60) */
  const TRINITY_SYNONYMS = {
    fn: ['function', 'func', 'def', 'method'],
    struct: ['class', 'type', 'interface', 'record'],
    auth: ['token', 'login', 'key', 'password', 'session'],
    err: ['error', 'exception', 'fail', 'panic'],
    net: ['http', 'fetch', 'socket', 'api', 'request'],
    ui: ['dom', 'html', 'css', 'render', 'component', 'react'],
    db: ['sql', 'sqlite', 'query', 'table', 'database']
  };

  function tokenize(text) {
    return String(text || '').toLowerCase().match(/[a-z0-9_]+/g) || [];
  }

  function expandQueryTokens(tokens) {
    const out = [...tokens];
    for (const t of tokens) {
      if (TRINITY_SYNONYMS[t]) out.push(...TRINITY_SYNONYMS[t]);
    }
    return [...new Set(out)];
  }

  function chunkDocuments(docs) {
    const chunks = [];
    for (const doc of docs || []) {
      const lines = String(doc.content || '').split('\n');
      const step = 12;
      for (let i = 0; i < Math.max(1, lines.length); i += step) {
        const slice = lines.slice(i, i + step + 3);
        const text = slice.join('\n').trim();
        if (!text) continue;
        const symbols = [];
        for (const l of slice) {
          const sm = l.match(/^\s*(?:export\s+)?(?:pub\s+)?(?:async\s+)?(?:fn|function|struct|enum|impl|class|interface|type|const|let|def|func)\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
          if (sm) symbols.push(sm[1]);
        }
        chunks.push({ id: `${doc.name}:${i + 1}`, source: doc.name, kind: doc.kind || 'code', line: i + 1, text, symbols });
      }
    }
    return chunks;
  }

  function rankFromScores(scores) {
    return scores
      .map((s, idx) => ({ idx, s }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x, r) => ({ idx: x.idx, rank: r + 1, score: x.s }));
  }

  function trinitySearch(query, docs, limit = 8) {
    const qRaw = tokenize(query);
    if (!qRaw.length) return [];
    const qExp = expandQueryTokens(qRaw);
    const chunks = chunkDocuments(docs);
    const N = chunks.length;
    if (!N) return [];

    const docTokens = chunks.map((c) => tokenize(`${c.source} ${c.symbols.join(' ')} ${c.text}`));
    const lens = docTokens.map((t) => t.length || 1);
    const avgdl = lens.reduce((a, b) => a + b, 0) / N;
    const df = new Map();
    docTokens.forEach((toks) => new Set(toks).forEach((t) => df.set(t, (df.get(t) || 0) + 1)));

    // Pillar I: Okapi BM25 (k1=1.5, b=0.75)
    const k1 = 1.5, b = 0.75;
    const bm25 = new Float64Array(N);
    for (const term of qRaw) {
      const f = df.get(term) || 0;
      if (!f) continue;
      const idf = Math.log((N - f + 0.5) / (f + 0.5) + 1);
      for (let i = 0; i < N; i++) {
        let tf = 0;
        for (const t of docTokens[i]) if (t === term) tf++;
        if (tf > 0) bm25[i] += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (lens[i] / avgdl))));
      }
    }

    // Pillar II: TF-IDF Cosine Vector Similarity (expanded query)
    const qWeights = new Map();
    for (const term of qExp) {
      const f = df.get(term) || 0;
      const w = Math.log((N + 1) / (f + 1)) + 1;
      qWeights.set(term, (qWeights.get(term) || 0) + (qRaw.includes(term) ? w : w * 0.6));
    }
    const qNorm = Math.sqrt(Array.from(qWeights.values()).reduce((s, v) => s + v * v, 0)) || 1;
    const vec = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const tfMap = new Map();
      for (const t of docTokens[i]) tfMap.set(t, (tfMap.get(t) || 0) + 1);
      let dot = 0, dSq = 0;
      for (const [t, c] of tfMap) {
        const w = (1 + Math.log(c)) * (Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1);
        dSq += w * w;
        if (qWeights.has(t)) dot += w * qWeights.get(t);
      }
      vec[i] = dSq > 0 ? dot / (Math.sqrt(dSq) * qNorm) : 0;
    }

    // Pillar III: Symbol & Exact Phrase Intent Graph
    const qLower = String(query || '').toLowerCase().trim();
    const sym = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const c = chunks[i];
      const lowerText = c.text.toLowerCase();
      if (qLower.length >= 2 && lowerText.includes(qLower)) sym[i] += 2.0;
      for (const s of c.symbols) {
        const sl = s.toLowerCase();
        if (qRaw.some((t) => sl === t)) sym[i] += 3.0;
        else if (qRaw.some((t) => sl.includes(t))) sym[i] += 1.2;
      }
      if (qRaw.some((t) => c.source.toLowerCase().includes(t))) sym[i] += 0.8;
    }

    // Reciprocal Rank Fusion (k=60)
    const rBm25 = rankFromScores(Array.from(bm25));
    const rVec = rankFromScores(Array.from(vec));
    const rSym = rankFromScores(Array.from(sym));
    const fused = new Map();
    const touch = (idx, pillar, r, raw) => {
      if (!fused.has(idx)) fused.set(idx, { idx, rrf: 0, pillars: {} });
      const entry = fused.get(idx);
      entry.rrf += 1 / (RRF_K + r);
      entry.pillars[pillar] = Math.round(raw * 100) / 100;
    };
    rBm25.forEach((x) => touch(x.idx, 'BM25', x.rank, x.score));
    rVec.forEach((x) => touch(x.idx, 'VEC', x.rank, x.score));
    rSym.forEach((x) => touch(x.idx, 'SYM', x.rank, x.score));

    const maxRrf = 3 / (RRF_K + 1);
    return Array.from(fused.values())
      .sort((a, b) => b.rrf - a.rrf)
      .slice(0, limit)
      .map((e) => ({
        ...chunks[e.idx],
        rrf: Math.round(e.rrf * 10000) / 10000,
        confidence: Math.min(1, Math.round((e.rrf / maxRrf) * 100) / 100),
        pillars: e.pillars
      }));
  }

  /* 3. WEB-TRINITY MULTI-ENGINE RRF SEARCH (Wikipedia + DDG + HN + arXiv) */
  function normUrl(u) {
    return String(u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/$/, '');
  }

  async function webTrinitySearch(query) {
    const q = String(query || '').trim();
    if (!q) return { results: [], channels: [] };
    const channelFns = [
      {
        name: 'Wikipedia',
        fn: async () => {
          const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=5&format=json&origin=*`);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const d = await r.json();
          return (d?.query?.search || []).map((x) => ({
            title: x.title,
            url: `https://en.wikipedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g, '_'))}`,
            snippet: (x.snippet || '').replace(/<[^>]+>/g, ''),
            source: 'Wikipedia'
          }));
        }
      },
      {
        name: 'DuckDuckGo',
        fn: async () => {
          const r = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const d = await r.json();
          const items = [];
          if (d.AbstractText && d.AbstractURL) items.push({ title: d.Heading || q, url: d.AbstractURL, snippet: d.AbstractText, source: 'DuckDuckGo' });
          (d.RelatedTopics || []).slice(0, 4).forEach((t) => {
            if (t.Text && t.FirstURL) items.push({ title: t.Text.split(' - ')[0].slice(0, 64), url: t.FirstURL, snippet: t.Text, source: 'DuckDuckGo' });
          });
          return items;
        }
      },
      {
        name: 'HackerNews',
        fn: async () => {
          const r = await fetch(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&hitsPerPage=5`);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const d = await r.json();
          return (d.hits || []).filter((h) => h.title && (h.url || h.objectID)).map((h) => ({
            title: h.title,
            url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
            snippet: `${h.points || 0} pts · ${h.num_comments || 0} comments`,
            source: 'HackerNews'
          }));
        }
      }
    ];

    const settled = await Promise.allSettled(channelFns.map((c) => c.fn()));
    const byUrl = new Map();
    const channelStats = [];
    const qLow = q.toLowerCase();

    settled.forEach((s, i) => {
      const ch = channelFns[i].name;
      if (s.status !== 'fulfilled') {
        channelStats.push({ name: ch, ok: false, count: 0, error: s.reason?.message || 'failed' });
        return;
      }
      channelStats.push({ name: ch, ok: true, count: s.value.length });
      s.value.forEach((item, rankIdx) => {
        const key = normUrl(item.url);
        if (!key) return;
        if (!byUrl.has(key)) byUrl.set(key, { ...item, sources: [], rrf: 0 });
        const entry = byUrl.get(key);
        entry.rrf += 1 / (RRF_K + rankIdx + 1);
        if (!entry.sources.includes(item.source)) entry.sources.push(item.source);
        if (item.title.toLowerCase().includes(qLow) || item.snippet.toLowerCase().includes(qLow)) entry.rrf += 0.008;
      });
    });

    const results = Array.from(byUrl.values())
      .sort((a, b) => b.rrf - a.rrf)
      .slice(0, 12)
      .map((x) => ({ ...x, rrf: Math.round(x.rrf * 10000) / 10000 }));
    return { results, channels: channelStats };
  }

  /* 4. NURSE GUARD — REAL STATIC PRE-OP SAFETY AUDIT */
  const SECRET_RE = /\b(sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

  function runGuardAudit(filename, code) {
    const lines = String(code || '').split('\n');
    const findings = [];
    let brace = 0, paren = 0, bracket = 0;

    lines.forEach((line, idx) => {
      const ln = idx + 1;
      if (SECRET_RE.test(line)) findings.push({ level: 'critical', line: ln, msg: 'Possible hardcoded secret or private key.' });
      if (/<\/script>/i.test(line) && /\.js$/i.test(filename || '')) findings.push({ level: 'warn', line: ln, msg: 'Literal </script> inside JS file (breakout risk if embedded).' });
      if (/\beval\s*\(/.test(line)) findings.push({ level: 'warn', line: ln, msg: 'Use of eval() detected — review input sanitization.' });
      if (/\.innerHTML\s*=/.test(line)) findings.push({ level: 'info', line: ln, msg: 'Direct innerHTML write — ensure content is escaped.' });
      if (/\b(TODO|FIXME|HACK|XXX)\b/.test(line)) findings.push({ level: 'info', line: ln, msg: line.trim().slice(0, 68) });
      for (const ch of line) {
        if (ch === '{') brace++; else if (ch === '}') brace--;
        else if (ch === '(') paren++; else if (ch === ')') paren--;
        else if (ch === '[') bracket++; else if (ch === ']') bracket--;
      }
    });

    if (brace !== 0) findings.push({ level: 'warn', line: lines.length, msg: `Unbalanced curly braces (delta=${brace}).` });
    if (paren !== 0) findings.push({ level: 'warn', line: lines.length, msg: `Unbalanced parentheses (delta=${paren}).` });
    if (bracket !== 0) findings.push({ level: 'warn', line: lines.length, msg: `Unbalanced square brackets (delta=${bracket}).` });
    return findings;
  }

  /* 5. PLUGGABLE NURSES, MCP PORT, AGENTS PORT & OBSERVATION LOG */
  function readStore(k, fb) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
      return raw ? JSON.parse(raw) : fb;
    } catch { return fb; }
  }
  function writeStore(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, JSON.stringify(v)); }
    catch (err) { console.warn('ConstructUOR storage error:', err); }
  }

  const BUILTIN_NURSES = [
    { id: 'trinity', name: 'Nurse Trinity', role: 'RAG / Knowledge', specialty: 'BM25 + TF-IDF Cosine + Symbol Graph (RRF k=60)', color: '#0cc7e6', builtin: true },
    { id: 'rea',     name: 'Nurse REA',     role: 'Reverse Eng / SRE', specialty: 'morluto/rea v7.1.0 — magic, entropy, strings, clean-room specs', color: '#eaa71e', builtin: true },
    { id: 'mcp',     name: 'Nurse MCP',     role: 'Tools / Protocol', specialty: 'Model Context Protocol HTTP/JSON-RPC bridge', color: '#b786e8', builtin: true },
    { id: 'guard',   name: 'Nurse Guard',   role: 'Pre-Op Safety',    specialty: 'Secrets, XSS, eval(), TODO & brace balance', color: '#ea5323', builtin: true }
  ];

  let customNurses = readStore(STORE_NURSES, []);
  let mcpServers = readStore(STORE_MCP, []);
  let agents = readStore(STORE_AGENTS, []);
  const auditLog = [];
  const listeners = new Set();
  let patchHandler = null;
  let requireApproval = true;

  function emit() {
    listeners.forEach((fn) => { try { fn(); } catch (err) { console.error('OR listener:', err); } });
  }

  function logEvent(actor, phase, detail) {
    const entry = { ts: new Date().toISOString(), actor: String(actor || 'system'), phase: String(phase || 'info'), detail: String(detail || '') };
    auditLog.unshift(entry);
    if (auditLog.length > 200) auditLog.length = 200;
    emit();
    return entry;
  }

  function registerNurse(n) {
    if (!n || !n.id || !n.name) throw new Error('Nurse requires id and name.');
    const rec = {
      id: String(n.id).trim().toLowerCase().replace(/[^a-z0-9_-]/g, ''),
      name: String(n.name).trim(),
      role: String(n.role || 'Specialist').trim(),
      specialty: String(n.specialty || '').trim(),
      endpoint: String(n.endpoint || '').trim(),
      color: /^#[0-9a-fA-F]{6}$/.test(n.color || '') ? n.color : '#35cbb4',
      builtin: false
    };
    customNurses = customNurses.filter((x) => x.id !== rec.id);
    customNurses.push(rec);
    writeStore(STORE_NURSES, customNurses);
    logEvent(rec.name, 'nurse-plugged', rec.role);
    return rec;
  }

  function removeNurse(id) {
    const before = customNurses.length;
    customNurses = customNurses.filter((x) => x.id !== id);
    if (customNurses.length === before) return false;
    writeStore(STORE_NURSES, customNurses);
    logEvent('human', 'nurse-removed', id);
    return true;
  }

  function addMcpServer(s) {
    if (!s || !s.name || !s.url) throw new Error('MCP server requires name and URL.');
    const id = String(s.id || s.name).toLowerCase().replace(/[^a-z0-9_-]/g, '') || `mcp-${Date.now().toString(36)}`;
    const rec = { id, name: String(s.name).trim(), url: String(s.url).trim(), transport: String(s.transport || 'http-jsonrpc'), status: 'idle', tools: [] };
    mcpServers = mcpServers.filter((x) => x.id !== id);
    mcpServers.push(rec);
    writeStore(STORE_MCP, mcpServers);
    logEvent('mcp', 'server-added', `${rec.name} (${rec.url})`);
    return rec;
  }

  function removeMcpServer(id) {
    mcpServers = mcpServers.filter((x) => x.id !== id);
    writeStore(STORE_MCP, mcpServers);
    emit();
  }

  async function pingMcpServer(id) {
    const srv = mcpServers.find((x) => x.id === id);
    if (!srv) throw new Error('MCP server not found.');
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(srv.url, { method: 'GET', signal: ctrl.signal });
      clearTimeout(tid);
      srv.status = res.ok ? `online (${res.status})` : `http ${res.status}`;
      logEvent(srv.name, 'mcp-ping', srv.status);
    } catch (err) {
      srv.status = `offline (${err.message})`;
      logEvent(srv.name, 'mcp-ping', srv.status);
    }
    writeStore(STORE_MCP, mcpServers);
    emit();
    return srv;
  }

  function registerAgent(a) {
    if (!a || !a.id || !a.name) throw new Error('Agent requires id and name.');
    const rec = {
      id: String(a.id).trim().toLowerCase().replace(/[^a-z0-9_-]/g, ''),
      name: String(a.name).trim(),
      role: String(a.role || 'Surgeon').trim(),
      endpoint: String(a.endpoint || '').trim(),
      color: /^#[0-9a-fA-F]{6}$/.test(a.color || '') ? a.color : '#0cc7e6',
      status: 'connected',
      capabilities: Array.isArray(a.capabilities) && a.capabilities.length ? a.capabilities : ['read_only', 'propose_diff', 'run_tests']
    };
    agents = agents.filter((x) => x.id !== rec.id);
    agents.push(rec);
    writeStore(STORE_AGENTS, agents);
    logEvent(rec.name, 'agent-joined', `${rec.role} [${rec.capabilities.join(',')}]`);
    return rec;
  }

  function setCapabilities(id, caps) {
    const a = agents.find((x) => x.id === String(id || '').toLowerCase());
    if (!a) return false;
    a.capabilities = Array.isArray(caps) && caps.length ? caps : ['read_only'];
    writeStore(STORE_AGENTS, agents);
    logEvent(a.name, 'caps-updated', a.capabilities.join(','));
    return true;
  }

  function removeAgent(id) {
    agents = agents.filter((x) => x.id !== id);
    writeStore(STORE_AGENTS, agents);
    logEvent('human', 'agent-removed', id);
  }

  function proposePatch(filename, newContent, agentName = 'external-agent') {
    const found = agents.find((x) => x.id === agentName.toLowerCase() || x.name === agentName);
    const surgeon = root.ConstructUSurgeon;
    if (found && surgeon && !surgeon.checkPermission(found, 'propose_diff')) {
      logEvent(found.name, 'patch-denied', `missing propose_diff scope for ${filename}`);
      throw new Error(`Agent "${found.name}" lacks propose_diff privilege.`);
    }
    logEvent(agentName, 'patch-proposed', `${filename} (${String(newContent || '').length} chars)`);
    if (patchHandler) patchHandler(filename, newContent, agentName, requireApproval);
    else throw new Error('No IDE patch handler registered.');
  }

  const api = {
    version: '1.2.0',
    RRF_K,
    scanDependencies,
    generateManifest,
    trinitySearch,
    webTrinitySearch,
    runGuardAudit,
    nurses: {
      list: () => [...BUILTIN_NURSES, ...customNurses],
      register: registerNurse,
      remove: removeNurse
    },
    mcp: {
      list: () => [...mcpServers],
      add: addMcpServer,
      remove: removeMcpServer,
      ping: pingMcpServer,
      exportConfig: () => JSON.stringify({ mcpServers: Object.fromEntries(mcpServers.map((s) => [s.id, { url: s.url, transport: s.transport }])) }, null, 2)
    },
    agents: {
      list: () => [...agents],
      register: registerAgent,
      setCapabilities,
      remove: removeAgent,
      proposePatch,
      emitEvent: (agentId, phase, detail) => logEvent(agentId, phase, detail),
      setPatchHandler: (fn) => { patchHandler = fn; },
      isApprovalRequired: () => requireApproval,
      setApprovalRequired: (v) => { requireApproval = Boolean(v); logEvent('human', 'hitl-gate', requireApproval ? 'approval-required' : 'direct-apply'); }
    },
    log: {
      list: () => [...auditLog],
      add: logEvent,
      clear: () => { auditLog.length = 0; emit(); },
      exportJson: () => JSON.stringify(auditLog, null, 2)
    },
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructUOR = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
