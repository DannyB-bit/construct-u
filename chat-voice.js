/* Construct U — Unified Voice Module (TTS Streaming, VoiceStudio, Native Bridge & SpeechRecognition) */
(function (global) {
  'use strict';

  const VOICE_TTS_KEY = 'construct_u_tts_enabled';
  const VOICE_AUTOSEND_KEY = 'construct_u_voice_autosend';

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
  let voiceTinyAsrActive = false;
  let voiceTinyAsrSession = 0;
  let voicePrimed = false;
  let voiceQueue = [];
  let voiceSpeaking = false;
  let voiceStreamFinished = false;
  let voiceSpokenOffset = 0;
  let voiceGenerationId = 0;
  let voiceLastTurnSpoke = false;

  let dom = null;
  let state = null;
  let voiceAutoSendBtn = null;
  let voiceSendBtn = null;
  let voiceWaveEl = null;
  let onAutoResizeInput = null;
  let onSendMessage = null;

  function getNativeVoice() {
    const nv = global.ConstructUNativeVoice;
    return (nv && typeof nv.speak === 'function') ? nv : null;
  }

  function syncVoiceButtons() {
    if (dom && dom.ttsToggle) {
      const ttsOn = Boolean(state && state.ttsEnabled);
      dom.ttsToggle.classList.toggle('active', ttsOn);
      dom.ttsToggle.setAttribute('aria-pressed', String(ttsOn));
      dom.ttsToggle.classList.toggle('speaking', Boolean(voiceSpeaking));
    }
    if (dom && dom.micBtn) {
      const listening = Boolean(state && state.isListening);
      dom.micBtn.classList.toggle('active', listening);
      dom.micBtn.setAttribute('aria-pressed', String(listening));
    }
    if (voiceAutoSendBtn) {
      const autoOn = Boolean(state && state.voiceAutoSend);
      voiceAutoSendBtn.classList.toggle('active', autoOn);
      voiceAutoSendBtn.setAttribute('aria-pressed', String(autoOn));
    }
    if (voiceSendBtn) {
      const hasText = Boolean(dom && dom.chatInput && dom.chatInput.value.trim().length > 0);
      const listening = Boolean(state && state.isListening);
      voiceSendBtn.classList.toggle('hidden', !hasText || !listening);
    }
  }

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

  function speakText(text) {
    if (!state || !state.ttsEnabled) return;
    talkStreamer.reset();
    talkStreamer.flush(text);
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
      if (!state || !state.isListening) {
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
        if (!state || !state.isListening || !voiceAnalyser) return;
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

  function renderWaveLevel(level) {
    if (!voiceWaveEl) return;
    const lvl = Math.max(0, Math.min(1, Number(level) || 0));
    const bars = Array.from(voiceWaveEl.querySelectorAll('i'));
    const weights = [0.55, 0.85, 1.0, 0.8, 0.5];
    bars.forEach((bar, idx) => {
      bar.style.height = `${Math.round(4 + lvl * 11 * weights[idx % weights.length])}px`;
    });
  }

  async function startTinyAsrListen(tasr) {
    if (!dom || !state || !tasr) return;
    const mySession = ++voiceTinyAsrSession;
    const baseText = dom.chatInput ? dom.chatInput.value.trim() : '';
    voiceTinyAsrActive = true;
    state.isListening = true;
    if (dom.voiceIndicator) dom.voiceIndicator.classList.remove('hidden');
    if (dom.voiceStatus) dom.voiceStatus.textContent = 'Probing offline TinyASR...';
    syncVoiceButtons();
    const health = await tasr.probe();
    if (mySession !== voiceTinyAsrSession || !voiceTinyAsrActive) return;
    if (!health || !health.ok) {
      const msg = `Offline TinyASR unavailable (${(health && health.error) || 'not running'}) — start tinyasr-sttd or disable Offline Chat Mic.`;
      if (dom.voiceStatus) dom.voiceStatus.textContent = msg;
      if (global.ConstructUToast) global.ConstructUToast(msg, 'warn');
      state.handsFreeArmed = false;
      stopVoiceInput(true);
      return;
    }
    if (voiceWaveEl) voiceWaveEl.classList.add('live');
    if (dom.voiceStatus) dom.voiceStatus.textContent = 'Listening (Offline TinyASR)...';
    const res = await tasr.recordAndTranscribe({
      maxMs: 30000,
      silenceMs: state.voiceAutoSend ? 1800 : 0,
      onLevel: (lvl) => { if (mySession === voiceTinyAsrSession && voiceTinyAsrActive) renderWaveLevel(lvl); },
      onTranscribing: () => {
        if (mySession === voiceTinyAsrSession && dom.voiceStatus) dom.voiceStatus.textContent = 'Transcribing offline...';
      },
    });
    if (mySession !== voiceTinyAsrSession) return;
    voiceTinyAsrActive = false;
    state.isListening = false;
    if (voiceWaveEl) {
      voiceWaveEl.classList.remove('live');
      voiceWaveEl.querySelectorAll('i').forEach((bar) => { bar.style.height = ''; });
    }
    if (dom.voiceIndicator) dom.voiceIndicator.classList.add('hidden');
    syncVoiceButtons();
    if (!res || res.cancelled) return;
    if (!res.ok) {
      const msg = `Offline STT failed: ${(res && res.error) || 'unknown'}`;
      if (global.ConstructUToast) global.ConstructUToast(msg, 'warn');
      state.handsFreeArmed = false;
      return;
    }
    const txt = String(res.text || '').trim();
    if (txt && dom.chatInput) {
      dom.chatInput.value = baseText ? `${baseText} ${txt}`.trim() : txt;
      if (typeof onAutoResizeInput === 'function') onAutoResizeInput();
    }
    const spoken = dom.chatInput ? dom.chatInput.value.trim() : '';
    if (state.voiceAutoSend && spoken && typeof onSendMessage === 'function') {
      state.handsFreeArmed = Boolean(state.ttsEnabled);
      onSendMessage(spoken);
    }
  }

  function startVoiceInput() {
    if (!dom || !state) return;
    talkStreamer.prime();
    if (state.isListening) {
      if (voiceTinyAsrActive) {
        stopVoiceInput(false);
      } else {
        state.handsFreeArmed = false;
        stopVoiceInput(true);
      }
      return;
    }
    // Barge-in: silence AI speech immediately when user speaks
    talkStreamer.reset();
    state.handsFreeArmed = Boolean(state.voiceAutoSend && state.ttsEnabled);

    const nv = getNativeVoice();
    if (nv && typeof nv.startListen === 'function' && (!nv.canListen || nv.canListen())) {
      const baseText = dom.chatInput ? dom.chatInput.value.trim() : '';
      voiceNativeListenActive = true;
      state.isListening = true;
      if (dom.voiceIndicator) dom.voiceIndicator.classList.remove('hidden');
      if (dom.voiceStatus) dom.voiceStatus.textContent = 'Listening...';
      syncVoiceButtons();
      global.__cuNativeSttReady = () => {
        if (!voiceNativeListenActive) return;
        if (voiceWaveEl) voiceWaveEl.classList.add('live');
        if (dom.voiceStatus) dom.voiceStatus.textContent = 'Listening...';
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
        if (dom.chatInput) dom.chatInput.value = baseText ? `${baseText} ${txt}`.trim() : txt;
        if (typeof onAutoResizeInput === 'function') onAutoResizeInput();
        if (dom.voiceStatus) dom.voiceStatus.textContent = txt ? `Hearing: "${txt.slice(0, 38)}"` : 'Listening...';
      };
      global.__cuNativeSttFinal = (finalChunk) => {
        if (!voiceNativeListenActive) return;
        const txt = String(finalChunk || '').trim();
        if (txt && dom.chatInput) {
          dom.chatInput.value = baseText ? `${baseText} ${txt}`.trim() : txt;
          if (typeof onAutoResizeInput === 'function') onAutoResizeInput();
        }
        const spoken = dom.chatInput ? dom.chatInput.value.trim() : '';
        const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled && spoken);
        stopVoiceInput(!keepHandsFree);
        if (state.voiceAutoSend && spoken && typeof onSendMessage === 'function') {
          state.handsFreeArmed = keepHandsFree;
          onSendMessage(spoken);
        }
      };
      global.__cuNativeSttError = (code) => {
        if (!voiceNativeListenActive) return;
        const msg = voiceErrorMessage(String(code || ''));
        if (msg) {
          if (dom.voiceStatus) dom.voiceStatus.textContent = msg;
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

    const tasr = global.ConstructUTinyASR;
    if (tasr && typeof tasr.isChatPreferOffline === 'function' && tasr.isChatPreferOffline()) {
      startTinyAsrListen(tasr);
      return;
    }

    const SR = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SR) {
      if (tasr && typeof tasr.probe === 'function') {
        startTinyAsrListen(tasr);
        return;
      }
      state.handsFreeArmed = false;
      if (global.ConstructUToast) {
        global.ConstructUToast("Voice dictation isn't built into this browser — tap your keyboard mic or use Chrome/Safari/Construct U App", 'warn');
      }
      try { if (dom.chatInput) dom.chatInput.focus(); } catch (_e) { }
      return;
    }

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = (global.navigator && global.navigator.language) || 'en-US';
    let finalText = dom.chatInput ? dom.chatInput.value : '';
    let capturedNewSpeech = false;

    rec.onstart = () => {
      state.isListening = true;
      if (dom.voiceIndicator) dom.voiceIndicator.classList.remove('hidden');
      if (dom.voiceStatus) dom.voiceStatus.textContent = 'Listening...';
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
      if (dom.chatInput) dom.chatInput.value = finalText + (interim ? `${finalText ? ' ' : ''}${interim}` : '');
      if (typeof onAutoResizeInput === 'function') onAutoResizeInput();
      if (dom.voiceStatus) dom.voiceStatus.textContent = interim ? `Hearing: "${interim.slice(0, 38)}"` : 'Listening...';
      if (state.voiceAutoSend && capturedNewSpeech && !interim && dom.chatInput && dom.chatInput.value.trim()) {
        voiceSilenceTimer = setTimeout(() => {
          const spoken = dom.chatInput ? dom.chatInput.value.trim() : '';
          if (!spoken) return;
          const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled);
          stopVoiceInput(!keepHandsFree);
          state.handsFreeArmed = keepHandsFree;
          if (typeof onSendMessage === 'function') onSendMessage(spoken);
        }, 1600);
      }
    };
    rec.onerror = (e) => {
      const msg = voiceErrorMessage(e && e.error);
      if (msg) {
        if (dom.voiceStatus) dom.voiceStatus.textContent = msg;
        if (global.ConstructUToast) global.ConstructUToast(msg, e.error === 'no-speech' ? 'info' : 'warn');
      }
      if (e && e.error !== 'no-speech') {
        state.handsFreeArmed = false;
        stopVoiceInput(true);
      }
    };
    rec.onend = () => {
      if (!state.isListening) return;
      const spoken = dom.chatInput ? dom.chatInput.value.trim() : '';
      if (state.voiceAutoSend && capturedNewSpeech && spoken && typeof onSendMessage === 'function') {
        const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled);
        stopVoiceInput(!keepHandsFree);
        state.handsFreeArmed = keepHandsFree;
        onSendMessage(spoken);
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
    if (disarmHandsFree && state) state.handsFreeArmed = false;
    if (voiceTinyAsrActive) {
      const tasr = global.ConstructUTinyASR;
      if (disarmHandsFree) {
        voiceTinyAsrSession += 1;
        voiceTinyAsrActive = false;
        if (tasr && typeof tasr.cancelRecording === 'function') tasr.cancelRecording();
      } else if (tasr && typeof tasr.stopRecording === 'function') {
        tasr.stopRecording();
        if (dom && dom.voiceStatus) dom.voiceStatus.textContent = 'Transcribing offline...';
        return;
      } else {
        voiceTinyAsrSession += 1;
        voiceTinyAsrActive = false;
      }
    }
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
    if (state && state.recognition) {
      const old = state.recognition;
      state.recognition = null;
      try { old.onend = null; old.stop(); } catch (err) { console.debug(err); }
    }
    if (state) state.isListening = false;
    if (dom && dom.voiceIndicator) dom.voiceIndicator.classList.add('hidden');
    syncVoiceButtons();
  }

  function bindVoiceEvents() {
    syncVoiceButtons();
    if ('speechSynthesis' in global && typeof global.speechSynthesis.addEventListener === 'function') {
      global.speechSynthesis.addEventListener('voiceschanged', () => pickBestVoice());
    }
    if (dom && dom.ttsToggle) {
      dom.ttsToggle.addEventListener('click', () => {
        if (!state) return;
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
    }
    if (voiceAutoSendBtn) {
      voiceAutoSendBtn.addEventListener('click', () => {
        if (!state) return;
        state.voiceAutoSend = !state.voiceAutoSend;
        try { localStorage.setItem(VOICE_AUTOSEND_KEY, state.voiceAutoSend ? '1' : '0'); } catch (_e) { }
        state.handsFreeArmed = Boolean(state.voiceAutoSend && state.ttsEnabled && state.isListening);
        syncVoiceButtons();
        if (global.ConstructUToast) global.ConstructUToast(`Hands-Free Auto-Send ${state.voiceAutoSend ? 'ON' : 'OFF'}`, state.voiceAutoSend ? 'ok' : 'info');
      });
    }
    if (voiceSendBtn) {
      voiceSendBtn.addEventListener('click', () => {
        const spoken = dom && dom.chatInput ? dom.chatInput.value.trim() : '';
        if (!spoken || !state) return;
        const keepHandsFree = Boolean(state.voiceAutoSend && state.ttsEnabled);
        stopVoiceInput(!keepHandsFree);
        state.handsFreeArmed = keepHandsFree;
        talkStreamer.prime();
        if (typeof onSendMessage === 'function') onSendMessage(spoken);
      });
    }
    if (dom && dom.micBtn) dom.micBtn.addEventListener('click', startVoiceInput);
    if (dom && dom.voiceStop) dom.voiceStop.addEventListener('click', () => stopVoiceInput(true));
  }

  function getState() {
    return {
      ttsEnabled: Boolean(state && state.ttsEnabled),
      isListening: Boolean(state && state.isListening),
      voiceAutoSend: Boolean(state && state.voiceAutoSend),
      handsFreeArmed: Boolean(state && state.handsFreeArmed),
      speaking: talkStreamer.isSpeaking(),
      queueLen: talkStreamer.queueLength(),
      hasNativeBridge: Boolean(getNativeVoice()),
      tinyAsrPreferred: Boolean(global.ConstructUTinyASR && typeof global.ConstructUTinyASR.isChatPreferOffline === 'function' && global.ConstructUTinyASR.isChatPreferOffline()),
    };
  }

  function initVoice(config) {
    const cfg = config || {};
    const resolveEl = (id) => (typeof cfg.getEl === 'function' ? cfg.getEl(id) : null);
    dom = cfg.dom || null;
    state = cfg.state || null;
    voiceAutoSendBtn = cfg.voiceAutoSendBtn || resolveEl('voice-autosend-btn') || null;
    voiceSendBtn = cfg.voiceSendBtn || resolveEl('voice-send-btn') || null;
    voiceWaveEl = cfg.voiceWaveEl || resolveEl('voice-wave') || null;
    onAutoResizeInput = typeof cfg.autoResizeInput === 'function' ? cfg.autoResizeInput : null;
    onSendMessage = typeof cfg.sendMessage === 'function' ? cfg.sendMessage : null;

    if (voiceSpeaking || voiceQueue.length || voiceActiveAudio) talkStreamer.reset();
    if (voiceNativeListenActive || (state && state.recognition)) stopVoiceInput(true);

    if (state) {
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

    return global.ConstructUVoice;
  }

  global.ConstructUVoice = {
    VERSION: '2.1.0',
    initVoice,
    bindVoiceEvents,
    sanitizeForSpeech,
    extractSpeakablePrefix,
    splitLongSpeechChunk,
    pickBestVoice,
    talkStreamer,
    speakText,
    startVoiceInput,
    stopVoiceInput,
    syncVoiceButtons,
    getNativeVoice,
    getState,
  };
})(typeof window !== 'undefined' ? window : global);
