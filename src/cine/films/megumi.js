// Megumi's film: a shadow-puppet show, for an audience of monsters. Two hands make a dog. The hands
// let go. The dog does not. Everything here is bigger as a shadow than it is in the room: the tiny
// grub, the hound, and the boy who comes out to take a bow.
//
// The set, seen from above: the lamp (z -2.6), the paper screen (z 0) on boards half a metre high,
// the audience on cushions (z 4) with its back to the lens, and a paper wall behind it (z 7.6).

import * as THREE from 'three';
import { P, T, GEO, merge } from '../../geo.js';
import { glow, outline } from '../../gfx.js';
import { buildGeo } from '../../enemies.js';
import { flat, hullOf } from '../actor.js';
import { ungrade } from '../backdrop.js';
import { key, span, ease, lerp, clamp, arc, hop, mix, mulberry32, PI, TAU } from '../kit.js';
import { mood, sunAt, MOODS } from '../looks.js';

const INK = 0x0b0a10;
const CREAM = 0xfbeccb;
const AMBER = 0xb98a4e; // the paper where the lamp hardly reaches it
const DUSK = 0x8a6238; // an ordinary shadow on it
const INDIGO = 0x2c3c96;
const EYE = 0x6a8cff;

const BPM = 130;
const b = (beats) => (beats * 60) / BPM; // beats as seconds
const BARKS = [2, 2.5]; // the beats of shot 0 it barks on
const STEPS = [0, 0.75, 1.5]; // of shot 3: his footsteps
const TOK = 1.5; // of shot 4: the light goes out
const BURST = 0.3; // seconds into shot 5
const THUMPS = [2, 2.5, 3, 3.25, 3.5, 3.75, 4]; // the beats of shot 6 its tail comes down on
const CLAPS = [7.5, 8]; // and of the card: the clappers that close the show

const STAGE = 0.5; // how high the boards he stands on are
const SEATS = 4; // how far from the screen they sit
const BACK = 7.6; // and the wall behind them
const LOOM = 2.4; // how much bigger than themselves their shadows are on it
const SMALL = 0.58; // the tiny one's size

// Who has come: the creature, where it sits, its size, and how high its cushions lift it.
const ROW = [
  ['brute', -3.0, 0.5, 0], ['spitter', -1.95, 0.72, 0], ['grub', -1.0, 0.95, 0], ['grub', 0, SMALL, 0.36],
  ['bloat', 1.0, 0.72, 0], ['shade', 2.0, 0.72, 0], ['skitter', 2.95, 1, 0],
];
// What the pack does to them: where each is as it comes through, and how it goes (m/s).
const BLOWN = [
  [-3.3, 2.2, 4.4, -9, 5, 6], [-2.7, 1.9, 4.7, -7, 6, 7], [-1.75, 0.35, 5, -5, 3, 9], null,
  [1.85, 0.3, 5, 5, 3, 9], [2.75, 2.0, 4.6, 7, 6, 7], [3.7, 0.9, 4.4, 9, 5, 6],
];
// The eyes that open in the dark, as the close-up sees them: where, how big, and (beats) when. The
// last pair, over his head, is huge.
const EYES = [
  [0.98, 2.3, -1.6, 0.15, 2], [-1.02, 2.0, -1.5, 0.17, 2.5], [1.62, 1.78, -1.8, 0.13, 2.75], [-1.6, 2.55, -1.8, 0.16, 3],
  [1.75, 2.75, -2, 0.18, 3.08], [-1.75, 1.42, -1.7, 0.15, 3.15], [1.15, 1.22, -1.5, 0.12, 3.2], [-2.6, 2.05, -2, 0.19, 3.25],
  [2.6, 2.15, -2, 0.2, 3.29], [-2.35, 3.1, -2.2, 0.22, 3.32], [2.5, 3.35, -2.2, 0.21, 3.35], [-2.75, 1.2, -1.9, 0.16, 3.38],
  [2.75, 1.3, -1.9, 0.17, 3.4], [0, 3.35, -2.4, 0.95, 3.55],
];
// The shadows lightning throws on the wall: where, how big, facing right or left, how wide its mouth is, how its head hangs.
const LOOMING = [
  [-5.2, 4.7, 1, 0.75, 0.15], [5.4, 4.9, -1, 0.7, 0.2], [-3.6, 2.3, 1, 0.5, 0.1],
  [3.5, 2.1, -1, 0.6, 0], [-8.4, 3, 1, 0.4, 0.1], [8.4, 2.8, -1, 0.5, 0.05],
];
// The hounds that come through it: where they are as it tears, which way they go (m/s), how they are turned, how big.
const PACK = [
  [-2.5, 0.9, 1.0, -8, 2, 12, -0.75, 1.9], [2.6, 1.0, 1.1, 8, 2, 12, 0.72, 2.0],
  [-2.0, 3.2, 0.4, -7, 6, 10, -0.65, 1.55], [2.3, 3.4, 0.4, 8, 6, 10, 0.7, 1.6],
  [-5.0, 2.2, 1.0, -9, 3, 11, -0.6, 1.8], [5.1, 2.0, 1.0, 9, 3, 11, 0.65, 1.9],
];

// Every look keeps the same exposure and grade, so that the paper is the same paper in all of them.
const SHOW = mood(MOODS.void, {
  sun: { dir: sunAt(9, PI), color: 0xffe2b0, intensity: 0.9 },
  hemi: { sky: 0x2a2c40, ground: 0x14100e, intensity: 0.12 },
  fill: { color: 0x2a3050, intensity: 0.05 },
  exposure: 2.6,
  grade: { saturation: 0.95, contrast: 1.06, vignette: 0.3 },
  bloom: { strength: 0.35, threshold: 1.5 },
});
const FACES = mood(SHOW, {
  sun: { dir: sunAt(30, 0.6), intensity: 1.3 },
  hemi: { sky: 0x6a74a0, ground: 0x4a3c34, intensity: 0.7 },
  fill: { color: 0x5a6494, intensity: 0.4 },
});
const CLOSE = mood(FACES, { sun: { dir: sunAt(26, 0.7), intensity: 2.3 }, hemi: { intensity: 1 } });
const DARK = mood(SHOW, {
  sun: { dir: sunAt(24, 0.8), color: 0xa8b4ff, intensity: 0.42 },
  hemi: { sky: 0x4a5078, ground: 0x0c0e18, intensity: 0.2 },
});
const STORM = mood(SHOW, {
  sun: { dir: sunAt(24, PI), color: 0xd4dcff, intensity: 2 },
  hemi: { sky: 0x3a4690, ground: 0x10102a, intensity: 0.45 },
  fill: { color: 0x5a6494, intensity: 0.3 },
});
const AFTER = mood(FACES, { sun: { dir: sunAt(34, -0.4), intensity: 1.7 }, hemi: { intensity: 0.9 } });

// ------------------------------------------------------------------ the set

/** Paint `tone(x, y, nz)` (0 dim to 1 bright) on a geometry, as paper with a lamp behind it. */
function lampLit(s, g, tone) {
  const { position: p, normal: n } = g.attributes;
  const col = [];
  for (let i = 0; i < p.count; i++) col.push(...ungrade(mix(AMBER, CREAM, clamp(tone(p.getX(i), p.getY(i), n.getZ(i)), 0, 1)), s.grade));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A sheet of paper facing +z. */
function sheet(s, [x0, x1, y0, y1], tone) {
  const w = x1 - x0;
  const h = y1 - y0;
  const g = new THREE.PlaneGeometry(w, h, Math.ceil(w / 0.15), Math.ceil(h / 0.15)).translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  return new THREE.Mesh(lampLit(s, g, tone), s.paper);
}

/** The lamp: a round paper lantern, brightest where it faces the lens, ribbed with bamboo. */
function lantern(s) {
  const r = 1.7;
  const out = new THREE.Group();
  const add = (g, mat, y = 0) => {
    const m = new THREE.Mesh(g, mat);
    m.position.y = y;
    out.add(m);
  };
  add(lampLit(s, new THREE.SphereGeometry(r, 40, 24), (x, y, nz) => 1.25 * Math.max(0, nz) ** 0.6), s.moonlight);
  for (let i = -4; i <= 4; i++) add(new THREE.TorusGeometry(r * Math.sqrt(1 - (i * 0.19) ** 2), 0.012, 4, 48).rotateX(PI / 2), s.ribs, i * 0.19 * r);
  for (const q of [1, -1]) add(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 20), flat(INK), q * r * 0.97);
  return out;
}

/** The wall with the middle blown out of it: a great sheet round a ragged hole about (0, 0), with a torn white edge. */
function torn(s) {
  const rnd = mulberry32(12);
  const hole = Array.from({ length: 34 }, (_, i) => {
    const a = (i / 34) * TAU;
    const r = i % 2 ? 0.74 + rnd() * 0.12 : 0.94 + rnd() * 0.26;
    return new THREE.Vector2(Math.cos(a) * 6 * r, Math.sin(a) * 3.5 * r);
  });
  const wall = new THREE.Shape([[-40, -20], [40, -20], [40, 20], [-40, 20]].map((p) => new THREE.Vector2(...p)));
  wall.holes.push(new THREE.Path(hole));
  const rim = new THREE.Shape(hole.map((p, i) => p.clone().multiplyScalar(i % 2 ? 1.05 : 1.012)));
  rim.holes.push(new THREE.Path(hole.map((p) => p.clone().multiplyScalar(0.985))));
  const edge = new THREE.Mesh(new THREE.ShapeGeometry(rim), flat(0xffffff));
  edge.position.z = 0.01;
  return new THREE.Group().add(new THREE.Mesh(lampLit(s, new THREE.ShapeGeometry(wall), (x, y) => 0.85 - Math.hypot(x / 60, y / 26)), s.paper), edge);
}

/** The lamp hung where it hangs for the show and lit, `moon` times as bright as the paper is. */
function lamps(s, moon = 1) {
  s.moon.position.y = STAGE + 1.72;
  s.paper.color.setScalar(1);
  s.moonlight.color.setScalar(moon);
  s.ribs.color.set(0xc79c5c).multiplyScalar(moon);
}

/** The two middle sheets of the screen, `open` (0 to 1) of the way behind their neighbours. */
function doors(s, open) {
  s.sheets[1].position.set(-1.78 * open, 0, -0.05);
  s.sheets[2].position.set(1.78 * open, 0, -0.05);
}

/** Draw the scraps of the wall, `k` times their size: `at(p, i)` says where each is and how far it has turned, or null for none. */
function scraps(s, at, k = 1, color = CREAM) {
  s.scraps.forEach((p, i) => {
    const q = at(p, i);
    if (!q) return;
    const [x, y, z, a] = q;
    if (p.ink) s.batch.add('wax', x, y, z, p.w * 2.2 * k, 0.05 * k, 0.05 * k, a * 0.4, a * 0.7, a, INK);
    else s.batch.add('wax', x, y, z, p.w * k, p.h * k, 0.012, a, a * 0.6, a * 0.8, color);
  });
}

/**
 * Everyone in their seats, facing the screen, in their own colours or in `color`. The bloat has one of
 * its own, `lamp`: seen from behind, its belly would outshine the show. The tiny one may have gone.
 */
function seat(s, { tiny = true, color = null, lamp = color } = {}) {
  s.row.forEach((m, i) => {
    const [, x, scale, y] = ROW[i];
    const at = { x, y, z: SEATS, home: y, scale, yaw: PI, pitch: 0, roll: 0, sx: 1, sy: 1, sz: 1, air: false };
    Object.assign(m, at, { color: m.type === 'bloat' ? lamp : color, visible: m !== s.tiny || tiny });
  });
}
const UNLIT = [0.06, 0.05, 0.06];

// ------------------------------------------------------------------ the shadow of two hands

/** A flat cut-out on a joint at (x, y): a polygon as x, y pairs. */
function cut(parent, x, y, pts, mat) {
  const j = new THREE.Group();
  j.position.set(x, y, 0);
  const v = [];
  for (let i = 0; i < pts.length; i += 2) v.push(new THREE.Vector2(pts[i], pts[i + 1]));
  j.add(new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(v)), mat));
  parent.add(j);
  return j;
}

/** The shadow of a hand and its sleeve, on its wrist: fingers along +x, thumb up. */
function handShadow(mat) {
  const root = new THREE.Group();
  const arm = cut(root, 0, 0, [0.06, -0.19, 0.06, 0.19, -0.26, 0.2, -0.28, 0.27, -3.2, 0.36, -3.2, -0.36, -0.28, -0.27, -0.26, -0.2], mat);
  const palm = cut(root, 0, 0, [-0.06, -0.19, 0.1, -0.28, 0.62, -0.31, 0.7, -0.24, 0.7, 0.25, 0.6, 0.33, 0.16, 0.31, -0.06, 0.19], mat);
  const fingers = [0.6, 0.68, 0.64, 0.5].map((l, i) => {
    const a = cut(palm, 0.63, [0.235, 0.078, -0.078, -0.23][i], [-0.06, -0.075, l * 0.52, -0.07, l * 0.52, 0.07, -0.06, 0.075], mat);
    const tip = cut(a, l * 0.5, 0, [-0.03, -0.07, l * 0.4, -0.058, l * 0.5, -0.02, l * 0.5, 0.02, l * 0.4, 0.058, -0.03, 0.07], mat);
    return [a, tip];
  });
  const th = cut(palm, 0.2, 0.2, [-0.1, -0.1, 0.34, -0.085, 0.34, 0.085, -0.1, 0.1], mat);
  const tip = cut(th, 0.32, 0, [-0.03, -0.085, 0.24, -0.06, 0.32, -0.02, 0.32, 0.02, 0.24, 0.06, -0.03, 0.085], mat);
  return { root, arm, palm, fingers, th, tip };
}

/**
 * Everything a hand's shadow does: x y (the wrist), arm and palm (the turn of the sleeve and of the
 * hand), dog (0 an open hand, 1 half of a dog's head), jaw (the little finger dropped), th (the thumb),
 * roll (1 to -1: the hand turned over).
 */
function hold(h, t, { x, y, arm, palm, dog = 0, jaw = 0.1, th, roll = 1 }) {
  const fan = 1 - dog;
  h.root.position.set(x, y, 0);
  h.arm.rotation.z = arm;
  h.palm.rotation.z = palm;
  h.palm.scale.y = (roll < 0 ? -1 : 1) * Math.max(0.3, Math.abs(roll)); // edge-on, a hand is still so thick
  h.fingers.forEach(([a, tip], i) => {
    a.rotation.z = fan * ([0.3, 0.1, -0.11, -0.34][i] + Math.sin(t * 13 - i * 0.9) * 0.16) - dog * (i === 3 ? jaw : 0.1);
    tip.rotation.z = -dog * [0.24, 0.16, 0.06, -0.12][i];
  });
  h.th.scale.set(lerp(1, 0.66, dog), lerp(1, 1.2, dog), 1);
  h.th.rotation.z = th;
  h.tip.rotation.z = th * 0.12;
}

// ------------------------------------------------------------------ hounds

/**
 * A hound built like the ones he sends out in play (../../fx.js: wolf), but with joints: it faces +z,
 * its feet at the origin. `mat` makes it all one flat colour, for a shadow. Returns its joints.
 */
function hound(s, { fur = 0x1b2030, dark = 0x0d1018, mat = null, eye = EYE, shine = 1.8 } = {}) {
  const joint = (parent, at, parts = []) => {
    const g = new THREE.Group();
    g.position.fromArray(at);
    if (parts.length) {
      const geo = merge(parts, { raw: true });
      const m = new THREE.Mesh(geo, mat || s.mat);
      m.castShadow = m.receiveShadow = !mat;
      if (!mat) outline(m, s.line, hullOf(geo));
      g.add(m);
    }
    parent.add(g);
    return g;
  };
  const spike = (x, y, z, len, w, rx, rz = 0) => P(GEO.cone4, fur, x, y, z, w, len, w * 0.7, { shade: [0.9, 1.25] }, rx, 0, rz);
  const fangs = (x, y, z, w, len, rx) => [x, -x].map((at) => P(GEO.cone4, 0xf2f4fa, at, y, z, w, len, w, { glow: 0.4 }, rx));
  const root = new THREE.Group();
  // a deep chest, a narrow waist, and a ruff standing up in spikes
  const body = joint(root, [0, 0.66, 0], [
    T(fur, 0, -0.03, 0.24, 0.24, 0.34, 0.46, 0.3, 0.4, { shade: [0.75, 1.1] }, -0.12),
    T(fur, 0, 0.0, -0.1, 0.2, 0.28, 0.5, 0.2, 0.3, { shade: [0.85, 1.1] }, PI / 2),
    T(fur, 0, -0.02, -0.36, 0.28, 0.24, 0.32, 0.24, 0.3, { shade: [0.75, 1.1] }, 0.15),
    spike(0, 0.25, 0.1, 0.34, 0.2, -1.0),
    spike(0, 0.19, -0.08, 0.26, 0.16, -1.15),
  ]);
  const neck = joint(body, [0, 0.14, 0.36], [
    T(fur, 0, 0.08, 0.04, 0.27, 0.23, 0.32, 0.3, 0.24, null, 0.45),
    spike(0, 0.24, -0.1, 0.36, 0.2, -0.75),
    spike(0.1, 0.14, -0.06, 0.3, 0.15, -0.9, -0.35),
    spike(-0.1, 0.14, -0.06, 0.3, 0.15, -0.9, 0.35),
  ]);
  const head = joint(neck, [0, 0.2, 0.12], [
    T(fur, 0, 0.05, 0.08, 0.27, 0.21, 0.27, 0.27, 0.2, { shade: [0.8, 1.1] }, PI / 2),
    T(dark, 0, -0.01, 0.32, 0.17, 0.1, 0.27, 0.15, 0.09, null, PI / 2),
    P(GEO.box, 0x05060a, 0, 0.03, 0.455, 0.07, 0.05, 0.04),
    ...fangs(0.045, -0.08, 0.4, 0.035, 0.08, PI),
  ]);
  const jaw = joint(head, [0, -0.08, 0.17], [T(dark, 0, -0.012, 0.12, 0.13, 0.08, 0.25, 0.05, 0.03, null, PI / 2), ...fangs(0.035, 0.04, 0.21, 0.025, 0.06, 0)]);
  const tongue = joint(jaw, [0, 0, 0], [P(GEO.box, 0xe8788a, 0, 0.02, 0.2, 0.08, 0.025, 0.2, { glow: 0.25 }, 0.25)]);
  const eyes = joint(head, [0, 0.1, 0.216]);
  eyes.add(new THREE.Mesh(merge([1, -1].map((q) => P(GEO.box, 0xffffff, 0.074 * q, 0, 0, 0.085, 0.032, 0.03, null, 0, 0, 0.3 * q)), { raw: true }), flat(eye, shine)));
  const ears = [1, -1].map((q) => joint(head, [0.088 * q, 0.15, 0.03 + 0.035 * q], [P(GEO.cone4, fur, 0, 0.11, 0, 0.12, 0.28, 0.09, { shade: [0.9, 1.3] })]));
  const tail = joint(body, [0, 0.08, -0.48], [
    P(GEO.cone4, fur, 0, 0.14, 0, 0.13, 0.36, 0.13),
    P(GEO.cone4, fur, 0, 0.3, 0.03, 0.17, 0.46, 0.15, { shade: [0.9, 1.3] }, 0.15),
    P(GEO.cone4, fur, 0, 0.02, 0, 0.13, 0.2, 0.12, null, PI),
  ]);
  const pairs = [[0.1, 0.3], [-0.1, 0.3], [0.1, -0.36], [-0.1, -0.36]].map(([x, z]) => {
    const a = joint(body, [x, -0.08, z], [T(fur, 0, -0.13, 0, 0.09, z < 0 ? 0.13 : 0.12, 0.34, 0.1, z < 0 ? 0.24 : 0.15)]);
    return [a, joint(a, [0, -0.29, 0], [T(fur, 0, -0.12, 0, 0.065, 0.085, 0.28, 0.065, 0.09), P(GEO.box, dark, 0, -0.265, 0.03, 0.09, 0.05, 0.14)])];
  });
  return { root, body, neck, head, jaw, tongue, ears, legs: pairs, tail, eyes };
}

/** A hound's body and head, in radians: all at ease but what is named. (`+` tips forward and down; turn is to its left.) */
function carry(h, { rear = 0, neck = 0, head = 0, turn = 0, tilt = 0, jaw = 0.08, tail = -0.9, ears = 0, eyes = 1 }) {
  h.body.rotation.x = rear;
  h.neck.rotation.set(neck, turn * 0.4, 0);
  h.head.rotation.set(head, turn * 0.6, tilt);
  h.jaw.rotation.x = jaw;
  h.tongue.visible = jaw > 0.15;
  h.tail.rotation.x = tail;
  for (const e of h.ears) e.rotation.x = ears;
  h.eyes.scale.y = eyes;
}

/** Its legs, [fore hip, fore knee, hind hip, hind knee], how high its back is, and how far they are spread. */
function legs(h, [f, g, r, q], up = 0.66, splay = 0) {
  h.legs.forEach(([a, shin], i) => {
    a.rotation.set(i < 2 ? f : r, 0, i % 2 ? -splay : splay);
    shin.rotation.x = i < 2 ? g : q;
  });
  h.body.position.y = up;
}
const STAND = [0, 0, -0.42, 0.8];
const LEAP = [-1.25, 0.25, 0.75, 0.35];
const BEG = [0.35, 1.2, -1.5, 1.7];
const SIT = [0.62, 0, -0.8, 1.9];

/** From one set of numbers to another. */
const between = (p, q, k) => p.map((v, i) => lerp(v, q[i], k));

/** The sound of a very large mouth shutting. */
const chomp = (s, vol) => s.sfx('latch', vol, 0.7).hit('clap', vol, 0.7).hit('stomp', vol).cam.shake(0.3 * vol);

/** The picture bitten shut, `k` of the way (0 to 1): two rows of teeth with the dark behind them. */
function teeth(L, k) {
  if (k <= 0) return;
  for (const q of [1, -1]) {
    const gum = q * lerp(68, 7, k);
    L.poly([-L.w - 2, gum, L.w + 2, gum, L.w + 2, q * 120, -L.w - 2, q * 120], INK);
    for (let i = -9; i <= 9; i++) {
      const x = i * 13 + (q > 0 ? 0 : 6.5);
      L.poly([x - 6.4, gum + q, x + 6.4, gum + q, x, gum - q * (i % 2 ? 24 : 15)], CREAM, { line: INK, lineW: 0.7 });
    }
  }
  if (k >= 1) L.fill(INK);
}

// The hound's head on the card, from the front, as x, y pairs round the moon in its mouth: the right half, top to bottom.
const SKULL = [0, 52, 9, 55, 13, 54, 22, 80, 27, 52, 34, 50, 49, 61, 40, 42, 61, 44, 45, 29, 65, 23, 46, 15, 62, 4, 46, -4, 47, -15, 38, -14, 37, 8, 33, 18, 26, 27, 17, 32, 8, 33, 5, 28, 0, 27];
const CHIN = [0, -39, 10, -38, 22, -33, 31, -23, 37, -10, 45, -12, 58, -20, 45, -25, 53, -36, 37, -38, 25, -50, 0, -56];
const FANGS = [[18, 32, 27, 26, 23, 6], [30, 23, 35, 14, 31, 8], [9, 33, 16, 32.5, 13, 21], [13, -37, 23, -32, 19, -13], [26, -29, 32, -22, 29, -12]]; // three above, two below
const GLARE = [7, 36, 9, 40, 26, 46.5, 23, 39.5];

/** What he throws on the paper behind him: a hound with its mouth round the moon, and him standing in it. */
function maw(L, t, x, y) {
  const half = (pts, q, dy) => pts.map((v, i) => (i % 2 ? v + dy : v * q));
  const both = (pts, dy) => [...half(pts, 1, dy), ...half(pts, -1, dy).reduce((r, v, i, a) => (i % 2 ? r : [v, a[i + 1], ...r]), [])];
  // it opens; it nips at the air on the last note of the tune; and on the clappers it blinks
  const gape = lerp(-26, 0, ease.back(span(t, 0.02, 0.42))) + Math.sin(t * 1.7) * 0.8 - 9 * arc(span(t, b(5) - 0.05, b(5) + 0.25));
  const blink = Math.max(...CLAPS.map((n) => arc(span(t, b(n) - 0.05, b(n) + 0.15))));
  const k = 0.95 / (L.w < 62 ? 1.35 : 1) / clamp(75 / L.w, 1, 1.7); // as big as the lens makes him (director.js: Lens.apply, splash.js)
  L.at(x, y - k, { scale: k }, () => {
    L.circle(0, -3, 41, 0xffc864, { to: 0xffe8b4 });
    L.poly(both(SKULL, gape), INK);
    L.poly(both(CHIN, -gape), INK);
    for (const q of [1, -1]) {
      FANGS.forEach((f, i) => L.poly(half(f, q, i < 3 ? gape : -gape), 0xffffff, { line: INK, lineW: 0.7 }));
      for (const r of [9, 6]) L.circle(q * 16, 41 + gape, r, EYE, { alpha: 0.22 });
      L.poly(half(GLARE.map((v, i) => (i % 2 ? lerp(v, 42, blink) : v)), q, gape), 0xcfdcff);
    }
  });
}

export default {
  id: 'megumi',
  name: 'MEGUMI',
  line: 'THROWS SHADE!',
  bpm: BPM,
  set: { floor: { color: 0x2a201a }, look: SHOW },

  build(s) {
    s.hero.pm.fx = null; // no wisps off his hands: they would be the brightest thing in the room
    s.paper = glow({ key: 'megpaper', power: 1, fog: false });
    s.moonlight = glow({ key: 'megmoon', power: 1, fog: false });
    s.ribs = glow({ key: 'megribs', vertexColors: false, power: 1, fog: false });
    const ink = flat(INK);
    const bar = (g, x, y, w, h) => {
      const m = new THREE.Mesh(GEO.box.clone(), ink);
      m.scale.set(w, h, 0.05);
      m.position.set(x, y, 0.02); // the paper runs through the middle of it
      g.add(m);
    };

    // the screen: four sheets in black frames, on the boards, with the lamp behind it
    const lamp = (x, y) => 1.05 - 0.75 * Math.hypot(x / 4.4, (y - 2.3) / 2.8) ** 1.6;
    s.screen = s.prop(new THREE.Group());
    s.sheets = [-3.6, -1.8, 0, 1.8].map((x) => {
      const g = new THREE.Group().add(sheet(s, [x, x + 1.8, STAGE, STAGE + 3.4], lamp));
      for (const q of [x + 0.02, x + 1.78]) bar(g, q, STAGE + 1.7, 0.04, 3.4);
      for (const q of [STAGE + 0.03, STAGE + 3.37]) bar(g, x + 0.9, q, 1.8, 0.06);
      s.screen.add(g);
      return g;
    });
    s.boards = s.prop([P(GEO.box, 0x2c2019, 0, STAGE / 2, -2.2, 24, STAGE, 5.4), P(GEO.box, 0x120d0b, 0, STAGE - 0.05, 0.52, 24, 0.1, 0.06)]);
    s.moon = s.prop(lantern(s), { at: [0, STAGE + 1.72, -2.6] });
    // the rest of that wall, which only lightning reaches; and the hole they leave in it
    s.wide = s.prop(new THREE.Group());
    for (const [x0, x1, y0, y1] of [[-9, -3.6, STAGE, 3.9], [3.6, 9, STAGE, 3.9], [-9, 9, 4.05, 6.6]]) {
      s.wide.add(sheet(s, [x0, x1, y0, y1], () => 0.8));
      for (let x = x0; x <= x1 + 0.01; x += 1.8) bar(s.wide, x, (y0 + y1) / 2, 0.06, y1 - y0);
    }
    for (const y of [3.97, 6.6]) bar(s.wide, 0, y, 18, 0.16);
    s.torn = s.prop(torn(s), { at: [0, 2.7, 0] });

    // the hands' shadows; their paper has two sides, because a hand turns over
    const paperInk = glow({ key: 'megcut', color: INK, vertexColors: false, side: THREE.DoubleSide, power: 1, fog: false });
    s.handA = handShadow(paperInk);
    s.handB = handShadow(paperInk);
    s.wink = cut(s.handA.palm, 0.5, 0.1, [-0.1, 0.04, 0, 0.055, 0.1, -0.02, 0, -0.03], flat(CREAM, 0.8));
    s.wink.position.z = 0.004;
    s.hands = s.prop(new THREE.Group().add(s.handA.root, s.handB.root), { at: [0, 0, 0.09] });

    // the shadow of a solid thing is the thing itself in one flat colour, pressed onto a wall at `z`
    const press = (z, thing, k = 1) => {
      const g = new THREE.Group();
      g.position.z = z;
      g.scale.set(k, k, 0.004);
      if (thing) g.add(thing);
      return s.prop(g);
    };
    s.dog = hound(s, { mat: ink, eye: CREAM, shine: 0.8 });
    s.onScreen = press(0.07, s.dog.root);
    s.him = s.actor('megumi', s.hero.pm.skin);
    s.him.pm.fx = null;
    s.him.shade(INK);
    s.onPaper = press(0.09, s.him.pm.group);
    s.looming = LOOMING.map(() => hound(s, { mat: ink }));
    s.onScreens = s.looming.map((h) => press(0.08, h.root));

    // the audience, and the paper wall behind it with their shadows on it, and one more
    s.row = ROW.map(([type]) => s.mob(type));
    s.tiny = s.row[3];
    const cushion = (x, y, c, r) => P(GEO.cyl12, c, x, y + 0.06, SEATS, r, 0.12, r);
    const stack = [cushion(0, 0, INDIGO, 0.85), cushion(0.03, 0.12, 0xe9dcc0, 0.8), cushion(-0.02, 0.24, INDIGO, 0.74)];
    s.cushions = s.prop([...ROW.filter((r) => r[1]).map(([, x]) => cushion(x, 0, INDIGO, 0.95)), ...stack]);
    s.wall = s.prop(sheet(s, [-9, 9, 0, 6.5], (x, y) => 0.95 - 0.8 * Math.hypot(x / 5.4, (y - 2) / 3.6) ** 1.8), { at: [0, 0, BACK], yaw: PI });
    s.shades = press(BACK - 0.06, null, LOOM);
    for (const m of s.row) s.shades.add((m.shadow = new THREE.Mesh(buildGeo(m.type), flat(DUSK))));
    s.shades.add(new THREE.Mesh(merge(stack, { raw: true }).translate(0, 0, -SEATS), flat(DUSK)));
    s.beast = hound(s, { mat: ink });
    s.onWall = press(BACK - 0.1, s.beast.root);

    // eyes, for the dark; and the light they throw on him
    s.halo = s.spot({ from: [0.6, 4.2, -3], at: [0, STAGE + 1.4, -0.35], angle: 0.5, color: 0x8098ff, power: 0, beam: 0 });
    s.eyes = EYES.map(([x, y, z, big, opens]) => {
      const g = merge([1, -1].map((q) => P(GEO.box, 0xffffff, 0.62 * q, 0, 0, 0.72, 0.24, 0.05, null, 0, 0, 0.34 * q)), { raw: true });
      return Object.assign(s.prop(new THREE.Mesh(g, flat(EYE, 1.8)), { at: [x, y, z] }), { big, opens });
    });

    // the pack, and the one that comes last; and what it was all along, a small dog with a big shadow
    s.pack = [...PACK, null].map(() => hound(s, { fur: 0x161c36, dark: 0x0a0d1a }));
    s.pup = hound(s);
    s.pup.root.scale.setScalar(0.8);
    s.pup.tail.scale.setScalar(1.3);
    for (const h of [...s.pack, s.pup]) s.prop(h.root);

    // scraps of the wall: where on it (none across him), how each flies, how big, how it turns
    const r = mulberry32(5);
    s.scraps = Array.from({ length: 300 }, () => {
      const x = (0.9 + r() * 6) * (r() < 0.5 ? 1 : -1);
      const y = 0.6 + r() * 5.4;
      const go = { vx: x * (1.2 + r() * 2.4), vy: (y - 1.8) * (1 + r() * 2) + r() * 3, vz: 3 + r() * 15 };
      return { x, y, ...go, w: 0.12 + r() * r() * 0.7, h: 0.08 + r() * 0.3, a: r() * TAU, q: 3 + r() * 9, ink: Math.abs(x) > 2 && r() < 0.2, r: r() };
    });
  },

  shots: [
    // ---- the show: two hands rise into the light, fold together, and are a dog. It barks. They love it.
    {
      beats: 4,
      start(s) {
        s.light(SHOW).sky(false);
        lamps(s);
        doors(s, 0);
        seat(s, { lamp: UNLIT });
        s.only(s.hero, s.row, s.screen, s.hands, s.cushions, s.boards);
        s.hero.state = 'RUN';
        s.hero.place(0, -1.6, 0, STAGE); // he is there all along, behind the paper
      },
      cues: BARKS.map((n) => [b(n), (s) => s.sfx('gore', 0.45, 2.6).hit('pop', 0.7, 0.8)]),
      play(s, t) {
        const y = lerp(-1.6, 1.65, ease.out3(span(t, 0, b(1))));
        const k = ease.io(span(t, b(1.05), b(1.7)));
        const to = (p, q) => lerp(p, q, k);
        const bark = Math.max(...BARKS.map((n) => arc(span(t, b(n) - 0.03, b(n + 0.36)))));
        const howl = key(t, [[b(2.95), 0], [b(3.2), 1, 'back'], [b(3.7), 0.92], [b(3.95), 0, 'io']]);
        const nose = 0.03 + 0.16 * bark + 0.62 * howl;
        const rise = 0.07 * bark + 0.1 * howl;
        const jaw = 0.1 + 0.55 * bark + 0.42 * howl;
        hold(s.handA, t, { x: to(-1.9, -1.5), y: to(y, 2.2 + rise), arm: to(1.25, 0.72), palm: to(1.62, nose), dog: k, jaw, th: to(2.2, 2.0 + 0.12 * bark), roll: to(-1, 1) });
        hold(s.handB, t, { x: to(0.95, -1.48), y: to(y - 0.1, 2.22 + rise), arm: to(1.86, 1.15), palm: to(1.52, nose + 0.02), dog: k, jaw, th: to(2.2, 1.58 - 0.1 * bark) });
        s.wink.scale.y = ease.back(span(t, b(1.65), b(1.85)));
        // they jump at every bark, and sway to the howl
        s.row.forEach((m, i) => {
          m.y = m.home + BARKS.reduce((h, n) => h + hop(span(t, b(n) + 0.03 + (i % 3) * 0.03, b(n) + 0.24), m === s.tiny ? 0.26 : 0.13), 0);
          m.roll = 0.14 * howl * Math.sin(t * 9 + i * 0.4);
        });
        s.cam.set([0, 1.7, 9.2 - t * 0.16], [0, 2.05, 0], 31.5);
      },
    },

    // ---- the hands let go, and come away empty. The dog looks round at us. It leaves.
    {
      beats: 4,
      start(s) {
        s.only(s.hero, s.screen, s.onScreen, s.hands, s.boards);
        s.hero.place(0, -1.6, 0, STAGE);
      },
      cues: [
        [b(2), (s) => s.hit('tick', 1, 0.6)],
        [b(3.4), (s) => s.sfx('dash', 0.5, 0.7).sfx('gore', 0.3, 1.6)],
      ],
      play(s, t) {
        const off = ease.out3(span(t, b(0.7), b(1.05)));
        const to = (p, q) => lerp(p, q, off);
        const sink = 3.2 * ease.in(span(t, b(1.5), b(2)));
        hold(s.handA, t, { x: to(-1.5, -2.6), y: to(2.2, 1.95) - sink, arm: to(0.72, 1.35), palm: to(0.03, 1.72), dog: 1 - off, th: to(2.0, 2.2), roll: to(1, -1) });
        hold(s.handB, t, { x: to(-1.48, 1.0), y: to(2.22, 1.9) - sink, arm: to(1.15, 1.8), palm: to(0.05, 1.42), dog: 1 - off, th: to(1.58, 2.2) });
        s.wink.scale.y = 1 - span(t, b(0.6), b(0.7));

        // it stands as they left it, up on its hind legs; its head comes round; it drops to its feet, and springs
        const d = s.dog;
        const round = key(t, [[b(2), 0], [b(2.2), 1, 'out3'], [b(2.85), 1], [b(3.1), 0, 'io']]);
        const crouch = ease.io(span(t, b(2.85), b(3.15)));
        const out = span(t, b(3.35), b(4));
        s.onScreen.visible = off > 0;
        d.root.scale.setScalar(lerp(1.7, 2.15, off));
        d.root.rotation.y = PI / 2 - 0.75 * round;
        d.root.position.set(-1.05 + 0.22 * round + out * out * 1.5 + out * 4.4, lerp(-0.25, STAGE, crouch) + hop(out, 0.5), 0);
        carry(d, { rear: lerp(lerp(-1.2, 0.12, crouch), -0.12, out), head: lerp(1.2, 0.05, crouch), tail: lerp(-0.9, -1.35, out), eyes: ease.back(span(t, b(2.1), b(2.3))) * round });
        d.head.quaternion.slerp(d.root.quaternion.clone().multiply(d.body.quaternion).multiply(d.neck.quaternion).invert(), round); // square to the lens
        legs(d, between(between(BEG, STAND, crouch), LEAP, ease.out3(out)), lerp(0.66, 0.5, crouch * (1 - out)));
        s.cam.set([0, 2.1, 6.4 - t * 0.1], [0, 2.2, 0], 34);
      },
    },

    // ---- the audience's side of it: on the wall behind them, one shadow too many
    {
      beats: 5,
      start(s) {
        s.light(FACES).sunFrom(16, PI + 0.4);
        seat(s);
        s.only(s.row, s.cushions, s.wall, s.shades, s.onWall);
      },
      cues: [
        [b(2), (s) => {
          s.tiny.visible = false;
          s.fx.burst(0, 0.75, SEATS, 0xffd0e0, 12, 3, 0.4);
          chomp(s, 0.8);
        }],
        [b(2.5), (s) => s.hit('pop', 0.8, 0.45)], // gulp
      ],
      play(s, t) {
        const h = s.beast;
        const open = key(t, [[b(0.95), 0], [b(1.7), 1, 'io'], [b(1.86), 1.1], [b(2), 0, 'in3']]);
        const bite = key(t, [[b(1.6), 0], [b(1.86), -0.3], [b(2), 1, 'in3'], [b(2.3), 1], [b(2.9), 0.25]]);
        h.root.scale.setScalar(4.4);
        h.root.rotation.y = -PI / 2;
        h.root.position.set(key(t, [[0, 7.6], [b(1), 3.5, 'out3'], [b(1.86), 3.45], [b(2), 3.1, 'in3']]), -1.7 - open * 0.3 - bite * 0.55, 0);
        carry(h, { neck: bite * 0.16, head: -open * 0.42 + bite * 0.1, jaw: 0.05 + open * 0.95, turn: -0.9 * ease.io(span(t, b(3.7), b(4))), eyes: ease.back(span(t, b(3.8), b(4))) });
        legs(h, STAND);
        // the two beside it look at the empty seat; and then, one and all, at us
        const glance = key(t, [[b(2.45), 0], [b(2.7), 1, 'back'], [b(3.75), 1], [b(4), 0, 'out3']]);
        s.row.forEach((m, i) => {
          const near = i === 2 ? -1 : i === 4 ? 1 : 0;
          m.yaw = PI + near * 1.1 * glance;
          m.pitch = Math.abs(near) * 0.16 * glance;
          m.y = m.home + hop(span(t, b(2), b(2.45)), near ? 0.14 : 0.07);
          m.shadow.position.set(m.x, m.y, 0);
          m.shadow.scale.setScalar(m.scale);
          m.shadow.rotation.set(m.pitch, m.yaw, 0, 'YXZ');
          m.shadow.visible = m.visible;
        });
        s.cam.set([0, 1.3, -0.7 + t * 0.12], [0, 1.64, SEATS], 41);
      },
    },

    // ---- something enormous is behind the paper. It gets smaller as it comes; and the doors open on him
    {
      beats: 4,
      start(s) {
        s.light(SHOW);
        seat(s, { tiny: false, lamp: UNLIT });
        s.only(s.hero, s.him, s.row.filter((m) => m !== s.tiny), s.screen, s.onPaper, s.cushions, s.boards, s.moon);
        s.him.state = 'RUN';
        s.him.place(0, 0, 0, 0).settle();
        s.hero.place(0, -0.35, 0, STAGE).pose({}, 1, 40).settle();
      },
      cues: [
        ...STEPS.map((n, i) => [b(n), (s) => s.cam.shake(0.3 - i * 0.08)]),
        [b(2.1), (s) => s.sfx('slide', 0.7, 1.4).hit('whoosh', 0.7, 1.4)],
        [b(2.4), (s) => s.hit('rim', 1, 0.7).sfx('latch', 0.6)],
      ],
      play(s, t) {
        const k = key(t, [[0, 3.7], [b(0.2), 3.5, 'out3'], [b(0.62), 3.5], [b(0.92), 2.2, 'out3'], [b(1.3), 2.2], [b(1.6), 1.06, 'out3']]);
        const open = ease.out3(span(t, b(2.1), b(2.4)));
        s.onPaper.scale.set(k, k, 0.004);
        s.onPaper.position.y = 2.1 - k * 1.6;
        s.onPaper.visible = open < 0.02;
        doors(s, open);
        const bow = ease.io(span(t, b(2.95), b(3.6)));
        s.hero.pose({ lean: 0.5 * bow, head: 0.35 * bow }, 1, 30);
        // they shrink back from every step, and then crane forward
        const flinch = STEPS.reduce((f, n) => f + arc(span(t, b(n), b(n + 0.7))), 0);
        for (const m of s.row) Object.assign(m, { pitch: -0.22 * flinch + 0.12 * open, sy: 1 - 0.14 * flinch });
        s.cam.set([0, 1.35, 8.2 - t * 0.35], [0, 1.9, 0], 28);
      },
    },

    // ---- his face, which is bored. A small sound. The light goes out; and he is not alone in the dark
    {
      beats: 4,
      start(s) {
        s.light(CLOSE).scenery(false);
        s.only(s.hero, s.moon, s.eyes);
        s.hero.place(0, -0.35, 0, STAGE).pose({ lean: 0.5, head: 0.35 }, 1, 40).settle();
        s.halo.on = false;
      },
      cues: [[b(TOK), (s) => {
        s.light(DARK);
        s.moon.visible = false;
        s.halo.on = true;
        s.hit('snap', 1, 0.8).hit('rim', 0.8, 0.6);
      }]],
      play(s, t) {
        // up from his bow; his hands press together, and that is what puts it out
        const bow = 1 - ease.io(span(t, 0, b(0.7)));
        s.hero.look(0.06, 0.02, 0.05).pose({ lean: 0.5 * bow, head: 0.35 * bow }, 1, 30);
        const press = arc(span(t, b(TOK) - 0.09, b(TOK) + 0.12));
        for (const [side, q] of [['L', 1], ['R', -1]]) s.hero.hand(side, [0.045 * q, 0.31 + 0.05 * press, 0.32 + 0.03 * press], { pole: [0.55 * q, -1, -0.15] });
        // every pair opens with a snap, and blinks once
        s.halo.power = 6 + 22 * span(t, b(2), b(4));
        for (const m of s.eyes) {
          const since = t - b(m.opens);
          const lid = ease.back(span(since, 0, 0.09)) * (1 - arc(span(since, 0.3, 0.42)));
          m.visible = since >= 0;
          m.scale.set(m.big, m.big * Math.max(0.02, lid), m.big);
        }
        // closer, while there is a face to see; and then back, and back
        const away = ease.io(span(t, b(1.8), b(4)));
        s.cam.set([0.3, STAGE + 1.5, 2.3 - t * 0.1 + away * 2.1], [0, STAGE + 1.48 + away * 0.3, -0.35], 34);
      },
    },

    // ---- THUNDER: the whole wall lights up, and it is all hounds. Then it is not a wall
    {
      beats: 4,
      start(s) {
        s.light(STORM).scenery().sky(false);
        s.halo.on = false;
        lamps(s, 1.4);
        s.paper.color.setRGB(1, 1.12, 1.45);
        doors(s, 1);
        seat(s, { tiny: false, color: [0.12, 0.12, 0.16] });
        s.only(s.hero, s.row.filter((m) => m !== s.tiny), s.screen, s.wide, s.cushions, s.boards, s.moon, s.onScreens);
        s.hero.hand('L', null).hand('R', null).look().pose(null, 0).place(0, -0.35, 0, STAGE).settle();
        s.flash(0xe8ecff, 0.2);
        s.cam.shake(0.5);
        LOOMING.forEach(([x, scale, face, jaw, nod], i) => {
          const h = s.looming[i];
          h.root.position.set(x, 0, 0);
          h.root.rotation.y = (face * PI) / 2;
          h.root.scale.setScalar(scale);
          carry(h, { rear: -0.1, neck: 0.1, head: nod, turn: -0.9 * face, jaw, tail: -0.7 });
          legs(h, STAND);
        });
      },
      cues: [
        [BURST, (s) => {
          s.impact(0.12);
          s.cam.shake(1);
          s.only(s.hero, s.row.filter((m) => m !== s.tiny), s.torn, s.boards, s.pack.map((h) => h.root));
          s.row.forEach((m, i) => {
            if (!BLOWN[i]) return;
            const [x, y, z, ...v] = BLOWN[i];
            Object.assign(m, { x, y, z, yaw: x * -0.12, color: [0.5, 0.5, 0.6] }).toss(...v, { land: 'on', spin: [2, x, -x * 1.5] });
            m.flash = 0; // toss() lights them white, which in slow motion would last
          });
          s.sfx('boom', 1).sfx('roar', 1, 0.8).sfx('steam', 0.8);
        }],
        [BURST + 0.004, (s) => (s.slow = 0.2)], // once the picture lets go of the blow
        [BURST + 0.13, (s) => {
          s.slow = 1;
          s.sfx('dash', 0.8, 0.8).sfx('swing', 0.6, 0.6);
        }],
        [BURST + 0.45, (s) => s.sfx('roar', 0.8, 1.3)],
        [BURST + 0.8, (s) => chomp(s, 1)],
      ],
      play(s, t) {
        const out = t - BURST;
        s.cam.set([0, 0.75, 8 - span(out, 0, 0.13) * 0.5], [0, 2.6, 0], 56);
        if (out < 0) {
          for (const m of s.row) m.y = m.home + hop(span(t, 0.02, 0.26), 0.3); // out of their seats
          return;
        }
        s.torn.scale.setScalar(lerp(0.4, 1.04, ease.out3(span(out, 0, 0.1))) + out * 0.03);
        PACK.forEach(([x, y, z, vx, vy, vz, yaw, scale], i) => {
          const h = s.pack[i];
          h.root.position.set(x + vx * out, y + vy * out - 6 * out * out, z + vz * out);
          h.root.rotation.y = yaw;
          h.root.scale.setScalar(scale);
          carry(h, { rear: -0.25 + out * 0.8, head: 0.05, turn: -yaw * 0.9, jaw: 0.6, tail: -1.4, ears: -0.3 });
          legs(h, LEAP);
        });
        // and when they have gone by, one more: down from the top of the wall, and its nose is coming for the lens
        const last = s.pack[PACK.length];
        const u = span(out, 0.4, 0.78);
        last.root.scale.setScalar(3.4);
        last.root.position.set(0, 0, 0);
        carry(last, { rear: 0.35, head: 0.05 - u * 0.2, jaw: 0.35 + u * 0.75, tail: -1.2, ears: -0.25 });
        legs(last, LEAP, 0.66, 0.75);
        const neck = last.head.getWorldPosition(new THREE.Vector3());
        last.root.position.fromArray(key(u, [[0, [0, 11, 0.4]], [0.3, [0, 3.6, 2.2], 'linear'], [0.7, [0, 1.75, 4.4], 'linear'], [1, [0, 1.15, 5.6], 'linear']])).sub(neck);
        const far = (1 - Math.exp(-2.2 * out)) / 2.2; // the air slows paper down
        scraps(s, (p) => [p.x + p.vx * far, p.y + p.vy * far - 1.2 * out * out, 0.1 + p.vz * far, p.a + p.q * out * 1.5]);
        // through the hole: night, and the moon the lamp was pretending to be
        s.back.fill(0x0c1030, { to: INDIGO });
        s.back.circle(0, -8, 33 + out * 4, CREAM);
        teeth(s.ink, ease.in(span(out, 0.66, 0.82)));
      },
    },

    // ---- afterwards: paper comes down like snow. The hound gives back what it took, and is told it is good
    {
      beats: 4,
      start(s) {
        s.light(AFTER).scenery(false);
        lamps(s);
        s.halo.on = false;
        s.only(s.hero, s.pup.root, s.boards, s.moon, s.tiny);
        s.moon.position.y = STAGE + 1.25;
        s.hero.place(0.62, -0.1, -0.7, STAGE).pose({ legL: 2.0, kneeL: 2.35, legR: 1.75, kneeR: 2.35, splay: 0.3, lean: 0.3, armL: 0.9, elbL: 0.9 }, 1, 40).settle();
        Object.assign(s.tiny, { air: false, pitch: 0, sy: 1, color: null, yaw: 0.35 });
      },
      cues: [
        [b(0.6), (s) => s.hit('pop', 1, 1.5).sfx('poof', 0.5, 1.8)], // ptoo
        [b(1.15), (s) => s.hit('pop', 0.6, 0.6)],
        [b(3.3), (s) => s.sfx('twirl', 0.6, 0.6).hit('brush', 0.8, 0.5)], // the lick
      ],
      play(s, t) {
        // the pup: cheeks full; ptoo; its chin is scratched, and its tail says so; and the nearest face is licked
        const h = s.pup;
        const full = 1 - ease.out(span(t, b(0.55), b(0.7)));
        const spit = arc(span(t, b(0.5), b(0.95)));
        const bliss = ease.io(span(t, b(1.6), b(2)));
        const lick = ease.io(span(t, b(3.15), b(3.4)));
        const lap = ease.io(span(t, b(3.3), b(3.95))); // one long one, chin to brow
        const thump = THUMPS.reduce((k, n, i) => k + (i ? arc(span(t, b(THUMPS[i - 1]), b(n))) : 0), 0);
        h.root.position.set(-0.45 + 0.1 * lick, STAGE, 0);
        h.root.rotation.y = 1.0;
        h.head.scale.set(1.4 + 0.45 * full, 1.4, 1.4);
        h.tongue.scale.z = 1 + 0.7 * lick;
        carry(h, {
          rear: -0.62,
          neck: 0.35 - bliss * 0.25,
          head: 0.12 - spit * 0.3 - bliss * 0.34 + lick * lerp(0.24, -0.06, lap),
          turn: lerp(-0.9, -0.25, bliss) + 0.2 * lick,
          tilt: bliss * 0.25 * (1 - lick),
          jaw: 0.02 + 0.2 * (1 - full) + spit * 0.5 + lick * lerp(0.22, 0.02, lap),
          tail: -1.3 + thump * 1.1,
          ears: -0.75 * bliss,
          eyes: lerp(1.5, 0.15, bliss),
        });
        legs(h, SIT, 0.5);
        // the tiny one lands on its feet, a little dazed, and is bounced by every thump
        const fall = span(t, b(0.62), b(1.15));
        Object.assign(s.tiny, {
          visible: fall > 0,
          scale: SMALL * lerp(0.25, 1, ease.out(fall)),
          x: lerp(-0.45, -1.32, fall),
          y: lerp(STAGE + 0.75, STAGE, fall * fall) + hop(fall, 0.2) + hop(span(t, b(1.15), b(1.45)), 0.1) + thump * 0.09,
          z: lerp(0.45, 0.35, fall),
          roll: 0.3 * Math.sin(t * 16) * (1 - span(t, b(1.15), b(2))),
        });
        // he looks at the dog. He looks at us
        const w = ease.io(span(t, b(1.25), b(1.75)));
        const up = ease.io(span(t, b(2.8), b(3.05)));
        h.root.updateWorldMatrix(true, true);
        s.hero.hand('R', h.neck.localToWorld(new THREE.Vector3(0.02, 0.12 + 0.03 * Math.sin(t * 26), 0.3)), { space: 'world', w, pole: [-0.6, -0.6, -0.6] });
        s.hero.look(lerp(-0.45 * w, 0.62, up), lerp(0.25 * w, -0.12, up), -0.1 * lick);
        scraps(s, (p, i) => (i % 4 ? null : [p.x * 0.45, STAGE + 0.02 + ((p.r * 5 + 3.4 - t * 0.7) % 3.4), -2 + p.r * 1.5, p.a + t * p.q * 0.25]), 0.45, 0xa39882);
        s.cam.set([0.1, STAGE + 0.8, 4.3 - t * 0.08], [-0.28, STAGE + 0.76, 0], 28.5);
      },
    },
  ],

  // One tune: four notes up (A D Eb D) and five down (Bb A G Eb D). Something bites it off before its
  // last note every time, until the card.
  score(m) {
    const [show, off, wall, door, face, storm, after] = [0, 1, 2, 3, 4, 5, 6].map((i) => m.shot(i));
    const card = m.shot('splash');

    // the show: wooden clappers, plucked strings, and a flute that leaves room for the dog
    m.hit('rim', show + 0.05, 1, 0.55).hit('rim', show + 0.5, 0.7, 0.55);
    m.seq('pizz', show + 0.25, 'D4 G4 A4', { step: 0.25, vol: 0.5 });
    m.seq('pizz', show + 1, 'D3 G3+Bb3 A2 G3+Bb3 D3 G3+Bb3 A2 .', { step: 0.5, vol: 0.75 });
    m.seq('flute', show + 0.5, 'A4 D5 Eb5 . . D5 - Bb4 A4', { step: 0.5, vol: 0.9, gate: 0.95 });
    m.note('theremin', show + 3.05, 'A5', 0.7, 0.4);
    m.drums(show + 1, { shaker: 'o.x.o.x.o.x.' }, { step: 0.25, vol: 0.8 });

    // the hands are off it: one long low note, and hardly anything over it
    m.hit('whoosh', off + 0.55, 0.8, 1.3).hit('rim', off + 1.02, 0.6, 0.8);
    m.note('sub', off + 1.05, 'D2', 4.9, 0.75);
    m.note('pad', off + 1.05, 'D2+A2', 4.9, 0.7);
    m.note('pizz', off + 2, 'D3', 0.5, 0.9);
    m.note('strings', off + 2.05, 'D5+Eb5', 0.9, 0.35);
    m.seq('pizz', off + 3.35, 'D4 Eb4 G4 A4 Bb4', { step: 0.12, vol: 0.6 });

    // on tiptoe, up to the bite; and then nothing at all
    m.seq('pizz', wall + 0.25, 'D3 . Eb3 . G3 A3', { step: 0.25, vol: 0.7 });
    m.note('pizz', wall + 1.7, 'Bb3', 0.25, 0.8);
    m.swell(wall + 0.9, 1.08, 0.8);
    m.seq('pizz', wall + 2.62, 'A3 Eb3', { step: 0.22, vol: 0.6 });
    m.hit('rim', wall + 4, 0.8, 0.55);

    // footsteps: a giant's, a man's, a boy's
    m.hit('boom', door, 0.9).hit('taiko', door, 1.25, 0.7);
    m.hit('taiko', door + 0.75, 1);
    m.hit('stomp', door + 1.5, 0.5, 1.7);
    m.note('bell', door + 2.4, 'D5+A5', 1, 0.45);
    m.note('strings', door + 2.4, 'D4+A4', 1.7, 0.45);
    m.seq('flute', door + 2.5, 'G5 A5 - - - - -', { step: 0.2, vol: 0.55 });

    // the tune by itself, as far as the lamp lets it; then a note for every pair of eyes
    m.seq('flute', face + 0.1, 'A4 D5 Eb5', { step: 0.48, vol: 0.6 });
    const SCALE = ['D4', 'Eb4', 'G4', 'A4', 'Bb4', 'D5', 'Eb5', 'G5', 'A5', 'Bb5', 'D6', 'Eb6', 'G6'];
    SCALE.forEach((n, i) => m.note('pizz', face + EYES[i][4], n, 0.25, 0.45 + i * 0.02).hit('tick', face + EYES[i][4], 0.7));
    m.riser(face + 2, 1.55, 0.45);
    m.hit('thump', face + 3.55, 1.2, 0.8).note('sub', face + 3.55, 'D2', 0.4, 0.8);

    // thunder; and the pack comes in on the tune
    const tear = storm + m.sec(BURST);
    const shut = storm + m.sec(1.72); // when the teeth meet, by the clock: some of that shot is slowed
    m.hit('impact', storm, 1).hit('crash', storm, 0.8).note('choir', storm, 'D4+Eb4+A4', 0.55, 0.7);
    m.hit('boom', tear, 1.1).hit('crash', tear, 1).hit('scratch', tear, 0.9, 0.45);
    m.note('braam', tear, 'D1', shut - tear, 1.1);
    m.note('choir', tear + 0.3, 'D4+G4+A4', 1.4, 0.7);
    m.drums(tear, { taiko: 'X..x..x.X.xxXX', tom: '..x..x.x.x..xx' }, { step: 0.25, vol: 0.85 });
    m.seq('brass', tear + 0.25, 'A3+A4 D4+D5 Eb4+Eb5 D4+D5', { step: 0.5, vol: 0.85 });
    m.seq('brass', tear + 2.25, 'Bb3+Bb4 A3+A4 G3+G4', { step: 0.25, vol: 0.95 });

    // paper falling, a music box, and a tail on the boards; and at last the tune gets all the way home
    m.air(after, 4, 700, 0.4);
    m.seq('musicbox', after + 1, 'A5 D6 Eb6 D6', { step: 0.5, vol: 0.6 });
    m.seq('musicbox', after + 3, 'Bb5 A5 G5 Eb5', { step: 0.25, vol: 0.7 });
    m.drums(after + 1.75, { shaker: 'xoxoxoxoxo' }, { step: 0.25, vol: 0.5 }); // fingers in fur
    THUMPS.slice(0, -1).forEach((n, i) => m.hit('stomp', after + n, 0.45 + i * 0.12, 1.5));

    m.hit('impact', card, 1).hit('boom', card, 0.9).hit('crash', card, 0.9);
    m.note('braam', card, 'D1', 1.4, 0.9);
    m.note('brass', card, 'D3+D4+A4', 1.2, 0.9);
    m.note('choir', card, 'D4+A4+D5', 1.4, 0.6);
    m.seq('brass', card + 1.5, 'A3+A4 D4+D5 Eb4+Eb5 D4+D5 .', { step: 0.5, vol: 0.9 });
    m.seq('brass', card + 4, 'Bb3+Bb4 A3+A4 G3+G4 Eb3+Eb4', { step: 0.25, vol: 0.95 });
    m.seq('flute', card + 1.5, 'A5 D6 Eb6 D6 .', { step: 0.5, vol: 0.5 });
    m.drums(card, { taiko: 'X.....x.x..x..x.XxxxX', kick: 'x.....x...x...x.x...X', clap: '........X.......X....', hat: '..x.x.xxx.x.x.xxx.x..' }, { step: 0.25, vol: 0.85 });
    m.seq('bass', card, 'D2 - . D2 . D2 Eb2 . D2 . D2 - - - -', { step: 0.5, vol: 0.9 });
    m.note('brass', card + 5, 'D3+A3+D4', 2.4, 0.95).note('choir', card + 5, 'D4+A4+D5', 2.6, 0.65);
    m.hit('boom', card + 5, 0.8).hit('crash', card + 5, 0.8);
    CLAPS.forEach((n, i) => m.hit('rim', card + n, 0.7 + i * 0.3, 0.55));
  },

  splash: {
    side: 1,
    yaw: -0.3,
    size: 24,
    look: { hemi: { sky: 0xffeed8, ground: 0xd09a5a, intensity: 1.9 } }, // the glow of the mouth he is standing in
    colors: { bg: 0x3a4cb4, bg2: 0x141a4e, slab: CREAM, slab2: 0xd2a05a, name: 0xfff8e6, name2: 0xffdf9c, edge: INK, band: INK, tag: 0xfff8e6 },
    cam: { fov: 28, dist: 7.05, aim: 1.3, up: 0.45, roll: -0.03 },
    pose: { lean: 0.06, legL: 0.16, legR: -0.1, splay: 0.13, head: 0.02 },
    look3: [0.12, 0.02, -0.06],
    pattern: maw,
    start(s, h) {
      h.pm.fx = null;
      s.pup.root.visible = true;
      s.pup.root.position.set(-0.74, h.pos.y, 0.1);
      s.pup.root.rotation.y = 0.35;
      s.pup.head.scale.setScalar(1.4);
      s.pup.tongue.scale.z = 1;
    },
    play(s, t) {
      const tilt = -0.32 * ease.back(span(t, b(CLAPS[0]), b(CLAPS[0]) + 0.16)); // what was that?
      carry(s.pup, { rear: -0.62, neck: 0.35, head: 0.1, turn: -0.15, tilt, jaw: 0.3 + 0.08 * Math.sin(t * 14), tail: -0.9 + 0.3 * Math.sin(t * 12) });
      legs(s.pup, SIT, 0.5);
    },
  },
};
