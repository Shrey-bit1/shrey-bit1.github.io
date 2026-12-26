// 0044: the rigged low-poly cat (models/cat.glb, from Desk input/Cat/Cat-animated.blend): one skinned
// mesh, its 181 deform bones and eight clips: "walk" (16 poses, 1 s, 0.36 m per cycle at real size),
// "stand", (0046) "jump-up", "sit-on-sill" (an 8 s loop), "jump-down", and (0048) "jump-up-shelf",
// "sit-on-shelf" (a 2 s loop), "jump-down-shelf". Once per home visit (a new seed each time) it stands up
// from the rug, walks below the window, jumps onto the sill, sits, jumps down, walks round the chair to
// the shelf, jumps up, turns and sits, jumps down, walks back under the desk and sits at home (route() below).
//
// A free object in room coordinates (x out from the window wall, z along it, y up): no `on`.
// Outline only, line tier 1. The skinned mesh only drives: each tick its vertices are skinned on the
// CPU into a plain twin mesh (one position attribute, updated in place), and the twin's lines are
// worked out here (userData.noEdges, the lines go in userData.segs; draw.js's edge cache would miss
// every frame while the cat moves). The outline is the smooth contour: where the vertex normals turn
// from facing the eye to facing away, crossing each face as one straight piece, so the low-poly facets
// leave no zigzags or slivers. The whisker and brow tufts are left out; each eye is one short stroke,
// the nose and mouth one more. The material is 'fabric' (saved white; it is also the desk chair's).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { as, tier, group, lines, texture, VIEW_DIR } from '../lib/draw.js';

const on = (layer, o) => (o.userData.layer = layer, o);
const P = (key, label, value, min, max, step, unit) => ({ key, label, value, min, max, step, unit });
const rad = THREE.MathUtils.degToRad;
const LIFT = 0.004;   // m: the lines' lift towards the eye, above the cat's own faces (outline())
const STRIDE = 0.36, FADE = 0.3;   // metres per walk cycle at real size (the clip's root stays put); crossfade s
const VERTS = 1858, BONES = 181;   // what the export has (welded: no normals or UVs in the file)

let loaded = null;
// A plain fetch, then parse: the loader's own streamed read was reported as an aborted request in the check.
const load = () => (loaded ??= fetch(new URL('../models/cat.glb', import.meta.url))
  .then((r) => { if (!r.ok) throw new Error(`cat.glb: HTTP ${r.status}`); return r.arrayBuffer(); })
  .then((buf) => new GLTFLoader().parseAsync(buf, '')));

// Connected pieces of the mesh (by shared vertices): the body, the two eyes, small whisker and brow tufts.
function pieces(index, n) {
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let f = 0; f < index.length; f += 3) { const a = find(index[f]); up[find(index[f + 1])] = a; up[find(index[f + 2])] = a; }
  const of = Int32Array.from({ length: n }, (_, i) => find(i)), size = new Map();
  for (const r of of) size.set(r, (size.get(r) ?? 0) + 1);
  return { of, size };
}

// 0047: the sitting look-around, made fresh each visit (never a loop): the gaze jumps and holds (a quick eased turn with
// a little overshoot, then a still hold with a slow drift), the neck catches up under it without moving the gaze again,
// the ear on that side turns first, blinks (some slow), tail-tip flicks. After _cowork/0047-study.md. Times in s from
// the sit's start, angles in degrees (yaw left +, pitch up +).
const rand = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const easeOut = (u) => 1 - (1 - u) ** 3;   // about 70 % of the turn in the first 35 % of its time
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
function lookPlan(seed, T) {
  const r = rand(seed), R = (a, b) => a + (b - a) * r(), sign = () => (r() < 0.5 ? -1 : 1);
  const gy = [], gp = [], neck = [], ears = [], blinks = [], tail = [];
  let t = R(0.5, 1.0), y = 0, p = 0, lastHold = 0;
  const turnTime = (deg) => (deg < 30 ? R(0.12, 0.2) : deg < 70 ? R(0.2, 0.32) : R(0.3, 0.45));
  const move = (ty, tp, d, os, hold, drift) => {   // one gaze move starting at t, then its hold
    const size = Math.hypot(ty - y, tp - p), o = size >= 15 && os ? R(0.03, 0.06) : 0, settle = o ? R(0.12, 0.2) : 0;
    gy.push({ t0: t, d, a: y, b: ty, os: o, settle, drift: drift * sign(), hold });
    gp.push({ t0: t, d, a: p, b: tp, os: o, settle, drift: 0, hold });
    neck.push({ t0: t + R(0.03, 0.06), d: d * 1.6, a: 0.4 * y, b: 0.4 * ty, os: 0, settle: 0, drift: 0, hold });   // 40 % of the yaw, later and slower
    if (Math.abs(ty - y) > 8) ears.push({ side: ty > y ? 1 : -1, t0: t - R(0, 0.06), up: d + 0.04, hold: Math.min(hold * 0.5, 1.2), down: 0.3, amp: R(10, 25) });
    if (r() < 0.45) blinks.push({ t0: t + d + R(0.05, 0.15), slow: hold > 1.6 && r() < 1 / 6 });
    y = ty + gy.at(-1).drift; p = tp; t += d + settle + hold;
  };
  const END = T - R(0.4, 0.8);   // the last move ends here, on the clip's own head (jump-down's first frame)
  while (t < END - 2.6) {
    if (r() < 1 / 8) {   // a scan: a staircase of 3-4 quick steps one way
      const dir = Math.abs(y) > 30 ? -Math.sign(y) : sign();
      for (let k = 0, n = 3 + (r() < 0.5); k < n && t < END - 2.6; k++) { const st = R(10, 20); move(Math.max(-50, Math.min(50, y + dir * st)), p + R(-3, 3), turnTime(st), false, R(0.15, 0.35), 0); }
    } else {
      let size = r() < 0.1 ? R(40, 60) : R(15, 40), dir = Math.abs(y) > 30 ? (r() < 0.75 ? -Math.sign(y) : Math.sign(y)) : sign();
      let ty = r() < 0.3 ? R(-10, 10) : y + dir * size;   // sometimes back near the middle
      ty = Math.max(-50, Math.min(50, ty));   // seen from the room a 50 deg turn already shows the whole face
      const tp = Math.max(-15, Math.min(10, p + R(5, 12) * sign()));
      let hold; do hold = r() < 1 / 6 ? R(4, 8) : 0.8 + r() ** 2 * 3.2; while (Math.abs(hold - lastHold) < 0.15);
      lastHold = hold;
      move(ty, tp, turnTime(Math.abs(ty - y)), true, Math.min(hold, Math.max(0.5, END - 2.6 - t)), R(1, 2));
    }
  }
  const dn = R(0.2, 0.3); move(30, -22, dn, true, Math.max(0.4, END - 0.5 - t - dn), 0);   // one look down at the landing (to its left)
  t = Math.max(t, END - 0.25); move(0, 0, 0.25, false, 99, 0);   // and back onto the jump's own head, still from END on
  // ear-only twitches in the long holds; blinks at least every 4-8 s; tail-tip flicks every 3-9 s
  for (const g of gy) if (g.hold > 2 && r() < 0.4) ears.push({ side: sign(), t0: g.t0 + g.d + R(0.4, g.hold - 0.3), up: R(0.04, 0.07), hold: 0.02, down: R(0.04, 0.08), amp: -R(10, 25) });
  for (let b = R(2, 5); b < END - 0.5; b += R(4, 8)) if (!blinks.some((k) => Math.abs(k.t0 - b) < 3)) blinks.push({ t0: b, slow: r() < 1 / 6 });
  for (let f = R(1.5, 4); f < END - 1.2; f += R(3, 9)) tail.push({ t0: f, up: R(0.25, 0.4), hold: 0, down: R(0.4, 0.7), amp: R(10, 25) * sign() });
  for (const b of blinks) Object.assign(b, b.slow ? { close: R(0.5, 1.2), shut: 0.3, open: 0.4 } : { close: R(0.04, 0.06), shut: 0, open: R(0.06, 0.09) });
  return { gy, gp, neck, ears, blinks: blinks.filter((b) => b.t0 + b.close + b.shut + b.open < END), tail };
}
// a gaze-like track at s: the last move begun, eased (overshoot, settle), then its hold's drift
function track(list, s) {
  let m = null; for (const x of list) { if (x.t0 > s) break; m = x; }
  if (!m) return 0;
  const k = s - m.t0, over = m.b + (m.b - m.a) * m.os;
  if (k < m.d) return m.a + (over - m.a) * easeOut(k / m.d);
  if (k < m.d + m.settle) return over + (m.b - over) * smooth((k - m.d) / m.settle);
  return m.b + m.drift * Math.min(1, (k - m.d - m.settle) / m.hold);
}
const pulse = (q, s) => { const k = s - q.t0; return k <= 0 ? 0 : k < q.up ? smooth(k / q.up) : k < q.up + q.hold ? 1 : smooth(1 - (k - q.up - q.hold) / q.down); };
function closure(b, s) {   // a blink, 0 open .. 1 shut; a slow one stops half shut for a moment on the way
  const k = s - b.t0;
  if (k <= 0 || k >= b.close + b.shut + b.open) return 0;
  if (k < b.close) { const u = k / b.close; return b.close > 0.3 ? (u < 0.45 ? 0.5 * smooth(u / 0.45) : u < 0.55 ? 0.5 : 0.5 + 0.5 * smooth((u - 0.55) / 0.45)) : smooth(u); }
  return k < b.close + b.shut ? 1 : 1 - smooth((k - b.close - b.shut) / b.open);
}
function lookAt(plan, s) {
  let blink = 0; for (const b of plan.blinks) blink = Math.max(blink, closure(b, s));
  let earL = 0, earR = 0; for (const e of plan.ears) { const v = e.amp * pulse(e, s); if (e.side > 0) earL += v; else earR += v; }
  let tail = 0; for (const q of plan.tail) tail += q.amp * pulse(q, s);
  return { gy: track(plan.gy, s), gp: track(plan.gp, s), ny: track(plan.neck, s), earL, earR, blink, tail };
}

// ---- 0048: the route through the room: rug, sill, shelf, back to the rug ------------------------------------------
// Site coords (x out from the window wall, z along it, m). The walker works in the cat's own frame, the site's minus
// HOME: the route is made for x -0.49, z 0.29, Turn 0 (cat.json). Numbers from the Blender scripts are named there.
const CLIPS = ['walk', 'stand', 'jump-up', 'sit-on-sill', 'jump-down', 'jump-up-shelf', 'sit-on-shelf', 'jump-down-shelf'];
const HOME = [-0.49, 0.29];
const RUG = [-0.595, 0.495, -0.2, 1.65];       // bench/rug.json (x0, x1, z0, z1): off it the cat is 6 mm lower
const DESK = [-0.72, 0.68, -0.395, 0.425];     // the desk top's footprint (desk.obj as placed); its legs are at the corners
const SHELF_T = [0.86, 0.40];                   // the shelf clips' origin (placed turned 180 deg): jump_shelf.py T_SITE
const JD_END = [0.2558, 0.5181, 74];            // jump_down.py ROOT_END (x, -y) from the sill takeoff, and YW (deg)
const PH_END = 32 / 48;                         // jump_down.py PH_END: the walk frame it ends on
// jump_shelf.py: its takeoff turn (deg), stand-to-sit (s), where its root is at SIT0 (turned 180), the top
const SH = { Y0: -32.57, SIT0: 156 / 48, UP_N: 182 / 48, SITROOT: [0.28, -0.658], TOP: 0.73 };
// The walks (root paths, smooth curves through these points; the second and second-last points set the end headings).
// walk1: out of the sill's jump-down (walking at 74 deg) round the room side of the chair (base r 0.335 at 0.05, 0.85),
// then onto the takeoff line early (147 deg, 17 cm off the desk's front right leg) to the shelf takeoff. walk2: off the
// shelf's jump-down (landed turned 40 deg towards home) in a wide arc, in between the desk's front legs (x -0.69 and 0.65), past the book,
// and under the desk a quarter circle of r 0.2 so it comes home facing +z.
const PATHS = {
  walk1: [[-0.234, 1.318], [-0.09, 1.359], [0.22, 1.38], [0.50, 1.16], [0.60, 0.86], [0.666, 0.703], [0.731, 0.602], [0.795, 0.501], [0.86, 0.40]],
  walk2: [[1.163, 0.425], [1.086, 0.517], [0.92, 0.62], [0.70, 0.64], [0.47, 0.54], [0.28, 0.36], [0.02, 0.10], [-0.15, -0.03], [-0.29, -0.05],
    [-0.431, 0.009], [-0.49, 0.15], [-0.49, 0.29]],
};
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mixAngle = (a, b, k) => a + wrapA(b - a) * k;
const inBox = (x, z, [x0, x1, z0, z1], m = 0) => Math.min(x - x0 + m, x1 + m - x, z - z0 + m, z1 + m - z);   // > 0 inside, in m
const rugY = (x, z) => -0.006 * (1 - smooth(inBox(x, z, RUG) / 0.04 + 0.5));   // the walker's height: rug top 0, floor -6 mm
const heading = (c, L, s) => { const q = c.getTangentAt(Math.min(Math.max(s / L, 0), 1)); return Math.atan2(q.x, q.z); };
// Speed along a walk, by intent and by the curve: brisk on the open floor, slower in tight turns (v = sqrt(0.6 r)),
// 0.3 m/s under the desk, easing into each stop (a pause, the stop before the desk, the end) at 0.9 m/s2. Returns its
// length, duration and at(t) -> { s, v, phase (walk cycles) }; the stops' times for the looks.
function walkSim(c, { v0, vmax, phase0, theta0, theta1, pause, underStop }) {
  const L = c.getLength(), dt = 1 / 120, A = 0.9, n = Math.ceil(L / 0.01), lim = new Float32Array(n + 1);
  const site = (s) => { const p = c.getPointAt(Math.min(Math.max(s / L, 0), 1)); return [p.x + HOME[0], p.z + HOME[1]]; };
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L, k = Math.abs(wrapA(heading(c, L, s + 0.05) - heading(c, L, s - 0.05))) / 0.1;
    lim[i] = Math.min(inBox(...site(s), DESK) > -0.05 ? 0.3 : vmax, Math.max(0.15, Math.sqrt(0.6 / Math.max(k, 1e-3))));
  }
  const stops = [];
  if (pause) stops.push({ s: pause[0] * L, hold: pause[1], kind: 'pause' });
  if (underStop) { let s = 0; while (s < L && inBox(...site(s + 0.2), DESK, 0.06) < 0) s += 0.01; stops.push({ s, hold: underStop, kind: 'under' }); }
  stops.push({ s: L, hold: 0, kind: 'end' });
  const S = [0], Vs = [v0], Ph = [phase0];
  let s = 0, v = v0, ph = phase0;
  for (const st of stops) {
    while (st.s - s > 0.002) {
      v = Math.max(0.03, Math.min(lim[Math.round((s / L) * n)], Math.sqrt(2 * A * (st.s - s)), v + A * dt));
      s = Math.min(st.s, s + v * dt); ph += (v * dt) / STRIDE; S.push(s); Vs.push(v); Ph.push(ph);
    }
    s = st.s; v = 0; st.t0 = S.length * dt;
    for (let h = 0; h < st.hold; h += dt) { S.push(s); Vs.push(0); Ph.push(ph); }
    st.t1 = S.length * dt;
  }
  const at = (t) => { const i = Math.min(S.length - 1, Math.max(0, t / dt)), a = Math.floor(i), b = Math.min(a + 1, S.length - 1), f = i - a;
    return { s: S[a] + (S[b] - S[a]) * f, v: Vs[a] + (Vs[b] - Vs[a]) * f, phase: Ph[a] + (Ph[b] - Ph[a]) * f }; };
  const when = (pred) => { for (let i = 0; i < S.length; i++) if (pred(S[i], i * dt)) return i * dt; return null; };
  return { L, T: S.length * dt, at, when, site, stops, theta0, theta1, c };
}
// The head on a walk: it looks at the next place it is going (or at something it passes), and moves between them as a
// cat does: a quick eased turn (120-450 ms, with a small overshoot), then a hold while the body carries it; the ear on
// that side first, now and then a blink. Events [{ t, p: site [x, y, z] or null (ahead), pitch }].
function lookEvents(r, ev) {
  const R = (a, b) => a + (b - a) * r();
  ev.sort((a, b) => a.t - b.t);
  const out = []; for (const e of ev) if (!out.length || e.t - out.at(-1).t > 0.35 || e.must) out.push(e);
  const ears = [], blinks = [], tail = [];
  for (const e of out) {
    e.d = R(0.15, 0.32); e.os = R(0.03, 0.06);
    ears.push({ side: r() < 0.5 ? 1 : -1, t0: e.t - R(0, 0.06), up: e.d + 0.04, hold: 0.3, down: 0.3, amp: R(10, 22) });
    if (r() < 0.4) blinks.push({ t0: e.t + e.d + R(0.05, 0.15), close: R(0.04, 0.06), shut: 0, open: R(0.06, 0.09) });
  }
  return { ev: out, ears, blinks, tail, sway: null };
}
// 0049b: the turn ends (still, no overshoot left to settle) inside its part, so the next part eases from a head at rest
// (look1 used to end mid-settle and the shelf jump's carry froze a moving head: a 40 mm nose / ear out-and-back)
function fixedLook(r, p, dur, pitch = -6) {
  const L = lookEvents(r, [{ t: 0.05, p, pitch }]);
  for (const e of L.ev) { e.d = Math.min(e.d, Math.max(0.1, dur - 0.2)); if (dur < 1.5) e.os = 0; }
  for (const e of L.ears) if (e.up + e.hold + e.down > dur - 0.1) { e.up = Math.min(e.up, (dur - 0.1) / 2); e.hold = 0; e.down = Math.max(0.1, dur - 0.1 - e.up); }
  return L;
}
function walkLooks(r, W, name) {
  const R = (a, b) => a + (b - a) * r(), ev = [], L = W.L;
  const near = (q) => {   // when the head passes closest to site point q (within 0.7 m)
    let best = [1e9, null]; for (let t = 0; t < W.T; t += 0.05) { const [x, z] = W.site(W.at(t).s + 0.2), d = Math.hypot(x - q[0], z - q[2]); if (d < best[0]) best = [d, t]; }
    return best[0] < 0.7 ? best[1] : null;
  };
  const tS = (f) => W.when((s) => s >= f * L);
  const G = { ev };
  if (name === 'walk1') {
    ev.push({ t: 0.15, p: [0.50, 0.1, 1.16] }, { t: tS(0.4), p: [0.86, 0.05, 0.40] });   // where it is going, always ahead
    const pz = W.stops.find((x) => x.kind === 'pause');
    if (pz) { ev.push({ t: pz.t0 + 0.1, p: [1.5, 0.78, 1.7] }, { t: pz.t1 - 0.25, p: [0.86, 0.05, 0.40] }); G.pause = [pz.t0, pz.t1]; }
    const tr = near([0.05, 0, 0.85]);   // the chair's base: one passing sniff (the remote is tucked against the desk leg)
    if (tr != null && (!pz || tr > pz.t1 + 0.5)) ev.push({ t: tr - 0.3, p: [0.05, 0.03, 0.85] }, { t: tr + R(0.35, 0.55), p: [0.86, 0.05, 0.40] });
    ev.push({ t: tS(0.7), p: [1.32, 0.73, -0.32] });   // the top, well before the desk leg (the head turns right, away from it)
  } else {
    // 0049: both well ahead along the path (it walked right past [0.60, 0.60] and [0.40, 0.45]: the head swung round after them)
    ev.push({ t: 0.1, p: [0.28, 0.05, 0.36] }, { t: tS(0.2), p: [0.02, 0.1, 0.10] });
    const us = W.stops.find((x) => x.kind === 'under');
    if (us) ev.push({ t: us.t0 + 0.05, p: [0.0, 0.12, 0.05] }, { t: us.t1 - 0.15, p: [-0.30, 0.05, -0.02] });
    const te = W.when((s, t) => us && t > us.t1 && inBox(...W.site(s + 0.25), DESK) > 0);   // the head passes under the edge: one glance up
    if (te != null) ev.push({ t: te, p: null, pitch: 28, must: true }, { t: te + 0.45, p: [-0.30, 0.05, -0.02], must: true });
    const tb = near([0.52, 0, 0.115]);   // the book: one passing sniff
    if (tb != null && (te == null || Math.abs(tb - te) > 0.9)) ev.push({ t: tb - 0.25, p: [0.52, 0.0, 0.115] }, { t: tb + 0.4, p: [-0.49, 0.05, 0.12] });
    ev.push({ t: W.when((s) => s >= L - 0.8), lead: { W, c: W.c, L }, pitch: -8, must: true });   // 0049: the home turn, nose leading
  }
  const out = lookEvents(r, ev.filter((e) => e.t != null)); out.pause = G.pause;
  if (G.pause) out.tail.push({ t0: G.pause[0] + R(0.15, 0.3), up: R(0.25, 0.4), hold: 0, down: R(0.4, 0.7), amp: R(12, 22) * (r() < 0.5 ? -1 : 1) });
  return out;
}
// The look's values at t s into a walk or stand (cur: the walker's place and its chest's heading, in its own frame).
function gaze(G, t, cur) {
  const start = G.start ?? [0, -6];   // 0049: the head as the last part left it (route() carries it over)
  const rel = (e) => {
    if (e?.lead) {   // 0049: the home turn, the nose 10-20 deg ahead of the chest, into the turn
      const d = (wrapA(heading(e.lead.c, e.lead.L, e.lead.W.at(t).s + 0.3) - cur.h) * 180) / Math.PI;
      return [Math.sign(d) * Math.min(20, Math.max(Math.min(10, 2 * Math.abs(d)), Math.abs(d))), e.pitch ?? -8];
    }
    if (!e || !e.p) return [0, e?.pitch ?? -6];
    const hx = cur.x + Math.sin(cur.h) * 0.25, hz = cur.z + Math.cos(cur.h) * 0.25, dx = e.p[0] - HOME[0] - hx, dz = e.p[2] - HOME[1] - hz;
    const yaw = (wrapA(Math.atan2(dx, dz) - cur.h) * 180) / Math.PI, pitch = (Math.atan2(e.p[1] - 0.2 - cur.y, Math.hypot(dx, dz)) * 180) / Math.PI;
    const f = 1 - smooth((Math.abs(yaw) - 70) / 40);   // 0049: going behind it, the head comes back ahead smoothly (it was a one-frame snap past 100 deg)
    return [Math.max(-60, Math.min(60, yaw)) * f, -6 + (Math.max(-35, Math.min(30, pitch)) + 6) * f];
  };
  const head = (t) => {
    let k = -1; for (let i = 0; i < G.ev.length; i++) if (G.ev[i].t <= t) k = i;
    if (k < 0) return start;
    const e = G.ev[k], b = rel(e), u = (t - e.t) / e.d, S = Math.max(0.6, 0.3 / e.d);   // 0049: the overshoot settles over 0.3 s at least (a quick turn's came back in 2-3 frames: a head jolt)
    if (u >= 1 + S) return b;
    const a = k ? rel(G.ev[k - 1]) : start, big = Math.hypot(b[0] - a[0], b[1] - a[1]) > 15 ? e.os : 0;
    const over = b.map((v, i) => v + (v - a[i]) * big);
    return u < 1 ? a.map((v, i) => v + (over[i] - v) * easeOut(u)) : over.map((v, i) => v + (b[i] - v) * smooth((u - 1) / S));
  };
  const [gy, gp] = head(t), ny = 0.4 * head(t - 0.05)[0];
  let blink = 0; for (const b of G.blinks) blink = Math.max(blink, closure(b, t));
  let earL = 0, earR = 0; for (const e of G.ears) { const v = e.amp * pulse(e, t); if (e.side > 0) earL += v; else earR += v; }
  let tail = 0; for (const q of G.tail) tail += q.amp * pulse(q, t);
  // under the desk: the neck dips (the head 2-3 cm lower), the ears go back a little
  const hx = cur.x + HOME[0] + Math.sin(cur.h) * 0.25, hz = cur.z + HOME[1] + Math.cos(cur.h) * 0.25, low = smooth(inBox(hx, hz, DESK) / 0.15);
  let bend = cur.bend;
  if (G.pause && t > G.pause[0] && t < G.pause[1]) bend += 4 * Math.sin((Math.PI * (t - G.pause[0])) / (G.pause[1] - G.pause[0]));   // a weight shift while it stands
  return { gy, gp, ny, np: 8 * low, earL: earL + 15 * low, earR: earR + 15 * low, blink, tail, bend };
}

async function build(s) {
  const gltf = await load();
  const scene = gltf.scene; let skinned = null;
  scene.traverse((o) => { if (o.isSkinnedMesh) skinned = o; });
  const pos = skinned.geometry.attributes.position, index = skinned.geometry.index.array;
  if (pos.count !== VERTS || skinned.skeleton.bones.length !== BONES) console.warn(`cat.glb: ${pos.count} vertices, ${skinned.skeleton.bones.length} bones (expected ${VERTS}, ${BONES})`);
  skinned.visible = false; skinned.userData.plain = true;   // drives only: not drawn, not inked, not picked
  // Body (the largest piece) and eyes (the next two) are kept; the tufts are not drawn at all.
  const { of, size } = pieces(index, pos.count), ranked = [...size.entries()].sort((p, q) => q[1] - p[1]);
  const body = ranked[0][0], eyes = [ranked[1][0], ranked[2][0]], kept = [], main = [];
  for (let f = 0; f < index.length; f += 3) {
    const r = of[index[f]];
    if (r === body) main.push(index[f], index[f + 1], index[f + 2]);
    if (r === body || eyes.includes(r)) kept.push(index[f], index[f + 1], index[f + 2]);
  }
  // Strokes as vertex pairs (rest pose, mesh space: y up, nose +z): each eye from its back to its front
  // point; the nose from its tip down to the mouth.
  const at = (i) => new THREE.Vector3().fromBufferAttribute(pos, i);
  const extreme = (piece, score) => { let best = -1, bs = -Infinity; for (let i = 0; i < pos.count; i++) if (of[i] === piece) { const sc = score(at(i)); if (sc > bs) { bs = sc; best = i; } } return best; };
  const strokes = eyes.map((e) => [extreme(e, (p) => -p.z), extreme(e, (p) => p.z)]);
  const tip = extreme(body, (p) => p.z), mouth = at(tip).add(new THREE.Vector3(0, -0.012, -0.004));
  strokes.push([tip, extreme(body, (p) => -p.distanceToSquared(mouth))]);

  // The twin: what is drawn. Its own positions (skinned each tick) and normals for the fill and the contour.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  geo.setIndex(kept);
  const twin = tier(1, new THREE.Mesh(geo));
  twin.frustumCulled = false; twin.userData.noEdges = true;
  // Overnight 2026-12-17: the fill is pushed back in depth while the cat is drawn, more where a face is seen edge on (the
  // depth slope), which is where the contour runs; faces turned to the eye hardly move, so what is behind them stays hidden.
  // Its material is shared (the desk chair's fabric), so the offset is set only for this draw and put back after.
  let po = null;
  twin.onBeforeRender = (r, s, c, g, m) => { po = [m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits]; m.polygonOffset = true; m.polygonOffsetFactor = 5; m.polygonOffsetUnits = 8; };
  twin.onAfterRender = (r, s, c, g, m) => { if (po) [m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits] = po; };
  skinned.parent.add(twin); twin.position.copy(skinned.position); twin.quaternion.copy(skinned.quaternion); twin.scale.copy(skinned.scale);
  const d = new Float32Array(pos.count), view = new THREE.Vector3(), inv = new THREE.Matrix4(), v = new THREE.Vector3();

  const mixer = new THREE.AnimationMixer(scene);
  const clip = (name) => gltf.animations.find((x) => x.name === name);
  const act = Object.fromEntries(CLIPS.map((n) => [n, mixer.clipAction(clip(n))]));
  for (const a of Object.values(act)) a.play();
  const D = act.walk.getClip().duration;
  // Contact shadow: short slanted hatches on the rug under the belly, out to the side the home camera
  // sees (+x of the cat when it faces +z). They walk with it, and hide while its paws are off the rug.
  const shadow = [];
  for (let i = 0; i < 9; i++) { const z0 = -0.12 + i * 0.03, x1 = 0.045 + (i % 2) * 0.008; shadow.push([0.005, 0.002, z0, x1, 0.002, z0 + 0.018]); }
  const hatch = texture('rug', lines(shadow, 2));
  const walker = group(scene, hatch);   // carries the cat along its nose (+z) while the walk treads on the spot
  // A walk of `cycles` cycles: [walk weight, distance] at t s, smoothstep in and out over FADE, the speed
  // follows the weight. The cycle counts put the fade-out's middle on walk frame 3 or 27 of 48, where
  // the paws are nearest the stand pose.
  const v0 = STRIDE / D, ease = (u) => u * u * (3 - 2 * u), dist = (u) => u ** 3 - u ** 4 / 2;   // dist: integral of ease from 0 to u
  const walkPlan = (cycles) => {
    const T1 = FADE + cycles * D;
    return { T: T1 + FADE, length: v0 * (FADE / 2 + cycles * D + FADE / 2), at: (t) => t < FADE ? [ease(t / FADE), v0 * FADE * dist(t / FADE)]
      : t < T1 ? [1, v0 * (FADE / 2 + t - FADE)]
      : (u => [1 - ease(u), v0 * (FADE / 2 + cycles * D + FADE * (u - dist(u)))])(Math.min((t - T1) / FADE, 1)) };
  };
  const out = walkPlan(1.1125), X = out.length;   // 0046: straight out from home to the sill takeoff (0.51 m along +z)
  const len = (n) => act[n].getClip().duration, loops = Math.max(1, Math.round(s.sitLoops ?? 1));
  const TAKEOFF = 54 / 48;   // jump-up: the hind paws leave the rug (clip seconds)
  // 0048: the walks as curves in the walker's frame (the site's minus HOME), each with its speed worked out per visit
  const curves = Object.fromEntries(Object.entries(PATHS).map(([k, pts]) => {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x - HOME[0], 0, z - HOME[1])), false, 'centripetal');
    c.arcLengthDivisions = 2000; return [k, c];
  }));
  let route0 = makeRoute((Math.random() * 2 ** 32) | 0);
  function makeRoute(seed) {   // the visit's speeds, pauses, looks and parts, from one seed
    const r = rand(seed), R = (a, b) => a + (b - a) * r();
    const w1 = walkSim(curves.walk1, { v0: v0, vmax: R(0.5, 0.6), phase0: PH_END, theta0: rad(JD_END[2]), theta1: rad(146), pause: [R(0.35, 0.55), R(0.6, 1.0)] });
    const w2 = walkSim(curves.walk2, { v0: 0, vmax: R(0.5, 0.6), phase0: 0, theta0: rad(-40), theta1: 0, underStop: R(0.45, 0.6) });
    const parts = [['stand-up', (SH.UP_N - SH.SIT0)], ['hold0', R(0.5, 0.9)], ['out', out.T], ['look0', R(0.4, 0.6)], ['jump-up', len('jump-up')],
      ['sit-on-sill', len('sit-on-sill') * loops], ['jump-down', len('jump-down')], ['walk1', w1.T], ['look1', R(0.4, 0.7)], ['jump-up-shelf', len('jump-up-shelf')],
      ['sit-on-shelf', R(10, 14)], ['jump-down-shelf', len('jump-down-shelf')], ['walk2', w2.T], ['hold2', R(1, 2)], ['sit-down', (SH.UP_N - SH.SIT0)]];
    const D_ = (n) => parts.find((p) => p[0] === n)[1];
    const looks = { walk1: walkLooks(r, w1, 'walk1'), walk2: walkLooks(r, w2, 'walk2'), out: fixedLook(r, [-0.72, 0.8, 1.05], out.T), look0: fixedLook(r, [-0.72, 0.86, 1.1], D_('look0'), 0),
      look1: fixedLook(r, [1.32, 0.73, -0.32], D_('look1'), 0), hold0: fixedLook(r, [-0.55, 0.5, 1.4], D_('hold0')), hold2: fixedLook(r, null, D_('hold2'), 0) };
    return { parts, w1, w2, looks, TOTAL: parts.reduce((a, [, d]) => a + d, 0),
      sill: lookPlan(r() * 2 ** 32 | 0, len('sit-on-sill') * loops), shelf: lookPlan(r() * 2 ** 32 | 0, parts[10][1]) };
  }

  // 0047: the look-around's bones. The rig's up and the cat's right, in the cat's own space (the glTF scene, y up, nose +z).
  const bone = Object.fromEntries(skinned.skeleton.bones.map((b) => [b.name, b])), B = (n) => bone[n.replace(/\./g, '')];
  const NECK = B('DEF-spine.004'), HEAD = B('DEF-spine.006'), TIP = B('DEF-tail.001');
  const EARS = [-1, 1].map((sd) => skinned.skeleton.bones.filter((b) => b.name.startsWith(`DEF-ear${sd > 0 ? 'L' : 'R'}`)));
  const earRest = EARS.map((l) => l.map((b) => [b.position.clone(), b.quaternion.clone()]));
  scene.updateMatrixWorld(true);
  const headUp = new THREE.Vector3(0, 1, 0).applyQuaternion(HEAD.getWorldQuaternion(new THREE.Quaternion()).invert());   // up, in the head's own space (rest)
  const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qw = new THREE.Quaternion(), qp = new THREE.Quaternion(), qi = new THREE.Quaternion();   // qi: scratch for inverses
  const ax = new THREE.Vector3(), lat = new THREE.Vector3();
  let look = null, blink = 0;   // look: the head, neck, ears, spine and tail values for this pose (sits and walks), else null
  // turn bone b by the cat-space rotation q about its own origin (its parent's world turn taken out)
  const turn = (b, q) => {
    scene.getWorldQuaternion(qw); b.parent.getWorldQuaternion(qp);
    qa.copy(qw).multiply(q).multiply(qi.copy(qw).invert());               // q in world space
    b.quaternion.premultiply(qi.copy(qp).invert().multiply(qa).multiply(qp));
    b.updateMatrixWorld(true);
  };
  // The mixer writes a bone only when its clip value changes, so the turned bones are put back after skinning
  // (else a turn would add up frame on frame while the clip holds still).
  const SPINE = [B('DEF-spine.002'), B('DEF-spine.003')];   // 0048: the chest bends into a curve (the hips follow the walker)
  // 0049b: the stand's head (neck to head, local turns) as look1 left it; the shelf jump eases from it into its own f0 head
  // (which is pitched down for the jump: the head and ears moved 34 mm in its first frame)
  const HEADQ = [NECK, B('DEF-spine.005'), HEAD], headHold = HEADQ.map(() => new THREE.Quaternion());
  let recHead = false, headEase = null;
  const LOOKED = [NECK, HEAD, TIP, ...SPINE, HEADQ[1]], clean = LOOKED.map(() => new THREE.Quaternion());
  let looked = false;
  const unlook = () => { if (looked) LOOKED.forEach((b, i) => b.quaternion.copy(clean[i])); };
  function lookAround() {
    EARS.forEach((l, i) => l.forEach((b, k) => { b.position.copy(earRest[i][k][0]); b.quaternion.copy(earRest[i][k][1]); }));   // not in any clip
    blink = 0; looked = !!look;
    if (!look) return;
    LOOKED.forEach((b, i) => clean[i].copy(b.quaternion));
    if (recHead) HEADQ.forEach((b, i) => headHold[i].copy(b.quaternion));
    if (headEase != null) { HEADQ.forEach((b, i) => { qa.copy(b.quaternion); b.quaternion.copy(headHold[i]).slerp(qa, headEase); }); NECK.updateMatrixWorld(true); }
    const v = look; blink = v.blink;
    if (v.bend) for (const b of SPINE) turn(b, qb.setFromAxisAngle(UP, rad(v.bend / 2)));
    const np = v.np ?? 0;   // 0048: the neck dips (under the desk), the head stays level
    lat.copy(RIGHT).applyAxisAngle(UP, rad(v.ny));   // pitch about the cat's right as the neck has turned it, then the rest of the yaw
    turn(NECK, qb.setFromAxisAngle(UP, rad(v.ny)).multiply(qa.setFromAxisAngle(RIGHT, rad(np))));
    turn(HEAD, qb.setFromAxisAngle(UP, rad(v.gy - v.ny)).multiply(qa.setFromAxisAngle(lat, rad(-v.gp - np))));
    // ears: each swivels about the head's up through its base (the ear bones are all children of the head)
    EARS.forEach((l, i) => {
      const deg = i ? v.earL : -v.earR; if (!deg) return;
      const piv = l[0].position.clone(); qb.setFromAxisAngle(headUp, rad(deg));
      for (const b of l) { b.position.sub(piv).applyQuaternion(qb).add(piv); b.quaternion.premultiply(qb); }
      l[0].parent.updateMatrixWorld(true);
    });
    if (v.tail) { TIP.quaternion.multiply(qb.setFromAxisAngle(ax.set(1, 0, 0), rad(v.tail))); TIP.updateMatrixWorld(true); }
  }
  // 0048b: foot locks. A paw that comes down stays where it came down (world x, z; its height from the clip) until it
  // lifts, held by a two-bone IK on the leg (upper bone to the wrist / hock, the paw keeps its own turn); as it lifts, the
  // gap to the clip's paw closes over REL s, in the air. Down: in the walk, the clip's stance frames (measured in Blender: the toe still in the room); else a toe
  // within 3.2 cm of the walker's ground. Locks carry from one part to the next (a landing into a walk).
  const LEGS = [['upper_arm', 'forearm', 'hand', 'f_toe', 'L', 9, 36], ['upper_arm', 'forearm', 'hand', 'f_toe', 'R', 33, 60],   // walk frames the toe is within 3 mm of its stance height
    ['thigh', 'shin', 'foot', 'r_toe', 'L', 45, 70], ['thigh', 'shin', 'foot', 'r_toe', 'R', 21, 46]].map(([a, b, c, d, sd, f0, f1]) => (
    { A: B(`DEF-${a}.${sd}`), K: B(`DEF-${b}.${sd}`), C: B(`DEF-${c}.${sd}`), T: B(`DEF-${d}.${sd}`), f0, f1, lock: null, rel: 0, from: null }));
  const IKB = LEGS.flatMap((l) => [l.A, l.K, l.C]), ikClean = IKB.map(() => new THREE.Quaternion());
  const pA = new THREE.Vector3(), pK = new THREE.Vector3(), pC = new THREE.Vector3(), pT = new THREE.Vector3(), n3 = new THREE.Vector3(), u3 = new THREE.Vector3(), w3 = new THREE.Vector3(), qc = new THREE.Quaternion();
  const worldTurn = (b, q) => { b.parent.getWorldQuaternion(qp); b.quaternion.premultiply(qi.copy(qp).invert().multiply(q).multiply(qp)); b.updateMatrixWorld(true); };
  // 0049: the elbow (knee) turns about its own hinge, the lower bone's local x (checked in Blender: the forearm and shin
  // turn about x in every clip), taken from this frame's clip pose. Its angle about the hinge is solved exactly for the
  // reach, keeping the side of the clip's bend (fixed per leg once seen bent), so a straight clip elbow can no longer
  // pick a random bend plane (the 17-19 mm one-frame paw dips at walk f13 / f37).
  const hx = new THREE.Vector3(), pp = new THREE.Vector3(), wp = new THREE.Vector3(), SOFT = 0.012;
  function reach(l, goal) {   // the wrist (hock) to goal by bending at the elbow (knee), then swinging the upper bone
    l.C.getWorldQuaternion(qc);
    l.A.getWorldPosition(pA); l.K.getWorldPosition(pK); l.C.getWorldPosition(pC);
    hx.set(1, 0, 0).applyQuaternion(l.K.getWorldQuaternion(qa));
    const p = u3.subVectors(pK, pA), w = w3.subVectors(pC, pK), pw = p.dot(hx), ww = w.dot(hx);
    pp.copy(p).addScaledVector(hx, -pw); wp.copy(w).addScaledVector(hx, -ww);   // both across the hinge
    const lp = pp.length(), lw = wp.length();
    if (lp > 1e-6 && lw > 1e-6) {
      const phi = Math.atan2(n3.crossVectors(pp, wp).dot(hx), pp.dot(wp));   // the bend now, signed about the hinge (0 straight)
      if (Math.abs(phi) > 0.35) l.side ??= Math.sign(phi);
      // the bend for a reach c, through a soft top: the last SOFT m before full stretch is eased, so near a straight elbow a
      // mm of reach is a degree or two, not tens (the angle's slope there is unbounded). Only the change from the clip's own
      // reach is used, so with no offset the clip's bend is kept exactly.
      const base = p.lengthSq() + w.lengthSq() + 2 * pw * ww, cmax = Math.sqrt(base + 2 * lp * lw), ds = cmax - SOFT;
      const soft = (c) => (c < ds ? c : ds + SOFT * (1 - Math.exp(-(c - ds) / SOFT)));
      const mag = (c) => { const s = soft(c); return Math.acos(Math.min(1, Math.max(-1, (s * s - base) / (2 * lp * lw)))); };
      // the side to bend: the clip's own bend's (the cross product's), leaning to the leg's usual side as it straightens
      const s0 = Math.sign(phi + 0.1 * (l.side ?? 1)) || 1, m = mag(pA.distanceTo(goal)) - mag(pA.distanceTo(pC));
      // 0049b: of the two bends that reach (+m, -m about the clip's), the one nearest the last drawn frame's, so the
      // elbow cannot cross over in one frame (upper-arm flips of 15-77 deg); at most 10 deg per 1/60 s off the clip's own turn
      // the side is the drawn elbow's (its bend phi + d last frame), so a clip elbow passing straight does not flip it
      const side = l.lastD != null && Math.abs(l.lastFin) > 0.05 ? Math.sign(l.lastFin) : s0;
      let d = side * m;
      const d0 = l.lastD ?? 0, mx = 0.17 * Math.max(1, l.dtF ?? 1);   // no reach last frame: it was drawn as the clip (d 0)
      d = d0 + Math.max(-mx, Math.min(mx, d - d0));
      l.lastD = d; l.lastFin = phi + d;
      worldTurn(l.K, qa.setFromAxisAngle(hx, d));
      l.C.getWorldPosition(pC);
    }
    worldTurn(l.A, qa.setFromUnitVectors(u3.subVectors(pC, pA).normalize(), w3.subVectors(goal, pA).normalize()));
    l.C.parent.getWorldQuaternion(qp); l.C.quaternion.copy(qp.invert().multiply(qc)); l.C.updateMatrixWorld(true);
  }
  // 0049: one rule for every lock change. The paw is drawn at the clip's toe plus an offset (x, z). Locked, the offset
  // holds the paw where it was drawn when the lock began (a grab, or a re-grab mid-release, starts from the drawn place);
  // a release, or the 10 cm stretch guard, eases whatever offset there is to nothing over REL. Nothing sets the paw itself.
  let lastT = null; const REL = 0.22;   // about half the swing (0049b: 0.16 -> 0.22, eased out)
  const toesOut = LEGS.map(() => new THREE.Vector3()), clipToes = LEGS.map(() => new THREE.Vector3());
  LEGS.forEach((l) => { l.off = new THREE.Vector3(); l.from = new THREE.Vector3(); });
  // the ease's length grows with the gap, so the paw never runs off faster than about 0.25 m/s on top of the clip's own
  const letGo = (l) => { l.from.copy(l.off); l.lock = null; l.relT = Math.max(REL, 6 * l.off.length()); l.rel = l.relT; };
  function footLock(t) {
    if (lastT == null || t < lastT || t - lastT > 0.1) for (const l of LEGS) { l.lock = null; l.rel = 0; l.off.set(0, 0, 0); l.lastD = null; l.since = 9; }
    const dt = lastT == null ? 0 : t - lastT; lastT = t;
    IKB.forEach((b, i) => ikClean[i].copy(b.quaternion));
    const ground = walker.getWorldPosition(u3).y, ww = act.walk.getEffectiveWeight(), fr = (act.walk.time / D) * 48;
    LEGS.forEach((l, i) => {
      l.T.getWorldPosition(pT); clipToes[i].copy(pT);
      const down = (ww > 0.1 && ((fr - l.f0 + 48) % 48) <= l.f1 - l.f0) || (ww < 0.6 && pT.y - ground < 0.032);   // a part-blended walk only shuffles: stays down
      // 0049b: a lock state holds at least 3 frames (fore R went L -> r -> L in one frame at the shelf jump's start)
      l.since = (l.since ?? 9) + 1; const hold = l.since < 3;
      if (down && !l.lock && !hold) { l.lock = pT.clone().add(l.off); l.rel = 0; l.since = 0; }   // where it is drawn now
      if (!down && l.lock && !hold) { letGo(l); l.since = 0; }
      if (l.lock) { l.off.set(l.lock.x - pT.x, 0, l.lock.z - pT.z); if (l.off.length() > 0.1) { l.off.setLength(0.1); letGo(l); l.since = 0; } }
      else if (l.rel > 0) { l.rel = Math.max(0, l.rel - dt); const u = l.rel / l.relT; l.off.copy(l.from).multiplyScalar(u * u); }   // 0049b: ease-out (it ends slow: the walk's paw tick at phase 0.25 / 0.75)
      else l.off.set(0, 0, 0);
      l.dtF = dt * 60;
      if (l.off.lengthSq() > 1e-10) { l.C.getWorldPosition(pC); reach(l, pC.clone().add(l.off)); } else l.lastD = null;
      l.T.getWorldPosition(toesOut[i]);
    });
    root.userData.locks = LEGS.map((l) => (l.lock ? 'L' : l.rel > 0 ? 'r' : '-')).join('');   // debug (0049 --cat-live): L locked, r releasing
    root.userData.clipToes = clipToes;   // debug (0049 --cat-live): the clip's toes, before the locks
  }
  const unlock = () => IKB.forEach((b, i) => b.quaternion.copy(ikClean[i]));
  const YAW = [HEAD, B('DEF-spine.003'), B('DEF-spine')];
  // the eyes' height (rest, mesh y) for the blink: the stroke comes down onto the lower lid and bows down
  const eyeH = eyes.map((e) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < pos.count; i++) if (of[i] === e) { const y = pos.getY(i); lo = Math.min(lo, y); hi = Math.max(hi, y); } return (hi - lo) / 2; });
  const eyeUp = new THREE.Vector3(), mh = new THREE.Matrix4(), HEAD_I = skinned.skeleton.bones.indexOf(HEAD);

  // The body's contour as seen along `dir` (home: VIEW_DIR), in the twin's own space, plus the face strokes.
  function outline(dir = VIEW_DIR) {
    twin.updateWorldMatrix(true, false);
    view.copy(dir).transformDirection(inv.copy(twin.matrixWorld).invert());
    const p = geo.attributes.position.array, n = geo.attributes.normal.array, segs = [];
    for (let i = 0; i < pos.count; i++) d[i] = n[i * 3] * view.x + n[i * 3 + 1] * view.y + n[i * 3 + 2] * view.z;
    const cross = (i, j, out) => { const k = d[i] / (d[i] - d[j]); for (let c = 0; c < 3; c++) out.push(p[i * 3 + c] + (p[j * 3 + c] - p[i * 3 + c]) * k); };
    for (let f = 0; f < main.length; f += 3) {
      const A = main[f], B = main[f + 1], C = main[f + 2], a = d[A] > 0, b = d[B] > 0, c = d[C] > 0;
      if (a === b && b === c) continue;
      const seg = [];
      if (a !== b) cross(A, B, seg);
      if (b !== c) cross(B, C, seg);
      if (c !== a) cross(C, A, seg);
      segs.push(seg);
    }
    strokes.forEach(([i, j], e) => {
      if (e > 1 || !blink) { segs.push([p[i * 3], p[i * 3 + 1], p[i * 3 + 2], p[j * 3], p[j * 3 + 1], p[j * 3 + 2]]); return; }
      // 0047 blink: the lid comes down, so the eye's line drops onto the lower lid and bows down, full width
      const h = eyeH[e] * blink, a = [0, 1, 2].map((c) => p[i * 3 + c] - eyeUp.getComponent(c) * h * 0.6), b = [0, 1, 2].map((c) => p[j * 3 + c] - eyeUp.getComponent(c) * h * 0.6);
      const at = (u) => [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * u - eyeUp.getComponent(c) * h * 0.8 * u * (1 - u));   // a shallow bow
      for (let k = 0; k < 4; k++) segs.push([...at(k / 4), ...at((k + 1) / 4)]);
    });
    // Overnight 2026-12-17: the contour runs on the smooth surface, but the low-poly faces bulge in front of it in
    // places, so the cat's own fill covered half the line or all of it (an uneven weight, the haunch in dashes).
    // Every line is lifted LIFT towards the eye (dir points from the room to the eye), above its own faces.
    const s = LIFT / twin.matrixWorld.getMaxScaleOnAxis(), ox = view.x * s, oy = view.y * s, oz = view.z * s;
    for (const g of segs) for (let k = 0; k < g.length; k += 3) { g[k] += ox; g[k + 1] += oy; g[k + 2] += oz; }
    twin.userData.segs = segs;
  }
  // Linear blend skinning on the CPU, as SkinnedMesh.getVertexPosition does it, in flat arrays (0046b: about
  // half the time). The rest positions are taken into bind space once.
  const n4 = (a) => Float32Array.from({ length: a.count * 4 }, (_, k) => a.getComponent(Math.floor(k / 4), k % 4));
  const SI = n4(skinned.geometry.attributes.skinIndex), SW = n4(skinned.geometry.attributes.skinWeight);
  const rest = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(skinned.bindMatrix).toArray(rest, i * 3);
  const bi = skinned.bindMatrixInverse.elements;
  function skin(out) {
    const m = skinned.skeleton.boneMatrices;
    for (let i = 0, i3 = 0, i4 = 0; i < pos.count; i++, i3 += 3, i4 += 4) {
      const x = rest[i3], y = rest[i3 + 1], z = rest[i3 + 2];
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < 4; k++) {
        const w = SW[i4 + k]; if (w === 0) continue;
        const b = SI[i4 + k] * 16;
        ax += w * (m[b] * x + m[b + 4] * y + m[b + 8] * z + m[b + 12]);
        ay += w * (m[b + 1] * x + m[b + 5] * y + m[b + 9] * z + m[b + 13]);
        az += w * (m[b + 2] * x + m[b + 6] * y + m[b + 10] * z + m[b + 14]);
      }
      out[i3] = bi[0] * ax + bi[4] * ay + bi[8] * az + bi[12];
      out[i3 + 1] = bi[1] * ax + bi[5] * ay + bi[9] * az + bi[13];
      out[i3 + 2] = bi[2] * ax + bi[6] * ay + bi[10] * az + bi[14];
    }
  }
  // Weights and clip times at t s into the route; the walker's place and turn; the look for this pose.
  const SO = [SHELF_T[0] - HOME[0], SHELF_T[1] - HOME[1]];   // the shelf clips' origin, in the walker's frame
  const cur = { x: 0, y: 0, z: 0, h: 0, bend: 0 };   // where the walker is and where its chest faces (for the looks)
  // 0049: the head carries over from one part to the next: a look starts its first turn from where the last part left the
  // head, and a part with its own fixed look (a sit, a jump: none) eases into it over CARRY s (it snapped before).
  let carry = null, lastK = -1, lastRT = null, lastLook = null; const CARRY = 0.3;
  function route(t) {
    const P = route0, w = Object.fromEntries(CLIPS.map((n) => [n, 0])), rt = t;
    if (lastRT == null || rt < lastRT || rt - lastRT > 0.1) { lastK = -1; lastLook = null; carry = null; }
    let k = 0; while (k < P.parts.length - 1 && t >= P.parts[k][1]) t -= P.parts[k++][1];
    const name = P.parts[k][0], T = P.parts[k][1];
    let clipN = null, ct = 0;
    const at = (x, z, rot, y = 0) => { walker.position.set(x, y, z); walker.rotation.y = rot; cur.bend = 0; };
    hatch.visible = false;
    switch (name) {
      case 'stand-up': case 'sit-down': {   // jump-up-shelf's stand-to-sit, at home (the rug is its "top"), backwards to stand up
        const u = Math.min(t / T, 1); clipN = 'jump-up-shelf'; ct = SH.SIT0 + (SH.UP_N - SH.SIT0) * (name === 'sit-down' ? u : 1 - u);
        at(-SH.SITROOT[0], -SH.SITROOT[1], Math.PI, -SH.TOP); break;
      }
      case 'hold0': case 'hold2': clipN = 'stand'; at(0, 0, 0); hatch.visible = true; break;
      case 'out': { const [ww, d] = out.at(Math.min(t, out.T)); w.walk = ww; w.stand = 1 - ww; act.walk.time = t % D; at(0, d, 0); hatch.visible = true; break; }
      case 'look0': clipN = 'stand'; at(0, X, 0); hatch.visible = true; break;
      case 'jump-up': case 'sit-on-sill': case 'jump-down':
        clipN = name; ct = name === 'sit-on-sill' ? t % len(name) : t; at(0, X, 0); hatch.visible = name === 'jump-up' && t < TAKEOFF; break;
      case 'walk1': case 'walk2': walkAt(name === 'walk1' ? P.w1 : P.w2, curves[name], t, w); break;
      case 'look1': clipN = 'stand'; at(SO[0], SO[1], Math.PI + rad(SH.Y0), -0.006); break;
      case 'jump-up-shelf': case 'sit-on-shelf': case 'jump-down-shelf':
        clipN = name; ct = name === 'sit-on-shelf' ? t % len(name) : t; at(SO[0], SO[1], Math.PI, -0.006); break;
    }
    if (clipN) { w[clipN] = 1; act[clipN].time = Math.min(ct, len(clipN) - 1e-4); }
    if (!name.startsWith('walk')) Object.assign(cur, { x: walker.position.x, y: walker.position.y, z: walker.position.z, h: walker.rotation.y });
    if (k !== lastK) { carry = lastK >= 0 && lastLook ? { ...lastLook } : null; if (P.looks[name]) P.looks[name].start = carry ? [carry.gy, carry.gp] : null; }
    look = name === 'sit-on-sill' ? lookAt(P.sill, t) : name === 'sit-on-shelf' ? lookAt(P.shelf, t) : P.looks[name] ? gaze(P.looks[name], t, cur) : null;
    // jump-up-shelf aims its own head at the top over its first 8 frames (ss(f / 8)): the carried look eases out at that rate, so
    // the two add up to one aim (over 0.3 s they summed to a 17 mm nose overshoot at the cut)
    const cT = name === 'jump-up-shelf' ? 0.2 : CARRY;   // 0049b: 8/48 -> 0.2 s, from a head now at rest (fixedLook)
    if (carry && t < cT) {   // ease the head (a part with no look of its own) and the ears (every part) from the last part's
      const u = smooth(t / cT), L = look ?? { gy: 0, gp: 0, ny: 0, np: 0, earL: 0, earR: 0, blink: 0, tail: 0 }, mix = (k) => carry[k] + ((L[k] ?? 0) - carry[k]) * u;
      look = { ...L, earL: mix('earL'), earR: mix('earR'), ...(P.looks[name] ? {} : { gy: mix('gy'), gp: mix('gp'), ny: mix('ny'), np: mix('np') }) };
    }
    recHead = name === 'look1'; headEase = name === 'jump-up-shelf' && carry && t < cT ? smooth(t / cT) : null;
    lastK = k; lastRT = rt; lastLook = Object.fromEntries(['gy', 'gp', 'ny', 'np', 'earL', 'earR'].map((n) => [n, look?.[n] ?? 0]));
    for (const [n, a] of Object.entries(act)) a.setEffectiveWeight(w[n]);
  }
  // 0048: a walk along curve c at t s. Both girdles ride the curve: the hind paws' middle (0.11 m behind the walk's
  // root) at s - 0.11 and the front paws' (0.16 m ahead) at s + 0.16; the walker sits on that chord, turned along it,
  // and the chest bends a little more towards where the curve goes on. The walk cycle runs by distance.
  const pt = (c, L, s) => { if (s < 0) return pt(c, L, 0).addScaledVector(dirOf(c, L, 0), s); if (s > L) return pt(c, L, L).addScaledVector(dirOf(c, L, L), s - L); return c.getPointAt(s / L); };
  const dirOf = (c, L, s) => { const h = heading(c, L, s); return new THREE.Vector3(Math.sin(h), 0, Math.cos(h)); };
  function walkAt(W, c, t, w) {
    const st = W.at(t), L = W.L, H = pt(c, L, st.s - 0.11), F = pt(c, L, st.s + 0.16);
    let hd = Math.atan2(F.x - H.x, F.z - H.z);
    hd = mixAngle(W.theta0, hd, smooth(st.s / 0.12)); hd = mixAngle(hd, W.theta1, smooth((st.s - (L - 0.12)) / 0.12));
    const p = H.clone().add(new THREE.Vector3(Math.sin(hd) * 0.11, 0, Math.cos(hd) * 0.11));
    // 0049: the walk is blended out over its last 3 cm, so the stand that follows takes over from 0 (it was a step of 0.18)
    const ww = smooth((st.v - 0.03) / 0.17) * (1 - smooth((st.s - (L - 0.03)) / 0.03)), end = 1 - smooth((st.s - (L - 0.15)) / 0.15);
    const bend = Math.max(-20, Math.min(20, wrapA(heading(c, L, st.s + 0.16) - hd) * 180 / Math.PI)) * ww * end;
    const sx = p.x + HOME[0], sz = p.z + HOME[1];
    walker.position.set(p.x, rugY(sx, sz), p.z); walker.rotation.y = hd;
    w.walk = ww; w.stand = 1 - ww; act.walk.time = (st.phase * D) % D;
    hatch.visible = rugY(sx, sz) > -0.003;
    Object.assign(cur, { x: p.x, y: walker.position.y, z: p.z, h: hd + rad(bend), bend });
  }
  // The pose at t s into the route: clips blended, bones placed, skin worked out on the CPU, outline found.
  function pose(t) {
    const t0 = performance.now();
    route(t);
    mixer.update(0);
    walker.updateWorldMatrix(true, false); scene.updateMatrixWorld(true); lookAround(); root.userData.onFK?.(); footLock(t); skinned.skeleton.update();   // 0048: from the walker's new place (else the looked bones skin from the last frame's); onFK: debug (0049 --cat-live), the bones before the locks
    if (blink) eyeUp.set(0, 1, 0).transformDirection(mh.fromArray(skinned.skeleton.boneMatrices, HEAD_I * 16).premultiply(skinned.bindMatrixInverse).multiply(skinned.bindMatrix));
    skin(geo.attributes.position.array);
    root.userData.yaws = YAW.map((b) => { b.getWorldQuaternion(qw); u3.set(0, 1, 0).applyQuaternion(qw); return Math.atan2(u3.x, u3.z) * 180 / Math.PI; });   // nose, chest, hips as drawn (deg), for the check
    root.userData.onPosed?.();   // debug (0049 --cat-live): the bones as drawn, before they are put back
    unlock(); unlook();
    root.userData.toes = toesOut;   // 0048b: the paws where they are drawn (locked), for the check
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    outline();
    root.userData.blink = blink;   // 0047: read by the check's frame strips
    root.userData.poseMs = performance.now() - t0;   // read by the debug hook's timing (?debug __cat.root())
  }

  const root = group(walker);
  // The first outline needs the turn the page gives it (make() turns the root by `rot` after build).
  const place = new THREE.Object3D(); place.rotation.y = rad(s.rot ?? 0); place.add(root);
  place.updateMatrixWorld(true); pose(0); place.remove(root);

  // (now, on) => false (nothing changed), true (it moved), 'end' (the last frame, sitting at home). It goes round
  // once a few seconds after home is shown; leaving home on the way puts it at the end, sitting.
  let phase = 'wait', nextAt = null, t0 = null, held = null;
  const fresh = () => { route0 = makeRoute((Math.random() * 2 ** 32) | 0); root.userData.seq = route0.parts; };
  root.userData.idle = (now, isOn) => {
    const h = root.userData.hold;   // debug: a fixed route time in s (strips), set from ?debug
    if (h != null) { if (h === held) return false; held = h; pose(Math.min(h, route0.TOTAL)); return true; }
    held = null;
    if (!isOn) { nextAt = null; if (phase !== 'walk') return false; pose(route0.TOTAL); phase = 'done'; return 'end'; }
    if (phase === 'done') return false;
    if (phase === 'wait') { nextAt ??= now + 3000; if (now < nextAt) return false; phase = 'walk'; t0 = now; fresh(); }
    t0 ??= now;
    const t = (now - t0) / 1000;
    if (t >= route0.TOTAL) { pose(route0.TOTAL); phase = 'done'; return 'end'; }
    pose(t);
    return true;
  };
  // The page's straight-on views ink the scene along their own direction: it calls this with that
  // direction before, and with VIEW_DIR after (index.html linesFor), since the contour depends on it.
  root.userData.inkFor = (dir) => outline(dir);
  root.userData.movesAway = true;   // its place changes, so lines kept for other views go stale when it stops
  root.userData.go = () => { phase = 'walk'; t0 = null; fresh(); };
  root.userData.reseed = (seed) => { route0 = makeRoute(seed); root.userData.seq = route0.parts; };   // debug: one visit's plan, for the checks
  root.userData.seq = route0.parts;   // 0047: the route's parts [name, s], for the check's frame strips
  root.userData.paths = { curves, HOME, route: () => route0 };   // 0048: for the check's top view
  root.userData.unit = 'cat';   // its lines are their own objects, so the page can ink them again while it moves
  return root;
}

const make = async (s) => {
  const cat = await build(s);
  cat.scale.setScalar(s.scale ?? 1);   // 0044b: real size (it was drawn 1.25 times its size before)
  cat.traverse((o) => { if (o.isMesh && !o.userData.plain) Object.assign(o.userData, { outlineOnly: true, smooth: true, seeThrough: true }); });
  return as('fabric', group(on('Cat', cat)));
};

export const CAT = {
  cat: {
    title: 'Cat',
    note: 'A cat (rigged low-poly model, models/cat.glb), white (the Fabric material, shared with the desk chair). It sits at x, z facing along Turn. A few seconds after home shows it stands up and goes round the room once (a new plan each visit): onto the window sill (sits for Sill sits x 8 s), down, round the room side of the chair to the shelf, a jump up onto its top, a turn to face the room and a sit (10-14 s), down again, between the front desk legs and under the desk, and home, where it sits. Walks are brisk in the open and slow before each jump and under the desk, with one short pause; the head looks where it is going. The route is made for x -0.49, z 0.29, Turn 0, Scale 1: the jumps are keyed in the clips, so moving the start moves them with it.',
    params: [P('scale', 'Scale (1 real size)', 1, 0.5, 2, 0.05),
      P('x', 'Start x (out from the window wall)', -0.49, -1, 2.2, 0.005), P('z', 'Start z (along the window wall)', 0.29, -0.6, 2.4, 0.005),
      P('rot', 'Turn (nose and walking direction)', 0, -180, 180, 1, '°'), P('sitLoops', 'Sill sits (8 s each)', 1, 1, 4, 1),
      P('y', 'Height (rug top 0.006)', 0.006, 0, 2.5, 0.001)],
    build: make,
  },
};
