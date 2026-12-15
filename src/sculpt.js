// Sculpting. A model is a list of soft shapes (ellipsoids, capsules, rounded boxes...) that are
// blended into one skin, the way lumps of clay are pressed together, and then meshed. Each shape
// is a signed distance function; the blend is a smooth minimum; the mesh comes from surface nets
// over a grid, with every vertex pulled onto the true surface and given the surface's own normal.
// Colours, glow and animation weights are blended across the joins the same way the shapes are.
//
// A shape's `opt` may hold:
//   k        blend radius with what is already there (0 = a hard join). Default comes from the model.
//   kc       how wide the colour change across the join is (default: narrower than k)
//   cut      carve the shape out instead of adding it (mouths, sockets)
//   paint    do not change the form: recolour the skin wherever the shape reaches (bands, patches)
//   detail   meshed on its own, finely, and laid over the skin (eyes, teeth, studs)
//   level    for a detail ellipsoid: its own fineness (0, 1, 2) instead of the model's detailLevel
//   solid    a thin shape that must stay a form of its own (never turned into paint)
//   rot      [rx, ry, rz] Euler rotation
//   round    corner radius of boxes and cylinders
//   taper    boxes: [x, z] scale of the top face; cylinders: scale of the top radius
//   bump     [amplitude, frequency, seed] lumps (rock, foliage)
//   top, shade, glow, tint, sway, anim   as in geo.js part()

import * as THREE from 'three';

const NO = Object.freeze({});
const BIG = 1e3;
const _c = new THREE.Color();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const rgb = (hex) => {
  _c.set(hex);
  return [_c.r, _c.g, _c.b];
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ------------------------------------------------------------------ shapes

/** Ellipsoid: centre and three radii. */
export const ell = (color, x, y, z, rx, ry = rx, rz = rx, opt = NO) => ({ isShape: true, kind: 'ell', color, x, y, z, rx, ry, rz, opt });
/** Capsule or round cone between two points, with a radius at each end. */
export const cap = (color, ax, ay, az, bx, by, bz, ra, rb = ra, opt = NO) => ({ isShape: true, kind: 'cap', color, ax, ay, az, bx, by, bz, ra, rb, opt });
/** Rounded box: centre and half extents. */
export const rbox = (color, x, y, z, hx, hy, hz, opt = NO) => ({ isShape: true, kind: 'box', color, x, y, z, hx, hy, hz, opt });
/** Rounded cylinder standing on its axis (local y): radius and half height. opt.rz gives an oval. */
export const rcyl = (color, x, y, z, r, hy, opt = NO) => ({ isShape: true, kind: 'cyl', color, x, y, z, rx: r, rz: opt.rz || r, hy, opt });
/** Torus around local y: ring radius and tube radius. */
export const torus = (color, x, y, z, R, r, opt = NO) => ({ isShape: true, kind: 'tor', color, x, y, z, R0: R, r, opt });

/** A bent limb: capsules chained through `pts` ([x, y, z] each) with a radius at every point. */
export function tube(color, pts, radii, opt = NO) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const ra = Array.isArray(radii) ? radii[i] : radii;
    const rb = Array.isArray(radii) ? radii[i + 1] : radii;
    out.push(cap(color, a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, opt));
  }
  return out;
}

/** The same shape on the other side of the body (x mirrored). `patch` overrides options, e.g. the walk phase. */
export function flip(s, patch = null) {
  const o = { ...s.opt, ...(patch || NO) };
  if (s.opt.rot) o.rot = [s.opt.rot[0], -s.opt.rot[1], -s.opt.rot[2]];
  if (s.kind === 'cap') return { ...s, ax: -s.ax, bx: -s.bx, opt: o };
  return { ...s, x: -s.x, opt: o };
}

/** Shapes for both sides: fn(side) is called with +1 and -1 and may return one shape or a list. */
export function both(fn) {
  return [fn(1), fn(-1)].flat();
}

// ------------------------------------------------------------------ distance functions

function prep(s) {
  const o = s.opt || NO;
  const q = { ...s, o };
  q.mode = o.cut ? 'cut' : o.paint ? 'paint' : o.detail ? 'detail' : 'add';
  q.col = rgb(s.color);
  q.top = o.top !== undefined ? rgb(o.top) : null;
  q.shade = o.shade || null;
  q.glow = o.glow || 0;
  q.tint = o.tint || 0;
  q.sway = o.sway || 0;
  q.anim = o.anim || null;
  q.ba = o.bump ? o.bump[0] : 0;
  q.bf = o.bump ? o.bump[1] : 0;
  q.bs = o.bump ? o.bump[2] || 0 : 0;
  q.R = null;
  if (o.rot && (o.rot[0] || o.rot[1] || o.rot[2])) {
    _m.makeRotationFromEuler(_e.set(o.rot[0], o.rot[1], o.rot[2]));
    q.R = Array.from(_m.elements);
  }
  if (s.kind === 'box') {
    q.r = o.round !== undefined ? o.round : Math.min(s.hx, s.hy, s.hz) * 0.42;
    q.tx = o.taper ? o.taper[0] : 1;
    q.tz = o.taper ? o.taper[1] : 1;
  } else if (s.kind === 'cyl') {
    q.r = o.round !== undefined ? o.round : Math.min(s.rx, s.rz, s.hy) * 0.4;
    q.t = typeof o.taper === 'number' ? o.taper : 1;
  }
  return q;
}

/** Smallest thickness of a shape, in metres. */
function thickness(q) {
  switch (q.kind) {
    case 'ell':
      return 2 * Math.min(q.rx, q.ry, q.rz);
    case 'box':
      return 2 * Math.min(q.hx * Math.min(1, q.tx), q.hy, q.hz * Math.min(1, q.tz));
    case 'cyl':
      return 2 * Math.min(q.rx, q.rz, q.hy);
    case 'rc':
      return 2 * Math.max(q.r1, q.r2) * Math.min(q.ax, q.az);
    case 'cap':
      return 2 * Math.max(q.ra, q.rb);
    default:
      return 2 * q.r;
  }
}

/** Fatten a shape until nothing about it is thinner than `t`. */
function fatten(q, t) {
  const h = t / 2;
  switch (q.kind) {
    case 'ell':
      q.rx = Math.max(q.rx, h);
      q.ry = Math.max(q.ry, h);
      q.rz = Math.max(q.rz, h);
      break;
    case 'box':
      q.hx = Math.max(q.hx, h / Math.min(1, q.tx));
      q.hy = Math.max(q.hy, h);
      q.hz = Math.max(q.hz, h / Math.min(1, q.tz));
      q.r = Math.min(q.r, q.hx, q.hy, q.hz);
      break;
    case 'cyl':
      q.rx = Math.max(q.rx, h);
      q.rz = Math.max(q.rz, h);
      q.hy = Math.max(q.hy, h);
      break;
    case 'rc': {
      const f = h / (Math.max(q.r1, q.r2) * Math.min(q.ax, q.az));
      q.r1 *= f;
      q.r2 *= f;
      break;
    }
    case 'cap': {
      const f = h / Math.max(q.ra, q.rb);
      q.ra *= f;
      q.rb *= f;
      break;
    }
    default:
      q.r = Math.max(q.r, h);
  }
}

function bounds(q) {
  let cx = q.x;
  let cy = q.y;
  let cz = q.z;
  let ex;
  let ey;
  let ez;
  switch (q.kind) {
    case 'cap': {
      const r = Math.max(q.ra, q.rb);
      q.bb = [Math.min(q.ax, q.bx) - r, Math.min(q.ay, q.by) - r, Math.min(q.az, q.bz) - r, Math.max(q.ax, q.bx) + r, Math.max(q.ay, q.by) + r, Math.max(q.az, q.bz) + r];
      q.y0 = q.bb[1];
      q.y1 = q.bb[4];
      q.cx = (q.ax + q.bx) / 2;
      q.cy = (q.ay + q.by) / 2;
      q.cz = (q.az + q.bz) / 2;
      return;
    }
    case 'ell':
      ex = q.rx;
      ey = q.ry;
      ez = q.rz;
      break;
    case 'box':
      ex = q.hx * Math.max(1, q.tx);
      ey = q.hy;
      ez = q.hz * Math.max(1, q.tz);
      break;
    case 'cyl':
      ex = q.rx * Math.max(1, q.t);
      ey = q.hy;
      ez = q.rz * Math.max(1, q.t);
      break;
    case 'rc': {
      const r = Math.max(q.r1, q.r2);
      ex = r * q.ax;
      ey = q.hy + r;
      ez = r * q.az;
      break;
    }
    default:
      ex = ez = q.R0 + q.r;
      ey = q.r;
  }
  if (q.R) {
    const R = q.R;
    const wx = Math.abs(R[0]) * ex + Math.abs(R[4]) * ey + Math.abs(R[8]) * ez;
    const wy = Math.abs(R[1]) * ex + Math.abs(R[5]) * ey + Math.abs(R[9]) * ez;
    const wz = Math.abs(R[2]) * ex + Math.abs(R[6]) * ey + Math.abs(R[10]) * ez;
    ex = wx;
    ey = wy;
    ez = wz;
  }
  const b = Math.abs(q.ba);
  q.bb = [cx - ex - b, cy - ey - b, cz - ez - b, cx + ex + b, cy + ey + b, cz + ez + b];
  q.y0 = q.bb[1];
  q.y1 = q.bb[4];
  q.cx = cx;
  q.cy = cy;
  q.cz = cz;
}

function sdf(q, px, py, pz) {
  let d;
  if (q.kind === 'cap') {
    // round cone between two points (after Inigo Quilez)
    const bax = q.bx - q.ax;
    const bay = q.by - q.ay;
    const baz = q.bz - q.az;
    const l2 = bax * bax + bay * bay + baz * baz;
    const pax = px - q.ax;
    const pay = py - q.ay;
    const paz = pz - q.az;
    if (l2 < 1e-10) d = Math.sqrt(pax * pax + pay * pay + paz * paz) - Math.max(q.ra, q.rb);
    else {
      const rr = q.ra - q.rb;
      const a2 = l2 - rr * rr;
      const il2 = 1 / l2;
      const y = pax * bax + pay * bay + paz * baz;
      const z = y - l2;
      const vx = pax * l2 - bax * y;
      const vy = pay * l2 - bay * y;
      const vz = paz * l2 - baz * y;
      const x2 = vx * vx + vy * vy + vz * vz;
      const y2 = y * y * l2;
      const z2 = z * z * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(z) * a2 * z2 > k) d = Math.sqrt(x2 + z2) * il2 - q.rb;
      else if (Math.sign(y) * a2 * y2 < k) d = Math.sqrt(x2 + y2) * il2 - q.ra;
      else d = (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - q.ra;
    }
  } else {
    let x = px - q.x;
    let y = py - q.y;
    let z = pz - q.z;
    if (q.R) {
      const R = q.R;
      const lx = R[0] * x + R[1] * y + R[2] * z;
      const ly = R[4] * x + R[5] * y + R[6] * z;
      const lz = R[8] * x + R[9] * y + R[10] * z;
      x = lx;
      y = ly;
      z = lz;
    }
    switch (q.kind) {
      case 'ell': {
        const kx = x / q.rx;
        const ky = y / q.ry;
        const kz = z / q.rz;
        const k0 = Math.sqrt(kx * kx + ky * ky + kz * kz);
        const ax = kx / q.rx;
        const ay = ky / q.ry;
        const az = kz / q.rz;
        const k1 = Math.sqrt(ax * ax + ay * ay + az * az);
        d = k1 < 1e-9 ? -Math.min(q.rx, q.ry, q.rz) : (k0 * (k0 - 1)) / k1;
        break;
      }
      case 'box': {
        let hx = q.hx;
        let hz = q.hz;
        if (q.tx !== 1 || q.tz !== 1) {
          const t = clamp01((y + q.hy) / (2 * q.hy));
          hx *= 1 + (q.tx - 1) * t;
          hz *= 1 + (q.tz - 1) * t;
        }
        const r = Math.min(q.r, hx, q.hy, hz);
        const qx = Math.abs(x) - hx + r;
        const qy = Math.abs(y) - q.hy + r;
        const qz = Math.abs(z) - hz + r;
        const ox = Math.max(qx, 0);
        const oy = Math.max(qy, 0);
        const oz = Math.max(qz, 0);
        d = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
        break;
      }
      case 'cyl': {
        let rad = Math.min(q.rx, q.rz);
        const sx = q.rx / rad;
        const sz = q.rz / rad;
        if (q.t !== 1) rad *= 1 + (q.t - 1) * clamp01((y + q.hy) / (2 * q.hy));
        const r = Math.min(q.r, rad, q.hy);
        const dx = Math.hypot(x / sx, z / sz) - rad + r;
        const dy = Math.abs(y) - q.hy + r;
        d = Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r;
        break;
      }
      case 'rc': {
        // round cone along local y, from y = -hy (radius r1) to y = +hy (radius r2)
        const h = 2 * q.hy;
        const qx = Math.hypot(x / q.ax, z / q.az);
        const qy = y + q.hy;
        let b = (q.r1 - q.r2) / h;
        b = b > 0.98 ? 0.98 : b < -0.98 ? -0.98 : b;
        const a = Math.sqrt(1 - b * b);
        const k = -qx * b + qy * a;
        if (k < 0) d = Math.hypot(qx, qy) - q.r1;
        else if (k > a * h) d = Math.hypot(qx, qy - h) - q.r2;
        else d = qx * a + qy * b - q.r1;
        break;
      }
      default:
        d = Math.hypot(Math.hypot(x, z) - q.R0, y) - q.r;
    }
  }
  if (q.ba) d += q.ba * Math.sin(px * q.bf + q.bs) * Math.sin(py * q.bf + q.bs * 1.7 + 1.3) * Math.sin(pz * q.bf + q.bs * 2.3 + 2.1);
  return d;
}

// ------------------------------------------------------------------ from geo.js primitives

/**
 * What a geo.js primitive becomes when it is sculpted instead of drawn as it is. `prim` is the
 * primitive's name, the rest is what part() was called with. Returns null for the ones that stay
 * faceted on purpose (crystals).
 */
export function shapeFromPrim(prim, color, x, y, z, sx, sy, sz, rx, ry, rz, opt) {
  const o = { ...(opt || NO) };
  if (rx || ry || rz) o.rot = [rx, ry, rz];
  const name = typeof prim === 'string' ? prim : prim.name;
  switch (name) {
    case 'box':
      return rbox(color, x, y, z, sx / 2, sy / 2, sz / 2, o);
    case 'tbox': {
      // taperBox(wBottom, wTop, dBottom, dTop), one unit tall before scaling
      const s = { ...rbox(color, x, y, z, (prim.wb * sx) / 2, sy / 2, (prim.db * sz) / 2, o) };
      s.opt = { ...o, taper: [prim.wt / prim.wb, prim.dt / prim.db] };
      return s;
    }
    case 'cyl':
    case 'cyl6':
    case 'cyl12':
      return { ...rcyl(color, x, y, z, sx / 2, sy / 2, o), rz: sz / 2 };
    case 'taper':
      return { ...rcyl(color, x, y, z, sx / 2, sy / 2, { ...o, taper: 0.64 }), rz: sz / 2 };
    case 'cone':
    case 'cone4':
    case 'cone8': {
      const rm = Math.min(sx, sz) / 2;
      return { isShape: true, kind: 'rc', color, x, y, z, hy: sy / 2, r1: rm, r2: rm * 0.1, ax: sx / 2 / rm, az: sz / 2 / rm, opt: o };
    }
    case 'ico':
    case 'ico1':
    case 'dodec':
      return ell(color, x, y, z, sx / 2, sy / 2, sz / 2, o);
    case 'torus':
    case 'ring': {
      // three.js rings lie in the xy plane; the torus shape turns around local y
      _m.makeRotationFromEuler(_e.set(rx, ry, rz));
      const q = new THREE.Quaternion().setFromRotationMatrix(_m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
      _e.setFromQuaternion(q);
      o.rot = [_e.x, _e.y, _e.z];
      return torus(color, x, y, z, ((sx + sy) / 2) * 0.5, ((sx + sy) / 2) * (name === 'ring' ? 0.04 : 0.08), o);
    }
    default:
      if (o.soft) return ell(color, x, y, z, sx * 0.4, sy * 0.4, sz * 0.4, o);
      return null;
  }
}

// ------------------------------------------------------------------ meshing

function surfaceNets(f, NX, NY, NZ) {
  const CX = NX - 1;
  const CY = NY - 1;
  const cellVert = new Int32Array(CX * CY * (NZ - 1)).fill(-1);
  const verts = [];
  const quads = [];
  const corner = new Float32Array(8);
  for (let k = 0; k < NZ - 1; k++) {
    for (let j = 0; j < NY - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = f[i + (c & 1) + NX * (j + ((c >> 1) & 1) + NY * (k + ((c >> 2) & 1)))];
          corner[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (let a = 0; a < 8; a++) {
          for (let ax = 0; ax < 3; ax++) {
            const b = a | (1 << ax);
            if (b === a) continue;
            const fa = corner[a];
            const fb = corner[b];
            if (fa < 0 === fb < 0) continue;
            const t = fa / (fa - fb);
            sx += (a & 1) + (ax === 0 ? t : 0);
            sy += ((a >> 1) & 1) + (ax === 1 ? t : 0);
            sz += ((a >> 2) & 1) + (ax === 2 ? t : 0);
            n++;
          }
        }
        cellVert[i + CX * (j + CY * k)] = verts.length / 3;
        verts.push(i + sx / n, j + sy / n, k + sz / n);
      }
    }
  }
  const cv = (i, j, k) => cellVert[i + CX * (j + CY * k)];
  const quad = (a, b, c, d, flipIt) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flipIt) quads.push(d, c, b, a);
    else quads.push(a, b, c, d);
  };
  for (let k = 1; k < NZ - 1; k++) {
    for (let j = 1; j < NY - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const v = f[i + NX * (j + NY * k)] < 0;
        if (v !== f[i + 1 + NX * (j + NY * k)] < 0) quad(cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k), !v);
        if (v !== f[i + NX * (j + 1 + NY * k)] < 0) quad(cv(i - 1, j, k - 1), cv(i - 1, j, k), cv(i, j, k), cv(i, j, k - 1), !v);
        if (v !== f[i + NX * (j + NY * (k + 1))] < 0) quad(cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k), !v);
      }
    }
  }
  return { verts, quads };
}

/**
 * Mesh one blended body. `solid` are prepared add/cut shapes in order, `paint` recolour it.
 * Appends to `out` ({ pos, nrm, col, glow, anim, tint, sway, idx }).
 */
function meshBody(solid, paint, cell, kDef, o, out) {
  if (!solid.length) return;
  for (const s of solid) s.kE = s.o.k !== undefined ? s.o.k : kDef;
  let x0 = Infinity;
  let y0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let z1 = -Infinity;
  for (const s of solid) {
    if (s.mode !== 'add') continue;
    x0 = Math.min(x0, s.bb[0]);
    y0 = Math.min(y0, s.bb[1]);
    z0 = Math.min(z0, s.bb[2]);
    x1 = Math.max(x1, s.bb[3]);
    y1 = Math.max(y1, s.bb[4]);
    z1 = Math.max(z1, s.bb[5]);
  }
  if (!(x1 > x0)) return;
  const floor = o.floor;
  if (floor !== undefined) y0 = Math.max(y0, floor);
  const pad = 2.5 * cell;
  const ox = x0 - pad;
  const oy = y0 - pad;
  const oz = z0 - pad;
  const NX = Math.ceil((x1 - x0 + 2 * pad) / cell) + 1;
  const NY = Math.ceil((y1 - y0 + 2 * pad) / cell) + 1;
  const NZ = Math.ceil((z1 - z0 + 2 * pad) / cell) + 1;
  const f = new Float32Array(NX * NY * NZ).fill(BIG);
  for (const s of solid) {
    const m = s.kE + 1.5 * cell;
    s.m = m;
    const i0 = Math.max(0, Math.floor((s.bb[0] - m - ox) / cell));
    const i1 = Math.min(NX - 1, Math.ceil((s.bb[3] + m - ox) / cell));
    const j0 = Math.max(0, Math.floor((s.bb[1] - m - oy) / cell));
    const j1 = Math.min(NY - 1, Math.ceil((s.bb[4] + m - oy) / cell));
    const k0 = Math.max(0, Math.floor((s.bb[2] - m - oz) / cell));
    const k1 = Math.min(NZ - 1, Math.ceil((s.bb[5] + m - oz) / cell));
    const k = s.kE;
    const cut = s.mode === 'cut';
    for (let kk = k0; kk <= k1; kk++) {
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const id = i + NX * (j + NY * kk);
          const d = f[id];
          let d2 = sdf(s, ox + i * cell, oy + j * cell, oz + kk * cell);
          if (cut) {
            d2 = -d2;
            if (k > 0) {
              const h = clamp01(0.5 - (0.5 * (d - d2)) / k);
              f[id] = d * (1 - h) + d2 * h + k * h * (1 - h);
            } else f[id] = Math.max(d, d2);
          } else if (k > 0) {
            const h = clamp01(0.5 + (0.5 * (d - d2)) / k);
            f[id] = d * (1 - h) + d2 * h - k * h * (1 - h);
          } else f[id] = Math.min(d, d2);
        }
      }
    }
  }
  if (floor !== undefined) {
    for (let j = 0; j < NY; j++) {
      const lim = floor - (oy + j * cell);
      if (lim < -BIG / 2) continue;
      for (let kk = 0; kk < NZ; kk++) for (let i = 0; i < NX; i++) f[i + NX * (j + NY * kk)] = Math.max(f[i + NX * (j + NY * kk)], lim);
    }
  }

  // the same field at any point, for pulling vertices onto the surface and for normals
  const F = (x, y, z) => {
    let d = BIG;
    for (let n = 0; n < solid.length; n++) {
      const s = solid[n];
      const b = s.bb;
      const m = s.m;
      if (x < b[0] - m || x > b[3] + m || y < b[1] - m || y > b[4] + m || z < b[2] - m || z > b[5] + m) continue;
      const k = s.kE;
      let d2 = sdf(s, x, y, z);
      if (s.mode === 'cut') {
        d2 = -d2;
        if (k > 0) {
          const h = clamp01(0.5 - (0.5 * (d - d2)) / k);
          d = d * (1 - h) + d2 * h + k * h * (1 - h);
        } else d = Math.max(d, d2);
      } else if (k > 0) {
        const h = clamp01(0.5 + (0.5 * (d - d2)) / k);
        d = d * (1 - h) + d2 * h - k * h * (1 - h);
      } else d = Math.min(d, d2);
    }
    if (floor !== undefined) d = Math.max(d, floor - y);
    return d;
  };

  const net = surfaceNets(f, NX, NY, NZ);
  const nv = net.verts.length / 3;
  const base = out.pos.length / 3;
  const eps = cell * 0.3;
  const aoS = o.ao === undefined ? 0.45 : o.ao;
  const aoR = (o.aoReach || 3.2) * cell;
  const soft = cell * 0.55;
  const tc = [0, 0, 0];
  const colOf = (s, y) => {
    let r = s.col[0];
    let g = s.col[1];
    let b = s.col[2];
    if (s.top || s.shade) {
      const t = clamp01((y - s.y0) / (s.y1 - s.y0 || 1));
      if (s.top) {
        r += (s.top[0] - r) * t;
        g += (s.top[1] - g) * t;
        b += (s.top[2] - b) * t;
      }
      if (s.shade) {
        const kk = s.shade[0] + (s.shade[1] - s.shade[0]) * t;
        r *= kk;
        g *= kk;
        b *= kk;
      }
    }
    tc[0] = r;
    tc[1] = g;
    tc[2] = b;
  };
  for (let v = 0; v < nv; v++) {
    let x = ox + net.verts[v * 3] * cell;
    let y = oy + net.verts[v * 3 + 1] * cell;
    let z = oz + net.verts[v * 3 + 2] * cell;
    let gx = 0;
    let gy = 1;
    let gz = 0;
    for (let it = 0; it < 3; it++) {
      const d = F(x, y, z);
      gx = F(x + eps, y, z) - F(x - eps, y, z);
      gy = F(x, y + eps, z) - F(x, y - eps, z);
      gz = F(x, y, z + eps) - F(x, y, z - eps);
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
      if (it === 2) break;
      // distances are only approximate away from the surface, so never step far
      const step = Math.max(-cell, Math.min(cell, d / Math.max(gl / (2 * eps), 0.35)));
      x -= gx * step;
      y -= gy * step;
      z -= gz * step;
    }
    // what the skin is made of here
    let d = BIG;
    let cr = 0;
    let cg = 0;
    let cb = 0;
    let glowV = 0;
    let tintV = 0;
    let swayV = 0;
    let a0 = 0;
    let a1 = 0;
    let a2 = 0;
    let a3 = 0;
    let phW = 0;
    for (let n = 0; n < solid.length; n++) {
      const s = solid[n];
      const bb = s.bb;
      const m = s.m;
      if (x < bb[0] - m || x > bb[3] + m || y < bb[1] - m || y > bb[4] + m || z < bb[2] - m || z > bb[5] + m) continue;
      const k = s.kE;
      let d2 = sdf(s, x, y, z);
      let h;
      let hc;
      const kc = s.o.kc !== undefined ? s.o.kc : Math.max(k * 0.4, cell * 0.4);
      if (s.mode === 'cut') {
        d2 = -d2;
        h = k > 0 ? clamp01(0.5 - (0.5 * (d - d2)) / k) : d2 > d ? 1 : 0;
        hc = clamp01(0.5 - (0.5 * (d - d2)) / kc);
        d = k > 0 ? d * (1 - h) + d2 * h + k * h * (1 - h) : Math.max(d, d2);
      } else {
        h = k > 0 ? clamp01(0.5 + (0.5 * (d - d2)) / k) : d2 < d ? 1 : 0;
        hc = clamp01(0.5 + (0.5 * (d - d2)) / kc);
        d = k > 0 ? d * (1 - h) + d2 * h - k * h * (1 - h) : Math.min(d, d2);
      }
      colOf(s, y);
      cr += (tc[0] - cr) * hc;
      cg += (tc[1] - cg) * hc;
      cb += (tc[2] - cb) * hc;
      glowV += (s.glow - glowV) * hc;
      tintV += (s.tint - tintV) * hc;
      swayV += (s.sway * Math.max(0, y) - swayV) * h;
      let l = 0;
      let sw = 0;
      let sy = 0;
      const an = s.anim;
      if (an) {
        const arm = an.pivot !== undefined ? Math.max(0, an.pivot - y) : an.from !== undefined ? Math.max(0, y - an.from) : 1;
        l = (an.lift || 0) * (an.liftArm ? arm : 1);
        sw = (an.swing || 0) * arm;
        sy = (an.sway || 0) * arm;
      }
      a0 += (l - a0) * h;
      a1 += (sw - a1) * h;
      a2 += (sy - a2) * h;
      // the walk phase cannot be blended: it belongs to whichever animated shape owns most of the vertex
      if (an && h >= phW) {
        a3 = an.phase || 0;
        phW = h;
      } else phW *= 1 - h;
    }
    for (let n = 0; n < paint.length; n++) {
      const s = paint[n];
      const bb = s.bb;
      if (x < bb[0] - cell || x > bb[3] + cell || y < bb[1] - cell || y > bb[4] + cell || z < bb[2] - cell || z > bb[5] + cell) continue;
      const w = clamp01(0.5 - (sdf(s, x, y, z) - s.padE) / soft);
      if (w <= 0) continue;
      colOf(s, y);
      cr += (tc[0] - cr) * w;
      cg += (tc[1] - cg) * w;
      cb += (tc[2] - cb) * w;
      glowV += (s.glow - glowV) * w;
      tintV += (s.tint - tintV) * w;
    }
    if (aoS > 0) {
      // creases and armpits: how soon the surface is met again going outward
      const ao = clamp01(F(x + gx * aoR, y + gy * aoR, z + gz * aoR) / aoR);
      const kk = 1 - aoS * (1 - ao) * (1 - ao);
      cr *= kk;
      cg *= kk;
      cb *= kk;
    }
    out.pos.push(x, y, z);
    out.nrm.push(gx, gy, gz);
    out.col.push(cr, cg, cb);
    out.glow.push(glowV);
    out.tint.push(tintV);
    out.sway.push(swayV);
    out.anim.push(a0, a1, a2, a3);
  }
  // Triangles are wound to face the way the surface does. The grid gets this right on its own
  // nearly everywhere, but where a limb is about as thin as a cell, pulling the vertices onto the
  // surface can turn a triangle over, and a triangle facing inward is one the renderer throws away.
  const P = out.pos;
  const N = out.nrm;
  const q = net.quads;
  const tri = (a, b, c) => {
    const ux = P[b * 3] - P[a * 3];
    const uy = P[b * 3 + 1] - P[a * 3 + 1];
    const uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3];
    const vy = P[c * 3 + 1] - P[a * 3 + 1];
    const vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-18) return; // squashed to nothing
    const facing = fx * (N[a * 3] + N[b * 3] + N[c * 3]) + fy * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + fz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (facing >= 0) out.idx.push(a, b, c);
    else out.idx.push(a, c, b);
  };
  for (let i = 0; i < q.length; i += 4) {
    const a = base + q[i];
    const b = base + q[i + 1];
    const c = base + q[i + 2];
    const d = base + q[i + 3];
    // split along the shorter diagonal
    const ac = (P[a * 3] - P[c * 3]) ** 2 + (P[a * 3 + 1] - P[c * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[c * 3 + 2]) ** 2;
    const bd = (P[b * 3] - P[d * 3]) ** 2 + (P[b * 3 + 1] - P[d * 3 + 1]) ** 2 + (P[b * 3 + 2] - P[d * 3 + 2]) ** 2;
    if (ac <= bd) {
      tri(a, b, c);
      tri(a, c, d);
    } else {
      tri(a, b, d);
      tri(b, c, d);
    }
  }
}

/** One vertex of a detail shape: constant material, the shape's own gradient and animation. */
function emit(s, out, x, y, z, nx, ny, nz) {
  let k = 1;
  let cr = s.col[0];
  let cg = s.col[1];
  let cb = s.col[2];
  if (s.top || s.shade) {
    const t = clamp01((y - s.y0) / (s.y1 - s.y0 || 1));
    if (s.top) {
      cr += (s.top[0] - cr) * t;
      cg += (s.top[1] - cg) * t;
      cb += (s.top[2] - cb) * t;
    }
    if (s.shade) k = s.shade[0] + (s.shade[1] - s.shade[0]) * t;
  }
  const nl = Math.hypot(nx, ny, nz) || 1;
  out.pos.push(x, y, z);
  out.nrm.push(nx / nl, ny / nl, nz / nl);
  out.col.push(cr * k, cg * k, cb * k);
  out.glow.push(s.glow);
  out.tint.push(s.tint);
  out.sway.push(s.sway * Math.max(0, y));
  const an = s.anim;
  if (an) {
    const arm = an.pivot !== undefined ? Math.max(0, an.pivot - y) : an.from !== undefined ? Math.max(0, y - an.from) : 1;
    out.anim.push((an.lift || 0) * (an.liftArm ? arm : 1), (an.swing || 0) * arm, (an.sway || 0) * arm, an.phase || 0);
  } else out.anim.push(0, 0, 0, 0);
}

const BALLS = [];
/** An ellipsoid detail as a subdivided icosahedron: far fewer triangles than meshing it from the grid. */
function ball(s, level, out) {
  const src = BALLS[level] || (BALLS[level] = new THREE.IcosahedronGeometry(1, level).attributes.position.array);
  const R = s.R;
  for (let i = 0; i < src.length; i += 3) {
    const ux = src[i];
    const uy = src[i + 1];
    const uz = src[i + 2];
    let x = ux * s.rx;
    let y = uy * s.ry;
    let z = uz * s.rz;
    let nx = ux / s.rx;
    let ny = uy / s.ry;
    let nz = uz / s.rz;
    if (R) {
      const tx = R[0] * x + R[4] * y + R[8] * z;
      const ty = R[1] * x + R[5] * y + R[9] * z;
      const tz = R[2] * x + R[6] * y + R[10] * z;
      x = tx;
      y = ty;
      z = tz;
      const mx = R[0] * nx + R[4] * ny + R[8] * nz;
      const my = R[1] * nx + R[5] * ny + R[9] * nz;
      const mz = R[2] * nx + R[6] * ny + R[10] * nz;
      nx = mx;
      ny = my;
      nz = mz;
    }
    out.idx.push(out.pos.length / 3);
    emit(s, out, x + s.x, y + s.y, z + s.z, nx, ny, nz);
  }
}

/** A capsule detail as a tube with rounded ends. */
function stick(s, level, out) {
  const n = 6 + level * 2;
  let dx = s.bx - s.ax;
  let dy = s.by - s.ay;
  let dz = s.bz - s.az;
  const L = Math.hypot(dx, dy, dz) || 1e-6;
  dx /= L;
  dy /= L;
  dz /= L;
  // any direction square to the axis, then the one square to both
  let ux = Math.abs(dy) < 0.9 ? -dz : 0;
  let uy = Math.abs(dy) < 0.9 ? 0 : -dz;
  let uz = Math.abs(dy) < 0.9 ? dx : dy;
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = dy * uz - dz * uy;
  const vy = dz * ux - dx * uz;
  const vz = dx * uy - dy * ux;
  const rings = [
    [-s.ra, 0.001, -1],
    [-s.ra * 0.7, s.ra * 0.71, -0.7],
    [0, s.ra, 0],
    [L, s.rb, 0],
    [L + s.rb * 0.7, s.rb * 0.71, 0.7],
    [L + s.rb, 0.001, 1],
  ];
  const base = out.pos.length / 3;
  for (const [t, r, na] of rings) {
    const nr = Math.sqrt(1 - na * na);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const cx = ux * Math.cos(a) + vx * Math.sin(a);
      const cy = uy * Math.cos(a) + vy * Math.sin(a);
      const cz = uz * Math.cos(a) + vz * Math.sin(a);
      emit(s, out, s.ax + dx * t + cx * r, s.ay + dy * t + cy * r, s.az + dz * t + cz * r, dx * na + cx * nr, dy * na + cy * nr, dz * na + cz * nr);
    }
  }
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < n; i++) {
      const a = base + j * n + i;
      const b = base + j * n + ((i + 1) % n);
      const c = b + n;
      const d = a + n;
      out.idx.push(a, b, c, a, c, d);
    }
  }
}

/**
 * Sculpt a list of parts into one geometry.
 * Parts may be shapes from this file, geo.js parts (their primitive is turned into a shape), or
 * plain geometries, which are kept as they are.
 * o: { cell, res, k, floor, ao, aoReach, detailLevel, raw }
 *   cell    grid size in metres (or `res`: how many cells span the model; default 22)
 *   k       default blend radius (default 1.4 cells)
 *   floor   nothing is kept below this height
 *   detailLevel  how finely detail shapes are made: 0 rough, 1 normal, 2 for close-ups
 */
export function sculpt(parts, o = {}) {
  const shapes = [];
  const raw = [];
  for (const p of parts.flat(3)) {
    if (!p) continue;
    if (p.isShape) shapes.push(prep(p));
    else if (p.userData && p.userData.shape && !o.raw) shapes.push(prep(p.userData.shape));
    else raw.push(p);
  }
  for (const s of shapes) bounds(s);
  let cell = o.cell;
  if (!cell) {
    let lo = [Infinity, Infinity, Infinity];
    let hi = [-Infinity, -Infinity, -Infinity];
    for (const s of shapes) {
      if (s.mode !== 'add') continue;
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], s.bb[a]);
        hi[a] = Math.max(hi[a], s.bb[a + 3]);
      }
    }
    cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.01) / (o.res || 22);
  }
  const kDef = o.k !== undefined ? o.k : cell * 1.4;

  // Shapes too thin for the grid: a plate lying on something thicker becomes paint, a thin
  // thing standing free is fattened until the grid can hold it.
  const minT = cell * 1.5;
  const thick = shapes.filter((s) => s.mode === 'add' && thickness(s) >= minT);
  for (const s of shapes) {
    if (s.mode !== 'add') continue;
    const t = thickness(s);
    if (t >= minT) continue;
    let onSkin = false;
    if (!s.o.solid) {
      let d = BIG;
      for (const b of thick) d = Math.min(d, sdf(b, s.cx, s.cy, s.cz));
      onSkin = d < t / 2 + cell * 0.9;
    }
    if (onSkin) s.mode = 'paint';
    else {
      fatten(s, minT);
      bounds(s);
    }
  }
  for (const s of shapes) if (s.mode === 'paint') s.padE = s.o.pad !== undefined ? s.o.pad : cell * 0.7;

  const out = { pos: [], nrm: [], col: [], glow: [], tint: [], sway: [], anim: [], idx: [] };
  meshBody(
    shapes.filter((s) => s.mode === 'add' || s.mode === 'cut'),
    shapes.filter((s) => s.mode === 'paint'),
    cell,
    kDef,
    o,
    out,
  );
  // details are laid over the body: ellipsoids and capsules ready-made, anything else on a fine grid of its own
  const level = o.detailLevel === undefined ? 1 : o.detailLevel;
  for (const s of shapes) {
    if (s.mode !== 'detail') continue;
    if (s.kind === 'ell' && !s.ba) ball(s, s.o.level === undefined ? level : s.o.level, out);
    else if (s.kind === 'cap') stick(s, level, out);
    else {
      s.mode = 'add';
      meshBody([s], [], Math.min(cell, thickness(s) / (2.4 + level * 0.8)), 0, { ao: 0 }, out);
      s.mode = 'detail';
    }
  }

  // plain geometries ride along untouched
  let extra = { aGlow: false, aAnim: false, aTint: false, aSway: false };
  for (const s of shapes) {
    if (s.glow) extra.aGlow = true;
    if (s.anim) extra.aAnim = true;
    if (s.tint) extra.aTint = true;
    if (s.sway) extra.aSway = true;
  }
  for (const g of raw) {
    for (const name in extra) if (g.attributes[name]) extra[name] = true;
    const src = g;
    if (!src.attributes.normal) src.computeVertexNormals();
    const p = src.attributes.position;
    const nA = src.attributes.normal;
    const cA = src.attributes.color;
    const base = out.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      out.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      out.nrm.push(nA.getX(i), nA.getY(i), nA.getZ(i));
      if (cA) out.col.push(cA.getX(i), cA.getY(i), cA.getZ(i));
      else out.col.push(1, 1, 1);
      const a = src.attributes;
      out.glow.push(a.aGlow ? a.aGlow.getX(i) : 0);
      out.tint.push(a.aTint ? a.aTint.getX(i) : 0);
      out.sway.push(a.aSway ? a.aSway.getX(i) : 0);
      if (a.aAnim) out.anim.push(a.aAnim.getX(i), a.aAnim.getY(i), a.aAnim.getZ(i), a.aAnim.getW(i));
      else out.anim.push(0, 0, 0, 0);
      if (!src.index) out.idx.push(base + i);
    }
    if (src.index) for (let i = 0; i < src.index.count; i++) out.idx.push(base + src.index.getX(i));
  }

  const g = new THREE.BufferGeometry();
  const nv = out.pos.length / 3;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(out.nrm), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(out.col), 3));
  if (extra.aGlow) g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(out.glow), 1));
  if (extra.aTint) g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(out.tint), 1));
  if (extra.aSway) g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(out.sway), 1));
  if (extra.aAnim) g.setAttribute('aAnim', new THREE.BufferAttribute(new Float32Array(out.anim), 4));
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(out.idx) : new Uint16Array(out.idx), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
