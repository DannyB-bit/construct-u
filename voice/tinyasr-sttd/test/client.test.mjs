// tinyasr-client.js tests — run: node voice/tinyasr-sttd/test/client.test.mjs
// Pure-function tests always run; the live daemon test runs when the daemon is
// reachable at TINYASR_TEST_URL (default http://127.0.0.1:8791) and a WAV is given
// via TINYASR_TEST_WAV. Zero dependencies — plain node:assert.
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../../../tinyasr-client.js', import.meta.url), 'utf8');
(0, eval)(src); // IIFE attaches to globalThis in node
const T = globalThis.ConstructUTinyASR;
assert.ok(T, 'ConstructUTinyASR not attached');

let passed = 0;
const ok = (name) => { passed++; console.log(`  PASS ${name}`); };

// ---- resampleLinear ----
{
  const id = T._resampleLinear(Float32Array.from([0.1, 0.2, 0.3]), 16000, 16000);
  assert.equal(id.length, 3); ok('resample identity rate');
  const down = T._resampleLinear(new Float32Array(48000).fill(0.5), 48000, 16000);
  assert.equal(down.length, 16000);
  assert.ok(Math.abs(down[8000] - 0.5) < 1e-6); ok('resample 48k->16k length + value');
  const ramp = Float32Array.from({ length: 160 }, (_, i) => i / 160);
  const r2 = T._resampleLinear(ramp, 16000, 8000);
  assert.equal(r2.length, 80);
  assert.ok(Math.abs(r2[40] - 0.5) < 0.02, `interp midpoint ${r2[40]}`); ok('resample interpolation sane');
  assert.equal(T._resampleLinear(new Float32Array(0), 16000, 8000).length, 0); ok('resample empty');
}

// ---- encodeWav ----
{
  const samples = Float32Array.from([0, 0.5, -0.5, 1, -1, 0.0001]);
  const blob = T._encodeWav(samples, 16000);
  assert.ok(blob instanceof Blob);
  const buf = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(buf.buffer);
  const str = (o, n) => String.fromCharCode(...buf.slice(o, o + n));
  assert.equal(str(0, 4), 'RIFF'); assert.equal(str(8, 4), 'WAVE');
  assert.equal(str(12, 4), 'fmt '); assert.equal(dv.getUint32(16, true), 16);
  assert.equal(dv.getUint16(20, true), 1);           // PCM
  assert.equal(dv.getUint16(22, true), 1);           // mono
  assert.equal(dv.getUint32(24, true), 16000);       // rate
  assert.equal(dv.getUint16(34, true), 16);          // bits
  assert.equal(str(36, 4), 'data');
  assert.equal(dv.getUint32(40, true), samples.length * 2);
  assert.equal(dv.getInt16(44 + 2 * 1, true), Math.round(0.5 * 0x7FFF));
  assert.equal(dv.getInt16(44 + 2 * 2, true), Math.round(-0.5 * 0x8000));
  ok('encodeWav header + PCM values');
}

// ---- mixToMono ----
{
  const fakeBuf = {
    length: 3, numberOfChannels: 2,
    getChannelData: (ch) => Float32Array.from(ch === 0 ? [1, -1, 0.4] : [-1, 1, 0.6]),
  };
  const mono = T._mixToMono(fakeBuf);
  assert.deepEqual(Array.from(mono), [0, 0, 0.5]); ok('mixToMono averages channels');
}

// ---- fail-closed probe (nothing listening) ----
{
  const res = await T.probe('http://127.0.0.1:1'); // port 1 — guaranteed closed
  assert.equal(res.ok, false);
  assert.equal(res.reachable, false);
  assert.equal(res.mode, 'unavailable');
  ok('probe fail-closed on dead endpoint');
}

// ---- transcribeBlob fail-closed ----
{
  const res = await T.transcribeBlob(new Blob([new Uint8Array(64)]), { timeoutMs: 3000 });
  // URL defaults to :8791 — if a daemon IS running this may succeed; assert shape only
  assert.equal(typeof res.ok, 'boolean');
  if (!res.ok) assert.ok(res.error, 'error message present');
  ok('transcribeBlob shape + fail-closed');
}

// ---- mock HTTP server: probe (valid vs wrong service) + transcribeBlob (lang encoding, 200/400) ----
{
  let mode = 'healthy';
  let lastReq = null;
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      lastReq = { method: req.method, url: req.url, bytes: Buffer.concat(chunks).length };
      if (req.url === '/health') {
        if (mode === 'wrong') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, service: 'something-else' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, service: 'construct-u-tinyasr-sttd', version: '0.2.0', langs: ['en'], default_lang: 'en', model: 'm.tzf', lid: true, para: false }));
        return;
      }
      if (req.url.startsWith('/transcribe')) {
        if (mode === 'err400') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'bad wav' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, text: 'hello offline', words: [{ text: 'hello', start: 0, end: 0.3 }], lang: 'en', audio_s: 0.5, elapsed_ms: 42, rtf: 0.084 }));
        return;
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const hOk = await T.probe(base);
    assert.equal(hOk.ok, true);
    assert.equal(hOk.lid, true);
    mode = 'wrong';
    const hWrong = await T.probe(base);
    assert.equal(hWrong.ok, false);
    assert.equal(hWrong.reachable, true);
    ok('probe distinguishes healthy daemon vs wrong service');

    mode = 'healthy';
    T.setUrl(base);
    const wav = T._encodeWav(new Float32Array(1600), 16000);
    const tx = await T.transcribeBlob(wav, { lang: 'en-US' });
    assert.equal(tx.ok, true);
    assert.equal(tx.text, 'hello offline');
    assert.equal(lastReq.url, '/transcribe?lang=en-US');
    assert.ok(lastReq.bytes > 44);
    mode = 'err400';
    const txErr = await T.transcribeBlob(wav);
    assert.equal(txErr.ok, false);
    assert.equal(txErr.error, 'bad wav');
    ok('transcribeBlob mock HTTP round-trip + error JSON');

    // ---- MediaRecorder async stop flush, re-entrancy guard & cancelRecording resolution ----
    mode = 'healthy';
    const origNav = globalThis.navigator;
    const origMR = globalThis.MediaRecorder;
    const origAC = globalThis.AudioContext;
    let emitOnStop = true;
    const fakeStream = { getTracks: () => [{ stop() {} }] };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { mediaDevices: { getUserMedia: async () => fakeStream } },
    });
    globalThis.AudioContext = class {
      async decodeAudioData() {
        return { length: 1600, numberOfChannels: 1, sampleRate: 16000, getChannelData: () => new Float32Array(1600) };
      }
      async close() {}
    };
    globalThis.MediaRecorder = class {
      static isTypeSupported() { return false; }
      constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
      start() { this.state = 'recording'; }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        setTimeout(() => {
          if (emitOnStop && this.ondataavailable) this.ondataavailable({ data: new Blob([new Uint8Array([1, 2, 3, 4])]) });
          if (this.onstop) this.onstop();
        }, 15);
      }
    };
    try {
      const p1 = T.recordAndTranscribe({ maxMs: 35 });
      await new Promise((r) => setTimeout(r, 5));
      const busy = await T.recordAndTranscribe({ maxMs: 35 });
      assert.equal(busy.ok, false);
      assert.equal(busy.mode, 'busy');
      const r1 = await p1;
      assert.equal(r1.ok, true, `expected async final chunk captured, got: ${JSON.stringify(r1)}`);
      assert.equal(r1.text, 'hello offline');
      ok('MediaRecorder async final chunk flush + re-entrancy guard');

      emitOnStop = false;
      const pCancel = T.recordAndTranscribe({ maxMs: 5000 });
      await new Promise((r) => setTimeout(r, 10));
      T.cancelRecording();
      const rCancel = await pCancel;
      assert.equal(rCancel.ok, false);
      assert.equal(rCancel.cancelled, true);
      assert.equal(T.isRecording(), false);
      ok('cancelRecording resolves Promise cleanly');
    } finally {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: origNav });
      globalThis.MediaRecorder = origMR;
      globalThis.AudioContext = origAC;
    }
  } finally {
    T.setUrl('');
    srv.close();
  }
}

// ---- live daemon round-trip (opt-in via env) ----
const url = process.env.TINYASR_TEST_URL || 'http://127.0.0.1:8791';
const wavPath = process.env.TINYASR_TEST_WAV || '';
if (wavPath && existsSync(wavPath)) {
  const health = await T.probe(url);
  if (health.ok) {
    T.setUrl(url);
    const wavBlob = new Blob([readFileSync(wavPath)]);
    const res = await T.transcribeBlob(wavBlob, { timeoutMs: 300000 });
    assert.equal(res.ok, true, `transcribe failed: ${res.error}`);
    assert.ok(res.text && res.text.length > 0, 'empty transcript');
    assert.ok(Array.isArray(res.words) && res.words.length > 0, 'no words');
    assert.ok(res.audio_s > 0 && res.elapsed_ms > 0);
    console.log(`  LIVE: "${res.text.slice(0, 120)}" (lang=${res.lang}, audio=${res.audio_s}s, rtf=${res.rtf})`);
    ok('live daemon round-trip (real speech)');
  } else {
    console.log('  SKIP live test (daemon not reachable at ' + url + ')');
  }
} else {
  console.log('  SKIP live test (set TINYASR_TEST_WAV=/path/to/speech.wav)');
}

console.log(`\n${passed} checks passed`);
