(() => {
  'use strict';

  const STORAGE = {
    theme: 'cu-studio-theme-v2',
    settings: 'cu-studio-settings',
    ideFiles: 'cu-studio-ide-files-v2',
    idePrefs: 'cu-studio-ide-prefs',
    osTarget: 'cu-studio-os-target'
  };

  const LANGS = window.ConstructULangs;
  const TARGETS = window.ConstructUTargets;
  const TOOLS = window.ConstructUIdeTools;
  const OR = window.ConstructUOR;
  const LANG_RAG = window.ConstructULangRAG;
  const LANG_RSI = window.ConstructULangRSI;
  const SURGEON = window.ConstructUSurgeon;
  const KNOW = window.ConstructUKnowledge;
  const EDITOR_PRO = window.ConstructUEditorPro;
  const AGENT_PORT = window.ConstructUAgentPort;
  const REA = window.ConstructUREA;
  const GPU_BG = window.ConstructUGpuBackdrop;
  const DEBUGGER = window.ConstructUDebugger;
  const history = TOOLS.createHistory();
  const diskHandles = new Map();
  const closedTabs = [];
  const BRIDGE_URL = 'http://127.0.0.1:8766';

  const DEFAULT_SETTINGS = {
    provider: 'openai',
    endpoint: 'http://127.0.0.1:8080/v1/chat/completions',
    model: 'qwen4-35b-a3b',
    apiKey: '',
    feqMode: 'turbo',
    feqThink: true
  };

  const DEFAULT_IDE_FILES = [
    {
      id: 'welcome-rs',
      name: 'main.rs',
      content: 'fn main() {\n    println!("Construct U // Rust ready");\n}\n'
    }
  ];

  const state = {
    theme: localStorage.getItem(STORAGE.theme) || 'color',
    settings: loadJson(STORAGE.settings, DEFAULT_SETTINGS),
    files: [],
    activePreviewFileId: null,
    contextItems: [],
    ideFiles: [],
    activeIdeId: null,
    idePrefs: loadJson(STORAGE.idePrefs, { fontSize: 13, wrap: false }),
    targetId: localStorage.getItem(STORAGE.osTarget) || 'universal',
    targetTab: 'os',
    findMatches: [],
    findIdx: -1,
    findCase: false,
    findRegex: false,
    pendingDiff: null,
    bridgeOnline: false,
    bridgeToolchains: {},
    bridgeLsp: {},
    bridgeToolchainInstall: {},
    bridgeRea: null,
    lastReaReport: null,
    foldedActive: false,
    watchMode: false,
    liveDiags: [],
    dirtyIds: new Set(),
    lastBridgeStderr: '',
    surgeryAttempt: 0,
    researchMode: 'web',
    researchHistory: [],
    lastResearch: null,
    messages: [],
    webOnSend: false,
    ttsEnabled: false,
    recognition: null,
    isListening: false,
    isStreaming: false,
    abortController: null,
    webllmEngine: null
  };
  state.activeIdeId = state.ideFiles[0]?.id || null;

  const $ = (id) => document.getElementById(id);
  const dom = {
    workspace: $('workspace'),
    panelLeft: $('panel-left'),
    panelRight: $('panel-right'),
    resizerLeft: $('resizer-left'),
    resizerRight: $('resizer-right'),
    toggleLeft: $('toggle-left-btn'),
    toggleRight: $('toggle-right-btn'),
    closeLeft: $('close-left-btn'),
    closeRight: $('close-right-btn'),
    newChat: $('new-chat-btn'),
    chatStream: $('chat-stream'),
    emptyState: $('empty-state'),
    composerForm: $('composer-form'),
    chatInput: $('chat-input'),
    contextChips: $('context-chips'),
    attachBtn: $('attach-btn'),
    webToggle: $('web-toggle-btn'),
    codeToggle: $('code-toggle-btn'),
    ttsToggle: $('tts-toggle-btn'),
    micBtn: $('mic-btn'),
    sendBtn: $('send-btn'),
    voiceIndicator: $('voice-indicator'),
    voiceStatus: $('voice-status-text'),
    voiceStop: $('voice-stop-btn'),
    fileSearch: $('file-search'),
    fileUpload: $('file-upload-input'),
    dropZone: $('drop-zone'),
    fileList: $('file-list'),
    filePreview: $('file-preview'),
    filePreviewName: $('file-preview-name'),
    filePreviewBody: $('file-preview-body'),
    fileOpenIde: $('file-open-ide-btn'),
    filePreviewClose: $('file-preview-close'),
    researchForm: $('research-form'),
    researchQuery: $('research-query'),
    researchChannels: $('research-channels'),
    researchStatus: $('research-status'),
    researchHistory: $('research-history'),
    researchDigestCard: $('research-digest-card'),
    researchDigestBody: $('research-digest-body'),
    researchSendAllBtn: $('research-send-all-btn'),
    researchResults: $('research-results'),
    ideTabs: $('ide-tabs'),
    ideLangBadge: $('ide-lang-badge'),
    ideFilename: $('ide-filename'),
    ideStatus: $('ide-status'),
    ideEditor: $('ide-editor'),
    ideHighlight: $('ide-highlight'),
    ideLines: $('ide-lines'),
    ideTree: $('ide-tree'),
    ideTreeBtn: $('ide-tree-btn'),
    ideNew: $('ide-new-btn'),
    ideOpenDirBtn: $('ide-open-dir-btn'),
    ideOpenDirInput: $('ide-open-dir-input'),
    ideZipBtn: $('ide-zip-btn'),
    ideUndoBtn: $('ide-undo-btn'),
    ideRedoBtn: $('ide-redo-btn'),
    ideGotoBtn: $('ide-goto-btn'),
    ideAiBtn: $('ide-ai-btn'),
    ideAiBar: $('ide-ai-bar'),
    ideLangsBtn: $('ide-langs-btn'),
    ideDup: $('ide-dup-btn'),
    ideFormat: $('ide-format-btn'),
    ideFindToggle: $('ide-find-toggle-btn'),
    ideFindCase: $('ide-find-case-btn'),
    ideFindRegex: $('ide-find-regex-btn'),
    ideWrapBtn: $('ide-wrap-btn'),
    ideFontDec: $('ide-font-dec-btn'),
    ideFontInc: $('ide-font-inc-btn'),
    ideRun: $('ide-run-btn'),
    ideSendChat: $('ide-send-chat-btn'),
    ideCopy: $('ide-copy-btn'),
    ideDownload: $('ide-download-btn'),
    ideDelete: $('ide-delete-btn'),
    ideFindBar: $('ide-find-bar'),
    ideFindInput: $('ide-find-input'),
    ideFindCount: $('ide-find-count'),
    ideFindPrev: $('ide-find-prev-btn'),
    ideFindNext: $('ide-find-next-btn'),
    ideFindClose: $('ide-find-close-btn'),
    ideReplaceInput: $('ide-replace-input'),
    ideReplaceBtn: $('ide-replace-btn'),
    ideReplaceAllBtn: $('ide-replace-all-btn'),
    ideCursorPos: $('ide-cursor-pos'),
    ideDocStats: $('ide-doc-stats'),
    ideWrapLabel: $('ide-wrap-label'),
    ideLangDot: $('ide-lang-dot'),
    ideLangName: $('ide-lang-name'),
    idePreviewResizer: $('ide-preview-resizer'),
    idePreviewWrap: $('ide-preview-wrap'),
    idePreviewTitle: $('ide-preview-title'),
    idePreviewFrame: $('ide-preview-frame'),
    ideConsoleOut: $('ide-console-out'),
    idePreviewClose: $('ide-preview-close'),
    ideBridgeBtn: $('ide-bridge-btn'),
    diffModal: $('diff-modal'),
    closeDiffBtn: $('close-diff-btn'),
    diffFilename: $('diff-filename'),
    diffSummary: $('diff-summary'),
    diffView: $('diff-view'),
    diffRiskPill: $('diff-risk-pill'),
    diffInvPill: $('diff-inv-pill'),
    diffImpactBody: $('diff-impact-body'),
    diffInvBody: $('diff-inv-body'),
    diffOverrideWrap: $('diff-override-wrap'),
    diffOverrideChk: $('diff-override-chk'),
    diffRejectBtn: $('diff-reject-btn'),
    diffNewBtn: $('diff-new-btn'),
    diffAcceptBtn: $('diff-accept-btn'),
    ideSurgeryBtn: $('ide-surgery-btn'),
    orInvCount: $('or-inv-count'),
    orInvList: $('or-inv-list'),
    orInvForm: $('or-inv-form'),
    orInvLabel: $('or-inv-label'),
    orInvPattern: $('or-inv-pattern'),
    orInvLang: $('or-inv-lang'),
    orRcptList: $('or-rcpt-list'),
    orRcptExportBtn: $('or-rcpt-export-btn'),
    orRcptClearBtn: $('or-rcpt-clear-btn'),
    settingsBtn: $('settings-btn'),
    settingsModal: $('settings-modal'),
    closeSettings: $('close-settings-btn'),
    providerSelect: $('provider-select'),
    endpointField: $('endpoint-field'),
    endpointInput: $('endpoint-input'),
    modelInput: $('model-input'),
    apikeyField: $('apikey-field'),
    apikeyInput: $('apikey-input'),
    webllmLoadBtn: $('webllm-load-btn'),
    settingsStatus: $('settings-status'),
    saveSettingsBtn: $('save-settings-btn'),
    langModal: $('lang-modal'),
    closeLangBtn: $('close-lang-btn'),
    langCountPill: $('lang-count-pill'),
    langForm: $('lang-plugin-form'),
    lpId: $('lp-id'),
    lpName: $('lp-name'),
    lpExt: $('lp-ext'),
    lpAliases: $('lp-aliases'),
    lpColorPicker: $('lp-color-picker'),
    lpColor: $('lp-color'),
    lpContrast: $('lp-contrast'),
    lpRunner: $('lp-runner'),
    lpStatus: $('lp-status'),
    lpImportBtn: $('lp-import-btn'),
    lpImportFile: $('lp-import-file'),
    lpExportBtn: $('lp-export-btn'),
    lpSearch: $('lp-search'),
    lpGrid: $('lp-grid'),
    ideTargetBtn: $('ide-target-btn'),
    targetModal: $('target-modal'),
    closeTargetBtn: $('close-target-btn'),
    targetCountPill: $('target-count-pill'),
    buildHintLabel: $('build-hint-label'),
    buildHintCmd: $('build-hint-cmd'),
    buildHintCopyBtn: $('build-hint-copy-btn'),
    tmTabOs: $('tm-tab-os'),
    tmTabBrowsers: $('tm-tab-browsers'),
    targetSearch: $('target-search'),
    targetGrid: $('target-grid'),
    targetForm: $('target-plugin-form'),
    tpId: $('tp-id'),
    tpName: $('tp-name'),
    tpArch: $('tp-arch'),
    tpRust: $('tp-rust'),
    tpStatus: $('tp-status'),
    orViewCode: $('or-view-code'),
    orViewDeps: $('or-view-deps'),
    orViewNurses: $('or-view-nurses'),
    orViewAgents: $('or-view-agents'),
    orDepsScanBtn: $('or-deps-scan-btn'),
    orGenCargoBtn: $('or-gen-cargo-btn'),
    orGenPkgBtn: $('or-gen-pkg-btn'),
    orGenCmakeBtn: $('or-gen-cmake-btn'),
    orDepsList: $('or-deps-list'),
    orDepsBadge: $('or-deps-badge'),
    orAutoSyncBtn: $('or-auto-sync-btn'),
    orDoctorStatus: $('or-doctor-status'),
    orDoctorBody: $('or-doctor-body'),
    orTruthForm: $('or-truth-form'),
    orTruthQuery: $('or-truth-query'),
    orTruthStatus: $('or-truth-status'),
    orTruthResults: $('or-truth-results'),
    orNurseRoster: $('or-nurse-roster'),
    orTrinityForm: $('or-trinity-form'),
    orTrinityQuery: $('or-trinity-query'),
    orTrinityWebChk: $('or-trinity-web-chk'),
    orTrinityStatus: $('or-trinity-status'),
    orTrinityScope: $('or-trinity-scope'),
    orRagCountPill: $('or-rag-count-pill'),
    orRagPackMeta: $('or-rag-pack-meta'),
    orTrinityResults: $('or-trinity-results'),
    orRagAddForm: $('or-rag-add-form'),
    orRagChunkTitle: $('or-rag-chunk-title'),
    orRagChunkText: $('or-rag-chunk-text'),
    orRsiTitle: $('or-rsi-title'),
    orRsiStats: $('or-rsi-stats'),
    orRsiGraph: $('or-rsi-graph'),
    orRsiForm: $('or-rsi-form'),
    orRsiQuery: $('or-rsi-query'),
    orRsiNote: $('or-rsi-note'),
    orRsiStatus: $('or-rsi-status'),
    orGuardRunBtn: $('or-guard-run-btn'),
    orGuardResults: $('or-guard-results'),
    orMcpForm: $('or-mcp-form'),
    orMcpName: $('or-mcp-name'),
    orMcpUrl: $('or-mcp-url'),
    orMcpExportBtn: $('or-mcp-export-btn'),
    orMcpList: $('or-mcp-list'),
    orNurseForm: $('or-nurse-form'),
    orNurseId: $('or-nurse-id'),
    orNurseName: $('or-nurse-name'),
    orNurseRole: $('or-nurse-role'),
    orHitlGateChk: $('or-hitl-gate-chk'),
    orAgentForm: $('or-agent-form'),
    orAgentId: $('or-agent-id'),
    orAgentName: $('or-agent-name'),
    orAgentRole: $('or-agent-role'),
    orAgentList: $('or-agent-list'),
    orLogList: $('or-log-list'),
    orLogExportBtn: $('or-log-export-btn'),
    orLogClearBtn: $('or-log-clear-btn'),
    orPendingRsiPill: $('or-pending-rsi-pill'),
    orCkptSaveBtn: $('or-ckpt-save-btn'),
    orSnapshotCopyBtn: $('or-snapshot-copy-btn'),
    orCkptList: $('or-ckpt-list'),
    orWsPill: $('or-ws-pill'),
    orWsBtn: $('or-ws-btn'),
    ideFoldBtn: $('ide-fold-btn'),
    ideTermBtn: $('ide-term-btn'),
    ideTermForm: $('ide-term-form'),
    ideTermShell: $('ide-term-shell'),
    ideTermPrompt: $('ide-term-prompt'),
    ideTermInput: $('ide-term-input'),
    ideTermClearBtn: $('ide-term-clear-btn'),
    orLspRefreshBtn: $('or-lsp-refresh-btn'),
    orLspList: $('or-lsp-list'),
    orReaStatusPill: $('or-rea-status-pill'),
    orReaScanActiveBtn: $('or-rea-scan-active-btn'),
    orReaFileInput: $('or-rea-file-input'),
    orReaCopyMcpBtn: $('or-rea-copy-mcp-btn'),
    orReaSendChatBtn: $('or-rea-send-chat-btn'),
    orReaReport: $('or-rea-report'),
    orReaDomainSearch: $('or-rea-domain-search'),
    orReaDomains: $('or-rea-domains'),
    ideWatchBtn: $('ide-watch-btn'),
    ideDbgBtn: $('ide-dbg-btn'),
    ideDiagBar: $('ide-diag-bar'),
    ideDiagPill: $('ide-diag-pill'),
    ideDiagChips: $('ide-diag-chips'),
    ideDbgPanel: $('ide-dbg-panel'),
    ideDbgTraceBtn: $('ide-dbg-trace-btn'),
    ideDbgDiffGreenBtn: $('ide-dbg-diff-green-btn'),
    ideDbgRestoreGreenBtn: $('ide-dbg-restore-green-btn'),
    ideDbgClearBpBtn: $('ide-dbg-clear-bp-btn'),
    ideDbgMeta: $('ide-dbg-meta'),
    ideDbgCmd: $('ide-dbg-cmd'),
    ideDbgFrames: $('ide-dbg-frames'),
    ideHealthPill: $('ide-health-pill'),
    orGitBranchPill: $('or-git-branch-pill'),
    orGitRefreshBtn: $('or-git-refresh-btn'),
    orGitGraph: $('or-git-graph')
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...fallback, ...JSON.parse(raw) } : structuredClone(fallback);
    } catch (err) {
      console.warn(`Failed reading ${key}:`, err);
      return structuredClone(fallback);
    }
  }

  function loadJsonArray(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : fallback;
      return Array.isArray(parsed) && parsed.length ? parsed : structuredClone(fallback);
    } catch (err) {
      console.warn(`Failed reading ${key}:`, err);
      return structuredClone(fallback);
    }
  }

  // Fix array state if loaded from object spread
  state.ideFiles = loadJsonArray(STORAGE.ideFiles, DEFAULT_IDE_FILES);
  state.activeIdeId = state.ideFiles[0]?.id || null;

  function uid(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function setTheme(theme) {
    const valid = ['white', 'grey', 'dark', 'color'].includes(theme) ? theme : 'color';
    state.theme = valid;
    document.documentElement.setAttribute('data-theme', valid);
    localStorage.setItem(STORAGE.theme, valid);
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === valid);
    });
    if (GPU_BG) GPU_BG.setActive(valid === 'dark');
  }

  function setPanelOpen(side, open) {
    const panel = side === 'left' ? dom.panelLeft : dom.panelRight;
    const resizer = side === 'left' ? dom.resizerLeft : dom.resizerRight;
    panel.classList.toggle('open', open);
    resizer.classList.toggle('active', open);
    if (side === 'right') dom.codeToggle.classList.toggle('active', open);
  }

  function togglePanel(side) {
    const panel = side === 'left' ? dom.panelLeft : dom.panelRight;
    setPanelOpen(side, !panel.classList.contains('open'));
  }

  function switchLeftTab(tabName) {
    document.querySelectorAll('[data-left-tab]').forEach((btn) => {
      const active = btn.dataset.leftTab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $('left-tab-files').classList.toggle('active', tabName === 'files');
    $('left-tab-research').classList.toggle('active', tabName === 'research');
    const histTab = $('left-tab-history');
    if (histTab) histTab.classList.toggle('active', tabName === 'history');
    if (tabName === 'history' && typeof renderHistoryPanel === 'function') renderHistoryPanel();
  }

  function bindResizer(resizerEl, side) {
    let dragging = false;
    resizerEl.addEventListener('mousedown', (e) => {
      dragging = true;
      resizerEl.classList.add('dragging');
      document.body.style.userSelect = 'none';
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const maxW = Math.min(680, Math.floor(window.innerWidth * 0.45));
      const raw = side === 'left' ? e.clientX : window.innerWidth - e.clientX;
      const clamped = Math.max(240, Math.min(maxW, raw));
      const cssVar = side === 'left' ? '--panel-left-w' : '--panel-right-w';
      document.documentElement.style.setProperty(cssVar, `${clamped}px`);
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      resizerEl.classList.remove('dragging');
      document.body.style.userSelect = '';
    });
  }

  /* CONTEXT CHIPS */
  function addContextItem(item) {
    if (state.contextItems.some((x) => x.label === item.label)) return;
    state.contextItems.push(item);
    renderContextChips();
  }

  function renderContextChips() {
    dom.contextChips.innerHTML = '';
    state.contextItems.forEach((item, idx) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      if (item.isImage && item.dataUrl) {
        const thumb = document.createElement('img');
        thumb.className = 'chip-thumb';
        thumb.src = item.dataUrl;
        thumb.alt = item.label || 'image';
        chip.appendChild(thumb);
      }
      const label = document.createElement('span');
      label.textContent = item.label;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Remove from context';
      remove.addEventListener('click', () => {
        state.contextItems.splice(idx, 1);
        renderContextChips();
      });
      chip.append(label, remove);
      dom.contextChips.appendChild(chip);
    });
  }

  /* LEFT PANEL: FILES */
  function formatBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1048576).toFixed(1)} MB`;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });
  }

  function isImageFile(file) {
    return Boolean((file.type && file.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name || ''));
  }

  async function ingestFiles(fileList, opts) {
    const keepPanelClosed = Boolean(opts && opts.quiet);
    for (const file of fileList) {
      if (isImageFile(file)) {
        try {
          const dataUrl = await readFileAsDataUrl(file);
          const entry = {
            id: uid('file'),
            name: file.name || `image-${Date.now()}.png`,
            size: file.size || 0,
            content: '[Image attached for 27L Vision]',
            isImage: true,
            dataUrl,
            mimeType: file.type || 'image/png'
          };
          state.files.push(entry);
          addContextItem({ kind: 'image', label: entry.name, isImage: true, dataUrl, content: '' });
        } catch (err) {
          console.warn(`Could not read image ${file.name}:`, err);
        }
        continue;
      }
      let text = '';
      try {
        text = await file.text();
      } catch (err) {
        console.warn(`Could not read ${file.name}:`, err);
        text = `[Binary or unreadable file: ${err.message}]`;
      }
      const entry = { id: uid('file'), name: file.name, size: file.size, content: text };
      state.files.push(entry);
      addContextItem({ kind: 'file', label: file.name, content: text.slice(0, 16000) });
    }
    renderFileList();
    if (!keepPanelClosed) {
      setPanelOpen('left', true);
      switchLeftTab('files');
    }
  }

  function renderFileList() {
    const query = dom.fileSearch.value.trim().toLowerCase();
    dom.fileList.innerHTML = '';
    const filtered = state.files.filter((f) => f.name.toLowerCase().includes(query));
    filtered.forEach((file) => {
      const li = document.createElement('li');
      li.className = 'file-item';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'fname';
      nameSpan.textContent = file.name;
      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'fsize';
      sizeSpan.textContent = formatBytes(file.size);
      const delBtn = document.createElement('button');
      delBtn.className = 'icon-btn tiny';
      delBtn.textContent = '×';
      delBtn.title = 'Remove file';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.files = state.files.filter((x) => x.id !== file.id);
        if (state.activePreviewFileId === file.id) {
          dom.filePreview.classList.add('hidden');
          state.activePreviewFileId = null;
        }
        renderFileList();
      });
      li.append(nameSpan, sizeSpan, delBtn);
      li.addEventListener('click', () => previewLocalFile(file));
      dom.fileList.appendChild(li);
    });
  }

  function previewLocalFile(file) {
    state.activePreviewFileId = file.id;
    dom.filePreviewName.textContent = file.name;
    dom.filePreviewBody.innerHTML = '';
    if (file.isImage && file.dataUrl) {
      const img = document.createElement('img');
      img.className = 'file-preview-img';
      img.src = file.dataUrl;
      img.alt = file.name;
      dom.filePreviewBody.appendChild(img);
    } else {
      dom.filePreviewBody.textContent = file.content.slice(0, 8000);
    }
    dom.filePreview.classList.remove('hidden');
  }

  /* LEFT PANEL: DEEP 9-SOURCE RRF WEB RESEARCH (PERPLEXITY-STYLE CITATIONS) */
  function renderResearchHistory() {
    dom.researchHistory.innerHTML = '';
    state.researchHistory.slice(0, 6).forEach((hq) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hist-chip';
      btn.textContent = hq.length > 22 ? `${hq.slice(0, 22)}…` : hq;
      btn.title = hq;
      btn.addEventListener('click', () => runWebResearch(hq));
      dom.researchHistory.appendChild(btn);
    });
  }

  async function runWebResearch(query, modeOverride) {
    const q = String(query || '').trim();
    if (!q) return [];
    const mode = modeOverride || state.researchMode || 'web';
    setPanelOpen('left', true);
    switchLeftTab('research');
    dom.researchQuery.value = q;
    dom.researchStatus.textContent = `Fan-out (${mode}) across live sources for "${q}"...`;
    dom.researchResults.innerHTML = '';
    dom.researchChannels.innerHTML = '';
    dom.researchDigestCard.classList.add('hidden');

    if (!state.researchHistory.includes(q)) {
      state.researchHistory.unshift(q);
      if (state.researchHistory.length > 8) state.researchHistory.pop();
      renderResearchHistory();
    }

    const res = await KNOW.search(q, mode);
    state.lastResearch = res;
    renderResearchResults(res);
    OR.log.add('web-trinity', 'deep-search', `"${q}" (${mode}) → ${res.results.length} fused${res.cached ? ' [cache]' : ''}`);
    return res.results;
  }

  function renderResearchResults(payload) {
    const { results, channels, digest, cached } = payload;
    dom.researchChannels.innerHTML = '';
    channels.forEach((c) => {
      const chip = document.createElement('span');
      chip.className = `ch-chip ${c.ok ? 'ok' : 'err'}`;
      chip.textContent = c.ok ? `${c.name}: ${c.count} · ${c.ms}ms` : `${c.name}: ${c.error}`;
      dom.researchChannels.appendChild(chip);
    });

    dom.researchResults.innerHTML = '';
    if (!results.length) {
      dom.researchStatus.textContent = 'No live results returned (check channel chips above).';
      dom.researchDigestCard.classList.add('hidden');
      return;
    }

    dom.researchStatus.textContent = `${results.length} RRF-fused result(s)${cached ? ' · instant cache' : ''} · k=${KNOW.RRF_K}`;
    if (digest) {
      dom.researchDigestBody.textContent = digest;
      dom.researchDigestCard.classList.remove('hidden');
    }

    results.forEach((r) => {
      const card = document.createElement('article');
      card.className = 'research-card';
      const head = document.createElement('div');
      const cite = document.createElement('span');
      cite.className = 'cite-num';
      cite.textContent = `[${r.cite}]`;
      const link = document.createElement('a');
      link.href = r.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = r.title;
      head.append(cite, link);
      const body = document.createElement('p');
      body.textContent = r.snippet;
      const foot = document.createElement('div');
      foot.className = 'research-card-foot';
      const src = document.createElement('span');
      src.textContent = `${r.sources.join(' + ')} · RRF ${r.rrf} · ${Math.round(r.confidence * 100)}%`;
      const addBtn = document.createElement('button');
      addBtn.className = 'text-btn';
      addBtn.textContent = '+ Use in chat';
      addBtn.addEventListener('click', () => {
        addContextItem({ kind: 'web', label: `[${r.cite}] ${r.title.slice(0, 24)}`, content: `[${r.cite}] ${r.title} (${r.url})\n${r.snippet}` });
      });
      foot.append(src, addBtn);
      card.append(head, body, foot);
      dom.researchResults.appendChild(card);
    });
  }

  /* RIGHT PANEL: CODE IDE */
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
    if (state.dirtyIds.has(fileId) && !window.confirm(`Close "${target.name}"? (Use Ctrl+Shift+T to reopen.)`)) return;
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

  window.addEventListener('construct-u-open-snippet', (ev) => {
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
        if (typeof renderOrLspMatrix === 'function') renderOrLspMatrix();
        fetch(`${BRIDGE_URL}/rea/status`).then((r) => r.json()).then((d) => {
          if (d && d.ok) {
            state.bridgeRea = d;
            if (typeof renderOrRea === 'function') renderOrRea();
          }
        }).catch(() => {});
        if (verbose) dom.ideStatus.textContent = `Bridge live (${Object.entries(state.bridgeToolchains).filter(([,v]) => v).map(([k]) => k).join(', ') || 'none'})`;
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
    if (typeof renderOrLspMatrix === 'function') renderOrLspMatrix();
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

  /* CHAT RENDERING */
  function createMessageRow(role) {
    dom.emptyState.classList.add('hidden');
    const row = document.createElement('div');
    row.className = `msg-row ${role}`;
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    row.appendChild(bubble);
    dom.chatStream.appendChild(row);
    dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
    return bubble;
  }

  function extForLang(lang) {
    const meta = LANGS.resolveByFence(lang);
    return meta.ext?.[0] ? meta.ext[0].slice(1) : 'txt';
  }

  function renderFencedBlocks(target, text) {
    const fence = /```([\w+-]*)\n?([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;
    while ((match = fence.exec(text)) !== null) {
      if (match.index > lastIndex) {
        const span = document.createElement('span');
        span.textContent = text.slice(lastIndex, match.index);
        target.appendChild(span);
      }
      const lang = match[1] || 'text';
      const meta = LANGS.resolveByFence(lang);
      const code = match[2].replace(/\n$/, '');
      const wrap = document.createElement('div');
      wrap.className = 'msg-code-block';
      wrap.setAttribute('data-lang', meta.id);
      wrap.style.setProperty('--lang-color', meta.color);
      const head = document.createElement('div');
      head.className = 'msg-code-head';
      const langWrap = document.createElement('span');
      langWrap.className = 'msg-code-lang-wrap';
      const dot = document.createElement('i');
      dot.className = 'lang-dot';
      const langSpan = document.createElement('span');
      langSpan.textContent = meta.name || lang;
      langWrap.append(dot, langSpan);
      const actions = document.createElement('div');
      actions.className = 'msg-code-actions';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'text-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(code).catch(() => {});
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
      });
      const ideBtn = document.createElement('button');
      ideBtn.className = 'text-btn';
      ideBtn.textContent = 'Edit in IDE →';
      ideBtn.addEventListener('click', () => {
        openCodeInIde(`code-${Date.now().toString(36).slice(-4)}.${extForLang(lang)}`, code);
      });
      actions.append(copyBtn, ideBtn);
      head.append(langWrap, actions);
      const pre = document.createElement('pre');
      pre.textContent = code;
      wrap.append(head, pre);
      target.appendChild(wrap);
      lastIndex = fence.lastIndex;
    }
    if (lastIndex < text.length) {
      const span = document.createElement('span');
      span.textContent = text.slice(lastIndex);
      target.appendChild(span);
    }
  }

  function renderRichText(target, text) {
    target.innerHTML = '';
    const src = String(text || '');
    const thinkRe = /<think>([\s\S]*?)(?:<\/think>|$)/g;
    let cursor = 0;
    let tm;
    while ((tm = thinkRe.exec(src)) !== null) {
      if (tm.index > cursor) {
        renderFencedBlocks(target, src.slice(cursor, tm.index));
      }
      const isClosed = tm[0].endsWith('</think>');
      const details = document.createElement('details');
      details.className = 'cu-think-block';
      if (!isClosed) details.open = true;
      const summary = document.createElement('summary');
      summary.textContent = isClosed ? 'Thinking' : 'Thinking…';
      const body = document.createElement('div');
      body.className = 'cu-think-body';
      body.textContent = tm[1].trim();
      details.append(summary, body);
      target.appendChild(details);
      cursor = thinkRe.lastIndex;
    }
    if (cursor < src.length) {
      renderFencedBlocks(target, src.slice(cursor));
    }
  }

  /* LIVE TALK STREAMING (SpeechRecognition + SpeechSynthesis) */
  function speakText(text) {
    if (!state.ttsEnabled || !('speechSynthesis' in window)) return;
    const clean = text
      .replace(/<think>[\s\S]*?<\/think>/g, ' ')
      .replace(/```[\s\S]*?```/g, ' code block shown in chat ')
      .trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    window.speechSynthesis.speak(utter);
  }

  function startVoiceInput() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      const b = createMessageRow('assistant');
      b.textContent = 'Live Talk speech recognition is not supported in this browser (try Chrome or Edge).';
      return;
    }
    if (state.isListening) {
      stopVoiceInput();
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    let finalText = dom.chatInput.value;
    rec.onstart = () => {
      state.isListening = true;
      dom.micBtn.classList.add('active');
      dom.voiceIndicator.classList.remove('hidden');
      dom.voiceStatus.textContent = 'Listening...';
    };
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const chunk = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += (finalText ? ' ' : '') + chunk;
        else interim += chunk;
      }
      dom.chatInput.value = finalText + (interim ? ` ${interim}` : '');
      autoResizeInput();
      dom.voiceStatus.textContent = interim ? `Hearing: "${interim.slice(0, 42)}"` : 'Listening...';
    };
    rec.onerror = (e) => {
      dom.voiceStatus.textContent = `Mic error: ${e.error}`;
      stopVoiceInput();
    };
    rec.onend = () => stopVoiceInput();
    state.recognition = rec;
    rec.start();
  }

  function stopVoiceInput() {
    if (state.recognition) {
      try { state.recognition.stop(); } catch (err) { console.debug(err); }
      state.recognition = null;
    }
    state.isListening = false;
    dom.micBtn.classList.remove('active');
    dom.voiceIndicator.classList.add('hidden');
  }

  /* REAL STREAMING BACKENDS */
  function setStreaming(active) {
    state.isStreaming = active;
    dom.sendBtn.title = active ? 'Stop generating' : 'Send message';
    dom.sendBtn.innerHTML = active
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>';
  }

  async function streamOllama(messages, onToken, signal) {
    const res = await fetch(state.settings.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: state.settings.model, messages, stream: true }),
      signal
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const json = JSON.parse(line);
        const token = json.message?.content || '';
        if (token) onToken(token);
      }
    }
  }

  async function streamOpenAi(messages, onToken, signal) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.settings.apiKey) headers.Authorization = `Bearer ${state.settings.apiKey}`;
    const body = { model: state.settings.model, messages, stream: true };
    if (/:8080\b/.test(state.settings.endpoint || '') || /^qwen4-35b-a3b/i.test(state.settings.model || '')) {
      body.think = state.settings.feqThink !== false;
      body.mode = state.settings.feqMode || 'turbo';
    }
    const res = await fetch(state.settings.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal
    });
    if (!res.ok) throw new Error(`Endpoint HTTP ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') return;
        const json = JSON.parse(payload);
        const token = json.choices?.[0]?.delta?.content || '';
        if (token) onToken(token);
      }
    }
  }

  async function streamWebLLM(messages, onToken) {
    if (!state.webllmEngine) {
      throw new Error('WebLLM model not loaded yet. Open Settings -> Load WebLLM Model.');
    }
    const stream = await state.webllmEngine.chat.completions.create({ messages, stream: true });
    for await (const chunk of stream) {
      const token = chunk.choices?.[0]?.delta?.content || '';
      if (token) onToken(token);
    }
  }

  async function sendMessage(rawText) {
    const rawTrimmed = rawText.trim();
    const pendingImages = state.contextItems.filter((c) => c.isImage && c.dataUrl);
    if (!rawTrimmed && !pendingImages.length) return;
    if (state.isStreaming) {
      state.abortController?.abort();
      return;
    }

    const text = rawTrimmed || 'Describe this image in detail.';
    stopVoiceInput();
    const userBubble = createMessageRow('user');
    if (pendingImages.length) {
      const imgRow = document.createElement('div');
      imgRow.className = 'msg-img-row';
      pendingImages.forEach((img) => {
        const el = document.createElement('img');
        el.className = 'msg-img-thumb';
        el.src = img.dataUrl;
        el.alt = img.label || 'attached image';
        imgRow.appendChild(el);
      });
      userBubble.appendChild(imgRow);
      const txtEl = document.createElement('div');
      txtEl.textContent = text;
      userBubble.appendChild(txtEl);
    } else {
      userBubble.textContent = text;
    }
    dom.chatInput.value = '';
    autoResizeInput();

    if (state.webOnSend) {
      const webHits = await runWebResearch(text);
      if (webHits.length) {
        const summary = webHits.slice(0, 4).map((r) => `- ${r.title} (${r.url}): ${r.snippet}`).join('\n');
        state.contextItems.push({ kind: 'web', label: `Web: ${text.slice(0, 24)}`, content: summary });
      }
    }

    const imageItems = state.contextItems.filter((c) => c.isImage && c.dataUrl);
    const textItems = state.contextItems.filter((c) => !c.isImage);
    const contextBlock = textItems.length
      ? '\n\n[Attached Context]\n' + textItems.map((c) => `--- ${c.label} ---\n${c.content}`).join('\n\n')
      : '';
    const userMessageContent = (imageItems.length && state.settings.provider === 'openai')
      ? [
          { type: 'text', text: text + contextBlock },
          ...imageItems.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } }))
        ]
      : (text + contextBlock);
    const target = TARGETS.get(state.targetId);
    const activeIde = getActiveIdeFile();
    const activeLang = LANGS.resolveByFilename(activeIde ? activeIde.name : 'main.rs');
    const langPack = LANG_RAG.getPack(activeLang.id);
    const ragHits = LANG_RAG.query(activeLang.id, text, [], 2);
    const ragContext = ragHits.length
      ? `\n\n[Active ${activeLang.name} RAG Pack | Docs: ${langPack.docsUrl} | Test: ${langPack.testCmd} | Lint: ${langPack.lintCmd}]\n` + ragHits.map((h) => `- ${h.source}: ${h.text}`).join('\n')
      : '';
    const liveDiags = DEBUGGER && activeIde ? DEBUGGER.analyzeLive(activeLang.id, activeIde.content, SURGEON) : [];
    const liveErrs = liveDiags.filter((d) => d.severity === 'error');
    const liveWarns = liveDiags.filter((d) => d.severity === 'warning');
    const liveBps = DEBUGGER && activeIde ? DEBUGGER.listBreakpoints(activeIde.name) : [];
    const liveGreen = DEBUGGER && activeIde ? DEBUGGER.getLastGreen(activeIde.name) : null;
    const ckptTop = AGENT_PORT ? AGENT_PORT.listCheckpoints()[0] : null;
    const liveIdeBlock = activeIde ? [
      `\n\n[LIVE IDE STATE — Construct U v1.11.0]`,
      `Active File: ${activeIde.name} (${activeLang.name}) · Watch: ${state.watchMode ? 'ON' : 'OFF'} · Bridge: ${state.bridgeOnline ? 'LIVE' : 'OFF'}`,
      `Diagnostics: ${liveErrs.length} err, ${liveWarns.length} warn` + (liveDiags.length ? ` -> ${liveDiags.slice(0, 4).map((d) => `L${d.line}: ${d.message}`).join(' | ')}` : ''),
      `Breakpoints: ${liveBps.length ? liveBps.map((l) => `L${l}`).join(', ') : 'none'}`,
      `Last Green Receipt: ${liveGreen ? `sha:${liveGreen.sha256.slice(0, 8)}` : 'none'}${ckptTop ? ` | Latest Checkpoint: ${ckptTop.label} (sha:${String(ckptTop.sha256 || '').slice(0, 8)})` : ''}`,
      state.lastReaReport ? `Last REA Triage: ${state.lastReaReport.name} (${state.lastReaReport.format}, H=${state.lastReaReport.entropy})` : ''
    ].filter(Boolean).join('\n') : '';
    const memBlock = window.ConstructUChatMemory ? window.ConstructUChatMemory.buildMemoryPrompt(text, state.activeChatId) : '';
    const apiMessages = [
      { role: 'system', content: `You are Construct U, a concise and helpful assistant. Prioritize fast, robust languages in order: Rust, C++, React (TSX/JSX), Node.js/TypeScript, C, Go, C#, Java, SQL, Swift, Kotlin. Avoid Python unless the user explicitly asks for Python. Active target OS/platform: ${target.name} (${target.arch}, ${target.kernel}). Keep guidance compatible across desktop (Windows/macOS/Linux/FreeBSD/ChromeOS/SteamOS), mobile (Android/iOS/HarmonyOS/KaiOS), and browsers (Blink/Gecko/WebKit). Return code in fenced markdown blocks.${liveIdeBlock}${memBlock}${ragContext}` },
      ...state.messages,
      { role: 'user', content: userMessageContent }
    ];
    state.messages.push({ role: 'user', content: text });
    state.contextItems = [];
    renderContextChips();

    const aiBubble = createMessageRow('assistant');
    aiBubble.classList.add('streaming-cursor');
    let fullReply = '';
    state.abortController = new AbortController();
    setStreaming(true);

    const onToken = (tok) => {
      fullReply += tok;
      renderRichText(aiBubble, fullReply);
      dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
    };

    try {
      if (state.settings.provider === 'ollama') {
        await streamOllama(apiMessages, onToken, state.abortController.signal);
      } else if (state.settings.provider === 'openai') {
        await streamOpenAi(apiMessages, onToken, state.abortController.signal);
      } else {
        await streamWebLLM(apiMessages, onToken);
      }
      state.messages.push({ role: 'assistant', content: fullReply });
      if (window.ConstructUChatMemory) {
        if (!state.activeChatId) state.activeChatId = uid('chat');
        window.ConstructUChatMemory.saveOrUpdateChat(state.activeChatId, state.messages, true);
        if (typeof renderHistoryPanel === 'function') renderHistoryPanel();
      }
      speakText(fullReply);
      if (window.ConstructUModelHub && typeof window.ConstructUModelHub.fetchFeqStatus === 'function') {
        window.ConstructUModelHub.fetchFeqStatus();
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        state.messages.push({ role: 'assistant', content: fullReply || '[Stopped]' });
      } else {
        aiBubble.textContent = `Could not reach ${state.settings.provider} backend (${err.message}). Open the Settings gear (top right) to configure Ollama, an OpenAI-compatible endpoint, or WebLLM.`;
      }
    } finally {
      aiBubble.classList.remove('streaming-cursor');
      setStreaming(false);
      state.abortController = null;
    }
  }

  /* SETTINGS MODAL */
  function syncSettingsFields() {
    const p = dom.providerSelect.value;
    dom.endpointField.classList.toggle('hidden', p === 'webllm');
    dom.apikeyField.classList.toggle('hidden', p !== 'openai');
    dom.webllmLoadBtn.style.display = p === 'webllm' ? 'inline-flex' : 'none';
    if (p === 'ollama' && !dom.endpointInput.value) dom.endpointInput.value = 'http://localhost:11434/api/chat';
    if (p === 'openai' && (!dom.endpointInput.value || dom.endpointInput.value.includes('11434'))) dom.endpointInput.value = 'http://127.0.0.1:8080/v1/chat/completions';
  }

  function openSettings() {
    dom.providerSelect.value = state.settings.provider;
    dom.endpointInput.value = state.settings.endpoint;
    dom.modelInput.value = state.settings.model;
    dom.apikeyInput.value = state.settings.apiKey || '';
    dom.settingsStatus.textContent = '';
    syncSettingsFields();
    dom.settingsModal.classList.remove('hidden');
  }

  async function loadWebLLMModel() {
    dom.settingsStatus.textContent = 'Importing ../web-llm.js...';
    try {
      const webllm = await import('../web-llm.js');
      const modelId = dom.modelInput.value.trim() || 'SmolLM2-135M-Instruct-q4f16_1-MLC';
      state.webllmEngine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: (info) => {
          dom.settingsStatus.textContent = info.text || 'Loading model...';
        }
      });
      dom.settingsStatus.textContent = `Loaded ${modelId}`;
    } catch (err) {
      dom.settingsStatus.textContent = `WebLLM error: ${err.message}`;
    }
  }

  function autoResizeInput() {
    dom.chatInput.style.height = 'auto';
    dom.chatInput.style.height = `${Math.min(180, dom.chatInput.scrollHeight)}px`;
  }

  function bindEvents() {
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice));
    });
    dom.toggleLeft.addEventListener('click', () => togglePanel('left'));
    dom.closeLeft.addEventListener('click', () => setPanelOpen('left', false));
    dom.toggleRight.addEventListener('click', () => togglePanel('right'));
    dom.closeRight.addEventListener('click', () => setPanelOpen('right', false));
    dom.codeToggle.addEventListener('click', () => togglePanel('right'));

    document.querySelectorAll('[data-left-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchLeftTab(btn.dataset.leftTab));
    });

    bindResizer(dom.resizerLeft, 'left');
    bindResizer(dom.resizerRight, 'right');

    function resetChatCanvas() {
      state.messages = [];
      state.contextItems = [];
      state.activeChatId = uid('chat');
      renderContextChips();
      dom.chatStream.querySelectorAll('.msg-row').forEach((el) => el.remove());
      dom.emptyState.classList.remove('hidden');
    }

    dom.newChat.addEventListener('click', () => {
      if (state.messages.length && window.ConstructUChatMemory) {
        if (!state.activeChatId) state.activeChatId = uid('chat');
        window.ConstructUChatMemory.saveOrUpdateChat(state.activeChatId, state.messages, true);
      }
      resetChatCanvas();
      renderHistoryPanel();
    });

    const clearChatBtn = $('clear-chat-btn');
    if (clearChatBtn) {
      clearChatBtn.addEventListener('click', () => {
        if (state.messages.length && !window.confirm('Purge this current chat? (Your other saved chats in History stay intact.)')) return;
        if (state.activeChatId && window.ConstructUChatMemory) window.ConstructUChatMemory.deleteChat(state.activeChatId);
        resetChatCanvas();
        renderHistoryPanel();
      });
    }

    dom.composerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (state.isStreaming) { state.abortController?.abort(); return; }
      sendMessage(dom.chatInput.value);
    });
    dom.chatInput.addEventListener('input', autoResizeInput);
    dom.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage(dom.chatInput.value);
      }
    });
    dom.chatInput.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imgs = [];
      for (const it of items) {
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) imgs.push(f);
        }
      }
      if (imgs.length) ingestFiles(imgs, { quiet: true });
    });
    ['dragenter', 'dragover'].forEach((ev) => {
      dom.composerForm.addEventListener(ev, (e) => { e.preventDefault(); dom.composerForm.classList.add('drag-over'); });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dom.composerForm.addEventListener(ev, (e) => { e.preventDefault(); dom.composerForm.classList.remove('drag-over'); });
    });
    dom.composerForm.addEventListener('drop', (e) => {
      if (e.dataTransfer?.files?.length) ingestFiles(e.dataTransfer.files, { quiet: true });
    });

    dom.attachBtn.addEventListener('click', () => dom.fileUpload.click());
    dom.fileUpload.addEventListener('change', (e) => {
      if (e.target.files?.length) ingestFiles(e.target.files);
      e.target.value = '';
    });
    dom.fileSearch.addEventListener('input', renderFileList);
    dom.filePreviewClose.addEventListener('click', () => dom.filePreview.classList.add('hidden'));
    dom.fileOpenIde.addEventListener('click', () => {
      const f = state.files.find((x) => x.id === state.activePreviewFileId);
      if (f) openCodeInIde(f.name, f.content);
    });

    ['dragenter', 'dragover'].forEach((ev) => {
      dom.dropZone.addEventListener(ev, (e) => { e.preventDefault(); dom.dropZone.classList.add('drag-over'); });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dom.dropZone.addEventListener(ev, (e) => { e.preventDefault(); dom.dropZone.classList.remove('drag-over'); });
    });
    dom.dropZone.addEventListener('drop', (e) => {
      if (e.dataTransfer?.files?.length) ingestFiles(e.dataTransfer.files);
    });

    dom.webToggle.addEventListener('click', () => {
      state.webOnSend = !state.webOnSend;
      dom.webToggle.classList.toggle('active', state.webOnSend);
      dom.webToggle.setAttribute('aria-pressed', String(state.webOnSend));
      if (state.webOnSend) { setPanelOpen('left', true); switchLeftTab('research'); }
    });
    dom.researchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      runWebResearch(dom.researchQuery.value);
    });

    dom.ttsToggle.addEventListener('click', () => {
      state.ttsEnabled = !state.ttsEnabled;
      dom.ttsToggle.classList.toggle('active', state.ttsEnabled);
      dom.ttsToggle.setAttribute('aria-pressed', String(state.ttsEnabled));
      if (!state.ttsEnabled) window.speechSynthesis?.cancel();
    });
    dom.micBtn.addEventListener('click', startVoiceInput);
    dom.voiceStop.addEventListener('click', stopVoiceInput);

    // IDE events
    const saveActiveFile = async () => {
      const active = getActiveIdeFile();
      if (!active) return;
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
      const raw = window.prompt('Go to line number:');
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

    const reopenClosedTab = () => {
      if (!closedTabs.length) { dom.ideStatus.textContent = 'No closed tabs'; return; }
      const restored = closedTabs.pop();
      state.ideFiles.push(restored);
      state.activeIdeId = restored.id;
      saveIdeFiles(); renderIde();
      dom.ideStatus.textContent = `Reopened ${restored.name}`;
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
        const tabDirty = dom.ideTabs.querySelector('.ide-tab.active .dirty-dot');
        if (!tabDirty) renderIde();
      }
      syncHighlight();
      updateLineNumbers();
      updateIdeStats();
      if (!dom.ideFindBar.classList.contains('hidden')) updateFindMatches();
      clearTimeout(depScanTimer);
      depScanTimer = setTimeout(() => {
        dom.orDepsScanBtn?.click();
        if (typeof runLiveDiagnostics === 'function') runLiveDiagnostics();
      }, 220);
    });
    ['click', 'keyup'].forEach((ev) => dom.ideEditor.addEventListener(ev, updateIdeStats));
    dom.ideEditor.addEventListener('scroll', () => {
      dom.ideLines.scrollTop = dom.ideEditor.scrollTop;
      dom.ideHighlight.scrollTop = dom.ideEditor.scrollTop;
      dom.ideHighlight.scrollLeft = dom.ideEditor.scrollLeft;
    });

    const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
    dom.ideEditor.addEventListener('keydown', (e) => {
      const ed = dom.ideEditor;
      const s = ed.selectionStart, end = ed.selectionEnd;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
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
      } else if (e.key === 'Enter' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const ls = ed.value.lastIndexOf('\n', Math.max(0, s - 1)) + 1;
        const line = ed.value.slice(ls, s);
        const indent = (line.match(/^\s*/) || [''])[0];
        const extra = /[{\[(:]\s*$/.test(line) ? '  ' : '';
        ed.setRangeText(`\n${indent}${extra}`, s, end, 'end');
        ed.dispatchEvent(new Event('input'));
      } else if (PAIRS[e.key] && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        const sel = ed.value.slice(s, end);
        ed.setRangeText(`${e.key}${sel}${PAIRS[e.key]}`, s, end, 'end');
        ed.setSelectionRange(s + 1, s + 1 + sel.length);
        ed.dispatchEvent(new Event('input'));
      } else if (e.ctrlKey && e.key === '/') {
        e.preventDefault(); toggleComment();
      } else if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault(); saveActiveFile();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        dom.ideFindBar.classList.remove('hidden');
        dom.ideFindInput.focus();
        updateFindMatches();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'g') {
        e.preventDefault(); gotoLine();
      } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault(); undoIde();
      } else if ((e.ctrlKey && e.key.toLowerCase() === 'y') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault(); redoIde();
      } else if (e.altKey && e.key.toLowerCase() === 'z') {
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
        addContextItem({ kind: 'code', label: `IDE: ${active.name}`, content: snippet.slice(0, 16000) });
        dom.chatInput.value = prompts[btn.dataset.aiAction] || prompts.explain;
        dom.ideAiBar.classList.add('hidden');
        dom.chatInput.focus();
      });
    });

    dom.ideOpenDirBtn.addEventListener('click', async () => {
      if (window.showDirectoryPicker) {
        try {
          const dir = await window.showDirectoryPicker();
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

    // Preview/Console vertical resizer
    {
      let dragging = false;
      dom.idePreviewResizer.addEventListener('mousedown', (e) => { dragging = true; document.body.style.userSelect = 'none'; e.preventDefault(); });
      window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const rect = dom.panelRight.getBoundingClientRect();
        const pct = Math.max(15, Math.min(72, ((rect.bottom - e.clientY - 26) / rect.height) * 100));
        dom.panelRight.style.setProperty('--ide-preview-h', `${pct.toFixed(1)}%`);
      });
      window.addEventListener('mouseup', () => { if (dragging) { dragging = false; document.body.style.userSelect = ''; updateLineNumbers(); } });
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
      if (typeof runLiveDiagnostics === 'function') runLiveDiagnostics();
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
      addContextItem({ kind: 'code', label: tag, content: snippet.slice(0, 16000) });
      dom.ideStatus.textContent = sel.trim() ? 'Selection attached' : 'File attached';
    });
    dom.ideCopy.addEventListener('click', () => {
      navigator.clipboard?.writeText(dom.ideEditor.value).catch(() => {});
      dom.ideStatus.textContent = 'Copied';
    });
    dom.ideDownload.addEventListener('click', saveActiveFile);
    dom.ideDelete.addEventListener('click', () => closeIdeTab(state.activeIdeId));

    // Language Plugin Port events
    const updateLpContrast = () => {
      const hex = dom.lpColor.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
        dom.lpColorPicker.value = hex;
        const r = LANGS.contrastOnDark(hex);
        dom.lpContrast.textContent = `${r}:1`;
        dom.lpContrast.style.color = r >= 4.5 ? '#5fd38d' : '#ea5323';
      } else {
        dom.lpContrast.textContent = 'invalid';
        dom.lpContrast.style.color = '#ea5323';
      }
    };

    const renderLangGrid = () => {
      const q = dom.lpSearch.value.trim().toLowerCase();
      const all = LANGS.list();
      dom.langCountPill.textContent = String(all.length);
      dom.lpGrid.innerHTML = '';
      const hits = all.filter((l) => !q || l.name.toLowerCase().includes(q) || l.id.includes(q) || (l.ext || []).some((e) => e.includes(q)) || (l.aliases || []).some((a) => a.includes(q)));
      hits.forEach((l) => {
        const card = document.createElement('div');
        card.className = 'lang-card';
        card.style.setProperty('--lang-color', l.color);
        card.title = `Click to create new ${l.name} file`;
        const top = document.createElement('div');
        top.className = 'lang-card-top';
        const dot = document.createElement('i');
        dot.className = 'lang-dot';
        const nm = document.createElement('span');
        nm.textContent = l.name;
        top.append(dot, nm);
        if (l.tier === 'core' || l.tier === 'least-used') {
          const tag = document.createElement('span');
          tag.className = `lang-tier-tag ${l.tier}`;
          tag.textContent = l.tier === 'core' ? `#${l.priority} core` : 'least';
          top.appendChild(tag);
        }
        if (l.custom) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'lang-card-del';
          del.textContent = '×';
          del.title = 'Remove custom language plugin';
          del.addEventListener('click', (e) => { e.stopPropagation(); LANGS.remove(l.id); dom.lpStatus.textContent = `Removed ${l.name}`; });
          top.appendChild(del);
        }
        if (l.tier === 'least-used') card.classList.add('least-used');
        const meta = document.createElement('div');
        meta.className = 'lang-card-meta';
        meta.textContent = `${(l.ext || []).join(' ') || l.id}${l.custom ? ' · plugin' : ''}`;
        card.append(top, meta);
        card.addEventListener('click', () => {
          const ext = l.ext?.[0] || `.${l.id}`;
          const fname = (l.filenames?.[0]) || (l.id === 'rs' ? 'main.rs' : l.id === 'cpp' ? 'main.cpp' : l.id === 'react' ? 'App.tsx' : l.id === 'js' ? 'index.js' : `untitled${ext}`);
          openCodeInIde(fname, l.starter || (l.comment ? `${l.comment} ${l.name}\n` : ''));
          dom.langModal.classList.add('hidden');
        });
        dom.lpGrid.appendChild(card);
      });
    };

    const openLangModal = () => {
      updateLpContrast();
      renderLangGrid();
      dom.langModal.classList.remove('hidden');
      dom.lpSearch.focus();
    };

    dom.ideLangsBtn.addEventListener('click', openLangModal);
    dom.ideLangBadge.addEventListener('click', openLangModal);
    dom.closeLangBtn.addEventListener('click', () => dom.langModal.classList.add('hidden'));
    dom.langModal.addEventListener('click', (e) => { if (e.target === dom.langModal) dom.langModal.classList.add('hidden'); });
    dom.lpSearch.addEventListener('input', renderLangGrid);
    dom.lpColorPicker.addEventListener('input', () => { dom.lpColor.value = dom.lpColorPicker.value; updateLpContrast(); });
    dom.lpColor.addEventListener('input', updateLpContrast);
    dom.langForm.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const reg = LANGS.register({
          id: dom.lpId.value,
          name: dom.lpName.value,
          ext: dom.lpExt.value,
          aliases: dom.lpAliases.value,
          color: dom.lpColor.value,
          runner: dom.lpRunner.value
        });
        dom.lpStatus.textContent = `Plugged in ${reg.name} (${reg.ext.join(', ')})`;
        dom.langForm.reset();
        dom.lpColor.value = '#44e5b5';
        updateLpContrast();
      } catch (err) {
        dom.lpStatus.textContent = `Error: ${err.message}`;
      }
    });
    dom.lpImportBtn.addEventListener('click', () => dom.lpImportFile.click());
    dom.lpImportFile.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const added = LANGS.importJson(await f.text());
        dom.lpStatus.textContent = `Imported ${added.length} language plugin(s)`;
      } catch (err) {
        dom.lpStatus.textContent = `Import error: ${err.message}`;
      }
      e.target.value = '';
    });
    dom.lpExportBtn.addEventListener('click', () => {
      const blob = new Blob([LANGS.exportJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'construct-u-lang-plugins.json';
      a.click();
      URL.revokeObjectURL(a.href);
      dom.lpStatus.textContent = 'Exported custom plugins JSON';
    });
    LANGS.onChange(() => { renderIde(); renderLangGrid(); });

    // OS & Browser Target Matrix events
    const renderTargetGrid = () => {
      const q = dom.targetSearch.value.trim().toLowerCase();
      const osList = TARGETS.list();
      const brList = TARGETS.listBrowsers();
      dom.targetCountPill.textContent = `${osList.length} OS · ${brList.length} Browsers`;
      dom.tmTabOs.classList.toggle('active', state.targetTab === 'os');
      dom.tmTabBrowsers.classList.toggle('active', state.targetTab === 'browsers');
      dom.targetGrid.innerHTML = '';

      if (state.targetTab === 'os') {
        osList.filter((t) => !q || t.name.toLowerCase().includes(q) || t.group.toLowerCase().includes(q) || t.arch.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q))
          .forEach((t) => {
            const card = document.createElement('div');
            card.className = `lang-card target-card${t.id === state.targetId ? ' active' : ''}`;
            const top = document.createElement('div');
            top.className = 'lang-card-top';
            const nm = document.createElement('span');
            nm.textContent = t.name;
            const grp = document.createElement('span');
            grp.className = 'lang-tier-tag';
            grp.textContent = t.group;
            top.append(nm, grp);
            if (t.custom) {
              const del = document.createElement('button');
              del.type = 'button';
              del.className = 'lang-card-del';
              del.textContent = '×';
              del.title = 'Remove custom OS target';
              del.addEventListener('click', (e) => {
                e.stopPropagation();
                TARGETS.remove(t.id);
                if (state.targetId === t.id) { state.targetId = 'universal'; localStorage.setItem(STORAGE.osTarget, 'universal'); updateTargetUi(); }
              });
              top.appendChild(del);
            }
            const meta = document.createElement('div');
            meta.className = 'lang-card-meta';
            meta.textContent = `${t.arch} · ${t.pkg}`;
            card.title = t.notes || t.name;
            card.append(top, meta);
            card.addEventListener('click', () => {
              state.targetId = t.id;
              localStorage.setItem(STORAGE.osTarget, t.id);
              updateTargetUi();
              renderTargetGrid();
              dom.ideStatus.textContent = `Target: ${t.name}`;
            });
            dom.targetGrid.appendChild(card);
          });
      } else {
        brList.filter((b) => !q || b.name.toLowerCase().includes(q) || b.engine.toLowerCase().includes(q) || b.tier.toLowerCase().includes(q) || b.notes.toLowerCase().includes(q))
          .forEach((b) => {
            const card = document.createElement('div');
            card.className = 'lang-card';
            const top = document.createElement('div');
            top.className = 'lang-card-top';
            const nm = document.createElement('span');
            nm.textContent = b.name;
            const tag = document.createElement('span');
            tag.className = 'lang-tier-tag';
            tag.textContent = b.tier;
            top.append(nm, tag);
            const meta = document.createElement('div');
            meta.className = 'lang-card-meta';
            meta.textContent = `${b.engine} — ${b.notes}`;
            card.title = `${b.engine}: ${b.notes}`;
            card.append(top, meta);
            dom.targetGrid.appendChild(card);
          });
      }
    };

    const openTargetModal = () => {
      updateTargetUi();
      renderTargetGrid();
      dom.targetModal.classList.remove('hidden');
      dom.targetSearch.focus();
    };

    dom.ideTargetBtn.addEventListener('click', openTargetModal);
    dom.closeTargetBtn.addEventListener('click', () => dom.targetModal.classList.add('hidden'));
    dom.targetModal.addEventListener('click', (e) => { if (e.target === dom.targetModal) dom.targetModal.classList.add('hidden'); });
    dom.tmTabOs.addEventListener('click', () => { state.targetTab = 'os'; renderTargetGrid(); });
    dom.tmTabBrowsers.addEventListener('click', () => { state.targetTab = 'browsers'; renderTargetGrid(); });
    dom.targetSearch.addEventListener('input', renderTargetGrid);
    dom.buildHintCopyBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(dom.buildHintCmd.textContent).catch(() => {});
      dom.buildHintCopyBtn.textContent = 'Copied';
      setTimeout(() => { dom.buildHintCopyBtn.textContent = 'Copy'; }, 1200);
    });
    dom.targetForm.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const added = TARGETS.register({
          id: dom.tpId.value,
          name: dom.tpName.value,
          arch: dom.tpArch.value || 'arm64 / x86_64',
          rustTarget: dom.tpRust.value,
          group: 'Custom'
        });
        state.targetId = added.id;
        localStorage.setItem(STORAGE.osTarget, added.id);
        dom.tpStatus.textContent = `Added OS target: ${added.name}`;
        dom.targetForm.reset();
        updateTargetUi();
        renderTargetGrid();
      } catch (err) {
        dom.tpStatus.textContent = `Error: ${err.message}`;
      }
    });
    TARGETS.onChange(() => { updateTargetUi(); renderTargetGrid(); });

    // OPERATING ROOM (OR) STATIONS: Code | Deps | Nurses (RAG/MCP/Guard) | Agents (HITL)
    const switchOrTab = (tab) => {
      document.querySelectorAll('[data-or-tab]').forEach((b) => {
        const active = b.dataset.orTab === tab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      dom.orViewCode.classList.toggle('active', tab === 'code');
      dom.orViewDeps.classList.toggle('active', tab === 'deps');
      dom.orViewNurses.classList.toggle('active', tab === 'nurses');
      dom.orViewAgents.classList.toggle('active', tab === 'agents');
      if (tab === 'deps') { renderOrDeps(); renderOrLspMatrix(); }
      if (tab === 'nurses') { renderOrNurses(); renderOrRea(); renderOrGuard(); renderOrMcp(); }
      if (tab === 'agents') { renderOrAgents(); renderOrCheckpoints(); renderOrGitGraph(); renderOrInvariants(); renderOrReceipts(); renderOrLog(); }
      if (tab === 'code') updateLineNumbers();
    };

    const jumpToIdeLocation = (filename, lineNum) => {
      const target = state.ideFiles.find((f) => f.name === filename);
      if (target) state.activeIdeId = target.id;
      switchOrTab('code');
      renderIde();
      const lines = dom.ideEditor.value.split('\n');
      const clamped = Math.max(1, Math.min(lineNum || 1, lines.length));
      let pos = 0;
      for (let i = 0; i < clamped - 1; i++) pos += lines[i].length + 1;
      dom.ideEditor.focus();
      dom.ideEditor.setSelectionRange(pos, pos);
      dom.ideEditor.scrollTop = Math.max(0, (clamped - 3) * (Number(state.idePrefs.fontSize) || 13) * 1.55);
      syncHighlight(); updateIdeStats();
    };

    const renderOrDeps = () => {
      const deps = OR.scanDependencies(state.ideFiles);
      const audit = KNOW.auditManifests(state.ideFiles, deps);
      const missCount = audit.missing.length;
      dom.orDepsBadge.textContent = String(missCount);
      dom.orDepsBadge.classList.toggle('hidden', missCount === 0);

      // Toolchain Doctor (self-aware active compiler + bridge status)
      const active = getActiveIdeFile();
      const lang = LANGS.resolveByFilename(active ? active.name : 'main.rs');
      if (state.bridgeOnline && state.bridgeToolchains[lang.id]) {
        dom.orDoctorStatus.textContent = 'Ready';
        dom.orDoctorStatus.className = 'or-pill std';
        dom.orDoctorBody.textContent = `${lang.name} compiler/runtime is live via local Bridge (127.0.0.1:8766).`;
      } else if (['html', 'js', 'json', 'md'].includes(lang.runner)) {
        dom.orDoctorStatus.textContent = 'Browser Ready';
        dom.orDoctorStatus.className = 'or-pill std';
        dom.orDoctorBody.textContent = `${lang.name} runs directly inside the sandboxed preview. ${state.bridgeOnline ? '' : 'Start server_bridge.py for native execution.'}`;
      } else {
        dom.orDoctorStatus.textContent = state.bridgeOnline ? 'Missing Compiler' : 'Bridge Off';
        dom.orDoctorStatus.className = 'or-pill miss';
        dom.orDoctorBody.textContent = state.bridgeOnline
          ? `Install ${lang.name}: ${KNOW.toolchainInstallHint(lang.id)}`
          : `Run: python server_bridge.py · Install hint: ${KNOW.toolchainInstallHint(lang.id)}`;
      }

      dom.orDepsList.innerHTML = '';
      if (!deps.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted';
        empty.textContent = 'All clear — no external dependencies imported yet.';
        dom.orDepsList.appendChild(empty);
        return;
      }
      const missingSet = new Set(audit.missing.map((m) => `${m.lang}:${m.name}`));
      deps.forEach((d) => {
        const isMiss = missingSet.has(`${d.lang}:${d.name}`);
        const missItem = isMiss ? audit.missing.find((m) => m.lang === d.lang && m.name === d.name) : null;
        const row = document.createElement('div');
        row.className = `or-item${isMiss ? ' guard-critical' : ''}`;
        const head = document.createElement('div');
        head.className = 'or-item-head';
        const title = document.createElement('span');
        title.className = 'or-item-title';
        title.textContent = d.name;
        const badge = document.createElement('span');
        badge.className = `or-pill ${isMiss ? 'miss' : (d.kind === 'external' ? 'ext' : 'std')}`;
        badge.textContent = isMiss ? `${d.lang.toUpperCase()} · MISSING` : `${d.lang.toUpperCase()} · ${d.kind}`;
        head.append(title, badge);
        const files = document.createElement('div');
        files.className = 'or-muted small';
        files.textContent = missItem ? `in: ${d.files.join(', ')} · fix: ${missItem.installCmd}` : `in: ${d.files.join(', ')}`;
        if (missItem) {
          const copyFix = document.createElement('button');
          copyFix.type = 'button'; copyFix.className = 'text-btn'; copyFix.textContent = 'Copy Fix';
          copyFix.addEventListener('click', () => {
            navigator.clipboard?.writeText(missItem.installCmd).catch(() => {});
            dom.ideStatus.textContent = `Copied: ${missItem.installCmd}`;
          });
          head.appendChild(copyFix);
        }
        row.append(head, files);
        dom.orDepsList.appendChild(row);
      });
    };

    const autoSyncMissingDeps = () => {
      const deps = OR.scanDependencies(state.ideFiles);
      const audit = KNOW.auditManifests(state.ideFiles, deps);
      if (!audit.missing.length) { dom.ideStatus.textContent = 'All dependencies already declared'; return; }
      const rsMiss = audit.missing.filter((d) => d.lang === 'rs');
      const jsMiss = audit.missing.filter((d) => ['js', 'ts', 'react'].includes(d.lang));
      if (rsMiss.length) {
        const cargo = OR.generateManifest(deps, 'cargo');
        openCodeInIde(cargo.name, cargo.content);
        OR.log.add('dep-doctor', 'auto-sync', `Cargo.toml (${rsMiss.map((d) => d.name).join(', ')})`);
      } else if (jsMiss.length) {
        const pkg = OR.generateManifest(deps, 'package');
        openCodeInIde(pkg.name, pkg.content);
        OR.log.add('dep-doctor', 'auto-sync', `package.json (${jsMiss.map((d) => d.name).join(', ')})`);
      } else {
        dom.ideStatus.textContent = `Install manually: ${audit.missing[0].installCmd}`;
      }
      renderOrDeps();
    };

    const runTruthLookup = async (query) => {
      const q = String(query || '').trim();
      if (!q) return;
      dom.orTruthStatus.textContent = `Querying MDN, crates.io, npm, StackOverflow, GitHub & HN for "${q}"...`;
      dom.orTruthResults.innerHTML = '';
      const res = await KNOW.search(q, 'code');
      dom.orTruthStatus.textContent = `${res.results.length} official result(s)${res.cached ? ' · instant cache' : ''} · ${res.channels.map((c) => `${c.name}:${c.ok ? c.count : 'err'}`).join(' · ')}`;
      OR.log.add('living-library', 'source-lookup', `"${q}" → ${res.results.length} hits`);
      res.results.slice(0, 10).forEach((r) => {
        const card = document.createElement('div');
        card.className = 'or-item';
        const head = document.createElement('div');
        head.className = 'or-item-head';
        const link = document.createElement('a');
        link.href = r.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.className = 'or-item-title'; link.style.color = '#0cc7e6'; link.textContent = r.title;
        const addBtn = document.createElement('button');
        addBtn.type = 'button'; addBtn.className = 'text-btn'; addBtn.textContent = '+ Chat';
        addBtn.addEventListener('click', () => addContextItem({ kind: 'truth', label: `Docs: ${r.title.slice(0, 24)}`, content: `[${r.sources.join('+')}] ${r.title} (${r.url})\n${r.snippet}` }));
        head.append(link, addBtn);
        const meta = document.createElement('div');
        meta.className = 'or-muted small';
        meta.textContent = `${r.sources.join(' + ')} · ${r.snippet}`;
        card.append(head, meta);
        dom.orTruthResults.appendChild(card);
      });
    };

    const createManifest = (kind) => {
      const deps = OR.scanDependencies(state.ideFiles);
      const manifest = OR.generateManifest(deps, kind);
      openCodeInIde(manifest.name, manifest.content);
      switchOrTab('code');
      OR.log.add('supply-cart', 'manifest-generated', manifest.name);
    };

    const renderOrNurses = () => {
      dom.orNurseRoster.innerHTML = '';
      OR.nurses.list().forEach((n) => {
        const card = document.createElement('div');
        card.className = 'or-nurse-pill';
        card.style.setProperty('--nurse-color', n.color);
        const top = document.createElement('div');
        top.className = 'or-nurse-top';
        const dot = document.createElement('i');
        dot.className = 'lang-dot';
        dot.style.background = n.color;
        const nm = document.createElement('span');
        nm.textContent = n.name;
        top.append(dot, nm);
        if (!n.builtin) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'lang-card-del';
          del.textContent = '×';
          del.addEventListener('click', () => OR.nurses.remove(n.id));
          top.appendChild(del);
        }
        const role = document.createElement('div');
        role.className = 'or-nurse-role';
        role.textContent = n.role;
        card.title = n.specialty || n.role;
        card.append(top, role);
        dom.orNurseRoster.appendChild(card);
      });
    };

    const resolveRagLangId = () => {
      const val = dom.orTrinityScope.value;
      if (val === 'active') return LANGS.resolveByFilename(getActiveIdeFile()?.name || 'main.rs').id;
      return val;
    };

    const populateRagScopes = () => {
      const prev = dom.orTrinityScope.value || 'active';
      const activeLang = LANGS.resolveByFilename(getActiveIdeFile()?.name || 'main.rs');
      dom.orTrinityScope.innerHTML = '';
      const oActive = document.createElement('option');
      oActive.value = 'active';
      oActive.textContent = `Scope: Active (${activeLang.name})`;
      const oAll = document.createElement('option');
      oAll.value = 'all';
      oAll.textContent = `Scope: All ${LANGS.list().length} Language RAGs`;
      dom.orTrinityScope.append(oActive, oAll);
      LANGS.list().forEach((l) => {
        const opt = document.createElement('option');
        opt.value = l.id;
        opt.textContent = `#${l.priority} ${l.name} (${l.id})`;
        dom.orTrinityScope.appendChild(opt);
      });
      dom.orTrinityScope.value = Array.from(dom.orTrinityScope.options).some((o) => o.value === prev) ? prev : 'active';
    };

    const renderOrRsi = () => {
      const scope = resolveRagLangId();
      const langId = scope === 'all' ? LANGS.resolveByFilename(getActiveIdeFile()?.name || 'main.rs').id : scope;
      const g = LANG_RSI.buildGraph(langId, state.ideFiles);
      dom.orRsiTitle.textContent = `${g.name} · RSI & Graph`;
      dom.orRsiStats.textContent = `v${g.cycles} · ${g.nodes.length} nodes · ${g.edges.length} edges`;
      dom.orRsiGraph.innerHTML = LANG_RSI.renderGraphSvg(langId, state.ideFiles, 380, 220);
      if (g.lastDelta) {
        const d = g.lastDelta;
        dom.orRsiStatus.textContent = `v${d.cycle}: cov ${Math.round(d.beforeCoverage * 100)}% → ${Math.round(d.afterCoverage * 100)}% (${d.coverageDelta >= 0 ? '+' : ''}${Math.round(d.coverageDelta * 100)}%) · RRF ${d.afterTopRrf} · +${d.strengthenedEdges} edge boost${d.distilledTitle ? ' · distilled: ' + d.distilledTitle : ''}`;
      } else {
        dom.orRsiStatus.textContent = `${g.name} ready · knows ${g.nodes.length} self-knowledge node(s) & ${g.edges.length} link(s).`;
      }
    };

    const renderRagPackMeta = () => {
      const scope = resolveRagLangId();
      dom.orRagPackMeta.innerHTML = '';
      if (scope === 'all') {
        const rep = LANG_RAG.coverageReport();
        dom.orRagCountPill.textContent = `${rep.totalChunks} chunks`;
        dom.orRagPackMeta.textContent = `All ${rep.languages} languages indexed · min ${rep.minChunksPerLang} chunks each.`;
        return;
      }
      const p = LANG_RAG.getPack(scope);
      dom.orRagCountPill.textContent = `${p.chunks.length} chunks`;
      const docs = document.createElement('a');
      docs.href = p.docsUrl; docs.target = '_blank'; docs.rel = 'noopener noreferrer'; docs.textContent = 'Official Docs ↗';
      const reg = document.createElement('a');
      reg.href = p.registryUrl; reg.target = '_blank'; reg.rel = 'noopener noreferrer'; reg.textContent = 'Registry ↗';
      const cmds = document.createElement('span');
      cmds.textContent = `test: ${p.testCmd} · lint: ${p.lintCmd}`;
      dom.orRagPackMeta.append(docs, reg, cmds);
      renderOrRsi();
    };

    const runOrTrinity = async (query) => {
      const q = query.trim();
      if (!q) return;
      const scope = resolveRagLangId();
      const extraDocs = [
        ...state.ideFiles.map((f) => ({ name: f.name, content: f.content, kind: 'ide' })),
        ...state.files.map((f) => ({ name: f.name, content: f.content, kind: 'file' }))
      ];
      const localHits = scope === 'all'
        ? LANG_RAG.queryAll(q, extraDocs, 10)
        : LANG_RAG.query(scope, q, extraDocs, 8);
      dom.orTrinityResults.innerHTML = '';
      let webInfo = '';
      let webHits = [];
      if (dom.orTrinityWebChk.checked) {
        dom.orTrinityStatus.textContent = `RAG(${scope}) + Web-Trinity searching "${q}"...`;
        const web = await OR.webTrinitySearch(q);
        webHits = web.results;
        webInfo = ` · Web: ${webHits.length} (${web.channels.map((c) => `${c.name}:${c.ok ? c.count : 'err'}`).join(', ')})`;
      }
      dom.orTrinityStatus.textContent = `Scope [${scope}]: ${localHits.length} RRF hit(s)${webInfo}`;
      OR.log.add('nurse-trinity', 'rag-query', `[${scope}] "${q}" → ${localHits.length} hits, ${webHits.length} web`);

      localHits.forEach((hit) => {
        const card = document.createElement('div');
        card.className = 'or-item clickable';
        const head = document.createElement('div');
        head.className = 'or-item-head';
        const title = document.createElement('span');
        title.className = 'or-item-title';
        title.textContent = `${hit.source}:${hit.line}`;
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'text-btn';
        addBtn.textContent = '+ Chat';
        addBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          addContextItem({ kind: 'rag', label: `Trinity: ${hit.source}:${hit.line}`, content: hit.text.slice(0, 6000) });
        });
        head.append(title, addBtn);
        const pills = document.createElement('div');
        pills.className = 'or-pillars';
        const rrf = document.createElement('span');
        rrf.className = 'or-pill rrf';
        rrf.textContent = `RRF ${hit.rrf}`;
        pills.appendChild(rrf);
        Object.entries(hit.pillars).forEach(([p, v]) => {
          const sp = document.createElement('span');
          sp.className = 'or-pill';
          sp.textContent = `${p} ${v}`;
          pills.appendChild(sp);
        });
        const snip = document.createElement('pre');
        snip.className = 'or-item-snippet';
        snip.textContent = hit.text.slice(0, 260);
        card.append(head, pills, snip);
        card.addEventListener('click', () => { if (hit.kind === 'ide') jumpToIdeLocation(hit.source, hit.line); });
        dom.orTrinityResults.appendChild(card);
      });

      webHits.forEach((w) => {
        const card = document.createElement('div');
        card.className = 'or-item';
        const head = document.createElement('div');
        head.className = 'or-item-head';
        const link = document.createElement('a');
        link.href = w.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.className = 'or-item-title';
        link.style.color = '#0cc7e6';
        link.textContent = w.title;
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'text-btn';
        addBtn.textContent = '+ Chat';
        addBtn.addEventListener('click', () => addContextItem({ kind: 'web', label: `Web: ${w.title.slice(0, 24)}`, content: `${w.title} (${w.url})\n${w.snippet}` }));
        head.append(link, addBtn);
        const meta = document.createElement('div');
        meta.className = 'or-muted small';
        meta.textContent = `${w.sources.join(' + ')} · RRF ${w.rrf} · ${w.snippet}`;
        card.append(head, meta);
        dom.orTrinityResults.appendChild(card);
      });
    };

    const renderOrGuard = () => {
      const active = getActiveIdeFile();
      dom.orGuardResults.innerHTML = '';
      if (!active) return;
      const findings = OR.runGuardAudit(active.name, active.content);
      if (!findings.length) {
        const ok = document.createElement('div');
        ok.className = 'or-muted';
        ok.textContent = `✓ Clean pre-op scan for ${active.name}.`;
        dom.orGuardResults.appendChild(ok);
        return;
      }
      findings.forEach((f) => {
        const row = document.createElement('div');
        row.className = `or-item clickable guard-${f.level}`;
        const txt = document.createElement('span');
        txt.textContent = `[${f.level.toUpperCase()}] L${f.line}: ${f.msg}`;
        row.appendChild(txt);
        row.addEventListener('click', () => jumpToIdeLocation(active.name, f.line));
        dom.orGuardResults.appendChild(row);
      });
    };

    const renderOrMcp = () => {
      dom.orMcpList.innerHTML = '';
      const list = OR.mcp.list();
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted small';
        empty.textContent = 'No MCP servers plugged in yet.';
        dom.orMcpList.appendChild(empty);
        return;
      }
      list.forEach((s) => {
        const row = document.createElement('div');
        row.className = 'or-item';
        const head = document.createElement('div');
        head.className = 'or-item-head';
        const title = document.createElement('span');
        title.className = 'or-item-title';
        title.textContent = `${s.name} · ${s.status}`;
        const btns = document.createElement('div');
        btns.className = 'or-btn-row';
        const ping = document.createElement('button');
        ping.type = 'button'; ping.className = 'text-btn'; ping.textContent = 'Ping';
        ping.addEventListener('click', () => OR.mcp.ping(s.id));
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'text-btn danger'; del.textContent = '×';
        del.addEventListener('click', () => OR.mcp.remove(s.id));
        btns.append(ping, del);
        head.append(title, btns);
        const url = document.createElement('div');
        url.className = 'or-muted small';
        url.textContent = s.url;
        row.append(head, url);
        dom.orMcpList.appendChild(row);
      });
    };

    const renderOrAgents = () => {
      dom.orAgentList.innerHTML = '';
      const list = OR.agents.list();
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted';
        empty.textContent = 'No external agents connected yet. Plug in above or via window.ConstructUOR.agents.register(...)';
        dom.orAgentList.appendChild(empty);
        return;
      }
      list.forEach((a) => {
        const row = document.createElement('div');
        row.className = 'or-item';
        const head = document.createElement('div');
        head.className = 'or-item-head';
        const left = document.createElement('span');
        left.className = 'or-item-title';
        left.style.color = a.color;
        left.textContent = `${a.name} (${a.role})`;
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'text-btn danger'; del.textContent = 'Remove';
        del.addEventListener('click', () => OR.agents.remove(a.id));
        head.append(left, del);
        const sub = document.createElement('div');
        sub.className = 'or-muted small';
        sub.textContent = `id: ${a.id} · status: ${a.status}`;
        const scopeRow = document.createElement('div');
        scopeRow.className = 'or-scope-row';
        const activeCaps = Array.isArray(a.capabilities) ? a.capabilities : ['read_only', 'propose_diff'];
        SURGEON.VALID_SCOPES.forEach((sc) => {
          const lbl = document.createElement('label');
          lbl.className = 'or-check';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = activeCaps.includes(sc);
          chk.addEventListener('change', () => {
            const cur = new Set(OR.agents.list().find((x) => x.id === a.id)?.capabilities || activeCaps);
            if (chk.checked) cur.add(sc); else cur.delete(sc);
            OR.agents.setCapabilities(a.id, Array.from(cur));
          });
          lbl.append(chk, document.createTextNode(sc));
          scopeRow.appendChild(lbl);
        });
        row.append(head, sub, scopeRow);
        dom.orAgentList.appendChild(row);
      });
    };

    const renderOrInvariants = () => {
      const rules = SURGEON.listInvariants();
      dom.orInvCount.textContent = `${rules.filter((r) => r.enabled).length}/${rules.length} active`;
      dom.orInvList.innerHTML = '';
      rules.forEach((r) => {
        const row = document.createElement('div');
        row.className = `or-item${r.severity === 'block' ? ' guard-critical' : ' guard-warn'}`;
        const head = document.createElement('div');
        head.className = 'or-item-head';
        const lbl = document.createElement('label');
        lbl.className = 'or-check';
        const chk = document.createElement('input');
        chk.type = 'checkbox'; chk.checked = r.enabled;
        chk.addEventListener('change', () => SURGEON.toggleInvariant(r.id));
        lbl.append(chk, document.createTextNode(`${r.label} [${r.lang}]`));
        const pill = document.createElement('span');
        pill.className = `or-pill ${r.severity === 'block' ? 'miss' : 'ext'}`;
        pill.textContent = r.severity;
        head.append(lbl, pill);
        row.appendChild(head);
        dom.orInvList.appendChild(row);
      });
    };

    const renderOrReceipts = () => {
      const list = SURGEON.listReceipts();
      dom.orRcptList.innerHTML = '';
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted small';
        empty.textContent = 'No SHA-256 receipts minted yet. Accept a diff or run code via Bridge.';
        dom.orRcptList.appendChild(empty);
        return;
      }
      list.slice(0, 30).forEach((r) => {
        const row = document.createElement('div');
        row.className = 'or-log-row';
        const tm = document.createElement('span'); tm.textContent = r.ts.slice(11, 19);
        const act = document.createElement('span'); act.className = 'or-log-actor'; act.textContent = r.filename || r.action;
        const hash = document.createElement('span'); hash.className = 'or-rcpt-hash'; hash.textContent = `sha:${r.sha256.slice(0, 10)}`;
        const meta = document.createElement('span'); meta.className = 'or-log-detail'; meta.textContent = `${r.action} · exit=${r.exitCode} · ${r.risk} · ${r.invariantsPassed ? 'inv:PASS' : 'inv:WARN'}`;
        row.append(tm, act, hash, meta);
        dom.orRcptList.appendChild(row);
      });
    };

    const runSurgeryLoop = async () => {
      const active = getActiveIdeFile();
      if (!active) return;
      const meta = LANGS.resolveByFilename(active.name);
      state.surgeryAttempt = Math.min(5, (state.surgeryAttempt || 0) + 1);
      await runIdePreview();
      const inv = SURGEON.evaluateInvariants(meta.id, active.content);
      const stderr = state.lastBridgeStderr || (inv.violations.length ? inv.violations.map((v) => `L${v.line}: ${v.label}`).join('\n') : '');
      if (!stderr && inv.passed) {
        state.surgeryAttempt = 0;
        OR.log.add('surgeon', 'verify-clean', `${active.name} passed invariants & run`);
        dom.ideStatus.textContent = `Surgery OK · ${active.name} clean`;
        return;
      }
      const ragHits = LANG_RAG.query(meta.id, stderr || active.name, [], 3);
      AGENT_PORT.stagePendingLesson(meta.id, {
        query: stderr || active.name,
        summary: `Observed during Surgery Pass ${state.surgeryAttempt}: ${stderr.slice(0, 180)}`,
        filename: active.name
      });
      const prompt = SURGEON.buildRepairPrompt({
        filename: active.name, langName: meta.name, osTarget: state.targetId,
        code: active.content, stderr, ragHits, invariants: inv.violations,
        attempt: state.surgeryAttempt, maxAttempts: 5
      });
      dom.chatInput.value = prompt;
      autoResizeInput();
      dom.chatInput.focus();
      OR.log.add('surgeon', `repair-pass-${state.surgeryAttempt}`, `${active.name} → lesson staged (awaiting exit=0 receipt)`);
      dom.ideStatus.textContent = `Repair pass ${state.surgeryAttempt}/5 staged · lesson pending exit=0`;
    };

    const renderOrLog = () => {
      dom.orLogList.innerHTML = '';
      const entries = OR.log.list();
      if (!entries.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted small';
        empty.textContent = 'Operating Room is quiet. Actions will appear here.';
        dom.orLogList.appendChild(empty);
        return;
      }
      entries.forEach((ev) => {
        const row = document.createElement('div');
        row.className = 'or-log-row';
        const time = document.createElement('span');
        time.textContent = ev.ts.slice(11, 19);
        const actor = document.createElement('span');
        actor.className = 'or-log-actor'; actor.textContent = ev.actor;
        const phase = document.createElement('span');
        phase.className = 'or-log-phase'; phase.textContent = ev.phase;
        const det = document.createElement('span');
        det.className = 'or-log-detail'; det.textContent = ev.detail;
        row.append(time, actor, phase, det);
        dom.orLogList.appendChild(row);
      });
    };

    document.querySelectorAll('[data-or-tab]').forEach((b) => b.addEventListener('click', () => switchOrTab(b.dataset.orTab)));
    document.querySelectorAll('[data-research-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        state.researchMode = b.dataset.researchMode;
        document.querySelectorAll('[data-research-mode]').forEach((x) => x.classList.toggle('active', x === b));
      });
    });
    dom.researchSendAllBtn.addEventListener('click', () => {
      if (!state.lastResearch?.digest) return;
      addContextItem({ kind: 'web', label: `Research: ${state.lastResearch.query.slice(0, 22)}`, content: state.lastResearch.digest });
      dom.chatInput.focus();
    });
    dom.orAutoSyncBtn.addEventListener('click', autoSyncMissingDeps);
    dom.orTruthForm.addEventListener('submit', (e) => { e.preventDefault(); runTruthLookup(dom.orTruthQuery.value); });
    dom.orDepsScanBtn.addEventListener('click', renderOrDeps);
    dom.orGenCargoBtn.addEventListener('click', () => createManifest('cargo'));
    dom.orGenPkgBtn.addEventListener('click', () => createManifest('package'));
    dom.orGenCmakeBtn.addEventListener('click', () => createManifest('cmake'));
    dom.orTrinityForm.addEventListener('submit', (e) => { e.preventDefault(); runOrTrinity(dom.orTrinityQuery.value); });
    dom.orTrinityScope.addEventListener('change', renderRagPackMeta);
    dom.orRagAddForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const targetLang = resolveRagLangId() === 'all' ? LANGS.resolveByFilename(getActiveIdeFile()?.name || 'main.rs').id : resolveRagLangId();
      try {
        const added = LANG_RAG.addChunk(targetLang, { title: dom.orRagChunkTitle.value, text: dom.orRagChunkText.value, kind: 'custom' });
        dom.orRagAddForm.reset();
        dom.orTrinityStatus.textContent = `Added "${added.title}" to ${targetLang.toUpperCase()} RAG pack`;
        OR.log.add('nurse-trinity', 'rag-chunk-added', `[${targetLang}] ${added.title}`);
        renderRagPackMeta();
      } catch (err) {
        dom.orTrinityStatus.textContent = err.message;
      }
    });
    LANG_RAG.onChange(() => { renderRagPackMeta(); renderOrRsi(); });
    LANG_RSI.onChange(() => renderOrRsi());
    dom.orRsiForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const scope = resolveRagLangId();
      const langId = scope === 'all' ? LANGS.resolveByFilename(getActiveIdeFile()?.name || 'main.rs').id : scope;
      const delta = LANG_RSI.runCycle(langId, dom.orRsiQuery.value, state.ideFiles, dom.orRsiNote.value);
      dom.orRsiNote.value = '';
      OR.log.add(`${langId}-expert`, `rsi-v${delta.cycle}`, `cov ${Math.round(delta.beforeCoverage * 100)}%→${Math.round(delta.afterCoverage * 100)}% · edges+${delta.strengthenedEdges}`);
      renderRagPackMeta();
    });
    LANGS.onChange(() => { populateRagScopes(); renderRagPackMeta(); });
    populateRagScopes();
    renderRagPackMeta();
    dom.orGuardRunBtn.addEventListener('click', () => { renderOrGuard(); OR.log.add('nurse-guard', 'scan', getActiveIdeFile()?.name || ''); });
    dom.orMcpForm.addEventListener('submit', (e) => {
      e.preventDefault();
      try { OR.mcp.add({ name: dom.orMcpName.value, url: dom.orMcpUrl.value }); dom.orMcpForm.reset(); }
      catch (err) { dom.ideStatus.textContent = err.message; }
    });
    dom.orMcpExportBtn.addEventListener('click', () => {
      const blob = new Blob([OR.mcp.exportConfig()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'construct-u-mcp.json'; a.click();
      URL.revokeObjectURL(a.href);
    });
    dom.orNurseForm.addEventListener('submit', (e) => {
      e.preventDefault();
      try { OR.nurses.register({ id: dom.orNurseId.value, name: dom.orNurseName.value, role: dom.orNurseRole.value }); dom.orNurseForm.reset(); }
      catch (err) { dom.ideStatus.textContent = err.message; }
    });
    dom.orHitlGateChk.addEventListener('change', () => OR.agents.setApprovalRequired(dom.orHitlGateChk.checked));
    dom.orAgentForm.addEventListener('submit', (e) => {
      e.preventDefault();
      try { OR.agents.register({ id: dom.orAgentId.value, name: dom.orAgentName.value, role: dom.orAgentRole.value }); dom.orAgentForm.reset(); }
      catch (err) { dom.ideStatus.textContent = err.message; }
    });
    dom.orLogExportBtn.addEventListener('click', () => {
      const blob = new Blob([OR.log.exportJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'construct-u-or-audit.json'; a.click();
      URL.revokeObjectURL(a.href);
    });
    dom.orLogClearBtn.addEventListener('click', () => OR.log.clear());
    dom.ideSurgeryBtn.addEventListener('click', runSurgeryLoop);
    dom.orInvForm.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        SURGEON.addInvariant({ label: dom.orInvLabel.value, pattern: dom.orInvPattern.value, lang: dom.orInvLang.value || '*', severity: 'block' });
        dom.orInvForm.reset();
        renderOrInvariants();
      } catch (err) { dom.ideStatus.textContent = `Invalid rule: ${err.message}`; }
    });
    dom.orRcptExportBtn.addEventListener('click', () => {
      const blob = new Blob([SURGEON.exportReceiptsJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'construct-u-receipts.json'; a.click();
      URL.revokeObjectURL(a.href);
    });
    dom.orRcptClearBtn.addEventListener('click', () => SURGEON.clearReceipts());
    SURGEON.onChange(() => { renderOrInvariants(); renderOrReceipts(); });

    const renderOrCheckpoints = () => {
      const pending = AGENT_PORT.totalPending();
      dom.orPendingRsiPill.textContent = `${pending} pending RSI`;
      dom.orPendingRsiPill.classList.toggle('pending', pending > 0);
      dom.orCkptList.innerHTML = '';
      const list = AGENT_PORT.listCheckpoints();
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted small';
        empty.textContent = 'No checkpoints yet. Save one before risky multi-file edits.';
        dom.orCkptList.appendChild(empty);
        return;
      }
      list.forEach((c) => {
        const row = document.createElement('div');
        row.className = 'or-ckpt-row';
        const meta = document.createElement('div');
        meta.className = 'or-ckpt-meta';
        const lbl = document.createElement('span');
        lbl.className = 'or-ckpt-label';
        lbl.textContent = c.label;
        const hash = document.createElement('span');
        hash.className = 'or-rcpt-hash';
        hash.textContent = `${c.fileCount}f · sha:${String(c.sha256 || '').slice(0, 8)}`;
        meta.append(lbl, hash);
        const actions = document.createElement('div');
        actions.className = 'or-ckpt-actions';
        const rb = document.createElement('button');
        rb.type = 'button'; rb.className = 'text-btn'; rb.textContent = 'Rollback';
        rb.addEventListener('click', () => {
          AGENT_PORT.rollbackCheckpoint(c.id);
          dom.ideStatus.textContent = `Rolled back to "${c.label}"`;
        });
        const rm = document.createElement('button');
        rm.type = 'button'; rm.className = 'text-btn'; rm.textContent = '×';
        rm.addEventListener('click', () => AGENT_PORT.removeCheckpoint(c.id));
        actions.append(rb, rm);
        row.append(meta, actions);
        dom.orCkptList.appendChild(row);
      });
    };

    AGENT_PORT.bindHost({
      getFiles: () => state.ideFiles,
      getActiveId: () => state.activeIdeId,
      restoreFiles: (files, activeId) => {
        state.ideFiles = files;
        state.activeIdeId = activeId || files[0]?.id || null;
        state.dirtyIds.clear();
        saveIdeFiles();
        renderIde();
      },
      isDirty: (id) => state.dirtyIds.has(id),
      getTheme: () => state.theme,
      getTargetId: () => state.targetId,
      getBridgeStatus: () => ({ online: state.bridgeOnline, toolchains: state.bridgeToolchains }),
      getCursor: () => {
        const val = dom.ideEditor.value.slice(0, dom.ideEditor.selectionStart || 0);
        const parts = val.split('\n');
        return { line: parts.length, col: parts[parts.length - 1].length + 1 };
      },
      getSelection: () => dom.ideEditor.value.slice(dom.ideEditor.selectionStart || 0, dom.ideEditor.selectionEnd || 0),
      proposePatch: (filename, newContent, agentName) => {
        OR.agents.proposePatch(filename, newContent, agentName);
      }
    });

    dom.orCkptSaveBtn.addEventListener('click', async () => {
      const ckpt = await AGENT_PORT.createCheckpoint(`manual-${new Date().toTimeString().slice(0, 5)}`);
      dom.ideStatus.textContent = `Checkpoint saved · sha:${String(ckpt.sha256).slice(0, 8)}`;
    });
    dom.orSnapshotCopyBtn.addEventListener('click', async () => {
      const snap = await AGENT_PORT.getSnapshot();
      try {
        await navigator.clipboard.writeText(JSON.stringify(snap, null, 2));
        dom.ideStatus.textContent = `Copied state JSON (${snap.files.length} files)`;
      } catch (err) {
        console.warn('Clipboard copy failed:', err);
        showConsole('Agent State Snapshot JSON', JSON.stringify(snap, null, 2));
        dom.ideStatus.textContent = 'State JSON shown in console';
      }
    });
    AGENT_PORT.onChange(() => { renderOrCheckpoints(); renderWsStatus(); });

    const renderWsStatus = () => {
      const ws = AGENT_PORT.getWsStatus();
      dom.orWsPill.textContent = ws.state === 'connected' ? 'WS: Live' : ws.state === 'connecting' ? 'WS: ...' : ws.state === 'error' ? 'WS: Err' : 'WS: Off';
      dom.orWsPill.classList.toggle('ws-on', ws.state === 'connected');
      dom.orWsPill.classList.toggle('ws-err', ws.state === 'error');
      dom.orWsBtn.textContent = ws.state === 'connected' ? 'Disconnect WS' : 'Connect WS/MCP';
      if (ws.state === 'connected' && dom.ideStatus.textContent.startsWith('Connecting to ws://')) {
        dom.ideStatus.textContent = 'WS/MCP live (8767)';
      }
    };

    dom.orWsBtn.addEventListener('click', () => {
      const ws = AGENT_PORT.getWsStatus();
      if (ws.state === 'connected' || ws.state === 'connecting') {
        AGENT_PORT.disconnectBridgeWs();
        dom.ideStatus.textContent = 'WS/MCP relay disconnected';
      } else {
        AGENT_PORT.connectBridgeWs('ws://127.0.0.1:8767/ws');
        dom.ideStatus.textContent = 'Connecting to ws://127.0.0.1:8767/ws...';
      }
      renderWsStatus();
    });

    const renderOrLspMatrix = () => {
      dom.orLspList.innerHTML = '';
      const entries = Object.entries(state.bridgeLsp || {});
      if (!entries.length) {
        const msg = document.createElement('div');
        msg.className = 'or-muted small';
        msg.textContent = 'Start local bridge (python server_bridge.py) to inspect installed LSP servers & compilers.';
        dom.orLspList.appendChild(msg);
        return;
      }
      entries.forEach(([lang, info]) => {
        const row = document.createElement('div');
        row.className = 'lsp-row';
        const left = document.createElement('span');
        left.textContent = `${lang.toUpperCase()} · ${info.binary}`;
        const right = document.createElement('span');
        right.className = `or-pill ${info.installed ? 'std' : 'miss'}`;
        right.textContent = info.installed ? 'INSTALLED' : 'MISSING';
        right.title = info.install || '';
        row.append(left, right);
        dom.orLspList.appendChild(row);
        if (!info.installed && info.install) {
          const hint = document.createElement('div');
          hint.className = 'lsp-install';
          hint.textContent = `  → ${info.install}`;
          dom.orLspList.appendChild(hint);
        }
      });
    };

    dom.orLspRefreshBtn.addEventListener('click', () => checkBridge(true));

    dom.ideFoldBtn.addEventListener('click', () => {
      const active = getActiveIdeFile();
      if (!active) return;
      state.foldedActive = !state.foldedActive;
      dom.ideFoldBtn.setAttribute('aria-pressed', String(state.foldedActive));
      if (state.foldedActive) {
        const regs = EDITOR_PRO.findFoldRegions(active.content);
        if (!regs.length) {
          state.foldedActive = false;
          dom.ideFoldBtn.setAttribute('aria-pressed', 'false');
          dom.ideStatus.textContent = 'No brace blocks to fold';
          return;
        }
        const folded = EDITOR_PRO.applyFoldView(active.content, regs.map((r) => r.startLine));
        dom.ideEditor.value = folded.text;
        dom.ideEditor.readOnly = true;
        dom.ideStatus.textContent = `Folded ${regs.length} block(s) (${folded.hiddenLines} lines hidden · read-only preview)`;
      } else {
        dom.ideEditor.readOnly = false;
        dom.ideEditor.value = active.content;
        dom.ideStatus.textContent = 'Unfolded all blocks';
      }
      updateLineNumbers();
      syncHighlight();
    });

    const termState = { cwd: null, history: [], histIdx: -1, log: [], loadedShells: false };
    const SHELL_PROMPTS = { powershell: 'PS>', pwsh: 'PWSH>', cmd: 'CMD>', 'git-bash': 'BASH>', wsl: 'WSL$', bash: '$', zsh: '%', sh: '$' };
    const syncTermPrompt = () => {
      const sid = dom.ideTermShell.value;
      dom.ideTermPrompt.textContent = SHELL_PROMPTS[sid] || '>';
    };
    const loadBridgeShells = async () => {
      if (!state.bridgeOnline) return;
      try {
        const r = await fetch(`${BRIDGE_URL}/shells`);
        const d = await r.json();
        if (!d || !d.ok || !Array.isArray(d.shells)) return;
        const prev = dom.ideTermShell.value;
        dom.ideTermShell.innerHTML = '';
        d.shells.forEach((sh) => {
          const opt = document.createElement('option');
          opt.value = sh.id;
          opt.textContent = sh.installed ? sh.label : `${sh.label} (missing)`;
          opt.disabled = !sh.installed;
          dom.ideTermShell.appendChild(opt);
        });
        const match = d.shells.find((s) => s.id === prev && s.installed);
        dom.ideTermShell.value = match ? match.id : d.defaultShell;
        termState.loadedShells = true;
        syncTermPrompt();
      } catch { /* keep defaults */ }
    };
    dom.ideTermShell.addEventListener('change', syncTermPrompt);
    dom.ideTermClearBtn.addEventListener('click', () => {
      termState.log = [];
      showConsole(`Terminal · ${dom.ideTermShell.value} ${termState.cwd ? `(${termState.cwd})` : ''}`, 'Cleared.');
    });
    dom.ideTermInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' && termState.history.length) {
        e.preventDefault();
        termState.histIdx = termState.histIdx < 0 ? termState.history.length - 1 : Math.max(0, termState.histIdx - 1);
        dom.ideTermInput.value = termState.history[termState.histIdx];
      } else if (e.key === 'ArrowDown' && termState.history.length) {
        e.preventDefault();
        if (termState.histIdx >= termState.history.length - 1) {
          termState.histIdx = -1;
          dom.ideTermInput.value = '';
        } else if (termState.histIdx >= 0) {
          termState.histIdx++;
          dom.ideTermInput.value = termState.history[termState.histIdx];
        }
      }
    });

    dom.ideTermBtn.addEventListener('click', async () => {
      const isHidden = dom.ideTermForm.classList.toggle('hidden');
      if (!isHidden) {
        if (state.bridgeOnline && !termState.loadedShells) await loadBridgeShells();
        syncTermPrompt();
        const body = termState.log.length ? termState.log.join('\n\n') : (state.bridgeOnline ? 'Ready. Choose shell (PowerShell / CMD / Git Bash / WSL) and type a command.' : 'Bridge offline. Start: python server_bridge.py');
        showConsole(`Terminal · ${dom.ideTermShell.value} ${termState.cwd ? `(${termState.cwd})` : ''}`, body);
        dom.ideTermInput.focus();
      }
    });

    dom.ideTermForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cmd = dom.ideTermInput.value.trim();
      if (!cmd) return;
      if (!state.bridgeOnline) {
        showConsole('Terminal Offline', 'Start local bridge first: python server_bridge.py');
        return;
      }
      termState.history.push(cmd);
      if (termState.history.length > 60) termState.history.shift();
      termState.histIdx = -1;
      dom.ideTermInput.value = '';
      const sid = dom.ideTermShell.value;
      const pfx = SHELL_PROMPTS[sid] || '$';
      showConsole(`Terminal · ${sid} · Running...`, [...termState.log, `${pfx} ${cmd}\nRunning...`].join('\n\n'));
      try {
        const res = await fetch(`${BRIDGE_URL}/exec`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd, shell: sid, cwd: termState.cwd })
        });
        const out = await res.json();
        if (out.cwd) termState.cwd = out.cwd;
        const combined = [out.stdout, out.stderr].filter(Boolean).join('\n') || '(no output)';
        const entry = `${pfx} ${cmd}  [exit ${out.exitCode} · ${out.durationMs}ms · sha:${String(out.sha256 || '').slice(0, 8)}]\n${combined}`;
        termState.log.push(entry);
        if (termState.log.length > 24) termState.log.shift();
        showConsole(`Terminal · ${out.shellLabel || sid} · ${termState.cwd || ''}`, termState.log.join('\n\n'));
        dom.ideConsoleOut.scrollTop = dom.ideConsoleOut.scrollHeight;
        OR.log.add('terminal', out.ok ? 'exec-ok' : 'exec-fail', `[${sid}] ${cmd} (exit=${out.exitCode})`);
      } catch (err) {
        showConsole('Terminal Error', err.message);
      }
    });

    renderWsStatus();
    renderOrLspMatrix();

    const formatReaReport = (rep) => {
      const s = rep.strings || {};
      return [
        `${rep.name} · ${rep.bytes.toLocaleString()} B · ${rep.format}`,
        `SHA-256: ${String(rep.sha256 || '').slice(0, 16)}… · Entropy: ${rep.entropy} (${rep.entropyNote})`,
        `Domain: ${rep.domainId} (${rep.domainGroup}) → ${rep.recommendedTools.join(', ')}`,
        `Strings: ${s.total || 0} · URLs: ${(s.urls || []).length} · IPC: ${(s.ipc || []).length} · APIs: ${(s.interestingApis || []).length}`,
        `CLI: ${rep.cliHint}`
      ].join('\n');
    };

    const renderOrRea = () => {
      if (state.bridgeRea) {
        dom.orReaStatusPill.textContent = `rea@${REA.reaVersion} · ${state.bridgeRea.installedCount}/${state.bridgeRea.totalCount} host`;
      } else {
        dom.orReaStatusPill.textContent = `rea-agents@${REA.reaVersion}`;
      }
      if (state.lastReaReport) {
        dom.orReaReport.textContent = formatReaReport(state.lastReaReport);
        dom.orReaReport.style.whiteSpace = 'pre-wrap';
      }
      dom.orReaDomains.innerHTML = '';
      const q = dom.orReaDomainSearch.value || '';
      const list = REA.searchDomains(q);
      list.slice(0, 16).forEach((d) => {
        const row = document.createElement('div');
        row.className = 'or-log-row';
        const id = document.createElement('span'); id.className = 'or-log-actor'; id.textContent = d.id;
        const grp = document.createElement('span'); grp.className = 'or-log-phase'; grp.textContent = d.tools.slice(0, 3).join(',');
        const desc = document.createElement('span'); desc.className = 'or-log-detail'; desc.textContent = d.desc; desc.title = `${d.group}: ${d.desc}`;
        row.append(id, grp, desc);
        dom.orReaDomains.appendChild(row);
      });
    };

    dom.orReaDomainSearch.addEventListener('input', renderOrRea);
    dom.orReaScanActiveBtn.addEventListener('click', async () => {
      const active = getActiveIdeFile();
      if (!active) return;
      state.lastReaReport = await REA.analyzeArtifact(active.name, active.content);
      OR.log.add('nurse-rea', 'triage-active', `${active.name} · ${state.lastReaReport.format} · H=${state.lastReaReport.entropy}`);
      renderOrRea();
      dom.ideStatus.textContent = `REA triaged ${active.name} (H=${state.lastReaReport.entropy})`;
    });
    dom.orReaFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      state.lastReaReport = await REA.analyzeArtifact(file.name, bytes);
      OR.log.add('nurse-rea', 'triage-binary', `${file.name} (${file.size} B) · ${state.lastReaReport.format} · H=${state.lastReaReport.entropy}`);
      renderOrRea();
      dom.ideStatus.textContent = `REA inspected ${file.name}`;
      e.target.value = '';
    });
    dom.orReaCopyMcpBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(REA.getMcpConfigJson());
        dom.ideStatus.textContent = 'Copied morluto/rea MCP config JSON';
      } catch (err) {
        console.warn('Clipboard copy failed:', err);
        showConsole('morluto/rea MCP Config', REA.getMcpConfigJson());
      }
    });
    dom.orReaSendChatBtn.addEventListener('click', () => {
      if (!state.lastReaReport) {
        dom.ideStatus.textContent = 'Triage a file or binary first';
        return;
      }
      dom.chatInput.value = REA.buildCleanRoomPrompt(state.lastReaReport);
      autoResizeInput();
      dom.chatInput.focus();
      OR.log.add('nurse-rea', 'clean-room-staged', state.lastReaReport.name);
      dom.ideStatus.textContent = `Staged REA prompt for ${state.lastReaReport.name}`;
    });
    renderOrRea();

    /* REAL-TIME SUPER-DEBUGGER WIRING (v1.9.0) */
    const runLiveDiagnostics = () => {
      const active = getActiveIdeFile();
      if (!active || !DEBUGGER) return;
      const meta = LANGS.resolveByFilename(active.name);
      const diags = DEBUGGER.analyzeLive(meta.id, active.content, SURGEON);
      state.liveDiags = diags;
      const errs = diags.filter((d) => d.severity === 'error').length;
      const warns = diags.filter((d) => d.severity === 'warning').length;
      const cls = errs > 0 ? 'err' : warns > 0 ? 'warn' : 'ok';
      dom.ideDiagPill.textContent = `● ${errs} err · ${warns} warn`;
      dom.ideDiagPill.className = `ide-health-pill ${cls}`;
      dom.ideHealthPill.textContent = `● ${errs} err`;
      dom.ideHealthPill.className = `ide-health-pill ${cls}`;
      dom.ideDiagChips.innerHTML = '';
      diags.slice(0, 8).forEach((d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `ide-diag-chip ${d.severity === 'error' ? 'err' : 'warn'}`;
        b.textContent = `L${d.line}: ${d.message.slice(0, 28)}`;
        b.title = `[${d.source}] Line ${d.line}: ${d.message}`;
        b.addEventListener('click', () => jumpToIdeLocation(active.name, d.line));
        dom.ideDiagChips.appendChild(b);
      });
      updateLineNumbers();
    };

    const renderDbgPanel = () => {
      const active = getActiveIdeFile();
      if (!active || !DEBUGGER) return;
      const meta = LANGS.resolveByFilename(active.name);
      const bps = DEBUGGER.listBreakpoints(active.name);
      const green = DEBUGGER.getLastGreen(active.name);
      dom.ideDbgMeta.textContent = `BPs (${active.name}): ${bps.length ? bps.join(', ') : 'none (click line #)'} · Last Green: ${green ? `sha:${green.sha256.slice(0, 8)}` : 'none'}`;
      dom.ideDbgCmd.textContent = DEBUGGER.buildNativeDebugCmd(meta.id, active.name, bps);
      dom.ideDbgDiffGreenBtn.disabled = !green;
      dom.ideDbgRestoreGreenBtn.disabled = !green;
    };

    dom.ideLines.addEventListener('click', (e) => {
      const row = e.target.closest('.ln-row');
      if (!row || !row.dataset.line) return;
      const active = getActiveIdeFile();
      if (!active || !DEBUGGER) return;
      const ln = Number(row.dataset.line);
      const next = DEBUGGER.toggleBreakpoint(active.name, ln);
      updateLineNumbers();
      renderDbgPanel();
      dom.ideStatus.textContent = next.includes(ln) ? `Breakpoint set at L${ln}` : `Breakpoint removed at L${ln}`;
    });

    dom.ideWatchBtn.addEventListener('click', () => {
      state.watchMode = !state.watchMode;
      dom.ideWatchBtn.setAttribute('aria-pressed', String(state.watchMode));
      dom.ideStatus.textContent = state.watchMode ? 'Watch ON — auto-verifies on save/accept' : 'Watch OFF';
      if (state.watchMode) runIdePreview();
    });

    dom.ideDbgBtn.addEventListener('click', () => {
      const hidden = dom.ideDbgPanel.classList.toggle('hidden');
      dom.ideDbgBtn.setAttribute('aria-pressed', String(!hidden));
      if (!hidden) renderDbgPanel();
    });

    dom.ideDbgClearBpBtn.addEventListener('click', () => {
      const active = getActiveIdeFile();
      if (active && DEBUGGER) DEBUGGER.clearBreakpoints(active.name);
      updateLineNumbers();
      renderDbgPanel();
    });

    dom.ideDbgDiffGreenBtn.addEventListener('click', () => {
      const active = getActiveIdeFile();
      const green = active && DEBUGGER ? DEBUGGER.getLastGreen(active.name) : null;
      if (!green) return;
      openDiffModal(active, green.code);
    });

    dom.ideDbgRestoreGreenBtn.addEventListener('click', () => {
      const active = getActiveIdeFile();
      const green = active && DEBUGGER ? DEBUGGER.getLastGreen(active.name) : null;
      if (!green) return;
      openCodeInIde(active.name, green.code, true);
      runLiveDiagnostics();
      dom.ideStatus.textContent = `Restored Last Green (sha:${green.sha256.slice(0, 8)})`;
    });

    dom.ideDbgTraceBtn.addEventListener('click', async () => {
      const active = getActiveIdeFile();
      if (!active || !DEBUGGER) return;
      const meta = LANGS.resolveByFilename(active.name);
      const bps = DEBUGGER.listBreakpoints(active.name);
      dom.ideDbgFrames.innerHTML = '';
      let res;
      if (meta.id === 'js' || meta.id === 'mjs') {
        res = DEBUGGER.traceJs(active.content, bps);
      } else if (meta.id === 'py' && state.bridgeOnline) {
        const r = await fetch(`${BRIDGE_URL}/debug/trace`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: active.content, breakpoints: bps })
        });
        res = await r.json();
      } else {
        const info = document.createElement('div');
        info.className = 'or-muted small';
        info.textContent = `Live step-trace supports JS (in-browser) & Python (via bridge). Use command above for ${meta.name}.`;
        dom.ideDbgFrames.appendChild(info);
        return;
      }
      if (res.error) {
        const errEl = document.createElement('div');
        errEl.className = 'or-log-row';
        errEl.style.color = '#ff8c6b';
        errEl.textContent = `Error: ${res.error}`;
        dom.ideDbgFrames.appendChild(errEl);
      }
      const frames = res.frames || [];
      if (!frames.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted small';
        empty.textContent = '0 frames hit. Check breakpoints or code.';
        dom.ideDbgFrames.appendChild(empty);
      }
      frames.slice(0, 40).forEach((fr) => {
        const row = document.createElement('div');
        row.className = 'or-log-row';
        const ln = document.createElement('span'); ln.className = 'or-log-phase'; ln.textContent = `L${fr.line}`;
        const vars = document.createElement('span'); vars.className = 'or-log-detail';
        vars.textContent = Object.entries(fr.locals || {}).map(([k, v]) => `${k}=${v}`).join(' · ') || '(no locals)';
        row.append(ln, vars);
        dom.ideDbgFrames.appendChild(row);
      });
      dom.ideStatus.textContent = `Traced ${frames.length} frame(s)${res.truncated ? ' (capped)' : ''}`;
    });

    DEBUGGER.onChange(() => { updateLineNumbers(); if (!dom.ideDbgPanel.classList.contains('hidden')) renderDbgPanel(); });
    runLiveDiagnostics();
    renderDbgPanel();

    /* GIT COMMIT & CHECKPOINT GRAPH (v1.10.0) */
    const LANE_COLORS = ['#0cc7e6', '#ea5323', '#5fd38d', '#e5b94c', '#b786e8', '#56a8d6'];
    const drawGraphRows = (commits) => {
      dom.orGitGraph.innerHTML = '';
      if (!commits.length) {
        const empty = document.createElement('div');
        empty.className = 'or-muted small';
        empty.textContent = 'No commits or checkpoints yet. Start server_bridge.py for live git history.';
        dom.orGitGraph.appendChild(empty);
        return;
      }
      // Assign branch lanes cleanly
      const activeLanes = [];
      const rowData = commits.map((c) => {
        let lane = activeLanes.indexOf(c.hash);
        if (lane === -1) {
          lane = activeLanes.indexOf(null);
          if (lane === -1) { lane = activeLanes.length; activeLanes.push(c.hash); }
          else activeLanes[lane] = c.hash;
        }
        const before = [...activeLanes];
        const parents = c.parents || [];
        const merges = [];
        if (parents.length === 0) {
          activeLanes[lane] = null;
        } else {
          activeLanes[lane] = parents[0];
          for (let i = 1; i < parents.length; i++) {
            const p = parents[i];
            let pl = activeLanes.indexOf(p);
            if (pl === -1) {
              pl = activeLanes.indexOf(null);
              if (pl === -1) { pl = activeLanes.length; activeLanes.push(p); }
              else activeLanes[pl] = p;
            }
            merges.push(pl);
          }
        }
        return { c, lane, before, after: [...activeLanes], merges };
      });
      const maxLanes = Math.max(1, ...rowData.map((r) => Math.max(r.before.length, r.after.length)));
      const colW = 14, rowH = 24, cy = rowH / 2;
      const svgW = Math.min(84, Math.max(24, maxLanes * colW + 8));

      rowData.forEach((rd) => {
        const row = document.createElement('div');
        row.className = 'git-row';
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('width', String(svgW));
        svg.setAttribute('height', String(rowH));
        svg.setAttribute('class', 'git-row-svg');
        const mkLine = (x1, y1, x2, y2, col) => {
          const el = document.createElementNS(svgNS, 'path');
          el.setAttribute('d', x1 === x2 ? `M${x1},${y1} L${x2},${y2}` : `M${x1},${y1} C${x1},${cy} ${x2},${cy} ${x2},${y2}`);
          el.setAttribute('stroke', col);
          el.setAttribute('stroke-width', '1.8');
          el.setAttribute('fill', 'none');
          svg.appendChild(el);
        };
        rd.before.forEach((h, i) => {
          if (!h) return;
          const x = 8 + i * colW;
          mkLine(x, 0, x, cy, LANE_COLORS[i % LANE_COLORS.length]);
        });
        rd.after.forEach((h, i) => {
          if (!h) return;
          const x = 8 + i * colW;
          mkLine(x, cy, x, rowH, LANE_COLORS[i % LANE_COLORS.length]);
        });
        rd.merges.forEach((ml) => {
          const x1 = 8 + rd.lane * colW;
          const x2 = 8 + ml * colW;
          mkLine(x1, cy, x2, rowH, LANE_COLORS[ml % LANE_COLORS.length]);
        });
        const cx = 8 + rd.lane * colW;
        const dotCol = LANE_COLORS[rd.lane % LANE_COLORS.length];
        const circle = document.createElementNS(svgNS, 'circle');
        circle.setAttribute('cx', String(cx));
        circle.setAttribute('cy', String(cy));
        circle.setAttribute('r', rd.c.isHead ? '4.5' : '3.4');
        circle.setAttribute('fill', rd.c.isHead ? 'var(--code-bg)' : dotCol);
        circle.setAttribute('stroke', dotCol);
        circle.setAttribute('stroke-width', rd.c.isHead ? '2' : '1.2');
        svg.appendChild(circle);

        const msg = document.createElement('span');
        msg.className = 'git-row-msg';
        msg.textContent = rd.c.subject;
        msg.title = `${rd.c.short} · ${rd.c.author || ''}\n${rd.c.subject}`;
        row.append(svg, msg);
        if (rd.c.refs && rd.c.refs.length) {
          const ref = document.createElement('span');
          ref.className = 'git-row-ref';
          ref.textContent = rd.c.refs[0].replace(/^HEAD ->\s*/, '').replace(/^tag:\s*/, '');
          row.appendChild(ref);
        }
        const tm = document.createElement('span');
        tm.className = 'git-row-time';
        tm.textContent = rd.c.relTime || '';
        row.appendChild(tm);
        dom.orGitGraph.appendChild(row);
      });
    };

    const renderOrGitGraph = async () => {
      if (state.bridgeOnline) {
        try {
          const r = await fetch(`${BRIDGE_URL}/git/graph`);
          const g = await r.json();
          if (g && g.ok && Array.isArray(g.commits)) {
            dom.orGitBranchPill.textContent = g.branch || 'git';
            drawGraphRows(g.commits);
            return;
          }
        } catch { /* fall back to checkpoints */ }
      }
      const ckpts = AGENT_PORT.listCheckpoints();
      const rcpts = SURGEON.listReceipts();
      const nodes = [
        ...ckpts.map((c, i) => ({
          hash: c.id, short: String(c.sha256 || '').slice(0, 7),
          parents: i + 1 < ckpts.length ? [ckpts[i + 1].id] : [],
          refs: i === 0 ? ['HEAD'] : ['ckpt'],
          author: 'checkpoint', relTime: c.ts.slice(11, 16),
          subject: `${c.label} (${c.fileCount}f)`, isHead: i === 0
        })),
        ...rcpts.slice(0, 8).map((r, i) => ({
          hash: r.id || `rcpt_${i}`, short: String(r.sha256 || '').slice(0, 7),
          parents: i + 1 < Math.min(8, rcpts.length) ? [rcpts[i + 1].id || `rcpt_${i + 1}`] : [],
          refs: r.exitCode === 0 ? ['ok'] : ['err'],
          author: r.actor, relTime: r.ts.slice(11, 16),
          subject: `${r.filename || r.action} (exit=${r.exitCode})`, isHead: false
        }))
      ];
      dom.orGitBranchPill.textContent = 'Checkpoints';
      drawGraphRows(nodes);
    };

    dom.orGitRefreshBtn.addEventListener('click', renderOrGitGraph);
    renderOrGitGraph();
    OR.agents.setPatchHandler((filename, newContent, agentName, requireApproval) => {
      setPanelOpen('right', true);
      switchOrTab('code');
      openCodeInIde(filename, newContent, !requireApproval);
      dom.ideStatus.textContent = `${agentName} proposed patch for ${filename}`;
    });
    OR.onChange(() => { renderOrNurses(); renderOrMcp(); renderOrAgents(); renderOrLog(); });
    OR.log.add('construct-u', 'or-ready', `81 langs · 29 OS · 9 live knowledge sources · self-aware deps`);
    renderOrDeps();
    renderOrCheckpoints();
    // Settings events
    dom.settingsBtn.addEventListener('click', openSettings);
    dom.closeSettings.addEventListener('click', () => dom.settingsModal.classList.add('hidden'));
    dom.settingsModal.addEventListener('click', (e) => {
      if (e.target === dom.settingsModal) dom.settingsModal.classList.add('hidden');
    });
    dom.providerSelect.addEventListener('change', syncSettingsFields);
    dom.webllmLoadBtn.addEventListener('click', loadWebLLMModel);
    dom.saveSettingsBtn.addEventListener('click', () => {
      state.settings = {
        ...state.settings,
        provider: dom.providerSelect.value,
        endpoint: dom.endpointInput.value.trim(),
        model: dom.modelInput.value.trim() || 'qwen4-35b-a3b',
        apiKey: dom.apikeyInput.value.trim(),
        feqMode: state.settings.feqMode || 'turbo',
        feqThink: state.settings.feqThink !== false
      };
      localStorage.setItem(STORAGE.settings, JSON.stringify(state.settings));
      if (window.ConstructUModelHub) {
        window.ConstructUModelHub.updatePill();
        window.ConstructUModelHub.renderFeqBar?.();
      }
      dom.settingsModal.classList.add('hidden');
    });

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'b') { e.preventDefault(); togglePanel('left'); }
      if (e.ctrlKey && e.key.toLowerCase() === 'j') { e.preventDefault(); togglePanel('right'); }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); reopenClosedTab(); }
      if (e.key === 'Escape') {
        dom.settingsModal.classList.add('hidden');
        dom.langModal.classList.add('hidden');
        dom.targetModal.classList.add('hidden');
        dom.diffModal.classList.add('hidden');
      }
    });
  }

  setTheme(state.theme);
  if (window.ConstructUModelHub) {
    window.ConstructUModelHub.bindHost({
      getSettings: () => ({ ...state.settings }),
      applySettings: (next) => {
        state.settings = {
          ...state.settings,
          provider: next.provider || state.settings.provider,
          endpoint: next.endpoint !== undefined ? next.endpoint : state.settings.endpoint,
          model: next.model || state.settings.model,
          apiKey: next.apiKey !== undefined ? next.apiKey : state.settings.apiKey,
          feqMode: next.feqMode !== undefined ? next.feqMode : (state.settings.feqMode || 'turbo'),
          feqThink: next.feqThink !== undefined ? next.feqThink : (state.settings.feqThink !== false),
        };
        localStorage.setItem(STORAGE.settings, JSON.stringify(state.settings));
      },
    });
    // Auto-migrate untouched legacy Ollama default to FEQ v3.0 when FEQ server responds live.
    if (
      state.settings.provider === 'ollama' &&
      state.settings.model === 'smollm2:135m' &&
      state.settings.endpoint === 'http://localhost:11434/api/chat'
    ) {
      fetch('http://127.0.0.1:8080/v1/feq/status', { headers: { Accept: 'application/json' } })
        .then((r) => (r.ok ? r.json() : null))
        .then((st) => {
          if (st && st.ok) {
            state.settings = { ...DEFAULT_SETTINGS, feqMode: st.mode || 'turbo' };
            localStorage.setItem(STORAGE.settings, JSON.stringify(state.settings));
            window.ConstructUModelHub.updatePill();
            window.ConstructUModelHub.renderFeqBar?.();
          }
        })
        .catch(() => {});
    }
  }
  function renderHistoryPanel() {
    const cm = window.ConstructUChatMemory;
    const listEl = $('hist-list');
    const memListEl = $('hist-mem-list');
    const memChk = $('mem-enabled-chk');
    const memSt = $('mem-status');
    if (!cm || !listEl || !memListEl) return;
    if (memChk) memChk.checked = cm.isMemoryEnabled();
    const q = (($('hist-search') || {}).value || '').trim().toLowerCase();
    const chats = cm.listChats().filter((c) => !q || c.title.toLowerCase().includes(q) || (c.topTopics || []).some((t) => t.includes(q)));
    const mems = cm.listMemories();
    if (memSt) memSt.textContent = `${cm.listChats().length} saved chat(s) · ${mems.length} memory note(s) · ${cm.isMemoryEnabled() ? 'Auto-active' : 'Paused'}`;
    memListEl.innerHTML = mems.length ? mems.map((m) => `
      <div class="hist-mem-item" title="${escapeHtml(m.sourceTitle || '')}">
        <span class="hist-mem-cat">${escapeHtml(m.category)}</span>
        <span class="hist-mem-text">${escapeHtml(m.text)}</span>
        <button type="button" class="hist-del-btn" data-del-mem="${escapeHtml(m.id)}" title="Delete memory">&times;</button>
      </div>`).join('') : '<div class="or-muted small">No memories yet. Chat naturally or click "Evaluate All Chats".</div>';
    memListEl.querySelectorAll('[data-del-mem]').forEach((b) => b.addEventListener('click', () => { cm.deleteMemory(b.dataset.delMem); renderHistoryPanel(); }));

    listEl.innerHTML = chats.length ? chats.map((c) => `
      <div class="hist-chat-row ${c.id === state.activeChatId ? 'active' : ''}" data-open-chat="${escapeHtml(c.id)}">
        <div class="hist-chat-main">
          <div class="hist-chat-title">${escapeHtml(c.title)}</div>
          <div class="hist-chat-meta">${escapeHtml(c.evalSummary || `${(c.messages || []).length} msgs`)}</div>
        </div>
        <button type="button" class="hist-del-btn" data-del-chat="${escapeHtml(c.id)}" title="Delete chat">&times;</button>
      </div>`).join('') : '<div class="or-muted small">No saved chats yet. Click the Pencil icon (New chat) to save &amp; start fresh.</div>';

    listEl.querySelectorAll('[data-open-chat]').forEach((row) => row.addEventListener('click', (e) => {
      if (e.target.closest('[data-del-chat]')) return;
      const c = cm.getChat(row.dataset.openChat);
      if (!c) return;
      state.activeChatId = c.id;
      state.messages = (c.messages || []).map((m) => ({ role: m.role, content: m.content }));
      dom.chatStream.querySelectorAll('.msg-row').forEach((el) => el.remove());
      dom.emptyState.classList.add('hidden');
      for (const m of state.messages) {
        const bubble = createMessageRow(m.role);
        renderRichText(bubble, m.content);
      }
      renderHistoryPanel();
    }));
    listEl.querySelectorAll('[data-del-chat]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      cm.deleteChat(b.dataset.delChat);
      renderHistoryPanel();
    }));
  }

  if (window.ConstructUChatMemory) {
    const cm = window.ConstructUChatMemory;
    const mc = $('mem-enabled-chk');
    if (mc) mc.addEventListener('change', () => { cm.setMemoryEnabled(mc.checked); renderHistoryPanel(); });
    const evb = $('mem-eval-btn');
    if (evb) evb.addEventListener('click', () => { const r = cm.evaluateAllChats(); renderHistoryPanel(); const st = $('mem-status'); if (st) st.textContent = `Evaluated ${r.chatCount} chat(s) · +${r.added} new memory note(s) (${r.memoryCount} total)`; });
    const af = $('mem-add-form');
    if (af) af.addEventListener('submit', (e) => { e.preventDefault(); const inp = $('mem-add-input'); if (inp && inp.value.trim()) { cm.addMemory(inp.value.trim(), 'manual'); inp.value = ''; renderHistoryPanel(); } });
    const hs = $('hist-search');
    if (hs) hs.addEventListener('input', renderHistoryPanel);
    const he = $('hist-export-btn');
    if (he) he.addEventListener('click', () => { const b = new Blob([cm.exportJson()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'construct-u-chat-history-memory.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1200); });
    const hc = $('hist-clear-all-btn');
    if (hc) hc.addEventListener('click', () => { if (window.confirm('Delete ALL saved chat history and learned memories?')) { cm.clearAll(); renderHistoryPanel(); } });
  }

  if (GPU_BG) GPU_BG.init(document.getElementById('gpu-backdrop'));
  applyIdePrefs();
  renderIde();
  bindEvents();
  renderHistoryPanel();
  checkBridge(false).then(() => dom.orDepsScanBtn?.click());
  dom.chatInput.focus();
})();
