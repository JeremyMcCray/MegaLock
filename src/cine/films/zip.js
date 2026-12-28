// Zip's film. He is so fast that he misses them, and too good a courier to leave it at that.
//
// A horde strolls along and something goes by. What it leaves, on one grub's nose, is a note: SORRY,
// I MISSED YOU. He skids in for a second try, gets on his marks, goes through the lot of them, and
// misses it again. So he signs the whole field, in fire. It comes down to find him leaning on its
// head with its parcel; and what is in the parcel is the card.
//
// The grub is s.lead. The note never comes off its nose, and three times it says "eh?" to us.
// A beat is 0.375 s, every shot is a whole number of them, and the music says the rest: see score().

import * as THREE from 'three';
import { P, GEO } from '../../geo.js';
import { skinOf } from '../../skins.js';
import { key, span, ease, lerp, hop, wob, heading, ahead, mix, V, PI, TAU } from '../kit.js';
import { sunAt, mood } from '../looks.js';
import { letters, measure } from '../type.js';

// ------------------------------------------------------------------ when, in seconds of its own shot

const PASS = 1.5; // the stroll: something goes by
const LAND = 0.5625; // the note: it comes down
const THROW = 0.5625; // the entrance: up goes the parcel...
const CATCH = 1.5; // ... and down it comes
const GO = 1.125; // the marks: the third lamp has had its beat
const STRIKE = GO + 0.22; // ... and he is where he was going
const BANG = 1.875; // the Z: it goes up
const HERE = 0.375; // the post: there he is...
const DROP = 1.125; // ... there is the parcel...
const AWAY = 1.625; // ... and there he isn't
const TICKS = [1.3125, 1.5, 1.6875, 1.835, 1.955, 2.055, 2.125, 2.185, 2.235, 2.275]; // the parcel, ticking
const TICKS2 = [3.1875, 3.375, 3.5625, 3.75, 3.88, 3.98, 4.06, 4.12]; // and the next one, on the card

/** `k` of the way from point `a` to point `b`. */
const between = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** Metres from one [x, z] to another. */
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** `v`, give or take `d`. */
const about = (s, v, d) => v + (s.rnd() * 2 - 1) * d;
/** How far somebody leans over in the wind of him, `u` seconds after he goes by: right over (1), then rocking back. */
const gust = (u) => (u > 0 ? (1 - Math.exp(-22 * u)) * Math.exp(-3.2 * u) * Math.cos(u * 9) : 0);

// ------------------------------------------------------------------ the world: teal as far as you can see, so that his orange tells

const TEAL = 0x2fd6c8;
const FIRE = 0xff7a1e;
const CREAM = 0xfff0d2;
const INK = 0x141026;
const PLUM = [0.4, 0.8, 5]; // tints the brutes, whose own orange would be his

const WORLD = mood('verdant', {
  sun: { dir: sunAt(28, 2.5), color: 0xffdcaa, intensity: 4.3, disc: 0xfff0c8, discPower: 10, size: 0.045 },
  hemi: { sky: 0xc8f4f0, ground: 0x4f8f80, intensity: 1.7 },
  fill: { color: 0x9fe0d8, intensity: 0.6 },
  sky: { top: 0x0f8f98, mid: 0x5fd0c6 },
  fog: { color: 0x6fe0d2, sun: 0xffb860, density: 0.0055, falloff: 0.006, max: 1 },
  clouds: { cover: 0.42, soft: 0.16, lit: 0xfff4dc, shade: 0xffc08a, glow: 0.1, shadow: 0 },
  grade: { saturation: 1.22, contrast: 1.06, vignette: 0.22 },
  terrain: { a: 0x239a88, b: 0x36b39c, c: 0x74cba8, d: 0x1b7f7a, dirt: 0x8fd6b0, rock: 0xf0a868, rockDark: 0xb8623c, strataA: 0xffc890, strataB: 0xc87848 },
  stone: { base: 0xf0d8b0, dark: 0xb88a5c, top: 0x2fae98, trim: 0xfff0d0 },
  trees: { leaves: [0xff8a3a, 0xffa94a, 0xf0662a, 0xffc25a], trunk: 0x7a4a34 },
  scatter: [
    { kind: 'grass', count: 30000, color: [0x2aa892, 0x4fc4a4, 0x1f8f84], size: [0.16, 0.36], clump: 0.5 }, // short: the lens is low
    { kind: 'flower', count: 4200, color: [0xfff4dc, 0xffb04a, 0xff7a2e], size: [0.34, 0.56], clump: 0.7 },
    { kind: 'pebble', count: 2600, color: [0xf0d8b0, 0xd8b088, 0xc89a70], size: [0.12, 0.34], clump: 0.3 },
  ],
});

// ------------------------------------------------------------------ the props

/** A line of the film's own lettering as parts, to print on a prop: centred on x, its baseline at y, facing +z. */
const print = (text, x, y, z, size, color) =>
  letters(text, size, 0.3)
    .filter((l) => l.contours.length)
    .map((l) => {
      const [edge, ...holes] = l.contours.map((c) => Array.from({ length: c.length / 2 }, (_, i) => new THREE.Vector2(c[i * 2], c[i * 2 + 1])));
      const shape = new THREE.Shape(edge);
      shape.holes = holes.map((h) => new THREE.Path(h));
      return P(new THREE.ShapeGeometry(shape), color, x - measure(text, size, 0.3) / 2, y, z);
    });

/** The note: an airmail edge, his apologies, and his mark. */
const noteParts = () => [
  P(GEO.box, CREAM, 0, 0, 0, 0.94, 0.62, 0.014),
  ...Array.from({ length: 22 }, (_, i) => P(GEO.box, (i >> 1) % 2 ? TEAL : FIRE, ((i >> 1) - 5) * 0.083, i % 2 ? 0.279 : -0.279, 0.009, 0.05, 0.036, 0.004)),
  ...print('SORRY', 0, 0.075, 0.009, 0.15, INK),
  ...print('I MISSED YOU', 0, -0.075, 0.009, 0.1, INK),
  P(GEO.box, 0x9a8f80, -0.12, -0.2, 0.009, 0.5, 0.008, 0.003),
  ...print('Z', 0.31, -0.235, 0.009, 0.13, 0xe8502a),
];

/** A parcel, standing on (0, 0, 0): card, teal tape, his mark on every side, and something bright in it. */
const boxParts = () => [
  P(GEO.box, 0xd9a566, 0, 0.17, 0, 0.5, 0.34, 0.5, { shade: [0.86, 1.04] }),
  P(GEO.box, 0xffb24a, 0, 0.341, 0, 0.44, 0.004, 0.44, { glow: 2.4 }),
  ...[0, 1, 2, 3].flatMap((i) => [P(GEO.box, TEAL, 0, 0.17, 0.251, 0.1, 0.342, 0.006, { glow: 0.15 }), P(GEO.box, CREAM, 0, 0.165, 0.255, 0.27, 0.24, 0.006), ...print('Z', 0, 0.075, 0.26, 0.18, 0xf0602a)].map((g) => g.rotateY((i * PI) / 2))),
];
const lidParts = () => [
  P(GEO.box, 0xffb24a, 0, 0.001, 0, 0.48, 0.004, 0.48, { glow: 2.4 }),
  P(GEO.box, 0xe6b678, 0, 0.04, 0, 0.54, 0.08, 0.54, { shade: [0.9, 1.05] }),
  P(GEO.box, TEAL, 0, 0.041, 0, 0.1, 0.084, 0.546, { glow: 0.15 }),
  P(GEO.box, TEAL, 0, 0.0405, 0, 0.546, 0.083, 0.1, { glow: 0.15 }),
];

/** Him, too fast to see: his colours drawn out into ribbons a metre long, back along -z from (0, 0, 0). */
const streakParts = (c) =>
  [
    [c.body, 0, 1.58, 0.3, 0.3, 0.8],
    [c.accent, 0.05, 1.38, 0.22, 0.14, 1],
    [c.body, -0.12, 1.18, 0.34, 0.34, 0.92],
    [0xffffff, 0.16, 1.02, 0.1, 0.05, 0.7],
    [c.body, 0.12, 0.92, 0.26, 0.22, 0.75],
    [c.legs, 0, 0.66, 0.3, 0.36, 0.85],
    [c.legs, 0.08, 0.42, 0.2, 0.2, 0.62],
    [c.accent, -0.06, 0.27, 0.16, 0.1, 0.9],
    [c.boots, 0.05, 0.12, 0.24, 0.18, 1],
  ].flatMap(([color, x, y, w, h, l]) => [
    P(GEO.box, color, x, y, -l * 0.3, w, h, l * 0.6, { glow: 0.4 }),
    P(GEO.cone4, color, x, y, -l * 0.8, w * 1.42, l * 0.4, h * 1.42, { glow: 0.4 }, -PI / 2, PI / 4),
  ]);

/** The streak at (x, z), heading `yaw`, `long` metres of it; or none, if it is not `on`. */
function streakAt(s, on, x, z, yaw, long) {
  s.streak.visible = on;
  s.streak.position.set(x, 0, z);
  s.streak.rotation.y = yaw;
  s.streak.scale.z = long;
}
/** The note on the nose of creature `m`: it goes where the face goes, `tilt` askew. */
function stick(n, m, tilt = 0.1) {
  n.rotation.set(m.pitch, m.yaw, m.roll + tilt, 'YXZ');
  n.position.set(0, 0.45 * m.sy, 0.74 * m.sz).multiplyScalar(m.scale).applyEuler(n.rotation).add(m);
}
/** The parcel under his left arm, and the note where it belongs. */
function carry(s) {
  s.parcel.position.copy(s.hero.point('chest', [0.47, -0.02, 0.06]));
  s.hero.rig.chest.getWorldQuaternion(s.parcel.quaternion);
  stick(s.note, s.lead);
}
/** The parcel ticking: at each of `times` its lid hops, a little higher every time. */
function ticking(s, t, times) {
  const n = times.filter((q) => t >= q).length;
  const jump = n ? hop(span(t, times[n - 1], times[n - 1] + 0.08), 0.02 + n * 0.008) : 0;
  s.lid.position.y = 0.34 + jump;
  s.lid.rotation.set(0, 0, jump * (n % 2 ? 1.6 : -1.6));
}

// ------------------------------------------------------------------ him, and them (actor.js has the joints)

// thrown over on to one leg with the other out ahead of him, which is how he stops
const SKID = { roll: 0.42, lean: 0.1, splay: 0.44, legL: 0.12, kneeL: 0.02, legR: 1.25, kneeR: 2.1, twist: -0.25, armR: 0.9, elbR: 1.5, sprR: 0.7, armL: 0.2, sprL: 1.1, elbL: 0.4, tail: 1.4 };
// down on his marks, a hand on the ground and the parcel under the other arm; and set, his hips up
const MARKS = { lean: 1.2, legL: 1.38, kneeL: 1.65, legR: 0.12, kneeR: 1.75, twist: -0.1, armL: -0.35, sprL: 0.6, elbL: 1.5, head: -0.5, tail: 0.4 };
const SET = { ...MARKS, lean: 1.38, legL: 0.84, kneeL: 1, legR: -0.2, kneeR: 0.95, head: -0.62, tail: 1.5 };
// flat out; and one stride of that, held, for when there is time to look at it
const SPRINT = { lean: 0.5, armL: -0.35, sprL: 0.55, elbL: 1.5, head: -0.25, tail: 1.5 };
const STRIDE = { ...SPRINT, armR: -0.9, elbR: 1.4, legR: 1.35, kneeR: 1.7, legL: -0.75, kneeL: 0.9, twist: 0.25, roll: 0.1 };
// an elbow on somebody's head and one ankle over the other
const LEAN = { roll: -0.24, lean: 0.02, splay: -0.17, legL: 0.3, kneeL: 0.35, legR: 0.02, kneeR: 0.04, twist: 0.1, armR: 0.2, elbR: 1.4, sprR: 0.35, tail: 0.3 };

/** Him at a cut: in his place, in his pose, and nothing left over from the shot before. */
function enter(s, x, z, yaw, pose) {
  s.sway = 0;
  s.hero.auto = false;
  s.hero.hand('L', null).hand('R', null).look().place(x, z, yaw).pose(pose, 1, 40).settle();
}
/** A creature at a cut, the same way: at (x, z), facing `yaw`, and whatever else `o` says. */
const stand = (m, x, z, yaw, o) => Object.assign(m, { x, y: 0, z, yaw, pitch: 0, roll: 0, sx: 1, sy: 1, sz: 1, walk: 0, air: false, ...o });
/** A creature sent flying, at about so many metres a second each way. */
const fly = (s, m, vx, vy, vz, o) => m.toss(about(s, vx, 4), about(s, vy, vy * 0.4), about(s, vz, 4), o);

// ------------------------------------------------------------------ the Z he writes, and the fire he writes it in

const Z = [[-12, -6.2], [12, -6.2], [-12, 6.4], [12, 6.4]]; // its corners in order, [x, z], to be read from above
const STROKES = [0, 1, 2].map((i) => gap(Z[i], Z[i + 1])); // how long each of the three is
const WHOLE = STROKES[0] + STROKES[1] + STROKES[2];

/** `d` metres along the Z: [x, z, heading]. */
function along(d) {
  let i = 0;
  while (i < 2 && d > STROKES[i]) d -= STROKES[i++];
  const yaw = heading(...Z[i], ...Z[i + 1]);
  return [...ahead(...Z[i], yaw, Math.min(d, STROKES[i])), yaw];
}
/** How far (x, z) is from the Z, and how far along it that is. */
function nearZ(x, z) {
  let best = [Infinity, 0];
  for (let d = 0; d < WHOLE; d += 0.4) {
    const off = gap([x, z], along(d));
    if (off < best[0]) best = [off, d];
  }
  return best;
}
// who he has just gone through when we catch up with him, still in the air: [creature, x, y, z, pitch, roll]
const STRUCK = [
  ['grub', -8.3, 1.7, -6.9, 0.3, 2.7], ['grub', -9.6, 0.7, -5.4, -0.7, -0.5], ['grub', -11.2, 2.3, -7.6, 0.8, 0.9],
  ['skitter', -7.2, 2.5, -7.6, 0.5, -0.9], ['skitter', -9.2, 2.9, -5.9, -0.6, 2.2], ['brute', -12.5, 1.6, -9.6, -0.5, -0.5],
];

/** A strip of flat colour along the ground from `a` to `b` ([x, z] each), `over` metres past both ends. */
function strip(s, a, b, y, wide, color, over = 0) {
  const yaw = heading(...a, ...b);
  const [x, z] = ahead(...a, yaw, -over);
  s.batch.add('zfill', x, y, z, wide, 1, gap(a, b) + over * 2, 0, yaw, 0, color);
}
/** What he leaves on the ground behind him: a burning strip, and tongues of flame (the game's ice crystals, dyed) about `high`. */
function track(s, a, b, wide, high = wide) {
  strip(s, a, b, 0.06, wide, 0xff5a14);
  strip(s, a, b, 0.08, wide / 2, 0xffd27a);
  const n = Math.floor(gap(a, b) / 0.6);
  for (let i = 0; i < n; i++) {
    const [x, z] = between(a, b, (i + 0.5) / n);
    const off = ((i % 3) - 1) * 0.22;
    s.batch.add('icicle', x + off, 0, z + off, high, high * (1.1 + 0.6 * wob(s.rt, 5, i)), high, 0, i * 2.4, 0, i % 2 ? 0xff9420 : 0xff5a10);
  }
}
/** And what is left of the Z once it has gone up. */
function ashes(s) {
  for (let i = 0; i < 3; i++) {
    strip(s, Z[i], Z[i + 1], 0.04, 1.6, 0x140a08, 1.2);
    strip(s, Z[i], Z[i + 1], 0.05, 0.6, 0xff6a1c);
  }
}
/** One rolling ball of an explosion, `r` across, `k` of the way (0..1) from a flash to `smoke`. */
function blast(s, x, y, z, r, k, seed, smoke = 0x5a2a4a) {
  if (k <= 0 || k >= 1) return;
  const size = r * ease.out5(Math.min(1, k * 1.8)) * (1 - ease.in3(k));
  const c = k < 0.16 ? mix(0xffffff, 0xffd25a, k / 0.16) : k < 0.4 ? mix(0xffd25a, FIRE, (k - 0.16) / 0.24) : mix(FIRE, smoke, (k - 0.4) / 0.6);
  s.batch.add('scuff', x, y + k * r * 0.7, z, size, size, size, seed, seed * 2.3 + k, 0, c);
}

// ------------------------------------------------------------------ the film

export default {
  id: 'zip',
  name: 'ZIP',
  line: 'DELIVERS!',
  bpm: 160,
  set: { stage: 'verdant', seed: 11, flat: 40, near: 1.2, look: WORLD }, // near: no grass within this of the lens

  build(s) {
    s.hero.outline();
    s.sway = 0; // a bend at the waist, + to his right: no joint has one, so it goes on over the pose
    s.hero.onPose = (rig) => (rig.chest.rotation.z += s.sway);
    s.streak = s.prop(streakParts({ ...s.ch.look, ...(skinOf('zip', s.hero.pm.skin) || {}).look }), { ink: false });
    s.note = s.prop(noteParts());
    s.parcel = s.prop(boxParts());
    s.lid = s.prop(lidParts(), { at: [0, 0.34, 0] });
    s.parcel.add(s.lid);
    const make = (type, o) => s.mob(type, { color: type === 'brute' ? PLUM : null, ...o });
    // the horde, in ranks behind one grub: that one
    s.lead = make('grub', { scale: 1.12, home: [0, 4.6, PI] });
    s.crowd = [s.lead];
    for (let i = 0; i < 30; i++) {
      const home = [about(s, ((i % 6) - 2.5) * 1.75, 0.2), about(s, 6.4 + Math.floor(i / 6) * 1.8, 0.2), PI];
      s.crowd.push(make(i % 8 === 7 ? 'brute' : i % 5 === 2 ? 'skitter' : 'grub', { home }));
    }
    // the field he signs. Brutes keep off the strokes, and he and the lens have the start of the first to themselves
    s.field = [];
    for (let i = 0; i < 84; i++) {
      const x = about(s, ((i % 12) - 5.5) * 2.7, 0.8);
      const z = about(s, (Math.floor(i / 12) - 3) * 2.45, 0.65);
      if (x > -10.5 && x < 0 && z > -8.6 && z < -3) continue;
      const [off, at] = nearZ(x, z);
      s.field.push(make(i % 6 === 2 && off > 3 ? 'brute' : i % 4 === 1 ? 'skitter' : 'grub', { home: [x, z, s.rnd() * TAU], off, at }));
    }
    s.struck = STRUCK.map(([type]) => make(type));
  },

  shots: [
    // ---- the stroll, in step. Something goes by
    {
      beats: 5,
      start(s) {
        s.only(s.crowd, s.streak);
        s.sunFrom(30, PI - 0.7);
        for (const m of s.crowd) stand(m, ...m.home, { walk: 1.4 });
      },
      cues: [
        [PASS - 0.08, (s) => s.hit('whoosh', 1.1, 1.5).sfx('dashjump', 0.7)],
        [PASS, (s) => s.cam.shake(0.5)],
      ],
      play(s, t) {
        const k = span(t, PASS - 0.06, PASS + 0.1);
        streakAt(s, k > 0 && k < 1, lerp(22, -34, k), 0.1, -PI / 2, 15);
        for (const m of s.crowd) {
          const big = m.type === 'brute';
          m.phase = (t / 0.375) * (big ? PI : TAU); // their feet come down on the beat
          // the wind of him gets to each of them in turn: over they lean, and rock back
          const u = t - PASS - (6 - m.x) * 0.022;
          m.roll = (big ? -0.5 : -1.15) * gust(u);
          if (u > 0) m.walk = 0;
        }
        s.cam.set([lerp(0.7, 0.25, span(t, 0, PASS)), 0.42, -1.7], [0, 0.98, 4], 46, key(t, [[0, 0.03], [PASS, 0]]));
        s.cam.hand = 1;
      },
    },

    // ---- he missed them. He has left a note
    {
      beats: 5,
      start(s) {
        const friends = s.crowd.slice(1, 9);
        s.only(s.lead, friends, s.note);
        s.sunFrom(30, PI - 0.6);
        stand(s.lead, 0, 2.5, PI);
        friends.forEach((m, i) => stand(m, [-1.5, 1.55, -2.9, 2.9, -0.8, 0.9, 2.2, -2.1][i], [3.1, 3.2, 4.2, 4.4, 4.8, 5, 5.6, 5.4][i], PI).face(0, 1.9, 0.8)); // all eyes on it
      },
      cues: [[LAND, (s) => s.hit('snap', 1).hit('pop', 0.7, 0.8)]],
      play(s, t) {
        const g = s.lead;
        const u = span(t, 0, LAND);
        // it goes cross-eyed at the thing on its nose; and then it looks at us
        g.pitch = key(t, [[0, -0.12], [LAND, -0.2], [LAND + 0.08, 0.1, 'out'], [1.4, 0.1], [1.52, -0.08, 'out3']]);
        g.roll = key(t, [[1.42, 0], [1.56, 0.2, 'back']]);
        if (u < 1) {
          // down like a leaf, from side to side
          const side = Math.sin(u * PI * 3) * (1 - u);
          s.note.position.set(side * 0.7, lerp(1.75, 0.62, u) - Math.abs(side) * 0.12, 1.66);
          s.note.rotation.set(0.1, PI, 0.1 * u - side * 0.9, 'YXZ');
        } else {
          const hit = ease.spring(span(t, LAND, LAND + 0.5));
          g.sy = 0.88 + hit * 0.12;
          stick(s.note, g, 0.35 - hit * 0.25);
        }
        s.cam.set([lerp(0.1, -0.12, t / 1.875), 0.74, key(t, [[0, -0.85], [LAND, -0.75], [1.875, -0.3, 'linear']])], [0, 0.64, 2.2], 36);
        s.cam.hand = 0.7;
      },
    },

    // ---- the entrance: a shoe at the lens, the parcel thrown up out of the picture, a knuckle to the
    // brim, that face; and the parcel caught without looking
    {
      beats: 5,
      start(s) {
        s.only(s.hero, s.parcel, s.lid);
        s.sunFrom(30, 0.9);
        enter(s, -4.4, 0, 0.35, SKID);
        s.sfx('slide', 1);
      },
      cues: [
        [0.375, (s) => s.hit('stomp', 0.9).sfx('land', 0.7).cam.shake(0.3)],
        [THROW, (s) => s.hit('whoosh', 0.6, 1.6)],
        [1.125, (s) => s.hit('snap', 1.2)],
        [CATCH, (s) => s.hit('thump', 1, 1.4).sfx('land', 0.6)],
      ],
      play(s, t) {
        const h = s.hero;
        h.pos.x = key(t, [[0, -4.4], [0.4, 0, 'out3']]);
        if (t < 0.36) {
          s.fx.dust(h.pos.x + 0.5, 0.05, 0.2, 2, 1.6, 1.1, 0.6, 0.7);
          for (let i = 0; i < 3; i++) s.fx.puff(h.pos.x + 0.62, 0.06, 0.1 + s.rnd() * 0.2, i ? FIRE : 0xffe0a0, 4 + s.rnd() * 4, 1 + s.rnd() * 2.4, 1 + s.rnd() * 2, 0.35, 9, 0.16);
        }
        // up out of the skid, each joint in its own time: hips past the upright and back, the chest, the arms
        const to = {
          roll: [[0.56, -0.16], [0.84, 0.2], [CATCH, 0.18], [1.58, 0.06, 'out'], [1.8, 0.17]],
          lean: [[0.6, -0.14]], splay: [[0.6, 0.18]],
          legL: [[0.62, 0.34]], kneeL: [[0.62, 0.5]], legR: [[0.6, -0.08]], kneeR: [[0.6, 0.05]],
          twist: [[0.66, 0.25], [1.05, -0.12]],
          armR: [[0.52, 0.5, 'out'], [0.62, 1.9, 'out3'], [0.85, 1.2]], elbR: [[0.52, 1.8], [0.62, 0.9], [0.85, 1.6]], sprR: [[0.62, 0.5]],
          armL: [[0.7, 0.5]], elbL: [[0.9, 1]], sprL: [[0.8, 0.6]],
          tail: [[0.5, 0.4], [0.62, 1], [0.9, 0.35]],
        };
        for (const j in to) to[j] = key(t, [[0.37, SKID[j]], ...to[j]]);
        h.pose(to, 1, 40);
        s.sway = key(t, [[0.5, 0], [0.9, -0.3, 'back']]); // and the shoulders the other way to the hips
        const up = ease.back(span(t, 1.05, 1.25));
        h.hand('R', [-0.21, 0.33, 0.3], { space: 'head', w: ease.out3(span(t, 0.8, 1)), pole: [-1, -0.1, 0.1] });
        h.look(lerp(0.25, 0.42, up), lerp(0.75, 0.04, up), up * 0.3);
        // the other palm goes out, and gives when the parcel comes
        h.hand('L', [0.8, key(t, [[CATCH, 0.24], [1.57, 0.1, 'out'], [1.8, 0.26, 'back']]), 0.04], { w: ease.io(span(t, 0.85, 1.3)), pole: [0.4, -1, -0.3] });
        s.cam.set(
          key(t, [[0, [2.3, 0.2, 0.95]], [0.42, [2.1, 0.22, 1], 'out'], [1, [1.85, 1.28, 2.15], 'io3'], [1.875, [1.65, 1.32, 2], 'linear']]),
          key(t, [[0, [0.2, 0.6, 0]], [0.42, [0.1, 0.66, 0], 'out'], [1, [0.14, 1.38, 0], 'io3'], [1.875, [0.16, 1.4, 0]]]),
          key(t, [[0, 54], [0.42, 50], [1, 36]]),
          key(t, [[0, 0.14], [1, -0.05, 'io3']]),
        );
      },
      after(s, t) {
        // from one hand, over the top, to the other
        const k = span(t, THROW, CATCH);
        if (k === 0) s.from = s.hero.point('foreR', [0, -0.35, 0]);
        s.parcel.position.copy(s.from).lerp(s.hero.point('foreL', [0, -0.35, 0]), k).y += hop(k, 1.35);
        s.parcel.rotation.set(k * TAU, 0.35, 0);
      },
    },

    // ---- on his marks: three lamps, and gone. The lens swings round after him, much too late; and up
    // they all go but one
    {
      beats: 6,
      start(s) {
        s.only(s.hero, s.parcel, s.lid, s.crowd, s.note, s.streak);
        s.sunFrom(26, -0.75);
        enter(s, 0, 0, 0, MARKS);
        s.crowd.forEach((m, i) => stand(m, (((i * 5) % 31) - 15) * 0.42, 22 + (i % 4) * 1.3, PI));
        stand(s.lead, -0.9, 21, PI);
      },
      cues: [
        [GO, (s) => {
          s.sunFrom(22, 0.85); // round to where he is going, for the lens to swing across it
          s.sfx('dashjump', 1, 1.1).sfx('fire', 0.8).hit('boom', 0.9).cam.shake(0.9);
          s.fx.ring(0, 0.12, 0, 0.4, 8, 0.45, TEAL, 'zthick');
          s.fx.dust(0, 0.1, 0, 26, 5, 1.6, 1.1, 0.9);
          s.fx.burst(0, 0.5, 0, FIRE, 40, 9, 0.6);
        }],
        [STRIKE, (s) => {
          for (const m of s.crowd) if (m !== s.lead) fly(s, m, 0, 23, 5.5, { grav: 20 }); // too high to be down again before the cut
          s.sunFrom(34, PI - 0.6); // and round again, on to the one he missed
          s.hold(0.06).sfx('crit', 0.8).cam.shake(0.4);
        }],
      ],
      play(s, t) {
        const h = s.hero;
        // each lamp rocks him; on the third his hips come up. Between the last two, a look at us: watch this
        h.pose(t < 0.75 ? { ...MARKS, lean: MARKS.lean + (t > 0.375 ? 0.07 : 0), tail: 0.4 + t } : SET, 1, 15);
        h.hand('R', [-0.36, 0.07, 0.56], { space: 'world', stretch: 1.7, pole: [-1, 0, 0] });
        const sly = key(t, [[0.4, 0], [0.5, 1, 'out3'], [0.72, 1], [0.8, 0, 'out3']]);
        h.look(-0.25 - sly * 0.6, key(t, [[0, 0.5], [0.2, 0.05, 'out3'], [0.75, 0.05], [0.9, 0, 'out3']]), 0.05 + sly * 0.12);
        // back an inch; and then nothing of him but the colours, and the fire where he trod
        const run = span(t, GO, STRIKE);
        h.visible = s.parcel.visible = s.lid.visible = run === 0;
        h.pos.z = run > 0 ? lerp(1.5, 22, run) : -0.14 * ease.io(span(t, GO - 0.16, GO));
        streakAt(s, run > 0 && run < 1, 0, h.pos.z + 0.6, 0, Math.min(9, h.pos.z));
        if (run > 0) track(s, [0, 0], [0, h.pos.z], 0.5);
        // he has missed it again. It rocks, and has a look at us
        s.lead.pitch = -0.9 * gust(t - STRIKE);
        s.lead.roll = key(t, [[STRIKE + 0.44, 0], [STRIKE + 0.58, 0.24, 'back']]);
        // the lens: on the ground beside him; dragged round, and along, by his going past; then in on that one
        const round = ease.back(span(t, GO + 0.02, GO + 0.3));
        const at = between([-2.65, 0.4, 2.3 - Math.min(t, GO) * 0.18], [-1.3, 1.2, 4.2], round);
        const a = lerp(2.06, 0.05, round);
        s.cam.set(
          at,
          between([at[0] + Math.sin(a) * 10, at[1] + lerp(0.95, 0.4, round), at[2] + Math.cos(a) * 10], [-0.7, 0.85, 21], ease.io(span(t, STRIKE + 0.1, STRIKE + 0.42))),
          key(t, [[0, 40], [GO, 38], [GO + 0.05, 76, 'out'], [GO + 0.32, 28, 'io'], [STRIKE + 0.42, 13, 'io'], [2.25, 12.2]]),
          key(t, [[0, 0.05], [GO, 0.09], [GO + 0.24, -0.06], [GO + 0.42, 0]]),
        );
        for (let i = 0; i < 3 && t < GO; i++) {
          const on = span(t, i * 0.375, i * 0.375 + 0.16);
          const x = s.ink.w - 37 + i * 13.5;
          s.ink.circle(x, 21, 6.4, INK);
          s.ink.circle(x, 21, on ? 5.2 * ease.back(on) : 4.4, on ? [0xffb03a, 0xffb03a, TEAL][i] : 0x2c2440);
        }
      },
      after: carry,
    },

    // ---- the big one. Time enough, running with him through whoever he has just hit, to tip his cap;
    // and then none at all, and from above: three strokes, a silence, and up it goes
    {
      beats: 8,
      start(s) {
        s.only(s.hero, s.field, s.struck, s.lead, s.note, s.parcel, s.lid);
        s.sunFrom(28, 0.95);
        s.blown = false;
        enter(s, ...along(5), STRIDE);
        for (const m of s.field) stand(m, ...m.home, { walk: 0.5 });
        s.struck.forEach((m, i) => {
          const [, x, y, z, pitch, roll] = STRUCK[i];
          stand(m, x, z, 0.8, { y, pitch, roll }).toss(-1, 2, 0, { grav: 0, spin: [2, 1, 2] }).flash = 0;
        });
        stand(s.lead, -5.2, -8.1, 0.05);
      },
      cues: [[0, (s) => s.hit('whoosh', 0.9, 0.5)]],
      play(s) {
        const h = s.hero;
        const c = s.rt; // by the clock: `t` runs slow here, for whoever is in the air
        const boom = c - BANG;
        s.slow = c < 0.5 ? 0.16 : boom < 0 ? 1 : 0.45;
        const d = key(c, [[0, 5], [0.5, 6.4, 'linear'], [0.75, STROKES[0], 'in'], [1, STROKES[0] + STROKES[1], 'linear'], [1.25, WHOLE, 'linear']]);
        const [x, z, yaw] = along(d);
        h.pos.set(x + 1.6 * ease.out(span(c, 1.25, 1.4)), 0, z); // he stops just past the end of it, his back to it all
        h.yaw = yaw;
        h.auto = c > 0.5;
        h.pose(h.auto ? SPRINT : { ...STRIDE, legR: 1.35 - c * 0.3, kneeR: 1.7 - c * 0.8, legL: c * 0.2 - 0.75, kneeL: 0.9 + c * 0.75 }, 1, 200);
        const tip = ease.io(span(c, 0.05, 0.25) * (1 - span(c, 0.5, 0.6)));
        h.hand('R', [-0.2, 0.33, 0.3], { space: 'head', w: tip, pole: [-1, -0.2, 0.2] });
        h.look(-0.85 * tip, 0.02, 0.14 * tip);
        s.lead.face(x, z); // it watches him go by, again
        // the lens: ahead of him; then up like a cork
        const k = ease.io(span(c, 0.5, 0.98));
        const high = key(c, [[0.98, 24], [BANG, 24.6, 'linear'], [BANG + 0.1, 25.4, 'out'], [3, 27, 'linear']]);
        const roll = key(c, [[0, 0.07], [0.5, 0.04], [0.98, -0.05], [3, 0.03, 'linear']]);
        s.cam.set(between([x + 1.8, 0.45, z + 2.7], [0, high, 4.6], k), between([x + 0.15, 1.05, z], [0, 0, 0], k), lerp(47, 41, k), roll);
        s.speed = c > 0.5 && c < 1 ? 0.7 : 0;
        // everybody goes flying: those already in the air, and those he meets
        for (const m of s.struck) if (c >= 0.5 && !m.grav) fly(s, m, -3, 8, 0, { grav: 20 });
        for (const m of s.field) {
          if (m.air || m.off > 1.3 || d < m.at) continue;
          const [px, pz] = along(m.at);
          fly(s, m, (m.x - px) * 8, 7, (m.z - pz) * 9, { grav: 30 });
        }
        if (boom < 0) {
          for (let i = 0, left = d; i < 3 && left > 0; left -= STROKES[i++]) {
            track(s, Z[i], left < STROKES[i] ? [x, z] : Z[i + 1], 0.75 + span(c, 1.25, BANG) * 0.5, lerp(0.75, 1.4, span(c, 0.5, 1)));
          }
          return;
        }
        // and there it goes, and all the rest of them with it
        if (!s.blown) {
          s.blown = true;
          s.impact(0.12).sfx('boom', 1).cam.shake(1);
          s.fx.ring(0, 0.2, 0, 2, 26, 0.7, 0xffe0a0, 'zthick');
          for (const m of s.field) {
            const out = 17 / Math.hypot(m.x, m.z);
            if (!m.air) fly(s, m, m.x * out, 16, m.z * out, { land: 'on', grav: 16 });
          }
        }
        ashes(s);
        for (let i = 0; i < 60; i++) {
          const [bx, bz] = along(((i + 0.5) / 60) * WHOLE);
          blast(s, bx + Math.sin(i * 7.1) * 0.6, 0.4, bz + Math.cos(i * 5.3) * 0.6, 3 + Math.sin(i * 3.7) * 1.1, boom / 0.95 - (i % 5) * 0.035, i);
        }
        // up past it comes the one with the note, has a think, and goes down again
        const up = key(boom, [[0, 0], [0.36, 0.887, 'out3'], [0.75, 0.885, 'linear'], [1.125, 0, 'in3']]);
        stand(s.lead, 0.35, 4.6 * up + 0.8, 0, { y: high * up, pitch: 0.4 - PI / 2, roll: key(boom, [[0, -5], [0.5, 0.05, 'out3'], [0.75, 0.12], [1.125, 1.5, 'in']]) });
      },
      after: carry,
    },

    // ---- the post. Down it comes; there he is; here is its parcel; he looks at his watch; there he isn't
    {
      beats: 7,
      start(s) {
        const rain = s.field.slice(20, 30);
        s.only(s.hero, s.lead, s.note, s.parcel, s.lid, s.streak, rain);
        s.sunFrom(30, 0.5);
        enter(s, -0.62, -0.1, 0.22, LEAN);
        stand(s.lead, 0.4, 0, 0);
        rain.forEach((m, i) => {
          stand(m, i * 1.25 - 5.5, -4 - ((i * 3) % 5) * 1.3, 0, { y: 2 + ((i * 7) % 10) * 1.3 }).toss(0, -6, 0, { land: 'lie', grav: 20 }).flash = 0;
        });
      },
      cues: [
        [0.12, (s) => s.hit('stomp', 1).sfx('oom', 0.7).fx.dust(0.4, 0.05, 0.2, 14, 2.4, 0.8, 0.8, 0.7)],
        [HERE - 0.1, (s) => s.hit('whoosh', 0.9, 1.6)],
        [HERE, (s) => s.hit('snap', 1).fx.dust(-0.6, 0.05, 0, 12, 2, 0.8, 0.9, 0.8)],
        [DROP, (s) => s.hit('thump', 1, 1.3).sfx('land', 0.6).fx.dust(1, 0.05, 1.15, 10, 1.6, 0.5, 0.6, 0.5)],
        [AWAY, (s) => s.sfx('dashjump', 0.8, 1.2).hit('whoosh', 1, 1.4).fx.dust(-0.8, 0.1, 0, 16, 3, 1, 1, 0.9)],
      ],
      play(s, t) {
        const h = s.hero;
        const g = s.lead;
        // down; and flat, and long, and as it was
        g.y = lerp(1.7, 0, span(t, 0, 0.12));
        const flat = t < 0.12 ? 0 : 1 - ease.spring(span(t, 0.12, 0.6));
        // in; and out
        const into = span(t, HERE - 0.07, HERE);
        const out = span(t, AWAY, AWAY + 0.08);
        h.visible = into === 1 && out === 0;
        if (out > 0) streakAt(s, out < 1, lerp(-1, -9, out), 0, -PI / 2, 7);
        else streakAt(s, into > 0 && into < 1, lerp(-6, 0, into), 0, PI / 2, 7);
        const land = ease.spring(span(t, HERE, HERE + 0.4));
        h.pose({ ...LEAN, roll: LEAN.roll - (1 - land) * 0.3 }, 1, 40);
        h.hand('L', [0.24, 0.02, 0.14], { space: 'head', pole: [1, -0.2, -0.1] });
        // the parcel lobbed over; and then the wrist up, to see how long that leaves
        const watch = ease.out3(span(t, DROP, DROP + 0.18));
        h.hand('R', key(t, [[HERE, [-0.78, 0.1, 0.25]], [0.6, [-0.76, -0.1, 0.25]], [0.72, [-0.62, 0.42, 0.45], 'out'], [1.02, [-0.5, 0.1, 0.4]], [1.24, [-0.02, 0.34, 0.42], 'out3']]), { pole: [-1, -0.6 + watch * 0.5, -0.2] });
        h.look(key(t, [[HERE, 0.5], [0.72, 0.3], [0.92, -0.1], [DROP, -0.1], [1.26, -0.2, 'out3']]), 0.06 + watch * 0.3, 0.12);
        // the grub gives under his elbow, and rocks when it is gone. It looks at him, at the parcel, at us
        const under = h.visible ? 0.1 * land : 0;
        g.sy = 1 - flat * 0.4 - under;
        g.sx = g.sz = 1 + flat * 0.25 + under * 0.4;
        g.roll = key(t, [[HERE, 0], [HERE + 0.12, -0.12, 'out'], [AWAY, -0.08], [AWAY + 0.14, 0.34, 'out'], [AWAY + 0.4, -0.06], [2.22, 0], [2.36, 0.2, 'back']]);
        g.yaw = key(t, [[HERE, 0], [HERE + 0.2, -0.45, 'out'], [AWAY, -0.35], [1.92, 0.25], [2.22, 0.25], [2.32, 0.05, 'out3']]);
        g.pitch = key(t, [[AWAY, 0], [1.92, 0.26], [2.22, 0.26], [2.32, -0.12, 'out3']]);
        // the field behind them is still burning
        ashes(s);
        for (let i = 0; i < 2; i++) track(s, Z[i], Z[i + 1], 0.3, 0.55 - i * 0.2);
        const push = ease.io(span(t, AWAY + 0.05, 2.625));
        s.cam.set(between([0.25, 0.7, 4.1], [0.55, 0.6, 3.1], push), between([0.15, 0.93, 0], [0.6, 0.58, 0], push), lerp(42, 36, push), 0.03);
      },
      after(s, t) {
        const p = s.parcel;
        const k = span(t, 0.72, DROP);
        p.visible = s.lid.visible = t >= HERE;
        p.position.copy(s.hero.point('foreR', [0, -0.3, 0.05])).lerp(V(1, 0, 1.15), k).y += hop(k, 1.25);
        p.rotation.set(k * TAU, -0.35, 0);
        // it ticks, faster and faster; it stops; and it opens
        ticking(s, t, TICKS);
        const open = ease.out(span(t, 2.34, 2.625));
        s.lid.position.y += open * 0.12;
        s.lid.rotation.x = -open * 0.45;
        p.scale.setScalar(1 + open * 0.14);
        if (open > 0) s.batch.add('beam', p.position.x, 0.3, p.position.z, 0.46 + open * 0.12, 4 * open, 0.46 + open * 0.12, 0, 0, 0, 0xffc860);
        stick(s.note, s.lead);
      },
    },
  ],

  // Swing, in C. They have an oom-pah and a kazoo that knows two notes. He has a tune, and it starts
  // with the same two, which are a doorbell: "ding, dong, spe-cial de-LIV-er-y". Twice he is off
  // before the end of it. It is only delivered on the card.
  score(m) {
    const [stroll, note, entrance, marks, field, post, card] = [0, 1, 2, 3, 4, 5, 'splash'].map((i) => m.shot(i));
    /** Whatever `play` writes, with a swing: the second half of every beat comes late. */
    const swing = (play) => {
      const from = m.notes.length;
      play();
      for (const n of m.notes.slice(from)) {
        const b = n.t / m.beat;
        const k = b % 1;
        n.t = (b - k + (k < 0.5 ? k * 1.24 : 0.62 + (k - 0.5) * 0.76)) * m.beat;
      }
    };
    /** The grub has a question: the doorbell, upside down. */
    const eh = (at) => m.seq('kazoo', at, 'C4 E4', { step: 0.2, vol: 1.6 });
    /** The band: the tune on the horns, a bass walking in octaves, chops on the off beats, and a kit. */
    const band = (at, tune, bass, chops, kit) =>
      swing(() => {
        m.seq('brass', at, tune, { step: 0.5, vol: 1.15, gate: 0.7 });
        m.seq('pick', at, bass, { step: 0.5, vol: 1.1, gate: 0.8 });
        for (const id of ['organ', 'honky']) m.seq(id, at, chops, { step: 0.5, vol: 0.42, gate: 0.45 });
        m.drums(at, kit, { step: 0.5, vol: 0.9 });
      });

    // ---- them; and something is coming; and something has been
    m.seq('tuba', stroll, 'C2 G1 C2 G1', { step: 1, vol: 0.8, gate: 0.5 });
    m.seq('accordion', stroll, '. E4+G4 . E4+G4 . E4+G4 . E4+G4', { step: 0.5, vol: 0.9, gate: 0.4 });
    m.seq('kazoo', stroll, 'E4 C4 E4 C4', { step: 1, vol: 1.3, gate: 0.6 });
    m.drums(stroll, { stomp: 'x.x.x.x.', shaker: '.x.x.x.x' }, { step: 0.5, vol: 0.6 });
    m.swell(stroll + 2.4, 1.6, 1.2).hit('slash', stroll + 4, 1.2, 0.7).hit('boom', stroll + 4, 0.6, 1.5).air(stroll + 4, 2, 800, 1.5);

    // ---- the note comes down like a leaf, a doorbell to each side of it. It is read, slowly
    m.seq('flute', note, 'G5 E5 F5 D5 E5 C5', { step: 0.25, vol: 0.75 });
    m.note('pizz', note + 1.5, 'C4+G4', 0.5, 1);
    m.seq('pizz', note + 2.5, 'E4 . C4', { step: 0.5, vol: 0.7 });
    eh(note + 3.8);
    m.hit('whoosh', note + 4.1, 1, 1.2);

    // ---- brakes, a fill, and the band: the tune as far as "spe-cial de-"
    m.hit('scratch', entrance, 0.9, 0.6).hit('crash', entrance + 1, 0.7);
    m.drums(entrance, { snare: 'oxX' }, { step: 1 / 3 });
    m.seq('bell', entrance + 1, 'E6 C6', { step: 1, vol: 0.5 });
    band(entrance + 1, 'E5+C5 . C5+G4 . G4+E4 A4+E4 >C5+G4 .', 'C2 C3 E2 E3 G2 G3 C2 .', '. E4+G4+A4 . E4+G4+A4 . E4+G4+A4', { kick: 'x...x.X.', snare: '..x...x.', ride: 'x.xxx.x.' });

    // ---- three pips, and gone; and up they all go but one
    const strike = marks + m.sec(STRIKE);
    for (let i = 0; i < 3; i++) m.note('square', marks + i, i < 2 ? 'E5' : 'E6', i < 2 ? 0.3 : 0.9, 1.3);
    m.drums(marks, { thump: 'x.x.x.x.x.x.', hat: '......ooxxXX' }, { step: 0.25, vol: 0.7 });
    m.riser(marks + 1, 2, 0.8);
    m.seq('brass', marks + 3, 'G4 C5 E5 G5', { step: 0.15, vol: 0.8 });
    m.note('brass', strike, 'C5+E5+G5', 0.6, 1).hit('impact', strike, 0.9).hit('crash', strike, 0.9);
    eh(marks + 5);
    m.hit('whoosh', marks + 5.4, 0.8, 0.8);

    // ---- time holds its breath; a chord for each stroke; a fuse; and up it goes
    m.note('choir', field, 'C4+G4+E5', 1.3, 0.9).note('sub', field, 'C2', 1.3, 0.5);
    m.seq('bell', field + 0.3, 'E6 G6 C7', { step: 0.2, vol: 0.4 });
    ['C4+G4', 'E4+C5', 'G4+E5', 'C5+G5'].forEach((chord, i) => {
      const at = field + m.sec(0.5 + i * 0.25);
      m.note('brass', at, chord, 0.35, 1).hit('slash', at, 1.2, 0.8 + i * 0.15).hit('kick', at, 0.9);
    });
    m.air(field + m.sec(1.3), 1.5, 6000, 0.7);
    const bang = field + m.sec(BANG);
    m.hit('impact', bang, 1.2).hit('boom', bang, 1.1).hit('crash', bang, 1).note('braam', bang, 'C1', 1.6, 0.9);
    // the grub goes up on a swanee whistle, hangs there, and comes down on it
    m.seq('whistle', bang + 0.25, 'C5 D5 E5 F5 G5 A5 B5 C6 D6 E6 F6 G6 A6 B6 C7', { step: 0.05, vol: 0.7, gate: 1.5 });
    m.note('whistle', bang + 1, 'C7', 1, 0.7);
    m.seq('whistle', bang + 2, 'C7 B6 A6 G6 F6 E6 D6 C6 B5 A5 G5 F5 E5 D5 C5', { step: 0.066, vol: 0.7, gate: 1.5 });

    // ---- it lands. A doorbell, a bass and two fingers; and somebody whistling "spe-cial de-"
    m.note('tuba', post + m.sec(0.12), 'C2', 0.5, 1);
    m.seq('bell', post + 1, 'E6 C6', { step: 1, vol: 0.9 });
    swing(() => {
      m.seq('pick', post + 1, 'C2 . E2 . G2', { step: 0.5, vol: 1, gate: 1.4 });
      m.seq('whistle', post + 3, 'G5 A5 C6', { step: 0.5, vol: 0.8 });
      m.drums(post + 1, { snap: '..x...x', brush: 'xoxoxox' }, { step: 0.5, vol: 1.2 });
    });
    // and then only the ticking
    const tick = (at) => m.hit('tick', at, 3).hit('rim', at, 0.6, 1.3);
    for (const q of TICKS) tick(post + m.sec(q));
    eh(post + 6);
    m.swell(post + 6.3, 0.7, 1);

    // ---- delivered; and somebody is at your door
    m.hit('impact', card, 1.2).hit('boom', card, 1.1).hit('crash', card, 1);
    band(
      card,
      'E5+C5 . C5+G4 . G4+E4 A4+E4 C5+G4 >E5+C5 | - D5+A4 C5+F4 . F4+G4+B4 F4+G4+B4 >G4+B4+D5 .',
      'C2 C3 E2 E3 G2 G3 E2 E3 | F2 F3 A2 A3 G2 G2 B2 .',
      '. E4+G4+A4 . E4+G4+A4 . E4+G4+A4 . E4+G4+A4 | . F4+A4+C5 . F4+A4+C5',
      { kick: 'x...x...x...xxX.', snare: '..x...xo..x.xxX.', ride: 'x.xxx.xxx.xx....' },
    );
    swing(() => m.seq('lead', card, 'E5 . C5 . G4 A4 C5 >E5 | - D5 C5 . G5 G5 >B5 .', { step: 0.5, vol: 0.9, gate: 0.8 }));
    m.drums(card + 7, { snare: '.ox', tom: '..x' }, { step: 1 / 3 });
    m.note('brass', card + 8, 'E5+G5+C6', 0.35, 1.3).note('pick', card + 8, 'C2+C3', 0.5, 1.2);
    m.hit('kick', card + 8, 1.1).hit('snare', card + 8, 1).hit('crash', card + 8, 0.6);
    m.seq('bell', card + 9, 'E6 C6', { step: 1, vol: 1 });
    for (const q of TICKS2) tick(card + m.sec(q));
  },

  // The parcel goes off, the grub with it; and out of the smoke comes the next one, held out to you
  splash: {
    len: 4.5,
    side: 1,
    yaw: -0.42,
    colors: { bg: 0x1fc7bd, bg2: 0x0b6f8f, slab: 0xff7a2e, slab2: 0xd8401c, pattern: 0xfff0c8, name: 0xffffff, name2: 0xffe27a, edge: INK, band: INK, tag: 0xffffff },
    pattern: 'stripes',
    cam: { fov: 50, dist: 2.75, aim: 1.08, up: 0.85, roll: -0.08 },
    from: { lean: 0.6, legL: 1.2, kneeL: 1.8, legR: 0.2, kneeR: 1.6, armL: 0.4, elbL: 1.8, armR: 0.4, elbR: 1.8 },
    pose: { lean: 0.4, twist: 0.35, roll: 0.14, legL: -0.7, kneeL: 0.5, legR: 1.15, kneeR: 1.2, splay: 0.14, head: -0.3, tail: 1.5 },
    start(s, h) {
      for (const o of [s.parcel, s.lid, s.note, s.lead]) o.visible = true;
      s.parcel.scale.setScalar(1);
      s.lead.color = [0.16, 0.12, 0.16]; // soot
      s.sunFrom(24, -0.5);
      s.sfx('boom', 1);
      h.pos.x = 0.2;
      h.hand('L', [0.22, 0.36, 0.28], { space: 'head', pole: [1, 0.1, 0] });
      h.look(0.02, -0.12, 0.12);
    },
    play(s, t, dt, h) {
      // it starts to tick. Go on, take it
      h.hand('R', [-0.26, 0.16, key(t, [[3.3, 0.85], [3.55, 1.02, 'back']])], { pole: [-1, -0.8, 0], stretch: 1.8 });
    },
    after(s, t, dt, h) {
      const { y } = h.pos;
      s.parcel.position.copy(h.point('foreR', [0, -0.32, 0])).y -= 0.1;
      s.parcel.rotation.set(0.12, -0.2, 0.1);
      ticking(s, t, TICKS2);
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4;
        const r = ease.out3(span(t, 0, 0.6)) * (1.2 + (i % 5) * 0.5);
        blast(s, Math.cos(a) * r, y + 1.1 + Math.sin(a) * r * 0.8, -1.2 - (i % 3) * 0.4, 2, t / 0.8 - (i % 4) * 0.04, i, 0xff8a2e);
        // what is left of the box
        if (t < 0.6) s.batch.add('cable', Math.cos(a) * t * (7 + (i % 4)), y + 1 + Math.sin(a) * t * 7 - t * t * 5, t * 2 - 0.5, 0.34, 0.26, 0.02, t * 9 + i, t * 7, i, i % 5 ? 0xd9a566 : TEAL);
      }
      const gone = span(t, 0, 0.5);
      stand(s.lead, lerp(-0.3, -2.3, gone), lerp(-0.6, 1.2, gone), 0, { y: y + lerp(0.4, 1.9, ease.out(gone)), roll: 0.3 + t * 3.2, pitch: 0.1 });
      stick(s.note, s.lead);
      s.lead.visible = s.note.visible = gone < 1;
    },
  },
};
