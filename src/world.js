// World data + collision queries. Pure logic (no three.js) so the movement tests can run in node.
// The world is a heightfield (smooth hills you can slide and surf) plus axis-aligned boxes
// (ruins, pillars, towers, trunks) that give you walls to jump off and ledges to mantle.

import { GAME } from './config.js';
import { clamp, lerp, smooth, mulberry32, makeNoise, TAU } from './util.js';

export const THEMES = [
  {
    id: 'verdant',
    name: 'Verdant Hollow',
    amp: 8,
    hills: 5,
    trees: 170,
    low: [0.36, 0.56, 0.24],
    high: [0.52, 0.66, 0.3],
    steep: [0.45, 0.4, 0.34],
    stone: 0x9a9a8c,
    trunk: 0x6b4a2e,
    canopy: 0x3f8f3a,
    sky: 0x9fd4ee,
    fog: 0xbfe3f0,
    sun: 0xfff2d6,
  },
  {
    id: 'dunes',
    name: 'Sunken Dunes',
    amp: 11,
    hills: 8,
    trees: 60,
    low: [0.86, 0.72, 0.45],
    high: [0.93, 0.82, 0.56],
    steep: [0.7, 0.52, 0.34],
    stone: 0xc9a877,
    trunk: 0x7a5a36,
    canopy: 0x6f9a48,
    sky: 0xf3cf9a,
    fog: 0xf1dcb4,
    sun: 0xffe2b0,
  },
  {
    id: 'ash',
    name: 'Ashen Reach',
    amp: 12,
    hills: 7,
    trees: 90,
    low: [0.3, 0.27, 0.3],
    high: [0.42, 0.36, 0.38],
    steep: [0.2, 0.17, 0.2],
    stone: 0x5b5560,
    trunk: 0x2d2630,
    canopy: 0xb3432e,
    sky: 0x4a3340,
    fog: 0x5d3f47,
    sun: 0xffb08a,
  },
];

const BOX_GRID = 8;

// World.ray: how long a stretch of the ray is tested against the boxes near it at once, and how
// far apart it samples the ground (m)
const RAY_SEG = 4;
const RAY_STEP = 0.5;
const _n = { x: 0, y: 0, z: 0 };

/**
 * Where a ray from (ox, oy, oz) along (dx, dy, dz) enters box b: its distance along the ray, with
 * the face's outward normal in `n`. Infinity if it misses, or starts inside.
 */
function slab(b, ox, oy, oz, dx, dy, dz, n) {
  let t0 = -Infinity;
  let t1 = Infinity;
  let axis = 0;
  let side = 0;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const lo = [b.minX, b.minY, b.minZ];
  const hi = [b.maxX, b.maxY, b.maxZ];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < lo[a] || o[a] > hi[a]) return Infinity;
      continue;
    }
    let ta = (lo[a] - o[a]) / d[a];
    let tb = (hi[a] - o[a]) / d[a];
    let s = -1; // in through the low face, whose normal points down that axis
    if (ta > tb) {
      const x = ta;
      ta = tb;
      tb = x;
      s = 1;
    }
    if (ta > t0) {
      t0 = ta;
      axis = a;
      side = s;
    }
    if (tb < t1) t1 = tb;
    if (t0 > t1) return Infinity;
  }
  if (t0 < 0) return Infinity;
  n.x = axis === 0 ? side : 0;
  n.y = axis === 1 ? side : 0;
  n.z = axis === 2 ? side : 0;
  return t0;
}

export class World {
  constructor(seed = 1, themeIndex = 0) {
    this.seed = seed;
    this.theme = THEMES[themeIndex % THEMES.length];
    this.half = GAME.WORLD_HALF;
    this.cell = GAME.CELL;
    this.n = Math.round((this.half * 2) / this.cell) + 1;
    this.heights = new Float32Array(this.n * this.n);
    this.boxes = [];
    this.pads = [];
    this.sites = [];
    this.kickers = [];
    this.gridN = Math.ceil((this.half * 2) / BOX_GRID);
    this.grid = new Array(this.gridN * this.gridN);
    this.stamp = 1;
    this.supBox = null;
    this._q = [];
    this.rnd = mulberry32(seed * 7919 + 13);
  }

  // ---------------------------------------------------------------- terrain

  hIndex(i, j) {
    return j * this.n + i;
  }

  /** Height of the terrain mesh at (x, z). Matches the render mesh triangle for triangle. */
  heightAt(x, z) {
    const c = this.cell;
    const n = this.n;
    let gx = (x + this.half) / c;
    let gz = (z + this.half) / c;
    gx = clamp(gx, 0, n - 1.0001);
    gz = clamp(gz, 0, n - 1.0001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const h = this.heights;
    const a = h[j * n + i];
    const b = h[j * n + i + 1];
    const cc = h[(j + 1) * n + i];
    const d = h[(j + 1) * n + i + 1];
    if (fx + fz <= 1) return a + (b - a) * fx + (cc - a) * fz;
    return d + (cc - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  /** Smoothed terrain normal (central differences), written into out {x,y,z}. */
  normalAt(x, z, out) {
    const e = 0.7;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const nx = -dx;
    const ny = 2 * e;
    const nz = -dz;
    const l = Math.hypot(nx, ny, nz);
    out.x = nx / l;
    out.y = ny / l;
    out.z = nz / l;
    return out;
  }

  // ---------------------------------------------------------------- the edge of the map
  // A crater's play area is a disc. Halo World's (ring.js) is a strip whose ends meet, so code that
  // keeps things in bounds asks the world, and does not measure a radius itself.

  /** Metres from (x, z) in to the hard boundary; negative outside it. */
  playEdge(x, z) {
    return GAME.PLAY_RADIUS - Math.hypot(x, z);
  }

  /**
   * Bring a point {x, z} back inside the boundary, `margin` metres in. With a velocity `v`, the part
   * of it that carried the point out is dropped. True if the point moved.
   */
  confine(p, v = null, margin = 0) {
    const PR = GAME.PLAY_RADIUS - margin;
    const r2 = p.x * p.x + p.z * p.z;
    if (r2 <= PR * PR) return false;
    const r = Math.sqrt(r2);
    const nx = -p.x / r;
    const nz = -p.z / r;
    p.x = -nx * PR;
    p.z = -nz * PR;
    if (v) {
      const vn = v.x * nx + v.z * nz;
      if (vn < 0) {
        v.x -= vn * nx;
        v.z -= vn * nz;
      }
    }
    return true;
  }

  /** An x offset taken the short way round. Only a ring wraps; a crater gives it back unchanged. */
  wrapDx(dx) {
    return dx;
  }

  // ---------------------------------------------------------------- boxes

  addBox(minX, maxX, minY, maxY, minZ, maxZ, type = 'stone', extra = null) {
    const b = { minX, maxX, minY, maxY, minZ, maxZ, type, stamp: 0, id: this.boxes.length };
    if (extra) Object.assign(b, extra);
    this.boxes.push(b);
    const g0x = clamp(Math.floor((minX + this.half) / BOX_GRID), 0, this.gridN - 1);
    const g1x = clamp(Math.floor((maxX + this.half) / BOX_GRID), 0, this.gridN - 1);
    const g0z = clamp(Math.floor((minZ + this.half) / BOX_GRID), 0, this.gridN - 1);
    const g1z = clamp(Math.floor((maxZ + this.half) / BOX_GRID), 0, this.gridN - 1);
    for (let gz = g0z; gz <= g1z; gz++) {
      for (let gx = g0x; gx <= g1x; gx++) {
        const k = gz * this.gridN + gx;
        (this.grid[k] || (this.grid[k] = [])).push(b);
      }
    }
    return b;
  }

  /** Collect boxes whose grid cells overlap the circle. Result array is reused between calls. */
  queryBoxes(x, z, r, out = this._q) {
    out.length = 0;
    const s = ++this.stamp;
    const g0x = clamp(Math.floor((x - r + this.half) / BOX_GRID), 0, this.gridN - 1);
    const g1x = clamp(Math.floor((x + r + this.half) / BOX_GRID), 0, this.gridN - 1);
    const g0z = clamp(Math.floor((z - r + this.half) / BOX_GRID), 0, this.gridN - 1);
    const g1z = clamp(Math.floor((z + r + this.half) / BOX_GRID), 0, this.gridN - 1);
    for (let gz = g0z; gz <= g1z; gz++) {
      for (let gx = g0x; gx <= g1x; gx++) {
        const list = this.grid[gz * this.gridN + gx];
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (b.stamp !== s) {
            b.stamp = s;
            out.push(b);
          }
        }
      }
    }
    return out;
  }

  /**
   * Push a vertical cylinder out of box sides. pos is mutated.
   * Boxes whose top is within stepUp of the feet are ignored here - supportAt() steps onto them.
   * Returns true on contact and fills hit {nx, nz, box, depth} with the deepest contact.
   */
  collideXZ(pos, r, feetY, headY, stepUp, hit) {
    let any = false;
    let best = 0;
    for (let iter = 0; iter < 2; iter++) {
      const list = this.queryBoxes(pos.x, pos.z, r + 0.1);
      let moved = false;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (feetY + stepUp >= b.maxY || headY <= b.minY) continue;
        const cx = clamp(pos.x, b.minX, b.maxX);
        const cz = clamp(pos.z, b.minZ, b.maxZ);
        let dx = pos.x - cx;
        let dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        let nx;
        let nz;
        let depth;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          nx = dx / d;
          nz = dz / d;
          depth = r - d;
        } else {
          // centre is inside the footprint: leave through the nearest face
          const l = pos.x - b.minX;
          const rr = b.maxX - pos.x;
          const n = pos.z - b.minZ;
          const f = b.maxZ - pos.z;
          const m = Math.min(l, rr, n, f);
          nx = 0;
          nz = 0;
          if (m === l) nx = -1;
          else if (m === rr) nx = 1;
          else if (m === n) nz = -1;
          else nz = 1;
          depth = m + r;
        }
        pos.x += nx * depth;
        pos.z += nz * depth;
        moved = true;
        any = true;
        if (depth >= best) {
          best = depth;
          hit.nx = nx;
          hit.nz = nz;
          hit.box = b;
          hit.depth = depth;
        }
      }
      if (!moved) break;
    }
    return any;
  }

  /** Highest surface (terrain or box top) the cylinder can rest on. Sets this.supBox. */
  supportAt(x, z, r, prevFeetY, stepUp) {
    let y = this.heightAt(x, z);
    this.supBox = null;
    const list = this.queryBoxes(x, z, r);
    const rr = (r - 0.03) * (r - 0.03);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.maxY <= y || b.maxY > prevFeetY + stepUp) continue;
      const dx = x - clamp(x, b.minX, b.maxX);
      const dz = z - clamp(z, b.minZ, b.maxZ);
      if (dx * dx + dz * dz < rr) {
        y = b.maxY;
        this.supBox = b;
      }
    }
    return y;
  }

  /** Lowest box underside at or above the head. Infinity when the sky is clear. */
  ceilingAt(x, z, r, headY) {
    let c = Infinity;
    const list = this.queryBoxes(x, z, r);
    const rr = (r - 0.03) * (r - 0.03);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.minY < headY - 0.05 || b.minY >= c) continue;
      const dx = x - clamp(x, b.minX, b.maxX);
      const dz = z - clamp(z, b.minZ, b.maxZ);
      if (dx * dx + dz * dz < rr) c = b.minY;
    }
    return c;
  }

  /** Nearest box side within `range` of the cylinder surface, without moving anything. */
  probeWall(x, z, r, feetY, headY, range, hit) {
    let best = range + r;
    let found = false;
    const list = this.queryBoxes(x, z, r + range + 0.1);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (feetY + 0.3 >= b.maxY || headY <= b.minY) continue;
      const cx = clamp(x, b.minX, b.maxX);
      const cz = clamp(z, b.minZ, b.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      const d = Math.hypot(dx, dz);
      if (d < best && d > 1e-5) {
        best = d;
        hit.nx = dx / d;
        hit.nz = dz / d;
        hit.box = b;
        hit.depth = 0;
        found = true;
      }
    }
    return found;
  }

  /** True when a cylinder standing at (x, y, z) does not intersect any box. */
  isClear(x, y, z, r, height, ignore = null) {
    const list = this.queryBoxes(x, z, r);
    const rr = (r - 0.05) * (r - 0.05);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b === ignore) continue;
      if (y + 0.05 >= b.maxY || y + height <= b.minY) continue;
      const dx = x - clamp(x, b.minX, b.maxX);
      const dz = z - clamp(z, b.minZ, b.maxZ);
      if (dx * dx + dz * dz < rr) return false;
    }
    return true;
  }

  pointInBox(x, y, z, pad = 0) {
    const list = this.queryBoxes(x, z, pad + 0.01);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (
        x > b.minX - pad &&
        x < b.maxX + pad &&
        y > b.minY - pad &&
        y < b.maxY + pad &&
        z > b.minZ - pad &&
        z < b.maxZ + pad
      )
        return true;
    }
    return false;
  }

  /** Terrain or box top under a point, ignoring anything above `fromY`. */
  surfaceAt(x, z, fromY = Infinity) {
    let y = this.heightAt(x, z);
    const list = this.queryBoxes(x, z, 0.01);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.maxY > y && b.maxY <= fromY) y = b.maxY;
    }
    return y;
  }

  // ---------------------------------------------------------------- rays

  /** The ground as it is drawn at (x, z). A crater draws it where it collides. */
  shownHeightAt(x, z) {
    return this.heightAt(x, z);
  }

  /**
   * The first thing a ray from (ox, oy, oz) along the unit vector (dx, dy, dz) runs into within
   * `max` metres: a box or the ground (as it is drawn: shownHeightAt). Fills `out` with { t, x, y, z, nx, ny, nz, box } (box is null
   * for the ground) and returns true; false if it meets nothing. Boxes are met exactly; the ground
   * is stepped along every RAY_STEP metres and then narrowed down, so a ray that only grazes a sharp
   * crest can pass through it. A box the ray starts inside is not met.
   */
  ray(ox, oy, oz, dx, dy, dz, max, out) {
    let best = max;
    let found = false;
    // boxes: the ray in stretches, each tested against the boxes near it
    for (let s = 0; s < best; s += RAY_SEG) {
      const e = Math.min(s + RAY_SEG, best);
      const m = (s + e) / 2;
      const list = this.queryBoxes(ox + dx * m, oz + dz * m, (e - s) / 2 + 0.1);
      for (let i = 0; i < list.length; i++) {
        const t = slab(list[i], ox, oy, oz, dx, dy, dz, _n);
        if (t < best) {
          best = t;
          found = true;
          out.box = list[i];
          out.nx = _n.x;
          out.ny = _n.y;
          out.nz = _n.z;
        }
      }
    }
    // the ground, up to the nearest box
    let prev = 0;
    for (let t = RAY_STEP; prev < best; t += RAY_STEP) {
      const tt = Math.min(t, best);
      if (oy + dy * tt > this.shownHeightAt(ox + dx * tt, oz + dz * tt)) {
        prev = tt;
        continue;
      }
      let lo = prev;
      let hi = tt;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (oy + dy * mid > this.shownHeightAt(ox + dx * mid, oz + dz * mid)) lo = mid;
        else hi = mid;
      }
      best = hi;
      found = true;
      out.box = null;
      this.normalAt(ox + dx * hi, oz + dz * hi, _n);
      out.nx = _n.x;
      out.ny = _n.y;
      out.nz = _n.z;
      break;
    }
    if (!found) return false;
    out.t = best;
    out.x = ox + dx * best;
    out.y = oy + dy * best;
    out.z = oz + dz * best;
    return true;
  }

  // ---------------------------------------------------------------- generation

  generate() {
    const rnd = this.rnd;
    const th = this.theme;
    const n = this.n;
    const c = this.cell;
    const half = this.half;
    const noise = makeNoise(this.seed * 131 + 7);
    const R = GAME.PLAY_RADIUS;

    const hills = [];
    for (let i = 0; i < th.hills; i++) {
      const a = rnd() * TAU;
      const d = rnd.range(45, R - 45);
      hills.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: rnd.range(26, 46), h: rnd.range(9, 19) * (rnd.chance(0.2) ? -0.5 : 1) });
    }

    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -half + i * c;
        const z = -half + j * c;
        let h = noise.fbm(x / 95, z / 95, 4) * th.amp + noise.fbm(x / 28 + 40, z / 28 - 17, 2) * 1.4;
        for (const hl of hills) {
          const dd = ((x - hl.x) ** 2 + (z - hl.z) ** 2) / (hl.r * hl.r);
          if (dd < 4) h += hl.h * Math.exp(-dd * 1.6);
        }
        const r = Math.hypot(x, z);
        // calm bowl around the spawn so the first seconds are readable
        const sp = clamp(1 - r / 22, 0, 1);
        h = lerp(h, 0, smooth(sp));
        // steep rim: the map is a crater you can surf but not leave
        if (r > R - 16) h += (r - (R - 16)) ** 2 * 0.22;
        this.heights[j * n + i] = h;
      }
    }

    const placed = [{ x: 0, z: 0, r: 16 }];
    const place = (radius, minR, maxR, tries = 40) => {
      for (let t = 0; t < tries; t++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd.range((minR / maxR) ** 2, 1)) * maxR;
        const x = Math.round(Math.cos(a) * d);
        const z = Math.round(Math.sin(a) * d);
        let ok = true;
        for (const p of placed) {
          if ((p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + radius) ** 2) {
            ok = false;
            break;
          }
        }
        if (ok) {
          placed.push({ x, z, r: radius });
          return { x, z };
        }
      }
      return null;
    };

    const structure = (radius, minR, maxR, build) => {
      const p = place(radius, minR, maxR);
      if (!p) return;
      const base = this.flatten(p.x, p.z, radius);
      build(p.x, p.z, base);
    };
    const maxR = R - 26;

    // --- towers: three mantle-height tiers with a chest on top
    for (let i = 0; i < 6; i++) {
      structure(9, 30, maxR, (x, z, y) => {
        const sx = rnd.chance(0.5) ? 1 : -1;
        const sz = rnd.chance(0.5) ? 1 : -1;
        this.addBox(x - 5, x + 5, y - 3, y + 2, z - 5, z + 5);
        this.addBox(x + sx * 5 - 3.5 * (sx + 1), x + sx * 5 + 3.5 * (1 - sx), y + 2, y + 4.1, z + sz * 5 - 3.5 * (sz + 1), z + sz * 5 + 3.5 * (1 - sz));
        const cx = x + sx * 3;
        const cz = z + sz * 3;
        this.addBox(cx - 2, cx + 2, y + 4.1, y + 6.2, cz - 2, cz + 2);
        this.sites.push({ type: 'chest', x: cx, z: cz, y: y + 6.2, high: true });
      });
    }

    // --- alleys: two tall walls close together = wall-jump chimney, prize on top
    for (let i = 0; i < 4; i++) {
      structure(11, 40, maxR, (x, z, y) => {
        const alongX = rnd.chance(0.5);
        const L = 8;
        const gap = 1.9;
        const th2 = 1.8;
        const H = rnd.range(8, 10.5);
        if (alongX) {
          this.addBox(x - L, x + L, y - 3, y + H, z - gap - th2, z - gap);
          this.addBox(x - L, x + L, y - 3, y + H, z + gap, z + gap + th2);
          this.addBox(x + L - 4, x + L, y + H - 0.7, y + H, z - gap, z + gap);
          this.sites.push({ type: 'chest', x: x + L - 2, z, y: y + H, high: true });
        } else {
          this.addBox(x - gap - th2, x - gap, y - 3, y + H, z - L, z + L);
          this.addBox(x + gap, x + gap + th2, y - 3, y + H, z - L, z + L);
          this.addBox(x - gap, x + gap, y + H - 0.7, y + H, z + L - 4, z + L);
          this.sites.push({ type: 'chest', x, z: z + L - 2, y: y + H, high: true });
        }
      });
    }

    // --- pillar fields: hop across the tops
    for (let i = 0; i < 6; i++) {
      structure(9, 26, maxR, (x, z, y) => {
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

    // golden statues, gathered here and put down last (see the end of this function)
    const statues = [];

    // --- arches: run under, mantle over (a golden statue waits on top)
    for (let i = 0; i < 5; i++) {
      structure(7, 26, maxR, (x, z, y) => {
        const alongX = rnd.chance(0.5);
        const s = 3.4;
        const H = rnd.range(3.6, 4.6);
        statues.push({ x, z, y: y + H + 1, high: true });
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

    // --- ruins: broken walls of mixed heights around a slab (every other one keeps a golden statue in its corner)
    for (let i = 0; i < 9; i++) {
      structure(8, 22, maxR, (x, z, y) => {
        const hs = [1.1, 2.1, 3.2, 4.4];
        if (i % 2 === 0) statues.push({ x: x - 3.2, z: z - 3.2 });
        this.addBox(x - 5, x + 5, y - 3, y + rnd.pick(hs), z - 5, z - 4.1);
        this.addBox(x - 5, x - 4.1, y - 3, y + rnd.pick(hs), z - 4.1, z + rnd.range(0, 5));
        if (rnd.chance(0.7)) this.addBox(x + 4.1, x + 5, y - 3, y + rnd.pick(hs), z - 4.1, z + rnd.range(-1, 4));
        if (rnd.chance(0.5)) this.addBox(x - 2, x + 2.5, y - 3, y + 0.45, z - 1, z + 3);
      });
    }

    // --- single long walls
    for (let i = 0; i < 12; i++) {
      structure(7, 20, maxR, (x, z, y) => {
        const L = rnd.range(4, 7);
        const H = rnd.range(2.2, 5.5);
        if (rnd.chance(0.5)) this.addBox(x - L, x + L, y - 3, y + H, z - 0.5, z + 0.5);
        else this.addBox(x - 0.5, x + 0.5, y - 3, y + H, z - L, z + L);
      });
    }

    // --- boulders
    for (let i = 0; i < 40; i++) {
      const p = place(3, 18, R - 20, 10);
      if (!p) continue;
      const w = rnd.range(1, 2.2);
      const d = rnd.range(1, 2.2);
      const H = rnd.range(0.9, 2.6);
      const y = this.heightAt(p.x, p.z);
      this.addBox(p.x - w, p.x + w, y - 2, y + H, p.z - d, p.z + d, 'rock');
    }

    // --- kicker ramps stamped into the terrain: slide in, get launched
    for (let i = 0; i < 9; i++) {
      const p = place(10, 30, maxR, 20);
      if (!p) continue;
      const ang = Math.floor(rnd() * 4) * (Math.PI / 2) + rnd.range(-0.4, 0.4);
      this.stampKicker(p.x, p.z, ang, rnd.range(10, 14), 7.5, rnd.range(2.6, 3.8));
    }

    // --- interactable sites on open ground
    const site = (type, radius, minR, maxR2, extra) => {
      const p = place(radius, minR, maxR2, 60);
      if (!p) return null;
      const s = { type, x: p.x, z: p.z, y: this.heightAt(p.x, p.z), ...extra };
      this.sites.push(s);
      return s;
    };
    const gate = site('gate', 9, 105, maxR - 6);
    if (gate) this.flatten(gate.x, gate.z, 8), (gate.y = this.heightAt(gate.x, gate.z));
    for (let i = 0; i < 6; i++) {
      const s = site('charge', 6, 30, maxR);
      if (s) this.flatten(s.x, s.z, 5), (s.y = this.heightAt(s.x, s.z));
    }
    for (let i = 0; i < 2; i++) site('magnet', 4, 40, maxR);
    for (let i = 0; i < 2; i++) site('greed', 4, 40, maxR);
    for (let i = 0; i < 2; i++) site('challenge', 6, 50, maxR);
    for (let i = 0; i < 2; i++) site('idol', 4, 45, maxR);
    site('peddler', 5, 30, 90);
    for (let i = 0; i < 12; i++) site('chest', 3, 22, maxR);
    for (let i = 0; i < 7; i++) {
      const s = site('pad', 4, 25, maxR);
      if (s) this.pads.push({ x: s.x, z: s.z, y: s.y, r: 1.7 });
    }

    // --- trees and pots are small, so they skip the big-footprint rejection list
    for (let i = 0; i < th.trees; i++) {
      const a = rnd() * TAU;
      const d = Math.sqrt(rnd.range(0.01, 1)) * (R - 14);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (d < 14) continue;
      let ok = true;
      for (const p of placed) {
        if ((p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + 1.5) ** 2) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const y = this.heightAt(x, z);
      const H = rnd.range(4.5, 8);
      this.addBox(x - 0.35, x + 0.35, y - 1, y + H, z - 0.35, z + 0.35, 'trunk', { canopy: rnd.range(1.8, 3) });
    }
    for (let i = 0; i < 70; i++) {
      const a = rnd() * TAU;
      const d = Math.sqrt(rnd.range(0.005, 1)) * (R - 20);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (this.pointInBox(x, this.heightAt(x, z) + 0.5, z, 0.6)) continue;
      this.sites.push({ type: 'pot', x, z, y: this.heightAt(x, z) });
    }

    // --- golden statues: the ones on arches and in ruins, and a few more out in the open. They
    // roll their own dice and come last, so the rest of a seed's map is the same as before they
    // existed. Each carries `roll`, which picks its buff (data.js: statueBuff); the same map
    // holds the same buffs for everybody who plays it.
    const srnd = mulberry32(this.seed * 104729 + 71);
    for (let i = 0, made = 0; i < 60 && made < 6; i++) {
      const a = srnd() * TAU;
      const d = Math.sqrt(srnd.range((24 / maxR) ** 2, 1)) * maxR;
      const x = Math.round(Math.cos(a) * d * 10) / 10;
      const z = Math.round(Math.sin(a) * d * 10) / 10;
      if (placed.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + 1.5) ** 2)) continue;
      if (statues.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < 30 ** 2)) continue;
      if (this.pointInBox(x, this.heightAt(x, z) + 0.8, z, 0.9)) continue;
      statues.push({ x, z });
      made++;
    }
    for (const s of statues) this.sites.push({ type: 'statue', x: s.x, z: s.z, y: s.high ? s.y : this.heightAt(s.x, s.z), high: !!s.high, roll: srnd() });

    this.spawn = { x: 0, y: this.heightAt(0, 0), z: 0 };
    return this;
  }

  /** Blend the terrain to one height inside a disc; returns that height. */
  flatten(x0, z0, radius) {
    const c = this.cell;
    const n = this.n;
    const target = this.heightAt(x0, z0);
    const outer = radius + 7;
    const i0 = Math.max(0, Math.floor((x0 - outer + this.half) / c));
    const i1 = Math.min(n - 1, Math.ceil((x0 + outer + this.half) / c));
    const j0 = Math.max(0, Math.floor((z0 - outer + this.half) / c));
    const j1 = Math.min(n - 1, Math.ceil((z0 + outer + this.half) / c));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = -this.half + i * c;
        const z = -this.half + j * c;
        const d = Math.hypot(x - x0, z - z0);
        const t = 1 - smooth(clamp((d - radius) / 7, 0, 1));
        const k = j * n + i;
        this.heights[k] = lerp(this.heights[k], target, t);
      }
    }
    return target;
  }

  /** Wedge that rises along `ang` then drops off sharply: a launch ramp. */
  stampKicker(x0, z0, ang, len, width, height) {
    const c = this.cell;
    const n = this.n;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const reach = len + width;
    const i0 = Math.max(0, Math.floor((x0 - reach + this.half) / c));
    const i1 = Math.min(n - 1, Math.ceil((x0 + reach + this.half) / c));
    const j0 = Math.max(0, Math.floor((z0 - reach + this.half) / c));
    const j1 = Math.min(n - 1, Math.ceil((z0 + reach + this.half) / c));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = -this.half + i * c - x0;
        const z = -this.half + j * c - z0;
        const u = x * dx + z * dz + len / 2;
        const v = -x * dz + z * dx;
        if (u < 0 || u > len || Math.abs(v) > width / 2) continue;
        const side = smooth(clamp((width / 2 - Math.abs(v)) / 1.5, 0, 1));
        this.heights[j * n + i] += height * (u / len) * side;
      }
    }
    this.kickers.push({ x: x0, z: z0, ang, len, width, height });
  }
}

/** Tiny hand-built world for the physics tests: flat floor, one wall, one ledge, one slope. */
export function makeTestWorld() {
  const w = new World(1, 0);
  // slope: for x > 40 the ground falls 1 m per 3 m (about 18 degrees)
  for (let j = 0; j < w.n; j++) {
    for (let i = 0; i < w.n; i++) {
      const x = -w.half + i * w.cell;
      w.heights[j * w.n + i] = x > 40 ? -(x - 40) / 3 : 0;
    }
  }
  w.addBox(-0.5, 0.5, -1, 12, -30, 30); // tall wall at x = 0
  w.addBox(3.2, 4.2, -1, 12, -30, 30); // parallel wall -> chimney between x=0.5 and x=3.2
  w.addBox(-20, -14, -1, 2, -6, 6); // 2 m ledge to mantle
  w.spawn = { x: -8, y: 0, z: 0 };
  return w;
}

/**
 * The practice course: a flat field with one station per movement skill, laid out along +X from
 * the spawn. `stations` name what each one trains (the game shows the text when you walk in;
 * `text(k)` gets a function that names the key bound to an action). `dummies` are where the
 * training targets stand.
 */
export function makePracticeWorld() {
  const w = new World(4242, 0);
  const rnd = w.rnd;
  const noise = makeNoise(977);
  const R = GAME.PLAY_RADIUS;
  const n = w.n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -w.half + i * w.cell;
      const z = -w.half + j * w.cell;
      // level around the course, rolling ground beyond it
      const off = Math.max(Math.abs(z) - 62, Math.abs(x) - 128, 0);
      let h = noise.fbm(x / 70, z / 70, 3) * 9 * smooth(clamp(off / 45, 0, 1));
      // slide hill: up a short face, over a flat top, down a long slope
      const side = smooth(clamp((15 - Math.abs(z)) / 5, 0, 1));
      let hill = 0;
      if (x > 22 && x <= 38) hill = ((x - 22) / 16) * 7;
      else if (x > 38 && x <= 42) hill = 7;
      else if (x > 42 && x < 74) hill = 7 * (1 - (x - 42) / 32);
      h += hill * side;
      const r = Math.hypot(x, z);
      if (r > R - 16) h += (r - (R - 16)) ** 2 * 0.22; // the same crater wall every stage has
      w.heights[j * n + i] = h;
    }
  }
  w.stampKicker(84, 0, 0, 12, 8, 3.2);

  // lane posts: something to judge speed against
  for (let x = -78; x <= -54; x += 6) {
    for (const z of [-5, 5]) w.addBox(x - 0.25, x + 0.25, -1, 1.3, z - 0.25, z + 0.25);
  }
  // dash jump: two blocks and a gap a plain jump will not clear
  w.addBox(-50, -44, -1, 1.6, -4, 4);
  w.addBox(-34, -27, -1, 1.6, -4, 4);
  // mantle steps: each riser is higher than a jump
  w.addBox(-22, -18, -1, 2.0, -4, 4);
  w.addBox(-18, -14, -1, 4.0, -4, 4);
  w.addBox(-14, -9, -1, 6.0, -4, 4);
  // wall-jump chimney with a ledge across the far end
  w.addBox(-3, 13, -1, 9, 1.9, 3.7);
  w.addBox(-3, 13, -1, 9, -3.7, -1.9);
  w.addBox(9, 13, 8.3, 9, -1.9, 1.9);
  // bounce pad and a roof to land on
  w.pads.push({ x: 104, z: 0, y: w.heightAt(104, 0), r: 1.7 });
  w.addBox(110, 120, -1, 6.5, -6, 6);
  // strafe circle
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const px = -30 + Math.cos(a) * 9;
    const pz = -36 + Math.sin(a) * 9;
    w.addBox(px - 0.6, px + 0.6, -1, 3 + (i % 2), pz - 0.6, pz + 0.6);
  }
  // trees well clear of the course
  for (let i = 0; i < 90; i++) {
    const a = rnd() * TAU;
    const d = rnd.range(70, R - 16);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (Math.abs(z) < 60 && Math.abs(x) < 132) continue;
    const y = w.heightAt(x, z);
    w.addBox(x - 0.35, x + 0.35, y - 1, y + rnd.range(4.5, 8), z - 0.35, z + 0.35, 'trunk', { canopy: rnd.range(1.8, 3) });
  }

  w.stations = [
    { x: -72, z: 0, rx: 12, rz: 7, title: 'Bunny hop lane', text: (k) => `Hold ${k('jump')} to hop the moment you land. In the air, let go of ${k('forward')}, hold ${k('left')} or ${k('right')} and turn the camera the same way: the speed readout should climb.` },
    { x: -40, z: 0, rx: 12, rz: 7, title: 'Dash jump', text: (k) => `Climb the block. Press ${k('dash')}, then ${k('jump')} when the stamina bars glow blue, and clear the gap.` },
    { x: -16, z: 0, rx: 9, rz: 7, title: 'Mantle steps', text: (k) => `Jump at a ledge and hold ${k('forward')} into it to climb. Hold ${k('crouch')} while climbing to glide off the top; tap ${k('jump')} at the very end for a superglide.` },
    { x: 5, z: 0, rx: 10, rz: 7, title: 'Wall-jump chimney', text: (k) => `Jump between the walls and press ${k('jump')} again at each one. Push toward a wall for height, away from it for distance. The ledge is at the far end.` },
    { x: 46, z: 0, rx: 28, rz: 14, title: 'Slide hill', text: (k) => `Run over the top and hold ${k('crouch')} on the way down. Jump out of the slide at the bottom to keep the speed. The ramp after it throws you.` },
    { x: 106, z: 0, rx: 9, rz: 8, title: 'Bounce pad', text: () => 'Step on it. An air dash or air jump at the top carries you onto the roof.' },
    { x: -30, z: 34, rx: 14, rz: 12, title: 'Training yard', text: (k) => `The dummies stand still and come back. Try your weapon and ${k('ability')}, your hero ability.` },
    { x: -30, z: -36, rx: 14, rz: 13, title: 'Strafe circle', text: (k) => `Circle the pillars in the air: hold ${k('left')} or ${k('right')} and keep turning the camera into the turn without touching ${k('forward')}.` },
  ];
  w.dummies = [
    { type: 'grub', x: -36, z: 32 },
    { type: 'grub', x: -33, z: 36 },
    { type: 'grub', x: -29, z: 38 },
    { type: 'grub', x: -25, z: 36 },
    { type: 'grub', x: -22, z: 32 },
    { type: 'brute', x: -29, z: 30, hpMul: 4 },
  ];
  w.spawn = { x: -86, y: w.heightAt(-86, 0), z: 0 };
  return w;
}
