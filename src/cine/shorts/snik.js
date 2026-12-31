// Snik & Tusk's short. "HOW HIGH WILL THEY GO?", says the first frame: two on one end of a seesaw, and a
// giant about to land on the other. A counter goes up with them, stops at thirty thousand feet, and comes
// all the way down again. Then it is the giant's turn, and he goes higher. One of the two would like to
// get off now. The other wants to go again; and as the film plays in a loop, he always gets it.
//
// In order: the seesaw, and who sits where on it; Tusk's face when he is happy; the sky; and the
// film, shot by shot. How the pair of them act is their wide film's (../films/snik.js: act).

import * as THREE from 'three';
import { P, GEO, ell, merge } from '../../geo.js';
import { ink } from '../../gfx.js';
import { SKINS } from '../../skins.js';
import { act, onHead, FEET } from '../films/snik.js';
import { key, span, ease, lerp, arc, wob, clamp, mulberry32, PI, TAU } from '../kit.js';
import { sunAt, mood } from '../looks.js';
import { roster } from '../roster.js';
import { commas, shout } from '../type.js';

const BPM = 140;
const B = 60 / BPM; // a beat (s)
const EAST = PI / 2;
const RED = 0xe0402a;
const CREAM = 0xfff0d0;
const NAVY = 0x14284a;
const GOLD = 0xffc23a;
const TOP = 30000; // how high they go (feet)

// ------------------------------------------------------------------ the seesaw

const HALF = 4; // half its length (m); it lies along x, with Snik and Tusk's end at -x
const PIVOT = 1.42; // how high its middle is
const TILT = 0.33; // how far it tips (radians)
const US = -3.05; // where along it Tusk stands, and
const HIM = 2.9; // where the giant sits
const SEAT = 1.92; // how high his seat is above his feet

/** The place `d` metres along the plank, on top of it: [x, y]. k: 1 with our end down, -1 with his. */
export const along = (d, k) => [d * Math.cos(TILT * k) - 0.1 * Math.sin(TILT * k), PIVOT + d * Math.sin(TILT * k) + 0.1 * Math.cos(TILT * k)];

function seesaw(s) {
  const board = [];
  for (let i = 0; i < 9; i++) board.push(P(GEO.box, i % 2 ? CREAM : RED, (i - 4) * ((HALF * 2) / 9), 0, 0, (HALF * 2) / 9, 0.2, 1.7, { shade: [0.75, 1] }));
  const plank = s.prop(board, { ink: false });
  const log = s.prop(
    [
      P(GEO.cyl12, 0x9a6a3c, 0, 0.66, 0, 1.32, 2.1, 1.32, { shade: [0.7, 1.05] }, PI / 2),
      ...[1, -1].flatMap((q) => [P(GEO.cyl12, 0xe8c48a, 0, 0.66, q * 1.06, 1.1, 0.04, 1.1, null, PI / 2), P(GEO.cyl12, 0xc08a50, 0, 0.66, q * 1.08, 0.6, 0.04, 0.6, null, PI / 2)]),
    ],
    { ink: false },
  );
  return { plank, all: [plank, log] };
}

/** The plank tipped `k`, and whoever is sitting on the giant's end of it if `on`. */
function tip(s, k, on = true) {
  s.saw.plank.position.set(0, PIVOT, 0);
  s.saw.plank.rotation.z = TILT * k;
  if (on) sit(s, ...along(HIM, k), TILT * k);
}
/** The giant with his seat at (x, y), facing us, leaning `pitch` forward. */
export function sit(s, x, y, pitch, o = {}) {
  Object.assign(s.giant, { x: x + Math.sin(pitch) * SEAT, y: y - Math.cos(pitch) * SEAT, z: 0, yaw: -PI / 2, pitch, roll: 0, legL: -1.45, legR: -1.45, armL: -0.35, armR: -0.35, lean: 0.1, ...o });
}
/** Snik and Tusk stood on their end of it, looking off it. */
function board(s, k) {
  const a = TILT * k;
  s.hero.pos.set(...along(US, k), 0);
  Object.assign(s.pair.tusk, { pitch: a, rise: -0.03, roll: 0, hooves: FEET.map((z) => [z, -z * Math.tan(a)]) });
}

// ------------------------------------------------------------------ Tusk, happy

/** A face for Tusk that the game has no use for. Returns set(eyes, grin, t): 'joy' (shut tight) or 'shine' (big and round), and 0..1 of a grin with his tongue out. */
function mug(a) {
  const { pm } = a;
  const { hog } = a.rig;
  const ink = 0x120a06;
  const { hog: hide } = { ...a.ch.look, ...(SKINS.snik.find((k) => k.id === pm.skin) || {}).look };
  const both = (fn) => pm.mesh([1, -1].flatMap(fn));
  const eyes = {
    joy: both((q) => [-1, 1].map((i) => P(GEO.box, ink, q * 0.105 + i * 0.027, 0.01, 0.012, 0.075, 0.026, 0.03, null, 0, 0, -i * 0.72))),
    shine: both((q) => [
      P(GEO.cyl, ink, q * 0.105, 0.03, 0, 0.17, 0.024, 0.2, null, PI / 2),
      P(GEO.cyl, 0xfff4dc, q * 0.105, 0.03, 0.006, 0.146, 0.024, 0.174, { glow: 0.4 }, PI / 2),
      P(GEO.cyl, ink, q * 0.1, 0.034, 0.014, 0.112, 0.02, 0.136, null, PI / 2),
      P(GEO.box, 0xffffff, q * 0.1 + 0.022, 0.066, 0.026, 0.04, 0.046, 0.01, { glow: 1 }),
      P(GEO.box, 0xffffff, q * 0.1 - 0.024, 0.008, 0.026, 0.02, 0.024, 0.01, { glow: 1 }),
    ]),
  };
  const lids = new THREE.Group();
  lids.position.set(0, 0.128, 0.3);
  lids.rotation.x = -1.2;
  lids.add(...Object.values(eyes));
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.17, 0.4);
  mouth.add(
    pm.mesh([
      P(GEO.cyl, 0x5a1218, 0, -0.045, 0.03, 0.2, 0.06, 0.15, null, PI / 2 + 0.25),
      P(GEO.box, hide, 0, -0.13, -0.01, 0.2, 0.04, 0.16, null, 0.3),
    ]),
  );
  const tongue = new THREE.Group();
  tongue.position.set(0.02, -0.08, 0.05);
  const tipOf = new THREE.Group();
  tipOf.position.set(0, -0.1, 0.02);
  tongue.add(pm.mesh([P(GEO.box, 0xf07a80, 0, -0.05, 0.01, 0.1, 0.13, 0.03)]), tipOf);
  tipOf.add(pm.mesh([P(GEO.cyl, 0xf58a8e, 0, -0.045, 0.01, 0.1, 0.03, 0.13, null, PI / 2)]));
  mouth.add(tongue);
  hog.head.add(lids, mouth);
  return (id, grin = 0, flap = 0, up = 0) => {
    lids.rotation.x = -1.2 + up;
    for (const k in eyes) eyes[k].visible = k === id;
    mouth.visible = grin > 0.02;
    mouth.scale.set(0.6 + 0.4 * grin, Math.max(0.05, grin), 1);
    tongue.rotation.set(-0.35 - flap, 0, 0.15);
    tipOf.rotation.x = -0.2 - flap * 0.8;
  };
}

/** The two of them as their wide film has them (act), and besides: `mug(...)`, the face above, and `wide`, how far apart Tusk's legs are. */
function duo(a) {
  const m = act(a);
  const { onPose } = a;
  a.onPose = (r, dt) => {
    onPose(r, dt);
    r.hog.legs.forEach((l, i) => (l.upper.rotation.z = (i % 2 ? -1 : 1) * m.wide));
  };
  return Object.assign(m, { mug: mug(a), wide: 0 });
}

// ------------------------------------------------------------------ Snik, hanging on

const LEFT_EAR = [0.225, 0.25, -0.05]; // on Tusk's head
/** The end of Tusk's tail. */
function onTail(a) {
  const { tail } = a.rig.hog;
  tail.updateWorldMatrix(true, false);
  return tail.localToWorld(new THREE.Vector3(0, -0.25, -0.085));
}
/** A place that is worked out when it is asked for, which is after Tusk has been posed: for a hand on some part of him, and for whoever is on the end of it. */
const live = (at) => {
  let p = null;
  return { isVector3: true, get x() { return (p = at()).x; }, get y() { return p.y; }, get z() { return p.z; }, get 0() { return (p = at()).x; }, get 1() { return p.y; }, get 2() { return p.z; } };
};
/**
 * Snik out of the saddle, with his left hand on `grip()` and the rest of him on the end of it: hanging
 * from it (ang 0), or floating straight up from it (PI). He faces heading `face`, leaning `lean` back.
 */
function dangle(s, grip, ang, { face = 0, lean = 0, far = 0.72, ...o } = {}) {
  const rot = [lean, face - s.hero.yaw, ang];
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
  const off = new THREE.Vector3(-0.2, -far, 0).applyQuaternion(q).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.hero.yaw);
  return { fly: { at: live(() => grip().add(off)), rot }, L: live(grip), poleL: [1, 0, -0.2], R: [-0.62, 0.62, 0.15], aim: [-0.5, 0.9, 0.2], legs: [0.3, 0.6, 0.4], ...o };
}

// ------------------------------------------------------------------ the sky

/** A heap of cloud `w` wide and `h` high. */
function cloud(seed, w, h, n = 11) {
  const rnd = mulberry32(seed);
  const p = [];
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    const r = h * (0.3 + 0.28 * rnd()) * (1.15 - 0.6 * u * u);
    p.push(ell(0xffffff, (u * w) / 2, r * 0.4 + rnd() * h * 0.6 * (1 - u * u), (rnd() - 0.5) * w * 0.4, r * 1.05, r * 0.85, r * 1.05, { shade: [0.86, 1.05], glow: 0.22 }));
  }
  return merge(p, { cell: 0.6 });
}

const DAY = mood('dunes', {
  sun: { dir: sunAt(52, -2.2), color: 0xfff0d8, intensity: 3.8 },
  hemi: { sky: 0xd0e4ff, ground: 0xd8b890, intensity: 2.1 },
  sky: { top: 0x1f7fdc, mid: 0x6cc0f4 },
  fog: { color: 0xd2ecfa, sun: 0xfff0d0, density: 0.0018 },
  clouds: { cover: 0.42, soft: 0.14, lit: 0xffffff, shade: 0xb4d0ea, glow: 0, shadow: 0, bright: 1.2, scale: 0.14 },
  grade: { saturation: 1.06, contrast: 1.04, tint: [1, 1, 1], vignette: 0.14 },
  bloom: { strength: 0.25, threshold: 1.1 },
});

/** And over the clouds, where the light is softer. */
const HIGH = mood(DAY, {
  sun: { dir: sunAt(34, 0.9), color: 0xffe8c4, intensity: 3.4 },
  hemi: { sky: 0xd8e6ff, ground: 0xe8d8e4, intensity: 2.2 },
  sky: { top: 0x1f7fdc, mid: 0x7cccf8 },
  fog: { color: 0xffdcb6, sun: 0xfff0d0, density: 0.003 },
  clouds: { cover: 0.24, scale: 0.1 },
});

/** Space, for s.back: stars, the moon, and the top of the world a long way down. */
function space(L, t) {
  L.fill(0x05061c, { to: 0x16205c });
  const rnd = mulberry32(6);
  for (let i = 0; i < 90; i++) L.star((rnd() * 2 - 1) * 30, (rnd() * 2 - 1) * 52, 0.25 + rnd() ** 3 * 0.9, 0.1, 4, 0xdfe8ff, { alpha: 0.5 + 0.4 * wob(t, 1.5, i) });
  L.circle(-17, 13, 7.5, 0xe8e6da, { to: 0xb4b2b8 });
  for (const [x, y, q] of [[-19.5, 15.5, 1.7], [-14.5, 11, 1.2], [-18, 9.5, 0.9], [-14.2, 16.4, 0.8]]) L.circle(x, y, q, 0xa3a1aa);
  for (let i = 8; i > 0; i--) L.circle(4, -122, 88 + i * i * 0.13, 0x5ab4ff, { alpha: 0.09 });
  L.circle(4, -122, 88, 0x3fa4f0, { to: 0x0e4fae });
  for (const [x, y, w] of [[-13, -39.5, 8], [9, -38, 11], [21, -43, 6], [-3, -45, 9]]) for (let i = 0; i < 4; i++) L.circle(x + (i - 1.5) * w * 0.3, y + (i % 2) * 0.7, w * 0.17, 0xffffff, { alpha: 0.75 });
}

// ------------------------------------------------------------------ words

/** How high they are, across the top. `since`: seconds since it was last struck. */
function feet(s, n, since = 9, y = 34.5, gold = false) {
  shout(s.ink, `${commas(n)} FT`, 0, y, 7.6, gold ? 0xfff3c0 : 0xffffff, gold ? GOLD : 0xbfe4ff, since, 0.03, NAVY);
}

// ------------------------------------------------------------------ everybody else

/** Where the crowd sits, round the seesaw. */
const CROWD = [[-1.2, -5.2], [1.4, -6], [3.6, -5], [6, -5.6], [7.6, -3.4], [8.6, -0.8], [7.8, 2], [5.6, 4.2], [2.8, 4.9], [0, 5.6], [-3.4, -4.6], [-6.4, -4.4], [-8.4, -2], [-8.6, 1.6], [-6, 4.4], [-2.8, 5]];
/** All of them looking at a place in the air, `hop` (0..1) of the way off the ground. */
function watch(s, x, y, z = 0, hop = 0) {
  s.crowd.forEach((m, i) => {
    const [mx, mz] = CROWD[i];
    m.x = mx;
    m.z = mz;
    m.y = hop * (0.6 + 0.12 * ((i * 7) % 5));
    m.face(x, z);
    m.pitch = clamp(-Math.atan2(y - 1, Math.hypot(x - mx, z - mz)), -1, 0.1);
  });
}

/** A cut: the pair of them with nothing acted yet, and whoever else is in the shot. */
function cut(s, x, y, z, yaw, ...cast) {
  const high = cast.includes(s.sea); // up there the land is out of sight
  s.scenery(!high).sky(true).light(high ? HIGH : DAY);
  Object.assign(s.pair.rest(), { eyes: 'none', wide: 0 });
  s.only(s.hero, ...cast);
  s.hero.auto = false;
  s.hero.place(x, z, yaw, y).settle(0.2);
}
const OUT = -EAST; // the way they face on the plank
const THERE = 2.3 * B; // when the counter stops (shot 2)

export default {
  id: 'snik',
  name: 'SNIK\n& TUSK',
  line: 'DO IT AGAIN!', // (the grid at the end does not say it: it is for the title of the video)
  tall: true,
  bpm: BPM,
  set: { stage: 'dunes', seed: 3, look: DAY, near: 1.5 },

  build(s) {
    s.pair = duo(s.hero);
    s.saw = seesaw(s);
    s.giant = s.boss('dunewarden');
    const eye = (q) => [
      P(GEO.cyl12, 0x140a0a, q * 0.36, 2.56, 1.08, 0.74, 0.08, 0.84, null, PI / 2),
      P(GEO.cyl12, 0xffffff, q * 0.36, 2.56, 1.1, 0.62, 0.08, 0.72, { glow: 0.15 }, PI / 2),
      P(GEO.cyl12, 0x140a0a, q * 0.3, 2.56, 1.12, 0.17, 0.08, 0.2, null, PI / 2),
    ];
    s.goggle = s.prop([...eye(1), ...eye(-1), P(GEO.cyl12, 0x2a0d10, 0, 1.9, 0.92, 0.4, 0.1, 0.46, null, PI / 2)], { ink: false });
    s.giant.rig.torso.add(s.goggle);
    const thin = ink({ key: 'seesaw', width: 0.7 }); // the line round him is made for the wide lens of play
    s.giant.rig.group.traverse((o) => {
      if (o.userData.ink) o.material = thin;
    });
    // the shadow of the two of them from straight above: a boar with his legs out, and a pair of ears
    const half = [[0.06, 1.34], [0.14, 1.28], [0.36, 1.2], [0.3, 1], [0.2, 0.96], [0.26, 0.74], [0.68, 0.96], [0.78, 0.8], [0.4, 0.46], [0.42, 0.14], [1.02, 0], [0.42, -0.14], [0.4, -0.42], [0.76, -0.74], [0.66, -0.9], [0.3, -0.72], [0.16, -0.94], [0.04, -0.98], [0.03, -1.25]];
    const outline = new THREE.Shape([...half, ...half.map(([x, y]) => [-x, y]).reverse()].map((q) => new THREE.Vector2(...q)));
    const dark = new THREE.MeshBasicMaterial({ color: 0x2a1410, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    s.shade = s.prop(new THREE.ShapeGeometry(outline).rotateX(PI / 2), { mat: dark });
    s.shade.position.set(US, 0.13, 0);
    s.saw.plank.add(s.shade);
    // and his, from underneath
    s.gloom = s.prop(new THREE.CircleGeometry(1, 40).rotateX(-PI / 2), { mat: dark });
    s.shade.castShadow = s.shade.receiveShadow = s.gloom.castShadow = s.gloom.receiveShadow = false;
    s.crowd = CROWD.map((_, i) => s.mob(i % 5 === 3 ? 'bloat' : 'grub', { scale: 0.8 + ((i * 7) % 4) * 0.1 }));
    s.ground0 = [...s.saw.all, s.giant, s.goggle, ...s.crowd];
    // the clouds: three heaps, each used many times
    const heaps = [cloud(1, 14, 6), cloud(2, 18, 5), cloud(3, 10, 7)].map((p) => s.prop(p, { ink: false }));
    for (const h of heaps) h.castShadow = h.receiveShadow = false;
    const many = (list) => {
      const g = new THREE.Group();
      for (const [n, x, y, z, k, yaw] of list) {
        const m = new THREE.Mesh(heaps[n].geometry, heaps[n].material);
        m.position.set(x, y, z);
        m.scale.setScalar(k);
        m.rotation.y = yaw;
        m.frustumCulled = false;
        g.add(m);
      }
      return s.prop(g);
    };
    const rnd = mulberry32(8);
    // the top of the cloud, as a floor to the sky
    s.sea = many(Array.from({ length: 60 }, (_, i) => {
      const a = i * 2.4;
      const r = 5 + 9.5 * Math.sqrt(i) * 1.1;
      return [i % 3, US + Math.sin(a) * r, 38 + rnd() * 2 + r * 0.03, Math.cos(a) * r, 0.8 + rnd() * 0.7, rnd() * 6];
    }));
    s.towers = many([[2, -13, 41, -16, 1.5, 0.4], [0, 8, 42, -20, 1.5, 1.4], [2, 9, 40, -9, 0.9, 3], [1, -26, 42, -40, 2.6, 2], [2, 16, 42, -46, 3, 5]]);
    s.bits = many(Array.from({ length: 12 }, (_, i) => [i % 3, 0, 0, 0, 1, i])); // what comes up with them when they burst out of it
    // and a few to pass on the way
    s.wisps = many([[0, 5, 13, 9, 0.6, 1], [1, -13, 18, 8, 0.6, 2], [2, 4, 25, 9, 0.6, 3], [0, -12, 30, 9, 0.7, 4], [1, 5, 36, 6, 0.8, 5]]);
  },

  shots: [
    // ---- 0: a seesaw. One end of it is down, and has a goblin and a boar on it. Here comes the other half.
    {
      beats: 3,
      start(s) {
        cut(s, US, 0, 0, OUT, ...s.ground0);
        s.sunFrom(48, -EAST + 0.75);
        sit(s, 0, 9, 0, { armL: -2.7, armR: -2.3, legL: -0.8, legR: -1.2 });
        s.giant.settle();
      },
      cues: [[2 * B, (s) => {
        s.hold(0.07).cam.shake(1);
        s.sfx('slam', 1, 0.6).sfx('pad', 1, 0.8).hit('impact', 0.9);
        s.fx.dust(HIM, 0.2, 0, 24, 7, 3, 1.4, 0.9);
      }]],
      play(s, t) {
        const p = s.pair;
        const hit = 2 * B;
        const u = span(t, 0, hit);
        const T = t - hit;
        const k = T < 0 ? 1 : lerp(1, -1, ease.back(span(T, 0, 0.16)));
        tip(s, k, T >= 0);
        if (T < 0) {
          const [x, y] = along(HIM, 1);
          sit(s, x, y + 1.8 * (1 - 0.2 * u - 0.8 * u * u), 0.1 * wob(t, 2), { armL: -2.5 + 0.4 * wob(t, 4), armR: -2.5 + 0.4 * wob(t, 4, 2), legL: -1 + 0.4 * wob(t, 3), legR: -1 + 0.4 * wob(t, 3, 4) });
          board(s, 1);
          // he cannot wait: on tiptoe, one forefoot and then the other
          const paw = (q) => 0.16 * Math.max(0, Math.sin((t / B) * TAU + q));
          Object.assign(p.tusk, { nod: -0.12 + 0.06 * wob(t, 2), turn: 0.12, roll: 0.05 * Math.sin((t / B) * TAU), tail: 1.4 + wob(t, 4) });
          p.tusk.hooves = p.tusk.hooves.map(([z, h], i) => [z, h + (i < 2 ? paw(i * PI) : 0)]);
          // Snik would rather leave; then he looks up; then he would rather not have
          const back = ease.io(span(t, 0.3 * B, 0.7 * B)) - ease.io(span(t, 1.1 * B, 1.4 * B));
          const down = ease.io(span(t, 1.1 * B, 1.5 * B));
          p.snik = {
            up: 0.06 * Math.abs(Math.sin((t / B) * TAU)) * (1 - down), lean: 0.1 + 0.5 * down, hunch: 0.3 * down, twist: 0.35 + 0.6 * back,
            look: [0.35 + 0.7 * back, -0.25 - 0.5 * back - 0.3 * down, 0.08 * wob(t, 5)], jaw: 1, L: [0.2, 0.1, 0.4],
            R: [-0.44, lerp(0.75, 0.2, down) + 0.2 * wob(t, 4), 0.3], aim: [-0.4, 1, 0.2],
          };
          p.face = 'fright';
        } else {
          s.hero.pos.set(US - 3 * T, along(US, -1)[1] + 34 * T, 3 * T);
          p.tusk = { pitch: -0.5, rise: 0, roll: 0, nod: -0.2, tail: 2, u0: -0.4, u1: -0.4, u2: 0.3, u3: 0.3, f0: 0.3, f1: 0.3, f2: 0.2, f3: 0.2 };
        }
        p.mug('shine', 1, 0.1 * wob(t, 3), 0.55);
        watch(s, T < 0 ? HIM : US, T < 0 ? 6 : 3 + 40 * T);
        const up = ease.io(span(T, 0.02, 0.4));
        s.cam.set([US - 3.8, 2, 1.7], [-0.35, 3.25 + 1.9 * up, 0.05], 61);
        s.cam.hand = 0.8;
        if (T < 0) {
          shout(s.ink, 'HOW HIGH', 0, 37.2, 8, 0xfff3c0, GOLD, 9, 0.03, NAVY);
          shout(s.ink, 'WILL THEY GO?', 0, 28.9, 5.1, 0xffffff, 0xbfe4ff, 9, 0.03, NAVY);
        } else feet(s, 2600 * span(T, 0, B) ** 1.5, T);
      },
    },

    // ---- 1: up
    {
      beats: 3,
      start(s) {
        cut(s, US, 6, 0, 0, ...s.ground0, s.wisps);
        s.sunFrom(50, PI + 0.6);
        s.sfx('dashjump', 0.8, 0.7);
      },
      play(s, t) {
        const p = s.pair;
        const u = span(t, 0, 3 * B);
        const y = 7 + 36 * (1.5 * u - 0.5 * u * u);
        s.hero.pos.set(US + 2.4 * u, y, 0);
        tip(s, -1);
        watch(s, US, 30);
        p.tusk = { pitch: -1.45, rise: 0, roll: 0.12 * wob(t, 1.2), nod: 0.3, tail: 1.9 + 0.12 * wob(t, 3), u0: 1.9, u1: 1.7, u2: -0.8, u3: -0.9, f0: 0.3, f1: 0.5, f2: 0.3, f3: 0.3 };
        p.snik = dangle(s, () => onTail(s.hero), 0.2 * wob(t, 2.2), { face: PI, lean: -0.35, far: 0.78, jaw: 1, look: [0, -0.4, 0.1 * wob(t, 6)], legs: [-0.1, 0.4, 0.3 + 0.1 * wob(t, 5)] });
        p.face = 'fright';
        p.mug('shine', 1, 0.5 + 0.3 * wob(t, 6));
        s.speed = 0.8;
        const x = s.hero.pos.x;
        s.cam.set([x + 0.5, y + 2.9, -3.7], [x + 0.1, y + lerp(0.3, -1.1, u) - 5 * span(u, 0.85, 1), 0], 44, 0.06 * wob(t, 0.8));
        s.cam.hand = 2;
        feet(s, lerp(2600, 26000, u));
        s.ink.fill(0xffffff, { alpha: span(t, 3 * B - 0.13, 3 * B) });
      },
    },

    // ---- 2: the top of it. He likes it here.
    {
      beats: 3.5,
      start(s) {
        cut(s, US, 46, 0, 0.4, s.sea, s.towers, s.bits);
        s.sfx('poof', 1, 0.8);
      },
      cues: [[THERE, (s) => s.sfx('levelup', 0.5, 1.2)]],
      play(s, t) {
        const p = s.pair;
        const rise = ease.out3(span(t, 0, 1.0));
        const y = 46 + 5.2 * rise + 0.12 * wob(t, 0.4);
        s.hero.pos.set(US, y, 0);
        const paddle = (q) => 0.55 * Math.sin((t / (1.5 * B)) * PI + q);
        p.tusk = { pitch: lerp(-1.1, -0.2, rise) + 0.06 * wob(t, 0.4), rise: 0, roll: 0.22 * Math.sin((t / (3 * B)) * PI), nod: 0.16, tail: 1.6, u0: 0.7 + paddle(0), u1: 0.7 + paddle(PI), u2: -0.4 + paddle(PI), u3: -0.4 + paddle(0), f0: 0.8, f1: 0.8, f2: 0.7, f3: 0.7 };
        s.bits.children.forEach((m, i) => {
          const T = Math.max(0, t - 0.16);
          const a = i * 2.4;
          m.position.set(US + 0.2 + Math.cos(a) * (0.5 + 2.6 * T), 49 + (3 + (i % 4) * 1.1) * T - 3.4 * T * T, Math.sin(a) * (0.5 + 2.2 * T));
          m.scale.setScalar((0.05 + 0.02 * (i % 3)) * (1 - ease.in(span(T, 0.3, 1.5))) + 1e-4);
        });
        const calm = ease.io(span(t, 2.6 * B, 3.2 * B));
        p.snik = dangle(s, () => onHead(s.hero, LEFT_EAR), lerp(0.2, PI, ease.back(span(t, 0.2, 1.0))) + 0.1 * wob(t, 0.5), { face: 0.1, R: [-0.62, lerp(0.75, 0.45, calm), 0.15], jaw: 1 - calm, look: [0, 0, 0.1 * wob(t, 0.5)] });
        p.face = calm < 0.5 ? 'fright' : 'soft';
        p.tusk.turn = -0.12;
        p.mug(t < 0.7 ? 'shine' : 'joy', 1, 0.5 + 0.2 * wob(t, 1), 0.5);
        s.cam.set([US - 0.3, 51.2, 6.3 - 0.2 * t], [US + 0.14, 52.35, 0], 33);
        feet(s, t < THERE ? lerp(26000, TOP - 1, ease.out(span(t, 0, THERE))) : TOP, t < THERE ? 9 : t - THERE, 36, t >= THERE);
        s.ink.fill(0xffffff, { alpha: 1 - span(t, 0, 0.25) });
      },
    },

    // ---- 3: ... and down
    {
      beats: 3,
      start(s) {
        cut(s, US, 51, 0, 0.12, s.sea, s.towers);
      },
      cues: [[1.9 * B, (s) => s.sfx('dash', 0.5, 0.8)], [2.5 * B, (s) => s.sfx('dash', 0.4, 1.3)]],
      play(s, t) {
        const p = s.pair;
        const y = 51 + 0.04 * wob(t, 0.5);
        const [snikSees, tuskSees, tuskGoes, snikGoes] = [0.7 * B, 1.2 * B, 1.9 * B, 2.5 * B];
        const drop = (from) => 45 * Math.max(0, t - from) ** 2;
        const gone = drop(tuskGoes);
        s.hero.pos.set(US, y - gone, 0);
        const oh = ease.back(span(t, tuskSees, tuskSees + 0.16));
        p.tusk = { pitch: -0.1 + 0.1 * oh, rise: 0, roll: 0.06 * wob(t, 0.5), nod: 0.2 + 0.28 * oh, tail: 1.6, u0: 1, u1: 0.9 + 0.1 * wob(t, 1), u2: -0.7, u3: -0.6, f0: 1.4, f1: 1.3, f2: 0.5, f3: 0.7 };
        p.wide = 0.22;
        const ear = () => onHead(s.hero, LEFT_EAR).setY(onHead(s.hero, LEFT_EAR).y + gone - drop(snikGoes));
        p.snik = dangle(s, ear, PI + 0.05 * wob(t, 0.5), { face: 0, look: [0, 0.35 * ease.back(span(t, snikSees, snikSees + 0.16)), 0], jaw: t > tuskGoes + 0.15 ? 1 : 0 });
        p.face = t < snikSees ? 'soft' : 'fright';
        if (t < tuskSees) p.mug('joy', 1, 0.3, 0.4);
        else {
          p.mug('none');
          p.eyes = 'wide';
          p.cross = 0.35;
        }
        s.cam.set([US, 51.6, 6], [US + 0.3, 52.62, 0], 21);
        // the smallest step down there is; and then all the others
        const less = Math.max(0, t - tuskGoes - 0.22);
        if (t < tuskGoes) feet(s, TOP, 9, 36, true);
        else feet(s, TOP - 1 - 34000 * less * less - 900 * less, t - tuskGoes, 36);
      },
    },

    // ---- 4: down
    {
      beats: 2,
      start(s) {
        cut(s, US, 40, 0, 0.15, s.sea);
        s.sunFrom(30, 0.6);
        s.sfx('downdash', 0.6, 0.8);
      },
      play(s, t) {
        const p = s.pair;
        const y = 34.5 - 20 * t;
        s.hero.pos.set(US, y, 0);
        p.tusk = { pitch: 0.3, rise: 0, roll: 0.12 * wob(t, 3), nod: 0.05, tail: 2, u0: 1.2 + 0.3 * wob(t, 5), u1: 1.2 + 0.3 * wob(t, 5, 2), u2: -1, u3: -1, f0: 0.4, f1: 0.4, f2: 0.3, f3: 0.3 };
        p.wide = 0.6;
        p.snik = dangle(s, () => onHead(s.hero, LEFT_EAR), PI + 0.25 * wob(t, 3), { face: 0, lean: 0.2, jaw: 1, look: [0, -0.2, 0.2 * wob(t, 5)], legs: [0.3 + 0.5 * wob(t, 5), 0.6, 0.5] });
        p.face = 'fright';
        const whee = ease.back(span(t, 0.24, 0.4)); // it turns out that he likes this too
        if (whee > 0) p.mug('shine', whee, 2.5 + 0.2 * wob(t, 8), 0.6);
        else p.mug('none');
        Object.assign(p, { eyes: whee > 0 ? 'none' : 'wide', cross: 0.3 });
        s.speed = 1;
        s.cam.set([US - 0.2, y - 0.8, 2.9], [US + 0.24, y + 1.4, 0], 46, 0.1 * wob(t, 1));
        s.cam.hand = 3;
        feet(s, lerp(26000, 6000, span(t, 0, 2 * B)), 9, 36);
      },
    },

    // ---- 5: what they are coming down on
    {
      beats: 1.5,
      start(s) {
        cut(s, US, 60, 0, 0, ...s.ground0, s.shade);
        s.sunFrom(50, -EAST + 0.6);
      },
      play(s, t) {
        const u = span(t, 0, 1.5 * B);
        const y = lerp(27, 7, 0.6 * u + 0.4 * u * u);
        s.hero.pos.set(US, 60, 0);
        tip(s, -1);
        s.giant.lean = -0.55;
        watch(s, US, 40);
        s.shade.rotation.y = OUT + 0.3 * wob(t, 1);
        s.shade.scale.setScalar(lerp(0.5, 1.5, u));
        s.speed = 1;
        s.cam.set([US - 1.4 - u, y, 0], [US + 1.9 + 1.5 * u * u, 0, 0], 46, 0.1 * (1 - u));
        feet(s, lerp(6000, 90, u), 9, 36);
      },
    },

    // ---- 6: and there goes the other half
    {
      beats: 3.5,
      start(s) {
        cut(s, US, 12, 0, OUT, ...s.ground0);
        s.sunFrom(48, -EAST + 0.75);
      },
      cues: [[0.5 * B, (s) => {
        s.impact(0.13).cam.shake(1);
        s.sfx('slam', 1, 0.5).sfx('crash', 0.5, 0.7).sfx('pad', 0.9, 0.5);
        s.fx.ring(along(US, 1)[0], 0.15, 0, 0.5, 9, 0.5, 0xfff0d0, 'zthick');
        s.fx.dust(US, 0.2, 0, 30, 8, 4, 1.4, 1);
        s.fx.dust(HIM, 0.2, 0, 14, 5, 4, 1.4, 1);
      }]],
      play(s, t) {
        const p = s.pair;
        const hit = 0.5 * B;
        const T = t - hit;
        const k = T < 0 ? -1 : lerp(-1, 1, ease.back(span(T, 0, 0.14)));
        tip(s, k, T < 0);
        if (T < 0) {
          s.hero.pos.set(US, along(US, -1)[1] - 34 * T, 0);
          p.hot = 1;
          p.tusk = { pitch: 0.2, rise: 0, roll: 0, nod: 0.05, tail: 2, u0: 0.9, u1: 0.9, u2: -0.8, u3: -0.8, f0: 0.3, f1: 0.3, f2: 0.3, f3: 0.3 };
          p.snik = dangle(s, () => onHead(s.hero, LEFT_EAR), PI, { face: OUT, jaw: 1 });
          p.face = 'fright';
        } else {
          // up he goes: out of his seat, a long moment of wondering what happened, and away
          const h = key(T, [[0, 0], [0.12, 2.0, 'out'], [0.62, 3.0, 'linear'], [0.96, 17, 'in']]);
          const [x, y] = along(HIM, 1);
          const flap = wob(T, 3.5);
          sit(s, x - 0.4 * T, y + h, -0.25 * span(T, 0, 0.7), { armL: -2.5 + 0.3 * flap, armR: -2.5 - 0.3 * flap, legL: -0.9 + 0.3 * flap, legR: -0.9 - 0.3 * flap });
          board(s, k);
          const squash = Math.exp(-T * 9);
          const gone = ease.io(span(T, 0.68, 0.92)); // they watch him go
          p.jolt = squash;
          p.hot = squash;
          p.tusk.rise = -0.03 - 0.16 * squash;
          Object.assign(p.tusk, { nod: 0.35 * squash - 0.1 - 0.25 * gone, turn: 0.12, tail: 1.4 + wob(t, 4) * span(T, 0.5, 0.8) });
          p.snik = { lean: 0.3 * squash, look: [0.35 + 0.5 * gone, 0.3 * squash - 0.1 - 0.5 * gone, 0.22 * wob(T, 2.2) * (1 - squash) * (1 - gone)], jaw: squash, L: [0.2, 0.1, 0.4], R: [-0.44, 0.2 + 0.2 * squash, 0.35], aim: [-0.4, 1, 0.2] };
          p.face = 'fright';
        }
        p.mug(T > 0 && T < 0.22 ? 'joy' : 'shine', 1, T < 0 ? 2.4 : 0.1 * wob(t, 3), 0.55);
        watch(s, HIM, T < 0 ? 9 : 4 + 14 * T, 0, arc(span(T, 0.02, 0.55)));
        const up = ease.io(span(T, 0.1, 0.9));
        s.cam.set([US - 3.7, 1.8, 1.65], [-0.35, 3.0 + 0.4 * up, 0.05], 58);
        s.cam.hand = 0.8;
        const glint = span(T, 1.0, 1.26); // and that was him
        if (glint > 0 && glint < 1) s.ink.star(5, 24, 7 * arc(glint), 1.1 * arc(glint), 4, 0xffffff, { turn: glint * 0.8 });
        // the counter gets to the ground with them, and goes up again with him
        if (T < 0) feet(s, 90 * (1 - span(t, 0, hit)), 9, 36);
        else feet(s, 10 ** (5.9 * span(T, 0.55, 1.2)) - 1, T, 36, T > 0.55);
      },
    },

    // ---- 7: he goes higher
    {
      beats: 2.5,
      start(s) {
        cut(s, US, 0, 0, OUT);
        s.scenery(false).sky(false).light(HIGH);
        s.grade.bloom = 0.12;
        s.sunFrom(30, -EAST + 0.8);
        s.only(s.giant, s.goggle, s.crowd[0]);
      },
      cues: [[0.4 * B, (s) => s.cam.shake(0.3)]],
      play(s, t) {
        space(s.back, t);
        const fall = 70 * Math.max(0, t - 2.05 * B) ** 2; // until he does not
        const oh = span(t, 1.75 * B, 1.95 * B);
        const y = 198.6 + 0.9 * ease.out(span(t, 0, 0.9)) - fall;
        sit(s, 0, y, 0.12 * Math.sin(t * 2), { roll: lerp(-0.3, 0.1, span(t, 0, 1.75 * B)), armL: lerp(-2.2 + 0.25 * Math.sin(t * 3), -2.9, oh), armR: lerp(-1.6 + 0.7 * Math.sin(t * 13), -2.9, oh), legL: -1.2 + 0.2 * Math.sin(t * 3), legR: -1.2 - 0.2 * Math.sin(t * 3) });
        // one of the crowd was hanging on
        const g = s.crowd[0];
        Object.assign(g, { x: -1.8, y: 195.9 + 1.5 * t, z: lerp(-3.4, -2.2, t), yaw: -EAST + 0.4 + t, pitch: 0.5 * t, roll: 2.4 + 1.3 * t });
        s.cam.set([-12.4, 200, 0], [0, 200.4, 0], 40);
        shout(s.ink, 'SPACE.', 0, 33, 11, 0xffffff, 0xb9a6ff, t - 0.4 * B, 0.03, NAVY);
      },
    },

    // ---- 8: one of them would like to get off now. The other one is not going anywhere
    {
      beats: 4,
      start(s) {
        cut(s, US, 0, 0, OUT, ...s.saw.all, ...s.crowd, s.gloom);
        s.sunFrom(48, -EAST + 0.75);
      },
      play(s, t) {
        const p = s.pair;
        const [ask, no, dark] = [0.4 * B, 0.7 * B, 2.6 * B];
        tip(s, 1, false);
        board(s, 1);
        const phew = 1 - ease.io(span(t, 0.2 * B, 0.5 * B));
        const say = ease.io(span(t, no, no + 0.15)) - ease.io(span(t, dark, dark + 0.12)); // while they are having it out
        const up = ease.back(span(t, dark, dark + 0.25)); // ... until there is something overhead
        const beg = ease.io(span(t, ask - 0.2, ask)) * (1 - up);
        const wag = wob(t, 4);
        Object.assign(p.tusk, { roll: 0.05 * wag, tail: 1.4 + wag, turn: 0.1 * beg, tilt: 0.12 * beg, nod: 0.12 - 0.12 * beg + 0.26 * Math.sin((t / B) * TAU) * say - 0.25 * up });
        p.snik = {
          twist: 0.1, lean: 0.12 - 0.15 * up, look: [0.75 * Math.sin((t / B) * TAU * 1.5) * say, 0.25 * phew - 0.12 * say - 0.55 * up, 0.12 * phew], jaw: Math.max(say * 0.6, up),
          L: [lerp(0.2, 0.34, up), lerp(0.1, 0.72, up), 0.4], R: [-0.44, 0.3 + 0.45 * up, 0.32], aim: [-0.4, 1, 0.2],
        };
        p.face = 'fright';
        p.mug(t > dark + 0.3 ? 'joy' : 'shine', 1, 0.15 * wag, 0.2);
        watch(s, HIM, 40);
        s.gloom.position.set(US, 0.03, 0);
        s.gloom.scale.setScalar(0.2 + 4 * ease.io(span(t, dark, 4 * B)));
        s.grade.exposure = DAY.exposure * (1 - 0.45 * ease.io(span(t, dark, 3.7 * B)));
        s.cam.set([US - 3.9, 2.4, 0.85 - 0.1 * t], [US + 0.1, 1.6, 0], 34);
        shout(s.ink, 'SNIK & TUSK', 0, 36.4, 6.5, 0xfffbe8, GOLD, t - 0.08, 0.03, NAVY);
        const band = ease.out(span(t, 0.24, 0.42));
        if (band > 0)
          s.ink.at(0, 28.6, { rot: 0.03, skew: 0.1 }, () => {
            const w = 33 * band;
            s.ink.rect(-w / 2, -2.2, w, 4.5, RED, { line: NAVY, lineW: 0.5 });
            if (band > 0.7) s.ink.text('BOAR RAIDER', 0, -1.15, 2.4, 0xffffff, { align: 'center', track: 0.8 });
          });
      },
    },
  ],

  // A polka that rocks like a seesaw, low note, high note, the high one a step higher each time. In the
  // sky it is a waltz on a music box, and never gets to its last note. It comes down on a drum roll.
  // Snik's voice is a kazoo and Tusk's a tuba.
  score(m) {
    /** A slide whistle from one note (Hz) to another. */
    const slide = (at, from, to, beats, vol) => {
      const n = Math.round(beats * 8);
      for (let i = 0; i < n; i++) m.note('whistle', at + i / 8, from * (to / from) ** (i / n), 0.15, vol);
    };
    /** A roll on the snare that swells. */
    const roll = (at, beats, v0, v1) => {
      const n = Math.round(beats * 6);
      for (let i = 0; i < n; i++) m.hit('snare', at + i / 6, lerp(v0, v1, i / n) * (i % 2 ? 0.8 : 1), 1.1);
    };
    /** Oom on the beat and pah after it: a bass note and a chord to each beat. */
    const oompah = (at, bars) =>
      bars.split(' | ').forEach((bar, i) => {
        const [oom, pah] = bar.split(' ');
        m.note('tuba', at + i, oom, 0.42).note('accordion', at + i + 0.5, pah, 0.3, 0.7).note('banjo', at + i + 0.5, pah, 0.3, 0.5);
      });
    /** The tune, by all who can carry one. */
    const tune = (at, line) => {
      m.seq('accordion', at, line, { step: 0.5, gate: 0.75 });
      m.seq('flute', at, line, { step: 0.5, gate: 0.6, vol: 0.6, up: 12 });
      m.seq('banjo', at, line, { step: 0.5, vol: 0.7 });
    };

    // here he comes: the drum roll that goes before any acrobat, and what goes with a giant falling. (They began on the card.)
    m.hit('crash', 0, 0.5);
    roll(0, 2, 0.4, 0.85);
    slide(0, 1480, 330, 2, 0.6);
    m.seq('kazoo', 0, 'D5 . C#5 . | <E5 D#5 E5 D#5', { step: 0.25, vol: 0.55 });

    // up: the band comes in all at once, and climbs
    m.hit('crash', 2, 0.8).hit('boom', 2, 0.7);
    oompah(2, 'G2 B3+D4 | D2 B3+D4 | G2 B3+F4 | F2 B3+F4');
    tune(2, 'G4 D5 G4 E5 | B4 F5 D5 G5');
    m.drums(2, { kick: 'x.x.x.x.', snare: '.x.x.x.x', hat: 'xxxxxxxx' }, { step: 0.5, vol: 0.8 });
    slide(2.1, 260, 2100, 3.7, 0.5);

    // the sky: a waltz, a bar and the start of the next. Nobody has wound it up any further than that
    const b2 = m.shot(2);
    m.hit('pop', b2 + 0.4, 0.5, 0.8);
    m.air(b2, 9, 700, 0.5);
    m.seq('musicbox', b2, 'G5 E6 - G5', { step: 1, vol: 1 });
    m.seq('musicbox', b2 + 2, 'D6 C6', { step: 0.5, vol: 0.5 });
    m.seq('pizz', b2, 'C3 E4+G4 E4+G4 C3', { step: 1, vol: 0.55, gate: 0.5 });
    m.seq('strings', b2, 'C4+G4 - - -', { step: 1, vol: 0.4 });
    m.note('bell', b2 + 2.3, 'C6+G6', 1, 0.5); // the counter stops

    const b3 = m.shot(3);
    m.note('musicbox', b3, 'F6', 1, 0.8).note('pizz', b3, 'G2', 0.5, 0.5);
    m.seq('kazoo', b3 + 0.7, 'G4 . E4', { step: 0.18, vol: 0.5 });
    m.hit('pop', b3 + 1.2, 0.8, 0.6).hit('tick', b3 + 1.9, 1.2);
    slide(b3 + 1.9, 900, 260, 0.6, 0.55);
    slide(b3 + 2.5, 1300, 700, 0.45, 0.4);

    // down: everything on the two chords that want most to go home, faster and faster
    const b4 = m.shot(4);
    m.riser(b4, 4, 0.8);
    roll(b4, 4, 0.25, 0.9);
    m.seq('banjo', b4, 'C#5 E5 G5 Bb5 C#5 E5 G5 Bb5 | D5 F#5 A5 C6 D5 F#5 A5 C6', { step: 0.25, vol: 0.9 });
    m.seq('tuba', b4, 'C#2 G2 C#2 G2 | D2 A2 D2 F#2', { step: 0.5, gate: 0.6, vol: 1 });
    m.seq('accordion', b4, 'C#4+G4+Bb4 - | D4+F#4+C5 -', { step: 1, vol: 0.7 });
    slide(b4, 2400, 390, 3.9, 0.45);
    m.seq('kazoo', b4 + 0.2, 'A5 G5 A5 G5 A5 G5 A5 G5 A5 G5 A5 G5 A5 G5 A5 G5', { step: 0.22, vol: 0.45 });

    // home. The giant has the tune to himself, on the tuba, for as long as he is in sight
    const hit = m.shot(6) + 0.5;
    m.hit('boom', hit, 1.2).hit('crash', hit, 1);
    m.note('accordion', hit, 'G3+D4+B4', 0.4, 1).note('tuba', hit, 'G1', 0.6, 1).note('brass', hit, 'G3+B3+D4', 0.4, 0.8);
    m.seq('tuba', hit + 1, 'G2 D3 G2 E3', { step: 0.5, gate: 0.6, vol: 1 });
    m.drums(hit + 1, { kick: 'x.x.', hat: '.x.x' }, { step: 0.5, vol: 0.5 });
    slide(hit + 2, 300, 2600, 1, 0.55);

    // higher than anybody meant. It is quiet there
    const b7 = m.shot(7);
    m.air(b7, 2.4, 300, 0.6);
    m.note('pad', b7, 'C4+G4+D5', 2.2, 0.8).seq('theremin', b7, 'G5 - B5 - A5', { step: 0.42, vol: 0.45 });
    m.hit('impact', b7 + 0.4, 0.6).note('choir', b7 + 0.4, 'C4+G4+E5', 1.4, 0.6);
    m.seq('musicbox', b7 + 0.5, 'G6 D6 B6 E6 G6', { step: 0.25, vol: 0.4 });
    m.hit('pop', b7 + 1.8, 0.8, 0.6);
    slide(b7 + 2.05, 2000, 900, 0.5, 0.5);

    // the argument: no no no, says the kazoo; mm-hm, says the tuba
    const b8 = m.shot(8);
    m.hit('stomp', b8 + 0.2, 0.9).hit('crash', b8 + 0.2, 0.4).note('accordion', b8 + 0.2, 'G3+B3+D4', 0.35, 0.8);
    m.seq('kazoo', b8 + 0.7, 'D5 C#5 . D5 C#5 . D5 C#5 . D5', { step: 0.19, vol: 0.75 });
    m.seq('tuba', b8 + 0.7, '. G2 B2 . G2 B2', { step: 0.32, gate: 0.7, vol: 1 });
    m.drums(b8 + 0.5, { rim: 'x.x.', hat: '.x.x' }, { step: 0.5, vol: 0.5 });
    roll(b8 + 2.6, 1.4, 0.2, 0.8);
    m.note('timpani', b8 + 2.6, 'D2', 1.2, 0.9);
    m.seq('kazoo', b8 + 2.9, 'D5 - E5 -', { step: 0.25, vol: 0.7 });

    // the card: all of it, from everybody; and then a drum roll, because here he comes
    const e = m.shot('splash');
    m.hit('impact', e, 0.9).hit('crash', e, 0.8);
    tune(e, 'G4 D5 G4 E5 | G4 F#5 G4 G5 | C5 A5 F#5 D5 | G5');
    m.seq('brass', e, 'B3+D4 - | C4+E4 - | A3+C4+F#4 - | B3+D4+G4', { step: 1, vol: 0.6, gate: 0.5 });
    oompah(e, 'G2 B3+D4 | D2 B3+D4 | G2 B3+D4 | C2 C4+E4 | D2 C4+F#4 | A2 C4+F#4');
    m.note('tuba', e + 6, 'G2', 0.4).hit('kick', e + 6, 1);
    m.drums(e, { kick: 'x.x.x.x.x.x.', snare: '.x.x.x.x.x.x', hat: 'xxxxxxxxxxxx' }, { step: 0.5, vol: 0.85 });
    roll(e + 6.5, 1, 0.12, 0.4);
    slide(e + 6.5, 2350, 1480, 1, 0.45);
  },

  end: roster({ len: 7.5 * B }),
};
