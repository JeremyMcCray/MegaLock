// Tusk, the boar Snik rides (data.js: look.mount). Built here in the heroes' faceted style, piece
// by piece, each piece round the joint it turns on; playermodel.js puts them together and moves
// them. Everything faces +Z, in metres. `c` is the hero's palette (playermodel.js: palette).
//
//   hide    the body, from the base of the neck to the rump, with the saddle on it: hide space,
//           whose origin (HIDE_AT, figure space) is the middle of the body, where it rocks and bobs
//   head    the head and its tusks, round the top of the neck (HEAD_AT, hide space), where it nods
//   tail    round its root (TAIL_AT, hide space)
//   legs    each leg in two pieces: the upper leg round the shoulder or hip (LEGS[].at, hide space;
//           the left side, the right is its mirror) and the lower leg round the knee or hock, which
//           is `upper` below it. The sole of the hoof is `lower` below that.

import * as THREE from 'three';
import { GEO, P, T } from './geo.js';

export const HIDE_AT = [0, 0.62, 0];
export const SEAT = [0, 0.42, -0.05]; // hide space: the top of the saddle, where Snik sits
export const HEAD_AT = [0, 0.11, 0.66];
export const TAIL_AT = [0, 0.16, -0.74];
// standing square on all four, each leg straight down: the joint's height in hide space plus the
// legs' length is HIDE_AT's height, so the hooves stand on the ground
export const LEGS = {
  front: { at: [0.19, -0.03, 0.4], upper: 0.28, lower: 0.31 },
  hind: { at: [0.18, -0.01, -0.46], upper: 0.3, lower: 0.31 },
};

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const tone = (hex, k) => _c.set(hex).multiplyScalar(k).getHex();
const mix = (a, b, k) => _c.set(a).lerp(new THREE.Color(b), k).getHex();

/** A part stretched from point a to point b: `w` wide and `d` deep across the line. */
export function rod(geo, color, a, b, w, d = w, opt = null) {
  _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _v.length();
  _e.setFromQuaternion(_q.setFromUnitVectors(UP, _v.normalize()));
  return P(geo, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, opt, _e.x, _e.y, _e.z);
}

/** A point (a four-sided cone) from its root `at`, `len` long the way `dir` points, `w` by `d` at the root. */
export function blade(color, at, dir, len, w, d = w * 0.8, opt = null) {
  _v.fromArray(dir).normalize();
  return rod(GEO.cone4, color, at, [at[0] + _v.x * len, at[1] + _v.y * len, at[2] + _v.z * len], w, d, opt);
}

/** A run of points joined by rods, `w0` thick at the first and `w1` at the last, ending in a point. */
function curve(geo, color, pts, w0, w1, tip, opt = null) {
  const p = [];
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const w = w0 + ((w1 - w0) * i) / Math.max(1, n - 1);
    // each stretch is a little longer than the gap, so the joints close over
    const a = pts[i];
    const b = pts[i + 1];
    const k = i === n - 1 ? 0 : 0.12;
    const e = [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k, b[2] + (b[2] - a[2]) * k];
    if (i === n - 1 && tip) p.push(rod(GEO.cone, tip, a, b, w, w, opt));
    else p.push(rod(geo, color, a, e, w, w, opt));
  }
  return p;
}

// The ridge of his back (hide space): [z, height of the hide there] from the neck back to the
// rump. The mohawk stands along it, longest over the hump, and stops where the saddle is.
const RIDGE = [
  [0.78, 0.25],
  [0.66, 0.33],
  [0.54, 0.41],
  [0.42, 0.45],
  [0.3, 0.46],
  [0.2, 0.43],
  [-0.32, 0.34],
  [-0.44, 0.33],
  [-0.56, 0.3],
  [-0.67, 0.25],
];
const SADDLE_ZONE = [-0.3, 0.17];

/** A clump of bristles from a root: one standing up the middle and two fanned out, swept back. */
function clump(c, at, len, w, spread = 0.45, back = 0.7, n = 3) {
  const p = [];
  const tip = { top: c.bristleTip };
  for (let i = 0; i < n; i++) {
    const s = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
    const l = len * (1 - Math.abs(s) * 0.25);
    p.push(blade(c.bristle, [at[0] + s * 0.03, at[1], at[2] - Math.abs(s) * 0.02], [s * spread, 1, -back], l, w, w * 0.6, tip));
  }
  return p;
}

/** The body, the mohawk down the spine and the saddle on it (hide space). */
export function hideParts(c) {
  const hog = c.hog;
  const dk = tone(hog, 0.78);
  const belly = mix(hog, c.snout, 0.35);
  const p = [
    // a barrel of a body, a great hump over the shoulders, a rump, the base of the neck
    P(GEO.dodec, hog, 0, 0.02, -0.06, 0.66, 0.6, 1.22, { shade: [0.7, 1.08] }),
    P(GEO.dodec, hog, 0, 0.13, 0.3, 0.72, 0.66, 0.66, { shade: [0.72, 1.1] }),
    P(GEO.dodec, hog, 0, 0.04, -0.48, 0.6, 0.56, 0.56, { shade: [0.72, 1.06] }),
    P(GEO.dodec, hog, 0, 0.05, 0.6, 0.54, 0.56, 0.46, { shade: [0.75, 1.08] }),
    P(GEO.dodec, dk, 0, -0.08, 0.5, 0.42, 0.42, 0.36),
    // the belly, paler, and the chest between the forelegs
    P(GEO.box, belly, 0, -0.22, -0.02, 0.36, 0.1, 0.74),
    P(GEO.ico, belly, 0, -0.14, 0.56, 0.3, 0.28, 0.2),
  ];
  // the mohawk: a clump of bristles every few centimetres along the ridge, longest on the hump
  for (let i = 0; i < RIDGE.length - 1; i++) {
    const [z0, y0] = RIDGE[i];
    const [z1, y1] = RIDGE[i + 1];
    if (z1 < SADDLE_ZONE[1] && z0 > SADDLE_ZONE[0]) continue;
    const steps = Math.max(1, Math.round(Math.abs(z0 - z1) / 0.045));
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      const z = z0 + (z1 - z0) * f;
      const y = y0 + (y1 - y0) * f - 0.035;
      const hump = Math.max(0, 1 - Math.abs(z - 0.38) / 0.45);
      const len = (z < 0 ? 0.13 : 0.15) + hump * 0.12 + (((i * 7 + k * 3) % 5) - 2) * 0.012;
      p.push(...clump(c, [0, y, z], len, 0.055, 0.5, 0.75));
    }
  }
  // rough fur down the flanks of the hump and the neck, and a fringe along the belly
  for (const [x, y, z, a] of [
    [0.31, 0.22, 0.4, 0.4],
    [0.33, 0.12, 0.3, 0.6],
    [0.3, 0.26, 0.56, 0.3],
    [0.33, 0.05, 0.48, 0.7],
    [0.27, 0.3, 0.2, 0.3],
    [0.3, -0.06, 0.38, 0.9],
    [0.28, 0.16, 0.66, 0.5],
  ]) {
    for (const s of [1, -1]) p.push(blade(c.bristle, [s * x, y, z], [s * 0.5, -a, -0.9], 0.14, 0.06, 0.03, { top: mix(c.bristle, hog, 0.5) }));
  }
  for (let z = -0.3; z <= 0.36; z += 0.11) {
    for (const s of [1, -1]) p.push(blade(dk, [s * 0.14, -0.24, z], [s * 0.2, -1, -0.5], 0.08, 0.05, 0.03));
  }
  p.push(...saddleParts(c));
  return p;
}

/** The saddle (hide space): a patchwork blanket, the seat, a skull on its horn, a girth, saddlebags and trophies. */
function saddleParts(c) {
  const lea = c.saddle;
  const lt = tone(lea, 1.25);
  const bone = c.tusk;
  const metal = 0x8a8f99;
  const sy = SEAT[1];
  const sz = SEAT[2];
  const p = [
    // the blanket: three patches sewn together, laid over the back and down both flanks
    P(GEO.box, c.accent, 0, sy - 0.085, sz, 0.42, 0.03, 0.56),
    P(GEO.box, tone(c.body, 1.15), 0.04, sy - 0.08, sz - 0.2, 0.3, 0.03, 0.2, null, 0, 0.2, 0),
    P(GEO.box, c.leather, -0.05, sy - 0.078, sz + 0.17, 0.26, 0.03, 0.18, null, 0, -0.15, 0),
  ];
  for (const s of [1, -1]) {
    p.push(
      P(GEO.box, c.accent, s * 0.255, sy - 0.2, sz, 0.03, 0.27, 0.56, { shade: [0.8, 1] }, 0, 0, s * 0.55),
      P(GEO.box, tone(c.accent, 0.7), s * 0.33, sy - 0.33, sz, 0.035, 0.05, 0.57, null, 0, 0, s * 0.55),
      P(GEO.box, tone(c.body, 1.1), s * 0.27, sy - 0.22, sz - 0.12, 0.035, 0.13, 0.15, null, 0, 0, s * 0.55),
    );
    // a zigzag of stitching down the join
    for (let i = 0; i < 5; i++) p.push(P(GEO.box, 0x2a1d14, s * 0.285, sy - 0.15 - i * 0.03, sz + 0.06, 0.012, 0.03, 0.008, null, 0, 0, s * 0.55 + (i % 2 ? 0.5 : -0.5)));
  }
  p.push(
    // the seat, dished, with a high back (the cantle) and a horn in front
    P(GEO.box, lea, 0, sy - 0.04, sz, 0.32, 0.06, 0.36, { top: lt }),
    P(GEO.box, lea, 0, sy + 0.02, sz - 0.19, 0.3, 0.12, 0.06, { top: lt }, -0.25),
    P(GEO.box, lt, 0, sy + 0.085, sz - 0.21, 0.3, 0.02, 0.07, null, -0.25),
    P(GEO.box, lea, 0, sy - 0.005, sz + 0.17, 0.24, 0.07, 0.07, { top: lt }, 0.3),
    P(GEO.cyl6, lea, 0, sy + 0.05, sz + 0.19, 0.06, 0.12, 0.06, null, 0.25),
    // a little skull on the horn: the cranium, its sockets, a jaw
    P(GEO.ico, bone, 0, sy + 0.14, sz + 0.21, 0.11, 0.1, 0.11, { shade: [0.8, 1.05] }),
    P(GEO.box, bone, 0, sy + 0.1, sz + 0.24, 0.07, 0.04, 0.05),
    P(GEO.box, 0x1a120c, 0.025, sy + 0.145, sz + 0.262, 0.026, 0.026, 0.01),
    P(GEO.box, 0x1a120c, -0.025, sy + 0.145, sz + 0.262, 0.026, 0.026, 0.01),
    // the girth: a strap down each side and under the belly, with a buckle
    P(GEO.box, c.leather, 0, -0.275, sz + 0.12, 0.3, 0.03, 0.07),
  );
  for (const s of [1, -1]) {
    p.push(
      P(GEO.box, c.leather, s * 0.31, 0.04, sz + 0.12, 0.03, 0.42, 0.07, null, 0, 0, s * 0.12),
      P(GEO.box, c.leather, s * 0.24, -0.24, sz + 0.12, 0.03, 0.12, 0.07, null, 0, 0, -s * 0.7),
      // saddlebags hanging behind the seat, the flap buckled down
      P(GEO.box, lea, s * 0.31, sy - 0.2, sz - 0.33, 0.1, 0.2, 0.22, { shade: [0.8, 1.05] }, 0, 0, s * 0.3),
      P(GEO.box, lt, s * 0.345, sy - 0.13, sz - 0.33, 0.08, 0.08, 0.23, null, 0, 0, s * 0.3),
      P(GEO.box, metal, s * 0.375, sy - 0.17, sz - 0.33, 0.015, 0.04, 0.04, { glow: 0.2 }, 0, 0, s * 0.3),
    );
    // a string of teeth hanging off the front of the seat
    for (let i = 0; i < 4; i++) {
      const y = sy - 0.05 - i * 0.055;
      p.push(blade(bone, [s * (0.17 + i * 0.03), y, sz + 0.16], [s * 0.15, -1, 0.1], 0.06, 0.03, 0.02));
    }
    p.push(rod(GEO.box, 0x2a1d14, [s * 0.15, sy - 0.03, sz + 0.16], [s * 0.27, sy - 0.22, sz + 0.16], 0.01, 0.01));
  }
  return p;
}

// The tusks (head space, the left one; the right is its mirror): from the corner of the jaw out,
// up and back in a hook, thick and yellowed at the root
const TUSK = [
  [0.09, -0.17, 0.4],
  [0.16, -0.16, 0.47],
  [0.24, -0.1, 0.51],
  [0.3, -0.01, 0.5],
  [0.335, 0.09, 0.45],
  [0.335, 0.18, 0.37],
  [0.31, 0.25, 0.29],
];
// and the short ones that curl up out of the top lip
const WHETTER = [
  [0.08, -0.07, 0.44],
  [0.13, -0.04, 0.48],
  [0.165, 0.02, 0.47],
  [0.17, 0.07, 0.42],
];
/** The point of the left tusk (head space), where the sparks stream off it while he gores. */
export const TIP = TUSK[TUSK.length - 1];

/**
 * The heat in the tusks while Tusk gores (gore.js): a skin of light a little thicker than each
 * tusk and each short one over it, dim at the root and white hot at the point (head space).
 * playermodel.js draws it unlit and added over them, and fades it in and out.
 */
export function goreParts(color) {
  const p = [];
  for (const s of [1, -1]) {
    for (const [line, w0, w1, k] of [
      [TUSK, 0.145, 0.085, 1],
      [WHETTER, 0.085, 0.06, 0.6],
    ]) {
      const pts = line.map(([x, y, z]) => [s * x, y, z]);
      const n = pts.length - 1;
      for (let i = 0; i < n; i++) {
        const f = i / Math.max(1, n - 1);
        const col = mix(tone(color, (0.35 + 0.65 * f) * k), 0xfff2dc, f * f * 0.5);
        const w = w0 + (w1 - w0) * f;
        const a = pts[i];
        const b = pts[i + 1];
        // each stretch runs a little past the next joint, and the last well past the point, so
        // the glow closes over the tusk all the way
        const over = i === n - 1 ? 0.35 : 0.12;
        const e = [b[0] + (b[0] - a[0]) * over, b[1] + (b[1] - a[1]) * over, b[2] + (b[2] - a[2]) * over];
        p.push(rod(i === n - 1 ? GEO.cone : GEO.cyl6, col, a, e, w, w));
      }
    }
  }
  return p;
}

/** The head: a long wedge of a skull ending in a flat snout, small mean eyes, ears, tusks and a war harness (head space). */
export function headParts(c) {
  const hog = c.hog;
  const dk = tone(hog, 0.78);
  const tusk = c.tusk;
  const root = tone(tusk, 0.82);
  const tilt = Math.PI / 2 + 0.32; // the skull's long axis points forward and a little down
  const p = [
    T(hog, 0, -0.01, 0.24, 0.42, 0.2, 0.56, 0.4, 0.2, { shade: [0.75, 1.08] }, tilt),
    P(GEO.dodec, hog, 0, 0.02, 0.02, 0.44, 0.42, 0.36),
    // heavy jowls, a brow ridge and a lower jaw
    P(GEO.dodec, hog, 0.13, -0.08, 0.18, 0.2, 0.24, 0.3, { shade: [0.75, 1] }),
    P(GEO.dodec, hog, -0.13, -0.08, 0.18, 0.2, 0.24, 0.3, { shade: [0.75, 1] }),
    P(GEO.box, dk, 0, 0.12, 0.17, 0.34, 0.08, 0.2, null, 0.3),
    P(GEO.box, tone(hog, 0.86), 0, -0.17, 0.3, 0.18, 0.08, 0.3, null, 0.22),
    P(GEO.box, 0x1a0f0c, 0, -0.135, 0.4, 0.14, 0.015, 0.16, null, 0.22),
    // the snout: a flat disc on the end with two nostrils
    P(GEO.cyl, c.snout, 0, -0.105, 0.5, 0.2, 0.07, 0.17, { shade: [0.8, 1.1] }, tilt),
    P(GEO.box, 0x2a1512, 0.04, -0.115, 0.535, 0.035, 0.05, 0.02, null, tilt - Math.PI / 2),
    P(GEO.box, 0x2a1512, -0.04, -0.115, 0.535, 0.035, 0.05, 0.02, null, tilt - Math.PI / 2),
  ];
  for (const s of [1, -1]) {
    const sx = (v) => s * v;
    p.push(
      // small eyes deep under the brow, a red glint in each
      P(GEO.box, 0x120a06, sx(0.145), 0.07, 0.22, 0.04, 0.04, 0.07, null, 0, sx(0.5), 0),
      P(GEO.box, 0xff4a22, sx(0.16), 0.075, 0.235, 0.024, 0.024, 0.02, { glow: 2.4 }, 0, sx(0.5), 0),
      // ears: up, out and back, a darker inside
      blade(hog, [sx(0.15), 0.15, 0.02], [sx(0.55), 0.75, -0.55], 0.24, 0.15, 0.045),
      blade(tone(c.snout, 0.7), [sx(0.16), 0.155, 0.035], [sx(0.55), 0.75, -0.5], 0.17, 0.09, 0.02),
      // the tusks, and the short ones above them
      ...curve(GEO.cyl6, root, TUSK.map(([x, y, z]) => [sx(x), y, z]), 0.095, 0.05, tusk),
      ...curve(GEO.cyl6, root, WHETTER.map(([x, y, z]) => [sx(x), y, z]), 0.05, 0.035, tusk),
      // a brass band round each tusk, near the root
      rod(GEO.cyl6, 0xd9b25a, [sx(0.19), -0.15, 0.49], [sx(0.22), -0.125, 0.505], 0.11, 0.11, { glow: 0.2 }),
      // bristly cheeks
      ...[0, 1, 2].map((i) => blade(c.bristle, [sx(0.2), -0.04 - i * 0.05, 0.12 + i * 0.03], [sx(0.6), -0.3, -1], 0.13, 0.05, 0.025, { top: c.bristleTip })),
    );
  }
  // a war harness: a strap round the brow studded with iron spikes
  p.push(P(GEO.box, c.saddle, 0, 0.155, 0.13, 0.4, 0.05, 0.06, null, 0.3));
  for (const x of [-0.12, 0, 0.12]) p.push(blade(0x8a8f99, [x, 0.175, 0.15], [0, 0.6, 0.8], 0.07, 0.04, 0.04, { glow: 0.15 }));
  // the mohawk carries on over the crown to between the ears
  for (const [z, y, len] of [
    [0.12, 0.17, 0.1],
    [0.06, 0.2, 0.13],
    [0, 0.21, 0.15],
    [-0.06, 0.21, 0.17],
    [-0.12, 0.19, 0.18],
  ]) {
    p.push(...clump(c, [0, y, z], len, 0.05, 0.6, 0.9));
  }
  return p;
}

/** The tail: a thin rope of a tail with a kink in it and a tuft on the end, hanging down at rest (tail space). */
export function tailParts(c) {
  const pts = [
    [0, 0, 0],
    [0, -0.06, -0.06],
    [0.025, -0.14, -0.08],
    [-0.01, -0.21, -0.07],
    [0, -0.28, -0.09],
  ];
  return [P(GEO.dodec, c.hog, 0, -0.005, 0.01, 0.09, 0.09, 0.09), ...curve(GEO.cyl6, c.hog, pts, 0.04, 0.028, null), ...clump(c, [0, -0.27, -0.09], 0.1, 0.04, 0.7, -0.2)];
}

/** An upper leg, front or hind (its joint's space, the left side; `s` -1 mirrors it for the right). */
export function upperLegParts(c, hind, s) {
  const L = hind ? LEGS.hind : LEGS.front;
  const hog = c.hog;
  const p = hind
    ? [
        // the ham: a great slab of a thigh
        P(GEO.dodec, hog, s * 0.015, -0.06, -0.01, 0.22, 0.38, 0.34, { shade: [0.75, 1.05] }),
        T(hog, 0, -L.upper / 2 - 0.04, 0, 0.12, 0.2, L.upper - 0.06, 0.14, 0.26, { shade: [0.75, 1] }),
      ]
    : [
        // the shoulder, and a thick forearm
        P(GEO.dodec, hog, s * 0.02, -0.03, 0.01, 0.22, 0.34, 0.3, { shade: [0.75, 1.05] }),
        T(hog, 0, -L.upper / 2 - 0.02, 0, 0.12, 0.19, L.upper - 0.04, 0.13, 0.22, { shade: [0.75, 1] }),
      ];
  // shaggy fur at the back of the leg
  for (let i = 0; i < 3; i++) p.push(blade(c.bristle, [s * 0.04 - s * i * 0.03, -0.08 - i * 0.07, -0.08], [0, -0.6, -1], 0.1, 0.05, 0.03, { top: mix(c.bristle, hog, 0.5) }));
  return p;
}

/** A lower leg down to the hoof: shank, a fringe of hair at the fetlock, the two toes of the cloven hoof and a dew claw. */
export function lowerLegParts(c, hind) {
  const L = hind ? LEGS.hind : LEGS.front;
  const dk = tone(c.hog, 0.74);
  const h = L.lower;
  const p = [
    P(GEO.dodec, c.hog, 0, -0.01, 0, 0.13, 0.13, 0.14),
    T(dk, 0, -(h - 0.1) / 2 - 0.02, 0, 0.075, 0.1, h - 0.12, 0.085, 0.11),
    P(GEO.box, tone(dk, 0.85), 0, -h + 0.1, 0.01, 0.09, 0.05, 0.1),
    // the hoof: two toes, a split between them, each a little pointed in front
    P(GEO.box, c.hoof, 0.026, -h + 0.04, 0.03, 0.045, 0.08, 0.11, { top: tone(c.hoof, 1.6) }),
    P(GEO.box, c.hoof, -0.026, -h + 0.04, 0.03, 0.045, 0.08, 0.11, { top: tone(c.hoof, 1.6) }),
    P(GEO.box, c.hoof, 0.026, -h + 0.03, 0.09, 0.04, 0.06, 0.04, null, -0.6),
    P(GEO.box, c.hoof, -0.026, -h + 0.03, 0.09, 0.04, 0.06, 0.04, null, -0.6),
    blade(c.hoof, [0, -h + 0.1, -0.05], [0, -0.5, -1], 0.05, 0.035, 0.03),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    p.push(blade(c.bristle, [Math.sin(a) * 0.045, -h + 0.13, Math.cos(a) * 0.045], [Math.sin(a), -0.9, Math.cos(a)], 0.06, 0.04, 0.025));
  }
  return p;
}

// Tusk's crossbows, for when Snik holds him up (data.js: look.hoist), one in each forehoof. Each in
// its own space: the hoof's grip at the origin, pointing +Z, the stock running back under the
// foreleg and the bow out in front, a bolt laid on. MUZZLE is the point of the bolt.
export const MUZZLE = [0, 0.1, 0.6];

/** A crossbow: a stock of dark wood bound in brass, a bow of horn swept back, its string drawn, and a bolt on it. */
export function crossbowParts(c) {
  const wood = tone(c.saddle, 0.85);
  const dk = tone(c.saddle, 0.6);
  const horn = c.tusk;
  const brass = 0xc9a24a;
  const steel = 0x8a8f99;
  const y = 0.05;
  const by = y + 0.03; // the bow and string, along the top of the stock
  const [, my, mz] = MUZZLE;
  const p = [
    // the stock, thick at the butt, and the trigger under it
    P(GEO.box, wood, 0, y, 0.12, 0.07, 0.07, 0.6, { shade: [0.85, 1.1] }),
    P(GEO.box, dk, 0, y - 0.015, -0.17, 0.085, 0.11, 0.16, { shade: [0.8, 1.05] }),
    P(GEO.box, steel, 0, y - 0.07, -0.03, 0.016, 0.07, 0.022, null, 0.35),
    P(GEO.box, brass, 0, y, 0.32, 0.08, 0.08, 0.025),
    P(GEO.box, brass, 0, y, -0.06, 0.08, 0.08, 0.025),
    // the bow across the nose, swept back, with its tips bound, and the string drawn back to the nut
    rod(GEO.cyl6, horn, [0.012, by, 0.4], [0.28, by, 0.31], 0.042, 0.032, { shade: [0.85, 1.08] }),
    rod(GEO.cyl6, horn, [-0.012, by, 0.4], [-0.28, by, 0.31], 0.042, 0.032, { shade: [0.85, 1.08] }),
    P(GEO.box, dk, 0.275, by, 0.31, 0.03, 0.045, 0.03),
    P(GEO.box, dk, -0.275, by, 0.31, 0.03, 0.045, 0.03),
    rod(GEO.box, 0xe9dcbc, [0.27, by, 0.31], [0, by + 0.012, 0.06], 0.008, 0.008),
    rod(GEO.box, 0xe9dcbc, [-0.27, by, 0.31], [0, by + 0.012, 0.06], 0.008, 0.008),
    // a steel stirrup at the nose, to set his hoof in when he winds it
    rod(GEO.box, steel, [0.045, y - 0.01, 0.42], [0.045, y - 0.01, 0.5], 0.014, 0.014),
    rod(GEO.box, steel, [-0.045, y - 0.01, 0.42], [-0.045, y - 0.01, 0.5], 0.014, 0.014),
    P(GEO.box, steel, 0, y - 0.01, 0.5, 0.104, 0.014, 0.014),
    // the bolt laid on: shaft, a heavy steel head and a red flight
    rod(GEO.box, tone(c.saddle, 1.3), [0, my, 0.06], [0, my, mz - 0.07], 0.02, 0.02),
    blade(steel, [0, my, mz - 0.08], [0, 0, 1], 0.08, 0.04, 0.04),
    P(GEO.box, c.accent, 0, my + 0.025, 0.1, 0.006, 0.04, 0.08),
  ];
  return p;
}
