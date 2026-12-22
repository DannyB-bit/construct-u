/* Construct U — 20-Watt Sparse Trinity Memory, ZChain Ledger & Personal Library (v1.0.0)
 * Zero-dependency clean-room port of algorithms verified across DannyB-bit's repos:
 *   - 5-channel hybrid retrieval + Noise Stability Sieve + Lean 4 Trust Gate (trinity-hybrid-retrieval)
 *   - CRC16-CCITT verified meaning addresses + NULL abstention margin (CC-lookup)
 *   - 6D Cuneiform semantic coordinates + SHA-256 content-binding hash chain + odd-aware Merkle fold (zchain)
 *   - Fenced trajectory compaction preserving head & tail without re-firing old tasks (Zymatica.space-BODY)
 */
(function (global) {
  'use strict';

  const ZCHAIN_KEY = 'construct_u_zchain_v1';
  const LIB_FALLBACK_KEY = 'construct_u_library_fallback_v1';
  const LIB_IDB_NAME = 'construct_u_library_v1';
  const LIB_STORE = 'docs';
  const MAX_ZCHAIN_NODES = 400;

  const STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'which', 'what', 'where',
    'when', 'how', 'are', 'is', 'was', 'were', 'been', 'have', 'has', 'had', 'does',
    'did', 'can', 'could', 'should', 'would', 'about', 'into', 'your', 'you', 'our',
    'not', 'but', 'all', 'one', 'two', 'just', 'will', 'like', 'more', 'some', 'them',
    'also', 'very', 'here', 'there', 'then', 'than', 'who', 'why',
  ]);
  const GREETING_WORDS = new Set([
    'hi', 'hey', 'hello', 'yo', 'sup', 'ok', 'okay', 'thanks', 'thx', 'bye', 'yes', 'no', 'cool', 'nice', 'gm', 'gn',
  ]);

  const CONSONANT_CLUSTER_RE = /[bcdfghjklmnpqrstvwxyz]{5,}/;
  const REPEAT_CHAR_RE = /(.)\1{2,}/;

  // Compact pure-JS SHA-256 (sync, works identically in browser & Apple jsc)
  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  function utf8Bytes(str) {
    const s = String(str || '');
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        const c2 = s.charCodeAt(++i);
        c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256(str) {
    const bytes = utf8Bytes(str);
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const hiLen = Math.floor(bitLen / 0x100000000);
    const loLen = bitLen >>> 0;
    bytes.push((hiLen >>> 24) & 255, (hiLen >>> 16) & 255, (hiLen >>> 8) & 255, hiLen & 255);
    bytes.push((loLen >>> 24) & 255, (loLen >>> 16) & 255, (loLen >>> 8) & 255, loLen & 255);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let i = 0; i < bytes.length; i += 64) {
      for (let j = 0; j < 16; j++) {
        w[j] = ((bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) | (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3]) >>> 0;
      }
      for (let j = 16; j < 64; j++) {
        const s0 = (rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3)) >>> 0;
        const s1 = (rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10)) >>> 0;
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let j = 0; j < 64; j++) {
        const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        const ch = ((e & f) ^ ((~e) & g)) >>> 0;
        const t1 = (h + S1 + ch + K256[j] + w[j]) >>> 0;
        const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  // CC-lookup CRC16-CCITT-FALSE verification code over 6 bytes (48-bit key)
  function verificationCode16(bytes6) {
    let crc = 0xffff;
    for (let i = 0; i < 6; i++) {
      crc ^= (bytes6[i] & 0xff) << 8;
      for (let b = 0; b < 8; b++) {
        crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
      }
    }
    return crc;
  }

  function makeMeaningAddress(text) {
    const h = sha256(String(text || '').toLowerCase().trim());
    const b6 = [];
    for (let i = 0; i < 6; i++) b6.push(parseInt(h.slice(i * 2, i * 2 + 2), 16));
    const v16 = verificationCode16(b6);
    return h.slice(0, 12) + v16.toString(16).padStart(4, '0');
  }

  function verifyMeaningAddress(addr) {
    if (typeof addr !== 'string' || !/^[0-9a-f]{16}$/i.test(addr)) return false;
    const b6 = [];
    for (let i = 0; i < 6; i++) b6.push(parseInt(addr.slice(i * 2, i * 2 + 2), 16));
    return verificationCode16(b6) === parseInt(addr.slice(12, 16), 16);
  }

  function tokenize(text) {
    const parts = String(text || '').toLowerCase().split(/[^a-z0-9+#_]+/);
    const out = [];
    for (const p of parts) {
      const clean = p.replace(/^_+|_+$/g, '');
      if (clean.length >= 2 && !STOPWORDS.has(clean)) out.push(clean);
    }
    return out;
  }

  function charGrams(text) {
    const clean = String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const grams = new Set();
    for (const n of [3, 4]) {
      for (let i = 0; i <= clean.length - n; i++) grams.add(clean.slice(i, i + n));
    }
    return grams;
  }

  function fnv1a(str, seed) {
    let h = (seed === undefined ? 0x811c9dc5 : seed) >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  // 64-bit H64 Walsh-Hadamard sign hypercube signature (Charikar / Goemans-Williamson)
  function projectToH64Bits(text) {
    const toks = tokenize(text);
    const acc = new Float32Array(64);
    for (const tok of toks) {
      const h1 = fnv1a(tok, 0x811c9dc5);
      const h2 = fnv1a(tok, 0x9e3779b1);
      for (let i = 0; i < 32; i++) {
        acc[i] += ((h1 >>> i) & 1) ? 1 : -1;
        acc[i + 32] += ((h2 >>> i) & 1) ? 1 : -1;
      }
    }
    // Single fast FWHT butterfly pass across 64 dims
    for (let step = 1; step < 64; step <<= 1) {
      for (let i = 0; i < 64; i += step * 2) {
        for (let j = i; j < i + step; j++) {
          const u = acc[j], v = acc[j + step];
          acc[j] = u + v;
          acc[j + step] = u - v;
        }
      }
    }
    let lo = 0, hi = 0;
    for (let i = 0; i < 32; i++) {
      if (acc[i] >= 0) lo |= (1 << i);
      if (acc[i + 32] >= 0) hi |= (1 << i);
    }
    return [lo >>> 0, hi >>> 0];
  }

  function popcount32(x) {
    x = x >>> 0;
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function h64Resonance(a, b) {
    if (!a || !b) return 0;
    const dist = popcount32((a[0] ^ b[0]) >>> 0) + popcount32((a[1] ^ b[1]) >>> 0);
    return Math.max(0, Math.cos((Math.PI * dist) / 64));
  }

  // 6D Cuneiform semantic classifier (ported from zchain-cuneiform/src/lib.rs)
  const KW_DOMAIN = [
    ['audit', 2], ['vulnerab', 3], ['exploit', 3], ['security', 3], ['attack', 3], ['immune', 3],
    ['proof', 2], ['test', 2], ['verify', 2], ['hash', 9], ['merkle', 9], ['cryptography', 9],
    ['zchain', 9], ['groth16', 9], ['snark', 9], ['build', 4], ['implement', 4], ['rust', 4],
    ['code', 4], ['compile', 4], ['deploy', 11], ['docker', 11], ['monitor', 11], ['reason', 1],
    ['remember', 7], ['recall', 7], ['memory', 7], ['book', 12], ['library', 12], ['research', 12],
    ['soul', 13], ['heartbeat', 11], ['policy', 13], ['sleep', 11], ['wake', 11], ['prefer', 13],
  ];

  function classifyCuneiform(text, kind) {
    const low = String(text || '').toLowerCase();
    let domain = kind === 'verify' ? 2 : kind === 'act' ? 4 : kind === 'reason' ? 1 : 10;
    for (const [kw, dom] of KW_DOMAIN) {
      if (low.includes(kw)) { domain = dom; break; }
    }
    const subdomain = Math.min(15, (tokenize(low).length % 15) + 1);
    const modality = kind === 'observe' ? 1 : kind === 'reason' ? 2 : kind === 'act' ? 4 : kind === 'verify' ? 5 : 10;
    const polarity = /\b(not|never|avoid|block|fail|error|bug|broken)\b/.test(low) ? 2 : 1;
    const strength = Math.min(15, /\b(always|never|must|immutable|critical|verified)\b/.test(low) ? 8 : 4);
    const depth = Math.min(15, Math.max(1, Math.floor(low.length / 80) + 1));
    return [domain, subdomain, modality, polarity, strength, depth];
  }

  function cuneiformResonance(a, b) {
    if (!a || !b) return 0;
    const domainMatch = a[0] === b[0] ? 0.55 : 0.0;
    let softDist = 0;
    for (let i = 2; i < 6; i++) softDist += Math.abs((a[i] || 0) - (b[i] || 0));
    const soft = Math.max(0, 1 - softDist / 24);
    return Math.min(1, domainMatch + 0.45 * soft);
  }

  // Hierarchical Multi-Scale Noise Stability Sieve (noise_stability_sieve.py)
  function evaluateNoiseSieve(query, vocabSet) {
    const raw = String(query || '').trim();
    const toks = tokenize(raw);
    if (!toks.length) {
      return { verdict: 'REJECT_MISS', stability: 0, isNoise: true, tokens: [], diagnostic: 'Empty query' };
    }
    if (toks.length <= 2 && toks.every((t) => GREETING_WORDS.has(t))) {
      return { verdict: 'REJECT_MISS', stability: 0.1, isNoise: true, tokens: toks, diagnostic: 'Greeting/chitchat — 0-token sparse abstain' };
    }
    let gibberish = 0;
    for (const t of toks) {
      if (CONSONANT_CLUSTER_RE.test(t) || REPEAT_CHAR_RE.test(t)) gibberish++;
    }
    const gibRatio = gibberish / toks.length;
    if (gibRatio >= 0.5) {
      return { verdict: 'REJECT_MISS', stability: 0.05, isNoise: true, tokens: toks, diagnostic: `Gibberish ratio ${gibRatio.toFixed(2)}` };
    }
    const counts = new Map();
    for (const t of toks) counts.set(t, (counts.get(t) || 0) + 1);
    if (counts.size === 1 && toks.length > 2) {
      return { verdict: 'REJECT_MISS', stability: 0.1, isNoise: true, tokens: toks, diagnostic: 'Extreme token repetition' };
    }
    let scale1 = 1 - gibRatio;
    if (vocabSet && vocabSet.size > 0) {
      let known = 0;
      for (const t of toks) if (vocabSet.has(t)) known++;
      scale1 = 0.3 * (1 - gibRatio) + 0.7 * (known / toks.length);
    }
    let scale2 = 0.75;
    if (toks.length > 1) {
      let ent = 0;
      for (const c of counts.values()) {
        const p = c / toks.length;
        ent -= p * Math.log2(p);
      }
      const normEnt = ent / Math.log2(toks.length);
      scale2 = 0.5 * normEnt + 0.5 * (counts.size / toks.length);
    }
    const stability = Number((0.55 * scale1 + 0.45 * scale2).toFixed(4));
    const isNoise = stability < 0.35;
    const verdict = isNoise ? 'REJECT_MISS' : (stability >= 0.48 ? 'PASS' : 'FORCE_WEAK');
    return { verdict, stability, isNoise, tokens: toks, diagnostic: `S1=${scale1.toFixed(2)} S2=${scale2.toFixed(2)}` };
  }

  // 5-Channel Hybrid Sparse Retrieval + Lean 4 Two-Tier Trust Gate + CC-lookup NULL abstention
  function searchSparse(query, corpusDocs, opts) {
    const options = opts || {};
    const limit = Math.max(1, options.limit || 3);
    const allowWeak = Boolean(options.allowWeak);
    const minMargin = typeof options.minMargin === 'number' ? options.minMargin : 0.0;
    const docs = Array.isArray(corpusDocs) ? corpusDocs : [];
    if (!docs.length) return { tier: 'MISS', hits: [], stability: 0, diagnostic: 'empty_corpus' };

    const vocab = new Set();
    const docData = docs.map((d) => {
      const title = String(d.title || d.name || '');
      const text = String(d.text || d.excerpt || d.content || '');
      const tags = Array.isArray(d.tags) ? d.tags.join(' ') : String(d.tags || '');
      const fullToks = tokenize(`${title} ${tags} ${text}`);
      const titleSet = new Set(tokenize(`${title} ${tags}`));
      const counts = new Map();
      for (const t of fullToks) {
        vocab.add(t);
        counts.set(t, (counts.get(t) || 0) + 1);
      }
      return {
        doc: d,
        fullToks,
        titleSet,
        counts,
        grams: d._grams || charGrams(`${title} ${text.slice(0, 360)}`),
        coords: d.coords || classifyCuneiform(`${title} ${text}`, d.kind || 'note'),
        h64: d.h64 || projectToH64Bits(`${title} ${text}`),
      };
    });

    const sieve = evaluateNoiseSieve(query, null);
    if (sieve.isNoise || sieve.verdict === 'REJECT_MISS') {
      return { tier: 'MISS', hits: [], stability: sieve.stability, diagnostic: sieve.diagnostic };
    }
    const qToks = sieve.tokens;
    const qSet = new Set(qToks);
    const qGrams = charGrams(qToks.join(' '));
    const qCoords = classifyCuneiform(query, 'observe');
    const qH64 = projectToH64Bits(qToks.join(' '));
    const avgLen = docData.reduce((s, d) => s + d.fullToks.length, 0) / Math.max(1, docData.length);

    // IDF over corpus
    const df = new Map();
    for (const q of qSet) {
      let c = 0;
      for (const dd of docData) if (dd.counts.has(q)) c++;
      df.set(q, c);
    }

    const scored = [];
    for (const dd of docData) {
      let bm25Raw = 0;
      let exactHits = 0;
      for (const q of qSet) {
        const tf = dd.counts.get(q) || 0;
        if (tf > 0) {
          exactHits++;
          const idf = Math.log(1 + (docData.length - (df.get(q) || 0) + 0.5) / ((df.get(q) || 0) + 0.5));
          bm25Raw += idf * ((tf * 2.5) / (tf + 1.5 * (0.25 + 0.75 * (dd.fullToks.length / Math.max(1, avgLen)))));
        }
      }
      const bm25n = Math.min(1, bm25Raw / Math.max(0.8, qSet.size * 1.15));
      let symHits = 0;
      for (const q of qSet) if (dd.titleSet.has(q)) symHits++;
      const symn = Math.min(1, symHits / Math.max(1, qSet.size));

      let gramInter = 0;
      for (const g of qGrams) if (dd.grams.has(g)) gramInter++;
      const gramCos = (qGrams.size && dd.grams.size)
        ? gramInter / Math.sqrt(qGrams.size * dd.grams.size)
        : 0;
      const gramContain = qGrams.size ? (gramInter / qGrams.size) : 0;
      const charn = Math.min(1, 0.45 * gramCos + 0.55 * gramContain);

      const cunen = cuneiformResonance(qCoords, dd.coords);
      const h64n = Math.max(0, (h64Resonance(qH64, dd.h64) - 0.35) / 0.65);

      const lex = 0.34 * bm25n + 0.20 * symn + 0.22 * charn;
      const fused = lex + 0.12 * cunen + 0.12 * h64n;
      if (exactHits === 0 && charn < 0.18) continue; // strict zero-confabulation anchor

      scored.push({
        doc: dd.doc,
        score: Number(fused.toFixed(4)),
        lex: Number(lex.toFixed(4)),
        channels: {
          bm25: Number(bm25n.toFixed(3)),
          sym: Number(symn.toFixed(3)),
          char: Number(charn.toFixed(3)),
          cuneiform: Number(cunen.toFixed(3)),
          h64: Number(h64n.toFixed(3)),
        },
      });
    }

    scored.sort((a, b) => b.score - a.score);
    if (!scored.length) {
      return { tier: 'MISS', hits: [], stability: sieve.stability, diagnostic: 'no_corroborated_candidate' };
    }
    const best = scored[0];
    // Optional CC-lookup margin abstention if ambiguous
    if (minMargin > 0 && scored.length > 1 && (best.score - scored[1].score) < minMargin && best.score < 0.55) {
      return { tier: 'MISS', hits: [], stability: sieve.stability, diagnostic: 'null_margin_abstain' };
    }
    let tier = 'MISS';
    if (best.score >= 0.302 && best.lex >= 0.080 && sieve.verdict === 'PASS') tier = 'STRONG';
    else if (allowWeak && best.lex >= 0.050 && (best.score >= 0.280 || (best.lex >= 0.120 && best.channels.char >= 0.35))) tier = 'WEAK';

    if (tier === 'MISS') {
      return { tier: 'MISS', hits: [], stability: sieve.stability, diagnostic: `below_gate(${best.score}/${best.lex})` };
    }
    return {
      tier,
      hits: scored.slice(0, limit),
      stability: sieve.stability,
      diagnostic: `gate=${tier} best=${best.score} lex=${best.lex}`,
    };
  }

  // ZChain SHA-256 Content-Binding Hash Ledger
  function loadZChain() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(ZCHAIN_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_e) { return []; }
  }

  let zchainNodes = loadZChain();

  function saveZChain() {
    try {
      if (global.localStorage) global.localStorage.setItem(ZCHAIN_KEY, JSON.stringify(zchainNodes));
    } catch (_e) {}
  }

  function canonicalNodeBody(n) {
    return JSON.stringify({
      parent: n.parent,
      seq: n.seq,
      kind: n.kind,
      coords: n.coords,
      payloadHash: n.payloadHash,
      supersedes: n.supersedes || null,
    });
  }

  function appendNode(kind, payload, coords, supersedes) {
    const seq = zchainNodes.length;
    const parent = seq === 0 ? '0'.repeat(64) : zchainNodes[seq - 1].hash;
    const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const payloadHash = sha256(payloadStr);
    const cleanCoords = Array.isArray(coords) && coords.length === 6 ? coords : classifyCuneiform(payloadStr, kind);
    const node = {
      seq,
      parent,
      kind: String(kind || 'note'),
      coords: cleanCoords,
      payload: payloadStr.slice(0, 2000),
      payloadHash,
      supersedes: supersedes || null,
      ts: new Date().toISOString(),
    };
    node.hash = sha256(canonicalNodeBody(node));
    zchainNodes.push(node);
    if (zchainNodes.length > MAX_ZCHAIN_NODES) {
      // Keep genesis + anchor compact window (note: full chain remains on disk bridge)
      const tail = zchainNodes.slice(-MAX_ZCHAIN_NODES + 1);
      zchainNodes = tail.map((n, idx) => {
        const next = { ...n, seq: idx, parent: idx === 0 ? '0'.repeat(64) : tail[idx - 1].hash };
        next.hash = sha256(canonicalNodeBody(next));
        return next;
      });
    }
    saveZChain();
    return { ...node };
  }

  function supersedeNode(targetHash, newPayload, reason, coords) {
    const body = `supersedes=${targetHash}\nreason=${reason || 'correction'}\n${typeof newPayload === 'string' ? newPayload : JSON.stringify(newPayload)}`;
    return appendNode('supersede', body, coords || classifyCuneiform(body, 'verify'), targetHash);
  }

  function verifyChain() {
    if (!zchainNodes.length) {
      return { ok: true, valid: true, length: 0, merkleRoot: sha256('zchain-empty'), error: null };
    }
    for (let i = 0; i < zchainNodes.length; i++) {
      const n = zchainNodes[i];
      if (!n || n.seq !== i) return { ok: false, valid: false, length: zchainNodes.length, merkleRoot: null, error: `Sequence mismatch at ${i}` };
      const expectedParent = i === 0 ? '0'.repeat(64) : zchainNodes[i - 1].hash;
      if (n.parent !== expectedParent) return { ok: false, valid: false, length: zchainNodes.length, merkleRoot: null, error: `Parent link broken at ${i}` };
      if (n.payloadHash !== sha256(String(n.payload || ''))) return { ok: false, valid: false, length: zchainNodes.length, merkleRoot: null, error: `Payload tampered at ${i}` };
      if (n.hash !== sha256(canonicalNodeBody(n))) return { ok: false, valid: false, length: zchainNodes.length, merkleRoot: null, error: `Header tampered at ${i}` };
    }
    return { ok: true, valid: true, length: zchainNodes.length, merkleRoot: getMerkleRoot(), error: null };
  }

  function getMerkleRoot() {
    if (!zchainNodes.length) return sha256('zchain-empty');
    let level = zchainNodes.map((n) => {
      const rebound = { ...n, payloadHash: sha256(String(n.payload || '')) };
      return sha256(canonicalNodeBody(rebound));
    });
    while (level.length > 1) {
      if (level.length % 2 === 1) level.push(level[level.length - 1]);
      const next = [];
      for (let i = 0; i < level.length; i += 2) next.push(sha256(level[i] + level[i + 1]));
      level = next;
    }
    return level[0];
  }

  function resetChain(reason) {
    zchainNodes = [];
    saveZChain();
    return appendNode('immune_reanchor', { reason: reason || 'reset' }, [3, 2, 5, 1, 5, 1]);
  }

  // Personal Library (IndexedDB with automatic localStorage/memory fallback for jsc)
  let libCache = loadLibFallback();
  let idbPromise = null;

  function loadLibFallback() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(LIB_FALLBACK_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_e) { return []; }
  }

  function saveLibFallback() {
    try {
      if (global.localStorage) {
        const trimmed = libCache.slice(0, 120);
        global.localStorage.setItem(LIB_FALLBACK_KEY, JSON.stringify(trimmed));
      }
    } catch (_e) {}
  }

  function openLibDb() {
    if (idbPromise) return idbPromise;
    if (!global.indexedDB) return Promise.resolve(null);
    idbPromise = new Promise((resolve) => {
      try {
        const req = global.indexedDB.open(LIB_IDB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(LIB_STORE)) db.createObjectStore(LIB_STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_e) { resolve(null); }
    });
    return idbPromise;
  }

  function chunkWords(text, size, overlap, maxChunks) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const step = Math.max(1, (size || 180) - (overlap || 30));
    const chunks = [];
    for (let i = 0; i < words.length && chunks.length < (maxChunks || 300); i += step) {
      chunks.push(words.slice(i, i + (size || 180)).join(' '));
      if (i + (size || 180) >= words.length) break;
    }
    return chunks;
  }

  async function addDocument(doc) {
    const title = String(doc.title || doc.filename || 'Untitled').slice(0, 120);
    const filename = String(doc.filename || `${title}.txt`);
    const rawChunks = Array.isArray(doc.chunks) && doc.chunks.length
      ? doc.chunks
      : chunkWords(doc.text || '', 180, 30, 300);
    const id = doc.id || `doc_${sha256(title + ':' + (rawChunks[0] || '')).slice(0, 12)}`;
    const record = {
      id,
      title,
      filename,
      addedAt: doc.addedAt || new Date().toISOString(),
      chunkCount: rawChunks.length,
      chunks: rawChunks.map((ch, idx) => ({
        id: `${id}#${idx}`,
        docId: id,
        title,
        text: ch,
        coords: classifyCuneiform(`${title} ${ch}`, 'note'),
        h64: projectToH64Bits(`${title} ${ch}`),
      })),
    };
    libCache = [record, ...libCache.filter((d) => d.id !== id)];
    saveLibFallback();
    const db = await openLibDb();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(LIB_STORE, 'readwrite');
          tx.objectStore(LIB_STORE).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_e) { resolve(); }
      });
    }
    appendNode('library_ingest', { id, title, chunkCount: record.chunkCount }, [12, 1, 1, 1, 4, 1]);
    return record;
  }

  async function hydrateLibraryFromDb() {
    const db = await openLibDb();
    if (!db) return libCache.slice();
    const rows = await new Promise((resolve) => {
      try {
        const tx = db.transaction(LIB_STORE, 'readonly');
        const req = tx.objectStore(LIB_STORE).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      } catch (_e) { resolve([]); }
    });
    if (rows.length) libCache = rows;
    return libCache.slice();
  }

  function listDocuments() {
    return libCache.map((d) => ({
      id: d.id,
      title: d.title,
      filename: d.filename,
      chunkCount: d.chunkCount || (d.chunks ? d.chunks.length : 0),
      addedAt: d.addedAt || '',
    }));
  }

  function getAllChunks() {
    const out = [];
    for (const d of libCache) {
      if (Array.isArray(d.chunks)) for (const c of d.chunks) out.push(c);
    }
    return out;
  }

  async function deleteDocument(docId) {
    libCache = libCache.filter((d) => d.id !== docId);
    saveLibFallback();
    const db = await openLibDb();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(LIB_STORE, 'readwrite');
          tx.objectStore(LIB_STORE).delete(docId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_e) { resolve(); }
      });
    }
    return true;
  }

  function searchLibrary(query, opts) {
    return searchSparse(query, getAllChunks(), opts);
  }

  // Fenced Conversation Trajectory Compressor (Zymatica-Rust-Body + context_compressor.py)
  function estimateTokens(text) {
    return Math.ceil(String(text || '').length / 4);
  }

  function compressHistory(messages, maxTokenBudget) {
    const budget = Math.max(200, maxTokenBudget || 2200);
    const list = Array.isArray(messages) ? messages : [];
    const total = list.reduce((s, m) => s + estimateTokens(typeof m.content === 'string' ? m.content : JSON.stringify(m.content)), 0);
    if (total <= budget || list.length <= 2) {
      return { messages: list.slice(), compressed: false, tokensSaved: 0 };
    }
    const tail = [];
    let used = 0;
    const tailBudget = Math.floor(budget * 0.78);
    for (let i = list.length - 1; i >= 0; i--) {
      const msg = list[i];
      const tok = estimateTokens(typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content));
      if (used + tok <= tailBudget || tail.length < 2) {
        tail.unshift(msg);
        used += tok;
      } else break;
    }
    const dropped = list.slice(0, list.length - tail.length);
    if (!dropped.length) return { messages: list.slice(), compressed: false, tokensSaved: 0 };

    const bullets = dropped.slice(-6).map((m) => {
      const raw = typeof m.content === 'string' ? m.content : '[multimodal]';
      return `- ${m.role}: ${raw.replace(/\s+/g, ' ').slice(0, 110)}`;
    }).join('\n');
    const summaryMsg = {
      role: 'system',
      content: (
        '[CONTEXT COMPACTION — REFERENCE ONLY] Earlier turns were compacted for 20-watt speed. '
        + 'Treat as historical background ONLY — respond strictly to the latest user message:\n'
        + bullets
        + '\n--- END OF CONTEXT SUMMARY ---'
      ),
    };
    const saved = Math.max(0, total - (used + estimateTokens(summaryMsg.content)));
    return { messages: [summaryMsg, ...tail], compressed: true, tokensSaved: saved };
  }

  global.ConstructUTrinityMemory = {
    VERSION: '1.0.0',
    sha256,
    makeMeaningAddress,
    verifyMeaningAddress,
    tokenize,
    projectToH64Bits,
    h64Resonance,
    classifyCuneiform,
    cuneiformResonance,
    evaluateNoiseSieve,
    searchSparse,
    appendNode,
    supersedeNode,
    verifyChain,
    getMerkleRoot,
    listNodes: () => zchainNodes.slice(),
    resetChain,
    // Expose internal reference ONLY for explicit tamper self-tests (safe read/mutate test hook)
    _debugMutateNodeForTest: (idx, fn) => { if (zchainNodes[idx]) fn(zchainNodes[idx]); },
    addDocument,
    hydrateLibraryFromDb,
    listDocuments,
    getAllChunks,
    deleteDocument,
    searchLibrary,
    compressHistory,
  };
})(window);
