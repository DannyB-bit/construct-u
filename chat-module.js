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
      if (!state.ttsEnabled || !('speechSynthesis' in global)) return;
      const clean = text
        .replace(/<think>[\s\S]*?<\/think>/g, ' ')
        .replace(/```[\s\S]*?```/g, ' code block shown in chat ')
        .trim();
      if (!clean) return;
      global.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      global.speechSynthesis.speak(utter);
    }

    function autoResizeInput() {
      dom.chatInput.style.height = 'auto';
      dom.chatInput.style.height = `${Math.min(180, dom.chatInput.scrollHeight)}px`;
    }

    function startVoiceInput() {
      const SR = global.SpeechRecognition || global.webkitSpeechRecognition;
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
        body.mode = state.settings.feqMode || 'auto';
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
      try { localStorage.setItem(STORAGE.activeChat, state.activeChatId); } catch (_e) {}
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
      stopVoiceInput();
      const chatId = ensureActiveChatId();
      const userBubble = createMessageRow('user');
      renderUserBubble(userBubble, text, pendingImages);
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

      // Persist full vision image dataUrls in IndexedDB, keeping only lightweight refs in localStorage.
      const savedImageRefs = [];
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
      const priorMsgs = state.messages.map((m) => ({ role: m.role, content: m.content }));
      const apiMessages = [
        { role: 'system', content: `You are Construct U by TheAiCollective.art — a concise Rust-first AI chat and coding assistant (local FEQ v3.0 + cloud AI). Prefer Rust, C++, TypeScript/React, C, Go, C#, Java, SQL, Swift, Kotlin; avoid Python unless asked. Target: ${target.name}. Use fenced markdown for code.${liveIdeBlock}${memBlock}${ragContext}` },
        ...priorMsgs,
        { role: 'user', content: userMessageContent }
      ];
      const userEntry = { role: 'user', content: text };
      if (savedImageRefs.length) userEntry.images = savedImageRefs;
      state.messages.push(userEntry);
      state.contextItems = [];
      renderContextChips();

      const aiBubble = createMessageRow('assistant');
      aiBubble.classList.add('streaming-cursor');
      aiBubble.innerHTML = `<span class="or-muted">${state.settings.feqThink !== false ? 'Thinking…' : 'Working…'}</span>`;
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
        if (global.ConstructUChatMemory) {
          global.ConstructUChatMemory.saveOrUpdateChat(chatId, state.messages, true);
          renderHistoryPanel();
        }
        speakText(fullReply);
        if (global.ConstructUModelHub && typeof global.ConstructUModelHub.fetchFeqStatus === 'function') {
          global.ConstructUModelHub.fetchFeqStatus();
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

    function resetChatCanvas() {
      state.messages = [];
      state.contextItems = [];
      state.activeChatId = uid('chat');
      try { localStorage.removeItem(STORAGE.activeChat); } catch (_e) {}
      renderContextChips();
      dom.chatStream.querySelectorAll('.msg-row').forEach((el) => el.remove());
      dom.emptyState.classList.remove('hidden');
    }

    async function openSavedChat(chatId) {
      const cm = global.ConstructUChatMemory;
      if (!cm) return false;
      const c = cm.getChat(chatId);
      if (!c) return false;
      state.activeChatId = c.id;
      try { localStorage.setItem(STORAGE.activeChat, c.id); } catch (_e) {}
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
              }).catch(() => {})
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
      try { savedId = localStorage.getItem(STORAGE.activeChat) || ''; } catch (_e) {}
      if (!savedId) return false;
      return openSavedChat(savedId);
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
      const updateStatus = (mediaSuffix) => {
        if (memSt) {
          memSt.textContent = `${cm.listChats().length} saved chat(s) · ${mems.length} memory note(s)${mediaSuffix || ''} · ${cm.isMemoryEnabled() ? 'Auto-active' : 'Paused'}`;
        }
      };
      updateStatus('');
      if (global.ConstructUImageStore && typeof global.ConstructUImageStore.stats === 'function') {
        global.ConstructUImageStore.stats().then((st) => {
          if (st && st.count > 0) {
            updateStatus(` · ${st.count} img (${formatBytes(st.totalBytes)})`);
          }
        }).catch(() => {});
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
      });

      const clearChatBtn = getEl('clear-chat-btn');
      if (clearChatBtn) {
        clearChatBtn.addEventListener('click', () => {
          if (state.messages.length && !global.confirm('Purge this current chat? (Your other saved chats in History stay intact.)')) return;
          if (state.activeChatId && global.ConstructUChatMemory) global.ConstructUChatMemory.deleteChat(state.activeChatId);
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
        if (!state.ttsEnabled) global.speechSynthesis?.cancel();
      });
      dom.micBtn.addEventListener('click', startVoiceInput);
      dom.voiceStop.addEventListener('click', stopVoiceInput);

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
          if (global.confirm('Delete ALL saved chat history, images, and learned memories?')) {
            cm.clearAll();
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
    VERSION: '1.23.0',
    create,
  };
})(window);
