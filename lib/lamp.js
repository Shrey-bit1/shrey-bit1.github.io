import { still as motionOff } from './motion.js';
// The day and night lamp: a pendant hanging from the top of the page, in the margin right of the
// drawing, with a ball chain you pull (or click) to switch. Drawn as an elevation in the room's
// ink. The chain is a small verlet rope: it hangs, swings when the mouse brushes it, and sleeps
// when still. Day or night itself stays with the #theme button (still there for keyboards and
// screen readers, visually hidden); the lamp only clicks it.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};

export function initLamp(button) {
  const svg = el('svg', { id: 'lamp', 'aria-hidden': 'true' });
  const glow = document.createElement('div');
  glow.id = 'lampglow';
  const g = el('g', {}, svg);
  const cord = el('line', { class: 'cord' }, g);
  const shade = el('g', { class: 'shade', 'data-cursor': 'pick' }, g);
  const chainG = el('g', { class: 'chain', 'data-cursor': 'pick' }, g);
  const hit = el('path', { class: 'hit', 'data-cursor': 'pick' }, g);   // a wide invisible stroke along the chain, to grab it
  document.body.append(glow, svg);

  // Layout, in px: the column right of #picture (8.8vw), the shade at the column's centre.
  let L = {};
  const N = 15;   // balls on the chain
  let P = [], Q = [];   // positions now and last frame
  const layout = () => {
    const W = innerWidth, H = innerHeight, col = W * 0.088;
    const sw = Math.min(col * 0.8, 116), sh = sw * 0.5, cx = W - col / 2, top = H * 0.07;
    const chainLen = Math.max(80, H * 0.13), seg = chainLen / (N - 1);
    L = { W, H, sw, sh, cx, top, seg, ax: cx + sw * 0.18, ay: top + sh + 2 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    cord.setAttribute('x1', cx); cord.setAttribute('y1', -2); cord.setAttribute('x2', cx); cord.setAttribute('y2', top - sh * 0.18);
    drawShade();
    P = Array.from({ length: N }, (_, i) => [L.ax, L.ay + i * seg]);
    Q = P.map((p) => [...p]);
    glow.style.setProperty('--gx', `${cx}px`);
    glow.style.setProperty('--gy', `${top + sh * 0.9}px`);
    drawChain();
  };
  // An enamel pendant: a cap, a shallow dome flaring to a rolled rim, the bulb under it, a few
  // shading lines on the dome's right (the room's light comes from the window, on the left).
  function drawShade() {
    shade.replaceChildren();
    const { cx, top, sw, sh } = L, r = sw / 2, c = sh * 0.18;
    el('rect', { x: cx - sw * 0.07, y: top - c, width: sw * 0.14, height: c, class: 'ink' }, shade);
    el('path', { class: 'ink fill', d: `M ${cx - sw * 0.1} ${top} C ${cx - r * 0.55} ${top + sh * 0.1}, ${cx - r * 0.95} ${top + sh * 0.55}, ${cx - r} ${top + sh} L ${cx + r} ${top + sh} C ${cx + r * 0.95} ${top + sh * 0.55}, ${cx + r * 0.55} ${top + sh * 0.1}, ${cx + sw * 0.1} ${top} Z` }, shade);
    el('line', { class: 'ink rim', x1: cx - r - 1.5, y1: top + sh, x2: cx + r + 1.5, y2: top + sh }, shade);
    for (let i = 1; i <= 4; i++) {   // shading: short strokes following the dome, closer towards the right edge
      const t = 0.45 + i * 0.11, x = cx + r * t, y0 = top + sh * (0.2 + t * 0.55) - sh * 0.15, y1 = top + sh - 2;
      el('line', { class: 'hatch', x1: x, y1: Math.max(y0, top + 3), x2: x, y2: y1 }, shade);
    }
    el('path', { class: 'bulb', d: `M ${cx - sw * 0.13} ${top + sh} A ${sw * 0.13} ${sw * 0.13} 0 0 0 ${cx + sw * 0.13} ${top + sh}` }, shade);
  }
  const balls = [];
  function drawChain() {
    if (!balls.length) {
      for (let i = 0; i < N; i++) balls.push(el('circle', { r: i ? 1.5 : 1.2, class: 'ball' }, chainG));
      balls.handle = el('path', { class: 'ink fill handle' }, chainG);
      balls.out = Array.from({ length: 6 }, () => el('circle', { r: 1.5, class: 'ball' }, chainG));   // the chain drawn out of the lamp while pulled
    }
    balls.out.forEach((c, j) => {
      const y = P[0][1] - (j + 1) * L.seg, show = y > L.ay + 0.5;
      c.style.display = show ? '' : 'none';
      if (show) { c.setAttribute('cx', L.ax.toFixed(2)); c.setAttribute('cy', y.toFixed(2)); }
    });
    for (let i = 0; i < N; i++) { balls[i].setAttribute('cx', P[i][0].toFixed(2)); balls[i].setAttribute('cy', P[i][1].toFixed(2)); }
    const [hx, hy] = P[N - 1], [px, py] = drag ? [L.ax, L.ay] : P[N - 3], a = Math.atan2(hy - py, hx - px) * 180 / Math.PI - 90, s = Math.max(5, L.sw * 0.08);
    // the pull: a small turned wooden bob, hung from the last ball
    balls.handle.setAttribute('d', `M ${-s * 0.35} 0 L ${s * 0.35} 0 L ${s * 0.6} ${s * 1.6} Q 0 ${s * 2.3} ${-s * 0.6} ${s * 1.6} Z`);
    balls.handle.setAttribute('transform', `translate(${hx.toFixed(2)} ${(hy + 1).toFixed(2)}) rotate(${a.toFixed(2)})`);
    hit.setAttribute('d', `M ${P.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L ')} l 0 ${s * 2}`);
  }

  // The rope: verlet, gravity, a little air drag, fixed segment lengths, the top ball held at the
  // shade (pulled down by `pull` while the chain is drawn out of the lamp).
  let pull = 0, drag = null, frame = 0, still = 0, armed = true, tug = null;
  let held = false;   // the visitor's own hand on it: it moves even with reduced motion (a direct drag), only the sways it makes by itself stop
  const step = () => {
    frame = 0;
    const G = 0.35, D = motionOff() ? 0.75 : 0.985;   // reduced motion: it follows the hand, then settles without swinging
    if (tug) {   // a click: the chain is drawn out and let go
      const t = (performance.now() - tug.t0) / 260;
      pull = t < 0.5 ? 14 * (t / 0.5) : Math.max(0, 14 * (1 - (t - 0.5) / 0.5));
      if (t >= 0.5 && !tug.done) { tug.done = true; button.click(); }
      if (t >= 1) tug = null;
    } else if (!drag) pull *= 0.7;   // the spring in the lamp draws it back
    for (let i = 1; i < N; i++) {
      const p = P[i], q = Q[i], vx = (p[0] - q[0]) * D, vy = (p[1] - q[1]) * D;
      q[0] = p[0]; q[1] = p[1];
      p[0] += vx; p[1] += vy + G;
    }
    if (drag) { P[N - 1][0] = drag.x; P[N - 1][1] = drag.y; }
    P[0][0] = L.ax; P[0][1] = L.ay + pull;
    for (let k = 0; k < 12; k++) {
      for (let i = 0; i < N - 1; i++) {
        const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-6;
        if (d <= L.seg && !(drag && i === N - 2)) continue;   // a chain goes slack, it never pushes
        const f = (d - L.seg) / d;
        const wa = i === 0 ? 0 : drag && i + 1 === N - 1 ? 1 : 0.5, wb = 1 - wa;
        a[0] += dx * f * wa; a[1] += dy * f * wa;
        b[0] -= dx * f * wb; b[1] -= dy * f * wb;
      }
      if (drag) {   // held: the whole length hangs between the lamp and the hand; past that, the chain is drawn out
        const dx = drag.x - L.ax, dy = drag.y - L.ay, d = Math.hypot(dx, dy), len = L.seg * (N - 1);
        pull = Math.min(22, Math.max(0, d - len) * Math.max(0, dy / Math.max(d, 1e-6)));   // only the downward part draws it out
        if (d > len + 22) { const k2 = (len + 22) / d; P[N - 1][0] = L.ax + dx * k2; P[N - 1][1] = L.ay + dy * k2; }
        P[0][1] = L.ay + pull;
      }
      P[0][0] = L.ax;
    }
    if (drag && armed && pull > 12) { armed = false; button.click(); }
    drawChain();
    const e = P.reduce((s, p, i) => s + Math.abs(p[0] - Q[i][0]) + Math.abs(p[1] - Q[i][1]), 0) + pull;
    still = e < 0.02 ? still + 1 : 0;
    if (drag || tug || still < 20) frame = requestAnimationFrame(step); else held = false;
  };
  const wake = () => { still = 0; if (!frame && (!motionOff() || held)) frame = requestAnimationFrame(step); };

  // Grabbing and pulling (mouse, pen or touch); a press that hardly moves is a click: a tug.
  const local = (e) => ({ x: e.clientX, y: e.clientY });   // the svg covers the window at 1:1 (viewBox = innerWidth x innerHeight)
  const grab = (e) => {
    e.preventDefault();
    const p = local(e);
    drag = { ...p, x0: p.x, y0: p.y, moved: false, id: e.pointerId };
    svg.setPointerCapture?.(e.pointerId);
    armed = true; held = true;
    wake();
  };
  for (const t of [chainG, hit, shade]) t.addEventListener('pointerdown', grab);
  svg.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = local(e);
    drag.x = p.x; drag.y = p.y;
    if (Math.hypot(p.x - drag.x0, p.y - drag.y0) > 4) drag.moved = true;
    wake();
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const wasClick = !drag.moved;
    drag = null;
    if (wasClick && armed) tug = { t0: performance.now(), done: false };
    armed = true;
    wake();
  };
  svg.addEventListener('pointerup', drop);
  svg.addEventListener('pointercancel', drop);

  // A mouse brushing past sets it swinging: each ball near the pointer takes a share of its speed.
  let last = null;
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || drag || motionOff()) return;
    const p = local(e), now = performance.now();
    if (last && now - last.t < 80) {
      const vx = p.x - last.x, vy = p.y - last.y;
      let hitAny = false;
      for (let i = 2; i < N; i++) {
        if (Math.hypot(P[i][0] - p.x, P[i][1] - p.y) < 9) { Q[i][0] -= vx * 0.25; Q[i][1] -= vy * 0.1; hitAny = true; }
      }
      if (hitAny) wake();
    }
    last = { ...p, t: now };
  }, { passive: true });

  // Keyboard: the real button, hidden, outlines the lamp when focused (CSS); Enter or Space click it.
  button.addEventListener('click', () => { if (!drag && !tug) { Q.forEach((q, i) => { if (i > 2) q[0] += (i - 2) * 0.12; }); wake(); } });   // a switch from anywhere sets it swaying a little

  let rs = 0;
  addEventListener('resize', () => { if (!rs) rs = requestAnimationFrame(() => { rs = 0; layout(); }); });
  layout();
  // a first small swing as the page settles, so the chain reads as a chain
  if (!motionOff()) { Q.forEach((q, i) => { q[0] += i * 0.18; }); wake(); }
  document.documentElement.classList.add('lamp');
  return { layout };
}
