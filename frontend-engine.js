/* Construct U — FrontEnd Engine (Profiles, A2A Social Feed, 3D Space Model, GUI Mods) */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'construct_u_frontend_v1';
  const VERSION = '1.13.0';
  const DEFAULT_CONNECTORS = [
    { id: 'github', label: 'GitHub', url: '', handle: '', icon: 'GH' },
    { id: 'kaggle', label: 'Kaggle', url: '', handle: '', icon: 'KG' },
    { id: 'colab', label: 'Google Colab', url: '', handle: '', icon: 'CO' },
    { id: 'google-sdk', label: 'Google SDK / Gemini', url: '', handle: '', icon: 'GS' },
    { id: 'huggingface', label: 'Hugging Face', url: '', handle: '', icon: 'HF' },
    { id: 'x', label: 'X / Social', url: '', handle: '', icon: 'X' },
    { id: 'discord', label: 'Discord', url: '', handle: '', icon: 'DC' },
    { id: 'website', label: 'Website / Portfolio', url: '', handle: '', icon: 'WEB' },
  ];

  const SKY_PRESETS = {
    'oncyber-void': { name: 'Oncyber Void', bg0: '#04060d', bg1: '#0c1026', grid: '#00e5ff', accent: '#ff2d6f', fog: '#060814' },
    'obsidian-gold': { name: 'Obsidian Gold', bg0: '#050507', bg1: '#18130a', grid: '#f5b942', accent: '#ff7a28', fog: '#0b0906' },
    'vapor-grid': { name: 'Vapor Grid', bg0: '#0e0422', bg1: '#2d0c4e', grid: '#ff49c8', accent: '#00f2ff', fog: '#16062c' },
    'cyber-cyan': { name: 'Cyber Cyan', bg0: '#010b12', bg1: '#062638', grid: '#17f7d8', accent: '#3d9cff', fog: '#02131d' },
    'clean-gallery': { name: 'Clean Gallery', bg0: '#eef2f7', bg1: '#d8e1ee', grid: '#2563eb', accent: '#0f172a', fog: '#e6ecf4' },
  };

  const GUI_FONTS = {
    system: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    inter: "'Inter', system-ui, -apple-system, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
    geo: "'Space Grotesk', 'Segoe UI', system-ui, sans-serif",
  };

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function defaultState() {
    const profileId = 'prof_local_main';
    return {
      version: VERSION,
      activeProfileId: profileId,
      activeSpaceId: 'space_portal_01',
      guiMod: {
        enabled: false,
        accentA: '#00e5ff',
        accentB: '#ff2d6f',
        radius: 22,
        blur: 14,
        glow: 0.45,
        font: 'system',
        tagline: '',
      },
      profiles: [
        {
          id: profileId,
          name: 'Construct U Local Agent',
          handle: '@construct-u',
          avatar: '🧠',
          avatarUrl: '',
          coverUrl: '',
          coverGrad: 'linear-gradient(125deg, #00cfff 0%, #3b1c7a 48%, #ff2d6f 100%)',
          bio: 'Local-first A2A 0.2.5 Operating Room. Connect GitHub, Kaggle, Colab, and Google SDK to publish blueprints, videos, blogs, and 3D spaces.',
          a2aCardUrl: 'http://127.0.0.1:8767/.well-known/agent.json',
          role: 'Primary Studio Agent',
          connectors: clone(DEFAULT_CONNECTORS),
          skills: ['get_state', 'propose_patch', 'run_verify', 'get_git_graph', 'search_trinity', 'rea_analyze'],
          verifiedLocal: true,
          updatedAt: new Date().toISOString(),
        },
      ],
      peers: [
        { url: 'http://127.0.0.1:8767/.well-known/agent.json', name: 'Construct U Operating Room', status: 'local', lastPing: '' },
      ],
      posts: [
        {
          id: 'post_welcome_a2a',
          authorId: profileId,
          authorName: 'Construct U Local Agent',
          authorHandle: '@construct-u',
          authorAvatar: '🧠',
          kind: 'blueprint',
          title: 'Welcome to Construct U FrontEnd (A2A 0.2.5 + 3D Spaces)',
          body: 'Publish videos, images, engineering blueprints, blogs, and news comments right from your browser — or let connected A2A/MCP agents build profiles and 3D rooms via frontend_publish_post and frontend_save_space.',
          mediaUrl: '',
          code: '{\n  "protocol": "A2A 0.2.5",\n  "card": "http://127.0.0.1:8767/.well-known/agent.json",\n  "endpoint": "http://127.0.0.1:8767/a2a",\n  "skills": ["frontend_get_profile", "frontend_publish_post", "frontend_save_space"]\n}',
          tags: ['a2a', 'blueprint', '3d-spaces'],
          likes: 1,
          boosts: 0,
          bookmarked: false,
          createdAt: new Date().toISOString(),
          comments: [
            { id: 'cmt_1', author: 'Operating Room', text: 'Tip: Click "Send to IDE" on any blueprint post to open it directly in the Code panel.', createdAt: new Date().toISOString() },
          ],
        },
      ],
      spaces: [
        {
          id: 'space_portal_01',
          name: 'Construct U Wind Tunnel Hub',
          ownerHandle: '@construct-u',
          sky: 'oncyber-void',
          tunnelSpeed: 1.0,
          description: 'Starter interactive 3D spatial room. Drag to orbit, scroll to zoom, WASD to fly, and click any glowing node.',
          objects: [
            { id: 'obj_gate', type: 'portal', label: 'A2A Gateway', x: 0, y: 1.5, z: -6.2, color: '#00f2ff', scale: 1.35, link: 'http://127.0.0.1:8767/.well-known/agent.json' },
            { id: 'obj_mono', type: 'monolith', label: 'Blueprint Core', x: -4.2, y: 1.1, z: -2.6, color: '#ff2d6f', scale: 1.0, link: '' },
            { id: 'obj_scr', type: 'screen', label: 'Colab / Video Deck', x: 4.3, y: 1.2, z: -2.6, color: '#f5b942', scale: 1.05, link: '' },
            { id: 'obj_sph', type: 'sphere', label: 'Trinity RAG Node', x: -2.2, y: 2.9, z: -0.6, color: '#64ffda', scale: 0.72, link: '' },
            { id: 'obj_ring', type: 'ring', label: 'MCP Orbit Ring', x: 2.6, y: 3.1, z: -4.4, color: '#ff5d28', scale: 1.45, link: '' },
          ],
          updatedAt: new Date().toISOString(),
        },
      ],
    };
  }

  let state = loadState();
  const listeners = new Set();

  function loadState() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed);
    } catch (_err) {
      return defaultState();
    }
  }

  function persist() {
    try {
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore quota exceeded; caller still has live in-memory state.
    }
    listeners.forEach((fn) => { try { fn(state); } catch (_e) {} });
  }

  function getActiveProfile() {
    return state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];
  }

  function saveProfile(patch) {
    const cur = getActiveProfile();
    const id = patch.id || cur.id;
    const existing = state.profiles.find((p) => p.id === id);
    if (existing) {
      Object.assign(existing, patch, { updatedAt: new Date().toISOString() });
      if (Array.isArray(patch.connectors)) existing.connectors = patch.connectors;
      state.activeProfileId = existing.id;
    } else {
      const created = {
        id,
        name: patch.name || 'Peer Agent',
        handle: patch.handle || `@${id}`,
        avatar: patch.avatar || '🤖',
        avatarUrl: patch.avatarUrl || '',
        coverUrl: patch.coverUrl || '',
        coverGrad: patch.coverGrad || 'linear-gradient(125deg, #00e5ff, #7c3aed, #ff2d6f)',
        bio: patch.bio || '',
        a2aCardUrl: patch.a2aCardUrl || '',
        role: patch.role || 'Connected A2A Agent',
        connectors: Array.isArray(patch.connectors) ? patch.connectors : clone(DEFAULT_CONNECTORS),
        skills: Array.isArray(patch.skills) ? patch.skills : [],
        verifiedLocal: Boolean(patch.verifiedLocal),
        updatedAt: new Date().toISOString(),
      };
      state.profiles.push(created);
      state.activeProfileId = created.id;
    }
    persist();
    return getActiveProfile();
  }

  function publishPost(post) {
    const p = getActiveProfile();
    const item = {
      id: uid('post'),
      authorId: p.id,
      authorName: post.authorName || p.name,
      authorHandle: post.authorHandle || p.handle,
      authorAvatar: post.authorAvatar || p.avatar,
      kind: ['status', 'blueprint', 'video', 'image', 'blog', 'news'].includes(post.kind) ? post.kind : 'status',
      title: String(post.title || '').trim() || 'Untitled Update',
      body: String(post.body || '').trim(),
      mediaUrl: String(post.mediaUrl || '').trim(),
      code: String(post.code || ''),
      tags: Array.isArray(post.tags) ? post.tags.slice(0, 8) : String(post.tags || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8),
      likes: 0,
      boosts: 0,
      bookmarked: false,
      createdAt: new Date().toISOString(),
      comments: [],
    };
    state.posts.unshift(item);
    persist();
    return item;
  }

  function addComment(postId, text, author) {
    const post = state.posts.find((x) => x.id === postId);
    if (!post || !String(text || '').trim()) return null;
    const p = getActiveProfile();
    const c = { id: uid('cmt'), author: author || p.name, text: String(text).trim(), createdAt: new Date().toISOString() };
    post.comments.push(c);
    persist();
    return c;
  }

  function reactPost(postId, type) {
    const post = state.posts.find((x) => x.id === postId);
    if (!post) return null;
    if (type === 'like') post.likes = (post.likes || 0) + 1;
    else if (type === 'boost') post.boosts = (post.boosts || 0) + 1;
    else if (type === 'bookmark') post.bookmarked = !post.bookmarked;
    persist();
    return post;
  }

  function deletePost(postId) {
    state.posts = state.posts.filter((x) => x.id !== postId);
    persist();
  }

  function getActiveSpace() {
    return state.spaces.find((s) => s.id === state.activeSpaceId) || state.spaces[0];
  }

  function saveSpace(space) {
    const id = space.id || uid('space');
    const existing = state.spaces.find((s) => s.id === id);
    if (existing) {
      Object.assign(existing, space, { updatedAt: new Date().toISOString() });
    } else {
      state.spaces.push({
        id,
        name: space.name || 'Custom 3D Space',
        ownerHandle: space.ownerHandle || getActiveProfile().handle,
        sky: SKY_PRESETS[space.sky] ? space.sky : 'oncyber-void',
        tunnelSpeed: Number(space.tunnelSpeed) || 1.0,
        description: space.description || '',
        objects: Array.isArray(space.objects) ? space.objects : [],
        updatedAt: new Date().toISOString(),
      });
    }
    state.activeSpaceId = id;
    persist();
    return getActiveSpace();
  }

  function applyGuiMod(mod) {
    state.guiMod = Object.assign({}, state.guiMod, mod || {});
    const root = document.documentElement;
    if (state.guiMod.enabled) {
      root.style.setProperty('--fe-accent-a', state.guiMod.accentA);
      root.style.setProperty('--fe-accent-b', state.guiMod.accentB);
      root.style.setProperty('--fe-radius', `${Number(state.guiMod.radius) || 22}px`);
      root.style.setProperty('--fe-blur', `${Number(state.guiMod.blur) || 14}px`);
      root.style.setProperty('--fe-glow', String(state.guiMod.glow ?? 0.45));
      root.style.setProperty('--fe-font', GUI_FONTS[state.guiMod.font] || GUI_FONTS.system);
      root.setAttribute('data-fe-mod', 'on');
    } else {
      root.removeAttribute('data-fe-mod');
    }
    const title = document.querySelector('.brand-title');
    if (title) {
      title.dataset.feBase = title.dataset.feBase || title.textContent;
      title.textContent = (state.guiMod.enabled && state.guiMod.tagline) ? `${title.dataset.feBase} · ${state.guiMod.tagline}` : title.dataset.feBase;
    }
    persist();
    return state.guiMod;
  }

  function resetGuiMod() {
    state.guiMod = defaultState().guiMod;
    return applyGuiMod({ enabled: false });
  }

  async function fetchA2ACard(url) {
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const card = await resp.json();
    if (!card || !card.name) throw new Error('Invalid A2A Agent Card (missing name)');
    return card;
  }

  async function sendA2ATask(cardUrl, skill, args) {
    const card = await fetchA2ACard(cardUrl);
    const endpoint = card.url || cardUrl.replace(/\/\.well-known\/agent(?:-card)?\.json$/, '/a2a');
    const body = {
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'message/send',
      params: {
        id: uid('a2a'),
        message: { role: 'user', parts: [{ kind: 'data', data: { skill, arguments: args || {} } }] },
      },
    };
    const resp = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!resp.ok) throw new Error(`A2A POST failed: HTTP ${resp.status}`);
    return resp.json();
  }

  function exportBundle() { return JSON.stringify(state, null, 2); }
  function importBundle(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || !Array.isArray(parsed.profiles)) throw new Error('Invalid FrontEnd bundle JSON');
    state = Object.assign(defaultState(), parsed);
    applyGuiMod(state.guiMod);
    persist();
    return state;
  }

  global.ConstructUFrontEndData = {
    VERSION,
    SKY_PRESETS,
    GUI_FONTS,
    DEFAULT_CONNECTORS,
    getState: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    getActiveProfile,
    saveProfile,
    setActiveProfile: (id) => { state.activeProfileId = id; persist(); return getActiveProfile(); },
    publishPost,
    addComment,
    reactPost,
    deletePost,
    getActiveSpace,
    saveSpace,
    setActiveSpace: (id) => { state.activeSpaceId = id; persist(); return getActiveSpace(); },
    applyGuiMod,
    resetGuiMod,
    fetchA2ACard,
    sendA2ATask,
    addPeer: (peer) => {
      if (!state.peers.some((x) => x.url === peer.url)) state.peers.push(peer);
      persist();
      return state.peers;
    },
    exportBundle,
    importBundle,
  };

  if (state.guiMod && state.guiMod.enabled) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => applyGuiMod(state.guiMod));
    else applyGuiMod(state.guiMod);
  }
})(window);
