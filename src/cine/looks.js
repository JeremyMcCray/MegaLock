// Light and weather for the hero films (director.js). A film's look is a stage's (../look.js) with
// anything in it changed; `mood` does the changing. A few moods films share are ready made.

import { LOOKS } from '../look.js';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => {
  const out = { ...a };
  for (const k in b) out[k] = isObj(b[k]) && isObj(a[k]) ? merge(a[k], b[k]) : b[k];
  return out;
};

/** Unit vector pointing at the sun: `up` degrees above the horizon, on heading `yaw` (radians, as every yaw in a film). */
export function sunAt(up, yaw) {
  const e = (up * Math.PI) / 180;
  return [Math.cos(e) * Math.sin(yaw), Math.sin(e), Math.cos(e) * Math.cos(yaw)];
}

/** Stage look `base` ('verdant', 'dunes', 'ash', or a look) with `over` laid on it, key by key, however deep. */
export const mood = (base, over = {}) => merge(typeof base === 'string' ? LOOKS[base] : base, over);

export const MOODS = {
  /** A black studio: no sky, one white key light from the front left. For sets built from nothing. */
  void: mood('verdant', {
    sun: { dir: sunAt(48, 0.7), color: 0xfff4e6, intensity: 3.4, discPower: 0, size: 0.001 },
    hemi: { sky: 0x8a94b8, ground: 0x3a3444, intensity: 1.1 },
    fill: { color: 0x6a78a8, intensity: 0.6 },
    sky: { top: 0x000000, mid: 0x020204, stars: 0 },
    fog: { color: 0x050508, sun: 0x050508, density: 0.012, falloff: 0.0001, base: 0, max: 1 },
    clouds: { cover: 0, lit: 0x000000, shade: 0x000000, glow: 0, shadow: 0, bright: 0 },
    exposure: 1,
    grade: { saturation: 1.05, contrast: 1.06, vignette: 0.4 },
    bloom: { strength: 0.5, threshold: 1 },
  }),
  /** A bright studio, white to the horizon. */
  white: mood('verdant', {
    sun: { dir: sunAt(55, 0.6), color: 0xffffff, intensity: 3, discPower: 0, size: 0.001 },
    hemi: { sky: 0xffffff, ground: 0xe8e4dc, intensity: 2.6 },
    fill: { color: 0xffffff, intensity: 0.5 },
    sky: { top: 0xf2efe6, mid: 0xf6f3ea, stars: 0 },
    fog: { color: 0xf6f3ea, sun: 0xf6f3ea, density: 0.006, falloff: 0.0001, base: 0, max: 1 },
    clouds: { cover: 0, lit: 0xffffff, shade: 0xffffff, glow: 0, shadow: 0, bright: 1 },
    exposure: 0.95,
    grade: { saturation: 1, contrast: 1.02, vignette: 0.12 },
    bloom: { strength: 0.15, threshold: 1.4 },
  }),
  /** Verdant Hollow under a cold moon. */
  night: mood('verdant', {
    sun: { dir: sunAt(38, 2.4), color: 0x9fb8ff, intensity: 1.7, disc: 0xe8f0ff, discPower: 6, size: 0.03 },
    hemi: { sky: 0x3a4a80, ground: 0x1a2436, intensity: 1.25 },
    fill: { color: 0x3a4a78, intensity: 0.6 },
    sky: { top: 0x03060f, mid: 0x0d1a38, stars: 1 },
    fog: { color: 0x121d38, sun: 0x3a5288, density: 0.0045, falloff: 0.02, base: 0, max: 0.92 },
    clouds: { cover: 0.4, lit: 0x3a4a72, shade: 0x0a1022, glow: 0.1, shadow: 0.2, bright: 0.8 },
    exposure: 1,
    grade: { saturation: 0.95, contrast: 1.08, tint: [0.96, 0.99, 1.05], vignette: 0.42 },
    bloom: { strength: 0.6, threshold: 0.9 },
    motes: { color: 0xc8ff9a, glow: 3 },
  }),
  /** The dunes with the sun on the horizon: long shadows and a red sky. */
  sunset: mood('dunes', {
    sun: { dir: sunAt(9, 0.5), color: 0xff9a5a, intensity: 4.4, disc: 0xffb060, discPower: 14, size: 0.06 },
    hemi: { sky: 0x9a7ab0, ground: 0xa05a48, intensity: 1.35 },
    fill: { color: 0xc07a90, intensity: 0.7 },
    sky: { top: 0x2a2458, mid: 0xe8744a, stars: 0.2 },
    fog: { color: 0xe08a5c, sun: 0xffb060, density: 0.0036 },
    clouds: { cover: 0.45, lit: 0xff9a6a, shade: 0x6a3a5a, glow: 0.5 },
    grade: { saturation: 1.08, contrast: 1.08, tint: [1.03, 0.99, 0.97], vignette: 0.36 },
    bloom: { strength: 0.6, threshold: 0.95 },
  }),
};

/** What the splash card is lit with: a strong clean light from over the lens's left shoulder, no haze, and nothing else. */
export const SPLASH = mood(MOODS.white, {
  sun: { dir: sunAt(40, 0.8), intensity: 4.1 },
  hemi: { sky: 0xdfe6ff, ground: 0x6a5f88, intensity: 1.15 },
  fill: { color: 0xb8c0ff, intensity: 0.55 },
  fog: { density: 0 },
  exposure: 0.95,
  grade: { saturation: 1.14, contrast: 1.08, tint: [1, 1, 1], vignette: 0 },
  bloom: { strength: 0.2, threshold: 9 },
});
