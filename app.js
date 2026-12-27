(() => {
  'use strict';

  // Clean new-user launch hook (?fresh=1): clears browser state once and reloads cleanly
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('fresh') === '1') {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('construct_u_') || k.startsWith('cu-studio-'))) toRemove.push(k);
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
      if (window.indexedDB && typeof window.indexedDB.deleteDatabase === 'function') {
        window.indexedDB.deleteDatabase('construct_u_media_v1');
        window.indexedDB.deleteDatabase('construct_u_library_v1');
      }
      window.location.replace(window.location.pathname);
      return;
    }
  } catch (_e) {}

  const STORAGE = {
    theme: 'cu-studio-theme-v2',
    settings: 'cu-studio-settings',
    ideFiles: 'cu-studio-ide-files-v2',
    idePrefs: 'cu-studio-ide-prefs',
    osTarget: 'cu-studio-os-target',
    activeChat: 'construct_u_active_chat_v1'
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
    model: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ? 'muse-glimmer-1.5-30b' : 'qwen4-35b-a3b',
    apiKey: '',
    feqMode: 'turbo',
    feqThink: false
  };

  const DEFAULT_IDE_FILES = [
    {
      id: 'welcome-rs',
      name: 'main.rs',
      content: 'fn main() {\n    println!("Construct U // Rust ready");\n}\n'
    }
  ];

  const state = {
    theme: localStorage.getItem(STORAGE.theme) || 'grey',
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
    lastTurnUsedWeb: false,
    lastWebTopicWasNews: false,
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

  let toastTimer = null;
  function showToast(message, kind) {
    let el = document.getElementById('cu-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cu-toast';
      el.className = 'cu-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = String(message || '');
    el.className = `cu-toast show ${kind || 'info'}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.classList.remove('show'); }, 2400);
  }
  window.ConstructUToast = showToast;

  let renderMediaPanelRef = null;

  function setTheme(theme) {
    const valid = ['white', 'grey', 'dark', 'color'].includes(theme) ? theme : 'grey';
    const changed = state.theme !== valid;
    state.theme = valid;
    document.documentElement.setAttribute('data-theme', valid);
    localStorage.setItem(STORAGE.theme, valid);
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === valid);
    });
    const mobLbl = document.getElementById('mobile-theme-label');
    if (mobLbl) mobLbl.textContent = valid.charAt(0).toUpperCase() + valid.slice(1);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const colors = { white: '#ffffff', grey: '#121212', dark: '#000000', color: '#020102' };
      metaTheme.setAttribute('content', colors[valid] || '#121212');
    }
    if (GPU_BG) GPU_BG.setActive(valid === 'dark');
    if (changed && dom.chatInput) showToast(`Theme: ${valid.charAt(0).toUpperCase() + valid.slice(1)}`, 'info');
  }

  function setPanelOpen(side, open) {
    if (open && window.innerWidth <= 960) {
      const other = side === 'left' ? 'right' : 'left';
      const otherPanel = other === 'left' ? dom.panelLeft : dom.panelRight;
      const otherResizer = other === 'left' ? dom.resizerLeft : dom.resizerRight;
      if (otherPanel) otherPanel.classList.remove('open');
      if (otherResizer) otherResizer.classList.remove('active');
      if (other === 'left' && dom.toggleLeft) {
        dom.toggleLeft.classList.remove('active');
        dom.toggleLeft.setAttribute('aria-pressed', 'false');
      }
      if (other === 'right') {
        if (dom.codeToggle) {
          dom.codeToggle.classList.remove('active');
          dom.codeToggle.setAttribute('aria-pressed', 'false');
        }
        if (dom.toggleRight) {
          dom.toggleRight.classList.remove('active');
          dom.toggleRight.setAttribute('aria-pressed', 'false');
        }
      }
      const mp = document.getElementById('model-popover');
      const mpb = document.getElementById('model-picker-btn');
      if (mp) mp.classList.add('hidden');
      if (mpb) mpb.setAttribute('aria-expanded', 'false');
    }
    const panel = side === 'left' ? dom.panelLeft : dom.panelRight;
    const resizer = side === 'left' ? dom.resizerLeft : dom.resizerRight;
    panel.classList.toggle('open', open);
    resizer.classList.toggle('active', open);
    if (side === 'left' && dom.toggleLeft) {
      dom.toggleLeft.classList.toggle('active', open);
      dom.toggleLeft.setAttribute('aria-pressed', String(open));
    }
    if (side === 'right') {
      dom.codeToggle.classList.toggle('active', open);
      dom.codeToggle.setAttribute('aria-pressed', String(open));
      if (dom.toggleRight) {
        dom.toggleRight.classList.toggle('active', open);
        dom.toggleRight.setAttribute('aria-pressed', String(open));
      }
    }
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
    const filesTab = $('left-tab-files');
    if (filesTab) filesTab.classList.toggle('active', tabName === 'files');
    const bodyTab = $('left-tab-body');
    if (bodyTab) bodyTab.classList.toggle('active', tabName === 'body');
    const resTab = $('left-tab-research');
    if (resTab) resTab.classList.toggle('active', tabName === 'research');
    const mediaTab = $('left-tab-media');
    if (mediaTab) mediaTab.classList.toggle('active', tabName === 'media');
    const histTab = $('left-tab-history');
    if (histTab) histTab.classList.toggle('active', tabName === 'history');
    if (tabName === 'media' && typeof renderMediaPanelRef === 'function') renderMediaPanelRef();
    if (tabName === 'history' && typeof renderHistoryPanel === 'function') renderHistoryPanel();
    if (tabName === 'body' && typeof renderBodyPanel === 'function') renderBodyPanel();
  }

  function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function renderBodyPanel() {
    const bo = window.ConstructUBodyOrgans;
    const tm = window.ConstructUTrinityMemory;
    const im = window.ConstructUImmuneSystem;
    if (!bo) return;
    const prof = bo.getProfile();
    const aiNameEl = $('body-ai-name');
    if (aiNameEl) aiNameEl.textContent = `${prof.aiName || 'Construct U'} · Body`;
    const statusEl = $('body-status-line');
    if (statusEl) statusEl.textContent = prof.awakened
      ? `Awake for ${prof.userName || 'Builder'} · ${prof.relationship || 'local partner'}`
      : 'Unawakened — click Awaken to build SOUL, BRAIN & HEARTBEAT.';

    const grid = $('body-organs-grid');
    if (grid) {
      grid.innerHTML = '';
      for (const org of bo.listOrgans()) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'body-organ-btn';
        const nm = document.createElement('span');
        nm.className = 'body-organ-name';
        nm.textContent = org.name;
        const meta = document.createElement('span');
        meta.className = 'body-organ-meta';
        meta.textContent = `${org.bytes} B · Edit in IDE`;
        btn.append(nm, meta);
        btn.addEventListener('click', () => {
          setPanelOpen('right', true);
          openCodeInIde(org.name, org.content, true);
        });
        grid.appendChild(btn);
      }
    }

    const libStatus = $('body-library-status');
    const libList = $('body-library-list');
    if (tm) {
      const docs = tm.listDocuments();
      const chunks = docs.reduce((s, d) => s + (d.chunkCount || 0), 0);
      if (libStatus) libStatus.textContent = `${docs.length} doc(s) · ${chunks} sparse chunk(s) · 0-token idle.`;
      if (libList) {
        libList.innerHTML = docs.length ? docs.map((d) => `
          <div class="body-lib-row">
            <span class="body-lib-title" title="${escapeHtml(d.filename || d.title)}">${escapeHtml(d.title)}</span>
            <span class="body-lib-meta">${d.chunkCount}c</span>
            <button type="button" class="hist-del-btn" data-del-lib="${escapeHtml(d.id)}" title="Remove document">&times;</button>
          </div>`).join('') : '<div class="or-muted small">No books or files yet. Click + Add Books to feed your Brain.</div>';
        libList.querySelectorAll('[data-del-lib]').forEach((b) => b.addEventListener('click', async () => {
          const id = b.dataset.delLib;
          await tm.deleteDocument(id);
          if (state.bridgeOnline) {
            fetch(`${BRIDGE_URL}/body/library/delete`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id }),
            }).catch(() => {});
          }
          renderBodyPanel();
        }));
      }
    }

    const hb = prof.heartbeat || {};
    const hbPill = $('body-hb-pill');
    const hbStatus = $('body-hb-status');
    if (hbPill) {
      const awake = bo.isAwakeNow();
      hbPill.textContent = !hb.enabled ? 'Manual' : (awake ? 'Awake' : 'Sleeping');
    }
    if (hbStatus) {
      const wk = String(hb.wakeHour ?? 8).padStart(2, '0');
      const sl = String(hb.sleepHour ?? 22).padStart(2, '0');
      hbStatus.textContent = hb.enabled
        ? `Every ${hb.intervalMin || 60}m · ${wk}:00–${sl}:00 · ${hb.persistence || 'balanced'}`
        : `Manual mode · ${hb.persistence || 'balanced'}`;
    }

    const imPill = $('body-immune-pill');
    const imStatus = $('body-immune-status');
    const imLog = $('body-immune-log');
    if (im) {
      const aud = im.getLastAudit();
      if (imPill) imPill.textContent = aud ? (aud.coreHealthy ? `OK · ${aud.score}` : `ALERT · ${aud.score}`) : 'Shield ON';
      if (imStatus) {
        const zc = tm ? tm.verifyChain() : null;
        imStatus.textContent = zc
          ? `ZChain: ${zc.valid ? 'VALID' : 'TAMPERED'} (${zc.length}) · ${String(zc.merkleRoot || '').slice(0, 10)}`
          : 'White-hat shield active.';
      }
      if (imLog) {
        const entries = im.getLog().slice(0, 6);
        imLog.innerHTML = entries.length ? entries.map((e) =>
          `<div class="body-immune-entry ${escapeHtml(e.kind)}">${escapeHtml(e.ts.slice(11, 19))} [${escapeHtml(e.kind)}] ${escapeHtml(e.message)}</div>`
        ).join('') : '';
      }
    }

    const brData = bo.getBriefings ? bo.getBriefings() : { briefings: [], unreadCount: 0 };
    const tabBadge = $('body-tab-badge');
    if (tabBadge) {
      tabBadge.textContent = String(brData.unreadCount || 0);
      tabBadge.classList.toggle('hidden', !(brData.unreadCount > 0));
    }
    const brList = $('body-briefings-list');
    if (brList) {
      brList.innerHTML = brData.briefings && brData.briefings.length
        ? brData.briefings.slice(0, 6).map((b) =>
            `<div class="body-briefing-item ${b.unread ? 'unread' : ''}"><div class="body-briefing-title">${escapeHtml(String(b.ts || '').slice(11, 16))} · ${escapeHtml(b.title || 'Pulse')}</div><div class="body-briefing-summary">${escapeHtml(b.summary || '')}</div></div>`
          ).join('')
        : '<div class="or-muted small">All quiet — click Pulse Now or wait for your Heartbeat cadence.</div>';
    }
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

  /* MODULAR CORE INSTANCES (ide-module.js & chat-module.js, v1.23.0) */
  const hooks = {};
  const ideMod = window.ConstructUIdeModule.create({
    dom, state, STORAGE, BRIDGE_URL, TOOLS, LANGS, TARGETS, OR, KNOW,
    SURGEON, EDITOR_PRO, AGENT_PORT, DEBUGGER, history, diskHandles,
    closedTabs, uid, setPanelOpen, hooks
  });
  const {
    getActiveIdeFile, saveIdeFiles, syncHighlight, renderTree, updateLineNumbers,
    updateTargetUi, applyIdeLang, applyIdePrefs, updateIdeStats, closeIdeTab,
    renderIde, openDiffModal, openCodeInIde, undoIde, redoIde, toggleComment,
    formatIdeCode, checkBridge, escapeHtml, showConsole, showFrame,
    runIdePreview, reopenClosedTab, bindIdeEvents
  } = ideMod;
  hooks.getActiveIdeFile = getActiveIdeFile;
  hooks.openCodeInIde = openCodeInIde;
  hooks.escapeHtml = escapeHtml;

  const chatMod = window.ConstructUChatModule.create({
    $, dom, state, STORAGE, LANGS, LANG_RAG, TARGETS, SURGEON,
    AGENT_PORT, DEBUGGER, uid, setPanelOpen, switchLeftTab,
    runWebResearch, hooks
  });
  const {
    addContextItem, renderContextChips, ingestFiles, renderFileList,
    createMessageRow, renderRichText, sendMessage, autoResizeInput,
    renderHistoryPanel, restoreActiveChatOnBoot, bindChatEvents
  } = chatMod;
  hooks.addContextItem = addContextItem;
  hooks.sendMessage = sendMessage;
  hooks.renderResearchResults = renderResearchResults;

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
    // Allow pasting a direct URL into the search bar to navigate in the Live Web Browser plugin
    if (/^https?:\/\//i.test(q) && window.ConstructUWebNavigator && typeof window.ConstructUWebNavigator.navigate === 'function') {
      await window.ConstructUWebNavigator.navigate(q);
      return [];
    }
    dom.researchStatus.textContent = `Fan-out (${mode}) across live channels for "${q}"...`;
    dom.researchResults.innerHTML = '';
    dom.researchChannels.innerHTML = '';
    dom.researchDigestCard.classList.add('hidden');

    if (!state.researchHistory.includes(q)) {
      state.researchHistory.unshift(q);
      if (state.researchHistory.length > 8) state.researchHistory.pop();
      renderResearchHistory();
    }

    let res = null;
    if (window.ConstructUWebNavigator && typeof window.ConstructUWebNavigator.search === 'function') {
      res = await window.ConstructUWebNavigator.search(q, mode);
    } else {
      if (window.ConstructUApiHighway && typeof window.ConstructUApiHighway.startSearch === 'function') {
        window.ConstructUApiHighway.startSearch(q, mode);
      }
      res = await KNOW.search(q, mode);
      if (window.ConstructUApiHighway && typeof window.ConstructUApiHighway.updateFromSearch === 'function') {
        window.ConstructUApiHighway.updateFromSearch(res);
      }
    }
    state.lastResearch = res;
    renderResearchResults(res);
    OR.log.add('web-trinity', 'deep-search', `"${q}" (${mode}) → ${(res.results || []).length} fused${res.cached ? ' [cache]' : ''}`);
    return res.results || [];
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
      const actionsWrap = document.createElement('span');
      actionsWrap.className = 'research-card-actions';
      const readBtn = document.createElement('button');
      readBtn.type = 'button';
      readBtn.className = 'text-btn';
      readBtn.textContent = 'Read Page';
      readBtn.addEventListener('click', async () => {
        readBtn.textContent = 'Reading…';
        try {
          if (window.ConstructUWebNavigator && typeof window.ConstructUWebNavigator.navigate === 'function') {
            const navRes = await window.ConstructUWebNavigator.navigate(r.url);
            if (!navRes || !navRes.ok) showToast((navRes && navRes.error) || 'Could not read page', 'warn');
          } else {
            const d = await KNOW.fetchPage(r.url);
            if (d && d.ok && window.ConstructUApiHighway && typeof window.ConstructUApiHighway.showFetch === 'function') {
              window.ConstructUApiHighway.showFetch(d.url || r.url, d.title || r.title, d.text || '');
            } else {
              showToast((d && d.error) || 'Could not read page', 'warn');
            }
          }
        } catch (_e) {
          showToast('Could not read page', 'warn');
        } finally {
          readBtn.textContent = 'Read Page';
        }
      });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'text-btn';
      addBtn.textContent = '+ Use in chat';
      addBtn.addEventListener('click', () => {
        addContextItem({ kind: 'web', label: `[${r.cite}] ${r.title.slice(0, 24)}`, content: `[${r.cite}] ${r.title} (${r.url})\n${r.snippet}` });
      });
      actionsWrap.append(readBtn, addBtn);
      foot.append(src, actionsWrap);
      card.append(head, body, foot);
      dom.researchResults.appendChild(card);
    });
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
    const imgSel = $('image-engine-select');
    if (imgSel) imgSel.value = state.settings.imageEngine || 'auto';
    const imgKey = $('image-apikey-input');
    if (imgKey) imgKey.value = state.settings.imageApiKey || '';
    const fmSel = $('feq-mode-select');
    if (fmSel) fmSel.value = state.settings.feqMode || 'turbo';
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


  function bindEvents() {
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice));
    });
    document.querySelectorAll('[data-feq-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.feqMode;
        if (window.ConstructUModelHub && typeof window.ConstructUModelHub.setFeqMode === 'function') {
          window.ConstructUModelHub.setFeqMode(mode, { userInitiated: true });
        } else {
          state.settings.feqMode = mode;
          localStorage.setItem(STORAGE.settings, JSON.stringify(state.settings));
          document.querySelectorAll('[data-feq-mode]').forEach((b) => {
            const on = b.dataset.feqMode === mode;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', String(on));
          });
        }
      });
    });
    const mobThemeBtn = document.getElementById('mobile-theme-btn');
    if (mobThemeBtn) {
      const order = ['white', 'grey', 'dark', 'color'];
      mobThemeBtn.addEventListener('click', () => {
        const next = order[(order.indexOf(state.theme) + 1) % order.length];
        setTheme(next);
      });
    }
    if (window.visualViewport) {
      const syncViewportHeight = () => {
        if (window.innerWidth > 960) {
          document.documentElement.style.removeProperty('--cu-vvh');
          return;
        }
        const h = Math.round(window.visualViewport.height || 0);
        if (h > 200) {
          document.documentElement.style.setProperty('--cu-vvh', `${h}px`);
        }
      };
      window.visualViewport.addEventListener('resize', syncViewportHeight);
      syncViewportHeight();
    }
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

    bindChatEvents();

    bindIdeEvents();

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
      const diag = window.ConstructUImmuneSystem && typeof window.ConstructUImmuneSystem.diagnoseFailure === 'function'
        ? window.ConstructUImmuneSystem.diagnoseFailure(meta.id, active.content, stderr, 1)
        : null;
      const diagNote = diag ? `\n[IMMUNE DIAGNOSIS: ${diag.errorType}] ${diag.rootCause} Hint: ${diag.hint}` : '';
      const prompt = SURGEON.buildRepairPrompt({
        filename: active.name, langName: meta.name, osTarget: state.targetId,
        code: active.content, stderr: stderr + diagNote, ragHits, invariants: inv.violations,
        attempt: state.surgeryAttempt, maxAttempts: 5
      });
      OR.log.add('surgeon', `repair-pass-${state.surgeryAttempt}`, `${active.name} → autonomous repair launched`);
      dom.ideStatus.textContent = `Autonomous Surgery ${state.surgeryAttempt}/5 running…`;
      sendMessage(prompt);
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
    hooks.renderOrLspMatrix = renderOrLspMatrix;
    hooks.renderOrRea = renderOrRea;
    hooks.runLiveDiagnostics = runLiveDiagnostics;
    hooks.renderBodyPanel = renderBodyPanel;

    // Living Body tab actions (v1.24.0)
    const awakenBtn = $('body-awaken-btn');
    if (awakenBtn) awakenBtn.addEventListener('click', () => {
      if (!window.ConstructUBodyOrgans) return;
      const greeting = window.ConstructUBodyOrgans.startAwakening();
      state.messages = [{ role: 'assistant', content: greeting }];
      const b = createMessageRow('assistant');
      renderRichText(b, greeting);
      renderBodyPanel();
    });
    const libInput = $('body-library-input');
    if (libInput) libInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length || !window.ConstructUTrinityMemory) return;
      const libStatus = $('body-library-status');
      const formatSz = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
      for (const f of files) {
        if (libStatus) libStatus.textContent = `Indexing ${f.name}…`;
        const receiptBubble = createMessageRow('user');
        receiptBubble.classList.add('cu-lib-bubble');
        const pill = document.createElement('div');
        pill.className = 'cu-lib-receipt';
        pill.textContent = `Adding to Brain: ${f.name} (${formatSz(f.size || 0)})…`;
        receiptBubble.appendChild(pill);
        if (dom.chatStream) dom.chatStream.scrollTop = dom.chatStream.scrollHeight;

        let ingested = false;
        let rec = null;
        let compressedBytes = 0;
        let ratio = null;
        let lastErr = '';
        try {
          const b64 = arrayBufferToBase64(await f.arrayBuffer());
          const r = await fetch(`${BRIDGE_URL}/body/library/ingest`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: f.name, contentB64: b64, title: f.name.replace(/\.[^.]+$/, '') }),
          });
          const data = await r.json();
          if (data && data.ok && Array.isArray(data.chunks)) {
            rec = await window.ConstructUTrinityMemory.addDocument({
              id: data.id, filename: data.filename, title: data.title,
              chunks: data.chunks, addedAt: data.addedAt,
            });
            compressedBytes = Number(data.compressedBytes || 0);
            ratio = typeof data.compressionRatio === 'number' ? data.compressionRatio : null;
            ingested = true;
            state.bridgeOnline = true;
          } else if (data && data.error) {
            lastErr = String(data.error);
          }
        } catch (err) {
          lastErr = String(err && err.message ? err.message : err);
        }
        if (!ingested) {
          try {
            const txt = await f.text();
            rec = await window.ConstructUTrinityMemory.addDocument({
              filename: f.name, title: f.name.replace(/\.[^.]+$/, ''), text: txt,
            });
            ingested = true;
            lastErr = '';
          } catch (err) {
            lastErr = String(err && err.message ? err.message : err);
          }
        }
        if (ingested) {
          const chunks = (rec && rec.chunkCount) || 0;
          const compNote = compressedBytes
            ? ` · ${formatSz(compressedBytes)} zlib${ratio !== null ? ` (${Math.round(ratio * 100)}%)` : ''}`
            : ' · indexed locally';
          pill.classList.add('ok');
          pill.textContent = `Added to Brain: ${f.name} · ${chunks} chunk(s)${compNote}`;
          addContextItem({
            kind: 'library',
            label: `Brain: ${f.name}`,
            content: `[Added to Personal Library: ${f.name} (${chunks} sparse searchable chunks). You can query it with <tool name="search_library">.]`,
          });
          if (libStatus) libStatus.textContent = `Indexed ${f.name} (${chunks} chunks).`;
        } else {
          pill.classList.add('err');
          pill.textContent = `Could not add ${f.name}: ${lastErr || 'Read failed'}`;
          if (libStatus) libStatus.textContent = `Could not read ${f.name}: ${lastErr || 'Read failed'}`;
        }
        if (dom.chatStream) dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
      }
      renderBodyPanel();
    });
    const libSearchForm = $('body-library-search-form');
    if (libSearchForm) libSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = ($('body-library-search-input') || {}).value || '';
      if (!q.trim() || !window.ConstructUTrinityMemory) return;
      const res = window.ConstructUTrinityMemory.searchLibrary(q.trim(), { limit: 3 });
      const b = createMessageRow('assistant');
      renderRichText(b, res.tier !== 'MISS' && res.hits.length
        ? `**Library (${res.tier}) for "${q.trim()}"**\n` + res.hits.map((h) => `- **${h.doc.title}** (${h.score}): ${String(h.doc.text || '').slice(0, 220)}…`).join('\n')
        : `**Library:** honest **MISS** for "${q.trim()}" (${res.diagnostic}).`);
    });
    const hbPulseBtn = $('body-hb-pulse-btn');
    if (hbPulseBtn) hbPulseBtn.addEventListener('click', async () => {
      if (!window.ConstructUBodyOrgans) return;
      if (window.ConstructUBodyOrgans.triggerServerPulse) await window.ConstructUBodyOrgans.triggerServerPulse();
      else await window.ConstructUBodyOrgans.runPulseNow();
      renderBodyPanel();
    });
    const brAckBtn = $('body-briefings-ack-btn');
    if (brAckBtn) brAckBtn.addEventListener('click', async () => {
      if (!window.ConstructUBodyOrgans || !window.ConstructUBodyOrgans.ackBriefings) return;
      await window.ConstructUBodyOrgans.ackBriefings();
      renderBodyPanel();
    });
    const hbEditBtn = $('body-hb-edit-btn');
    if (hbEditBtn) hbEditBtn.addEventListener('click', () => {
      if (!window.ConstructUBodyOrgans) return;
      setPanelOpen('right', true);
      openCodeInIde('HEARTBEAT.md', window.ConstructUBodyOrgans.getOrgan('HEARTBEAT.md'), true);
    });
    const immAuditBtn = $('body-immune-audit-btn');
    if (immAuditBtn) immAuditBtn.addEventListener('click', async () => {
      if (!window.ConstructUImmuneSystem) return;
      await window.ConstructUImmuneSystem.runFullAudit();
      renderBodyPanel();
    });
    const immHealBtn = $('body-immune-heal-btn');
    if (immHealBtn) immHealBtn.addEventListener('click', async () => {
      if (!window.ConstructUImmuneSystem) return;
      await window.ConstructUImmuneSystem.selfHealAll({ issue: 'body_tab_button' });
      if (state.bridgeOnline) {
        fetch(`${BRIDGE_URL}/immune/heal`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ issue: 'body_tab_resurrect', resurrectFeq: true }),
        }).catch(() => {});
      }
      renderBodyPanel();
    });
    if (window.ConstructUBodyOrgans) window.ConstructUBodyOrgans.onChange(() => renderBodyPanel());
    if (window.ConstructUImmuneSystem) window.ConstructUImmuneSystem.onChange(() => renderBodyPanel());
    function renderMediaPanel() {
      const gal = $('media-gallery');
      const badge = $('media-count-badge');
      const ms = window.ConstructUMediaStudio;
      if (!gal || !ms) return;
      const list = ms.listItems();
      if (badge) badge.textContent = `${list.length} item${list.length === 1 ? '' : 's'}`;
      if (!list.length) {
        gal.innerHTML = '<div class="or-muted small" style="padding:12px 4px;">No media yet. Ask the AI to create a GIF, chart, or graphic — or attach an image for 27L Vision!</div>';
        return;
      }
      gal.innerHTML = '';
      list.forEach((it) => {
        const card = document.createElement('div');
        card.className = 'media-card';
        const img = document.createElement('img');
        img.className = 'media-thumb';
        img.src = it.dataUrl;
        img.alt = it.title || 'Media';
        const meta = document.createElement('div');
        meta.className = 'media-meta';
        const dims = it.width && it.height ? `${it.width}×${it.height}` : 'Vision';
        const anim = it.frames > 1 ? ` · ${it.frames}f @ ${it.fps}fps` : '';
        meta.innerHTML = `<strong>${escapeHtml(it.title || 'media')}</strong><span>${escapeHtml((it.format || 'gif').toUpperCase())} · ${dims}${anim} · ${(it.bytes / 1024).toFixed(1)} KB</span>`;
        const actions = document.createElement('div');
        actions.className = 'media-actions';
        const dl = document.createElement('a');
        dl.className = 'pill-btn small primary';
        dl.href = it.dataUrl;
        dl.download = `${(it.title || 'construct-u').replace(/[^a-z0-9_-]+/gi, '_')}.${it.format || 'gif'}`;
        dl.textContent = `Download .${it.format || 'gif'}`;
        const visBtn = document.createElement('button');
        visBtn.type = 'button';
        visBtn.className = 'pill-btn small';
        visBtn.textContent = 'Inspect (27L Vision)';
        visBtn.addEventListener('click', () => {
          state.contextItems.push({
            id: uid('img'),
            label: `${it.title || 'media'}.${it.format || 'png'}`,
            kind: 'image',
            isImage: true,
            mimeType: `image/${it.format === 'jpg' ? 'jpeg' : (it.format || 'png')}`,
            dataUrl: it.dataUrl,
          });
          renderContextChips();
          if (dom.chatInput) {
            if (!dom.chatInput.value.trim()) dom.chatInput.value = 'Inspect this image with your 27L Vision tower and tell me what you see.';
            dom.chatInput.focus();
          }
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'hist-del-btn';
        del.title = 'Remove';
        del.textContent = '×';
        del.addEventListener('click', () => ms.removeItem(it.id));
        actions.append(dl, visBtn, del);
        card.append(img, meta, actions);
        gal.appendChild(card);
      });
    }
    renderMediaPanelRef = renderMediaPanel;
    if (window.ConstructUMediaStudio) {
      window.ConstructUMediaStudio.onChange(() => renderMediaPanel());
      renderMediaPanel();
    }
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
      const imgSel = $('image-engine-select');
      const imgKey = $('image-apikey-input');
      const fmSel = $('feq-mode-select');
      state.settings = {
        ...state.settings,
        provider: dom.providerSelect.value,
        endpoint: dom.endpointInput.value.trim(),
        model: dom.modelInput.value.trim() || 'qwen4-35b-a3b',
        apiKey: dom.apikeyInput.value.trim(),
        imageEngine: imgSel ? imgSel.value : (state.settings.imageEngine || 'auto'),
        imageApiKey: imgKey ? imgKey.value.trim() : (state.settings.imageApiKey || ''),
        feqMode: fmSel ? fmSel.value : (state.settings.feqMode || 'turbo'),
        feqThink: state.settings.feqThink === true
      };
      localStorage.setItem(STORAGE.settings, JSON.stringify(state.settings));
      if (window.ConstructUModelHub) {
        if (typeof window.ConstructUModelHub.setFeqMode === 'function') {
          window.ConstructUModelHub.setFeqMode(state.settings.feqMode, { silent: true });
        }
        if (typeof window.ConstructUModelHub.select === 'function') {
          window.ConstructUModelHub.select({
            provider: state.settings.provider,
            endpoint: state.settings.endpoint,
            model: state.settings.model,
            apiKey: state.settings.apiKey,
          });
        } else {
          window.ConstructUModelHub.updatePill({ flash: true });
          window.ConstructUModelHub.renderFeqBar?.();
        }
      }
      dom.settingsModal.classList.add('hidden');
      showToast(`Saved · Active model: ${state.settings.model}`, 'ok');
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
          feqThink: next.feqThink !== undefined ? next.feqThink : (state.settings.feqThink === true),
        };
        localStorage.setItem(STORAGE.settings, JSON.stringify(state.settings));
      },
    });
    // Auto-migrate untouched legacy Ollama default to FEQ v4.7.2 when FEQ server responds live.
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

  if (GPU_BG) GPU_BG.init(document.getElementById('gpu-backdrop'));
  window.ConstructUAddContext = addContextItem;
  if (window.ConstructUWebNavigator && typeof window.ConstructUWebNavigator.init === 'function') {
    window.ConstructUWebNavigator.init();
  } else if (window.ConstructUApiHighway && typeof window.ConstructUApiHighway.init === 'function') {
    window.ConstructUApiHighway.init();
  }
  if (window.ConstructUBodyOrgans) window.ConstructUBodyOrgans.init();
  if (window.ConstructUTrinityMemory) window.ConstructUTrinityMemory.hydrateLibraryFromDb().then(() => renderBodyPanel()).catch(() => {});
  applyIdePrefs();
  renderIde();
  bindEvents();
  renderHistoryPanel();
  renderBodyPanel();
  restoreActiveChatOnBoot();
  checkBridge(false).then(async () => {
    dom.orDepsScanBtn?.click();
    if (window.ConstructUChatMemory && window.ConstructUChatMemory.syncFromBridge) await window.ConstructUChatMemory.syncFromBridge();
    if (window.ConstructURsiEngine && window.ConstructURsiEngine.syncFromBridge) await window.ConstructURsiEngine.syncFromBridge();
    if (window.ConstructUBodyOrgans) {
      await window.ConstructUBodyOrgans.syncFromBridge();
      if (window.ConstructUBodyOrgans.fetchBriefings) await window.ConstructUBodyOrgans.fetchBriefings();
    }
    if (window.ConstructUImmuneSystem) await window.ConstructUImmuneSystem.runFullAudit();
    renderHistoryPanel();
    renderBodyPanel();
  });
  dom.chatInput.focus();
})();
