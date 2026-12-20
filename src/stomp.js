// Coil's stomps (data.js: the `stomp` stat; config.js: STILTS). Coming down on an enemy is a
// stomp: it hurts it, more the faster she was falling, and throws her back up off it with all her
// speed along the ground and her air jump and air dash back. How high depends on what she lands
// on: a brute is a tall springboard and a skitter barely lifts her. Each stomp of a chain bounces
// her a little higher and adds a stack, +6% damage on everything she does, up to 10; the chain is
// over when the stilts touch the ground. A bloat goes off under her: she takes part of the blast
// and is thrown higher than any springboard. An enemy that Trampoline (abilities.js) has thrown
// into the air counts double, and the trampoline itself throws her back up without ending the
// chain. Pure logic: the game calls stomp(g) every tick, right after the movement controller.

import { STILTS as S } from './config.js';
import { clamp } from './util.js';

/** What the stomps have done in a run, shaped like a weapon's record so it shows in the damage table. */
export function stompRecord() {
  return { def: { id: 'stomp', icon: '⤓', name: 'Stomps' }, level: 0, dealt: 0, kills: 0, passive: true };
}

/** How much one stomp does in game `g` coming down at `fall` m/s, before crits. */
export function stompDamage(g, fall) {
  return g.stats.stomp * (1 + g.level * S.LEVEL) * g.damageMul() * clamp(fall / S.FALL, S.FALL_MIN, S.FALL_MAX);
}

/** How fast a stomp off enemy `e` throws her up when it is stomp number `chain` (from 0) of a chain. */
export function bounceOf(e, chain, jump = 1) {
  return Math.min(S.BOUNCE_MAX, (S.BOUNCE + S.BOUNCE_PER_M * e.h) * (1 + S.CHAIN * Math.min(chain, S.STACKS)) * jump);
}

/**
 * The enemy she is coming down on this tick, or null: she is falling, her feet are close to its
 * top, and they were not far under it a tick ago. The tallest wins where two are under her.
 */
export function underfoot(g) {
  const pc = g.pc;
  if (pc.onGround || pc.vel.y >= 0 || pc.mantle) return null;
  const p = pc.pos;
  let best = null;
  let top = -Infinity;
  g.enemies.forRadius(p.x, p.z, S.REACH, (e) => {
    const t = e.y + e.h;
    if (p.y > t + S.ABOVE || p.y < t - S.BELOW || pc.prevPos.y < t - S.BELOW) return;
    if (t > top) {
      top = t;
      best = e;
    }
  });
  return best;
}

/**
 * A tick of Coil's stilts in game `g`: the trampoline throws her back up, the ground ends her
 * chain, and an enemy under her falling feet is stomped. Returns 1 for a stomp, 0 for none.
 */
export function stomp(g) {
  if (!(g.stats.stomp > 0)) return 0;
  const pc = g.pc;
  const ab = g.ability;
  // the trampoline is not the ground: it throws her up and leaves the chain as it was
  const spring = pc.onGround && ab && ab.def && ab.def.spring ? ab.def.spring(g, ab) : 0;
  if (spring > 0) {
    pc.bounce(spring * pc.mods.jump);
    return 0;
  }
  if (pc.onGround) {
    g.stompChain = 0;
    g.stompStacks = 0;
    return 0;
  }
  const e = underfoot(g);
  if (!e) return 0;
  const p = pc.pos;
  const fall = -pc.vel.y;
  const chain = g.stompChain || 0;
  const twice = e.tossed ? 2 : 1; // thrown by the trampoline: counts double
  const top = e.y + e.h;
  let vy;
  if (e.type && e.type.bomb && !e.remote && !e.boss && e.alive) {
    // a bloat goes off under her: she takes part of it, and it throws her sky high and on
    g.enemies.detonate(e, S.BLOAT_HURT, g.stompStat);
    vy = S.BLOAT_VY * pc.mods.jump;
    const hs = Math.hypot(pc.vel.x, pc.vel.z);
    if (hs > 0.5) {
      pc.vel.x += (pc.vel.x / hs) * S.BLOAT_PUSH;
      pc.vel.z += (pc.vel.z / hs) * S.BLOAT_PUSH;
    }
    g.camShake(0.45);
  } else {
    g.hitEnemy(e, stompDamage(g, fall) * twice, g.stompStat, 0, 0, 0);
    vy = bounceOf(e, chain, pc.mods.jump);
  }
  p.y = Math.max(p.y, top);
  pc.bounce(vy);
  g.stompChain = chain + 1;
  g.stompStacks = Math.min(S.STACKS, (g.stompStacks || 0) + twice);
  // a moment's grace from what is round her, so coming down in a crowd is not a beating
  g.enemies.forRadius(p.x, p.z, S.SAFE_R, (o) => {
    if (!o.boss) o.atkCd = Math.max(o.atkCd || 0, S.SAFE);
  });
  g.fx.ring(p.x, top + 0.05, p.z, 0.3, 1.6 + 0.08 * g.stompStacks, 0.25, twice > 1 ? 0xffd84a : 0xfff2d8, 'zthick');
  g.fx.burst(p.x, top, p.z, 0xfff2d8, 6 + 2 * twice, 4, 0.3, 9, 2, 0.22);
  if (g.stompChain > 1) g.fx.number(p.x, top + 2.6, p.z, `STOMP ×${g.stompChain}`, 0, twice > 1 ? '#ffd84a' : '#ffb0c0');
  g.audio.play('pad', 0.55, 1 + Math.min(chain, S.STACKS) * 0.05);
  return 1;
}
