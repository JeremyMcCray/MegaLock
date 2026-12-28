// Small helpers for the hero films (director.js): easing, key frames, camera moves. Pure maths, no
// state, so a film can be stepped at any frame rate and look the same.

import * as THREE from 'three';
import { clamp, lerp, TAU, mulberry32 } from '../util.js';

export { clamp, lerp, TAU, mulberry32 };
export const PI = Math.PI;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ easing (all take and return 0..1)

/** How far `t` is from a to b, held at 0 before a and 1 after b. */
export const span = (t, a, b) => clamp((t - a) / Math.max(1e-6, b - a), 0, 1);

export const ease = {
  linear: (k) => k,
  in: (k) => k * k,
  out: (k) => 1 - (1 - k) * (1 - k),
  io: (k) => k * k * (3 - 2 * k),
  in3: (k) => k * k * k,
  out3: (k) => 1 - (1 - k) ** 3,
  io3: (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2),
  in5: (k) => k ** 5,
  out5: (k) => 1 - (1 - k) ** 5,
  expo: (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k)), // arrives almost at once, then creeps
  /** Draws back a little before it goes. */
  inBack: (k) => 2.7 * k * k * k - 1.7 * k * k,
  /** Overshoots and settles. */
  back: (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
  /** Overshoots and rings like a struck spring. */
  spring: (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.cos(k * 13) * Math.exp(-5.5 * k)),
  bounce: (k) => {
    if (k < 0.3636) return 7.5625 * k * k;
    if (k < 0.7273) return 7.5625 * (k -= 0.5455) * k + 0.75;
    if (k < 0.9091) return 7.5625 * (k -= 0.8182) * k + 0.9375;
    return 7.5625 * (k -= 0.9545) * k + 0.984375;
  },
  /** Stays at 0 and jumps to 1 at the end: a held key frame. */
  hold: (k) => (k >= 1 ? 1 : 0),
};
const easing = (e) => (typeof e === 'function' ? e : ease[e] || ease.io);

/**
 * A value read off key frames: `[[time, value, easing?], ...]` in time order. A value is a number or
 * an array of numbers (all the same length). The easing (a name in `ease`, or a function; 'io' if
 * left out) is the one used on the way *to* that key.
 *
 *   key(t, [[0, 5], [0.4, 2, 'out3'], [1.2, 2.4]])        a number
 *   key(t, [[0, [0, 1, 6]], [2, [3, 1, 4], 'linear']])    a point
 */
export function key(t, keys) {
  if (t <= keys[0][0]) return copy(keys[0][1]);
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    if (t >= b[0]) continue;
    const a = keys[i - 1];
    const k = easing(b[2])(span(t, a[0], b[0]));
    return Array.isArray(a[1]) ? a[1].map((v, n) => lerp(v, b[1][n], k)) : lerp(a[1], b[1], k);
  }
  return copy(keys[keys.length - 1][1]);
}
const copy = (v) => (Array.isArray(v) ? v.slice() : v);

/** A smooth curve through points `[[x,y,z], ...]`, read at k = 0..1 (Catmull-Rom, evenly by point). */
export function path(k, pts) {
  const n = pts.length - 1;
  const u = clamp(k, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(u));
  const f = u - i;
  const p = (j) => pts[clamp(j, 0, n)];
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  return b.map((_, m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * f + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * f * f + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * f * f * f));
}

/** 0 at both ends and 1 in the middle of k = 0..1: a hop, a pulse. */
export const arc = (k) => Math.sin(clamp(k, 0, 1) * PI);
/** The height of a jump `top` high, `k` of the way through it. */
export const hop = (k, top) => 4 * top * clamp(k, 0, 1) * (1 - clamp(k, 0, 1));
/** Smooth wobble around 0, about -1..1, `rate` times a second; `seed` gives another one. */
export const wob = (t, rate = 1, seed = 0) => Math.sin(t * rate * TAU + seed * 12.9) * 0.6 + Math.sin(t * rate * TAU * 1.71 + seed * 78.2 + 1) * 0.4;
/** A blink that is on for `on` of every `every` seconds. */
export const blink = (t, every, on = every / 2) => ((t % every) + every) % every < on;
/** Time cut into steps of 1/fps: `stepped(t, 12)` is t as a stop-motion animator would see it. */
export const stepped = (t, fps = 12) => Math.floor(t * fps + 1e-6) / fps;
/** The heading from (x0, z0) to (x1, z1): 0 is +Z, PI/2 is +X, as every `yaw` in a film. */
export const heading = (x0, z0, x1, z1) => Math.atan2(x1 - x0, z1 - z0);
/** From heading a toward heading b the short way round. */
export const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
/** The point `d` metres from (x, z) along `yaw`. */
export const ahead = (x, z, yaw, d) => [x + Math.sin(yaw) * d, z + Math.cos(yaw) * d];

/** 0xrrggbb mixed: k of the way from a to b. */
export function mix(a, b, k) {
  const c = (s) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, k));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}
