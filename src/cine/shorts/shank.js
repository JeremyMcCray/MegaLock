// Shank's short: an alibi. A searchlight goes over the grid, picture by picture, and finds him in his. It
// moves on; and the point of a blade comes out through the keyhole of his lock, and turns. He is out and
// away before it is round again. There is a diner, and it is raining, and the place is full. He sits down
// to a coffee with all of them at his back, reaches up, and puts out the lamp. What happens then is seen by
// the light of a gun. The lamp goes on again. He finishes his coffee. And he is back behind his lock, with
// his hair as it was, as the light comes round and finds him there.
//
// It goes round: the light that ends the film is the one that begins it. He never left.
//
// Nobody says anything, and nothing is written on it: the only words are the sign over the door, and the
// question at the end. It is slow, dark and dry, and he does not hurry.
//
// In order: the light; what is built; how he is dressed; and the film.

import * as THREE from 'three';
import { P, T, GEO, merge } from '../../geo.js';
import { glow } from '../../gfx.js';
import { flat } from '../actor.js';
import { act } from '../films/coil.js';
import { FIST, aim, lay } from '../films/shank.js';
import { clamp, ease, hop, key, lerp, mulberry32, path, span, wob, PI, TAU } from '../kit.js';
import { mood, sunAt, MOODS } from '../looks.js';
import { ask, closing, opening, places } from '../roster.js';
import { letters } from '../type.js';

const BPM = 100;
const B = 60 / BPM; // one beat (s)

const STEEL = 0xe8eef8;
const RED = 0xff2f45; // the sign
const WARM = 0xffc27a; // a window with somebody in
const _v = new THREE.Vector3();

// ------------------------------------------------------------------ the light

const STREET = mood(MOODS.night, {
  sun: { dir: sunAt(30, 0.55), color: 0xd4deff, intensity: 2.3, discPower: 0, size: 0.001 },
  hemi: { sky: 0x6a78b0, ground: 0x30303c, intensity: 1.25 },
  fill: { color: 0xff8a7a, intensity: 0.4 },
  sky: { top: 0x04050d, mid: 0x0c1022, stars: 0 },
  fog: { color: 0x0c1022, sun: 0x0c1022, density: 0.02, falloff: 0.0001, base: 0, max: 0.9 },
  clouds: { cover: 0, glow: 0, shadow: 0 },
  grade: { saturation: 0.94, contrast: 1.12, tint: [1, 1, 1], vignette: 0.3 },
  bloom: { strength: 0.6, threshold: 1 },
});
/** Inside, by the one lamp. */
const LIT = mood(MOODS.void, {
  sun: { dir: sunAt(34, 0.35), color: 0xffd9a8, intensity: 1.35 },
  hemi: { sky: 0x4a5684, ground: 0x4a2a22, intensity: 0.75 },
  fill: { color: 0x4a68c8, intensity: 0.6 },
  fog: { color: 0x06070f, sun: 0x06070f, density: 0.05 },
  grade: { saturation: 0.96, contrast: 1.12, vignette: 0.34 },
  bloom: { strength: 0.5, threshold: 1 },
});
/** And without it. */
const UNLIT = mood(LIT, { sun: { color: 0x5a78d8, intensity: 0.16 }, hemi: { sky: 0x28386a, ground: 0x0c0c18, intensity: 0.16 }, fill: { intensity: 0.1 }, bloom: { strength: 0.8, threshold: 0.8 } });

// where the searchlight is on the grid, every 0.35 s, from three such before the film goes round
const ROUND = [[-46, 32], [-31, 17], [-11, 13], [8.3, 19.4], [17, 6], [2, -4], [-15, -8], [-13, -24], [9, -25], [23, -11], [13, 5], [-5, 10], [-28, 12], [-52, 16]];
const TICK = 0.35;
const LAMP = [-40, 74]; // where it stands, off the picture
const POOL = 11.5; // how wide it is (units, from the middle)

/** The searchlight, `t` seconds from where the film goes round: all of the grid in the dark but where it is. */
function searchlight(s, g, t) {
  const [x, y] = path((t / TICK + 3) / (ROUND.length - 1), ROUND);
  const L = s.ink;
  g.over(L, () => {
    const far = [-220, -220, 220, -220, 220, 220, -220, 220];
    const pool = (r) => Array.from({ length: 80 }, (_, i) => (i % 2 ? y + Math.sin((i >> 1) * (TAU / 40)) * r : x + Math.cos((i >> 1) * (TAU / 40)) * r));
    for (const r of [0.88, 0.94, 1, 1.06, 1.12]) L.shape([far, pool(POOL * r)], 0x03040c, { alpha: 0.105 });
    // the beam it comes down in
    const d = Math.hypot(x - LAMP[0], y - LAMP[1]);
    const [nx, ny] = [-(y - LAMP[1]) / d, (x - LAMP[0]) / d];
    for (const r of [0.72, 0.98]) L.poly([LAMP[0] + nx, LAMP[1] + ny, x + nx * POOL * r, y + ny * POOL * r, x - nx * POOL * r, y - ny * POOL * r, LAMP[0] - nx, LAMP[1] - ny], 0xfff0c8, { alpha: 0.06, fan: true });
    for (const r of [0.7, 0.85, 1]) L.circle(x, y, POOL * r, 0xfff0c8, { alpha: 0.07 });
  });
}

const WIDE = 1.05; // how close the lens is on all of the grid, and how far up the screen that is
const HIGH = 1.6;
const IDS = places().map((c) => c.ch.id);
/** Everybody's head turned to (x, y) on the grid, `k` (0..1) of the way: at 0 they look straight ahead, and have seen nothing. */
function witnesses(g, x, y, k) {
  IDS.forEach((id, i) => {
    const c = g.cell(id);
    const w = clamp(k * 1.5 - (i % 4) * 0.16, 0, 1); // (not all at once)
    g.turn(id, clamp((x - c.x) * 0.04, -0.75, 0.75) * w, -clamp((y - c.y) * 0.03, -0.4, 0.5) * w);
  });
}

/** Rain, in front of it all. */
function rain(L, t, n = 46, alpha = 0.2) {
  const r = mulberry32(8);
  for (let i = 0; i < n; i++) {
    const [x, y, v] = [(r() - 0.5) * 66, r() * 116, 0.7 + r() * 0.6];
    const at = 58 - ((y + t * 190 * v) % 116);
    L.stroke(x + at * 0.06, at, x + (at - 7 * v) * 0.06, at - 7 * v, 0.17 * v, 0xb8ccff, { alpha: alpha * v });
  }
}

// ------------------------------------------------------------------ what is built

/** What he picks a lock with, and is called after: its point along +z. A strip of steel ground to a point, and tape. */
const shivParts = () => [
  P(GEO.cone4, STEEL, 0, 0, 0.2, 0.085, 0.42, 0.03, { glow: 0.25 }, PI / 2),
  P(GEO.box, 0xd8d4c8, 0, 0, -0.1, 0.075, 0.06, 0.22),
  P(GEO.box, 0xa8a294, 0, 0, -0.06, 0.082, 0.066, 0.03),
  P(GEO.box, 0xa8a294, 0, 0, -0.15, 0.082, 0.066, 0.03),
];

const cupParts = () => [
  P(GEO.cyl12, 0xf4efe4, 0, 0.075, 0, 0.17, 0.15, 0.17, { shade: [0.8, 1.05] }),
  P(GEO.cyl12, 0x2a140c, 0, 0.148, 0, 0.145, 0.012, 0.145),
  P(GEO.torus, 0xf4efe4, 0.1, 0.075, 0, 0.09, 0.1, 0.14),
];

/** Letters that shine, standing up and facing +z, their middle at the origin. */
function neon(s, str, size, color, power = 2.2) {
  const pos = [];
  const set = letters(str, size);
  const last = set[set.length - 1];
  for (const l of set) {
    const pts = l.contours.map((c) => Array.from({ length: c.length / 2 }, (_, i) => new THREE.Vector2(c[i * 2] - (last.x + last.w) / 2, c[i * 2 + 1] - size / 2)));
    if (THREE.ShapeUtils.isClockWise(pts[0])) pts[0].reverse();
    for (const h of pts.slice(1)) if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
    const all = pts.flat();
    for (const f of THREE.ShapeUtils.triangulateShape(pts[0], pts.slice(1))) for (const i of f) pos.push(all[i].x, all[i].y, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, flat(color, power));
}

/** Light lying on a wet road: `w` wide and `l` long, from (x, z) toward the lens. */
function shineOn(x, z, w, l, color, k = 1) {
  const g = new THREE.BufferGeometry();
  const c = new THREE.Color(color).multiplyScalar(k);
  const pos = [];
  const col = [];
  const n = 34;
  for (let i = 0; i < n; i++) {
    // in lengths, a little out of line with one another, as a wet road breaks it up
    const [a, b] = [i / n, (i + 0.55 + 0.3 * Math.sin(i * 5.1)) / n];
    const j = Math.sin(i * 7.3 + x) * w * 0.07;
    const wide = w * (0.42 + 0.1 * Math.sin(i * 3.7 + x));
    const [ka, kb] = [(1 - a) ** 1.6, (1 - b) ** 1.6];
    for (const [px, pz, kk] of [[-1, a, ka], [1, a, ka], [1, b, kb], [-1, a, ka], [1, b, kb], [-1, b, kb]]) {
      pos.push(x + j + px * wide, 0.012, z + pz * l);
      col.push(c.r * kk, c.g * kk, c.b * kk);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, glow({ key: 'shankwet', power: 1, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
}

const FRONT = -8; // where the front of the place is (m)

/** The diner from the road: a long steel box with its lights on, and a sign that can be seen from the highway. */
function outside(s) {
  const body = s.prop([
    P(GEO.box, 0x3b3d4a, 0, -0.03, -6, 60, 0.05, 40, { glow: 0.45 }), // (a little light of its own: he has black boots on)
    P(GEO.box, 0x2a3048, 0, 0.09, FRONT + 0.9, 13, 0.18, 1.8, { shade: [0.7, 1] }), // the pavement
    P(GEO.box, 0x6e7890, 0, 0.62, FRONT - 1.5, 11, 0.9, 3, { shade: [0.6, 1.1] }),
    ...[0.42, 0.66, 0.9].map((y) => P(GEO.box, 0x9e2436, 0, y, FRONT + 0.02, 11.04, 0.08, 0.06)),
    P(GEO.box, 0x8c96ae, 0, 2.62, FRONT - 1.5, 11.3, 0.36, 3.3, { shade: [0.7, 1.15] }),
    P(GEO.box, 0x5a6480, 0, 2.9, FRONT - 1.6, 10.6, 0.22, 2.8),
    // what is between the windows, and the door in the middle
    ...[-5.4, -3.9, -2.4, -0.62, 0.62, 2.4, 3.9, 5.4].map((x) => P(GEO.box, 0x8c96ae, x, 1.75, FRONT, 0.14, 1.5, 0.1)),
    P(GEO.box, 0x8c96ae, 0, 2.3, FRONT, 1.3, 0.12, 0.1),
    // the post the sign is on
    P(GEO.box, 0x181c2c, 1.72, 4.7, FRONT + 0.5, 1.15, 5.6, 0.3),
    P(GEO.box, 0x9e2436, 1.72, 4.7, FRONT + 0.44, 1.32, 5.78, 0.3),
    P(GEO.box, 0x4a5470, 1.72, 1.0, FRONT + 0.4, 0.22, 2, 0.22),
  ]);
  const panes = new THREE.Mesh(merge([-4.65, -3.15, -1.51, 1.51, 3.15, 4.65, 0].map((x) => P(GEO.box, 0xffffff, x, x ? 1.75 : 1.24, FRONT - 0.03, x ? 1.5 : 1.1, x ? 1.2 : 2.1, 0.02)), { raw: true }), flat(WARM, 1.05));
  s.prop(panes);
  const sign = [...'DINER'].map((ch, i) => {
    const m = s.prop(neon(s, ch, 0.86, RED));
    m.position.set(1.72, 6.92 - i * 1.1, FRONT + 0.67);
    return m;
  });
  const wet = [s.prop(shineOn(1.72, FRONT + 1.9, 1.5, 10.5, RED, 0.5)), s.prop(shineOn(0, FRONT + 1.9, 1.5, 6.4, WARM, 0.42)), s.prop(shineOn(-3, FRONT + 1.9, 3.6, 4.4, WARM, 0.24)), s.prop(shineOn(4, FRONT + 1.9, 2.6, 4.4, WARM, 0.24))];
  s.road = { body, panes, sign, wet, all: [body, panes, ...sign, ...wet] };
}

/** How much of the place is alight: `sign` letters of it, and its windows. */
export function power(s, sign, windows = true) {
  s.road.sign.forEach((m, i) => (m.visible = i >= 5 - sign));
  s.road.panes.visible = windows;
  s.road.wet.forEach((m, i) => (m.visible = i ? windows : sign > 0));
}

const TOP = 1.02; // the top of the counter (m)
const CORD = [-0.3, 2.0, 0.42]; // the end of the lamp's chain
const SHADE = 2.86; // and how high the lamp is

/** Inside, from behind the counter: him on a stool in front of us, the booths behind him, and the road through the window. */
function inside(s) {
  const floor = [];
  for (let i = -5; i < 5; i++) for (let j = 0; j < 9; j++) floor.push(P(GEO.box, (i + j) % 2 ? 0x2a2c38 : 0x7a7468, i * 0.8 + 0.4, -0.02, 0.4 - j * 0.8, 0.8, 0.04, 0.8));
  const room = s.prop([
    ...floor,
    // the counter, a steel edge to it
    P(GEO.box, 0x7c2430, 0, TOP - 0.03, 0.88, 8, 0.06, 0.62, { shade: [0.8, 1.05] }),
    P(GEO.box, 0xa8b2c8, 0, TOP - 0.035, 1.2, 8, 0.085, 0.03),
    P(GEO.box, 0x241a22, 0, 0.48, 0.95, 8, 0.96, 0.44),
    P(GEO.box, 0x3a2a30, 0, 0.62, 1.18, 8, 0.03, 0.03),
    // the booths: a back to each, and a table
    ...[-1.75, 1.75].flatMap((x) => [
      P(GEO.box, 0x8a2030, x, 0.62, -1.9, 1.7, 1.25, 0.2, { shade: [0.6, 1.1] }),
      P(GEO.box, 0x8a2030, x, 0.62, -3.9, 1.7, 1.25, 0.2, { shade: [0.6, 1.1] }),
      P(GEO.box, 0xb0a898, x, 0.74, -2.9, 1.5, 0.05, 0.9),
    ]),
    // the wall, and what holds the window
    P(GEO.box, 0x3c2a34, 0, 0.5, -5.6, 9, 1, 0.2),
    P(GEO.box, 0x2c2230, 0, 3.6, -5.6, 9, 1.7, 0.2),
    ...[-3.4, -1.7, 0, 1.7, 3.4].map((x) => P(GEO.box, 0x4a4e60, x, 1.9, -5.55, 0.1, 1.9, 0.12)),
    // on the counter: what is on every counter
    P(GEO.cyl6, 0xb8202c, -0.92, TOP + 0.1, 0.86, 0.085, 0.2, 0.085, { glow: 0.05 }),
    P(GEO.cone, 0xf4efe4, -0.92, TOP + 0.24, 0.86, 0.075, 0.08, 0.075),
    P(GEO.box, 0xaab4c8, -0.74, TOP + 0.08, 0.84, 0.13, 0.17, 0.16),
    P(GEO.box, 0xf4f4f0, -0.74, TOP + 0.09, 0.925, 0.09, 0.13, 0.01),
  ]);
  const window = s.prop(new THREE.Mesh(merge([P(GEO.box, 0xffffff, 0, 1.9, -5.6, 9, 1.9, 0.02)], { raw: true }), flat(0x18305e, 1)));
  const outer = s.prop(neon(s, 'DINER', 0.5, RED, 1.1));
  outer.position.set(1.1, 2.35, -5.5);
  outer.rotation.y = PI; // (from in here it reads backwards)
  // the lamp: a shade on a flex, a bulb, and the chain that works it, all hung from one place so as to swing
  const lamp = new THREE.Group();
  const add = (parts, mat) => {
    const m = new THREE.Mesh(merge(parts, { raw: true }), mat || s.mat);
    lamp.add(m);
    return m;
  };
  const drop = SHADE - 5;
  add([P(GEO.cyl6, 0x14141c, 0, drop / 2, 0, 0.025, -drop, 0.025), P(new THREE.CylinderGeometry(0.1, 0.42, 0.26, 14, 1, true), 0x2c7a64, 0, drop + 0.12, 0, 1, 1, 1, { glow: 0.18 }), P(GEO.cyl12, 0x2c6a5a, 0, drop + 0.26, 0, 0.2, 0.06, 0.2), P(GEO.cyl6, 0xd8b060, CORD[0], (drop + CORD[1] - 5) / 2 + 0.02, 0, 0.014, drop - CORD[1] + 5, 0.014), P(GEO.ico, 0xd8b060, CORD[0], CORD[1] - 5, 0, 0.055, 0.055, 0.055)]);
  lamp.bulb = add([P(GEO.cyl12, 0xffffff, 0, drop + 0.02, 0, 0.68, 0.02, 0.68), P(GEO.ico1, 0xffffff, 0, drop - 0.02, 0, 0.17, 0.17, 0.17)], flat(0xffdf9c, 1.25));
  s.prop(lamp).position.set(0, 5, CORD[2]);
  s.lamp = lamp;
  s.cone = s.spot({ from: [0, SHADE, CORD[2]], at: [0, 0, 0.1], angle: 0.62, color: 0xffd8a0, power: 7, beam: 0.052 });
  s.bang = s.spot({ from: [0, 1.6, 0], at: [0, 1.2, -3], angle: 1.25, color: 0xffb878, power: 0, beam: 0 });
  s.inside = [room, window, outer, lamp];

  s.cup = s.prop(cupParts());
}

// who is in tonight: [type, x, z, size, which way it faces]. The last is on the counter, and is not very big
const IN = [
  ['shade', -0.78, -1.15, 1, 0.3],
  ['shade', 0.86, -1.3, 1.06, -0.3],
  ['brute', 0.05, -2.75, 1, 0],
  ['lancer', -1.25, -2.0, 1.05, 0.35],
  ['lancer', 1.3, -2.25, 1.05, -0.35],
  ['shade', -0.98, -3.5, 1.25, 0.2],
  ['shade', 1.05, -3.7, 1.25, -0.2],
  ['shade', -1.9, -3.2, 1.1, 0.4],
  ['shade', 1.95, -3.3, 1.1, -0.4],
  ['skitter', 0.56, 0.82, 0.34, -0.6],
];

// ------------------------------------------------------------------ him

const EASY = { legL: 0.1, kneeL: 0.12, legR: -0.08, kneeR: 0.12, splay: 0.12, lean: 0.02 };
const SIT = { legL: 1.45, kneeL: 1.4, legR: 1.45, kneeR: 1.4, splay: 0.14, lean: 0.1, armL: 0.2 };
const TUCK = { legL: 1.5, kneeL: 1.9, legR: 0.7, kneeR: 1.5, lean: 0.25, splay: 0.12 };
const DOWN = { legL: 1.1, kneeL: 1.7, legR: 0.9, kneeR: 1.6, splay: 0.2, lean: 0.35 };
const LONG = { legL: 0.3, kneeL: 0.2, legR: -0.35, kneeR: 0.35, splay: 0.14, lean: 0.06 };

const LOW = -0.27; // how far down he is on a stool

/** The start of any shot he is in. `what`: 'gun', 'shiv' or nothing in his right hand. */
function dress(s, what = '') {
  const h = s.hero;
  h.auto = false;
  h.plant = true;
  h.state = 'RUN';
  h.scale = 1;
  h.flip = 0;
  h.onPose = null;
  h.vel.set(0, 0, 0);
  h.look().hand('R', null);
  h.attach('foreR', s.shiv, FIST);
  h.attach('foreR', h.rig.gun, FIST, [0, 0, 0]);
  s.shiv.visible = what === 'shiv';
  h.rig.gun.visible = what === 'gun';
  s.bang.power = 0;
  s.cone.on = s.bang.on = false; // (indoors() has them on)
}

/** Walking, by the clock: `v` metres a second along `yaw`. */
function walk(h, yaw, v) {
  h.yaw = yaw;
  h.vel.set(Math.sin(yaw) * v, 0, Math.cos(yaw) * v);
}

/** The lamp on or off, and hanging `a` radians out of true. */
function lampAt(s, on, a = 0) {
  s.lamp.rotation.z = a;
  s.lamp.bulb.visible = s.cone.on = on;
  const d = 5 - SHADE;
  s.cone.from.set(Math.sin(a) * d, 5 - Math.cos(a) * d - 0.05, CORD[2]);
  s.cone.at.set(Math.sin(a) * 4.6, 0, 0.1);
}

/** Inside, with him on his stool. */
function indoors(s, on, what, ...cast) {
  s.scenery(false).light(on ? LIT : UNLIT);
  s.only(s.hero, s.cup, s.inside, ...cast);
  dress(s, what);
  s.hero.plant = false;
  s.hero.place(0, 0, 0, LOW).pose(SIT, 1, 300);
  s.cup.position.set(-0.3, TOP, 0.86);
  s.cup.rotation.y = 0.6;
  s.gang.forEach((m, i) => {
    const [, x, z, k, yaw] = IN[i];
    Object.assign(m, { x, y: i === IN.length - 1 ? TOP : m.def.fly ? 0.12 : 0, z, yaw, scale: k, pitch: 0, roll: 0, air: false, flash: 0, sx: 1, sy: 1, sz: 1 });
  });
  lampAt(s, on);
  s.bang.on = !on;
}
/** From behind the counter. The same place every time: what changes is what is in front of it. */
const bar = (s, k = 0) => s.cam.set([0.04, 1.74, 4.35 - 0.16 * k], [0, 1.66, 0], 29);

// where his right hand goes, against the chest
const REST = [-0.32, 0.1, 0.4]; // by the cup
const SIP = [-0.09, 0.7, 0.36];

/** The cup in his hand, once he has been posed (or back on the counter). */
function cupUp(s, held, tip = 0) {
  if (!held) return;
  const p = s.hero.point('foreR', FIST);
  s.cup.position.set(p.x + 0.06, p.y - 0.05, p.z + 0.07);
  s.cup.rotation.set(-tip, 0.6, 0);
}

// ------------------------------------------------------------------ the film

const PICK = 0.3; // when the point comes through the keyhole (s)
const OPEN = 0.76; // when the lock gives
const OUT = 1.04;
const LANDS = 1.44;
const GOES = 1.95; // when he walks off, with the light on its way
const HOME = 0.6; // and at the end: when he is back in, and when he shuts the lock
const SHUT = 1.12;
const LAST = 4 * B; // how long that shot is

// when he fires, in the dark (beats), and who is in the way: which of IN
const SHOTS = [[0.55, [0, 1]], [1.3, [3, 5, 7]], [2.05, [2, 4, 6, 8]]];

export default {
  id: 'shank',
  name: 'SHANK',
  line: 'HE NEVER LEFT', // (no card says it: it is for the title of the video)
  tall: true,
  bpm: BPM,
  set: { floor: null, look: STREET },

  build(s) {
    s.shiv = s.prop(shivParts());
    outside(s);
    inside(s);
    s.gang = IN.map(([type]) => s.mob(type));
  },

  open: opening({
    len: 5 * B,
    unlock: OPEN,
    quiet: true,
    rattle: false,
    start(s, g) {
      dress(s, 'shiv');
      const own = g.cell('shank');
      s.perch = [-2.5, g.cell('snik').y + g.cell('snik').h / 2];
      s.hero.place(0, 0, 0, 400);
      g.stand(s.hero, own.x, own.y - own.h / 2 + 0.8, 0.5);
      s.hero.state = 'AIR';
      s.hero.pose(DOWN, 1, 300).settle(0.3);
    },
    cues: [
      [PICK, (s) => s.sfx('edge', 0.35, 1.3)],
      [PICK + 0.28, (s) => s.sfx('clack', 0.9, 1.4)],
      [LANDS, (s) => s.sfx('land', 0.6)],
    ],
    play(s, t, dt, g) {
      const h = s.hero;
      const own = g.cell('shank');
      g.free = t > OUT;
      // in on his lock while he sees to it, and out again with him
      const near = 0.85 * (ease.io(span(t, 0.05, 0.5)) - ease.io(span(t, 0.92, 1.5)));
      g.zoom = WIDE + near;
      g.x = -own.x * near * 1.85;
      g.y = HIGH - own.y * near * 1.9;
      searchlight(s, g, t);

      // the point of it, out through the keyhole; it feels about, and turns
      const out = ease.out3(span(t, PICK, PICK + 0.12)) * (1 - span(t, OPEN + 0.1, OPEN + 0.14));
      if (out > 0)
        g.over(s.ink, () => {
          const a = key(t, [[PICK, -0.5], [PICK + 0.14, -0.35], [PICK + 0.24, -0.62], [OPEN - 0.1, -0.4], [OPEN, -1.75, 'in']]);
          s.ink.at(own.x, own.y + 0.25, { rot: a }, () => {
            const l = 5.2 * out;
            s.ink.poly([0, -0.62, l * 0.72, -0.5, l, 0, l * 0.72, 0.5, 0, 0.62], 0x9fb0cc, { line: 0x0b0d1c, lineW: 0.3 });
            s.ink.poly([0, 0, l * 0.72, 0, l, 0, l * 0.72, 0.5, 0, 0.62], 0xffffff);
          });
          const glint = Math.sin(PI * span(t, OPEN - 0.12, OPEN + 0.12));
          if (glint > 0) s.ink.star(own.x + Math.cos(a) * 5.2, own.y + 0.25 + Math.sin(a) * 5.2, 3.4 * glint, 0.4 * glint, 4, 0xffffff, { turn: 0.3 });
        });
      if (!g.free) return;

      const go = span(t, OUT, LANDS);
      const off = Math.max(0, t - GOES);
      const from = [own.x, own.y - own.h / 2 + 0.8];
      const x = lerp(from[0], s.perch[0], go) - off * (14 + off * 16);
      g.stand(h, x, lerp(from[1], s.perch[1], go) + hop(go, 1.5), lerp(0.5, 1, ease.io(go)));
      h.state = t < LANDS ? 'AIR' : 'RUN';
      if (off > 0) walk(h, lerp(0, -PI / 2, ease.out(span(off, 0, 0.16))), 2.6);
      h.pose(off > 0 ? {} : act(t, [[OUT, TUCK], [LANDS - 0.12, LONG], [LANDS, DOWN, 'out'], [LANDS + 0.26, EASY]]), off > 0 ? 0 : 1, 60);
      // he looks along the row one way, and up at the light
      h.look(key(t, [[LANDS + 0.05, 0], [LANDS + 0.2, 0.6, 'out'], [GOES - 0.12, 0.6], [GOES, 0]]), key(t, [[LANDS, 0], [LANDS + 0.2, -0.08]]));
      h.onPose = (r) => lay(s.shiv, [0.15, -1, 0.25], [1, 0, 0], r.chest);
      witnesses(g, x, 14, ease.io(span(t, OUT, OUT + 0.3)));
    },
  }),

  shots: [
    // ---------------------------------------------------------------- 1: a place with its lights on
    {
      beats: 3,
      start(s) {
        s.scenery(false).light(STREET);
        dress(s, 'gun');
        s.only(s.hero, s.road.all);
        power(s, 5);
        s.hero.place(-0.12, 1.3, PI);
        walk(s.hero, PI, 1.7);
        s.hero.pose({}, 0).settle(0.4);
      },
      play(s, t) {
        const h = s.hero;
        h.pos.set(-0.12, 0, 1.3 - 1.7 * t);
        walk(h, PI, 1.7);
        h.onPose = (r) => lay(r.gun, [-0.05, -1, 0.3], [0, 0, 1], r.chest);
        // one letter of it is not what it was
        s.road.sign[3].visible = !(t > 0.5 && t < 0.56) && !(t > 0.62 && t < 0.7) && !(t > 1.38 && t < 1.43);
        s.cam.set([0.42, 0.5, 3.9 - 0.25 * t], [0.34, 2.55, -4], 37, 0);
        s.cam.hand = 0.35;
        s.back.fill(0x04050d, { to: 0x10142a });
        rain(s.ink, t);
      },
    },
    // ---------------------------------------------------------------- 2: a coffee. Nobody in there is pleased to see him
    {
      beats: 3,
      start(s) {
        indoors(s, true, '', s.gang);
        s.hero.hand('R', REST, { pole: [-1, -0.5, -0.2], stretch: 1.4 });
        s.hero.settle();
      },
      cues: [[2.05 * B, (s) => s.sfx('clack', 0.5, 0.7)]],
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        const up = key(b, [[0.1, 0], [0.75, 1], [1.5, 1], [2.05, 0]]);
        s.held = b < 2.05;
        s.tip = 0.35 * Math.sin(PI * span(b, 0.7, 1.55));
        const to = REST.map((v, i) => lerp(v, SIP[i], up));
        h.hand('R', b < 2.2 ? to : key(b, [[2.2, REST], [3.1, [-0.36, 0.7, 0.42], 'in']]), { pole: [-1, -0.5, -0.2], stretch: 1.5 });
        h.pose({ ...SIT, lean: 0.1 - 0.05 * up }, 1, 60);
        // he knows how many there are. He looks up at the lamp
        h.look(0, key(b, [[0, 0.16], [0.7, -0.04], [1.5, -0.04], [2.05, 0.1], [2.55, -0.32]]));
        // they get no further off
        s.gang.forEach((m, i) => {
          const near = 0.34 * ease.io(span(b, 0.3 + (i % 3) * 0.6, 1.1 + (i % 3) * 0.6));
          if (i < IN.length - 1) m.z = IN[i][2] + near * (i > 1 ? 1 : 0.5);
          m.phase = i + t * 2;
        });
        lampAt(s, true, 0.02 * Math.sin(t * 1.7));
        bar(s, b / 3);
      },
      after: (s) => cupUp(s, s.held, s.tip),
    },
    // ---------------------------------------------------------------- 3: so he puts it out
    {
      beats: 1,
      start(s) {
        indoors(s, true, '', s.gang);
        s.out = false;
        s.hero.hand('R', [CORD[0], CORD[1] + 0.02, CORD[2]], { space: 'world', pole: [-1, -0.4, 0.2], stretch: 2.2 });
        s.hero.look(0, -0.3);
        s.hero.settle();
      },
      play(s, t) {
        const pull = 0.09 * Math.sin(PI * clamp((t - 0.24) / 0.22, 0, 1));
        if (!s.out && t >= 0.36) {
          s.out = true;
          s.light(UNLIT);
          s.sfx('latch', 0.8, 1.9);
        }
        lampAt(s, !s.out);
        s.lamp.position.y = 5 - pull * 0.25;
        s.hero.hand('R', [CORD[0], CORD[1] + 0.02 - pull, CORD[2]], { space: 'world', pole: [-1, -0.4, 0.2], stretch: 2.2 });
        s.cam.set([0.42, 1.84, 2.3], [-0.12, 2.0, 0.3], 29, -0.03);
      },
    },
    // ---------------------------------------------------------------- 4: and this is all anybody saw
    {
      beats: 3,
      start(s) {
        indoors(s, false, 'gun', s.gang);
        s.fired = 0;
        s.lamp.position.y = 5;
        aim(s, [-0.38, 0.64, 0.14], [-0.3, 0.12, -1]);
        s.hero.settle();
      },
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        // where he is for each: on his stool, with his back to them; up, and turned; and under the big one
        if (b < 0.95) {
          h.look(0, 0.02);
          aim(s, [-0.38, 0.64, 0.14], [-0.3, 0.12, -1]);
        } else if (b < 1.7) {
          h.place(0.2, -0.25, PI - 0.9, 0).pose({ legL: 0.5, kneeL: 0.5, legR: -0.5, kneeR: 0.4, splay: 0.24, lean: 0.18 }, 1, 300).look(0.1, 0);
          aim(s, [-0.16, 0.36, 0.52], [0, 0.02, 1]);
        } else if (b < 2.65) {
          h.place(-0.2, -0.35, PI - 0.25, 0).pose({ legL: 0.9, kneeL: 1.1, legR: -0.6, kneeR: 0.7, splay: 0.3, lean: -0.12 }, 1, 300).look(0, -0.4);
          aim(s, [-0.2, 0.62, 0.5], [0.05, 0.75, 0.7]);
          if (s.fired === 2) Object.assign(s.gang[2], { x: 0.12, z: -1.75, y: 0.05, pitch: 0.24 });
        } else {
          h.place(0, 0, 0, LOW).pose(SIT, 1, 300).look(0, 0.05).hand('R', REST, { pole: [-1, -0.5, -0.2], stretch: 1.4 });
          h.onPose = null;
          h.rig.gun.visible = false;
        }
        if (s.fired < SHOTS.length && b >= SHOTS[s.fired][0]) {
          const [, hit] = SHOTS[s.fired];
          s.shotAt = t;
          s.fresh = [s.fired++, hit];
        }
        const since = s.fired ? t - s.shotAt : 9;
        s.bang.power = 15 * Math.exp(-since * 9);
        s.gang.forEach((m, i) => (m.phase = i + t * 2));
        bar(s, 1);
      },
      after(s) {
        if (!s.fresh) return;
        const [n, hit] = s.fresh;
        s.fresh = null;
        // from the end of the gun, once he is holding it where he is holding it
        const p = s.hero.point('foreR', FIST);
        const dir = [[-0.2, 0.1, -1], [-0.82, 0.05, -0.62], [0.12, 0.72, -0.7]][n];
        const [x, y, z] = [p.x + dir[0] * 0.5, p.y + dir[1] * 0.5, p.z + dir[2] * 0.5];
        s.bang.from.set(x, y + 0.2, z + 1.1);
        s.bang.at.set(x + dir[0] * 2, 1.3, z - 2);
        s.sfx('shot', 1, 0.42).sfx('boom', 0.9, 1.3).hit('impact', 0.7, 1.2).cam.shake(0.35);
        for (let i = 0; i < 7; i++) s.fx.bolt(x, y, z, x + dir[0] * 4 + (s.rnd() - 0.5) * 1.6, y + dir[1] * 4 + (s.rnd() - 0.5) * 1.2, z + dir[2] * 4, 0, 0xffc978, 0.13);
        for (let i = 0; i < 10; i++) s.fx.puff(x + dir[0] * i * 0.05, y + dir[1] * i * 0.05, z + dir[2] * i * 0.05, i % 3 ? 0xffb060 : 0xfff0c0, dir[0] * i, dir[1] * i, dir[2] * i, 0.12, 0, 0.42 - i * 0.025);
        for (const i of hit) {
          const m = s.gang[i];
          m.toss(dir[0] * 5 + (m.x - x) * 1.6, 3.4 + s.rnd() * 2, -5 - s.rnd() * 3, { grav: 15, land: 'on', spin: [-4 - s.rnd() * 3, 0, (s.rnd() - 0.5) * 5] });
          m.flash = 0; // (it would turn white, and there is light enough)
        }
      },
    },
    // ---------------------------------------------------------------- 5: where were we
    {
      beats: 3,
      start(s) {
        indoors(s, true, '', s.gang[IN.length - 1]);
        s.sfx('latch', 0.8, 1.9);
        s.hero.hand('R', [CORD[0], CORD[1], CORD[2]], { space: 'world', pole: [-1, -0.4, 0.2], stretch: 2.2 });
        s.hero.settle();
        for (let i = 0; i < 16; i++) s.fx.dust(-1.6 + s.rnd() * 3.2, 0.9 + s.rnd() * 1.4, -1 - s.rnd() * 2.4, 1, 0.3, 0.25, 0.7, 1.6);
      },
      cues: [[2.35 * B, (s) => s.sfx('clack', 0.4, 1.6)]],
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        const last = s.gang[IN.length - 1];
        s.held = b > 0.85;
        s.tip = 0.45 * Math.sin(PI * span(b, 1.3, 2.3));
        const up = ease.io(span(b, 0.9, 1.4));
        if (b < 0.3) h.hand('R', [CORD[0], CORD[1], CORD[2]], { space: 'world', pole: [-1, -0.4, 0.2], stretch: 2.2 });
        else h.hand('R', b < 0.85 ? key(b, [[0.3, [-0.36, 0.95, 0.42]], [0.85, REST]]) : REST.map((v, i) => lerp(v, SIP[i], up)), { pole: [-1, -0.5, -0.2], stretch: 1.6 });
        h.pose({ ...SIT, lean: 0.1 - 0.05 * up }, 1, 60);
        // there is one left. It has thought better of it
        h.look(key(b, [[1.75, 0], [2.05, 0.62, 'out']]), key(b, [[0, -0.1], [0.5, 0.14], [1.3, -0.04], [1.75, -0.04], [2.05, 0.16]]));
        const gone = ease.in(span(b, 2.35, 2.9));
        Object.assign(last, { x: IN[9][1] + 0.012 * Math.sin(t * 70) * (b < 2.35 ? 1 : 0), y: TOP - gone * 0.55, z: IN[9][2] + gone * 0.3, yaw: key(b, [[0.5, -0.6], [0.8, 0.05, 'out']]), sy: 1 - 0.2 * span(b, 1.9, 2.1) });
        lampAt(s, true, 0.16 * Math.sin(t * 4.2 + 0.4) * Math.exp(-t * 0.8));
        bar(s, 1 - b / 6);
      },
      after: (s) => cupUp(s, s.held, s.tip),
    },
    // ---------------------------------------------------------------- 6: and it was not raining on him in particular
    {
      beats: 2,
      start(s) {
        s.scenery(false).light(STREET);
        dress(s);
        s.only(s.hero, s.road.all);
        power(s, 5);
        s.hero.place(0.1, -2.6, 0);
        walk(s.hero, 0, 1.7);
        s.hero.pose({}, 0).settle(0.4);
      },
      cues: [[0.75 * B, (s) => s.sfx('zap', 0.3, 0.5)], [1.15 * B, (s) => s.sfx('zap', 0.25, 0.4)]],
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        h.pos.set(0.1, 0, -2.6 + 1.7 * t);
        walk(h, 0, 1.7);
        h.look(0, 0.06);
        // behind him it goes out, a letter at a time, and then the rest. He does not turn round
        power(s, b < 0.7 ? 5 : b < 0.8 ? 4 : b < 0.9 ? 3 : b < 1 ? 2 : b < 1.1 ? 1 : 0, b < 1.35);
        s.cam.set([0.5, 0.52, 3.2 + 0.1 * t], [0.42, 2.2, -4], 36, 0);
        s.cam.hand = 0.35;
        s.back.fill(0x04050d, { to: 0x10142a });
        rain(s.ink, t + 3);
      },
    },
  ],

  end: closing({
    len: LAST,
    home: HOME,
    lock: SHUT,
    quiet: true,
    start(s, g) {
      dress(s);
      s.hero.place(0, 0, 0.6, 400);
      g.stand(s.hero, -11, s.perch[1], 1);
      walk(s.hero, PI / 2, 2.6);
      s.hero.pose({}, 0).settle(0.3);
    },
    cues: [[HOME, (s) => s.sfx('land', 0.4, 1.3)]],
    play(s, t, dt, g) {
      const h = s.hero;
      const own = g.cell('shank');
      g.zoom = WIDE;
      g.y = HIGH;
      const leap = span(t, 0.24, HOME);
      const x = t < 0.24 ? lerp(-13, -4, t / 0.24) : lerp(-4, own.x, leap);
      g.stand(h, x, lerp(s.perch[1], own.y - own.h / 2 + 0.8, ease.io(leap)) + hop(leap, 2), lerp(1, 0.5, ease.io(leap)));
      h.state = leap > 0 ? 'AIR' : 'RUN';
      walk(h, lerp(PI / 2, 0.2, leap), leap > 0 ? 0 : 2.6);
      h.pose(leap > 0 ? act(leap, [[0, LONG], [0.4, TUCK]]) : {}, leap > 0 ? 1 : 0, 60);
      // they have all seen him; and here comes the light, and nobody has seen a thing
      witnesses(g, t < HOME ? x : own.x, own.y, 1 - ease.io(span(t, SHUT + 0.28, SHUT + 0.62)));
      g.turn('shank', key(t, [[HOME, 0], [HOME + 0.14, 0.5, 'out'], [SHUT - 0.05, 0.5], [SHUT + 0.15, 0]]), key(t, [[HOME, 0], [HOME + 0.14, 0.2, 'out'], [SHUT, 0.2], [SHUT + 0.2, 0]]));
      searchlight(s, g, t - LAST);
      ask(s, 36, Math.min(t - 0.66, 2.02 - t));
    },
  }),

  score(m) {
    // a bass, some brushes and somebody's fingers, in E minor. It is in no hurry, and it stops when the lamp does
    const grid = 0;
    const [road, bar, chain, dark, lamp, away, home] = [1, 2, 3, 4, 5, 6, 7].map((i) => m.shot(i));
    const end = home + 4;
    const bass = (at, line, vol = 0.95) => m.seq('pick', at, line, { step: 1, vol, gate: 0.82 });
    bass(grid, 'E2 G2 A2 Bb2 B2');
    bass(road, 'E2 D2 B1');
    bass(bar, 'E2 G2 A2');
    bass(lamp, 'E2 G2 A2');
    bass(away, 'Bb2 B2');
    bass(home, 'E2 D2 C2 B1');
    // the notes it trips over on the way to the next
    for (const [at, n] of [[grid + 1.67, 'F#2'], [grid + 4.67, 'D2'], [road + 2.67, 'D2'], [bar + 1.67, 'G#2'], [lamp + 2.67, 'A2'], [away + 1.67, 'D2'], [home + 3.67, 'D2']]) m.note('pick', at, n, 0.28, 0.55);
    for (let b = 0; b < end; b++) {
      if (b >= chain && b < lamp) continue;
      m.hit('brush', b, 0.5);
      m.hit('brush', b + 0.67, 0.28);
      if (b % 2) m.hit('snap', b, 0.85);
      m.hit('ride', b, 0.3);
    }
    // a guitar, across the road
    m.seq('twang', road, 'E3 - . G3 - A3 | Bb3 - A3', { step: 1 / 3, vol: 0.62 });
    m.note('twang', bar, 'E3', 2.4, 0.4);
    m.seq('twang', away, 'E4 - D4 | B3 - A3', { step: 1 / 3, vol: 0.6 });
    m.note('twang', home, 'E3+B3', 3, 0.42);
    m.note('organ', bar, 'E3+G3+D4', 2.9, 0.28);
    m.note('organ', lamp, 'E3+G3+D4', 2.8, 0.24);
    // the dark: your own heart
    for (const b of [0, 0.75, 1.5, 2.25, 2.7]) m.hit('thump', dark + b, 0.7);
    m.note('sub', dark, 'E1', 2.9, 0.5);
    m.air(road, 3, 1500, 0.5);
    m.air(bar, 7, 700, 0.18);
    m.air(lamp, 3, 700, 0.18);
    m.air(away, 2, 1500, 0.5);
  },
};
