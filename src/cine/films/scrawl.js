// Scrawl: a page of an exercise book, and a drawing on it that will not do as it is told.
//
// A drawing lesson in three steps. "1. Draw a hero": a biro dashes him off, the bell goes, and he is left
// without legs, so he sits up out of the page, takes the biro and draws his own. "2. Add a monster": he adds
// a moustache. "3. Rub out any mistakes": the monster rubs out his whole world, and him, and the lesson says
// THE END. His crayon gets up, strikes that out, and draws him back, cross. Then he draws what the monster
// has coming to it: himself, again and again, to the edge of the page.
//
// Everything moves as a drawn film does: four drawings to the beat, each held until the next.

import * as THREE from 'three';
import { P, T, GEO } from '../../geo.js';
import { lit, glow, ink, outline } from '../../gfx.js';
import { hullOf } from '../actor.js';
import { span, ease, lerp, clamp, hop, PI, TAU, V, mulberry32 } from '../kit.js';
import { mood, sunAt, MOODS } from '../looks.js';
import { ungrade } from '../backdrop.js';
import { letters } from '../type.js';

const BPM = 160;
const FPS = BPM / 15;
const frame = (t) => Math.floor(t * FPS + 1e-6);
/** A cue on drawing `f` of a shot. */
const on = (f, fn) => [f / FPS, fn];
/** An animator's sheet: the value of the last [frame, value] that frame `f` has come to. */
const held = (f, keys) => keys.reduce((v, k) => (f >= k[0] ? k[1] : v), keys[0][1]);
/** 0..1 out of a number, the same every time. */
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return s - Math.floor(s);
};

const PAPER = 0xf6f1e2;
const BIRO = 0x2a46a8;
const NAVY = 0x1d2d78;
const PINK = 0xf29ab4;
const RULE = 0x9dbdea;
const MARGIN = 0xe0605a;
const BOX = [0xf08a24, 0x2f6ee0, 0xe0463a, 0x3fae4a, 0x9a4fd0]; // the box of crayons (../../weapons.js)
const [ORANGE, BLUE, RED, GREEN, PURPLE] = BOX;

const LOOK = mood(MOODS.white, {
  sun: { dir: sunAt(50, 0.7), color: 0xfff4e2, intensity: 3.1 },
  hemi: { sky: 0xe6ecff, ground: 0xd8d0c0, intensity: 1.9 },
  fill: { color: 0xc8d4ff, intensity: 0.5 },
  fog: { density: 0 },
  bloom: { strength: 0, threshold: 9 }, // the paper is bright enough to set the whole picture glowing
  grade: { saturation: 1.08, contrast: 1.05, vignette: 0 },
});

// ------------------------------------------------------------------ lines

/** A shape out of its triangles' corners and their colours. */
function shapeOf(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** One stroke of wax, along x from 0 to 1 and across y from -0.5 to 0.5: streaks side by side, broken at the edges. */
function streaks() {
  const rnd = mulberry32(9);
  const pos = [];
  const col = [];
  const lanes = 9;
  for (let i = 0; i < lanes; i++) {
    const edge = i === 0 || i === lanes - 1;
    let x = edge ? rnd() * 0.12 : 0;
    while (x < 1) {
      const x1 = Math.min(1, x + 0.12 + rnd() * (edge ? 0.2 : 0.5));
      const y0 = i / lanes - 0.5 + (rnd() - 0.5) * 0.04;
      const y1 = y0 + (1.15 + rnd() * 0.3) / lanes;
      const skew = (rnd() - 0.5) * 0.05;
      const t = 0.86 + rnd() * 0.2;
      for (const [a, b] of [[x, y0], [x1, y0 + skew], [x1, y1 + skew], [x, y0], [x1, y1 + skew], [x, y1]]) {
        pos.push(a, b, 0);
        col.push(t, t, t);
      }
      x = x1 + rnd() * (edge ? 0.14 : 0.05);
    }
  }
  return shapeOf(pos, col);
}

const MOST = 6000; // strokes at once
const PLACE = new THREE.Matrix4(); // where the one being drawn goes
/** Every line drawn in the film, all of them drawn afresh each frame. */
class Wax {
  constructor(s) {
    this.mesh = s.prop(new THREE.InstancedMesh(streaks(), glow({ key: 'filmwax', power: 1, side: THREE.DoubleSide }), MOST));
    this.mesh.setColorAt(0, new THREE.Color());
    this.light(s.grade);
    this.wipe();
  }

  /** Colours come out as they are written through this grade (../backdrop.js). */
  light(grade) {
    this.grade = { ...grade };
    this.inks = new Map();
  }

  wipe() {
    this.mesh.count = 0;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }

  /** A stroke `w` wide on the sheet `M` (its x and y the drawing's, its z out of the paper), `lift` off it. */
  stroke(M, x0, y0, x1, y1, w, hex, lift = 0) {
    if (this.mesh.count === MOST) return;
    const i = this.mesh.count++;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const k = w / (Math.hypot(dx, dy) || 1);
    this.mesh.setMatrixAt(i, PLACE.set(dx, -dy * k, 0, x0, dy, dx * k, 0, y0, 0, 0, 1, lift, 0, 0, 0, 1).premultiply(M));
    if (!this.inks.has(hex)) this.inks.set(hex, ungrade(hex, this.grade));
    this.mesh.instanceColor.array.set(this.inks.get(hex), i * 3);
  }

  /** The first `k` (0..1) of a drawing, on the sheet `M`; o: as for trace(), and `lift`, from one stroke to the next. */
  draw(M, art, k = 1, o = {}) {
    const { lift = 0.0004 } = o;
    return trace(art, k, o, (x0, y0, x1, y1, w, c, n) => this.stroke(M, x0, y0, x1, y1, w, c, n * lift));
  }
}

/**
 * Go over the first `k` (0..1) of a drawing: `put(x0, y0, x1, y1, width, colour, n)` is called for each piece
 * of it. o: { boil: a number; every new one shakes the lines a little differently, shake: how far, only(x) =>
 * whether a line that starts at x is there }. Returns where the point of the pen has got to.
 */
function trace(art, k, { boil, shake = 0.012, only }, put) {
  const jog = (n) => (boil === undefined ? 0 : (hash(n + boil * 7.3) - 0.5) * 2 * shake);
  let left = k * art.len;
  let tip = art.strokes.length ? art.strokes[0].p : [0, 0];
  let n = 0;
  for (const { c, w, p } of art.strokes) {
    if (left <= 0) break;
    let px = p[0] + jog(n);
    let py = p[1] + jog(n + 0.5);
    for (let i = 2; i < p.length && left > 0; i += 2) {
      n++;
      const dx = p[i] + jog(n) - px;
      const dy = p[i + 1] + jog(n + 0.5) - py;
      const l = Math.hypot(dx, dy) || 1e-6;
      const go = Math.min(1, left / l);
      const e = (w * 0.3 * go) / l; // run on a little, so that corners close
      if (!only || only(px)) put(px - dx * e, py - dy * e, px + dx * (go + e), py + dy * (go + e), w, c, n);
      px += dx * go;
      py += dy * go;
      left -= l;
    }
    n++;
    tip = [px, py];
  }
  return tip;
}

/** A drawing: strokes, each [colour, width, x, y, x, y, ...] (or the points in an array). */
function art(list) {
  const strokes = list.map(([c, w, ...p]) => ({ c, w, p: p.flat() }));
  let len = 0.01;
  for (const { p } of strokes) for (let i = 2; i < p.length; i += 2) len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return { strokes, len };
}
/** The points of a loop drawn by hand: it runs past where it began. */
function loop(x, y, rx, ry = rx, n = 9, from = 1, turns = 1.1) {
  const p = [];
  for (let i = 0; i <= n * turns; i++) p.push(x + Math.cos(from + (i / n) * TAU) * rx * (1 - i * 0.004), y + Math.sin(from + (i / n) * TAU) * ry);
  return p;
}
/** Back and forth between two edges, given as functions of x: how a child fills something in. */
function hatch(x0, x1, step, lo, hi, seed) {
  const p = [];
  for (let x = x0, i = 0; x <= x1; x += step * 0.5, i++) p.push(x + (hash(seed + i) - 0.5) * step * 0.5, (i % 2 ? hi(x) : lo(x)) + (hash(seed + i + 0.5) - 0.5) * step * 0.6);
  return p;
}
/** `n` short lines all round (x, y), from `r0` out to `r1`: a pop, a fright, a thump. */
function pow(c, w, x, y, r0, r1, n, from = 0, to = TAU) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * (i + 0.5)) / n;
    const r = i % 2 ? lerp(r1, r0, 0.4) : r1;
    list.push([c, w, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return art(list);
}

/** A sheet of paper standing at (x, y, z), tipped `roll`. */
const sheet = (x, y, z, roll = 0) => new THREE.Matrix4().makeRotationZ(roll).setPosition(x, y, z);
/** The page itself, for a drawing whose (0, 0) is at (x, z). */
const flat = (x, z, y = 0.012) => new THREE.Matrix4().set(1, 0, 0, x, 0, 0, 1, y, 0, -1, 0, z, 0, 0, 0, 1);

// ------------------------------------------------------------------ what is drawn

/** His legs, shoes and all, from the hips at (0, 0). */
const legs = (c) => [-1, 1].flatMap((m) => [[c, 0.08, m * 0.12, -0.08, m * 0.13, -0.42, m * 0.12, -0.74], [c, 0.042, loop(m * 0.12, -0.8, 0.12, 0.075, 8, 1.5)]]);

/**
 * Scrawl as a drawing, the size he is, his hips at (0, 0), so that his solid self lies over it. o: { eyes: 'shut'
 * or 'wide', look: [x, y], -1..1, where he is looking, cross: in orange and in a temper, the eyebrows first; this
 * one has legs }.
 */
function doodle({ eyes = '', look = [0, 0], cross = false } = {}) {
  const c = cross ? ORANGE : BIRO;
  const dark = cross ? ORANGE : NAVY;
  const [lx, ly] = [look[0] * 0.04, look[1] * 0.03]; // the whole face goes with a look, and the pupils further
  const at = (...p) => p.map((v, i) => v + (i % 2 ? ly : lx));
  const wide = eyes === 'wide' ? 0.012 : 0;
  const pupil = (x, y, w) => [dark, w * 1.3, ...at(x - w / 2 + lx * 0.7, y + ly * 0.7, x + w / 2 + lx * 0.7, y + ly * 0.7)];
  const head = [
    [c, 0.042, -0.16, 0.69, -0.185, 1.05, 0.18, 1.06, 0.155, 0.685, -0.17, 0.695],
    [dark, 0.05, -0.2, 1.03, -0.1, 1.13, -0.16, 1.03, -0.03, 1.16, -0.09, 1.02, 0.04, 1.17, -0.02, 1.03, 0.11, 1.16, 0.05, 1.02, 0.19, 1.12, 0.12, 1.03, 0.21, 1.05],
  ];
  const brows = cross
    ? [[c, 0.06, 0.01, 0.935, 0.15, 1.01], [c, 0.06, -0.02, 0.925, -0.15, 0.985]]
    : [[c, 0.034, ...at(0.02, 0.985 + wide * 2, 0.13, 1.005 + wide * 2)], [c, 0.034, ...at(-0.13, 0.96 + wide * 2, -0.05, 0.95 + wide * 2)]];
  const both = eyes === 'shut'
    ? [[c, 0.042, ...at(0.01, 0.89, 0.08, 0.865, 0.145, 0.895)], [c, 0.042, ...at(-0.135, 0.88, -0.088, 0.86, -0.04, 0.88)]]
    : [[c, 0.032, loop(0.078 + lx, 0.895 + ly, 0.062 + wide)], [c, 0.032, loop(-0.088 + lx, 0.88 + ly, 0.042 + wide, 0.042 + wide, 7)], pupil(0.075, 0.89, 0.034), pupil(-0.088, 0.876, 0.026)];
  const teeth = [c, 0.03, -0.1, 0.73, 0.11, 0.73, 0.12, 0.79, -0.11, 0.79, -0.1, 0.73, -0.05, 0.79, -0.04, 0.73, 0.02, 0.79, 0.03, 0.73, 0.08, 0.79];
  const gasp = [c, 0.034, loop(0.01 + lx, 0.755 + ly, 0.032, 0.028, 7)];
  const smile = [c, 0.034, ...at(-0.095, 0.785, -0.05, 0.755, 0.01, 0.747, 0.065, 0.759, 0.1, 0.79, 0.125, 0.773)];
  const face = [...brows, ...both, cross ? teeth : wide ? gasp : smile];
  return art([
    ...(cross ? [...face, ...head] : [...head, ...face]),
    [c, 0.042, -0.05, 0.69, -0.06, 0.6, -0.26, 0.595, -0.2, 0.3, -0.18, 0.1, 0.18, 0.1, 0.2, 0.3, 0.26, 0.6, 0.06, 0.6, 0.05, 0.69],
    [c, 0.03, -0.1, 0.51, -0.135, 0.405, -0.043, 0.47, -0.157, 0.47, -0.065, 0.405, -0.1, 0.51],
    ...[1, -1].flatMap((m) => [[c, 0.07, m * 0.3, 0.55, m * 0.36, 0.26, m * 0.39, -0.02], [c, 0.042, loop(m * 0.4, -0.09, 0.08, 0.08, 7, 1.6)]]),
    [c, 0.042, 0.18, 0.1, 0.21, -0.08, -0.21, -0.08, -0.18, 0.1],
    ...(cross ? legs(c) : []),
  ]);
}

/** One of the crowd: fewer lines, a crayon of its own, running on the spot. Four drawings make the run. */
function fan(c, step) {
  const up = step % 2 ? 0.08 : 0;
  const knee = step % 2 ? 0 : 0.24;
  const at = (...p) => p.map((v, i) => (i % 2 ? v + up : step < 2 ? v : -v));
  return art([
    // paper, gone over twice, so that whoever is behind does not show through
    ...[1, -1].flatMap((d) => [[PAPER, 0.38, ...at(0, 0.87 - 0.19 * d, 0, 0.87 + 0.19 * d)], [PAPER, 0.42, ...at(0, 0.3 - 0.3 * d, 0, 0.3 + 0.3 * d)]]),
    [c, 0.05, ...at(-0.17, 0.68, -0.19, 1.05, 0.19, 1.06, 0.17, 0.68, -0.18, 0.69)],
    [c, 0.05, ...at(-0.2, 1.04, -0.09, 1.16, -0.06, 1.04, 0.06, 1.18, 0.08, 1.04, 0.21, 1.13)],
    [c, 0.07, ...at(0.05, 0.92, 0.1, 0.92)],
    [c, 0.055, ...at(-0.11, 0.91, -0.075, 0.91)],
    [c, 0.045, ...at(-0.1, 0.8, -0.04, 0.745, 0.05, 0.745, 0.11, 0.81, -0.1, 0.8)],
    [c, 0.05, ...at(-0.26, 0.6, -0.17, -0.06, 0.17, -0.06, 0.26, 0.6, -0.27, 0.6)],
    [c, 0.07, ...at(-0.28, 0.56, -0.5, 0.72 + knee, -0.42, 1 + knee)],
    [c, 0.13, ...at(-0.5, 1.02 + knee, -0.28, 1.12 + knee)],
    [c, 0.07, ...at(0.28, 0.56, 0.46, 0.3, 0.38, 0.05 + knee)],
    [c, 0.08, ...at(-0.1, -0.08, -0.17, -0.38 + knee, -0.12, -0.74 + knee * 1.8, -0.24, -0.76 + knee * 1.8)],
    [c, 0.08, ...at(0.1, -0.08, 0.13, -0.42, 0.13, -0.8 - up, 0.26, -0.82 - up)],
  ]);
}
const CROWD = BOX.map((c) => [0, 1, 2, 3].map((i) => fan(c, i)));

/** The world he gives himself, forty metres from the lens and as high as a house: a child's drawing. */
const hill = (x, w, h) => (q) => h * Math.sqrt(Math.max(0, 1 - ((q - x) / w) ** 2));
const WORLD = art([
  [BLUE, 0.42, hatch(-36, 36, 1.5, () => 9.6, () => 12.4, 3)],
  [GREEN, 0.34, hatch(-38.5, -9.5, 1.1, () => 0, hill(-24, 15, 4.8), 11)],
  [GREEN, 0.34, hatch(5, 36.5, 1.2, () => 0, hill(20.5, 16.5, 5.4), 17)],
  // the house: walls, roof, door, window, chimney
  [RED, 0.3, -16, 0, -16.1, 4.6, -10.6, 4.7, -10.7, 0, -16, 0.05],
  [PURPLE, 0.32, -16.9, 4.5, -13.3, 7.8, -9.8, 4.5, -16.9, 4.6],
  [PURPLE, 0.3, hatch(-16, -10.6, 0.9, () => 4.8, (x) => 7.6 - Math.abs(x + 13.3), 23)],
  [ORANGE, 0.28, -14, 0, -14, 2.4, -12.6, 2.4, -12.6, 0],
  [BLUE, 0.24, -15.4, 2.6, -15.4, 3.8, -14.3, 3.8, -14.3, 2.6, -15.4, 2.6],
  [RED, 0.3, -11.6, 6.2, -11.6, 8, -10.7, 8, -10.7, 5.4],
  // the sun, who is pleased about it
  [ORANGE, 0.4, loop(17.5, 7.6, 1.9, 1.9, 13)],
  ...Array.from({ length: 11 }, (_, i) => (i / 11) * TAU).map((a) => [ORANGE, 0.34, 17.5 + Math.cos(a) * 2.5, 7.6 + Math.sin(a) * 2.5, 17.5 + Math.cos(a) * 3.6, 7.6 + Math.sin(a) * 3.6]),
  [RED, 0.3, 16.7, 8, 16.85, 8.3],
  [RED, 0.3, 18.2, 8, 18.35, 8.3],
  [RED, 0.26, 16.4, 7.2, 17, 6.6, 17.9, 6.5, 18.6, 7.1],
  // a tree, two birds
  [ORANGE, 0.4, 5.2, 0, 5.3, 2.4],
  [ORANGE, 0.4, 5.8, 0, 5.7, 2.4],
  [GREEN, 0.42, loop(5.5, 3.8, 1.8, 1.7, 9, 0, 1)],
  [GREEN, 0.4, hatch(4, 7, 0.8, () => 2.9, () => 4.9, 31)],
  [NAVY, 0.2, -3.6, 7.5, -3, 8.1, -2.5, 7.5, -1.9, 8.1, -1.3, 7.5],
  [NAVY, 0.2, 1.6, 7.8, 2.1, 8.3, 2.5, 7.8, 3, 8.3, 3.5, 7.8],
]);
const FAR = 34; // how far off the world is
const world = (s, f, only) => s.wax.draw(sheet(0, 0, -FAR), WORLD, 1, { boil: f >> 1, shake: 0.09, lift: 0.006, only });

/** What he adds to the monster: spectacles, and a moustache with curled ends (y is up from its feet). */
const SMART = art([
  [ORANGE, 0.06, loop(-0.24, 2.27, 0.2, 0.2, 10)],
  [ORANGE, 0.06, loop(0.24, 2.27, 0.2, 0.2, 10, 2)],
  [ORANGE, 0.06, -0.05, 2.29, 0, 2.33, 0.05, 2.29],
  [ORANGE, 0.06, -0.44, 2.3, -0.62, 2.36],
  [ORANGE, 0.06, 0.44, 2.3, 0.62, 2.36],
  ...[-1, 1].map((m) => [ORANGE, 0.1, 0, 2.02, 0.18 * m, 1.93, 0.36 * m, 1.9, 0.54 * m, 1.96, 0.64 * m, 2.08, 0.6 * m, 2.2, 0.5 * m, 2.18, 0.5 * m, 2.09]),
  [ORANGE, 0.09, -0.4, 1.93, -0.15, 1.99, 0.15, 1.99, 0.4, 1.93],
]);

/** What his teacher has to say about it all, in red: SEE ME! */
const SEE_ME = art([
  [RED, 0.8, 3.6, 5.2, 2.4, 6, 0.8, 5.6, 0.3, 4.4, 1.6, 3.3, 3.2, 2.4, 3.3, 0.9, 1.8, 0, 0.1, 0.6],
  ...[5, 9.7, 22].flatMap((x) => [[RED, 0.8, x + 3, 5.9, x, 6, x - 0.2, 0.1, x + 3.1, 0], [RED, 0.8, x, 3.1, x + 2.4, 3.2]]),
  [RED, 0.8, 15.9, 0, 16.6, 6, 18.1, 2.6, 19.8, 6.1, 20.2, 0],
  [RED, 0.8, 27.2, 6.4, 26.9, 2],
  [RED, 0.8, 26.8, 0.4, 26.8, 0],
  [RED, 0.7, -0.6, -2, 27.6, -1.6, 4, -3.4, 23, -3.1],
]);

// ------------------------------------------------------------------ things

/** The page: ruled, with a margin. The colours are what comes out as PAPER, RULE and MARGIN under LOOK's lamps. */
function pageOf() {
  const pos = [];
  const col = [];
  const quad = (x0, z0, x1, z1, y, c) => {
    for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      pos.push(x, y, z);
      col.push(...c);
    }
  };
  const white = [1.379, 1.111, 0.551];
  quad(-140, -140, 140, 60, 0, white);
  for (let i = -30; i < 60; i++) {
    const z = i * 0.4 + 0.327;
    const k = clamp((-z - 2) / 10, 0, 1); // they would run together far off, so they fade
    quad(-140, z - 0.01, 140, z + 0.01, 0.003, [0.15, 0.29, 0.73].map((v, n) => lerp(v, white[n], k)));
  }
  for (const [x, w] of [[-1.95, 0.012], [-2.02, 0.006]]) quad(x - w, -140, x + w, 60, 0.005, [0.42, 0.08, 0.075]);
  const mesh = new THREE.Mesh(shapeOf(pos, col), lit({ key: 'filmpaper', toon: false }));
  mesh.receiveShadow = true;
  return mesh;
}

// a biro as long as the page is wide, its point at the origin and the rest of it up +y
const PEN = [
  P(GEO.cone, 0xc9a24a, 0, 0.17, 0, 0.17, 0.34, 0.17, null, PI),
  P(GEO.cyl6, 0x3a5fd0, 0, 2.1, 0, 0.27, 3.6, 0.27),
  P(GEO.cyl, 0xf4f0e6, 0, 0.5, 0, 0.285, 0.12, 0.285),
  P(GEO.cyl, NAVY, 0, 3.98, 0, 0.24, 0.2, 0.24),
];
// a pink rubber in its card sleeve, standing on its end
const RUBBER = [
  T(PINK, 0, 0.62, 0, 1.75, 1.95, 1.24, 0.9, 1),
  P(GEO.box, 0x3a5fd0, 0, 1.6, 0, 2.02, 0.9, 1.07),
  P(GEO.box, 0xf4f0e6, 0, 1.62, 0, 2.04, 0.42, 1.09),
  T(PINK, 0, 2.2, 0, 1.95, 1.8, 0.4, 1, 0.85),
];
const TIP = 0.41; // how far the crayon's point is from where it is held

const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
/** The biro with its point at `p`, leaning `way`. */
function lean(pen, p, way) {
  pen.position.copy(p);
  pen.quaternion.setFromUnitVectors(Y, V(...way).normalize());
}
/** The loose crayon, half as big again, with its point at `p` and the rest of it off along `way`. */
function put(crayon, p, way) {
  const d = V(...way).normalize();
  crayon.scale.setScalar(1.5);
  crayon.position.copy(p).addScaledVector(d, TIP * 1.5);
  crayon.quaternion.setFromUnitVectors(Z, d.negate());
}
/** Crumbs of rubber on the page, everywhere right of `x`. */
function crumbs(s, x = -99) {
  for (let i = 0; i < 90; i++) {
    const cx = lerp(4.5, -5, hash(i));
    const a = hash(i + 0.6) * TAU;
    if (cx > x) s.wax.stroke(flat(cx, 1.1 + (hash(i + 0.3) - 0.5) * 2.4, 0.03), 0, 0, Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.08, i % 3 ? PINK : 0xd98aa4);
  }
}

// ------------------------------------------------------------------ on the screen

/** How many metres a unit of the screen (../type.js) is, `d` metres from the lens (../director.js opens it in a narrow window). */
function unit(s, d) {
  const wide = s.ink.w / 50;
  return (Math.tan((s.cam.fov * PI) / 360) * (wide < 1.5 ? Math.min(1.7, 1.5 / wide) : 1) * d) / 50;
}
/** Where a point of the screen is in the world, `d` metres along the lens. */
function through(s, x, y, d) {
  const { pos, at } = s.cam;
  const fwd = at.clone().sub(pos).normalize();
  const right = fwd.clone().cross(Y).normalize();
  const up = right.clone().cross(fwd);
  const k = unit(s, d);
  return pos.clone().addScaledVector(fwd, d).addScaledVector(right, x * k).addScaledVector(up, y * k);
}

/** The lesson's printed words: a number in the margin and what to do. What is right of `edge` has been rubbed out. */
function caption(s, n, text, edge = Infinity) {
  const F = s.ink;
  const x = -F.w + 11;
  const y = 33.5;
  if (x < edge) {
    F.circle(x, y + 3, 6.2, PAPER);
    F.circle(x, y + 3, 5.2, RED);
    F.text(String(n), x, y, 6, PAPER, { align: 'center' });
  }
  const at = letters(text, 6, 0.6);
  F.text(text, x + 9, y, 6, NAVY, { track: 0.6, line: PAPER, lineW: 1.3, each: (i) => (x + 9 + at[i].x < edge ? {} : null) });
}

/** The lesson's last words, as they are printed. */
function theEnd(L) {
  L.text('THE END', 0, 4, 15, NAVY, { align: 'center', track: 1.4 });
  for (const m of [-1, 1]) L.stroke(m * 14, -2, m * 3, -2, 0.7, NAVY);
  L.circle(0, -2, 1.1, NAVY);
}

/** Crayon on the screen itself, through points [x, y, ...]: thin strokes side by side, what is under them showing between. */
function smear(L, p, w, seed) {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1;
    const ux = (p[i + 2] - p[i]) / l;
    const uy = (p[i + 3] - p[i + 1]) / l;
    for (let j = -3; j <= 3; j++) {
      const r = (n) => hash(seed + i * 9 + j + n);
      const o = (j / 6) * w;
      const a = (r(0) - 0.3) * w * 0.5;
      const b = (r(0.3) - 0.3) * w * 0.5;
      L.stroke(p[i] - uy * o - ux * a, p[i + 1] + ux * o - uy * a, p[i + 2] - uy * o + ux * b, p[i + 3] + ux * o + uy * b, w * (0.13 + r(0.6) * 0.07), ORANGE);
    }
  }
}

// ------------------------------------------------------------------ figures

/** The big solid pieces of a model, to draw its outline from: hair, eyes and ruled lines are lines already. */
function pieces(geometry) {
  const g = hullOf(geometry);
  const at = g.attributes.position;
  const idx = [...g.index.array];
  const root = Array.from({ length: at.count }, (_, i) => i);
  const top = (i) => (root[i] === i ? i : (root[i] = top(root[i])));
  for (let i = 0; i < idx.length; i += 3) for (const j of [1, 2]) root[top(idx[i + j])] = top(idx[i]);
  const box = root.map(() => new THREE.Box3());
  for (let i = 0; i < at.count; i++) box[top(i)].expandByPoint(V().fromBufferAttribute(at, i));
  const big = box.map((b) => Math.min(...b.getSize(V()).toArray()) > 0.05);
  g.setIndex(idx.filter((v) => big[top(v)]));
  return g;
}
/** Go round a hero in biro. */
function inked(actor, width) {
  actor.lined = true; // the card would do it its own way otherwise
  const mat = ink({ key: 'filmbiro' + width, tint: 0, width, color: NAVY });
  const list = [];
  actor.pm.group.traverse((o) => o.isMesh && !o.userData.ink && list.push(o));
  for (const o of list) outline(o, mat, pieces(o.geometry));
}

/** Which of him is solid: all of him, or the parts named. The rest is lines, or nothing. */
function solid(h, parts = null) {
  const r = h.rig;
  const mesh = (g) => g.children.find((o) => o.isMesh);
  const all = { hips: mesh(r.body), chest: mesh(r.chest), head: r.head, tail: r.tail, armL: r.armL, armR: r.armR, legL: r.legL, legR: r.legR };
  for (const k in all) all[k].visible = !parts || parts.includes(k);
}

/** Start a shot with him at (x, z), solid, in `pose`, and nothing left over from the last. */
function ready(s, x, z, yaw = 0, pose = {}) {
  const h = s.hero.place(x, z, yaw);
  h.auto = false;
  h.state = 'RUN';
  h.hand('L', null).hand('R', null).look();
  h.rig.crayon.visible = true;
  s.wrist = 0;
  h.onPose = (r) => (r.crayon.rotation.x = s.wrist); // 0: the crayon square to his arm; PI / 2: in line with it
  solid(h);
  h.pose(pose, 1, 1000).settle(0.1);
}
/** Into the pose his animator's sheet has for drawing `f`, at once. */
const act = (h, f, keys) => h.pose(held(f, keys), 1, 1000);

const TADA = { armR: 2.3, sprR: 0.85, elbR: 0.1, armL: 0.15, sprL: 0.95, elbL: 1.75, legL: 0.1, legR: -0.05, splay: 0.24, roll: -0.08, twist: 0.12, head: -0.12 };
const RUN = [
  { legL: 1.15, kneeL: 0.9, legR: -0.75, kneeR: 0.7, armL: -0.9, elbL: 1.1, armR: 1.5, elbR: 0.5, lean: 0.28, twist: 0.25 },
  { legR: 1.15, kneeR: 0.9, legL: -0.75, kneeL: 0.7, armL: 1.2, elbL: 1.1, armR: 0.9, elbR: 0.9, lean: 0.28, twist: -0.25 },
];
const LUNGE = { legR: 1.15, kneeR: 1.2, legL: -0.92, lean: 0.35, twist: 0.5, armL: 0.1, sprL: 2, elbL: 0.3, head: -0.2 };

/** Two thick lines over his eyes: he is not pleased. For after(), when his head is where it will be this frame. */
function scowl(s, h = s.hero, tongue = false) {
  const { head } = h.rig;
  const c = h.pm.skin ? 0xeaf2ff : NAVY; // the Blueprint is drawn in white
  const lines = [[c, 0.05, 0.01, 0.955, 0.15, 1.02], [c, 0.05, -0.02, 0.945, -0.15, 0.995]];
  if (tongue) lines.push([RED, 0.1, 0.03, 0.75, 0.04, 0.6, 0.03, 0.75], [NAVY, 0.012, 0.03, 0.74, 0.037, 0.65]);
  head.updateWorldMatrix(true, false);
  s.wax.draw(sheet(0, -0.68, 0.19).premultiply(head.matrixWorld), art(lines));
}

/** What he has drawn on the monster, where its face is: a creature's own matrix (../actor.js: Mobs.render), a little in front. */
function smarten(s, b, f, k = 1) {
  const up = Math.abs(Math.sin(b.phase * 0.5)) * 0.06 * b.def.hop * (b.walk ? 1 : 0.15);
  const squash = 1 + Math.sin(b.phase) * 0.06;
  const M = new THREE.Matrix4().compose(V(b.x, b.y + up, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(b.pitch, b.yaw, b.roll, 'YXZ')), V(b.scale * b.sx, b.scale * b.sy * squash, b.scale * b.sz));
  s.wax.draw(M.multiply(sheet(0, 0, 0.76)), SMART, k, { boil: f, shake: 0.008 });
}

/** The crowd as it is on drawing `f` of the shot he draws it in; `at(c)` says where each one is. */
function crowd(s, f, at = (c) => [c.x, 0, c.z]) {
  for (const c of s.crowd) {
    const k = c.row ? span(f, 2 + c.row, 4 + c.row) : span(f, c.x < 0 ? 0 : 2, c.x < 0 ? 4 : 5);
    const [x, y, z] = at(c);
    s.wax.draw(sheet(x, y + 0.88, z), CROWD[c.c][k < 1 ? 1 : (f + c.step) % 4], k);
  }
}

export default {
  id: 'scrawl',
  name: 'SCRAWL',
  line: 'DRAWS A CROWD!',
  bpm: BPM,
  set: { floor: null, look: LOOK },

  build(s) {
    s.sky(false);
    s.page = s.prop(pageOf());
    s.wax = new Wax(s);
    inked(s.hero, 1.2);
    inked(s.star, 1.6);
    s.pen = s.prop(PEN);
    s.rubber = s.prop(RUBBER);
    s.crayon = s.prop(s.hero.rig.crayon.clone());
    s.brute = s.mob('brute');
    s.horde = [];
    for (let i = 0; i < 14; i++) s.horde.push(s.mob(['grub', 'spitter', 'grub', 'skitter'][i % 4], { n: i }));
    // the crowd, in the order he draws it: one either side of him, then row on row behind, in five colours
    s.crowd = [{ x: -1.3, z: -0.25, row: 0, c: 0, step: 0 }, { x: 1.35, z: -0.3, row: 0, c: 3, step: 2 }];
    for (let row = 1; row <= 10; row++) {
      const many = 3 + row * 2;
      for (let i = 0; i < many; i++) {
        const j = s.crowd.length;
        s.crowd.push({ x: (i - (many - 1) / 2) * 1.5 + (hash(j) - 0.5) * 0.6, z: -1.3 * row ** 1.25 + (hash(j + 0.5) - 0.5) * 0.5, row, c: (i * 3 + row) % 5, step: Math.floor(hash(j + 0.2) * 4) });
      }
    }
  },

  always(s) {
    s.wax.wipe();
    if (!s.shot.splash) s.back.fill(PAPER);
  },

  shots: [
    // 1. From over the page. A biro scribbles him, all in a hurry; the bell goes and it is thrown down. Nobody
    // is there. The drawing blinks, looks left, looks right, and looks down: he has no legs.
    {
      beats: 6,
      start(s) {
        s.only(s.page, s.wax.mesh, s.pen, s.hero);
        ready(s, 0, 0.15);
        solid(s.hero, []);
      },
      play(s, t) {
        const f = frame(t);
        const F = s.ink;
        const M = flat(0, 0.15);
        const face = held(f, [[0, {}], [15, { eyes: 'shut' }], [16, {}], [17, { look: [-1, 0] }], [19, { look: [1, 0] }], [21, { look: [0, -1], eyes: 'wide' }]]);
        // the lines keep still until there is somebody in them
        let [x, y] = s.wax.draw(M, doodle(face), span(f, 0, 11), { boil: f >= 15 ? f : undefined });
        // it had begun on a leg when the bell went, and the line runs off across the page
        if (f >= 11) [x, y] = s.wax.draw(M, art([[BIRO, 0.06, -0.12, -0.08, -0.13, -0.26, -0.05, -0.33, 0.6, -0.5, 1.6, -1]]), span(f, 10, 13));
        if (f >= 21) s.wax.draw(M, pow(BIRO, 0.05, 0, 0.9, 0.38, f % 2 ? 0.62 : 0.56, 4, -0.55, 1));
        const jit = hash(f) * 0.12;
        lean(
          s.pen,
          V(...held(f, [[0, [x, 0, 0.15 - y]], [12, [x, 0.4, 0.15 - y]], [13, [1.4, 0.16, 0.8]], [14, [1.52, 0.24, 0.68]], [15, [1.6, 0.14, 0.74]], [16, [1.64, 0.14, 0.76]]])),
          held(f, [[0, [0.75 + jit, 1.2, 0.72 - jit]], [12, [0.9, 0.7, 0.3]], [13, [1, 0.12, 0.1]], [14, [1, 0.06, 0.3]], [15, [1, 0.01, 0.42]]]),
        );
        if (f >= 11 && f < 15) {
          const j = (i, n) => hash(f * 9 + i + n) - 0.5;
          const size = Math.min(13, F.w * 0.146);
          F.at(F.w - size * 3, 20 + (f % 2) * 1.5, { rot: -0.1 }, () => F.text('BRRRING!', 0, 0, size, RED, { align: 'center', line: PAPER, lineW: 1, each: (i) => ({ x: j(i, 0.1) * 2.4, y: j(i, 0.4) * 3, rot: j(i, 0.7) * 0.3 }) }));
        }
        caption(s, 1, 'DRAW A HERO');
        s.cam.set([0.02, 5.3 - t * 0.08, 0.03], [0.02, 0, 0.01], 30);
      },
      cues: [on(11, (s) => s.cam.shake(0.3)), on(13, (s) => s.cam.shake(0.15))],
    },

    // 2. He sits up out of the page, solid to the waist, gets hold of the biro and draws his own legs. Then he
    // is on his feet, with his crayon, and one sweep of it draws him somewhere to be.
    {
      beats: 6,
      start(s) {
        s.only(s.page, s.wax.mesh, s.pen, s.hero);
        ready(s, 0, 0.15);
      },
      play(s, t) {
        const f = frame(t);
        const h = s.hero;
        const M = flat(0, 0.15);
        const up = f >= 12;
        solid(h, f < 1 ? [] : up ? null : ['chest', 'head', 'tail', 'armL', 'armR']);
        h.rig.crayon.visible = f >= 15;
        if (f < 1) s.wax.draw(M, doodle({ look: [0, -1], eyes: 'wide' }), 1, { boil: f });
        else if (f < 4) s.wax.draw(M, pow(BIRO, 0.06, 0, 0.25, 0.55 + f * 0.1, 0.75 + f * 0.13, 13));
        const [x, y] = s.wax.draw(M, art(legs(BIRO)), up ? 0 : span(f, 5, 11), { boil: f });
        h.flip = held(f, [[0, -PI / 2], [1, -0.9], [2, 0.3], [3, 0.12], [12, 0]]);
        h.pos.y = held(f, [[0, -0.86], [12, -0.45], [13, 0.3], [14, 0.6], [15, 0.35], [16, 0]]);
        act(h, f, [
          [0, {}],
          [1, { armL: 0.5, armR: 0.5, sprL: 0.6, sprR: 0.6, head: -0.3 }],
          [3, { armL: 0.5, armR: 0.5, sprL: 0.4, sprR: 0.4, head: 0.5, lean: 0.1 }],
          [5, { lean: 0.25, head: 0.1 }],
          [11, { armL: 2.6, sprL: 0.6, armR: -0.4, sprR: 0.5, twist: 0.3 }],
          [12, { armL: 2.4, sprL: 0.9, armR: -0.6, sprR: 0.4, legL: 1.5, legR: 1.5, kneeL: 1.6, kneeR: 1.6, lean: 0.2 }],
          [13, { armL: 2.9, sprL: 0.8, armR: 2.9, sprR: 0.8, legL: 0.4, legR: -0.4, kneeL: 0.3, kneeR: 0.6, splay: 0.3 }],
          [14, { armL: 2.4, sprL: 1.2, armR: 2.4, sprR: 1.2, legL: 0.1, legR: 0.1, splay: 0.75 }],
          [16, { armL: 0.6, sprL: 0.5, armR: 0.2, sprR: 1.2, legL: 1, legR: 0.7, kneeL: 1.6, kneeR: 1.4, lean: 0.35, splay: 0.2 }],
          [17, { ...TADA, armR: 1.4, sprR: 1.5, twist: -0.5 }],
          [18, { ...TADA, armR: 2.9, sprR: 0.6, twist: -0.1 }],
          [19, { ...TADA, armR: 2.6, sprR: -0.5, twist: 0.4 }],
          [20, TADA],
        ]);
        s.wrist = f >= 16 ? 1.3 : 0;
        // the biro: it lies where it fell; he takes it in both fists; over his shoulder it goes
        const way = [1.05, 1, -0.45 + hash(f) * 0.12];
        if (f < 5) lean(s.pen, V(0.8, 0.14, 0.75), [1, 0.01, 0.1]);
        else if (f < 11) lean(s.pen, V(x, 0.02, 0.15 - y), way);
        else lean(s.pen, V(...held(f, [[11, [0.9, 1, -0.3]], [12, [1.9, 2, -1.6]], [13, [3.2, 2.6, -3]]])), held(f, [[11, [0.9, 0.7, -0.8]], [12, [0.7, -0.6, -0.6]], [13, [-0.6, -0.9, -0.3]]]));
        s.pen.visible = f < 14;
        const grip = (d) => (f < 4 || f >= 11 ? null : f < 5 ? V(0.8 + d, 0.2, 0.8) : s.pen.position.clone().addScaledVector(V(...way).normalize(), d));
        h.hand('R', grip(0.5), { space: 'world', stretch: 2.2 });
        h.hand('L', grip(0.85), { space: 'world', stretch: 1.8 });
        // the world, from left to right as the crayon goes over
        if (f >= 17) world(s, f, (q) => q < lerp(-39, 38, span(f, 16, 20)));
        const k = ease.io(span(t * FPS, 10, 16));
        s.cam.set([lerp(-0.5, 0, k), lerp(1.75, 1, k), lerp(3.9, 5.7, k)], [lerp(0.2, 0, k), lerp(0.4, 1.12, k) + (f < 17 ? Math.max(0, h.pos.y) * 0.8 : 0), lerp(0.4, 0, k)], 34);
      },
      cues: [
        on(1, (s) => s.sfx('jump', 0.8, 0.7).cam.shake(0.25)),
        on(11, (s) => s.sfx('swing', 0.6, 0.8)),
        on(13, (s) => s.sfx('twirl', 0.6, 0.7)),
        on(16, (s) => s.sfx('land', 0.9).cam.shake(0.3)),
      ],
    },

    // 3. The monster, delivered from above. It roars; he draws on its face, and we are shown what.
    {
      beats: 5,
      start(s) {
        s.only(s.page, s.wax.mesh, s.hero, s.brute);
        ready(s, -1.25, 0, 0, TADA);
        Object.assign(s.brute, { x: 1.15, z: -0.3, walk: 0 });
      },
      play(s, t) {
        const f = frame(t);
        const h = s.hero;
        const b = s.brute;
        const at = f >= 7 && f < 12; // his crayon is
        world(s, f);
        b.phase = 0;
        b.y = held(f, [[0, 2.6], [1, 1.2], [2, 0]]);
        b.sy = held(f, [[0, 1.12], [2, 0.7], [3, 1.1], [4, 1]]);
        b.sx = b.sz = held(f, [[0, 0.94], [2, 1.2], [3, 0.95], [4, 1]]);
        b.scale = f === 5 ? 1.08 : 1;
        b.yaw = held(f, [[0, -0.5], [12, -0.08], [15, -0.2], [16, 0]]);
        b.pitch = held(f, [[0, 0], [5, 0.24], [6, 0.2], [7, 0.1], [12, 0], [15, 0.22], [17, 0]]);
        b.roll = f >= 17 || at ? (f % 2 ? 0.055 : -0.055) : 0;
        b.color = held(f, [[0, null], [17, [1.5, 0.8, 0.7]], [18, [1.9, 0.6, 0.5]]]);
        smarten(s, b, f, span(f, 6, 11));
        if (f === 2 || f === 3) s.wax.draw(flat(1.15, -0.3), pow(NAVY, 0.07, 0, 0, 0.9 + f * 0.35, 1 + f * 0.5, 18));
        if (at) s.wax.draw(sheet(0.72, 2.05, 0.95), art([[ORANGE, 0.07, Array.from({ length: 44 }, (_, i) => (hash(f * 40 + i) - 0.5) * (i % 2 ? 0.9 : 1.4))]]));
        h.pos.set(...held(f, [[0, [-1.25, 0, 0]], [2, [-1.35, 0.25, 0]], [3, [-1.35, 0, 0]], [7, [-0.4, 0.8, 0.55]], [9, [-0.35, 0.9, 0.55]], [11, [-0.7, 0.35, 0.6]], [12, [-0.5, 0, 0.75]]]));
        h.yaw = held(f, [[0, 0], [2, 0.7], [3, 1], [7, 1.9], [12, 0.3]]);
        act(h, f, [
          [0, TADA],
          [2, { armL: 1.6, sprL: 1.1, armR: 1.6, sprR: 1.1, legL: 0.5, legR: -0.3, kneeL: 0.6, kneeR: 0.7 }],
          [3, { armL: 0.3, armR: 0.3, sprL: 0.2, sprR: 0.2, head: -0.5, lean: -0.15 }],
          [6, { armL: 0.2, sprL: 0.9, elbL: 1.7, armR: 2.7, sprR: 0.6, elbR: 0.7, head: -0.25, lean: 0.1 }],
          [7, { armL: 0.6, sprL: 1.2, legL: 0.9, legR: -0.4, kneeL: 1.2, kneeR: 0.9, head: -0.1 }],
          [12, { armR: 0.7, sprR: 0.7, elbR: 1.9, armL: 1.75, sprL: 0.6, elbL: 0.05, head: -0.05, roll: -0.12, legL: 0.1, splay: 0.2 }],
          [15, { armR: 0.9, sprR: 0.6, elbR: 2, armL: 0.15, sprL: 0.95, elbL: 1.75, head: -0.05, roll: 0.08, splay: 0.2 }],
          [18, { armR: 0.5, sprR: 0.8, elbR: 1.2, armL: 0.5, sprL: 0.8, elbL: 0.6, head: -0.3, lean: -0.2, legL: 0.3, legR: -0.1 }],
        ]);
        s.wrist = f < 2 ? 1.3 : at ? 1 : 0;
        h.hand('R', at ? V(0.35 + (f % 2) * 0.35, 1.95 + hash(f) * 0.4, 0.75) : null, { space: 'world', stretch: 1.6 });
        h.look(f >= 17 ? 0.9 : 0);
        if (f < 12) {
          caption(s, 2, 'ADD A MONSTER');
          s.cam.set([0, 1.15, 6.4], [0, 1.45, 0], 40);
        } else s.cam.set([0.45, 1.95, 4.35 - (f - 12) * 0.02], [0.4, 1.94, 0], 30);
        if (f >= 17) caption(s, 3, 'RUB OUT ANY MISTAKES');
      },
      cues: [on(2, (s) => s.sfx('slam', 0.8).cam.shake(0.6)), on(5, (s) => s.sfx('roar', 0.8, 1.3).cam.shake(0.3)), on(17, (s) => s.sfx('steam', 0.7, 0.8))],
    },

    // 4. It has a rubber. Everything goes: the sun, the house, the words, and him. A blank page; the crayon
    // comes to rest on it. THE END.
    {
      beats: 6,
      start(s) {
        s.only(s.page, s.wax.mesh, s.hero, s.brute, s.rubber);
        ready(s, -1.25, 0);
        Object.assign(s.brute, { y: 0, z: 0.55, yaw: -1, color: [1.5, 0.75, 0.65], pitch: 0.3, roll: 0, scale: 1, sx: 1, sy: 1, sz: 1, walk: 0.001 });
      },
      play(s, t) {
        const f = frame(t);
        const h = s.hero;
        s.cam.set([0, 1.15, 6.4], [0, 1.45, 0], 40);
        const X = [4.9, 4.2, 3.4, 2.7, 1.9, 1.2, 0.5, -0.3, -1.1, -1.6, -0.9, -1.7, -1.1, -2.6, -4.2, -6, -8]; // where the rubber is: back and forth over him
        const x = X[Math.min(f, X.length - 1)];
        s.rubber.position.set(x, f % 2 ? 0.05 : 0, 1.1);
        s.rubber.rotation.set(0, f % 2 ? 0.1 : -0.02, f % 2 ? 0.13 : 0.06);
        s.brute.x = x + 1.9;
        s.brute.phase = f * 1.6;
        smarten(s, s.brute, f);
        // as far left as it has been: what is right of that, on the screen, has gone
        const least = Math.min(...X.slice(0, f + 1)) - 0.8;
        const edge = least / unit(s, 5.3);
        world(s, f, (q) => q / unit(s, 6.4 + FAR) < edge);
        caption(s, 3, 'RUB OUT ANY MISTAKES', edge);
        crumbs(s, least + 1.6);
        const gone = f >= 9;
        h.visible = !gone;
        h.pos.x = held(f, [[0, -1.25], [5, -1.4], [6, -1.55], [7, -1.7], [8, -1.8]]);
        h.pos.y = f >= 5 && f % 2 ? 0.12 : 0;
        h.yaw = held(f, [[0, 0.3], [3, 1.2], [5, -1]]);
        const laugh = { armR: 1, sprR: 0.2, elbR: 2.2, armL: 0.4, sprL: 0.3, elbL: 1.5, lean: f % 2 ? -0.1 : 0.25, head: f % 2 ? -0.3 : 0.2 };
        act(h, f, [[0, laugh], [3, { armR: 0.3, armL: 0.3, sprL: 0.3, sprR: 0.3, head: -0.2, lean: -0.2 }], [5, RUN[(f + 1) % 2]]]);
        // all that is left of him, bouncing out from under it
        s.crayon.visible = gone;
        const [cx, cy, a] = held(f, [[9, [-0.7, 2.6, 0.6]], [10, [0.1, 3, 2]], [11, [1, 2.7, 3.4]], [12, [1.7, 1.5, 4.8]], [13, [2.1, 0.1, 5.9]], [14, [1.8, 0.6, 7]], [15, [1.4, 0.1, 6.4]], [16, [1.2, 0.13, TAU]]]);
        put(s.crayon, V(cx, cy, 1.6), [Math.cos(a), f < 16 ? Math.sin(a) : 0.02, 0.25]);
        if (f >= 17) theEnd(s.ink);
      },
      cues: [on(9, (s) => s.sfx('poof', 0.7))],
    },

    // 5. The crayon has not finished. It gets up, strikes out THE END, and draws him back, starting with the
    // eyebrows.
    {
      beats: 5,
      start(s) {
        s.only(s.page, s.wax.mesh, s.hero, s.crayon);
        ready(s, 0, 0);
      },
      play(s, t) {
        const f = frame(t);
        const h = s.hero;
        const near = ease.io(span(t * FPS, 6, 9));
        if (f < 17) s.cam.set([0, lerp(1.15, 0.9, near), lerp(6.4, 4.5, near)], [0, lerp(1.45, 1.12, near), 0], lerp(40, 34, near));
        else s.cam.set([0.25, 1.35, 2.5 - (f - 17) * 0.05], [-0.08, 1.45, 0], 34);
        // the words, until they have been struck out and have dropped off the page
        const zig = [-34, 3, 30, 16, -28, 8, 34, 18, -24, 17, 28, 1, -30, 13, 32, 9].slice(0, clamp((f - 2) * 4, 0, 16));
        if (f < 9) {
          const drop = held(f, [[0, 0], [7, -14], [8, -52]]);
          // behind the crayon while it is at them, and in front of the page as they fall
          (f < 7 ? s.back : s.ink).at(0, drop, { rot: drop * 0.006 }, (L) => {
            theEnd(L);
            smear(L, zig, 5.5, 5);
          });
        }
        crumbs(s);
        // two eyebrows; the eyes; the teeth; the head and the hair; and the rest
        const back = f >= 14;
        const him = doodle({ cross: true });
        const n = held(f, [[0, 0], [7, 1], [8, 2], [9, 6], [10, 7], [11, 9], [12, 15], [13, 99], [14, 0]]);
        const [x, y] = s.wax.draw(sheet(0, 0.88, 0), { strokes: him.strokes.slice(0, n), len: him.len }, 1, { boil: f });
        s.crayon.visible = !back;
        if (f < 3) put(s.crayon, V(1.2 - (f % 2) * 0.06, f < 2 ? 0.13 : 0.5, 1.6), held(f, [[0, [1, 0.02, 0.25]], [1, [1, 0.35, 0.25]], [2, [0.2, 1, 0.2]]]));
        else if (f < 7) put(s.crayon, through(s, ...zig.slice(-2), 5), [0.7, 0.5, 0.7]);
        else put(s.crayon, V(x, y + 0.88, 0.05), [0.7, -0.4, 0.6]);
        if (f === 14 || f === 15) s.wax.draw(sheet(0, 1.05, -0.5), pow(ORANGE, 0.09, 0, 0, 1 + (f - 14) * 0.25, 1.45 + (f - 14) * 0.35, 22));
        solid(h, back ? null : []);
        h.pos.y = f === 14 ? 0.12 : 0;
        act(h, f, [
          [0, {}],
          [14, { armL: 2.2, sprL: 1, armR: 2.2, sprR: 1, legL: 1.4, kneeL: 1.6, legR: 0.1 }],
          [15, { armL: 0.4, sprL: 0.9, elbL: 0.7, armR: 1.5, sprR: 0.1, elbR: 0.05, lean: 0.28, splay: 0.35, legL: 0.3, legR: 0.1, kneeL: 0.5, kneeR: 0.4, head: 0.1 }],
          [17, { armL: 0.4, sprL: 0.9, elbL: 0.7, armR: 1.1, sprR: 0.25, elbR: 1.5, lean: 0.15, head: 0.12 }],
        ]);
      },
      after(s, t) {
        if (frame(t) >= 14) scowl(s);
      },
      cues: [on(8, (s) => s.sfx('frost', 0.5, 0.9)), on(14, (s) => s.sfx('pad', 0.7)), on(15, (s) => s.sfx('slam', 0.7, 1.3).cam.shake(0.5))],
    },

    // 6. If one of him is not enough, he draws another, and another; and there is no stopping them. Going back
    // to see them all, we pass the monsters, who can count.
    {
      beats: 4,
      start(s) {
        const few = s.horde.slice(0, 5);
        s.only(s.page, s.wax.mesh, s.hero, s.brute, few);
        ready(s, 0, 0);
        few.forEach((m, i) => Object.assign(m, { x: [-3.6, -2.3, -4.9, 1.5, 5][i], z: [4.6, 5, 4.2, 5.2, 5][i], yaw: PI, pitch: 0, roll: 0, walk: 0 }));
        Object.assign(s.brute, { x: 3.1, z: 4, yaw: PI + 0.35, color: null, pitch: 0, roll: 0, walk: 0 });
      },
      play(s, t) {
        const f = frame(t);
        crowd(s, f);
        for (const m of [s.brute, ...s.horde]) {
          m.y = held(f, [[0, 0], [12, 0.45], [13, 0.3], [14, 0]]);
          if (f >= 12 && m.visible) s.wax.draw(sheet(m.x, m.y + m.h * 1.05, m.z), pow(NAVY, 0.07, 0, 0, 0.3, f % 2 ? 0.8 : 0.7, 5, 0.5, PI - 0.5));
        }
        const busy = { armL: 0.3, sprL: 0.8, elbL: 1, splay: 0.25 };
        act(s.hero, f < 4 ? f : 4 + (f % 4), [
          [0, { ...busy, armR: 1.7, sprR: 0.9, elbR: 0.3, twist: -0.6 }],
          [4, { ...busy, armR: 1.6, sprR: 1.5, twist: -0.4, legL: 0.2, kneeL: 0.3 }],
          [6, { ...busy, armR: 1.6, sprR: -0.5, twist: 0.5, legR: 0.2, kneeR: 0.3 }],
        ]);
        s.wrist = 1.3;
        const k = ease.io(span(t * FPS, 3, 14));
        s.cam.set([0, lerp(1.1, 4.2, k), lerp(4.6, 11.4, k)], [0, lerp(1.1, 0.8, k), lerp(0, -4, k)], 36);
      },
      after: (s) => scowl(s),
    },

    // 7. The monsters run for it, with him on the big one's shoulders and the crowd bowling the rest over from
    // behind. He jumps for the lens, and scribbles it out.
    {
      beats: 4,
      start(s) {
        s.only(s.page, s.wax.mesh, s.hero, s.brute, s.horde);
        ready(s, 0, 0);
        Object.assign(s.brute, { x: 0, color: null, pitch: 0.1, walk: 0.001 });
      },
      play(s, t) {
        const f = frame(t);
        const h = s.hero;
        const b = s.brute;
        const go = f * 0.95; // not so many whole lines of the page, or they would seem to stand still
        // they come round on both sides of him, and some of them clean over the top
        crowd(s, 99 + f, (c) => [Math.sign(c.x) * 1.5 + c.x * 0.75, c.step === 1 && c.row > 1 ? hop(((f + c.row * 3) % 8) / 8, 1.6) : 0, go + c.z * 0.6 + 0.5]);
        b.z = go;
        b.y = f % 2 ? 0.2 : 0;
        b.yaw = f % 4 < 2 ? 0.12 : -0.12;
        b.roll = f % 2 ? 0.07 : -0.07;
        b.phase = f * 2.2;
        smarten(s, b, f);
        h.pos.set(0, held(f, [[0, 2.45 + b.y], [10, 2.2], [11, 1.3], [12, 0.6]]), go + held(f, [[0, -0.1], [10, 1.4], [11, 3.4], [12, 4.6]]));
        act(h, f, [
          [0, { armR: 1.5, sprR: 0.15, armL: 0.6, sprL: 1.3, elbL: 0.5, splay: 0.5, legL: 0.15, legR: 0.15, kneeL: 0.4, kneeR: 0.4, lean: 0.2, twist: 0.15 * (f % 2) }],
          [10, { armR: 2.6, elbR: 0.6, armL: 1.2, sprL: 1.2, legL: 1.3, kneeL: 1.6, legR: 0.6, kneeR: 1.4, lean: 0.4 }],
          [11, { armR: 2.4, sprR: 0.3, elbR: 0.1, armL: 0.8, sprL: 1.2, legL: 1.1, kneeL: 1.5, legR: -0.6, kneeR: 1, lean: 0.5, head: -0.3 }],
        ]);
        s.wrist = 1.4;
        for (const m of s.horde) {
          const i = m.n;
          const q = Math.max(0, f - 1 - ((i * 5) % 14)) / FPS; // how long since it was run down
          m.walk = q ? 0 : 0.001;
          m.phase = f * 2 + i;
          m.x = (i % 2 ? 1 : -1) * (1.6 + hash(i) * 2.8 + 4 * q);
          m.y = q ? q * (13 - 15 * q) : (f + i) % 2 ? 0.15 : 0;
          m.z = go + 1.2 + hash(i + 0.7) * 3 - 3 * q;
          m.yaw = (hash(i + 0.1) - 0.5) * 0.6;
          m.pitch = -q * 9;
          m.roll = q * (hash(i + 0.2) - 0.5) * 14;
          m.visible = m.y > -1;
        }
        s.cam.set([0, 1.5, go + 7], [0, 2.3, go], 48);
        const w = s.ink.w + 6;
        if (f >= 12) smear(s.ink, Array.from({ length: 19 }, (_, i) => [i % 2 ? w : -w, 52 - i * 5.8]).flat().slice(0, (f - 11) * 10), 13, f);
      },
      after: (s) => scowl(s),
      cues: [...Array.from({ length: 9 }, (_, i) => on(i + 1, (s) => s.sfx('kill', 0.6, 0.8 + i * 0.07))), on(10, (s) => s.sfx('twirl', 0.8))],
    },
  ],

  // One tune all the way through, the kind that is sung across a playground: G E, G A G E. The lesson has it on a
  // musical box, and the bell cuts it off; he finishes it, on the kazoo; it is rubbed out along with him; and it
  // comes back as a round, a voice for each of him that he draws, and then as a march. A sixteenth is one drawing.
  score(m) {
    const [draw, sits, monster, rubber, back, copies, charge, card] = [0, 1, 2, 3, 4, 5, 6, 'splash'].map((i) => m.shot(i));
    /** `n` strokes of a pen, this way and that; a crayon is lower. */
    const strokes = (at, n, vol, p = 1) => {
      for (let i = 0; i < n; i++) m.hit('brush', at + i / 4, vol * (i % 2 ? 0.7 : 1), p * (i % 2 ? 1.3 : 1) * (0.9 + hash(at + i) * 0.2));
    };

    // the lesson, very neat; and the bell, and the biro thrown down
    m.seq('musicbox', draw, 'G5 E5 . G5 A5 G5', { vol: 0.9 });
    m.seq('pizz', draw, 'C3 E4+G4 G3 E4+G4 C3 E4+G4', { vol: 0.55 });
    strokes(draw, 11, 0.6);
    m.hit('scratch', draw + 2.75, 0.5, 1.5);
    for (let i = 0; i < 8; i++) m.hit('anvil', draw + 2.75 + i / 8, 0.5 - i * 0.02, 2);
    m.hit('snap', draw + 3.25, 0.8, 0.7).hit('rim', draw + 3.5, 0.5, 0.8).hit('rim', draw + 3.75, 0.3, 0.9).hit('rim', draw + 4, 0.15);
    // a blink; the tune's first two notes, for a look to the left and a look to the right; oh
    m.hit('tick', draw + 3.75, 1, 0.8).hit('tick', draw + 4);
    m.seq('pizz', draw + 4.25, 'G4 . E4 . F#4+C5 <F#4+C5 F#4+C5', { step: 0.25, vol: 0.8 });

    // he is up, and has the pen: the rest of the tune, and a bass that walks as soon as there are legs to do it on
    m.hit('pop', sits + 0.25, 1, 0.8).note('pizz', sits + 0.25, 'C4+E4+G4', 0.5, 0.8).hit('rim', sits + 1, 0.6);
    strokes(sits + 1.25, 6, 0.8, 0.9);
    m.seq('kazoo', sits + 1, 'F5 D5 . F5 G5 F5 D5 -', { vol: 1.1 });
    m.seq('pizz', sits + 2.5, 'G2 B2 D3 F3 G3', { vol: 0.8 });
    m.hit('stomp', sits + 4, 0.8).hit('snap', sits + 4.25, 0.5, 0.6);
    strokes(sits + 4.25, 3, 1, 0.6);
    m.seq('musicbox', sits + 4.25, 'G5 B5 D6', { step: 0.25, vol: 0.7 });
    m.note('kazoo', sits + 5, 'E5+G5', 0.8, 0.8).note('brass', sits + 5, 'C4+E4+G4+C5', 0.8, 0.8).note('musicbox', sits + 5, 'C6+E6', 1, 0.5).note('tuba', sits + 5, 'C3', 0.6, 0.8);
    m.hit('crash', sits + 5, 0.35).hit('snare', sits + 5, 0.6);

    // down it comes, on the note that is furthest from the tune
    m.seq('pizz', monster, 'C6 A5 F#5 D#5', { step: 0.125, vol: 0.7 });
    m.hit('boom', monster + 0.5, 0.8).hit('stomp', monster + 0.5, 1.2).hit('crash', monster + 0.5, 0.4);
    m.note('tuba', monster + 0.5, 'C2+F#2', 0.6).note('tuba', monster + 1.25, 'C2+F#2', 0.5, 0.8);
    // the tune at twice the speed while he scribbles; what he has drawn is French; and it does not like it
    strokes(monster + 1.75, 5, 1.3, 0.6);
    m.seq('kazoo', monster + 1.75, 'G5 E5 G5 A5 G5', { step: 0.25, vol: 1.1 });
    m.seq('accordion', monster + 3, 'C5+E5 - B4+D#5 C5+E5 A4+C5', { step: 0.25 });
    m.seq('pizz', monster + 3, 'A2 E3+A3+C4 E2', { vol: 0.8 });
    m.hit('scratch', monster + 4.25, 1.2, 0.8).note('braam', monster + 4.25, 'F#1', 0.7, 0.6);
    m.seq('timpani', monster + 4.25, '<F#2 <F#2 F#2', { step: 0.25, vol: 0.4 });

    // rub, rub, rub; the musical box has gone into the minor, and has notes missing
    for (let i = 0; i < 12; i++) m.hit('scratch', rubber + i / 4, 0.45, i % 2 ? 0.6 : 0.5);
    m.seq('kazoo', rubber, 'G5 E5 G5', { step: 0.25, vol: 0.6 });
    m.seq('musicbox', rubber + 1, 'G5 Eb5 . <Ab5', { step: 0.25, vol: 0.8 });
    m.seq('pizz', rubber + 1.25, 'C4 Eb4 F#4 A4', { step: 0.25, vol: 0.9 });
    m.hit('snap', rubber + 3.25, 0.6).hit('rim', rubber + 3.75, 0.4).hit('rim', rubber + 4, 0.2);
    // the three chords on the hall piano that mean you may all sit down
    m.note('honky', rubber + 4.25, 'C3+G4+C5+E5', 0.5, 0.6).note('honky', rubber + 4.75, 'G2+F4+B4+D5', 0.5, 0.6).note('honky', rubber + 5.25, 'C3+E4+G4+C5', 1.5, 0.7);

    // who said so? struck out, piano and all
    m.hit('rim', back, 0.3).hit('rim', back + 0.25, 0.4).hit('pop', back + 0.5, 0.5, 1.3);
    [1, 1.3, 0.9, 1.4].forEach((p, i) => m.hit('scratch', back + 0.75 + i / 4, 1.2, p));
    m.note('honky', back + 0.75, 'B3+C4+C#4', 0.3).note('honky', back + 1.25, 'F4+F#4+G4', 0.3);
    m.hit('thump', back + 2.25, 0.7).hit('crash', back + 2.25, 0.25);
    // one eyebrow, the other, and the rest of him
    m.seq('tuba', back + 1.75, 'G2 G2', { step: 0.25 });
    m.hit('scratch', back + 1.75, 0.9, 0.7).hit('scratch', back + 2, 0.9, 0.6);
    strokes(back + 2.25, 5, 1.2, 0.7);
    m.seq('pluck', back + 2.25, 'G4 A4 B4 D5 F5', { step: 0.25 });
    m.drums(back + 2.25, { snare: 'ooxxx' }, { vol: 0.6 });
    m.riser(back + 1.75, 1.75, 0.5);
    m.note('kazoo', back + 3.5, 'G4+B4+D5+F5', 0.4, 0.8).note('brass', back + 3.5, 'G3+D4+F4+B4', 0.4, 0.9);
    m.hit('pop', back + 3.5, 1, 0.7).hit('crash', back + 3.5, 0.6).hit('stomp', back + 3.75, 1.3).hit('boom', back + 3.75, 0.6);
    m.drums(back + 4.25, { snare: 'oxX' }, { vol: 0.8 });

    // another of him, and another part; and a pop for every row of them
    m.seq('kazoo', copies, 'G5 E5 . G5 A5 G5 E5 .');
    m.seq('kazoo', copies + 1, 'E5 C5 . E5 G5 E5', { vol: 0.9 });
    m.seq('square', copies + 2, 'C6 G5 . C6', { vol: 0.8 });
    m.seq('tuba', copies, 'C3 . G2 . C3 . G2 G2', { vol: 0.8 });
    m.seq('accordion', copies + 1, '. E4+G4+C5 . E4+G4+C5 . E4+G4+C5', { gate: 0.5, vol: 0.8 });
    m.drums(copies, { stomp: 'o... x... x... X...', snare: '..o...x...x.xxxx', hat: '....x.x.x.x.x.x.' }, { vol: 0.8 });
    for (let i = 0; i < 9; i++) m.hit('pop', copies + 0.75 + i / 4, 0.35 + i * 0.03, 0.7 + i * 0.1);
    m.note('whistle', copies + 3, 'B5+F6', 0.4, 0.5); // the monsters
    m.riser(copies, 4, 0.5);

    // all of them, and somebody cheering
    m.seq('kazoo', charge, 'A5 F5 . A5 C6 A5 B5 D6', { vol: 0.95 });
    m.seq('kazoo', charge, 'F5 C5 . F5 A5 F#5 G5 B5', { vol: 0.8 });
    m.seq('brass', charge, 'A4 F4 . A4 C5 A4 B4 D5', { vol: 1.1 });
    m.seq('tuba', charge, 'F2 . A2 . F#2 . G2 G2');
    m.seq('accordion', charge, '. F4+A4+C5 . F4+A4+C5 . F#4+A4+C5 . F4+G4+B4', { gate: 0.5 });
    m.drums(charge, { kick: 'X...X...X...X...', stomp: 'x...x...x...x...', snare: '..x...x...x.xxxx', hat: 'x.x.x.x.x.x.x.x.' });
    m.hit('crash', charge, 0.8).air(charge, 7, 1300, 1.2).riser(charge + 1, 3, 0.6);
    for (let i = 0; i < 9; i++) m.hit('tom', charge + (i + 1) / 4, 0.4, 1 + hash(i));
    for (let i = 0; i < 4; i++) m.hit('scratch', charge + 3 + i / 4, 1.2, i % 2 ? 0.9 : 0.7);

    // the card: the band comes down on it, waits for the letters, and shouts the line
    m.hit('impact', card).hit('crash', card).hit('scratch', card, 0.9, 0.5);
    m.note('brass', card, 'C3+G3+C4+E4+G4', 1.6, 0.9).note('kazoo', card, 'C5+E5+C6', 1.6, 0.7).note('musicbox', card, 'C6+E6+G6', 2, 0.4).note('tuba', card, 'C2', 1.6);
    m.drums(card + 2.25, { snare: 'xxX' }, { vol: 0.6 });
    for (const [b, top, low, len] of [[3, 'C5+E5+G5', 'C3', 0.4], [3.5, 'D5+F5+B5', 'G2', 0.4], [4, 'E5+G5+C6', 'C2', 1.2]]) {
      m.note('kazoo', card + b, top, len, 0.8).note('brass', card + b, top, len, 0.6).note('tuba', card + b, low, len);
      m.hit('stomp', card + b).hit('clap', card + b, 0.9);
    }
    m.hit('crash', card + 4, 0.7);
    // SEE ME! And what he says to that
    strokes(card + 6, 8, 1.4, 1.4);
    m.seq('kazoo', card + 8.5, 'G5 E5 . G5 A5 G5 E5', { step: 0.25, vol: 1.2 });
  },

  // He slides in along the line he is drawing under his own name, the crowd behind him. The teacher has a word
  // to say about it, and he puts out his tongue.
  splash: {
    len: 4.4,
    side: 1,
    yaw: -0.9,
    pose: LUNGE,
    look3: [0.35, 0, 0],
    cam: { fov: 32, dist: 4.2, aim: 0.8, up: 0.9 },
    colors: { bg: PAPER, bg2: PAPER, slab: 0xffcc38, slab2: 0xffcc38, name: 0xffffff, name2: 0xffe3b8, edge: NAVY, band: NAVY, tag: 0xffffff },
    pattern(L) {
      // filled in with the flat of a crayon: the paper shows through
      for (let i = 0; i < 70; i++) {
        const y = lerp(-54, 44, hash(i));
        const x = 4 + y * 0.327 + hash(i + 0.2) * L.w * 1.1;
        const l = 6 + hash(i + 0.4) * 26;
        L.stroke(x, y, x + l * 0.327, y + l, 0.25 + hash(i + 0.6) * 0.5, PAPER, { alpha: 0.4 });
      }
    },
    start(s, hero) {
      hero.onPose = (r) => {
        r.crayon.rotation.x = 1.4;
        r.crayon.scale.z = 1 / r.foreR.scale.y; // his arm may stretch, but not the crayon in it
      };
      s.wax.mesh.visible = true;
      s.wax.light(s.grade);
      this.size = s.ink.w < 62 ? 22 : 27; // in a narrow window the words are at the foot of the card, and all three lines have to fit
    },
    play(s, t) {
      const f = frame(t);
      const h = s.star;
      h.pos.x = held(f, [[0, -2.4], [1, -1.5], [2, -0.8], [3, -0.3], [4, -0.08], [5, 0]]);
      h.pose({ ...LUNGE, elbL: f >= 34 && f % 2 ? 1.1 : 0.3 }, 1, 40);
      h.hand('R', V(h.pos.x - 0.72, 400.42, 0.4), { space: 'world', stretch: 2 });
      s.wax.wipe();
      for (let i = 0; i < 13; i++) {
        const [x, y, z] = i < 6 ? [i, 0.85, -1.7] : [i - 6.5, 1.25, -2.8]; // six, and seven behind them
        const up = Math.abs(((f + i * 3) % 4) - 2) * 0.1;
        s.wax.draw(sheet(x * 0.8 - 0.75, 400 + y + up, z, (hash(i) - 0.5) * 0.3), CROWD[1 + ((i * 3) % 4)][(f + i) % 4]);
      }
    },
    back(L, t, s) {
      // the page the words are on: its rules and its margin, up to where it has been coloured in
      for (let y = -45; y < 54; y += 8) L.stroke(-L.w, y, y * 0.33 - 4, y, 0.35, RULE);
      L.stroke(-L.w + 5, -50, -L.w + 5, 50, 0.5, MARGIN);
      // The words are laid out next (../splash.js), by how wide `L` is: a line this long would run to the edge of the
      // screen, so they are told it is narrower; and in a narrow window they would run off the bottom, so they are raised.
      L.w *= 0.93;
      if (s.ink.w < 62) s.ink.m[5] = 4;
    },
    front: (F, t, s) => (s.back.w /= 0.93),
    after(s, t) {
      const L = s.back;
      const { crayon } = s.star.rig;
      scowl(s, s.star, frame(t) >= 34);
      crayon.updateWorldMatrix(true, false);
      const tip = V(0, 0, TIP).applyMatrix4(crayon.matrixWorld).project(s.camera);
      smear(L, [-L.w - 4, tip.y * 50 - 5, tip.x * L.w, tip.y * 50], 5, 3);
      L.at(-L.w * 0.865, 34, { rot: 0.1, scale: Math.min(1.35, L.w * 0.0152) }, () => trace(SEE_ME, span(t, 2.2, 3), {}, (x0, y0, x1, y1, w, c) => L.stroke(x0, y0, x1, y1, w, c)));
    },
  },
};
