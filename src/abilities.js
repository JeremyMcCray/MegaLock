// Hero abilities: one active skill per character, fired with the Ability key and then on cooldown.
// The game keeps the state in `g.ability`: { def, cd, t, acc, stat }.
//   cd    seconds until it can be used again
//   t     seconds an ongoing ability still has to run (its `tick` is called while t > 0)
//   stat  a weapon-shaped record ({ dealt, kills }) so ability damage shows in the damage table
// `use` returns false when the ability cannot fire right now (nothing is spent).
// An ability may also have `draw(g, ab, batch)`, and `onKill(g, ab, enemy)` for every enemy that dies.
// One that holds on to something until pressed again has `release(g, ab)`: a press goes to it
// first, whatever the cooldown, and only reaches `use` if it returns false (it held nothing).
// `upkeep(g, ab, dt)` is called every frame of a run, used or not; `gauge(g, ab)` is a bar for the
// HUD under the stamina bars: { k (0..1), live, low }. `spring(g, ab)` is asked every tick that a
// hero on stilts is on the ground (stomp.js): how fast to throw her back up, or 0 (Trampoline).

import { TAU, clamp } from './util.js';
import { dose, dosed, tickVenom, TICK, GREEN, MOUTH } from './venom.js';
import { MOVE, TETHER as T, GAME, MELEE, STILTS, NATTER, THREAD, BEAT } from './config.js';
import { BOWS } from './weapons.js';
import { drawShade } from './fx.js';
import { natterOf, isOut, recall } from './natter.js';
import { threadOf, threadOut, threadMax, cutThread, pullTight, drawThread, strand, THREAD_COLOR } from './thread.js';
import { bandOf, judge, beatNo, ringOut, noteReach, NOTE_COLOR } from './beat.js';

/** Damage of an ability hit: a base that grows with the hero's level, times the run's damage bonuses. */
const power = (g, base, perLevel) => (base + perLevel * g.level) * g.damageMul();

function nova(g, ab, x, y, z, r, dmg, knock, color) {
  g.fx.ring(x, y + 0.3, z, r * 0.15, r, 0.35, color, 'zthick');
  g.enemies.forRadius(x, z, r, (e, d) => {
    if (Math.abs(e.y - y) > 5) return;
    const k = d > 0.01 ? 1 / d : 0;
    g.hitEnemy(e, dmg, ab.stat, (e.x - x) * k, (e.z - z) * k, knock);
  });
}

export const ABILITIES = {
  // ------------------------------------------------------------------ Zip
  overdrive: {
    id: 'overdrive',
    name: 'Overdrive',
    cd: 18,
    desc: 'Refill every stamina bar. For 5 s you run 30% faster and stamina comes back four times as fast.',
    use(g) {
      g.pc.stamina = g.pc.mods.staminaMax;
      g.overdriveT = 5;
      const p = g.pc.pos;
      g.fx.ring(p.x, p.y + 0.2, p.z, 0.4, 3.5, 0.3, 0x3fd2c8);
      g.audio.play('dashjump', 0.8, 1.2);
    },
    tick() {},
  },
  // ------------------------------------------------------------------ Dusty
  fanfire: {
    id: 'fanfire',
    name: 'Fan Fire',
    cd: 12,
    desc: 'Empty the cylinder: fourteen fast shots at whatever is closest.',
    use(g, ab) {
      ab.t = 0.85;
      ab.acc = 0;
      ab.n = 0;
    },
    tick(g, ab, dt) {
      ab.acc += dt;
      const p = g.pc.pos;
      while (ab.acc >= 0.06) {
        ab.acc -= 0.06;
        const list = [];
        g.enemies.forRadius(p.x, p.z, 34, (e, d) => list.push({ e, d: d * (e.boss ? 0.25 : e.elite ? 0.6 : 1) }));
        list.sort((a, b) => a.d - b.d);
        const sy = p.y + 1.2;
        let dx = -Math.sin(g.cam.yaw);
        let dy = 0;
        let dz = -Math.cos(g.cam.yaw);
        if (list.length) {
          const e = list[ab.n++ % Math.min(list.length, 5)].e;
          dx = e.x - p.x;
          dy = e.y + e.h * 0.5 - sy;
          dz = e.z - p.z;
        }
        const d = Math.hypot(dx, dy, dz) || 1;
        g.proj.spawn({ kind: 'bullet', x: p.x, y: sy, z: p.z, vx: (dx / d) * 80, vy: (dy / d) * 80, vz: (dz / d) * 80, r: 0.5, damage: power(g, 15, 2.5), weapon: ab.stat, pierce: 1, knock: 3, life: 1, scale: 1.5, color: 0xffd0a0 });
        g.audio.play('shot', 0.35, 1.15);
      }
    },
  },
  // ------------------------------------------------------------------ Shank
  stickem: {
    id: 'stickem',
    name: 'Sticken ’Em',
    cd: 14,
    desc: 'Throw a fan of six shanks at the nearest enemies. Each one ricochets on to four more.',
    use(g, ab) {
      const p = g.pc.pos;
      const n = 6 + Math.round(g.stats.count);
      const list = [];
      g.enemies.forRadius(p.x, p.z, 30, (e, d) => list.push({ e, d: d * (e.boss ? 0.25 : e.elite ? 0.6 : 1) }));
      list.sort((a, b) => a.d - b.d);
      const sy = p.y + 1.2;
      const sp = 46 * g.stats.projSpeed;
      const dmg = power(g, 20, 3);
      for (let i = 0; i < n; i++) {
        // one each for the nearest enemies, then round again a little wide of the first; with
        // nothing in sight they fan out the way the camera looks
        const to = list.length ? list[i % list.length].e : null;
        const spread = !to ? (i - (n - 1) / 2) * 0.16 : i >= list.length ? (Math.random() - 0.5) * 0.3 : 0;
        let dx = -Math.sin(g.cam.yaw);
        let dy = 0;
        let dz = -Math.cos(g.cam.yaw);
        if (to) {
          dx = to.x - p.x;
          dy = to.y + to.h * 0.5 - sy;
          dz = to.z - p.z;
        }
        const d = Math.hypot(dx, dy, dz) || 1;
        const c = Math.cos(spread);
        const s = Math.sin(spread);
        const vx = (dx * c - dz * s) / d;
        const vz = (dx * s + dz * c) / d;
        g.proj.spawn({ kind: 'shank', x: p.x + vx * 0.8, y: sy, z: p.z + vz * 0.8, vx: vx * sp, vy: (dy / d) * sp, vz: vz * sp, r: 0.55, damage: dmg, weapon: ab.stat, bounces: 4, knock: 4, life: 1.3, scale: 1.6, trail: 0xff8a6a });
      }
      g.fx.ring(p.x, p.y + 0.3, p.z, 0.4, 2.6, 0.25, 0xff6a4a);
      g.audio.play('swing', 0.7, 1.5);
      g.audio.play('bow', 0.6, 1.3);
    },
  },
  // ------------------------------------------------------------------ Jinwoo
  arise: {
    id: 'arise',
    name: 'Arise',
    cd: 22,
    desc: 'Five shadow soldiers rise where enemies fell (beside you if none have) and hunt down whatever is near for 10 s.',
    /** The game calls this for every enemy that dies: where it fell is where a soldier can rise. */
    onKill(g, ab, e) {
      const st = field(g, ab);
      st.graves.push({ x: e.x, y: e.y, z: e.z, t: g.time });
      if (st.graves.length > 24) st.graves.shift();
    },
    use(g, ab) {
      const st = field(g, ab);
      const p = g.pc.pos;
      const n = 5 + Math.round(g.stats.count);
      const life = 10 * g.stats.duration;
      // the freshest falls within reach are used first
      const near = st.graves.filter((gr) => g.time - gr.t < 20 && Math.hypot(gr.x - p.x, gr.z - p.z) < 32);
      for (let i = 0; i < n; i++) {
        const gr = near.pop();
        let x;
        let z;
        if (gr) {
          st.graves.splice(st.graves.indexOf(gr), 1);
          x = gr.x;
          z = gr.z;
        } else {
          const a = (i / n) * TAU + Math.random();
          x = p.x + Math.cos(a) * 2.4;
          z = p.z + Math.sin(a) * 2.4;
        }
        const y = g.world.surfaceAt(x, z, (gr ? gr.y : p.y) + 1.5);
        st.shades.push({ x, y, z, yaw: g.cam.yaw, t: 0, life: life + i * 0.08, cd: 0, look: 0, lunge: 0, flash: 0, target: null, tid: 0, slot: (i / n) * TAU });
        g.fx.ring(x, y + 0.2, z, 0.3, 1.7, 0.45, 0x9a5cff, 'zthick');
        g.fx.burst(x, y + 0.3, z, 0x7a4cff, 12, 2.5, 0.7, -5, 1.5);
      }
      while (st.shades.length > 14) st.shades.shift();
      ab.t = life + 1.5;
      g.camShake(0.2);
      g.audio.play('roar', 0.45, 1.5);
      g.audio.play('shrine', 0.6, 0.6);
    },
    tick(g, ab, dt) {
      const st = field(g, ab);
      const p = g.pc.pos;
      const dmg = power(g, 7, 1.3);
      for (let i = st.shades.length - 1; i >= 0; i--) {
        const s = st.shades[i];
        s.t += dt;
        s.life -= dt;
        s.cd -= dt;
        s.look -= dt;
        s.lunge = Math.max(0, s.lunge - dt * 5);
        s.flash = Math.max(0, s.flash - dt * 4);
        if (s.life <= 0 || ab.t <= 0) {
          g.fx.burst(s.x, s.y + 1, s.z, 0x7a4cff, 10, 3, 0.4, -3);
          st.shades.splice(i, 1);
          continue;
        }
        if (s.t < RISE) continue; // still climbing out of the ground
        // left behind by a fast hero: step through the shadows to catch up
        if (Math.hypot(p.x - s.x, p.z - s.z) > 34) {
          g.fx.burst(s.x, s.y + 1, s.z, 0x7a4cff, 8, 3, 0.3, -3);
          s.x = p.x + Math.cos(s.slot) * 3;
          s.z = p.z + Math.sin(s.slot) * 3;
          s.y = g.world.surfaceAt(s.x, s.z, p.y + 1.5);
          s.t = RISE * 0.4;
          s.target = null;
          continue;
        }
        // enemy records are reused, so a target is only the same one while its id is
        let e = s.target;
        if (!e || !e.alive || e.id !== s.tid || s.look <= 0) {
          e = g.enemies.nearest(s.x, s.z, 24);
          s.target = e;
          s.tid = e ? e.id : 0;
          s.look = 0.6;
        }
        // with nothing to hunt it falls in beside the hero
        const tx = e ? e.x : p.x + Math.cos(s.slot) * 3;
        const tz = e ? e.z : p.z + Math.sin(s.slot) * 3;
        const reach = e ? e.r + 1.3 : 0.3;
        const dx = tx - s.x;
        const dz = tz - s.z;
        const d = Math.hypot(dx, dz) || 0.001;
        if (d > reach) {
          const step = Math.min(d - reach, (e ? 12 : 9) * dt);
          s.x += (dx / d) * step;
          s.z += (dz / d) * step;
        }
        if (e || d > reach + 0.2) s.yaw = Math.atan2(-dx, -dz);
        s.y += (g.world.surfaceAt(s.x, s.z, s.y + 1.2) - s.y) * Math.min(1, dt * 12);
        if (e && d <= reach + 0.4 && s.cd <= 0 && Math.abs(e.y - s.y) < 4) {
          s.cd = SHADE_CD;
          s.lunge = 1;
          const tilt = i & 1 ? 0.7 : -0.7;
          if (g.hitEnemy(e, dmg, ab.stat, dx / d, dz / d, 2)) {
            // a critical cut: the blade flashes, the slash is a white cross, and the edge rings
            s.flash = 1;
            g.fx.slash(s.x, s.y + 1, s.z, s.yaw, 2.3, 0xffffff, tilt);
            g.fx.slash(s.x, s.y + 1, s.z, s.yaw, 2.1, 0xe0ccff, -tilt);
            g.audio.play('edge', 0.5);
          } else g.fx.slash(s.x, s.y + 1, s.z, s.yaw, 1.9, 0xb48aff, tilt);
        }
        if (Math.random() < dt * 5) g.fx.puff(s.x + (Math.random() - 0.5) * 0.5, s.y + 0.4 + Math.random() * 1.3, s.z + (Math.random() - 0.5) * 0.5, 0x5a2ad0, 0, 0.9, 0, 0.5, 0, 0.3);
      }
    },
    draw(g, ab, batch) {
      if (!ab.shades || ab.world !== g.world) return;
      for (const s of ab.shades) {
        // it climbs out of the ground, and sinks back into it when its time is up
        const k = Math.min(1, s.t / RISE, s.life / 0.4);
        const l = Math.sin(s.lunge * Math.PI) * 0.55;
        // its sword meets the enemy halfway through its swing and follows through, then comes
        // back up to the shoulder, cocked for the next cut
        const swing = s.lunge > 0 ? 1 - 0.5 * s.lunge * s.lunge : 1 - clamp((SHADE_CD - s.cd - 0.2) / 0.25, 0, 1);
        drawShade(batch, s.x - Math.sin(s.yaw) * l, s.y, s.z - Math.cos(s.yaw) * l, s.yaw, k, -s.lunge * 0.3, swing, s.flash);
        batch.add('zring', s.x, s.y + 0.14, s.z, 0.85 * k, 1, 0.85 * k, 0, g.time * 1.5, 0, 0x8a5cff);
      }
    },
  },
  // ------------------------------------------------------------------ Megumi
  tenshadows: {
    id: 'tenshadows',
    name: 'Ten Shadows',
    cd: 18,
    desc: 'Five shadow beasts rise out of your shadow, and each charges in a straight line through every enemy in its way.',
    use(g, ab) {
      const st = herd(g, ab);
      const p = g.pc.pos;
      const n = 5 + Math.round(g.stats.count);
      const list = [];
      g.enemies.forRadius(p.x, p.z, 30, (e, d) => list.push({ e, d: d * (e.boss ? 0.25 : e.elite ? 0.6 : 1) }));
      list.sort((a, b) => a.d - b.d);
      const ahead = Math.atan2(-Math.cos(g.cam.yaw), -Math.sin(g.cam.yaw));
      const size = Math.sqrt(g.stats.size);
      for (let i = 0; i < n; i++) {
        // one at each of the nearest enemies, then round again a little wide of them; with nothing
        // in sight they fan out the way the camera looks
        const to = list.length ? list[i % list.length].e : null;
        const a = to ? Math.atan2(to.z - p.z, to.x - p.x) + (i >= list.length ? (Math.random() - 0.5) * 0.5 : 0) : ahead + (i - (n - 1) / 2) * 0.3;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        // each rises at the hero's feet, on the side it is going to run
        const x = p.x + dx * 1.2;
        const z = p.z + dz * 1.2;
        const y = g.world.surfaceAt(x, z, p.y + 1.5);
        const kind = BEASTS[i % BEASTS.length];
        st.beasts.push({ kind, x, y, z, dx, dz, yaw: Math.atan2(-dx, -dz), t: -i * 0.07, run: 0, gone: 0, hit: new Set(), s: size });
        g.fx.burst(x, y + 0.3, z, 0x3550c0, 10, 2.5, 0.6, -4, 1.5);
      }
      while (st.beasts.length > 16) st.beasts.shift();
      ab.t = n * 0.07 + BEAST_RISE + BEAST_RANGE / BEAST_SPEED + BEAST_SINK + 0.3;
      g.fx.ring(p.x, p.y + 0.2, p.z, 0.4, 2.6, 0.45, 0x7f9cff, 'zthick');
      g.camShake(0.25);
      g.audio.play('roar', 0.5, 1.1);
      g.audio.play('shrine', 0.5, 0.5);
    },
    tick(g, ab, dt) {
      const st = herd(g, ab);
      const dmg = power(g, 30, 4);
      const speed = BEAST_SPEED * g.stats.projSpeed;
      // past the edge of the map (a crater's rim, a ring's walls) a beast's run is over
      const out = (x, z) => !!g.world.playEdge && g.world.playEdge(x, z) < -12;
      for (let i = st.beasts.length - 1; i >= 0; i--) {
        const b = st.beasts[i];
        b.t += dt;
        if (b.t < BEAST_RISE) continue; // still climbing out of the shadow
        if (b.gone > 0 || ab.t <= 0) {
          // sinking back into the ground at the end of its run
          b.gone += dt;
          if (b.gone >= BEAST_SINK || ab.t <= 0) {
            g.fx.burst(b.x, b.y + 0.6, b.z, 0x3550c0, 8, 3, 0.4, -3);
            st.beasts.splice(i, 1);
          }
          continue;
        }
        // straight on, whatever is in the way; it only follows the ground up and down
        const step = speed * dt;
        b.x += b.dx * step;
        b.z += b.dz * step;
        b.run += step;
        b.y += (g.world.surfaceAt(b.x, b.z, b.y + 1.2) - b.y) * Math.min(1, dt * 12);
        const R = (b.kind === 'ox' ? 1.7 : 1.25) * b.s;
        const knock = b.kind === 'ox' ? 11 : 6;
        g.enemies.forRadius(b.x, b.z, R, (e) => {
          // each beast strikes an enemy once (records are reused, so by id)
          if (b.hit.has(e.id) || Math.abs(e.y - b.y) > 3.5) return;
          b.hit.add(e.id);
          g.hitEnemy(e, dmg, ab.stat, b.dx, b.dz, knock);
          g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0x7f9cff, 5, 4, 0.25, 4, 1);
        });
        if (Math.random() < dt * 30) g.fx.puff(b.x + (Math.random() - 0.5) * 0.6, b.y + 0.3 + Math.random() * 0.8, b.z + (Math.random() - 0.5) * 0.6, 0x3550c0, -b.dx * 2, 0.5, -b.dz * 2, 0.45, 0, 0.45);
        if (b.run >= BEAST_RANGE || out(b.x, b.z)) b.gone = 1e-6;
      }
    },
    draw(g, ab, batch) {
      if (!ab.beasts || ab.world !== g.world) return;
      for (const b of ab.beasts) {
        if (b.t < 0) continue;
        const s = b.s;
        // up out of the ground nose first, and back down into it at the end of the run
        const up = Math.min(1, b.t / BEAST_RISE);
        const down = Math.min(1, b.gone / BEAST_SINK);
        const k = Math.max(0.05, up * (1 - down));
        const running = b.t >= BEAST_RISE && !b.gone;
        const lift = b.kind === 'nue' ? 1.3 * s * k : Math.abs(Math.sin(b.run * 0.9)) * (running ? 0.22 : 0) * s;
        const pitch = up < 1 ? 0.55 * (1 - up) : running ? (b.kind === 'nue' ? -0.1 : Math.sin(b.run * 0.9) * 0.12) : -0.4 * down;
        batch.add(b.kind, b.x, b.y - (1 - k) * 0.9 * s + lift, b.z, s, s * k, s, pitch, b.yaw, 0);
        // the pool of shadow it comes out of and goes back into
        const pool = up < 1 ? Math.min(1, b.t / 0.1) : b.gone > 0 ? Math.sin(down * Math.PI) : Math.max(0, 1 - (b.t - BEAST_RISE) / 0.15);
        if (pool > 0) batch.add('zsoft', b.x, g.world.surfaceAt(b.x, b.z, b.y + 1) + 0.06, b.z, 1.6 * s * pool, 1, 1.6 * s * pool, 0, 0, 0, 0x04050a);
      }
    },
  },
  // ------------------------------------------------------------------ Scrawl
  scuffle: {
    id: 'scuffle',
    name: 'Fight Cloud',
    cd: 20,
    desc: 'Scribble a fight cloud into the horde. For 4 s it tumbles after the nearest enemies, pulling in and pummelling everything caught inside it. Extra projectiles make it bigger.',
    use(g, ab) {
      const st = brawl(g, ab);
      const p = g.pc.pos;
      // it starts in among the nearest enemy, or a few metres ahead with nothing in sight
      const e = g.enemies.nearestPriority(p.x, p.z, CLOUD_REACH);
      let dx = -Math.sin(g.cam.yaw);
      let dz = -Math.cos(g.cam.yaw);
      let d = CLOUD_AHEAD;
      if (e) {
        dx = e.x - p.x;
        dz = e.z - p.z;
        d = Math.hypot(dx, dz) || 1;
        dx /= d;
        dz /= d;
        d = Math.min(d, CLOUD_AHEAD + 4);
      }
      const x = p.x + dx * d;
      const z = p.z + dz * d;
      const y = g.world.surfaceAt(x, z, p.y + 2);
      const r = CLOUD_R * Math.sqrt(g.stats.size) * (1 + 0.15 * Math.max(0, Math.round(g.stats.count)));
      const life = CLOUD_LIFE * g.stats.duration;
      st.clouds.push({ x, y, z, vx: dx * CLOUD_SPEED, vz: dz * CLOUD_SPEED, r, t: 0, life, beat: 0, seed: Math.random() * 100 });
      while (st.clouds.length > 3) st.clouds.shift();
      ab.t = Math.max(ab.t, life + 0.05);
      g.fx.burst(x, y + r * 0.6, z, 0xf3eddb, 14, 5, 0.5, 4, 2, 0.45);
      g.fx.ring(x, y + 0.2, z, 0.4, r * 1.3, 0.35, 0x2a46a8, 'zthick');
      g.camShake(0.2);
      g.audio.play('boom', 0.45, 1.6);
      g.audio.play('swing', 0.5, 0.9);
    },
    tick(g, ab, dt) {
      const st = brawl(g, ab);
      const dmg = power(g, 7, 1.1);
      for (let i = st.clouds.length - 1; i >= 0; i--) {
        const c = st.clouds[i];
        c.t += dt;
        if (c.t >= c.life || ab.t <= 0) {
          g.fx.burst(c.x, c.y + c.r * 0.6, c.z, 0xf3eddb, 12, 4, 0.45, 3, 1.5, 0.4);
          st.clouds.splice(i, 1);
          continue;
        }
        // tumble after the nearest enemy, slowing to a scuffle once it is caught inside
        const e = g.enemies.nearestPriority(c.x, c.z, CLOUD_REACH);
        let wx = c.vx;
        let wz = c.vz;
        if (e) {
          const dx = e.x - c.x;
          const dz = e.z - c.z;
          const d = Math.hypot(dx, dz) || 1;
          const sp = d < c.r * 0.5 ? CLOUD_SPEED * 0.3 : CLOUD_SPEED;
          wx = (dx / d) * sp;
          wz = (dz / d) * sp;
        }
        const k = Math.min(1, dt * 4);
        c.vx += (wx - c.vx) * k;
        c.vz += (wz - c.vz) * k;
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        if (g.world.confine) g.world.confine(c, null, -13); // a cloud can drift a little past the edge, no further
        c.y += (g.world.surfaceAt(c.x, c.z, c.y + 2) - c.y) * Math.min(1, dt * 10);
        // a beating every so often for everything inside, which drags it in toward the middle
        c.beat -= dt;
        if (c.beat <= 0) {
          c.beat += CLOUD_BEAT;
          g.enemies.forRadius(c.x, c.z, c.r, (o, d) => {
            if (Math.abs(o.y - c.y) > 3) return;
            const n = d > 0.3 ? -1 / d : 0;
            g.hitEnemy(o, dmg, ab.stat, (o.x - c.x) * n, (o.z - c.z) * n, 1.6);
            if (Math.random() < 0.35) g.fx.burst(o.x, o.y + o.h * 0.8, o.z, 0xffe04a, 3, 4, 0.3, 2, 2, 0.2);
          });
          g.audio.play('swing', 0.07, 1.3 + Math.random() * 0.7);
        }
        if (Math.random() < dt * 24) {
          const a = Math.random() * Math.PI * 2;
          g.fx.puff(c.x + Math.cos(a) * c.r * 0.7, c.y + 0.2 + Math.random() * c.r * 0.5, c.z + Math.sin(a) * c.r * 0.7, 0xf3eddb, Math.cos(a) * 1.5, 0.6, Math.sin(a) * 1.5, 0.4, 0, 0.4);
        }
      }
    },
    draw(g, ab, batch) {
      if (!ab.clouds || ab.world !== g.world) return;
      for (const c of ab.clouds) {
        const r = c.r;
        // swells in, churns, and shrinks away at the end
        const grow = Math.min(1, c.t / 0.18) * Math.min(1, (c.life - c.t) / 0.2);
        if (grow <= 0) continue;
        const R = r * grow;
        const t = c.t;
        const y = c.y + R * 0.5;
        // the cloud: puffs of paper rolling round one another
        for (let j = 0; j < 6; j++) {
          const a = t * 6 + j * 1.047 + c.seed;
          const s = R * (0.62 + 0.1 * Math.sin(t * 13 + j * 2.1));
          batch.add('scuff', c.x + Math.cos(a) * R * 0.38, y + Math.sin(t * 9 + j * 1.7) * R * 0.18 + (j % 2 ? R * 0.12 : -R * 0.08), c.z + Math.sin(a) * R * 0.38, s * 1.3, s * 1.1, s * 1.3, t * 3 + j, t * 2 + j * 0.7, 0, 0xf3eddb);
        }
        // arms and legs flailing out of it, a new set every beat of the scuffle, each with a fist or a shoe on the end
        const frame = Math.floor(t / 0.12);
        for (let j = 0; j < 4; j++) {
          const h = hash(c.seed + frame * 7.1 + j * 13.7);
          const a = h * Math.PI * 2;
          const up = (hash(h * 91.3) - 0.35) * 1.2;
          const ox = Math.cos(a) * Math.cos(up);
          const oy = Math.sin(up);
          const oz = Math.sin(a) * Math.cos(up);
          const len = R * 0.45;
          const bx = c.x + ox * R * 0.55;
          const by = y + oy * R * 0.55;
          const bz = c.z + oz * R * 0.55;
          batch.add('wax', bx + (ox * len) / 2, by + (oy * len) / 2, bz + (oz * len) / 2, 0.09 * R, 0.09 * R, len, -Math.asin(oy), Math.atan2(ox, oz), 0, 0x2a46a8);
          batch.add('scuff', bx + ox * len, by + oy * len, bz + oz * len, R * 0.2, R * 0.2, R * 0.2, 0, a, 0, 0xf7f2e4);
        }
        // and a scribble of motion lines whirling round it
        let px = 0;
        let py = 0;
        let pz = 0;
        for (let j = 0; j <= 8; j++) {
          const a = -t * 9 + j * 0.62 + c.seed;
          const rr = R * (0.85 + (j % 2 ? 0.12 : -0.05));
          const x = c.x + Math.cos(a) * rr;
          const yy = y + Math.sin(a * 2 + t) * R * 0.25;
          const z = c.z + Math.sin(a) * rr;
          if (j) {
            const dx = x - px;
            const dy = yy - py;
            const dz = z - pz;
            const len = Math.hypot(dx, dy, dz) || 1e-3;
            batch.add('wax', (x + px) / 2, (yy + py) / 2, (z + pz) / 2, 0.06 * R, 0.04 * R, len, -Math.asin(clamp(dy / len, -1, 1)), Math.atan2(dx, dz), 0, 0x2a46a8);
          }
          px = x;
          py = yy;
          pz = z;
        }
        // its shadow on the ground
        batch.add('zsoft', c.x, g.world.surfaceAt(c.x, c.z, c.y + 1) + 0.06, c.z, R * 1.1, 1, R * 1.1, 0, 0, 0, 0x1a1a22);
      }
    },
  },
  // ------------------------------------------------------------------ Kai
  // The ice is a list of trails, each a strip `half` wide either side of a line from (x0, z0)
  // along (dx, dz) for `len` metres. A trail grows behind the wave it is the wake of (`src`: one of
  // Riptide's waves, or the frozen wave Cold Snap sends out itself) until that wave breaks, and
  // its crest freezes where it broke. When the time is up every trail melts at once. A slide on
  // the ice faster than Kai's slides slow (17.5 m/s) lays more of it under him as he goes, and
  // holds it all from melting, until he drops below that speed (`surf`); all that time a frozen
  // wave rides at the nose of his board (`bow`).
  coldsnap: {
    id: 'coldsnap',
    name: 'Cold Snap',
    cd: 16,
    desc: 'A frozen wave rushes out ahead of you, and for 6 s every wave you send freezes into a trail of ice behind it. Enemies on the ice are chilled and hurt; on it you move 35% faster and your slides barely slow. Slide on it above 17.5 m/s and it keeps freezing under you, a frozen wave riding the nose of your board and throwing what it reaches out of your way, too dazed to hit back.',
    use(g, ab) {
      const st = rink(g, ab);
      const p = g.pc.pos;
      const size = Math.sqrt(g.stats.size);
      const dx = -Math.sin(g.cam.yaw);
      const dz = -Math.cos(g.cam.yaw);
      const x0 = p.x + dx * 0.6;
      const z0 = p.z + dz * 0.6;
      const y = g.world.surfaceAt(x0, z0, p.y + 0.5);
      const lead = { x0, z0, x: x0, y, z: z0, dx, dz, run: 0, range: ICE_LEAD * size, half: ICE_HALF * size, t: 0, gone: 0, hit: new Set() };
      st.fronts.push(lead);
      st.trails.push(trailOf(lead));
      ab.t = Math.max(ab.t, ICE_LIFE * g.stats.duration + ICE_MELT);
      freeze(g, st);
      g.fx.ring(p.x, y + 0.2, p.z, 0.4, 3.2, 0.35, 0xbff0ff, 'zthick');
      g.fx.burst(p.x, p.y + 0.6, p.z, 0xe6fbff, 18, 6, 0.45, 2, 1.5, 0.3);
      g.camShake(0.2);
      g.audio.play('frost', 0.8, 0.8);
      g.audio.play('swing', 0.4, 0.5);
    },
    tick(g, ab, dt) {
      const st = rink(g, ab);
      if (ab.t <= 0) {
        // the time is up: what is left of the ice is gone
        st.trails.length = 0;
        st.fronts.length = 0;
        st.seen = new WeakSet();
        st.wake = null;
        st.surf = false;
        st.bow = null;
        return;
      }
      // Kai surfing it: more ice under him, and none of it melting, while he keeps his speed, and
      // a frozen wave at the nose of his board
      surf(g, st);
      bow(g, st, ab, dt);
      const open = ab.t > ICE_MELT;
      // the frozen wave out ahead: it rolls like one of Riptide's, hitting and shoving what it reaches
      const dmg = power(g, 18, 3);
      const speed = ICE_SPEED_FRONT * g.stats.projSpeed;
      const out = (x, z) => !!g.world.playEdge && g.world.playEdge(x, z) < -13;
      for (let i = st.fronts.length - 1; i >= 0; i--) {
        const v = st.fronts[i];
        v.t += dt;
        const step = speed * dt;
        v.run += step;
        v.x = v.x0 + v.dx * v.run;
        v.z = v.z0 + v.dz * v.run;
        v.y += (g.world.surfaceAt(v.x, v.z, v.y + 1.2) - v.y) * Math.min(1, dt * 12);
        g.enemies.forRadius(v.x - (v.dx * step) / 2, v.z - (v.dz * step) / 2, v.half + step / 2 + 1, (e) => {
          if (v.hit.has(e.id) || Math.abs(e.y - v.y) > 3) return;
          const ex = e.x - v.x;
          const ez = e.z - v.z;
          const along = ex * v.dx + ez * v.dz;
          if (along > e.r + 0.4 || along < -(step + e.r + 0.4) || Math.abs(ex * v.dz - ez * v.dx) > v.half + e.r * 0.6) return;
          v.hit.add(e.id);
          g.hitEnemy(e, dmg, ab.stat, v.dx, v.dz, 6);
          chill(e, 1.5);
          g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0xe6fbff, 5, 4, 0.25, 4, 1, 0.2);
        });
        if (Math.random() < dt * 24) {
          const s = (Math.random() - 0.5) * 2 * v.half;
          g.fx.puff(v.x - v.dz * s, v.y + 0.9 + Math.random() * 0.4, v.z + v.dx * s, 0xf2fcff, v.dx * 2, 1, v.dz * 2, 0.4, 0, 0.3);
        }
        if (v.run >= v.range || out(v.x, v.z)) {
          v.gone = 1e-6;
          st.fronts.splice(i, 1);
          g.fx.burst(v.x, v.y + 0.8, v.z, 0xe6fbff, 10, 3, 0.4, 2, 1.5, 0.3);
        }
      }
      // while it lasts, every wave Kai sends freezes as it rolls
      if (open) freeze(g, st);
      for (const tr of st.trails) {
        const v = tr.src;
        if (!v) continue;
        tr.len = Math.max(tr.len, Math.min(v.run, v.range));
        if (v.gone > 0) {
          // the wave has broken: its crest freezes where it stood
          tr.src = null;
          tr.crest = true;
        }
      }
      // the ice bites whatever stands on it, each enemy once a beat however many trails it is on
      ab.acc += dt;
      if (ab.acc >= ICE_TICK) {
        ab.acc -= ICE_TICK;
        if (open) {
          const bite = power(g, 5, 0.9);
          const done = new Set();
          for (const tr of st.trails) {
            if (tr.len < 0.05) continue;
            const mx = tr.x0 + (tr.dx * tr.len) / 2;
            const mz = tr.z0 + (tr.dz * tr.len) / 2;
            g.enemies.forRadius(mx, mz, tr.len / 2 + tr.half + 0.5, (e) => {
              if (done.has(e.id) || !onTrail(tr, e.x, e.z, e.r * 0.6) || Math.abs(e.y - iceY(tr, e.x, e.z)) > 2.5) return;
              done.add(e.id);
              g.hitEnemy(e, bite, ab.stat, 0, 0, 0);
              chill(e, ICE_TICK + 0.2);
            });
          }
        }
      }
      // frost glittering off the ice
      for (const tr of st.trails) {
        if (tr.len < 0.5 || Math.random() >= dt * 4) continue;
        const a = Math.random() * tr.len;
        const s = (Math.random() - 0.5) * 2 * tr.half;
        g.fx.puff(tr.x0 + tr.dx * a - tr.dz * s, tr.y + tr.dy * a + 0.15, tr.z0 + tr.dz * a + tr.dx * s, 0xeafcff, 0, 0.7, 0, 0.5, 0, 0.14);
      }
    },
    /** Called every frame: on the ice, Kai moves faster and his slides barely slow. */
    move(g, ab, mods) {
      ab.riding = false;
      if (ab.t <= 0 || !ab.trails || ab.world !== g.world) return;
      const p = g.pc.pos;
      const ground = g.world.surfaceAt(p.x, p.z, p.y + 0.5);
      // on it, or just off it in a hop
      if (p.y - ground > ICE_HOP) return;
      const melt = Math.min(1, ab.t / ICE_MELT);
      for (const tr of ab.trails) {
        if (!onTrail(tr, p.x, p.z, 0, melt) || Math.abs(iceY(tr, p.x, p.z) - ground) > 2) continue;
        ab.riding = true;
        mods.speed *= ICE_SPEED;
        mods.slideFriction *= ICE_SLICK;
        return;
      }
    },
    draw(g, ab, batch) {
      if (!ab.trails || ab.world !== g.world || ab.t <= 0) return;
      // as it melts, the ice shrinks in to the line down its middle and the frozen crests sink
      const melt = Math.min(1, ab.t / ICE_MELT);
      for (const tr of ab.trails) {
        if (tr.len < 0.05) continue;
        const ry = Math.atan2(tr.dx, tr.dz);
        batch.add('zice', tr.x0, tr.y + 0.12, tr.z0, tr.half * melt, 1, tr.len, 0, ry, 0, 0xd2f4ff);
        // crystals of ice standing up along both edges, leaning out
        const n = Math.min(14, Math.floor(tr.len / 1.3));
        for (let i = 1; i <= n; i++) {
          const h = hash(tr.seed + i * 3.7);
          const side = i % 2 ? 1 : -1;
          const a = i * 1.3 - h * 0.5;
          const s = tr.half * melt * (0.75 + h * 0.2) * side;
          const k = (0.3 + h * 0.25) * melt;
          batch.add('icicle', tr.x0 + tr.dx * a - tr.dz * s, tr.y + tr.dy * a + 0.04, tr.z0 + tr.dz * a + tr.dx * s, k, k * (1.3 + h), k, (h - 0.5) * 0.4, ry, side * (0.35 + h * 0.3));
        }
        if (tr.crest) batch.add('wave', tr.x0 + tr.dx * tr.len, tr.y, tr.z0 + tr.dz * tr.len, tr.half, Math.max(0.05, melt), 1, 0, ry, 0, 0xe2f8ff);
      }
      for (const v of ab.fronts) {
        const rise = Math.min(1, v.t / 0.12);
        batch.add('wave', v.x, v.y, v.z, v.half, rise * 1.1, 1.1, 0, Math.atan2(v.dx, v.dz), 0, 0xe2f8ff);
      }
      const b = ab.bow;
      if (b) {
        // at the nose of the board: ahead of the figure where it is drawn this frame, the way it
        // faces (the board lies along that), and leaning down the slope he is on
        const pc = g.pc;
        const a = g.simLive && g.simLive() ? clamp(g.acc / GAME.TICK, 0, 1) : 1;
        const q = pc.prevPos || pc.pos;
        const fy = g.model ? g.model.yaw : Math.atan2(-b.dx, -b.dz);
        const fx = -Math.sin(fy);
        const fz = -Math.cos(fy);
        const x = q.x + (pc.pos.x - q.x) * a + fx * BOW_AHEAD;
        const y = q.y + (pc.pos.y - q.y) * a + b.dy * BOW_AHEAD;
        const z = q.z + (pc.pos.z - q.z) * a + fz * BOW_AHEAD;
        const rise = Math.min(1, b.t / 0.12);
        batch.add('wave', x, y, z, b.half, rise * BOW_TALL, BOW_LONG, Math.atan(-b.dy), Math.atan2(fx, fz), 0, 0xe2f8ff);
      }
    },
  },
  // ------------------------------------------------------------------ Aaron Hunter
  // The anchor line. The gear on his hips shoots an anchor where the crosshair points (down the
  // camera's line of sight, `sight`), which flies out spearing whatever it passes and bites into the
  // first wall, roof or ground it meets. From then the line is on (player.js: hook, stepTether): it
  // winds him in and lets him swing round the anchor, until the ability is pressed again
  // (`release`). The gear's steam tank (`ab.tank`) pays for each shot and for every burst and jet
  // Dash vents while he is on the line; it refills while he is off it, and with every kill. Flying
  // past enemies fast on the line, his blades cut them. `ab.line` is the anchor out of the gear:
  // { x0, y0, z0 (where it was shot from), dx, dy, dz, dist (to where it bites), run (how far it has
  // flown), bit, back (being wound in), x, y, z (where it is), nx, ny, nz (the face it bit) }.
  anchor: {
    id: 'anchor',
    name: 'Anchor Line',
    cd: 1.5,
    desc: 'Shoot an anchor where you aim. It bites into the wall, roof or ground it hits and the line winds you in, swinging, until you press again. On the line, Dash vents steam from the gear instead: a burst, and a jet while held. The steam refills off the line and with kills. Flying fast past enemies on the line cuts them.',
    use(g, ab) {
      const st = gear(g, ab);
      if (st.tank.steam < T.SHOT) return false; // the steam bar shows it (gauge: low)
      const p = g.pc.pos;
      const sx = p.x;
      const sy = p.y + T.AT;
      const sz = p.z;
      // where the crosshair is: the first thing down the camera's line of sight
      const eye = sight(g, _sight);
      let tx = eye.x + eye.dx * T.RANGE;
      let ty = eye.y + eye.dy * T.RANGE;
      let tz = eye.z + eye.dz * T.RANGE;
      let bites = g.world.ray(eye.x, eye.y, eye.z, eye.dx, eye.dy, eye.dz, T.RANGE, _hit);
      if (bites) {
        tx = _hit.x;
        ty = _hit.y;
        tz = _hit.z;
      }
      // and the anchor flies to it from the gear, biting into anything in the way first
      let dx = tx - sx;
      let dy = ty - sy;
      let dz = tz - sz;
      let dist = Math.hypot(dx, dy, dz) || 1;
      dx /= dist;
      dy /= dist;
      dz /= dist;
      if (g.world.ray(sx, sy, sz, dx, dy, dz, Math.min(dist - 0.05, T.RANGE), _hit2)) {
        bites = true;
        dist = _hit2.t;
        Object.assign(_hit, _hit2);
      }
      st.tank.steam -= T.SHOT;
      st.line = { x0: sx, y0: sy, z0: sz, dx, dy, dz, dist: Math.min(dist, T.RANGE), bites, run: 0, bit: false, back: false, x: sx, y: sy, z: sz, nx: bites ? _hit.nx : 0, ny: bites ? _hit.ny : 1, nz: bites ? _hit.nz : 0, hit: new Set() };
      ab.t = LINE_LIVE;
      g.audio.play('hook', 0.7);
      g.audio.play('steam', 0.3, 1.4);
      g.fx.burst(sx, sy, sz, STEAM, 6, 3, 0.35, -1, 1, 0.3);
    },
    /** A press while the anchor is out: let go of it (and wind it in). */
    release(g, ab) {
      const st = gear(g, ab);
      const l = st.line;
      if (!l || l.back) return false;
      letGo(g, st);
      g.audio.play('swing', 0.4, 0.7);
      return true;
    },
    tick(g, ab, dt) {
      const st = gear(g, ab);
      const l = st.line;
      if (!l) {
        ab.t = 0;
        return;
      }
      const pc = g.pc;
      const p = pc.pos;
      if (l.back) {
        // wound back in to the gear, fast
        const hx = p.x - l.x;
        const hy = p.y + T.AT - l.y;
        const hz = p.z - l.z;
        const d = Math.hypot(hx, hy, hz);
        const step = T.FLY * 1.5 * dt;
        if (d <= step + 0.5) {
          st.line = null;
          ab.t = 0;
          return;
        }
        l.x += (hx / d) * step;
        l.y += (hy / d) * step;
        l.z += (hz / d) * step;
        return;
      }
      if (!l.bit) {
        // flying out: everything it passes is speared
        const was = l.run;
        l.run = Math.min(l.dist, l.run + T.FLY * dt);
        l.x = l.x0 + l.dx * l.run;
        l.y = l.y0 + l.dy * l.run;
        l.z = l.z0 + l.dz * l.run;
        spear(g, ab, l, was);
        if (l.run < l.dist) return;
        if (!l.bites) {
          // nothing there: it gives up at the end of its line
          l.back = true;
          g.audio.play('denied', 0.3);
          return;
        }
        // it bites, a hand's width out of the face it hit
        l.bit = true;
        l.x += l.nx * 0.05;
        l.y += l.ny * 0.05;
        l.z += l.nz * 0.05;
        pc.hook(l.x, l.y, l.z, st.tank);
        g.fx.burst(l.x, l.y, l.z, 0xfff0c8, 10, 5, 0.3, 6, 1.5, 0.2);
        g.fx.dust(l.x, l.y, l.z, 5, 0.8, 0.6, 0.4, 0.45);
        g.audio.play('latch', 0.8);
        return;
      }
      // on the line: the line is the hero's to swing on (player.js); here, his blades cut whatever
      // he flies past, and the gear trails the steam it vents
      cuts(g, ab, st);
      if (pc.venting) {
        if (Math.random() < dt * 40) {
          const v = pc.vel;
          const sp = Math.hypot(v.x, v.y, v.z) || 1;
          g.fx.puff(p.x - (v.x / sp) * 0.3, p.y + 0.9, p.z - (v.z / sp) * 0.3, STEAM, -(v.x / sp) * 3, 0.4, -(v.z / sp) * 3, 0.45, 0, 0.32);
        }
        st.hiss -= dt;
        if (st.hiss <= 0) {
          st.hiss = 0.12;
          g.audio.play('steam', 0.18, 1.1);
        }
      }
    },
    /** Every frame: the steam refills off the line, and the line comes off when it has to. */
    upkeep(g, ab, dt) {
      const st = gear(g, ab);
      const l = st.line;
      // a teleport or a new stage has already taken it off the hero; going down or flying through
      // walls (the dev toolkit's noclip) lets go of it
      if (l && l.bit && !l.back && (!g.pc.tether || g.downed || (g.cheats && g.cheats.noclip))) letGo(g, st);
      if (!g.pc.tether) st.tank.steam = Math.min(T.STEAM, st.tank.steam + T.REFILL * dt);
    },
    onKill(g, ab, e) {
      const st = gear(g, ab);
      st.tank.steam = Math.min(T.STEAM, st.tank.steam + T.KILL * (e.boss ? 20 : e.elite ? 4 : 1));
    },
    gauge(g, ab) {
      const st = gear(g, ab);
      return { k: st.tank.steam / T.STEAM, live: !!g.pc.tether, low: st.tank.steam < T.SHOT };
    },
    draw(g, ab, batch) {
      const l = ab.line;
      if (!l || ab.world !== g.world) return;
      // from the gear on the figure, where it is drawn this frame
      const pc = g.pc;
      const a = g.simLive && g.simLive() ? clamp(g.acc / GAME.TICK, 0, 1) : 1;
      const sx = pc.prevPos.x + (pc.pos.x - pc.prevPos.x) * a;
      const sy = pc.prevPos.y + (pc.pos.y - pc.prevPos.y) * a + T.AT;
      const sz = pc.prevPos.z + (pc.pos.z - pc.prevPos.z) * a;
      const t = pc.tether;
      // slack, the line sags under its own weight
      const d = Math.hypot(l.x - sx, l.y - sy, l.z - sz);
      const sag = l.bit && t ? Math.min(3, Math.sqrt(Math.max(0, t.len * t.len - d * d)) * 0.5) : 0;
      const n = sag > 0.05 ? 6 : 1;
      let px = sx;
      let py = sy;
      let pz = sz;
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        const x = sx + (l.x - sx) * u;
        const y = sy + (l.y - sy) * u - sag * 4 * u * (1 - u);
        const z = sz + (l.z - sz) * u;
        const dx = x - px;
        const dy = y - py;
        const dz = z - pz;
        const len = Math.hypot(dx, dy, dz);
        if (len > 1e-3) batch.add('cable', (x + px) / 2, (y + py) / 2, (z + pz) / 2, 0.045, 0.045, len, -Math.asin(clamp(dy / len, -1, 1)), Math.atan2(dx, dz), 0, CABLE);
        px = x;
        py = y;
        pz = z;
      }
      // the anchor: point first where it flies, into the face it bit once it holds
      let ax = l.dx;
      let ay = l.dy;
      let az = l.dz;
      if (l.back) {
        ax = l.x - sx;
        ay = l.y - sy;
        az = l.z - sz;
      } else if (l.bit) {
        ax = -l.nx;
        ay = -l.ny;
        az = -l.nz;
      }
      const al = Math.hypot(ax, ay, az) || 1;
      batch.add('anchor', l.x, l.y, l.z, 1, 1, 1, -Math.asin(clamp(ay / al, -1, 1)), Math.atan2(ax, az), 0, l.bit ? 0xffffff : 0xe8f0ff);
    },
  },
  // ------------------------------------------------------------------ Snik & Tusk
  // One of the two throws the other high into the air (hogThrow, below). Tusk bucks Snik up off his
  // back, Snik spitting darts down from up there; or, in their other loadout (data.js: LOADOUTS),
  // Snik throws Tusk up out of his hands, and Tusk shoots bolts down.
  hoglaunch: hogThrow({
    id: 'hoglaunch',
    name: 'Hog Launch',
    desc: 'Tusk bucks Snik high into the air. For 3 s he rains poison darts on every enemy below, then crashes back into the saddle, throwing back everything close. Extra projectiles add darts to the rain.',
    key: 'perch',
    from: MOUTH,
    shot: 'dart',
  }),
  hogtoss: hogThrow({
    id: 'hogtoss',
    name: 'Hog Toss',
    desc: 'Snik throws Tusk high into the air. For 3 s he rains poisoned bolts on every enemy below, then crashes back down into Snik’s hands, throwing back everything close. Extra projectiles add bolts to the rain.',
    key: 'toss',
    from: BOWS.up,
    shot: 'bolt',
  }),
  // ------------------------------------------------------------------ Coil
  // A trampoline set down under her (`ab.pad`). Whatever walks onto it is thrown into the air,
  // and again each time it comes down on it: a staircase to stomp up, and a stomp on an enemy
  // still in the air counts double (stomp.js). It throws Coil back up too, and as it is not the
  // ground, her stomp chain goes on. The HUD's gauge is her chain's stacks.
  trampoline: {
    id: 'trampoline',
    name: 'Trampoline',
    cd: 16,
    desc: 'Puts a trampoline under you for 8 s. Enemies that step on it are thrown into the air, a staircase to stomp up, and a stomp on one counts double. It throws you up too, without ending your stomp chain.',
    use(g, ab) {
      const p = g.pc.pos;
      const r = TRAMP_R * Math.sqrt(g.stats.size);
      const life = TRAMP_LIFE * g.stats.duration;
      ab.pad = { x: p.x, y: g.world.surfaceAt(p.x, p.z, p.y + 0.5), z: p.z, r, t: 0, life, give: 0, world: g.world };
      ab.t = life + 0.1;
      g.fx.ring(p.x, ab.pad.y + 0.2, p.z, 0.4, r, 0.35, TRAMP_COLOR, 'zthick');
      g.fx.dust(p.x, ab.pad.y + 0.1, p.z, 10, r, 0.6, 0.5, 0.5);
      g.audio.play('pad', 0.7, 0.8);
      g.audio.play('slam', 0.3, 1.6);
    },
    tick(g, ab, dt) {
      const pad = ab.pad;
      if (!pad || pad.world !== g.world) {
        ab.pad = null;
        ab.t = 0;
        return;
      }
      pad.t += dt;
      pad.give = Math.max(0, pad.give - dt * 5);
      if (pad.t >= pad.life) {
        g.fx.burst(pad.x, pad.y + 0.3, pad.z, TRAMP_COLOR, 14, 4, 0.4, 6, 1.5, 0.3);
        ab.pad = null;
        ab.t = 0;
        return;
      }
      // whatever walks onto it (and not what flies over it) is thrown into the air
      g.enemies.forRadius(pad.x, pad.z, pad.r, (e) => {
        if (e.boss || e.remote || e.type.fly || e.vy > 0 || e.climbT > 0 || Math.abs(e.y - pad.y) > 0.4) return;
        e.vy = TRAMP_TOSS * (0.85 + Math.random() * 0.3);
        e.tossed = true;
        pad.give = 1;
        if (Math.random() < 0.4) g.fx.dust(e.x, pad.y + 0.2, e.z, 2, 0.6, 0.5, 0.35, 0.3);
      });
    },
    /** Asked every tick she is on the ground (stomp.js): how fast it throws her up, if she is on it. */
    spring(g, ab) {
      const pad = ab.pad;
      if (!pad || pad.world !== g.world) return 0;
      const p = g.pc.pos;
      if (Math.hypot(g.world.wrapDx(p.x - pad.x), p.z - pad.z) > pad.r || Math.abs(p.y - pad.y) > 0.6) return 0;
      pad.give = 1;
      g.audio.play('pad', 0.45, 1.2);
      return TRAMP_BOUNCE;
    },
    /** Her stomp chain's stacks (stomp.js), glowing while she is on one. */
    gauge(g) {
      return { k: (g.stompStacks || 0) / STILTS.STACKS, live: (g.stompStacks || 0) > 0, low: false };
    },
    draw(g, ab, batch) {
      const pad = ab.pad;
      if (!pad || pad.world !== g.world) return;
      // it springs up out of the ground, sags when something lands on it, and folds away at the end
      const k = Math.min(1, pad.t / 0.2) * Math.min(1, (pad.life - pad.t) / 0.25);
      batch.add('trampoline', pad.x, pad.y, pad.z, pad.r, Math.max(0.05, k * (1 - pad.give * 0.25)), pad.r, 0, pad.t * 0.3, 0);
    },
  },
  // ------------------------------------------------------------------ Hush
  // Natter (natter.js) delivers the punchline: everything hunting him, all that is within
  // NATTER.HECKLE of him, is stunned with laughter and takes a heavy hit, and then he snaps back to
  // her arm. With him on her arm he tells it to what is close round her instead. Broken, he cannot
  // tell it at all. The HUD's gauge is his health, and how far he is from mended while broken.
  punchline: {
    id: 'punchline',
    name: 'Punchline',
    cd: 12,
    desc: 'Natter delivers the punchline: everything hunting him is stunned with laughter for 2 s and takes a heavy hit, and he snaps back to your arm. On your arm he tells it to what is close round you. Not while he is broken.',
    use(g, ab) {
      const n = natterOf(g);
      if (n.state === 'broken') return false;
      const out = isOut(n);
      const p = g.pc.pos;
      const x = out ? n.x : p.x;
      const y = out ? n.y - NATTER.SEAT : p.y;
      const z = out ? n.z : p.z;
      const R = (out ? NATTER.HECKLE : PUNCH_NEAR) * Math.sqrt(g.stats.size);
      const dmg = power(g, 34, 5.5);
      const stun = PUNCH_STUN * g.stats.duration;
      let laughs = 0;
      g.enemies.forRadius(x, z, R, (e) => {
        if (Math.abs(e.y - y) > 6) return;
        if (!e.boss) e.stunT = Math.max(e.stunT || 0, stun);
        g.hitEnemy(e, dmg, ab.stat, 0, 0, 0);
        if (e.alive && laughs++ < 8) g.fx.number(e.x, e.y + e.h + 0.5, e.z, HA[laughs % HA.length], 0, '#ffe14a');
      });
      n.talk = 0.8;
      g.fx.ring(x, y + 0.3, z, 0.5, R, 0.45, 0xffe14a, 'zthick');
      g.fx.burst(x, y + 1, z, 0xffe14a, 16, 5, 0.5, -2, 2, 0.3);
      if (out) recall(g);
      g.camShake(0.2);
      g.audio.play('shrine', 0.5, 1.4);
      g.audio.play('slam', 0.4, 1.3);
    },
    /** Natter's health; broken, how far he is from mended. */
    gauge(g) {
      const n = natterOf(g);
      const broken = n.state === 'broken';
      return { k: broken ? 1 - n.t / NATTER.BREAK : n.hp / n.max, live: isOut(n), low: broken };
    },
  },
  // ------------------------------------------------------------------ Bobbin
  // She hauls on her thread (thread.js) and it reels her in, straight across, to its far end, which
  // closes whatever shape she had drawn: that pulls tight on everything in it, harder than a loop
  // she runs herself, and on whatever she was hauled through on the way. Nothing touches her while
  // she is reeled in, and she leaves it running. A wall in the way ends it there, and it pulls
  // tight all the same. `ab.reel` is { world, x, y, z (the far end), dx, dz (her way), d (how far is
  // left), t, stuck }. The HUD's gauge is how much thread is out, orange while there is too little.
  drawstring: {
    id: 'drawstring',
    name: 'Drawstring',
    cd: 10,
    desc: 'Haul on your thread: it reels you in to its far end, straight through the horde, and the shape you had drawn pulls tight behind you, 25% harder than a loop. Nothing can touch you on the way. Needs 9 m of thread out.',
    use(g, ab) {
      if (threadOut(g) < THREAD.REEL_MIN) return false; // the gauge shows it (low)
      const th = threadOf(g);
      const far = th.pts[0];
      const p = g.pc.pos;
      const d = Math.hypot(far.x - p.x, far.z - p.z) || 1;
      ab.reel = { world: g.world, x: far.x, y: far.y, z: far.z, dx: (far.x - p.x) / d, dz: (far.z - p.z) / d, d, t: 0, stuck: 0 };
      th.held = true;
      ab.t = THREAD.REEL_TIME + 1; // the tick ends it
      g.pc.bounce(3);
      g.fx.ring(p.x, p.y + 0.3, p.z, 0.4, 2.2, 0.25, THREAD_COLOR, 'zthick');
      g.audio.play('hook', 0.5, 1.3);
    },
    tick(g, ab, dt) {
      const r = ab.reel;
      const pc = g.pc;
      const p = pc.pos;
      if (!r || r.world !== g.world || g.downed || (g.cheats && g.cheats.noclip)) {
        // a new stage, or out of the fight: let go of it
        ab.reel = null;
        ab.t = 0;
        threadOf(g).held = false;
        return;
      }
      r.t += dt;
      const dx = r.x - p.x;
      const dz = r.z - p.z;
      const d = Math.hypot(dx, dz);
      // a wall she cannot be pulled through: no nearer than she was, for a few frames running
      r.stuck = r.d - d < 4 * dt && r.t > 0.05 ? r.stuck + 1 : 0;
      r.d = d;
      const past = dx * r.dx + dz * r.dz <= 0.6;
      if (d > 0.6 && !past) {
        r.dx = dx / d;
        r.dz = dz / d;
      }
      pc.dashT = -1;
      if (past || r.stuck > 4 || r.t >= THREAD.REEL_TIME) {
        const th = threadOf(g);
        const poly = th.pts.slice();
        poly.push({ x: p.x, y: g.world.surfaceAt(p.x, p.z, p.y + 0.5), z: p.z });
        pc.vel.x = r.dx * THREAD.REEL_EXIT;
        pc.vel.z = r.dz * THREAD.REEL_EXIT;
        pc.vel.y = Math.max(pc.vel.y, 0);
        pullTight(g, poly, THREAD.REEL_MUL, THREAD.REEL_PAD, ab.stat);
        th.held = false;
        cutThread(g);
        ab.reel = null;
        ab.t = 0;
        return;
      }
      g.invulnT = Math.max(g.invulnT, 0.25);
      pc.vel.x = r.dx * THREAD.REEL;
      pc.vel.z = r.dz * THREAD.REEL;
      // up or down to where the far end lies, a little over the ground
      pc.vel.y = clamp(((r.y + 0.3 - p.y) / Math.max(d, 1)) * THREAD.REEL, -20, 20);
      if (Math.random() < dt * 60) g.fx.puff(p.x, p.y + 0.5 + Math.random(), p.z, THREAD_COLOR, 0, 0.3, 0, 0.3, 0, 0.3);
    },
    /** How much of her thread is out. */
    gauge(g) {
      const out = threadOut(g);
      return { k: clamp(out / threadMax(g), 0, 1), live: threadOf(g).held, low: out < THREAD.REEL_MIN };
    },
    draw(g, ab, batch) {
      drawThread(g, batch, !ab.reel && ab.cd <= 0 && threadOut(g) >= THREAD.REEL_MIN);
      if (!ab.reel || ab.reel.world !== g.world) return;
      // the thread she hauls on, taut to its far end
      const p = g.pc.pos;
      const r = ab.reel;
      strand(batch, p.x, p.y + 1, p.z, r.x, r.y + 0.1, r.z, 0.07);
    },
  },
  // ------------------------------------------------------------------ Ruckus
  // For a few seconds the band plays itself: on every beat (beat.js) his drum thumps, a ring of
  // sound that hurts everything close; every move he makes rings out a note, whenever he makes it
  // (`band.solo`), though it earns no Groove; and the Groove he has does not fade. Started on the
  // beat, it runs longer. `ab.beat`
  // is the last beat it thumped on. The HUD's gauge is his Groove, lit for as long as a move made
  // now would be on the beat, so the bar blinks in time; `draw` puts the same thing at his feet, a
  // ring that closes on a smaller one as each beat comes.
  drumsolo: {
    id: 'drumsolo',
    name: 'Drum Solo',
    cd: 18,
    desc: 'For 5 s your drum thumps by itself on every beat, a ring of sound that hurts everything close. Every move you make rings out a note, in time or not, and your Groove does not fade. Start it on the beat and it lasts 7 s.',
    use(g, ab) {
      const b = bandOf(g);
      const on = judge(g).on;
      const t = (BEAT.SOLO + (on ? BEAT.SOLO_ON : 0)) * g.stats.duration;
      b.solo = t;
      b.idle = 0;
      ab.t = t;
      ab.beat = beatNo(g);
      const p = g.pc.pos;
      g.fx.ring(p.x, p.y + 0.3, p.z, 0.5, 5, 0.35, SOLO_COLOR, 'zthick');
      if (on) g.fx.number(p.x, p.y + 2.6, p.z, 'ON THE BEAT', 0, '#ffd24a');
      g.audio.play('crash', 0.5);
    },
    tick(g, ab) {
      const b = bandOf(g);
      if (b.solo <= 0 || g.downed) {
        b.solo = 0;
        ab.t = 0;
        return;
      }
      ab.t = Math.max(ab.t, b.solo); // the band's clock ends it, on a tick
      const i = beatNo(g);
      if (i === ab.beat) return;
      ab.beat = i;
      b.idle = 0;
      const p = g.pc.pos;
      ringOut(g, p.x, p.y, p.z, noteReach(g) * BEAT.SOLO_R, power(g, 9, 1.2), ab.stat, BEAT.KNOCK + 2, SOLO_COLOR);
      g.camShake(0.1);
    },
    /** His Groove, lit while a move made now would be on the beat. */
    gauge(g) {
      const b = bandOf(g);
      return { k: b.n / BEAT.MAX, live: judge(g).on, low: false };
    },
    draw(g, ab, batch) {
      if (g.downed) return;
      const b = bandOf(g);
      const p = g.pc.pos;
      const f = b.clock - Math.floor(b.clock); // how far through the beat: 0 as it falls
      const on = judge(g).on;
      const y = p.y + 0.07;
      const r = BEAT_RING + (1 - f) * 1.4;
      batch.add('zring', p.x, y, p.z, BEAT_RING, 1, BEAT_RING, 0, 0, 0, on ? 0xfff6c8 : 0x7a5c1c);
      batch.add('zring', p.x, y, p.z, r, 1, r, 0, 0, 0, b.solo > 0 ? SOLO_COLOR : on ? 0xfff6c8 : NOTE_COLOR);
    },
  },
};

// Drum Solo: the colour of its thumps, and how wide the ring at his feet is that the beat closes on (m)
const SOLO_COLOR = 0xff8a5c;
const BEAT_RING = 0.8;

// Trampoline: its radius (m, at size 1), how long it stays (s), how fast it throws an enemy up
// (m/s) and Coil (m/s: higher than a bounce pad), and the colour of its mat
const TRAMP_R = 3;
const TRAMP_LIFE = 8;
const TRAMP_TOSS = 12;
const TRAMP_BOUNCE = 14;
const TRAMP_COLOR = 0xd8344a;

// Punchline: how far round Hush it reaches with Natter on her arm (m, at size 1), how long the
// laughter lasts (s), and what the horde says
const PUNCH_NEAR = 6;
const PUNCH_STUN = 2;
const HA = ['HA!', 'HAHA', 'HA HA!', 'HEH', 'HAHAHA'];

// Anchor Line: how long a line out keeps the ability ticking (it is let go of long before), the
// colours of the steam and the line, and the fly-by cuts: how fast he has to be going on the line,
// how far round him they reach (m, at size 1), and how soon the same enemy can be cut again (s)
const LINE_LIVE = 1e6;
const STEAM = 0xf2f6fa;
const CABLE = 0x3a3f4a;
const CUT_SPEED = 10;
const CUT_R = 2.2;
const CUT_AGAIN = 0.4;
const _sight = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1 };
const _hit = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, box: null };
const _hit2 = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, box: null };

/** The anchor line's state for the stage being played; the steam tank lasts the run. */
function gear(g, ab) {
  if (!ab.tank) ab.tank = { steam: T.STEAM };
  if (ab.world !== g.world) {
    ab.world = g.world;
    ab.line = null;
    ab.cut = new Map();
    ab.hiss = 0;
  }
  return ab;
}

/**
 * The line of sight through the crosshair: from the point the chase camera turns round (scene.js:
 * ChaseCamera.update, which sits a little right of the hero and above his eyes) along the way it
 * looks. The camera is on this line behind the point, so what is in the middle of the screen is on it.
 */
function sight(g, out) {
  const cam = g.cam;
  const p = g.pc.pos;
  const pitch = cam.pitch || 0;
  const cp = Math.cos(pitch);
  out.dx = -Math.sin(cam.yaw) * cp;
  out.dy = Math.sin(pitch);
  out.dz = -Math.cos(cam.yaw) * cp;
  out.x = p.x + Math.cos(cam.yaw) * 0.55;
  out.y = p.y + (cam.eyeY || MOVE.EYE) + 0.35;
  out.z = p.z - Math.sin(cam.yaw) * 0.55;
  return out;
}

/** Let go of the line: off the hero, and the anchor wound back in to the gear. */
function letGo(g, st) {
  g.pc.unhook();
  if (st.line) st.line.back = true;
}

/** The anchor flying out: it spears every enemy it passes on the way, once each. */
function spear(g, ab, l, was) {
  const a = was;
  const b = l.run;
  if (b <= a) return;
  const mx = l.x0 + l.dx * ((a + b) / 2);
  const mz = l.z0 + l.dz * ((a + b) / 2);
  const dmg = power(g, 14, 2.2);
  g.enemies.forRadius(mx, mz, (b - a) / 2 + 1.5, (e) => {
    if (l.hit.has(e.id)) return;
    // the nearest point of this stretch of the flight to the enemy's middle
    const ex = e.x - l.x0;
    const ey = e.y + e.h * 0.5 - l.y0;
    const ez = e.z - l.z0;
    const along = clamp(ex * l.dx + ey * l.dy + ez * l.dz, a, b);
    const ox = ex - l.dx * along;
    const oy = ey - l.dy * along;
    const oz = ez - l.dz * along;
    if (Math.hypot(ox, oz) > e.r + 0.5 || Math.abs(oy) > e.h * 0.5 + 0.5) return;
    l.hit.add(e.id);
    g.hitEnemy(e, dmg, ab.stat, l.dx, l.dz, 3);
    g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0xfff0c8, 4, 4, 0.2, 4, 1, 0.18);
  });
}

/** On the line and going fast: his blades cut every enemy he flies past (each one again after a moment). */
function cuts(g, ab, st) {
  const pc = g.pc;
  const v = pc.vel;
  const sp = Math.hypot(v.x, v.y, v.z);
  if (sp < CUT_SPEED) return;
  const p = pc.pos;
  const R = CUT_R * Math.sqrt(g.stats.size);
  const dmg = power(g, 8, 1.4) * Math.min(2, sp / 14);
  const now = g.time;
  if (st.cut.size > 400) st.cut.clear();
  const yaw = Math.atan2(-v.x, -v.z);
  let any = false;
  g.enemies.forRadius(p.x, p.z, R, (e) => {
    if (Math.abs(e.y + e.h * 0.5 - (p.y + 0.9)) > e.h * 0.5 + 1.6) return;
    const last = st.cut.get(e.id);
    if (last !== undefined && now - last < CUT_AGAIN) return;
    st.cut.set(e.id, now);
    g.hitEnemy(e, dmg, ab.stat, v.x / sp, v.z / sp, 3);
    any = true;
  });
  if (any) {
    g.fx.slash(p.x, p.y + 0.9, p.z, yaw, R, 0xe8f4ff, Math.random() < 0.5 ? 0.6 : -0.6);
    g.audio.play('swing', 0.3, 1.5);
  }
}

// Cold Snap: how long the ice lasts and how long it takes to melt, how far and fast its own frozen
// wave runs and half its width (m, at size 1), how often the ice bites, how much faster Kai moves
// on it and how much less his slides slow, and how high over it a hop still counts as on it
const ICE_LIFE = 6;
const ICE_MELT = 0.6;
const ICE_LEAD = 18;
const ICE_SPEED_FRONT = 26;
const ICE_HALF = 1.4;
const ICE_TICK = 0.4;
const ICE_SPEED = 1.35;
const ICE_SLICK = 0.3;
const ICE_HOP = 2.5;
// Kai surfing it: each stretch laid under him starts this far behind him and reaches this far
// ahead (m); a new one starts when he has drifted off its line by this much of its half width,
// when the ground has left its slope by this much (m), or when it is this long (m); and when he
// slows, the ice he held stays this long (s) before it melts
const WAKE_BACK = 1;
const WAKE_LEAD = 0.8;
const WAKE_DRIFT = 0.35;
const WAKE_STEP = 0.3;
const WAKE_LEN = 12;
const WAKE_HOLD = 1;
// and all the while a frozen wave rides at the nose of his board, as wide as the ice: its middle
// this far ahead of him (m), with its back to the nose, and this tall and this long (the scale of
// the 'wave' model; the wave Cold Snap sends out is 1.1 both ways)
const BOW_AHEAD = 1.4;
const BOW_TALL = 0.75;
const BOW_LONG = 0.8;
// What it does to an enemy it reaches, as Tusk's charge does (gore.js): the enemy cannot hit back
// for this long (s; the boss is never dazed), and the wave can hit it again after this long (s). It
// is thrown out of his way to its own side, so that it ends up this far (m) out of reach of his
// line however much it weighs (or this far further out, if it was out of reach already), and on a
// little the way he is going: this much of the throw for every metre out to the side.
const BOW_DAZE = 0.5;
const BOW_AGAIN = 0.6;
const BOW_CLEAR = 0.5;
const BOW_ON = 0.4;

/** Cold Snap's ice on the stage being played. A new stage starts with none. */
function rink(g, ab) {
  if (ab.world !== g.world || !ab.trails) {
    ab.world = g.world;
    ab.trails = [];
    ab.fronts = [];
    ab.seen = new WeakSet();
    ab.wake = null;
    ab.surf = false;
    ab.bow = null;
  }
  return ab;
}

/**
 * A trail of ice that grows in the wake of wave `v`. It lies level at the height the wave started
 * from; `dy` is how much a trail rises per metre along it (only the ones Kai lays as he surfs slope).
 */
function trailOf(v) {
  return { src: v, x0: v.x0, z0: v.z0, y: v.y, dy: 0, dx: v.dx, dz: v.dz, half: v.half, len: Math.min(v.run, v.range), crest: false, seed: Math.random() * 100 };
}

/** The height of a trail's ice beside (x, z). */
function iceY(tr, x, z) {
  return tr.y + tr.dy * ((x - tr.x0) * tr.dx + (z - tr.z0) * tr.dz);
}

/**
 * Kai surfing his ice. A slide on it faster than his slides slow (his `freeSlide`, 17.5 m/s) starts
 * it; from then on the ice keeps freezing under him, a straight stretch at a time, along the way he
 * is going and down the slope he is on, and none of it melts, until he drops below that speed.
 * Higher over the ground than a hop he lays none, and picks it up again where he comes down.
 */
function surf(g, st) {
  const pc = g.pc;
  const v = pc.vel;
  const fast = g.stats.freeSlide;
  const hs = v ? Math.hypot(v.x, v.z) : 0;
  if (!(fast > 0) || hs <= fast || g.downed) {
    st.surf = false;
    st.wake = null;
    return;
  }
  if (!st.surf && !(pc.sliding && st.riding)) return;
  st.surf = true;
  st.t = Math.max(st.t, ICE_MELT + WAKE_HOLD);
  const p = pc.pos;
  const world = g.world;
  const ground = world.surfaceAt(p.x, p.z, p.y + 0.5);
  if (p.y - ground > ICE_HOP) {
    st.wake = null;
    return;
  }
  let tr = st.wake;
  if (tr && st.trails.includes(tr)) {
    const ax = p.x - tr.x0;
    const az = p.z - tr.z0;
    const along = ax * tr.dx + az * tr.dz;
    const keep =
      along > tr.len - WAKE_LEAD - 1 &&
      along < WAKE_LEN &&
      Math.abs(ax * tr.dz - az * tr.dx) < tr.half * WAKE_DRIFT &&
      Math.abs(ground - (tr.y + tr.dy * along)) < WAKE_STEP;
    if (keep) {
      tr.len = Math.max(tr.len, along + WAKE_LEAD);
      return;
    }
  }
  // a new stretch, from a little behind him (over the end of the last one) the way he is going,
  // sloped like the ground a metre either side of him; at the edge of a roof or a drop the two
  // sides disagree, and it takes the one he is still on
  const dx = v.x / hs;
  const dz = v.z / hs;
  const up = world.surfaceAt(p.x + dx, p.z + dz, p.y + 0.5) - ground;
  const back = ground - world.surfaceAt(p.x - dx, p.z - dz, p.y + 0.5);
  const slope = Math.abs(up - back) > 0.5 ? (Math.abs(up) < Math.abs(back) ? up : back) : (up + back) / 2;
  const dy = Math.max(-1.5, Math.min(1.5, slope));
  const half = ICE_HALF * Math.sqrt(g.stats.size);
  tr = { src: null, x0: p.x - dx * WAKE_BACK, z0: p.z - dz * WAKE_BACK, y: ground - dy * WAKE_BACK, dy, dx, dz, half, len: WAKE_BACK + WAKE_LEAD, crest: false, seed: Math.random() * 100 };
  st.wake = tr;
  st.trails.push(tr);
  if (st.trails.length > ICE_MAX) st.trails.splice(0, st.trails.length - ICE_MAX);
}

/**
 * The frozen wave at the nose of Kai's board (`st.bow`), there for as long as he surfs his ice and
 * it keeps freezing under him (`st.wake`). It rises as he starts, points the way he is going and
 * leans down the slope of the ice he is laying. It hits, chills and dazes each enemy it reaches,
 * and throws it out of his way to the side it was on (BOW_DAZE and the numbers after it say how
 * much), and it breaks when he slows below 17.5 m/s or jumps higher than a hop. `dy` is the slope
 * (m of rise a metre on). `hit` holds when (by `t`) it last hit each enemy.
 */
function bow(g, st, ab, dt) {
  const tr = st.wake;
  let b = st.bow;
  if (!tr) {
    if (b) {
      st.bow = null;
      g.fx.burst(b.x, b.y + 0.6, b.z, 0xe6fbff, 10, 3, 0.4, 2, 1.5, 0.3);
    }
    return;
  }
  const p = g.pc.pos;
  const v = g.pc.vel;
  const hs = Math.hypot(v.x, v.z);
  if (!b) b = st.bow = { x: 0, y: 0, z: 0, dx: 0, dz: 0, dy: 0, half: tr.half, t: 0, hit: new Map() };
  b.t += dt;
  b.dx = v.x / hs;
  b.dz = v.z / hs;
  b.dy = tr.dy;
  b.half = tr.half;
  b.x = p.x + b.dx * BOW_AHEAD;
  b.y = p.y + b.dy * BOW_AHEAD;
  b.z = p.z + b.dz * BOW_AHEAD;
  // what it reaches: anything from Kai himself out to its crest, across the width of it
  const dmg = power(g, 18, 3);
  g.enemies.forRadius(b.x, b.z, b.half + BOW_AHEAD + 1, (e) => {
    const last = b.hit.get(e.id);
    if ((last !== undefined && b.t - last < BOW_AGAIN) || Math.abs(e.y - b.y) > 3) return;
    const ex = e.x - b.x;
    const ez = e.z - b.z;
    const along = ex * b.dx + ez * b.dz;
    const across = ex * b.dz - ez * b.dx;
    if (along > BOW_LONG + e.r || along < -(BOW_AHEAD + e.r) || Math.abs(across) > b.half + e.r * 0.6) return;
    b.hit.set(e.id, b.t);
    // out to the side it was on: (b.dz, -b.dx) is the way `across` measures
    const s = across < 0 ? -1 : 1;
    if (e.boss) {
      g.hitEnemy(e, dmg, ab.stat, b.dx * 0.6 + b.dz * s * 0.8, b.dz * 0.6 - b.dx * s * 0.8, 6);
    } else {
      e.atkCd = Math.max(e.atkCd || 0, BOW_DAZE);
      // the throw is in metres: hitEnemy scales a knock by the hero's knockback and the enemy's
      // weight, so that is taken back out of it here
      const out = Math.max(BOW_CLEAR, e.r + MELEE.REACH + BOW_CLEAR - Math.abs(across));
      const kx = (b.dx * BOW_ON + b.dz * s) * out;
      const kz = (b.dz * BOW_ON - b.dx * s) * out;
      const k = Math.hypot(kx, kz);
      g.hitEnemy(e, dmg, ab.stat, kx / k, kz / k, (k * MELEE.KNOCK_FADE * e.mass) / g.stats.knockback);
    }
    chill(e, 1.5);
    g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0xe6fbff, 5, 4, 0.25, 4, 1, 0.2);
  });
  // spray off its crest
  if (Math.random() < dt * 24) {
    const s = (Math.random() - 0.5) * 2 * b.half;
    g.fx.puff(b.x - b.dz * s, b.y + 0.7 + Math.random() * 0.3, b.z + b.dx * s, 0xf2fcff, b.dx * 2, 1, b.dz * 2, 0.4, 0, 0.3);
  }
}

/** Freeze the wakes of the hero's Riptide waves that are not ice yet: the ones out now, and any sent since. */
function freeze(g, st) {
  const rip = g.run && g.run.weapons ? g.run.weapons.find((w) => w.def.id === 'riptide') : null;
  if (!rip || !rip.waves || rip.world !== g.world) return;
  for (const v of rip.waves) {
    if (st.seen.has(v)) continue;
    st.seen.add(v);
    st.trails.push(trailOf(v));
  }
  if (st.trails.length > ICE_MAX) st.trails.splice(0, st.trails.length - ICE_MAX);
}
const ICE_MAX = 40;

/** Whether (x, z) is on a trail, `pad` metres of slack at its sides; `melt` shrinks it as it melts. */
function onTrail(tr, x, z, pad, melt = 1) {
  const ax = x - tr.x0;
  const az = z - tr.z0;
  const along = ax * tr.dx + az * tr.dz;
  if (along < -0.3 || along > tr.len + 0.3) return false;
  return Math.abs(ax * tr.dz - az * tr.dx) <= tr.half * melt + pad;
}

/** Slow an enemy by half for `t` seconds, without easing a harder chill it already has. */
function chill(e, t) {
  e.slowMul = e.slowT > 0 ? Math.min(e.slowMul, 0.5) : 0.5;
  e.slowT = Math.max(e.slowT, t);
}

// Hog Launch and Hog Toss: how long the one thrown takes to go up, hangs there (at duration 1) and
// takes to come down (s), how high he goes (m), how often he shoots down a handful (s), at how many
// enemies at most and within how far of the hero (m, at size 1), how the shots fly (lobbed
// high, so that they come down steeply on the one they were aimed at and not on one in front of it:
// the pull on them, m/s², their time in the air, s, plus a little more for every metre away, and
// how far up the enemy they are aimed, which is a little high because the game's steps of gravity
// bring them down a little under the curve), how
// long their poison lasts (s), how far the crash throws enemies back (m) and the colour of the dirt
// kicked up
const HOG_RISE = 0.45;
const HOG_HANG = 3;
const HOG_FALL = 0.32;
const HOG_TOP = 3.8;
const HOG_BEAT = 0.25;
const HOG_SHOTS = 12;
const HOG_R = 13;
const HOG_FALL_G = 60;
const HOG_ARC = 0.6;
const HOG_ARC_M = 0.035;
const HOG_AIM = 0.7;
const HOG_POISON = 3;
const HOG_CRASH_R = 3.5;
const HOG_DIRT = 0x8a6a48;

/**
 * Hog Launch and Hog Toss: one of the two goes up, `o.key` metres over the other (`ab.perch`, Snik
 * over the saddle; `ab.toss`, Tusk over Snik's hands), which goes to the figure (main.js) and to
 * the weapon that shoots from up there (venom.js: perchOf; weapons.js: tossOf). While up there he
 * rains `o.shot`s on everything below, from `o.from` metres over the ground and the height he is
 * thrown, the enemies with the least of its poison in them first; then he comes crashing back
 * down. Its poison keeps `ab.t` running after he lands.
 */
function hogThrow(o) {
  return {
    id: o.id,
    name: o.name,
    cd: 18,
    desc: o.desc,
    use(g, ab) {
      if (ab.flying) return false;
      ab.flying = true;
      ab.fly = 0;
      ab.hang = HOG_HANG * g.stats.duration;
      ab.beat = HOG_RISE * 0.7;
      ab[o.key] = 0;
      ab.t = Math.max(ab.t, HOG_RISE + ab.hang + HOG_FALL + 0.05);
      const p = g.pc.pos;
      g.fx.burst(p.x, p.y + 0.3, p.z, HOG_DIRT, 16, 5, 0.5, 9, 3, 0.4);
      g.fx.ring(p.x, p.y + 0.15, p.z, 0.4, 2.6, 0.35, HOG_DIRT, 'zthick');
      g.camShake(0.25);
      g.audio.play('dashjump', 0.8, 0.7);
      g.audio.play('boom', 0.35, 1.4);
    },
    tick(g, ab, dt) {
      const left = tickVenom(g, ab, ab.stat, dt);
      if (ab.flying) {
        ab.fly += dt;
        const top = HOG_RISE + ab.hang;
        // up fast and slowing to the top, bobbing there, and dropping back faster and faster
        if (ab.fly < HOG_RISE) ab[o.key] = HOG_TOP * (1 - (1 - ab.fly / HOG_RISE) ** 2);
        else if (ab.fly < top) ab[o.key] = HOG_TOP + Math.sin((Math.PI * (ab.fly - HOG_RISE)) / ab.hang) * 0.3;
        else ab[o.key] = HOG_TOP * (1 - Math.min(1, (ab.fly - top) / HOG_FALL) ** 2);
        if (ab.fly >= HOG_RISE * 0.7 && ab.fly < top) {
          ab.beat -= dt;
          while (ab.beat <= 0) {
            ab.beat += HOG_BEAT;
            rain(g, ab, o);
          }
        }
        if (ab.fly >= top + HOG_FALL) {
          ab.flying = false;
          ab[o.key] = 0;
          crash(g, ab);
        }
      }
      // the poison goes on working after he has landed
      if (!ab.flying && left > 0) ab.t = Math.max(ab.t, left + TICK);
    },
    draw(g, ab, batch) {
      if (!ab.flying) return;
      // a ring on the ground round the hero: where the rain falls
      const p = g.pc.pos;
      const R = HOG_R * Math.sqrt(g.stats.size) * Math.min(1, ab.fly / HOG_RISE);
      batch.add('zring', p.x, g.world.surfaceAt(p.x, p.z, p.y + 0.5) + 0.12, p.z, R, 1, R, 0, g.time, 0, GREEN);
    },
  };
}

/** One handful of the rain (hogThrow `o`): a shot at each of the enemies below with the least of its poison in them. */
function rain(g, ab, o) {
  const p = g.pc.pos;
  const sy = p.y + o.from + ab[o.key];
  const list = [];
  g.enemies.forRadius(p.x, p.z, HOG_R * Math.sqrt(g.stats.size), (e, d) => list.push({ e, k: dosed(g, ab, e) * 100 + d }));
  if (!list.length) return;
  list.sort((a, b) => a.k - b.k);
  const n = Math.min(list.length, HOG_SHOTS + 2 * Math.max(0, Math.round(g.stats.count)));
  const dmg = power(g, 6, 0.6);
  const tick = power(g, 3, 0.35);
  const life = HOG_POISON * g.stats.duration;
  for (let i = 0; i < n; i++) {
    const e = list[i].e;
    // each from somewhere round his mouth (or Tusk's crossbows) as he spins
    const a = Math.random() * TAU;
    const sx = p.x + Math.cos(a) * 0.4;
    const sz = p.z + Math.sin(a) * 0.4;
    const dx = e.x - sx;
    const dy = e.y + e.h * HOG_AIM - sy;
    const dz = e.z - sz;
    const T = (HOG_ARC + Math.hypot(dx, dz) * HOG_ARC_M) / g.stats.projSpeed;
    g.proj.spawn({ kind: o.shot, x: sx, y: sy, z: sz, vx: dx / T, vy: (dy + 0.5 * HOG_FALL_G * T * T) / T, vz: dz / T, gravity: HOG_FALL_G, r: 0.35, damage: dmg, weapon: ab.stat, knock: 0.5, life: T + 0.4, scale: o.shot === 'dart' ? 1.1 : 1, onHit: (pr, hit) => dose(g, ab, hit, tick, life) });
  }
  g.audio.play('swing', 0.18, 2.6 + Math.random() * 0.5);
}

/** The one thrown lands back where he was: a thump that throws back everything close. */
function crash(g, ab) {
  const p = g.pc.pos;
  nova(g, ab, p.x, p.y, p.z, HOG_CRASH_R * Math.sqrt(g.stats.size), power(g, 18, 3), 10, HOG_DIRT);
  g.fx.burst(p.x, p.y + 0.4, p.z, HOG_DIRT, 22, 7, 0.5, 9, 3, 0.45);
  g.camShake(0.4);
  g.audio.play('slam', 0.8, 1.1);
}

// Fight Cloud: how far it looks for enemies, where it starts with none in sight, its radius at
// size 1, how long it lasts, how fast it tumbles after them, and how often it hits what is inside
const CLOUD_REACH = 18;
const CLOUD_AHEAD = 5;
const CLOUD_R = 2.4;
const CLOUD_LIFE = 4;
const CLOUD_SPEED = 7;
const CLOUD_BEAT = 0.2;

/** A number in 0..1 that is always the same for the same input. */
const hash = (v) => {
  const s = Math.sin(v * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

/** Fight Cloud's clouds on the stage being played. A new stage starts with none. */
function brawl(g, ab) {
  if (ab.world !== g.world || !ab.clouds) {
    ab.world = g.world;
    ab.clouds = [];
  }
  return ab;
}

// Ten Shadows: the beasts it calls, in turn; how long one takes to rise, how fast and far it
// charges, and how long it takes to sink again
const BEASTS = ['ox', 'wolf', 'nue'];
const BEAST_RISE = 0.35;
const BEAST_SPEED = 24;
const BEAST_RANGE = 26;
const BEAST_SINK = 0.3;

/** Ten Shadows' beasts on the stage being played. A new stage starts with none. */
function herd(g, ab) {
  if (ab.world !== g.world || !ab.beasts) {
    ab.world = g.world;
    ab.beasts = [];
  }
  return ab;
}

const RISE = 0.45; // seconds a shadow soldier takes to stand up
const SHADE_CD = 0.55; // seconds between a shadow soldier's cuts

/** Arise's state for the stage being played: where enemies fell, and the soldiers standing. A new stage starts it empty. */
function field(g, ab) {
  if (ab.world !== g.world || !ab.graves) {
    ab.world = g.world;
    ab.graves = [];
    ab.shades = [];
  }
  return ab;
}

/** Fresh ability state for a run. */
export function makeAbility(id) {
  const def = ABILITIES[id] || null;
  return { def, cd: 0, t: 0, acc: 0, n: 0, stat: { def: { id: id || 'ability', icon: '✦', name: def ? def.name : '' }, level: 0, dealt: 0, kills: 0, ability: true } };
}
