/* Construct U — TinyASR Offline STT Connector (v0.2.0, fail-closed + live meter + silence auto-stop)
 *
 * Talks to the local tinyasr-sttd daemon (voice/tinyasr-sttd/) — fully offline
 * speech-to-text via vendored tinyasr INT4 Zipformer engine (Apache-2.0).
 * No cloud STT, no audio leaves 127.0.0.1.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'construct_u_tinyasr_url';
  const CHAT_PREFER_KEY = 'construct_u_tinyasr_chat_prefer';
  const DEFAULT_URL = 'http://127.0.0.1:8791';
  const TARGET_RATE = 16000;
  let _memUrl = null;
  let _memChatPrefer = false;

  function getUrl() {
    try {
      if (global.localStorage) {
        const v = global.localStorage.getItem(STORAGE_KEY);
        return (v === null || v === undefined || v === '') ? DEFAULT_URL : String(v).trim().replace(/\/+$/, '');
      }
    } catch (_e) { }
    return (_memUrl === null || _memUrl === '') ? DEFAULT_URL : _memUrl;
  }

  function setUrl(url) {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    _memUrl = clean;
    try { if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, clean); } catch (_e) { }
    return clean;
  }

  function isChatPreferOffline() {
    try {
      if (global.localStorage) return global.localStorage.getItem(CHAT_PREFER_KEY) === '1';
    } catch (_e) { }
    return _memChatPrefer;
  }

  function setChatPreferOffline(on) {
    const flag = Boolean(on);
    _memChatPrefer = flag;
    try { if (global.localStorage) global.localStorage.setItem(CHAT_PREFER_KEY, flag ? '1' : '0'); } catch (_e) { }
    return flag;
  }

  async function probe(customUrl) {
    const base = String(customUrl !== undefined ? customUrl : getUrl()).trim().replace(/\/+$/, '');
    if (!base) return { ok: false, reachable: false, mode: 'unavailable', note: 'No TinyASR daemon URL configured — offline STT disabled.' };
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 2200) : null;
    const t0 = (global.performance && performance.now) ? performance.now() : Date.now();
    try {
      const r = await fetch(`${base}/health`, { signal: ctrl ? ctrl.signal : undefined });
      const latencyMs = Math.round(((global.performance && performance.now) ? performance.now() : Date.now()) - t0);
      if (!r.ok) return { ok: false, reachable: false, baseUrl: base, latencyMs, error: `HTTP ${r.status}`, mode: 'unavailable' };
      let info = null;
      try { info = await r.json(); } catch (_e) { }
      if (!info || info.ok !== true || info.service !== 'construct-u-tinyasr-sttd') {
        return { ok: false, reachable: true, baseUrl: base, latencyMs, error: 'not a tinyasr-sttd daemon', mode: 'unavailable' };
      }
      return {
        ok: true, reachable: true, baseUrl: base, latencyMs, mode: 'tinyasr-sttd',
        langs: info.langs || [], defaultLang: info.default_lang || 'en',
        model: info.model || '', lid: Boolean(info.lid), para: Boolean(info.para),
        version: info.version || '',
      };
    } catch (err) {
      return { ok: false, reachable: false, baseUrl: base, error: err && err.name === 'AbortError' ? 'Timeout (2.2s)' : String((err && err.message) || err), mode: 'unavailable' };
    } finally { if (timer) clearTimeout(timer); }
  }

  function resampleLinear(samples, srcRate, targetRate) {
    if (!samples || !samples.length || srcRate === targetRate) return samples ? Float32Array.from(samples) : new Float32Array(0);
    const ratio = srcRate / targetRate;
    const outLen = Math.max(0, Math.floor(samples.length / ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const src = i * ratio;
      const i0 = Math.floor(src);
      const frac = src - i0;
      const a = samples[Math.min(i0, samples.length - 1)];
      const b = samples[Math.min(i0 + 1, samples.length - 1)];
      out[i] = a + (b - a) * frac;
    }
    return out;
  }

  function encodeWav(samples, sampleRate) {
    const n = samples.length;
    const buf = new ArrayBuffer(44 + n * 2);
    const dv = new DataView(buf);
    const ws = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE');
    ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    ws(36, 'data'); dv.setUint32(40, n * 2, true);
    let off = 44;
    for (let i = 0; i < n; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      dv.setInt16(off, Math.round(s < 0 ? s * 0x8000 : s * 0x7FFF), true);
      off += 2;
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  function mixToMono(audioBuf) {
    const out = new Float32Array(audioBuf.length);
    for (let ch = 0; ch < audioBuf.numberOfChannels; ch++) {
      const d = audioBuf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) out[i] += d[i];
    }
    const inv = 1 / audioBuf.numberOfChannels;
    for (let i = 0; i < out.length; i++) out[i] *= inv;
    return out;
  }

  function pickRecorderMimeType() {
    const MR = global.MediaRecorder;
    if (!MR || typeof MR.isTypeSupported !== 'function') return '';
    for (const mime of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
      try { if (MR.isTypeSupported(mime)) return mime; } catch (_e) { }
    }
    return '';
  }

  async function transcribeBlob(blob, opts) {
    const base = getUrl();
    if (!base) return { ok: false, mode: 'unavailable', error: 'No TinyASR daemon URL configured' };
    const lang = (opts && opts.lang) || '';
    const url = `${base}/transcribe${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutMs = (opts && opts.timeoutMs) || 120000;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    const t0 = (global.performance && performance.now) ? performance.now() : Date.now();
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: blob,
        signal: ctrl ? ctrl.signal : undefined,
      });
      let j = null;
      try { j = await r.json(); } catch (_e) { }
      if (!r.ok || !j || j.ok !== true) {
        return { ok: false, mode: 'tinyasr-sttd', error: (j && j.error) || `HTTP ${r.status}`, status: r.status };
      }
      return {
        ok: true, mode: 'tinyasr-sttd', text: j.text || '', words: j.words || [],
        lang: j.lang, audio_s: j.audio_s, elapsed_ms: j.elapsed_ms, rtf: j.rtf,
        client_ms: Math.round(((global.performance && performance.now) ? performance.now() : Date.now()) - t0),
      };
    } catch (err) {
      return { ok: false, mode: 'unavailable', error: err && err.name === 'AbortError' ? `Timeout (${timeoutMs}ms)` : String((err && err.message) || err) };
    } finally { if (timer) clearTimeout(timer); }
  }

  async function blobToWav16k(blob) {
    const arr = await blob.arrayBuffer();
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) throw new Error('Web Audio API unavailable');
    const ctx = new AC();
    let audioBuf;
    try { audioBuf = await ctx.decodeAudioData(arr.slice(0)); } finally { if (ctx.close) ctx.close().catch(() => { }); }
    const mono = audioBuf.numberOfChannels > 1 ? mixToMono(audioBuf) : audioBuf.getChannelData(0);
    const resampled = resampleLinear(mono, audioBuf.sampleRate, TARGET_RATE);
    return encodeWav(resampled, TARGET_RATE);
  }

  function startLevelMonitor(stream, opts, onSilence) {
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC || (!opts.onLevel && !(opts.silenceMs > 0))) return () => {};
    let ctx = null;
    let timer = null;
    let active = true;
    try {
      ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const threshold = typeof opts.silenceThreshold === 'number' ? opts.silenceThreshold : 0.035;
      const minSpeechMs = typeof opts.minSpeechMs === 'number' ? opts.minSpeechMs : 400;
      const startedAt = Date.now();
      let heardSpeech = false;
      let lastVoiceAt = startedAt;
      timer = setInterval(() => {
        if (!active) return;
        analyser.getByteTimeDomainData(data);
        let sq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sq += v * v;
        }
        const rms = Math.min(1, Math.sqrt(sq / data.length) * 3.0);
        if (typeof opts.onLevel === 'function') { try { opts.onLevel(rms); } catch (_e) { } }
        const now = Date.now();
        if (rms >= threshold) {
          heardSpeech = true;
          lastVoiceAt = now;
        } else if (opts.silenceMs > 0 && heardSpeech && (now - startedAt >= minSpeechMs) && (now - lastVoiceAt >= opts.silenceMs)) {
          active = false;
          onSilence();
        }
      }, 60);
    } catch (_e) {
      return () => {};
    }
    return () => {
      active = false;
      if (timer) { clearInterval(timer); timer = null; }
      if (ctx && typeof ctx.close === 'function') { try { ctx.close().catch(() => { }); } catch (_e) { } ctx = null; }
    };
  }

  let _rec = null;
  async function recordAndTranscribe(opts) {
    opts = opts || {};
    if (_rec) {
      return { ok: false, mode: 'busy', error: 'recording already in progress' };
    }
    if (!global.navigator || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, mode: 'unavailable', error: 'getUserMedia unavailable (needs https or localhost)' };
    }
    const lock = { active: true };
    _rec = lock;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: opts.audioConstraints || { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      if (_rec === lock) _rec = null;
      return { ok: false, mode: 'unavailable', error: `mic permission/capture failed: ${String((err && err.message) || err)}` };
    }
    if (_rec !== lock || !lock.active) {
      try { stream.getTracks().forEach((t) => t.stop()); } catch (_e) { }
      return { ok: false, mode: 'cancelled', cancelled: true, error: 'recording cancelled' };
    }
    return new Promise((resolve) => {
      const mimeType = pickRecorderMimeType();
      let rec;
      try {
        rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      } catch (_err) {
        try { rec = new MediaRecorder(stream); } catch (err2) {
          stream.getTracks().forEach((t) => t.stop());
          if (_rec === lock) _rec = null;
          resolve({ ok: false, mode: 'unavailable', error: `MediaRecorder failed: ${String((err2 && err2.message) || err2)}` });
          return;
        }
      }
      const chunks = [];
      let done = false;
      let stopping = false;
      let stopReason = 'stopped';
      let stopFallbackTimer = null;
      let stopMonitor = () => {};

      const cleanup = () => {
        clearTimeout(hardTimer);
        if (stopFallbackTimer) { clearTimeout(stopFallbackTimer); stopFallbackTimer = null; }
        stopMonitor();
        try { stream.getTracks().forEach((t) => t.stop()); } catch (_e) { }
        if (_rec === lock) _rec = null;
      };

      const finish = async (why) => {
        if (done) return;
        done = true;
        cleanup();
        try {
          const blob = new Blob(chunks, { type: rec.mimeType || mimeType || 'audio/webm' });
          if (!blob.size) { resolve({ ok: false, mode: 'unavailable', error: `no audio captured (${why})` }); return; }
          if (typeof opts.onTranscribing === 'function') { try { opts.onTranscribing(); } catch (_e) { } }
          const wav = await blobToWav16k(blob);
          resolve(await transcribeBlob(wav, opts));
        } catch (err) {
          resolve({ ok: false, mode: 'unavailable', error: `decode/encode failed: ${String((err && err.message) || err)}` });
        }
      };

      const requestStop = (reason) => {
        if (done || stopping) return;
        stopping = true;
        stopReason = reason;
        clearTimeout(hardTimer);
        stopMonitor();
        try { rec.stop(); } catch (_e) { finish(reason); return; }
        stopFallbackTimer = setTimeout(() => finish(`${reason} (onstop timeout)`), 1500);
      };

      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => finish(stopReason);
      const hardTimer = setTimeout(() => requestStop('max duration'), opts.maxMs || 30000);
      stopMonitor = startLevelMonitor(stream, opts, () => requestStop('silence'));

      lock.stop = () => requestStop('stopped');
      lock.cancel = () => {
        if (done) return;
        done = true;
        lock.active = false;
        cleanup();
        try { if (rec.state !== 'inactive') rec.stop(); } catch (_e) { }
        resolve({ ok: false, mode: 'cancelled', cancelled: true, error: 'recording cancelled' });
      };

      try {
        rec.start(opts.timesliceMs || 250);
      } catch (err) {
        done = true;
        cleanup();
        resolve({ ok: false, mode: 'unavailable', error: `MediaRecorder.start failed: ${String((err && err.message) || err)}` });
      }
    });
  }

  function stopRecording() { if (_rec && typeof _rec.stop === 'function') _rec.stop(); }
  function cancelRecording() {
    if (!_rec) return;
    _rec.active = false;
    if (typeof _rec.cancel === 'function') _rec.cancel();
    else _rec = null;
  }
  function isRecording() { return Boolean(_rec); }

  global.ConstructUTinyASR = {
    VERSION: '0.2.0',
    DAEMON: 'voice/tinyasr-sttd (vendored tinyasr INT4 Zipformer, Apache-2.0, offline)',
    getUrl, setUrl, isChatPreferOffline, setChatPreferOffline,
    probe, transcribeBlob, recordAndTranscribe, stopRecording, cancelRecording, isRecording,
    _resampleLinear: resampleLinear, _encodeWav: encodeWav, _blobToWav16k: blobToWav16k, _mixToMono: mixToMono,
  };
})(typeof window !== 'undefined' ? window : globalThis);
