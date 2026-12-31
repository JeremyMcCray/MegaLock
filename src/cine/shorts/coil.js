// Coil's short. "THE FLOOR IS LAVA", says the first frame, over the grid: hers is the lock that is shaking.
// It bursts, she is out of her picture, and up the grid she goes, one hero at a time, with the lava after
// her. Then up the inside of a volcano, on the only thing there is to stand on: heads. The last of them is
// not much of one, and somebody is coming up behind her. Out of the top, a long way up; and down again on
// him. So now the floor is his face. It holds for about as long as you would think.
//
// It goes round: he goes off like a cork, she goes up out of the picture, and the lava that comes up after
// her is the lava at the foot of the grid.
//
// In order: words; lava, painted and modelled; the volcano; him; how she gets about; and the film.

import * as THREE from 'three';
import { P, GEO, ell, cap, tris } from '../../geo.js';
import { glow, ink } from '../../gfx.js';
import { act, bounce, fly, jelly, land, onScreen, spring, squish, CROUCH, FALL, PRESS, PUSH, REACH, REST, STAG, TADA } from '../films/coil.js';
import { clamp, ease, hop, key, lerp, mulberry32, span, PI, TAU } from '../kit.js';
import { mood, sunAt, MOODS } from '../looks.js';
import { ask, opening } from '../roster.js';
import { shout } from '../type.js';

const BPM = 160;
const B = 60 / BPM; // one beat (s)
const EDGE = 0x12051c;
const CREAM = 0xfff0d0;
const HOT = 0xff5a14;
const YOLK = 0xfff2a0;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

// ------------------------------------------------------------------ light

/** Inside the volcano: violet rock, with the light coming from under everybody. */
const INSIDE = mood(MOODS.void, {
  sun: { dir: sunAt(38, 0.75), color: 0xfff0e0, intensity: 3.6 },
  hemi: { sky: 0x8a78e8, ground: 0xff6a20, intensity: 1.75 },
  fill: { color: 0xff8a4a, intensity: 0.7 },
  fog: { color: 0x4a2478, sun: 0x7a2c70, density: 0.017 },
  grade: { saturation: 1.12, contrast: 1.04, vignette: 0.16 },
  bloom: { strength: 0.4, threshold: 1.05 },
});
/** And out of the top of it. */
const OUTSIDE = mood(MOODS.void, {
  sun: { dir: sunAt(40, 0.7), color: 0xfff2dc, intensity: 4 },
  hemi: { sky: 0x9adcf0, ground: 0xff8a4a, intensity: 1.7 },
  fill: { color: 0xffb080, intensity: 0.6 },
  fog: { color: 0x2f8fa8, sun: 0x2f8fa8, density: 0.004 },
  grade: { saturation: 1.12, contrast: 1.04, vignette: 0.12 },
  bloom: { strength: 0.35, threshold: 1.15 },
});

// ------------------------------------------------------------------ words

/** What the film is about, across the top of the grid; the second line lands `since` seconds ago. */
function floorIs(L, since) {
  shout(L, 'THE FLOOR IS', 0, 38.4, 5.6, 0xffffff, 0xcfe4ff, 9, 0.03, EDGE);
  shout(L, 'LAVA', 0, 28.6, 12, YOLK, HOT, since, 0.03, EDGE);
}

/** Three short lines out to either side of a blow, at a point of the set. */
function whack(s, x, y, z, since, size = 6) {
  const k = span(since, 0, 0.16);
  if (since < 0 || k >= 1) return;
  const [px, py] = onScreen(s, x, y, z);
  dashes(s.ink, px, py, k, size);
}
function dashes(L, x, y, k, size) {
  for (const a of [-0.4, 0, 0.4, PI - 0.4, PI, PI + 0.4]) {
    const [dx, dy] = [Math.cos(a) * size, Math.sin(a) * size];
    L.stroke(x + dx * (0.7 + k * 1.1), y + dy * (0.7 + k * 1.1), x + dx * (1.4 + k * 1.2), y + dy * (1.4 + k * 1.2), size * 0.16 * (1 - k), CREAM);
  }
}

// ------------------------------------------------------------------ lava, painted: for in front of the grid

/** Lava up to height `y` of the screen, on a layer: a glow over it, three waves, and what they throw up. */
function flood(L, y, t) {
  const w = 34;
  for (let i = 0; i < 9; i++) L.rect(-w, y - 2, w * 2, 3 + i * i * 0.36, 0xff5a10, { alpha: 0.075 });
  const crest = (x, k) => y + [2.6, 1.1, 0][k] + Math.sin(x * 0.21 + t * [2.1, -2.9, 3.6][k] + k * 2) * 1.5 + Math.sin(x * 0.47 - t * [3.4, 2.6, -4.2][k] + k) * 0.8;
  const wave = (k, color, to, below = 0) => {
    const p = [];
    for (let x = -w; x <= w; x += 2) p.push(x, crest(x, k) - below);
    p.push(w, Math.min(-60, y - 10), -w, Math.min(-60, y - 10));
    L.poly(p, color, to === undefined ? {} : { to });
  };
  // blobs thrown up from behind the front wave
  const rnd = mulberry32(21);
  const blobs = Array.from({ length: 11 }, () => [(rnd() - 0.5) * 60, 0.55 + rnd() * 0.5, rnd(), 5 + rnd() * 8, 0.8 + rnd() * 0.9]);
  wave(0, 0xb81c10);
  for (const [x, every, from, high, r] of blobs) {
    const k = (t / every + from) % 1;
    const q = r * (1.1 - 0.4 * k);
    const at = [x + (k - 0.5) * 4, crest(x, 1) - 1.5 + hop(k, high)];
    L.circle(...at, q + 0.35, 0xb81c10).circle(...at, q, 0xff8a1c).circle(at[0] - q * 0.25, at[1] + q * 0.3, q * 0.45, 0xffe27a);
  }
  wave(1, 0xff4a10);
  wave(2, 0xffe884);
  wave(2, 0xff9a22, 0xf0380c, 1);
  // darker skin on it, drifting
  for (let i = 0; i < 9; i++) {
    const x = ((((i * 7.7 + t * (i % 2 ? 5 : -4)) % 68) + 68) % 68) - 34;
    const d = 5 + ((i * 5.3) % 14);
    L.at(x, crest(x, 2) - d, { sx: 1, sy: 0.34 }, () => L.circle(0, 0, 2.2 + (i % 3), 0xd8300c, { alpha: 0.75 }));
  }
}

// ------------------------------------------------------------------ and modelled: for everywhere else

const SEA = 18; // how wide the sheet of it is (m)
/** A round sheet of lava. `sea.at(t, y, k, rough)` puts it at height `y`, `k` times the size, as it is at time `t`. */
function lava(s) {
  const n = 84;
  const g = new THREE.PlaneGeometry(SEA, SEA, n, n).rotateX(-PI / 2);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((n + 1) ** 2 * 3), 3));
  const flat = g.attributes.position;
  for (let i = 0; i < flat.count; i++) {
    const [x, z] = [flat.getX(i), flat.getZ(i)];
    const q = Math.max(Math.abs(x), Math.abs(z)) / (Math.hypot(x, z) || 1);
    flat.setX(i, x * q).setZ(i, z * q);
  }
  const mesh = s.prop(new THREE.Mesh(g, glow({ key: 'coillava', power: 1.25, fog: false })), { ink: false });
  const [SKIN, DEEP, MID, VEIN] = [0xc42a08, 0xee4a0c, 0xff7a14, 0xffb83a].map((c) => new THREE.Color(c));
  mesh.at = (t, y, k = 1, rough = 1) => {
    mesh.position.set(0, y, 0);
    mesh.scale.set(k, 1, k);
    const { position: p, color: c } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i) * k, p.getZ(i) * k];
      const u = Math.sin(x * 0.8 + Math.sin(z * 0.6 + t * 0.9) * 1.3 + t * 0.7) * Math.sin(z * 0.75 + Math.sin(x * 0.5 - t * 1.1) * 1.4);
      p.setY(i, (Math.sin(x * 0.7 + t * 2.3) + Math.sin(z * 0.8 - t * 2.9)) * 0.13 * rough);
      const d = Math.abs(u);
      _c.lerpColors(MID, u > 0 ? DEEP : SKIN, ease.io(Math.min(1, d * 1.5))).lerp(VEIN, Math.exp(-((d / 0.21) ** 2)) * 0.9);
      c.setXYZ(i, _c.r, _c.g, _c.b);
    }
    p.needsUpdate = c.needsUpdate = true;
  };
  return mesh;
}

/** Drops of it: `s.drops.put(x, y, z, size)`, afresh every frame. */
function dropsOf(s) {
  const ball = P(GEO.ico1, 0xffffff, 0, 0, 0, 1, 1, 1);
  const { position: p, color: c } = ball.attributes;
  const [top, foot] = [new THREE.Color(0xffffe0), new THREE.Color(0xe83a18)];
  for (let i = 0; i < p.count; i++) _c.lerpColors(foot, top, span(p.getY(i), -0.4, 0.45)).toArray(c.array, i * 3);
  const mesh = s.prop(new THREE.InstancedMesh(ball, glow({ key: 'coildrops', power: 1.2, fog: false }), 420), { ink: false });
  mesh.setColorAt(0, _c.set(0xffffff));
  mesh.put = (x, y, z, r, hot = 0, long = 1) => {
    if (mesh.count >= 420 || r < 0.004) return;
    mesh.setMatrixAt(mesh.count, _m.compose(_p.set(x, y, z), _q.identity(), _s.set(r * 2, r * 2 * long, r * 2)));
    mesh.setColorAt(mesh.count++, _c.set(hot > 0.65 ? 0xffc030 : 0xff7a18));
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  };
  return mesh;
}

/** A crown of lava thrown up from (x, y, z) `t` seconds ago: `n` drops, `up` and `wide` m/s, from a ring `r` across. */
function splash(s, x, y, z, t, { n = 26, up = 9, wide = 3, r = 0.5, size = 0.2, seed = 5, grav = 22 } = {}) {
  if (t < 0 || t > 1.6) return;
  const rnd = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd()) / n) * TAU;
    const v = up * (0.45 + rnd() * 0.75);
    const h = wide * (0.5 + rnd() * 0.7);
    const q = size * (0.5 + rnd());
    const hy = v * t - (grav / 2) * t * t;
    if (hy < -0.3) continue;
    const hot = rnd();
    for (let j = 0; j < 2; j++) {
      const b = Math.max(0, t - j * 0.03); // with a smaller one after it
      s.drops.put(x + Math.sin(a) * (r + h * b), y + v * b - (grav / 2) * b * b, z + Math.cos(a) * (r + h * b), q * (1 - j * 0.45) * clamp((1.3 - t) * 1.6, 0, 1), hot, 1 + Math.min(0.9, Math.abs(v - grav * b) * 0.06));
    }
  }
}

// ------------------------------------------------------------------ the volcano

/** Rough rock spun from an outline: `rows` of [metres from the middle, height]. paint(wedge, row) is its colour, or null for a gap in it. */
function crag(rows, n, paint, { inside = false, rough = 0.12, seed = 3 } = {}) {
  const rnd = mulberry32(seed);
  const jut = rows.map(([r]) => Array.from({ length: n }, () => [r * (1 + (rnd() - 0.5) * rough * 2), (rnd() - 0.5) * rough * Math.min(r, 6)]));
  const at = (i, j) => {
    const [r, up] = jut[j][i % n];
    const a = (i / n) * TAU;
    return [Math.sin(a) * r, rows[j][1] + up, Math.cos(a) * r];
  };
  const [pos, col] = [[], []];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j + 1 < rows.length; j++) {
      const hue = paint(i, j, rnd());
      if (hue === null) continue;
      _c.set(hue);
      const quad = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]];
      for (const q of inside ? quad.reverse() : quad) {
        pos.push(...at(...q));
        col.push(_c.r, _c.g, _c.b);
      }
    }
  }
  return tris(pos, col);
}

const SHAFT = 8.6; // how wide it is inside (m, from the middle)
const TOP = 60; // and how high
const RIM = 30; // and how high its rim is, seen from outside (a set of its own)
const pick = (list, k) => list[Math.floor(k * list.length)];

/** A stack of rock to stand somebody on, its top at the origin. */
function stack(s, seed) {
  const rnd = mulberry32(seed);
  const parts = [P(GEO.cyl6, 0xa4b4ec, 0, -0.1, 0, 1.5, 0.22, 1.5)];
  let y = -0.2;
  while (y > -13) {
    const h = 0.7 + rnd() * 0.7;
    const w = 1.15 + rnd() * 0.35 - y * 0.05;
    parts.push(P(GEO.cyl6, pick([0x5a66b4, 0x4d58a2, 0x6874c4], rnd()), (rnd() - 0.5) * 0.15, y - h / 2, (rnd() - 0.5) * 0.15, w, h, w, { shade: [0.8, 1.05] }, 0, rnd() * 3));
    y -= h;
  }
  return s.prop(parts);
}

// ------------------------------------------------------------------ him

const STONE = 0x4a3f48;
const LITE = 0x6a5a64;
/** Eyes and a mouth for him, on the front of his head: `face.look(x, y)` turns the eyes, `face.say(wide, tall)` opens the mouth. */
function faceOf(s, apart = 0) {
  const g = new THREE.Group();
  const add = (parts) => {
    const m = s.prop(parts, { ink: false });
    g.add(m);
    return m;
  };
  const eye = (q) => [P(GEO.cyl12, 0x140a0a, q * (0.38 + apart), 0, 0, 0.8, 0.08, 0.9, null, PI / 2), P(GEO.cyl12, 0xffffff, q * (0.38 + apart), 0, 0.02, 0.68, 0.08, 0.78, { glow: 0.2 }, PI / 2)];
  const parts = [add([...eye(1), ...eye(-1)])];
  const pupils = add([1, -1].flatMap((q) => [P(GEO.cyl12, 0x140a0a, q * (0.34 + apart), 0, 0.05, 0.26, 0.08, 0.3, null, PI / 2), P(GEO.box, 0xffffff, q * (0.34 + apart) + 0.05, 0.06, 0.1, 0.08, 0.08, 0.02, { glow: 0.6 })]));
  const mouth = add([P(GEO.cyl12, 0x240808, 0, 0, 0, 1, 0.1, 1, null, PI / 2), P(GEO.cyl12, 0xff7a1a, 0, -0.08, 0.02, 0.8, 0.1, 0.74, { glow: 0.8 }, PI / 2), P(GEO.cyl12, 0xffd860, 0, -0.24, 0.05, 0.5, 0.08, 0.36, { glow: 0.8 }, PI / 2)]);
  g.position.set(0, 2.62, 1.08);
  mouth.position.set(0, -0.78, -0.12);
  g.look = (x, y) => pupils.position.set(x * 0.17, y * 0.2, 0);
  g.say = (w, h) => mouth.scale.set(w, h, 1);
  g.all = [...parts, pupils, mouth];
  return g;
}

/** His head by itself, for when the rest of him is down the hole: the face looks along +z, the crown is on top, and its middle is at the origin. */
function headOf(s) {
  const flame = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const h = 0.9 + (i % 2) * 0.45;
    flame.push(cap(0xffb03a, Math.sin(a) * 0.5, 0.45, Math.cos(a) * 0.48, Math.sin(a) * 0.62, 0.5 + h, Math.cos(a) * 0.6, 0.2, 0.03, { glow: 0.7, top: 0xffe88a, k: 0.08, kc: 0.04 }));
  }
  const head = s.prop(
    [ell(STONE, 0, 0, 0, 0.98, 0.86, 0.85, { top: LITE, bump: [0.04, 2.1, 4] }), ell(STONE, 0, -0.5, 0, 0.8, 0.5, 0.75), ell(0x2c2430, 0, 0.62, 0.42, 0.8, 0.16, 0.3), ...flame],
    { smooth: true },
  );
  const face = faceOf(s, 0.1);
  face.position.set(0, 0.16, 0.86);
  head.add(face);
  return Object.assign(head, { face });
}

/** One of his hands, over the edge of something: the knuckles are at the origin. */
const handOf = (s) => s.prop([ell(0xff5a2a, 0, 0, 0, 0.75, 0.5, 0.62, { bump: [0.05, 2.1, 6] }), ...[-0.42, 0, 0.42].map((x) => ell(0xe04418, x, -0.12, 0.52, 0.24, 0.24, 0.34)), ...[-0.42, 0, 0.42].map((x) => cap(0x2c2430, x, -0.2, 0.72, x, -0.45, 0.95, 0.13, 0.03))], { smooth: true });

// ------------------------------------------------------------------ how she gets about

/**
 * Coil at `t` seconds, going from place to place: `list` is [{ at (s, when she lands), x, y, z, hop: how high she
 * jumps from here, over: head over heels }, ...], and put(x, y, z) puts her there. Returns the one she was last on.
 */
function bound(h, t, list, put) {
  let i = list.length - 2;
  while (i > 0 && t < list[i].at) i--;
  const [a, b] = [list[i], list[i + 1]];
  const s = t - a.at;
  if (s < PRESS) {
    put(a.x, a.y, a.z || 0);
    land(h, Math.max(0, s));
    return a;
  }
  const k = clamp((s - PRESS) / (b.at - a.at - PRESS), 0, 1);
  put(lerp(a.x, b.x, k), lerp(a.y, b.y, k) + hop(k, a.hop || 1), lerp(a.z || 0, b.z || 0, k));
  fly(h, k, !!a.over);
  return a;
}

/** The point `d` metres off that a lens has at (x, y) of the screen, in the lettering's units; and how many metres one of those is there. */
function through([eye, at, fov], x, y, d) {
  const e = new THREE.Vector3(...eye);
  const f = new THREE.Vector3(...at).sub(e).normalize();
  const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
  const u = new THREE.Vector3().crossVectors(r, f);
  const k = (1.7 * Math.tan((fov * PI) / 360) * d) / 50; // (director.js: a tall film's lens takes in 1.7 times what it says)
  return [e.addScaledVector(f, d).addScaledVector(r, x * k).addScaledVector(u, y * k), k];
}

/** A cut: the light, who is in it, and her with nothing asked of her yet. */
function cut(s, look, ...cast) {
  s.scenery(false).light(look);
  s.only(s.hero, s.drops, ...cast);
  const h = s.hero;
  h.flip = 0;
  h.scale = 1;
  h.hand('L', null).hand('R', null).look();
  s.under.on = look === INSIDE;
}
/** ... and into the pose the shot begins with. */
const ready = (s) => s.hero.settle(0.3);

// the heads, in the order she comes to them: [who, size, x, z, how high its stack is over the one before]
const STEPS = [['brute', 0.74, -1.05, 2.4, 0], ['spitter', 1.2, 1.05, 1.5, 2.3], ['bloat', 1.15, -1.1, 0, 2.3], ['lancer', 1.25, 1.05, -0.9, 2.3]];
const FIRST = 14; // how high the first of them stands (m)
const ON = [1, 2, 3, 4]; // when she lands on each (beats)
const DROP = [2.65, 2.02, 1.72, 1.3]; // how high the top of its head is, at that size of its own (m)

const HIT = 1; // when she lands on him (beats)
const HELD = 0.12; // how long everything stands still when she lands on him (s)
const GOES = 6; // when he goes off like a cork (beats)
const SHORE = -35; // how high the lava is on the screen in the first frame, and so in the last
const BREAK = 1.25; // when her lock bursts, and when she is out of her picture (beats)
const OUT = 3;

/**
 * Him stuck in the crater up to the ears, face up: `y` metres lower than he comes to rest, `flat` (1 is as he is) pressed in by whoever
 * is on him, shaken by [x, y], `rumble` (0..1) of the way to going off. Returns where there is to stand on him: between the eyes.
 */
function corked(s, y = 0, flat = 1, [jx, jy] = [0, 0], rumble = 0) {
  const K = 2.05;
  const { head } = s;
  head.scale.set(K / Math.sqrt(flat), K / Math.sqrt(flat), K * flat);
  head.position.set(jx, RIM + 0.15 + jy - y + 0.4 * rumble, 0.4);
  head.rotation.set(-0.92, 0, 0);
  s.fists.forEach((f, i) => {
    const q = i ? -1 : 1;
    f.position.set(q * 2.8 + jx, RIM + 0.55 - y * 0.6, 2.5);
    f.rotation.set(0.35, q * 0.3, q * -0.15);
    f.scale.setScalar(1.05);
  });
  return [jx, head.position.y + 1.5 * flat, 1.72];
}

/** The sky over the volcano: a pale sun, its middle at (x, y) of the screen and `r` across, and smoke going by. */
function sky(s, t, x, y, r) {
  const L = s.back;
  const w = L.w + 2;
  L.rect(-w, 0, w * 2, 52, 0x0f4f7c, { to: 0x2aa6b4 });
  L.rect(-w, -52, w * 2, 52.2, 0x2aa6b4, { to: 0x9ae0c4 });
  for (let i = 14; i > 0; i--) L.circle(x, y, r + i * i * 0.09, 0xc8f4e0, { alpha: 0.04 });
  L.circle(x, y, r, 0xfff6d4, { to: 0xffe2a0 });
  const rnd = mulberry32(4);
  for (let i = 0; i < 5; i++) {
    const cy = [-6, 4, -20, 30, 44][i];
    const cx = ((((rnd() * 90 + t * (3 + i)) % 90) + 90) % 90) - 45;
    for (let j = 0; j < 5; j++) L.circle(cx + (j - 2) * 4.2, cy + rnd() * 2, 2.4 + rnd() * 2.2 + (j % 4 ? 1.4 : 0), 0xd4f6ea);
  }
}

export default {
  id: 'coil',
  name: 'COIL',
  line: 'THE FLOOR IS LAVA!', // (no card says it: it is for the title of the video)
  tall: true,
  bpm: BPM,
  set: { floor: null, look: INSIDE },

  build(s) {
    const h = s.hero;
    h.auto = false;
    h.give = 0;
    h.long = 1;
    h.outline(0.16);
    h.onPose = (rig) => bounce(h, rig);

    s.sea = lava(s);
    s.drops = dropsOf(s);
    s.under = s.spot({ from: [0, 0, 6], at: [0, 10, 0], angle: 0.9, color: 0xff6a18, power: 9, beam: 0 }); // the lava's light, from below
    s.shaft = s.prop(crag(Array.from({ length: 30 }, (_, i) => [SHAFT + (i % 3 ? 0 : -0.7), (i / 29) * TOP]), 26, (i, j, k) => pick([0x25275c, 0x2c2f6c, 0x1f214e, 0x353a7e], k), { inside: true, rough: 0.05 }), { ink: false });
    s.shaft.castShadow = false;

    // the cone of it from outside, and what is running down that
    const cone = [[34, -30], [24, -20], [17, -12.5], [11.5, -7], [7.6, -2.8], [5.4, -0.5], [4.4, 0], [3.7, -0.5], [3.3, -2.4], [3.2, -8]];
    s.cone = s.prop(crag(cone, 30, (i, j, k) => (j > 6 ? pick([0xd8481a, 0xe85a20], k) : pick([0x4a3068, 0x563a7a, 0x3f2858, 0x62448a], k)), { rough: 0.05, seed: 9 }), { ink: false, at: [0, RIM, 0] });
    const runs = [2, 3, 8, 13, 14, 20, 26];
    s.runs = s.prop(crag(cone.slice(0, 7).map(([r, y]) => [r + 0.12, y + 0.16]), 30, (i, j, k) => (runs.includes(i) && j > i % 3 ? pick([0xff7a12, 0xff5a0a, 0xffa02a], k) : null), { rough: 0.05, seed: 9 }), { ink: false, at: [0, RIM, 0], mat: glow({ key: 'coilruns', power: 1.15, fog: false }) });

    s.steps = STEPS.map(([type, scale, x, z], i) => ({ m: s.mob(type, { scale }), rock: stack(s, 11 + i), x, z }));
    s.steps[2].m.color = [0.3, 1.15, 0.42]; // (a yellow one would be lost against the lava)
    s.wisp = s.mob('wisp', { scale: 1.3 });

    s.giant = s.boss('cinder');
    s.mug = faceOf(s);
    s.giant.rig.torso.add(s.mug);
    const thin = ink({ key: 'lavagiant', width: 0.7 }); // the line round him is made for the wide lens of play
    s.giant.rig.group.traverse((o) => {
      if (o.userData.ink) o.material = thin;
    });
    s.him = [s.giant, ...s.mug.all];
    s.head = headOf(s);
    s.fists = [handOf(s), handOf(s)];
  },

  always(s) {
    s.drops.count = 0;
  },

  // ---------------------------------------------------------------- 0: the grid. Her lock goes, and the lava comes up after her
  open: opening({
    len: 9 * B,
    unlock: BREAK * B,
    start(s, g) {
      s.hero.state = 'AIR';
      s.hero.look().place(0, 0, 0, 400);
      s.under.on = false;
      const top = (id) => g.cell(id).y + g.cell(id).h / 2;
      const own = g.cell('coil');
      s.route = [
        { at: OUT * B - PRESS, x: own.x, y: own.y - own.h / 2 + 0.8, hop: 9 },
        { at: 4 * B, x: 1, y: top('hush'), on: 'hush', hop: 4 },
        { at: 5 * B, x: -12, y: top('kai'), on: 'kai', hop: 4 },
        { at: 6 * B, x: 1, y: top('megumi'), on: 'megumi', hop: 6 },
        { at: 7.5 * B, x: 5, y: 90 },
      ];
      bound(s.hero, s.route[0].at, s.route, (x, y) => g.stand(s.hero, x, y, 0.8));
      ready(s);
    },
    cues: [[OUT * B, (s) => s.sfx('pad', 0.9, 0.8).sfx('poof', 0.5, 1.3)], ...[4, 5, 6].map((b, i) => [b * B, (s) => s.sfx('pad', 0.9, 0.9 + i * 0.1).cam.shake(0.25)])],
    play(s, t, dt, g) {
      const b = t / B;
      const L = s.ink;
      const own = g.cell('coil');
      g.free = b >= OUT;
      g.zoom = lerp(0.95, 1, ease.io(span(b, 0, OUT)));
      g.y = key(b, [[0, -2], [4.8, -2], [6, -9], [7.2, -16]]);
      for (const r of s.route) if (r.on) g.dip(r.on, t > r.at ? 1 - jelly(t - r.at, 2.6) : 0);
      if (g.free) {
        const size = lerp(0.5, 0.82, ease.out(span(b, OUT, OUT + 0.7))); // she is no bigger than her picture until she is out of it
        bound(s.hero, t, s.route, (x, y) => {
          g.stand(s.hero, x, y, size);
          g.watch(x, y + 10);
        });
        s.hero.yaw = -0.35 * Math.sin(b * 2.3);
      } else g.watch(own.x, own.y); // what is that noise?
      g.over(L, () => {
        for (const r of s.route) if (r.on && t > r.at && t < r.at + 0.16) dashes(L, r.x, r.y, span(t, r.at, r.at + 0.16), 6);
      });
      flood(L, key(b, [[0, SHORE], [3.5, SHORE + 2], [5, -28], [6, -22], [7, -12], [7.5, -3, 'in'], [8.85, 62, 'linear']]), t);
      floorIs(L, t + 0.05);
    },
  }),

  shots: [
    // ---------------------------------------------------------------- 1: the inside of a volcano, from above; and who is coming up it
    {
      beats: 3,
      start(s) {
        cut(s, INSIDE, s.shaft, s.sea, s.him);
        s.hero.state = 'AIR';
        s.hero.place(0, 0, 0, 14);
        Object.assign(s.giant, { x: 0, z: 9.6, yaw: 0, scale: 1.7, pitch: -0.95, armL: -2.3, armR: -2.3, lean: 0, core: 0.5 });
        s.giant.settle();
        s.hero.pose(PUSH, 1, 300);
        ready(s);
      },
      cues: [[0.8 * B, (s) => s.sfx('roar', 1, 0.8).cam.shake(0.6)]],
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        const up = ease.out3(span(b, 0, 2.6));
        s.sea.at(s.T, 4, 1, 1.6);
        const lens = [[0, lerp(11, 21.5, up), lerp(2.6, 5.4, up)], [0, 4, lerp(1.2, 0.2, up)], 38];
        h.pos.copy(through(lens, lerp(-3, 1, up), lerp(-20, 6, up) + b, lerp(8.5, 6.6, up))[0]);
        spring(h, -0.4 * (1 - span(b, 0, 1)), lerp(1.14, 1, span(b, 0, 1)), false);
        h.flip = -1.05;
        h.yaw = 0.25;
        h.pose(act(b, [[0, PUSH], [1, STAG, 'out'], [3, STAG]]), 1, 60).look(0.1 * Math.sin(b * 3), key(b, [[1.3, -0.1], [1.7, 0.55], [2.4, 0.55], [2.8, -0.1]]));
        const rise = ease.back(span(b, 0.55, 1.5));
        s.giant.y = lerp(-9.5, -2.6, rise) + b * 0.4;
        s.giant.armL = -2.35 + 0.3 * Math.sin(b * 5);
        s.giant.armR = -2.35 + 0.3 * Math.sin(b * 5 + 2);
        s.mug.look(0.2 * Math.sin(b * 2), 0.9);
        s.mug.say(0.95, 0.5 + 0.5 * rise);
        splash(s, 0, 4, 2.6, t - 0.6 * B, { n: 46, up: 12, wide: 3, r: 2.2, size: 0.3 });
        s.cam.set(...lens, lerp(-0.12, 0.06, b / 3));
      },
    },
    // ---------------------------------------------------------------- 2: the only thing there is to stand on
    {
      beats: 4.5,
      start(s) {
        cut(s, INSIDE, s.shaft, s.sea, s.steps.flatMap((q) => [q.m, q.rock]));
        s.hero.state = 'AIR';
        s.hero.place(0, 0, 0, FIRST);
        s.climb = [{ at: -0.3 * B, x: 0.9, y: FIRST - 0.6, z: 3, hop: 2.4 }];
        let y = FIRST;
        s.steps.forEach((q, i) => {
          y += STEPS[i][4];
          q.y = y;
          s.climb.push({ at: ON[i] * B, x: q.x, y: y + DROP[i], z: q.z, hop: 0.95 });
        });
        s.climb.push({ at: 5 * B, x: 0, y: y + 3.4, z: -1.4 });
        bound(s.hero, 0, s.climb, (...p) => s.hero.pos.set(...p));
        ready(s);
      },
      cues: ON.map((b, i) => [b * B, (s) => s.sfx('pad', 0.9, 0.8 + i * 0.12).sfx('oom', 0.7).cam.shake(0.3)]),
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        bound(h, t, s.climb, (...p) => h.pos.set(...p));
        h.yaw = clamp(-h.pos.x * 0.45, -0.5, 0.5);
        const on = (fn, end) => key(b, [...s.steps.map((q, i) => [ON[i], fn(q, i)]), [5, end]]);
        const up = on((q, i) => q.y + DROP[i] + 1.75, s.steps[3].y + DROP[3] + 4); // what the lens is level with
        const deep = on((q) => q.z, -1.4);
        const sea = up - 6.5;
        s.sea.at(s.T, sea, 1, 1.4);
        s.steps.forEach((q, i) => {
          const late = t - ON[i] * B;
          const y = q.y - (late > PRESS ? 13 * (late - PRESS) ** 2 : 0);
          Object.assign(q.m, { x: q.x, z: q.z, y, yaw: clamp(-q.x * 0.35, -0.4, 0.4), pitch: late < 0 ? 0 : 0.12, phase: 0 });
          squish(q.m, late < 0 ? 1 + 0.05 * Math.sin(t * 16 + i) : jelly(late, 0.6));
          if (late < 0) q.m.yaw += 0.12 * Math.sin(t * 9 + i * 2);
          q.rock.position.set(q.x, y, q.z);
          whack(s, q.x, q.y + DROP[i], q.z + 0.6, late, 7);
          const sunk = PRESS + Math.sqrt((q.y + 0.8 - sea) / 13);
          splash(s, q.x, sea, q.z + 0.3, late - sunk, { n: 24, up: 8, wide: 2.2, r: 0.7, size: 0.22, seed: 7 + i });
        });
        s.cam.set([0.5 * Math.sin(b * 0.9), up + 1.9, deep + 8.8], [0, up, deep], 34, 0.02 * Math.sin(b * 1.7));
        s.under.from.set(0, sea + 0.3, deep + 4);
        s.under.at.set(0, sea + 5, deep);
      },
    },
    // ---------------------------------------------------------------- 3: the last of them is not much of a step. And who is that?
    {
      beats: 5.5,
      start(s) {
        cut(s, INSIDE, s.shaft, s.sea, s.wisp, s.him);
        s.hero.state = 'AIR';
        s.hero.place(0, 0, 0.2, 24);
        Object.assign(s.giant, { x: 0, z: -4.4, yaw: 0, scale: 1.02, pitch: 0, armL: -1.2, armR: -1.2, lean: 0.1, core: 0.5 });
        s.giant.settle();
        s.hero.pose(REACH, 1, 300);
        ready(s);
      },
      cues: [
        [0.5 * B, (s) => s.sfx('pad', 0.6, 1.7).cam.shake(0.2)],
        [2.1 * B, (s) => s.sfx('roar', 0.7, 0.7).cam.shake(0.35)],
        [4.5 * B, (s) => s.sfx('pad', 1, 1.1).sfx('poof', 0.6, 1.4).cam.shake(0.4)],
      ],
      play(s, t) {
        const h = s.hero;
        const b = t / B;
        const [LAND, OFF] = [0.5, 4.5];
        const s0 = (b - LAND) * B;
        // it sinks under her, a little at a time and then a lot
        const down = key(b, [[LAND, 0], [LAND + 0.25, 0.42, 'out'], [1.2, 0.16], [3.8, 0.95, 'in'], [OFF - 0.2, 1.25], [OFF, 1.05], [OFF + 0.7, 4.4, 'in']]);
        const y = 20 - down;
        const shiver = b > LAND && b < OFF ? Math.sin(t * 70) * 0.02 : 0;
        const flat = b < LAND ? 1 : b < OFF ? 0.72 + 0.28 * Math.exp(-s0 * 3) * Math.cos(s0 * 22) - 0.12 * span(b, OFF - 0.6, OFF - 0.2) : 1.15;
        Object.assign(s.wisp, { x: shiver, y: y - 0.15, z: 0, yaw: 0.12, pitch: b > OFF ? 0 : -0.1, roll: shiver * 2, phase: 0 });
        squish(s.wisp, flat);
        const top = y + 1.12 * 1.3 * flat - 0.26;
        const jump = span(b, OFF, 5.5);
        const wave = Math.sin(t * 17);
        if (b < LAND) {
          h.pos.set(0, top + 0.7 * (1 - span(b, 0, LAND) ** 2), 0);
          spring(h, 0, 1.08, false);
          h.pose(REACH, 1, 300);
        } else if (b < OFF) {
          // on tiptoe, arms going round; then down on her springs
          h.pos.set(0, top, 0);
          const low = ease.io(span(b, OFF - 0.55, OFF - 0.15));
          spring(h, key(b, [[LAND, 0.2], [LAND + 0.3, 1.3, 'out'], [LAND + 0.7, 0.1], [OFF - 0.55, 0.2], [OFF - 0.15, 1.7], [OFF, -0.5, 'in']]), lerp(1, 0.84, low), true);
          const tip = { ...REST, legL: 0.12, legR: -0.1, kneeL: 0.12, kneeR: 0.12, splay: 0.02, lean: 0.06 * wave, roll: 0.1 * Math.sin(t * 9), sprL: 0.4 + 0.3 * wave, sprR: 0.4 - 0.3 * wave, elbL: 0.2, elbR: 0.2, armL: 0.3, armR: 0.3 };
          h.pose(act(b, [[LAND, REACH], [LAND + 0.3, CROUCH, 'out'], [LAND + 0.75, tip], [OFF - 0.6, tip], [OFF - 0.15, CROUCH], [OFF, PUSH, 'in']]), 1, 300);
        } else {
          h.pos.set(0, 19.9 + 11 * jump, 0);
          spring(h, -0.5 * (1 - jump), 1.14, false);
          h.pose(PUSH, 1, 300);
        }
        // down at that; round at whatever that is; and up, at the only way out
        h.look(key(b, [[2.6, 0], [2.8, -1.1, 'out'], [3.4, -1.1], [3.6, 0]]), key(b, [[1.0, 0.1], [1.2, 0.75], [2.3, 0.75], [2.7, 0.05], [3.6, 0.05], [3.85, -0.5], [5.5, -0.6]]));
        // up he comes behind her
        const rise = ease.io(span(b, 1.7, 2.8));
        s.giant.y = lerp(9.5, 19.6, rise) - 0.6 * ease.out(span(b, OFF, OFF + 0.4));
        s.giant.armL = s.giant.armR = lerp(-1.2, -2.5, rise) + 0.12 * Math.sin(b * 5) * rise;
        s.mug.look(0, key(b, [[2.8, 0.1], [OFF, 0.1], [OFF + 0.4, 1, 'out']]));
        s.mug.say(0.9, lerp(0.35, 1.1, ease.back(span(b, 2.7, 3.1))));
        const sea = 20 - 2.6 + 0.25 * b;
        s.sea.at(s.T, sea, 1, 1.5);
        splash(s, 0, sea, -3.4, t - 1.9 * B, { n: 40, up: 9, wide: 2.6, r: 1.8, size: 0.24, seed: 8 });
        splash(s, 0, sea, 0.2, t - (OFF + 0.62) * B, { n: 26, up: 8, wide: 2, r: 0.4, size: 0.2 });
        whack(s, 0, top, 0.5, s0, 7);
        s.cam.set([0.3, 23.3, 8.2 - 0.5 * ease.io(span(b, 0, OFF))], [0, 22.45 - 0.35 * span(b, 1, 3), 0], 34);
        s.under.from.set(0, sea + 0.2, 3.5);
        s.under.at.set(0, sea + 4, 0);
      },
    },
    // ---------------------------------------------------------------- 4: out of the top, and a long way up. Her name
    {
      beats: 4,
      start(s) {
        cut(s, OUTSIDE, s.cone, s.runs, s.sea, s.him);
        s.hero.state = 'AIR';
        s.hero.place(0, 0, 0, RIM);
        Object.assign(s.giant, { x: 0, z: -0.6, yaw: 0, scale: 1.2, pitch: -0.25, armL: -2.5, armR: -2.5, lean: 0, core: 0.5 });
        s.giant.settle();
        s.hero.pose(PUSH, 1, 300);
        ready(s);
      },
      cues: [[0, (s) => s.sfx('boom', 0.8, 0.9).cam.shake(0.8)], [1 * B, (s) => s.cam.shake(0.3)]],
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        sky(s, t, 0, 4, 22);
        const up = ease.out3(span(b, 0, 1.2));
        const down = ease.in(span(b, 3.1, 4));
        const lens = [[0, RIM + 10.6, 18], [0, RIM + 6.9, 0], 34];
        h.pos.copy(through(lens, 0, lerp(lerp(-50, -22, up) + 2 * span(b, 1, 3.1), -80, down), lerp(14, 7.1, up))[0]);
        spring(h, 0, lerp(1.14, 1, up), false);
        h.flip = -TAU * ease.io(span(b, 0.1, 1.3));
        const star = { ...TADA, legL: 1.5, kneeL: 1.9, legR: -0.35, kneeR: 0.5, sprL: 1.05, sprR: 1.05, armL: 1.9, armR: 1.9 };
        h.pose(act(b, [[0, PUSH], [0.4, STAG], [1.1, star, 'out'], [2.9, star], [3.4, FALL]]), 1, 60).look(0, -0.05);
        h.yaw = 0.3 * Math.sin(b * 0.9);
        s.sea.at(s.T, RIM - 1.6, 0.42, 1.2);
        for (const [when, seed] of [[0, 1], [0.12, 2], [0.24, 3], [0.38, 4]]) splash(s, 0, RIM - 1, 0, t - when, { n: 30, up: 15, wide: 3.6, r: 1, size: 0.22, seed, grav: 20 });
        const rise = ease.back(span(b, 1.4, 2.6));
        s.giant.y = RIM + lerp(-11, -5.4, rise);
        s.giant.armL = -2.5 + 0.25 * Math.sin(b * 4);
        s.giant.armR = -2.5 + 0.25 * Math.sin(b * 4 + 2);
        s.mug.look(0, 0.9);
        s.mug.say(0.95, 0.9);
        s.cam.set(...lens);
        const since = (b - 1) * B;
        if (b < 3.5) {
          shout(s.ink, 'COIL', 0, 34, 13, 0xffffff, 0xffc23a, since, 0.04, EDGE);
          const q = ease.out5(span(since, 0.12, 0.35));
          if (q > 0)
            s.ink.at(0, 23, { rot: 0.04, skew: 0.1, sx: q }, (L) => {
              L.rect(-18, -2.1, 36, 5.4, 0xd8344a);
              L.text('STILT ACROBAT', 0, -0.9, 3, 0xffffff, { align: 'center', track: 1.4 });
            });
        }
      },
    },
    // ---------------------------------------------------------------- 5: ... and down
    {
      beats: 3,
      start(s) {
        cut(s, OUTSIDE, s.cone, s.runs, s.sea, s.him);
        s.hero.state = 'AIR';
        s.hero.place(0, 0, 0, RIM + 14);
        s.fell = false;
        Object.assign(s.giant, { x: 0, z: 1.6, y: RIM - 4.6, yaw: 0, scale: 1.45, pitch: -0.55, armL: -2.5, armR: -2.5, lean: 0, core: 0.5 });
        s.giant.settle();
        s.hero.pose(FALL, 1, 300);
        ready(s);
      },
      cues: [
        [
          HIT * B,
          (s) => {
            s.fell = true;
            s.impact(HELD);
            s.sfx('slam', 1, 0.7).sfx('boom', 1).cam.shake(1);
          },
        ],
      ],
      play(s, t) {
        const h = s.hero;
        const b = (t + (s.fell ? HELD : 0)) / B; // the blow holds the picture still, but not the music
        sky(s, t, 0, 14, 21);
        const s0 = Math.max(0, (b - HIT) * B - HELD);
        const FACE = RIM + 4.4;
        s.sea.at(s.T, RIM - 1.2, 0.42, 1.2);
        if (s0 <= 0) {
          s.giant.y = RIM - 4.6;
          s.giant.armL = s.giant.armR = -2.5 + 0.2 * Math.sin(t * 24);
          s.mug.look(0, 1);
          s.mug.say(s.fell ? 0.5 : 0.95, s.fell ? 0.3 : 1);
          h.pos.set(0, s.fell ? FACE : lerp(RIM + 10.5, FACE, ease.in(span(b, 0, HIT))), 0.9);
          spring(h, s.fell ? 1.8 : 0, s.fell ? 0.8 : 1.14, s.fell);
          h.pose(s.fell ? CROUCH : FALL, 1, 300);
          if (!s.fell) for (const x of [-0.5, 0, 0.5]) s.ink.stroke(...onScreen(s, x, h.pos.y + 3, 0.9), ...onScreen(s, x * 1.4, h.pos.y + 9, 0.9), 1.1, CREAM, { alpha: 0.7, w1: 0 });
        } else {
          // all of him goes down the hole but his head, and what was in there comes up
          if (s.giant.visible) s.only(h, s.drops, s.cone, s.runs, s.sea, s.head, s.head.face.all, s.fists);
          const deep = 1.5 * Math.exp(-s0 * 9) * Math.cos(s0 * 20);
          const at = corked(s, deep);
          s.head.face.look(0, 0.9);
          s.head.face.say(0.62, 0.3);
          h.pos.set(...at);
          spring(h, key(s0, [[0, 1.8], [0.2, 1.6], [0.45, 0.1]]), key(s0, [[0, 0.8], [0.2, 0.84], [0.45, 1]]), true);
          h.pose(act(s0, [[0, CROUCH], [0.25, CROUCH], [0.5, REST]]), 1, 300);
          for (const [when, seed, up] of [[0, 1, 13], [0.05, 2, 10], [0.12, 3, 8]]) splash(s, 0, RIM - 0.6, 0.4, s0 - when, { n: 52, up, wide: 6, r: 2.9, size: 0.2, seed });
        }
        const jolt = s.fell ? 0.5 * Math.exp(-s0 * 7) : 0;
        const near = lerp(15, 13, ease.io(span(s0, 0, 0.7)));
        s.cam.set([0.6, RIM + 6 - jolt, near], [0, RIM + 3.6 - jolt, 0], 34, 0.03);
      },
    },
    // ---------------------------------------------------------------- 6: so that is what the floor is now
    {
      beats: 7,
      start(s) {
        cut(s, OUTSIDE, s.cone, s.runs, s.sea, s.head, s.head.face.all, s.fists);
        s.hero.state = 'RUN';
        s.hero.place(0, 0, 0, RIM + 2);
        s.hero.pose(REST, 1, 300);
        ready(s);
      },
      cues: [
        ...[1, 2, 3, 4].map((b) => [b * B, (s) => s.sfx('pad', 0.7, 1.1)]),
        [GOES * B, (s) => s.sfx('boom', 1, 1.2).sfx('poof', 0.8, 0.7).cam.shake(0.9)],
      ],
      play(s, t) {
        const b = t / B;
        const h = s.hero;
        const s1 = Math.max(0, (b - GOES) * B); // since he went off
        const left = (7 - b) * B; // until it all begins again
        sky(s, t, 0, 14, 21);
        const rumble = span(b, 4.4, GOES) ** 2;
        const shake = s1 ? 0 : rumble * 0.07;
        const n = clamp(Math.floor(b), 0, 4); // which bounce she is on: one a beat
        const s2 = t - n * B; // and since when
        const at = corked(s, 0, n && !s1 ? jelly(s2, 0.3) : 1, [Math.sin(t * 83) * shake, Math.sin(t * 71) * shake], rumble);
        const { head } = s;
        const { face } = head;
        // he shuts his eyes at every one of them; and in between he looks at us
        const shut = n ? 1 - span(s2, 0.07, 0.14) : 0;
        face.look(key(b, [[3.6, 0], [3.8, 0.8], [4.2, 0.8], [4.4, -0.8], [4.7, -0.8], [4.9, 0]]), key(b, [[0, 0.9], [0.8, 0.9], [1.1, -0.5], [4.9, -0.5], [5.1, 0.9]]));
        const open = Math.max(0.14, 1 - shut);
        face.all[0].scale.y = face.all[1].scale.y = open;
        face.all[1].position.y *= open; // or they would slip out from under his lids
        face.say(lerp(0.62, 0.95, rumble) + 0.05 * Math.sin(b * 6), lerp(0.16, 0.95, rumble));
        const lens = [[0.4, RIM + 6.4, 9.2], [0, RIM + 2.6, 0], 34];
        s.sea.at(s.T, RIM - 0.9 + 0.7 * rumble, 0.42, 1.2 + rumble);
        if (!s1) {
          // she bounces on it as if somebody were taking her picture
          h.pos.set(...at);
          h.yaw = 0.12;
          const up = b < 4 ? span(b % 1, PRESS / B, 1) : 0;
          h.pos.y += hop(up, 0.26);
          if (n && s2 < PRESS) land(h, s2);
          else {
            spring(h, up ? 0.3 * (1 - span(up, 0, 0.3)) - 0.3 : 0, 1, !up);
            h.pose(act(b, [[0, CROUCH], [0.5, TADA, 'out'], [4.4, TADA], [4.8, REST], [5.6, REST], [GOES, CROUCH]]), 1, 300);
          }
          h.look(0, key(b, [[4.4, -0.05], [4.8, 0.7], [GOES, 0.7]]));
        } else {
          // off he goes, over her shoulder; and up she goes, out of the picture and round to the first of the grid
          head.position.x += 10 * s1;
          head.position.y += 34 * s1;
          head.rotation.z = -6 * s1;
          const go = span(b, GOES, 7);
          const [x, y] = [lerp(0, -4, go), lerp(-14, 62, go ** 0.8)];
          h.pos.copy(through(lens, x, y, 7.5)[0]); // (nearer than him: he goes behind her)
          h.scale = 0.95;
          h.yaw = 0.12 * (1 - go);
          h.look();
          fly(h, 0.29 * go);
          for (const [when, seed] of [[0, 1], [0.05, 2], [0.1, 3]]) splash(s, 0, RIM - 0.6, -1.5, s1 - when, { n: 40, up: 13, wide: 4, r: 1.6, size: 0.2, seed });
        }
        s.cam.set(...lens);
        const L = s.ink;
        if (s1) flood(L, lerp(-66, SHORE, ease.out(span(b, GOES, 7))), -left); // the lava of the first frame, already
        ask(s, 32, Math.min(b - 1, 6.2 - b) * B); // in on one beat, and out again when he goes off
      },
    },
  ],

  // a circus galop, and a band that keeps stopping to look
  score(m) {
    const [grid, pit, climb, wisp, sky, fall, face] = [0, 1, 2, 3, 4, 5, 6].map((i) => m.shot(i));
    const oompah = (at, low, high, vol = 1) => {
      m.seq('tuba', at, low, { step: 0.5, gate: 0.6, vol: 1.2 * vol });
      m.seq('accordion', at + 0.25, high, { step: 0.5, gate: 0.35, vol: 0.9 * vol });
    };

    // a lock, rattling; it goes (roster.js has the sound of it), and she is off: one step up for each picture she lands on
    m.hit('kick', grid, 1).hit('boom', grid, 0.6);
    m.drums(grid, { snare: 'ooxxX', tom: 'x..x.' }, { step: 0.25, vol: 0.85 });
    m.hit('crash', grid + BREAK, 0.8).hit('kick', grid + BREAK, 1);
    m.note('bell', grid + 1.75, 'A5+D6', 1, 0.4); // there she is
    m.seq('flute', grid + OUT - 0.25, 'A4 D5 F5 A5', { step: 0.125, vol: 0.6 });
    const run = grid + 3;
    m.seq('brass', run, 'D5 D5 F5 D5 | >A5 . G#5 A5 | F5 F5 A5 F5 | >D6 . C#6 D6 | >E6 . D6 E6', { step: 0.25, gate: 0.7, vol: 0.8 });
    oompah(run, 'D2 A2 D2 A2 Bb1 F2 Bb1 F2 A1 E2 A1', 'D4+F4 D4+F4 D4+F4 D4+F4 D4+F4 D4+F4 D4+F4 D4+F4 C#4+G4 C#4+G4 C#4+G4');
    m.drums(run, { kick: 'x.x.x.x.x.x.', snare: '.x.x.x.x.xxx' }, { step: 0.5, vol: 0.85 });
    m.drums(run, { hat: 'xoxoxoxoxoxoxoxoxoxoxoxo' }, { step: 0.25, vol: 0.8 });
    m.riser(run + 3.5, 2.5, 0.9).hit('whoosh', run + 5, 1);

    // who is that
    m.hit('boom', pit, 0.7);
    m.seq('strings', pit, 'D5 Eb5 D5 Eb5 D5 Eb5 D5 Eb5 D5 Eb5 D5 Eb5', { step: 0.25, vol: 0.55 });
    m.note('braam', pit + 0.75, 'D1', 1.9, 0.9).hit('taiko', pit + 0.75, 1).hit('taiko', pit + 1.5, 0.8, 0.9);
    m.drums(pit + 2, { snare: 'ooxxxxXX' }, { step: 0.125, vol: 0.7 });

    // four heads, on the beat: the band stamps, and goes up a step
    m.hit('crash', climb, 0.6);
    m.seq('brass', climb, 'D5 F5 E5 F5', { step: 0.25, gate: 0.7, vol: 0.7 });
    [['D2', 'A4+D5+F5', 'A5 D6 A5'], ['Eb2', 'Bb4+Eb5+G5', 'Bb5 Eb6 Bb5'], ['E2', 'B4+E5+G#5', 'B5 E6 B5'], ['F2', 'C5+F5+A5', 'C6 F6']].forEach(([low, chord, run], i) => {
      const at = climb + ON[i];
      m.hit('stomp', at, 1).hit('kick', at, 0.9).hit('snare', at + 0.5, 0.7);
      m.note('tuba', at, low, 0.6, 1.5).note('brass', at, chord, 0.35, 0.75);
      m.seq('pluck', at + 0.25, run, { step: 0.25, vol: 0.7 });
    });

    // the fifth: a squeak, and not another sound from anybody
    m.hit('pop', wisp + 0.5, 0.9, 1.6).note('musicbox', wisp + 0.5, 'E6', 0.5, 0.6);
    m.air(wisp + 0.5, 1.6, 500, 0.7);
    m.seq('kazoo', wisp + 1.2, 'F4 E4', { step: 0.3, vol: 0.6 });
    m.hit('tick', wisp + 1, 2).hit('tick', wisp + 1.5, 2, 0.8);
    // and somebody behind her
    m.note('braam', wisp + 2, 'Eb1', 1.8, 0.8);
    m.seq('pizz', wisp + 2.75, 'E5 F5', { step: 0.25, vol: 0.6 }); // a look round
    m.drums(wisp + 2.5, { tom: 'oooxxxxxXXX' }, { step: 0.1875, vol: 0.9 });
    m.riser(wisp + 2.8, 2.7, 1);
    m.hit('kick', wisp + 4.5, 1).hit('crash', wisp + 4.5, 0.6);
    m.seq('flute', wisp + 4.5, 'A4 B4 C#5 D5 E5 F#5 G5 A5', { step: 0.125, vol: 0.55 });
    m.drums(wisp + 4.5, { snare: 'oxoxxxXX' }, { step: 0.125, vol: 0.8 });

    // out: the same tune, in the sun
    m.hit('impact', sky, 0.8).hit('crash', sky, 0.9);
    m.seq('brass', sky, '>D5+F#5+A5 - - D5+F#5 | >F#5+A5+D6 - - A5 | >B5+D6+G6 - - - | >A5+D6+F#6 - - .', { step: 0.25, vol: 0.75 });
    m.note('choir', sky, 'D4+A4', 1.9, 0.4).note('choir', sky + 2, 'G4+D5', 1, 0.4);
    oompah(sky, 'D2 A2 D2 F#2 G2 D3', 'F#4+A4 F#4+A4 F#4+A4 F#4+A4 G4+B4 G4+B4', 0.9);
    m.drums(sky, { kick: 'x.x.x.x.', snare: '.x.x.x..' }, { step: 0.5, vol: 0.85 });

    // and down, by half steps
    ['A6', 'G#6', 'G6', 'F#6', 'F6', 'E6', 'D#6', 'D6', 'C#6', 'C6', 'B5', 'A#5', 'A5'].forEach((n, i) => m.note('whistle', sky + 3.4 + i * 0.12, n, 0.14, 0.4));
    m.hit('impact', fall + HIT, 1.1).hit('crash', fall + HIT, 0.9).note('sub', fall + HIT, 'D1', 1.2, 0.8);
    m.seq('pizz', fall + HIT + 0.75, 'D6 A5 F#5 D5', { step: 0.18, vol: 0.4 });
    m.drums(fall + 2.5, { snare: 'xxX.' }, { step: 0.125, vol: 0.7 });

    // so that is the floor now. The tune, on the silliest thing there is
    m.hit('crash', face, 0.6);
    m.seq('kazoo', face, 'D4 D4 F#4 D4 | >A4 . G#4 A4 | F#4 F#4 A4 F#4 | >D5 - . . | E4 E4 G4 E4', { step: 0.25, gate: 0.75, vol: 1.1 });
    oompah(face, 'D2 A2 D2 A2 G1 D2 D2 A2 A1', 'D4+F#4 D4+F#4 D4+F#4 D4+F#4 D4+G4 D4+G4 D4+F#4 D4+F#4 C#4+G4');
    m.drums(face, { kick: 'x.x.x.x.x.', snare: '.x.x.x.x.' }, { step: 0.5, vol: 0.6 });
    m.note('bell', face + 1, 'A6', 0.8, 0.3); // the ribbon
    // something is wrong with the floor
    m.drums(face + 4.4, { tom: 'ooooxxxxXXXX' }, { step: 0.125, vol: 0.8 });
    m.riser(face + 4.4, 1.6, 1);
    m.hit('pop', face + GOES, 1.4, 0.7).hit('boom', face + GOES, 0.8);
    m.seq('flute', face + GOES, 'A4 B4 C#5 D5 E5 F5 G5 A5', { step: 0.125, vol: 0.6 }); // and round to the first bar
    m.drums(face + GOES, { snare: 'oxoxxxXX' }, { step: 0.125, vol: 0.8 });
  },
};
