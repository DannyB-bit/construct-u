/* Construct U — FrontEnd Wind-Tunnel Portal Warp & 3D Space Engine (Zero-Build Canvas 3D) */
(function (global) {
  'use strict';

  function reducedMotion() {
    return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function playPortalWarp(direction, onMidpoint, onComplete) {
    const isOut = direction === 'out';
    if (reducedMotion()) {
      if (onMidpoint) onMidpoint();
      if (onComplete) onComplete();
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'fe-warp-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(global.devicePixelRatio || 1, 1.75);
    const resize = () => {
      canvas.width = Math.floor(global.innerWidth * dpr);
      canvas.height = Math.floor(global.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const w = () => global.innerWidth;
    const h = () => global.innerHeight;
    const palette = ['#00f2ff', '#38bdf8', '#ff2d6f', '#f5b942', '#64ffda'];
    const particles = Array.from({ length: 130 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: 0.12 + Math.random() * 1.15,
      z: 0.08 + Math.random() * 1.0,
      speed: 0.022 + Math.random() * 0.036,
      color: palette[i % palette.length],
      len: 14 + Math.random() * 44,
    }));

    const duration = 820;
    const t0 = performance.now();
    let midFired = false;

    function frame(now) {
      const p = Math.min(1, (now - t0) / duration);
      const speedMul = isOut ? (1 - p * 0.55) : Math.sin(p * Math.PI) * 1.6 + 0.55;
      const alpha = p < 0.2 ? p / 0.2 : p > 0.8 ? (1 - p) / 0.2 : 1;

      if (!midFired && p >= 0.48) {
        midFired = true;
        if (onMidpoint) onMidpoint();
      }

      const cx = w() / 2;
      const cy = h() / 2;
      const maxR = Math.hypot(cx, cy);

      ctx.fillStyle = `rgba(3, 5, 14, ${0.42 + (1 - alpha) * 0.3})`;
      ctx.fillRect(0, 0, w(), h());

      // Swirling perspective wind-tunnel rings
      for (let rIdx = 0; rIdx < 9; rIdx++) {
        const phase = ((rIdx / 9) + (isOut ? -p * 1.7 : p * 1.7) + 10) % 1;
        const rad = Math.pow(phase, 1.9) * maxR * 1.18;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rad, rad * (0.86 + 0.14 * Math.sin(p * 6 + rIdx)), p * 1.4 + rIdx * 0.2, 0, Math.PI * 2);
        ctx.strokeStyle = rIdx % 2 === 0 ? `rgba(0, 242, 255, ${0.52 * phase * alpha})` : `rgba(255, 45, 111, ${0.48 * phase * alpha})`;
        ctx.lineWidth = 1.2 + phase * 3.8;
        ctx.stroke();
      }

      // High-velocity radial streaks
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((isOut ? -1 : 1) * p * 0.35);
      for (const s of particles) {
        s.z += (isOut ? -s.speed : s.speed) * speedMul * -1.45;
        if (s.z <= 0.04) s.z = 1.05;
        if (s.z > 1.1) s.z = 0.05;
        const k1 = 1 / s.z;
        const k0 = 1 / Math.min(1.3, s.z + 0.05 * speedMul + 0.02);
        const rBase = s.radius * Math.min(w(), h()) * 0.24;
        ctx.beginPath();
        ctx.moveTo(Math.cos(s.angle) * rBase * k0, Math.sin(s.angle) * rBase * k0);
        ctx.lineTo(Math.cos(s.angle) * rBase * k1, Math.sin(s.angle) * rBase * k1);
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = Math.min(1, alpha * (1.2 - s.z));
        ctx.lineWidth = Math.max(0.8, (1.15 - s.z) * 3.2);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      // Bright portal core flash at midpoint
      const flash = Math.max(0, 1 - Math.abs(p - 0.5) * 4.5);
      if (flash > 0.01) {
        const grd = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR * 0.58);
        grd.addColorStop(0, `rgba(255, 255, 255, ${flash * 0.92})`);
        grd.addColorStop(0.32, `rgba(0, 242, 255, ${flash * 0.55})`);
        grd.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, w(), h());
      }

      if (p < 1) {
        requestAnimationFrame(frame);
      } else {
        canvas.remove();
        if (onComplete) onComplete();
      }
    }

    requestAnimationFrame(frame);
  }

  function mountSpaceCanvas(canvas, getSpace, onSelectObj) {
    const ctx = canvas.getContext('2d');
    const cam = { x: 0, y: 2.3, z: 7.4, yaw: 0, pitch: -0.1, dist: 1 };
    const keys = new Set();
    let dragging = false, moved = false, lastX = 0, lastY = 0, raf = 0, disposed = false;
    let lastHits = [];

    const stars = Array.from({ length: 110 }, () => ({
      x: (Math.random() - 0.5) * 44,
      y: Math.random() * 14 + 0.5,
      z: (Math.random() - 0.5) * 44,
      s: 0.7 + Math.random() * 1.6,
    }));

    function project(wx, wy, wz, cw, ch) {
      const dx = wx - cam.x;
      const dy = wy - cam.y;
      const dz = wz - cam.z;
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const x1 = dx * cy - dz * sy;
      const z1 = dx * sy + dz * cy;
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      const y2 = dy * cp - z1 * sp;
      const z2 = -(dy * sp + z1 * cp);
      if (z2 < 0.35) return null;
      const fov = Math.min(cw, ch) * 0.92;
      return { x: cw / 2 + (x1 / z2) * fov, y: ch / 2 - (y2 / z2) * fov, z: z2, s: fov / z2 };
    }

    function drawObject(obj, t, cw, ch) {
      const bob = obj.type === 'sphere' || obj.type === 'ring' ? Math.sin(t * 1.6 + obj.x) * 0.18 : 0;
      const p = project(obj.x, obj.y + bob, obj.z, cw, ch);
      if (!p) return null;
      const sz = Math.max(8, p.s * (obj.scale || 1));
      ctx.save();
      ctx.shadowColor = obj.color || '#00e5ff';
      ctx.shadowBlur = Math.min(26, sz * 0.42);
      ctx.strokeStyle = obj.color || '#00e5ff';
      ctx.fillStyle = `${obj.color || '#00e5ff'}28`;

      if (obj.type === 'portal') {
        ctx.lineWidth = Math.max(2, sz * 0.085);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, sz * 0.68, sz * 0.96, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, sz * 0.44, sz * 0.68, t * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (obj.type === 'monolith' || obj.type === 'pillar') {
        const w = obj.type === 'pillar' ? sz * 0.32 : sz * 0.58;
        const h = obj.type === 'pillar' ? sz * 1.55 : sz * 1.15;
        ctx.lineWidth = 2;
        ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
        ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
        ctx.beginPath();
        ctx.moveTo(p.x - w / 2, p.y - h / 2 + 8);
        ctx.lineTo(p.x + w / 2, p.y - h / 2 + 8);
        ctx.stroke();
      } else if (obj.type === 'screen') {
        const w = sz * 1.35, h = sz * 0.78;
        ctx.lineWidth = 2.2;
        ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
        ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
        ctx.beginPath();
        ctx.moveTo(p.x - w * 0.12, p.y - h * 0.18);
        ctx.lineTo(p.x + w * 0.16, p.y);
        ctx.lineTo(p.x - w * 0.12, p.y + h * 0.18);
        ctx.closePath();
        ctx.stroke();
      } else if (obj.type === 'ring') {
        ctx.lineWidth = Math.max(1.8, sz * 0.055);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, sz * 0.85, sz * 0.34, Math.sin(t * 0.6) * 0.35, 0, Math.PI * 2);
        ctx.stroke();
      } else if (obj.type === 'lattice') {
        const r = sz * 0.56;
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 6; i++) {
          const a = t * 0.8 + (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.72);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.72, Math.max(2, r * 0.11), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      if (obj.label) {
        ctx.font = '600 11px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = getSpace().sky === 'clean-gallery' ? '#0f172a' : '#f1f5f9';
        ctx.fillText(obj.label, p.x, p.y - sz * 0.78 - 6);
      }
      return { obj, x: p.x, y: p.y, r: Math.max(20, sz * 0.72), z: p.z };
    }

    function tick(now) {
      if (disposed) return;
      const t = now * 0.001;
      const sp = getSpace();
      const sky = (global.ConstructUFrontEndData.SKY_PRESETS[sp.sky]) || global.ConstructUFrontEndData.SKY_PRESETS['oncyber-void'];
      const cw = canvas.clientWidth || 640;
      const ch = canvas.clientHeight || 360;
      const dpr = Math.min(global.devicePixelRatio || 1, 1.75);
      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Keyboard WASD/arrow camera fly
      const mv = 0.095;
      const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
      const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
      if (keys.has('w') || keys.has('arrowup')) { cam.x += fx * mv; cam.z += fz * mv; }
      if (keys.has('s') || keys.has('arrowdown')) { cam.x -= fx * mv; cam.z -= fz * mv; }
      if (keys.has('a') || keys.has('arrowleft')) { cam.x -= rx * mv; cam.z -= rz * mv; }
      if (keys.has('d') || keys.has('arrowright')) { cam.x += rx * mv; cam.z += rz * mv; }

      const bg = ctx.createLinearGradient(0, 0, 0, ch);
      bg.addColorStop(0, sky.bg0);
      bg.addColorStop(1, sky.bg1);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);

      // Ambient stars
      ctx.fillStyle = sky.grid;
      for (const st of stars) {
        const spj = project(st.x, st.y, st.z, cw, ch);
        if (spj && spj.z < 36) {
          ctx.globalAlpha = Math.max(0.08, 0.55 - spj.z / 50);
          ctx.fillRect(spj.x, spj.y, st.s, st.s);
        }
      }
      ctx.globalAlpha = 1;

      // Perspective floor grid (scrolling gently like a wind tunnel)
      const flow = ((t * (sp.tunnelSpeed || 1) * 0.9) % 2);
      ctx.strokeStyle = sky.grid;
      ctx.lineWidth = 1;
      for (let gx = -16; gx <= 16; gx += 2) {
        const a = project(gx, 0, -24, cw, ch), b = project(gx, 0, 12, cw, ch);
        if (a && b) {
          ctx.globalAlpha = 0.22;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      for (let gz = -22; gz <= 10; gz += 2) {
        const z = gz + flow;
        const a = project(-16, 0, z, cw, ch), b = project(16, 0, z, cw, ch);
        if (a && b) {
          ctx.globalAlpha = Math.max(0.05, 0.34 - (Math.abs(z) / 40));
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      // Depth-sorted 3D space objects
      const sorted = (sp.objects || []).slice().sort((o1, o2) => {
        const d1 = (o1.x - cam.x) ** 2 + (o1.z - cam.z) ** 2;
        const d2 = (o2.x - cam.x) ** 2 + (o2.z - cam.z) ** 2;
        return d2 - d1;
      });
      lastHits = sorted.map((o) => drawObject(o, t, cw, ch)).filter(Boolean);

      if (!reducedMotion()) raf = requestAnimationFrame(tick);
    }

    const onDown = (e) => { dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY; };
    const onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      cam.yaw -= dx * 0.006;
      cam.pitch = Math.max(-0.7, Math.min(0.7, cam.pitch + dy * 0.004));
      lastX = e.clientX; lastY = e.clientY;
    };
    const onUp = (e) => {
      dragging = false;
      if (!moved && onSelectObj) {
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left, my = e.clientY - rect.top;
        const hit = lastHits.slice().reverse().find((h) => Math.hypot(h.x - mx, h.y - my) <= h.r);
        if (hit) onSelectObj(hit.obj);
      }
    };
    const onWheel = (e) => {
      e.preventDefault();
      const s = e.deltaY * 0.006;
      cam.x += Math.sin(cam.yaw) * s;
      cam.z += Math.cos(cam.yaw) * s;
    };
    const onKeyDown = (e) => { if (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') keys.add(e.key.toLowerCase()); };
    const onKeyUp = (e) => keys.delete(e.key.toLowerCase());

    canvas.addEventListener('pointerdown', onDown);
    global.addEventListener('pointermove', onMove);
    global.addEventListener('pointerup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    global.addEventListener('keydown', onKeyDown);
    global.addEventListener('keyup', onKeyUp);
    raf = requestAnimationFrame(tick);

    return {
      redraw: () => { if (!raf) tick(performance.now()); },
      resetCamera: () => { cam.x = 0; cam.y = 2.3; cam.z = 7.4; cam.yaw = 0; cam.pitch = -0.1; },
      destroy: () => {
        disposed = true;
        cancelAnimationFrame(raf);
        canvas.removeEventListener('pointerdown', onDown);
        global.removeEventListener('pointermove', onMove);
        global.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('wheel', onWheel);
        global.removeEventListener('keydown', onKeyDown);
        global.removeEventListener('keyup', onKeyUp);
      },
    };
  }

  global.ConstructUFrontEndPortal = { playPortalWarp, mountSpaceCanvas, reducedMotion };
})(window);
