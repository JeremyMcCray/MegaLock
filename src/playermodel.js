// Procedural low-poly hero: a jointed figure (hips, chest, head, shoulders, elbows, knees, and a
// cape or scarf) built from tapered boxes and posed every frame from the movement state.
// Characters differ by palette, headgear and the kit they carry (CHARACTERS[].look in data.js),
// and each can wear a skin instead of its own look (skins.js).
// Every weapon the hero holds is worn on the figure as well (gear.js).

import * as THREE from 'three';
import { GEO, P, T, merge } from './geo.js';
import { lit, hooks, GLOW_ATTR, RIM, HEADLIGHT, SEE_THROUGH } from './gfx.js';
import { clamp, lerp } from './util.js';
import { gearPieces } from './gear.js';
import { skinOf } from './skins.js';

const HIP = 0.88; // hip joint height when standing
const THIGH = 0.42;
const _c = new THREE.Color();
const _v = new THREE.Vector3();
const tone = (hex, k) => _c.set(hex).multiplyScalar(k).getHex();

// a look's own colours carry through, for a skin's parts that use them (skins.js)
function palette(look) {
  return {
    ...look,
    body: look.body,
    bodyLt: tone(look.body, 1.2),
    bodyDk: tone(look.body, 0.74),
    trim: look.trim,
    skin: look.skin,
    legs: look.legs || tone(look.body, 0.55),
    boots: look.boots || 0x5a4636,
    hair: look.hair || 0x3a2a22,
    accent: look.accent || look.trim,
    metal: look.metal || 0xaab6c6,
    leather: look.leather || 0x8a5a2b,
    eye: 0x1b1e26,
    shirt: look.shirt === undefined ? null : look.shirt, // worn under an open jacket (Shank)
    rule: look.rule || 0x8fb0e6, // the rule lines on Scrawl's paper
    board: look.board || 0xa9ecff, // Kai's crystal surfboard
  };
}

/** Parts with a name, so that a skin can take them off (skins.js: without). */
function named(name, ...parts) {
  for (const p of parts) p.userData.part = name;
  return parts;
}

// Everything below is built facing +Z, in metres, around the joint it hangs from.

function pelvisParts(c, kind) {
  const p = [T(c.legs, 0, 0.02, 0, 0.36, 0.42, 0.2, 0.24, 0.27)];
  // tunics and coats flare out over the hips
  if (kind === 'helm' || kind === 'hood' || kind === 'hat') p.push(T(kind === 'helm' ? c.accent : c.bodyDk, 0, 0.01, 0, 0.5, 0.44, 0.16, 0.34, 0.29, { shade: [0.8, 1] }));
  // the long coat is closed to the hip in front; the rest of its skirt hangs from the tail
  if (kind === 'fringe') p.push(T(c.body, 0, -0.02, 0.01, 0.5, 0.44, 0.22, 0.33, 0.29, { shade: [0.8, 1] }));
  // the school jacket comes down just over the hips
  if (kind === 'spiky') p.push(T(c.body, 0, 0.0, 0.005, 0.45, 0.42, 0.16, 0.31, 0.29, { shade: [0.8, 1] }));
  // board shorts: a waistband with its drawstring hanging, a stripe down either side
  if (kind === 'shaggy') {
    p.push(P(GEO.box, tone(c.legs, 0.8), 0, 0.09, 0, 0.4, 0.06, 0.27), P(GEO.box, c.trim, 0.025, 0.04, 0.138, 0.014, 0.08, 0.01), P(GEO.box, c.trim, -0.025, 0.035, 0.138, 0.014, 0.07, 0.01));
    for (const s of [1, -1]) p.push(P(GEO.box, c.accent, s * 0.197, -0.03, 0, 0.012, 0.3, 0.12));
  }
  return p;
}

function torsoParts(c, kind) {
  const open = c.shirt !== null; // the jacket is off: the torso is the shirt
  const slim = SLIM[kind] || 0;
  const p = [
    T(open ? tone(c.shirt, 0.8) : c.bodyDk, 0, 0.1, 0, 0.38 - slim, 0.43 - slim, 0.2, 0.25, 0.28),
    T(open ? tone(c.shirt, 0.92) : c.body, 0, 0.345, 0, 0.43 - slim, 0.58 - slim * 2, 0.3, 0.28, 0.33, { top: open ? c.shirt : c.bodyLt }),
    P(GEO.box, tone(c.skin, 0.86), 0, 0.53, 0, 0.15, 0.1, 0.15),
  ];
  // the belt and its buckle, unless a jacket is buttoned down over them or there is no belt to draw
  if (kind !== 'spiky' && kind !== 'scribble' && kind !== 'shaggy') p.push(P(GEO.box, kind === 'cap' ? 0x3a3f4c : c.trim, 0, 0.015, 0, 0.44, 0.075, 0.3), P(GEO.box, 0xe9e2c6, 0, 0.015, 0.152, 0.09, 0.085, 0.02));
  switch (kind) {
    case 'helm': // breastplate and crest badge (his cleaver hangs at the hip: gear.js)
      p.push(
        T(c.metal, 0, 0.36, 0.035, 0.36, 0.5, 0.26, 0.24, 0.29, { top: tone(c.metal, 1.15) }),
        P(GEO.oct, c.trim, 0, 0.38, 0.186, 0.13, 0.15, 0.04),
        P(GEO.box, c.trim, 0, 0.498, 0, 0.4, 0.035, 0.3),
      );
      break;
    case 'cap': // zip-up jacket, scarf, satchel on a strap
      p.push(
        P(GEO.box, 0xf2efe6, 0, 0.3, 0.158, 0.03, 0.38, 0.02),
        P(GEO.box, c.accent, 0, 0.535, 0, 0.3, 0.1, 0.3),
        P(GEO.box, c.leather, 0, 0.3, 0, 0.07, 0.66, 0.36, null, 0, 0, 0.72),
        ...named(
          'satchel',
          P(GEO.box, tone(c.leather, 1.15), -0.26, 0.03, -0.1, 0.14, 0.26, 0.3),
          P(GEO.box, tone(c.leather, 0.8), -0.335, 0.09, -0.1, 0.02, 0.15, 0.31),
          P(GEO.box, 0xf2efe6, -0.25, 0.175, -0.1, 0.08, 0.05, 0.2),
        ),
      );
      break;
    case 'antenna': // gauges on the chest, a battery pack on the back
      p.push(
        ...named(
          'gauges',
          P(GEO.box, 0x2a2d3a, 0, 0.36, 0.158, 0.27, 0.16, 0.03),
          P(GEO.box, c.trim, -0.05, 0.36, 0.176, 0.11, 0.05, 0.012, { glow: 1.6 }),
          P(GEO.box, 0xff5a4a, 0.08, 0.38, 0.176, 0.04, 0.04, 0.012, { glow: 1.2 }),
        ),
        P(GEO.box, c.bodyLt, 0, 0.5, -0.02, 0.4, 0.07, 0.3),
        ...named(
          'pack',
          P(GEO.box, c.metal, 0, 0.33, -0.23, 0.36, 0.36, 0.16, { shade: [0.8, 1.1] }),
          P(GEO.cyl, c.trim, 0.09, 0.35, -0.32, 0.1, 0.28, 0.1, { glow: 1.3 }),
          P(GEO.cyl, c.trim, -0.09, 0.35, -0.32, 0.1, 0.28, 0.1, { glow: 1.3 }),
        ),
        P(GEO.torus, 0xd9843a, 0, 0.54, -0.23, 0.22, 0.22, 0.22, null, Math.PI / 2),
      );
      break;
    case 'hood': // cowl, bandolier, quiver over the right shoulder
      p.push(
        T(c.bodyDk, 0, 0.475, 0, 0.64, 0.5, 0.1, 0.38, 0.3),
        P(GEO.box, c.trim, 0, 0.3, 0, 0.07, 0.6, 0.36, null, 0, 0, -0.72),
        ...named(
          'quiver',
          P(GEO.cyl, tone(c.trim, 0.85), -0.13, 0.36, -0.25, 0.13, 0.5, 0.13, null, 0, 0, 0.35),
          P(GEO.box, c.accent, -0.25, 0.69, -0.25, 0.03, 0.15, 0.07, null, 0, 0, 0.35),
          P(GEO.box, c.accent, -0.215, 0.67, -0.29, 0.03, 0.15, 0.07, null, 0, 0.8, 0.35),
          P(GEO.box, c.accent, -0.275, 0.66, -0.21, 0.03, 0.15, 0.07, null, 0, -0.6, 0.35),
        ),
        P(GEO.box, c.trim, 0.2, 0.0, 0.12, 0.12, 0.12, 0.08),
      );
      break;
    case 'pomp': // greaser: broad shoulders under a tight shirt, the jacket hooked over the left one
      p.push(
        T(c.shirt, 0, 0.45, 0, 0.56, 0.74, 0.17, 0.3, 0.34, { top: tone(c.shirt, 1.05) }),
        P(GEO.box, tone(c.shirt, 0.86), 0, 0.535, 0, 0.3, 0.035, 0.3),
        P(GEO.box, c.metal, 0, 0.015, 0.156, 0.11, 0.1, 0.03),
        // the jacket over the shoulder: its yoke on top, ending where the left fist grips it (SLUNG),
        // and the sheepskin collar; the rest hangs from the tail
        P(GEO.box, c.body, 0.33, 0.555, -0.09, 0.3, 0.11, 0.32, { top: c.bodyLt }),
        P(GEO.box, c.accent, 0.335, 0.625, -0.12, 0.25, 0.07, 0.22),
        P(GEO.box, c.accent, 0.36, 0.52, 0.045, 0.2, 0.13, 0.05),
      );
      break;
    case 'fringe': // long coat: a seam down the front, a collar standing to the jaw, shadow lifting off the right shoulder
      p.push(
        P(GEO.box, c.trim, 0, 0.3, 0.158, 0.03, 0.42, 0.02),
        P(GEO.box, c.trim, 0.1, 0.36, 0.158, 0.035, 0.035, 0.02),
        P(GEO.box, c.trim, 0.1, 0.24, 0.158, 0.035, 0.035, 0.02),
        P(GEO.box, c.bodyLt, 0, 0.5, 0, 0.52, 0.05, 0.31),
        P(GEO.box, c.body, 0, 0.605, -0.225, 0.455, 0.22, 0.05, { top: c.bodyLt }),
        P(GEO.box, c.body, 0.205, 0.595, -0.06, 0.045, 0.2, 0.3, { top: c.bodyLt }),
        P(GEO.box, c.body, -0.205, 0.595, -0.06, 0.045, 0.2, 0.3, { top: c.bodyLt }),
        P(GEO.box, c.trim, 0.165, 0.56, 0.12, 0.11, 0.15, 0.04, null, 0, 0, -0.35),
        P(GEO.box, c.trim, -0.165, 0.56, 0.12, 0.11, 0.15, 0.04, null, 0, 0, 0.35),
        // puffs that shrink as they climb and drift back, ending in a thread
        ...named(
          'puffs',
          P(GEO.ico, 0x1c1630, -0.39, 0.6, -0.06, 0.25, 0.21, 0.25, { glow: 0.3 }),
          P(GEO.ico, 0x281d4a, -0.47, 0.75, -0.14, 0.18, 0.17, 0.18, { glow: 0.5 }, 0.6, 0.4, 0),
          P(GEO.ico, 0x32245e, -0.42, 0.89, -0.23, 0.13, 0.13, 0.13, { glow: 0.8 }, 0.2, 1.1, 0.5),
          P(GEO.ico, 0x3f2a80, -0.5, 0.99, -0.32, 0.085, 0.09, 0.085, { glow: 1.1 }, 1, 0.3, 0.2),
          P(GEO.cone4, 0x4a2f9a, -0.46, 1.08, -0.4, 0.05, 0.17, 0.05, { glow: 1.3 }, -0.8, 0, 0.1),
          P(GEO.ico, 0x281d4a, -0.54, 0.62, -0.19, 0.1, 0.1, 0.1, { glow: 0.6 }, 0.4, 0.9, 0),
        ),
      );
      break;
    case 'spiky': // school uniform: a collar standing up to the jaw, a row of brass buttons down the front
      p.push(
        P(GEO.box, c.bodyDk, 0, 0.015, 0, 0.4, 0.06, 0.27),
        ...named(
          'collar',
          T(c.body, 0, 0.55, 0.005, 0.27, 0.25, 0.14, 0.25, 0.23, { top: c.bodyLt }),
          P(GEO.box, tone(c.body, 0.55), 0, 0.555, 0.122, 0.014, 0.13, 0.012),
          P(GEO.box, c.trim, 0.085, 0.565, 0.108, 0.03, 0.03, 0.02, { glow: 0.3 }),
          P(GEO.box, c.trim, -0.085, 0.565, 0.108, 0.03, 0.03, 0.02, { glow: 0.3 }),
        ),
      );
      // each button sits on the slope of the jacket front, down the seam
      p.push(...named('buttons', P(GEO.box, tone(c.body, 0.62), 0, 0.27, 0.152, 0.014, 0.5, 0.012)));
      for (const [y, z] of [[0.45, 0.171], [0.37, 0.165], [0.29, 0.158], [0.21, 0.151], [0.13, 0.145]]) p.push(...named('buttons', P(GEO.box, c.trim, 0, y, z, 0.042, 0.042, 0.022, { glow: 0.25 })));
      break;
    case 'scribble': {
      // a sheet of notebook paper: rule lines all the way round, the red margin down his left side,
      // a ragged edge down his right where it was torn out of the pad, a star doodled on the chest
      // and an ink line for a waist. The chest's two tapered boxes are 0..0.2 and 0.195..0.495 high;
      // `at(y)` is the width and depth of the paper at a height.
      const at = (y) => {
        const lo = y < 0.195;
        const k = lo ? y / 0.2 : (y - 0.195) / 0.3;
        return lo ? [0.38 - slim + 0.05 * k, 0.25 + 0.03 * k] : [0.43 - slim + (0.15 - slim) * k, 0.28 + 0.05 * k];
      };
      for (const y of [0.075, 0.15, 0.245, 0.32, 0.395, 0.465]) {
        const [w, d] = at(y);
        p.push(P(GEO.box, c.rule, 0, y, 0, w + 0.006, 0.012, d + 0.006));
      }
      const [w0, d0] = at(0.005);
      p.push(P(GEO.box, c.trim, 0, 0.005, 0, w0 + 0.01, 0.022, d0 + 0.01));
      const front = (y) => at(y)[1] / 2 + 0.003;
      p.push(stroke(c.accent, [0.12, 0.02, front(0.02)], [0.12, 0.195, front(0.195)], 0.016, 0.008), stroke(c.accent, [0.12, 0.195, front(0.195)], [0.12, 0.485, front(0.485)], 0.016, 0.008));
      for (const [y, len] of [[0.24, 0.05], [0.3, 0.07], [0.36, 0.045], [0.42, 0.065], [0.47, 0.05]]) {
        const x = -at(y)[0] / 2 + 0.01;
        p.push(P(GEO.cone4, c.body, x - len / 2, y, 0, 0.05, len, 0.06, null, 0, 0, Math.PI / 2));
      }
      const star = [];
      for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + (i * 4 * Math.PI) / 5;
        star.push([-0.1 + Math.cos(a) * 0.06, 0.355 + Math.sin(a) * 0.06, front(0.355) + 0.002]);
      }
      for (let i = 0; i < 5; i++) p.push(...named('star', stroke(c.trim, star[i], star[(i + 1) % 5], 0.014, 0.008)));
      break;
    }
    case 'shaggy': {
      // an open jacket over a bare chest: its back and sides, a front panel either side with a zip
      // down its edge, the fleece collar turned out, and a shark's tooth on a cord at the throat.
      // `front(y)` is how far forward the chest is at a height (the chest is shirt-coloured: skin)
      const front = (y) => (y < 0.195 ? 0.25 + 0.03 * (y / 0.2) : 0.28 + 0.05 * ((y - 0.195) / 0.3)) / 2;
      const skin = tone(c.skin, 0.9);
      p.push(
        T(c.body, 0, 0.3, -0.035, 0.46, 0.63, 0.52, 0.24, 0.28, { top: c.bodyLt }),
        P(GEO.box, tone(c.body, 0.78), 0, 0.06, -0.075, 0.48, 0.05, 0.19),
        P(GEO.box, c.trim, 0, 0.56, -0.1, 0.36, 0.1, 0.1),
      );
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, c.body, s * 0.2, 0.3, 0.145, 0.15, 0.5, 0.05, { top: c.bodyLt }, 0, 0, -s * 0.12),
          P(GEO.box, 0xb9c9d6, s * 0.128, 0.3, 0.172, 0.014, 0.48, 0.012, null, 0, 0, -s * 0.12),
          P(GEO.box, tone(c.body, 0.7), s * 0.2, 0.06, 0.15, 0.155, 0.05, 0.055),
          P(GEO.box, c.trim, s * 0.17, 0.52, 0.1, 0.13, 0.12, 0.2, null, -0.3, 0, s * 0.45),
          P(GEO.box, skin, s * 0.062, 0.405, front(0.405) + 0.004, 0.11, 0.075, 0.012),
        );
        for (const y of [0.3, 0.23, 0.16]) p.push(P(GEO.box, skin, s * 0.032, y, front(y) + 0.003, 0.05, 0.045, 0.01));
      }
      p.push(
        ...named(
          'tooth',
          stroke(0x2a2a30, [0.075, 0.535, 0.1], [0.012, 0.47, front(0.47) + 0.006], 0.012, 0.012),
          stroke(0x2a2a30, [-0.075, 0.535, 0.1], [-0.012, 0.47, front(0.47) + 0.006], 0.012, 0.012),
          P(GEO.cone4, 0xf4efe2, 0, 0.435, front(0.435) + 0.012, 0.045, 0.075, 0.02, null, Math.PI),
        ),
      );
      break;
    }
    default: // hermit: wrap-over robe, bedroll, a glowing gourd on the belt
      p.push(
        P(GEO.box, c.bodyLt, 0.05, 0.34, 0.158, 0.1, 0.36, 0.02, null, 0, 0, -0.4),
        P(GEO.cyl, 0xc9b28a, 0, 0.42, -0.25, 0.2, 0.52, 0.2, null, 0, 0, Math.PI / 2),
        P(GEO.box, 0x5a4636, 0.14, 0.42, -0.25, 0.04, 0.22, 0.22),
        P(GEO.box, 0x5a4636, -0.14, 0.42, -0.25, 0.04, 0.22, 0.22),
        ...named('gourd', P(GEO.ico, 0xffe9a0, 0.27, -0.06, 0.07, 0.16, 0.2, 0.16, { glow: 1.5 }), P(GEO.box, 0x5a4636, 0.27, 0.06, 0.07, 0.07, 0.05, 0.07)),
      );
  }
  return p;
}

function headParts(c, kind) {
  const p = [T(c.skin, 0, 0.19, 0, 0.3, 0.36, 0.36, 0.3, 0.34, { shade: [0.9, 1.05] })];
  const eyes = (col, glow) => {
    for (const s of [1, -1]) p.push(P(GEO.box, col, s * 0.085, 0.205, 0.168, 0.07, 0.075, 0.02, glow ? { glow } : null));
  };
  const nose = () => p.push(P(GEO.box, tone(c.skin, 0.88), 0, 0.14, 0.172, 0.05, 0.06, 0.035));
  switch (kind) {
    case 'helm':
      eyes(c.eye);
      p.push(
        T(c.metal, 0, 0.335, -0.005, 0.43, 0.36, 0.19, 0.43, 0.36, { top: tone(c.metal, 1.18) }),
        P(GEO.box, tone(c.metal, 0.82), 0, 0.13, -0.16, 0.42, 0.26, 0.1),
        P(GEO.box, tone(c.metal, 0.9), 0.195, 0.14, 0.02, 0.045, 0.22, 0.26),
        P(GEO.box, tone(c.metal, 0.9), -0.195, 0.14, 0.02, 0.045, 0.22, 0.26),
        P(GEO.box, c.trim, 0, 0.255, 0, 0.445, 0.045, 0.445),
        P(GEO.box, c.trim, 0, 0.17, 0.19, 0.05, 0.17, 0.03),
        ...named('crest', P(GEO.box, c.accent, 0, 0.48, -0.05, 0.07, 0.13, 0.38, { shade: [0.8, 1.1] }), P(GEO.box, c.accent, 0, 0.36, -0.235, 0.07, 0.2, 0.06)),
      );
      break;
    case 'cap':
      eyes(c.eye);
      nose();
      p.push(
        P(GEO.box, c.hair, 0, 0.2, -0.105, 0.375, 0.3, 0.16),
        P(GEO.box, c.hair, 0.172, 0.24, 0, 0.03, 0.14, 0.2),
        P(GEO.box, c.hair, -0.172, 0.24, 0, 0.03, 0.14, 0.2),
        T(c.body, 0, 0.39, -0.01, 0.41, 0.33, 0.13, 0.41, 0.33, { top: c.bodyLt }),
        P(GEO.box, c.accent, 0, 0.335, 0.27, 0.34, 0.035, 0.2, null, 0.12),
        P(GEO.box, 0xf2efe6, 0, 0.395, 0.196, 0.13, 0.075, 0.02),
      );
      break;
    case 'antenna':
      eyes(c.trim, 1.9);
      p.push(
        P(GEO.box, 0x23263a, 0, 0.205, 0.156, 0.32, 0.13, 0.02),
        P(GEO.box, c.body, 0, 0.385, 0, 0.4, 0.07, 0.38, { top: c.bodyLt }),
        P(GEO.cyl, c.metal, 0.19, 0.2, 0, 0.15, 0.05, 0.15, null, 0, 0, Math.PI / 2),
        P(GEO.cyl, c.metal, -0.19, 0.2, 0, 0.15, 0.05, 0.15, null, 0, 0, Math.PI / 2),
        P(GEO.cyl, c.metal, 0.11, 0.56, -0.05, 0.028, 0.3, 0.028),
        P(GEO.ico, c.trim, 0.11, 0.74, -0.05, 0.11, 0.11, 0.11, { glow: 2.2 }),
        P(GEO.box, tone(c.skin, 0.75), 0, 0.07, 0.156, 0.16, 0.03, 0.02),
      );
      break;
    case 'hood':
      eyes(c.eye);
      nose();
      p.push(
        P(GEO.box, c.body, 0, 0.21, -0.14, 0.43, 0.44, 0.13),
        T(c.body, 0, 0.405, -0.02, 0.43, 0.3, 0.11, 0.41, 0.28, { top: c.bodyLt }),
        P(GEO.box, c.bodyDk, 0.195, 0.2, -0.01, 0.045, 0.4, 0.3),
        P(GEO.box, c.bodyDk, -0.195, 0.2, -0.01, 0.045, 0.4, 0.3),
        ...named('peak', P(GEO.cone4, c.body, 0, 0.44, -0.2, 0.24, 0.3, 0.24, null, -0.9)),
        P(GEO.box, c.hair, 0, 0.335, 0.15, 0.3, 0.06, 0.05),
        P(GEO.box, c.accent, 0, 0.03, 0.02, 0.35, 0.08, 0.34),
      );
      break;
    case 'brim': // wide-brimmed hat, bandana pulled up over the nose
      eyes(c.eye);
      p.push(
        P(GEO.cyl12, c.trim, 0, 0.36, 0, 0.92, 0.03, 0.8),
        P(GEO.box, c.trim, 0.36, 0.385, 0, 0.14, 0.03, 0.5, null, 0, 0, 0.5),
        P(GEO.box, c.trim, -0.36, 0.385, 0, 0.14, 0.03, 0.5, null, 0, 0, -0.5),
        T(c.trim, 0, 0.45, 0, 0.4, 0.38, 0.17, 0.33, 0.3, { top: tone(c.trim, 1.18) }),
        P(GEO.box, c.bodyDk, 0, 0.395, 0, 0.415, 0.045, 0.395),
        P(GEO.box, c.metal, 0, 0.395, 0.2, 0.07, 0.05, 0.02),
        ...named(
          'bandana',
          P(GEO.box, c.accent, 0, 0.1, 0.168, 0.33, 0.17, 0.04, { shade: [0.8, 1.05] }),
          P(GEO.cone4, c.accent, 0, -0.015, 0.16, 0.2, 0.12, 0.05, null, Math.PI),
          P(GEO.box, c.accent, 0, 0.12, -0.17, 0.12, 0.09, 0.05),
        ),
        P(GEO.box, c.hair, 0, 0.2, -0.13, 0.37, 0.26, 0.1),
        P(GEO.box, c.hair, 0.085, 0.262, 0.17, 0.1, 0.03, 0.03),
        P(GEO.box, c.hair, -0.085, 0.262, 0.17, 0.1, 0.03, 0.03),
      );
      break;
    case 'mask': // furnace mask: a riveted faceplate with one glowing slit
      p.push(
        T(c.metal, 0, 0.2, 0.02, 0.4, 0.4, 0.4, 0.36, 0.38, { top: tone(c.metal, 1.15), shade: [0.75, 1.05] }),
        P(GEO.box, tone(c.metal, 0.7), 0, 0.21, 0.205, 0.3, 0.31, 0.03),
        P(GEO.box, 0x1a1210, 0, 0.235, 0.222, 0.25, 0.075, 0.012),
        P(GEO.box, c.trim, 0, 0.235, 0.226, 0.22, 0.04, 0.012, { glow: 2.4 }),
        P(GEO.box, tone(c.metal, 0.55), 0.07, 0.1, 0.222, 0.02, 0.1, 0.012),
        P(GEO.box, tone(c.metal, 0.55), 0, 0.1, 0.222, 0.02, 0.1, 0.012),
        P(GEO.box, tone(c.metal, 0.55), -0.07, 0.1, 0.222, 0.02, 0.1, 0.012),
        P(GEO.box, c.accent, 0, 0.385, 0.02, 0.42, 0.05, 0.42),
        P(GEO.cyl, tone(c.metal, 0.8), 0.215, 0.12, 0.06, 0.12, 0.07, 0.12, null, 0, 0, Math.PI / 2),
        P(GEO.cyl, tone(c.metal, 0.8), -0.215, 0.12, 0.06, 0.12, 0.07, 0.12, null, 0, 0, Math.PI / 2),
        P(GEO.cyl, tone(c.metal, 0.65), 0.12, 0.47, -0.1, 0.075, 0.16, 0.075),
        P(GEO.cyl, tone(c.metal, 0.65), -0.12, 0.44, -0.1, 0.075, 0.1, 0.075),
        P(GEO.ico, c.trim, 0.12, 0.57, -0.1, 0.07, 0.05, 0.07, { glow: 2 }),
      );
      break;
    case 'pomp': // an oversized pompadour rolled up and forward, and sideburns down to the jaw
      eyes(c.eye);
      nose();
      p.push(
        P(GEO.box, c.hair, 0, 0.2, -0.115, 0.38, 0.32, 0.15),
        P(GEO.box, c.hair, 0, 0.385, -0.04, 0.39, 0.07, 0.34),
        P(GEO.box, c.hair, 0.177, 0.15, 0.05, 0.035, 0.27, 0.15),
        P(GEO.box, c.hair, -0.177, 0.15, 0.05, 0.035, 0.27, 0.15),
        P(GEO.box, c.hair, 0.177, 0.3, -0.02, 0.035, 0.14, 0.26),
        P(GEO.box, c.hair, -0.177, 0.3, -0.02, 0.035, 0.14, 0.26),
        // the quiff (quiffParts) is swept to a point at the back
        P(GEO.box, c.hair, 0, 0.43, -0.16, 0.33, 0.11, 0.17, null, 0.35),
        P(GEO.box, c.hair, 0.085, 0.264, 0.17, 0.11, 0.04, 0.03),
        P(GEO.box, c.hair, -0.085, 0.264, 0.17, 0.11, 0.04, 0.03),
        P(GEO.box, tone(c.skin, 0.7), 0, 0.07, 0.158, 0.13, 0.025, 0.02),
      );
      break;
    case 'fringe': // messy black hair falling over two lit eyes
      eyes(c.accent, 2.8);
      nose();
      p.push(
        P(GEO.box, c.hair, 0, 0.2, -0.115, 0.39, 0.36, 0.16),
        T(c.hair, 0, 0.41, -0.01, 0.42, 0.37, 0.13, 0.4, 0.34, { top: tone(c.hair, 2.2) }),
        P(GEO.box, c.hair, 0.178, 0.25, -0.01, 0.035, 0.24, 0.3),
        P(GEO.box, c.hair, -0.178, 0.25, -0.01, 0.035, 0.24, 0.3),
        // the fringe: locks hanging over the brow, the longest between the eyes and outside them
        P(GEO.cone4, c.hair, -0.005, 0.27, 0.178, 0.1, 0.24, 0.06, null, Math.PI, 0, 0.12),
        P(GEO.cone4, c.hair, 0.09, 0.31, 0.178, 0.1, 0.15, 0.06, null, Math.PI, 0, -0.2),
        P(GEO.cone4, c.hair, -0.1, 0.305, 0.178, 0.1, 0.16, 0.06, null, Math.PI, 0, 0.25),
        P(GEO.cone4, c.hair, 0.165, 0.27, 0.165, 0.09, 0.24, 0.07, null, Math.PI, 0, -0.1),
        P(GEO.cone4, c.hair, -0.165, 0.265, 0.165, 0.09, 0.25, 0.07, null, Math.PI, 0, 0.08),
        // and the rest of it standing every which way
        P(GEO.cone4, c.hair, 0.09, 0.485, 0.08, 0.15, 0.15, 0.15, null, 0.7, 0, -0.5),
        P(GEO.cone4, c.hair, -0.1, 0.49, 0.05, 0.16, 0.16, 0.16, null, 0.5, 0, 0.7),
        P(GEO.cone4, c.hair, 0.01, 0.5, -0.06, 0.17, 0.15, 0.17, null, -0.5, 0, 0.15),
        P(GEO.cone4, c.hair, 0.17, 0.46, -0.03, 0.14, 0.16, 0.14, null, 0, 0, -1),
        P(GEO.cone4, c.hair, -0.18, 0.45, -0.07, 0.14, 0.17, 0.14, null, -0.2, 0, 1.05),
        P(GEO.cone4, c.hair, 0.13, 0.46, -0.15, 0.14, 0.17, 0.14, null, -0.9, 0, -0.6),
        P(GEO.cone4, c.hair, -0.11, 0.45, -0.17, 0.14, 0.18, 0.14, null, -1.1, 0, 0.5),
        P(GEO.cone4, c.hair, 0.2, 0.33, -0.1, 0.11, 0.15, 0.11, null, -0.4, 0, -1.4),
        P(GEO.cone4, c.hair, -0.2, 0.31, -0.12, 0.11, 0.16, 0.11, null, -0.5, 0, 1.45),
        P(GEO.cone4, c.hair, 0, 0.3, -0.21, 0.16, 0.2, 0.12, null, -1.9),
      );
      break;
    case 'spiky': // a mass of black spikes standing out every which way over half-shut eyes
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, c.eye, s * 0.085, 0.198, 0.168, 0.075, 0.045, 0.02),
          // heavy brows drawn down toward the nose
          P(GEO.box, c.hair, s * 0.088, 0.245, 0.172, 0.1, 0.026, 0.02, null, 0, 0, s * 0.16),
        );
      }
      nose();
      p.push(
        P(GEO.box, tone(c.skin, 0.72), 0, 0.075, 0.158, 0.075, 0.018, 0.02),
        P(GEO.box, c.hair, 0, 0.22, -0.11, 0.39, 0.38, 0.17),
        T(c.hair, 0, 0.41, -0.01, 0.41, 0.36, 0.12, 0.38, 0.33, { top: tone(c.hair, 2.2) }),
        P(GEO.box, c.hair, 0.178, 0.27, -0.01, 0.035, 0.2, 0.3),
        P(GEO.box, c.hair, -0.178, 0.27, -0.01, 0.035, 0.2, 0.3),
        // a few short locks down over the brow
        P(GEO.cone4, c.hair, 0.02, 0.31, 0.178, 0.1, 0.17, 0.06, null, Math.PI, 0, -0.15),
        P(GEO.cone4, c.hair, -0.1, 0.33, 0.176, 0.1, 0.13, 0.06, null, Math.PI, 0, 0.3),
        P(GEO.cone4, c.hair, 0.13, 0.33, 0.172, 0.09, 0.12, 0.06, null, Math.PI, 0, -0.35),
      );
      // and the spikes, out from a point in the middle of the crown
      for (const [x, y, z, len, w] of SPIKES) p.push(spike(c.hair, x, y, z, len, w));
      break;
    case 'scribble': {
      // a face drawn in ballpoint: one big round eye and one small one, a brow cocked over the big
      // one, a lopsided grin, and a ball of scribble for hair
      for (const [x, y, r, look] of [[0.078, 0.215, 0.13, -0.008], [-0.088, 0.2, 0.085, -0.006]]) {
        p.push(
          P(GEO.cyl, c.trim, x, y, 0.162, r, 0.012, r, null, Math.PI / 2, 0, Math.PI / 8),
          P(GEO.cyl, 0xffffff, x, y, 0.166, r * 0.8, 0.012, r * 0.8, null, Math.PI / 2, 0, Math.PI / 8),
          P(GEO.box, c.eye, x + look, y - 0.008, 0.171, r * 0.3, r * 0.34, 0.01, null, 0, 0, Math.PI / 4),
        );
      }
      p.push(
        P(GEO.box, c.trim, 0.075, 0.31, 0.166, 0.11, 0.02, 0.012, null, 0, 0, 0.22),
        P(GEO.box, c.trim, -0.088, 0.265, 0.165, 0.08, 0.018, 0.012, null, 0, 0, -0.08),
      );
      const grin = [[-0.095, 0.1], [-0.05, 0.07], [0.01, 0.062], [0.065, 0.074], [0.1, 0.105]];
      for (let i = 0; i < grin.length - 1; i++) p.push(stroke(c.trim, [grin[i][0], grin[i][1], 0.157], [grin[i + 1][0], grin[i + 1][1], 0.158], 0.018, 0.01));
      p.push(stroke(c.trim, [0.1, 0.105, 0.158], [0.124, 0.088, 0.156], 0.016, 0.01));
      // the hair: one line of ink run back and forth over the crown until it is a tangle
      const pts = [];
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 18; i++) {
        const th = 0.15 + rnd() * 1.3;
        const ph = rnd() * Math.PI * 2;
        pts.push([Math.sin(th) * Math.cos(ph) * 0.21, 0.335 + Math.cos(th) * 0.12, -0.02 + Math.sin(th) * Math.sin(ph) * 0.2]);
      }
      for (let i = 0; i < pts.length - 1; i++) p.push(stroke(c.hair, pts[i], pts[i + 1], 0.034, 0.034));
      break;
    }
    case 'shaggy': {
      // an easy grin under heavy-lidded eyes with a glint of ice in them, and a shock of
      // frost-white hair swept over to his left, shaggy at the back
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, c.eye, s * 0.085, 0.198, 0.168, 0.07, 0.05, 0.02),
          P(GEO.box, c.body, s * 0.085 - 0.014, 0.196, 0.176, 0.024, 0.028, 0.008, { glow: 0.8 }),
          P(GEO.box, tone(c.skin, 0.84), s * 0.085, 0.229, 0.171, 0.085, 0.024, 0.022),
        );
      }
      nose();
      p.push(
        P(GEO.box, tone(c.skin, 0.62), 0.02, 0.078, 0.16, 0.1, 0.02, 0.02, null, 0, 0, 0.14),
        P(GEO.box, c.hair, 0, 0.21, -0.12, 0.4, 0.38, 0.17),
        T(c.hair, 0, 0.405, -0.01, 0.42, 0.38, 0.13, 0.41, 0.36, { shade: [0.86, 1.04] }),
        P(GEO.box, c.hair, 0.18, 0.25, -0.01, 0.04, 0.26, 0.3),
        P(GEO.box, c.hair, -0.18, 0.25, -0.01, 0.04, 0.26, 0.3),
        // the sweep: a thick wedge across the brow, high on his right and low on his left
        P(GEO.box, c.hair, 0.02, 0.34, 0.16, 0.38, 0.09, 0.07, null, 0.15, 0, -0.25),
      );
      for (const [at, dir, len, w] of SHAG) p.push(tuft(c.hair, at, dir, len, w));
      break;
    }
    case 'veil': // deep cowl, nothing inside it but two lights
      p.push(
        P(GEO.box, 0x0d0a16, 0, 0.19, 0.03, 0.34, 0.37, 0.31),
        P(GEO.box, c.body, 0, 0.21, -0.14, 0.45, 0.46, 0.14),
        T(c.body, 0, 0.41, -0.01, 0.45, 0.36, 0.12, 0.43, 0.42, { top: c.bodyLt }),
        P(GEO.box, c.bodyDk, 0.2, 0.2, 0.015, 0.05, 0.42, 0.37),
        P(GEO.box, c.bodyDk, -0.2, 0.2, 0.015, 0.05, 0.42, 0.37),
        ...named('peak', P(GEO.cone4, c.body, 0, 0.5, -0.17, 0.2, 0.4, 0.2, null, -1.15)),
        P(GEO.box, c.trim, 0, 0.355, 0.19, 0.37, 0.035, 0.05),
        P(GEO.box, c.accent, 0, 0.015, 0.02, 0.38, 0.07, 0.36),
        P(GEO.ico, c.accent, 0, 0.015, 0.21, 0.09, 0.09, 0.05, { glow: 1.6 }),
      );
      for (const s of [1, -1]) p.push(P(GEO.box, c.accent, s * 0.085, 0.215, 0.186, 0.085, 0.035, 0.012, { glow: 2.6 }, 0, 0, s * 0.3));
      break;
    default:
      eyes(c.eye);
      p.push(
        ...named(
          'hat',
          P(GEO.cyl12, tone(c.trim, 0.88), 0, 0.37, 0, 0.98, 0.03, 0.98),
          P(GEO.cone8, c.trim, 0, 0.5, 0, 0.74, 0.26, 0.74, { top: tone(c.trim, 1.15) }),
          P(GEO.cyl12, c.bodyDk, 0, 0.395, 0, 0.6, 0.04, 0.6),
          P(GEO.ico, 0x7fbf4a, 0.2, 0.47, 0.12, 0.16, 0.1, 0.16),
          P(GEO.ico, 0x5fa03c, -0.16, 0.5, -0.14, 0.2, 0.1, 0.2),
        ),
        T(c.hair, 0, 0.03, 0.13, 0.1, 0.28, 0.24, 0.06, 0.1),
        P(GEO.box, c.hair, 0.085, 0.262, 0.17, 0.1, 0.035, 0.03),
        P(GEO.box, c.hair, -0.085, 0.262, 0.17, 0.1, 0.035, 0.03),
        P(GEO.box, c.hair, 0, 0.2, -0.13, 0.37, 0.28, 0.1),
        P(GEO.box, tone(c.skin, 0.88), 0, 0.15, 0.172, 0.06, 0.07, 0.04),
      );
  }
  return p;
}

// Megumi's hair: each spike's direction out from the crown (head space), its length and its width
const SPIKES = [
  [0.05, 1, 0.12, 0.32, 0.17],
  [0.38, 0.9, 0.35, 0.27, 0.15],
  [-0.36, 0.9, 0.3, 0.28, 0.15],
  [0.12, 0.75, 0.68, 0.22, 0.14],
  [0.78, 0.6, 0.08, 0.3, 0.15],
  [-0.76, 0.62, -0.04, 0.3, 0.15],
  [0.96, 0.16, -0.12, 0.22, 0.13],
  [-0.95, 0.22, -0.16, 0.23, 0.13],
  [0.3, 0.82, -0.55, 0.3, 0.16],
  [-0.34, 0.85, -0.48, 0.3, 0.16],
  [0.55, 0.36, -0.8, 0.27, 0.15],
  [-0.58, 0.3, -0.78, 0.27, 0.15],
  [0, 0.5, -0.92, 0.28, 0.16],
  [0.22, -0.3, -0.96, 0.18, 0.13],
  [-0.24, -0.26, -0.96, 0.18, 0.13],
];
const CROWN = [0, 0.3, -0.04];
const _up = new THREE.Vector3(0, 1, 0);
// Kai's hair (head space): each lock's root, the way it falls or sticks out, its length and its
// width. Locks across the brow from his right to his left, the crown swept the same way, and
// shaggy ends round the back and over the ears
const SHAG = [
  [[-0.12, 0.37, 0.17], [0.75, -0.55, 0.35], 0.26, 0.12],
  [[-0.02, 0.35, 0.18], [0.7, -0.65, 0.3], 0.26, 0.12],
  [[0.08, 0.32, 0.18], [0.6, -0.8, 0.3], 0.22, 0.11],
  [[0.16, 0.36, 0.12], [0.55, -0.85, 0.2], 0.24, 0.1],
  [[-0.12, 0.45, 0.06], [0.8, 0.45, 0.15], 0.2, 0.15],
  [[-0.02, 0.47, -0.04], [0.85, 0.4, -0.1], 0.22, 0.15],
  [[-0.14, 0.44, -0.1], [0.7, 0.5, -0.4], 0.2, 0.14],
  [[0.1, 0.45, 0.02], [0.95, 0.2, 0.1], 0.2, 0.14],
  [[0, 0.16, -0.19], [0, -1, -0.3], 0.2, 0.14],
  [[0.12, 0.17, -0.17], [0.4, -1, -0.25], 0.19, 0.12],
  [[-0.12, 0.17, -0.17], [-0.35, -1, -0.25], 0.19, 0.12],
  [[0.2, 0.2, -0.05], [0.45, -1, 0], 0.18, 0.1],
  [[-0.2, 0.2, -0.05], [-0.3, -1, 0.05], 0.16, 0.1],
  [[0.06, 0.32, -0.21], [0.4, -0.5, -0.8], 0.18, 0.13],
  [[-0.08, 0.33, -0.21], [-0.2, -0.4, -0.9], 0.18, 0.13],
];

/** A straight line of ink (or anything else) from a to b: a box `w` wide and `d` deep along it. */
function stroke(color, a, b, w, d) {
  _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _v.length();
  _eu.setFromQuaternion(_q.setFromUnitVectors(_up, _v.normalize()));
  return P(GEO.box, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, null, _eu.x, _eu.y, _eu.z);
}

/** A lock of hair from its root `at`, `len` long the way `dir` points, `w` wide at the root. */
function tuft(color, at, dir, len, w) {
  _v.fromArray(dir).normalize();
  _eu.setFromQuaternion(_q.setFromUnitVectors(_up, _v));
  return P(GEO.cone4, color, at[0] + (_v.x * len) / 2, at[1] + (_v.y * len) / 2, at[2] + (_v.z * len) / 2, w, len, w * 0.8, null, _eu.x, _eu.y, _eu.z);
}

/** One spike of hair standing out from the crown along (x, y, z). */
function spike(color, x, y, z, len, w) {
  _v.set(x, y, z).normalize();
  _eu.setFromQuaternion(_q.setFromUnitVectors(_up, _v));
  const d = 0.17 + len / 2;
  return P(GEO.cone4, color, CROWN[0] + _v.x * d, CROWN[1] + _v.y * d, CROWN[2] + _v.z * d, w, len, w * 0.8, null, _eu.x, _eu.y, _eu.z);
}

// The pompadour's quiff is its own piece so it can bounce. It hinges at the back of the crown
// (head space), and the parts below are placed around that hinge.
const QUIFF_AT = [0, 0.42, -0.1];

function quiffParts(c) {
  return [
    // a slab raked up toward the front, and a roll across its lip
    P(GEO.box, c.hair, 0, 0.065, 0.17, 0.35, 0.19, 0.4, { top: tone(c.hair, 2.4) }, -0.32),
    P(GEO.cyl, c.hair, 0, 0.135, 0.365, 0.25, 0.35, 0.25, { top: tone(c.hair, 2.6) }, 0, 0, Math.PI / 2),
    // hidden in the scalp at rest; it fills the gap under the slab when the quiff lifts
    P(GEO.box, c.hair, 0, -0.06, 0.14, 0.34, 0.18, 0.18),
  ];
}

// `s` is +1 for the left arm (the model's +X), -1 for the right
function upperArmParts(c, kind, s) {
  // short sleeves stretched over big arms
  if (kind === 'pomp') return [P(GEO.box, c.shirt, s * 0.015, -0.03, 0, 0.23, 0.19, 0.25, { top: tone(c.shirt, 1.05) }), T(c.skin, s * 0.01, -0.19, 0, 0.145, 0.19, 0.26, 0.15, 0.2, { shade: [0.9, 1.05] })];
  // a stick-figure arm: a line of ink from a knob at the shoulder
  if (kind === 'scribble') return [P(GEO.ico, c.trim, 0, -0.01, 0, 0.11, 0.11, 0.11), T(c.trim, 0, -0.16, 0, 0.07, 0.075, 0.3, 0.07, 0.075)];
  // narrow shoulders in a fitted jacket
  if (kind === 'spiky') return [P(GEO.box, c.body, 0, -0.03, 0, 0.16, 0.14, 0.18, { top: c.bodyLt }), T(c.body, 0, -0.17, 0, 0.11, 0.135, 0.28, 0.115, 0.15)];
  const p = [P(GEO.box, c.bodyLt, 0, -0.03, 0, 0.19, 0.15, 0.2), T(c.body, 0, -0.17, 0, 0.125, 0.155, 0.28, 0.13, 0.16)];
  if (kind === 'helm') p.push(T(c.metal, s * 0.03, 0.01, 0, 0.26, 0.2, 0.13, 0.27, 0.22, { top: tone(c.metal, 1.15) }), P(GEO.box, c.trim, s * 0.03, -0.06, 0, 0.27, 0.03, 0.28));
  if (kind === 'antenna') p.push(P(GEO.ico, c.metal, s * 0.02, -0.01, 0, 0.24, 0.22, 0.24));
  return p;
}

function foreArmParts(c, kind) {
  switch (kind) {
    case 'pomp': // the sawn-off in the right hand is a piece of its own (gunParts)
      return [T(c.skin, 0, -0.12, 0, 0.115, 0.145, 0.24, 0.115, 0.145), P(GEO.box, c.trim, 0, -0.2, 0, 0.135, 0.06, 0.135), P(GEO.box, c.skin, 0, -0.29, 0.005, 0.12, 0.11, 0.13)];
    case 'fringe': // coat sleeves, black gloves, a dagger in each fist
      return [
        T(c.body, 0, -0.12, 0, 0.11, 0.13, 0.24, 0.11, 0.13),
        P(GEO.box, c.trim, 0, -0.215, 0, 0.14, 0.04, 0.14),
        P(GEO.box, 0x121218, 0, -0.285, 0.005, 0.115, 0.11, 0.125),
        P(GEO.box, c.trim, 0, -0.29, 0.085, 0.13, 0.035, 0.03),
        P(GEO.cone4, c.metal, 0, -0.29, 0.25, 0.075, 0.32, 0.03, { glow: 0.35 }, Math.PI / 2),
        P(GEO.box, c.accent, 0, -0.29, 0.2, 0.012, 0.036, 0.2, { glow: 1.6 }),
      ];
    case 'spiky': // jacket sleeves with a brass button at the cuff, and a hand held flat for the sign, thumb up
      return [
        T(c.body, 0, -0.12, 0, 0.1, 0.12, 0.24, 0.1, 0.12),
        P(GEO.box, c.bodyDk, 0, -0.215, 0, 0.125, 0.045, 0.125),
        P(GEO.box, c.trim, 0.064, -0.215, 0.03, 0.012, 0.025, 0.025, { glow: 0.25 }),
        P(GEO.box, c.skin, 0, -0.3, 0.005, 0.09, 0.15, 0.11, { shade: [0.9, 1.05] }),
        P(GEO.box, tone(c.skin, 0.92), 0, -0.27, 0.085, 0.04, 0.045, 0.09, null, -0.45),
      ];
    case 'scribble': // the ink line goes on down to a round paper hand, thumb up (the crayon is crayonParts)
      return [
        T(c.trim, 0, -0.12, 0, 0.065, 0.07, 0.24, 0.065, 0.07),
        P(GEO.box, c.trim, 0, -0.215, 0, 0.1, 0.02, 0.1),
        P(GEO.ico, c.skin, 0, -0.29, 0.01, 0.16, 0.15, 0.16),
        P(GEO.box, c.skin, 0.055, -0.255, 0.05, 0.045, 0.07, 0.05, null, 0, 0, -0.3),
      ];
    case 'shaggy': // jacket sleeves shoved up past the elbow, bare forearms, a woven band at the wrist
      return [
        P(GEO.box, tone(c.body, 0.9), 0, -0.025, 0, 0.15, 0.08, 0.15, { top: c.bodyLt }),
        T(c.skin, 0, -0.14, 0, 0.1, 0.115, 0.22, 0.1, 0.115),
        P(GEO.box, c.accent, 0, -0.215, 0, 0.12, 0.035, 0.12),
        P(GEO.box, c.skin, 0, -0.29, 0.005, 0.11, 0.11, 0.12),
      ];
    case 'helm':
      return [T(c.body, 0, -0.12, 0, 0.11, 0.13, 0.24, 0.11, 0.13), T(c.metal, 0, -0.15, 0, 0.135, 0.155, 0.15, 0.135, 0.155), P(GEO.box, 0x5a4636, 0, -0.285, 0.005, 0.12, 0.11, 0.13)];
    case 'cap':
      return [T(c.skin, 0, -0.12, 0, 0.1, 0.12, 0.24, 0.1, 0.12), P(GEO.box, c.accent, 0, -0.2, 0, 0.125, 0.05, 0.125), P(GEO.box, 0x3a3f4c, 0, -0.285, 0.005, 0.115, 0.11, 0.13)];
    case 'antenna':
      return [T(c.skin, 0, -0.12, 0, 0.1, 0.12, 0.24, 0.1, 0.12), P(GEO.box, c.trim, 0, -0.19, 0, 0.135, 0.05, 0.135, { glow: 0.9 }), P(GEO.box, 0x2a2d3a, 0, -0.285, 0.005, 0.125, 0.12, 0.14)];
    case 'hood':
      return [T(c.body, 0, -0.12, 0, 0.11, 0.13, 0.24, 0.11, 0.13), T(c.trim, 0, -0.15, 0, 0.13, 0.15, 0.14, 0.13, 0.15), P(GEO.box, c.skin, 0, -0.285, 0.005, 0.11, 0.11, 0.12)];
    default:
      return [T(c.body, 0, -0.12, 0, 0.18, 0.13, 0.26, 0.18, 0.13, { top: c.bodyLt }), P(GEO.box, c.skin, 0, -0.29, 0.005, 0.11, 0.11, 0.12)];
  }
}

// What a fist holds is built around the grip, the middle of the fist (forearm space), so it can
// leave the hand and come back: Shank's sawn-off goes into his belt for the comb (INTROS).
const GRIP = [0, -0.29, 0];

function gunParts(c) {
  return [
    P(GEO.box, 0x5a3a22, 0, -0.01, -0.07, 0.05, 0.085, 0.16),
    P(GEO.box, c.metal, 0, 0, 0.1, 0.085, 0.075, 0.18),
    P(GEO.box, tone(c.metal, 0.6), 0.021, 0.01, 0.34, 0.038, 0.045, 0.34),
    P(GEO.box, tone(c.metal, 0.6), -0.021, 0.01, 0.34, 0.038, 0.045, 0.34),
  ];
}

// a fat wax crayon held like a pointer, its tip forward and worn to a slant from use: wax, a
// paper wrapper with a stripe round its end, and the tip
function crayonParts(color) {
  const wrap = tone(color, 0.78);
  return [
    P(GEO.cyl, color, 0, 0, 0.11, 0.085, 0.42, 0.085, null, Math.PI / 2),
    P(GEO.cyl, wrap, 0, 0, 0.09, 0.094, 0.26, 0.094, null, Math.PI / 2),
    P(GEO.cyl, 0x1b1b24, 0, 0, 0.21, 0.098, 0.018, 0.098, null, Math.PI / 2),
    P(GEO.cone8, color, 0, 0.004, 0.37, 0.085, 0.1, 0.085, { glow: 0.25 }, Math.PI / 2, 0, 0),
    P(GEO.box, tone(color, 1.15), 0, 0.03, 0.335, 0.05, 0.012, 0.05, { glow: 0.3 }, -0.6),
  ];
}

// Kai's surfboard, cut from ice: a slab of crystal pointed at the nose (+Z) and forked at the tail,
// its rails jagged, a glowing line down its middle and a fin underneath. Built lying flat, deck up,
// round its middle; it is carried under the right arm or ridden (CARRY, RIDE)
function boardParts(c) {
  const ice = c.board;
  const deep = tone(ice, 0.62);
  const p = [
    P(GEO.box, ice, 0, 0, 0, 0.42, 0.07, 0.72, { glow: 0.35, shade: [0.85, 1.1] }),
    P(GEO.cone4, ice, 0, 0, 0.56, 0.42, 0.4, 0.07, { glow: 0.35 }, Math.PI / 2),
    P(GEO.box, ice, 0, 0, -0.42, 0.38, 0.065, 0.13, { glow: 0.35 }),
    P(GEO.box, 0xe6fbff, 0, 0.037, 0.06, 0.03, 0.008, 1.0, { glow: 1.2 }),
    P(GEO.oct, 0xeafcff, 0.08, 0.032, 0.16, 0.14, 0.05, 0.24, { glow: 0.6 }),
    P(GEO.oct, deep, -0.07, 0.032, -0.14, 0.12, 0.05, 0.2, { glow: 0.4 }),
    P(GEO.cone4, deep, 0, -0.1, -0.38, 0.03, 0.13, 0.12, { glow: 0.5 }, Math.PI),
  ];
  for (const s of [1, -1]) {
    p.push(P(GEO.cone4, ice, s * 0.1, 0, -0.55, 0.18, 0.14, 0.06, { glow: 0.35 }, -Math.PI / 2));
    for (const z of [-0.25, -0.04, 0.17, 0.34]) p.push(P(GEO.cone4, tone(ice, 1.08), s * 0.255, 0, z + s * 0.04, 0.05, 0.09, 0.04, { glow: 0.5 }, 0, 0, -s * (Math.PI / 2)));
  }
  return p;
}

// a pocket comb held by its end, sticking out of the front of the fist with its teeth down
function combParts(color) {
  const p = [P(GEO.box, color, 0, 0.02, 0.15, 0.022, 0.04, 0.25, { top: tone(color, 1.3) })];
  for (let i = 0; i < 6; i++) p.push(P(GEO.box, tone(color, 0.8), 0, -0.02, 0.09 + i * 0.03, 0.016, 0.045, 0.014));
  return p;
}

function thighParts(c, kind) {
  if (kind === 'scribble') return [T(c.legs, 0, -0.21, 0, 0.085, 0.095, THIGH, 0.085, 0.095)];
  // baggy board shorts to above the knee, torn ragged at the hem, and bare leg below
  if (kind === 'shaggy') {
    const p = [
      T(c.legs, 0, -0.13, 0, 0.19, 0.21, 0.28, 0.2, 0.23, { shade: [0.85, 1.05] }),
      T(c.skin, 0, -0.33, 0, 0.13, 0.15, 0.2, 0.14, 0.16),
      P(GEO.box, c.accent, 0.103, -0.12, 0, 0.012, 0.26, 0.12),
      P(GEO.box, c.accent, -0.103, -0.12, 0, 0.012, 0.26, 0.12),
    ];
    for (const [x, z, len] of [[0.06, 0.1, 0.09], [-0.05, 0.11, 0.06], [0.1, -0.02, 0.08], [-0.1, 0.03, 0.1], [0.04, -0.11, 0.07], [-0.06, -0.1, 0.09]]) p.push(P(GEO.cone4, c.legs, x, -0.27 - len / 2, z, 0.08, len, 0.05, null, Math.PI));
    return p;
  }
  return [T(c.legs, 0, -0.21, 0, 0.15, 0.2, THIGH, 0.16, 0.22, { shade: [0.85, 1.05] })];
}

function shinParts(c, kind) {
  // a stick leg down into a big round paper shoe with an ink sole and a scribble of a lace
  if (kind === 'scribble') {
    return [
      T(c.legs, 0, -0.15, 0, 0.075, 0.085, 0.3, 0.075, 0.085),
      P(GEO.ico, c.boots, 0, -0.355, 0.055, 0.24, 0.17, 0.36, { shade: [0.85, 1.05] }),
      P(GEO.box, c.trim, 0, -0.43, 0.055, 0.21, 0.03, 0.33),
      P(GEO.box, c.trim, 0, -0.31, 0.135, 0.1, 0.014, 0.014, null, 0, 0, 0.25),
      P(GEO.box, c.trim, 0, -0.335, 0.165, 0.09, 0.014, 0.014, null, 0, 0, -0.25),
    ];
  }
  // barefoot: a bare shin, a cord round the ankle and a foot with its toes
  if (kind === 'shaggy') {
    return [
      T(c.skin, 0, -0.17, 0, 0.11, 0.13, 0.32, 0.12, 0.14),
      P(GEO.box, c.trim, 0, -0.33, 0, 0.12, 0.02, 0.13),
      P(GEO.box, c.boots, 0, -0.395, 0.05, 0.13, 0.07, 0.26, { shade: [0.85, 1.02] }),
      P(GEO.box, tone(c.boots, 0.95), 0, -0.405, 0.195, 0.125, 0.05, 0.05),
      P(GEO.box, tone(c.boots, 0.78), 0, -0.432, 0.05, 0.13, 0.014, 0.3),
    ];
  }
  const p = [
    T(tone(c.legs, 0.9), 0, -0.13, 0, 0.13, 0.15, 0.26, 0.14, 0.16),
    T(c.boots, 0, -0.27, 0, 0.16, 0.17, 0.2, 0.18, 0.18),
    P(GEO.box, c.boots, 0, -0.395, 0.05, 0.165, 0.09, 0.3),
    P(GEO.box, tone(c.boots, 0.55), 0, -0.432, 0.05, 0.172, 0.026, 0.31),
    P(GEO.box, kind === 'cap' ? c.accent : kind === 'pomp' ? tone(c.legs, 1.25) : kind === 'spiky' ? tone(c.legs, 0.7) : c.trim, 0, -0.17, 0, 0.185, 0.045, 0.2),
  ];
  if (kind === 'helm') p.push(P(GEO.box, c.metal, 0, -0.01, 0.075, 0.14, 0.13, 0.05), P(GEO.box, c.metal, 0, -0.2, 0.088, 0.12, 0.2, 0.03));
  if (kind === 'antenna') p.push(P(GEO.box, c.trim, 0, -0.3, 0.092, 0.08, 0.05, 0.012, { glow: 1.2 }));
  return p;
}

// where the cape, scarf or coat-tails hang from (chest space), and what they are
// the newer heroes wear their own heads over one of the existing outfits
const BODY = { brim: 'cap', mask: 'antenna', veil: 'hood' };
const TAIL_AT = { helm: [0, 0.47, -0.175], cap: [0, 0.55, -0.15], antenna: [0, 0.05, -0.145], hood: [0, 0.47, -0.175], hat: [0, 0.47, -0.175], pomp: [0.21, 0.57, -0.19], fringe: [0, 0.06, -0.15], spiky: [0, 0.04, -0.135], scribble: [-0.06, 0.47, -0.16], shaggy: [0, 0.06, -0.15] };
// how far the tail swings with speed and falls: a short jacket's hem only flips up a little
const TAIL_SWING = { spiky: 0.35, shaggy: 0.45 };
// how much narrower in the shoulders an outfit is cut (each side, metres)
const SLIM = { spiky: 0.04, scribble: 0.03 };

function tailParts(c, kind) {
  switch (kind) {
    case 'helm':
      return [T(c.accent, 0, -0.31, -0.02, 0.54, 0.4, 0.62, 0.03, 0.04, { shade: [0.72, 1.05] }), P(GEO.box, c.trim, 0, -0.6, -0.02, 0.546, 0.04, 0.036)];
    case 'cap':
      return [P(GEO.box, c.accent, 0, 0, 0, 0.14, 0.1, 0.1), P(GEO.box, c.accent, 0.06, -0.22, -0.01, 0.1, 0.44, 0.03, { shade: [0.8, 1.05] }), P(GEO.box, tone(c.accent, 0.82), -0.05, -0.17, -0.035, 0.09, 0.34, 0.03)];
    case 'antenna':
      return [
        P(GEO.box, c.bodyDk, 0.11, -0.17, 0, 0.19, 0.34, 0.03),
        P(GEO.box, c.bodyDk, -0.11, -0.17, 0, 0.19, 0.34, 0.03),
        P(GEO.box, c.trim, 0.11, -0.33, 0, 0.192, 0.03, 0.034),
        P(GEO.box, c.trim, -0.11, -0.33, 0, 0.192, 0.03, 0.034),
      ];
    case 'pomp': // the jacket down his back from the left shoulder: collar, body, a sleeve swinging loose on either side
      return [
        T(c.body, 0, -0.31, -0.04, 0.44, 0.38, 0.58, 0.13, 0.15, { top: c.bodyLt, shade: [0.72, 1.05] }),
        P(GEO.box, c.accent, 0, -0.03, -0.04, 0.4, 0.1, 0.19),
        P(GEO.box, c.trim, 0, -0.6, -0.04, 0.45, 0.05, 0.135),
        P(GEO.box, c.bodyDk, 0.24, -0.31, -0.05, 0.11, 0.48, 0.12),
        P(GEO.box, c.bodyDk, -0.24, -0.27, -0.05, 0.1, 0.4, 0.11),
        P(GEO.box, c.trim, 0.24, -0.56, -0.05, 0.115, 0.04, 0.125),
        P(GEO.box, c.trim, -0.24, -0.48, -0.05, 0.105, 0.04, 0.115),
      ];
    case 'fringe': // the skirt of the long coat, split up the back, with a panel wrapping round each hip
      return [
        T(c.body, 0.135, -0.33, 0, 0.3, 0.25, 0.66, 0.03, 0.04, { shade: [0.68, 1.05] }),
        T(c.body, -0.135, -0.33, 0, 0.3, 0.25, 0.66, 0.03, 0.04, { shade: [0.68, 1.05] }),
        P(GEO.box, c.trim, 0.135, -0.655, 0, 0.3, 0.025, 0.036),
        P(GEO.box, c.trim, -0.135, -0.655, 0, 0.3, 0.025, 0.036),
        P(GEO.box, c.bodyDk, 0.265, -0.3, 0.1, 0.03, 0.6, 0.22, { shade: [0.75, 1.05] }),
        P(GEO.box, c.bodyDk, -0.265, -0.3, 0.1, 0.03, 0.6, 0.22, { shade: [0.75, 1.05] }),
      ];
    case 'scribble': // a strip of the page, torn half off, flapping behind him with two rule lines across it
      return [
        T(c.body, 0, -0.27, -0.008, 0.12, 0.17, 0.54, 0.016, 0.016, { shade: [0.8, 1.05] }),
        P(GEO.box, c.rule, 0, -0.16, -0.008, 0.162, 0.012, 0.022),
        P(GEO.box, c.rule, 0, -0.34, -0.008, 0.142, 0.012, 0.022),
        P(GEO.cone4, c.body, 0.03, -0.56, -0.008, 0.07, 0.07, 0.016, null, Math.PI),
        P(GEO.cone4, c.body, -0.035, -0.555, -0.008, 0.06, 0.05, 0.016, null, Math.PI),
      ];
    case 'spiky': // the back of the jacket's hem, which lifts a little on the run
      return [T(c.body, 0, -0.08, -0.008, 0.4, 0.4, 0.16, 0.03, 0.035, { shade: [0.75, 1] })];
    case 'shaggy': // the back of the open jacket, flapping loose
      return [T(c.body, 0, -0.075, -0.008, 0.46, 0.47, 0.15, 0.03, 0.035, { shade: [0.75, 1] })];
    case 'hood':
      return [
        T(c.bodyDk, 0, -0.34, -0.02, 0.6, 0.46, 0.68, 0.03, 0.04, { shade: [0.7, 1.05] }),
        P(GEO.box, tone(c.bodyDk, 0.85), -0.18, -0.7, -0.02, 0.16, 0.08, 0.03),
        P(GEO.box, tone(c.bodyDk, 0.85), 0.13, -0.69, -0.02, 0.2, 0.06, 0.03),
      ];
    default:
      return [
        T(c.bodyDk, 0, -0.25, -0.02, 0.56, 0.48, 0.5, 0.03, 0.04, { shade: [0.75, 1.05] }),
        P(GEO.box, 0x9fbf5a, 0.12, -0.2, -0.042, 0.14, 0.12, 0.02),
        P(GEO.box, 0x6fae44, -0.1, -0.36, -0.042, 0.18, 0.1, 0.02),
      ];
  }
}

// the left arm of a hero who carries his jacket over that shoulder: folded up, elbow out, fist at the collar
const SLUNG = { armL: 0.9, elbL: 2.75, sprL: 0.25 };
// Megumi's hand sign: where the left fist is held (chest space; the right one is its mirror), with
// the elbows out and down, and the states where he needs his hands and lets it go
const SIGN = { at: [0.045, 0.31, 0.32], pole: [0.55, -1, -0.15] };
const SIGN_FREE = new Set(['MANTLE', 'WALL SLIDE', 'SLIDE', 'SURF']);
// Kai's board under his right arm: the arm hangs a little out over it with the hand at its bottom
// rail, and the board sits on its rail against his side (chest space), nose forward and a little
// up, the bottom rail kicked out under the hand and its deck to his ribs
const CARRY = { armR: 0.15, elbR: 0.6, sprR: 0.3 };
const CARRY_M = new THREE.Matrix4().compose(new THREE.Vector3(-0.385, 0.11, 0.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, -1.925)), new THREE.Vector3(1, 1, 1));
// and riding it on his ice or down a slope: the board flat under his feet along the way he is
// going (figure space), lifting him by its thickness; he turns side-on to it (RIDE_TURN, to his
// left), crouched, arms out along it, his head looking down the line
const RIDE = { lean: 0.22, drop: 0.15, legL: 0.42, legR: 0.42, kneeL: 0.95, kneeR: 0.95, splay: 0.3, armL: 0.2, armR: -0.15, sprL: 1.15, sprR: 1.15, elbL: 0.35, elbR: 0.35, twist: -0.35, head: 0 };
const RIDE_AT = new THREE.Vector3(0, 0.045, 0);
const RIDE_Q = new THREE.Quaternion();
const RIDE_TURN = 1.3;
const RIDE_LIFT = 0.12;
const RIDE_FREE = new Set(['MANTLE', 'WALL SLIDE']);

// A flourish the hero plays when picked on the title screen (look.intro names it). It moves the
// right hand through `keys`, easing from each to the next; times are in seconds from the start.
//   at     where the fist goes: chest space (the waist is the origin), or head space with `head`
//   pole   the way the elbow points, in chest space
//   turn   turns the whole figure on its feet (+ is to his left)
//   twist  turns the chest (+ brings the right shoulder forward); the head stays facing ahead
//   look   turns the head (+ is to his left), nod tips it (+ is chin down), tilt rolls it (+ toward his right shoulder)
//   aim    how far what the fist holds is turned from lying in the fist to lying as `aim` says (head space)
// `cues` happen once each, at their time. The flourish fades in over `in` and back out over `out`.
const BELT = [-0.1, 0.05, -0.24]; // the small of the back, right of the jacket hanging there
const POCKET = [-0.17, -0.03, -0.2]; // his right back pocket
// head space: the fist by his cheek with the comb standing up the side of his hair, at the temple
// and back by the ear, and lifted off the hair to start the next stroke
const TEMPLE = [-0.25, 0.13, 0.09];
const EAR = [-0.25, 0.12, -0.13];
const OFF = [-0.33, 0.14, 0.08];
const primp = (t, at, more) => ({ t, head: true, at, pole: [-1, -0.35, 0.15], turn: 0.5, twist: 0.1, look: 0.3, nod: -0.08, tilt: 0.06, aim: 1, ...more });
const INTROS = {
  // Shank tucks the sawn-off into the back of his belt, takes a comb from his back pocket, turns
  // his good side to the camera and runs the comb back along his pompadour three times, puts it
  // away and draws again with a spin
  comb: {
    len: 3.75,
    in: 0.18,
    out: 0.4,
    // where the gun sits in his belt (chest space): stock up, barrels down the back of his jeans
    stowed: { at: [-0.1, 0.05, -0.215], rot: [Math.PI / 2, 0, 0.12] },
    // the comb up the side of his head (its length, then the way its teeth point), and leaning back a little
    aim: [[0, 1, -0.25], [1, 0, 0]],
    keys: [
      { t: 0.2, at: [-0.5, 0.18, -0.12], pole: [-1, 0, -0.3], twist: -0.15 },
      { t: 0.42, at: BELT, pole: [-0.7, 0, -0.7], twist: -0.3 },
      { t: 0.62, at: POCKET, pole: [-0.7, -0.1, -0.7], twist: -0.25 },
      { t: 0.84, at: [-0.5, 0.3, 0.05], pole: [-1, -0.4, 0], turn: 0.25 },
      primp(1.05, OFF),
      primp(1.12, TEMPLE),
      primp(1.36, EAR),
      primp(1.52, OFF),
      primp(1.58, TEMPLE),
      primp(1.82, EAR),
      primp(1.98, OFF),
      primp(2.04, TEMPLE),
      // a slow last one, and a look at the result
      primp(2.42, EAR, { nod: -0.14, look: 0.38 }),
      primp(2.62, [-0.31, 0.1, -0.14], { nod: -0.14, look: 0.38 }),
      { t: 2.84, at: [-0.52, 0.28, -0.06], pole: [-1, -0.3, -0.2], turn: 0.2 },
      { t: 3.02, at: POCKET, pole: [-0.7, -0.1, -0.7], twist: -0.25 },
      { t: 3.2, at: BELT, pole: [-0.7, 0, -0.7], twist: -0.3 },
      { t: 3.44, at: [-0.45, 0.22, 0.15], pole: [-1, 0, -0.2] },
    ],
    cues: [
      { t: 0.42, do: 'stow' },
      { t: 0.62, do: 'comb' },
      // each stroke tugs the quiff back a little as the comb leaves it
      { t: 1.36, do: 'tug' },
      { t: 1.82, do: 'tug' },
      { t: 2.42, do: 'tug' },
      { t: 3.02, do: 'pocket' },
      { t: 3.2, do: 'draw' },
      { t: 3.34, do: 'spin' },
    ],
  },
};
for (const def of Object.values(INTROS)) {
  for (const k of def.keys) k.pole = new THREE.Vector3().fromArray(k.pole).normalize();
  if (def.aim) {
    // the held thing's own axes: its length is +Z, its teeth (or edge) point down -Y
    const z = new THREE.Vector3().fromArray(def.aim[0]).normalize();
    const y = new THREE.Vector3().fromArray(def.aim[1]).negate();
    y.addScaledVector(z, -y.dot(z)).normalize();
    def.aim = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
  }
}

const UPPER = 0.3; // shoulder to elbow
const LOWER = -GRIP[1]; // elbow to the middle of the fist
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _ka = new THREE.Vector3();
const _kb = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _eu = new THREE.Euler();
const _bm = new THREE.Matrix4();
const _bp = new THREE.Vector3();
const _bq = new THREE.Quaternion();
const _bs = new THREE.Vector3();
const smooth = (k) => k * k * (3 - 2 * k);

/**
 * Two-bone reach for an arm as it is built here (hanging straight down, bending forward at the
 * elbow): sets `q` to the shoulder's turn that puts the fist at `to` (from the shoulder, in the
 * parent's space) with the elbow out toward `pole`, and returns the elbow's bend. A point out of
 * reach is reached for with the arm straight.
 */
function reach(to, pole, q) {
  const d = clamp(to.length(), UPPER - LOWER + 0.05, UPPER + LOWER - 0.001);
  const bend = Math.acos(clamp((d * d - UPPER * UPPER - LOWER * LOWER) / (2 * UPPER * LOWER), -1, 1));
  // the arm's own frame: the elbow's hinge, the line from shoulder to fist, and the side the elbow is on
  const fy = -UPPER - LOWER * Math.cos(bend);
  const fz = LOWER * Math.sin(bend);
  const fl = Math.hypot(fy, fz);
  _y.set(0, fy / fl, fz / fl);
  _z.set(0, -fz / fl, fy / fl);
  _m.makeBasis(_x.set(1, 0, 0), _y, _z).transpose();
  // the same frame where it has to be
  _y.copy(to).normalize();
  _z.copy(pole).addScaledVector(_y, -pole.dot(_y));
  if (_z.lengthSq() < 1e-6) _z.set(-1, 0, 0).addScaledVector(_y, _y.x);
  _z.normalize();
  _x.crossVectors(_y, _z);
  q.setFromRotationMatrix(_n.makeBasis(_x, _y, _z).multiply(_m));
  return bend;
}

const POSE = ['lean', 'roll', 'twist', 'drop', 'head', 'armL', 'armR', 'elbL', 'elbR', 'sprL', 'sprR', 'legL', 'legR', 'kneeL', 'kneeR', 'splay', 'tail'];

export class PlayerModel {
  /** `fx` is optional: with it, a hero whose look has a `wisp` colour trails it from the right shoulder. */
  constructor(scene, fx = null) {
    this.scene = scene;
    this.fx = fx;
    this.wisp = 0;
    this.slung = false;
    // Megumi's hand sign: whether the hero holds one, and how far into it the arms are (0..1)
    this.sign = false;
    this.signW = 0;
    this.slouch = 0;
    // Kai's board: whether the hero carries one, whether the game says he is on his ice, and how
    // far he is from carrying it (0) to riding it (1); past `glide` (m/s) he rides it anyway
    this.carry = false;
    this.glide = 0;
    this.ride = false;
    this.rideW = 0;
    // the quiff's spring: how far it is lifted (radians, + is up and back) and how fast it is moving
    this.quiffA = 0;
    this.quiffV = 0;
    this.group = new THREE.Group();
    // the hero keeps its faceted build: plain shading, each face lit on its own, no ink line
    this.mat = lit({ key: 'hero', toon: false, flat: true, ...hooks(GLOW_ATTR, { albedo: SEE_THROUGH(0.5, 1.9), post: RIM(0.55, 2.6) + HEADLIGHT(1.2) }) });
    scene.add(this.group);
    this.yaw = 0;
    this.phase = 0;
    this.time = 0;
    this.pose = {};
    this.target = {};
    for (const k of POSE) this.pose[k] = this.target[k] = 0;
    this.rig = null;
    // what the figure wears for its weapons (gear.js): the pieces on it, and what they were built from
    this.gear = [];
    this.worn = [];
    this.kit = [];
    this.held = [];
    this.kind = this.face = '';
    // the skin it wears (skins.js; '' is the hero's own look), what that hangs on it that moves on
    // its own, and how far it raises the figure (wheels, sandals)
    this.skin = '';
    this.extras = [];
    this.lift = 0;
  }

  /** One faceted mesh from parts, in the hero's material. */
  mesh(parts) {
    const m = new THREE.Mesh(merge(parts, { raw: true }), this.mat);
    m.castShadow = this.shadows !== false;
    m.receiveShadow = this.shadows !== false;
    return m;
  }

  /**
   * Build the figure for hero `ch`, in its skin `skinId` (skins.js) or, with none or one it does
   * not have, in its own look.
   */
  setCharacter(ch, skinId = '') {
    const skin = skinOf(ch.id, skinId);
    const look = skin ? { ...ch.look, ...skin.look } : ch.look;
    const c = palette(look);
    const face = look.head;
    this.skin = skin ? skin.id : '';
    this.wisp = look.wisp || 0;
    this.slung = !!look.slung;
    this.sign = !!look.sign;
    this.slouch = look.slouch || 0;
    this.carry = !!look.carry;
    // and the speed past which he is up on it whatever he is doing (his slides stop slowing there)
    this.glide = (ch.base && ch.base.freeSlide) || 0;
    this.lift = look.lift || 0;
    this.rideW = 0;
    const kind = BODY[face] || (TAIL_AT[face] ? face : 'hat');
    const g = this.group;
    while (g.children.length) {
      const o = g.children.pop();
      o.traverse((m) => m.geometry && m.geometry.dispose());
    }
    const mk = (parts) => this.mesh(parts);
    // each piece of the figure as the skin has it, or the hero's own (`base`) where it has none
    const dress = (slot, base, s) => (skin && skin[slot] ? skin[slot](c, base, s) : base());
    const body = new THREE.Group(); // pivots at the hips
    body.position.y = HIP + this.lift;
    body.rotation.order = 'YXZ'; // a turn on the spot (riding a board side-on) comes before the lean
    body.add(mk(dress('pelvis', () => pelvisParts(c, kind))));
    const chest = new THREE.Group(); // pivots at the waist
    chest.position.y = 0.1;
    chest.add(mk(dress('torso', () => torsoParts(c, kind))));
    const head = new THREE.Group();
    head.position.y = 0.58;
    head.add(mk(dress('head', () => headParts(c, face))));
    let quiff = null;
    if (face === 'pomp') {
      quiff = new THREE.Group();
      quiff.position.fromArray(QUIFF_AT);
      quiff.add(mk(dress('quiff', () => quiffParts(c))));
      head.add(quiff);
    }
    this.quiffA = this.quiffV = 0;
    const tail = new THREE.Group();
    tail.position.fromArray((skin && skin.tailAt) || TAIL_AT[kind]);
    tail.add(mk(dress('tail', () => tailParts(c, kind))));
    chest.add(head, tail);
    const arm = (s) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * (0.355 - (SLIM[kind] || 0)), 0.44, 0);
      shoulder.add(mk(dress('upperArm', () => upperArmParts(c, kind, s), s)));
      const fore = new THREE.Group();
      fore.position.y = -0.3;
      fore.add(mk(dress('foreArm', () => foreArmParts(c, kind), s)));
      shoulder.add(fore);
      chest.add(shoulder);
      return [shoulder, fore];
    };
    const leg = (s) => {
      const hip = new THREE.Group();
      hip.position.set(s * 0.125, -0.02, 0);
      hip.add(mk(dress('thigh', () => thighParts(c, kind), s)));
      const shin = new THREE.Group();
      shin.position.y = -THIGH;
      shin.add(mk(dress('shin', () => shinParts(c, kind), s)));
      hip.add(shin);
      body.add(hip);
      return [hip, shin];
    };
    const [armL, foreL] = arm(1);
    const [armR, foreR] = arm(-1);
    const [legL, shinL] = leg(1);
    const [legR, shinR] = leg(-1);
    body.add(chest);
    g.add(body);
    // what the right fist holds, and what it can swap that for in a flourish
    const inFist = (parts) => {
      const o = new THREE.Group();
      o.position.fromArray(GRIP);
      o.add(mk(parts));
      foreR.add(o);
      return o;
    };
    const gun = kind === 'pomp' ? inFist(dress('gun', () => gunParts(c))) : null;
    const crayon = kind === 'scribble' ? inFist(dress('crayon', () => crayonParts(look.crayon || 0xf08a24))) : null;
    this.introId = INTROS[look.intro] ? look.intro : '';
    this.intro = null;
    const comb = this.introId === 'comb' ? inFist(combParts(c.legs)) : null;
    if (comb) comb.visible = false;
    // Kai's board hangs from the figure itself, so it can go from under his arm to under his feet
    let board = null;
    if (this.carry) {
      board = new THREE.Group();
      board.add(mk(dress('board', () => boardParts(c))));
      g.add(board);
    }
    this.rig = { body, chest, head, quiff, tail, armL, armR, foreL, foreR, legL, legR, shinL, shinR, gun, comb, crayon, board };
    if (this.slung) {
      // the hand is on the jacket from the first frame, not on its way there
      Object.assign(this.pose, SLUNG);
      armL.rotation.set(-SLUNG.armL, 0, SLUNG.sprL);
      foreL.rotation.x = -SLUNG.elbL;
    }
    if (this.carry) {
      // the same for the board: tucked under the arm from the first frame
      Object.assign(this.pose, CARRY);
      armR.rotation.set(-CARRY.armR, 0, -CARRY.sprR);
      foreR.rotation.x = -CARRY.elbR;
      this.placeBoard();
    }
    this.tailSwing = TAIL_SWING[kind] || 1;
    // the same for a slouch and a sign: standing that way from the first frame
    chest.rotation.x = this.slouch;
    head.rotation.x = -this.slouch * 0.75;
    this.signW = this.sign ? 1 : 0;
    if (this.sign) this.holdSign(1);
    // what the skin hangs on the figure that moves on its own (a key that turns, wings that beat)
    this.extras = [];
    if (skin && skin.pieces) for (const p of skin.pieces(c)) this.extras.push(this.hang(p));
    // dressed in the hero's own weapon until told otherwise; one already in hand is not worn again
    this.kind = kind;
    this.face = face;
    this.kit = [{ id: ch.weapon, evo: false }];
    this.held = look.holds || [];
    this.gear = [];
    this.worn = null;
    this.wear(null);
  }

  /** Hang a piece (gear.js, skins.js) from the figure's joint `p.bone`: { bone, at, rot, parts, anim, trail }. */
  hang(p) {
    const obj = new THREE.Group();
    obj.position.fromArray(p.at || [0, 0, 0]);
    if (p.rot) obj.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
    if (p.parts.length) obj.add(this.mesh(p.parts));
    this.rig[p.bone].add(obj);
    return { ...p, at: obj.position.toArray(), obj };
  }

  /**
   * Put on the gear for a set of weapons: a run's weapons ({ def, evo }), or entries { id, evo },
   * or bare weapon ids. null is the hero's own starting weapon (the title screen, a rival who has
   * not said). Cheap when nothing has changed, so it can be called every frame. Returns whether
   * the figure was dressed again.
   */
  wear(list) {
    if (!this.rig) return false;
    const src = list || this.kit;
    const w = this.worn;
    if (w && w.length === src.length) {
      let same = true;
      for (let i = 0; i < src.length && same; i++) {
        const e = src[i];
        same = w[i].id === (typeof e === 'string' ? e : e.def ? e.def.id : e.id) && w[i].evo === (typeof e === 'object' && !!e.evo);
      }
      if (same) return false;
    }
    this.worn = src.map((e) => ({ id: typeof e === 'string' ? e : e.def ? e.def.id : e.id, evo: typeof e === 'object' && !!e.evo }));
    for (const p of this.gear) {
      p.obj.removeFromParent();
      p.obj.traverse((m) => m.geometry && m.geometry.dispose());
    }
    this.gear = [];
    for (const p of gearPieces(this.worn, this.kind, this.face, this.held)) if (this.rig[p.bone]) this.gear.push(this.hang(p));
    return true;
  }

  /**
   * x,y,z is the interpolated feet position.
   * Pose angles are in radians. Limb angles are "forward positive": a leg or arm at +0.8 has swung
   * toward where the hero faces. Legs are measured against the world, arms against the chest.
   */
  update(dt, pc, x, y, z, camYaw) {
    const r = this.rig;
    if (!r) return;
    const v = pc.vel;
    const hs = Math.hypot(v.x, v.z);
    const st = pc.state;
    // face the camera heading normally; face travel when committed to a slide, dash or high speed
    // Kai rides his board on his ice and down any slope he surfs, while he is moving, and anywhere
    // he is going faster than his slides slow (17.5 m/s)
    const fast = this.glide > 0 && hs > this.glide;
    const riding = this.carry && (this.ride || st === 'SURF' || fast) && !RIDE_FREE.has(st) && !pc.mantle && hs > 1.2;
    let want = camYaw;
    if ((st === 'SLIDE' || st === 'DASH' || st === 'AIR DASH' || st === 'SURF' || hs > 13 || riding) && hs > 1) want = Math.atan2(-v.x, -v.z);
    if (pc.mantle) want = Math.atan2(pc.mantle.nx, pc.mantle.nz);
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (1 - Math.exp(-16 * dt));
    const fy = this.yaw;
    // world right for this facing; velocity along it leans the body into strafes
    const rx = Math.cos(fy);
    const rz = -Math.sin(fy);
    const side = v.x * rx + v.z * rz;

    this.time += dt;
    this.phase += dt * Math.min(hs * 1.9, 9 + hs * 0.75);
    const sw = Math.sin(this.phase);
    const cw = Math.cos(this.phase);
    const t = this.target;
    for (const k of POSE) t[k] = 0;
    t.roll = clamp(side * 0.03, -0.35, 0.35);
    t.elbL = t.elbR = 0.2;
    t.sprL = t.sprR = 0.1;
    t.tail = 0.1 + clamp(hs / 20, 0, 1) * 0.95 + clamp(-v.y / 22, -0.25, 0.7);

    if (st === 'RUN' || st === 'CROUCH') {
      const a = clamp(hs / 7, 0, 1.3);
      const cr = st === 'CROUCH' ? 1 : 0;
      const amp = (cr ? 0.4 : 0.8) * a;
      t.legL = sw * amp + cr * 0.9;
      t.legR = -sw * amp + cr * 0.9;
      // the knee folds while its leg swings forward, and straightens to plant
      t.kneeL = (0.15 + Math.max(0, cw) * 1.2) * a * (cr ? 0.4 : 1) + cr * 1.75;
      t.kneeR = (0.15 + Math.max(0, -cw) * 1.2) * a * (cr ? 0.4 : 1) + cr * 1.75;
      t.armL = -sw * 0.75 * a;
      t.armR = sw * 0.75 * a;
      t.elbL = 0.22 + a * (0.8 + Math.max(0, -sw) * 0.4);
      t.elbR = 0.22 + a * (0.8 + Math.max(0, sw) * 0.4);
      t.lean = 0.1 * a + clamp((hs - 9) * 0.02, 0, 0.22) + cr * 0.4;
      t.twist = sw * 0.16 * a;
      t.drop = Math.abs(sw) * 0.04 * a + cr * 0.31;
      t.head = -cr * 0.3;
      if (a < 0.08) {
        // standing: breathe
        const b = Math.sin(this.time * 2.1);
        t.drop += 0.008 + b * 0.008;
        t.armL = t.armR = 0.04 + b * 0.015;
        t.sprL = t.sprR = 0.12 + b * 0.01;
      }
    } else if (st === 'SLIDE') {
      // feet first: lead leg out, other knee up, one hand trailing on the ground
      t.lean = -0.9;
      t.drop = 0.6;
      t.legR = 1.4;
      t.kneeR = 0.1;
      t.legL = 2.0;
      t.kneeL = 2.0;
      t.armL = -0.5;
      t.elbL = 0.25;
      t.sprL = 0.45;
      t.armR = 0.9;
      t.elbR = 0.7;
      t.sprR = 0.5;
      t.head = 0.55;
      t.twist = 0.2;
    } else if (st === 'DASH' || st === 'AIR DASH') {
      // thrown forward, arms swept back
      t.lean = 0.95;
      t.armL = -1.25;
      t.armR = -1.05;
      t.elbL = 0.15;
      t.elbR = 0.3;
      t.sprL = t.sprR = 0.32;
      t.legL = -0.55;
      t.kneeL = 0.35;
      t.legR = 0.25;
      t.kneeR = 1.3;
      t.head = -0.55;
    } else if (st === 'MANTLE') {
      t.armL = t.armR = 2.6;
      t.elbL = t.elbR = 0.5;
      t.legL = 0.6;
      t.kneeL = 1.1;
      t.legR = -0.15;
      t.kneeR = 0.35;
      t.lean = 0.12;
      t.head = -0.3;
    } else if (st === 'WALL SLIDE') {
      // the wall-side hand and foot drag on the wall
      const right = -(pc.wallNx * rx + pc.wallNz * rz) > 0;
      const near = right ? 'R' : 'L';
      const far = right ? 'L' : 'R';
      t['arm' + near] = 0.5;
      t['spr' + near] = 1.25;
      t['elb' + near] = 0.5;
      t['leg' + near] = 0.5;
      t['knee' + near] = 1.1;
      t['arm' + far] = -0.3;
      t['spr' + far] = 0.6;
      t['elb' + far] = 0.4;
      t['leg' + far] = -0.1;
      t['knee' + far] = 0.35;
      t.roll = right ? -0.18 : 0.18;
    } else if (st === 'SURF') {
      // riding a slope: low, side-on, arms out for balance, banked against the ramp
      t.legL = 0.75;
      t.legR = 0.55;
      t.kneeL = 1.35;
      t.kneeR = 1.15;
      t.drop = 0.2;
      t.armL = 0.2;
      t.armR = -0.2;
      t.sprL = t.sprR = 1.05;
      t.elbL = t.elbR = 0.35;
      t.lean = 0.15;
      t.twist = 0.5;
      t.splay = 0.2;
      const n = pc.groundN;
      t.roll = clamp(-(n.x * rx + n.z * rz) * 0.6, -0.45, 0.45);
    } else if (pc.slamming) {
      // dropping like a stone: one knee up, arms flung back
      t.legL = 1.2;
      t.kneeL = 1.6;
      t.legR = -0.1;
      t.kneeR = 0.1;
      t.armL = t.armR = -0.5;
      t.sprL = t.sprR = 0.9;
      t.lean = -0.12;
      t.head = 0.3;
    } else {
      // airborne: tuck on the way up, reach for the ground on the way down
      const up = clamp(v.y / 9, -1, 1);
      const rise = Math.max(0, up);
      const fall = Math.max(0, -up);
      t.legL = 0.35 + rise * 0.55;
      t.kneeL = 0.35 + rise * 0.85;
      t.legR = -0.2 + rise * 0.5;
      t.kneeR = 0.5 + rise * 0.4;
      t.armL = 0.25 - fall * 0.1;
      t.armR = 0.1;
      t.sprL = t.sprR = 0.55 + fall * 0.65;
      t.elbL = t.elbR = 0.55 - fall * 0.2;
      t.lean = clamp(hs / 30, 0, 0.45);
      t.splay = 0.06 + fall * 0.1;
    }

    // whatever the rest of him is doing, that hand does not let go of the jacket
    if (this.slung) Object.assign(t, SLUNG);
    // nor that arm of the board, unless he is up on it
    if (this.carry) Object.assign(t, riding ? RIDE : CARRY);
    this.rideW += ((riding ? 1 : 0) - this.rideW) * (1 - Math.exp(-10 * dt));
    const rw = smooth(this.rideW);

    const k = 1 - Math.exp(-18 * dt);
    const p = this.pose;
    for (const key of POSE) p[key] = lerp(p[key], t[key], k);
    r.body.rotation.set(p.lean, RIDE_TURN * rw, p.roll);
    r.body.position.y = HIP - p.drop + RIDE_LIFT * rw + this.lift;
    // a slouch tips the chest forward; the head mostly keeps looking ahead, so it juts (and on a
    // board, it looks back round along the board the way it is going)
    r.chest.rotation.set(this.slouch, p.twist, 0);
    r.head.rotation.set(p.head - p.lean * 0.5 - this.slouch * 0.75, lerp(-p.twist * 0.8, -RIDE_TURN - p.twist, rw), 0);
    r.armL.rotation.set(-p.armL, 0, p.sprL);
    r.armR.rotation.set(-p.armR, 0, -p.sprR);
    r.foreL.rotation.x = -p.elbL;
    r.foreR.rotation.x = -p.elbR;
    r.legL.rotation.set(-p.legL - p.lean, 0, p.splay);
    r.legR.rotation.set(-p.legR - p.lean, 0, -p.splay);
    r.shinL.rotation.x = p.kneeL;
    r.shinR.rotation.x = p.kneeR;
    if (this.sign) {
      // the hands stay locked together in front of him, except where he needs them
      const free = SIGN_FREE.has(st) || !!pc.mantle;
      this.signW += ((free ? 0 : 1) - this.signW) * (1 - Math.exp(-14 * dt));
      if (this.signW > 0.002) this.holdSign(this.signW);
    }
    // cloth streams behind with speed and lifts in a fall, but never swings through the back
    r.tail.rotation.x = Math.max(0.05, (p.tail + Math.sin(this.time * 9) * 0.05 * clamp(hs / 8, 0, 1.4)) * this.tailSwing - p.lean);
    if (r.quiff) {
      // the pompadour follows the same rise and fall as the jacket, but on a loose spring: the take-off
      // squashes it down over the brow, the fall throws it up, and it flops and bounces on landing
      const want = clamp(-v.y / 28, -0.1, 0.275);
      const h = Math.min(dt, 1 / 30);
      this.quiffV += ((want - this.quiffA) * 380 - this.quiffV * 11) * h;
      const a = this.quiffA + this.quiffV * h;
      this.quiffA = clamp(a, -0.175, 0.375);
      if (this.quiffA !== a) this.quiffV = 0;
      r.quiff.rotation.x = -this.quiffA;
    }
    this.group.position.set(x, y, z);
    this.group.rotation.y = fy + Math.PI; // model is built facing +Z, yaw 0 looks down -Z
    if (this.intro) this.flourish(dt);
    if (this.wisp && this.sign && this.fx && this.group.visible && this.signW > 0.6 && Math.random() < dt * 14) {
      // shadow dripping from the locked hands
      r.chest.updateWorldMatrix(true, false);
      _v.set((Math.random() - 0.5) * 0.08, SIGN.at[1] - 0.06, SIGN.at[2] + 0.03).applyMatrix4(r.chest.matrixWorld);
      this.fx.puff(_v.x, _v.y, _v.z, this.wisp, (Math.random() - 0.5) * 0.3, -0.5 - Math.random() * 0.4, (Math.random() - 0.5) * 0.3, 0.6, 0, 0.22);
    } else if (this.wisp && !this.sign && this.fx && this.group.visible && Math.random() < dt * 16) {
      // shadow lifting off the right shoulder, which is at the model's -X
      const cy = -Math.cos(fy);
      const sy = -Math.sin(fy);
      const lx = -0.4 + (Math.random() - 0.5) * 0.16;
      const lz = -0.12;
      this.fx.puff(x + lx * cy + lz * sy, y + HIP - p.drop + this.lift + 0.72, z - lx * sy + lz * cy, this.wisp, (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4, 0.55, 0, 0.3);
    }
    if (r.board) this.placeBoard();
    if (this.gear.length || this.extras.length) this.moveGear(dt, hs);
  }

  /**
   * Kai's board where it is this frame: under his right arm (CARRY), or under his feet (RIDE), or
   * on its way from one to the other as far as `rideW` says, with a hop in the middle.
   */
  placeBoard() {
    const r = this.rig;
    const k = smooth(this.rideW);
    r.body.updateMatrix();
    r.chest.updateMatrix();
    _bm.multiplyMatrices(r.body.matrix, r.chest.matrix).multiply(CARRY_M).decompose(_bp, _bq, _bs);
    _bp.lerp(RIDE_AT, k);
    _bp.y += Math.sin(k * Math.PI) * 0.3;
    _bq.slerp(RIDE_Q, k);
    r.board.position.copy(_bp);
    r.board.quaternion.copy(_bq);
  }

  /**
   * Both hands locked together in front of the chest (SIGN), laid over the pose already set by
   * `w` (0..1): each arm reaches its fist to the spot, elbows out and down.
   */
  holdSign(w) {
    const r = this.rig;
    const breath = Math.sin(this.time * 2.1) * 0.006;
    for (const s of [1, -1]) {
      const arm = s > 0 ? r.armL : r.armR;
      const fore = s > 0 ? r.foreL : r.foreR;
      _ka.set(s * SIGN.at[0], SIGN.at[1] + breath, SIGN.at[2]).sub(arm.position);
      _pole.set(s * SIGN.pole[0], SIGN.pole[1], SIGN.pole[2]).normalize();
      const bend = reach(_ka, _pole, _q);
      arm.quaternion.slerp(_q, w);
      fore.rotation.x = lerp(fore.rotation.x, -bend, w);
    }
  }

  /** Starts the hero's flourish (INTROS), if it has one and is not in the middle of it. Returns whether it started. */
  playIntro() {
    if (!this.introId || this.intro || !this.rig) return false;
    this.intro = { def: INTROS[this.introId], t: 0, cue: 0, hand: null, slide: null, spin: -1 };
    return true;
  }

  /** Ends a flourish where it is: whatever the fist held is back in it. */
  stopIntro() {
    if (!this.intro) return;
    this.intro = null;
    const r = this.rig;
    if (r.gun) {
      r.foreR.add(r.gun);
      r.gun.position.fromArray(GRIP);
      r.gun.rotation.set(0, 0, 0);
    }
    if (r.comb) r.comb.visible = false;
  }

  /** One frame of a flourish, laid over the pose update() has just set. */
  flourish(dt) {
    const it = this.intro;
    const def = it.def;
    const r = this.rig;
    it.t += dt;
    const t = it.t;
    if (t >= def.len) return this.stopIntro();
    // how much of the pose is the flourish's
    const w = smooth(clamp(t / def.in, 0, 1)) * smooth(clamp((def.len - t) / def.out, 0, 1));
    const keys = def.keys;
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
    const a = keys[i];
    const b = keys[Math.min(i + 1, keys.length - 1)];
    const f = b === a || t <= a.t ? 0 : smooth(clamp((t - a.t) / (b.t - a.t), 0, 1));
    const mix = (k) => lerp(a[k] || 0, b[k] || 0, f) * w;
    const twist = mix('twist');
    this.group.rotation.y += mix('turn');
    r.chest.rotation.y += twist;
    r.head.rotation.x += mix('nod');
    r.head.rotation.y += mix('look') - twist * 0.8;
    r.head.rotation.z += mix('tilt');
    r.head.updateMatrix();
    // where the fist is going, in the chest's space; it follows closely, which rounds off the corners
    const spot = (k, out) => (k.head ? out.fromArray(k.at).applyMatrix4(r.head.matrix) : out.fromArray(k.at));
    spot(a, _ka).lerp(spot(b, _kb), f);
    if (!it.hand) it.hand = _ka.clone();
    else it.hand.lerp(_ka, 1 - Math.exp(-24 * dt));
    _pole.copy(a.pole).lerp(b.pole, f);
    const bend = reach(_ka.copy(it.hand).sub(r.armR.position), _pole, _q);
    r.armR.quaternion.slerp(_q, w);
    r.foreR.rotation.x = lerp(r.foreR.rotation.x, -bend, w);
    // what the fist holds, turned in it to lie as the flourish wants it against the head
    const held = r.comb;
    if (held && def.aim) {
      const k = mix('aim');
      held.quaternion.identity();
      if (k > 0) {
        r.head.getWorldQuaternion(_qa).multiply(def.aim);
        held.quaternion.slerp(r.foreR.getWorldQuaternion(_qb).invert().multiply(_qa), k);
      }
    }
    // what happens now, with the arm where it is this frame (the gun changes hands where the fist is)
    while (it.cue < def.cues.length && def.cues[it.cue].t <= t) this.cue(def.cues[it.cue++].do);
    // the gun on its way into the belt or back into the fist, and its spin once it is out
    const gun = r.gun;
    const s = it.slide;
    if (s) {
      s.k = Math.min(1, s.k + dt / 0.16);
      const k = smooth(s.k);
      gun.position.lerpVectors(s.p0, s.p1, k);
      gun.quaternion.slerpQuaternions(s.q0, s.q1, k);
      if (s.k >= 1) it.slide = null;
    }
    if (it.spin >= 0 && gun) {
      it.spin = Math.min(1, it.spin + dt / 0.38);
      const u = 1 - it.spin;
      // fast off the finger, slowing into the grip
      _eu.set((1 - u * u * u) * Math.PI * 2, 0, 0);
      if (!s) gun.quaternion.identity();
      gun.quaternion.multiply(_q.setFromEuler(_eu));
      if (it.spin >= 1) it.spin = -1;
    }
  }

  /** Something that happens once in a flourish (INTROS cues). */
  cue(what) {
    const r = this.rig;
    const it = this.intro;
    // the gun changes hands where it is, then slides the rest of the way into place
    const move = (to, at, rot) => {
      if (!r.gun) return;
      this.group.updateMatrixWorld(true);
      to.attach(r.gun);
      it.slide = { k: 0, p0: r.gun.position.clone(), q0: r.gun.quaternion.clone(), p1: new THREE.Vector3().fromArray(at), q1: new THREE.Quaternion().setFromEuler(_eu.set(rot[0], rot[1], rot[2])) };
    };
    if (what === 'stow') move(r.chest, it.def.stowed.at, it.def.stowed.rot);
    else if (what === 'draw') move(r.foreR, GRIP, [0, 0, 0]);
    else if (what === 'spin') it.spin = 0;
    else if (what === 'comb' || what === 'pocket') {
      if (r.comb) r.comb.visible = what === 'comb';
    } else if (what === 'tug') this.quiffV += 2.5;
  }

  /**
   * The gear and the skin's pieces that move on their own (a halo bobbing, stones circling, a key
   * turning), and what burns or drifts off them.
   */
  moveGear(dt, hs) {
    const fx = this.fx && this.group.visible ? this.fx : null;
    for (const list of [this.gear, this.extras]) {
      for (const p of list) {
        if (p.anim) p.anim(p.obj, this.time, p);
        const tr = p.trail;
        if (!tr || !fx) continue;
        // `rate` puffs a second standing still, and `run` more for every m/s over a walk
        if (Math.random() >= dt * (tr.rate + (tr.run || 0) * Math.max(0, hs - 3))) continue;
        p.obj.updateWorldMatrix(true, false);
        _v.fromArray(tr.at).applyMatrix4(p.obj.matrixWorld);
        fx.puff(_v.x, _v.y, _v.z, tr.color, (Math.random() - 0.5) * 0.3, tr.rise === undefined ? 0.5 : tr.rise, (Math.random() - 0.5) * 0.3, tr.life || 0.35, 0, tr.size);
      }
    }
  }

  flash(on) {
    this.mat.emissive.setRGB(on ? 0.9 : 0, on ? 0.12 : 0, on ? 0.1 : 0);
  }
}
