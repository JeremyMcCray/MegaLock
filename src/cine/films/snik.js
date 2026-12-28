// Snik & Tusk's film. A boar with a temper has one soft spot, and somebody has just trodden on it.
//
// In order: how the two of them act, who are one model; the set and the props; mud, steam and noise;
// how everybody gets about; and the film, shot by shot.

import * as THREE from 'three';
import { P, GEO } from '../../geo.js';
import { PIPE, reach } from '../../playermodel.js';
import { HIDE_AT, LEGS } from '../../tusk.js';
import { SKINS } from '../../skins.js';
import { key, span, ease, lerp, hop, arc, wob, clamp, mulberry32, PI, TAU } from '../kit.js';
import { sunAt, mood } from '../looks.js';

const BPM = 190;
const B = 60 / BPM; // a beat (s)
const EAST = PI / 2; // the way Tusk charges down the lists
const MUD = 0x4a2f1e;
const CLOD = 0x5e3a22; // a lump of it in the air
const INK = 0x2a160c; // the dark of what is drawn on the lens: wet mud, the line round a balloon
const ACID = 0xa4f03c;
const BLOOD = 0xf0501c; // as in oranges
const HORDE = [0.66, 0.55, 0.74]; // the brutes, cooler than the mud and the sky
const SHADE = [0.03, 0.01, 0.015]; // a creature against the sun

// ------------------------------------------------------------------ acting for two

const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _g = new THREE.Matrix4();
export const FEET = [0.4, 0.4, -0.46, -0.46]; // where Tusk's hooves stand, ahead of his middle: front left, front right, hind left, hind right
const NOSE = [0, -0.02, 0.5]; // places on his head, in its own space: the top of his snout,
const LIPS = [0.05, -0.12, 0.53]; // his lips,
const EAR = [-0.2, 0.26, 0.1]; // and behind the ear that a lens on his right can see

/** Tusk's legs bent so that each hoof is at its place [ahead, up] (figure space), whatever his body is doing. */
function plant(p, hooves) {
  hooves.forEach((at, i) => {
    const hind = i > 1;
    const L = hind ? LEGS.hind : LEGS.front;
    const [z, y] = Array.isArray(at) ? at : [at, 0];
    const c = Math.cos(p.pitch);
    const s = Math.sin(p.pitch);
    const dy = HIDE_AT[1] + p.rise + L.at[1] * c - L.at[2] * s - y;
    const dz = z - (L.at[1] * s + L.at[2] * c);
    const d = clamp(Math.hypot(dy, dz), 0.1, L.upper + L.lower - 0.002);
    const a = Math.acos(clamp((L.upper ** 2 + d * d - L.lower ** 2) / (2 * L.upper * d), -1, 1));
    p[`u${i}`] = Math.atan2(dz, dy) + (hind ? -a : a) + p.pitch;
    p[`f${i}`] = PI - Math.acos(clamp((L.upper ** 2 + L.lower ** 2 - d * d) / (2 * L.upper * L.lower), -1, 1));
  });
}

/**
 * Faces to go over the game's own: Snik's is one piece with his head, and Tusk's eyes are small and on
 * the sides of his, where a lens in front of him does not see them. Returns { tusk, pupils, snik, jaw }.
 */
function faces(a) {
  const { pm } = a;
  const { hog, head } = a.rig;
  const c = { ...a.ch.look, ...(SKINS.snik.find((s) => s.id === pm.skin) || {}).look };
  const ink = 0x120a06;
  const dark = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
  const both = (fn) => pm.mesh([1, -1].flatMap(fn)); // the same on either side of the nose

  const tusk = {
    fury: both((s) => [
      P(GEO.box, ink, s * 0.1, 0, 0, 0.09, 0.06, 0.03, null, 0, 0, -s * 0.12),
      P(GEO.box, 0xff4a22, s * 0.094, -0.004, 0.012, 0.034, 0.042, 0.016, { glow: 2.6 }),
      P(GEO.box, dark(c.hog, 0.3), s * 0.105, 0.042, 0.014, 0.12, 0.028, 0.045, null, 0, 0, s * 0.32),
    ]),
    shut: both((s) => [-1, 0, 1].map((i) => P(GEO.box, ink, s * 0.1 + i * 0.03, Math.abs(i) * 0.014 - 0.01, 0.004, 0.036, 0.013, 0.02, null, 0, 0, i * 0.7))),
    wide: both((s) => [
      P(GEO.cyl, ink, s * 0.1, 0.03, 0, 0.15, 0.024, 0.2, null, PI / 2),
      P(GEO.cyl, 0xfff4dc, s * 0.1, 0.03, 0.006, 0.126, 0.024, 0.174, { glow: 0.5 }, PI / 2),
      P(GEO.box, dark(c.hog, 0.3), s * 0.11, 0.165, 0.01, 0.12, 0.026, 0.045, null, 0, 0, -s * 0.3),
    ]),
  };
  const pupils = [1, -1].map(() => pm.mesh([P(GEO.box, ink, 0, 0, 0, 0.034, 0.05, 0.012)]));
  tusk.wide.add(...pupils);
  const lids = new THREE.Group();
  lids.position.set(0, 0.128, 0.3);
  lids.rotation.x = -1.2;
  lids.add(...Object.values(tusk));
  hog.head.add(lids);

  const snik = {
    cross: both((s) => [
      P(GEO.box, 0xffd23a, s * 0.08, 0.22, 0.176, 0.1, 0.055, 0.02, { glow: 1.6 }, 0, 0, s * 0.2),
      P(GEO.box, ink, s * 0.068, 0.216, 0.188, 0.02, 0.05, 0.008),
      P(GEO.box, dark(c.skin, 0.5), s * 0.084, 0.27, 0.19, 0.16, 0.055, 0.06, null, 0, 0, s * 0.42),
    ]),
    fright: both((s) => [
      P(GEO.cyl, 0xfff2b8, s * 0.086, 0.236, 0.188, 0.135, 0.02, 0.15, { glow: 0.9 }, PI / 2),
      P(GEO.box, ink, s * 0.078, 0.236, 0.202, 0.026, 0.034, 0.008),
    ]),
    soft: both((s) => [
      P(GEO.cyl, 0xffe27a, s * 0.086, 0.232, 0.188, 0.135, 0.02, 0.145, { glow: 0.9 }, PI / 2),
      P(GEO.cyl, ink, s * 0.082, 0.226, 0.2, 0.095, 0.014, 0.11, null, PI / 2),
      P(GEO.box, 0xffffff, s * 0.082 + 0.02, 0.256, 0.21, 0.028, 0.034, 0.01, { glow: 1 }),
    ]),
  };
  // and his mouth wide open, for when the pipe is out of it
  const jaw = pm.mesh([
    P(GEO.box, 0x2a0d10, 0, -0.055, 0.185, 0.13, 0.12, 0.05),
    P(GEO.box, 0xc8453a, 0, -0.095, 0.205, 0.08, 0.035, 0.03),
    ...[-0.045, -0.012, 0.03].map((x, i) => P(GEO.cone4, c.trim, x, -0.01, 0.212, 0.026, 0.04 + (i % 2) * 0.014, 0.014, null, PI)),
    P(GEO.cone4, c.trim, 0.045, -0.1, 0.212, 0.028, 0.05, 0.014),
  ]);
  jaw.position.y = 0.13;
  head.add(...Object.values(snik), jaw);
  return { tusk, pupils, snik, jaw };
}

/**
 * The two of them are one model, in which the game has the last word on the boar's joints and puts Snik
 * in the saddle with the blowpipe to his lips (playermodel.js: rideHog, seat). This lays the film's
 * acting over that, every frame. Returns what a shot sets, and rest(), which sets it all to nothing:
 *   tusk   pitch rise roll nod tail (playermodel.js: HOG_POSE), turn and tilt of his head, and `hooves`
 *          (see plant) or his legs' own angles; what is left out goes on as the game has it
 *   eyes   Tusk's: 'fury', 'shut' or 'wide'; cross (0..1) squints the wide ones at his own snout
 *   hot    0..1, his tusks alight
 *   snik   lean, up (out of the saddle), hunch and twist of the chest, look [yaw, pitch, tilt], jaw
 *          (0..1, his mouth open), legs [hip, knee, how far apart]; fly { at, rot }: him alone in the
 *          world; L and R: where a fist goes, in chest space, or a Vector3 in the world (left out, it is
 *          on the pipe), and poleR: which way his right elbow points; aim: which way the pipe points out
 *          of his right fist, in chest space (left out, it is at his lips)
 *   face   Snik's: 'cross', 'fright' or 'soft'
 *   jolt   0..1, Snik squashed into the saddle
 */
export function act(a) {
  const m = {};
  const { pm } = a;
  const f = faces(a);
  const along = new THREE.Vector3().fromArray(PIPE.to).sub(_v.fromArray(PIPE.at)).normalize();

  a.onPose = (r) => {
    const { tusk, snik } = m;
    // Tusk, over the game's pose for him, which goes on afterwards from where it was
    const p = pm.hogP;
    const was = { ...p };
    for (const k in p) if (tusk[k] !== undefined) p[k] = tusk[k];
    if (tusk.hooves) plant(p, tusk.hooves);
    pm.poseHog();
    r.hog.head.rotation.y = tusk.turn || 0;
    r.hog.head.rotation.z = tusk.tilt || 0;
    pm.seat(m.jolt, 0, 'RUN');
    Object.assign(p, was);
    if (m.hot !== undefined) pm.goreW = m.hot;

    // both their faces
    for (const id in f.tusk) f.tusk[id].visible = id === m.eyes;
    f.pupils.forEach((q, i) => q.position.set((i ? -1 : 1) * (0.1 - m.cross * 0.034), 0.02 - m.cross * 0.03, 0.02));
    for (const id in f.snik) f.snik[id].visible = id === m.face;
    f.jaw.visible = snik.jaw > 0.02;
    f.jaw.scale.y = Math.max(0.05, snik.jaw || 0);

    // Snik: in the saddle, or by himself; his chest and his head; his arms; and the pipe
    if (snik.fly) {
      pm.group.updateMatrixWorld(true);
      pm.group.worldToLocal(r.body.position.fromArray(snik.fly.at));
      r.body.rotation.set(...snik.fly.rot);
    } else {
      r.body.rotation.x += snik.lean || 0;
      r.body.position.y += snik.up || 0;
    }
    if (snik.legs) {
      const [hip, knee, apart] = snik.legs;
      r.legL.rotation.set(-hip, 0, apart);
      r.legR.rotation.set(-hip, 0, -apart);
      r.shinL.rotation.x = r.shinR.rotation.x = knee;
    }
    r.chest.rotation.x += snik.hunch || 0;
    r.chest.rotation.y += snik.twist || 0;
    const [yaw, pitch, tilt] = snik.look || [0, 0, 0];
    r.head.rotation.x += pitch;
    r.head.rotation.y += yaw;
    r.head.rotation.z += tilt;
    r.head.updateMatrix();
    r.chest.updateWorldMatrix(true, false);
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      const arm = r[`arm${side}`];
      if (!snik[side]) _v.fromArray(PIPE.at).lerp(_p.fromArray(PIPE.to), s > 0 ? PIPE.left : PIPE.right).applyMatrix4(r.head.matrix);
      else if (snik[side].isVector3) r.chest.worldToLocal(_v.copy(snik[side]));
      else _v.fromArray(snik[side]);
      _v.sub(arm.position).divideScalar(arm.scale.x);
      r[`fore${side}`].rotation.x = -reach(_v, _p.fromArray(snik[`pole${side}`] || [s * 0.75, -0.6, -0.1]).normalize(), _q);
      arm.quaternion.copy(_q);
    }
    r.pipe.position.set(0, 0, 0);
    r.pipe.quaternion.identity();
    r.pipe.scale.setScalar(1);
    if (snik.aim) {
      // the pipe hangs from the joint of his head: this is its place across his right fist, as that joint sees it
      r.armR.updateMatrix();
      r.foreR.updateMatrix();
      _q.copy(r.armR.quaternion).multiply(r.foreR.quaternion).invert();
      _p.fromArray(snik.aim).normalize().applyQuaternion(_q);
      _m.compose(_v.set(0, -0.29, 0), _q.setFromUnitVectors(along, _p), _p.setScalar(r.head.scale.x / r.armR.scale.x));
      _m.premultiply(r.foreR.matrix).premultiply(r.armR.matrix).premultiply(_g.copy(r.head.matrix).invert());
      _m.multiply(_g.makeTranslation(0, -0.075, -0.36));
      _m.decompose(r.pipe.position, r.pipe.quaternion, r.pipe.scale);
    }
  };
  m.rest = () => Object.assign(m, { tusk: {}, eyes: 'fury', cross: 0, hot: undefined, snik: {}, face: 'cross', jolt: 0 });
  return m.rest();
}

/** Where a place on Tusk's head is in the world. */
export function onHead(a, at) {
  const { head } = a.rig.hog;
  head.updateWorldMatrix(true, false);
  return head.localToWorld(new THREE.Vector3().fromArray(at));
}

// ------------------------------------------------------------------ the set and the props

/** The flower of a daisy, `k` times its size. */
const petals = (k = 1) => [
  ...Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * TAU;
    return P(GEO.ico, i % 2 ? 0xffffff : 0xf4f0ff, Math.sin(a) * 0.072 * k, 0, Math.cos(a) * 0.072 * k, 0.062 * k, 0.02 * k, 0.1 * k, { glow: 0.12 }, 0, a, 0);
  }),
  P(GEO.ico1, 0xffc21a, 0, 0.012 * k, 0, 0.075 * k, 0.045 * k, 0.075 * k, { glow: 0.25 }),
];
/** One that stands in the mud. Its stem is in two lengths, `low` and `high`, so that it can bend, and so that the top can be taken off. */
function daisy(s) {
  const leaf = (x, side) => P(GEO.cone4, 0x66a430, x, 0.05, 0.01, 0.05, 0.14, 0.014, null, 0, 0, side * 1.1);
  const low = s.prop([P(GEO.cyl6, 0x5f9a2c, 0, 0.08, 0, 0.022, 0.17, 0.022), leaf(0.06, -1), leaf(-0.05, 1)], { ink: false });
  const high = s.prop([P(GEO.cyl6, 0x6fb034, 0, 0.07, 0, 0.018, 0.15, 0.018)], { ink: false });
  const bloom = s.prop(petals().map((g) => g.rotateX(0.95)));
  high.position.y = 0.16;
  bloom.position.y = 0.14;
  low.add(high.add(bloom));
  return {
    low,
    high,
    all: [low, high, bloom],
    /** Stood at (x, z) with its face toward heading `yaw`, bent `on` that way and `over` to its right (radians). */
    set(x, z, on = 0, over = 0, yaw = 0) {
      low.position.set(x, 0, z);
      low.rotation.set(on * 0.4, yaw, over * 0.4, 'YXZ');
      high.rotation.set(on * 0.6, 0, over * 0.6);
    },
  };
}

/** The lists: churned mud, in facets, with ruts down the middle. */
function field(s) {
  const rnd = mulberry32(5);
  const plane = new THREE.PlaneGeometry(93, 32, 150, 52).rotateX(-PI / 2);
  const at = plane.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const rut = Math.exp(-((Math.abs(at.getZ(i)) - 0.55) ** 2) / 0.12);
    at.setY(i, (rnd() - 0.55) * 0.09 - rut * 0.05);
  }
  const g = plane.toNonIndexed();
  const y = g.attributes.position.array;
  const col = [];
  const c = new THREE.Color();
  for (let i = 1; i < y.length; i += 9) {
    const high = (y[i] + y[i + 3] + y[i + 6]) / 3;
    c.set(high < -0.03 ? 0x35201a : MUD).multiplyScalar(0.8 + rnd() * 0.35 + high * 4);
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return s.prop(g, { ink: false });
}

/** Flags along the lists, and low hills a long way off. */
function flags() {
  const p = [];
  const rnd = mulberry32(9);
  for (let i = 0; i < 17; i++) {
    const x = (i - 8) * 5.4 + rnd();
    const z = -9 - rnd() * 1.5;
    const lean = (rnd() - 0.5) * 0.24;
    const top = 3.4 + rnd() * 0.7;
    p.push(P(GEO.cyl6, 0x2c1a14, x, top / 2, z, 0.09, top, 0.09, null, 0, 0, lean));
    const tx = x - Math.sin(lean) * top * 0.5;
    p.push(P(GEO.cone4, i % 2 ? BLOOD : ACID, tx - 0.62, top * 0.93, z, 0.66, 1.25, 0.03, { shade: [0.8, 1] }, 0, 0, PI / 2 + 0.1));
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + rnd() * 0.2;
    const r = 120 + rnd() * 50;
    p.push(P(GEO.dodec, 0x3c2420, Math.sin(a) * r, -1, Math.cos(a) * r, 60 + rnd() * 50, 8 + rnd() * 12, 40 + rnd() * 30, null, 0, rnd() * 3, 0));
  }
  return p;
}

/** The pennant that hangs from the blowpipe when it is being a trumpet: a daisy between two tusks, on both sides. */
function pennant(s) {
  const tusk = (k, q) => [0, 1, 2].map((i) => P(GEO.box, 0xf0e6cc, 0.2 + k * (0.115 + [0.012, 0.03, 0.022][i]), -0.3 + i * 0.075, q * 0.012, 0.03 - i * 0.006, 0.085, 0.012, null, 0, 0, -k * [0.5, 0.05, -0.45][i]));
  const parts = [
    P(GEO.box, 0x7cc024, 0.2, -0.2, 0, 0.42, 0.42, 0.012, { shade: [0.75, 1.05] }),
    P(GEO.box, BLOOD, 0.2, -0.012, 0, 0.44, 0.03, 0.022),
    ...[0.06, 0.2, 0.34].map((x) => P(GEO.cone4, BLOOD, x, -0.47, 0, 0.14, 0.13, 0.014, null, PI)),
    ...[1, -1].flatMap((q) => [...petals(1.15).map((g) => g.rotateX((q * PI) / 2).translate(0.2, -0.2, q * 0.014)), ...tusk(1, q), ...tusk(-1, q)]),
  ];
  const flag = s.prop(parts, { ink: false });
  flag.matrixAutoUpdate = false;
  return flag;
}
/** It is hung along the pipe of `a`, `k` (0..1) of it unrolled: plumb, whichever way the pipe points, or streaming the way of `wind`. */
function hang(flag, a, k, wind = [0, 0, 0]) {
  const { pipe } = a.rig;
  pipe.updateWorldMatrix(true, false);
  const p = pipe.localToWorld(new THREE.Vector3(0, 0.05, 0.42));
  const x = pipe.localToWorld(new THREE.Vector3(0, 0, 0.9)).sub(p).normalize();
  const up = new THREE.Vector3(-wind[0], 1 - wind[1], -wind[2]).normalize();
  flag.matrix.makeBasis(x, up.clone().multiplyScalar(Math.max(0.02, k)), x.clone().cross(up).normalize()).setPosition(p);
  flag.matrixWorldNeedsUpdate = true;
}

/** The end of a red day, with the sun at the far end of the lists. */
const DUSK = mood('verdant', {
  sun: { dir: sunAt(8, EAST), color: 0xffe2c0, intensity: 3.6, disc: 0xffb050, discPower: 5, size: 0.12 },
  hemi: { sky: 0xd8c8cc, ground: 0x7a6a60, intensity: 2.3 },
  fill: { color: 0xd8ccc8, intensity: 0.9 },
  sky: { top: 0x4a0c1c, mid: 0xd83a12, stars: 0 },
  fog: { color: 0xf0682a, sun: 0xffb84a, density: 0.0025, falloff: 0.03, max: 0.8 },
  clouds: { cover: 0.5, soft: 0.16, lit: 0xff8a4a, shade: 0x6a1420, glow: 0.35, shadow: 0, bright: 1.2, scale: 0.12 },
  terrain: { dirt: 0x5a3a26 },
  exposure: 0.95,
  grade: { saturation: 1, contrast: 1.0, tint: [1, 1, 1], vignette: 0.3 },
  bloom: { strength: 0.5, threshold: 1 },
});
/** The same, looking straight into it: everything between is a black shape. */
const GLARE = mood(DUSK, {
  sun: { color: 0xffb070, disc: 0xffd890, discPower: 4.5 },
  sky: { mid: 0xe03a0c },
  fog: { color: 0xe84a14, sun: 0xff7a20 },
  clouds: { lit: 0xff7a3a, shade: 0x7a1418, glow: 0.2, bright: 1 },
  bloom: { strength: 0.12 },
});

// ------------------------------------------------------------------ mud, steam and noise

/**
 * Mud thrown up from `at`: where each lump is `t` seconds later, worked out from `t` alone. o: n, seed,
 * v (the way they go), spread (how far apart, m/s), grav, life, size.
 */
function fling(s, t, at, o = {}) {
  const { n = 14, seed = 1, v = [0, 5, 0], spread = 2.5, grav = 16, life = 0.9, size = 0.09 } = o;
  if (t < 0 || t > life) return;
  const rnd = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const [a, b, c, d, e] = [rnd() * TAU, rnd(), rnd(), rnd(), rnd()];
    const k = 0.55 + b * 0.75;
    const x = at[0] + (v[0] * k + Math.cos(a) * spread * c) * t;
    const y = at[1] + (v[1] * k + (d - 0.4) * spread) * t - (grav * t * t) / 2;
    const z = at[2] + (v[2] * k + Math.sin(a) * spread * c) * t;
    if (y < -0.03) continue;
    const q = size * (0.35 + 1.1 * e * e) * (1 - ease.in(span(t, life * 0.6, life)));
    const turn = [t * 14 * (d - 0.5) + i, t * 11 * (e - 0.5), i];
    if (q > 0.075) s.batch.add('stone', x, y, z, q * 1.2, q, q * 1.1, ...turn, i % 3 ? 0x9c6440 : 0x6a4530);
    else s.batch.add('wax', x, y, z, q, q * 0.75, q * (0.8 + c * 0.6), ...turn, i % 3 ? CLOD : 0x3a2214);
  }
}

/** A snort, `t` seconds after it: steam out of both nostrils. */
function snort(s, t, a) {
  if (t < 0 || t > 0.66) return;
  const rnd = mulberry32(4);
  for (const side of [1, -1]) {
    const from = onHead(a, [side * 0.05, -0.12, 0.56]);
    for (let i = 0; i < 9; i++) {
      const [far, up, on, big] = [rnd(), rnd(), rnd(), rnd()];
      const age = t - i * 0.022;
      if (age < 0) continue;
      const d = 1 - Math.exp(-age * 7);
      const q = (0.04 + (0.1 + 0.2 * big) * d) * (1 - ease.in(span(age, 0.12 + 0.2 * big, 0.34 + 0.24 * big)));
      _v.lerpVectors(from, onHead(a, [side * (0.45 + 0.75 * far), 0.05 + 0.5 * up, 0.8 + 0.5 * on]), d);
      s.batch.add('scuff', _v.x, _v.y + age * age * 0.5, _v.z, q, q, q, i, i * 2, 0, 0xfff0e2);
    }
  }
}

/** Mud on the lens, `t` seconds after it hit: blobs [x, y, size], which then slide, each trailing a drip. */
function muck(L, t, blobs) {
  if (t < 0) return;
  blobs.forEach(([x, top, r], i) => {
    const rnd = mulberry32(i * 17 + Math.round(r * 10));
    const [a, b, c] = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
    const size = r * ease.back(span(t, 0, 0.1));
    const y = top - 0.5 * r * t * t;
    const blob = (q, dx, dy, color) => {
      const p = [];
      for (let j = 0; j < 40; j++) {
        const w = (j / 40) * TAU;
        const d = size * q * (0.9 + 0.09 * Math.sin(3 * w + a) + 0.06 * Math.sin(5 * w + b) + 0.05 * Math.sin(8 * w + c));
        p.push(x + dx * r + Math.cos(w) * d, y + dy * r + Math.sin(w) * d);
      }
      L.poly(p, color);
    };
    for (const k of [-0.35, 0.3]) {
      const w = r * (0.1 + rnd() * 0.08);
      const drip = r * (0.7 + (0.6 + rnd()) * ease.out(span(t, 0.08, 0.9)));
      L.rect(x + k * r - w, y - drip, w * 2, drip, INK).circle(x + k * r, y - drip, w * 1.25, INK);
    }
    for (let j = 0; j < 5; j++) {
      const w = rnd() * TAU;
      const d = size * (1.25 + rnd() * 0.7);
      L.circle(x + Math.cos(w) * d, y + Math.sin(w) * d, size * (0.07 + rnd() * 0.12), INK);
    }
    blob(1, 0, 0, INK);
    blob(0.8, -0.05, 0.08, MUD);
    L.circle(x - 0.34 * r, y + 0.42 * r, size * 0.12, 0x9a6a48);
  });
}

/** What Snik has to say, `t` seconds into saying it: a balloon at (x, y) that fills up with things the game cannot print, and goes at `end`. */
function rant(L, t, x, y, end) {
  const k = ease.back(span(t, 0, 0.12)) * (1 - ease.in(span(t, end, end + 0.08)));
  if (t < 0 || k <= 0) return;
  const paper = 0xfff8e4;
  const said = [
    () => L.poly([-1, 5, 3, 5, 1, 1, 4, 1, -2.4, -6, -0.6, -1, -3.4, -1], BLOOD), // a bolt
    () => {
      L.circle(0, 1.2, 4, INK).rect(-2.2, -4.6, 4.4, 4, INK); // a skull
      for (const q of [-1.6, 1.6]) L.circle(q, 1, 1.15, paper);
      for (const q of [-0.9, 0.5]) L.rect(q, -4.6, 0.5, 2, paper);
    },
    () => {
      const at = (i) => [Math.cos(i * 0.55) * i * 0.19, Math.sin(i * 0.55) * i * 0.19];
      for (let i = 0; i < 26; i++) L.stroke(...at(i), ...at(i + 1), 1.2, 0x5a8a1c); // a spin
    },
    () => L.star(0, 0, 5, 2.1, 5, BLOOD, { turn: 0.3 }),
    () => L.text('!', -1.6, -5.5, 11, INK),
  ];
  L.at(x, y, { scale: k * (1 + 0.04 * wob(t, 9)), rot: 0.05 * wob(t, 7, 3) }, () => {
    L.poly([-22, -9, -12, -13, -33, -14], paper, { line: INK, lineW: 1 });
    L.at(0, 0, { sx: 1.75 }, () => L.star(0, 0, 17.5, 13.6, 17, paper, { line: INK, lineW: 1, turn: Math.floor(t * 12) * 0.4 }));
    L.poly([-20, -7, -11, -11, -31, -13.4], paper);
    said.forEach((draw, i) => {
      const q = ease.back(span(t, 0.05 + i * 0.075, 0.15 + i * 0.075));
      if (q > 0) L.at((i - 2) * 9.4 + (i === 4 ? -1 : 0), 1.4 * wob(t, 6, i), { scale: q, rot: 0.12 * wob(t, 5, i * 3) }, draw);
    });
  });
}

/** The card's pattern: rows of daisies, turning. */
function daisies(L, t) {
  for (let j = -1; j < 6; j++) {
    for (let i = -1; i < Math.ceil(L.w / 11); i++) {
      const x = -L.w + (i + (j % 2 ? 0.5 : 0)) * 24 + ((t * 5) % 24);
      const y = -44 + j * 21;
      const p = [];
      for (let k = 0; k < 64; k++) {
        const a = (k / 64) * TAU + t * (j % 2 ? 0.4 : -0.4);
        const r = 8.4 * (0.6 + 0.4 * Math.sqrt(Math.abs(Math.sin((k / 64) * 4 * TAU))));
        p.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      const k = ease.io(span(x, -30, 25)); // fainter behind the words
      L.poly(p, 0xffe0a0, { alpha: lerp(0.07, 0.24, k) }).circle(x, y, 2.6, 0xd8361a, { alpha: lerp(0.15, 0.5, k) });
    }
  }
}

// ------------------------------------------------------------------ how everybody gets about

/** A cut: the two of them at (x, z) on heading `yaw` with nothing acted yet, and whoever else is in the shot. */
function cut(s, x, z, yaw, ...cast) {
  s.pair.rest();
  s.only(s.hero, ...cast);
  s.hero.auto = false;
  s.hero.place(x, z, yaw).settle(0.2);
}
/** The giant put somewhere for a cut, standing still with its arms down unless told. */
const stand = (s, o) => Object.assign(s.giant, { y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, walk: 0, armL: 0, armR: 0, lean: 0 }, o).settle();
/** How big brute `i` is. */
const size = (i) => 0.86 + ((i * 7) % 5) * 0.09;
/** A creature sent flying from `at` [x, y, z, yaw]: where it is `T` seconds later. For a shot's after(), once the creatures have moved themselves. */
function tumble(m, T, at, v, spin, grav = 14) {
  Object.assign(m, {
    x: at[0] + v[0] * T, y: at[1] + v[1] * T - (grav * T * T) / 2, z: at[2] + v[2] * T,
    pitch: spin[0] * T, yaw: at[3] + spin[1] * T, roll: spin[2] * T,
    air: true, after: 'on', vx: 0, vy: 0, vz: 0, spin: [0, 0, 0], grav: 0, // it does no falling of its own
  });
}
/** How far into its flight the horde is, `t` seconds after the blow: a jolt, then almost still, then on. */
const flight = (t) => key(t, [[0, 0], [0.1, 0.16, 'linear'], [0.74, 0.42, 'linear'], [1.12, 0.8, 'in']]);

/** Tusk's hooves on a careful walk, once he has gone `d` metres: the diagonal pairs in turn, each planted while the other swings. */
const tiptoe = (d, stride = 0.42) =>
  FEET.map((z, i) => {
    const u = (((d / stride + (i % 3 ? 0.5 : 0)) % 1) + 1) % 1;
    return u < 0.5 ? [z + stride * (0.25 - u), 0] : [z + stride * (u - 0.75), 0.15 * arc((u - 0.5) * 2)];
  });
const PAW = 1.6 * B; // how long he takes over pawing the ground once
/** Where the forefoot is that does it, [ahead, up]: forward through the air, and scraped back. */
function paw(t) {
  const k = (t / PAW) % 1;
  return k < 0.4 ? [lerp(0.15, 0.66, k / 0.4), 0.24 * arc(k / 0.4)] : [lerp(0.66, 0.15, ease.in(span(k, 0.4, 0.75))), 0];
}
/** Tusk flat out, a stretch and a gather to every stride: over the game's own gallop, which is made to be seen from behind. */
function gallop(t, rate = 3.4, from = 0) {
  const w = (t * rate + from) * TAU;
  const at = (lag) => Math.sin(w - lag);
  return {
    pitch: 0.05 - 0.12 * at(-0.5), rise: 0.07 + 0.08 * at(-0.2), roll: 0.05 * Math.sin(w / 2), nod: 0.36 + 0.1 * at(0.6), tail: 1.9,
    u0: 0.25 + 0.95 * at(0), f0: 0.6 - 0.6 * at(-0.6), u1: 0.25 + 0.95 * at(0.5), f1: 0.6 - 0.6 * at(-0.1), // his forelegs
    u2: -0.15 - 0.95 * at(0.1), f2: 0.6 - 0.5 * at(-0.4), u3: -0.15 - 0.95 * at(0.6), f3: 0.6 - 0.5 * at(0.1), // and the hind ones
  };
}
/** What he throws up behind him on his way down the lists, `x(t)` being the place he has got to: mud until `end`, and dust for a little longer. */
function wake(s, t, dt, x, speed, end = 2) {
  for (let i = 0; i * 0.05 < end; i++) {
    const age = t - i * 0.05;
    if (age < 0 || age > 0.7) continue;
    const side = i % 2 ? 0.28 : -0.28;
    fling(s, age, [x(i * 0.05) + (i % 4 < 2 ? 0.45 : -0.5), 0.02, side], { n: 5, seed: i + 3, v: [speed * 0.75, 4.2, side * 4], spread: 2.6, life: 0.7, size: 0.1 });
  }
  if (t < end + 0.47 && Math.floor(t * 40) !== Math.floor((t - dt) * 40)) s.fx.dust(x(t) - 0.8, 0.15, 0, 3, 2.2, 1.6, 1.3, 0.6);
}

/** Snik with the pipe over his head and his other hand in Tusk's mane... */
const WHOOP = { R: [-0.5, 0.93, 0.05], poleR: [-1, 0, -0.2], aim: [-0.4, 1, 0.05], L: [0.12, 0, 0.46], jaw: 1 };
/** ... and in the air, with nothing to hold on to but the pipe. */
const flail = (t) => ({ L: [0.67, 0.57 + 0.25 * wob(t, 7), 0.3], R: [-0.67, 0.57 + 0.25 * wob(t, 7, 2), 0.3], aim: [-0.5, 0.8, 0.3], jaw: 1 });
/** His flight in shot 7: where he is, `k` (0..1) of the way from the end of Tusk to the giant's brow. */
const fly = (k) => [lerp(22, 37.35, k), lerp(5, 9.2, k) + hop(k, 1.2), 0];
/** The darts he spits on his way: when, and where in the giant's face each one stays. */
const SPIT = [2.1, 2.5, 2.9, 3.3].map((q) => q * B);
const STUCK = [[38.3, 8, 0.5], [38.2, 8.2, -0.5], [38.3, 7.8, -0.1], [38.2, 8.5, 0.15]];

// ------------------------------------------------------------------ the film

export default {
  id: 'snik',
  name: 'SNIK\n& TUSK',
  line: 'BRAKE FOR FLOWERS!',
  bpm: BPM,
  set: { floor: { color: 0x3c261a, r: 420 }, look: DUSK },

  build(s) {
    s.pair = act(s.hero);
    // and the two on the card, where Tusk has kept the flower
    s.card = act(s.star);
    s.star.rig.hog.head.add(s.star.pm.mesh(petals(1.6).map((g) => g.rotateX(1.2).rotateY(0.5).translate(0.3, 0.2, 0.08))));
    s.set = [field(s), s.prop(flags(), { ink: false })];
    s.daisy = daisy(s);
    s.petal = s.prop([P(GEO.oct, 0xffffff, 0, 0, 0, 0.1, 0.02, 0.2, { glow: 0.15 }), P(GEO.ico, 0xffffff, 0, 0, 0.02, 0.088, 0.022, 0.13, { glow: 0.15 })]);
    s.posy = s.prop([P(GEO.cyl6, 0x6fb034, 0, 0.05, 0, 0.024, 0.24, 0.024), ...petals(1.25).map((g) => g.rotateX(1).translate(0, 0.17, 0.01))]); // the second daisy, once it is picked
    s.flag = pennant(s);
    s.wall = Array.from({ length: 18 }, () => s.mob('brute'));
    s.grubs = Array.from({ length: 14 }, () => s.mob('grub'));
    s.riders = s.grubs.slice(0, 6); // the ones who have a brute to ride on
    s.giant = s.boss('cinder');
    // its own eyes are two slits: these are for when it has something on its mind
    const eye = (q) => [
      P(GEO.cyl, 0x140a0a, q * 0.3, 2.5, 0.96, 0.56, 0.06, 0.62, null, PI / 2),
      P(GEO.cyl, 0xffe9a0, q * 0.3, 2.5, 0.98, 0.46, 0.06, 0.52, { glow: 0.15 }, PI / 2),
      P(GEO.cyl, 0x140a0a, q * 0.17, 2.62, 1, 0.15, 0.07, 0.18, null, PI / 2),
    ];
    s.goggle = s.prop([...eye(1), ...eye(-1)], { ink: false });
    s.giant.rig.torso.add(s.goggle);
    s.lamp = s.spot({ beam: 0, angle: 0.5, power: 0, color: 0xffe4c8 }); // for its face, with the sun behind it
  },

  shots: [
    // ---- 0: a daisy in the mud, and somebody being very careful with it. Then somebody who is not.
    {
      beats: 7.5,
      start(s) {
        cut(s, -24, 0, EAST - 0.62, s.set, s.daisy.all, s.giant);
        s.sunFrom(34, 0.5);
        stand(s, { x: -19.02, y: 6, z: -0.62, yaw: -EAST - 0.1, scale: 0.62 });
      },
      cues: [
        [6 * B, (s) => {
          s.hold(0.05).cam.shake(1);
          s.sfx('slam', 1, 0.7).sfx('gore', 0.8, 0.6).hit('impact', 0.8, 0.9);
          s.fx.dust(-19.4, 0.1, 0.2, 10, 3, 1.4, 0.6, 0.7);
          s.daisy.low.visible = false;
          s.petal.visible = true;
        }],
      ],
      play(s, t) {
        const p = s.pair;
        const { yaw } = s.hero;
        const hit = 6 * B;
        const near = ease.out(span(t, 0.9 * B, 3.5 * B));
        const sniff = arc(span(t, 3.7 * B, 4.3 * B)) + arc(span(t, 4.7 * B, 5.3 * B));
        const start = ease.out3(span(t, hit, hit + 0.12)); // he jumps back
        const jump = arc(span(t, hit, hit + 0.3));
        const d = 3.4 - 2.06 * near - 0.04 * sniff + 0.36 * start; // how far he is from it
        s.hero.pos.set(-20 - Math.sin(yaw) * d, 0, -Math.cos(yaw) * d);
        p.eyes = t < hit ? 'shut' : 'wide';
        p.cross = ease.out(span(t, 6.8 * B, 7.1 * B));
        p.tusk = { pitch: 0.25 * near - 0.12 * jump, rise: -0.12 * near + 0.1 * jump, roll: 0, nod: -0.15 * near - 0.14 * sniff, tilt: 0.1 * sniff, tail: 0.2, hooves: tiptoe(3.49 - d) };
        const fall = span(t, hit - 0.08, hit);
        s.giant.y = lerp(4, 0, fall);
        const sway = 0.05 * wob(t, 0.8);
        s.daisy.set(-19.92, 0.05, sway, 0.05 * near + sway + 0.24 * sniff);
        s.grade.exposure = 0.95 - 0.42 * ease.io(span(t, 4.5 * B, hit)) * (1 - fall); // the light goes: there is something overhead
        const out = ease.back(span(t, hit, hit + 0.22));
        s.cam.set([-19.5, 0.42, 2.1], [lerp(-20.12, -20.2, out), lerp(0.36, 0.42, out), 0], lerp(20, 27, out));
        s.cam.hand = 0.5;
      },
      after(s, t) {
        const T = t - 6 * B;
        fling(s, T, [-19.5, 0.05, 0.1], { n: 26, v: [-0.9, 2.7, 0.3], spread: 2.2, size: 0.06, life: 0.7, grav: 10 });
        muck(s.ink, T, [[-68, 22, 7], [70, 24, 9], [-30, -28, 4.5]]);
        // the last petal comes down on the end of his nose
        const k = span(T, 0.05, 0.42);
        const swing = 0.05 * Math.sin(k * 9) * (1 - k);
        const on = onHead(s.hero, NOSE);
        s.petal.position.set(on.x + (1 - k) * 0.12 + swing, on.y + 0.45 * (1 - ease.out(k)), on.z);
        s.petal.rotation.set(0.4, 0.8, 0.3 + 12 * swing);
      },
    },

    // ---- 1: he has a temper. So has the one on his back.
    {
      beats: 4,
      start(s) {
        cut(s, -21.3, 0, EAST, s.set, s.petal);
        s.sunFrom(30, EAST + 0.6);
      },
      cues: [
        [0.8 * B, (s) => s.sfx('steam', 1, 0.8)],
        [1.8 * B, (s) => s.sfx('twirl', 0.5, 1.3)],
        [2.7 * B, (s) => s.sfx('steam', 0.9, 0.9)],
      ],
      play(s, t) {
        const p = s.pair;
        p.eyes = t < 0.8 * B ? 'wide' : 'fury';
        p.cross = 1 - span(t, 0.4 * B, 0.6 * B);
        const huff = arc(span(t, 0.8 * B, 1.5 * B)) + arc(span(t, 2.7 * B, 3.4 * B));
        p.tusk = { pitch: 0.16, rise: -0.08 + 0.02 * huff, roll: 0, nod: 0.34 - 0.12 * huff, tail: 0.2, hooves: FEET };
        const up = ease.back(span(t, 1.8 * B, 2.3 * B));
        const point = ease.back(span(t, 2.7 * B, 3 * B)); // the pipe, at whoever is watching
        p.snik = {
          up: lerp(-0.95, 0, up), lean: 0.45, hunch: 0.35, look: [0, -0.62, -0.1],
          L: [0.34, 0.02, 0.36],
          R: [-0.42, lerp(0.1, 0.72, point), lerp(0.2, 0.26, point)],
          aim: [-0.16, lerp(1.4, 0.72, point), 0.7],
        };
        const k = ease.out3(span(t, 1.7 * B, 2.2 * B));
        s.cam.on(s.hero, { yaw: -0.16, dist: 4.2, up: lerp(0.62, 0.7, k), aim: lerp(0.37, 0.86, k), fov: lerp(13.5, 29.5, k) - t });
      },
      after(s, t) {
        const T = t - 0.8 * B;
        snort(s, T, s.hero);
        snort(s, t - 2.7 * B, s.hero);
        // and there goes the petal
        const k = Math.max(0, T);
        const on = onHead(s.hero, NOSE);
        s.petal.position.set(on.x + 5 * k, on.y + 1.3 * k - 2 * k * k, on.z + 0.7 * k);
        s.petal.rotation.set(0.4 + 9 * k, 0.8 + 7 * k, 0.3);
      },
    },

    // ---- 2: the far end of the lists. He blows the charge, on the wrong instrument, and it cracks.
    {
      beats: 5,
      start(s) {
        cut(s, -21.3, 0, EAST - 0.42, s.set, s.wall, s.riders, s.giant, s.flag);
        s.sunFrom(5, EAST + 0.02);
        // the horde drawn up right across them, two deep
        s.wall.forEach((m, i) => Object.assign(m, { x: 4 + (i % 2) * 2.4, y: 0, z: (Math.floor(i / 2) - 4) * 2.1 + (i % 2), yaw: -EAST, scale: size(i), color: HORDE }));
        s.riders.forEach((m, i) => {
          const on = s.wall[i * 3];
          Object.assign(m, { x: on.x, y: 2.65 * on.scale, z: on.z, yaw: -EAST, scale: 0.8 });
        });
        stand(s, { x: 16, z: 1, yaw: EAST, scale: 1.2, walk: 1 });
      },
      play(s, t) {
        const p = s.pair;
        const up = ease.back(span(t, 0.1, 0.42));
        const crack = ease.back(span(t, 3.4 * B, 3.8 * B));
        p.tusk = { pitch: 0.12, rise: -0.05, roll: 0, nod: 0.34 + 0.08 * wob(t, 1.6), tail: 0.6, hooves: [0.45, paw(t), -0.46, -0.46] };
        p.snik = { up: 0.12 * up, lean: -0.12 * up, twist: -0.42 * up, look: [-0.3 * up, -0.75 * up, 0], L: [0.36, 0.06, 0.12] };
        // the pipe comes down, and he gives it a look
        if (crack > 0) Object.assign(p.snik, { look: [lerp(-0.3, -1.15, crack), lerp(-0.75, -0.1, crack), -0.12 * crack], R: [-0.34, lerp(0.62, 0.34, crack), 0.36], aim: [-0.3, lerp(1, 0.55, crack), 0.8] });
        s.giant.x = 16 + t * 2; // it has places to be
        s.cam.set([-26.2, 0.75, 2.5], [-10, 2.1, -1.1], 34);
        s.cam.hand = 0.6;
      },
      after(s, t) {
        hang(s.flag, s.hero, ease.spring(span(t, 0.35, 0.9)));
        for (const i of [0, 1, 2]) fling(s, t - (0.45 + i) * PAW, [-20.8, 0.05, 0.1], { n: 16, seed: 5 + i, v: [-6.5, 3.4, 1.1], spread: 1.6, life: 0.8, grav: 11 });
      },
    },

    // ---- 3: he charges
    {
      beats: 3,
      start(s) {
        cut(s, -16, 0, EAST, s.set);
        s.sunFrom(24, EAST + 0.55);
        s.hero.auto = true;
        s.sfx('dashjump', 0.8, 0.8).sfx('roar', 0.5, 2.2);
      },
      cues: [
        [1.1 * B, (s) => s.sfx('gore', 0.5, 1.5)],
        [2.1 * B, (s) => s.sfx('gore', 0.4, 1.8)],
      ],
      play(s, t, dt) {
        const p = s.pair;
        const x = (q) => -16 + 16 * q;
        s.hero.pos.x = x(t);
        p.hot = 1;
        p.tusk = gallop(t);
        const down = ease.back(span(t, 1.7 * B, 2.1 * B)); // his pipe, from over his head to where they are going
        p.snik = {
          ...WHOOP,
          up: 0.05 + 0.05 * wob(t, 3.4), lean: 0.3, hunch: 0.12, look: [-0.1, -0.35, 0.08 * wob(t, 4)],
          R: [-0.5, lerp(0.92, 0.5, down), lerp(0.02, 0.5, down)],
          aim: [lerp(-0.35, -0.12, down) + 0.12 * wob(t, 5), lerp(1, 0.3, down), lerp(-0.25, 0.95, down)],
        };
        s.speed = 0.8;
        s.cam.set([x(t) + 2.42 - t * 0.35, 0.3, 1.1], [x(t) + 0.35, 1.02, 0.08], 58, -0.09);
        s.cam.hand = 3;
        wake(s, t, dt, x, 16);
      },
      after(s, t) {
        muck(s.ink, t - 1.1 * B, [[56, 20, 4.5], [-66, -26, 6]]);
        muck(s.ink, t - 2.1 * B, [[-46, 30, 5.5]]);
      },
    },

    // ---- 4: so do they. And then, for a moment, nothing at all.
    {
      beats: 5,
      start(s) {
        cut(s, -7, 13, EAST, s.set[0], s.wall, s.riders, s.petal);
        s.light(GLARE).sunFrom(4.4, PI);
        s.hero.auto = true;
        s.hero.shade(0x140608);
        const { hot } = s.hero.rig.hog;
        hot.material = hot.userData.own; // all but the fire in his tusks
        s.petal.scale.setScalar(2);
      },
      play(s, t) {
        const p = s.pair;
        const meet = 2.5 * B;
        s.slow = t < meet ? 1 : 0.045;
        const k = t / meet;
        s.hero.pos.x = lerp(-7, -1.95, k);
        p.hot = 1;
        p.tusk = gallop(t - meet, 3.2, 0.3);
        p.snik = { up: 0.08, lean: 0.36, hunch: 0.1, look: [0, -0.4, 0], jaw: 1, R: [-0.3, 0.62, 0.42], aim: [0, 0.5, 0.88], L: [0.12, 0, 0.5] };
        s.wall.forEach((m, i) => {
          const step = Math.abs(Math.sin(t * 9 + i * 1.3));
          const n = (i + 16) % 18; // one of the big ones leads
          Object.assign(m, { x: lerp(9, 2.7, k) + n * 1.05 + ((n * 5) % 3) * 0.3, y: step * 0.45, z: ((i * 5) % 7) - 3, yaw: -EAST + 0.55, pitch: 0.22 - 0.2 * step, roll: 0.12 * Math.sin(t * 9 + i * 1.3), color: SHADE });
        });
        s.riders.forEach((m, i) => {
          const on = s.wall[i * 2 + 2];
          Object.assign(m, { x: on.x - 0.3, y: on.y + 2.62 * on.scale, z: on.z, roll: on.roll, scale: 0.85, color: SHADE });
        });
        const push = ease.out(span(s.rt, meet, 5 * B));
        s.cam.set([0, 0.3, 34], [0, lerp(2.9, 2.6, push), 0], lerp(17, 15, push));
        // all that moves is a petal
        const f = s.rt - meet;
        s.petal.position.set(0.1 + 0.3 * Math.sin(f * 5), 3.3 - 1.6 * f, 16);
        s.petal.rotation.set(1.2 + 0.5 * Math.sin(f * 5), f * 2, 0.7 * Math.cos(f * 5));
      },
    },

    // ---- 5: the heaviest thing on four legs meets everybody else at once
    {
      beats: 4,
      start(s) {
        cut(s, 0, 0, EAST, s.set, s.wall.slice(0, 12), s.grubs);
        s.light(DUSK).sunFrom(26, EAST - 0.5);
        s.hero.shade(null);
        s.wall.forEach((m, i) => Object.assign(m, { color: HORDE, scale: 0.85 * size(i) }));
        for (const m of s.grubs) m.color = null;
        s.impact(0.14).cam.shake(1);
        s.sfx('slam', 1, 0.6).sfx('crash', 0.7, 0.7).sfx('gore', 1, 0.6);
        s.fx.ring(0.5, 0.1, 0, 0.5, 11, 0.55, 0xffe0b0, 'zthick');
        s.fx.burst(1.4, 1, 0, 0xffc060, 50, 13, 0.8, 7, 3, 0.4);
        s.fx.dust(1, 0.2, 0, 26, 9, 5, 1.6, 1.1);
      },
      play(s, t) {
        const p = s.pair;
        const T = flight(t);
        s.hero.pos.set(4.5 + 3 * T, 0.5 * arc(span(T, -0.1, 0.9)), 0);
        p.hot = 1;
        const toss = ease.out(span(T, 0.44, 0.6)); // his head goes up, and whoever is on the end of it
        p.tusk = { pitch: -0.18, rise: 0, roll: 0.06, nod: lerp(0.4, -0.35, toss), tail: 2, u0: 1.15, f0: 1.2, u1: 0.8, f1: 1.5, u2: -0.95, f2: 0.15, u3: -0.75, f3: 0.3 };
        p.snik = { ...WHOOP, up: 0.14, lean: 0.12, look: [0, -0.2, 0.1] };
        s.cam.set([9.6, 0.35, 0.5], [0, 2.3 + 0.7 * T, 0], 46, 0.05);
        const flare = 1 - span(s.rt, 0.14, 0.4);
        if (flare > 0) s.ink.rays(0, -6, 26, 0xfff0c8, { clear: 34 + 30 * (1 - flare), width: 5, alpha: 0.9 * flare, seed: 1 + Math.floor(s.rt * 24) });
      },
      after(s, t) {
        const T = flight(t) + 0.05;
        const rnd = mulberry32(11);
        s.wall.forEach((m, i) => {
          const row = i % 2;
          const z = (Math.floor(i / 2) - 2.5) * 2.4 + (row - 0.5) * 1.2;
          const [a, b, c, d] = [rnd(), rnd(), rnd(), rnd()];
          const out = Math.sign(z);
          const near = Math.exp(-((z / 3.6) ** 2)); // the ones he hits go highest
          tumble(m, T, [0.2 - row * 2.6, 0, z + out * 0.9 * near, -EAST], [0.5 + 2 * a, 4 + 9 * near * (0.7 + 0.6 * b), out * (2 + 5 * c)], [-2 - 6 * d, out * 4 * a, out * -(3 + 7 * b)]);
        });
        s.grubs.forEach((m, i) => {
          const a = (i / 14) * PI + 0.15 * rnd();
          tumble(m, T, [0.8 - 2 * rnd(), 1.4 + rnd(), Math.cos(a) * 2, -EAST + rnd() * 5], [1 + 3 * rnd(), 3 + 9 * Math.sin(a) * (0.6 + 0.5 * rnd()), Math.cos(a) * (5 + 6 * rnd())], [8 * rnd(), 5 * rnd(), 9 * rnd()], 12);
        });
        // all but one of them, who is coming this way
        const k = span(t, 0.5, 1.12);
        const [x, y, z] = key(k, [[0, [1, 3.6, 3]], [0.55, [5.8, 2, 1.55], 'linear'], [1, [8.7, -0.12, 0.45], 'in']]);
        Object.assign(s.grubs[0], { x, y, z, yaw: EAST, pitch: (1 - k) * 9, roll: (1 - k) * 4 });
        fling(s, T, [1, 0.2, 0], { n: 40, v: [6, 6, 0], spread: 9, size: 0.2, life: 1.2, grav: 12 });
      },
    },

    // ---- 6: which is the lens. Behind it there is another daisy, and Tusk has seen it. He has brakes.
    {
      beats: 5.5,
      start(s) {
        cut(s, 4.5, 0, EAST, s.set, s.daisy.all, s.grubs[0], s.wall.slice(0, 7));
        s.sunFrom(30, EAST + 0.5);
        s.hero.auto = true;
        // the rest of them are still up there, a long way behind him
        s.wall.forEach((m, i) => Object.assign(m, { x: -4 - ((i * 5) % 7) * 1.6, y: 0.5, z: (i - 3) * 3.1 + 0.8, yaw: i * 2, pitch: -1.4 + (i % 3) * 0.5, roll: i }));
        s.sfx('gore', 0.9, 1.3).cam.shake(0.5);
      },
      cues: [
        [2 * B, (s) => s.sfx('slide', 1, 1.4).hit('scratch', 0.9)],
        [2.6 * B, (s) => s.sfx('slide', 1, 1.1)],
      ],
      play(s, t, dt) {
        const p = s.pair;
        const [t0, t1] = [2 * B, 3.5 * B]; // he brakes, and has stopped
        const run = (q) => (q < t0 ? lerp(4.5, 13.2, q / t0) : 13.2 + 3.35 * ease.out(span(q, t0, t1)));
        s.hero.pos.x = run(t);
        const brake = ease.out(span(t, t0, t0 + 0.12));
        const near = ease.io(span(t, t1 - 0.1, t1 + 0.25));
        p.tusk = gallop(t);
        if (brake > 0) {
          const skid = { pitch: lerp(-0.12, 0.2, near), rise: lerp(-0.13, -0.1, near), roll: 0.05 * wob(t, 9) * (1 - near), nod: lerp(0.58, 0.24, near), tail: 1, u0: 0.95, f0: 0.02, u1: 0.85, f1: 0.05, u2: 0.8, f2: 1.4, u3: 0.7, f3: 1.3 };
          for (const k in skid) p.tusk[k] = lerp(p.tusk[k], skid[k], brake);
          if (near > 0) p.tusk.hooves = FEET.map((z, i) => [z + (i < 2 ? 0.16 : 0.1) * (1 - near), 0]);
        }
        p.hot = t < t0 ? 1 : 1 - span(t, t0, t1);
        p.eyes = t < t0 ? 'fury' : t < 3.85 * B ? 'wide' : 'shut';
        p.cross = 0.6 * near;
        p.face = t < t0 ? 'cross' : 'fright';
        p.snik = { ...WHOOP, up: 0.06, lean: 0.25, look: [0, -0.3, 0] };
        // and Snik has not
        const f = span(t, t0 + 0.04, t0 + 0.6);
        const tip = ease.out(span(f, 0, 0.42));
        s.slow = f > 0.36 && f < 0.62 ? 0.3 : 1;
        if (f > 0) p.snik = { ...flail(t), fly: { at: [lerp(13.7, 20.6, f), key(f, [[0, 1.14], [0.5, 0.9], [1, 0.86]]), 0.05], rot: [lerp(0.3, 1.4, tip), 0, 0.25 * wob(t, 4)] }, look: [0, -0.35 - 0.75 * tip, 0] };
        const gust = span(t, t1 - 0.22, t1 + 0.9);
        const blown = gust > 0 && gust < 1 ? 0.95 * Math.cos(gust * 17) * Math.exp(-gust * 4) * ease.out(span(gust, 0, 0.05)) : 0;
        s.daisy.set(18, -0.03, blown, 0.06 * wob(t, 0.8), EAST);
        // the one on the lens: flat, then slipping, then gone
        const slip = key(t, [[0, 0], [0.12, 0], [0.22, 0.24, 'out'], [0.29, 0.26], [0.52, 1, 'in']]);
        const flat = ease.out(span(t, 0, 0.12));
        Object.assign(s.grubs[0], { visible: slip < 1, x: 18.6, y: 0.19 - 0.95 * slip, z: 0.1, yaw: EAST, pitch: 0, roll: 0.3 * slip, scale: 0.42, sx: lerp(1.8, 1.25, flat), sy: lerp(1.7, 1.15, flat), sz: 0.3, air: false });
        const close = ease.io(span(t, t1 - 0.2, 4.5 * B));
        s.cam.set([19.3, lerp(0.42, 0.4, close), 0.12], [15, lerp(0.86, 0.36, close), 0], lerp(50, 36, close));
        wake(s, t, dt, run, 9, t0);
      },
      after(s, t) {
        for (const i of [0, 1, 2]) fling(s, t - (2.1 + i * 0.28) * B, [14.4 + i * 0.8, 0.05, i % 2 ? 0.3 : -0.3], { n: 12, seed: 20 + i, v: [4.5, 3.2, i % 2 ? 3.2 : -3.2], spread: 1.8, life: 0.5 });
      },
    },

    // ---- 7: there are no brakes on a goblin. Halfway to something far too big for him, he decides he meant it.
    {
      beats: 5,
      start(s) {
        cut(s, 16.6, 0, EAST, s.set, s.giant);
        s.sunFrom(30, EAST + 2.4);
        stand(s, { x: 40, yaw: -EAST, scale: 1.5, armL: -0.7, armR: -0.7, lean: 0.1 });
        s.lamp.from.set(30, 13, 5);
        s.lamp.at.set(39, 8.5, 0);
      },
      cues: [
        [1.2 * B, (s) => s.sfx('dashjump', 0.8, 0.7)],
        ...SPIT.map((at) => [at, (s) => s.sfx('bow', 1, 1.9)]),
        ...SPIT.map((at, i) => [at + 0.16, (s) => s.sfx('hit', 1, 1.4).fx.burst(...STUCK[i], ACID, 12, 5, 0.4, 9, 1, 0.24)]),
        [4 * B, (s) => {
          s.goggle.visible = true;
          s.hold(0.07).hit('anvil', 0.55, 2.2).fx.burst(38.1, 9.2, 0, 0xfff0a0, 14, 6, 0.3, 0, 0, 0.16);
        }],
      ],
      play(s, t) {
        const p = s.pair;
        const hit = 4 * B;
        const at = fly(span(t, 0, hit));
        const aim = ease.io(span(t, 1.1 * B, 1.6 * B)); // he straightens out
        const T = t - hit;
        const twang = T > 0 ? 0.3 * Math.cos(T * 60) * Math.exp(-T * 7) : 0; // and stays in, like any dart
        p.face = aim < 0.4 ? 'fright' : 'cross';
        p.snik = {
          ...(aim < 0.5 ? { ...flail(t), aim: [-0.5, 0.5, -0.8] } : {}),
          fly: { at, rot: [lerp(0.5 + 0.35 * wob(t, 3), 1.5, aim) + twang, TAU * 4 * ease.io(span(t, 1.4 * B, hit)), 0] },
          legs: [lerp(0.7 + 0.6 * wob(t, 5), -0.05, aim), lerp(0.9, 0.1, aim), lerp(0.7, 0.1, aim)],
          look: [0, lerp(-0.5, -1.1, aim), 0],
        };
        // the lens: his face; round behind him to what he is looking at; and the two of them nose to nose. Each is
        // [the side it is on (radians), how far off, how high, how far beyond him it looks and how high, fov]
        const [a, far, up, past, high, fov] = key(t, [
          [0, [-0.5, 2, 0.35, 0, 0.35, 54]],
          [1.2 * B, [-0.8, 2, 0.3, 0.2, 0.1, 54]],
          [2 * B, [-2.8, 2.1, 0.75, 3, 0, 62]],
          [3.3 * B, [-2.9, 2.2, 0.75, 2.5, 0, 62]],
          [hit, [-2.62, 3.7, 1, 0.9, -0.3, 42]],
          [5 * B, [-2.62, 3.4, 0.95, 0.9, -0.3, 40]],
        ]);
        s.cam.set([at[0] + Math.cos(a) * far, at[1] + up, -Math.sin(a) * far], [at[0] + past, at[1] + high, -0.2 * span(t, 3.3 * B, hit)], fov);
        s.speed = t < hit ? 0.7 : 0;
        s.lamp.power = 5 * span(t, 2 * B, hit);
      },
      after(s, t) {
        SPIT.forEach((from, i) => {
          const [x, y] = fly(from / (4 * B));
          const at = key(t, [[from, [x + 1.2, y, 0]], [from + 0.16, STUCK[i], 'linear']]);
          if (t >= from) s.batch.add('dart', ...at, 2.2, 2.2, 2.2, 0, -EAST, 0);
        });
        const k = span(s.rt, 4 * B, 4 * B + 0.14);
        if (k > 0 && k < 1) s.ink.star(-3, 3, 16 - 9 * k, 4 - 2 * k, 8, 0xfffbe8, { line: INK, lineW: 0.8, turn: 0.2 });
      },
    },

    // ---- 8: he comes down where he belongs, with a great deal to say. He is handed something to say it to.
    {
      beats: 7,
      start(s) {
        cut(s, 16.75, -0.6, EAST - 0.45, s.set, s.daisy.all, s.giant, s.goggle);
        s.sunFrom(34, 0.5);
        stand(s, { x: 0.8, z: -20, yaw: 0.63, scale: 1.05, armL: -0.3, armR: -0.3 });
      },
      cues: [
        [1.5 * B, (s) => {
          s.cam.shake(0.6);
          s.sfx('slam', 1, 0.6).hit('boom', 1).fx.dust(-1.5, 0.3, -21, 30, 9, 5, 4, 1.3);
        }],
        [2.5 * B, (s) => s.sfx('land', 1, 0.8).hit('stomp', 0.6).cam.shake(0.25)],
        [3.9 * B, (s) => {
          s.hit('snap', 0.8, 1.4);
          s.daisy.high.visible = false;
          s.posy.visible = true;
        }],
      ],
      play(s, t) {
        const p = s.pair;
        const jump = hop(span(t, 1.5 * B, 2.2 * B), 0.09); // the ground does, when the giant meets it
        s.hero.pos.y = jump;
        s.daisy.set(18, -0.03, 0.1 * wob(t, 0.8), 0.06 * wob(t, 0.7), 0.4);
        s.daisy.low.position.y = jump * 1.3;
        // Tusk hears none of it. He bites the daisy off, holds it up over his shoulder, and waits for it to work
        const sniff = arc(span(t, 0.1 * B, B));
        const bite = arc(span(t, 3.5 * B, 4.3 * B));
        const give = ease.back(span(t, 4 * B, 4.5 * B)) - ease.io(span(t, 5.7 * B, 6.1 * B));
        const thud = t > 2.5 * B ? Math.exp(-(t - 2.5 * B) * 9) : 0;
        p.eyes = 'shut';
        p.jolt = thud;
        p.tusk = { pitch: lerp(0.18, -0.2, give) - 0.1 * span(t, 5.7 * B, 6.1 * B), rise: -0.12 - 0.1 * thud + 0.05 * give, roll: 0, nod: lerp(-0.1 - 0.14 * sniff + 0.25 * bite, -0.95, give), turn: 0.1 * give, tail: 0.3 + 0.8 * give * (1 + wob(t, 3)), hooves: FEET };

        // the giant goes over backward, and Snik comes off the end of it
        s.giant.pitch = 0.06 * wob(t, 3) - 1.5 * ease.in(span(t, 0.4 * B, 1.5 * B));
        const u = span(t, 0.8 * B, 2.5 * B);
        if (u < 1) {
          p.face = 'fright';
          p.snik = { ...flail(t), fly: { at: [lerp(1.4, 16.72, u), lerp(6.4, 1.2, u) + hop(u, 7), lerp(-19, -0.62, u)], rot: [-PI / 2 + u * 14, 0, u * 5] }, legs: [0.7, 0.8, 0.9] };
        } else {
          const cross = 1 - span(t, 4.1 * B, 4.2 * B);
          const melt = ease.io(span(t, 4.5 * B, 4.9 * B));
          p.face = t < 4.5 * B ? 'cross' : 'soft';
          p.snik = {
            up: 0.05 * Math.abs(wob(t, 5)) * cross, lean: lerp(0.2, 0.05, melt), twist: -0.3,
            look: [-0.25 + 0.12 * wob(t, 3) * cross, lerp(0.15 + 0.12 * wob(t, 4) * cross, 0.1, melt), 0.1 * wob(t, 2) * cross - 0.16 * melt],
            jaw: cross > 0 ? 0.55 + 0.45 * wob(t, 7) : 0.5 * (1 - melt),
            R: [-0.44, lerp(0.6 + 0.16 * wob(t, 6) * cross, 0.1, melt), lerp(0.3, 0.25, melt)],
            aim: [-0.3, 1, lerp(0.4, 0.1, melt)],
            L: [0.3, 0.3 + 0.1 * wob(t, 6, 3) * cross, 0.5],
          };
          // he takes it, and puts it where it belongs
          const take = ease.io(span(t, 5.2 * B, 5.6 * B));
          if (take > 0) p.snik.L = new THREE.Vector3(17, 1.35, -0.55).lerp(onHead(s.hero, LIPS), take).lerp(onHead(s.hero, EAR), ease.io(span(t, 5.7 * B, 6.2 * B)));
        }
        // friends again, which is bad news for everybody else
        const rear = ease.io(span(t, 6.4 * B, 7.1 * B));
        if (rear > 0) {
          Object.assign(p, { eyes: 'fury', face: 'cross', hot: rear });
          Object.assign(p.tusk, { pitch: p.tusk.pitch - 0.5 * rear, rise: p.tusk.rise + 0.24 * rear, nod: p.tusk.nod + 0.4 * rear, hooves: [[0.4 + 0.4 * rear, 0.6 * rear], [0.4 + 0.24 * rear, 0.36 * rear], -0.46, -0.46] });
          Object.assign(p.snik, { lean: 0.05 + 0.5 * rear, up: 0.2 * rear, jaw: rear, R: [-0.44, lerp(0.1, 1, rear), 0.2], L: [0.3, 0.1, 0.45] });
        }
        // the lens comes in on the two of them, goes down to the ear with the daisy, and gets out of their way
        const close = ease.io(span(t, 4 * B, 5.1 * B)) - 0.55 * ease.io(span(t, 6.2 * B, 7 * B));
        const down = 0.2 * arc(span(t, 5.5 * B, 7 * B));
        s.cam.set([18.9, 0.95, 4.6], [lerp(17.3, 17.1, close), lerp(1, 1.28, close) - down, 0], lerp(32, 19.5, close));
      },
      after(s, t) {
        // the daisy goes from his lips to Snik's left hand, and behind his ear
        const put = t >= 6.2 * B;
        s.posy.position.copy(t < 5.65 * B ? onHead(s.hero, LIPS) : put ? onHead(s.hero, EAR) : s.hero.point('foreL', [0, -0.29, 0]));
        s.posy.rotation.set(0, 0.5, put ? 0.4 : -0.15);
        fling(s, t - 1.5 * B, [0.5, 0.2, -20], { n: 24, seed: 8, v: [0, 8, 0], spread: 9, size: 0.34, grav: 22 });
        rant(s.ink, t - 2.7 * B, 47, 24, 1.35 * B);
      },
    },
  ],

  // One tune in all of it, five notes that rock down a chord and a sixth that waits to be answered. It
  // is a waltz on a music box when there is a flower about; in the minor, at a gallop, when there is not.
  score(m) {
    const box = (at, line, step = 1, vol = 0.9) => m.seq('musicbox', at, line, { step, vol });
    /** The gallop, guitar and bass: a long and two shorts to the beat, on each root in turn. */
    const ride = (at, roots, vol = 1) => {
      const line = roots.split(' ').map((n) => `>${n} . ${n} ${n}`).join(' ');
      m.seq('power', at, line, { step: 0.25, gate: 0.75, vol: 0.85 * vol });
      m.seq('pick', at, line, { step: 0.25, gate: 0.75, vol: 0.8 * vol });
    };

    // the daisy: two bars of the waltz, two sniffs, something heavy overhead. The third bar is trodden on
    box(0, 'C6 - A5 | F5 - A5');
    m.seq('pizz', 0, 'F3 <A4+C5 <A4+C5 | D3 <F4+A4 <F4+A4', { step: 1, vol: 0.5, gate: 0.4 });
    m.hit('whoosh', 3.55, 0.2, 1.8).hit('whoosh', 4.55, 0.22, 1.9);
    m.note('sub', 4.6, 'Db2', 1.35, 0.7);
    box(6.2, 'F#5+G5 . . . . E6', 0.2, 0.45);

    // the temper: a growl for Tusk, and "Oi!" on a kazoo, which is as near as anything gets to Snik's voice
    const b1 = m.shot(1);
    m.note('braam', b1 + 0.8, 'D1', 1.7, 0.8).note('power', b1 + 0.8, 'D2', 1.3, 0.6);
    m.seq('power', b1 + 2.25, 'D2 F2 A2 -', { step: 0.25, vol: 0.8 });
    m.drums(b1 + 2.25, { tom: 'xxX', kick: '..X' });
    m.seq('kazoo', b1 + 2.8, 'D5 A4 -', { step: 0.22, vol: 0.9 });

    // the far end of the lists: wind, a hoof, and a horn call far too grand for the pair of them. It cracks
    const b2 = m.shot(2);
    m.air(b2, 5, 420, 0.5);
    m.seq('brass', b2 + 0.75, 'C5 - - A4 F4 - - A4 G4 -', { step: 0.25, vol: 0.95 });
    m.seq('brass', b2 + 0.75, 'C4 - - A3 F3 - - A3 C4 -', { step: 0.25, vol: 0.55 });
    m.note('timpani', b2 + 0.75, 'F2', 1, 0.6).note('timpani', b2 + 1.75, 'F2', 1, 0.5).note('timpani', b2 + 2.75, 'C2', 0.6, 0.6);
    m.seq('kazoo', b2 + 3.3, 'G5 D6 F#5 . B5', { step: 0.11, vol: 0.6 });
    for (const i of [0, 1, 2]) m.hit('brush', b2 + 0.66 + i * 1.6, 0.9, 0.5).hit('stomp', b2 + 0.66 + i * 1.6, 0.3, 1.3);
    m.drums(b2 + 4, { snare: 'xxxX', tom: '..xx' }, { vol: 0.8 });

    // the charge, theirs and then everybody's: the tune climbs a step to the beat, and stops with one foot in the air
    const b3 = m.shot(3);
    ride(b3, 'D2 D2 C2 Bb1 C2');
    m.seq('power', b3 + 5, 'A1 A1', { step: 0.25, gate: 0.75, vol: 0.9 });
    m.seq('lead', b3, 'A5 - - F5 | D5 - - F5 | E5 - - C5 | F5 - - D5 | G5 - - E5 | A5 -', { step: 0.25, vol: 0.85 });
    m.seq('lead', b3, 'F5 - - D5 | A4 - - D5 | C5 - - A4 | D5 - - Bb4 | E5 - - C5 | E5 -', { step: 0.25, vol: 0.5 });
    m.drums(b3, { kick: 'xxxx xxxx xxxx xxxx xxxx x.', snare: '.... X... .... X... ..xx X.', ride: 'x.x. x.x. x.x. x.x. x.x. x.', crash: 'x... .... .... x' }, { vol: 0.95 });
    box(m.shot(4) + 3.1, 'C6 A5', 1, 0.7);

    // the blow: everything there is, at half the speed; and somebody small going a long way up and coming down
    const b5 = m.shot(5);
    m.hit('impact', b5, 1.2).hit('boom', b5, 1.1);
    m.note('braam', b5, 'D1', 3, 1);
    m.seq('power', b5, 'D2 - - - | Bb1 - C2 -', { step: 0.5, vol: 1 });
    m.seq('choir', b5, 'D4+A4+F5 - - - | D4+Bb4+F5 - E4+C5+G5 -', { step: 0.5, vol: 0.75 });
    m.drums(b5, { kick: 'X..xx..x', snare: '....X...', crash: 'X...x...' }, { step: 0.5 });
    m.seq('whistle', b5 + 2.2, 'E7 Eb7 D7 Db7 C7 B6 Bb6 A6 Ab6', { step: 0.2, vol: 0.45 });

    // the lens: a squeak down the glass, the gallop coming up behind it, and the brakes. One of them has none
    const b6 = m.shot(6);
    m.seq('square', b6 + 0.4, 'G6 . F#6 G6 F6 . E6 D#6 D6', { step: 0.13, vol: 0.25 });
    ride(b6, 'D2', 0.35);
    ride(b6 + 1, 'D2', 0.8);
    m.drums(b6, { kick: 'ooooxxxx', snare: '....x.xx' }, { vol: 0.8 });
    m.seq('kazoo', b6 + 2.1, 'E5 G5 A5 - - - - G5 F5 D5', { step: 0.2, vol: 0.8 });
    box(b6 + 4.3, 'C6 A5', 0.75, 0.8);

    // the flight: a wail, a change of mind, and the band up the scale after him. It ends on a very small noise
    const b7 = m.shot(7);
    m.seq('kazoo', b7, 'A5 F5 A5 F5 G5 E5 F5 D5', { step: 0.14, vol: 0.6 });
    m.seq('power', b7 + 1.25, '>D2 D2 D2 >F2 F2 F2 >G2 G2 G2 >A2 A2', { step: 0.25, gate: 0.8, vol: 0.9 });
    m.seq('lead', b7 + 1.25, 'D5 - - F5 - - G5 - - A5 -', { step: 0.25, vol: 0.7 });
    m.drums(b7 + 1.25, { kick: 'xxxxxxxxxxx', snare: 'X..X..X..xX' }, { vol: 0.9 });
    m.riser(b7 + 1.25, 2.75, 0.7);
    m.seq('pizz', b7 + 4.12, 'A3 C4 A3 <C4 <A3 <C4', { step: 0.12, vol: 0.5 });

    // the making up: the waltz where it left off, whatever is falling down behind it; every word he has, and then none
    const b8 = m.shot(8);
    box(b8, 'F5 A5', 1, 0.8);
    m.seq('tuba', b8 + 0.3, 'D2 C#2 C2 B1 Bb1 A1', { step: 0.2, vol: 0.7 });
    m.seq('kazoo', b8 + 2.65, 'F4 A4 D5 G#4 C#5 F5 E5 A4 C5 F#5 B4', { step: 0.13, vol: 0.95 });
    for (let i = 0; i < 5; i++) m.hit('pop', b8 + 2.9 + i * 0.24, 0.45, 1 + i * 0.12);
    box(b8 + 4.1, 'F5 A5 C6', 0.2, 0.7);
    m.seq('kazoo', b8 + 4.75, 'A4 C5', { step: 0.3, vol: 0.3 });
    m.hit('pop', b8 + 6, 0.5, 1.3);
    box(b8 + 6, 'F6', 1, 0.8);
    m.seq('power', b8 + 6.25, 'C2 C2 C2', { step: 0.25, gate: 0.8, vol: 0.9 });
    m.drums(b8 + 6.25, { snare: 'xxX', tom: 'xxx', kick: 'xxx' }, { vol: 0.9 });

    // the card: the waltz from beginning to end, by everyone; and the music box has the last word
    const e = m.shot('splash');
    m.hit('impact', e, 1).hit('boom', e, 0.8);
    m.seq('lead', e, 'C6 - A5 | F5 - A5 | G5 - E5 | F5 -', { step: 1, vol: 0.8 });
    m.seq('brass', e, 'C5 - A4 | F4 - A4 | G4 - E4 | F4+A4+C5 -', { step: 1, vol: 0.9 });
    ride(e, 'F2 F2 F2 D2 D2 D2 C2 C2 C2');
    m.drums(e, { kick: 'x.xx x.xx x.xx', snare: '.... x... X...', crash: 'x', ride: '.... x.x. x.x.' }, { times: 3 });
    m.hit('crash', e + 9, 1).hit('boom', e + 9, 0.9);
    m.note('choir', e + 9, 'A4+C5', 1.6, 0.6);
    m.seq('power', e + 9, 'F2 - - - F2 F2 >F2 -', { step: 0.25, vol: 1 });
    m.seq('pick', e + 9, 'F1 - - - F1 F1 >F1 -', { step: 0.25, vol: 0.9 });
    m.drums(e + 9, { kick: 'X...xxX', tom: '..xxxx', snare: '....xxX' });
    box(e + 11, 'C6 A5 . F5', 0.4, 0.8);
    m.hit('whoosh', e + 11.4, 0.2, 1.8);
  },

  splash: {
    len: 14 * B,
    side: 1,
    yaw: -0.95,
    cam: { fov: 30, dist: 4.62, aim: 1.46, up: 0.55 },
    look: { hemi: { sky: 0xf0f4ff, ground: 0xc0bcd0, intensity: 3 }, fill: { color: 0xd8e0ff, intensity: 1.4 } },
    colors: { bg: 0x4a2a1a, bg2: 0x24120c, slab: 0xff8a2a, slab2: 0xd8361a, name: 0xf4ffd0, name2: ACID, edge: 0x1c0e08, band: 0x1c0e08, tag: 0xfff0d0 },
    pattern: daisies,
    start(s, h) {
      h.pos.x = 0.14; // clear of the words
      s.sfx('roar', 0.4, 1.9);
    },
    play(s, t) {
      const p = s.card;
      if (s.ink.w < 62) s.cam.shift(0, 0.18); // in a squarer window the words are below: higher, and both faces are clear of them
      s.flag.visible = t >= 0.09; // for the first instant they are a black shape, and it would not be
      const up = ease.back(span(t, 0, 0.35));
      const paws = 0.1 * wob(t, 1.4);
      // the band stops, and there is still the flower. Snik has not noticed
      const melt = ease.io(span(t, 11 * B, 11.6 * B));
      p.eyes = melt > 0 ? 'shut' : 'fury';
      p.hot = 1 - melt;
      p.tusk = { pitch: -0.7 * up, rise: 0.22 * up, roll: 0.04, nod: 1 * up, turn: 0.5, tilt: -0.22 * melt, tail: 1.4, hooves: [[0.92, 0.62 * up + paws], [0.72, 0.36 * up - paws], [-0.52, 0], [-0.4, 0]] };
      p.snik = { up: 0.36, lean: 0.85, legs: [0, 0.25, 0.5], twist: 0.35, look: [0.35, -0.2, 0.1], jaw: 1, R: [-0.34, 1.05, 0], poleR: [-1, 0, -0.2], aim: [0.1, 1, -0.1], L: [0.12, -0.1, 0.5] };
    },
    after(s, t, dt, h) {
      hang(s.flag, h, 1, [-1.8, 0.4 + 0.2 * wob(t, 2), 0.4 * wob(t, 1.7)]);
    },
  },
};
