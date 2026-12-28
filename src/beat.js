// Ruckus's beat (data.js: the `beat`, `groove` and `swing` stats; config.js: BEAT). A beat runs for
// the whole of a run, and its tempo is the hero's own jump: a hop on flat ground lasts exactly two
// beats, so a hop begun on the beat lands on it, and holding Jump keeps time for as long as the
// ground is flat. A jump, air jump, wall jump, dash, dash jump or down dash made on the beat (within
// BEAT.WINDOW of it) rings out a note, which hurts everything close, and adds a stack of Groove;
// one made off it does neither, and costs nothing by itself. But Groove fades: a stack once
// BEAT.HOLD beats have passed without a move on the beat, and another every BEAT.FADE beats after,
// so hopping in time keeps it and every hop out of time loses one. Out of time with a flat run of
// hops, he stays out of time: the way back in is to change when he lands (let go of Jump and press
// it on the beat, an air jump, a down dash, a dash, a wall).
// The band follows its frontman a little: each move on the beat pulls the beat part of the way to
// it (FOLLOW), so a player who is steadily a touch late, or ground that is not quite flat,
// does not drift out of the window.
// The clock runs for every hero, heard or not: Earworm (weapons.js) and echoes (the `echo` stat:
// main.js) keep time by it. Pure logic: the game calls stepBeat(g, dt) every tick, before the
// movement controller, and heard(g, type) for every move it makes.

import { BEAT as B, MOVE } from './config.js';

export const NOTE_COLOR = 0xffd24a;
// how much of the way to a move on the beat the beat itself moves
const FOLLOW = 0.5;
// the scale his notes climb as the Groove builds, in semitones over the root: one for each stack
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
// and the bass line under them, a pitch for each "oom": root, fifth, root, fourth
const BASS = [1, 1.498, 1, 1.335];
// the moves that are judged against the beat (player.js emits them)
const MOVES = new Set(['jump', 'airjump', 'walljump', 'dash', 'airdash', 'dashjump', 'downdash']);

/** What his notes have done in a run, shaped like a weapon's record so it shows in the damage table. */
export function noteRecord() {
  return { def: { id: 'note', icon: '♪', name: 'Notes' }, level: 0, dealt: 0, kills: 0, passive: true };
}

/** Seconds to a beat in game `g`: a hop on flat ground, jump stat and all, is BEAT.HOP of them. */
export const periodOf = (g) => (2 * MOVE.JUMP_SPEED * ((g.pc && g.pc.mods && g.pc.mods.jump) || 1)) / MOVE.GRAVITY / B.HOP;

/**
 * The band's state in game `g`: `clock` counts beats since the run began (a whole number at each
 * beat) and `next` is the beat to come; `n` is the Groove; `idle` the beats since a move last
 * scored and `scored` the beat it scored on; `solo` the seconds of Drum Solo left; `hits`, `misses`
 * and `best` (the most Groove held) are the run's tally, and `off` how far out the last judged move
 * was (s, + is late).
 */
export function bandOf(g) {
  if (!g.band) g.band = { clock: 0, next: 1, n: 0, idle: 0, scored: -1, solo: 0, hits: 0, misses: 0, best: 0, off: 0 };
  return g.band;
}

/** Stacks of Groove held in game `g`. */
export const grooveOf = (g) => (g.band ? g.band.n : 0);

/** The beat nearest now: { beat (its number), off (s from it; + is late), on (near enough, or in a Drum Solo) }. */
export function judge(g) {
  const b = bandOf(g);
  const beat = Math.round(b.clock);
  const off = (b.clock - beat) * periodOf(g);
  return { beat, off, on: b.solo > 0 || Math.abs(off) <= B.WINDOW };
}

/** How much one note does to each enemy it reaches, before crits. */
export function noteDamage(g) {
  return g.stats.beat * (1 + g.level * B.LEVEL) * g.damageMul();
}

/** How far a note reaches (m). */
export const noteReach = (g) => B.R * Math.sqrt(g.stats.size);

/**
 * A ring of sound out from (x, y, z) to `r` metres: `dmg` to everything in it, charged to `stat`,
 * and a push outward. Returns how many it hit.
 */
export function ringOut(g, x, y, z, r, dmg, stat, knock = B.KNOCK, color = NOTE_COLOR) {
  g.fx.ring(x, y + 0.3, z, r * 0.2, r, 0.3, color, 'zthick');
  let n = 0;
  g.enemies.forRadius(x, z, r, (e, d) => {
    if (Math.abs(e.y - y) > B.TALL) return;
    const k = d > 0.01 ? 1 / d : 0;
    g.hitEnemy(e, dmg, stat, (e.x - x) * k, (e.z - z) * k, knock);
    n++;
  });
  return n;
}

/**
 * The band hears the hero make move `type` (an event of the movement controller). On the beat it
 * rings out a note and the Groove grows; off it, nothing. Returns 1 for a move that rang out (in a
 * Drum Solo every move does, and none of them earns Groove), -1 for
 * one off the beat and 0 for anything not judged (another hero, a move that is not one of MOVES, a
 * second move on a beat that has already scored).
 */
export function heard(g, type) {
  if (!(g.stats.beat > 0) || !MOVES.has(type) || g.downed) return 0;
  const b = bandOf(g);
  const j = judge(g);
  const p = g.pc.pos;
  b.off = j.off;
  if (!j.on) {
    b.misses++;
    g.audio.play('clack', 0.3);
    // a near miss says which way it was out
    if (Math.abs(j.off) < B.WINDOW * 2) g.fx.number(p.x, p.y + 2.1, p.z, j.off > 0 ? 'late' : 'early', 0, '#9aa4b2');
    return -1;
  }
  const solo = b.solo > 0;
  if (!solo && b.scored === j.beat) return 0;
  b.idle = 0;
  b.hits++;
  const was = b.n;
  if (!solo) {
    // the band follows him: the beat moves part of the way to where he put it. (In a Drum Solo the
    // note rings whenever he moves, but that is the band's doing: it earns no Groove.)
    b.scored = j.beat;
    b.clock -= (b.clock - j.beat) * FOLLOW;
    b.n = Math.min(B.MAX, b.n + 1);
    b.best = Math.max(b.best, b.n);
  }
  ringOut(g, p.x, p.y, p.z, noteReach(g), noteDamage(g), g.noteStat);
  g.fx.number(p.x, p.y + 2.3, p.z, b.n >= B.MAX && was < B.MAX ? 'IN THE GROOVE' : '♪', 0, '#ffd24a');
  g.audio.play('note', 0.45, Math.pow(2, SCALE[Math.max(0, b.n - 1)] / 12));
  return 1;
}

/** A beat falls: the Groove fades if he has let it, and the band plays, fuller the more Groove there is. */
function onBeat(g, b, i) {
  if (!(g.stats.beat > 0) || g.downed) return;
  b.idle++;
  if (b.solo <= 0 && b.n > 0 && b.idle >= B.HOLD && (b.idle - B.HOLD) % B.FADE === 0) b.n--;
  const k = b.n / B.MAX;
  const au = g.audio;
  if (i % 2 === 0) {
    // "oom": the bass drum, and from three stacks the horn under it
    au.play('oom', 0.3 + 0.5 * k);
    if (b.n >= 3 || b.solo > 0) au.play('tuba', 0.3 + 0.3 * k, BASS[(i / 2) % BASS.length]);
  } else {
    // "pah": the cymbals, clapped shut
    au.play('pah', 0.22 + 0.5 * k);
  }
}

/** A tick of the beat in game `g`. */
export function stepBeat(g, dt) {
  const b = bandOf(g);
  if (b.solo > 0) b.solo = Math.max(0, b.solo - dt);
  b.clock += dt / periodOf(g);
  while (b.clock >= b.next) {
    onBeat(g, b, b.next);
    b.next++;
  }
}

/** The number of the last beat that fell in game `g`: what Earworm and Drum Solo count by. */
export const beatNo = (g) => bandOf(g).next - 1;
