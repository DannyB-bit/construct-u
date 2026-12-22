/* Construct U — Obsidian GPU Backdrop v1.7.0 (window.ConstructUGpuBackdrop)
 * Cinema-grade, ultra-subtle obsidian velvet shader for the Dark theme.
 * Priority: WebGPU (WGSL) -> WebGL2/WebGL1 (GLSL) -> pure CSS #000000.
 * Zero external deps, DPR capped, pauses automatically when hidden or non-dark.
 */
(function (root) {
  'use strict';

  const WGSL_SRC = /* wgsl */ `
    struct Uniforms {
      time : f32,
      resX : f32,
      resY : f32,
      mouseX : f32,
      mouseY : f32,
      pad0 : f32,
      pad1 : f32,
      pad2 : f32,
    };
    @group(0) @binding(0) var<uniform> u : Uniforms;

    @vertex
    fn vs(@builtin(vertex_index) idx : u32) -> @builtin(position) vec4<f32> {
      var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0)
      );
      return vec4<f32>(pos[idx], 0.0, 1.0);
    }

    fn hash(p : vec2<f32>) -> f32 {
      return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453123);
    }

    fn noise(p : vec2<f32>) -> f32 {
      let i = floor(p);
      let f = fract(p);
      let s = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2<f32>(1.0, 0.0)), s.x),
        mix(hash(i + vec2<f32>(0.0, 1.0)), hash(i + vec2<f32>(1.0, 1.0)), s.x),
        s.y
      );
    }

    @fragment
    fn fs(@builtin(position) frag : vec4<f32>) -> @location(0) vec4<f32> {
      let res = max(vec2<f32>(u.resX, u.resY), vec2<f32>(1.0));
      let uv = frag.xy / res;
      let aspect = res.x / res.y;
      var p = (uv - 0.5) * vec2<f32>(aspect, 1.0);
      let m = (vec2<f32>(u.mouseX, 1.0 - u.mouseY) - 0.5) * vec2<f32>(aspect, 1.0);
      let t = u.time * 0.14;

      let n1 = noise(p * 2.4 + vec2<f32>(t, -t * 0.6));
      let n2 = noise(p * 4.8 + vec2<f32>(-t * 0.7, t * 0.5) + n1 * 0.75);
      let silk = smoothstep(0.28, 0.92, n2);

      let centerGlow = exp(-dot(p, p) * 2.35) * 0.055;
      let mouseGlow = exp(-dot(p - m, p - m) * 5.2) * 0.032;
      let vignette = smoothstep(1.35, 0.25, length(p));
      let dither = (hash(frag.xy + fract(u.time)) - 0.5) / 255.0;

      let lum = (silk * 0.026 * vignette) + centerGlow + mouseGlow + dither;
      let col = vec3<f32>(lum * 0.97, lum * 0.985, lum * 1.02);
      return vec4<f32>(clamp(col, vec3<f32>(0.0), vec3<f32>(0.12)), 1.0);
    }
  `;

  const GL_VS = `attribute vec2 a_pos; void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;
  const GL_FS = `
    precision highp float;
    uniform float u_time;
    uniform vec2 u_res;
    uniform vec2 u_mouse;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
    float noise(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p);
      vec2 s = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), s.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), s.x), s.y);
    }
    void main() {
      vec2 res = max(u_res, vec2(1.0));
      vec2 uv = gl_FragCoord.xy / res;
      float aspect = res.x / res.y;
      vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
      vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);
      float t = u_time * 0.14;
      float n1 = noise(p * 2.4 + vec2(t, -t * 0.6));
      float n2 = noise(p * 4.8 + vec2(-t * 0.7, t * 0.5) + n1 * 0.75);
      float silk = smoothstep(0.28, 0.92, n2);
      float centerGlow = exp(-dot(p, p) * 2.35) * 0.055;
      float mouseGlow = exp(-dot(p - m, p - m) * 5.2) * 0.032;
      float vignette = smoothstep(1.35, 0.25, length(p));
      float dither = (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) / 255.0;
      float lum = (silk * 0.026 * vignette) + centerGlow + mouseGlow + dither;
      vec3 col = clamp(vec3(lum * 0.97, lum * 0.985, lum * 1.02), 0.0, 0.12);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  let canvas = null;
  let backend = 'css';
  let active = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let startTime = 0;
  let drawFn = null;
  let resizeFn = null;
  const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
  const FRAME_INTERVAL_MS = 1000 / 30; // smooth calm 30fps cap for low CPU/GPU usage

  function reducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch { return false; }
  }

  function resizeCanvas() {
    if (!canvas) return { w: 1, h: 1, dpr: 1 };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (resizeFn) resizeFn(w, h);
    return { w, h, dpr };
  }

  async function initWebGPU(el) {
    if (!navigator.gpu) return false;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return false;
    const device = await adapter.requestDevice();
    const ctx = el.getContext('webgpu');
    if (!ctx) return false;
    const format = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format, alphaMode: 'opaque' });
    const module = device.createShaderModule({ code: WGSL_SRC });
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'triangle-list' }
    });
    const uniformBuf = device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuf } }]
    });
    const data = new Float32Array(8);
    drawFn = (t) => {
      data[0] = t; data[1] = el.width; data[2] = el.height;
      data[3] = mouse.x; data[4] = mouse.y;
      device.queue.writeBuffer(uniformBuf, 0, data);
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({
        colorAttachments: [{
          view: ctx.getCurrentTexture().createView(),
          loadOp: 'clear', storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 }
        }]
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([enc.finish()]);
    };
    resizeFn = () => ctx.configure({ device, format, alphaMode: 'opaque' });
    backend = 'webgpu';
    return true;
  }

  function initWebGL(el) {
    const gl = el.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' })
            || el.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return false;
    const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader err');
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, GL_VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, GL_FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link err');
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const locPos = gl.getAttribLocation(prog, 'a_pos');
    const locTime = gl.getUniformLocation(prog, 'u_time');
    const locRes = gl.getUniformLocation(prog, 'u_res');
    const locMouse = gl.getUniformLocation(prog, 'u_mouse');
    gl.useProgram(prog);
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);
    resizeFn = (w, h) => gl.viewport(0, 0, w, h);
    drawFn = (t) => {
      gl.uniform1f(locTime, t);
      gl.uniform2f(locRes, el.width, el.height);
      gl.uniform2f(locMouse, mouse.x, 1.0 - mouse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    backend = isGL2 ? 'webgl2' : 'webgl';
    return true;
  }

  function loop(now) {
    if (!active || document.hidden || !drawFn) { rafId = 0; return; }
    rafId = requestAnimationFrame(loop);
    if (now - lastFrameMs < FRAME_INTERVAL_MS) return;
    lastFrameMs = now;
    mouse.x += (mouse.tx - mouse.x) * 0.08;
    mouse.y += (mouse.ty - mouse.y) * 0.08;
    try { drawFn((now - startTime) * 0.001); }
    catch (err) { console.warn('GPU backdrop paused:', err); stop(); }
  }

  function start() {
    if (!active || !drawFn || document.hidden) return;
    resizeCanvas();
    if (!startTime) startTime = performance.now();
    if (reducedMotion()) {
      try { drawFn(0); } catch { /* ignore */ }
      return;
    }
    if (!rafId) rafId = requestAnimationFrame(loop);
  }

  function stop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  async function init(canvasEl) {
    canvas = canvasEl || (typeof document !== 'undefined' ? document.getElementById('gpu-backdrop') : null);
    if (!canvas) return getStatus();
    resizeCanvas();
    try {
      const okGpu = await initWebGPU(canvas);
      if (!okGpu) initWebGL(canvas);
    } catch (err) {
      console.warn('WebGPU init failed, falling back to WebGL:', err);
      try { initWebGL(canvas); } catch (err2) { console.warn('WebGL init failed, using CSS fallback:', err2); backend = 'css'; }
    }
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('pointermove', (e) => {
      mouse.tx = e.clientX / Math.max(1, window.innerWidth);
      mouse.ty = e.clientY / Math.max(1, window.innerHeight);
    }, { passive: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    if (active) start();
    return getStatus();
  }

  function setActive(flag) {
    active = Boolean(flag);
    if (canvas) canvas.classList.toggle('active', active && backend !== 'css');
    if (active) start(); else stop();
  }

  function getStatus() {
    return {
      version: '1.7.0',
      backend,
      active,
      running: Boolean(rafId),
      dpr: typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1,
      fpsCap: 30
    };
  }

  const api = { version: '1.7.0', init, setActive, getStatus, stop };
  root.ConstructUGpuBackdrop = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
