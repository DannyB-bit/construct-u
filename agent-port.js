/* Construct U — Agent Control Port v1.3.0 (window.ConstructUAgentPort)
 * Provides:
 *   1. Single deterministic JSON workspace snapshot (getSnapshot)
 *   2. Fail-closed exact target/replacement patching (applyVerifiedPatch)
 *   3. Atomic multi-file checkpoints & rollback (createCheckpoint / rollbackCheckpoint)
 *   4. Verified-only RSI promotion (stages errors, commits ONLY after exitCode===0 SHA-256 receipt)
 *   5. Unified JSON command dispatcher for any external AI agent (dispatch)
 */
(function (root) {
  'use strict';

  const STORE_CKPT = 'cu-agent-checkpoints-v1';
  const STORE_PENDING = 'cu-agent-pending-rsi-v1';
  const MAX_CHECKPOINTS = 20;

  let hostAdapter = null;
  let checkpoints = readStore(STORE_CKPT, []);
  let pendingLessons = readStore(STORE_PENDING, {});
  const listeners = new Set();

  function readStore(k, fb) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
      return raw ? JSON.parse(raw) : fb;
    } catch { return fb; }
  }
  function writeStore(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, JSON.stringify(v)); }
    catch (err) { console.warn('ConstructUAgentPort storage error:', err); }
  }
  function emit() {
    listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
  }

  function mods() {
    return {
      langs: root.ConstructULangs || null,
      targets: root.ConstructUTargets || null,
      orSuite: root.ConstructUOR || null,
      rag: root.ConstructULangRAG || null,
      rsi: root.ConstructULangRSI || null,
      surgeon: root.ConstructUSurgeon || null,
      know: root.ConstructUKnowledge || null,
      dbg: root.ConstructUDebugger || null
    };
  }

  function bindHost(adapter) {
    hostAdapter = adapter;
  }

  function requireHost() {
    if (!hostAdapter) throw new Error('AgentPort host adapter not bound.');
    return hostAdapter;
  }

  /* 1. ATOMIC MULTI-FILE CHECKPOINTS & ROLLBACK */
  async function createCheckpoint(label = 'manual') {
    const h = requireHost();
    const { surgeon, orSuite } = mods();
    const files = h.getFiles().map((f) => ({ id: f.id, name: f.name, content: f.content }));
    const digestInput = files.map((f) => `${f.name}:${f.content.length}:${f.content}`).join('\n---\n');
    const sha256 = surgeon ? await surgeon.hashText(digestInput) : `len:${digestInput.length}`;
    const ckpt = {
      id: `ckpt_${Date.now().toString(36)}_${sha256.slice(0, 6)}`,
      ts: new Date().toISOString(),
      label: String(label || 'checkpoint').trim(),
      activeId: h.getActiveId(),
      fileCount: files.length,
      sha256,
      files
    };
    checkpoints.unshift(ckpt);
    if (checkpoints.length > MAX_CHECKPOINTS) checkpoints.length = MAX_CHECKPOINTS;
    writeStore(STORE_CKPT, checkpoints);
    orSuite?.log?.add('checkpoint', 'saved', `${ckpt.label} (${ckpt.fileCount} files · sha:${sha256.slice(0, 8)})`);
    emit();
    return ckpt;
  }

  function rollbackCheckpoint(id) {
    const h = requireHost();
    const { orSuite } = mods();
    const ckpt = checkpoints.find((c) => c.id === id);
    if (!ckpt) throw new Error(`Checkpoint not found: ${id}`);
    h.restoreFiles(ckpt.files.map((f) => ({ ...f })), ckpt.activeId);
    orSuite?.log?.add('checkpoint', 'rollback', `${ckpt.label} (${ckpt.id})`);
    emit();
    return ckpt;
  }

  function removeCheckpoint(id) {
    const before = checkpoints.length;
    checkpoints = checkpoints.filter((c) => c.id !== id);
    if (checkpoints.length === before) return false;
    writeStore(STORE_CKPT, checkpoints);
    emit();
    return true;
  }

  /* 2. VERIFIED-ONLY RSI PROMOTION */
  function stagePendingLesson(langId, { query, summary, filename = '' }) {
    const id = String(langId || '').trim().toLowerCase();
    if (!id || !summary) return null;
    if (!pendingLessons[id]) pendingLessons[id] = [];
    const item = {
      id: `pend_${Date.now().toString(36)}`,
      ts: new Date().toISOString(),
      query: String(query || '').trim(),
      summary: String(summary).trim().slice(0, 420),
      filename: String(filename || '')
    };
    pendingLessons[id].push(item);
    if (pendingLessons[id].length > 10) pendingLessons[id].shift();
    writeStore(STORE_PENDING, pendingLessons);
    mods().orSuite?.log?.add(`${id}-expert`, 'rsi-staged', `awaiting exit=0 receipt (${item.filename || id})`);
    emit();
    return item;
  }

  function promoteIfVerified(langId, receipt) {
    const id = String(langId || '').trim().toLowerCase();
    if (!receipt || Number(receipt.exitCode) !== 0 || !receipt.invariantsPassed) {
      return { promoted: 0, reason: 'receipt not clean (requires exitCode=0 & invariantsPassed=true)' };
    }
    const queue = pendingLessons[id] || [];
    if (!queue.length) return { promoted: 0, reason: 'no pending lessons' };
    const { rsi, orSuite } = mods();
    const h = hostAdapter;
    const files = h ? h.getFiles() : [];
    let promoted = 0;
    for (const item of queue) {
      if (rsi) {
        rsi.runCycle(id, item.query || item.filename || id, files, `VERIFIED [sha:${String(receipt.sha256 || '').slice(0, 12)}, exit=0]: ${item.summary}`);
        promoted++;
      }
    }
    delete pendingLessons[id];
    writeStore(STORE_PENDING, pendingLessons);
    orSuite?.log?.add(`${id}-expert`, 'rsi-promoted', `${promoted} verified lesson(s) committed [sha:${String(receipt.sha256 || '').slice(0, 8)}]`);
    emit();
    return { promoted, sha256: receipt.sha256 };
  }

  /* 3. FAIL-CLOSED EXACT PATCHING */
  function applyVerifiedPatch({ agentId = 'external-agent', filename, target = null, replacement = '', fullContent = null, replaceAll = false }) {
    const h = requireHost();
    const { orSuite, surgeon } = mods();
    if (!filename) throw new Error('filename is required.');
    const foundAgent = orSuite?.agents?.list().find((a) => a.id === agentId.toLowerCase() || a.name === agentId);
    if (foundAgent && surgeon && !surgeon.checkPermission(foundAgent, 'propose_diff')) {
      orSuite?.log?.add(foundAgent.name, 'patch-denied', `lacks propose_diff for ${filename}`);
      throw new Error(`Agent "${foundAgent.name}" lacks propose_diff privilege.`);
    }

    const existing = h.getFiles().find((f) => f.name === filename);
    let nextContent;
    if (typeof target === 'string' && target.length > 0) {
      if (!existing) throw new Error(`File not found for exact patch: ${filename}`);
      const firstIdx = existing.content.indexOf(target);
      if (firstIdx === -1) throw new Error(`Exact target not found in ${filename} (refusing silent drift).`);
      if (!replaceAll && existing.content.indexOf(target, firstIdx + 1) !== -1) {
        throw new Error(`Ambiguous target: matches multiple places in ${filename}. Provide more context or replaceAll:true.`);
      }
      nextContent = replaceAll ? existing.content.split(target).join(replacement) : existing.content.slice(0, firstIdx) + replacement + existing.content.slice(firstIdx + target.length);
    } else if (typeof fullContent === 'string') {
      nextContent = fullContent;
    } else {
      throw new Error('Provide either exact { target, replacement } or { fullContent }.');
    }

    if (orSuite?.agents?.proposePatch) {
      orSuite.agents.proposePatch(filename, nextContent, foundAgent ? foundAgent.name : agentId);
    } else {
      h.proposePatch(filename, nextContent, foundAgent ? foundAgent.name : agentId);
    }
    return { ok: true, filename, bytes: nextContent.length };
  }

  /* 4. SINGLE DETERMINISTIC JSON WORKSPACE SNAPSHOT */
  async function getSnapshot() {
    const h = requireHost();
    const { langs, targets, orSuite, rag, rsi, surgeon, know, dbg } = mods();
    const files = h.getFiles();
    const active = files.find((f) => f.id === h.getActiveId()) || files[0] || null;
    const activeLang = active && langs ? langs.resolveByFilename(active.name) : { id: 'txt', name: 'Text' };
    const scannedDeps = orSuite ? orSuite.scanDependencies(files) : [];
    const depAudit = know ? know.auditManifests(files, scannedDeps) : { missing: [], ok: [] };

    const fileEntries = [];
    for (const f of files) {
      const fl = langs ? langs.resolveByFilename(f.name) : { id: 'txt' };
      const sha256 = surgeon ? await surgeon.hashText(f.content) : null;
      fileEntries.push({ id: f.id, name: f.name, lang: fl.id, bytes: f.content.length, dirty: h.isDirty(f.id), sha256 });
    }

    const activeInv = active && surgeon ? surgeon.evaluateInvariants(activeLang.id, active.content) : null;
    const pack = rag ? rag.getPack(activeLang.id) : null;
    const graph = rsi ? rsi.buildGraph(activeLang.id, files) : null;

    return {
      version: '1.11.0',
      ts: new Date().toISOString(),
      theme: h.getTheme(),
      osTarget: targets ? targets.get(h.getTargetId()) : null,
      bridge: h.getBridgeStatus(),
      activeFile: active ? {
        id: active.id,
        name: active.name,
        lang: activeLang.id,
        langName: activeLang.name,
        cursor: h.getCursor(),
        selectionLength: h.getSelection().length,
        invariants: activeInv,
        diagnostics: dbg ? dbg.analyzeLive(activeLang.id, active.content, surgeon) : [],
        breakpoints: dbg ? dbg.listBreakpoints(active.name) : [],
        lastGreen: dbg ? dbg.getLastGreen(active.name) : null
      } : null,
      files: fileEntries,
      deps: { total: scannedDeps.length, missing: depAudit.missing.map((m) => ({ name: m.name, lang: m.lang, installCmd: m.installCmd })) },
      expert: pack ? { id: pack.id, docsUrl: pack.docsUrl, testCmd: pack.testCmd, lintCmd: pack.lintCmd, ragChunks: pack.chunks.length, rsiCycles: graph ? graph.cycles : 0, graphNodes: graph ? graph.nodes.length : 0, graphEdges: graph ? graph.edges.length : 0 } : null,
      pendingLessons: Object.entries(pendingLessons).map(([lang, list]) => ({ lang, count: list.length })),
      checkpoints: checkpoints.slice(0, 8).map(({ id, ts, label, fileCount, sha256 }) => ({ id, ts, label, fileCount, sha256 })),
      recentReceipts: surgeon ? surgeon.listReceipts().slice(0, 8) : [],
      mcpServers: orSuite ? orSuite.mcp.list().map((s) => ({ id: s.id, name: s.name, url: s.url, status: s.status })) : [],
      connectedAgents: orSuite ? orSuite.agents.list() : []
    };
  }

  /* 5. UNIFIED HEADLESS AGENT COMMAND DISPATCHER */
  async function dispatch(cmd) {
    if (!cmd || typeof cmd !== 'object' || !cmd.action) throw new Error('Command requires { action }.');
    const h = requireHost();
    const { langs, orSuite, rag, surgeon, dbg } = mods();
    switch (cmd.action) {
      case 'get_state': return getSnapshot();
      case 'read_file': {
        const f = h.getFiles().find((x) => x.name === cmd.filename || x.id === cmd.id);
        if (!f) throw new Error(`File not found: ${cmd.filename || cmd.id}`);
        return { ...f };
      }
      case 'get_diagnostics': {
        const f = h.getFiles().find((x) => x.name === cmd.filename) || h.getFiles().find((x) => x.id === h.getActiveId()) || h.getFiles()[0];
        if (!f) return { ok: true, diagnostics: [] };
        const fl = langs ? langs.resolveByFilename(f.name) : { id: 'txt' };
        return { ok: true, filename: f.name, lang: fl.id, diagnostics: dbg ? dbg.analyzeLive(fl.id, f.content, surgeon) : [] };
      }
      case 'list_breakpoints':
        return { ok: true, breakpoints: dbg ? dbg.listBreakpoints(cmd.filename) : {} };
      case 'toggle_breakpoint': {
        if (!dbg) throw new Error('Debugger module unavailable.');
        const fn = cmd.filename || (h.getFiles().find((x) => x.id === h.getActiveId()) || {}).name;
        return { ok: true, filename: fn, breakpoints: dbg.toggleBreakpoint(fn, cmd.line) };
      }
      case 'get_last_green': {
        const fn = cmd.filename || (h.getFiles().find((x) => x.id === h.getActiveId()) || {}).name;
        return { ok: true, filename: fn, lastGreen: dbg ? dbg.getLastGreen(fn) : null };
      }
      case 'propose_transaction': {
        if (!dbg) throw new Error('Debugger module unavailable.');
        return dbg.proposeTransaction(cmd, {
          agentPort: api, surgeon, orSuite, langs,
          getFiles: h.getFiles, restoreFiles: h.restoreFiles
        });
      }
      case 'get_git_graph': {
        if (typeof fetch !== 'undefined') {
          try {
            const r = await fetch('http://127.0.0.1:8766/git/graph');
            const g = await r.json();
            if (g && g.ok) return g;
          } catch { /* fallback below */ }
        }
        return { ok: true, branch: 'checkpoints', commits: checkpoints.map((c) => ({ hash: c.id, short: String(c.sha256 || '').slice(0, 7), subject: c.label, ts: c.ts })) };
      }
      case 'search_trinity':
        return orSuite ? orSuite.trinitySearch(cmd.query, h.getFiles().map((f) => ({ name: f.name, content: f.content, kind: 'ide' })), cmd.limit || 8) : [];
      case 'search_rag':
        return rag ? rag.query(cmd.lang || 'rs', cmd.query, [], cmd.limit || 6) : [];
      case 'propose_patch':
        return applyVerifiedPatch(cmd);
      case 'checkpoint':
        return createCheckpoint(cmd.label || `agent:${cmd.agentId || 'auto'}`);
      case 'rollback':
        return rollbackCheckpoint(cmd.checkpointId);
      case 'list_checkpoints':
        return checkpoints.map(({ id, ts, label, fileCount, sha256 }) => ({ id, ts, label, fileCount, sha256 }));
      case 'list_receipts':
        return surgeon ? surgeon.listReceipts() : [];
      case 'frontend_get_profile': {
        const fe = root.ConstructUFrontEndData;
        if (!fe) throw new Error('FrontEnd module unavailable.');
        return { ok: true, profile: fe.getActiveProfile(), spaces: fe.getState().spaces.map((s) => ({ id: s.id, name: s.name, sky: s.sky, objectCount: (s.objects || []).length })), postCount: fe.getState().posts.length };
      }
      case 'frontend_update_profile': {
        const fe = root.ConstructUFrontEnd;
        if (!fe) throw new Error('FrontEnd module unavailable.');
        return { ok: true, profile: fe.saveProfile(cmd.profile || cmd) };
      }
      case 'frontend_publish_post': {
        const fe = root.ConstructUFrontEnd;
        if (!fe) throw new Error('FrontEnd module unavailable.');
        return { ok: true, post: fe.publishPost(cmd.post || cmd) };
      }
      case 'frontend_save_space': {
        const fe = root.ConstructUFrontEnd;
        if (!fe) throw new Error('FrontEnd module unavailable.');
        return { ok: true, space: fe.saveSpace(cmd.space || cmd) };
      }
      default:
        throw new Error(`Unknown action: ${cmd.action}`);
    }
  }

  /* 6. LIVE WEBSOCKET RELAY CLIENT (connects browser IDE <-> mcp_bridge.py) */
  let wsSocket = null;
  let wsState = 'disconnected'; // disconnected | connecting | connected | error
  let wsUrlCurrent = 'ws://127.0.0.1:8767/ws';

  function connectBridgeWs(url = 'ws://127.0.0.1:8767/ws') {
    if (typeof WebSocket === 'undefined') {
      wsState = 'error';
      emit();
      return { ok: false, error: 'WebSocket API unavailable' };
    }
    disconnectBridgeWs();
    wsUrlCurrent = url;
    wsState = 'connecting';
    emit();
    try {
      const sock = new WebSocket(url);
      wsSocket = sock;
      sock.onopen = () => {
        wsState = 'connected';
        mods().orSuite?.log?.add('ws-relay', 'connected', url);
        emit();
      };
      sock.onmessage = async (ev) => {
        let msg;
        try { msg = JSON.parse(String(ev.data)); } catch { return; }
        if (!msg || !msg.id || !msg.action) return;
        try {
          const result = await dispatch(msg);
          if (sock.readyState === WebSocket.OPEN) {
            sock.send(JSON.stringify({ id: msg.id, ok: true, result }));
          }
        } catch (err) {
          if (sock.readyState === WebSocket.OPEN) {
            sock.send(JSON.stringify({ id: msg.id, ok: false, error: err?.message || String(err) }));
          }
        }
      };
      sock.onerror = () => {
        wsState = 'error';
        emit();
      };
      sock.onclose = () => {
        if (wsSocket === sock) wsSocket = null;
        wsState = 'disconnected';
        emit();
      };
      return { ok: true, url };
    } catch (err) {
      wsState = 'error';
      emit();
      return { ok: false, error: err?.message || String(err) };
    }
  }

  function disconnectBridgeWs() {
    if (wsSocket) {
      try { wsSocket.close(); } catch { /* ignore */ }
      wsSocket = null;
    }
    wsState = 'disconnected';
    emit();
  }

  const api = {
    version: '1.11.0',
    bindHost,
    getSnapshot,
    applyVerifiedPatch,
    createCheckpoint,
    rollbackCheckpoint,
    removeCheckpoint,
    listCheckpoints: () => checkpoints.map(({ id, ts, label, fileCount, sha256 }) => ({ id, ts, label, fileCount, sha256 })),
    stagePendingLesson,
    promoteIfVerified,
    pendingCounts: () => Object.fromEntries(Object.entries(pendingLessons).map(([k, v]) => [k, v.length])),
    totalPending: () => Object.values(pendingLessons).reduce((s, a) => s + a.length, 0),
    clearPending: () => { pendingLessons = {}; writeStore(STORE_PENDING, pendingLessons); emit(); },
    dispatch,
    connectBridgeWs,
    disconnectBridgeWs,
    getWsStatus: () => ({ state: wsState, url: wsUrlCurrent }),
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructUAgentPort = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
