/* Construct U — Optional debpalash/VoiceStudio TTS/STT Connector (v1.18.0, fail-closed + browser fallback) */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'construct_u_voicestudio_url';
  const VOICE_KEY = 'construct_u_voicestudio_voice';

  function getUrl() {
    try { return (global.localStorage && global.localStorage.getItem(STORAGE_KEY)) || ''; }
    catch (_e) { return ''; }
  }
  function setUrl(url) {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    try { if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, clean); }
    catch (_e) {}
    return clean;
  }
  function getVoice() {
    try { return (global.localStorage && global.localStorage.getItem(VOICE_KEY)) || 'default'; }
    catch (_e) { return 'default'; }
  }
  function setVoice(voice) {
    const clean = String(voice || 'default').trim() || 'default';
    try { if (global.localStorage) global.localStorage.setItem(VOICE_KEY, clean); }
    catch (_e) {}
    return clean;
  }

  async function probe(customUrl) {
    const base = String(customUrl !== undefined ? customUrl : getUrl()).trim().replace(/\/+$/, '');
    if (!base) {
      return { ok: false, reachable: false, mode: 'browser-fallback', note: 'No VoiceStudio URL configured — using browser speechSynthesis / SpeechRecognition.' };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2200);
    const t0 = performance.now();
    try {
      const r = await fetch(`${base}/health`, { signal: ctrl.signal });
      const latencyMs = Math.round(performance.now() - t0);
      if (!r.ok) return { ok: false, reachable: false, baseUrl: base, latencyMs, error: `HTTP ${r.status}`, mode: 'browser-fallback' };
      let info = null;
      try { info = await r.json(); } catch (_e) { info = null; }
      return { ok: true, reachable: true, baseUrl: base, latencyMs, mode: 'voicestudio', info };
    } catch (err) {
      return { ok: false, reachable: false, baseUrl: base, mode: 'browser-fallback', error: err.name === 'AbortError' ? 'Timeout (2.2s)' : err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  function browserSpeak(text) {
    if (!global.speechSynthesis) return { ok: false, mode: 'unavailable', error: 'speechSynthesis unavailable' };
    try {
      global.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text || '').slice(0, 600));
      global.speechSynthesis.speak(u);
      return { ok: true, mode: 'browser-speechSynthesis' };
    } catch (err) {
      return { ok: false, mode: 'browser-speechSynthesis', error: err.message };
    }
  }

  async function speak(text, opts) {
    const clean = String(text || '').trim();
    if (!clean) return { ok: false, error: 'Empty text' };
    const base = getUrl();
    if (!base) return browserSpeak(clean);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetch(`${base}/v1/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: (opts && opts.model) || 'omnivoice', voice: (opts && opts.voice) || getVoice(), input: clean }),
        signal: ctrl.signal,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
      return { ok: true, mode: 'voicestudio', bytes: blob.size };
    } catch (err) {
      const fb = browserSpeak(clean);
      return { ok: fb.ok, mode: fb.mode, fallbackFrom: 'voicestudio', error: err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  global.ConstructUVoiceStudio = {
    VERSION: '1.18.0',
    REPO: 'https://github.com/debpalash/VoiceStudio',
    getUrl, setUrl, getVoice, setVoice, probe, speak,
  };
})(window);
