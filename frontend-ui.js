/* Construct U — FrontEnd Spatial Hub UI (Feed, Profiles, 3D Spaces, GUI Studio, A2A Hub) */
(function (global) {
  'use strict';

  const D = () => global.ConstructUFrontEndData;
  const P = () => global.ConstructUFrontEndPortal;

  let overlay = null;
  let activeTab = 'feed';
  let feedFilter = 'all';
  let spaceCtrl = null;
  let selectedObjId = null;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
    const ext = post.code.trim().startsWith('{') ? 'json' : 'txt';
    const fname = `${(post.title || 'blueprint').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'blueprint'}.${ext}`;
    if (global.ConstructUAgentPort && global.ConstructUAgentPort.dispatch) {
      global.dispatchEvent(new CustomEvent('construct-u-open-snippet', { detail: { filename: fname, code: post.code } }));
    }
    close();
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
      <header class="fe-topbar">
        <div class="fe-brand">
          <span class="fe-portal-dot"></span>
          <strong>FrontEnd</strong>
          <span class="fe-badge">A2A 0.2.5</span>
        </div>
        <nav class="fe-nav" role="tablist">
          <button type="button" class="fe-tab active" data-fe-tab="feed">Feed</button>
          <button type="button" class="fe-tab" data-fe-tab="profiles">Profiles</button>
          <button type="button" class="fe-tab" data-fe-tab="spaces">3D Spaces</button>
          <button type="button" class="fe-tab" data-fe-tab="gui">GUI Studio</button>
          <button type="button" class="fe-tab" data-fe-tab="a2a">A2A Hub</button>
        </nav>
        <div class="fe-top-actions">
          <button type="button" class="fe-btn" id="fe-export-btn" title="Export FrontEnd bundle JSON">Export</button>
          <button type="button" class="fe-btn fe-btn-exit" id="fe-close-btn" title="Exit Portal (Esc)">Exit Portal</button>
        </div>
      </header>
      <main class="fe-stage" id="fe-stage"></main>`;
    document.body.appendChild(overlay);

    overlay.querySelectorAll('[data-fe-tab]').forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.dataset.feTab));
    });
    overlay.querySelector('#fe-close-btn').addEventListener('click', close);
    overlay.querySelector('#fe-export-btn').addEventListener('click', () => {
      const blob = new Blob([D().exportBundle()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'construct-u-frontend-bundle.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay && !overlay.classList.contains('hidden')) close();
    });
    return overlay;
  }

  function destroySpace() {
    if (spaceCtrl) { spaceCtrl.destroy(); spaceCtrl = null; }
  }

  function render() {
    buildShell();
    destroySpace();
    overlay.querySelectorAll('[data-fe-tab]').forEach((b) => b.classList.toggle('active', b.dataset.feTab === activeTab));
    const stage = overlay.querySelector('#fe-stage');
    if (activeTab === 'feed') renderFeed(stage);
    else if (activeTab === 'profiles') renderProfiles(stage);
    else if (activeTab === 'spaces') renderSpaces(stage);
    else if (activeTab === 'gui') renderGuiStudio(stage);
    else renderA2AHub(stage);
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
    const posts = st.posts.filter((p) => feedFilter === 'all' || p.kind === feedFilter || (feedFilter === 'a2a' && (p.tags || []).includes('a2a')));
    const kinds = ['all', 'blueprint', 'video', 'image', 'blog', 'news', 'status', 'a2a'];

    stage.innerHTML = `
      <div class="fe-feed-layout">
        <aside class="fe-side-card">
          <div class="fe-mini-cover" style="background:${esc(prof.coverGrad)}"></div>
          <div class="fe-mini-prof">
            <div class="fe-avatar">${prof.avatarUrl ? `<img src="${esc(safeUrl(prof.avatarUrl))}" alt="" />` : esc(prof.avatar)}</div>
            <h3>${esc(prof.name)}</h3>
            <div class="fe-muted">${esc(prof.handle)} · ${esc(prof.role)}</div>
            <p class="fe-bio">${esc(prof.bio)}</p>
            <div class="fe-chip-row">${(prof.connectors || []).filter((c) => c.url || c.handle).map((c) => `<span class="fe-chip">${esc(c.label)}</span>`).join('') || '<span class="fe-muted">No links yet — open Profiles to link GitHub, Kaggle, Colab, Google SDK.</span>'}</div>
            <button type="button" class="fe-btn fe-btn-primary" id="fe-jump-prof">Edit Profile &amp; Links</button>
          </div>
        </aside>
        <section class="fe-feed-main">
          <form class="fe-card fe-composer" id="fe-post-form">
            <div class="fe-row">
              <select id="fe-post-kind" class="fe-input fe-select-sm">
                <option value="blueprint">Blueprint</option>
                <option value="video">Video</option>
                <option value="image">Image</option>
                <option value="blog">Blog</option>
                <option value="news">News</option>
                <option value="status">Status</option>
              </select>
              <input id="fe-post-title" class="fe-input" placeholder="Post title (video, blueprint, blog, or news)..." required />
            </div>
            <textarea id="fe-post-body" class="fe-input fe-ta" rows="2" placeholder="Share an update, research notes, or comment on AI news..."></textarea>
            <div class="fe-row">
              <input id="fe-post-media" class="fe-input" placeholder="Image / Video / YouTube URL (optional)" />
              <label class="fe-btn fe-file-btn">Upload<input id="fe-post-file" type="file" accept="image/*,video/*" hidden /></label>
              <input id="fe-post-tags" class="fe-input" placeholder="Tags: a2a, rust, colab" />
            </div>
            <textarea id="fe-post-code" class="fe-input fe-ta fe-mono" rows="2" placeholder="Blueprint JSON / code snippet (optional)"></textarea>
            <div class="fe-row fe-between">
              <span class="fe-muted" id="fe-post-status">Saved locally in browser · scriptable via A2A frontend_publish_post</span>
              <button type="submit" class="fe-btn fe-btn-primary">Publish Post</button>
            </div>
          </form>
          <div class="fe-filter-bar">${kinds.map((k) => `<button type="button" class="fe-pill ${feedFilter === k ? 'active' : ''}" data-fe-filter="${k}">${k.toUpperCase()}</button>`).join('')}</div>
          <div class="fe-post-list" id="fe-post-list">
            ${posts.map((p) => `
              <article class="fe-card fe-post" data-post-id="${esc(p.id)}">
                <div class="fe-post-head">
                  <div class="fe-avatar sm">${esc(p.authorAvatar || '🤖')}</div>
                  <div><strong>${esc(p.authorName)}</strong> <span class="fe-muted">${esc(p.authorHandle)} · ${esc(fmtTime(p.createdAt))}</span></div>
                  <span class="fe-kind">${esc(p.kind)}</span>
                </div>
                <h4>${esc(p.title)}</h4>
                ${p.body ? `<p class="fe-post-body">${esc(p.body)}</p>` : ''}
                ${renderMedia(p)}
                ${p.code ? `<pre class="fe-code">${esc(p.code)}</pre>` : ''}
                <div class="fe-chip-row">${(p.tags || []).map((t) => `<span class="fe-chip">#${esc(t)}</span>`).join('')}</div>
                <div class="fe-post-actions">
                  <button type="button" class="fe-btn" data-act="like">Like (${p.likes || 0})</button>
                  <button type="button" class="fe-btn" data-act="boost">Boost (${p.boosts || 0})</button>
                  <button type="button" class="fe-btn" data-act="bookmark">${p.bookmarked ? 'Saved' : 'Save'}</button>
                  ${p.code ? `<button type="button" class="fe-btn" data-act="ide">Send to IDE</button>` : ''}
                  <button type="button" class="fe-btn" data-act="del">Delete</button>
                </div>
                <div class="fe-comments">
                  ${(p.comments || []).map((c) => `<div class="fe-comment"><strong>${esc(c.author)}:</strong> ${esc(c.text)}</div>`).join('')}
                  <form class="fe-comment-form"><input class="fe-input" placeholder="Write a comment..." /><button type="submit" class="fe-btn">Post</button></form>
                </div>
              </article>`).join('') || '<div class="fe-card fe-muted">No posts in this filter yet. Publish the first one above!</div>'}
          </div>
        </section>
      </div>`;

    let uploadedMedia = '';
    stage.querySelector('#fe-jump-prof').addEventListener('click', () => setTab('profiles'));
    stage.querySelector('#fe-post-file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) { stage.querySelector('#fe-post-status').textContent = 'File > 3MB; paste a hosted URL instead.'; return; }
      const reader = new FileReader();
      reader.onload = () => {
        uploadedMedia = String(reader.result || '');
        if (file.type.startsWith('video/')) stage.querySelector('#fe-post-kind').value = 'video';
        else stage.querySelector('#fe-post-kind').value = 'image';
        stage.querySelector('#fe-post-status').textContent = `Attached ${file.name} (${Math.round(file.size / 1024)} KB)`;
      };
      reader.readAsDataURL(file);
    });
    stage.querySelector('#fe-post-form').addEventListener('submit', (e) => {
      e.preventDefault();
      D().publishPost({
        kind: stage.querySelector('#fe-post-kind').value,
        title: stage.querySelector('#fe-post-title').value,
        body: stage.querySelector('#fe-post-body').value,
        mediaUrl: stage.querySelector('#fe-post-media').value || uploadedMedia,
        tags: stage.querySelector('#fe-post-tags').value,
        code: stage.querySelector('#fe-post-code').value,
      });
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
      <div class="fe-card fe-prof-hero">
        <div class="fe-cover" style="background:${esc(prof.coverGrad)}">${prof.coverUrl ? `<img src="${esc(safeUrl(prof.coverUrl))}" alt="" />` : ''}</div>
        <div class="fe-prof-bar">
          <div class="fe-avatar lg">${prof.avatarUrl ? `<img src="${esc(safeUrl(prof.avatarUrl))}" alt="" />` : esc(prof.avatar)}</div>
          <div class="fe-prof-id">
            <h2>${esc(prof.name)}</h2>
            <div class="fe-muted">${esc(prof.handle)} · ${esc(prof.role)}</div>
          </div>
          <div class="fe-row">
            <select id="fe-prof-switch" class="fe-input fe-select-sm">${st.profiles.map((p) => `<option value="${esc(p.id)}" ${p.id === prof.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
            <button type="button" class="fe-btn fe-btn-primary" id="fe-import-card-btn">Import from A2A Card</button>
          </div>
        </div>
      </div>
      <div class="fe-two-col">
        <form class="fe-card" id="fe-prof-form">
          <h3>Agent / Creator Profile</h3>
          <div class="fe-grid-2">
            <label class="fe-field">Name<input id="fe-pf-name" class="fe-input" value="${esc(prof.name)}" /></label>
            <label class="fe-field">Handle<input id="fe-pf-handle" class="fe-input" value="${esc(prof.handle)}" /></label>
            <label class="fe-field">Avatar Emoji<input id="fe-pf-avatar" class="fe-input" value="${esc(prof.avatar)}" /></label>
            <label class="fe-field">Role<input id="fe-pf-role" class="fe-input" value="${esc(prof.role)}" /></label>
          </div>
          <label class="fe-field">A2A Agent Card URL<input id="fe-pf-a2a" class="fe-input" value="${esc(prof.a2aCardUrl)}" placeholder="http://127.0.0.1:8767/.well-known/agent.json" /></label>
          <label class="fe-field">Bio<textarea id="fe-pf-bio" class="fe-input fe-ta" rows="2">${esc(prof.bio)}</textarea></label>
          <label class="fe-field">Cover Gradient / CSS<input id="fe-pf-grad" class="fe-input" value="${esc(prof.coverGrad)}" /></label>
          <div class="fe-row fe-between"><span class="fe-muted" id="fe-pf-status">Edit links on the right to connect GitHub, Kaggle, Colab &amp; Google SDK.</span><button type="submit" class="fe-btn fe-btn-primary">Save Profile</button></div>
        </form>
        <div class="fe-card">
          <h3>Connected Platforms &amp; SDKs</h3>
          <div class="fe-conn-grid" id="fe-conn-grid">
            ${(prof.connectors || []).map((c, idx) => `
              <div class="fe-conn-tile ${c.url || c.handle ? 'linked' : ''}" data-idx="${idx}">
                <div class="fe-conn-top"><span class="fe-conn-icon">${esc(c.icon)}</span><strong>${esc(c.label)}</strong><span class="fe-conn-badge">${c.url || c.handle ? 'Linked' : 'Unlinked'}</span></div>
                <input class="fe-input fe-conn-handle" placeholder="@username / project" value="${esc(c.handle || '')}" />
                <input class="fe-input fe-conn-url" placeholder="https://..." value="${esc(c.url || '')}" />
                ${c.url && safeUrl(c.url) ? `<a class="fe-link" href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener">Open ↗</a>` : ''}
              </div>`).join('')}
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
        name: stage.querySelector('#fe-pf-name').value.trim(),
        handle: stage.querySelector('#fe-pf-handle').value.trim(),
        avatar: stage.querySelector('#fe-pf-avatar').value.trim() || '🤖',
        role: stage.querySelector('#fe-pf-role').value.trim(),
        a2aCardUrl: stage.querySelector('#fe-pf-a2a').value.trim(),
        bio: stage.querySelector('#fe-pf-bio').value.trim(),
        coverGrad: stage.querySelector('#fe-pf-grad').value.trim(),
        connectors,
      });
      render();
    });
    stage.querySelector('#fe-import-card-btn').addEventListener('click', async () => {
      const url = stage.querySelector('#fe-pf-a2a').value.trim() || 'http://127.0.0.1:8767/.well-known/agent.json';
      const stEl = stage.querySelector('#fe-pf-status');
      stEl.textContent = 'Fetching A2A Agent Card...';
      try {
        const card = await D().fetchA2ACard(url);
        D().saveProfile({
          name: card.name,
          bio: card.description || prof.bio,
          a2aCardUrl: url,
          skills: (card.skills || []).map((s) => s.id),
          verifiedLocal: url.includes('127.0.0.1') || url.includes('localhost'),
        });
        render();
      } catch (err) {
        stEl.textContent = `A2A fetch failed: ${err.message}`;
      }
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
            <span><strong>${esc(sp.name)}</strong> · Drag to orbit · Scroll to zoom · WASD fly · Click node</span>
            <button type="button" class="fe-btn" id="fe-cam-reset">Reset Cam</button>
          </div>
        </div>
        <aside class="fe-card fe-space-side">
          <h3>3D Space Builder</h3>
          <label class="fe-field">Active Space
            <select id="fe-space-select" class="fe-input">${st.spaces.map((s) => `<option value="${esc(s.id)}" ${s.id === sp.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
          </label>
          <label class="fe-field">Sky / Vibe Preset
            <select id="fe-space-sky" class="fe-input">${Object.entries(skies).map(([k, v]) => `<option value="${k}" ${sp.sky === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
          </label>
          <div class="fe-row">
            <select id="fe-add-type" class="fe-input fe-select-sm">
              <option value="portal">Portal Gate</option>
              <option value="monolith">Blueprint Monolith</option>
              <option value="screen">Video Screen</option>
              <option value="sphere">Holo Sphere</option>
              <option value="pillar">Neon Pillar</option>
              <option value="lattice">Node Lattice</option>
              <option value="ring">Orbit Ring</option>
            </select>
            <button type="button" class="fe-btn fe-btn-primary" id="fe-add-obj">+ Add Node</button>
          </div>
          ${sel ? `
            <div class="fe-obj-edit">
              <strong>Selected: ${esc(sel.label || sel.type)}</strong>
              <label class="fe-field">Label<input id="fe-obj-lbl" class="fe-input" value="${esc(sel.label || '')}" /></label>
              <label class="fe-field">Link URL (A2A / GitHub / Video)<input id="fe-obj-link" class="fe-input" value="${esc(sel.link || '')}" /></label>
              <div class="fe-row"><input id="fe-obj-col" type="color" value="${esc(sel.color || '#00f2ff')}" /><button type="button" class="fe-btn fe-btn-primary" id="fe-obj-save">Save</button><button type="button" class="fe-btn" id="fe-obj-del">Remove</button></div>
              ${sel.link && safeUrl(sel.link) ? `<a class="fe-link" href="${esc(safeUrl(sel.link))}" target="_blank" rel="noopener">Launch Link ↗</a>` : ''}
            </div>` : '<p class="fe-muted">Click any 3D object in the room to inspect, edit, or launch its link.</p>'}
          <div class="fe-row">
            <button type="button" class="fe-btn" id="fe-space-new">+ New Space</button>
            <button type="button" class="fe-btn" id="fe-space-ide">JSON → IDE</button>
          </div>
        </aside>
      </div>`;

    const canvas = stage.querySelector('#fe-space-canvas');
    spaceCtrl = P().mountSpaceCanvas(canvas, () => D().getActiveSpace(), (obj) => { selectedObjId = obj.id; render(); });
    stage.querySelector('#fe-cam-reset').addEventListener('click', () => spaceCtrl && spaceCtrl.resetCamera());
    stage.querySelector('#fe-space-select').addEventListener('change', (e) => { D().setActiveSpace(e.target.value); selectedObjId = null; render(); });
    stage.querySelector('#fe-space-sky').addEventListener('change', (e) => { D().saveSpace({ id: sp.id, sky: e.target.value }); if (spaceCtrl) spaceCtrl.redraw(); });
    stage.querySelector('#fe-add-obj').addEventListener('click', () => {
      const type = stage.querySelector('#fe-add-type').value;
      const obj = { id: `obj_${Date.now().toString(36)}`, type, label: `New ${type}`, x: Math.round((Math.random() - 0.5) * 8 * 10) / 10, y: 1.4, z: Math.round((-1 - Math.random() * 6) * 10) / 10, color: '#00f2ff', scale: 1.0, link: '' };
      D().saveSpace({ id: sp.id, objects: (sp.objects || []).concat(obj) });
      selectedObjId = obj.id;
      render();
    });
    stage.querySelector('#fe-space-new').addEventListener('click', () => {
      D().saveSpace({ name: `Space #${st.spaces.length + 1}`, sky: 'vapor-grid', objects: [{ id: `obj_${Date.now().toString(36)}`, type: 'portal', label: 'Entry Gate', x: 0, y: 1.6, z: -5, color: '#00f2ff', scale: 1.3, link: '' }] });
      selectedObjId = null;
      render();
    });
    stage.querySelector('#fe-space-ide').addEventListener('click', () => {
      sendBlueprintToIde({ title: sp.name, code: JSON.stringify(sp, null, 2) });
    });
    if (sel) {
      stage.querySelector('#fe-obj-save').addEventListener('click', () => {
        const objs = sp.objects.map((o) => o.id === sel.id ? Object.assign({}, o, { label: stage.querySelector('#fe-obj-lbl').value.trim(), link: stage.querySelector('#fe-obj-link').value.trim(), color: stage.querySelector('#fe-obj-col').value }) : o);
        D().saveSpace({ id: sp.id, objects: objs });
        render();
      });
      stage.querySelector('#fe-obj-del').addEventListener('click', () => {
        D().saveSpace({ id: sp.id, objects: sp.objects.filter((o) => o.id !== sel.id) });
        selectedObjId = null;
        render();
      });
    }
  }

  function renderGuiStudio(stage) {
    const mod = D().getState().guiMod;
    stage.innerHTML = `
      <div class="fe-two-col">
        <form class="fe-card" id="fe-gui-form">
          <h3>GUI Studio — Pimp Out Construct U</h3>
          <p class="fe-muted">Live CSS mods apply instantly to the main Construct U chat &amp; composer. Stored locally — never breaks your saved theme.</p>
          <label class="fe-row"><input type="checkbox" id="fe-g-on" ${mod.enabled ? 'checked' : ''} /> <strong>Enable Custom GUI Mod</strong></label>
          <div class="fe-grid-2">
            <label class="fe-field">Accent Primary<input type="color" id="fe-g-a" value="${esc(mod.accentA)}" /></label>
            <label class="fe-field">Accent Secondary<input type="color" id="fe-g-b" value="${esc(mod.accentB)}" /></label>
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
          <label class="fe-field">Custom Header Tagline (optional)<input id="fe-g-tag" class="fe-input" value="${esc(mod.tagline || '')}" placeholder="e.g. Lab Edition" /></label>
          <div class="fe-row">
            <button type="submit" class="fe-btn fe-btn-primary">Apply Live</button>
            <button type="button" class="fe-btn" id="fe-g-reset">Reset to Stock</button>
          </div>
        </form>
        <div class="fe-card">
          <h3>Agent GUI Mod JSON</h3>
          <p class="fe-muted">AI agents can apply custom skins directly via <code>window.ConstructUFrontEnd.applyGuiMod({...})</code>.</p>
          <pre class="fe-code">${esc(JSON.stringify(mod, null, 2))}</pre>
          <div class="fe-preview-box" style="border-radius:${mod.radius}px;background:linear-gradient(120deg,${esc(mod.accentA)}22,${esc(mod.accentB)}22);border:1px solid ${esc(mod.accentA)}66">
            <strong>Live Preview Card</strong>
            <div class="fe-muted">Radius ${mod.radius}px · Blur ${mod.blur}px · ${esc(mod.font)}</div>
          </div>
        </div>
      </div>`;

    stage.querySelector('#fe-gui-form').addEventListener('submit', (e) => {
      e.preventDefault();
      D().applyGuiMod({
        enabled: stage.querySelector('#fe-g-on').checked,
        accentA: stage.querySelector('#fe-g-a').value,
        accentB: stage.querySelector('#fe-g-b').value,
        radius: Number(stage.querySelector('#fe-g-r').value),
        blur: Number(stage.querySelector('#fe-g-bl').value),
        font: stage.querySelector('#fe-g-font').value,
        tagline: stage.querySelector('#fe-g-tag').value.trim(),
      });
      render();
    });
    stage.querySelector('#fe-g-reset').addEventListener('click', () => { D().resetGuiMod(); render(); });
  }

  function renderA2AHub(stage) {
    const st = D().getState();
    stage.innerHTML = `
      <div class="fe-two-col">
        <div class="fe-card">
          <h3>A2A 0.2.5 Peer Network</h3>
          <form class="fe-row" id="fe-peer-form">
            <input id="fe-peer-url" class="fe-input" placeholder="https://peer/.well-known/agent.json" value="http://127.0.0.1:8767/.well-known/agent.json" />
            <button type="submit" class="fe-btn fe-btn-primary">Discover</button>
          </form>
          <div class="fe-peer-list">
            ${(st.peers || []).map((p) => `<div class="fe-peer-row"><div><strong>${esc(p.name)}</strong><div class="fe-muted fe-mono">${esc(p.url)}</div></div><span class="fe-chip">${esc(p.status || 'saved')}</span></div>`).join('')}
          </div>
          <pre class="fe-code" id="fe-a2a-out">Click "Discover" or run a live A2A task on the right.</pre>
        </div>
        <div class="fe-card">
          <h3>Live A2A Task Runner (<code>message/send</code>)</h3>
          <label class="fe-field">Target Agent Card URL<input id="fe-task-url" class="fe-input" value="http://127.0.0.1:8767/.well-known/agent.json" /></label>
          <label class="fe-field">Skill / Tool
            <select id="fe-task-skill" class="fe-input">
              <option value="get_state">get_state</option>
              <option value="get_git_graph">get_git_graph</option>
              <option value="get_diagnostics">get_diagnostics</option>
              <option value="frontend_get_profile">frontend_get_profile</option>
              <option value="list_receipts">list_receipts</option>
            </select>
          </label>
          <button type="button" class="fe-btn fe-btn-primary" id="fe-task-send">Send A2A Task</button>
          <pre class="fe-code" id="fe-task-out">Ready.</pre>
        </div>
      </div>`;

    stage.querySelector('#fe-peer-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = stage.querySelector('#fe-peer-url').value.trim();
      const out = stage.querySelector('#fe-a2a-out');
      out.textContent = `Fetching ${url}...`;
      try {
        const card = await D().fetchA2ACard(url);
        D().addPeer({ url, name: card.name, status: `${(card.skills || []).length} skills`, lastPing: new Date().toISOString() });
        out.textContent = JSON.stringify({ name: card.name, version: card.version, protocolVersion: card.protocolVersion, url: card.url, skillCount: (card.skills || []).length }, null, 2);
      } catch (err) {
        out.textContent = `Failed: ${err.message} (make sure mcp_bridge.py is running or CORS is enabled on remote peer).`;
      }
    });
    stage.querySelector('#fe-task-send').addEventListener('click', async () => {
      const url = stage.querySelector('#fe-task-url').value.trim();
      const skill = stage.querySelector('#fe-task-skill').value;
      const out = stage.querySelector('#fe-task-out');
      out.textContent = `Sending A2A message/send → ${skill}...`;
      try {
        const res = await D().sendA2ATask(url, skill, {});
        out.textContent = JSON.stringify(res, null, 2).slice(0, 4000);
      } catch (err) {
        out.textContent = `Error: ${err.message}`;
      }
    });
  }

  function setTab(tab) {
    activeTab = tab;
    render();
  }

  function open(tab) {
    buildShell();
    if (tab) activeTab = tab;
    P().playPortalWarp('in', () => {
      overlay.classList.remove('hidden');
      render();
    });
  }

  function close() {
    if (!overlay || overlay.classList.contains('hidden')) return;
    destroySpace();
    P().playPortalWarp('out', () => {
      overlay.classList.add('hidden');
    });
  }

  function wireTrigger() {
    const btn = document.getElementById('open-frontend-btn');
    if (btn) btn.addEventListener('click', () => open());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireTrigger);
  else wireTrigger();

  global.ConstructUFrontEnd = {
    open,
    close,
    setTab,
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
