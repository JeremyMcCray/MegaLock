// What a hero wears for each weapon they hold: every weapon is a thing on the figure (a revolver
// in a hip holster, a crown of lightning, a double barrel slung across the back) put on when the
// weapon is taken and kept for the run. An evolved weapon is worn in a grander form.
//
// Pieces are built in the hero's faceted style (geo.js parts, merged raw) and hang from the
// figure's joints (playermodel.js), so they move with the body: a holster rides the hips, boot
// knives swing with the shins. Every weapon has its own place on the figure, so all four slots
// can be worn at once without two pieces landing on the same spot.

import * as THREE from 'three';
import { GEO, P, T } from './geo.js';

// the gear's own colours: a weapon looks the same whoever carries it
const STEEL = 0xb4bfcc;
const EDGE = 0xe8eef6;
const GUNMETAL = 0x454b57;
const WOOD = 0x7a4a26;
const WOOD_DK = 0x4a2e1a;
const LEATHER = 0x8a5a2b;
const LEATHER_DK = 0x5a3820;
const BRASS = 0xd9b25a;
const GOLD = 0xffc845;
const IVORY = 0xeadfc6;
const SHADOW = 0x1b2030;
const SHADOW_DK = 0x0d1018;

// Where things sit on each figure. All in metres, in the space of the joint named.
// Head space, by headgear: the height and radius of a crown resting on it, and the height a halo floats at.
const HEAD = {
  cap: { y: 0.43, r: 0.215, halo: 0.62 },
  pomp: { y: 0.43, r: 0.215, halo: 0.72 },
  fringe: { y: 0.46, r: 0.225, halo: 0.7 },
  brim: { y: 0.45, r: 0.215, halo: 0.68 },
  spiky: { y: 0.47, r: 0.235, halo: 0.9 },
  scribble: { y: 0.46, r: 0.23, halo: 0.78 },
  shaggy: { y: 0.47, r: 0.235, halo: 0.8 },
  goblin: { y: 0.43, r: 0.21, halo: 0.74 },
  tousled: { y: 0.46, r: 0.225, halo: 0.72 },
  plume: { y: 0.44, r: 0.215, halo: 1.02 },
  bob: { y: 0.45, r: 0.225, halo: 0.74 },
  yarn: { y: 0.47, r: 0.235, halo: 0.76 },
  boater: { y: 0.52, r: 0.21, halo: 0.8 },
};
// Head space, by headgear: how far out from the middle of the head the right ear is, under
// whatever covers it, for something tucked behind it.
const EAR = { brim: 0.22, shaggy: 0.235, goblin: 0.21, tousled: 0.225, bob: 0.23, yarn: 0.235, boater: 0.2 };
// Chest space, by outfit: how far back the gear on the back has to sit to clear what is already
// there (scarf, quiver, jacket), and the same for the small of the back.
const BACK = { cap: -0.215, pomp: -0.31, fringe: -0.26, spiky: -0.215, scribble: -0.2, shaggy: -0.2, goblin: -0.3, tousled: -0.2, plume: -0.19, bob: -0.24, yarn: -0.36, boater: -0.57 };
const BELT_BACK = { pomp: -0.31 };
// Upper-arm space, by outfit: the top of the shoulder (a greaser's are built up).
const SHOULDER = { pomp: 0.065 };

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** A box from point a to point b (its length along the line), `w` wide and `d` deep. */
function rod(geo, color, a, b, w, d, opt = null) {
  _a.fromArray(a);
  _b.fromArray(b).sub(_a);
  const len = _b.length();
  _q.setFromUnitVectors(UP, _b.normalize());
  _e.setFromQuaternion(_q);
  return P(geo, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, opt, _e.x, _e.y, _e.z);
}

/** A piece for each side of the figure: fn(1) for the left (the model's +X), fn(-1) for the right. */
const sides = (fn) => [fn(1), fn(-1)];

// ---------------------------------------------------------------- the pieces
// Each builder gets { kind, face, evo, back } and returns pieces: { bone, at, rot, parts, anim, trail }.
// `bone` is a joint of the figure's rig; `at` and `rot` place the piece in that joint's space;
// `anim(obj, t, piece)` moves it every frame; `trail` puffs from a point on it (in its own space).

const BUILD = {
  // a revolver in a holster on a gun belt slung low over the right hip, its grip back for the draw
  sixgun({ evo }) {
    const drum = evo ? GOLD : STEEL;
    return [
      { bone: 'body', at: [0, 0.0, 0], rot: [0, 0, -0.12], parts: [P(GEO.box, LEATHER_DK, 0, 0, 0, 0.54, 0.055, 0.38), P(GEO.box, BRASS, 0, 0, 0.192, 0.08, 0.06, 0.01)] },
      {
        bone: 'body',
        at: [-0.3, -0.07, -0.01],
        rot: [0.1, 0, -0.06],
        parts: [
          // the holster, with its loop over the belt and a tie round the thigh
          T(LEATHER, 0, -0.15, 0.01, 0.07, 0.1, 0.3, 0.1, 0.15),
          P(GEO.box, LEATHER_DK, 0, 0.02, 0, 0.11, 0.07, 0.15),
          P(GEO.box, LEATHER_DK, 0.02, -0.27, 0.01, 0.1, 0.03, 0.12),
          // the gun: cylinder and hammer above the holster's mouth, the grip angled back
          P(GEO.cyl, drum, 0, 0.09, 0.01, 0.11, 0.09, 0.11, evo ? { glow: 0.5 } : null),
          P(GEO.box, GUNMETAL, 0, 0.15, 0, 0.055, 0.05, 0.1),
          P(GEO.box, GUNMETAL, 0, 0.18, -0.05, 0.03, 0.05, 0.03, null, 0.6),
          P(GEO.box, evo ? 0xf6f0e0 : IVORY, 0, 0.21, -0.09, 0.06, 0.15, 0.075, evo ? { glow: 0.4 } : null, -0.75),
          P(GEO.box, GUNMETAL, 0, 0.11, 0.06, 0.018, 0.06, 0.06),
        ],
      },
    ];
  },

  // a band of gold with bolts of lightning standing up from it, resting on whatever the head wears
  stormrod({ face, evo }) {
    const h = HEAD[face] || HEAD.cap;
    const bolt = evo ? 0xd8f4ff : 0xfff07a;
    const glow = { glow: evo ? 2.6 : 1.8 };
    const r = h.r;
    const p = [P(GEO.torus, GOLD, 0, 0, 0, r * 2, r * 2, 0.55, null, Math.PI / 2)];
    const n = evo ? 7 : 5;
    for (let i = 1; i < n; i++) {
      // the points lean out, tallest at the sides
      const a = (i / n) * Math.PI * 2;
      const tall = (evo ? 0.15 : 0.12) + 0.03 * Math.abs(Math.sin(a));
      p.push(P(GEO.cone4, bolt, Math.sin(a) * r, 0.02 + tall / 2, Math.cos(a) * r, 0.065, tall, 0.045, glow, 0, a - Math.PI / 2, -0.28));
    }
    // over the brow, a zig-zag bolt
    const z = r + 0.012;
    p.push(
      rod(GEO.box, bolt, [-0.035, 0.02, z], [0.03, 0.11, z], 0.04, 0.025, glow),
      rod(GEO.box, bolt, [0.035, 0.1, z], [-0.035, 0.125, z], 0.04, 0.025, glow),
      P(GEO.cone4, bolt, -0.005, 0.185, z, 0.06, 0.13, 0.025, glow, 0, 0, 0.45),
    );
    return [{ bone: 'head', at: [0, h.y, 0], parts: p, trail: { at: [0, 0.16, 0], color: bolt, rate: evo ? 2.5 : 1.2, size: 0.12 } }];
  },

  // a double barrel on a strap, slung across the back with its muzzles over the left shoulder
  shotgun({ evo, back }) {
    const z = back - 0.035;
    const band = evo ? GOLD : GUNMETAL;
    return [
      {
        bone: 'chest',
        at: [0, 0.3, z],
        rot: [0, 0, -0.62],
        parts: [
          P(GEO.box, STEEL, 0.029, 0.2, 0, 0.056, 0.5, 0.056),
          P(GEO.box, STEEL, -0.029, 0.2, 0, 0.056, 0.5, 0.056),
          P(GEO.box, 0x1a1c22, 0.029, 0.452, 0, 0.03, 0.006, 0.03),
          P(GEO.box, 0x1a1c22, -0.029, 0.452, 0, 0.03, 0.006, 0.03),
          P(GEO.box, band, 0, 0.41, 0, 0.122, 0.035, 0.066),
          P(GEO.box, band, 0, 0.08, 0, 0.122, 0.035, 0.066),
          P(GEO.box, WOOD, 0, -0.01, 0.006, 0.09, 0.16, 0.05),
          P(GEO.box, GUNMETAL, 0, -0.12, 0, 0.1, 0.1, 0.06),
          P(GEO.box, GUNMETAL, 0, -0.1, -0.038, 0.02, 0.05, 0.03),
          T(WOOD, 0, -0.32, 0, 0.11, 0.075, 0.3, 0.065, 0.05, { shade: [0.85, 1.05] }),
          P(GEO.box, WOOD_DK, 0, -0.475, 0, 0.115, 0.03, 0.07),
        ],
      },
      // the strap runs round the body from the right hip to the left shoulder, over the gun
      { bone: 'chest', at: [0, 0.3, (0.19 + z - 0.04) / 2], rot: [0, 0, -0.62], parts: [P(GEO.box, LEATHER_DK, 0, 0, 0, 0.055, 0.72, 0.19 - z + 0.04)] },
    ];
  },

  // a meat cleaver hung handle up from the left hip, edge forward
  cleaver({ evo }) {
    const s = evo ? 1.2 : 1;
    const edge = evo ? { glow: 0.9 } : null;
    return [
      {
        bone: 'body',
        at: [0.29, 0.03, -0.07],
        rot: [-0.18, 0, 0.1],
        parts: [
          P(GEO.box, GUNMETAL, -0.015, 0.035, 0.02, 0.05, 0.06, 0.06),
          P(GEO.box, WOOD, 0, 0.02, 0.02, 0.04, 0.16, 0.042),
          P(GEO.box, BRASS, 0, 0.06, 0.02, 0.045, 0.012, 0.046),
          P(GEO.box, GUNMETAL, 0, -0.07, 0.02, 0.046, 0.03, 0.05),
          P(GEO.box, STEEL, 0, -0.085 - 0.13 * s, 0.075 * s, 0.022, 0.27 * s, 0.15 * s),
          P(GEO.box, evo ? 0xffd9a8 : EDGE, 0, -0.085 - 0.13 * s, 0.15 * s + 0.004, 0.024, 0.27 * s, 0.02, edge),
          P(GEO.box, 0x1a1c22, 0, -0.085 - 0.22 * s, 0.035 * s, 0.026, 0.035, 0.035),
        ],
      },
    ];
  },

  // a wand pushed through the front of the belt, a live coal at its tip
  ember({ evo }) {
    const coal = evo ? 0xffd25a : 0xff8a2a;
    return [
      {
        bone: 'chest',
        at: [0.12, 0.1, 0.19],
        rot: [0, 0, -0.35],
        parts: [
          P(GEO.box, evo ? 0x8a3a2a : WOOD_DK, 0, -0.02, 0, 0.035, 0.42, 0.035),
          P(GEO.box, LEATHER, 0, -0.17, 0, 0.045, 0.1, 0.045),
          P(GEO.box, LEATHER_DK, 0, -0.085, -0.008, 0.075, 0.05, 0.035),
          P(GEO.box, GOLD, 0, 0.19, 0, 0.05, 0.03, 0.05),
          P(GEO.ico, coal, 0, 0.25, 0, evo ? 0.11 : 0.085, evo ? 0.11 : 0.085, evo ? 0.11 : 0.085, { glow: 2.4 }),
          P(GEO.cone4, 0xffe9a0, 0, evo ? 0.34 : 0.32, 0, 0.05, 0.1, 0.05, { glow: 2.6 }),
        ],
        trail: { at: [0, 0.3, 0], color: coal, rate: evo ? 4 : 2.5, size: 0.1, rise: 0.8 },
      },
    ];
  },

  // a ring of light floating over the head
  halo({ face, evo }) {
    const h = HEAD[face] || HEAD.cap;
    const r = evo ? 0.29 : 0.23;
    const parts = [P(GEO.ring, evo ? 0xffb02a : 0xffd75a, 0, 0, 0, r * 2, r * 2, 0.9, { glow: 1.8 }, Math.PI / 2 + 0.15)];
    if (evo) parts.push(P(GEO.ring, 0xffe9a0, 0, 0, 0, r * 1.45, r * 1.45, 0.7, { glow: 2.4 }, Math.PI / 2 + 0.15));
    return [{ bone: 'head', at: [0, h.halo, 0], parts, anim: bob(0.018, 2) }];
  },

  // three pebbles circling the waist (five, and a second ring the other way, once evolved)
  orbit({ evo }) {
    const ring = (n, r, sz, tilt) => {
      const p = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const col = [0x8f887a, 0xa39b8c, 0x7a7468][i % 3];
        p.push(P(i % 2 ? GEO.dodec : GEO.ico, col, Math.cos(a) * r, Math.sin(a * 1) * tilt, Math.sin(a) * r, sz, sz * 0.85, sz, null, a, a * 2, 0));
      }
      return p;
    };
    const out = [{ bone: 'body', at: [0, 0.12, 0], parts: ring(evo ? 5 : 3, 0.55, 0.15, 0.05), anim: spin(2.2) }];
    if (evo) out.push({ bone: 'body', at: [0, 0.34, 0], parts: ring(4, 0.68, 0.11, 0.04), anim: spin(-1.5) });
    return out;
  },

  // two hatchets crossed through the belt at the small of the back, heads up and out
  hatchet({ kind, evo }) {
    const z = BELT_BACK[kind] || -0.19;
    const edge = evo ? GOLD : EDGE;
    const one = (s) => ({
      bone: 'chest',
      at: [0, 0.02, z],
      rot: [0, 0, s * -0.75],
      parts: [
        P(GEO.box, WOOD, 0, 0, 0, 0.034, 0.4, 0.034),
        P(GEO.box, WOOD_DK, 0, -0.17, 0, 0.042, 0.06, 0.04),
        P(GEO.box, STEEL, s * 0.05, 0.16, 0, 0.1, 0.085, 0.024),
        P(GEO.box, edge, s * 0.105, 0.16, 0, 0.022, 0.11, 0.026, evo ? { glow: 0.8 } : null),
        P(GEO.box, GUNMETAL, s * -0.025, 0.16, 0, 0.03, 0.05, 0.03),
      ],
    });
    // the second one sits a hair further out, so the handles cross instead of meeting
    const b = one(-1);
    b.at = [0, 0.02, z - 0.035];
    return [one(1), b];
  },

  // jets strapped to the boot heels, burning
  afterburn({ evo }) {
    const flame = evo ? 0x9fd8ff : 0xffa23a;
    return sides((s) => ({
      bone: s > 0 ? 'shinL' : 'shinR',
      at: [0, -0.3, -0.125],
      parts: [
        P(GEO.box, LEATHER_DK, 0, 0.02, 0.125, 0.19, 0.035, 0.2),
        P(GEO.cyl, STEEL, 0, 0, 0, 0.085, 0.17, 0.085),
        P(GEO.box, evo ? 0x3fa0ff : 0xff6a1a, 0, 0.02, -0.043, 0.05, 0.03, 0.01, { glow: 2.2 }),
        P(GEO.cone8, GUNMETAL, 0, -0.1, 0, 0.075, 0.05, 0.075, null, Math.PI),
        P(GEO.cone4, flame, 0, -0.165, 0, 0.065, 0.11, 0.065, { glow: 2.4 }, Math.PI),
      ],
      trail: { at: [0, -0.18, 0], color: flame, rate: 0, run: evo ? 1.6 : 1.1, size: 0.16, rise: 0.4 },
    }));
  },

  // a pauldron of ice on the left shoulder, shards growing out of it
  frost({ kind, evo }) {
    const top = SHOULDER[kind] || 0.05;
    const ice = { glow: evo ? 0.9 : 0.5 };
    const p = [
      P(GEO.ico, 0xa9e4ff, 0.035, top - 0.01, 0, 0.25, 0.13, 0.25, { glow: 0.25 }),
      P(GEO.oct, 0xd9f6ff, 0.07, top + 0.09, 0.02, 0.075, 0.22, 0.075, ice, 0, 0, -0.45),
      P(GEO.oct, 0x9fdcff, 0.0, top + 0.08, -0.06, 0.065, 0.18, 0.065, ice, -0.4, 0, 0.15),
      P(GEO.oct, 0x7fc8f5, 0.12, top + 0.02, -0.03, 0.055, 0.15, 0.055, ice, 0, 0, -1.05),
      P(GEO.oct, 0xbfeeff, 0.04, top + 0.05, 0.08, 0.05, 0.13, 0.05, ice, 0.6, 0, -0.2),
    ];
    if (evo) p.push(P(GEO.oct, 0xeafaff, -0.05, top + 0.1, 0.03, 0.06, 0.2, 0.06, { glow: 1.2 }, 0.2, 0, 0.5), P(GEO.oct, 0xd9f6ff, 0.13, top + 0.1, 0.06, 0.05, 0.17, 0.05, { glow: 1.2 }, 0.4, 0, -0.7));
    return [{ bone: 'armL', at: [0, 0, 0], parts: p }];
  },

  // a longbow across the back, the other way from anything else slung there
  longbow({ evo, back }) {
    const z = back - 0.03;
    const limb = evo ? 0x3a8a6a : WOOD;
    const p = [P(GEO.box, WOOD_DK, 0, 0, 0, 0.05, 0.17, 0.045), P(GEO.box, LEATHER, 0, 0, 0, 0.056, 0.09, 0.05)];
    // each limb is four straight pieces bent back from the grip to a tip
    const pts = [[0, 0.085], [-0.025, 0.2], [-0.06, 0.32], [-0.1, 0.43], [-0.15, 0.52]];
    for (const s of [1, -1]) {
      for (let i = 0; i < pts.length - 1; i++) {
        const w = 0.042 - i * 0.006;
        p.push(rod(GEO.box, limb, [pts[i][0], s * pts[i][1], 0], [pts[i + 1][0], s * pts[i + 1][1], 0], w, 0.035));
      }
      p.push(P(GEO.box, BRASS, -0.15, s * 0.52, 0, 0.035, 0.035, 0.04));
    }
    p.push(P(GEO.box, evo ? 0xc8ffe0 : 0xe8e0c8, -0.15, 0, 0, 0.012, 1.04, 0.012, evo ? { glow: 2 } : null));
    return [{ bone: 'chest', at: [0, 0.33, z], rot: [0, 0, 0.62], parts: p }];
  },

  // a disc mine strapped to the outside of each thigh, its light blinking red
  mines({ evo }) {
    const light = evo ? 0xffb02a : 0xff3030;
    return sides((s) => {
      const p = [
        P(GEO.box, LEATHER_DK, 0, 0, 0, 0.2, 0.04, 0.215),
        P(GEO.cyl12, 0x3a3f4a, s * 0.12, 0, 0, 0.2, 0.055, 0.2, null, 0, 0, Math.PI / 2),
        P(GEO.cyl12, 0x5a606c, s * 0.15, 0, 0, 0.13, 0.012, 0.13, null, 0, 0, Math.PI / 2),
        P(GEO.box, light, s * 0.158, 0, 0, 0.012, 0.035, 0.035, { glow: 2.6 }),
      ];
      if (evo) for (const dz of [-0.075, 0.075]) p.push(P(GEO.ico, 0x3a3f4a, s * 0.11, -0.085, dz, 0.06, 0.06, 0.06), P(GEO.box, light, s * 0.11, -0.05, dz, 0.015, 0.015, 0.015, { glow: 2.4 }));
      return { bone: s > 0 ? 'legL' : 'legR', at: [0, -0.16, 0], parts: p };
    });
  },

  // a bladed ring on the back, between the shoulder blades
  chakram({ evo, back }) {
    const k = evo ? 1.3 : 1;
    const accent = evo ? 0xff3a4a : 0x3fd2c8;
    const r = 0.135 * k;
    const p = [
      P(GEO.torus, STEEL, 0, 0, 0, r * 2, r * 2, 0.5),
      P(GEO.torus, accent, 0, 0, -0.012, r * 1.45, r * 1.45, 0.3, { glow: 0.9 }),
      P(GEO.box, LEATHER_DK, 0, 0, 0.012, r * 1.5, 0.035, 0.025),
    ];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      p.push(P(GEO.cone4, EDGE, Math.cos(a) * (r + 0.035), Math.sin(a) * (r + 0.035), 0, 0.05, 0.075, 0.02, null, 0, 0, a - Math.PI / 2));
    }
    return [{ bone: 'chest', at: [0, 0.36, back - 0.015], parts: p }];
  },

  // a knife in each boot, the grip standing out of the top
  daggers({ evo }) {
    const pommel = { glow: evo ? 2.6 : 1.6 };
    return sides((s) => {
      const p = [
        P(GEO.box, LEATHER_DK, 0, 0.04, 0, 0.17, 0.035, 0.18),
        P(GEO.box, 0x2a2233, s * 0.1, 0, 0, 0.04, 0.22, 0.085),
        P(GEO.cone4, 0x2a2233, s * 0.1, -0.135, 0, 0.04, 0.06, 0.085, null, Math.PI),
        P(GEO.box, 0x9a5cff, s * 0.1, 0.12, 0, 0.046, 0.025, 0.1, { glow: 0.6 }),
        P(GEO.box, 0x17161d, s * 0.1, 0.19, 0, 0.038, 0.12, 0.042),
        P(GEO.ico, 0xb48aff, s * 0.1, 0.26, 0, 0.055, 0.055, 0.055, pommel),
      ];
      if (evo) p.push(P(GEO.box, 0xb48aff, s * 0.122, 0, 0, 0.004, 0.19, 0.014, { glow: 2.2 }));
      return { bone: s > 0 ? 'shinL' : 'shinR', at: [0, -0.14, -0.005], parts: p };
    });
  },

  // a wolf of shadow curled on the right shoulder, its head up and looking ahead; evolved, a pale
  // one has joined it, the pair of them side by side
  dogs({ kind, evo }) {
    const top = SHOULDER[kind] || 0.05;
    const wolf = (fur, dark, x, z, k) => [
      P(GEO.box, fur, x, top + 0.1 * k, z, 0.15 * k, 0.13 * k, 0.16 * k),
      P(GEO.box, dark, x, top + 0.075 * k, z + 0.11 * k, 0.085 * k, 0.07 * k, 0.09 * k),
      P(GEO.cone4, fur, x + 0.045 * k, top + 0.19 * k, z - 0.02 * k, 0.05 * k, 0.1 * k, 0.04 * k, null, 0, 0, -0.2),
      P(GEO.cone4, fur, x - 0.045 * k, top + 0.19 * k, z - 0.02 * k, 0.05 * k, 0.1 * k, 0.04 * k, null, 0, 0, 0.2),
      P(GEO.box, 0x8fb0ff, x + 0.038 * k, top + 0.12 * k, z + 0.081 * k, 0.035 * k, 0.02 * k, 0.01, { glow: 2.6 }),
      P(GEO.box, 0x8fb0ff, x - 0.038 * k, top + 0.12 * k, z + 0.081 * k, 0.035 * k, 0.02 * k, 0.01, { glow: 2.6 }),
    ];
    const p = [P(GEO.ico, SHADOW, -0.03, top - 0.01, -0.01, 0.25, 0.13, 0.26, { glow: 0.2 }), ...wolf(SHADOW, SHADOW_DK, -0.02, 0.01, 1.2)];
    if (evo) p.push(...wolf(0xc9d0de, 0x838ca2, -0.12, -0.1, 1));
    return [{ bone: 'armR', at: [0, 0, 0], parts: p, trail: { at: [-0.03, top + 0.05, 0], color: 0x3550c0, rate: evo ? 3 : 1.6, size: 0.12, rise: 0.35 } }];
  },

  // a wax crayon tucked behind the right ear, tip forward; evolved, two more beside it
  crayon({ face, evo }) {
    const x = -(EAR[face] || 0.215);
    const one = (color, y, z, a) => {
      const wrap = new THREE.Color(color).multiplyScalar(0.78).getHex();
      return [
        P(GEO.cyl, color, x, y, z, 0.06, 0.3, 0.06, null, Math.PI / 2 + a, 0, 0),
        P(GEO.cyl, wrap, x, y - Math.sin(a) * 0.02, z - 0.02, 0.066, 0.17, 0.066, null, Math.PI / 2 + a, 0, 0),
        P(GEO.cone8, color, x, y + Math.sin(a) * 0.17, z + Math.cos(a) * 0.17, 0.06, 0.06, 0.06, evo ? { glow: 0.8 } : null, Math.PI / 2 + a, 0, 0),
      ];
    };
    const p = one(0xf08a24, 0.25, 0.01, -0.25);
    if (evo) p.push(...one(0x2f6ee0, 0.29, -0.02, -0.1), ...one(0xe0463a, 0.21, 0.0, -0.4));
    return [{ bone: 'head', at: [0, 0, 0], parts: p }];
  },

  // a band of seawater round the left wrist with a little wave curling up off the outside of it,
  // throwing spray; evolved, a second band of ice-cold water and a taller crest
  riptide({ evo }) {
    const sea = evo ? 0x6fd6ff : 0x2f9ad8;
    const foam = { glow: evo ? 1.8 : 1.3 };
    const p = [
      P(GEO.torus, sea, 0, 0, 0, 0.23, 0.23, 0.9, { glow: evo ? 1 : 0.6 }, Math.PI / 2),
      P(GEO.cone4, sea, 0.115, 0.04, 0.01, 0.09, 0.15, 0.07, { glow: 0.5 }, 0.2, 0, -0.45),
      P(GEO.cone4, 0xe6fbff, 0.15, 0.1, 0.03, 0.06, 0.11, 0.05, foam, 0.3, 0, -1.5),
    ];
    if (evo) p.push(P(GEO.torus, 0xbff0ff, 0, 0.07, 0, 0.2, 0.2, 0.8, { glow: 1.2 }, Math.PI / 2), P(GEO.cone4, sea, 0.13, 0.12, -0.02, 0.08, 0.16, 0.06, { glow: 0.7 }, -0.2, 0, -0.35));
    return [{ bone: 'foreL', at: [0, -0.19, 0], parts: p, trail: { at: [0.16, 0.12, 0.03], color: evo ? 0xd6f6ff : 0x9fe0f8, rate: evo ? 3 : 1.4, size: 0.09, rise: 0.4 } }];
  },

  // a long blade in a sheath down the back of each thigh, its grip up by the hip; evolved, the
  // sheaths are bound in glowing teal
  blades({ evo }) {
    const band = evo ? 0x2fc4a8 : BRASS;
    const glow = evo ? { glow: 0.9 } : null;
    return sides((s) => ({
      bone: s > 0 ? 'legL' : 'legR',
      at: [s * 0.04, -0.21, -0.14],
      rot: [0.1, 0, 0],
      parts: [
        P(GEO.box, LEATHER_DK, 0, -0.04, 0, 0.035, 0.42, 0.075),
        P(GEO.cone4, LEATHER_DK, 0, -0.27, 0, 0.035, 0.05, 0.075, null, Math.PI),
        P(GEO.box, band, 0, 0.12, 0, 0.042, 0.03, 0.082, glow),
        P(GEO.box, band, 0, -0.18, 0, 0.042, 0.03, 0.082, glow),
        P(GEO.box, STEEL, 0, 0.18, 0, 0.032, 0.035, 0.11),
        P(GEO.box, 0x2a2d34, 0, 0.245, 0, 0.03, 0.1, 0.035),
      ],
    }));
  },

  // a bracer of poison darts strapped round the right forearm, their red fluff up toward the elbow
  // and their green tips down at the wrist; evolved, the tips glow and a vial of venom hangs off it,
  // dripping
  blowpipe({ evo }) {
    const tip = { glow: evo ? 2 : 0.9 };
    const p = [P(GEO.box, LEATHER, 0, 0, 0, 0.19, 0.09, 0.19), P(GEO.box, LEATHER_DK, 0, 0.04, 0, 0.2, 0.018, 0.2), P(GEO.box, LEATHER_DK, 0, -0.04, 0, 0.2, 0.018, 0.2)];
    // round the outside of the arm, which for the right arm is the figure's -X
    for (let i = 0; i < 5; i++) {
      const a = -0.95 + i * 0.475;
      const x = -Math.cos(a) * 0.105;
      const z = Math.sin(a) * 0.105;
      p.push(
        P(GEO.box, IVORY, x, 0, z, 0.016, 0.17, 0.016),
        P(GEO.ico, i % 2 ? 0xe8704a : 0xd8453a, x, 0.1, z, 0.05, 0.06, 0.05),
        P(GEO.cone4, 0x9dff5a, x, -0.105, z, 0.026, 0.05, 0.026, tip, Math.PI),
      );
    }
    const out = [{ bone: 'foreR', at: [0, -0.14, 0], parts: p }];
    if (evo) {
      out[0].parts.push(P(GEO.cyl, 0x8fe04a, 0.105, -0.04, 0.02, 0.05, 0.08, 0.05, { glow: 1.6 }), P(GEO.cyl, LEATHER_DK, 0.105, 0.01, 0.02, 0.035, 0.025, 0.035));
      out[0].trail = { at: [0.105, -0.09, 0.02], color: 0x8fe04a, rate: 2.5, size: 0.07, rise: -0.6 };
    }
    return out;
  },

  // Juggling Clubs: three clubs juggling themselves in a little loop over the right shoulder (Coil
  // carries hers on her belt: look.holds); evolved, they are gilded and a fourth joins them
  clubs({ evo }) {
    const body = evo ? GOLD : 0xf6ead2;
    const band = evo ? 0xffe9a0 : 0xd8344a;
    const n = evo ? 4 : 3;
    const p = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * 0.2;
      const y = Math.sin(a) * 0.2;
      // each lies along the loop, tumbling as it goes round
      const r = a + Math.PI / 2 + i * 0.9;
      const c = Math.cos(r);
      const s = Math.sin(r);
      p.push(
        P(GEO.cyl, body, x, y, 0, 0.08, 0.17, 0.08, evo ? { glow: 0.4 } : null, 0, 0, r - Math.PI / 2),
        P(GEO.cyl, band, x + c * 0.06, y + s * 0.06, 0, 0.085, 0.03, 0.085, null, 0, 0, r - Math.PI / 2),
        P(GEO.box, body, x - c * 0.12, y - s * 0.12, 0, 0.022, 0.12, 0.022, null, 0, 0, r - Math.PI / 2),
        P(GEO.ico, band, x - c * 0.19, y - s * 0.19, 0, 0.04, 0.04, 0.04),
      );
    }
    return [{ bone: 'chest', at: [-0.5, 0.82, -0.02], parts: p, anim: (o, t) => (o.rotation.z = -t * 5.2) }];
  },

  // Wisecrack: a cracked speech bubble floating off the left side of the head, its tail pointing
  // at the mouth; evolved, a second little bubble rides beside it and the crack glows
  wisecrack({ face, evo }) {
    const h = HEAD[face] || HEAD.cap;
    const crack = evo ? { glow: 1.4 } : null;
    const ink = evo ? 0xffd24a : 0x1b1e26;
    const p = [P(GEO.ico1, 0xfbf8f0, 0, 0, 0, 0.3, 0.22, 0.1, { shade: [0.85, 1.08] }), P(GEO.cone4, 0xfbf8f0, -0.09, -0.12, 0, 0.06, 0.1, 0.05, null, 0, 0, -0.6)];
    // the crack, one jagged split down across it, on both faces
    const split = [[0.1, 0.08], [0.035, 0.035], [0.06, -0.005], [-0.01, -0.04], [0.005, -0.085]];
    for (const z of [0.052, -0.052]) for (let i = 0; i < split.length - 1; i++) p.push(rod(GEO.box, ink, [split[i][0], split[i][1], z], [split[i + 1][0], split[i + 1][1], z], 0.012, 0.008, crack));
    if (evo) p.push(P(GEO.ico1, 0xfbf8f0, 0.17, 0.12, 0, 0.13, 0.1, 0.06), P(GEO.box, 0xc8293f, 0.17, 0.12, 0.032, 0.06, 0.016, 0.008, { glow: 0.8 }, 0, 0, -0.7));
    return [{ bone: 'head', at: [0.42, h.y - 0.02, 0.05], rot: [0, -0.35, 0], parts: p, anim: bob(0.03, 2.4) }];
  },

  // Needle & Thread: a reel of red thread on the left hip with a needle stuck through it (Bobbin
  // carries hers in her hand: look.holds); evolved, the needle is gold and the thread glows
  needle({ evo }) {
    const steel = evo ? GOLD : EDGE;
    return [
      {
        bone: 'body',
        at: [0.29, 0.0, 0.06],
        rot: [0, 0, 0.1],
        parts: [
          P(GEO.cyl, 0xe8293f, 0, 0, 0, 0.12, 0.13, 0.12, evo ? { glow: 1.2 } : null),
          P(GEO.cyl, WOOD, 0, 0.075, 0, 0.15, 0.025, 0.15),
          P(GEO.cyl, WOOD, 0, -0.075, 0, 0.15, 0.025, 0.15),
          rod(GEO.box, steel, [0.075, -0.2, 0.03], [0.045, 0.17, -0.03], 0.018, 0.018, { glow: evo ? 1 : 0.3 }),
          P(GEO.torus, steel, 0.042, 0.195, -0.034, 0.04, 0.065, 0.2, { glow: evo ? 1 : 0.3 }),
        ],
      },
    ];
  },

  // Earworm: a harmonica on a wire rack round the neck, held up under the mouth (Ruckus has his
  // own: look.holds); evolved, it is gold and hums
  earworm({ evo }) {
    return [
      {
        bone: 'chest',
        at: [0, 0, 0],
        parts: [
          rod(GEO.box, STEEL, [0.13, 0.5, 0.1], [0.145, 0.63, 0.25], 0.012, 0.012),
          rod(GEO.box, STEEL, [-0.13, 0.5, 0.1], [-0.145, 0.63, 0.25], 0.012, 0.012),
          P(GEO.box, evo ? GOLD : STEEL, 0, 0.632, 0.258, 0.29, 0.05, 0.055, { glow: evo ? 0.9 : 0.15 }),
          P(GEO.box, 0x2a2420, 0, 0.632, 0.279, 0.24, 0.02, 0.02),
        ],
      },
    ];
  },

  // The loadout weapons (data.js: LOADOUTS). Eight of the thirteen are in their hero's hands already
  // (look.holds); these are the other five, each worn only by the hero whose loadout it is.

  // Live Wire (Zip): copper wire wound round the left upper arm, a cell strapped to the outside of
  // it and a spark jumping off its tip; evolved, the wire is gold and the spark white-hot
  livewire({ evo }) {
    const wire = evo ? GOLD : 0x8a4a22;
    const spark = evo ? 0xfff2a0 : 0x9ff6ff;
    const p = [];
    for (let i = 0; i < 3; i++) p.push(P(GEO.torus, wire, 0, -i * 0.05, 0, 0.2, 0.2, 0.42, evo ? { glow: 0.6 } : null, Math.PI / 2));
    p.push(
      P(GEO.box, GUNMETAL, 0.1, -0.05, 0, 0.045, 0.12, 0.07),
      P(GEO.box, spark, 0.124, -0.05, 0, 0.006, 0.075, 0.045, { glow: 2.2 }),
      P(GEO.box, BRASS, 0.1, 0.025, 0, 0.026, 0.03, 0.026),
      P(GEO.cone4, spark, 0.1, 0.07, 0, 0.03, 0.06, 0.03, { glow: 2.6 }),
    );
    return [{ bone: 'armL', at: [0, -0.1, 0], parts: p, trail: { at: [0.1, 0.09, 0], color: spark, rate: evo ? 3 : 1.8, size: 0.06, rise: 0.6 } }];
  },

  // Whirlpool (Kai): a spiral shell on a cord round the neck, hanging on the chest, seawater
  // swirling out of its mouth; evolved, a ring of foam turns round it
  whirlpool({ evo }) {
    const shell = 0xf0dcc0;
    const sea = evo ? 0x6fd6ff : 0x2f9ad8;
    const p = [
      rod(GEO.box, 0x3a2a1e, [0.11, 0.2, -0.05], [0.025, 0.02, 0], 0.016, 0.016),
      rod(GEO.box, 0x3a2a1e, [-0.11, 0.2, -0.05], [-0.025, 0.02, 0], 0.016, 0.016),
      P(GEO.cone8, shell, 0, -0.04, 0.01, 0.09, 0.14, 0.07, null, 0, 0, 0.3),
      P(GEO.ico, 0xe0b890, 0.025, -0.075, 0.02, 0.07, 0.06, 0.05),
      P(GEO.cone4, sea, -0.035, -0.11, 0.03, 0.05, 0.08, 0.035, { glow: 1.2 }, 0, 0, 2.4),
    ];
    if (evo) p.push(P(GEO.torus, 0xe6fbff, 0, -0.05, 0.02, 0.2, 0.2, 0.5, { glow: 1.4 }, 0.2, 0, 0));
    return [{ bone: 'chest', at: [0, 0.34, 0.19], parts: p, trail: { at: [-0.04, -0.12, 0.03], color: evo ? 0xd6f6ff : 0x9fe0f8, rate: evo ? 2.5 : 1.2, size: 0.07, rise: -0.3 } }];
  },

  // Dynamite (Dusty): three sticks bound together, tucked into the front of the belt on the right,
  // fuses up; evolved, a fourth and the fuses lit
  dynamite({ evo }) {
    const p = [];
    const sticks = evo ? [[-0.035, 0], [0.035, 0], [0, 0.045], [0, -0.04]] : [[-0.035, 0], [0.035, 0], [0, 0.045]];
    for (const [x, z] of sticks) {
      p.push(P(GEO.cyl, 0xc8322e, x, 0, z, 0.06, 0.24, 0.06), P(GEO.box, 0x2a2a2a, x, 0.15, z, 0.012, 0.06, 0.012, null, 0, 0, x * 6));
      if (evo) p.push(P(GEO.ico, 0xffe08a, x * 1.5, 0.19, z, 0.03, 0.03, 0.03, { glow: 3 }));
    }
    p.push(P(GEO.box, LEATHER_DK, 0, 0.02, 0.01, 0.14, 0.035, evo ? 0.16 : 0.13), P(GEO.box, 0xe9dcc0, 0, -0.06, 0.035, 0.11, 0.05, 0.02));
    return [{ bone: 'chest', at: [-0.14, 0.1, 0.19], rot: [0.12, 0, 0.18], parts: p, trail: evo ? { at: [0, 0.2, 0], color: 0xffc060, rate: 3, size: 0.06, rise: 0.8 } : undefined }];
  },

  // Fire Hoop (Coil): a hoop taped in red and white slung across her back on a strap; evolved, it
  // is alight, flames licking off its rim
  hoop({ evo, back }) {
    const p = [];
    const bands = 8;
    for (let i = 0; i < bands; i++) {
      const a = (i / bands) * Math.PI * 2 + Math.PI / bands;
      p.push(P(GEO.box, i % 2 ? 0xf6ead2 : 0xd8344a, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0, 0.04, 0.245, 0.04, null, 0, 0, a));
    }
    if (evo) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        p.push(P(GEO.cone4, i % 2 ? 0xffd04a : 0xff7a1f, Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0, 0.05, 0.12, 0.05, { glow: 2.2 }, 0, 0, a - Math.PI / 2));
      }
    }
    return [
      { bone: 'chest', at: [0, 0.28, back - 0.03], rot: [0, 0, 0.4], parts: p, trail: evo ? { at: [0, 0.36, 0], color: 0xff9a3c, rate: 3, size: 0.1, rise: 0.7 } : undefined },
      { bone: 'chest', at: [0, 0.3, (0.17 + back - 0.03) / 2], rot: [0, 0, 0.62], parts: [P(GEO.box, LEATHER_DK, 0, 0, 0, 0.045, 0.7, 0.17 - back + 0.03)] },
    ];
  },

  // Spotlight (Hush): a little brass stage lamp strapped to the outside of the left upper arm,
  // shining forward; evolved, its lens burns brighter and throws off motes of light
  spotlight({ evo }) {
    const lens = { glow: evo ? 2.8 : 1.8 };
    const p = [
      P(GEO.box, LEATHER_DK, 0, 0, 0, 0.17, 0.05, 0.17),
      P(GEO.box, BRASS, 0.11, 0.02, 0, 0.03, 0.08, 0.05),
      P(GEO.cyl, 0x2a2a30, 0.15, 0.02, 0.02, 0.09, 0.16, 0.09, null, Math.PI / 2),
      P(GEO.cyl, BRASS, 0.15, 0.02, 0.1, 0.105, 0.025, 0.105, null, Math.PI / 2),
      P(GEO.cyl, evo ? 0xfff0b0 : 0xfff6dc, 0.15, 0.02, 0.115, 0.085, 0.012, 0.085, lens, Math.PI / 2),
      P(GEO.box, BRASS, 0.15, 0.08, 0.0, 0.03, 0.03, 0.06),
    ];
    return [{ bone: 'armL', at: [0, -0.13, 0], parts: p, trail: evo ? { at: [0.15, 0.02, 0.14], color: 0xfff0b0, rate: 2.5, size: 0.06, rise: 0.3 } : undefined }];
  },
};

const bob = (amp, rate) => (o, t, pc) => {
  o.position.y = pc.at[1] + Math.sin(t * rate) * amp;
};
const spin = (rate) => (o, t) => {
  o.rotation.y = t * rate;
};

// back pieces stack outward in this order, each resting on the one before
const STACK = ['chakram', 'shotgun', 'longbow'];
const THICK = { chakram: 0.045, shotgun: 0.065, longbow: 0.05 };

/** Every weapon id that has something to wear. */
export const GEAR_IDS = Object.keys(BUILD);

/**
 * The pieces for a set of worn weapons, `[{ id, evo }]`, on a figure whose outfit is `kind` and
 * headgear `face`. Weapons in `held` are already in the figure's hands and are not worn again;
 * ids with no gear are skipped.
 */
export function gearPieces(worn, kind, face, held = []) {
  const out = [];
  let back = BACK[kind] === undefined ? -0.25 : BACK[kind];
  const ids = worn.filter((w) => Object.prototype.hasOwnProperty.call(BUILD, w.id) && !held.includes(w.id));
  // the back pieces in their stacking order, then everything else in the order taken
  ids.sort((a, b) => STACK.indexOf(a.id) - STACK.indexOf(b.id));
  const seen = new Set();
  for (const w of ids) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    const pieces = BUILD[w.id]({ kind, face, evo: !!w.evo, back });
    if (THICK[w.id]) back -= THICK[w.id];
    for (const p of pieces) out.push({ id: w.id, ...p });
  }
  return out;
}
