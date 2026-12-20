// Things lying around the map: XP gems, gold, power-ups, and the interactables
// (chests, shrines, idols, the peddler, pots, golden statues, the boss gate).

import * as THREE from 'three';
import { GEO, P, part, merge, lathe, sculpt, ell, cap, rbox, rcyl, torus, tube, both } from './geo.js';
import { lit, glow, ink, outline, hooks, GLOW_ATTR, CONTACT } from './gfx.js';
import { TAU, clamp } from './util.js';
import { BOONS, RARITIES, rollItem, rollRarity, statueBuff } from './data.js';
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
    if (g.world && g.world.ring) {
      // Halo World: what was dropped a lap ago lies where the hero is coming round to again
      const x = g.pc.pos.x;
      for (const list of [this.gems, this.coins, this.powers]) for (const o of list) o.x = g.world.near(o.x, x);
    }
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
const BEAM_RALLY = new THREE.Color(0x8cf0ff).multiplyScalar(1.25);
const ARROW_CHARGE = new THREE.Color(0x6ee7ff);
const ARROW_RALLY = new THREE.Color(0xc4f8ff).multiplyScalar(1.3);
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
const LINE = ink({ key: 'prop' });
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

/** The rally shrine's hoop: ring radius, tube radius, and how high its centre floats. */
export const HOOP = { R: 2.4, TUBE: 0.14, Y: 3.0 };

const geoCache = {};
const dim = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
const ringOf = (n, r, fn, turn = 0) => {
  const a = [];
  for (let i = 0; i < n; i++) a.push(fn(Math.cos((i / n) * TAU + turn) * r, Math.sin((i / n) * TAU + turn) * r, (i / n) * TAU + turn, i));
  return a;
};
/** A stone drum for a shrine to stand on. It goes well below the ground, so a slope never undercuts it. */
const drum = (r, top, color, light, depth = 0.95) =>
  lathe(
    [
      [r * 1.05, top - depth, dim(color, 0.55), 0],
      [r * 1.02, top - 0.14, color, 0],
      [r * 0.97, top - 0.03, light, 0],
      [r * 0.9, top, light, 0],
      [0, top, light, 0],
    ],
    22,
  );

/** { base, float?, runes? }: the lit body, the glowing piece that hovers and turns, gate runes. */
export function geoFor(type) {
  if (geoCache[type]) return geoCache[type];
  const stone = 0x8b93a2;
  const stoneLt = 0xa5adbc;
  const stoneDk = 0x6a7180;
  const out = {};
  // how finely the body is sculpted: grid size and blend radius, in metres
  let opts = { cell: 0.06, k: 0.03 };
  switch (type) {
    case 'chest': {
      const wood = 0x8a5a2e;
      const brass = 0xe0b84c;
      const lid = [0, 0, Math.PI / 2];
      const crisp = { k: 0.012, kc: 0.012 };
      out.base = [
        rbox(wood, 0, 0.35, 0, 0.58, 0.31, 0.38, { round: 0.07, shade: [0.72, 1.05] }),
        // the lid is a barrel lying on its side
        rcyl(0xa87440, 0, 0.64, 0, 0.3, 0.6, { rz: 0.4, rot: lid, round: 0.05, top: 0xc08c4a }),
        // brass straps over body and lid, and a band where the two meet
        ...[0.38, -0.38].flatMap((x) => [
          rbox(brass, x, 0.35, 0, 0.07, 0.325, 0.4, { round: 0.04, ...crisp }),
          rcyl(brass, x, 0.64, 0, 0.322, 0.07, { rz: 0.422, rot: lid, round: 0.03, ...crisp }),
        ]),
        rbox(0x5a3a1a, 0, 0.665, 0, 0.62, 0.022, 0.42, { paint: true, pad: 0.012 }),
        rbox(0xffd76a, 0, 0.6, 0.39, 0.12, 0.14, 0.055, { round: 0.045, glow: 0.45, ...crisp }),
        ell(0x2a1a0a, 0, 0.58, 0.447, 0.03, 0.05, 0.015, { detail: true }),
        ...[0.38, -0.38].flatMap((x) => [0.16, 0.5].flatMap((y) => [1, -1].map((s) => ell(0xfff0a8, x, y, s * 0.4, 0.032, 0.032, 0.022, { detail: true, level: 0 })))),
        ...[1, -1].flatMap((sx) => [1, -1].map((sz) => ell(0x4a3520, sx * 0.5, 0.05, sz * 0.3, 0.11, 0.08, 0.11, { detail: true }))),
      ];
      break;
    }
    case 'charge': {
      // A rally shrine is run through, so it is a hoop: a ring of light big enough to fly through,
      // afloat over a stone socket. The hoop turns to face whoever is coming, which sweeps a ball,
      // so the socket is a dish cut to that ball and nothing of the stone ever crosses the ring.
      const cyan = 0x6ee7ff;
      const pale = 0xa8f3ff;
      const { R, TUBE, Y } = HOOP;
      const ball = R + TUBE + 0.12;
      const dish = (rho) => Y - 0.09 - Math.sqrt(ball * ball - rho * rho) - 0.03; // 0.09: the hoop's bob
      opts = { cell: 0.065, k: 0.035 };
      out.base = [
        drum(1.5, 0.15, stoneDk, stone),
        lathe(
          [
            [1.22, 0.1, stoneDk, 0],
            [1.21, 0.34, stone, 0],
            [1.16, 0.43, stoneLt, 0],
            [1.06, 0.45, stoneLt, 0],
            [0.96, dish(0.96), stoneLt, 0],
            [0.9, dish(0.9), stoneLt, 0],
            [0.9, dish(0.9), cyan, 1.6],
            [0.6, dish(0.6), cyan, 1.6],
            [0.3, dish(0.3), pale, 2],
            [0, dish(0), 0xe6fdff, 2.2],
          ],
          32,
        ),
        // four prongs cup the hoop from below, lit at the tip
        ...ringOf(
          4,
          1,
          (x, z) => [
            tube(stone, [[x, 0.25, z], [x * 1.42, 0.38, z * 1.42], [x * 1.72, 0.78, z * 1.72]], [0.2, 0.14, 0.07], { top: stoneLt }),
            ell(cyan, x * 1.77, 0.8, z * 1.77, 0.085, 0.085, 0.085, { detail: true, glow: 2.2 }),
          ],
          0.785,
        ),
        ...ringOf(4, 1.3, (x, z, a) => rbox(stone, x, 0.3, z, 0.15, 0.2, 0.15, { round: 0.07, rot: [0, -a, 0], top: stoneLt })),
      ];
      // the hoop stands in its own xy plane and is flown through along z
      out.float = [
        part(new THREE.TorusGeometry(R, TUBE, 6, 64), cyan, 0, 0, 0, 1, 1, 1, 0, 0, 0, { top: 0xe6fdff }),
        part(new THREE.TorusGeometry(R - 0.34, 0.035, 4, 48), pale),
        // compass points on the quarters and beads between them, so its turning can be seen
        ...ringOf(12, R, (x, y, a, i) => (i % 3 ? P(GEO.oct, pale, x, y, 0, 0.24, 0.5, 0.24, null, 0, 0, a - Math.PI / 2) : P(GEO.oct, 0xe6fdff, x, y, 0, 0.36, 1.0, 0.36, null, 0, 0, a - Math.PI / 2))),
      ];
      out.floatY = Y;
      out.hoop = true;
      break;
    }
    case 'magnet': {
      const blue = 0x3f8fe0;
      const white = 0xf0f4f8;
      const U = [
        [0.45, 2.3, 0],
        [0.45, 1.25, 0],
        [0.34, 0.86, 0],
        [0, 0.68, 0],
        [-0.34, 0.86, 0],
        [-0.45, 1.25, 0],
        [-0.45, 2.3, 0],
      ];
      out.base = [
        drum(0.95, 0.2, stoneDk, stone),
        lathe(
          [
            [0.72, 0.15, stoneDk, 0],
            [0.71, 0.29, stone, 0],
            [0.67, 0.335, stoneLt, 0],
            [0.6, 0.34, stoneLt, 0],
            [0, 0.34, stoneLt, 0],
          ],
          22,
        ),
        // a horseshoe magnet stood on its bend
        ...tube(blue, U, 0.22, { k: 0.02 }),
        rbox(0x2c5f9a, 0, 0.5, 0, 0.3, 0.2, 0.27, { round: 0.1 }),
        ...both((s) => cap(white, s * 0.45, 1.98, 0, s * 0.45, 2.3, 0, 0.226, 0.226, { k: 0.01, kc: 0.01, glow: 0.45 })),
        rbox(white, 0, 2.62, 0, 1, 0.3, 0.5, { cut: true, k: 0.02, glow: 0.45 }),
        ...both((s) => ell(0x8fc4ff, s * 0.45, 1.5, 0.19, 0.05, 0.3, 0.05, { paint: true, pad: 0.03 })),
      ];
      out.float = [
        P(GEO.oct, 0x58e07a, 0.5, 0, 0, 0.22, 0.32, 0.22),
        P(GEO.oct, 0x4fb0ff, -0.35, 0.12, 0.36, 0.2, 0.3, 0.2),
        ell(0xffcf3f, -0.2, -0.1, -0.45, 0.13, 0.13, 0.035, { detail: true }),
      ];
      out.floatY = 2.95;
      break;
    }
    case 'greed': {
      const gold = 0xf2b632;
      const crown = 0xffd24a;
      out.base = [
        rbox(0x7a705c, 0, -0.2, 0, 0.7, 0.5, 0.7, { round: 0.1, shade: [0.7, 1.05] }),
        rbox(0x8c826c, 0, 0.7, 0, 0.475, 0.42, 0.475, { taper: [0.76, 0.76], round: 0.09, top: 0xa59a82 }),
        // a fat golden head with a miser's grin
        ell(gold, 0, 1.72, 0, 0.58, 0.6, 0.54, { top: 0xffe07a, shade: [0.8, 1.15], glow: 0.1 }),
        rbox(0xd99a1a, 0, 1.98, 0.4, 0.4, 0.07, 0.12, { round: 0.06, rot: [0.2, 0, 0] }),
        ell(0xe5a822, 0, 1.7, 0.55, 0.1, 0.15, 0.1),
        ...both((s) => ell(0xd99a1a, s * 0.6, 1.74, 0, 0.09, 0.26, 0.16)),
        ...both((s) => ell(0x7a4a0a, s * 0.21, 1.84, 0.5, 0.1, 0.075, 0.09, { cut: true, k: 0.03 })),
        rbox(0x5a3206, 0, 1.47, 0.5, 0.26, 0.05, 0.12, { cut: true, k: 0.02, round: 0.04 }),
        ...both((s) => ell(0x4fe08a, s * 0.21, 1.84, 0.44, 0.06, 0.05, 0.05, { detail: true, glow: 2 })),
        ...[-0.17, -0.057, 0.057, 0.17].map((x) => ell(0xfff2c0, x, 1.475, 0.435 - x * x, 0.047, 0.042, 0.03, { detail: true, level: 0 })),
        torus(crown, 0, 2.25, 0, 0.3, 0.075, { glow: 0.2 }),
        ...ringOf(5, 0.3, (x, z) => cap(crown, x, 2.27, z, x * 1.27, 2.66, z * 1.27, 0.085, 0.025, { glow: 0.2 }), 0.31),
        // coins heaped at its foot
        ...ringOf(7, 0.56, (x, z, a, i) => ell(0xffcf3f, x, 0.33 + (i % 3) * 0.045, z, 0.16, 0.045, 0.16, { detail: true, glow: 0.25, rot: [(i % 2) * 0.35, 0, (i % 3) * 0.2] }), 0.4),
      ];
      out.float = [ell(0xffcf3f, 0, 0, 0, 0.21, 0.21, 0.04, { detail: true }), ell(0xfff2a0, 0, 0, 0, 0.14, 0.14, 0.055, { detail: true })];
      out.floatY = 3.2;
      break;
    }
    case 'challenge': {
      const dark = 0x6a565e;
      const bone = 0xe5e7eb;
      const bit = { detail: true };
      // a skull over crossed bones, on the front and on the back
      const skull = (s) => [
        cap(bone, -0.5, 0.95, s * 0.445, 0.5, 1.62, s * 0.375, 0.05, 0.05, bit),
        cap(bone, 0.5, 0.95, s * 0.445, -0.5, 1.62, s * 0.375, 0.05, 0.05, bit),
        ...[1, -1].flatMap((x) => [ell(bone, x * 0.53, 0.92, s * 0.45, 0.085, 0.075, 0.07, bit), ell(bone, x * 0.53, 1.65, s * 0.375, 0.085, 0.075, 0.07, bit)]),
        ell(bone, 0, 1.99, s * 0.33, 0.2, 0.2, 0.17, { detail: true, level: 2 }),
        ell(bone, 0, 1.81, s * 0.39, 0.11, 0.1, 0.1, bit),
        ...[1, -1].map((x) => ell(0xff5a4a, x * 0.08, 2.01, s * 0.468, 0.048, 0.055, 0.035, { detail: true, glow: 2 })),
      ];
      opts = { cell: 0.07, k: 0.04 };
      out.base = [
        lathe(
          [
            [1.16, -0.85, dim(dark, 0.55), 0],
            [1.1, 0.0, dark, 0],
            [1.0, 0.14, dark, 0],
            [0.8, 0.2, 0x7a666e, 0],
            [0, 0.22, 0x7a666e, 0],
          ],
          22,
        ),
        rbox(0x8a2a2a, 0, 1.55, 0, 0.475, 1.35, 0.475, { taper: [0.38, 0.38], round: 0.1, top: 0xd0453c, shade: [0.7, 1.1] }),
        cap(0xd0453c, 0, 2.72, 0, 0, 3.12, 0, 0.19, 0.03, { top: 0xff7a5a }),
        ...ringOf(6, 1, (x, z) => cap(0x4a3a42, x * 0.8, 0.1, z * 0.8, x * 1.1, 0.96, z * 1.1, 0.16, 0.03, { top: dark }), 0.52),
        ...skull(1),
        ...skull(-1),
      ];
      out.float = [P(GEO.oct, 0xff5a4a, 0, 0, 0, 0.44, 0.7, 0.44, { top: 0xffc0a8 })];
      out.floatY = 3.6;
      break;
    }
    case 'idol': {
      const moss = 0x5fa03c;
      const hollow = 0x3a4048;
      opts = { cell: 0.065, k: 0.035 };
      out.base = [
        rbox(stoneDk, 0, -0.25, 0, 0.75, 0.5, 0.75, { round: 0.1, shade: [0.65, 1.05] }),
        // a long stone face: heavy brow, long nose, long ears
        rbox(stone, 0, 1.3, 0, 0.47, 1.06, 0.42, { taper: [0.84, 0.82], round: 0.17, top: stoneLt, shade: [0.75, 1.08] }),
        rbox(stoneDk, 0, 1.97, 0.31, 0.4, 0.09, 0.13, { round: 0.07 }),
        cap(0x7b8494, 0, 1.9, 0.38, 0, 1.42, 0.47, 0.075, 0.125),
        ...both((s) => rbox(0x7b8494, s * 0.47, 1.6, 0, 0.085, 0.36, 0.15, { round: 0.07 })),
        ...both((s) => ell(hollow, s * 0.2, 1.84, 0.4, 0.11, 0.07, 0.08, { cut: true, k: 0.03 })),
        rbox(hollow, 0, 1.17, 0.42, 0.2, 0.035, 0.07, { cut: true, k: 0.02, round: 0.03 }),
        ...both((s) => ell(0x63d86b, s * 0.2, 1.84, 0.325, 0.075, 0.045, 0.04, { detail: true, glow: 2.2 })),
        // moss has taken the crown of its head
        ell(moss, 0.05, 2.36, -0.02, 0.44, 0.15, 0.38, { top: 0x8ec84e, bump: [0.03, 9, 2] }),
        ell(moss, -0.42, 1.0, -0.3, 0.2, 0.15, 0.2, { top: 0x8ec84e }),
        ell(moss, 0.45, 0.3, 0.52, 0.24, 0.1, 0.2, { top: 0x8ec84e }),
        // the bowl offerings are left in
        rcyl(stoneDk, 0, 0.0, 0.95, 0.17, 0.3, { round: 0.06 }),
        rcyl(stoneDk, 0, 0.37, 0.95, 0.31, 0.12, { round: 0.08, top: stone }),
        ell(hollow, 0, 0.52, 0.95, 0.24, 0.1, 0.24, { cut: true, k: 0.02 }),
      ];
      out.float = [P(GEO.oct, 0x63d86b, 0, 0, 0, 0.28, 0.4, 0.28, { top: 0xdcffe0 })];
      out.floatY = 0.95;
      out.floatZ = 0.95;
      break;
    }
    case 'peddler': {
      const wood = 0x8a6238;
      const post = 0x5a3e24;
      const cloth = [0xc0444e, 0xf2e6c8];
      const cloak = 0x3a3f58;
      const bit = { detail: true };
      // the stall is big and plain: sculpted coarsely, with a chunky striped awning
      const stall = sculpt(
        [
          rbox(0x6b4a2e, 0, -0.3, 0, 1.5, 0.45, 1.05, { round: 0.1, shade: [0.65, 1.05] }),
          rbox(wood, 0, 0.6, 0.45, 1.15, 0.46, 0.4, { round: 0.08, shade: [0.75, 1.05] }),
          rbox(0xa97a48, 0, 1.11, 0.45, 1.27, 0.08, 0.5, { round: 0.06 }),
          ...both((s) => [cap(post, s * 1.2, 0.1, -0.7, s * 1.2, 2.98, -0.7, 0.075), cap(post, s * 1.2, 0.1, 0.92, s * 1.2, 2.62, 0.92, 0.075)]),
          ...[-2, -1, 0, 1, 2].flatMap((i) => {
            const c = cloth[Math.abs(i) % 2];
            return [rbox(c, i * 0.54, 2.82, 0.1, 0.275, 0.08, 1.02, { rot: [0.19, 0, 0], round: 0.07, k: 0.03, kc: 0.02, shade: [0.85, 1.05] }), ell(c, i * 0.54, 2.52, 1.1, 0.26, 0.17, 0.08, { k: 0.03, kc: 0.02 })];
          }),
          rbox(0x7a5a36, -1.75, 0.38, 0.4, 0.35, 0.35, 0.35, { rot: [0, 0.3, 0], round: 0.06, shade: [0.75, 1.05] }),
          rbox(0x8a6a40, -1.7, 0.95, 0.38, 0.23, 0.22, 0.23, { rot: [0, -0.2, 0], round: 0.05 }),
        ],
        { cell: 0.1, k: 0.04 },
      );
      opts = { cell: 0.06, k: 0.04 };
      out.base = [
        stall,
        // the peddler: a cloak, a hood, two bright eyes, hands on the counter
        cap(cloak, 0, 0.55, -0.45, 0, 1.72, -0.45, 0.46, 0.27, { top: 0x525878, shade: [0.7, 1.05] }),
        ell(0x2e3248, 0, 2.02, -0.45, 0.34, 0.35, 0.34),
        cap(0x2e3248, 0, 2.22, -0.52, 0, 2.5, -0.8, 0.17, 0.04),
        ell(0x14151f, 0, 2.0, -0.17, 0.21, 0.22, 0.19, { cut: true, k: 0.03 }),
        ...both((s) => [
          cap(cloak, s * 0.34, 1.55, -0.4, s * 0.42, 1.31, 0.12, 0.14, 0.11),
          ell(0xd9a877, s * 0.42, 1.27, 0.2, 0.085, 0.07, 0.1, bit),
          ell(0xffd76a, s * 0.09, 2.03, -0.31, 0.045, 0.035, 0.03, { detail: true, glow: 2.4 }),
        ]),
        // wares
        ell(0xffc83a, 0.7, 1.34, 0.45, 0.15, 0.15, 0.15, { detail: true, glow: 0.5 }),
        P(GEO.oct, 0x4fb0ff, -0.6, 1.41, 0.45, 0.28, 0.4, 0.28, { glow: 1.2 }),
        ell(0xd0453c, 0.1, 1.31, 0.66, 0.1, 0.12, 0.1, { detail: true, glow: 0.5 }),
        cap(0xe8e2d0, 0.1, 1.42, 0.66, 0.1, 1.5, 0.66, 0.035, 0.04, bit),
        cap(post, 0.95, 2.62, 1.02, 0.95, 2.3, 1.02, 0.015, 0.015, bit),
        ell(0xffd76a, 0.95, 2.16, 1.02, 0.12, 0.15, 0.12, { detail: true, glow: 2.2 }),
      ];
      break;
    }
    case 'gate': {
      const dark = 0x3a3148;
      const mid = 0x4a4060;
      const lite = 0x5e5278;
      opts = { cell: 0.13, k: 0.06 };
      out.base = [
        // the dais
        lathe(
          [
            [3.8, -1.8, dim(dark, 0.55), 0],
            [3.72, 0.02, dark, 0],
            [3.6, 0.17, mid, 0],
            [3.3, 0.2, mid, 0],
            [3.14, 0.2, mid, 0],
            [3.1, 0.3, lite, 0],
            [3.0, 0.335, lite, 0],
            [2.8, 0.34, mid, 0],
            [0, 0.34, mid, 0],
          ],
          44,
        ),
        ...ringOf(10, 3.38, (x, z, a) => rbox(mid, x, 0.38, z, 0.25, 0.2, 0.25, { round: 0.09, top: lite, rot: [0, -a, 0] })),
        // two pillars, horned, and the lintel across them
        ...both((s) => [
          rbox(dark, s * 2.7, 0.6, 0, 0.85, 0.32, 0.85, { round: 0.12 }),
          rbox(mid, s * 2.7, 3.2, 0, 0.65, 2.36, 0.65, { taper: [0.73, 0.73], round: 0.13, top: lite, shade: [0.7, 1.1] }),
          rbox(lite, s * 2.7, 1.5, 0, 0.7, 0.12, 0.7, { round: 0.08 }),
          rbox(lite, s * 2.7, 3.5, 0, 0.62, 0.12, 0.62, { round: 0.08 }),
          cap(lite, s * 2.95, 6.3, 0, s * 3.95, 7.75, 0, 0.38, 0.05, { top: 0x7a6c98 }),
        ]),
        rbox(dark, 0, 5.95, 0, 3.6, 0.46, 0.75, { taper: [0.89, 0.8], round: 0.14, top: mid }),
        rbox(lite, 0, 6.0, 0, 0.6, 0.58, 0.72, { taper: [1.42, 1.13], round: 0.1 }),
        rbox(mid, 0, 6.5, 0, 2.7, 0.11, 0.46, { round: 0.08 }),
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
    case 'statue': {
      // a little golden votary on a stone plinth, arms raised to the gem that holds its gift
      const gold = 0xe8a222;
      const goldLt = 0xffd45a;
      const goldDk = 0xb8761a;
      opts = { cell: 0.06, k: 0.03 };
      out.base = [
        rbox(stoneDk, 0, -0.15, 0, 0.42, 0.45, 0.42, { round: 0.06, shade: [0.7, 1.05] }),
        rbox(stone, 0, 0.34, 0, 0.47, 0.06, 0.47, { round: 0.04, top: stoneLt }),
        rbox(goldDk, 0, 0.12, 0, 0.43, 0.035, 0.43, { paint: true, pad: 0.012 }),
        rcyl(goldDk, 0, 0.43, 0, 0.34, 0.04, { round: 0.025, k: 0.01, kc: 0.01, top: gold }),
        // robe, head and a pointed hood
        cap(gold, 0, 0.5, 0, 0, 1.06, 0, 0.29, 0.16, { top: goldLt, shade: [0.68, 1.18], glow: 0.12 }),
        torus(goldDk, 0, 0.52, 0, 0.27, 0.045),
        ell(gold, 0, 1.27, 0.02, 0.16, 0.17, 0.16, { top: goldLt, glow: 0.12 }),
        cap(goldDk, 0, 1.3, -0.04, 0, 1.56, -0.12, 0.155, 0.03),
        ell(0x7a4a0a, 0, 1.25, 0.14, 0.1, 0.09, 0.05, { cut: true, k: 0.02 }),
        ...both((s) => ell(0xfff6c8, s * 0.05, 1.27, 0.12, 0.026, 0.022, 0.016, { detail: true, glow: 2 })),
        // arms raised in a V, hands cupped under the gem
        ...both((s) => tube(gold, [[s * 0.14, 0.98, 0.02], [s * 0.31, 1.22, 0.06], [s * 0.2, 1.52, 0.06]], [0.07, 0.06, 0.05], { top: goldLt })),
        ...both((s) => ell(goldLt, s * 0.17, 1.57, 0.06, 0.065, 0.06, 0.06)),
      ];
      // the gem bobs down between the cupped hands
      out.float = [P(GEO.oct, 0xffd45a, 0, 0, 0, 0.2, 0.32, 0.2, { top: 0xffffff })];
      out.floatY = 1.8;
      break;
    }
    default:
      // pot: thrown on a wheel
      out.base = [
        lathe(
          [
            [0.2, 0, 0x8f4f28, 0],
            [0.3, 0.06, 0xa85c30, 0],
            [0.4, 0.22, 0xc0703c, 0],
            [0.43, 0.36, 0xc87840, 0],
            [0.43, 0.4, 0xc87840, 0],
            [0.43, 0.4, 0xf2e2c0, 0],
            [0.425, 0.5, 0xf2e2c0, 0],
            [0.425, 0.5, 0xd28648, 0],
            [0.38, 0.64, 0xdc8e54, 0],
            [0.27, 0.76, 0xdc8e54, 0],
            [0.21, 0.82, 0xa85c30, 0],
            [0.22, 0.87, 0xdc8e54, 0],
            [0.28, 0.92, 0xe8a066, 0],
            [0.26, 0.945, 0xe8a066, 0],
            [0.2, 0.93, 0x2a1a12, 0],
            [0.17, 0.84, 0x1a0f0a, 0],
            [0, 0.84, 0x1a0f0a, 0],
          ],
          20,
        ),
      ];
  }
  // floating crystals and the gate's glyphs stay sharp-cut; bodies are sculpted
  if (out.base) out.base = sculpt(out.base, opts);
  if (out.float) out.float = sculpt(out.float, { detailLevel: 1 });
  if (out.runes) out.runes = merge(out.runes, { raw: true });
  return (geoCache[type] = out);
}

// The shrine circuit. Running through a rally shrine (type 'charge', from when they were stood
// in) pays its boon at once and starts a clock to the nearest one still lit. Get there inside par
// and that shrine's cards roll better; every leg made in a row raises them again. Too slow and
// the chain starts over, but a shrine always pays. All [TUNED], none of it by play.
// On a ring the clock runs instead to the next shrine round it, the way the hero is going, so a
// chain never sends them back the way they came (nextRally).
export const RALLY = {
  SPEED: 14, // m/s a leg is timed against, over the straight line between the two shrines
  GRACE: 1, // seconds on top of that, for whatever stands in the way
  LUCK: 0.45, // luck added to the boon roll for each leg in the chain
  FLOOR: [0, 0, 1, 1, 2, 3], // the lowest rarity a boon can roll, by legs in the chain
  REACH: 6, // metres above or below the shrine's foot that still count as through it (the hoop tops out at 5.6)
  SET_OFF: 5, // on a ring: metres past the start line before the chain follows the hero round that way
  SLACK: 10, // on a ring: a shrine up to this far behind the last one is beside it, so it still comes next
};

// A perfect rally: the last shrine on the stage, reached with every one of them in the same chain.
// It earns a fanfare (TUNES.fanfare in audio.js), a banner, and fireworks over the last hoop. [TUNED]
export const SWEEP = {
  SHOTS: 5, // fireworks
  FIRST: 0.38, // seconds before the first goes off: when the fanfare's chord lands
  GAP: 0.2, // seconds between them
  COLORS: [0xffd84a, 0x8cf0ff, 0xff7ad9, 0xc8ff3e], // gold, the rally's blue, pink, lime, in turn
};

/** Golden statues: how close (across the ground) and how far above or below one still runs into it. [TUNED] */
export const STATUE = { REACH: 1.35, HEIGHT: 2 };

/** Seconds allowed for a leg of this many metres. */
export const rallyPar = (dist) => dist / RALLY.SPEED + RALLY.GRACE;

/** The lowest rarity (an index into RARITIES) a shrine reached on a chain of this many legs can roll. */
export const rallyFloor = (chain) => RALLY.FLOOR[clamp(Math.floor(chain) || 0, 0, RALLY.FLOOR.length - 1)];

// chain: legs made in a row; target: the shrine the clock is running to, and toX its x on the lap
// the leg runs to (a ring moves every shrine to the lap nearest the hero, which may be behind);
// dir: on a ring, the way round the chain runs (+1, -1, or 0 until the hero sets off)
const newRally = () => ({ chain: 0, target: null, toX: 0, from: null, t: 0, par: 0, dir: 0 });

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
    this.rally = newRally();
    this.party = null; // a perfect rally's fireworks still to go off (sweep)
  }

  clear() {
    this.scene.remove(this.group);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.list.length = 0;
    this.pots.length = 0;
    this.gate = null;
    this.focus = null;
    this.rally = newRally();
    this.party = null;
  }

  build(world) {
    this.clear();
    const potSites = [];
    for (const s of world.sites) {
      if (s.type === 'pad') continue;
      if (s.type === 'gate' && this.g.vsMode === 'war') continue; // a Horde War has no boss to summon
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
    this.group.add(outline(this.potMesh, LINE));
  }

  add(type, x, y, z, site = {}) {
    const geo = geoFor(type);
    const mesh = new THREE.Mesh(geo.base, MAT);
    mesh.position.set(x, y, z);
    mesh.rotation.y = type === 'gate' ? Math.atan2(-x, -z) : (x * 13.7 + z * 7.3) % TAU;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(outline(mesh, LINE));
    const o = { type, x, y, z, mesh, used: false, uses: 0, high: !!site.high, free: !!site.free, t: (x * 3.1 + z * 1.7) % 6, r: type === 'gate' ? 5 : type === 'charge' ? 4.2 : 2.8 };
    if (geo.float) {
      o.float = new THREE.Mesh(geo.float, FLOAT);
      o.floatY = geo.floatY;
      o.float.position.set(0, geo.floatY, geo.floatZ || 0);
      o.hoop = !!geo.hoop;
      mesh.add(o.float);
    }
    if (geo.runes) {
      o.runeMat = glow({ key: 'gateRunes', vertexColors: false, color: 0xff4a5e, power: 2.4, post: RUNE_FRAG });
      const runes = new THREE.Mesh(geo.runes, o.runeMat);
      mesh.add(runes);
    }
    if (type === 'chest' && !o.high && !o.free) o.cost = true;
    if (type === 'gate') this.gate = o;
    if (type === 'statue') o.roll = site.roll ?? Math.random(); // one put down by hand rolls its own buff
    this.list.push(o);
    return o;
  }

  chestCost() {
    return Math.round(18 * Math.pow(1.32, this.chestsOpened));
  }

  promptFor(o) {
    const g = this.g;
    if (o.type === 'charge') return null; // nothing to press: running through it is enough
    let what;
    if (o.type === 'chest') what = o.cost ? `Open chest (${this.chestCost()} gold)` : 'Open prize chest (free)';
    else if (o.type === 'gate') {
      if (o.portal && g.coop && g.versus.coop.inPortal) return 'Waiting for your partner at the portal';
      else if (o.portal) what = `Enter the portal to ${g.nextStageName()}`;
      else if (g.enemies.boss) return null;
      else what = 'Summon the stage boss';
    } else if (o.type === 'greed' && o.uses >= 3) return null;
    else what = PROMPTS[o.type];
    return what ? `${g.input.label('interact')}  ${what}` : null;
  }

  update(dt) {
    const g = this.g;
    const pl = g.pc.pos;
    const ra = this.rally;
    if (ra.target) ra.t += dt;
    if (g.world && g.world.ring) {
      // Halo World: everything here is met again a lap on, so each stands at its copy nearest the
      // hero. Only the numbers move: the ring is drawn the same whichever lap a thing is on.
      for (const o of this.list) o.x = g.world.near(o.x, pl.x);
      for (const p of this.pots) p.x = g.world.near(p.x, pl.x);
      // the rally chain runs round the ring the way the hero is going: the side of the start line
      // they are on, counted in laps, so it turns only if they come all the way back past it
      const run = pl.x - g.world.spawn.x;
      if (Math.abs(run) > RALLY.SET_OFF) ra.dir = Math.sign(run);
    }
    let best = null;
    let bestD = 1e9;
    for (const o of this.list) {
      o.t += dt;
      if (o.used) continue;
      const d = Math.hypot(pl.x - o.x, pl.z - o.z);
      const near = d < o.r && Math.abs(pl.y - o.y) < 4;
      if (o.type === 'charge') {
        // a rally shrine is run through, not stood in: a hero coming over it off a kicker still counts
        if (d < o.r && Math.abs(pl.y - o.y) < RALLY.REACH && !g.downed) {
          this.reach(o);
          continue;
        }
      } else if (o.type === 'statue') {
        // a golden statue shatters when you run into it, like a pot
        if (d < STATUE.REACH && Math.abs(pl.y - o.y) < STATUE.HEIGHT && !g.downed) {
          this.breakStatue(o);
          continue;
        }
      }
      if (o.float) {
        if (o.hoop) {
          // a hoop swings round to face whoever is coming, so there is always a way through it, and
          // wheels about its own axis; the one the clock is running to wheels faster
          const turn = Math.atan2(pl.x - o.x, pl.z - o.z) - o.mesh.rotation.y - o.float.rotation.y;
          o.float.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
          o.float.rotation.z += dt * (o === ra.target ? 2.6 : 0.35);
        } else o.float.rotation.y += dt * 0.9; // the shining piece turns
        o.float.position.y = o.floatY + Math.sin(o.t * 1.7) * 0.09;
      }
      if (near && d < bestD && this.promptFor(o)) {
        bestD = d;
        best = o;
      }
    }
    this.focus = best;
    // a shrine reached on the frame the clock ran out was still in time, so this comes last
    if (ra.target && ra.t > ra.par) this.breakRally();
    if (this.party) this.fireworks(dt);

    // pots break when you run through them
    for (const p of this.pots) {
      if (!p.alive) continue;
      const dx = pl.x - p.x;
      const dz = pl.z - p.z;
      if (dx * dx + dz * dz < 1.7 && Math.abs(pl.y - p.y) < 2) this.breakPot(p);
    }
  }

  /** The hero has run through a rally shrine: pay its boon and start the clock to the next. */
  reach(o) {
    const g = this.g;
    const ra = this.rally;
    // the clock only has a target while it is still running, so reaching the target is making the leg
    const made = ra.target === o;
    const spare = ra.par - ra.t;
    ra.chain = made ? ra.chain + 1 : 0;
    this.popHoop(o);
    this.spend(o);
    g.audio.play('shrine', 0.7, 1 + Math.min(ra.chain, 6) * 0.1);
    g.offerBoons(ra.chain);

    const next = this.nextRally(o);
    const dx = next ? this.legDx(o, next) : 0;
    const nd = next ? Math.hypot(dx, next.z - o.z) : 0;
    ra.from = o;
    ra.target = next;
    ra.toX = o.x + dx;
    ra.t = 0;
    ra.par = next ? rallyPar(nd) : 0;

    const onward = next ? `${ra.par.toFixed(1)} s to the next shrine` : 'That was the last shrine';
    if (made) g.ui.toast(`Chain ×${ra.chain}: better boons`, '#6ee7ff', `${Math.max(0, spare).toFixed(1)} s to spare. ${onward}.`);
    else if (next) g.ui.toast('Rally started', '#6ee7ff', `Beat the clock to the next shrine for better boons: ${ra.par.toFixed(1)} s.`);
    // none left, and the chain counts every shrine on the stage (each reached once, from the first
    // in it): they were all taken in one go
    if (made && !next && ra.chain + 1 === this.list.filter((s) => s.type === 'charge').length) this.sweep(o, ra.chain + 1);
    if (!next) ra.chain = 0;
  }

  /** A perfect rally, ending at shrine `o`, `n` shrines long: the fanfare, the banner, and the first of the show. */
  sweep(o, n) {
    const g = this.g;
    const y = this.hoopAt(o).y;
    g.audio.play('fanfare', 0.9);
    g.ui.banner('PERFECT RALLY', `All ${n} shrines in one chain.`, '#ffd84a');
    g.camShake(0.3);
    g.fx.burst(o.x, y, o.z, SWEEP.COLORS[0], 50, 10, 1.2, 8, 8, 0.4); // a fountain of gold
    g.fx.ring(o.x, o.y + 0.2, o.z, 1, 14, 0.9, SWEEP.COLORS[0]);
    g.fx.ring(o.x, o.y + 0.2, o.z, 0.5, 9, 0.6, SWEEP.COLORS[1]);
    this.party = { x: o.x, y, z: o.z, t: SWEEP.FIRST, left: SWEEP.SHOTS };
  }

  /** A perfect rally's fireworks: one bursts high over the last hoop every SWEEP.GAP until they are all gone. */
  fireworks(dt) {
    const p = this.party;
    p.t -= dt;
    if (p.t > 0) return;
    p.t += SWEEP.GAP;
    const a = Math.random() * TAU;
    const r = 2 + Math.random() * 4;
    const x = p.x + Math.cos(a) * r;
    const y = p.y + 6 + Math.random() * 5;
    const z = p.z + Math.sin(a) * r;
    const fx = this.g.fx;
    fx.burst(x, y, z, SWEEP.COLORS[(SWEEP.SHOTS - p.left) % SWEEP.COLORS.length], 36, 9, 0.9, 3, 0, 0.32);
    fx.burst(x, y, z, 0xffffff, 8, 3, 0.35, 0, 0, 0.5); // the flash at its heart
    this.g.audio.play('firework', 0.5, 0.8 + Math.random() * 0.5);
    if (--p.left <= 0) this.party = null;
  }

  /**
   * The shrine a run through `o` starts the clock to: the nearest other one still lit, or null.
   * On a ring, once the hero has set off, it is the next one round the ring the way they are
   * going, however far across the strip, so the chain takes the shrines in the order they come.
   */
  nextRally(o) {
    const dir = this.g.world && this.g.world.ring ? this.rally.dir : 0;
    let next = null;
    let nd = Infinity;
    for (const s of this.list) {
      if (s.type !== 'charge' || s.used || s === o) continue;
      const dx = this.legDx(o, s);
      const sd = dir ? dx * dir : Math.hypot(dx, s.z - o.z);
      if (sd < nd) {
        nd = sd;
        next = s;
      }
    }
    return next;
  }

  /**
   * How far along x shrine `s` lies from `o` on a leg between them. On a ring going one way, that
   * is forward round it, however far (a shrine up to RALLY.SLACK behind is beside `o`, so it is a
   * step back, not a lap on); before the hero sets off, the short way round.
   */
  legDx(o, s) {
    const dx = s.x - o.x;
    const w = this.g.world;
    if (!w || !w.ring) return dx;
    const dir = this.rally.dir;
    if (!dir) return w.wrapDx(dx);
    const ahead = ((((dir * dx + RALLY.SLACK) % w.L) + w.L) % w.L) - RALLY.SLACK;
    return dir * ahead;
  }

  /** Where a shrine's hoop is: the height of its centre and the way it faces (yaw, about the world's y). */
  hoopAt(o) {
    return o.float ? { y: o.y + o.float.position.y, yaw: o.mesh.rotation.y + o.float.rotation.y } : { y: o.y + HOOP.Y, yaw: 0 };
  }

  /** The hoop goes off around whoever came through it: sparks from its whole rim, and a ripple on the ground. */
  popHoop(o) {
    if (!o.float) return;
    const fx = this.g.fx;
    const { y, yaw } = this.hoopAt(o);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const side = Math.cos(a) * HOOP.R;
      fx.burst(o.x + side * Math.cos(yaw), y + Math.sin(a) * HOOP.R, o.z - side * Math.sin(yaw), 0x8cf0ff, 3, 4, 0.45, 5, 1.5, 0.3);
    }
    fx.ring(o.x, o.y + 0.2, o.z, o.r * 0.5, o.r * 1.7, 0.4, 0x8cf0ff);
  }

  /** The clock ran out: the chain starts over. The shrine it was running to stays lit and still pays. */
  breakRally() {
    const g = this.g;
    const ra = this.rally;
    g.ui.toast(ra.chain > 0 ? `Chain of ${ra.chain} broken` : 'Too slow', '#ff8a8a', 'The next shrine pays a plain boon and starts a new chain.');
    g.audio.play('denied', 0.4);
    ra.chain = 0;
    ra.target = null;
    ra.t = 0;
    ra.par = 0;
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

  /** A golden statue was run into: it shatters, and its buff is the hero's for the rest of the run. */
  breakStatue(o) {
    const g = this.g;
    o.used = true;
    this.group.remove(o.mesh);
    g.fx.burst(o.x, o.y + 1, o.z, 0xffd24a, 22, 6, 0.6);
    g.fx.burst(o.x, o.y + o.floatY, o.z, 0xfff2c0, 10, 4, 0.5, 4, 2, 0.3);
    g.fx.ring(o.x, o.y + 0.2, o.z, 0.6, 3.2, 0.35, 0xffc23a);
    g.audio.play('pot', 0.4, 1.3);
    g.audio.play('statue', 0.7);
    g.takeStatue(statueBuff(o.roll));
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
        if (o.cost) g.giveItem(rollItem(g.dice('chest'), g.stats.luck, 0));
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
        const ra = this.rally;
        const { y, yaw } = this.hoopAt(o);
        const top = y + HOOP.R + HOOP.TUBE; // the beacon rises from the hoop's crown, and leaves the way through it clear
        // the hoop's light pools on the ground as far out as running past still counts as through
        batch.add('zsoft', o.x, o.y + 0.15, o.z, o.r, 1, o.r, 0, 0, 0, 0x2fb8d9);
        if (o === ra.target) {
          // the shrine the clock is running to: a pillar to steer by, a halo, and a skin of light
          // across the hoop that draws in as the time runs out
          const left = clamp(1 - ra.t / ra.par, 0, 1);
          const inner = (HOOP.R - HOOP.TUBE) * left;
          const halo = HOOP.R * (1.2 + Math.sin(time * 9) * 0.04);
          if (left > 0) batch.add('zdisc', o.x, y, o.z, inner, 1, inner, Math.PI / 2, yaw, 0, 0x2fb8d9);
          batch.add('zring', o.x, y, o.z, halo, 1, halo, Math.PI / 2, yaw, 0, 0x8cf0ff);
          batch.add('beam', o.x, top, o.z, 2.2, 70, 2.2, 0, 0, 0, BEAM_RALLY);
        } else batch.add('beam', o.x, top, o.z, 1.1, 6, 1.1, 0, 0, 0, BEAM_CHARGE);
        // an arrow bobbing over the hoop points the way the combo goes on from it; brighter and
        // bigger over the shrine the clock is running to, as that is the one to plan past
        const next = this.nextRally(o);
        if (next) {
          const lead = o === ra.target;
          const s = lead ? 1.5 : 1.1;
          const ay = top + (lead ? 1.6 : 1.1) + Math.sin(time * 2.4 + o.z) * 0.18;
          batch.add('pointer', o.x, ay, o.z, s, s, s, 0, Math.atan2(this.legDx(o, next), next.z - o.z), 0, lead ? ARROW_RALLY : ARROW_CHARGE);
        }
      } else if (o.type === 'chest') {
        const c = o.cost ? 0x8a6a1a : 0x2f9a4a;
        const pulse = 1.3 + Math.sin(time * 3 + o.x) * 0.1;
        batch.add('zring', o.x, o.y + 0.15, o.z, pulse, 1, pulse, 0, 0, 0, c);
        batch.add('beam', o.x, o.y + 0.8, o.z, 0.9, 5.5, 0.9, 0, 0, 0, o.cost ? BEAM_CHEST : BEAM_PRIZE);
      } else if (o.type === 'statue') {
        // a warm pool of light at its foot, so the gold catches the eye from a way off
        batch.add('zsoft', o.x, o.y + 0.12, o.z, 1.3, 1, 1.3, 0, 0, 0, 0xffb830);
      } else if (o.type === 'gate') {
        batch.add('zring', o.x, o.y + 0.5, o.z, 5.2, 1, 5.2, 0, time * 0.4, 0, o.portal ? 0xb97aff : 0xb03a48);
        // the one thing every run has to find: a pillar of light you can see from across the crater
        batch.add('beam', o.x, o.y + 6.5, o.z, 3.4, 80, 3.4, 0, 0, 0, o.portal ? BEAM_PORTAL : BEAM_GATE);
      }
    }
  }
}

/**
 * Three distinct shrine boons, each with a rolled rarity. `chain` is how many rally legs in a row
 * led here: it tilts the rarity and lifts its floor, and changes nothing else, so the same dice
 * offer the same three stats whatever the chain.
 */
export function rollBoons(rnd, luck, chain = 0) {
  const pool = BOONS.slice();
  const out = [];
  for (let i = 0; i < 3; i++) {
    const b = weightedPick(rnd, pool, (x) => (x.weight === undefined ? 1 : x.weight));
    pool.splice(pool.indexOf(b), 1);
    const rarity = b.stat === 'count' ? RARITIES[3] : rollRarity(rnd, luck + chain * RALLY.LUCK, rallyFloor(chain));
    const v = b.stat === 'count' ? b.v : b.v * rarity.mul;
    out.push({ boon: b, rarity, v });
  }
  return out;
}

