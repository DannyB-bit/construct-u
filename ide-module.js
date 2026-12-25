/* Construct U — Modular Code IDE, Diff Gate, Bridge & Preview Engine (v1.23.0) */
(function (global) {
  'use strict';

  function create(ctx) {
    const {
      dom, state, STORAGE, BRIDGE_URL, TOOLS, LANGS, TARGETS, OR, KNOW,
      SURGEON, EDITOR_PRO, AGENT_PORT, DEBUGGER, history, diskHandles,
      closedTabs, uid, setPanelOpen, hooks,
    } = ctx;

    const hook = (name, ...args) => {
      if (hooks && typeof hooks[name] === 'function') return hooks[name](...args);
      return undefined;
    };

    function getActiveIdeFile() {
      return state.ideFiles.find((f) => f.id === state.activeIdeId) || state.ideFiles[0] || null;
    }

    function saveIdeFiles() {
      try {
        localStorage.setItem(STORAGE.ideFiles, JSON.stringify(state.ideFiles));
      } catch (err) {
        console.warn('Could not persist IDE files:', err);
      }
    }

    function syncHighlight() {
      const active = getActiveIdeFile();
      const meta = LANGS.resolveByFilename(active ? active.name : 'main.rs');
      const res = EDITOR_PRO.windowedHighlight(
        dom.ideEditor.value, meta, dom.ideEditor.scrollTop,
        parseFloat(getComputedStyle(dom.ideEditor).lineHeight) || 20,
        dom.ideEditor.clientHeight || 500, TOOLS.highlightCode
      );
      dom.ideHighlight.innerHTML = res.html;
      if (dom.ideEditor.clientWidth > 0) {
        dom.ideHighlight.style.width = `${dom.ideEditor.clientWidth}px`;
      }
      dom.ideLines.scrollTop = dom.ideEditor.scrollTop;
      dom.ideHighlight.scrollTop = dom.ideEditor.scrollTop;
      dom.ideHighlight.scrollLeft = dom.ideEditor.scrollLeft;
    }

    function renderTree() {
      if (dom.ideTree.classList.contains('hidden')) return;
      dom.ideTree.innerHTML = '';
      const groups = new Map();
      state.ideFiles.forEach((file) => {
        const parts = String(file.name).replace(/\\/g, '/').split('/');
        const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '/';
        if (!groups.has(folder)) groups.set(folder, []);
        groups.get(folder).push({ file, base: parts[parts.length - 1] });
      });
      Array.from(groups.keys()).sort().forEach((folder) => {
        const head = document.createElement('div');
        head.className = 'tree-folder';
        head.textContent = folder === '/' ? 'root' : `${folder}/`;
        dom.ideTree.appendChild(head);
        groups.get(folder).forEach(({ file, base }) => {
          const meta = LANGS.resolveByFilename(file.name);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `tree-file${file.id === state.activeIdeId ? ' active' : ''}`;
          btn.style.setProperty('--lang-color', meta.color);
          const dot = document.createElement('i');
          dot.className = 'lang-dot';
          const nm = document.createElement('span');
          nm.textContent = base;
          btn.append(dot, nm);
          btn.addEventListener('click', () => { state.activeIdeId = file.id; renderIde(); });
          dom.ideTree.appendChild(btn);
        });
      });
    }

    function updateLineNumbers() {
      const active = getActiveIdeFile();
      const fname = active ? active.name : '';
      const errLines = new Set();
      const warnLines = new Set();
      (state.liveDiags || []).forEach((d) => {
        if (d.severity === 'error') errLines.add(Number(d.line));
        else warnLines.add(Number(d.line));
      });
      const rawLines = dom.ideEditor.value.split('\n');
      const frag = document.createDocumentFragment();
      const addRow = (num, isReal) => {
        const sp = document.createElement('span');
        sp.className = 'ln-row';
        if (isReal) {
          sp.dataset.line = String(num);
          if (DEBUGGER && DEBUGGER.hasBreakpoint(fname, num)) sp.classList.add('has-bp');
          if (errLines.has(num)) sp.classList.add('has-err');
          else if (warnLines.has(num)) sp.classList.add('has-warn');
          sp.textContent = String(num);
        } else {
          sp.textContent = '\u00a0';
        }
        frag.appendChild(sp);
      };
      if (!state.idePrefs.wrap) {
        for (let i = 1; i <= Math.max(1, rawLines.length); i++) addRow(i, true);
      } else {
        const width = Math.max(80, dom.ideEditor.clientWidth - 24);
        const charW = Math.max(6, (Number(state.idePrefs.fontSize) || 13) * 0.61);
        const maxCols = Math.max(10, Math.floor(width / charW));
        rawLines.forEach((line, idx) => {
          const rows = Math.max(1, Math.ceil((line.length || 1) / maxCols));
          addRow(idx + 1, true);
          for (let r = 1; r < rows; r++) addRow(idx + 1, false);
        });
      }
      dom.ideLines.innerHTML = '';
      dom.ideLines.appendChild(frag);
    }

    function langKeyFromExt(ext) {
      return LANGS.resolveByFence(ext).id;
    }

    function langKeyFromName(name) {
      return LANGS.resolveByFilename(name).id;
    }

    function updateTargetUi() {
      const t = TARGETS.get(state.targetId);
      const active = getActiveIdeFile();
      const lang = LANGS.resolveByFilename(active ? active.name : 'main.rs');
      dom.ideTargetBtn.textContent = t.id === 'universal' ? 'All OS' : t.name;
      dom.buildHintLabel.textContent = `${lang.name} → ${t.name} (${t.arch})`;
      dom.buildHintCmd.textContent = TARGETS.buildHint(t.id, lang.id, active ? active.name : 'main.rs');
    }

    function applyIdeLang(name) {
      const meta = LANGS.resolveByFilename(name);
      dom.panelRight.setAttribute('data-lang', meta.id);
      dom.panelRight.style.setProperty('--lang-color', meta.color);
      dom.ideLangBadge.textContent = meta.name.toUpperCase();
      dom.ideLangName.textContent = meta.name;
      dom.ideLangDot.style.background = meta.color;
      updateTargetUi();
    }

    function applyIdePrefs() {
      const sz = Math.max(10, Math.min(24, Number(state.idePrefs.fontSize) || 13));
      state.idePrefs.fontSize = sz;
      dom.panelRight.style.setProperty('--ide-font-size', `${sz}px`);
      const wrap = Boolean(state.idePrefs.wrap);
      dom.ideEditor.classList.toggle('wrap', wrap);
      dom.ideHighlight.classList.toggle('wrap', wrap);
      dom.ideWrapBtn.classList.toggle('active', wrap);
      dom.ideWrapBtn.setAttribute('aria-pressed', String(wrap));
      dom.ideWrapLabel.textContent = wrap ? 'Wrap' : 'No Wrap';
      localStorage.setItem(STORAGE.idePrefs, JSON.stringify(state.idePrefs));
      updateLineNumbers();
    }

    function updateIdeStats() {
      const val = dom.ideEditor.value;
      const lines = Math.max(1, val.split('\n').length);
      const pos = dom.ideEditor.selectionStart || 0;
      const before = val.slice(0, pos).split('\n');
      const ln = before.length;
      const col = before[before.length - 1].length + 1;
      dom.ideCursorPos.textContent = `Ln ${ln}, Col ${col}`;
      dom.ideDocStats.textContent = `${lines} lines · ${val.length} chars`;
    }

    function closeIdeTab(fileId) {
      if (state.ideFiles.length <= 1) { dom.ideStatus.textContent = 'Keep at least 1 file'; return; }
      const target = state.ideFiles.find((f) => f.id === fileId);
      if (!target) return;
      if (state.dirtyIds.has(fileId) && !global.confirm(`Close "${target.name}"? (Use Ctrl+Shift+T to reopen.)`)) return;
      closedTabs.push({ ...target });
      state.dirtyIds.delete(fileId);
      state.ideFiles = state.ideFiles.filter((f) => f.id !== fileId);
      if (state.activeIdeId === fileId) state.activeIdeId = state.ideFiles[0].id;
      saveIdeFiles();
      renderIde();
      dom.ideStatus.textContent = `Closed ${target.name} (Ctrl+Shift+T)`;
    }

    function renderIde() {
      state.foldedActive = false;
      dom.ideEditor.readOnly = false;
      dom.ideFoldBtn.setAttribute('aria-pressed', 'false');
      dom.ideTabs.innerHTML = '';
      state.ideFiles.forEach((file) => {
        const meta = LANGS.resolveByFilename(file.name);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ide-tab${file.id === state.activeIdeId ? ' active' : ''}`;
        btn.setAttribute('data-lang', meta.id);
        btn.style.setProperty('--lang-color', meta.color);
        const dot = document.createElement('i');
        dot.className = 'lang-dot';
        const title = document.createElement('span');
        title.textContent = file.name.split('/').pop();
        btn.title = file.name;
        const close = document.createElement('span');
        close.className = 'tab-close';
        close.textContent = '×';
        close.title = 'Close file';
        close.addEventListener('click', (e) => { e.stopPropagation(); closeIdeTab(file.id); });
        btn.append(dot, title);
        if (state.dirtyIds.has(file.id)) {
          const dirty = document.createElement('i');
          dirty.className = 'dirty-dot';
          dirty.title = 'Modified';
          btn.appendChild(dirty);
        }
        btn.appendChild(close);
        btn.addEventListener('click', () => { state.activeIdeId = file.id; renderIde(); });
        dom.ideTabs.appendChild(btn);
      });
      const active = getActiveIdeFile();
      dom.ideFilename.value = active ? active.name : '';
      dom.ideEditor.value = active ? active.content : '';
      applyIdeLang(active ? active.name : '');
      syncHighlight();
      renderTree();
      updateLineNumbers();
      updateIdeStats();
    }

    function openDiffModal(existing, newContent) {
      const langMeta = LANGS.resolveByFilename(existing.name);
      const impact = SURGEON.computeImpactRadius(existing.name, existing.content, newContent, state.ideFiles);
      const inv = SURGEON.evaluateInvariants(langMeta.id, newContent);
      state.pendingDiff = { targetId: existing.id, name: existing.name, newContent, langId: langMeta.id, impact, inv };
      dom.diffFilename.textContent = existing.name;
      const diff = TOOLS.computeDiff(existing.content, newContent);
      let adds = 0, dels = 0;
      dom.diffView.innerHTML = '';
      diff.forEach((d) => {
        if (d.type === 'add') adds++;
        else if (d.type === 'del') dels++;
        const span = document.createElement('span');
        span.className = `diff-line diff-${d.type}`;
        span.textContent = `${d.type === 'add' ? '+' : d.type === 'del' ? '-' : ' '} ${d.line}`;
        dom.diffView.appendChild(span);
      });
      dom.diffSummary.textContent = `+${adds} added · -${dels} removed · ${langMeta.name}`;
      dom.diffRiskPill.textContent = `IMPACT RISK: ${impact.risk}`;
      dom.diffRiskPill.className = `or-pill risk-${impact.risk.toLowerCase()}`;
      const callersPreview = impact.callers.slice(0, 4).map((c) => `${c.symbol} → ${c.file}:${c.line}`).join(' | ');
      dom.diffImpactBody.textContent = impact.changed.length
        ? `Symbols: ${impact.changed.map((c) => `${c.name}(${c.change})`).join(', ')}${callersPreview ? ' · Callers: ' + callersPreview : ''}`
        : 'Impact: local body edit only (0 signature changes).';
      dom.diffInvPill.textContent = inv.blocked ? `INVARIANTS: BLOCK (${inv.violations.length})` : inv.passed ? 'INVARIANTS: PASS' : `INVARIANTS: WARN (${inv.violations.length})`;
      dom.diffInvPill.className = `or-pill ${inv.blocked ? 'miss' : inv.passed ? 'std' : 'ext'}`;
      dom.diffInvBody.textContent = inv.violations.length
        ? inv.violations.slice(0, 4).map((v) => `[${v.severity.toUpperCase()}] L${v.line}: ${v.label}`).join(' · ')
        : 'All surgical invariants passed.';
      dom.diffOverrideChk.checked = false;
      dom.diffOverrideWrap.classList.toggle('hidden', !inv.blocked);
      dom.diffAcceptBtn.disabled = inv.blocked;
      dom.diffModal.classList.remove('hidden');
    }

    function openCodeInIde(name, content, forceReplace = false) {
      const existing = state.ideFiles.find((f) => f.name === name);
      if (existing) {
        if (!forceReplace && existing.content !== content && existing.content.trim().length > 0) {
          setPanelOpen('right', true);
          openDiffModal(existing, content);
          return;
        }
        history.push(existing.id, existing.content);
        existing.content = content;
        state.activeIdeId = existing.id;
        state.dirtyIds.add(existing.id);
      } else {
        const created = { id: uid('ide'), name: name || `snippet-${state.ideFiles.length + 1}.rs`, content };
        history.push(created.id, content);
        state.ideFiles.push(created);
        state.activeIdeId = created.id;
      }
      saveIdeFiles();
      renderIde();
      setPanelOpen('right', true);
      dom.ideStatus.textContent = 'Loaded';
    }

    global.addEventListener('construct-u-open-snippet', (ev) => {
      const d = ev && ev.detail;
      if (d && d.code) openCodeInIde(d.filename || 'frontend-blueprint.json', String(d.code));
    });

    function undoIde() {
      const active = getActiveIdeFile();
      if (!active) return;
      const prev = history.undo(active.id, active.content);
      if (prev === null) { dom.ideStatus.textContent = 'Nothing to undo'; return; }
      active.content = prev;
      dom.ideEditor.value = prev;
      state.dirtyIds.add(active.id);
      saveIdeFiles(); syncHighlight(); updateLineNumbers(); updateIdeStats();
      dom.ideStatus.textContent = 'Undone';
    }

    function redoIde() {
      const active = getActiveIdeFile();
      if (!active) return;
      const next = history.redo(active.id, active.content);
      if (next === null) { dom.ideStatus.textContent = 'Nothing to redo'; return; }
      active.content = next;
      dom.ideEditor.value = next;
      state.dirtyIds.add(active.id);
      saveIdeFiles(); syncHighlight(); updateLineNumbers(); updateIdeStats();
      dom.ideStatus.textContent = 'Redone';
    }

    function toggleComment() {
      const active = getActiveIdeFile();
      if (!active) return;
      const meta = LANGS.resolveByFilename(active.name);
      const prefix = meta.comment || '//';
      if (prefix === '<!--' || prefix === '/*') return;
      history.push(active.id, active.content);
      const val = dom.ideEditor.value;
      const s = dom.ideEditor.selectionStart;
      const e = dom.ideEditor.selectionEnd;
      const lineStart = val.lastIndexOf('\n', Math.max(0, s - 1)) + 1;
      const lineEndIdx = val.indexOf('\n', e);
      const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const lines = val.slice(lineStart, lineEnd).split('\n');
      const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const allCommented = lines.every((l) => !l.trim() || new RegExp(`^\\s*${esc}`).test(l));
      const updated = lines.map((l) => {
        if (!l.trim()) return l;
        return allCommented ? l.replace(new RegExp(`^(\\s*)${esc}\\s?`), '$1') : `${prefix} ${l}`;
      }).join('\n');
      dom.ideEditor.setRangeText(updated, lineStart, lineEnd, 'select');
      dom.ideEditor.dispatchEvent(new Event('input'));
    }

    function formatIdeCode() {
      const active = getActiveIdeFile();
      if (!active) return;
      const key = langKeyFromName(active.name);
      try {
        const res = TOOLS.smartFormat(active.content, key);
        if (res.text === active.content) { dom.ideStatus.textContent = 'Already formatted'; return; }
        history.push(active.id, active.content);
        active.content = res.text;
        dom.ideEditor.value = res.text;
        state.dirtyIds.add(active.id);
        saveIdeFiles(); syncHighlight(); updateLineNumbers(); updateIdeStats();
        dom.ideStatus.textContent = key === 'json' ? 'Formatted JSON' : 'Formatted';
      } catch (err) {
        dom.ideStatus.textContent = `Format error: ${err.message}`;
      }
    }

    function buildFindRegex(needle) {
      if (!needle) return null;
      const flags = state.findCase ? 'g' : 'gi';
      if (state.findRegex) {
        try { return new RegExp(needle, flags); } catch (err) { dom.ideStatus.textContent = `Regex error: ${err.message}`; return null; }
      }
      return new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
    }

    function updateFindMatches(jumpTo) {
      const needle = dom.ideFindInput.value;
      state.findMatches = [];
      const re = buildFindRegex(needle);
      if (!re) {
        state.findIdx = -1;
        dom.ideFindCount.textContent = '0/0';
        return;
      }
      const hay = dom.ideEditor.value;
      let m;
      while ((m = re.exec(hay)) !== null) {
        state.findMatches.push({ start: m.index, len: m[0].length });
        if (m[0].length === 0) re.lastIndex++;
      }
      if (!state.findMatches.length) {
        state.findIdx = -1;
        dom.ideFindCount.textContent = '0/0';
        return;
      }
      if (jumpTo === 'next') state.findIdx = (state.findIdx + 1) % state.findMatches.length;
      else if (jumpTo === 'prev') state.findIdx = (state.findIdx - 1 + state.findMatches.length) % state.findMatches.length;
      else state.findIdx = Math.max(0, Math.min(state.findIdx < 0 ? 0 : state.findIdx, state.findMatches.length - 1));
      dom.ideFindCount.textContent = `${state.findIdx + 1}/${state.findMatches.length}`;
      if (jumpTo) {
        const hit = state.findMatches[state.findIdx];
        dom.ideEditor.focus();
        dom.ideEditor.setSelectionRange(hit.start, hit.start + hit.len);
        const lineIdx = hay.slice(0, hit.start).split('\n').length - 1;
        dom.ideEditor.scrollTop = Math.max(0, (lineIdx - 3) * (Number(state.idePrefs.fontSize) || 13) * 1.55);
        syncHighlight();
        updateIdeStats();
      }
    }

    async function checkBridge(verbose = false) {
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 2500);
        const res = await fetch(`${BRIDGE_URL}/health`, { signal: ctrl.signal });
        clearTimeout(tid);
        if (res.ok) {
          const data = await res.json();
          state.bridgeOnline = true;
          state.bridgeToolchains = data.toolchains || {};
          state.bridgeLsp = data.lsp || {};
          state.bridgeToolchainInstall = data.toolchainInstall || {};
          KNOW.setBridgeUrl(BRIDGE_URL);
          dom.ideBridgeBtn.textContent = 'Bridge: Live';
          dom.ideBridgeBtn.classList.add('online');
          hook('renderOrLspMatrix');
          fetch(`${BRIDGE_URL}/rea/status`).then((r) => r.json()).then((d) => {
            if (d && d.ok) {
              state.bridgeRea = d;
              hook('renderOrRea');
            }
          }).catch(() => {});
          if (verbose) dom.ideStatus.textContent = `Bridge live (${Object.entries(state.bridgeToolchains).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'})`;
          return true;
        }
      } catch {
        /* offline */
      }
      state.bridgeOnline = false;
      state.bridgeToolchains = {};
      state.bridgeLsp = {};
      KNOW.setBridgeUrl(null);
      dom.ideBridgeBtn.textContent = 'Bridge: Off';
      dom.ideBridgeBtn.classList.remove('online');
      hook('renderOrLspMatrix');
      if (verbose) dom.ideStatus.textContent = 'Start: python server_bridge.py';
      return false;
    }

    function escapeHtml(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function renderMarkdownSimple(src) {
      return escapeHtml(src)
        .replace(/^### (.*)$/gm, '<h3>$1</h3>')
        .replace(/^## (.*)$/gm, '<h2>$1</h2>')
        .replace(/^# (.*)$/gm, '<h1>$1</h1>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\n/g, '<br>');
    }

    function showConsole(title, text) {
      dom.idePreviewTitle.textContent = title;
      dom.idePreviewFrame.classList.add('hidden');
      dom.ideConsoleOut.classList.remove('hidden');
      dom.ideConsoleOut.textContent = text;
      dom.idePreviewWrap.classList.remove('hidden');
      dom.idePreviewResizer.classList.remove('hidden');
    }

    function showFrame(title, doc) {
      dom.idePreviewTitle.textContent = title;
      dom.ideConsoleOut.classList.add('hidden');
      dom.idePreviewFrame.classList.remove('hidden');
      dom.idePreviewFrame.srcdoc = doc;
      dom.idePreviewWrap.classList.remove('hidden');
      dom.idePreviewResizer.classList.remove('hidden');
    }

    async function runIdePreview() {
      const active = getActiveIdeFile();
      if (!active) return;
      const meta = LANGS.resolveByFilename(active.name);
      const isDark = state.theme !== 'white';
      const bg = isDark ? '#090c14' : '#ffffff';
      const fg = isDark ? '#f7f7f7' : '#0a0a0a';
      const looksHtml = meta.runner === 'html' || /<\s*(html|body|div|script|style)/i.test(active.content);
      const isSvg = /\.svg$/i.test(active.name) || /^\s*<svg[\s>]/i.test(active.content);
      const isCss = meta.id === 'css' || /\.css$/i.test(active.name);

      if (isSvg) {
        const checkerBg = isDark
          ? 'background-color:#0f172a;background-image:linear-gradient(45deg,#1e293b 25%,transparent 25%),linear-gradient(-45deg,#1e293b 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#1e293b 75%),linear-gradient(-45deg,transparent 75%,#1e293b 75%);background-size:16px 16px;background-position:0 0,0 8px,8px -8px,-8px 0;'
          : 'background-color:#ffffff;background-image:linear-gradient(45deg,#e2e8f0 25%,transparent 25%),linear-gradient(-45deg,#e2e8f0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e2e8f0 75%),linear-gradient(-45deg,transparent 75%,#e2e8f0 75%);background-size:16px 16px;background-position:0 0,0 8px,8px -8px,-8px 0;';
        showFrame('SVG Live Preview', `<!DOCTYPE html><html><head><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;${checkerBg}}svg{max-width:92vw;max-height:88vh;height:auto;}</style></head><body>${active.content}</body></html>`);
        dom.ideStatus.textContent = 'Previewing SVG';
        return;
      }
      if (isCss) {
        const safeCss = String(active.content || '').replace(/<\/(style)/gi, '<\\/$1');
        showFrame('CSS Live Preview', `<!DOCTYPE html><html><head><style>body{margin:0;padding:18px;font-family:Inter,system-ui,sans-serif;background:${bg};color:${fg};}.preview-card{max-width:420px;border:1px solid ${isDark ? '#2e3445' : '#cbd5e1'};border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:10px;}.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;background:#0ea5e922;color:#0ea5e9;width:fit-content;}.btn{padding:8px 14px;border-radius:8px;border:1px solid ${isDark ? '#3b4254' : '#cbd5e1'};background:#0ea5e9;color:#fff;font-weight:600;cursor:pointer;width:fit-content;}input{padding:7px 10px;border-radius:8px;border:1px solid ${isDark ? '#3b4254' : '#cbd5e1'};background:transparent;color:inherit;}</style><style>${safeCss}</style></head><body><div class="preview-card card"><span class="badge">Live CSS</span><h2 style="margin:0;">Styled Heading</h2><p style="margin:0;opacity:.85;">Your stylesheet is applied live to this preview card, button, badge, and input.</p><input type="text" value="Interactive input preview" /><button type="button" class="btn button">Primary Action</button></div></body></html>`);
        dom.ideStatus.textContent = 'Previewing CSS';
        return;
      }
      if (looksHtml) {
        showFrame('Live Sandboxed Preview', active.content);
        dom.ideStatus.textContent = `Previewing ${meta.name}`;
        return;
      }
      if (meta.runner === 'md') {
        showFrame('Markdown Preview', `<!DOCTYPE html><html><head><style>body{margin:0;padding:16px;font-family:Inter,sans-serif;line-height:1.6;background:${bg};color:${fg};}code{background:${isDark ? '#141a28' : '#f1f3f5'};padding:2px 5px;border-radius:4px;}</style></head><body>${renderMarkdownSimple(active.content)}</body></html>`);
        dom.ideStatus.textContent = 'Previewing Markdown';
        return;
      }
      if (meta.runner === 'json') {
        let pretty;
        try { pretty = escapeHtml(JSON.stringify(JSON.parse(active.content), null, 2)); }
        catch (e) { pretty = 'JSON Error: ' + escapeHtml(e.message); }
        showFrame('JSON Preview', `<!DOCTYPE html><html><head><style>body{margin:0;padding:12px;font-family:'JetBrains Mono',monospace;font-size:12px;background:${bg};color:${meta.color};white-space:pre-wrap;}</style></head><body>${pretty}</body></html>`);
        dom.ideStatus.textContent = 'Previewing JSON';
        return;
      }
      if (state.bridgeOnline && state.bridgeToolchains[meta.id]) {
        showConsole(`Running ${active.name} via Local Bridge...`, 'Executing...');
        try {
          const res = await fetch(`${BRIDGE_URL}/run`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lang: meta.id, filename: active.name.split('/').pop(), code: active.content })
          });
          const out = await res.json();
          const combined = [out.stdout, out.stderr].filter(Boolean).join('\n') || '(no output)';
          state.lastBridgeStderr = out.ok ? '' : (out.stderr || combined);
          const inv = SURGEON.evaluateInvariants(meta.id, active.content);
          const rcpt = await SURGEON.createReceipt({
            action: 'bridge-run', actor: 'local-bridge', lang: meta.id, osTarget: state.targetId,
            filename: active.name, code: active.content, stdout: combined,
            exitCode: out.exitCode, durationMs: out.durationMs,
            invariantsPassed: inv.passed, risk: inv.blocked ? 'HIGH' : 'LOW'
          });
          showConsole(`${meta.name} · exit ${out.exitCode} · ${out.durationMs}ms · sha:${rcpt.sha256.slice(0, 8)}`, combined);
          dom.ideStatus.textContent = out.ok ? `OK (${out.durationMs}ms) · sha:${rcpt.sha256.slice(0, 6)}` : `Exit ${out.exitCode}`;
          OR.log.add('local-bridge', out.ok ? 'run-ok' : 'run-fail', `${active.name} exit=${out.exitCode} sha:${rcpt.sha256.slice(0, 8)}`);
          if (out.ok && inv.passed) {
            DEBUGGER.recordGreen(active.name, active.content, rcpt.sha256, out.durationMs);
            const promo = AGENT_PORT.promoteIfVerified(meta.id, rcpt);
            if (promo.promoted > 0) {
              dom.ideStatus.textContent = `OK · promoted ${promo.promoted} verified RSI lesson(s)`;
            }
          }
        } catch (err) {
          showConsole('Bridge Error', err.message);
          dom.ideStatus.textContent = 'Bridge error';
        }
        return;
      }
      if (meta.runner === 'js') {
        showFrame('JS Sandboxed Console', TOOLS.buildJsPreviewDoc(active.content, isDark));
        dom.ideStatus.textContent = 'Ran JS in sandbox';
        return;
      }
      showConsole(`${meta.name} — Local Runner`, `No browser runner for ${meta.name}.\nRun: python server_bridge.py\nthen click "Bridge: Off" to execute natively if its compiler is installed.\n\nCross-compile hint:\n${TARGETS.buildHint(state.targetId, meta.id, active.name)}`);
      dom.ideStatus.textContent = `Use Bridge for ${meta.name}`;
    }

    function reopenClosedTab() {
      if (!closedTabs.length) { dom.ideStatus.textContent = 'No closed tabs'; return; }
      const restored = closedTabs.pop();
      state.ideFiles.push(restored);
      state.activeIdeId = restored.id;
      saveIdeFiles(); renderIde();
      dom.ideStatus.textContent = `Reopened ${restored.name}`;
    }

    function bindIdeEvents() {
      const saveActiveFile = async () => {
        const active = getActiveIdeFile();
        if (!active) return;
        const baseName = active.name.split('/').pop();
        if (global.ConstructUBodyOrgans && Array.isArray(global.ConstructUBodyOrgans.ORGAN_FILES) && global.ConstructUBodyOrgans.ORGAN_FILES.includes(baseName)) {
          const res = await global.ConstructUBodyOrgans.saveOrgan(baseName, active.content, 'ide');
          state.dirtyIds.delete(active.id);
          renderIde();
          dom.ideStatus.textContent = res.ok
            ? `Saved ${baseName} to Living Body + ZChain${res.redactedSecrets ? ' (secrets redacted)' : ''}`
            : `Organ save failed: ${res.error}`;
          hook('renderBodyPanel');
          return;
        }
        const handle = diskHandles.get(active.id);
        if (handle) {
          try {
            const w = await handle.createWritable();
            await w.write(active.content);
            await w.close();
            state.dirtyIds.delete(active.id);
            renderIde();
            dom.ideStatus.textContent = `Saved to disk: ${active.name}`;
            return;
          } catch (err) {
            dom.ideStatus.textContent = `Disk write failed: ${err.message}`;
          }
        }
        const blob = new Blob([active.content], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = active.name.split('/').pop();
        a.click();
        URL.revokeObjectURL(a.href);
        state.dirtyIds.delete(active.id);
        renderIde();
        dom.ideStatus.textContent = 'Downloaded';
      };

      const gotoLine = () => {
        const raw = global.prompt('Go to line number:');
        const n = parseInt(raw, 10);
        if (!Number.isFinite(n) || n < 1) return;
        const lines = dom.ideEditor.value.split('\n');
        const clamped = Math.min(n, lines.length);
        let pos = 0;
        for (let i = 0; i < clamped - 1; i++) pos += lines[i].length + 1;
        dom.ideEditor.focus();
        dom.ideEditor.setSelectionRange(pos, pos);
        dom.ideEditor.scrollTop = Math.max(0, (clamped - 4) * (Number(state.idePrefs.fontSize) || 13) * 1.55);
        syncHighlight(); updateIdeStats();
      };

      let lastSnapAt = 0;
      let depScanTimer = null;
      dom.ideEditor.addEventListener('input', () => {
        const active = getActiveIdeFile();
        if (active) {
          if (Date.now() - lastSnapAt > 600) { history.push(active.id, active.content); lastSnapAt = Date.now(); }
          active.content = dom.ideEditor.value;
          state.dirtyIds.add(active.id);
          saveIdeFiles();
          dom.ideStatus.textContent = 'Edited';
          const activeTabEl = dom.ideTabs.querySelector('.ide-tab.active');
          if (activeTabEl && !activeTabEl.querySelector('.dirty-dot')) {
            const dot = document.createElement('i');
            dot.className = 'dirty-dot';
            dot.title = 'Modified';
            const closeBtn = activeTabEl.querySelector('.tab-close');
            if (closeBtn) activeTabEl.insertBefore(dot, closeBtn);
            else activeTabEl.appendChild(dot);
          }
        }
        syncHighlight();
        updateLineNumbers();
        updateIdeStats();
        if (!dom.ideFindBar.classList.contains('hidden')) updateFindMatches();
        clearTimeout(depScanTimer);
        depScanTimer = setTimeout(() => {
          dom.orDepsScanBtn?.click();
          hook('runLiveDiagnostics');
        }, 220);
      });
      ['click', 'keyup'].forEach((ev) => dom.ideEditor.addEventListener(ev, updateIdeStats));
      let scrollHlRaf = null;
      dom.ideEditor.addEventListener('scroll', () => {
        dom.ideLines.scrollTop = dom.ideEditor.scrollTop;
        dom.ideHighlight.scrollTop = dom.ideEditor.scrollTop;
        dom.ideHighlight.scrollLeft = dom.ideEditor.scrollLeft;
        if (dom.ideEditor.value.length > 10000 && !scrollHlRaf) {
          scrollHlRaf = global.requestAnimationFrame(() => {
            scrollHlRaf = null;
            syncHighlight();
          });
        }
      });
      if (typeof global.ResizeObserver === 'function') {
        try {
          const ideRo = new global.ResizeObserver(() => {
            syncHighlight();
            updateLineNumbers();
          });
          ideRo.observe(dom.ideEditor);
        } catch (_e) { }
      }

      const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
      const CLOSERS = new Set(Object.values(PAIRS));
      dom.ideEditor.addEventListener('keydown', (e) => {
        const ed = dom.ideEditor;
        const s = ed.selectionStart, end = ed.selectionEnd;
        const mod = e.ctrlKey || e.metaKey;
        const keyLower = String(e.key || '').toLowerCase();
        if (mod && e.key === 'Enter') {
          e.preventDefault();
          runIdePreview();
          return;
        }
        if (mod && keyLower === 'd') {
          e.preventDefault();
          const sel = ed.value.slice(s, end);
          if (sel) {
            const hit = EDITOR_PRO.nextOccurrence(ed.value, sel, end);
            if (hit) ed.setSelectionRange(hit.start, hit.end);
            const total = EDITOR_PRO.findOccurrences(ed.value, sel).length;
            dom.ideStatus.textContent = `Match "${sel.slice(0, 18)}" (${total} occurrences)`;
          }
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          if (e.shiftKey) {
            const val = ed.value;
            const ls = val.lastIndexOf('\n', Math.max(0, s - 1)) + 1;
            const leRaw = val.indexOf('\n', end);
            const le = leRaw === -1 ? val.length : leRaw;
            const out = val.slice(ls, le).split('\n').map((l) => l.replace(/^  /, '')).join('\n');
            ed.setRangeText(out, ls, le, 'select');
          } else if (s !== end && ed.value.slice(s, end).includes('\n')) {
            const val = ed.value;
            const ls = val.lastIndexOf('\n', Math.max(0, s - 1)) + 1;
            const leRaw = val.indexOf('\n', end);
            const le = leRaw === -1 ? val.length : leRaw;
            const out = val.slice(ls, le).split('\n').map((l) => `  ${l}`).join('\n');
            ed.setRangeText(out, ls, le, 'select');
          } else {
            ed.setRangeText('  ', s, end, 'end');
          }
          ed.dispatchEvent(new Event('input'));
        } else if (e.key === 'Backspace' && s === end && s > 0 && !mod && !e.altKey && PAIRS[ed.value[s - 1]] === ed.value[s]) {
          e.preventDefault();
          ed.setRangeText('', s - 1, s + 1, 'end');
          ed.dispatchEvent(new Event('input'));
        } else if (e.key === 'Enter' && !mod && !e.altKey) {
          e.preventDefault();
          const ls = ed.value.lastIndexOf('\n', Math.max(0, s - 1)) + 1;
          const line = ed.value.slice(ls, s);
          const indent = (line.match(/^\s*/) || [''])[0];
          const extra = /[{\[(:]\s*$/.test(line) ? '  ' : '';
          ed.setRangeText(`\n${indent}${extra}`, s, end, 'end');
          ed.dispatchEvent(new Event('input'));
        } else if (CLOSERS.has(e.key) && s === end && !mod && !e.altKey && ed.value[s] === e.key) {
          e.preventDefault();
          ed.setSelectionRange(s + 1, s + 1);
        } else if (PAIRS[e.key] && !mod && !e.altKey) {
          e.preventDefault();
          const sel = ed.value.slice(s, end);
          ed.setRangeText(`${e.key}${sel}${PAIRS[e.key]}`, s, end, 'end');
          ed.setSelectionRange(s + 1, s + 1 + sel.length);
          ed.dispatchEvent(new Event('input'));
        } else if (mod && e.key === '/') {
          e.preventDefault(); toggleComment();
        } else if (mod && keyLower === 's') {
          e.preventDefault(); saveActiveFile();
        } else if (mod && keyLower === 'f') {
          e.preventDefault();
          dom.ideFindBar.classList.remove('hidden');
          const sel = ed.value.slice(s, end);
          if (sel && !sel.includes('\n')) dom.ideFindInput.value = sel;
          dom.ideFindInput.focus();
          dom.ideFindInput.select();
          updateFindMatches();
        } else if (mod && keyLower === 'g') {
          e.preventDefault(); gotoLine();
        } else if (mod && !e.shiftKey && keyLower === 'z') {
          e.preventDefault(); undoIde();
        } else if ((mod && keyLower === 'y') || (mod && e.shiftKey && keyLower === 'z')) {
          e.preventDefault(); redoIde();
        } else if (e.altKey && keyLower === 'z') {
          e.preventDefault();
          state.idePrefs.wrap = !state.idePrefs.wrap;
          applyIdePrefs();
        }
      });

      dom.ideUndoBtn.addEventListener('click', undoIde);
      dom.ideRedoBtn.addEventListener('click', redoIde);
      dom.ideGotoBtn.addEventListener('click', gotoLine);
      dom.ideTreeBtn.addEventListener('click', () => {
        const hidden = dom.ideTree.classList.toggle('hidden');
        dom.ideTreeBtn.classList.toggle('active', !hidden);
        dom.ideTreeBtn.setAttribute('aria-pressed', String(!hidden));
        if (!hidden) renderTree();
        updateLineNumbers();
      });
      dom.ideAiBtn.addEventListener('click', () => dom.ideAiBar.classList.toggle('hidden'));
      dom.ideAiBar.querySelectorAll('[data-ai-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const active = getActiveIdeFile();
          if (!active) return;
          const sel = dom.ideEditor.value.slice(dom.ideEditor.selectionStart, dom.ideEditor.selectionEnd);
          const snippet = sel.trim() ? sel : active.content;
          const prompts = {
            explain: `Explain this ${active.name} code clearly and concisely:`,
            fix: `Find and fix any bugs or edge cases in ${active.name}:`,
            optimize: `Optimize ${active.name} for speed, memory safety, and robustness:`,
            rust: `Port this ${active.name} code to clean, idiomatic Rust:`
          };
          hook('addContextItem', { kind: 'code', label: `IDE: ${active.name}`, content: snippet.slice(0, 16000) });
          dom.chatInput.value = prompts[btn.dataset.aiAction] || prompts.explain;
          dom.ideAiBar.classList.add('hidden');
          dom.chatInput.focus();
        });
      });

      dom.ideOpenDirBtn.addEventListener('click', async () => {
        if (global.showDirectoryPicker) {
          try {
            const dir = await global.showDirectoryPicker();
            let loaded = 0;
            for await (const [name, entry] of dir.entries()) {
              if (entry.kind !== 'file' || loaded >= 30) continue;
              const file = await entry.getFile();
              if (file.size > 250000) continue;
              const content = await file.text();
              const existing = state.ideFiles.find((f) => f.name === name);
              if (existing) { existing.content = content; diskHandles.set(existing.id, entry); }
              else {
                const rec = { id: uid('ide'), name, content };
                state.ideFiles.push(rec);
                diskHandles.set(rec.id, entry);
                state.activeIdeId = rec.id;
              }
              loaded++;
            }
            saveIdeFiles(); renderIde();
            dom.ideTree.classList.remove('hidden');
            dom.ideTreeBtn.classList.add('active');
            renderTree();
            dom.ideStatus.textContent = `Opened ${loaded} file(s) from disk`;
            return;
          } catch (err) {
            if (err.name === 'AbortError') return;
          }
        }
        dom.ideOpenDirInput.click();
      });
      dom.ideOpenDirInput.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []).slice(0, 30);
        for (const f of files) {
          if (f.size > 250000) continue;
          const name = f.webkitRelativePath || f.name;
          const content = await f.text();
          state.ideFiles.push({ id: uid('ide'), name, content });
          state.activeIdeId = state.ideFiles[state.ideFiles.length - 1].id;
        }
        saveIdeFiles(); renderIde();
        dom.ideTree.classList.remove('hidden');
        renderTree();
        dom.ideStatus.textContent = `Imported ${files.length} file(s)`;
        e.target.value = '';
      });

      dom.ideZipBtn.addEventListener('click', () => {
        const blob = TOOLS.buildZipBlob(state.ideFiles);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'construct-u-project.zip';
        a.click();
        URL.revokeObjectURL(a.href);
        dom.ideStatus.textContent = `Exported ${state.ideFiles.length} file(s) .zip`;
      });

      dom.ideBridgeBtn.addEventListener('click', () => checkBridge(true));

      // Preview/Console vertical resizer (Pointer Events: mouse + touch + stylus)
      {
        let dragging = false;
        let activePointerId = null;
        const applyResize = (clientY) => {
          const rect = dom.panelRight.getBoundingClientRect();
          const pct = Math.max(15, Math.min(72, ((rect.bottom - clientY - 26) / rect.height) * 100));
          dom.panelRight.style.setProperty('--ide-preview-h', `${pct.toFixed(1)}%`);
        };
        const endDrag = () => {
          if (!dragging) return;
          dragging = false;
          if (activePointerId !== null && dom.idePreviewResizer.releasePointerCapture) {
            try { dom.idePreviewResizer.releasePointerCapture(activePointerId); } catch (_e) { }
          }
          activePointerId = null;
          document.body.style.userSelect = '';
          updateLineNumbers();
          syncHighlight();
        };
        dom.idePreviewResizer.addEventListener('pointerdown', (e) => {
          dragging = true;
          activePointerId = e.pointerId;
          document.body.style.userSelect = 'none';
          if (dom.idePreviewResizer.setPointerCapture) {
            try { dom.idePreviewResizer.setPointerCapture(e.pointerId); } catch (_e) { }
          }
          e.preventDefault();
        });
        dom.idePreviewResizer.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          applyResize(e.clientY);
        });
        dom.idePreviewResizer.addEventListener('pointerup', endDrag);
        dom.idePreviewResizer.addEventListener('pointercancel', endDrag);
        global.addEventListener('pointermove', (e) => { if (dragging) applyResize(e.clientY); });
        global.addEventListener('pointerup', endDrag);
        global.addEventListener('pointercancel', endDrag);
      }

      // Diff Modal buttons
      const closeDiff = () => { state.pendingDiff = null; dom.diffModal.classList.add('hidden'); };
      dom.closeDiffBtn.addEventListener('click', closeDiff);
      dom.diffRejectBtn.addEventListener('click', () => { dom.ideStatus.textContent = 'Diff rejected'; closeDiff(); });
      dom.diffNewBtn.addEventListener('click', () => {
        if (!state.pendingDiff) return;
        const { name, newContent } = state.pendingDiff;
        const dot = name.lastIndexOf('.');
        const copyName = dot > 0 ? `${name.slice(0, dot)}-ai${name.slice(dot)}` : `${name}-ai`;
        closeDiff();
        openCodeInIde(copyName, newContent, true);
      });
      dom.diffOverrideChk.addEventListener('change', () => {
        if (!state.pendingDiff) return;
        dom.diffAcceptBtn.disabled = state.pendingDiff.inv.blocked && !dom.diffOverrideChk.checked;
      });
      dom.diffAcceptBtn.addEventListener('click', async () => {
        if (!state.pendingDiff) return;
        if (state.pendingDiff.inv.blocked && !dom.diffOverrideChk.checked) return;
        const { name, newContent, langId, impact, inv } = state.pendingDiff;
        const overridden = inv.blocked && dom.diffOverrideChk.checked;
        closeDiff();
        openCodeInIde(name, newContent, true);
        const rcpt = await SURGEON.createReceipt({
          action: overridden ? 'diff-accept-override' : 'diff-accept',
          actor: 'human', lang: langId, osTarget: state.targetId, filename: name,
          code: newContent, stdout: '', exitCode: 0, durationMs: 0,
          invariantsPassed: inv.passed, risk: impact.risk
        });
        OR.log.add('surgeon', rcpt.action, `${name} · sha:${rcpt.sha256.slice(0, 10)} · ${impact.risk}`);
        dom.ideStatus.textContent = `Accepted · sha:${rcpt.sha256.slice(0, 8)}`;
        if (state.watchMode) runIdePreview();
        hook('runLiveDiagnostics');
      });
      dom.diffModal.addEventListener('click', (e) => { if (e.target === dom.diffModal) closeDiff(); });

      dom.ideFindCase.addEventListener('click', () => {
        state.findCase = !state.findCase;
        dom.ideFindCase.classList.toggle('active', state.findCase);
        dom.ideFindCase.setAttribute('aria-pressed', String(state.findCase));
        updateFindMatches();
      });
      dom.ideFindRegex.addEventListener('click', () => {
        state.findRegex = !state.findRegex;
        dom.ideFindRegex.classList.toggle('active', state.findRegex);
        dom.ideFindRegex.setAttribute('aria-pressed', String(state.findRegex));
        updateFindMatches();
      });
      dom.ideFilename.addEventListener('input', () => {
        const active = getActiveIdeFile();
        if (!active) return;
        active.name = dom.ideFilename.value.trim() || 'untitled.txt';
        saveIdeFiles();
        const meta = LANGS.resolveByFilename(active.name);
        applyIdeLang(active.name);
        const activeTab = dom.ideTabs.querySelector('.ide-tab.active');
        if (activeTab) {
          activeTab.setAttribute('data-lang', meta.id);
          activeTab.style.setProperty('--lang-color', meta.color);
          const span = activeTab.querySelector('span:not(.tab-close)');
          if (span) span.textContent = active.name;
        }
        syncHighlight();
        renderTree();
      });
      dom.ideDup.addEventListener('click', () => {
        const active = getActiveIdeFile();
        if (!active) return;
        const dot = active.name.lastIndexOf('.');
        const copyName = dot > 0 ? `${active.name.slice(0, dot)}-copy${active.name.slice(dot)}` : `${active.name}-copy`;
        const copy = { id: uid('ide'), name: copyName, content: active.content };
        state.ideFiles.push(copy);
        state.activeIdeId = copy.id;
        saveIdeFiles(); renderIde();
        dom.ideStatus.textContent = 'Duplicated';
      });
      dom.ideFormat.addEventListener('click', formatIdeCode);
      dom.ideFindToggle.addEventListener('click', () => {
        const hidden = dom.ideFindBar.classList.toggle('hidden');
        if (!hidden) { dom.ideFindInput.focus(); updateFindMatches(); }
      });
      dom.ideFindClose.addEventListener('click', () => dom.ideFindBar.classList.add('hidden'));
      dom.ideFindInput.addEventListener('input', () => updateFindMatches());
      dom.ideFindInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); updateFindMatches(e.shiftKey ? 'prev' : 'next'); }
      });
      dom.ideFindNext.addEventListener('click', () => updateFindMatches('next'));
      dom.ideFindPrev.addEventListener('click', () => updateFindMatches('prev'));
      dom.ideReplaceBtn.addEventListener('click', () => {
        const active = getActiveIdeFile();
        const needle = dom.ideFindInput.value;
        if (!active || !needle || state.findIdx < 0 || !state.findMatches.length) return;
        history.push(active.id, active.content);
        const hit = state.findMatches[state.findIdx];
        dom.ideEditor.setRangeText(dom.ideReplaceInput.value, hit.start, hit.start + hit.len, 'end');
        dom.ideEditor.dispatchEvent(new Event('input'));
        updateFindMatches('next');
      });
      dom.ideReplaceAllBtn.addEventListener('click', () => {
        const active = getActiveIdeFile();
        const re = buildFindRegex(dom.ideFindInput.value);
        if (!active || !re) return;
        history.push(active.id, active.content);
        dom.ideEditor.value = dom.ideEditor.value.replace(re, dom.ideReplaceInput.value);
        dom.ideEditor.dispatchEvent(new Event('input'));
        dom.ideStatus.textContent = 'Replaced all';
      });
      dom.ideWrapBtn.addEventListener('click', () => { state.idePrefs.wrap = !state.idePrefs.wrap; applyIdePrefs(); });
      dom.ideFontDec.addEventListener('click', () => { state.idePrefs.fontSize -= 1; applyIdePrefs(); });
      dom.ideFontInc.addEventListener('click', () => { state.idePrefs.fontSize += 1; applyIdePrefs(); });
      dom.ideNew.addEventListener('click', () => {
        const file = { id: uid('ide'), name: `file-${state.ideFiles.length + 1}.rs`, content: '' };
        state.ideFiles.push(file);
        state.activeIdeId = file.id;
        saveIdeFiles();
        renderIde();
        dom.ideEditor.focus();
      });
      dom.ideRun.addEventListener('click', runIdePreview);
      dom.idePreviewClose.addEventListener('click', () => {
        dom.idePreviewWrap.classList.add('hidden');
        dom.idePreviewResizer.classList.add('hidden');
      });
      dom.ideSendChat.addEventListener('click', () => {
        const active = getActiveIdeFile();
        if (!active) return;
        const sel = dom.ideEditor.value.slice(dom.ideEditor.selectionStart, dom.ideEditor.selectionEnd);
        const snippet = sel.trim() ? sel : active.content;
        const tag = sel.trim() ? `IDE Selection: ${active.name}` : `IDE: ${active.name}`;
        hook('addContextItem', { kind: 'code', label: tag, content: snippet.slice(0, 16000) });
        dom.ideStatus.textContent = sel.trim() ? 'Selection attached' : 'File attached';
      });
      dom.ideCopy.addEventListener('click', () => {
        navigator.clipboard?.writeText(dom.ideEditor.value).catch(() => {});
        dom.ideStatus.textContent = 'Copied';
        if (global.ConstructUToast) global.ConstructUToast('Copied code to clipboard', 'ok');
      });
      dom.ideDownload.addEventListener('click', () => {
        saveActiveFile();
        const active = getActiveIdeFile();
        if (active && global.ConstructUToast) global.ConstructUToast(`Saved ${active.name}`, 'ok');
      });
      dom.ideDelete.addEventListener('click', () => closeIdeTab(state.activeIdeId));
    }

    return {
      getActiveIdeFile,
      saveIdeFiles,
      syncHighlight,
      renderTree,
      updateLineNumbers,
      langKeyFromExt,
      langKeyFromName,
      updateTargetUi,
      applyIdeLang,
      applyIdePrefs,
      updateIdeStats,
      closeIdeTab,
      renderIde,
      openDiffModal,
      openCodeInIde,
      undoIde,
      redoIde,
      toggleComment,
      formatIdeCode,
      buildFindRegex,
      updateFindMatches,
      checkBridge,
      escapeHtml,
      renderMarkdownSimple,
      showConsole,
      showFrame,
      runIdePreview,
      reopenClosedTab,
      bindIdeEvents,
    };
  }

  global.ConstructUIdeModule = {
    VERSION: '1.23.0',
    create,
  };
})(window);
