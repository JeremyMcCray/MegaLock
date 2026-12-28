// Aaron's film: the lookout. He has climbed the highest thing in the desert to look for a giant.
import * as THREE from 'three';
import { P, GEO, merge } from '../../geo.js';
import { makeNoise } from '../../util.js';
import { V, PI, TAU, key, ease, clamp, span, lerp, wob, mix, mulberry32 } from '../kit.js';
import { sunAt, mood } from '../looks.js';

const S = 10; // the giant is this many times the size it is in play: 76 m to the tip of its crown
const BURIED = -60.6; // how deep it stands in the sand when only the crown shows
const TIP = [0, 4.29, 0.355]; // the tip of the crown's spire, from the joint of the giant's waist, in its own measure
const CYAN = 0x4ae0ff;
const SAND = 0xd9a868;
const CABLE = 0x3a3f4a;
const HIP = 0.924; // how high his hips are over his feet
const BEAT = 60 / 160;
const EDGE = 0x2a1018; // the dark line round everything flat
const Y = V(0, 1, 0);
const X = V(1, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();

// ------------------------------------------------------------------ the desert

const swell = makeNoise(41);
const MESAS = [[-330, -470, 70, 78], [-120, -640, 60, 60], [180, -600, 110, 92], [470, -420, 60, 70], [600, 60, 120, 80], [420, 430, 70, 96], [40, 640, 130, 74], [-420, 480, 80, 88], [-640, 40, 100, 70], [-590, -240, 50, 56]];
function land(x, z) {
  const r = Math.hypot(x, z);
  const w = swell.fbm(x / 170, z / 170, 2) * 95;
  let u = (x * 0.42 + z * 0.9 + w) / 84;
  u -= Math.floor(u);
  const crest = u < 0.7 ? ease.io(u / 0.7) : 1 - ease.io((u - 0.7) / 0.3);
  let h = crest * (6.5 + 7 * swell.fbm(x / 130 + 9, z / 130, 2)) * ease.io(span(r, 66, 135));
  for (const [cx, cz, R0, H] of MESAS) {
    const a = Math.atan2(z - cz, x - cx);
    const d = Math.hypot(x - cx, z - cz) + swell.fbm(Math.cos(a) * 2.2 + cx, Math.sin(a) * 2.2 + cz, 3) * R0 * 0.55;
    if (d > R0 + 120) continue;
    h = Math.max(h, H * 0.3 * (1 - ease.io(span(d, R0, R0 + 100))) + H * 0.7 * (1 - ease.io(span(d, R0 - 4, R0 + 16))) + swell.fbm(x / 30, z / 30, 2) * 4);
  }
  return h;
}
function desert() {
  const N = 240, M = 80;
  const pos = [], idx = [], mask = [];
  for (let j = 0; j <= M; j++) {
    const r = 6 * j + 0.00078 * j * j * j;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      pos.push(x, land(x, z), z);
      mask.push(0, 1, 0, 0);
      if (j < M) {
        const p = j * N + i, q = j * N + ((i + 1) % N);
        idx.push(p, p + N, q, q, p + N, q + N);
      }
    }
  }
  return grid(pos, mask, idx);
}

/** What the wind has heaped against the ruin: a low hill of the same sand, which bursts as the giant comes up through it. */
function drift() {
  const N = 72, M = 22;
  const pos = [], idx = [], mask = [];
  for (let j = 0; j <= M; j++) {
    const r = (j / M) * 58;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      const near = Math.min(1, Math.max(Math.exp(-((r / 17) ** 2)), 0.8 * Math.exp(-(((Math.abs(x) - 20.5) / 9) ** 2) - (z / 11) ** 2)));
      pos.push(x, 4.2 * near * (1 + 0.35 * swell.fbm(x / 13, z / 13, 2)) - 0.12 - 0.4 * span(r, 50, 58), z);
      mask.push(0, 1, 0, 0);
      if (j < M) {
        const p = j * N + i, q = j * N + ((i + 1) % N);
        idx.push(p, p + N, q, q, p + N, q + N);
      }
    }
  }
  return grid(pos, mask, idx);
}
const grid = (pos, mask, idx) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aMask', new THREE.Float32BufferAttribute(mask, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};
/** One broken column of the avenue that leads up to the thing: `h` metres of it are left. */
function column(h, seed) {
  const r = mulberry32(seed);
  const p = [P(GEO.box, 0xa9693f, 0, 0.35, 0, 3.4, 1.1, 3.4), P(GEO.cyl12, 0xc4854f, 0, 1.15, 0, 3, 0.6, 3)];
  for (let y = 1.4, i = 0; y < h; i++) {
    const d = Math.min(1.5 + r() * 0.9, h - y + 0.4);
    p.push(P(GEO.cyl12, i % 2 ? 0xb87848 : 0xc98d58, (r() - 0.5) * 0.16, y + d / 2, (r() - 0.5) * 0.16, 2.3, d, 2.3, { top: 0xdba468 }, 0, r() * 3, 0));
    y += d;
  }
  p.push(P(GEO.box, 0xc98d58, 0.3, h, 0.1, 1.7, 1.1, 1.7, { top: 0xe2b27a }, 0.3, r() * 3, 0.45));
  return p;
}

// ------------------------------------------------------------------ the giant

/** A thousand years in the sand: the giant's stone gone to rust, its gold to old brass, sand lying wherever it can lie. */
function weather(rig) {
  const c = new THREE.Color();
  const pick = (a, b, k) => c.set(mix(a, b, clamp(k, 0, 1)));
  rig.group.updateMatrixWorld(true);
  const n = new THREE.Vector3();
  const v = new THREE.Vector3();
  rig.group.traverse((m) => {
    if (!m.isMesh || m.userData.ink || m === rig.core) return;
    const { position: p, normal, color, aGlow } = m.geometry.attributes;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).multiplyScalar(S);
      n.fromBufferAttribute(normal, i);
      const lit = aGlow && aGlow.getX(i) > 0.05;
      if (lit && v.y > 45) continue; // its eyes and the stone on its brow keep their light
      if (lit) aGlow.setX(i, 0);
      const brass = lit || color.getZ(i) / Math.max(1e-4, color.getX(i)) < 0.18;
      const lum = lit ? 0.6 : color.getX(i);
      const patch = swell.fbm(v.x / 9 + v.z / 11, v.y / 7, 3) * 0.5 + 0.5;
      const streak = swell.fbm((v.x + v.z) / 2.2, v.y / 26, 2) * 0.5 + 0.5;
      if (brass) pick(0x8d6426, 0xd9a43c, patch * 0.8 + streak * 0.5 - 0.1);
      else pick(0x5e3426, 0xa5654a, patch * 0.7 + streak * 0.6 - 0.15);
      if (brass && patch + streak < 0.78) c.lerp(new THREE.Color(0x4d8f80), 0.45);
      const k = clamp(lum / (brass ? 0.72 : 0.5), 0.55, 1.12);
      c.multiplyScalar(k);
      if (n.y > 0.55) c.lerp(new THREE.Color(SAND), ease.io(span(n.y, 0.55, 0.9)) * 0.75);
      color.setXYZ(i, c.r, c.g, c.b);
    }
    color.needsUpdate = true;
  });
}

/** The giant in a pose, at once, so that whatever stands on it or is tied to it can be placed in the same frame. */
function giant(s, o = {}) {
  const b = s.big;
  Object.assign(b, { y: 0, lean: 0, twist: 0, armL: -0.12, armR: -0.12, legL: 0, legR: 0, core: 1, wide: 0.07, out: 0.1, ...o });
  b.rig.legL.rotation.z = b.wide;
  b.rig.legR.rotation.z = -b.wide;
  b.rig.armL.rotation.z = b.out;
  b.rig.armR.rotation.z = -b.out;
  b.settle();
  b.rig.group.updateMatrixWorld(true);
}
/** How far its lights have come up: 0 asleep, 1 awake. */
function wake(s, k) {
  for (const [a, own] of s.lights) {
    for (let i = 0; i < own.length; i++) a.array[i] = own[i] * k;
    a.needsUpdate = true;
  }
  s.big.rig.core.visible = k > 0;
  return s;
}

/** The lookout post at the tip of the spire (metres, its deck at y = 0): planks, a ladder up to them, a pole for the pennant. */
function post() {
  const wood = 0x7a5232, pale = 0xa87a4c, rope = 0xd8c49a;
  const p = [];
  for (let i = 0; i < 5; i++) p.push(P(GEO.box, i % 2 ? wood : pale, -0.72 + i * 0.36, -0.06, 0, 0.34, 0.1, 1.7));
  for (const z of [-0.6, 0.6]) p.push(P(GEO.box, wood, 0, -0.17, z, 1.8, 0.14, 0.16));
  for (const x of [1, -1]) for (const z of [-0.55, 0.55]) p.push(P(GEO.box, wood, x * 0.62, -0.75, z * 0.8, 0.1, 1.25, 0.1, null, -z * 0.35, 0, x * 0.42));
  p.push(P(GEO.cyl, 0x4a3524, 0.82, 1.6, -0.74, 0.08, 3.3, 0.08), P(GEO.ico, 0xe8b84a, 0.82, 3.32, -0.74, 0.2, 0.2, 0.2));
  // the ladder, down the left of the spire to the crown
  for (let i = 0; i < 30; i++) p.push(P(GEO.box, i % 2 ? pale : rope, 0.95 + i * 0.026, -0.2 - i * 0.47, 0.25, 0.07, 0.07, 0.62));
  for (const z of [-0.08, 0.58]) p.push(P(GEO.box, wood, 1.33, -7.0, z, 0.09, 14.4, 0.09, null, 0, 0, 0.055));
  return merge(p, { raw: true });
}
/** The pennant: strips of rust-red cloth, each hinged on the one before. */
function pennant(s) {
  const root = new THREE.Group();
  let on = root;
  s.cloth = [];
  for (let i = 0; i < 7; i++) {
    const h = 0.95 - i * 0.1;
    const strip = new THREE.Mesh(merge(i < 6 ? [P(GEO.box, i % 2 ? 0xc8452c : 0xb83a26, 0.23, 0, 0, 0.47, h, 0.02), P(GEO.box, 0xf0c050, 0.23, 0, 0, 0.47, 0.1, 0.03)] : [P(GEO.box, 0xb83a26, 0.18, 0.13, 0, 0.42, 0.12, 0.02, null, 0, 0, 0.12), P(GEO.box, 0xb83a26, 0.18, -0.13, 0, 0.42, 0.12, 0.02, null, 0, 0, -0.12)], { raw: true }), s.mat);
    strip.castShadow = true;
    strip.position.x = i ? 0.46 : 0;
    on.add(strip);
    s.cloth.push(strip);
    on = strip;
  }
  root.position.set(0.82, 2.75, -0.74);
  return root;
}

// ------------------------------------------------------------------ the swing

// It is all worked out in the take's own seconds. What passes for a second in it changes: time all
// but stops as he falls past the giant's eyes.
const RATE = [[1.0, 1], [1.16, 0.28], [1.56, 0.28], [1.8, 1.05], [2.75, 1], [2.95, 0.85], [3.2, 0.9], [3.4, 1]];
const DT = 1 / 240;
const G = 38, FAST = 62; // how hard he falls, and the speed at which the air stops him falling faster
const OFF = 0.484; // he leaves the deck
/** The giant, `t` seconds into the take. */
const warden = (t) => ({
  lean: key(t, [[0, 0.02], [0.6, 0.38], [0.9, 0.34], [1.2, 0.2], [1.6, 0.17], [3.0, 0.1], [3.7, 0], [5.0, -0.2], [5.6, -0.32]]),
  twist: key(t, [[1.2, 0], [2.2, 0.08], [3.1, 0], [4.4, 0.4], [5.0, 0.5], [5.6, 0.3]]),
  armL: key(t, [[0, -0.3], [0.6, -0.85], [2.2, -0.5], [3.4, -0.3], [5.2, -0.7]]),
  armR: key(t, [[0, -0.3], [0.6, -0.95], [2.2, -0.4], [3.4, -0.2], [4.5, -0.3], [5.6, -2.7, 'in']]),
  legR: key(t, [[1.9, 0], [2.45, -0.62], [2.72, -0.62], [3.0, 0, 'in3']]),
  out: key(t, [[0, 0.25], [1, 0.2], [3, 0.12], [5, 0.35]]),
  wide: key(t, [[1.9, 0.07], [2.45, 0.12], [3.0, 0.07]]),
});
// his three lines: when each bites and lets go (beats of the take), where on the giant, how fast it winds him in, and his steam
const LINES = [
  { from: 6, to: 8.77, on: [-0.027, -1.104, 0.752], wind: 9.2, jet: 0 },
  { from: 9, to: 11.52, on: [0.843, 0.998, -1.013], wind: 5.4, jet: 1.2 },
  { from: 12, to: 13.71, on: [0.6, 3.447, 0.653], wind: 18, jet: 44.1 },
];
export const dev = { RATE, warden, G, FAST, HIP };

/** The turn that puts `up` from his hips to his head, and his chest about toward `front`. */
function facing(up, front) {
  const y = up.clone().normalize();
  const x = y.clone().cross(front).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(x, y, x.clone().cross(y)));
}

/** The swing, worked out once: a weight on a line, so that every arc is as heavy as it should be. */
function swing(s) {
  const torso = s.big.rig.torso;
  const at = (p) => torso.localToWorld(V(...p));
  const way = [];
  giant(s, warden(OFF - 0.02));
  const was = at(TIP);
  giant(s, warden(OFF));
  const p = at(TIP).add(V(0, HIP, 0));
  const v = at(TIP).sub(was).divideScalar(0.02).add(V(0, -2.97, -5.29));
  const turn = facing(Y, V(0, 0, 1));
  const tip = Y.clone(); // the way up feels to be: along the line, when there is one
  let line = null;
  let len = 0;
  for (let t = OFF; t <= 15 * BEAT + DT; t += DT) {
    giant(s, warden(t));
    way.push({ p: p.clone(), turn: turn.clone(), tip: tip.clone() });
    const h = DT * key(t, RATE);
    v.y -= G * h;
    v.multiplyScalar(1 - (G / (FAST * FAST)) * v.length() * h); // the air, holding him back
    const l = LINES.find((q) => t >= q.from * BEAT && t < q.to * BEAT) || null;
    const a = l && at(l.on);
    if (l !== line) {
      line = l;
      if (l) len = a.distanceTo(p);
    }
    if (l) v.multiplyScalar(1 + (l.jet * h) / Math.max(1, v.length()));
    p.addScaledVector(v, h);
    const pull = l && p.clone().sub(a);
    if (l) {
      // the line only ever pulls: what would take him past its length is taken away
      const far = pull.length();
      len = Math.max(2, Math.min(len, far) - l.wind * h);
      pull.divideScalar(far);
      if (far > len) {
        const away = v.dot(pull) + l.wind;
        if (away > 0) v.addScaledVector(pull, -away);
        p.copy(a).addScaledVector(pull, len);
      }
    }
    // he flies head first the way he is going, his back to the line that holds him; on the way
    // down he faces the giant, and rolls over to be ready for the first line
    const up = v.clone().normalize();
    const front = l ? pull : t < 3.6 ? V(0.5, 0, 0.9) : V(0, 0, 1);
    if (l) up.addScaledVector(pull, -0.4);
    if (t > 1.88) turn.slerp(facing(up, front), 1 - Math.exp(-11 * h));
    else {
      // off the deck in a somersault, upright as he passes its eyes, and over again into the dive
      const over = TAU * ease.io(span(t, OFF, 1.12)) + PI * ease.io(span(t, 1.55, 1.88));
      turn.copy(facing(Y, V(Math.sin(HELLO * ease.io(span(t, 0.6, 1.1))), 0, Math.cos(HELLO * ease.io(span(t, 0.6, 1.1)))))).multiply(_q.setFromAxisAngle(X, over));
    }
    tip.lerp(l ? pull.clone().multiplyScalar(-0.8).add(Y) : Y, 1 - Math.exp(-5 * h));
  }
  return way;
}
/** Where he is on it at `t`. */
function on(way, t) {
  const x = clamp((t - OFF) / DT, 0, way.length - 1.001);
  const i = Math.floor(x);
  const [a, b] = [way[i], way[i + 1]];
  return { p: a.p.clone().lerp(b.p, x - i), turn: a.turn.clone().slerp(b.turn, x - i), tip: a.tip.clone().lerp(b.tip, x - i) };
}

const LENS = [
  [0, [PI + 0.2, 0.7, 6]],
  [0.45, [PI + 0.3, 0.95, 5.4]],
  [0.85, [PI + 1.7, 1.15, 5.4]],
  [1.16, [TAU + 0.7, 0.03, 3.9]],
  [1.56, [TAU + 0.5, -0.06, 3.5]],
  [1.85, [TAU + 0.25, 0.5, 5]],
  [2.25, [TAU + 0.1, 0.5, 5.4]],
  [2.6, [TAU + 0.05, 0.3, 5]],
  [3.0, [TAU, 0.14, 4.6]],
  [3.3, [TAU - 0.2, -0.05, 4.6]],
  [3.6, [TAU - 1.3, -0.35, 5]],
  [3.95, [TAU - 2.5, -0.5, 5.6]],
  [4.45, [TAU - 2.9, -0.5, 5.6]],
  [4.9, [TAU - 3.3, -0.55, 5.2]],
  [5.2, [TAU - 4.1, -0.1, 5.2]],
  [5.62, [TAU - 5.4, 0.55, 5.6]],
];

/** As key(), but it runs through its keys without stopping at them, as a lens in flight has to: `[[time, [numbers]], ...]`. */
function glide(t, keys) {
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i++;
  const [a, b] = [keys[i - 1], keys[i]];
  const w = b[0] - a[0];
  const k = clamp((t - a[0]) / w, 0, 1);
  const slope = (j, n) => (j > 0 && j < keys.length - 1 ? (keys[j + 1][1][n] - keys[j - 1][1][n]) / (keys[j + 1][0] - keys[j - 1][0]) : 0);
  return a[1].map((v, n) => {
    const d = b[1][n] - v;
    const [p, q] = [slope(i - 1, n) * w, slope(i, n) * w];
    return v + k * (p + k * (3 * d - 2 * p - q + k * (p + q - 2 * d)));
  });
}

/** The roll that leans the picture so that `up` is up in it. */
function bank(eye, at, up) {
  const f = V().copy(at).sub(eye).normalize();
  const r = f.clone().cross(Y).normalize();
  const w = r.clone().cross(f);
  return Math.atan2(-up.dot(r), up.dot(w));
}

/** One of his lines, from `from` to an anchor at `to`; `sag` (m) is how far it hangs, or whips about when it is not yet taut. */
function cable(s, from, to, sag = 0) {
  const n = sag ? 12 : 1;
  let a = from;
  let d;
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    const b = from.clone().lerp(to, k);
    b.y -= sag * 4 * k * (1 - k);
    d = b.clone().sub(a);
    const l = d.length();
    s.batch.add('cable', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, 0.05, 0.05, l, -Math.asin(clamp(d.y / l, -1, 1)), Math.atan2(d.x, d.z), 0, CABLE);
    a = b;
  }
  d.normalize();
  s.batch.add('anchor', to.x, to.y, to.z, 1.6, 1.6, 1.6, -Math.asin(clamp(d.y, -1, 1)), Math.atan2(d.x, d.z), 0, 0xffffff);
}
// how he is in the air: rolled up to turn over, falling past the giant's face, diving, and swinging
const TUCK = { lean: 0, legL: 1.5, kneeL: 1.9, legR: 1.2, kneeR: 1.8, armL: 0.5, sprL: 0.5, elbL: 0.9, armR: 0.5, sprR: 0.5, elbR: 0.9, head: 0.3 };
const PASS = { lean: 0, legL: 0.75, kneeL: 1.2, legR: -0.05, kneeR: 0.5, splay: 0.1, armL: 0.1, sprL: 1, elbL: 0.4, head: 0 };
const DIVE = { lean: 0, legL: -0.05, kneeL: 0.12, legR: 0.12, kneeR: 0.5, armL: -0.3, sprL: 0.5, elbL: 0.1, armR: -0.3, sprR: 0.5, elbR: 0.1, head: -0.35 };
const WINGS = { lean: 0, legL: -0.2, kneeL: 0.2, legR: 0.1, kneeR: 0.55, splay: 0.08, armL: 0, sprL: 1.2, elbL: 0.1, armR: 0, sprR: 1.2, elbR: 0.1, head: -0.45 };
const HANG = { lean: 0, legL: 0.7, kneeL: 1.1, legR: 0.1, kneeR: 0.6, splay: 0.12, armL: 0.7, sprL: 1, elbL: 0.5, armR: 0.4, sprR: 1.1, elbR: 0.5, head: -0.1 };
/** Head first, blades swept back, eyes on where he is going. */
const STOOP = { lean: 0, legL: -0.1, kneeL: 0.2, legR: 0.1, kneeR: 0.7, armL: -0.2, sprL: 1.1, elbL: 0.1, armR: -0.2, sprR: 1.1, elbR: 0.1, head: -1.25 };
const HELLO = 1.25; // the way he faces as he falls past its eyes
const CUTS = [0.98, 1.03]; // seconds into the drop at which his blades go across the picture
const FLY = 0.2; // seconds an anchor is in the air
/** His lines as they are `t` seconds into the take: shot out, biting, and wound back in. */
function lines(s, t) {
  const from = s.hero.point('body', [0, 0.04, -0.2]);
  for (const l of LINES) {
    const [bite, off] = [l.from * BEAT, l.to * BEAT];
    if (t < bite - FLY || t > off + 0.22) continue;
    const to = s.big.rig.torso.localToWorld(V(...l.on));
    if (t < bite) cable(s, from, from.clone().lerp(to, ease.out(span(t, bite - FLY, bite))), 0.5);
    else if (t < off) cable(s, from, to);
    else cable(s, from, to.lerp(from, ease.in(span(t, off, off + 0.22)) * 0.97), 1.6);
  }
}
/** An anchor goes home, in a spray of stone. */
function bite(s, i) {
  const p = s.big.rig.torso.localToWorld(V(...LINES[i].on));
  s.fx.burst(p.x, p.y, p.z, 0xffd9a0, 26, 9, 0.5, 14, 2, 0.5);
  s.fx.dust(p.x, p.y, p.z, 10, 5, 2, 1.6, 0.6);
  s.sfx('latch', 0.9).cam.shake(0.22);
}
/** A stock of `n` lumps of cloud: puff() lays them out afresh every frame. */
const cloud = (s, n, dark, light) => s.prop(new THREE.InstancedMesh(merge([P(GEO.ico1, dark, 0, 0, 0, 1, 0.9, 1, { top: light }), P(GEO.ico1, dark, 0.36, -0.1, 0.2, 0.7, 0.6, 0.7, { top: light }), P(GEO.ico1, dark, -0.3, -0.12, -0.3, 0.75, 0.65, 0.75, { top: light })], { raw: true }), s.mat, n));
function puff(mesh, x, y, z, w, turn) {
  if (mesh.count >= mesh.instanceMatrix.count || w < 0.02) return;
  mesh.setMatrixAt(mesh.count++, _m.compose(V(x, y, z), _q.setFromAxisAngle(Y, turn), V(w, w, w)));
  mesh.instanceMatrix.needsUpdate = true;
}
const JETS = [[OFF, 0.8], [2.05, 2.5], [3.18, 4.18], [4.7, 5.2]]; // when the canisters on his hips are venting
/** What he leaves behind him in the take: steam, falling back from his hips as it swells, and a wake where he skims the sand. */
function trail(s, t) {
  const now = on(s.way, t).p;
  for (let k = Math.ceil((t - 0.3) * 70); k <= t * 70; k++) {
    const t0 = k / 70;
    if (t0 < OFF || !JETS.some(([a, b]) => t0 >= a && t0 < b)) continue;
    const q = (t - t0) / 0.3;
    const w = on(s.way, t0);
    const p = V(k % 2 ? 0.25 : -0.25, -0.06, -0.3).applyQuaternion(w.turn).add(w.p.clone().lerp(now, 0.72));
    puff(s.steam, p.x, p.y, p.z, (0.12 + 0.4 * ease.out(q)) * (1 - q ** 3), k);
  }
  for (let k = Math.ceil((t - 0.16) * 130); k <= t * 130; k++) {
    if (k / 130 < OFF) continue;
    const { p } = on(s.way, k / 130);
    const low = 1 - span(p.y, 3, 9);
    if (low <= 0) continue;
    const q = (t - k / 130) / 0.16;
    for (const x of [-1, 1]) puff(s.dust, p.x + x * (0.45 + 3 * q), 0.1 + 3 * q * (1.4 - q) * low, p.z + (k % 3) * 0.3, (0.6 + 1.1 * q) * low * (0.75 + 0.35 * (k % 2)), k + x);
  }
}

/** How high the giant has got, `t` seconds into its shot. */
const rise = (t) => key(t, [[0, BURIED], [0.35, BURIED + 6, 'out'], [0.5, BURIED + 6.5], [2.55, 0]]);
/** Sand running off it as it comes up: each stream runs from its ledge down to wherever its first grains have fallen to. */
function pour(s, t) {
  s.sand.userData.streams.forEach(([x, y, z, from, to, w], i) => {
    const drop = (t0) => y + rise(t0) - 15 * Math.max(0, t - t0) ** 2;
    const top = t < to ? y + rise(t) : drop(to);
    const foot = Math.max(-1, drop(from));
    const on = t > from && top > foot + 0.5;
    s.sand.setMatrixAt(i, _m.compose(V(x, (top + foot) / 2, z), _q.identity(), on ? V(w, top - foot, w) : V(0, 0, 0)));
  });
  s.sand.instanceMatrix.needsUpdate = true;
}
/** Sand thrown up at (x, z), `q` seconds ago: `n` lumps up to `big` metres across, boiling up out of a ring `r` metres wide and rolling outward. */
function billow(s, q, x, z, r, n, big) {
  if (q <= 0 || q > 1.7) return;
  const k = ease.out3(q / 1.7);
  for (let i = 0; i < n; i++) {
    const a = i * 0.7549 * TAU;
    const f = ((i * 0.5698) % 1) ** 0.7; // 0 in the middle, 1 at the rim
    const d = r * (0.35 + 0.65 * f) * (0.55 + 0.75 * k);
    const up = big * (1.5 - f) * 2.2 * k * (1 - 0.8 * k);
    puff(s.dust, x + Math.sin(a) * d, up, z + Math.cos(a) * d, big * (1.05 - 0.55 * f) * ease.out(span(q, 0, 0.35)) * (1 - ease.in(span(q, 0.75 + 0.5 * (1 - f), 1.7))), a);
  }
}
/** A fist comes down. */
function slam(s, x, z) {
  s.cam.shake(0.8);
  s.fx.dust(x, 1, z, 26, 16, 9, 7, 1.2);
  s.hit('boom', 0.8, 1.2);
}

/** Turn a wrist so that the blade in that fist points as nearly along `dir` as it can (x his left, y up, z ahead, in the chest's measure). */
function aim(rig, side, dir) {
  const fore = rig['fore' + side];
  if (!dir) return void (fore.rotation.y = 0);
  _q.copy(rig['arm' + side].quaternion).multiply(_r.setFromAxisAngle(X, fore.rotation.x)).invert();
  const v = V(...dir).applyQuaternion(_q);
  fore.rotation.y = Math.atan2(v.x, v.z);
}

// ------------------------------------------------------------------ the card's artwork

/** The giant's face, flat and enormous, with its eyes either side of him. */
function mask(L, t) {
  const narrow = L.w < 62;
  const out = 1 - ease.out5(span(t, 0, 0.42)); // it comes in with the slab
  const twin = (pts, c, o) => {
    L.poly(pts, c, o);
    L.poly(pts.map((v, i) => (i % 2 ? v : -v)), c, o);
  };
  const line = { line: EDGE, lineW: 2 };
  L.at((narrow ? 0 : -L.w * 0.47 - 6) - out * L.w * 1.4, narrow ? 12 : 0, { scale: Math.max(1, L.w / 89) }, () => {
    L.poly([-52, 50, 52, 50, 48, 0, 38, -34, 30, -70, -30, -70, -38, -34, -48, 0], 0x9c4229, { to: 0x5c2018, ...line });
    // the plates of its jaw
    twin([10, 4, 47, 9, 45, -8, 38, -34, 24, -44, 13, -20], 0x7a2f20);
    twin([13, 0, 43, 4, 41, -9, 35.5, -31, 25, -39, 16, -19], 0x8c3a26, { to: 0xa84a2e });
    twin([15, -44, 27, -52, 30, -46, 24, -40], 0x3a1420);
    // the crown
    L.poly([-60, 38, -60, 60, 60, 60, 60, 38, 0, 33], 0xb8802c, { to: 0xe8b84a, ...line });
    L.poly([-60, 38, 0, 33, 60, 38, 60, 35, 0, 29.6, -60, 35], 0x3a1420);
    // the eyes, deep under it
    twin([5, 16, 10, 27, 46, 32, 47, 15, 33, 10], 0x3a1420);
    twin([17, 18.5, 21, 24.5, 36, 27.5, 41, 21.5, 35, 16.6, 22, 15], 0x2fc9ee, { line: 0x1f7f9c, lineW: 1.2 });
    twin([21, 19.2, 23.5, 22.8, 34, 24.8, 37, 21.2, 33, 18.2, 24, 17], 0xd8fbff);
  });
}

const cast = (s, mound = 0.04) => {
  s.only(s.hero, s.big, s.desert, s.deck, s.flock, s.drift, s.stones, s.dust, s.steam);
  s.dust.count = s.steam.count = 0;
  s.drift.scale.y = mound;
  s.flying = true;
  s.turn = null;
  s.hero.auto = false;
  s.hero.state = 'RUN';
  s.hero.plant = true;
  s.hero.hand('L', null).hand('R', null).look();
  s.blades = {};
  s.glow.on = s.gem.on = false;
};

const REACH = { lean: -0.32, armL: -1.6, armR: -2.7, out: 0.35 }; // the giant, looking up after him
const perch = (s, x = 0, z = 0) => s.deck.localToWorld(V(x, 0, z));

/** The lookout, one blade held flat over his eyes for a sunshade; `low` (0 to 1) brings it down to his side. */
const WATCH = { armL: 0.1, sprL: 0.35, elbL: 0.35, legL: 0.12, legR: -0.12, splay: 0.1, lean: 0.06, twist: 0 };
function shade(s, low) {
  s.hero.hand('R', [lerp(-0.27, -0.52, low), lerp(0.95, 0.12, low), lerp(0.3, 0.22, low)], { pole: [-0.25 - 0.5 * low, -0.5, 0.85 - 1.2 * low] });
  s.blades = { L: [0.3, -0.4, -1], R: [1 - 1.3 * low, -0.6 * low, 0.8 * low] };
}
/** The pennant and the birds, whatever else is going on. */
function wind(s, T, blow = 1) {
  s.cloth.forEach((c, i) => {
    c.rotation.y = (i ? 0 : -0.5) + Math.sin(T * 11 - i * 1.05) * (i ? 0.34 : 0.16) * blow;
    c.rotation.z = (blow - 1) * (i ? 0.05 : 1.3);
  });
}
/** Birds wheeling round (x, y, z), `r` metres out. */
function birds(s, T, x, y, z, r, size = 1) {
  for (let i = 0; i < s.flock.count; i++) {
    const a = T * (0.5 + (i % 3) * 0.09) + i * 2.4;
    const q = r * (0.7 + ((i * 7) % 5) * 0.13);
    _q.setFromEuler(new THREE.Euler(0, a + PI / 2, -0.35, 'YXZ'));
    _m.compose(V(x + Math.sin(a) * q, y + ((i * 5) % 7) * r * 0.06 + Math.sin(T * 2 + i) * 0.4, z + Math.cos(a) * q), _q, V(size, size * (0.5 + 0.5 * Math.sin(T * 13 + i * 2)), size));
    s.flock.setMatrixAt(i, _m);
  }
  s.flock.instanceMatrix.needsUpdate = true;
}

export default {
  id: 'aaron',
  name: 'AARON\nHUNTER',
  line: 'COMES DOWN SWINGING!',
  bpm: 160,
  set: { floor: null, look: mood('dunes', { sun: { dir: sunAt(24, 1.3), intensity: 4.4 }, fog: { density: 0.0008, falloff: 0.012 }, sky: { top: 0x0e3a88, mid: 0x4a90c8 }, terrain: { mark: 0xdcae6c } }) },
  build(s) {
    s.site.setUniforms({ kickers: [] }, s.look);
    s.desert = s.prop(desert(), { mat: s.site.mats.terrain });
    s.desert.castShadow = false;
    s.drift = s.prop(drift(), { mat: s.site.mats.terrain });
    s.drift.castShadow = false;
    s.stones = [];
    for (let i = 0; i < 14; i++) s.stones.push(s.prop(column([7, 10.5, 4, 8.5, 11, 5.5, 9][(i * 3) % 7], i + 5), { at: [(i % 2 ? 1 : -1) * 12.5, -0.3, 25 + Math.floor(i / 2) * 9.5] }));
    s.big = s.boss('dunewarden', { scale: S, rate: 60 });
    weather(s.big.rig);
    s.lights = [];
    s.big.rig.torso.traverse((m) => m.isMesh && m.geometry.attributes.aGlow && !m.userData.ink && s.lights.push([m.geometry.attributes.aGlow, m.geometry.attributes.aGlow.array.slice()]));
    s.deck = s.prop(post());
    s.deck.scale.setScalar(1 / S);
    s.deck.position.fromArray(TIP);
    s.big.rig.torso.add(s.deck);
    s.deck.add(pennant(s));
    s.flock = s.prop(new THREE.InstancedMesh(merge([P(GEO.box, 0x2a2430, 0.45, 0.22, 0, 0.95, 0.04, 0.3, null, 0, 0.25, 0.5), P(GEO.box, 0x2a2430, -0.45, 0.22, 0, 0.95, 0.04, 0.3, null, 0, -0.25, -0.5), P(GEO.ico, 0x2a2430, 0, 0, 0, 0.2, 0.18, 0.7)], { raw: true }), s.mat, 11));
    s.hero.onPose = (rig) => {
      if (s.turn) rig.body.quaternion.copy(s.turn);
      for (const side of ['L', 'R']) aim(rig, side, s.blades[side]);
    };
    s.sand = s.prop(new THREE.InstancedMesh(merge([P(GEO.cone, 0xe3b377, 0, 0.1, 0, 1, 0.8, 1), P(GEO.cone, 0xd9a565, 0.5, -0.1, 0.3, 0.7, 0.7, 0.7), P(GEO.cone, 0xecc088, -0.5, 0.15, -0.2, 0.6, 0.6, 0.6)], { raw: true }), s.mat, 110));
    s.dust = cloud(s, 220, 0xcf9a5e, 0xf3d6a4);
    s.steam = cloud(s, 60, 0xc9d8e4, 0xffffff);
    s.sand.userData.streams = Array.from({ length: 110 }, (_, i) => {
      const a = s.rnd() * TAU;
      const [x, y, z, r] = [[0, 62, 2.5, 8.8], [20, 55, 0, 9.8], [-20, 55, 0, 9.8], [0, 46, 0, 17], [23, 24, 1, 7.5], [-23, 24, 1, 7.5]][i % 6];
      const from = [0.45, 0.9, 0.9, 1.1, 1.5, 1.4][i % 6] + s.rnd() * 0.7;
      return [x + Math.sin(a) * r, y, z + Math.cos(a) * r * 0.8, from, from + 0.3 + s.rnd() * 0.9, 0.35 + s.rnd() * 0.75];
    });
    s.glow = s.spot({ from: [0.5, 9, 10], at: [0, 16.8, 3.5], angle: 0.4, color: CYAN, beam: 0, on: false });
    s.gem = s.spot({ from: [0, 60, 10], at: [0, 90, 8], angle: 0.35, color: 0xdff4ff, beam: 0, on: false }); // the light of its brow on his face
    s.way = swing(s);
    // the node previews leave out small things far off, and he is one
    for (const o of [s.hero.pm.group, s.cloth[0]]) o.traverse((m) => m.isMesh && (m.geometry.computeBoundingSphere(), (m.geometry.boundingSphere.radius = 1)));
    s.hero.outline();
  },
  shots: [
    // ---- the highest thing for miles, and somebody on it
    {
      beats: 5,
      start(s) {
        cast(s, 1);
        wake(s, 0);
        giant(s, { y: BURIED });
        const p = perch(s);
        s.hero.place(p.x, p.z, 0.1, p.y).pose(WATCH);
        shade(s, 0);
        s.hero.settle();
      },
      play(s, t) {
        giant(s, { y: BURIED });
        wind(s, s.T);
        birds(s, s.T, 2, 14, -17, 14);
        const n = Math.floor(t / BEAT + 0.02);
        s.cam.set([2.5, 2.4, lerp(106, 98, t / 1.875)], n < 3 ? [0, 15, 0] : n < 4 ? [0.2, 15.2, 3] : [0.25, 17.2, 3.5], n < 3 ? 27 : n < 4 ? 11.5 : 4.4);
      },
    },
    // ---- the lookout, his blade for a sunshade. Nothing out there. Something under him
    {
      beats: 4,
      start(s) {
        cast(s, 1);
        s.sunFrom(34, 0.95);
        wake(s, 0);
        giant(s, { y: BURIED });
        const p = perch(s);
        s.hero.place(p.x, p.z, 0.1, p.y);
        s.hero.pose({ ...WATCH, twist: -0.4 }, 1, 14);
        shade(s, 0);
        s.hero.settle();
        s.glow.on = true;
      },
      cues: [[0.75, (s) => s.cam.shake(0.25)]],
      play(s, t) {
        const k = ease.out(span(t, 0.72, 1.1));
        giant(s, { y: BURIED + (k ? wob(t, 14) * 0.03 : 0) });
        s.hero.pos.copy(perch(s));
        wind(s, s.T, 1 - ease.io(span(t, 0.65, 1)));
        birds(s, s.T, 6, 17, -60, 22);
        const low = ease.io(span(t, 0.95, 1.4));
        const sweep = key(t, [[0, -0.4], [0.62, 0.35], [0.8, 0.35], [1.1, 0]]);
        s.hero.pose({ ...WATCH, twist: sweep, lean: 0.06 + 0.12 * low }, 1, 14);
        shade(s, low);
        s.hero.look(sweep * 0.9, key(t, [[0.8, 0.02], [1.15, 0.55, 'out']]));
        s.glow.power = 5 * k * (0.85 + 0.15 * Math.sin(t * 60));
        s.sunFrom(34, lerp(0.95, 2.3, k)); // the daylight goes off him as the other comes up from below
        s.cam.set([0.5, 16.1, lerp(7.3, 6.7, t / 1.5)], [0.1, 16.95, 3.5], 32);
      },
    },
    // ---- it opens its eyes, and stands up
    {
      beats: 6,
      start(s) {
        cast(s, 1);
        s.sunFrom(30, 0.9);
        wake(s, 0);
        giant(s, { y: BURIED });
        const p = perch(s);
        s.hero.place(p.x, p.z, 0, p.y).pose({ legL: 0.5, kneeL: 0.9, legR: -0.1, kneeR: 0.9, splay: 0.3, armL: 0.3, sprL: 1, armR: 0.2, sprR: 1, lean: 0.2 }).settle();
        s.sand.visible = true;
      },
      cues: [
        [0.17, (s) => wake(s, 0.5)],
        [0.22, (s) => wake(s, 0)],
        [BEAT, (s) => wake(s, 1).sfx('shrine', 0.6, 0.5)],
        [0.45, (s) => s.cam.shake(0.5)],
        [0.9, (s) => s.sfx('pot', 0.6, 0.45)],
        [1.3, (s) => s.sfx('pot', 0.5, 0.38)],
        [1.95, (s) => s.sfx('roar', 1, 0.55).sfx('roar', 0.8, 0.8)],
        [1.125, (s) => slam(s, -23, 30)],
        [1.5, (s) => slam(s, 23, 26)],
      ],
      play(s, t) {
        const y = rise(t);
        const push = clamp(-Math.acos(clamp((41 + y) / 30, 0, 1)), -1.57, -0.12);
        giant(s, {
          y,
          lean: key(t, [[0.4, 0], [1.1, 0.22], [1.8, 0.04], [2.15, -0.12, 'out3']]),
          out: key(t, [[1.75, 0.1], [2.15, 0.42, 'out3']]),
          armR: key(t, [[0.4, -0.4], [0.85, -2.3], [1.125, push, 'in3'], [1.8, push], [2.15, 0.25, 'out3']]),
          armL: key(t, [[0.75, -0.4], [1.2, -2.2], [1.5, push, 'in3'], [1.8, push], [2.15, 0.25, 'out3']]),
        });
        s.hero.pos.copy(perch(s));
        wind(s, s.T);
        birds(s, s.T * 1.5, 2, 14 + 24 * t, -17, 14 + 12 * t);
        s.drift.scale.y = key(t, [[0, 1], [0.4, 2.4, 'out'], [1.2, 0.04]]);
        pour(s, t);
        s.stones.forEach((c, i) => {
          const from = 0.55 + i * 0.09;
          const side = i % 2 ? 1 : -1;
          if (i < 6 && i !== 3) c.rotation.set(ease.bounce(span(t, from, from + 0.7)) * 1.2, 0, ease.bounce(span(t, from, from + 0.7)) * -side * 1.1);
        });
        s.dust.count = 0;
        billow(s, t - 0.45, 0, 2, 27, 90, 8);
        billow(s, t - 1.125, -23, 30, 13, 44, 6);
        billow(s, t - 1.5, 23, 26, 13, 44, 6);
        s.cam.set(key(t, [[0, [2.5, 2.2, 52]], [0.45, [2.5, 2.2, 53]], [2.1, [4, 2.4, 70]]]), key(t, [[0, [0, 9.5, 0]], [0.45, [0, 10, 0]], [2.1, [0, 37, 0]]]), key(t, [[0, 34], [0.45, 36], [2.1, 63]]));
        s.cam.shake(0.22 * span(t, 0.4, 0.7) * (1 - span(t, 1.8, 2.25)));
      },
    },
    // ---- off the edge, down the front, through the legs, up the back, over the shoulder: one take
    {
      beats: 15,
      start(s) {
        cast(s);
        wake(s, 1);
        giant(s, warden(0));
        const p = perch(s);
        s.hero.place(p.x, p.z, 0, p.y).pose({ legL: 0.4, kneeL: 0.6, legR: -0.1, kneeR: 0.6, armL: 0.2, sprL: 0.8, armR: 0.2, sprR: 0.8 }).settle();
      },
      cues: [
        [OFF, (s) => s.sfx('steam', 0.8).sfx('dash', 0.6, 0.8).hit('whoosh', 0.9)],
        [1.22, (s) => s.sfx('edge', 0.7, 1.1)],
        [1.6, (s) => s.hit('whoosh', 1, 0.7)],
        [3.2, (s) => s.hit('whoosh', 0.9, 0.9)],
        [4.75, (s) => s.hit('whoosh', 0.9, 1.1)],
        [5.2, (s) => s.sfx('dashjump', 0.6, 0.7)],
        ...LINES.flatMap((l, i) => [
          [l.from * BEAT - FLY, (s) => s.sfx('hook', 0.9).sfx('steam', 0.4)],
          [l.from * BEAT, (s) => bite(s, i)],
        ]),
        [3.0, (s) => {
          s.cam.shake(0.7);
          s.fx.dust(-7, 0.5, 6, 30, 14, 10, 5, 0.9);
        }],
      ],
      play(s, t) {
        s.dust.count = s.steam.count = 0;
        giant(s, warden(t));
        wind(s, s.T);
        birds(s, s.T, 0, 11, -34, 16);
        const h = s.hero;
        let hip;
        let tip = Y;
        if (t < OFF) {
          h.pos.copy(perch(s));
          hip = h.pos.clone().add(V(0, HIP, 0));
          h.pose(t < 0.2 ? { legL: 0.3, kneeL: 0.5, legR: -0.1, kneeR: 0.5, armL: 0.2, sprL: 0.7, armR: 0.2, sprR: 0.7 } : { lean: 0.6, legL: 0.6, kneeL: 1.2, legR: -0.3, kneeR: 1.1, armL: -0.9, sprL: 0.4, armR: -0.9, sprR: 0.4, head: -0.3 });
        } else {
          const w = on(s.way, t);
          hip = w.p;
          h.pos.copy(hip).y -= HIP;
          h.state = 'AIR';
          s.turn = w.turn;
          tip = w.tip;
          // heels over head, a word with the giant in passing, and then head first with his blades swept back like wings
          const over = LINES.some((l) => t > l.to * BEAT - 0.02 && t < l.to * BEAT + 0.12) || span(t, OFF + 0.06, 0.98) % 1 > 0 || span(t, 1.56, 1.76) % 1 > 0;
          const hello = ease.io(span(t, 1.0, 1.16)) * (1 - ease.io(span(t, 1.5, 1.6)));
          h.pose(over ? TUCK : hello ? PASS : t < 2.1 ? DIVE : WINGS, 1, 13);
          h.look(0.55 * hello, 0, 0);
          h.hand('R', [-0.27, 0.95, 0.3], { w: hello, pole: [-0.25, -0.5, 0.85] });
          s.blades = { L: [0.3, -1, -0.2], R: hello > 0.5 ? [1, 0, 0] : [-0.3, -1, -0.2] };
          trail(s, t);
        }
        // the foot he has just gone under comes down, and the sand jumps all along it
        const stomp = ease.out(span(t, 3, 3.16)) * (1 - ease.in(span(t, 3.2, 3.8)));
        for (let i = 0; i < 16; i++) puff(s.dust, -2.9 - (i % 3) * 0.5, 0.2 + stomp * (0.6 + 2.8 * ((i * 0.618) % 1)), 11.5 - i * 1.3, stomp * (1.4 + (i % 4) * 0.4), i);
        s.sunFrom(key(t, [[2.8, 28], [3.5, 34]]), key(t, [[0, 0.9], [2.9, 0.9], [3.6, 2.7], [4.6, 2.7], [5.3, 1.6]]));
        // the lens: round him, on [heading, height] and so many metres off
        const [az, el, d] = glide(t, LENS);
        const eye = V(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(hip);
        s.cam.set(eye, hip, key(t, [[0, 62], [0.9, 66], [1.2, 56], [1.56, 56], [2.0, 66], [2.9, 74], [3.6, 66], [5.6, 62]]), 0.5 * bank(eye, hip, tip));
        s.cam.shift(key(t, [[0.9, 0], [1.2, -0.14], [1.56, -0.14], [1.9, 0]]), 0);
        s.speed = key(t, [[1.7, 0], [2.4, 0.5], [3.3, 0.5], [3.7, 0]]);
      },
      after: lines,
    },
    // ---- the top of the swing: nothing holds him up, and nothing pulls him down. Then something does
    {
      beats: 3,
      start(s) {
        cast(s);
        wake(s, 1);
        s.sunFrom(30, 0.55);
        s.hero.state = 'AIR';
        s.hero.place(0, 8, 0.3, 91).pose(HANG).settle();
      },
      play(s, t) {
        giant(s, REACH);
        wind(s, s.T, 0.2);
        birds(s, s.T * 0.25, 0, 90.5, 1, 5.5, 0.42);
        const h = s.hero;
        const k = t / (3 * BEAT);
        const over = ease.in(span(t, 0.7, 3 * BEAT));
        h.pos.y = 91 + 0.6 * ease.out(k) - 0.4 * over;
        h.twirl = lerp(-0.25, 0.1, k);
        h.cart = lerp(0.35, 0.12, k);
        h.flip = lerp(-0.25, 0.05, k) + over;
        h.look(0, 0.45 * ease.io(span(t, 0.5, 0.8)));
        if (over) h.pose({ ...HANG, armL: -0.5, armR: -0.5, sprL: 1.2, sprR: 1.2 }, 1, 8);
        s.cam.set([lerp(1.6, 1.1, k), 91, 13.7], [-0.42, 92.45, 8], lerp(38, 33, ease.io(k)));
      },
      after(s, t) {
        const from = s.hero.point('body', [0, 0.04, -0.2]);
        cable(s, from, from.clone().add(V(-2.6, 0.9 - t * 0.3, 0.4)), 0.9);
      },
    },
    // ---- down, past his own lookout post, on to the light on its brow
    {
      beats: 3,
      start(s) {
        cast(s);
        wake(s, 1);
        s.sunFrom(30, 0.6);
        s.hero.state = 'AIR';
        s.hero.place(0, 9, 0, 95).pose(STOOP).settle();
      },
      cues: [[1.04, (s) => s.impact(0.09)]],
      play(s, t) {
        giant(s, { ...REACH, armL: -2.75, armR: -2.75, out: key(t, [[0, 0.1], [0.62, -0.27, 'in'], [1.1, -0.36, 'out']]) });
        wind(s, s.T);
        const at = (x, y, z) => s.big.rig.torso.localToWorld(V(x, y, z));
        const eye = at(0.4, 3.2, 1.3);
        const up = at(0.3, 6.6, 0.4).sub(eye).normalize(); // the way he comes from
        // he grows as steadily as a thing does that is about to hit you
        const far = 15 * (1.5 / 15) ** span(t, 0.08, 1.04);
        const hip = eye.clone().addScaledVector(up, far + 0.55);
        s.hero.pos.copy(hip).y -= HIP;
        s.cam.set(eye, at(0.05, 5.0, 0.55), 62);
        const cut = span(t, 0.88, 1.04);
        s.hero.pose(t < 0.62 ? STOOP : cut <= 0 ? { ...STOOP, armL: 2.5, armR: 2.5, elbL: 0.7, elbR: 0.7, sprL: 0.7, sprR: 0.7 } : { ...STOOP, armL: 1.6, armR: 1.6, sprL: -0.5, sprR: -0.5 }, 1, 22);
        const right = up.clone().cross(Y).normalize();
        s.turn = facing(up.clone().negate(), right.clone().cross(up).negate());
        s.blades = t < 0.62 ? { L: [0.3, -1, -0.2], R: [-0.3, -1, -0.2] } : cut <= 0 ? { L: [0.7, 0, -1], R: [-0.7, 0, -1] } : { L: [-1, 0.2, 0.3], R: [1, 0.2, 0.3] };
        s.gem.on = true;
        s.gem.from.copy(eye);
        s.gem.at.copy(hip);
        s.gem.power = 1.9;
        // two strokes across the whole picture, and the card is behind them
        [1, -1].forEach((x, i) => {
          const k = ease.out(span(t, CUTS[i], CUTS[i] + 0.07));
          if (k > 0) s.ink.stroke(-x * s.ink.w * 1.5, 82, lerp(-x, x, k) * s.ink.w * 1.5, lerp(82, -82, k), 30, 0xfff6df, { w1: 3 });
        });
      },
    },
  ],

  // An orchestra, in D minor and in three. The tune is four notes: down to the bottom of a swing and
  // up the other side. Every line he throws takes it a third higher, until it stops at the top one
  // note short of home; the card has that note, in the major.
  score(m) {
    const [far, watch, rise, leap, still, drop, card] = [0, 1, 2, 3, 4, 5, 'splash'].map((i) => m.shot(i));

    // ---- the tune on a flute, by itself in the wind; a drum for each step nearer
    m.air(far, 9.5, 520, 1.1).note('pad', far, 'D3+A3', 6.6, 0.6);
    m.seq('flute', far, 'D5 - A4 D5 F5 - | E5 - - - D5 - | A4 -', { vol: 0.45 });
    m.hit('taiko', far + 3, 0.45, 1.15).hit('taiko', far + 4, 0.6, 1.07).hit('taiko', watch, 0.8);
    // the flag drops, the flute stops, and something under him moves
    m.hit('thump', watch + 2, 1).hit('thump', watch + 3, 1.2).note('sub', watch + 2, 'D2', 2, 0.5);
    m.note('strings', watch + 2, 'D3', 2, 0.35).note('strings', watch + 2.75, 'Eb3', 1.25, 0.55).swell(watch + 2, 2, 0.8);

    // ---- it opens its eyes, and stands up: a chord to a blow, climbing
    m.hit('boom', rise, 0.6).air(rise, 6, 110, 2.4);
    m.note('braam', rise + 1, 'D1', 1.8, 1).note('choir', rise + 1, 'D3+A3', 1.8, 0.5).hit('impact', rise + 1, 0.7);
    m.seq('timpani', rise + 1.5, '<D2 <D2 <D2 D2 D2 D2', { step: 0.25, vol: 0.6 });
    [['F1', 'F3+C4+F4'], ['G1', 'G3+D4+G4'], ['A1', 'A3+E4+A4']].forEach(([low, chord], i) => {
      const at = rise + 3 + i;
      m.note('braam', at, low, 0.9, 1).note('brass', at, chord, 0.9, 1).note('choir', at, chord, 0.95, 0.55).hit('taiko', at, 1.1, 0.9).hit('crash', at, 0.35 + 0.15 * i);
    });
    m.riser(rise + 3, 3, 0.7).drums(rise + 5, { snare: 'ooxx', taiko: '..xX' }, { vol: 0.8 });

    // ---- off the edge at a gallop; then time all but stops, and the tune with it, on a music box
    m.hit('impact', leap, 0.7).seq('tuba', leap, 'D2 - . D2 -', { vol: 0.9 });
    m.seq('stab', leap, 'D4 A3 D4 F4 D4', { vol: 1.7, gate: 0.6 });
    m.drums(leap, { taiko: 'X.....x...', shaker: 'x.x.x.x.x.' }, { vol: 0.9 });
    const slow = leap + 2.65;
    m.seq('musicbox', slow, 'D6 A5 D6 F6', { step: 0.55, vol: 0.4 });
    m.note('choir', slow, 'A4+D5', 1.8, 0.35).note('sub', slow, 'D2', 1.8, 0.5).hit('boom', slow, 0.5, 0.8);
    m.riser(leap + 4.4, 1.6, 0.9).seq('strings', leap + 4.5, 'D4 E4 F4 G4 A4 C#5', { step: 0.25, vol: 1.2 });
    m.drums(leap + 5, { snare: 'ooxX', tom: 'x.xX' }, { vol: 0.9 });

    // ---- three lines, three swings: everybody
    [
      ['D4 - A3 D4 F4 -', 'D4 A3 D4 F4 D4 A3', 'D2', 'A1', 'D4+F4+A4', 'D1'],
      ['F4 - C4 F4 A4 -', 'C4 A3 C4 F4 C4 A3', 'F2', 'C2', 'F4+A4+C5', 'F1'],
      ['A4 - E4 A4 C#5 -', 'C#4 A3 C#4 E4 C#4 A3', 'A1', 'E2', 'A4+C#5+E5', 'A1'],
    ].forEach(([tune, run, root, fifth, chord, low], i) => {
      const at = leap + LINES[i].from;
      m.seq('brass', at, tune, { vol: 1.7, gate: 0.85 });
      m.seq('strings', at, tune, { vol: 1.2, up: 12 });
      m.seq('stab', at, run, { vol: 1.4, gate: 0.6 });
      m.note('choir', at, chord, 2.9, 0.4).note('braam', at, low, 1.4, 0.5).hit('crash', at, 0.6);
      m.seq('tuba', at, `${root} - ${root} ${root} - ${fifth}`, { vol: 0.7 });
      m.seq('timpani', at, `>${root} . . ${root} . ${fifth}`, { vol: 0.5 });
      m.drums(at, { taiko: 'X.....x...x.', snare: ['o.....o.ooxx', 'o..o..o.xxxx', 'o.o.ooxxxxXX'][i], shaker: 'x.x.x.x.x.x.' }, { vol: 0.7 });
    });
    m.riser(still - 3, 3, 0.8);

    // ---- nothing: the wind, one bell, his heart
    m.air(still, 3.2, 900, 1.2).note('bell', still + 0.75, 'A6', 1, 0.28);
    m.hit('thump', still + 2, 0.6).hit('thump', still + 2.4, 0.45);

    // ---- down the scale with him, and two cuts in the gap
    m.seq('strings', drop, 'D6 C#6 Bb5 A5 G5 F5 E5 D5 C#5 Bb4', { step: 0.25, vol: 1.2 });
    m.seq('stab', drop, 'D5 C#5 Bb4 A4 G4 F4 E4 D4 C#4 Bb3', { step: 0.25, vol: 1.4 });
    m.seq('timpani', drop, '<A2 <A2 <A2 A2 A2 A2 A2 >A2 >A2 >A2', { step: 0.25, vol: 0.6 });
    m.drums(drop, { snare: 'ooooxxxxXX' }, { vol: 0.8 });
    m.riser(drop, 2.5, 1).hit('whoosh', drop + 1, 0.9, 0.5);
    for (const [i, t] of CUTS.entries()) m.hit('slash', drop + m.sec(t), 1.3, 0.85 + 0.3 * i);

    // ---- home
    m.hit('impact', card, 0.9).hit('boom', card, 0.6).hit('crash', card, 0.8).note('braam', card, 'D1', 2.6, 0.8);
    m.seq('brass', card, 'D5+A4 - A4+F#4 D5+A4 F#5+D5 - | F5+D5 - D5+Bb4 F5+D5 G5+E5 - | A5+F#5 - - - - -', { vol: 1.2, gate: 0.85 });
    m.seq('strings', card, 'D6 - A5 D6 F#6 - | F6 - D6 F6 G6 - | A6 - - - - -', { vol: 0.6 });
    m.seq('stab', card, 'D4 A3 D4 F#4 D4 A3 | D4 Bb3 D4 F4 E4 C4 | F#4 D4 A3 F#4 D4 A3', { vol: 1.3, gate: 0.6 });
    m.note('choir', card, 'D4+F#4+A4', 2.9, 0.45).note('choir', card + 3, 'D4+F4+Bb4', 1.9, 0.45).note('choir', card + 5, 'E4+G4+C5', 0.95, 0.45).note('choir', card + 6, 'F#4+A4+D5', 2.9, 0.45);
    m.seq('tuba', card, 'D2 - D2 D2 - A1 | Bb1 - Bb1 Bb1 C2 - | D2 - D2 D2 - A1', { vol: 0.9 });
    m.seq('timpani', card, '>D3 . . D3 . A2 | >Bb2 . . . >C3 C3 | >D3 . A2 D3 . A2', { vol: 0.6 });
    m.drums(card, { taiko: 'X.....x...x.X.....x.x.x.X.....x...x.', snare: '......o.ooxx......o.xxxXo.....o.ooxx', shaker: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.' }, { vol: 0.75 });
    const end = card + 9;
    m.note('brass', end, 'D5+F#5+A5', 0.5, 1).note('strings', end, 'D5+D6', 1.6, 0.6).note('choir', end, 'D4+F#4+A4', 1.8, 0.5).note('braam', end, 'D1', 1, 0.8);
    m.note('timpani', end, 'D2', 1, 0.9).hit('impact', end, 0.9).hit('crash', end, 0.8).hit('taiko', end, 1.1);
  },

  splash: {
    len: 12 * BEAT,
    side: -1,
    yaw: 0.35,
    state: 'AIR',
    freeHands: true,
    pose: { lean: 0, legL: 1.2, kneeL: 1.9, legR: -0.2, kneeR: 0.5, splay: 0.3, twist: -0.3, head: 0.05 },
    look3: [0.1, 0.1, 0],
    cam: { fov: 40, dist: 4.2, aim: 1.19, up: 0.3, roll: -0.06 },
    colors: { bg: 0x2f86cf, bg2: 0xb7e0ee, slab: 0x2c5f8a, slab2: 0x1c2b4e, name: 0xfff6df, name2: 0xffc648, edge: EDGE, band: 0x1c2b4e, tag: 0xfff6df },
    size: 27,
    pattern: 'none',
    start(s, h) {
      h.onPose = (rig) => {
        aim(rig, 'L', [1, 0.02, 0]);
        aim(rig, 'R', [-0.8, -0.6, 0.1]);
      };
    },
    // his arms come from crossed to flung wide, and then he hangs there, swinging a little on his line
    play(s, t, dt, h) {
      const k = ease.back(span(t, 0.04, 0.34));
      h.hand('L', [lerp(-0.2, 0.3, k), lerp(0.75, 1.08, k), lerp(0.5, -0.1, k)], { pole: [1, 0.1, -0.2] });
      h.hand('R', [lerp(0.2, -0.5, k), lerp(0.65, 0.35, k), 0.5], { pole: [-1, -0.6, -0.2] });
      h.pos.x = 0.12;
      h.cart = 0.5 + 0.035 * Math.sin(t * 1.9);
      h.flip = 0.15 + 0.03 * Math.sin(t * 1.9 + 1);
    },
    after(s, t, dt, h) {
      const from = h.point('body', [0, 0.04, -0.2]);
      cable(s, from, from.clone().add(V(-2, 5, -1.5)));
    },
    back: mask,
    // the two cuts that brought us here, closing
    front(L, t) {
      const k = 1 - ease.out(span(t, 0, 0.3));
      if (k > 0) for (const x of [-1, 1]) L.stroke(-x * L.w * 1.5, 82, x * L.w * 1.5, -82, 30 * k, 0xfff6df, { w1: 3 * k });
    },
  },
};
