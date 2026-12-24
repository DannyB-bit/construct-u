/* Construct U — WebGL2 Holographic API Data Highway & Computer-Use Web Reader (v2.0.0)
 * Renders a GPU-accelerated 3D cyber-grid, volumetric Bezier energy conduits, traveling
 * photonic pulses, and a Fresnel holographic RRF k=60 Fusion Core with a crisp Retina
 * 2D HUD overlay. Automatically falls back WebGL2 -> WebGL1 -> HiDPI Canvas2D.
 */
(function (global) {
  'use strict';

  const LANES = [
    { id: 'espn', name: 'ESPN Live', match: /espn/i, color: '#10b981', rgb: [0.063, 0.725, 0.506] },
    { id: 'news', name: 'Live News', match: /news|weather/i, color: '#38bdf8', rgb: [0.220, 0.741, 0.973] },
    { id: 'mkt',  name: 'Markets',   match: /market/i, color: '#f59e0b', rgb: [0.961, 0.620, 0.043] },
    { id: 'wiki', name: 'Wikipedia', match: /wiki/i, color: '#c084fc', rgb: [0.753, 0.518, 0.988] },
    { id: 'gh',   name: 'GitHub',    match: /github|stack|mdn|crate|npm/i, color: '#fb7185', rgb: [0.984, 0.443, 0.522] },
    { id: 'oa',   name: 'OpenAlex',  match: /openalex|hacker|ddg|duck/i, color: '#22d3ee', rgb: [0.133, 0.827, 0.933] },
  ];

  const VS_SRC = `
    attribute vec2 a_pos;
    void main() {
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FS_SRC = `
    precision highp float;
    uniform vec2 u_res;
    uniform float u_time;
    uniform float u_mode;      // 0 idle, 1 searching, 2 fused, 3 fetch
    uniform float u_theme;     // 0 dark/grey, 1 color, 2 white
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

      // Theme-adaptive atmospheric backdrop
      vec3 bgDarkA = vec3(0.025, 0.035, 0.058);
      vec3 bgDarkB = vec3(0.055, 0.075, 0.115);
      vec3 bgColA  = vec3(0.018, 0.022, 0.068);
      vec3 bgColB  = vec3(0.068, 0.036, 0.140);
      vec3 bgWhtA  = vec3(0.925, 0.948, 0.980);
      vec3 bgWhtB  = vec3(0.840, 0.892, 0.955);

      vec3 bgA = mix(bgDarkA, bgColA, isColor);
      bgA = mix(bgA, bgWhtA, isWhite);
      vec3 bgB = mix(bgDarkB, bgColB, isColor);
      bgB = mix(bgB, bgWhtB, isWhite);
      vec3 col = mix(bgA, bgB, smoothstep(0.0, 1.0, uv.y * 0.75 + uv.x * 0.25));

      // Subtle atmospheric aurora clouds
      float nebula = 0.5 + 0.5 * sin(uv.x * 4.5 + u_time * 0.35) * cos(uv.y * 3.8 - u_time * 0.27);
      vec3 nebTint = mix(vec3(0.04, 0.16, 0.28), vec3(0.18, 0.09, 0.34), isColor);
      nebTint = mix(nebTint, vec3(0.18, 0.44, 0.82), isWhite);
      col += nebTint * nebula * mix(0.24, 0.08, isWhite);

      // 3D perspective receding cyber-grid floor
      float horizon = 0.56;
      if (uv.y < horizon) {
        float depth = max(horizon - uv.y, 0.012);
        float z = 0.18 / depth;
        float speed = mix(0.55, 2.1, step(0.5, u_mode) * step(u_mode, 1.5));
        float gx = (uv.x - 0.5) * z * 2.2;
        float gz = z + u_time * speed;
        float fx = abs(fract(gx) - 0.5);
        float fz = abs(fract(gz) - 0.5);
        float lineX = 1.0 - smoothstep(0.0, 0.055 * (1.0 + depth * 0.9), fx);
        float lineZ = 1.0 - smoothstep(0.0, 0.060 * (1.0 + depth * 0.9), fz);
        float grid = max(lineX, lineZ) * smoothstep(0.0, 0.34, depth) * smoothstep(horizon, 0.08, uv.y);
        vec3 gridCol = mix(vec3(0.05, 0.58, 0.82), vec3(0.05, 0.80, 0.90), isColor);
        gridCol = mix(gridCol, vec3(0.10, 0.32, 0.65), isWhite);
        float gridAlpha = mix(0.24, 0.11, isWhite);
        col = mix(col, mix(col + gridCol, gridCol, isWhite * 0.35), grid * gridAlpha);
      }
      // Subtle horizon glow line
      float hGlow = exp(-abs(uv.y - horizon) * 60.0);
      vec3 hCol = mix(vec3(0.06, 0.65, 0.91), vec3(0.55, 0.30, 0.98), isColor);
      col += hCol * hGlow * mix(0.16, 0.06, isWhite);

      // Interactive pointer magnetic aura
      vec2 mp = vec2(u_mouse.x * aspect, 1.0 - u_mouse.y);
      float mGlow = exp(-dot(p - mp, p - mp) * 14.0);
      col += mix(vec3(0.08, 0.55, 0.92), vec3(0.05, 0.85, 0.95), isColor) * mGlow * mix(0.14, 0.06, isWhite);

      // Match exact JS HUD geometry in normalized aspect coordinates
      float hudFrac = 24.0 / res.y;
      float coreX = (res.x - 44.0 * (res.x / 320.0)) / res.x;
      float coreY = 1.0 - ((res.y - 24.0 * (res.y / 196.0)) * 0.5 + 1.0) / res.y;
      vec2 core = vec2(coreX * aspect, coreY);

      float x0 = (94.0 / 320.0) * aspect;
      float x1 = (162.0 / 320.0) * aspect;
      float x2 = core.x - (76.0 / 320.0) * aspect;
      float x3 = core.x - (20.0 / 320.0) * aspect;
      float topY = 1.0 - (24.0 / 196.0);
      float botY = 1.0 - (152.0 / 196.0);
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

      // 3D Fresnel Holographic RRF Fusion Core Orb
      vec2 cp = p - core;
      float cd = length(cp);
      float orbR = (21.0 / 196.0);
      vec3 coreTint = (u_mode > 2.5)
        ? vec3(0.063, 0.725, 0.506)
        : mix(vec3(0.055, 0.647, 0.914), vec3(0.047, 0.820, 0.920), isColor);
      vec3 coreAccent = (u_mode > 2.5)
        ? vec3(0.20, 0.95, 0.68)
        : mix(vec3(0.55, 0.36, 0.96), vec3(0.88, 0.28, 0.82), isColor);

      // Ambient orb halo + shockwave ring
      float halo = exp(-cd * 9.5) * (0.36 + 0.22 * u_pulse);
      col += coreTint * halo * mix(1.0, 0.45, isWhite);

      float shockR = orbR + (0.04 + 0.14 * fract(u_time * ((u_mode > 0.5 && u_mode < 1.5) ? 0.95 : 0.35)));
      float shock = exp(-abs(cd - shockR) * 85.0) * (1.0 - smoothstep(orbR + 0.04, orbR + 0.18, shockR));
      col += coreTint * shock * mix(0.68, 0.32, isWhite);

      // Rotating orbital tilted energy ring
      float ang = u_time * 1.4;
      vec2 rp = vec2(cp.x * cos(ang) - cp.y * sin(ang), cp.x * sin(ang) + cp.y * cos(ang));
      vec2 ep = vec2(rp.x, rp.y * 2.15);
      float orbitD = abs(length(ep) - (orbR * 1.48));
      float orbitGlow = exp(-orbitD * 140.0);
      col += coreAccent * orbitGlow * mix(0.75, 0.42, isWhite);

      // Refractive Fresnel sphere body
      if (cd < orbR) {
        float nz = sqrt(max(0.0, 1.0 - (cd / orbR) * (cd / orbR)));
        float fresnel = pow(1.0 - nz, 2.4);
        vec3 inner = mix(vec3(0.03, 0.07, 0.14), vec3(0.96, 0.98, 1.0), isWhite);
        vec3 sphere = inner + mix(coreTint, coreAccent, 0.35 + 0.35 * sin(u_time * 2.1)) * (fresnel * 1.25 + 0.14 * (1.0 + u_pulse));
        float edgeAA = smoothstep(orbR, orbR - 0.006, cd);
        col = mix(col, sphere, edgeAA);
      }
      // Crisp specular rim
      col += coreTint * exp(-abs(cd - orbR) * 260.0) * 0.95;

      // Computer-Use emerald vertical scan beam when reading a live webpage
      if (u_mode > 2.5) {
        float scanX = fract(u_time * 0.55) * aspect;
        float beam = exp(-abs(p.x - scanX) * 34.0);
        col += vec3(0.06, 0.85, 0.58) * beam * 0.28;
      }

      // Subtle vignette + dither (prevents gradient banding)
      vec2 vuv = (uv - 0.5) * vec2(1.1, 1.25);
      float vig = clamp(1.0 - dot(vuv, vuv) * mix(0.55, 0.12, isWhite), 0.55, 1.0);
      col *= vig;
      col += (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) * (1.0 / 255.0);

      // Ensure crisp subtle contrast inside the bottom HUD bar region
      if (uv.y < hudFrac) {
        col = mix(col, mix(vec3(0.02, 0.035, 0.065), vec3(0.96, 0.98, 1.0), isWhite), 0.62);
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
  let tickerEl = null;
  let inspEl = null;
  let inspUrlEl = null;
  let inspTitleEl = null;
  let inspBodyEl = null;
  let resizeObserver = null;

  let rafId = null;
  let lastTs = 0;
  let simTime = 0;
  let cssW = 320;
  let cssH = 196;
  let pointer = { x: 0.5, y: 0.45, tx: 0.5, ty: 0.45 };

  const state = {
    query: 'Ready — search to light up the highway',
    mode: 'idle', // idle | searching | fused | fetch
    channels: {},
    topHit: '',
    totalHits: 0,
    packets: [],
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
    if (state.mode === 'fetch') return 3;
    return 0;
  }

  function palette() {
    const theme = document.documentElement.getAttribute('data-theme') || 'grey';
    if (theme === 'white') {
      return {
        bg0: '#f1f5f9', bg1: '#e2e8f0', text: '#0f172a', muted: '#475569',
        chipBg: 'rgba(255,255,255,0.78)', chipBorder: 'rgba(15,23,42,0.12)',
        coreBg: '#ffffff', coreRing: '#0284c7',
        hudBg: 'rgba(255,255,255,0.78)', hudBorder: 'rgba(15,23,42,0.12)',
      };
    }
    if (theme === 'color') {
      return {
        bg0: '#04060d', bg1: '#0a0f1f', text: '#f8fafc', muted: '#a5b4fc',
        chipBg: 'rgba(8,14,32,0.68)', chipBorder: 'rgba(12,199,230,0.34)',
        coreBg: '#091020', coreRing: '#0cc7e6',
        hudBg: 'rgba(6,10,24,0.68)', hudBorder: 'rgba(12,199,230,0.34)',
      };
    }
    return {
      bg0: '#070a10', bg1: '#0f1622', text: '#f1f5f9', muted: '#94a3b8',
      chipBg: 'rgba(10,16,28,0.66)', chipBorder: 'rgba(148,163,184,0.22)',
      coreBg: '#0f172a', coreRing: '#38bdf8',
      hudBg: 'rgba(8,13,22,0.68)', hudBorder: 'rgba(148,163,184,0.22)',
    };
  }

  function compileShader(context, type, src) {
    const sh = context.createShader(type);
    context.shaderSource(sh, src);
    context.compileShader(sh);
    if (!context.getShaderParameter(sh, context.COMPILE_STATUS)) {
      console.warn('[API Highway GLSL]', context.getShaderInfoLog(sh));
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
    } catch (_e) {
      return false;
    }
    if (!context) return false;

    const vs = compileShader(context, context.VERTEX_SHADER, VS_SRC);
    const fs = compileShader(context, context.FRAGMENT_SHADER, FS_SRC);
    if (!vs || !fs) return false;

    const prog = context.createProgram();
    context.attachShader(prog, vs);
    context.attachShader(prog, fs);
    context.linkProgram(prog);
    if (!context.getProgramParameter(prog, context.LINK_STATUS)) {
      console.warn('[API Highway Link]', context.getProgramInfoLog(prog));
      return false;
    }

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
    cssH = Math.max(176, Math.round(cssW * (196 / 320)));
    if (cssH > 220) cssH = 220;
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

  function bezierPoint(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t, uu = u * u;
    return {
      x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
      y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
    };
  }

  function laneAmp(idx) {
    const lane = LANES[idx];
    const ch = lane ? state.channels[lane.id] : null;
    if (ch && ch.count > 0) return 1.0;
    if (state.mode === 'searching') return 0.78;
    if (state.mode === 'fetch' && idx === 0) return 0.95;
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

  function drawHud() {
    if (!ctx) return;
    const W = cssW;
    const H = cssH;
    const sx = W / 320;
    const sy = H / 196;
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

    const hudH = 24 * sy;
    const core = { x: W - 44 * sx, y: (H - hudH) * 0.5 + 1 };
    const topY = 24 * sy;
    const botY = 152 * sy;
    const stepY = (botY - topY) / (LANES.length - 1);
    const x0 = 94 * sx;

    // Fallback 2D Bezier rails when WebGL is unavailable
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

    // Left glassmorphic source node chips + LED dots + latency tags
    LANES.forEach((lane, i) => {
      const y = topY + i * stepY;
      const ch = state.channels[lane.id];
      const hasHits = !!(ch && ch.count > 0);
      const activeLane = state.mode === 'searching' || hasHits;

      const chipW = 78 * sx;
      const chipH = 16.5 * sy;
      const chipX = 8 * sx;
      const chipY = y - chipH * 0.5;
      roundedRect(ctx, chipX, chipY, chipW, chipH, 5);
      ctx.fillStyle = pal.chipBg;
      ctx.fill();
      ctx.strokeStyle = hasHits ? lane.color : pal.chipBorder;
      ctx.globalAlpha = hasHits ? 0.9 : 0.72;
      ctx.lineWidth = hasHits ? 1.15 : 0.85;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Glowing status LED dot
      ctx.fillStyle = activeLane ? lane.color : pal.muted;
      ctx.beginPath();
      ctx.arc(chipX + chipW - 8 * sx, y, hasHits ? 2.6 : 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Label text
      ctx.font = (hasHits ? '700 ' : '600 ') + `${Math.max(8.5, 9.2 * sy)}px -apple-system, Inter, sans-serif`;
      ctx.fillStyle = hasHits ? pal.text : pal.muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(lane.name, chipX + chipW - 14 * sx, y + 0.3);

      // Anchor dot on conduit start
      ctx.fillStyle = activeLane ? '#ffffff' : pal.muted;
      ctx.globalAlpha = activeLane ? 0.85 : 0.45;
      ctx.beginPath();
      ctx.arc(x0, y, hasHits ? 2.1 : 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Live latency badge (count · ms) with crisp halo stroke for legibility over glowing pulses
      if (ch && ch.ok && ch.count > 0) {
        const tag = `${ch.count}·${ch.ms}ms`;
        ctx.font = `700 ${Math.max(7.5, 8.2 * sy)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = (themeCode() === 2) ? 'rgba(241,245,249,0.92)' : 'rgba(6,10,20,0.88)';
        ctx.strokeText(tag, x0 + 6 * sx, y - 6.5 * sy);
        ctx.fillStyle = lane.color;
        ctx.fillText(tag, x0 + 6 * sx, y - 6.5 * sy);
      }
    });

    // Crisp HUD spark heads along exact Bezier paths
    for (const pkt of state.packets) {
      const lane = LANES[pkt.lane];
      if (!lane) continue;
      const y = topY + pkt.lane * stepY;
      const p0 = { x: x0, y };
      const p1 = { x: 162 * sx, y };
      const p2 = { x: core.x - 76 * sx, y: core.y };
      const p3 = { x: core.x - 20 * sx, y: core.y };
      const head = bezierPoint(p0, p1, p2, p3, pkt.t);
      ctx.globalAlpha = pkt.bright ? 0.95 : 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(head.x, head.y, pkt.bright ? 2.2 : 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Center holographic orb label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.text;
    ctx.font = `700 ${Math.max(8, 9 * sy)}px "JetBrains Mono", monospace`;
    ctx.fillText(state.mode === 'fetch' ? 'READ' : 'RRF', core.x, core.y - 4.5 * sy);
    ctx.fillStyle = state.mode === 'fetch' ? '#10b981' : pal.coreRing;
    ctx.font = `700 ${Math.max(6.8, 7.6 * sy)}px "JetBrains Mono", monospace`;
    ctx.fillText(state.mode === 'fetch' ? 'PAGE' : (state.totalHits > 0 ? `${state.totalHits} HIT` : 'k=60'), core.x, core.y + 5.5 * sy);

    // Bottom translucent telemetry HUD bar
    const hudY = H - hudH;
    ctx.fillStyle = pal.hudBg;
    ctx.fillRect(0, hudY, W, hudH);
    ctx.strokeStyle = pal.hudBorder;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, hudY); ctx.lineTo(W, hudY); ctx.stroke();

    const dotColor = state.mode === 'searching' ? '#38bdf8' : (state.mode === 'fused' || state.mode === 'fetch' ? '#10b981' : '#64748b');
    ctx.fillStyle = dotColor;
    ctx.beginPath(); ctx.arc(10 * sx, hudY + hudH * 0.5, 3, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = pal.text;
    ctx.font = `600 ${Math.max(8, 8.8 * sy)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    const label = state.topHit || state.query || 'API Highway Ready';
    ctx.fillText(label.length > 42 ? label.slice(0, 41) + '…' : label, 18 * sx, hudY + hudH * 0.5 + 0.3);
  }

  function renderFrame() {
    drawGL();
    drawHud();
  }

  function advance(dtSec) {
    simTime += dtSec;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dtSec * 6);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dtSec * 6);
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

  function startSearch(query, mode) {
    state.mode = 'searching';
    state.query = `FAN-OUT · ${String(query || '').trim()}`;
    state.topHit = '';
    state.totalHits = 0;
    state.channels = {};
    seedPackets(3);
    if (pillEl) { pillEl.textContent = 'LIVE STREAM'; pillEl.classList.add('active'); }
    if (tickerEl) tickerEl.textContent = `Fanning out (${mode || 'web'}) across ESPN, News, Markets & Web…`;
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
    state.topHit = first ? `#1 ${first.source || 'Web'}: ${first.title}` : `0 hits for ${payload.query || ''}`;
    seedPackets(2);
    if (pillEl) { pillEl.textContent = `${state.totalHits} FUSED`; pillEl.classList.add('active'); }
    if (tickerEl) {
      const activeNames = LANES.filter((l) => chMap[l.id] && chMap[l.id].count > 0)
        .map((l) => `${l.name} (${chMap[l.id].ms}ms)`).join(' · ');
      tickerEl.textContent = activeNames || `No live hits for "${payload.query || ''}"`;
    }
    syncSize();
    renderFrame();
  }

  function showFetch(url, title, text) {
    state.mode = 'fetch';
    state.topHit = `READ · ${title || url}`;
    seedPackets(2);
    if (pillEl) { pillEl.textContent = 'READING'; pillEl.classList.add('active'); }
    if (inspEl) {
      inspEl.classList.remove('hidden');
      if (inspUrlEl) inspUrlEl.textContent = String(url || '');
      if (inspTitleEl) inspTitleEl.textContent = String(title || url || 'Live Webpage');
      if (inspBodyEl) inspBodyEl.textContent = String(text || '').slice(0, 2800);
    }
    if (tickerEl) tickerEl.textContent = `Computer-use reader loaded: ${String(title || url).slice(0, 48)}`;
    syncSize();
    renderFrame();
  }

  function hideFetch() {
    if (inspEl) inspEl.classList.add('hidden');
    if (state.mode === 'fetch') {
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
    tickerEl = document.getElementById('api-highway-ticker');
    inspEl = document.getElementById('web-live-inspector');
    inspUrlEl = document.getElementById('web-inspector-url');
    inspTitleEl = document.getElementById('web-inspector-title');
    inspBodyEl = document.getElementById('web-inspector-body');

    const closeBtn = document.getElementById('web-inspector-close');
    if (closeBtn) closeBtn.addEventListener('click', hideFetch);
    if (!canvas) return;

    ctx = canvas.getContext('2d');
    if (glCanvas) initWebGL(glCanvas);
    updateBadge();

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
    VERSION: '2.0.0',
    init,
    startSearch,
    updateFromSearch,
    showFetch,
    hideFetch,
    stepFrame: (ms) => { syncSize(); advance(Math.max(0.016, Number(ms || 120) / 1000)); },
    getRenderer: () => glRenderer,
    getGlError: () => lastGlError,
  };
})(typeof window !== 'undefined' ? window : globalThis);
