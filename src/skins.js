// Alternate looks for the heroes. Each hero has its own look (data.js: CHARACTERS[].look) and, here,
// another one to wear instead: a skin. A skin is only a look. The weapon, the ability, the stats and
// the way the figure moves stay the hero's own; what the hero holds (Shank's sawn-off, Scrawl's
// crayon, Kai's board) is still held, only drawn differently.
//
// A skin is { id, name, blurb, look, ...pieces of the figure }:
//   look      laid over the hero's look: the colours that change (playermodel.js: palette), any colour
//             of its own that its parts use, `card` (its swatch in the menus) and `lift`, which
//             raises the whole figure for something worn under the feet (wheels, sandals).
//   pelvis torso head quiff tail upperArm foreArm thigh shin gun crayon board pipe
//   hide snout hogTail foreLeg hindLeg foreHoof hindHoof (Snik's boar, tusk.js)
//             (c, base, s) => parts for that piece of the figure (playermodel.js builds them the same
//             way). `c` is the palette, `base()` builds the hero's own parts and `s` is the side of a
//             limb (+1 left, -1 right). Leave one out and the hero's own is used. `without()` takes
//             off the parts playermodel.js names: a satchel, a bandana, a row of buttons...
//   tailAt    where the tail hangs from (chest space), when it is not where the hero's cape hangs
//   pieces    (c) => things that move on their own, hung from the figure's joints as gear is
//             (gear.js): { bone, at, rot, parts, anim(obj, time), trail }
// Which skin each hero wears is kept in the save (main.js: skinFor); '' is the hero's own look.

import * as THREE from 'three';
import { GEO, P, T } from './geo.js';

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const tone = (hex, k) => _c.set(hex).multiplyScalar(k).getHex();

/** A part stretched from point a to point b: its height along the line, `w` wide and `d` deep. */
function along(geo, color, a, b, w, d, opt = null) {
  _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _v.length();
  _e.setFromQuaternion(_q.setFromUnitVectors(UP, _v.normalize()));
  return P(geo, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, opt, _e.x, _e.y, _e.z);
}
const bar = (color, a, b, w, d, opt) => along(GEO.box, color, a, b, w, d, opt);

/** A point (a four-sided cone) from its root `at`, `len` long the way `dir` points, `w` wide and `d` deep at the root. */
function cone(color, at, dir, len, w, d = w * 0.8, opt = null) {
  _v.fromArray(dir).normalize();
  return along(GEO.cone4, color, at, [at[0] + _v.x * len, at[1] + _v.y * len, at[2] + _v.z * len], w, d, opt);
}

/** Parts built round the origin, moved as one: scaled by k, turned by rx, ry, rz and set down at x, y, z. */
function place(parts, x, y, z, rx = 0, ry = 0, rz = 0, k = 1) {
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(k, k, k));
  for (const g of parts) g.applyMatrix4(_m);
  return parts;
}

/** The parts without those playermodel.js named. */
const without = (parts, ...names) => parts.filter((p) => !names.includes(p.userData.part));

// How far forward the front of a chest is at a height (chest space): the two tapered boxes every
// outfit starts from, 0..0.2 and 0.195..0.495 high (playermodel.js: torsoParts)
const chestFront = (y) => (y < 0.195 ? 0.25 + 0.03 * (y / 0.2) : 0.28 + 0.05 * ((y - 0.195) / 0.3)) / 2;

// ---------------------------------------------------------------------------------------- the skins

export const SKINS = {
  zip: [
    {
      id: 'disco',
      name: 'Roller Disco',
      blurb: 'Late for the rink: hot pink satin, headphones over the cap, a boombox on the strap and roller skates with wheels that light up.',
      look: { body: 0xff4f9a, trim: 0x2a2440, accent: 0x36e2ff, legs: 0x6a3fd8, boots: 0xf8f5ef, leather: 0x24212e, card: 0xff4f9a, lift: 0.065 },
      // headphones over the cap: a cup on each ear and the band arched over the crown
      head(c, base) {
        const band = 0x24212e;
        const p = base();
        for (const s of [1, -1]) {
          p.push(
            P(GEO.cyl, band, s * 0.205, 0.215, 0, 0.16, 0.055, 0.16, null, 0, 0, Math.PI / 2),
            P(GEO.cyl, c.accent, s * 0.236, 0.215, 0, 0.1, 0.012, 0.1, { glow: 0.9 }, 0, 0, Math.PI / 2),
            bar(band, [s * 0.215, 0.27, 0], [s * 0.214, 0.43, 0], 0.035, 0.05),
            bar(band, [s * 0.214, 0.43, 0], [s * 0.1, 0.49, 0], 0.035, 0.05),
          );
        }
        p.push(bar(band, [0.1, 0.49, 0], [-0.1, 0.49, 0], 0.035, 0.05));
        return p;
      },
      // a boombox where the satchel hung: speakers facing out from his hip, a tape door between
      // them, a row of lights over it, the handle on top and its aerial up
      torso(c, base) {
        const p = without(base(), 'satchel');
        const box = 0xc9ced8;
        const dk = 0x1d1b26;
        const x = -0.27;
        const face = x - 0.066;
        p.push(
          P(GEO.box, box, x, 0.04, -0.07, 0.13, 0.2, 0.38, { top: tone(box, 1.12), shade: [0.85, 1] }),
          P(GEO.box, dk, face, 0.035, -0.07, 0.012, 0.06, 0.07),
          P(GEO.box, 0x2a2a33, x, 0.19, -0.07, 0.03, 0.025, 0.26),
          P(GEO.box, 0x2a2a33, x, 0.165, 0.045, 0.028, 0.05, 0.028),
          P(GEO.box, 0x2a2a33, x, 0.165, -0.185, 0.028, 0.05, 0.028),
          bar(0xb4bfcc, [x + 0.03, 0.15, -0.24], [x + 0.05, 0.38, -0.31], 0.014, 0.014),
        );
        for (const z of [0.035, -0.175]) {
          p.push(P(GEO.cyl6, dk, face, 0.035, z, 0.13, 0.016, 0.13, null, 0, 0, Math.PI / 2), P(GEO.cyl6, c.body, face - 0.009, 0.035, z, 0.05, 0.012, 0.05, { glow: 0.8 }, 0, 0, Math.PI / 2));
        }
        [c.accent, c.body, 0xfff05a].forEach((col, i) => p.push(P(GEO.box, col, face, 0.115, -0.07 + (i - 1) * 0.03, 0.012, 0.022, 0.022, { glow: 1.2 })));
        return p;
      },
      // quad skates: a plate under the sole, two wheels on each axle that glow, a toe stop, and
      // pads on the knees. `lift` stands him up on the wheels
      shin(c, base) {
        const p = base();
        p.push(P(GEO.box, 0xa3abb8, 0, -0.455, 0.05, 0.09, 0.02, 0.28), P(GEO.cyl6, c.body, 0, -0.47, 0.215, 0.065, 0.045, 0.065), P(GEO.box, c.trim, 0, -0.045, 0.085, 0.15, 0.13, 0.045, { top: tone(c.trim, 1.7) }));
        for (const z of [-0.045, 0.145]) for (const s of [1, -1]) p.push(P(GEO.cyl6, c.accent, s * 0.062, -0.478, z, 0.066, 0.04, 0.066, { glow: 0.9 }, Math.PI / 6, 0, Math.PI / 2));
        return p;
      },
    },
  ],

  shank: [
    {
      id: 'promking',
      name: 'Prom King',
      blurb: 'Voted in, of course: a powder-blue tux jacket over the shoulder, a ruffled shirt and bow tie, the sash, a gold-plated sawn-off, and a crown riding the quiff.',
      look: { body: 0x8ec5ea, accent: 0x5e95c8, shirt: 0xfbf8f2, legs: 0x1d1d27, boots: 0x0e0e13, trim: 0x101016, metal: 0xe6c25a, card: 0x8ec5ea },
      // a crown on the quiff, which is its own piece, so the crown bounces with it
      quiff(c, base) {
        const gold = 0xf5cf4a;
        const crown = [P(GEO.cyl, gold, 0, 0.03, 0, 0.2, 0.06, 0.2, { top: tone(gold, 1.12) })];
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
          crown.push(P(GEO.cone4, gold, Math.cos(a) * 0.088, 0.095, Math.sin(a) * 0.088, 0.05, 0.08, 0.05, null, 0, -a, 0));
        }
        [0xd8314a, 0x3fa0ff, 0x2fd36a].forEach((col, i) => crown.push(P(GEO.oct, col, (i - 1) * 0.045, 0.03, 0.095, 0.032, 0.036, 0.02, { glow: 0.4 })));
        return [...base(), ...place(crown, 0.02, 0.19, 0.13, -0.3, 0, -0.22, 1.5)];
      },
      // a bow tie at the collar, ruffles down the shirt front, and the sash from his right shoulder to his left hip
      torso(c, base) {
        const p = base();
        const tie = 0x15151c;
        const sash = 0xc8293f;
        const front = (y) => (y < 0.365 ? chestFront(y) : 0.15 + 0.02 * ((y - 0.365) / 0.17));
        p.push(
          P(GEO.cone4, tie, 0.048, 0.505, front(0.505) + 0.012, 0.065, 0.075, 0.035, null, 0, 0, Math.PI / 2),
          P(GEO.cone4, tie, -0.048, 0.505, front(0.505) + 0.012, 0.065, 0.075, 0.035, null, 0, 0, -Math.PI / 2),
          P(GEO.box, tie, 0, 0.505, front(0.505) + 0.016, 0.032, 0.036, 0.03),
        );
        for (const y of [0.445, 0.395, 0.345]) p.push(P(GEO.box, tone(c.shirt, 0.92), 0, y, front(y) + 0.008, 0.11, 0.032, 0.02));
        p.push(bar(sash, [-0.21, 0.54, front(0.54) + 0.012], [0.0, 0.3, front(0.3) + 0.014], 0.085, 0.022), bar(sash, [0.0, 0.3, front(0.3) + 0.014], [0.2, 0.05, front(0.05) + 0.014], 0.085, 0.022));
        return p;
      },
    },
  ],

  jinwoo: [
    {
      id: 'daybreak',
      name: 'Daybreak',
      blurb: 'His shadow turned inside out: a white coat stitched with gold, pale hair, eyes like the sun coming up, and light lifting off his shoulder where the smoke was.',
      look: { body: 0xe9e4d8, trim: 0xd2a23a, legs: 0xcfc8ba, boots: 0x8a6a40, accent: 0xffcf4a, hair: 0xf2c04e, metal: 0xfff0c4, wisp: 0xffc845, card: 0xd2a23a },
      // the puffs of shadow on his right shoulder come off: motes of light climb off it instead,
      // brighter and whiter as they rise
      torso(c, base) {
        const p = without(base(), 'puffs');
        p.push(
          P(GEO.ico, 0xc89a3a, -0.39, 0.6, -0.06, 0.22, 0.19, 0.22, { glow: 0.6 }),
          P(GEO.ico, 0xe6b44a, -0.47, 0.75, -0.14, 0.17, 0.16, 0.17, { glow: 0.9 }, 0.6, 0.4, 0),
          P(GEO.ico, 0xffd36a, -0.42, 0.89, -0.23, 0.12, 0.12, 0.12, { glow: 1.3 }, 0.2, 1.1, 0.5),
          P(GEO.ico, 0xffe9a6, -0.5, 0.99, -0.32, 0.08, 0.085, 0.08, { glow: 1.8 }, 1, 0.3, 0.2),
          P(GEO.oct, 0xfff6d6, -0.46, 1.08, -0.4, 0.07, 0.12, 0.07, { glow: 2.4 }),
          P(GEO.ico, 0xe6b44a, -0.54, 0.62, -0.19, 0.1, 0.1, 0.1, { glow: 0.9 }, 0.4, 0.9, 0),
        );
        return p;
      },
    },
  ],

  megumi: [
    {
      id: 'festival',
      name: 'Summer Festival',
      blurb: 'A night off at the summer festival: an indigo yukata tied with an orange obi, wooden sandals, and a wolf mask pushed up on the side of his head.',
      look: { body: 0x2b3f78, trim: 0xece4d0, legs: 0x24366a, boots: 0xf2efe6, sash: 0xe0742c, card: 0x2b3f78, lift: 0.065 },
      // the buttons and the standing collar come off: the robe's collar crosses over, left over
      // right, an obi goes round the waist with its bow at the back, and the cloth is dotted with crosses
      torso(c, base) {
        const p = without(base(), 'buttons', 'collar');
        const z = (y) => chestFront(y) + 0.008;
        const edge = tone(c.body, 0.7);
        p.push(
          bar(c.trim, [-0.1, 0.53, 0.1], [0.03, 0.3, z(0.3)], 0.05, 0.018),
          bar(edge, [0.1, 0.53, 0.1], [-0.08, 0.2, z(0.2) + 0.006], 0.06, 0.022),
          P(GEO.box, c.sash, 0, 0.1, 0, 0.405, 0.15, 0.31, { shade: [0.9, 1.06] }),
          P(GEO.box, c.trim, 0, 0.1, 0, 0.412, 0.022, 0.318),
          P(GEO.box, c.sash, 0, 0.115, -0.17, 0.1, 0.09, 0.06),
          P(GEO.box, c.sash, 0.095, 0.135, -0.18, 0.15, 0.085, 0.04, null, 0, 0, 0.35),
          P(GEO.box, c.sash, -0.095, 0.135, -0.18, 0.15, 0.085, 0.04, null, 0, 0, -0.35),
          P(GEO.box, tone(c.sash, 0.85), 0.045, 0.01, -0.175, 0.06, 0.15, 0.03, null, 0, 0, 0.1),
          P(GEO.box, tone(c.sash, 0.85), -0.045, 0.02, -0.175, 0.06, 0.13, 0.03, null, 0, 0, -0.1),
        );
        for (const [x, y, side] of [[0.11, 0.42, 1], [0.13, 0.27, 1], [-0.12, 0.36, 1], [0.1, 0.33, -1], [-0.1, 0.42, -1], [-0.04, 0.26, -1]]) {
          p.push(P(GEO.box, c.trim, x, y, side * (chestFront(y) + 0.004), 0.034, 0.034, 0.012, null, 0, 0, Math.PI / 4));
        }
        return p;
      },
      // the mask: a white wolf's face with red markings, pushed round to the side of his head
      head(c, base) {
        const white = 0xf6f2e8;
        const red = 0xd8402e;
        const ink = 0x1b1b22;
        const mask = [
          T(white, 0, 0, 0, 0.13, 0.2, 0.2, 0.07, 0.08, { shade: [0.9, 1.05] }),
          P(GEO.box, white, 0, -0.055, 0.055, 0.085, 0.075, 0.08),
          P(GEO.box, ink, 0, -0.035, 0.098, 0.04, 0.03, 0.02),
          P(GEO.box, ink, 0.05, 0.03, 0.04, 0.05, 0.018, 0.012, null, 0, 0, -0.35),
          P(GEO.box, ink, -0.05, 0.03, 0.04, 0.05, 0.018, 0.012, null, 0, 0, 0.35),
          P(GEO.box, red, 0.05, 0.066, 0.041, 0.06, 0.016, 0.012, null, 0, 0, 0.3),
          P(GEO.box, red, -0.05, 0.066, 0.041, 0.06, 0.016, 0.012, null, 0, 0, -0.3),
          P(GEO.box, red, 0, 0.07, 0.043, 0.018, 0.05, 0.012),
        ];
        for (const s of [1, -1]) mask.push(cone(white, [s * 0.065, 0.08, 0], [s * 0.35, 1, 0], 0.11, 0.075, 0.05), cone(red, [s * 0.065, 0.085, 0.014], [s * 0.35, 1, 0], 0.08, 0.045, 0.03));
        return [...base(), ...place(mask, 0.215, 0.19, 0.05, 0.15, 1.25, -0.25)];
      },
      // geta: a wooden sole on two teeth under white socks, the thong over the toes in the obi's colour
      shin(c, base) {
        const wood = 0xa8743f;
        return [
          ...base(),
          P(GEO.box, wood, 0, -0.458, 0.05, 0.17, 0.03, 0.32, { top: tone(wood, 1.15) }),
          P(GEO.box, tone(wood, 0.78), 0, -0.49, -0.045, 0.16, 0.04, 0.045),
          P(GEO.box, tone(wood, 0.78), 0, -0.49, 0.15, 0.16, 0.04, 0.045),
          P(GEO.box, c.sash, 0, -0.42, 0.15, 0.176, 0.018, 0.028),
        ];
      },
    },
  ],

  scrawl: [
    {
      id: 'blueprint',
      name: 'Blueprint',
      blurb: 'Drafted, not doodled: white lines on blueprint paper ruled into a grid, a little house drawn on his chest, and a pencil in his fist instead of a crayon.',
      look: { body: 0x1f4f9a, skin: 0x2a5cab, trim: 0xeaf2ff, legs: 0xeaf2ff, boots: 0x2a5cab, accent: 0x8fd3ff, hair: 0xdde9ff, rule: 0x4a7cc8, card: 0x1f4f9a },
      // his hips are paper too (the hero's own are ink, the colour of the legs, which here are white lines)
      pelvis(c) {
        return [T(tone(c.body, 0.82), 0, 0.02, 0, 0.36, 0.42, 0.2, 0.24, 0.27)];
      },
      // the star comes off: lines down the front and back square his rule lines off into a grid,
      // and a house is drawn over them
      torso(c, base) {
        const p = without(base(), 'star');
        // (one line from the waist to the top: the chest's two slopes are near enough the same)
        const front = chestFront;
        for (const x of [-0.13, -0.045, 0.04]) {
          for (const side of [1, -1]) p.push(bar(c.rule, [x, 0.01, side * (front(0.01) + 0.004)], [x, 0.488, side * (front(0.488) + 0.004)], 0.012, 0.004));
        }
        const line = (a, b) => bar(c.trim, [a[0], a[1], front(a[1]) + 0.009], [b[0], b[1], front(b[1]) + 0.009], 0.015, 0.008);
        const H = [[-0.165, 0.29], [-0.045, 0.29], [-0.045, 0.385], [-0.165, 0.385]];
        for (let i = 0; i < 4; i++) p.push(line(H[i], H[(i + 1) % 4]));
        p.push(line(H[3], [-0.105, 0.45]), line([-0.105, 0.45], H[2]), line([-0.12, 0.29], [-0.12, 0.345]), line([-0.12, 0.345], [-0.09, 0.345]), line([-0.09, 0.345], [-0.09, 0.29]));
        return p;
      },
      // a yellow pencil held like the crayon was, sharpened to a point, the eraser at the back
      crayon() {
        return [
          P(GEO.cyl6, 0xf2c230, 0, 0, 0.07, 0.08, 0.42, 0.08, { shade: [0.9, 1.1] }, Math.PI / 2),
          P(GEO.cone, 0xe9c48e, 0, 0, 0.335, 0.08, 0.11, 0.08, null, Math.PI / 2),
          P(GEO.cone, 0x34343e, 0, 0, 0.3715, 0.027, 0.037, 0.027, null, Math.PI / 2),
          P(GEO.cyl, 0xb8c0cc, 0, 0, -0.16, 0.086, 0.05, 0.086, null, Math.PI / 2),
          P(GEO.cyl, 0xf08aa8, 0, 0, -0.21, 0.078, 0.06, 0.078, null, Math.PI / 2),
        ];
      },
    },
  ],

  kai: [
    {
      id: 'aloha',
      name: 'Aloha',
      blurb: 'Off the ice and onto the north shore: an open shirt the colour of coral, sun-bleached hair, shades, a lei, and an old wooden longboard with a stripe down it.',
      look: { body: 0xff7a5c, trim: 0xfff3d6, skin: 0xc68a5a, boots: 0xc68a5a, shirt: 0xc68a5a, legs: 0x1b8c84, accent: 0xffd24a, hair: 0xf0cd74, board: 0xcf9356, card: 0xff7a5c },
      // shades: two lenses darker at the top, a bridge, and the arms back to his ears
      head(c, base) {
        const frame = 0x16161c;
        const p = base();
        for (const s of [1, -1]) p.push(P(GEO.box, frame, s * 0.085, 0.202, 0.181, 0.105, 0.072, 0.02, { top: 0x3b4466 }), P(GEO.box, frame, s * 0.183, 0.215, 0.085, 0.014, 0.022, 0.19));
        p.push(P(GEO.box, frame, 0, 0.222, 0.182, 0.07, 0.02, 0.016));
        return p;
      },
      // the shark's tooth comes off; a lei goes round his neck, hanging low on his chest in front,
      // and the shirt has flowers on it
      torso(c, base) {
        const p = without(base(), 'tooth');
        const FLOWERS = [0xff5fa0, 0xffd84a, 0xfff7ee, 0xff8c3a, 0xff5fa0, 0xffd84a, 0xfff7ee];
        [0, 32, -32, 64, -64, 100, -100].forEach((deg, i) => {
          const a = (deg * Math.PI) / 180;
          const y = 0.53 - Math.cos(a) * 0.11;
          p.push(P(GEO.oct, FLOWERS[i], Math.sin(a) * 0.165, y, Math.cos(a) * (chestFront(y) + 0.025), 0.1, 0.1, 0.1, null, 0.3, a, 0.4));
        });
        // (on the jacket's front panels, and on its back)
        for (const [x, y, z] of [[0.21, 0.36, 0.178], [0.19, 0.18, 0.178], [-0.22, 0.27, 0.178], [0.12, 0.38, -0.172], [-0.1, 0.2, -0.167]]) p.push(P(GEO.oct, x > 0 === z > 0 ? 0xfff3d6 : 0xffd24a, x, y, z, 0.075, 0.075, 0.03));
        return p;
      },
      // a wooden longboard: a deck with a round nose and a round tail, a red stripe down the
      // middle between two cream ones, and its fin. As wide as the ice board, so his hand still
      // finds its rail
      board(c) {
        const wood = c.board;
        const sh = { shade: [0.85, 1.1] };
        return [
          P(GEO.box, wood, 0, 0, 0, 0.44, 0.055, 0.86, sh),
          P(GEO.cyl, wood, 0, 0, 0.43, 0.44, 0.055, 0.56, sh),
          P(GEO.cyl, wood, 0, 0, -0.43, 0.44, 0.055, 0.34, sh),
          P(GEO.box, 0xd8402e, 0, 0.029, 0.04, 0.05, 0.006, 1.26),
          P(GEO.box, c.trim, 0.045, 0.029, 0.04, 0.018, 0.006, 1.2),
          P(GEO.box, c.trim, -0.045, 0.029, 0.04, 0.018, 0.006, 1.2),
          P(GEO.cone4, tone(wood, 0.7), 0, -0.1, -0.4, 0.03, 0.13, 0.12, null, Math.PI),
        ];
      },
    },
  ],

  snik: [
    {
      id: 'royalswine',
      name: 'Royal Swine',
      blurb: 'Snik crowned himself. A velvet hood with gold sewn on it, a tin crown, a gilded blowpipe, and Tusk scrubbed pink with his tusks capped in gold and a crimson saddle.',
      look: { skin: 0x7fc06a, body: 0x5a2a7a, leather: 0xc9a24a, accent: 0xffd24a, trim: 0xf6e3a0, legs: 0x2e2448, boots: 0xc9a24a, hog: 0xeea49a, bristle: 0xf4e6c4, bristleTip: 0xfffaf0, tusk: 0xffd24a, snout: 0xe0787a, hoof: 0x5a3a3a, saddle: 0x8a2440, card: 0x7a3a9a },
      // a tin crown on the hood, a ruby on its front
      head(c, base) {
        const tin = 0xd9c27a;
        const p = [...base(), P(GEO.cyl, tin, 0, 0.445, -0.05, 0.25, 0.06, 0.25, { glow: 0.2 })];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          p.push(cone(tin, [Math.sin(a) * 0.11, 0.47, -0.05 + Math.cos(a) * 0.11], [Math.sin(a) * 0.15, 1, Math.cos(a) * 0.15], 0.09, 0.05, 0.03, { glow: 0.2 }));
        }
        p.push(P(GEO.oct, 0xe0203a, 0, 0.45, 0.08, 0.05, 0.06, 0.03, { glow: 1.2 }));
        return p;
      },
    },
  ],

  dusty: [
    {
      id: 'starranger',
      name: 'Star Ranger',
      blurb: 'Rides the range between the stars: a white flight duster, moon boots, a visor that glows under the brim, a marshal’s star and spurs that spark.',
      look: { body: 0xe6ebf2, trim: 0x2c3344, legs: 0x39435e, boots: 0xe6ebf2, accent: 0x3fe6ff, metal: 0xd6dee9, leather: 0x56607a, card: 0x3fa8d8 },
      // the bandana comes off: a visor glows across his eyes, a light runs round the hat band and a mic sits at his jaw
      head(c, base) {
        const p = without(base(), 'bandana');
        p.push(
          P(GEO.box, 0x1b2030, 0, 0.207, 0.172, 0.35, 0.085, 0.03),
          P(GEO.box, c.accent, 0, 0.207, 0.184, 0.32, 0.048, 0.014, { glow: 2.2 }),
          P(GEO.box, tone(c.skin, 0.88), 0, 0.14, 0.172, 0.05, 0.06, 0.035),
          P(GEO.box, tone(c.skin, 0.62), 0, 0.075, 0.16, 0.09, 0.018, 0.02),
          P(GEO.box, c.accent, 0, 0.395, 0, 0.425, 0.018, 0.405, { glow: 1.4 }),
          P(GEO.box, 0x1b2030, 0.17, 0.12, 0.12, 0.024, 0.024, 0.12),
          P(GEO.box, c.accent, 0.17, 0.12, 0.185, 0.03, 0.03, 0.02, { glow: 1.2 }),
        );
        return p;
      },
      // a marshal's star on the left of his chest
      torso(c, base) {
        const p = base();
        const [x, y] = [0.11, 0.37];
        const z = chestFront(y) + 0.01;
        for (let i = 0; i < 5; i++) {
          const a = Math.PI / 2 + (i * 2 * Math.PI) / 5;
          p.push(cone(0xffd24a, [x + Math.cos(a) * 0.02, y + Math.sin(a) * 0.02, z], [Math.cos(a), Math.sin(a), 0], 0.075, 0.05, 0.018, { glow: 0.6 }));
        }
        p.push(P(GEO.cyl, 0xffe27a, x, y, z + 0.003, 0.06, 0.022, 0.06, { glow: 0.8 }, Math.PI / 2));
        return p;
      },
      // spurs: a strap round the back of the heel and a rowel that glows
      shin(c, base) {
        return [...base(), P(GEO.box, c.metal, 0, -0.37, -0.105, 0.17, 0.022, 0.02), P(GEO.box, c.metal, 0, -0.37, -0.14, 0.02, 0.022, 0.06), P(GEO.oct, c.accent, 0, -0.37, -0.185, 0.016, 0.08, 0.08, { glow: 1.6 })];
      },
    },
  ],

  aaron: [
    {
      id: 'steamwright',
      name: 'Steamwright',
      blurb: 'Out of uniform and down in the engine room: an oxblood leather jacket over a linen shirt, canvas trousers, a green sash, copper canisters polished to a shine and brass goggles pushed up on his brow.',
      look: { body: 0x7a2e24, trim: 0x2a1c16, legs: 0xc8b48c, boots: 0x231a15, shirt: 0xe9dcc0, sash: 0x2e5a44, metal: 0xc9874a, badge: 0xd9b25a, steel: 0x5a3a22, hair: 0x24150e, iris: 0x3fd6b8, card: 0x7a2e24 },
      // the goggles: a strap round his head over the hair, and two brass-rimmed lenses tipped up on
      // his brow, joined by a bridge
      head(c, base) {
        const p = base();
        const brass = 0xd9b25a;
        p.push(P(GEO.box, tone(c.trim, 1.3), 0, 0.355, -0.01, 0.44, 0.045, 0.4));
        for (const s of [1, -1]) {
          p.push(
            P(GEO.cyl, brass, s * 0.085, 0.36, 0.195, 0.12, 0.05, 0.12, { top: tone(brass, 1.2) }, Math.PI / 2 - 0.45),
            P(GEO.cyl, 0x9fe3ff, s * 0.085, 0.371, 0.218, 0.085, 0.012, 0.085, { glow: 0.6 }, Math.PI / 2 - 0.45),
          );
        }
        p.push(P(GEO.box, brass, 0, 0.36, 0.205, 0.05, 0.022, 0.03));
        return p;
      },
    },
  ],

  coil: [
    {
      id: 'trapeze',
      name: 'Midnight Trapeze',
      blurb: 'Top of the bill after dark: a navy leotard striped in silver and scattered with sequins, silver springs, and a white plume.',
      look: { body: 0x26346e, accent: 0xdfe6f2, trim: 0x15172a, legs: 0x15172a, boots: 0xdfe6f2, metal: 0x8e99ad, spring: 0xd6dee9, pad: 0x1b1d28, club: 0xdfe6f2, clubTip: 0x3a58c8, plume: 0xf4f8ff, card: 0x26346e },
      // sequins scattered over the leotard, catching the light
      torso(c, base) {
        const p = base();
        for (const [x, y, s] of [[0.12, 0.29, 1], [-0.1, 0.17, 1], [0.05, 0.4, 1], [-0.14, 0.38, 1], [0.15, 0.06, 1], [0.08, 0.28, -1], [-0.12, 0.12, -1], [0.02, 0.4, -1]]) {
          p.push(P(GEO.oct, 0xbfe0ff, x, y, s * (chestFront(y) + 0.006), 0.035, 0.035, 0.012, { glow: 1.4 }));
        }
        return p;
      },
    },
  ],

  bobbin: [
    {
      id: 'hex',
      name: 'Hex Doll',
      blurb: 'Made for somebody in particular: sackcloth and black yarn, a violet smock, a bone button, a heart that glows through the stitches, and pins left in where they were put.',
      look: { body: 0x4b2d6b, trim: 0xb9a47c, skin: 0xa98a5c, legs: 0x8d7548, boots: 0x1c1720, accent: 0x8fe04a, hair: 0x221c2c, patch: 0x7d6a42, patch2: 0x8fe04a, stripe: 0x2e2238, button: 0xe9dfc8, yarn: 0x8a4ad8, wood: 0x4a3524, metal: 0xe6dcc4, card: 0x4b2d6b },
      // three long pins left in the top of her head
      head(c, base) {
        const p = base();
        for (const [x, z, lean, col] of [[0.09, 0.02, -0.4, 0xd8343a], [-0.06, -0.06, 0.25, 0x8fe04a], [-0.13, 0.05, 0.6, 0xf2e8cc]]) {
          p.push(P(GEO.box, 0xcfd6de, x - Math.sin(lean) * 0.07, 0.52, z, 0.013, 0.16, 0.013, null, 0, 0, lean), P(GEO.ico, col, x - Math.sin(lean) * 0.15, 0.6, z, 0.05, 0.05, 0.05, { glow: 0.6 }));
        }
        return p;
      },
      // the heart lit from inside, and two more pins through it
      torso(c, base) {
        const p = base();
        p.push(P(GEO.oct, c.patch2, 0, 0.335, 0.194, 0.07, 0.08, 0.02, { glow: 1.6 }));
        for (const s of [1, -1]) p.push(P(GEO.box, 0xcfd6de, s * 0.04, 0.36, 0.225, 0.01, 0.01, 0.09, null, -0.3, s * 0.4), P(GEO.ico, 0xd8343a, s * 0.06, 0.375, 0.27, 0.035, 0.035, 0.035, { glow: 0.5 }));
        return p;
      },
    },
  ],

  ruckus: [
    {
      id: 'major',
      name: 'Drum Major',
      blurb: 'At the head of the parade: a scarlet tunic frogged in gold with fringed epaulettes, navy trousers, a tall black shako with a white plume, and a parade drum in royal blue.',
      look: { body: 0xb8202c, trim: 0xb8202c, stripe: 0xf2c84a, legs: 0x1f2a44, check: 0x34446a, spats: 0xf2efe6, boots: 0x16161c, accent: 0xf2c84a, hair: 0x2a1c14, straw: 0x1c1c24, band: 0xf2c84a, shell: 0x24479a, drumhead: 0xeef3fa, metal: 0xe6d28a, brass: 0xf2c84a, card: 0xb8202c },
      // the boater off, and a shako on: tall and black, a gold band and badge, a peak over the eyes and a plume
      head(c, base) {
        const p = without(base(), 'hat');
        p.push(
          P(GEO.cyl12, c.straw, 0, 0.5, 0, 0.37, 0.27, 0.37, { top: tone(c.straw, 1.6) }),
          P(GEO.cyl12, c.band, 0, 0.392, 0, 0.385, 0.04, 0.385, { glow: 0.2 }),
          P(GEO.box, c.straw, 0, 0.378, 0.2, 0.3, 0.02, 0.14, null, 0.18),
          P(GEO.oct, c.band, 0, 0.5, 0.186, 0.11, 0.13, 0.03, { glow: 0.5 }),
          P(GEO.cyl, c.band, 0, 0.655, 0.12, 0.045, 0.05, 0.045),
          T(0xf6f3ea, 0, 0.78, 0.12, 0.07, 0.13, 0.22, 0.07, 0.13, { shade: [0.85, 1.08] }),
          P(GEO.ico, 0xf6f3ea, 0, 0.9, 0.12, 0.13, 0.1, 0.13),
        );
        return p;
      },
      // no bow tie: a standing collar, bars of gold braid across the chest and a fringed epaulette on each shoulder
      torso(c, base) {
        const p = without(base(), 'bowtie');
        p.push(P(GEO.box, c.band, 0, 0.492, chestFront(0.49) - 0.02, 0.2, 0.05, 0.06, { glow: 0.2 }));
        for (const y of [0.12, 0.2, 0.28, 0.36]) p.push(P(GEO.box, c.band, 0, y, chestFront(y) + 0.016, 0.22 + (y - 0.12) * 0.25, 0.022, 0.01, { glow: 0.25 }));
        for (const s of [1, -1]) {
          p.push(P(GEO.box, c.band, s * 0.3, 0.515, 0, 0.17, 0.03, 0.2, { glow: 0.25 }));
          for (const z of [-0.07, 0, 0.07]) p.push(P(GEO.box, c.band, s * 0.375, 0.48, z, 0.02, 0.07, 0.04, { glow: 0.2 }));
        }
        return p;
      },
    },
  ],

  hush: [
    {
      id: 'opening',
      name: 'Opening Night',
      blurb: 'First night of the run: a white tailcoat with gold satin facings over a black shirt, a red rose in the buttonhole, platinum hair, and Natter in his best red suit and a gold bow tie.',
      look: { body: 0xece6da, trim: 0xc9a24a, linen: 0x1c1a24, legs: 0x2a2633, boots: 0x3a2418, accent: 0xf2e2c0, hair: 0xe9e2d0, iris: 0x3a9a7a, suit: 0xa82838, bow: 0xf2c84a, wood: 0xe0b48a, paint: 0x1c1410, monocle: 0xd6dee9, card: 0xc9a24a },
      // a red rose in the buttonhole on the left lapel, a pale silk square in the breast pocket
      // on the right, a gold watch chain across the front and a pin at the collar
      torso(c, base) {
        const p = base();
        const [x, y] = [0.12, 0.42];
        const z = chestFront(y) + 0.02;
        p.push(P(GEO.ico, 0xc8293f, x, y, z, 0.06, 0.06, 0.05, { glow: 0.2 }), P(GEO.ico, 0x8a1424, x, y + 0.004, z + 0.012, 0.03, 0.03, 0.03), P(GEO.box, 0x2f6a3a, x - 0.015, y - 0.045, z - 0.006, 0.012, 0.06, 0.012, null, 0, 0, 0.3));
        p.push(P(GEO.cone4, 0xf4d8dc, -0.12, 0.4, chestFront(0.4) + 0.01, 0.07, 0.06, 0.016));
        p.push(bar(0xf6dc8a, [-0.1, 0.2, chestFront(0.2) + 0.01], [0.0, 0.16, chestFront(0.16) + 0.012], 0.012, 0.012, { glow: 0.4 }), bar(0xf6dc8a, [0.0, 0.16, chestFront(0.16) + 0.012], [0.1, 0.2, chestFront(0.2) + 0.01], 0.012, 0.012, { glow: 0.4 }));
        p.push(P(GEO.oct, 0xfff4c8, 0.13, 0.62, 0.2, 0.035, 0.04, 0.02, { glow: 1 }));
        return p;
      },
    },
  ],
};

/** Hero `heroId`'s skin `id`, or null for the hero's own look (an unknown or empty id). */
export function skinOf(heroId, id) {
  if (!id || typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(SKINS, heroId)) return null;
  return SKINS[heroId].find((s) => s.id === id) || null;
}

/** The skins in a save, cleaned: { heroId: skinId } for every hero that wears one that exists. */
export function normalizeSkins(saved) {
  const out = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  for (const hero of Object.keys(SKINS)) {
    const id = Object.prototype.hasOwnProperty.call(saved, hero) ? saved[hero] : null;
    if (skinOf(hero, id)) out[hero] = id;
  }
  return out;
}
