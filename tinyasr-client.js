/* Construct U — TinyASR Offline STT Connector (v0.1.0, fail-closed + browser fallback)
 *
 * Talks to the local tinyasr-sttd daemon (voice/tinyasr-sttd/) — fully offline
 * speech-to-text via Telegram's tinyasr INT4 Zipformer engine (Apache-2.0).
 * No cloud STT, no audio leaves 127.0.0.1.
 *
 * Pattern mirrors ConstructUVoiceStudio (voicestudio-client.js):
 *   - localStorage-configured URL, empty/unreachable => fail-closed 'unavailable'
 *   - callers decide their own fallback; this module NEVER fakes a transcript
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'construct_u_tinyasr_url';
  const DEFAULT_URL = 'http://127.0.0.1:8791';
  const TARGET_RATE = 16000;

  function getUrl() {
    try {
      const v = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      return (v === null || v === undefined || v === '') ? DEFAULT_URL : String(v).trim().replace(/\/+$/, '');
    } catch (_e) { return DEFAULT_URL; }
  }

  function setUrl(url) {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    try { if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, clean); } catch (_e) { }
    return clean;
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
      return { ok: true, reachable: true, baseUrl: base, latencyMs, mode: 'tinyasr-sttd', langs: info.langs || [], defaultLang: info.default_lang || 'en', model: info.model || '' };
    } catch (err) {
      return { ok: false, reachable: false, baseUrl: base, error: err && err.name === 'AbortError' ? 'Timeout (2.2s)' : String((err && err.message) || err), mode: 'unavailable' };
    } finally { if (timer) clearTimeout(timer); }
  }

  /* ---- pure audio helpers (unit-testable outside the browser) ---- */

  // Linear resample of a Float32Array to `targetRate`. Deterministic; good enough
  // for the ASR front-end (the daemon also resamples as a safety net).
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

  // Encode mono Float32 [-1,1] as 16-bit PCM WAV at `sampleRate` (daemon expects 16 kHz).
  function encodeWav(samples, sampleRate) {
    const n = samples.length;
    const buf = new ArrayBuffer(44 + n * 2);
    const dv = new DataView(buf);
    const ws = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE');
    ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); // PCM
    dv.setUint16(22, 1, true); // mono
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 2, true); // byte rate
    dv.setUint16(32, 2, true); // block align
    dv.setUint16(34, 16, true); // bits
    ws(36, 'data'); dv.setUint32(40, n * 2, true);
    let off = 44;
    for (let i = 0; i < n; i++) {
      let s = Math.max(-1, Math.min(1, samples[i]));
      dv.setInt16(off, Math.round(s < 0 ? s * 0x8000 : s * 0x7FFF), true);
      off += 2;
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  /* ---- transport ---- */

  async function transcribeBlob(blob, opts) {
    const base = getUrl();
    if (!base) return { ok: false, mode: 'unavailable', error: 'No TinyASR daemon URL configured' };
    const lang = (opts && opts.lang) || '';
    const url = `${base}/transcribe${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutMs = (opts && opts.timeoutMs) || 120000; // on-device decode can take a while on weak CPUs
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
      return { ok: true, mode: 'tinyasr-sttd', text: j.text || '', words: j.words || [], lang: j.lang, audio_s: j.audio_s, elapsed_ms: j.elapsed_ms, rtf: j.rtf, client_ms: Math.round(((global.performance && performance.now) ? performance.now() : Date.now()) - t0) };
    } catch (err) {
      return { ok: false, mode: 'unavailable', error: err && err.name === 'AbortError' ? `Timeout (${timeoutMs}ms)` : String((err && err.message) || err) };
    } finally { if (timer) clearTimeout(timer); }
  }

  /* ---- browser capture path ---- */

  // Decode + resample any recorded blob to 16 kHz mono Float32, then WAV-encode it.
  async function blobToWav16k(blob) {
    const arr = await blob.arrayBuffer();
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) throw new Error('Web Audio API unavailable');
    const ctx = new AC();
    let audioBuf;
    try { audioBuf = await ctx.decodeAudioData(arr.slice(0)); } finally { if (ctx.close) ctx.close(); }
    const mono = audioBuf.numberOfChannels > 1 ? mixToMono(audioBuf) : audioBuf.getChannelData(0);
    const resampled = resampleLinear(mono, audioBuf.sampleRate, TARGET_RATE);
    return encodeWav(resampled, TARGET_RATE);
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

  // Push-to-talk style capture: record up to maxMs (or until stopRecording()), transcribe offline.
  // Fail-closed: any error => { ok:false, error } — never a fabricated transcript.
  let _rec = null;
  async function recordAndTranscribe(opts) {
    opts = opts || {};
    if (!global.navigator || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, mode: 'unavailable', error: 'getUserMedia unavailable (needs https or localhost)' };
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: opts.audioConstraints || { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      return { ok: false, mode: 'unavailable', error: `mic permission/capture failed: ${String((err && err.message) || err)}` };
    }
    return new Promise((resolve) => {
      let rec;
      try { rec = new MediaRecorder(stream); } catch (err) {
        stream.getTracks().forEach((t) => t.stop());
        resolve({ ok: false, mode: 'unavailable', error: `MediaRecorder failed: ${String((err && err.message) || err)}` });
        return;
      }
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      let done = false;
      const finish = async (why) => {
        if (done) return; done = true;
        clearTimeout(hardTimer);
        try { stream.getTracks().forEach((t) => t.stop()); } catch (_e) { }
        _rec = null;
        try {
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          if (!blob.size) { resolve({ ok: false, mode: 'unavailable', error: `no audio captured (${why})` }); return; }
          const wav = await blobToWav16k(blob);
          resolve(await transcribeBlob(wav, opts));
        } catch (err) {
          resolve({ ok: false, mode: 'unavailable', error: `decode/encode failed: ${String((err && err.message) || err)}` });
        }
      };
      const hardTimer = setTimeout(() => { try { rec.stop(); } catch (_e) { } finish('max duration'); }, opts.maxMs || 30000);
      rec.onstop = () => finish('stopped');
      rec.start(opts.timesliceMs || 250);
      _rec = {
        stop: () => { try { rec.stop(); } catch (_e) { } },
        cancel: () => { done = true; clearTimeout(hardTimer); try { rec.stop(); } catch (_e) { } stream.getTracks().forEach((t) => t.stop()); _rec = null; },
      };
    });
  }

  function stopRecording() { if (_rec) _rec.stop(); }
  function cancelRecording() { if (_rec) _rec.cancel(); }
  function isRecording() { return !!_rec; }

  global.ConstructUTinyASR = {
    VERSION: '0.1.0',
    DAEMON: 'voice/tinyasr-sttd (tinyasr INT4 Zipformer, Apache-2.0, offline)',
    getUrl, setUrl, probe, transcribeBlob, recordAndTranscribe, stopRecording, cancelRecording, isRecording,
    // exposed for unit tests / advanced use:
    _resampleLinear: resampleLinear, _encodeWav: encodeWav, _blobToWav16k: blobToWav16k, _mixToMono: mixToMono,
  };
})(typeof window !== 'undefined' ? window : globalThis);
