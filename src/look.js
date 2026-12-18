// The look of each stage: sky, sun, haze, ground and prop palettes, ambient particles.
// World generation (world.js) only knows a theme's id; everything you can see is decided here.
// Colours are sRGB hex; gfx.js converts them to the linear working space.

/** Unit vector pointing at the sun from an elevation and a compass heading (degrees). Heading 0 is -Z, the way a run starts out facing. */
function sunDir(elevation, heading) {
  const e = (elevation * Math.PI) / 180;
  const h = (heading * Math.PI) / 180;
  return [Math.cos(e) * Math.sin(h), Math.sin(e), -Math.cos(e) * Math.cos(h)];
}

export const LOOKS = {
  // ------------------------------------------------------------------ late morning, lush
  verdant: {
    sun: { dir: sunDir(46, 38), color: 0xfff1d6, intensity: 3.7, disc: 0xfff6e0, discPower: 9, size: 0.022 },
    hemi: { sky: 0xc6daf8, ground: 0x8a9a5c, intensity: 1.95 },
    fill: { color: 0xe0e4c0, intensity: 0.7 },
    sky: { top: 0x1c5fc0, mid: 0x62a8e8, stars: 0 },
    fog: { color: 0xb9d6ec, sun: 0xfff1cf, density: 0.0027, falloff: 0.016, base: 0, max: 0.88 },
    clouds: { cover: 0.52, soft: 0.2, lit: 0xffffff, shade: 0xa9bdd6, speed: 0.004, scale: 0.16, glow: 0.0, shadow: 0.3, bright: 1.25 },
    exposure: 0.9,
    grade: { saturation: 1.03, contrast: 1.05, tint: [1.0, 1.0, 1.0], vignette: 0.26 },
    bloom: { strength: 0.42, threshold: 1.0 },
    terrain: {
      a: 0x47802f, b: 0x5f9738, c: 0x8da548, d: 0x316b35, // grass tones: base, bright, dry, deep
      dirt: 0x86694a,
      rock: 0x8d8c82,
      rockDark: 0x5c5a55,
      strataA: 0xa39a86,
      strataB: 0x6f6b62,
      rockStart: 0.2,
      rockEnd: 0.42,
      crack: 0x000000,
      crackGlow: 0,
      ripple: 0,
      mark: 0xfff4c0, // kicker chevrons and the spawn ring
    },
    stone: { base: 0xa6a498, dark: 0x6d6c66, top: 0x5c9a34, topAmt: 0.85, seam: 0x000000, seamGlow: 0, trim: 0xc9c5b4, pile: 0x4c9a2c },
    trees: { kind: 'broadleaf', trunk: 0x7d5c42, leaves: [0x3b8f3a, 0x57a83a, 0x2f7a44, 0x7fb83c], glow: 0 },
    scatter: [
      { kind: 'grass', count: 64000, color: [0x5c9c38, 0x7fb04a, 0x44843a], size: [0.34, 0.66], clump: 0.42 },
      { kind: 'flower', count: 5200, color: [0xffffff, 0xffd84a, 0xff7ab8, 0xb48cff], size: [0.34, 0.56], clump: 0.7 },
      { kind: 'fern', count: 1900, color: [0x4c9a44, 0x63ad4c, 0x3f8a46], size: [0.55, 0.95], clump: 0.6 },
      { kind: 'pebble', count: 2600, color: [0x8f8e85, 0x74736c, 0xa3a297], size: [0.12, 0.34], clump: 0.3 },
    ],
    motes: { color: 0xfff6c8, count: 420, size: 0.07, rise: 0.12, drift: 0.5, glow: 1.4 },
    minimap: { ground: '#2a4726', high: '#5c8a3c', rock: '#77766c', stone: '#c9c7ba', trail: '#8a7650', tree: '#2f6a34' },
  },

  // ------------------------------------------------------------------ golden hour in a canyon
  dunes: {
    sun: { dir: sunDir(30, -28), color: 0xffd3a2, intensity: 4.2, disc: 0xffe2b0, discPower: 11, size: 0.03 },
    hemi: { sky: 0xbccdf0, ground: 0xd0a070, intensity: 1.9 },
    fill: { color: 0xffd8a8, intensity: 0.75 },
    sky: { top: 0x1a4a94, mid: 0x6f9fc4, stars: 0 },
    fog: { color: 0xe9d2b4, sun: 0xffc884, density: 0.0029, falloff: 0.02, base: 0, max: 0.88 },
    clouds: { cover: 0.36, soft: 0.28, lit: 0xffd9b0, shade: 0xb07a8a, speed: 0.003, scale: 0.1, glow: 0.25, shadow: 0.22, bright: 1.3 },
    exposure: 0.9,
    grade: { saturation: 1.0, contrast: 1.05, tint: [1.01, 1.0, 0.98], vignette: 0.28 },
    bloom: { strength: 0.5, threshold: 1.0 },
    terrain: {
      a: 0xdcae6c, b: 0xe8c080, c: 0xd3a362, d: 0xd09c5e,
      dirt: 0xb88452,
      rock: 0xb56f42,
      rockDark: 0x7f4a31,
      strataA: 0xdf9a5c,
      strataB: 0x8f5134,
      rockStart: 0.24,
      rockEnd: 0.46,
      crack: 0x000000,
      crackGlow: 0,
      ripple: 1,
      mark: 0x3fd0c0,
    },
    stone: { base: 0xd6a970, dark: 0x9a6d44, top: 0xeecb8e, topAmt: 0.7, seam: 0x000000, seamGlow: 0, trim: 0x2f9a94, pile: 0xe2b673 },
    trees: { kind: 'palm', trunk: 0x8a6a44, leaves: [0x6f9a3a, 0x8fae48, 0x5a8a36, 0x9cb84e], glow: 0 },
    scatter: [
      { kind: 'grass', count: 15000, color: [0xc9b060, 0xb09a4c, 0xd8c070], size: [0.3, 0.6], clump: 0.74 },
      { kind: 'shrub', count: 1500, color: [0x7a8a44, 0x93a050, 0x6a7a3c], size: [0.4, 0.75], clump: 0.66 },
      { kind: 'pebble', count: 5200, color: [0xb8794a, 0x9a6038, 0xd09a62], size: [0.12, 0.42], clump: 0.36 },
    ],
    motes: { color: 0xffd9a0, count: 520, size: 0.05, rise: 0.02, drift: 2.4, glow: 1.0 },
    minimap: { ground: '#7d5f3a', high: '#c39a5e', rock: '#8a4e32', stone: '#f3d9a6', trail: '#a47a4a', tree: '#5f8a3a' },
  },

  // ------------------------------------------------------------------ ember dusk
  ash: {
    sun: { dir: sunDir(38, 24), color: 0xffc6a6, intensity: 2.8, disc: 0xff8a5a, discPower: 7, size: 0.05 },
    hemi: { sky: 0x9c98b6, ground: 0x6a4a44, intensity: 2.5 },
    fill: { color: 0x9a96b8, intensity: 0.75 },
    sky: { top: 0x0b0818, mid: 0x2b1838, stars: 1 },
    fog: { color: 0x3a3048, sun: 0x9a4c34, density: 0.0034, falloff: 0.02, base: 0, max: 0.88 },
    clouds: { cover: 0.5, soft: 0.3, lit: 0x5a3646, shade: 0x17111f, speed: 0.006, scale: 0.12, glow: 0.32, shadow: 0.2, bright: 1.0 },
    exposure: 0.95,
    grade: { saturation: 1.08, contrast: 1.06, tint: [1.0, 0.99, 1.02], vignette: 0.34 },
    bloom: { strength: 0.55, threshold: 1.0 },
    terrain: {
      a: 0x7c7682, b: 0x8c8592, c: 0x9a929c, d: 0x69636f,
      dirt: 0x5d5761,
      rock: 0x6a6470,
      rockDark: 0x47424d,
      strataA: 0x7a6f78,
      strataB: 0x544e5a,
      rockStart: 0.22,
      rockEnd: 0.44,
      crack: 0xff5a1c,
      crackGlow: 2.6,
      ripple: 0,
      mark: 0xff9a4a,
    },
    stone: { base: 0x8a8492, dark: 0x5c5764, top: 0x4a454f, topAmt: 0.5, seam: 0xff6a24, seamGlow: 1.6, trim: 0xaaa4b2, pile: 0x4b454a },
    trees: { kind: 'ember', trunk: 0x3c323a, leaves: [0xff5a22, 0xff8a2a, 0xe03a1c, 0xffb43a], glow: 1.3 },
    scatter: [
      { kind: 'grass', count: 18000, color: [0xa39aa4, 0x8a828e, 0xb8aeb6], size: [0.28, 0.55], clump: 0.62 },
      { kind: 'ember', count: 2400, color: [0xff6a24, 0xff9a3a, 0xff4a1a], size: [0.1, 0.26], clump: 0.58 },
      { kind: 'shard', count: 2600, color: [0x4c4656, 0x5c5568, 0x3c3746], size: [0.25, 0.6], clump: 0.4 },
    ],
    motes: { color: 0xff8a3a, count: 620, size: 0.06, rise: 0.9, drift: 0.7, glow: 3.0 },
    minimap: { ground: '#2e2a32', high: '#5a5360', rock: '#1b181e', stone: '#a49eae', trail: '#4a434e', tree: '#8a3a22' },
  },
};

export const lookFor = (theme) => LOOKS[theme.id] || LOOKS.verdant;

// Halo World (ring.js): the same three stages, put on the inside of a ring. What changes is the
// sky. The sun stands high and off to one side, so the walls throw only a short shadow; a planet
// hangs over the other wall; and the haze is thinned and spread by distance more than by height, so
// the far side of the ring shows overhead, washed toward the sky colour. `wall` is the alloy of the
// walls along the ring's edges (two panel tones and the light strips), `clouds` scales the cover.
const RING_LOOKS = {
  verdant: {
    sun: sunDir(62, 22),
    fog: { density: 0.0021, falloff: 0.0032, max: 0.9 },
    clouds: 0.55,
    planet: { dir: sunDir(47, 172), size: 0.3, a: 0xbfe0f4, b: 0x4f7fb4, rim: 0x9fd4ff },
    wall: { a: 0xa7adb5, b: 0x878e98, glow: 0xbfeaff },
  },
  dunes: {
    sun: sunDir(58, -24),
    fog: { density: 0.0022, falloff: 0.0034, max: 0.9 },
    clouds: 0.5,
    planet: { dir: sunDir(44, 160), size: 0.34, a: 0xf0dcc4, b: 0xc0745a, rim: 0xffc8a0 },
    wall: { a: 0xcdbfa6, b: 0xa99a82, glow: 0x3fd0c0 },
  },
  ash: {
    sun: sunDir(56, 28),
    fog: { density: 0.0026, falloff: 0.003, max: 0.9 },
    clouds: 0.6,
    planet: { dir: sunDir(49, 186), size: 0.32, a: 0x8a6a9a, b: 0x2c1c3c, rim: 0xff7a4a },
    wall: { a: 0x625e6a, b: 0x4c4856, glow: 0xff7a3a },
  },
};

/** A stage's look on a ring: its crater look with the ring's sky, haze and walls. */
export function ringLookFor(theme) {
  const base = lookFor(theme);
  const r = RING_LOOKS[theme.id] || RING_LOOKS.verdant;
  return {
    ...base,
    sun: { ...base.sun, dir: r.sun },
    fog: { ...base.fog, ...r.fog },
    clouds: { ...base.clouds, cover: base.clouds.cover * r.clouds, shadow: base.clouds.shadow * 0.7 },
    planet: r.planet,
    wall: r.wall,
  };
}
