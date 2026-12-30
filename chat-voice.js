/* Construct U — Voice/TTS Module (extracted from chat-module.js) */
(function(global) {
  'use strict';

  // Voice/TTS state
  let voiceAudioCtx = null;
  let voiceAnalyser = null;
  let voiceMediaStream = null;
  let voiceMeterRaf = null;
  let voiceSilenceTimer = null;
  let voiceActiveAudio = null;
  let voiceSpeakWatchdog = null;
  let voiceResumeTimer = null;
  let voiceNativeUtterId = null;
  let voicePrimed = false;
  let voiceQueue = [];
  let voiceSpeaking = false;
  let voiceStreamFinished = false;
  let voiceSpokenOffset = 0;
  let voiceGenerationId = 0;
  let voiceLastTurnSpoke = false;

  // Voice DOM elements (set by init)
  let voiceAutoSendBtn = null;
  let voiceSendBtn = null;
  let voiceWaveEl = null;
  let dom = null;
  let state = null;

  // Constants
  const VOICE_TTS_KEY = 'construct_u_tts_enabled';
  const VOICE_AUTOSEND_KEY = 'construct_u_voice_autosend';

  // --- Native Voice Bridge ---
  function getNativeVoice() {
    const nv = global.ConstructUNativeVoice;
    return (nv && typeof nv.speak === 'function') ? nv : null;
  }

  // --- Voice Button Sync ---
  function syncVoiceButtons() {
    if (dom && dom.ttsToggle) {
      dom.ttsToggle.classList.toggle('active', Boolean(state && state.ttsEnabled));
      dom.ttsToggle.setAttribute('aria-pressed', String(Boolean(state && state.ttsEnabled)));
      dom.ttsToggle.classList.toggle('speaking', Boolean(voiceSpeaking));
    }
    if (dom && dom.micBtn) {
      dom.micBtn.classList.toggle('active', Boolean(state && state.isListening));
      dom.micBtn.setAttribute('aria-pressed', String(Boolean(state && state.isListening)));
    }
    if (voiceAutoSendBtn) {
      voiceAutoSendBtn.classList.toggle('active', Boolean(state && state.voiceAutoSend));
      voiceAutoSendBtn.setAttribute('aria-pressed', String(Boolean(state && state.voiceAutoSend)));
    }
    if (voiceSendBtn) {
      const hasText = Boolean(dom && dom.chatInput && dom.chatInput.value.trim().length > 0);
      voiceSendBtn.classList.toggle('hidden', !hasText || !(state && state.isListening));
    }
  }

  // --- Text Processing for Speech ---
  function extractSpeakablePrefix(raw) {
    let s = String(raw || '');
    s = s.replace(/<think>[\s\S]*?<\/think>/gi, ' ');
    s = s.replace(/<tool\b[\s\S]*?<\/tool>/gi, ' ');
    s = s.replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, ' ');
    const openIdx = s.search(/<(?:think|tool|tool_call)\b/i);
    if (openIdx >= 0) s = s.slice(0, openIdx);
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
    if (voiceLastTurnSpoke && state && state.handsFreeArmed && state.ttsEnabled && !state.isListening && !state.isStreaming) {
      setTimeout(() => {
        if (state && state.handsFreeArmed && state.ttsEnabled && !state.isListening && !state.isStreaming) {
          if (typeof global.startVoiceInput === 'function') {
            global.startVoiceInput();
          }
        }
      }, 280);
    }
  }

  // --- Talk Streamer ---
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
      if (!state || !state.ttsEnabled) return 0;
      const clean = sanitizeForSpeech(extractSpeakablePrefix(rawRoundText));
      if (clean.length <= voiceSpokenOffset) return 0;
      let queued = 0;
      while (true) {
        const pending = clean.slice(voiceSpokenOffset).trimStart();
        if (!pending) break;
        const leadWs = clean.slice(voiceSpokenOffset).length - pending.length;
        const sentMatch = pending.match(/^([\s\S]*?[.!?](?:["')\]]+)?)(?:\s+|$)/);
        const isAbbrev = sentMatch ? /\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|vs|etc|e\.g|i\.e)\.$/i.test(sentMatch[1].trim()) : false;
        if (sentMatch && !isAbbrev && sentMatch[1].length >= 6 && (sentMatch[0].length < pending.length || /\s$/.test(sentMatch[0]) || /[.!?]["')\]]*$/.test(pending))) {
          const sentence = sentMatch[1].trim();
          voiceSpokenOffset += leadWs + sentMatch[0].length;
          queued += this.enqueue(sentence);
          continue;
        }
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
      if (!state || !state.ttsEnabled) {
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

  // --- Public API ---
  function speakText(text) {
    if (!state || !state.ttsEnabled) return;
    talkStreamer.reset();
    talkStreamer.flush(text);
  }

  function initVoice(config) {
    dom = config.dom;
    state = config.state;
    voiceAutoSendBtn = config.voiceAutoSendBtn;
    voiceSendBtn = config.voiceSendBtn;
    voiceWaveEl = config.voiceWaveEl;

    // Load persisted settings
    try {
      const savedTts = localStorage.getItem(VOICE_TTS_KEY);
      if (savedTts !== null) state.ttsEnabled = savedTts === '1';
      const savedAuto = localStorage.getItem(VOICE_AUTOSEND_KEY);
      state.voiceAutoSend = savedAuto !== null ? savedAuto === '1' : Boolean(state.ttsEnabled);
    } catch (_e) {
      state.voiceAutoSend = Boolean(state.ttsEnabled);
    }
    state.handsFreeArmed = false;
  }

  function loadVoiceSettings() {
    try {
      const savedTts = localStorage.getItem(VOICE_TTS_KEY);
      if (savedTts !== null) state.ttsEnabled = savedTts === '1';
      const savedAuto = localStorage.getItem(VOICE_AUTOSEND_KEY);
      state.voiceAutoSend = savedAuto !== null ? savedAuto === '1' : Boolean(state.ttsEnabled);
    } catch (_e) {
      state.voiceAutoSend = Boolean(state.ttsEnabled);
    }
    state.handsFreeArmed = false;
  }

  // Expose to global
  global.ConstructUVoice = {
    talkStreamer,
    speakText,
    initVoice,
    loadVoiceSettings,
    syncVoiceButtons,
    getNativeVoice,
    // State getters
    get voiceSpeaking() { return voiceSpeaking; },
    get voiceQueue() { return voiceQueue; },
    get voiceGenerationId() { return voiceGenerationId; },
    get voiceStreamFinished() { return voiceStreamFinished; },
    get voiceSpokenOffset() { return voiceSpokenOffset; },
    get voiceLastTurnSpoke() { return voiceLastTurnSpoke; },
    // State setters (for external coordination)
    set voiceSpeaking(v) { voiceSpeaking = v; },
    set voiceGenerationId(v) { voiceGenerationId = v; },
    set voiceStreamFinished(v) { voiceStreamFinished = v; },
    set voiceSpokenOffset(v) { voiceSpokenOffset = v; },
    set voiceLastTurnSpoke(v) { voiceLastTurnSpoke = v; },
  };

})(typeof window !== 'undefined' ? window : global);
