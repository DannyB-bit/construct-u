/* Construct U — FrontEnd Cult-UI Edition (v1.14.0: Dynamic Island Dock, Spotlight Bento, True 3D Spaces) */
(function (global) {
  'use strict';

  const D = () => global.ConstructUFrontEndData;
  const P = () => global.ConstructUFrontEndPortal;

  const BRAND_COLORS = {
    github: '#24292e', kaggle: '#20beff', colab: '#f9ab00', 'google-sdk': '#4285f4',
    huggingface: '#ff9d00', x: '#111827', discord: '#5865f2', website: '#0ea5e9',
  };

  const GUI_PRESETS = [
    { id: 'stock', name: 'Stock Clean', swatch: 'linear-gradient(125deg,#e2e8f0,#64748b)', mod: { enabled: false, accentA: '#00e5ff', accentB: '#ff2d6f', radius: 22, blur: 14, font: 'system', tagline: '' } },
    { id: 'oncyber', name: 'Oncyber Neon', mod: { enabled: true, accentA: '#00f2ff', accentB: '#ff2d6f', radius: 20, blur: 18, font: 'geo', tagline: 'Portal' } },
    { id: 'gold', name: 'Obsidian Gold', mod: { enabled: true, accentA: '#f5b942', accentB: '#ff7a28', radius: 14, blur: 16, font: 'inter', tagline: 'Founders' } },
    { id: 'frost', name: 'Linear Frost', mod: { enabled: true, accentA: '#60a5fa', accentB: '#a78bfa', radius: 16, blur: 24, font: 'inter', tagline: 'Studio' } },
    { id: 'vapor', name: 'Vapor Arcade', mod: { enabled: true, accentA: '#ff49c8', accentB: '#00f2ff', radius: 28, blur: 16, font: 'mono', tagline: 'ARC' } },
    { id: 'mono', name: 'Monochrome Pro', mod: { enabled: true, accentA: '#94a3b8', accentB: '#e2e8f0', radius: 10, blur: 12, font: 'mono', tagline: 'PRO' } },
  ];

  let overlay = null, activeTab = 'feed', feedFilter = 'all', composerOpen = false;
  let spaceCtrl = null, selectedObjId = null, skillFilter = '', lastA2ACard = null;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtInline(s) {
    return esc(s).replace(/`([^`]+)`/g, '<code class="cu-inline-code">$1</code>');
  }
  function safeUrl(u) {
    const s = String(u || '').trim();
    return /^(https?:\/\/|data:image\/|data:video\/|blob:)/i.test(s) ? s : '';
  }
  function fmtTime(iso) {
    try { return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (_e) { return ''; }
  }
  function sendBlueprintToIde(post) {
    const ext = (post.code || '').trim().startsWith('{') ? 'json' : 'txt';
    const fname = `${(post.title || 'blueprint').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'blueprint'}.${ext}`;
    global.dispatchEvent(new CustomEvent('construct-u-open-snippet', { detail: { filename: fname, code: post.code } }));
    close();
  }

  function bindSpotlights(root) {
    root.querySelectorAll('.cu-spot').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });
  }

  function buildShell() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'fe-overlay';
    overlay.className = 'fe-overlay hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Construct U FrontEnd Portal');
    overlay.innerHTML = `
      <div class="fe-ambient-dots" aria-hidden="true"></div>
      <header class="fe-dock-wrap">
        <div class="fe-island">
          <div class="fe-brand">
            <span class="fe-portal-dot"></span>
            <strong>FrontEnd</strong>
            <span class="fe-badge">A2A 0.2.5</span>
          </div>
          <nav class="fe-nav" role="tablist">
            <button type="button" class="fe-tab active" data-fe-tab="feed">Feed</button>
            <button type="button" class="fe-tab" data-fe-tab="profiles">Profiles</button>
            <button type="button" class="fe-tab" data-fe-tab="spaces">3D Spaces</button>
            <button type="button" class="fe-tab" data-fe-tab="blueprints">Blueprints</button>
            <button type="button" class="fe-tab" data-fe-tab="gui">GUI Studio</button>
            <button type="button" class="fe-tab" data-fe-tab="a2a">A2A Hub</button>
          </nav>
          <div class="fe-top-actions">
            <button type="button" class="fe-btn fe-btn-ghost" id="fe-export-btn" title="Export FrontEnd bundle JSON">Export</button>
            <button type="button" class="fe-btn fe-btn-exit" id="fe-close-btn" title="Exit Portal (Esc)">Exit</button>
          </div>
        </div>
      </header>
      <main class="fe-stage" id="fe-stage"></main>`;
    document.body.appendChild(overlay);
    overlay.querySelectorAll('[data-fe-tab]').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.feTab)));
    overlay.querySelector('#fe-close-btn').addEventListener('click', close);
    overlay.querySelector('#fe-export-btn').addEventListener('click', () => {
      const blob = new Blob([D().exportBundle()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'construct-u-frontend-bundle.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay && !overlay.classList.contains('hidden')) close();
    });
    return overlay;
  }

  function destroySpace() { if (spaceCtrl) { spaceCtrl.destroy(); spaceCtrl = null; } }
  function render() {
    buildShell();
    destroySpace();
    overlay.querySelectorAll('[data-fe-tab]').forEach((b) => b.classList.toggle('active', b.dataset.feTab === activeTab));
    const stage = overlay.querySelector('#fe-stage');
    if (activeTab === 'feed') renderFeed(stage);
    else if (activeTab === 'profiles') renderProfiles(stage);
    else if (activeTab === 'spaces') renderSpaces(stage);
    else if (activeTab === 'blueprints') renderBlueprints(stage);
    else if (activeTab === 'gui') renderGuiStudio(stage);
    else renderA2AHub(stage);
    bindSpotlights(stage);
  }

  function renderMedia(post) {
    const url = safeUrl(post.mediaUrl);
    if (!url) return '';
    if (post.kind === 'video') {
      const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
      if (yt) return `<div class="fe-media"><iframe src="https://www.youtube.com/embed/${esc(yt[1])}" allowfullscreen loading="lazy" title="Video"></iframe></div>`;
      return `<div class="fe-media"><video src="${esc(url)}" controls preload="metadata"></video></div>`;
    }
    return `<div class="fe-media"><img src="${esc(url)}" alt="${esc(post.title)}" loading="lazy" /></div>`;
  }

  function renderFeed(stage) {
    const st = D().getState();
    const prof = D().getActiveProfile();
    const linkedCount = (prof.connectors || []).filter((c) => c.url || c.handle).length;
    const blueprintCount = st.posts.filter((p) => p.kind === 'blueprint').length;
    const posts = st.posts.filter((p) => feedFilter === 'all' || p.kind === feedFilter || (feedFilter === 'a2a' && (p.tags || []).includes('a2a')));
    const kinds = ['all', 'blueprint', 'video', 'image', 'blog', 'news', 'status', 'a2a'];

    stage.innerHTML = `
      <div class="fe-feed-layout">
        <aside class="fe-side-stack">
          <div class="fe-card cu-spot fe-profile-mini">
            <div class="fe-mini-cover" style="background:${esc(prof.coverGrad)}"></div>
            <div class="fe-mini-body">
              <div class="fe-avatar fe-halo">${prof.avatarUrl ? `<img src="${esc(safeUrl(prof.avatarUrl))}" alt="" />` : esc(prof.avatar)}</div>
              <h3>${esc(prof.name)}</h3>
              <div class="fe-muted">${esc(prof.handle)} · ${esc(prof.role)}</div>
              <p class="fe-bio">${esc(prof.bio)}</p>
              <div class="fe-bento-stats">
                <div class="fe-stat"><strong>${st.posts.length}</strong><span>Posts</span></div>
                <div class="fe-stat"><strong>${blueprintCount}</strong><span>Blueprints</span></div>
                <div class="fe-stat"><strong>${st.spaces.length}</strong><span>3D Rooms</span></div>
                <div class="fe-stat"><strong>${linkedCount}/8</strong><span>SDKs</span></div>
              </div>
              <button type="button" class="fe-btn fe-btn-primary fe-full" id="fe-jump-prof">Customize Profile</button>
            </div>
          </div>
          <div class="fe-card cu-spot fe-quick-card">
            <div class="fe-row fe-between"><strong class="fe-eyebrow">Live Workspace</strong><span class="fe-live-pill">A2A Ready</span></div>
            <button type="button" class="fe-quick-link" id="fe-q-space">Enter 3D Space Builder <span>→</span></button>
            <button type="button" class="fe-quick-link" id="fe-q-gui">Skin Construct U GUI <span>→</span></button>
            <button type="button" class="fe-quick-link" id="fe-q-a2a">Inspect 29 A2A Skills <span>→</span></button>
          </div>
        </aside>
        <section class="fe-feed-main">
          <div class="fe-card cu-spot fe-compose-shell">
            <div class="fe-compose-trigger">
              <div class="fe-avatar sm">${esc(prof.avatar)}</div>
              <button type="button" class="fe-prompt-btn" id="fe-toggle-composer">Share a blueprint, video, blog, or A2A update...</button>
              <button type="button" class="fe-btn fe-btn-primary" id="fe-compose-open-btn">${composerOpen ? 'Close' : '+ Compose'}</button>
            </div>
            <form class="fe-composer ${composerOpen ? '' : 'hidden'}" id="fe-post-form">
              <div class="fe-row">
                <select id="fe-post-kind" class="fe-input fe-select-sm">
                  <option value="blueprint">Blueprint</option><option value="video">Video</option>
                  <option value="image">Image</option><option value="blog">Blog</option>
                  <option value="news">News</option><option value="status">Status</option>
                </select>
                <input id="fe-post-title" class="fe-input" placeholder="Title..." required />
              </div>
              <textarea id="fe-post-body" class="fe-input fe-ta" rows="2" placeholder="Write notes, research summary, or news commentary..."></textarea>
              <div class="fe-row">
                <input id="fe-post-media" class="fe-input" placeholder="Image / Video / YouTube URL (optional)" />
                <label class="fe-btn fe-file-btn">Upload Media<input id="fe-post-file" type="file" accept="image/*,video/*" hidden /></label>
                <input id="fe-post-tags" class="fe-input" placeholder="Tags: a2a, rust, colab" />
              </div>
              <textarea id="fe-post-code" class="fe-input fe-ta fe-mono" rows="3" placeholder="Blueprint JSON / code snippet (optional)"></textarea>
              <div class="fe-row fe-between">
                <span class="fe-muted" id="fe-post-status">Stored locally · agents publish via frontend_publish_post</span>
                <button type="submit" class="fe-btn fe-btn-primary">Publish</button>
              </div>
            </form>
          </div>
          <div class="fe-filter-bar">${kinds.map((k) => `<button type="button" class="fe-pill ${feedFilter === k ? 'active' : ''}" data-fe-filter="${k}">${k.toUpperCase()}</button>`).join('')}</div>
          <div class="fe-post-list">
            ${posts.map((p) => `
              <article class="fe-card cu-spot fe-post" data-post-id="${esc(p.id)}">
                <div class="fe-post-head">
                  <div class="fe-avatar sm">${esc(p.authorAvatar || '🤖')}</div>
                  <div class="fe-post-meta"><strong>${esc(p.authorName)}</strong><span class="fe-muted">${esc(p.authorHandle)} · ${esc(fmtTime(p.createdAt))}</span></div>
                  <span class="fe-kind fe-kind-${esc(p.kind)}">${esc(p.kind)}</span>
                </div>
                <h4>${esc(p.title)}</h4>
                ${p.body ? `<p class="fe-post-body">${fmtInline(p.body)}</p>` : ''}
                ${renderMedia(p)}
                ${p.code ? `<pre class="fe-code">${esc(p.code)}</pre>` : ''}
                <div class="fe-chip-row">${(p.tags || []).map((t) => `<span class="fe-chip">#${esc(t)}</span>`).join('')}</div>
                <div class="fe-post-actions">
                  <button type="button" class="fe-act-btn" data-act="like">♥ ${p.likes || 0}</button>
                  <button type="button" class="fe-act-btn" data-act="boost">⚡ ${p.boosts || 0}</button>
                  <button type="button" class="fe-act-btn ${p.bookmarked ? 'on' : ''}" data-act="bookmark">${p.bookmarked ? 'Saved' : 'Save'}</button>
                  ${p.code ? `<button type="button" class="fe-act-btn accent" data-act="ide">Send to IDE →</button>` : ''}
                  <button type="button" class="fe-act-btn danger" data-act="del">Delete</button>
                </div>
                <div class="fe-comments">
                  ${(p.comments || []).map((c) => `<div class="fe-comment"><strong>${esc(c.author)}:</strong> ${fmtInline(c.text)}</div>`).join('')}
                  <form class="fe-comment-form"><input class="fe-input" placeholder="Reply or comment..." /><button type="submit" class="fe-btn">Send</button></form>
                </div>
              </article>`).join('') || '<div class="fe-card fe-muted">No posts in this filter yet. Click + Compose above!</div>'}
          </div>
        </section>
      </div>`;

    let uploadedMedia = '';
    const toggleComp = () => { composerOpen = !composerOpen; render(); };
    stage.querySelector('#fe-toggle-composer').addEventListener('click', toggleComp);
    stage.querySelector('#fe-compose-open-btn').addEventListener('click', toggleComp);
    stage.querySelector('#fe-jump-prof').addEventListener('click', () => setTab('profiles'));
    stage.querySelector('#fe-q-space').addEventListener('click', () => setTab('spaces'));
    stage.querySelector('#fe-q-gui').addEventListener('click', () => setTab('gui'));
    stage.querySelector('#fe-q-a2a').addEventListener('click', () => setTab('a2a'));
    stage.querySelector('#fe-post-file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) { stage.querySelector('#fe-post-status').textContent = 'File > 3MB; paste a URL instead.'; return; }
      const reader = new FileReader();
      reader.onload = () => {
        uploadedMedia = String(reader.result || '');
        stage.querySelector('#fe-post-kind').value = file.type.startsWith('video/') ? 'video' : 'image';
        stage.querySelector('#fe-post-status').textContent = `Attached ${file.name} (${Math.round(file.size / 1024)} KB)`;
      };
      reader.readAsDataURL(file);
    });
    stage.querySelector('#fe-post-form').addEventListener('submit', (e) => {
      e.preventDefault();
      D().publishPost({
        kind: stage.querySelector('#fe-post-kind').value, title: stage.querySelector('#fe-post-title').value,
        body: stage.querySelector('#fe-post-body').value, mediaUrl: stage.querySelector('#fe-post-media').value || uploadedMedia,
        tags: stage.querySelector('#fe-post-tags').value, code: stage.querySelector('#fe-post-code').value,
      });
      composerOpen = false;
      render();
    });
    stage.querySelectorAll('[data-fe-filter]').forEach((b) => b.addEventListener('click', () => { feedFilter = b.dataset.feFilter; render(); }));
    stage.querySelectorAll('.fe-post').forEach((card) => {
      const id = card.dataset.postId;
      card.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        if (act === 'del') D().deletePost(id);
        else if (act === 'ide') sendBlueprintToIde(st.posts.find((x) => x.id === id));
        else D().reactPost(id, act);
        if (act !== 'ide') render();
      }));
      card.querySelector('.fe-comment-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = e.target.querySelector('input');
        if (inp.value.trim()) { D().addComment(id, inp.value.trim()); render(); }
      });
    });
  }

  function renderProfiles(stage) {
    const st = D().getState();
    const prof = D().getActiveProfile();
    stage.innerHTML = `
      <div class="fe-card cu-spot fe-prof-hero">
        <div class="fe-cover" style="background:${esc(prof.coverGrad)}">${prof.coverUrl ? `<img src="${esc(safeUrl(prof.coverUrl))}" alt="" />` : '<div class="fe-cover-mesh"></div>'}</div>
        <div class="fe-prof-bar">
          <div class="fe-avatar lg fe-halo">${prof.avatarUrl ? `<img src="${esc(safeUrl(prof.avatarUrl))}" alt="" />` : esc(prof.avatar)}</div>
          <div class="fe-prof-id">
            <h2>${esc(prof.name)}</h2>
            <div class="fe-muted">${esc(prof.handle)} · ${esc(prof.role)} ${prof.verifiedLocal ? '<span class="fe-live-pill">Verified Local</span>' : ''}</div>
          </div>
          <div class="fe-row">
            <select id="fe-prof-switch" class="fe-input fe-select-sm">${st.profiles.map((p) => `<option value="${esc(p.id)}" ${p.id === prof.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
            <button type="button" class="fe-btn fe-btn-primary" id="fe-import-card-btn">Sync A2A Card</button>
          </div>
        </div>
      </div>
      <div class="fe-two-col">
        <form class="fe-card cu-spot" id="fe-prof-form">
          <h3>Identity &amp; A2A Card</h3>
          <div class="fe-grid-2">
            <label class="fe-field">Name<input id="fe-pf-name" class="fe-input" value="${esc(prof.name)}" /></label>
            <label class="fe-field">Handle<input id="fe-pf-handle" class="fe-input" value="${esc(prof.handle)}" /></label>
            <label class="fe-field">Avatar Emoji<input id="fe-pf-avatar" class="fe-input" value="${esc(prof.avatar)}" /></label>
            <label class="fe-field">Role<input id="fe-pf-role" class="fe-input" value="${esc(prof.role)}" /></label>
          </div>
          <label class="fe-field">A2A Agent Card URL<input id="fe-pf-a2a" class="fe-input fe-mono" value="${esc(prof.a2aCardUrl)}" placeholder="http://127.0.0.1:8767/.well-known/agent.json" /></label>
          <label class="fe-field">Bio<textarea id="fe-pf-bio" class="fe-input fe-ta" rows="2">${esc(prof.bio)}</textarea></label>
          <label class="fe-field">Cover Gradient<input id="fe-pf-grad" class="fe-input fe-mono" value="${esc(prof.coverGrad)}" /></label>
          <div class="fe-row fe-between"><span class="fe-muted" id="fe-pf-status">Links saved locally in browser.</span><button type="submit" class="fe-btn fe-btn-primary">Save Profile</button></div>
          ${(prof.skills || []).length ? `<div class="fe-skill-box"><span class="fe-eyebrow">Advertised Skills (${prof.skills.length})</span><div class="fe-chip-row">${prof.skills.slice(0, 14).map((s) => `<span class="fe-chip">${esc(s)}</span>`).join('')}</div></div>` : ''}
        </form>
        <div class="fe-card cu-spot">
          <h3>Connected Platforms &amp; SDKs</h3>
          <div class="fe-conn-grid">
            ${(prof.connectors || []).map((c, idx) => {
              const linked = Boolean(c.url || c.handle);
              const brand = BRAND_COLORS[c.id] || '#0ea5e9';
              return `
              <div class="fe-conn-tile ${linked ? 'linked' : ''}" data-idx="${idx}">
                <div class="fe-conn-top">
                  <span class="fe-conn-icon" style="background:${brand}">${esc(c.icon)}</span>
                  <strong>${esc(c.label)}</strong>
                  <span class="fe-status-dot ${linked ? 'on' : ''}" title="${linked ? 'Linked' : 'Unlinked'}"></span>
                </div>
                <input class="fe-input fe-conn-handle" placeholder="@handle / project" value="${esc(c.handle || '')}" />
                <input class="fe-input fe-conn-url" placeholder="https://..." value="${esc(c.url || '')}" />
                ${c.url && safeUrl(c.url) ? `<a class="fe-link" href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener">Open ↗</a>` : ''}
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>`;

    stage.querySelector('#fe-prof-switch').addEventListener('change', (e) => { D().setActiveProfile(e.target.value); render(); });
    stage.querySelector('#fe-prof-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const connectors = (prof.connectors || []).map((c, idx) => {
        const tile = stage.querySelector(`.fe-conn-tile[data-idx="${idx}"]`);
        return Object.assign({}, c, { handle: tile.querySelector('.fe-conn-handle').value.trim(), url: tile.querySelector('.fe-conn-url').value.trim() });
      });
      D().saveProfile({
        name: stage.querySelector('#fe-pf-name').value.trim(), handle: stage.querySelector('#fe-pf-handle').value.trim(),
        avatar: stage.querySelector('#fe-pf-avatar').value.trim() || '🤖', role: stage.querySelector('#fe-pf-role').value.trim(),
        a2aCardUrl: stage.querySelector('#fe-pf-a2a').value.trim(), bio: stage.querySelector('#fe-pf-bio').value.trim(),
        coverGrad: stage.querySelector('#fe-pf-grad').value.trim(), connectors,
      });
      render();
    });
    stage.querySelector('#fe-import-card-btn').addEventListener('click', async () => {
      const url = stage.querySelector('#fe-pf-a2a').value.trim() || 'http://127.0.0.1:8767/.well-known/agent.json';
      const stEl = stage.querySelector('#fe-pf-status');
      stEl.textContent = 'Syncing A2A Agent Card...';
      try {
        const card = await D().fetchA2ACard(url);
        D().saveProfile({ name: card.name, bio: card.description || prof.bio, a2aCardUrl: url, skills: (card.skills || []).map((s) => s.id), verifiedLocal: /127\.0\.0\.1|localhost/.test(url) });
        render();
      } catch (err) { stEl.textContent = `Sync failed: ${err.message}`; }
    });
  }

  function renderSpaces(stage) {
    const st = D().getState();
    const sp = D().getActiveSpace();
    const skies = D().SKY_PRESETS;
    const sel = (sp.objects || []).find((o) => o.id === selectedObjId) || null;

    stage.innerHTML = `
      <div class="fe-space-layout">
        <div class="fe-space-canvas-wrap">
          <canvas id="fe-space-canvas" class="fe-space-canvas"></canvas>
          <div class="fe-space-hud">
            <span class="fe-hud-title"><strong>${esc(sp.name)}</strong> · Drag orbit · Scroll zoom · WASD/QE fly</span>
            <div class="fe-hud-btns">
              <button type="button" class="fe-hud-btn active" id="fe-orbit-btn">Auto-Orbit</button>
              <button type="button" class="fe-hud-btn" id="fe-warp-btn">Warp</button>
              <button type="button" class="fe-hud-btn" id="fe-cam-reset">Reset Cam</button>
            </div>
          </div>
        </div>
        <aside class="fe-card cu-spot fe-space-side">
          <div class="fe-row fe-between"><h3>3D Space Studio</h3><span class="fe-badge">${(sp.objects || []).length} nodes</span></div>
          <label class="fe-field">Active Space
            <select id="fe-space-select" class="fe-input">${st.spaces.map((s) => `<option value="${esc(s.id)}" ${s.id === sp.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
          </label>
          <div class="fe-field">Atmosphere
            <div class="fe-swatch-row">${Object.entries(skies).map(([k, v]) => `<button type="button" class="fe-swatch ${sp.sky === k ? 'active' : ''}" data-sky="${k}" title="${esc(v.name)}" style="background:linear-gradient(135deg,${v.bg1},${v.grid})"></button>`).join('')}</div>
          </div>
          <div class="fe-row">
            <select id="fe-add-type" class="fe-input fe-select-sm">
              <option value="portal">Portal Gate</option><option value="monolith">Blueprint Monolith</option>
              <option value="screen">Video Screen</option><option value="sphere">Holo Sphere</option>
              <option value="pillar">Neon Pillar</option><option value="lattice">Node Lattice</option>
              <option value="ring">Orbit Ring</option>
            </select>
            <button type="button" class="fe-btn fe-btn-primary" id="fe-add-obj">+ Node</button>
          </div>
          <div class="fe-node-list">
            ${(sp.objects || []).map((o) => `<button type="button" class="fe-node-chip ${o.id === selectedObjId ? 'active' : ''}" data-node="${esc(o.id)}"><span class="fe-node-dot" style="background:${esc(o.color)}"></span>${esc(o.label || o.type)}</button>`).join('')}
          </div>
          ${sel ? `
            <div class="fe-obj-edit">
              <strong>Edit: ${esc(sel.label || sel.type)}</strong>
              <label class="fe-field">Label<input id="fe-obj-lbl" class="fe-input" value="${esc(sel.label || '')}" /></label>
              <label class="fe-field">Link URL<input id="fe-obj-link" class="fe-input fe-mono" value="${esc(sel.link || '')}" placeholder="https://..." /></label>
              <div class="fe-row"><input id="fe-obj-col" type="color" class="fe-color" value="${esc(sel.color || '#00f2ff')}" /><button type="button" class="fe-btn fe-btn-primary" id="fe-obj-save">Save</button><button type="button" class="fe-btn" id="fe-obj-del">Remove</button></div>
              ${sel.link && safeUrl(sel.link) ? `<a class="fe-link" href="${esc(safeUrl(sel.link))}" target="_blank" rel="noopener">Launch Link ↗</a>` : ''}
            </div>` : ''}
          <div class="fe-row fe-between">
            <button type="button" class="fe-btn" id="fe-space-new">+ New Room</button>
            <button type="button" class="fe-btn" id="fe-space-ide">JSON → IDE</button>
          </div>
        </aside>
      </div>`;

    const canvas = stage.querySelector('#fe-space-canvas');
    spaceCtrl = P().mountSpaceCanvas(canvas, () => D().getActiveSpace(), (obj) => { selectedObjId = obj.id; render(); });
    stage.querySelector('#fe-cam-reset').addEventListener('click', () => spaceCtrl && spaceCtrl.resetCamera());
    stage.querySelector('#fe-warp-btn').addEventListener('click', () => P().playPortalWarp('in'));
    const orbitBtn = stage.querySelector('#fe-orbit-btn');
    orbitBtn.addEventListener('click', () => {
      if (!spaceCtrl) return;
      const next = !spaceCtrl.isAutoOrbit();
      spaceCtrl.setAutoOrbit(next);
      orbitBtn.classList.toggle('active', next);
    });
    stage.querySelector('#fe-space-select').addEventListener('change', (e) => { D().setActiveSpace(e.target.value); selectedObjId = null; render(); });
    stage.querySelectorAll('[data-sky]').forEach((b) => b.addEventListener('click', () => { D().saveSpace({ id: sp.id, sky: b.dataset.sky }); render(); }));
    stage.querySelectorAll('[data-node]').forEach((b) => b.addEventListener('click', () => { selectedObjId = b.dataset.node; render(); }));
    stage.querySelector('#fe-add-obj').addEventListener('click', () => {
      const type = stage.querySelector('#fe-add-type').value;
      const obj = { id: `obj_${Date.now().toString(36)}`, type, label: `New ${type}`, x: Math.round((Math.random() - 0.5) * 9 * 10) / 10, y: 1.5, z: Math.round((-1.5 - Math.random() * 5.5) * 10) / 10, color: '#00f2ff', scale: 1.0, link: '' };
      D().saveSpace({ id: sp.id, objects: (sp.objects || []).concat(obj) });
      selectedObjId = obj.id; render();
    });
    stage.querySelector('#fe-space-new').addEventListener('click', () => {
      D().saveSpace({ name: `Space #${st.spaces.length + 1}`, sky: 'vapor-grid', objects: [{ id: `obj_${Date.now().toString(36)}`, type: 'portal', label: 'Entry Gate', x: 0, y: 1.5, z: -5.5, color: '#00f2ff', scale: 1.3, link: '' }] });
      selectedObjId = null; render();
    });
    stage.querySelector('#fe-space-ide').addEventListener('click', () => sendBlueprintToIde({ title: sp.name, code: JSON.stringify(sp, null, 2) }));
    if (sel) {
      stage.querySelector('#fe-obj-save').addEventListener('click', () => {
        const objs = sp.objects.map((o) => o.id === sel.id ? Object.assign({}, o, { label: stage.querySelector('#fe-obj-lbl').value.trim(), link: stage.querySelector('#fe-obj-link').value.trim(), color: stage.querySelector('#fe-obj-col').value }) : o);
        D().saveSpace({ id: sp.id, objects: objs }); render();
      });
      stage.querySelector('#fe-obj-del').addEventListener('click', () => {
        D().saveSpace({ id: sp.id, objects: sp.objects.filter((o) => o.id !== sel.id) });
        selectedObjId = null; render();
      });
    }
  }

  function renderBlueprints(stage) {
    const eco = global.ConstructUEcosystem;
    const list = eco ? eco.BLUEPRINTS : [];
    stage.innerHTML = `
      <div class="fe-card cu-spot fe-preset-card">
        <div class="fe-row fe-between">
          <div><h3>Security &amp; Sandbox Host Status</h3><span class="fe-muted">Live probe via <code>http://127.0.0.1:8766/sandbox/status</code> (fail-closed — zero mocks)</span></div>
          <div class="fe-row"><button type="button" class="fe-btn" id="fe-osv-btn">Run OSV CVE Scan</button><button type="button" class="fe-btn fe-btn-primary" id="fe-sb-refresh">Refresh Status</button></div>
        </div>
        <div class="fe-two-col" id="fe-sb-grid"><div class="fe-muted">Probing host tools...</div></div>
        <pre class="fe-code hidden" id="fe-osv-out"></pre>
      </div>
      <div class="fe-card cu-spot fe-preset-card">
        <div class="fe-row fe-between">
          <div><h3>IIAB / Kiwix Offline Knowledge Library</h3><span class="fe-muted">Connect a Raspberry Pi 4 or LAN Internet-in-a-Box (<code>http://192.168.1.207:8080</code> or <code>http://box.lan</code>)</span></div>
          <span class="fe-chip" id="fe-iiab-badge">Not probed</span>
        </div>
        <div class="fe-row">
          <input id="fe-iiab-url" class="fe-input fe-mono" value="${esc((global.localStorage && global.localStorage.getItem('construct_u_iiab_url')) || 'http://192.168.1.207:8080')}" placeholder="http://box.lan or http://192.168.1.207:8080" />
          <button type="button" class="fe-btn fe-btn-primary" id="fe-iiab-probe">Probe Library</button>
        </div>
        <div class="fe-row">
          <input id="fe-iiab-q" class="fe-input" placeholder="Search offline Wikipedia / StackOverflow / DevDocs .zim..." />
          <button type="button" class="fe-btn" id="fe-iiab-search">Search Offline</button>
        </div>
        <pre class="fe-code hidden" id="fe-iiab-out"></pre>
      </div>
      <div class="fe-card cu-spot fe-preset-card">
        <div class="fe-row fe-between">
          <div><h3>VoiceStudio Local TTS / STT Backend</h3><span class="fe-muted">Optional GPU-hosted <code>debpalash/VoiceStudio</code> endpoint (falls back cleanly to browser voice when unconfigured/offline)</span></div>
          <span class="fe-chip" id="fe-vs-badge">${esc((global.ConstructUVoiceStudio && global.ConstructUVoiceStudio.getUrl()) ? 'Configured' : 'Browser Fallback')}</span>
        </div>
        <div class="fe-row">
          <input id="fe-vs-url" class="fe-input fe-mono" value="${esc((global.ConstructUVoiceStudio && global.ConstructUVoiceStudio.getUrl()) || '')}" placeholder="http://192.168.1.50:8008 (leave blank for browser voice)" />
          <button type="button" class="fe-btn fe-btn-primary" id="fe-vs-probe">Probe VoiceStudio</button>
          <button type="button" class="fe-btn" id="fe-vs-test">Test Voice</button>
        </div>
        <pre class="fe-code hidden" id="fe-vs-out"></pre>
      </div>
      <div class="fe-card cu-spot fe-preset-card">
        <div class="fe-row fe-between">
          <div><h3>TinyASR Offline STT Daemon</h3><span class="fe-muted">Local <code>voice/tinyasr-sttd</code> (Telegram's tinyasr INT4 Zipformer engine, Apache-2.0) — fully offline speech-to-text on 127.0.0.1, no cloud STT</span></div>
          <span class="fe-chip" id="fe-tasr-badge">${esc((global.ConstructUTinyASR && global.ConstructUTinyASR.getUrl()) ? 'Configured' : 'Default :8791')}</span>
        </div>
        <div class="fe-row">
          <input id="fe-tasr-url" class="fe-input fe-mono" value="${esc((global.ConstructUTinyASR && global.ConstructUTinyASR.getUrl()) || 'http://127.0.0.1:8791')}" placeholder="http://127.0.0.1:8791" />
          <button type="button" class="fe-btn fe-btn-primary" id="fe-tasr-probe">Probe Daemon</button>
          <button type="button" class="fe-btn" id="fe-tasr-mic">Test Mic (3s)</button>
          <button type="button" class="fe-btn" id="fe-tasr-chat-toggle">Offline Chat Mic: ${(global.ConstructUTinyASR && global.ConstructUTinyASR.isChatPreferOffline && global.ConstructUTinyASR.isChatPreferOffline()) ? 'ON' : 'OFF'}</button>
        </div>
        <pre class="fe-code hidden" id="fe-tasr-out"></pre>
      </div>
      <div class="fe-bp-grid">
        ${list.map((b) => `
          <article class="fe-card cu-spot fe-bp-card">
            <div class="fe-row fe-between"><span class="fe-badge">${esc(b.tier)}</span><span class="fe-kind">${esc(b.lang)}</span></div>
            <h4>${esc(b.title)}</h4>
            <p class="fe-post-body">${esc(b.summary)}</p>
            <div class="fe-row fe-between">
              <a class="fe-link" href="${esc(safeUrl(b.repo))}" target="_blank" rel="noopener">Open Repo ↗</a>
              <button type="button" class="fe-btn fe-btn-primary" data-bp-id="${esc(b.id)}">Send to IDE →</button>
            </div>
          </article>`).join('')}
      </div>`;

    const loadStatus = async () => {
      const grid = stage.querySelector('#fe-sb-grid');
      if (!eco) { grid.textContent = 'Ecosystem module unavailable.'; return; }
      const st = await eco.fetchHostStatus();
      if (!st || !st.ok) {
        grid.innerHTML = `<div class="fe-peer-row"><span>Bridge offline (<code>server_bridge.py :8766</code>)</span><span class="fe-chip">Offline</span></div>`;
        return;
      }
      const m = st.monty || {}, o = st.osv || {};
      grid.innerHTML = `
        <div class="fe-peer-row"><div><strong>pydantic/monty (Rust Python VM)</strong><div class="fe-muted fe-mono">${esc(m.installed ? (m.backend || 'installed') : m.install)}</div></div><span class="fe-chip">${m.installed ? 'Installed' : 'Missing'}</span></div>
        <div class="fe-peer-row"><div><strong>google/osv-scanner (CVE Audit)</strong><div class="fe-muted fe-mono">${esc(o.installed ? (o.path || 'installed') : o.install)}</div></div><span class="fe-chip">${o.installed ? 'Installed' : 'Missing'}</span></div>`;
    };
    loadStatus();
    stage.querySelector('#fe-sb-refresh').addEventListener('click', loadStatus);
    stage.querySelector('#fe-osv-btn').addEventListener('click', async () => {
      const out = stage.querySelector('#fe-osv-out');
      out.classList.remove('hidden');
      out.textContent = 'Running GET http://127.0.0.1:8766/security/osv ...';
      try {
        const r = await fetch('http://127.0.0.1:8766/security/osv');
        out.textContent = JSON.stringify(await r.json(), null, 2);
      } catch (err) { out.textContent = `Error: ${err.message}`; }
    });
    const saveIiabUrl = () => {
      const u = stage.querySelector('#fe-iiab-url').value.trim();
      if (u && global.localStorage) global.localStorage.setItem('construct_u_iiab_url', u);
      return u;
    };
    stage.querySelector('#fe-iiab-probe').addEventListener('click', async () => {
      const u = saveIiabUrl();
      const out = stage.querySelector('#fe-iiab-out');
      const badge = stage.querySelector('#fe-iiab-badge');
      out.classList.remove('hidden');
      out.textContent = `Probing ${u} via :8766/iiab/status ...`;
      try {
        const d = await (await fetch(`http://127.0.0.1:8766/iiab/status?url=${encodeURIComponent(u)}`)).json();
        badge.textContent = d.reachable ? `Online · ${d.bookCount} ZIMs · ${d.latencyMs}ms` : 'Offline';
        out.textContent = JSON.stringify(d, null, 2).slice(0, 3600);
      } catch (err) { badge.textContent = 'Bridge Offline'; out.textContent = `Error: ${err.message}`; }
    });
    stage.querySelector('#fe-iiab-search').addEventListener('click', async () => {
      const u = saveIiabUrl();
      const q = stage.querySelector('#fe-iiab-q').value.trim();
      if (!q) return;
      const out = stage.querySelector('#fe-iiab-out');
      out.classList.remove('hidden');
      out.textContent = `Searching offline library for "${q}" ...`;
      try {
        const d = await (await fetch(`http://127.0.0.1:8766/iiab/search?q=${encodeURIComponent(q)}&url=${encodeURIComponent(u)}&limit=8`)).json();
        out.textContent = JSON.stringify(d, null, 2).slice(0, 3600);
      } catch (err) { out.textContent = `Error: ${err.message}`; }
    });
    const vs = global.ConstructUVoiceStudio;
    stage.querySelector('#fe-vs-probe').addEventListener('click', async () => {
      const u = stage.querySelector('#fe-vs-url').value.trim();
      const out = stage.querySelector('#fe-vs-out');
      const badge = stage.querySelector('#fe-vs-badge');
      out.classList.remove('hidden');
      if (!vs) { out.textContent = 'VoiceStudio client unavailable.'; return; }
      vs.setUrl(u);
      const res = await vs.probe(u);
      badge.textContent = res.reachable ? `Online · ${res.latencyMs}ms` : 'Browser Fallback';
      out.textContent = JSON.stringify(res, null, 2);
    });
    stage.querySelector('#fe-vs-test').addEventListener('click', async () => {
      const out = stage.querySelector('#fe-vs-out');
      out.classList.remove('hidden');
      if (!vs) return;
      vs.setUrl(stage.querySelector('#fe-vs-url').value.trim());
      const res = await vs.speak('Construct U voice check ready.');
      out.textContent = JSON.stringify(res, null, 2);
    });
    const tasr = global.ConstructUTinyASR;
    stage.querySelector('#fe-tasr-probe').addEventListener('click', async () => {
      const out = stage.querySelector('#fe-tasr-out');
      const badge = stage.querySelector('#fe-tasr-badge');
      out.classList.remove('hidden');
      if (!tasr) { out.textContent = 'TinyASR client unavailable (tinyasr-client.js not loaded).'; return; }
      tasr.setUrl(stage.querySelector('#fe-tasr-url').value.trim());
      out.textContent = 'Probing local tinyasr-sttd daemon ...';
      const res = await tasr.probe();
      if (res.ok) {
        badge.textContent = `Online · ${res.latencyMs}ms`;
        out.textContent = `Daemon online — langs: ${(res.langs || []).join(', ')} · default: ${res.defaultLang} · model: ${res.model}${res.lid ? ' · auto-LID' : ''}${res.para ? ' · para' : ''}`;
      } else if (res.reachable) {
        badge.textContent = 'Wrong Service';
        out.textContent = JSON.stringify(res, null, 2);
      } else {
        badge.textContent = 'Offline';
        out.textContent = JSON.stringify(res, null, 2);
      }
    });
    const tasrMicBtn = stage.querySelector('#fe-tasr-mic');
    tasrMicBtn.addEventListener('click', async () => {
      const out = stage.querySelector('#fe-tasr-out');
      out.classList.remove('hidden');
      if (!tasr) { out.textContent = 'TinyASR client unavailable.'; return; }
      if (tasr.isRecording()) {
        tasr.stopRecording();
        out.textContent = 'Stopping & transcribing offline ...';
        return;
      }
      tasr.setUrl(stage.querySelector('#fe-tasr-url').value.trim());
      tasrMicBtn.textContent = 'Stop Recording';
      out.textContent = 'Recording up to 3s — speak now ...';
      try {
        const res = await tasr.recordAndTranscribe({
          maxMs: 3000,
          onTranscribing: () => { out.textContent = 'Transcribing offline ...'; },
        });
        out.textContent = res.ok
          ? `Transcript (${res.lang}, rtf ${res.rtf}):\n${res.text}`
          : `STT failed: ${res.error}`;
      } finally {
        tasrMicBtn.textContent = 'Test Mic (3s)';
      }
    });
    const tasrChatBtn = stage.querySelector('#fe-tasr-chat-toggle');
    if (tasrChatBtn) {
      tasrChatBtn.addEventListener('click', () => {
        if (!tasr || typeof tasr.setChatPreferOffline !== 'function') return;
        const next = tasr.setChatPreferOffline(!tasr.isChatPreferOffline());
        tasrChatBtn.textContent = `Offline Chat Mic: ${next ? 'ON' : 'OFF'}`;
      });
    }
    stage.querySelectorAll('[data-bp-id]').forEach((btn) => btn.addEventListener('click', () => {
      const bp = list.find((x) => x.id === btn.dataset.bpId);
      if (bp) {
        global.dispatchEvent(new CustomEvent('construct-u-open-snippet', { detail: { filename: bp.filename, code: bp.code } }));
        close();
      }
    }));
  }

  function renderGuiStudio(stage) {
    const mod = D().getState().guiMod;
    stage.innerHTML = `
      <div class="fe-card cu-spot fe-preset-card">
        <div class="fe-row fe-between"><h3>One-Click Skin Presets</h3><span class="fe-muted">Click any preset to preview &amp; apply live across Construct U</span></div>
        <div class="fe-preset-grid">
          ${GUI_PRESETS.map((pr) => `
            <button type="button" class="fe-preset-tile" data-preset="${pr.id}">
              <span class="fe-preset-swatch" style="background:${pr.swatch || `linear-gradient(125deg,${pr.mod.accentA},${pr.mod.accentB})`}"></span>
              <strong>${esc(pr.name)}</strong>
              <span class="fe-muted">${pr.mod.radius}px · ${pr.mod.font}</span>
            </button>`).join('')}
        </div>
      </div>
      <div class="fe-two-col">
        <form class="fe-card cu-spot" id="fe-gui-form">
          <h3>Fine-Tune Controls</h3>
          <label class="fe-row"><input type="checkbox" id="fe-g-on" ${mod.enabled ? 'checked' : ''} /> <strong>Enable Custom GUI Skin</strong></label>
          <div class="fe-grid-2">
            <label class="fe-field">Accent Primary<input type="color" class="fe-color" id="fe-g-a" value="${esc(mod.accentA)}" /></label>
            <label class="fe-field">Accent Secondary<input type="color" class="fe-color" id="fe-g-b" value="${esc(mod.accentB)}" /></label>
            <label class="fe-field">Corner Radius (${mod.radius}px)<input type="range" min="4" max="36" id="fe-g-r" value="${mod.radius}" /></label>
            <label class="fe-field">Glass Blur (${mod.blur}px)<input type="range" min="0" max="28" id="fe-g-bl" value="${mod.blur}" /></label>
          </div>
          <label class="fe-field">Font Preset
            <select id="fe-g-font" class="fe-input">
              <option value="system" ${mod.font === 'system' ? 'selected' : ''}>System Clean</option>
              <option value="inter" ${mod.font === 'inter' ? 'selected' : ''}>Inter</option>
              <option value="geo" ${mod.font === 'geo' ? 'selected' : ''}>Space Grotesk</option>
              <option value="mono" ${mod.font === 'mono' ? 'selected' : ''}>JetBrains Mono</option>
            </select>
          </label>
          <label class="fe-field">Header Tagline (optional)<input id="fe-g-tag" class="fe-input" value="${esc(mod.tagline || '')}" placeholder="e.g. Lab Edition" /></label>
          <div class="fe-row"><button type="submit" class="fe-btn fe-btn-primary">Apply Live</button><button type="button" class="fe-btn" id="fe-g-reset">Reset to Stock</button></div>
        </form>
        <div class="fe-card cu-spot">
          <h3>Live Component Preview</h3>
          <div class="fe-preview-box" style="border-radius:${mod.radius}px;background:linear-gradient(125deg,${esc(mod.accentA)}1f,${esc(mod.accentB)}1f);border:1px solid ${esc(mod.accentA)}66">
            <div class="fe-row fe-between"><strong style="font-size:1rem">Construct U · ${esc(mod.tagline || 'Preview')}</strong><span class="fe-live-pill">LIVE</span></div>
            <p class="fe-muted">Radius ${mod.radius}px · Glass blur ${mod.blur}px · Font ${esc(mod.font)}</p>
            <div class="fe-row"><span class="fe-btn" style="background:linear-gradient(120deg,${esc(mod.accentA)},${esc(mod.accentB)});color:#fff;border:none;border-radius:${Math.min(18, mod.radius)}px">Primary Action</span><span class="fe-btn" style="border-radius:${Math.min(18, mod.radius)}px">Secondary</span></div>
          </div>
          <pre class="fe-code">${esc(JSON.stringify(mod, null, 2))}</pre>
        </div>
      </div>`;

    stage.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
      const pr = GUI_PRESETS.find((x) => x.id === b.dataset.preset);
      if (pr) { D().applyGuiMod(pr.mod); render(); }
    }));
    stage.querySelector('#fe-gui-form').addEventListener('submit', (e) => {
      e.preventDefault();
      D().applyGuiMod({
        enabled: stage.querySelector('#fe-g-on').checked, accentA: stage.querySelector('#fe-g-a').value,
        accentB: stage.querySelector('#fe-g-b').value, radius: Number(stage.querySelector('#fe-g-r').value),
        blur: Number(stage.querySelector('#fe-g-bl').value), font: stage.querySelector('#fe-g-font').value,
        tagline: stage.querySelector('#fe-g-tag').value.trim(),
      });
      render();
    });
    stage.querySelector('#fe-g-reset').addEventListener('click', () => { D().resetGuiMod(); render(); });
  }

  function renderA2AHub(stage) {
    const st = D().getState();
    const skills = (lastA2ACard && Array.isArray(lastA2ACard.skills)) ? lastA2ACard.skills : [];
    const filtered = skills.filter((s) => !skillFilter || s.id.toLowerCase().includes(skillFilter) || (s.description || '').toLowerCase().includes(skillFilter));

    stage.innerHTML = `
      <div class="fe-two-col">
        <div class="fe-card cu-spot">
          <div class="fe-row fe-between"><h3>A2A 0.2.5 Peer Discovery</h3><span class="fe-live-pill" id="fe-a2a-badge">${lastA2ACard ? `${skills.length} skills live` : 'Ready'}</span></div>
          <form class="fe-row" id="fe-peer-form">
            <input id="fe-peer-url" class="fe-input fe-mono" value="http://127.0.0.1:8767/.well-known/agent.json" />
            <button type="submit" class="fe-btn fe-btn-primary">Discover</button>
          </form>
          <div class="fe-peer-list">
            ${(st.peers || []).map((p) => `<div class="fe-peer-row"><div><strong>${esc(p.name)}</strong><div class="fe-muted fe-mono">${esc(p.url)}</div></div><span class="fe-chip">${esc(p.status || 'saved')}</span></div>`).join('')}
          </div>
          ${skills.length ? `
            <input id="fe-skill-filter" class="fe-input" placeholder="Filter ${skills.length} discovered skills..." value="${esc(skillFilter)}" />
            <div class="fe-skill-grid">${filtered.map((s) => `<button type="button" class="fe-skill-chip" data-skill="${esc(s.id)}" title="${esc(s.description || '')}">${esc(s.id)}</button>`).join('')}</div>` : '<p class="fe-muted">Click <strong>Discover</strong> to load all 29 live A2A skills as interactive buttons.</p>'}
        </div>
        <div class="fe-card cu-spot">
          <div class="fe-row fe-between"><h3>Task Runner (<code>message/send</code>)</h3><button type="button" class="fe-btn" id="fe-copy-task">Copy JSON</button></div>
          <label class="fe-field">Target Agent Card URL<input id="fe-task-url" class="fe-input fe-mono" value="http://127.0.0.1:8767/.well-known/agent.json" /></label>
          <label class="fe-field">Skill ID<input id="fe-task-skill" class="fe-input fe-mono" value="get_git_graph" /></label>
          <button type="button" class="fe-btn fe-btn-primary" id="fe-task-send">Execute A2A Task</button>
          <pre class="fe-code fe-tall-code" id="fe-task-out">Click any discovered skill chip on the left or press Execute A2A Task.</pre>
        </div>
      </div>`;

    stage.querySelector('#fe-peer-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = stage.querySelector('#fe-peer-url').value.trim();
      const t0 = performance.now();
      try {
        const card = await D().fetchA2ACard(url);
        lastA2ACard = card;
        D().addPeer({ url, name: card.name, status: `${(card.skills || []).length} skills · ${Math.round(performance.now() - t0)}ms`, lastPing: new Date().toISOString() });
        render();
      } catch (err) {
        stage.querySelector('#fe-a2a-badge').textContent = 'Offline';
        stage.querySelector('#fe-task-out').textContent = `Discovery failed: ${err.message}`;
      }
    });
    const filterEl = stage.querySelector('#fe-skill-filter');
    if (filterEl) filterEl.addEventListener('input', (e) => { skillFilter = e.target.value.toLowerCase(); render(); });
    stage.querySelectorAll('[data-skill]').forEach((b) => b.addEventListener('click', () => {
      stage.querySelector('#fe-task-skill').value = b.dataset.skill;
    }));
    stage.querySelector('#fe-copy-task').addEventListener('click', () => {
      const txt = stage.querySelector('#fe-task-out').textContent;
      if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
    });
    stage.querySelector('#fe-task-send').addEventListener('click', async () => {
      const url = stage.querySelector('#fe-task-url').value.trim();
      const skill = stage.querySelector('#fe-task-skill').value.trim();
      const out = stage.querySelector('#fe-task-out');
      const t0 = performance.now();
      out.textContent = `Sending A2A message/send → ${skill}...`;
      try {
        const res = await D().sendA2ATask(url, skill, {});
        out.textContent = `// ${Math.round(performance.now() - t0)}ms\n` + JSON.stringify(res, null, 2).slice(0, 4500);
      } catch (err) { out.textContent = `Error: ${err.message}`; }
    });
  }

  function setTab(tab) { activeTab = tab; render(); }
  function open(tab) {
    buildShell();
    if (tab) activeTab = tab;
    P().playPortalWarp('in', () => { overlay.classList.remove('hidden'); render(); });
  }
  function close() {
    if (!overlay || overlay.classList.contains('hidden')) return;
    destroySpace();
    P().playPortalWarp('out', () => { overlay.classList.add('hidden'); });
  }
  function wireTrigger() {
    const btn = document.getElementById('open-frontend-btn');
    if (btn) btn.addEventListener('click', () => open());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireTrigger);
  else wireTrigger();

  global.ConstructUFrontEnd = {
    open, close, setTab,
    getProfile: () => D().getActiveProfile(),
    saveProfile: (p) => { const r = D().saveProfile(p); if (overlay && !overlay.classList.contains('hidden')) render(); return r; },
    publishPost: (post) => { const r = D().publishPost(post); if (overlay && !overlay.classList.contains('hidden')) render(); return r; },
    addComment: (postId, text, author) => { const r = D().addComment(postId, text, author); if (overlay && !overlay.classList.contains('hidden')) render(); return r; },
    listPosts: () => D().getState().posts,
    saveSpace: (space) => { const r = D().saveSpace(space); if (overlay && !overlay.classList.contains('hidden')) render(); return r; },
    listSpaces: () => D().getState().spaces,
    applyGuiMod: (mod) => D().applyGuiMod(mod),
    resetGuiMod: () => D().resetGuiMod(),
    exportBundle: () => D().exportBundle(),
    importBundle: (j) => D().importBundle(j),
  };
})(window);
