/* Construct U — Right-Panel Auto-Update Icon & Approval-Gated Update Center (v1.21.0) */
(function (global) {
  'use strict';

  const BRIDGE = 'http://127.0.0.1:8766';
  let modal = null;
  let btn = null;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function ensureButton() {
    if (btn) return btn;
    const actions = document.querySelector('#panel-right .ide-actions');
    if (!actions) return null;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'or-update-btn';
    btn.className = 'icon-btn cu-upd-btn';
    btn.title = 'Check for Construct U & language updates';
    btn.setAttribute('aria-label', 'Check for updates');
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg><span class="cu-upd-dot hidden" id="cu-upd-dot"></span>`;
    btn.addEventListener('click', () => openModal(false));
    actions.insertBefore(btn, actions.firstChild);
    return btn;
  }

  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'cu-upd-modal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Construct U Update Center');
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h2>Update Center</h2>
          <button type="button" class="icon-btn" id="cu-upd-close" title="Close">&times;</button>
        </div>
        <div class="modal-body">
          <div class="or-card-head">
            <span class="or-muted small" id="cu-upd-summary">Checking Construct U &amp; installed languages...</span>
            <button type="button" class="pill-btn small primary" id="cu-upd-check">Check Now</button>
          </div>
          <div class="or-list" id="cu-upd-list"></div>
          <pre class="fe-code hidden" id="cu-upd-log"></pre>
          <div class="or-muted small">Updates never overwrite dirty local files and always ask explicit approval before running.</div>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#cu-upd-close').addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });
    modal.querySelector('#cu-upd-check').addEventListener('click', () => runCheck(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) modal.classList.add('hidden'); });
    return modal;
  }

  function setDot(count) {
    const dot = document.getElementById('cu-upd-dot');
    if (dot) dot.classList.toggle('hidden', !count);
    if (btn) btn.title = count ? `${count} update(s) available — click to review` : 'Construct U & languages up to date (click to check)';
  }

  async function runCheck(fast) {
    ensureModal();
    const listEl = modal.querySelector('#cu-upd-list');
    const sumEl = modal.querySelector('#cu-upd-summary');
    const logEl = modal.querySelector('#cu-upd-log');
    if (sumEl) sumEl.textContent = fast ? 'Running fast check...' : 'Checking remote versions (git, rustup, npm)...';
    try {
      const data = await (await fetch(`${BRIDGE}/updates/check?fast=${fast ? '1' : '0'}`)).json();
      if (!data.ok) throw new Error(data.error || 'Update check failed');
      setDot(data.updatesAvailable || 0);
      if (sumEl) sumEl.textContent = data.updatesAvailable ? `${data.updatesAvailable} update(s) available` : 'All checked targets look up to date';
      if (listEl) {
        listEl.innerHTML = (data.items || []).map((it) => `
          <div class="cu-tc-row ${it.hasUpdate ? 'upd' : (it.installed ? 'ok' : '')}">
            <div class="cu-tc-main">
              <strong>${esc(it.name)} ${it.current ? `<small class="or-muted">(${esc(it.current)})</small>` : ''}</strong>
              <small class="or-muted">${esc(it.note || '')}</small>
            </div>
            ${it.hasUpdate && it.id !== 'cpp'
              ? `<button type="button" class="pill-btn small primary" data-upd-apply="${esc(it.id)}">Update…</button>`
              : `<span class="or-pill ${it.installed ? 'std' : 'miss'}">${it.installed ? 'OK' : 'Missing'}</span>`}
          </div>`).join('');
        listEl.querySelectorAll('[data-upd-apply]').forEach((b) => {
          b.addEventListener('click', async () => {
            const item = (data.items || []).find((x) => x.id === b.dataset.updApply);
            if (!item) return;
            if (!global.confirm(`Approve Update?\n\nTarget: ${item.name}\nCommand: ${item.command}`)) return;
            b.disabled = true; b.textContent = 'Updating…';
            logEl.classList.remove('hidden');
            logEl.textContent = `Running: ${item.command}...`;
            try {
              const res = await (await fetch(`${BRIDGE}/updates/apply`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: item.id, approved: true }),
              })).json();
              logEl.textContent = JSON.stringify(res, null, 2).slice(0, 3200);
            } catch (err) { logEl.textContent = `Update failed: ${err.message}`; }
            runCheck(false);
          });
        });
      }
    } catch (err) {
      if (sumEl) sumEl.textContent = `Bridge offline (${err.message})`;
      if (listEl) listEl.innerHTML = `<div class="or-muted small">Start <code>python server_bridge.py</code> to check &amp; apply updates.</div>`;
    }
  }

  function openModal(fast) {
    ensureModal();
    modal.classList.remove('hidden');
    runCheck(Boolean(fast));
  }

  function init() {
    ensureButton();
    // Silent lightweight check on load to illuminate badge only if updates exist
    fetch(`${BRIDGE}/updates/check?fast=1`).then((r) => r.json()).then((d) => { if (d && d.ok) setDot(d.updatesAvailable || 0); }).catch(() => {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  global.ConstructUUpdater = { VERSION: '1.21.0', open: () => openModal(false), check: () => runCheck(false) };
})(window);
