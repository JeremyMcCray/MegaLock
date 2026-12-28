// Enemies: type table, pooled instances, instanced rendering, the spawn director and the stage bosses.
// All creature designs are original, sculpted from soft shapes (sculpt.js).

import * as THREE from 'three';
import { groundShade, sculpt, ell, cap, rbox, torus, tube, both } from './geo.js';
import { lit, glow, ink, outline, hooks, GLOW_ATTR, RIM, SEE_THROUGH } from './gfx.js';
import { SpatialHash, clamp, TAU, weightedPick } from './util.js';
import { GAME, COOP, SCALING, MELEE, STILTS, NATTER, threatOf } from './config.js';
import { hurtNatter } from './natter.js';

// Models face +Z. Feet at y = 0. Parts tagged `anim` are moved by the vertex shader (legs
// swing, tails sway, heads bob), so a few hundred creatures animate with no per-frame CPU work.
// `coarse` builds the same creature from about a third of the triangles (the lowest graphics level).
// How coarsely creatures are sculpted (a multiple of each model's own grid size). Hundreds are on
// screen at once and every one is drawn again for its ink line and for each shadow cascade, so
// they are kept to about 1,500 triangles; the Minimal graphics level halves that again.
const ROUGH_PLAY = 1.3;
const ROUGH_LITE = 1.8;

export function buildGeo(id, rough = ROUGH_PLAY) {
  const q = rough;
  const dl = rough > 1.45 ? 0 : 1;
  const leg = (phase, swing = 0.6, pivot = 0.4) => ({ anim: { swing, phase, pivot } });
  const eye = (x, y, z, r, tilt = 0) => [
    ell(0xffffff, x, y, z, r, r * 1.12, r * 0.6, { detail: true, rot: [0, 0, tilt] }),
    ell(0x1a0d16, x * 0.96, y - r * 0.08, z + r * 0.42, r * 0.5, r * 0.62, r * 0.3, { detail: true }),
    ell(0xffffff, x * 0.96 + r * 0.16, y + r * 0.2, z + r * 0.66, r * 0.14, r * 0.14, r * 0.1, { detail: true }),
  ];
  switch (id) {
    case 'grub': {
      // a round, hopping pest: all belly, two feelers, a stub of a tail
      const body = 0xc04684;
      const dark = 0x7d2a58;
      const hop = { lift: 0.03, phase: 0 };
      return groundShade(
        sculpt(
          [
            ell(body, 0, 0.56, 0, 0.56, 0.5, 0.6, { top: 0xe070a8, shade: [0.82, 1.08], anim: hop }),
            ell(0xf4b0cf, 0, 0.4, 0.3, 0.37, 0.28, 0.34, { kc: 0.05, anim: hop }),
            ell(0xe070a8, 0, 0.6, 0.55, 0.17, 0.11, 0.1, { anim: hop }),
            ell(0x4a1436, 0, 0.5, 0.6, 0.085, 0.035, 0.05, { detail: true }),
            cap(dark, 0, 0.6, -0.5, 0, 0.82, -0.78, 0.13, 0.04, { anim: hop }),
            ...both((s) => [
              ell(dark, s * 0.28, 0.1, 0.1, 0.18, 0.13, 0.27, leg(s > 0 ? 0 : 3.14, 0.7, 0.3)),
              cap(dark, s * 0.14, 0.96, 0.05, s * 0.25, 1.27, 0.12, 0.055, 0.035, { solid: true, anim: hop }),
              ell(0xffe66a, s * 0.26, 1.31, 0.13, 0.075, 0.075, 0.075, { glow: 1.8, detail: true }),
              ...eye(s * 0.21, 0.78, 0.44, 0.15, -s * 0.2),
            ]),
          ],
          { cell: 0.085 * q, floor: 0, detailLevel: dl },
        ),
        0,
        0.7,
        0.78,
      );
    }
    case 'skitter': {
      // a beetle that runs low: domed shell, one lamp of an eye, six jointed legs
      const shell = 0x7d4ad8;
      const limb = 0x2c1b52;
      const parts = [
        ell(shell, 0, 0.44, -0.14, 0.38, 0.25, 0.5, { top: 0xa67cf0, shade: [0.72, 1.12] }),
        ell(0xb690f5, 0, 0.6, -0.16, 0.12, 0.09, 0.4, { kc: 0.04 }),
        ell(0x5a30b0, 0, 0.44, 0.36, 0.27, 0.2, 0.25),
        ell(0xffe14a, 0, 0.53, 0.55, 0.12, 0.11, 0.09, { glow: 2.2, detail: true }),
        ell(0x2a1030, 0, 0.53, 0.63, 0.035, 0.075, 0.03, { detail: true }),
        ...both((s) => cap(0xffb03a, s * 0.13, 0.36, 0.52, s * 0.06, 0.28, 0.76, 0.06, 0.025, { glow: 0.6, solid: true })),
      ];
      for (let i = 0; i < 3; i++) {
        const z = 0.28 - i * 0.3;
        const out = (1 - i) * 0.1;
        for (const s of [1, -1]) {
          const ph = (i % 2 ? 0 : 3.14) + (s > 0 ? 0 : 3.14);
          parts.push(cap(limb, s * 0.26, 0.4, z, s * 0.62, 0.62, z + out, 0.065, 0.05, { solid: true, anim: { swing: 0.5, phase: ph, pivot: 0.66 } }));
          parts.push(cap(limb, s * 0.62, 0.62, z + out, s * 0.8, 0.04, z + out * 1.6, 0.05, 0.03, { solid: true, anim: { swing: 0.9, lift: 0.04, phase: ph, pivot: 0.66 } }));
        }
      }
      return sculpt(parts, { cell: 0.072 * q, floor: 0, k: 0.05, detailLevel: dl });
    }
    case 'brute': {
      // an ogre built like a boulder: no neck, arms to the ground, tusks and a pair of horns
      const hide = 0xa24836;
      const deep = 0x6e2c22;
      const bone = 0xf0e6cc;
      return groundShade(
        sculpt(
          [
            ell(hide, 0, 1.5, 0, 0.9, 0.78, 0.66, { top: 0xc0604a, shade: [0.85, 1.08] }),
            ell(hide, 0, 0.98, 0.04, 0.74, 0.62, 0.6),
            ell(0xd28a6a, 0, 1.12, 0.4, 0.5, 0.56, 0.3, { kc: 0.07 }),
            rbox(0x3a1812, 0, 0.66, 0, 0.9, 0.1, 0.75, { paint: true }),
            ell(deep, 0, 2.2, 0.16, 0.42, 0.38, 0.42),
            ell(deep, 0, 2.0, 0.42, 0.32, 0.18, 0.22),
            ell(deep, 0, 2.36, 0.42, 0.36, 0.1, 0.16),
            ...both((s) => [
              ...tube(bone, [[s * 0.28, 2.4, 0.1], [s * 0.52, 2.6, 0.1], [s * 0.58, 2.92, 0.18]], [0.13, 0.1, 0.03], { k: 0.04 }),
              cap(bone, s * 0.2, 2.0, 0.58, s * 0.25, 2.24, 0.64, 0.065, 0.025, { detail: true }),
              ell(0xffd27a, s * 0.17, 2.24, 0.52, 0.08, 0.055, 0.05, { glow: 2.4, detail: true, rot: [0, 0, -s * 0.3] }),
              ell(deep, s * 1.0, 1.95, 0.02, 0.44, 0.36, 0.46),
              cap(bone, s * 1.06, 2.2, 0, s * 1.2, 2.56, 0, 0.12, 0.035, { k: 0.05 }),
              cap(hide, s * 1.08, 1.8, 0.05, s * 1.12, 0.95, 0.12, 0.3, 0.26, { anim: { swing: 0.42, phase: s > 0 ? 0 : 3.14, pivot: 1.9 } }),
              ell(deep, s * 1.12, 0.52, 0.16, 0.37, 0.35, 0.4, { anim: { swing: 0.42, phase: s > 0 ? 0 : 3.14, pivot: 1.9 } }),
              cap(deep, s * 0.42, 0.72, 0, s * 0.44, 0.26, 0.04, 0.33, 0.31, leg(s > 0 ? 3.14 : 0, 0.55, 0.7)),
              ell(deep, s * 0.46, 0.14, 0.14, 0.32, 0.16, 0.44, leg(s > 0 ? 3.14 : 0, 0.55, 0.7)),
            ]),
          ],
          { cell: 0.15 * q, floor: 0, detailLevel: dl },
        ),
        0,
        1.4,
        0.78,
      );
    }
    case 'spitter': {
      // a robed thing on three roots, with a trumpet of a mouth that holds its next shot
      const robe = 0x1f8f88;
      const bob = { lift: 0.05, phase: 0 };
      const parts = [
        cap(robe, 0, 0.36, 0, 0, 1.2, 0, 0.47, 0.17, { top: 0x4fc9be, shade: [0.75, 1.1] }),
        cap(0x3fb4aa, 0, 1.18, 0, 0, 1.5, 0.05, 0.16, 0.14, { anim: bob }),
        ell(0x7fe6da, 0, 1.58, 0.06, 0.38, 0.34, 0.38, { shade: [0.8, 1.12], anim: bob }),
        cap(0x4fc9be, 0, 1.55, 0.3, 0, 1.55, 0.56, 0.2, 0.2, { anim: bob }),
        ell(0x0e4a46, 0, 1.55, 0.7, 0.14, 0.14, 0.2, { cut: true, k: 0.03, anim: bob }),
        ell(0xff4f9a, 0, 1.55, 0.54, 0.11, 0.11, 0.11, { glow: 2.6, detail: true, anim: bob }),
        ...both((s) => [
          ell(0x4fc9be, s * 0.4, 1.8, -0.1, 0.13, 0.27, 0.07, { rot: [0, 0, -s * 0.6], solid: true, anim: bob }),
          ell(0x0d2a2c, s * 0.2, 1.76, 0.3, 0.055, 0.07, 0.04, { detail: true, anim: bob }),
        ]),
      ];
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.52;
        parts.push(cap(0x136a65, Math.sin(a) * 0.2, 0.3, Math.cos(a) * 0.2, Math.sin(a) * 0.5, 0.08, Math.cos(a) * 0.5, 0.2, 0.1));
      }
      return groundShade(sculpt(parts, { cell: 0.09 * q, floor: 0, detailLevel: dl }), 0, 0.9, 0.76);
    }
    case 'wisp': {
      // a will-o'-the-wisp: a bright head trailing three tongues of flame
      const tail = (x, y, len, r, ph) =>
        tube(0x3a8fd1, [[x, y, -0.15], [x * 1.3, y - 0.04, -0.15 - len * 0.5], [x * 1.1, y + 0.08, -0.15 - len]], [r, r * 0.62, 0.03], { glow: 0.3, k: 0.08, anim: { sway: 0.55, phase: ph } });
      return sculpt(
        [
          ell(0x8fe0ff, 0, 0.5, 0, 0.36, 0.36, 0.36, { glow: 0.75, top: 0xd8f6ff, shade: [0.85, 1.15] }),
          ...tail(0, 0.5, 0.95, 0.3, 0),
          ...tail(0.2, 0.42, 0.62, 0.15, 1.5),
          ...tail(-0.2, 0.42, 0.62, 0.15, 3.0),
          ...both((s) => ell(0x0d2233, s * 0.14, 0.56, 0.31, 0.065, 0.1, 0.045, { detail: true, rot: [0, 0, -s * 0.25] })),
        ],
        { cell: 0.075 * q, k: 0.1, detailLevel: dl },
      );
    }
    case 'bloat': {
      // a puffed-up bomb on two feet, bristling, lit from inside
      const spike = 0x3a1410;
      const parts = [
        ell(0xe8622a, 0, 0.84, 0, 0.75, 0.72, 0.75, { top: 0xffa04a, shade: [0.75, 1.1], glow: 0.35 }),
        ell(0xffd27a, 0, 0.62, 0.42, 0.42, 0.36, 0.36, { glow: 0.9, kc: 0.08 }),
        ell(spike, 0, 0.7, 0.7, 0.2, 0.035, 0.06, { detail: true }),
        ...both((s) => [
          ell(spike, s * 0.3, 0.1, 0.1, 0.19, 0.13, 0.26, leg(s > 0 ? 0 : 3.14, 0.6, 0.3)),
          ell(0x241208, s * 0.27, 1.02, 0.66, 0.085, 0.12, 0.06, { detail: true, rot: [0, 0, -s * 0.5] }),
          cap(spike, s * 0.14, 1.2, 0.62, s * 0.42, 1.3, 0.58, 0.05, 0.035, { detail: true }),
        ]),
      ];
      for (const d of [[0, 1, 0], [0.82, 0.5, 0], [-0.82, 0.5, 0], [0, 0.5, -0.86], [0.55, 0.72, -0.5], [-0.55, 0.72, -0.5], [0.6, 0.7, 0.45], [-0.6, 0.7, 0.45], [0.62, 0.1, -0.7], [-0.62, 0.1, -0.7]]) {
        const l = Math.hypot(d[0], d[1], d[2]);
        const x = d[0] / l;
        const y = d[1] / l;
        const z = d[2] / l;
        parts.push(cap(spike, x * 0.66, 0.84 + y * 0.64, z * 0.66, x * 1.08, 0.84 + y * 1.06, z * 1.08, 0.15, 0.025, { k: 0.05, kc: 0.03 }));
      }
      return groundShade(sculpt(parts, { cell: 0.105 * q, floor: 0, detailLevel: dl }), 0, 0.8, 0.8);
    }
    case 'lancer': {
      // a low, armoured runner behind one long horn
      const hide = 0x4a5a78;
      const dark = 0x2a3348;
      const horn = 0xffc266;
      const nod = { lift: 0.03, phase: 0 };
      const parts = [
        ell(hide, 0, 0.9, -0.18, 0.44, 0.4, 0.78, { top: 0x7088b4, shade: [0.75, 1.1] }),
        ell(0xb9c6dc, 0, 0.7, -0.1, 0.3, 0.22, 0.6, { kc: 0.06 }),
        ...[0.25, -0.2, -0.62].map((z, i) => ell(0x8296bc, 0, 1.26 - i * 0.04, z, 0.25 - i * 0.03, 0.14, 0.24, { k: 0.04, kc: 0.03 })),
        ell(dark, 0, 0.92, 0.7, 0.34, 0.32, 0.36, { anim: nod }),
        ell(dark, 0, 1.2, 0.56, 0.3, 0.14, 0.22, { anim: nod }),
        ...tube(horn, [[0, 0.96, 0.95], [0, 1.0, 1.6], [0, 1.12, 2.3]], [0.16, 0.1, 0.03], { glow: 0.7, k: 0.06, kc: 0.03, anim: nod }),
        ...tube(dark, [[0, 0.98, -0.86], [0, 1.12, -1.16], [0, 1.02, -1.4]], [0.14, 0.115, 0.09], { anim: { sway: 0.5, phase: 1 } }),
        ...both((s) => [
          ell(0xff6a3a, s * 0.25, 1.04, 0.9, 0.075, 0.05, 0.06, { glow: 2.6, detail: true, rot: [0, 0, -s * 0.35], anim: nod }),
          cap(dark, s * 0.32, 0.5, 0.78, s * 0.3, 0.3, 0.92, 0.07, 0.03, { detail: true, anim: nod }),
        ]),
      ];
      for (const s of [1, -1]) {
        for (const fz of [0.36, -0.6]) {
          const ph = (s > 0 ? 0 : 3.14) + (fz > 0 ? 0 : 3.14);
          parts.push(cap(dark, s * 0.32, 0.72, fz, s * 0.36, 0.14, fz + 0.04, 0.17, 0.12, leg(ph, 0.8, 0.66)));
        }
      }
      return groundShade(sculpt(parts, { cell: 0.105 * q, floor: 0, detailLevel: dl }), 0, 0.9, 0.78);
    }
    case 'shade':
    default: {
      // a hooded wraith: nothing in the hood but two lights, and a cloak that ends in tatters
      const cloak = 0x3a3060;
      const drift = (phase, amt = 0.16) => ({ anim: { sway: amt, phase, pivot: 1.5 } });
      const parts = [
        cap(cloak, 0, 0.55, 0, 0, 1.4, 0, 0.42, 0.27, { top: 0x6a5aa8, shade: [0.62, 1.1], ...drift(0) }),
        ell(0x4e4384, 0, 1.58, 0.02, 0.37, 0.39, 0.39, { shade: [0.75, 1.12] }),
        cap(0x4e4384, 0, 1.82, -0.12, 0, 2.02, -0.36, 0.19, 0.04),
        ell(0x0c0816, 0, 1.54, 0.34, 0.25, 0.25, 0.26, { cut: true, k: 0.04 }),
        ...both((s) => [
          ell(0xff4a4a, s * 0.11, 1.57, 0.17, 0.065, 0.04, 0.04, { glow: 3.2, detail: true, rot: [0, 0, -s * 0.3] }),
          ...tube(0x54468a, [[s * 0.32, 1.3, 0.05], [s * 0.56, 1.0, 0.24], [s * 0.5, 0.74, 0.52]], [0.11, 0.085, 0.045], { anim: { sway: 0.2, phase: s > 0 ? 0.5 : 2.5, pivot: 1.6 } }),
        ]),
      ];
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + 0.3;
        const r = 0.3;
        parts.push(cap(0x2a2248, Math.sin(a) * r, 0.5, Math.cos(a) * r, Math.sin(a) * r * 1.25, 0.02 + (i % 2) * 0.14, Math.cos(a) * r * 1.25, 0.17, 0.04, drift(i, 0.22)));
      }
      return sculpt(parts, { cell: 0.09 * q, detailLevel: dl });
    }
  }
}

// One material for every creature. aState is per instance: walk-cycle phase, hit flash, elite.
const ENEMY_HOOKS = {
  vertexPars: 'attribute vec4 aAnim;\nattribute vec3 aState;\nvarying vec2 vEn;\n',
  vertex: /* glsl */ `
{
  float ph = aState.x + aAnim.w;
  transformed.y += sin(ph) * aAnim.x;
  transformed.z += sin(ph) * aAnim.y;
  transformed.x += sin(ph * 0.5 + aAnim.w) * aAnim.z;
  vEn = aState.yz;
}
`,
  fragmentPars: 'varying vec2 vEn;\n',
  // a horde pressing in behind the hero must not wall off the camera
  albedo: SEE_THROUGH(1.2, 4.2) + 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vEn.x * 0.5);\ntotalEmissiveRadiance += vec3(1.0, 0.95, 0.86) * vEn.x * 0.55;\n',
  post:
    RIM(0.55, 2.6) +
    /* glsl */ `
{
  // elites: a gold edge that pulses
  float er = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.4);
  outgoingLight += vEn.y * er * vec3(1.25, 0.62, 0.06) * (0.85 + 0.25 * sin(uTime * 5.0));
}
`,
};

/**
 * The creatures' material and ink line for the hero films (cine/actor.js: Mobs). The same, but solid
 * right up to the lens: in a film a creature that fills the frame is meant to.
 */
export function filmMaterials() {
  const solid = { ...ENEMY_HOOKS, albedo: ENEMY_HOOKS.albedo.replace(SEE_THROUGH(1.2, 4.2), '') };
  return {
    mat: lit({ key: 'enemyfilm', ...hooks(GLOW_ATTR, solid) }),
    line: ink({ key: 'enemyfilm', vertexPars: ENEMY_HOOKS.vertexPars, vertex: ENEMY_HOOKS.vertex }),
  };
}

export const ENEMY_TYPES = {
  grub: { id: 'grub', hp: 13, speed: 4.2, dmg: 4.5, r: 0.6, h: 1.1, xp: 1, mass: 1, hop: 7, cap: 400 },
  skitter: { id: 'skitter', hp: 8, speed: 7.0, dmg: 4, r: 0.5, h: 0.7, xp: 1, mass: 0.6, hop: 0, cap: 300 },
  brute: { id: 'brute', hp: 110, speed: 3.4, dmg: 22, r: 1.15, h: 2.8, xp: 7, mass: 5, hop: 3, cap: 80 },
  spitter: { id: 'spitter', hp: 22, speed: 3.3, dmg: 6, r: 0.6, h: 1.9, xp: 3, mass: 1.2, hop: 0, cap: 120, ranged: true },
  wisp: { id: 'wisp', hp: 11, speed: 8.6, dmg: 5, r: 0.5, h: 1, xp: 2, mass: 0.5, hop: 0, cap: 200, fly: true },
  bloat: { id: 'bloat', hp: 34, speed: 5.2, dmg: 30, r: 0.85, h: 1.6, xp: 3, mass: 1.5, hop: 5, cap: 80, bomb: true },
  shade: { id: 'shade', hp: 70, speed: 10.5, dmg: 18, r: 0.6, h: 1.9, xp: 2, mass: 1.5, hop: 0, cap: 300, fly: true, phase: true },
  // stalks, then charges in a straight line at where the player is heading: speed alone does not shake it
  lancer: { id: 'lancer', hp: 36, speed: 6.4, dmg: 13, r: 0.75, h: 1.5, xp: 4, mass: 2.2, hop: 0, cap: 60, charger: true },
};

const CHARGE_SPEED = 27;
const CHARGE_TIME = 0.8;
const CHARGE_WINDUP = 0.8;
const LANE_HALF_WIDTH = 1.1;

// What sets an elite apart. One is rolled for every elite once a run is a few minutes in.
// `tint` multiplies the model's colours.
export const AFFIXES = {
  hasted: { name: 'Hasted', desc: 'Half again as fast.', tint: [1.35, 1.25, 0.55], color: '#ffe14a' },
  volatile: { name: 'Volatile', desc: 'Explodes when it dies. Get clear.', tint: [1.5, 0.62, 0.45], color: '#ff6a4a' },
  warded: { name: 'Warded', desc: 'Shrugs off most damage until it is down to half health.', tint: [1.15, 0.7, 1.55], color: '#c77dff' },
  splitting: { name: 'Splitting', desc: 'Bursts into a pack when it dies.', tint: [0.7, 1.4, 0.7], color: '#63d86b' },
};
const AFFIX_IDS = Object.keys(AFFIXES);

const _hit = { nx: 0, nz: 0, box: null, depth: 0 };
let NEXT_ID = 1;

// Co-op: how one game describes its enemies to the other (snapshot / applySnapshot below).
const TYPE_IDS = Object.keys(ENEMY_TYPES);
const BOSS_STATES = ['intro', 'chase', 'slam', 'barrage', 'charge', 'leap', 'meteor'];
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);

export class Enemies {
  constructor(game, scene) {
    this.g = game;
    this.list = [];
    this.pool = [];
    this.hash = new SpatialHash(3);
    this.count = 0;
    this.meshes = {};
    const mat = lit({ key: 'enemy', ...hooks(GLOW_ATTR, ENEMY_HOOKS) });
    // the ink line moves with the walk cycle, and thins out near the lens with the body
    const line = ink({ key: 'enemy', vertexPars: ENEMY_HOOKS.vertexPars, vertex: ENEMY_HOOKS.vertex, albedo: SEE_THROUGH(1.2, 4.2) });
    this.fine = {};
    this.coarse = {};
    this.lite = false;
    for (const id in ENEMY_TYPES) {
      const t = ENEMY_TYPES[id];
      const geo = (this.fine[id] = buildGeo(id));
      // every build of a creature reads the same per-instance state
      geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(t.cap * 3), 3));
      const mesh = new THREE.InstancedMesh(geo, mat, t.cap);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      outline(mesh, line);
      scene.add(mesh);
      this.meshes[id] = mesh;
    }
    this.boss = null;
    this.bossRig = null;
    this.scene = scene;
    this.byId = new Map(); // every enemy in the list by id, for damage a co-op partner reports
    this.remotes = new Map(); // a co-op partner's enemies shown here, by the id their game gave them
    this.snapN = 0; // snapshots sent
    // reusable callback state for nearest()/forRadius()
    this._best = null;
    this._bestD = 0;
  }

  /** The lowest graphics level draws every creature from about half the triangles. */
  setLite(on) {
    on = !!on;
    if (on === this.lite) return;
    this.lite = on;
    for (const id in this.meshes) {
      const mesh = this.meshes[id];
      let geo = this.fine[id];
      if (on) {
        geo = this.coarse[id];
        if (!geo) {
          geo = this.coarse[id] = buildGeo(id, ROUGH_LITE);
          geo.setAttribute('aState', this.fine[id].attributes.aState);
        }
      }
      mesh.geometry = geo;
      for (const c of mesh.children) if (c.userData.ink) c.geometry = geo;
    }
  }

  clear() {
    for (const e of this.list) this.pool.push(e);
    this.list.length = 0;
    this.count = 0;
    this.hash.clear();
    this.byId.clear();
    this.remotes.clear();
    this.removeBoss();
  }

  removeBoss() {
    if (this.bossRig) {
      this.scene.remove(this.bossRig.group);
      this.bossRig = null;
    }
    this.boss = null;
  }

  spawn(typeId, x, z, opts = {}) {
    const t = ENEMY_TYPES[typeId];
    const g = this.g;
    const e = this.pool.pop() || {};
    const sc = g.director.scale();
    const elite = !!opts.elite;
    e.type = t;
    e.id = NEXT_ID++;
    e.remote = false; // true for a co-op partner's enemy: shown and hit here, moved by their game
    e.rid = 0;
    e.told = -2; // the last snapshot that carried it to the partner
    e.x = x;
    e.z = z;
    e.y = opts.y !== undefined ? opts.y : g.world.surfaceAt(x, z);
    if (t.fly) e.y += 2;
    e.vy = 0;
    e.kx = 0;
    e.kz = 0;
    e.scale = (elite ? 1.7 : 1) * (opts.scale || 1);
    e.r = t.r * e.scale;
    e.h = t.h * e.scale;
    e.maxHp = e.hp = t.hp * sc.hp * (elite ? 9 : 1) * (opts.hpMul || 1);
    e.dmg = t.dmg * sc.dmg * (elite ? 1.5 : 1);
    // elites get a modifier once the run is under way (`affix: false` in opts keeps one plain)
    e.affix = elite && opts.affix !== false ? opts.affix || (g.director.minutes() > 2.5 ? AFFIX_IDS[Math.floor(Math.random() * AFFIX_IDS.length)] : null) : null;
    e.speed = t.speed * (elite ? 1.1 : 1) * (0.92 + Math.random() * 0.16) * (opts.speedMul || 1) * (e.affix === 'hasted' ? 1.45 : 1) * threatOf(g).speed;
    e.mass = t.mass * (elite ? 4 : 1);
    e.xp = t.xp * (elite ? 10 : 1);
    e.elite = elite;
    e.boss = false;
    e.tag = opts.tag || null;
    e.sent = !!opts.sent; // sent by a versus rival: it drops no gold and no power-ups
    e.alive = true;
    e.flash = 0;
    e.slowT = 0;
    e.slowMul = 1;
    e.atkCd = 0.4;
    e.shootCd = 1.5 + Math.random() * 2;
    e.fuse = -1;
    e.climbT = 0;
    e.phase = Math.random() * TAU;
    e.yaw = 0;
    e.orbT = 0;
    e.dashHit = 0;
    e.wardT = e.affix === 'warded' ? 1 : 0;
    e.stunT = 0; // seconds it is laughing too hard to move or hit (Punchline)
    e.tossed = false; // thrown into the air by Coil's trampoline, and not down yet
    // chargers: cs 0 stalking, 1 winding up, 2 charging, 3 catching breath
    e.cs = 0;
    e.ct = 1.5 + Math.random() * 2.5;
    e.cx = 0;
    e.cz = 0;
    this.list.push(e);
    this.byId.set(e.id, e);
    return e;
  }

  /** An ordinary enemy has just been killed: what its elite modifier does on the way out. */
  died(e) {
    const g = this.g;
    if (!e.affix || this.clearing) return;
    if (e.affix === 'volatile') {
      g.zones.spawn({ type: 'telegraph', x: e.x, y: g.world.surfaceAt(e.x, e.z, e.y + 1), z: e.z, r: 5.5, life: 0.9, damage: e.dmg * 1.2 });
      g.audio.play('roar', 0.4, 1.6);
    } else if (e.affix === 'splitting') {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        this.spawn(e.type.id, e.x + Math.cos(a) * 1.6, e.z + Math.sin(a) * 1.6, { hpMul: 1.6 });
      }
      g.fx.burst(e.x, e.y + 1, e.z, 0x63d86b, 20, 7, 0.5);
    }
  }

  /** Ground marks the horde needs the player to read: a charger's lane, a warded elite's ring. */
  draw(batch) {
    const world = this.g.world;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (!e.alive || e.boss) continue;
      if (e.wardT > 0) batch.add('zring', e.x, e.y + 0.15, e.z, e.r * 1.7, 1, e.r * 1.7, 0, e.phase * 0.3, 0, 0xc77dff);
      if (e.cs !== 1) continue;
      // one red lane the length of the charge; it fills from the lancer outward and the charge
      // goes when it is full
      const k = clamp(1 - e.ct / CHARGE_WINDUP, 0, 1);
      const len = CHARGE_SPEED * CHARGE_TIME;
      const y = world.heightAt(e.x, e.z);
      const ry = Math.atan2(e.cx, e.cz);
      batch.add('zlane', e.x, y + 0.16, e.z, LANE_HALF_WIDTH, 1, len, 0, ry, 0, 0xff3b3b);
      if (k > 0.01) batch.add('zfill', e.x, y + 0.14, e.z, LANE_HALF_WIDTH, 1, len * k, 0, ry, 0, 0xff3b3b);
    }
  }

  // ---------------------------------------------------------------- queries

  nearest(x, z, range, filter) {
    let best = null;
    let bestD = range * range;
    this.hash.query(x, z, range, (e) => {
      if (!e.alive) return;
      const d = (e.x - x) * (e.x - x) + (e.z - z) * (e.z - z);
      if (d < bestD && (!filter || filter(e))) {
        bestD = d;
        best = e;
      }
    });
    return best;
  }

  /** Like nearest(), but a boss or elite in range wins over ordinary enemies that are a bit closer. */
  nearestPriority(x, z, range) {
    let best = null;
    let bestD = 1e9;
    this.hash.query(x, z, range, (e) => {
      if (!e.alive) return;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > range + e.r) return;
      const k = d * (e.boss ? 0.25 : e.elite ? 0.6 : 1);
      if (k < bestD) {
        bestD = k;
        best = e;
      }
    });
    return best;
  }

  /** fn(enemy, distance) for every living enemy whose body overlaps the circle. */
  forRadius(x, z, r, fn) {
    this.hash.query(x, z, r + 1.6, (e) => {
      if (!e.alive || e.boss) return;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d <= r + e.r) fn(e, d);
    });
    // the boss is wider than the hash padding, so it is tested directly
    const b = this.boss;
    if (b && b.alive) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= r + b.r) fn(b, d);
    }
  }

  // ---------------------------------------------------------------- update

  update(dt) {
    const g = this.g;
    const world = g.world;
    const pl = g.pc.pos;
    const pv = g.pc.vel;
    const hash = this.hash;
    hash.clear();
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (e.alive) hash.insert(e.x, e.z, e);
    }
    const knockDecay = Math.exp(-MELEE.KNOCK_FADE * dt);
    // Hush's dummy, while he is out heckling (natter.js): what is close to him hunts him instead
    const dec = g.decoy || null;
    const heckle2 = NATTER.HECKLE * NATTER.HECKLE;
    const decoy = this._decoy || (this._decoy = { x: 0, y: 0, z: 0 });
    const still = this._still || (this._still = { x: 0, y: 0, z: 0 });
    if (dec) {
      decoy.x = dec.x;
      decoy.y = dec.y - NATTER.SEAT; // where his feet would be, as the hero's are
      decoy.z = dec.z;
    }
    // a flyer hunting Coil hovers just under her feet, so it is a step to stomp up (stomp.js)
    const underfoot = g.stats && g.stats.stomp > 0;

    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (!e.alive) {
        this.list.splice(i, 1);
        this.byId.delete(e.id);
        if (e.remote && this.remotes.get(e.rid) === e) this.remotes.delete(e.rid);
        this.pool.push(e);
        continue;
      }
      if (g.cheats.freeze) {
        // dev toolkit: the horde stands where it is and does nothing, but can still be hit
        e.flash -= dt;
        continue;
      }
      if (e.remote) {
        if (e.boss) this.updateRemoteBoss(e, dt);
        else this.updateRemote(e, dt);
        continue;
      }
      if (e.boss) {
        this.updateBoss(e, dt);
        continue;
      }
      const t = e.type;
      e.phase += dt * (3 + e.speed);
      e.flash -= dt;
      e.atkCd -= dt;
      if (e.slowT > 0) e.slowT -= dt;
      if (e.affix === 'warded') e.wardT = e.hp > e.maxHp * 0.5 ? 1 : 0;
      // laughing too hard to move or hit anything (Punchline): it stands where it is, and can still be knocked about
      const stunned = e.stunT > 0;
      if (stunned) e.stunT -= dt;

      // what it hunts: the hero, or Hush's dummy if he is close by
      let tg = pl;
      let tv = pv;
      const onDecoy = !!dec && (dec.x - e.x) * (dec.x - e.x) + (dec.z - e.z) * (dec.z - e.z) < heckle2;
      if (onDecoy) {
        tg = decoy;
        tv = still;
      }
      let dx = tg.x - e.x;
      let dz = tg.z - e.z;
      const d = Math.hypot(dx, dz) || 0.001;
      dx /= d;
      dz /= d;

      // left far behind by a fast player: come back in ahead of them instead of trailing forever
      if (d > 62 && !e.elite && !e.tag) {
        const sp = g.director.spawnPoint();
        e.x = sp.x;
        e.z = sp.z;
        e.y = world.surfaceAt(e.x, e.z) + (t.fly ? 2 : 0);
        continue;
      }

      // stragglers hurry: far enemies move up to 1.7x so a running player cannot simply jog away
      // from the whole horde, while anything close stays slow enough to dodge
      const sp = e.speed * (e.slowT > 0 ? e.slowMul : 1) * (1 + clamp((d - 11) / 20, 0, 1) * 0.7);
      let mvx = stunned ? 0 : dx * sp;
      let mvz = stunned ? 0 : dz * sp;

      if (t.ranged && !stunned) {
        // hold a ring around the player and shoot
        if (d < 9) {
          mvx = -dx * sp * 0.7;
          mvz = -dz * sp * 0.7;
        } else if (d < 19) {
          mvx = -dz * sp * 0.5;
          mvz = dx * sp * 0.5;
        }
        e.shootCd -= dt;
        if (e.shootCd <= 0 && d < 26) {
          e.shootCd = 2.6 + Math.random();
          const lead = clamp(d / 14, 0, 1.2) * 0.6;
          const tx = tg.x + tv.x * lead - e.x;
          const ty = tg.y + 1 - (e.y + e.h * 0.8);
          const tz = tg.z + tv.z * lead - e.z;
          const td = Math.hypot(tx, ty, tz) || 1;
          g.proj.spawn({ kind: 'orb', hostile: true, x: e.x, y: e.y + e.h * 0.8, z: e.z, vx: (tx / td) * 14, vy: (ty / td) * 14, vz: (tz / td) * 14, r: 0.5, damage: e.dmg * 1.3, life: 3.5, scale: 0.9 });
        }
      }

      if (t.charger && !stunned) {
        const slow = e.slowT > 0 ? e.slowMul : 1;
        e.ct -= dt;
        if (e.cs === 0) {
          // stalk at lance length instead of walking into melee: the charge is its attack
          const side = e.id & 1 ? 1 : -1;
          if (d < 8) {
            mvx = (-dx * 0.6 - dz * side * 0.5) * sp;
            mvz = (-dz * 0.6 + dx * side * 0.5) * sp;
          } else if (d < 13) {
            mvx = -dz * side * sp * 0.6;
            mvz = dx * side * sp * 0.6;
          }
          if (e.ct <= 0 && d > 4.5 && d < 26 && Math.abs(tg.y - e.y) < 7) {
            e.cs = 1;
            e.ct = CHARGE_WINDUP;
            e.cx = dx;
            e.cz = dz;
          }
        } else if (e.cs === 1) {
          mvx = mvz = 0;
          // track where the player is heading, then commit for the last moment so a late dodge works
          if (e.ct > 0.28) {
            const lead = clamp(d / CHARGE_SPEED, 0.05, 0.8);
            const ax = tg.x + tv.x * lead - e.x;
            const az = tg.z + tv.z * lead - e.z;
            const al = Math.hypot(ax, az) || 1;
            e.cx = ax / al;
            e.cz = az / al;
          }
          if (Math.sin(e.ct * 40) > 0) e.flash = 0.03;
          if (e.ct <= 0) {
            e.cs = 2;
            e.ct = CHARGE_TIME;
            g.audio.play('dash', 0.5, 0.8);
          }
        } else if (e.cs === 2) {
          mvx = e.cx * CHARGE_SPEED * slow;
          mvz = e.cz * CHARGE_SPEED * slow;
          if (Math.random() < dt * 40) g.fx.puff(e.x, e.y + 0.3, e.z, 0xc9b79a, 0, 1.2, 0, 0.4);
          if (e.ct <= 0) {
            e.cs = 3;
            e.ct = 1.2;
          }
        } else {
          mvx *= 0.2;
          mvz *= 0.2;
          if (e.ct <= 0) {
            e.cs = 0;
            e.ct = 2.5 + Math.random() * 2.5;
          }
        }
      }

      if (t.bomb && !stunned) {
        if (e.fuse < 0 && d < 2.6 && Math.abs(tg.y - e.y) < 3) e.fuse = 0.55;
        if (e.fuse >= 0) {
          e.fuse -= dt;
          e.flash = 0.05;
          mvx *= 0.3;
          mvz *= 0.3;
          if (e.fuse <= 0) {
            this.detonate(e);
            continue;
          }
        }
      }

      // cheap crowd separation: only against others in the same hash cell
      const cell = hash.map.get(hash.key(Math.floor(e.x / hash.cell), Math.floor(e.z / hash.cell)));
      if (cell && cell.length > 1) {
        let n = 0;
        for (let j = 0; j < cell.length && n < 5; j++) {
          const o = cell[j];
          if (o === e) continue;
          const ox = e.x - o.x;
          const oz = e.z - o.z;
          const od = ox * ox + oz * oz;
          const rr = e.r + o.r;
          if (od < rr * rr && od > 1e-5) {
            const k = ((rr - Math.sqrt(od)) / Math.sqrt(od)) * 2.2;
            mvx += ox * k;
            mvz += oz * k;
            n++;
          }
        }
      }

      e.x += (mvx + e.kx) * dt;
      e.z += (mvz + e.kz) * dt;
      e.kx *= knockDecay;
      e.kz *= knockDecay;
      world.confine(e, null, 1);
      e.yaw = e.cs === 1 || e.cs === 2 ? Math.atan2(e.cx, e.cz) : Math.atan2(dx, dz);

      if (t.fly) {
        const floor = (t.phase ? world.heightAt(e.x, e.z) : world.surfaceAt(e.x, e.z)) + 1.1;
        const want = Math.max(floor, underfoot && !onDecoy ? tg.y - e.h - STILTS.UNDER : tg.y + 0.6);
        e.y += clamp(want - e.y, -7 * dt, 7 * dt);
        if (e.y < floor) e.y = floor;
      } else {
        // structures: walk around them, or climb them when blocked (so a tower is not a safe spot)
        if (world.collideXZ(e, e.r, e.y, e.y + e.h, 0.7, _hit)) e.climbT = 0.25;
        const sup = world.supportAt(e.x, e.z, e.r, e.y, 0.7);
        if (e.climbT > 0) {
          e.climbT -= dt;
          e.y += 6 * dt;
          e.vy = 0;
          if (e.y < sup) e.y = sup;
        } else {
          e.vy -= 26 * dt;
          e.y += e.vy * dt;
          if (e.y <= sup) {
            e.y = sup;
            e.vy = 0;
            e.tossed = false; // down again after Coil's trampoline threw it
          }
        }
      }

      if (stunned) continue;
      if (onDecoy) this.touchDecoy(e, d, dec);
      else this.touch(e, d);
    }
    this.count = this.list.length - this.remotes.size; // the director counts this game's own horde
  }

  /** Touch damage. `d` is the enemy's distance from the hero on the ground plane. */
  touch(e, d) {
    const g = this.g;
    const pl = g.pc.pos;
    if (e.atkCd > 0 || e.type.bomb || d >= e.r + MELEE.REACH || pl.y >= e.y + e.h + 0.3 || pl.y + g.pc.height <= e.y - 0.2) return;
    // Coil's feet over its top: she is coming down on it (a stomp, stomp.js) or already bouncing
    // off it, and that is never a blow to her
    if (g.stats.stomp > 0 && pl.y >= e.y + e.h) return;
    e.atkCd = 1.0;
    if (e.cs === 2) {
      // run down by a charge: it hits harder, throws you, and ends the charge
      g.hurtPlayer(e.dmg * 1.8, e);
      g.pc.vel.x += e.cx * 9;
      g.pc.vel.z += e.cz * 9;
      g.pc.vel.y = Math.max(g.pc.vel.y, 5);
      g.pc.onGround = false;
      e.cs = 3;
      e.ct = 1.2;
    } else g.hurtPlayer(e.dmg, e);
  }

  /** Touch damage to Hush's dummy (natter.js) at `n`, from an enemy `d` metres from him on the ground plane. */
  touchDecoy(e, d, n) {
    if (e.atkCd > 0 || e.type.bomb || d >= e.r + MELEE.REACH + NATTER.R * 0.5 || n.y - NATTER.R >= e.y + e.h + 0.3 || n.y + NATTER.R <= e.y - 0.2) return;
    e.atkCd = 1.0;
    const charged = e.cs === 2; // run down by a charge: it hits harder, and ends the charge
    if (charged) {
      e.cs = 3;
      e.ct = 1.2;
    }
    hurtNatter(this.g, charged ? e.dmg * 1.8 : e.dmg);
  }

  // ---------------------------------------------------------------- co-op: the partner's enemies
  //
  // Each game moves the enemies that hunt its own hero and tells the other where they are, ten
  // times a second. The other game shows them as "remotes": in the list like any enemy, so weapons
  // find and hit them, but placed by those reports instead of by update(). Damage done to a remote
  // is sent back to the game that owns it (Game.hitEnemy, coop.js).

  /**
   * This game's own enemies within COOP.SEE of the partner at (px, pz), nearest first, as rows:
   *   e: [id, x, y, z, yaw, hp, flags] (+ [cx, cz, ct] while a lancer shows its lane)
   *   s: [id, type, scale, maxHp, dmg, xp, elite, affix] for the ones the last snapshot did not carry
   *   b: the boss, if this game runs it
   * flags: bits 0-1 the charger state, 4 slowed, 8 a bloat's fuse is lit.
   */
  snapshot(px, pz) {
    const n = ++this.snapN;
    const near = this._near || (this._near = []);
    near.length = 0;
    const R2 = COOP.SEE * COOP.SEE;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (!e.alive || e.remote || e.boss) continue;
      const d = (e.x - px) * (e.x - px) + (e.z - pz) * (e.z - pz);
      if (d > R2) continue;
      e.pd = d;
      near.push(e);
    }
    if (near.length > COOP.SHOWN) {
      near.sort((a, b) => a.pd - b.pd);
      near.length = COOP.SHOWN;
    }
    const rows = [];
    const fresh = [];
    for (const e of near) {
      if (e.told !== n - 1) fresh.push([e.id, TYPE_IDS.indexOf(e.type.id), r2(e.scale), Math.ceil(e.maxHp), r1(e.dmg), e.xp, e.elite ? 1 : 0, e.affix ? AFFIX_IDS.indexOf(e.affix) + 1 : 0]);
      e.told = n;
      // health is rounded up, so the other game never thinks an enemy weaker than it is
      const row = [e.id, r1(e.x), r1(e.y), r1(e.z), r2(e.yaw), Math.ceil(e.hp), e.cs | (e.slowT > 0 ? 4 : 0) | (e.fuse >= 0 ? 8 : 0)];
      if (e.cs === 1) row.push(r2(e.cx), r2(e.cz), r2(e.ct));
      rows.push(row);
    }
    const b = this.boss;
    const boss = b && b.alive && !b.remote ? [b.id, r1(b.x), r1(b.y), r1(b.z), r2(b.yaw), Math.ceil(b.hp), BOSS_STATES.indexOf(b.state), b.sub || 0, r2(b.st), b.tier, Math.ceil(b.maxHp), r1(b.dmg)] : null;
    // a leap crosses the stage in 1.25 s, too fast to follow from positions: send the jump itself
    if (boss && b.state === 'leap') boss.push(r1(b.sx), r1(b.sz), r1(b.lx), r1(b.lz), r2(b.lt));
    return { n, e: rows, s: fresh, b: boss };
  }

  /**
   * Show what the partner's game sent: make remotes for enemies new to this game, move the known
   * ones, pay out for the ones it says died (`d`), and drop without a word those it has stopped
   * listing (they are out of range now).
   */
  applySnapshot(m) {
    const g = this.g;
    const n = num(m.n);
    // Halo World: the partner's game counts its own laps, so each x is taken to the copy nearest this hero
    const w = g.world && g.world.ring ? g.world : null;
    const X = w ? (v) => w.near(num(v), g.pc.pos.x) : num;
    const fresh = new Map();
    for (const s of Array.isArray(m.s) ? m.s : []) if (Array.isArray(s)) fresh.set(s[0], s);
    for (const row of Array.isArray(m.e) ? m.e : []) {
      if (!Array.isArray(row)) continue;
      const x = X(row[1]);
      let e = this.remotes.get(row[0]);
      if (!e) {
        const s = fresh.get(row[0]);
        e = s ? this.addRemote(s, row, x) : null;
        if (!e) continue;
      }
      this.aimRemote(e, x, num(row[2]), num(row[3]));
      e.yaw = num(row[4]);
      const hp = num(row[5]);
      if (hp < e.hp) {
        // health only ever goes down, so a report that lags behind this game's own hits is ignored
        e.hp = hp;
        e.flash = 0.09;
      }
      const f = row[6] | 0;
      e.cs = f & 3;
      if (f & 4 && e.slowT < 0.25) {
        e.slowSeen += 0.25 - e.slowT;
        e.slowT = 0.25;
      }
      e.fuse = f & 8 ? 0.3 : -1;
      if (e.cs === 1) {
        e.cx = num(row[7]);
        e.cz = num(row[8]);
        e.ct = num(row[9]);
      } else if (e.cs === 2) {
        e.cx = Math.sin(e.yaw);
        e.cz = Math.cos(e.yaw);
      }
      e.seen = n;
    }
    for (const id of Array.isArray(m.d) ? m.d : []) {
      const e = this.remotes.get(id);
      if (e && e.alive && !e.boss) g.remoteDied(e);
    }
    for (const [rid, e] of this.remotes) {
      if (e.boss || e.seen === n) continue;
      e.alive = false;
      this.remotes.delete(rid);
    }

    const b = Array.isArray(m.b) ? m.b : null;
    let boss = this.boss && this.boss.remote ? this.boss : null;
    if (b && !this.boss) {
      boss = this.spawnBoss(X(b[1]), num(b[3]), clamp(b[9] | 0, 0, BOSSES.length - 1));
      boss.remote = true;
      boss.rid = b[0];
      boss.maxHp = boss.hp = Math.max(1, num(b[10]));
      boss.dmg = num(b[11]);
      boss.y = num(b[2]);
      this.startRemote(boss);
      this.remotes.set(boss.rid, boss);
      g.bossArrived(boss);
    }
    if (b && boss && boss.rid === b[0]) {
      const flew = boss.state === 'leap';
      this.aimRemote(boss, X(b[1]), num(b[2]), num(b[3]));
      boss.yaw = num(b[4]);
      const hp = Math.max(1, num(b[5]));
      if (hp < boss.hp) {
        boss.hp = hp;
        boss.flash = 0.09;
      }
      boss.state = BOSS_STATES[b[6]] || 'chase';
      boss.sub = b[7] | 0;
      boss.st = num(b[8]);
      boss.leaping = boss.state === 'leap' && b.length >= 17;
      if (boss.leaping) {
        boss.sx = X(b[12]);
        boss.sz = num(b[13]);
        boss.lx = X(b[14]);
        boss.lz = num(b[15]);
        boss.lt = Math.max(0, num(b[16]));
      }
      // it lands dead still: running it on at the speed of the jump would throw it past the landing
      if (flew || boss.state === 'leap') boss.tvx = boss.tvy = boss.tvz = 0;
      boss.cx = Math.sin(boss.yaw);
      boss.cz = Math.cos(boss.yaw);
    } else if (!b && boss) {
      // their game no longer has it and did not say it was killed (that word comes by itself)
      boss.alive = false;
      this.remotes.delete(boss.rid);
      this.removeBoss();
    }
  }

  /** `x` is the row's x as this game places it (on a ring, on the lap nearest this hero). */
  addRemote(s, row, x = num(row[1])) {
    const type = TYPE_IDS[s[1]];
    if (!type) return null;
    const e = this.spawn(type, x, num(row[3]), { elite: !!s[6], affix: AFFIX_IDS[s[7] - 1] || false });
    e.y = num(row[2]);
    e.scale = clamp(num(s[2]) || 1, 0.2, 6);
    e.r = e.type.r * e.scale;
    e.h = e.type.h * e.scale;
    e.maxHp = e.hp = Math.max(1, num(s[3]));
    e.dmg = Math.max(0, num(s[4]));
    e.xp = Math.max(0, num(s[5]));
    e.remote = true;
    e.rid = s[0];
    e.atkCd = 0.6;
    this.startRemote(e);
    this.remotes.set(e.rid, e);
    return e;
  }

  startRemote(e) {
    e.tx = e.x;
    e.ty = e.y;
    e.tz = e.z;
    e.tvx = e.tvy = e.tvz = 0;
    e.age = 0;
    e.seen = 0;
    e.slowSeen = 0;
  }

  /** A new reported position: where to ease to, and how fast it is moving, to run it on between reports. */
  aimRemote(e, x, y, z) {
    if (Math.hypot(x - e.tx, z - e.tz) > 15) {
      // put back in ahead of its player, or a boss's leap landing: no gliding across the map
      e.x = x;
      e.y = y;
      e.z = z;
      e.tvx = e.tvy = e.tvz = 0;
    } else {
      const k = 1 / Math.max(e.age, 0.05);
      e.tvx = clamp((x - e.tx) * k, -120, 120);
      e.tvy = clamp((y - e.ty) * k, -120, 120);
      e.tvz = clamp((z - e.tz) * k, -120, 120);
    }
    e.tx = x;
    e.ty = y;
    e.tz = z;
    e.age = 0;
  }

  easeRemote(e, dt) {
    e.age += dt;
    const lead = Math.min(e.age, 0.25);
    const k = 1 - Math.exp(-24 * dt);
    e.x += (e.tx + e.tvx * lead - e.x) * k;
    e.y += (e.ty + e.tvy * lead - e.y) * k;
    e.z += (e.tz + e.tvz * lead - e.z) * k;
  }

  /** A partner's enemy, between reports. It hunts the partner, but it is solid: walking into it still costs. */
  updateRemote(e, dt) {
    const g = this.g;
    const pl = g.pc.pos;
    if (e.age > 2.5) {
      // their game has gone quiet about it
      e.alive = false;
      this.remotes.delete(e.rid);
      return;
    }
    // a weapon here slowed it since the last frame: its own game has to hear, or it walks on at full speed
    if (e.slowT > e.slowSeen + 0.02) g.versus.coop.slowed(e);
    e.phase += dt * (3 + e.speed);
    e.flash -= dt;
    e.atkCd -= dt;
    if (e.slowT > 0) e.slowT -= dt;
    e.slowSeen = e.slowT;
    if (e.affix === 'warded') e.wardT = e.hp > e.maxHp * 0.5 ? 1 : 0;
    if (e.cs === 1) {
      e.ct -= dt;
      if (Math.sin(e.ct * 40) > 0) e.flash = 0.03;
    }
    if (e.fuse >= 0) e.flash = 0.05;
    this.easeRemote(e, dt);
    this.touch(e, Math.hypot(pl.x - e.x, pl.z - e.z));
  }

  updateRemoteBoss(e, dt) {
    e.flash -= dt;
    e.atkCd -= dt;
    e.st -= dt;
    e.phase += dt * 4;
    if (e.slowT > 0) e.slowT -= dt;
    if (e.state === 'leap' && e.leaping) {
      // the same arc its own game is flying, from the same numbers
      e.age += dt;
      e.lt += dt;
      const k = clamp(e.lt / 1.25, 0, 1);
      e.x = e.sx + (e.lx - e.sx) * k;
      e.z = e.sz + (e.lz - e.sz) * k;
      e.jumpY = Math.sin(k * Math.PI) * 16;
      e.y = this.g.world.heightAt(e.x, e.z) + e.jumpY;
    } else {
      e.jumpY = 0;
      this.easeRemote(e, dt);
    }
    this.bossTouch(e);
  }

  /**
   * Co-op has ended with the partner gone: their enemies go with them. A boss their game was
   * running stays, and is this game's to run from here.
   */
  dropRemotes() {
    for (const e of this.remotes.values()) {
      if (e.boss) {
        e.remote = false;
        e.rid = 0;
        e.state = 'chase';
        e.sub = 0;
        e.st = 0;
        e.jumpY = 0;
        e.nextAtk = 2;
      } else e.alive = false;
    }
    this.remotes.clear();
  }

  /**
   * A bloat goes off. The hero takes `share` of the blast if she is in it (Coil stomping one off
   * takes part of it), and `w` (a weapon-shaped record) is credited with what it does to the rest
   * of the horde and with the bloat itself.
   */
  detonate(e, share = 1, w = null) {
    const g = this.g;
    const pl = g.pc.pos;
    const R = 3.4 * e.scale;
    g.fx.ring(e.x, e.y + 0.2, e.z, 0.5, R, 0.35, 0xffb03a, 'zthick');
    g.fx.burst(e.x, e.y + 0.8, e.z, 0xffc04a, 24, 9, 0.5);
    g.audio.play('boom', 0.7);
    if (Math.hypot(pl.x - e.x, pl.z - e.z) < R && Math.abs(pl.y - e.y) < R) g.hurtPlayer(e.dmg * share, null);
    // Hush's dummy may be standing in it too (natter.js)
    const n = g.decoy;
    if (n && Math.hypot(n.x - e.x, n.z - e.z) < R && Math.abs(n.y - e.y) < R) hurtNatter(g, e.dmg);
    if (g.coop) g.versus.coop.hazard('b', { x: e.x, y: e.y, z: e.z, r: R, damage: e.dmg }); // the partner may be standing in it
    // friendly fire: the blast hurts its neighbours too
    this.forRadius(e.x, e.z, R, (o, d) => {
      if (o === e) return;
      const k = d > 0.01 ? 1 / d : 0;
      g.hitEnemy(o, e.dmg * 1.5, w, (o.x - e.x) * k, (o.z - e.z) * k, 5);
    });
    g.killEnemy(e, w);
  }

  // ---------------------------------------------------------------- render

  render(dt) {
    const counts = {};
    for (const id in this.meshes) counts[id] = 0;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (!e.alive || e.boss) continue;
      const t = e.type;
      const mesh = this.meshes[t.id];
      const n = counts[t.id];
      if (n >= t.cap) continue;
      counts[t.id] = n + 1;
      const s = e.scale;
      const hopY = t.hop ? Math.abs(Math.sin(e.phase * 0.5)) * 0.06 * t.hop : t.fly ? Math.sin(e.phase * 0.4) * 0.2 : 0;
      const squash = t.hop ? 1 + Math.sin(e.phase) * 0.06 : 1;
      const c = Math.cos(e.yaw);
      const sn = Math.sin(e.yaw);
      const a = mesh.instanceMatrix.array;
      const o = n * 16;
      a[o] = c * s;
      a[o + 1] = 0;
      a[o + 2] = -sn * s;
      a[o + 3] = 0;
      a[o + 4] = 0;
      a[o + 5] = s * squash;
      a[o + 6] = 0;
      a[o + 7] = 0;
      a[o + 8] = sn * s;
      a[o + 9] = 0;
      a[o + 10] = c * s;
      a[o + 11] = 0;
      a[o + 12] = e.x;
      a[o + 13] = e.y + hopY;
      a[o + 14] = e.z;
      a[o + 15] = 1;
      const ca = mesh.instanceColor.array;
      const k = n * 3;
      const st = mesh.geometry.attributes.aState.array;
      st[k] = e.phase;
      st[k + 1] = e.flash > 0 ? 1 : 0;
      st[k + 2] = e.elite ? 1 : 0;
      if (e.slowT > 0) {
        ca[k] = 0.55;
        ca[k + 1] = 0.8;
        ca[k + 2] = 1.5;
      } else if (e.affix) {
        const tint = AFFIXES[e.affix].tint;
        ca[k] = tint[0];
        ca[k + 1] = tint[1];
        ca[k + 2] = tint[2];
      } else if (e.elite) {
        ca[k] = 1.12;
        ca[k + 1] = 0.98;
        ca[k + 2] = 0.72;
      } else {
        ca[k] = ca[k + 1] = ca[k + 2] = 1;
      }
    }
    for (const id in this.meshes) {
      const m = this.meshes[id];
      m.count = counts[id];
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
      m.geometry.attributes.aState.needsUpdate = true;
    }
    if (this.bossRig) this.renderBoss(dt);
  }

  // ---------------------------------------------------------------- bosses

  spawnBoss(x, z, tier) {
    const g = this.g;
    const def = BOSSES[tier % BOSSES.length];
    const sc = g.director.scale();
    const e = this.spawn('brute', x, z, { scale: 1 });
    e.boss = true;
    e.cs = 0;
    e.def = def;
    e.tier = tier;
    e.r = 2.4;
    e.h = 6.2;
    e.mass = 60;
    const th = threatOf(g);
    e.maxHp = e.hp = def.hp * (1 + g.stageTime / 600) * (1 + g.stats.curse) * (1 + g.loop * 2.5) * (g.coop ? COOP.BOSS_HP : 1) * th.hp;
    e.dmg = def.dmg * sc.dmg;
    e.speed = def.speed * th.speed;
    e.xp = 120;
    e.state = 'intro';
    e.st = 1.2;
    e.nextAtk = 2.5;
    e.addT = 10;
    e.cx = 0;
    e.cz = 0;
    e.atkIndex = 0;
    this.boss = e;
    if (this.scene) {
      this.bossRig = makeBossRig(def);
      this.scene.add(this.bossRig.group);
    }
    return e;
  }

  updateBoss(e, dt) {
    const g = this.g;
    const world = g.world;
    // who it is after: this game's hero, or in co-op each player in turn (Game.aimAt)
    const aim = g.aimAt ? g.aimAt(e) : g.pc;
    const pl = aim.pos;
    const pv = aim.vel;
    const def = e.def;
    e.flash -= dt;
    e.atkCd -= dt;
    e.st -= dt;
    if (e.slowT > 0) e.slowT -= dt;
    e.phase += dt * 4;
    let dx = pl.x - e.x;
    let dz = pl.z - e.z;
    const d = Math.hypot(dx, dz) || 0.001;
    dx /= d;
    dz /= d;
    const enr = e.hp < e.maxHp * 0.4 ? 1.35 : 1;
    const gy = world.heightAt(e.x, e.z);
    e.kx = e.kz = 0;

    switch (e.state) {
      case 'intro':
        if (e.st <= 0) e.state = 'chase';
        break;
      case 'chase': {
        e.yaw = Math.atan2(dx, dz);
        if (d > 3.5) {
          e.x += dx * e.speed * enr * dt;
          e.z += dz * e.speed * enr * dt;
        }
        e.nextAtk -= dt;
        e.addT -= dt;
        if (e.addT <= 0) {
          e.addT = 14;
          for (let i = 0; i < 5 + e.tier * 2; i++) {
            const a = Math.random() * TAU;
            this.spawn(Math.random() < 0.5 ? 'grub' : 'skitter', e.x + Math.cos(a) * 5, e.z + Math.sin(a) * 5);
          }
        }
        if (e.nextAtk <= 0) {
          // far away players get jumped on; otherwise cycle through this boss's attack list
          let atk = def.attacks[e.atkIndex++ % def.attacks.length];
          if (d > 42) atk = 'leap';
          else if (atk === 'slam' && d > 30) atk = 'barrage';
          e.state = atk;
          e.sub = 0;
          e.st = atk === 'slam' ? 0.75 : atk === 'charge' ? 0.85 : atk === 'leap' ? 1.25 : 0.4;
          if (atk === 'charge') {
            e.cx = dx;
            e.cz = dz;
          }
          if (atk === 'leap') {
            // land where the player is heading
            e.lx = clamp(pl.x + pv.x * 0.7, -170, 170);
            e.lz = clamp(pl.z + pv.z * 0.7, -170, 170);
            e.sx = e.x;
            e.sz = e.z;
            e.lt = 0;
            g.zones.spawn({ type: 'telegraph', x: e.lx, y: world.heightAt(e.lx, e.lz), z: e.lz, r: 7, life: 1.25, damage: e.dmg * 1.4 });
          }
          if (atk === 'meteor') {
            const n = 5 + e.tier * 2;
            for (let i = 0; i < n; i++) {
              const lead = (i / n) * 1.6;
              const mx = pl.x + pv.x * lead + (Math.random() - 0.5) * 9;
              const mz = pl.z + pv.z * lead + (Math.random() - 0.5) * 9;
              g.zones.spawn({ type: 'telegraph', x: mx, y: world.heightAt(mx, mz), z: mz, r: 3.6, life: 1.0 + i * 0.14, damage: e.dmg });
            }
          }
          g.audio.play('roar', 0.6);
        }
        break;
      }
      case 'slam':
        if (e.st <= 0) {
          const rings = 1 + Math.min(2, e.tier) + (enr > 1 ? 1 : 0);
          if (e.sub < rings) {
            g.zones.spawn({ type: 'shock', x: e.x, y: gy, z: e.z, r: 2, speed: 17, maxR: 46, life: 9, damage: e.dmg });
            g.fx.burst(e.x, gy + 0.5, e.z, 0xffa04a, 30, 12, 0.6);
            g.camShake(0.5);
            g.audio.play('slam', 0.9);
            e.sub++;
            e.st = 0.55;
          } else {
            e.state = 'chase';
            e.nextAtk = 2.6 / enr;
          }
        }
        break;
      case 'barrage':
        if (e.st <= 0) {
          if (e.sub < 3 + e.tier) {
            const n = 7 + e.tier * 2;
            const base = Math.atan2(dz, dx);
            const radial = e.sub % 2 === 1;
            for (let i = 0; i < n; i++) {
              const a = radial ? (i / n) * TAU + e.sub : base + (i - (n - 1) / 2) * 0.16;
              const lift = clamp((pl.y + 1 - (gy + 3.5)) / Math.max(6, d), -0.5, 0.8);
              g.proj.spawn({ kind: 'orb', hostile: true, x: e.x, y: gy + 3.5, z: e.z, vx: Math.cos(a) * 15, vy: lift * 15, vz: Math.sin(a) * 15, r: 0.6, damage: e.dmg * 0.6, life: 4, scale: 1.2 });
            }
            g.audio.play('shot', 0.5);
            e.sub++;
            e.st = 0.5;
          } else {
            e.state = 'chase';
            e.nextAtk = 2.2 / enr;
          }
        }
        break;
      case 'charge':
        if (e.st <= 0) {
          if (e.sub === 0) {
            e.sub = 1;
            e.st = 0.95;
            g.audio.play('dash', 0.8);
          } else {
            e.state = 'chase';
            e.nextAtk = 2.4 / enr;
          }
        } else if (e.sub === 1) {
          e.x += e.cx * 31 * dt;
          e.z += e.cz * 31 * dt;
          e.yaw = Math.atan2(e.cx, e.cz);
          if (Math.random() < 0.5) g.fx.puff(e.x, gy + 0.3, e.z, 0xc9b79a, 0, 2, 0, 0.5);
        } else {
          e.yaw = Math.atan2(e.cx, e.cz);
        }
        break;
      case 'leap': {
        e.lt += dt;
        const k = clamp(e.lt / 1.25, 0, 1);
        e.x = e.sx + (e.lx - e.sx) * k;
        e.z = e.sz + (e.lz - e.sz) * k;
        e.jumpY = Math.sin(k * Math.PI) * 16;
        if (k >= 1) {
          e.jumpY = 0;
          g.camShake(0.7);
          g.audio.play('slam', 1);
          g.zones.spawn({ type: 'shock', x: e.x, y: world.heightAt(e.x, e.z), z: e.z, r: 5, speed: 17, maxR: 34, life: 9, damage: e.dmg });
          e.state = 'chase';
          e.nextAtk = 1.8 / enr;
        }
        break;
      }
      case 'meteor':
        if (e.st <= 0) {
          e.state = 'chase';
          e.nextAtk = 2.8 / enr;
        }
        break;
    }
    world.confine(e, null, 6);
    e.y = world.heightAt(e.x, e.z) + (e.jumpY || 0);
    this.bossTouch(e);
  }

  /** The boss against this game's own hero, whoever it is after: run down by its charge, or walked into. */
  bossTouch(e) {
    const g = this.g;
    const pl = g.pc.pos;
    if (e.atkCd > 0 || pl.y >= e.y + e.h) return;
    const d = Math.hypot(pl.x - e.x, pl.z - e.z);
    if (e.state === 'charge' && e.sub === 1 && e.st > 0) {
      if (d >= e.r + 1.2) return;
      e.atkCd = 0.8;
      g.hurtPlayer(e.dmg * 1.5, e);
      g.pc.vel.x += e.cx * 14;
      g.pc.vel.z += e.cz * 14;
      g.pc.vel.y = Math.max(g.pc.vel.y, 7);
      g.pc.onGround = false;
    } else if (e.state !== 'leap' && d < e.r + 0.7 && pl.y + 1.8 > e.y) {
      e.atkCd = 0.9;
      g.hurtPlayer(e.dmg, e);
    }
  }

  renderBoss(dt) {
    const e = this.boss;
    const rig = this.bossRig;
    if (!e || !e.alive) return;
    const grp = rig.group;
    grp.position.set(e.x, e.y, e.z);
    grp.rotation.y = e.yaw;
    const walk = e.state === 'chase' ? Math.sin(e.phase) : 0;
    rig.legL.rotation.x = walk * 0.5;
    rig.legR.rotation.x = -walk * 0.5;
    let armL = -walk * 0.4;
    let armR = walk * 0.4;
    let lean = 0;
    if (e.state === 'slam') {
      const up = e.st > 0.25 ? -2.6 : 0.4;
      armL = armR = up;
    } else if (e.state === 'barrage') {
      armL = armR = -1.4;
    } else if (e.state === 'charge') {
      lean = e.sub === 1 ? 0.5 : -0.25;
      armL = armR = 0.9;
    } else if (e.state === 'leap') {
      armL = armR = -2.4;
    } else if (e.state === 'meteor') {
      armL = -2.8;
    }
    const k = 1 - Math.exp(-14 * dt);
    rig.armL.rotation.x += (armL - rig.armL.rotation.x) * k;
    rig.armR.rotation.x += (armR - rig.armR.rotation.x) * k;
    rig.torso.rotation.x += (lean - rig.torso.rotation.x) * k;
    rig.torso.position.y = 3.3 + Math.abs(walk) * 0.12;
    const fl = e.flash > 0 ? 1.2 : 0;
    rig.mat.emissive.setRGB(fl, fl, fl);
    rig.core.scale.setScalar(1 + Math.sin(e.phase * 0.7) * 0.12 + (e.hp < e.maxHp * 0.4 ? 0.25 : 0));
  }
}

// ------------------------------------------------------------------ boss definitions

export const BOSSES = [
  { id: 'mossback', name: 'Mossback Colossus', hp: 3400, dmg: 22, speed: 5.6, attacks: ['slam', 'barrage', 'charge'], stone: 0x7c8a78, trim: 0x4f8f3a, core: 0x9dff6a },
  { id: 'dunewarden', name: 'Dune Warden', hp: 9000, dmg: 30, speed: 6.4, attacks: ['slam', 'meteor', 'charge', 'barrage'], stone: 0xc9a877, trim: 0xe0b23a, core: 0x4ae0ff },
  { id: 'cinder', name: 'Cinder Regent', hp: 20000, dmg: 40, speed: 7.2, attacks: ['meteor', 'slam', 'charge', 'barrage', 'leap'], stone: 0x3a3238, trim: 0xff5a2a, core: 0xffc04a },
];

/** `film`: solid right up to the lens, for the hero films (cine/actor.js), where in play it thins out near it. */
export function makeBossRig(def, film = false) {
  const thin = film ? '' : SEE_THROUGH(1.5, 5);
  const key = film ? 'bossfilm' : 'boss';
  const mat = lit({ key, ...hooks(GLOW_ATTR, { albedo: thin, post: RIM(0.5, 2.4) }) });
  const line = ink({ key, width: 1.5, albedo: thin });
  const stone = def.stone;
  const dark = new THREE.Color(stone).multiplyScalar(0.62).getHex();
  const lite = new THREE.Color(stone).multiplyScalar(1.3).getHex();
  const core = def.core;
  const trim = def.trim;
  // every boss is a colossus of weathered rock: lumps, not blocks
  const rock = (seed, amp = 0.07) => ({ bump: [amp, 2.1, seed] });
  const mk = (parts, o) => {
    const m = new THREE.Mesh(sculpt(parts, o), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return outline(m, line);
  };
  // what makes each boss its own: growth, gilding or fire
  const extra = { torso: [], arm: [], leg: [] };
  if (def.id === 'mossback') {
    const moss = (x, y, z, rx, ry, rz, seed) => ell(seed % 2 ? 0x4f8f3a : 0x6fae44, x, y, z, rx, ry, rz, { kc: 0.05, bump: [0.09, 3.4, seed], top: 0x8ec84e });
    extra.torso.push(
      moss(1.9, 2.2, -0.1, 1.0, 0.45, 1.0, 1),
      moss(-2.0, 2.15, 0, 0.95, 0.42, 0.95, 2),
      moss(0, 3.02, 0.1, 0.72, 0.3, 0.7, 3),
      moss(0.3, 1.9, -1.05, 1.5, 0.9, 0.4, 4),
      moss(-0.9, 0.2, 1.0, 0.5, 0.4, 0.3, 5),
      // a tree has taken root on one shoulder
      ...tube(0x5a4030, [[1.9, 2.3, -0.3], [2.05, 3.0, -0.4], [1.95, 3.7, -0.35]], [0.26, 0.2, 0.14]),
      ell(0x3f8f3a, 1.95, 4.2, -0.35, 0.95, 0.75, 0.95, { top: 0x7fb83c, bump: [0.12, 3.0, 7], kc: 0.05 }),
      ell(0x57a83a, 1.4, 3.95, -0.1, 0.55, 0.45, 0.55, { top: 0x8ec84e, bump: [0.1, 3.0, 8] }),
    );
    extra.arm.push(moss(0.1, -0.05, -0.1, 0.8, 0.4, 0.8, 9), moss(0, -2.55, -0.3, 0.6, 0.35, 0.5, 10));
    extra.leg.push(moss(0, -0.9, -0.5, 0.5, 0.5, 0.3, 11));
  } else if (def.id === 'dunewarden') {
    // a crowned sentinel: gilt spires on the brow and shoulders, bands of light across the chest
    for (let i = -2; i <= 2; i++) {
      const h = i === 0 ? 1.5 : 1.0 - Math.abs(i) * 0.15;
      extra.torso.push(cap(trim, i * 0.3, 2.85, 0.35 - Math.abs(i) * 0.12, i * 0.4, 2.9 + h, 0.3 - Math.abs(i) * 0.14, 0.2, 0.04, { top: 0xfff0a8, k: 0.06, kc: 0.03 }));
    }
    extra.torso.push(
      torus(trim, 0, 2.9, 0.25, 0.72, 0.14, { kc: 0.03 }),
      ell(core, 0, 3.05, 0.92, 0.16, 0.22, 0.12, { glow: 2.4, detail: true }),
      ...both((s) => [
        rbox(trim, s * 2.05, 2.75, 0, 0.3, 0.8, 0.3, { round: 0.14, rot: [0, 0.785, 0], kc: 0.03, taper: [0.5, 0.5] }),
        torus(trim, s * 2.05, 2.15, 0, 0.5, 0.13, { kc: 0.03 }),
      ]),
      rbox(core, 0, 0.0, 0, 2.0, 0.07, 1.5, { paint: true, glow: 1.6, pad: 0.06 }),
      rbox(core, 0, -0.42, 0, 2.0, 0.05, 1.5, { paint: true, glow: 1.6, pad: 0.05 }),
    );
    extra.arm.push(torus(trim, 0, -1.55, 0, 0.56, 0.16, { kc: 0.03 }), torus(trim, 0, -2.3, 0.05, 0.66, 0.14, { kc: 0.03 }));
    extra.leg.push(torus(trim, 0, -0.75, 0, 0.66, 0.14, { kc: 0.03 }));
  } else {
    // a king of cinders: a crown of fire, and seams where the heat shows through
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const h = 0.9 + (i % 2) * 0.45;
      extra.torso.push(cap(core, Math.sin(a) * 0.5, 2.85, 0.25 + Math.cos(a) * 0.48, Math.sin(a) * 0.62, 2.9 + h, 0.25 + Math.cos(a) * 0.6, 0.2, 0.03, { glow: 2.6, top: 0xfff0a0, k: 0.08, kc: 0.04 }));
    }
    const seam = (pts, r = 0.09) => tube(trim, pts, r, { paint: true, glow: 2.2, pad: 0.05 });
    extra.torso.push(
      ...seam([[-1.3, 1.6, 0.95], [-0.7, 1.0, 1.2], [-0.95, 0.3, 1.15], [-0.4, -0.5, 0.95]]),
      ...seam([[1.2, 1.7, 0.95], [0.85, 1.2, 1.18], [1.1, 0.5, 1.1]]),
      ...seam([[0.4, -0.2, 1.0], [0.75, -0.8, 0.9]]),
      ...seam([[-0.3, 1.9, -1.1], [0.3, 1.0, -1.25], [-0.2, 0.2, -1.1]]),
      ...both((s) => cap(0x1c161a, s * 2.1, 2.1, 0, s * 2.6, 3.2, -0.1, 0.42, 0.06, { k: 0.1 })),
    );
    extra.arm.push(...seam([[0.3, -0.6, 0.45], [-0.1, -1.4, 0.5], [0.2, -2.2, 0.6]]), ...[-0.45, 0, 0.45].map((x) => cap(0x1c161a, x, -3.4, 0.55, x * 1.2, -3.95, 0.9, 0.2, 0.04, { k: 0.05 })));
    extra.leg.push(...seam([[0.2, -0.5, 0.6], [-0.15, -1.2, 0.6]]));
  }
  const group = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 3.3;
  torso.add(
    mk(
      [
        ell(stone, 0, 0.75, 0, 1.75, 1.35, 1.2, { top: lite, shade: [0.8, 1.1], ...rock(1) }),
        ell(dark, 0, -0.6, 0, 1.3, 0.8, 0.95, rock(2)),
        ...both((s) => ell(dark, s * 2.0, 1.55, 0, 0.9, 0.75, 0.95, rock(s > 0 ? 3 : 3.7))),
        ell(stone, 0, 2.4, 0.25, 0.78, 0.68, 0.75, { top: lite, ...rock(4, 0.04) }),
        rbox(dark, 0, 1.9, 0.6, 0.52, 0.22, 0.34, { round: 0.14 }),
        ell(0x0c0c10, 0, 2.5, 0.98, 0.6, 0.2, 0.3, { cut: true, k: 0.05 }),
        ell(dark, 0, 2.78, 0.72, 0.62, 0.14, 0.24),
        ell(0x0c0c10, 0, 0.5, 1.3, 0.75, 0.75, 0.6, { cut: true, k: 0.1 }),
        ...both((s) => ell(core, s * 0.3, 2.5, 0.76, 0.16, 0.1, 0.1, { glow: 3, detail: true, rot: [0, 0, -s * 0.25] })),
        ...extra.torso,
      ],
      { cell: 0.17 },
    ),
  );
  const coreMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.5, 2),
    glow({
      key: 'bosscore',
      vertexColors: false,
      color: def.core,
      power: 1.9,
      post: /* glsl */ `{
        vec3 fn_ = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
        float fr_ = 1.0 - abs(dot(fn_, normalize(cameraPosition - vWPos)));
        outgoingLight = outgoingLight * (0.55 + 0.9 * fr_) + vec3(1.0, 0.96, 0.9) * pow(1.0 - fr_, 2.5) * 0.9;
      }
`,
    }),
  );
  coreMesh.position.set(0, 0.5, 0.95);
  torso.add(coreMesh);
  const arm = (side) => {
    const a = new THREE.Group();
    a.position.set(side * 2.3, 1.4, 0);
    a.add(
      mk(
        [
          ell(dark, 0, -0.1, 0, 0.72, 0.62, 0.72, rock(5 + side)),
          cap(stone, 0, -0.3, 0, 0, -1.7, 0, 0.55, 0.48, { top: lite, shade: [0.85, 1.1], ...rock(6 + side) }),
          cap(stone, 0, -1.7, 0, 0, -2.5, 0.1, 0.5, 0.66, rock(7 + side)),
          ell(def.trim, 0, -3.0, 0.12, 0.85, 0.75, 0.9, rock(8 + side)),
          ...[-0.45, 0, 0.45].map((x) => ell(dark, x, -3.45, 0.5, 0.27, 0.25, 0.3)),
          ...extra.arm,
        ],
        { cell: 0.16 },
      ),
    );
    torso.add(a);
    return a;
  };
  const leg = (side) => {
    const l = new THREE.Group();
    l.position.set(side * 0.95, 2.6, 0);
    l.add(
      mk(
        [
          cap(stone, 0, -0.2, 0, 0, -1.5, 0, 0.68, 0.58, { top: lite, shade: [0.75, 1.05], ...rock(9 + side) }),
          ell(dark, 0, -1.1, 0.5, 0.45, 0.42, 0.32),
          rbox(def.trim, 0, -2.22, 0.25, 0.75, 0.38, 1.0, { round: 0.28 }),
          ...extra.leg,
        ],
        { cell: 0.16, floor: -2.6 },
      ),
    );
    group.add(l);
    return l;
  };
  group.add(torso);
  return { group, torso, core: coreMesh, mat, armL: arm(1), armR: arm(-1), legL: leg(1), legR: leg(-1) };
}

// ------------------------------------------------------------------ spawn director

export class Director {
  constructor(game) {
    this.g = game;
    this.reset();
  }

  reset() {
    this.acc = 0;
    this.eliteT = 50;
    this.swarmT = 150;
    this.swarmLeft = 0;
    this.finalSwarm = false;
    this.finalT = 0;
    this._sp = { x: 0, z: 0 };
  }

  /**
   * Effective "minutes of difficulty", which everything the director does is read from. The stage
   * clock, on top of where the stage starts: further along for each later stage and loop, and never
   * below a share of the time already played in earlier stages (the hero's build does not step back
   * at a portal, so the horde does not either). The threat level runs the whole clock faster or slower.
   */
  minutes() {
    const g = this.g;
    const start = g.stage * SCALING.STAGE_STEP + g.loop * SCALING.LOOP_STEP;
    const carried = (Math.max(0, (g.runTime || 0) - g.stageTime) / 60) * SCALING.CARRY;
    return (g.stageTime / 60 + Math.max(start, carried)) * threatOf(g).ramp;
  }

  /** Health and damage multipliers for anything spawned right now. */
  scale() {
    const g = this.g;
    const m = this.minutes();
    const th = threatOf(g);
    const curse = 1 + g.stats.curse + g.greed * 0.05;
    const fin = this.finalSwarm ? 1 + this.finalT / 25 : 1;
    return {
      hp: (1 + m * SCALING.HP_LIN + m * m * SCALING.HP_SQ) * curse * fin * (g.coop ? COOP.HP : 1) * th.hp,
      dmg: (1 + m * SCALING.DMG_LIN + m * m * SCALING.DMG_SQ) * (this.finalSwarm ? 1 + this.finalT / 90 : 1) * th.dmg,
    };
  }

  /** A point on a ring around the player, biased toward where a fast player is going. */
  spawnPoint() {
    const g = this.g;
    const p = g.pc.pos;
    const v = g.pc.vel;
    const hs = Math.hypot(v.x, v.z);
    const out = this._sp;
    for (let tries = 0; tries < 6; tries++) {
      let a = Math.random() * TAU;
      if (hs > 5 && Math.random() < 0.75) a = Math.atan2(v.z, v.x) + (Math.random() - 0.5) * 1.9;
      const d = 22 + Math.random() * 12 + Math.min(22, hs * 0.9);
      out.x = p.x + Math.cos(a) * d;
      out.z = p.z + Math.sin(a) * d;
      if (g.world.playEdge(out.x, out.z) > 4) return out;
    }
    g.world.confine(out, null, 6);
    return out;
  }

  pickType() {
    const m = this.minutes();
    if (this.finalSwarm) return Math.random() < 0.75 ? 'shade' : 'wisp';
    const table = [
      ['grub', 10],
      ['skitter', m > 0.75 ? 4 + m * 0.3 : 0],
      ['spitter', m > 2 ? 2.2 : 0],
      ['wisp', m > 2.6 ? 2.6 + m * 0.15 : 0],
      ['brute', m > 4 ? 0.9 + m * 0.12 : 0],
      ['lancer', m > 3.2 ? 1.0 + m * 0.12 : 0],
      ['bloat', m > 5 ? 1.4 : 0],
    ];
    return weightedPick(Math.random, table, (t) => t[1])[0];
  }

  update(dt) {
    const g = this.g;
    const en = g.enemies;
    const m = this.minutes();
    const th = threatOf(g);
    const curse = 1 + g.stats.curse + g.greed * 0.05;

    if (!this.finalSwarm && g.stageTime >= GAME.STAGE_TIME) {
      this.finalSwarm = true;
      this.finalT = 0;
      g.ui.banner('FINAL SWARM', 'The timer is out. They will not stop coming.', '#ff5a5a');
      g.audio.play('roar', 0.9);
    }
    if (this.finalSwarm) this.finalT += dt;

    // periodic swarm surges
    this.swarmT -= dt;
    if (this.swarmT <= 0 && !this.finalSwarm) {
      this.swarmT = 120;
      this.swarmLeft = 14;
      g.ui.banner('SWARM', 'A wave is closing in.', '#ffb830');
      g.audio.play('roar', 0.5);
    }
    let surge = 1;
    if (this.swarmLeft > 0) {
      this.swarmLeft -= dt;
      surge = 2.3;
    }

    // in co-op each game raises a share of a horde around its own hero, and shows the partner's as well
    const share = g.coop ? COOP.SPAWN : 1;
    const rate = (2.2 + m * 0.9) * curse * surge * (this.finalSwarm ? 2.4 + this.finalT / 30 : 1) * share * th.count;
    const cap = Math.min(GAME.MAX_ENEMIES, (50 + m * 30) * curse * (surge > 1 ? 1.5 : 1) * (this.finalSwarm ? 2 : 1) * th.count) * share;
    this.acc += rate * dt;
    let guard = 12;
    while (this.acc >= 1 && guard-- > 0) {
      this.acc -= 1;
      if (en.count >= cap) {
        this.acc = Math.min(this.acc, 2);
        break;
      }
      const sp = this.spawnPoint();
      en.spawn(this.pickType(), sp.x, sp.z);
      en.count++;
    }

    this.eliteT -= dt;
    if (this.eliteT <= 0) {
      this.eliteT = (this.finalSwarm ? 25 : 55) / share / th.elite;
      const sp = this.spawnPoint();
      const type = m > 4 && Math.random() < 0.4 ? 'brute' : m > 6 && Math.random() < 0.3 ? 'lancer' : m > 2 && Math.random() < 0.5 ? 'spitter' : 'grub';
      const e = en.spawn(type, sp.x, sp.z, { elite: true });
      if (e.affix) {
        const af = AFFIXES[e.affix];
        g.ui.toast(`${af.name} elite`, af.color, af.desc);
      }
    }
  }
}
