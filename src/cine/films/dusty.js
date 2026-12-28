// Dusty's film: a standoff at sundown. Six bullets, seven bandits and one coin: the shooting is over
// while the coin is still in the air, and from there on nobody hurries.
//
// The street runs along x, with Dusty at one end of it (HOME) and the gang at the other (LINE). The lens
// stays on the +z side, so that Dusty is always on the left and the gang on the right. Times are in
// seconds from the cut to the shot they belong to; pictures and music read them from the same place.

import * as THREE from 'three';
import { P, T, GEO, lathe } from '../../geo.js';
import { ell, tube } from '../../sculpt.js';
import { glow, lit } from '../../gfx.js';
import { key, span, ease, lerp, arc, wob, mix, mulberry32, PI, TAU } from '../kit.js';
import { sunAt, mood, MOODS } from '../looks.js';

const BONE = 0xf4e7cb;
const INK = 0x1c1026;
const SAND = 0xeeb468;
const DUST = 0xf0c890;
const GOLD = 0xffc93c;
const GOLD_DK = 0x8a4a14;
const STEEL = 0xb9c2cc;
const IRON = 0x454b57;
const BRASS = 0xd9b25a;
const LEATHER = 0x8a5a2b;
const LEATHER_DK = 0x5a3820;
const GLOVE = 0x3a3f4c;

const HOME = -7.5;
const LINE = 8.5;

// ------------------------------------------------------------------ when things happen

// the street: the tumbleweed stops, opens its eyes, looks one way, looks the other, and leaves
const STOP = 0.85;
const OPEN = 1;
const LEFT = 1.17;
const RIGHT = 1.47;
const FLEE = 1.88;
// whose eyes: [until when, how tall the black bars are, who, how far off the lens is, and for one of the
// gang (a number in GANG) how high its eyes are and how far forward]
const BIG = 3;
const EYES = [
  [0.75, 7, 'gang'],
  [1.125, 33, 'dusty', 1.35],
  [1.5, 7, 'hand'],
  [1.75, 33, BIG, 1.9, 2.34, 0.6],
  [1.917, 31, 1, 1.2, 0.83, 0.5],
  [2.04, 34, 'dusty', 1],
  [2.125, 34, 4, 1.15, 1.57, 0.17],
  [2.21, 32, 0, 0.85, 0.53, 0.6],
  [2.334, 36, 'dusty', 0.7],
];
// the coin goes up; the coin is in front of the sun
const FLICK = 0.24;
const BANG = 5 / 6;
// nobody moves: the gang look down again, their hats come off, and they go over, NEXT apart
const LOOK = 0.4;
const HATS = 1.25;
const FALL = 2.1;
const NEXT = 1 / 6; // a sixteenth of the music
// one is left: the gun is empty, it laughs, HA apart; a finger goes up, the coin comes down, and so does it
const CLICK = 0.25;
const CLICK2 = 0.49;
const LAUGH = 0.76;
const HA = 0.15;
const POINT = 1.36;
const DONK = 1.88;
const THUD = 2.38;
// and the change
const CATCH = 0.45;
const WINK = 0.9;
const FRONT = PI / 2 - 0.5; // the heading the lens is on for that, from Dusty

// ------------------------------------------------------------------ the set

// a desert of its own: the walls round the game's dunes would hide a sun as low as this
const SUNDOWN = mood(MOODS.sunset, {
  sun: { dir: sunAt(14, PI), color: 0xffb060, intensity: 5.8, discPower: 0, size: 0.001 },
  hemi: { sky: 0x6a62ff, ground: 0x8a5a8a, intensity: 1.7 },
  fill: { color: 0xc89ac0, intensity: 0.5 },
  sky: { top: 0x1c1244, mid: 0x8c2f62, stars: 0.25 },
  fog: { color: 0xf08e48, sun: 0xffd08a, density: 0.0022, falloff: 0.004 },
  clouds: { cover: 0.34, lit: 0xffa06a, shade: 0x5c3478, glow: 0.4, scale: 0.05 },
  terrain: { dirt: 0xf0dcc4 },
  exposure: 0.8,
  grade: { saturation: 1.02, contrast: 1.06 },
});

/** Flat sand with two wheel ruts along the street, and dunes a long way off. */
function land() {
  const g = new THREE.RingGeometry(0, 1, 150, 140).rotateX(-PI / 2);
  const p = g.attributes.position;
  const col = [];
  const c = new THREE.Color();
  const dark = new THREE.Color(0xd8944a);
  for (let i = 0; i < p.count; i++) {
    const k = Math.hypot(p.getX(i), p.getZ(i)) || 1e-6;
    const r = 0.5 * (Math.exp(7.1 * k) - 1); // fine underfoot, coarse at the horizon
    const x = (p.getX(i) / k) * r;
    const z = (p.getZ(i) / k) * r;
    p.setXYZ(i, x, span(r, 60, 170) * (2.2 + 2.6 * Math.sin(x * 0.021 + 1) * Math.cos(z * 0.026) + 1.6 * Math.sin(x * 0.047 + z * 0.031)), z);
    const blotch = 0.5 + 0.25 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2) + 0.25 * Math.sin(z * 0.57 - x * 0.12);
    const rut = r < 60 ? Math.exp(-(((Math.abs(z) - 0.85) / 0.22) ** 2)) : 0;
    c.set(SAND).lerp(dark, blotch * 0.7).multiplyScalar(0.98 - rut * 0.16);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, lit({ key: 'filmtiles', toon: false, vertexColors: true }));
  m.receiveShadow = true;
  return m;
}

/** Table mountains round the horizon: [heading, how far, how wide, how high, how much of its width the top keeps]. */
const mesas = () =>
  [
    [-1.98, 250, 46, 30, 0.8], [-1.85, 300, 20, 44, 0.75], [-1.15, 260, 60, 26, 0.86], [-1.02, 240, 18, 38, 0.7],
    [-0.3, 260, 70, 30, 0.85], [0.15, 280, 26, 46, 0.7], [0.42, 240, 50, 22, 0.85], [1.3, 260, 60, 30, 0.8],
    [2.6, 260, 64, 30, 0.8], [3.0, 300, 24, 48, 0.72], [3.5, 260, 80, 24, 0.86],
  ].map(([a, far, w, h, k]) => {
    const [x, z] = [Math.cos(a) * far, Math.sin(a) * far];
    return [T(0x5c3676, x, h * 0.18, z, w * 1.7, w * 1.1, h * 0.4, w * 1.5, w, null, 0, -a), T(0x7a4a86, x, h * 0.66, z, w * 0.98, w * k, h * 0.7, w * 0.9, w * 0.7, { top: 0x9a5a7a }, 0, -a)];
  });

/** Cacti, well back from the street and clear of everybody's hat: [x, z, how tall]. */
const cacti = () =>
  [[30, 12.8, 2.6], [-31, -24, 4.6], [-9, -44, 5.4], [17, -52, 4.2], [-40, 9, 4.8], [-33, 23, 4]].map(([x, z, h], i) => {
    const color = i % 2 ? 0x56605a : 0x4c5a56;
    const w = h * 0.13;
    const a = Math.atan2(z, x) + PI / 2; // its arms out to the sides, as seen from the street
    const arm = (k, y, up) => {
      const [dx, dz] = [Math.cos(a) * k * w, Math.sin(a) * k * w];
      return [
        P(GEO.cyl, color, x + dx * 1.3, y, z + dz * 1.3, w * 0.62, w * 2.2, w * 0.62, null, 0, -a, PI / 2),
        P(GEO.cyl, color, x + dx * 2.4, y + up / 2, z + dz * 2.4, w * 0.66, up + w * 0.5, w * 0.66),
      ];
    };
    return [P(GEO.cyl, color, x, h / 2, z, w, h, w), P(GEO.ico1, color, x, h, z, w, w, w), arm(1, h * 0.42, h * 0.32), arm(-1, h * 0.56, h * 0.22)];
  });

/** A flat shape that gives its own light, `lo` at its foot and `hi` at its top. */
function lamp(g, lo, hi) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const top = new THREE.Color(hi);
  const col = [];
  for (let i = 0; i < g.attributes.position.count; i++) col.push(...new THREE.Color(lo).lerp(top, span(g.attributes.position.getY(i), min.y, max.y)));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, glow({ key: 'dustylamp', power: 1.5, fog: false, side: THREE.DoubleSide }));
}
/** A star of `n` points, long and short by turns, its dents `r0` from the middle. */
const star = (n, r0) =>
  new THREE.ShapeGeometry(
    new THREE.Shape(
      Array.from({ length: n * 2 }, (_, i) => {
        const r = i % 2 ? r0 : 1 - (i % 4) * 0.14;
        return new THREE.Vector2(Math.cos((i / n) * PI) * r, Math.sin((i / n) * PI) * r);
      }),
    ),
  );

// ------------------------------------------------------------------ the props

/** The sixgun: its grip is at the origin, its barrel along +z. */
const sixgun = () => [
  P(GEO.box, BONE, 0, -0.03, -0.02, 0.06, 0.2, 0.085, null, 0.3),
  P(GEO.box, IRON, 0, 0.1, 0.06, 0.05, 0.1, 0.24),
  P(GEO.cyl6, STEEL, 0, 0.11, 0.1, 0.135, 0.12, 0.135, null, PI / 2),
  P(GEO.cyl, STEEL, 0, 0.135, 0.31, 0.052, 0.32, 0.052, null, PI / 2),
  P(GEO.cyl, 0x14121a, 0, 0.135, 0.472, 0.034, 0.006, 0.034, null, PI / 2),
  P(GEO.box, IRON, 0, 0.093, 0.26, 0.03, 0.03, 0.2),
  P(GEO.box, IRON, 0, 0.17, 0.45, 0.012, 0.03, 0.03),
  P(GEO.box, IRON, 0, 0.175, -0.05, 0.026, 0.07, 0.03, null, -0.5),
  P(GEO.box, BRASS, 0, 0.01, 0.1, 0.018, 0.014, 0.09),
  P(GEO.box, BRASS, 0, 0.04, 0.142, 0.018, 0.07, 0.014),
];
const belt = () => [P(GEO.box, LEATHER_DK, 0, 0, 0, 0.54, 0.06, 0.38, null, 0, 0, 0.16), P(GEO.box, BRASS, 0, 0, 0.192, 0.09, 0.07, 0.012, null, 0, 0, 0.16)];
const holster = () => [
  T(LEATHER, 0, -0.16, 0.01, 0.075, 0.115, 0.32, 0.1, 0.17),
  P(GEO.box, LEATHER_DK, 0, 0, 0.01, 0.125, 0.045, 0.18),
  P(GEO.box, LEATHER_DK, 0.035, 0.09, 0.02, 0.05, 0.2, 0.1),
  P(GEO.box, LEATHER_DK, 0.1, -0.24, 0.01, 0.24, 0.026, 0.2),
];

/** The coin, a unit from its middle to its edge, standing up to face +z: heads that way, tails the other. */
function coin() {
  const flat = [GOLD, 0.25];
  const rim = [0xffe08a, 0.4];
  const disc = [[0, -0.05, ...flat], [0.8, -0.05, ...flat], [0.84, -0.1, ...rim], [0.95, -0.1, ...rim], [1, -0.06, ...flat], [1, 0.06, ...flat], [0.95, 0.1, ...rim], [0.84, 0.1, ...rim], [0.8, 0.05, ...flat], [0, 0.05, ...flat]];
  const dk = { glow: 0.12 };
  const raised = (x, y, w, h, side, rz = 0) => P(GEO.box, GOLD_DK, x, y, side * 0.06, w, h, 0.08, dk, 0, 0, rz);
  return [
    lathe(disc, 40).rotateX(PI / 2).toNonIndexed(),
    // heads: a hat, two eyes and a bandana
    T(GOLD_DK, 0, 0.42, 0.06, 0.66, 0.52, 0.34, 0.08, 0.08, dk),
    raised(0, 0.24, 1.24, 0.09, 1),
    raised(0.6, 0.29, 0.24, 0.08, 1, 0.6),
    raised(-0.6, 0.29, 0.24, 0.08, 1, -0.6),
    P(GEO.box, 0x5a3010, 0.15, 0.08, 0.06, 0.13, 0.12, 0.06),
    P(GEO.box, 0x5a3010, -0.15, 0.08, 0.06, 0.13, 0.12, 0.06),
    raised(0, -0.16, 0.62, 0.26, 1),
    P(GEO.cone4, GOLD_DK, 0, -0.42, 0.06, 0.5, 0.34, 0.08, dk, PI),
    // tails: a cactus, the other way up, as it is on a real coin
    raised(0, 0, 0.2, 1.15, -1),
    raised(0.24, 0.02, 0.34, 0.14, -1),
    raised(0.36, -0.14, 0.14, 0.34, -1),
    raised(-0.24, -0.12, 0.34, 0.14, -1),
    raised(-0.36, -0.28, 0.14, 0.34, -1),
  ];
}

/** A hat, its band at the origin: brim `r` from the middle, crown `w` from the middle and `h` high, `top` how much of its width it keeps. */
const hat = (color, band, r = 0.5, w = 0.27, h = 0.3, top = 0.82, curl = 0.5) => [
  P(GEO.cyl12, color, 0, 0, 0, r * 2, 0.045, r * 1.8),
  ...[1, -1].map((s) => P(GEO.box, color, s * r * 0.8, r * 0.09, 0, r * 0.4, 0.045, r * 1.1, null, 0, 0, s * curl)),
  T(color, 0, h / 2, 0, w * 2, w * 2 * top, h, w * 1.9, w * 1.7 * top, { top: mix(color, 0xffffff, 0.14) }),
  P(GEO.box, band, 0, 0.055, 0, w * 2.05, 0.07, w * 1.95),
];
/** The big one's: a child's, with a flower in it. */
const badHat = () => [
  ...hat(BONE, 0xc8323a, 0.42, 0.24, 0.34, 0.86),
  P(GEO.box, 0x4f8a3a, 0.2, 0.3, 0.14, 0.022, 0.42, 0.022),
  ...Array.from({ length: 6 }, (_, i) => P(GEO.ico, 0xffffff, 0.2 + Math.cos((i / 6) * TAU) * 0.1, 0.54 + Math.sin((i / 6) * TAU) * 0.1, 0.14, 0.12, 0.12, 0.05)),
  P(GEO.ico, GOLD, 0.2, 0.54, 0.17, 0.12, 0.12, 0.06),
];

/** A ball of dead twigs: each is laid across the top of it, and then turned any way at all. */
function weed() {
  const rnd = mulberry32(12);
  const twig = (_, i) => {
    const w = 0.02 + rnd() * 0.018;
    return P(GEO.box, [0xe2bd84, 0xb98a55, 0xf2d9a6][i % 3], 0, 0.36 + rnd() * 0.17, 0, 0.4 + rnd() * 0.5, w, w, { glow: 0.12 }).rotateY(rnd() * TAU).rotateX(rnd() * TAU).rotateZ(rnd() * TAU);
  };
  return [P(GEO.ico1, 0x5a3a48, 0, 0, 0, 0.7, 0.7, 0.7), ...Array.from({ length: 120 }, twig)];
}
const eye = (r) => [ell(0xffffff, 0, 0, 0, r, r * 1.1, r * 0.7, { detail: true, glow: 0.25 }), ell(0x1a0d16, 0, 0, r * 0.42, r * 0.52, r * 0.6, r * 0.36, { detail: true }), ell(0xffffff, r * 0.18, r * 0.24, r * 0.72, r * 0.15, r * 0.15, r * 0.1, { detail: true })];

// ------------------------------------------------------------------ the gang

// down the line from the lens's left: what it is, where it stands, how big, how far its middle is off the
// ground once it is down, how far over it goes; its hat (colours and shape), where that sits, how it tips
const GANG = [
  { type: 'skitter', z: -5.3, scale: 1.5, lie: 0.62, over: 2.9, hat: [0x2c2036, 0x8a3a3a, 0.4, 0.2, 0.3, 0.9], at: [0, 0.7, -0.02], tip: 0.1 },
  { type: 'grub', z: -3.95, scale: 1.2, lie: 0.5, over: 1.45, hat: [0x3a2630, BRASS, 0.62, 0.32, 0.3, 0.75], at: [0, 1.0, 0.04], tip: 0.12 },
  { type: 'spitter', z: -2.55, scale: 1.1, lie: 0.3, over: 0.62, hat: [0x241a30, 0x8a3a3a, 0.36, 0.22, 0.42, 1.02], at: [0, 1.88, 0.04], tip: 0.06 },
  { type: 'brute', z: 0, scale: 1.3 },
  { type: 'shade', z: 2.6, scale: 1.12, lie: 0.36, over: 1.45, hat: [0x2c2036, 0x6a5aa8, 0.5, 0.26, 0.24, 0.85], at: [0, 1.84, 0.06], tip: 0.14 },
  { type: 'bloat', z: 4.1, scale: 1.0, lie: 0.7, over: 1.5, hat: [0x3a2630, 0x241a30, 0.4, 0.27, 0.26, 0.8], at: [0, 1.5, 0.1], tip: 0.05 },
  { type: 'grub', z: 5.6, scale: 1.35, lie: 0.5, over: 1.5, hat: [0x4a3038, 0xb04a3a, 0.78, 0.3, 0.34, 0.6, 0.35], at: [0, 1.0, 0.04], tip: 0.2 },
];
const SIX = [0, 1, 2, 4, 5, 6]; // everyone but the big one: a bullet each

const peg = new THREE.Object3D();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Put `obj` on creature `m`: at `at` in the creature's own space, tipped forward and sideways. */
function worn(obj, m, at, tip = 0, side = 0, size = 1) {
  peg.position.set(m.x, m.y, m.z);
  peg.rotation.set(m.pitch, m.yaw, m.roll, 'YXZ');
  peg.scale.set(m.scale * m.sx, m.scale * m.sy, m.scale * m.sz);
  peg.updateMatrixWorld();
  obj.position.fromArray(at).applyMatrix4(peg.matrixWorld);
  obj.quaternion.copy(peg.quaternion).multiply(_q.setFromEuler(_e.set(tip, 0, side)));
  obj.scale.setScalar(m.scale * size);
}

/** The gang in line across the street, standing up straight, `chin` up to look at the sky. */
function fallIn(s, chin = 0) {
  s.gang.forEach((m, i) => {
    const { z } = GANG[i];
    Object.assign(m, { x: LINE - Math.abs(z) * 0.1, y: 0, z, yaw: -PI / 2 - z * 0.02, pitch: -chin, roll: 0, sx: 1, sy: 1, sz: 1, phase: 0, walk: 0 });
  });
}
/** Their hats. `off(n)` is how long ago the nth along the line came off: it turns over once and lands the right way up at its owner's feet. */
function hats(s, off = () => 0) {
  SIX.forEach((i, n) => {
    const h = s.hats[i];
    worn(h, s.gang[i], GANG[i].at, GANG[i].tip);
    const k = span(off(n), 0, 0.42);
    if (!k) return;
    h.position.x -= 1.1 * k;
    h.position.y = lerp(h.position.y, 0.04, k * k) + arc(k) * 0.35;
    h.quaternion.slerp(_q.setFromEuler(_e.set(0, -PI / 2, 0)), k);
    h.rotateX(k * TAU);
  });
}
/** What the big one has on: horns, a moustache, brows (`cross` 1, worried -1), eyes that can look `up`, a mouth (`gape` open, 0 to 1), and the bad hat. */
function dressBig(s, cross = 1, up = 0, gape = 0) {
  const m = s.gang[BIG];
  worn(s.horns, m, [0, 0, 0]);
  worn(s.tash, m, [0, 1.96, 0.66]);
  worn(s.mouth, m, [0, 1.68, 0.62], 0, 0, gape ? 1 : 0.001);
  s.mouth.scale.y *= gape || 1;
  [1, -1].forEach((k, i) => {
    worn(s.brows[i], m, [k * 0.19, 2.47, 0.62], 0, k * 0.38 * cross);
    worn(s.eyes[i], m, [k * 0.16, 2.31, 0.6], -up);
  });
  worn(s.badHat, m, [0, 2.6, 0.2], 0.1, 0.1 + wob(s.T, 1.3) * 0.02, 0.74);
}
/**
 * The gang going over, each into the next, `t` seconds after the first of them starts. The big one only
 * rocks, and props up the one before it; `flat` takes that one the rest of the way once it is gone.
 */
function topple(s, t, flat = 0) {
  s.gang.forEach((m, i) => {
    const { over, lie } = GANG[i];
    const at = i * NEXT;
    if (i === BIG) {
      m.roll = -0.12 * arc(span(t, at - 0.02, at + 0.5));
      return;
    }
    const a = lerp(over, Math.max(over, 1.5), flat) * (ease.in(span(t, at, at + 0.3)) - 0.06 * arc(span(t, at + 0.3, at + 0.46)));
    m.roll = -a;
    m.y = lie * m.scale * Math.sin(Math.min(a, PI / 2));
  });
}

// ------------------------------------------------------------------ Dusty

const READY = { splay: 0.2, legL: 0.12, kneeL: 0.08, legR: -0.1, kneeR: 0.1, lean: 0.02, armR: 0.02, sprR: 0.36, elbR: 0.45, armL: 0.0, sprL: 0.4, elbL: 0.5, head: 0.06, tail: 0.4 };
const TOSS = { ...READY, armR: 0.6, sprR: 0.2, elbR: 1.25 };
const DRAWN = { splay: 0.24, legL: 0.42, kneeL: 0.55, legR: -0.3, kneeR: 0.4, lean: 0.06, armR: -0.4, sprR: 0.3, elbR: 1.94, armL: 0.75, sprL: -0.25, elbL: 1.35, twist: -0.2, head: 0.08, tail: 0.7 };
const UP = { ...READY, armR: 0.95, sprR: 0.3, elbR: 1.9, head: -0.35 };
const PALM = { ...READY, armR: 0.75, sprR: 0.62, elbR: 0.95 };

/** A gun belt slung low on figure `a`, in place of the one it is dressed in, since the gun has to come out of this one. */
function buckle(s, a) {
  a.pm.wear([]);
  a.attach('body', s.belt);
  a.attach('body', s.holster, [-0.33, -0.19, 0.0], [0.06, 0, -0.05]);
}
/** Lids for figure `a`, and a glint in each eye. */
function eyesOf(s, a) {
  [1, -1].forEach((k, i) => {
    a.attach('head', s.lids[i], [k * 0.085, 0.246, 0.178]);
    a.attach('head', s.glints[i], [k * 0.085 + 0.018, 0.193, 0.1795]);
  });
}
const lids = (s, l, r = l) => [l, r].forEach((k, i) => s.lids[i].scale.set(1, Math.max(0.001, k), 1)); // 0 open to 1 shut
const stow = (a, gun) => a.attach('body', gun, [-0.33, -0.06, -0.04], [PI / 2 + 0.06, 0, -0.05]);
const draw = (a, gun) => a.attach('foreR', gun, [0, -0.29, 0.01], [PI / 2, 0, 0]);
/** Where the end of the barrel is when `a` has it drawn; `size` if the gun is not its usual one. */
const muzzle = (a, size = 1) => a.point('foreR', [0, -0.29 - 0.48 * size, 0.01 + 0.14 * size]);

/** The right hand's fingers, which its glove does not have: `curl` for each from the first, `thumb` out from the fist, `turn` which way the palm faces (0 up, for an arm held out). */
function grip(s, turn, curl, thumb = 0.3) {
  s.hand.rotation.y = turn;
  s.fingers.forEach((f, i) => f.rotation.set(-curl(i), 0, (i - 1.5) * 0.05));
  s.thumb.rotation.set(-0.4, 0, -thumb);
}

/** Everything of Dusty's; `hand` for a shot close enough to count the fingers. */
const dusty = (s, hand = false) => [s.hero, s.gun, s.belt, s.holster, s.lids, s.glints, hand ? [s.hand, s.fingers, s.thumb].flat() : []].flat();
/** ... standing at home in `pose`. */
const stand = (s, pose) => s.hero.place(HOME, 0, PI / 2).pose(pose, 1, 40).settle();

// ------------------------------------------------------------------ sun, dust and smoke

/** The sun on the horizon, on heading `yaw` as seen from the middle of the street, `up` degrees high. */
function sunset(s, yaw, up = 5) {
  s.sun.position.set(Math.sin(yaw) * 420, Math.tan((up * PI) / 180) * 420, Math.cos(yaw) * 420);
  s.sun.rotation.set(0, yaw + PI, 0);
  s.sun.scale.setScalar(59);
}

/** The tumbleweed at (x, z), `y` off the ground, `d` metres on its way to the right as seen from heading `yaw`; its eyes `open` 0 to 1, looking to its right (-1) or left (1). */
function tumble(s, x, y, z, yaw, d, open, look = 0) {
  s.weed.position.set(x, y + 0.46, z);
  s.weed.rotation.set(0, yaw, -d / 0.55);
  s.peepers.forEach((e, i) => {
    const k = i ? 0.18 : -0.18;
    e.position.set(x + Math.sin(yaw) * 0.42 + Math.cos(yaw) * k, y + 0.6, z + Math.cos(yaw) * 0.42 - Math.sin(yaw) * k);
    e.rotation.set(0, yaw + look * 0.8, 0);
    e.scale.setScalar(Math.max(0.001, open));
  });
}

/** A puff of `n` lumps, `r` across, round (x, y, z), `k` of the way from nothing to gone. */
function puff(s, x, y, z, n, r, k, color = DUST) {
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.4;
    const far = r * (0.3 + ease.out3(k)) * (0.7 + 0.3 * Math.sin(i * 5));
    s.batch.add('scuff', x + Math.sin(a) * far * 0.6, y + ease.out(k) * r * (0.6 + 0.3 * Math.sin(i * 3)), z + Math.cos(a) * far, r * 0.9 * (1 - k) * (0.7 + 0.3 * Math.cos(i * 4)), undefined, undefined, i, i * 2, 0, color);
  }
}
/** What curls up from the end `m` of a gun that has just gone off; `size` 0 to 1. */
function wisp(s, m, t, size = 1) {
  for (let i = 0; i < 4; i++) {
    const k = (t * 0.55 + i / 4) % 1;
    s.batch.add('scuff', m.x + Math.sin(k * 7) * 0.05, m.y + k * 0.45, m.z, (0.17 * Math.sin(k * PI) + 0.01) * size, undefined, undefined, i, k * 2, 0, BONE);
  }
}
/** A line of light from `a` to `b`, `w` thick: the way something went that was too fast to see. */
function streak(s, a, b, w, color = BONE) {
  const d = b.map((v, i) => v - a[i]);
  const l = Math.hypot(...d);
  if (w > 0 && l > 0) s.batch.add('wax', a[0] + d[0] / 2, a[1] + d[1] / 2, a[2] + d[2] / 2, w, w, l, -Math.asin(d[1] / l), Math.atan2(d[0], d[2]), 0, color);
}

// ------------------------------------------------------------------ the film

export default {
  id: 'dusty',
  name: 'DUSTY',
  line: 'KEEPS THE CHANGE!',
  bpm: 90,
  set: { floor: null, look: SUNDOWN },

  build(s) {
    s.sun = s.prop(lamp(new THREE.CircleGeometry(1, 64), 0xffb04a, 0xfff4da));
    s.desert = [s.prop(land()), s.prop(mesas(), { ink: false }), s.prop(cacti()), s.sun];

    s.gun = s.prop(sixgun());
    s.belt = s.prop(belt());
    s.holster = s.prop(holster());
    s.lids = [1, -1].map(() => s.prop([P(GEO.box, mix(s.ch.look.skin, 0x000000, 0.12), 0, -0.04, 0, 0.082, 0.08, 0.014)], { ink: false }));
    s.glints = [1, -1].map(() => s.prop([P(GEO.box, 0xffffff, 0, 0, 0, 0.014, 0.014, 0.004, { glow: 0.3 })], { ink: false }));
    s.hand = s.prop(new THREE.Group());
    s.fingers = [0, 1, 2, 3].map(() => s.prop([P(GEO.box, GLOVE, 0, -0.035, 0, 0.027, 0.08, 0.034), P(GEO.box, mix(GLOVE, 0xffffff, 0.08), 0, -0.098, 0.012, 0.025, 0.06, 0.03, null, -0.35)]));
    s.thumb = s.prop([P(GEO.box, GLOVE, 0, -0.045, 0, 0.032, 0.1, 0.036)]);
    s.hand.add(...s.fingers, s.thumb);
    s.fingers.forEach((f, i) => f.position.set((i - 1.5) * 0.03, -0.33, 0.02));
    s.thumb.position.set(-0.055, -0.27, 0.05);
    buckle(s, s.hero);
    eyesOf(s, s.hero);
    s.hero.attach('foreR', s.hand);

    s.gang = GANG.map((g) => s.mob(g.type, { scale: g.scale, y: 0 }));
    s.hats = GANG.map((g) => g.hat && s.prop(hat(...g.hat)));
    s.badHat = s.prop(badHat());
    s.horns = s.prop([1, -1].flatMap((k) => tube(BONE, [[k * 0.28, 2.38, 0.1], [k * 0.53, 2.6, 0.1], [k * 0.6, 2.9, 0.18], [k * 0.66, 3.14, 0.24]], [0.16, 0.15, 0.11, 0.03], { solid: true })), { smooth: true });
    s.tash = s.prop([1, -1].flatMap((k) => tube(INK, [[0, 0, 0.04], [k * 0.2, -0.05, 0.03], [k * 0.4, 0.02, -0.04], [k * 0.5, 0.16, -0.08]], [0.075, 0.085, 0.05, 0.02], { solid: true })), { smooth: true });
    s.brows = [1, -1].map(() => s.prop([P(GEO.box, INK, 0, 0, 0, 0.3, 0.075, 0.1)]));
    s.eyes = [1, -1].map(() => s.prop(eye(0.125), { smooth: true }));
    s.mouth = s.prop([ell(0x2a0814, 0, 0, 0, 0.36, 0.26, 0.14, { detail: true }), ell(0xd0405a, 0, -0.13, 0.05, 0.2, 0.1, 0.11, { detail: true })], { smooth: true });
    s.crew = [s.gang, s.hats.filter(Boolean), s.badHat, s.horns, s.tash, s.brows, s.eyes, s.mouth].flat();

    s.coin = s.prop(coin());
    s.weed = s.prop(weed());
    s.peepers = [1, -1].map(() => s.prop(eye(0.17), { smooth: true }));
    s.pow = s.prop(lamp(star(11, 0.45), 0xffa02a, 0xfff4c0));
    s.ting = s.prop(lamp(star(4, 0.16), 0xffffff, 0xffffff));
  },

  shots: [
    // ---- the street. A tumbleweed rolls into the middle of it, and thinks better of it.
    {
      beats: 3.5,
      start(s) {
        s.only(s.desert, dusty(s), s.crew, s.weed, s.peepers);
        sunset(s, PI);
        stow(s.hero, s.gun);
        lids(s, 0);
        stand(s, READY);
        // the gang strung out along the street for this one, so that every hat has some sky behind it
        fallIn(s);
        [[2.4, 2.5], [3.9, 1.2], [5.2, 0], [7.0, -1.2], [8.5, 0.2], [8.8, 2.4], [10.1, 0.9]].forEach(([x, z], i) => Object.assign(s.gang[i], { x, z, yaw: -PI / 2 + 0.25 }));
        hats(s);
        dressBig(s);
      },
      play(s, t) {
        const x = key(t, [[0, -8], [STOP, -0.4, 'out'], [FLEE, -0.4], [2.334, 10, 'in']]);
        const open = ease.back(span(t, OPEN, OPEN + 0.12)) * (1 - span(t, FLEE - 0.05, FLEE));
        const look = key(t, [[LEFT, 0], [LEFT + 0.06, -1, 'out3'], [RIGHT, -1], [RIGHT + 0.07, 1, 'out3'], [FLEE - 0.12, 1], [FLEE - 0.06, 0]]);
        tumble(s, x, t < STOP || t > FLEE ? Math.abs(Math.sin(x * 1.3)) * 0.22 : 0, 8.5, 0, x, open, look);
        puff(s, -0.9, 0, 8.5, 6, 0.6, span(t, FLEE, FLEE + 0.42));
        s.hero.pose({ ...READY, tail: 0.6 + wob(t, 1.1) * 0.25 }, 1, 18);
        s.cam.set([1, 0.75, 25], [1, 3.2, 0], lerp(28.5, 27, t / 2.334));
      },
    },

    // ---- everybody's eyes, closer and closer, faster and faster
    {
      beats: 3.5,
      start(s) {
        s.only(s.desert, dusty(s, true), s.crew);
        stand(s, READY);
      },
      play(s, t) {
        const n = EYES.findIndex((e) => t < e[0]);
        const [until, bars, who, far, y, deep] = EYES[n];
        const k = span(t, n ? EYES[n - 1][0] : 0, until);
        s.bars = s.barH = bars;
        fallIn(s);
        hats(s);
        dressBig(s);
        s.sunFrom(14, -PI / 2 - 0.55);
        if (who === 'gang') s.cam.set([-6.5, 1.0, 0.8], [LINE, 1.7, 0.15], lerp(31, 27, k));
        else if (who === 'hand') {
          s.sunFrom(14, -PI / 2 + 0.6);
          grip(s, PI / 2, (i) => 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 17 - i * 1.1)), 0.5);
          s.cam.set([HOME - 1.3, 0.94, 1.0], [HOME + 8, 1.05, -0.6], 30);
        } else if (who === 'dusty') {
          s.sunFrom(20, PI / 2 + 0.7);
          lids(s, n === 1 ? 0.46 * ease.out(span(k, 0.35, 0.7)) : 0.46); // wide open the first time, and then not
          const e = s.hero.point('head', [0, 0.195, 0.17]);
          const d = far - k * 0.08;
          s.cam.set([e.x + d, e.y, e.z + d * 0.3], e, 22);
        } else {
          const m = s.gang[who];
          s.cam.set([m.x - (deep + far) * m.scale, y * m.scale, m.z + 0.12], [m.x, y * m.scale, m.z + 0.04], 24);
        }
      },
    },

    // ---- a coin goes up, and every head with it
    {
      beats: 1.25,
      start(s) {
        s.only(s.desert, dusty(s, true), s.crew, s.coin);
        s.sunFrom(14, -PI / 2 + 0.6);
        s.bars = s.barH = 7;
        lids(s, 0.4);
        stand(s, TOSS);
      },
      cues: [[FLICK, (s) => s.sfx('gold', 1.6, 1.3)]],
      play(s, t) {
        const flick = key(t, [[0, 0], [FLICK - 0.1, -0.2, 'io'], [FLICK, 0.3, 'in'], [FLICK + 0.26, 0.05, 'io']]);
        s.hero.pose({ ...TOSS, elbR: TOSS.elbR + flick }, 1, 40);
        grip(s, 0, () => 1.9, t < FLICK ? 0.2 : 1.3);
        const up = ease.io(span(t, 0.32, 0.6));
        fallIn(s, 0.5 * up);
        hats(s);
        dressBig(s, 1, 0.6 * up);
        s.cam.set([HOME - 1.25, 1.02, 1.3], [HOME + 9, lerp(1.9, 2.5, ease.io(span(t, 0.2, 0.7))), -1.5], 31);
      },
      after(s, t) {
        const p = s.hero.point('foreR', [-0.05, -0.31, 0.12]);
        const u = Math.max(0, t - FLICK);
        s.coin.position.set(p.x + u * 0.8, p.y + u * 6, p.z);
        s.coin.rotation.set(u * 40 + PI / 2, PI / 2, 0, 'YXZ');
        s.coin.scale.setScalar(0.1);
        streak(s, [p.x, p.y, p.z], [p.x + u * 0.8, p.y + u * 6 - 0.1, p.z], 0.02 * (1 - u / 0.25), GOLD);
      },
    },

    // ---- there it is in front of the sun, turning over. Behind it, something happens.
    {
      beats: 2.25,
      start(s) {
        s.only(s.desert, dusty(s), s.coin);
        s.sunFrom(12, -PI / 2);
        sunset(s, -PI / 2, 3.9);
        stand(s, READY);
      },
      cues: [
        [BANG, (s) => {
          s.impact(0.1);
          s.sfx('shot', 1.6, 0.8);
          draw(s.hero, s.gun);
          s.hero.pose(DRAWN, 1, 60).settle(0.4);
        }],
      ],
      play(s, t) {
        const u = Math.max(0, t - BANG);
        s.coin.position.set(HOME + 4, lerp(0.8, 0.86, span(t, 0, BANG)) + u * u * 7, 0);
        s.coin.scale.set(0.6, 0.6, 0.32);
        s.coin.rotation.set((t - BANG) * TAU, PI / 2, 0, 'YXZ'); // once round a second: tails, and then at the bang heads
        if (u) wisp(s, muzzle(s.hero), t, span(u, 0.1, 0.4));
        const b = u / 0.24;
        if (b > 0 && b < 1) s.ink.rays(0, 0, 46, BONE, { clear: lerp(40, 60, b), width: 3, alpha: 0.9 * (1 - b), seed: 3 });
        s.cam.set([HOME + 8, 0.6, 0], [HOME, 1.12, 0], lerp(21, 18.5, ease.io(span(u, 0.1, 0.65))));
      },
    },

    // ---- nobody moves. Then six hats fall off, and six of the gang fall over.
    {
      beats: 5.5,
      start(s) {
        s.only(s.desert, dusty(s), s.crew);
        s.sunFrom(12, -PI / 2 - 0.1);
        sunset(s, PI);
        draw(s.hero, s.gun);
        stand(s, DRAWN);
      },
      play(s, t) {
        fallIn(s, 0.42 * (1 - ease.io(span(t, LOOK, LOOK + 0.3))));
        hats(s, (n) => t - HATS - n * 0.08);
        topple(s, t - FALL);
        // the one that is left looks one way, and the other
        s.gang[BIG].yaw += key(t, [[FALL + 1, 0], [FALL + 1.1, 0.5, 'out3'], [FALL + 1.27, 0.5], [FALL + 1.37, -0.5, 'out3']]);
        dressBig(s, t < FALL + 1 ? 1 : -0.6);

        // six lines of smoke, one to each hat, and what is left in the gun
        const m = muzzle(s.hero);
        for (const i of SIX) {
          const h = s.hats[i].position;
          streak(s, m.toArray(), [h.x, h.y + 0.1, h.z], 0.03 * (1 - span(t, 0.05, 0.4)));
        }
        puff(s, m.x, m.y - 0.1, m.z, 5, 0.3, span(t, 0, 0.7), BONE);
        wisp(s, m, t, 1 - span(t, FALL - 0.5, FALL));
        s.hero.pose({ ...DRAWN, tail: 0.7 + wob(t, 0.9) * 0.25 }, 1, 18);
        s.cam.set([HOME - 4.8, 1.95, 3.1], [LINE, 1.1, -1.1], lerp(32, 31, t / 3.667));
      },
    },

    // ---- and one is left. The gun is empty. A finger goes up.
    {
      beats: 4,
      start(s) {
        s.only(s.desert, dusty(s, true), s.crew, s.coin, s.pow);
        s.sunFrom(14, -PI / 2 + 0.6);
        draw(s.hero, s.gun);
        stand(s, DRAWN);
      },
      cues: [
        [CLICK, (s) => s.sfx('clack', 2)],
        [CLICK2, (s) => s.sfx('clack', 2, 1.1)],
        [POINT - 0.2, (s) => stow(s.hero, s.gun)], // while the lens is on somebody else
        [DONK, (s) => s.hold(0.1).cam.shake(0.5)],
        [THUD, (s) => s.cam.shake(0.8)],
      ],
      play(s, t) {
        const big = s.gang[BIG];
        fallIn(s);
        hats(s, () => 9);
        topple(s, 9, ease.in(span(t, THUD - 0.1, THUD + 0.15)));
        // it winces at each click, and sees what that means; it laughs; it looks up; and over it goes
        const wince = arc(span(t, CLICK, CLICK + 0.16)) + arc(span(t, CLICK2, CLICK2 + 0.16));
        const laughing = t > LAUGH && t < POINT;
        const ha = laughing ? Math.abs(Math.sin(((t - LAUGH) / HA) * PI)) : 0;
        const over = ease.in3(span(t, DONK + 0.12, THUD));
        big.sy = 1 + ha * 0.08 - wince * 0.08 - 0.12 * arc(span(t, DONK, DONK + 0.12));
        big.sx = big.sz = 1 - ha * 0.04 + wince * 0.03;
        big.pitch = key(t, [[LAUGH - 0.08, 0], [LAUGH + 0.05, -0.22, 'out'], [POINT, -0.22], [POINT + 0.1, 0.06, 'io'], [POINT + 0.24, 0.06], [DONK - 0.12, -0.34, 'io']]) - ha * 0.05 - over * 1.2;
        big.y = 0.72 * Math.sin(over * 1.5);
        dressBig(s, laughing ? 1 : -1, 0.75 * span(t, POINT + 0.18, POINT + 0.26), laughing ? 0.35 + ha * 0.65 : 0);
        puff(s, big.x + 1, 0.2, 0, 14, 2.6, span(t, THUD, THUD + 0.7));

        // click, click; the gun goes home; a finger goes up
        s.hero.pose(t < POINT - 0.08 ? { ...DRAWN, elbR: DRAWN.elbR + 0.16 * wince } : UP, 1, 24);
        grip(s, PI / 2, (i) => (i ? 1.9 : lerp(1.9, 0, span(t, POINT + 0.06, POINT + 0.14))), 0.1);
        for (const [at, x, y] of [[CLICK, -34, 3], [CLICK2, -21, 18]]) {
          const k = span(t, at, at + 0.2);
          if (k > 0 && k < 1) s.ink.text('CLICK', x, y, 7.5, BONE, { align: 'center', track: 0.8, line: INK, lineW: 0.9, each: (i) => ({ rot: 0.1 - i * 0.03, scale: 0.6 + 0.4 * ease.back(span(k, 0, 0.35)) }) });
        }

        // the coin comes down out of the sky, and goes off again; and the hat goes its own way
        const b = Math.max(0, t - DONK);
        const [x, y] = [big.x - 0.9, 3.35];
        s.coin.position.set(x - b * 9, lerp(18, y, span(t, DONK - 0.25, DONK)) + b * 13 - b * b * 12, b * 1.5);
        s.coin.rotation.set(t * 40, PI / 2, 0, 'YXZ');
        s.coin.scale.setScalar(0.3);
        s.pow.position.set(x + 0.1, y - 0.05, 0);
        s.pow.rotation.set(0, -PI / 2, 0.2);
        s.pow.scale.setScalar(b && b < 0.12 ? 1.3 + 0.7 * ease.out(b / 0.12) : 0.001);
        if (b) {
          streak(s, [x, y + 0.3, 0], [x, y + 6, 0], 0.06 * (1 - b / 0.15), GOLD);
          s.badHat.position.set(big.x - 0.3 - b * 1.5, 3.5 + b * 8 - b * b * 9, b * 1.6);
          s.badHat.rotation.set(0, -PI / 2, -b * 9);
        }

        if (t > LAUGH - 0.1 && t < POINT) s.cam.set([big.x - 7.5, 2.0, 1.4], [big.x, 2.95, 0], lerp(26, 23, span(t, LAUGH - 0.1, POINT)), 0.06);
        else s.cam.set([HOME - 1.7, 1.38, 1.2], [LINE, 1.7, -1.5], 24, 0);
      },
    },

    // ---- the change. And behind Dusty, somebody has found a hat.
    {
      beats: 2,
      start(s) {
        s.only(s.desert, dusty(s, true), s.coin, s.weed, s.peepers, s.badHat, s.ting);
        s.sunFrom(22, PI / 2 + 0.7);
        stow(s.hero, s.gun);
        stand(s, PALM);
      },
      cues: [[CATCH, (s) => s.sfx('gold', 1.4, 0.9)]],
      play(s, t) {
        const shut = ease.out(span(t, CATCH + 0.05, CATCH + 0.13));
        grip(s, 0, () => lerp(0.15, 1.7, shut), lerp(0.9, 0.1, shut));
        s.hero.pose({ ...PALM, elbR: PALM.elbR - 0.22 * arc(span(t, CATCH, CATCH + 0.2)), head: lerp(-0.3, 0.05, ease.io(span(t, CATCH - 0.16, CATCH + 0.09))) }, 1, 30);
        s.hero.look(-0.35 * ease.io(span(t, CATCH + 0.16, CATCH + 0.32)), 0, 0.12 * ease.io(span(t, WINK - 0.06, WINK + 0.1)));
        lids(s, 0.25, t > WINK && t < WINK + 0.22 ? 1 : 0.25);
        const d = t * 7.5;
        const [x, y, z] = [-18.5 + d * Math.cos(FRONT), Math.abs(Math.sin(d * 1.3)) * 0.3, -6.3 - d * Math.sin(FRONT)];
        tumble(s, x, y, z, FRONT, d, 1);
        s.badHat.position.set(x, y + 0.98, z);
        s.badHat.rotation.set(0, FRONT, 0.15);
        s.badHat.scale.setScalar(1.2);
        const near = ease.io(t / 1.334);
        s.cam.on(s.hero, { yaw: FRONT - PI / 2, dist: lerp(3.6, 2.8, near), up: 1.55, aim: lerp(1.54, 1.64, near), fov: 26 });
      },
      after(s, t) {
        // the coin comes down flat into the palm, and is turned up for the lens to see
        const p = s.hero.point('foreR', [0, -0.31, 0.085]);
        const up = Math.max(0, CATCH - t);
        const k = ease.io(span(t, CATCH + 0.18, CATCH + 0.36));
        s.coin.position.set(p.x, p.y + up * 9 + 0.1 * k, p.z);
        s.coin.rotation.set((PI / 2) * (1 - k) + up * 30, lerp(PI / 2, FRONT, k), 0, 'YXZ');
        s.coin.scale.setScalar(0.11 + 0.02 * k);
        const w = span(t, WINK, WINK + 0.26);
        s.ting.position.copy(s.hero.point('head', [-0.2, 0.29, 0.22]));
        s.ting.rotation.set(0, FRONT, w * 1.2);
        s.ting.scale.setScalar(0.001 + 0.14 * arc(w));
      },
    },
  ],

  // E minor, and mostly wind: a bell, a guitar, somebody whistling, and a great deal of nothing. The card
  // gallops home to E major.
  score(m) {
    const at = (i, t) => m.shot(i) + m.sec(t); // the beat that comes `t` seconds into shot `i`
    const card = m.shot('splash');
    m.air(0, card, 420, 0.8);
    m.air(1.5, card - 2, 1100, 0.22);

    // the street: a bell, three notes of guitar, the tune; and the tumbleweed on tiptoe
    m.note('bell', 0, 'E3', 4, 0.9).note('bell', 0, 'E2', 4, 0.6);
    m.seq('twang', 0, 'E2 B2 E3 -', { step: 0.5, vol: 0.9 });
    m.seq('whistle', 0.5, '. B4 E5 - - F#5 G5 - - - F#5 E5 | B4 - - -', { step: 0.25, vol: 0.5 });
    for (const t of [0.14, 0.36, 0.62]) m.hit('brush', at(0, t), 0.5, 1.3);
    m.hit('pop', at(0, OPEN), 0.7).hit('pop', at(0, OPEN + 0.05), 0.7, 1.2);
    m.note('pizz', at(0, LEFT), 'B3', 0.3, 0.8).note('pizz', at(0, RIGHT), 'C4', 0.3, 0.8);
    m.hit('whoosh', at(0, FLEE - 0.1), 0.5, 1.4);
    for (let i = 0; i < 5; i++) m.hit('brush', at(0, FLEE + i * 0.09), 0.3 + i * 0.06, 1.3 + i * 0.1);

    // the eyes: a clock, a low choir, a drum rolling up under it, and from the hand on a sting at every
    // cut, each a semitone above the last
    const b = m.shot(1);
    const cut = (n) => at(1, EYES[n][0]);
    m.hit('taiko', b, 1).note('bell', b, 'E3', 3, 0.8).note('tuba', b, 'E1', 3.4, 0.6);
    m.seq('twang', b, 'E2+B2+E3 - - -', { step: 0.25, vol: 0.9 });
    m.drums(b, { tick: 'x.x.x.x.x.xxxx' }, { step: 0.25, vol: 1.6 });
    m.note('choir', b + 1.5, 'E3+B3', 2, 0.4);
    m.hit('tom', cut(0), 0.8).note('harmonica', cut(0), 'G4+B4', 0.6, 0.6);
    m.note('twang', cut(1), 'F2', 0.5, 0.8);
    for (let i = 0; i < 9; i++) m.hit('shaker', cut(1) + m.sec(i * 0.0417), 0.9, 1.2);
    for (let i = 0; i < 20; i++) m.hit('snare', b + 1.5 + i / 10, 0.06 + i * 0.016, 1.1);
    ['G3+C4', 'G#3+C#4', 'A3+D4', 'A#3+D#4', 'B3+E4', 'C4+F4'].forEach((p, i) => m.note('stab', cut(i + 2), p, 0.3, 0.8 + i * 0.06).hit('rim', cut(i + 2), 0.9, 1 + i * 0.08));

    // the toss: everything stops but the coin
    m.hit('snap', at(2, FLICK), 0.8).note('bell', at(2, FLICK), 'E6', 2, 0.7).note('musicbox', at(2, FLICK), 'B6', 1, 0.5);
    for (let i = 0; i < 9; i++) m.hit('tick', at(2, FLICK + 0.05 + i * 0.055), 0.9 - i * 0.09, 1.2);
    m.seq('pizz', at(2, 0.34), 'E4 G4 B4 D5', { step: 0.09, vol: 0.45 });
    // turning over, slowly: air, and a heart
    for (const t of [BANG - 0.5, BANG]) m.hit('whoosh', at(3, t - 0.2), 0.5, 0.5);
    for (const t of [0.05, 0.17, 0.5, 0.62]) m.hit('thump', at(3, t), 0.75);
    // six shots, and the hills giving them back
    for (let i = 0; i < 6; i++) m.hit('snare', at(3, BANG + i * 0.016), 0.9, 0.55 + i * 0.05);
    m.hit('impact', at(3, BANG), 1.1).hit('boom', at(3, BANG), 0.9);
    [0.45, 0.9, 1.35].forEach((t, i) => m.hit('snare', at(3, BANG + t), 0.34 / 2 ** i, 0.5).hit('thump', at(3, BANG + t), 0.5 / 2 ** i));

    // nobody moves. Then the hats, a note each, and the gang down the scale after them
    m.note('pizz', at(4, LOOK + 0.05), 'D3', 0.3, 0.5).note('pizz', at(4, LOOK + 0.2), 'C#3', 0.3, 0.5);
    ['B4', 'A4', 'G4', 'E4', 'D4', 'B3'].forEach((p, i) => {
      const off = at(4, HATS + i * 0.08);
      m.hit('pop', off, 0.25, 0.9).note('pizz', off + m.sec(0.4), p, 0.3, 0.8).hit('brush', off + m.sec(0.4), 0.7, 0.7);
    });
    ['E3', 'D3', 'B2', '', 'G2', 'F#2', 'E2'].forEach((p, i) => {
      const down = at(4, FALL + i * NEXT + 0.24);
      if (i === BIG) m.hit('stomp', down - m.sec(0.15), 0.9);
      else m.note('tuba', down, p, 0.24, 0.9).hit('tom', down, 0.9, 1.3 - i * 0.09).hit('stomp', down, 0.5);
    });
    m.note('pizz', at(4, FALL + 1.02), 'B3', 0.3, 0.8).note('pizz', at(4, FALL + 1.29), 'C4', 0.3, 0.8);

    // it laughs; up goes the finger; and down comes the coin
    for (let i = 0; i < 4; i++) m.note('tuba', at(5, LAUGH + i * HA), i < 3 ? 'E2' : 'D2', 0.15, 1.1).note('kazoo', at(5, LAUGH + i * HA), i < 3 ? 'E3+G3' : 'D3+F#3', 0.14, 0.6);
    m.note('bell', at(5, POINT + 0.1), 'E6', 1, 0.45);
    m.seq('whistle', at(5, DONK - 0.42), 'E7 D7 C7 B6 A6 G6 F#6 E6 D6 C6', { step: m.sec(0.042), vol: 0.5, gate: 1 });
    m.hit('anvil', at(5, DONK), 1.5, 0.9).note('bell', at(5, DONK), 'E4', 1, 1).hit('thump', at(5, DONK), 1);
    m.seq('flute', at(5, DONK + 0.16), 'B5 A#5 A5 G5 F5 D5', { step: m.sec(0.07), vol: 0.5, gate: 1 });
    m.hit('boom', at(5, THUD + 0.1), 1.2).hit('impact', at(5, THUD + 0.1), 0.8).note('timpani', at(5, THUD + 0.1), 'E2', 1, 1);

    // the change; a wink; and a roll into the card
    m.hit('clap', at(6, CATCH), 0.8).note('twang', at(6, CATCH), 'E3', 0.5, 0.7);
    m.note('musicbox', at(6, WINK), 'E6+B6', 1, 0.6);
    m.drums(card - 0.75, { snare: 'ooxxxX' }, { step: 0.125, vol: 0.8 });
    m.swell(card - 1, 1, 0.8);

    // the card: the tune again, at a gallop
    m.hit('impact', card, 1).hit('crash', card, 0.9).note('bell', card, 'E3', 3, 0.9);
    m.drums(card, { kick: 'x...x...x...x...X', snare: '..xx..xx..xx.xxxX', tom: '............x.x.', clap: '....x.......x...X' }, { step: 0.25, vol: 0.9 });
    m.seq('pick', card, 'E2 . E2 E2 E2 . E2 E2 C2 . C2 C2 D2 . D2 D2 | E2 - - - - - - -', { step: 0.25, vol: 1.1 });
    m.seq('twang', card, 'E4 - G4 A4 B4 - - - C5 - B4 G4 A4 - B4 D5 | E5 - - - - - - - - -', { step: 0.25, vol: 1.2 });
    m.seq('whistle', card, 'E5 - G5 A5 B5 - - - C6 - B5 G5 A5 - B5 D6 | E6 - - - - - - - -', { step: 0.25, vol: 0.7 });
    m.seq('choir', card, 'E4+G4+B4 - C4+E4+G4 D4+F#4+A4 E4+G#4+B4 - -', { step: 1, vol: 0.7, gate: 0.95 });
    m.seq('brass', card + 2, 'C4+E4+G4 D4+F#4+A4 E4+G#4+B4 -', { step: 1, vol: 0.7, gate: 0.8 });
    m.hit('crash', card + 4, 0.9).hit('slash', card + 4, 0.8).hit('snap', card + 4, 1).note('bell', card + 4, 'E3', 2.5, 0.9).note('timpani', card + 4, 'E2', 2, 1);
    m.note('bell', card + 5.5, 'E6', 1, 0.5);
  },

  // the gun in one hand, still smoking, and the change in the other, with the sun going down behind
  splash: {
    len: 4.4,
    side: 1,
    yaw: -0.42,
    colors: { bg: 0xf0862e, bg2: 0xc24a22, slab: 0x5a3484, slab2: 0x2a1648, pattern: BONE, name: BONE, name2: 0xffcf7a, edge: INK, band: INK, tag: BONE },
    look: { hemi: { intensity: 1.6 } },
    cam: { fov: 28, dist: 4.1, aim: 1.42, up: 0.8, roll: 0.03 },
    from: DRAWN,
    pose: { splay: 0.3, legL: 0.35, kneeL: 0.45, legR: -0.12, kneeR: 0.04, lean: -0.08, roll: 0.05, twist: -0.15, head: -0.04, tail: 0.9 },
    hands: { R: { at: [-0.68, 0.66, 0.14], pole: [-0.6, -1, -0.2] }, L: { at: [0.7, 0.0, 0.34], pole: [0.6, -1, -0.5] } },
    pattern(L, t, x, y) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + t * 0.07;
        L.poly([x, y, x + Math.cos(a - 0.09) * 190, y + Math.sin(a - 0.09) * 190, x + Math.cos(a + 0.09) * 190, y + Math.sin(a + 0.09) * 190], 0xf0862e, { alpha: 0.2, fan: true });
      }
      L.circle(x, lerp(-30, y - 2, ease.out3(span(t, 0.1, 0.5))), 37, 0xf0702a, { to: 0xffe0a0 });
      L.poly([x - 60, -51, x - 52, -30, x - 40, -27, x - 36, -12, x - 20, -12, x - 16, -28, x + 14, -31, x + 24, -20, x + 38, -20, x + 44, -34, x + 70, -36, x + 90, -51], 0x2a1648);
    },
    start(s, h) {
      buckle(s, h);
      draw(h, s.gun).scale.setScalar(1.25); // a card can stand a bigger gun
      for (const o of [s.gun, s.belt, s.holster, s.lids, s.glints, s.coin].flat()) o.visible = true;
      lids(s, 0.12);
      s.sunFrom(12, -0.55); // low enough to get in under the brim
    },
    play(s, t, dt, h) {
      if (!t) eyesOf(s, h); // now, and not in start(), so that the card's outline leaves them alone
      h.look(0.42, 0, 0.08);
    },
    after(s, t, dt, h) {
      const p = h.point('foreL', [0, -0.3, 0.06]);
      s.coin.position.set(p.x, p.y + 0.31 + wob(t, 0.8) * 0.02, p.z);
      s.coin.rotation.set(0, wob(t, 0.35) * 0.6 - 0.1, 0.12);
      s.coin.scale.setScalar(0.21);
      wisp(s, muzzle(h, 1.25), t);
    },
  },
};
