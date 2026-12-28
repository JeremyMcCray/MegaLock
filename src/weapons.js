// Auto-firing weapons. Each definition has base stats, an upgrade table and an update() that
// spends its cooldown. Player-wide stats (damage, attack speed, +projectiles, size...) are folded
// in through the helpers at the top, so a tome upgrade affects every weapon at once. A weapon may
// also have draw(), which puts it on screen each frame of a run, and showcase(), which stands
// something beside a hero who starts with it on the title screen (main.js: escortFor).

import { TAU, clamp } from './util.js';
import { dose, tickVenom, GREEN, MOUTH, perchOf } from './venom.js';
import { drawShade } from './fx.js';
import { NATTER, BEAT } from './config.js';
import { sew, sewn } from './seam.js';
import { strand } from './thread.js';
import { beatNo, bandOf, periodOf, ringOut } from './beat.js';

const dmgOf = (w, g) => w.s.damage * g.damageMul();
const cdOf = (w, g) => Math.max(0.06, w.s.cooldown / g.attackSpeedMul()); // floor keeps endless runs from firing every frame
const countOf = (w, g) => Math.max(1, Math.round(w.s.count + g.stats.count));
const sizeOf = (w, g) => w.s.size * g.stats.size;

/** Unit vector from the player toward the nearest enemy, or the camera heading if nothing is close. */
function aim(g, range, out) {
  const p = g.pc.pos;
  const e = g.enemies.nearestPriority(p.x, p.z, range);
  if (e) {
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    out.x = dx / d;
    out.z = dz / d;
    out.e = e;
  } else {
    out.x = -Math.sin(g.cam.yaw);
    out.z = -Math.cos(g.cam.yaw);
    out.e = null;
  }
  return out;
}
const _aim = { x: 0, z: 0, e: null };

/** Several distinct nearby targets, nearest first (re-uses targets if there are fewer enemies than shots). */
function targets(g, n, range) {
  const p = g.pc.pos;
  const list = [];
  // bosses and elites count as closer than they are, so single-target weapons focus them
  g.enemies.forRadius(p.x, p.z, range, (e, d) => list.push({ e, d: d * (e.boss ? 0.25 : e.elite ? 0.6 : 1) }));
  list.sort((a, b) => a.d - b.d);
  const out = [];
  for (let i = 0; i < n; i++) out.push(list.length ? list[i % list.length].e : null);
  return out;
}

const BELT = 1.75; // Asteroid Belt: outer ring radius, as a multiple of the inner one

const U = {
  dmg: (add) => ({ stat: 'damage', add, label: 'Damage' }),
  cd: (mul = 0.92) => ({ stat: 'cooldown', mul, label: 'Cooldown' }),
  size: (add = 0.12) => ({ stat: 'size', add, label: 'Size', pct: true }),
  count: (w = 0.4) => ({ stat: 'count', add: 1, label: 'Projectiles', int: true, w }),
  knock: (add = 1) => ({ stat: 'knock', add, label: 'Knockback' }),
};

export const WEAPONS = [
  // ------------------------------------------------------------------ Cleaver
  {
    id: 'cleaver',
    name: 'Cleaver',
    icon: '⚔',
    desc: 'Wide melee sweep toward the nearest enemy. Extra projectiles add sweeps to other sides.',
    base: { damage: 17, cooldown: 0.95, count: 1, size: 1, knock: 5 },
    ups: [U.dmg(3.5), U.cd(), U.size(), U.count(0.35), U.knock(1.5)],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          this.swing(w, g, w.qi++);
          w.queue--;
          w.qt = 0.11;
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const R = 3.5 * sizeOf(w, g);
      aim(g, R * 1.7, _aim);
      if (!_aim.e && g.enemies.count > 0 && Math.random() < 0.6) {
        w.t = 0.12; // nothing in reach: check again shortly instead of swinging at air
        return;
      }
      w.t = cdOf(w, g);
      w.ax = _aim.x;
      w.az = _aim.z;
      w.queue = countOf(w, g);
      w.qi = 0;
      w.qt = 0;
    },
    swing(w, g, i) {
      const p = g.pc.pos;
      const R = 3.5 * sizeOf(w, g);
      const off = [0, Math.PI, Math.PI / 2, -Math.PI / 2][i % 4] + (i >= 4 ? 0.5 : 0);
      const c = Math.cos(off);
      const s = Math.sin(off);
      const dx = w.ax * c - w.az * s;
      const dz = w.ax * s + w.az * c;
      const dmg = dmgOf(w, g);
      g.enemies.forRadius(p.x, p.z, R, (e, d) => {
        if (Math.abs(e.y - p.y) > 3) return;
        const k = d > 0.01 ? 1 / d : 0;
        const ex = (e.x - p.x) * k;
        const ez = (e.z - p.z) * k;
        if (!w.evo && d > 1.2 && ex * dx + ez * dz < 0.3) return;
        g.hitEnemy(e, dmg, w, ex, ez, w.s.knock);
      });
      g.fx.slash(p.x, p.y + 0.9, p.z, Math.atan2(-dx, -dz), R, 0xf2f6ff);
      if (w.evo) {
        g.fx.slash(p.x, p.y + 0.9, p.z, Math.atan2(dx, dz), R, 0xffd9a8);
        g.fx.ring(p.x, p.y + 0.4, p.z, R * 0.5, R, 0.18, 0xffd9a8);
      }
      g.audio.play('swing', 0.35);
    },
  },
  // ------------------------------------------------------------------ Sixgun
  {
    id: 'sixgun',
    name: 'Sixgun',
    icon: '➶',
    desc: 'Fast, hard-hitting shots at the nearest enemies. Bullets can ricochet.',
    base: { damage: 24, cooldown: 1.15, count: 1, size: 1, knock: 2, bounces: 0 },
    ups: [U.dmg(5), U.cd(), U.count(0.45), { stat: 'bounces', add: 1, label: 'Ricochets', int: true, w: 0.7 }],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          const e = w.tg[w.qi++ % w.tg.length];
          w.queue--;
          w.qt = 0.07;
          if (e && e.alive) this.shoot(w, g, e);
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      w.tg = targets(g, n, 38);
      if (!w.tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      w.queue = n;
      w.qi = 0;
      w.qt = 0;
    },
    shoot(w, g, e) {
      const p = g.pc.pos;
      const sx = p.x;
      const sy = p.y + 1.2;
      const sz = p.z;
      const dx = e.x - sx;
      const dy = e.y + e.h * 0.5 - sy;
      const dz = e.z - sz;
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = 75 * g.stats.projSpeed;
      g.proj.spawn({ kind: 'bullet', x: sx, y: sy, z: sz, vx: (dx / d) * sp, vy: (dy / d) * sp, vz: (dz / d) * sp, r: 0.45, damage: dmgOf(w, g), weapon: w, bounces: w.s.bounces, ramp: w.evo ? 1.25 : 0, knock: w.s.knock, life: 1.2, scale: w.evo ? 1.7 : 1.3, color: w.evo ? 0xffb0a0 : 0xffffff });
      g.audio.play('shot', 0.3);
    },
  },
  // ------------------------------------------------------------------ Ember Wand
  {
    id: 'ember',
    name: 'Ember Wand',
    icon: '✹',
    desc: 'Lobs fireballs that burst on impact.',
    base: { damage: 20, cooldown: 1.7, count: 1, size: 1, knock: 3 },
    ups: [U.dmg(5), U.cd(), U.size(0.14), U.count(0.4)],
    update(w, g, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const tg = targets(g, n, 34);
      if (!tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const blast = 3.1 * sizeOf(w, g);
      const dmg = dmgOf(w, g);
      // Sunburst: the blast leaves a burning patch
      const scorch = w.evo
        ? (pr) => {
            if (g.zones.count('flame') > 150) return;
            g.zones.spawn({ type: 'flame', x: pr.x, y: g.world.surfaceAt(pr.x, pr.z, pr.y + 1.5), z: pr.z, r: blast * 0.75, life: 3 * g.stats.duration, damage: dmg * 0.22, weapon: w, tick: 0.4 });
          }
        : null;
      for (let i = 0; i < n; i++) {
        const e = tg[i];
        const dx = e.x - p.x + (i >= tg.length ? Math.random() - 0.5 : 0);
        const dy = e.y + e.h * 0.4 - (p.y + 1.3);
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const sp = 26 * g.stats.projSpeed;
        const spread = i * 0.07;
        g.proj.spawn({ kind: 'fire', x: p.x, y: p.y + 1.3, z: p.z, vx: (dx / d) * sp + spread, vy: (dy / d) * sp, vz: (dz / d) * sp - spread, r: 0.6, damage: dmg, weapon: w, explode: blast, knock: w.s.knock, life: 2.2, trail: 0xff8a2a, scale: w.evo ? 1.25 : 0.9, onExpire: scorch });
      }
      g.audio.play('fire', 0.35);
    },
  },
  // ------------------------------------------------------------------ Storm Rod
  {
    id: 'stormrod',
    name: 'Storm Rod',
    icon: 'ϟ',
    desc: 'Calls lightning on random nearby enemies. Bolts chain.',
    base: { damage: 20, cooldown: 1.3, count: 1, size: 1, knock: 0, bounces: 2 },
    ups: [U.dmg(4.5), U.cd(), U.count(0.45), { stat: 'bounces', add: 1, label: 'Chains', int: true, w: 0.8 }],
    update(w, g, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const p = g.pc.pos;
      const pool = [];
      g.enemies.forRadius(p.x, p.z, 19 * Math.sqrt(sizeOf(w, g)), (e) => pool.push(e));
      if (!pool.length) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const n = countOf(w, g);
      const dmg = dmgOf(w, g);
      const boss = pool.find((e) => e.boss);
      for (let i = 0; i < n; i++) {
        let e = boss && Math.random() < 0.6 ? boss : pool[Math.floor(Math.random() * pool.length)];
        g.fx.bolt(e.x + (Math.random() - 0.5) * 3, e.y + 16, e.z + (Math.random() - 0.5) * 3, e.x, e.y + e.h * 0.5, e.z, 1.1);
        const seen = [e.id];
        let d = dmg;
        g.hitEnemy(e, d, w, 0, 0, 0);
        g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0xbfe2ff, 6, 5, 0.25);
        if (w.evo) {
          const first = e;
          g.fx.ring(e.x, e.y + 0.2, e.z, 0.5, 3, 0.25, 0xbfe2ff, 'zthick');
          g.enemies.forRadius(e.x, e.z, 3, (o) => {
            if (o !== first) g.hitEnemy(o, dmg * 0.5, w, 0, 0, 0);
          });
        }
        for (let b = 0; b < w.s.bounces; b++) {
          const next = g.enemies.nearest(e.x, e.z, 7, (o) => seen.indexOf(o.id) < 0);
          if (!next) break;
          g.fx.bolt(e.x, e.y + e.h * 0.5, e.z, next.x, next.y + next.h * 0.5, next.z, 0.5);
          if (!w.evo) d *= 0.75;
          g.hitEnemy(next, d, w, 0, 0, 0);
          seen.push(next.id);
          e = next;
        }
      }
      g.audio.play('zap', 0.4);
    },
  },
  // ------------------------------------------------------------------ Halo
  {
    id: 'halo',
    name: 'Halo',
    icon: '◯',
    desc: 'A ring of light that burns everything standing close to you.',
    base: { damage: 6.5, cooldown: 0.5, count: 1, size: 1, knock: 0 },
    ups: [U.dmg(1.8), U.cd(0.93), U.size(0.13)],
    update(w, g, dt) {
      w.t -= dt;
      w.phase = (w.phase || 0) + dt;
      if (w.t > 0) return;
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const R = 3.6 * sizeOf(w, g);
      const dmg = dmgOf(w, g) + (w.evo ? g.stats.maxHp * 0.02 * g.damageMul() : 0);
      const before = w.kills;
      g.enemies.forRadius(p.x, p.z, R, (e) => {
        if (Math.abs(e.y - p.y) < 3.5) g.hitEnemy(e, dmg, w, 0, 0, 0);
      });
      if (w.evo && w.kills > before) g.heal((w.kills - before) * 0.5);
    },
    draw(w, g, batch) {
      const p = g.pc.pos;
      const R = 3.6 * sizeOf(w, g);
      const y = Math.max(g.world.surfaceAt(p.x, p.z, p.y + 0.5), p.y - 3) + 0.15;
      const pulse = 0.5 + 0.12 * Math.sin((w.phase || 0) * 6);
      batch.add('zsoft', p.x, y, p.z, R, 1, R, 0, 0, 0, w.evo ? { r: 1.15 * pulse, g: 0.6 * pulse, b: 0.22 * pulse } : { r: 1.0 * pulse, g: 0.82 * pulse, b: 0.3 * pulse });
      batch.add('zring', p.x, y + 0.03, p.z, R, 1, R, 0, (w.phase || 0) * 0.6, 0, { r: 1, g: 0.86, b: 0.4 });
      if (w.evo) batch.add('zring', p.x, y + 0.05, p.z, R * 0.72, 1, R * 0.72, 0, -(w.phase || 0) * 0.9, 0, { r: 1, g: 0.55, b: 0.2 });
    },
  },
  // ------------------------------------------------------------------ Orbit Stones
  {
    id: 'orbit',
    name: 'Orbit Stones',
    icon: '●',
    desc: 'Rocks circle you and batter anything they touch.',
    base: { damage: 13, cooldown: 0.45, count: 2, size: 1, knock: 6 },
    ups: [U.dmg(3), U.count(0.6), U.size(0.12), U.knock(1.5)],
    update(w, g, dt) {
      w.phase = (w.phase || 0) + dt * 3.1 * g.stats.projSpeed;
      const p = g.pc.pos;
      const n = countOf(w, g);
      const sz = sizeOf(w, g);
      const R = 2.9 * Math.sqrt(sz);
      const hitR = 0.75 * sz;
      const dmg = dmgOf(w, g);
      const rehit = cdOf(w, g);
      const now = g.time;
      // Asteroid Belt: the same stones again on a wider ring, turning the other way
      for (let ring = 0; ring < (w.evo ? 2 : 1); ring++) {
        const rr = ring ? R * BELT : R;
        for (let i = 0; i < n; i++) {
          const a = ring ? -w.phase * 0.8 + ((i + 0.5) / n) * TAU : w.phase + (i / n) * TAU;
          const x = p.x + Math.cos(a) * rr;
          const z = p.z + Math.sin(a) * rr;
          const dir = ring ? -1 : 1;
          g.enemies.forRadius(x, z, hitR, (e) => {
            if (Math.abs(e.y - p.y) > 3 || (e.orbT || 0) > now) return;
            e.orbT = now + rehit;
            g.hitEnemy(e, dmg, w, -Math.sin(a) * dir, Math.cos(a) * dir, w.s.knock);
          });
        }
      }
    },
    draw(w, g, batch) {
      const p = g.pc.pos;
      const n = countOf(w, g);
      const sz = sizeOf(w, g);
      const R = 2.9 * Math.sqrt(sz);
      for (let i = 0; i < n; i++) {
        const a = (w.phase || 0) + (i / n) * TAU;
        batch.add('stone', p.x + Math.cos(a) * R, p.y + 1, p.z + Math.sin(a) * R, sz, sz, sz, a * 2, a, 0);
        if (!w.evo) continue;
        const b = -(w.phase || 0) * 0.8 + ((i + 0.5) / n) * TAU;
        batch.add('stone', p.x + Math.cos(b) * R * BELT, p.y + 1.1, p.z + Math.sin(b) * R * BELT, sz, sz, sz, b * 2, b, 0, 0xffc9a0);
      }
    },
  },
  // ------------------------------------------------------------------ Hatchets
  {
    id: 'hatchet',
    name: 'Hatchets',
    icon: '⚒',
    desc: 'Heavy spinning axes thrown in an arc. They cut through everything in the way.',
    base: { damage: 28, cooldown: 1.9, count: 1, size: 1, knock: 4 },
    ups: [U.dmg(6), U.cd(), U.size(0.15), U.count(0.45)],
    update(w, g, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const tg = targets(g, n, 26);
      if (!tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const sz = sizeOf(w, g);
      const dmg = dmgOf(w, g);
      // Skipping Axes: where an axe comes down, a second one leaps on along the same line
      const skip = w.evo
        ? (pr) => {
            const y = Math.max(pr.y, g.world.heightAt(pr.x, pr.z)) + 0.5;
            g.proj.spawn({ kind: 'axe', x: pr.x, y, z: pr.z, vx: pr.vx * 0.8, vy: 9.5, vz: pr.vz * 0.8, gravity: 19, r: 1.1 * sz, damage: dmg * 0.8, weapon: w, pierce: Infinity, knock: w.s.knock, life: 3, spin: 14, scale: 1.5 * sz, color: 0xffd9a8 });
          }
        : null;
      for (let i = 0; i < n; i++) {
        const e = tg[i];
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        const a = Math.atan2(dz, dx) + (i >= tg.length ? (Math.random() - 0.5) * 0.8 : (i - (n - 1) / 2) * 0.05);
        const sp = clamp(d * 1.25, 12, 24) * g.stats.projSpeed;
        g.proj.spawn({ kind: 'axe', x: p.x, y: p.y + 1.4, z: p.z, vx: Math.cos(a) * sp, vy: 8.5 + (e.y - p.y) * 0.6, vz: Math.sin(a) * sp, gravity: 19, r: 1.1 * sz, damage: dmg, weapon: w, pierce: Infinity, knock: w.s.knock, life: 3, spin: 14, scale: 1.5 * sz, onExpire: skip });
      }
      g.audio.play('swing', 0.4);
    },
  },
  // ------------------------------------------------------------------ Afterburn
  {
    id: 'afterburn',
    name: 'Afterburn',
    icon: '♨',
    desc: 'Your path catches fire. The faster you move, the more ground you burn.',
    base: { damage: 7, cooldown: 0.4, count: 1, size: 1, knock: 0, duration: 2.6 },
    ups: [U.dmg(2), U.cd(0.93), U.size(0.13), { stat: 'duration', add: 0.5, label: 'Burn time' }],
    update(w, g, dt) {
      const p = g.pc.pos;
      if (w.lx === undefined) {
        w.lx = p.x;
        w.lz = p.z;
      }
      const moved = Math.hypot(p.x - w.lx, p.z - w.lz);
      w.t -= dt;
      const R = 1.55 * sizeOf(w, g);
      if (moved < R * 0.9 && !(w.t <= 0 && moved > 0.3)) return;
      const gy = g.world.surfaceAt(p.x, p.z, p.y + 0.5);
      w.lx = p.x;
      w.lz = p.z;
      w.t = 0.5;
      if (p.y - gy > 7) return; // too high: flames do not reach the ground
      if (g.zones.count('flame') > 150) return; // long-duration builds at high speed would otherwise flood the map
      const n = countOf(w, g);
      const hs = g.pc.hspeed || 1;
      const heat = w.evo ? 1 + g.speedOver() * 0.05 : 1; // Wildfire
      const sx = -g.pc.vel.z / hs;
      const sz = g.pc.vel.x / hs;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * R * 1.5;
        const x = p.x + sx * off;
        const z = p.z + sz * off;
        g.zones.spawn({ type: 'flame', x, y: i === 0 ? gy : g.world.heightAt(x, z), z, r: R, life: w.s.duration * g.stats.duration, damage: dmgOf(w, g) * heat, weapon: w, tick: cdOf(w, g), hot: heat > 1.25 });
      }
    },
  },
  // ------------------------------------------------------------------ Frost Nova
  {
    id: 'frost',
    name: 'Frost Nova',
    icon: '❄',
    desc: 'A burst of cold that damages and slows everything around you.',
    base: { damage: 15, cooldown: 2.6, count: 1, size: 1, knock: 2, duration: 2.5 },
    ups: [U.dmg(4), U.cd(), U.size(0.13), { stat: 'duration', add: 0.5, label: 'Slow time' }],
    update(w, g, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const p = g.pc.pos;
      const R = 6.5 * sizeOf(w, g);
      if (!g.enemies.nearest(p.x, p.z, R)) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const dmg = dmgOf(w, g);
      const slow = w.s.duration * g.stats.duration;
      g.enemies.forRadius(p.x, p.z, R, (e, d) => {
        if (Math.abs(e.y - p.y) > 4) return;
        const k = d > 0.01 ? 1 / d : 0;
        g.hitEnemy(e, dmg, w, (e.x - p.x) * k, (e.z - p.z) * k, w.s.knock);
        e.slowT = Math.max(e.slowT, slow);
        e.slowMul = w.evo ? 0.06 : 0.5; // Absolute Zero all but stops them
      });
      g.fx.ring(p.x, p.y + 0.3, p.z, 1, R, 0.4, 0x9fe8ff, 'zthick');
      g.fx.burst(p.x, p.y + 0.8, p.z, 0xbdf0ff, 20, 9, 0.5, 2);
      g.audio.play('frost', 0.4);
    },
  },
  // ------------------------------------------------------------------ Longbow
  {
    id: 'longbow',
    name: 'Longbow',
    icon: '➳',
    desc: 'Piercing arrows fired where the camera points. Snaps to enemies near your aim.',
    base: { damage: 21, cooldown: 0.85, count: 1, size: 1, knock: 3, pierce: 3 },
    ups: [U.dmg(4.5), U.cd(), U.count(0.5), { stat: 'pierce', add: 1, label: 'Pierce', int: true, w: 0.8 }],
    update(w, g, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const p = g.pc.pos;
      const yaw = g.cam.yaw;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      // soft aim assist: best enemy inside a cone around the camera heading
      let best = null;
      let bestScore = 0.86;
      g.enemies.forRadius(p.x, p.z, 45, (e, d) => {
        if (d < 0.5) return;
        const dot = ((e.x - p.x) * fx + (e.z - p.z) * fz) / d;
        const score = dot - d * 0.0015;
        if (dot > 0.86 && score > bestScore) {
          bestScore = score;
          best = e;
        }
      });
      if (!best && !g.enemies.nearest(p.x, p.z, 45)) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      let dx = fx;
      let dy = Math.sin(g.cam.pitch) * 0.6 + 0.08;
      let dz = fz;
      if (best) {
        dx = best.x - p.x;
        dy = best.y + best.h * 0.5 - (p.y + 1.3);
        dz = best.z - p.z;
      }
      const d = Math.hypot(dx, dy, dz) || 1;
      dx /= d;
      dy /= d;
      dz /= d;
      w.shots = (w.shots || 0) + 1;
      const fan = w.evo && w.shots % 3 === 0; // Galebow
      const n = countOf(w, g) + (fan ? 4 : 0);
      const sp = 58 * g.stats.projSpeed;
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2) * 0.09;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const vx = dx * c - dz * s;
        const vz = dx * s + dz * c;
        g.proj.spawn({ kind: 'arrow', x: p.x + vx, y: p.y + 1.3, z: p.z + vz, vx: vx * sp, vy: dy * sp, vz: vz * sp, gravity: 3, r: 0.55, damage: dmgOf(w, g), weapon: w, pierce: w.evo ? Infinity : w.s.pierce, knock: w.s.knock, life: 1.6, scale: 1.2, color: w.evo ? 0xbfffe0 : 0xffffff });
      }
      g.audio.play('bow', 0.3);
    },
  },
  // ------------------------------------------------------------------ Mines
  {
    id: 'mines',
    name: 'Trip Mines',
    icon: '✸',
    desc: 'Drops mines behind you. Lead the horde over them.',
    base: { damage: 36, cooldown: 1.5, count: 1, size: 1, knock: 6, duration: 14 },
    ups: [U.dmg(8), U.cd(0.9), U.size(0.14), U.count(0.45)],
    update(w, g, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      w.t = cdOf(w, g);
      if (g.zones.count('mine') > 40) return;
      const p = g.pc.pos;
      const n = countOf(w, g);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const rr = i === 0 ? 0 : 1.5 + Math.random() * 2.5;
        const x = p.x + Math.cos(a) * rr;
        const z = p.z + Math.sin(a) * rr;
        const y = g.world.surfaceAt(x, z, p.y + 0.5);
        g.zones.spawn({ type: 'mine', x, y, z, r: 3.5 * sizeOf(w, g), trigger: 1.7, life: w.s.duration * g.stats.duration, damage: dmgOf(w, g), weapon: w, cluster: w.evo ? 3 : 0 });
      }
    },
  },
  // ------------------------------------------------------------------ Chakram
  {
    id: 'chakram',
    name: 'Chakram',
    icon: '◐',
    desc: 'A disc that flies out, turns around and cuts its way back to you.',
    base: { damage: 15, cooldown: 1.6, count: 1, size: 1, knock: 2 },
    ups: [U.dmg(3.5), U.cd(), U.size(0.14), U.count(0.5)],
    update(w, g, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const tg = targets(g, n, 24);
      if (!tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const sz = sizeOf(w, g);
      for (let i = 0; i < n; i++) {
        const e = tg[i];
        const a = Math.atan2(e.z - p.z, e.x - p.x) + (i >= tg.length ? Math.random() - 0.5 : 0);
        const sp = 23 * g.stats.projSpeed;
        g.proj.spawn({ kind: 'disc', x: p.x, y: p.y + 1, z: p.z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, r: 1.0 * sz, damage: dmgOf(w, g), weapon: w, pierce: Infinity, knock: w.s.knock, life: 4, returning: 15, spin: 16, scale: sz, leech: w.evo ? 0.3 : 0, color: w.evo ? 0xff8a9a : 0xffffff });
      }
      g.audio.play('swing', 0.3);
    },
  },
  // ------------------------------------------------------------------ Heavy Blast
  {
    id: 'shotgun',
    name: 'Heavy Blast',
    icon: '⋙',
    desc: 'A shotgun blast in an arc toward the nearest enemy. Hits hardest up close. Extra projectiles fire again.',
    base: { damage: 28, cooldown: 1.4, count: 1, size: 1, knock: 7 },
    ups: [U.dmg(6), U.cd(), U.size(0.1), U.count(0.35), U.knock(1.5)],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          this.blast(w, g);
          w.queue--;
          w.qt = 0.17;
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      if (!aim(g, this.reach(w, g), _aim).e) {
        w.t = 0.12; // nothing in reach: a shell is not spent on air
        return;
      }
      w.t = cdOf(w, g);
      w.queue = countOf(w, g);
      w.qt = 0;
    },
    reach: (w, g) => 8 * sizeOf(w, g),
    blast(w, g) {
      const p = g.pc.pos;
      const R = this.reach(w, g);
      aim(g, R, _aim); // each shell goes where the nearest enemy is by then
      const dx = _aim.x;
      const dz = _aim.z;
      const dmg = dmgOf(w, g);
      const cos = w.evo ? 0.64 : 0.8; // half the spread: 37 degrees, or 50 for the Street Sweeper
      g.enemies.forRadius(p.x, p.z, R, (e, d) => {
        if (Math.abs(e.y - p.y) > 4) return;
        const k = d > 0.01 ? 1 / d : 0;
        const ex = (e.x - p.x) * k;
        const ez = (e.z - p.z) * k;
        if (d > e.r + 1 && ex * dx + ez * dz < cos) return;
        // full power over the first third of the reach, falling to 35% at the end of it
        const fall = w.evo ? 1 : 1 - 0.65 * clamp((d - e.r - R * 0.3) / (R * 0.7), 0, 1);
        g.hitEnemy(e, dmg * fall, w, ex, ez, w.s.knock * fall);
      });
      // the shot: a fan of tracers and a spray of sparks out of the muzzle
      const base = Math.atan2(dz, dx);
      const half = Math.acos(cos);
      const sy = p.y + 1.15;
      for (let i = 0; i < 6; i++) {
        const a = base + ((i + Math.random()) / 6 - 0.5) * 2 * half;
        const len = R * (0.55 + Math.random() * 0.45);
        g.fx.bolt(p.x + Math.cos(a) * 0.7, sy, p.z + Math.sin(a) * 0.7, p.x + Math.cos(a) * len, sy + (Math.random() - 0.5) * 0.7, p.z + Math.sin(a) * len, 0, w.evo ? 0xff9a5a : 0xffc978, 0.15);
      }
      for (let i = 0; i < 10; i++) {
        const a = base + (Math.random() - 0.5) * 2 * half;
        const sp = 12 + Math.random() * 14;
        g.fx.puff(p.x + dx * 0.8, sy, p.z + dz * 0.8, i % 3 ? 0xffb060 : 0xfff0c0, Math.cos(a) * sp, (Math.random() - 0.3) * 3, Math.sin(a) * sp, 0.12 + Math.random() * 0.1, 0, 0.42);
      }
      g.audio.play('shot', 0.5, 0.45);
      g.audio.play('boom', 0.22, 1.7);
    },
  },
  // ------------------------------------------------------------------ Shadow Fang
  {
    id: 'daggers',
    name: 'Shadow Fang',
    icon: '⚔',
    desc: 'Twin daggers: a quick cross-slash at the nearest enemy, fast and close. Extra projectiles add cuts to other sides.',
    base: { damage: 6, cooldown: 0.5, count: 1, size: 1, knock: 1.5 },
    ups: [U.dmg(1.4), U.cd(0.93), U.size(0.12), U.count(0.3)],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          this.cut(w, g, w.qi++);
          w.queue--;
          w.qt = 0.07;
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const R = 3 * sizeOf(w, g);
      if (!aim(g, R * 1.5, _aim).e) {
        w.t = 0.1;
        return;
      }
      w.t = cdOf(w, g);
      w.ax = _aim.x;
      w.az = _aim.z;
      w.queue = countOf(w, g) * 2; // one cut from each hand
      w.qi = 0;
      w.qt = 0;
    },
    cut(w, g, i) {
      const p = g.pc.pos;
      const R = 3 * sizeOf(w, g);
      const side = i >> 1;
      const hand = i & 1 ? -1 : 1;
      const off = [0, Math.PI, Math.PI / 2, -Math.PI / 2][side % 4] + (side >= 4 ? 0.5 : 0);
      const c = Math.cos(off);
      const s = Math.sin(off);
      const dx = w.ax * c - w.az * s;
      const dz = w.ax * s + w.az * c;
      const dmg = dmgOf(w, g);
      g.enemies.forRadius(p.x, p.z, R, (e, d) => {
        if (Math.abs(e.y - p.y) > 3) return;
        const k = d > 0.01 ? 1 / d : 0;
        const ex = (e.x - p.x) * k;
        const ez = (e.z - p.z) * k;
        if (d > 1.2 && ex * dx + ez * dz < 0.25) return;
        g.hitEnemy(e, dmg, w, ex, ez, w.s.knock);
      });
      // the two cuts lean opposite ways, so together they make the cross
      g.fx.slash(p.x, p.y + 1, p.z, Math.atan2(-dx, -dz), R, w.evo ? 0xd9b8ff : 0xb48aff, hand * 0.8);
      if (w.evo) {
        // Umbral Fangs: each cut also throws a blade of shadow on through the crowd
        const a = Math.atan2(dz, dx) + hand * 0.09;
        const sp = 34 * g.stats.projSpeed;
        g.proj.spawn({ kind: 'shank', x: p.x + dx, y: p.y + 1.1, z: p.z + dz, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, r: 0.6, damage: dmg * 0.8, weapon: w, pierce: Infinity, knock: 0, life: 0.45, scale: 1.5, color: 0xb48aff });
      }
      g.audio.play('swing', 0.22, 1.7);
    },
  },
  // ------------------------------------------------------------------ Divine Dogs
  {
    id: 'dogs',
    name: 'Divine Dogs',
    icon: '◣',
    desc: 'A pair of shadow wolves lunge out of your shadow and bite the nearest enemy, close in. Extra projectiles send another pair after the next one.',
    base: { damage: 14, cooldown: 1.05, count: 1, size: 1, knock: 3 },
    ups: [U.dmg(3), U.cd(), U.size(0.12), U.count(0.35), U.knock(1)],
    reach: (w, g) => 6 * sizeOf(w, g),
    /** The wolves out of the shadow on this stage. A new stage starts with none. */
    pack(w, g) {
      if (w.world !== g.world || !w.wolves) {
        w.world = g.world;
        w.wolves = [];
      }
      return w.wolves;
    },
    update(w, g, dt) {
      const pack = this.pack(w, g);
      for (let i = pack.length - 1; i >= 0; i--) if (this.step(pack[i], w, g, dt)) pack.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, this.reach(w, g));
      if (!prey[0]) {
        w.t = 0.12; // nothing close enough to bite: look again shortly
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      for (let i = 0; i < n; i++) {
        const e = prey[i];
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        // a pair out of the shadow at the hero's feet, one either side, the pale one a beat behind
        for (const side of [1, -1]) {
          const x = p.x - (dz / d) * side * 0.55;
          const z = p.z + (dx / d) * side * 0.55;
          pack.push({ e, id: e.id, side, pale: side < 0, t: -(i * 0.07 + (side < 0 ? 0.08 : 0)), x0: x, y0: p.y, z0: z, x, y: p.y, z, yaw: Math.atan2(-dx, -dz), bit: false });
        }
      }
      if (pack.length > 24) pack.splice(0, pack.length - 24);
      g.audio.play('roar', 0.13, 2.4);
    },
    /** One wolf's frame: out of the shadow, the leap, the bite, back down. Returns true when it is gone. */
    step(wf, w, g, dt) {
      wf.t += dt;
      if (wf.t < WOLF_RISE) return false;
      const e = wf.e;
      const live = e.alive && e.id === wf.id;
      if (wf.t < WOLF_RISE + WOLF_LEAP) {
        // the leap ends beside the enemy, the two of the pair on either side of it
        if (live) {
          const dx = e.x - wf.x0;
          const dz = e.z - wf.z0;
          const d = Math.hypot(dx, dz) || 1;
          const stop = Math.max(0, d - e.r - 0.35);
          wf.tx = wf.x0 + (dx / d) * stop - (dz / d) * wf.side * 0.3;
          wf.tz = wf.z0 + (dz / d) * stop + (dx / d) * wf.side * 0.3;
          wf.ty = e.y;
          wf.yaw = Math.atan2(-dx, -dz);
        } else if (wf.tx === undefined) {
          wf.tx = wf.x0;
          wf.tz = wf.z0;
          wf.ty = wf.y0;
        }
        const k = (wf.t - WOLF_RISE) / WOLF_LEAP;
        const f = 1 - (1 - k) * (1 - k);
        wf.x = wf.x0 + (wf.tx - wf.x0) * f;
        wf.z = wf.z0 + (wf.tz - wf.z0) * f;
        wf.y = wf.y0 + (wf.ty - wf.y0) * f + Math.sin(k * Math.PI) * 0.8;
        return false;
      }
      if (!wf.bit) {
        wf.bit = true;
        wf.y = wf.ty === undefined ? wf.y0 : wf.ty;
        // the one it went for, or, if that is gone, whatever is right there
        const prey = live && Math.hypot(e.x - wf.x, e.z - wf.z) <= e.r + 1.6 && Math.abs(e.y - wf.y) < 4 ? e : g.enemies.nearest(wf.x, wf.z, 2.5);
        if (prey) {
          const dx = prey.x - wf.x;
          const dz = prey.z - wf.z;
          const d = Math.hypot(dx, dz) || 1;
          const dmg = dmgOf(w, g);
          g.hitEnemy(prey, dmg, w, dx / d, dz / d, w.s.knock);
          g.fx.slash(wf.x, wf.y + 0.75, wf.z, wf.yaw, 1.05, wf.pale ? 0xe6ecff : 0x7f9cff, wf.side * 1.2);
          if (w.evo) {
            // Moonless Pack: the bite tears into everything packed round the one bitten
            const R = 2.4 * sizeOf(w, g);
            g.enemies.forRadius(prey.x, prey.z, R, (o, od) => {
              if (o === prey || Math.abs(o.y - prey.y) > 3) return;
              const ok = od > 0.01 ? 1 / od : 0;
              g.hitEnemy(o, dmg * 0.5, w, (o.x - prey.x) * ok, (o.z - prey.z) * ok, w.s.knock * 0.5);
            });
            g.fx.ring(prey.x, prey.y + 0.3, prey.z, 0.3, R, 0.22, 0x9fb4ff);
          }
          g.audio.play('swing', 0.2, 0.75);
        }
      }
      return wf.t >= WOLF_RISE + WOLF_LEAP + WOLF_SINK;
    },
    draw(w, g, batch) {
      if (!w.wolves || w.world !== g.world) return;
      const s = (w.evo ? 1.15 : 0.92) * Math.sqrt(sizeOf(w, g));
      for (const wf of w.wolves) {
        if (wf.t < 0) continue;
        // up out of the ground, nose first, and back down into it after the bite
        const up = Math.min(1, wf.t / WOLF_RISE);
        const down = clamp((wf.t - WOLF_RISE - WOLF_LEAP) / WOLF_SINK, 0, 1);
        const k = Math.max(0.05, up * (1 - down));
        const leap = clamp((wf.t - WOLF_RISE) / WOLF_LEAP, 0, 1);
        const pitch = wf.t < WOLF_RISE ? 0.5 * (1 - up) : leap < 1 ? 0.45 - leap * 0.65 : -0.2 * (1 - down);
        batch.add(wf.pale ? 'wolfpale' : 'wolf', wf.x, wf.y - (1 - k) * 0.6 * s, wf.z, s, s * k, s, pitch, wf.yaw, 0);
        // the pool of shadow it comes out of, and goes back into
        const pool = wf.t < WOLF_RISE + 0.1 ? 1 - Math.max(0, wf.t - WOLF_RISE) / 0.1 : down > 0 ? Math.sin(down * Math.PI) : 0;
        if (pool > 0) {
          const px = wf.t < WOLF_RISE + 0.1 ? wf.x0 : wf.x;
          const pz = wf.t < WOLF_RISE + 0.1 ? wf.z0 : wf.z;
          const py = g.world.surfaceAt(px, pz, (wf.t < WOLF_RISE + 0.1 ? wf.y0 : wf.y) + 1) + 0.06;
          batch.add('zsoft', px, py, pz, 1.1 * s * pool, 1, 1.1 * s * pool, 0, 0, 0, 0x04050a);
        }
      }
    },
  },
  // ------------------------------------------------------------------ Wax Scrawl
  {
    id: 'crayon',
    name: 'Wax Scrawl',
    icon: '✎',
    desc: 'Scribbles a jagged line of crayon out through the nearest enemy, cutting everything along it. Extra projectiles scribble another line at the next one.',
    base: { damage: 15, cooldown: 0.9, count: 1, size: 1, knock: 2 },
    ups: [U.dmg(3), U.cd(), U.size(0.12), U.count(0.4), U.knock(1)],
    reach: (w, g) => 10 * sizeOf(w, g),
    /** The lines scribbled on this stage. A new stage starts with none. */
    lines(w, g) {
      if (w.world !== g.world || !w.strokes) {
        w.world = g.world;
        w.strokes = [];
      }
      return w.strokes;
    },
    update(w, g, dt) {
      const lines = this.lines(w, g);
      for (let i = lines.length - 1; i >= 0; i--) if (this.step(lines[i], w, g, dt)) lines.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, this.reach(w, g));
      if (!prey[0]) {
        w.t = 0.12; // nothing in reach: look again shortly
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const size = sizeOf(w, g);
      for (let i = 0; i < n; i++) {
        const e = prey[i];
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        const ux = dx / d;
        const uz = dz / d;
        // from the hand, out through the enemy and a little past it, zig-zagging across the way
        // it goes and rising or falling to meet the enemy's middle
        const len = Math.max(4, d + 2.5 * size);
        const y0 = p.y + 1.15;
        const y1 = e.y + e.h * 0.45;
        const steps = Math.max(3, Math.ceil(len / SCRAWL_STEP));
        const pts = [];
        for (let k = 0; k <= steps; k++) {
          const along = 0.5 + ((len - 0.5) * k) / steps;
          const swing = k === 0 ? 0 : (k % 2 ? 1 : -1) * SCRAWL_SWING * size * (0.7 + Math.random() * 0.6);
          const y = y0 + (y1 - y0) * Math.min(1, along / d) + (Math.random() - 0.5) * 0.2;
          pts.push(p.x + ux * along - uz * swing, y, p.z + uz * along + ux * swing);
        }
        lines.push(scrawlLine(pts, size, CRAYONS[i % CRAYONS.length], ux, uz));
      }
      if (lines.length > 16) lines.splice(0, lines.length - 16);
      g.audio.play('swing', 0.16, 2.2);
    },
    /** One line's frame: the tip runs on, cutting what it passes over; then it fades. Returns true when it is gone. */
    step(s, w, g, dt) {
      if (s.drawn >= s.len) {
        s.done += dt;
        return s.done >= SCRAWL_FADE;
      }
      s.drawn = Math.min(s.len, s.drawn + SCRAWL_SPEED * g.stats.projSpeed * dt);
      if (s.ball) return false;
      const P = s.pts;
      const W = SCRAWL_W * s.size;
      const dmg = dmgOf(w, g);
      // every stretch of line the tip has reached, each enemy cut once
      for (; s.seg < s.at.length - 1 && s.at[s.seg] < s.drawn; s.seg++) {
        const i = s.seg * 3;
        const ax = P[i];
        const ay = P[i + 1];
        const az = P[i + 2];
        const vx = P[i + 3] - ax;
        const vy = P[i + 4] - ay;
        const vz = P[i + 5] - az;
        const l2 = vx * vx + vz * vz || 1;
        g.enemies.forRadius(ax + vx / 2, az + vz / 2, Math.sqrt(l2) / 2 + W, (e) => {
          if (s.hit.has(e.id)) return;
          const k = clamp(((e.x - ax) * vx + (e.z - az) * vz) / l2, 0, 1);
          const y = ay + vy * k;
          if (Math.hypot(e.x - ax - vx * k, e.z - az - vz * k) > W + e.r || y < e.y - 1.2 || y > e.y + e.h + 1.2) return;
          s.hit.add(e.id);
          g.hitEnemy(e, dmg, w, s.dx, s.dz, w.s.knock);
          g.fx.burst(e.x, y, e.z, s.color, 4, 3, 0.25, 6, 1, 0.22);
        });
      }
      if (s.drawn >= s.len && w.evo && !s.burst) {
        // Masterstroke: the line ends in a tangle of scribble that cuts everything round it
        s.burst = true;
        const n = s.pts.length;
        const ex = s.pts[n - 3];
        const ey = s.pts[n - 2];
        const ez = s.pts[n - 1];
        const R = 2.2 * s.size;
        g.enemies.forRadius(ex, ez, R, (e, d) => {
          if (Math.abs(e.y + e.h * 0.5 - ey) > 3) return;
          const k = d > 0.01 ? 1 / d : 0;
          g.hitEnemy(e, dmg * 0.6, w, (e.x - ex) * k, (e.z - ez) * k, w.s.knock);
        });
        const pts = [];
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * Math.PI * 2;
          const r = R * 0.5 * (0.35 + Math.random() * 0.65);
          pts.push(ex + Math.cos(a) * r, ey + (Math.random() - 0.5) * R * 0.5, ez + Math.sin(a) * r);
        }
        this.lines(w, g).push(scrawlLine(pts, s.size, s.color, s.dx, s.dz, true));
        g.fx.ring(ex, ey - 0.8, ez, 0.3, R, 0.25, s.color);
        g.audio.play('swing', 0.2, 1.3);
      }
      return false;
    },
    draw(w, g, batch) {
      if (!w.strokes || w.world !== g.world) return;
      for (const s of w.strokes) {
        // a waxy stroke, heavier once evolved, that thins away to nothing as it fades
        const th = (w.evo ? 0.2 : 0.15) * Math.sqrt(s.size) * clamp((1 - s.done / SCRAWL_FADE) * 1.6, 0, 1);
        if (th < 0.005) continue;
        const P = s.pts;
        for (let i = 0; i < s.at.length - 1 && s.at[i] < s.drawn; i++) {
          const j = i * 3;
          const k = Math.min(1, (s.drawn - s.at[i]) / (s.at[i + 1] - s.at[i] || 1));
          const ax = P[j];
          const ay = P[j + 1];
          const az = P[j + 2];
          const vx = (P[j + 3] - ax) * k;
          const vy = (P[j + 4] - ay) * k;
          const vz = (P[j + 5] - az) * k;
          const len = Math.hypot(vx, vy, vz);
          if (len < 1e-3) continue;
          batch.add('wax', ax + vx / 2, ay + vy / 2, az + vz / 2, th, th * 0.6, len + th * 0.8, -Math.asin(clamp(vy / len, -1, 1)), Math.atan2(vx, vz), 0, s.color);
        }
      }
    },
  },
  // ------------------------------------------------------------------ Riptide
  // Kai's waves. Each is kept on the weapon (`w.waves`, one list per stage) as
  //   { x0, z0, x, y, z, dx, dz, run, range, half, t, gone, hit }
  // rolling from (x0, z0) along (dx, dz); `run` is how far it has come, `range` how far it goes,
  // `half` half its width, `gone` the time since it broke (0 while it rolls). Cold Snap reads the
  // list to freeze the ground each wave has rolled over (abilities.js).
  {
    id: 'riptide',
    name: 'Riptide',
    icon: '≋',
    desc: 'A wave rushes out in a straight line toward the nearest enemy, hitting everything in its way and pushing it back. Extra projectiles send another wave at the next one.',
    base: { damage: 15, cooldown: 1.35, count: 1, size: 1, knock: 9 },
    ups: [U.dmg(3.5), U.cd(), U.size(0.12), U.count(0.4), U.knock(2)],
    /** How far away an enemy can be to send a wave at it. */
    reach: (w, g) => RIP_RANGE * Math.sqrt(sizeOf(w, g)),
    /** The waves rolling on this stage. A new stage starts with none. */
    swell(w, g) {
      if (w.world !== g.world || !w.waves) {
        w.world = g.world;
        w.waves = [];
      }
      return w.waves;
    },
    update(w, g, dt) {
      const waves = this.swell(w, g);
      for (let i = waves.length - 1; i >= 0; i--) if (this.step(waves[i], w, g, dt)) waves.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, this.reach(w, g));
      if (!prey[0]) {
        w.t = 0.12; // nothing in reach: look again shortly
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const size = sizeOf(w, g);
      for (let i = 0; i < n; i++) {
        // one at each of the nearest enemies; once there are more waves than enemies, the rest go a little wide
        const e = prey[i];
        const again = prey.indexOf(e) < i;
        const a = Math.atan2(e.z - p.z, e.x - p.x) + (again ? (i % 2 ? 1 : -1) * (0.3 + 0.12 * Math.floor(i / 2)) : 0);
        waves.push(this.wave(g, p.x, p.y, p.z, Math.cos(a), Math.sin(a), size, w.evo));
      }
      if (waves.length > 24) waves.splice(0, waves.length - 24);
      g.audio.play('swing', 0.22, 0.55);
      g.audio.play('frost', 0.12, 1.6);
    },
    /** A new wave rising at a hero's feet at (x, y, z), to roll along (dx, dz). */
    wave(g, x, y, z, dx, dz, size, evo) {
      const x0 = x + dx * 0.6;
      const z0 = z + dz * 0.6;
      const y0 = g.world.surfaceAt(x0, z0, y + 0.5);
      return { x0, z0, x: x0, y: y0, z: z0, dx, dz, run: 0, range: RIP_RANGE * Math.sqrt(size) * (evo ? 1.6 : 1), half: RIP_HALF * size, t: 0, gone: 0, hit: new Set() };
    },
    /** One wave's frame: it rolls on, hitting and shoving what it reaches; then it breaks. Returns true when it is gone. */
    step(v, w, g, dt) {
      v.t += dt;
      if (v.gone > 0) {
        v.gone += dt;
        return v.gone >= RIP_BREAK;
      }
      const step = RIP_SPEED * g.stats.projSpeed * dt;
      v.run += step;
      v.x = v.x0 + v.dx * v.run;
      v.z = v.z0 + v.dz * v.run;
      // straight on, whatever is in the way; it only follows the ground up and down
      v.y += (g.world.surfaceAt(v.x, v.z, v.y + 1.2) - v.y) * Math.min(1, dt * 12);
      const dmg = dmgOf(w, g);
      const chill = w.evo ? 2 * g.stats.duration : 0;
      // everything the face of the wave has passed over since the last frame, each enemy once
      g.enemies.forRadius(v.x - (v.dx * step) / 2, v.z - (v.dz * step) / 2, v.half + step / 2 + 1, (e) => {
        if (v.hit.has(e.id) || Math.abs(e.y - v.y) > 3) return;
        const ex = e.x - v.x;
        const ez = e.z - v.z;
        const along = ex * v.dx + ez * v.dz;
        if (along > e.r + 0.4 || along < -(step + e.r + 0.4) || Math.abs(ex * v.dz - ez * v.dx) > v.half + e.r * 0.6) return;
        v.hit.add(e.id);
        g.hitEnemy(e, dmg, w, v.dx, v.dz, w.s.knock);
        if (chill) {
          // Rogue Wave: ice-cold water, which slows what it hits (and never eases a harder chill)
          e.slowMul = e.slowT > 0 ? Math.min(e.slowMul, 0.5) : 0.5;
          e.slowT = Math.max(e.slowT, chill);
        }
        g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0xbfefff, 4, 4, 0.25, 4, 1, 0.2);
      });
      // spray off the crest
      if (Math.random() < dt * 22) {
        const s = (Math.random() - 0.5) * 2 * v.half;
        g.fx.puff(v.x - v.dz * s, v.y + 0.9 + Math.random() * 0.4, v.z + v.dx * s, Math.random() < 0.5 ? 0xeafaff : 0x8fdcf5, v.dx * 3, 1.4, v.dz * 3, 0.35, 0, 0.32);
      }
      if (v.run >= v.range || (g.world.playEdge && g.world.playEdge(v.x, v.z) < -13)) {
        v.gone = 1e-6;
        g.fx.burst(v.x, v.y + 0.6, v.z, 0xdff6ff, 10, 4, 0.4, 3, 1.5, 0.35);
      }
      return false;
    },
    draw(w, g, batch) {
      if (!w.waves || w.world !== g.world) return;
      const tint = w.evo ? 0xd6f4ff : 0xffffff;
      for (const v of w.waves) {
        // it swells up out of the ground, rolls, and at the end of its run crashes down flat and wide
        const rise = Math.min(1, v.t / 0.12);
        const fall = Math.min(1, v.gone / RIP_BREAK);
        const h = (w.evo ? 1.25 : 1) * Math.max(0.05, rise * (1 - fall));
        const bob = 1 + Math.sin(v.t * 14) * 0.05;
        batch.add('wave', v.x, v.y, v.z, v.half * (1 + fall * 0.4), h * bob, h * (1 + fall * 0.8), fall * 0.5, Math.atan2(v.dx, v.dz), 0, tint);
      }
    },
  },
  // ------------------------------------------------------------------ Spit Darts
  // Snik's blowpipe. A volley is a dart at each of the nearest enemies in reach, spat one after
  // another; a dart stings a little and leaves a dose of poison that does most of its damage over
  // the next few seconds (venom.js). The darts leave from Snik's mouth, up on the boar's back, or
  // from wherever Hog Launch has thrown him.
  {
    id: 'blowpipe',
    name: 'Spit Darts',
    icon: '➵',
    desc: 'Spits a volley of poison darts at the nearest enemies in mid range. A dart stings, and its poison hurts again every half second for 3 s. Extra projectiles add darts to the volley.',
    base: { damage: 5, cooldown: 1.2, count: 3, size: 1, knock: 0.5, duration: 3 },
    ups: [U.dmg(1.2), U.cd(), U.count(0.45), { stat: 'duration', add: 0.6, label: 'Poison time' }],
    reach: (w, g) => DART_REACH * Math.sqrt(sizeOf(w, g)),
    update(w, g, dt) {
      tickVenom(g, w, w, dt, w.evo ? (e) => this.plague(w, g, e) : null);
      if (w.queue > 0) {
        w.qt -= dt;
        while (w.queue > 0 && w.qt <= 0) {
          const e = w.tg[w.qi++];
          w.queue--;
          w.qt += DART_GAP;
          if (e && e.alive) this.spit(w, g, e);
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const tg = targets(g, n, this.reach(w, g));
      if (!tg[0]) {
        w.t = 0.15; // nothing in reach: look again shortly
        return;
      }
      w.t = cdOf(w, g);
      w.tg = tg;
      w.queue = n;
      w.qi = 0;
      w.qt = 0;
    },
    /** One dart, from Snik's mouth at the middle of enemy `e`. */
    spit(w, g, e) {
      const p = g.pc.pos;
      const sx = p.x;
      const sy = p.y + MOUTH + perchOf(g);
      const sz = p.z;
      const dx = e.x - sx;
      const dy = e.y + e.h * 0.55 - sy;
      const dz = e.z - sz;
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = DART_SPEED * g.stats.projSpeed;
      const dmg = dmgOf(w, g);
      const life = w.s.duration * g.stats.duration;
      g.proj.spawn({
        kind: 'dart',
        x: sx,
        y: sy,
        z: sz,
        vx: (dx / d) * sp,
        vy: (dy / d) * sp,
        vz: (dz / d) * sp,
        r: 0.35,
        damage: dmg,
        weapon: w,
        knock: w.s.knock,
        life: d / sp + 0.4,
        scale: w.evo ? 1.4 : 1.1,
        color: w.evo ? 0xd8ffb8 : 0xffffff,
        onHit: (pr, o) => dose(g, w, o, dmg * DOSE, life),
      });
      g.audio.play('swing', 0.12, 2.8 + Math.random() * 0.4);
    },
    /** Blightspitter: what dies poisoned bursts in a cloud that poisons everything round it. */
    plague(w, g, e) {
      const R = PLAGUE_R * Math.sqrt(sizeOf(w, g));
      const dmg = dmgOf(w, g) * DOSE;
      const life = w.s.duration * g.stats.duration;
      g.enemies.forRadius(e.x, e.z, R, (o) => {
        if (o !== e && Math.abs(o.y - e.y) < 3) dose(g, w, o, dmg, life);
      });
      g.fx.ring(e.x, e.y + 0.3, e.z, 0.3, R, 0.35, GREEN);
      g.fx.burst(e.x, e.y + e.h * 0.5, e.z, GREEN, 10, 3, 0.5, 2, 1.5, 0.3);
    },
  },
  // ------------------------------------------------------------------ Twin Blades
  // Aaron's: a long blade in each hand. Each cut sweeps an arc toward its enemy, and the faster
  // he is moving (up, down or along, so a swing on his anchor line counts) the harder it hits and
  // the farther it reaches (BLADE_SLOW to BLADE_FAST m/s: up to twice as hard, a third farther).
  // Whirlwind: past BLADE_SPIN m/s every cut is a full turn, hitting all round him.
  {
    id: 'blades',
    name: 'Twin Blades',
    icon: '✕',
    desc: 'A long blade in each hand: two quick cuts at the nearest enemy. The faster you are moving, the harder they hit and the farther they reach, up to twice as hard at 20 m/s. Extra projectiles add cuts at the next enemies.',
    base: { damage: 8, cooldown: 0.7, count: 1, size: 1, knock: 2 },
    ups: [U.dmg(1.8), U.cd(0.93), U.size(0.12), U.count(0.3)],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          this.cut(w, g, w.qi++);
          w.queue--;
          w.qt = 0.08;
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const R = BLADE_REACH * sizeOf(w, g) * (1 + 0.33 * speedUp(g));
      const list = targets(g, countOf(w, g), R * 1.4);
      if (!list[0]) {
        w.t = 0.1;
        return;
      }
      w.t = cdOf(w, g);
      w.aims = list;
      w.queue = list.length * 2; // a cut from each hand at each
      w.qi = 0;
      w.qt = 0;
    },
    cut(w, g, i) {
      const p = g.pc.pos;
      const k = speedUp(g);
      const R = BLADE_REACH * sizeOf(w, g) * (1 + 0.33 * k);
      const e0 = w.aims && w.aims[i >> 1];
      const hand = i & 1 ? -1 : 1;
      let dx = -Math.sin(g.cam.yaw);
      let dz = -Math.cos(g.cam.yaw);
      if (e0 && e0.alive) {
        const l = Math.hypot(e0.x - p.x, e0.z - p.z) || 1;
        dx = (e0.x - p.x) / l;
        dz = (e0.z - p.z) / l;
      }
      const spin = w.evo && Math.hypot(g.pc.vel.x, g.pc.vel.y, g.pc.vel.z) > BLADE_SPIN;
      const dmg = dmgOf(w, g) * (1 + k);
      g.enemies.forRadius(p.x, p.z, R, (e, d) => {
        if (Math.abs(e.y - p.y) > 3.2) return;
        const n = d > 0.01 ? 1 / d : 0;
        const ex = (e.x - p.x) * n;
        const ez = (e.z - p.z) * n;
        if (!spin && d > 1.2 && ex * dx + ez * dz < 0.3) return;
        g.hitEnemy(e, dmg, w, ex, ez, w.s.knock);
      });
      const yaw = Math.atan2(-dx, -dz);
      const col = w.evo ? 0x8ff5e0 : 0xe8f4ff;
      if (spin) {
        // a full turn: four arcs round him
        for (let j = 0; j < 4; j++) g.fx.slash(p.x, p.y + 1, p.z, yaw + (j * Math.PI) / 2, R, col, hand * 0.5);
      } else g.fx.slash(p.x, p.y + 1, p.z, yaw, R, col, hand * 0.7);
      g.audio.play('swing', 0.24, 1.35 + k * 0.3);
    },
  },
  // ------------------------------------------------------------------ Juggling Clubs
  // Coil's. A club lobbed at each of the nearest enemies comes down on its head and bounces on,
  // lobbed again at the next enemy close by that it has not hit yet, the way she bounces from head
  // to head: `bounces` times, and once more if it was thrown while the hero was in the air.
  // Golden Encore: two more bounces, and an enemy a club kills drops a coin.
  {
    id: 'clubs',
    name: 'Juggling Clubs',
    icon: '♣',
    desc: 'Lobs a club at each of the nearest enemies. It bounces from head to head, on to a new enemy each time: twice, or three times if thrown while you are in the air. Extra projectiles throw more clubs.',
    base: { damage: 13, cooldown: 1.25, count: 1, size: 1, knock: 2, bounces: 2 },
    ups: [U.dmg(3), U.cd(), U.count(0.45), U.size(0.12), { stat: 'bounces', add: 1, label: 'Bounces', int: true, w: 0.7 }],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        while (w.queue > 0 && w.qt <= 0) {
          const e = w.tg[w.qi++ % w.tg.length];
          w.queue--;
          w.qt += 0.09;
          const p = g.pc.pos;
          if (e && e.alive) this.lob(w, g, p.x, p.y + 1.5, p.z, e, Math.round(w.s.bounces) + (g.pc.onGround ? 0 : 1), new Set());
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      w.tg = targets(g, n, CLUB_REACH);
      if (!w.tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      w.queue = n;
      w.qi = 0;
      w.qt = 0;
    },
    /** A club from (x, y, z) in an arc onto enemy `e`'s head, with `left` bounces to go; `hit` holds the enemies it has hit. */
    lob(w, g, x, y, z, e, left, hit) {
      const dx = e.x - x;
      const dy = e.y + e.h - y;
      const dz = e.z - z;
      const T = (CLUB_ARC + Math.hypot(dx, dz) * CLUB_ARC_M) / g.stats.projSpeed;
      const size = Math.sqrt(sizeOf(w, g));
      const pr = g.proj.spawn({
        kind: 'club',
        x,
        y,
        z,
        vx: dx / T,
        vy: (dy + 0.5 * CLUB_GRAV * T * T) / T,
        vz: dz / T,
        gravity: CLUB_GRAV,
        r: 0.5 * size,
        damage: dmgOf(w, g),
        weapon: w,
        knock: w.s.knock,
        life: T + 0.6,
        spin: 15,
        scale: 1.25 * size,
        color: w.evo ? 0xffd86a : 0xffffff,
        onHit: (pr, o) => {
          hit.add(o.id);
          // Golden Encore: what a club knocks out leaves a coin
          if (w.evo && !o.alive && !o.sent) g.pickups.dropGold(o.x, o.y + 0.3, o.z, 1 + g.stage);
          if (left <= 0) return;
          const next = g.enemies.nearest(o.x, o.z, CLUB_HOP, (c) => !hit.has(c.id));
          if (next) this.lob(w, g, o.x, o.y + o.h + 0.2, o.z, next, left - 1, hit);
        },
      });
      // a club bounced off a head goes on to a new enemy, never back into one it has hit
      for (const id of hit) pr.hits.push(id);
      g.audio.play('swing', 0.16, 1.9 + Math.random() * 0.3);
    },
  },
  // ------------------------------------------------------------------ Wisecrack
  // Hush's. A cracked speech bubble flung at the nearest enemy bursts where it lands into a spray
  // of sharp letters, which fly out flat and cut whatever they meet. The act is a double act: with
  // Natter on her arm the bubbles take turns from her mouth and from his, and his jaw flaps as he
  // flings. While he is out heckling (natter.js), hers all come from her, and he flings his own at
  // whatever is hunting him, on a clock of his own. Running Gag: three more letters a bubble, each
  // going on through an enemy, and every enemy a letter kills mends her.
  {
    id: 'wisecrack',
    name: 'Wisecrack',
    icon: '❝',
    desc: 'Flings a cracked speech bubble at the nearest enemy, which bursts into sharp letters that cut everything round it. Natter takes every other line from her arm; while he is out he flings his own at whatever is hunting him. Extra projectiles fling more bubbles.',
    base: { damage: 14, cooldown: 1.35, count: 1, size: 1, knock: 2, letters: 5 },
    ups: [U.dmg(2.8), U.cd(), U.count(0.4), U.size(0.12), { stat: 'letters', add: 1, label: 'Letters', int: true, w: 0.8 }],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        while (w.queue > 0 && w.qt <= 0) {
          const e = w.tg[w.qi++ % w.tg.length];
          w.queue--;
          w.qt += 0.08;
          if (e && e.alive) this.line(w, g, e);
        }
      }
      // Natter has a mouth on him too: while he is out he flings at what is hunting him
      const n = g.decoy;
      if (n) {
        w.nt = (w.nt || 0) - dt;
        if (w.nt <= 0) {
          const e = g.enemies.nearestPriority(n.x, n.z, NATTER.HECKLE);
          if (e) {
            w.nt = cdOf(w, g);
            n.talk = Math.max(n.talk || 0, 0.4);
            this.fling(w, g, n.x, n.y + 0.3, n.z, e);
          } else w.nt = 0.15;
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const count = countOf(w, g);
      w.tg = targets(g, count, QUIP_REACH);
      if (!w.tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      w.queue = count;
      w.qi = 0;
      w.qt = 0;
    },
    /**
     * One of her lines at enemy `e`. With Natter on her arm every other one is his, flung from his
     * mouth (QUIP_DUMMY: where it is, facing the way she does) with his jaw flapping; otherwise, and
     * for any hero without him, it comes from her.
     */
    line(w, g, e) {
      const p = g.pc.pos;
      const n = g.stats.puppet > 0 ? g.natter : null;
      if (n && n.state === 'arm') w.his = !w.his;
      if (!n || n.state !== 'arm' || !w.his) {
        this.fling(w, g, p.x, p.y + QUIP_MOUTH, p.z, e);
        return;
      }
      // she faces the way the camera does (playermodel.js), and her left is (fz, -fx)
      const fx = -Math.sin(g.cam.yaw);
      const fz = -Math.cos(g.cam.yaw);
      n.talk = Math.max(n.talk || 0, 0.4);
      this.fling(w, g, p.x + fx * QUIP_DUMMY.ahead + fz * QUIP_DUMMY.left, p.y + QUIP_DUMMY.up, p.z + fz * QUIP_DUMMY.ahead - fx * QUIP_DUMMY.left, e);
    },
    /** A bubble from (x, y, z) at enemy `e`. It bursts into letters wherever it ends: in an enemy, on the ground, or out of time. */
    fling(w, g, x, y, z, e) {
      const dx = e.x - x;
      const dy = e.y + e.h * 0.6 - y;
      const dz = e.z - z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = QUIP_SPEED * g.stats.projSpeed;
      const size = Math.sqrt(sizeOf(w, g));
      g.proj.spawn({
        kind: 'bubble',
        x,
        y,
        z,
        vx: (dx / d) * sp,
        vy: (dy / d) * sp,
        vz: (dz / d) * sp,
        r: 0.5 * size,
        damage: dmgOf(w, g),
        weapon: w,
        knock: w.s.knock,
        life: d / sp + 0.4,
        spin: 3,
        scale: 1.2 * size,
        onExpire: (pr) => this.burst(w, g, pr.x, pr.y, pr.z, pr.hits[0]),
      });
      g.audio.play('swing', 0.14, 2.2);
    },
    /** The bubble bursts at (x, y, z) into letters flying out flat all round; the enemy it hit (by id), if any, is not cut again. */
    burst(w, g, x, y, z, skip) {
      const k = Math.round(w.s.letters) + (w.evo ? 3 : 0);
      const size = Math.sqrt(sizeOf(w, g));
      const dmg = dmgOf(w, g) * QUIP_LETTER;
      const sp = QUIP_LETTER_SPEED * g.stats.projSpeed;
      const ly = Math.max(y, g.world.heightAt(x, z) + 0.6);
      const a0 = Math.random() * TAU;
      for (let i = 0; i < k; i++) {
        const a = a0 + (i / k) * TAU;
        const pr = g.proj.spawn({
          kind: 'letter',
          x,
          y: ly,
          z,
          vx: Math.cos(a) * sp,
          vz: Math.sin(a) * sp,
          r: 0.4 * size,
          damage: dmg,
          weapon: w,
          knock: 1.5,
          pierce: w.evo ? 1 : 0,
          life: (QUIP_LETTER_REACH * size) / sp,
          spin: 9,
          scale: size,
          color: QUIP_INK[i % QUIP_INK.length],
          // Running Gag: a kill mends her
          onHit: w.evo ? (p2, o) => !o.alive && g.heal(1) : null,
        });
        if (skip !== undefined) pr.hits.push(skip);
      }
      g.fx.burst(x, ly, z, 0xf4efe6, 6, 3, 0.25, 0, 1, 0.2);
      g.audio.play('hit', 0.16, 1.8);
    },
  },

  // ------------------------------------------------------------------ Needle & Thread
  // Bobbin's. A needle flies at the nearest enemy and on to the next, and the next, drawing a thread
  // through each: they are sewn together, and whatever hurts one of them hurts the rest for a share
  // of it until the thread wears out (seam.js). The seams are kept on the weapon (`w.seams`, one
  // list per stage); `needle` on a seam is the shot still sewing it.
  // Red String: two more stitches, and when a sewn enemy dies its thread snaps, cutting the rest.
  {
    id: 'needle',
    name: 'Needle & Thread',
    icon: '✂',
    desc: 'Throws a needle that darts through the nearest enemy and on through three more, sewing them together for 4 s. Whatever hurts one of them hurts the others for a quarter as much. Extra projectiles throw more needles.',
    base: { damage: 15, cooldown: 1.35, count: 1, knock: 0, bounces: 3, share: 0.25 },
    ups: [U.dmg(3.5), U.cd(), U.count(0.4), { stat: 'bounces', add: 1, label: 'Stitches', int: true, w: 0.7 }, { stat: 'share', add: 0.04, label: 'Shared damage', pct: true, w: 0.7 }],
    /** The seams on this stage. A new stage starts with none. */
    list(w, g) {
      if (w.world !== g.world || !w.seams) {
        w.world = g.world;
        w.seams = [];
      }
      return w.seams;
    },
    update(w, g, dt) {
      const seams = this.list(w, g);
      for (let i = seams.length - 1; i >= 0; i--) if (!seams[i].needle && g.time > seams[i].until) seams.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const tg = targets(g, n, NEEDLE_REACH);
      if (!tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const sy = p.y + 1.2;
      for (let i = 0; i < n; i++) {
        const e = tg[i];
        const dx = e.x - p.x;
        const dy = e.y + e.h * 0.5 - sy;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const sp = NEEDLE_SPEED * g.stats.projSpeed;
        const seam = { w, part: Math.min(NEEDLE_SHARE_MAX, w.s.share), until: g.time + 2, list: [], snap: w.evo ? dmgOf(w, g) * NEEDLE_SNAP : 0, needle: null };
        seam.needle = g.proj.spawn({
          kind: 'needle',
          x: p.x,
          y: sy,
          z: p.z,
          vx: (dx / d) * sp,
          vy: (dy / d) * sp,
          vz: (dz / d) * sp,
          r: 0.5,
          damage: dmgOf(w, g),
          weapon: w,
          bounces: Math.round(w.s.bounces),
          knock: w.s.knock,
          life: 1,
          scale: w.evo ? 1.35 : 1.1,
          color: w.evo ? 0xffb8c0 : 0xffffff,
          onHit: (pr, o) => {
            if (o.alive) sew(seam, o, g.time + NEEDLE_HOLD * g.stats.duration);
          },
          onExpire: () => (seam.needle = null),
        });
        seams.push(seam);
      }
      if (seams.length > 40) seams.splice(0, seams.length - 40);
      g.audio.play('bow', 0.3, 1.7);
    },
    draw(w, g, batch) {
      if (!w.seams || w.world !== g.world) return;
      for (const s of w.seams) {
        // from each living enemy in the seam to the next, and on to the needle while it is sewing
        let a = null;
        const to = (x, y, z) => {
          if (a) strand(batch, a.x, a.y, a.z, x, y, z, w.evo ? 0.075 : 0.05);
          a = { x, y, z };
        };
        for (const l of s.list) if (sewn(s, l)) to(l.e.x, l.e.y + l.e.h * 0.55, l.e.z);
        if (s.needle) to(s.needle.x, s.needle.y, s.needle.z);
      }
    },
  },

  // ------------------------------------------------------------------ Earworm
  // Ruckus's. A note flies to the nearest enemy and the tune sticks in its head: a song. On every
  // beat (beat.js) everyone with the song in their head is hurt, and once a bar each of them passes
  // it on to the nearest enemy that has not had it, so it goes through a crowd by doubling until it
  // has played itself out. When a carrier dies its song moves on to whoever is nearest. An enemy
  // holds up to WORM_MAX songs at once and never the same one twice. The songs are kept on the
  // weapon (`w.songs`, one list per stage) as { age (beats played), beats (how many it lasts),
  // list: [{ e, id, x, y, z (where it last was), born }], ids (every enemy that has had it), hue },
  // and the notes still in the air in `w.notes`.
  // Chart Topper: passed on to two at a time, and a carrier that dies goes off in a ring of sound.
  {
    id: 'earworm',
    name: 'Earworm',
    icon: '♫',
    desc: 'Plays a catchy note at the nearest enemy. The tune sticks in its head for 12 beats, hurting it on every beat, and every fourth beat everyone who has it passes it on to the enemy nearest them. Extra projectiles play more notes.',
    base: { damage: 4, cooldown: 2.2, count: 1, size: 1, beats: 12 },
    ups: [U.dmg(1), U.cd(), U.count(0.4), U.size(0.12), { stat: 'beats', add: 2, label: 'Beats a song lasts', int: true, w: 0.7 }],
    /** The songs playing on this stage. A new stage starts with none. */
    list(w, g) {
      if (w.world !== g.world || !w.songs) {
        w.world = g.world;
        w.songs = [];
        w.notes = [];
      }
      return w.songs;
    },
    /** How far a song is passed on (m). */
    pass: (w, g) => WORM_PASS * Math.sqrt(sizeOf(w, g)),
    /** How many songs each enemy has in its head: a map from the enemy to the count. */
    heads(songs) {
      const m = new Map();
      for (const s of songs) for (const l of s.list) if (l.e.alive && l.e.id === l.id) m.set(l.e, (m.get(l.e) || 0) + 1);
      return m;
    },
    /** The nearest enemy to (x, y, z) within `R` that song `s` can be passed to, or null. */
    next(g, s, heads, x, y, z, R) {
      let best = null;
      let bd = Infinity;
      g.enemies.forRadius(x, z, R, (e, d) => {
        if (d >= bd || s.ids.has(e.id) || (heads.get(e) || 0) >= WORM_MAX || Math.abs(e.y - y) > 4) return;
        best = e;
        bd = d;
      });
      return best;
    },
    /** Enemy `e` gets song `s` in its head. */
    stick(g, s, e, heads) {
      s.list.push({ e, id: e.id, x: e.x, y: e.y, z: e.z, born: g.time });
      s.ids.add(e.id);
      if (heads) heads.set(e, (heads.get(e) || 0) + 1);
    },
    update(w, g, dt) {
      const songs = this.list(w, g);
      for (let i = w.notes.length - 1; i >= 0; i--) if (this.fly(w, g, w.notes[i], dt)) w.notes.splice(i, 1);
      // the songs play on the beat
      const beat = beatNo(g);
      if (w.beat === undefined || w.beat > beat) w.beat = beat;
      if (w.beat < beat) {
        w.beat = beat;
        this.play(w, g, songs);
      }
      w.t -= dt;
      if (w.t > 0) return;
      // a note for each of the nearest enemies, those with fewest songs in their heads first
      const heads = this.heads(songs);
      const p = g.pc.pos;
      const list = [];
      g.enemies.forRadius(p.x, p.z, WORM_REACH, (e, d) => list.push({ e, d: d * (e.boss ? 0.25 : e.elite ? 0.6 : 1) * (1 + (heads.get(e) || 0)) }));
      if (!list.length) {
        w.t = 0.15;
        return;
      }
      list.sort((a, b) => a.d - b.d);
      w.t = cdOf(w, g);
      const n = countOf(w, g);
      for (let i = 0; i < n; i++) {
        const e = list[i % list.length].e;
        w.notes.push({ e, id: e.id, x: p.x, y: p.y + 1.5, z: p.z, t: -0.07 * i, hue: (w.cast = (w.cast || 0) + 1) });
      }
      g.audio.play('toot', 0.4, 1 + ((w.cast || 0) % 3) * 0.12);
    },
    /** One note's frame: it flies to its enemy and sticks. Returns true when it is gone. */
    fly(w, g, n, dt) {
      n.t += dt;
      if (n.t < 0) return false;
      let e = n.e;
      if (!e.alive || e.id !== n.id) {
        // whoever it was meant for has gone: it goes to whoever is nearest
        e = g.enemies.nearest(n.x, n.z, 8);
        if (!e) return true;
        n.e = e;
        n.id = e.id;
      }
      const dx = e.x - n.x;
      const dy = e.y + e.h * 0.6 - n.y;
      const dz = e.z - n.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const step = WORM_SPEED * g.stats.projSpeed * dt;
      if (d > step + e.r) {
        n.x += (dx / d) * step;
        n.y += (dy / d) * step;
        n.z += (dz / d) * step;
        return n.t > 3;
      }
      const { x, y, z } = e;
      g.hitEnemy(e, dmgOf(w, g), w, 0, 0, 0);
      const songs = this.list(w, g);
      const s = { age: 0, beats: Math.max(1, Math.round(w.s.beats * g.stats.duration)), list: [], ids: new Set(), hue: n.hue };
      // if the note itself killed it, the tune starts in whoever was standing next to it
      const to = e.alive ? e : this.next(g, s, this.heads(songs), x, y, z, this.pass(w, g));
      if (to) {
        this.stick(g, s, to, null);
        songs.push(s);
        if (songs.length > WORM_SONGS) songs.shift();
      }
      g.fx.burst(x, y + e.h * 0.7, z, WORM_HUES[n.hue % WORM_HUES.length], 5, 3, 0.3, 2, 1.5, 0.18);
      return true;
    },
    /** A beat: every song is a beat older, moves on from the dead, is passed on once a bar, and hurts whoever has it. */
    play(w, g, songs) {
      const heads = this.heads(songs);
      const hurt = new Map();
      const R = this.pass(w, g);
      const dmg = dmgOf(w, g);
      for (let i = songs.length - 1; i >= 0; i--) {
        const s = songs[i];
        s.age++;
        for (let k = s.list.length - 1; k >= 0; k--) {
          const l = s.list[k];
          if (l.e.alive && l.e.id === l.id) {
            l.x = l.e.x;
            l.y = l.e.y;
            l.z = l.e.z;
            continue;
          }
          // its carrier has died: the song moves on (Chart Topper: and the carrier goes off)
          s.list.splice(k, 1);
          if (w.evo) {
            ringOut(g, l.x, l.y, l.z, WORM_BURST * Math.sqrt(sizeOf(w, g)), dmg * WORM_BURST_DMG, w, 3, WORM_HUES[s.hue % WORM_HUES.length]);
            g.audio.play('note', 0.25, 2);
          }
          const to = this.next(g, s, heads, l.x, l.y, l.z, R);
          if (to) this.hop(g, s, l, to, heads);
        }
        if (!s.list.length || s.age > s.beats) {
          songs.splice(i, 1);
          continue;
        }
        if (s.age % BEAT.BAR === 0 && s.age < s.beats) {
          // once a bar, everyone who has it passes it on
          const from = s.list.slice();
          for (const l of from) {
            for (let c = 0; c < (w.evo ? 2 : 1) && s.list.length < WORM_CROWD; c++) {
              const to = this.next(g, s, heads, l.x, l.y, l.z, R);
              if (to) this.hop(g, s, l, to, heads);
            }
          }
        }
        for (const l of s.list) hurt.set(l.e, (hurt.get(l.e) || 0) + dmg);
      }
      for (const [e, d] of hurt) g.hitEnemy(e, d, w, 0, 0, 0);
    },
    /** Song `s` goes from carrier `l` (or where it fell) into enemy `to`: a few notes in the air between them. */
    hop(g, s, l, to, heads) {
      this.stick(g, s, to, heads);
      const color = WORM_HUES[s.hue % WORM_HUES.length];
      for (let i = 1; i <= 3; i++) {
        const k = i / 4;
        g.fx.puff(l.x + (to.x - l.x) * k, l.y + 1.4 + Math.sin(k * Math.PI) * 0.8, l.z + (to.z - l.z) * k, color, 0, 0.6, 0, 0.3, 0, 0.2);
      }
    },
    draw(w, g, batch) {
      if (!w.songs || w.world !== g.world) return;
      for (const n of w.notes) if (n.t >= 0) batch.add('note', n.x, n.y, n.z, 1.1, 1.1, 1.1, 0, n.t * 9, Math.sin(n.t * 14) * 0.3, WORM_HUES[n.hue % WORM_HUES.length]);
      // a note over the head of everyone with a song in it, hopping in time
      const f = bandOf(g).clock % 1;
      const hop = Math.sin(Math.PI * f) * 0.28;
      const seen = new Map();
      for (const s of w.songs) {
        for (const l of s.list) {
          const e = l.e;
          if (!e.alive || e.id !== l.id) continue;
          const k = seen.get(e) || 0;
          seen.set(e, k + 1);
          const a = k * 2.1 + g.time * 1.5;
          const grow = Math.min(1, (g.time - l.born) / 0.15);
          const sc = (w.evo ? 0.95 : 0.8) * grow;
          batch.add('note', e.x + Math.cos(a) * 0.28 * k, e.y + e.h + 0.45 + hop + k * 0.12, e.z + Math.sin(a) * 0.28 * k, sc, sc, sc, 0, g.time * 2 + k, 0, WORM_HUES[s.hue % WORM_HUES.length]);
        }
      }
    },
  },

  // ================================================================== loadout weapons
  // Each of these is what one hero starts with in its other loadout (data.js: LOADOUTS). None is
  // dealt at a level-up, and each evolves with the same tome as its hero's own weapon.

  // ------------------------------------------------------------------ Live Wire
  // Zip's. The ground he covers charges him up: at a cooldown of 1 s he has to cover WIRE_RUN
  // metres (attack speed shortens it, so Overclock does too), and then the charge jumps to the
  // nearest enemy as an arc of lightning and on from it. Standing still he charges slowly
  // (WIRE_IDLE, as if walking). Full and with nothing in reach, he holds it until something comes.
  {
    id: 'livewire',
    name: 'Live Wire',
    icon: '⌁',
    desc: 'Running charges you up. Every few metres the charge jumps to the nearest enemy as an arc of lightning, and on to two more. The faster you go, the more often it fires. Extra projectiles add arcs to each discharge.',
    base: { damage: 9, cooldown: 0.6, count: 1, size: 1, knock: 0, bounces: 2 },
    ups: [U.dmg(2), U.cd(), U.size(0.12), U.count(0.4), { stat: 'bounces', add: 1, label: 'Chains', int: true, w: 0.7 }],
    update(w, g, dt) {
      const p = g.pc.pos;
      if (w.world !== g.world || w.lx === undefined) {
        w.world = g.world;
        w.lx = p.x;
        w.ly = p.y;
        w.lz = p.z;
        w.charge = 0;
      }
      // a teleport or a respawn is not a run
      const moved = Math.min(3, Math.hypot(p.x - w.lx, p.y - w.ly, p.z - w.lz));
      w.lx = p.x;
      w.ly = p.y;
      w.lz = p.z;
      const need = cdOf(w, g) * WIRE_RUN;
      w.charge = Math.min(need, w.charge + moved + WIRE_IDLE * dt);
      // crackling off him as the charge builds
      if (Math.random() < dt * 9 * (w.charge / need)) g.fx.puff(p.x + (Math.random() - 0.5) * 0.8, p.y + 0.6 + Math.random(), p.z + (Math.random() - 0.5) * 0.8, w.evo ? 0xfff2a0 : 0x9ff6ff, 0, 1.5, 0, 0.18, 0, 0.12);
      if (w.charge < need) return;
      const prey = targets(g, countOf(w, g), WIRE_REACH * Math.sqrt(sizeOf(w, g)));
      if (!prey[0]) return;
      w.charge = 0;
      const dmg = dmgOf(w, g);
      const color = w.evo ? 0xfff2a0 : 0x9ff6ff;
      const seen = new Set();
      for (let i = 0; i < prey.length; i++) {
        let e = prey[i];
        if (prey.indexOf(e) < i) continue; // fewer enemies than arcs: no second arc at the same one
        g.fx.bolt(p.x, p.y + 1.1, p.z, e.x, e.y + e.h * 0.5, e.z, 0.6, color, 0.3);
        seen.add(e.id);
        let d = dmg;
        g.hitEnemy(e, d, w, 0, 0, 0);
        g.fx.burst(e.x, e.y + e.h * 0.5, e.z, color, 5, 4, 0.2);
        for (let b = 0; b < w.s.bounces; b++) {
          const next = g.enemies.nearest(e.x, e.z, WIRE_HOP, (o) => !seen.has(o.id));
          if (!next) break;
          g.fx.bolt(e.x, e.y + e.h * 0.5, e.z, next.x, next.y + next.h * 0.5, next.z, 0.45, color, 0.22);
          if (!w.evo) d *= WIRE_FADE;
          g.hitEnemy(next, d, w, 0, 0, 0);
          seen.add(next.id);
          e = next;
        }
      }
      // Tesla Stride: every discharge also crackles round him
      if (w.evo) {
        const R = WIRE_NOVA * Math.sqrt(sizeOf(w, g));
        g.enemies.forRadius(p.x, p.z, R, (e) => {
          if (Math.abs(e.y - p.y) < 3) g.hitEnemy(e, dmg * 0.5, w, 0, 0, 0);
        });
        g.fx.ring(p.x, p.y + 0.3, p.z, 0.3, R, 0.22, color);
      }
      g.audio.play('zap', 0.3, 1.25);
    },
  },
  // ------------------------------------------------------------------ Slug Shot
  // Shank's other shell. One heavy slug, fired level through the nearest enemy and on through
  // whatever stands behind it; each enemy it passes through makes it hit SLUG_GAIN times harder, up
  // to SLUG_MAX times what it left the barrel with.
  // Breaching Round: it goes through everything, and bursts at the last enemy it went through (where
  // it stopped, if it went through none).
  {
    id: 'slug',
    name: 'Slug Shot',
    icon: '➸',
    desc: 'Fires a heavy slug straight through the nearest enemy and everything behind it, out to long range. Each enemy it passes through makes it hit 15% harder, up to three times as hard. Extra projectiles fire another slug at the next enemy.',
    base: { damage: 34, cooldown: 1.2, count: 1, size: 1, knock: 6, pierce: 5 },
    ups: [U.dmg(7.5), U.cd(), U.count(0.35), { stat: 'pierce', add: 2, label: 'Pierce', int: true, w: 0.8 }, U.knock(1.5)],
    update(w, g, dt) {
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          const e = w.tg[w.qi++ % w.tg.length];
          w.queue--;
          w.qt = 0.16;
          if (e && e.alive) this.fire(w, g, e);
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      w.tg = targets(g, n, SLUG_REACH);
      if (!w.tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      w.queue = n;
      w.qi = 0;
      w.qt = 0;
    },
    fire(w, g, e) {
      const p = g.pc.pos;
      // level, at the height of the enemy's middle, so it carries on through the line behind it
      // instead of diving into the ground; up or down at one well above or below him
      const mid = e.y + e.h * 0.5;
      const sy = Math.abs(mid - (p.y + 1.15)) < 1.2 ? mid : p.y + 1.15;
      const dx = e.x - p.x;
      const dy = mid - sy;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = SLUG_SPEED * g.stats.projSpeed;
      const evo = !!w.evo;
      const sx = p.x + (dx / d) * 0.7;
      const sz = p.z + (dz / d) * 0.7;
      const dmg = dmgOf(w, g);
      const slug = g.proj.spawn({
        kind: 'bullet',
        x: sx,
        y: sy,
        z: sz,
        vx: (dx / d) * sp,
        vy: (dy / d) * sp,
        vz: (dz / d) * sp,
        r: 0.55,
        damage: dmg,
        weapon: w,
        pierce: evo ? Infinity : w.s.pierce,
        knock: w.s.knock,
        life: (SLUG_REACH * 1.25) / sp,
        scale: evo ? 2.6 : 2.1,
        color: evo ? 0xffb070 : 0xffe2a8,
        onHit: (pr, o) => {
          pr.damage = Math.min(pr.damage * SLUG_GAIN, dmg * SLUG_MAX);
          pr.past = { x: o.x, y: o.y + o.h * 0.5, z: o.z };
        },
        onExpire: evo ? (pr) => this.breach(w, g, pr.past || pr, pr.damage) : null,
      });
      slug.past = null; // projectiles are pooled: this one may have been a slug before
      // the tracer down the line it takes, and the muzzle
      const len = Math.min(SLUG_REACH, d + 6);
      g.fx.bolt(sx, sy, sz, sx + (dx / d) * len, sy + (dy / d) * len, sz + (dz / d) * len, 0, evo ? 0xff9a5a : 0xffd890, 0.12);
      for (let i = 0; i < 6; i++) g.fx.puff(sx, sy, sz, i % 2 ? 0xffb060 : 0xfff0c0, (dx / d) * (6 + i * 2) + (Math.random() - 0.5) * 3, Math.random() * 2, (dz / d) * (6 + i * 2) + (Math.random() - 0.5) * 3, 0.15, 0, 0.35);
      g.audio.play('shot', 0.45, 0.6);
      g.audio.play('boom', 0.15, 2);
    },
    /** Breaching Round: the slug bursts at `at` ({ x, y, z }), at 60% of `dmg`, what it hit last for. */
    breach(w, g, at, dmg) {
      const R = SLUG_BURST * sizeOf(w, g);
      g.enemies.forRadius(at.x, at.z, R, (e, d) => {
        if (Math.abs(e.y + e.h * 0.5 - at.y) > R + 1) return;
        const k = d > 0.01 ? 1 / d : 0;
        g.hitEnemy(e, dmg * 0.6, w, (e.x - at.x) * k, (e.z - at.z) * k, w.s.knock);
      });
      g.fx.ring(at.x, at.y, at.z, 0.3, R, 0.25, 0xff9a5a, 'zthick');
      g.fx.burst(at.x, at.y, at.z, 0xffc070, 12, 6, 0.35);
      g.audio.play('boom', 0.3, 1.3);
    },
  },
  // ------------------------------------------------------------------ Shadow Soldiers
  // Jinwoo's other blades are not his own. A soldier of shadow rises out of the ground behind each
  // of the nearest enemies (on its far side from the hero, so it is seen face on), cuts it once and
  // sinks away again. A soldier whose cut is a critical hit is cast again: a fresh one rises at
  // whatever is closest to what was cut (the same enemy, if nothing else is near), and cuts with
  // SOLDIER_KEEP of the crit chance the last cut had. So a crit can be cast again and crit again,
  // and on a lucky run the chain goes on, each link less likely than the one before.
  // A critical cut is seen and heard: the soldier's blade flashes white with a glint on it, the
  // slash is a bright cross, and the edge rings, a step higher for each link of the chain.
  // The Slashes upgrade (`w.s.slashes`) has every soldier cut more than once before it sinks away,
  // SOLDIER_RECUT apart, down and back up in turn. Each of those cuts that crits casts a fresh
  // soldier, so more slashes start more chains, and the soldiers cast again slash as often.
  // Each soldier is kept on the weapon (`w.troop`, one list per stage) as
  //   { e, tid, x, y, z, ox, oz, yaw, t, struck, lunge, flash, chance, gen, n, cuts }
  // `e` is what it is cutting (`tid` its id: enemy records are reused), `ox`/`oz` where it stands
  // from it, `t` its age in seconds (below 0 it has not risen yet), `flash` how lit its blade
  // still is from a critical cut (1 falling to 0), `chance` the crit chance it cuts with (null:
  // the hero's own), `gen` how many soldiers came before it in its chain, `n` how many cuts it
  // makes and `cuts` how many it has made.
  // Shadow Legion: heavier cuts, and each one sweeps through everything close round what is cut.
  {
    id: 'soldiers',
    name: 'Shadow Soldiers',
    icon: '♟',
    desc: 'A soldier of shadow rises behind each of the nearest enemies in mid range, cuts it and vanishes. One whose cut is a critical hit flashes its blade and is cast again at whatever is closest, with three quarters of the crit chance, so a lucky run of crits can chain on and on. Extra projectiles call more soldiers; extra slashes have each one cut again before it goes, and every cut that crits casts another.',
    base: { damage: 5, cooldown: 0.85, count: 2, size: 1, knock: 1, slashes: 1 },
    ups: [U.dmg(1.15), U.cd(0.93), U.count(0.45), U.size(0.12), { stat: 'slashes', add: 1, label: 'Slashes', int: true, w: 0.3 }],
    reach: (w, g) => SOLDIER_REACH * Math.sqrt(sizeOf(w, g)),
    /** The soldiers standing on this stage. A new stage starts with none. */
    squad(w, g) {
      if (w.world !== g.world || !w.troop) {
        w.world = g.world;
        w.troop = [];
      }
      return w.troop;
    },
    update(w, g, dt) {
      const sq = this.squad(w, g);
      // a soldier cast again is added to the end of the list, so it first moves next frame
      for (let i = sq.length - 1; i >= 0; i--) if (this.step(sq[i], w, g, dt)) sq.splice(i, 1);
      if (sq.length > SOLDIER_MAX) sq.splice(0, sq.length - SOLDIER_MAX);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, this.reach(w, g));
      if (!prey[0]) {
        w.t = 0.12;
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      // nearest first, each a moment after the one before; once there are more soldiers than
      // enemies, the rest stand round the enemy a third of a turn from the last
      for (let i = 0; i < n; i++) {
        const again = prey.slice(0, i).filter((e) => e === prey[i]).length;
        this.call(w, g, prey[i], p.x, p.z, null, 0, -i * 0.06, again * 2.1);
      }
    },
    /**
     * A soldier for enemy `e`, standing on its far side from (fx, fz) (`turn` radians round from
     * there), that cuts with crit chance `chance` (null: the hero's own) as many times as the
     * weapon has slashes; `gen` soldiers came before it, and `t0` below 0 holds it back.
     */
    call(w, g, e, fx, fz, chance, gen, t0 = 0, turn = 0) {
      const a = (Math.abs(e.x - fx) + Math.abs(e.z - fz) > 0.01 ? Math.atan2(e.z - fz, e.x - fx) : Math.random() * TAU) + turn + (Math.random() - 0.5) * 1.2;
      const ox = Math.cos(a) * (e.r + SOLDIER_GAP);
      const oz = Math.sin(a) * (e.r + SOLDIER_GAP);
      const x = e.x + ox;
      const z = e.z + oz;
      const n = Math.max(1, Math.round(w.s.slashes || 1));
      this.squad(w, g).push({ e, tid: e.id, x, y: g.world.surfaceAt(x, z, e.y + 1.5), z, ox, oz, yaw: Math.atan2(ox, oz), t: t0, struck: false, lunge: 0, flash: 0, chance, gen, n, cuts: 0 });
    },
    /** When soldier `s` makes its last cut, in seconds of its age; it sinks away SOLDIER_FADE after. */
    lastCut: (s) => SOLDIER_RISE + (s.n - 1) * SOLDIER_RECUT,
    /** One soldier's frame. Returns true once it has gone. */
    step(s, w, g, dt) {
      const was = s.t;
      s.t += dt;
      if (s.t < 0) return false; // not risen yet
      s.lunge = Math.max(0, s.lunge - dt * 5);
      s.flash = Math.max(0, s.flash - dt * SOLDIER_FLASH);
      const e = s.e;
      const live = e.alive && e.id === s.tid;
      if (s.cuts < s.n) {
        // until its last cut it keeps to its place beside what it is cutting
        if (live) {
          s.x = e.x + s.ox;
          s.z = e.z + s.oz;
          s.y = g.world.surfaceAt(s.x, s.z, e.y + 1.5);
        }
        if (was <= 0) {
          g.fx.ring(s.x, s.y + 0.2, s.z, 0.3, 1.3, 0.3, 0x9a5cff, 'zthick');
          g.fx.burst(s.x, s.y + 0.3, s.z, 0x7a4cff, 8, 2.5, 0.45, -5, 1.5);
        }
        if (s.t < SOLDIER_RISE + s.cuts * SOLDIER_RECUT) return false;
        s.struck = true;
        s.lunge = 1;
        // what it rose for, or if that died meanwhile whatever is closest to it, which it then
        // keeps beside (from where it stands) for any cuts still to come
        const o = live ? e : g.enemies.nearest(s.x, s.z, SOLDIER_GAP + 2);
        if (o && !live) {
          s.e = o;
          s.tid = o.id;
          s.ox = s.x - o.x;
          s.oz = s.z - o.z;
        }
        const crit = o ? this.cut(s, w, g, o) : 0;
        // the slash leans the other way down the chain, and for each cut back up
        const tilt = (s.gen + s.cuts) & 1 ? -0.7 : 0.7;
        s.cuts++;
        if (crit) {
          // a critical cut: the blade flashes, the slash is a white cross, and the edge rings out,
          // a whole tone higher for each soldier before it in the chain (an octave at most)
          s.flash = 1;
          g.fx.slash(s.x, s.y + 1, s.z, s.yaw, 2.3, 0xffffff, tilt);
          g.fx.slash(s.x, s.y + 1, s.z, s.yaw, 2.1, 0xe0ccff, -tilt);
          g.audio.play('edge', 0.5, Math.pow(2, Math.min(12, s.gen * 2) / 12));
        } else g.fx.slash(s.x, s.y + 1, s.z, s.yaw, 1.9, s.gen ? 0xe0ccff : w.evo ? 0xd9b8ff : 0xb48aff, tilt);
        g.audio.play('swing', 0.14, Math.min(2.6, 1.6 + s.gen * 0.15));
        return false;
      }
      if (s.t < this.lastCut(s) + SOLDIER_FADE) return false;
      g.fx.burst(s.x, s.y + 1, s.z, 0x7a4cff, 6, 3, 0.35, -3);
      return true;
    },
    /** Soldier `s` cuts enemy `o`; a crit (any of its cuts) casts it again. Returns how many times the cut crit. */
    cut(s, w, g, o) {
      const dx = o.x - s.x;
      const dz = o.z - s.z;
      const d = Math.hypot(dx, dz) || 1;
      s.yaw = Math.atan2(-dx, -dz);
      const chance = s.chance === null ? g.stats.crit : s.chance;
      const dmg = dmgOf(w, g);
      const crits = g.hitEnemy(o, dmg, w, dx / d, dz / d, w.s.knock, chance);
      if (w.evo) {
        // Shadow Legion: the cut sweeps through everything close round what it struck
        g.enemies.forRadius(o.x, o.z, SOLDIER_CLEAVE * Math.sqrt(sizeOf(w, g)), (e) => {
          if (e === o || Math.abs(e.y - o.y) > 3) return;
          const ex = e.x - s.x;
          const ez = e.z - s.z;
          const k = 1 / (Math.hypot(ex, ez) || 1);
          g.hitEnemy(e, dmg, w, ex * k, ez * k, w.s.knock, chance);
        });
      }
      if (!crits) return 0;
      // cast again: at whatever else is closest, on its far side from what was cut, or failing that
      // at the same enemy again from the other side. The soldier a later cut casts stands a third
      // of a turn round from the one before, as it will most often rise at the same enemy.
      let next = null;
      let best = Infinity;
      g.enemies.forRadius(o.x, o.z, SOLDIER_HOP, (e, de) => {
        if (e !== o && de < best) {
          best = de;
          next = e;
        }
      });
      const turn = s.cuts * 2.1;
      if (next) this.call(w, g, next, o.x, o.z, chance * SOLDIER_KEEP, s.gen + 1, 0, turn);
      else if (o.alive) this.call(w, g, o, s.x, s.z, chance * SOLDIER_KEEP, s.gen + 1, 0, turn);
      g.fx.burst(o.x, o.y + o.h * 0.6, o.z, 0xf0e6ff, 10, 5, 0.25);
      return crits;
    },
    draw(w, g, batch) {
      if (!w.troop || w.world !== g.world) return;
      const sc = w.evo ? 1.12 : 1;
      for (const s of w.troop) {
        if (s.t < 0) continue;
        // it rises out of the ground, holds a moment after its last cut, then sinks back in
        const k = Math.min(1, s.t / SOLDIER_RISE, (this.lastCut(s) + SOLDIER_FADE - s.t) / (SOLDIER_FADE * 0.6));
        if (k <= 0.02) continue;
        const l = Math.sin(s.lunge * Math.PI) * 0.55;
        // its sword is cocked as it rises and starts down just before the cut, which it meets
        // halfway through the swing (0 is cocked, 0.5 the cut, 1 followed through). With another
        // cut to come it follows through and swings back up the same line, meeting the next cut
        // halfway again, so its cuts go down and up in turn. After its last it follows through,
        // quick at first.
        let swing = 0.5 * Math.pow(s.t / SOLDIER_RISE, 3);
        if (s.struck) {
          const down = s.cuts & 1; // the cut it made last went down (the first, the third...)
          if (s.cuts < s.n) {
            const u = clamp((s.t - SOLDIER_RISE) / SOLDIER_RECUT - (s.cuts - 1), 0, 1);
            swing = 0.5 + (down ? 0.5 : -0.5) * Math.sin(u * Math.PI);
          } else swing = down ? 1 - 0.5 * s.lunge * s.lunge : 0.5 * s.lunge * s.lunge;
        }
        drawShade(batch, s.x - Math.sin(s.yaw) * l, s.y, s.z - Math.cos(s.yaw) * l, s.yaw, k, -s.lunge * 0.3, swing, s.flash, sc);
        batch.add('zring', s.x, s.y + 0.14, s.z, 0.85 * k, 1, 0.85 * k, 0, g.time * 1.5, 0, 0x8a5cff);
      }
    },
    /**
     * The title screen, with a hero on show who starts with these (main.js: escortFor): a pool of
     * shadow opens on the ground beside the hero, a soldier climbs up out of it and stands guard
     * there, sword lowered, breathing and giving off wisps of shadow. Sent away (another hero or
     * loadout is picked) it sinks back in. One frame of soldier `s` ({ x, y, z, yaw, t, out }: `t`
     * is seconds since it was called, `out` seconds since it was sent away, or -1 while it stays):
     * moves it on by `dt` and draws it. Returns true once it has gone.
     */
    showcase(g, s, dt, batch) {
      const was = s.t;
      s.t += dt;
      // how far up out of the ground it is (quick at first, settling at the top), and how wide the pool
      const up = clamp((s.t - GUARD_POOL) / GUARD_CLIMB, 0, 1);
      let k = 1 - Math.pow(1 - up, 3);
      let pool = clamp(s.t / GUARD_POOL, 0, 1);
      if (s.out >= 0) {
        if (s.out === 0) g.fx.burst(s.x, s.y + 1, s.z, 0x7a4cff, 10, 2.5, 0.5, -4, 1);
        s.out += dt;
        const f = 1 - s.out / GUARD_SINK;
        if (f <= 0) return true;
        k = Math.min(k, f * (2 - f)); // slowly at first, then quicker as it goes under
        pool = Math.min(pool, f);
      }
      if (was <= 0) {
        // the pool opens with a ring of violet running out across the ground
        g.fx.ring(s.x, s.y + 0.15, s.z, 0.2, 1.6, 0.7, 0x9a5cff, 'zthick');
        g.audio.play('shrine', 0.3, 0.6);
      }
      if (was < GUARD_POOL && s.t >= GUARD_POOL && s.out < 0) {
        // and the soldier breaks out of it
        g.fx.burst(s.x, s.y + 0.3, s.z, 0x7a4cff, 14, 2.5, 0.8, -5, 1.5);
        g.audio.play('roar', 0.2, 1.6);
      }
      // wisps of shadow come off it, thickly while it climbs
      if (k > 0.05 && Math.random() < dt * (up < 1 ? 30 : 4)) {
        g.fx.puff(s.x + (Math.random() - 0.5) * 0.6, s.y + 0.2 + Math.random() * 1.6 * k, s.z + (Math.random() - 0.5) * 0.6, 0x5a2ad0, 0, 0.9, 0, 0.6, 0, 0.3);
      }
      if (pool > 0) {
        batch.add('zsoft', s.x, s.y + 0.1, s.z, 1.1 * pool, 1, 1.1 * pool, 0, 0, 0, 0x140c24);
        batch.add('zring', s.x, s.y + 0.14, s.z, 0.9 * pool, 1, 0.9 * pool, 0, s.t * 0.8, 0, 0x8a5cff);
      }
      // it comes up whole out of the pool, the ground hiding what is still under it, bent forward as it
      // climbs; then it stands at ease, its sword down past its hip (drawShade), leaning in and out a
      // little as it breathes
      if (k > 0.02) drawShade(batch, s.x, s.y - (1 - k) * GUARD_DEEP, s.z, s.yaw, 1, Math.sin(s.t * 1.7) * 0.012 - (1 - k) * 0.35, 1);
      return false;
    },
  },
  // ------------------------------------------------------------------ Shadow Mire
  // Megumi's other shadow. A pool opens under the nearest crowd and for a while thorns of shadow
  // stab up out of it, cutting and slowing whatever stands in it. Each pool is kept on the weapon
  // (`w.mires`, one list per stage) as { x, y, z, r, t, life, tick, thorns: [{ x, y, z, ph, yaw }] }.
  // Abyssal Mire: wider, and what is in it is dragged toward the middle and all but stopped.
  {
    id: 'mire',
    name: 'Shadow Mire',
    icon: '◍',
    desc: 'A pool of shadow opens under the nearest crowd. For 2.5 s thorns of shadow stab up out of it, cutting whatever stands in it and slowing it by 30%. Extra projectiles open another pool at the next enemy.',
    base: { damage: 2.9, cooldown: 3.2, count: 1, size: 1, knock: 0, duration: 2.5 },
    ups: [U.dmg(0.7), U.cd(), U.size(0.12), U.count(0.35), { stat: 'duration', add: 0.6, label: 'Pool time' }],
    reach: (w, g) => MIRE_REACH * Math.sqrt(sizeOf(w, g)),
    /** The pools open on this stage. A new stage starts with none. */
    pools(w, g) {
      if (w.world !== g.world || !w.mires) {
        w.world = g.world;
        w.mires = [];
      }
      return w.mires;
    },
    update(w, g, dt) {
      const pools = this.pools(w, g);
      for (let i = pools.length - 1; i >= 0; i--) if (this.step(pools[i], w, g, dt)) pools.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, this.reach(w, g));
      if (!prey[0]) {
        w.t = 0.12;
        return;
      }
      w.t = cdOf(w, g);
      const r = MIRE_R * sizeOf(w, g);
      for (let i = 0; i < n; i++) {
        const e = prey[i];
        // once there are more pools than enemies, the rest open beside the first
        const again = prey.indexOf(e) < i;
        const a = Math.random() * TAU;
        const x = e.x + (again ? Math.cos(a) * r * 1.4 : 0);
        const z = e.z + (again ? Math.sin(a) * r * 1.4 : 0);
        const thorns = [];
        for (let k = 0; k < MIRE_THORNS; k++) {
          const ta = Math.random() * TAU;
          const tr = Math.sqrt(Math.random()) * r * 0.8;
          const tx = x + Math.cos(ta) * tr;
          const tz = z + Math.sin(ta) * tr;
          thorns.push({ x: tx, y: g.world.surfaceAt(tx, tz, e.y + 1), z: tz, ph: Math.random(), yaw: Math.random() * TAU });
        }
        pools.push({ x, z, y: g.world.surfaceAt(x, z, e.y + 1), r, t: 0, life: w.s.duration * g.stats.duration, tick: MIRE_TICK * 0.4, thorns });
      }
      if (pools.length > 12) pools.splice(0, pools.length - 12);
      g.audio.play('frost', 0.18, 0.45);
    },
    /** One pool's frame. Returns true when it has closed. */
    step(pl, w, g, dt) {
      pl.t += dt;
      if (pl.t >= pl.life + MIRE_CLOSE) return true;
      if (pl.t > pl.life) return false; // closing over
      if (w.evo) {
        // Abyssal Mire: what stands in it is dragged toward the middle
        g.enemies.forRadius(pl.x, pl.z, pl.r, (e, d) => {
          if (e.remote || e.boss || d < 0.5 || Math.abs(e.y - pl.y) > 3) return;
          const k = (MIRE_DRAG * 7 * dt) / (d * e.mass);
          e.kx += (pl.x - e.x) * k;
          e.kz += (pl.z - e.z) * k;
        });
      }
      pl.tick -= dt;
      if (pl.tick > 0) return false;
      pl.tick += MIRE_TICK;
      const dmg = dmgOf(w, g);
      const slow = w.evo ? 0.3 : 0.7;
      g.enemies.forRadius(pl.x, pl.z, pl.r, (e) => {
        if (Math.abs(e.y - pl.y) > 3) return;
        g.hitEnemy(e, dmg, w, 0, 0, 0);
        e.slowMul = e.slowT > 0 ? Math.min(e.slowMul, slow) : slow;
        e.slowT = Math.max(e.slowT, MIRE_TICK + 0.15);
      });
      return false;
    },
    draw(w, g, batch) {
      if (!w.mires || w.world !== g.world) return;
      const s = (w.evo ? 1.2 : 1) * Math.sqrt(sizeOf(w, g));
      for (const pl of w.mires) {
        // it spreads open, and at the end draws back in
        const open = Math.min(1, pl.t / 0.2) * (1 - clamp((pl.t - pl.life) / MIRE_CLOSE, 0, 1));
        if (open <= 0.01) continue;
        const r = pl.r * open;
        batch.add('zsoft', pl.x, pl.y + 0.06, pl.z, r, 1, r, 0, 0, 0, 0x04050a);
        batch.add('zring', pl.x, pl.y + 0.08, pl.z, r, 1, r, 0, pl.t * 0.7, 0, w.evo ? 0x9fb4ff : 0x5a6fd8);
        // each thorn stabs up and sinks back, over and over, out of step with the rest
        for (const th of pl.thorns) {
          const c = (pl.t * MIRE_STAB + th.ph) % 1;
          const h = Math.max(0, Math.sin(c * Math.PI)) * open;
          if (h < 0.05) continue;
          batch.add('thorn', th.x, th.y, th.z, s, s * h, s, 0, th.yaw, 0);
        }
      }
    },
  },
  // ------------------------------------------------------------------ Crayon Circle
  // Scrawl's other doodle. A circle of crayon is scribbled round the nearest enemy, a little more
  // than once round as a hand would; when it closes it snaps tight, cutting everything inside and
  // pulling it in. Each circle is kept on the weapon (`w.circles`, one list per stage) as
  //   { x, y, z, r, t, a0, wob: [radius factor per point], ys: [ground height per point], color, cut, star }
  // Magic Circle: bigger, and a star is drawn inside as it closes, which cuts again a moment later.
  {
    id: 'circle',
    name: 'Crayon Circle',
    icon: '◌',
    desc: 'Scribbles a circle of crayon round the nearest enemy. When it closes it snaps tight, cutting everything inside it and pulling it in. Extra projectiles scribble another circle round the next one.',
    base: { damage: 26, cooldown: 1.5, count: 1, size: 1, knock: 3 },
    ups: [U.dmg(5.5), U.cd(), U.size(0.12), U.count(0.4)],
    reach: (w, g) => CIRCLE_REACH * Math.sqrt(sizeOf(w, g)),
    /** The circles on this stage. A new stage starts with none. */
    rings(w, g) {
      if (w.world !== g.world || !w.circles) {
        w.world = g.world;
        w.circles = [];
      }
      return w.circles;
    },
    update(w, g, dt) {
      const rings = this.rings(w, g);
      for (let i = rings.length - 1; i >= 0; i--) if (this.step(rings[i], w, g, dt)) rings.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, this.reach(w, g));
      if (!prey[0]) {
        w.t = 0.12;
        return;
      }
      w.t = cdOf(w, g);
      const r = CIRCLE_R * sizeOf(w, g);
      for (let i = 0; i < n; i++) {
        const e = prey[i];
        const again = prey.indexOf(e) < i;
        const a = Math.random() * TAU;
        const x = e.x + (again ? Math.cos(a) * r * 1.5 : 0);
        const z = e.z + (again ? Math.sin(a) * r * 1.5 : 0);
        const y = g.world.surfaceAt(x, z, e.y + 1);
        const a0 = Math.random() * TAU;
        const wob = [];
        const ys = [];
        for (let k = 0; k <= CIRCLE_SEG; k++) {
          const ang = a0 + (k / CIRCLE_SEG) * CIRCLE_TURN * TAU;
          // a hand-drawn circle: never quite round, and the end overshoots the start a little outside it
          const f = 0.92 + Math.random() * 0.14 + (k / CIRCLE_SEG) * 0.06;
          wob.push(f);
          ys.push(g.world.surfaceAt(x + Math.cos(ang) * r * f, z + Math.sin(ang) * r * f, y + 2) + 0.25);
        }
        rings.push({ x, y, z, r, t: 0, a0, wob, ys, color: CRAYONS[i % CRAYONS.length], cut: false, star: false });
      }
      if (rings.length > 10) rings.splice(0, rings.length - 10);
      g.audio.play('swing', 0.14, 2.6);
    },
    /** One circle's frame. Returns true when it has faded. */
    step(c, w, g, dt) {
      c.t += dt * g.stats.projSpeed;
      if (!c.cut && c.t >= CIRCLE_DRAW) {
        c.cut = true;
        this.snap(w, g, c, dmgOf(w, g));
        g.fx.ring(c.x, c.y + 0.25, c.z, c.r * 0.2, c.r, 0.2, c.color);
        g.audio.play('swing', 0.22, 1.5);
      }
      // Magic Circle: the star drawn inside cuts again a moment after the snap
      if (w.evo && c.cut && !c.star && c.t >= CIRCLE_DRAW + CIRCLE_STAR) {
        c.star = true;
        this.snap(w, g, c, dmgOf(w, g) * 0.6);
        g.fx.burst(c.x, c.y + 0.6, c.z, c.color, 10, 4, 0.3, 4, 1.5, 0.22);
      }
      return c.t >= CIRCLE_DRAW + (w.evo ? CIRCLE_STAR : 0) + CIRCLE_FADE;
    },
    /** The circle snaps tight: everything inside is cut and pulled in toward the middle. */
    snap(w, g, c, dmg) {
      g.enemies.forRadius(c.x, c.z, c.r, (e, d) => {
        if (Math.abs(e.y - c.y) > 3) return;
        const k = d > 0.01 ? 1 / d : 0;
        g.hitEnemy(e, dmg, w, (c.x - e.x) * k, (c.z - e.z) * k, w.s.knock);
        g.fx.burst(e.x, e.y + e.h * 0.5, e.z, c.color, 4, 3, 0.25, 6, 1, 0.22);
      });
    },
    draw(w, g, batch) {
      if (!w.circles || w.world !== g.world) return;
      const thick = (w.evo ? 0.2 : 0.15) * Math.sqrt(sizeOf(w, g));
      for (const c of w.circles) {
        // drawn round, then snapped to a third of its size; the line thins away as it fades
        const drawn = clamp(c.t / CIRCLE_DRAW, 0, 1);
        const after = Math.max(0, c.t - CIRCLE_DRAW);
        const shrink = c.cut ? 1 - 0.65 * clamp(after / 0.1, 0, 1) : 1;
        const fade = clamp(1 - Math.max(0, after - (w.evo ? CIRCLE_STAR : 0)) / CIRCLE_FADE, 0, 1);
        const th = thick * clamp(fade * 1.6, 0, 1);
        if (th < 0.005) continue;
        const pts = Math.ceil(drawn * CIRCLE_SEG);
        const at = (k) => {
          const ang = c.a0 + (k / CIRCLE_SEG) * CIRCLE_TURN * TAU;
          const rr = c.r * c.wob[k] * shrink;
          _pt.x = c.x + Math.cos(ang) * rr;
          _pt.y = c.y + 0.25 + (c.ys[k] - c.y - 0.25) * shrink;
          _pt.z = c.z + Math.sin(ang) * rr;
          return _pt;
        };
        for (let k = 0; k < pts; k++) {
          const a = at(k);
          const ax = a.x;
          const ay = a.y;
          const az = a.z;
          const b = at(k + 1);
          waxStroke(batch, ax, ay, az, b.x, b.y, b.z, th, c.color);
        }
        // Magic Circle: a five-pointed star, drawn point to point inside the snapped circle
        if (w.evo && c.cut) {
          const k = clamp(after / CIRCLE_STAR, 0, 1) * 5;
          const R = c.r * 0.35;
          for (let i = 0; i < Math.ceil(k); i++) {
            const a1 = c.a0 + (i * 2 * TAU) / 5;
            const a2 = c.a0 + ((i + 1) * 2 * TAU) / 5;
            const f = Math.min(1, k - i);
            const x1 = c.x + Math.cos(a1) * R;
            const z1 = c.z + Math.sin(a1) * R;
            waxStroke(batch, x1, c.y + 0.3, z1, x1 + (c.x + Math.cos(a2) * R - x1) * f, c.y + 0.3, z1 + (c.z + Math.sin(a2) * R - z1) * f, th, c.color);
          }
        }
      }
    },
  },
  // ------------------------------------------------------------------ Whirlpool
  // Kai's other water. A whirlpool opens under the nearest crowd: it drags everything round it in
  // toward the middle and round, churning it, and when it closes it slaps down on what is left in
  // it. The pull is the weapon's knockback (Kai's push is a pull here). Each is kept on the weapon
  // (`w.eddies`, one list per stage) as { x, y, z, r, t, life, tick, closed }.
  // Maelstrom: wider and stronger, and it ends in a geyser that throws everything in it away.
  {
    id: 'whirlpool',
    name: 'Whirlpool',
    icon: '@',
    desc: 'A whirlpool opens under the nearest crowd and drags everything round it into the middle, churning it, then slaps down on what is left in it. Extra projectiles open another whirlpool at the next enemy.',
    base: { damage: 2.9, cooldown: 3, count: 1, size: 1, knock: 4, duration: 2.2 },
    ups: [U.dmg(0.7), U.cd(), U.size(0.12), U.count(0.35), { stat: 'knock', add: 1.2, label: 'Pull' }, { stat: 'duration', add: 0.5, label: 'Spin time' }],
    reach: (w, g) => POOL_REACH * Math.sqrt(sizeOf(w, g)),
    /** The whirlpools on this stage. A new stage starts with none. */
    pools(w, g) {
      if (w.world !== g.world || !w.eddies) {
        w.world = g.world;
        w.eddies = [];
      }
      return w.eddies;
    },
    update(w, g, dt) {
      const pools = this.pools(w, g);
      for (let i = pools.length - 1; i >= 0; i--) if (this.step(pools[i], w, g, dt)) pools.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, this.reach(w, g));
      if (!prey[0]) {
        w.t = 0.12;
        return;
      }
      w.t = cdOf(w, g);
      const r = POOL_R * sizeOf(w, g);
      for (let i = 0; i < n; i++) {
        const e = prey[i];
        const again = prey.indexOf(e) < i;
        const a = Math.random() * TAU;
        const x = e.x + (again ? Math.cos(a) * r * 1.6 : 0);
        const z = e.z + (again ? Math.sin(a) * r * 1.6 : 0);
        pools.push({ x, z, y: g.world.surfaceAt(x, z, e.y + 1), r, t: 0, life: w.s.duration * g.stats.duration, tick: POOL_TICK * 0.5 });
      }
      if (pools.length > 10) pools.splice(0, pools.length - 10);
      g.audio.play('swing', 0.2, 0.45);
      g.audio.play('frost', 0.1, 1.3);
    },
    /** One whirlpool's frame. Returns true when it is gone. */
    step(v, w, g, dt) {
      v.t += dt;
      if (v.t >= v.life + POOL_BREAK) return true;
      if (v.t > v.life) {
        // breaking
        if (!v.closed) this.close(v, w, g);
        v.closed = true;
        return false;
      }
      const dmg = dmgOf(w, g);
      const reach = v.r * POOL_PULL;
      // knockback holds an enemy's drift: fed this much every frame, it settles at w.s.knock m/s
      const pull = w.s.knock * g.stats.knockback * 7 * dt;
      // in toward the middle, and round the way it turns
      g.enemies.forRadius(v.x, v.z, reach, (e, d) => {
        if (e.remote || e.boss || d < 0.35 || Math.abs(e.y - v.y) > 3) return;
        const k = pull / (d * e.mass);
        const ix = (v.x - e.x) * k;
        const iz = (v.z - e.z) * k;
        e.kx += ix + iz * 0.6;
        e.kz += iz - ix * 0.6;
      });
      // spray thrown off its rim
      if (Math.random() < dt * 20) {
        const a = Math.random() * TAU;
        g.fx.puff(v.x + Math.cos(a) * v.r, v.y + 0.3, v.z + Math.sin(a) * v.r, Math.random() < 0.5 ? 0xeafaff : 0x8fdcf5, -Math.sin(a) * 4, 1.6, Math.cos(a) * 4, 0.35, 0, 0.3);
      }
      v.tick -= dt;
      if (v.tick <= 0) {
        v.tick += POOL_TICK;
        g.enemies.forRadius(v.x, v.z, v.r, (e) => {
          if (Math.abs(e.y - v.y) < 3) g.hitEnemy(e, dmg, w, 0, 0, 0);
        });
      }
      return false;
    },
    /** It closes: a slap of water on everything still in it, or, evolved, a geyser that throws it all away. */
    close(v, w, g) {
      const big = !!w.evo;
      const R = v.r * (big ? 1.2 : 1);
      const dmg = dmgOf(w, g);
      g.enemies.forRadius(v.x, v.z, R, (e, d) => {
        if (Math.abs(e.y - v.y) > 3.5) return;
        const k = d > 0.01 ? 1 / d : 0;
        g.hitEnemy(e, dmg * (big ? 4 : 2), w, (e.x - v.x) * k, (e.z - v.z) * k, big ? w.s.knock * 2.4 : 1);
      });
      g.fx.burst(v.x, v.y + 0.5, v.z, 0xdff6ff, big ? 30 : 14, big ? 9 : 5, 0.5, 8, big ? 9 : 3, 0.35);
      g.fx.ring(v.x, v.y + 0.2, v.z, 0.4, R, 0.3, 0xbfefff, 'zthick');
      g.audio.play('swing', 0.3, 0.5);
      if (big) g.audio.play('boom', 0.2, 1.6);
    },
    draw(w, g, batch) {
      if (!w.eddies || w.world !== g.world) return;
      const tint = w.evo ? 0xd6f4ff : 0xffffff;
      for (const v of w.eddies) {
        const open = Math.min(1, v.t / 0.25) * (1 - clamp((v.t - v.life) / POOL_BREAK, 0, 1));
        if (open <= 0.01) continue;
        const r = v.r * open;
        const spin = v.t * POOL_SPIN;
        batch.add('zsoft', v.x, v.y + 0.06, v.z, r, 1, r, 0, 0, 0, 0x0d3a6e);
        batch.add('zring', v.x, v.y + 0.08, v.z, r, 1, r, 0, -spin, 0, 0x9fe4ff);
        batch.add('zring', v.x, v.y + 0.09, v.z, r * 0.55, 1, r * 0.55, 0, -spin * 1.6, 0, 0x6fc8f0);
        // curls of water chasing each other round the rim
        for (let j = 0; j < 3; j++) {
          const a = spin + (j * TAU) / 3;
          const x = v.x + Math.cos(a) * r * 0.72;
          const z = v.z + Math.sin(a) * r * 0.72;
          batch.add('wave', x, v.y, z, r * 0.42, 0.55 * open, 0.55 * open, 0, Math.atan2(-Math.sin(a), Math.cos(a)), 0, tint);
        }
      }
    },
  },
  // ------------------------------------------------------------------ Twin Crossbows
  // Snik & Tusk's other way round: Snik holds Tusk up over his head, and Tusk shoots a crossbow from
  // each forehoof (playermodel.js holds them where BOWS says). The two take turns (`w.side`: 1 the
  // left, -1 the right), a bolt at the nearest enemy each time. While there is something to shoot
  // Tusk gets into a rhythm (`w.rhythm`, 0..1, BOW_RAMP bolts to the top) and shoots up to BOW_FAST
  // times as fast; with nothing in reach he falls out of it again over BOW_COOL seconds.
  // Hog Wild: heavier bolts, and in full rhythm both crossbows shoot every time.
  {
    id: 'crossbows',
    name: 'Twin Crossbows',
    icon: '⤖',
    desc: 'Tusk shoots his two crossbows in turn, a bolt at the nearest enemy each time, out to long range. While there is something to shoot he gets into a rhythm: each bolt comes a little sooner than the last, up to twice as fast. Extra projectiles shoot more bolts at a time.',
    base: { damage: 6.5, cooldown: 0.6, count: 1, size: 1, knock: 1.5 },
    ups: [U.dmg(1.3), U.cd(), U.count(0.4), U.size(0.12)],
    reach: (w, g) => BOW_REACH * Math.sqrt(sizeOf(w, g)),
    update(w, g, dt) {
      if (w.idle) w.rhythm = Math.max(0, (w.rhythm || 0) - dt / BOW_COOL);
      if (w.queue > 0) {
        w.qt -= dt;
        while (w.queue > 0 && w.qt <= 0) {
          const e = w.tg[w.qi++];
          w.queue--;
          w.qt += BOW_GAP;
          if (!e || !e.alive) continue;
          if (w.both) {
            this.loose(w, g, e, 1);
            this.loose(w, g, e, -1);
          } else {
            this.loose(w, g, e, w.side || 1);
            w.side = -(w.side || 1);
          }
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const tg = targets(g, n, this.reach(w, g));
      w.idle = !tg[0];
      if (w.idle) {
        w.t = 0.12; // nothing in reach: look again shortly
        return;
      }
      const rhythm = w.rhythm || 0;
      w.t = cdOf(w, g) / (1 + (BOW_FAST - 1) * rhythm);
      w.both = !!w.evo && rhythm >= 1;
      w.rhythm = Math.min(1, rhythm + 1 / BOW_RAMP);
      w.tg = tg;
      w.queue = n;
      w.qi = 0;
      w.qt = 0;
    },
    /** One bolt from the crossbow on `side` (1 Tusk's left, -1 his right) at the middle of enemy `e`. */
    loose(w, g, e, side) {
      const p = g.pc.pos;
      let fx = e.x - p.x;
      let fz = e.z - p.z;
      const f = Math.hypot(fx, fz) || 1;
      fx /= f;
      fz /= f;
      // facing the enemy, Tusk's left is (fz, -fx)
      const sx = p.x + fx * BOWS.ahead + fz * side * BOWS.side;
      const sy = p.y + BOWS.up + tossOf(g);
      const sz = p.z + fz * BOWS.ahead - fx * side * BOWS.side;
      const dx = e.x - sx;
      const dy = e.y + e.h * 0.55 - sy;
      const dz = e.z - sz;
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = BOW_SPEED * g.stats.projSpeed;
      g.proj.spawn({
        kind: 'bolt',
        x: sx,
        y: sy,
        z: sz,
        vx: (dx / d) * sp,
        vy: (dy / d) * sp,
        vz: (dz / d) * sp,
        r: 0.4 * Math.sqrt(sizeOf(w, g)),
        damage: dmgOf(w, g),
        weapon: w,
        knock: w.s.knock,
        life: d / sp + 0.35,
        scale: w.evo ? 1.25 : 1,
        color: w.evo ? 0xffe2b0 : 0xffffff,
      });
      // bolts shot from each crossbow, left and right, so the figure kicks the one that shot (main.js)
      if (!w.fired) w.fired = [0, 0];
      w.fired[side > 0 ? 0 : 1]++;
      g.audio.play('swing', 0.13, 1.9 + Math.random() * 0.3);
    },
  },
  // ------------------------------------------------------------------ Blast Lances
  // Aaron's other gear. The gear on his hips fires a lance; it sticks in whatever it hits and
  // blows up LANCE_FUSE seconds later. Like his blades, the faster he is moving when it leaves,
  // the harder it hits (speedUp, below Twin Blades). Each lance stuck in something waits on the
  // weapon (`w.stuck`, one list per stage) as { e, id, x, y, z, ox, oy, oz, yaw, pitch, t, dmg },
  // `e` being the enemy it is in, or null for the ground.
  // Thunderhead: lances fly through everything in their way, cutting it, and blow up where they
  // land, in a wider blast.
  {
    id: 'lances',
    name: 'Blast Lances',
    icon: '➹',
    desc: 'The gear on your hips fires a lance at the nearest enemy, out to long range. It sticks in whatever it hits and blows up a moment later, hurting everything round it. The faster you are moving, the harder it hits, up to twice as hard at 20 m/s. Extra projectiles fire more lances.',
    base: { damage: 21, cooldown: 1.7, count: 1, size: 1, knock: 6 },
    ups: [U.dmg(4.5), U.cd(), U.size(0.13), U.count(0.4), U.knock(1.5)],
    /** The lances stuck in things on this stage. A new stage starts with none. */
    planted(w, g) {
      if (w.world !== g.world || !w.stuck) {
        w.world = g.world;
        w.stuck = [];
      }
      return w.stuck;
    },
    update(w, g, dt) {
      const stuck = this.planted(w, g);
      for (let i = stuck.length - 1; i >= 0; i--) {
        const s = stuck[i];
        if (s.e) {
          if (s.e.alive && s.e.id === s.id) {
            s.x = s.e.x + s.ox;
            s.y = s.e.y + s.oy;
            s.z = s.e.z + s.oz;
          } else s.e = null; // what it was in is gone: it drops where it was
        }
        s.t -= dt;
        if (s.t <= 0) {
          stuck.splice(i, 1);
          this.blast(w, g, s.x, s.y, s.z, s.dmg);
        }
      }
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          const e = w.tg[w.qi++ % w.tg.length];
          w.queue--;
          w.qt = 0.12;
          if (e && e.alive) this.fire(w, g, e, w.qi & 1 ? 1 : -1);
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      w.tg = targets(g, n, LANCE_REACH);
      if (!w.tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      w.queue = n;
      w.qi = 0;
      w.qt = 0;
    },
    /** A lance from the gear on hip `side` (+1 left, -1 right) at enemy `e`. */
    fire(w, g, e, side) {
      const p = g.pc.pos;
      const fx = e.x - p.x;
      const fz = e.z - p.z;
      const fl = Math.hypot(fx, fz) || 1;
      // from the hip, out to the side the gear is on
      const sx = p.x - (fz / fl) * side * 0.3;
      const sy = p.y + 0.95;
      const sz = p.z + (fx / fl) * side * 0.3;
      const evo = !!w.evo;
      // at the enemy's middle; evolved, at the ground just past it, so it cuts through and lands there
      const tx = e.x + (evo ? (fx / fl) * LANCE_PAST : 0);
      const tz = e.z + (evo ? (fz / fl) * LANCE_PAST : 0);
      const dx = tx - sx;
      const dy = (evo ? g.world.surfaceAt(tx, tz, e.y + 1) : e.y + e.h * 0.5) - sy;
      const dz = tz - sz;
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = LANCE_SPEED * g.stats.projSpeed;
      const dmg = dmgOf(w, g) * (1 + speedUp(g));
      const lance = g.proj.spawn({
        kind: 'lance',
        x: sx,
        y: sy,
        z: sz,
        vx: (dx / d) * sp,
        vy: (dy / d) * sp,
        vz: (dz / d) * sp,
        r: 0.4,
        damage: dmg * (evo ? 0.5 : 0.25),
        weapon: w,
        pierce: evo ? Infinity : 0,
        knock: 1,
        life: (LANCE_REACH * 1.15) / sp,
        scale: evo ? 1.2 : 1,
        color: evo ? 0xbff5ea : 0xffffff,
        // it bites into the first enemy it meets (evolved, it flies on through), or else the ground;
        // one that reaches as far as it goes without meeting either bursts there in the air
        onHit: evo
          ? null
          : (pr, o) => {
              pr.planted = true;
              this.plant(w, g, pr, o, dmg);
            },
        onExpire: (pr) => {
          if (pr.planted) return;
          if (pr.dead) this.plant(w, g, pr, null, dmg);
          else this.blast(w, g, pr.x, pr.y, pr.z, dmg);
        },
      });
      lance.planted = false; // projectiles are pooled: this one may have been a lance before
      g.fx.puff(sx, sy, sz, 0xe8ecf2, -(dx / d) * 2, 0.8, -(dz / d) * 2, 0.4, 0, 0.3);
      g.audio.play('dashjump', 0.18, 1.8);
    },
    /** Lance `pr` sticks in enemy `o`, or in the ground or a wall where it stopped (o null). */
    plant(w, g, pr, o, dmg) {
      const stuck = this.planted(w, g);
      const sp = Math.hypot(pr.vx, pr.vz) || 1;
      const s = { e: o, id: o ? o.id : -1, x: pr.x, y: pr.y, z: pr.z, ox: 0, oy: 0, oz: 0, yaw: Math.atan2(-pr.vx, -pr.vz), pitch: Math.atan2(pr.vy, sp), t: w.evo ? 0.05 : LANCE_FUSE, dmg };
      if (o) {
        // in its side, the way it was flying, at the height it struck
        s.ox = -(pr.vx / sp) * o.r * 0.6;
        s.oz = -(pr.vz / sp) * o.r * 0.6;
        s.oy = clamp(pr.y - o.y, o.h * 0.3, o.h * 0.8);
      } else s.y = Math.max(pr.y, g.world.heightAt(pr.x, pr.z) + 0.15);
      stuck.push(s);
      if (stuck.length > 24) this.blast(w, g, stuck[0].x, stuck[0].y, stuck[0].z, stuck.shift().dmg);
    },
    blast(w, g, x, y, z, dmg) {
      const R = LANCE_BLAST * sizeOf(w, g);
      g.enemies.forRadius(x, z, R, (e, d) => {
        if (Math.abs(e.y + e.h * 0.5 - y) > R + 1) return;
        const k = d > 0.01 ? 1 / d : 0;
        g.hitEnemy(e, dmg, w, (e.x - x) * k, (e.z - z) * k, w.s.knock);
      });
      g.fx.ring(x, y - 0.3, z, R * 0.3, R, 0.3, w.evo ? 0x8ff5e0 : 0xffb050, 'zthick');
      g.fx.burst(x, y, z, w.evo ? 0xbff5ea : 0xffc070, 16, 7, 0.4);
      for (let i = 0; i < 5; i++) g.fx.puff(x, y, z, 0x9aa0aa, (Math.random() - 0.5) * 4, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 4, 0.6, 0, 0.6);
      g.audio.play('boom', 0.35, 1.25);
    },
    draw(w, g, batch) {
      if (!w.stuck || w.world !== g.world) return;
      const s0 = w.evo ? 1.2 : 1;
      for (const s of w.stuck) {
        // the charge in its back blinks faster as it is about to go
        const blink = Math.sin((LANCE_FUSE - s.t) * (12 + (LANCE_FUSE - s.t) * 30)) > 0 ? 0xffd0a0 : 0xffffff;
        batch.add('lance', s.x, s.y, s.z, s0, s0, s0, s.pitch, s.yaw, 0, blink);
      }
    },
  },
  // ------------------------------------------------------------------ Dynamite
  // Dusty's other trick. A lit stick lobbed at the nearest crowd: it skips once where it lands and
  // goes off when its fuse burns down, DYNA_FUSE seconds after it was thrown, in the air or on the
  // ground. A stick that has come to rest waits on the weapon (`w.sticks`, one list per stage) as
  // { x, y, z, yaw, t, dmg, small }.
  // Nitro: every blast scatters four smaller sticks that go off a moment later.
  {
    id: 'dynamite',
    name: 'Dynamite',
    icon: '⚹',
    desc: 'Lights a stick of dynamite and lobs it at the nearest crowd. It skips once where it lands and goes off when the fuse burns down, hurting everything round it. Extra projectiles throw more sticks.',
    base: { damage: 54, cooldown: 2.3, count: 1, size: 1, knock: 8 },
    ups: [U.dmg(11.5), U.cd(), U.size(0.12), U.count(0.4), U.knock(1.5)],
    /** The sticks lying lit on this stage. A new stage starts with none. */
    lying(w, g) {
      if (w.world !== g.world || !w.sticks) {
        w.world = g.world;
        w.sticks = [];
      }
      return w.sticks;
    },
    update(w, g, dt) {
      const sticks = this.lying(w, g);
      for (let i = sticks.length - 1; i >= 0; i--) {
        const s = sticks[i];
        s.t -= dt;
        // the fuse fizzing
        if (Math.random() < dt * 30) g.fx.puff(s.x - Math.sin(s.yaw) * 0.28, s.y + 0.12, s.z - Math.cos(s.yaw) * 0.28, Math.random() < 0.5 ? 0xffe08a : 0xff8a3a, (Math.random() - 0.5) * 2, 1.8, (Math.random() - 0.5) * 2, 0.18, 4, 0.1);
        if (s.t <= 0) {
          sticks.splice(i, 1);
          this.blast(w, g, s.x, s.y, s.z, s.dmg, s.small);
        }
      }
      if (w.queue > 0) {
        w.qt -= dt;
        if (w.qt <= 0) {
          const i = w.qi++;
          const e = w.tg[i % w.tg.length];
          w.queue--;
          w.qt = 0.14;
          // a second stick at an enemy already thrown at goes a little wide of it
          if (e && e.alive) this.toss(w, g, e, i >= w.tg.length || w.tg.indexOf(e) < i);
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      w.tg = targets(g, n, DYNA_REACH * Math.sqrt(sizeOf(w, g)));
      if (!w.tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      w.queue = n;
      w.qi = 0;
      w.qt = 0;
    },
    /** A stick lobbed at enemy `e`; `wide` sends it a little to one side (a second stick at the same one). */
    toss(w, g, e, wide) {
      const p = g.pc.pos;
      // where the enemy will be when the fuse is out, coming at him: not where it is now
      const ex = p.x - e.x;
      const ez = p.z - e.z;
      const el = Math.hypot(ex, ez) || 1;
      const lead = Math.min(el * 0.5, (e.speed || 4) * DYNA_FUSE * 0.7);
      const a = Math.random() * TAU;
      const tx = e.x + (ex / el) * lead + (wide ? Math.cos(a) * 2.5 : 0);
      const tz = e.z + (ez / el) * lead + (wide ? Math.sin(a) * 2.5 : 0);
      const dx = tx - p.x;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const T = clamp(d / 16, 0.5, 0.85) / g.stats.projSpeed;
      const sy = p.y + 1.4;
      const ty = g.world.surfaceAt(tx, tz, e.y + 1);
      const lit = { born: g.time, hopped: false, dmg: dmgOf(w, g) };
      this.fly(w, g, lit, p.x + (dx / d) * 0.5, sy, p.z + (dz / d) * 0.5, dx / T, (ty - sy + 0.5 * DYNA_GRAV * T * T) / T, dz / T);
      g.audio.play('swing', 0.18, 1.1);
    },
    /** One flight of a lit stick: thrown, or skipping on from where it landed. */
    fly(w, g, lit, x, y, z, vx, vy, vz) {
      const left = DYNA_FUSE - (g.time - lit.born);
      g.proj.spawn({
        kind: 'dynamite',
        x,
        y,
        z,
        vx,
        vy,
        vz,
        gravity: DYNA_GRAV,
        r: 0.3,
        damage: 0,
        weapon: w,
        pierce: Infinity,
        life: Math.max(0.02, left),
        spin: lit.hopped ? 8 : 13,
        scale: w.evo ? 1.2 : 1,
        trail: 0xffc060,
        onExpire: (pr) => this.land(w, g, lit, pr),
      });
    },
    /** A flight is over: it skips on, comes to rest, or (the fuse is out) goes off where it is. */
    land(w, g, lit, pr) {
      const left = DYNA_FUSE - (g.time - lit.born);
      if (left <= 0.03) return this.blast(w, g, pr.x, pr.y, pr.z, lit.dmg, false);
      const y = Math.max(pr.y, g.world.surfaceAt(pr.x, pr.z, pr.y + 0.5));
      if (!lit.hopped) {
        lit.hopped = true;
        this.fly(w, g, lit, pr.x, y + 0.1, pr.z, pr.vx * 0.2, 4, pr.vz * 0.2);
        return;
      }
      this.lying(w, g).push({ x: pr.x, y, z: pr.z, yaw: Math.atan2(-pr.vx, -pr.vz), t: left, dmg: lit.dmg, small: false });
    },
    blast(w, g, x, y, z, dmg, small) {
      const R = DYNA_BLAST * sizeOf(w, g) * (small ? 0.55 : 1);
      g.enemies.forRadius(x, z, R, (e, d) => {
        if (Math.abs(e.y + e.h * 0.5 - y) > R + 1.5) return;
        const k = d > 0.01 ? 1 / d : 0;
        g.hitEnemy(e, dmg, w, (e.x - x) * k, (e.z - z) * k, w.s.knock * (small ? 0.5 : 1));
      });
      g.fx.ring(x, y + 0.1, z, R * 0.3, R, 0.32, 0xff8a3c, 'zthick');
      g.fx.burst(x, y + 0.4, z, 0xffb34d, small ? 10 : 24, small ? 6 : 9, 0.45);
      for (let i = 0; i < (small ? 2 : 6); i++) g.fx.puff(x, y + 0.5, z, 0x6a625a, (Math.random() - 0.5) * 5, 2 + Math.random() * 2, (Math.random() - 0.5) * 5, 0.8, 0, small ? 0.5 : 0.8);
      g.audio.play('boom', small ? 0.3 : 0.55, small ? 1.4 : 1);
      if (!small && Math.hypot(g.pc.pos.x - x, g.pc.pos.z - z) < 14) g.camShake(0.12);
      // Nitro: four smaller sticks scattered round the blast, each a beat apart
      if (w.evo && !small) {
        const sticks = this.lying(w, g);
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * TAU;
          const rr = R * (0.6 + Math.random() * 0.4);
          const bx = x + Math.cos(a) * rr;
          const bz = z + Math.sin(a) * rr;
          sticks.push({ x: bx, y: g.world.surfaceAt(bx, bz, y + 1.5), z: bz, yaw: a, t: 0.3 + i * 0.12, dmg: dmg * 0.5, small: true });
        }
      }
    },
    draw(w, g, batch) {
      if (!w.sticks || w.world !== g.world) return;
      const s0 = w.evo ? 1.2 : 1;
      for (const s of w.sticks) {
        const k = s.small ? s0 * 0.6 : s0;
        batch.add('dynamite', s.x, s.y + 0.09 * k, s.z, k, k, k, 0, s.yaw, 0);
      }
    },
  },
  // ------------------------------------------------------------------ Fire Hoop
  // Coil's other act. A burning hoop rolled along the ground at the nearest enemy goes through it
  // and on through everything in its way, burning each thing it passes once, until it has rolled
  // its length or met a wall, and topples. Each hoop is kept on the weapon (`w.hoops`, one list per
  // stage) as { x, y, z, dx, dz, run, max, r, roll, hit, fire, down }.
  // Ring of Fire: taller hoops that roll half as far again and leave a line of fire behind them.
  {
    id: 'hoop',
    name: 'Fire Hoop',
    icon: '◯',
    desc: 'Rolls a burning hoop along the ground at the nearest enemy. It rolls on through everything in its way for 16 m, burning each enemy it passes. Extra projectiles roll more hoops, fanned out.',
    base: { damage: 17, cooldown: 1.9, count: 1, size: 1, knock: 3 },
    ups: [U.dmg(4), U.cd(), U.size(0.14), U.count(0.4)],
    /** The hoops rolling on this stage. A new stage starts with none. */
    hoops(w, g) {
      if (w.world !== g.world || !w.rolling) {
        w.world = g.world;
        w.rolling = [];
      }
      return w.rolling;
    },
    update(w, g, dt) {
      const list = this.hoops(w, g);
      for (let i = list.length - 1; i >= 0; i--) if (this.roll(list[i], w, g, dt)) list.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      aim(g, HOOP_REACH, _aim);
      if (!_aim.e) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const n = countOf(w, g);
      const r = HOOP_R * Math.sqrt(sizeOf(w, g)) * (w.evo ? 1.25 : 1);
      const base = Math.atan2(_aim.z, _aim.x);
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * HOOP_FAN;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        const x = p.x + dx * 0.8;
        const z = p.z + dz * 0.8;
        list.push({ x, y: g.world.surfaceAt(x, z, p.y + 1), z, dx, dz, run: 0, max: HOOP_LEN * (w.evo ? 1.5 : 1), r, roll: 0, hit: new Set(), fire: 0, down: -1 });
      }
      if (list.length > 16) list.splice(0, list.length - 16);
      g.audio.play('swing', 0.3, 0.8);
    },
    /** One hoop's frame. Returns true when it has toppled and gone. */
    roll(h, w, g, dt) {
      if (h.down >= 0) {
        // toppling over at the end of its run
        h.down += dt;
        return h.down >= HOOP_TOPPLE;
      }
      const step = HOOP_SPEED * g.stats.projSpeed * dt;
      const nx = h.x + h.dx * step;
      const nz = h.z + h.dz * step;
      const ny = g.world.surfaceAt(nx, nz, h.y + 0.8);
      // a wall, or a step too tall to roll up, stops it
      if (g.world.pointInBox(nx, ny + h.r, nz) || ny > h.y + 0.8) {
        h.down = 0;
        return false;
      }
      h.x = nx;
      h.y = ny;
      h.z = nz;
      h.run += step;
      h.roll += step / h.r;
      const dmg = dmgOf(w, g);
      g.enemies.forRadius(h.x, h.z, h.r * 0.7, (e) => {
        if (h.hit.has(e.id) || e.y > h.y + h.r * 2 || e.y + e.h < h.y) return;
        h.hit.add(e.id);
        g.hitEnemy(e, dmg, w, h.dx, h.dz, w.s.knock);
        g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0xffa03a, 5, 4, 0.3, 4, 1.5, 0.2);
      });
      // Ring of Fire: a line of fire on the ground behind it
      if (w.evo) {
        h.fire -= step;
        if (h.fire <= 0) {
          h.fire = HOOP_FIRE_STEP;
          g.zones.spawn({ type: 'flame', x: h.x, y: h.y, z: h.z, r: 1.1 * Math.sqrt(sizeOf(w, g)), life: HOOP_FIRE_LIFE * g.stats.duration, damage: dmg * 0.22, weapon: w, tick: 0.35 });
        }
      }
      if (Math.random() < dt * 30) {
        const a = Math.random() * TAU;
        g.fx.puff(h.x + h.dz * Math.cos(a) * 0.1, h.y + h.r + Math.sin(a) * h.r, h.z - h.dx * Math.cos(a) * 0.1, Math.random() < 0.5 ? 0xff7a1f : 0xffc04a, 0, 1.6, 0, 0.35);
      }
      if (h.run >= h.max) h.down = 0;
      return false;
    },
    draw(w, g, batch) {
      if (!w.rolling || w.world !== g.world) return;
      for (const h of w.rolling) {
        // it rolls on its rim; at the end it tips over onto its side and is gone. The model's axle
        // is its z: spun about that, tipped over about the way it rolls (its x), then turned to face it
        const k = h.down >= 0 ? Math.min(1, h.down / HOOP_TOPPLE) : 0;
        const fall = k * k * (Math.PI / 2);
        const s = h.r * (1 - k * 0.4);
        batch.add('hoop', h.x, h.y + s * Math.cos(fall), h.z, s, s, s, fall, Math.atan2(-h.dz, h.dx), -h.roll, w.evo ? 0xffe0a0 : 0xffffff);
      }
    },
  },
  // ------------------------------------------------------------------ Spotlight
  // Hush's other act. A pool of stage light falls on the nearest crowd (on Natter while he is out
  // heckling: natter.js) and follows it, burning everything that stands in it. Each light is kept
  // on the weapon (`w.lights`, one list per stage) as { x, y, z, r, t, life, tick, target, tid, look }.
  // Limelight: a wider light that follows faster, and every enemy that dies in it mends her.
  {
    id: 'spotlight',
    name: 'Spotlight',
    icon: '✦',
    desc: 'A spotlight falls on the nearest crowd for 3 s and follows it, burning everything in its light. While Natter is out it falls on him. Extra projectiles bring on more lights.',
    base: { damage: 3.6, cooldown: 3.4, count: 1, size: 1, knock: 0, duration: 3 },
    ups: [U.dmg(0.9), U.cd(), U.size(0.12), U.count(0.35), { stat: 'duration', add: 0.6, label: 'Light time' }],
    /** The lights up on this stage. A new stage starts with none. */
    lights(w, g) {
      if (w.world !== g.world || !w.lit) {
        w.world = g.world;
        w.lit = [];
      }
      return w.lit;
    },
    update(w, g, dt) {
      const list = this.lights(w, g);
      for (let i = list.length - 1; i >= 0; i--) if (this.step(list[i], w, g, dt)) list.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const prey = targets(g, n, LIGHT_REACH);
      if (!prey[0]) {
        w.t = 0.12;
        return;
      }
      w.t = cdOf(w, g);
      const r = LIGHT_R * Math.sqrt(sizeOf(w, g)) * (w.evo ? 1.2 : 1);
      // the first falls on Natter while he is out: the crowd he has drawn is the one to light up
      const n0 = g.decoy;
      for (let i = 0; i < n; i++) {
        const e = prey[i];
        const x = i === 0 && n0 ? n0.x : e.x;
        const z = i === 0 && n0 ? n0.z : e.z;
        list.push({ x, y: g.world.surfaceAt(x, z, (i === 0 && n0 ? n0.y : e.y) + 1), z, r, t: 0, life: w.s.duration * g.stats.duration, tick: LIGHT_TICK * 0.5, target: i === 0 && n0 ? null : e, tid: e.id, look: 0, natter: i === 0 && !!n0 });
      }
      if (list.length > 8) list.splice(0, list.length - 8);
      g.audio.play('shrine', 0.16, 1.6);
    },
    /** One light's frame. Returns true when it has gone out. */
    step(l, w, g, dt) {
      l.t += dt;
      if (l.t >= l.life + LIGHT_FADE) return true;
      if (l.t > l.life) return false; // going out
      // follow Natter while he is out, or its enemy, or whatever is nearest when that one is gone
      let tx = l.x;
      let tz = l.z;
      const n = l.natter ? g.decoy : null;
      if (n) {
        tx = n.x;
        tz = n.z;
      } else {
        l.look -= dt;
        let e = l.target;
        if (!e || !e.alive || e.id !== l.tid || l.look <= 0) {
          e = g.enemies.nearestPriority(l.x, l.z, LIGHT_REACH * 0.6);
          l.target = e;
          l.tid = e ? e.id : 0;
          l.look = 0.5;
        }
        if (e) {
          tx = e.x;
          tz = e.z;
        }
      }
      const dx = tx - l.x;
      const dz = tz - l.z;
      const d = Math.hypot(dx, dz);
      const sp = (w.evo ? LIGHT_FOLLOW_EVO : LIGHT_FOLLOW) * dt;
      if (d > 0.05) {
        const k = Math.min(1, sp / d);
        l.x += dx * k;
        l.z += dz * k;
      }
      l.y += (g.world.surfaceAt(l.x, l.z, l.y + 2) - l.y) * Math.min(1, dt * 10);
      l.tick -= dt;
      if (l.tick > 0) return false;
      l.tick += LIGHT_TICK;
      const dmg = dmgOf(w, g);
      g.enemies.forRadius(l.x, l.z, l.r, (e) => {
        if (Math.abs(e.y - l.y) > 3) return;
        g.hitEnemy(e, dmg, w, 0, 0, 0);
        // Limelight: what dies in it mends her
        if (w.evo && !e.alive) g.heal(1);
      });
      return false;
    },
    draw(w, g, batch) {
      if (!w.lit || w.world !== g.world) return;
      const col = w.evo ? LIGHT_COL_EVO : LIGHT_COL;
      for (const l of w.lit) {
        // it snaps on, and dims away at the end
        const on = Math.min(1, l.t / 0.15) * (1 - clamp((l.t - l.life) / LIGHT_FADE, 0, 1));
        if (on <= 0.01) continue;
        const r = l.r;
        const shaft = LIGHT_SHAFT * on;
        batch.add('zsoft', l.x, l.y + 0.06, l.z, r * on, 1, r * on, 0, 0, 0, col.pool);
        batch.add('zring', l.x, l.y + 0.08, l.z, r, 1, r, 0, l.t * 0.5, 0, col.rim);
        batch.add('beam', l.x, l.y, l.z, shaft, LIGHT_TALL, shaft, 0, 0, 0, col.beam);
      }
    },
  },
  // ------------------------------------------------------------------ Dressmaker's Pins
  // Bobbin's other act. Quick volleys of pins at the nearest enemy, each sticking in it. The sixth
  // stuck in the same one pulls them all out at once, which hurts it badly and whatever is close by
  // less. What is stuck in what is kept on the weapon (`w.stuck`, by enemy id, one map per stage) as
  // { e, id, n, until }.
  // Voodoo Doll: the pins that come out fly on into the enemies round it.
  {
    id: 'pins',
    name: 'Dressmaker’s Pins',
    icon: '⌖',
    desc: 'Throws three pins at the nearest enemy, and they stay in. The sixth pin in an enemy pulls them all out at once: five times the damage to it, and twice to everything close round it. Extra projectiles add pins to the volley.',
    base: { damage: 8, cooldown: 0.8, count: 3, size: 1, knock: 1 },
    ups: [U.dmg(1.8), U.cd(), U.count(0.45), U.size(0.14)],
    /** What is stuck in what on this stage. A new stage starts with nothing. */
    stuck(w, g) {
      if (w.world !== g.world || !w.pinned) {
        w.world = g.world;
        w.pinned = new Map();
      }
      return w.pinned;
    },
    update(w, g, dt) {
      const pinned = this.stuck(w, g);
      for (const [id, s] of pinned) if (!s.e.alive || s.e.id !== id || g.time > s.until) pinned.delete(id);
      if (w.queue > 0) {
        w.qt -= dt;
        while (w.queue > 0 && w.qt <= 0) {
          w.queue--;
          w.qt += PIN_GAP;
          const e = targets(g, 1, PIN_REACH)[0];
          const p = g.pc.pos;
          if (e) this.toss(w, g, p.x, p.y + 1.2, p.z, e, true);
        }
      }
      w.t -= dt;
      if (w.t > 0) return;
      if (!targets(g, 1, PIN_REACH)[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      w.queue = countOf(w, g);
      w.qt = 0;
    },
    /** A pin from (x, y, z) at enemy `e`. `pops`: it can be the one that pulls them all out. `skip` is the id of an enemy it flies past. */
    toss(w, g, x, y, z, e, pops, skip) {
      const dx = e.x - x;
      const dy = e.y + e.h * 0.55 - y;
      const dz = e.z - z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = PIN_SPEED * g.stats.projSpeed;
      const pr = g.proj.spawn({
        kind: 'pin',
        x,
        y,
        z,
        vx: (dx / d) * sp,
        vy: (dy / d) * sp,
        vz: (dz / d) * sp,
        r: 0.4,
        damage: dmgOf(w, g),
        weapon: w,
        knock: w.s.knock,
        life: 0.8,
        scale: 1.2,
        color: PIN_HEADS[Math.floor(Math.random() * PIN_HEADS.length)],
        onHit: (_, o) => {
          if (!o.alive) return;
          const pinned = this.stuck(w, g);
          const s = pinned.get(o.id) || { e: o, id: o.id, n: 0, until: 0 };
          s.n++;
          s.until = g.time + PIN_HOLD * g.stats.duration;
          pinned.set(o.id, s);
          if (pops && s.n >= PIN_POP) this.pop(w, g, s);
        },
      });
      if (skip !== undefined) pr.hits.push(skip);
      g.audio.play('bow', 0.12, 2);
    },
    /** Every pin in an enemy comes out at once. */
    pop(w, g, s) {
      this.stuck(w, g).delete(s.id);
      const e = s.e;
      const { x, z } = e;
      const y = e.y + e.h * 0.55;
      const R = PIN_BURST * Math.sqrt(sizeOf(w, g));
      const dmg = dmgOf(w, g);
      g.hitEnemy(e, dmg * PIN_POP_DMG, w, 0, 0, 0);
      g.enemies.forRadius(x, z, R, (o, d) => {
        if (o === e || Math.abs(o.y - e.y) > 3) return;
        const k = d > 0.01 ? 1 / d : 0;
        g.hitEnemy(o, dmg * PIN_NEAR_DMG, w, (o.x - x) * k, (o.z - z) * k, w.s.knock * 3);
      });
      g.fx.burst(x, y, z, 0xffd0d6, 14, 7, 0.35, 6, 2, 0.2);
      g.fx.ring(x, y, z, 0.3, R, 0.22, 0xff8a98, 'zthick');
      g.audio.play('swing', 0.4, 1.9);
      if (!w.evo) return;
      const near = [];
      g.enemies.forRadius(x, z, PIN_FLY, (o, d) => o !== e && near.push({ o, d }));
      near.sort((a, b) => a.d - b.d);
      for (let i = 0; i < PIN_POP && near.length; i++) this.toss(w, g, x, y, z, near[i % near.length].o, false, s.id);
    },
    draw(w, g, batch) {
      if (!w.pinned || w.world !== g.world) return;
      for (const s of w.pinned.values()) {
        const e = s.e;
        if (!e.alive || e.id !== s.id) continue;
        for (let i = 0; i < Math.min(s.n, 10); i++) {
          // stuck in all round it, point in
          const a = i * 2.4 + s.id;
          const c = Math.cos(a);
          const n = Math.sin(a);
          batch.add('pin', e.x + c * e.r, e.y + e.h * (0.45 + 0.09 * (i % 5)), e.z + n * e.r, 1.2, 1.2, 1.2, -0.25, Math.atan2(c, n), 0, PIN_HEADS[i % PIN_HEADS.length]);
        }
      }
    },
  },
  // ------------------------------------------------------------------ Cymbals
  // Ruckus's other act. A pair of cymbals is thrown out wide, one either side of the nearest enemy,
  // and they clap together on it: the crash hurts everything round the spot, and on the way in each
  // cymbal cuts whatever it passes through for less. They take CYM_BEATS beats to meet (beat.js), so
  // a pair thrown on the beat crashes on it. The pairs in the air are kept on the weapon (`w.pairs`,
  // one list per stage) as { e, id (the enemy they close on), x0, y0, z0 (where they were thrown
  // from), tx, ty, tz (where they will meet), gy (the ground there), t, T, hit (what each has cut),
  // rings, rt (Grand Finale: how many times the crash has still to ring, and when) }.
  // Grand Finale: the crash rings out twice more, a beat apart, wider each time.
  {
    id: 'cymbals',
    name: 'Cymbals',
    icon: '◎',
    desc: 'Throws a pair of cymbals out wide round the nearest enemy. They clap together on it, and the crash hurts everything close; on the way in each cuts what it passes through for a third as much. Extra projectiles throw more pairs.',
    base: { damage: 22, cooldown: 1.9, count: 1, size: 1, knock: 3 },
    ups: [U.dmg(5), U.cd(), U.size(0.12), U.count(0.4), U.knock(1)],
    /** The pairs in the air on this stage. A new stage starts with none. */
    list(w, g) {
      if (w.world !== g.world || !w.pairs) {
        w.world = g.world;
        w.pairs = [];
      }
      return w.pairs;
    },
    update(w, g, dt) {
      const pairs = this.list(w, g);
      for (let i = pairs.length - 1; i >= 0; i--) if (this.step(pairs[i], w, g, dt)) pairs.splice(i, 1);
      w.t -= dt;
      if (w.t > 0) return;
      const n = countOf(w, g);
      const tg = targets(g, n, CYM_REACH);
      if (!tg[0]) {
        w.t = 0.15;
        return;
      }
      w.t = cdOf(w, g);
      const p = g.pc.pos;
      const T = periodOf(g) * CYM_BEATS;
      for (let i = 0; i < n; i++) {
        const e = tg[i];
        // a second pair at the same enemy sets off a moment after the first
        pairs.push({ e, id: e.id, x0: p.x, y0: p.y + 1.3, z0: p.z, tx: e.x, ty: e.y + e.h * 0.5, tz: e.z, gy: e.y, t: tg.indexOf(e) < i ? -0.1 * i : 0, T, hit: [new Set(), new Set()], done: false, rings: 0, rt: 0 });
      }
      if (pairs.length > 24) pairs.splice(0, pairs.length - 24);
      g.audio.play('swing', 0.3, 1.5);
    },
    /** Where cymbal `side` (1 or -1) of pair `v` is, `u` (0..1) of the way through its flight. */
    at(v, u, side, out) {
      const dx = v.tx - v.x0;
      const dz = v.tz - v.z0;
      const d = Math.hypot(dx, dz) || 1;
      // out ahead quickly and then in from the sides, so they meet face to face
      const f = 1 - (1 - u) * (1 - u);
      const wide = Math.max(CYM_WIDE_MIN, d * CYM_WIDE) * Math.sin(Math.PI * u) * side;
      out.x = v.x0 + dx * f - (dz / d) * wide;
      out.z = v.z0 + dz * f + (dx / d) * wide;
      out.y = v.y0 + (v.ty - v.y0) * f + Math.sin(Math.PI * u) * 0.5;
      out.yaw = Math.atan2(-dx / d, -dz / d);
      return out;
    },
    /** One pair's frame: they fly in, cutting what they pass, and crash. Returns true when it is over. */
    step(v, w, g, dt) {
      const size = sizeOf(w, g);
      if (v.done) {
        // Grand Finale: the crash ringing on
        v.rt -= dt;
        if (v.rt > 0) return false;
        v.rt = periodOf(g);
        const k = CYM_RINGS - v.rings + 1;
        v.rings--;
        ringOut(g, v.tx, v.gy, v.tz, CYM_CRASH * Math.sqrt(size) * (1 + CYM_RING_GROW * k), dmgOf(w, g) * CYM_RING_DMG, w, w.s.knock, CYM_COLOR);
        g.audio.play('crash', 0.3, 1.25);
        return v.rings <= 0;
      }
      v.t += dt;
      if (v.t < 0) return false;
      if (v.e.alive && v.e.id === v.id) {
        // they close on it wherever it goes
        v.tx = v.e.x;
        v.ty = v.e.y + v.e.h * 0.5;
        v.tz = v.e.z;
        v.gy = v.e.y;
      }
      const u = Math.min(1, v.t / v.T);
      const cut = dmgOf(w, g) * CYM_CUT;
      for (let s = 0; s < 2; s++) {
        const c = this.at(v, u, s ? 1 : -1, _cym);
        g.enemies.forRadius(c.x, c.z, CYM_R * size, (e) => {
          if (v.hit[s].has(e.id) || Math.abs(e.y + e.h * 0.5 - c.y) > 2.5) return;
          v.hit[s].add(e.id);
          g.hitEnemy(e, cut, w, 0, 0, 0);
        });
      }
      if (u < 1) return false;
      // they meet
      ringOut(g, v.tx, v.gy, v.tz, CYM_CRASH * Math.sqrt(size), dmgOf(w, g), w, w.s.knock, CYM_COLOR);
      g.fx.burst(v.tx, v.ty, v.tz, 0xfff0b0, 12, 7, 0.35, 5, 2, 0.2);
      g.audio.play('crash', 0.45);
      if (!w.evo) return true;
      v.done = true;
      v.rings = CYM_RINGS;
      v.rt = periodOf(g);
      return false;
    },
    draw(w, g, batch) {
      if (!w.pairs || w.world !== g.world) return;
      const sc = (w.evo ? 1.25 : 1) * Math.sqrt(sizeOf(w, g));
      for (const v of w.pairs) {
        if (v.done || v.t < 0) continue;
        const u = Math.min(1, v.t / v.T);
        for (const side of [1, -1]) {
          const c = this.at(v, u, side, _cym);
          batch.add('cymbal', c.x, c.y, c.z, sc, sc, sc, 0, c.yaw, Math.PI / 2 + Math.sin(v.t * 30) * 0.08, w.evo ? 0xfff0c0 : 0xffffff);
        }
      }
    },
  },
];

// Earworm: how far away a note can be sent (m), how fast it flies (m/s), how far a song is passed on
// (m, at size 1), how many songs one enemy can have in its head, how many enemies one song can be
// in at once, how many songs play at once, the colours of their notes, and Chart Topper: how far the
// ring of a carrier that dies reaches (m, at size 1) and what it does (times a beat of the song)
const WORM_REACH = 22;
const WORM_SPEED = 34;
const WORM_PASS = 5;
const WORM_MAX = 4;
const WORM_CROWD = 16;
const WORM_SONGS = 24;
const WORM_HUES = [0xffd24a, 0xff7ab0, 0x7fe0ff, 0xb6f26a];
const WORM_BURST = 3;
const WORM_BURST_DMG = 3;

// Cymbals: how far they are thrown (m), how many beats they take to meet, how wide they swing (of
// the way to the enemy, and at least so many metres), how close a cymbal cuts (m, at size 1) and for
// how much of the crash's damage, how far the crash reaches (m, at size 1), and Grand Finale: how
// many more times it rings, what each ring does (of the crash) and how much wider each is
const CYM_REACH = 20;
const CYM_BEATS = 2;
const CYM_WIDE = 0.4;
const CYM_WIDE_MIN = 2.2;
const CYM_R = 0.95;
const CYM_CUT = 0.34;
const CYM_CRASH = 2.7;
const CYM_RINGS = 2;
const CYM_RING_DMG = 0.6;
const CYM_RING_GROW = 0.35;
const CYM_COLOR = 0xffe08a;
const _cym = { x: 0, y: 0, z: 0, yaw: 0 };

// Needle & Thread: how far Bobbin throws it (m), how fast it flies (m/s), how long what it sews
// together stays sewn after the last stitch (s, at duration 1), the most of a blow a seam passes on
// however far it is upgraded, and what Red String does to the rest when one dies (times the needle's damage)
const NEEDLE_REACH = 24;
const NEEDLE_SPEED = 48;
const NEEDLE_HOLD = 4;
const NEEDLE_SHARE_MAX = 0.6;
const NEEDLE_SNAP = 0.8;

// Dressmaker's Pins: how far they are thrown (m), how fast (m/s), the time between the pins of a
// volley (s), how long they stay in (s, at duration 1), how many it takes to pull them all out, what
// that does to the enemy they were in and to those round it (times a pin's damage), how far round
// (m, at size 1), how far Voodoo Doll's fly on, and the colours of their heads
const PIN_REACH = 22;
const PIN_SPEED = 55;
const PIN_GAP = 0.05;
const PIN_HOLD = 6;
const PIN_POP = 6;
const PIN_POP_DMG = 5;
const PIN_NEAR_DMG = 2;
const PIN_BURST = 2.4;
const PIN_FLY = 9;
const PIN_HEADS = [0xff5a6e, 0xffd24a, 0x5ad0c8, 0xf4f0e6];

// Riptide: how far a wave rolls (m, at size 1), how fast (m/s), half its width (m, at size 1), and
// how long it takes to crash once it has run its course
const RIP_RANGE = 14;
const RIP_SPEED = 21;
const RIP_HALF = 1.25;
const RIP_BREAK = 0.32;

// Wax Scrawl: how fast a line is scribbled out (m/s), how far apart its zigs are and how far to
// either side they swing (m, at size 1), how close to it an enemy is cut (m, at size 1), and how
// long a finished line takes to fade
const SCRAWL_SPEED = 75;
const SCRAWL_STEP = 0.8;
const SCRAWL_SWING = 0.42;
const SCRAWL_W = 0.6;
const SCRAWL_FADE = 0.35;
// the box of crayons: the first line is always orange, extra lines take the next colours
const CRAYONS = [0xf08a24, 0x2f6ee0, 0xe0463a, 0x3fae4a, 0x9a4fd0];

/**
 * A scribbled line as Wax Scrawl draws it: points (x, y, z flattened) and the distance along it to
 * each, how much of it is drawn so far, and what it has cut. `ball` is the tangle Masterstroke
 * leaves at a line's end, which is drawn but cuts nothing itself.
 */
function scrawlLine(pts, size, color, dx, dz, ball = false) {
  const at = [0];
  for (let i = 3; i < pts.length; i += 3) at.push(at[at.length - 1] + Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2], pts[i + 2] - pts[i - 1]));
  return { pts, at, len: at[at.length - 1], drawn: 0, seg: 0, done: 0, hit: new Set(), size, color, dx, dz, ball, burst: false };
}

// Spit Darts: how far Snik spits (m, at size 1), how fast a dart flies (m/s), the time between the
// darts of a volley (s), how much of the dart's damage its poison does at each tick (venom.js: every
// 0.5 s, so 3 s of poison is six of them), and how far Blightspitter's cloud reaches (m, at size 1)
const DART_REACH = 16;
const DART_SPEED = 50;
const DART_GAP = 0.05;
const DOSE = 0.35;
const PLAGUE_R = 2.6;

// Twin Blades: how far a cut reaches (m, at size 1 and standing still), the speeds between which
// it grows from its own damage to twice that (m/s), and how fast Whirlwind has to be going to spin
const BLADE_REACH = 3.2;
const BLADE_SLOW = 7;
const BLADE_FAST = 20;
const BLADE_SPIN = 12;
/** How far between BLADE_SLOW and BLADE_FAST the hero is going: 0..1. */
const speedUp = (g) => clamp((Math.hypot(g.pc.vel.x, g.pc.vel.y, g.pc.vel.z) - BLADE_SLOW) / (BLADE_FAST - BLADE_SLOW), 0, 1);

// Divine Dogs: seconds a wolf takes to come up out of the shadow, to leap, and to sink after the bite
const WOLF_RISE = 0.12;
const WOLF_LEAP = 0.22;
const WOLF_SINK = 0.24;

// Live Wire: metres to cover for a discharge at a cooldown of 1 s, the metres a second he charges
// standing still, how far the first arc reaches (m, at size 1), how far it hops on from there, what
// each hop keeps of the one before, and how far Tesla Stride's crackle reaches
const WIRE_RUN = 10;
const WIRE_IDLE = 2;
const WIRE_REACH = 12;
const WIRE_HOP = 6.5;
const WIRE_FADE = 0.8;
const WIRE_NOVA = 3.5;

// Slug Shot: how far it reaches (m), how fast a slug flies (m/s), what each enemy passed through
// multiplies its damage by and the most that can come to, and how far Breaching Round's burst
// reaches (m, at size 1)
const SLUG_REACH = 30;
const SLUG_SPEED = 85;
const SLUG_GAIN = 1.15;
const SLUG_MAX = 3;
const SLUG_BURST = 3;

// Shadow Soldiers: how far from the hero a soldier can be called (m, at size 1), how far from an
// enemy's edge it stands (m), how long it takes to rise and cut (s) and to sink away after (s), how
// far a soldier cast again looks for what to rise at (m), what of the crit chance it keeps, how far
// Shadow Legion's cut sweeps round what it strikes (m, at size 1), and the most standing at once
const SOLDIER_REACH = 18;
const SOLDIER_GAP = 0.9;
const SOLDIER_RISE = 0.2;
const SOLDIER_FADE = 0.35;
const SOLDIER_RECUT = 0.2; // seconds between one soldier's cuts, with the Slashes upgrade
const SOLDIER_HOP = 9;
const SOLDIER_KEEP = 0.75;
const SOLDIER_CLEAVE = 2.2;
const SOLDIER_MAX = 40;
const SOLDIER_FLASH = 4; // how fast a critical cut's flash dies away (per second: gone in a quarter of one)
// The soldier that stands beside the hero on the title screen (showcase): how long its pool of
// shadow takes to open, how long it takes to climb out of it, and how long to sink back in (s), and
// how deep it starts (m: a little more than its height, so not even its crest shows)
const GUARD_POOL = 0.3;
const GUARD_CLIMB = 0.9;
const GUARD_SINK = 0.45;
const GUARD_DEEP = 2.3;

// Shadow Mire: how far away it opens (m, at size 1), the pool's radius (m, at size 1), how often it
// cuts (s), how many thorns stab out of it and how many times a second each does, how long it takes
// to close (s), and how fast Abyssal Mire drags what is in it to the middle (m/s, for a mass of 1)
const MIRE_REACH = 15;
const MIRE_R = 3;
const MIRE_TICK = 0.4;
const MIRE_THORNS = 7;
const MIRE_STAB = 1.6;
const MIRE_CLOSE = 0.3;
const MIRE_DRAG = 3.5;

// Crayon Circle: how far away it is drawn (m, at size 1), its radius (m, at size 1), how long it
// takes to draw (s), how many straight strokes make it and how many times round they go, how long
// after the snap Magic Circle's star cuts, and how long the line takes to fade
const CIRCLE_REACH = 14;
const CIRCLE_R = 2.8;
const CIRCLE_DRAW = 0.4;
const CIRCLE_SEG = 18;
const CIRCLE_TURN = 1.12;
const CIRCLE_STAR = 0.25;
const CIRCLE_FADE = 0.35;

// Whirlpool: how far away it opens (m, at size 1), its radius (m, at size 1), how far out past
// that it pulls (times the radius), how often it churns what is in it (s), how fast it turns
// (radians a second), and how long it takes to break when it closes (s)
const POOL_REACH = 16;
const POOL_R = 3.3;
const POOL_PULL = 1.4;
const POOL_TICK = 0.35;
const POOL_SPIN = 4.5;
const POOL_BREAK = 0.3;

// Twin Crossbows: how far Tusk shoots (m, at size 1), how fast a bolt flies (m/s), how many bolts
// in a row bring him into full rhythm, how much faster he shoots in it (2: twice as fast), how long
// he takes to fall out of it with nothing to shoot (s), and the time between the bolts of a shot (s)
const BOW_REACH = 20;
const BOW_SPEED = 62;
const BOW_RAMP = 8;
const BOW_FAST = 2;
const BOW_COOL = 1.2;
const BOW_GAP = 0.06;
// Where Tusk's crossbows are while Snik holds him up, which is where the bolts leave from (m): over
// the ground, out to either side and ahead of the hero's middle (playermodel.js holds them there)
export const BOWS = { up: 1.8, side: 0.63, ahead: 1.55 };
/** How high over Snik's hands Hog Toss has thrown Tusk (abilities.js), or 0. */
export const tossOf = (g) => (g.ability && g.ability.toss) || 0;

// Blast Lances: how far they reach (m), how fast a lance flies (m/s), the seconds between biting
// and blowing up, how far the blast reaches (m, at size 1), and how far past its enemy Thunderhead
// aims a lance to come down (m)
const LANCE_REACH = 28;
const LANCE_SPEED = 60;
const LANCE_FUSE = 0.45;
const LANCE_BLAST = 3;
const LANCE_PAST = 2;

// Dynamite: how far Dusty throws (m, at size 1), how hard a stick falls (m/s²), the seconds from
// the throw to the bang, and how far the blast reaches (m, at size 1)
const DYNA_REACH = 22;
const DYNA_GRAV = 20;
const DYNA_FUSE = 0.95;
const DYNA_BLAST = 3.8;

// Juggling Clubs: how far Coil looks for something to throw at (m), how far from the enemy a club
// came down on it bounces on to the next (m), how hard a club falls (m/s²), and how long one flies
// (s): a base and so much more for every metre it goes
const CLUB_REACH = 24;
const CLUB_HOP = 9;
const CLUB_GRAV = 30;
const CLUB_ARC = 0.32;
const CLUB_ARC_M = 0.028;

// Wisecrack: how far Hush looks for something to fling at (m), how fast a bubble flies (m/s), what
// each letter does as a share of the bubble, how fast and how far the letters fly (m/s, m at size
// 1), and the inks they come in. Her bubbles leave from QUIP_MOUTH over her feet (m); Natter's, on
// her arm, from his mouth, measured off her figure stood still (playermodel.js: NATTER_HOLD): so
// far in front of her, to her left and up from her feet (m)
const QUIP_MOUTH = 1.6;
const QUIP_DUMMY = { ahead: 0.3, left: 0.31, up: 1.55 };
const QUIP_REACH = 26;
const QUIP_SPEED = 30;
const QUIP_LETTER = 0.55;
const QUIP_LETTER_SPEED = 18;
const QUIP_LETTER_REACH = 5;
const QUIP_INK = [0x2a2440, 0xc8293f, 0x2a2440, 0x2f6a4a];

// Fire Hoop: how far Coil looks for something to roll at (m), the hoop's radius (m, at size 1),
// how fast it rolls (m/s) and how far (m), the angle between hoops rolled together (radians), how
// long it takes to topple (s), and with Ring of Fire how often it leaves fire behind (m) and how
// long that burns (s)
const HOOP_REACH = 20;
const HOOP_R = 0.7;
const HOOP_SPEED = 15;
const HOOP_LEN = 16;
const HOOP_FAN = 0.3;
const HOOP_TOPPLE = 0.35;
const HOOP_FIRE_STEP = 1.3;
const HOOP_FIRE_LIFE = 1.8;

// Spotlight: how far Hush looks for a crowd to light up (m), the pool's radius (m, at size 1), how
// often it burns what is in it (s), how fast it follows (m/s; Limelight faster), how long it takes
// to go out (s), and how tall and how wide its beam is drawn (m). The pool shows what burns; the
// beam only hints that the light falls from above, so it stays short and slim however wide the
// pool grows, and a stage full of lights does not wall off the view.
const LIGHT_REACH = 18;
const LIGHT_R = 2.6;
const LIGHT_TICK = 0.35;
const LIGHT_FOLLOW = 5;
const LIGHT_FOLLOW_EVO = 8;
const LIGHT_FADE = 0.3;
const LIGHT_TALL = 9;
const LIGHT_SHAFT = 2.3;
// The light's colours (linear, so they scale brightness directly): warm white, Limelight a deeper
// gold. The pool and beam stay under the bloom, which starts near 1 once their materials have
// brightened them, so many lights at once do not glare. The rim marks the edge of the burn and
// is the one part that blooms a little.
const LIGHT_COL = { pool: { r: 0.62, g: 0.57, b: 0.45 }, rim: { r: 0.6, g: 0.55, b: 0.43 }, beam: { r: 0.45, g: 0.41, b: 0.32 } };
const LIGHT_COL_EVO = { pool: { r: 0.62, g: 0.54, b: 0.27 }, rim: { r: 0.6, g: 0.52, b: 0.26 }, beam: { r: 0.45, g: 0.39, b: 0.19 } };

const _pt = { x: 0, y: 0, z: 0 };
/** One straight stretch of a waxy crayon line from a to b, `th` thick (Crayon Circle). */
function waxStroke(batch, ax, ay, az, bx, by, bz, th, color) {
  const vx = bx - ax;
  const vy = by - ay;
  const vz = bz - az;
  const len = Math.hypot(vx, vy, vz);
  if (len < 1e-3) return;
  batch.add('wax', ax + vx / 2, ay + vy / 2, az + vz / 2, th, th * 0.6, len + th * 0.8, -Math.asin(clamp(vy / len, -1, 1)), Math.atan2(vx, vz), 0, color);
}

export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

// Evolutions. A weapon at EVO_LEVEL whose run also holds the paired tome is offered its evolved
// form at the next level-up. `mul` and `add` change its stats once; what else changes is in each
// weapon's update(), behind `w.evo`. `flag` is set on run.flags for effects outside the weapon.
// No two weapons dealt at level-ups want the same tome. A loadout's weapon (the last thirteen) wants
// the tome of the hero's own weapon: the two are one hero's two ways with the same thing.
export const EVO_LEVEL = 7;
export const EVOLUTIONS = {
  cleaver: { tome: 'force', name: 'Guillotine', desc: 'Every sweep is a full circle, wider and heavier.', mul: { damage: 1.35, size: 1.2 } },
  sixgun: { tome: 'focus', name: 'Deadeye', desc: '+3 ricochets, and each ricochet hits 25% harder than the last.', mul: { damage: 1.2 }, add: { bounces: 3 } },
  ember: { tome: 'reach', name: 'Sunburst', desc: 'Bigger blasts that leave the ground burning.', mul: { damage: 1.2, size: 1.25 } },
  stormrod: { tome: 'pull', name: 'Tempest', desc: '+3 chains that lose no power. Every strike bursts on landing.', mul: { damage: 1.2 }, add: { bounces: 3 } },
  halo: { tome: 'vitality', name: 'Corona', desc: 'A wider ring that also burns for 2% of your max HP and mends you with every kill.', mul: { size: 1.3 } },
  orbit: { tome: 'swift', name: 'Asteroid Belt', desc: 'A second, wider ring of stones turns the other way.', mul: { damage: 1.25 } },
  hatchet: { tome: 'might', name: 'Skipping Axes', desc: 'Axes bounce where they land and fly a second arc.', mul: { damage: 1.3 } },
  afterburn: { tome: 'momentum', name: 'Wildfire', desc: 'Wider, longer flames that burn hotter the faster you were moving when you lit them.', mul: { size: 1.3 }, add: { duration: 1 } },
  frost: { tome: 'linger', name: 'Absolute Zero', desc: 'Freezes enemies in place. Anything chilled takes 25% more damage from every source.', mul: { damage: 1.3, size: 1.15 }, flag: 'shatter' },
  longbow: { tome: 'haste', name: 'Galebow', desc: 'Arrows pierce everything. Every third shot is a five-arrow fan.', mul: { damage: 1.2 } },
  mines: { tome: 'fortune', name: 'Cluster Mines', desc: 'Every blast scatters three bomblets.', mul: { damage: 1.2 } },
  chakram: { tome: 'leech', name: 'Bloodwheel', desc: 'A much larger disc that mends you a little with every cut.', mul: { damage: 1.2, size: 1.4 } },
  shotgun: { tome: 'plating', name: 'Street Sweeper', desc: 'A wider blast that hits as hard at the end of its reach as it does up close.', mul: { damage: 1.15 } },
  daggers: { tome: 'shadow', name: 'Umbral Fangs', desc: 'Wider, heavier cuts, and each one throws a blade of shadow on through everything in its path.', mul: { damage: 1.25, size: 1.15 } },
  dogs: { tome: 'barbs', name: 'Moonless Pack', desc: 'Bigger wolves, and every bite tears into everything packed round the enemy bitten.', mul: { damage: 1.25, size: 1.15 } },
  crayon: { tome: 'insight', name: 'Masterstroke', desc: 'Bolder, heavier lines, and each one ends in a tangle of scribble that cuts everything round it.', mul: { damage: 1.25, size: 1.15 } },
  blowpipe: { tome: 'curse', name: 'Blightspitter', desc: 'Heavier darts and heavier doses, and anything that dies poisoned bursts in a green cloud that poisons everything round it.', mul: { damage: 1.3 } },
  blades: { tome: 'ward', name: 'Whirlwind', desc: 'Heavier, wider cuts, and moving faster than 12 m/s every cut is a full turn that hits everything round you.', mul: { damage: 1.25, size: 1.1 } },
  riptide: { tome: 'vigor', name: 'Rogue Wave', desc: 'A taller, wider wave of ice-cold water that rolls 60% farther and slows everything it hits by half for 2 s.', mul: { damage: 1.2, size: 1.15 } },
  clubs: { tome: 'greed', name: 'Golden Encore', desc: 'Gilded clubs that hit 20% harder and bounce twice more, and an enemy one knocks out drops a coin.', mul: { damage: 1.2 }, add: { bounces: 2 } },
  wisecrack: { tome: 'mending', name: 'Running Gag', desc: 'Three more letters to every bubble, each going on through an enemy, and every enemy a letter kills mends you 1 HP.', mul: { damage: 1.2 }, add: { letters: 3 } },
  earworm: { tome: 'echo', name: 'Chart Topper', desc: 'A catchier tune: everyone who has it passes it on to two at a time, and an enemy that dies with it in its head goes off in a ring of sound.', mul: { damage: 1.25 } },
  needle: { tome: 'throng', name: 'Red String', desc: 'Two more stitches to every needle, and when a sewn enemy dies its thread snaps, cutting everything it was sewn to.', mul: { damage: 1.25 }, add: { bounces: 2 } },
  // the loadout weapons, each with its hero's own weapon's tome
  livewire: { tome: 'momentum', name: 'Tesla Stride', desc: '+2 chains that lose no power as they jump, and every discharge also crackles round you, shocking everything within 3.5 m.', mul: { damage: 1.2 }, add: { bounces: 2 } },
  slug: { tome: 'plating', name: 'Breaching Round', desc: 'The slug goes through everything in its way, and bursts at the last enemy it goes through, hurting everything round it.', mul: { damage: 1.2 } },
  soldiers: { tome: 'shadow', name: 'Shadow Legion', desc: 'Heavier, bigger soldiers, and each cut sweeps through everything within 2.2 m of the enemy it strikes.', mul: { damage: 1.25 } },
  mire: { tome: 'barbs', name: 'Abyssal Mire', desc: 'Wider pools that drag everything in them toward the middle and slow it by 70%.', mul: { damage: 1.25, size: 1.15 } },
  circle: { tome: 'insight', name: 'Magic Circle', desc: 'Bigger, bolder circles, and a star drawn inside as each one closes that cuts everything again.', mul: { damage: 1.25, size: 1.15 } },
  whirlpool: { tome: 'vigor', name: 'Maelstrom', desc: 'A wider whirlpool that ends in a geyser, throwing everything in it far away for four times the damage of a churn.', mul: { damage: 1.25, size: 1.2 } },
  crossbows: { tome: 'curse', name: 'Hog Wild', desc: 'Heavier bolts, and once Tusk is in full rhythm both crossbows shoot every time.', mul: { damage: 1.25 } },
  lances: { tome: 'ward', name: 'Thunderhead', desc: 'Lances fly through everything in their way, cutting it, and blow up at once where they land, in a 30% wider blast.', mul: { damage: 1.2, size: 1.3 } },
  dynamite: { tome: 'focus', name: 'Nitro', desc: 'Every blast scatters four smaller sticks that go off a moment later, each half as hard.', mul: { damage: 1.2 } },
  hoop: { tome: 'greed', name: 'Ring of Fire', desc: 'Taller hoops that roll half as far again and leave a line of fire behind them.', mul: { damage: 1.2, size: 1.15 } },
  pins: { tome: 'throng', name: 'Voodoo Doll', desc: 'Heavier pins, and when they come out of an enemy they fly on and stick in the ones round it.', mul: { damage: 1.25 } },
  cymbals: { tome: 'echo', name: 'Grand Finale', desc: 'Bigger cymbals, and the crash rings out twice more, a beat apart and wider each time.', mul: { damage: 1.2, size: 1.1 } },
  spotlight: { tome: 'mending', name: 'Limelight', desc: 'A wider light that follows faster, and every enemy that dies in it mends you 1 HP.', mul: { damage: 1.25, size: 1.1 } },
};

export function makeWeapon(def) {
  return { def, level: 1, s: { ...def.base }, t: 0.3, queue: 0, qt: 0, qi: 0, dealt: 0, kills: 0, evo: null };
}

/** What to call a weapon on screen: its evolved name once it has one. */
export const weaponName = (w) => (w.evo ? w.evo.name : w.def.name);

/** Can this weapon evolve right now? `tomeIds` is a Set of the tome ids the run holds. */
export function canEvolve(w, tomeIds) {
  const evo = EVOLUTIONS[w.def.id];
  return !!evo && !w.evo && w.level >= EVO_LEVEL && tomeIds.has(evo.tome);
}

/** Turn a weapon into its evolved form. `run.flags` receives the evolution's flag, if it has one. */
export function evolveWeapon(w, run) {
  const evo = EVOLUTIONS[w.def.id];
  if (!evo || w.evo) return false;
  for (const k in evo.mul || {}) w.s[k] *= evo.mul[k];
  for (const k in evo.add || {}) w.s[k] = (w.s[k] || 0) + evo.add[k];
  w.evo = evo;
  w.level++;
  if (evo.flag && run) (run.flags || (run.flags = {}))[evo.flag] = true;
  return true;
}

/** Roll the stat changes for one weapon level-up at the given rarity. Returns [{up, text, apply}]. */
export function rollWeaponUpgrade(rnd, w, rarity) {
  const ups = w.def.ups.slice();
  const n = rarity.mul > 1 ? 2 : rnd.chance(0.35) ? 2 : 1;
  const chosen = [];
  for (let i = 0; i < n && ups.length; i++) {
    let total = 0;
    for (const u of ups) total += u.w === undefined ? 1 : u.w;
    let r = rnd() * total;
    let idx = 0;
    for (; idx < ups.length; idx++) {
      r -= ups[idx].w === undefined ? 1 : ups[idx].w;
      if (r <= 0) break;
    }
    chosen.push(ups.splice(Math.min(idx, ups.length - 1), 1)[0]);
  }
  return chosen.map((u) => {
    if (u.mul !== undefined) {
      const m = 1 - (1 - u.mul) * rarity.mul;
      return { text: `${u.label} -${Math.round((1 - m) * 100)}%`, apply: (ws) => (ws[u.stat] *= m) };
    }
    const v = u.int ? u.add : u.add * rarity.mul;
    const shown = u.pct ? `+${Math.round(v * 100)}%` : `+${Math.round(v * 10) / 10}`;
    return { text: `${u.label} ${shown}`, apply: (ws) => (ws[u.stat] = (ws[u.stat] || 0) + v) };
  });
}
