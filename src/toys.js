// The horde: a box of wind-up toys. Each one is built from plain boxes and a few turned parts, as
// the heroes are, painted from one small paint box, with a brass key in its back. What a toy is
// says what it does: the teeth hop and bite, the beetle scuttles, the robot is the big slow one,
// the jack-in-the-box shoots, the biplane flies, the alarm clock goes off, the puppet drifts
// through walls and the engine runs you down in a straight line.
//
// buildToy(id, fine) returns one geometry: feet at y = 0, facing +Z, with the attributes the
// horde's material reads (enemies.js): colour, aGlow, aAnim, and aHull, the direction the ink
// line is pushed out along. A model made of flat faces has a normal a face, and a line pushed
// along those comes apart at every edge; aHull is one direction a corner.
//
// The chests, pots and shrines (objects.js) are made from the same kit and paint box: kit(),
// PAINT and solid() are what they use.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GEO, P, T, merge, groundShade } from './geo.js';

// the paint box: every toy is made from these
export const PAINT = {
  red: 0xd9363e,
  redD: 0x9c1f2c,
  pink: 0xf0788a,
  yel: 0xf7c531,
  blu: 0x2e6fd6,
  bluD: 0x1d4796,
  pur: 0x7a3fc4,
  purD: 0x3f2a78,
  teal: 0x1f9a86,
  cream: 0xf4ead4,
  ivory: 0xe6d8b8,
  white: 0xffffff,
  tin: 0xa9b4c4,
  tinD: 0x66728a,
  wood: 0xc08a50,
  woodD: 0x7d5230,
  brass: 0xe0a83a,
  black: 0x24212b,
  lamp: 0xffe36a,
};
const C = PAINT;

const HALF = Math.PI / 2;
const CYL16 = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _d = new THREE.Vector3();
const ZAX = new THREE.Vector3(0, 0, 1);
const both = (fn) => [fn(1), fn(-1)];
/** A walking leg: swings from `pivot`, the left a half step behind the right. */
const leg = (s, swing, pivot) => ({ anim: { swing, phase: s > 0 ? 0 : 3.14, pivot } });

/** A box w by h by d with its twelve edges and eight corners planed off by `b`: 44 triangles for a box's 12. */
function planed(w, h, d, b) {
  const H = [w / 2, h / 2, d / 2];
  // the corner with signs `sg`, on the face across axis `a`
  const V = (a, sg) => {
    const v = [sg[0] * (H[0] - b), sg[1] * (H[1] - b), sg[2] * (H[2] - b)];
    v[a] = sg[a] * H[a];
    return v;
  };
  const pos = [];
  const tri = (p, q, r) => {
    // wound to face away from the middle of the box
    const ux = q[0] - p[0];
    const uy = q[1] - p[1];
    const uz = q[2] - p[2];
    const vx = r[0] - p[0];
    const vy = r[1] - p[1];
    const vz = r[2] - p[2];
    const out = (uy * vz - uz * vy) * (p[0] + q[0] + r[0]) + (uz * vx - ux * vz) * (p[1] + q[1] + r[1]) + (ux * vy - uy * vx) * (p[2] + q[2] + r[2]) > 0;
    pos.push(...p, ...(out ? q : r), ...(out ? r : q));
  };
  const quad = (p, q, r, s) => {
    tri(p, q, r);
    tri(p, r, s);
  };
  const at = (a, u, w2, ka, ku, kw) => {
    const sg = [0, 0, 0];
    sg[a] = ka;
    sg[u] = ku;
    sg[w2] = kw;
    return sg;
  };
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3;
    const w2 = (a + 2) % 3;
    // the two faces across this axis
    for (const s of [1, -1]) quad(V(a, at(a, u, w2, s, 1, 1)), V(a, at(a, u, w2, s, -1, 1)), V(a, at(a, u, w2, s, -1, -1)), V(a, at(a, u, w2, s, 1, -1)));
    // the four edges that run along it
    for (const i of [1, -1]) for (const j of [1, -1]) quad(V(u, at(a, u, w2, 1, i, j)), V(u, at(a, u, w2, -1, i, j)), V(w2, at(a, u, w2, -1, i, j)), V(w2, at(a, u, w2, 1, i, j)));
  }
  for (const i of [1, -1]) for (const j of [1, -1]) for (const k of [1, -1]) tri(V(0, [i, j, k]), V(1, [i, j, k]), V(2, [i, j, k]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}

/**
 * The parts a toy is made from. `fine` planes the edges off every box and turns the round parts
 * from more sides; without it the same toy is plain boxes, for the lowest graphics level and for
 * herds of hundreds.
 */
export function kit(fine = true) {
  const box = (c, x, y, z, w, h, d, opt = null, rx = 0, ry = 0, rz = 0) => {
    const least = Math.min(w, h, d);
    if (!fine || least < 0.07) return P(GEO.box, c, x, y, z, w, h, d, opt, rx, ry, rz);
    return P(planed(w, h, d, Math.min(0.045, least * 0.22)), c, x, y, z, 1, 1, 1, opt, rx, ry, rz);
  };
  /** A box from point a to point b, `t` wide and `t2` deep. */
  const beam = (c, a, b, t, opt = null, t2 = t) => {
    _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _d.length();
    _e.setFromQuaternion(_q.setFromUnitVectors(ZAX, _d.normalize()));
    return P(GEO.box, c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, t, t2, len, opt, _e.x, _e.y, _e.z);
  };
  const small = fine ? GEO.cyl12 : GEO.cyl;
  const big = fine ? CYL16 : GEO.cyl;
  return {
    fine,
    box,
    beam,
    /** A wheel: a disc on an axle along x. */
    wheel: (c, x, y, z, dia, thick, opt = null) => P(small, c, x, y, z, dia, thick, dia, opt, 0, 0, HALF),
    /** A dial: a small disc facing forward. */
    dial: (c, x, y, z, dia, thick, opt = null) => P(small, c, x, y, z, dia, thick, dia, opt, HALF),
    /** A drum: a big disc or barrel facing forward. */
    drum: (c, x, y, z, dia, deep, opt = null) => P(big, c, x, y, z, dia, deep, dia, opt, HALF),
    /** A disc lying flat. */
    disc: (c, x, y, z, dia, thick, opt = null) => P(small, c, x, y, z, dia, thick, dia, opt),
    /** A tub: a big drum standing up. */
    tub: (c, x, y, z, dia, tall, opt = null) => P(big, c, x, y, z, dia, tall, dia, opt),
    /** The brass wind-up key, out of a toy's back. */
    key: (x, y, z, s = 1, opt = null) => [
      box(C.brass, x, y, z - 0.14 * s, 0.07 * s, 0.07 * s, 0.28 * s, opt),
      box(C.brass, x - 0.13 * s, y, z - 0.3 * s, 0.2 * s, 0.28 * s, 0.06 * s, opt),
      box(C.brass, x + 0.13 * s, y, z - 0.3 * s, 0.2 * s, 0.28 * s, 0.06 * s, opt),
    ],
    /** The same key standing up out of a toy's top. */
    keyUp: (x, y, z, s = 1, opt = null) => [
      box(C.brass, x, y + 0.14 * s, z, 0.07 * s, 0.28 * s, 0.07 * s, opt),
      box(C.brass, x - 0.13 * s, y + 0.3 * s, z, 0.2 * s, 0.28 * s, 0.06 * s, opt),
      box(C.brass, x + 0.13 * s, y + 0.3 * s, z, 0.2 * s, 0.28 * s, 0.06 * s, opt),
    ],
  };
}

/** Turn finished parts about a hinge that lies along x at (y, z). */
function hinge(parts, y, z, angle) {
  const m = new THREE.Matrix4().makeTranslation(0, y, z).multiply(new THREE.Matrix4().makeRotationX(angle)).multiply(new THREE.Matrix4().makeTranslation(0, -y, -z));
  for (const g of parts.flat(3)) g.applyMatrix4(m);
  return parts;
}

const TOYS = {
  // slow, hopping, everywhere: a set of chattering teeth on two red feet
  grub({ box, beam, key }) {
    const hop = { anim: { lift: 0.03 } };
    const chomp = { anim: { lift: 0.07 } };
    const teeth = (y, opt) => [
      ...[-0.34, -0.17, 0, 0.17, 0.34].map((x) => box(C.white, x, y, 0.37, 0.15, 0.2, 0.1, opt)),
      ...both((s) => [0.2, 0.03, -0.14].map((z) => box(C.white, s * 0.4, y, z, 0.1, 0.2, 0.15, opt))),
    ];
    return [
      ...both((s) => [box(C.red, s * 0.24, 0.07, 0.12, 0.28, 0.14, 0.46, leg(s, 0.7, 0.3)), box(C.black, s * 0.24, 0.2, 0, 0.08, 0.14, 0.08, leg(s, 0.7, 0.3))]),
      box(C.pink, 0, 0.36, 0, 0.94, 0.2, 0.86, hop),
      teeth(0.55, hop),
      box(C.redD, 0, 0.62, -0.33, 0.82, 0.46, 0.2, hop),
      // the top jaw, thrown open on its hinge, with the eyes riding on it
      hinge(
        [
          box(C.pink, 0, 0.98, 0, 0.94, 0.2, 0.86, chomp),
          teeth(0.79, chomp),
          ...both((s) => [
            box(C.white, s * 0.2, 1.2, 0.3, 0.24, 0.24, 0.14, chomp),
            box(C.black, s * 0.18, 1.18, 0.37, 0.11, 0.13, 0.04, chomp),
            beam(C.black, [s * 0.36, 1.37, 0.36], [s * 0.06, 1.27, 0.36], 0.07, chomp),
          ]),
        ],
        0.86,
        -0.43,
        -0.24,
      ),
      key(0, 0.62, -0.42, 1.1, hop),
    ];
  },

  // fast and low: a clockwork tin beetle
  skitter({ box, beam, keyUp }) {
    const p = [
      box(C.blu, 0, 0.4, -0.1, 0.74, 0.2, 0.92, { top: 0x4f8cf0 }),
      box(C.blu, 0, 0.55, -0.12, 0.56, 0.12, 0.72, { top: 0x6aa0ff }),
      box(C.black, 0, 0.56, -0.12, 0.04, 0.125, 0.73),
      box(C.black, 0, 0.27, -0.1, 0.6, 0.08, 0.8),
      ...[[0.17, 0.08], [-0.17, 0.08], [0.17, -0.3], [-0.17, -0.3]].map(([x, z]) => box(C.cream, x, 0.615, z, 0.15, 0.02, 0.15)),
      box(C.bluD, 0, 0.37, 0.46, 0.44, 0.24, 0.26),
      ...both((s) => [
        box(C.lamp, s * 0.11, 0.41, 0.6, 0.13, 0.11, 0.04, { glow: 2.2 }),
        beam(C.brass, [s * 0.12, 0.3, 0.56], [s * 0.04, 0.24, 0.8], 0.06),
        beam(C.black, [s * 0.14, 0.48, 0.5], [s * 0.3, 0.74, 0.68], 0.035),
        box(C.brass, s * 0.3, 0.76, 0.69, 0.08, 0.08, 0.08),
      ]),
      keyUp(0, 0.6, -0.34, 0.6),
    ];
    // six wire legs, pale enough to show on dark ground
    for (let i = 0; i < 3; i++) {
      const z = 0.24 - i * 0.3;
      const out = (1 - i) * 0.1;
      for (const s of [1, -1]) {
        const ph = (i % 2 ? 0 : 3.14) + (s > 0 ? 0 : 3.14);
        p.push(beam(C.tin, [s * 0.3, 0.34, z], [s * 0.62, 0.46, z + out], 0.055, { anim: { swing: 0.5, phase: ph, pivot: 0.66 } }));
        p.push(beam(C.tin, [s * 0.62, 0.46, z + out], [s * 0.76, 0.02, z + out * 1.6], 0.045, { anim: { swing: 0.9, lift: 0.04, phase: ph, pivot: 0.66 } }));
      }
    }
    return p;
  },

  // the big slow one: a tin robot, dials on its chest and a claw on each arm
  brute({ box, beam, key, wheel, dial }) {
    return [
      ...both((s) => [
        box(C.tinD, s * 0.4, 0.55, 0, 0.44, 0.72, 0.5, leg(-s, 0.55, 1.0)),
        box(C.black, s * 0.4, 0.11, 0.1, 0.54, 0.22, 0.8, leg(-s, 0.55, 1.0)),
        box(C.yel, s * 0.4, 0.66, 0.255, 0.3, 0.1, 0.02, leg(-s, 0.55, 1.0)),
      ]),
      box(C.black, 0, 0.98, 0, 1.0, 0.2, 0.56),
      box(C.tin, 0, 1.68, 0, 1.56, 1.2, 0.95, { top: 0xc9d3e0 }),
      box(C.red, 0, 1.8, 0.48, 0.96, 0.6, 0.04),
      ...both((s) => [dial(C.cream, s * 0.23, 1.9, 0.51, 0.26, 0.04), beam(C.black, [s * 0.23, 1.9, 0.535], [s * 0.23 + 0.07, 1.98, 0.535], 0.03)]),
      ...[-0.28, 0, 0.28].map((x, i) => box(i === 1 ? C.cream : C.lamp, x, 1.63, 0.51, 0.14, 0.09, 0.03, { glow: i === 1 ? 0 : 1.6 })),
      ...[-0.3, -0.1, 0.1, 0.3].map((x) => box(C.black, x, 1.28, 0.48, 0.08, 0.2, 0.02)),
      box(C.black, 0, 2.34, 0, 0.4, 0.12, 0.4),
      box(C.tin, 0, 2.72, 0.02, 0.92, 0.64, 0.76, { top: 0xc9d3e0 }),
      box(C.black, 0, 2.82, 0.405, 0.74, 0.26, 0.03),
      box(C.black, 0, 2.55, 0.405, 0.5, 0.12, 0.03),
      ...[-0.15, 0, 0.15].map((x) => box(C.cream, x, 2.55, 0.42, 0.1, 0.08, 0.02)),
      box(C.black, 0, 3.16, 0, 0.05, 0.26, 0.05),
      P(GEO.ico, C.red, 0, 3.36, 0, 0.18, 0.18, 0.18, { glow: 1 }),
      ...both((s) => {
        const an = leg(s, 0.42, 2.1);
        return [
          box(C.lamp, s * 0.2, 2.82, 0.42, 0.2, 0.15, 0.03, { glow: 2.4 }),
          wheel(C.red, s * 0.5, 2.72, 0, 0.3, 0.12),
          box(C.tinD, s * 0.96, 2.05, 0, 0.38, 0.42, 0.52),
          box(C.tin, s * 1.0, 1.36, 0.04, 0.3, 1.1, 0.34, an),
          box(C.yel, s * 1.0, 0.86, 0.04, 0.35, 0.1, 0.39, an),
          box(C.red, s * 1.0, 0.68, 0.06, 0.42, 0.26, 0.48, an),
          box(C.red, s * 1.0 - 0.15, 0.45, 0.12, 0.1, 0.24, 0.32, an),
          box(C.red, s * 1.0 + 0.15, 0.45, 0.12, 0.1, 0.24, 0.32, an),
        ];
      }),
      key(0, 1.75, -0.48, 2.3),
    ];
  },

  // the one that shoots: a jack-in-the-box, its next shot lit in its mouth
  spitter({ box, disc }) {
    const bob = { anim: { lift: 0.07, sway: 0.06, from: 0.7, liftArm: true } };
    const p = [
      box(C.pur, 0, 0.36, 0, 0.84, 0.72, 0.84, { top: 0x9558e0 }),
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => box(C.yel, a * 0.41, 0.36, b * 0.41, 0.1, 0.74, 0.1)),
      box(C.yel, 0, 0.36, 0.425, 0.3, 0.3, 0.02, null, 0, 0, Math.PI / 4),
      box(C.yel, 0, 0.71, 0, 0.9, 0.06, 0.9),
      box(C.black, 0, 0.735, 0, 0.7, 0.02, 0.7),
      // the lid, thrown back
      box(C.purD, 0, 1.12, -0.56, 0.84, 0.08, 0.84, null, 1.25),
      // the crank on its side, where the others have a key
      box(C.brass, 0.5, 0.4, 0, 0.16, 0.06, 0.06),
      box(C.brass, 0.58, 0.5, 0, 0.05, 0.26, 0.05),
      box(C.red, 0.65, 0.62, 0, 0.16, 0.09, 0.09),
      disc(C.yel, 0, 1.37, 0, 0.7, 0.07, bob),
      disc(C.red, 0, 1.43, 0, 0.48, 0.06, bob),
      box(C.cream, 0, 1.72, 0, 0.58, 0.52, 0.52, bob),
      box(C.red, 0, 1.6, 0.262, 0.32, 0.26, 0.02, bob),
      box(C.black, 0, 1.6, 0.27, 0.24, 0.18, 0.03, bob),
      box(0xff4f9a, 0, 1.6, 0.285, 0.14, 0.1, 0.03, { glow: 2.6, ...bob }),
      box(C.red, 0, 1.8, 0.31, 0.13, 0.13, 0.13, bob),
      box(C.red, 0, 2.0, 0, 0.62, 0.08, 0.56, bob),
      ...both((s) => [
        box(C.black, s * 0.17, 1.86, 0.265, 0.06, 0.17, 0.02, bob),
        box(C.black, s * 0.17, 1.86, 0.265, 0.16, 0.05, 0.02, bob),
        box(C.pink, s * 0.21, 1.66, 0.262, 0.1, 0.08, 0.02, bob),
        T(s > 0 ? C.pur : C.yel, s * 0.2, 2.2, 0, 0.3, 0.08, 0.5, 0.34, 0.08, bob, 0, 0, -s * 0.6),
        P(GEO.ico, C.brass, s * 0.36, 2.43, 0, 0.14, 0.14, 0.14, bob),
      ]),
    ];
    // the spring
    for (let i = 0; i < 6; i++) p.push(P(GEO.cyl, i % 2 ? C.tinD : C.tin, i % 2 ? 0.05 : -0.05, 0.78 + i * 0.1, 0, 0.36, 0.05, 0.36, bob));
    return p;
  },

  // small, fast, in the air: a tin biplane
  wisp({ box, beam, wheel, dial, keyUp }) {
    const f = { anim: { lift: 0.04 } };
    return [
      box(C.yel, 0, 0.5, 0, 0.32, 0.32, 0.8, { top: 0xffdc5c, ...f }),
      box(C.yel, 0, 0.52, -0.55, 0.22, 0.22, 0.4, f),
      dial(C.red, 0, 0.5, 0.44, 0.38, 0.12, f),
      box(C.black, 0, 0.5, 0.52, 0.09, 0.09, 0.06, f),
      box(C.tinD, 0, 0.5, 0.56, 0.78, 0.09, 0.025, f, 0, 0, 0.5),
      box(C.tinD, 0, 0.5, 0.56, 0.78, 0.09, 0.025, f, 0, 0, 0.5 + HALF),
      box(C.cream, 0, 0.4, 0.1, 1.3, 0.05, 0.34, f),
      box(C.cream, 0, 0.88, 0.14, 1.42, 0.05, 0.34, f),
      box(C.cream, 0, 0.56, -0.68, 0.56, 0.04, 0.2, f),
      box(C.red, 0, 0.74, -0.68, 0.04, 0.32, 0.2, f),
      ...both((s) => [
        box(C.red, s * 0.58, 0.4, 0.1, 0.16, 0.055, 0.345, f),
        box(C.red, s * 0.63, 0.88, 0.14, 0.17, 0.055, 0.345, f),
        box(C.black, s * 0.44, 0.64, 0.12, 0.04, 0.46, 0.04, f),
        box(C.white, s * 0.085, 0.72, 0.22, 0.15, 0.15, 0.05, f),
        box(C.black, s * 0.07, 0.71, 0.25, 0.07, 0.09, 0.02, f),
        beam(C.black, [s * 0.12, 0.36, 0.2], [s * 0.2, 0.16, 0.24], 0.035, f),
        wheel(C.black, s * 0.23, 0.14, 0.24, 0.2, 0.07, f),
      ]),
      keyUp(0, 0.6, -0.34, 0.8, f),
    ];
  },

  // the bomb: an alarm clock on two feet, its dial lit, its hands at a frown, about to go off
  bloat({ box, beam, key, drum }) {
    const hop = { anim: { lift: 0.04 } };
    const ring = { anim: { lift: 0.04, sway: 0.4, from: 1.62 } };
    const face = 0.36;
    return [
      ...both((s) => [box(C.yel, s * 0.32, 0.07, 0.1, 0.3, 0.14, 0.48, leg(s, 0.6, 0.3)), box(C.black, s * 0.32, 0.22, 0, 0.09, 0.2, 0.09, leg(s, 0.6, 0.3))]),
      drum(C.red, 0, 0.98, 0, 1.4, 0.62, { top: 0xf0503c, ...hop }),
      drum(C.brass, 0, 0.98, 0.3, 1.26, 0.06, hop),
      drum(0xffeeb4, 0, 0.98, 0.33, 1.12, 0.04, { glow: 0.55, ...hop }),
      // twelve, three, six and nine
      box(C.black, 0, 1.46, face, 0.06, 0.12, 0.02, hop),
      box(C.black, 0, 0.5, face, 0.06, 0.12, 0.02, hop),
      ...both((s) => box(C.black, s * 0.48, 0.98, face, 0.12, 0.06, 0.02, hop)),
      // twenty to four: the hands make its scowl
      beam(C.black, [0, 0.9, face], [-0.3, 0.68, face], 0.075, hop, 0.03),
      beam(C.black, [0, 0.9, face], [0.38, 0.66, face], 0.055, hop, 0.03),
      box(C.red, 0, 0.9, face + 0.01, 0.11, 0.11, 0.03, hop),
      ...both((s) => [
        box(C.white, s * 0.27, 1.16, face, 0.24, 0.22, 0.04, hop),
        box(C.black, s * 0.25, 1.14, face + 0.025, 0.11, 0.12, 0.02, hop),
        beam(C.black, [s * 0.44, 1.37, face + 0.01], [s * 0.12, 1.25, face + 0.01], 0.075, hop, 0.03),
        // a bell on a post, either side of the hammer
        beam(C.black, [s * 0.34, 1.5, 0], [s * 0.44, 1.7, 0], 0.07, hop),
        P(GEO.taper, C.brass, s * 0.46, 1.76, 0, 0.56, 0.28, 0.56, { top: 0xffd27a, ...hop }, 0, 0, -s * 0.5),
      ]),
      beam(C.black, [0, 1.64, 0], [0, 1.9, 0], 0.05, ring),
      box(C.brass, 0, 1.93, 0, 0.24, 0.1, 0.13, ring),
      key(0, 0.98, -0.31, 1.4, hop),
    ];
  },

  // late, fast, and through the walls: a puppet with nobody holding its strings
  shade({ box, beam }) {
    const drift = (phase, amt = 0.16) => ({ anim: { sway: amt, phase, pivot: 1.5 } });
    const p = [
      box(C.wood, 0, 2.34, 0, 1.04, 0.06, 0.09),
      box(C.woodD, 0, 2.35, 0, 0.09, 0.06, 0.64),
      beam(C.cream, [0, 2.34, 0], [0, 1.9, 0], 0.022),
      box(0x5a46a8, 0, 1.66, -0.06, 0.56, 0.58, 0.48, { top: 0x8a74d8 }),
      T(0x5a46a8, 0, 2.02, -0.14, 0.42, 0.1, 0.26, 0.36, 0.1),
      box(C.ivory, 0, 1.64, 0.03, 0.44, 0.46, 0.42),
      box(C.black, 0, 1.47, 0.245, 0.28, 0.07, 0.02),
      box(C.ivory, 0, 1.36, 0.13, 0.26, 0.09, 0.22),
      T(0x5a46a8, 0, 0.98, 0, 0.7, 0.4, 0.8, 0.54, 0.34, { top: 0x8a74d8, ...drift(0) }),
      ...both((s) => [
        box(C.black, s * 0.11, 1.7, 0.245, 0.13, 0.13, 0.02),
        box(0xff4a4a, s * 0.11, 1.7, 0.255, 0.06, 0.06, 0.02, { glow: 3.2 }),
        box(C.black, s * 0.14, 1.41, 0.245, 0.025, 0.14, 0.02),
        beam(C.cream, [s * 0.46, 2.34, 0], [s * 0.62, 1.5, 0.2], 0.022),
        beam(0x7460c0, [s * 0.26, 1.3, 0], [s * 0.52, 1.06, 0.08], 0.13),
        beam(C.wood, [s * 0.52, 1.06, 0.08], [s * 0.62, 1.4, 0.2], 0.085),
        box(C.ivory, s * 0.62, 1.46, 0.2, 0.13, 0.15, 0.13),
        beam(C.wood, [s * 0.13, 0.62, 0.02], [s * 0.15, 0.2, 0.06], 0.09, drift(s > 0 ? 1 : 2.5, 0.25)),
        box(C.black, s * 0.15, 0.14, 0.1, 0.13, 0.1, 0.24, drift(s > 0 ? 1 : 2.5, 0.25)),
      ]),
    ];
    // the hem, in tatters
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + 0.3;
      p.push(T(C.purD, Math.sin(a) * 0.27, 0.44, Math.cos(a) * 0.2, 0.04, 0.22, 0.3 + (i % 2) * 0.1, 0.04, 0.1, drift(i, 0.22)));
    }
    return p;
  },

  // lines up and runs you down: a toy engine behind a cowcatcher
  lancer({ box, beam, key, wheel, dial, drum, disc }) {
    const rod = { anim: { lift: 0.05, swing: 0.06 } };
    return [
      box(C.black, 0, 0.38, -0.05, 0.62, 0.14, 1.9),
      drum(C.teal, 0, 0.84, 0.3, 0.68, 1.05, { top: 0x3fc4ae }),
      drum(C.black, 0, 0.84, 0.86, 0.7, 0.1),
      drum(C.brass, 0, 0.84, 0.5, 0.71, 0.06),
      drum(C.brass, 0, 0.84, 0.05, 0.71, 0.06),
      box(C.black, 0, 1.25, 0.78, 0.24, 0.22, 0.18),
      dial(C.lamp, 0, 1.25, 0.88, 0.18, 0.04, { glow: 2.6 }),
      P(GEO.taper, C.black, 0, 1.36, 0.58, 0.32, 0.36, 0.32, null, Math.PI),
      disc(C.brass, 0, 1.56, 0.58, 0.36, 0.06),
      P(GEO.ico1, C.brass, 0, 1.2, 0.2, 0.3, 0.24, 0.3),
      box(C.teal, 0, 1.0, -0.62, 0.74, 0.96, 0.6, { top: 0x3fc4ae }),
      box(C.black, 0, 1.52, -0.62, 0.88, 0.08, 0.78),
      T(C.yel, 0, 0.28, 1.06, 0.74, 0.6, 0.42, 0.56, 0.1),
      ...both((s) => [
        // the cab's windows, lit: its eyes
        box(C.lamp, s * 0.2, 1.3, -0.315, 0.2, 0.14, 0.02, { glow: 2.2 }),
        box(C.cream, s * 0.375, 1.2, -0.62, 0.02, 0.26, 0.32),
        ...[0.6, 0.05, -0.55].map((z) => [wheel(C.red, s * 0.37, 0.27, z, 0.52, 0.1), wheel(C.brass, s * 0.43, 0.27, z, 0.16, 0.04)]),
        beam(C.tin, [s * 0.46, 0.2, 0.6], [s * 0.46, 0.2, -0.55], 0.05, rod),
      ]),
      key(0, 1.0, -0.92, 1.3),
    ];
  },
};

// a toy built bigger or smaller than it was drawn
const SIZE = { grub: 0.88, bloat: 0.9 };
// toys that stand on the ground are darkened toward their feet, up to this height, so they sit on it
const STANDS = { grub: 0.7, brute: 1.4, spitter: 0.9, bloat: 0.8, lancer: 0.9 };

/**
 * aHull: for every vertex, the faces that meet at its place averaged into one direction (each
 * weighed by the angle it takes up there), so the corner of a box points out along its diagonal.
 */
function hullDirections(g) {
  const p = g.attributes.position;
  const nrm = g.attributes.normal;
  const key = (i) => `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
  const sum = new Map();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, i + k);
    fn.subVectors(v[1], v[0]).cross(e1.subVectors(v[2], v[0]));
    if (fn.lengthSq() < 1e-14) continue;
    fn.normalize();
    for (let k = 0; k < 3; k++) {
      e1.subVectors(v[(k + 1) % 3], v[k]);
      e2.subVectors(v[(k + 2) % 3], v[k]);
      const w = e1.angleTo(e2);
      const id = key(i + k);
      let s = sum.get(id);
      if (!s) sum.set(id, (s = new THREE.Vector3()));
      s.addScaledVector(fn, w);
    }
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const s = sum.get(key(i));
    // two faces back to back cancel out, and a sliver has no face: fall back on the vertex's own normal
    if (s && s.lengthSq() > 1e-8) fn.copy(s).normalize();
    else fn.fromBufferAttribute(nrm, i);
    out[i * 3] = fn.x;
    out[i * 3 + 1] = fn.y;
    out[i * 3 + 2] = fn.z;
  }
  g.setAttribute('aHull', new THREE.BufferAttribute(out, 3));
}

/**
 * Parts from the kit made into one geometry, flat-faced, with aGlow and aHull (and any attribute
 * named in `also`, as [name, size], zero where no part set it). `shape` may move or shade it
 * before its corners are worked out.
 */
export function solid(parts, also = [], shape = null) {
  const g = merge(parts, { raw: true });
  for (const [name, size] of [['aGlow', 1], ...also]) {
    if (!g.attributes[name]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * size), size));
  }
  if (shape) shape(g);
  hullDirections(g);
  // corners that agree in every attribute are shared, which takes a third off the vertices
  return mergeVertices(g, 1e-4);
}

/** One toy as one geometry. `fine` false builds it from plain boxes, at well under half the triangles. */
export function buildToy(id, fine = true) {
  const make = TOYS[id] || TOYS.shade;
  return solid(make(kit(fine)), [['aAnim', 4]], (g) => {
    if (SIZE[id]) g.scale(SIZE[id], SIZE[id], SIZE[id]);
    if (STANDS[id]) groundShade(g, 0, STANDS[id], 0.82);
  });
}
