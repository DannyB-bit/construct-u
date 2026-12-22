/* Construct U — Per-Language Expert RSI Loop & Knowledge Graph (window.ConstructULangRSI)
 * Every language (81 built-in + custom) is a dedicated specialist expert with:
 *   1. A real weighted concept graph (nodes = RAG chunks + live code symbols, edges = Jaccard overlap + co-activation)
 *   2. A deterministic RSI loop: Retrieve -> Critique -> Hebbian Graph Strengthen -> Distill Gap -> Re-Measure Delta
 * Zero synthetic/mock loss curves — every metric is computed from real retrieval & static checks.
 */
(function (root) {
  'use strict';

  const STORE_KEY = 'cu-lang-rsi-state-v1';
  const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'use', 'not', 'but', 'all', 'can', 'when', 'only', 'into', 'over', 'your', 'any', 'each', 'keep', 'prefer', 'avoid', 'never', 'always', 'code', 'file', 'test', 'lint', 'check']);

  let stateMap = loadState();
  const listeners = new Set();

  function loadState() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  }

  function saveState() {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(STORE_KEY, JSON.stringify(stateMap)); }
    catch (err) { console.warn('ConstructULangRSI save error:', err); }
  }

  function emit() {
    listeners.forEach((fn) => { try { fn(); } catch (err) { console.error('LangRSI listener:', err); } });
  }

  function ensureExpert(langId) {
    const id = String(langId || 'rs').toLowerCase();
    if (!stateMap[id]) stateMap[id] = { cycles: 0, edgeBoost: {}, nodeHits: {}, lastDelta: null, history: [] };
    return stateMap[id];
  }

  function deps() {
    const rag = root.ConstructULangRAG || (typeof require === 'function' ? require('./lang-rag.js') : null);
    const orSuite = root.ConstructUOR || (typeof require === 'function' ? require('./or-suite.js') : null);
    const langs = root.ConstructULangs || (typeof require === 'function' ? require('./languages.js') : null);
    return { rag, orSuite, langs };
  }

  function termsOf(text) {
    const toks = String(text || '').toLowerCase().match(/[a-z0-9_]{3,}/g) || [];
    return new Set(toks.filter((t) => !STOP.has(t)));
  }

  function edgeKey(a, b) { return a < b ? `${a}||${b}` : `${b}||${a}`; }

  /* 1. REAL CONCEPT GRAPH PER LANGUAGE EXPERT */
  function buildGraph(langId, ideFiles = []) {
    const id = String(langId || 'rs').toLowerCase();
    const { rag, langs } = deps();
    const pack = rag ? rag.getPack(id) : { id, name: id.toUpperCase(), chunks: [] };
    const ex = ensureExpert(id);

    const nodes = pack.chunks.map((c) => ({
      id: c.id,
      label: c.title,
      kind: c.kind || (c.builtin ? 'idiom' : 'learned'),
      hits: ex.nodeHits[c.id] || 0,
      tokens: termsOf(`${c.title} ${c.text}`)
    }));

    // Add live symbol nodes from open IDE files of this language
    for (const f of ideFiles || []) {
      const fLang = langs ? langs.resolveByFilename(f.name).id : '';
      if (fLang !== id) continue;
      const lines = String(f.content || '').split('\n');
      for (const l of lines) {
        const m = l.match(/^\s*(?:export\s+)?(?:pub\s+)?(?:async\s+)?(?:fn|function|struct|enum|class|interface|def|func)\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
        if (m) {
          const nid = `sym:${f.name}:${m[1]}`;
          if (!nodes.some((n) => n.id === nid)) {
            nodes.push({ id: nid, label: m[1], kind: 'symbol', hits: ex.nodeHits[nid] || 0, tokens: termsOf(`${f.name} ${m[1]} ${l}`) });
          }
        }
      }
    }

    const edges = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let inter = 0;
        for (const t of a.tokens) if (b.tokens.has(t)) inter++;
        const union = a.tokens.size + b.tokens.size - inter;
        const jaccard = union > 0 ? inter / union : 0;
        const boost = ex.edgeBoost[edgeKey(a.id, b.id)] || 0;
        const weight = Math.round((jaccard + boost * 0.25) * 1000) / 1000;
        if (weight >= 0.08 || boost > 0) {
          edges.push({ from: a.id, to: b.id, weight, boost, shared: inter });
        }
      }
    }

    return {
      langId: id,
      name: `${pack.name} Expert`,
      cycles: ex.cycles,
      lastDelta: ex.lastDelta,
      nodes: nodes.map(({ tokens, ...rest }) => rest),
      edges
    };
  }

  function measureCoverage(qTerms, hits) {
    if (!qTerms.size) return { ratio: 1, covered: [], missing: [], topRrf: 0 };
    const hitText = hits.map((h) => `${h.source} ${h.text}`).join(' ').toLowerCase();
    const covered = [], missing = [];
    for (const t of qTerms) {
      if (hitText.includes(t)) covered.push(t);
      else missing.push(t);
    }
    const topRrf = hits.length ? hits[0].rrf : 0;
    return {
      ratio: Math.round((covered.length / qTerms.size) * 1000) / 1000,
      covered,
      missing,
      topRrf
    };
  }

  /* 2. REAL PER-LANGUAGE RSI CYCLE */
  function runCycle(langId, query, ideFiles = [], note = '') {
    const id = String(langId || 'rs').toLowerCase();
    const { rag, orSuite, langs } = deps();
    if (!rag) throw new Error('ConstructULangRAG required.');
    const ex = ensureExpert(id);

    const matchingFiles = (ideFiles || []).filter((f) => langs && langs.resolveByFilename(f.name).id === id);
    const q = String(query || `${id} safety performance idioms`).trim();
    const qTerms = termsOf(q);

    // Phase 1: Retrieve (before)
    const beforeHits = rag.query(id, q, matchingFiles.map((f) => ({ name: f.name, content: f.content, kind: 'ide' })), 6);
    const before = measureCoverage(qTerms, beforeHits);

    // Phase 2: Critique (real Guard audit on matching open IDE files + missing concepts)
    const guardIssues = [];
    if (orSuite?.runGuardAudit) {
      for (const f of matchingFiles) {
        const res = orSuite.runGuardAudit(f.name, f.content);
        res.filter((x) => x.level !== 'info').forEach((x) => guardIssues.push(`${f.name}:L${x.line} ${x.msg}`));
      }
    }

    // Phase 3: Hebbian Graph Strengthening (co-activated retrieved nodes)
    const activatedIds = beforeHits.map((h) => h.chunkId).filter(Boolean);
    for (const nid of activatedIds) ex.nodeHits[nid] = (ex.nodeHits[nid] || 0) + 1;
    for (let i = 0; i < activatedIds.length; i++) {
      for (let j = i + 1; j < activatedIds.length; j++) {
        const ek = edgeKey(activatedIds[i], activatedIds[j]);
        ex.edgeBoost[ek] = Math.min(8, (ex.edgeBoost[ek] || 0) + 1);
      }
    }

    // Phase 4: Distill real learned chunk when gaps, guard issues, or operator note exist
    let distilled = null;
    if (note && note.trim()) {
      distilled = rag.addChunk(id, { title: `RSI v${ex.cycles + 1}: Learned Note`, kind: 'learned', text: note.trim() });
    } else if (guardIssues.length) {
      distilled = rag.addChunk(id, {
        title: `RSI v${ex.cycles + 1}: Guard Finding`,
        kind: 'learned',
        text: `Observed in live ${id.toUpperCase()} code (${q}): ${guardIssues.slice(0, 3).join(' | ')}. Resolve before shipping.`
      });
    } else if (before.missing.length) {
      distilled = rag.addChunk(id, {
        title: `RSI v${ex.cycles + 1}: Gap Tracker`,
        kind: 'learned',
        text: `Query "${q}" surfaced uncovered concept(s): ${before.missing.join(', ')}. Attach official docs or notes via + Chunk to strengthen ${id.toUpperCase()} Expert.`
      });
    }

    // Phase 5: Re-Measure empirical after score on exact same query
    const afterHits = distilled
      ? rag.query(id, q, matchingFiles.map((f) => ({ name: f.name, content: f.content, kind: 'ide' })), 6)
      : beforeHits;
    const after = measureCoverage(qTerms, afterHits);
    const delta = {
      cycle: ex.cycles + 1,
      ts: new Date().toISOString(),
      query: q,
      beforeCoverage: before.ratio,
      afterCoverage: after.ratio,
      coverageDelta: Math.round((after.ratio - before.ratio) * 1000) / 1000,
      beforeTopRrf: before.topRrf,
      afterTopRrf: after.topRrf,
      guardFindings: guardIssues.length,
      distilledTitle: distilled ? distilled.title : null,
      strengthenedEdges: (activatedIds.length * (activatedIds.length - 1)) / 2
    };

    ex.cycles += 1;
    ex.lastDelta = delta;
    ex.history.unshift(delta);
    if (ex.history.length > 20) ex.history.length = 20;
    saveState();
    emit();
    return delta;
  }

  function listExperts(ideFiles = []) {
    const { langs, rag } = deps();
    const ids = langs ? langs.list().map((l) => l.id) : Object.keys(stateMap);
    return ids.map((id) => {
      const ex = stateMap[id] || { cycles: 0, edgeBoost: {}, lastDelta: null };
      const p = rag ? rag.getPack(id) : { name: id, priority: 50, chunks: [] };
      const learned = p.chunks.filter((c) => !c.builtin).length;
      return { id, name: `${p.name} Expert`, priority: p.priority, cycles: ex.cycles, chunks: p.chunks.length, learned, boosts: Object.keys(ex.edgeBoost || {}).length, lastDelta: ex.lastDelta };
    });
  }

  /* 3. CLEAN RADIAL SVG GRAPH VISUALIZER (ZERO EXTERNAL DEPS) */
  const KIND_COLORS = {
    docs: '#0cc7e6', idiom: '#5fd38d', perf: '#e5b94c',
    concurrency: '#b786e8', security: '#ea5323', safety: '#ff8c6b',
    tooling: '#56a8d6', learned: '#0aeddd', custom: '#0aeddd', symbol: '#f7f7f7'
  };

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderGraphSvg(langId, ideFiles = [], w = 360, h = 210) {
    const g = buildGraph(langId, ideFiles);
    const cx = w / 2, cy = h / 2;
    const rx = Math.max(50, w * 0.36), ry = Math.max(40, h * 0.36);
    const pos = new Map();
    const n = g.nodes.length;
    g.nodes.forEach((node, i) => {
      const ang = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      pos.set(node.id, { x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry });
    });
    const edgeLines = g.edges.map((e) => {
      const p1 = pos.get(e.from), p2 = pos.get(e.to);
      if (!p1 || !p2) return '';
      const op = Math.min(0.9, 0.22 + e.weight * 0.6).toFixed(2);
      const sw = (1 + Math.min(2.6, e.boost * 0.5)).toFixed(1);
      const col = e.boost > 0 ? '#0aeddd' : '#56a8d6';
      return `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="${col}" stroke-opacity="${op}" stroke-width="${sw}"><title>weight=${e.weight} shared=${e.shared} boosts=${e.boost}</title></line>`;
    }).join('');
    const nodeDots = g.nodes.map((node) => {
      const p = pos.get(node.id);
      const col = KIND_COLORS[node.kind] || '#9eb2c4';
      const r = Math.min(11, 5 + node.hits * 0.8).toFixed(1);
      const short = node.label.length > 14 ? node.label.slice(0, 13) + '…' : node.label;
      return `<g><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${col}" fill-opacity="0.9"><title>${esc(node.label)} [${node.kind}] hits=${node.hits}</title></circle><text x="${p.x.toFixed(1)}" y="${(p.y + Number(r) + 10).toFixed(1)}" text-anchor="middle" fill="#cbd5e1" font-size="8.5" font-family="JetBrains Mono, monospace">${esc(short)}</text></g>`;
    }).join('');
    const center = `<text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="#94a3b8" font-size="9" font-family="JetBrains Mono, monospace">${esc(g.langId.toUpperCase())} · v${g.cycles}</text>`;
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="${esc(g.name)} Knowledge Graph">${edgeLines}${nodeDots}${center}</svg>`;
  }

  const api = {
    version: '1.0.0',
    buildGraph,
    runCycle,
    listExperts,
    renderGraphSvg,
    resetExpert: (id) => { delete stateMap[String(id || '').toLowerCase()]; saveState(); emit(); },
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructULangRSI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
