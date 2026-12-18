// Projectiles (player and hostile) and ground zones (flames, mines, vortices, boss shockwaves).
// Both are plain pooled objects drawn through FX.batch each frame.

import { clamp } from './util.js';

const HIT_PAD = 1.2; // extra query radius so big enemies are found

export class Projectiles {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.pool = [];
    this.time = 0;
  }

  clear() {
    for (const p of this.list) this.pool.push(p);
    this.list.length = 0;
  }

  /**
   * opts: kind, x,y,z, vx,vy,vz, r, damage, life, weapon, hostile,
   *       pierce (extra enemies it may pass through; Infinity ok), bounces, gravity, knock,
   *       explode (radius), returning (distance before it turns back), spin, scale, color, onExpire,
   *       ramp (damage multiplier applied at each ricochet), leech (HP healed per hit),
   *       onHit (called with the projectile and each enemy it hits, after the hit: a dart's poison)
   */
  spawn(o) {
    const p = this.pool.pop() || {};
    p.kind = o.kind;
    p.x = o.x;
    p.y = o.y;
    p.z = o.z;
    p.vx = o.vx || 0;
    p.vy = o.vy || 0;
    p.vz = o.vz || 0;
    p.r = o.r || 0.4;
    p.damage = o.damage || 0;
    p.life = o.life || 3;
    p.weapon = o.weapon || null;
    p.hostile = !!o.hostile;
    p.pierce = o.pierce || 0;
    p.bounces = o.bounces || 0;
    p.gravity = o.gravity || 0;
    p.knock = o.knock || 0;
    p.explode = o.explode || 0;
    p.returning = o.returning || 0;
    p.back = false;
    p.travel = 0;
    p.spin = o.spin || 0;
    p.rot = 0;
    p.scale = o.scale || 1;
    p.color = o.color === undefined ? 0xffffff : o.color;
    p.onExpire = o.onExpire || null;
    p.trail = o.trail || 0;
    p.ramp = o.ramp || 0;
    p.leech = o.leech || 0;
    p.onHit = o.onHit || null;
    p.hits = p.hits || [];
    p.hits.length = 0;
    p.dead = false;
    this.list.push(p);
    // co-op: an enemy's shot can hit either player, so the partner's game is told of it (`echo`: it came from there)
    if (p.hostile && !o.echo && this.g.coop) this.g.versus.coop.hazard('p', p);
    return p;
  }

  update(dt) {
    const g = this.g;
    const world = g.world;
    const enemies = g.enemies;
    const pl = g.pc.pos;
    this.time += dt;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      p.vy -= p.gravity * dt;
      const sx = p.vx * dt;
      const sy = p.vy * dt;
      const sz = p.vz * dt;
      p.x += sx;
      p.y += sy;
      p.z += sz;
      p.travel += Math.hypot(sx, sz);
      p.rot += p.spin * dt;
      if (p.trail && Math.random() < 0.5) g.fx.puff(p.x, p.y, p.z, p.trail, 0, 0.6, 0, 0.3);

      if (p.returning) {
        if (!p.back && p.travel >= p.returning) {
          p.back = true;
          p.hits.length = 0;
        }
        if (p.back) {
          // home on the player at constant speed
          const dx = pl.x - p.x;
          const dy = pl.y + 1 - p.y;
          const dz = pl.z - p.z;
          const d = Math.hypot(dx, dy, dz) || 1;
          const sp = Math.hypot(p.vx, p.vy, p.vz);
          p.vx = (dx / d) * sp;
          p.vy = (dy / d) * sp;
          p.vz = (dz / d) * sp;
          if (d < 1.4) p.dead = true;
        }
      }

      if (p.hostile) {
        const dx = pl.x - p.x;
        const dz = pl.z - p.z;
        const rr = p.r + 0.45;
        if (dx * dx + dz * dz < rr * rr && p.y > pl.y - p.r && p.y < pl.y + g.pc.height + p.r) {
          g.hurtPlayer(p.damage, null);
          p.dead = true;
          g.fx.burst(p.x, p.y, p.z, 0xff4f9a, 8, 4, 0.3);
        }
      } else {
        const self = this;
        const tryHit = (e) => {
          if (p.dead || !e.alive) return;
          const dx = e.x - p.x;
          const dz = e.z - p.z;
          const rr = p.r + e.r;
          if (dx * dx + dz * dz > rr * rr) return;
          if (p.y < e.y - p.r - 0.3 || p.y > e.y + e.h + p.r + 0.3) return;
          if (p.hits.indexOf(e.id) >= 0) return;
          p.hits.push(e.id);
          const sp = Math.hypot(p.vx, p.vz) || 1;
          g.hitEnemy(e, p.damage, p.weapon, p.vx / sp, p.vz / sp, p.knock);
          if (p.leech) g.heal(p.leech);
          if (p.onHit) p.onHit(p, e);
          if (p.explode) {
            self.explodeAt(p);
            p.dead = true;
          } else if (p.bounces > 0) {
            p.bounces--;
            if (p.ramp) p.damage *= p.ramp;
            const next = enemies.nearest(p.x, p.z, 13, (o) => p.hits.indexOf(o.id) < 0);
            if (next) {
              const ddx = next.x - p.x;
              const ddy = next.y + next.h * 0.5 - p.y;
              const ddz = next.z - p.z;
              const d = Math.hypot(ddx, ddy, ddz) || 1;
              const s3 = Math.hypot(p.vx, p.vy, p.vz);
              p.vx = (ddx / d) * s3;
              p.vy = (ddy / d) * s3;
              p.vz = (ddz / d) * s3;
              p.life = Math.max(p.life, 0.6);
            } else p.dead = true;
          } else if (p.pierce > 0) {
            p.pierce--;
          } else {
            p.dead = true;
          }
        };
        enemies.hash.query(p.x, p.z, p.r + HIT_PAD, (e) => {
          if (!e.boss) tryHit(e);
        });
        // the boss is wider than the hash padding, so it is always tested directly
        if (enemies.boss) tryHit(enemies.boss);
      }

      if (!p.dead) {
        // terrain and structures stop most things
        if (p.y < world.heightAt(p.x, p.z) + 0.05 || (!p.returning && world.pointInBox(p.x, p.y, p.z))) {
          if (p.explode) this.explodeAt(p);
          p.dead = true;
        }
      }
      if (p.dead || p.life <= 0) {
        if (!p.dead && p.explode) this.explodeAt(p);
        if (p.onExpire) p.onExpire(p);
        this.list.splice(i, 1);
        this.pool.push(p);
      }
    }
  }

  explodeAt(p) {
    const g = this.g;
    const r = p.explode;
    g.fx.ring(p.x, p.y + 0.1, p.z, r * 0.3, r, 0.3, p.hostile ? 0xff4f9a : 0xff9a3c, 'zthick');
    g.fx.burst(p.x, p.y + 0.3, p.z, p.hostile ? 0xff4f9a : 0xffb34d, 16, 7, 0.45);
    g.audio.play('boom', 0.5);
    if (p.hostile) {
      const pl = g.pc.pos;
      if (Math.hypot(pl.x - p.x, pl.z - p.z) < r && Math.abs(pl.y - p.y) < r + 1) g.hurtPlayer(p.damage, null);
      return;
    }
    g.enemies.forRadius(p.x, p.z, r, (e, d) => {
      if (Math.abs(e.y - p.y) > r + 2) return;
      const k = d > 0.01 ? 1 / d : 0;
      g.hitEnemy(e, p.damage, p.weapon, (e.x - p.x) * k, (e.z - p.z) * k, p.knock);
    });
  }

  draw(batch) {
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      const yaw = Math.atan2(-p.vx, -p.vz);
      const sp = Math.hypot(p.vx, p.vz);
      const pitch = p.kind === 'arrow' || p.kind === 'bullet' || p.kind === 'shank' || p.kind === 'dart' ? Math.atan2(p.vy, sp) : 0;
      if (p.kind === 'axe') batch.add('axe', p.x, p.y, p.z, p.scale, p.scale, p.scale, p.rot, yaw, 0, p.color);
      else if (p.kind === 'disc') batch.add('disc', p.x, p.y, p.z, p.scale, p.scale, p.scale, 0, p.rot, 0, p.color);
      else batch.add(p.kind, p.x, p.y, p.z, p.scale, p.scale, p.scale, pitch, yaw, p.rot, p.color);
    }
  }
}

export class Zones {
  constructor(game) {
    this.g = game;
    this.list = [];
  }

  clear() {
    this.list.length = 0;
  }

  /**
   * type: 'flame' | 'vortex' | 'mine' | 'bomblet' | 'grove' | 'shock' | 'telegraph'
   * common: x,y,z, r, life, damage, weapon, tick
   * A `telegraph` with `friendly` set hurts enemies instead of the player when it goes off.
   */
  spawn(o) {
    const z = { t: 0, tickT: 0, armed: false, r0: o.r, ...o };
    this.list.push(z);
    // co-op: shockwaves and blast circles are there for both players
    if ((z.type === 'shock' || (z.type === 'telegraph' && !z.friendly)) && !o.echo && this.g.coop) this.g.versus.coop.hazard('z', z);
    return z;
  }

  count(type) {
    let n = 0;
    for (const z of this.list) if (z.type === type) n++;
    return n;
  }

  update(dt) {
    const g = this.g;
    const pl = g.pc.pos;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const z = this.list[i];
      z.t += dt;
      z.life -= dt;
      let dead = z.life <= 0;

      if (z.type === 'flame' || z.type === 'vortex') {
        z.tickT -= dt;
        const pull = z.type === 'vortex';
        if (pull) {
          g.enemies.forRadius(z.x, z.z, z.r * 1.5, (e, d) => {
            if (e.boss || d < 0.3) return;
            const k = (z.pull * dt) / (d * e.mass);
            e.x += (z.x - e.x) * k;
            e.z += (z.z - e.z) * k;
          });
        }
        if (z.tickT <= 0) {
          z.tickT = z.tick;
          g.enemies.forRadius(z.x, z.z, z.r, (e) => {
            if (Math.abs(e.y - z.y) < 3.5) g.hitEnemy(e, z.damage, z.weapon, 0, 0, 0);
          });
          // Event Horizon: loose gems and coins inside the pull head for the player
          if (z.collapse) g.pickups.magnetNear(z.x, z.z, z.r * 1.5);
        }
        if (dead && z.collapse) {
          g.fx.ring(z.x, z.y + 0.2, z.z, z.r, 0.4, 0.25, 0xc9a6ff, 'zthick');
          g.fx.ring(z.x, z.y + 0.2, z.z, 0.5, z.r * 1.3, 0.35, 0x9b5cff, 'zthick');
          g.fx.burst(z.x, z.y + 1, z.z, 0xc9a6ff, 26, 10, 0.5);
          g.audio.play('boom', 0.7);
          g.camShake(0.25);
          g.enemies.forRadius(z.x, z.z, z.r * 1.3, (e, d) => {
            const k = d > 0.01 ? 1 / d : 0;
            g.hitEnemy(e, z.collapse, z.weapon, (e.x - z.x) * k, (e.z - z.z) * k, 9);
          });
        }
        if (z.type === 'flame' && Math.random() < dt * 14) {
          const a = Math.random() * 6.283;
          const rr = Math.random() * z.r;
          g.fx.puff(z.x + Math.cos(a) * rr, z.y + 0.2, z.z + Math.sin(a) * rr, Math.random() < 0.5 ? 0xff7a1f : 0xffc04a, 0, 2.2, 0, 0.45);
        }
      } else if (z.type === 'grove') {
        // a hero ability: mends the player inside it and mires enemies
        z.tickT -= dt;
        if (Math.hypot(pl.x - z.x, pl.z - z.z) < z.r && Math.abs(pl.y - z.y) < 6) g.heal(z.heal * dt);
        if (z.tickT <= 0) {
          z.tickT = 0.4;
          g.enemies.forRadius(z.x, z.z, z.r, (e) => {
            if (Math.abs(e.y - z.y) > 4) return;
            e.slowT = Math.max(e.slowT, 0.6);
            e.slowMul = 0.4;
            if (z.damage) g.hitEnemy(e, z.damage, z.weapon, 0, 0, 0);
          });
        }
        if (Math.random() < dt * 10) {
          const a = Math.random() * 6.283;
          const rr = Math.random() * z.r;
          g.fx.puff(z.x + Math.cos(a) * rr, z.y + 0.2, z.z + Math.sin(a) * rr, 0x9dff6a, 0, 1.6, 0, 0.6);
        }
      } else if (z.type === 'mine' || z.type === 'bomblet') {
        if (z.type === 'mine') {
          if (z.t > 0.45) z.armed = true;
          if (z.armed) {
            const e = g.enemies.nearest(z.x, z.z, z.trigger);
            if (e && Math.abs(e.y - z.y) < 3) dead = true;
          }
        }
        if (dead) {
          // Cluster Mines: three smaller charges are thrown out and go off a moment later
          for (let b = 0; b < (z.cluster || 0); b++) {
            const a = Math.random() * 6.283;
            const rr = z.r * (0.6 + Math.random() * 0.5);
            const bx = z.x + Math.cos(a) * rr;
            const bz = z.z + Math.sin(a) * rr;
            this.spawn({ type: 'bomblet', x: bx, y: g.world.surfaceAt(bx, bz, z.y + 1.5), z: bz, r: z.r * 0.62, life: 0.3 + b * 0.13, damage: z.damage * 0.5, weapon: z.weapon });
          }
          g.fx.ring(z.x, z.y + 0.1, z.z, z.r * 0.3, z.r, 0.3, 0xff7a3c, 'zthick');
          g.fx.burst(z.x, z.y + 0.4, z.z, 0xffb34d, 18, 8, 0.45);
          g.audio.play('boom', 0.5);
          g.enemies.forRadius(z.x, z.z, z.r, (e, d) => {
            const k = d > 0.01 ? 1 / d : 0;
            g.hitEnemy(e, z.damage, z.weapon, (e.x - z.x) * k, (e.z - z.z) * k, 6);
          });
        }
      } else if (z.type === 'shock') {
        // hostile expanding ring on the ground: jump over it
        z.r = z.r0 + z.speed * z.t;
        const d = Math.hypot(pl.x - z.x, pl.z - z.z);
        // only feet near the terrain get clipped: being airborne or up on a structure dodges it
        if (!z.hitDone && Math.abs(d - z.r) < 1.1 && pl.y - g.world.heightAt(pl.x, pl.z) < 0.9) {
          z.hitDone = true;
          g.hurtPlayer(z.damage, null);
        }
        if (z.r >= z.maxR) dead = true;
      } else if (z.type === 'telegraph') {
        // hostile circle that detonates when its life runs out
        if (dead) {
          g.fx.ring(z.x, z.y + 0.1, z.z, z.r * 0.3, z.r, 0.35, 0xff5a3c, 'zthick');
          g.fx.burst(z.x, z.y + 0.5, z.z, 0xff7a3c, 22, 9, 0.5);
          g.audio.play('boom', 0.7);
          g.camShake(0.25);
          if (z.friendly) {
            g.enemies.forRadius(z.x, z.z, z.r, (e, d) => {
              const k = d > 0.01 ? 1 / d : 0;
              g.hitEnemy(e, z.damage, z.weapon, (e.x - z.x) * k, (e.z - z.z) * k, 7);
            });
          } else if (Math.hypot(pl.x - z.x, pl.z - z.z) < z.r && pl.y - z.y < 3.2) g.hurtPlayer(z.damage, null);
          if (z.onBlast) z.onBlast(z);
        }
      }
      if (dead) this.list.splice(i, 1);
    }
  }

  draw(batch) {
    for (let i = 0; i < this.list.length; i++) {
      const z = this.list[i];
      const y = z.y + 0.12;
      if (z.type === 'flame') {
        const f = clamp(z.life / 0.4, 0, 1) * (0.75 + 0.25 * Math.sin(z.t * 18 + i));
        batch.add('zdisc', z.x, y, z.z, z.r * (0.6 + 0.4 * f), 1, z.r * (0.6 + 0.4 * f), 0, 0, 0, z.hot ? 0xff3a5a : 0xff5a14);
        batch.add('zsoft', z.x, y + 0.03, z.z, z.r * 0.55 * f, 1, z.r * 0.55 * f, 0, 0, 0, 0xffd04a);
      } else if (z.type === 'vortex') {
        const f = clamp(z.life / 0.3, 0, 1);
        batch.add('zdisc', z.x, y, z.z, z.r * f, 1, z.r * f, 0, 0, 0, 0x5a24d8);
        const k = 1 - ((z.t * 1.4) % 1);
        batch.add('zring', z.x, y + 0.05, z.z, z.r * k, 1, z.r * k, 0, z.t * 3, 0, colorScale(0xc9a6ff, f));
        batch.add('seed', z.x, y + 1.2, z.z, 1.2, 1.2, 1.2, z.t * 2, z.t * 3, 0);
      } else if (z.type === 'mine') {
        const blink = z.armed && Math.sin(z.t * 14) > 0 ? 0xffffff : 0x9aa0aa;
        batch.add('mine', z.x, z.y, z.z, 1, 1, 1, 0, 0, 0, blink);
      } else if (z.type === 'bomblet') {
        batch.add('mine', z.x, z.y, z.z, 0.55, 0.55, 0.55, 0, 0, 0, 0xffffff);
        batch.add('zring', z.x, y, z.z, z.r, 1, z.r, 0, 0, 0, 0xff7a3c);
      } else if (z.type === 'grove') {
        const f = clamp(z.life / 0.5, 0, 1);
        batch.add('zdisc', z.x, y, z.z, z.r * f, 1, z.r * f, 0, 0, 0, 0x2f8a3a);
        batch.add('zring', z.x, y + 0.04, z.z, z.r * f, 1, z.r * f, 0, z.t * 0.5, 0, 0x9dff6a);
      } else if (z.type === 'shock') {
        const f = clamp(1 - z.r / z.maxR, 0.15, 1);
        batch.add('zring', z.x, y + 0.15, z.z, z.r, 1, z.r, 0, 0, 0, colorScale(0xff3b3b, f * 1.6));
        batch.add('zring', z.x, y + 0.5, z.z, z.r * 0.985, 1, z.r * 0.985, 0, 0, 0, colorScale(0xffa04a, f));
      } else if (z.type === 'telegraph') {
        const k = clamp(z.t / (z.t + z.life), 0, 1);
        const col = z.friendly ? 0xffa23a : 0xff3b3b;
        batch.add('zring', z.x, y, z.z, z.r, 1, z.r, 0, 0, 0, col);
        batch.add('zsoft', z.x, y, z.z, z.r * k, 1, z.r * k, 0, 0, 0, col);
      }
    }
  }
}

const _cs = { isColor: true, r: 0, g: 0, b: 0 };
/** Hex colour times a brightness factor, as a throwaway colour-like object for Batch.add. */
function colorScale(hex, f) {
  _cs.r = (((hex >> 16) & 255) / 255) * f;
  _cs.g = (((hex >> 8) & 255) / 255) * f;
  _cs.b = ((hex & 255) / 255) * f;
  return _cs;
}
export { colorScale };
