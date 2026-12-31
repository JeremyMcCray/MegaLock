// "Versus": Kai Frost above, Snik & Tusk below, each alone with the same 370 enemies. Who clears them first?
//
// This file is one half of the picture. It is recorded once for each hero and the two are stacked:
//
//   node tools/clip.mjs check duel --hero kai --size 1080x960          rehearse a half (and --hero snik)
//   python tools/clip.py duel --hero kai --size 1080x960 --name duel-kai
//   python tools/clip.py duel --hero snik --size 1080x960 --name duel-snik
//   python tools/clip.py --stack shorts/duel-kai.mp4 shorts/duel-snik.mp4 --name duel
//
// Kai goes first in --stack: each half is composed for its place (SIDES). Two full-volume sound tracks
// added together come out 3 dB too loud and clip, so the last step takes each down first, to -14 LUFS:
//
//   ffmpeg -i shorts/duel.mp4 -i shorts/duel-kai.mp4 -i shorts/duel-snik.mp4 -filter_complex
//     "[1:a]volume=-1.9dB[a];[2:a]volume=-1.9dB[b];[a][b]amix=inputs=2:normalize=0,aresample=192000,
//     alimiter=limit=0.72:attack=2:release=60:level=0,aresample=48000[o]"
//     -map 0:v -map "[o]" -c:v copy -c:a aac -b:a 320k -movflags +faststart shorts/duel-final.mp4
//
// How it goes: Tusk's charges set off chains of bursting poison, so Snik is far ahead by half way.
// Then both use their ability on the same frame, and Cold Snap wipes out most of Kai's crowd at a
// stroke: he catches up and passes. Tusk's last charge settles it, with a handful left.
//
// It is a fair fight. Both get the same enemies in the same places with the same health, the same
// number of level-up cards (CARDS), and the same script: they run the same ring, and charge and use
// the ability on the same frames. Nothing in here knows who should win. Rehearsed on seeds 1 to 100,
// Snik won 80 and Kai 20, by half a second as a rule (seed 59 is by a little over a second, which
// leaves time to see it). Change any number here and that has to be counted again, and `seed` and
// `len` chosen again: the winner should be the usual one, and `len` should end the clip after the
// winner is done and before the other is.

// The crowd: 160 near ones that fall early, so the race is on from the first second, and 210 tougher
// ones coming in behind them. The clocks are minutes into the third stage.
const KINDS = { grub: 1.5, skitter: 1 };
const NEAR = { n: 160, ring: [4, 14], minutes: 2, mix: KINDS, seed: 1 };
const FAR = { n: 210, ring: [10, 32], minutes: 14.5, mix: KINDS, seed: 2 };

// 18 level-up cards each, so both are level 19. They match card for card but for two: the fourth
// line of each hero's own weapon (Kai's waves have a size, Snik's poison a time), and the tome that
// weapon evolves with.
const TOUGH = { vitality: 6, plating: 4 };
const CARDS = {
  kai: { weapons: { riptide: { count: 1, damage: 1, cooldown: 3, size: 1, evolve: true } }, tomes: { vigor: 1, ...TOUGH } },
  snik: { weapons: { blowpipe: { count: 1, damage: 1, cooldown: 3, duration: 1, evolve: true } }, tomes: { curse: 1, ...TOUGH } },
};

// What both of them do, in seconds from the first frame.
const CHARGES = [2, 5, 9]; // a dash through the thick of the crowd
const ABILITY = 7.5;
const RING = 5; // m: the ring they run, round the middle of the picture
const LAST = 25; // with this few left, they go after the nearest instead
const ROAM = 9; // m: and no farther out than this, to stay in the picture
const LEAN = 0.55; // how much of the hero's way from the middle the lens goes with him

// Each half in its place. `edge`: the join is at the bottom (-1) or the top (1) of it. `aim`: how far
// toward the viewer the lens looks (m), which lifts the fight up the picture. In the lower half
// everything below y -10 is under YouTube's title, and in the upper one everything above y 34 is under its icons.
const SIDES = {
  kai: { name: 'KAI', color: 0x4fd0ff, pale: 0xe9fbff, edge: -1, aim: 0.5 },
  snik: { name: 'SNIK & TUSK', color: 0x86dc2e, pale: 0xe8ffc0, edge: 1, aim: 1 },
};
const INK = 0x07060f;
const BAR = { x: -52, w: 91, h: 4.6 }; // stops short of YouTube's buttons, which are right of x 42
const WORD = 22; // how high CLEAR! stands: over the hero's head, as a rule

const sideOf = (k) => {
  const s = SIDES[k.character.id];
  if (!s) throw new Error(`duel: no cards for "${k.character.id}". Add a line to CARDS and to SIDES. There are: ${Object.keys(SIDES).join(', ')}`);
  return s;
};

const alive = (k) => k.g.enemies.list.reduce((n, e) => n + (e.alive ? 1 : 0), 0);

/** Turn toward the middle of the enemies within 16 m. */
function faceCrowd(k) {
  const p = k.g.pc.pos;
  let x = 0;
  let z = 0;
  let n = 0;
  for (const e of k.g.enemies.list) {
    if (!e.alive || Math.hypot(e.x - p.x, e.z - p.z) >= 16) continue;
    x += e.x;
    z += e.z;
    n++;
  }
  if (n) k.faceTo(x / n, z / n);
}

/** Where a point of the game is on the picture, in lettering units. */
function onPicture(k, x, y, z) {
  const v = k.camera().position.clone().set(x, y, z).project(k.camera());
  return [v.x * k.ink.w, v.y * 50];
}

/** A small arrowhead pointing down at (x, y). */
function pointer(L, x, y, s, color) {
  L.poly([x - s, y + s * 1.3, x + s, y + s * 1.3, x, y], color, { line: INK, lineW: s * 0.3 });
}


// Node and the browser disagree on the last digit of a sine or an exponential. That is far too small to
// see, but 370 enemies jostling each other multiply it: by the fourth second of this clip it was a
// different fight, with a different winner. Rounded to seven figures the two agree, so what is
// rehearsed is what is recorded. This is done as the file loads, because the map is made before `setup`.
for (const name of ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'exp', 'log', 'log2', 'tanh', 'cbrt', 'pow', 'hypot']) {
  const exact = Math[name];
  Math[name] = (...a) => Math.fround(exact(...a));
}

const RACE = {
  name: 'race',
  seed: 1, // the dice of the fight: said here, so that --seed 59 and `seed: 59` below are the same fight
  len: 12.2,
  warm: 0.5,

  setup(k) {
    sideOf(k);
    // the crowd first and the cards after: Snik's tome is the Tome of Curses, which toughens whatever is spawned later
    k.horde(NEAR);
    k.horde(FAR);
    k.build(CARDS[k.character.id]);
    k.duel = { all: alive(k), ghost: 1, clear: null, look: [0, 0] };
  },

  play(k) {
    const p = k.g.pc.pos;
    const c = k.g.world.spawn;
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    // the lens leans after the hero, gently (see camera)
    const look = k.duel.look;
    look[0] += (dx * LEAN - look[0]) * (1 - Math.exp(-2 * k.dt));
    look[1] += (dz * LEAN - look[1]) * (1 - Math.exp(-2 * k.dt));
    const r = Math.hypot(dx, dz) || 1e-3;
    const left = alive(k);
    const prey = left && left <= LAST ? k.nearest(80) : null;
    if (!left) k.hold('jump'); // done: hop on the spot
    else if (prey) {
      const d = Math.hypot(prey.x - p.x, prey.z - p.z) || 1e-3;
      k.faceTo(prey.x, prey.z);
      if (d > 3 && Math.hypot(dx + (prey.x - p.x) / d, dz + (prey.z - p.z) / d) < ROAM) k.hold('forward');
    } else {
      // round the ring, steering back to it when off it
      k.face(r < 1.5 ? 0 : Math.atan2(dz / r, -dx / r) - Math.max(-1.2, Math.min(1.2, (r - RING) * 0.25)));
      k.hold('forward');
    }
    for (const at of CHARGES) {
      if (!k.at(at)) continue;
      faceCrowd(k);
      k.press('dash');
    }
    if (k.at(ABILITY)) {
      faceCrowd(k);
      k.press('ability');
    }
  },

  // the same lens for both: over the middle, leaning part of the way after the hero, and closing in as the crowd thins out
  camera(k, t) {
    const c = k.g.world.spawn;
    const [lx, lz] = k.duel.look;
    const near = Math.min(1, t / 6);
    const dist = 30 - 6 * near * near * (3 - 2 * near) - 0.1 * t;
    const tilt = (55 * Math.PI) / 180;
    const at = [c.x + lx, c.y + 1, c.z + lz + sideOf(k).aim];
    return { pos: [at[0], at[1] + Math.sin(tilt) * dist, at[2] + Math.cos(tilt) * dist], at, fov: 40, shake: 0.35 };
  },

  letter(k, t) {
    const me = sideOf(k);
    const st = k.duel;
    const L = k.ink;
    const e = me.edge;
    const n = alive(k);

    // the last few are pointed out, so that anybody can count them down
    if (n <= 12) {
      for (const q of k.g.enemies.list) {
        if (!q.alive) continue;
        const [x, y] = onPicture(k, q.x, q.y + q.h + 0.5, q.z);
        pointer(L, Math.max(-L.w + 3, Math.min(L.w - 3, x)), Math.max(-46, Math.min(46, y)), 1.7, 0xff4a3a);
      }
    }
    // and so is the hero, from first to last: there are 370 others in the picture
    const up = (k.g.ability && k.g.ability.perch) || 0; // Hog Launch throws Snik this high
    const [hx, hy] = onPicture(k, k.hero.x, k.hero.y + 2.9 + up, k.hero.z);
    if (n) pointer(L, hx, hy + Math.sin(t * 7) * 0.5, 2.6, me.color);

    // along the join, a bar for each: how much of the crowd is left. What has just gone shows white for a moment.
    const share = n / st.all;
    st.ghost = Math.max(share, st.ghost + (share - st.ghost) * (1 - Math.exp(-2.6 * k.dt)));
    const y0 = e > 0 ? 50 - 2.2 - BAR.h : -50 + 2.2;
    L.rect(-58, e > 0 ? 49 : -51, 116, 2, INK);
    L.rect(BAR.x, y0, BAR.w, BAR.h, 0x1b1826, { line: INK, lineW: 1.1 });
    if (st.ghost > 0.002) L.rect(BAR.x, y0, BAR.w * st.ghost, BAR.h, 0xffffff);
    if (n) L.rect(BAR.x, y0, BAR.w * share, BAR.h, me.color);
    L.text(me.name, BAR.x, e > 0 ? 50 - 4.4 - BAR.h - 8.6 : -50 + 4.4 + BAR.h, 8.6, me.color, { to: me.pale, line: INK, lineW: 0.8 });

    // VS, for the first second, across the join: each half draws all of it and shows its own half
    if (t < 1.25) k.say('VS', { x: 23, y: 50 * e, size: 21 * Math.min(1, (1.25 - t) / 0.12), color: 0xffd23a, to: 0xfff3b0 });

    // The moment nothing is left. Neither half knows about the other: whichever does this first has won.
    if (!n && st.clear === null) {
      st.clear = t;
      k.flash(me.pale, 0.5, 0.5);
    }
    if (st.clear !== null) {
      const since = t - st.clear;
      if (since < 0.5) L.rays(0, WORD, 26, me.pale, { clear: 34 + since * 40, width: 3, seed: 3 + Math.floor(since * 20), alpha: 0.8 * (1 - since / 0.5) });
      k.say('CLEAR!', { x: -3, y: WORD, size: 14.5, color: me.color, to: 0xffffff, since });
    }
  },
};

export default {
  id: 'duel',
  hero: 'kai',
  seed: 59,
  stage: 2, // dark ground: Kai's white water and Snik's green poison both stand out on it
  powers: false, // no Blast or Frenzy falling to one of them and not the other
  cards: 'hold',
  cuts: [RACE],
};
