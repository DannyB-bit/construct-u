// tinyasr-client.js tests — run: node voice/tinyasr-sttd/test/client.test.mjs
// Pure-function tests always run; the live daemon test runs when the daemon is
// reachable at TINYASR_TEST_URL (default http://127.0.0.1:8791) and a WAV is given
// via TINYASR_TEST_WAV. Zero dependencies — plain node:assert.
import { readFileSync, existsSync } from 'node:fs';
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
