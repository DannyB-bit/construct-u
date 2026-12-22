/* Construct U — FrontEnd Wind-Tunnel Portal & True 3D Architectural Space Engine (v1.14.0) */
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
    canvas.width = Math.floor(global.innerWidth * dpr);
    canvas.height = Math.floor(global.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = () => global.innerWidth;
    const h = () => global.innerHeight;
    const palette = ['#00f2ff', '#38bdf8', '#ff2d6f', '#f5b942', '#64ffda', '#a78bfa'];
    const particles = Array.from({ length: 160 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: 0.1 + Math.random() * 1.25,
      z: 0.06 + Math.random() * 1.05,
      speed: 0.025 + Math.random() * 0.04,
      color: palette[i % palette.length],
    }));

    const duration = 760;
    const t0 = performance.now();
    let midFired = false;

    function frame(now) {
      const p = Math.min(1, (now - t0) / duration);
      const ease = Math.sin(p * Math.PI);
      const speedMul = isOut ? (1 - p * 0.45) : (ease * 1.9 + 0.55);
      const alpha = p < 0.18 ? p / 0.18 : p > 0.82 ? (1 - p) / 0.18 : 1;
      if (!midFired && p >= 0.48) { midFired = true; if (onMidpoint) onMidpoint(); }

      const cx = w() / 2, cy = h() / 2, maxR = Math.hypot(cx, cy);
      ctx.fillStyle = `rgba(3, 5, 14, ${0.38 + (1 - alpha) * 0.34})`;
      ctx.fillRect(0, 0, w(), h());

      for (let rIdx = 0; rIdx < 11; rIdx++) {
        const phase = ((rIdx / 11) + (isOut ? -p * 1.85 : p * 1.85) + 10) % 1;
        const rad = Math.pow(phase, 1.95) * maxR * 1.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rad, rad * (0.85 + 0.15 * Math.sin(p * 6 + rIdx)), p * 1.5 + rIdx * 0.25, 0, Math.PI * 2);
        const col = rIdx % 3 === 0 ? '0, 242, 255' : rIdx % 3 === 1 ? '255, 45, 111' : '167, 139, 250';
        ctx.strokeStyle = `rgba(${col}, ${0.58 * phase * alpha})`;
        ctx.lineWidth = 1 + phase * 4.2;
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((isOut ? -1 : 1) * p * 0.42);
      for (const s of particles) {
        s.z += (isOut ? s.speed : -s.speed) * speedMul * 1.5;
        if (s.z <= 0.04) s.z = 1.08;
        if (s.z > 1.12) s.z = 0.05;
        const k1 = 1 / s.z, k0 = 1 / Math.min(1.35, s.z + 0.06 * speedMul + 0.02);
        const rBase = s.radius * Math.min(w(), h()) * 0.22;
        ctx.beginPath();
        ctx.moveTo(Math.cos(s.angle) * rBase * k0, Math.sin(s.angle) * rBase * k0);
        ctx.lineTo(Math.cos(s.angle) * rBase * k1, Math.sin(s.angle) * rBase * k1);
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = Math.min(1, alpha * (1.25 - s.z));
        ctx.lineWidth = Math.max(0.8, (1.15 - s.z) * 3.4);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      const flash = Math.max(0, 1 - Math.abs(p - 0.5) * 4.6);
      if (flash > 0.01) {
        const grd = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR * 0.62);
        grd.addColorStop(0, `rgba(255,255,255,${flash * 0.94})`);
        grd.addColorStop(0.3, `rgba(0,242,255,${flash * 0.55})`);
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, w(), h());
      }

      if (p < 1) requestAnimationFrame(frame);
      else { canvas.remove(); if (onComplete) onComplete(); }
    }
    requestAnimationFrame(frame);
  }

  function hexAlpha(hex, a) {
    const h = String(hex || '#00f2ff').replace('#', '');
    if (h.length !== 6) return `rgba(0,242,255,${a})`;
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  }

  function rotY(p, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c];
  }

  function rotX(p, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
  }

  function mountSpaceCanvas(canvas, getSpace, onSelectObj) {
    const ctx = canvas.getContext('2d');
    const cam = { x: 0, y: 2.35, z: 9.2, yaw: 0, pitch: -0.09, tx: 0, ty: 2.35, tz: 9.2, tyaw: 0, tpitch: -0.09 };
    let autoOrbit = true;
    const keys = new Set();
    let dragging = false, moved = false, lastX = 0, lastY = 0, raf = 0, disposed = false;
    let lastHits = [];

    const stars = Array.from({ length: 130 }, () => ({
      x: (Math.random() - 0.5) * 48, y: Math.random() * 14 + 0.6, z: (Math.random() - 0.5) * 48, s: 0.7 + Math.random() * 1.5,
    }));
    const sparks = Array.from({ length: 28 }, (_, i) => ({
      a: (i / 28) * Math.PI * 2, r: 0.55 + Math.random() * 0.9, h: Math.random() * 3.4, sp: 0.4 + Math.random() * 0.7,
    }));

    function project(wx, wy, wz, cw, ch) {
      const dx = wx - cam.x, dy = wy - cam.y, dz = wz - cam.z;
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const x1 = dx * cy - dz * sy, z1 = dx * sy + dz * cy;
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      const y2 = dy * cp - z1 * sp, z2 = -(dy * sp + z1 * cp);
      if (z2 < 0.35) return null;
      const fov = Math.min(cw, ch) * 0.88;
      return { x: cw / 2 + (x1 / z2) * fov, y: ch / 2 - (y2 / z2) * fov, z: z2, s: fov / z2 };
    }

    function drawBox3D(cx, cy, cz, sx, sy, sz, yaw, color, cw, ch, fillA) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const verts = [
        [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
        [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
      ].map((v) => {
        const r = rotY(v, yaw);
        return project(cx + r[0], cy + r[1], cz + r[2], cw, ch);
      });
      if (verts.some((v) => !v)) return;
      const faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]];
      const ordered = faces.map((f) => ({ f, z: f.reduce((s, i) => s + verts[i].z, 0) / 4 })).sort((a, b) => b.z - a.z);
      ordered.forEach((entry, idx) => {
        const pts = entry.f.map((i) => verts[i]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fillStyle = hexAlpha(color, (fillA || 0.14) + idx * 0.025);
        ctx.fill();
        ctx.strokeStyle = hexAlpha(color, 0.72);
        ctx.lineWidth = 1.25;
        ctx.stroke();
      });
    }

    function drawRing3D(cx, cy, cz, rad, tiltX, spinY, segs, color, cw, ch, lw) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        let pt = [Math.cos(a) * rad, Math.sin(a) * rad, 0];
        pt = rotY(rotX(pt, tiltX), spinY);
        const p = project(cx + pt[0], cy + pt[1], cz + pt[2], cw, ch);
        if (!p) continue;
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lw || 2;
      ctx.stroke();
    }

    function drawObject3D(obj, t, cw, ch, isLight) {
      const col = obj.color || '#00f2ff';
      const sc = obj.scale || 1;
      const bob = (obj.type === 'sphere' || obj.type === 'lattice' || obj.type === 'ring') ? Math.sin(t * 1.4 + obj.x) * 0.16 : 0;
      const oy = obj.y + bob;

      // Ground reflection pool
      const floorP = project(obj.x, 0.02, obj.z, cw, ch);
      if (floorP) {
        const rr = Math.max(10, floorP.s * sc * 0.92);
        const g = ctx.createRadialGradient(floorP.x, floorP.y, 1, floorP.x, floorP.y, rr);
        g.addColorStop(0, hexAlpha(col, isLight ? 0.24 : 0.34));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(floorP.x, floorP.y, rr, rr * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const center = project(obj.x, oy, obj.z, cw, ch);
      if (!center) return null;

      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = isLight ? 8 : 16;

      if (obj.type === 'portal') {
        drawRing3D(obj.x, oy, obj.z, 1.38 * sc, 0, 0, 42, hexAlpha(col, 0.95), cw, ch, 4.2);
        drawRing3D(obj.x, oy, obj.z, 1.15 * sc, 0.25, t * 0.85, 36, hexAlpha('#ff2d6f', 0.82), cw, ch, 2.2);
        drawRing3D(obj.x, oy, obj.z, 0.9 * sc, -0.35, -t * 1.1, 32, hexAlpha('#64ffda', 0.72), cw, ch, 1.6);
        const gr = Math.max(16, center.s * sc * 0.95);
        const pg = ctx.createRadialGradient(center.x, center.y, 2, center.x, center.y, gr);
        pg.addColorStop(0, hexAlpha('#ffffff', isLight ? 0.55 : 0.45));
        pg.addColorStop(0.35, hexAlpha(col, 0.3));
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(center.x, center.y, gr, 0, Math.PI * 2); ctx.fill();
        for (const sp of sparks) {
          const sy = ((sp.h + t * sp.sp) % 3.2);
          const p = project(obj.x + Math.cos(sp.a + t * 0.6) * sp.r * sc, sy, obj.z + Math.sin(sp.a + t * 0.6) * 0.5, cw, ch);
          if (p) { ctx.fillStyle = hexAlpha(col, 0.75 * (1 - sy / 3.4)); ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
        }
      } else if (obj.type === 'monolith') {
        drawBox3D(obj.x, oy, obj.z, 0.95 * sc, 2.0 * sc, 0.5 * sc, t * 0.32 + obj.x, col, cw, ch, 0.16);
      } else if (obj.type === 'pillar') {
        drawBox3D(obj.x, oy, obj.z, 0.48 * sc, 2.8 * sc, 0.48 * sc, t * 0.25, col, cw, ch, 0.18);
      } else if (obj.type === 'screen') {
        drawBox3D(obj.x, oy, obj.z, 2.2 * sc, 1.28 * sc, 0.14 * sc, -0.22 + Math.sin(t * 0.4) * 0.06, col, cw, ch, 0.22);
        const tri = [[-0.2, 0.22], [0.28, 0], [-0.2, -0.22]].map((q) => project(obj.x + q[0] * sc, oy + q[1] * sc, obj.z + 0.12 * sc, cw, ch));
        if (tri.every(Boolean)) {
          ctx.beginPath(); ctx.moveTo(tri[0].x, tri[0].y); ctx.lineTo(tri[1].x, tri[1].y); ctx.lineTo(tri[2].x, tri[2].y); ctx.closePath();
          ctx.fillStyle = hexAlpha('#ffffff', 0.85); ctx.fill();
        }
      } else if (obj.type === 'ring') {
        drawRing3D(obj.x, oy, obj.z, 0.95 * sc, 1.15, t * 0.65, 36, hexAlpha(col, 0.95), cw, ch, 2.5);
        drawRing3D(obj.x, oy, obj.z, 0.72 * sc, 0.45, -t * 0.95, 28, hexAlpha('#00f2ff', 0.65), cw, ch, 1.5);
      } else if (obj.type === 'lattice') {
        drawBox3D(obj.x, oy, obj.z, 0.9 * sc, 0.9 * sc, 0.9 * sc, t * 0.7, col, cw, ch, 0.1);
        drawRing3D(obj.x, oy, obj.z, 0.92 * sc, 0.9, t * 0.9, 24, hexAlpha(col, 0.6), cw, ch, 1.4);
      } else {
        drawRing3D(obj.x, oy, obj.z, 0.72 * sc, 0, t * 0.7, 28, hexAlpha(col, 0.82), cw, ch, 1.6);
        drawRing3D(obj.x, oy, obj.z, 0.72 * sc, Math.PI / 2, t * 0.5, 28, hexAlpha(col, 0.7), cw, ch, 1.4);
        drawRing3D(obj.x, oy, obj.z, 0.72 * sc, Math.PI / 4, -t * 0.6, 28, hexAlpha('#ffffff', 0.45), cw, ch, 1.2);
        const r = Math.max(8, center.s * sc * 0.52);
        const sg = ctx.createRadialGradient(center.x - r * 0.25, center.y - r * 0.25, 1, center.x, center.y, r);
        sg.addColorStop(0, hexAlpha('#ffffff', 0.9)); sg.addColorStop(0.5, hexAlpha(col, 0.55)); sg.addColorStop(1, hexAlpha(col, 0.08));
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(center.x, center.y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      const top = project(obj.x, oy + (obj.type === 'pillar' ? 1.7 : obj.type === 'portal' ? 1.85 : obj.type === 'monolith' ? 1.35 : 1.05) * sc, obj.z, cw, ch);
      return { obj, x: center.x, y: center.y, lx: (top || center).x, ly: (top || center).y - 12, r: Math.max(24, center.s * sc * 0.95), z: center.z };
    }

    function drawLabels(hits, isLight) {
      const placed = [];
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      for (const h of hits.slice().sort((a, b) => a.z - b.z)) {
        const text = h.obj.label || '';
        if (!text) continue;
        const tw = ctx.measureText(text).width + 22;
        const th = 22;
        let bx = h.lx - tw / 2, by = h.ly - th / 2;
        for (let iter = 0; iter < 6; iter++) {
          const hit = placed.find((r) => !(bx + tw < r.x || bx > r.x + r.w || by + th < r.y || by > r.y + r.h));
          if (!hit) break;
          by = hit.y - th - 6;
        }
        placed.push({ x: bx, y: by, w: tw, h: th });

        ctx.save();
        ctx.fillStyle = isLight ? 'rgba(255,255,255,0.88)' : 'rgba(7,11,24,0.82)';
        ctx.strokeStyle = hexAlpha(h.obj.color || '#00f2ff', 0.6);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx, by, tw, th, 999) : ctx.rect(bx, by, tw, th);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = h.obj.color || '#00f2ff';
        ctx.beginPath(); ctx.arc(bx + 9, by + th / 2, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = isLight ? '#0f172a' : '#f1f5f9';
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + 16, by + th / 2 + 0.5);
        ctx.restore();
      }
    }

    function tick(now) {
      if (disposed) return;
      const t = now * 0.001;
      const sp = getSpace();
      const sky = global.ConstructUFrontEndData.SKY_PRESETS[sp.sky] || global.ConstructUFrontEndData.SKY_PRESETS['oncyber-void'];
      const isLight = sp.sky === 'clean-gallery';
      const cw = canvas.clientWidth || 640, ch = canvas.clientHeight || 360;
      const dpr = Math.min(global.devicePixelRatio || 1, 1.75);
      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr); canvas.height = Math.floor(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (autoOrbit && !dragging && !reducedMotion()) cam.tyaw = Math.sin(t * 0.16) * 0.18;
      const mv = 0.12;
      const fx = -Math.sin(cam.tyaw), fz = -Math.cos(cam.tyaw);
      const rx = Math.cos(cam.tyaw), rz = -Math.sin(cam.tyaw);
      if (keys.has('w') || keys.has('arrowup')) { cam.tx += fx * mv; cam.tz += fz * mv; }
      if (keys.has('s') || keys.has('arrowdown')) { cam.tx -= fx * mv; cam.tz -= fz * mv; }
      if (keys.has('a') || keys.has('arrowleft')) { cam.tx -= rx * mv; cam.tz -= rz * mv; }
      if (keys.has('d') || keys.has('arrowright')) { cam.tx += rx * mv; cam.tz += rz * mv; }
      if (keys.has('e')) cam.ty += 0.06;
      if (keys.has('q')) cam.ty = Math.max(0.8, cam.ty - 0.06);

      // Smooth inertial camera damping
      const lerp = 0.12;
      cam.x += (cam.tx - cam.x) * lerp; cam.y += (cam.ty - cam.y) * lerp; cam.z += (cam.tz - cam.z) * lerp;
      cam.yaw += (cam.tyaw - cam.yaw) * lerp; cam.pitch += (cam.tpitch - cam.pitch) * lerp;

      // Sky gradient + volumetric horizon bloom
      const bg = ctx.createLinearGradient(0, 0, 0, ch);
      bg.addColorStop(0, sky.bg0); bg.addColorStop(0.55, sky.bg1); bg.addColorStop(1, sky.fog);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);

      const horP = project(0, 0, -24, cw, ch);
      const hy = horP ? Math.min(ch * 0.72, Math.max(ch * 0.25, horP.y)) : ch * 0.5;
      const hg = ctx.createRadialGradient(cw / 2, hy, 12, cw / 2, hy, cw * 0.58);
      hg.addColorStop(0, hexAlpha(sky.accent, isLight ? 0.16 : 0.26));
      hg.addColorStop(0.5, hexAlpha(sky.grid, isLight ? 0.08 : 0.14));
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hg; ctx.fillRect(0, 0, cw, ch);

      // Stars
      ctx.fillStyle = sky.grid;
      for (const st of stars) {
        const spj = project(st.x, st.y, st.z, cw, ch);
        if (spj && spj.z < 40) { ctx.globalAlpha = Math.max(0.08, 0.55 - spj.z / 52); ctx.fillRect(spj.x, spj.y, st.s, st.s); }
      }
      ctx.globalAlpha = 1;

      // Perspective reflective floor grid
      const flow = ((t * (sp.tunnelSpeed || 1) * 0.75) % 2);
      ctx.strokeStyle = sky.grid;
      for (let gx = -18; gx <= 18; gx += 2) {
        const a = project(gx, 0, -26, cw, ch), b = project(gx, 0, 14, cw, ch);
        if (a && b) { ctx.globalAlpha = gx === 0 ? 0.42 : 0.17; ctx.lineWidth = gx === 0 ? 1.5 : 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      for (let gz = -24; gz <= 12; gz += 2) {
        const z = gz + flow;
        const a = project(-18, 0, z, cw, ch), b = project(18, 0, z, cw, ch);
        if (a && b) { ctx.globalAlpha = Math.max(0.05, 0.3 - Math.abs(z) / 42); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;

      // Depth-sorted 3D objects + collision-avoiding glass labels
      const sorted = (sp.objects || []).slice().sort((o1, o2) => ((o2.x - cam.x) ** 2 + (o2.z - cam.z) ** 2) - ((o1.x - cam.x) ** 2 + (o1.z - cam.z) ** 2));
      lastHits = sorted.map((o) => drawObject3D(o, t, cw, ch, isLight)).filter(Boolean);
      drawLabels(lastHits, isLight);

      if (!reducedMotion()) raf = requestAnimationFrame(tick);
    }

    const onDown = (e) => { dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY; };
    const onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      cam.tyaw -= dx * 0.0065; cam.tpitch = Math.max(-0.65, Math.min(0.65, cam.tpitch + dy * 0.0045));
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
      const s = e.deltaY * 0.008;
      cam.tx += Math.sin(cam.tyaw) * s; cam.tz += Math.cos(cam.tyaw) * s;
    };
    const onKeyDown = (e) => { if (!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) keys.add(e.key.toLowerCase()); };
    const onKeyUp = (e) => keys.delete(e.key.toLowerCase());

    canvas.addEventListener('pointerdown', onDown);
    global.addEventListener('pointermove', onMove);
    global.addEventListener('pointerup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    global.addEventListener('keydown', onKeyDown);
    global.addEventListener('keyup', onKeyUp);
    raf = requestAnimationFrame(tick);

    return {
      redraw: () => tick(performance.now()),
      setAutoOrbit: (v) => { autoOrbit = Boolean(v); },
      isAutoOrbit: () => autoOrbit,
      resetCamera: () => { cam.tx = 0; cam.ty = 2.35; cam.tz = 9.2; cam.tyaw = 0; cam.tpitch = -0.09; },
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
