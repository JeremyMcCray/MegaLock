// "Dominoes": Snik & Tusk, one volley of darts, and a whole horde goes like a line of dominoes. A
// loop with no join, and not a word on the screen.
//
// Seen from straight above. The horde rushes in from every side and falls into place as one great
// two-armed spiral, in bands of violet and blue. Absolute Zero stops it dead. The first of each arm
// have poison darts in them, and Blightspitter does the rest: what dies poisoned bursts, the burst
// poisons the next few, and three tenths of a second later they burst. So two green fuses run round and
// out through the spiral, one band of colour a beat, until nothing is left but what it dropped. A
// magnet pulls all of that in to the hero, and behind it the next horde is already on its way, into the
// same spiral.
//
// Why Snik & Tusk: no other hero has a chain reaction. It is his own weapon's evolved form.
//
// What is the game's own, and what is arranged. The game's: the enemies and their health (third
// stage, two minutes in), every weapon, every blow, the freeze, the chain, what falls, the magnet.
// Arranged: where each enemy stands; that they all march at one pace (RUN) and so hold the pattern;
// when his two weapons go off, once each a lap (`hold`, below: left alone they would fire on, and
// darts landing between two beats would put the two fuses out of step); and when the magnet comes.
//
// The numbers lean on one another. A dart must hurt a leader and not kill it, so that the freeze kills
// them all on one frame and the two fuses keep step. One dose of poison must finish a frozen beetle in
// one bite, or it dies off the beat. And an arm must end on a band of beetles: a wisp takes two doses,
// and the tail of an arm may get only one. After a change here, or to the health of a beetle or a wisp,
// or to either weapon, look at when they die: it should be every 18th frame and never between.
//
// Check it with   node tools/clip.mjs check dominoes --twice   and record it with   python tools/clip.py dominoes

import { TAU, clamp } from '../util.js';

// ------------------------------------------------------------------ the beat (seconds of the lap)

// The beat is 0.3 s: a dose of poison first bites that long after it goes in (venom.js), so that is the
// step of the chain, and nothing here can hurry it.
const FREEZE = 0.2; // Absolute Zero: the horde stops, the leaders die of it, and the chain is off
const DARTS = FREEZE - 0.28; // four darts, in time to be in the leaders by then but not to have bitten
const MAGNET = 5.62; // the beat after the last of them
const LEN = 7.5; // 25 beats, so the pulse carries on across the join
const WARM = 0.8; // the magnet has everything home by this long before the end

// ------------------------------------------------------------------ the spiral (metres)

// Two arms, each the other turned half round. One sets out beside the hero, runs up the picture, over
// the top, all the way down the far side, and under everything to the edge it leaves by. Both are made
// of straight runs and half circles, so the lanes and the gaps between them are the same width all over,
// and a tall picture is full from edge to edge.
const LANE = 6.4; // from the middle of one lane to the middle of the next: more bare ground between them than a burst can cross
const NEAR = LANE / 2 + 0.2; // the lane beside the hero, from him
const RUNS = 5.45; // half the length of the straights
const ROW = 1.1; // from one rank of an arm to the next...
const FILE = 1.1; // ...and from one of its three files to the next
const RANKS = 3; // ranks a burst reaches, so what goes in one beat: a band of one colour
const BANDS = ['wisp', 'skitter'];
const LONG = 60; // ranks in an arm: up to the edge of the picture, and ending on a band of beetles
const RUN = 7; // m/s they all march at: a beetle's own pace

// ------------------------------------------------------------------ the lens

const WIDE = 23.2; // metres across the picture
const FOV = 24;
const HIGH = ((WIDE * 16) / 9 / 2) / Math.tan((FOV * Math.PI) / 360);
const DOWN = 1; // the hero is this far above the middle, since YouTube covers the foot of the picture

/** The middle of the first arm `s` metres along it, from the hero, and the way it is going there: [x, z, dx, dz]. */
function along(s) {
  if (s < RUNS) return [NEAR, -s, 0, -1];
  s -= RUNS;
  // over the top, from the lane beside him to the outer lane on the other side
  const r1 = NEAR + LANE / 2;
  if (s < Math.PI * r1) {
    const a = s / r1;
    return [NEAR - r1 + r1 * Math.cos(a), -RUNS - r1 * Math.sin(a), -Math.sin(a), -Math.cos(a)];
  }
  s -= Math.PI * r1;
  if (s < 2 * RUNS) return [-NEAR - LANE, -RUNS + s, 0, 1];
  s -= 2 * RUNS;
  // and under everything
  const r2 = r1 + LANE;
  const a = s / r2;
  return [r2 - NEAR - LANE - r2 * Math.cos(a), RUNS + r2 * Math.sin(a), Math.sin(a), Math.cos(a)];
}

/** Everyone's place, from the hero: { x, z, r, a, type }. */
const PLACES = (() => {
  const out = [];
  const put = (x, z, type) => {
    for (const half of [1, -1]) out.push({ x: x * half, z: z * half, r: Math.hypot(x, z), a: Math.atan2(z * half, x * half), type });
  };
  // each arm comes to a point beside the hero: its first is the nearest to him, and takes a dart
  put(NEAR - 0.5, 0, BANDS[0]);
  for (let rank = 1; rank < LONG; rank++) {
    const [x, z, dx, dz] = along(rank * ROW);
    const type = BANDS[Math.floor(rank / RANKS) % BANDS.length];
    for (const file of rank === 1 ? [0, 1] : [-1, 0, 1]) put(x - dz * FILE * file, z + dx * FILE * file, type);
  }
  return out;
})();

/** How far out somebody who will stop at `r` still is, `n` frames before the freeze (they hurry when far off: enemies.js). */
function outAt(r, n) {
  for (let i = 0; i < n; i++) r += (RUN * (1 + clamp((r - 11) / 20, 0, 1) * 0.7)) / 60;
  return r;
}
/**
 * Is a spot (from the hero) out of the picture, by enough to hide a beetle and its shadow? Shadows fall
 * down the picture and a little to the left, a long way from a wisp over low ground: so those who come
 * in at the top and on the right have farther to come, or their shadows would be there before them. Not
 * beside the ruin that stands just out of the picture on the right, or they would have to climb it.
 */
function unseen(x, z) {
  const ruin = z > -21.5 && z < -9;
  return x < -WIDE / 2 - 1.3 || x > WIDE / 2 + (ruin ? 1.3 : 3.3) || z < DOWN - (WIDE * 8) / 9 - 5.8 || z > DOWN + (WIDE * 8) / 9 + 1.3;
}
// how many frames before the freeze each has to set out: when it is only just out of the picture
for (const p of PLACES) {
  p.n = 0;
  for (let r = p.r; !unseen(Math.cos(p.a) * r, Math.sin(p.a) * r); r = outAt(r, 1)) p.n++;
}

/** One of them, set down where it is `n` frames before the freeze. */
function enter(k, p, n) {
  const g = k.g;
  const at = g.pc.pos;
  const r = outAt(p.r, n);
  const x = at.x + Math.cos(p.a) * r;
  const z = at.z + Math.sin(p.a) * r;
  const e = g.enemies.spawn(p.type, x, z);
  // a wisp flies level with the hero, or just over the ground if that is higher (enemies.js): set it there,
  // or those put down again by k.again() would be seen to drop
  if (e.type.fly) e.y = Math.max(g.world.surfaceAt(x, z) + 1.1, at.y + 0.6);
  e.speed = RUN;
  e.phase = p.r * 0.9 - (n / 60) * (3 + RUN); // their legs go in a ripple outward, the same every lap
}

/** Frames from now to the freeze that this script is working toward (below 0: it has been). */
const toFreeze = (k, secs) => Math.round((FREEZE - secs) * 60);

/** Those due to come into the picture on this frame. */
function arrivals(k, n) {
  for (const p of PLACES) if (p.n === n) enter(k, p, n);
}

/** His weapons go off when the script says, and not between. */
function hold(k) {
  for (const w of k.g.run.weapons) w.t = 9;
}
/** The set-up over again, with the hero sitting just as he was: k.again() stands him to attention for an instant. */
function roundAgain(k) {
  const m = k.g.model;
  const was = m.pose && typeof m.pose === 'object' ? { ...m.pose } : null; // (in node there is no figure)
  k.again();
  if (was) Object.assign(m.pose, was);
}

const weapon = (k, id) => k.g.run.weapons.find((w) => w.def.id === id);

export default {
  id: 'dominoes',
  hero: 'snik',
  seed: 16, // a map with open, nearly level ground where he stands
  stage: 2,
  powers: false,
  calm: true, // a lens that never moves: the pattern is the thing, and the loop hangs on it
  name: 'the spiral',
  len: LEN,
  warm: WARM,

  setup(k) {
    k.place(6, -30, 0);
    k.build({
      weapons: { blowpipe: { damage: 27, count: 1, evolve: true }, frost: { size: 10, duration: 6, evolve: true } },
      tomes: { curse: 1, linger: 3 },
      items: { belt: 2 },
    });
    k.clock(2.28);
    hold(k);
    // those who are in the picture by now
    const n = toFreeze(k, -WARM);
    for (const p of PLACES) if (p.n > n) enter(k, p, n);
  },

  play(k) {
    // the lap is over but for the next horde, which is on its way in: from here it is the first one again
    if (k.at(LEN - WARM)) roundAgain(k);
    const lap = Math.round(k.lap * 60);
    const at = (secs) => lap === Math.round(secs * 60);
    if (at(DARTS)) weapon(k, 'blowpipe').t = 0;
    else if (at(FREEZE)) weapon(k, 'frost').t = 0;
    else hold(k);
    if (at(MAGNET)) k.g.usePower('magnet');
    // the horde of this lap, and at the end of it the horde of the next
    arrivals(k, toFreeze(k, k.lap));
    arrivals(k, toFreeze(k, k.lap - LEN));
    // the wind and the clouds' shadows go out and back once a lap, so they are where they were when it goes
    // round; and so does the hero's own clock, which swishes Tusk's tail
    k.g.gfxTime = 30 + 0.8 * Math.sin((k.lap / LEN) * TAU);
    k.g.model.time = 5 + 1.2 * Math.sin((k.lap / LEN) * TAU);
  },

  camera: (k) => k.above({ dist: HIGH, tilt: 89.5, fov: FOV, ahead: -DOWN, aim: 0, ease: 0 }),
};
