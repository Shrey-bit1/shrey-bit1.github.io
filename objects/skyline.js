// The city outside the window (0016 option C, made the site's window in 0017): a perspective
// picture of a typical view, drawn into the window opening, while the room stays isometric.
//
// Which city is set in site/city.json ({ "city": "zurich" }). Each city is two files in
// site/city/: <city>.json (where the view stands, the river banks, counts) and <city>.bin (the
// buildings as Int16 decimetres in the view's own frame). They are cut out by
// Desk input/swisstopo/extract.py.
//
// Zürich: swissBUILDINGS3D 3.0 (© swisstopo), tile 1091-41, real roof shapes. The view stands
// above the west quay of the Limmat at Schipfe and looks up the river towards the lake, the
// classic old-town view: Grossmünster on the left bank, Fraumünster and St. Peter on the right,
// the Rathaus standing in the river. It is not the view from the real window.
//
// The room is on the second floor: its floor is 6.6 m above the quay. Greyscale by day and at
// night; at night some windows are lit and the street lights light the houses from below.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { as, group, box, cylinder, lines, poly, random, tier, makeInk, applyTheme, paperHex, THEME } from '../lib/draw.js';
import { frame } from './room-shell.js';
import { PUBLIC } from '../lib/models.js';

export const STREET = -6.6;   // the quay, below the room's floor
const LIT = 0xe4e4e4;   // a lit window at night: light grey, not yellow (greyscale)
const BACK = 1.74;      // the eye stands this far back from the window, at its middle height
const LINE = 0.35;      // the city's line widths against the room's
// The eye in the city, in metres from where extract.py's view stands (forward up the river,
// side to the right), height above the water (unset: the second floor above the quay), turn
// (degrees, + to the right), look (degrees, + up), zoom (1: as the window frames it).
// The default stands on the Limmatquai (the east bank), 4 m in front of the house fronts.
export const VIEW = { forward: 0, side: -50, turn: 5, look: 0, zoom: 1 };
export const VIEW_RANGES = {
  forward: [-150, 600, 1, 'm up the river'], side: [-150, 150, 1, 'm to the right'], height: [2, 60, 0.5, 'm above the water'],
  turn: [-60, 60, 0.5, '° turn'], look: [-15, 15, 0.5, '° look up'], zoom: [0.5, 4, 0.05, '× zoom'],
};

const mesh = (pos) => new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)));

// Linear interpolation along a bank polyline [[d, s], ...].
function sAt(bank, d) {
  if (d <= bank[0][0]) return bank[0][1];
  for (let i = 1; i < bank.length; i++) if (d <= bank[i][0]) {
    const [d0, s0] = bank[i - 1], [d1, s1] = bank[i];
    return s0 + (s1 - s0) * (d - d0) / (d1 - d0);
  }
  return bank.at(-1)[1];
}

async function city(name, eye, zc) {
  const meta = await (await fetch(`city/${name}.json`)).json();
  const raw = new Int16Array(await (await fetch(`city/${name}.bin`)).arrayBuffer());
  const u = meta.unit, y0 = eye.y - meta.eyeHeight;   // y0: the river's water level in the room's frame
  // The view's frame (d forward, s right, h up) into the room's: forward is -x, right is -z.
  const P = (d, s, h) => [eye.x - d, y0 + h, zc - s];
  let i = 0;
  const take = (n) => { const out = new Float32Array(n); for (let k = 0; k < n; k += 3) out.set(P(raw[i + k] * u, raw[i + k + 1] * u, raw[i + k + 2] * u), k); i += n; return out; };
  const c = meta.counts;
  const walls = mesh(take(c.walls * 9)), roofs = mesh(take(c.roofs * 9));
  // The outlines (open edges and creases) are worked out in extract.py: the ink's own edge
  // finder would cost seconds over 200,000 triangles.
  walls.userData.noEdges = roofs.userData.noEdges = true;
  const e = take(c.edges * 6), segs = [];
  for (let k = 0; k < e.length; k += 6) segs.push(Array.from(e.subarray(k, k + 6)));
  const rnd = random(17), wsegs = [], lit = [];
  const w = take(c.windows * 12);
  for (let k = 0; k < w.length; k += 12) {
    const q = [0, 1, 2, 3].map((j) => Array.from(w.subarray(k + j * 3, k + j * 3 + 3)));
    wsegs.push(...poly([...q, q[0]]));
    if (rnd() < 0.35) lit.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  }
  const parts = [as('plaster', tier(2, walls)), as('concrete', tier(2, roofs)), lines(segs, 2), lines(wsegs, 3)];

  // The ground: the quays at quay height either side of the river, the water below, the quay
  // walls between.
  const { left, right } = meta.banks, Q = meta.quay, FAR = 1300, NEAR = -150, ripples = [];
  const ground = [], water = [], qsegs = [];
  for (let d = NEAR; d < FAR; d += 10) {
    const d1 = d + 10, l0 = sAt(left, d), l1 = sAt(left, d1), r0 = sAt(right, d), r1 = sAt(right, d1);
    ground.push(...P(d, -900, Q), ...P(d1, -900, Q), ...P(d1, l1, Q), ...P(d, -900, Q), ...P(d1, l1, Q), ...P(d, l0, Q));
    ground.push(...P(d, r0, Q), ...P(d1, r1, Q), ...P(d1, 900, Q), ...P(d, r0, Q), ...P(d1, 900, Q), ...P(d, 900, Q));
    for (const [s0, s1] of [[l0, l1], [r0, r1]]) {   // the quay walls
      ground.push(...P(d, s0, 0), ...P(d1, s1, 0), ...P(d1, s1, Q), ...P(d, s0, 0), ...P(d1, s1, Q), ...P(d, s0, Q));
      qsegs.push([...P(d, s0, Q), ...P(d1, s1, Q)], [...P(d, s0, 0.02), ...P(d1, s1, 0.02)]);
    }
    for (let n = 0; n < 6 * 300 / (Math.abs(d) + 60); n++) {   // ripples: short strokes, fewer per metre further off
      const dd = d + rnd() * 10, s = sAt(left, dd) + rnd() * (sAt(right, dd) - sAt(left, dd)), len = 0.4 + dd * 0.012;
      ripples.push([...P(dd, s, 0.02), ...P(dd, s - len, 0.02)]);
    }
  }
  water.push(...P(NEAR, -2000, 0), ...P(4000, -2000, 0), ...P(4000, 2000, 0), ...P(NEAR, -2000, 0), ...P(4000, 2000, 0), ...P(NEAR, 2000, 0));
  parts.push(as('concrete', tier(1, mesh(ground))), as('glass', tier(1, mesh(water))), lines(qsegs, 2), lines(ripples, 3));

  // Street lights along both banks every 30 m.
  const lamps = [];
  for (let d = NEAR; d < 700; d += 30) for (const [bank, off] of [[left, -3], [right, 3]]) lamps.push(P(d, sAt(bank, d) + off, Q));
  for (const [x, y, z] of lamps) parts.push(as('metal', tier(3, cylinder(0.07, 0.09, 5, x, y + 2.5, z, 8))), as('metal', tier(3, box(0.4, 0.15, 0.4, x, y + 5, z))));

  // 0050: the made-up hill and the mast went; the hills and the Alps are scenery() now.
  const litMesh = litOf(lit);
  // The street lights at night: grey-white, from 5 m up, reaching 45 m.
  const lights = lamps.map(([x, y, z]) => {
    const l = new THREE.PointLight(0xffffff, 0, 45, 1);
    l.position.set(x, y + 4.7, z);
    l.userData.onTheme = (dark) => { l.intensity = dark ? 60 : 0; };
    l.intensity = THEME.dark ? 60 : 0;
    return l;
  });
  return { root: group(...parts), litMesh, lights, credit: meta.source, P, y0, eyeHeight: meta.eyeHeight };
}

// The lit windows (flat triangles): one mesh, shown at night only.
function litOf(tris) {
  const m = mesh(tris);
  m.material = new THREE.MeshBasicMaterial({ color: LIT, side: THREE.DoubleSide, toneMapped: false });
  m.userData.plain = true;
  m.userData.onTheme = (dark) => { m.visible = dark; };
  m.visible = THEME.dark;
  return m;
}

// ---- 0050: the view from Shrey's photo, in six layers --------------------------------------
// One scene, each part tagged with the layer (band) it belongs to; each band is inked on its own
// and drawn into its own picture, on its own plane d m behind the wall's outer face. Near bands
// far apart, far ones packed: d = 0.24 (1 - 12 / D), roughly. The room camera is orthographic, so
// head-on every plane shows at its own size. Seen through the window frame, which sits 0.23 m
// inside the outer face, a plane is e = d + 0.23 m away; from home (VIEW_DIR) the frame shows the
// point e to the right and 0.82 e lower, so the content slides left and up. Each plane's centre
// sits at (+0.5 e, -0.41 e) in window coordinates (right, up), so the design point lies between
// the two views: head-on 0.5 e right / 0.41 e lower, from home 0.5 e left / 0.41 e higher.
// (dmax 0.24, not 0.45: the frame's 0.23 m already adds to every layer, and with 0.45 the tower
// swung 0.32 W between the views, more than a pane.)
// w: line width and tone with distance; fog: [alpha, top(fx) or null for flat, ramp].
export const LAYERS = [
  { d: 0.06, w: 1.0, fog: null, far: 400 },
  { d: 0.13, w: 0.85, fog: [0.05, null, 0], far: 600 },
  { d: 0.17, w: 0.72, fog: [0.06, (x) => 0.2 + 0.02 * Math.sin(x * 9 + 1), 0.1], far: 900 },
  { d: 0.2, w: 0.62, fog: [0.1, (x) => 0.27 + 0.015 * Math.sin(x * 7) + 0.01 * Math.sin(x * 23), 0.1], far: 9000 },
  { d: 0.22, w: 0.52, fog: [0.2, (x) => hillNear(x) - 0.035, 0.06], near: 100, far: 30000 },
  { d: 0.23, w: 0.45, fog: [0.3, (x) => hillFar(x) + 0.012 + 0.006 * wave(x * 2, 9), 0.035], near: 1000, far: 60000 },
];
export const NEON = 0xff6600;   // the M on the tower: the only colour in the view

// The ridges, as heights in window fractions (0 the sill, 1 the head) across the design view.
const wave = (x, s) => Math.sin(x * 5.1 + s) * 0.5 + Math.sin(x * 11.3 + s * 2) * 0.3 + Math.sin(x * 23 + s * 3) * 0.2;
const hillNear = (x) => 0.375 + 0.012 * wave(x, 1) - 0.02 * Math.max(0, -x - 0.2);
const hillFar = (x) => 0.425 + 0.01 * wave(x, 4) + 0.012 * Math.max(0, x - 0.25);
const PEAKS = (() => {   // [x, height, half width]: a jagged chain, higher in the middle
  const r = random(50), out = [];
  for (let x = -0.95; x < 0.95; x += 0.03 + r() * 0.07) out.push([x, 0.455 + r() ** 1.5 * 0.05 + 0.012 * Math.cos(x * 2.2), 0.03 + r() * 0.06]);
  return out;
})();
function alps(x) {
  let h = 0.44 + 0.004 * wave(x * 3, 7);
  for (const [px, ph, pw] of PEAKS) h = Math.max(h, ph - Math.abs(x - px) * (ph - 0.43) / pw);
  return h;
}

// The scenery around the old town, placed in the camera's frame by window fraction (fx -0.5..0.5
// across, fy 0..1 up) and distance, so the layout holds as composed. bands[k] collects band k's
// parts, over[k] what is drawn over its fog (lit windows, the M).
function scenery(camera, F, W, H, y0) {
  const pos = camera.position.clone(), fwd = camera.getWorldDirection(new THREE.Vector3());
  const right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize(), up = new THREE.Vector3().crossVectors(right, fwd);
  const inView = (D, fx, fy) => pos.clone().addScaledVector(fwd, D).addScaledVector(right, fx * W * D / F).addScaledVector(up, (fy - 0.5) * H * D / F);
  const flat = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
  const bands = [[], [], [], [], [], []], over = [[], [], [], [], [], []];
  const rnd = random(50);
  // A group in a level frame facing the eye (x right, y up, z towards the eye), turned by yaw.
  const place = (o, at, yaw = 0) => {
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, new THREE.Vector3(0, 1, 0), flat.clone().negate()));
    o.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(yaw)));
    o.position.copy(at);
    return o;
  };
  // A set day tone, darker than the bench's material colours (which run near white): the near
  // roofs, shadows, firs, the hills. Set after the ink has styled it, so night follows from it.
  const dark = (o, hex) => (o.userData.tone0 = hex, o);
  const quadTris = (q) => [...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]];
  const rect = (x0, y, z, w, h) => [[x0, y, z], [x0 + w, y, z], [x0 + w, y + h, z], [x0, y + h, z]];

  // A house with a hipped tile roof: walls (down past the picture's edge), tile courses, gutter
  // and downpipes, dormers, a chimney, a row of windows with shutters. Generic, after the
  // photo's style, not any real house. At: the middle of its front eave.
  function house(k, D, fx, fy, { w, dd, pitch = 48, yaw = 0, dormers = [], chimney = null, walls = 14, tile = k < 2 ? 'dark' : 'concrete', detail = false }) {
    const rh = Math.min(w, dd) / 2 * Math.tan(THREE.MathUtils.degToRad(pitch)), hw = w / 2, hd = dd / 2;
    const r0 = Math.max(hd - hw, 0) ? 0 : -hw + hd, r1 = -r0;   // the ridge's ends
    const E = [[-hw, 0, 0], [hw, 0, 0], [hw, 0, -dd], [-hw, 0, -dd]], R0 = [r0, rh, -hd], R1 = [r1, rh, -hd];
    const faces = [[E[0], E[1], R1, R0], [E[2], E[3], R0, R1], [E[3], E[0], R0], [E[1], E[2], R1]];
    const tris = [], segs = [], wl = [], lt = [];
    for (const f of faces) {
      tris.push(...(f.length === 4 ? quadTris(f) : [...f[0], ...f[1], ...f[2]]));
      const t0 = f[f.length - 1], t1 = f.length === 4 ? f[2] : f[2], [a, b] = f;   // eave a-b, top t0-t1
      const len = Math.hypot(rh, hd);
      const course = detail ? 0.32 : 0.28;   // a tile course, at true spacing on the detailed roof
      for (let t = course / len; t < 0.98; t += course / len) {
        const L = (p, q) => p.map((v, i) => v + (q[i] - v) * t);
        segs.push([...L(a, f.length === 4 ? t0 : t0), ...L(b, f.length === 4 ? t1 : t1)]);
      }
    }
    const roof = mesh(tris);
    const g = new THREE.Group();
    g.add(dark(as(tile, tier(1, roof)), k < 2 ? 0x6e6e6c : 0x9c9c9a));
    g.add(dark(as('dark', tier(2, box(w - 1.0, 0.7, 0.9, 0, -0.55, -0.55))), 0x4a4a48));   // the shadow under the eave
    g.add(as('plaster', tier(1, box(w - 1.2, walls, dd - 1.2, 0, -walls / 2 - 0.2, -hd))));
    // Gutter, downpipes.
    if (detail) {
      // At real scale: hip and ridge caps (a second line just above), gutter brackets, a snow guard
      // on posts above the eave, roof hooks, a skylight and a vent pipe on the front slope.
      const front = (x, t) => [x, t * rh, -t * hd + 0.03];   // on the front slope, t up from the eave
      for (const [p, q] of [[E[0], R0], [E[1], R1], [E[2], R1], [E[3], R0], [R0, R1]]) segs.push([p[0], p[1] + 0.12, p[2], q[0], q[1] + 0.12, q[2]]);
      for (let x = -hw + 0.4; x < hw; x += 0.8) segs.push([x, -0.05, 0.12, x, -0.3, -0.1]);
      const sg = 0.12, half = hw - sg * (hw - Math.abs(r0));
      segs.push([...front(-half, sg), ...front(half, sg)], [...front(-half, sg + 0.03), ...front(half, sg + 0.03)]);
      for (let x = -half; x <= half; x += 1.2) segs.push([...front(x, sg - 0.02), ...front(x, sg + 0.05)]);
      for (let x = -half + 0.8; x < half; x += 1.6) segs.push([...front(x, 0.62), ...front(x + 0.12, 0.66)]);
      const sx = hw * 0.45, [a, b, c, d] = [front(sx - 0.45, 0.5), front(sx + 0.45, 0.5), front(sx + 0.45, 0.68), front(sx - 0.45, 0.68)];
      segs.push(...poly([a, b, c, d, a]), [...front(sx - 0.38, 0.52), ...front(sx + 0.38, 0.52)]);
      g.add(as('metal', tier(2, cylinder(0.08, 0.08, 0.7, -hw * 0.3, 0.72 * rh + 0.35, -0.72 * hd, 8))));
    }
    segs.push([-hw, -0.05, 0.12, hw, -0.05, 0.12], [-hw, -0.22, 0.12, hw, -0.22, 0.12]);
    for (const x of [-hw + 0.5, hw - 0.5]) segs.push([x, -0.22, 0.1, x, -0.6, -0.55], [x, -0.6, -0.55, x, -walls, -0.55]);
    // A row of windows with shutters on the front wall, 2.8 m under the eave.
    for (let x = -hw + 1.8; x < hw - 1.6; x += 2.6) {
      const q = rect(x, -2.9, -0.58, 1.0, 1.4);
      wl.push(...poly([...q, q[0]]), [x - 0.55, -2.9, -0.58, x - 0.55, -1.5, -0.58], [x + 1.55, -2.9, -0.58, x + 1.55, -1.5, -0.58]);
      if (rnd() < 0.3) lt.push(...quadTris(q.map(([a, b, c]) => [a, b, c + 0.01])));
    }
    // Dormers: [x, width], on the front slope, low.
    for (const [x, dw] of dormers) {
      const t = 0.2, z = -t * hd, y = t * rh, h = dw * 0.55, ww = dw * 0.3, wh = h * 0.62;
      g.add(dark(as('fabric', tier(1, box(dw, h, 2.6, x, y + h / 2 - 0.1, z - 1.3))), 0x8a8a88));   // the dormer box (red in the photo)
      g.add(as('dark', tier(1, box(dw + 0.5, 0.22, 3.0, x, y + h, z - 1.3))));
      g.add(dark(as('dark', tier(2, box(dw + 0.3, 0.35, 0.4, x, y + h - 0.35, z + 0.1))), 0x4a4a48));   // the shadow under its roof
      if (detail) {   // boarding on the cheeks and front, the flashing round its foot
        for (let u = -dw / 2 + 0.25; u < dw / 2; u += 0.25) wl.push([x + u, y - 0.05, z + 0.02, x + u, y + 0.2, z + 0.02], [x + u, y + 0.25 + wh, z + 0.02, x + u, y + h - 0.4, z + 0.02]);
        for (const sd of [-1, 1]) for (let v = 0.3; v < h - 0.3; v += 0.3) wl.push([x + sd * (dw / 2 + 0.01), y + v, z, x + sd * (dw / 2 + 0.01), y + v, z - 2.6]);
        wl.push([x - dw / 2 - 0.15, y - 0.12, z + 0.08, x + dw / 2 + 0.15, y - 0.12, z + 0.08]);
      }
      for (const s of [-1, 1]) {
        const q = rect(x + s * dw / 4 - ww / 2, y + 0.25, z + 0.02, ww, wh);
        g.add(dark(as('dark', tier(3, mesh(quadTris(q)))), 0x3c3c3c));
        wl.push(...poly([...q, q[0]]));
        if (rnd() < 0.6) lt.push(...quadTris(q.map(([a, b, c]) => [a, b, c + 0.01])));
      }
    }
    if (chimney) g.add(as('plaster', tier(1, box(0.7, 2.2, 0.7, chimney[0], rh * chimney[1] + 0.8, -hd * (1 - chimney[1]) - 0.5))));
    g.add(lines(segs, k < 2 ? 2 : 3), lines(wl, 2));
    const ld = mesh(lt);
    place(g, inView(D, fx, fy), yaw);
    bands[k].push(g);
    const lm = litOf([]);
    lm.geometry = ld.geometry;
    place(lm, inView(D, fx, fy), yaw);
    over[k].push(lm);
  }

  // A fir: a paper fill and scattered jagged strokes, drooping, denser and longer at the edges.
  function fir(k, D, fx, fyTop, h, seed) {
    const r = random(seed), top = inView(D, fx, fyTop), g = new THREE.Group(), segs = [], R = h * 0.2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(R * 0.82, h, 10));
    cone.position.y = -h / 2;
    cone.userData.noEdges = true;
    g.add(dark(as('leaf', tier(2, cone)), k < 2 ? 0x5e605c : 0x8e908c));
    for (let n = 0; n < 900; n++) {
      const t = r() ** 0.8, half = R * t * (0.75 + 0.25 * Math.sin(t * 40 + seed)), y = -t * h;
      const e = r() ** 0.5 * (r() < 0.5 ? -1 : 1), x = e * half, z = R * 0.9 * Math.sqrt(1 - e * e) + 0.05;
      const len = (0.25 + 0.6 * Math.abs(e)) * (0.6 + r()), droop = 0.35 + r() * 0.4;
      segs.push([x, y, z, x + Math.sign(e || 1) * len * (0.4 + 0.6 * Math.abs(e)), y - len * droop, z]);
    }
    segs.push([0, 0, R, 0, 0.5, R]);   // the leader
    g.add(lines(segs, k < 2 ? 0 : 1));
    place(g, top);
    bands[k].push(g);
  }
  // A small broad-leaved tree: round clumps of short curls.
  function tree(k, D, fx, fyTop, h, seed) {
    const r = random(seed), g = new THREE.Group(), segs = [], R = h * 0.35;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(R * 0.85, 10, 8));
    ball.position.y = -R;
    ball.userData.noEdges = true;
    g.add(as('leaf', tier(2, ball)));
    for (let n = 0; n < 260; n++) {
      const a = r() * Math.PI * 2, q = r() ** 0.4, x = Math.cos(a) * R * q, y = -R + Math.sin(a) * R * q * 0.9;
      const l = 0.25 + r() * 0.35, b = a + 1.3;
      segs.push([x, y, R, x + Math.cos(b) * l, y + Math.sin(b) * l * 0.6, R]);
    }
    segs.push([0, -1.6 * R, R, 0, -h, R]);
    g.add(lines(segs, 2));
    place(g, inView(D, fx, fyTop));
    bands[k].push(g);
  }

  // Band 1: the near left house with its two dormers, a corner of a roof on the right, a low
  // garden wall between, so the band is solid along the bottom.
  // A garden wall or a hedge from fx0 to fx1, its top at fyTop, down past the picture's bottom:
  // keeps a near band solid along the bottom.
  function wall(k, D, fx0, fx1, fyTop, seed) {
    const a = inView(D, fx0, fyTop), b = inView(D, fx1, fyTop), g = new THREE.Group(), w = a.distanceTo(b), r = random(seed), segs = [];
    g.add(as('plaster', tier(1, box(w, 30, 1, w / 2, -15, -0.5))));
    for (let n = 0; n < w * 6; n++) { const x = r() * w, y = -r() * 1.4; segs.push([x, y, 0.02, x + 0.15 + r() * 0.2, y - 0.1 - r() * 0.2, 0.02]); }
    g.add(lines(segs, 3));
    place(g, a);
    bands[k].push(g);
  }
  // Band 1: the big near left house, cropped by the left edge, with two big dormers; a big roof
  // cropped by the right edge; a hedge between, so the band is solid along the bottom.
  // Shrey's note: the roof lower (its ridge just above the dormers' tops), detailed at real scale.
  house(0, 58, -0.4, 0.12, { w: 21, dd: 10, pitch: 45, yaw: -16, dormers: [[-3.4, 4.4], [2.2, 4.4]], chimney: [5, 0.6], detail: true });
  house(0, 60, 0.46, -0.02, { w: 18, dd: 14, pitch: 48, yaw: 24, dormers: [[-3, 4.2]] });
  wall(0, 60, -0.4, 0.45, 0.05, 11);
  // Band 2: the right roof behind, a house behind the fir, the big fir in front of the centre roof.
  house(1, 95, 0.4, 0.06, { w: 16, dd: 13, pitch: 46, yaw: 18, dormers: [[-2, 3.6]], chimney: [-3.2, 0.55] });
  house(1, 98, -0.2, 0.2, { w: 13, dd: 11, pitch: 48, yaw: -12 });
  wall(1, 95, -0.45, 0.45, 0.08, 12);
  fir(1, 90, 0.02, 0.44, 19, 3);
  // Band 3: the middle roofs, the dark one in the centre, the second fir, a small tree.
  house(2, 150, -0.05, 0.15, { w: 14, dd: 12, pitch: 46, yaw: -28, chimney: [2, 0.7] });
  house(2, 160, 0.2, 0.15, { w: 15, dd: 12, pitch: 44, yaw: 12, dormers: [[0, 3]], chimney: [-4, 0.6] });
  fir(2, 165, -0.21, 0.42, 13, 9);
  tree(2, 140, 0.13, 0.25, 7, 5);

  // Band 4: the tower, a tall slab after the photo's (shorter, and nearer than real so it rises
  // clear of the old town), floors as lines, a crown, the M.
  {
    const D = 250, top = inView(D, 0.335, 0.49), hgt = top.y - y0 + 10, tw = 15, td = 10, g = new THREE.Group(), segs = [], lt = [];
    const body = hgt - 4.5;
    g.add(as('plaster', tier(1, box(tw, body, td, 0, -hgt + body / 2, -td / 2))));
    g.add(as('concrete', tier(1, box(tw - 2, 4.5, td - 2, 0, -2.25, -td / 2))));
    for (let y = -hgt + 3.2; y < -4.5; y += 3.2) {
      segs.push([-tw / 2, y, 0.02, tw / 2, y, 0.02], [tw / 2 + 0.02, y, 0, tw / 2 + 0.02, y, -td]);
      for (let x = -tw / 2 + 0.6; x < tw / 2 - 1; x += 2.4) if (rnd() < 0.3) lt.push(...quadTris(rect(x, y + 0.9, 0.04, 1.8, 1.4)));
    }
    for (let x = -tw / 2 + 2.4; x < tw / 2; x += 2.4) segs.push([x, -hgt, 0.02, x, -4.5, 0.02]);
    g.add(lines(segs, 3));
    place(g, top, 8);
    bands[3].push(g);
    const lm = litOf(lt);
    place(lm, top, 8);
    over[3].push(lm);
    // The M: a neon tube on the crown, 2.4 m tall (about 25 px on the plane), and its halo at night.
    const mz = -0.95, mh = 2.4, mw = 2.9, M = [[-mw / 2, -3.45], [-mw / 2, -1.05], [0, -2.2], [mw / 2, -1.05], [mw / 2, -3.45]].map(([x, y]) => [x, y, mz]);
    const mg = new LineSegmentsGeometry().setPositions(poly(M).flat());
    const mm = new LineMaterial({ color: NEON, linewidth: 0.6, toneMapped: false });
    const m = new LineSegments2(mg, mm);
    m.userData.plain = true;
    m.userData.onTheme = (dark) => mm.color.set(dark ? NEON : new THREE.Color(NEON).lerp(new THREE.Color(paperHex()), 0.4));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x2 = c.getContext('2d'), grad = x2.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    x2.fillStyle = grad; x2.fillRect(0, 0, 64, 64);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(mh * 2.2, mh * 2.2), new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), color: NEON, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    halo.position.set(0, -2.3, mz + 0.05);
    halo.userData.plain = true;
    halo.userData.onTheme = (dark) => { halo.visible = dark; };
    halo.visible = THEME.dark;
    const mgroup = place(new THREE.Group().add(m, halo), top, 8);
    over[3].push(mgroup);
  }

  // A ridge as a curtain at distance D: its crest(fx) across the band's whole width, down past the
  // picture's bottom. The ink draws its open edges: the crest.
  function ridge(k, D, crest, tone, t = 1) {
    const tris = [];
    for (let x = -1.0; x < 1.0; x += 0.006) {
      const a = inView(D, x, crest(x)), b = inView(D, x + 0.006, crest(x + 0.006)), c = inView(D, x + 0.006, -0.6), d = inView(D, x, -0.6);
      tris.push(...quadTris([d.toArray(), c.toArray(), b.toArray(), a.toArray()]));
    }
    bands[k].push(dark(as('plaster', tier(t, mesh(tris))), tone));
  }
  // Band 5: a strip of the city at the hills' feet, the near and the far hills.
  {
    const g = [];
    for (let n = 0; n < 260; n++) {
      const fx = -0.9 + 1.8 * rnd(), D = 2200 + rnd() * 1600, base = inView(D, fx, 0.33 + rnd() * 0.04), w = 15 + rnd() * 40, h = 8 + rnd() ** 2 * 45;
      g.push(as('plaster', tier(3, box(w, h, w * 0.7, base.x, base.y + h / 2 - 20, base.z))));
    }
    for (const o of g) { o.rotation.y = rnd() * Math.PI; bands[4].push(o); }
  }
  ridge(4, 6000, hillNear, 0x9a9a98, 0);   // tone bands: the near hills darker, the far ones lighter
  ridge(4, 12000, hillFar, 0xbdbdbb, 0);
  // Band 6: the Alps, brought closer and bigger, with snow strokes down from the peaks, and one
  // thin cloud line under the blind's bottom rail.
  ridge(5, 30000, alps, 0xf6f6f4);
  const snow = [], cloud = [], D6 = 29000;
  for (const [px, ph, pw] of PEAKS) {
    for (let n = 0; n < 4; n++) {
      const s = (n % 2 ? 1 : -1) * (0.15 + rnd() * 0.5) * pw, y = alps(px + s) - 0.002, l = 0.006 + rnd() * 0.012;
      snow.push([...inView(D6, px + s, y).toArray(), ...inView(D6, px + s + Math.sign(s) * l * 0.6, y - l).toArray()]);
    }
  }
  for (let x = -0.9; x < 0.9; x += 0.05 + rnd() * 0.1) {
    const l = 0.03 + rnd() * 0.12, y = 0.585 + rnd() * 0.02;
    if (rnd() < 0.55) cloud.push([...inView(D6, x, y).toArray(), ...inView(D6, x + l, y + 0.003).toArray()]);
  }
  bands[5].push(lines(snow, 3), lines(cloud, 3));
  return { bands, over };
}

// Layer k's plane behind the window opening, facing into the room, d behind the wall's outer face.
// Its rect, in metres from the opening's middle (x to the right as seen from the room, which is
// -z; y up), covers what is seen through the frame from About (head-on) to home (0..e right,
// 0..0.82 e down, e = d + the frame's depth) with a quarter e to spare, but never past the wall's ends.
// c: the design point, the camera's axis in the picture.
function rectOf(L, W, H, shell, reveal) {
  // Nor so far left that it shows beside the wall's end from home.
  const d = L.d, e = d + reveal, end = W / 2 + shell.pier + shell.blockT - 0.01;
  const x1 = Math.min(W / 2 + 1.25 * e, end), x0 = Math.max(-W / 2 - 0.25 * e, -end + d);
  return { x0, x1, y0: -H / 2 - 1.05 * e, y1: H / 2 + 0.25 * e, c: [0.5 * e, -0.41 * e] };
}
// Its picture has straight alpha (the copy in draw() divides the render's premultiplied colour by
// its alpha), so it blends like any see-through thing in the room, live and from the PNGs alike.
function windowPlane(f, yc, zc, r, k) {
  const material = new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: k === 5, transparent: k < 5 });
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0), material);
  picture.rotation.y = Math.PI / 2;   // facing into the room (+x)
  picture.position.set(f.xo - LAYERS[k].d, yc + (r.y0 + r.y1) / 2, zc - (r.x0 + r.x1) / 2);
  picture.renderOrder = -1 - k;       // far ones first, all before the glass
  picture.userData.plain = true;
  return picture;
}
const DENSITY = 1400;   // pixels across the window's width, on every layer
const sizeOf = (W, r) => [Math.round(DENSITY * (r.x1 - r.x0) / W), Math.round(DENSITY * (r.y1 - r.y0) / W)];

// Adds the city, as six pictures behind the window opening, to the room's scene.
// 0019: on the public site (PUBLIC, set by publish.py) the window shows the pictures saved from
// ?tune (0050: one per layer and theme) in place of the city itself. Returns { ready } that
// settles once the window is drawn.
export async function addSkyline({ scene, renderer, shell }) {
  const { city: name } = await (await fetch('city.json')).json();
  const f = frame(shell), zc = (f.z0 + f.z1) / 2, yc = (f.yF + f.yT) / 2, W = f.z1 - f.z0, H = f.yT - f.yF;
  const rects = LAYERS.map((L) => rectOf(L, W, H, shell, f.xf0 - f.xo)), planes = rects.map((r, k) => windowPlane(f, yc, zc, r, k)), root = group(...planes);
  scene.add(root);
  if (PUBLIC) {
    const meta = await (await fetch(`city/${name}.json`)).json();
    const load = (url) => new THREE.TextureLoader().loadAsync(url).then((t) => {
      // sRGB, straight alpha, no mipmaps, so they read sharp at a small size.
      Object.assign(t, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: false, minFilter: THREE.LinearFilter });
      return t;
    });
    // Only the current theme's six are loaded; a switch loads the other six and lets the old go.
    let shown = null;
    const show = async () => {
      const mode = THEME.dark ? 'night' : 'day';
      if (shown === mode) return;
      shown = mode;
      const maps = await Promise.all(LAYERS.map((L, k) => load(`city/${name}-${k + 1}-${mode}.png`)));
      if (shown !== mode) return maps.forEach((t) => t.dispose());   // switched again meanwhile
      planes.forEach((p, k) => { p.material.map?.dispose(); p.material.map = maps[k]; p.material.needsUpdate = true; });
    };
    root.userData.onTheme = show;
    return { root, credit: meta.source, name, ready: show() };
  }
  // Someone standing 1.74 m back from the window, eyes at the window's middle (1.6 m): the
  // frustum passes exactly through the opening, so the picture fits it as a window would.
  const eye = new THREE.Vector3(f.xo + BACK, yc, zc);
  const made = await city(name, eye, zc);
  const cityScene = new THREE.Scene();
  cityScene.add(new THREE.AmbientLight(0xffffff, Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.95 * Math.PI);
  sun.position.set(-1, 0.58, 0.5);   // the room's sun direction
  cityScene.add(sun, ...made.lights);
  const camera = new THREE.PerspectiveCamera(50, W / H, 1, 8000);
  // Where the eye stands in the city and how it looks: VIEW, as saved in bench/skyline.json
  // (the site's ?tune panel saves it). The city stays put; only this camera moves.
  // 0050: the scenery is placed from the saved view, so after a tune, reload to see it re-placed.
  const view = { ...VIEW, height: made.eyeHeight, ...(await fetch('bench/skyline.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))).settings };
  const aim = (v) => {
    const rad = THREE.MathUtils.degToRad, t = rad(v.turn), l = rad(v.look);
    camera.position.set(...made.P(v.forward, v.side, v.height));
    camera.lookAt(camera.position.clone().add(new THREE.Vector3(-Math.cos(t) * Math.cos(l), Math.sin(l), -Math.sin(t) * Math.cos(l))));
  };
  aim(view);
  const { bands, over } = scenery(camera, BACK * view.zoom, W, H, made.y0);
  bands[3].push(made.root);
  over[3].push(made.litMesh);
  // Each band inked on its own; its lines thin and fade with distance (L.w), and keep today's
  // width on the plane: 0019's LINES_AS makes a line's width a share of the picture's width.
  const layers = LAYERS.map((L, k) => {
    const fills = group(...bands[k]), ink = makeInk(new THREE.Vector3(1, 0, 0));
    ink.lineify(fills);
    fills.traverse((o) => { if (o.userData.tone0) o.userData.light = o.userData.tone0; });
    const r = rects[k], inked = ink.drawLines(), size = sizeOf(W, r), PW = r.x1 - r.x0;
    for (const l of inked.children) l.material.linewidth *= LINE * L.w * W / PW;
    for (const l of inked.children) l.userData.c0 = l.material.color.clone();   // the ink's own colour, before any fade
    const top = new THREE.Group();
    if (over[k].length) top.add(...over[k]);
    for (const o of over[k]) o.traverse((m) => { if (m.material?.isLineMaterial) m.material.linewidth *= W / PW; });
    const all = group(fills, inked, top);
    cityScene.add(all);
    const target = new THREE.WebGLRenderTarget(...size);
    target.texture.colorSpace = THREE.SRGBColorSpace;
    // The fog: paper over the band's lower part, its top edge following the band's skyline.
    let fog = null;
    // In window fractions from the design point, as scenery() places things.
    const fx0 = (r.x0 - r.c[0]) / W, fx1 = (r.x1 - r.c[0]) / W, fy0 = (r.y0 - r.c[1]) / H, fy1 = (r.y1 - r.c[1]) / H;
    const fogCam = new THREE.OrthographicCamera(fx0, fx1, fy1, fy0, -1, 1);
    if (L.fog) {
      const [a, topAt, ramp] = L.fog, pos = [], col = [];
      for (let x = fx0 - 0.01; x < fx1; x += 0.01) {
        const col4 = (y0, y1, a0, a1) => { pos.push(x, y0, 0, x + 0.01, y0, 0, x + 0.01, y1, 0, x, y0, 0, x + 0.01, y1, 0, x, y1, 0); col.push(1, 1, 1, a0, 1, 1, 1, a0, 1, 1, 1, a1, 1, 1, 1, a0, 1, 1, 1, a1, 1, 1, 1, a1); };
        if (!topAt) { col4(fy0, fy1, a, a); continue; }
        const t = (u) => topAt(u) - 0.5, t0 = Math.min(t(x), t(x + 0.01));
        col4(fy0, t0 - ramp, a, a);
        col4(t0 - ramp, t0, a, 0);
      }
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      fog = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    }
    planes[k].material.map = target.texture;
    planes[k].material.needsUpdate = true;   // the room may have drawn it once already, without a map
    return { L, k, all, fills, inked, top, target, size, fog, fogScene: fog && new THREE.Scene().add(fog), fogCam };
  });
  // The copy from the multisampled render into the layer's picture: premultiplied (the render
  // blends in linear light over a clear of 0) to straight alpha.
  const copyMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: null } }, transparent: true, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; void main() { vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);
#include <colorspace_fragment>
}`,
  });
  const copyScene = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat)), copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  // 0019: three's thick lines take their pixel size from the page's canvas, not from the picture
  // they are drawn into. They are always drawn as on first load (the canvas default, 300 x 150).
  const LINES_AS = new THREE.Vector4(0, 0, 300, 150);
  // One multisampled scratch target per layer, made once (draw() runs on every day or night switch).
  const scratches = layers.map((y) => {
    const s = new THREE.WebGLRenderTarget(...y.size, { samples: 4 });
    s.texture.colorSpace = THREE.SRGBColorSpace;
    return s;
  });
  const draw = () => {
    const F = BACK * view.zoom;
    applyTheme(cityScene, null);   // the pictures follow day and night like the room
    const paper = new THREE.Color(paperHex());
    const was = renderer.getViewport(new THREE.Vector4()), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    renderer.setViewport(LINES_AS);
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    for (const y of layers) {
      const { L, k } = y;
      for (const o of layers) o.all.visible = o === y;
      sun.intensity = THEME.dark ? 0 : 0.95 * Math.PI * (k < 2 ? 0.3 : 1);   // the near roofs mostly in shade: dark against the bright distance
      for (const l of y.inked.children) l.material.color.copy(l.userData.c0).lerp(paper, (1 - L.w) * 0.3);   // from the stored colour, so a redraw never fades it twice
      // The frustum through this layer's rect, the design point on the axis (asymmetric).
      const { x0, x1, y0, y1, c } = rects[k], n = L.near ?? 1, s = n / F;
      camera.near = n;
      camera.far = L.far;
      camera.projectionMatrix.makePerspective((x0 - c[0]) * s, (x1 - c[0]) * s, (y1 - c[1]) * s, (y0 - c[1]) * s, n, L.far);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      const scratch = scratches[layers.indexOf(y)];
      renderer.setRenderTarget(scratch);
      renderer.clear();
      cityScene.background = k === 5 ? paper : null;   // the farthest is opaque: the sky
      y.top.visible = false;
      renderer.render(cityScene, camera);
      if (y.fog) { y.fog.material.color.copy(paper); renderer.render(y.fogScene, y.fogCam); }
      // Then the lit windows and the M, over the fog.
      cityScene.background = null;
      y.fills.visible = y.inked.visible = false;
      y.top.visible = true;
      renderer.render(cityScene, camera);
      y.fills.visible = y.inked.visible = true;
      copyMat.uniforms.map.value = scratch.texture;
      renderer.setRenderTarget(y.target);
      renderer.clear();
      renderer.render(copyScene, copyCam);
    }
    for (const o of layers) o.all.visible = true;
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    renderer.autoClear = auto;
    renderer.setViewport(was);
  };
  root.userData.onTheme = draw;
  if (/[?&]debug(&|$)/.test(location.search)) window.__skyPlanes = planes;   // debug only: the checks tint a layer
  draw();
  // 0019: the window's pictures by day and at night, as PNG files, for the public site.
  // 0050: one per layer: { '1-day': blob, ... }, straight alpha as drawn (layer 6 opaque).
  async function pictures() {
    const out = {}, was = THEME.dark;
    for (const dark of [false, true]) {
      THEME.dark = dark;
      draw();
      for (const { k, target } of layers) {
        const { width: w, height: h } = target, px = new Uint8Array(w * h * 4);
        renderer.readRenderTargetPixels(target, 0, 0, w, h, px);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const img = c.getContext('2d').createImageData(w, h);
        for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);   // rows run bottom up in WebGL
        const d = img.data;
        if (k === 5) for (let i = 3; i < d.length; i += 4) d[i] = 255;   // the sky: opaque
        c.getContext('2d').putImageData(img, 0, 0);
        out[`${k + 1}-${dark ? 'night' : 'day'}`] = await new Promise((res) => c.toBlob(res, 'image/png'));
      }
    }
    THEME.dark = was;
    draw();
    return out;
  }
  return { root, credit: made.credit, name, view, ready: Promise.resolve(), pictures, set(v) { Object.assign(view, v); aim(view); draw(); } };
}
