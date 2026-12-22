/* Construct U — Living Knowledge Engine & Self-Aware Dependency Doctor (window.ConstructUKnowledge)
 * Fans queries out across real free/key-less sources of truth, fuses with RRF k=60,
 * caches in memory, audits missing IDE dependencies automatically, and builds cited digests.
 */
(function (root) {
  'use strict';

  const RRF_K = 60;
  const CHANNEL_TIMEOUT_MS = 6000;
  const cache = new Map();
  let bridgeUrl = null;

  function setBridgeUrl(url) {
    bridgeUrl = url ? String(url).replace(/\/$/, '') : null;
  }

  function normUrl(u) {
    return String(u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/$/, '');
  }

  function stripHtml(s) {
    return String(s || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
  }

  async function fetchJsonWithTimeout(url, timeoutMs = CHANNEL_TIMEOUT_MS, headers = {}) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(tid);
    }
  }

  /* 1. LIVE FREE / KEY-LESS SOURCE-OF-TRUTH CHANNELS */
  const CHANNELS = {
    wikipedia: {
      name: 'Wikipedia',
      group: ['web', 'academic'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=5&format=json&origin=*`);
        return (d?.query?.search || []).map((x) => ({
          title: x.title,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g, '_'))}`,
          snippet: stripHtml(x.snippet),
          source: 'Wikipedia'
        }));
      }
    },
    duckduckgo: {
      name: 'DuckDuckGo',
      group: ['web'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`);
        const items = [];
        if (d.AbstractText && d.AbstractURL) items.push({ title: d.Heading || q, url: d.AbstractURL, snippet: d.AbstractText, source: d.AbstractSource || 'DuckDuckGo' });
        (d.RelatedTopics || []).slice(0, 5).forEach((t) => {
          if (t.Text && t.FirstURL) items.push({ title: t.Text.split(' - ')[0].slice(0, 72), url: t.FirstURL, snippet: t.Text, source: 'DuckDuckGo' });
        });
        return items;
      }
    },
    hackernews: {
      name: 'HackerNews',
      group: ['web', 'code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&hitsPerPage=5`);
        return (d.hits || []).filter((h) => h.title && (h.url || h.objectID)).map((h) => ({
          title: h.title,
          url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          snippet: `${h.points || 0} pts · ${h.num_comments || 0} comments${h.author ? ' · by ' + h.author : ''}`,
          source: 'HackerNews'
        }));
      }
    },
    stackoverflow: {
      name: 'StackOverflow',
      group: ['web', 'code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&q=${encodeURIComponent(q)}&pagesize=5`);
        return (d.items || []).map((x) => ({
          title: stripHtml(x.title),
          url: x.link,
          snippet: `Score ${x.score} · ${x.answer_count} answers${x.is_answered ? ' · ✓ answered' : ''} · tags: ${(x.tags || []).slice(0, 4).join(', ')}`,
          source: 'StackOverflow'
        }));
      }
    },
    github: {
      name: 'GitHub',
      group: ['web', 'code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&per_page=5`);
        return (d.items || []).map((r) => ({
          title: r.full_name,
          url: r.html_url,
          snippet: `${r.language || 'multi'} · ★ ${r.stargazers_count} · ${r.description || 'Repository'}`,
          source: 'GitHub'
        }));
      }
    },
    openalex: {
      name: 'OpenAlex',
      group: ['web', 'academic'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=5`);
        return (d.results || []).map((w) => ({
          title: w.title || 'Untitled paper',
          url: w.doi ? (w.doi.startsWith('http') ? w.doi : `https://doi.org/${w.doi}`) : (w.id || ''),
          snippet: `${w.publication_year || ''} · cited by ${w.cited_by_count || 0}${w.primary_location?.source?.display_name ? ' · ' + w.primary_location.source.display_name : ''}`,
          source: 'OpenAlex'
        })).filter((x) => x.url);
      }
    },
    mdn: {
      name: 'MDN Docs',
      group: ['code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(q)}&locale=en-US&size=5`);
        return (d.documents || []).map((doc) => ({
          title: doc.title,
          url: `https://developer.mozilla.org${doc.mdn_url}`,
          snippet: stripHtml(doc.summary || ''),
          source: 'MDN'
        }));
      }
    },
    crates: {
      name: 'crates.io',
      group: ['code'],
      async run(q) {
        const directUrl = `https://crates.io/api/v1/crates?q=${encodeURIComponent(q)}&per_page=5`;
        let d = null;
        if (bridgeUrl) {
          try {
            const p = await fetchJsonWithTimeout(`${bridgeUrl}/proxy/crates?q=${encodeURIComponent(q)}&per_page=5`);
            if (p && p.ok && Array.isArray(p.crates)) d = p;
          } catch { d = null; }
        }
        if (!d) d = await fetchJsonWithTimeout(directUrl);
        return (d.crates || []).map((c) => ({
          title: `${c.name} v${c.max_stable_version || c.newest_version}`,
          url: `https://crates.io/crates/${encodeURIComponent(c.name)}`,
          snippet: `Rust crate · ${c.downloads?.toLocaleString?.() || c.downloads || 0} downloads · ${c.description || ''}`,
          source: 'crates.io',
          pkg: c.name,
          version: c.max_stable_version || c.newest_version
        }));
      }
    },
    npm: {
      name: 'npm',
      group: ['code'],
      async run(q) {
        const d = await fetchJsonWithTimeout(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q)}&size=5`);
        return (d.objects || []).map((o) => {
          const p = o.package || {};
          return {
            title: `${p.name} v${p.version}`,
            url: p.links?.npm || `https://www.npmjs.com/package/${encodeURIComponent(p.name)}`,
            snippet: `Node/React/TS package · ${p.description || ''}`,
            source: 'npm',
            pkg: p.name,
            version: p.version
          };
        });
      }
    },
    iiab: {
      name: 'IIAB Offline',
      group: ['web', 'code', 'academic'],
      async run(q) {
        const customUrl = (typeof localStorage !== 'undefined' && localStorage.getItem('construct_u_iiab_url')) || '';
        const qp = `q=${encodeURIComponent(q)}&limit=5${customUrl ? `&url=${encodeURIComponent(customUrl)}` : ''}`;
        const d = await fetchJsonWithTimeout(`http://127.0.0.1:8766/iiab/search?${qp}`, 2800);
        if (!d || !d.reachable) throw new Error((d && d.error) || 'IIAB/Kiwix offline');
        return (d.results || []).map((r) => ({
          title: r.title,
          url: r.url,
          snippet: r.snippet || 'Offline IIAB / Kiwix ZIM entry',
          source: 'IIAB Offline'
        }));
      }
    }
  };

  /* 2. RRF k=60 MULTI-ENGINE SEARCH + CACHE + AUTHORITY BOOST */
  function extractEntities(query) {
    const out = [];
    for (const m of String(query || '').matchAll(/"([^"]+)"/g)) out.push(m[1].toLowerCase());
    for (const tok of String(query || '').split(/\s+/)) {
      if (tok.length >= 3 && /^[A-Z]/.test(tok)) out.push(tok.toLowerCase());
    }
    return [...new Set(out)];
  }

  function fuseResults(query, channelRuns) {
    const qLow = String(query || '').toLowerCase().trim();
    const entities = extractEntities(query);
    const byUrl = new Map();
    const stats = [];

    for (const run of channelRuns) {
      stats.push({ name: run.name, ok: run.ok, count: run.items.length, ms: run.ms, error: run.error || '' });
      if (!run.ok) continue;
      run.items.forEach((item, idx) => {
        const key = normUrl(item.url);
        if (!key) return;
        if (!byUrl.has(key)) byUrl.set(key, { ...item, sources: [], rrf: 0 });
        const entry = byUrl.get(key);
        let delta = 1 / (RRF_K + idx + 1);
        const hay = `${item.title} ${item.url}`.toLowerCase();
        if (entities.some((e) => hay.includes(e))) delta *= 1.2;
        if (qLow.length >= 3 && `${item.title} ${item.snippet}`.toLowerCase().includes(qLow)) delta += 0.08;
        entry.rrf += delta;
        if (!entry.sources.includes(item.source)) entry.sources.push(item.source);
      });
    }

    const okCount = Math.max(1, stats.filter((s) => s.ok).length);
    const maxRrf = okCount * (1 / (RRF_K + 1));
    const results = Array.from(byUrl.values())
      .sort((a, b) => b.rrf - a.rrf)
      .slice(0, 15)
      .map((r, i) => ({
        ...r,
        cite: i + 1,
        rrf: Math.round(r.rrf * 10000) / 10000,
        confidence: Math.min(1, Math.round((r.rrf / maxRrf) * 100) / 100)
      }));
    return { results, channels: stats };
  }

  async function search(query, mode = 'web') {
    const q = String(query || '').trim();
    if (!q) return { query: q, mode, results: [], channels: [], cached: false, digest: '' };
    const cacheKey = `${mode}:${q.toLowerCase()}`;
    if (cache.has(cacheKey)) return { ...cache.get(cacheKey), cached: true };

    const selected = Object.values(CHANNELS).filter((c) => c.group.includes(mode));
    const runs = await Promise.all(selected.map(async (ch) => {
      const t0 = Date.now();
      try {
        const items = await ch.run(q);
        return { name: ch.name, ok: true, items, ms: Date.now() - t0 };
      } catch (err) {
        return { name: ch.name, ok: false, items: [], ms: Date.now() - t0, error: err?.name === 'AbortError' ? 'timeout' : (err?.message || 'failed') };
      }
    }));

    const { results, channels } = fuseResults(q, runs);
    const digest = buildGroundedDigest(q, results);
    const payload = { query: q, mode, results, channels, digest, cached: false, ts: Date.now() };
    if (results.length) cache.set(cacheKey, payload);
    return payload;
  }

  /* 3. GROUNDED CITATION DIGEST (REAL SNIPPETS ONLY — ZERO HALLUCINATION) */
  function buildGroundedDigest(query, results) {
    if (!results || !results.length) return '';
    return results.slice(0, 5).map((r) => {
      const clean = String(r.snippet || '').replace(/\s+/g, ' ').slice(0, 170);
      return `[${r.cite}] ${r.title} (${r.sources.join(' + ')}): ${clean}`;
    }).join('\n');
  }

  /* 4. SELF-AWARE DEPENDENCY & MANIFEST AUDITOR */
  function parseDeclaredDeps(ideFiles) {
    const declared = { rs: new Set(), js: new Set(), py: new Set(), go: new Set() };
    for (const f of ideFiles || []) {
      const base = String(f.name || '').split('/').pop().toLowerCase();
      const txt = String(f.content || '');
      if (base === 'cargo.toml') {
        const sec = txt.split(/\[(?:dev-)?dependencies\]/i).slice(1);
        for (const s of sec) {
          const body = s.split(/\n\[/)[0];
          for (const m of body.matchAll(/^\s*([a-zA-Z0-9_-]+)\s*=/gm)) declared.rs.add(m[1].replace(/-/g, '_').toLowerCase());
        }
      } else if (base === 'package.json') {
        try {
          const pkg = JSON.parse(txt);
          for (const group of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies]) {
            if (group && typeof group === 'object') Object.keys(group).forEach((k) => declared.js.add(k.toLowerCase()));
          }
        } catch { /* invalid JSON handled by IDE formatter */ }
      } else if (base === 'requirements.txt') {
        for (const l of txt.split('\n')) {
          const m = l.trim().match(/^([a-zA-Z0-9_.-]+)/);
          if (m && !l.trim().startsWith('#')) declared.py.add(m[1].toLowerCase().replace(/-/g, '_'));
        }
      } else if (base === 'go.mod') {
        for (const m of txt.matchAll(/^\s*(?:require\s+)?([a-zA-Z0-9._/-]+\.[a-zA-Z0-9._/-]+)\s+v/gm)) declared.go.add(m[1].toLowerCase());
      }
    }
    return declared;
  }

  function installCmdFor(dep) {
    if (dep.lang === 'rs') return `cargo add ${dep.name}`;
    if (dep.lang === 'js' || dep.lang === 'ts' || dep.lang === 'react') return `npm install ${dep.name}`;
    if (dep.lang === 'go') return `go get ${dep.name}`;
    if (dep.lang === 'py') return `pip install ${dep.name}`;
    return `# install ${dep.name}`;
  }

  function auditManifests(ideFiles, scannedDeps) {
    const declared = parseDeclaredDeps(ideFiles);
    const hasCargo = (ideFiles || []).some((f) => /cargo\.toml$/i.test(f.name));
    const hasPkg = (ideFiles || []).some((f) => /package\.json$/i.test(f.name));
    const missing = [];
    const ok = [];

    for (const d of scannedDeps || []) {
      if (d.kind !== 'external') continue;
      let isDeclared = false;
      const n = d.name.toLowerCase();
      if (d.lang === 'rs') isDeclared = hasCargo && declared.rs.has(n.replace(/-/g, '_'));
      else if (['js', 'ts', 'react'].includes(d.lang)) isDeclared = hasPkg && declared.js.has(n);
      else if (d.lang === 'go') isDeclared = declared.go.has(n);
      else if (d.lang === 'py') isDeclared = declared.py.has(n.replace(/-/g, '_'));
      const item = { ...d, installCmd: installCmdFor(d), missing: !isDeclared };
      if (isDeclared) ok.push(item);
      else missing.push(item);
    }
    return { missing, ok, hasCargo, hasPkg };
  }

  function toolchainInstallHint(langId) {
    const hints = {
      rs: 'winget install Rustlang.Rustup  (or curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh)',
      cpp: 'winget install BrechtSanders.WinLibs.POSIX.UCRT  (or brew/apt install g++)',
      c: 'winget install BrechtSanders.WinLibs.POSIX.UCRT  (or brew/apt install gcc)',
      go: 'winget install GoLang.Go  (or brew install go)',
      js: 'winget install OpenJS.NodeJS.LTS',
      ts: 'npm install -g typescript tsx',
      swift: 'winget install Swift.Toolchain  (or Xcode on macOS)',
      kt: 'winget install JetBrains.Kotlin  (or sdk install kotlin)'
    };
    return hints[langId] || `Install the ${langId.toUpperCase()} compiler/runtime for your OS.`;
  }

  const api = {
    version: '1.4.0',
    RRF_K,
    setBridgeUrl,
    channelNames: () => Object.values(CHANNELS).map((c) => c.name),
    search,
    fuseResults,
    buildGroundedDigest,
    auditManifests,
    toolchainInstallHint,
    clearCache: () => cache.clear()
  };

  root.ConstructUKnowledge = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
