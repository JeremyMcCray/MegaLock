// Poison, for Snik's darts (weapons.js: Spit Darts; abilities.js: Hog Launch) and the bolts of Hog
// Toss. A dart leaves a dose in what it hits, and a dose does its damage a little at a time, every
// TICK seconds, until it wears off. Doses stack on one enemy, up to MAX of them; past that a new dose takes the place
// of the one with the least left to give. Each source (a weapon, or an ability's damage record)
// keeps its own doses, so the damage table credits the right one, and a new stage starts with none.

export const TICK = 0.5;
export const MAX = 4;
export const GREEN = 0x8fe04a;
// how high over the ground Snik's mouth is, sat in the saddle, which is where his darts leave from
export const MOUTH = 1.55;

/** How high over the saddle Hog Launch has thrown Snik (abilities.js), or 0. */
export const perchOf = (g) => (g.ability && g.ability.perch) || 0;

/** The doses a source has in the enemies of this stage: enemy id -> { e, doses: [{ dmg, t }], t }. */
export function dosesOf(src, g) {
  if (src.venomWorld !== g.world || !src.venom) {
    src.venomWorld = g.world;
    src.venom = new Map();
  }
  return src.venom;
}

/** Poison enemy `e`: `dmg` every tick for `life` seconds. */
export function dose(g, src, e, dmg, life) {
  if (!e.alive || dmg <= 0 || life <= 0) return;
  const m = dosesOf(src, g);
  let v = m.get(e.id);
  if (!v || v.e !== e) {
    // the first tick comes a little sooner than a whole tick away, so a dart's poison shows quickly
    v = { e, doses: [], t: TICK * 0.6 };
    m.set(e.id, v);
  }
  if (v.doses.length < MAX) {
    v.doses.push({ dmg, t: life });
    return;
  }
  let weak = 0;
  for (let i = 1; i < v.doses.length; i++) if (v.doses[i].dmg * v.doses[i].t < v.doses[weak].dmg * v.doses[weak].t) weak = i;
  if (dmg * life > v.doses[weak].dmg * v.doses[weak].t) v.doses[weak] = { dmg, t: life };
}

/** How many doses enemy `e` carries from this source. */
export function dosed(g, src, e) {
  const v = dosesOf(src, g).get(e.id);
  return v && v.e === e ? v.doses.length : 0;
}

/**
 * A frame of the poison: every enemy it is in takes its doses' damage at each tick, charged to
 * `stat` (the weapon or the ability's record). `onDeath(e)` hears of each one that died with
 * poison still in it, whatever killed it. Returns the longest any dose still has to run.
 */
export function tickVenom(g, src, stat, dt, onDeath = null) {
  const m = dosesOf(src, g);
  let left = 0;
  for (const [id, v] of m) {
    const e = v.e;
    if (!e.alive || e.id !== id) {
      m.delete(id);
      if (onDeath && e.id === id && v.doses.length) onDeath(e);
      continue;
    }
    v.t -= dt;
    while (v.t <= 0 && v.doses.length) {
      v.t += TICK;
      let dmg = 0;
      for (const d of v.doses) {
        dmg += d.dmg;
        d.t -= TICK;
      }
      v.doses = v.doses.filter((d) => d.t > 1e-6);
      g.hitEnemy(e, dmg, stat, 0, 0, 0);
      if (!e.alive) break;
    }
    if (!e.alive) {
      m.delete(id);
      if (onDeath && v.doses.length) onDeath(e);
      continue;
    }
    if (!v.doses.length) {
      m.delete(id);
      continue;
    }
    for (const d of v.doses) left = Math.max(left, d.t);
    // green bubbles rising off whatever is poisoned, more the more doses it carries
    if (Math.random() < dt * 3 * v.doses.length) g.fx.puff(e.x + (Math.random() - 0.5) * e.r, e.y + e.h * (0.5 + Math.random() * 0.5), e.z + (Math.random() - 0.5) * e.r, GREEN, 0, 0.9, 0, 0.45, 0, 0.16);
  }
  return left;
}
