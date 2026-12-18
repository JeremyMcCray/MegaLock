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
//             off the parts playermodel.js names: a crest, a satchel, the shadow on a shoulder...
//   tailAt    where the tail hangs from (chest space), when it is not where the hero's cape hangs
//   pieces    (c) => things that move on their own, hung from the figure's joints as gear is
//             (gear.js): { bone, at, rot, parts, anim(obj, time), trail }
// Which skin each hero wears is kept in the save (main.js: skinFor); '' is the hero's own look.

import * as THREE from 'three';
import { GEO, P, T, lathe } from './geo.js';

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const tone = (hex, k) => _c.set(hex).multiplyScalar(k).getHex();
const lerp = (a, b, k) => a + (b - a) * k;

/** A part stretched from point a to point b: its height along the line, `w` wide and `d` deep. */
function along(geo, color, a, b, w, d, opt = null) {
  _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _v.length();
  _e.setFromQuaternion(_q.setFromUnitVectors(UP, _v.normalize()));
  return P(geo, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, opt, _e.x, _e.y, _e.z);
}
const bar = (color, a, b, w, d, opt) => along(GEO.box, color, a, b, w, d, opt);
const blob = (color, a, b, w, d, opt) => along(GEO.ico, color, a, b, w, d, opt);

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

/**
 * A flat shape cut out of a board: `pts` are [x, y] corners going anticlockwise round a convex
 * outline (seen from the front), and the board runs from z0 at the back to z1 at the front.
 */
function prism(color, pts, z0, z1, opt = null) {
  const v = [];
  const n = pts.length;
  for (let i = 1; i < n - 1; i++) v.push(...pts[0], z1, ...pts[i], z1, ...pts[i + 1], z1, ...pts[0], z0, ...pts[i + 1], z0, ...pts[i], z0);
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    v.push(...a, z0, ...b, z0, ...b, z1, ...a, z0, ...b, z1, ...a, z1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  return P(g, color, 0, 0, 0, 1, 1, 1, opt);
}
/** The same outline the other side of x = 0 (still anticlockwise). */
const flipX = (pts) => pts.map(([x, y]) => [-x, y]).reverse();

/** The parts without those playermodel.js named. */
const without = (parts, ...names) => parts.filter((p) => !names.includes(p.userData.part));

// How far forward the front of a chest is at a height (chest space): the two tapered boxes every
// outfit starts from, 0..0.2 and 0.195..0.495 high (playermodel.js: torsoParts)
const chestFront = (y) => (y < 0.195 ? 0.25 + 0.03 * (y / 0.2) : 0.28 + 0.05 * ((y - 0.195) / 0.3)) / 2;

// ---------------------------------------------------------------------------------------- the skins

export const SKINS = {
  rook: [
    {
      id: 'checkmate',
      name: 'Checkmate',
      blurb: 'The white rook off a tournament board: ivory plate over ebony cloth, a castle turret for a helm and a checkered cape.',
      look: { body: 0x2c2c34, trim: 0x17171c, metal: 0xefe6d0, accent: 0x2c2c34, legs: 0x26262d, boots: 0xe2d8bf, card: 0xd6ccb2 },
      // the crest comes off; in its place a turret flares out of the top of the helm, with
      // battlements round its rim: a merlon on each corner and one in the middle of each side
      head(c, base) {
        const p = without(base(), 'crest');
        const lit = tone(c.metal, 1.1);
        p.push(
          P(GEO.box, c.trim, 0, 0.432, -0.005, 0.372, 0.02, 0.372),
          T(c.metal, 0, 0.48, -0.005, 0.36, 0.48, 0.09, 0.36, 0.48, { top: lit }),
          P(GEO.box, c.trim, 0, 0.528, -0.005, 0.49, 0.018, 0.49),
        );
        for (const x of [-1, 0, 1]) {
          for (const z of [-1, 0, 1]) {
            if (x || z) p.push(P(GEO.box, c.metal, x * 0.19, 0.585, -0.005 + z * 0.19, x ? 0.1 : 0.12, 0.1, z ? 0.1 : 0.12, { top: lit }));
          }
        }
        return p;
      },
      // his cape in ebony, ivory squares laid over the back of it
      tail(c) {
        const p = [T(c.accent, 0, -0.31, -0.02, 0.54, 0.4, 0.62, 0.03, 0.04, { shade: [0.72, 1.05] }), P(GEO.box, c.trim, 0, -0.6, -0.02, 0.546, 0.04, 0.036)];
        const rows = 4;
        const h = 0.56 / rows;
        for (let r = 0; r < rows; r++) {
          const y = -0.015 - h * (r + 0.5);
          const w = lerp(0.4, 0.54, -y / 0.62) / 3;
          const k = lerp(1.05, 0.72, -y / 0.62);
          for (let col = 0; col < 3; col++) if ((r + col) % 2 === 0) p.push(P(GEO.box, c.metal, (col - 1) * w, y, -0.046, w * 0.96, h * 0.96, 0.008, { shade: [k, k] }));
        }
        return p;
      },
    },
  ],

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

  volt: [
    {
      id: 'windup',
      name: 'Wind-Up',
      blurb: 'A tin toy from the back of the cupboard: pressed-tin plates, a dial on his chest, lamps for eyes and a key in his back that never stops turning.',
      look: { body: 0xc3c9d2, trim: 0xffcf3a, skin: 0xb6bdc8, legs: 0xb0b8c4, boots: 0xd23c2c, metal: 0x8e99ad, card: 0xd23c2c },
      // a grille for a mouth, and rivets at the corners of the face
      head(c, base) {
        const p = base();
        for (const y of [0.05, 0.08, 0.11]) p.push(P(GEO.box, 0x2a2d3a, 0, y, 0.162, 0.16, 0.014, 0.02));
        for (const [x, y] of [[0.14, 0.33], [-0.14, 0.33], [0.14, 0.035], [-0.14, 0.035]]) p.push(P(GEO.box, tone(c.skin, 1.2), x, y, 0.163, 0.026, 0.026, 0.02));
        return p;
      },
      // the gauges and the battery pack come off: a dial in a red rim on his chest, and the key
      // (a piece of its own, so it can turn) goes in his back
      torso(c, base) {
        const p = without(base(), 'gauges', 'pack');
        const red = 0xd23c2c;
        const z = chestFront(0.35);
        p.push(
          P(GEO.cyl, red, 0, 0.35, z + 0.008, 0.25, 0.03, 0.25, null, Math.PI / 2),
          P(GEO.cyl, 0xf4efe0, 0, 0.35, z + 0.02, 0.2, 0.012, 0.2, null, Math.PI / 2),
          bar(0x1b1e26, [0, 0.35, z + 0.029], [0.06, 0.392, z + 0.029], 0.014, 0.006),
          P(GEO.box, red, 0, 0.35, z + 0.03, 0.026, 0.026, 0.008),
        );
        for (const [x, y] of [[0.15, 0.46], [-0.15, 0.46], [0.15, 0.24], [-0.15, 0.24]]) p.push(P(GEO.box, tone(c.body, 1.18), x, y, chestFront(y) + 0.006, 0.026, 0.026, 0.014));
        return p;
      },
      pieces() {
        const brass = 0xe0b04a;
        const lobe = (s) => P(GEO.cyl, brass, s * 0.095, 0, -0.17, 0.15, 0.03, 0.15, { shade: [0.85, 1.12] }, Math.PI / 2);
        return [
          {
            bone: 'chest',
            at: [0, 0.3, -0.15],
            parts: [P(GEO.cyl, tone(brass, 0.75), 0, 0, -0.08, 0.05, 0.16, 0.05, null, Math.PI / 2), P(GEO.cyl, brass, 0, 0, -0.02, 0.1, 0.03, 0.1, null, Math.PI / 2), P(GEO.box, brass, 0, 0, -0.17, 0.08, 0.06, 0.04), lobe(1), lobe(-1)],
            // it turns while he goes, and keeps on turning when he stops
            anim: (o, t) => (o.rotation.z = t * 2.2),
          },
        ];
      },
    },
  ],

  juno: [
    {
      id: 'redfox',
      name: 'Red Fox',
      blurb: 'Sly as they come: a russet hood with the ears left on, a white ruff, black paws, and a brush of a tail that streams out behind her at a run.',
      look: { body: 0xd9692b, trim: 0x5a3220, accent: 0xf8f1e4, legs: 0x3a2b26, boots: 0x231a17, hair: 0xb8501f, card: 0xd9692b },
      // the tail hangs from the small of the back, not the shoulders, and swings as a cape does
      tailAt: [0, 0.06, -0.13],
      // the point of the hood comes off; the ears stand up from its crown, white inside, black at the tips
      head(c, base) {
        const p = without(base(), 'peak');
        for (const s of [1, -1]) {
          const root = [s * 0.1, 0.45, -0.01];
          const dir = [s * 0.3, 1, -0.05];
          _v.fromArray(dir).normalize();
          const tip = [root[0] + _v.x * 0.15, root[1] + _v.y * 0.15, root[2] + _v.z * 0.15];
          p.push(cone(c.body, root, dir, 0.22, 0.15, 0.08), cone(c.accent, [root[0], root[1] + 0.005, root[2] + 0.028], dir, 0.16, 0.085, 0.03), cone(c.boots, tip, dir, 0.07, 0.055, 0.03));
        }
        return p;
      },
      // the brush: from a narrow root it fills out and ends in a white tip, held out behind her
      tail(c) {
        return [blob(c.body, [0, 0.03, 0.03], [0, -0.13, -0.2], 0.14, 0.13), blob(c.body, [0, -0.07, -0.12], [0, -0.33, -0.44], 0.3, 0.27, { shade: [0.85, 1.05] }), blob(c.accent, [0, -0.28, -0.38], [0, -0.42, -0.6], 0.2, 0.19)];
      },
    },
  ],

  moss: [
    {
      id: 'toadstool',
      name: 'Toadstool',
      blurb: 'Grew where he sat too long: a spotted red cap for a hat, a robe the colour of its stalk, a glowing mushroom on his belt and spores on the air round him.',
      look: { body: 0xdcc8a0, trim: 0xa8372b, legs: 0x7a5a3e, boots: 0x5a3e2a, hair: 0xf2eee2, cap: 0xd23b2e, card: 0xd23b2e },
      // the straw hat comes off and a toadstool's cap goes on: a dome turned on a lathe (cut in
      // twelve, so it is faceted like the rest of him), cream gills underneath and white warts on top
      head(c, base) {
        const p = without(base(), 'hat');
        const dome = lathe([[0.47, 0, 0], [0.465, 0.06, 0], [0.42, 0.14, 0], [0.33, 0.21, 0], [0.19, 0.26, 0], [0, 0.28, 0]], 12);
        const gills = lathe([[0, 0, 0], [0.47, 0, 0]], 12);
        p.push(P(dome, c.cap, 0, 0.36, 0, 1, 1, 1, { shade: [0.82, 1.08] }), P(gills, 0xf1e6cf, 0, 0.36, 0, 1, 1, 1));
        for (const [r, y, deg, size] of TOADSTOOL_SPOTS) {
          const a = (deg * Math.PI) / 180;
          p.push(P(GEO.ico, 0xfbf6ea, Math.cos(a) * r, 0.36 + y, Math.sin(a) * r, size, size * 0.8, size));
        }
        return p;
      },
      // the gourd comes off the belt; a mushroom that glows hangs there on a cord instead
      torso(c, base) {
        const p = without(base(), 'gourd');
        p.push(P(GEO.box, 0x5a4636, 0.27, 0.05, 0.07, 0.018, 0.07, 0.018), P(GEO.cyl6, 0xf1e6cf, 0.27, -0.06, 0.07, 0.07, 0.11, 0.07), P(GEO.ico, 0x8ff0c8, 0.27, 0.0, 0.07, 0.19, 0.1, 0.19, { glow: 1.6 }));
        return p;
      },
      // spores drifting up off the cap
      pieces() {
        return [{ bone: 'head', at: [0, 0.6, 0], parts: [], trail: { at: [0, 0, 0], color: 0xf4eeb0, rate: 3, rise: 0.35, life: 1.2, size: 0.09 } }];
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

  kiln: [
    {
      id: 'lantern',
      name: 'Jack-o’-Lantern',
      blurb: 'The furnace burned down to a candle in a pumpkin: a carved grin lit from inside, a stalk for a crown, a patched coat and embers drifting up off him.',
      look: { body: 0x3e2f4f, trim: 0xffa23a, legs: 0x2b2432, boots: 0x1f1a24, accent: 0x6fae3a, metal: 0x5b5366, pumpkin: 0xf08a24, card: 0xf08a24 },
      // a pumpkin for a head: turned on a lathe in eight, so it has ribs, turned so one rib's face
      // looks straight ahead; the eyes, nose and grin are cut through it and glow, two teeth left
      // standing in the grin; a stalk on top with a curl of vine and a leaf
      head(c) {
        const pk = c.pumpkin;
        const fire = 0xffc23a;
        const lit = { glow: 2.4 };
        const body = lathe([[0, 0.03, 0], [0.12, 0.035, 0], [0.2, 0.07, 0], [0.235, 0.15, 0], [0.235, 0.24, 0], [0.205, 0.32, 0], [0.13, 0.37, 0], [0.04, 0.378, 0], [0, 0.362, 0]], 8);
        const eye = [[0.02, 0.24], [0.085, 0.24], [0.055, 0.302]];
        const end = [[-0.09, 0.075], [-0.03, 0.105], [-0.02, 0.16], [-0.09, 0.13]];
        return [
          P(body, pk, 0, 0, 0, 1, 1, 1, { shade: [0.72, 1.06] }, 0, Math.PI / 8, 0),
          prism(fire, eye, 0.17, 0.212, lit),
          prism(fire, flipX(eye), 0.17, 0.212, lit),
          prism(fire, [[-0.022, 0.18], [0.022, 0.18], [0, 0.214]], 0.18, 0.226, lit),
          prism(fire, [[-0.082, 0.075], [0.082, 0.075], [0.082, 0.13], [-0.082, 0.13]], 0.16, 0.206, lit),
          ...place([prism(fire, end, 0.16, 0.206, lit)], 0, 0, 0, 0, Math.PI / 4, 0),
          ...place([prism(fire, flipX(end), 0.16, 0.206, lit)], 0, 0, 0, 0, -Math.PI / 4, 0),
          P(GEO.box, pk, 0.032, 0.117, 0.2, 0.028, 0.03, 0.03),
          P(GEO.box, pk, -0.032, 0.088, 0.2, 0.028, 0.03, 0.03),
          P(GEO.cyl6, 0x6a7a2e, 0.005, 0.415, 0, 0.065, 0.12, 0.065, null, 0.12, 0, -0.18),
          bar(c.accent, [0.02, 0.44, 0.005], [0.085, 0.465, 0.04], 0.018, 0.018),
          bar(c.accent, [0.085, 0.465, 0.04], [0.115, 0.435, 0.08], 0.018, 0.018),
          P(GEO.cone4, c.accent, -0.075, 0.385, 0.04, 0.1, 0.03, 0.065, null, 0, 0.5, 0),
        ];
      },
      // the gauges come off his chest: a kerchief at the neck and two patches sewn on in their place
      torso(c, base) {
        const p = without(base(), 'gauges');
        const z = chestFront(0.32);
        p.push(
          P(GEO.box, c.accent, 0, 0.5, 0, 0.38, 0.075, 0.33),
          P(GEO.cone4, c.accent, 0.02, 0.43, chestFront(0.43) + 0.01, 0.13, 0.12, 0.025, null, Math.PI, 0, 0.15),
          P(GEO.box, 0x7a6a3a, 0.09, 0.32, z + 0.004, 0.1, 0.1, 0.012, null, 0, 0, 0.12),
          P(GEO.box, 0x4f6a7a, -0.1, 0.22, chestFront(0.22) + 0.004, 0.09, 0.085, 0.012, null, 0, 0, -0.1),
        );
        for (const [x, y] of [[0.09, 0.37], [0.09, 0.27], [0.04, 0.32], [0.14, 0.32]]) p.push(P(GEO.box, 0x1b1820, x, y, z + 0.012, x === 0.09 ? 0.04 : 0.012, x === 0.09 ? 0.012 : 0.04, 0.006));
        return p;
      },
      // embers drifting up out of the top of the pumpkin
      pieces() {
        return [{ bone: 'head', at: [0, 0.4, 0], parts: [], trail: { at: [0, 0, 0], color: 0xffa23a, rate: 2.5, run: 0.25, rise: 0.9, life: 0.7, size: 0.08 } }];
      },
    },
  ],

  nyx: [
    {
      id: 'lunamoth',
      name: 'Luna Moth',
      blurb: 'Drawn to the light it hunts: great lime-green wings with long trailing tails and eyespots, feathered antennae out of a cream cowl and a ruff of white fuzz.',
      look: { body: 0xe9ecd8, trim: 0x8b4f86, accent: 0xfff2a8, legs: 0x7d6a86, boots: 0x4a3a52, hair: 0xfaf7ee, wing: 0xb6e37e, card: 0xa6d86e },
      // the point of the cowl comes off; feathered antennae fan out of it
      head(c, base) {
        const p = without(base(), 'peak');
        const plume = 0xc9a85a;
        for (const s of [1, -1]) p.push(bar(tone(plume, 0.7), [s * 0.06, 0.44, 0.06], [s * 0.26, 0.66, 0.15], 0.016, 0.016), blob(plume, [s * 0.09, 0.47, 0.08], [s * 0.31, 0.71, 0.17], 0.105, 0.022));
        return p;
      },
      // the quiver comes off his back (the wings are there); a ruff of white fuzz round his neck
      torso(c, base) {
        return [...without(base(), 'quiver'), P(GEO.ico, c.hair, 0, 0.53, 0.0, 0.58, 0.2, 0.5, { shade: [0.9, 1.05] })];
      },
      // the cape becomes the moth's furred body down his back, between the wings
      tail(c) {
        return [P(GEO.ico, c.hair, 0, -0.1, -0.02, 0.16, 0.26, 0.13), P(GEO.ico, tone(c.wing, 0.85), 0, -0.32, -0.03, 0.11, 0.24, 0.1)];
      },
      // and the wings, each a piece of its own so they can beat: a broad forewing edged in purple,
      // a hindwing with a long trailing tail, and an eyespot on each, through to both faces
      pieces(c) {
        const wing = (s) => ({
          bone: 'tail',
          at: [s * 0.04, -0.02, -0.02],
          rot: [0, s * 0.5, 0],
          parts: [
            P(GEO.oct, c.wing, s * 0.32, 0.08, 0, 0.7, 0.44, 0.022, { shade: [0.85, 1.08] }, 0, 0, s * 0.32),
            bar(c.trim, [s * 0.03, 0.15, -0.003], [s * 0.64, 0.26, -0.003], 0.04, 0.03),
            P(GEO.oct, tone(c.wing, 0.95), s * 0.21, -0.24, 0.004, 0.42, 0.46, 0.022, null, 0, 0, -s * 0.35),
            cone(tone(c.wing, 0.92), [s * 0.27, -0.38, 0.004], [s * 0.3, -1, 0], 0.5, 0.11, 0.022),
            P(GEO.oct, 0xf6d860, s * 0.34, 0.08, 0, 0.13, 0.13, 0.034),
            P(GEO.oct, 0x6a3a5a, s * 0.34, 0.08, 0, 0.065, 0.065, 0.04),
            P(GEO.oct, 0xf6d860, s * 0.23, -0.25, 0.004, 0.1, 0.1, 0.034),
            P(GEO.oct, 0x6a3a5a, s * 0.23, -0.25, 0.004, 0.05, 0.05, 0.04),
          ],
          // swept back, beating slowly
          anim: (o, t) => (o.rotation.y = s * (0.5 + 0.18 * Math.sin(t * 2.6))),
        });
        return [wing(1), wing(-1)];
      },
    },
  ],
};

// where the warts sit on the toadstool's cap: how far out from its middle, how high above its rim,
// round which way (degrees; 90 is straight ahead) and how big
const TOADSTOOL_SPOTS = [
  [0.425, 0.105, 55, 0.085],
  [0.425, 0.105, 125, 0.075],
  [0.345, 0.195, 90, 0.1],
  [0.42, 0.11, 205, 0.08],
  [0.42, 0.11, 335, 0.09],
  [0.33, 0.2, 265, 0.085],
  [0.2, 0.255, 20, 0.075],
  [0.2, 0.255, 160, 0.07],
];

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
