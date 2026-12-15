// Model building. Every model in the game is a handful of primitives, each tinted, placed and
// merged into one geometry. Nothing is loaded from a file.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cyl12: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  taper: new THREE.CylinderGeometry(0.32, 0.5, 1, 7), // narrower at the top
  cone: new THREE.ConeGeometry(0.5, 1, 6),
  cone4: new THREE.ConeGeometry(0.5, 1, 4),
  cone8: new THREE.ConeGeometry(0.5, 1, 8),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  ico1: new THREE.IcosahedronGeometry(0.5, 1),
  oct: new THREE.OctahedronGeometry(0.5, 0),
  tet: new THREE.TetrahedronGeometry(0.5, 0),
  dodec: new THREE.DodecahedronGeometry(0.5, 0),
  torus: new THREE.TorusGeometry(0.5, 0.08, 5, 14),
  ring: new THREE.TorusGeometry(0.5, 0.04, 4, 20),
};

/** A unit-tall box whose top and bottom faces differ in size: limbs, torsos, plinths, obelisks. */
export function taperBox(wBottom, wTop, dBottom = wBottom, dTop = wTop) {
  const g = GEO.box.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (top ? wTop : wBottom));
    p.setZ(i, p.getZ(i) * (top ? dTop : dBottom));
  }
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();

/** Geometry with a flat vertex colour baked in, so many parts can share one material after merging. */
export function tinted(geo, color, mat4) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (mat4) g.applyMatrix4(mat4);
  const c = _c.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

/**
 * A tinted primitive placed at a transform.
 * opt:
 *   top     second colour; the part blends from `color` at its lowest vertex to `top` at its highest
 *   shade   [bottom, top] brightness multipliers along the same axis (cheap baked occlusion)
 *   glow    emissive weight for lit materials built with GLOW_ATTR (eyes, cores)
 *   anim    { lift, swing, sway, twist, phase, pivot, from } vertex animation baked for ANIM_ATTR materials:
 *           lift moves along y; swing (z) and sway (x) grow with distance below `pivot` (or above
 *           `from`), so a limb swings from its joint. `phase` offsets the cycle.
 */
export function part(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, opt = null) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  const g = tinted(geo.clone(), color, _m);
  if (!opt) return g;
  const pos = g.attributes.position;
  const n = pos.count;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = pos.getY(i);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || 1;
  if (opt.top !== undefined || opt.shade) {
    const colA = g.attributes.color;
    _c.set(color);
    _c2.set(opt.top !== undefined ? opt.top : color);
    const s0 = opt.shade ? opt.shade[0] : 1;
    const s1 = opt.shade ? opt.shade[1] : 1;
    for (let i = 0; i < n; i++) {
      const t = (pos.getY(i) - lo) / span;
      const k = s0 + (s1 - s0) * t;
      colA.setXYZ(i, (_c.r + (_c2.r - _c.r) * t) * k, (_c.g + (_c2.g - _c.g) * t) * k, (_c.b + (_c2.b - _c.b) * t) * k);
    }
  }
  if (opt.glow) {
    const a = new Float32Array(n).fill(opt.glow);
    g.setAttribute('aGlow', new THREE.BufferAttribute(a, 1));
  }
  if (opt.tint) {
    // how much of the per-instance colour this part takes (ground cover: petals yes, stems no)
    g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(opt.tint), 1));
  }
  if (opt.sway) {
    // wind weight, growing with height above the model's origin
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = opt.sway * Math.max(0, pos.getY(i));
    g.setAttribute('aSway', new THREE.BufferAttribute(a, 1));
  }
  if (opt.anim) {
    const an = opt.anim;
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const py = pos.getY(i);
      // lever arm: how far this vertex hangs below the pivot (limbs) or rises above `from` (tails, stalks)
      const arm = an.pivot !== undefined ? Math.max(0, an.pivot - py) : an.from !== undefined ? Math.max(0, py - an.from) : 1;
      a[i * 4] = (an.lift || 0) * (an.liftArm ? arm : 1);
      a[i * 4 + 1] = (an.swing || 0) * arm;
      a[i * 4 + 2] = (an.sway || 0) * arm;
      a[i * 4 + 3] = an.phase || 0;
    }
    g.setAttribute('aAnim', new THREE.BufferAttribute(a, 4));
  }
  return g;
}

/** part() with the options before the rotation, which is how most models read best. */
export const P = (geo, color, x, y, z, sx, sy, sz, opt = null, rx = 0, ry = 0, rz = 0) => part(geo, color, x, y, z, sx, sy, sz, rx, ry, rz, opt);
/** A tapered box part: bottom width, top width, height, bottom depth, top depth. */
export const T = (color, x, y, z, wb, wt, h, db, dt, opt = null, rx = 0, ry = 0, rz = 0) => part(taperBox(wb, wt, db, dt), color, x, y, z, 1, h, 1, rx, ry, rz, opt);

/** Merge parts into one geometry. Optional attributes (aGlow, aAnim, aTint, aSway) are zero-filled where a part lacks them. */
export function merge(parts) {
  const extra = new Map();
  for (const p of parts) for (const name in p.attributes) if (name[0] === 'a' && name.length > 1 && name[1] === name[1].toUpperCase()) extra.set(name, p.attributes[name].itemSize);
  for (const [name, size] of extra) {
    for (const p of parts) {
      if (!p.attributes[name]) p.setAttribute(name, new THREE.BufferAttribute(new Float32Array(p.attributes.position.count * size), size));
    }
  }
  const g = mergeGeometries(parts, false);
  g.computeVertexNormals();
  return g;
}

/** Geometry from loose triangles: flat arrays of positions and colours, three vertices per face. */
export function tris(pos, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
  g.computeVertexNormals();
  return g;
}

/** Multiply a merged geometry's colours by a height ramp: darker toward its feet, so models sit on the ground. */
export function groundShade(g, y0, y1, dark = 0.72) {
  const pos = g.attributes.position;
  const colA = g.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / (y1 - y0)));
    const k = dark + (1 - dark) * t;
    colA.setXYZ(i, colA.getX(i) * k, colA.getY(i) * k, colA.getZ(i) * k);
  }
  return g;
}

/** Push each vertex along a seeded pseudo-random offset; turns clean primitives into rocks and foliage. */
export function jitter(g, amount, seed = 1) {
  const pos = g.attributes.position;
  const h = (x, y, z) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // quantise first so duplicated vertices of a non-indexed mesh move together and faces stay closed
    const qx = Math.round(x * 200);
    const qy = Math.round(y * 200);
    const qz = Math.round(z * 200);
    pos.setXYZ(i, x + (h(qx, qy, qz) - 0.5) * 2 * amount, y + (h(qy, qz, qx) - 0.5) * 2 * amount, z + (h(qz, qx, qy) - 0.5) * 2 * amount);
  }
  pos.needsUpdate = true;
  return g;
}
