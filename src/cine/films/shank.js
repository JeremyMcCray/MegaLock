// Shank's film: a rumble, held up by a hairdo. A gang with hair of its own closes in, a step to a
// finger snap, on somebody doing his in the wing mirror of his car. The big one wants the mirror and
// jogs his elbow. One hair stands up, the band stops, and the comb goes back in its pocket.

import * as THREE from 'three';
import { P, T, GEO, merge } from '../../geo.js';
import { outline, glow } from '../../gfx.js';
import { flat, hullOf } from '../actor.js';
import { letters } from '../type.js';
import { key, span, ease, lerp, arc, hop, mulberry32, V, PI, TAU } from '../kit.js';
import { sunAt, mood, MOODS } from '../looks.js';

const PINK = 0xff2f6e;
const CYAN = 0x35e6ff;
const BPM = 164;
const B = 60 / BPM; // a beat, in seconds

const LOOK = mood(MOODS.night, {
  sun: { dir: sunAt(30, 0.35), color: 0xffdcd8, intensity: 2.7, discPower: 0, size: 0.001 },
  hemi: { sky: 0x5a6ae0, ground: 0x3a2468, intensity: 1.5 },
  fill: { color: 0x38a0e8, intensity: 1 },
  sky: { top: 0x04061c, mid: 0x1a1a62, stars: 1 },
  fog: { color: 0x4a2478, sun: 0x4a2478, density: 0.012, falloff: 0.0001, base: 0, max: 1 },
  clouds: { cover: 0, glow: 0, shadow: 0 },
  terrain: { dirt: 0xb4a8dc },
  grade: { saturation: 1.05, contrast: 1.06, tint: [1, 1, 1], vignette: 0.4 },
  bloom: { strength: 0.6, threshold: 1 },
});

// ------------------------------------------------------------------ what is built for it

/** f(0), f(1) and so on, `length` of them. */
const times = (length, f) => Array.from({ length }, (_, i) => f(i));

/** Parts as a mesh with its ink line, to go inside a group. */
function piece(s, parts, ink = true) {
  const m = new THREE.Mesh(merge(parts, { raw: true }), s.mat);
  if (ink) outline(m, s.line, hullOf(m.geometry));
  return m;
}

/** A line through `pts` in lengths of `geo`, end to end, each w(i) thick. */
const along = (pts, geo, color, w, z = 0) =>
  pts.slice(1).map(([bx, by], i) => {
    const [ax, ay] = pts[i];
    return P(geo, color, (ax + bx) / 2, (ay + by) / 2, z, w(i), Math.hypot(bx - ax, by - ay) + w(i) * 0.6, w(i), null, 0, 0, Math.atan2(by - ay, bx - ax) - PI / 2);
  });

/** The car: long, low, open and finned. Its nose is at -x, and he stands on its -z side. */
function carParts() {
  const [body, cream, steel, black] = [0x1fb0c4, 0xf4ecd8, 0xc4d2e6, 0x14121e];
  const lit = { top: 0x5fe0ea };
  return [
    P(GEO.box, body, 0, 0.62, 0, 5.1, 0.44, 1.84, { shade: [0.75, 1.1] }),
    P(GEO.box, 0x0f6c84, 0, 0.36, 0, 4.7, 0.16, 1.7),
    // the bonnet and the boot, each a little domed; the cockpit, its seats and the top of its windscreen
    T(body, -1.72, 0.9, 0, 1.62, 1.5, 0.16, 1.72, 1.3, lit),
    T(body, 1.78, 0.9, 0, 1.55, 1.4, 0.14, 1.7, 1.2, lit),
    P(GEO.box, black, 0.08, 0.86, 0, 2.0, 0.06, 1.5),
    [0.18, 0.98].map((x) => P(GEO.box, PINK, x, 1.09, 0, 0.16, 0.4, 1.4, { top: 0xff86a8 }, 0, 0, -0.14)),
    P(GEO.box, steel, -0.62, 1.4, 0, 0.06, 0.05, 1.52),
    [-2.62, 2.62].map((x) => P(GEO.box, steel, x, 0.52, 0, 0.14, 0.16, 1.9)),
    [1, -1].map((s) => [
      P(GEO.box, steel, -0.72, 1.18, s * 0.74, 0.06, 0.5, 0.05, null, 0, 0, -0.42),
      // the fin, climbing to the tail, and the lamp in the end of it
      T(body, 1.86, 1.06, s * 0.82, 1.5, 0.42, 0.36, 0.13, 0.05, lit),
      P(GEO.box, body, 2.3, 1.1, s * 0.82, 0.56, 0.3, 0.09, lit, 0, 0, 0.32),
      P(GEO.cone8, 0xff2a3a, 2.66, 0.98, s * 0.82, 0.2, 0.34, 0.2, { glow: 2.2 }, 0, 0, -PI / 2),
      // a cream flash down the side with a chrome edge, and a lamp at the front
      P(GEO.box, cream, 0.9, 0.7, s * 0.925, 2.9, 0.16, 0.03),
      P(GEO.box, steel, -0.1, 0.6, s * 0.935, 4.8, 0.035, 0.03),
      P(GEO.cyl12, steel, -2.52, 0.74, s * 0.68, 0.34, 0.16, 0.34, null, 0, 0, PI / 2),
      P(GEO.cyl12, 0xfff2c8, -2.6, 0.74, s * 0.68, 0.26, 0.05, 0.26, { glow: 0.9 }, 0, 0, PI / 2),
      // the wheels: a tyre, its white wall and a hub, each [colour, how far out, how wide, how thick]
      [-1.62, 1.55].flatMap((x) => [[black, 0.86, 0.74, 0.24], [cream, 0.985, 0.54, 0.02], [steel, 1, 0.3, 0.03]].map(([c, z, w, d]) => P(GEO.cyl12, c, x, 0.36, s * z, w, d, w, null, PI / 2))),
    ]),
  ];
}

/** Its wing mirror, looking along +z. */
const mirrorParts = () => [
  P(GEO.cyl12, 0xd6e2f2, 0, 0, -0.02, 0.5, 0.07, 0.36, { top: 0xffffff }, PI / 2),
  P(GEO.cyl12, 0x9fe8ff, 0, 0, 0.018, 0.42, 0.012, 0.29, { glow: 0.5 }, PI / 2),
  P(GEO.box, 0xffffff, 0.03, 0.01, 0.027, 0.04, 0.24, 0.004, { glow: 0.8 }, 0, 0, -0.6),
  P(GEO.box, 0xd6e2f2, 0, -0.24, -0.03, 0.045, 0.2, 0.045),
];

/** A comb, held by its end: it lies along +z from the fist, teeth down. */
const combParts = () => [
  P(GEO.box, 0xff5a90, 0, 0.012, 0.17, 0.026, 0.05, 0.4, { glow: 0.35 }),
  times(9, (i) => P(GEO.box, PINK, 0, -0.04, 0.09 + i * 0.033, 0.018, 0.075, 0.015, { glow: 0.3 })),
];

/** One hair out of place: a curl standing up from the origin. */
const strandParts = () => along([[0, 0], [0.012, 0.09], [0, 0.18], [-0.05, 0.255], [-0.12, 0.27], [-0.165, 0.22], [-0.14, 0.17]], GEO.box, 0x1b1a26, (i) => 0.036 - i * 0.004);

/** A pompadour, for anyone: white here, and coloured a head at a time. The crown of the head is the origin. */
const wigParts = () => [
  P(GEO.box, 0x9a9a9a, 0, -0.02, -0.12, 0.52, 0.18, 0.5),
  P(GEO.box, 0xa8a8a8, 0, 0.17, 0.04, 0.44, 0.46, 0.6, { top: 0xffffff }, -0.42),
  P(GEO.cyl, 0xa8a8a8, 0, 0.32, 0.32, 0.42, 0.46, 0.42, { top: 0xffffff }, 0, 0, PI / 2),
  P(GEO.torus, 0xc8c8c8, 0.07, 0.06, 0.46, 0.2, 0.2, 0.32),
  P(GEO.box, 0x9a9a9a, 0, 0.03, -0.42, 0.34, 0.15, 0.2, null, 0.5),
];
// where one sits on each kind of head (up and forward, in its own space), how big it is and how wide
const HEAD = { grub: [0.98, 0.04, 1, 1.62], skitter: [0.6, 0.2, 0.72, 1], brute: [2.56, 0.12, 1.55, 1.55], bloat: [1.5, 0.1, 1.1, 1.3] };

/** The big one's, with a shotgun put through the middle of it, and still glowing. */
const partedParts = () => [
  P(GEO.box, 0x2a1210, 0, 0, -0.02, 0.12, 0.08, 0.9),
  [1, -1].map((s) => [
    P(GEO.box, 0xe8b040, s * 0.2, 0.05, -0.02, 0.3, 0.13, 0.9, { top: 0xffe08a }, 0, 0, -s * 0.34),
    P(GEO.box, 0xe8b040, s * 0.35, -0.12, 0, 0.11, 0.34, 0.8, { top: 0xffd870 }, 0, 0, s * 0.1),
    P(GEO.cyl, 0xe8b040, s * 0.27, 0, 0.42, 0.2, 0.2, 0.2, { top: 0xffe08a }, 0, 0, PI / 2),
    P(GEO.box, 0xff7a1e, s * 0.065, 0.07, 0, 0.02, 0.05, 0.86, { glow: 1.6 }),
  ]),
];

/** The big one's eyes and brows, for it has more acting to do than most, and that hair. dress() puts it on. */
function faceOf(s) {
  const group = new THREE.Group();
  s.eyes = [1, -1].map((side) => {
    const pupil = piece(s, [P(GEO.ico1, 0x1a0d16, 0, 0, 0, 0.085, 0.1, 0.05)], false);
    const brow = piece(s, [P(GEO.box, 0xd89a2c, 0, 0, 0, 0.21, 0.055, 0.06)], false);
    group.add(piece(s, [P(GEO.ico1, 0xffffff, side * 0.12, -0.115, 0.29, 0.2, 0.21, 0.13, { glow: 0.3 })]), pupil, brow);
    return { side, pupil, brow };
  });
  group.add((s.parted = piece(s, partedParts())));
  group.matrixAutoUpdate = false;
  return group;
}

// the barber's sign, in lines of light: his hair, his face, the edge of his hair and an eye; and a comb
const PORTRAIT = [
  [[-0.72, -0.5], [-1.0, -0.1], [-1.05, 0.4], [-0.85, 0.85], [-0.4, 1.12], [0.1, 1.2], [0.6, 1.38], [1.05, 1.42], [1.38, 1.22], [1.45, 0.88], [1.22, 0.62], [0.9, 0.62], [0.78, 0.82], [0.92, 1.0], [1.1, 0.94]],
  [[0.84, 0.5], [0.88, 0.2], [1.14, -0.12], [0.92, -0.22], [0.98, -0.4], [0.88, -0.5], [0.92, -0.74], [0.65, -0.9], [0.05, -0.72], [-0.12, -0.5]],
  [[0.62, 0.5], [0.08, 0.5], [-0.12, 0.28], [-0.12, -0.28], [-0.32, -0.28], [-0.36, 0.02]],
  [[0.5, 0.2], [0.8, 0.17]],
];
const COMB = [[[-0.62, 0], [0.62, 0]], ...times(7, (i) => [[-0.54 + i * 0.18, 0], [-0.54 + i * 0.18, -0.3]])];

/** The sign on its poles, facing +z. Returns { group, face, word, combs }: its lights, the comb in the two places it goes. */
function signOf(s) {
  const group = new THREE.Group();
  group.add(
    piece(s, [
      P(GEO.box, 0x151038, 0.15, -0.2, 0, 3.5, 5.1, 0.2),
      [2.38, -2.78].map((y) => P(GEO.box, 0x3a4a8a, 0.15, y, 0, 3.7, 0.12, 0.3)),
      [2, -1.7].map((x) => P(GEO.box, 0x3a4a8a, x, -0.2, 0, 0.12, 5.2, 0.3)),
      [-1.1, 1.4].map((x) => P(GEO.box, 0x2a3266, x, -4.6, -0.05, 0.22, 3.8, 0.22)),
    ]),
  );
  // each is a dark glass tube, and the light that comes and goes in it
  const light = (lines, w, color, power, x = 0, y = 0, a = 0) =>
    [[0.055, 0x33285e, 1], [w, color, power]].map(([thick, tint, glow]) => {
      const m = new THREE.Mesh(merge(lines.map((l) => along(l, GEO.cyl6, 0xffffff, () => thick, 0.16)), { raw: true }), flat(tint, glow));
      m.position.set(x, y, 0);
      m.rotation.z = a;
      group.add(m);
      return m;
    })[1];
  const set = letters('CUTS', 1);
  const word = set.flatMap((l) => l.contours).map((c) => times(c.length / 2 + 1, (i) => [c[(i * 2) % c.length], c[(i * 2 + 1) % c.length]]));
  return {
    group,
    face: light(PORTRAIT, 0.085, PINK, 3.2),
    word: light(word, 0.06, CYAN, 2.2, 0.15 - (set[3].x + set[3].w) / 2, -2.35),
    combs: [light(COMB, 0.08, CYAN, 2.6, 0.95, 1.86, -0.08), light(COMB, 0.08, CYAN, 2.6, -0.38, 1.6, 0.42)],
  };
}

/** Round the lot: dark blocks with a few windows lit, poles along the road, and paint on the ground. */
function streetParts() {
  const rnd = mulberry32(5);
  const dark = 0x140f38;
  return [
    times(46, (i) => {
      const a = (i / 46) * TAU;
      if (Math.abs(a - PI) < 0.2) return []; // the road goes out here, to the moon
      const [x, z, h, w] = [Math.sin(a) * (74 + rnd() * 10), Math.cos(a) * (74 + rnd() * 10), 5 + rnd() * rnd() * 16, 7 + rnd() * 6];
      const pane = () => {
        const u = (rnd() - 0.5) * w * 0.7;
        return P(GEO.box, rnd() < 0.6 ? 0xffd27a : PINK, x - Math.sin(a) * 2.05 + Math.cos(a) * u, h * (0.3 + rnd() * 0.5), z - Math.cos(a) * 2.05 - Math.sin(a) * u, 0.7, 0.9, 0.1, { glow: 1.6 }, 0, a);
      };
      return [P(GEO.box, 0x120e36, x, h / 2, z, w, h, 4, null, 0, a), times(3, pane)];
    }),
    [-15, 15].flatMap((x) => times(7, (i) => [P(GEO.box, dark, x, 4, -12 - i * 9, 0.24, 8, 0.24), P(GEO.box, dark, x, 7.4, -12 - i * 9, 2.4, 0.16, 0.16), [-1, 1].map((k) => P(GEO.box, dark, x + k, 7.3, -16.5 - i * 9, 0.05, 0.05, 9))])),
    times(14, (i) => P(GEO.box, 0xe8e4ff, -0.35, 0.004, -5 - i * 4, 0.2, 0.008, 2)), // the middle of the road
    times(11, (i) => P(GEO.box, 0xa8a0e0, (i - 5) * 2.9 + 1.1, 0.004, 3.4, 0.12, 0.008, 5)), // the bays he has parked across
  ];
}

// ------------------------------------------------------------------ hair, and who has it

const [_m, _n] = [new THREE.Matrix4(), new THREE.Matrix4()];
const [_p, _a, _s] = [V(), V(), V()];
const [_q, _r] = [new THREE.Quaternion(), new THREE.Quaternion()];
const _e = new THREE.Euler();
const _c = new THREE.Color();

/** Where the crown of creature `m`'s head is this frame, as a matrix (actor.js: Mobs.render has its moves). */
function crownOf(m, out) {
  const { hop: hops } = m.def;
  _q.setFromEuler(_e.set(m.pitch, m.yaw, m.roll, 'YXZ'));
  _s.set(1, hops ? 1 + Math.sin(m.phase) * 0.06 : 1, 1).multiplyScalar(m.scale);
  _p.set(m.x, m.y + (hops && !m.air ? Math.abs(Math.sin(m.phase * 0.5)) * 0.009 * hops : 0), m.z);
  if (m.air) {
    _a.set(0, m.h * m.scale * 0.5, 0);
    _p.add(_a).sub(_a.applyQuaternion(_q));
  }
  const [y, z, k, wide] = HEAD[m.type];
  return out.compose(_p, _q, _s).multiply(_n.makeTranslation(0, y, z)).scale(_s.set(wide, k, k));
}

const FALL = 5.5; // hair is light: half of what gravity does to it (m/s2)

/** The hair comes off `m` and goes by itself, at (vx, vy, vz), to land the right way up. */
function unhair(s, m, vx, vy, vz) {
  crownOf(m, _m).decompose(_p, _q, _s);
  const secs = (vy + Math.sqrt(vy * vy + 4 * FALL * Math.max(0, _p.y - 0.08))) / (2 * FALL);
  s.loose.push({ at: _p.clone(), v: V(vx, vy, vz), k: _s.y, yaw: m.yaw, spin: (TAU * Math.round(1 + secs * 1.5)) / secs, secs, from: s.t, wig: m.wig });
  m.bald = true;
}

/** Put everybody's hair on, and the big one's face. A shot's after(), once they have all moved. */
function dress(s) {
  const { big, wigs } = s;
  s.face.visible = big.visible;
  s.parted.visible = s.i > 3; // since the shot that did it
  crownOf(big, s.face.matrix);
  for (const { side, pupil, brow } of s.eyes) {
    pupil.position.set(side * 0.12 + big.peek[0] * 0.03, -0.11 + big.peek[1] * 0.035, 0.345);
    brow.position.set(side * 0.125, Math.abs(big.brow) * 0.015, 0.36);
    brow.rotation.z = side * big.brow * 0.45;
  }
  let n = 0;
  const put = (mat, wig) => {
    wigs.setMatrixAt(n, mat);
    wigs.setColorAt(n++, _c.set(wig));
  };
  for (const m of s.mobs.list) if (m.visible && !m.bald && !(m === big && s.parted.visible)) put(crownOf(m, _m), m.wig);
  for (const l of s.loose) {
    const t = Math.min(l.secs, s.t - l.from);
    _p.copy(l.at).addScaledVector(l.v, t).setY(l.at.y + l.v.y * t - FALL * t * t);
    put(_m.compose(_p, _q.setFromEuler(_e.set(-l.spin * t, l.yaw, 0, 'YXZ')), _s.setScalar(l.k)), l.wig);
  }
  wigs.count = n;
  wigs.instanceMatrix.needsUpdate = wigs.instanceColor.needsUpdate = true;
}

/** How many snaps have been stepped on by `t`, easing through each, and how high the hop is now. */
const stepped = (t, snaps) => snaps.reduce((n, a) => n + ease.out3(span(t, a, a + 0.17)), 0);
const hopped = (t, snaps) => snaps.reduce((n, a) => n + arc(span(t, a, a + 0.2)), 0) * 0.22;

/** The gang comes on, a step at each of `snaps`. It begins `z` nearer than its place, open by `gap` down the middle, and looks at (0, `at`). */
function close(s, t, snaps, { z = 0, gap = 0.15, at = 1 } = {}) {
  for (const m of s.gang) Object.assign(m, { x: m.home[0] + m.side * gap, y: hopped(t, snaps), z: m.home[1] + z + stepped(t, snaps) }).face(0, at);
}

// ------------------------------------------------------------------ what he does

export const FIST = [0, -0.29, 0]; // on a forearm
const CURL = [0.05, 0.24, 0.36]; // on the roll of his hair, where one will not lie down

/**
 * A clean start to a shot: `cast` on the set with him, nobody bald or in the air, and `what` in his
 * right hand, 'comb' or 'gun'. The other one is in his pocket, or down the back of his belt.
 */
function enter(s, what, ...cast) {
  const { gun } = s.hero.rig;
  for (const m of s.mobs.list) Object.assign(m, { y: 0, pitch: 0, roll: 0, air: false, bald: false });
  s.loose = [];
  s.bangAt = -9;
  s.cam.hand = 0.4;
  s.hero.auto = false;
  s.hero.onPose = null;
  s.hero.look().hand('R', null);
  s.hero.attach('quiff', s.strand, CURL);
  s.hero.attach('foreR', s.comb, FIST);
  if (what === 'gun') s.hero.attach('foreR', gun, FIST);
  else s.hero.attach('chest', gun, [-0.1, 0.05, -0.215], [PI / 2, 0, 0.12]);
  gun.visible = true;
  return s.only(s.hero, s.wigs, s.strand, what === 'comb' && s.comb, ...cast);
}

/** Turn a thing in a fist to lie along `to` with its underside to `down`, both in the space of `bone`. */
export function lay(thing, to, down, bone) {
  const z = _a.fromArray(to).normalize().clone();
  const y = _p.fromArray(down).negate().clone();
  y.addScaledVector(z, -y.dot(z)).normalize();
  _q.setFromRotationMatrix(_m.makeBasis(_s.crossVectors(y, z), y, z));
  bone.getWorldQuaternion(_r).multiply(_q);
  thing.quaternion.copy(thing.parent.getWorldQuaternion(_q).invert().multiply(_r));
}

/** The comb through his hair: k is 0 at the front of the roll and 1 at the back, and `off` lifts it clear to come forward again. */
function stroke(s, k, off = 0) {
  s.hero.hand('R', [lerp(-0.3, -0.32, k) - off * 0.1, lerp(0.46, 0.4, k) + off * 0.06 + arc(k) * 0.03, lerp(0.34, -0.1, k)], { space: 'head', pole: [-1, -0.25, 0.1], stretch: 1.4 });
  s.hero.onPose = (r) => lay(s.comb, [0.8, 0.45, -0.1], [-0.35, -1, 0], r.head);
}
/** Over on one beat and back on the next: beat `b`. */
const combing = (s, b) => (b % 2 < 1 ? stroke(s, ease.io(b % 1)) : stroke(s, 1 - ease.io(b % 1), arc(b % 1)));

/** The gun in his fist at `at`, pointing along `to`, both in the chest's space. */
export function aim(s, at, to) {
  s.hero.hand('R', at, { pole: [-1, -0.6, 0.3], stretch: 1.8 });
  s.hero.onPose = (r) => lay(r.gun, to, [0, -1, -0.01], r.chest);
}

/** The gun goes off along (dx, dy, dz) in the world, and `list` goes with it. */
function blast(s, dx, dy, dz, list, jolt = 0.5) {
  const { x, y, z } = s.hero.point('foreR', FIST).add(V(dx, dy, dz).multiplyScalar(0.5));
  const off = (k) => (s.rnd() - 0.5) * k;
  s.hold(0.07).hit('impact', 0.8, 1.35).sfx('shot', 1, 0.45).sfx('boom', 0.7, 1.7);
  s.cam.shake(jolt);
  for (let i = 0; i < 9; i++) s.fx.bolt(x, y, z, x + dx * 9 + off(2.6), y + dy * 9 + off(2.6), z + dz * 9 + off(2.6), 0, 0xffc978, 0.26);
  for (let i = 0; i < 12; i++) s.fx.puff(x + dx * i * 0.12, y + dy * i * 0.12, z + dz * i * 0.12, i % 3 ? 0xffb060 : 0xfff0c0, dx * (3 + i) + off(1), dy * (3 + i) + s.rnd(), dz * (3 + i), 0.16 + i * 0.02, 0, 0.7 - i * 0.03);
  for (const k of [0.3, 0.6]) s.fx.puff(x + dx * k, y + dy * k, z + dz * k, 0xffd8a0, dx * 4, dy * 4, dz * 4, 0.1 + jolt * 0.1, 0, (2 + jolt * 4) * k);
  s.fx.burst(x, y, z, 0xffb060, 26, 12, 0.35, 4, 1, 0.34);
  s.bang.from.set(x + dx * 1.6, y + dy * 1.6 + 0.3, z + dz * 1.6 - 0.8);
  s.bang.at.set(s.hero.pos.x, 1.2, s.hero.pos.z);
  s.bangAt = s.t;
  for (const m of list) {
    unhair(s, m, dx * (1.5 + s.rnd() * 2), 4 + s.rnd() * 2.5, dz * 2 + off(1.6));
    m.toss(dx * (8 + s.rnd() * 4) + off(2), dy * 8 + 4 + s.rnd() * 4, dz * 9 + s.rnd() * 3, { grav: 20 });
  }
}

/** His one hair out of place: how far up it stands (0..1), still shaking from something `b` beats ago. */
function strand(s, up, b = 9) {
  s.strand.visible = up > 0;
  s.strand.scale.y = up;
  s.strand.rotation.z = Math.sin(b * 11) * 0.4 * Math.exp(-Math.max(0, b) * 2) + (1 - up) * 0.9;
}

/** The sign: its comb goes over and back on the beat. */
function lights(s, b, on = true) {
  s.sign.face.visible = s.sign.word.visible = on;
  s.sign.combs.forEach((c, i) => (c.visible = on && Math.floor(b) % 2 === i));
}

/** The lens in his wing mirror: the moon behind his hair, and the rim round it all. `near` (0..1) goes in on him. */
function mirror(s, near = 0) {
  s.moon.position.set(14, 29, -100);
  s.cam.set([0, 1.36, 3.1], [lerp(-0.02, 0.2, near), lerp(1.77, 2, near), 0], lerp(38, 29, near));
  const L = s.ink;
  const w = Math.min(80, L.w - 5);
  const ring = (rx, ry) => times(72, (i) => [Math.cos, Math.sin].map((f, k) => Math.sign(f((i / 72) * TAU)) * Math.abs(f((i / 72) * TAU)) ** 0.62 * (k ? ry : rx))).flat();
  L.shape([[-L.w - 2, -52, L.w + 2, -52, L.w + 2, 52, -L.w - 2, 52], ring(w, 41)], 0x0b0a24);
  L.shape([ring(w + 3.4, 44), ring(w, 41)], 0xf4faff, { to: 0x5a6aa8 });
  L.shape([ring(w + 0.9, 41.7), ring(w - 0.2, 40.8)], 0x1a1c48);
  for (const [x, k] of [[-w * 0.62, 5], [-w * 0.5, 1.6]]) L.poly([x, -44, x + k, -44, x + k + 34, 44, x + 34, 44], 0xffffff, { alpha: 0.06 });
}

export default {
  id: 'shank',
  name: 'SHANK',
  line: 'SPLITS HAIRS!',
  bpm: BPM,
  set: { floor: { color: 0x4a4684, r: 110 }, look: LOOK },

  build(s) {
    s.car = s.prop(carParts(), { at: [0.5, 0, 1.75] });
    s.glass = s.prop(mirrorParts());
    // not flat(), which stands clear of the haze and would dazzle
    s.moon = s.prop(new THREE.CircleGeometry(15, 48), { mat: glow({ key: 'shankmoon', color: 0xe4f2ff, vertexColors: false, power: 2.8 }) });
    s.street = s.prop(streetParts(), { ink: false });
    s.sign = signOf(s);
    s.prop(s.sign.group, { yaw: PI });

    // the gang: ranks of it, five to a side of the road's middle
    const kinds = ['grub', 'grub', 'skitter', 'grub', 'bloat', 'grub', 'skitter'];
    s.crowd = times(110, (n) => {
      const [row, i, out] = [Math.floor(n / 10), n % 10, n % 5];
      const side = i < 5 ? -1 : 1;
      const home = [-0.35 + side * (0.85 + out * 1.5 + (s.rnd() - 0.5) * 0.5), -4.2 - row * 1.9 - (s.rnd() - 0.5) * 0.7];
      return s.mob(kinds[(i * 3 + row * 5) % 7], { wig: [0x5058b8, 0xa8482c, 0x7c46b4][(i + row * 2) % 3], side, out, row, home });
    });
    s.gang = s.crowd.slice(0, 40);
    s.big = s.mob('brute', { scale: 0.82, wig: 0xffcf5a, peek: [0, 0], brow: 0 });

    // everybody's hair, and the big one's eyes under it
    const geo = merge(wigParts(), { raw: true });
    s.wigs = s.prop(new THREE.InstancedMesh(geo, s.mat, 140));
    s.wigs.setColorAt(0, _c.set(0xffffff));
    outline(s.wigs, s.line, hullOf(geo));
    s.face = s.prop(faceOf(s));

    // his own: the hair that will not lie down, the comb, its pocket, and a gun for when it is in the air
    s.strand = s.prop(strandParts());
    s.comb = s.prop(combParts());
    s.pocket = s.prop([P(GEO.box, s.hero.pm.skin === 'promking' ? 0x24242f : 0xb02a28, 0, 0, 0, 0.17, 0.19, 0.07)]);
    s.hero.attach('body', s.pocket, [-0.12, -0.03, -0.16]);
    s.tucked = s.prop([P(GEO.box, 0xff5a90, 0, 0, 0, 0.03, 0.17, 0.06, { glow: 0.35 })]);
    s.hero.attach('body', s.tucked, [-0.12, 0.1, -0.17], [-0.15, 0, 0.1]);
    for (const a of [s.hero, s.star]) a.rig.gun.scale.setScalar(1.35); // a little larger than in play, for the lens
    s.thrown = s.prop(s.hero.rig.gun.clone());
    s.bang = s.spot({ angle: 1.1, color: 0xffb070, power: 0, beam: 0 });
  },

  always(s) {
    s.big.phase = 0; // the big one does not breathe, or its hair would slide about on it
    s.bang.power = 9 * Math.exp(-(s.t - s.bangAt) * 13);
  },

  shots: [
    // ---- 0. a barber's sign, combing its hair in time; and under it, somebody else doing the same
    {
      beats: 6,
      start(s) {
        enter(s, 'comb', s.gang, s.car, s.street, s.sign.group).sunFrom(34, 2.6);
        s.sign.group.position.set(-0.7, 7.5, 10);
        s.hero.place(0, 0, 0).pose({ lean: 0.24, legL: 0.42, kneeL: 0.3, legR: -0.06, kneeR: 0.16, splay: 0.16, roll: 0.05, twist: 0.1 }).look(0, -0.1, 0.06).settle();
      },
      cues: [[0.3, (s) => s.sfx('zap', 0.4, 1.5)], [0.54, (s) => s.sfx('zap', 0.3, 1.9)]],
      play(s, t) {
        const b = t / B;
        lights(s, b, t > 0.3 && !(t > 0.36 && t < 0.42) && !(t > 0.5 && t < 0.54)); // it comes on with a stutter
        combing(s, b);
        strand(s, 0);
        close(s, t, [3 * B, 5 * B], { gap: 0.5, at: 0 });
        s.cam.set(
          key(b, [[0, [-0.4, 7.7, 2.6]], [1.4, [-0.4, 7.7, 2.4], 'linear'], [3.6, [-0.3, 0.75, -5.9], 'io3'], [6, [-0.25, 0.75, -5.5], 'linear']]),
          key(b, [[1.4, [-0.85, 7.5, 10]], [3.6, [-0.35, 2.05, 0], 'io3']]),
          45,
        );
      },
    },

    // ---- 1. in the mirror: his hair, the moon, and company. The big one comes to see to its own
    {
      beats: 8,
      start(s) {
        enter(s, 'comb', s.gang, s.big, s.moon, s.street).sunFrom(24, 0.5);
        s.hero.place(0.42, 0, 0).pose({ lean: 0.1, twist: 0.12 }).settle();
      },
      cues: [
        [6 * B, (s) => s.hit('scratch', 1).sfx('hit', 1).cam.shake(0.2)],
        [6.2 * B, (s) => s.sfx('pad', 0.7, 1.4)],
      ],
      play(s, t) {
        const b = t / B;
        const jog = ease.out(span(b, 6, 6.15));
        const knock = jog * Math.exp(-(b - 6) * 1.6);
        if (b < 6) combing(s, b);
        else stroke(s, 0.25, jog * 1.2);
        strand(s, ease.spring(span(b, 6.05, 8)), b - 6.05);
        s.hero.pos.x = 0.42 + knock * 0.12;
        s.hero.look(-0.1 + 0.1 * Math.sin(b), 0.02, 0.08 + knock * 0.2);
        close(s, t, [1 * B, 3 * B, 5 * B], { z: -3.2 });
        Object.assign(s.big, {
          x: key(b, [[2.2, -4.2], [3.6, -1.2, 'out3'], [5.8, -1.2], [6, -0.95, 'in'], [6.5, -1.2, 'out']]),
          z: -1.5,
          roll: key(b, [[2.2, 0.25], [3.6, -0.12, 'out3'], [5.8, -0.05], [6, -0.2, 'in'], [6.5, 0, 'out']]),
          pitch: 0.16,
          yaw: key(b, [[4, 0.35], [4.3, -0.25, 'out3'], [5, -0.25], [5.3, 0.4, 'out3']]), // this side, then the other
          peek: b < 7 ? [0.5, 0] : [1, 0.2],
          brow: b < 6 ? 0.2 : -0.6,
        });
        mirror(s, ease.io(span(b, 6.3, 7.2)));
      },
    },

    // ---- 2. the comb goes away. They watch it go
    {
      beats: 3.5,
      start(s) {
        enter(s, 'comb', s.street, s.car, s.pocket).sunFrom(35, -0.9);
        s.hero.place(0, 0, 0).pose({ lean: 0.05 }).settle();
        s.hero.onPose = (r) => lay(s.comb, [0.1, -1, 0.1], [0, 0.1, 1], r.chest);
        s.watchers = [[0, 0.35, -1.25], [1, 0.75, -2.0], [3, 0.1, -2.35], [5, 1.3, -1.6]].map(([i, x, z]) => Object.assign(s.gang[i], { visible: true, x, rest: z, pitch: 0.1 }));
      },
      cues: [
        [1.2 * B, (s) => s.sfx('ui', 0.8, 0.7)],
        [2 * B, (s) => s.hit('snap', 1)],
      ],
      play(s, t) {
        const b = t / B;
        strand(s, 1);
        // down into the pocket, a moment there, and round behind him for something else
        const at = key(b, [
          [0, [-0.4, 0.42, -0.1]], [0.6, [-0.24, 0.24, -0.26]], [1.2, [-0.2, 0, -0.22]], [1.9, [-0.2, 0, -0.22]],
          [2.6, [-0.16, 0.12, -0.3]], [3, [-0.13, 0.1, -0.26]], [3.5, [-0.3, 0.42, -0.2], 'in'],
        ]);
        s.hero.hand('R', at, { pole: [-1, 0.1, -0.9], stretch: 1.2 });
        s.comb.visible = b < 1.25;
        s.tucked.visible = !s.comb.visible;
        for (const m of s.watchers) Object.assign(m, { y: hopped(t, [2 * B]), z: m.rest - stepped(t, [2 * B]) * 0.7 }).face(-0.3, 0);
        s.cam.set([-2.7, 0.95, -0.55], [0, 1.0, -0.6], 33);
      },
    },

    // ---- 3. back in the mirror. He does not turn round
    {
      beats: 2.5,
      start(s) {
        enter(s, 'gun', s.gang, s.big, s.moon, s.street).sunFrom(24, 0.5);
        s.hero.place(0.42, 0, 0).pose({ lean: 0.04 }).settle();
      },
      cues: [[1 * B, (s) => s.sfx('latch', 0.6, 1.6)]],
      play(s, t) {
        const b = t / B;
        const k = ease.back(span(b, 0, 0.8));
        const back = ease.io(span(b, 0.9, 1.4));
        strand(s, 1);
        aim(s, [lerp(-0.45, -0.38, k), lerp(0.1, 0.68, k), 0.16], [lerp(-0.2, -0.42, k), lerp(-1, 0.62, k), -0.7]);
        close(s, t, [], { z: -0.6 });
        Object.assign(s.big, { x: -1.2 - 0.1 * back, z: -1.3, roll: 0.1 * back, pitch: 0.1, yaw: 0.6, peek: [1, 0.3], brow: -1 });
        mirror(s, b * 0.03);
      },
    },

    // ---- 4. the parting
    {
      beats: 5,
      start(s) {
        enter(s, 'gun', s.crowd, s.big, s.car, s.moon, s.street).sunFrom(30, 0.4);
        s.car.position.x = 1.6;
        s.hero.place(0, 0, 0).pose({ lean: 0.06, splay: 0.12 }).look(0, 0.05, 0);
        aim(s, [-0.38, 0.68, 0.16], [-0.2, 0.3, -1]);
        s.hero.settle();
        blast(s, -0.05, 0.02, -1, [], 1);
        s.impact(0.13).hit('impact', 1.1).sfx('boom', 1, 0.8);
        for (let i = 0; i < 16; i++) {
          const a = (i / 15 - 0.5) * 1.5;
          s.fx.bolt(-0.5, 1.9, -0.5, -0.5 + Math.sin(a) * 30, 1 + s.rnd() * 9, -0.5 - Math.cos(a) * 24, 0, 0xffc978, 0.4);
        }
        for (let i = 0; i < 9; i++) s.fx.dust(-0.4, 0.3, -2 - i * 2.4, 4, 4, 1.6, 1.4, 0.9);
      },
      play(s, t) {
        s.slow = s.rt > 0.3 && s.rt < 0.62 ? 0.3 : 1; // a breath, with the front of them in the air
        s.speed = 1 - span(s.rt, 0.2, 0.7);
        strand(s, 1, t / B);
        const kick = Math.exp(-t * 7);
        aim(s, [-0.38, 0.68 - kick * 0.1, 0.16 + kick * 0.12], [-0.2, 0.3 + kick, -1]);
        // over they go, to either side, from the front rank to the back
        for (const m of s.crowd) {
          const at = 0.03 + m.row * 0.1 + m.out * 0.03;
          const k = span(t, at, at + 0.5);
          const x = m.home[0] + m.side * (0.9 + m.out * 0.3) * ease.out3(k);
          Object.assign(m, { x, y: arc(k) * Math.max(1.5, 3 - m.row * 0.3), z: m.home[1], roll: -m.side * 1.15 * ease.back(k), yaw: 0 });
        }
        Object.assign(s.big, { x: -1.15, z: -0.9, yaw: 0.3, roll: 0.06, pitch: -0.08, peek: [0, 1], brow: -1 });
        const up = ease.io3(span(t, 0.26, 1));
        s.moon.position.set(lerp(-5, -0.4, up), lerp(40, 15.4, up), -100);
        s.cam.set([lerp(0.1, -0.35, up), lerp(1.5, 6, up), lerp(2.1, 7, up) + t * 0.2], [lerp(-0.25, -0.35, up), lerp(2.0, 1.86, up), lerp(0, -9, up)], lerp(56, 62, up));
      },
    },

    // ---- 5. the rumble. His left hand never leaves the jacket; his right would sooner be doing his hair
    {
      beats: 7,
      start(s) {
        enter(s, 'gun', s.big, s.car, s.street, s.sign.group).sunFrom(46, PI + 0.7);
        s.sign.group.position.set(-3.4, 6.5, 7.5);
        s.hero.place(0, 0, PI).pose({ splay: 0.2 });
        aim(s, [-0.92, 0.46, 0.12], [-1, 0.05, 0.1]);
        s.hero.settle();
        // who comes at him, a squad at a time: [which of the crowd, from, to, leaves, arrives], in beats
        s.squads = [
          [[0, [2, 0.4, -0.2], [1.5, 0.6, -0.2], -1, 0], [1, [2.6, 0.9, 0.3], [2, 1.3, 0.3], -1, 0], [2, [2.6, 0, -0.6], [2.1, 0.1, -0.6], -1, 0]],
          [[3, [-5, 0, -0.8], [-1.5, 0.6, -0.1], 0.9, 2], [4, [-5.5, 0, 0.6], [-2.2, 0.9, 0.3], 0.9, 2], [5, [-5, 0, -1.6], [-2.1, 0.1, -0.8], 0.9, 2]],
          [-1.62, -1.15, -0.62, 0.62, 1.15, 1.62].map((a, i) => [[10, 12, 11, 13, 14, 15][i], [Math.sin(a) * 6, 0, -Math.cos(a) * 4], [Math.sin(a) * 1.8, 0, -Math.cos(a) * 1.8], 2 + i * 0.06, 2.9 + i * 0.06]),
          times(7, (i) => [20 + i, [(i - 3) * 1.8, 0.5, 5], [(i - 3) * 0.5, 2.6 + (i % 2) * 0.7, 0.5 + (i % 3) * 0.2], 4.4 + (i % 3) * 0.1, 6]),
        ].map((squad) => squad.map(([n, from, to, leaves, comes]) => Object.assign(s.crowd[n], { from, to, leaves, comes })));
        for (const m of s.squads[0]) [m.x, m.y, m.z, m.visible] = [...m.to, true];
        blast(s, 1, 0.05, -0.1, s.squads[0]);
      },
      cues: [
        [2 * B, (s) => blast(s, -1, 0.05, -0.1, s.squads[1])],
        [2.45 * B, (s) => s.sfx('ui', 0.8, 1.6)],
        [3.08 * B, (s) => {
          s.sfx('swing', 0.9, 1.5).sfx('bow', 0.7, 1.3);
          for (const m of s.squads[2]) s.fx.bolt(0.6, 1.4, -0.4, m.to[0] * 0.8, m.h + 0.2, m.to[2] * 0.8, 0, 0xff8a6a, 0.14);
        }],
        ...times(6, (i) => [(3.67 + i / 3) * B, (s) => {
          const m = s.squads[2][i];
          unhair(s, m, m.x * 2.2, 3, m.z * 0.6);
          m.die([PINK, CYAN, 0xffe14a][i % 3], 16);
        }]),
        [5 * B, (s) => s.sfx('latch', 1, 1.1)],
        [6 * B, (s) => blast(s, 0.05, 1, -0.05, s.squads[3], 0.9)],
        ...times(7, (i) => [(6.25 + ((i * 3) % 7) * 0.09) * B, (s) => s.squads[3][i].die([PINK, CYAN, 0xffe14a][i % 3], 22)]),
      ],
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        lights(s, b);
        strand(s, 1 - span(b, 3.9, 4) + ease.spring(span(b, 4.4, 6)), b < 2 ? b : b < 4.4 ? b - 2 : b < 6 ? b - 4.4 : b - 6);

        // each shot shoves him: along the ground, and the last one down into his knees
        const dip = arc(span(b, 5.95, 6.9));
        h.pos.x = key(b, [[0, 0.08], [0.6, -0.08, 'out3'], [2, -0.08], [2.6, 0.08, 'out3']]);
        const twist = key(b, [[0, -0.2], [1, -0.2], [1.7, 0.25], [2.8, 0.35], [3.2, -0.45, 'out3'], [3.7, 0]]);
        h.pose({ splay: 0.2, legL: 0.1 + dip * 0.4, kneeL: 0.12 + dip * 0.8, legR: -0.08 + dip * 0.4, kneeR: 0.12 + dip * 0.8, twist }, 1, 40);
        h.look(0, 0, 0.14 * span(b, 3.4, 3.8) * (1 - span(b, 4.4, 4.9)));

        // his arm: right, left, up with the gun and out with the blades, a pat for the hair, catch, and up
        const at = key(b, [
          [0, [-0.92, 0.46, 0.12]], [0.35, [-0.92, 0.76, 0.12], 'out'], [0.7, [-0.92, 0.46, 0.12], 'in'], [1, [-0.92, 0.46, 0.12]],
          [1.7, [0.2, 0.4, 0.42]], [2, [0.2, 0.4, 0.42]], [2.35, [0.2, 0.7, 0.42], 'out'],
          [2.65, [-0.2, 0.75, 0.42]], [2.95, [0.2, 0.42, 0.4]], [3.15, [-0.85, 0.5, 0.3], 'in'],
          [3.55, [-0.28, 1.32, 0.3]], [3.9, [-0.25, 1.18, 0.3], 'in'], [4.4, [-0.29, 1.1, 0]],
          [4.9, [-0.62, 0.4, 0.36]], [5.2, [-0.62, 0.3, 0.36], 'out'], [5.8, [-0.36, 1, 0.08], 'back'],
        ]);
        const to = key(b, [
          [0, [-1, 0.05, 0.1]], [0.35, [-1, 0.65, 0.1], 'out'], [0.7, [-1, 0.05, 0.1], 'in'], [1, [-1, 0.05, 0.1]],
          [1.35, [0, 0.05, 1.1], 'in'], [1.7, [1, 0.05, 0.1], 'out'], [2, [1, 0.05, 0.1]], [2.35, [1, 0.65, 0.1], 'out'],
          [4.9, [-0.4, 0.1, 1]], [5.2, [-0.4, 0.1, 1]], [5.8, [-0.05, 1, 0.1], 'back'],
        ]);
        aim(s, at, to);
        const up = span(b, 2.65, 5);
        s.thrown.visible = up > 0 && up < 1;
        h.rig.gun.visible = !s.thrown.visible;
        s.thrown.position.set(0.35 + 0.2 * up, 1.6 + hop(up, 1.7) - up * 0.3, -0.45);
        s.thrown.rotation.set(up * TAU * 3 - 1, 0.4, 0);

        // everybody jumps, and is met: the blades go out of his hand and into the third squad's hair
        const fly = span(b, 3.1, 3.33);
        s.squads.forEach((squad, i) => {
          for (const m of squad) {
            if (m.bald) continue;
            const k = span(b, m.leaves, m.comes);
            Object.assign(m, { visible: b >= m.leaves, x: lerp(m.from[0], m.to[0], k), y: lerp(m.from[1], m.to[1], k) + arc(k), z: lerp(m.from[2], m.to[2], k) }).face(0, 0);
            if (i !== 2 || !fly) continue;
            crownOf(m, _m).decompose(_p, _q, _s);
            s.batch.add('shank', lerp(0.6, _p.x * 0.88, fly), lerp(1.4, _p.y + 0.25 * _s.y, fly), lerp(-0.4, _p.z * 0.88, fly), 2.6, 2.6, 2.6, -0.2, Math.atan2(m.x, m.z) + PI, 0);
          }
        });
        // the big one is behind the car
        Object.assign(s.big, { x: -1.9, y: -0.75, z: 3.3, yaw: PI, peek: [Math.sign(Math.sin(b * PI * 0.5 + 0.6)), 0.2], brow: -1 });
        s.cam.set(
          key(b, [[0, [0.6, 1.15, -4.3]], [1.2, [0.5, 1.15, -4.2]], [2, [-0.2, 1.15, -4.2]], [3.1, [0.1, 1.5, -4.7]], [4.8, [0.1, 1.45, -4.3], 'linear'], [5.8, [0.2, 0.7, -4.4], 'io3']]),
          key(b, [[0, [0.5, 1.25, 0]], [1.2, [0.4, 1.2, 0]], [2, [-0.4, 1.2, 0]], [3.1, [0, 1.25, 0]], [4.8, [0, 1.3, 0]], [5.8, [0, 1.85, 0], 'io3']]),
          key(b, [[0, 48], [3.1, 44], [4.8, 42], [5.8, 60, 'io3']]),
        );
      },
    },

    // ---- 6. where were we. The big one holds the mirror now
    {
      beats: 5,
      start(s) {
        enter(s, 'comb', s.big, s.car, s.glass, s.moon, s.street).sunFrom(24, PI + 0.25);
        s.moon.position.set(3, 27, 100);
        s.moon.rotation.y = PI;
        s.hero.place(0.5, -0.5, -1.05).pose({ lean: 0.12, splay: 0.1 }).settle();
        // the last of the hair comes down round them
        s.loose = [[2.6, 0.2], [-3.3, -0.4], [1.9, -1.4], [-2.6, -1.3], [3.2, -0.9], [-3.6, 0.6], [1.6, 0.4]].map(([x, z], i) => {
          const secs = Math.sqrt((2.1 + i * 0.5) / FALL);
          return { at: V(x, 2.2 + i * 0.5, z), v: V(), k: 1, yaw: i * 2.1, spin: TAU / secs, secs, from: 0, wig: s.crowd[i].wig };
        });
      },
      cues: [[3 * B, (s) => s.sfx('gold', 0.6, 1.5)]],
      play(s, t) {
        const b = t / B;
        const shake = Math.sin(t * 90) * 0.012;
        Object.assign(s.big, { x: -1.45 + shake, z: 0.2, yaw: PI - 0.75, pitch: 0.06, peek: [0.9, 0.1], brow: -1 });
        s.glass.position.set(-1.03 + shake, 1.6, -0.3);
        s.glass.rotation.y = PI / 2 + 0.75;
        const k = ease.io(span(b, 0.6, 2.6));
        stroke(s, k, ease.out(span(b, 2.8, 3.2)) * 2);
        strand(s, 1 - k);
        const turn = ease.io(span(b, 3.1, 3.7));
        s.hero.look(-1.2 * turn, 0.05, 0.05 + 0.1 * turn).pose({ lean: 0.12 - 0.12 * turn, splay: 0.1, twist: -0.5 * turn }, 1, 40);
        const near = ease.io3(span(b, 2.7, 3.8));
        s.cam.set([lerp(0.1, -0.1, near), 1.45, lerp(-4.2 + b * 0.05, -3.5, near)], [lerp(-0.25, 0.1, near), lerp(1.62, 1.75, near), 0], 38);
      },
      after(s, t) {
        dress(s);
        // ting
        const k = arc(span(t, 3 * B, 4 * B)) * 0.6;
        const { x, y, z } = s.hero.point('quiff', [0, 0.27, 0.42]);
        if (k > 0.01) s.batch.add('glint', x, y, z, k, k, k, 0, 0, t * 4);
      },
    },
  ].map((shot) => ({ after: dress, ...shot })),

  // In E, and swung (a step is a third of a beat): fingers and a walking bass, a guitar that is cut
  // off; next to nothing; then all of it at once, with the gun on the backbeat.
  score(m) {
    const swing = { step: 1 / 3 };
    const both = (parts) => (at, line, vol = 1) => {
      for (const id in parts) m.seq(id, at, line, { ...swing, vol: parts[id] * vol });
    };
    const bass = both({ pizz: 1.2, pick: 0.5 });
    const guitar = both({ twang: 0.95, surf: 0.6 });

    // three bars of waiting: the comb on one and three, the fingers on two and four, and feet after them
    bass(0, 'E2 - . G2 - . A2 - E2 A#2 - . | B2 - . D3 - B2 C#3 - . B2 - . | A2 - . C3 - A2 B2 - . A#2 - .');
    m.drums(0, { brush: 'X.X.X.X.X.X.', snap: '.X.X.X.X.X.X' }, { step: 1 });
    for (const b of [3, 5, 7, 9, 11]) m.hit('snap', b + 0.07, 0.55, 1.12).hit('stomp', b + 0.5, 0.4, 0.9);
    m.seq('honky', 4, '. . . . . G#3+D4+G4 . . . . . <G#3+D4+G4 | . . . . . G3+C#4+E4', { ...swing, vol: 0.5, gate: 0.6 });
    // the big one struts in to a tune of its own, and the needle comes off the record
    m.seq('twang', 9, 'E3 . G3 | >A3 - . | A#3 . A3', { ...swing, vol: 0.9 });
    m.air(12.5, 7.3, 600, 0.4);
    m.hit('pop', m.shot(3) + 1.6, 0.4, 0.55); // a gulp

    // the parting goes away down the road, a rank at a time
    for (let i = 0; i < 8; i++) m.hit('tom', m.shot(4) + m.sec(0.68 + i * 0.1), 0.95 - i * 0.08, 1.5 - i * 0.09);

    // the rumble: the tune, whole, begun on the beat before the cut
    const r = m.shot(5) - 1;
    guitar(r, 'E4 . G4 | >A4 - . | A#4 . A4 | >G4 . E4 | . . . | . . . | B3 . D4 | >E4 - -');
    bass(r, 'E2 - . G#2 - E2 B2 - . D3 - B2 | A2 - . C#3 - A2 B2 - . E2 - .', 1.15);
    m.drums(r, { kick: 'X.....', snare: '...X.o', ride: 'x..x.x' }, { ...swing, times: 4 });
    m.seq('honky', r, 'E5+G#5+B5 '.repeat(12) + 'E5+A5+C#6 '.repeat(6) + 'D#5+A5+B5 '.repeat(3) + 'E5+G#5+C#6', { ...swing, vol: 0.24, gate: 0.6 });
    m.seq('brass', r, '. . . G#3+D4+F#4 . . . . . G#3+D4+F#4 . . . . . . . . . . . E3+G#3+C#4 . .', { ...swing, vol: 0.8 });
    m.hit('crash', r + 1, 0.7).hit('crash', r + 7, 0.9);
    m.seq('honky', r + 4 + 2 / 3, 'E5 F#5 G#5 B5 C#6 E6', { ...swing, vol: 0.9 }); // one for each of the six

    // where were we: the walk again, teeth on a mirror, hair landing, and one last stroke
    const last = m.shot(6);
    bass(last, 'E2 - . G2 - . A2 - . A#2 - . B2 - B2', 0.85);
    m.drums(last, { rim: 'xo'.repeat(12) }, { step: 0.2, vol: 0.35 });
    m.drums(last, { snap: '.X.X.', brush: '.xx..' }, { step: 1, vol: 0.9 });
    for (let i = 0; i < 7; i++) m.hit('thump', last + m.sec(Math.sqrt((2.1 + i * 0.5) / FALL)), 0.3, 1.7);
    m.note('bell', last + 3, 'E6+B6', 1.5, 0.6);
    m.drums(last + 4, { snare: 'oxX' }, swing);

    // the card: up the stairs and home, on a chord with everything in it
    const card = m.shot('splash');
    guitar(card, '>E4 - - | . . G4 | A4 . A#4 | >B4 - -');
    m.seq('brass', card, '>E3+G#3+B3 - . . . . A3+C#4+G4 - . A3+D#4+F#4 - . >G#3+C#4+F#4 - - - - - - - -', { ...swing, vol: 0.8 });
    bass(card, 'E2 - . . . G2 A2 - A#2 B2 - . E2 - - - - - - -', 1.15);
    ['E3', 'B3', 'E4', 'G#4', 'C#5', 'F#5'].forEach((n, i) => m.note('twang', card + 4 + i * 0.09, n, 4 - i * 0.09, 0.5));
    m.drums(card, { kick: 'X.....x..x..X', snare: '.....ox.oX..X' }, swing);
    m.hit('crash', card, 1).hit('crash', card + 4, 0.9);
    m.drums(card + 4, { brush: 'X.X.' }, { step: 1, vol: 0.8 }); // the comb, under it
    m.hit('snap', card + 10, 1); // and somebody, somewhere, is not quite finished
  },

  // ---- the card: he stands in the parting, still seeing to his hair
  splash: {
    len: 4.4,
    side: 1,
    yaw: -0.3,
    from: { lean: 0.2, legL: 0.2, kneeL: 0.4, legR: 0.1, kneeR: 0.4, splay: 0.2 },
    pose: { lean: -0.16, legL: 0.45, kneeL: 0.1, legR: -0.25, kneeR: 0.3, splay: 0.28, twist: -0.1, roll: 0.06 },
    cam: { fov: 40, dist: 3.6, aim: 1.42, up: 1.5 },
    colors: { bg: 0x0c0a40, bg2: 0x2a1a8a, slab: PINK, slab2: 0x7a0a4a, name: 0xffffff, name2: 0x9ff4ff, edge: 0x0a0824, band: 0x0a0824, tag: CYAN },
    start(s, hero) {
      hero.attach('quiff', s.strand, CURL);
      hero.attach('foreL', s.comb, FIST).visible = true;
      hero.hand('R', [-0.52, 0.42, 0.34], { pole: [-1, -0.8, 0.1] });
      hero.onPose = (r) => {
        lay(r.gun, [-0.5, 1, -0.1], [0.3, 0, -1], r.chest);
        lay(s.comb, [-1, -0.05, 0.1], [0, -1, 0.2], r.head);
      };
    },
    pattern(L, t, x, y) {
      L.ring(x, y + 15, 38.5, 36.5, CYAN);
      L.circle(x, y + 15, 34.5, 0xc4f4ff);
      // the crowd, combed over to either side of him
      for (const d of [-1, 1])
        for (let i = 3; i >= 0; i--)
          L.at(x + d * (16 + i * 15), -45 + i * 1.5, { rot: -d * ease.back(span(t, 0.1 + i * 0.06, 0.5 + i * 0.06)) * (0.5 + i * 0.1) }, () => {
            const c = i % 2 ? 0x3a1470 : 0x1a0c4a;
            L.poly([-5, 6, 5, 6, 8, 13, 4, 15, -6, 12], c).circle(5, 12.4, 3.2, c).circle(0, 0, 8.5, c);
            for (const e of [-3, 3]) L.circle(e, 2, 1.6, 0xffffff).circle(e - 0.5 * d, 2.3, 0.8, 0x0a0824);
          });
    },
    play(s, t, dt, hero) {
      // he combs in time, and it is perfect; and then it is not, and he stops
      const b = t / B - 8;
      if (b >= 0 && b < dt / B) s.sfx('pad', 0.7, 1.4);
      strand(s, ease.spring(span(b, 0, 2)), b);
      const k = 0.5 + 0.5 * Math.cos(Math.min(b, 0) * PI);
      hero.hand('L', [0.44 - 0.03 * k, 0.53 + 0.14 * k, 0.05 + 0.18 * k], { space: 'head', pole: [1, 0.3, -0.1], stretch: 1.4 });
      hero.look(0.2, 0.12 - 0.14 * ease.io(span(b, 0.6, 1.4)), 0.1);
    },
  },
};
