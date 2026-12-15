// Things lying around the map: XP gems, gold, power-ups, and the interactables
// (chests, shrines, idols, the peddler, pots, the boss gate).

import * as THREE from 'three';
import { GEO, P, T, merge } from './geo.js';
import { lit, glow, hooks, GLOW_ATTR, CONTACT } from './gfx.js';
import { TAU, clamp } from './util.js';
import { BOONS, RARITIES, rollItem, rollRarity } from './data.js';
import { weightedPick } from './util.js';

const GEM_CAP = 650;

export class Pickups {
  constructor(game) {
    this.g = game;
    this.gems = [];
    this.coins = [];
    this.powers = [];
  }

  clear() {
    this.gems.length = 0;
    this.coins.length = 0;
    this.powers.length = 0;
  }

  dropXp(x, y, z, value) {
    if (this.gems.length >= GEM_CAP) {
      // too many on the floor: fold the value into an existing gem instead of adding another
      this.gems[Math.floor(Math.random() * this.gems.length)].v += value;
      return;
    }
    const a = Math.random() * TAU;
    this.gems.push({ x, y: y + 0.5, z, vx: Math.cos(a) * 2.5, vy: 4 + Math.random() * 2, vz: Math.sin(a) * 2.5, v: value, home: false, rest: false, t: Math.random() * 6 });
  }

  dropGold(x, y, z, amount) {
    const a = Math.random() * TAU;
    this.coins.push({ x, y: y + 0.5, z, vx: Math.cos(a) * 3, vy: 5 + Math.random() * 2, vz: Math.sin(a) * 3, v: amount, home: false, rest: false, t: Math.random() * 6 });
  }

  dropPower(x, y, z, kind) {
    this.powers.push({ x, y: y + 0.8, z, kind, t: 0 });
  }

  magnetAll() {
    for (const g of this.gems) g.home = true;
    for (const c of this.coins) c.home = true;
  }

  /** Send every gem and coin within `r` of a point toward the player. */
  magnetNear(x, z, r) {
    const r2 = r * r;
    for (const g of this.gems) if ((g.x - x) ** 2 + (g.z - z) ** 2 < r2) g.home = true;
    for (const c of this.coins) if ((c.x - x) ** 2 + (c.z - z) ** 2 < r2) c.home = true;
  }

  stepList(list, dt, range, onCollect) {
    const g = this.g;
    const pl = g.pc.pos;
    const world = g.world;
    const pv = g.pc.hspeed;
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i];
      o.t += dt;
      const dx = pl.x - o.x;
      const dy = pl.y + 0.9 - o.y;
      const dz = pl.z - o.z;
      const d2 = dx * dx + dz * dz;
      if (!o.home && d2 < range * range && Math.abs(dy) < 9) o.home = true;
      if (o.home) {
        const d = Math.sqrt(d2 + dy * dy) || 0.001;
        const sp = 16 + pv * 1.2 + o.t * 2;
        o.x += (dx / d) * sp * dt;
        o.y += (dy / d) * sp * dt;
        o.z += (dz / d) * sp * dt;
        if (d < 1.0 + sp * dt) {
          onCollect(o);
          list[i] = list[list.length - 1];
          list.pop();
        }
      } else if (!o.rest) {
        o.vy -= 20 * dt;
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.z += o.vz * dt;
        const gy = world.surfaceAt(o.x, o.z, o.y + 1) + 0.45;
        if (o.y <= gy) {
          o.y = gy;
          o.rest = true;
        }
      }
    }
  }

  update(dt) {
    const g = this.g;
    const range = 4 * g.stats.pickup;
    this.stepList(this.gems, dt, range, (o) => g.gainXp(o.v));
    this.stepList(this.coins, dt, range, (o) => g.addGold(o.v));
    const pl = g.pc.pos;
    for (let i = this.powers.length - 1; i >= 0; i--) {
      const p = this.powers[i];
      p.t += dt;
      if (Math.hypot(pl.x - p.x, pl.z - p.z) < 1.8 && Math.abs(pl.y + 0.9 - p.y) < 2.5) {
        g.usePower(p.kind);
        this.powers.splice(i, 1);
      } else if (p.t > 60) this.powers.splice(i, 1);
    }
  }

  draw(batch) {
    for (let i = 0; i < this.gems.length; i++) {
      const o = this.gems[i];
      const c = o.v >= 50 ? 0xffc23a : o.v >= 12 ? 0xb97aff : o.v >= 3 ? 0x4fb0ff : 0x58e07a;
      const s = o.v >= 50 ? 1.7 : o.v >= 12 ? 1.35 : o.v >= 3 ? 1.1 : 0.85;
      batch.add('gem', o.x, o.y + Math.sin(o.t * 3) * 0.08, o.z, s, s, s, 0, o.t * 2, 0, c);
    }
    for (let i = 0; i < this.coins.length; i++) {
      const o = this.coins[i];
      batch.add('coin', o.x, o.y, o.z, 1, 1, 1, 0, o.t * 4, 0);
    }
    for (let i = 0; i < this.powers.length; i++) {
      const p = this.powers[i];
      const s = p.kind === 'heart' ? 0.55 : 1;
      batch.add('power', p.x, p.y + Math.sin(p.t * 3) * 0.15, p.z, s, s, s, 0, p.t * 2, 0, POWER_COLORS[p.kind]);
    }
  }
}

const BEAM_CHARGE = new THREE.Color(0x2fb8d9).multiplyScalar(0.7);
const BEAM_CHEST = new THREE.Color(0xffc23a).multiplyScalar(0.6);
const BEAM_PRIZE = new THREE.Color(0x4fe07a).multiplyScalar(0.7);
const BEAM_GATE = new THREE.Color(0xff4a5e).multiplyScalar(0.9);
const BEAM_PORTAL = new THREE.Color(0xb97aff).multiplyScalar(1.1);

export const POWER_COLORS = { magnet: 0x4fb0ff, blast: 0xff5a3c, tonic: 0x63d86b, frenzy: 0xffc23a, heart: 0xff4f6a };
export const POWER_NAMES = { magnet: 'MAGNET', blast: 'BLAST', tonic: 'TONIC', frenzy: 'FRENZY' };

// ------------------------------------------------------------------ interactables

// One lit material for every prop, a dulled copy for shrines that have been used up, and an
// unlit one for the pieces that float and shine above them.
const MAT = lit({ key: 'prop', ...hooks(GLOW_ATTR, CONTACT) });
const MAT_SPENT = lit({ key: 'propSpent', color: 0x8f8f96, ...CONTACT });
const FLOAT = glow({
  key: 'propFloat',
  power: 1.35,
  post: /* glsl */ `{
    vec3 fn_ = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
    float fr_ = 1.0 - abs(dot(fn_, normalize(cameraPosition - vWPos)));
    outgoingLight = outgoingLight * (0.6 + 0.75 * fr_) + vec3(0.9) * pow(1.0 - fr_, 3.0) * 0.5;
  }
`,
});

const RUNE_FRAG = /* glsl */ `
{
  // the gate's runes breathe
  outgoingLight *= 0.75 + 0.35 * sin(uTime * 2.2 + vWPos.y * 1.7);
}
`;
const PORTAL = {
  vertexPars: 'varying vec3 vLoc;\n',
  vertex: 'vLoc = position;\n',
  fragmentPars: 'varying vec3 vLoc;\n',
  albedo: /* glsl */ `
{
  vec2 q = vLoc.xy / vec2(2.15, 2.6);
  float rr = length(q);
  float ang = atan(q.y, q.x);
  float s1 = texture2D(uNoise, vec2(ang * 0.15915 + rr * 0.55 - uTime * 0.1, rr * 0.8 - uTime * 0.3)).g;
  float s2 = texture2D(uNoise, vec2(ang * 0.31831 - rr * 0.4 + uTime * 0.06, rr * 1.5 - uTime * 0.18)).r;
  float swirl = s1 * s2 * 2.4;
  float edge = max(abs(q.x), abs(q.y));
  float inside = 1.0 - smoothstep(0.86, 1.0, edge);
  float core = smoothstep(0.85, 0.0, rr);
  vec3 deep = vec3(0.16, 0.04, 0.42);
  vec3 mid = vec3(0.62, 0.3, 1.0);
  vec3 hot = vec3(1.0, 0.86, 1.0);
  diffuseColor.rgb = mix(deep, mid, smoothstep(0.25, 0.75, swirl)) + hot * (pow(swirl, 3.0) * 0.9 + core * core * 0.55) + mid * smoothstep(0.78, 0.98, edge) * 0.8;
  diffuseColor.a = inside * (0.82 + 0.18 * swirl);
}
`,
};

const geoCache = {};
/** { base, float?, runes? }: the lit body, the glowing piece that hovers and turns, gate runes. */
function geoFor(type) {
  if (geoCache[type]) return geoCache[type];
  const stone = 0x8b93a2;
  const stoneLt = 0xa5adbc;
  const stoneDk = 0x6a7180;
  const out = {};
  const ringOf = (n, r, fn) => {
    const a = [];
    for (let i = 0; i < n; i++) a.push(fn(Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r, (i / n) * TAU, i));
    return a;
  };
  switch (type) {
    case 'chest': {
      const wood = 0x8a5a2e;
      const brass = 0xd9b24a;
      out.base = [
        T(wood, 0, 0.36, 0, 1.16, 1.2, 0.62, 0.74, 0.78, { shade: [0.72, 1.05] }),
        T(0x9c6c38, 0, 0.8, 0, 1.24, 1.04, 0.26, 0.84, 0.6, { top: 0xb5803f }),
        P(GEO.box, brass, 0, 0.68, 0, 1.27, 0.05, 0.87),
        P(GEO.box, brass, 0.42, 0.37, 0, 0.11, 0.66, 0.82),
        P(GEO.box, brass, -0.42, 0.37, 0, 0.11, 0.66, 0.82),
        T(brass, 0.42, 0.805, 0, 0.12, 0.11, 0.28, 0.87, 0.63),
        T(brass, -0.42, 0.805, 0, 0.12, 0.11, 0.28, 0.87, 0.63),
        P(GEO.box, 0xffd76a, 0, 0.6, 0.4, 0.22, 0.26, 0.07, { glow: 0.45 }),
        P(GEO.box, 0x2a1a0a, 0, 0.58, 0.44, 0.05, 0.1, 0.02),
        ...[1, -1].flatMap((sx) => [1, -1].map((sz) => P(GEO.box, 0x4a3520, sx * 0.5, 0.03, sz * 0.3, 0.16, 0.08, 0.16))),
      ];
      break;
    }
    case 'charge':
      out.base = [
        P(GEO.cyl12, stoneDk, 0, -0.35, 0, 2.5, 1.0, 2.5, { shade: [0.65, 1.05] }),
        P(GEO.cyl12, stone, 0, 0.24, 0, 1.9, 0.2, 1.9),
        P(GEO.ring, 0x6ee7ff, 0, 0.345, 0, 1.56, 1.56, 1.2, { glow: 1.6 }, Math.PI / 2),
        T(0x5d6675, 0, 1.0, 0, 0.72, 0.46, 1.35, 0.72, 0.46, { top: stone }),
        P(GEO.box, stoneLt, 0, 1.72, 0, 0.62, 0.1, 0.62),
        ...ringOf(4, 0.34, (x, z) => P(GEO.cone4, stoneLt, x, 1.93, z, 0.15, 0.36, 0.15)),
        ...ringOf(4, 1.05, (x, z, a) => P(GEO.box, stone, x, 0.3, z, 0.3, 0.32, 0.3, { top: stoneLt }, 0, -a)),
      ];
      out.float = [
        P(GEO.oct, 0x6ee7ff, 0, 0, 0, 0.72, 1.3, 0.72, { top: 0xe6fdff }),
        ...ringOf(3, 0.78, (x, z, a, i) => P(GEO.oct, 0xa8f3ff, x, (i - 1) * 0.22, z, 0.16, 0.34, 0.16)),
      ];
      out.floatY = 2.75;
      break;
    case 'magnet': {
      const blue = 0x3f8fe0;
      out.base = [
        P(GEO.cyl12, stoneDk, 0, -0.3, 0, 1.9, 1.0, 1.9, { shade: [0.65, 1.05] }),
        P(GEO.cyl12, stone, 0, 0.27, 0, 1.4, 0.14, 1.4),
        P(GEO.box, blue, 0, 0.62, 0, 1.3, 0.42, 0.44, { shade: [0.8, 1.05] }),
        P(GEO.box, blue, 0.45, 1.35, 0, 0.4, 1.3, 0.44, { top: 0x6fb4ff }),
        P(GEO.box, blue, -0.45, 1.35, 0, 0.4, 1.3, 0.44, { top: 0x6fb4ff }),
        P(GEO.box, 0xf0f4f8, 0.45, 2.2, 0, 0.42, 0.42, 0.46, { glow: 0.45 }),
        P(GEO.box, 0xf0f4f8, -0.45, 2.2, 0, 0.42, 0.42, 0.46, { glow: 0.45 }),
        P(GEO.box, 0x2c5f9a, 0, 0.62, 0, 0.5, 0.44, 0.46),
      ];
      out.float = [P(GEO.oct, 0x58e07a, 0.5, 0, 0, 0.22, 0.32, 0.22), P(GEO.oct, 0x4fb0ff, -0.35, 0.12, 0.36, 0.2, 0.3, 0.2), P(GEO.cyl12, 0xffcf3f, -0.2, -0.1, -0.45, 0.24, 0.05, 0.24, null, Math.PI / 2)];
      out.floatY = 2.95;
      break;
    }
    case 'greed': {
      const gold = 0xf2b632;
      out.base = [
        P(GEO.box, 0x7a705c, 0, -0.2, 0, 1.4, 1.0, 1.4, { shade: [0.7, 1.05] }),
        T(0x8c826c, 0, 0.7, 0, 0.95, 0.72, 0.8, 0.95, 0.72, { top: 0xa59a82 }),
        ...ringOf(5, 0.56, (x, z, a, i) => P(GEO.cyl12, 0xffcf3f, x, 0.34 + (i % 2) * 0.06, z, 0.3, 0.07 + (i % 3) * 0.05, 0.3, { glow: 0.25 })),
        P(GEO.ico1, gold, 0, 1.75, 0, 1.15, 1.2, 1.05, { top: 0xffe07a, shade: [0.8, 1.15], glow: 0.1 }),
        P(GEO.box, 0xc98a1a, 0, 1.99, 0.4, 0.82, 0.12, 0.2, null, 0.2),
        P(GEO.oct, 0x4fe08a, 0.22, 1.83, 0.5, 0.2, 0.2, 0.12, { glow: 2 }),
        P(GEO.oct, 0x4fe08a, -0.22, 1.83, 0.5, 0.2, 0.2, 0.12, { glow: 2 }),
        P(GEO.box, 0x7a4a0a, 0, 1.5, 0.48, 0.52, 0.09, 0.1),
        ...[-0.18, -0.06, 0.06, 0.18].map((x) => P(GEO.box, 0xfff2c0, x, 1.5, 0.535, 0.08, 0.06, 0.02)),
        P(GEO.box, 0xd99a1a, 0.62, 1.75, 0, 0.14, 0.5, 0.3),
        P(GEO.box, 0xd99a1a, -0.62, 1.75, 0, 0.14, 0.5, 0.3),
        ...ringOf(5, 0.3, (x, z) => P(GEO.cone4, 0xffd24a, x, 2.46, z, 0.18, 0.42, 0.18, { glow: 0.2 })),
      ];
      out.float = [P(GEO.cyl12, 0xffcf3f, 0, 0, 0, 0.42, 0.07, 0.42, null, Math.PI / 2), P(GEO.cyl12, 0xfff2a0, 0, 0, 0, 0.28, 0.09, 0.28, null, Math.PI / 2)];
      out.floatY = 3.2;
      break;
    }
    case 'challenge': {
      const dark = 0x6a565e;
      out.base = [
        P(GEO.cyl12, dark, 0, -0.3, 0, 2.2, 1.0, 2.2, { shade: [0.65, 1.05] }),
        ...ringOf(6, 0.92, (x, z, a) => P(GEO.cone4, 0x4a3a42, x, 0.52, z, 0.3, 0.72, 0.3, null, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35)),
        T(0x8a2a2a, 0, 1.55, 0, 0.95, 0.36, 2.7, 0.95, 0.36, { top: 0xd0453c, shade: [0.7, 1.1] }),
        P(GEO.box, 0xe5e7eb, 0, 1.3, 0, 1.9, 0.12, 0.74, null, 0, 0, 0.62),
        P(GEO.box, 0xe5e7eb, 0, 1.3, 0, 1.9, 0.12, 0.74, null, 0, 0, -0.62),
        P(GEO.box, 0xff5a4a, 0.12, 2.1, 0.275, 0.1, 0.08, 0.03, { glow: 2 }),
        P(GEO.box, 0xff5a4a, -0.12, 2.1, 0.275, 0.1, 0.08, 0.03, { glow: 2 }),
        P(GEO.box, 0xff5a4a, 0.12, 2.1, -0.275, 0.1, 0.08, 0.03, { glow: 2 }),
        P(GEO.box, 0xff5a4a, -0.12, 2.1, -0.275, 0.1, 0.08, 0.03, { glow: 2 }),
      ];
      out.float = [P(GEO.oct, 0xff5a4a, 0, 0, 0, 0.44, 0.7, 0.44, { top: 0xffc0a8 })];
      out.floatY = 3.45;
      break;
    }
    case 'idol':
      out.base = [
        P(GEO.box, stoneDk, 0, -0.25, 0, 1.5, 1.0, 1.5, { shade: [0.65, 1.05] }),
        T(stone, 0, 1.3, 0, 0.95, 0.8, 2.1, 0.85, 0.7, { top: stoneLt, shade: [0.75, 1.08] }),
        P(GEO.box, stoneDk, 0, 1.98, 0.34, 0.84, 0.16, 0.2),
        T(0x7b8494, 0, 1.6, 0.4, 0.24, 0.14, 0.6, 0.2, 0.1),
        P(GEO.box, 0x63d86b, 0.2, 1.86, 0.37, 0.16, 0.09, 0.05, { glow: 2.2 }),
        P(GEO.box, 0x63d86b, -0.2, 1.86, 0.37, 0.16, 0.09, 0.05, { glow: 2.2 }),
        P(GEO.box, 0x565e6c, 0, 1.16, 0.405, 0.4, 0.07, 0.06),
        P(GEO.box, 0x7b8494, 0.5, 1.6, 0, 0.12, 0.7, 0.3),
        P(GEO.box, 0x7b8494, -0.5, 1.6, 0, 0.12, 0.7, 0.3),
        P(GEO.ico1, 0x5fa03c, 0.05, 2.36, -0.02, 0.92, 0.3, 0.8, { top: 0x8ec84e }),
        P(GEO.ico, 0x5fa03c, -0.4, 1.0, -0.3, 0.4, 0.3, 0.4),
        P(GEO.cyl12, stoneDk, 0, 0.36, 0.95, 0.62, 0.22, 0.62),
        P(GEO.cyl12, 0x3a4048, 0, 0.475, 0.95, 0.5, 0.02, 0.5),
      ];
      out.float = [P(GEO.oct, 0x63d86b, 0, 0, 0, 0.28, 0.4, 0.28, { top: 0xdcffe0 })];
      out.floatY = 0.9;
      out.floatZ = 0.95;
      break;
    case 'peddler': {
      const wood = 0x8a6238;
      const post = 0x5a3e24;
      out.base = [
        P(GEO.box, 0x6b4a2e, 0, -0.3, 0, 3.0, 0.9, 2.1, { shade: [0.65, 1.05] }),
        P(GEO.box, wood, 0, 0.62, 0.45, 2.3, 0.95, 0.8, { shade: [0.75, 1.05] }),
        P(GEO.box, 0xa97a48, 0, 1.12, 0.45, 2.5, 0.08, 0.95),
        ...[1, -1].flatMap((sx) => [P(GEO.box, post, sx * 1.2, 1.55, -0.7, 0.12, 2.8, 0.12), P(GEO.box, post, sx * 1.2, 1.4, 0.92, 0.12, 2.5, 0.12)]),
        ...[-2, -1, 0, 1, 2].map((i) => P(GEO.box, i % 2 ? 0xf2e6c8 : 0xc0444e, i * 0.54, 2.82, 0.1, 0.54, 0.08, 2.0, { shade: [0.85, 1.05] }, 0.19)),
        ...[-2, -1, 0, 1, 2].map((i) => P(GEO.cone4, i % 2 ? 0xf2e6c8 : 0xc0444e, i * 0.54, 2.53, 1.08, 0.4, 0.26, 0.1, null, Math.PI)),
        // the peddler: a cloak, a hood, two bright eyes
        T(0x3a3f58, 0, 1.1, -0.45, 0.95, 0.5, 1.5, 0.8, 0.45, { top: 0x525878, shade: [0.7, 1.05] }),
        P(GEO.ico1, 0x2e3248, 0, 2.02, -0.45, 0.62, 0.6, 0.62),
        P(GEO.box, 0x14151f, 0, 2.0, -0.2, 0.36, 0.3, 0.1),
        P(GEO.box, 0xffd76a, 0.09, 2.03, -0.145, 0.07, 0.05, 0.02, { glow: 2.4 }),
        P(GEO.box, 0xffd76a, -0.09, 2.03, -0.145, 0.07, 0.05, 0.02, { glow: 2.4 }),
        // wares
        P(GEO.ico, 0xffc83a, 0.7, 1.32, 0.45, 0.3, 0.3, 0.3, { glow: 0.5 }),
        P(GEO.oct, 0x4fb0ff, -0.6, 1.38, 0.45, 0.28, 0.4, 0.28, { glow: 1.2 }),
        P(GEO.cyl, 0xd0453c, 0.1, 1.29, 0.58, 0.16, 0.26, 0.16, { glow: 0.5 }),
        P(GEO.cyl, 0xe8e2d0, 0.1, 1.46, 0.58, 0.07, 0.1, 0.07),
        P(GEO.box, post, 0.95, 2.42, 1.0, 0.03, 0.36, 0.03),
        P(GEO.ico, 0xffd76a, 0.95, 2.16, 1.0, 0.24, 0.3, 0.24, { glow: 2.2 }),
        P(GEO.box, 0x7a5a36, -1.75, 0.38, 0.4, 0.7, 0.7, 0.7, { shade: [0.75, 1.05] }, 0, 0.3),
        P(GEO.box, 0x8a6a40, -1.7, 0.95, 0.38, 0.46, 0.44, 0.46, null, 0, -0.2),
      ];
      break;
    }
    case 'gate': {
      const dark = 0x3a3148;
      const mid = 0x4a4060;
      const lite = 0x5e5278;
      out.base = [
        P(GEO.cyl12, dark, 0, -0.8, 0, 7.4, 2.0, 7.4, { shade: [0.55, 1.05] }),
        P(GEO.cyl12, mid, 0, 0.26, 0, 6.2, 0.14, 6.2),
        ...ringOf(10, 3.35, (x, z, a) => P(GEO.box, mid, x, 0.36, z, 0.5, 0.36, 0.5, { top: lite }, 0, -a)),
        ...[1, -1].flatMap((s) => [
          P(GEO.box, dark, s * 2.7, 0.6, 0, 1.7, 0.6, 1.7),
          T(mid, s * 2.7, 3.2, 0, 1.3, 0.95, 4.7, 1.3, 0.95, { top: lite, shade: [0.7, 1.1] }),
          P(GEO.box, lite, s * 2.7, 3.5, 0, 1.2, 0.22, 1.2),
          P(GEO.box, lite, s * 2.7, 1.5, 0, 1.36, 0.22, 1.36),
          P(GEO.cone4, lite, s * 3.35, 6.95, 0, 0.75, 1.7, 0.75, { top: 0x7a6c98 }, 0, 0, -s * 0.5),
        ]),
        T(dark, 0, 5.95, 0, 7.2, 6.4, 0.9, 1.5, 1.2, { top: mid }),
        T(lite, 0, 6.0, 0, 1.2, 1.7, 1.15, 1.62, 1.44),
        P(GEO.box, mid, 0, 6.48, 0, 5.4, 0.2, 0.9),
      ];
      out.runes = [
        P(GEO.oct, 0xffffff, 0, 6.02, 0.78, 0.5, 0.62, 0.2),
        P(GEO.oct, 0xffffff, 0, 6.02, -0.78, 0.5, 0.62, 0.2),
        ...[1, -1].flatMap((s) =>
          [0, 1, 2].flatMap((i) => [
            P(GEO.box, 0xffffff, s * 2.7, 1.95 + i * 0.5, 0.62 - i * 0.025, 0.34 - i * 0.04, 0.12, 0.05),
            P(GEO.box, 0xffffff, s * 2.7, 1.95 + i * 0.5, -0.62 + i * 0.025, 0.34 - i * 0.04, 0.12, 0.05),
            P(GEO.box, 0xffffff, s * 2.7, 2.2 + i * 0.5, 0.61 - i * 0.025, 0.06, 0.3, 0.05),
            P(GEO.box, 0xffffff, s * 2.7, 2.2 + i * 0.5, -0.61 + i * 0.025, 0.06, 0.3, 0.05),
          ]),
        ),
      ];
      break;
    }
    default:
      // pot
      out.base = [
        P(GEO.ico1, 0xc0703c, 0, 0.42, 0, 0.84, 0.8, 0.84, { top: 0xdc8e54, shade: [0.72, 1.1] }),
        P(GEO.cyl12, 0xf2e2c0, 0, 0.5, 0, 0.86, 0.07, 0.86),
        P(GEO.cyl, 0xa85c30, 0, 0.82, 0, 0.44, 0.12, 0.44),
        P(GEO.cyl, 0xdc8e54, 0, 0.9, 0, 0.56, 0.06, 0.56),
        P(GEO.cyl, 0x2a1a12, 0, 0.925, 0, 0.42, 0.02, 0.42),
      ];
  }
  for (const k of ['base', 'float', 'runes']) if (out[k]) out[k] = merge(out[k]);
  return (geoCache[type] = out);
}

// What the interact key does at each object; promptFor puts the bound key's name in front.
const PROMPTS = {
  magnet: 'Magnet shrine: pull in every gem and coin',
  greed: 'Gilded idol: +20% gold, enemies +5% tougher',
  challenge: 'Challenge shrine: summon elites for a prize',
  idol: 'Old idol: take a gift',
  peddler: 'Trade with the peddler',
};

export class Interactables {
  constructor(game, scene) {
    this.g = game;
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.list = [];
    this.pots = [];
    this.potMesh = null;
    this.gate = null;
    this.chestsOpened = 0;
    this.focus = null;
  }

  clear() {
    this.scene.remove(this.group);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.list.length = 0;
    this.pots.length = 0;
    this.gate = null;
    this.focus = null;
  }

  build(world) {
    this.clear();
    const potSites = [];
    for (const s of world.sites) {
      if (s.type === 'pad') continue;
      if (s.type === 'pot') {
        potSites.push(s);
        continue;
      }
      this.add(s.type, s.x, s.y, s.z, s);
    }
    // pots are many and identical: one instanced mesh, hidden by zero-scaling when broken
    this.potMesh = new THREE.InstancedMesh(geoFor('pot').base, MAT, Math.max(1, potSites.length));
    this.potMesh.castShadow = true;
    this.potMesh.receiveShadow = true;
    this.potMesh.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const sc = new THREE.Vector3();
    const at = new THREE.Vector3();
    potSites.forEach((s, i) => {
      // no two quite alike
      const h = Math.abs(Math.sin(s.x * 12.9898 + s.z * 78.233) * 43758.5453) % 1;
      m.compose(at.set(s.x, s.y - 0.03, s.z), q.setFromAxisAngle(up, h * TAU), sc.set(0.9 + h * 0.3, 0.85 + ((h * 7) % 1) * 0.35, 0.9 + h * 0.3));
      this.potMesh.setMatrixAt(i, m);
      this.pots.push({ x: s.x, y: s.y, z: s.z, i, alive: true });
    });
    this.potMesh.count = potSites.length;
    this.group.add(this.potMesh);
  }

  add(type, x, y, z, site = {}) {
    const geo = geoFor(type);
    const mesh = new THREE.Mesh(geo.base, MAT);
    mesh.position.set(x, y, z);
    mesh.rotation.y = type === 'gate' ? Math.atan2(-x, -z) : (x * 13.7 + z * 7.3) % TAU;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const o = { type, x, y, z, mesh, used: false, charge: 0, uses: 0, high: !!site.high, free: !!site.free, t: (x * 3.1 + z * 1.7) % 6, r: type === 'gate' ? 5 : type === 'charge' ? 4.2 : 2.8 };
    if (geo.float) {
      o.float = new THREE.Mesh(geo.float, FLOAT);
      o.floatY = geo.floatY;
      o.float.position.set(0, geo.floatY, geo.floatZ || 0);
      mesh.add(o.float);
    }
    if (geo.runes) {
      o.runeMat = glow({ key: 'gateRunes', vertexColors: false, color: 0xff4a5e, power: 2.4, post: RUNE_FRAG });
      const runes = new THREE.Mesh(geo.runes, o.runeMat);
      mesh.add(runes);
    }
    if (type === 'chest' && !o.high && !o.free) o.cost = true;
    if (type === 'gate') this.gate = o;
    this.list.push(o);
    return o;
  }

  chestCost() {
    return Math.round(18 * Math.pow(1.32, this.chestsOpened));
  }

  promptFor(o) {
    const g = this.g;
    if (o.type === 'charge') return 'Stand in the ring to charge the shrine';
    let what;
    if (o.type === 'chest') what = o.cost ? `Open chest (${this.chestCost()} gold)` : 'Open prize chest (free)';
    else if (o.type === 'gate') {
      if (o.portal) what = `Enter the portal to ${g.nextStageName()}`;
      else if (g.enemies.boss) return null;
      else what = 'Summon the stage boss';
    } else if (o.type === 'greed' && o.uses >= 3) return null;
    else what = PROMPTS[o.type];
    return what ? `${g.input.label('interact')}  ${what}` : null;
  }

  update(dt) {
    const g = this.g;
    const pl = g.pc.pos;
    let best = null;
    let bestD = 1e9;
    for (const o of this.list) {
      o.t += dt;
      if (o.used) continue;
      const d = Math.hypot(pl.x - o.x, pl.z - o.z);
      const near = d < o.r && Math.abs(pl.y - o.y) < 4;
      if (o.type === 'charge') {
        // [MB] charge shrines: stay inside the ring while the horde tries to push you out
        if (near) o.charge += dt / 4.5;
        else o.charge = Math.max(0, o.charge - dt / 3);
        if (o.charge >= 1) {
          this.spend(o);
          g.audio.play('shrine', 0.7);
          g.offerBoons();
        }
      }
      if (o.float) {
        // the shining piece turns and bobs; a charging shrine spins up
        o.float.rotation.y += dt * (0.9 + o.charge * 7);
        o.float.position.y = o.floatY + Math.sin(o.t * 1.7) * 0.09;
      }
      if (near && d < bestD && this.promptFor(o)) {
        bestD = d;
        best = o;
      }
    }
    this.focus = best;

    // pots break when you run through them
    for (const p of this.pots) {
      if (!p.alive) continue;
      const dx = pl.x - p.x;
      const dz = pl.z - p.z;
      if (dx * dx + dz * dz < 1.7 && Math.abs(pl.y - p.y) < 2) this.breakPot(p);
    }
  }

  breakPot(p) {
    const g = this.g;
    p.alive = false;
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    this.potMesh.setMatrixAt(p.i, m);
    this.potMesh.instanceMatrix.needsUpdate = true;
    g.fx.burst(p.x, p.y + 0.5, p.z, 0xc9824a, 12, 5, 0.5);
    g.audio.play('pot', 0.5);
    const r = Math.random();
    if (r < 0.07) g.pickups.dropPower(p.x, p.y, p.z, weightedPick(Math.random, ['magnet', 'blast', 'tonic', 'frenzy'], (k) => (k === 'tonic' ? 2 : 1)));
    else if (r < 0.55) for (let i = 0; i < 3; i++) g.pickups.dropGold(p.x, p.y, p.z, 2 + Math.floor(Math.random() * 3));
    else for (let i = 0; i < 4; i++) g.pickups.dropXp(p.x, p.y, p.z, 1 + Math.floor(g.level / 6));
  }

  interact() {
    const g = this.g;
    const o = this.focus;
    if (!o || o.used) return;
    switch (o.type) {
      case 'chest': {
        if (o.cost) {
          const cost = this.chestCost();
          if (g.gold < cost) {
            g.ui.toast(`Need ${cost} gold`, '#ff8a8a');
            g.audio.play('denied', 0.5);
            return;
          }
          g.gold -= cost;
          this.chestsOpened++;
        }
        o.used = true;
        this.group.remove(o.mesh);
        g.fx.burst(o.x, o.y + 0.8, o.z, 0xffd54a, 26, 7, 0.7);
        g.audio.play('chest', 0.8);
        // bought chests hand over one item on the spot; prize chests let you choose
        if (o.cost) g.giveItem(rollItem(g.rnd, g.stats.luck, 0));
        else g.offerItems('Prize chest', 3, 1);
        break;
      }
      case 'magnet':
        this.spend(o);
        g.pickups.magnetAll();
        g.ui.toast('Everything on the floor is yours', '#4fb0ff');
        g.audio.play('shrine', 0.7);
        break;
      case 'greed':
        if (o.uses >= 3) return;
        o.uses++;
        g.greed++;
        g.ui.toast(`Greed ${g.greed}: +${g.greed * 20}% gold, enemies +${g.greed * 5}%`, '#ffc83a');
        g.audio.play('shrine', 0.7);
        if (o.uses >= 3) this.spend(o);
        break;
      case 'challenge': {
        this.spend(o);
        const n = 4 + g.stage;
        o.tag = { left: n, x: o.x, y: o.y, z: o.z };
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          g.enemies.spawn(i % 2 ? 'skitter' : 'grub', o.x + Math.cos(a) * 9, o.z + Math.sin(a) * 9, { elite: true, tag: o.tag });
        }
        g.ui.banner('CHALLENGE', 'Kill the elites for a prize chest.', '#ff5a5a');
        g.audio.play('roar', 0.6);
        break;
      }
      case 'idol':
        this.spend(o);
        g.audio.play('shrine', 0.7);
        g.offerItems('The idol offers a gift', 3, 1, null);
        break;
      case 'peddler':
        g.openShop(o);
        break;
      case 'gate':
        if (o.portal) g.nextStage();
        else if (!g.enemies.boss) g.summonBoss(o);
        break;
    }
  }

  /** A shrine that has given what it had goes dark: no glow, no floating piece. */
  spend(o) {
    o.used = true;
    o.mesh.material = MAT_SPENT;
    if (o.float) {
      o.mesh.remove(o.float);
      o.float = null;
    }
    this.g.fx.burst(o.x, o.y + (o.floatY || 1.5), o.z, 0xffffff, 14, 5, 0.5, 4, 2, 0.3);
  }

  /** Challenge shrine bookkeeping: called when a tagged elite dies. */
  taggedKill(tag) {
    tag.left--;
    if (tag.left > 0) return;
    const g = this.g;
    this.add('chest', tag.x + 2.5, tag.y, tag.z, { free: true });
    g.ui.toast('Challenge cleared: prize chest dropped', '#63d86b');
    for (let i = 0; i < 6; i++) g.pickups.dropXp(tag.x, tag.y, tag.z, 5 + g.level);
  }

  openPortal() {
    const o = this.gate;
    if (!o) return;
    o.portal = true;
    if (!Interactables.portalMat) Interactables.portalMat = glow({ key: 'portal', vertexColors: false, color: 0xffffff, power: 1.9, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...PORTAL });
    o.portalMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 5.2), Interactables.portalMat);
    o.portalMesh.position.y = 2.95;
    o.portalMesh.renderOrder = 4;
    o.mesh.add(o.portalMesh);
    if (o.runeMat) o.runeMat.color.set(0xb97aff);
  }

  draw(batch, time) {
    for (const o of this.list) {
      if (o.used) continue;
      if (o.type === 'charge') {
        batch.add('zring', o.x, o.y + 0.2, o.z, o.r, 1, o.r, 0, 0, 0, 0x2fb8d9);
        if (o.charge > 0) batch.add('zdisc', o.x, o.y + 0.22, o.z, o.r * o.charge, 1, o.r * o.charge, 0, 0, 0, 0x2fb8d9);
        batch.add('beam', o.x, o.y + 2.2, o.z, 1.1, 7 + o.charge * 8, 1.1, 0, 0, 0, BEAM_CHARGE);
      } else if (o.type === 'chest') {
        const c = o.cost ? 0x8a6a1a : 0x2f9a4a;
        const pulse = 1.3 + Math.sin(time * 3 + o.x) * 0.1;
        batch.add('zring', o.x, o.y + 0.15, o.z, pulse, 1, pulse, 0, 0, 0, c);
        batch.add('beam', o.x, o.y + 0.8, o.z, 0.9, 5.5, 0.9, 0, 0, 0, o.cost ? BEAM_CHEST : BEAM_PRIZE);
      } else if (o.type === 'gate') {
        batch.add('zring', o.x, o.y + 0.5, o.z, 5.2, 1, 5.2, 0, time * 0.4, 0, o.portal ? 0xb97aff : 0xb03a48);
        // the one thing every run has to find: a pillar of light you can see from across the crater
        batch.add('beam', o.x, o.y + 6.5, o.z, 3.4, 80, 3.4, 0, 0, 0, o.portal ? BEAM_PORTAL : BEAM_GATE);
      }
    }
  }
}

/** Three distinct charge-shrine boons, each with a rolled rarity. */
export function rollBoons(rnd, luck) {
  const pool = BOONS.slice();
  const out = [];
  for (let i = 0; i < 3; i++) {
    const b = weightedPick(rnd, pool, (x) => (x.weight === undefined ? 1 : x.weight));
    pool.splice(pool.indexOf(b), 1);
    const rarity = b.stat === 'count' ? RARITIES[3] : rollRarity(rnd, luck);
    const v = b.stat === 'count' ? b.v : b.v * rarity.mul;
    out.push({ boon: b, rarity, v });
  }
  return out;
}

