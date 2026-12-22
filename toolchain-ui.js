/* Construct U — Top-5 Priority & Permission-Gated On-Demand Toolchain UI (v1.20.0) */
(function (global) {
  'use strict';

  const BRIDGE = 'http://127.0.0.1:8766';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function ensureCard() {
    const existing = document.getElementById('cu-tc-card');
    if (existing) return existing;
    const anchor = document.getElementById('or-lsp-card');
    if (!anchor || !anchor.parentElement) return null;
    const card = document.createElement('div');
    card.id = 'cu-tc-card';
    card.className = 'or-card cu-tc-card';
    card.innerHTML = `
      <div class="or-card-head">
        <span class="or-accent-cyan">Top-5 Priority &amp; On-Demand Toolchains</span>
        <button type="button" class="text-btn" id="cu-tc-refresh">Refresh</button>
      </div>
      <div class="or-muted small">Nothing downloads without your explicit approval. Top 5 install scripts: <code>scripts/setup-top5.ps1</code> / <code>.sh</code>.</div>
      <div id="cu-tc-body" class="or-list"></div>
      <pre class="fe-code hidden" id="cu-tc-log"></pre>`;
    anchor.parentElement.insertBefore(card, anchor);
    card.querySelector('#cu-tc-refresh').addEventListener('click', loadAndRender);
    return card;
  }

  function renderRow(it) {
    return `
      <div class="cu-tc-row ${it.installed ? 'ok' : ''}">
        <div class="cu-tc-main">
          <strong>${esc(it.name)}</strong>
          <small class="or-muted">${esc(it.sizeHint)} · ${esc(it.installed ? (it.path || 'Installed') : it.command)}</small>
        </div>
        ${it.installed
          ? '<span class="or-pill std">Installed</span>'
          : `<button type="button" class="pill-btn small primary" data-tc-install="${esc(it.id)}">Install…</button>`}
      </div>`;
  }

  async function loadAndRender() {
    const card = ensureCard();
    if (!card) return;
    const body = card.querySelector('#cu-tc-body');
    const log = card.querySelector('#cu-tc-log');
    body.innerHTML = '<div class="or-muted small">Checking local toolchains via :8766...</div>';
    try {
      const r = await fetch(`${BRIDGE}/toolchain/catalog`);
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || 'Catalog failed');
      const top5 = data.top5 || [];
      const rest = (data.items || []).filter((x) => x.tier !== 'top5');
      body.innerHTML = `
        <div class="or-muted small" style="font-weight:700;margin-top:2px;">Top 5 Priority Languages (${top5.filter((x) => x.installed).length}/5 ready)</div>
        ${top5.map(renderRow).join('')}
        <details class="cu-tc-more">
          <summary class="or-muted small" style="cursor:pointer;padding:4px 0;">More Languages &amp; Tools — Download on Approval (${rest.length})</summary>
          <div class="or-list" style="margin-top:6px;">${rest.map(renderRow).join('')}</div>
        </details>`;
      body.querySelectorAll('[data-tc-install]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = (data.items || []).find((x) => x.id === btn.dataset.tcInstall);
          if (!item) return;
          const ok = global.confirm(
            `Approve Download & Install?\n\n` +
            `Tool: ${item.name}\n` +
            `Estimated size: ${item.sizeHint}\n` +
            `Source: ${item.source}\n` +
            `Command: ${item.command}\n\n` +
            `Click OK to approve, or Cancel to skip.`
          );
          if (!ok) return;
          btn.disabled = true;
          btn.textContent = 'Installing…';
          log.classList.remove('hidden');
          log.textContent = `Running approved install: ${item.command}\nPlease wait (up to 180s)...`;
          try {
            const resp = await fetch(`${BRIDGE}/toolchain/install`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: item.id, approved: true }),
            });
            const out = await resp.json();
            log.textContent = JSON.stringify(out, null, 2).slice(0, 3600);
          } catch (err) {
            log.textContent = `Install request failed: ${err.message}`;
          } finally {
            await loadAndRender();
          }
        });
      });
    } catch (err) {
      body.innerHTML = `<div class="or-muted small">Bridge offline (<code>python server_bridge.py</code>). Error: ${esc(err.message)}</div>`;
    }
  }

  function init() {
    ensureCard();
    loadAndRender();
    document.querySelectorAll('[data-or-tab="deps"]').forEach((b) => b.addEventListener('click', loadAndRender));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.ConstructUToolchainUI = { VERSION: '1.20.0', refresh: loadAndRender };
})(window);
