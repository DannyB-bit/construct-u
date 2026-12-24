/* Construct U — Live API Data Highway Visualizer & Computer-Use Web Inspector (v1.28.9) */
(function (global) {
  'use strict';

  const LANES = [
    { id: 'espn', name: 'ESPN Live', match: /espn/i, color: '#10b981' },
    { id: 'news', name: 'Live News', match: /news|weather/i, color: '#0ea5e9' },
    { id: 'mkt',  name: 'Markets',   match: /market/i, color: '#f59e0b' },
    { id: 'wiki', name: 'Wikipedia', match: /wiki/i, color: '#a855f7' },
    { id: 'gh',   name: 'GitHub',    match: /github|stack|mdn|crate|npm/i, color: '#f43f5e' },
    { id: 'oa',   name: 'OpenAlex',  match: /openalex|hacker|ddg|duck/i, color: '#22d3ee' },
  ];

  let canvas = null;
  let ctx = null;
  let pillEl = null;
  let tickerEl = null;
  let inspEl = null;
  let inspUrlEl = null;
  let inspTitleEl = null;
  let inspBodyEl = null;

  let rafId = null;
  let lastTs = 0;
  let simTime = 0;
  let state = {
    active: false,
    query: 'Ready — search to light up the highway',
    mode: 'idle', // idle | searching | fused | fetch
    channels: {},
    topHit: '',
    totalHits: 0,
    packets: [],
  };

  function seedPackets(intensity) {
    state.packets = [];
    LANES.forEach((lane, idx) => {
      const ch = state.channels[lane.id];
      const live = state.mode === 'searching' || (ch && ch.count > 0);
      const count = live ? (intensity || 2) : 1;
      for (let i = 0; i < count; i++) {
        state.packets.push({
          lane: idx,
          t: (i / count + idx * 0.17) % 1,
          speed: live ? (0.48 + (idx % 3) * 0.11) : (0.14 + (idx % 2) * 0.04),
          bright: live,
        });
      }
    });
  }

  function palette() {
    const theme = document.documentElement.getAttribute('data-theme') || 'grey';
    if (theme === 'white') {
      return {
        bg0: '#f8fafc', bg1: '#eef2f7', grid: 'rgba(15,23,42,0.06)',
        text: '#0f172a', muted: '#475569', coreBg: '#ffffff', coreRing: '#0284c7',
        laneIdle: 'rgba(15,23,42,0.14)', hudBg: 'rgba(255,255,255,0.9)', hudBorder: 'rgba(15,23,42,0.12)',
      };
    }
    if (theme === 'color') {
      return {
        bg0: '#04060d', bg1: '#0a0f1f', grid: 'rgba(12,199,230,0.09)',
        text: '#f8fafc', muted: '#94a3b8', coreBg: '#091020', coreRing: '#0cc7e6',
        laneIdle: 'rgba(148,163,184,0.18)', hudBg: 'rgba(6,10,20,0.88)', hudBorder: 'rgba(12,199,230,0.32)',
      };
    }
    return {
      bg0: '#0b0d12', bg1: '#12161f', grid: 'rgba(255,255,255,0.05)',
      text: '#f1f5f9', muted: '#94a3b8', coreBg: '#0f172a', coreRing: '#0ea5e9',
      laneIdle: 'rgba(148,163,184,0.18)', hudBg: 'rgba(15,23,42,0.86)', hudBorder: 'rgba(148,163,184,0.2)',
    };
  }

  function bezierPoint(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t, uu = u * u;
    const uuu = uu * u, ttt = tt * t;
    return {
      x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    };
  }

  function draw() {
    if (!canvas || !ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const pal = palette();

    // Background gradient + faint telemetry grid
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, pal.bg0);
    bg.addColorStop(1, pal.bg1);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    for (let x = 24; x < W; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H - 28); ctx.stroke();
    }
    for (let y = 24; y < H - 28; y += 24) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    const core = { x: W - 46, y: (H - 28) / 2 + 2 };
    const topY = 18;
    const botY = H - 44;
    const stepY = (botY - topY) / (LANES.length - 1);

    // Draw fiber-optic Bezier lanes & left source nodes
    LANES.forEach((lane, i) => {
      const y = topY + i * stepY;
      const p0 = { x: 84, y };
      const p1 = { x: 162, y };
      const p2 = { x: core.x - 74, y: core.y };
      const p3 = { x: core.x - 20, y: core.y };
      const ch = state.channels[lane.id];
      const hasHits = !!(ch && ch.count > 0);
      const activeLane = state.mode === 'searching' || hasHits;

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
      ctx.strokeStyle = activeLane ? lane.color : pal.laneIdle;
      ctx.globalAlpha = activeLane ? 0.55 : 0.7;
      ctx.lineWidth = hasHits ? 2.4 : (activeLane ? 1.8 : 1.1);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Left node label + latency dot
      ctx.fillStyle = activeLane ? lane.color : pal.muted;
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, hasHits ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = (hasHits ? '700 ' : '500 ') + '10px -apple-system, Inter, sans-serif';
      ctx.fillStyle = hasHits ? pal.text : pal.muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(lane.name, p0.x - 8, p0.y);

      // Tiny ms / hit tag on active lanes
      if (ch && ch.ok && ch.count > 0) {
        ctx.font = '600 8.5px "JetBrains Mono", monospace';
        ctx.fillStyle = lane.color;
        ctx.textAlign = 'left';
        ctx.fillText(`${ch.count}·${ch.ms}ms`, p0.x + 8, p0.y - 7);
      }
    });

    // Animated luminous data packets + comet trails
    for (const pkt of state.packets) {
      const lane = LANES[pkt.lane];
      if (!lane) continue;
      const y = topY + pkt.lane * stepY;
      const p0 = { x: 84, y };
      const p1 = { x: 162, y };
      const p2 = { x: core.x - 74, y: core.y };
      const p3 = { x: core.x - 20, y: core.y };

      // Trail segments
      const trailSteps = pkt.bright ? 5 : 2;
      for (let s = trailSteps; s >= 1; s--) {
        const tt = pkt.t - s * 0.025;
        if (tt < 0) continue;
        const pt = bezierPoint(p0, p1, p2, p3, tt);
        ctx.fillStyle = lane.color;
        ctx.globalAlpha = (pkt.bright ? 0.55 : 0.22) * (1 - s / (trailSteps + 1));
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pkt.bright ? 3.2 - s * 0.4 : 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      // Head spark
      const head = bezierPoint(p0, p1, p2, p3, pkt.t);
      ctx.globalAlpha = pkt.bright ? 1 : 0.45;
      ctx.fillStyle = pkt.bright ? '#ffffff' : lane.color;
      ctx.beginPath();
      ctx.arc(head.x, head.y, pkt.bright ? 3.3 : 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Pulsing right-hand RRF k=60 Fusion Core
    const pulse = 0.5 + 0.5 * Math.sin(simTime * (state.mode === 'searching' ? 8 : 3.2));
    const outerR = 23 + pulse * (state.mode === 'idle' ? 2 : 5);
    ctx.strokeStyle = state.mode === 'fetch' ? '#10b981' : pal.coreRing;
    ctx.globalAlpha = 0.28 + pulse * 0.35;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(core.x, core.y, outerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = pal.coreBg;
    ctx.strokeStyle = state.mode === 'fetch' ? '#10b981' : pal.coreRing;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(core.x, core.y, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.text;
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.mode === 'fetch' ? 'READ' : 'RRF', core.x, core.y - 4);
    ctx.fillStyle = state.mode === 'fetch' ? '#10b981' : pal.coreRing;
    ctx.font = '600 7.5px "JetBrains Mono", monospace';
    ctx.fillText(state.mode === 'fetch' ? 'PAGE' : (state.totalHits > 0 ? `${state.totalHits} HIT` : 'k=60'), core.x, core.y + 6);

    // Bottom HUD ticker bar
    const hudY = H - 24;
    ctx.fillStyle = pal.hudBg;
    ctx.fillRect(0, hudY, W, 24);
    ctx.strokeStyle = pal.hudBorder;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, hudY); ctx.lineTo(W, hudY); ctx.stroke();

    const dotColor = state.mode === 'searching' ? '#0ea5e9' : (state.mode === 'fused' || state.mode === 'fetch' ? '#10b981' : '#64748b');
    ctx.fillStyle = dotColor;
    ctx.beginPath(); ctx.arc(10, hudY + 12, 3, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = pal.text;
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = state.topHit || state.query || 'API Highway Ready';
    ctx.fillText(label.length > 44 ? label.slice(0, 43) + '…' : label, 18, hudY + 12);
  }

  function advance(dtSec) {
    simTime += dtSec;
    for (const pkt of state.packets) {
      pkt.t += pkt.speed * dtSec;
      if (pkt.t >= 1) pkt.t -= 1;
    }
    draw();
  }

  function isVisible() {
    const panel = document.getElementById('panel-left');
    const tab = document.getElementById('left-tab-research');
    return !!(panel && panel.classList.contains('open') && tab && tab.classList.contains('active'));
  }

  function tick(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.08, Math.max(0.008, (ts - lastTs) / 1000));
    lastTs = ts;
    if (isVisible()) {
      advance(dt);
    }
    rafId = global.requestAnimationFrame(tick);
  }

  function startSearch(query, mode) {
    state.mode = 'searching';
    state.query = `FAN-OUT · ${String(query || '').trim()}`;
    state.topHit = '';
    state.totalHits = 0;
    state.channels = {};
    seedPackets(3);
    if (pillEl) { pillEl.textContent = 'LIVE STREAM'; pillEl.classList.add('active'); }
    if (tickerEl) tickerEl.textContent = `Fanning out (${mode || 'web'}) across ESPN, News, Markets & Web…`;
    draw();
  }

  function updateFromSearch(payload) {
    if (!payload || typeof payload !== 'object') return;
    const chMap = {};
    for (const c of (payload.channels || [])) {
      const lane = LANES.find((l) => l.match.test(c.name || ''));
      if (!lane) continue;
      if (!chMap[lane.id]) chMap[lane.id] = { ok: false, count: 0, ms: 0 };
      chMap[lane.id].ok = chMap[lane.id].ok || !!c.ok;
      chMap[lane.id].count += Number(c.count || 0);
      chMap[lane.id].ms = Math.max(chMap[lane.id].ms, Number(c.ms || 0));
    }
    state.channels = chMap;
    state.mode = 'fused';
    state.totalHits = (payload.results || []).length;
    const first = (payload.results || [])[0];
    state.topHit = first ? `#1 ${first.source || 'Web'}: ${first.title}` : `0 hits for ${payload.query || ''}`;
    seedPackets(2);
    if (pillEl) { pillEl.textContent = `${state.totalHits} FUSED`; pillEl.classList.add('active'); }
    if (tickerEl) {
      const activeNames = LANES.filter((l) => chMap[l.id] && chMap[l.id].count > 0)
        .map((l) => `${l.name} (${chMap[l.id].ms}ms)`).join(' · ');
      tickerEl.textContent = activeNames || `No live hits for "${payload.query || ''}"`;
    }
    draw();
  }

  function showFetch(url, title, text) {
    state.mode = 'fetch';
    state.topHit = `READ · ${title || url}`;
    seedPackets(2);
    if (pillEl) { pillEl.textContent = 'READING'; pillEl.classList.add('active'); }
    if (inspEl) {
      inspEl.classList.remove('hidden');
      if (inspUrlEl) inspUrlEl.textContent = String(url || '');
      if (inspTitleEl) inspTitleEl.textContent = String(title || url || 'Live Webpage');
      if (inspBodyEl) inspBodyEl.textContent = String(text || '').slice(0, 2800);
    }
    if (tickerEl) tickerEl.textContent = `Computer-use reader loaded: ${String(title || url).slice(0, 48)}`;
    draw();
  }

  function hideFetch() {
    if (inspEl) inspEl.classList.add('hidden');
    if (state.mode === 'fetch') {
      state.mode = state.totalHits > 0 ? 'fused' : 'idle';
      draw();
    }
  }

  function init() {
    canvas = document.getElementById('api-highway-canvas');
    pillEl = document.getElementById('api-highway-pill');
    tickerEl = document.getElementById('api-highway-ticker');
    inspEl = document.getElementById('web-live-inspector');
    inspUrlEl = document.getElementById('web-inspector-url');
    inspTitleEl = document.getElementById('web-inspector-title');
    inspBodyEl = document.getElementById('web-inspector-body');
    const closeBtn = document.getElementById('web-inspector-close');
    if (closeBtn) closeBtn.addEventListener('click', hideFetch);
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    seedPackets(1);
    draw();
    if (rafId === null && typeof global.requestAnimationFrame === 'function') {
      rafId = global.requestAnimationFrame(tick);
    }
  }

  global.ConstructUApiHighway = {
    VERSION: '1.0.0',
    init,
    startSearch,
    updateFromSearch,
    showFetch,
    hideFetch,
    stepFrame: (ms) => advance(Math.max(0.016, Number(ms || 120) / 1000)),
  };
})(typeof window !== 'undefined' ? window : globalThis);
