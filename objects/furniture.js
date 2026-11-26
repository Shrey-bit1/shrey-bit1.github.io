// 0008: the furniture and plants as bench objects. Moved from index.html, where they were
// drawn in place, and given sliders for their main sizes and shape.
// 0009: rebuilt from your notes and the photos in Desk input/References: the desk chair's
// one-piece shell, the POÄNG's flat bent birch frame, real pots (a wall, soil below the
// rim), peace lily leaves of every age, the dracaena's wavy trunks and filled leaves, and the
// money plant's three pots with vines that have thickness.
//
// Each entry has `params` (the bench's sliders, with x, z and turn first) and
// `build(s, ctx)`, which makes the object in its own frame: metres, y up, standing on
// y = 0 at its origin. objects/index.js places it at (x, y, z) and turns it. `ctx.shell`
// and `ctx.shelf` hold the room shell's and the shelf's settings.
//
// Every part sits on a named layer, so the bench writes it to Rhino one layer per part.
// Boxes, cylinders, pots (solids of revolution), spheres and the POÄNG's frames (extrusions)
// go as NURBS; tubes, leaves, the chair shell and the cushions go as meshes (rhino3dm.js
// cannot sweep or loft).
import * as THREE from 'three';
import { as, at, box, span, cylinder, group, tier, hot, lines, poly, circle, ring, curve, V, Y,
  random, shadowTube, juteWeave, texture } from '../lib/draw.js';
import { readObj } from '../lib/models.js';
import * as shell from './room-shell.js';

const on = (layer, o) => (o.userData.layer = layer, o);
const P = (key, label, value, min, max, step, unit) => ({ key, label, value, min, max, step, unit });
const place = (x, z, rot = 0, y = null) => [
  P('x', 'Position x (out from the window wall)', x, -1, 2.2, 0.005),
  P('z', 'Position z (along the window wall)', z, -0.6, 2.4, 0.005),
  P('rot', 'Turn', rot, -180, 180, 1, '°'),
  ...(y === null ? [] : [P('y', 'Height it stands at', y, 0, 2.5, 0.005)]),
];
const lerp = THREE.MathUtils.lerp, rad = THREE.MathUtils.degToRad;
const vec = (a) => (a.isVector3 ? a.clone() : V(a));
const tube = (pts, r, n = 6) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(p))), pts.length * 2, r, n));

// Boxes a plant keeps out of, so no leaf passes through glass, a monitor or a wall. They are
// given in the room's frame and moved into the plant's.
// ponytail: only moved, not turned: with the plant turned, the boxes no longer line up.
const Box = (x0, y0, z0, x1, y1, z1) => new THREE.Box3(V([x0, y0, z0]), V([x1, y1, z1]));
const toLocal = (boxes, s) => boxes.map((b) => b.clone().translate(V([-s.x, -(s.y ?? 0), -s.z])));
const clear = (mesh, avoid) => {
  mesh.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(mesh, true);
  return !avoid.some((a) => a.intersectsBox(b));
};

// ---- Leaves ----------------------------------------------------------------------------------

// A leaf as a grid of quads, `rows` along it and `cols` across, in its own frame: the stalk
// joins at the origin, the tip is along +y, the face looks along +z. `width(t)` is the half
// width at t (0 at the stalk, 1 at the tip), as a share of the length. 0009 (pothos note 8):
// `fold` lifts both halves into a V along the midrib (radians) and `bend` lets the tip fall
// back behind the face, as a share of the length. `notch` pulls the base's edges below the
// stalk, for a heart. The midrib and `veins` pairs of side veins are drawn on it.
function blade(len, width, { fold = 0.15, bend = 0.2, notch = 0, veins = 0, rows = 10, cols = 4 } = {}) {
  const pos = [], index = [], k = (i, j) => i * (cols + 1) + j;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, w = width(t) * len;
    for (let j = 0; j <= cols; j++) {
      const u = j / cols * 2 - 1, x = u * w;
      pos.push(x, t * len - notch * len * Math.abs(u) * (1 - t) ** 2, Math.abs(x) * Math.tan(fold) - bend * len * t * t);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) index.push(k(i, j), k(i, j + 1), k(i + 1, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j));
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  const mesh = tier(3, new THREE.Mesh(geo));
  mesh.userData.sheet = true;
  mesh.userData.nurbs = { type: 'grid', u: cols + 1 };   // 0013: a NURBS surface in Rhino
  const at = (i, j) => [pos[k(i, j) * 3], pos[k(i, j) * 3 + 1], pos[k(i, j) * 3 + 2] + 0.0006];
  const c = cols / 2, segs = [];
  for (let i = 0; i < rows - 1; i++) segs.push([...at(i, c), ...at(i + 1, c)]);   // midrib, short of the tip
  for (let v = 1; v <= veins; v++) {
    const i = Math.round(v * rows / (veins + 1.6));
    for (const j of [1, cols - 1]) segs.push(...poly([at(i, c), at(i + 1, (j + c) / 2), at(Math.min(i + 3, rows - 1), j)]));
  }
  return mesh.add(lines(segs)), mesh;
}
// Places a leaf: its stalk end at p, its tip along `along`, its face towards `face`.
function orient(mesh, p, along, face) {
  const y = vec(along).normalize();
  let z = vec(face).projectOnPlane(y);
  if (z.lengthSq() < 1e-6) z = V([0, 1, 0.3]).projectOnPlane(y);
  z.normalize();
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
  mesh.position.set(...p);
  return mesh;
}
const LILY = (t) => 0.2 * Math.sin(Math.PI * t ** 0.65) ** 0.7;                  // a rounded base, a pointed tip
const HEART = (t) => 0.37 * Math.sin(Math.PI * (0.16 + 0.84 * t) ** 1.15) ** 0.8;  // the pothos

// A peace lily (Spathiphyllum), from IMG_8472-8476 (0009 desk-plant note 1): leaves of
// every age come out of the soil. The young ones are small and stand up in the middle; the
// old ones are large, lean out and droop at the tip, some below the rim. `height` is how high
// the stalks rise, `spread` how far the oldest reach out, `leafLen` a grown blade. A leaf that
// would hit anything in `avoid` is drawn again elsewhere.
// 0010: the stalks are tubes `stemR` thick (a little thinner on young leaves), and `sprouts` young
// leaves come straight up out of the soil at the base: short stalks, small blades still
// half rolled, so the leaf sizes run from a few centimetres to a grown leaf.
function lily({ height, spread, leafLen, n, seed, avoid = [], stemR = 0.0025, sprouts = 0 }) {
  const rnd = random(seed), parts = [];
  const stem = (pts, r) => [on('Stems', tier(3, tube(pts, r, 6)))];
  for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) {
    const age = n > 1 ? i / (n - 1) : 1;   // one leaf of each age, young to old
    const a = tries * 2.4 + rnd() * 0.8, out = V([Math.cos(a), 0, Math.sin(a)]);
    const reach = spread * (0.2 + 0.8 * age) * (0.8 + rnd() * 0.4), rise = height * (0.45 + rnd() * 0.55) * (1 - 0.25 * age);
    const base = out.clone().multiplyScalar(0.012);
    const tip = base.clone().addScaledVector(out, reach).add(V([0, rise, 0]));
    const stalk = curve([base.toArray(), base.clone().addScaledVector(out, reach * 0.2).add(V([0, rise * 0.65, 0])).toArray(), tip.toArray()], 10);
    const e = rad(72 - 85 * age + (rnd() - 0.5) * 30);   // the blade's slope: up when young, down when old
    const along = out.clone().multiplyScalar(Math.cos(e)).add(V([0, Math.sin(e), 0]));
    const face = out.clone().multiplyScalar(-Math.sin(e)).add(V([0, Math.cos(e), 0])).applyAxisAngle(along, (rnd() - 0.5) * 0.8);
    const len = leafLen * (0.6 + 0.5 * age) * (0.85 + rnd() * 0.3), wk = 0.9 + rnd() * 0.25;
    const leaf = orient(blade(len, (t) => LILY(t) * wk, { fold: 0.18, bend: 0.08 + 0.3 * age }), tip.toArray(), along, face);
    if (!clear(leaf, avoid)) continue;
    parts.push(...stem(stalk, stemR * (0.8 + 0.3 * age)), on('Leaves', leaf));
    i++;
  }
  // The new leaves at the base: 20-45% of a grown blade, on stalks 20-80 mm out of the soil.
  for (let i = 0, tries = 0; i < sprouts && tries < sprouts * 40; tries++) {
    const a = tries * 2.4 + 1.2 + rnd() * 0.8, out = V([Math.cos(a), 0, Math.sin(a)]);
    const base = out.clone().multiplyScalar(0.006 + rnd() * 0.014), rise = 0.02 + rnd() * 0.06;
    const tip = base.clone().addScaledVector(out, 0.004 + rnd() * 0.01).add(V([0, rise, 0]));
    const stalk = curve([base.toArray(), base.clone().lerp(tip, 0.5).add(V([0, 0.002, 0])).toArray(), tip.toArray()], 6);
    const e = rad(70 + rnd() * 18), along = out.clone().multiplyScalar(Math.cos(e)).add(V([0, Math.sin(e), 0]));
    const face = out.clone().multiplyScalar(-Math.sin(e)).add(V([0, Math.cos(e), 0])).applyAxisAngle(along, rnd() * 6.28);
    const len = leafLen * (0.2 + rnd() * 0.25);
    const leaf = orient(blade(len, (t) => LILY(t) * 0.7, { fold: 0.7 + rnd() * 0.3, bend: 0.03, rows: 8, cols: 4 }), tip.toArray(), along, face);
    if (!clear(leaf, avoid)) continue;
    parts.push(...stem(stalk, stemR * 0.6), on('Leaves', leaf));
    i++;
  }
  return as('leaf', group(...parts));
}

// ---- Pots ------------------------------------------------------------------------------------

// A pot turned from its profile [[r, y], ...]: from the axis at the foot, out and up the
// outside, over the rim and down the inside to the axis on its floor. One NURBS solid of
// revolution in Rhino.
function turned(profile, mat, layer = 'Pot') {
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40));
  mesh.userData.nurbs = { type: 'rev', profile };
  return as(mat, on(layer, tier(2, mesh)));
}
// Soil at height y, filling the pot to radius r.
const soil = (r, y) => as('soil', on('Soil', tier(3, cylinder(r, r, 0.004, 0, y - 0.002, 0, 40))));
// A plain tapered pot: rim radius r, foot f, height h, wall thickness.
const plainPot = (r, f, h, wall) => [[0, 0], [f, 0], [r, h], [r - wall, h], [f - wall, wall], [0, wall]];
// Where the inside of a plain pot is at height y.
const innerAt = (r, f, h, wall, y) => f - wall + (r - f) * (y - wall) / (h - wall);
// 0009 desk-plant note 2: a terracotta flowerpot as in IMG_8476, with a collar the top 28%
// of the height, standing 8 mm proud of the body.
const flowerpot = (r, f, h, wall) => {
  const c = h * 0.28, b = r - 0.008;
  return [[0, 0], [f, 0], [b, h - c], [r, h - c + 0.004], [r, h], [r - wall, h], [f - wall + 0.002, wall], [0, wall]];
};
// 0009 dracaena note 7: the dracaena's pot (IMG_8460, 8461): nearly straight, a rounded foot.
const roundPot = (r, f, h, wall, fillet = 0.035) => [[0, 0],
  ...Array.from({ length: 6 }, (_, k) => { const q = k / 5 * Math.PI / 2; return [f - fillet + fillet * Math.sin(q), fillet - fillet * Math.cos(q)]; }),
  [r, h], [r - wall, h], [f - wall, fillet], [f - fillet, wall], [0, wall]];
// Clay pebbles on the soil (IMG_8461): small rings, about one per 13 mm square.
function pebbles(r, y, seed) {
  const rnd = random(seed), segs = [];
  for (let i = 0; i < r * r * Math.PI / 0.00017; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * (r - 0.007), x = Math.cos(a) * d, z = Math.sin(a) * d;
    segs.push(...circle(0.004 + rnd() * 0.002, 8, (p, q) => [x + p, y + 0.003, z + q]));
  }
  return texture('pebbles', lines(segs));
}

// The desk plant: the terracotta pot, soil `drop` below its rim, and the lily in it.
const deskPlant = (s, avoid, seed) => {
  const r = s.potR, f = r * s.taper, h = s.potH, wall = 0.007, y = h - 0.05, sit = s.saucer ? 0.012 : 0;   // note 3: soil 50 mm down
  return group(
    ...(s.saucer ? [as('terracotta', on('Saucer', tier(2, cylinder(s.saucer, s.saucer - 0.01, 0.012, 0, 0.006, 0))))] : []),
    at(group(turned(flowerpot(r, f, h, wall), 'terracotta'), soil(innerAt(r, f, h, wall, y), y),
      at(lily({ height: s.height, spread: s.spread, leafLen: s.leafLen, n: s.leaves, seed, sprouts: s.sprouts, stemR: s.stemR,
        avoid: avoid.map((b) => b.clone().translate(V([0, -sit - y, 0]))) }), 0, y, 0)), 0, sit, 0),
  );
};
const plantParams = (plant) => [
  P('height', 'How high the stalks rise above the soil', plant[0], 0.05, 0.8, 0.005),
  P('spread', 'How far the oldest stalks reach out', plant[1], 0.03, 0.4, 0.005),
  P('leafLen', 'Leaf length, grown leaves (young ones are smaller)', plant[2], 0.04, 0.4, 0.005),
  P('leaves', 'Number of leaves', plant[3], 3, 50, 1),
  // 0010
  P('sprouts', 'Young leaves sprouting at the base', plant[4], 0, 12, 1),
  P('stemR', 'Stalk thickness (radius, grown leaves)', plant[5], 0.001, 0.006, 0.0005),
];

// ---- The dracaena ----------------------------------------------------------------------------

// A dracaena leaf: a long thin strap that rises from the trunk and droops at the end, with
// a shallow channel along its middle. 0009 note 5: a filled surface, no longer bare lines.
function strap(base, dir, len, width, droop) {
  const d = V(dir).normalize(), s = d.clone().cross(Y);
  if (s.lengthSq() < 1e-6) s.set(1, 0, 0);
  s.normalize();
  const up = s.clone().cross(d).normalize(), pos = [], index = [], mid = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, w = width / 2 * Math.min(1, t * 6) * (1 - t) ** 0.6;
    const p = V(base).addScaledVector(d, len * t).add(V([0, -droop * len * t * t, 0]));
    mid.push(p.toArray());
    pos.push(...p.clone().addScaledVector(s, w).toArray(), ...p.clone().addScaledVector(up, -w * 0.25).toArray(), ...p.clone().addScaledVector(s, -w).toArray());
  }
  for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) {
    const a = i * 3 + j;
    index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  const mesh = on('Leaves', tier(3, new THREE.Mesh(geo)));
  mesh.userData.sheet = true;
  mesh.userData.nurbs = { type: 'grid', u: 3 };
  return mesh;
}

// The tall dracaena by the far pier, from IMG_8460-8463. 0009 notes 6 and 8: its trunks are
// thin and wavy, bending several times on the way up (two in the photos; a third with the
// slider), and the leaves of each crown leave the top 140 mm of the trunk one above the next
// in a spiral: the lowest, oldest ones droop, the top ones point up. Its leaves stay off the
// window wall and the side wall. Origin: the middle of the pot's foot.
function dracaena(s, ctx) {
  const rnd = random(53), parts = [], F = shell.frame(ctx.shell);
  const keep = toLocal([Box(shell.X_IN + 0.03, 0, -0.4, 3, 3, F.zE - 0.08)], s)[0];
  const r = s.potR, f = r * s.taper, h = s.potH, top = h - 0.04, scars = [];
  parts.push(turned(roundPot(r, f, h, 0.01), 'ceramic'),
    on('Pot', lines(ring(r - 0.022, 0, h - 0.012, 0))),   // the rim of the plastic pot inside
    soil(r - 0.024, top), pebbles(r - 0.024, top, 7));
  // Where each crown tops out, as drawn since 0005; the heights are sliders.
  const crowns = [[0.1, s.c1, -0.1], [0.2, s.c2, -0.24], [0.18, s.c3, 0.08]].slice(0, Math.round(s.trunks));
  crowns.forEach(([cx, cy, cz], k) => {
    const start = V([cx * 0.12, top - 0.02, cz * 0.12]), end = V([cx, cy - 0.14, cz]);
    const side = V([start.z - end.z, 0, end.x - start.x]).normalize(), out = V([end.x - start.x, 0, end.z - start.z]).normalize();
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, env = Math.sin(t * Math.PI);
      pts.push(start.clone().lerp(end, t).addScaledVector(side, Math.sin(t * Math.PI * (3 + k) + k * 1.3) * 0.045 * env).addScaledVector(out, 0.05 * env).toArray());
    }
    pts.push([cx, cy, cz]);
    parts.push(on('Trunks', tier(2, tube(curve(pts, 40), s.trunkR, 12))));
    // Leaf scars: a ring round the trunk every 45 mm or so.
    const path = new THREE.CatmullRomCurve3(pts.map((p) => V(p)));
    for (let t = 0.03; t < 0.97; t += 0.045 / path.getLength() * (0.6 + rnd() * 0.8)) {
      const p = path.getPointAt(t), d = path.getTangentAt(t), u = d.clone().cross(Y).normalize(), w = d.clone().cross(u);
      scars.push(...circle(s.trunkR * 1.06, 10, (a, b) => p.clone().addScaledVector(u, a).addScaledVector(w, b).toArray()));
    }
    for (let i = 0; i < s.leaves; i++) {
      const hf = i / s.leaves, at = [cx, cy - 0.14 * (1 - hf), cz];   // up the top of the trunk
      const a = i * 2.4 + k, e = rad(-50 + 125 * hf + (rnd() - 0.5) * 30);
      let dir = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
      const len = s.leafLen * (0.73 + rnd() * 0.54);
      if (!keep.containsPoint(V(at).addScaledVector(V(dir).normalize(), len))) dir = [-dir[0], dir[1], -dir[2]];   // back from the glass and the wall
      parts.push(strap(at, dir, len, s.leafW, 0.2 + 0.4 * (1 - hf) + rnd() * 0.2));
    }
  });
  return as('leaf', group(...parts, on('Trunks', texture('bark', lines(scars)))));
}

// ---- The money plant (pothos) ----------------------------------------------------------------

// One vine through control points `pts`, in the pot's frame. 0009 pothos notes 4, 5, 8 and
// 11: the vine is a tube 4.4 mm thick; a node every 1/density metres carries a leaf on a
// curved stalk that ends exactly where the leaf starts; the leaves bend and fold. Leaves
// face away from the cabinet where the vine hangs and up where it lies on top, and get
// smaller towards the end.
function vine(pts, hang, seed, avoid, s) {
  const rnd = random(seed), path = curve(pts, pts.length * 12);
  const parts = [on('Stems', tier(3, tube(path, 0.0022)))], up = V([0, 1, 0]);
  let length = 0;
  for (let i = 1; i < path.length; i++) length += V(path[i]).distanceTo(V(path[i - 1]));
  for (let i = 1, d = 0, run = 0, n = 0; i < path.length - 1; i++) {
    const step = V(path[i]).distanceTo(V(path[i - 1]));
    d += step; run += step;
    if (run < (1 / s.density) * (0.8 + rnd() * 0.4) || d < 0.03) continue;
    run = 0;
    const p = V(path[i]), along = V(path[i + 1]).sub(p).normalize(), lying = p.y > -0.004 || p.y < s.floor + 0.03;
    const face = lying ? up : V(hang);
    const side = face.clone().cross(along);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize().multiplyScalar(n++ % 2 ? 1 : -1);
    // 0014 note 12: each leaf a random size, and smaller towards the vine's end: about 100 mm
    // near the pot, `tipK` of that at the end, each up to `leafVar` bigger or smaller.
    const len = s.leafK * 0.0975 * lerp(1, s.tipK, d / length) * (1 + (rnd() - 0.5) * 2 * s.leafVar);
    const end = p.clone().addScaledVector(side, 0.018 + rnd() * 0.012).addScaledVector(face, 0.02);
    const mid = p.clone().addScaledVector(side, 0.004).addScaledVector(face, 0.016).add(V([0, 0.006, 0]));
    // Each leaf turns its own way: a hanging one points its tip down, out and to its side by
    // different amounts, and rolls a little about its length.
    const tip = lying ? along.clone().multiplyScalar(0.3 + rnd() * 0.5).addScaledVector(side, 0.8)
      : side.clone().multiplyScalar(0.25 + rnd() * 0.6).addScaledVector(face, 0.1 + rnd() * 0.5).add(V([0, -(0.5 + rnd() * 0.7), 0]));
    const look = face.clone().add(V([0, lying ? 0 : 0.4, 0])).applyAxisAngle(tip.clone().normalize(), (rnd() - 0.5) * 1.2);
    // Lying leaves barely bend; hanging ones curl their tips out, away from the cabinet.
    const leaf = orient(blade(len, HEART, { fold: 0.2, bend: lying ? 0.04 : -(0.1 + rnd() * 0.2), notch: 0.12, veins: 3, cols: 6, rows: 8 }),
      end.toArray(), tip, look);
    if (!clear(leaf, avoid)) continue;
    parts.push(on('Leaves', leaf), on('Stems', lines(poly(curve([p.toArray(), mid.toArray(), end.toArray()], 6)))));
  }
  return group(...parts);
}

// The money plant, from IMG_8439, 8440 and 8472. 0009 pothos notes 1, 2, 3, 6 and 9: three
// pots, the other two smaller than the first, soil below the rims, and vines that leave the
// soil, go over the rim clear of it and hang down the front and right side, crossing each
// other. 0045: it stands in a row on the right half of the shelf top (the tall cabinet is
// gone), its vines shorter, hanging at the right end so the prints on the middle shelf show.
// Origin: the middle of the first pot's foot, on the shelf top.
function pothos(s, ctx) {
  const c = ctx.shelf;   // ponytail: the shelf's turn is ignored; it stands square to the room
  const x0 = c.x - s.x, x1 = c.x + c.W - s.x, z0 = c.z - s.z, z1 = c.z + c.D - s.z, H = c.H;
  const clampX = (x, r) => Math.min(Math.max(x, x0 + r + 0.01), x1 - r - 0.01), clampZ = (z, r) => Math.min(Math.max(z, z0 + r + 0.01), z1 - r - 0.01);
  const pots = [[0.03, 0, 1], [-0.13, 0.02, s.pot2], [-0.25, -0.01, s.pot3]].map(([x, z, k]) => {
    const r = s.potR * k;
    return { x: clampX(x, r), z: clampZ(z, r), r, h: s.potH * k };
  });
  const floor = -s.y + 0.012, opts = { ...s, floor };   // the floor, in this frame
  const avoid = [
    new THREE.Box3(V([x0, -H, z0]), V([x1, 0, z1])),                                             // the shelf
    ...toLocal([Box(-2, 0, -2, 4, 3, shell.Z_IN), Box(-1, -1, -2, 4, 0.004, 3), Box(0.4, 0, -0.5, 0.75, 0.75, 0.45), Box(0.7, 0.88, -0.6, 2.1, 1.9, -0.45)], s),   // wall, floor, desk end, tackboard
    ...pots.map((p) => new THREE.Box3(V([p.x - p.r, 0, p.z - p.r]), V([p.x + p.r, p.h + 0.002, p.z + p.r]))),
  ];
  const drop = (y) => Math.max(H - (H - y) * s.reach, 0.03) - s.y;   // a room height, scaled by `reach`, as a height in this frame
  const parts = [], rnd = random(61);
  pots.forEach((p) => parts.push(at(group(turned(plainPot(p.r, p.r * s.taper, p.h, 0.005), 'ceramic', 'Pots'),
    soil(innerAt(p.r, p.r * s.taper, p.h, 0.005, p.h - 0.015), p.h - 0.015)), p.x, 0, p.z)));   // note 2: soil 15 mm down
  // A vine from pot k to the edge point (ex, ez), out along `hang`, down to room height yEnd.
  const go = (k, ex, ez, hang, yEnd, seed) => {
    const p = pots[k], dir = V([ex - p.x, 0, ez - p.z]).normalize(), O = V([p.x, 0, p.z]);
    const pt = (r, y) => O.clone().addScaledVector(dir, r).add(V([0, y, 0])).toArray();
    const sideways = V(hang).cross(Y).normalize(), y = drop(yEnd), sway = (rnd() < 0.5 ? -1 : 1) * (0.03 + rnd() * 0.05);
    // Note 3: up out of the soil, over the rim 7 mm clear of it, down its outside to the top.
    const e = V([ex, 0, ez]), toEdge = e.distanceTo(O), pts = [pt(p.r * 0.3, p.h - 0.015), pt(p.r * 0.75, p.h + 0.014), pt(p.r + 0.008, p.h + 0.007), pt(p.r + 0.022, p.h * 0.4)];
    if (toEdge - 0.035 > p.r + 0.03) pts.push(pt(Math.min(p.r + 0.06, toEdge - 0.035), 0.004));
    pts.push(e.clone().addScaledVector(V(hang), -0.03).add(V([0, 0.004, 0])).toArray(), e.clone().addScaledVector(V(hang), 0.006).add(V([0, 0.002, 0])).toArray(),
      e.clone().addScaledVector(V(hang), 0.016).add(V([0, -0.035, 0])).toArray());
    const fall = -0.035 - y;
    for (let i = 1, n = Math.max(2, Math.round(fall / 0.25)); i <= n; i++) {
      const t = i / n;
      pts.push(e.clone().addScaledVector(V(hang), 0.016 + 0.012 * Math.sin(t * 5 + seed)).addScaledVector(sideways, sway * Math.sin(t * Math.PI * (1.2 + (seed % 3) * 0.4) + seed)).add(V([0, -0.035 - fall * t, 0])).toArray());
    }
    if (y + s.y < 0.06) {   // it reaches the floor: it lies there and runs on a little
      const last = V(pts.at(-1));
      pts.push(last.clone().addScaledVector(V(hang), 0.1).setY(floor).toArray(), last.clone().addScaledVector(V(hang), 0.22).addScaledVector(sideways, 0.06).setY(floor).toArray());
    }
    parts.push(vine(pts, hang, 31 + seed, avoid, opts));
  };
  // Down the front, at the right end only: [share along the width, room height it hangs to, pot].
  [[0.82, 0.42, 1], [0.9, 0.3, 0], [0.97, 0.55, 0]]
    .slice(0, s.front).forEach(([u, y, k], i) => go(k, lerp(x0, x1, u), z1, [0, 0, 1], y, i));
  // Down the right side: [share along the depth, from the back].
  [[0.2, 0.35, 0], [0.55, 0.02, 0], [0.85, 0.5, 1]].slice(0, s.side).forEach(([u, y, k], i) => go(k, x1, lerp(z0, z1, u), [1, 0, 0], y, 10 + i));
  // One along the top towards the wall.
  const back = pots[0], dir = V([-0.5, 0, z0 + 0.03 - back.z]).normalize();
  parts.push(vine([[back.x, back.h - 0.015, back.z], [back.x + dir.x * back.r * 0.8, back.h + 0.014, back.z + dir.z * back.r * 0.8],
    [back.x + dir.x * (back.r + 0.008), back.h + 0.007, back.z + dir.z * (back.r + 0.008)], [back.x + dir.x * (back.r + 0.03), 0.02, back.z + dir.z * (back.r + 0.03)],
    [back.x - 0.1, 0.004, z0 + 0.03], [back.x - 0.16, 0.004, z0 + 0.06]], [0, 1, 0], 77, avoid, opts));
  const root = as('leaf', group(...parts));
  root.traverse((o) => o.isMesh && o.userData.layer !== 'Pots' && o.userData.layer !== 'Soil' && (o.userData.seeThrough = true));   // clicks pass through on the bench; on the site it is part of the shelf's click
  return root;
}

// ---- Furniture -------------------------------------------------------------------------------

// A closed shell lofted along a centreline `centre` (points in the (z, y) plane), `widths[i]`
// wide across x and `thick[i]` thick. Its faces are dished: the sides rise `dish[i]` towards
// the sitter. Used for the LÅNGFJÄLL seat and back, one piece.
function loft(centre, widths, thick, dish, cols = 14) {
  const n = centre.length, top = [], bottom = [];
  centre.forEach((p, i) => {
    const q = centre[Math.min(i + 1, n - 1)], r = centre[Math.max(i - 1, 0)];
    const tz = q.z - r.z, ty = q.y - r.y, l = Math.hypot(tz, ty), nz = ty / l, ny = -tz / l;   // the normal, towards the sitter
    for (let j = 0; j <= cols; j++) {
      const u = j / cols * 2 - 1, lift = dish[i] * u * u, x = u * widths[i] / 2;
      top.push(x, p.y + ny * (thick[i] / 2 + lift), p.z + nz * (thick[i] / 2 + lift));
      bottom.push(x, p.y + ny * (lift - thick[i] / 2), p.z + nz * (lift - thick[i] / 2));
    }
  });
  const m = cols + 1, B = n * m, index = [], k = (i, j) => i * m + j;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < cols; j++) {
    index.push(k(i, j), k(i, j + 1), k(i + 1, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j));                 // top, facing the sitter
    index.push(B + k(i, j), B + k(i + 1, j), B + k(i, j + 1), B + k(i, j + 1), B + k(i + 1, j), B + k(i + 1, j + 1));   // bottom
  }
  const rim = [...Array.from({ length: m }, (_, j) => k(0, j)), ...Array.from({ length: n - 1 }, (_, i) => k(i + 1, cols)),
    ...Array.from({ length: cols }, (_, j) => k(n - 1, cols - 1 - j)), ...Array.from({ length: n - 2 }, (_, i) => k(n - 2 - i, 0))];
  rim.forEach((a, i) => { const b = rim[(i + 1) % rim.length]; index.push(a, B + a, b, b, B + a, B + b); });   // the edge all round
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...top, ...bottom], 3));
  geo.setIndex(index);
  // 0013: in Rhino one closed NURBS surface: each station's section (across the top, back
  // across the bottom) is a row, and both ends close to a point.
  const P = (a, q) => [a[q * 3], a[q * 3 + 1], a[q * 3 + 2]];
  const rows = centre.map((_, i) => [...Array.from({ length: m }, (_, j) => P(top, k(i, j))), ...Array.from({ length: m }, (_, j) => P(bottom, k(i, cols - j))), P(top, k(i, 0))]);
  const pole = (row) => { const c = row.reduce((s, p) => s.map((v, d) => v + p[d] / row.length), [0, 0, 0]); return row.map(() => c); };
  const mesh = new THREE.Mesh(geo);
  mesh.userData.nurbs = { type: 'grid', rows: [pole(rows[0]), ...rows, pole(rows.at(-1))] };
  return mesh;
}

// IKEA LÅNGFJÄLL conference chair with armrests, from IMG_8454-8459. Official: W 68, D 68 cm,
// seat W 53, D 41 cm, seat height 43-53 cm. Front is +z.
// 0009 notes 2 and 4: the seat and back are one moulded, upholstered shell that curves
// smoothly from the seat's rolled front lip, through a shallow dish, up into the back, which
// leans back and narrows: 380 mm wide at the top and 350 lower down, measured with the ruler
// laid on it (IMG_8459). Note 1: each armrest is one bent tube, clipped under the seat at the
// front and into the back of the shell at the rear (IMG_8456, 8457). Note 3: the five legs
// arch down from a high hub to the castor sockets (IMG_8454, 8455).
function langfjall(s) {
  const h = s.seatH, d = s.seatD, rise = s.backTop - h, lean = Math.tan(rad(s.backTilt)), zb = -d / 2;
  // The shell's centreline from the front lip to the top of the back, 22 mm under the seat face.
  const ctrl = [[d / 2 + 0.006, -0.042], [d / 2 - 0.03, -0.024], [d / 4, -0.022], [0, -0.03], [zb + 0.07, -0.024], [zb + 0.012, 0.03],
    [zb - 0.004, rise * 0.3], [zb - 0.012 - rise * 0.35 * lean, rise * 0.55], [zb - 0.02 - rise * 0.7 * lean, rise * 0.8], [zb - 0.03 - rise * lean, rise - 0.02]];
  const wk = [0.93, 1, 1, 0.98, 0.84, 0.7, 0.66, 0.68, 0.7, 0.72];   // width as a share of the seat's, from the photos
  const line = new THREE.CatmullRomCurve3(ctrl.map(([z, y]) => V([0, h + y, z]))), N = 64, centre = line.getPoints(N);
  const ends = [0];
  for (let i = 1; i < centre.length; i++) ends.push(ends[i - 1] + centre[i].distanceTo(centre[i - 1]));
  const total = ends.at(-1);
  const round = (dist, rc) => (dist >= rc ? 1 : Math.sqrt(1 - (1 - dist / rc) ** 2));   // rounded corners at both ends
  const widths = centre.map((_, i) => {
    const f = i / N * (ctrl.length - 1), a = Math.floor(f), w = lerp(wk[a], wk[Math.min(a + 1, wk.length - 1)], f - a) * s.seatW;
    return w * (0.55 + 0.45 * round(ends[i], 0.07) * round(total - ends[i], 0.08));
  });
  const thick = centre.map((_, i) => lerp(0.046, 0.034, i / N));
  const dish = centre.map((_, i) => 0.025 * Math.min(1, ends[i] / 0.1, (total - ends[i]) / 0.1));   // flat at both ends
  const seat = on('Shell', tier(1, loft(centre, widths, thick, dish)));
  seat.userData.smooth = true;   // 0014 note 5: no zigzag where the shell turns edge-on (lib/draw.js)
  // Where the back is at armrest height, for the armrests' clips.
  const atArm = centre.reduce((b, p) => (Math.abs(p.y - s.armH) < Math.abs(b.y - s.armH) ? p : b));
  const bw = widths[centre.indexOf(atArm)], ax = s.seatW / 2 + 0.015;
  const arm = (sx) => {
    const pts = [[ax - 0.05, h - 0.055, d / 2 - 0.09], [ax + 0.004, h - 0.03, d / 2 - 0.06], [ax + 0.006, h + 0.06, d / 2 - 0.03], [ax + 0.004, s.armH - 0.06, d / 2 - 0.03],
      [ax, s.armH, d / 2 - 0.11], [bw / 2 + 0.035, s.armH, atArm.z + 0.04], [bw / 2 - 0.005, s.armH, atArm.z - 0.035], [bw / 2 - 0.04, s.armH, atArm.z - 0.04]];
    return on('Armrests', tier(2, tube(curve(pts.map(([x, y, z]) => [sx * x, y, z]), 60), 0.011, 12)));
  };
  const clip = (sx) => on('Armrests', tier(3, box(0.03, 0.03, 0.012, sx * (bw / 2 - 0.04), s.armH, atArm.z - 0.04)));
  // The base: five legs arching from the hub down to the castors.
  const base = [], R = s.baseD / 2 - 0.025;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + 0.3, c = Math.cos(a), sn = Math.sin(a), L = (r, y) => [c * r, y, sn * r];
    base.push(on('Base', tier(2, tube([L(0.03, 0.155), L(0.1, 0.16), L(R * 0.62, 0.135), L(R * 0.9, 0.095), L(R, 0.072), L(R + 0.004, 0.06)], 0.015, 10))));
    const wheel = cylinder(0.026, 0.026, 0.034, c * R, 0.026, sn * R, 16);
    wheel.rotation.order = 'YXZ';
    wheel.rotation.y = -a;
    wheel.rotation.x = Math.PI / 2;
    base.push(as('rubber', on('Castors', tier(3, wheel))), on('Castors', tier(3, cylinder(0.012, 0.012, 0.03, c * R, 0.055, sn * R, 12))));
  }
  const col = h - 0.24;
  return group(
    as('dark', group(
      ...base,
      on('Base', tier(2, cylinder(0.04, 0.036, 0.05, 0, 0.155, 0))),                       // hub
      on('Base', tier(2, cylinder(0.022, 0.022, 0.09, 0, 0.11, 0))),                       // the column below the hub
      on('Base', tier(2, cylinder(0.03, 0.03, col, 0, 0.18 + col / 2, 0))),               // the sleeve up to the mechanism
      on('Mechanism', tier(2, box(0.2, 0.035, 0.24, 0, h - 0.075, 0))),
      on('Mechanism', tier(3, box(0.13, 0.014, 0.02, 0.15, h - 0.085, 0.06))),            // the height lever, right side
      arm(-1), arm(1), clip(-1), clip(1),
    )),
    as('fabric', seat),
  );
}

// 0045: the tall poster cabinet is gone. In its place an open shelf at desk height (the
// "Fabrication" click: the two prints, the pens and the tracing paper), a tackboard on the wall
// above it (the "Architecture" click) and a workshop table where the armchair was (the
// "Furniture and making" click). Each moving part on hover carries userData.nudge(a), a from 0
// (rest) to 1 (hovered); the site eases a with the hover tint and inks the part again.
const allHot = (root) => (root.traverse((o) => o.isMesh && (o.userData.hot = true)), root);

// A sheet with a drawing, w by h, its middle at (x, y, z), turned rot about its face normal.
function card(w, h, x, y, z, rot, art = [], fills = []) {   // fills: [x0, y0, x1, y1] drawn solid (poche)
  const g = as('white', group(tier(2, on('Sheets', box(w, h, 0.0015, 0, 0, 0))), lines(art, 3),
    ...fills.map(([x0, y0, x1, y1]) => as('dark', on('Poche', tier(3, span(x0, x1, y0, y1, 0.0008, 0.0012)))))));
  g.position.set(x, y, z);
  g.rotation.z = rot;
  return g;
}
function hatch(w, h, step) {   // diagonal hatch clipped to a w by h card
  const segs = [];
  for (let c = -h; c < w; c += step) {
    const a = Math.max(0, -c), b = Math.min(h, w - c);
    if (b > a) segs.push([c + a - w / 2, a - h / 2, 0.001, c + b - w / 2, b - h / 2, 0.001]);
  }
  return segs;
}
const onCard = (pts, n) => poly(curve(pts.map(([x, y]) => [x, y, 0.001]), n));
const pin = (x, y) => { const p = as('dark', on('Pins', tier(3, at(cylinder(0.004, 0.004, 0.006, 0, 0, 0, 10), x, y, 0.003)))); p.rotation.x = Math.PI / 2; return p; };

// The open shelf beside the desk, table high. Origin: its back corner nearest the window, on
// the floor; it grows into the room (+x) and away from the wall (+z). 18 mm boards: two sides,
// the top, a middle shelf and a bottom shelf on a kick board. The prints stand on the middle
// shelf (bench/print-*.json), the money plant on the top's right end (bench/pothos.json).
function shelf(s) {
  const W = s.W, D = s.D, H = s.H, t = 0.018, yM = s.mid, yB = 0.06;
  const boards = as('wood', on('Shelf', group(
    tier(1, span(0, t, 0, H, 0, D)), tier(1, span(W - t, W, 0, H, 0, D)), tier(1, span(0, W, H - t, H, 0, D)),
    tier(2, span(t, W - t, yM, yM + t, 0, D)), tier(2, span(t, W - t, yB, yB + t, 0, D)),
    tier(2, span(t, W - t, 0, yB, D - 0.02, D - 0.002)),
    // 0045b: a long sideboard is two bays. 0045c: the divider is two pieces, below and above the
    // middle shelf, so the shelf's front edge runs through both bays.
    ...(W > 0.9 ? [tier(2, span(W / 2 - t / 2, W / 2 + t / 2, yB + t, yM, 0, D)), tier(2, span(W / 2 - t / 2, W / 2 + t / 2, yM + t, H - t, 0, D))] : []),
  )));
  // 0045c: the joints drawn. Where the middle shelf crosses the divider, a cross half-lap: the
  // divider's edges run on through the shelf's band and the lap's seam crosses it at half depth.
  // On both side panels the shelves and the top show through dovetails: their tails' ends, as
  // trapezoids in the panel's face.
  const zf = D + 0.0005, jx = W / 2, joints = [];
  if (W > 0.9) joints.push([jx - t / 2, yM, zf, jx - t / 2, yM + t, zf], [jx + t / 2, yM, zf, jx + t / 2, yM + t, zf], [jx - t / 2, yM + t / 2, zf, jx + t / 2, yM + t / 2, zf]);
  const tails = (x, y0, y1) => {   // dovetail ends across the depth, in the side panel's face at x
    const n = Math.max(3, Math.round(D / 0.11)), w = D / n;
    for (let i = 0; i < n; i++) {
      const z0 = i * w + w * 0.18, z1 = (i + 1) * w - w * 0.18, k = w * 0.12;
      joints.push([x, y0, z0 + k, x, y0, z1 - k], [x, y0, z1 - k, x, y1, z1], [x, y1, z1, x, y1, z0], [x, y1, z0, x, y0, z0 + k]);
    }
  };
  for (const x of [-0.0005, W + 0.0005]) { tails(x, yM, yM + t); tails(x, yB, yB + t); tails(x, H - t, H); }
  boards.add(on('Shelf', lines(joints, 2)));
  // Tracing paper on the bottom shelf: A2 sheets folded once (420 x 297), in a stack, the top
  // one drawn on. On hover the top sheet slides 20 mm out towards you.
  const y0 = yB + t, stack = as('white', on('Tracing paper', tier(2, span(0.06, 0.48, y0, y0 + 0.012, 0, 0.297))));
  const top = as('white', on('Tracing paper', group(tier(3, span(0.07, 0.49, 0, 0.0015, 0.004, 0.298)),
    lines([[0.12, 0.002, 0.06, 0.42, 0.002, 0.06], [0.12, 0.002, 0.06, 0.12, 0.002, 0.24], [0.12, 0.002, 0.24, 0.3, 0.002, 0.24],
      [0.3, 0.002, 0.24, 0.3, 0.002, 0.16], [0.3, 0.002, 0.16, 0.42, 0.002, 0.16], [0.42, 0.002, 0.16, 0.42, 0.002, 0.06]], 3))));
  top.position.y = y0 + 0.012;
  top.userData.nudge = (a) => { top.position.z = 0.02 * a; };
  // On the top: a pen pot with pens, pencils and a cutter, and a cutter lying in front.
  const yT = H, pens = [[0.01, 0.006, 0.14], [-0.012, 0.008, 0.13], [0.004, -0.012, 0.15], [-0.006, -0.004, 0.12]].map(([dx, dz, l], i) => {
    const p = tier(3, cylinder(0.0045, 0.0045, l, 0, 0, 0, 8));
    p.position.set(0.09 + dx * 1.6, yT + 0.004 + l / 2, D - 0.14 + dz * 1.6);
    p.rotation.set(dz * 5, 0, -dx * 5);   // leaning out of the pot
    return as(i === 2 ? 'metal' : 'dark', on('Pens', p));
  });
  const things = group(
    as('metal', on('Pen pot', tier(2, cylinder(0.036, 0.034, 0.095, 0.09, yT + 0.0475, D - 0.14, 20)))), ...pens,
    as('dark', on('Cutter', tier(3, span(0.17, 0.32, yT, yT + 0.012, D - 0.06, D - 0.042)))),
  );
  const paper = group(stack, top);
  paper.position.z = D - 0.3;   // 0045b: at the front of a deep shelf
  return group(allHot(group(boards, paper, things)));
}

// The tackboard on the wall above the shelf: cork in a thin wooden frame. Origin: its bottom
// corner nearest the window, on the wall face; it hangs out from the wall (+z). 0045b: as wide as
// the sideboard and nearly a metre high, with six sheets pinned up at their real sizes,
// placeholders cut from architectural drawings: a plan with its walls in poche (A4 across), a long
// elevation (A3 across), a section with a dot hatch under the ground and a +0.00 level mark (A4
// upright), a site sketch (A5 across), a round diagram, a wall detail (A4 across) and a small
// elevation (A5 upright). The cork is a darker
// tone than the sheets, so at a glance it reads as a board, not a frame.
// On hover the upright sheet lifts off the board at its foot, 10 mm.
const seg = (x0, y0, x1, y1) => [x0, y0, 0.001, x1, y1, 0.001];
const rect = (x0, y0, x1, y1) => [seg(x0, y0, x1, y0), seg(x1, y0, x1, y1), seg(x1, y1, x0, y1), seg(x0, y1, x0, y0)];
function digits(text, x, y, h) {   // stroked numerals and signs, h high, for the level mark
  const w = h * 0.55, out = [];
  for (const ch of text) {
    if (ch === '0') out.push(...rect(x, y, x + w, y + h));
    if (ch === '+') out.push(seg(x, y + h / 2, x + w, y + h / 2), seg(x + w / 2, y + h * 0.2, x + w / 2, y + h * 0.8));
    if (ch === '.') out.push(seg(x + w * 0.2, y, x + w * 0.3, y));
    x += ch === '.' ? w * 0.6 : w * 1.35;
  }
  return out;
}
function tackboard(s) {
  const W = s.W, H = s.H, f = 0.015, d = 0.02;
  const rail = tier(2, span(0, W, H - f, H, 0, d));
  rail.userData.tag = true;   // the site's hover label starts at the top rail, so it stands on the bare wall above
  const frame = as('wood', on('Frame', group(tier(2, span(0, W, 0, f, 0, d)), rail,
    tier(2, span(0, f, f, H - f, 0, d)), tier(2, span(W - f, W, f, H - f, 0, d)))));
  const cork = as('cork', on('Cork', tier(1, span(f, W - f, f, H - f, 0, d - 0.004))));
  const z = d - 0.004 + 0.001, pins = [];
  // A sheet w by h with its middle at (x, y), pinned at its two top corners.
  const sheet = (w, h, x, y, rot, art, fills) => { pins.push(pin(x - w / 2 + 0.015, y + h / 2 - 0.012), pin(x + w / 2 - 0.015, y + h / 2 - 0.012)); return card(w, h, x, y, z, rot, art, fills); };
  // The plan: outer walls 9 mm thick in poche with a door gap and two windows, an inner wall, a stair.
  const t = 0.009, X0 = -0.12, X1 = 0.12, Y0 = -0.08, Y1 = 0.08;
  const plan = sheet(0.297, 0.21, 0.19, 0.76, 0.012, [
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => seg(0.03 + i * 0.012, Y0 + t, 0.03 + i * 0.012, -0.02)),   // the stair's treads
    seg(0.03, -0.02, 0.114, -0.02),
    seg(-0.08, Y1 - t / 2, -0.03, Y1 - t / 2), seg(0.03, Y1 - t / 2, 0.08, Y1 - t / 2),   // the windows' glass line
    ...onCard([[-0.06, Y0 + t], [-0.045, Y0 + t + 0.03], [-0.02, Y0 + t + 0.04]], 8),   // the door swing
  ], [[X0, Y0, -0.065, Y0 + t], [-0.02, Y0, X1, Y0 + t],
    [X0, Y1 - t, -0.08, Y1], [-0.03, Y1 - t, 0.03, Y1], [0.08, Y1 - t, X1, Y1],
    [X0, Y0, X0 + t, Y1], [X1 - t, Y0, X1, Y1], [-0.004, -0.02, 0.004, Y1 - t]]);
  // A long elevation on A3 across: ground, a row of houses with their windows and roofs.
  const elev = [seg(-0.19, -0.1, 0.19, -0.1)], efill = [[-0.19, -0.106, 0.19, -0.1]];
  [[-0.17, -0.08, 0.06], [-0.075, 0.02, 0.1], [0.025, 0.11, 0.075], [0.115, 0.18, 0.12]].forEach(([x0, x1, h]) => {
    elev.push(...rect(x0, -0.1, x1, -0.1 + h), seg(x0, -0.1 + h, (x0 + x1) / 2, -0.1 + h + 0.03), seg((x0 + x1) / 2, -0.1 + h + 0.03, x1, -0.1 + h));
    for (let wx = x0 + 0.015; wx < x1 - 0.015; wx += 0.025) for (let wy = -0.08; wy < -0.1 + h - 0.02; wy += 0.03) elev.push(...rect(wx, wy, wx + 0.01, wy + 0.016));
  });
  const longElev = sheet(0.42, 0.297, 0.6, 0.74, -0.008, elev, efill);
  // The section, A4 upright: ground line, a dot hatch under it, walls and slabs in poche, a pitched roof, the level mark.
  const dots = [], rnd = random(45);
  for (let i = 0; i < 140; i++) { const x = -0.1 + rnd() * 0.2, y = -0.14 + rnd() * 0.05; dots.push(seg(x, y, x + 0.0008, y)); }
  const section = group(card(0.21, 0.297, 0, -0.1485, 0, 0, [
    seg(-0.105, -0.09, 0.105, -0.09), ...dots,
    seg(-0.075, 0.04, 0, 0.09), seg(0, 0.09, 0.075, 0.04),
    seg(0.08, -0.09, 0.095, -0.09), seg(0.08, -0.09, 0.0875, -0.081), seg(0.095, -0.09, 0.0875, -0.081),
    ...digits('+0.00', 0.06, -0.075, 0.007),
  ], [[-0.075, -0.09, -0.067, 0.04], [0.067, -0.09, 0.075, 0.04], [-0.075, -0.098, 0.075, -0.09], [-0.075, -0.026, 0.075, -0.02], [-0.075, 0.034, 0.075, 0.04]]), pin(0, -0.012));
  section.position.set(1.06, 0.9, z);   // hung from its top edge, where the pin is
  section.rotation.z = -0.02;
  section.userData.nudge = (a) => { section.rotation.x = -0.034 * a; };   // on hover it lifts off the board at its foot, 10 mm
  // The site sketch, A5 across: contours, a road, footprints in poche, a north arrow.
  const sketch = sheet(0.21, 0.148, 0.17, 0.42, -0.025, [
    ...[-0.04, -0.015, 0.01, 0.035].flatMap((o, i) => onCard([[-0.095, o - 0.02], [-0.04, o + 0.005 + i * 0.004], [0.02, o - 0.01], [0.095, o + 0.012]], 16)),
    ...onCard([[-0.095, -0.06], [-0.02, -0.045], [0.05, -0.062], [0.095, -0.05]], 14),
    seg(0.08, 0.035, 0.08, 0.06), seg(0.08, 0.06, 0.075, 0.05), seg(0.08, 0.06, 0.085, 0.05),
  ], [[-0.05, 0.012, -0.025, 0.03], [-0.015, 0.0, 0.01, 0.022], [0.025, 0.018, 0.05, 0.035]]);
  // A round diagram on a square sheet: rings and spokes, one sector in poche.
  const diagram = sheet(0.25, 0.25, 0.47, 0.32, 0.02, [
    ...[0.03, 0.06, 0.09].flatMap((r) => circle(r, 36, (p, q) => [p, q, 0.001])),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => seg(0.03 * Math.cos(k * Math.PI / 4), 0.03 * Math.sin(k * Math.PI / 4), 0.09 * Math.cos(k * Math.PI / 4), 0.09 * Math.sin(k * Math.PI / 4))),
  ], [[0.035, 0.035, 0.055, 0.055]]);
  // A detail, A4 across: a wall build-up, its layers hatched.
  const detail = sheet(0.297, 0.21, 0.8, 0.33, -0.015, [
    ...rect(-0.1, -0.08, 0.1, 0.08), seg(-0.04, -0.08, -0.04, 0.08), seg(0.0, -0.08, 0.0, 0.08), seg(0.05, -0.08, 0.05, 0.08),
    ...hatch(0.04, 0.16, 0.008).map(([a1, b1, c1, e1, g1, h1]) => [a1 - 0.02, b1, c1, e1 - 0.02, g1, h1]),
    ...hatch(0.05, 0.16, 0.014).map(([a1, b1, c1, e1, g1, h1]) => [a1 + 0.075, b1, c1, e1 + 0.075, g1, h1]),
  ], [[-0.1, -0.08, -0.04, 0.08]]);
  // A small elevation, A5 upright: one house, door and windows.
  const small = sheet(0.148, 0.21, 1.15, 0.33, 0.03, [
    seg(-0.065, -0.07, 0.065, -0.07), ...rect(-0.045, -0.07, 0.045, 0.03), seg(-0.055, 0.03, 0, 0.07), seg(0, 0.07, 0.055, 0.03),
    ...rect(-0.01, -0.07, 0.01, -0.035), ...rect(-0.035, -0.02, -0.015, 0.005), ...rect(0.015, -0.02, 0.035, 0.005),
  ], [[-0.065, -0.074, 0.065, -0.07]]);
  const pinned = group(...pins);
  pinned.position.z = z;
  return group(allHot(group(frame, cork, plan, longElev, section, sketch, diagram, detail, small, pinned)));
}

// The workshop table, in place of the armchair: a birch top on two trestles, with wedged
// through-tenons. Origin: the middle of the table on the floor; its length runs along x. On it a
// cutting mat with a steel rule, a cutter, a pencil and a set square, tape and glue, and a
// chipboard massing model under way on its base board. On hover the cutter slides 10 mm.
function workshopTable(s) {
  const L = s.L, D = s.D, H = s.H, top = 0.025, yb = H - top, yl = yb - 0.05;
  const zLeg = (k, y) => k * ((D / 2 - 0.04) - ((D / 2 - 0.04) - 0.12) * y / yl);   // the middle of a leg at height y
  // 0045c note 1: the low rail goes through both legs and stands 15 mm proud of them, held by a
  // dovetail wedge: its outline is drawn on the tenon's end. The long stretcher goes through the
  // rails the same way.
  const wedge = [];
  const dovetail = (cx, cy, cz, axis, w, h) => {   // a dovetail key on a face: wide at the top, narrow below
    const P = (u, v) => (axis === 'z' ? [cx + u, cy + v, cz] : [cx, cy + v, cz + u]);
    const q = [P(-w / 2, h / 2), P(w / 2, h / 2), P(w * 0.3, -h / 2), P(-w * 0.3, -h / 2)];
    for (let i = 0; i < 4; i++) wedge.push([...q[i], ...q[(i + 1) % 4]]);
  };
  const trestle = (x) => {
    const legs = [-1, 1].map((k) => {
      const z0 = k * 0.12, z1 = k * (D / 2 - 0.04), len = Math.hypot(yl, z1 - z0);
      const leg = tier(2, box(0.04, len, 0.035, 0, 0, 0));
      leg.position.set(x, yl / 2, (z0 + z1) / 2);
      leg.rotation.x = Math.atan2(z1 - z0, yl) * -1;
      return leg;
    });
    const zr = zLeg(1, 0.255) + 0.018 + 0.015;   // the rail's end, 15 mm past the leg's outer face
    for (const k of [-1, 1]) dovetail(x, 0.255, k * (zr + 0.0005), 'z', 0.026, 0.024);
    return group(tier(2, span(x - 0.025, x + 0.025, yl, yb, -D / 2 + 0.03, D / 2 - 0.03)), ...legs,
      tier(3, span(x - 0.015, x + 0.015, 0.24, 0.27, -zr, zr)));
  };
  const xt = L / 2 - 0.14, xs = xt + 0.015 + 0.015;   // the stretcher's ends, 15 mm past the rails
  for (const k of [-1, 1]) dovetail(k * (xs + 0.0005), 0.255, 0, 'x', 0.024, 0.024);
  const table = as('birch', on('Table', group(tier(1, span(-L / 2, L / 2, yb, H, -D / 2, D / 2)), trestle(-xt), trestle(xt),
    tier(3, span(-xs, xs, 0.24, 0.27, -0.015, 0.015)), lines(wedge, 3))));
  // 0045c note 2: the cutting mat as in Desk input/cutting mat.png: 600 x 450, a border band with
  // a tick every 10 mm (longer every 50 mm), the grid every 50 mm, one bolder line, a 45 degree
  // diagonal and a dashed 30 degree line from the corner, and the angle arcs between them.
  const mx0 = -L / 2 + 0.05, mx1 = mx0 + 0.6, mz0 = -0.225, mz1 = 0.225, ym = H + 0.003, y = ym + 0.0004, grid = [], marks = [];
  const b0 = 0.014, gx0 = mx0 + b0, gx1 = mx1 - b0, gz0 = mz0 + b0, gz1 = mz1 - b0;
  for (let i = 0; gx0 + i * 0.05 <= gx1 + 1e-6; i++) grid.push([gx0 + i * 0.05, y, gz0, gx0 + i * 0.05, y, gz1]);
  for (let i = 0; gz1 - i * 0.05 >= gz0 - 1e-6; i++) grid.push([gx0, y, gz1 - i * 0.05, gx1, y, gz1 - i * 0.05]);
  for (let i = 0; gx0 + i * 0.01 <= gx1 + 1e-6; i++) { const l = i % 5 ? 0.004 : 0.008, x = gx0 + i * 0.01; marks.push([x, y, gz0, x, y, gz0 - l], [x, y, gz1, x, y, gz1 + l]); }
  for (let i = 0; gz1 - i * 0.01 >= gz0 - 1e-6; i++) { const l = i % 5 ? 0.004 : 0.008, z = gz1 - i * 0.01; marks.push([gx0, y, z, gx0 - l, y, z], [gx1, y, z, gx1 + l, y, z]); }
  const ox = gx0, oz = gz1, reach = Math.min(gx1 - gx0, gz1 - gz0);   // the corner the angles start from (near you, left)
  marks.push([ox, y, oz, ox + reach, y, oz - reach]);                                          // 45 degrees
  for (let d = 0; d < reach / Math.sin(Math.PI / 3) - 0.01; d += 0.012) {                      // 60 degrees from the edge (30 from the side), dashed
    const c = Math.cos(Math.PI / 3), sn = Math.sin(Math.PI / 3);
    marks.push([ox + c * d, y, oz - sn * d, ox + c * (d + 0.006), y, oz - sn * (d + 0.006)]);
  }
  for (const r of [0.09, 0.14]) marks.push(...poly(Array.from({ length: 19 }, (_, i) => [ox + r * Math.cos(i * Math.PI / 36), y, oz - r * Math.sin(i * Math.PI / 36)])));
  const bold = as('white', on('Cutting mat', tier(3, span(gx0, gx1, ym, ym + 0.0003, gz1 - 0.2 - 0.001, gz1 - 0.2 + 0.001))));
  const mat = group(as('dark', on('Cutting mat', tier(2, span(mx0, mx1, H, ym, mz0, mz1)))), bold,
    on('Cutting mat', lines([[gx0, y, gz0, gx1, y, gz0], [gx1, y, gz0, gx1, y, gz1], [gx1, y, gz1, gx0, y, gz1], [gx0, y, gz1, gx0, y, gz0]], 3)),
    on('Cutting mat', lines([...grid, ...marks], 3)));   // plain lines, not a texture, so the mat's markings read
  // On the mat: the steel rule laid along the 45 degree line's start, the cutter beside it (on
  // hover it slides 10 mm), a pencil, a set square, offcuts from the block being cut.
  const rule = as('metal', on('Steel rule', tier(3, span(mx0 + 0.06, mx0 + 0.56, ym, ym + 0.0012, 0.02, 0.05))));
  const cutter = as('dark', on('Cutter', tier(3, span(mx0 + 0.2, mx0 + 0.35, ym, ym + 0.014, 0.052, 0.07))));
  cutter.userData.nudge = (a) => { cutter.position.x = (mx0 + 0.275) + 0.01 * a; };
  const pencil = as('wood', on('Pencil', tier(3, cylinder(0.0035, 0.0035, 0.17, 0, 0, 0, 6))));
  pencil.rotation.set(0, 0.5, Math.PI / 2); pencil.position.set(mx0 + 0.16, ym + 0.0035, -0.12);
  const sq = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.16, 0), new THREE.Vector2(0, 0.16)]), { depth: 0.002, bevelEnabled: false }));
  sq.rotation.set(-Math.PI / 2, 0, 0.25); sq.position.set(mx0 + 0.33, ym, 0.2);
  const setSquare = as('glass', on('Set square', tier(3, sq)));
  const offcuts = [[mx0 + 0.42, 0.11, 0.3], [mx0 + 0.47, 0.15, -0.4], [mx0 + 0.39, 0.17, 1.1]].map(([x, z, r]) => {
    const o = tier(3, box(0.07, 0.004, 0.012, 0, 0, 0)); o.position.set(x, ym + 0.002, z); o.rotation.y = r; return o;
  });
  // A tape roll and the glue bottle beside the model.
  const tape = as('white', on('Tape', tier(3, cylinder(0.028, 0.028, 0.018, L / 2 - 0.08, H + 0.009, -0.2, 20))));
  const glue = as('white', on('Glue', tier(3, cylinder(0.018, 0.02, 0.1, L / 2 - 0.04, H + 0.05, 0.24, 16))));
  // 0045 review: a massing model in chipboard on its base board (300 x 200 x 8). 0045c note 3: it
  // is under way: three blocks stand, one leans on them while its glue sets, the next is half
  // cut on the mat with its cut line drawn across it.
  const bx = L / 2 - 0.2, yb2 = H + 0.008, rnd = random(83), flecks = [];
  const fleck = (x0, x1, z0, z1, y1, n) => { for (let i = 0; i < n; i++) { const x = lerp(x0, x1, rnd()), z = lerp(z0, z1, rnd()), a = rnd() * Math.PI; flecks.push([x, y1, z, x + 0.003 * Math.cos(a), y1, z + 0.003 * Math.sin(a)]); } };
  const block = (x0, x1, z0, z1, h, y0 = yb2) => { fleck(x0, x1, z0, z1, y0 + h + 0.0004, Math.round((x1 - x0) * (z1 - z0) * 6000)); return tier(2, span(x0, x1, y0, y0 + h, z0, z1)); };
  const leaning = tier(2, box(0.05, 0.09, 0.04, 0, 0, 0));
  leaning.position.set(bx + 0.045, yb2 + 0.045 * Math.cos(0.25) + 0.005, 0.07); leaning.rotation.z = 0.25;
  const model = as('wood', on('Model', group(
    block(bx - 0.15, bx + 0.15, -0.1, 0.1, 0.008, H),
    block(bx - 0.11, bx + 0.01, -0.07, 0.01, 0.06),
    block(bx - 0.11, bx - 0.05, 0.01, 0.07, 0.11),
    block(bx + 0.03, bx + 0.12, -0.02, 0.05, 0.035),
    leaning,
    block(mx0 + 0.45, mx0 + 0.55, -0.13, -0.05, 0.012, ym),
    ...offcuts,
    texture('grain', lines(flecks, 3)),
  )));
  const cutLine = lines([[mx0 + 0.5, ym + 0.0125, -0.135, mx0 + 0.5, ym + 0.0125, -0.045]], 2);
  return group(allHot(group(table, mat, rule, cutter, pencil, setSquare, tape, glue, model, cutLine)));
}

// The jute rug under the desk, from IMG_8441, 8443 and 8454. 0009 note 1: braided jute, drawn
// as rows of chevron stitches. Origin: its corner nearest the window and the back wall.
function rug(s) {
  return group(as('rug', on('Rug', span(0, s.L, 0, s.T, 0, s.W))), juteWeave(0, s.L, 0, s.W, s.T + 0.0008, 13));
}

// The sill plant's planter, your 3D print (Desk input/Products/sill plant pots.3mf): the
// straight-ribbed pot ("new pot2", Ø118 x 80.5 mm) standing in the tray ("new pot1 tálca",
// Ø124.4 x 55 mm), its foot 23 mm above the tray's, read from IMG_8477 and 8478 (48 mm of
// ribs show above the tray). Converted to models/sill-plant-pot.obj; its top is 103.5 mm up.
const PLANTER_TOP = 0.1035, PLANTER_IN = 0.0446;   // the pot's top, and its inside radius there
async function planter() {
  const model = await readObj('models/sill-plant-pot.obj');
  if (!model) return as('pla', turned(plainPot(0.062, 0.06, PLANTER_TOP, 0.003), 'pla'));   // no file: a plain stand-in
  model.root.traverse((o) => {
    if (!o.isMesh) return;
    as('pla', tier(2, o));
    o.userData.outlineOnly = o.userData.layer === 'Planter';   // 180 ribs: their outlines only, or they ink it solid
  });
  return model.root;
}

// ---- The registry entries --------------------------------------------------------------------

export const FURNITURE = {
  'desk-chair': {
    title: 'Desk chair (IKEA LÅNGFJÄLL)',
    note: 'IKEA LÅNGFJÄLL with armrests, from your photos. Official: W 68, D 68 cm, seat W 53, D 41 cm, seat height 43-53 cm. The back is 380 mm wide at the top, measured with the ruler; the rest of the shell is read from the side photo.',
    // On the rug, pulled out from the desk, facing it and turned a little to the window.
    params: [...place(0.05, 0.85, -166, 0.006),
      P('seatH', 'Seat height (official 430-530)', 0.46, 0.43, 0.53, 0.005),
      P('seatW', 'Seat width (official 530)', 0.53, 0.4, 0.65, 0.005),
      P('seatD', 'Seat depth (official 410)', 0.41, 0.3, 0.55, 0.005),
      P('baseD', 'Base across the castors (official width 680)', 0.67, 0.5, 0.75, 0.005),
      P('backTop', 'Top of the back above the floor', 0.88, 0.7, 1.1, 0.005),
      P('backTilt', 'Back leaning back (about 20 in IMG_8456)', 20, 0, 35, 0.5, '°'),
      P('armH', 'Armrest height above the floor', 0.665, 0.55, 0.8, 0.005)],
    build: langfjall,
  },
  // 0045
  shelf: {
    title: 'Shelf (fabrication)',
    note: 'A low, long open sideboard (0045b: 1300 x 450 x 730, two bays) along the back wall from the desk end towards the front right corner, where the tall cabinet stood. Position is its back corner nearest the window. It holds the two prints (middle shelf), pens and a cutter (top) and folded A2 tracing paper (bottom). On the site the shelf, its things and the money plant are the "Fabrication" click.',
    params: [...place(0.725, -0.5),
      P('W', 'Width', 1.3, 0.3, 1.6, 0.005),
      P('D', 'Depth', 0.45, 0.2, 0.6, 0.005),
      P('H', 'Height (the desk top is 740)', 0.73, 0.5, 1.2, 0.005),
      P('mid', 'Middle shelf, height of its underside', 0.36, 0.15, 0.7, 0.005)],
    build: shelf,
  },
  tackboard: {
    title: 'Tackboard (architecture)',
    note: 'Cork in a thin wooden frame on the wall over the sideboard (0045b: as wide as it, 950 high, 150 mm above its top), with six placeholder drawings pinned up: a plan, a section, a site sketch, a long elevation, a round diagram and a detail. Position is its bottom corner nearest the window, on the wall. On the site it is the "Architecture" click.',
    params: [...place(0.725, -0.5, 0, 0.88),
      P('W', 'Width', 1.3, 0.3, 1.6, 0.005),
      P('H', 'Height', 0.95, 0.3, 1.2, 0.005)],
    build: tackboard,
  },
  'workshop-table': {
    title: 'Workshop table (making)',
    note: 'A birch top on two trestles, with a cutting mat, a steel rule, a cutter, glue and a half-built card model, in place of the armchair. Position is the middle of the table; at Turn 90 its length runs along the window wall. 0045b: your sketch puts it at the front left, where the armchair stood, past the edge of the rug, its long side parallel to the window wall. On the site it is the "Furniture and making" click.',
    params: [...place(0.8, 1.75, 90),
      P('L', 'Length (along x)', 1.0, 0.6, 1.6, 0.005),
      P('D', 'Depth', 0.55, 0.4, 0.9, 0.005),
      P('H', 'Height', 0.75, 0.6, 0.95, 0.005)],
    build: workshopTable,
  },
  rug: {
    title: 'Rug (jute)',
    note: 'A braided jute rug, from your photos. Position is its corner nearest the window and the back wall.',
    params: [...place(-0.45, 0.08),
      P('L', 'Length, out from the window', 1.85, 0.6, 3, 0.005),
      P('W', 'Width, along the window', 1.09, 0.6, 2.5, 0.005),
      P('T', 'Thickness', 0.006, 0.002, 0.02, 0.001)],
    build: rug,
  },
  dracaena: {
    title: 'Tall dracaena',
    note: 'From IMG_8460-8463. Position is the middle of the pot. The pot is 232 mm across the rim, measured with the ruler standing in it (IMG_8461). Leaves turn back where they would reach the window or the side wall.',
    params: [...place(-0.4, 1.62),
      P('potR', 'Pot radius at the rim (measured 116)', 0.116, 0.08, 0.3, 0.001),
      P('taper', 'Pot foot, as a share of the rim', 0.9, 0.4, 1, 0.01, '%'),
      P('potH', 'Pot height', 0.25, 0.1, 0.5, 0.005),
      P('trunks', 'Trunks (two in the photos)', 2, 1, 3, 1),
      P('c1', 'Tallest crown, height', 1.82, 0.6, 2.6, 0.01),
      P('c2', 'Middle crown, height', 1.36, 0.5, 2.4, 0.01),
      P('c3', 'Lowest crown, height (third trunk)', 1.02, 0.4, 2.2, 0.01),
      P('trunkR', 'Trunk radius', 0.011, 0.005, 0.03, 0.001),
      P('leafLen', 'Leaf length (average)', 0.41, 0.15, 0.7, 0.005),
      P('leafW', 'Leaf width', 0.017, 0.006, 0.04, 0.001),
      P('leaves', 'Leaves per crown', 60, 10, 120, 1)],
    build: dracaena,
  },
  'desk-plant': {
    title: 'Desk plant (peace lily)',
    note: 'A peace lily in a terracotta pot with a collar, from IMG_8472-8476. Position is the middle of the pot. The photos show no saucer, so it has none (the saucer slider brings one back).',
    params: [...place(0.67, -0.27, 0, 0.74),
      P('saucer', 'Saucer radius (0 = none, as in the photos)', 0, 0, 0.2, 0.001),
      P('potR', 'Pot radius at the rim', 0.095, 0.02, 0.2, 0.001),
      P('taper', 'Pot foot, as a share of the rim', 0.6, 0.4, 1, 0.01, '%'),
      P('potH', 'Pot height', 0.18, 0.03, 0.4, 0.005),
      ...plantParams([0.3, 0.13, 0.23, 26, 5, 0.0025])],
    // Keeps out of the monitor, the two prints (where you placed them in 0007), the wall,
    // the cabinet and the desk top.
    build: (s) => deskPlant(s, toLocal([
      Box(-0.12, 0.83, -0.38, 0.52, 1.22, -0.27), Box(0.4, 0.74, -0.275, 0.56, 0.835, -0.19),
      Box(0.49, 0.74, -0.09, 0.68, 0.9, 0.095), Box(-2, 0, -2, 3, 3, -0.497),
      Box(0.838, 0, -0.6, 1.5, 2.2, -0.138), Box(-1, 0, -1, 2, 0.742, 1),
    ], s), 5),
  },
  'sill-plant': {
    title: 'Sill plant (peace lily)',
    note: 'A small peace lily, the same plant as the desk plant with its own build, in your 3D-printed planter (sill plant pots.3mf: the ribbed pot in its tray). Position is the middle of the planter. Leaves stay off the glass and the window handles.',
    params: [...place(-0.766, 0.907, 0, 0.8), ...plantParams([0.22, 0.1, 0.13, 13, 3, 0.002])],
    build: async (s, ctx) => {
      const p = ctx.shell, F = shell.frame(p), n = Math.round(p.sashes), cw = (p.winW - p.frameW * (n + 1)) / n;
      const handles = Array.from({ length: n - 1 }, (_, i) => F.z0 + p.frameW + i * (cw + p.frameW) + cw - p.sashW / 2);
      const y = PLANTER_TOP - 0.015;   // note 2: the soil 15 mm below the rim
      const avoid = toLocal([Box(-2, 0, -2, F.xf1 + 0.015, 3, 3),
        ...handles.map((z) => Box(F.xf1, F.yF + p.handleY - 0.2, z - 0.03, F.xf1 + 0.09, F.yF + p.handleY + 0.06, z + 0.03))], s);
      const leaves = at(lily({ height: s.height, spread: s.spread, leafLen: s.leafLen, n: s.leaves, seed: 19, sprouts: s.sprouts, stemR: s.stemR, avoid: avoid.map((b) => b.clone().translate(V([0, -y, 0]))) }), 0, y, 0);
      leaves.userData.nudge = (a) => { leaves.rotation.z = -0.045 * a; };   // 0045: on the window's hover the leaves lean 2.5 degrees into the room, as in a draught
      return group(await planter(), soil(PLANTER_IN, y), leaves);
    },
  },
  pothos: {
    title: 'Hanging money plant (pothos)',
    note: 'A money plant (golden pothos) in three pots on top of the cabinet, from IMG_8439, 8440 and 8472. Position is the middle of the first pot. The vines move with the pots and follow the cabinet.',
    params: [...place(1.12, -0.32, 0, 2.1),
      P('potR', 'First pot, radius at the rim', 0.075, 0.03, 0.15, 0.001),
      P('taper', 'Pot foot, as a share of the rim', 0.8, 0.4, 1, 0.01, '%'),
      P('potH', 'First pot, height', 0.11, 0.05, 0.25, 0.005),
      P('pot2', 'Second pot, size as a share of the first', 0.8, 0.4, 1.2, 0.01, '%'),
      P('pot3', 'Third pot, size as a share of the first', 0.7, 0.4, 1.2, 0.01, '%'),
      P('reach', 'How far the vines hang down, as a share', 1, 0.2, 1.5, 0.01, '%'),
      P('front', 'Vines down the front', 6, 0, 6, 1),
      P('side', 'Vines down the side', 3, 0, 3, 1),
      P('density', 'Leaves per metre of vine', 30, 8, 60, 1),
      P('leafK', 'Leaf size, as a share', 1, 0.5, 1.6, 0.01, '%'),
      P('tipK', 'Leaves at the vine ends, size as a share of those near the pot', 0.4, 0.2, 1, 0.01, '%'),
      P('leafVar', 'Leaf size, random spread either way', 0.35, 0, 0.6, 0.01, '%')],
    build: pothos,
  },
};
