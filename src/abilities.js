// Hero abilities: one active skill per character, fired with the Ability key and then on cooldown.
// The game keeps the state in `g.ability`: { def, cd, t, acc, stat }.
//   cd    seconds until it can be used again
//   t     seconds an ongoing ability still has to run (its `tick` is called while t > 0)
//   stat  a weapon-shaped record ({ dealt, kills }) so ability damage shows in the damage table
// `use` returns false when the ability cannot fire right now (nothing is spent).
// An ability may also have `draw(g, ab, batch)`, and `onKill(g, ab, enemy)` for every enemy that dies.

import { TAU } from './util.js';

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
  // ------------------------------------------------------------------ Rook
  bulwark: {
    id: 'bulwark',
    name: 'Bulwark',
    cd: 20,
    desc: 'Slam the ground: a shockwave throws enemies back, and you take 60% less damage for 4 s.',
    use(g, ab) {
      const p = g.pc.pos;
      nova(g, ab, p.x, p.y, p.z, 7.5, power(g, 40, 6), 14, 0xd9b25a);
      g.fx.burst(p.x, p.y + 0.6, p.z, 0xd9b25a, 24, 9, 0.5);
      g.guardT = 4;
      g.camShake(0.45);
      g.audio.play('slam', 0.9);
    },
    draw(g, ab, batch) {
      if (g.guardT <= 0) return;
      const p = g.pc.pos;
      const y = g.world.surfaceAt(p.x, p.z, p.y + 0.5) + 0.14;
      const k = Math.min(1, g.guardT / 0.5);
      batch.add('zring', p.x, y, p.z, 1.5 * k, 1, 1.5 * k, 0, g.time * 2, 0, 0xd9b25a);
    },
  },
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
  // ------------------------------------------------------------------ Volt
  discharge: {
    id: 'discharge',
    name: 'Discharge',
    cd: 18,
    desc: 'A storm breaks over you: fourteen bolts strike nearby enemies, each bursting where it lands.',
    use(g, ab) {
      ab.t = 1.7;
      ab.acc = 0;
      g.audio.play('zap', 0.8, 0.7);
    },
    tick(g, ab, dt) {
      ab.acc += dt;
      const p = g.pc.pos;
      while (ab.acc >= 0.12) {
        ab.acc -= 0.12;
        const pool = [];
        g.enemies.forRadius(p.x, p.z, 22, (e) => pool.push(e));
        if (!pool.length) continue;
        const boss = pool.find((e) => e.boss);
        const e = boss && Math.random() < 0.4 ? boss : pool[Math.floor(Math.random() * pool.length)];
        const dmg = power(g, 24, 4);
        g.fx.bolt(e.x + (Math.random() - 0.5) * 4, e.y + 18, e.z + (Math.random() - 0.5) * 4, e.x, e.y + e.h * 0.5, e.z, 1.3, 0xf6e05e, 0.45);
        g.fx.ring(e.x, e.y + 0.2, e.z, 0.4, 2.8, 0.25, 0xf6e05e, 'zthick');
        g.enemies.forRadius(e.x, e.z, 2.8, (o) => g.hitEnemy(o, o === e ? dmg : dmg * 0.5, ab.stat, 0, 0, 0));
        g.audio.play('zap', 0.4);
      }
    },
  },
  // ------------------------------------------------------------------ Juno
  updraft: {
    id: 'updraft',
    name: 'Updraft',
    cd: 14,
    desc: 'Launch straight up, loose a ring of piercing arrows, and get your air jump and air dash back.',
    use(g, ab) {
      const pc = g.pc;
      if (pc.mantle) return false;
      const p = pc.pos;
      nova(g, ab, p.x, p.y, p.z, 4.5, power(g, 14, 2), 9, 0xe8d9a8);
      pc.vel.y = Math.max(pc.vel.y, 15);
      pc.onGround = false;
      pc.sliding = false;
      pc.airJumpsUsed = 0;
      pc.airDashesUsed = 0;
      pc.downDashUsed = 0;
      const dmg = power(g, 20, 3);
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        g.proj.spawn({ kind: 'arrow', x: p.x + Math.cos(a), y: p.y + 1.2, z: p.z + Math.sin(a), vx: Math.cos(a) * 44, vy: 2, vz: Math.sin(a) * 44, gravity: 5, r: 0.6, damage: dmg, weapon: ab.stat, pierce: Infinity, knock: 4, life: 1.1, scale: 1.3, color: 0xe8ffb0 });
      }
      g.audio.play('bow', 0.7, 0.8);
      g.audio.play('pad', 0.6);
    },
  },
  // ------------------------------------------------------------------ Moss
  bloom: {
    id: 'bloom',
    name: 'Bloom',
    cd: 24,
    desc: 'Grow a grove for 7 s. Standing in it mends 5% of your max HP a second; enemies inside are mired and stung.',
    use(g, ab) {
      const p = g.pc.pos;
      const y = g.world.surfaceAt(p.x, p.z, p.y + 0.5);
      g.zones.spawn({ type: 'grove', x: p.x, y, z: p.z, r: 6.5, life: 7 * g.stats.duration, heal: g.stats.maxHp * 0.05, damage: power(g, 5, 1), weapon: ab.stat });
      g.fx.ring(p.x, y + 0.2, p.z, 0.5, 6.5, 0.4, 0x9dff6a, 'zthick');
      g.audio.play('shrine', 0.7, 1.3);
    },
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
  // ------------------------------------------------------------------ Kiln
  eruption: {
    id: 'eruption',
    name: 'Eruption',
    cd: 18,
    desc: 'The ground around you bursts in a ring of blasts that leave it burning.',
    use(g, ab) {
      const p = g.pc.pos;
      const dmg = power(g, 50, 7);
      const size = g.stats.size;
      const n = 8;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const rr = i === n ? 0 : 6.2 * Math.sqrt(size);
        const x = p.x + Math.cos(a) * rr;
        const z = p.z + Math.sin(a) * rr;
        const y = g.world.surfaceAt(x, z, p.y + 2);
        g.zones.spawn({
          type: 'telegraph',
          friendly: true,
          x,
          y,
          z,
          r: 3.6 * size,
          life: 0.35 + i * 0.05,
          damage: dmg,
          weapon: ab.stat,
          onBlast: (zn) => {
            if (g.zones.count('flame') < 150) g.zones.spawn({ type: 'flame', x: zn.x, y: zn.y, z: zn.z, r: zn.r * 0.7, life: 4 * g.stats.duration, damage: dmg * 0.12, weapon: ab.stat, tick: 0.4 });
          },
        });
      }
      g.audio.play('fire', 0.8, 0.7);
    },
  },
  // ------------------------------------------------------------------ Nyx
  blink: {
    id: 'blink',
    name: 'Blink',
    cd: 10,
    desc: 'Step through the void up to 16 m the way you are looking, keeping your speed. A vortex is left where you stood.',
    use(g, ab) {
      const pc = g.pc;
      if (pc.mantle) return false;
      const p = pc.pos;
      const world = g.world;
      const fx = -Math.sin(g.cam.yaw);
      const fz = -Math.cos(g.cam.yaw);
      const ox = p.x;
      const oy = p.y;
      const oz = p.z;
      let to = null;
      // the farthest spot along the line that has room to stand
      for (let d = 16; d >= 3 && !to; d -= 1) {
        const x = ox + fx * d;
        const z = oz + fz * d;
        if (Math.hypot(x, z) > world.half - 18) continue;
        const y = Math.max(oy, world.surfaceAt(x, z, oy + 3)) + 0.05;
        if (world.isClear(x, y, z, 0.42, pc.height + 0.1)) to = { x, y, z };
      }
      if (!to) return false;
      const vx = pc.vel.x;
      const vy = pc.vel.y;
      const vz = pc.vel.z;
      pc.teleport(to.x, to.y, to.z);
      pc.vel.x = vx;
      pc.vel.y = Math.max(vy, 0);
      pc.vel.z = vz;
      if (to.y > world.surfaceAt(to.x, to.z, to.y + 0.5) + 0.3) pc.onGround = false;
      g.invulnT = Math.max(g.invulnT, 0.45);
      const gy = world.surfaceAt(ox, oz, oy + 0.5);
      g.zones.spawn({ type: 'vortex', x: ox, y: gy, z: oz, r: 4.8 * g.stats.size, life: 2.6 * g.stats.duration, damage: power(g, 6, 1.2), weapon: ab.stat, tick: 0.3, pull: 10 });
      g.fx.burst(ox, oy + 1, oz, 0xb97aff, 18, 6, 0.4);
      g.fx.burst(to.x, to.y + 1, to.z, 0xd9b8ff, 18, 6, 0.4);
      g.fx.bolt(ox, oy + 1, oz, to.x, to.y + 1, to.z, 0.5, 0xb97aff, 0.3);
      g.audio.play('airjump', 0.8, 0.6);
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
        st.shades.push({ x, y, z, yaw: g.cam.yaw, t: 0, life: life + i * 0.08, cd: 0, look: 0, lunge: 0, target: null, tid: 0, slot: (i / n) * TAU });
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
          s.cd = 0.55;
          s.lunge = 1;
          g.hitEnemy(e, dmg, ab.stat, dx / d, dz / d, 2);
          g.fx.slash(s.x, s.y + 1, s.z, s.yaw, 1.9, 0xb48aff, i & 1 ? 0.7 : -0.7);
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
        batch.add('shade', s.x - Math.sin(s.yaw) * l, s.y - (1 - k) * 0.5, s.z - Math.cos(s.yaw) * l, 1, Math.max(0.05, k), 1, -s.lunge * 0.3, s.yaw, 0);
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
      const edge = g.world.half ? g.world.half - 4 : Infinity;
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
        if (b.run >= BEAST_RANGE || Math.hypot(b.x, b.z) > edge) b.gone = 1e-6;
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
};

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
