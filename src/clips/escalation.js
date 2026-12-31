// "Power escalation": Kai Frost against the same horde at level 1, 10, 20, 30 and 40.
//
// It opens on a level 40 fight, already going (the hook: Kai in the middle of a full screen of
// enemies, his waves out), cuts back to level 1, and climbs. Every step is the same wall of enemies
// coming down the picture at him, in the same places, so the only thing that changes is Kai, and how
// far down the picture the wall gets is the measure of him: at level 1 it rolls over him, at level 40
// it never leaves the top. It ends there, and the video loops straight back into the hook.
//
// Why Kai: his Riptide is the biggest shape any hero puts on the ground. Each wave is a white wall
// rolling 14 m and more in a straight line, and it throws what it hits, so more power is plainly
// MORE on a phone with the sound off: one wave at a time, then two, then four that leave the horde
// cold and slow (Rogue Wave), then seven, then ten with Cold Snap freezing a trail of ice behind each.
//
// (He stood in the middle of the horde at every level at first. In the real picture a level 1 hero
// standing still is under a heap of grubs within a second, and so is a level 10 one: two shots of
// the same pink heap. Hence the wall, which leaves him in the open for as long as he can hold it.)
//
// Check it with   node tools/clip.mjs check escalation   and record it with   python tools/clip.py escalation

// The horde: as many as the game ever has at once (380), nine minutes into a run. Nothing big starts
// within 16 m: a brute's blow is a third of Kai's health.
const MINUTES = 9;
const SMALL = { grub: 3, skitter: 1 };
const ROUND = [-11, -27, 11, 14]; // the hook: all round Kai. Metres from him: 11 either side, 27 up the picture, 14 down it
const WALL = [-10, -39, 10, -6]; // the steps: a wall 20 m wide and 33 m deep, its front 6 m up the picture from him
const horde = (k, box, seed) => {
  k.horde({ n: 370, mix: SMALL, box, clear: 5.5, minutes: MINUTES, seed });
  k.horde({ n: 10, mix: { brute: 1 }, box, clear: 16, minutes: MINUTES, seed: seed + 100 });
};

// Each build is made of the level-up cards a run deals (kit.js: k.build), and the level is 1 + the cards.
const BUILDS = {
  1: {},
  10: { weapons: { riptide: { count: 1, damage: 2, cooldown: 2, size: 2 } }, tomes: { might: 2 } },
  20: { weapons: { riptide: { count: 3, damage: 4, cooldown: 3, size: 3, evolve: true } }, tomes: { vigor: 1, might: 2, haste: 2 } },
  30: { weapons: { riptide: { count: 5, damage: 5, cooldown: 5, size: 4, evolve: true } }, tomes: { vigor: 1, might: 4, haste: 3 }, volley: 1 },
  40: { weapons: { riptide: { count: 7, damage: 7, cooldown: 6, size: 5, evolve: true } }, tomes: { vigor: 1, might: 6, haste: 4 }, volley: 2 },
};

const fight = (level, box = WALL, seed = 1) => (k) => {
  k.build(BUILDS[level]);
  horde(k, box, seed);
};

// From high up behind him, so that the waves roll up the tall picture; farther off as he grows.
// (No farther than this: Kai is a small pale figure, and from 40 m he is lost on his own ice.)
// `low` is how far below the middle of the picture he stands: the wall comes from above.
const lens = (dist, pull = 0, low = 0.16) => (k, t) => k.above({ dist: dist + pull * t, tilt: 56, fov: 40, ahead: (dist + pull * t) * low });

// the one thing written on the picture: his level, which is the game's own number
const lv = (k, t) => k.say(`LV ${k.g.level}`, { y: 36, size: 6, since: t });

/** Cold Snap as soon as the fight is on: for six seconds every wave freezes a trail behind it. */
const snap = (k) => {
  if (k.ready()) k.press('ability');
};

export default {
  id: 'escalation',
  hero: 'kai',
  seed: 7,
  stage: 0,
  powers: false, // no Blast or Frenzy falling out of the horde: the only thing that changes from step to step is Kai
  cuts: [
    { name: 'hook', len: 1.2, warm: 0.5, seed: 4, setup: fight(40, ROUND, 2), play: snap, camera: lens(33, -1.5, 0.09), letter: lv },
    { name: 'level 1', len: 2, warm: 0.3, seed: 1, setup: fight(1), camera: lens(21), letter: lv },
    { name: 'level 10', len: 2.2, warm: 0.3, seed: 1, setup: fight(10), camera: lens(23), letter: lv },
    { name: 'level 20', len: 2.4, warm: 0.3, seed: 1, setup: fight(20), camera: lens(25), letter: lv },
    { name: 'level 30', len: 2.4, warm: 0.3, seed: 1, setup: fight(30), camera: lens(28), letter: lv },
    { name: 'level 40', len: 3.1, warm: 0.3, seed: 1, setup: fight(40), play: snap, camera: lens(30, 1.4), letter: lv },
  ],
};
