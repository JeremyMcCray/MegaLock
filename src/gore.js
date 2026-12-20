// Tusk's charge, for Snik & Tusk (data.js: the `gore` stat). Faster than GORE.speed the boar puts
// his head down, and whatever is in a lane just ahead of his snout is run through on his tusks and
// thrown aside, out of his way, too dazed to hit back for a moment. Each enemy is gored once a
// pass. A gore does the hero's `gore` damage at GORE.speed and more the faster he goes, and it
// grows with his level as thorns do. playermodel.js lights his tusks up while it lasts: goring()
// decides both, so the glow and the damage always agree.

export const GORE = {
  speed: 14, // m/s: faster than this, the tusks hurt
  reach: 2.0, // m: how far ahead of the hero's middle the lane runs (the tusks are 1.2 m ahead)
  half: 0.6, // m: half the lane's width; an enemy in it by any part of its body is gored
  under: 0.5, // m: how far under his hooves the lane reaches, so a hop does not lift him clear
  over: 1.4, // m: and how far over them (a high jump does clear a crawler)
  again: 0.6, // s before the same enemy can be gored again
  knock: 10, // how hard a gored enemy is thrown aside
  daze: 0.5, // s a gored enemy cannot hit back (the boss is never dazed)
  level: 0.08, // the damage grows by this much of itself every hero level, as thorns do
  color: 0xff7a2a, // the heat in his tusks, and the sparks off them
};

/**
 * Whether the boar backs up rather than turning round: on foot, going back toward where the
 * camera looks from. playermodel.js turns him to face the way he is going otherwise.
 */
export function backsUp(state, vx, vz, camYaw) {
  const go = Math.atan2(-vx, -vz);
  const off = Math.atan2(Math.sin(go - camYaw), Math.cos(go - camYaw));
  return (state === 'RUN' || state === 'CROUCH') && Math.abs(off) > 2.1;
}

/** Whether Tusk is charging: faster than GORE.speed and head first. `pc` is the movement controller (or the partner's stand-in for it). */
export function goring(pc, camYaw) {
  const v = pc.vel;
  return Math.hypot(v.x, v.z) > GORE.speed && !backsUp(pc.state, v.x, v.z, camYaw);
}

/** What the tusks have done in a run, shaped like a weapon's record so it shows in the damage table. */
export function goreRecord() {
  return { def: { id: 'gore', icon: '⚔', name: 'Tusks' }, level: 0, dealt: 0, kills: 0, passive: true };
}

/** How much one gore does for game `g` at `speed` m/s, before crits. */
export function goreDamage(g, speed) {
  return g.stats.gore * (1 + g.level * GORE.level) * g.damageMul() * (speed / GORE.speed);
}

/**
 * A frame of Tusk's charge in game `g`: gore whatever is in the lane ahead and has not been gored
 * this pass. Returns how many were.
 */
export function gore(g) {
  if (!(g.stats.gore > 0)) return 0;
  const pc = g.pc;
  if (!goring(pc, g.cam.yaw)) return 0;
  const p = pc.pos;
  const v = pc.vel;
  const hs = Math.hypot(v.x, v.z);
  // ahead, and across: which side is which does not matter, as a gored enemy goes to its own side
  const fx = v.x / hs;
  const fz = v.z / hs;
  const rx = -fz;
  const rz = fx;
  const dmg = goreDamage(g, hs);
  let n = 0;
  // a circle round the lane finds what might be in it
  g.enemies.forRadius(p.x + fx * GORE.reach * 0.5, p.z + fz * GORE.reach * 0.5, Math.hypot(GORE.reach * 0.5, GORE.half), (e) => {
    if (e.goreAt !== undefined && g.time >= e.goreAt && g.time - e.goreAt < GORE.again) return;
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const along = dx * fx + dz * fz;
    const side = dx * rx + dz * rz;
    if (along + e.r < 0 || along - e.r > GORE.reach || Math.abs(side) - e.r > GORE.half) return;
    if (e.y > p.y + GORE.over || e.y + e.h < p.y - GORE.under) return;
    e.goreAt = g.time;
    // tossed off to its own side of his line, and on a little the way he is going
    const s = side < 0 ? -1 : 1;
    let kx = rx * s * 0.8 + fx * 0.6;
    let kz = rz * s * 0.8 + fz * 0.6;
    const kl = Math.hypot(kx, kz);
    kx /= kl;
    kz /= kl;
    if (!e.boss) e.atkCd = Math.max(e.atkCd || 0, GORE.daze);
    // sparks where the tusk went in
    g.fx.burst(e.x - fx * e.r, Math.min(p.y + 0.6, e.y + e.h * 0.5), e.z - fz * e.r, GORE.color, 9, 6, 0.35, 12, 2, 0.24);
    g.hitEnemy(e, dmg, g.goreStat, kx, kz, GORE.knock);
    n++;
  });
  if (n) g.audio.play('gore', 0.6);
  return n;
}
