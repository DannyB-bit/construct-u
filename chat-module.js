/* Construct U — Modular Chat, Composer, Streaming, Voice & IndexedDB Vision History (v1.23.0) */
(function (global) {
  'use strict';

  function create(ctx) {
    const {
      $, dom, state, STORAGE, LANGS, LANG_RAG, TARGETS, SURGEON,
      AGENT_PORT, DEBUGGER, uid, setPanelOpen, switchLeftTab,
      runWebResearch, hooks,
    } = ctx;

    const getEl = $ || ((id) => document.getElementById(id));
    const hook = (name, ...args) => {
      if (hooks && typeof hooks[name] === 'function') return hooks[name](...args);
      return undefined;
    };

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

    /* LEFT PANEL: FILES & 27L VISION IMAGES */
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
            addContextItem({
              kind: 'image',
              label: entry.name,
              isImage: true,
              dataUrl,
              mimeType: entry.mimeType,
              size: entry.size,
              content: ''
            });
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
        // Smart Sparse Ingestion: keep short files inline; index long docs/books into Trinity Brain Library
        // so prompts stay compact (<2048 prefix-cache budget) with 100% searchable recall!
        const INLINE_LIMIT = 2400;
        if (text.length > INLINE_LIMIT && global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.addDocument === 'function') {
          try {
            const rec = await global.ConstructUTrinityMemory.addDocument({
              title: file.name,
              filename: file.name,
              text,
            });
            const headings = text.split('\n')
              .filter((l) => /^#{1,3}\s+/.test(l.trim()))
              .slice(0, 12)
              .map((l) => l.trim().slice(0, 72));
            const summaryBody = [
              `[Indexed full document "${file.name}" (${formatBytes(file.size)}, ${rec.chunkCount} searchable chunks) into Personal Library / Brain.]`,
              headings.length ? `Top sections:\n${headings.join('\n')}` : `Opening preview:\n${text.slice(0, 900)}`,
              `Use <tool name="search_library">query</tool> whenever you need specific details from this document.`,
            ].join('\n');
            addContextItem({ kind: 'file', label: `${file.name} (Brain · ${rec.chunkCount} chunks)`, content: summaryBody });
            hook('renderBodyPanel');
          } catch (_e) {
            addContextItem({ kind: 'file', label: file.name, content: text.slice(0, INLINE_LIMIT) });
          }
        } else {
          addContextItem({ kind: 'file', label: file.name, content: text.slice(0, INLINE_LIMIT) });
        }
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

    /* CHAT RENDERING */
    function createMessageRow(role, opts) {
      if (!(opts && opts.keepCrest)) {
        dom.emptyState.classList.remove('awaken-crest');
        dom.emptyState.classList.add('hidden');
      }
      const row = document.createElement('div');
      row.className = `msg-row ${role}`;
      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';
      row.appendChild(bubble);
      dom.chatStream.appendChild(row);
      dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
      return bubble;
    }

    function renderUserBubble(bubble, text, images) {
      bubble.innerHTML = '';
      const valid = (images || []).filter((img) => img && img.dataUrl);
      if (valid.length) {
        const imgRow = document.createElement('div');
        imgRow.className = 'msg-img-row';
        valid.forEach((img) => {
          const el = document.createElement('img');
          el.className = 'msg-img-thumb';
          el.src = img.dataUrl;
          el.alt = img.label || img.name || 'attached image';
          imgRow.appendChild(el);
        });
        bubble.appendChild(imgRow);
        const txtEl = document.createElement('div');
        txtEl.textContent = text;
        bubble.appendChild(txtEl);
      } else {
        bubble.textContent = text;
      }
    }

    function extForLang(lang) {
      const meta = LANGS.resolveByFence(lang);
      return meta.ext?.[0] ? meta.ext[0].slice(1) : 'txt';
    }

    function appendInlineMarkdown(target, text) {
      const src = String(text || '');
      const re = /(`[^`\n]+`|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)/g;
      let cursor = 0;
      let m;
      while ((m = re.exec(src)) !== null) {
        if (m.index > cursor) {
          target.appendChild(document.createTextNode(src.slice(cursor, m.index)));
        }
        const tok = m[0];
        if (tok.startsWith('`') && tok.endsWith('`')) {
          const code = document.createElement('code');
          code.className = 'cu-inline-code';
          code.textContent = tok.slice(1, -1);
          target.appendChild(code);
        } else if (tok.startsWith('**') && tok.endsWith('**')) {
          const strong = document.createElement('strong');
          strong.textContent = tok.slice(2, -2);
          target.appendChild(strong);
        } else if (tok.startsWith('*') && tok.endsWith('*')) {
          const em = document.createElement('em');
          em.textContent = tok.slice(1, -1);
          target.appendChild(em);
        } else {
          target.appendChild(document.createTextNode(tok));
        }
        cursor = re.lastIndex;
      }
      if (cursor < src.length) {
        target.appendChild(document.createTextNode(src.slice(cursor)));
      }
    }

    function renderFencedBlocks(target, text) {
      const fence = /```([\w+-]*)\n?([\s\S]*?)```/g;
      let lastIndex = 0;
      let match;
      while ((match = fence.exec(text)) !== null) {
        if (match.index > lastIndex) {
          const span = document.createElement('span');
          appendInlineMarkdown(span, text.slice(lastIndex, match.index));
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
          navigator.clipboard?.writeText(code).catch(() => { });
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
        });
        const ideBtn = document.createElement('button');
        ideBtn.className = 'text-btn';
        ideBtn.textContent = 'Edit in IDE →';
        ideBtn.addEventListener('click', () => {
          hook('openCodeInIde', `code-${Date.now().toString(36).slice(-4)}.${extForLang(lang)}`, code);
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
        appendInlineMarkdown(span, text.slice(lastIndex));
        target.appendChild(span);
      }
    }

    const TOOL_NAMES_PAT = 'web_search|web_navigate|web_click|web_scroll|web_find|fetch_url|browse_page|lookup_db|trinity_super_search|github_inspect|hf_inspect|kaggle_inspect|arxiv_read|calc_eval|repo_ast_map|run_code|render_media|generate_image|remember|learn_skill|search_library|immune_check|list_files|read_file|search_files|patch_file|update_organ|open_panel|ask_subagent|save_soul|complete_awakening';

    function compactUrlForPrompt(url) {
      const u = String(url || '').trim();
      if (!u || u.length > 90 || /news\.google\.com\/rss\/articles\//i.test(u)) return '';
      return ` (${u})`;
    }

    function sanitizeSearchQuery(raw) {
      let s = String(raw || '').trim();
      s = s.replace(/^["'`]+|["'`]+$/g, '').trim();
      s = s.replace(/^(?:i'?ll|i will|let me|please|can you|could you|hey|ok(?:ay)?)[,\s]+(?:please\s+)?(?:search(?:\s+the\s+web)?|look\s+up|find|check|tell\s+me|get|show\s+me)(?:\s+for)?\s+/i, '');
      s = s.replace(/^(?:what'?s|whats|what\s+is)\s+(?:the\s+deal\s+(?:with|in|on)|going\s+on\s+(?:with|in)|happening\s+(?:with|in))\s+/i, '');
      s = s.replace(/^(?:tell\s+me\s+more|more\s+(?:details|info|context))\s+(?:about|on|for)\s+/i, '');
      s = s.replace(/^(?:explain|summarize)\s+(?:the\s+)?(?:situation|story|latest|news)\s+(?:in|with|on|about|around)\s+/i, '');
      s = s.replace(/^(?:at\s+)?what\s+time\s+(?:do|does|is|are)\s+/i, '');
      s = s.replace(/^(?:what\s+(?:is|are|was|were)|when\s+(?:is|does|do)|who\s+(?:is|won))\s+/i, '');
      s = s.replace(/^(?:the|a|an)\s+/i, '');
      s = s.replace(/[?!.]+$/g, '').replace(/\s+/g, ' ').trim();
      return s;
    }

    function resolveWebQuery(rawText, priorMessages) {
      const cleaned = sanitizeSearchQuery(rawText);
      const words = cleaned.split(/\s+/).filter(Boolean);
      const isShortFollowUp = words.length <= 3
        && /^(today'?s?|todays|tonight'?s?|tomorrow'?s?|now|that|it|this|them|those|when|what time|schedule|score|scores|link|source|yes|please)\b/i.test(cleaned);
      if (isShortFollowUp && Array.isArray(priorMessages) && priorMessages.length) {
        const lastSub = [...priorMessages].reverse().find((m) => {
          if (!m || m.role !== 'user') return false;
          const c = sanitizeSearchQuery(m.content || '');
          return c.split(/\s+/).length >= 3 && !/^(today'?s?|todays|tonight|tomorrow|hi|hello|hey|ok|yes)\b/i.test(c);
        });
        if (lastSub) {
          const base = sanitizeSearchQuery(lastSub.content || '');
          const merged = `${base} ${cleaned}`.replace(/\b(todays|today's|today)\b/gi, 'today');
          const dedup = [];
          const seen = new Set();
          for (const w of merged.split(/\s+/)) {
            const k = w.toLowerCase();
            if (!seen.has(k)) { seen.add(k); dedup.push(w); }
          }
          return dedup.join(' ').trim();
        }
      }
      return cleaned || String(rawText || '').trim();
    }

    function recordEvidenceBatch(query, items) {
      if (!Array.isArray(items) || !items.length) return '';
      if (!Array.isArray(state.evidenceLedger)) state.evidenceLedger = [];
      const batchId = uid('ev');
      const cleanItems = items.slice(0, 5).map((r) => {
        const src = String(r.source || r.kind || 'Web').replace(/\s+/g, ' ').trim().slice(0, 22);
        const title = String(r.title || r.url || '').replace(/\s+/g, ' ').trim().slice(0, 88);
        const snip = String(r.snippet || r.excerpt || '').replace(/\s+/g, ' ').trim();
        const dateM = snip.match(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\b|\b20\d{2}-\d{2}-\d{2}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+20\d{2}\b/);
        return { source: src, title, date: dateM ? dateM[0] : '' };
      }).filter((x) => x.title);
      if (!cleanItems.length) return '';
      state.evidenceLedger.push({
        id: batchId,
        query: String(query || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        items: cleanItems,
      });
      if (state.evidenceLedger.length > 2) state.evidenceLedger = state.evidenceLedger.slice(-2);
      return batchId;
    }

    function buildEvidenceLedgerBlock(excludeBatchId) {
      const ledger = Array.isArray(state.evidenceLedger) ? state.evidenceLedger : [];
      const batches = excludeBatchId ? ledger.filter((b) => b.id !== excludeBatchId) : ledger;
      if (!batches.length) return '';
      const MAX_CHARS = 600;
      const lines = ['[Prior Headlines Index — TITLES ONLY, NOT FULL FACTS. Never elaborate from a title alone; call web_search first before answering any follow-up about an item below]'];
      for (const b of batches) {
        if (lines.join('\n').length >= MAX_CHARS - 24) break;
        if (b.query) lines.push(`Query "${b.query}":`);
        b.items.forEach((it, idx) => {
          const line = `${idx + 1}. [${it.source}] ${it.title}${it.date ? ` (${it.date})` : ''}`;
          if (lines.join('\n').length + line.length + 1 <= MAX_CHARS) {
            lines.push(line);
          }
        });
      }
      return lines.length > 1 ? lines.join('\n').slice(0, MAX_CHARS) : '';
    }

    function buildCompactToolSummary(items, fallbackText) {
      if (Array.isArray(items) && items.length) {
        const lines = [];
        for (let i = 0; i < Math.min(4, items.length); i++) {
          const r = items[i] || {};
          const src = String(r.source || r.kind || 'Web').replace(/\s+/g, ' ').trim().slice(0, 20);
          const title = String(r.title || r.url || '').replace(/\s+/g, ' ').trim().slice(0, 88);
          if (!title) continue;
          const snip = String(r.snippet || r.excerpt || '').replace(/\s+/g, ' ').trim();
          const dateM = snip.match(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\b|\b20\d{2}-\d{2}-\d{2}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+20\d{2}\b/);
          const line = `${lines.length + 1}. [${src}] ${title}${dateM ? ` (${dateM[0]})` : ''}`;
          if (lines.join('\n').length + line.length + 1 > 380) break;
          lines.push(line);
        }
        if (lines.length) return lines.join('\n');
      }
      return String(fallbackText || '').replace(/\s+/g, ' ').trim().slice(0, 380);
    }

    function formatToolTraceMessages(trace, isLocalFeq, isMuseModel) {
      if (!trace || !trace.summary || !isLocalFeq) return [];
      const tName = String(trace.name || 'web_search').trim();
      const tQuery = String(trace.query || '').trim().slice(0, 140);
      const tSummary = String(trace.summary || '').trim().slice(0, 380);
      const callXml = isMuseModel
        ? `<atem:function_calls>\n<atem:invoke name="${tName}">\n<atem:parameter name="query">${tQuery}</atem:parameter>\n</atem:invoke>\n</atem:function_calls>`
        : `<tool_call>\n<function=${tName}>\n<parameter=query>\n${tQuery}\n</parameter>\n</function>\n</tool_call>`;
      const toolContent = isMuseModel
        ? `<tool_output name="${tName}">\n${tSummary}\n</tool_output>`
        : `[${tName}]\n${tSummary}`;
      return [
        { role: 'assistant', content: callXml },
        { role: 'tool', name: tName, content: toolContent },
      ];
    }

    function renderToolTags(target, text) {
      const toolRe = new RegExp(`<tool\\s+name=["'](${TOOL_NAMES_PAT})["'](?:\\s+[^>]*)?(?:\\/>|>([\\s\\S]*?)(?:<\\/tool>|$))|<tool_call>([\\s\\S]*?)(?:<\\/tool_call>|$)|<atem:function_calls>([\\s\\S]*?)(?:<\\/atem:function_calls>|$)`, 'gi');
      let cursor = 0;
      let m;
      while ((m = toolRe.exec(text)) !== null) {
        if (m.index > cursor) renderFencedBlocks(target, text.slice(cursor, m.index));
        let kind = (m[1] || '').toLowerCase();
        const tagHead = m[0].slice(0, Math.max(0, m[0].indexOf('>') + 1));
        if (!kind && m[3]) {
          const inner = m[3].trim();
          const fnM = inner.match(/<function=([a-zA-Z0-9_]+)>/i);
          if (fnM) {
            kind = fnM[1].toLowerCase();
          } else {
            try { kind = String(JSON.parse(inner).name || 'tool').toLowerCase(); } catch (_e) { kind = 'tool'; }
          }
        } else if (!kind && m[4]) {
          const invM = m[4].match(/<atem:invoke\s+name=["']([a-zA-Z0-9_.-]+)["']/i);
          kind = invM ? invM[1].split('.').pop().toLowerCase() : 'tool';
        }
        const langM = tagHead.match(/\blang=["']([^"']+)["']/i);
        const skillM = tagHead.match(/\bskill=["']([^"']+)["']/i);
        const pathM = tagHead.match(/\bpath=["']([^"']+)["']/i);
        const organM = tagHead.match(/\borgan=["']([^"']+)["']/i);
        const aiM = tagHead.match(/\bai=["']([^"']+)["']/i);
        const dbIdM = tagHead.match(/\bid=["']([^"']+)["']/i);
        const lang = langM ? langM[1] : '';
        const skillName = skillM ? skillM[1] : '';
        const pathName = pathM ? pathM[1] : '';
        const organName = organM ? organM[1] : '';
        const aiName = aiM ? aiM[1] : '';
        const dbId = dbIdM ? dbIdM[1] : '';
        const closed = /<\/(?:tool|tool_call|atem:function_calls)>$/i.test(m[0]) || m[0].endsWith('/>');
        const pill = document.createElement('span');
        pill.className = 'cu-tool-pill';
        const label = kind === 'web_search' ? 'Web Search'
          : kind === 'trinity_super_search' ? 'Trinity v2 Super-RAG'
          : kind === 'calc_eval' ? 'Exact Calc'
          : kind === 'repo_ast_map' ? 'AST Repo Map'
          : kind === 'github_inspect' ? 'GitHub Inspect'
          : kind === 'hf_inspect' ? 'Model Hub Inspect'
          : kind === 'kaggle_inspect' ? 'Benchmarks Inspect'
          : kind === 'arxiv_read' ? 'Preprint Read'
          : kind === 'web_navigate' ? 'Navigate'
          : kind === 'web_click' ? 'Click Link'
          : kind === 'web_scroll' ? 'Scroll Page'
          : kind === 'web_find' ? 'Find on Page'
          : kind === 'browse_page' ? 'Browse Page'
          : kind === 'fetch_url' ? 'Read Webpage'
          : kind === 'lookup_db' ? `DB Lookup${dbId ? ` · ${dbId}` : ''}`
            : kind === 'run_code' ? `Run ${lang || 'code'}`
              : kind === 'render_media' ? 'Render Media / GIF'
                : kind === 'generate_image' ? 'Generate Photorealistic Image'
                : kind === 'learn_skill' ? `Learn ${skillName || 'skill'}`
                : kind === 'search_library' ? 'Search Library'
                  : kind === 'immune_check' ? 'Immune System'
                    : kind === 'list_files' ? 'List Files'
                      : kind === 'read_file' ? `Read ${pathName || 'file'}`
                        : kind === 'search_files' ? 'Search Code'
                          : kind === 'patch_file' ? `Patch ${pathName || 'file'}`
                            : kind === 'update_organ' ? `Update ${organName || 'organ'}`
                              : kind === 'open_panel' ? 'Slide Panel'
                                : kind === 'ask_subagent' ? 'Subagent · FEQ'
                                  : kind === 'save_soul' ? `SOUL.md · ${aiName || 'saved'}`
                                    : kind === 'complete_awakening' ? `Awakened · ${aiName || '6 Tools Live'}`
                                      : 'Save Memory';
        pill.textContent = closed ? `⚡ ${label}` : `⚡ ${label}…`;
        target.appendChild(pill);
        cursor = toolRe.lastIndex;
      }
      if (cursor < text.length) renderFencedBlocks(target, text.slice(cursor));
    }

    function renderRichText(target, text) {
      target.innerHTML = '';
      const src = String(text || '');
      const thinkRe = /<think>([\s\S]*?)(?:<\/think>|$)/g;
      let cursor = 0;
      let tm;
      while ((tm = thinkRe.exec(src)) !== null) {
        if (tm.index > cursor) {
          renderToolTags(target, src.slice(cursor, tm.index));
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
        renderToolTags(target, src.slice(cursor));
      }
    }

    function parseToolCalls(text) {
      const calls = [];
      const src = String(text || '');
      const re = new RegExp(`<tool\\s+name=["'](${TOOL_NAMES_PAT})["']([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/tool>)`, 'gi');
      const attr = (attrs, key) => {
        const mm = attrs.match(new RegExp(`\\b${key}=["']([^"']*)["']`, 'i'));
        return mm ? mm[1].trim() : '';
      };
      let m;
      while ((m = re.exec(src)) !== null) {
        const name = m[1].toLowerCase();
        const attrs = m[2] || '';
        const bodyPayload = (m[3] || '').trim();
        const attrPayload = attr(attrs, 'query') || attr(attrs, 'q') || attr(attrs, 'expr') || attr(attrs, 'repo') || attr(attrs, 'id') || attr(attrs, 'url') || attr(attrs, 'target') || attr(attrs, 'direction') || attr(attrs, 'subdir') || attr(attrs, 'arg') || attr(attrs, 'code') || attr(attrs, 'prompt') || '';
        const payload = bodyPayload || attrPayload || ((name === 'list_files' || name === 'repo_ast_map') ? '.' : '');
        const item = {
          name,
          lang: (attr(attrs, 'lang') || 'rust').toLowerCase(),
          skill: attr(attrs, 'skill'),
          desc: attr(attrs, 'desc'),
          path: attr(attrs, 'path'),
          organ: attr(attrs, 'organ'),
          side: attr(attrs, 'side').toLowerCase(),
          tab: attr(attrs, 'tab').toLowerCase(),
          action: attr(attrs, 'action').toLowerCase(),
          model: attr(attrs, 'model').toLowerCase(),
          format: attr(attrs, 'format').toLowerCase(),
          width: attr(attrs, 'width'),
          height: attr(attrs, 'height'),
          frames: attr(attrs, 'frames'),
          fps: attr(attrs, 'fps'),
          title: attr(attrs, 'title'),
          ai: attr(attrs, 'ai'),
          user: attr(attrs, 'user'),
          role: attr(attrs, 'role'),
          interval: attr(attrs, 'interval'),
          wake: attr(attrs, 'wake'),
          sleep: attr(attrs, 'sleep'),
          persistence: attr(attrs, 'persistence'),
          enabled: attr(attrs, 'enabled'),
          id: attr(attrs, 'id'),
          repo: attr(attrs, 'repo'),
          kind: attr(attrs, 'kind'),
          target: attr(attrs, 'target'),
          direction: attr(attrs, 'direction'),
          subdir: attr(attrs, 'subdir'),
          fetch: attr(attrs, 'fetch'),
          intent: attr(attrs, 'intent'),
          url: attr(attrs, 'url'),
          payload,
        };
        if (payload || name === 'list_files' || name === 'repo_ast_map' || name === 'open_panel' || name === 'save_soul' || name === 'complete_awakening' || item.repo || item.id) {
          calls.push(item);
        }
      }
      // Also support native Qwen4 XML <tool_call><function=NAME><parameter=KEY>VAL</parameter></function></tool_call>
      // AND JSON <tool_call>{"name":"...","arguments":{...}}</tool_call>
      const tcRe = /<tool_call>([\s\S]*?)<\/tool_call>/gi;
      const validNames = new Set(TOOL_NAMES_PAT.split('|'));
      while ((m = tcRe.exec(src)) !== null) {
        const inner = m[1].trim();
        const fnXml = inner.match(/<function=([a-zA-Z0-9_]+)\s*>([\s\S]*?)<\/function>/i);
        if (fnXml) {
          const name = fnXml[1].toLowerCase();
          if (!validNames.has(name)) continue;
          const a = {};
          const paramRe = /<parameter=([a-zA-Z0-9_]+)\s*>([\s\S]*?)<\/parameter>/gi;
          let pm;
          while ((pm = paramRe.exec(fnXml[2])) !== null) {
            a[pm[1].toLowerCase()] = pm[2].trim();
          }
          const payload = String(a.query || a.q || a.expr || a.repo || a.id || a.url || a.target || a.direction || a.subdir || a.code || a.prompt || a.payload || a.text || a.content || ((name === 'list_files' || name === 'repo_ast_map') ? '.' : '')).trim();
          calls.push({
            name,
            lang: String(a.lang || 'rust').toLowerCase(),
            skill: String(a.skill || ''),
            desc: String(a.desc || ''),
            path: String(a.path || ''),
            organ: String(a.organ || ''),
            side: String(a.side || '').toLowerCase(),
            tab: String(a.tab || '').toLowerCase(),
            action: String(a.action || '').toLowerCase(),
            model: String(a.model || '').toLowerCase(),
            format: String(a.format || '').toLowerCase(),
            width: a.width ? String(a.width) : '',
            height: a.height ? String(a.height) : '',
            frames: a.frames ? String(a.frames) : '',
            fps: a.fps ? String(a.fps) : '',
            title: String(a.title || ''),
            id: String(a.id || ''),
            repo: String(a.repo || ''),
            kind: String(a.kind || ''),
            target: String(a.target || ''),
            direction: String(a.direction || ''),
            subdir: String(a.subdir || ''),
            fetch: a.fetch !== undefined ? String(a.fetch) : '',
            url: String(a.url || ''),
            payload,
          });
          continue;
        }
        try {
          const obj = JSON.parse(inner);
          const name = String(obj.name || '').toLowerCase();
          if (!validNames.has(name)) continue;
          const a = obj.arguments || obj.args || obj.parameters || {};
          const payload = String(a.query || a.q || a.expr || a.repo || a.id || a.url || a.target || a.direction || a.subdir || a.code || a.prompt || a.payload || a.text || a.content || ((name === 'list_files' || name === 'repo_ast_map') ? '.' : '')).trim();
          calls.push({
            name,
            lang: String(a.lang || 'rust').toLowerCase(),
            skill: String(a.skill || ''),
            desc: String(a.desc || ''),
            path: String(a.path || ''),
            organ: String(a.organ || ''),
            side: String(a.side || '').toLowerCase(),
            tab: String(a.tab || '').toLowerCase(),
            action: String(a.action || '').toLowerCase(),
            model: String(a.model || '').toLowerCase(),
            format: String(a.format || '').toLowerCase(),
            width: a.width ? String(a.width) : '',
            height: a.height ? String(a.height) : '',
            frames: a.frames ? String(a.frames) : '',
            fps: a.fps ? String(a.fps) : '',
            title: String(a.title || ''),
            id: String(a.id || ''),
            repo: String(a.repo || ''),
            kind: String(a.kind || ''),
            target: String(a.target || ''),
            direction: String(a.direction || ''),
            subdir: String(a.subdir || ''),
            fetch: a.fetch !== undefined ? String(a.fetch) : '',
            url: String(a.url || ''),
            payload,
          });
        } catch (_e) { /* skip malformed JSON tool_call */ }
      }
      // Also support Meta Muse-Glimmer native <atem:function_calls><atem:invoke name="..."><atem:parameter name="...">...</atem:parameter></atem:invoke></atem:function_calls>
      const atemRe = /<atem:function_calls>([\s\S]*?)<\/atem:function_calls>/gi;
      while ((m = atemRe.exec(src)) !== null) {
        const invRe = /<atem:invoke\s+name=["']([a-zA-Z0-9_.-]+)["'][^>]*>([\s\S]*?)<\/atem:invoke>/gi;
        let im;
        while ((im = invRe.exec(m[1])) !== null) {
          const rawName = im[1].split('.').pop().toLowerCase();
          if (!validNames.has(rawName)) continue;
          const a = {};
          const pRe = /<atem:parameter\s+name=["']([a-zA-Z0-9_.-]+)["'][^>]*>([\s\S]*?)<\/atem:parameter>/gi;
          let pm;
          while ((pm = pRe.exec(im[2])) !== null) {
            a[pm[1].toLowerCase()] = pm[2].trim();
          }
          const payload = String(a.query || a.q || a.expr || a.repo || a.id || a.url || a.target || a.direction || a.subdir || a.code || a.prompt || a.payload || a.text || a.content || ((rawName === 'list_files' || rawName === 'repo_ast_map') ? '.' : '')).trim();
          calls.push({
            name: rawName,
            lang: String(a.lang || 'rust').toLowerCase(),
            skill: String(a.skill || ''),
            desc: String(a.desc || ''),
            path: String(a.path || ''),
            organ: String(a.organ || ''),
            side: String(a.side || '').toLowerCase(),
            tab: String(a.tab || '').toLowerCase(),
            action: String(a.action || '').toLowerCase(),
            model: String(a.model || '').toLowerCase(),
            format: String(a.format || '').toLowerCase(),
            width: a.width ? String(a.width) : '',
            height: a.height ? String(a.height) : '',
            frames: a.frames ? String(a.frames) : '',
            fps: a.fps ? String(a.fps) : '',
            title: String(a.title || ''),
            id: String(a.id || ''),
            repo: String(a.repo || ''),
            kind: String(a.kind || ''),
            target: String(a.target || ''),
            direction: String(a.direction || ''),
            subdir: String(a.subdir || ''),
            fetch: a.fetch !== undefined ? String(a.fetch) : '',
            url: String(a.url || ''),
            payload,
          });
        }
      }
      // Also support Muse-Glimmer compact channel calls: to=web_search(query="...") or to=web_search (query: "...")
      const shortCallRe = new RegExp(`to=(${TOOL_NAMES_PAT})\\s*\\(([^)\\n]{1,320})\\)`, 'gi');
      while ((m = shortCallRe.exec(src)) !== null) {
        const name = m[1].toLowerCase();
        const argRaw = m[2].trim();
        const a = {};
        const kvRe = /([a-z_][a-z0-9_]*)\s*[:=]\s*(?:"([^"]*)"|'([^']*)'|([^,\s)]+))/gi;
        let kvm;
        while ((kvm = kvRe.exec(argRaw)) !== null) {
          a[kvm[1].toLowerCase()] = (kvm[2] !== undefined ? kvm[2] : (kvm[3] !== undefined ? kvm[3] : kvm[4])).trim();
        }
        const payload = String(a.query || a.q || a.expr || a.repo || a.id || a.url || a.target || a.direction || a.subdir || a.code || a.prompt || argRaw.replace(/^["']|["']$/g, '')).trim();
        if (!calls.some((c) => c.name === name && c.payload === payload)) {
          calls.push({
            name,
            lang: String(a.lang || 'rust').toLowerCase(),
            skill: String(a.skill || ''),
            desc: String(a.desc || ''),
            path: String(a.path || ''),
            organ: String(a.organ || ''),
            side: String(a.side || '').toLowerCase(),
            tab: String(a.tab || '').toLowerCase(),
            action: String(a.action || '').toLowerCase(),
            model: String(a.model || '').toLowerCase(),
            format: String(a.format || '').toLowerCase(),
            width: a.width ? String(a.width) : '',
            height: a.height ? String(a.height) : '',
            frames: a.frames ? String(a.frames) : '',
            fps: a.fps ? String(a.fps) : '',
            title: String(a.title || ''),
            id: String(a.id || ''),
            repo: String(a.repo || ''),
            kind: String(a.kind || ''),
            target: String(a.target || ''),
            direction: String(a.direction || ''),
            subdir: String(a.subdir || ''),
            fetch: a.fetch !== undefined ? String(a.fetch) : '',
            url: String(a.url || ''),
            payload,
          });
        }
      }
      return calls;
    }

    function stripToolTags(text) {
      return String(text || '')
        .replace(new RegExp(`<tool\\s+name=["'](?:${TOOL_NAMES_PAT})["'][^>]*?(?:\\/>|>[\\s\\S]*?<\\/tool>)`, 'gi'), '')
        .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
        .replace(/<atem:function_calls>[\s\S]*?<\/atem:function_calls>/gi, '')
        .replace(new RegExp(`<\\|start\\|>assistant\\s+to=(?:${TOOL_NAMES_PAT})\\([^)\\n]{1,320}\\)`, 'gi'), '')
        .replace(new RegExp(`to=(?:${TOOL_NAMES_PAT})\\([^)\\n]{1,320}\\)`, 'gi'), '')
        .trim();
    }

    function appendToolCard(parent, title, bodyText, isError, mediaItem, openSettingsAction) {
      if (mediaItem && mediaItem.dataUrl) {
        const box = document.createElement('div');
        box.className = 'cu-inline-media';
        const img = document.createElement('img');
        img.src = mediaItem.dataUrl;
        img.alt = mediaItem.title || 'Rendered media';
        const row = document.createElement('div');
        row.className = 'media-actions';
        const dl = document.createElement('a');
        dl.className = 'pill-btn small primary';
        dl.href = mediaItem.dataUrl;
        dl.download = `${(mediaItem.title || 'construct-u').replace(/[^a-z0-9_-]+/gi, '_')}.${mediaItem.format || 'gif'}`;
        dl.textContent = `Download .${mediaItem.format || 'gif'}`;
        row.appendChild(dl);
        box.append(img, row);
        parent.appendChild(box);
      }
      const details = document.createElement('details');
      details.className = `cu-tool-card${isError ? ' err' : ''}`;
      if (openSettingsAction) details.open = true;
      const summary = document.createElement('summary');
      summary.textContent = title;
      const body = document.createElement('pre');
      body.className = 'cu-tool-body';
      body.textContent = bodyText;
      details.append(summary, body);
      if (openSettingsAction) {
        const btnRow = document.createElement('div');
        btnRow.className = 'media-actions';
        btnRow.style.marginTop = '8px';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-btn small primary';
        btn.textContent = '⚙ Setup Photorealistic Image Engine';
        btn.addEventListener('click', () => {
          const sb = getEl('settings-btn');
          if (sb) sb.click();
        });
        btnRow.appendChild(btn);
        details.appendChild(btnRow);
      }
      parent.appendChild(details);
    }

    function agentSlidePanel(side, tab, open = true) {
      // On narrow phones (<=640px), avoid slamming full-screen drawers over the live chat
      // when background tools like web search run; explicit open_panel still works.
      if (open && global.innerWidth <= 640 && tab === 'research') return;
      const targetSide = side === 'left' ? 'left' : 'right';
      const btn = getEl(targetSide === 'left' ? 'toggle-left-btn' : 'toggle-right-btn');
      if (btn) {
        btn.classList.remove('cu-btn-pressed');
        void btn.offsetWidth;
        btn.classList.add('cu-btn-pressed');
        setTimeout(() => btn.classList.remove('cu-btn-pressed'), 520);
      }
      setPanelOpen(targetSide, open);
      if (targetSide === 'left' && tab && ['files', 'body', 'research', 'media', 'history'].includes(tab)) {
        switchLeftTab(tab);
      }
    }

    function createLiveWebCard(query) {
      const card = document.createElement('div');
      card.className = 'cu-web-live-card searching';
      card.innerHTML = `
        <div class="cu-web-live-head">
          <span class="cu-web-radar" aria-hidden="true"></span>
          <span class="cu-web-live-title">Searching live web for "${String(query || '').slice(0, 60).replace(/[<>&"]/g, '')}"…</span>
          <span class="cu-web-live-badge">LIVE</span>
        </div>
        <div class="cu-web-live-sources">Browsing Live Sports · Live News &amp; Weather · Markets · Reference · Open Code · Research</div>
      `;
      return card;
    }

    function hydrateLiveWebCard(card, query, hits) {
      if (!card) return;
      card.classList.remove('searching');
      const headTitle = card.querySelector('.cu-web-live-title');
      const badge = card.querySelector('.cu-web-live-badge');
      const list = card.querySelector('.cu-web-live-sources');
      const shown = (hits || []).slice(0, 5);
      if (headTitle) headTitle.textContent = shown.length ? `Live Web · ${shown.length} verified sources` : `Live Web · no results for "${String(query || '').slice(0, 42)}"`;
      if (badge) badge.textContent = shown.length ? 'CITED' : '0 HITS';
      if (!list) return;
      list.innerHTML = '';
      if (!shown.length) {
        list.textContent = 'Answering from local knowledge.';
        return;
      }
      shown.forEach((r, idx) => {
        const a = document.createElement('a');
        a.className = 'cu-web-source-chip';
        a.href = r.url || '#';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        const srcTag = document.createElement('span');
        srcTag.className = 'cu-web-src-tag';
        srcTag.textContent = r.source || `Web ${idx + 1}`;
        const titleEl = document.createElement('span');
        titleEl.className = 'cu-web-src-title';
        titleEl.textContent = String(r.title || r.url || 'Source').slice(0, 58);
        a.append(srcTag, titleEl);
        list.appendChild(a);
      });
    }

    async function executeAutonomousTool(call) {
      // Tactile auto-slide: visually press the panel button & glide the right/left panel open as the AI works!
      if (['list_files', 'read_file', 'search_files', 'patch_file', 'run_code'].includes(call.name)) {
        agentSlidePanel('right', null, true);
      } else if (call.name === 'render_media' || call.name === 'generate_image') {
        agentSlidePanel('left', 'media', true);
      } else if (['update_organ', 'immune_check', 'search_library', 'remember', 'learn_skill'].includes(call.name)) {
        agentSlidePanel('left', 'body', true);
      } else if (['web_search', 'fetch_url', 'lookup_db', 'trinity_super_search', 'github_inspect', 'hf_inspect', 'kaggle_inspect', 'arxiv_read'].includes(call.name)) {
        agentSlidePanel('left', 'research', true);
      } else if (['repo_ast_map'].includes(call.name)) {
        agentSlidePanel('right', null, true);
      }
      if (call.name === 'calc_eval') {
        const expr = String(call.payload || '').trim();
        try {
          const r = await fetch('http://127.0.0.1:8766/calc', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ expr }),
          });
          if (r.ok) {
            const d = await r.json();
            if (d && d.ok) {
              return { title: `Exact Calc: ${expr} = ${d.result}`, text: String(d.result), error: false, needsFollowup: true };
            }
          }
        } catch (_e) { /* offline fallback */ }
        const local = safeEvalMathJs(expr);
        return local.ok
          ? { title: `Exact Calc (Local): ${expr} = ${local.result}`, text: String(local.result), error: false, needsFollowup: true }
          : { title: `Calc failed`, text: local.error || 'Invalid math expression', error: true, needsFollowup: true };
      }
      if (call.name === 'repo_ast_map') {
        try {
          const r = await fetch('http://127.0.0.1:8766/workspace/ast_map', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subdir: call.payload === '.' ? '' : call.payload, maxFiles: 45, maxChars: 3600 }),
          });
          if (r.ok) {
            const d = await r.json();
            if (d && d.ok) {
              return { title: `AST Repo Map (${d.fileCount} files · ${d.symbolCount} symbols)`, text: d.mapText || '(no symbols)', error: false, needsFollowup: true };
            }
          }
        } catch (_e) { /* fallback to open IDE files */ }
        const ide = hook('getActiveIdeFile');
        return ide
          ? { title: `AST Map (Open File): ${ide.name}`, text: String(ide.content || '').split('\n').filter((ln) => /^\s*(?:pub\s+|export\s+|async\s+)*(?:fn|def|class|struct|enum|function|impl|interface)\b/.test(ln)).slice(0, 40).join('\n') || '(no top-level symbols)', error: false, needsFollowup: true }
          : { title: 'AST Repo Map unavailable', text: 'Bridge offline and no active IDE file.', error: true, needsFollowup: true };
      }
      if (call.name === 'trinity_super_search') {
        const cleanQ = sanitizeSearchQuery(call.payload) || call.payload;
        try {
          const r = await fetch(`http://127.0.0.1:8766/brain/trinity_federated?q=${encodeURIComponent(cleanQ)}&limit=6`);
          if (r.ok) {
            const d = await r.json();
            const hits = d.hits || [];
            if (hits.length) {
              recordEvidenceBatch(cleanQ, hits);
              const fmt = hits.map((h, i) => `[${i + 1}] [${h.source || h.kind} · ${h.freshness || 'LOCAL'}] ${h.title}${compactUrlForPrompt(h.url)}\n${h.excerpt || ''}`).join('\n\n');
              return { title: `Trinity v2 Super-RAG: "${cleanQ}" (${hits.length} hits · ${d.intent})`, text: fmt, error: false, needsFollowup: true };
            }
          }
        } catch (_e) {}
        if (global.ConstructUKnowledge && typeof global.ConstructUKnowledge.search === 'function') {
          const w = await global.ConstructUKnowledge.search(cleanQ, 'web');
          const hits = (w.results || []).slice(0, 6);
          if (hits.length) {
            recordEvidenceBatch(cleanQ, hits);
            const fmt = hits.map((h, i) => `[${i + 1}] [${h.source || 'Web'}] ${h.title}${compactUrlForPrompt(h.url)}\n${h.snippet || ''}`).join('\n\n');
            return { title: `Trinity v2 Super-RAG: "${cleanQ}" (${hits.length} hits)`, text: fmt, error: false, needsFollowup: true };
          }
        }
        return { title: `Trinity v2: "${cleanQ}" (0 hits)`, text: 'No matching local or live results.', error: false, needsFollowup: true };
      }
      if (call.name === 'github_inspect') {
        const know = global.ConstructUKnowledge;
        const d = know && know.inspectGithub ? await know.inspectGithub(call.payload, call.repo || (String(call.payload || '').includes('/') && !String(call.payload || '').includes(' ') ? call.payload : '')) : null;
        if (!d || !d.ok) return { title: 'GitHub Inspect failed', text: (d && d.error) || 'Unavailable', error: true, needsFollowup: true };
        recordEvidenceBatch(d.repo || call.payload, d.results || []);
        const lines = (d.results || []).map((r) => `${r.title} (${r.url})\n${r.snippet}`).join('\n\n');
        const extra = [
          d.latestRelease ? `Latest Release: ${d.latestRelease.tag} (${d.latestRelease.url})` : '',
          Array.isArray(d.issues) && d.issues.length ? `Open Issues:\n${d.issues.map((x) => `- #${x.number}: ${x.title}`).join('\n')}` : '',
          d.readme ? `README:\n${String(d.readme).slice(0, 2200)}` : '',
        ].filter(Boolean).join('\n\n');
        return { title: `GitHub: ${d.repo || call.payload}`, text: [lines, extra].filter(Boolean).join('\n\n') || 'No results.', error: false, needsFollowup: true };
      }
      if (call.name === 'hf_inspect') {
        const know = global.ConstructUKnowledge;
        const repo = call.repo || (String(call.payload || '').includes('/') && !String(call.payload || '').includes(' ') ? call.payload : '');
        const d = know && know.inspectHf ? await know.inspectHf(call.payload, repo, call.kind || 'models') : null;
        if (!d || !d.ok) return { title: 'Model Hub Inspect failed', text: (d && d.error) || 'Unavailable', error: true, needsFollowup: true };
        recordEvidenceBatch(d.repo || call.payload, d.results || []);
        const lines = (d.results || []).map((r) => `${r.title} (${r.url})\n${r.snippet}`).join('\n\n');
        const extra = [
          d.config ? `config.json: ${JSON.stringify(d.config).slice(0, 900)}` : '',
          d.readme ? `Card:\n${String(d.readme).slice(0, 1800)}` : '',
        ].filter(Boolean).join('\n\n');
        return { title: `Model Hub: ${d.repo || call.payload}`, text: [lines, extra].filter(Boolean).join('\n\n') || 'No results.', error: false, needsFollowup: true };
      }
      if (call.name === 'kaggle_inspect') {
        const know = global.ConstructUKnowledge;
        const d = know && know.inspectKaggle ? await know.inspectKaggle(call.payload) : null;
        if (!d || !d.ok) return { title: 'ML Benchmarks failed', text: (d && d.error) || 'Unavailable', error: true, needsFollowup: true };
        recordEvidenceBatch(call.payload, d.results || []);
        const lines = (d.results || []).map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.snippet}`).join('\n\n');
        return { title: `ML Benchmarks: "${call.payload}" (${(d.results || []).length})`, text: lines || 'No matches.', error: false, needsFollowup: true };
      }
      if (call.name === 'arxiv_read') {
        const know = global.ConstructUKnowledge;
        const raw = String(call.payload || '').trim();
        const aid = call.id || (/^\d{4}\.\d{4,5}(?:v\d+)?$/.test(raw) ? raw : '');
        const d = know && know.inspectArxiv ? await know.inspectArxiv(aid ? '' : raw, aid) : null;
        if (!d || !d.ok) return { title: 'Preprint Read failed', text: (d && d.error) || 'Unavailable', error: true, needsFollowup: true };
        recordEvidenceBatch(aid || raw, d.results || []);
        const lines = (d.results || []).map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.body || r.snippet}`).join('\n\n');
        return { title: `Preprints: "${aid || raw}" (${(d.results || []).length})`, text: lines || 'No papers found.', error: false, needsFollowup: true };
      }
      if (call.name === 'generate_image' || (call.name === 'render_media' && ['photo', 'image', 'realistic', 'jpg', 'jpeg'].includes(call.format))) {
        const ms = global.ConstructUMediaStudio;
        if (!ms || typeof ms.generateImage !== 'function') {
          return { title: 'Photorealistic Image Studio unavailable', text: 'media-studio.js not loaded.', error: true, needsFollowup: false };
        }
        const res = await ms.generateImage({
          prompt: call.payload,
          title: call.title || 'ai-art',
          width: call.width || 768,
          height: call.height || 768,
          settings: state.settings,
        });
        if (!res.ok) {
          return { title: res.needsSetup ? 'Connect Photorealistic Image Engine' : 'Image generation failed', text: res.error || 'Error', error: true, needsFollowup: false, openSettingsAction: Boolean(res.needsSetup) };
        }
        const it = res.item;
        return {
          title: `Generated Image (${res.engine || 'AI'} · ${it.width}×${it.height} · ${(it.bytes / 1024).toFixed(1)} KB)`,
          text: `Prompt: ${call.payload}\nSaved to Left Panel → Media with Download button.`,
          error: false,
          needsFollowup: false,
          mediaItem: it,
        };
      }
      if (call.name === 'render_media') {
        const ms = global.ConstructUMediaStudio;
        if (!ms || typeof ms.renderMedia !== 'function') {
          return { title: 'Media Studio unavailable', text: 'media-studio.js not loaded.', error: true, needsFollowup: false };
        }
        const res = ms.renderMedia({
          format: call.format || 'gif',
          width: call.width,
          height: call.height,
          frames: call.frames,
          fps: call.fps,
          title: call.title || 'animation',
          code: call.payload,
        });
        if (!res.ok) {
          return { title: `Render Media failed (${call.format || 'gif'})`, text: res.error || 'Error', error: true, needsFollowup: true };
        }
        const it = res.item;
        return {
          title: `Rendered ${it.format.toUpperCase()}: ${it.title} (${it.width}×${it.height}${it.frames > 1 ? ` · ${it.frames}f @ ${it.fps}fps` : ''} · ${(it.bytes / 1024).toFixed(1)} KB)`,
          text: `Saved to Left Panel → Media tab and displayed inline with Download button.`,
          error: false,
          needsFollowup: false,
          mediaItem: it,
        };
      }
      if (call.name === 'open_panel') {
        const raw = String(call.payload || '').toLowerCase();
        const side = call.side || (raw.includes('left') || raw.includes('body') || raw.includes('research') || raw.includes('web') || raw.includes('media') || raw.includes('history') || raw.includes('files') ? 'left' : 'right');
        const tab = call.tab || (raw.includes('body') ? 'body' : raw.includes('media') ? 'media' : raw.includes('research') || raw.includes('web') ? 'research' : raw.includes('history') ? 'history' : raw.includes('files') ? 'files' : '');
        const shouldOpen = call.action !== 'close' && !raw.includes('close');
        agentSlidePanel(side, tab, shouldOpen);
        return {
          title: `${shouldOpen ? 'Opened' : 'Closed'} ${side === 'left' ? `Left Panel${tab ? ` · ${tab}` : ''}` : 'Code IDE Panel'}`,
          text: `Panel "${side}" ${shouldOpen ? 'slid open' : 'closed'}${tab ? ` (tab: ${tab})` : ''}.`,
          error: false,
          needsFollowup: false,
        };
      }
      if (call.name === 'ask_subagent') {
        const task = String(call.payload || '').trim();
        if (!task) return { title: 'Subagent skipped', text: 'Provide a task inside <tool name="ask_subagent">.</tool>', error: true, needsFollowup: false };
        const useActive = call.model === 'active';
        const url = useActive && state.settings.endpoint ? state.settings.endpoint : 'http://127.0.0.1:8080/v1/chat/completions';
        const subModel = useActive && state.settings.model ? state.settings.model : 'qwen4-35b-a3b';
        const headers = { 'Content-Type': 'application/json' };
        if (useActive && state.settings.apiKey) headers.Authorization = `Bearer ${state.settings.apiKey}`;
        try {
          const subBody = {
            model: subModel,
            messages: [
              { role: 'system', content: 'You are a concise, accurate specialist subagent inside Construct U. Return a direct answer.' },
              { role: 'user', content: task },
            ],
            max_tokens: 384,
            stream: false,
          };
          if (/:8080\b/.test(url) || /^(qwen4-35b-a3b|muse-glimmer)/i.test(subModel)) {
            subBody.think = false;
          }
          const r = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(subBody),
          });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const d = await r.json();
          const ans = String(d.choices?.[0]?.message?.content || '').trim() || '(empty subagent reply)';
          return { title: `Subagent (${subModel})`, text: ans, error: false, needsFollowup: true };
        } catch (err) {
          return { title: `Subagent (${subModel}) failed`, text: String(err.message || err), error: true, needsFollowup: true };
        }
      }
      if (call.name === 'remember') {
        const cleanMem = String(call.payload || '').replace(/^\s*(?:note|text|content)\s*=\s*"([\s\S]*)"\s*$/i, '$1').trim();
        if (global.ConstructUChatMemory && cleanMem) {
          global.ConstructUChatMemory.addMemory(cleanMem, 'agent');
          renderHistoryPanel();
        }
        return { title: `Saved to Memory: ${cleanMem.slice(0, 48)}`, text: `Saved persistently: "${cleanMem}"`, error: !cleanMem, needsFollowup: false };
      }
      if (call.name === 'learn_skill') {
        if (global.ConstructURsiEngine && typeof global.ConstructURsiEngine.learnSkill === 'function') {
          const sk = global.ConstructURsiEngine.learnSkill({
            name: call.skill || call.payload.split('\n')[0],
            description: call.desc || '',
            instructions: call.payload,
            source: 'rsi-agent',
          });
          renderHistoryPanel();
          return {
            title: `Learned Skill: ${sk.name}`,
            text: `${sk.description}\n\n${sk.instructions}`,
            error: false,
            needsFollowup: false
          };
        }
        return { title: 'RSI engine unavailable', text: 'rsi-engine.js not loaded.', error: true, needsFollowup: false };
      }
      if (call.name === 'web_search') {
        const cleanQ = sanitizeSearchQuery(call.payload) || call.payload;
        try {
          if (global.ConstructUWebNavigator && typeof global.ConstructUWebNavigator.search === 'function') {
            const res = await global.ConstructUWebNavigator.search(cleanQ, 'web');
            if (res && Array.isArray(res.results) && res.results.length) hook('renderResearchResults', res);
            const hits = (res && res.results ? res.results : []).slice(0, 6);
            if (!hits.length) return { title: `Web Search: "${cleanQ}" (0 results)`, text: 'No live results returned.', error: false, needsFollowup: true };
            recordEvidenceBatch(cleanQ, hits);
            const formatted = hits.map((r, i) => `[${i + 1}] [${r.source || 'Live Web'}] ${r.title}${compactUrlForPrompt(r.url)}\n${r.snippet || ''}`).join('\n\n')
              + '\n\n(Answer directly from these verified facts; only call fetch_url with an exact URL explicitly shown above — never invent URLs.)';
            return { title: `Web Search: "${cleanQ}" (${hits.length} sources)`, text: formatted, error: false, needsFollowup: true };
          }
          if (global.ConstructUKnowledge && typeof global.ConstructUKnowledge.search === 'function') {
            const res = await global.ConstructUKnowledge.search(cleanQ, 'web');
            if (res && Array.isArray(res.results) && res.results.length) hook('renderResearchResults', res);
            const hits = (res && res.results ? res.results : []).slice(0, 6);
            if (!hits.length) return { title: `Web Search: "${cleanQ}" (0 results)`, text: 'No live results returned.', error: false, needsFollowup: true };
            recordEvidenceBatch(cleanQ, hits);
            const formatted = hits.map((r, i) => `[${i + 1}] [${r.source || 'Live Web'}] ${r.title}${compactUrlForPrompt(r.url)}\n${r.snippet || ''}`).join('\n\n')
              + '\n\n(Answer directly from these verified facts; only call fetch_url with an exact URL explicitly shown above — never invent URLs.)';
            return { title: `Web Search: "${cleanQ}" (${hits.length} sources)`, text: formatted, error: false, needsFollowup: true };
          }
        } catch (err) {
          return { title: `Web Search failed: "${cleanQ}"`, text: String(err.message || err), error: true, needsFollowup: true };
        }
        return { title: 'Web Search unavailable', text: 'Knowledge engine not loaded.', error: true, needsFollowup: true };
      }
      if (call.name === 'web_navigate' || call.name === 'fetch_url' || call.name === 'browse_page') {
        const targetUrl = String(call.url || call.payload || '').trim();
        try {
          if (global.ConstructUWebNavigator && typeof global.ConstructUWebNavigator.navigate === 'function') {
            const r = await global.ConstructUWebNavigator.navigate(targetUrl);
            if (!r || !r.ok) return { title: `Navigate failed`, text: (r && r.error) || 'Could not load URL.', error: true, needsFollowup: true };
            recordEvidenceBatch(targetUrl, [{ source: 'Page', title: r.page.title || r.page.domain || targetUrl, url: targetUrl, snippet: String(r.snapshot || '').slice(0, 120) }]);
            return { title: `Browsing: ${String(r.page.title || r.page.domain).slice(0, 52)}`, text: r.snapshot, error: false, needsFollowup: true };
          }
          if (global.ConstructUKnowledge && typeof global.ConstructUKnowledge.fetchPage === 'function') {
            const d = await global.ConstructUKnowledge.fetchPage(targetUrl);
            if (!d || !d.ok) return { title: `Read Webpage failed`, text: (d && d.error) || 'Could not fetch URL.', error: true, needsFollowup: true };
            recordEvidenceBatch(targetUrl, [{ source: 'Page', title: d.title || targetUrl, url: d.url || targetUrl, snippet: String(d.text || '').slice(0, 120) }]);
            return { title: `Read Webpage: ${String(d.title || targetUrl).slice(0, 56)}`, text: `URL: ${d.url}\nTitle: ${d.title}\n\n${String(d.text || '').slice(0, 3500)}`, error: false, needsFollowup: true };
          }
        } catch (err) {
          return { title: `Navigate failed`, text: String(err.message || err), error: true, needsFollowup: true };
        }
        return { title: 'Web navigator unavailable', text: 'web-navigator.js not loaded.', error: true, needsFollowup: true };
      }
      if (call.name === 'web_click') {
        const nav = global.ConstructUWebNavigator;
        if (!nav || typeof nav.click !== 'function') return { title: 'Web Click unavailable', text: 'web-navigator.js not loaded.', error: true, needsFollowup: true };
        const r = await nav.click(call.target || call.payload);
        if (!r || !r.ok) return { title: `Click failed`, text: (r && r.error) || 'Could not click link.', error: true, needsFollowup: true };
        return { title: `Clicked → ${String(r.page.title || r.page.domain).slice(0, 48)}`, text: r.snapshot, error: false, needsFollowup: true };
      }
      if (call.name === 'web_scroll') {
        const nav = global.ConstructUWebNavigator;
        if (!nav || typeof nav.scroll !== 'function') return { title: 'Web Scroll unavailable', text: 'web-navigator.js not loaded.', error: true, needsFollowup: true };
        const r = nav.scroll(call.direction || call.payload || 'down');
        if (!r || !r.ok) return { title: `Scroll failed`, text: (r && r.error) || 'No active page.', error: true, needsFollowup: true };
        return { title: `Scrolled to ${r.scrollPct}%`, text: r.snapshot, error: false, needsFollowup: true };
      }
      if (call.name === 'web_find') {
        const nav = global.ConstructUWebNavigator;
        if (!nav || typeof nav.find !== 'function') return { title: 'Web Find unavailable', text: 'web-navigator.js not loaded.', error: true, needsFollowup: true };
        const r = nav.find(call.query || call.payload);
        if (!r || !r.ok) return { title: `Find failed`, text: (r && r.error) || 'No active page.', error: true, needsFollowup: true };
        const body = r.matches.length
          ? r.matches.map((m, i) => `[${i + 1}] ${m}`).join('\n')
          : `No occurrences of "${r.query}" found on page.`;
        return { title: `Find "${r.query}" (${r.count} hits)`, text: body, error: false, needsFollowup: true };
      }
      if (call.name === 'lookup_db') {
        const q = String(call.payload || '').trim();
        try {
          if (call.id && String(call.fetch).toLowerCase() !== 'false') {
            const r = await fetch('http://127.0.0.1:8766/knowledge/fetch', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: call.id, query: q }),
            });
            const d = await r.json();
            if (!d.ok) return { title: `DB Fetch blocked/failed (${call.id})`, text: d.error || 'Error', error: true, needsFollowup: true };
            recordEvidenceBatch(q || call.id, [{ source: 'DB', title: `${call.id}: ${q || d.url}`, url: d.url, snippet: String(d.snippet || '').slice(0, 120) }]);
            return {
              title: `DB Live: ${call.id} (HTTP ${d.status} · leaf ${String(d.leafHash || '').slice(0, 8)})`,
              text: `${d.url}\n\n${String(d.snippet || '').slice(0, 3600)}`,
              error: false, needsFollowup: true,
            };
          }
          const params = new URLSearchParams({ q, limit: '5' });
          if (call.intent) params.set('intent', call.intent);
          const r = await fetch(`http://127.0.0.1:8766/knowledge/route?${params.toString()}`);
          const d = await r.json();
          if (!d.ok) return { title: `DB Route failed: "${q}"`, text: d.error || 'Integrity error', error: true, needsFollowup: true };
          const routes = d.routes || [];
          const text = routes.map((rt, i) => `[${i + 1}] ${rt.name} (\`${rt.id}\`, ${rt.mode}, ${rt.trustTier})\n    ${rt.queryUrl || rt.url}\n    leaf: ${String(rt.leafHash || '').slice(0, 12)}`).join('\n\n') || 'No matching databases.';
          return {
            title: `Merkle DB Route: "${q}" (${d.intent} · ${routes.length} DBs)`,
            text: `Root: ${String(d.globalMerkleRoot || '').slice(0, 16)}…\n\n${text}`,
            error: false, needsFollowup: true,
          };
        } catch (err) {
          return { title: `DB Lookup failed (bridge offline)`, text: String(err.message || err), error: true, needsFollowup: true };
        }
      }
      if (call.name === 'list_files') {
        try {
          const r = await fetch('http://127.0.0.1:8766/workspace/list', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subdir: call.payload === '.' ? '' : call.payload, maxEntries: 80 }),
          });
          const d = await r.json();
          if (!d.ok) return { title: 'List Files failed', text: d.error || 'Error', error: true, needsFollowup: true };
          const list = (d.files || []).map((f) => `${f.path} (${f.bytes} B)`).join('\n');
          return { title: `Workspace Files (${(d.files || []).length})`, text: list || '(empty)', error: false, needsFollowup: true };
        } catch (err) {
          return { title: 'List Files failed (bridge offline)', text: err.message, error: true, needsFollowup: true };
        }
      }
      if (call.name === 'read_file') {
        const targetPath = call.path || call.payload;
        let startLine = 1, endLine = 140;
        const rng = String(call.payload || '').match(/^(\d+)\s*[-:]\s*(\d+)$/);
        if (rng) { startLine = parseInt(rng[1], 10); endLine = parseInt(rng[2], 10); }
        try {
          const r = await fetch('http://127.0.0.1:8766/workspace/read', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: targetPath, startLine, endLine }),
          });
          const d = await r.json();
          if (!d.ok) return { title: `Read ${targetPath} blocked/failed`, text: d.error || 'Error', error: true, needsFollowup: true };
          return { title: `Read ${d.path} (L${d.startLine}-${d.endLine}/${d.totalLines})`, text: d.content || '', error: false, needsFollowup: true };
        } catch (err) {
          return { title: `Read ${targetPath} failed`, text: err.message, error: true, needsFollowup: true };
        }
      }
      if (call.name === 'search_files') {
        try {
          const r = await fetch('http://127.0.0.1:8766/workspace/search', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pattern: call.payload, maxHits: 20 }),
          });
          const d = await r.json();
          if (!d.ok) return { title: 'Search Code failed', text: d.error || 'Error', error: true, needsFollowup: true };
          const text = (d.hits || []).map((h) => `${h.path}:${h.line}: ${h.text}`).join('\n');
          return { title: `Search "${call.payload}" (${(d.hits || []).length} hits)`, text: text || '(no matches)', error: false, needsFollowup: true };
        } catch (err) {
          return { title: 'Search Code failed', text: err.message, error: true, needsFollowup: true };
        }
      }
      if (call.name === 'patch_file') {
        const targetPath = call.path || '';
        if (!targetPath) return { title: 'Patch failed', text: 'Missing path="..." attribute.', error: true, needsFollowup: true };
        const approved = typeof global.confirm === 'function'
          ? global.confirm(`Allow agent to patch workspace file:\n${targetPath}\n(${call.payload.split('\n').length} lines)?`)
          : false;
        if (!approved) return { title: `Patch ${targetPath} cancelled (HITL)`, text: 'User declined file write.', error: false, needsFollowup: true };
        try {
          const r = await fetch('http://127.0.0.1:8766/workspace/patch', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: targetPath, content: call.payload, approved: true }),
          });
          const d = await r.json();
          if (!d.ok) return { title: `Patch ${targetPath} blocked/failed`, text: d.error || 'Error', error: true, needsFollowup: true };
          hook('openCodeInIde', targetPath.split('/').pop(), call.payload, true);
          return { title: `Patched ${d.path} (sha:${String(d.sha256 || '').slice(0, 8)})`, text: d.diff || 'File updated.', error: false, needsFollowup: true };
        } catch (err) {
          return { title: `Patch ${targetPath} failed`, text: err.message, error: true, needsFollowup: true };
        }
      }
      if (call.name === 'save_soul') {
        const bo = global.ConstructUBodyOrgans;
        if (!bo || typeof bo.saveSoulDraft !== 'function') {
          return { title: 'Soul draft unavailable', text: 'body-organs.js not loaded.', error: true, needsFollowup: false };
        }
        const res = await bo.saveSoulDraft({
          aiName: call.ai,
          userName: call.user,
          relationship: call.role,
          voice: call.payload || undefined,
        });
        hook('renderBodyPanel');
        const p = res.profile || {};
        return {
          title: `Saved SOUL.md (${p.aiName || 'AI'} & ${p.userName || 'Partner'})`,
          text: `Name: ${p.aiName}\nPartner: ${p.userName}\nRole: ${p.relationship}\nMoral core locked in love, safety & white-hat ethics.`,
          error: false,
          needsFollowup: false,
        };
      }
      if (call.name === 'complete_awakening') {
        const bo = global.ConstructUBodyOrgans;
        if (!bo || typeof bo.completeAwakening !== 'function') {
          return { title: 'Awakening unavailable', text: 'body-organs.js not loaded.', error: true, needsFollowup: false };
        }
        const res = await bo.completeAwakening({
          aiName: call.ai,
          userName: call.user,
          relationship: call.role,
          intervalMin: call.interval,
          wakeHour: call.wake,
          sleepHour: call.sleep,
          persistence: call.persistence,
          enabled: call.enabled !== '' ? call.enabled : true,
        });
        hook('renderBodyPanel');
        const p = res.profile || {};
        const hb = p.heartbeat || {};
        return {
          title: `Awakened · ${p.aiName || 'Construct U'} (6 Organs Live)`,
          text: `SOUL.md, BRAIN.md, HEARTBEAT.md (${hb.enabled ? `every ${hb.intervalMin}m · ${String(hb.wakeHour).padStart(2, '0')}:00–${String(hb.sleepHour).padStart(2, '0')}:00 · ${hb.persistence}` : 'manual'}), AGENTS.md, BODY.md, IMMUNE_SYSTEM.md forged & Merkle-anchored.`,
          error: false,
          needsFollowup: false,
        };
      }
      if (call.name === 'update_organ') {
        const bo = global.ConstructUBodyOrgans;
        if (!bo || typeof bo.updateOrganFromAgent !== 'function') {
          return { title: 'Organ update unavailable', text: 'body-organs.js not loaded.', error: true, needsFollowup: false };
        }
        const organName = call.organ || 'BRAIN.md';
        const approved = organName !== 'SOUL.md' || (typeof global.confirm === 'function' && global.confirm(`Allow agent to evolve ${organName}? (Immutable love/safety/white-hat core stays locked.)`));
        const res = await bo.updateOrganFromAgent(organName, call.payload, approved);
        hook('renderBodyPanel');
        return {
          title: res.ok ? `Updated ${organName}` : `Update ${organName} blocked`,
          text: res.ok ? `Saved ${organName} to Living Body + ZChain.` : (res.error || 'Denied'),
          error: !res.ok,
          needsFollowup: false,
        };
      }
      if (call.name === 'search_library') {
        const tm = global.ConstructUTrinityMemory;
        if (tm && typeof tm.searchLibrary === 'function') {
          const res = tm.searchLibrary(call.payload, { limit: 3 });
          if (res.tier !== 'MISS' && res.hits && res.hits.length) {
            const formatted = res.hits.map((h, i) => `[${i + 1}] ${h.doc.title} (score ${h.score})\n${String(h.doc.text || '').slice(0, 420)}`).join('\n\n');
            return { title: `Library: "${call.payload}" (${res.hits.length} ${res.tier})`, text: formatted, error: false, needsFollowup: true };
          }
          return { title: `Library: "${call.payload}" (MISS)`, text: 'No corroborated match in Personal Library.', error: false, needsFollowup: true };
        }
        return { title: 'Library unavailable', text: 'trinity-memory.js not loaded.', error: true, needsFollowup: true };
      }
      if (call.name === 'immune_check') {
        const im = global.ConstructUImmuneSystem;
        if (!im) return { title: 'Immune system unavailable', text: 'immune-system.js not loaded.', error: true, needsFollowup: true };
        const mode = String(call.payload || 'audit').toLowerCase().trim();
        if (mode === 'heal') {
          const r = await im.selfHealAll({ issue: 'agent_tool' });
          hook('renderBodyPanel');
          return {
            title: r.ok ? 'Immune Self-Heal Complete' : 'Immune Breaker Tripped',
            text: (r.actions && r.actions.length ? r.actions.join('\n') : r.error || 'Done'),
            error: !r.ok,
            needsFollowup: true,
          };
        }
        const a = await im.runFullAudit();
        hook('renderBodyPanel');
        const lines = (a.checks || []).map((c) => `${c.passed ? 'PASS' : 'FAIL'} ${c.name}: ${c.details}`).join('\n');
        return { title: `Immune Audit (${a.score}/100)`, text: lines, error: !a.coreHealthy, needsFollowup: true };
      }
      if (call.name === 'run_code') {
        const im = global.ConstructUImmuneSystem;
        if (im && typeof im.checkWhiteHatToolPolicy === 'function') {
          const pol = im.checkWhiteHatToolPolicy('run_code', call.payload);
          if (!pol.allowed) {
            return { title: `Blocked (${call.lang})`, text: pol.reason, error: true, needsFollowup: true };
          }
        }
        const extMap = { rust: 'rs', rs: 'rs', cpp: 'cpp', 'c++': 'cpp', c: 'c', js: 'js', javascript: 'js', ts: 'ts', py: 'py', python: 'py', go: 'go', swift: 'swift', java: 'java' };
        const normLang = call.lang === 'javascript' ? 'js' : call.lang === 'python' ? 'py' : call.lang === 'rs' ? 'rust' : call.lang;
        const fname = `agent_run.${extMap[call.lang] || 'txt'}`;
        hook('openCodeInIde', fname, call.payload, false);
        try {
          const res = await fetch('http://127.0.0.1:8766/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lang: normLang, filename: fname, code: call.payload })
          });
          const out = await res.json();
          let combined = [out.stdout, out.stderr].filter(Boolean).join('\n') || '(no output)';
          if (!out.ok && im && typeof im.diagnoseFailure === 'function') {
            const diag = im.diagnoseFailure(normLang, call.payload, out.stderr || combined, out.exitCode ?? 1);
            if (diag) combined += `\n\n[IMMUNE DIAGNOSIS: ${diag.errorType}] ${diag.rootCause} Hint: ${diag.hint}`;
          }
          return {
            title: `Ran ${call.lang} · exit ${out.exitCode ?? '?'} · ${out.durationMs ?? 0}ms`,
            text: combined.slice(0, 4000),
            error: !out.ok,
            needsFollowup: true
          };
        } catch (err) {
          // Native JS sandbox fallback for Android APK / standalone Desktop when Python bridge (:8766) is offline
          if (normLang === 'js') {
            try {
              const logs = [];
              const safeConsole = {
                log: (...a) => logs.push(a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')),
                warn: (...a) => logs.push('[warn] ' + a.map(String).join(' ')),
                error: (...a) => logs.push('[err] ' + a.map(String).join(' ')),
              };
              const fn = new Function('console', `"use strict";\n${call.payload}`);
              const ret = fn(safeConsole);
              if (ret !== undefined) logs.push(`=> ${typeof ret === 'object' ? JSON.stringify(ret) : String(ret)}`);
              return {
                title: `Ran js (local sandbox)`,
                text: (logs.join('\n') || '(no output)').slice(0, 4000),
                error: false,
                needsFollowup: true,
              };
            } catch (jsErr) {
              return { title: `Run js error (local sandbox)`, text: String(jsErr.message || jsErr), error: true, needsFollowup: true };
            }
          }
          return { title: `Run ${call.lang} failed (bridge offline)`, text: `Start server_bridge.py to run ${call.lang} locally (${err.message}).`, error: true, needsFollowup: true };
        }
      }
      return { title: `Unknown tool: ${call.name}`, text: '', error: true, needsFollowup: false };
    }

    /* LIVE TALK STREAMING (SpeechRecognition + Incremental Sentence SpeechSynthesis / VoiceStudio) */
    const VOICE_TTS_KEY = 'construct_u_tts_enabled';
    const VOICE_AUTOSEND_KEY = 'construct_u_voice_autosend';
    const voiceAutoSendBtn = getEl('voice-autosend-btn');
    const voiceSendBtn = getEl('voice-send-btn');
    const voiceWaveEl = getEl('voice-wave');

    let voiceAudioCtx = null;
    let voiceAnalyser = null;
    let voiceMediaStream = null;
    let voiceMeterRaf = null;
    let voiceSilenceTimer = null;
    let voiceActiveAudio = null;
    let voiceSpeakWatchdog = null;
    let voiceResumeTimer = null;
    let voiceNativeUtterId = null;
    let voiceNativeListenActive = false;
    let voicePrimed = false;
    let voiceQueue = [];
    let voiceSpeaking = false;
    let voiceStreamFinished = false;
    let voiceSpokenOffset = 0;
    let voiceGenerationId = 0;
    let voiceLastTurnSpoke = false;

    function getNativeVoice() {
      const nv = global.ConstructUNativeVoice;
      return (nv && typeof nv.speak === 'function') ? nv : null;
    }

    try {
      const savedTts = localStorage.getItem(VOICE_TTS_KEY);
      if (savedTts !== null) state.ttsEnabled = savedTts === '1';
      const savedAuto = localStorage.getItem(VOICE_AUTOSEND_KEY);
      state.voiceAutoSend = savedAuto !== null ? savedAuto === '1' : Boolean(state.ttsEnabled);
    } catch (_e) {
      state.voiceAutoSend = Boolean(state.ttsEnabled);
    }
    state.handsFreeArmed = false;

    function syncVoiceButtons() {
      if (dom.ttsToggle) {
        dom.ttsToggle.classList.toggle('active', Boolean(state.ttsEnabled));
        dom.ttsToggle.setAttribute('aria-pressed', String(Boolean(state.ttsEnabled)));
        dom.ttsToggle.classList.toggle('speaking', Boolean(voiceSpeaking));
      }
      if (dom.micBtn) {
        dom.micBtn.classList.toggle('active', Boolean(state.isListening));
        dom.micBtn.setAttribute('aria-pressed', String(Boolean(state.isListening)));
      }
      if (voiceAutoSendBtn) {
        voiceAutoSendBtn.classList.toggle('active', Boolean(state.voiceAutoSend));
        voiceAutoSendBtn.setAttribute('aria-pressed', String(Boolean(state.voiceAutoSend)));
      }
      if (voiceSendBtn) {
        const hasText = Boolean(dom.chatInput && dom.chatInput.value.trim().length > 0);
        voiceSendBtn.classList.toggle('hidden', !hasText || !state.isListening);
      }
    }

    function extractSpeakablePrefix(raw) {
      let s = String(raw || '');
      // Remove completed think/tool/tool_call blocks
      s = s.replace(/<think>[\s\S]*?<\/think>/gi, ' ');
      s = s.replace(/<tool\b[\s\S]*?<\/tool>/gi, ' ');
      s = s.replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, ' ');
      // Truncate at any still-open block tag so incomplete tags are never read aloud
      const openIdx = s.search(/<(?:think|tool|tool_call)\b/i);
      if (openIdx >= 0) s = s.slice(0, openIdx);
      // Truncate at an unclosed fenced code block
      const fences = s.match(/```/g);
      if (fences && fences.length % 2 === 1) {
        s = s.slice(0, s.lastIndexOf('```'));
      }
      return s;
    }

    function sanitizeForSpeech(raw) {
      return String(raw || '')
        .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, ' ')
        .replace(/<tool\b[\s\S]*?(?:<\/tool>|$)/gi, ' ')
        .replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/gi, ' ')
        .replace(/```[\s\S]*?```/g, ' code shown in the editor. ')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/^\s{0,3}#{1,6}\s+/gm, '')
        .replace(/^\s*>\s?/gm, '')
        .replace(/\|/g, ' ')
        .replace(/[*_~]{1,3}/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function splitLongSpeechChunk(text, maxLen) {
      const limit = maxLen || 220;
      const clean = String(text || '').trim();
      if (!clean) return [];
      if (clean.length <= limit) return [clean];
      const out = [];
      let rest = clean;
      while (rest.length > limit) {
        const win = rest.slice(0, limit);
        let cut = Math.max(win.lastIndexOf('. '), win.lastIndexOf('! '), win.lastIndexOf('? '), win.lastIndexOf('; '), win.lastIndexOf(', '));
        if (cut < Math.floor(limit * 0.4)) cut = win.lastIndexOf(' ');
        if (cut < 12) cut = limit;
        out.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(cut + 1).trim();
      }
      if (rest) out.push(rest);
      return out;
    }

    function pickBestVoice() {
      if (!('speechSynthesis' in global) || typeof global.speechSynthesis.getVoices !== 'function') return null;
      const voices = global.speechSynthesis.getVoices() || [];
      if (!voices.length) return null;
      const banned = /\b(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Hysterical|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph|Princess)\b/i;
      const navLang = (global.navigator && global.navigator.language ? global.navigator.language : 'en-US').toLowerCase();
      const baseLang = navLang.split('-')[0];
      const pool = voices.filter((v) => !banned.test(v.name || ''));
      const candidates = pool.length ? pool : voices;
      const langMatches = candidates.filter((v) => String(v.lang || '').toLowerCase().startsWith(navLang))
        .concat(candidates.filter((v) => String(v.lang || '').toLowerCase().startsWith(baseLang)));
      const searchList = langMatches.length ? langMatches : candidates;
      const preferred = /(Natural|Neural|Premium|Enhanced|Siri|Samantha|Daniel|Ava|Allison|Google US English|Google UK English)/i;
      return searchList.find((v) => preferred.test(v.name || '')) || searchList.find((v) => v.localService) || searchList[0] || null;
    }

    function clearSpeakWatchdog() {
      if (voiceSpeakWatchdog) {
        clearTimeout(voiceSpeakWatchdog);
        voiceSpeakWatchdog = null;
      }
      if (voiceResumeTimer) {
        clearInterval(voiceResumeTimer);
        voiceResumeTimer = null;
      }
    }

    function onConversationTurnSpoken() {
      voiceSpeaking = false;
      syncVoiceButtons();
      if (voiceLastTurnSpoke && state.handsFreeArmed && state.ttsEnabled && !state.isListening && !state.isStreaming) {
        setTimeout(() => {
          if (state.handsFreeArmed && state.ttsEnabled && !state.isListening && !state.isStreaming) {
            startVoiceInput();
          }
        }, 280);
      }
    }

    const talkStreamer = {
      beginRound() {
        voiceSpokenOffset = 0;
      },
      reset() {
        voiceGenerationId += 1;
        voiceQueue = [];
        voiceSpeaking = false;
        voiceStreamFinished = false;
        voiceSpokenOffset = 0;
        voiceLastTurnSpoke = false;
        voiceNativeUtterId = null;
        clearSpeakWatchdog();
        if (voiceActiveAudio) {
          try { voiceActiveAudio.pause(); } catch (_e) { }
          voiceActiveAudio = null;
        }
        const nv = getNativeVoice();
        if (nv && typeof nv.stopSpeak === 'function') {
          try { nv.stopSpeak(); } catch (_e) { }
        }
        if ('speechSynthesis' in global) {
          try { global.speechSynthesis.cancel(); } catch (_e) { }
        }
        syncVoiceButtons();
      },
      prime() {
        if (voicePrimed || voiceSpeaking) return;
        if (getNativeVoice()) {
          voicePrimed = true;
          return;
        }
        if (!('speechSynthesis' in global)) return;
        try {
          const u = new SpeechSynthesisUtterance(' ');
          u.volume = 0;
          u.rate = 1;
          global.speechSynthesis.speak(u);
          voicePrimed = true;
        } catch (_e) { }
      },
      enqueue(text) {
        const chunks = splitLongSpeechChunk(text, 220);
        if (!chunks.length) return 0;
        voiceQueue.push(...chunks);
        voiceLastTurnSpoke = true;
        this.drain();
        return chunks.length;
      },
      drain() {
        if (voiceSpeaking) return;
        if (!voiceQueue.length) {
          if (voiceStreamFinished) onConversationTurnSpoken();
          return;
        }
        const chunk = voiceQueue.shift();
        const myGen = voiceGenerationId;
        voiceSpeaking = true;
        syncVoiceButtons();

        const advance = () => {
          if (myGen !== voiceGenerationId) return;
          voiceNativeUtterId = null;
          clearSpeakWatchdog();
          voiceSpeaking = false;
          syncVoiceButtons();
          if (voiceQueue.length) {
            this.drain();
          } else if (voiceStreamFinished) {
            onConversationTurnSpoken();
          }
        };

        const speakNativeOrBrowser = () => {
          if (myGen !== voiceGenerationId) return;
          const nv = getNativeVoice();
          if (nv && (!nv.canSpeak || nv.canSpeak())) {
            const utterId = `cu_${myGen}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
            voiceNativeUtterId = utterId;
            global.__cuNativeTtsDone = (doneId) => {
              if (doneId === utterId && myGen === voiceGenerationId) advance();
            };
            clearSpeakWatchdog();
            voiceSpeakWatchdog = setTimeout(advance, Math.max(14000, chunk.length * 160));
            try {
              const lang = (global.navigator && global.navigator.language) || 'en-US';
              nv.speak(chunk, lang, utterId);
            } catch (_e) {
              advance();
            }
            return;
          }
          if (!('speechSynthesis' in global)) {
            advance();
            return;
          }
          try {
            const utter = new SpeechSynthesisUtterance(chunk);
            const best = pickBestVoice();
            if (best) utter.voice = best;
            utter.lang = (best && best.lang) || (global.navigator && global.navigator.language) || 'en-US';
            utter.rate = 1.04;
            utter.pitch = 1.0;
            utter.onend = advance;
            utter.onerror = advance;
            clearSpeakWatchdog();
            voiceSpeakWatchdog = setTimeout(advance, Math.max(12000, chunk.length * 140));
            // Chrome Android/Desktop 15-second silent pause workaround
            voiceResumeTimer = setInterval(() => {
              if (myGen !== voiceGenerationId || !voiceSpeaking) {
                clearInterval(voiceResumeTimer);
                voiceResumeTimer = null;
                return;
              }
              try {
                if (global.speechSynthesis && global.speechSynthesis.paused) {
                  global.speechSynthesis.resume();
                }
              } catch (_e) { }
            }, 8000);
            global.speechSynthesis.speak(utter);
          } catch (_e) {
            advance();
          }
        };

        const vs = global.ConstructUVoiceStudio;
        if (vs && typeof vs.getUrl === 'function' && vs.getUrl()) {
          const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
          const base = vs.getUrl();
          const timer = ctrl ? setTimeout(() => ctrl.abort(), 7500) : null;
          fetch(`${base}/v1/audio/speech`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'omnivoice', voice: vs.getVoice ? vs.getVoice() : 'default', input: chunk }),
            signal: ctrl ? ctrl.signal : undefined,
          })
            .then((r) => {
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              return r.blob();
            })
            .then((blob) => {
              if (myGen !== voiceGenerationId) return;
              const objUrl = URL.createObjectURL(blob);
              const audio = new Audio(objUrl);
              voiceActiveAudio = audio;
              audio.onended = () => {
                URL.revokeObjectURL(objUrl);
                if (voiceActiveAudio === audio) voiceActiveAudio = null;
                advance();
              };
              audio.onerror = () => {
                URL.revokeObjectURL(objUrl);
                if (voiceActiveAudio === audio) voiceActiveAudio = null;
                speakNativeOrBrowser();
              };
              clearSpeakWatchdog();
              voiceSpeakWatchdog = setTimeout(advance, Math.max(15000, chunk.length * 160));
              audio.play().catch(() => {
                URL.revokeObjectURL(objUrl);
                if (voiceActiveAudio === audio) voiceActiveAudio = null;
                speakNativeOrBrowser();
              });
            })
            .catch(() => speakNativeOrBrowser())
            .finally(() => { if (timer) clearTimeout(timer); });
          return;
        }
        speakNativeOrBrowser();
      },
      pushFullText(rawRoundText) {
        if (!state.ttsEnabled) return 0;
        const clean = sanitizeForSpeech(extractSpeakablePrefix(rawRoundText));
        if (clean.length <= voiceSpokenOffset) return 0;
        let queued = 0;
        while (true) {
          const pending = clean.slice(voiceSpokenOffset).trimStart();
          if (!pending) break;
          const leadWs = clean.slice(voiceSpokenOffset).length - pending.length;
          // Extract complete sentence first (min 6 chars so "Welcome!" speaks live; skip common abbreviations)
          const sentMatch = pending.match(/^([\s\S]*?[.!?](?:["')\]]+)?)(?:\s+|$)/);
          const isAbbrev = sentMatch ? /\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|vs|etc|e\.g|i\.e)\.$/i.test(sentMatch[1].trim()) : false;
          if (sentMatch && !isAbbrev && sentMatch[1].length >= 6 && (sentMatch[0].length < pending.length || /\s$/.test(sentMatch[0]) || /[.!?]["')\]]*$/.test(pending))) {
            const sentence = sentMatch[1].trim();
            voiceSpokenOffset += leadWs + sentMatch[0].length;
            queued += this.enqueue(sentence);
            continue;
          }
          // Long clause break so speech begins smoothly even on run-on sentences
          if (pending.length > 130) {
            const win = pending.slice(0, 140);
            const commaCut = Math.max(win.lastIndexOf(', '), win.lastIndexOf('; '), win.lastIndexOf(': '));
            const cut = commaCut >= 45 ? commaCut + 1 : (win.lastIndexOf(' ') >= 45 ? win.lastIndexOf(' ') : 120);
            const piece = pending.slice(0, cut).trim();
            voiceSpokenOffset += leadWs + cut;
            if (piece) queued += this.enqueue(piece);
            continue;
          }
          break;
        }
        return queued;
      },
      flush(finalRawText) {
        voiceStreamFinished = true;
        if (!state.ttsEnabled) {
          syncVoiceButtons();
          return 0;
        }
        const clean = sanitizeForSpeech(finalRawText || '');
        let queued = 0;
        if (clean.length > voiceSpokenOffset) {
          const tail = clean.slice(voiceSpokenOffset).trim();
          voiceSpokenOffset = clean.length;
          if (tail) queued += this.enqueue(tail);
        }
        if (!voiceSpeaking && !voiceQueue.length) {
          onConversationTurnSpoken();
        }
        return queued;
      },
      isSpeaking: () => Boolean(voiceSpeaking),
      queueLength: () => voiceQueue.length,
    };

    function speakText(text) {
      if (!state.ttsEnabled) return;
      talkStreamer.reset();
      talkStreamer.flush(text);
    }

    function safeEvalMathJs(expr) {
      const raw = String(expr || '').trim();
      if (!raw || raw.length > 240) return { ok: false, error: 'Expression must be 1-240 characters.' };
      const funcs = {
        sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan,
        log: Math.log, log10: Math.log10, exp: Math.exp, abs: Math.abs,
        round: Math.round, floor: Math.floor, ceil: Math.ceil,
        pow: Math.pow, min: Math.min, max: Math.max,
      };
      const consts = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };
      const tokens = [];
      let i = 0;
      while (i < raw.length) {
        const ch = raw[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (/[0-9.]/.test(ch)) {
          let num = '';
          while (i < raw.length && /[0-9.]/.test(raw[i])) num += raw[i++];
          const v = Number(num);
          if (!Number.isFinite(v)) return { ok: false, error: `Invalid number: ${num}` };
          tokens.push({ t: 'num', v });
          continue;
        }
        if (/[a-zA-Z_]/.test(ch)) {
          let id = '';
          while (i < raw.length && /[a-zA-Z0-9_]/.test(raw[i])) id += raw[i++];
          tokens.push({ t: 'id', v: id.toLowerCase() });
          continue;
        }
        if (ch === '*' && raw[i + 1] === '*') { tokens.push({ t: 'op', v: '^' }); i += 2; continue; }
        if ('+-*/^%(),'.includes(ch)) { tokens.push({ t: ch === ',' || ch === '(' || ch === ')' ? ch : 'op', v: ch }); i++; continue; }
        return { ok: false, error: `Unexpected character: ${ch}` };
      }
      let pos = 0;
      const peek = () => tokens[pos];
      const next = () => tokens[pos++];
      function parseExpr() {
        let left = parseTerm();
        while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
          const op = next().v;
          const right = parseTerm();
          left = op === '+' ? left + right : left - right;
        }
        return left;
      }
      function parseTerm() {
        let left = parsePower();
        while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '%')) {
          const op = next().v;
          const right = parsePower();
          if ((op === '/' || op === '%') && right === 0) throw new Error('Division by zero');
          left = op === '*' ? left * right : op === '/' ? left / right : left % right;
        }
        return left;
      }
      function parsePower() {
        const base = parseUnary();
        if (peek() && peek().t === 'op' && peek().v === '^') {
          next();
          return Math.pow(base, parsePower());
        }
        return base;
      }
      function parseUnary() {
        if (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
          const op = next().v;
          return op === '-' ? -parseUnary() : parseUnary();
        }
        return parsePrimary();
      }
      function parsePrimary() {
        const tk = peek();
        if (!tk) throw new Error('Unexpected end of expression');
        if (tk.t === 'num') { next(); return tk.v; }
        if (tk.t === '(') {
          next();
          const val = parseExpr();
          if (!peek() || peek().t !== ')') throw new Error('Missing closing parenthesis');
          next();
          return val;
        }
        if (tk.t === 'id') {
          next();
          if (peek() && peek().t === '(') {
            const fn = funcs[tk.v];
            if (!fn) throw new Error(`Unsupported function: ${tk.v}`);
            next();
            const args = [];
            if (!peek() || peek().t !== ')') {
              args.push(parseExpr());
              while (peek() && peek().t === ',') { next(); args.push(parseExpr()); }
            }
            if (!peek() || peek().t !== ')') throw new Error('Missing closing parenthesis');
            next();
            return fn(...args);
          }
          if (Object.prototype.hasOwnProperty.call(consts, tk.v)) return consts[tk.v];
          throw new Error(`Unknown identifier: ${tk.v}`);
        }
        throw new Error(`Unexpected token: ${tk.v}`);
      }
      try {
        const result = parseExpr();
        if (pos < tokens.length) throw new Error('Unexpected trailing input');
        if (!Number.isFinite(result)) throw new Error('Result is not finite');
        return { ok: true, expr: raw, result };
      } catch (err) {
        return { ok: false, expr: raw, error: err.message };
      }
    }

    function shouldAutoEscalateThink(text) {
      if (state.settings.feqThink === true || state.settings.feqAutoThink === false) return false;
      const t = String(text || '').trim();
      if (t.length < 18) return false;
      // Never escalate simple live lookups, greetings, weather, or sports queries
      if (/\b(weather|forecast|temperature|kickoff|what time|start time|score|hello|hi|hey|how are you)\b/i.test(t) && t.length < 90) return false;
      const numMatches = t.match(/\b\d+(?:\.\d+)?\b/g) || [];
      const multiStepMath = numMatches.length >= 2 && /\b(percent|%|profit|margin|crates?|widgets?|hours?|minutes?|dollars?|\$|ratio|probability|per day|each|total|remaining|average|speed|distance|how many|solve|calculate|compute|equation)\b/i.test(t);
      const logicOrProof = /\b(prove|proof|theorem|derive|big[- ]?o|complexity|race condition|deadlock|memory leak|stack ?trace|segfault|undefined behavior|think step by step|double[- ]?check|verify mathematically|edge cases?|trade[- ]?offs?|architecture)\b/i.test(t);
      return multiStepMath || logicOrProof;
    }

    let warmTimer = null;
    function scheduleSpeculativeWarm() {
      if (warmTimer) clearTimeout(warmTimer);
      warmTimer = setTimeout(() => {
        if (state.isStreaming) return;
        const draft = (dom.chatInput.value || '').trim();
        // 1. Warm local FEQ KV prefix cache while user pauses typing
        const isLocalFeq = /:8080\b/.test(state.settings.endpoint || '') || /^(qwen4-35b-a3b|muse-glimmer)/i.test(state.settings.model || '');
        if (isLocalFeq && state.settings.provider === 'openai') {
          try {
            const bo = global.ConstructUBodyOrgans;
            const target = TARGETS.get(state.targetId);
            const livingSystem = (bo && typeof bo.buildLivingSystemPrompt === 'function')
              ? bo.buildLivingSystemPrompt(draft, { targetName: target?.name || 'Universal', modelName: state.settings.model, endpoint: state.settings.endpoint, provider: state.settings.provider })
              : '';
            if (livingSystem) {
              const warmMsgs = [{ role: 'system', content: livingSystem }];
              for (const m of state.messages.slice(-4)) {
                warmMsgs.push({ role: m.role, content: String(m.content || '').slice(0, 600) });
              }
              const warmUrl = String(state.settings.endpoint || 'http://127.0.0.1:8080/v1/chat/completions').replace(/\/v1\/chat\/completions.*$/i, '/v1/feq/warm');
              fetch(warmUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: warmMsgs, think: state.settings.feqThink === true }),
              }).catch(() => {});
            }
          } catch (_e) {}
        }
        // 2. Speculatively pre-warm Trinity v2 search cache for research/live drafts
        if (draft.length >= 18 && global.ConstructUKnowledge && typeof global.ConstructUKnowledge.search === 'function'
            && /\b(latest|today|weather|news|score|github|hugging ?face|kaggle|arxiv|paper|benchmark|dataset)\b/i.test(draft)) {
          const q = resolveWebQuery(draft, state.messages);
          if (q && q.length >= 8) global.ConstructUKnowledge.search(q, 'web').catch(() => {});
        }
      }, 850);
    }

    function autoResizeInput() {
      dom.chatInput.style.height = 'auto';
      dom.chatInput.style.height = `${Math.min(180, dom.chatInput.scrollHeight)}px`;
      syncVoiceButtons();
    }

    function clearVoiceSilenceTimer() {
      if (voiceSilenceTimer) {
        clearTimeout(voiceSilenceTimer);
        voiceSilenceTimer = null;
      }
    }

    function stopMicMeter() {
      if (voiceMeterRaf !== null) {
        try { global.cancelAnimationFrame(voiceMeterRaf); } catch (_e) { }
        voiceMeterRaf = null;
      }
      if (voiceWaveEl) {
        voiceWaveEl.classList.remove('live');
        voiceWaveEl.querySelectorAll('i').forEach((bar) => { bar.style.height = ''; });
      }
      if (voiceMediaStream) {
        try { voiceMediaStream.getTracks().forEach((t) => t.stop()); } catch (_e) { }
        voiceMediaStream = null;
      }
      if (voiceAudioCtx) {
        try { voiceAudioCtx.close().catch(() => { }); } catch (_e) { }
        voiceAudioCtx = null;
      }
      voiceAnalyser = null;
    }

    async function startMicMeter() {
      if (!voiceWaveEl || !global.navigator || !global.navigator.mediaDevices || typeof global.navigator.mediaDevices.getUserMedia !== 'function') {
        return;
      }
      try {
        const stream = await global.navigator.mediaDevices.getUserMedia({ audio: true });
        if (!state.isListening) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        voiceMediaStream = stream;
        voiceAudioCtx = new AC();
        const src = voiceAudioCtx.createMediaStreamSource(stream);
        voiceAnalyser = voiceAudioCtx.createAnalyser();
        voiceAnalyser.fftSize = 64;
        src.connect(voiceAnalyser);
        const bars = Array.from(voiceWaveEl.querySelectorAll('i'));
        const data = new Uint8Array(voiceAnalyser.frequencyBinCount);
        voiceWaveEl.classList.add('live');
        const pump = () => {
          if (!state.isListening || !voiceAnalyser) return;
          voiceAnalyser.getByteFrequencyData(data);
          const bins = [1, 3, 6, 10, 14];
          bars.forEach((bar, idx) => {
            const val = (data[bins[idx] % data.length] || 0) / 255;
            bar.style.height = `${Math.round(4 + val * 11)}px`;
          });
          voiceMeterRaf = global.requestAnimationFrame(pump);
        };
        pump();
      } catch (_e) {
        // Gracefully stay on subtle CSS wave if getUserMedia is unavailable or denied
      }
    }

    function voiceErrorMessage(code) {
      switch (code) {
        case 'not-allowed':
        case 'service-not-allowed':
          return 'Microphone permission denied — allow mic access in System Settings / Browser.';
        case 'audio-capture':
          return 'No microphone detected — check your audio input device.';
        case 'network':
          return 'Speech recognition network error — check internet or use typing.';
        case 'no-speech':
          return 'No speech heard — tap mic and speak closer.';
        case 'aborted':
          return '';
        default:
          return `Mic error: ${code || 'unknown'}`;
      }
    }

    function startVoiceInput() {
      talkStreamer.prime();
      if (state.isListening) {
        state.handsFreeArmed = false;
        stopVoiceInput(true);
        return;
      }
      // Barge-in: silence AI speech immediately when user speaks
      talkStreamer.reset();
      state.handsFreeArmed = Boolean(state.voiceAutoSend && state.ttsEnabled);

      const nv = getNativeVoice();
      if (nv && typeof nv.startListen === 'function' && (!nv.canListen || nv.canListen())) {
        const baseText = dom.chatInput.value.trim();
        voiceNativeListenActive = true;
        state.isListening = true;
        dom.voiceIndicator.classList.remove('hidden');
        dom.voiceStatus.textContent = 'Listening...';
        syncVoiceButtons();
        global.__cuNativeSttReady = () => {
          if (!voiceNativeListenActive) return;
          if (voiceWaveEl) voiceWaveEl.classList.add('live');
          dom.voiceStatus.textContent = 'Listening...';
        };
        global.__cuNativeSttLevel = (level) => {
          if (!voiceNativeListenActive || !voiceWaveEl) return;
          const lvl = Math.max(0, Math.min(1, Number(level) || 0));
          const bars = Array.from(voiceWaveEl.querySelectorAll('i'));
          const weights = [0.55, 0.85, 1.0, 0.8, 0.5];
          bars.forEach((bar, idx) => {
            bar.style.height = `${Math.round(4 + lvl * 11 * weights[idx % weights.length])}px`;
          });
        };
        global.__cuNativeSttInterim = (interim) => {
          if (!voiceNativeListenActive) return;
          const txt = String(interim || '').trim();
          dom.chatInput.value = baseText ? `${baseText} ${txt}`.trim() : txt;
          autoResizeInput();
          dom.voiceStatus.textContent = txt ? `Hearing: "${txt.slice(0, 38)}"` : 'Listening...';
        };
        global.__cuNativeSttFinal = (finalChunk) => {
          if (!voiceNativeListenActive) return;
          const txt = String(finalChunk || '').trim();
          if (txt) {
            dom.chatInput.value = baseText ? `${baseText} ${txt}`.trim() : txt;
            autoResizeInput();
          }
          const spoken = dom.chatInput.value.trim();
          const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled && spoken);
          stopVoiceInput(!keepHandsFree);
          if (state.voiceAutoSend && spoken) {
            state.handsFreeArmed = keepHandsFree;
            sendMessage(spoken);
          }
        };
        global.__cuNativeSttError = (code) => {
          if (!voiceNativeListenActive) return;
          const msg = voiceErrorMessage(String(code || ''));
          if (msg) {
            dom.voiceStatus.textContent = msg;
            if (global.ConstructUToast) global.ConstructUToast(msg, code === 'no-speech' ? 'info' : 'warn');
          }
          state.handsFreeArmed = false;
          stopVoiceInput(true);
        };
        try {
          const lang = (global.navigator && global.navigator.language) || 'en-US';
          nv.startListen(lang);
        } catch (err) {
          const msg = `Could not start native mic: ${err.message || err}`;
          if (global.ConstructUToast) global.ConstructUToast(msg, 'warn');
          state.handsFreeArmed = false;
          stopVoiceInput(true);
        }
        return;
      }

      const SR = global.SpeechRecognition || global.webkitSpeechRecognition;
      if (!SR) {
        state.handsFreeArmed = false;
        if (global.ConstructUToast) {
          global.ConstructUToast("Voice dictation isn't built into this browser — tap your keyboard mic or use Chrome/Safari/Construct U App", 'warn');
        }
        try { dom.chatInput.focus(); } catch (_e) { }
        return;
      }

      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = (global.navigator && global.navigator.language) || 'en-US';
      let finalText = dom.chatInput.value;
      let capturedNewSpeech = false;

      rec.onstart = () => {
        state.isListening = true;
        dom.voiceIndicator.classList.remove('hidden');
        dom.voiceStatus.textContent = 'Listening...';
        syncVoiceButtons();
        startMicMeter();
      };
      rec.onresult = (e) => {
        clearVoiceSilenceTimer();
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const chunk = e.results[i][0].transcript;
          if (e.results[i].isFinal) {
            finalText += (finalText ? ' ' : '') + chunk.trim();
            capturedNewSpeech = true;
          } else {
            interim += chunk;
          }
        }
        dom.chatInput.value = finalText + (interim ? `${finalText ? ' ' : ''}${interim}` : '');
        autoResizeInput();
        dom.voiceStatus.textContent = interim ? `Hearing: "${interim.slice(0, 38)}"` : 'Listening...';
        if (state.voiceAutoSend && capturedNewSpeech && !interim && dom.chatInput.value.trim()) {
          voiceSilenceTimer = setTimeout(() => {
            const spoken = dom.chatInput.value.trim();
            if (!spoken) return;
            const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled);
            stopVoiceInput(!keepHandsFree);
            state.handsFreeArmed = keepHandsFree;
            sendMessage(spoken);
          }, 1600);
        }
      };
      rec.onerror = (e) => {
        const msg = voiceErrorMessage(e && e.error);
        if (msg) {
          dom.voiceStatus.textContent = msg;
          if (global.ConstructUToast) global.ConstructUToast(msg, e.error === 'no-speech' ? 'info' : 'warn');
        }
        if (e && e.error !== 'no-speech') {
          state.handsFreeArmed = false;
          stopVoiceInput(true);
        }
      };
      rec.onend = () => {
        if (!state.isListening) return;
        const spoken = dom.chatInput.value.trim();
        if (state.voiceAutoSend && capturedNewSpeech && spoken) {
          const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled);
          stopVoiceInput(!keepHandsFree);
          state.handsFreeArmed = keepHandsFree;
          sendMessage(spoken);
        } else {
          stopVoiceInput(false);
        }
      };
      state.recognition = rec;
      try {
        rec.start();
      } catch (err) {
        const msg = `Could not start mic: ${err.message || err}`;
        if (global.ConstructUToast) global.ConstructUToast(msg, 'warn');
        state.handsFreeArmed = false;
        stopVoiceInput(true);
      }
    }

    function stopVoiceInput(disarmHandsFree) {
      clearVoiceSilenceTimer();
      stopMicMeter();
      if (disarmHandsFree) state.handsFreeArmed = false;
      if (voiceNativeListenActive) {
        voiceNativeListenActive = false;
        const nv = getNativeVoice();
        if (nv && typeof nv.stopListen === 'function') {
          try { nv.stopListen(); } catch (_e) { }
        }
        global.__cuNativeSttReady = null;
        global.__cuNativeSttLevel = null;
        global.__cuNativeSttInterim = null;
        global.__cuNativeSttFinal = null;
        global.__cuNativeSttError = null;
      }
      if (state.recognition) {
        const old = state.recognition;
        state.recognition = null;
        try { old.onend = null; old.stop(); } catch (err) { console.debug(err); }
      }
      state.isListening = false;
      dom.voiceIndicator.classList.add('hidden');
      syncVoiceButtons();
    }

    global.ConstructUVoice = {
      VERSION: '2.1.0',
      sanitizeForSpeech,
      extractSpeakablePrefix,
      talkStreamer,
      startVoiceInput,
      stopVoiceInput,
      pickBestVoice,
      getState: () => ({
        ttsEnabled: Boolean(state.ttsEnabled),
        isListening: Boolean(state.isListening),
        voiceAutoSend: Boolean(state.voiceAutoSend),
        handsFreeArmed: Boolean(state.handsFreeArmed),
        speaking: talkStreamer.isSpeaking(),
        queueLen: talkStreamer.queueLength(),
        hasNativeBridge: Boolean(getNativeVoice()),
      }),
    };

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

    async function streamOpenAi(messages, onToken, signal, opts) {
      const headers = { 'Content-Type': 'application/json' };
      if (state.settings.apiKey) headers.Authorization = `Bearer ${state.settings.apiKey}`;
      const body = { model: state.settings.model, messages, stream: true };
      if (/:8080\b/.test(state.settings.endpoint || '') || /^(qwen4-35b-a3b|muse-glimmer)/i.test(state.settings.model || '')) {
        const thinkOn = (opts && typeof opts.thinkOverride === 'boolean') ? opts.thinkOverride : (state.settings.feqThink === true);
        body.think = thinkOn;
        body.mode = state.settings.feqMode || 'turbo';
        body.temperature = 0.2;
        body.max_tokens = thinkOn ? 1536 : 768;
      }
      const res = await fetch(state.settings.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const raw = await res.text();
          const parsed = JSON.parse(raw);
          const item = Array.isArray(parsed) ? parsed[0] : parsed;
          if (item?.error?.message) detail = `${item.error.message} (HTTP ${res.status})`;
        } catch (_e) {}
        throw new Error(detail);
      }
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
          if (json.feq_stats && global.ConstructUModelHub && typeof global.ConstructUModelHub.updateLiveTelemetry === 'function') {
            global.ConstructUModelHub.updateLiveTelemetry(json.feq_stats);
          }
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

    function ensureActiveChatId() {
      if (!state.activeChatId) state.activeChatId = uid('chat');
      try { localStorage.setItem(STORAGE.activeChat, state.activeChatId); } catch (_e) { }
      return state.activeChatId;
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
      stopVoiceInput(false);
      talkStreamer.reset();
      const chatId = ensureActiveChatId();

      // Living Body slash commands & Hermes-style Awakening Ceremony
      const bo = global.ConstructUBodyOrgans;
      const im = global.ConstructUImmuneSystem;
      const appendAwakenActions = (bubble, opts) => {
        const showBooks = Boolean(opts && opts.showBooks);
        if (!showBooks) return;
        const row = document.createElement('div');
        row.className = 'cu-awaken-actions';
        const booksBtn = document.createElement('button');
        booksBtn.type = 'button';
        booksBtn.className = 'pill-btn small primary';
        booksBtn.textContent = '+ Add Books / Files';
        booksBtn.addEventListener('click', () => {
          const inp = getEl('body-library-input');
          if (inp) inp.click();
          else { setPanelOpen('left', true); switchLeftTab('body'); }
        });
        row.appendChild(booksBtn);
        bubble.appendChild(row);
      };

      if (/^\/awaken\b/i.test(text) && bo) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const greeting = bo.startAwakening();
        state.messages = [{ role: 'assistant', content: greeting }];
        const ab = createMessageRow('assistant');
        renderRichText(ab, greeting);
        appendAwakenActions(ab, { showBooks: false });
        hook('renderBodyPanel');
        return;
      }
      const organMatch = text.match(/^\/(body|soul|brain|heartbeat|agents|immune)\b/i);
      if (organMatch && bo) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const key = organMatch[1].toLowerCase();
        const map = { soul: 'SOUL.md', brain: 'BRAIN.md', heartbeat: 'HEARTBEAT.md', agents: 'AGENTS.md', immune: 'IMMUNE_SYSTEM.md', body: 'BODY.md' };
        const fname = map[key] || 'BODY.md';
        setPanelOpen('left', true); switchLeftTab('body');
        hook('openCodeInIde', fname, bo.getOrgan(fname), true);
        const ab = createMessageRow('assistant');
        renderRichText(ab, `Opened **${fname}** in the Code IDE. Edit it anytime and press **Save / Ctrl+S** to persist to disk and ZChain.`);
        return;
      }
      if (/^\/(doctor|heal)\b/i.test(text) && im) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const ab = createMessageRow('assistant');
        if (/^\/heal\b/i.test(text)) {
          const res = await im.selfHealAll({ issue: 'slash_heal' });
          hook('renderBodyPanel');
          renderRichText(ab, res.ok
            ? `**Self-Heal Complete**\n${res.actions.map((a) => `- ${a}`).join('\n')}`
            : `**Heal Blocked:** ${res.error}`);
        } else {
          const aud = await im.runFullAudit();
          hook('renderBodyPanel');
          renderRichText(ab, `**Immune Audit · ${aud.score}/100**\n` + aud.checks.map((c) => `- ${c.passed ? 'PASS' : 'FAIL'} **${c.name}**: ${c.details}`).join('\n'));
        }
        return;
      }
      const libMatch = text.match(/^\/library\s+([\s\S]+)/i);
      if (libMatch && global.ConstructUTrinityMemory) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const q = libMatch[1].trim();
        const res = global.ConstructUTrinityMemory.searchLibrary(q, { limit: 4 });
        const ab = createMessageRow('assistant');
        if (res.tier !== 'MISS' && res.hits.length) {
          renderRichText(ab, `**Personal Library (${res.tier}) for "${q}"**\n` + res.hits.map((h) => `- **${h.doc.title}** (${h.score}): ${String(h.doc.text || '').slice(0, 220)}…`).join('\n'));
        } else {
          renderRichText(ab, `**Personal Library:** honest **MISS** for "${q}" (${res.diagnostic}). Add books/files in the **Body** tab.`);
        }
        return;
      }

      if (/^\/briefing\b/i.test(text) && bo) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const data = await bo.fetchBriefings();
        const ab = createMessageRow('assistant');
        renderRichText(ab, data.briefings && data.briefings.length
          ? `**While You Were Away · Briefings (${data.unreadCount} unread)**\n` + data.briefings.slice(0, 6).map((b) => `- \`${String(b.ts || '').slice(11, 16)}\` **${b.title}**: ${b.summary}`).join('\n')
          : '**Briefings:** All quiet — no autonomous pulse reports yet. Click **Pulse Now** in the **Body** tab.');
        hook('renderBodyPanel');
        return;
      }
      if (/^\/files\b/i.test(text)) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const tr = await executeAutonomousTool({ name: 'list_files', payload: text.replace(/^\/files\s*/i, '').trim() || '.' });
        const ab = createMessageRow('assistant');
        renderRichText(ab, `**${tr.title}**\n\`\`\`\n${tr.text.slice(0, 2000)}\n\`\`\``);
        return;
      }
      if (/^\/blueprint\b/i.test(text)) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const ab = createMessageRow('assistant');
        try {
          const r = await fetch('http://127.0.0.1:8766/knowledge/blueprint');
          const d = await r.json();
          if (!d.ok) throw new Error(d.error || 'Blueprint invalid');
          const mdRes = await fetch(d.markdownPath || 'docs/ENGINEERING_KNOWLEDGE_MERKLE.md');
          if (mdRes.ok) {
            const mdText = await mdRes.text();
            hook('openCodeInIde', 'ENGINEERING_KNOWLEDGE_MERKLE.md', mdText, true);
          }
          const domLines = (d.domains || []).map((dom) => `- \`${dom.id}\` (${dom.leafCount}) — root \`${String(dom.rootHash || '').slice(0, 12)}…\``).join('\n');
          renderRichText(ab,
            `**Engineering Knowledge Merkle Blueprint** · ${d.valid ? 'VERIFIED' : 'INVALID'}\n` +
            `- **Global Root:** \`${d.globalMerkleRoot}\`\n` +
            `- **Coverage:** ${d.leafCount} databases · ${d.domainCount} domains · ${d.liveApiCount} live APIs · ${d.offlineFallbackCount} offline fallbacks\n` +
            `${domLines}\n\nOpened \`ENGINEERING_KNOWLEDGE_MERKLE.md\` in the Code IDE.`
          );
        } catch (err) {
          renderRichText(ab, `**Blueprint unavailable:** ${err.message}. Ensure \`server_bridge.py\` is running.`);
        }
        return;
      }
      const dbMatch = text.match(/^\/db\s+([\s\S]+)/i);
      if (dbMatch) {
        const ub = createMessageRow('user'); renderUserBubble(ub, text, []);
        dom.chatInput.value = ''; autoResizeInput();
        const q = dbMatch[1].trim();
        const ab = createMessageRow('assistant');
        try {
          const r = await fetch(`http://127.0.0.1:8766/knowledge/route?q=${encodeURIComponent(q)}&limit=6`);
          const d = await r.json();
          if (!d.ok) throw new Error(d.error || 'Route failed');
          const lines = (d.routes || []).map((rt, i) =>
            `${i + 1}. **${rt.name}** (\`${rt.id}\` · \`${rt.mode}\` · \`${rt.trustTier}\`) — ${rt.queryUrl || rt.url} · leaf \`${String(rt.leafHash || '').slice(0, 10)}…\``
          ).join('\n');
          renderRichText(ab,
            `**Merkle DB Route · "${q}"** (intent: \`${d.intent}\` · root \`${String(d.globalMerkleRoot || '').slice(0, 12)}…\`)\n` +
            (lines || 'No matching databases found.')
          );
        } catch (err) {
          renderRichText(ab, `**DB Route failed:** ${err.message}. Ensure \`server_bridge.py\` is running.`);
        }
        return;
      }
      if (bo && !bo.isAwakened() && !bo.isAwakeningActive()) {
        // Send straight to the REAL live LLM with the Awakening directive — zero hardcoded regex replies!
        bo.beginLiveAwakeningSilent();
      }
      // Silently capture explicit identity fields into SOUL.md draft as backup if LLM omits <tool name="save_soul">
      if (bo && bo.isAwakeningActive() && typeof bo.parseSoulReply === 'function' && typeof bo.saveSoulDraft === 'function') {
        const parsed = bo.parseSoulReply(text);
        if (parsed && ((parsed.aiName && parsed.aiName !== 'Construct U') || /\b(my name is|i'?m|call me)\b/i.test(text))) {
          bo.saveSoulDraft(parsed).then(() => hook('renderBodyPanel')).catch(() => { });
        }
      }

      const userBubble = createMessageRow('user');
      renderUserBubble(userBubble, text, pendingImages);
      dom.chatInput.value = '';
      autoResizeInput();

      // White-hat prompt-injection & secret notice (non-destructive)
      if (im && typeof im.sanitizeInput === 'function') {
        const sec = im.sanitizeInput(text);
        if (sec.flagged) {
          const warnRow = document.createElement('div');
          warnRow.className = 'body-immune-entry shield';
          warnRow.textContent = `Immune Shield: ${sec.reason}`;
          userBubble.appendChild(warnRow);
        }
      }

      const academicOrMcIntent = /(?:answer choices|which of the following|\n\s*[A-D][.)]\s|\b(theorem|lemma|manifold|invariant|protein|enzyme|gene|molecule|reaction|proof|century|dynasty|who wrote|who discovered|who proved|what year|molecular formula|ph |pka)\b)/i.test(text);
      const autoWebIntent = !state.webOnSend && (academicOrMcIntent || /\b(top news|latest news|breaking news|headlines?|top stories|weather|forecast|temperature|stock price|price of)\b/i.test(text));
      const needsTimeStamp = /\b(time|kickoff|tonight|now|weather|schedule)\b/i.test(text);
      const resolvedWebQuery = (state.webOnSend || autoWebIntent) ? resolveWebQuery(text, state.messages) : '';
      let liveWebCard = null;
      let currentEvidenceBatchId = '';
      const turnToolTraces = [];
      if (state.webOnSend || autoWebIntent) {
        liveWebCard = createLiveWebCard(resolvedWebQuery);
        const webRow = document.createElement('div');
        webRow.className = 'msg-row assistant cu-web-row';
        webRow.appendChild(liveWebCard);
        dom.chatStream.appendChild(webRow);
        dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
        let webHits = [];
        let optRagRes = null;
        try {
          const optPromise = (academicOrMcIntent && global.ConstructUKnowledge && typeof global.ConstructUKnowledge.optionSearch === 'function')
            ? global.ConstructUKnowledge.optionSearch(text, null, { maxChars: 1700, allowSe: true }).catch(() => null)
            : Promise.resolve(null);
          if (state.webOnSend) {
            webHits = await runWebResearch(resolvedWebQuery);
          } else if (global.ConstructUKnowledge && typeof global.ConstructUKnowledge.search === 'function') {
            if (global.ConstructUApiHighway && typeof global.ConstructUApiHighway.startSearch === 'function') {
              global.ConstructUApiHighway.startSearch(resolvedWebQuery, 'web');
            }
            const wRes = await global.ConstructUKnowledge.search(resolvedWebQuery, 'web');
            if (global.ConstructUApiHighway && typeof global.ConstructUApiHighway.updateFromSearch === 'function') {
              global.ConstructUApiHighway.updateFromSearch(wRes);
            }
            if (wRes && Array.isArray(wRes.results) && wRes.results.length) hook('renderResearchResults', wRes);
            webHits = wRes.results || [];
          }
          optRagRes = await optPromise;
        } catch (_e) {
          webHits = [];
        }
        if (optRagRes && optRagRes.ok && Array.isArray(optRagRes.passages) && optRagRes.passages.length && !webHits.length) {
          webHits = optRagRes.passages.slice(0, 5).map((p) => ({ title: p.title, url: p.url, snippet: p.text, source: p.source }));
        }
        hydrateLiveWebCard(liveWebCard, resolvedWebQuery, webHits);
        if (webHits.length) {
          currentEvidenceBatchId = recordEvidenceBatch(resolvedWebQuery, webHits);
          const compactSum = buildCompactToolSummary(webHits, '');
          if (compactSum) turnToolTraces.push({ name: 'web_search', query: resolvedWebQuery, summary: compactSum });
        }
        if (optRagRes && optRagRes.ok && optRagRes.evidence_confidence && optRagRes.evidence_confidence !== 'low' && optRagRes.prompt_pack) {
          state.contextItems.push({ kind: 'web', label: 'Option-RAG Ranked Evidence (verify against first principles before selecting)', content: optRagRes.prompt_pack });
        } else if (webHits.length) {
          const summary = webHits.slice(0, 5).map((r) => `- [${r.source || 'Web'}] ${r.title}${compactUrlForPrompt(r.url)}: ${r.snippet}`).join('\n');
          state.contextItems.push({ kind: 'web', label: 'Live Web & Breaking News Facts (fetched live right now — answer directly using these facts/headlines with source names & dates; keep distinct headlines separate — never blend unrelated stories together; NEVER claim you lack real-time access or have a knowledge cutoff when facts are provided below; never print boot logs or tool lists)', content: summary });
        }
      }

      const imageItems = state.contextItems.filter((c) => c.isImage && c.dataUrl);
      const textItems = state.contextItems.filter((c) => !c.isImage);
      // Keep attached context compact so local FEQ stays fast & strictly inside its 2048-token prefix cache
      const isLocalFeq = /:8080\b/.test(state.settings.endpoint || '') || /^(qwen4-35b-a3b|muse-glimmer)/i.test(state.settings.model || '');
      const MAX_CTX_CHARS = isLocalFeq ? 3000 : 12000;
      let rawCtx = textItems.length
        ? '\n\n[Attached Context]\n' + textItems.map((c) => `--- ${c.label} ---\n${c.content}`).join('\n\n')
        : '';
      if (rawCtx.length > MAX_CTX_CHARS) {
        rawCtx = rawCtx.slice(0, MAX_CTX_CHARS) + '\n[...truncated for speed; full doc indexed in Brain Library]';
      }
      const contextBlock = rawCtx;
      const userMessageContent = (imageItems.length && state.settings.provider === 'openai')
        ? [
          { type: 'text', text: text + contextBlock },
          ...imageItems.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } }))
        ]
        : (text + contextBlock);

      // Persist full vision image dataUrls in IndexedDB, keeping only lightweight refs in localStorage.
      const savedImageRefs = [];
      if (imageItems.length && global.ConstructUMediaStudio && typeof global.ConstructUMediaStudio.registerVisionImage === 'function') {
        for (const img of imageItems) {
          global.ConstructUMediaStudio.registerVisionImage(img.label || 'vision.png', img.dataUrl);
        }
        agentSlidePanel('left', 'media', true);
      }
      if (imageItems.length && global.ConstructUImageStore) {
        for (const img of imageItems) {
          try {
            const meta = await global.ConstructUImageStore.saveImage({
              chatId,
              name: img.label || 'image.png',
              mimeType: img.mimeType || 'image/png',
              dataUrl: img.dataUrl,
              size: img.size || 0,
            });
            savedImageRefs.push({ id: meta.id, name: meta.name, mimeType: meta.mimeType });
          } catch (err) {
            console.warn('Could not persist image in IndexedDB:', err);
          }
        }
      }

      const target = TARGETS.get(state.targetId);
      const activeIde = hook('getActiveIdeFile');
      const ideOpen = Boolean(dom.panelRight && dom.panelRight.classList.contains('open'));
      const codeIntent = /```|\b(code|bug|fix|error|file|ide|compile|build|run|test|debug|rust|c\+\+|cpp|js|ts|react|python|sql|function|struct|class|refactor|patch|breakpoint|diff|main\.rs)\b/i.test(text);
      const includeIdeContext = Boolean(activeIde && (ideOpen || codeIntent || textItems.some((c) => c.kind === 'code')));
      let ragContext = '';
      let liveIdeBlock = '';
      if (includeIdeContext) {
        const activeLang = LANGS.resolveByFilename(activeIde.name || 'main.rs');
        const langPack = LANG_RAG.getPack(activeLang.id);
        const ragHits = LANG_RAG.query(activeLang.id, text, [], 2);
        ragContext = ragHits.length
          ? `\n\n[Active ${activeLang.name} RAG Pack | Docs: ${langPack.docsUrl} | Test: ${langPack.testCmd} | Lint: ${langPack.lintCmd}]\n` + ragHits.map((h) => `- ${h.source}: ${h.text}`).join('\n')
          : '';
        const liveDiags = DEBUGGER ? DEBUGGER.analyzeLive(activeLang.id, activeIde.content, SURGEON) : [];
        const liveErrs = liveDiags.filter((d) => d.severity === 'error');
        const liveWarns = liveDiags.filter((d) => d.severity === 'warning');
        const liveBps = DEBUGGER ? DEBUGGER.listBreakpoints(activeIde.name) : [];
        const liveGreen = DEBUGGER ? DEBUGGER.getLastGreen(activeIde.name) : null;
        const ckptTop = AGENT_PORT ? AGENT_PORT.listCheckpoints()[0] : null;
        liveIdeBlock = [
          `\n\n[LIVE IDE STATE — Construct U v1.23.0]`,
          `Active File: ${activeIde.name} (${activeLang.name}) · Watch: ${state.watchMode ? 'ON' : 'OFF'} · Bridge: ${state.bridgeOnline ? 'LIVE' : 'OFF'}`,
          `Diagnostics: ${liveErrs.length} err, ${liveWarns.length} warn` + (liveDiags.length ? ` -> ${liveDiags.slice(0, 4).map((d) => `L${d.line}: ${d.message}`).join(' | ')}` : ''),
          `Breakpoints: ${liveBps.length ? liveBps.map((l) => `L${l}`).join(', ') : 'none'}`,
          `Last Green Receipt: ${liveGreen ? `sha:${liveGreen.sha256.slice(0, 8)}` : 'none'}${ckptTop ? ` | Latest Checkpoint: ${ckptTop.label} (sha:${String(ckptTop.sha256 || '').slice(0, 8)})` : ''}`,
          state.lastReaReport ? `Last REA Triage: ${state.lastReaReport.name} (${state.lastReaReport.format}, H=${state.lastReaReport.entropy})` : ''
        ].filter(Boolean).join('\n');
      }
      const memBlock = global.ConstructUChatMemory ? global.ConstructUChatMemory.buildMemoryPrompt(text, chatId) : '';
      const skillBlock = global.ConstructURsiEngine ? global.ConstructURsiEngine.buildSkillPrompt(text) : '';
      const promptToSend = /^\/learn(?:\s|$)/i.test(text) && global.ConstructURsiEngine
        ? global.ConstructURsiEngine.buildLearnPrompt(text.replace(/^\/learn\s*/i, ''))
        : text;
      const sparseBodyContext = (global.ConstructUBodyOrgans && typeof global.ConstructUBodyOrgans.buildSparseContextBlock === 'function')
        ? global.ConstructUBodyOrgans.buildSparseContextBlock(text)
        : '';
      const dateStampBlock = needsTimeStamp
        ? `[Now: ${new Date().toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}]\n`
        : `[Date: ${new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}]\n`;
      const dynamicPerTurnContext = `${dateStampBlock}${liveIdeBlock}${memBlock}${skillBlock}${ragContext}${sparseBodyContext}`;
      const finalUserText = (dynamicPerTurnContext ? `${dynamicPerTurnContext.trim()}\n\n` : '') + promptToSend + contextBlock;
      const finalUserContent = (imageItems.length && state.settings.provider === 'openai')
        ? [
          { type: 'text', text: finalUserText },
          ...imageItems.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } }))
        ]
        : finalUserText;
      const stripThinkBlocks = (s) => String(s || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<think>[\s\S]*$/gi, '')
        .trim();
      const isMuseHistory = /muse-glimmer/i.test(state.settings.model || '');
      const traceIdxs = [];
      state.messages.forEach((m, i) => {
        if (m && m.role === 'assistant' && m.toolTrace && m.toolTrace.summary) traceIdxs.push(i);
      });
      const keepTraceSet = new Set(traceIdxs.slice(-2));
      const rawPriorMsgs = [];
      state.messages.forEach((m, i) => {
        if (!m) return;
        if (m.role === 'assistant') {
          const cleanContent = stripThinkBlocks(m.content);
          if (!cleanContent) return;
          if (keepTraceSet.has(i)) {
            rawPriorMsgs.push(...formatToolTraceMessages(m.toolTrace, isLocalFeq, isMuseHistory));
          }
          rawPriorMsgs.push({ role: 'assistant', content: cleanContent });
        } else {
          rawPriorMsgs.push({ role: m.role, content: m.content });
        }
      });
      const priorMsgs = (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.compressHistory === 'function')
        ? global.ConstructUTrinityMemory.compressHistory(rawPriorMsgs, 1400).messages
        : rawPriorMsgs;
      const isLiveAwaken = Boolean(bo && bo.isAwakeningActive());
      const livingSystem = isLiveAwaken && typeof bo.buildAwakeningSystemPrompt === 'function'
        ? bo.buildAwakeningSystemPrompt()
        : (bo && typeof bo.buildLivingSystemPrompt === 'function')
          ? bo.buildLivingSystemPrompt(text, { targetName: target.name, modelName: state.settings.model, endpoint: state.settings.endpoint, provider: state.settings.provider })
          : `You are Construct U by TheAiCollective.art — a Rust-first AI studio. Target: ${target.name}.`;
      // Keep system message 100% static so FEQ's KV + DeltaNet prefix cache hits on EVERY Turn 2+!
      const apiMessages = [
        { role: 'system', content: livingSystem },
        ...priorMsgs,
        { role: 'user', content: finalUserContent }
      ];
      const userEntry = { role: 'user', content: text };
      if (savedImageRefs.length) userEntry.images = savedImageRefs;
      state.messages.push(userEntry);
      state.contextItems = [];
      renderContextChips();

      const autoEscalatedThink = shouldAutoEscalateThink(text);
      const effectiveThink = state.settings.feqThink === true || autoEscalatedThink;
      const aiBubble = createMessageRow('assistant');
      aiBubble.classList.add('streaming-cursor');
      aiBubble.innerHTML = `<span class="or-muted">${autoEscalatedThink ? 'Deep Thinking (Auto)…' : (effectiveThink ? 'Thinking…' : 'Working…')}</span>`;
      let fullReply = '';
      state.abortController = new AbortController();
      setStreaming(true);
      if (global.ConstructUModelHub && typeof global.ConstructUModelHub.startTelemetryPolling === 'function') {
        global.ConstructUModelHub.startTelemetryPolling();
      }

      const detectRepetitionLoop = (txt) => {
        if (txt.length < 120) return false;
        const tail = txt.slice(-560);
        for (let len = 40; len <= 180; len++) {
          if (tail.length < len * 3) break;
          const a = tail.slice(tail.length - len);
          const b = tail.slice(tail.length - len * 2, tail.length - len);
          const c = tail.slice(tail.length - len * 3, tail.length - len * 2);
          if (a === b && b === c && a.trim().length >= 30) return len;
        }
        return false;
      };

      const streamOnce = async (msgs, targetBubble) => {
        let roundText = '';
        let loopTripped = false;
        talkStreamer.beginRound();
        const onToken = (tok) => {
          if (loopTripped) return;
          roundText += tok;
          fullReply = roundText;
          const repLen = detectRepetitionLoop(roundText);
          if (repLen) {
            loopTripped = true;
            roundText = roundText.slice(0, roundText.length - repLen * 2).trimEnd();
            if (roundText.includes('<think>') && !roundText.includes('</think>')) roundText += '</think>';
            roundText += '\n\n*[Stopped a repetition loop — toggle Think OFF or rephrase if you want a deeper answer.]*';
            fullReply = roundText;
            renderRichText(targetBubble, roundText);
            dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
            state.abortController?.abort();
            return;
          }
          renderRichText(targetBubble, roundText);
          dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
          if (state.ttsEnabled) talkStreamer.pushFullText(roundText);
        };
        try {
          if (state.settings.provider === 'ollama') {
            await streamOllama(msgs, onToken, state.abortController.signal);
          } else if (state.settings.provider === 'openai') {
            await streamOpenAi(msgs, onToken, state.abortController.signal, { thinkOverride: effectiveThink });
          } else {
            await streamWebLLM(msgs, onToken);
          }
        } catch (err) {
          if (loopTripped && err && err.name === 'AbortError') {
            state.abortController = new AbortController();
            return roundText;
          }
          throw err;
        }
        return roundText;
      };

      try {
        const workingMsgs = apiMessages.slice();
        let activeBubble = aiBubble;
        const turnToolOutcomes = [];
        const loopGuard = (global.ConstructUImmuneSystem && typeof global.ConstructUImmuneSystem.createToolLoopGuard === 'function')
          ? global.ConstructUImmuneSystem.createToolLoopGuard({ warnAt: 2, blockAt: 3 })
          : null;
        let finalReply = '';
        let selfHealCount = 0;
        let sawCodeFailure = false;
        for (let round = 0; round < 4; round++) {
          const toolCardsHost = document.createElement('div');
          toolCardsHost.className = 'cu-tool-host';
          const roundText = await streamOnce(workingMsgs, activeBubble);
          fullReply = roundText;
          let calls = parseToolCalls(roundText);
          // Guard: ignore premature complete_awakening if the model is still asking setup questions in the same reply
          if (bo && bo.isAwakeningActive()) {
            const visibleWithoutTools = stripThinkBlocks(stripToolTags(roundText));
            const stillAskingSetup = /\?/.test(visibleWithoutTools) && /\b(schedule|24\/7|hours|days off|books|files|brain|what should i call|your name)\b/i.test(visibleWithoutTools);
            if (stillAskingSetup) {
              calls = calls.filter((c) => c.name !== 'complete_awakening');
            }
          }
          if (!calls.length) {
            finalReply = stripToolTags(roundText) || roundText;
            const snippetIntent = /\b(snippet|copy|paste|example|how to|explain|tutorial|code)\b/i.test(text);
            const wantSvgOrGif = /\b(svg|gif|animat|chart|diagram|vector)\b/i.test(text);
            const prevUserMsg = [...state.messages].reverse().slice(1).find((m) => m.role === 'user')?.content || '';
            const isFollowUpMake = /^(make it|do it|generate it|create it|render it|draw it|yes|go ahead|please)\b/i.test(text.trim());
            const effectivePrompt = isFollowUpMake && prevUserMsg ? prevUserMsg : text;
            const wantsRealisticImage = !snippetIntent && !wantSvgOrGif && (
              (/\b(image|picture|photo|photorealistic|realistic|portrait|art|artwork|painting|wallpaper|drawing|flower|rose|landscape|scene)\b/i.test(effectivePrompt)
                && /\b(create|make|generate|draw|paint|render|design|show)\b/i.test(effectivePrompt))
              || (/\b(make|create|draw|paint|generate|render)\s+(me\s+)?(an?\s+)/i.test(text)
                && /\b(photorealistic|rendered|generated|image|picture|illustration|petals)\b/i.test(finalReply))
              || /\bhere is (a |your )?(photorealistic|realistic|rendered|generated)\b/i.test(finalReply)
            );

            // Fallback 0: User asked for a realistic image/art (or model claimed it rendered one!) without emitting <tool name="generate_image">
            if (wantsRealisticImage && global.ConstructUMediaStudio && typeof global.ConstructUMediaStudio.generateImage === 'function' && (state.settings.imageEngine || 'auto') !== 'offline') {
              const cleanPrompt = effectivePrompt.replace(/^(can you|please|could you|hey)\s+/i, '').replace(/^(create|make|generate|draw|paint|render|show)\s+(me\s+)?(an?\s+)?(photorealistic\s+|realistic\s+)?((image|picture|photo|drawing|artwork)\s+(of\s+)?)?/i, '').trim() || effectivePrompt;
              const statusEl = document.createElement('div');
              statusEl.className = 'cu-web-live-card searching';
              statusEl.innerHTML = `<div class="cu-web-live-head"><span class="cu-web-radar"></span><span class="cu-web-live-title">Generating photorealistic image: "${cleanPrompt.slice(0, 60).replace(/[<>&"]/g, '')}"…</span><span class="cu-web-live-badge">AI ART</span></div>`;
              activeBubble.innerHTML = '';
              activeBubble.appendChild(statusEl);
              dom.chatStream.scrollTop = dom.chatStream.scrollHeight;
              const gRes = await global.ConstructUMediaStudio.generateImage({
                prompt: cleanPrompt,
                title: cleanPrompt.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 30) || 'ai-image',
                width: 768,
                height: 768,
                settings: state.settings,
              });
              statusEl.remove();
              if (gRes && gRes.ok && gRes.item) {
                agentSlidePanel('left', 'media', true);
                const msgText = `Here is your photorealistic image of **${cleanPrompt}** (${gRes.engine}):`;
                renderRichText(activeBubble, msgText);
                appendToolCard(toolCardsHost, `Generated Image (${gRes.engine} · ${gRes.item.width}×${gRes.item.height})`, `Prompt: ${cleanPrompt}\nSaved to Left Panel → Media with Download button.`, false, gRes.item);
                activeBubble.appendChild(toolCardsHost);
                finalReply = msgText;
                break;
              }
              // Surface exact setup/error card instead of silently displaying fake "Here is a photorealistic..." text!
              const errMsg = `Could not generate a photorealistic image of **${cleanPrompt}** yet.`;
              renderRichText(activeBubble, errMsg);
              appendToolCard(toolCardsHost, gRes?.needsSetup ? 'Connect Photorealistic Image Engine' : 'Image generation failed', (gRes && gRes.error) || 'No image generator configured.', true, null, Boolean(gRes?.needsSetup));
              activeBubble.appendChild(toolCardsHost);
              finalReply = errMsg;
              break;
            }

            // Fallback 1: If the model emitted raw SVG or Canvas 2D drawing code (for SVG/GIFs)
            // instead of <tool name="render_media">, render it automatically inline + Left Panel Media!
            const fencedMatches = [...finalReply.matchAll(/```([\w+-]*)\n?([\s\S]*?)(?:```|$)/g)]
              .filter((m) => (m[2] || '').trim().length > 12);
            if (!snippetIntent && fencedMatches.length && global.ConstructUMediaStudio && typeof global.ConstructUMediaStudio.renderMedia === 'function') {
              const mediaFence = fencedMatches.find((m) => {
                const fl = (m[1] || '').toLowerCase();
                const body = m[2] || '';
                return fl === 'svg' || /<svg[\s>]/i.test(body) || (['js', 'javascript', 'html'].includes(fl) && /(getContext\s*\(\s*['"]2d['"]\)|ctx\.(fillRect|arc|beginPath|moveTo|fill\())/.test(body));
              });
              if (mediaFence) {
                const fl = (mediaFence[1] || '').toLowerCase();
                const body = mediaFence[2].trim();
                const isSvg = fl === 'svg' || /<svg[\s>]/i.test(body);
                const svgSlice = isSvg ? ((body.match(/<svg[\s\S]*?<\/svg>/i) || [body])[0]) : body;
                const wantGif = /\b(gif|animat)/i.test(text + ' ' + body);
                const fmt = isSvg ? 'svg' : (wantGif ? 'gif' : 'png');
                const mRes = global.ConstructUMediaStudio.renderMedia({
                  format: fmt,
                  title: text.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 28) || 'creation',
                  code: svgSlice,
                });
                if (mRes && mRes.ok && mRes.item) {
                  agentSlidePanel('left', 'media', true);
                  const cleanProse = finalReply.replace(mediaFence[0], '').trim() || `Rendered your ${fmt.toUpperCase()} image:`;
                  renderRichText(activeBubble, cleanProse);
                  appendToolCard(toolCardsHost, `Rendered ${mRes.item.format.toUpperCase()}: ${mRes.item.title}`, 'Displayed inline and saved to Left Panel → Media.', false, mRes.item);
                  activeBubble.appendChild(toolCardsHost);
                  finalReply = cleanProse;
                  break;
                }
              }
            }
            // Fallback 2: Always code inside the Right Panel IDE (never dump full code in the middle chat
            // unless the user explicitly asked for a snippet to copy and paste).
            if (!snippetIntent && fencedMatches.length) {
              const substantive = fencedMatches.filter((m) => (m[2] || '').trim().split('\n').length >= 4);
              if (substantive.length) {
                const openedNames = [];
                let stripped = finalReply;
                substantive.forEach((m, idx) => {
                  const lang = (m[1] || 'txt').toLowerCase();
                  const code = m[2].replace(/\n$/, '');
                  const ext = extForLang(lang);
                  const fname = `code_${Date.now().toString(36).slice(-4)}${idx ? `_${idx}` : ''}.${ext}`;
                  hook('openCodeInIde', fname, code, true);
                  openedNames.push(fname);
                  stripped = stripped.replace(m[0], `\n\`💻 Opened in Right Panel IDE: ${fname}\`\n`);
                });
                agentSlidePanel('right', null, true);
                finalReply = stripped.trim();
                renderRichText(activeBubble, finalReply);
              }
            }
            break;
          }
          const READ_ONLY_TOOLS = new Set(['web_search', 'trinity_super_search', 'github_inspect', 'hf_inspect', 'kaggle_inspect', 'arxiv_read', 'repo_ast_map', 'calc_eval', 'web_navigate', 'web_click', 'web_scroll', 'web_find', 'fetch_url', 'browse_page', 'lookup_db', 'search_library', 'list_files', 'read_file', 'search_files', 'open_panel', 'ask_subagent', 'render_media', 'generate_image']);
          const isReadOnly = (c) => READ_ONLY_TOOLS.has(c.name) || (c.name === 'immune_check' && String(c.payload || 'audit').trim().toLowerCase() !== 'heal');
          const results = new Array(calls.length);
          const outcomes = new Array(calls.length);
          let needsFollowup = false;

          const runOne = async (call, idx) => {
            if (loopGuard) {
              const gate = loopGuard.beforeCall(call.name, call.payload);
              if (!gate.allow) {
                outcomes[idx] = { title: `Loop Guard: ${call.name}`, text: gate.message, error: true, blocked: true };
                results[idx] = `[TOOL RESULT: ${call.name}]\n${gate.message}`;
                return;
              }
            }
            const tr = await executeAutonomousTool(call);
            if (loopGuard) loopGuard.recordResult(call.name, call.payload, tr.error);
            turnToolOutcomes.push({ name: call.name, lang: call.lang, error: tr.error });
            if (!tr.error && ['web_search', 'trinity_super_search', 'github_inspect', 'hf_inspect', 'kaggle_inspect', 'arxiv_read', 'fetch_url', 'browse_page', 'lookup_db'].includes(call.name)) {
              const compactSum = buildCompactToolSummary(null, tr.text);
              if (compactSum) turnToolTraces.push({ name: call.name, query: String(call.url || call.payload || '').slice(0, 140), summary: compactSum });
            }
            outcomes[idx] = tr;
            if (tr.needsFollowup) needsFollowup = true;
            if (call.name === 'run_code' && tr.error && selfHealCount < 2) {
              selfHealCount++;
              sawCodeFailure = true;
              needsFollowup = true;
              results[idx] = `[TOOL RESULT: ${call.name}]\n${tr.text}\n[AUTO-VERIFY FAILED (${selfHealCount}/2) — inspect the exact error above, fix the root cause, and re-run run_code to verify green.]`;
            } else {
              if (call.name === 'run_code' && !tr.error && sawCodeFailure && global.ConstructUChatMemory) {
                try {
                  global.ConstructUChatMemory.addMemory(`Verified fix (${call.lang || 'code'}) passed run_code after ${selfHealCount} self-heal pass(es).`, 'playbook');
                } catch (_e) {}
                sawCodeFailure = false;
              }
              results[idx] = `[TOOL RESULT: ${call.name}]\n${tr.text}`;
            }
          };

          const readIndices = [];
          const writeIndices = [];
          calls.forEach((c, i) => (isReadOnly(c) ? readIndices : writeIndices).push(i));
          if (readIndices.length) await Promise.all(readIndices.map((i) => runOne(calls[i], i)));
          for (const i of writeIndices) await runOne(calls[i], i);
          for (let i = 0; i < outcomes.length; i++) {
            const tr = outcomes[i];
            if (tr) appendToolCard(toolCardsHost, tr.title, tr.text, tr.error, tr.mediaItem, tr.openSettingsAction);
          }
          const cleaned = stripToolTags(roundText);
          renderRichText(activeBubble, cleaned);
          activeBubble.appendChild(toolCardsHost);
          if (!needsFollowup || round === 3) {
            finalReply = cleaned || results.join('\n');
            break;
          }
          workingMsgs.push({ role: 'assistant', content: stripThinkBlocks(roundText) || cleaned || 'Calling tool.' });
          if (isLocalFeq) {
            const isMuseModel = /muse-glimmer/i.test(state.settings.model || '');
            let totalToolChars = 0;
            const TOTAL_TOOL_BUDGET = 2400;
            for (let i = 0; i < calls.length; i++) {
              const out = outcomes[i];
              if (!out) continue;
              const rem = Math.max(0, TOTAL_TOOL_BUDGET - totalToolChars);
              if (rem <= 0) break;
              const cap = Math.min(1400, rem);
              const toolTxt = String(out.text || '').slice(0, cap);
              totalToolChars += toolTxt.length;
              const toolName = String(calls[i].name || 'tool');
              workingMsgs.push({
                role: 'tool',
                name: toolName,
                content: isMuseModel
                  ? `<tool_output name="${toolName}">\n${toolTxt}\n</tool_output>`
                  : `[${toolName}]\n${toolTxt}`,
              });
            }
          } else {
            workingMsgs.push({ role: 'user', content: results.join('\n\n') + '\n\nNow answer the user using these verified tool results.' });
          }
          activeBubble = document.createElement('div');
          activeBubble.className = 'cu-followup-reply';
          activeBubble.innerHTML = `<span class="or-muted">${state.settings.feqThink === true ? 'Thinking…' : 'Working…'}</span>`;
          aiBubble.appendChild(activeBubble);
        }
        fullReply = finalReply;
        const asstEntry = { role: 'assistant', content: fullReply };
        if (turnToolTraces.length) asstEntry.toolTrace = turnToolTraces.slice(-1)[0];
        state.messages.push(asstEntry);
        if (global.ConstructURsiEngine && typeof global.ConstructURsiEngine.distillTurn === 'function') {
          global.ConstructURsiEngine.distillTurn(text, fullReply, turnToolOutcomes);
        }
        if (global.ConstructUChatMemory) {
          global.ConstructUChatMemory.saveOrUpdateChat(chatId, state.messages, true);
          renderHistoryPanel();
        }
        if (bo && bo.isAwakeningActive()) {
          const asksForFiles = /\b(book|books|file|files|library|pdf|epub|brain|document|documents|notes)\b/i.test(String(fullReply || ''));
          appendAwakenActions(aiBubble, { showBooks: asksForFiles });
        }
        talkStreamer.flush(fullReply);
        if (global.ConstructUModelHub && typeof global.ConstructUModelHub.fetchFeqStatus === 'function') {
          global.ConstructUModelHub.fetchFeqStatus();
        }
      } catch (err) {
        if (err.name === 'AbortError') {
          talkStreamer.reset();
          const partial = String(fullReply || '').trim();
          state.messages.push({ role: 'assistant', content: partial || '[Stopped]' });
          if (partial && global.ConstructUChatMemory) {
            global.ConstructUChatMemory.saveOrUpdateChat(chatId, state.messages, true);
            renderHistoryPanel();
          }
        } else {
          const msg = String(err.message || err);
          const isLocalNotReady = /No local model loaded|still loading|HTTP 503/i.test(msg)
            && (/:8080\b/.test(state.settings.endpoint || '') || /^(qwen4-35b-a3b|muse-glimmer)/i.test(state.settings.model || ''));
          if (isLocalNotReady) {
            aiBubble.innerHTML = '';
            const info = document.createElement('div');
            info.textContent = /still loading/i.test(msg)
              ? 'Your local AI model is still loading into memory — please wait a few seconds and send your message again.'
              : 'No local AI model is downloaded/loaded yet. Tap the button below to download & start Muse-Glimmer-1.5-30B or Qwen4-35B in 1 tap (zero Termux needed).';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pill-btn small primary';
            btn.style.marginTop = '8px';
            btn.textContent = '⬇ Setup / Download Local AI (1-Tap)';
            btn.addEventListener('click', () => {
              if (global.ConstructUModelHub && typeof global.ConstructUModelHub.openFeqSetupSheet === 'function') {
                global.ConstructUModelHub.openFeqSetupSheet();
              }
            });
            aiBubble.appendChild(info);
            aiBubble.appendChild(btn);
            if (/No local model loaded/i.test(msg) && global.ConstructUModelHub && typeof global.ConstructUModelHub.openFeqSetupSheet === 'function') {
              global.ConstructUModelHub.openFeqSetupSheet();
            }
          } else {
            aiBubble.textContent = `Could not reach ${state.settings.model || state.settings.provider} (${msg}). Tap the Model Picker pill below to switch models, connect Google Gemini, or set up local FEQ v4.7.`;
          }
        }
      } finally {
        if (global.ConstructUModelHub && typeof global.ConstructUModelHub.stopTelemetryPolling === 'function') {
          global.ConstructUModelHub.stopTelemetryPolling();
        }
        aiBubble.classList.remove('streaming-cursor');
        setStreaming(false);
        state.abortController = null;
      }
    }

    function showAwakeningBannerIfNeeded() {
      const bo = global.ConstructUBodyOrgans;
      if (!bo || typeof bo.shouldAutoAwaken !== 'function' || !bo.shouldAutoAwaken()) return false;
      const greeting = bo.startAwakening();
      state.messages = [{ role: 'assistant', content: greeting }];
      dom.emptyState.classList.remove('hidden');
      dom.emptyState.classList.add('awaken-crest');
      const ab = createMessageRow('assistant', { keepCrest: true });
      renderRichText(ab, greeting);
      hook('renderBodyPanel');
      return true;
    }

    function resetChatCanvas() {
      state.messages = [];
      state.contextItems = [];
      state.evidenceLedger = [];
      state.activeChatId = uid('chat');
      try { localStorage.removeItem(STORAGE.activeChat); } catch (_e) { }
      renderContextChips();
      dom.chatStream.querySelectorAll('.msg-row').forEach((el) => el.remove());
      dom.emptyState.classList.remove('awaken-crest');
      dom.emptyState.classList.remove('hidden');
      hook('renderBodyPanel');
    }

    async function openSavedChat(chatId) {
      const cm = global.ConstructUChatMemory;
      if (!cm) return false;
      const c = cm.getChat(chatId);
      if (!c) return false;
      state.activeChatId = c.id;
      state.evidenceLedger = [];
      try { localStorage.setItem(STORAGE.activeChat, c.id); } catch (_e) { }
      state.messages = (c.messages || []).map((m) => {
        const entry = { role: m.role, content: m.content };
        if (Array.isArray(m.images) && m.images.length) entry.images = m.images.slice();
        return entry;
      });
      dom.chatStream.querySelectorAll('.msg-row').forEach((el) => el.remove());
      dom.emptyState.classList.add('hidden');
      const hydrateTasks = [];
      for (const m of state.messages) {
        const bubble = createMessageRow(m.role);
        if (m.role === 'user' && Array.isArray(m.images) && m.images.length) {
          bubble.textContent = m.content;
          if (global.ConstructUImageStore) {
            const ids = m.images.map((im) => im.id).filter(Boolean);
            hydrateTasks.push(
              global.ConstructUImageStore.getImages(ids).then((recs) => {
                if (state.activeChatId === c.id && recs.length) {
                  renderUserBubble(bubble, m.content, recs);
                }
              }).catch(() => { })
            );
          }
        } else {
          renderRichText(bubble, m.content);
        }
      }
      renderHistoryPanel();
      if (hydrateTasks.length) await Promise.all(hydrateTasks);
      return true;
    }

    async function restoreActiveChatOnBoot() {
      let savedId = '';
      try { savedId = localStorage.getItem(STORAGE.activeChat) || ''; } catch (_e) { }
      if (savedId) {
        const opened = await openSavedChat(savedId);
        if (opened) return true;
      }
      // Keep the fresh home screen spotless with just the big centered crest;
      // awakening activates organically on the user's first prompt.
      hook('renderBodyPanel');
      return false;
    }

    function renderHistoryPanel() {
      const cm = global.ConstructUChatMemory;
      const escHtml = (s) => hook('escapeHtml', s) ?? String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const listEl = getEl('hist-list');
      const memListEl = getEl('hist-mem-list');
      const memChk = getEl('mem-enabled-chk');
      const memSt = getEl('mem-status');
      if (!cm || !listEl || !memListEl) return;
      if (memChk) memChk.checked = cm.isMemoryEnabled();
      const q = ((getEl('hist-search') || {}).value || '').trim().toLowerCase();
      const chats = cm.listChats().filter((c) => !q || c.title.toLowerCase().includes(q) || (c.topTopics || []).some((t) => t.includes(q)));
      const mems = cm.listMemories();
      const rsiSkillsCount = (global.ConstructURsiEngine && typeof global.ConstructURsiEngine.stats === 'function')
        ? global.ConstructURsiEngine.stats().skills
        : 0;
      const updateStatus = (mediaSuffix) => {
        if (memSt) {
          const skSuffix = rsiSkillsCount > 0 ? ` · ${rsiSkillsCount} skill(s)` : '';
          memSt.textContent = `${cm.listChats().length} saved chat(s) · ${mems.length} memory note(s)${skSuffix}${mediaSuffix || ''} · ${cm.isMemoryEnabled() ? 'Auto-active' : 'Paused'}`;
        }
      };
      updateStatus('');
      if (global.ConstructUImageStore && typeof global.ConstructUImageStore.stats === 'function') {
        global.ConstructUImageStore.stats().then((st) => {
          if (st && st.count > 0) {
            updateStatus(` · ${st.count} img (${formatBytes(st.totalBytes)})`);
          }
        }).catch(() => { });
      }
      memListEl.innerHTML = mems.length ? mems.map((m) => `
        <div class="hist-mem-item" title="${escHtml(m.sourceTitle || '')}">
          <span class="hist-mem-cat">${escHtml(m.category)}</span>
          <span class="hist-mem-text">${escHtml(m.text)}</span>
          <button type="button" class="hist-del-btn" data-del-mem="${escHtml(m.id)}" title="Delete memory">&times;</button>
        </div>`).join('') : '<div class="or-muted small">No memories yet. Chat naturally or click "Evaluate All Chats".</div>';
      memListEl.querySelectorAll('[data-del-mem]').forEach((b) => b.addEventListener('click', () => { cm.deleteMemory(b.dataset.delMem); renderHistoryPanel(); }));

      listEl.innerHTML = chats.length ? chats.map((c) => `
        <div class="hist-chat-row ${c.id === state.activeChatId ? 'active' : ''}" data-open-chat="${escHtml(c.id)}">
          <div class="hist-chat-main">
            <div class="hist-chat-title">${escHtml(c.title)}</div>
            <div class="hist-chat-meta">${escHtml(c.evalSummary || `${(c.messages || []).length} msgs`)}</div>
          </div>
          <button type="button" class="hist-del-btn" data-del-chat="${escHtml(c.id)}" title="Delete chat">&times;</button>
        </div>`).join('') : '<div class="or-muted small">No saved chats yet. Click the Pencil icon (New chat) to save &amp; start fresh.</div>';

      listEl.querySelectorAll('[data-open-chat]').forEach((row) => row.addEventListener('click', (e) => {
        if (e.target.closest('[data-del-chat]')) return;
        openSavedChat(row.dataset.openChat);
      }));
      listEl.querySelectorAll('[data-del-chat]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const delId = b.dataset.delChat;
        cm.deleteChat(delId);
        if (state.activeChatId === delId) resetChatCanvas();
        renderHistoryPanel();
      }));
    }

    function bindChatEvents() {
      dom.newChat.addEventListener('click', () => {
        if (state.messages.length && global.ConstructUChatMemory) {
          const cid = ensureActiveChatId();
          global.ConstructUChatMemory.saveOrUpdateChat(cid, state.messages, true);
        }
        resetChatCanvas();
        renderHistoryPanel();
        if (global.ConstructUToast) global.ConstructUToast('Started new chat', 'info');
      });

      const clearChatBtn = getEl('clear-chat-btn');
      if (clearChatBtn) {
        clearChatBtn.addEventListener('click', () => {
          if (state.messages.length && !global.confirm('Purge this current chat? (Your other saved chats in History stay intact.)')) return;
          if (state.activeChatId && global.ConstructUChatMemory) global.ConstructUChatMemory.deleteChat(state.activeChatId);
          resetChatCanvas();
          renderHistoryPanel();
          if (global.ConstructUToast) global.ConstructUToast('Chat cleared', 'info');
        });
      }

      dom.composerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (state.isStreaming) { talkStreamer.reset(); state.abortController?.abort(); return; }
        talkStreamer.prime();
        sendMessage(dom.chatInput.value);
      });
      dom.chatInput.addEventListener('input', () => {
        autoResizeInput();
        scheduleSpeculativeWarm();
      });
      dom.chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          if (e.isComposing || state.isStreaming) return;
          e.preventDefault();
          talkStreamer.prime();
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
        if (f && !f.isImage) hook('openCodeInIde', f.name, f.content);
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
        if (global.ConstructUToast) global.ConstructUToast(`Live Web Research ${state.webOnSend ? 'ON' : 'OFF'}`, state.webOnSend ? 'ok' : 'info');
        if (state.webOnSend && global.innerWidth > 640) { setPanelOpen('left', true); switchLeftTab('research'); }
      });
      dom.researchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        runWebResearch(dom.researchQuery.value);
      });

      syncVoiceButtons();
      if ('speechSynthesis' in global && typeof global.speechSynthesis.addEventListener === 'function') {
        global.speechSynthesis.addEventListener('voiceschanged', () => pickBestVoice());
      }
      dom.ttsToggle.addEventListener('click', () => {
        state.ttsEnabled = !state.ttsEnabled;
        try { localStorage.setItem(VOICE_TTS_KEY, state.ttsEnabled ? '1' : '0'); } catch (_e) { }
        if (state.ttsEnabled) {
          talkStreamer.prime();
          try {
            if (localStorage.getItem(VOICE_AUTOSEND_KEY) === null) state.voiceAutoSend = true;
          } catch (_e) { }
        } else {
          state.handsFreeArmed = false;
          talkStreamer.reset();
        }
        syncVoiceButtons();
        if (global.ConstructUToast) global.ConstructUToast(`Live Talk Voice ${state.ttsEnabled ? 'ON (streams sentence-by-sentence)' : 'OFF'}`, state.ttsEnabled ? 'ok' : 'info');
      });
      if (voiceAutoSendBtn) {
        voiceAutoSendBtn.addEventListener('click', () => {
          state.voiceAutoSend = !state.voiceAutoSend;
          try { localStorage.setItem(VOICE_AUTOSEND_KEY, state.voiceAutoSend ? '1' : '0'); } catch (_e) { }
          state.handsFreeArmed = Boolean(state.voiceAutoSend && state.ttsEnabled && state.isListening);
          syncVoiceButtons();
          if (global.ConstructUToast) global.ConstructUToast(`Hands-Free Auto-Send ${state.voiceAutoSend ? 'ON' : 'OFF'}`, state.voiceAutoSend ? 'ok' : 'info');
        });
      }
      if (voiceSendBtn) {
        voiceSendBtn.addEventListener('click', () => {
          const spoken = dom.chatInput.value.trim();
          if (!spoken) return;
          const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled);
          stopVoiceInput(!keepHandsFree);
          state.handsFreeArmed = keepHandsFree;
          talkStreamer.prime();
          sendMessage(spoken);
        });
      }
      dom.micBtn.addEventListener('click', startVoiceInput);
      dom.voiceStop.addEventListener('click', () => stopVoiceInput(true));

      if (global.ConstructUChatMemory) {
        const cm = global.ConstructUChatMemory;
        const mc = getEl('mem-enabled-chk');
        if (mc) mc.addEventListener('change', () => { cm.setMemoryEnabled(mc.checked); renderHistoryPanel(); });
        const evb = getEl('mem-eval-btn');
        if (evb) evb.addEventListener('click', () => {
          const r = cm.evaluateAllChats();
          renderHistoryPanel();
          const st = getEl('mem-status');
          if (st) st.textContent = `Evaluated ${r.chatCount} chat(s) · +${r.added} new memory note(s) (${r.memoryCount} total)`;
        });
        const af = getEl('mem-add-form');
        if (af) af.addEventListener('submit', (e) => {
          e.preventDefault();
          const inp = getEl('mem-add-input');
          if (inp && inp.value.trim()) { cm.addMemory(inp.value.trim(), 'manual'); inp.value = ''; renderHistoryPanel(); }
        });
        const hs = getEl('hist-search');
        if (hs) hs.addEventListener('input', renderHistoryPanel);
        const he = getEl('hist-export-btn');
        if (he) he.addEventListener('click', () => {
          const b = new Blob([cm.exportJson()], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(b);
          a.download = 'construct-u-chat-history-memory.json';
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1200);
        });
        const hc = getEl('hist-clear-all-btn');
        if (hc) hc.addEventListener('click', () => {
          if (global.confirm('Delete ALL saved chat history, images, learned skills, and memories?')) {
            cm.clearAll();
            if (global.ConstructURsiEngine && typeof global.ConstructURsiEngine.clearAll === 'function') {
              global.ConstructURsiEngine.clearAll();
            }
            resetChatCanvas();
            renderHistoryPanel();
          }
        });
      }
    }

    return {
      addContextItem,
      renderContextChips,
      ingestFiles,
      renderFileList,
      previewLocalFile,
      createMessageRow,
      renderUserBubble,
      renderRichText,
      speakText,
      startVoiceInput,
      stopVoiceInput,
      sendMessage,
      autoResizeInput,
      resetChatCanvas,
      renderHistoryPanel,
      openSavedChat,
      restoreActiveChatOnBoot,
      bindChatEvents,
    };
  }

  global.ConstructUChatModule = {
    VERSION: '1.32.1',
    create,
  };
})(window);
