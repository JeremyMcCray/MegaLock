// Coil's film: a night at the circus, and the horde is the house. The ringmaster gets as far as
// "LADIES AND GENTLE" before she lands on him. She plays a scale round the ring on the heads of his
// performers, DO RE MI FA SO LA TI, and goes out through the roof on TI. Everybody waits for the last
// note, and nobody more than the ringmaster, who has worked out that it is him.

import * as THREE from 'three';
import { P, GEO, part, tris } from '../../geo.js';
import { flat } from '../actor.js';
import { letters, measure } from '../type.js';
import { key, span, ease, lerp, clamp, arc, hop, wob, turn, heading, mulberry32, PI, TAU } from '../kit.js';
import { mood, MOODS, sunAt } from '../looks.js';
import { pitch } from '../score.js';

const BPM = 150;
const BEAT = 60 / BPM;

const RED = 0xd8344a;
const CREAM = 0xf6ead2;
const GOLD = 0xffc83a;
const NAVY = 0x15173a;

// ------------------------------------------------------------------ light

// before the show: eyes in the dark, and one spotlight
const DARK = mood(MOODS.void, {
  sun: { dir: sunAt(52, 0.6), color: 0xffe2b8, intensity: 0.3 },
  hemi: { sky: 0x4a3a78, ground: 0x2a1830, intensity: 0.6 },
  fill: { color: 0x5a4a80, intensity: 0.4 },
  fog: { color: 0x120a1e, sun: 0x120a1e, density: 0.016 },
  bloom: { strength: 0.5, threshold: 0.95 },
});
// the show; the night outside; and inside again, by what comes through the hole in the roof
const SHOW = mood(DARK, {
  sun: { color: 0xffedd0, intensity: 3.1 },
  hemi: { sky: 0xffd9b0, ground: 0xd07a5c, intensity: 1.25 },
  fill: { color: 0xffc890, intensity: 0.55 },
  fog: { color: 0x2c1424, sun: 0x2c1424, density: 0.014 },
});
const NIGHT = mood(DARK, {
  sun: { color: 0xe6ecff, intensity: 2.7 },
  hemi: { sky: 0x5a6ab0, ground: 0x2a2448, intensity: 0.9 },
  fill: { color: 0x9aa0d8, intensity: 0.6 },
  fog: { color: 0x1a2050, sun: 0x1a2050, density: 0.004 },
});
const HUSH = mood(DARK, {
  sun: { color: 0xa8b4ff, intensity: 0.5 },
  hemi: { sky: 0x8a94ea, ground: 0x3a3060, intensity: 1.8 },
  fill: { color: 0x7a80c0, intensity: 0.5 },
});

// ------------------------------------------------------------------ the big top, built

/** A round thing of `n` wedges, spun from its outline: `rows` of [metres from the middle, height], from the outside in. paint(wedge, row) is its colour. */
function spun(rows, n, paint, inside = false, glow = 0) {
  const pos = [];
  const col = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j + 1 < rows.length; j++) {
      const c = new THREE.Color(paint(i, j)).toArray();
      const quad = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]];
      for (const [a, b] of inside ? quad.reverse() : quad) {
        const h = (a / n) * TAU;
        pos.push(rows[b][0] * Math.sin(h), rows[b][1], rows[b][0] * Math.cos(h));
        col.push(...c);
      }
    }
  }
  const g = tris(pos, col);
  g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(pos.length / 3).fill(glow), 1));
  return g;
}
const EAVE = 5.6;
const PEAK = 15;
const WALL = 14.4;
/** How high the canvas is, `r` metres from the pole. */
const roofAt = (r) => {
  const k = 1 - (r - 0.3) / (WALL - 0.3);
  return EAVE + (PEAK - EAVE) * (0.55 * k + 0.45 * k ** 3);
};
const TENT = [[WALL, 0], [WALL, EAVE], ...[12.4, 10.4, 8.4, 6.4, 4.4, 2.8, 1.4, 0.3].map((r) => [r, roofAt(r)])];

/** Letters as parts, standing in the x-y plane with their middle at the origin. */
function sign(word, size, color, y, z) {
  const w = measure(word, size);
  return letters(word, size).map((l) => {
    const pts = (c) => Array.from({ length: c.length / 2 }, (_, i) => new THREE.Vector2(c[i * 2] - w / 2, c[i * 2 + 1] - size / 2));
    const shape = new THREE.Shape(pts(l.contours[0]));
    shape.holes = l.contours.slice(1).map((c) => new THREE.Path(pts(c)));
    return part(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false }), color, 0, y, z);
  });
}

/** A tub for a performer: `h` high, `r` across the middle to its edge, and its note on either side. */
function tub(word, h, r) {
  const p = [];
  for (let i = 0; i < 14; i++) p.push(part(new THREE.CylinderGeometry(r * 0.86, r * 1.05, h, 2, 1, true, (i / 14) * TAU, TAU / 14), i % 2 ? CREAM : RED, 0, h / 2, 0, 1, 1, 1, 0, 0, 0, { shade: [0.7, 1.05] }));
  p.push(part(new THREE.CylinderGeometry(r, r, 0.1, 20), GOLD, 0, h - 0.05, 0), part(new THREE.CylinderGeometry(r * 1.12, r * 1.12, 0.1, 20), GOLD, 0, 0.05, 0));
  for (const back of [0, PI]) {
    const disc = (wide, thick, color, z) => part(new THREE.CylinderGeometry(wide, wide, thick, 20), color, 0, h * 0.5, z, 1, 1, 1, PI / 2);
    const side = [disc(0.42, 0.06, GOLD, r + 0.02), disc(0.36, 0.08, CREAM, r + 0.025), ...sign(word, 0.36, NAVY, h * 0.5, r + 0.05)];
    p.push(...side.map((g) => g.rotateY(back)));
  }
  return p;
}

// the ringmaster's things, as a grub wears them: his hat, and a moustache and bow tie
const HAT = [
  P(GEO.cyl12, 0x1c1826, 0, 1.0, -0.02, 0.86, 0.05, 0.86),
  P(GEO.cyl12, 0x1c1826, 0, 1.26, -0.02, 0.5, 0.5, 0.5, { top: 0x2c2740 }),
  P(GEO.cyl12, RED, 0, 1.08, -0.02, 0.52, 0.1, 0.52),
];
const TASH = [
  ...[1, -1].flatMap((s) => [
    P(GEO.ico, 0x241630, s * 0.1, 0.545, 0.66, 0.2, 0.1, 0.08, null, 0, 0, s * -0.25),
    P(GEO.cone4, 0x241630, s * 0.24, 0.57, 0.62, 0.075, 0.17, 0.06, null, 0, 0, s * -0.9),
    P(GEO.cone4, GOLD, s * 0.1, 0.33, 0.62, 0.17, 0.17, 0.06, null, 0, 0, s * 1.57),
  ]),
  P(GEO.ico, RED, 0, 0.33, 0.64, 0.08, 0.08, 0.06),
];

// her own outline, arms flung wide, as she leaves it in the roof (metres, her hips at the origin)
const HALF = [0.12, 1.2, 0.21, 1.14, 0.21, 0.74, 0.1, 0.7, 0.12, 0.62, 0.34, 0.6, 0.95, 0.88, 1.05, 0.74, 0.38, 0.36, 0.23, 0.12, 0.25, -0.1, 0.36, -0.86, 0.4, -1.26, 0.5, -1.28, 0.5, -1.4, 0.24, -1.4, 0.2, -0.9, 0.04, -0.2];
const CUTOUT = new THREE.Shape([new THREE.Vector2(-0.03, 1.2), new THREE.Vector2(-0.06, 1.8), new THREE.Vector2(0.07, 1.76)]);
for (let i = 0; i < HALF.length; i += 2) CUTOUT.lineTo(HALF[i], HALF[i + 1]);
for (let i = HALF.length - 2; i >= 0; i -= 2) CUTOUT.lineTo(-HALF[i], HALF[i + 1]);

// the scale: a note, who sings it, how big they are, how high they stand, where round the ring (degrees;
// the ringmaster is in the middle) and the beat of the film she lands on them
const SCALE = [
  ['DO', 'grub', 1.25, 0.9, null, 8],
  ['RE', 'skitter', 1.3, 0.75, -90, 9],
  ['MI', 'grub', 1.25, 0.95, -150, 10],
  ['FA', 'spitter', 0.95, 1, 150, 12],
  ['SO', 'lancer', 1.2, 1.6, 90, 13],
  ['LA', 'brute', 1.12, 1, 30, 14],
  ['TI', 'bloat', 1.65, 1.1, -30, 16],
];
const TOP = { grub: 1.06, skitter: 0.69, spitter: 1.92, lancer: 1.4, brute: 2.57, bloat: 1.56 }; // how tall each is (m)
const ROUND = 4.7; // how far out they stand

// ------------------------------------------------------------------ how things bounce

/** How tall a creature is, of itself, `t` seconds after it is landed on: flat, then long, then wobbling to rest in time. */
export const jelly = (t, a = 0.62) => (t < 0 ? 1 : 1 - a * Math.min(1, t / 0.03) * Math.exp(-4.5 * t) * Math.cos(t * 14.3));
export const squish = (m, y) => Object.assign(m, { sy: y, sx: 1 / Math.sqrt(y), sz: 1 / Math.sqrt(y) });
export const PRESS = 0.11; // s before it springs up again, and she with it

/** Joints read off key poses as key() reads numbers: [[time, pose, easing], ...]. */
export function act(t, keys) {
  const out = {};
  for (const n of new Set(keys.flatMap((k) => Object.keys(k[1])))) out[n] = key(t, keys.map(([at, p, e]) => [at, p[n] || 0, e]));
  return out;
}
export const REST = { lean: 0, roll: 0, twist: 0, head: 0, armL: 0, armR: 0, sprL: 0.2, sprR: 0.2, elbL: 0.3, elbR: 0.3, splay: 0.06, tail: 0.1 };
export const REACH = { ...REST, legL: 0.14, legR: 0.02, kneeL: 0.05, kneeR: 0.05, lean: 0.08, head: 0.3, tail: 2, armL: 0.4, armR: 0.4, sprL: 1.9, sprR: 1.9 }; // coming down, feet first
export const CROUCH = { ...REST, legL: 1.05, legR: 0.95, kneeL: 1.75, kneeR: 1.65, splay: 0.14, lean: 0.4, head: -0.25, tail: 0.6, armL: -0.5, armR: -0.5, sprL: 0.7, sprR: 0.7 };
export const PUSH = { ...REST, legL: -0.08, legR: -0.16, kneeL: 0, kneeR: 0, lean: 0.04, head: -0.25, tail: 0.05, armL: 2.2, armR: 2.2, sprL: 0.5, sprR: 0.5 };
export const STAG = { ...REST, legL: 1.3, kneeL: 1.6, legR: -0.5, kneeR: 0.8, lean: 0.1, tail: 0.6, armL: 0.6, armR: 0.6, sprL: 1.2, sprR: 1.2 };
export const TUCK = { ...REST, legL: 1.9, kneeL: 2.3, legR: 1.9, kneeR: 2.3, lean: 0.5, head: 0.5, tail: 1.2, armL: 1.2, armR: 1.2, sprL: 0.3, sprR: 0.3, elbL: 1.2, elbR: 1.2 };
export const FALL = { ...REACH, armL: 2.9, armR: 2.9, sprL: 0.3, sprR: 0.3, elbL: 0.1, elbR: 0.1 }; // dropping like a stone
export const LEAP = { ...REST, legL: 1.62, kneeL: 0.12, legR: -1.25, kneeR: 0.3, twist: -1.05, armL: 2.6, armR: 2.6, sprL: 0.85, sprR: 0.85, elbL: 0.1, elbR: 0.1, tail: 0.5 };
export const TADA = { ...REST, legL: 1.2, kneeL: 1.6, legR: 0, kneeR: 0.25, lean: -0.08, armL: 2.5, armR: 2.5, sprL: 0.75, sprR: 0.75, elbL: 0.2, elbR: 0.2, tail: 0.3 };

/** What spring() asked for, done to the model itself, after everything else that poses it. */
export function bounce(h, rig) {
  for (const sp of [rig.springL, rig.springR]) sp.scale.set(1, 1 - 0.3 * h.give, 1 + 0.55 * h.give);
  const w = (h.tall * h.scale) / Math.sqrt(h.long);
  h.pm.group.scale.set(w, h.tall * h.scale * h.long, w);
}
/** Her springs pressed by `give` (1 is as far as the game takes them; below 0 they are pulled long) and all of her `tall` times as tall. `down`: she is standing on something. */
export function spring(h, give, tall, down) {
  h.give = give;
  h.long = tall;
  h.sole = 0.1 + 0.76 * (1 - 0.3 * give);
  h.state = down ? 'RUN' : 'AIR';
}
/** Coil `t` seconds into landing on something, `len` long; `low` is what her body does at the bottom of it. */
export function land(h, t, len = PRESS, low = CROUCH) {
  spring(h, key(t, [[0, 0], [len * 0.3, 1.6, 'out'], [len * 0.65, 1.3], [len, -0.5, 'in']]), key(t, [[0, 1.12], [len * 0.3, 0.82, 'out'], [len, 1.14, 'in']]), true);
  h.flip = 0;
  h.pose(act(t, [[0, REACH], [len * 0.3, low, 'out'], [len * 0.55, low], [len, PUSH, 'in']]), 1, 300);
}
/** ... and `k` of the way through the air, head over heels if it is a long way. */
export function fly(h, k, over) {
  spring(h, key(k, [[0, -0.5], [0.25, 0]]), key(k, [[0, 1.14], [0.45, 0.97], [0.8, 1], [1, 1.12, 'in']]), false);
  h.flip = over ? TAU * ease.io(span(k, 0.16, 0.8)) : 0;
  h.pose(act(k, over ? [[0, PUSH], [0.25, TUCK], [0.66, TUCK], [0.86, REACH]] : [[0, PUSH], [0.4, STAG, 'out'], [0.6, STAG], [0.92, REACH]]), 1, 300);
}

/** Coil at `T` seconds of the film on her way up the scale: on one head, or over the next. Whichever way her feet go, she plays to the lens. */
function climb(s, T) {
  const h = s.hero;
  const { scale } = s;
  let i = scale.length - 2;
  while (i > 0 && T < scale[i].at) i--;
  const [was, a, b] = [scale[i - 1], scale[i], scale[i + 1]];
  const t = Math.max(0, T - a.at);
  for (const n of scale) squish(n.m, jelly(T - n.at));
  h.over = null;
  h.yaw = turn(was ? heading(was.x, was.z, a.x, a.z) : 0.2, heading(a.x, a.z, b.x, b.z), ease.io(span(t, 0, PRESS)));
  if (t < PRESS) {
    h.pos.set(a.x, a.y + a.tall * a.m.sy, a.z);
    land(h, t);
  } else {
    const k = (t - PRESS) / (b.at - a.at - PRESS);
    if (b.at - a.at > 0.5) h.over = [a.at + PRESS, b.at, k];
    h.pos.set(lerp(a.x, b.x, k), lerp(a.y + a.tall, b.y + b.tall, k) + hop(k, h.over ? 2.4 : 1.1), lerp(a.z, b.z, k));
    fly(h, k, !!h.over);
  }
  const away = turn(0, heading(h.pos.x, h.pos.z, s.cam.pos.x, s.cam.pos.z) - h.yaw, 1);
  h.act.pose.twist = h.turned = clamp(away, -1, 1) * (h.over ? 1 - 0.7 * arc(h.over[2]) : 1);
  h.look(h.turned * 0.9);
}

/** A cue: she lands on somebody `t` seconds into the shot, and her springs sing `note`. */
const boing = (t, note) => [t, (s) => s.sfx('pad', 0.9, pitch(note) / 990).sfx('oom', 0.8)];

// Her three clubs go round over her head, one thrown and one caught on every beat. A club is `f` of
// the way round: up out of her right hand, down into her left by CATCH, and across to the right again.
const CATCH = 0.72;
const HIGH = 1.5;
const THROW = [-0.5, 0.36, 0.26];
const TAKE = [0.5, 0.36, 0.26];
const PASS = [0, 0, 0.42];
const mid = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** Where club `i` is at `T`, her waist the origin: [x, y, z, how far it has turned]. */
function clubAt(i, T) {
  const f = ((T / BEAT + i) / 3) % 1;
  if (f < CATCH) {
    const k = f / CATCH;
    return [-0.5 * Math.cos(k * PI), 0.36 + hop(k, HIGH), 0.26, k * TAU]; // wide of her face, and over
  }
  const k = (f - CATCH) / (1 - CATCH);
  return [...(k < 0.5 ? mid(TAKE, PASS, k * 2) : mid(PASS, THROW, k * 2 - 1)), 0.9 * Math.sin(k * TAU)];
}
/** Her hands, following them; `T` is by the clock of the film, whose beats it keeps. In a somersault they let go, and the clubs go over with her. */
function juggle(s, T) {
  const q = (T / BEAT) % 1; // into this beat
  const c = CATCH * 3 - 2; // when in a beat one is caught
  const p = c + (3 - 3 * CATCH) / 2; // ... and handed across
  const u = q < c ? q + 1 : q; // the left hand's own beat begins with the catch
  const l = u < p ? mid(TAKE, PASS, (u - c) / (p - c)) : mid(PASS, TAKE, ease.io(span(u, p, 1 + c)));
  const r = q < p ? mid(THROW, PASS, ease.io(q / p)) : mid(PASS, THROW, (q - p) / (1 - p));
  const w = s.hero.over ? 1 - ease.io(span(s.hero.over[2], 0.05, 0.2)) + ease.io(span(s.hero.over[2], 0.85, 1)) : 1;
  s.hero.hand('L', l, { pole: [1, -0.8, -0.4], w }).hand('R', r, { pole: [-1, -0.8, -0.4], w });
}
/** The clubs themselves, once her body is where it is to be. */
function clubs(s, T) {
  const h = s.hero;
  const yaw = h.yaw + h.turned;
  const c = Math.cos(yaw);
  const n = Math.sin(yaw);
  for (let i = 0; i < 3; i++) {
    let [x, y, z, a] = clubAt(i, T);
    if (h.over) {
      const [t0, t1, k] = h.over;
      const [p0, p1] = [clubAt(i, t0), clubAt(i, t1)];
      [x, y, z] = mid(p0, p1, k);
      y += hop(k, 1.5 + i * 0.35);
      a = lerp(p0[3], p1[3] + TAU * 2, k);
    }
    x = (x + Math.sin(a) * 0.26) * 1.06; // that was where its handle is
    y = (y + Math.cos(a) * 0.26) * 1.06;
    s.batch.add('club', h.pos.x + x * c + z * n, h.pos.y + 1.48 * h.long + y, h.pos.z - x * n + z * c, 1.05, 1.05, 1.05, 0, yaw, -a);
  }
}
/** A club with its handle in a fist, leaning `out` from her. */
function grip(s, side, out) {
  const p = s.hero.point('fore' + side, [0, -0.29, 0]);
  const n = side === 'L' ? 1 : -1;
  s.batch.add('club', p.x + Math.sin(out) * n * 0.27, p.y + Math.cos(out) * 0.27, p.z, 1.05, 1.05, 1.05, 0, s.hero.yaw, -out * n);
}

// ------------------------------------------------------------------ on the screen

const UP = new THREE.Vector3(0, 1, 0);
/** Where a point of the set is on the screen, in the lettering's units. */
export function onScreen(s, x, y, z) {
  const to = new THREE.Vector3(x, y, z).sub(s.cam.pos);
  const ahead = new THREE.Vector3().subVectors(s.cam.at, s.cam.pos).normalize();
  const right = new THREE.Vector3().crossVectors(ahead, UP).normalize();
  const wide = s.ink.w / 50;
  const open = wide < 1.5 ? Math.min(1.7, 1.5 / wide) : 1; // the lens opens for a narrow window (director.js)
  const k = 50 / (to.dot(ahead) * Math.tan((s.cam.fov * PI) / 360) * open);
  return [to.dot(right) * k, to.dot(right.cross(ahead)) * k];
}
/** A note sung out by whoever is under her, `t` seconds after it was struck. */
function sing(s, n, t, size = 11, side = 1) {
  if (t < 0 || t > 0.75) return;
  const [x, y] = onScreen(s, n.x, n.y + n.tall * 0.8, n.z);
  const k = ease.back(span(t, 0, 0.16)) * (1 - ease.in(span(t, 0.55, 0.75)));
  const o = ease.out(span(t, 0, 0.5));
  const u = span(t, 0, 0.16);
  for (const a of [-0.45, 0, 0.45, PI - 0.45, PI, PI + 0.45]) { // the blow itself: three short lines out to either side
    const [dx, dy] = [Math.cos(a) * size, Math.sin(a) * size];
    if (u < 1) s.ink.stroke(x + dx * (0.8 + u), y + dy * (0.8 + u), x + dx * (1.4 + u * 0.8), y + dy * (1.4 + u * 0.8), size * 0.1 * (1 - u), CREAM);
  }
  s.ink.at(x + side * (size + o * 5), y + o * 8, { scale: Math.max(0.01, k), rot: -side * 0.12, skew: 0.12 }, (L) => L.text(n.word, 0, -size / 2, size, GOLD, { align: 'center', line: NAVY, lineW: size * 0.11 }));
}
/** The picture itself squashed: black closes in to `k` of the way to the middle. */
const pinch = (s, k) => k > 0.14 && [1, -1].forEach((n) => s.ink.rect(-s.ink.w - 1, n > 0 ? 50 - k * 50 : -51, s.ink.w * 2 + 2, k * 50 + 1, 0x000000));

/** `n` bits of paper thrown from a point `t` seconds ago, `up` and `wide` (m/s). */
function confetti(s, at, t, n, up, wide) {
  if (t < 0) return;
  const rnd = mulberry32(77);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const v = Math.sqrt(rnd()) * wide;
    const slow = (1 - Math.exp(-2.2 * t)) / 2.2; // it is only paper
    const y = at[1] + up * (0.5 + rnd() * 0.7) * slow - 2.4 * t * t * (0.4 + rnd() * 0.5);
    s.batch.add('wax', at[0] + Math.sin(a) * v * slow, y, at[2] + Math.cos(a) * v * slow, 0.11, 0.015, 0.17, t * (3 + rnd() * 9), rnd() * TAU + t * 3, t * rnd() * 8, [RED, CREAM, GOLD][i % 3]);
  }
}

/** The night outside, painted: the moon at (x, y), `r` from the middle to its edge. */
function night(s, t, x, y, r) {
  s.grade.bloom = 0.08; // paint this bright would set the picture glowing, and bleach whoever is in front of it
  const L = s.back;
  const sky = [0x0a0d2c, 0x0e1236, 0x141a48, 0x1c2358, 0x272c6a, 0x35357a];
  sky.forEach((c, i) => L.rect(-L.w - 1, 51 - (i + 1) * 17, L.w * 2 + 2, 17.2, c));
  const rnd = mulberry32(9);
  for (let i = 0; i < 70; i++) L.circle((rnd() - 0.5) * 200, rnd() * 80 - 30, 0.18 + rnd() * 0.35, CREAM, { alpha: 0.35 + 0.65 * Math.abs(Math.sin(t * (1 + rnd() * 3) + i)) });
  L.circle(x, y, r * 1.35, 0xfdf0c8, { alpha: 0.08 }).circle(x, y, r * 1.15, 0xfdf0c8, { alpha: 0.12 }).circle(x, y, r, 0xfdf0c8);
  for (const [a, b, q] of [[-0.4, 0.3, 0.2], [0.35, -0.2, 0.27], [0.1, 0.55, 0.12], [-0.25, -0.5, 0.15]]) L.circle(x + a * r, y + b * r, q * r, 0xf1dfa8);
}

// ------------------------------------------------------------------ the company

/** A cut: the light, who is in it, and every creature back in its place. */
function enter(s, look, ...who) {
  s.light(look).sky(false).only(...who.flat());
  for (const m of s.mobs.list) Object.assign(m, m.home, { sx: 1, sy: 1, sz: 1, pitch: 0, roll: 0, flash: 0 });
  s.lamp.on = s.beam.on = s.moon.on = false;
  s.lamp.from.set(-5, 8, 10);
  s.beam.from.set(-7, 17, -8);
  s.beam.beam = look === DARK ? 0.028 : 0.018;
  s.lamp.power = look === DARK ? 5.5 : 2.6;
  Object.assign(s.hero, { flip: 0, over: null });
  s.hero.hand('L', null).hand('R', null).look();
}
/** The performers of notes `a` up to `b`, and their tubs. */
const acts = (s, a, b) => s.scale.slice(a, b).flatMap((n) => [n.m, n.stand]);
/** The spotlight on (x, y, z). Its beam goes on down to the floor. */
function spotlight(s, x, y, z) {
  s.lamp.on = s.beam.on = true;
  s.lamp.at.set(x, y, z);
  s.beam.at.set(x, y, z).sub(s.beam.from).multiplyScalar(s.beam.from.y / (s.beam.from.y - y)).add(s.beam.from);
}
/** Dress the ringmaster: his things go where he goes, and are squashed when he is. */
function dress(s) {
  const m = s.master;
  m.phase = 0; // no idle hopping: his hat would come off
  for (const o of [s.hat, s.tash]) {
    o.position.set(m.x, m.y, m.z);
    o.rotation.set(m.pitch, m.yaw, m.roll, 'YXZ');
    o.scale.set(m.scale * m.sx, m.scale * m.sy, m.scale * m.sz);
  }
}
/** The house, bouncing in its seats, every other one up on the beat, and all of them watching her. */
function house(s, T, high = 0.3) {
  s.house.forEach((m, i) => {
    const k = Math.abs(Math.sin(PI * (T / BEAT + (i % 2) * 0.5)));
    m.y = m.home.y + k * high * (m.def.fly ? 0.5 : 1);
    m.yaw = turn(m.home.yaw, heading(m.x, m.z, s.hero.pos.x, s.hero.pos.z), 0.8);
    squish(m, 1 + (k - 0.6) * high * 0.8);
  });
}

/** The act, `T` seconds into the film, seen from (x, y, z): Coil on her way round, juggling, and the whole house going up and down. */
function perform(s, T, x, y, z) {
  s.back.fill(0x1a0a14);
  s.cam.pos.set(x, y, z);
  climb(s, T);
  juggle(s, T);
  house(s, T);
  spotlight(s, s.hero.pos.x, s.hero.pos.y + 1, s.hero.pos.z);
}

export default {
  id: 'coil',
  name: 'COIL',
  line: 'BRINGS THE HOUSE DOWN!',
  bpm: BPM,
  set: { floor: { color: 0x2a1a30 }, look: DARK },

  build(s) {
    const h = s.hero;
    h.auto = false;
    h.give = h.turned = 0;
    h.long = 1;
    h.onPose = (rig) => bounce(h, rig);
    s.star.onPose = (rig) => bounce(s.star, rig);

    // the tent, inside and out
    const roof = s.prop(spun(TENT, 28, (i) => (i % 2 ? 0xa03048 : 0x4a2c66), true), { ink: false });
    roof.castShadow = false; // the lights are inside it
    s.ring = [
      s.prop(spun([[6.8, 0.03], [4.6, 0.03], [2.4, 0.03], [0, 0.03]], 36, (i, j) => [0xe0a45a, 0xd3944c][(i + (j === 1)) % 2]), { ink: false }),
      s.prop(Array.from({ length: 28 }, (_, i) => [P(GEO.box, i % 2 ? CREAM : RED, 0, 0.26, 7, 1.57, 0.52, 0.5, { shade: [0.75, 1.05] }), P(GEO.box, GOLD, 0, 0.54, 7, 1.57, 0.06, 0.6)].map((g) => g.rotateY((i / 28) * TAU)))),
      s.prop(spun([[13.6, 2.8], [11.6, 2.8], [11.6, 1.9], [10, 1.9], [10, 1], [8.4, 1], [8.4, 0]], 48, (i, j) => (j % 2 ? 0x6a2436 : 0x43223a)), { ink: false }),
    ];
    s.inside = [roof, ...s.ring, s.prop(Array.from({ length: 14 * 8 }, (_, i) => {
      const r = WALL - 0.4 - (i % 8) * 1.7;
      return P(GEO.ico, 0xffd890, 0, roofAt(r) - 0.35, r, 0.16, 0.16, 0.16, { glow: 3 }).rotateY(((Math.floor(i / 8) + 0.5) / 14) * TAU);
    }), { ink: false })];
    s.tent = s.prop(spun(TENT, 28, (i) => (i % 2 ? CREAM : RED), false, 0.28));
    s.flags = s.prop(Array.from({ length: 48 }, (_, i) => P(GEO.cone4, i % 2 ? RED : GOLD, 0, EAVE - 0.5, WALL + 0.05, 1.5, 1.1, 0.08, null, PI).rotateY((i / 48) * TAU)));
    s.pole = s.prop([P(GEO.cyl, GOLD, 0, -4.4, 0, 0.16, 15, 0.16), P(GEO.ico1, GOLD, 0, 3.2, 0, 0.4, 0.4, 0.4), P(GEO.cone4, RED, -0.95, 2.55, 0, 0.9, 1.8, 0.06, null, 0, 0, PI / 2)], { at: [0, PEAK, 0] });

    s.tramp = s.prop(spun([[3.9, 0.16], [3.6, 0.16], [3.6, 0], [3, -0.35], [2.2, -0.72], [1.2, -0.95], [0, -1]], 24, (i, j) => (j < 2 ? GOLD : i % 2 ? CREAM : RED)), { ink: false });

    // her cut out of the canvas: the night through it from inside, the light through it from outside, and the moon through it on the sawdust
    const cut = () => new THREE.ShapeGeometry(CUTOUT);
    s.hole = s.prop([
      part(cut(), CREAM, 0, 0.02, 0, 1.13, 1.06, 1, 0, 0, 0, { glow: 1 }),
      part(cut(), 0x27337e, 0, 0, 0.02, 1, 1, 1, 0, 0, 0, { glow: 1 }),
      ...[[-0.05, 0.95], [0.12, 0.35], [-0.1, 0.05], [0.24, -0.55], [-0.28, -0.85], [0.7, 0.68], [-0.62, 0.64]].map(([x, y]) => part(new THREE.CircleGeometry(0.035, 6), 0xffffff, x, y, 0.03, 1, 1, 1, 0, 0, 0, { glow: 2 })),
    ], { ink: false });
    s.patch = s.prop(cut().rotateX(-PI / 2), { mat: flat(0xdce6ff, 1) });
    s.gap = s.prop(cut(), { mat: flat(0xffd27a, 2), at: [0.9, roofAt(1.6) + 0.15, 1.5] });
    s.gap.rotation.set(-0.7, 0.4, 0, 'YXZ');

    // the performers, each on a tub with its note on it
    const hire = (type, o) => {
      const m = s.mob(type, o);
      m.home = { x: m.x, y: m.y, z: m.z, yaw: m.yaw, scale: m.scale };
      return m;
    };
    s.scale = SCALE.map(([word, type, scale, y, deg, beat]) => {
      const a = ((deg || 0) * PI) / 180;
      const [x, z] = deg === null ? [0, 0] : [Math.sin(a) * ROUND, Math.cos(a) * ROUND];
      const m = hire(type, { x, y, z, scale, yaw: deg === null ? 0 : a + PI });
      const stand = s.prop(tub(word, y, 0.62 * scale * (type === 'brute' ? 2 : 1.1)), { at: [x, 0, z], yaw: a });
      return { word, m, stand, x, y, z, at: beat * BEAT, tall: (deg === null ? 1.5 : TOP[type]) * scale };
    });
    s.master = s.scale[0].m;
    s.hat = s.prop(HAT);
    s.tash = s.prop(TASH);

    // the house: three rows of it
    s.house = [];
    [[9.2, 1, 26], [10.8, 1.9, 30], [12.5, 2.8, 34]].forEach(([r, seat, n], row) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + (row % 2) * 0.5 + (s.rnd() - 0.5) * 0.3) / n) * TAU;
        const type = ['grub', 'skitter', 'spitter', 'grub', 'wisp', 'grub', 'bloat'][Math.floor(s.rnd() * 7)];
        s.house.push(hire(type, { x: Math.sin(a) * r, z: Math.cos(a) * r, y: seat + (type === 'wisp' ? 0.6 : 0), yaw: a + PI, scale: 0.85 + s.rnd() * 0.25 }));
      }
    });
    // how each of them is thrown when it comes to it: which way, how far, and the tumbling
    s.house.forEach((m, i) => (m.thrown = [((i * 0.618) % 1) * TAU, s.rnd(), (s.rnd() - 0.5) * 7, (s.rnd() - 0.5) * 7]));

    // the spotlight is two lamps, one from in front for the light and one from up behind for the beam (enter, spotlight)
    s.lamp = s.spot({ angle: 0.125, color: 0xfff0cc, beam: 0 });
    s.beam = s.spot({ angle: 0.075, color: 0xfff0cc, power: 2 });
    s.moon = s.spot({ from: [0, 40, 0], angle: 0.031, color: 0xe4e8ff, power: 2.7, beam: 0 });
  },

  shots: [
    // ---- the ringmaster clears his throat
    {
      len: 8 * BEAT - 0.05,
      start(s) {
        enter(s, DARK, s.hero, s.inside, s.house, s.scale[0].stand, s.master, s.hat, s.tash);
        s.hero.place(0, 0, 1.1, 20);
      },
      cues: [boing(3 * BEAT, 'Bb4'), boing(5 * BEAT, 'Bb5')],
      play(s, t) {
        const h = s.hero;
        const m = s.master;
        const [A, B] = [3 * BEAT, 5 * BEAT]; // she lands on him; and again
        const LIT = 6.25 * BEAT; // and the light finds her
        const press = 0.13;
        const q = t < B ? t - A : t - B;
        s.back.fill(0x0a0612);
        house(s, 0, 0);
        const said = [0.42, 0.56, 0.7, 0.84, 0.98]; // LA-DIES AND GEN-TLE, and he swells with each
        const puff = said.reduce((v, at) => v + (t > at ? 0.1 * Math.exp(-10 * (t - at)) : 0), 0);
        squish(m, t < A ? 1 + puff : jelly(q, 0.74));
        m.pitch = key(t, [[1.45, 0], [1.7, -0.4], [B, -0.5]]) * (t < B);
        m.roll = t > A && t < B ? wob(t, 2.2) * 0.12 : 0;
        dress(s);

        // down on him, and away; down on him again, and this time the lens goes up with her
        const top = 0.9 + 1.88 * m.sy; // his tub, and him to the crown of his hat
        h.yaw = 1.2;
        if (q >= 0 && q < press) {
          h.pos.y = top;
          land(h, q, press, t < B ? REACH : CROUCH); // the first time, all there is to see is a pair of springs
        } else if (t < B) {
          h.pos.y = key(t, [[A - 0.17, 11], [A, 2.78, 'linear'], [A + press, 2.78], [A + 0.4, 12, 'linear'], [B - 0.18, 12], [B, 2.78, 'linear']]);
          spring(h, t < A || t > 1.7 ? 0 : -0.5, 1.15, false);
          h.pose(t < A || t > 1.7 ? REACH : PUSH, 1, 300);
        } else {
          h.pos.y = key(t, [[B + press, 2.78], [LIT + 0.15, 6.3, 'out3'], [3.0, 6.2, 'io'], [3.2, 4.6, 'in']]);
          spring(h, key(t, [[B + press, -0.5], [2.4, 0]]), key(t, [[B + press, 1.16], [2.5, 1], [3.0, 1], [3.15, 1.12]]), false);
          h.pose(act(t, [[B + press, PUSH], [2.3, TUCK, 'out'], [LIT + 0.05, TADA, 'out'], [3.0, TADA], [3.15, REACH]]), 1, 300);
          h.yaw = key(t, [[B + press, 1.2], [LIT + 0.05, -5.95, 'out']]);
          h.look(0, 0, key(t, [[LIT, 0], [LIT + 0.2, 0.14, 'back']]));
        }

        // what he gets out of it, and what becomes of it
        const syllable = '00111122222333444'; // that each letter belongs to
        s.ink.text('LADIES AND GENTLE', 0, 28, 8.4, CREAM, {
          align: 'center', track: 0.6, line: NAVY, lineW: 0.9,
          each: (i, n) => {
            const u = (i - (n - 1) / 2) / n;
            const k = ease.back(span(t, said[syllable[i]], said[syllable[i]] + 0.12));
            const g = Math.max(0, t - A);
            return k <= 0 ? null : { x: u * g * 190, y: -u * u * 34 + g * (70 - Math.abs(u) * 60) - g * g * 330, rot: -u * 0.5 + g * (i % 2 ? 9 : -8), scale: k };
          },
        });

        const up = ease.io(span(t, B + press, LIT + 0.05));
        const dip = q > 0 && t < B + press ? 0.45 * (1 - m.sy) : 0;
        const y = t < B + press ? 1.82 - dip : h.pos.y + lerp(-0.96, 2.35, up);
        s.cam.set([lerp(0, 0.6, up), y + lerp(0, -0.1, up), lerp(8.8, 3.7, up)], [0, y, 0], lerp(26, 30, up));
        s.cam.hand = 0.5;
        if (t > 0.3) spotlight(s, 0, t < LIT ? 1.35 : h.pos.y + 2.2, 0);
        if (t > LIT) {
          s.lamp.from.set(0.2, 7.2, 10); // so that what gets past her makes a circle on the canvas behind
          s.beam.beam = 0;
        }
      },
      after(s, t) {
        if (t < 2.13) return;
        grip(s, 'L', 0.35);
        grip(s, 'R', 0.35);
      },
    },

    // ---- up go the lights: DO, RE, MI
    {
      len: 4 * BEAT,
      start: (s) => enter(s, SHOW, s.hero, s.inside, s.house, acts(s, 0, 5), s.hat, s.tash),
      cues: [boing(0.05, 'Bb5'), boing(0.45, 'C6'), boing(0.85, 'D6')],
      play(s, t) {
        const T = t + s.starts[1];
        const near = ease.io(span(T, 4.05, 4.6)); // in after her as she goes head over heels
        perform(s, T, 0.5, 3.5, lerp(8.1, 7.2, near));
        s.master.yaw = key(T, [[3.3, 0.1], [3.7, -1.1], [4.1, -2.2], [4.75, -3.5]]);
        dress(s);
        s.scale.slice(0, 3).forEach((n, i) => sing(s, n, T - n.at, 11, i ? -1 : 1));
        const p = s.hero.pos;
        s.cam.set(s.cam.pos, [lerp(-0.5, p.x, 0.75 * near), lerp(3.7, p.y + 1, near), -1], lerp(48, 38, near));
      },
      after: (s, t) => clubs(s, t + s.starts[1]),
    },

    // ---- round and round, from the middle of the ring: FA, SO, LA
    {
      len: 4 * BEAT,
      start: (s) => enter(s, SHOW, s.hero, s.inside, s.house, acts(s, 1, 7)),
      cues: [boing(0.05, 'Eb6'), boing(0.45, 'F6'), boing(0.85, 'G6')],
      play(s, t) {
        const T = t + s.starts[2];
        const a = (key(T, [[4.7, 158], [4.8, 152, 'linear'], [5.2, 92, 'linear'], [5.6, 32, 'linear'], [6.4, -28, 'linear']]) * PI) / 180;
        const [x, z] = [Math.sin(a), Math.cos(a)];
        s.sunFrom(48, a + PI - 0.6);
        perform(s, T, -x * 2.4, 2.7, -z * 2.4);
        s.scale.slice(3, 6).forEach((n) => sing(s, n, T - n.at));
        s.cam.set(s.cam.pos, [x * ROUND, 2 + 0.65 * s.hero.pos.y, z * ROUND], 47);
      },
      after: (s, t) => clubs(s, t + s.starts[2]),
    },

    // ---- TI is a bloat, and bloats go off
    {
      len: 3 * BEAT,
      start(s) {
        enter(s, SHOW, s.hero, s.inside, s.house, acts(s, 6, 7));
        s.sunFrom(42, 1.5);
        s.lamp.from.set(5, 5, -2);
      },
      cues: [
        boing(0.05, 'A6'),
        [0.45, (s) => {
          const n = s.scale[6];
          n.m.visible = false;
          s.flash(0xfff0c0, 0.25, 0.9);
          s.cam.shake(1);
          s.fx.burst(n.x, 3, n.z, 0xff8a2a, 60, 16, 0.7);
          s.sfx('boom', 1);
        }],
        [0.85, (s) => {
          s.hole.visible = true;
          s.cam.shake(0.6);
        }],
      ],
      play(s, t) {
        const h = s.hero;
        const n = s.scale[6];
        const { m } = n;
        const d = t + s.starts[3] - n.at;
        const HOLE = [0.9, roofAt(1.6), 1.3];
        s.back.fill(0x1a0a14);
        house(s, d);
        const grow = 1 + 0.5 * ease.in(span(t, 0.2, 0.45));
        squish(m, jelly(d));
        m.scale = m.home.scale * grow;
        m.flash = t > 0.25 && Math.floor(t * 30) % 2 ? 0.05 : 0;
        m.yaw = 2.2;
        m.pitch = 0.3;
        h.yaw = -0.52 + PI * 0.8;
        if (t < 0.45) {
          h.pos.set(n.x, n.y + n.tall * m.sy * grow, n.z);
          if (d < 0.16) land(h, Math.max(0, d), 0.16);
          else {
            // up it goes under her; she waves
            spring(h, 0.3 + 0.3 * Math.sin(t * 40), 1, true);
            h.pose({ ...REST, legL: 0.3, kneeL: 0.5, legR: 0.3, kneeR: 0.5, armR: 2.7, sprR: 0.35 + 0.3 * Math.sin(t * 40), elbR: 0.4, sprL: 1.3 }, 1, 300);
          }
        } else {
          const k = span(t, 0.45, 0.85);
          h.pos.set(lerp(n.x, HOLE[0], k), lerp(5, 13, k), lerp(n.z, HOLE[2], k));
          spring(h, -0.5, 1.25, false);
          h.flip = 0.35;
          h.pose({ ...REST, sprL: 0.1, sprR: 0.1, armL: 3, armR: 3, elbL: 0, elbR: 0, tail: 0.05 }, 1, 300);
          h.visible = t < 0.87;
        }
        spotlight(s, h.pos.x, h.pos.y + 1, h.pos.z);
        s.beam.on = false;
        sing(s, n, d, 16, -2.3);
        confetti(s, [n.x, 3.4, n.z], t - 0.45, 120, 14, 9);
        confetti(s, [HOLE[0], 12.6, HOLE[2]], t - 0.85, 50, 1, 7);
        const look = ease.io(span(t, 0.42, 0.85));
        s.cam.set([1.6, 1.2, 1], [lerp(n.x, HOLE[0], look), lerp(3.7, HOLE[1], look), lerp(n.z, HOLE[2], look)], lerp(55, 30, look));
        // what she leaves in the canvas, square to the lens
        s.hole.position.fromArray(HOLE).lerp(s.cam.pos, 0.12);
        s.hole.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(s.cam.pos, s.cam.at, UP));
      },
    },

    // ---- the longest pause in the film: she puts her feet up, until the spotlight finds her out here
    {
      len: 2.45,
      start(s) {
        enter(s, NIGHT, s.hero, s.tent, s.flags, s.pole, s.gap);
        s.sunFrom(30, 0.7);
        s.hero.place(0.4, 0, PI / 2, 12);
        for (const p of [s.tent, s.flags]) p.scale.setScalar(1); // it was flat, if this has been played before
        s.pole.position.y = PEAK;
        s.lamp.from.set(0.9, 15, 6);
        s.lamp.power = 4;
      },
      play(s, t) {
        const h = s.hero;
        const FOUND = 1.25; // on the beat
        const up = ease.io(span(t, 0.12, 0.7));
        const y = lerp(16, 22.7, up);
        s.cam.set([0.4, y, 13], [0.4, y, 0], lerp(34, 22, up));
        s.cam.hand = 0.4;
        night(s, t, 4, lerp(-14, 2, up), lerp(34, 45, up));
        // the light has come out of the hole after her, and looks about
        const [x0, y0] = onScreen(s, 0.95, 15.4, 1.6);
        const [x1] = onScreen(s, key(t, [[0.3, -5], [0.75, 5], [1.12, -3.5], [FOUND, 0.4, 'back']]), 25, 0);
        for (const w of [26, 17]) s.back.poly([x0 - 2, y0, x0 + 2, y0, x1 + w, 60, x1 - w, 60], 0xffeeb4, { alpha: 0.16, fan: true });
        s.lamp.on = t > FOUND;
        s.lamp.at.set(0.4, 22.6, 0);

        h.pos.set(key(t, [[0.05, 1.7], [0.7, 0.4]]), key(t, [[0.05, 11.5], [0.75, 21.5, 'out3'], [1.45, 21.4, 'linear'], [1.65, 21], [1.95, 21], [2.2, 13.5, 'in']]), 0);
        spring(h, 0, key(t, [[0.1, 1.2], [0.6, 1], [1.95, 1], [2.1, 1.25]]), false);
        const LOUNGE = { ...REST, legL: 1.1, kneeL: 1.9, legR: 1.75, kneeR: 1.35 + 0.25 * Math.sin((t / BEAT) * PI), head: 0.35, tail: 0.4 };
        const UPRIGHT = { ...REST, legL: 0.05, legR: -0.05, sprL: 0.5, tail: 0.3 };
        h.pose(act(t, [[0.3, PUSH], [0.6, TUCK], [0.85, LOUNGE, 'back'], [1.45, LOUNGE], [1.65, UPRIGHT, 'back'], [1.93, UPRIGHT], [2.02, FALL]]), 1, 300);
        h.flip = key(t, [[0.3, 0], [0.8, -1.3, 'back'], [1.45, -1.3], [1.65, 0, 'back']]);
        h.yaw = key(t, [[1.45, PI / 2], [1.65, 0.3]]);
        h.look(key(t, [[FOUND + 0.02, 0], [FOUND + 0.1, -1.2], [1.45, -1.2], [1.6, 0]]));
        // her hands behind her head; then one of them to it
        if (t < 1.55) for (const n of [1, -1]) h.hand(n > 0 ? 'L' : 'R', [n * 0.1, 0.16, -0.24], { space: 'head', pole: [n, 0.5, -0.7], w: ease.io(span(t, 0.6, 0.85)) * (1 - span(t, 1.45, 1.55)) });
        else h.hand('L', null).hand('R', [-0.2, 0.34, 0.16], { space: 'head', pole: [-1, 0.2, 0.1], w: ease.io(span(t, 1.58, 1.68)) * (1 - ease.io(span(t, 1.88, 1.96))) });
      },
      after(s, t) {
        // the clubs wait as well, and go one at a time
        const at = [[key(t, [[1.45, -0.9], [1.7, -1.45]]), 2.45], [key(t, [[1.45, 0.25], [1.65, 1.1, 'out']]), 2.95], [key(t, [[1.45, 1.45], [1.75, 1.9]]), 2.75]];
        const y = t < 1.45 ? s.hero.pos.y : 21.4;
        at.forEach(([x, up], i) => s.batch.add('club', 0.35 + x, y + up + 0.08 * Math.sin(t * 2 + i) - 75 * Math.max(0, t - 2.08 - i * 0.07) ** 2, 0.2, 1.05, 1.05, 1.05, 0, 0.3, t * [0.9, -0.7, 0.6][i] + i));
      },
    },

    // ---- where she went, by the light of it. Everybody looks up; he sees whose turn it is
    {
      len: 1.15,
      start(s) {
        enter(s, HUSH, s.hero, s.ring, s.house, acts(s, 0, 6), s.scale[6].stand, s.hat, s.tash, s.patch);
        s.moon.on = true;
        s.hero.place(0, 0.6, PI, 30);
        s.patch.scale.setScalar(1.75);
      },
      play(s, t) {
        s.back.fill(0x0a0612);
        for (const m of [...s.house, ...s.scale.map((n) => n.m)]) m.pitch = -1;
        s.master.pitch = -1.1;
        s.master.roll = 0.06 * Math.sin(t * 60) * span(t, 0.5, 0.7);
        squish(s.master, 1 - 0.2 * ease.io(span(t, 0.6, 0.9)));
        dress(s);
        s.patch.position.set(0, 0.06, 0.2);
        const k = ease.in(span(t, 0.5, 1.12));
        const y = lerp(18, 4, k);
        s.cam.set([0, y, 0.01], [0, 0, 0], lerp(42, 76, k));
        s.speed = k * 0.8;
        s.hero.pos.set(0, y - 2.4, 0.62);
        s.hero.visible = k > 0;
        spring(s.hero, -0.2, 1.05, false);
        s.hero.pose({ ...REACH, splay: 0.16 }, 1, 300);
        pinch(s, ease.in(span(t, 1.02, 1.15)));
      },
    },

    // ---- DO
    {
      len: 1.25,
      start(s) {
        enter(s, SHOW, s.hero, s.house.slice(0, 34), s.master, s.hat, s.tash, s.tramp);
        s.scenery(false);
        s.hero.place(0, 0, 0.25, 0);
      },
      cues: [boing(0.05, 'Bb5'), [0.05, (s) => s.impact(0.13).cam.shake(1)]],
      play(s, t) {
        const h = s.hero;
        s.grade.bloom = 0.08; // as for the moon
        const L = s.back;
        L.fill(0x8f1428);
        for (let i = 0; i < 24; i += 2) {
          const a = (i / 24) * TAU + t * 0.1;
          L.poly([0, 4, Math.cos(a) * 160, 4 + Math.sin(a) * 160, Math.cos(a + TAU / 24) * 160, 4 + Math.sin(a + TAU / 24) * 160], 0xb81e34, { fan: true });
        }
        L.at(0, 4, { scale: Math.min(1, L.w / 80) * (0.6 + 0.4 * ease.back(span(t, 0.05, 0.25))) }, () => {
          L.text('D', -68, -32, 64, CREAM, { line: NAVY, lineW: 3 });
          L.text('!', 44, -32, 64, CREAM, { line: NAVY, lineW: 3 });
          L.circle(0, 0, 37, CREAM, { line: NAVY, lineW: 3 });
          L.circle(0, 0, 25, GOLD);
        });
        // the whole ring gives under her, and gives her back
        const sag = key(t, [[0, 1.4], [0.12, 1.4], [0.24, -0.5, 'out'], [0.45, 0.35], [0.65, 0.1], [0.85, 0.2]]);
        s.tramp.scale.set(1, sag, 1);
        const up = ease.out3(span(t, 0.12, 0.62));
        const drift = 0.7 * ease.out3(span(t, 0.12, 0.6)) + 0.3 * span(t, 0.12, 1.4); // up, and slower and slower
        const m = s.master;
        squish(m, key(t, [[0, 0.24], [0.12, 0.24], [0.26, 1.35, 'out'], [0.5, 0.9], [0.7, 1]]));
        h.pos.set(0, lerp(1.88 * m.sy - 1.4, 0.5, up), 2.2 * up);
        if (t < 0.12) land(h, 0.05);
        else {
          spring(h, key(t, [[0.12, 1.3], [0.2, -0.5], [0.6, 0]]), key(t, [[0.12, 0.85], [0.22, 1.2], [0.6, 1]]), false);
          h.pose(act(t, [[0.12, CROUCH], [0.24, PUSH, 'out'], [0.48, LEAP, 'back']]), 1, 300);
        }
        h.yaw = lerp(0.3, PI / 2, ease.io(span(t, 0.14, 0.4)));
        h.look(-0.8 * up, 0, 0.1 * up);
        // he goes one way and his hat the other
        Object.assign(m, { x: -2.9 * drift, y: lerp(-sag, 0.75, drift), z: 1.5 * drift, roll: 2.5 * drift, yaw: 0.2 * drift });
        dress(s);
        if (t > 0.12) {
          s.hat.position.set(2.7 * drift, lerp(-1, 0.2, drift), 1.6 * drift);
          s.hat.rotation.set(0.35 * drift, 0, -0.8 * drift);
        }
        // and everybody else, up round her in a crown
        for (const q of s.house) {
          const [a, far, sx, sz] = q.thrown;
          const w = (a % PI) * 0.48 - 0.35; // from a little under her on either side to nearly over the top
          const side = Math.cos(w) * (a < PI ? 1 : -1);
          q.x = lerp(Math.sign(side) * 4.4 + side * 1.6, side * (6 + far * 2.6), drift);
          q.y = lerp(-1.2, 2 + Math.sin(w) * (3 + far * 1.6), drift);
          q.z = -3.4 + Math.abs(side) * 2.4 + far;
          q.pitch = sx * drift;
          q.roll = sz * drift;
        }
        confetti(s, [0, 0, 0], (t - 0.1) * 0.6, 160, 15, 12);
        const y = key(t, [[0, -0.4], [0.12, -0.4], [0.5, 2.2, 'out3']]); // the lens is thrown up as well
        s.cam.set([0, Math.max(0.1, y - 0.4), 8.8], [0, y, 0], 40);
        pinch(s, 1 - ease.out(span(t, 0, 0.1)));
      },
    },

    // ---- and down comes the house
    {
      len: 1.2,
      start(s) {
        enter(s, NIGHT, s.hero, s.tent, s.flags, s.pole, s.house);
        s.scenery(true).sky(false);
        s.sunFrom(35, 0.7);
        s.hero.place(0, 0, 0.3, 30);
      },
      cues: [boing(0.8, 'F6')],
      play(s, t) {
        const h = s.hero;
        const y = key(t, [[0, 0.95], [0.09, 0.7, 'out'], [0.28, 1.3, 'out'], [0.62, 0.32, 'in'], [0.74, 0.2, 'out'], [0.9, 0.24]]);
        const w = Math.min(1.3, 1 / Math.sqrt(y));
        for (const p of [s.tent, s.flags]) p.scale.set(w, y, w);
        s.pole.position.y = key(t, [[0, PEAK], [0.09, PEAK - 1], [0.28, PEAK + 2, 'out'], [0.64, 7.6, 'in'], [0.74, 8.4, 'out'], [0.8, 8.4], [0.86, 7.9, 'out'], [0.96, 8.4]]);
        s.house.forEach((m, i) => {
          const [a, far, sx, sz] = m.thrown;
          const q = t - 0.12 - (i % 23) * 0.012;
          const r = 2 + far * 5 + (3 + (i % 7) * 2.6) * q;
          m.visible = q > 0 && i < 56;
          m.scale = 1.5;
          Object.assign(m, { x: Math.sin(a) * r + (a < PI ? 7 : -7) * q, z: Math.cos(a) * r, y: 10 + (8 + far * 20) * q - 13 * q * q, pitch: sx * q * 3, roll: sz * q * 3 });
        });
        h.pos.y = s.pole.position.y + 3.4 + key(t, [[0.44, 16], [0.8, 0, 'in']]);
        if (t < 0.8) {
          spring(h, 0, 1.1, false);
          h.pose(REACH, 1, 300);
        } else {
          spring(h, key(t, [[0.8, 0], [0.86, 1.4, 'out'], [0.98, -0.3], [1.12, 0.2]]), key(t, [[0.8, 1.1], [0.86, 0.84, 'out'], [0.98, 1.1], [1.12, 1]]), true);
          h.pose(act(t, [[0.8, REACH], [0.86, CROUCH, 'out'], [0.98, TADA, 'out']]), 1, 300);
        }
        const near = ease.io(span(t, 0.55, 1.1));
        night(s, t, 0, lerp(8, 2, near), lerp(25, 40, near));
        s.cam.set([0, lerp(8, 10, near), 46], [0, lerp(10.4, 13.1, near), 0], lerp(32, 13, near));
      },
    },
  ],

  // A circus march in B flat, two beats to the bar: the tuba on the beat, the band off it. The tune is the
  // scale she plays on them, and the bass walks down as she goes up. It stops dead on the leading note, and
  // everybody waits. The kazoo is the ringmaster's voice. Beats are counted from the start of the film.
  score(m) {
    const roll = (at, beats, v0, v1) => {
      for (let i = 0; i < beats * 8; i++) m.hit('snare', at + i / 8, lerp(v0, v1, i / beats / 8));
    };
    const slide = (id, at, beats, note, semis, v0, v1) => {
      for (let i = 0; i < beats * 8; i++) m.seq(id, at + i / 8, note, { step: 0.125, up: (semis * i) / beats / 8, vol: lerp(v0, v1, i / beats / 8) });
    };
    const clunk = (at) => m.hit('stomp', at, 0.8, 1.7).hit('rim', at, 0.8, 0.6); // a spotlight thrown on

    // "Ladies and gentle...": a phrase that wants one more note, and does not get it
    m.air(0, 3, 800, 0.6);
    clunk(m.sec(0.3));
    roll(0, 2.9, 0.06, 0.25);
    m.seq('kazoo', 1.05, 'D4 Bb3 C4 >F4 Eb4', { step: 0.35, gate: 0.8, vol: 1.3 });
    // the letters come down round him, birds sing, and uh-oh
    m.hit('stomp', 3);
    m.seq('pizz', 3.125, 'F5 Bb5 D5 F5 Bb4 D5 F4 Bb4', { step: 0.125, vol: 0.4 });
    m.seq('musicbox', 3.75, 'F6 D6 F6 D6', { step: 0.25, vol: 0.2 });
    m.seq('kazoo', 4.4, 'D4 B3', { step: 0.25, vol: 1 });
    // up after her in the dark, and there she is
    m.hit('stomp', 5).hit('kick', 5);
    roll(5.25, 1, 0.1, 0.4);
    m.seq('flute', 5.25, 'F5 G5 A5 Bb5 C6 D6 Eb6 F6', { step: 0.125, vol: 0.5 });
    clunk(6.25);
    m.seq('brass', 6.25, 'F4+A4+C5 >F4+Bb4+D5 - - -', { step: 0.25, vol: 0.8 });
    m.swell(6.5, 1.4, 0.8);
    m.seq('tuba', 7.25, 'F2 G2 A2', { step: 0.25, vol: 1.3 });
    roll(7.25, 0.75, 0.15, 0.4);

    // DO RE MI (and over), FA SO LA (and over)
    for (const [at, vol] of [[8, 1], [12, 0.6], [16, 0.8]]) m.hit('crash', at, vol);
    m.air(8, 10, 900, 0.8); // the house
    m.seq('brass', 8, 'Bb4 . . Bb4 C5 . . C5 >D5 - - - . . . D5 | Eb5 . . Eb5 F5 . . F5 >G5 - - - . . . G5 | >A5 - - -', { step: 0.25, vol: 1.15 });
    m.seq('pizz', 8, 'Bb5 C6 D6 . Eb6 F6 G6 . A6', { step: 1, vol: 0.7 });
    m.seq('tuba', 8, 'Bb2 A2 G2 F2 | Eb3 D3 C3 G2 | F2', { step: 1, gate: 0.45, vol: 1.4 });
    m.seq('accordion', 8.5, 'Bb3+D4+F4 C4+Eb4+F4 Bb3+D4+G4 Ab3+D4+F4 | G3+Bb3+Eb4 Bb3+D4+F4 G3+C4+Eb4 Bb3+C4+E4', { step: 1, gate: 0.3, vol: 1.3 });
    m.seq('flute', 8, '. . F6 D6 . . F6 Eb6 . . G6 D6 . . . . | . . Bb6 G6 . . Bb6 F6 . . G6 Eb6', { step: 0.25, vol: 0.35 });
    m.seq('flute', 11, 'F5 Ab5 Bb5 D6 F6 Ab6 F6 D6', { step: 0.125, vol: 0.45 });
    m.seq('flute', 15, 'G5 Bb5 C6 E6 G6 Bb6 G6 E6', { step: 0.125, vol: 0.45 });
    m.drums(8, { kick: 'x...x...', snare: '..x...xx', rim: '.o...o..' }, { times: 4, vol: 0.9 });
    roll(11, 0.75, 0.15, 0.35);
    roll(15, 0.75, 0.15, 0.45);

    // TI: up he swells, up she goes, and out
    m.seq('flute', 16, 'A6 Bb6', { step: 0.125, times: 4, vol: 0.4 });
    slide('kazoo', 16.25, 0.75, 'A3', 12, 0.8, 1.2);
    m.riser(16, 1, 0.8);
    roll(16, 1, 0.25, 0.55);
    m.hit('boom', 17, 0.9).hit('crash', 17, 0.8);
    slide('whistle', 17, 1, 'A5', 14, 0.6, 0.6);
    m.hit('scratch', 18, 1, 1.4).hit('snare', 18, 0.8);

    // the wait: wind and stars, a clock, and somebody whistling, until the light finds her
    m.air(18.25, 6.75, 380, 1);
    m.note('pad', 19, 'A3+Eb4', 2.8, 0.7);
    m.seq('musicbox', 19, 'C6 Eb6 F6 A6 . . F6 . Eb6 . C6', { step: 0.25, vol: 0.18 });
    m.hit('tick', 20, 2.5).hit('tick', 21, 2.5, 0.75);
    m.seq('whistle', 20.5, 'G5 - A5 - - -', { step: 0.25, vol: 0.3 });
    clunk(22);
    m.seq('pizz', 22.5, 'C5 F5', { step: 0.25, vol: 0.5 });
    m.note('bell', 23, 'A6', 0.5, 0.3);
    slide('whistle', 23.75, 4, 'A6', -28, 0.15, 0.7); // and down, and down
    [9.63, 9.7, 9.77].forEach((t, i) => m.hit('pop', m.sec(t), 0.4, 0.9 - i * 0.15)); // the clubs after her
    // his drum roll again, and a gulp
    roll(25, 2.75, 0.03, 0.7);
    for (let i = 0; i < 11; i++) m.note('timpani', 25 + i / 4, 'F2', 0.25, 0.1 + i * 0.09);
    m.riser(25, 2.75, 0.8);
    m.hit('pop', 27, 1.4, 0.35);

    // DO
    m.hit('impact', 28).hit('boom', 28, 0.9).hit('crash', 28, 1.1);
    m.note('brass', 28, 'Bb3+D4+F4+Bb4', 2, 1.1).note('choir', 28, 'Bb4+D5+F5', 2.4, 0.7);
    m.note('tuba', 28, 'Bb1+Bb2', 2, 1.3).note('timpani', 28, 'Bb2').note('bell', 28, 'Bb5', 2, 0.6);
    m.air(28, 3.5, 900, 1.6);
    m.seq('musicbox', 29, 'Bb6 F6 D6 F6 D6 Bb5 D6 Bb5', { step: 0.25, vol: 0.25 });
    // the tent goes off like popcorn, and down, and she is still up
    m.hit('thump', 31);
    [0, 2, 4, 7, 9, 12, 14, 16, 19].forEach((n, i) => m.hit('pop', 31.25 + i / 8, 1.2, 0.6 * 2 ** (n / 12)));
    m.seq('brass', 31.75, 'Bb3 A3 Ab3 G3 F3', { step: 0.25, vol: 1.2 });
    m.seq('tuba', 31.75, 'Bb2 A2 Ab2 G2 F2', { step: 0.25, vol: 1.3 });
    m.note('bell', 33, 'F6', 0.5, 0.3);
    m.swell(32.75, 1.2, 0.8);
    roll(33.25, 0.75, 0.2, 0.6);
    m.seq('flute', 33.25, 'C6 D6 Eb6 F6 G6 A6', { step: 0.125, vol: 0.45 });

    // the card: the whole scale again at twice the pace, the wait and all, and home
    const c = m.shot('splash');
    m.hit('crash', c).hit('crash', c + 6).hit('kick', c + 6).hit('kick', c + 7).hit('snare', c + 7);
    m.seq('brass', c, 'Bb4 C5 >D5 . Eb5 F5 >G5 . >A5 - - - >Bb5 -', { step: 0.5, vol: 1.15, gate: 0.8 });
    m.seq('flute', c, 'D6 . Eb6 . F6 . F6 D6 | G6 . A6 . Bb6 . Bb6 G6', { step: 0.25, vol: 0.35 });
    m.seq('flute', c + 4, 'C7 D7', { step: 0.125, times: 8, vol: 0.25 });
    m.seq('tuba', c, 'Bb2 G2 Eb3 C3 F2 F2 Bb2 Bb1', { step: 1, gate: 0.5, vol: 1.4 });
    m.seq('accordion', c + 0.5, 'Bb3+D4+F4 Bb3+D4+G4 G3+Bb3+Eb4 G3+C4+Eb4 A3+C4+Eb4 A3+C4+Eb4', { step: 1, gate: 0.35, vol: 1.3 });
    m.drums(c, { kick: 'x...x...', snare: '..x...xx' }, { times: 2, vol: 0.9 });
    roll(c + 4, 2, 0.12, 0.55);
    m.note('brass', c + 6, 'Bb3+D4+F4', 0.8, 0.8).note('choir', c + 6, 'Bb4+D5+F5', 0.8, 0.7).note('timpani', c + 6, 'Bb2').note('bell', c + 6, 'Bb5', 1, 0.6);
    m.note('kazoo', c + 8, 'D4', 0.7, 1.3); // "...men."
    m.hit('pop', c + 9, 0.5, 0.5);
  },

  splash: {
    len: 4.5,
    side: 1,
    yaw: -1.05,
    colors: { bg: 0xc2243c, bg2: 0x8a1428, slab: 0xfff1d6, slab2: 0xffe2a8, pattern: GOLD, name: 0xffffff, name2: 0xffe08a, edge: NAVY, band: NAVY, tag: 0xffffff },
    pattern: 'rays',
    cam: { fov: 30, dist: 7, aim: 1.22, up: 0.35, roll: -0.03 },
    from: CROUCH,
    pose: { ...REST, legR: 0.05, kneeR: 0.1, legL: -1.3, kneeL: 0.35, twist: 0.8, lean: 0.2, tail: 0.3 },
    hands: { R: { at: [-0.62, 0.95, 0.12], pole: [-1, -0.4, -0.4] }, L: { at: [0.8, 0.16, 0.2], pole: [0.4, -1, -0.3] } },
    look3: [0.6, 0.05, 0.12],
    start(s, h) {
      h.give = 0;
      h.long = 1;
      spring(h, 0, 1, true);
      Object.assign(s.master, { visible: true, x: 0, z: 0, yaw: 0.1, pitch: 0, roll: 0, scale: 1.1 });
      s.hat.visible = s.tash.visible = true;
    },
    play(s, t, dt, h) {
      // in time with the band: down through the wait, up on DO, and a last press, to see if he squeaks
      const DO = 6 * BEAT;
      const sway = 0.15 * Math.sin((t / BEAT) * PI) * span(t, 0.4, 0.8) * (t < 1.6 || t > 2.8);
      const give = key(t, [[0, 1.5], [0.2, -0.4, 'out'], [0.45, 0.35], [1.6, 0.35], [2.3, 1.3], [DO, 1.4], [DO + 0.1, -0.6, 'out'], [DO + 0.35, 0.35], [3.6, 0.35], [3.68, 1.1, 'out'], [3.85, 0.3]]);
      const tall = key(t, [[0, 0.86], [0.2, 1.08, 'out'], [0.45, 1], [1.6, 1], [2.3, 0.92], [DO, 0.9], [DO + 0.1, 1.1, 'out'], [DO + 0.35, 1]]);
      const lift = key(t, [[1.6, 0], [2.3, -0.3], [DO, -0.3], [DO + 0.12, 0.12, 'out'], [DO + 0.4, 0.04]]);
      spring(h, sway + give, tall, true);
      h.hand('R', [-0.56, 0.9 + lift, 0.12], { pole: [-1, -0.4, -0.4] });
      squish(s.master, 0.4 - sway * 0.33 + key(t, [[1.6, 0], [DO, -0.08], [DO + 0.12, 0.16, 'out'], [DO + 0.4, 0], [3.6, 0], [3.68, -0.12, 'out'], [3.85, 0]]));
      s.master.y = h.pos.y - TOP.grub * s.master.scale * s.master.sy;
      dress(s);
      confetti(s, [0, h.pos.y - 0.6, -0.8], t - DO, 110, 13, 6);
    },
    after(s, t, dt, h) {
      const p = h.point('foreR', [0, -0.29, 0]);
      s.hat.position.set(p.x - 0.2, p.y - 1.1, p.z);
      s.hat.rotation.set(0, 0, 0.3);
      s.hat.scale.setScalar(1.15);
      // and the clubs in the other, one up on every beat and twice over
      const q = h.point('foreL', [0, -0.29, 0]);
      for (let i = 0; i < 3; i++) {
        const k = Math.min(1, ((t / BEAT + i) % 3) / 2.4);
        const a = k * TAU * 2;
        s.batch.add('club', q.x + 0.3 * arc(k) - 0.27 * Math.sin(a), q.y + hop(k, 0.95) + 0.27 * Math.cos(a), q.z, 1.1, 1.1, 1.1, 0, 0, a);
      }
    },
    back(L, t) {
      // bunting, from one side of the poster to the other
      for (let i = 0; i < 17; i++) {
        const x = (i / 16 - 0.5) * 2 * L.w;
        const y = 51 - 6 * Math.cos((x / L.w) * 1.4) + Math.sin(t * 2 + i) * 0.4;
        L.poly([x - 5, y, x + 5, y, x + Math.sin(t * 2.4 + i) * 0.8, y - 9], [GOLD, NAVY, RED][i % 3], { line: NAVY, lineW: 0.5 });
      }
    },
    front(F, t) {
      // he gets to the end of it after all
      const k = ease.back(span(t, 8 * BEAT, 8 * BEAT + 0.15));
      const [x, y] = F.w < 62 ? [-36, -10] : [F.w * 0.47 - 35, -44]; // beside him, wherever the engine has put him
      if (k > 0) F.at(x, y, { scale: k, rot: 0.06 }, () => F.text('...MEN', 0, 0, 5.6, CREAM, { align: 'center', line: NAVY, lineW: 0.9 }));
    },
  },
};
