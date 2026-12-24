/* Construct U — Autonomous Web Navigator Plugin (v1.0.0)
 * Precision browser engine for both human users and AI models:
 *   web_search · web_navigate · web_click · web_scroll · web_find
 * Drives the brand-free WebGL2 Live Browser Overview and Linux `apt update`-style
 * real telemetry stream inside the Left Panel -> Web tab.
 */
(function (global) {
  'use strict';

  const PAGE_WINDOW_CHARS = 1600;
  const SCROLL_STEP_CHARS = 1400;

  const navState = {
    history: [],
    historyIndex: -1,
    currentPage: null,
    lastSearchResults: [],
    actionLog: [],
    scrollOffset: 0,
    findQuery: '',
    uiBound: false,
  };

  function el(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function hw() {
    return global.ConstructUApiHighway || null;
  }

  function know() {
    return global.ConstructUKnowledge || null;
  }

  function logAction(kind, detail) {
    navState.actionLog.unshift({ ts: Date.now(), kind, detail: String(detail || '') });
    if (navState.actionLog.length > 24) navState.actionLog.pop();
  }

  function normalizeInputUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.)/i.test(s)) return `http://${s}`;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s) && !/\s/.test(s)) return `https://${s}`;
    return '';
  }

  function hostnameOf(url) {
    try { return new URL(url).hostname; } catch (_e) { return String(url || '').slice(0, 48); }
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatKb(bytes) {
    const b = Math.max(0, Number(bytes || 0));
    if (b >= 1024) return `${(b / 1024).toFixed(1)} kB`;
    return `${b} B`;
  }

  function openLeftWebPanel() {
    if (typeof global.innerWidth === 'number' && global.innerWidth <= 640) return;
    const pl = el('panel-left');
    if (pl && !pl.classList.contains('open')) {
      pl.classList.add('open');
    }
    const tabBtn = typeof document !== 'undefined' ? document.querySelector('[data-left-tab="research"]') : null;
    if (tabBtn && !tabBtn.classList.contains('active')) {
      tabBtn.click();
    }
  }

  function syncChromeButtons() {
    const backBtn = el('browser-back-btn');
    const fwdBtn = el('browser-fwd-btn');
    const relBtn = el('browser-reload-btn');
    if (backBtn) backBtn.disabled = navState.historyIndex <= 0;
    if (fwdBtn) fwdBtn.disabled = navState.historyIndex < 0 || navState.historyIndex >= navState.history.length - 1;
    if (relBtn) relBtn.disabled = !navState.currentPage;
    const omnibar = el('browser-omnibar-input');
    if (omnibar && navState.currentPage && document.activeElement !== omnibar) {
      omnibar.value = navState.currentPage.url || '';
    }
  }

  function renderInspectorViewport() {
    const insp = el('web-live-inspector');
    const urlEl = el('web-inspector-url');
    const titleEl = el('web-inspector-title');
    const headEl = el('web-inspector-headings');
    const bodyEl = el('web-inspector-body');
    const linksEl = el('web-inspector-links');
    const pctEl = el('browser-scroll-pct');
    const page = navState.currentPage;

    if (!insp || !page) return;
    insp.classList.remove('hidden');
    if (urlEl) urlEl.textContent = page.url || '';
    if (titleEl) titleEl.textContent = page.title || page.domain || 'Live Webpage';

    if (headEl) {
      headEl.innerHTML = '';
      const heads = Array.isArray(page.headings) ? page.headings.slice(0, 6) : [];
      if (heads.length) {
        heads.forEach((h) => {
          const pill = document.createElement('span');
          pill.className = 'web-heading-pill';
          pill.textContent = h;
          headEl.appendChild(pill);
        });
        headEl.classList.remove('hidden');
      } else {
        headEl.classList.add('hidden');
      }
    }

    const total = String(page.text || '').length;
    const start = Math.max(0, Math.min(navState.scrollOffset, Math.max(0, total - 1)));
    const slice = String(page.text || '').slice(start, start + PAGE_WINDOW_CHARS);
    const pct = total <= PAGE_WINDOW_CHARS
      ? 100
      : Math.min(100, Math.round(((start + slice.length) / Math.max(1, total)) * 100));
    if (pctEl) pctEl.textContent = `${pct}%`;

    if (bodyEl) {
      const fq = String(navState.findQuery || '').trim();
      if (fq) {
        const safe = escapeHtml(slice);
        const rx = new RegExp(`(${fq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        bodyEl.innerHTML = safe.replace(rx, '<mark class="web-find-hit">$1</mark>');
      } else {
        bodyEl.textContent = slice;
      }
      bodyEl.scrollTop = 0;
    }

    if (linksEl) {
      linksEl.innerHTML = '';
      const links = Array.isArray(page.links) ? page.links.slice(0, 14) : [];
      if (links.length) {
        links.forEach((lk) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'web-link-pill';
          btn.title = lk.url;
          btn.innerHTML = `<span class="web-link-id">[${lk.id}]</span> ${escapeHtml(String(lk.text || lk.url).slice(0, 44))}`;
          btn.addEventListener('click', () => {
            click(String(lk.id));
          });
          linksEl.appendChild(btn);
        });
        linksEl.classList.remove('hidden');
      } else {
        linksEl.classList.add('hidden');
      }
    }

    const highway = hw();
    if (highway && typeof highway.showBrowserPage === 'function') {
      highway.showBrowserPage({
        url: page.url,
        domain: page.domain,
        title: page.title,
        headings: page.headings || [],
        links: page.links || [],
        text: page.text || '',
        scrollPct: pct,
        bytes: page.bytes || total,
      });
    }
    syncChromeButtons();
  }

  function buildPageSnapshotText(page) {
    const total = String(page.text || '').length;
    const start = Math.max(0, Math.min(navState.scrollOffset, Math.max(0, total - 1)));
    const end = Math.min(total, start + PAGE_WINDOW_CHARS);
    const pct = total <= PAGE_WINDOW_CHARS ? 100 : Math.round((end / Math.max(1, total)) * 100);
    const heads = (page.headings || []).slice(0, 6).map((h) => `  • ${h}`).join('\n');
    const links = (page.links || []).slice(0, 12).map((l) => `  [${l.id}] ${l.text} (${hostnameOf(l.url)})`).join('\n');
    const view = String(page.text || '').slice(start, end);
    return [
      `URL: ${page.url}`,
      `Title: ${page.title}`,
      heads ? `Headings:\n${heads}` : '',
      `Viewport: chars ${start}–${end} of ${total} (${pct}%)`,
      '',
      view,
      links ? `\nClickable Links (use web_click with [id] or text):\n${links}` : '',
    ].filter(Boolean).join('\n');
  }

  async function search(query, mode = 'web') {
    const q = String(query || '').trim();
    if (!q) return { ok: false, query: '', results: [], channels: [], summary: 'Empty search query.' };
    openLeftWebPanel();
    const highway = hw();
    const K = know();
    if (!K || typeof K.search !== 'function') {
      return { ok: false, query: q, results: [], channels: [], summary: 'Knowledge engine unavailable.' };
    }
    const omnibar = el('browser-omnibar-input');
    if (omnibar) omnibar.value = `search://${q}`;
    const rq = el('research-query');
    if (rq) rq.value = q;

    const t0 = Date.now();
    if (highway) {
      if (typeof highway.startSearch === 'function') highway.startSearch(q, mode);
      if (typeof highway.pushTelemetry === 'function') {
        highway.pushTelemetry('Get:1', `live://search?q=${q.slice(0, 32)}`, `fan-out (${mode})`, 'get');
      }
      if (typeof highway.setProgress === 'function') highway.setProgress(24, 'Probing live channels…');
    }

    const res = await K.search(q, mode);
    const elapsed = Date.now() - t0;
    navState.lastSearchResults = (res.results || []).map((r, idx) => ({ ...r, id: idx + 1 }));
    logAction('search', `${q} (${navState.lastSearchResults.length} hits · ${elapsed}ms)`);

    if (highway) {
      if (typeof highway.renderSearchTelemetry === 'function') {
        highway.renderSearchTelemetry(res, elapsed);
      }
      if (typeof highway.updateFromSearch === 'function') {
        highway.updateFromSearch(res);
      }
    }

    const summary = navState.lastSearchResults.slice(0, 6)
      .map((r) => `[${r.id}] [${r.source || 'Live Web'}] ${r.title} (${hostnameOf(r.url)})\n${r.snippet || ''}`)
      .join('\n\n');
    return {
      ok: true,
      query: q,
      mode,
      elapsedMs: elapsed,
      results: navState.lastSearchResults,
      channels: res.channels || [],
      cached: Boolean(res.cached),
      digest: res.digest || '',
      summary: summary || 'No live results returned.',
    };
  }

  async function navigate(rawUrl, opts) {
    const pushHist = !(opts && opts.skipHistory);
    const normalized = normalizeInputUrl(rawUrl);
    if (!normalized) {
      return { ok: false, url: rawUrl, error: 'Invalid URL. Provide an http:// or https:// address.' };
    }
    openLeftWebPanel();
    const highway = hw();
    const K = know();
    const domain = hostnameOf(normalized);
    const omnibar = el('browser-omnibar-input');
    if (omnibar) omnibar.value = normalized;

    const t0 = Date.now();
    if (highway) {
      if (typeof highway.pushTelemetry === 'function') {
        highway.pushTelemetry('Nav:', normalized.slice(0, 58), 'SSRF-SAFE · fetching DOM', 'nav');
      }
      if (typeof highway.setProgress === 'function') highway.setProgress(38, `GET ${domain}…`);
    }

    if (!K || typeof K.fetchPage !== 'function') {
      return { ok: false, url: normalized, error: 'Fetch engine unavailable.' };
    }

    const d = await K.fetchPage(normalized);
    const elapsed = Date.now() - t0;
    if (!d || !d.ok) {
      const errMsg = (d && d.error) || 'Failed to fetch page.';
      logAction('error', `${domain}: ${errMsg}`);
      if (highway) {
        if (typeof highway.pushTelemetry === 'function') {
          highway.pushTelemetry('Ign:', domain, `${errMsg.slice(0, 48)} · ${elapsed}ms`, 'ign');
        }
        if (typeof highway.setProgress === 'function') highway.setProgress(100, `blocked/failed · ${elapsed}ms`);
      }
      if (omnibar && navState.currentPage) omnibar.value = navState.currentPage.url || '';
      return { ok: false, url: normalized, error: errMsg };
    }

    const page = {
      url: d.url || normalized,
      domain: d.domain || domain,
      title: d.title || domain,
      headings: Array.isArray(d.headings) ? d.headings : [],
      links: Array.isArray(d.links) ? d.links : [],
      text: String(d.text || ''),
      totalChars: Number(d.totalChars || String(d.text || '').length),
      bytes: Number(d.bytes || String(d.text || '').length),
      fetchedAt: Date.now(),
    };

    navState.currentPage = page;
    navState.scrollOffset = 0;
    navState.findQuery = '';
    const findInp = el('browser-find-input');
    if (findInp) findInp.value = '';

    if (pushHist) {
      if (navState.historyIndex < navState.history.length - 1) {
        navState.history = navState.history.slice(0, navState.historyIndex + 1);
      }
      navState.history.push(page.url);
      if (navState.history.length > 30) navState.history.shift();
      navState.historyIndex = navState.history.length - 1;
    }

    logAction('navigate', `${page.domain} (${page.links.length} links · ${elapsed}ms)`);
    renderInspectorViewport();

    if (highway) {
      if (typeof highway.pushTelemetry === 'function') {
        highway.pushTelemetry(
          'Hit:',
          page.domain,
          `200 OK · ${elapsed}ms · ${formatKb(page.bytes)} · ${page.links.length} links · ${page.headings.length} h`,
          'hit'
        );
      }
      if (typeof highway.setProgress === 'function') {
        highway.setProgress(100, `Loaded ${page.domain} · ${formatKb(page.bytes)} in ${elapsed}ms`);
      }
    }

    return {
      ok: true,
      page,
      elapsedMs: elapsed,
      snapshot: buildPageSnapshotText(page),
    };
  }

  async function click(target) {
    const raw = String(target || '').trim();
    if (!raw) return { ok: false, error: 'Specify a link number (e.g. 1) or link text to click.' };
    const pool = (navState.currentPage && Array.isArray(navState.currentPage.links) && navState.currentPage.links.length)
      ? navState.currentPage.links
      : navState.lastSearchResults.map((r, i) => ({ id: i + 1, text: r.title || r.url, url: r.url }));
    if (!pool.length) return { ok: false, error: 'No clickable links available yet — run web_search or web_navigate first.' };

    let matched = null;
    const numM = raw.match(/^\[?(\d+)\]?$/);
    if (numM) {
      const idx = parseInt(numM[1], 10);
      matched = pool.find((l) => l.id === idx) || pool[idx - 1] || null;
    }
    if (!matched) {
      const qLow = raw.toLowerCase();
      matched = pool.find((l) => String(l.text || '').toLowerCase().includes(qLow) || String(l.url || '').toLowerCase().includes(qLow)) || null;
    }
    if (!matched) {
      return { ok: false, error: `No link matched "${raw}". Available: ${pool.slice(0, 6).map((l) => `[${l.id}] ${l.text}`).join(', ')}` };
    }

    const highway = hw();
    if (highway) {
      if (typeof highway.animateClick === 'function') highway.animateClick(matched.text || matched.url, matched.id);
      if (typeof highway.pushTelemetry === 'function') {
        highway.pushTelemetry('Click:', `[${matched.id}] ${String(matched.text || '').slice(0, 34)}`, `→ ${hostnameOf(matched.url)}`, 'click');
      }
    }
    logAction('click', `[${matched.id}] ${matched.text}`);
    return navigate(matched.url);
  }

  function scroll(direction = 'down') {
    const page = navState.currentPage;
    if (!page) return { ok: false, error: 'No webpage loaded yet — use web_navigate first.' };
    const total = String(page.text || '').length;
    const maxOffset = Math.max(0, total - PAGE_WINDOW_CHARS);
    const dir = String(direction || 'down').trim().toLowerCase();
    let next = navState.scrollOffset;
    if (dir === 'top' || dir === 'home') next = 0;
    else if (dir === 'bottom' || dir === 'end') next = maxOffset;
    else if (dir === 'up') next = Math.max(0, navState.scrollOffset - SCROLL_STEP_CHARS);
    else if (/^\d+$/.test(dir)) next = Math.max(0, Math.min(maxOffset, parseInt(dir, 10)));
    else next = Math.min(maxOffset, navState.scrollOffset + SCROLL_STEP_CHARS);

    navState.scrollOffset = next;
    renderInspectorViewport();
    const end = Math.min(total, next + PAGE_WINDOW_CHARS);
    const pct = total <= PAGE_WINDOW_CHARS ? 100 : Math.round((end / Math.max(1, total)) * 100);
    const highway = hw();
    if (highway) {
      if (typeof highway.animateScroll === 'function') highway.animateScroll(pct);
      if (typeof highway.pushTelemetry === 'function') {
        highway.pushTelemetry('Scroll:', page.domain, `${pct}% (${next}–${end} / ${total} chars)`, 'nav');
      }
    }
    logAction('scroll', `${page.domain} → ${pct}%`);
    return {
      ok: true,
      scrollOffset: next,
      scrollPct: pct,
      snapshot: buildPageSnapshotText(page),
    };
  }

  function find(keyword) {
    const page = navState.currentPage;
    const q = String(keyword || '').trim();
    if (!page) return { ok: false, error: 'No webpage loaded yet — use web_navigate first.' };
    navState.findQuery = q;
    const findInp = el('browser-find-input');
    if (findInp && findInp.value !== q) findInp.value = q;
    if (!q) {
      renderInspectorViewport();
      return { ok: true, count: 0, matches: [], snapshot: buildPageSnapshotText(page) };
    }

    const low = String(page.text || '').toLowerCase();
    const qLow = q.toLowerCase();
    const matches = [];
    let pos = 0;
    let firstHit = -1;
    while (pos < low.length && matches.length < 5) {
      const idx = low.indexOf(qLow, pos);
      if (idx === -1) break;
      if (firstHit === -1) firstHit = idx;
      const start = Math.max(0, idx - 60);
      const end = Math.min(page.text.length, idx + q.length + 100);
      matches.push(page.text.slice(start, end).replace(/\s+/g, ' ').trim());
      pos = idx + Math.max(1, q.length);
    }
    if (firstHit >= 0) {
      navState.scrollOffset = Math.max(0, firstHit - 160);
    }
    const linkMatches = (page.links || []).filter((l) => String(l.text || '').toLowerCase().includes(qLow)).slice(0, 5);
    renderInspectorViewport();

    const highway = hw();
    if (highway) {
      if (typeof highway.animateFind === 'function') highway.animateFind(q, matches.length);
      if (typeof highway.pushTelemetry === 'function') {
        highway.pushTelemetry('Find:', `"${q.slice(0, 26)}"`, `${matches.length} excerpt(s) · ${linkMatches.length} link(s)`, matches.length ? 'hit' : 'ign');
      }
    }
    logAction('find', `"${q}" → ${matches.length} hits`);
    return {
      ok: true,
      query: q,
      count: matches.length,
      matches,
      linkMatches,
    };
  }

  function back() {
    if (navState.historyIndex <= 0) return { ok: false, error: 'Already at start of browser history.' };
    navState.historyIndex -= 1;
    return navigate(navState.history[navState.historyIndex], { skipHistory: true });
  }

  function forward() {
    if (navState.historyIndex < 0 || navState.historyIndex >= navState.history.length - 1) {
      return { ok: false, error: 'Already at end of browser history.' };
    }
    navState.historyIndex += 1;
    return navigate(navState.history[navState.historyIndex], { skipHistory: true });
  }

  function reload() {
    if (!navState.currentPage) return { ok: false, error: 'No active page to reload.' };
    return navigate(navState.currentPage.url, { skipHistory: true });
  }

  function bindUi() {
    if (navState.uiBound) return;
    navState.uiBound = true;

    const backBtn = el('browser-back-btn');
    if (backBtn) backBtn.addEventListener('click', () => back());
    const fwdBtn = el('browser-fwd-btn');
    if (fwdBtn) fwdBtn.addEventListener('click', () => forward());
    const relBtn = el('browser-reload-btn');
    if (relBtn) relBtn.addEventListener('click', () => reload());

    const omnibarForm = el('browser-omnibar-form');
    if (omnibarForm) {
      omnibarForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = (el('browser-omnibar-input')?.value || '').trim();
        if (!val) return;
        const asUrl = normalizeInputUrl(val);
        if (asUrl) navigate(asUrl);
        else search(val, 'web');
      });
    }

    const upBtn = el('browser-scroll-up-btn');
    if (upBtn) upBtn.addEventListener('click', () => scroll('up'));
    const dnBtn = el('browser-scroll-down-btn');
    if (dnBtn) dnBtn.addEventListener('click', () => scroll('down'));

    const findInp = el('browser-find-input');
    if (findInp) {
      findInp.addEventListener('input', () => {
        if (navState.currentPage) find(findInp.value);
      });
    }

    const sendBtn = el('browser-send-chat-btn');
    if (sendBtn) {
      sendBtn.addEventListener('click', () => {
        if (!navState.currentPage) return;
        const p = navState.currentPage;
        const content = buildPageSnapshotText(p);
        if (typeof global.ConstructUAddContext === 'function') {
          global.ConstructUAddContext({ kind: 'web', label: `Page: ${p.domain}`, content });
        } else {
          const inp = el('chat-input');
          if (inp) { inp.value = `Summarize this page (${p.url}):\n${p.text.slice(0, 1400)}`; inp.focus(); }
        }
        if (global.ConstructUToast) global.ConstructUToast(`Attached ${p.domain} to chat`, 'ok');
      });
    }

    syncChromeButtons();
  }

  function init() {
    bindUi();
    const highway = hw();
    if (highway && typeof highway.init === 'function') highway.init();
  }

  global.ConstructUWebNavigator = {
    VERSION: '1.0.0',
    init,
    search,
    navigate,
    click,
    scroll,
    find,
    back,
    forward,
    reload,
    getState: () => ({
      url: navState.currentPage ? navState.currentPage.url : '',
      domain: navState.currentPage ? navState.currentPage.domain : '',
      title: navState.currentPage ? navState.currentPage.title : '',
      historyLen: navState.history.length,
      historyIndex: navState.historyIndex,
      linksCount: navState.currentPage ? navState.currentPage.links.length : 0,
      headingsCount: navState.currentPage ? navState.currentPage.headings.length : 0,
      scrollOffset: navState.scrollOffset,
      totalChars: navState.currentPage ? navState.currentPage.totalChars : 0,
      findQuery: navState.findQuery,
      actionLog: navState.actionLog.slice(0, 12),
    }),
  };
})(typeof window !== 'undefined' ? window : globalThis);
