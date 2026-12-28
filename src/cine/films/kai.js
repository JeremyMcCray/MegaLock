// Kai's film. He waits for a wave in a deckchair, five hundred miles from any sea, and loses his ice
// lolly to the heat. What comes over the horizon is the horde. He rides it along its face and through
// the barrel, stops it where it stands as it rears up to break over everything, and helps himself to
// another lolly.

import * as THREE from 'three';
import { P, GEO, tinted, tris } from '../../geo.js';
import { buildGeo } from '../../enemies.js';
import { lit, outline } from '../../gfx.js';
import { skinOf } from '../../skins.js';
import { flat } from '../actor.js';
import { key, span, ease, lerp, clamp, arc, PI, TAU, mulberry32 } from '../kit.js';
import { sunAt, mood } from '../looks.js';
import { letters } from '../type.js';

const TEAL = 0x17b8c4;
const ICE = 0x12bcd6;
const CREAM = 0xfff2dc;
const WOOD = 0x9c6236;
const SAND = 0xe8a868;
const UP = new THREE.Vector3(0, 1, 0);
const BEAT = 60 / 176;

/** Sundown over the sand, the sun `up` degrees high on heading `yaw`. */
const dusk = (up, yaw, over = {}) =>
  mood(
    mood('dunes', {
      sun: { dir: sunAt(up, yaw), color: 0xffc890, intensity: 4.4, disc: 0xffe0a0, discPower: 14, size: 0.075 },
      hemi: { sky: 0xb8c8f0, ground: 0xd89a68, intensity: 1.7 },
      fill: { color: 0xffc8a0, intensity: 0.8 },
      sky: { top: 0x1a6f9e, mid: 0xf2a070 },
      fog: { color: 0xffb880, sun: 0xffd890, density: 0.0016, falloff: 0.02 },
      clouds: { cover: 0.36, lit: 0xffe0c0, shade: 0xd8806c, glow: 0.5 },
    }),
    over,
  );

// ------------------------------------------------------------------ the wave

// A wave cut across, a metre tall, as [forward, up] points from its back, over the crest and down
// the front: a swell, one about to break, and a barrel. The points of the three answer to each
// other, so a wave part of the way from one to the next is a wave too.
const CUTS = [
  [[-2.4, 0], [-1.7, 0.1], [-1.1, 0.28], [-0.55, 0.5], [-0.05, 0.6], [0.25, 0.57], [0.42, 0.5], [0.52, 0.43], [0.58, 0.38], [0.64, 0.33], [0.72, 0.27], [0.8, 0.21], [0.92, 0.15], [1.08, 0.09], [1.3, 0.04], [1.8, 0]],
  [[-2.4, 0], [-1.7, 0.16], [-1.05, 0.42], [-0.5, 0.74], [-0.02, 0.92], [0.2, 0.93], [0.36, 0.86], [0.42, 0.76], [0.34, 0.7], [0.24, 0.64], [0.14, 0.55], [0.06, 0.44], [0.05, 0.32], [0.14, 0.18], [0.4, 0.05], [1.0, 0]],
  [[-2.4, 0], [-1.7, 0.2], [-1.05, 0.5], [-0.5, 0.82], [0.02, 1.0], [0.45, 0.96], [0.8, 0.76], [0.96, 0.46], [0.86, 0.46], [0.68, 0.68], [0.38, 0.8], [0.05, 0.72], [-0.14, 0.46], [-0.1, 0.22], [0.16, 0.05], [0.8, 0]],
];
const LIP = 7 / 15; // how far round the end of the lip is
const N = 96;
/** The three as smooth curves, N steps long. */
const TAB = CUTS.map((pts) =>
  Array.from({ length: N + 1 }, (_, j) => {
    const n = pts.length - 1;
    const q = (j / N) * n;
    const i = Math.min(n - 1, Math.floor(q));
    const f = q - i;
    const [a, b, c, d] = [-1, 0, 1, 2].map((o) => pts[clamp(i + o, 0, n)]);
    return [0, 1].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * f + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * f * f + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * f * f * f));
  }),
);
const _c = [0, 0, 0, 0];
/** The wave broken as far as `b` (0 a swell, 2 a barrel), `u` of the way round: forward, up, and which way is out of it (always in the same array). */
function cut(b, u) {
  b = clamp(b, 0, 2);
  const s = Math.min(1, Math.floor(b));
  const q = clamp(u, 0, 1) * N;
  const i = Math.min(N - 1, Math.floor(q));
  const at = (j, m) => lerp(TAB[s][j][m], TAB[s + 1][j][m], b - s);
  const [x0, y0, x1, y1] = [at(i, 0), at(i, 1), at(i + 1, 0), at(i + 1, 1)];
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  _c[0] = lerp(x0, x1, q - i);
  _c[1] = lerp(y0, y1, q - i);
  _c[2] = (y0 - y1) / l;
  _c[3] = (x1 - x0) / l;
  return _c;
}
/** `u` for a point `k` (0..1) of the way round a barrel as a tape measure has it. */
const LEN = [0]; // how far round each step of the curve is
for (let i = 1; i <= N; i++) LEN.push(LEN[i - 1] + Math.hypot(TAB[2][i][0] - TAB[2][i - 1][0], TAB[2][i][1] - TAB[2][i - 1][1]));
function even(k) {
  let i = 0;
  while (i < N - 1 && LEN[i + 1] < k * LEN[N]) i++;
  return (i + (k * LEN[N] - LEN[i]) / (LEN[i + 1] - LEN[i])) / N;
}

/**
 * A wave is { half, run, tall, curl, line }: it lies along x, `half` metres either way, rolling
 * toward +z; tall(a, t), curl(a, t) and line(a, t) are its height, how far it has broken (as `cut`)
 * and where it stands, `a` metres along it at time t; `run` is how fast what it is made of goes by (m/s).
 * This is a point on it, `lift` metres off its skin: x, y, z, and how far the skin there tips over
 * from level toward +z.
 */
function on(w, t, a, u, lift = 0) {
  const [f, y, nf, ny] = cut(w.curl(a, t), u);
  const H = w.tall(a, t);
  return [a, y * H + ny * lift, w.line(a, t) + f * H + nf * lift, Math.atan2(nf, ny)];
}

const _col = new THREE.Color();
const _ice = new THREE.Color();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qt = new THREE.Quaternion();
const hues = (...list) => list.map((h) => new THREE.Color(h));

/** Creature `geo` turned to ice: the same shape, its colours on a ramp from deep water to snow, and lit a little from inside. */
export function frozen(geo) {
  const c = geo.attributes.color;
  const [deep, mid, pale] = hues(0x05506e, 0x1fb4d0, 0xe4fdff);
  for (let i = 0; i < c.count; i++) {
    const l = Math.sqrt(0.3 * c.getX(i) + 0.55 * c.getY(i) + 0.15 * c.getZ(i));
    if (l < 0.55) _col.lerpColors(deep, mid, l / 0.55);
    else _col.lerpColors(mid, pale, Math.min(1, (l - 0.55) / 0.4));
    c.setXYZ(i, _col.r, _col.g, _col.b);
  }
  geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(c.count).fill(0.34), 1));
  if (geo.attributes.aAnim) geo.attributes.aAnim.array.fill(0); // and it does not wriggle
  return geo;
}

/** A geometry upside down, as a mirror under its feet would show it. */
function flipped(geo) {
  geo.scale(1, -1, 1);
  const i = geo.index.array;
  for (let n = 0; n < i.length; n += 3) [i[n], i[n + 1]] = [i[n + 1], i[n]];
  return geo;
}

/** A sheet of points, `long` steps by `round`, for something else to put in their places. */
export function sheet(long, round, flip) {
  const g = new THREE.BufferGeometry();
  for (const [name, k] of [['position', 3], ['normal', 3], ['color', 3], ['aGlow', 1]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array((long + 1) * (round + 1) * k), k));
  const idx = [];
  for (let i = 0; i < long; i++)
    for (let j = 0; j < round; j++) {
      const a = i * (round + 1) + j;
      const b = a + round + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  g.setIndex(flip ? idx.reverse() : idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 500); // wherever that turns out to be
  return g;
}

/** `n` creatures of one kind in one mesh, cut from fewer triangles than s.mob's so that there can be hundreds. */
export function herd(s, geo, n, line) {
  geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
  const mesh = new THREE.InstancedMesh(geo, s.mobs.mat, n);
  for (let i = 0; i < n; i++) mesh.setColorAt(i, _col.set(0xffffff));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // it goes all over the place, and so does its line, which takes this from it
  mesh.count = 0;
  if (line) outline(mesh, s.mobs.line);
  return s.prop(mesh);
}

// what the wave is made of: how many of each, and which part of the way round it they keep to
const HORDE = [
  { type: 'grub', n: 540, from: 0, to: 1, size: 1 },
  { type: 'skitter', n: 100, from: 0.45, to: 1, size: 1 },
  { type: 'wisp', n: 320, from: 0.3, to: 0.62, size: 1.05 }, // the foam
];
const WIDE = 110; // the water under them: how many strips along, and round
const ROUND = 52;
const EVEN = Array.from({ length: ROUND + 1 }, (_, j) => even(j / ROUND));
const [SEA0, SEA1, ICE0, ICE1] = hues(0x2a0f40, 0xc0508a, 0x056c98, 0xc4fbff);

/**
 * The horde as a wave: every creature keeps its place in it, and the wave goes where it likes.
 * `up` -1 makes one that is only ever ice, and hangs upside down: another's reflection.
 */
class Breaker {
  constructor(s, up = 1) {
    this.up = up;
    const rnd = mulberry32(12);
    this.herds = HORDE.map(({ type, n }) => {
      const ice = frozen(buildGeo(type, 2.6));
      return up > 0 ? { live: herd(s, buildGeo(type, 2.6), n, true), ice: herd(s, ice, n, false) } : { ice: herd(s, flipped(ice), n, false) };
    });
    this.meshes = this.herds.flatMap((h) => Object.values(h));
    this.list = [];
    HORDE.forEach((h, kind) => {
      for (let i = 0; i < h.n; i++) {
        this.list.push({
          kind,
          // how far along it and round it: spread evenly, and not in rows
          v: ((i + 0.5) * 0.7548776662) % 1,
          k: lerp(h.from, h.to, ((i + 0.5) * 0.569840291) % 1),
          rank: i / h.n, // the last of them are the first to go when fewer are wanted
          size: h.size * (0.95 + rnd() * 0.4),
          turn: (rnd() - 0.5) * 0.9,
          phase: rnd() * TAU,
          out: rnd() * 0.25, // off the skin
          fall: kind === 2 && i % 4 === 0 ? rnd() : -1, // one wisp in four is spray: how far it has fallen
          vz: 1 + rnd() * 1.5, // and how fast it was thrown
        });
      }
    });
    this.water = s.prop(sheet(WIDE, ROUND, up < 0), { ink: false });
    this.parts = [this.water, ...this.meshes];
  }

  /**
   * Draw wave `w` as it is at time `t`. o:
   *   look           the point its creatures stare at
   *   cold(x, y, z)  0 where it is alive, 1 where it is ice, and between them where the cold is striking
   *   shy            a point they shrink away from, so that whoever is there can be seen
   *   from, to       the stretch of the way round that has creatures on it: less of its back, or of its
   *                  foot, leaves more of them for the rest
   *   size, many     how big they are, and how much of the horde is wanted (0..1)
   *   high           how far off the ground the whole of it is
   */
  draw(w, t, { look, cold = () => 0, shy = null, from = 0.2, to = 0.985, size = 1, many = 1, high = 0 }) {
    const { half } = w;
    const run = (w.run || 0) * t;
    if (this.from !== from || this.to !== to) {
      Object.assign(this, { from, to });
      for (const c of this.list) c.u = even(lerp(from, to, c.k));
    }
    for (const mesh of this.meshes) mesh.count = 0;
    for (const c of this.list) {
      if (c.rank > many) continue;
      const a = ((((c.v + run / (2 * half)) % 1) + 1) % 1) * 2 * half - half;
      const H = w.tall(a, t);
      if (H < 0.4) continue;
      const curl = w.curl(a, t);
      let [f, y, nf, ny] = cut(curl, c.u);
      const out = c.out * size;
      let [py, pz] = [Math.max(0, y * H + ny * out), w.line(a, t) + f * H + nf * out];
      if (c.fall >= 0 && curl > 1.5) {
        // thrown off the end of the lip, and falling
        [f, y] = cut(curl, LIP);
        const q = ((c.fall + t * 0.9) % 1) * 0.8;
        [py, pz] = [y * H + 1 - 9 * q * q - q, w.line(a, t) + f * H + q * c.vz];
        [nf, ny] = [0, 1];
        if (py < 0) continue;
      }
      const room = shy ? span(Math.hypot(a - shy.x, py - shy.y, pz - shy.z), 1, 2) : 1;
      if (room < 0.3) continue;
      _p.set(a, py + high, pz);
      const ice = cold(a, py, pz);
      // standing half out from the skin and half up, facing what they stare at
      _y.set(0, ny * 0.5 + 0.5, nf * 0.5).normalize();
      _z.set(look[0] - a, look[1] - py - high, look[2] - pz).normalize();
      _z.addScaledVector(_y, -_z.dot(_y)).normalize();
      _q.setFromRotationMatrix(_m.makeBasis(_x.crossVectors(_y, _z), _y, _z)).multiply(_qt.setFromAxisAngle(UP, c.turn));
      if (ice < 1) _p.y += Math.abs(Math.sin(t * 9 + c.phase)) * 0.12 * size;
      const mesh = this.herds[c.kind][ice >= 1 ? 'ice' : 'live'];
      const i = mesh.count++;
      _m.compose(_p, _q, _s.setScalar(c.size * room * Math.min(size, H / 3)));
      if (this.up < 0) for (const e of [1, 4, 6, 9, 13]) _m.elements[e] *= -1; // under the ground, upside down
      mesh.setMatrixAt(i, _m);
      // deep in the hollow, bright on the crest
      const k = lerp(0.35, 1.12, clamp(y, 0, 1) * 0.6 + clamp((ny + nf * 0.4) * 0.5 + 0.5, 0, 1) * 0.4);
      mesh.setColorAt(i, ice >= 1 ? _col.setRGB(k * k * 1.1, lerp(0.55, 1, k), lerp(0.75, 1.02, k)) : _col.setRGB(lerp(0.7, 1, k), lerp(0.6, 1, k), lerp(0.8, 1, k)));
      if (this.up < 0) mesh.setColorAt(i, _col.multiplyScalar(0.7));
      const st = mesh.geometry.attributes.aState.array;
      st[i * 3] = c.phase + t * 12;
      st[i * 3 + 1] = ice > 0 && ice < 1 && !shy ? 1 : 0; // white as it is struck; but not where white hair would be lost among them
    }
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = mesh.geometry.attributes.aState.needsUpdate = true;
    // the water, striped as it runs up the face and over
    const { position, normal, color, aGlow } = this.water.geometry.attributes;
    let n = 0;
    for (let i = 0; i <= WIDE; i++) {
      const a = lerp(-half, half, i / WIDE);
      const [H, b, z] = [w.tall(a, t), w.curl(a, t), w.line(a, t)];
      for (let j = 0; j <= ROUND; j++, n++) {
        const [f, y, nf, ny] = cut(b, EVEN[j]);
        // the skin lies a little under their feet, and its foot comes to a ragged edge on the sand
        const sink = Math.min(0.3 * size, H * 0.1);
        const s = a - run + EVEN[j] * 9;
        const shore = EVEN[j] > 0.9 ? span(EVEN[j], 0.9, 1) * H * (0.06 * Math.sin(s * 0.9) + 0.05 * Math.sin(s * 2.3)) : 0;
        normal.setXYZ(n, 0, this.up * ny, nf);
        position.setXYZ(n, a, this.up * (Math.max(0.15 * (1 - span(EVEN[j], 0.98, 1)), y * H - ny * sink) + high), z + f * H - nf * sink + shore);
        const ice = cold(a, y * H, z + f * H);
        const stripe = 0.5 + 0.5 * Math.sin(s * 1.9 + Math.sin(s * 0.7) * 1.6);
        const k = (much) => clamp(y * 0.7 + stripe * much - 0.2, 0, 1);
        _col.lerpColors(SEA0, SEA1, k(0.4)).lerp(_ice.lerpColors(ICE0, ICE1, k(0.6)), ice);
        color.setXYZ(n, _col.r, _col.g, _col.b);
        aGlow.setX(n, lerp(0.12, 0.5, ice));
      }
    }
    for (const at of [position, normal, color, aGlow]) at.needsUpdate = true;
  }
}

const PATH = 90; // steps along it
const ACROSS = [-1, -0.72, 0, 0.72, 1]; // and points from edge to edge
/** The path of ice he leaves behind him, for `wake` to lay. */
function path() {
  const g = sheet(PATH, ACROSS.length - 1);
  const [edge, mid] = hues(0x1fb8d8, 0xd4f8ff);
  for (let n = 0; n < g.attributes.color.count; n++) {
    const c = Math.abs(ACROSS[n % ACROSS.length]) === 1 ? edge : mid;
    g.attributes.color.setXYZ(n, c.r, c.g, c.b);
    g.attributes.aGlow.setX(n, 0.3);
  }
  return g;
}

/**
 * Lay the path of ice that somebody who is `a0` along wave `w` has left on it, from a point under them
 * and wider the older it is. They have been riding for `since` seconds, and were u(back) of the way
 * round it `back` seconds ago. Gives back how near the path a place is, as `cold` for Breaker.draw.
 */
function wake(s, w, t, a0, u, since = Infinity) {
  const long = clamp(since, 0.001, (w.half - a0) / w.run);
  const { position, normal } = s.path.geometry.attributes;
  const steps = [];
  for (let i = 0; i <= PATH; i++) {
    const back = (i / PATH) * long;
    const a = a0 + back * w.run;
    const at = u(back);
    const [, y0, z0] = on(w, t, a, at - 0.01);
    const [, y1, z1] = on(w, t, a, at + 0.01);
    const metre = 0.02 / Math.hypot(y1 - y0, z1 - z0); // of the way round, just here
    const wide = (0.45 * span(back, 0, 0.12) + back * 1.5) * span(since - back, 0, 0.1); // either side of its middle
    steps.push([a, (y0 + y1) / 2, (z0 + z1) / 2, wide]);
    const from = a - w.run * t; // where it was made: its edge is ragged, and stays as it froze
    ACROSS.forEach((k, j) => {
      const rough = 1 + 0.2 * Math.sin(from * 2.3 + k) + 0.13 * Math.sin(from * 6.1 + k * 2);
      const p = on(w, t, a, at + k * wide * rough * metre, 0.07);
      const n = i * ACROSS.length + j;
      position.setXYZ(n, p[0], p[1], p[2]);
      normal.setXYZ(n, 0, Math.cos(p[3]), Math.sin(p[3]));
    });
  }
  position.needsUpdate = normal.needsUpdate = true;
  return (a, y, z) => {
    const p = steps[Math.round(clamp((a - a0) / w.run / long, 0, 1) * PATH)];
    return (1 - span(Math.hypot(a - p[0], y - p[1], z - p[2]) - p[3], 0, 0.7)) * span(a - a0, 0, 1.2);
  };
}

/** What the cold hangs on wave `w`: icicles along its lip, and under them their reflections; and glints that come and go over it with the time. */
function rime(s, w, t) {
  const rnd = mulberry32(5);
  for (let i = 0; i < 150; i++) {
    const a = lerp(-w.half, w.half, (i + rnd() * 0.8) / 150);
    const [long, u, turn] = [0.4 + rnd() ** 3 * 2.4, LIP + rnd() * 0.05, rnd() * TAU];
    if (w.curl(a, 0) < 1.2) continue;
    const [x, y, z] = on(w, 0, a, u, -0.2);
    for (const up of [1, -1]) s.batch.add('icicle', x, y * up, z, 0.35 + long * 0.22, long, 0.35 + long * 0.22, up > 0 ? PI : 0, turn, 0);
  }
  for (let i = 0; i < 16; i++) {
    const n = Math.floor(t * 1.4 + i * 0.37); // a new place each time it goes out
    const r = mulberry32(n * 31 + i * 977);
    const [x, y, z] = on(w, 0, lerp(-w.half, w.half, r()), 0.28 + r() * 0.3, 0.9);
    const k = arc((t * 1.4 + i * 0.37) % 1) ** 3 * (0.8 + r() * 1.4);
    s.batch.add('glint', x, y, z, k, k, k, 0, r() * PI, t * 0.8);
  }
}

/** A low sun seen in the ice, as bars of light under the horizon: to stand FAR_OFF metres away, its middle under the sun's. */
const FAR_OFF = 300;
function shine() {
  const deg = FAR_OFF * (PI / 180);
  return Array.from({ length: 14 }, (_, i) => {
    const down = 1.1 + i * 0.95; // degrees under the horizon
    const round = Math.sqrt(Math.max(0, 1 - ((down - 5) / 4.4) ** 2)) * 8.6;
    return P(GEO.box, 0xffffff, Math.sin(i * 2.1) * 0.35 * deg, -down * deg, 0, Math.max(round, 2.6 + Math.sin(i * 5) * 1.2) * deg, (0.72 - i * 0.03) * deg, 0.1);
  });
}

// ------------------------------------------------------------------ the beach

/** A bar from a to b. */
export function bar(color, a, b, w) {
  const d = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a));
  const l = d.length();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return P(GEO.box, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, l, w, null, e.x, e.y, e.z);
}

/** A striped deckchair facing +z. */
function deckchair() {
  const parts = [];
  for (const x of [-0.34, 0.34]) parts.push(bar(WOOD, [x, 0, 0.62], [x, 1.1, -0.64], 0.05), bar(WOOD, [x * 0.9, 0, -0.5], [x * 0.9, 0.48, 0.52], 0.045));
  for (const [y, z] of [[1.08, -0.62], [0.46, 0.5], [0.06, 0.58], [0.05, -0.46]]) parts.push(bar(WOOD, [-0.36, y, z], [0.36, y, z], 0.048));
  const sling = [[1.1, -0.61], [0.7, -0.4], [0.4, -0.14], [0.31, 0.1], [0.38, 0.34], [0.48, 0.5]]; // [up, forward]
  sling.slice(1).forEach(([y, z], i) => {
    const [y0, z0] = sling[i];
    for (let k = 0; k < 6; k++) parts.push(P(GEO.box, k % 2 ? CREAM : TEAL, (k - 2.5) * 0.1, (y + y0) / 2, (z + z0) / 2, 0.1, 0.024, Math.hypot(y - y0, z - z0) * 1.08, null, Math.atan2(y0 - y, z - z0)));
  });
  return parts;
}

/** The canvas of a parasol whose foot is at the origin: ten panels turquoise and cream by turns, each with a point of hem. */
function canopy() {
  const pos = [];
  const colors = [];
  const glow = [];
  const at = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const face = (hue, shine, ...v) => {
    const c = _col.set(hue);
    for (const p of v) {
      pos.push(...p);
      colors.push(c.r, c.g, c.b);
      glow.push(shine);
    }
  };
  for (let i = 0; i < 10; i++) {
    const [a, b] = [(i / 10) * TAU, ((i + 1) / 10) * TAU];
    const hue = i % 2 ? CREAM : TEAL;
    const [top, a1, b1, a2, b2, hem] = [[0, 2.62, 0], at(a, 0.8, 2.44), at(b, 0.8, 2.44), at(a, 1.4, 2.12), at(b, 1.4, 2.12), at((a + b) / 2, 1.42, 1.9)];
    for (const [p, q, r] of [[top, b1, a1], [a1, b1, a2], [b1, b2, a2], [a2, b2, hem]]) {
      face(hue, 0, p, q, r);
      face(hue, 0.4, p, r, q); // the sun comes through the canvas
    }
  }
  const canvas = tris(pos, colors);
  canvas.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(glow), 1));
  return canvas;
}

/** `text` painted on a board, its letters `size` metres tall, centred on x = 0 with its feet at `y`, facing +z. */
function painted(text, size, y, z, color) {
  const list = letters(text, size, 0.4);
  const wide = list[list.length - 1].x + list[list.length - 1].w;
  return list
    .filter((l) => l.contours.length)
    .map((l) => {
      const [out, ...holes] = l.contours.map((c) => Array.from({ length: c.length / 2 }, (_, i) => new THREE.Vector2(c[i * 2], c[i * 2 + 1])));
      const shape = new THREE.Shape(out);
      shape.holes = holes.map((h) => new THREE.Path(h));
      return tinted(new THREE.ShapeGeometry(shape), color, new THREE.Matrix4().makeTranslation(-wide / 2, y, z));
    });
}

/** The way to the sea. */
function signpost() {
  const plank = new THREE.Shape([[-0.8, 0], [0.62, 0], [0.98, 0.34], [0.62, 0.68], [-0.8, 0.68]].map(([x, y]) => new THREE.Vector2(x, y)));
  return [
    bar(WOOD, [0, 0, -0.05], [0, 2.1, -0.05], 0.1),
    tinted(new THREE.ExtrudeGeometry(plank, { depth: 0.05, bevelEnabled: false }), 0xc98f58, new THREE.Matrix4().makeTranslation(0, 1.32, 0)),
    ...painted('SEA', 0.29, 1.64, 0.054, 0x1a4a5e),
    ...painted('500 MILES', 0.17, 1.4, 0.054, 0x1a4a5e),
  ];
}

/** An ice lolly, without its stick: the stick's top is at the origin. */
const lolly = () => [
  P(GEO.box, ICE, 0, 0.13, 0, 0.17, 0.24, 0.08, { glow: 0.2 }),
  P(GEO.cyl12, ICE, 0, 0.25, 0, 0.17, 0.08, 0.17, { glow: 0.2 }, PI / 2),
  P(GEO.box, 0xeafeff, -0.035, 0.15, 0.041, 0.02, 0.22, 0.006, { glow: 0.6 }),
  P(GEO.box, 0xeafeff, 0.035, 0.15, 0.041, 0.02, 0.22, 0.006, { glow: 0.6 }),
];
const stick = () => [P(GEO.box, 0xf0cf98, 0, 0, 0, 0.042, 0.3, 0.016), P(GEO.cyl12, 0xf0cf98, 0, 0.15, 0, 0.042, 0.016, 0.042, null, PI / 2)];

/** A grin, all teeth, to go over Kai's lazy mouth. */
export const grin = () => [
  P(GEO.box, 0x5a2430, 0, 0, 0, 0.15, 0.07, 0.01),
  P(GEO.box, 0xffffff, 0, 0.004, 0.006, 0.13, 0.05, 0.01, { glow: 0.35 }),
];

/** A thumb and a little finger, `skin` coloured, to stick out either side of a fist: hang loose. */
const shaka = (skin) => [P(GEO.box, skin, 0, -0.31, 0.12, 0.05, 0.055, 0.14, null, 0.5), P(GEO.box, skin, 0, -0.33, -0.11, 0.042, 0.045, 0.13, null, -0.6)];

const LAP = 2.2;
/** Wind-ribbed sand to lay on the floor, `w` by `d` metres. Its ribs lie across x, LAP apart: moved a LAP along it looks the same. */
function ribbed(w, d) {
  const [nx, nz] = [Math.round((w / LAP) * 8), 22];
  const g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const edge = Math.min(1, (d / 2 - Math.abs(z)) / 8, (w / 2 - Math.abs(x)) / 12);
    const k = Math.sin((x / LAP) * TAU + Math.sin(z * 0.23) * 2.2 + Math.sin(z * 0.61) * 0.8);
    p.setY(i, 0.012 + (k * 0.5 + 0.5) ** 1.6 * 0.11 * edge);
    _col.set(SAND).multiplyScalar(1 + (k * 0.12 - 0.02) * edge);
    col.set([_col.r, _col.g, _col.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ Kai

/** Kai as he comes, for a new shot: whatever the last one left on him is off. */
export function fresh(h) {
  Object.assign(h, { auto: false, plant: true, state: '', onPose: null });
  h.pm.group.rotation.z = 0;
  h.shade(null);
  h.s.lamp.on = false;
  return h.pose(null).hand('L', null).hand('R', null).look();
}

/** The stick upright in a fist at `p`, and the treat on the end of it. */
function onStick(s, p) {
  s.stick.position.copy(p).y += 0.12;
  s.treat.position.copy(p).y += 0.24;
}

/** The lamp on him, from `off` metres away. */
function lamp(s, off, power) {
  s.lamp.on = true;
  s.lamp.power = power;
  s.lamp.at.copy(s.hero.pos).y += 1;
  s.lamp.from.copy(s.hero.pos).add(_p.fromArray(off));
}

/** The legs of somebody riding a board, `k` (0..1) of the way down to sitting on their heels. */
export const crouch = (k) => ({ drop: lerp(0.15, 0.43, k), legL: lerp(0.42, 1.1, k), legR: lerp(0.42, 1.1, k), kneeL: lerp(0.95, 2, k), kneeR: lerp(0.95, 2, k) });

/** Up on wave `w`, `a` along and `u` round: going to the left, and tipped to lie to its face. */
function ride(h, w, t, a, u) {
  const [x, y, z, lean] = on(w, t, a, u, 0.1);
  h.pos.set(x, y, z);
  h.vel.set(-9, 0, 0);
  h.pm.group.rotation.z = -lean * 0.7;
}

/** How many times something that comes `rate` times a second came in the last `dt`. */
export const ticks = (t, dt, rate) => Math.floor(t * rate) - Math.floor((t - dt) * rate);

/** What his board throws up behind it. */
function spray(s, t, dt) {
  const { x, y, z } = s.hero.pos;
  for (let i = ticks(t, dt, 170); i > 0; i--)
    s.fx.puff(x + 0.8 + s.rnd() * 0.5, y + 0.1 + s.rnd() * 0.2, z, s.rnd() < 0.5 ? 0xffffff : 0x9ff0f8, 7 + s.rnd() * 8, 1 + s.rnd() * 6, 0.5 + s.rnd() * 3.5, 0.45, 12, 0.15 + s.rnd() ** 3 * 0.7);
}

/** His camp at (x, z), the chair facing heading `yaw`. */
function pitchCamp(s, x, z, yaw) {
  for (const g of s.camp) {
    g.position.set(x, 0, z);
    g.rotation.y = yaw + PI;
  }
}

/** Kai in his deckchair, facing heading `yaw`: a lolly stick in his right fist, `lazy` or not a hand behind his head, and his board stood in the sand beside him. */
function lounge(s, yaw, lazy) {
  pitchCamp(s, 0, 0, yaw);
  const h = fresh(s.hero).place(0, 0, yaw, 0.05);
  h.plant = false;
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  h.onPose = (r) => {
    // stuck in the sand, whatever he does
    h.pm.group.updateMatrixWorld();
    r.board.position.copy(h.pm.group.worldToLocal(_p.set(1.3 * cos - 0.6 * sin, 0.8, -1.3 * sin - 0.6 * cos)));
    r.board.rotation.set(-PI / 2 + 0.1, 0.1, PI);
  };
  h.pose({ lean: -0.72, drop: 0.44, legL: 0.98, kneeL: 1.05, legR: 1.2, kneeR: 1.5, splay: 0.16, armL: 0.2, elbL: 0.4, twist: 0, head: 0.1 }, 1, 40);
  if (lazy) h.hand('L', [0.16, 0.12, -0.2], { space: 'head', pole: [1, 0.3, -0.2] });
  return h.hand('R', [-0.38, 0.5, 0.42]).settle();
}

// ------------------------------------------------------------------ the film

const NOON = dusk(24, PI + 0.55, {
  sun: { color: 0xffe8c0, intensity: 4 },
  hemi: { sky: 0xb0e0ff, ground: 0xe8a068, intensity: 1.5 },
  sky: { top: 0x0f86b0, mid: 0x58c8d8 },
  fog: { color: 0xa8e0dc, sun: 0xffe8c0, density: 0.0012 },
  clouds: { cover: 0.3, lit: 0xffffff, shade: 0xc8dce0 },
  grade: { saturation: 1.2 },
});

// the waves, as `on` reads them

/** Over the horizon. */
const FAR = {
  half: 34,
  tall: (a, t) => lerp(0.8, 15, ease.io(span(t, 0.5, 2.05))) * (0.9 + 0.1 * Math.sin(a * 0.21 + 1)),
  curl: (a, t) => lerp(0, 0.75, ease.in(span(t, 0.9, 2))),
  line: (a, t) => lerp(-92, -62, span(t, 0, 2)) + Math.sin(a * 0.12) * 1.5,
};
/** The one he rides: low ahead of him, on the left, and breaking behind. */
const FACE = {
  half: 18,
  run: 15,
  tall: (a, t) => lerp(5, 7.2, ease.io(span(t, 0.5, 1.7))) * lerp(0.35, 1, ease.io(span(a, -18, 3))),
  curl: (a, t) => lerp(0.75, 2, ease.io(span(a + 4 * ease.io(span(t, 1.5, 2.7)), 0, 7))),
  line: () => -5,
};
/** The inside of it. */
const TUBE = { half: 24, run: 17, tall: () => 8, curl: () => 2, line: () => 0 };
/** Up on its hind legs, to break over everything. */
const REAR = {
  half: 26,
  run: 3,
  tall: (a, t) => lerp(7, 15.5, ease.io(span(t, 0, 1.3))) * lerp(1, 0.1, ease.io(span(Math.abs(a), 5, 26))),
  curl: (a, t) => lerp(0.7, 2, ease.io(span(t, 0.1, 1.36))) * lerp(1, 0.4, ease.io(span(Math.abs(a), 8, 22))),
  line: (a, t) => lerp(-20, -9, ease.out(span(t, 0, 1.36))) + a * a * 0.012,
};
/** The same, stopped, and seen along its length. */
const STILL = {
  half: 26,
  tall: (a) => 14 * lerp(0.12, 1, ease.io(span(a, -24, -3))) * lerp(1, 0.72, span(a, 4, 26)),
  curl: (a) => lerp(0.4, 2, ease.io(span(a, -16, -2))),
  line: () => 0,
};
/** What there is of it behind his deckchair. */
const CAVE = { half: 16, tall: () => 7, curl: () => 2, line: () => -5.5 };
/** And a little one, for the card. */
const CARD = { half: 4.4, tall: (a) => 2.3 - 0.2 * a, curl: () => 1.45, line: () => -0.5 };

/** The way he goes over FACE from when he is up: where he is along it, and round it. */
const TRACK = {
  a: (t) => lerp(0, -3, span(t, 1.2, 2.7)),
  u: (t) => key(t, [[0.8, 0.95], [1.45, 0.79], [2.05, 0.91], [2.7, 0.8]]),
};
const SNAP = 4 * BEAT; // when the board comes down
const WEST = PI / 2 + 0.2; // which way the sun is when all is still
const REACH = 0.2; // how far over his stick his next lolly hangs
const NOSE_UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -PI / 2);

export default {
  id: 'kai',
  name: 'KAI\nFROST',
  line: 'HANGS TEN BELOW!',
  bpm: 176,
  set: { floor: { color: SAND, r: 850 }, look: dusk(12, PI + 0.6) },

  build(s) {
    s.sea = new Breaker(s);
    s.under = new Breaker(s, -1);
    s.shine = s.prop(shine(), { mat: flat(0xffe0a8, 5) });
    s.path = s.prop(path(), { ink: false });
    const parasol = s.prop([P(GEO.cyl, CREAM, 0, 1.3, 0, 0.055, 2.62, 0.055), P(GEO.ico, TEAL, 0, 2.66, 0, 0.12, 0.12, 0.12)], { at: [1.3, 0, 0.7] });
    parasol.add(new THREE.Mesh(canopy(), s.mat));
    parasol.rotation.z = 0.12;
    const camp = [s.prop(deckchair(), { yaw: PI }), parasol, s.prop(signpost(), { at: [2.35, 0, 0.5], yaw: PI + 0.22 })];
    s.camp = [new THREE.Group().add(...camp)];
    s.camp.push(s.camp[0].clone()); // and as the ice shows it
    s.camp[1].scale.y = -1;
    for (const g of s.camp) s.prop(g);
    s.beach = [s.camp[0], ...camp]; // to be seen, a thing has to be named as well as the group it is in
    s.sand = s.prop(ribbed(110, 60), { mat: lit({ key: 'kaisand', toon: false }) });
    s.lolly = s.prop(lolly());
    s.stick = s.prop(stick());
    s.treat = s.prop(frozen(buildGeo('grub')));
    s.chew = s.prop(stick(), { ink: false }); // the stick again, in the corner of his mouth
    s.hero.attach('head', s.chew, [-0.07, 0.07, 0.24], [PI / 2 - 0.2, 0, 0.5]);
    for (const h of [s.hero, s.star]) h.rig.board.scale.set(1.15, 1, 1.35); // as long as he is tall
    s.lamp = s.spot({ angle: 0.16, color: 0xfff4e0, power: 7, beam: 0 }); // a light that keeps to Kai
    s.grin = s.prop(grin(), { ink: false });
    s.hero.attach('head', s.grin, [0.01, 0.085, 0.168]);
    // what the figure on the card has: a grin of its own, and a hand that says hang loose
    const skin = skinOf('kai', s.hero.pm.skin);
    s.cheer = [s.prop(grin(), { ink: false }), s.prop(shaka({ ...s.ch.look, ...(skin && skin.look) }.skin))];
    s.star.attach('head', s.cheer[0], [0.01, 0.085, 0.168]);
    s.star.attach('foreR', s.cheer[1]);
  },

  shots: [
    // ---- the wait: too hot for ice lollies
    {
      beats: 8,
      start(s) {
        s.light(NOON);
        s.only(s.hero, s.beach, s.sand, s.lolly, s.stick);
        lounge(s, PI, true);
      },
      cues: [
        [1.36, (s) => {
          const p = s.lolly.position;
          s.fx.burst(p.x, 0.1, p.z, ICE, 12, 1.4, 0.4, 6, 1, 0.16);
          s.hit('pop', 0.9, 0.55);
        }],
      ],
      play(s, t) {
        // to the bare stick, and then to us
        s.hero.look(key(t, [[1.7, 0], [1.9, -0.62], [2.3, -0.62], [2.5, 0.06]]), key(t, [[1.7, 0], [1.9, -0.1], [2.3, -0.1], [2.5, 0.08]]));
        const near = ease.back(span(t, 1.4, 1.68));
        const creep = span(t, 0, 1.4) * 0.8 + span(t, 1.6, 2.8) * 0.12;
        s.cam.set([lerp(0.35, 0.15, near), lerp(1.0, 1.12, near), lerp(-6.6 + creep, -3.2 + creep * 0.6, near)], [lerp(0.85, 0.02, near), lerp(1.2, 1.12, near), 0], lerp(33, 25, near));
      },
      after(s, t) {
        const p = s.hero.point('foreR', [0, -0.3, 0]);
        onStick(s, p);
        s.stick.rotation.set(0.1, 0, -0.12);
        // off it slides, and down
        const q = Math.max(0, t - 1.0);
        s.lolly.position.copy(p).add(_p.set(q * 0.2, 0.2 - 12 * q * q, 0));
        s.lolly.rotation.set(0.1, 0, -0.12 - q * 1.4);
        const splat = span(t, 1.34, 1.42);
        if (splat > 0) s.lolly.position.y = 0.02;
        s.lolly.scale.set(1 + splat * 0.9, 1 - splat * 0.75, 1 + splat * 1.2);
      },
    },

    // ---- the set: the same chair at the end of the day, and something on the horizon
    {
      beats: 6,
      start(s) {
        s.light(dusk(4.2, PI + 0.016, { sun: { intensity: 2.6, size: 0.07, disc: 0xffd890, discPower: 9 }, hemi: { sky: 0x9a90d8, ground: 0xb06848, intensity: 0.9 }, fill: { intensity: 0.25 }, sky: { mid: 0xf08048 }, fog: { color: 0xf0905c, sun: 0xffb060 } }));
        s.only(s.hero, s.beach, s.sand, s.stick, s.sea.parts);
        lounge(s, PI, false);
      },
      play(s, t, dt) {
        const h = s.hero;
        if (t > 0.6) {
          // up, and a hand on his board
          h.plant = true;
          h.pose({ lean: 0, legL: 0.12, legR: -0.1, splay: 0.14, armR: 0.35, elbR: 1.3, sprR: 0.15, elbL: 0.25 }, 1, 11).hand('R', null);
          h.hand('L', [-1.14, 1.2, 0.5], { space: 'world', w: ease.io(span(t, 0.7, 1.05)) });
          const k = ease.io(span(t, 0.6, 1.0));
          h.pos.set(-0.62 * k, 0.05 + 0.03 * k, 0.2 * k);
        }
        s.sea.draw(FAR, t, { look: [0, 3, 20], from: 0.05 });
        for (let i = ticks(t, dt, 50); i > 0; i--) s.fx.dust((s.rnd() - 0.5) * 50, 0.4, FAR.line(0, t) + 22, 1, 3, 3, 5, 1.2);
        s.cam.set([0.42, 0.5, lerp(24, 22.4, span(t, 0, 2))], [0.2, 3.1, -40], 15);
      },
      after(s) {
        onStick(s, s.hero.point('foreR', [0, -0.3, 0]));
      },
    },

    // ---- he paddles, he is up, and away along the face of it with the curl behind him
    {
      beats: 8,
      start(s) {
        s.light(dusk(24, 0.5));
        s.only(s.hero, s.grin, s.sea.parts, s.path, s.sand);
        fresh(s.hero).place(0, 4.4, 0);
        s.hero.onPose = (r) => {
          r.board.position.set(0, 0.045, 0.6 * (1 - span(s.t, 0.8, 1)));
          r.board.rotation.set(0, 0, 0);
        };
      },
      cues: [
        [0.1, (s) => s.sfx('slide', 0.35)],
        [0.45, (s) => s.sfx('slide', 0.35, 1.1)],
        [0.8, (s) => s.sfx('dashjump', 0.6)],
        [1.0, (s) => s.sfx('dash', 0.5)],
        [1.9, (s) => s.sfx('slide', 0.7, 0.9)],
      ],
      play(s, t, dt) {
        const h = s.hero;
        s.sand.position.x = (t * FACE.run) % LAP;
        const up = ease.io(span(t, 0.8, 1.2));
        if (t < 0.8) {
          const stroke = (o) => 1.5 + 1.5 * Math.cos(t * 13 + o);
          h.state = 'RUN';
          h.flip = PI / 2 - 0.12;
          h.pos.set(0, 0.16, 4.4);
          h.yaw = 0;
          h.pose({ lean: 0, drop: 0.62, legL: 0, legR: 0, kneeL: 0.1, kneeR: 0.1, armL: stroke(0), armR: stroke(PI), elbL: 0.3, elbR: 0.3, head: -0.95, twist: 0 }, 1, 40);
          for (let i = ticks(t, dt, 26); i > 0; i--) s.fx.dust((s.rnd() - 0.5) * 1.6, 0.1, 5.2, 1, 1.4, 1.3, 0.5, 0.5);
        } else {
          h.state = 'SURF';
          h.flip = (PI / 2 - 0.12) * (1 - ease.out(span(t, 0.8, 0.98)));
          const low = key(t, [[0.95, 0.1], [1.3, 0.55], [1.7, 0.3], [2.05, 0.75], [2.6, 0.35]]);
          h.pose({ ...crouch(low), lean: 0.1, armL: 0.5, sprL: 1.25, elbL: 0.25 }, 1, 18);
          ride(h, FACE, t, TRACK.a(t), TRACK.u(t));
          h.pos.lerp(_p.set(0, 0.16, 4.4), 1 - up);
          h.yaw = (-PI / 2) * up;
          h.pm.group.rotation.z *= up;
          h.look(0.75 * up, 0.05, 0);
          // his right hand on the heads going by
          const at = on(FACE, t, TRACK.a(t) + 1.0, TRACK.u(t) - 0.06, 1.1);
          h.hand('R', at.slice(0, 3), { space: 'world', w: up });
        }
        // what his board goes over is ice, and stays so
        s.sea.draw(FACE, t, {
          look: [-8, 3, 14],
          shy: t < 0.8 ? null : h.pos,
          from: 0.33,
          to: 0.85,
          size: 0.56,
          cold: wake(s, FACE, t, TRACK.a(t), (back) => TRACK.u(t - back), t - 0.95),
        });
        if (t > 0.95) spray(s, t, dt);
        // the lens leads him up off the sand, and then draws back until all of the wave is in it
        const k = ease.io(span(t, 1.15, 2.6));
        const [x, y, z] = [h.pos.x, lerp(h.pos.y, 2.0, k), h.pos.z];
        const off = key(t, [[0.75, [0.6, 0.34, 3.1]], [0.95, [-0.8, 0.5, 3.9], 'out'], [1.25, [-2.6, 0.5, 3.9]], [2.65, [-4.6, 0, 10.4]]]);
        const to = key(t, [[0.75, [0, 0.84, -4.4]], [0.95, [0.1, 1.05, 0], 'out'], [1.25, [0.3, 1.0, 0]], [2.65, [1.7, 2.2, -3]]]);
        s.cam.set([x + off[0], y + off[1], z + off[2]], [x + to[0], y + to[1], z + to[2]], 46);
        s.cam.hand = 1;
        s.speed = 0.35 * up;
      },
    },

    // ---- through the barrel, with every one of them watching
    {
      beats: 4,
      start(s) {
        s.light(dusk(7, PI / 2 - 0.03, { sun: { size: 0.1 } }));
        s.only(s.hero, s.grin, s.sea.parts, s.path, s.sand);
        const h = fresh(s.hero).place(3, 0, -PI / 2);
        h.state = 'SURF';
        h.pose({ ...crouch(0.6), lean: 0.3, armL: 0.7, sprL: 1.1, elbL: 0.2 }, 1, 40);
        ride(h, TUBE, 0, 5, 0.88);
        h.look(0.6, 0.05, 0).settle();
      },
      cues: [[1.0, (s) => s.sfx('dash', 0.8, 0.9)]],
      play(s, t, dt) {
        const h = s.hero;
        const a = key(t, [[0, 1], [1.0, -2.7, 'linear'], [1.36, -8, 'in']]);
        const u = 0.88 + 0.012 * Math.sin(t * 7);
        ride(h, TUBE, t, a, u);
        h.hand('R', on(TUBE, t, a + 0.9, u - 0.05, 0.9).slice(0, 3), { space: 'world' });
        s.sea.draw(TUBE, t, { look: [a - 4, 2.6, 3.4], shy: h.pos, from: 0.4, to: 0.95, size: 0.72, cold: wake(s, TUBE, t, a, () => u) });
        spray(s, t, dt);
        lamp(s, [-6, 1.3, 0.9], 5);
        s.cam.set([-6, 2.5, 3], [8, 3.0, 1.9], 72, -0.06);
        s.cam.hand = 1.5;
        s.speed = 0.5;
      },
    },

    // ---- he strolls up the beach, it rears up behind him to break over everything, and he does not look round
    {
      beats: 6,
      start(s) {
        s.light(dusk(16, 0.6, { sun: { intensity: 3.3 } }));
        s.only(s.hero, s.sea.parts, s.sand, s.chew);
        fresh(s.hero).place(-1.1, 7.4, 0.3).settle();
        s.hero.auto = true;
        s.hero.onPose = (r) => {
          r.board.position.lerp(_p.set(-0.6, 0.92 + s.raise, 0.3), s.upright);
          r.board.quaternion.slerp(NOSE_UP, s.upright);
        };
      },
      cues: [
        [SNAP, (s) => {
          s.impact(0.12);
          s.cam.shake(1);
          s.sfx('frost', 1);
          s.fx.ring(-1, 0.12, 10.4, 0.5, 26, 0.7, 0xbff0ff, 'zthick');
          s.fx.burst(-1, 0.3, 10.4, 0xe6fbff, 34, 9, 0.6, 10, 4, 0.42);
        }],
      ],
      play(s, t) {
        const h = s.hero;
        const k = span(t, 0, 0.92);
        h.pos.set(lerp(-1.1, -0.45, k), 0.06, lerp(7.4, 9.9, k));
        // the board on its tail, up, and down, with his weight behind it
        s.upright = ease.io(span(t, 0.84, 1.06));
        s.raise = key(t, [[0.98, 0], [1.2, 0.46, 'out'], [SNAP, 0, 'in3']]);
        const dip = key(t, [[0.98, 0], [1.2, 0], [SNAP, 0.5, 'in3'], [1.7, 0.14]]);
        h.pose({ legL: dip, kneeL: dip * 2, legR: dip * 0.4, kneeR: dip * 1.3, splay: 0.14, lean: dip * 0.5 - s.raise * 0.25, armL: 0.1 - s.raise * 0.6, sprL: 0.25 + dip * 0.6, elbL: 0.4 }, s.upright, 34);
        h.hand('R', [-0.38, 0.28 + s.raise, 0.36], { w: s.upright, stretch: 1.3 });
        // a look round at what is making the noise; and, when it has stopped, one up
        h.look(key(t, [[0.4, 0], [0.56, 0.95], [0.74, 0.95], [0.9, 0]]), key(t, [[0.4, 0.05], [0.56, -0.25], [0.74, -0.25], [0.9, 0.02], [1.62, 0.02], [1.8, -0.5]]));
        // the cold goes out through it from the board
        const r = Math.max(0, t - SNAP) * 74;
        s.sea.draw(REAR, Math.min(t, SNAP), {
          look: [0, 1.5, 11],
          from: 0.33,
          to: 0.95,
          size: 1.15,
          cold: (x, y, z) => {
            const d = Math.hypot(x + 1, y, z - 10.4) + Math.sin(x * 2 + y * 1.3) * 0.7;
            return r <= 0 ? 0 : d < r - 3 ? 1 : d < r ? 0.5 : 0;
          },
        });
        if (r > 0) s.batch.add('zdisc', -1, 0.14, 10.4, Math.min(r, 24), 1, Math.min(r, 24), 0, 0, 0, 0xe6fbff);
        s.cam.set([0.7, 0.36, 13.9], [0, lerp(3.2, 4.9, ease.io(span(t, 0.1, 1.3))), 0], 62);
        s.cam.hand = 1 - span(t, SNAP, SNAP + 0.1);
      },
    },

    // ---- not a sound: a breaker of ice on a floor of ice, the sun in its eye, and a small figure under it
    {
      beats: 5,
      start(s) {
        s.light(dusk(5, WEST, { sun: { color: 0xffb878, disc: 0xffe8b8, discPower: 9 }, hemi: { sky: 0xa8e0ff, intensity: 1.9 }, fog: { color: 0xffa878, sun: 0xffc878, density: 0.003 }, sky: { top: 0x1a5f9e, mid: 0xf08a60 } }));
        s.only(s.hero, s.star, s.sea.parts, s.under.parts, s.shine, s.camp, s.beach);
        pitchCamp(s, 6, 22, 2.3 + PI);
        s.floor.visible = false; // what is seen in the ice hangs under it, upside down: the wave, his camp, and him
        for (const wave of [s.sea, s.under]) wave.draw(STILL, 0, { look: [-34, 4, 24], cold: () => 1, to: 0.96 });
        for (const h of [s.hero, s.star]) {
          fresh(h).place(-17.3, 14.7, -PI / 2 - 0.5);
          h.onPose = (r) => {
            r.board.position.set(-0.75, 0.9, 0.1);
            r.board.quaternion.copy(NOSE_UP);
          };
          h.pose({ legL: 0.15, legR: -0.12, splay: 0.16, armL: 0.1, sprL: 0.2, elbL: 0.2, sprR: 0.75, elbR: 0.3 }).settle();
          h.shade(0x0a1a2c);
        }
      },
      play(s, t, dt) {
        rime(s, STILL, t);
        for (let i = ticks(t, dt, 60); i > 0; i--) s.fx.puff(-30 + s.rnd() * 22, s.rnd() * 9, 9 + s.rnd() * 9, s.rnd() < 0.5 ? 0xffffff : 0xbff4ff, 0.2, -0.3, 0.1, 1.2, 0, 0.06 + s.rnd() * 0.09);
        s.cam.set([-34 + t * 0.8, 0.5, 18.2 - t * 0.3], [0, 4.4, 5.6], 44);
        s.shine.position.copy(s.cam.pos).add(_p.set(Math.sin(WEST) * FAR_OFF, -0.5, Math.cos(WEST) * FAR_OFF));
        s.shine.rotation.y = WEST + PI;
        const r = mulberry32(8);
        for (let i = 0; i < 16; i++) s.batch.add('zsoft', -30 + r() * 60, 0.02, 15 + r() * 26, 1 + r() * 3, 1, 1 + r() * 3, 0, 0, 0, 0xffffff);
      },
      after(s) {
        s.star.pm.group.scale.y *= -1;
      },
    },

    // ---- the wait again, a good deal cooler: one tap, and he has his ice lolly
    {
      beats: 5,
      start(s) {
        s.scenery(true);
        s.light(dusk(16, 0.75, { sun: { intensity: 2.2 }, hemi: { sky: 0xa0dcff, intensity: 1.6 } }));
        s.only(s.hero, s.beach.slice(0, 2), s.sand, s.sea.parts, s.stick, s.treat, s.grin); // of the beach, the chair
        s.treat.scale.setScalar(0.28);
        s.sea.draw(CAVE, 0, { look: [0, 1.2, 3], cold: () => 1, from: 0.4, to: 0.93, size: 0.8 });
        s.fist = lounge(s, 0, true).point('foreR', [0, -0.3, 0]);
      },
      cues: [
        [3 * BEAT, (s) => s.fx.burst(s.fist.x, s.fist.y + 0.3, s.fist.z, 0xf0ffff, 10, 1.6, 0.4, 5, 1.4, 0.07)],
      ],
      play(s, t) {
        const h = s.hero;
        // the stick goes up, twice, to what hangs over it; it comes down, and he gives under it
        const q = Math.max(0, t - 3 * BEAT);
        const lift = key(t, [[0.17, 0], [BEAT, REACH, 'in'], [1.25 * BEAT, 0.09, 'out'], [1.5 * BEAT, REACH, 'in'], [0.7, 0]]) - (q > 0 ? 0.06 * Math.exp(-9 * q) * Math.cos(28 * q) : 0);
        h.hand('R', [s.fist.x, s.fist.y + lift, s.fist.z], { space: 'world' });
        h.look(key(t, [[1.12, -0.62], [1.3, 0.06]]), key(t, [[0, -0.1], [0.2, -0.3], [0.95, -0.3], [1.02, -0.1], [1.12, -0.12], [1.3, 0.04]]), key(t, [[1.25, 0], [1.4, 0.12]]));
        s.grin.visible = t > 1.3;
        lamp(s, [1.6, 1.4, 4], 1.8);
        s.cam.set([-0.12, 1.24, 3.6 - 0.1 * t], [-0.08, 1.33, 0], 28);
      },
      after(s, t) {
        const p = s.hero.point('foreR', [0, -0.3, 0]);
        const top = s.fist.y + 0.24 + REACH; // where it hangs, at the end of an icicle
        const q = clamp(t - 0.88, 0, 0.14);
        const shiver = Math.sin(t * 90) * 0.006 * span(t, 0.5, 0.88) * (q > 0 ? 0 : 1);
        s.batch.add('icicle', s.fist.x + shiver, 3.4, s.fist.z, 0.5, 3.4 - top - 0.3, 0.5, PI, 0, 0);
        onStick(s, p);
        s.stick.rotation.set(0.1, PI, 0.12);
        if (t < 3 * BEAT) s.treat.position.set(s.fist.x + shiver, top - 10 * q * q, s.fist.z);
        const ting = arc(span(t, 1.36, 1.7)) * 0.32;
        s.batch.add('glint', p.x + 0.1, p.y + 0.5, p.z + 0.15, ting, ting, ting, 0, 0, t * 3);
      },
    },
  ],

  // Surf rock in E minor. The tune is the wave: up an arpeggio, a moment on the crest, and tumbling
  // down by steps. Its last bar is cut off by the ice, and it only gets to finish, in the major, on the card.
  score(m) {
    const [set, up, tube, rear, still, tap, card] = [1, 2, 3, 4, 5, 6, 'splash'].map((i) => m.shot(i));
    // every note picked down and up, as fast as a hand can
    const picked = (at, line, vol = 0.9) => m.seq('surf', at, line.split(' ').flatMap((n) => (n === '|' ? [] : [n, n === '.' ? n : '<' + n])).join(' '), { step: 0.25, vol, gate: 0.95 });
    const surfBeat = (at) => m.drums(at, { kick: 'x...x.o.', snare: '..xx..x.', ride: 'xoxoxoxo' }, { step: 0.5, times: 2 });

    // the wait: a lazy afternoon in G, until the lolly goes
    m.air(0, 8, 600, 0.25);
    m.seq('pick', 0, 'G2 . D2 .', { step: 1, vol: 0.6, gate: 0.5 });
    m.seq('pluck', 0, '. . G3+D4+E4 <G3+D4+E4 . . G3+B3+E4 .', { step: 0.5, vol: 0.45 });
    m.note('twang', 0.5, 'D4', 1, 0.5).note('twang', 1.5, 'E4', 0.5, 0.5).note('twang', 2, 'G4', 1.6, 0.6);
    m.note('twang', 5, 'E4', 0.5, 0.55).note('twang', 5.5, 'D#4', 0.5, 0.5).note('twang', 6, 'D4', 1.6, 0.5);
    m.hit('rim', 7.3, 0.4);

    // the set: a rumble on the horizon that turns into toms
    m.air(set, 6, 160, 0.7);
    m.note('sub', set + 1, 'E1', 5, 0.5);
    m.note('organ', set + 2, 'E2+B2', 4, 0.5).note('organ', set + 4, 'F#3+A3', 2, 0.45);
    for (let i = 0; i < 16; i++) m.hit('tom', set + 2 + i * 0.25, 0.14 + i * 0.05, i % 4 < 2 ? 0.8 : 0.62);
    picked(set + 4, 'B3 B3 B3 B3', 0.55);
    m.seq('surf', set + 5, 'E5 D5 B4 A4 G4 E4 D4 B3', { step: 0.125, vol: 0.55 }); // a pick run down the strings
    m.swell(set + 4, 2, 0.8);

    // up, and the band is in
    m.hit('crash', up, 0.7);
    surfBeat(up);
    picked(up, 'E3 B3 E4 G4 G4 F#4 E4 D#4 | E4 E4 B3 B3 C4 B3 A3 G3');
    m.seq('pick', up, 'E2 E2 B2 E2 G2 E2 B2 G2 | C2 C2 G2 C2 E2 C2 D2 D#2', { step: 0.5, vol: 0.85 });
    m.seq('organ', up, '. G3+B3+E4 . G3+B3+E4 . G3+C4+E4 . G3+C4+E4', { step: 1, vol: 0.45, gate: 0.4 });

    // the barrel: nothing but toms and the tune, an octave higher
    m.air(tube, 4, 1100, 0.5);
    m.drums(tube, { tom: 'XxxXxxXx', ride: 'x.x.x.x.' }, { step: 0.5, vol: 0.8 });
    picked(tube, 'A3 E4 A4 C5 C5 B4 A4 G4', 1);
    m.note('organ', tube, 'A2+E3+C4', 4, 0.4);

    // it rears: climbing by half steps, a hole just long enough to hear, and the board comes down
    m.drums(rear, { snare: 'ooooxxxxxxXX', kick: 'x...x...x.x.' }, { step: 0.25, vol: 0.85 });
    picked(rear, 'F#4 G4 G#4 A4 A#4 B4 . .', 1);
    m.seq('pick', rear, 'B1 B1 B1 B1 B1 B1 . .', { step: 0.5, vol: 0.9 });
    m.note('organ', rear, 'A3+B3+D#4', 3, 0.6);
    m.riser(rear, 3.3, 0.7);
    m.hit('impact', rear + 4, 1.1).hit('anvil', rear + 4, 0.8, 1.4);
    ['B5', 'E6', 'F#6', 'B6', 'E7'].forEach((n, i) => m.note('musicbox', rear + 4.3 + i * 0.25, n, 1, 0.5 - i * 0.05));

    // not a sound, but for the ice
    m.air(still, 10, 900, 0.22);
    m.note('bell', still + 1, 'E6', 2, 0.25).note('bell', still + 3, 'B5', 2, 0.2);

    // one tap, and one more, and it drops
    m.note('bell', tap + 1, 'B6', 1, 0.5).note('bell', tap + 1.5, 'B6', 1, 0.4);
    m.hit('rim', tap + 3, 0.8, 1.3).note('musicbox', tap + 3, 'E6', 1, 0.6).note('bell', tap + 4, 'E7', 1, 0.3);
    picked(tap + 4, 'B3 B3', 0.7);
    m.drums(tap + 4, { snare: 'oxxX' }, { step: 0.25 });

    // the tune gets home, in the major
    m.hit('crash', card, 0.9).hit('boom', card, 0.6);
    surfBeat(card);
    picked(card, 'E3 B3 E4 G#4 G#4 F#4 E4 C#4 | E4 E4 C#4 C#4 B3 C#4 D#4 F#4', 1);
    m.seq('pick', card, 'E2 E2 B2 E2 G#2 E2 B2 C#3 | A2 A2 C#3 A2 B2 B2 A2 F#2', { step: 0.5, vol: 0.85 });
    m.seq('organ', card, '. G#3+B3+E4 . G#3+B3+E4 . A3+C#4+E4 . A3+B3+D#4', { step: 1, vol: 0.45, gate: 0.4 });
    m.hit('crash', card + 8, 0.9).hit('kick', card + 8, 1);
    m.note('surf', card + 8, 'E4+G#4+C#5', 4, 0.8).note('organ', card + 8, 'E3+B3+F#4', 3.5, 0.5).note('twang', card + 8, 'E2', 4, 0.9);
    m.note('bell', card + 11, 'B6', 1, 0.3);
  },

  splash: {
    len: 4.4,
    side: 1,
    yaw: -PI / 2 + 0.75,
    state: 'SURF',
    pose: { ...crouch(0.4), drop: 0.29, splay: 0.5, lean: 0.12, armR: -0.2, sprR: 1.75, elbR: 0.12, twist: -0.2 },
    look3: [0.6, 0, 0],
    hands: { L: { at: [0.44, 0.6, 0.46], pole: [0.8, -1, -0.2] } },
    cam: { fov: 30, dist: 5.6, aim: 0.86, up: 0.1 },
    colors: { bg: 0xffcb84, bg2: 0xff8f63, slab: 0x22bccb, slab2: 0x0a5a8c, name: 0xffffff, name2: 0x86eef6, edge: 0x0a2440, band: 0x0a2440, tag: CREAM },
    size: 21.5,
    start(s, h) {
      s.treat.scale.setScalar(0.36);
      h.onPose = null; // it was his reflection
      this.sun = h.pm.skin === 'aloha' ? [0xfff3c4, 0xffb84a] : [0xff5f45, 0xffc65c]; // coral; but a pale one behind his coral shirt
      h.vel.set(-4, 0, 0);
      h.pm.ride = true;
      h.pm.group.rotation.order = 'YXZ';
      h.pm.group.rotation.x = -0.24; // the nose of the board up
      h.pm.group.rotation.z = 0.12;
      for (const m of [...s.sea.parts, ...s.cheer, s.stick, s.treat]) m.visible = true;
      s.sea.draw(CARD, 0, { look: [-2, 400, 8], cold: () => 1, high: 399.8 - CARD.tall(0), size: 0.42, many: 0.3, from: 0.5 });
    },
    pattern(L, t, x) {
      // a big low sun, cut into bars
      L.circle(x, 7, 42, this.sun[0], { to: this.sun[1] });
      for (let i = 0; i < 6; i++) L.rect(x - 43, -30 + i * 6.4, 86, 3.4 - i * 0.55, 0x17a4ba);
    },
    after(s, t, dt, h) {
      onStick(s, h.point('foreL', [0, -0.3, 0]));
    },
  },
};
