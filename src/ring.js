// Halo World: a stage on the inside of a ring. Pure logic (no three.js), like world.js.
//
// To the physics the ring is a long flat strip, HALO.L metres round and a little over a hundred
// across, whose two ends are the same place: x and x + L are one spot. Everything that moves keeps
// an x that just keeps counting (a hero two laps round is at about 2L), so nothing near the hero ever
// sees a seam; the map itself (heights, boxes, sites) is laid out once, on [0, L), and every lookup
// takes x round to it. Boxes are shifted by whole laps to the copy nearest whoever asks.
//
// The picture is bent into the ring it stands for by the shaders (gfx.js: ringBend): the ground
// rises ahead and behind and meets overhead. Nothing here needs to know.

import { World } from './world.js';
import { clamp, lerp, smooth, mulberry32, makeNoise, TAU } from './util.js';

export const HALO = {
  NX: 1056, // map cells round the ring
  CELL: 2.5,
  PLAY_HALF: 64, // the hard boundary, either side of the centre line (a crater's PLAY_RADIUS)
  RIM: 12, // the last metres inside it rise into a rim you can surf but not leave
  WALL: 70, // the inner face of the walls that hold the ring's edges, either side
  WALL_TOP: 52, // how high they stand: well over the rim, low enough to leave the sky open either side
  ZH: 72.5, // the heightfield spans [-ZH, ZH] across
  GATE_AHEAD: 110, // the boss shrine rises this far past the start line, whichever way round you came
  START_CLEAR: 16, // nothing is built within this of the start line, so the band of light across it is clear
  SCALE: 2.5, // how much more of everything than a crater has (the strip has about three times its room)
};
HALO.L = HALO.NX * HALO.CELL; // 2640 m round
HALO.R = HALO.L / TAU; // about 420 m from the ground to the ring's axis

const BOX_GRID = 8;

export class RingWorld extends World {
  constructor(seed = 1, themeIndex = 0) {
    super(seed, themeIndex);
    this.ring = true;
    this.L = HALO.L;
    this.R = HALO.R;
    this.cell = HALO.CELL;
    this.nx = HALO.NX;
    this.ZH = HALO.ZH;
    this.nz = Math.round((2 * HALO.ZH) / HALO.CELL) + 1;
    this.half = HALO.ZH; // across only: round the ring there is no edge
    this.n = 0; // not a square map; nothing written for one may run on this
    this.heights = new Float32Array(this.nx * this.nz);
    this.gridX = Math.round(this.L / BOX_GRID);
    this.gridZ = Math.ceil((2 * HALO.ZH) / BOX_GRID);
    this.grid = new Array(this.gridX * this.gridZ);
    this.gateSites = []; // where the boss shrine can rise: just past the start line, one each way round
    this.pylons = []; // the two towers that stand at the ends of the start line
  }

  // ---------------------------------------------------------------- laps

  /** An x offset taken the short way round the ring. */
  wrapDx(dx) {
    return dx - this.L * Math.round(dx / this.L);
  }

  /** x moved by whole laps to the copy within half a lap of `ref`. */
  near(x, ref) {
    return x + this.L * Math.round((ref - x) / this.L);
  }

  /** A grid column round the ring, taken into [0, nx). */
  col(i) {
    const n = this.nx;
    return ((i % n) + n) % n;
  }

  // ---------------------------------------------------------------- edges

  playEdge(x, z) {
    return HALO.PLAY_HALF - Math.abs(z);
  }

  confine(p, v = null, margin = 0) {
    const H = HALO.PLAY_HALF - margin;
    if (p.z > H) {
      p.z = H;
      if (v && v.z > 0) v.z = 0;
      return true;
    }
    if (p.z < -H) {
      p.z = -H;
      if (v && v.z < 0) v.z = 0;
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- terrain

  /** Height of the terrain mesh at (x, z), any lap. The same triangles as World.heightAt. */
  heightAt(x, z) {
    const c = this.cell;
    const nx = this.nx;
    let gx = x / c;
    gx -= nx * Math.floor(gx / nx);
    let i = Math.floor(gx);
    if (i >= nx) {
      i = 0;
      gx = 0;
    }
    const gz = clamp((z + this.ZH) / c, 0, this.nz - 1.0001);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const i1 = i + 1 === nx ? 0 : i + 1;
    const h = this.heights;
    const a = h[j * nx + i];
    const b = h[j * nx + i1];
    const cc = h[(j + 1) * nx + i];
    const d = h[(j + 1) * nx + i1];
    if (fx + fz <= 1) return a + (b - a) * fx + (cc - a) * fz;
    return d + (cc - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  /** Visit every map cell within `reach` of (x0, z0): fn(index, dx, dz), dx and dz measured from it. */
  cells(x0, z0, reach, fn) {
    const c = this.cell;
    const nx = this.nx;
    const i0 = Math.floor((x0 - reach) / c);
    const i1 = Math.ceil((x0 + reach) / c);
    const j0 = Math.max(0, Math.floor((z0 - reach + this.ZH) / c));
    const j1 = Math.min(this.nz - 1, Math.ceil((z0 + reach + this.ZH) / c));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) fn(j * nx + this.col(i), i * c - x0, -this.ZH + j * c - z0);
    }
  }

  flatten(x0, z0, radius) {
    const target = this.heightAt(x0, z0);
    this.cells(x0, z0, radius + 7, (k, dx, dz) => {
      const t = 1 - smooth(clamp((Math.hypot(dx, dz) - radius) / 7, 0, 1));
      this.heights[k] = lerp(this.heights[k], target, t);
    });
    return target;
  }

  stampKicker(x0, z0, ang, len, width, height) {
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    this.cells(x0, z0, len + width, (k, x, z) => {
      const u = x * dx + z * dz + len / 2;
      const v = -x * dz + z * dx;
      if (u < 0 || u > len || Math.abs(v) > width / 2) return;
      const side = smooth(clamp((width / 2 - Math.abs(v)) / 1.5, 0, 1));
      this.heights[k] += height * (u / len) * side;
    });
    this.kickers.push({ x: x0, z: z0, ang, len, width, height });
  }

  // ---------------------------------------------------------------- boxes

  addBox(minX, maxX, minY, maxY, minZ, maxZ, type = 'stone', extra = null) {
    const b = { minX, maxX, minY, maxY, minZ, maxZ, type, stamp: 0, id: this.boxes.length };
    if (extra) Object.assign(b, extra);
    this.boxes.push(b);
    const g0x = Math.floor(minX / BOX_GRID);
    const g1x = Math.floor(maxX / BOX_GRID);
    const g0z = clamp(Math.floor((minZ + this.ZH) / BOX_GRID), 0, this.gridZ - 1);
    const g1z = clamp(Math.floor((maxZ + this.ZH) / BOX_GRID), 0, this.gridZ - 1);
    for (let gz = g0z; gz <= g1z; gz++) {
      for (let gx = g0x; gx <= g1x; gx++) {
        const k = gz * this.gridX + (((gx % this.gridX) + this.gridX) % this.gridX);
        (this.grid[k] || (this.grid[k] = [])).push(b);
      }
    }
    return b;
  }

  /**
   * Boxes whose grid cells overlap the circle, any lap. Each box found is first shifted by whole
   * laps to the copy nearest (x, z), so every collision test after this can use its numbers as
   * they are. Everything that asks is near the hero, so a box is only ever moved as the hero comes
   * round to it again.
   */
  queryBoxes(x, z, r, out = this._q) {
    out.length = 0;
    const s = ++this.stamp;
    const L = this.L;
    const n = this.gridX;
    const g0x = Math.floor((x - r) / BOX_GRID);
    const g1x = Math.floor((x + r) / BOX_GRID);
    const g0z = clamp(Math.floor((z - r + this.ZH) / BOX_GRID), 0, this.gridZ - 1);
    const g1z = clamp(Math.floor((z + r + this.ZH) / BOX_GRID), 0, this.gridZ - 1);
    for (let gz = g0z; gz <= g1z; gz++) {
      for (let gx = g0x; gx <= g1x; gx++) {
        const list = this.grid[gz * n + (((gx % n) + n) % n)];
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (b.stamp === s) continue;
          b.stamp = s;
          const k = Math.round((x - (b.minX + b.maxX) * 0.5) / L);
          if (k) {
            b.minX += k * L;
            b.maxX += k * L;
          }
          out.push(b);
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- rays

  /** The ground as it is drawn: past the edge of play, the ledge at the foot of the wall (ledgeDrop). */
  shownHeightAt(x, z) {
    return this.heightAt(x, z) - ledgeDrop(Math.abs(z));
  }

  /** World.ray, and the inner faces of the walls that hold the ring's edges, up to their tops. */
  ray(ox, oy, oz, dx, dy, dz, max, out) {
    let found = super.ray(ox, oy, oz, dx, dy, dz, max, out);
    if (Math.abs(dz) > 1e-6) {
      const s = dz > 0 ? 1 : -1;
      const t = (s * HALO.WALL - oz) / dz;
      const y = oy + dy * t;
      if (t > 0 && t < (found ? out.t : max) && y <= HALO.WALL_TOP) {
        found = true;
        out.t = t;
        out.x = ox + dx * t;
        out.y = y;
        out.z = s * HALO.WALL;
        out.nx = out.ny = 0;
        out.nz = -s;
        out.box = null;
      }
    }
    return found;
  }

  // ---------------------------------------------------------------- generation

  generate() {
    const rnd = this.rnd;
    const th = this.theme;
    const c = this.cell;
    const nx = this.nx;
    const nz = this.nz;
    const L = this.L;
    const S = HALO.SCALE;
    const R0 = HALO.PLAY_HALF - HALO.RIM; // where the rim begins
    const noise = makeNoise(this.seed * 131 + 7);
    const wdx = (a, b) => this.wrapDx(a - b);
    const G = HALO.GATE_AHEAD;
    const gates = [G, L - G];

    // --- the ground: the crater's noise and hills, laid round the ring
    const hills = [];
    for (let i = 0, n = Math.round(th.hills * S); i < n; i++) {
      hills.push({ x: rnd() * L, z: rnd.range(-R0 + 8, R0 - 8), r: rnd.range(22, 40), h: rnd.range(7, 15) * (rnd.chance(0.2) ? -0.5 : 1) });
    }
    const base = (x, z) => noise.fbm(x / 95, z / 95, 4) * th.amp + noise.fbm(x / 28 + 40, z / 28 - 17, 2) * 1.4;
    const B = 160; // the last stretch before the start line blends into the first, so the ground meets itself
    for (let j = 0; j < nz; j++) {
      const z = -this.ZH + j * c;
      const az = Math.abs(z);
      for (let i = 0; i < nx; i++) {
        const x = i * c;
        let h = base(x, z);
        if (x > L - B) h = lerp(h, base(x - L, z), smooth((x - (L - B)) / B));
        for (const hl of hills) {
          const dx = wdx(x, hl.x);
          const dd = (dx * dx + (z - hl.z) ** 2) / (hl.r * hl.r);
          if (dd < 4) h += hl.h * Math.exp(-dd * 1.6);
        }
        // level ground across the start line, so the band of light lies flat and the first seconds are readable
        const sx = Math.abs(wdx(x, 0));
        const calm = clamp(1 - sx / 30, 0, 1) * clamp(1 - Math.max(0, az - 34) / 14, 0, 1);
        h = lerp(h, 0, smooth(calm));
        // the rim: the edge of the strip, steep enough to surf, not to leave
        if (az > R0) h += (az - R0) ** 2 * 0.22;
        this.heights[j * nx + i] = h;
      }
    }

    // --- placing things: anywhere round the ring, off the rim, clear of the start line and the shrine's ground
    const placed = [
      { x: 0, z: 0, r: 16 },
      ...gates.map((x) => ({ x, z: 0, r: 13 })),
    ];
    const clearOf = (x, z, radius) => {
      if (Math.abs(wdx(x, 0)) < HALO.START_CLEAR + radius) return false;
      for (const p of placed) {
        const dx = wdx(x, p.x);
        if (dx * dx + (p.z - z) ** 2 < (p.r + radius) ** 2) return false;
      }
      return true;
    };
    const place = (radius, tries = 40, zMax = R0 - 4 - radius) => {
      for (let t = 0; t < tries; t++) {
        const x = Math.round(rnd() * L) % L;
        const z = Math.round(rnd.range(-zMax, zMax));
        if (!clearOf(x, z, radius)) continue;
        placed.push({ x, z, r: radius });
        return { x, z };
      }
      return null;
    };
    const structure = (radius, build) => {
      const p = place(radius);
      if (!p) return;
      build(p.x, p.z, this.flatten(p.x, p.z, radius));
    };
    const many = (n) => Math.round(n * S);

    // the shrine's ground is levelled now, so the shrine stands flat when it rises
    for (const x of gates) {
      const y = this.flatten(x, 0, 8);
      this.gateSites.push({ x, z: 0, y });
    }

    // --- towers: three mantle-height tiers with a chest on top
    for (let i = 0; i < many(6); i++) {
      structure(9, (x, z, y) => {
        const sx = rnd.chance(0.5) ? 1 : -1;
        const sz = rnd.chance(0.5) ? 1 : -1;
        this.addBox(x - 5, x + 5, y - 3, y + 2, z - 5, z + 5);
        this.addBox(x + sx * 5 - 3.5 * (sx + 1), x + sx * 5 + 3.5 * (1 - sx), y + 2, y + 4.1, z + sz * 5 - 3.5 * (sz + 1), z + sz * 5 + 3.5 * (1 - sz));
        const cx = x + sx * 3;
        const cz = z + sz * 3;
        this.addBox(cx - 2, cx + 2, y + 4.1, y + 6.2, cz - 2, cz + 2);
        // a prize chest on every other top (a pot on the rest), so free items stay about as common as on a crater's round
        this.sites.push({ type: i % 2 ? 'pot' : 'chest', x: cx, z: cz, y: y + 6.2, high: true });
      });
    }

    // --- alleys: two tall walls close together = wall-jump chimney, prize on top
    for (let i = 0; i < many(4); i++) {
      structure(11, (x, z, y) => {
        const alongX = rnd.chance(0.5);
        const Lw = 8;
        const gap = 1.9;
        const th2 = 1.8;
        const H = rnd.range(8, 10.5);
        if (alongX) {
          this.addBox(x - Lw, x + Lw, y - 3, y + H, z - gap - th2, z - gap);
          this.addBox(x - Lw, x + Lw, y - 3, y + H, z + gap, z + gap + th2);
          this.addBox(x + Lw - 4, x + Lw, y + H - 0.7, y + H, z - gap, z + gap);
          this.sites.push({ type: 'chest', x: x + Lw - 2, z, y: y + H, high: true });
        } else {
          this.addBox(x - gap - th2, x - gap, y - 3, y + H, z - Lw, z + Lw);
          this.addBox(x + gap, x + gap + th2, y - 3, y + H, z - Lw, z + Lw);
          this.addBox(x - gap, x + gap, y + H - 0.7, y + H, z + Lw - 4, z + Lw);
          this.sites.push({ type: 'chest', x, z: z + Lw - 2, y: y + H, high: true });
        }
      });
    }

    // --- pillar fields: hop across the tops
    for (let i = 0; i < many(6); i++) {
      structure(9, (x, z, y) => {
        const count = rnd.int(4, 6);
        for (let k = 0; k < count; k++) {
          const a = (k / count) * TAU + rnd.range(-0.3, 0.3);
          const d = rnd.range(3, 7);
          const px = x + Math.cos(a) * d;
          const pz = z + Math.sin(a) * d;
          const w = rnd.range(0.8, 1.3);
          const H = 1.6 + k * rnd.range(0.9, 1.5);
          this.addBox(px - w, px + w, y - 3, y + H, pz - w, pz + w);
          if (k === count - 1) this.sites.push({ type: 'pot', x: px, z: pz, y: y + H });
        }
      });
    }

    const statues = [];

    // --- arches: run under, mantle over (a golden statue waits on top)
    for (let i = 0; i < many(5); i++) {
      structure(7, (x, z, y) => {
        const alongX = rnd.chance(0.5);
        const s = 3.4;
        const H = rnd.range(3.6, 4.6);
        // every other arch keeps a statue (a crater's all do: the ring has more arches than it needs statues)
        if (i % 2 === 0) statues.push({ x, z, y: y + H + 1, high: true });
        if (alongX) {
          this.addBox(x - s - 0.8, x - s + 0.8, y - 3, y + H, z - 0.8, z + 0.8);
          this.addBox(x + s - 0.8, x + s + 0.8, y - 3, y + H, z - 0.8, z + 0.8);
          this.addBox(x - s - 1.2, x + s + 1.2, y + H, y + H + 1, z - 1, z + 1);
        } else {
          this.addBox(x - 0.8, x + 0.8, y - 3, y + H, z - s - 0.8, z - s + 0.8);
          this.addBox(x - 0.8, x + 0.8, y - 3, y + H, z + s - 0.8, z + s + 0.8);
          this.addBox(x - 1, x + 1, y + H, y + H + 1, z - s - 1.2, z + s + 1.2);
        }
      });
    }

    // --- ruins: broken walls of mixed heights around a slab
    for (let i = 0; i < many(9); i++) {
      structure(8, (x, z, y) => {
        const hs = [1.1, 2.1, 3.2, 4.4];
        if (i % 3 === 0) statues.push({ x: x - 3.2, z: z - 3.2 });
        this.addBox(x - 5, x + 5, y - 3, y + rnd.pick(hs), z - 5, z - 4.1);
        this.addBox(x - 5, x - 4.1, y - 3, y + rnd.pick(hs), z - 4.1, z + rnd.range(0, 5));
        if (rnd.chance(0.7)) this.addBox(x + 4.1, x + 5, y - 3, y + rnd.pick(hs), z - 4.1, z + rnd.range(-1, 4));
        if (rnd.chance(0.5)) this.addBox(x - 2, x + 2.5, y - 3, y + 0.45, z - 1, z + 3);
      });
    }

    // --- single long walls
    for (let i = 0; i < many(12); i++) {
      structure(7, (x, z, y) => {
        const Lw = rnd.range(4, 7);
        const H = rnd.range(2.2, 5.5);
        if (rnd.chance(0.5)) this.addBox(x - Lw, x + Lw, y - 3, y + H, z - 0.5, z + 0.5);
        else this.addBox(x - 0.5, x + 0.5, y - 3, y + H, z - Lw, z + Lw);
      });
    }

    // --- boulders
    for (let i = 0; i < many(40); i++) {
      const p = place(3, 10, R0 - 2);
      if (!p) continue;
      const w = rnd.range(1, 2.2);
      const d = rnd.range(1, 2.2);
      const H = rnd.range(0.9, 2.6);
      const y = this.heightAt(p.x, p.z);
      this.addBox(p.x - w, p.x + w, y - 2, y + H, p.z - d, p.z + d, 'rock');
    }

    // --- kicker ramps, most of them pointing round the ring: slide in and get thrown on your way
    for (let i = 0; i < many(9); i++) {
      const p = place(10, 20);
      if (!p) continue;
      const along = rnd.chance(0.8);
      const ang = (along ? (rnd.chance(0.5) ? 0 : Math.PI) : rnd.chance(0.5) ? Math.PI / 2 : -Math.PI / 2) + rnd.range(-0.35, 0.35);
      this.stampKicker(p.x, p.z, ang, rnd.range(10, 14), 7.5, rnd.range(2.6, 3.8));
    }

    // --- interactable sites on open ground
    const site = (type, radius, extra) => {
      const p = place(radius, 60);
      if (!p) return null;
      const s = { type, x: p.x, z: p.z, y: this.heightAt(p.x, p.z), ...extra };
      this.sites.push(s);
      return s;
    };
    // rally shrines: not quite in proportion, as every one of them pays a boon
    for (let i = 0; i < 10; i++) {
      const s = site('charge', 6);
      if (s) this.flatten(s.x, s.z, 5), (s.y = this.heightAt(s.x, s.z));
    }
    for (let i = 0; i < many(2); i++) site('magnet', 4);
    for (let i = 0; i < many(2); i++) site('greed', 4);
    for (let i = 0; i < many(2); i++) site('challenge', 6);
    for (let i = 0; i < many(2); i++) site('idol', 4);
    for (let i = 0; i < 2; i++) site('peddler', 5);
    for (let i = 0; i < many(12); i++) site('chest', 3);
    for (let i = 0; i < many(7); i++) {
      const s = site('pad', 4);
      if (s) this.pads.push({ x: s.x, z: s.z, y: s.y, r: 1.7 });
    }

    // --- the start line: a tower at each end of it, lit at the top, seen from all the way round
    for (const side of [-1, 1]) {
      const z = side * (R0 - 5);
      const y = this.heightAt(0, z);
      this.addBox(-1.6, 1.6, y - 3, y + 15, z - 1.6, z + 1.6);
      this.pylons.push({ x: 0, z, y: y + 15 });
    }

    // --- trees and pots are small, so they skip the big-footprint rejection list
    for (let i = 0, n = Math.round(th.trees * S); i < n; i++) {
      const x = rnd() * L;
      const z = rnd.range(-(R0 + 2), R0 + 2);
      if (Math.abs(wdx(x, 0)) < HALO.START_CLEAR) continue;
      let ok = true;
      for (const p of placed) {
        const dx = wdx(x, p.x);
        if (dx * dx + (p.z - z) ** 2 < (p.r + 1.5) ** 2) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const y = this.heightAt(x, z);
      const H = rnd.range(4.5, 8);
      this.addBox(x - 0.35, x + 0.35, y - 1, y + H, z - 0.35, z + 0.35, 'trunk', { canopy: rnd.range(1.8, 3) });
    }
    for (let i = 0; i < many(70); i++) {
      const x = rnd() * L;
      const z = rnd.range(-(R0 - 2), R0 - 2);
      if (Math.abs(wdx(x, 0)) < 6) continue;
      if (this.pointInBox(x, this.heightAt(x, z) + 0.5, z, 0.6)) continue;
      this.sites.push({ type: 'pot', x, z, y: this.heightAt(x, z) });
    }

    // --- golden statues: those on arches and in ruins, and some more out in the open. Their own
    // dice, as a crater's are; each carries `roll`, which picks its buff (data.js: statueBuff).
    const srnd = mulberry32(this.seed * 104729 + 71);
    for (let i = 0, made = 0; i < 160 && made < 6; i++) {
      const x = Math.round(srnd() * L * 10) / 10;
      const z = Math.round(srnd.range(-(R0 - 4), R0 - 4) * 10) / 10;
      if (!clearOf(x, z, 1.5)) continue;
      if (statues.some((s) => wdx(s.x, x) ** 2 + (s.z - z) ** 2 < 30 ** 2)) continue;
      if (this.pointInBox(x, this.heightAt(x, z) + 0.8, z, 0.9)) continue;
      statues.push({ x, z });
      made++;
    }
    for (const s of statues) this.sites.push({ type: 'statue', x: s.x, z: s.z, y: s.high ? s.y : this.heightAt(s.x, s.z), high: !!s.high, roll: srnd() });

    this.spawn = { x: 0, y: this.heightAt(0, 0), z: 0 };
    return this;
  }
}

/** Laps made from x0 to x: signed, so going round backwards counts too. */
export const lapsOf = (x, x0) => (x - x0) / HALO.L;

/**
 * How far below the collision surface the ground is drawn, |z| = az metres from the centre line.
 * Past the edge of play the collision surface keeps climbing up the rim; the picture
 * (haloscene.js) draws a ledge at the foot of the wall instead. 0 inside the edge.
 */
export function ledgeDrop(az) {
  const R0 = HALO.PLAY_HALF - HALO.RIM;
  const SAFE = HALO.PLAY_HALF + 0.75;
  if (az <= SAFE) return 0;
  const q = (az - R0) ** 2 * 0.22;
  return q - Math.min(q, (SAFE - R0) ** 2 * 0.22 + 1.2);
}

/**
 * Where the boss shrine rises once a lap is done: the site past the start line in the direction
 * the hero came round (dir +1 or -1), on the lap the hero is on (near x).
 */
export function gateSiteFor(world, dir, x) {
  const s = world.gateSites[dir < 0 ? 1 : 0];
  return { x: world.near(s.x, x), y: s.y, z: s.z };
}
