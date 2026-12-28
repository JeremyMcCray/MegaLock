// Hush's film: one knock-knock joke, told twice. The first time the house will not play, and Natter
// dies on stage. Then the light goes out, something knocks in the dark, and this time they ask.

import * as THREE from 'three';
import { P, GEO } from '../../geo.js';
import { key, span, ease, lerp, arc, wob, clamp, mix, V, PI, TAU } from '../kit.js';
import { MOODS, mood } from '../looks.js';
import { measure } from '../type.js';

const BPM = 138;
const B = 60 / BPM; // a beat (s)
const INK = 0x1c0a18;
const PAPER = 0xfffaee;
const CREAM = 0xfff0cc;
const PINK = 0xffb0c8;
const GOLD = 0xd9a441;
const RED = 0xa01c34;
const STAGE = 1; // how high the boards are over the floor of the house (m)
const STOOL = 0.68; // and the seat of the stool over the boards
const LAMP = [4.8, 10.2, 20]; // the follow spot, at the back of the house
const POOL = [-0.05, STAGE + 0.9, 0]; // and what it lights: her, on the stool

// ------------------------------------------------------------------ the theatre

/** A sheet of `across` by `down` squares, from its top left corner: put(i, j) is where each corner goes and its colour, [x, y, z, colour]. */
function sheet(across, down, put) {
  const g = new THREE.PlaneGeometry(1, 1, across, down);
  const { position } = g.attributes;
  const color = position.clone();
  for (let n = 0; n < position.count; n++) {
    const [x, y, z, c] = put(n % (across + 1), Math.floor(n / (across + 1)));
    position.setXYZ(n, x, y, z);
    color.setXYZ(n, c.r, c.g, c.b);
  }
  g.computeVertexNormals();
  return g.setAttribute('color', color);
}

/** The curtain, in fifteen folds, with a gold fringe. */
function curtain() {
  const dark = mix(GOLD, 0x000000, 0.55);
  const rows = [[6, RED], [0.2, RED], [0.2, dark], [0.16, dark], [0.16, GOLD], [0, GOLD]];
  return sheet(120, 5, (i, j) => {
    const u = i / 120;
    const [y, color] = rows[j];
    const fold = Math.cos(u * 15 * TAU + Math.sin(u * 23) * 0.8) * 0.5 + 0.5;
    return [(u - 0.5) * 10.4, y, fold * 0.2, new THREE.Color(color).multiplyScalar(0.22 + 0.78 * fold ** 1.4)];
  });
}

/** The beam of the follow spot, as it looks from the stage: a flat fan of light, all of it beyond her, so that she stands dark against it. */
function beam() {
  const down = V(-8.6, -11.1, -17.7); // from the lamp to under the boards, out of sight
  const across = V(4.6, -5.5, 0); // half its width there
  const g = sheet(28, 8, (i, j) => {
    const u = i / 14 - 1;
    const v = (1 - u * u) ** 2 * (0.9 + 0.1 * Math.sin(i * 2.4)) * lerp(0.8, 0.08, (j / 8) ** 0.6);
    return [...V().addScaledVector(down, j / 8).addScaledVector(across, (u * j) / 8), new THREE.Color(v, v, v)];
  });
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffdca6, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
}

/** The boards, the front of the stage, and a pillar at each side of the curtain. */
function stageParts() {
  const p = [P(GEO.box, 0x4a1620, 0, STAGE / 2 - 0.05, 2.85, 15, STAGE - 0.1, 0.1), P(GEO.box, GOLD, 0, STAGE - 0.06, 2.93, 15, 0.09, 0.1)];
  for (let i = 0; i < 30; i++) p.push(P(GEO.box, mix(0x8a5230, 0x5e3420, ((i * 7) % 11) / 11), (i - 14.5) * 0.5, STAGE - 0.05, -0.2, 0.475, 0.1, 6));
  for (const s of [1, -1]) {
    p.push(P(GEO.box, 0x35101c, s * 5.6, STAGE + 3, -2, 1.7, 6, 0.6), P(GEO.box, GOLD, s * 5.6, STAGE + 0.25, -1.7, 1.9, 0.5, 0.4), P(GEO.oct, GOLD, s * 5.6, STAGE + 2.6, -1.68, 0.5, 1.1, 0.1));
    for (const [x, w] of [[4.82, 0.14], [5.2, 0.05], [6, 0.05], [6.38, 0.14]]) p.push(P(GEO.box, GOLD, s * x, STAGE + 3, -1.66, w, 6, 0.12));
  }
  return p;
}

/** The lamps along the front of it. */
function footParts() {
  const p = [];
  for (let i = -7; i <= 7; i++) p.push(P(GEO.cyl, 0x3a1a10, i * 0.8, STAGE + 0.06, 2.72, 0.3, 0.14, 0.2), P(GEO.ico, 0xffd890, i * 0.8, STAGE + 0.14, 2.62, 0.15, 0.13, 0.13, { glow: 1.6 }));
  return p;
}

function stoolParts() {
  const p = [P(GEO.cyl12, 0x7a1626, 0, STOOL - 0.03, 0, 0.42, 0.06, 0.42), P(GEO.cyl12, 0x9a6a3c, 0, STOOL - 0.08, 0, 0.4, 0.05, 0.4)];
  for (let a = PI / 4; a < TAU; a += PI / 2) {
    p.push(P(GEO.box, 0x9a6a3c, Math.sin(a) * 0.18, STOOL / 2 - 0.05, Math.cos(a) * 0.18, 0.045, STOOL - 0.08, 0.045, null, -0.16 * Math.cos(a), 0, 0.16 * Math.sin(a)));
    p.push(P(GEO.box, 0x7a5230, Math.sin(a + PI / 4) * 0.15, 0.17, Math.cos(a + PI / 4) * 0.15, 0.3, 0.03, 0.03, null, 0, a + PI / 4, 0));
  }
  return p;
}

/** Seat `i` of row `j`: where whoever sits in it sits. */
const seatAt = (i, j) => [(i - 4 + (j % 2 ? 0.5 : 0)) * 1.16, j * 0.34 + 0.45, 6.2 + j * 1.5];
const HERS = seatAt(4, 0); // the empty one

function seatParts() {
  const p = [];
  for (let j = 0; j < 6; j++) {
    p.push(P(GEO.box, 0x1a0a12, 0, j * 0.34 - 0.25, 6.2 + j * 1.5, 14, 0.5, 1.5));
    for (let i = 0; i < 9; i++) {
      const [x, y, z] = seatAt(i, j);
      p.push(P(GEO.box, RED, x, y - 0.06, z - 0.05, 0.94, 0.14, 0.62), P(GEO.box, 0x86162c, x, y + 0.33, z + 0.32, 0.94, 0.8, 0.12, null, 0.1), P(GEO.cyl, 0x86162c, x, y + 0.73, z + 0.36, 0.66, 0.12, 0.5, null, PI / 2 + 0.1), P(GEO.box, 0x4a2a1a, x, y - 0.25, z, 0.8, 0.4, 0.5));
      for (const s of [1, -1]) p.push(P(GEO.box, GOLD, x + s * 0.52, y + 0.15, z + 0.02, 0.09, 0.08, 0.66), P(GEO.box, 0x4a2a1a, x + s * 0.52, y - 0.15, z + 0.06, 0.07, 0.6, 0.5));
    }
  }
  return p;
}

// ------------------------------------------------------------------ the lights

const HOUSE = mood(MOODS.void, {
  sun: { intensity: 0 },
  hemi: { sky: 0xb05070, ground: 0x5a2030, intensity: 2.6 },
  fill: { color: 0x8a5a7a, intensity: 0.4 },
  fog: { density: 0 },
  exposure: 1.05,
  grade: { saturation: 1.08, contrast: 1.04, vignette: 0.45 },
  bloom: { strength: 0.45 },
});
const OUT = mood(HOUSE, { hemi: { intensity: 0.02 }, fill: { intensity: 0 } });

/** Aim a lamp: from, at, half how wide (radians), how strong. */
function aim(l, from, at, angle, power) {
  l.from.set(...from);
  l.at.set(...at);
  l.light.angle = angle;
  l.power = power;
}

/** The house lit, or dark; and the second lamp, that finds the edges of things. */
function lights(s, on, { from = [0, STAGE + 1.6, 2], at = [0, 1, 9], angle = 1.15, power = 2.4, color = 0xffa870 } = {}) {
  s.light(on ? HOUSE : OUT);
  s.foot.visible = on;
  aim(s.side, from, at, angle, on ? power : 0);
  s.side.color.set(color);
}

// ------------------------------------------------------------------ on the picture

/** Where a point of the set is on the screen, in the lettering's units, once the lens is where this frame has it: [x, y]. */
function onScreen(s, p) {
  s.cam.apply(s.camera, 0, s.ink.w, 50);
  const { x, y } = V(...p).project(s.camera);
  return [x * s.ink.w, y * 50];
}

/** A pair of eyes in the dark at (x, y), `r` big. open: 0..1, of as `wide` as they go; lx ly: where they look (-1..1); one: a single eye. */
function eyes(L, x, y, r, { open = 1, wide = 1, lx = 0, ly = 0, slant = 0, white = CREAM, iris = null, gap = 1.35, one = false }) {
  if (open <= 0.02) return;
  for (const q of one ? [0] : [-1, 1]) {
    const cx = x + q * r * gap;
    const lid = (px) => r * 1.15 * (2 * open * wide - 1) + q * px * slant; // whatever is over this line is shut
    const disc = (color, ox, oy, size, narrow = 1) => {
      const p = [];
      for (let a = 0; a < TAU - 0.01; a += TAU / 22) {
        const px = ox + Math.cos(a) * size * narrow;
        p.push(cx + px, y + Math.max(-r * 1.2, Math.min(oy + Math.sin(a) * size * 1.12, lid(px))));
      }
      L.poly(p, color);
    };
    disc(white, 0, 0, r);
    if (iris !== null) disc(iris, lx * r * 0.45, ly * r * 0.4, r * 0.66);
    disc(INK, lx * r * 0.45, ly * r * 0.4, r * (iris === null ? 0.46 : 0.34), one ? 0.42 : 1);
  }
}

// the sorts of eyes there are in this house: a grub's, a spitter's, a skitter's and a shade's; the heckler's; and the small one's
const SORTS = [{}, { white: 0xffc4da, gap: 1.25 }, { one: true, white: 0xffd24a }, { white: 0xff6a4a, slant: 0.7, wide: 0.6, gap: 1.5 }];
const CROSS = { white: 0xffd49a, slant: 0.8, wide: 0.72, big: 2 };
const TINY = { white: 0xffdce6, big: 0.62, gap: 1.6 };
/** Everybody's, row behind row up the picture. */
const WATCHERS = [];
for (let j = 0; j < 6; j++) {
  const gap = 17 - j * 1.5;
  for (let i = -8; i <= 8; i++) {
    const n = Math.floor(Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43758.5)) % 40;
    const sort = j === 1 && i === -1 ? CROSS : j === 0 && i === 1 ? TINY : SORTS[[0, 1, 0, 2, 0, 3, 1, 2][n % 8]];
    WATCHERS.push({ i, j, sort, x: (i + (j % 2 ? 0.5 : 0) + ((n % 5) - 2) * 0.06) * gap, y: j * 8.2 + (n % 3) * 0.9, r: (2.5 - j * 0.26) * (sort.big || 1) });
  }
}
/** The house in the dark, its front row `y` up the picture. doing(w): what a pair is up to, as eyes() takes it. */
const watchers = (L, y, doing) => WATCHERS.forEach((w) => eyes(L, w.x, y + w.y, w.r, { ...w.sort, ...doing(w) }));

/** `x` moved, if need be, so that something reaching `half` either side of it is in the picture whatever shape the window is. */
const inside = (L, x, half) => clamp(x, Math.min(0, half + 2 - L.w), Math.max(0, L.w - half - 2));
/** How far a window is from wide (0) to square (1), where the words have to be smaller. */
const square = (L) => clamp((78 - L.w) / 18, 0, 1);

/** One of Natter's lines, in a bubble at (x, y) with its tail to (mx, my). lines: [[text, when], ...]; crack: 0..1; fall: how far it has dropped. */
function bubble(L, x, y, mx, my, lines, t, { size, crack = 0, fall = 0, rot = 0.05 }) {
  const grown = ease.back(span(t, lines[0][1] - 0.05, lines[0][1] + 0.12));
  if (grown <= 0) return;
  size *= 1 - 0.22 * square(L);
  const w = Math.max(...lines.map(([text]) => measure(text, size, 0.6))) / 2 + size * 0.95;
  const h = size * (0.62 + 0.64 * lines.length);
  x = inside(L, x, w * 1.05);
  y += 9 * square(L); // up into the room there is over his head
  L.at(x, y - fall, { scale: grown, rot }, () => {
    const line = { line: INK, lineW: size * 0.11 };
    const edge = [];
    for (let i = 0; i < 16; i++) {
      const [c, q] = [Math.cos((i / 16) * TAU + 0.1), Math.sin((i / 16) * TAU + 0.1)];
      const n = 1 + ((i * 5) % 3) * 0.02;
      edge.push(Math.sign(c) * Math.abs(c) ** 0.62 * w * n, Math.sign(q) * Math.abs(q) ** 0.62 * h * n);
    }
    const a = Math.atan2(my - y, mx - x);
    const [c, q, b] = [Math.cos(a), Math.sin(a), size * 0.55];
    const tail = [c * w * 0.5 - q * b, q * h * 0.5 + c * b, mx - x, my - y, c * w * 0.5 + q * b, q * h * 0.5 - c * b];
    if (!fall) L.poly(tail, PAPER, line);
    L.poly(edge, PAPER, line);
    if (!fall) L.poly(tail, PAPER);
    lines.forEach(([text, at], i) => {
      const k = span(t, at - 0.04, at + 0.1);
      if (k > 0) L.text(text, 0, h - size * (1.7 + 1.28 * i), size, i === lines.length - 1 ? 0xb8203a : INK, { align: 'center', track: 0.6, each: () => ({ scale: lerp(1.7, 1, ease.out3(k)) }) });
    });
    const z = [0.5, 1.02, 0.2, 0.4, 0.36, 0.1, -0.06, -0.25, 0.08, -1.02]; // the way the crack runs
    for (let i = 0; i < crack * 8; i += 2) L.stroke(z[i] * w, z[i + 1] * h, z[i + 2] * w, z[i + 3] * h, size * 0.2, INK, { w1: size * 0.16 });
  });
}

/** What the house says: bare letters, trembling. */
function shout(L, text, x, y, size, color, t, t0, { rot = 0, shake = 0.1 } = {}) {
  const k = span(t, t0 - 0.05, t0 + 0.1);
  if (k <= 0) return;
  size *= 1 - 0.22 * square(L);
  L.at(inside(L, x, measure(text, size, 0.8) * 0.53), y, { rot, scale: lerp(1.9, 1, ease.out3(k)) }, () =>
    L.text(text, 0, 0, size, color, { align: 'center', track: 0.8, line: INK, lineW: size * 0.11, each: (i) => ({ x: wob(t, 9, i) * size * shake * 0.3, y: wob(t, 8, i + 7) * size * shake, rot: wob(t, 7, i + 3) * shake * 0.6 }) }),
  );
}

// ------------------------------------------------------------------ the cast

/** How far open Natter's jaw is, if he has a word to say at each of these times; and the sound of it, as cues. */
const jaw = (t, at) => Math.max(0, ...at.map((a) => arc(span(t, a, a + 0.17)))) * 0.55;
const clacks = (at, pitch = 1) => at.map((a) => [a, (s) => s.sfx('clack', 1, pitch)]);

// how she sits: on the stool, a heel on the rung; and in the stalls, like anybody
const PERCH = { drop: 0.12, legL: 1.2, kneeL: 1.3, legR: 0.68, kneeR: 0.2, splay: 0.1, armR: 0.3, elbR: 0.9, sprR: 0.16, lean: 0.03 };
const SEATED = { drop: 0.35, legL: 1.5, kneeL: 1.45, legR: 1.5, kneeR: 1.45, splay: 0.02, armL: 0.55, elbL: 0.95, sprL: 0.02, armR: 0.55, elbR: 0.95, sprR: 0.02, tail: 0.1 };

/**
 * What an actor of her needs: Natter's head and jaw going by s.nat, on her arm or off it; and the
 * finger she keeps for the end, which stands straight up out of her fist however the arm is turned.
 */
function dress(s, a) {
  a.pm.wear([]);
  const finger = s.prop([P(GEO.box, a.pm.skin === 'opening' ? 0x1c1a24 : 0xf4efe6, 0, 0.1, 0, 0.05, 0.21, 0.05)], { ink: false });
  a.attach('foreR', finger, [0, -0.29, 0]);
  a.onPose = (r) => {
    for (const n of [r.natter, a.pm.looseRig]) {
      n.head.rotation.set(s.nat.nod, s.nat.yaw, s.nat.tilt);
      n.jaw.rotation.x = s.nat.jaw;
    }
    finger.quaternion.copy(r.armR.quaternion).multiply(r.foreR.quaternion).invert();
  };
  return finger;
}
/** The finger to her lips, or `k` of the way there. */
function hush(a, finger, k) {
  a.hand('R', [0, 0.46, 0.31], { pole: [-0.9, -1, 0.05], w: k });
  finger.scale.set(1, clamp(k, 0, 1), 1);
}

/** How a shot begins: everybody where they belong and nobody up to anything, `who` to be seen, and the follow spot off. */
function begin(s, ...who) {
  for (const m of s.house) Object.assign(m, { x: m.home[0], y: m.home[1], z: m.home[2], yaw: PI, pitch: 0, scale: m.size, color: [0.6, 0.5, 0.55] });
  s.heckler.color = [0.32, 0.22, 0.22];
  Object.assign(s.nat, { yaw: 0, nod: 0, tilt: 0, jaw: 0 });
  s.hero.hand('R', null);
  s.hero.pm.puppet = null;
  s.shadow.pm.puppet = null;
  s.lamp.power = 0;
  s.only(...who);
}
/** Her on the stool, him on her arm, and her shadow on the curtain. */
function onStage(s) {
  s.hero.place(0, 0, 0, STAGE).pose(PERCH, 1, 40).settle();
  s.shadow.scale = 1.1;
  s.shadow.place(-1.05, -2.05, 0, STAGE - 0.15).pose(PERCH, 1, 40).settle();
}
/** Her in the stalls, and him left on the stool, or wherever. */
function inHerSeat(s, him = {}) {
  s.hero.place(HERS[0], HERS[2] + 0.05, PI, HERS[1] - 0.45).pose(SEATED, 1, 40).settle();
  s.hero.pm.puppet = { state: 'set', x: 0, y: STAGE + STOOL + 0.35, z: 0, wall: null, talk: 0, face: 0, ...him };
}

export default {
  id: 'hush',
  name: 'HUSH',
  line: "KNOCKS 'EM DEAD!",
  bpm: BPM,
  set: { look: HOUSE, floor: null },

  build(s) {
    s.sky(false); // there is a roof on
    s.boards = s.prop(stageParts(), { ink: false });
    s.stool = s.prop(stoolParts(), { at: [0, STAGE, 0] });
    s.foot = s.prop(footParts(), { ink: false });
    s.theatre = [s.boards, s.stool, s.foot, s.prop(curtain(), { ink: false, at: [0, STAGE, -2.3] })];
    s.stalls = s.prop(seatParts(), { ink: false });
    s.beam = s.prop(beam(), { at: LAMP });
    s.lamp = s.spot({ beam: 0, color: CREAM });
    s.side = s.spot({ beam: 0 });

    const h = s.hero;
    s.iris = 0x9a5ae0;
    if (h.pm.skin === 'opening') {
      s.iris = 0x4ac09a;
      s.lamp.color.multiplyScalar(0.54); // that coat is white, and dazzles
    }
    s.nat = {}; // what his head is doing: yaw, nod, tilt, and how far his jaw is down (radians)
    s.finger = dress(s, h);
    s.starFinger = dress(s, s.star);
    // her lids, for when she has seen enough
    s.lids = h.attach('head', s.prop([1, -1].flatMap((q) => [P(GEO.box, 0xe8c4b0, q * 0.085, 0.015, 0, 0.1, 0.03, 0.014), P(GEO.box, 0x1b1e26, q * 0.085, 0, 0.002, 0.102, 0.013, 0.014)]), { ink: false }), [0, 0.224, 0.18]);
    // her shadow: another of her, pressed flat, the colour velvet is where no light falls on it
    s.shadow = s.actor('hush');
    s.shadow.pm.wear([]);
    s.shadow.shade(0x52070f);
    s.shadow.onPose = () => (s.shadow.pm.group.scale.z = 0.01);
    for (const a of [h, s.shadow]) Object.assign(a, { state: 'RUN', auto: false, plant: false });

    // a tomato, and what is left of one on his face: x, y, z, and how big each way
    s.tomato = s.prop([P(GEO.ico1, 0xb81a12, 0, 0, 0, 0.25, 0.21, 0.25, { glow: 0.12 }), P(GEO.cone, 0x3a7a34, 0, 0.11, 0, 0.14, 0.06, 0.14)]);
    const mess = [[0.045, 0.15, 0.115, 0.13, 0.12, 0.035], [-0.045, 0.185, 0.108, 0.05, 0.045, 0.02], [0.09, 0.2, 0.1, 0.05, 0.05, 0.03], [0.03, 0.075, 0.118, 0.024, 0.1, 0.02], [0.075, 0.06, 0.11, 0.02, 0.14, 0.02], [-0.01, 0.1, 0.118, 0.03, 0.06, 0.02], [-0.075, 0.06, 0.106, 0.025, 0.03, 0.014]];
    s.splat = s.prop([...mess.map((b, i) => P(GEO.ico1, i % 3 === 1 ? 0x7c0c0c : 0xa01410, ...b)), P(GEO.cone, 0x3a7a34, 0.04, 0.245, 0.03, 0.11, 0.04, 0.11, null, 0.2, 0, 0.3)], { ink: false });
    h.pm.rig.natter.head.add(s.splat);

    // the house: who sits where, row by row from the front ('.' is an empty seat)
    const who = { g: 'grub', s: 'shade', p: 'spitter', k: 'skitter', B: 'bloat', t: 'grub' };
    s.house = [];
    ['sgpt.B.kg', 'gpskkgpsg', 'kgpgkpgsk', 'psgkgkpgg', 'gkpsgpkgs', 'kgsgpgkpg'].forEach((row, j) =>
      [...row].forEach((c, i) => {
        if (c === '.') return;
        const [x, y, z] = seatAt(i, j);
        const m = Object.assign(s.mob(who[c]), { home: [x + (c === 'B' ? 0.3 : 0), y, z - 0.05], size: c === 't' ? 0.5 : c === 'B' ? 1.1 : 0.75, row: j });
        if (c === 'B') s.heckler = m;
        if (c === 't') s.tiny = m;
        s.house.push(m);
      }),
    );
  },

  shots: [
    // ---- eyes open in the dark, a few to a note. Then the light comes on, and somebody is sitting in it, their back to us
    {
      beats: 4,
      start(s) {
        begin(s, s.hero, s.boards, s.stool);
        lights(s, false);
        onStage(s);
      },
      cues: [
        [2 * B, (s) => {
          lights(s, true, { from: [3.5, 6, -3.5], at: [0, STAGE + 1.2, 0], angle: 0.4, power: 6, color: 0xffd8b0 });
          aim(s.lamp, LAMP, [0, STAGE + 0.6, 0], 0.1, 7);
          s.beam.visible = true;
          s.sfx('latch', 1, 0.8);
        }],
      ],
      play(s, t, dt) {
        s.cam.set([0.7, STAGE + 0.6, -3.7 + t * 0.25], [-0.1, STAGE + 1.6, 4], 42);
        // his head comes right round, to see who is behind him
        s.nat.yaw = key(t, [[2.7 * B, 0], [3.1 * B, PI, 'back']]);
        s.nat.jaw = 0.45 * ease.back(span(t, 3.1 * B, 3.3 * B));
        if (s.beam.visible) {
          const [x, y] = onScreen(s, LAMP);
          for (let i = 0; i < 30; i++) s.back.circle(x, y, 1.4 + ((29 - i) / 29) ** 2 * 15, 0xffe2b0, { alpha: i === 29 ? 1 : 0.015 + i * 0.002 });
          const r = (size) => (s.rnd() - 0.5) * size;
          if (s.rnd() < dt * 45) s.fx.puff(...V().lerpVectors(s.lamp.at, s.lamp.from, s.rnd() * 0.35).add(V(r(3), r(3) + 0.6, r(3))), 0x8a6a3a, r(0.3), 0.08, 0, 1.4, 0, 0.05); // dust
        }
        // one pair, then a few, then all of them; and the light makes them blink
        const squint = 1 - 0.75 * arc(span(t, 2 * B, 2 * B + 0.3));
        watchers(s.back, -23, ({ i, j }) => {
          const at = i === -2 && j === 1 ? 0.02 : [0.5, 1, 1.5, 1][Math.abs(i * 3 + j) % 4] * B + (Math.abs(i) % 3) * 0.02;
          return { open: ease.back(span(t, at, at + 0.12)) * squint, ly: 0.1 };
        });
      },
    },

    // ---- from the stalls: he tells it, and nobody laughs
    {
      beats: 4.5,
      start(s) {
        lights(s, true, { from: [0, 9, 1], angle: 0.9, power: 3, color: 0xffc890 });
        const near = s.house.filter((m) => m.row < 2);
        begin(s, s.hero, s.theatre, s.shadow, near);
        for (const m of near) m.y += 0.4; // sitting up, to be seen over
        onStage(s);
        aim(s.lamp, LAMP, POOL, 0.105, 5.5);
      },
      cues: clacks([B, 1.5 * B]),
      play(s, t) {
        s.cam.set([-1.1, 2.6, 14.4 - t * 0.5], [0.3, 2.3, 0], 19);
        s.nat.jaw = jaw(t, [B, 1.5 * B]);
        s.nat.nod = -s.nat.jaw * 0.4;
        s.heckler.y = s.heckler.home[1] + 0.4 + 0.3 * ease.in(span(t, 3.6 * B, 4.5 * B)); // somebody has had enough
        const [mx, my] = onScreen(s, [0.45, STAGE + 1.55, 0.4]);
        bubble(s.ink, mx + 24, my + 14, mx + 3, my + 1, [['KNOCK', B], ['KNOCK!', 1.5 * B]], t, { size: 7 });
        if (t < 3.7 * B) shout(s.ink, '*COUGH*', -48, -27, 4, 0xe0c0d0, t, 2.75 * B, { shake: 0.04 });
      },
    },

    // ---- a critic. There is an empty seat beside him
    {
      beats: 2,
      start(s) {
        lights(s, true);
        begin(s, s.stalls, s.house);
        s.sfx('roar', 0.8, 0.8).cam.shake(0.35);
      },
      play(s, t) {
        s.cam.set([-0.3, 2.5, 0.7 + t * 0.4], [0.35, 1.85, 6.2], 36);
        const m = s.heckler;
        const up = ease.back(span(t, 0, 0.16));
        Object.assign(m, { y: m.home[1] + up * 0.35, scale: m.size * (1 + up * 0.35), pitch: 0.2 * up, color: [0.8, 0.62, 0.5].map((c) => c * lerp(0.4, 1, up)) });
        for (const o of s.house) if (o !== m) o.yaw = PI - clamp(m.x - o.x, -1, 1) * 0.6 * up;
        shout(s.ink, 'BOO!', 37, 10, 28, 0xff7a3a, t, 0.03, { rot: -0.08 });
      },
    },

    // ---- he has an answer to that. So have they
    {
      beats: 4.5,
      start(s) {
        lights(s, true);
        begin(s, s.hero, s.theatre, s.shadow);
        onStage(s);
        aim(s.lamp, LAMP, POOL, 0.105, 5);
      },
      cues: [
        ...clacks([0, 0.5 * B]),
        [2 * B, (s) => {
          s.sfx('gore', 1).cam.shake(0.3);
          s.splat.visible = true;
          s.fx.burst(...s.splat.localToWorld(V(0, 0.1, 0.15)), 0xe0281e, 26, 4, 0.5, 9, 1, 0.16);
        }],
        [2.12 * B + 0.33, (s) => s.sfx('pot', 0.9, 1.1)],
        [4.25 * B, (s) => {
          lights(s, false);
          s.lamp.power = 0;
          s.shadow.visible = false;
          s.sfx('latch', 1, 0.7);
        }],
      ],
      play(s, t) {
        const close = ease.io(span(t, 2.5 * B, 4.1 * B));
        s.cam.set([-0.5, STAGE + 1.55, 3.6], [lerp(0.22, 0.16, close), STAGE + lerp(1.36, 1.5, close), 0], lerp(27, 17, close));
        // in it comes
        const k = span(t, 1.62 * B, 2 * B);
        s.tomato.visible = k > 0 && k < 1;
        s.tomato.position.set(lerp(-1.2, 0.42, k), lerp(2.2, 2.52, k) + arc(k) * 0.25, lerp(3.3, 0.6, k));
        s.tomato.rotation.set(t * 14, 0, t * 9);
        // it rocks him, and his jaw drops; then round comes his head, a click at a time; and she shuts her eyes
        const hit = Math.max(0, t - 2 * B);
        s.nat.nod = hit > 0 ? -0.6 * Math.exp(-hit * 7) * Math.cos(hit * 16) : 0;
        s.nat.jaw = jaw(t, [0, 0.5 * B]) + 0.4 * span(t, 2 * B, 2.05 * B) * (1 - span(t, 3 * B, 3.4 * B));
        s.nat.yaw = key(t, [[2.9 * B, 0], [3.02 * B, -0.35, 'out3'], [3.25 * B, -0.35], [3.37 * B, -0.7, 'out3'], [3.6 * B, -0.7], [3.72 * B, -1.05, 'out3']]);
        s.lids.visible = t > 3.75 * B;
        s.lids.position.y = lerp(0.224, 0.2, ease.io(span(t, 3.75 * B, 3.95 * B)));
        // the bubble cracks, drops, and goes to bits on the floor
        const [mx, my] = onScreen(s, [0.45, STAGE + 1.45, 0.45]);
        const f = Math.max(0, t - 2.12 * B);
        bubble(s.ink, mx + 37, my + 15, mx + 5, my, [['BOO', 0], ['WHO?', 0.5 * B]], t, { size: 10, crack: span(t, 2 * B, 2.12 * B), fall: f * f * 700, rot: 0.05 - f * 1.2 });
        const g = f - 0.36;
        if (g > 0) for (let i = 0; i < 7; i++) s.ink.at(mx + 30 + (i - 3) * (3 + g * 26), -52 + g * (120 + ((i * 37) % 50)) - g * g * 330, { rot: i + g * (i - 3) * 5 }, () => s.ink.poly([-3, -2, 3, -1.5, 0.5, 3], PAPER, { line: INK, lineW: 0.9 }));
      },
    },

    // ---- in the dark
    {
      beats: 4,
      start(s) {
        lights(s, false);
        begin(s);
      },
      cues: clacks([0.5 * B, B], 0.7),
      play(s, t) {
        const L = s.ink;
        // left, right; and then everybody looks at whoever it was that answered
        const lx = key(t, [[0.5 * B, 0], [0.62 * B, -1, 'out3'], [B, -1], [1.12 * B, 1, 'out3'], [1.8 * B, 1], [2 * B, 0, 'io']]);
        const glare = ease.out3(span(t, 2.75 * B, 3 * B));
        const jolt = Math.max(0, ...[0.5 * B, B].map((a) => arc(span(t, a, a + 0.14)))) * 1.6 + arc(span(t, 2 * B, 2.3 * B)) * 0.6;
        const small = WATCHERS.find((w) => w.sort === TINY);
        watchers(L, -31 + jolt, (w) => (w === small ? { lx: lx + glare * 0.2 * wob(t, 6), ly: glare * 0.9 } : { lx: lerp(lx, clamp((small.x - w.x) / 14, -1, 1), glare), ly: -glare * clamp(w.y / 14, 0, 1) }));
        shout(L, 'KNOCK', -46, 22, 14, CREAM, t, 0.5 * B, { shake: 0.02, rot: 0.1 });
        shout(L, 'KNOCK', 46, 18, 14, CREAM, t, B, { shake: 0.02, rot: -0.1 });
        shout(L, "WHO'S THERE?", 24, -41, 6, PINK, t, 2 * B, { shake: 0.12 });
      },
    },

    // ---- him, by himself. The shadow is still hers
    {
      beats: 3,
      start(s) {
        lights(s, true);
        begin(s, s.hero, s.theatre, s.shadow);
        inHerSeat(s);
        aim(s.lamp, [0, 9.5, 21], [0, STAGE + 1.35, 0], 0.118, 5);
        s.shadow.pm.puppet = { state: 'broken' }; // nobody on that arm
        s.shadow.scale = 1.55;
        s.shadow.place(0, -2.05, 0, STAGE).pose({ head: 0.2, armL: 0, armR: 0, sprL: 0.3, sprR: 0.3 }, 1, 40).settle();
        s.sfx('latch', 1, 0.8);
      },
      cues: clacks([0.5 * B]),
      play(s, t) {
        s.cam.set([0, STAGE + 1.05, 5.4 - t * 0.5], [0, STAGE + 1.42, 0], 32);
        s.nat.jaw = jaw(t, [0.5 * B]);
        s.nat.tilt = 0.35 * ease.back(span(t, 1.4 * B, 1.7 * B));
        const [ex, ey] = onScreen(s, s.shadow.point('head', [0, 0.2, 0.17]));
        const [side] = onScreen(s, s.shadow.point('head', [0.062, 0.2, 0.17]));
        eyes(s.ink, ex, ey, side - ex, { iris: s.iris, white: 0xffe8f0, gap: 1.5, open: 0.6 * ease.out(span(t, 1.5 * B, 1.75 * B)) });
        const [mx, my] = onScreen(s, [0, STAGE + STOOL + 0.42, 0.2]);
        bubble(s.ink, mx + 38, my + 4, mx + 7, my, [['HUSH.', 0.5 * B]], t, { size: 10 });
      },
    },

    // ---- they ask. The light goes to look for the answer, passes an empty seat, and thinks again
    {
      beats: 5,
      start(s) {
        lights(s, true, { power: 0.8, color: 0xc05a70 });
        begin(s, s.hero, s.stalls, s.house, s.finger);
        inHerSeat(s, { x: 0.6, z: HERS[2] + 0.6, face: PI });
      },
      cues: [[2 * B, (s) => s.sfx('latch', 1, 0.8)]],
      play(s, t) {
        const push = ease.io(span(t, 2.1 * B, 4.6 * B));
        s.cam.set([lerp(-0.1, 0, push), lerp(2.5, 2, push), lerp(0.8, 2.6, push)], [lerp(0, 0.12, push), lerp(1.95, 1.36, push), 7], lerp(42, 30, push));
        // along the row from the heckler: nobody there; the small one; no, back
        const x = key(t, [[0.7 * B, 4.2], [1.35 * B, -0.2, 'io'], [1.6 * B, -1.35, 'out'], [1.86 * B, -1.35], [2 * B, 0.02, 'out3']]);
        aim(s.lamp, [2, 8, -1], [x, 1.2, 6.5], 0.1, t > 0.7 * B ? 6 : 0);
        s.hero.visible = t >= 1.9 * B;
        hush(s.hero, s.finger, ease.io(span(t, 3 * B, 3.6 * B)));
        s.heckler.yaw = PI + 0.9 * ease.io(span(t, 2.4 * B, 3 * B));
        // and in his ear, somebody draws breath
        const breath = ease.io(span(t, 4.4 * B, 4.9 * B));
        s.hero.pm.puppet.y = lerp(-1, 1.66, ease.back(span(t, 3.9 * B, 4.25 * B)));
        Object.assign(s.nat, { yaw: 0.7 * ease.io(span(t, 4.25 * B, 4.5 * B)), jaw: 0.5 * breath, nod: -0.35 * breath });
        if (!s.hero.visible) {
          shout(s.ink, 'HUSH', -30, 26, 15, PINK, t, 0.02, { shake: 0.05, rot: 0.05 });
          shout(s.ink, 'WHO?', 32, 26, 15, PINK, t, 0.5 * B, { shake: 0.05, rot: -0.05 });
        }
      },
    },

    // ---- the punchline. It goes through the house row by row, and brings it down; she has not moved
    {
      beats: 4,
      start(s) {
        s.impact(0.12).cam.shake(1);
        s.sfx('boom', 1);
        s.fx.ring(HERS[0], HERS[1] + 0.3, HERS[2], 0.4, 12, 0.6, 0xffb43a, 'zthick');
        Object.assign(s.hero.pm.puppet, { x: 1.16, y: 1.8, z: HERS[2] + 0.36 }); // he has the heckler's seat now
        aim(s.lamp, [2, 8, -1], [0.3, 1.3, 6.5], 0.17, 6);
        s.side.color.set(CREAM);
      },
      play(s, t) {
        const now = s.rt;
        s.house.forEach((m, i) => {
          if (m === s.tiny || m.air || t < m.row * 0.03) return;
          const r = (k) => ((i * k) % 17) / 17 - 0.5;
          m.toss((m.x - HERS[0]) * 0.9 + r(5), 10 + r(7) * 4, -2 + r(11) * 2, { land: 'on', grav: 9, spin: [r(3) * 14, r(13) * 8, r(4) * 14] });
          m.flash = 0; // toss() lights it up, as a blow would
        });
        // all of them in the air at once is a thing to look at
        s.slow = t < 0.15 ? 1 : lerp(0.16, 1, ease.in(span(t, 0.24, 0.4)));
        const push = ease.io(span(now, 0.35, 1.15));
        s.cam.set([0, lerp(1.55, 1.95, push), lerp(1.2, 2.9, push)], [lerp(0, 0.08, push), lerp(2.35, 1.34, push), 7], lerp(60, 32, push));
        s.side.power = lerp(6, 0.8, span(now, 0.12, 1.1));
        const cackle = Math.sin(now * 44);
        Object.assign(s.nat, { yaw: 0, nod: -0.2 + 0.1 * cackle, jaw: now < 0.3 ? 0.55 : 0.3 + 0.25 * cackle });

        // what he said: a balloon with spikes on, that goes off like one
        const L = s.ink;
        const [mx, my] = onScreen(s, [1.16, 2.1, HERS[2] + 0.36]);
        const q = ease.out(span(now, 0.12, 0.55));
        if (q < 1) {
          const line = { line: INK, lineW: 1.6 };
          const edge = Array.from({ length: 44 }, (_, i) => {
            const k = i % 2 ? 1 : 1.2 + ((i * 7) % 5) * 0.05;
            return [Math.cos((i / 44) * TAU) * 63 * k, Math.sin((i / 44) * TAU) * 15.5 * k];
          });
          L.at(0, 23, { rot: -0.03, scale: lerp(0.94, 1, span(now, 0, 0.05)) * Math.min(1, L.w / 82) }, () => {
            if (!q) L.poly([-4, -10, 4, -10, mx, my - 23], PAPER, line).poly(edge.flat(), PAPER, line);
            else for (const [i, [x, y]] of edge.entries()) if (i % 2 === 0) L.at(x * (0.6 + q), y * (0.6 + q * 3), { rot: q * (i % 4 ? 3 : -3), scale: 1 - q }, () => L.poly([-9, -5, 10, -3, x * 0.2, y * 0.6], PAPER, line));
            L.text('HUSH, YOU!', 0, -8.5, 17, 0xb8203a, { align: 'center', track: 0.6, line: PAPER, lineW: q ? 1.4 : 0, each: (i, n) => ({ x: (i / (n - 1) - 0.5) * q * 110, y: Math.sin(i * 2.1) * q * 34, rot: Math.sin(i * 1.7) * q * 3, scale: (1 + q) * (1 - q ** 3) }) });
          });
        }
        // he laughs loudest at his own jokes. Then somebody else thinks it best to
        [[52, 18, 10], [2, 28, 13], [-14, 11, 9], [-52, 31, 11]].forEach(([x, y, size], i) => {
          const at = (2 + 0.3 * i) * B;
          const out = ease.out3(span(now, at - 0.05, at + 0.2));
          shout(L, i % 2 ? 'HA!' : 'HA HA!', lerp(mx, x, out), lerp(my, y, out), size * lerp(0.4, 1, out), 0xffe14a, now, at, { rot: x > 0 ? -0.12 : 0.12 });
        });
        const [gx, gy] = onScreen(s, s.tiny.mid);
        shout(L, 'HA.', gx + 2, gy + 27, 6, PINK, now, 3.2 * B, { shake: 0.12 });
      },
    },
  ],

  // A variety band that lives on two knocks. It plays her on and stops for the joke; the tomato lands
  // where the rimshot's cymbal should; in the dark the same tune comes back slow and wrong, and then
  // not at all. The shout is the cymbal it was owed, and the card the whole tune.
  score(m) {
    // knuckles on wood, `p` how high
    const knock = (at, vol, p) => m.hit('rim', at, vol, 0.5 * p).hit('tom', at, vol * 0.8, 1.5 * p).hit('pop', at, vol * 0.4, 0.6 * p);
    // the left hand: a bass note, and a chord `off` beats after it
    const stride = (at, low, chord, vol, off = 1) => {
      m.note('tuba', at, low, 0.7, vol * 0.8).note('honky', at, low, 0.4, vol * 0.7).note('honky', at + off, chord, 0.4, vol * 0.5);
      m.hit('kick', at, vol * 0.5).hit('brush', at + off, vol).hit('hat', at + 1.5, vol * 0.5);
    };

    // the dark: a note for every few eyes. The light: on with the show
    m.seq('pizz', 0, 'C4 Eb4 F#4 G4+Eb5', { step: 0.5, vol: 0.8 });
    m.air(0, 9, 320, 0.35);
    m.hit('stomp', 2, 0.6).hit('ride', 2, 0.7);
    stride(2, 'C2', 'E3+G3+A3', 0.9);
    m.seq('honky', 2, '>E5 E5 . C5 >E5+C5+G4', { step: 0.5, vol: 0.9 });

    // he knocks. A cricket; a cough; and something large getting to its feet
    const joke = m.shot(1);
    m.note('tuba', joke, 'C2', 0.5, 0.7).hit('kick', joke, 0.6).hit('brush', joke, 0.8);
    knock(joke + 1, 1, 1.1);
    knock(joke + 1.5, 1, 1.1);
    for (const at of [2.2, 3.5]) for (let i = 0; i < 3; i++) m.hit('tick', joke + at + i * 0.09, 0.4, 1.7);
    m.hit('clap', joke + 2.75, 0.5, 0.42).hit('clap', joke + 3.1, 0.35, 0.36);
    m.seq('timpani', joke + 3.6, '<G1 <G1 G1 >G1', { step: 0.22, vol: 0.6 });

    const boo = m.shot(2);
    m.note('tuba', boo, 'Bb1+E2', 1.5, 1).note('brass', boo, 'Bb2+E3+A3', 1.4, 0.9).note('kazoo', boo, 'E4', 1.3, 0.6);
    m.hit('boom', boo, 0.6).hit('crash', boo, 0.6);

    // his answer, and the drummer with him: ba, dum -
    const who = m.shot(3);
    m.note('honky', who, 'C4+E4', 0.4, 0.8).note('honky', who + 0.5, 'G4+C5', 0.7, 0.9);
    m.hit('snare', who + 1.5, 0.7).hit('tom', who + 1.75, 0.8, 1.2);
    m.hit('slash', who + 2, 0.7, 0.4).hit('clap', who + 2, 0.6, 0.5);
    m.seq('whistle', who + 2.15, 'E6 D6 C6 Bb5 Ab5 F#5 E5', { step: 0.1, vol: 0.5 });
    for (const at of [2.9, 3.25, 3.6]) m.hit('rim', who + at, 0.45, 0.8).hit('tick', who + at + 0.12, 0.6, 0.6);
    m.note('pizz', who + 3.8, 'C3+F#3', 0.4, 0.9);
    m.hit('stomp', who + 4.25, 0.8);

    // the same two knocks, from nowhere
    const dark = m.shot(4);
    for (const at of [0.5, 1]) knock(dark + at, 1.2, 0.55).hit('taiko', dark + at, 0.7, 1.3);
    m.note('theremin', dark + 1.3, 'B4', 0.8, 0.5).note('theremin', dark + 2.1, 'Bb4', 1.9, 0.5).note('strings', dark + 1.5, 'C3+F#3', 2.5, 0.4);
    m.seq('kazoo', dark + 2, 'E5 B5', { step: 0.3, vol: 0.45 });
    m.note('pizz', dark + 2.8, 'C2+C#3', 0.5, 0.9);

    const alone = m.shot(5);
    m.hit('stomp', alone, 0.8);
    m.seq('musicbox', alone + 0.5, 'Eb5 Eb5 . B4 D5', { step: 0.5, vol: 0.7 });
    m.note('choir', alone + 1.5, 'C3+G3+Ab3', 1.4, 0.5).note('strings', alone, 'C2+Gb2', 3, 0.5);

    // the whole house asks. The light goes on tiptoe
    const ask = m.shot(6);
    for (const [at, chord] of [[0, 'C3+Eb3+G3+C4'], [0.5, 'D3+F3+Ab3+B3+G4']]) m.note('stab', ask + at, chord, 0.45, 0.9).note('choir', ask + at, chord, 0.4, 0.6).hit('taiko', ask + at, 0.6);
    m.seq('pizz', ask + 0.75, 'C4 D4 Eb4 F#4 . G5 . G5', { step: 0.14, vol: 0.8 });
    m.hit('whoosh', ask + 1.7, 0.4, 1.4).hit('stomp', ask + 2, 0.9);
    // not a sound in the place, but a breath
    m.air(ask + 2.9, 1.3, 5200, 0.45);
    m.swell(ask + 4, 1, 1);

    const boom = m.shot(7);
    for (const id of ['boom', 'impact', 'crash', 'taiko']) m.hit(id, boom, 1.1);
    knock(boom, 1.2, 0.4);
    m.note('sub', boom, 'C1', 2, 0.9).note('brass', boom, 'C3+E3+G3+C4', 1.1, 0.9).note('tuba', boom, 'C2', 1, 1);
    m.seq('pizz', boom + 0.6, 'C4 D4 E4 F#4 G4 A4 B4 D5 E5 F#5 G5 B5', { step: 0.125, vol: 0.55 });
    for (let i = 0; i < 4; i++) m.note('kazoo', boom + 2 + i * 0.3, i % 2 ? 'C5' : 'E5', 0.16, 0.7).hit('rim', boom + 2 + i * 0.3, 0.6, 0.9).hit('rim', boom + 2.14 + i * 0.3, 0.5, 0.8);
    m.note('kazoo', boom + 3.2, 'A5', 0.1, 0.3);
    m.hit('snare', boom + 3.5, 0.9).hit('tom', boom + 3.75, 1, 1.2); // ba, dum -

    // tss. And the whole tune, with him singing the end of it
    const card = m.shot('splash');
    m.hit('crash', card, 1).hit('kick', card, 1);
    stride(card, 'C2', 'E3+G3+C4', 1.1);
    stride(card + 2, 'A1', 'E3+G3+C#4', 1.1);
    stride(card + 4, 'D2', 'F#3+A3+C4', 1.1);
    stride(card + 6, 'G1', 'F3+G3+B3', 1.1, 0.5);
    m.seq('honky', card, '>E5 E5 . C5 D#5 E5 . G5 >F#5 F#5 . A5 G5 B4', { step: 0.5, vol: 1.1 });
    m.seq('kazoo', card + 4, 'F#5 F#5 . A5 G5 B4 C5', { step: 0.5, vol: 0.55 });
    for (const at of [1, 3, 5, 6.5]) m.hit('snare', card + at, 0.45);
    m.note('brass', card, 'C4+E4+G4', 0.45, 0.8).note('brass', card + 4, 'C4+D4+F#4', 0.45, 0.8).note('brass', card + 7, 'E4+G4+C5', 0.4, 0.8);
    m.note('honky', card + 7, 'C3+E4+G4+C5', 0.4, 1).note('tuba', card + 7, 'C2', 0.4, 1).hit('kick', card + 7, 1).hit('snare', card + 7, 0.8);
    // each line of the tune starts on two knocks. The band stops; and two more come, dead in time, from the door
    for (const at of [0, 0.5, 4, 4.5]) knock(card + at, 0.7, 1.1);
    for (const at of [8, 8.5]) knock(card + at, 1.2, 0.55);
  },

  splash: {
    len: 4.5,
    yaw: -0.12,
    drift: 0.02,
    look: { hemi: { intensity: 1.5 }, fill: { intensity: 1.3 } },
    cam: { dist: 2.75, aim: 1.52, up: 1.5 },
    pose: { lean: 0.02, legL: 0.1, legR: -0.05 },
    colors: { bg: 0x4a1030, bg2: 0x14060f, slab: 0xb0182e, slab2: 0x4a0a18, name: PAPER, name2: 0xffd890, edge: 0x14060f, band: 0x14060f, tag: CREAM },
    // velvet, and the spotlight on it
    pattern(L, t, x, y) {
      for (let i = -3; i < 14; i++) L.rect(x - 40 + i * 11, -51, 4.5, 102, 0x2a0510, { alpha: 0.34 });
      for (let i = 0; i < 4; i++) L.circle(x + 2, y + 6, 49 - i * 1.6, 0xffd890, { alpha: 0.16 });
      L.circle(x + 2, y + 6, 42, 0xffe9b8, { to: 0xf0a83c });
    },
    play(s, t, dt, h) {
      s.starFinger.visible = true;
      hush(h, s.starFinger, ease.back(span(t, 0.06, 0.34)));
      // he is still laughing; then he sings along with the band; then there is somebody at the door
      const b = t / B;
      const laugh = 0.28 + 0.24 * Math.sin(t * 40);
      const song = [4, 4.5, 5.5, 6, 6.5, 7].map((at) => at * B);
      if (b < 8) Object.assign(s.nat, { jaw: b < 3.4 ? laugh : jaw(t, song), nod: -0.12 * Math.abs(Math.sin(b * PI)), yaw: 0.15 * Math.sin((b * PI) / 2), tilt: 0.12 * Math.sin(b * PI) });
      else Object.assign(s.nat, { jaw: 0.5 * ease.back(span(b, 8.6, 8.9)), nod: -0.1, yaw: key(b, [[8, 0], [8.15, 0.6, 'out3'], [8.5, 0.6], [8.65, -0.5, 'out3']]), tilt: 0 });
    },
    // and the best seats in the house
    front(L, t) {
      if (L.w < 62) return; // no room for them: the words are down there
      const b = t / B;
      for (let i = 0; i < 9; i++) {
        const x = L.w * 0.02 + 6 + i * 12.5;
        const y = -47 + ((i * 7) % 4) * 1.4 + Math.sin(t * 2 + i) * 0.4;
        L.circle(x, y - 5, 8.5, 0x14060f);
        eyes(L, x, y, 1.9, { ...SORTS[(i * 3) % 4], ...(b < 8 ? { lx: clamp((L.w * 0.47 - x) / 20, -1, 1), ly: 0.8 } : { lx: b < 8.5 ? 1 : -1, wide: 1 }) });
      }
    },
  },
};
