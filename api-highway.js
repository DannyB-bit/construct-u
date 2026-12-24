/* Construct U — Brand-Free WebGL2 Live Browser Overview & `apt`-Style Telemetry Stream (v2.2.0)
 * Zero third-party brand names. Renders:
 *   1. WebGL2/WebGL1 holographic cyber-grid + volumetric spline conduits + Fresnel core orb
 *   2. Live miniature Browser Overview mode with animated AI cursor, ripples & scroll indicator
 *   3. Linux `sudo apt update`-style horizontal real-telemetry stream & progress bar
 * Falls back cleanly WebGL2 -> WebGL1 -> HiDPI Canvas2D.
 */
(function (global) {
  'use strict';

  const LANES = [
    { id: 'sports', name: 'Live Sports', match: /sport|weather/i, color: '#10b981', rgb: [0.063, 0.725, 0.506] },
    { id: 'news',   name: 'Live News',   match: /news|index/i,    color: '#38bdf8', rgb: [0.220, 0.741, 0.973] },
    { id: 'mkt',    name: 'Markets',     match: /market/i,        color: '#f59e0b', rgb: [0.961, 0.620, 0.043] },
    { id: 'ref',    name: 'Reference',   match: /encycl|ref|arch/i, color: '#c084fc', rgb: [0.753, 0.518, 0.988] },
    { id: 'dev',    name: 'Dev Docs',    match: /code|q&a|docs|crate|pack/i, color: '#fb7185', rgb: [0.984, 0.443, 0.522] },
    { id: 'res',    name: 'Research',    match: /research|tech/i, color: '#22d3ee', rgb: [0.133, 0.827, 0.933] },
  ];

  const VS_SRC = `
    attribute vec2 a_pos;
    void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
  `;

  const FS_SRC = `
    precision highp float;
    uniform vec2 u_res;
    uniform float u_time;
    uniform float u_mode;   // 0 idle, 1 searching, 2 fused, 3 browse
    uniform float u_theme;  // 0 dark/grey, 1 color, 2 white
    uniform vec2 u_mouse;
    uniform float u_pulse;
    uniform float u_amp0;
    uniform float u_amp1;
    uniform float u_amp2;
    uniform float u_amp3;
    uniform float u_amp4;
    uniform float u_amp5;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    vec2 bezPt(vec2 p0, vec2 p1, vec2 p2, vec2 p3, float t) {
      float u = 1.0 - t;
      return u*u*u*p0 + 3.0*u*u*t*p1 + 3.0*u*t*t*p2 + t*t*t*p3;
    }

    float segDist(vec2 p, vec2 a, vec2 b, out float segT) {
      vec2 pa = p - a;
      vec2 ba = b - a;
      float denom = max(dot(ba, ba), 1e-6);
      segT = clamp(dot(pa, ba) / denom, 0.0, 1.0);
      return length(pa - ba * segT);
    }

    vec3 evalLane(vec2 p, vec2 p0, vec2 p1, vec2 p2, vec2 p3, vec3 col, float amp, float phase, float speed) {
      float minD = 999.0;
      float bestT = 0.0;
      vec2 prev = p0;
      for (int i = 1; i <= 14; i++) {
        float t = float(i) / 14.0;
        vec2 cur = bezPt(p0, p1, p2, p3, t);
        float st = 0.0;
        float d = segDist(p, prev, cur, st);
        if (d < minD) {
          minD = d;
          bestT = (float(i - 1) + st) / 14.0;
        }
        prev = cur;
      }
      float coreLine = exp(-minD * 420.0);
      float outerGlow = exp(-minD * 78.0);
      float pA = fract(u_time * speed + phase);
      float pB = fract(u_time * speed * 0.72 + phase + 0.51);
      float dA = abs(bestT - pA);
      float dB = abs(bestT - pB);
      float pulseA = exp(-dA * 22.0) * (1.0 - step(0.16, dA));
      float pulseB = exp(-dB * 24.0) * (1.0 - step(0.14, dB));
      float energy = (0.28 + 0.72 * amp);
      vec3 base = col * (coreLine * (0.42 + 0.78 * amp) + outerGlow * (0.14 + 0.24 * amp));
      vec3 beam = (col * 1.45 + vec3(0.75)) * (pulseA + pulseB * 0.75) * exp(-minD * 145.0) * energy;
      return base + beam;
    }

    void main() {
      vec2 res = max(u_res, vec2(1.0));
      vec2 uv = gl_FragCoord.xy / res;
      float aspect = res.x / res.y;
      vec2 p = vec2(uv.x * aspect, uv.y);

      float isWhite = step(1.5, u_theme);
      float isColor = step(0.5, u_theme) * (1.0 - isWhite);

      vec3 bgDarkA = vec3(0.020, 0.028, 0.048);
      vec3 bgDarkB = vec3(0.048, 0.068, 0.105);
      vec3 bgColA  = vec3(0.015, 0.020, 0.062);
      vec3 bgColB  = vec3(0.064, 0.032, 0.132);
      vec3 bgWhtA  = vec3(0.935, 0.955, 0.985);
      vec3 bgWhtB  = vec3(0.848, 0.896, 0.958);

      vec3 bgA = mix(bgDarkA, bgColA, isColor);
      bgA = mix(bgA, bgWhtA, isWhite);
      vec3 bgB = mix(bgDarkB, bgColB, isColor);
      bgB = mix(bgB, bgWhtB, isWhite);
      vec3 col = mix(bgA, bgB, smoothstep(0.0, 1.0, uv.y * 0.75 + uv.x * 0.25));

      // Subtle atmospheric aurora
      float nebula = 0.5 + 0.5 * sin(uv.x * 4.5 + u_time * 0.35) * cos(uv.y * 3.8 - u_time * 0.27);
      vec3 nebTint = mix(vec3(0.04, 0.16, 0.28), vec3(0.18, 0.09, 0.34), isColor);
      nebTint = mix(nebTint, vec3(0.18, 0.44, 0.82), isWhite);
      col += nebTint * nebula * mix(0.24, 0.08, isWhite);

      // 3D perspective cyber-grid floor
      float horizon = 0.58;
      if (uv.y < horizon) {
        float depth = max(horizon - uv.y, 0.012);
        float z = 0.18 / depth;
        float speed = mix(0.50, 2.0, step(0.5, u_mode) * step(u_mode, 1.5));
        float gx = (uv.x - 0.5) * z * 2.2;
        float gz = z + u_time * speed;
        float fx = abs(fract(gx) - 0.5);
        float fz = abs(fract(gz) - 0.5);
        float lineX = 1.0 - smoothstep(0.0, 0.055 * (1.0 + depth * 0.9), fx);
        float lineZ = 1.0 - smoothstep(0.0, 0.060 * (1.0 + depth * 0.9), fz);
        float grid = max(lineX, lineZ) * smoothstep(0.0, 0.34, depth) * smoothstep(horizon, 0.08, uv.y);
        vec3 gridCol = mix(vec3(0.05, 0.58, 0.82), vec3(0.05, 0.80, 0.90), isColor);
        gridCol = mix(gridCol, vec3(0.10, 0.32, 0.65), isWhite);
        float gridAlpha = mix(u_mode > 2.5 ? 0.14 : 0.24, 0.10, isWhite);
        col = mix(col, mix(col + gridCol, gridCol, isWhite * 0.35), grid * gridAlpha);
      }

      // Pointer magnetic glow
      vec2 mp = vec2(u_mouse.x * aspect, 1.0 - u_mouse.y);
      float mGlow = exp(-dot(p - mp, p - mp) * 14.0);
      col += mix(vec3(0.08, 0.55, 0.92), vec3(0.05, 0.85, 0.95), isColor) * mGlow * mix(0.14, 0.06, isWhite);

      if (u_mode < 2.5) {
        // Fan-out conduit highway mode (idle / searching / fused)
        float coreX = (res.x - 44.0 * (res.x / 320.0)) / res.x;
        float coreY = 1.0 - ((res.y - 22.0 * (res.y / 192.0)) * 0.5 + 1.0) / res.y;
        vec2 core = vec2(coreX * aspect, coreY);
        float x0 = (96.0 / 320.0) * aspect;
        float x1 = (162.0 / 320.0) * aspect;
        float x2 = core.x - (76.0 / 320.0) * aspect;
        float x3 = core.x - (20.0 / 320.0) * aspect;
        float topY = 1.0 - (24.0 / 192.0);
        float botY = 1.0 - (148.0 / 192.0);
        float dy = (topY - botY) / 5.0;
        float flowSpeed = (u_mode > 0.5 && u_mode < 1.5) ? 0.85 : ((u_mode >= 1.5) ? 0.45 : 0.19);

        vec3 lanes = vec3(0.0);
        lanes += evalLane(p, vec2(x0, topY - 0.0*dy), vec2(x1, topY - 0.0*dy), vec2(x2, core.y), vec2(x3, core.y), vec3(0.063, 0.725, 0.506), u_amp0, 0.03, flowSpeed * 1.02);
        lanes += evalLane(p, vec2(x0, topY - 1.0*dy), vec2(x1, topY - 1.0*dy), vec2(x2, core.y), vec2(x3, core.y), vec3(0.220, 0.741, 0.973), u_amp1, 0.21, flowSpeed * 0.96);
        lanes += evalLane(p, vec2(x0, topY - 2.0*dy), vec2(x1, topY - 2.0*dy), vec2(x2, core.y), vec2(x3, core.y), vec3(0.961, 0.620, 0.043), u_amp2, 0.44, flowSpeed * 1.11);
        lanes += evalLane(p, vec2(x0, topY - 3.0*dy), vec2(x1, topY - 3.0*dy), vec2(x2, core.y), vec2(x3, core.y), vec3(0.753, 0.518, 0.988), u_amp3, 0.62, flowSpeed * 0.91);
        lanes += evalLane(p, vec2(x0, topY - 4.0*dy), vec2(x1, topY - 4.0*dy), vec2(x2, core.y), vec2(x3, core.y), vec3(0.984, 0.443, 0.522), u_amp4, 0.78, flowSpeed * 1.08);
        lanes += evalLane(p, vec2(x0, topY - 5.0*dy), vec2(x1, topY - 5.0*dy), vec2(x2, core.y), vec2(x3, core.y), vec3(0.133, 0.827, 0.933), u_amp5, 0.92, flowSpeed * 0.99);

        if (isWhite > 0.5) {
          col = mix(col, lanes * 0.78, clamp(length(lanes) * 0.52, 0.0, 0.62));
        } else {
          col += lanes * 1.15;
        }

        // 3D Fresnel Holographic Core Orb
        vec2 cp = p - core;
        float cd = length(cp);
        float orbR = (21.0 / 192.0);
        vec3 coreTint = mix(vec3(0.055, 0.647, 0.914), vec3(0.047, 0.820, 0.920), isColor);
        vec3 coreAccent = mix(vec3(0.55, 0.36, 0.96), vec3(0.88, 0.28, 0.82), isColor);
        col += coreTint * exp(-cd * 9.5) * (0.36 + 0.22 * u_pulse) * mix(1.0, 0.45, isWhite);

        float shockR = orbR + (0.04 + 0.14 * fract(u_time * ((u_mode > 0.5 && u_mode < 1.5) ? 0.95 : 0.35)));
        float shock = exp(-abs(cd - shockR) * 85.0) * (1.0 - smoothstep(orbR + 0.04, orbR + 0.18, shockR));
        col += coreTint * shock * mix(0.68, 0.32, isWhite);

        float ang = u_time * 1.4;
        vec2 rp = vec2(cp.x * cos(ang) - cp.y * sin(ang), cp.x * sin(ang) + cp.y * cos(ang));
        vec2 ep = vec2(rp.x, rp.y * 2.15);
        col += coreAccent * exp(-abs(length(ep) - (orbR * 1.48)) * 140.0) * mix(0.75, 0.42, isWhite);

        if (cd < orbR) {
          float nz = sqrt(max(0.0, 1.0 - (cd / orbR) * (cd / orbR)));
          float fresnel = pow(1.0 - nz, 2.4);
          vec3 inner = mix(vec3(0.03, 0.07, 0.14), vec3(0.96, 0.98, 1.0), isWhite);
          vec3 sphere = inner + mix(coreTint, coreAccent, 0.35 + 0.35 * sin(u_time * 2.1)) * (fresnel * 1.25 + 0.14 * (1.0 + u_pulse));
          col = mix(col, sphere, smoothstep(orbR, orbR - 0.006, cd));
        }
        col += coreTint * exp(-abs(cd - orbR) * 260.0) * 0.95;
      } else {
        // Live Browser Overview ambient scan beam
        float scanX = fract(u_time * 0.36) * aspect;
        col += vec3(0.06, 0.85, 0.58) * exp(-abs(p.x - scanX) * 26.0) * mix(0.24, 0.10, isWhite);
        float scanY = fract(u_time * 0.22);
        col += vec3(0.08, 0.65, 0.95) * exp(-abs(uv.y - scanY) * 42.0) * mix(0.14, 0.06, isWhite);
      }

      vec2 vuv = (uv - 0.5) * vec2(1.1, 1.25);
      col *= clamp(1.0 - dot(vuv, vuv) * mix(0.55, 0.10, isWhite), 0.55, 1.0);
      col += (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) * (1.0 / 255.0);

      float hudFrac = 22.0 / res.y;
      if (uv.y < hudFrac) {
        col = mix(col, mix(vec3(0.02, 0.035, 0.065), vec3(0.96, 0.98, 1.0), isWhite), 0.65);
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  let stageEl = null;
  let glCanvas = null;
  let canvas = null;
  let ctx = null;
  let gl = null;
  let glProg = null;
  let glUniforms = null;
  let glRenderer = 'canvas2d';
  let lastGlError = 0;

  let badgeEl = null;
  let pillEl = null;
  let aptLinesEl = null;
  let aptFillEl = null;
  let aptTextEl = null;
  let resizeObserver = null;

  let rafId = null;
  let lastTs = 0;
  let simTime = 0;
  let cssW = 320;
  let cssH = 192;
  let pointer = { x: 0.5, y: 0.45, tx: 0.5, ty: 0.45 };

  const telemetryRows = [];
  const state = {
    query: 'Ready — surf or search to stream live telemetry',
    mode: 'idle', // idle | searching | fused | browse
    channels: {},
    topHit: '',
    totalHits: 0,
    packets: [],
    page: null,
    cursor: { x: 0.72, y: 0.44, tx: 0.72, ty: 0.44, ripple: 0, label: '' },
    progressPct: 0,
    progressText: 'idle',
  };

  function seedPackets(intensity) {
    state.packets = [];
    LANES.forEach((lane, idx) => {
      const ch = state.channels[lane.id];
      const live = state.mode === 'searching' || (ch && ch.count > 0);
      const count = live ? (intensity || 2) : 1;
      for (let i = 0; i < count; i++) {
        state.packets.push({
          lane: idx,
          t: (i / count + idx * 0.17) % 1,
          speed: live ? (0.50 + (idx % 3) * 0.12) : (0.16 + (idx % 2) * 0.04),
          bright: live,
        });
      }
    });
  }

  function themeCode() {
    const t = document.documentElement.getAttribute('data-theme') || 'grey';
    if (t === 'white') return 2;
    if (t === 'color') return 1;
    return 0;
  }

  function modeCode() {
    if (state.mode === 'searching') return 1;
    if (state.mode === 'fused') return 2;
    if (state.mode === 'browse') return 3;
    return 0;
  }

  function palette() {
    const theme = document.documentElement.getAttribute('data-theme') || 'grey';
    if (theme === 'white') {
      return {
        bg0: '#f1f5f9', bg1: '#e2e8f0', text: '#0f172a', muted: '#475569',
        chipBg: 'rgba(255,255,255,0.84)', chipBorder: 'rgba(15,23,42,0.14)',
        coreBg: '#ffffff', coreRing: '#0284c7',
        hudBg: 'rgba(255,255,255,0.82)', hudBorder: 'rgba(15,23,42,0.12)',
        winBg: 'rgba(255,255,255,0.92)', winLine: 'rgba(15,23,42,0.14)',
        skelHead: 'rgba(2,132,199,0.72)', skelText: 'rgba(71,85,105,0.34)',
      };
    }
    if (theme === 'color') {
      return {
        bg0: '#04060d', bg1: '#0a0f1f', text: '#f8fafc', muted: '#a5b4fc',
        chipBg: 'rgba(8,14,32,0.72)', chipBorder: 'rgba(12,199,230,0.36)',
        coreBg: '#091020', coreRing: '#0cc7e6',
        hudBg: 'rgba(6,10,24,0.74)', hudBorder: 'rgba(12,199,230,0.34)',
        winBg: 'rgba(5,9,22,0.88)', winLine: 'rgba(12,199,230,0.35)',
        skelHead: 'rgba(12,199,230,0.82)', skelText: 'rgba(148,163,184,0.36)',
      };
    }
    return {
      bg0: '#070a10', bg1: '#0f1622', text: '#f1f5f9', muted: '#94a3b8',
      chipBg: 'rgba(10,16,28,0.72)', chipBorder: 'rgba(148,163,184,0.22)',
      coreBg: '#0f172a', coreRing: '#38bdf8',
      hudBg: 'rgba(8,13,22,0.74)', hudBorder: 'rgba(148,163,184,0.22)',
      winBg: 'rgba(6,10,18,0.88)', winLine: 'rgba(148,163,184,0.28)',
      skelHead: 'rgba(56,189,248,0.8)', skelText: 'rgba(148,163,184,0.34)',
    };
  }

  function compileShader(context, type, src) {
    const sh = context.createShader(type);
    context.shaderSource(sh, src);
    context.compileShader(sh);
    if (!context.getShaderParameter(sh, context.COMPILE_STATUS)) {
      console.warn('[Live Browser GLSL]', context.getShaderInfoLog(sh));
      context.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function initWebGL(el) {
    if (!el) return false;
    const opts = { alpha: false, antialias: true, depth: false, stencil: false, preserveDrawingBuffer: true };
    let context = null;
    let kind = 'canvas2d';
    try {
      context = el.getContext('webgl2', opts);
      if (context) kind = 'webgl2';
      else {
        context = el.getContext('webgl', opts) || el.getContext('experimental-webgl', opts);
        if (context) kind = 'webgl';
      }
    } catch (_e) { return false; }
    if (!context) return false;

    const vs = compileShader(context, context.VERTEX_SHADER, VS_SRC);
    const fs = compileShader(context, context.FRAGMENT_SHADER, FS_SRC);
    if (!vs || !fs) return false;

    const prog = context.createProgram();
    context.attachShader(prog, vs);
    context.attachShader(prog, fs);
    context.linkProgram(prog);
    if (!context.getProgramParameter(prog, context.LINK_STATUS)) return false;

    const buf = context.createBuffer();
    context.bindBuffer(context.ARRAY_BUFFER, buf);
    context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW);
    const loc = context.getAttribLocation(prog, 'a_pos');
    context.enableVertexAttribArray(loc);
    context.vertexAttribPointer(loc, 2, context.FLOAT, false, 0, 0);

    gl = context;
    glProg = prog;
    glRenderer = kind;
    glUniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      time: gl.getUniformLocation(prog, 'u_time'),
      mode: gl.getUniformLocation(prog, 'u_mode'),
      theme: gl.getUniformLocation(prog, 'u_theme'),
      mouse: gl.getUniformLocation(prog, 'u_mouse'),
      pulse: gl.getUniformLocation(prog, 'u_pulse'),
      amp0: gl.getUniformLocation(prog, 'u_amp0'),
      amp1: gl.getUniformLocation(prog, 'u_amp1'),
      amp2: gl.getUniformLocation(prog, 'u_amp2'),
      amp3: gl.getUniformLocation(prog, 'u_amp3'),
      amp4: gl.getUniformLocation(prog, 'u_amp4'),
      amp5: gl.getUniformLocation(prog, 'u_amp5'),
    };
    el.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      gl = null;
      glRenderer = 'canvas2d';
      updateBadge();
    });
    lastGlError = gl.getError();
    return true;
  }

  function updateBadge() {
    if (!badgeEl) return;
    badgeEl.textContent = glRenderer === 'webgl2' ? 'WebGL2' : (glRenderer === 'webgl' ? 'WebGL' : '2D');
    badgeEl.classList.toggle('is-gl', glRenderer !== 'canvas2d');
  }

  function syncSize() {
    if (!canvas) return;
    const rect = stageEl ? stageEl.getBoundingClientRect() : null;
    cssW = Math.max(260, Math.round((rect && rect.width > 80 ? rect.width : 320)));
    cssH = Math.max(174, Math.round(cssW * (192 / 320)));
    if (cssH > 218) cssH = 218;
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    if (glCanvas && (glCanvas.width !== pw || glCanvas.height !== ph)) {
      glCanvas.width = pw;
      glCanvas.height = ph;
    }
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (gl) gl.viewport(0, 0, pw, ph);
  }

  function laneAmp(idx) {
    const lane = LANES[idx];
    const ch = lane ? state.channels[lane.id] : null;
    if (ch && ch.count > 0) return 1.0;
    if (state.mode === 'searching') return 0.78;
    return 0.14;
  }

  function drawGL() {
    if (!gl || !glProg || !glCanvas) return;
    gl.useProgram(glProg);
    gl.uniform2f(glUniforms.res, glCanvas.width, glCanvas.height);
    gl.uniform1f(glUniforms.time, simTime);
    gl.uniform1f(glUniforms.mode, modeCode());
    gl.uniform1f(glUniforms.theme, themeCode());
    gl.uniform2f(glUniforms.mouse, pointer.x, pointer.y);
    gl.uniform1f(glUniforms.pulse, 0.5 + 0.5 * Math.sin(simTime * (state.mode === 'searching' ? 7.5 : 3.0)));
    gl.uniform1f(glUniforms.amp0, laneAmp(0));
    gl.uniform1f(glUniforms.amp1, laneAmp(1));
    gl.uniform1f(glUniforms.amp2, laneAmp(2));
    gl.uniform1f(glUniforms.amp3, laneAmp(3));
    gl.uniform1f(glUniforms.amp4, laneAmp(4));
    gl.uniform1f(glUniforms.amp5, laneAmp(5));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastGlError = gl.getError();
  }

  function roundedRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function bezierPoint(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t, uu = u * u;
    return {
      x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
      y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
    };
  }

  function drawBrowserOverview(pal, W, H, sx, sy, hudH) {
    const padX = 12 * sx;
    const padY = 10 * sy;
    const winW = W - padX * 2;
    const winH = H - hudH - padY * 2;
    const page = state.page || {};

    // Miniature floating glassmorphic browser window
    roundedRect(ctx, padX, padY, winW, winH, 8);
    ctx.fillStyle = pal.winBg;
    ctx.fill();
    ctx.strokeStyle = pal.winLine;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Window header chrome
    const topBarH = 18 * sy;
    ctx.beginPath();
    ctx.moveTo(padX, padY + topBarH);
    ctx.lineTo(padX + winW, padY + topBarH);
    ctx.strokeStyle = pal.winLine;
    ctx.stroke();

    // Subtle traffic dots + lock + domain
    ['#ef4444', '#f59e0b', '#10b981'].forEach((dc, i) => {
      ctx.fillStyle = dc;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(padX + (9 + i * 8) * sx, padY + topBarH * 0.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.font = `600 ${Math.max(7.5, 8.2 * sy)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#10b981';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('LOCK', padX + 34 * sx, padY + topBarH * 0.5);
    ctx.fillStyle = pal.text;
    const domStr = String(page.domain || 'live-web').slice(0, 28);
    ctx.fillText(domStr, padX + 64 * sx, padY + topBarH * 0.5);

    // Content skeleton reflecting actual headings, text lines & numbered clickable links
    const cx = padX + 10 * sx;
    let cy = padY + topBarH + 10 * sy;
    const innerW = winW - 26 * sx;
    const titleText = String(page.title || domStr).slice(0, 42);
    ctx.font = `700 ${Math.max(8.5, 9.6 * sy)}px -apple-system, Inter, sans-serif`;
    ctx.fillStyle = pal.text;
    ctx.fillText(titleText, cx, cy);
    cy += 11 * sy;

    // Accent divider line
    ctx.fillStyle = pal.skelHead;
    ctx.fillRect(cx, cy, innerW * 0.55, 2.4 * sy);
    cy += 8 * sy;

    // Paragraph wireframe blocks mapped to scroll offset
    const linesCount = 5;
    const scrollFrac = Math.max(0, Math.min(1, Number(page.scrollPct || 0) / 100));
    for (let i = 0; i < linesCount; i++) {
      const wFrac = [0.92, 0.78, 0.88, 0.64, 0.80][i];
      ctx.fillStyle = i === 0 ? pal.skelHead : pal.skelText;
      ctx.globalAlpha = i === 0 ? 0.55 : 0.85;
      roundedRect(ctx, cx, cy, innerW * wFrac, 4.2 * sy, 2);
      ctx.fill();
      cy += 7.5 * sy;
    }
    ctx.globalAlpha = 1;

    // Numbered interactive link pills mirrored from real extracted DOM links
    const links = Array.isArray(page.links) ? page.links.slice(0, 6) : [];
    const pillStartY = cy + 5 * sy;
    let px = cx;
    let py = pillStartY;
    ctx.font = `600 ${Math.max(6.8, 7.2 * sy)}px "JetBrains Mono", monospace`;
    links.forEach((lk, idx) => {
      const label = `[${lk.id}] ${String(lk.text || '').slice(0, 14)}`;
      const tw = Math.min(innerW * 0.48, ctx.measureText(label).width + 10 * sx);
      if (px + tw > cx + innerW) {
        px = cx;
        py += 16 * sy;
      }
      if (py + 12 * sy > padY + winH - 6 * sy) return;
      roundedRect(ctx, px, py, tw, 12.5 * sy, 4);
      ctx.fillStyle = idx === 0 ? 'rgba(16,185,129,0.22)' : 'rgba(56,189,248,0.16)';
      ctx.fill();
      ctx.strokeStyle = idx === 0 ? 'rgba(16,185,129,0.7)' : 'rgba(56,189,248,0.45)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = pal.text;
      ctx.textAlign = 'left';
      ctx.fillText(label, px + 4 * sx, py + 6.5 * sy);
      px += tw + 5 * sx;
    });

    // Right-edge scroll progress track
    const barX = padX + winW - 7 * sx;
    const barY = padY + topBarH + 5 * sy;
    const barH = winH - topBarH - 10 * sy;
    ctx.fillStyle = pal.winLine;
    roundedRect(ctx, barX, barY, 3 * sx, barH, 2);
    ctx.fill();
    const thumbH = Math.max(14 * sy, barH * 0.34);
    const thumbY = barY + (barH - thumbH) * scrollFrac;
    ctx.fillStyle = '#10b981';
    roundedRect(ctx, barX, thumbY, 3 * sx, thumbH, 2);
    ctx.fill();

    // Animated glowing AI navigation cursor + click ripple
    const curX = padX + state.cursor.x * winW;
    const curY = padY + topBarH + state.cursor.y * (winH - topBarH);
    if (state.cursor.ripple > 0.01) {
      const r = (1 - state.cursor.ripple) * 26 + 4;
      ctx.strokeStyle = '#10b981';
      ctx.globalAlpha = state.cursor.ripple * 0.85;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(curX, curY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(curX, curY);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 12);
    ctx.lineTo(3.4, 9.2);
    ctx.lineTo(6.2, 13.5);
    ctx.lineTo(8.0, 12.2);
    ctx.lineTo(5.2, 8.0);
    ctx.lineTo(9.2, 7.8);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.1;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawHud() {
    if (!ctx) return;
    const W = cssW;
    const H = cssH;
    const sx = W / 320;
    const sy = H / 192;
    const pal = palette();

    if (gl) {
      ctx.clearRect(0, 0, W, H);
    } else {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, pal.bg0);
      bg.addColorStop(1, pal.bg1);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
    }

    const hudH = 22 * sy;

    if (state.mode === 'browse' && state.page) {
      drawBrowserOverview(pal, W, H, sx, sy, hudH);
    } else {
      const core = { x: W - 44 * sx, y: (H - hudH) * 0.5 + 1 };
      const topY = 24 * sy;
      const botY = 148 * sy;
      const stepY = (botY - topY) / (LANES.length - 1);
      const x0 = 96 * sx;

      if (!gl) {
        LANES.forEach((lane, i) => {
          const y = topY + i * stepY;
          const activeLane = state.mode === 'searching' || !!(state.channels[lane.id] && state.channels[lane.id].count > 0);
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.bezierCurveTo(162 * sx, y, core.x - 76 * sx, core.y, core.x - 20 * sx, core.y);
          ctx.strokeStyle = activeLane ? lane.color : 'rgba(148,163,184,0.22)';
          ctx.lineWidth = activeLane ? 2 : 1;
          ctx.stroke();
        });
      }

      LANES.forEach((lane, i) => {
        const y = topY + i * stepY;
        const ch = state.channels[lane.id];
        const hasHits = !!(ch && ch.count > 0);
        const activeLane = state.mode === 'searching' || hasHits;
        const chipW = 80 * sx;
        const chipH = 16 * sy;
        const chipX = 8 * sx;
        const chipY = y - chipH * 0.5;
        roundedRect(ctx, chipX, chipY, chipW, chipH, 5);
        ctx.fillStyle = pal.chipBg;
        ctx.fill();
        ctx.strokeStyle = hasHits ? lane.color : pal.chipBorder;
        ctx.globalAlpha = hasHits ? 0.92 : 0.72;
        ctx.lineWidth = hasHits ? 1.15 : 0.85;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = activeLane ? lane.color : pal.muted;
        ctx.beginPath();
        ctx.arc(chipX + chipW - 8 * sx, y, hasHits ? 2.5 : 1.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = (hasHits ? '700 ' : '600 ') + `${Math.max(8.2, 9.0 * sy)}px -apple-system, Inter, sans-serif`;
        ctx.fillStyle = hasHits ? pal.text : pal.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(lane.name, chipX + chipW - 14 * sx, y + 0.3);

        ctx.fillStyle = activeLane ? '#ffffff' : pal.muted;
        ctx.globalAlpha = activeLane ? 0.85 : 0.45;
        ctx.beginPath();
        ctx.arc(x0, y, hasHits ? 2.0 : 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        if (ch && ch.ok && ch.count > 0) {
          const tag = `${ch.count}·${ch.ms}ms`;
          ctx.font = `700 ${Math.max(7.2, 8.0 * sy)}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'left';
          ctx.lineWidth = 3;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = (themeCode() === 2) ? 'rgba(241,245,249,0.92)' : 'rgba(6,10,20,0.88)';
          ctx.strokeText(tag, x0 + 6 * sx, y - 6.5 * sy);
          ctx.fillStyle = lane.color;
          ctx.fillText(tag, x0 + 6 * sx, y - 6.5 * sy);
        }
      });

      for (const pkt of state.packets) {
        const lane = LANES[pkt.lane];
        if (!lane) continue;
        const y = topY + pkt.lane * stepY;
        const head = bezierPoint({ x: x0, y }, { x: 162 * sx, y }, { x: core.x - 76 * sx, y: core.y }, { x: core.x - 20 * sx, y: core.y }, pkt.t);
        ctx.globalAlpha = pkt.bright ? 0.95 : 0.48;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(head.x, head.y, pkt.bright ? 2.1 : 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pal.text;
      ctx.font = `700 ${Math.max(8, 9 * sy)}px "JetBrains Mono", monospace`;
      ctx.fillText('RRF', core.x, core.y - 4.5 * sy);
      ctx.fillStyle = pal.coreRing;
      ctx.font = `700 ${Math.max(6.8, 7.6 * sy)}px "JetBrains Mono", monospace`;
      ctx.fillText(state.totalHits > 0 ? `${state.totalHits} HIT` : 'k=60', core.x, core.y + 5.5 * sy);
    }

    // Bottom HUD status strip
    const hudY = H - hudH;
    ctx.fillStyle = pal.hudBg;
    ctx.fillRect(0, hudY, W, hudH);
    ctx.strokeStyle = pal.hudBorder;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, hudY); ctx.lineTo(W, hudY); ctx.stroke();

    const dotColor = state.mode === 'searching' ? '#38bdf8' : (state.mode === 'fused' || state.mode === 'browse' ? '#10b981' : '#64748b');
    ctx.fillStyle = dotColor;
    ctx.beginPath(); ctx.arc(10 * sx, hudY + hudH * 0.5, 2.8, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = pal.text;
    ctx.font = `600 ${Math.max(7.6, 8.4 * sy)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    const label = state.topHit || state.query || 'Live Web Browser Ready';
    ctx.fillText(label.length > 44 ? label.slice(0, 43) + '…' : label, 18 * sx, hudY + hudH * 0.5 + 0.3);
  }

  function renderFrame() {
    drawGL();
    drawHud();
  }

  function advance(dtSec) {
    simTime += dtSec;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dtSec * 6);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dtSec * 6);
    state.cursor.x += (state.cursor.tx - state.cursor.x) * Math.min(1, dtSec * 8);
    state.cursor.y += (state.cursor.ty - state.cursor.y) * Math.min(1, dtSec * 8);
    if (state.cursor.ripple > 0) state.cursor.ripple = Math.max(0, state.cursor.ripple - dtSec * 1.4);
    for (const pkt of state.packets) {
      pkt.t += pkt.speed * dtSec;
      if (pkt.t >= 1) pkt.t -= 1;
    }
    renderFrame();
  }

  function isVisible() {
    if (typeof document !== 'undefined' && document.hidden) return false;
    const panel = document.getElementById('panel-left');
    const tab = document.getElementById('left-tab-research');
    return !!(panel && panel.classList.contains('open') && tab && tab.classList.contains('active'));
  }

  function tick(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.08, Math.max(0.008, (ts - lastTs) / 1000));
    lastTs = ts;
    if (isVisible()) {
      syncSize();
      advance(dt);
    }
    rafId = global.requestAnimationFrame(tick);
  }

  /* Linux `sudo apt update`-style Real Telemetry Stream */
  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function formatKb(bytes) {
    const b = Math.max(0, Number(bytes || 0));
    return b >= 1024 ? `${(b / 1024).toFixed(1)} kB` : `${b} B`;
  }

  function renderTelemetry() {
    if (!aptLinesEl) return;
    aptLinesEl.innerHTML = telemetryRows.slice(-18).map((r) => (
      `<div class="apt-line apt-${r.kind}"><span class="apt-tag">${escapeHtml(r.tag)}</span> <span class="apt-target">${escapeHtml(r.target)}</span> <span class="apt-detail">[${escapeHtml(r.detail)}]</span></div>`
    )).join('');
    aptLinesEl.scrollTop = aptLinesEl.scrollHeight;
  }

  function pushTelemetry(tag, target, detail, kind = 'hit') {
    telemetryRows.push({ tag: String(tag || 'Hit:'), target: String(target || ''), detail: String(detail || ''), kind });
    if (telemetryRows.length > 48) telemetryRows.shift();
    renderTelemetry();
  }

  function setProgress(pct, label) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(pct || 0))));
    state.progressPct = clamped;
    state.progressText = String(label || `${clamped}%`);
    if (aptFillEl) aptFillEl.style.width = `${clamped}%`;
    if (aptTextEl) aptTextEl.textContent = `${clamped}% · ${state.progressText}`;
  }

  function renderSearchTelemetry(payload, elapsedMs) {
    if (!payload || !Array.isArray(payload.channels)) return;
    let totalBytes = 0;
    let okCount = 0;
    payload.channels.forEach((c, idx) => {
      const n = idx + 1;
      const proto = c.proto || 'live://web';
      const bytes = Number(c.bytes || 0);
      totalBytes += bytes;
      if (c.ok && c.count > 0) {
        okCount += 1;
        pushTelemetry(`Hit:${n}`, `${proto}/${String(c.name || 'source').toLowerCase().replace(/\s+/g, '-')}`, `${c.count} hits · ${formatKb(bytes)} · ${c.ms}ms`, 'hit');
      } else if (c.ok) {
        pushTelemetry(`Ign:${n}`, `${proto}/${String(c.name || 'source').toLowerCase().replace(/\s+/g, '-')}`, `0 hits · ${c.ms}ms`, 'ign');
      } else {
        pushTelemetry(`Ign:${n}`, `${proto}/${String(c.name || 'source').toLowerCase().replace(/\s+/g, '-')}`, `${String(c.error || 'skip').slice(0, 22)} · ${c.ms}ms`, 'ign');
      }
    });
    const secs = Math.max(0.05, Number(elapsedMs || 100) / 1000);
    const rate = `${((totalBytes / 1024) / secs).toFixed(1)} kB/s`;
    pushTelemetry('Done:', `RRF k=60 fused ${(payload.results || []).length} results`, `${okCount}/${payload.channels.length} channels · ${formatKb(totalBytes)} in ${elapsedMs || 0}ms (${rate})`, 'done');
    setProgress(100, `Fetched ${formatKb(totalBytes)} (${rate}) · ${(payload.results || []).length} fused`);
  }

  function startSearch(query, mode) {
    state.mode = 'searching';
    state.query = `SURF · ${String(query || '').trim()}`;
    state.topHit = '';
    state.totalHits = 0;
    state.channels = {};
    seedPackets(3);
    if (pillEl) { pillEl.textContent = 'SCANNING'; pillEl.classList.add('active'); }
    setProgress(22, `Fan-out (${mode || 'web'}) across 6 live channels…`);
    syncSize();
    renderFrame();
  }

  function updateFromSearch(payload) {
    if (!payload || typeof payload !== 'object') return;
    const chMap = {};
    for (const c of (payload.channels || [])) {
      const lane = LANES.find((l) => l.match.test(c.name || ''));
      if (!lane) continue;
      if (!chMap[lane.id]) chMap[lane.id] = { ok: false, count: 0, ms: 0 };
      chMap[lane.id].ok = chMap[lane.id].ok || !!c.ok;
      chMap[lane.id].count += Number(c.count || 0);
      chMap[lane.id].ms = Math.max(chMap[lane.id].ms, Number(c.ms || 0));
    }
    state.channels = chMap;
    state.mode = 'fused';
    state.totalHits = (payload.results || []).length;
    const first = (payload.results || [])[0];
    state.topHit = first ? `#1 ${first.source || 'Live Web'}: ${first.title}` : `0 hits for ${payload.query || ''}`;
    seedPackets(2);
    if (pillEl) { pillEl.textContent = `${state.totalHits} FUSED`; pillEl.classList.add('active'); }
    syncSize();
    renderFrame();
  }

  function showBrowserPage(page) {
    if (!page) return;
    state.page = page;
    state.mode = 'browse';
    state.topHit = `BROWSE · ${page.domain || 'page'} · ${(page.links || []).length} links · ${page.scrollPct || 0}%`;
    state.cursor.tx = 0.24 + (Math.sin(simTime * 1.1) * 0.12 + 0.14);
    state.cursor.ty = 0.56;
    if (pillEl) { pillEl.textContent = 'BROWSING'; pillEl.classList.add('active'); }
    syncSize();
    renderFrame();
  }

  function showFetch(url, title, text) {
    let domain = '';
    try { domain = new URL(url).hostname; } catch (_e) { domain = String(url || '').slice(0, 32); }
    showBrowserPage({ url, domain, title, text, headings: [], links: [], scrollPct: 0 });
  }

  function animateClick(label, id) {
    state.cursor.tx = 0.18 + ((Number(id || 1) * 0.17) % 0.58);
    state.cursor.ty = 0.68;
    state.cursor.ripple = 1.0;
    state.cursor.label = String(label || '');
    state.topHit = `CLICK [${id || 1}] · ${String(label || '').slice(0, 32)}`;
    renderFrame();
  }

  function animateScroll(pct) {
    state.cursor.tx = 0.88;
    state.cursor.ty = Math.max(0.12, Math.min(0.92, Number(pct || 0) / 100));
    state.cursor.ripple = 0.7;
    if (state.page) {
      state.page.scrollPct = pct;
      state.topHit = `SCROLL · ${state.page.domain || 'page'} · ${pct}%`;
    }
    renderFrame();
  }

  function animateFind(query, count) {
    state.cursor.tx = 0.34;
    state.cursor.ty = 0.38;
    state.cursor.ripple = 0.85;
    state.topHit = `FIND "${String(query || '').slice(0, 22)}" · ${count} hits`;
    renderFrame();
  }

  function hideFetch() {
    const insp = document.getElementById('web-live-inspector');
    if (insp) insp.classList.add('hidden');
    if (state.mode === 'browse') {
      state.mode = state.totalHits > 0 ? 'fused' : 'idle';
      if (pillEl) {
        pillEl.textContent = state.totalHits > 0 ? `${state.totalHits} FUSED` : 'LIVE';
        pillEl.classList.toggle('active', state.totalHits > 0);
      }
      renderFrame();
    }
  }

  function init() {
    stageEl = document.getElementById('api-highway-stage');
    glCanvas = document.getElementById('api-highway-gl');
    canvas = document.getElementById('api-highway-canvas');
    badgeEl = document.getElementById('api-highway-engine-badge');
    pillEl = document.getElementById('api-highway-pill');
    aptLinesEl = document.getElementById('browser-apt-lines');
    aptFillEl = document.getElementById('browser-apt-progress-fill');
    aptTextEl = document.getElementById('browser-apt-progress-text');

    const closeBtn = document.getElementById('web-inspector-close');
    if (closeBtn) closeBtn.addEventListener('click', hideFetch);
    if (!canvas) return;

    ctx = canvas.getContext('2d');
    if (glCanvas) initWebGL(glCanvas);
    updateBadge();

    if (!telemetryRows.length) {
      pushTelemetry('Ready:', 'live://construct-u-browser', 'SSRF-SAFE · WebGL2 · 6 channels standby', 'done');
      setProgress(100, 'Standby — enter URL or search to begin');
    }

    if (stageEl) {
      stageEl.addEventListener('pointermove', (ev) => {
        const r = stageEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          pointer.tx = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
          pointer.ty = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
        }
      });
      stageEl.addEventListener('pointerleave', () => { pointer.tx = 0.5; pointer.ty = 0.45; });
      if (typeof global.ResizeObserver === 'function' && !resizeObserver) {
        resizeObserver = new global.ResizeObserver(() => {
          syncSize();
          if (isVisible()) renderFrame();
        });
        resizeObserver.observe(stageEl);
      }
    }

    syncSize();
    seedPackets(1);
    renderFrame();
    if (rafId === null && typeof global.requestAnimationFrame === 'function') {
      rafId = global.requestAnimationFrame(tick);
    }
  }

  global.ConstructUApiHighway = {
    VERSION: '2.2.0',
    init,
    startSearch,
    updateFromSearch,
    showBrowserPage,
    showFetch,
    hideFetch,
    animateClick,
    animateScroll,
    animateFind,
    pushTelemetry,
    setProgress,
    renderSearchTelemetry,
    stepFrame: (ms) => { syncSize(); advance(Math.max(0.016, Number(ms || 120) / 1000)); },
    getRenderer: () => glRenderer,
    getGlError: () => lastGlError,
    getTelemetryCount: () => telemetryRows.length,
  };
})(typeof window !== 'undefined' ? window : globalThis);
