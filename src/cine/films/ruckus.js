// Ruckus's film: a count-in. One, two, three, four, says the picture, an instrument to a panel; and
// then it turns out that there is only one of him. The horde came to eat him, but now it has the tune
// in its head: it dances, it drills, it is played like a keyboard, and at the end of his solo it goes
// up through the roof.
//
// Everything is timed in beats from the start of the film. The lists below say what is struck when:
// the figures are moved by them and the score is written from them, so that what is seen to be played
// is what is heard.

import * as THREE from 'three';
import { P, GEO } from '../../geo.js';
import { key, ease, span, clamp, lerp, hop, arc, mix, PI, TAU } from '../kit.js';
import { mood, sunAt, SPLASH } from '../looks.js';
import { studioFloor } from '../set.js';

const BPM = 126;
const BEAT = 60 / BPM;

const SKY = 0x2fb2f2;
const PALE = 0x62c8f7;
const RED = 0xe5352c;
const BRASS = 0xffc62f;
const CREAM = 0xfff3d6;
const INK = 0x191131;

// ------------------------------------------------------------------ what is struck when

/** Beats from `from` up to `to` (but not on it), `step` apart. */
const every = (from, to, step = 1) => Array.from({ length: Math.ceil((to - from) / step - 1e-6) }, (_, i) => from + i * step);
const FILL = [5, 5.25, 5.5, 5.75]; // the last beat of the count goes round all four
const SCALE = [16, 16.5, 17, 17.5, 18, 18.75, 19, 19.25, 19.5, 19.75]; // a note for each head he steps on, and for the leap
const SOLO = [20, 20.5, 21, 21.33, 21.67, 22, 22.25, 22.5, 22.75, 22.875];
const COUNT = [23, 23.25, 23.5, 23.75]; // one, two, three, four again, with a stick
const CRASH = 24;
const TING = 27;
const THUDS = [27.25, 27.5, 27.75]; // they all come down again, the giant last
const CARD = 28;
const PAID = 36; // somebody drops a coin in his cup
const OOM = [...every(0, 20), ...SOLO, CRASH, CARD, ...every(30, 36)]; // the beater on his drum
const PAH = [2, 2.5, 3.5, 4.5, FILL[1], ...every(6.5, 20), ...SOLO, CRASH, CARD, ...every(30.5, 34), 35]; // his cymbals
const FEET = [3, 3.5, 3.75, 4, 4.5, 4.75, FILL[2]]; // his heel
const TOOT = [4, 4.5, FILL[3]]; // his horn
const WAVE = ['Bb4', 'C5', 'D5', 'Eb5', 'F5', 'G5', 'A5', 'Bb5']; // down the ranks, a file to a sixteenth

/** Beats since the last of `list` at beat `b`, and until the next (99 if there is none). */
const since = (list, b) => Math.min(99, ...list.filter((x) => x <= b + 1e-6).map((x) => b - x));
const until = (list, b) => Math.min(99, ...list.filter((x) => x > b + 1e-6).map((x) => x - b));
/** 1 as one of `list` falls, dying away; `k` is how fast. */
const ring = (list, b, k = 6) => Math.exp(-k * since(list, b));
/** How far back from its blow a thing is (0..1), if it strikes on each of `list` and takes `quick` beats to come down. */
const back = (list, b, quick) => Math.min(ease.out(span(since(list, b), 0.03, 0.4)), 1 - ease.in3(1 - span(until(list, b), 0, quick)));
/** The film's time in beats, by the clock. */
const now = (s) => (s.starts[s.i] + s.rt) / BEAT;

// ------------------------------------------------------------------ him

/** The beater and the cymbals on his back where the music has them at beat `b` (left alone they keep a tempo of their own). */
function strike(rig, b) {
  const { drum, beater, hat } = rig.band;
  beater.rotation.x = 1.05 * back(OOM, b, 0.22);
  drum.scale.setScalar(1 + 0.09 * ring(OOM, b, 7));
  hat.position.y = 0.535 + 0.09 * back(PAH, b, 0.16);
}

/** Show one part of a figure by itself, or all of it. */
function only(a, part) {
  const r = a.rig;
  for (const k of ['head', 'tail', 'armL', 'armR', 'legL', 'legR']) r[k].visible = !part || part === k;
  r.band.drum.visible = !part || part === 'drum';
  r.body.children[0].visible = r.chest.children[0].visible = !part;
}

/** The hero as he is at the top of a shot: all of him, on his feet, his hands his own. */
function enter(s, x, z, yaw, y) {
  const h = s.hero;
  only(h);
  h.pm.group.rotation.set(0, 0, 0);
  h.plant = true;
  return h.hand('L', null).hand('R', null).look().place(x, z, yaw, y);
}

/** One pose on the way to another. */
const blend = (p, q, k) => Object.fromEntries(Object.keys({ ...p, ...q }).map((j) => [j, lerp(p[j] || 0, q[j] || 0, k)]));

/**
 * A dance: `list` is a pose for each beat, got into just as its beat falls, and `f` how many beats
 * it has been going. The knees give a little on every beat.
 */
function steps(list, f, quick = 0.5) {
  const n = Math.max(0, Math.floor(f + 1e-6));
  const dip = 0.4 * arc(span(f - n, 0, 0.5));
  const j = blend(list[n % list.length], list[(n + 1) % list.length], ease.in(span(f - n, 1 - quick, 1)));
  for (const x of ['L', 'R']) {
    j['leg' + x] = (j['leg' + x] || 0) + dip * 0.5;
    j['knee' + x] = (j['knee' + x] || 0) + dip;
  }
  return j;
}

const STAR = { legL: 1.5, kneeL: 1.8, legR: 0, kneeR: 0.05, armR: 2.1, sprR: 0.8, elbR: 0, armL: 0.4, sprL: 1.2, elbL: 0.7, lean: -0.12, roll: 0.08 };
const STOMP = { legL: 0.3, kneeL: 0.6, legR: 0.3, kneeR: 0.6, splay: 0.3, armR: 0.8, sprR: 0.7, elbR: 0.6, armL: 0.8, sprL: 0.7, elbL: 0.9, lean: 0.22, head: 0.1 };
const LEFT = { legL: 0.25, kneeL: 0.55, legR: 0.45, kneeR: 0.05, splay: 0.2, armR: 0.5, sprR: 1.3, elbR: 0.3, armL: 2.2, sprL: 0.5, elbL: 1.2, roll: -0.16, twist: 0.2 };
const RIGHT = { legR: 0.25, kneeR: 0.55, legL: 0.45, kneeL: 0.05, splay: 0.2, armL: 0.5, sprL: 1.3, elbL: 0.3, armR: 2.2, sprR: 0.5, elbR: 0.8, roll: 0.16, twist: -0.2 };
const MARCH = [
  { legL: 1.4, kneeL: 1.6, legR: 0, armR: 2.1, sprR: 0.6, elbR: 0.1, armL: -0.5, sprL: 0.3, elbL: 0.6, lean: -0.14 },
  { legR: 1.4, kneeR: 1.6, legL: 0, armR: 0.9, sprR: 0.6, elbR: 1.0, armL: 1.1, sprL: 0.3, elbL: 0.9, lean: -0.14 },
];
const HOPS = [
  { legL: -0.3, kneeL: 0.5, legR: 1.1, kneeR: 1.3, armL: 0.9, sprL: 0.6, elbL: 0.8, armR: -0.4, sprR: 0.6, elbR: 0.6, lean: 0.1 },
  { legL: 1.1, kneeL: 1.3, legR: -0.3, kneeR: 0.5, armL: -0.6, sprL: 0.6, elbL: 0.8, armR: 1.4, sprR: 0.6, elbR: 0.6, lean: 0.1 },
];
const REACH = { legL: 0.3, kneeL: 0.4, legR: 0.1, kneeR: 0.4, armR: 2.6, sprR: 0.5, elbR: 0.3, armL: 2.4, sprL: 0.5, elbL: 0.6 };
const TUCK = { legL: 1.5, kneeL: 2, legR: 1.5, kneeR: 2, armR: 1.2, sprR: 0.5, elbR: 0.3, armL: 1, sprL: 0.5, elbL: 0.6 };
const WIND = { legL: 1.5, kneeL: 1.5, legR: -0.1, kneeR: 0.2, armR: 1.7, sprR: 0.75, elbR: 0, armL: 1.5, sprL: 0.35, elbL: 0.1, head: 0.15 };
const TADA = { legL: 0.3, kneeL: 0.6, legR: 0.3, kneeR: 0.6, splay: 0.35, armR: 1.6, sprR: 1.5, elbR: 0, armL: 1.6, sprL: 1.5, elbL: 0, lean: -0.1, head: -0.9 };
const STRUT = { legL: 1.65, kneeL: 0.9, legR: -0.25, kneeR: 0.1, armR: 2.55, sprR: 0.55, elbR: 0, armL: 1.3, sprL: 0.2, elbL: 0.2, lean: -0.32, head: 0.1 };

// ------------------------------------------------------------------ the horde, in time

/** A creature that comes down on the beat: `f` is how far it is from one landing (0) to the next (1), `high` how high it goes. */
function bop(m, f, high) {
  const land = Math.exp(-f * 8);
  m.y = hop(span(f, 0.4, 1), high);
  m.sy = 1 - 0.26 * land + 0.1 * arc(span(f, 0.4, 1));
  m.sx = m.sz = 1 + 0.15 * land;
}

/** On its feet, still, and its own shape again: a creature at the top of a shot. */
const stand = (m) => Object.assign(m, { air: false, visible: true, walk: 0, y: 0, yaw: 0, pitch: 0, roll: 0, sx: 1, sy: 1, sz: 1 });

/** The tune it has in its head: a note that hops over it on the beat. */
function earworm(s, m, b, size) {
  const sway = 0.25 * Math.sin(b * PI + m.x);
  s.batch.add('note', m.x + sway, m.y + m.h * m.scale * m.sy + 0.5 + 0.35 * arc(b % 1), m.z, size, size, size, 0, 0, sway, BRASS);
}

// the giant dances with its arms and legs (actor.js: Boss; - lifts them forward), held `out` to the side
const LOOM = { armL: -2.8, armR: -2.8, outL: 0.2, outR: 0.2, lean: -0.22 };
const BOB = { armL: -0.7, armR: -0.7, outL: 0.5, outR: 0.5, lean: 0.24 };
const JIGL = { armL: -2.6, outL: 0.35, armR: -0.5, outR: 0.7, legL: -0.75, twist: 0.3, roll: -0.09, lean: 0.05 };
const JIGR = { armR: -2.6, outR: 0.35, armL: -0.5, outL: 0.7, legR: -0.75, twist: -0.3, roll: 0.09, lean: 0.05 };
function jig(g, p) {
  for (const k of ['armL', 'armR', 'legL', 'legR', 'lean', 'twist', 'roll']) g[k] = p[k] || 0;
  g.rig.armL.rotation.z = p.outL || 0;
  g.rig.armR.rotation.z = -(p.outR || 0);
}

// ------------------------------------------------------------------ things drawn flat

/** A quaver, `size` high, with an ink line round it. */
function quaver(L, x, y, size, color, rot) {
  if (size < 0.2) return;
  L.at(x, y, { rot, scale: size / 10 }, () => {
    for (const [c, o] of [[INK, { line: INK, lineW: 1 }], [color, {}]]) {
      L.at(-1.7, -3.6, { rot: 0.4, sx: 2.5, sy: 1.8 }, () => L.circle(0, 0, 1, c, { ...o, lineW: 0.5 }));
      L.rect(-0.1, -3.4, 0.9, 8.4, c, o);
      L.poly([0.8, 5, 3.6, 2.6, 3.4, 0, 2.4, 1.6, 0.8, 2.4], c, o);
    }
  });
}

/** The number of beat `i` of the count, standing at the foot of the picture. */
const numeral = (L, i, x, pop) => L.at(x, -38, { scale: pop }, () => L.text(String(i + 1), 0, 0, 14, CREAM, { align: 'center', line: INK, lineW: 1.3 }));

/** Rings of sound on a sky-blue panel, out from (x, y) for each of `list`. */
function rings(L, x, y, list, b, r0, r1, life) {
  for (const hit of list) {
    const k = span(b - hit, 0, life);
    if (k <= 0 || k >= 1) continue;
    const r = lerp(r0, r1, ease.out(k));
    L.ring(x, y, r + 9 * (1 - k), r, mix(SKY, 0xffffff, 0.55 * (1 - k)));
  }
}

/** Strokes round (x, y), from angle `a0` to `a1`: `long` units long as `k` leaves 0, gone when it gets to 1. */
function sparks(L, x, y, r, a0, a1, k, long, color) {
  const l = long * (1 - k);
  for (let a = a0; a < a1 && k < 1; a += 0.35) L.stroke(x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a) * (r + l), y + Math.sin(a) * (r + l), l * 0.22, color, { w1: 0.3 });
}

/** A sunburst behind everything, that moves round a notch a beat. */
function burst(L, y, b) {
  L.fill(SKY);
  const turn = (Math.floor(b + 1e-6) + ease.back(span(b % 1, 0, 0.35))) * (PI / 12);
  for (let i = 0; i < 12; i++) {
    const [p, q] = [-PI / 24, PI / 24].map((d) => (i / 12) * TAU + turn + d);
    L.poly([0, y, Math.cos(p) * 260, y + Math.sin(p) * 260, Math.cos(q) * 260, y + Math.sin(q) * 260], PALE, { fan: true });
  }
}

// ------------------------------------------------------------------ the panels

const IN = [0, 2, 3, 4]; // the beat each one comes in on
const PANELS = [SKY, RED, BRASS, SKY];
const FAR = 6; // how far off the lens is, how long it is, and how high up (nothing else is up there)
const FOV = 19;
const HIGH = 60;
/** Metres to one unit of the screen, where the instruments are. */
const unit = (s) => (2 * FAR * Math.tan((FOV * PI) / 360) * clamp(75 / s.ink.w, 1, 1.7)) / 100;

/** The edges of the panels at beat `b`: five numbers from left to right, -1 to 1 across the screen. A newcomer arrives on its beat. */
function edges(b) {
  let e = [-1, 1, 1, 1, 1];
  for (let n = 1; n < 4; n++) {
    const d = b - IN[n];
    const k = ease.in(span(d, -0.2, 0)) + (d > 0 ? 0.09 * Math.exp(-8 * d) * Math.sin(d * 16) : 0);
    e = e.map((x, i) => lerp(x, Math.min(1, -1 + (2 * i) / (n + 1)), k));
  }
  return e;
}

/** Put a thing so that `part` of it is at (x, y) on the screen, `k` units to the metre, turned `yaw` and tipped `tip` toward the lens. */
function pin(s, g, part, x, y, k, yaw, tip = 0) {
  const u = unit(s);
  g.scale.setScalar(k * u);
  g.rotation.set(tip, yaw, 0);
  g.position.set(0, 0, 0);
  part.updateWorldMatrix(true, false);
  const m = part.matrixWorld.elements;
  g.position.set(x * u - m[12], HIGH + y * u - m[13], -m[14]);
}

/** How far his heel is off the ground at beat `b` (0..1): it lifts just before each stamp. */
function heel(b) {
  const k = 1 - until(FEET, b) / Math.min(0.45, until(FEET, b) + since(FEET, b));
  return k < 0 ? 0 : ease.out(span(k, 0, 0.5)) * (1 - ease.in3(span(k, 0.6, 1)));
}

// his cymbals and his horn by themselves, as they are on the model (playermodel.js): the pair on their
// post, the lower and then the upper, and the horn with its mouth at the origin, dark all the way down
const METAL = 0xe8b83c;
const cymbal = (post) => [
  P(GEO.cyl12, METAL, 0, 0, 0, 0.3, 0.014, 0.3, { glow: 0.35 }),
  P(GEO.cone8, METAL, 0, post ? -0.02 : 0.02, 0, 0.1, 0.03, 0.1, { glow: 0.35 }, post ? PI : 0),
  post ? P(GEO.cyl6, 0xc9d1da, 0, -0.27, 0, 0.032, 0.56, 0.032) : P(GEO.ico, 0xc9d1da, 0, 0.045, 0, 0.035, 0.035, 0.035),
];
const horn = () => [
  P(GEO.cone8, METAL, 0, 0, 0, 0.3, 0.24, 0.3, { glow: 0.3, shade: [0.85, 1.15] }, -PI / 2),
  ...[[0.25, 0xb87a1e], [0.19, 0x7a4a12], [0.11, 0x2c1a0c]].map(([d, col], i) => P(GEO.cyl12, col, 0, 0, 0.121 + i * 0.003, d, 0.008, d, null, PI / 2)),
  P(GEO.cyl6, METAL, 0, 0, -0.14, 0.055, 0.14, 0.055, { glow: 0.25 }, PI / 2),
  P(GEO.cyl6, METAL, 0, -0.4, -0.2, 0.05, 0.8, 0.05, { glow: 0.25 }, 0.1),
];

// ------------------------------------------------------------------ where everybody stands

// those who came to eat him: who, how far to either side, how far back, how big
const CROWD = [['grub', 1.8, 0.2, 1], ['bloat', 3.2, -1.1, 1.05], ['skitter', 2.7, 1.1, 1.1], ['spitter', 4.6, -0.3, 1.1], ['brute', 5.6, -2.8, 1], ['grub', 4.4, 1.6, 1.1], ['shade', 2.3, -2.6, 1.1], ['bloat', 6.6, 0.2, 1]];

// the drill: ranks of eight, the small ones in front, and the figure they make: a pair of quavers
const RANKS = [['grub', 8], ['skitter', 8], ['bloat', 8], ['spitter', 8], ['brute', 4]];
const FILES = WAVE.length;
const HEADS = [[-3.3, 3.3], [3.3, 2.7]];
const NOTE = [
  ...HEADS.flatMap(([x, z]) => [[x - 0.8, z + 0.25], [x + 0.8, z - 0.25]]),
  ...every(0, 5).flatMap((i) => HEADS.map(([x, z]) => [x + Math.cos((i / 5) * TAU + 0.2) * 2.05, z + Math.sin((i / 5) * TAU + 0.2) * 1.5 - Math.cos((i / 5) * TAU + 0.2) * 0.6])),
  ...every(0, 5).flatMap((i) => HEADS.map(([x, z]) => [x + 1.95, z - 1.9 - i * 1.25])),
  ...every(0, 6).flatMap((i) => [-4.9, -6.15].map((z) => [-1.35 + i * 1.32, z - i * 0.12])),
];

// the keys: who, where, how high its head is, how big; and the giant's hands after them
const KEYS = [['grub', -4.6, 1.05, 1.05], ['bloat', -2.8, 1.62, 1.05], ['spitter', -1.0, 2.1, 1.1], ['brute', 1.1, 2.75, 1.05]];
const HANDS = [3.5, 3.55];
/** Where his feet are `f` beats after he sets out: [x, y]. */
function climb(f) {
  if (f >= 2) {
    const k = span(f, 2.55, 4.2);
    return [HANDS[0] + 2.4 * k, HANDS[1] + 7.5 * ease.out(k)];
  }
  const n = Math.floor(f * 2 + 1e-6);
  const g = span(f * 2 - n, 0.25, 1);
  const at = (i) => (i < 4 ? KEYS[i].slice(1, 3) : HANDS);
  return [lerp(at(n)[0], at(n + 1)[0], g), lerp(at(n)[1], at(n + 1)[1], g) + hop(g, 0.45)];
}

// the horde on the big drum, like rice: rings of so many, so far out
const RICE = [['grub', 8, 3.4], ['skitter', 12, 5.2], ['bloat', 14, 7.0], ['spitter', 20, 8.9]];
const FROM = 1.5; // a blow goes out over the skin from a ring this wide, at so many metres a beat
const SPEED = 12;
/** The rings a blow makes: `age(i)` is how many beats old the `i`th is. */
const spread = (s, age) => s.waves.forEach((w, i) => w.scale.setScalar(age(i) > 0 && age(i) < 0.74 ? FROM + age(i) * SPEED : 0.001));

// and the ones that land behind him afterwards: where, and on which beat
const FALL = [['grub', 1.75, -1.5, THUDS[0]], ['spitter', -1.35, -2.2, THUDS[0]], ['bloat', -2.4, -2.6, THUDS[1]], ['skitter', 2.6, -3, THUDS[1]], ['bloat', 3.9, -4.5, THUDS[1]]];

export default {
  id: 'ruckus',
  name: 'RUCKUS',
  line: 'RAISES THE ROOF!',
  bpm: BPM,
  set: {
    floor: { color: 0x1c86c8 },
    look: mood(SPLASH, { terrain: { dirt: 0xffffff }, sun: { dir: sunAt(48, 0.5) } }),
  },

  build(s) {
    s.leg = s.actor('ruckus', s.hero.pm.skin); // a second one of him, for the heel in its own panel
    for (const a of [s.hero, s.leg]) Object.assign(a, { auto: false, state: 'RUN' }).outline();
    s.hero.onPose = s.star.onPose = (rig) => strike(rig, now(s));
    s.hats = [s.prop(cymbal(true)), s.prop(cymbal(false))];
    s.horn = s.prop(horn());

    s.giant = s.boss('mossback', { scale: 0.8, rate: 400 });
    s.crowd = CROWD.flatMap(([type, x, z, scale]) => [1, -1].map((side) => Object.assign(s.mob(type, { scale }), { home: [x * side, z] })));
    s.block = RANKS.flatMap(([type, n], r) => every(0, n).map((i) => {
      const c = n === FILES ? i : i * 2 + (i > 1 ? 1 : 0); // four brutes leave the middle to the giant
      return Object.assign(s.mob(type), { r, c, stray: [(s.rnd() - 0.5) * 8, (s.rnd() - 0.5) * 9, (s.rnd() - 0.5) * 5], late: s.rnd() });
    }));
    // the heads of the notes are the big round ones; then the stems and the beam
    ['brute', 'bloat', 'grub', 'spitter', 'skitter'].flatMap((type) => s.block.filter((m) => m.type === type)).forEach((m, i) => (m.spot = NOTE[i]));
    s.keys = KEYS.map(([type, x, , scale]) => s.mob(type, { x, z: 0, scale }));
    s.fall = FALL.map(([type, ...where]) => [s.mob(type), ...where]);
    s.rice = RICE.flatMap(([type, n, r], k) => every(0, n).map((i) => Object.assign(s.mob(type), { r, a: ((i + (k % 2) / 2) / n) * TAU })));
    // where each of them hangs in the air after the crash, round the way down to him, and how it tumbles
    s.rice.forEach((m, i) => {
      const y = lerp(5, 21, (i * 0.618) % 1);
      const r = (lerp(28 + 1.8 * y, 104, Math.sqrt((i * 0.4142) % 1)) * (25 - y)) / 118; // off the middle, seen from 25 m up: the near ones more
      m.hang = { x: Math.cos(i * 2.4) * r, y, z: Math.sin(i * 2.4) * r * 0.7, spin: [9, 6, 9].map((v) => (s.rnd() - 0.5) * v) };
    });

    // the big drum: its brass rim, its skin, the ring and the patch painted on it, and the rings of sound that cross it
    s.skin = [[BRASS, 11.4], [CREAM, 10.4], [RED, 7.9], [CREAM, 6.4], [RED, 2.3]].map(([color, r], i) => s.prop(studioFloor({ color, r }), { at: [0, 0.01 * (i + 1), 0] }));
    s.waves = every(0, 5).map((i) => {
      const disc = studioFloor({ color: SKY, r: 1 });
      disc.geometry = new THREE.RingGeometry(0.93, 1, 64).rotateX(-PI / 2);
      return s.prop(disc, { at: [0, 0.07 + i * 0.004, 0] });
    });
    const bar = (x, y, rot) => P(GEO.box, 0xf4f8ff, x, y, 0, 0.36, 0.03, 0.03, { glow: 0.5 }, 0, 0, rot);
    s.tri = s.prop([bar(0, -0.1, 0), bar(0.085, 0.046, -PI / 3), bar(-0.085, 0.046, PI / 3), P(GEO.box, RED, 0, 0.27, 0, 0.012, 0.16, 0.012)]);
    s.cup = s.prop([P(GEO.cyl12, 0xc9d1da, 0, 0, 0, 0.17, 0.19, 0.17, { shade: [0.75, 1.1] }), P(GEO.cyl12, 0x2c1a0c, 0, 0.096, 0, 0.14, 0.004, 0.14), P(GEO.cyl12, RED, 0, -0.01, 0, 0.176, 0.05, 0.176)]);
    s.coin = s.prop([P(GEO.cyl12, BRASS, 0, 0, 0, 0.15, 0.025, 0.15, { glow: 0.4 })]);
  },

  shots: [
    // ---- one, two, three, four: a panel each for the drum, the cymbals, a heel and the horn
    {
      beats: 6,
      start(s) {
        s.scenery(false).sunFrom(36, 0.05).only(s.hero, s.leg, s.hats, s.horn);
        only(s.hero, 'drum');
        only(s.leg, 'legR');
        for (const a of [s.hero, s.leg]) {
          a.plant = false;
          a.place(0, 0, 0, HIGH).pose({}, 1, 200).settle(0.2);
        }
      },
      play(s) {
        const up = heel(now(s));
        s.leg.pose({ legR: 0.8 * up, kneeR: 1.1 * up }, 1, 200);
        s.cam.set([0, HIGH, FAR], [0, HIGH, 0], FOV);
      },
      after(s) {
        const b = now(s);
        const L = s.back;
        const e = edges(b).map((x) => x * L.w);
        const mid = (i) => (e[i] + e[i + 1]) / 2;
        const wide = (i) => e[i + 1] - e[i];
        const drumY = 4 + 10 * ease.io(span(b, 2.8, 3)); // clear of the "1", once it is small

        // each of them in the middle of its panel
        const size = (i, most) => Math.min(wide(i) * 0.84, most);
        pin(s, s.hero.pm.group, s.hero.rig.band.drum, mid(0), drumY, size(0, 72) / 0.66, PI - 0.5);
        pin(s, s.leg.pm.group, s.leg.pm.group, wide(2) ? mid(2) + 2 : 400, -34, 118, 0.85, 0.16);
        const gap = 2 + 14 * back(PAH, b, 0.16);
        s.hats.forEach((p, i) => pin(s, p, p, mid(1), i ? 4 + gap : 4 - gap * 0.4, size(1, 52) / 0.3, 0.3, 0.3));
        pin(s, s.horn, s.horn, mid(3), 8, (size(3, 50) / 0.3) * (1 + 0.22 * ring(TOOT, b, 5)), -0.45, 0.05);

        // what is heard goes out in flat shapes behind what makes it; the last panel is at the back,
        // and the others cover what strays out of it
        const lit = (i) => ring([FILL[i]], b, 5);
        const panel = (i, y1, color) => L.poly([e[i] - 5, -52, e[i] + (y1 / 52) * 5, y1, e[i + 1] + (y1 / 52) * 5, y1, e[i + 1] - 5, -52], mix(color, CREAM, 0.5 * lit(i)), { fan: true });
        L.fill(mix(PANELS[3], CREAM, 0.5 * lit(3)));
        rings(L, mid(3), 8, TOOT, b, 18, 60, 0.9);
        panel(0, 52, PANELS[0]);
        rings(L, mid(0), drumY, OOM, b, 28, 105, 1.1);
        panel(1, 52, PANELS[1]);
        const clap = span(since(PAH, b), 0, 0.5);
        for (const a of [0.75, 0.75 + PI]) sparks(L, mid(1), 7, wide(1) * lerp(0.4, 0.62, ease.out(clap)), a, a + 1.7, clap, 14, BRASS);
        panel(2, 52, PANELS[2]);
        panel(2, -24, 0xf08a1c); // something to stamp on
        const stamp = span(since(FEET, b), 0, 0.5);
        const r = lerp(14, wide(2) * 0.46, ease.out(stamp));
        if (stamp < 1) L.at(mid(2) - 2, -33, { sy: 0.3 }, () => L.ring(0, 0, r, r - 5 * (1 - stamp), CREAM));
        for (let i = 1; i < 4; i++) if (e[i] < L.w - 0.1) L.stroke(e[i] - 5, -52, e[i] + 5, 52, 1.8, CREAM);
        IN.forEach((x, i) => b >= x && numeral(s.ink, i, e[i] + 6.5, 1 + 0.5 * Math.exp(-7 * (b - x)) + 0.8 * lit(i)));
        for (const x of TOOT) {
          const k = span(b - x, 0, 1.2);
          if (k > 0 && k < 1) quaver(s.ink, mid(3) - 2 - 9 * Math.sin(k * 5), 8 + 44 * ease.out(k), 11 * ease.back(span(k, 0, 0.3)), CREAM, 0.3 * Math.sin(k * 9));
        }
      },
    },

    // ---- all of them, it turns out, are him; and what was about to eat him finds that its feet are not its own
    {
      beats: 4,
      start(s) {
        s.scenery(true).sky(false).sunFrom(34, 0.55).only(s.hero, s.crowd, s.giant);
        enter(s, 0, 0, 0).pose(STAR, 1, 200).settle(0.2);
        s.crowd.forEach(stand);
        Object.assign(s.giant, { x: 0, y: 0, z: -3.4, yaw: 0, pitch: 0 });
      },
      // leaves, shaken out of the tree on the giant's shoulder
      cues: [1, 2, 3].map((n) => [n * BEAT, (s) => s.fx.burst(s.giant.x + 1.5, 5.6, s.giant.z, 0x7fd03c, 8, 3, 1.1, 5, 1, 0.4)]),
      play(s) {
        const b = now(s);
        const f = b - 6;
        const h = s.hero;
        const side = key(f, [[1.5, 0], [2, 1, 'in'], [2.5, 1], [3, -1, 'in']]);
        h.pose(steps([STAR, STOMP, LEFT, RIGHT], f), 1, 200);
        h.pos.x = side * 0.35;
        h.look(side * 0.2, -0.05);
        // it looms, and they pounce; and all of them come down on the beat
        const g = s.giant;
        jig(g, f < 1 ? steps([LOOM, BOB], f, 0.45) : steps([BOB, JIGL, JIGR, JIGL], f - 1));
        g.x = side * 0.45;
        g.lean += 0.14 * Math.exp(-(f % 1) * 7);
        const leap = span(f, 0.15, 1);
        for (const m of s.crowd) {
          const [x, z] = m.home;
          m.phase = PI * b + PI / 2;
          if (f < 1) {
            Object.assign(m, { x: x * lerp(2.1, 1, ease.out(leap)), y: hop(leap, 1.5), z, pitch: lerp(-0.5, 0.45, leap) }).face(0, 0);
            continue;
          }
          m.x = x + side * 0.35;
          m.pitch = 0.45 * Math.exp(-(f - 1) * 9);
          m.yaw = lerp(Math.atan2(-x, -z), 0, ease.out(span(f, 1.4, 2)));
          m.roll = -side * 0.16;
          bop(m, f % 1, 0.35);
          earworm(s, m, b, 0.9 * ease.back(span(f, 1, 1.25)));
        }
        burst(s.back, 6, b);
        const out = ease.io(span(f, 0, 0.9));
        s.cam.set([0, lerp(1.2, 1.0, out), lerp(4.6, 9.4, out) - 0.8 * span(f, 1, 4)], [0, lerp(1.25, 2.05, out), 0], 32 * (1 - 0.02 * Math.exp(-(f % 1) * 8)));
        // the panels fly apart
        const open = ease.in(span(f, 0, 0.35));
        const w = s.ink.w;
        for (let i = 0; i < 4 && open < 1; i++) {
          const x = -w + (i * w) / 2 + (i < 2 ? -1 : 1) * open * w * 1.15;
          s.ink.poly([x - 5, -52, x + 5, 52, x + w / 2 + 5, 52, x + w / 2 - 5, -52], PANELS[i], { fan: true, line: CREAM, lineW: 0.8 });
        }
      },
    },

    // ---- from above: they fall in, they spell it out, and down the lens comes to the man in front
    {
      beats: 6,
      start(s) {
        s.scenery(true).sky(false).sunFrom(44, 0.5).only(s.hero, s.block, s.giant);
        enter(s, 0, 6.5, 0);
        s.block.forEach(stand);
        Object.assign(s.giant, { x: 0, y: 0, z: -7.4, yaw: 0, pitch: 0 });
      },
      play(s) {
        const b = now(s);
        const f = b - 10;
        s.hero.pose(steps(MARCH, f), 1, 200);
        jig(s.giant, steps([JIGL, JIGR], f));
        // a mob; ranks; two quavers, hopping; a turn in unison; ranks again; each on its beat
        const fall = ease.back(span(f, 0.5, 1));
        const spell = ease.io3(span(f, 1.55, 2)) - ease.io3(span(f, 3.5, 4));
        s.giant.z = -7.4 - 4 * spell;
        for (const m of s.block) {
          m.x = lerp((m.c - (FILES - 1) / 2) * 1.75 + m.stray[0] * (1 - fall), m.spot[0], spell);
          m.z = lerp(3.4 - m.r * 1.9 + (m.stray[1] - 1) * (1 - fall), m.spot[1] + 0.3 - 0.5 * arc(span(f % 1, 0.4, 1)), spell);
          m.yaw = m.stray[2] * (1 - fall) + TAU * ease.io(span(f, 2.6, 3));
          m.phase = PI * b + PI / 2;
          if (f < 4) {
            bop(m, f < 0.55 ? (f + m.late) % 1 : f % 1, 0.4);
            continue;
          }
          // the wave: a file to a sixteenth
          const k = f - 4 - m.c * 0.25;
          m.y = hop(span(k, 0, 0.6), 1.5);
          m.sy = 1 + 0.15 * arc(span(k, 0, 0.6)) - (k > 0.6 ? 0.25 * Math.exp(-(k - 0.6) * 8) : 0);
        }
        const down = ease.io(span(f, 2.9, 4.6));
        s.cam.set([0, lerp(21, 2.3, down), lerp(9, 13.2, down) - 0.3 * span(f, 4, 6)], [0, lerp(0, 1.9, down), lerp(0.2, 2, down)], 42);
        burst(s.back, 20, b);
      },
    },

    // ---- up the keyboard, written down as he goes; and the giant gives him a leg up
    {
      beats: 4,
      start(s) {
        s.scenery(false).sunFrom(38, -0.55).only(s.hero, s.keys, s.giant);
        s.keys.forEach(stand);
        enter(s, KEYS[0][1], 0, PI / 2, 1).plant = false;
        Object.assign(s.giant, { x: 5.75, y: 0, z: 0, yaw: -PI / 2, pitch: 0 });
      },
      play(s) {
        const b = now(s);
        const f = b - 16;
        const h = s.hero;
        const n = Math.min(4, Math.floor(f * 2 + 1e-6)); // which of them he is on, or has just left
        const dip = (i) => (f < i * 0.5 ? 0 : 0.42 * Math.exp(-(f - i * 0.5) * 5) * Math.cos((f - i * 0.5) * 9));
        s.keys.forEach((m, i) => {
          m.phase = PI * b;
          m.sy = 1 - dip(i);
          m.sx = m.sz = 1 + dip(i) * 0.5;
        });
        // the giant's hands give under him, and throw
        const sink = ease.out(span(f, 2, 2.25)) - ease.in(span(f, 2.3, 2.55));
        const heave = ease.in(span(f, 2.3, 2.6));
        const arm = -1.28 + 0.22 * sink - 1.3 * heave;
        jig(s.giant, { armL: arm, armR: arm, outL: -0.62, outR: -0.62, lean: 0.1 + 0.15 * sink - 0.35 * heave });
        const [x, y] = climb(f);
        h.pos.set(x, y - (n < 4 ? KEYS[n][2] * dip(n) * (1 - span(f * 2 - n, 0.2, 0.5)) : 0.6 * sink), 0);
        h.flip = TAU * 2 * ease.io(span(f, 2.6, 3.9));
        h.pose(n < 4 ? HOPS[n % 2] : f < 2.5 ? STOMP : blend(REACH, TUCK, arc(span(f, 2.6, 3.9))), 1, 40);

        // the lens goes along with him, and then up
        const on = ease.io(span(f, 0.2, 2.1));
        const fly = ease.io(span(f, 2.25, 2.85));
        const cx = lerp(lerp(-2.4, 2.7, on), x + 0.2, fly);
        const cy = lerp(lerp(2.2, 3.3, on), y + 0.9, fly);
        const d = lerp(lerp(9.8, 13.6, on), 9.2, fly);
        s.cam.set([cx, cy, d], [cx, cy, 0], 27);
        // the page behind: staves all the way up it, and a note wherever he has set foot
        const L = s.back;
        const k = 50 / ((d + 1.5) * Math.tan((27 * PI) / 360) * clamp(75 / L.w, 1, 1.7));
        L.fill(BRASS);
        for (let i = 0; i < 15; i++) L.rect(-L.w - 1, (1.9 + Math.floor(i / 5) * 4.6 + (i % 5) * 0.62 - cy) * k, L.w * 2 + 2, 0.55, 0xd98a12);
        L.rect(-L.w - 1, -100, L.w * 2 + 2, 100 + (0.45 - cy) * k, 0x2a9fe0);
        for (const at of SCALE) {
          const [u, v] = climb(at - 16);
          if (b >= at) quaver(L, (u - cx) * k, (v + 1.1 - cy) * k, 15 * ease.back(span(b - at, 0, 0.3)), INK, 0.12);
        }
      },
    },

    // ---- the solo, on the biggest drum there is
    {
      beats: 3,
      start(s) {
        s.scenery(true).sky(false).sunFrom(38, 0.5).only(s.hero, s.rice, s.skin, s.waves, s.giant);
        enter(s, 0, 0, 0).pose(STOMP, 1, 200).settle(0.2);
        for (const m of s.rice) Object.assign(stand(m), { x: Math.sin(m.a) * m.r, z: Math.cos(m.a) * m.r, yaw: m.a + PI });
        Object.assign(s.giant, { x: 0, y: 0, z: -12.5, yaw: 0, pitch: 0 });
        s.cam.shake(0.45);
      },
      play(s) {
        const b = now(s);
        const n = SOLO.filter((x) => x <= b + 0.02).length;
        s.hero.pose([STAR, STOMP, LEFT, RIGHT][n % 4], 1, 50);
        s.hero.twirl = TAU * 3 * ease.in3(span(b, 21.5, 23));
        jig(s.giant, steps([JIGL, JIGR], b - 20));
        // the lens goes up from among them until the drum is all there is
        const up = ease.io(span(b, 20.7, 22.7));
        s.cam.set([1.1 * (1 - up), lerp(0.9, 25, up * up), lerp(3.1, 0.01, up)], [0, lerp(1.15, 0, up), 0], lerp(50, 46, up));
        burst(s.back, 6, b);
        // every hit goes out across the skin, and they jump as it passes under them
        spread(s, (i) => b - SOLO[n - 1 - i]);
        for (const m of s.rice) {
          m.phase = PI * b;
          m.y = Math.max(...SOLO.map((x) => hop(span(b - x - (m.r - FROM) / SPEED, 0, 0.6), 1)));
        }
      },
    },

    // ---- a breath; and one, two, three, four
    {
      beats: 1,
      start(s) {
        s.scenery(false).sunFrom(30, 0.5).only(s.hero);
        enter(s, 0, 0, 0.75).pose(WIND, 1, 200).settle(0.2);
      },
      play(s) {
        const b = now(s);
        // each click winds him a notch further back
        const w = COUNT.filter((x) => x <= b + 1e-6).length + ease.back(span(since(COUNT, b), 0, 0.2)) - 1;
        s.hero.pose({ ...WIND, lean: -0.05 - 0.1 * w, armR: 1.7 + 0.27 * w, twist: -0.1 * w }, 1, 90);
        s.back.fill(RED);
        s.cam.set([0, 0.75, 3.75 - 0.12 * w], [-0.05, 1.2, 0], 42);
        COUNT.forEach((x, i) => b >= x && numeral(s.ink, i, -s.ink.w + (i * s.ink.w) / 2 + 9, 1.3 + 0.8 * Math.exp(-7 * (b - x))));
      },
    },

    // ---- and up they all go
    {
      beats: 2,
      start(s) {
        s.scenery(true).sky(false).sunFrom(50, 0.7).only(s.hero, s.rice, s.skin, s.waves, s.giant);
        enter(s, 0, 0, 0).pose(TADA, 1, 200).settle(0.2);
        s.rice.forEach(stand);
        s.impact(0.13);
        s.cam.shake(1);
      },
      play(s) {
        const u = Math.max(0, s.rt - 0.13); // seconds since the blow let go
        const k = ease.out3(span(u, 0, 0.42));
        const t = k * 0.8 + u * 0.3;
        for (const m of s.rice) {
          const { x, y, z, spin } = m.hang;
          m.x = lerp(Math.sin(m.a) * m.r, x, k);
          m.y = y * k + 0.4 * u;
          m.z = lerp(Math.cos(m.a) * m.r, z, k);
          [m.pitch, m.yaw, m.roll] = [spin[0] * t, m.a + PI + spin[1] * t, spin[2] * t];
        }
        jig(s.giant, { armL: -2.6 * k, armR: -2.2 * k, outL: 0.7 * k, outR: 0.8 * k, legL: -0.7 * k, legR: 0.5 * k, roll: 0.5 * t });
        Object.assign(s.giant, { x: -5.6 * k, y: 11 * k + 0.4 * u, z: lerp(-12.5, -0.5, k), pitch: -1.2 * t, yaw: 0.6 * t });
        spread(s, (i) => now(s) - CRASH - i * 0.12);
        // in the quiet the lens comes down through them, to the one man still on the ground
        s.cam.set([0, lerp(25, 5.5, ease.io(span(u, 0.36, 0.82))), 0.01], [0, 0, 0], 46);
        s.back.fill(SKY);
      },
    },

    // ---- one more instrument; and down they all come
    {
      beats: 2,
      start(s) {
        s.scenery(true).sky(false).sunFrom(30, 0.5).only(s.hero, s.tri, s.skin, s.fall.map(([m]) => m), s.giant);
        s.fall.forEach(([m]) => stand(m));
        jig(s.giant, { armL: -2.4, armR: -2.2, outL: 0.6, outR: 0.7, legL: -0.5, legR: 0.3 });
        enter(s, 0, 0, 0.1).pose({}, 1, 200);
        s.hero.hand('L', [0.34, 0.92, 0.38]).hand('R', [0.02, 0.1, 0.42]).settle(0.3);
      },
      play(s) {
        const b = now(s);
        const h = s.hero;
        // he waits; he taps it, once, from below
        const tap = -0.12 * ease.io(span(b, 26.3, 26.75)) + 0.24 * ease.in3(span(b, 26.85, TING)) - 0.14 * ease.out(span(b, TING, 27.3));
        h.hand('R', [0.05, 0.16 + tap, 0.42], { pole: [-0.9, -0.7, -0.2] });
        h.look(0.35 * ease.io(span(b, 26.35, 26.7)) - 0.35 * ease.io(span(b, 27.1, 27.3)), 0.05);
        const k = span(b - TING, 0, 0.5);
        if (k > 0 && k < 1) {
          sparks(s.ink, 21, 1, 9 + 7 * ease.out(k), -0.5, 1.9, k, 6, CREAM);
          s.ink.text('TING', 36, 14, 5 * ease.back(span(k, 0, 0.3)) * (1 - ease.in(span(k, 0.8, 1))), CREAM, { line: INK, lineW: 0.7, track: 1.5 });
        }
        // and they come down round him, on the beat; the skin throws everyone up a little each time
        const thud = (x) => (b < x ? 0 : hop(span(b, x, x + 0.24), 1));
        for (const [m, x, z, at] of s.fall) {
          const up = Math.max(0, at - b);
          const flat = ease.out(span(b, at, at + 0.1));
          Object.assign(m, { x, z, y: up * 14 + 0.45 * thud(at) + 0.3 * thud(THUDS[2]), yaw: 0.3 * Math.sin(x * 9), pitch: up * 5, roll: up * 3 + (x > 0 ? -1 : 1) * 0.5 * flat, sy: 1 - 0.35 * Math.exp(-9 * (b - at)) * flat });
        }
        Object.assign(s.giant, { x: -1.9, z: -6.2, y: 1 + Math.max(0, THUDS[2] - b) * 16, pitch: -1.35, yaw: -0.2 });
        h.pos.y = 0.05 * thud(THUDS[0]) + 0.05 * thud(THUDS[1]) + 0.1 * thud(THUDS[2]);
        s.back.fill(SKY);
        s.cam.set([0.15, 1.56, 3.95 - 0.1 * (b - 26)], [0.08, 1.48, 0], 30);
      },
      after(s) {
        const u = now(s) - TING;
        s.tri.position.copy(s.hero.point('foreL', [0, -0.31, 0.03])).y -= 0.35;
        s.tri.rotation.z = u < 0 ? 0 : 0.22 * Math.sin(u * 14) * Math.exp(-u * 2.5);
      },
    },
  ],

  // B flat, and it struts. The first six beats are only what is seen to be played. Then he has the tune on
  // his harmonica, with a banjo; the horde, which cannot help it, answers him and then hums along, through
  // kazoos; and a tuba goes round by E flat, G, C and F, and is not home again until the card.
  score(m) {
    m.vol = 0.85; // a lot of them play at once
    const sixteenths = (id, at, notes, vol, gate) => m.seq(id, at, notes, { step: 0.25, vol, gate });
    const tune = (at, notes) => ['harmonica', 'banjo'].forEach((id) => sixteenths(id, at, notes, 1.1));
    const chop = (at, beats, chord) => every(at + 0.5, at + beats).forEach((x) => m.note('banjo', x, chord, 0.2, 0.8).note('banjo', x + 0.25, chord, 0.15, 0.5));

    // him, whenever he is seen to strike something
    for (const x of OOM) m.hit('kick', x, 0.8).hit('thump', x, x < 6 ? 0.7 : 0.2);
    for (const x of PAH) m.hit('ohat', x, x < 6 ? 2.6 : 1.3).hit('hat', x, 1.5);
    for (const x of FEET) m.hit('stomp', x, 0.7, 1.3).hit('snare', x, 0.4).hit('shaker', x, 2.2).note('musicbox', x, 'Bb6+F7', 0.3, 0.12);
    TOOT.forEach((x, i) => m.note('brass', x, ['Bb3', 'D4', 'F4'][i], i < 2 ? 0.4 : 0.22, 1.2).note('tuba', x, ['Bb2', 'D3', 'F3'][i], 0.3, 0.6));
    for (const x of IN.slice(1)) m.hit('whoosh', x - 0.42, 0.4, 1.5);

    // there he is, and there is a low horn for something behind him; but the beat has it by the feet
    m.hit('crash', 6, 0.9).hit('boom', 6, 0.35).note('braam', 6.05, 'Bb1', 0.5, 0.6);
    tune(6, 'D5 - - Bb4 - - F5 - | Ab5 - F5 - . . F5 Gb5 | G5 - - Eb5 - - Bb5 -');
    sixteenths('kazoo', 9, 'D4+Ab4 D4+Ab4 . . | G4 - - Eb4 - - Bb4 - | Db5 - Db5 - E5 - E5 -', 0.6);
    sixteenths('tuba', 6, 'Bb1 - . Bb1 F2 - . . | Bb1 - . F2 Ab2 - D2 - | Eb2 - . Eb2 Bb1 - Eb2 - | E2 - . E2 G2 - E2 - | F2 - . F2 Bb1 - D2 - | G1 - B1 - D2 - F2 -', 0.7);
    ['F4+Bb4+D5', 'F4+Ab4+D5', 'G4+Bb4+Eb5', 'G4+Bb4+Db5', 'F4+Bb4+D5', 'F4+G4+B4'].forEach((chord, i) => chop(6 + i * 2, 2, chord));
    m.drums(6, { snare: 'Xoox ooXo ooxo xoxo', shaker: 'xXxX xXxX xXxX xXxX' }, { vol: 0.65, times: 3 });
    for (const x of every(7, 16)) m.hit('stomp', x, 0.5, 0.9);
    for (const x of every(7, 16, 2)) m.hit('clap', x, 1.8);
    every(7, 8, 0.125).forEach((x, i) => m.hit('pop', x, 0.2, 1 + (i % 3) * 0.2)); // a note over each head
    // the brass, from the parade on: it falls in at 11; two pairs of quavers, for the pair of quavers; a turn; and the wave
    sixteenths('brass', 10, 'Bb3+Eb4+G4 . . Bb3+Eb4+G4 . . Bb3+Eb4+G4 . | G4+Bb4+Db5 . G4+Bb4+Db5 . Bb4+Db5+E5 . Bb4+Db5+E5 . | Bb4+D5+F5 - - - - -', 0.6, 1.4);
    m.hit('snare', 11, 1).hit('crash', 12, 0.4).hit('whoosh', 12.55, 0.5, 1.2);
    for (const x of every(12, 14, 0.5)) m.hit('snare', x, 0.7);
    m.drums(13.5, { snare: 'xoxo', tom: '.x.x' }, { step: 0.125, vol: 0.7 });
    for (const [id, vol] of [['pizz', 0.9], ['flute', 0.7], ['kazoo', 0.35]]) sixteenths(id, 14, WAVE.join(' '), vol);

    // a note to a head; then the giant's hands, and off them, and up the page
    const up = 'B4 D5 F5 G5 Bb5 C6 Eb6 F6 A6 C7'.split(' ');
    SCALE.forEach((x, i) => m.note('pizz', x, up[i], 0.4, 1).note('honky', x, up[i], 0.3, 0.9));
    SCALE.slice(0, 4).forEach((x, i) => m.hit('pop', x, 0.7, 1.3 - i * 0.2));
    m.hit('taiko', 18, 0.7).hit('boom', 18, 0.3).note('timpani', 18, 'C2', 1, 0.5).note('tuba', 18, 'C2', 0.5, 0.7).note('tuba', 19, 'F1', 0.8, 0.7);
    m.hit('whoosh', 18.35, 0.8).seq('whistle', 18.55, 'F4 G4 A4 Bb4 C5 D5 E5 F5 G5 A5 Bb5 C6 D6 E6', { step: 0.1, gate: 1.4, vol: 0.5 });
    for (const x of [19, 19.5]) m.note('brass', x, 'A3+Eb4+F4', 0.3, 0.6);
    every(18.5, 20, 0.125).forEach((x, i) => m.hit('snare', x, 0.1 + i * 0.04));

    // the solo, and the band jumping up a step at a time under it
    SOLO.forEach((x, i) => m.hit('tom', x, 0.7, 0.8 + i * 0.09).hit('snare', x, i % 2 ? 0.7 : 0.3));
    for (const [x, chord, low] of [[20, 'Bb3+D4+Ab4', 'Bb1'], [21, 'B3+Eb4+A4', 'B1'], [22, 'C4+E4+Bb4', 'C2'], [22.5, 'Db4+F4+B4', 'Db2']]) m.note('brass', x, chord, 0.3, 0.9).note('tuba', x, low, 0.35, 0.8);
    m.hit('crash', 20, 0.8).riser(21, 2, 0.5);
    every(21, 23, 0.125).forEach((x, i) => m.hit('snare', x, 0.1 + i * 0.03));

    // four clicks in the silence; the blow, and their humming going away with them; and nothing; and a ting
    for (const x of COUNT) m.hit('rim', x, 1.6).hit('snap', x, 0.8);
    m.hit('impact', CRASH, 0.9).hit('crash', CRASH, 1.1).note('brass', CRASH, 'F3+Eb4+A4', 0.5, 1).note('tuba', CRASH, 'F1', 0.5, 0.8);
    'F4 A4 C5 Eb5 F5 A5 C6 Eb6'.split(' ').forEach((n, i) => m.note('kazoo', 24.3 + i * 0.1, n, 0.13, 0.5 - i * 0.055));
    m.hit('whoosh', 24.3, 0.7, 0.8).hit('whoosh', 24.6, 0.5, 1.3).air(24.6, 2.2, 900, 0.6);
    m.note('bell', TING, 'F6', 1, 0.5).hit('anvil', TING, 0.25, 2.3);
    THUDS.forEach((x, i) => m.hit('tom', x, 0.8, 0.9 - i * 0.15).hit('stomp', x, 0.7, 1 - i * 0.1));
    m.hit('taiko', THUDS[2], 0.9).hit('boom', THUDS[2], 0.4);

    // the card: everybody; a ruff, for the letters; the tune, home; a rest; and a coin
    m.hit('crash', CARD, 0.9).hit('boom', CARD, 0.5).note('brass', CARD, 'Bb3+D4+F4', 1.4, 0.9).note('harmonica', CARD, 'Bb4+D5', 1.4, 0.8).note('tuba', CARD, 'Bb1', 1, 0.8);
    for (let i = 0; i < 6; i++) m.hit('snare', CARD + m.sec(0.32 + i * 0.06), 0.3 + i * 0.08);
    const home = 'D5 - - Bb4 - - F5 - | Ab5 - F5 - . . C5 Db5 | D5 - A4 C5 Bb4';
    tune(30, home);
    sixteenths('brass', 30, home, 0.45);
    m.seq('kazoo', 30, home, { step: 0.25, vol: 0.5, up: -12 });
    sixteenths('tuba', 30, 'Bb1 - . Bb1 D2 - F2 - | Ab2 - . G2 C2 - . C2 | F2 - F1 - Bb1', 0.75);
    chop(30, 2, 'F4+Bb4+D5');
    chop(32, 1, 'F4+Ab4+D5');
    chop(33, 1, 'E4+Bb4+C5');
    m.drums(30, { snare: 'Xoox ooXo ooxo xoxo xxxx X', shaker: 'xXxX xXxX xXxX xXxX xXxX', clap: '.... X... .... X...' }, { vol: 0.65 });
    m.note('brass', 35, 'Bb3+D4+F4', 0.25, 0.9);
    m.note('bell', PAID, 'Bb6', 1, 0.4).note('musicbox', PAID, 'F7', 0.5, 0.3).hit('anvil', PAID, 0.2, 2.6);

    // nobody plays their sixteenths straight in the street: every other one is a little late
    for (const n of m.notes) if (Math.abs(((n.t / BEAT) * 2) % 1 - 0.5) < 0.01) n.t += 0.035 * BEAT;
  },

  // thrown up off the drum, mallet high, the cup out; and somebody pays
  splash: {
    side: -1,
    yaw: 0.66,
    colors: { bg: RED, bg2: 0xb81f2a, slab: SKY, slab2: 0x1a86cf, pattern: CREAM, name: 0xffffff, name2: BRASS, edge: INK, band: INK, tag: 0xffffff },
    pattern: 'rays',
    cam: { fov: 30, dist: 5.25, aim: 1.17, up: 0.8 },
    from: STOMP,
    pose: STRUT,
    look3: [-0.35, 0.05, 0.1],
    start(s, h) {
      s.sunFrom(28, 0.6);
      h.pos.x = -0.08;
      h.plant = false;
      h.rig.tail.visible = false; // the cup from his belt is in his hand
      s.cup.visible = true;
    },
    play(s, t, dt, h) {
      h.pose({ ...STRUT, kneeL: 0.9 + 0.3 * ring(OOM, now(s), 5), head: 0.1 + 0.08 * ring(PAH, now(s), 5) }, 1, 26);
    },
    back(L, t) {
      // the horn is still going
      const [x, y] = L.w < 62 ? [9, 30] : [10 - 0.47 * L.w, 26];
      for (let i = 0; i < 9; i++) {
        const k = t / BEAT / 2 - i / 2;
        if (k > 0 && k < 1) quaver(L, x + 7 * Math.sin(k * 5 + i), y + 34 * k, 13 * ease.back(span(k, 0, 0.2)), CREAM, 0.25 * Math.sin(k * 8 + i));
      }
    },
    after(s, t, dt, h) {
      const at = h.point('foreL', [0, -0.36, 0.02]);
      const k = span(now(s), PAID - 1.05, PAID);
      s.cup.position.copy(at).y += 0.05 - 0.05 * ring([PAID], now(s));
      s.coin.position.set(at.x + 0.3 * (1 - k), at.y + 0.1 + 1.2 * (1 - k * k), at.z);
      s.coin.rotation.set(t * 17, 0, 0.4);
      s.coin.visible = k > 0 && k < 1;
    },
  },
};
