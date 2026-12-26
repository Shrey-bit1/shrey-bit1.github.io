// Dust in the sunbeam: a few hundred specks drift slowly through the room on a smooth, slow
// current. A speck only shows while it is in the light: by day, in the shaft that comes in
// through the window (traced back along the sun to the glass, under the blind), brightest in the
// middle of the shaft; at night, near the screens' light. Drawn as stipple on a flat canvas over the
// picture: small soft ink dots by day, warm specks at night; the furniture in front hides them.
import * as THREE from 'three';
import { SUN_DIR, THEME, VIEW_DIR } from './draw.js';
import { X_IN, Z_IN, frame as windowFrame } from '../objects/room-shell.js';

const N = 260;

export function addMotes(scene, camera, rect, shell, glowAt) {
  const f = windowFrame(shell), L = SUN_DIR.clone().negate();   // L: the light's way, into the room
  const xg = f.xf1;   // the glass plane (room side of the frame), x
  const yLo = f.yF + 0.04, yHi = f.yT - (f.yT - f.yF) * shell.blind - 0.02, zLo = f.z0 + 0.06, zHi = f.z1 - 0.06;
  // The room the specks live in: from the window to the back of the room, floor to the window head.
  const box = { x0: X_IN + 0.02, x1: X_IN + shell.roomD - 0.05, y0: 0.02, y1: f.yT + 0.1, z0: Z_IN + 0.02, z1: f.zE - 0.02 };
  const R = Math.random;
  const pos = new Float32Array(N * 3), a = new Float32Array(N), sz = new Float32Array(N), seed = new Float32Array(N * 3);
  // Start them in the shaft: a point on the glass, carried some way along the light.
  const inShaft = (i) => {
    const y = yLo + R() * (yHi - yLo), z = zLo + R() * (zHi - zLo), t = R() * 2.2;
    pos[i * 3] = xg + L.x * t; pos[i * 3 + 1] = y + L.y * t; pos[i * 3 + 2] = z + L.z * t;
    if (pos[i * 3 + 1] < box.y0 || pos[i * 3 + 1] > box.y1 || pos[i * 3] > box.x1 || pos[i * 3 + 2] < box.z0 || pos[i * 3 + 2] > box.z1) inBox(i);
  };
  const inBox = (i) => {
    pos[i * 3] = box.x0 + R() * (box.x1 - box.x0); pos[i * 3 + 1] = box.y0 + R() * (box.y1 - box.y0); pos[i * 3 + 2] = box.z0 + R() * (box.z1 - box.z0);
  };
  for (let i = 0; i < N; i++) {
    (i % 3 ? inShaft : inBox)(i);
    sz[i] = 0.7 + R() * R() * 1.6;   // mostly small, a few larger
    seed[i * 3] = R() * 100; seed[i * 3 + 1] = R() * 100; seed[i * 3 + 2] = R() * 100;
  }
  // Drawn on a flat canvas laid over the picture box, not in the 3D scene: the dust moves all the
  // time, and drawing it in the scene meant drawing the whole room again 30 times a second.
  const canvas = document.createElement('canvas');
  canvas.id = 'dust';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  // One soft round dot, drawn once and stamped: a white disc fading out, tinted by the theme.
  const sprite = document.createElement('canvas'), SP = 32;
  sprite.width = sprite.height = SP;
  const paintSprite = (rgb) => {
    const c = sprite.getContext('2d'), g = c.createRadialGradient(SP / 2, SP / 2, 0, SP / 2, SP / 2, SP / 2);
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.45, `rgba(${rgb},1)`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.clearRect(0, 0, SP, SP); c.fillStyle = g; c.fillRect(0, 0, SP, SP);
  };

  // The furniture in front hides a speck: a ray from it towards the eye, a few specks a step,
  // so each is looked at about twice a second. hid[i] is 1 while something solid is in front.
  const hid = new Uint8Array(N), ray = new THREE.Raycaster(), toEye = VIEW_DIR.clone().normalize();
  let solid = null, next = 0;
  const solids = () => {
    const list = [];
    scene.traverse((o) => { if (o.isMesh && !o.isLineSegments2 && o.visible && !o.userData.noEdges && ![].concat(o.material).some((m) => m.transparent || !m.colorWrite)) list.push(o); });   // only what is drawn: not glass, not the shadow-only shapes
    return list;
  };
  const occlude = (count) => {
    solid ??= solids();
    for (let n = 0; n < count; n++, next = (next + 1) % N) {
      if (a[next] < 0.01) continue;   // dark specks need no look
      ray.set(new THREE.Vector3().fromArray(pos, next * 3), toEye);
      hid[next] = ray.intersectObjects(solid, false).length ? 1 : 0;
    }
  };

  // How much light a point is in, 0-1.
  const smoothstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const sunAt = (x, y, z) => {
    const t = (x - xg) / L.x;   // back along the light to the glass
    if (t < 0) return 0;
    const gy = y - L.y * t, gz = z - L.z * t, e = 0.08;
    const across = smoothstep(yLo, yLo + e, gy) * smoothstep(yHi, yHi - e, gy) * smoothstep(zLo, zLo + e, gz) * smoothstep(zHi, zHi - e, gz);
    return across * smoothstep(2.9, 1.2, t);   // dimmer far into the room
  };
  const glow = new THREE.Vector3();
  const nightAt = (x, y, z) => {
    if (!glowAt(glow)) return 0;
    const d = Math.hypot(x - glow.x, (y - glow.y) * 1.3, z - glow.z);
    return smoothstep(0.75, 0.15, d);
  };

  let last = 0, lit = 0, px = 1, rgb = '107,107,107', add = false;
  const v = new THREE.Vector3();
  function draw() {
    const r = rect(), w = Math.round(r.width * px), h = Math.round(r.height * px);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      Object.assign(canvas.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    }
    ctx.clearRect(0, 0, w, h);
    if (lit <= 0) return;
    ctx.globalCompositeOperation = add ? 'lighter' : 'source-over';   // warm specks add light at night
    for (let i = 0; i < N; i++) {
      const al = a[i] * lit;
      if (al < 0.01 || hid[i]) continue;
      v.fromArray(pos, i * 3).project(camera);   // the picture box's view, as the room is drawn
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
      if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue;
      const d = sz[i] * px;
      ctx.globalAlpha = Math.min(1, al);
      ctx.drawImage(sprite, x - d / 2, y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  }
  // One step: drift, then each speck's light, then the overlay. Returns false: the room itself is never drawn again for it.
  function step(now, on) {
    if (!on) { if (lit > 0) { lit = 0; draw(); } return false; }
    if (now - last < 33) return false;   // 30 a second is enough for dust
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const s = now / 1000, dark = THEME.dark;
    for (let i = 0; i < N; i++) {
      const k = i * 3, a0 = seed[k], b0 = seed[k + 1], c0 = seed[k + 2];
      // a slow current: a few sines in space and time, so neighbours drift together; a slight rise in the warm air
      let x = pos[k], y = pos[k + 1], z = pos[k + 2];
      const vx = Math.sin(y * 2.1 + s * 0.13 + a0) + 0.6 * Math.sin(z * 3.7 - s * 0.21 + b0);
      const vy = Math.sin(z * 2.3 + s * 0.11 + b0) * 0.8 + 0.6 * Math.sin(x * 3.1 + s * 0.17 + c0) + 0.25;
      const vz = Math.sin(x * 1.9 - s * 0.15 + c0) + 0.6 * Math.sin(y * 3.3 + s * 0.19 + a0);
      x += vx * 0.012 * dt; y += vy * 0.009 * dt; z += vz * 0.012 * dt;
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) { inShaft(i); x = pos[k]; y = pos[k + 1]; z = pos[k + 2]; a[i] = 0; }
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      const want = (dark ? nightAt(x, y, z) : sunAt(x, y, z)) * (0.55 + 0.45 * Math.sin(s * (0.7 + (a0 % 1)) + b0));   // a slow glint as it turns
      a[i] += (want - a[i]) * Math.min(1, dt * 3);
    }
    occlude(16);
    if (lit < 1) lit = Math.min(1, lit + dt * 1.5);
    draw();
    return false;
  }
  function theme() {
    add = THEME.dark;
    rgb = THEME.dark ? '255,217,160' : '107,107,107';
    paintSprite(rgb);
    solid = null;   // the night shows other things (the screens' light): look again
  }
  function resize(p) { px = p; }
  theme();   // the dot in today's colour
  return { canvas, step, theme, resize, pos, a, hid };
}
