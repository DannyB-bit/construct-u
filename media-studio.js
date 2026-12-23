(function (global) {
  'use strict';

  // Pure-JS Zero-Dependency GIF89a + PNG + SVG Media Studio for Construct U
  // Allows ANY local or cloud LLM to render real downloadable animated GIFs, PNGs, and SVGs
  // directly inside the Left Panel Media Studio + inline in chat!

  const MAX_ITEMS = 24;
  const items = [];
  const listeners = new Set();

  function emit() {
    listeners.forEach((fn) => { try { fn(items.slice()); } catch (_e) { } });
  }

  // Build fixed 256-color global palette: 6x6x6 RGB color cube (216) + 40 grayscale ramps
  const PALETTE = new Uint8Array(256 * 3);
  (function buildPalette() {
    let idx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          PALETTE[idx * 3] = Math.round((r * 255) / 5);
          PALETTE[idx * 3 + 1] = Math.round((g * 255) / 5);
          PALETTE[idx * 3 + 2] = Math.round((b * 255) / 5);
          idx++;
        }
      }
    }
    for (let k = 0; k < 40; k++) {
      const v = Math.round((k * 255) / 39);
      PALETTE[idx * 3] = v;
      PALETTE[idx * 3 + 1] = v;
      PALETTE[idx * 3 + 2] = v;
      idx++;
    }
  })();

  function rgbToIndex(r, g, b) {
    // Fast perceptual check for near-grayscale pixels -> use smooth 40-step ramp
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
    if (mx - mn <= 8) {
      const gray = (r * 77 + g * 150 + b * 29) >> 8;
      return 216 + Math.min(39, Math.round((gray * 39) / 255));
    }
    const ri = Math.round((r * 5) / 255);
    const gi = Math.round((g * 5) / 255);
    const bi = Math.round((b * 5) / 255);
    return ri * 36 + gi * 6 + bi;
  }

  function lzwEncode(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    const maxTable = 4096;

    // Flat dictionary keyed by (prefix << 8) | suffix -> code
    const dict = new Map();
    const out = [];
    let bitBuf = 0;
    let bitCount = 0;
    const subBlock = [];

    function flushSubBlock() {
      if (subBlock.length > 0) {
        out.push(subBlock.length);
        for (let i = 0; i < subBlock.length; i++) out.push(subBlock[i]);
        subBlock.length = 0;
      }
    }
    function writeCode(code) {
      bitBuf |= (code << bitCount);
      bitCount += codeSize;
      while (bitCount >= 8) {
        subBlock.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
        if (subBlock.length === 255) flushSubBlock();
      }
    }

    writeCode(clearCode);
    if (indices.length === 0) {
      writeCode(eoiCode);
    } else {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          writeCode(prefix);
          if (nextCode < maxTable) {
            dict.set(key, nextCode++);
            if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
          } else {
            writeCode(clearCode);
            dict.clear();
            codeSize = minCodeSize + 1;
            nextCode = eoiCode + 1;
          }
          prefix = k;
        }
      }
      writeCode(prefix);
      writeCode(eoiCode);
    }
    if (bitCount > 0) {
      subBlock.push(bitBuf & 0xff);
    }
    flushSubBlock();
    out.push(0); // block terminator
    return out;
  }

  function encodeGif(rgbaFrames, width, height, fps) {
    const bytes = [];
    const pushStr = (s) => { for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i)); };
    const push16 = (v) => { bytes.push(v & 0xff, (v >> 8) & 0xff); };
    const delayCs = Math.max(2, Math.round(100 / Math.max(1, Math.min(30, fps || 12))));

    // Header + Logical Screen Descriptor
    pushStr('GIF89a');
    push16(width);
    push16(height);
    bytes.push(0xf7, 0x00, 0x00); // GCT flag=1, color res=7, sort=0, size=7 (256 colors)
    for (let i = 0; i < PALETTE.length; i++) bytes.push(PALETTE[i]);

    // Netscape 2.0 Application Extension (infinite loop)
    bytes.push(0x21, 0xff, 0x0b);
    pushStr('NETSCAPE2.0');
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

    const indexed = new Uint8Array(width * height);
    for (let f = 0; f < rgbaFrames.length; f++) {
      const rgba = rgbaFrames[f];
      for (let p = 0, q = 0; p < indexed.length; p++, q += 4) {
        indexed[p] = rgbToIndex(rgba[q], rgba[q + 1], rgba[q + 2]);
      }
      // Graphic Control Extension
      bytes.push(0x21, 0xf9, 0x04, 0x04);
      push16(delayCs);
      bytes.push(0x00, 0x00);
      // Image Descriptor
      bytes.push(0x2c);
      push16(0); push16(0);
      push16(width); push16(height);
      bytes.push(0x00); // no local color table
      // LZW Image Data
      bytes.push(8); // minCodeSize = 8
      const lzw = lzwEncode(indexed, 8);
      for (let i = 0; i < lzw.length; i++) bytes.push(lzw[i]);
    }
    bytes.push(0x3b); // GIF Trailer

    const u8 = new Uint8Array(bytes);
    let bin = '';
    const chunk = 8192;
    for (let i = 0; i < u8.length; i += chunk) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return {
      dataUrl: 'data:image/gif;base64,' + btoa(bin),
      bytes: u8.length,
    };
  }

  function sanitizeSvg(svg) {
    return String(svg || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
  }

  function addItem(item) {
    items.unshift(item);
    if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
    emit();
    return item;
  }

  function removeItem(id) {
    const idx = items.findIndex((x) => x.id === id);
    if (idx >= 0) {
      items.splice(idx, 1);
      emit();
    }
  }

  function renderMedia(opts) {
    const format = String((opts && opts.format) || 'gif').toLowerCase();
    const title = String((opts && opts.title) || (format === 'gif' ? 'animation' : 'graphic')).trim() || 'media';
    const code = String((opts && opts.code) || '').trim();
    const id = `media-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    if (!code) return { ok: false, error: 'Empty drawing code / SVG payload.' };

    if (format === 'svg' || (/^\s*<svg[\s>]/i.test(code) && format !== 'gif' && format !== 'png')) {
      const clean = sanitizeSvg(code);
      const dataUrl = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(clean)));
      const item = addItem({
        id, title, format: 'svg', width: opts.width || 400, height: opts.height || 300,
        frames: 1, fps: 1, bytes: clean.length, dataUrl, source: 'agent', createdAt: new Date().toISOString(),
      });
      return { ok: true, item };
    }

    const isGif = format === 'gif';
    const w = Math.max(64, Math.min(isGif ? 480 : 1024, Number(opts.width) || (isGif ? 320 : 512)));
    const h = Math.max(64, Math.min(isGif ? 360 : 768, Number(opts.height) || (isGif ? 240 : 384)));
    const frames = isGif ? Math.max(2, Math.min(48, Number(opts.frames) || 20)) : 1;
    const fps = isGif ? Math.max(1, Math.min(24, Number(opts.fps) || 12)) : 1;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { ok: false, error: 'Canvas 2D context unavailable.' };

    let cleanCode = code
      .replace(/^```[\w-]*\n?/i, '')
      .replace(/\n?```\s*$/i, '')
      .trim();

    // If the LLM wrapped drawing logic inside a named function (e.g. `function createFlower() { ... }`)
    // without calling it at top level, automatically invoke it so the image actually draws!
    const fnMatch = cleanCode.match(/^\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/m);
    if (fnMatch) {
      const fnName = fnMatch[1];
      const callRe = new RegExp(`\\b${fnName}\\s*\\(`, 'g');
      const occurrences = (cleanCode.match(callRe) || []).length;
      if (occurrences <= 1) {
        const params = fnMatch[2].trim();
        const args = params ? 'ctx, w, h, frame, totalFrames, t' : '';
        cleanCode += `\n${fnName}(${args});`;
      }
    }

    const safeDoc = {
      getElementById: () => canvas,
      querySelector: () => canvas,
      createElement: (tag) => (String(tag || '').toLowerCase() === 'canvas' ? canvas : document.createElement(tag)),
    };

    let drawFn;
    try {
      // Nested block lets LLM boilerplate like `const ctx = canvas.getContext('2d'); const w = 160;`
      // shadow parameters cleanly without throwing SyntaxError: Identifier already declared.
      // eslint-disable-next-line no-new-func
      drawFn = new Function('ctx', 'w', 'h', 'frame', 'totalFrames', 't', 'canvas', 'document', `{\n${cleanCode}\n}`);
    } catch (err) {
      return { ok: false, error: `Canvas code syntax error: ${err.message}` };
    }

    try {
      if (!isGif) {
        ctx.clearRect(0, 0, w, h);
        drawFn(ctx, w, h, 0, 1, 0, canvas, safeDoc);
        const dataUrl = canvas.toDataURL('image/png');
        const item = addItem({
          id, title, format: 'png', width: w, height: h, frames: 1, fps: 1,
          bytes: Math.round((dataUrl.length * 3) / 4), dataUrl, source: 'agent', createdAt: new Date().toISOString(),
        });
        return { ok: true, item };
      }
      const rgbaFrames = [];
      for (let f = 0; f < frames; f++) {
        ctx.clearRect(0, 0, w, h);
        const t = frames > 1 ? f / frames : 0;
        drawFn(ctx, w, h, f, frames, t, canvas, safeDoc);
        rgbaFrames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data));
      }
      const enc = encodeGif(rgbaFrames, w, h, fps);
      const item = addItem({
        id, title, format: 'gif', width: w, height: h, frames, fps,
        bytes: enc.bytes, dataUrl: enc.dataUrl, source: 'agent', createdAt: new Date().toISOString(),
      });
      return { ok: true, item };
    } catch (err) {
      return { ok: false, error: `Canvas runtime error: ${err.message}` };
    }
  }

  function registerVisionImage(name, dataUrl) {
    if (!dataUrl || !String(dataUrl).startsWith('data:image/')) return null;
    const id = `vis-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const fmtM = String(dataUrl).match(/^data:image\/([a-z0-9+.-]+);/i);
    const fmt = fmtM ? fmtM[1].replace('jpeg', 'jpg') : 'png';
    return addItem({
      id, title: name || 'vision_input', format: fmt, width: 0, height: 0, frames: 1, fps: 1,
      bytes: Math.round((dataUrl.length * 3) / 4), dataUrl, source: 'vision', createdAt: new Date().toISOString(),
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Blob read failed'));
      reader.readAsDataURL(blob);
    });
  }

  async function tryLocalDiffusion(prompt, w, h) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1800);
    try {
      const r = await fetch('http://127.0.0.1:7860/sdapi/v1/txt2img', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, width: w, height: h, steps: 20, cfg_scale: 7 }),
        signal: ctrl.signal,
      });
      if (!r.ok) return null;
      const d = await r.json();
      const b64 = d && Array.isArray(d.images) && d.images[0];
      if (!b64) return null;
      return { dataUrl: `data:image/png;base64,${b64}`, format: 'png', engine: 'Local FLUX/SD (:7860)' };
    } catch (_e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function tryGeminiImagen(prompt, apiKey) {
    if (!apiKey) return null;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: { sampleCount: 1, aspectRatio: '1:1' },
      }),
    });
    if (!r.ok) return null;
    const d = await r.json();
    const b64 = d?.predictions?.[0]?.bytesBase64Encoded;
    const mime = d?.predictions?.[0]?.mimeType || 'image/png';
    if (!b64) return null;
    return { dataUrl: `data:${mime};base64,${b64}`, format: mime.includes('jpeg') ? 'jpg' : 'png', engine: 'Google Gemini Imagen 3' };
  }

  async function tryOpenAiImage(prompt, apiKey) {
    if (!apiKey) return null;
    const r = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: 'gpt-image-1', prompt, size: '1024x1024', n: 1 }),
    });
    if (!r.ok) return null;
    const d = await r.json();
    const first = d?.data?.[0];
    if (first?.b64_json) {
      return { dataUrl: `data:image/png;base64,${first.b64_json}`, format: 'png', engine: 'OpenAI gpt-image-1' };
    }
    if (first?.url) {
      return { dataUrl: first.url, format: 'png', engine: 'OpenAI gpt-image-1' };
    }
    return null;
  }

  async function tryPollinationsFlux(prompt, w, h) {
    const seed = Math.floor(Math.random() * 1000000);
    const enriched = `${prompt}, ultra detailed, photorealistic, studio lighting, high resolution`;
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(enriched)}?width=${w}&height=${h}&nologo=true&model=flux&seed=${seed}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const blob = await r.blob();
      const dataUrl = await blobToDataUrl(blob);
      const mime = blob.type || 'image/jpeg';
      return {
        dataUrl,
        format: mime.includes('png') ? 'png' : 'jpg',
        bytes: blob.size,
        engine: 'FLUX / Sana Photorealistic',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function generateImage(opts) {
    const o = opts || {};
    const prompt = String(o.prompt || '').trim();
    if (!prompt) return { ok: false, error: 'Empty image prompt.' };
    const title = String(o.title || prompt.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 32) || 'ai-image');
    const w = Math.max(256, Math.min(1024, Number(o.width) || 768));
    const h = Math.max(256, Math.min(1024, Number(o.height) || 768));
    const s = o.settings || {};
    const enginePref = String(s.imageEngine || 'auto').toLowerCase();
    if (enginePref === 'offline') {
      return { ok: false, error: 'Offline-only image mode enabled in Settings (using SVG/GIF studio).' };
    }
    const apiKey = String(s.apiKey || '').trim();
    const ep = String(s.endpoint || '').toLowerCase();
    const isGeminiKey = Boolean(apiKey && ep.includes('generativelanguage.googleapis.com'));
    const isOpenAiKey = Boolean(apiKey && ep.includes('api.openai.com'));

    let result = null;
    try {
      if (enginePref === 'gemini') {
        result = await tryGeminiImagen(prompt, apiKey);
      } else if (enginePref === 'openai') {
        result = await tryOpenAiImage(prompt, apiKey);
      } else if (enginePref === 'local') {
        result = await tryLocalDiffusion(prompt, w, h);
      } else if (enginePref === 'pollinations') {
        result = await tryPollinationsFlux(prompt, w, h);
      } else {
        // Auto: Gemini Imagen 3 -> OpenAI gpt-image-1 -> Local FLUX/SD (:7860) -> Zero-Key Cloud FLUX
        if (isGeminiKey) result = await tryGeminiImagen(prompt, apiKey).catch(() => null);
        if (!result && isOpenAiKey) result = await tryOpenAiImage(prompt, apiKey).catch(() => null);
        if (!result) result = await tryLocalDiffusion(prompt, w, h);
        if (!result) result = await tryPollinationsFlux(prompt, w, h);
      }
    } catch (err) {
      return { ok: false, error: `Image generation failed: ${err.message}` };
    }

    if (!result || !result.dataUrl) {
      return { ok: false, error: 'No realistic image generator responded. Check your connection or Settings → Image Generator.' };
    }
    const id = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const item = addItem({
      id,
      title,
      format: result.format || 'jpg',
      width: w,
      height: h,
      frames: 1,
      fps: 1,
      bytes: result.bytes || Math.round((result.dataUrl.length * 3) / 4),
      dataUrl: result.dataUrl,
      source: result.engine || 'ai-image',
      createdAt: new Date().toISOString(),
    });
    return { ok: true, item, engine: result.engine };
  }

  global.ConstructUMediaStudio = {
    VERSION: '1.26.9',
    renderMedia,
    generateImage,
    registerVisionImage,
    listItems: () => items.slice(),
    removeItem,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window);
