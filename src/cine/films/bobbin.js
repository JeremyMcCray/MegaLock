// Bobbin's film: only a doll. An attic by moonlight, a music box running down, and a rag doll left
// sitting against a cotton reel. A small creature prods her: nothing. It turns its back, and she has
// gone, and there is a thread round its foot. The lens goes after the thread, round every ankle in
// the room and through whatever has a hole in it, to a small hand in the dark. One tug, and the
// horde is one ball with a bow on it. Then she sews a button eye on the small one, very tenderly,
// and looks up to see who is next.
//
// She moves in twelfths of a second, like a puppet filmed a frame at a time, and everything else
// moves smoothly. The music is a lullaby of her own that turns into a waltz, and the ride along the
// thread is timed by its bars (RUN).

import * as THREE from 'three';
import { P, GEO, lathe, tris } from '../../geo.js';
import { lit } from '../../gfx.js';
import { strand } from '../../thread.js';
import { skinOf } from '../../skins.js';
import { key, span, ease, lerp, path, arc, stepped, mix, clamp, wob, PI, TAU, V } from '../kit.js';
import { mood, sunAt, MOODS } from '../looks.js';
import { letters } from '../type.js';

// ------------------------------------------------------------------ the attic

const MOON = sunAt(42, -0.6);
const H = 11; // how high the roof is
const LEAN = [MOON[0] / MOON[1], MOON[2] / MOON[1]]; // how far the moonlight comes sideways for every metre it falls
const BAR = 0.5; // the wood between two panes
// the skylights, by where their light falls: [x, z] of its middle on the floor, how far across, how deep
const SKYLIGHTS = [[-1.5, 1.7, 8, 9.6], [6.4, -1.2, 5.8, 7], [2, -8.6, 6.6, 5]];
const PANES = SKYLIGHTS.flatMap(([x, z, w, d]) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => [x + (i * (w + BAR)) / 4, z + (j * (d + BAR)) / 4, (w - BAR) / 4, (d - BAR) / 4]));
const WINDOW = [5.6, 6.4, 1.6]; // the round one in the gable: x, y, radius
const WOOD = 0x666a7e;

const NIGHT = mood(MOODS.void, {
  sun: { dir: MOON, color: 0xc2d0ff, intensity: 4.4 },
  hemi: { sky: 0x7888c4, ground: 0x565e8e, intensity: 4 },
  fill: { color: 0x56649c, intensity: 1 },
  sky: { top: 0x0a1230, mid: 0x101c40, stars: 1 },
  fog: { color: 0x141c3c, sun: 0x141c3c, density: 0.022 },
  terrain: { dirt: 0x5a6694 }, // what is kicked up is dust, and blue in this light
  grade: { saturation: 1.05, contrast: 1.08, tint: [0.97, 0.99, 1.05], vignette: 0.42 },
  bloom: { strength: 0.5, threshold: 1 },
});
// the corner the moon does not get to, and the whole room later on, when it has nearly gone
const DARK = mood(NIGHT, { hemi: { intensity: 0.9 }, fill: { intensity: 0.4 } });
const DIM = mood(NIGHT, { hemi: { intensity: 1.7 }, fill: { intensity: 0.6 } });

const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 36);
const mats = {};
const plain = () => mats.plain || (mats.plain = lit({ key: 'bobbinwood', toon: false }));
const cloth = () => mats.cloth || (mats.cloth = lit({ key: 'bobbincloth', toon: false, side: THREE.DoubleSide }));
const light = () => mats.light || (mats.light = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));

/** The floor: long boards running away from the lens. */
function boards(rnd) {
  const p = [P(GEO.box, 0x070a16, 0, -0.3, 0, 60, 0.2, 60)];
  for (let i = -8; i <= 8; i++) {
    let z = -17 - rnd() * 6;
    while (z < 18) {
      const l = 7 + rnd() * 8;
      const c = mix(WOOD, rnd() < 0.5 ? 0x474d68 : 0x6c7290, rnd() * 0.7);
      p.push(P(GEO.box, c, i * 2.5, -0.1, z + l / 2, 2.44, 0.2, l - 0.05));
      for (const x of [-0.85, 0.85]) for (const e of [0.35, l - 0.4]) p.push(P(GEO.cyl, 0x20253a, i * 2.5 + x, 0.002, z + e, 0.12, 0.01, 0.12));
      if (rnd() < 0.7) p.push(P(GEO.cyl12, mix(c, 0x20253a, 0.4), i * 2.5 + (rnd() - 0.5) * 1.4, 0.001, z + l * (0.2 + rnd() * 0.6), 0.15, 0.006, 0.4));
      z += l;
    }
  }
  return p;
}

/** The gable end: boards, the two rafters that lean together over it, and a round window with the night in it. */
function gable() {
  const Z = -13;
  const [wx, wy, r] = WINDOW;
  const p = [P(cyl, 0x86a2ec, wx, wy, Z - 0.4, r * 2.6, 0.1, r * 2.6, null, PI / 2)];
  for (const s of [1, -1]) p.push(P(GEO.box, 0x2c3350, s * 7.2, 5.6, Z + 0.7, 0.8, 19, 0.8, null, 0, 0, s * 0.86));
  p.push(P(GEO.box, 0x2c3350, 0, 8.6, Z + 0.7, 16, 0.7, 0.7));
  const w = new THREE.Shape();
  w.moveTo(-26, 0).lineTo(26, 0).lineTo(26, 20).lineTo(-26, 20).lineTo(-26, 0);
  w.holes.push(new THREE.Path().absarc(wx, wy, r, 0, TAU));
  p.push(P(new THREE.ShapeGeometry(w, 20), 0x2c3558, 0, 0, Z, 1, 1, 1));
  for (let i = -12; i <= 12; i++) p.push(P(GEO.box, 0x161b30, i * 2.1, 10, Z + 0.01, 0.07, 20, 0.02));
  p.push(P(new THREE.TorusGeometry(1, 0.13, 6, 28), 0x3a4468, wx, wy, Z + 0.05, r, r, 1.6), P(GEO.box, 0x3a4468, wx, wy, Z, r * 2, 0.13, 0.16), P(GEO.box, 0x3a4468, wx, wy, Z, 0.13, r * 2, 0.16));
  return p;
}

/** The roof, with its skylights: only its shadow is ever seen. */
function roof() {
  const box = (x, z, w, d) => [[x - w, z - d], [x - w, z + d], [x + w, z + d], [x + w, z - d]].map(([a, b]) => new THREE.Vector2(a, b));
  const s = new THREE.Shape(box(0, 0, 40, 40));
  s.holes = PANES.map((q) => new THREE.Path(box(...q)));
  const g = new THREE.ShapeGeometry(s).rotateX(PI / 2).translate(LEAN[0] * H, H, LEAN[1] * H);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  return g;
}

/** The moonlight standing in the dust under each pane: the four sides of a slanted column of it, fading as they come down. */
function beams() {
  const pos = [];
  const col = [];
  for (const [x, z, w, d] of PANES) {
    const c = [[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]];
    c.forEach((a, i) => {
      const b = c[(i + 1) % 4];
      for (const [[px, pz], y] of [[a, 0], [b, 0], [b, H], [a, 0], [b, H], [a, H]]) {
        pos.push(px + LEAN[0] * y, y, pz + LEAN[1] * y);
        const k = 0.012 + 0.05 * (y / H);
        col.push(0.5 * k, 0.66 * k, k);
      }
    });
  }
  return tris(pos, col);
}

// ------------------------------------------------------------------ what has been left in it

/** Lettering as flat parts, facing +z, its middle at (x, y). */
function print(text, x, y, z, size, color) {
  const all = letters(text, size);
  const last = all[all.length - 1];
  return all.map((l) => {
    const [outer, ...holes] = l.contours.map((c) => c.reduce((a, v, i) => (i % 2 ? a : [...a, new THREE.Vector2(v, c[i + 1])]), []));
    const shape = new THREE.Shape(outer);
    shape.holes = holes.map((q) => new THREE.Path(q));
    return P(new THREE.ShapeGeometry(shape), color, x - (last.x + last.w) / 2, y - size / 2, z, 1, 1, 1);
  });
}

/** A cotton reel as tall as a door, on its side, its end toward +z. */
function reel(yarn) {
  const p = [];
  const flat = PI / 2;
  const L = 2.3;
  for (const s of [1, -1]) p.push(P(cyl, 0xc4a57c, 0, 0, (s * L) / 2, 2.8, 0.28, 2.8, null, flat), P(cyl, 0xa08058, 0, 0, s * (L / 2 - 0.16), 2.5, 0.1, 2.5, null, flat));
  for (let i = 0; i < 13; i++) p.push(P(cyl, mix(yarn, 0x000000, i % 2 ? 0 : 0.18), 0, 0, (i - 6) * 0.155, 2.1 + (i % 2) * 0.05, 0.156, 2.1 + (i % 2) * 0.05, { glow: 0.1 }, flat));
  const z = L / 2 + 0.14;
  for (const [d, c, i] of [[2.1, 0xe9e0c8, 0], [1.94, 0x5b6da0, 1], [1.86, 0xe9e0c8, 2], [0.44, 0x151828, 3]]) p.push(P(cyl, c, 0, 0, z + i * 0.006, d, 0.02, d, null, flat));
  p.push(print('COTTON', 0, 0.48, z + 0.04, 0.3, 0x33447a), print('N', -0.36, -0.52, z + 0.04, 0.34, 0x33447a), print('40', 0.14, -0.52, z + 0.04, 0.34, 0xc02a40));
  return p;
}

/** An old trunk with its lid shut on a patchwork quilt. */
function trunk() {
  const p = [P(GEO.box, 0x37415f, 0, 1.5, 0, 6.4, 3, 3.6), P(GEO.box, 0x424d70, 0, 3.45, 0, 6.6, 0.95, 3.8)];
  for (const x of [-2.2, 2.2]) p.push(P(GEO.box, 0x6d5a48, x, 1.98, 0, 0.5, 3.98, 3.92));
  for (const x of [-3.1, 3.1]) for (const y of [0.3, 2.75, 3.2]) p.push(P(GEO.box, 0x8f96ac, x, y, 1.7, 0.5, 0.42, 0.42));
  p.push(P(GEO.box, 0x8f96ac, 0, 2.7, 1.86, 0.8, 1, 0.14), P(cyl, 0x151828, 0, 2.6, 1.94, 0.24, 0.02, 0.24, null, PI / 2));
  return p;
}

/** Patchwork, `nx` squares wide, following the line `prof` of [out, up] points from the trunk to the floor. */
function quilt(nx, prof, rnd) {
  const pos = [];
  const col = [];
  const c = new THREE.Color();
  const S = 0.72;
  const at = (i, j) => [i * S + Math.sin(j * 1.3) * 0.1, prof[j][1] + Math.sin(i * 1.9 + j) * 0.05, prof[j][0]];
  for (let j = 0; j + 1 < prof.length; j++) {
    for (let i = 0; i < nx; i++) {
      c.set([0x5a76b8, 0xe6dcc0, 0xb06a7c, 0x7f93c4, 0xd0b27a, 0x46588c][Math.floor(rnd() * 6)]);
      const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(...q[k]);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  return tris(pos, col);
}

/** Dressmaker's scissors stood on their points, handles up, taller than anything: there is room to go between the blades. */
function scissors() {
  const p = [P(cyl, 0xd8def0, 0, 4.4, 0.1, 0.36, 0.3, 0.36, null, PI / 2)];
  for (const s of [1, -1]) {
    p.push(P(GEO.cone4, 0xaab6d0, s * 0.62, 2.3, s * 0.06, 0.7, 4.8, 0.14, null, PI, 0, s * 0.24));
    p.push(P(GEO.box, 0x8894b4, -s * 0.5, 5.4, s * 0.06, 0.32, 2.2, 0.18, null, 0, 0, s * 0.26));
    p.push(P(new THREE.TorusGeometry(0.85, 0.17, 8, 24), 0x39456e, -s * 1.15, 7.2, s * 0.06, 1, 1.25, 1, null, 0, 0, s * 0.26));
  }
  return p;
}

/** A thimble, mouth down. */
function thimble() {
  const p = [lathe([[0.86, 0, 0x9aa4bc], [0.9, 0.06, 0xaab4cc], [0.9, 0.2, 0xaab4cc], [0.82, 0.26, 0x7f8aa6], [0.72, 1.2, 0xa4aec8], [0.62, 1.5, 0xb6c0d8], [0.34, 1.66, 0xb6c0d8], [0, 1.7, 0xb6c0d8]], 28).toNonIndexed()];
  for (let j = 0; j < 5; j++) {
    const y = 0.46 + j * 0.19;
    const r = 0.815 - (y - 0.26) * 0.108;
    for (let i = 0; i < 18; i++) {
      const a = ((i + (j % 2) / 2) / 18) * TAU;
      p.push(P(GEO.ico, 0x5a6480, Math.sin(a) * r, y, Math.cos(a) * r, 0.1, 0.1, 0.03, null, 0, a, 0));
    }
  }
  return p;
}

const HOLE = 0.31; // how far a button's holes are from its middle, for a button 1 across the half
/** A coat button facing +z, with real holes in it: its middle, and its rim. */
function button(color) {
  const s = new THREE.Shape().absarc(0, 0, 0.92, 0, TAU);
  for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) s.holes.push(new THREE.Path().absarc(x * HOLE, y * HOLE, 0.19, 0, TAU, true));
  return [P(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false, curveSegments: 20 }), color, 0, 0, -0.05, 1, 1, 1), P(new THREE.TorusGeometry(0.93, 0.11, 8, 36), mix(color, 0xffffff, 0.15), 0, 0, 0, 1, 1, 1)];
}
/** ... `size` across the half, stood on edge at (x, z), turned `yaw` and leaning back `lean`. The dark line goes round the rim alone. */
function stand(s, color, size, x, z, yaw = 0, lean = 0) {
  return button(color).map((g, i) => s.prop(g.rotateX(-lean).rotateY(yaw), { ink: i > 0, at: [x, size * 1.03 * Math.cos(lean), z], scale: size }));
}

/** A dressmaker's pin standing in the floor. */
const pin = (x, z, h, lean, color) => [P(GEO.cyl6, 0xb8c2d8, x + Math.sin(lean) * h * -0.5, h / 2, z, 0.07, h, 0.07, null, 0, 0, lean), P(GEO.ico1, color, x - Math.sin(lean) * h, Math.cos(lean) * h, z, 0.42, 0.42, 0.42)];

/** A ribbon tied in a bow, its knot at the origin, facing +z. */
function bow(color) {
  const p = [P(GEO.ico1, mix(color, 0xffffff, 0.12), 0, 0, 0.08, 0.42, 0.4, 0.4)];
  for (const s of [1, -1]) {
    p.push(P(new THREE.TorusGeometry(0.42, 0.15, 7, 18), color, s * 0.62, 0.14, 0, 1.25, 0.78, 2, { glow: 0.1 }, 0, 0, s * 0.36));
    p.push(P(GEO.cone4, mix(color, 0x000000, 0.12), s * 0.36, -0.52, 0, 0.62, 1.15, 0.2, { glow: 0.1 }, 0, 0, s * 0.5));
  }
  return p;
}

/** The middle of the ball: thread wound every way there is, a metre across the half, and a few turns further out to hold everybody in. */
function yarnBall(color, rnd) {
  const p = [P(new THREE.IcosahedronGeometry(0.97, 3), mix(color, 0x000000, 0.45), 0, 0, 0, 1, 1, 1)];
  for (let i = 0; i < 46; i++) p.push(P(new THREE.TorusGeometry(1, 0.035, 4, 40), mix(color, 0x000000, rnd() * 0.4), 0, 0, 0, 1, 1, 1, { glow: 0.12 }, rnd() * PI, rnd() * PI, 0));
  for (let i = 0; i < 17; i++) p.push(P(new THREE.TorusGeometry(1.17, 0.008, 4, 56), color, 0, 0, 0, 1, 1, 1, { glow: 0.6 }, rnd() * PI, rnd() * PI, 0));
  return p;
}

// ------------------------------------------------------------------ the doll

/** Bobbin at (x, z), with nothing left of what the last shot had her doing. */
function doll(s, x, z, yaw) {
  const h = s.hero;
  h.auto = false;
  h.hand('L', null).hand('R', null).look();
  return h.place(x, z, yaw);
}

/** Her braids go with her head. */
function braids(r) {
  const v = V(0, 0.28, -0.1).applyEuler(r.head.rotation);
  r.tail.position.set(v.x, 0.58 + v.y, v.z);
  r.tail.rotation.set(r.head.rotation.x * 0.5 + 0.1, r.head.rotation.y * 0.7, r.head.rotation.z * 0.6);
}

const _n = new THREE.Quaternion();
/** Turn the needle in her fist to point along `dir`, as her chest sees it (null: straight out ahead of the fist). */
function aim(r, dir) {
  r.needle.quaternion.identity();
  if (dir) r.needle.quaternion.setFromUnitVectors(V(0, 0, 1), V(...dir).normalize()).premultiply(_n.copy(r.armR.quaternion).multiply(r.foreR.quaternion).invert());
}

/** Sat on the floor like something dropped there. `o` is laid over it: tilt, nod and turn move the head. */
function slump(h, o = {}) {
  const { tilt = 0.5, nod = 0.2, turn = 0.12, needle = null, ...more } = o;
  h.plant = false;
  h.pose({ drop: 0.69, lean: -0.18, roll: 0, twist: 0, head: 0, legL: 1.46, legR: 1.4, kneeL: 0.08, kneeR: 0.16, splay: 0.3, armL: -0.1, armR: -0.05, sprL: 0.3, sprR: 0.34, elbL: 0.25, elbR: 0.2, tail: 0, ...more }, 1, 1e4);
  h.look(turn, nod, tilt);
  h.onPose = (r) => {
    r.body.children[0].rotation.x = -1; // her skirt lies over her knees
    braids(r);
    aim(r, needle);
  };
}

/** On her feet, the needle pointing along `needle`. */
function stood(h, joints = {}, needle = null) {
  h.plant = true;
  h.pose({ lean: 0, roll: 0, twist: 0, head: 0, legL: 0.06, legR: -0.06, kneeL: 0, kneeR: 0, splay: 0.06, armL: 0.1, armR: 0.1, sprL: 0.16, sprR: 0.16, elbL: 0.3, elbR: 0.3, tail: 0, ...joints }, 1, 1e4);
  h.onPose = (r) => {
    r.body.children[0].rotation.x = 0;
    braids(r);
    aim(r, needle);
  };
}

/** The eye of her needle, in the world. */
const eye = (h) => h.point('needle', [0, 0, -0.19]).toArray();

// ------------------------------------------------------------------ the thread

/** Draw a line of thread through `pts`. It is a little finer close to the lens and thicker far off, so that it can be followed all the way. */
function sew(s, pts, w = 0.03) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const far = Math.hypot(a[0] - s.cam.pos.x, a[1] - s.cam.pos.y, a[2] - s.cam.pos.z);
    strand(s.batch, ...a, ...b, w * clamp(far / 4, 0.35, 2.3), s.yarn);
  }
}

/** A point on a creature, given as if it were a metre tall and facing +z, in the world. */
const on = (m, x, y, z) => V(x, y, z).multiplyScalar(m.scale).applyEuler(new THREE.Euler(m.pitch, m.yaw, m.roll, 'YXZ')).add(V(m.x, m.y, m.z));

/** The small one dressed as she likes it: a bow on its head, and a button sewn on where one eye was. */
function dress(s) {
  const m = s.tot;
  s.knot.position.copy(on(m, 0.1, 1.04, 0.12));
  s.knot.rotation.set(m.pitch - 0.2, m.yaw, m.roll + 0.2, 'YXZ');
  s.knot.scale.setScalar(0.42 * m.scale);
  s.patch.position.copy(on(m, -0.24, 0.81, 0.55));
  s.patch.rotation.set(m.pitch - 0.15, m.yaw - 0.35, m.roll, 'YXZ');
  s.patch.scale.setScalar(0.19 * m.scale);
}

// what the thread goes round on its way to her: a creature [type, x, z, yaw, scale, the loop's radius], or a point it goes through
const TIED = [
  ['grub', 0.98, 0.3, 0, 0.68, 0.46],
  ['spitter', 4.2, 0.9, -0.5, 1, 0.66],
  [6.9 + HOLE * 1.85, 1.9 - HOLE * 1.85, -2.6],
  ['bloat', 5.0, -6.9, 0.4, 1, 0.86],
  [2.4, 0.4, -8.9],
  ['brute', -1.9, -10.9, 0.3, 1, 1.35],
];
const DEN = [-4.7, -7.1, 2.16]; // where she waits, in the dark: x, z, and the way she faces

/** The thread as she left it: off the reel, round every ankle in the room, and up to `end`, the needle in her hand. */
function lay(end) {
  const pts = [[1.2, 1.1, -1.35], [1.75, 0.3, -0.75], [1.9, 0.04, -0.2]];
  const spot = (w) => (typeof w[0] === 'string' ? [w[1], w[2]] : [w[0], w[2]]);
  TIED.forEach((w, i) => {
    if (typeof w[0] !== 'string') return pts.push(w);
    const [, x, z, , , r] = w;
    const next = TIED[i + 1] ? spot(TIED[i + 1]) : DEN;
    const prev = pts[pts.length - 1];
    // once round, the way that carries it on to the next
    const a0 = Math.atan2(prev[0] - x, prev[2] - z);
    const way = i % 2 ? -1 : 1;
    const turn = (Math.atan2(next[0] - x, next[1] - z) - a0) * way;
    const sweep = (((turn % TAU) + TAU) % TAU) + TAU;
    const m = Math.round(sweep / 0.7);
    for (let k = 0; k <= m; k++) {
      const a = a0 + (way * sweep * k) / m;
      pts.push([x + Math.sin(a) * r, 0.05 + 0.06 * (k / m), z + Math.cos(a) * r]);
    }
    if (typeof (TIED[i + 1] || [''])[0] === 'string') pts.push([(x + next[0]) / 2 + 0.4, 0.04, (z + next[1]) / 2]);
  });
  pts.push([DEN[0] + 0.9, 0.04, DEN[1] - 0.9], [DEN[0] + 0.5, 0.3, DEN[1] - 0.42], end);
  const n = pts.length * 7;
  return Array.from({ length: n + 1 }, (_, i) => path(i / n, pts));
}

// The music box of the first shot is running down: when its beat `b` falls, and which beat it is on after `t` seconds.
const wound = (b) => 0.33 * b + 0.014 * b * b;
const beatAt = (t) => (Math.sqrt(0.33 ** 2 + 0.056 * t) - 0.33) / 0.028;

// The lens goes where the needle went. The run takes BARS bars of a waltz, each quicker than the
// last, and passes something on the first beat of every one: the picture and the music share this.
const HOLD = 0.62; // s the empty place is held on first
const BARS = 5;
const RUN = 2.95;
const V0 = 0.95;
const ACC = (2 * (BARS - V0 * RUN)) / RUN ** 2;
/** Bars gone by `t` seconds into the run, and when bar `n` falls. */
const barsAt = (t) => V0 * t + (ACC * t * t) / 2;
const timeOf = (n) => (Math.sqrt(V0 * V0 + 2 * ACC * n) - V0) / ACC;
// where the lens is, and what it looks at, every half bar
const RIDE = [[1.0, 0.95, 5.2], [3.1, 0.6, 4.0], [5.6, 0.62, 2.7], [6.4, 1.2, 0.3], [6.33, 1.42, -2.6], [5.9, 0.9, -4.6], [4.2, 0.6, -5.4], [3.3, 0.62, -7.4], [2.3, 0.75, -8.9], [-0.2, 0.95, -9.0], [-3.2, 1.36, -8.1]];
const GAZE = [[0.42, 0.72, 0], [3.9, 0.85, 0.7], [5.8, 1.0, -1.0], [6.4, 1.4, -3.4], [5.6, 0.9, -6.4], [5.0, 0.7, -7.0], [2.6, 0.8, -8.6], [0.6, 0.9, -9.4], [-1.9, 1.0, -10], [-3.6, 1.1, -8.4], [DEN[0] - 0.05, 1.36, DEN[1]]];

// ------------------------------------------------------------------ the ball

const R = 2.75;
const BALL = [0.6, 3.35, -2.3]; // where it lands
const ASIDE = [2.5, 3.35, -2.3]; // ... and where it stands afterwards, clear of her head
const SEAT = 3.3; // she sits down in front of it (z)
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Everybody on their way (k: 0 to 1) from where they stood to their places on the ball. `squash` flattens it as it lands. */
function gather(s, k, squash = 0, at = BALL) {
  const up = at[1] + 1.3 * (1 - ease.in3(span(k, 0.8, 1))) * span(k, 0.2, 0.8);
  const sy = 1 - squash;
  const sx = 1 + squash * 0.5;
  s.core.visible = k > 0.5;
  s.core.position.set(at[0], up - R * squash, at[2]);
  s.core.scale.set(R * sx, R * sy, R * sx).multiplyScalar(ease.out(span(k, 0.45, 0.9)));
  s.core.rotation.y = (1 - k) * 5;
  for (const m of s.all) {
    const e = ease.in(span(k, m.late * 0.3, 0.82 + m.late * 0.18));
    m.x = lerp(m.home[0], at[0] + m.out.x * R * sx, e);
    m.y = lerp(m.home[1], up - R * squash + m.out.y * R * sy - m.h * m.scale * 0.5, e) + arc(e) * (0.4 + m.late);
    m.z = lerp(m.home[2], at[2] + m.out.z * R * sx, e);
    _e.setFromQuaternion(_q.setFromAxisAngle(V(0, 1, 0), m.facing).slerp(m.turn, ease.io(span(e, 0, 0.8))), 'YXZ');
    [m.pitch, m.yaw, m.roll] = [_e.x, _e.y, _e.z];
  }
}

/** The thread through all of them: from ankle to ankle, and round each while its feet are on the floor. */
function web(s, hand) {
  const at = s.all.map((m) => [m.x, m.y + 0.16, m.z]);
  for (const [a, b] of s.pairs) sew(s, [at[a], at[b]]);
  sew(s, [hand, at[s.all.indexOf(s.last)]]);
  s.all.forEach((m, i) => {
    if (m.y > m.home[1] + 0.1) return;
    sew(s, [0, 1, 2, 3, 4, 5, 6].map((n) => [at[i][0] + Math.sin((n / 6) * TAU) * m.ankle, 0.16, at[i][2] + Math.cos((n / 6) * TAU) * m.ankle]));
  });
}

/** The bow on top of it, `k` of the way tied. */
function tie(s, k) {
  s.bow.position.set(BALL[0], BALL[1] + R * 0.9, BALL[2] + R * 0.95);
  s.bow.rotation.set(-0.1, 0, 0.08);
  s.bow.scale.setScalar(Math.max(0.01, 1.7 * k));
}

/** A wink of light at the point `p`, `k` of the way through opening and shutting. */
function wink(s, p, k, size) {
  if (k <= 0 || k >= 1) return;
  const l = arc(k) * size;
  s.batch.add('glint', p.x, p.y, p.z, l, l, l, 0, Math.atan2(s.cam.pos.x - p.x, s.cam.pos.z - p.z), 0.7 * k, 0xffffff);
}

/** Dust in the moonlight round (x, z). */
function motes(s, x, z, n) {
  for (let i = 0; i < n; i++) {
    const y = 0.2 + s.rnd() * 3.4;
    s.fx.puff(x + (s.rnd() - 0.5) * 6 + LEAN[0] * y, y, z + (s.rnd() - 0.5) * 5 + LEAN[1] * y, 0x8ea4dc, (s.rnd() - 0.5) * 0.12, -0.05 - s.rnd() * 0.05, (s.rnd() - 0.5) * 0.12, 7, 0, 0.03 + s.rnd() * 0.03);
  }
}

// ------------------------------------------------------------------ the card

const COLORS = { bg: 0x4a66b4, bg2: 0x18204e, slab: 0xf3e6c8, slab2: 0xe6d4aa, name: 0xffffff, name2: 0xf6dfb4, edge: 0x11142c, band: 0xc32235, tag: 0xfff3da };
const CLOTHS = [0xf6ead0, 0xc3d2ee, 0xf0cbc6, 0xf4e0a8, 0xcfe0ce];

/** Her side of the card: a quilt cut on the slant of its edge, and a hoop with plain linen stretched in it, round (hx, hy), for her to stand against. */
function patchwork(L, t, hx, hy) {
  const narrow = L.w < 62; // then splash.js puts the words under her, and there is no edge
  const lean = narrow ? 0 : 17 / 52; // how the edge slopes
  const x0 = narrow ? -L.w * 1.1 : L.w * 0.02 + (1 - ease.out5(span(t, 0, 0.42))) * L.w * 1.4;
  const D = 17.5;
  const at = (i, y) => [x0 + i * D + y * lean, y];
  const seam = (a, b) => {
    const p = (k, n) => lerp(a[n], b[n], k);
    for (let k = 0.05; k < 1; k += 0.2) L.stroke(p(k, 0), p(k, 1), p(k + 0.09, 0), p(k + 0.09, 1), 0.5, 0x8a7a68, { alpha: 0.75 });
  };
  for (let j = 0; j < 6; j++) {
    const y = -52 + j * D;
    for (let i = 0; at(i, y)[0] < L.w + 4; i++) {
      const c = (i + j * 2) % 5;
      L.poly([...at(i, y), ...at(i + 1, y), ...at(i + 1, y + D), ...at(i, y + D)], CLOTHS[c], { fan: true });
      if (c === 1) for (let k = 0; k < 9; k++) L.circle(...at(i + 0.22 + (k % 3) * 0.28, y + D * (0.22 + Math.floor(k / 3) * 0.28)), 0.9, 0xffffff, { alpha: 0.7 });
      seam(at(i + 0.07, y), at(i + 0.07, y + D));
      seam(at(i, y + 1.3), at(i + 1, y + 1.3));
    }
  }
  if (!narrow) for (let y = -52; y < 52; y += 4) L.poly([...at(0.02, y), ...at(0.02, y + 4), at(0, y + 2)[0] - 2.4, y + 2], CLOTHS[0], { fan: true }); // pinking shears
  const r = (narrow ? 34 : 41) * ease.back(span(t, 0.12, 0.5));
  if (r <= 0) return;
  // the hoop, and the brass screw that tightens it
  L.at(hx + Math.cos(1.05) * (r + 4.6), hy + Math.sin(1.05) * (r + 4.6), { rot: 1.05 - PI / 2 }, () => L.rect(-4.2, -3, 8.4, 6.4, 0x11142c).rect(-3.4, -2.2, 6.8, 4.8, 0xd8a94a).rect(-0.5, -2.2, 1, 4.8, 0x11142c).rect(-6.4, -0.4, 3, 2.4, 0x11142c).rect(-5.8, 0.1, 2.4, 1.4, 0xf3d88a));
  L.circle(hx, hy, r + 3.6, 0x11142c).circle(hx, hy, r + 2.8, 0xc79a5c).circle(hx, hy, r + 0.8, 0x8a6234).circle(hx, hy, r, 0xfff7e4);
}

/** Her name, sewn on: the thread goes over one letter and under the next, and up to the needle in her hand. */
function sewnOn(L, t, s) {
  // the line under the name is on a ribbon, stitched along both sides: the longest thing of that colour
  const long = (o) => Math.hypot(o.pts[0][2] - o.pts[0][0], o.pts[0][3] - o.pts[0][1]);
  const ribbon = L.ops.filter((o) => o.color === COLORS.band).sort((a, b) => long(b) - long(a))[0];
  if (ribbon) {
    const q = ribbon.pts[0]; // its corners, from the bottom left, round
    const p = (u, v) => [0, 1].map((n) => lerp(lerp(q[n], q[n + 2], u), lerp(q[n + 6], q[n + 4], u), v));
    const n = Math.round(long(ribbon) / 4);
    for (const v of [0.13, 0.9]) for (let i = 0; i < n; i++) L.stroke(...p((i + 0.2) / n, v), ...p((i + 0.75) / n, v), 0.5, 0xfff3da, { alpha: 0.75 });
  }
  // where the six letters have landed: the same letters flat, 1 high, and what puts them on the screen
  const name = L.ops.filter((o) => o.color === COLORS.name);
  if (t < 0.95 || name.length < 6) return;
  const flat = letters('BOBBIN', 1, 0.5);
  const corner = (i, up) => {
    const c = flat[i].contours[0];
    let k = 0;
    for (let n = 2; n < c.length; n += 2) if (c[n] - up * c[n + 1] < c[k] - up * c[k + 1]) k = n;
    return [c[k], c[k + 1], name[i].pts[0][k], name[i].pts[0][k + 1]];
  };
  const [o, far, top] = [corner(0, -1), corner(5, -1), corner(0, 1)];
  const put = (x, y) => [2, 3].map((n) => o[n] + ((x - o[0]) / (far[0] - o[0])) * (far[n] - o[n]) + ((y - o[1]) / (top[1] - o[1])) * (top[n] - o[n]));
  // a point every so often along the thread, and whether it is in sight there
  const pts = [];
  for (const l of flat) {
    const over = [0, 2, 5].includes(l.i);
    const hole = l.ch === 'O' ? l.contours[1].filter((v, i) => i % 2 === 0) : [0]; // it is seen through this
    for (let k = 0; k <= 1; k += 1 / 32) {
      const x = l.x + l.w * k;
      pts.push([...put(x, 0.5 + 0.08 * Math.sin(x * 3.1 - 1.2)), over || k === 0 || k === 1 || (x > Math.min(...hole) && x < Math.max(...hole))]);
    }
  }
  if (L.w >= 62) {
    const a = pts[pts.length - 1];
    const b = s.star.point('needle', [0, 0, -0.19]).project(s.camera);
    const sag = lerp(15, 5, ease.spring(span(t, 1.6, 2.4)));
    for (let k = 0.05; k <= 1.001; k += 0.05) pts.push([lerp(a[0], b.x * L.w, k), lerp(a[1], b.y * 50, k) - 4 * sag * k * (1 - k), true]);
  }
  const drawn = pts.slice(0, Math.ceil(pts.length * span(t, 0.95, 1.6)));
  for (const [w, color] of [[2.3, 0x11142c], [1.4, s.yarn]]) for (let i = 1; i < drawn.length; i++) if (drawn[i][2] && drawn[i - 1][2]) L.stroke(drawn[i - 1][0], drawn[i - 1][1], drawn[i][0], drawn[i][1], w, color);
}

export default {
  id: 'bobbin',
  name: 'BOBBIN',
  line: 'TIES UP LOOSE ENDS!',
  bpm: 160,
  set: { floor: null, look: NIGHT },

  build(s) {
    const skin = skinOf('bobbin', s.hero.pm.skin);
    const look = { ...s.ch.look, ...(skin && skin.look) };
    s.yarn = mix(look.yarn, 0x000000, 0.08);
    COLORS.band = mix(look.yarn, 0x000000, 0.18); // the ribbon on the card is dyed to match
    const { rnd } = s;
    s.reel = s.prop(reel(s.yarn));
    s.beam = s.prop(new THREE.Mesh(beams(), light()));
    s.room = [
      s.reel,
      ...stand(s, 0xd0a860, 1.85, 6.9, -2.6),
      ...stand(s, 0x7f93c4, 1, -4.1, 0.5, 0.5, 0.42),
      s.prop(boards(rnd), { ink: false, mat: plain() }),
      s.prop(roof(), { mat: cloth() }),
      s.beam,
      s.prop(gable(), { ink: false, mat: plain() }),
      s.prop(trunk(), { at: [-9.3, 0, -7.1], yaw: 0.35 }),
      s.prop(quilt(4, [[0.2, 3.98], [1.1, 3.98], [1.75, 3.96], [2.0, 3.4], [2.02, 2.7], [2.03, 2.0], [2.06, 1.3], [2.12, 0.6], [2.4, 0.1], [3.1, 0.05], [3.8, 0.08], [4.5, 0.04]], rnd), { at: [-8.6, 0, -7.1], yaw: 0.35, ink: false, mat: cloth() }),
      s.prop(scissors(), { at: [2.4, 0, -8.9], yaw: 0.95, scale: 0.82 }),
      s.prop(thimble(), { at: [3.4, 0, -3.4] }),
      s.prop([pin(-4.6, -1.2, 2.3, 0.12, 0xe9e0c8), pin(-5.3, -0.5, 1.9, -0.2, 0xe58aa0), pin(8.6, 0.4, 2, -0.1, 0xe58aa0)]),
    ];
    s.slit = s.spot({ color: 0xc8d4ff, power: 0, beam: 0 });

    // the small one that finds her, and the others the thread goes round
    s.tied = TIED.filter((w) => typeof w[0] === 'string').map(([type, x, z, yaw, scale]) => s.mob(type, { x, z, yaw, scale, home: [x, z, yaw] }));
    s.tot = s.tied[0];
    s.extra = s.mob('skitter');
    s.bow = s.prop(bow(s.yarn));
    s.knot = s.prop(bow(s.yarn));
    s.patch = s.prop([button(look.button), [0.78, -0.78].map((a) => P(GEO.box, s.yarn, 0, 0, 0.08, 0.9, 0.13, 0.08, { glow: 0.4 }, 0, 0, a))], { ink: false });

    // everybody else, in rough rows with the big ones at the back: where each stands, and its place
    // on the ball, facing out (nobody sees the back of it)
    const kinds = ['grub', 'grub', 'spitter', 'grub', 'skitter', 'bloat', 'grub', 'wisp', 'grub', 'skitter', 'spitter'];
    s.all = [];
    for (let i = 0; i < 72; i++) {
      const row = Math.floor(i / 9);
      const x = ((i % 9) - 4) * 2.15 + (row % 2) * 0.9 - 0.45 + (rnd() - 0.5) * 0.7;
      const z = 2.3 - row * 1.75 + (rnd() - 0.5) * 0.6;
      const big = row === 7;
      // (clear of the reel, and of her head as the lens sees it)
      if (Math.hypot(x - 0.5, z + 1.75) < 1.9 || Math.hypot(x + 2.2, z - 1) < 1.5 || (big && i % 2)) continue;
      const m = s.mob(big ? 'brute' : kinds[i % kinds.length], { x, z, scale: big ? 0.85 : 0.95 + rnd() * 0.25, facing: rnd() * TAU, late: rnd(), ankle: big ? 0.9 : 0.55 });
      m.home = [x, m.y, z];
      s.all.push(m);
    }
    s.all.forEach((m, i) => {
      const z = 1 - ((i + 0.5) / s.all.length) * 1.4;
      const r = Math.sqrt(1 - z * z);
      m.out = V(Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r, z);
      m.turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(m.out.y), Math.atan2(m.out.x, z), (rnd() - 0.5) * 2.4, 'YXZ'));
    });
    // the thread joins each to its two nearest neighbours
    s.pairs = s.all.flatMap((m, i) => s.all.map((n, j) => [i, j, Math.hypot(m.x - n.x, m.z - n.z)]).filter((q) => q[1] > i).sort((a, b) => a[2] - b[2]).slice(0, 2));
    const near = (m) => Math.hypot(m.x + 4.6, m.z - 2);
    s.last = s.all.reduce((a, m) => (near(m) < near(a) ? m : a));
    s.core = s.prop(yarnBall(s.yarn, rnd));
  },

  shots: [
    // ---- 0. somebody has left a doll in the attic
    {
      len: 1.85,
      start(s) {
        s.only(s.hero, s.room, s.tied);
        s.tied[2].visible = false; // it would be in the others' way
        s.reel.position.set(0.5, 1.4, -1.75);
        s.reel.rotation.set(0, -0.62, 0);
        s.beam.material.opacity = 1;
        slump(doll(s, 0, 0, 0.1));
        s.hero.settle();
        for (const m of s.tied) [m.x, m.z, m.yaw] = m.home;
        motes(s, 0, 1.6, 60);
        s.extra.visible = true;
      },
      play(s, t) {
        slump(s.hero);
        // the small one hops up to it in time with the music box; the others are nosing about
        Object.assign(s.tot, { x: lerp(2.5, 1.35, t / 1.85), z: 0.5, yaw: -1.5, y: arc(beatAt(t) % 1) * 0.12 });
        Object.assign(s.tied[1], { x: 3.5, z: -0.2, yaw: -0.9 + 0.5 * wob(t, 0.4), pitch: 0.12 });
        Object.assign(s.tied[3], { x: -3.9, z: -8.6, yaw: 0.5 + 0.12 * t });
        Object.assign(s.extra, { x: -2.9 + t * 0.5, z: 2.7, yaw: 1.5, walk: 0.01 });
        s.cam.set([1.6, 1.2, 10.5 - t * 0.5], [0, 1.7, 0], 34);
        s.cam.hand = 0.5;
      },
    },
    // ---- 1. it is only a doll
    {
      len: 2.3,
      start(s) {
        s.only(s.hero, s.room, s.tied);
        slump(doll(s, 0, 0, 0.1));
        s.hero.settle();
        s.beam.material.opacity = 0.4;
        motes(s, 0, 1, 40);
      },
      cues: [[0.5, (s) => s.sfx('poof', 0.6, 1.2).hit('pop', 0.5, 0.8).fx.dust(0.42, 0.5, 0.25, 5, 0.7, 0.5, 0.3, 0.6)]],
      play(s, t) {
        const k = stepped(t, 12);
        // prodded, she rocks and her head rolls over to the other side; and later, all by itself, it comes up
        const flop = ease.spring(span(k, 0.5, 1.3));
        const up = span(k, 1.65, 1.9);
        slump(s.hero, { roll: -0.16 * flop, armL: 0.42, sprL: 0.1, elbL: 0.35, lean: lerp(-0.18, -0.1, up), tilt: lerp(lerp(0.45, -0.4, flop), 0.14, up), nod: lerp(0.2, 0, up), turn: lerp(0.12, 0.14, up) });
        wink(s, s.hero.point('head', [-0.1, 0.24, 0.22]), span(t, 1.85, 2.15), 0.3);
        const m = s.tot;
        m.x = key(t, [[0, 1.2], [0.36, 1.26, 'out'], [0.5, 0.82, 'in'], [0.75, 0.98, 'out'], [1.1, 0.98], [1.35, 1.12]]);
        m.y = arc(span(t, 0.34, 0.66)) * 0.24;
        m.z = 0.16;
        m.yaw = key(t, [[0, -1.35], [1.1, -1.35], [1.32, 0.1, 'out3'], [1.45, 0.1], [1.65, 1.2, 'io']]);
        m.pitch = key(t, [[0, 0], [0.36, -0.22, 'out'], [0.5, 0.1, 'in'], [0.75, 0, 'out']]);
        s.cam.set([1.0, 0.95, 5.2], [0.42, 0.72, 0], lerp(26, 24.5, ease.io(span(t, 1.6, 2.3))));
      },
    },
    // ---- 2. she has gone, and there is a thread: after it, all round the room, to the hand that holds it
    {
      len: HOLD + RUN + 1.1,
      start(s) {
        s.only(s.hero, s.room, s.tied);
        s.beam.material.opacity = 0.4;
        for (const m of s.tied) [m.x, m.z, m.yaw] = m.home;
        const h = doll(s, ...DEN);
        stood(h, {}, [0.05, 1, 0.12]);
        h.hand('R', [-0.24, 0.36, 0.42], { pole: [-0.6, -1, 0.1] });
        h.settle();
        h.shade(0x0a1028);
        s.laid = lay(eye(h));
      },
      cues: [[HOLD + timeOf(4.7), (s) => s.light(DARK)], [HOLD + RUN, (s) => s.hero.shade(null)]],
      play(s, t) {
        const h = s.hero;
        const run = clamp(t - HOLD, 0, RUN);
        s.reel.rotation.z = -(t * 0.8 + Math.max(0, t - 0.4) ** 2 * 2.2);
        // the small one looks for her, and then at its foot; the rest find out as it goes by
        const m = s.tot;
        m.yaw = key(t, [[0, 0.6], [0.16, -1.2, 'out3'], [0.42, -1.2], [0.56, -0.2]]);
        m.y = arc(span(t, 0.12, 0.34)) * 0.22;
        m.pitch = key(t, [[0.42, 0], [0.58, 0.4]]);
        [1, 3, 4.6].forEach((n, i) => {
          const b = s.tied[i + 1];
          b.y = arc(span(run, timeOf(n) - 0.25, timeOf(n) + 0.05)) * 0.3;
          b.pitch = 0.22 * span(run, timeOf(n) - 0.5, timeOf(n) - 0.2);
        });
        const n = barsAt(run) / BARS;
        s.cam.set(path(n, RIDE), path(n, GAZE), key(t, [[HOLD, 24.5], [HOLD + 0.6, 58, 'io'], [HOLD + RUN - 0.45, 66, 'linear'], [HOLD + RUN, 36, 'out3']]));
        sew(s, s.laid);
        s.speed = 0.7 * span(t, HOLD + 1.2, HOLD + RUN - 0.3) * (1 - span(t, HOLD + RUN - 0.25, HOLD + RUN));
        // ... a hand, and then a face, and the other hand up to it for a giggle
        const there = t - HOLD - RUN;
        const face = span(stepped(there, 12), 0.42, 0.68);
        const giggle = Math.abs(Math.sin(span(there, 0.62, 1.1) * 3 * PI));
        stood(h, { lean: lerp(0, 0.2, face) + 0.07 * giggle }, [0.05, 1, 0.12]);
        h.hand('L', [lerp(0.5, 0.13, face), lerp(-0.5, 0.05, face), lerp(0.1, 0.27, face)], { space: 'head', pole: [1, -0.5, 0.2] });
        h.look(0, lerp(0.3, -0.16, face) + 0.12 * giggle, 0.28 * face);
        wink(s, h.point('needle', [0, 0, lerp(0.1, 0.42, span(there, 0.1, 0.4))]), span(there, 0.1, 0.4), 0.22);
        s.slit.from.set(-2.1, 3.6, -9.6);
        s.slit.at.copy(h.point('foreR', [-0.1, -0.29, 0])).lerp(h.point('head', [0, 0.1, 0.1]), 0.75 * face);
        s.slit.light.angle = lerp(0.05, 0.17, face);
        s.slit.power = there < 0 ? 0 : 3;
      },
    },
    // ---- 3. one tug
    {
      len: 2.4,
      start(s) {
        s.light(NIGHT);
        s.only(s.hero, s.room, s.all, s.tot);
        s.slit.power = 0;
        s.beam.material.opacity = 0.35;
        s.reel.rotation.z = 0;
        const h = doll(s, -1.35, 5.3, 0.12);
        stood(h);
        h.settle();
        Object.assign(s.tot, { x: 0.35, z: 5.1, y: 0, yaw: PI, pitch: 0 });
        // from here on they are thrown about, and turn about their middles
        for (const m of s.all) Object.assign(m, { air: true, grav: 0, vx: 0, vy: 0, vz: 0, spin: [0, 0, 0], after: 'on' });
      },
      cues: [
        [1.05, (s) => s.impact(0.1).hit('impact', 1).hit('boom', 1).cam.shake(1)],
        [1.06, (s) => {
          s.fx.ring(BALL[0], 0.05, BALL[2], 1.5, 9, 0.5, 0x8ea4dc);
          for (let a = 0; a < TAU; a += 0.35) s.fx.dust(BALL[0] + Math.sin(a) * 2.4, 0.1, BALL[2] + Math.cos(a) * 2.4, 3, 3.4, 1.5, 1.5, 0.8);
        }],
        [1.3, (s) => (s.bow.visible = true)],
      ],
      play(s, t) {
        const h = s.hero;
        const tug = span(stepped(t, 12), 0.42, 0.58);
        const turn = span(stepped(t, 12), 1.75, 2);
        stood(h, { twist: lerp(-0.25, 0.3, tug), roll: lerp(0.1, -0.08, tug), lean: lerp(-0.04, 0.12, tug), legL: 0.25, legR: -0.15, kneeL: 0.2 * tug, splay: 0.12, armL: lerp(0.1, -0.3, tug), sprL: 0.35, elbL: 0.6 }, [lerp(-0.3, -0.9, tug), lerp(1, 0.25, tug), 0.4]);
        h.hand('R', [lerp(-0.52, -0.3, tug), lerp(0.86, -0.04, tug), lerp(0.24, 0.44, tug)]);
        h.look(lerp(0, 0.65, turn), lerp(0, 0.12, turn), lerp(0.16, 0.3, turn));
        h.pos.y = arc(span(t, 1.07, 1.27)) * 0.1; // the floor jumps, and so do they
        s.tot.y = arc(span(t, 1.07, 1.33)) * 0.24;
        const squash = t < 1.05 ? 0 : 0.16 * Math.exp(-(t - 1.05) * 6) * Math.cos((t - 1.05) * 17);
        gather(s, span(t, 0.5, 1.05), squash);
        s.reel.visible = t < 1.05;
        web(s, eye(h));
        tie(s, ease.back(span(t, 1.3, 1.54)));
        s.tot.yaw = key(t, [[0, PI], [1.5, PI], [1.72, 1.5 * PI + 0.2, 'io']]);
        const down = ease.io3(span(t, 0.45, 1.05));
        s.cam.set([lerp(-0.3, -0.45, down), lerp(3.5, 0.75, down), lerp(10.4, 9.9, down)], [-0.15, lerp(0.4, 2.85, down), 0], lerp(45, 50, down));
      },
    },
    // ---- 4. the same place, and the doll has a toy
    {
      len: 2.28,
      start(s) {
        s.light(DIM);
        s.only(s.hero, s.room, s.all, s.tot, s.core, s.knot, s.patch);
        s.reel.visible = false;
        s.beam.material.opacity = 0.4;
        slump(doll(s, 0, SEAT, 0.1));
        s.hero.settle();
        gather(s, 1, 0, ASIDE);
        motes(s, 0.4, SEAT + 1, 40);
      },
      play(s, t) {
        const h = s.hero;
        const k = stepped(t, 12);
        const m = s.tot;
        Object.assign(m, { x: 0.22, y: 0.2, z: SEAT + 0.38, yaw: 0.22, pitch: 0, phase: 0, scale: 0.4 });
        dress(s);
        // she draws one long stitch through; and then she sees who is looking
        const pull = ease.io(span(k, 0.1, 0.8));
        const up = span(k, 0.95, 1.12);
        const cock = span(k, 1.5, 1.68);
        const yank = ease.in(span(t, 1.88, 2.08));
        slump(h, { lean: lerp(0.28, 0, up), tilt: lerp(lerp(0.1, 0.25, pull), lerp(-0.12, 0.26, cock), up), nod: lerp(0.28, -0.05, up), turn: lerp(0.25, 0.1, up), needle: [-0.7, 0.75, 0.2] });
        h.hand('R', [lerp(0.04, -0.5, pull), lerp(0.56, 0.92, pull), SEAT + lerp(0.7, 0.5, pull)], { space: 'world', stretch: 1.5 });
        h.hand('L', [lerp(0.46, 0.66, yank), lerp(0.36, 0.95, yank), SEAT + lerp(0.44, 0.05, yank)], { space: 'world', stretch: 1.5, pole: [1, -0.4, -0.4] });
        // the thread from her other hand comes all the way to the lens
        const z = SEAT + 5.2;
        const from = [0.95, 0.9, z - 0.25];
        s.cam.set(key(t, [[1.22, [1, 0.95, z]], [1.34, from, 'out3'], [1.86, from], [2.22, [0.12, 1, SEAT + 1.05], 'in']]), key(t, [[1.86, [0.42, 0.72, SEAT]], [2.22, [0.02, 0.98, SEAT], 'in']]), key(t, [[1.86, 24.5], [2.22, 46, 'in']]), key(t, [[1.86, 0], [2.22, -0.3, 'in']]));
      },
      after(s, t) {
        const h = s.hero;
        const slack = 1 - ease.out3(span(t, 1.18, 1.32));
        strand(s.batch, ...eye(h), ...s.patch.position.toArray(), 0.016, s.yarn);
        const a = h.point('foreL', [0, -0.29, 0]).toArray();
        const b = [s.cam.pos.x - 0.04, s.cam.pos.y - 0.13, s.cam.pos.z - 0.35];
        const pts = Array.from({ length: 25 }, (_, i) => {
          const u = i / 24;
          const p = a.map((v, j) => lerp(v, b[j], u));
          return [p[0] + Math.sin(u * 14) * 0.3 * slack * arc(u), lerp(p[1], Math.max(0.03, a[1] * (1 - u * 5)), slack), p[2]];
        });
        for (let i = 1; i < pts.length; i++) strand(s.batch, ...pts[i - 1], ...pts[i], 0.02, s.yarn);
      },
    },
  ],

  // Her lullaby, in A minor: A5 - E5 | C6 - B5 | A5 G#5 B5 | E5 - - | F5 A5 C6 | B5 - G#5 | A5 - -
  // The music box runs down after two bars, and goes on by itself when she does. The next bars come
  // faster and faster behind the lens and stop dead without an ending. She sews to the last line,
  // one note short of the end; that note is the first of the card, where the tune is whole at last.
  score(m) {
    const at = (shot, secs) => m.shot(shot) + m.sec(secs);
    // 0. running down
    m.air(0, m.sec(3.3), 260, 0.5);
    ['A3+A5', '<E4', 'E5', 'F3+C6', '<A4', 'B5'].forEach((note, b) => m.seq('musicbox', m.sec(wound(b)), note, { step: 1, vol: 0.95 - b * 0.03 }));
    for (let b = 0; b <= 5.5; b += 0.5) m.hit('tick', m.sec(wound(b)), 0.5, 0.8);
    // 1. nobody winds it: three notes, the last of them on the empty place; and then the reel, creaking round
    m.note('musicbox', at(1, 1.6), 'E3+A5', 1, 0.8).note('musicbox', at(1, 1.95), 'G#5', 1, 0.8).note('musicbox', at(2, 0), 'D4+B5', 2, 0.9);
    for (const t of [0.14, 0.27, 0.38, 0.47, 0.54, 0.59]) m.hit('rim', at(2, t), 0.3 + t * 0.5, 0.6);
    // 2. the waltz: a bar for each thing the lens goes by, and another player in every bar
    const WALTZ = [['A2', 'C4+E4', 'E5 - .'], ['D3', 'A3+F4', 'F5 A5 C6'], ['E2', 'G#3+D4', 'B5 - G#5'], ['F2', 'A3+C4', 'A5 C6 F6'], ['E2', 'G#3+D4', 'E6 F6 G#6']];
    WALTZ.forEach(([low, chord, tune], n) => {
      const bar = at(2, HOLD + timeOf(n));
      const step = (at(2, HOLD + timeOf(n + 1)) - bar) / 3;
      m.note('tuba', bar, low, step, 0.55 + n * 0.1);
      m.seq(n < 2 ? 'pizz' : 'stab', bar, `. ${chord} ${chord}`, { step, gate: 0.7, vol: 0.6 + n * 0.08 });
      m.drums(bar, { kick: 'x..', brush: '.xx' }, { step, vol: 0.5 + n * 0.14 });
      for (const id of ['musicbox', 'pizz', 'honky', 'accordion', 'strings'].slice(0, n + 1)) m.seq(id, bar, tune, { step, vol: 0.8 });
    });
    m.hit('whoosh', at(2, HOLD + timeOf(1.8)), 0.6).hit('slash', at(2, HOLD + timeOf(4)), 0.6, 1.3); // through the button, and the scissors
    m.swell(at(2, HOLD + timeOf(3)), m.sec(RUN - timeOf(3)), 0.8);
    // ... not a sound; light along a needle; and a giggle
    m.note('bell', at(2, HOLD + RUN + 0.16), 'E7', 1, 0.35);
    m.seq('flute', at(2, HOLD + RUN + 0.66), 'E6 C6 A5', { step: m.sec(0.16), gate: 0.6 });
    // 3. the room holds its breath; the thread; everybody; a ribbon to finish
    m.note('strings', at(3, 0), 'E3+B3+F4', m.sec(0.42), 0.6);
    m.note('twang', at(3, 0.42), 'E2', 2, 1).hit('whoosh', at(3, 0.42), 0.7);
    m.seq('honky', at(3, 0.5), '<E4 <G4 <Bb4 <C#5 E5 G5 Bb5 C#6 >E6 >G6 >Bb6', { step: m.sec(0.05), vol: 0.65 });
    m.riser(at(3, 0.45), m.sec(0.6), 0.7);
    m.note('braam', at(3, 1.05), 'F1', 1.6, 0.9).note('timpani', at(3, 1.05), 'F2').hit('crash', at(3, 1.05), 0.8).hit('thump', at(3, 1.52), 0.5);
    m.hit('pop', at(3, 1.4), 0.6).seq('musicbox', at(3, 1.42), 'F5 A5 C6 F6', { step: m.sec(0.055), vol: 0.8 });
    m.seq('pizz', at(3, 1.63), 'G4 C#5 E5 A3+A4', { step: m.sec(0.14), vol: 0.9 }); // the small one asks, and she answers
    // 4. one long stitch; she looks up; the thread goes tight; she puts her head on one side ...
    m.seq('musicbox', at(4, 0.1), 'D4+F5 A5 C6', { step: m.sec(0.25), vol: 0.9 });
    m.note('musicbox', at(4, 0.95), 'E4+B5', 1, 0.9).note('twang', at(4, 1.24), 'E3', 1, 0.45).note('musicbox', at(4, 1.5), 'G#5', 1, 0.9);
    m.riser(at(4, 1.73), m.sec(0.55), 0.8).hit('whoosh', at(4, 1.86));
    // the card: all of it, at a bar to every beat and a half
    const c = m.shot('splash');
    m.hit('impact', c).hit('boom', c, 0.8).hit('crash', c, 0.9);
    for (const [id, vol, up] of [['honky', 0.9, 0], ['accordion', 0.9, 0], ['musicbox', 0.7, 12]]) m.seq(id, c, 'A5 - E5 | C6 - B5 | A5 G#5 B5 | E5 - - | F5 A5 C6 | B5 - G#5 | >A5', { vol, up });
    m.seq('tuba', c, 'A2 . . | F2 . . | E2 . . | A2 . . | D3 . . | E2 . . | >A2', { vol: 0.9 });
    m.seq('stab', c, '. C4+E4 C4+E4 | . A3+C4 A3+C4 | . G#3+D4 G#3+D4 | . G3+C#4 G3+C#4 | . A3+F4 A3+F4 | . G#3+D4 G#3+D4 | >A3+C4+E4', { vol: 0.8 });
    m.seq('choir', c, 'A4+C5+E5 - - | A4+C5+F5 - - | G#4+B4+E5 - - | G4+C#5+E5 - - | A4+D5+F5 - - | G#4+B4+D5 - - | A4+C5+E5', { vol: 0.45, gate: 1 });
    m.drums(c, { kick: 'x..x..x..x..x..x..X', brush: '.xx.xx.xx.xx.xx.xx', hat: '.oo.oo.oo.oo.oo.oo' }, { step: 0.5 });
    m.hit('crash', c + 9, 0.7).note('timpani', c + 9, 'A2', 1, 0.9);
    m.note('musicbox', c + 10, 'E6', 1, 0.7).note('musicbox', c + 11, 'A6', 1, 0.6); // the last two notes in the box
  },

  splash: {
    len: 4.5,
    yaw: -0.3,
    pose: { lean: -0.05, roll: 0.1, twist: 0.14, legL: 0.38, legR: -0.05, kneeL: 0.75, splay: 0.1 },
    hands: { R: { at: [-0.5, 0.76, 0.28], pole: [-1, -0.6, 0] }, L: { at: [0.74, 0.6, 0.18], pole: [0.6, -1, 0] } },
    look3: [0.05, 0, -0.32],
    cam: { fov: 30, dist: 4.75, aim: 0.95, up: 0.55 },
    colors: COLORS,
    pattern: patchwork,
    start(s, hero) {
      for (const p of [s.tot, s.knot, s.patch]) p.visible = true;
      Object.assign(s.tot, { scale: 0.5, phase: 0, pitch: 0 });
      hero.onPose = (r) => {
        braids(r);
        aim(r, [-0.8, 0.6, 0.2]);
        r.legL.rotation.y = -0.45; // toes in
        r.legR.rotation.y = 0.45;
      };
    },
    // the small one hangs from her other hand
    after(s, t, dt, hero) {
      const m = s.tot;
      const f = hero.point('foreL', [0, -0.29, 0]);
      m.yaw = -0.3;
      m.roll = Math.sin(t * 2.4) * 0.1;
      const up = V(0, 1, 0).applyEuler(new THREE.Euler(0, m.yaw, m.roll, 'YXZ'));
      const top = f.clone().addScaledVector(up, -0.42);
      [m.x, m.y, m.z] = top.clone().addScaledVector(up, -1.08 * m.scale).toArray();
      m.phase = 0;
      dress(s);
      strand(s.batch, ...f.toArray(), ...top.toArray(), 0.02, s.yarn);
    },
    front: sewnOn,
  },
};
