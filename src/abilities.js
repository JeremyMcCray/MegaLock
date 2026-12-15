// Hero abilities: one active skill per character, fired with the Ability key and then on cooldown.
// The game keeps the state in `g.ability`: { def, cd, t, acc, stat }.
//   cd    seconds until it can be used again
//   t     seconds an ongoing ability still has to run (its `tick` is called while t > 0)
//   stat  a weapon-shaped record ({ dealt, kills }) so ability damage shows in the damage table
// `use` returns false when the ability cannot fire right now (nothing is spent).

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
};

/** Fresh ability state for a run. */
export function makeAbility(id) {
  const def = ABILITIES[id] || null;
  return { def, cd: 0, t: 0, acc: 0, n: 0, stat: { def: { id: id || 'ability', icon: '✦', name: def ? def.name : '' }, level: 0, dealt: 0, kills: 0, ability: true } };
}
