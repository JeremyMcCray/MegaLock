// Procedural low-poly hero: a jointed figure (hips, chest, head, shoulders, elbows, knees, and a
// cape or scarf) built from tapered boxes and posed every frame from the movement state.
// Characters differ by palette, headgear and the kit they carry (CHARACTERS[].look in data.js),
// and each can wear a skin instead of its own look (skins.js).
// Every weapon the hero holds is worn on the figure as well (gear.js).

import * as THREE from 'three';
import { GEO, P, T, merge } from './geo.js';
import { lit, glow, hooks, GLOW_ATTR, RIM, HEADLIGHT, SEE_THROUGH } from './gfx.js';
import { clamp, lerp } from './util.js';
import { gearPieces } from './gear.js';
import { skinOf } from './skins.js';
import * as TUSK from './tusk.js';
import { rod, blade } from './tusk.js';
import { GORE, backsUp } from './gore.js';
import { NATTER } from './config.js';

export const HIP = 0.88; // hip joint height when standing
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
    // Snik's boar, Tusk (tusk.js)
    hog: look.hog || 0x6e4a3a,
    bristle: look.bristle || 0x241914,
    bristleTip: look.bristleTip || 0x9a6a44,
    tusk: look.tusk || 0xf2e8cc,
    snout: look.snout || 0x9a6660,
    hoof: look.hoof || 0x231a16,
    saddle: look.saddle || 0x6a4028,
    gore: look.gore || GORE.color, // the heat in his tusks while he gores (gore.js)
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
  // the long coat is closed to the hip in front; the rest of its skirt hangs from the tail
  if (kind === 'fringe') p.push(T(c.body, 0, -0.02, 0.01, 0.5, 0.44, 0.22, 0.33, 0.29, { shade: [0.8, 1] }));
  // the school jacket comes down just over the hips
  if (kind === 'spiky') p.push(T(c.body, 0, 0.0, 0.005, 0.45, 0.42, 0.16, 0.31, 0.29, { shade: [0.8, 1] }));
  // a goblin's breechcloth: a flap of leather front and back, hanging from a rope belt (torsoParts)
  if (kind === 'goblin') p.push(P(GEO.box, c.leather, 0, -0.07, 0.13, 0.17, 0.2, 0.025, null, -0.15), P(GEO.box, c.accent, 0, -0.07, -0.13, 0.19, 0.18, 0.025, null, 0.15));
  // Aaron: a brown sash round the waist, knotted at the left hip (its ends hang from the tail), and
  // the gear: a winch for the anchor line at the small of the back with a reel either side, and a
  // steam canister along each hip, nozzle back
  if (kind === 'tousled') {
    const sash = c.sash || c.leather;
    const dark = tone(c.metal, 0.55);
    p.push(
      P(GEO.box, sash, 0, 0.1, 0, 0.43, 0.11, 0.3, { shade: [0.85, 1.05] }),
      P(GEO.box, tone(sash, 0.8), 0, 0.1, 0, 0.44, 0.025, 0.31),
      P(GEO.ico, tone(sash, 1.15), 0.16, 0.1, 0.1, 0.1, 0.1, 0.08),
      P(GEO.box, dark, 0, 0.04, -0.17, 0.2, 0.13, 0.09),
      P(GEO.box, c.metal, 0, 0.04, -0.218, 0.14, 0.08, 0.012),
    );
    for (const side of [1, -1]) {
      p.push(
        P(GEO.cyl, c.metal, side * 0.13, 0.04, -0.18, 0.11, 0.06, 0.11, { top: tone(c.metal, 1.2) }, 0, 0, Math.PI / 2),
        P(GEO.cyl, c.metal, side * 0.265, -0.01, -0.07, 0.11, 0.4, 0.11, { top: tone(c.metal, 1.25), shade: [0.8, 1.1] }, Math.PI / 2 - 0.22),
        P(GEO.cyl, dark, side * 0.265, 0.025, 0.09, 0.125, 0.04, 0.125, null, Math.PI / 2 - 0.22),
        P(GEO.cone4, dark, side * 0.265, -0.06, -0.3, 0.06, 0.07, 0.06, null, -Math.PI / 2 - 0.22),
        P(GEO.box, c.trim, side * 0.2, 0.02, -0.06, 0.1, 0.03, 0.05),
      );
    }
  }
  // board shorts: a waistband with its drawstring hanging, a stripe down either side
  if (kind === 'shaggy') {
    p.push(P(GEO.box, tone(c.legs, 0.8), 0, 0.09, 0, 0.4, 0.06, 0.27), P(GEO.box, c.trim, 0.025, 0.04, 0.138, 0.014, 0.08, 0.01), P(GEO.box, c.trim, -0.025, 0.035, 0.138, 0.014, 0.07, 0.01));
    for (const s of [1, -1]) p.push(P(GEO.box, c.accent, s * 0.197, -0.03, 0, 0.012, 0.3, 0.12));
  }
  // Coil: the bottom of her leotard over her tights, cut high on the hip, a cream stripe round it
  if (kind === 'plume') {
    p.push(
      T(c.body, 0, 0.055, 0, 0.35, 0.41, 0.13, 0.255, 0.28, { shade: [0.85, 1.05] }),
      P(GEO.cone4, c.body, 0, -0.03, 0.118, 0.2, 0.1, 0.03, null, Math.PI),
      P(GEO.cone4, c.body, 0, -0.03, -0.118, 0.22, 0.1, 0.03, null, Math.PI),
      P(GEO.box, c.accent, 0, 0.075, 0, 0.395, 0.035, 0.285),
    );
  }
  // Bobbin: her pinafore's skirt, flared, a hem of running stitch round it and patches sewn on
  if (kind === 'yarn') {
    p.push(T(c.body, 0, -0.07, 0, 0.6, 0.38, 0.34, 0.5, 0.29, { shade: [0.78, 1.05] }), T(c.trim, 0, -0.245, 0, 0.57, 0.57, 0.04, 0.47, 0.47));
    for (let i = 0; i < 5; i++) for (const s of [1, -1]) p.push(P(GEO.box, c.trim, (i - 2) * 0.105, -0.185, s * 0.236, 0.055, 0.014, 0.012));
    p.push(
      P(GEO.box, c.patch, 0.13, -0.06, 0.2, 0.13, 0.13, 0.02, null, -0.3, 0, 0.18),
      P(GEO.box, c.patch2, -0.14, -0.08, -0.205, 0.14, 0.12, 0.02, null, 0.3, 0, -0.15),
      P(GEO.box, c.patch2, -0.262, -0.09, 0.03, 0.02, 0.12, 0.13, null, 0, 0, -0.3),
    );
    for (const s of [1, -1]) p.push(P(GEO.box, c.button, 0.13 + s * 0.06, -0.06, 0.213, 0.03, 0.01, 0.01, null, -0.3, 0, 0.18), P(GEO.box, c.button, 0.13, -0.06 + s * 0.06, 0.213 - s * 0.018, 0.01, 0.03, 0.01, null, -0.3, 0, 0.18));
  }
  // Ruckus: the top of his checked trousers, and their waistband
  if (kind === 'boater') {
    p.push(P(GEO.box, tone(c.legs, 0.8), 0, 0.1, 0, 0.425, 0.045, 0.275), P(GEO.box, c.check, 0, -0.02, 0, 0.392, 0.012, 0.262));
    for (const x of [-0.12, 0, 0.12]) p.push(P(GEO.box, c.check, x, 0.0, 0, 0.012, 0.19, 0.275));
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
  if (kind !== 'spiky' && kind !== 'scribble' && kind !== 'shaggy' && kind !== 'goblin' && kind !== 'tousled' && kind !== 'plume' && kind !== 'bob' && kind !== 'yarn' && kind !== 'boater') p.push(P(GEO.box, kind === 'cap' ? 0x3a3f4c : c.trim, 0, 0.015, 0, 0.44, 0.075, 0.3), P(GEO.box, 0xe9e2c6, 0, 0.015, 0.152, 0.09, 0.085, 0.02));
  switch (kind) {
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
          // each side of the cord lies on him: from the side of his neck to the top edge of his
          // chest, then down the front of it (one straight line would run through his chest)
          ...[1, -1].flatMap((s) => [
            stroke(0x2a2a30, [s * 0.082, 0.54, 0.02], [s * 0.05, 0.503, front(0.495) + 0.01], 0.012, 0.012),
            stroke(0x2a2a30, [s * 0.053, 0.508, front(0.495) + 0.007], [s * 0.01, 0.462, front(0.462) + 0.007], 0.012, 0.012),
          ]),
          P(GEO.cone4, 0xf4efe2, 0, 0.435, front(0.435) + 0.012, 0.045, 0.075, 0.02, null, Math.PI),
        ),
      );
      break;
    }
    case 'tousled': {
      // a military jacket cropped short at the ribs, open down the front over a white shirt, its
      // collar turned down, the crossed swords on a shield on its back and over his heart, and two
      // straps of the gear's harness down the shirt to the sash. `jacket(y)` is the jacket's depth
      // at a height, `shirt(y)` the shirt's
      const shirt = (y) => (y < 0.195 ? 0.25 + 0.03 * (y / 0.2) : 0.28 + 0.05 * ((y - 0.195) / 0.3)) / 2;
      const jacket = (y) => (0.31 + 0.045 * ((y - 0.235) / 0.27)) / 2;
      const lean = Math.atan(0.0225 / 0.27); // how far its front leans out toward the top
      p.push(
        T(c.body, 0, 0.37, -0.004, 0.455, 0.575, 0.27, 0.31, 0.355, { top: c.bodyLt }),
        P(GEO.box, c.bodyDk, 0, 0.243, -0.03, 0.462, 0.026, 0.25),
        // the shirt showing down the open front, and the lapels either side of it
        P(GEO.box, c.shirt, 0, 0.36, jacket(0.36) + 0.002, 0.12, 0.25, 0.012, null, lean),
        P(GEO.box, c.bodyDk, 0.078, 0.41, jacket(0.41) + 0.006, 0.055, 0.17, 0.012, null, lean, 0, 0.32),
        P(GEO.box, c.bodyDk, -0.078, 0.41, jacket(0.41) + 0.006, 0.055, 0.17, 0.012, null, lean, 0, -0.32),
        // the collar, turned down round the neck
        P(GEO.box, c.bodyLt, 0, 0.515, -0.05, 0.32, 0.055, 0.2),
        P(GEO.box, c.bodyLt, 0.1, 0.5, 0.09, 0.1, 0.05, 0.1, null, -0.3, 0, -0.35),
        P(GEO.box, c.bodyLt, -0.1, 0.5, 0.09, 0.1, 0.05, 0.1, null, -0.3, 0, 0.35),
        // the harness straps
        P(GEO.box, c.trim, 0.09, 0.13, shirt(0.13) + 0.004, 0.035, 0.24, 0.012),
        P(GEO.box, c.trim, -0.09, 0.13, shirt(0.13) + 0.004, 0.035, 0.24, 0.012),
        P(GEO.box, c.trim, 0.09, 0.13, -shirt(0.13) - 0.004, 0.035, 0.24, 0.012),
        P(GEO.box, c.trim, -0.09, 0.13, -shirt(0.13) - 0.004, 0.035, 0.24, 0.012),
        ...named('badge', ...badgeParts(c, 0, 0.375, -jacket(0.375) - 0.004, 1, -1), ...badgeParts(c, 0.135, 0.405, jacket(0.405) + 0.004, 0.5, 1, true)),
      );
      break;
    }
    case 'goblin': {
      // a jerkin of leather scraps stitched together, a ragged capelet over the shoulders (the
      // bottom of his hood), a necklace of teeth, a rope belt with a pouch on it, and his darts in a
      // quiver on his back. `front(y)` is how far forward the jerkin is at a height
      const front = (y) => (y < 0.195 ? 0.25 + 0.03 * (y / 0.2) : 0.28 + 0.05 * ((y - 0.195) / 0.3)) / 2;
      const thread = 0x2a1d14;
      for (const [x, y, w, h, col, a, side] of GOBLIN_PATCHES) {
        const z = side * (front(y) + 0.005);
        const col2 = col === 'accent' ? c.accent : col === 'leather' ? c.leather : tone(c.body, col);
        p.push(...named('patches', P(GEO.box, col2, x, y, z, w, h, 0.012, null, 0, 0, a)));
        // a stitch across its top and bottom edges, three to each
        for (const e of [1, -1]) {
          for (const k of [-0.33, 0, 0.33]) {
            const dx = k * w;
            const dy = (e * h) / 2;
            p.push(...named('patches', P(GEO.box, thread, x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a), z + side * 0.008, 0.01, 0.035, 0.006, null, 0, 0, a)));
          }
        }
      }
      p.push(
        // the capelet, its hem cut into points
        T(c.body, 0, 0.475, -0.01, 0.6 - slim * 2, 0.32, 0.17, 0.42, 0.3, { top: c.bodyLt }),
        // the rope belt, its knot and a pouch
        P(GEO.box, 0x9a8456, 0, 0.02, 0, 0.37, 0.045, 0.28),
        P(GEO.ico, 0x9a8456, -0.08, 0.02, 0.145, 0.06, 0.06, 0.05),
        P(GEO.box, c.leather, 0.17, -0.03, 0.08, 0.09, 0.11, 0.09, { top: tone(c.leather, 1.25) }),
        P(GEO.box, tone(c.leather, 1.3), 0.17, 0.02, 0.08, 0.1, 0.03, 0.1),
        // a strap from the right shoulder down across the chest to the quiver on his back
        P(GEO.box, c.leather, 0, 0.3, 0, 0.05, 0.62, 0.36, null, 0, 0, 0.62),
      );
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        p.push(blade(i % 2 ? c.body : tone(c.body, 0.78), [Math.sin(a) * (0.27 - slim), 0.41, Math.cos(a) * 0.19], [Math.sin(a) * 0.3, -1, Math.cos(a) * 0.3], 0.09 + (i % 3) * 0.02, 0.1, 0.03));
      }
      // the teeth, on a cord over the capelet
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.32;
        const y = 0.5 - Math.cos(a) * 0.06;
        p.push(...named('teeth', blade(c.trim, [Math.sin(a) * 0.15, y, Math.cos(a) * 0.205 + 0.01], [0, -1, 0.15], 0.05 + (i === 0 ? 0.03 : 0), 0.03, 0.02)));
      }
      p.push(...named('teeth', P(GEO.box, thread, 0, 0.47, 0.2, 0.28, 0.012, 0.012)));
      // the quiver: a leather tube slung across the back, red fluff on the ends of the darts in it
      p.push(
        ...named(
          'quiver',
          P(GEO.cyl, c.leather, 0.06, 0.32, -0.2, 0.13, 0.44, 0.13, { top: tone(c.leather, 1.3) }, 0, 0, -0.45),
          P(GEO.cyl, c.trim, 0.06, 0.32, -0.2, 0.145, 0.04, 0.145, null, 0, 0, -0.45),
          P(GEO.ico, 0xd8453a, 0.165, 0.55, -0.2, 0.08, 0.08, 0.08),
          P(GEO.ico, 0xe8704a, 0.2, 0.53, -0.23, 0.07, 0.07, 0.07),
          P(GEO.ico, 0xd8453a, 0.15, 0.54, -0.25, 0.07, 0.07, 0.07),
        ),
      );
      break;
    }
    case 'plume': {
      // a leotard striped round in cream, a gold choker, and the juggler's belt: a buckle like a
      // star, and three clubs hanging from loops on it, handles up, two on the right hip and one on
      // the left. `at(y)` is the width and depth of the chest at a height, as on Scrawl's paper.
      const at = (y) => {
        const lo = y < 0.195;
        const k = lo ? y / 0.2 : (y - 0.195) / 0.3;
        return lo ? [0.38 - slim + 0.05 * k, 0.25 + 0.03 * k] : [0.43 - slim + (0.15 - slim) * k, 0.28 + 0.05 * k];
      };
      for (const y of [0.1, 0.22, 0.34, 0.45]) {
        const [w, d] = at(y);
        p.push(P(GEO.box, c.accent, 0, y, 0, w + 0.008, 0.05, d + 0.008));
      }
      const [w0, d0] = at(0.015);
      p.push(
        P(GEO.cyl, 0xffd24a, 0, 0.535, 0, 0.165, 0.03, 0.165, { glow: 0.3 }),
        P(GEO.box, c.trim, 0, 0.015, 0, w0 + 0.02, 0.075, d0 + 0.02),
        P(GEO.oct, 0xffd24a, 0, 0.015, d0 / 2 + 0.016, 0.075, 0.075, 0.025, { glow: 0.5 }),
      );
      const club = (x, z) => [
        P(GEO.box, tone(c.trim, 1.4), x, 0.015, z, 0.05, 0.085, 0.05),
        P(GEO.ico, c.clubTip, x, 0.075, z, 0.045, 0.045, 0.045),
        P(GEO.box, c.club, x, -0.01, z, 0.026, 0.12, 0.026),
        P(GEO.cyl, c.club, x, -0.19, z, 0.095, 0.24, 0.095, { shade: [0.85, 1.05] }),
        P(GEO.cyl, c.clubTip, x, -0.12, z, 0.1, 0.035, 0.1),
        P(GEO.cone8, c.clubTip, x, -0.33, z, 0.09, 0.05, 0.09, null, Math.PI),
      ];
      p.push(...named('clubs', ...club(-0.245, 0.04), ...club(-0.215, -0.085), ...club(0.245, -0.01)));
      break;
    }
    case 'bob': {
      // a velvet tailcoat cut away at the waist in front, satin facings (`trim`) either side of a
      // shirt front and cravat, two gold buttons a side, and a collar that stands up round her jaw
      // to the nose, so that nobody ever sees her lips move. The tails hang from the tail
      // (tailParts). `front(y)` is how far forward the chest is at a height.
      const front = (y) => (y < 0.195 ? 0.25 + 0.03 * (y / 0.2) : 0.28 + 0.05 * ((y - 0.195) / 0.3)) / 2;
      const lean = Math.atan(0.025 / 0.3);
      p.push(
        P(GEO.box, c.linen, 0, 0.34, front(0.34) + 0.003, 0.13, 0.3, 0.012, null, lean),
        P(GEO.box, c.linen, 0, 0.47, front(0.47) + 0.014, 0.1, 0.07, 0.03),
        P(GEO.box, c.trim, 0.09, 0.37, front(0.37) + 0.007, 0.065, 0.27, 0.012, null, lean, 0, 0.28),
        P(GEO.box, c.trim, -0.09, 0.37, front(0.37) + 0.007, 0.065, 0.27, 0.012, null, lean, 0, -0.28),
        P(GEO.box, c.bodyDk, 0, 0.02, 0, 0.4 - slim, 0.05, 0.27),
        // the collar, standing up to the bridge of her nose, its satin lining showing at the top
        ...named('collar', T(c.body, 0, 0.615, -0.005, 0.34, 0.41, 0.2, 0.34, 0.425, { top: c.trim, shade: [0.85, 1.05] }), P(GEO.box, c.trim, 0, 0.6, -0.235, 0.3, 0.16, 0.012)),
      );
      for (const s of [1, -1]) for (const y of [0.13, 0.23]) p.push(P(GEO.box, c.accent, s * 0.085, y, front(y) + 0.009, 0.032, 0.032, 0.016, { glow: 0.35 }));
      break;
    }
    case 'yarn': {
      // a pinafore: the bib over a cream blouse with a round collar, a felt heart sewn on it, a
      // button at each strap, a seam up her side where the stuffing went in, and on her back, across
      // it, the great spool her thread pays out from
      p.push(
        P(GEO.box, c.trim, 0, 0.42, 0, 0.5 - slim, 0.17, 0.34, { shade: [0.95, 1.05] }),
        P(GEO.box, tone(c.trim, 0.92), 0.075, 0.49, 0.165, 0.13, 0.07, 0.03, null, 0, 0, -0.35),
        P(GEO.box, tone(c.trim, 0.92), -0.075, 0.49, 0.165, 0.13, 0.07, 0.03, null, 0, 0, 0.35),
        P(GEO.box, c.bodyLt, 0, 0.32, 0.162, 0.27, 0.22, 0.03),
        P(GEO.box, c.accent, 0, 0.1, 0, 0.41 - slim, 0.06, 0.285),
        P(GEO.box, c.patch2, 0, 0.32, 0.182, 0.066, 0.066, 0.016, null, 0, 0, Math.PI / 4),
        P(GEO.cyl, c.patch2, 0.024, 0.344, 0.182, 0.067, 0.016, 0.067, null, Math.PI / 2),
        P(GEO.cyl, c.patch2, -0.024, 0.344, 0.182, 0.067, 0.016, 0.067, null, Math.PI / 2),
      );
      for (const s of [1, -1]) {
        p.push(P(GEO.box, c.body, s * 0.13, 0.47, 0, 0.07, 0.13, 0.352), P(GEO.cyl, c.accent, s * 0.12, 0.405, 0.184, 0.05, 0.016, 0.05, { glow: 0.2 }, Math.PI / 2));
        for (const y of [0.16, 0.22, 0.28]) p.push(P(GEO.box, c.button, s * (0.2 - slim / 2 + (y - 0.1) * 0.12), y, 0.05, 0.02, 0.01, 0.05));
      }
      p.push(
        ...named(
          'spool',
          P(GEO.cyl12, c.yarn, 0, 0.28, -0.265, 0.2, 0.26, 0.2, { glow: 0.12 }, 0, 0, Math.PI / 2),
          P(GEO.cyl12, tone(c.yarn, 0.75), 0.065, 0.28, -0.265, 0.206, 0.012, 0.206, null, 0, 0, Math.PI / 2),
          P(GEO.cyl12, tone(c.yarn, 0.75), 0, 0.28, -0.265, 0.206, 0.012, 0.206, null, 0, 0, Math.PI / 2),
          P(GEO.cyl12, tone(c.yarn, 0.75), -0.065, 0.28, -0.265, 0.206, 0.012, 0.206, null, 0, 0, Math.PI / 2),
          P(GEO.cyl12, c.wood, 0.155, 0.28, -0.265, 0.28, 0.045, 0.28, { shade: [0.85, 1.1] }, 0, 0, Math.PI / 2),
          P(GEO.cyl12, c.wood, -0.155, 0.28, -0.265, 0.28, 0.045, 0.28, { shade: [0.85, 1.1] }, 0, 0, Math.PI / 2),
          P(GEO.cyl, tone(c.wood, 0.5), 0.18, 0.28, -0.265, 0.07, 0.01, 0.07, null, 0, 0, Math.PI / 2),
          P(GEO.cyl, tone(c.wood, 0.5), -0.18, 0.28, -0.265, 0.07, 0.01, 0.07, null, 0, 0, Math.PI / 2),
        ),
      );
      break;
    }
    case 'boater': {
      // a waistcoat open over a striped shirt, brass buttons down one edge of it and a bow tie; the
      // leather straps of the drum over both shoulders, buckled on the chest; a harmonica on a wire
      // rack in front of his mouth; and a brass horn up over his left shoulder, its bell forward.
      // The drum, its beater and the cymbals are pieces of their own (drumParts): they keep the beat.
      // `front(y)` is how far forward the chest is at a height.
      const front = (y) => (y < 0.195 ? 0.25 + 0.03 * (y / 0.2) : 0.28 + 0.05 * ((y - 0.195) / 0.3)) / 2;
      const lean = Math.atan(0.025 / 0.3);
      p.push(P(GEO.box, c.trim, 0, 0.27, front(0.27) + 0.004, 0.15, 0.44, 0.012, null, lean), P(GEO.box, c.trim, 0, 0.475, front(0.475) + 0.004, 0.22, 0.05, 0.04));
      for (const x of [-0.045, 0, 0.045]) p.push(P(GEO.box, c.stripe, x, 0.26, front(0.26) + 0.011, 0.014, 0.4, 0.006, null, lean));
      p.push(
        ...named(
          'bowtie',
          P(GEO.cone4, c.accent, 0.055, 0.45, front(0.45) + 0.03, 0.075, 0.1, 0.03, null, 0, 0, Math.PI / 2),
          P(GEO.cone4, c.accent, -0.055, 0.45, front(0.45) + 0.03, 0.075, 0.1, 0.03, null, 0, 0, -Math.PI / 2),
          P(GEO.box, tone(c.accent, 0.78), 0, 0.45, front(0.45) + 0.034, 0.032, 0.04, 0.03),
        ),
      );
      for (const y of [0.09, 0.17, 0.25]) p.push(P(GEO.ico, c.brass, 0.105, y, front(y) + 0.01, 0.03, 0.03, 0.02, { glow: 0.3 }));
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, c.leather, s * 0.17, 0.33, front(0.33) + 0.007, 0.05, 0.32, 0.014, null, lean),
          P(GEO.box, c.leather, s * 0.17, 0.502, -0.01, 0.05, 0.02, 0.35),
          P(GEO.box, c.brass, s * 0.17, 0.29, front(0.29) + 0.016, 0.062, 0.04, 0.01, { glow: 0.25 }),
        );
      }
      p.push(
        ...named(
          'harmonica',
          rod(GEO.box, c.metal, [0.13, 0.5, 0.1], [0.145, 0.63, 0.25], 0.012, 0.012),
          rod(GEO.box, c.metal, [-0.13, 0.5, 0.1], [-0.145, 0.63, 0.25], 0.012, 0.012),
          P(GEO.box, c.metal, 0, 0.632, 0.258, 0.29, 0.05, 0.055, { glow: 0.15 }),
          P(GEO.box, 0x2a2420, 0, 0.632, 0.279, 0.24, 0.02, 0.02),
        ),
        ...named(
          'horn',
          rod(GEO.cyl6, c.brass, [0.3, 0.3, -0.21], [0.36, 0.63, -0.15], 0.05, 0.05, { glow: 0.25 }),
          rod(GEO.cyl6, c.brass, [0.36, 0.63, -0.15], [0.36, 0.72, -0.03], 0.055, 0.055, { glow: 0.25 }),
          P(GEO.cone8, c.brass, 0.36, 0.72, 0.08, 0.3, 0.24, 0.3, { glow: 0.3, shade: [0.85, 1.15] }, -Math.PI / 2),
          P(GEO.cyl12, tone(c.brass, 0.35), 0.36, 0.72, 0.201, 0.25, 0.008, 0.25, null, Math.PI / 2),
        ),
      );
      break;
    }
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
    case 'cap':
    default: // a head with no case of its own is Zip's (see BODY)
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
    case 'tousled': {
      // big green eyes, a glint in each, under brows drawn down in a hard stare, and short dark hair
      // that falls every which way: uneven locks over the brow and down over the ears
      const iris = c.iris || 0x22b89c;
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, 0xf4f1ea, s * 0.085, 0.2, 0.166, 0.088, 0.072, 0.02),
          P(GEO.box, iris, s * 0.08, 0.198, 0.173, 0.052, 0.066, 0.012, { glow: 0.55 }),
          P(GEO.box, c.eye, s * 0.08, 0.196, 0.178, 0.022, 0.034, 0.008),
          P(GEO.box, 0xffffff, s * 0.08 + 0.013, 0.212, 0.18, 0.013, 0.013, 0.006, { glow: 1.2 }),
          P(GEO.box, c.hair, s * 0.088, 0.25, 0.172, 0.105, 0.026, 0.022, null, 0, 0, s * 0.22),
        );
      }
      nose();
      p.push(
        P(GEO.box, tone(c.skin, 0.66), 0, 0.078, 0.158, 0.075, 0.018, 0.02),
        P(GEO.box, c.hair, 0, 0.21, -0.115, 0.39, 0.34, 0.16),
        T(c.hair, 0, 0.405, -0.01, 0.42, 0.38, 0.12, 0.41, 0.35, { shade: [0.86, 1.04] }),
        P(GEO.box, c.hair, 0.18, 0.27, -0.02, 0.04, 0.2, 0.28),
        P(GEO.box, c.hair, -0.18, 0.27, -0.02, 0.04, 0.2, 0.28),
      );
      for (const [at, dir, len, w] of MESSY) p.push(tuft(c.hair, at, dir, len, w));
      break;
    }
    case 'goblin':
      return goblinHeadParts(c);
    case 'plume': {
      // bright eyes with a lash flicked out at each corner, rosy cheeks and a smile; dark hair
      // scraped back into a topknot with a sequinned band round it, and a feather standing up out
      // of the knot (`plume`), curling back at the tip: you can pick her out across the map
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, 0xf4f1ea, s * 0.083, 0.205, 0.166, 0.08, 0.065, 0.02),
          P(GEO.box, c.eye, s * 0.08, 0.2, 0.174, 0.04, 0.05, 0.012),
          P(GEO.box, 0xffffff, s * 0.08 + 0.011, 0.214, 0.179, 0.012, 0.012, 0.006, { glow: 1 }),
          P(GEO.box, c.eye, s * 0.128, 0.233, 0.169, 0.04, 0.014, 0.014, null, 0, 0, s * 0.5),
          P(GEO.box, c.hair, s * 0.085, 0.262, 0.172, 0.09, 0.018, 0.02, null, 0, 0, s * 0.12),
          P(GEO.box, 0xf08a8a, s * 0.112, 0.138, 0.166, 0.05, 0.03, 0.012),
        );
      }
      nose();
      p.push(
        P(GEO.box, 0xb8343a, 0, 0.082, 0.161, 0.085, 0.022, 0.02),
        P(GEO.box, c.hair, 0, 0.21, -0.115, 0.39, 0.34, 0.16),
        T(c.hair, 0, 0.4, -0.01, 0.41, 0.36, 0.11, 0.39, 0.33, { shade: [0.86, 1.04] }),
        P(GEO.box, c.hair, 0.178, 0.27, -0.02, 0.035, 0.2, 0.28),
        P(GEO.box, c.hair, -0.178, 0.27, -0.02, 0.035, 0.2, 0.28),
        P(GEO.ico, c.hair, 0, 0.49, -0.05, 0.2, 0.17, 0.2),
        P(GEO.box, c.accent, 0, 0.37, -0.005, 0.425, 0.035, 0.385),
        P(GEO.oct, c.plume, 0, 0.37, 0.2, 0.05, 0.065, 0.03, { glow: 0.8 }),
      );
      // the feather: a shaft of four lengths up and back, its vane wide enough to read from behind,
      // with barbs off either side, and a shorter one beside it in the leotard's red
      const quill = (pts, col, w) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          p.push(stroke(col, a, b, w * (1 - i * 0.2), 0.022));
          const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          for (const s of [1, -1]) p.push(tuft(col, m, [s, 0.7, -0.15], 0.07 * (1 - i * 0.15), 0.03));
        }
      };
      quill(
        [
          [0, 0.55, -0.05],
          [0.005, 0.7, -0.07],
          [0.01, 0.84, -0.12],
          [0.01, 0.95, -0.2],
          [0.005, 1.02, -0.3],
        ],
        c.plume,
        0.085,
      );
      quill(
        [
          [-0.04, 0.54, -0.06],
          [-0.08, 0.66, -0.09],
          [-0.11, 0.76, -0.15],
        ],
        c.body,
        0.06,
      );
      break;
    }
    case 'bob': {
      // heavy-lidded eyes (`iris`, violet), lined dark, that know something you do not, one brow up; a sleek
      // black bob with a blunt fringe, cut along the jaw. There is no mouth to draw: her collar
      // (torsoParts) comes up over it.
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, 0xf4f1ea, s * 0.085, 0.2, 0.166, 0.085, 0.055, 0.02),
          P(GEO.box, c.iris || 0x7a4aa8, s * 0.083, 0.196, 0.173, 0.045, 0.048, 0.012, { glow: 0.35 }),
          P(GEO.box, c.eye, s * 0.083, 0.195, 0.178, 0.02, 0.03, 0.008),
          P(GEO.box, c.eye, s * 0.085, 0.224, 0.173, 0.1, 0.02, 0.02),
          P(GEO.box, c.hair, s * 0.088, s > 0 ? 0.272 : 0.258, 0.172, 0.095, 0.018, 0.02, null, 0, 0, s > 0 ? -0.28 : -0.12),
        );
      }
      nose();
      p.push(
        P(GEO.box, c.hair, 0, 0.21, -0.12, 0.4, 0.36, 0.17),
        T(c.hair, 0, 0.405, -0.01, 0.42, 0.38, 0.12, 0.41, 0.36, { shade: [0.86, 1.04] }),
        P(GEO.box, c.hair, 0.185, 0.19, -0.005, 0.05, 0.36, 0.34),
        P(GEO.box, c.hair, -0.185, 0.19, -0.005, 0.05, 0.36, 0.34),
        P(GEO.box, c.hair, 0, 0.322, 0.166, 0.37, 0.08, 0.05),
        P(GEO.box, tone(c.hair, 3), 0.06, 0.462, 0.04, 0.13, 0.012, 0.18, { glow: 0.15 }),
      );
      break;
    }
    case 'boater': {
      // a round, cheerful face: small bright eyes under bushy brows, a big nose over a handlebar
      // moustache waxed up at the ends, red cheeks and sideburns; and a straw boater, flat on top,
      // a band round its crown
      eyes(c.eye);
      p.push(P(GEO.box, tone(c.skin, 0.84), 0, 0.15, 0.185, 0.075, 0.085, 0.06), P(GEO.box, c.hair, 0, 0.2, -0.125, 0.37, 0.28, 0.13));
      for (const s of [1, -1]) {
        p.push(
          P(GEO.box, c.hair, s * 0.085, 0.262, 0.17, 0.1, 0.03, 0.03, null, 0, 0, s * -0.15),
          P(GEO.box, c.hair, s * 0.065, 0.098, 0.182, 0.12, 0.045, 0.04, null, 0, 0, s * 0.22),
          P(GEO.ico, c.hair, s * 0.135, 0.122, 0.18, 0.05, 0.05, 0.04),
          P(GEO.cyl, 0xe58a7a, s * 0.13, 0.165, 0.166, 0.06, 0.012, 0.06, null, Math.PI / 2),
          P(GEO.box, c.hair, s * 0.172, 0.18, 0.02, 0.03, 0.2, 0.14),
        );
      }
      p.push(
        ...named(
          'hat',
          P(GEO.cyl12, c.straw, 0, 0.385, 0, 0.68, 0.028, 0.68, { shade: [0.9, 1.08] }),
          P(GEO.cyl12, tone(c.straw, 0.82), 0, 0.4, 0, 0.6, 0.004, 0.6),
          P(GEO.cyl12, c.straw, 0, 0.455, 0, 0.42, 0.12, 0.42, { top: tone(c.straw, 1.12) }),
          P(GEO.cyl12, c.band, 0, 0.422, 0, 0.432, 0.05, 0.432),
        ),
      );
      break;
    }
    case 'yarn': {
      // a linen face: one big button for an eye, sewn on with a cross of thread, and a cross of
      // stitches where the other came off; felt cheeks and a stitched smile a little too wide. A mop
      // of yarn, a fringe of thick strands over the brow (its braids hang from the tail: tailParts)
      const ink = c.button;
      p.push(
        P(GEO.cyl12, ink, -0.088, 0.215, 0.176, 0.125, 0.03, 0.125, null, Math.PI / 2),
        P(GEO.cyl12, tone(ink, 2.2), -0.088, 0.215, 0.19, 0.09, 0.012, 0.09, null, Math.PI / 2),
        P(GEO.box, c.yarn, -0.088, 0.215, 0.198, 0.05, 0.012, 0.01, { glow: 0.4 }, 0, 0, 0.78),
        P(GEO.box, c.yarn, -0.088, 0.215, 0.198, 0.05, 0.012, 0.01, { glow: 0.4 }, 0, 0, -0.78),
        P(GEO.box, ink, 0.088, 0.215, 0.174, 0.105, 0.022, 0.016, null, 0, 0, 0.78),
        P(GEO.box, ink, 0.088, 0.215, 0.174, 0.105, 0.022, 0.016, null, 0, 0, -0.78),
        P(GEO.box, ink, 0, 0.088, 0.162, 0.14, 0.014, 0.016),
        P(GEO.box, ink, 0.088, 0.104, 0.162, 0.055, 0.014, 0.016, null, 0, 0, 0.7),
        P(GEO.box, ink, -0.088, 0.104, 0.162, 0.055, 0.014, 0.016, null, 0, 0, -0.7),
        P(GEO.cone4, c.accent, 0, 0.158, 0.182, 0.05, 0.05, 0.035),
      );
      for (const x of [-0.05, 0, 0.05]) p.push(P(GEO.box, ink, x, 0.088, 0.164, 0.011, 0.044, 0.016));
      for (const s of [1, -1]) p.push(P(GEO.cyl, c.patch2, s * 0.125, 0.135, 0.163, 0.062, 0.014, 0.062, null, Math.PI / 2));
      p.push(
        P(GEO.box, c.hair, 0, 0.22, -0.12, 0.4, 0.36, 0.17),
        T(c.hair, 0, 0.41, -0.01, 0.43, 0.36, 0.13, 0.41, 0.34, { shade: [0.86, 1.05] }),
        P(GEO.box, tone(c.hair, 0.7), 0, 0.472, -0.03, 0.016, 0.02, 0.3),
      );
      // strands of yarn: over the crown, across the brow either way from the parting, down by the ears
      for (const s of [1, -1]) {
        for (let i = 0; i < 4; i++) {
          const x = s * (0.03 + i * 0.05);
          const k = i % 2 ? 1 : 1.12;
          p.push(P(GEO.box, tone(c.hair, k), x, 0.35 - i * 0.012, 0.178 - i * 0.004, 0.047, 0.115 + i * 0.014, 0.045, { shade: [0.82, 1.08] }, 0, 0, s * 0.16));
        }
        p.push(
          P(GEO.box, c.hair, s * 0.195, 0.25, 0.09, 0.05, 0.24, 0.07, { shade: [0.8, 1.05] }),
          P(GEO.box, tone(c.hair, 1.12), s * 0.2, 0.25, 0.01, 0.05, 0.27, 0.08, { shade: [0.8, 1.05] }),
          P(GEO.box, c.hair, s * 0.195, 0.24, -0.075, 0.05, 0.3, 0.08, { shade: [0.8, 1.05] }),
          // a bow at the side of her head, over the root of each braid
          P(GEO.cone4, c.accent, s * 0.235, 0.375, -0.1, 0.1, 0.12, 0.05, { shade: [0.85, 1.1] }, 0, 0, s * 0.3),
          P(GEO.cone4, c.accent, s * 0.235, 0.275, -0.1, 0.1, 0.12, 0.05, { shade: [0.85, 1.1] }, 0, 0, Math.PI - s * 0.3),
          P(GEO.ico, tone(c.accent, 0.8), s * 0.24, 0.325, -0.095, 0.06, 0.06, 0.06),
        );
      }
      break;
    }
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

// Aaron's hair (head space), as SHAG: each lock's root, the way it falls or sticks out, its length
// and its width. An uneven fringe over the brow, locks down over each ear, a mess on top and a
// little down the nape
const MESSY = [
  [[-0.13, 0.37, 0.165], [-0.25, -1, 0.35], 0.13, 0.11],
  [[-0.05, 0.38, 0.17], [0.1, -1, 0.42], 0.15, 0.12],
  [[0.04, 0.37, 0.17], [-0.15, -1, 0.35], 0.1, 0.11],
  [[0.125, 0.38, 0.16], [0.3, -1, 0.35], 0.14, 0.11],
  [[0.19, 0.34, 0.05], [0.25, -1, 0.12], 0.17, 0.11],
  [[0.19, 0.33, -0.06], [0.3, -1, -0.15], 0.15, 0.1],
  [[-0.19, 0.34, 0.05], [-0.25, -1, 0.12], 0.18, 0.11],
  [[-0.19, 0.33, -0.06], [-0.3, -1, -0.15], 0.14, 0.1],
  [[0.06, 0.44, 0.08], [0.5, 0.3, 0.7], 0.12, 0.13],
  [[-0.08, 0.45, 0.04], [-0.7, 0.35, 0.45], 0.12, 0.13],
  [[0.11, 0.44, -0.08], [0.75, 0.3, -0.4], 0.11, 0.13],
  [[-0.06, 0.45, -0.11], [-0.35, 0.35, -0.8], 0.12, 0.13],
  [[0.01, 0.46, -0.01], [0.15, 0.55, -0.6], 0.09, 0.13],
  [[0.07, 0.17, -0.19], [0.2, -1, -0.35], 0.14, 0.12],
  [[-0.07, 0.17, -0.19], [-0.2, -1, -0.35], 0.14, 0.12],
];

/**
 * Aaron's badge: two swords crossed over a shield, `k` times the size of the one on his back, at
 * (x, y, z) on a face looking along `facing` (+1 forward, -1 back). The shield is a pale plate
 * pointed at the bottom with a dark rim, the swords steel with dark hilts, points up. A `small`
 * one (over his heart) leaves out the rim and the hilts, which would not show.
 */
function badgeParts(c, x, y, z, k, facing, small = false) {
  const f = facing;
  const badge = c.badge || 0xf1e6c8;
  const rim = tone(c.body, 0.45);
  const steel = c.steel || 0x8e9aab;
  const p = small
    ? []
    : [P(GEO.box, rim, x, y + 0.012 * k, z, 0.17 * k, 0.14 * k, 0.008), P(GEO.cone4, rim, x, y - 0.077 * k, z, 0.17 * k, 0.075 * k, 0.008, null, 0, 0, Math.PI)];
  p.push(
    P(GEO.box, badge, x, y + 0.012 * k, z + f * 0.004, 0.145 * k, 0.12 * k, 0.008),
    P(GEO.cone4, badge, x, y - 0.07 * k, z + f * 0.004, 0.145 * k, 0.06 * k, 0.008, null, 0, 0, Math.PI),
  );
  for (const s of [1, -1]) {
    // each sword leans across the other, its hilt low on one side and its point high on the other
    const a = s * 0.62;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const at = (d) => [x - sa * d * k, y + ca * d * k, z + f * 0.009];
    const blade = at(0.025);
    const guard = at(-0.06);
    const grip = at(-0.085);
    p.push(P(GEO.box, steel, blade[0], blade[1], blade[2], 0.018 * k, 0.17 * k, 0.006, null, 0, 0, a));
    if (!small) p.push(P(GEO.box, rim, guard[0], guard[1], guard[2] + f * 0.002, 0.06 * k, 0.014 * k, 0.006, null, 0, 0, a), P(GEO.box, rim, grip[0], grip[1], grip[2] + f * 0.002, 0.016 * k, 0.04 * k, 0.006, null, 0, 0, a));
  }
  return p;
}

/** A straight line of ink (or anything else) from a to b: a box `w` wide and `d` deep along it. */
function stroke(color, a, b, w, d) {
  _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _v.length();
  _eu.setFromQuaternion(_q.setFromUnitVectors(_up, _v.normalize()));
  return P(GEO.box, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, null, _eu.x, _eu.y, _eu.z);
}

// Patches on Snik's jerkin (chest space): [x, y, width, height, colour, tilt, front (1) or back (-1)].
// The colour is 'accent', 'leather' or a shade of the jerkin's own.
const GOBLIN_PATCHES = [
  [0.075, 0.27, 0.12, 0.11, 'accent', 0.12, 1],
  [-0.085, 0.13, 0.11, 0.1, 'leather', -0.1, 1],
  [0.09, 0.06, 0.09, 0.08, 1.3, 0.2, 1],
  [-0.06, 0.3, 0.13, 0.12, 1.25, -0.15, -1],
  [0.09, 0.12, 0.1, 0.09, 'accent', 0.1, -1],
];

/**
 * Snik's head: a long-nosed goblin face with yellow eyes under a heavy brow, cheeks puffed out
 * round the blowpipe, ears out to the sides as long as his head is wide, and a hood of leather
 * patches over it all, its long tip hanging down his back (tailParts).
 */
function goblinHeadParts(c) {
  const sk = c.skin;
  const dk = tone(sk, 0.76);
  const thread = 0x2a1d14;
  const p = [
    T(sk, 0, 0.19, -0.005, 0.27, 0.31, 0.32, 0.29, 0.33, { shade: [0.88, 1.05] }),
    // the brow, scowling: lower in the middle
    P(GEO.box, dk, 0.07, 0.268, 0.163, 0.12, 0.045, 0.06, null, 0, 0, -0.3),
    P(GEO.box, dk, -0.07, 0.268, 0.163, 0.12, 0.045, 0.06, null, 0, 0, 0.3),
    // a long hooked nose with a wart on it
    P(GEO.box, sk, 0, 0.2, 0.17, 0.06, 0.08, 0.05),
    P(GEO.cone4, sk, 0, 0.165, 0.26, 0.08, 0.22, 0.07, null, Math.PI / 2 + 0.5, 0, Math.PI / 4),
    P(GEO.ico, dk, 0.025, 0.19, 0.24, 0.035, 0.035, 0.035),
    // cheeks puffed out to blow, the lips pursed round the mouthpiece, a jutting chin
    P(GEO.ico, tone(sk, 1.06), 0.095, 0.105, 0.125, 0.13, 0.11, 0.12),
    P(GEO.ico, tone(sk, 1.06), -0.095, 0.105, 0.125, 0.13, 0.11, 0.12),
    P(GEO.cyl, tone(sk, 0.68), 0, PIPE.at[1], 0.17, 0.08, 0.05, 0.07, null, Math.PI / 2),
    P(GEO.box, sk, 0, 0.03, 0.115, 0.13, 0.07, 0.1),
    // a snaggle tooth up over the lip
    P(GEO.cone4, c.trim, 0.045, 0.12, 0.185, 0.025, 0.045, 0.02),
  ];
  for (const s of [1, -1]) {
    p.push(
      // narrow yellow eyes, each with a slit of a pupil
      P(GEO.box, 0xffd23a, s * 0.075, 0.222, 0.166, 0.072, 0.034, 0.02, { glow: 1.2 }, 0, 0, s * 0.15),
      P(GEO.box, 0x140c06, s * 0.07, 0.222, 0.177, 0.016, 0.034, 0.008),
      // ears: long blades out to the sides and a little up and back, a darker inside, a notch bitten out of one
      blade(sk, [s * 0.15, 0.215, -0.02], [s, 0.32, -0.3], 0.52, 0.19, 0.045, { shade: [0.9, 1.08] }),
      blade(tone(sk, 0.62), [s * 0.17, 0.218, -0.003], [s, 0.32, -0.3], 0.4, 0.11, 0.02),
      // the edge of the hood down each side of the face
      P(GEO.box, c.leather, s * 0.15, 0.22, 0.118, 0.06, 0.3, 0.05, null, 0, 0, s * 0.12),
    );
  }
  // an iron ring through the left ear
  p.push(P(GEO.torus, 0xd9b25a, 0.4, 0.27, -0.12, 0.09, 0.09, 0.4, { glow: 0.25 }, 0, Math.PI / 2 - 0.3, 0));
  p.push(
    // the hood: a round cowl over the back and top of the head, its rim of darker leather framing
    // the face, and its long tip sticking out back over the crown and flopping down
    P(GEO.dodec, c.body, 0, 0.24, -0.075, 0.42, 0.4, 0.4, { shade: [0.85, 1.1] }),
    P(GEO.box, c.leather, 0, 0.375, 0.1, 0.3, 0.06, 0.08, null, 0.35),
    blade(c.body, [0, 0.36, -0.18], [0, 0.45, -1], 0.26, 0.2, 0.18, { top: c.bodyLt }),
    blade(tone(c.body, 0.9), [0, 0.46, -0.4], [0, -1, -0.55], 0.24, 0.13, 0.11),
    rod(GEO.box, 0x2a1d14, [0, 0.27, -0.5], [0, 0.2, -0.5], 0.012, 0.012),
    blade(c.trim, [0, 0.2, -0.5], [0, -1, 0.1], 0.07, 0.035, 0.025),
  );
  // patches on the hood, each with its stitches
  for (const [x, y, z, w, h, col, rx, ry] of [
    [0.07, 0.445, -0.04, 0.11, 0.09, c.accent, -Math.PI / 2, 0],
    [-0.09, 0.43, -0.12, 0.09, 0.08, tone(c.body, 1.3), -Math.PI / 2, 0],
    [0, 0.2, -0.283, 0.13, 0.11, c.leather, 0, Math.PI],
  ]) {
    p.push(P(GEO.box, col, x, y, z, w, h, 0.014, null, rx, ry, 0));
    for (const k of [-0.33, 0, 0.33]) {
      // (on the crown the patch lies flat, so its edges run along z)
      if (rx) p.push(P(GEO.box, thread, x + k * w, y + 0.009, z + h / 2, 0.01, 0.006, 0.035), P(GEO.box, thread, x + k * w, y + 0.009, z - h / 2, 0.01, 0.006, 0.035));
      else p.push(P(GEO.box, thread, x + k * w, y + h / 2, z - 0.009, 0.01, 0.035, 0.006), P(GEO.box, thread, x + k * w, y - h / 2, z - 0.009, 0.01, 0.035, 0.006));
    }
  }
  return p;
}

// Snik's blowpipe, in head space: from the mouthpiece at his lips out to the muzzle, and where along
// it (0..1) each hand holds it, left (front) and right (back)
export const PIPE = { at: [0, 0.095, 0.19], to: [0, 0.005, 0.95], left: 0.4, right: 0.2 };

/** A point along the blowpipe (head space), `k` of the way from the mouthpiece to the muzzle. */
function onPipe(k, out) {
  return out.set(lerp(PIPE.at[0], PIPE.to[0], k), lerp(PIPE.at[1], PIPE.to[1], k), lerp(PIPE.at[2], PIPE.to[2], k));
}

/**
 * The blowpipe: a long bone tube in three lengths with a knuckle at each joint, a dark mouthpiece,
 * the muzzle flared, leather wound round it where the hands go, and a charm hanging off the end:
 * a tooth and two red feathers on a cord.
 */
function pipeParts(c) {
  const bone = c.trim;
  const knuckle = tone(bone, 0.8);
  const pt = (k) => [lerp(PIPE.at[0], PIPE.to[0], k), lerp(PIPE.at[1], PIPE.to[1], k), lerp(PIPE.at[2], PIPE.to[2], k)];
  const p = [rod(GEO.cyl6, bone, PIPE.at, PIPE.to, 0.065, 0.065, { shade: [0.9, 1.08] }), rod(GEO.cyl6, 0x2a1d14, pt(-0.01), pt(0.04), 0.08, 0.08)];
  for (const k of [0.3, 0.62]) p.push(rod(GEO.cyl6, knuckle, pt(k - 0.025), pt(k + 0.025), 0.09, 0.09));
  for (const k of [PIPE.right, PIPE.left]) p.push(rod(GEO.cyl6, c.leather, pt(k - 0.06), pt(k + 0.06), 0.08, 0.08));
  p.push(rod(GEO.cone, bone, pt(1.05), pt(0.93), 0.12, 0.12), rod(GEO.cyl6, 0x1a120c, pt(1.045), pt(1.055), 0.07, 0.07));
  const end = pt(0.9);
  p.push(
    rod(GEO.box, 0x2a1d14, end, [end[0], end[1] - 0.16, end[2] + 0.01], 0.012, 0.012),
    blade(c.trim, [end[0], end[1] - 0.16, end[2] + 0.01], [0, -1, 0.1], 0.06, 0.03, 0.02),
    blade(0xd8453a, [end[0], end[1] - 0.12, end[2]], [0.4, -1, -0.3], 0.14, 0.045, 0.012),
    blade(0xe8704a, [end[0], end[1] - 0.12, end[2]], [-0.3, -1, -0.4], 0.12, 0.04, 0.012),
  );
  return p;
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
  // a scrawny green arm out of the jerkin's shoulder, a leather patch on top
  if (kind === 'goblin') return [P(GEO.box, c.body, 0, -0.025, 0, 0.15, 0.11, 0.16, { top: c.bodyLt }), P(GEO.box, c.leather, s * 0.02, 0.025, 0, 0.12, 0.03, 0.13, null, 0, 0, s * 0.2), T(c.skin, 0, -0.17, 0, 0.075, 0.095, 0.28, 0.08, 0.1, { shade: [0.9, 1.05] })];
  // the jacket's sleeves on a lean arm
  if (kind === 'tousled') return [P(GEO.box, c.bodyLt, 0, -0.03, 0, 0.17, 0.14, 0.185), T(c.body, 0, -0.17, 0, 0.115, 0.14, 0.28, 0.12, 0.15)];
  // narrow shoulders in a fitted jacket
  if (kind === 'spiky') return [P(GEO.box, c.body, 0, -0.03, 0, 0.16, 0.14, 0.18, { top: c.bodyLt }), T(c.body, 0, -0.17, 0, 0.11, 0.135, 0.28, 0.115, 0.15)];
  // Coil: the leotard's strap over a bare, thin arm
  if (kind === 'plume') return [P(GEO.box, c.body, 0, -0.025, 0, 0.14, 0.11, 0.15, { top: c.bodyLt }), T(c.skin, 0, -0.17, 0, 0.085, 0.1, 0.28, 0.09, 0.105, { shade: [0.9, 1.05] })];
  // Hush: the tailcoat's velvet sleeve
  if (kind === 'bob') return [P(GEO.box, c.bodyLt, 0, -0.03, 0, 0.16, 0.13, 0.17), T(c.body, 0, -0.17, 0, 0.11, 0.135, 0.28, 0.115, 0.145)];
  // Ruckus: a shirt sleeve with a stripe round it, held up by a garter
  if (kind === 'boater') return [P(GEO.box, c.trim, 0, -0.03, 0, 0.19, 0.15, 0.2, { shade: [0.9, 1.05] }), T(c.trim, 0, -0.17, 0, 0.125, 0.155, 0.28, 0.13, 0.16), P(GEO.box, c.stripe, 0, -0.12, 0, 0.163, 0.02, 0.168), P(GEO.box, c.band, 0, -0.22, 0, 0.148, 0.035, 0.153)];
  // Bobbin: the blouse's puffed sleeve over a thin linen arm
  if (kind === 'yarn') return [P(GEO.ico1, c.trim, 0, -0.045, 0, 0.2, 0.19, 0.2, { shade: [0.85, 1.08] }), P(GEO.box, c.accent, 0, -0.135, 0, 0.115, 0.025, 0.12), T(c.skin, 0, -0.2, 0, 0.09, 0.095, 0.22, 0.095, 0.1, { shade: [0.9, 1.05] })];
  const p = [P(GEO.box, c.bodyLt, 0, -0.03, 0, 0.19, 0.15, 0.2), T(c.body, 0, -0.17, 0, 0.125, 0.155, 0.28, 0.13, 0.16)];
  return p;
}

// `bare`: the hands hold nothing (look.fold)
function foreArmParts(c, kind, bare) {
  switch (kind) {
    case 'pomp': // the sawn-off in the right hand is a piece of its own (gunParts)
      return [T(c.skin, 0, -0.12, 0, 0.115, 0.145, 0.24, 0.115, 0.145), P(GEO.box, c.trim, 0, -0.2, 0, 0.135, 0.06, 0.135), P(GEO.box, c.skin, 0, -0.29, 0.005, 0.12, 0.11, 0.13)];
    case 'fringe': {
      // coat sleeves, black gloves, and a dagger in each fist unless the hands are bare
      const p = [
        T(c.body, 0, -0.12, 0, 0.11, 0.13, 0.24, 0.11, 0.13),
        P(GEO.box, c.trim, 0, -0.215, 0, 0.14, 0.04, 0.14),
        P(GEO.box, 0x121218, 0, -0.285, 0.005, 0.115, 0.11, 0.125),
      ];
      if (!bare) {
        p.push(
          P(GEO.box, c.trim, 0, -0.29, 0.085, 0.13, 0.035, 0.03),
          P(GEO.cone4, c.metal, 0, -0.29, 0.25, 0.075, 0.32, 0.03, { glow: 0.35 }, Math.PI / 2),
          P(GEO.box, c.accent, 0, -0.29, 0.2, 0.012, 0.036, 0.2, { glow: 1.6 }),
        );
      }
      return p;
    }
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
    case 'tousled': // jacket sleeves to the wrist, and a long blade in each fist: its grip through the fist, a guard, and the blade out ahead, edge down
      return [
        T(c.body, 0, -0.12, 0, 0.1, 0.12, 0.24, 0.1, 0.12),
        P(GEO.box, c.bodyDk, 0, -0.215, 0, 0.125, 0.04, 0.125),
        P(GEO.box, c.skin, 0, -0.285, 0.005, 0.105, 0.105, 0.115, { shade: [0.9, 1.05] }),
        P(GEO.box, 0x2a2d34, 0, -0.29, 0.0, 0.06, 0.07, 0.24),
        P(GEO.box, c.metal, 0, -0.295, 0.14, 0.035, 0.1, 0.03),
        P(GEO.box, BLADE_STEEL, 0, -0.305, 0.49, 0.014, 0.07, 0.66, { glow: 0.15, shade: [0.85, 1.15] }),
        P(GEO.box, 0xffffff, 0, -0.338, 0.49, 0.016, 0.008, 0.66, { glow: 0.5 }),
        P(GEO.cone4, BLADE_STEEL, 0, -0.305, 0.86, 0.014, 0.09, 0.07, { glow: 0.15 }, Math.PI / 2),
      ];
    case 'goblin': // a thin arm, a laced leather bracer, a big knobbly hand closed round the blowpipe
      return [
        T(c.skin, 0, -0.12, 0, 0.065, 0.08, 0.24, 0.07, 0.085),
        P(GEO.ico, tone(c.skin, 0.9), 0, -0.005, 0, 0.1, 0.1, 0.1),
        T(c.leather, 0, -0.165, 0, 0.11, 0.1, 0.12, 0.115, 0.105),
        P(GEO.box, 0x9a8456, 0, -0.165, 0.055, 0.012, 0.11, 0.012),
        P(GEO.box, c.skin, 0, -0.285, 0.01, 0.105, 0.1, 0.115, { shade: [0.9, 1.05] }),
        P(GEO.box, tone(c.skin, 0.88), 0, -0.3, 0.07, 0.1, 0.04, 0.03),
        P(GEO.cone4, tone(c.skin, 0.55), 0.035, -0.325, 0.075, 0.02, 0.04, 0.02, null, Math.PI),
        P(GEO.cone4, tone(c.skin, 0.55), -0.035, -0.325, 0.075, 0.02, 0.04, 0.02, null, Math.PI),
      ];
    case 'plume': // a bare forearm, a cream band at the wrist and a small hand
      return [T(c.skin, 0, -0.12, 0, 0.075, 0.09, 0.24, 0.08, 0.095), P(GEO.box, c.accent, 0, -0.21, 0, 0.1, 0.045, 0.1), P(GEO.box, c.skin, 0, -0.285, 0.005, 0.09, 0.1, 0.105, { shade: [0.9, 1.05] })];
    case 'yarn': { // stuffed linen, stitched round at the elbow and up the inside, and a mitten of a hand
      const p = [P(GEO.box, c.button, 0, 0.0, 0, 0.096, 0.014, 0.106), T(c.skin, 0, -0.12, 0, 0.1, 0.09, 0.24, 0.105, 0.095, { shade: [0.92, 1.05] }), P(GEO.ico1, c.skin, 0, -0.285, 0.005, 0.13, 0.14, 0.14, { shade: [0.9, 1.05] }), P(GEO.box, tone(c.skin, 0.95), 0, -0.27, 0.075, 0.05, 0.05, 0.05)];
      for (const y of [-0.07, -0.115, -0.16]) p.push(P(GEO.box, c.button, 0, y, 0.05, 0.036, 0.01, 0.012));
      return p;
    }
    case 'boater': // the sleeve rolled to the elbow, a bare forearm and a big hand
      return [P(GEO.box, c.trim, 0, -0.02, 0, 0.14, 0.07, 0.145), T(c.skin, 0, -0.13, 0, 0.1, 0.12, 0.22, 0.1, 0.12, { shade: [0.9, 1.05] }), P(GEO.box, c.skin, 0, -0.285, 0.005, 0.115, 0.11, 0.13, { shade: [0.9, 1.05] })];
    case 'bob': // velvet to the wrist, a shirt cuff, and a white glove
      return [T(c.body, 0, -0.12, 0, 0.1, 0.12, 0.24, 0.1, 0.12), P(GEO.box, c.linen, 0, -0.215, 0, 0.12, 0.04, 0.12), P(GEO.box, c.linen, 0, -0.29, 0.005, 0.1, 0.11, 0.115, { shade: [0.9, 1.05] })];
    case 'cap':
    default:
      return [T(c.skin, 0, -0.12, 0, 0.1, 0.12, 0.24, 0.1, 0.12), P(GEO.box, c.accent, 0, -0.2, 0, 0.125, 0.05, 0.125), P(GEO.box, 0x3a3f4c, 0, -0.285, 0.005, 0.115, 0.11, 0.13)];
  }
}

// What a fist holds is built around the grip, the middle of the fist (forearm space), so it can
// leave the hand and come back: Shank's sawn-off goes into his belt for the comb (INTROS).
export const GRIP = [0, -0.29, 0];
const BLADE_STEEL = 0xd5dde6; // Aaron's blades

function gunParts(c) {
  return [
    P(GEO.box, 0x5a3a22, 0, -0.01, -0.07, 0.05, 0.085, 0.16),
    P(GEO.box, c.metal, 0, 0, 0.1, 0.085, 0.075, 0.18),
    P(GEO.box, tone(c.metal, 0.6), 0.021, 0.01, 0.34, 0.038, 0.045, 0.34),
    P(GEO.box, tone(c.metal, 0.6), -0.021, 0.01, 0.34, 0.038, 0.045, 0.34),
  ];
}

// Bobbin's needle, held like a rapier: a long steel shaft out ahead of the fist to its point, a grip
// of thread wound round it, and behind the fist its eye with the end of the thread through it
function needleParts(c) {
  return [
    P(GEO.cyl6, c.metal, 0, 0, 0.3, 0.032, 0.74, 0.032, { glow: 0.2 }, Math.PI / 2),
    P(GEO.cone, 0xffffff, 0, 0, 0.78, 0.032, 0.22, 0.032, { glow: 0.5 }, Math.PI / 2),
    P(GEO.cyl, c.yarn, 0, 0, 0.0, 0.05, 0.17, 0.05, { glow: 0.15 }, Math.PI / 2),
    P(GEO.torus, c.metal, 0, 0, -0.18, 0.055, 0.17, 0.22, { glow: 0.2 }, Math.PI / 2),
    P(GEO.box, c.yarn, 0, -0.05, -0.19, 0.014, 0.14, 0.014, { glow: 0.5 }, 0.3),
    P(GEO.box, c.yarn, 0, -0.16, -0.225, 0.014, 0.1, 0.014, { glow: 0.5 }, 0.1),
  ];
}

// and the pincushion strapped to the back of her left wrist: a stuffed red tomato bristling with pins
function cushionParts(c) {
  const p = [P(GEO.box, c.trim, 0, 0, 0, 0.115, 0.05, 0.12), P(GEO.ico1, 0xd8343a, 0.085, 0, 0, 0.1, 0.15, 0.15, { shade: [0.8, 1.1] }), P(GEO.box, 0x4f8f3a, 0.128, 0, 0, 0.02, 0.06, 0.06, null, 0.78)];
  const heads = [0xffd24a, 0xf4f0e6, 0x5ad0c8, 0xe58aa0];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const y = Math.cos(a) * 0.05;
    const z = Math.sin(a) * 0.05;
    p.push(rod(GEO.box, c.metal, [0.1, y * 0.6, z * 0.6], [0.18, y * 1.7, z * 1.7], 0.009, 0.009), P(GEO.ico, heads[i], 0.182, y * 1.75, z * 1.75, 0.03, 0.03, 0.03, { glow: 0.5 }));
  }
  return p;
}

// Ruckus's mallet: a wooden handle out ahead of the fist, and a felt head on the end of it
function malletParts(c) {
  return [P(GEO.cyl6, 0x8a5a2b, 0, 0, 0.14, 0.03, 0.44, 0.03, null, Math.PI / 2), P(GEO.ico1, c.drumhead, 0, 0, 0.39, 0.13, 0.13, 0.13, { shade: [0.88, 1.08] }), P(GEO.cyl, c.band, 0, 0, 0.325, 0.06, 0.03, 0.06, null, Math.PI / 2)];
}

// His bass drum, worn on his back with its skins fore and aft (chest space: BAND.at is its middle).
// The skin he shows the world has a ring painted on it and a patch where the beater lands. The
// beater hangs from a bracket on top (BAND.pivot, drum space) and the cymbals sit on a post at his
// right shoulder, the lower one fixed and the upper one (hatParts, at BAND.hat) free to clap down on
// it. The player's camera is behind him, so this is what shows the beat: the beater strikes the skin
// on one beat and the cymbals clap on the next (bandPose).
const BAND = { at: [0, 0.27, -0.375], pivot: [0, 0.345, -0.215], swing: 0.8, hat: [-0.2, 0.515, 0.02], gap: 0.075, thump: 0.05, idle: 0.38 };

function drumParts(c) {
  const p = [
    P(GEO.cyl12, c.shell, 0, 0, 0, 0.62, 0.3, 0.62, { shade: [0.8, 1.1] }, Math.PI / 2),
    P(GEO.cyl12, c.drumhead, 0, 0, -0.152, 0.57, 0.012, 0.57, null, Math.PI / 2),
    P(GEO.cyl12, c.drumhead, 0, 0, 0.152, 0.57, 0.012, 0.57, null, Math.PI / 2),
    P(GEO.cyl12, c.brass, 0, 0, -0.135, 0.66, 0.035, 0.66, { glow: 0.2 }, Math.PI / 2),
    P(GEO.cyl12, c.brass, 0, 0, 0.135, 0.66, 0.035, 0.66, { glow: 0.2 }, Math.PI / 2),
    P(GEO.ring, c.band, 0, 0, -0.158, 0.4, 0.4, 0.3),
    P(GEO.cyl12, c.band, 0, 0, -0.159, 0.15, 0.006, 0.15, null, Math.PI / 2),
    // the pad that rests on his back, the bracket the beater hangs from, and the cymbals' post
    // with the lower cymbal on it
    P(GEO.box, c.leather, 0, 0.02, 0.185, 0.3, 0.34, 0.07),
    P(GEO.box, c.metal, 0, 0.345, -0.18, 0.05, 0.05, 0.1),
    P(GEO.cyl6, c.metal, -0.2, 0.4, 0.02, 0.025, 0.24, 0.025),
    P(GEO.cyl12, c.brass, -0.2, 0.495, 0.02, 0.3, 0.014, 0.3, { glow: 0.3 }),
    P(GEO.cone8, c.brass, -0.2, 0.478, 0.02, 0.1, 0.03, 0.1, { glow: 0.3 }, Math.PI),
  ];
  // the rods that keep the skins tight, round the shell
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    p.push(P(GEO.box, c.metal, Math.cos(a) * 0.315, Math.sin(a) * 0.315, 0, 0.02, 0.02, 0.26));
  }
  return p;
}

// the beater, hanging from its pivot: an arm down to a felt head, which rests against the skin
function beaterParts(c) {
  return [P(GEO.box, c.metal, 0, -0.16, 0, 0.018, 0.32, 0.018), P(GEO.ico1, c.drumhead, 0, -0.33, 0.005, 0.11, 0.11, 0.09, { shade: [0.9, 1.1] }), P(GEO.cyl, c.band, 0, -0.33, 0.005, 0.116, 0.03, 0.096, null, Math.PI / 2)];
}

// the upper cymbal, its bell up, on the nut that holds it
function hatParts(c) {
  return [P(GEO.cyl12, c.brass, 0, 0, 0, 0.3, 0.014, 0.3, { glow: 0.35 }), P(GEO.cone8, c.brass, 0, 0.02, 0, 0.1, 0.03, 0.1, { glow: 0.35 }), P(GEO.ico, c.metal, 0, 0.045, 0, 0.035, 0.035, 0.035)];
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
  // Coil's legs are long and thin in their tights
  if (kind === 'plume') return [T(c.legs, 0, -0.21, 0, 0.12, 0.155, THIGH, 0.13, 0.165, { shade: [0.85, 1.05] })];
  // patched breeches, cut off ragged at the knee
  if (kind === 'goblin') {
    const p = [T(c.legs, 0, -0.18, 0, 0.12, 0.15, 0.36, 0.13, 0.17, { shade: [0.85, 1.05] }), P(GEO.box, c.accent, 0.0, -0.2, 0.08, 0.09, 0.09, 0.015, null, 0, 0, 0.2)];
    for (const [x, z] of [[0.05, 0.05], [-0.05, 0.05], [0.06, -0.05], [-0.05, -0.06]]) p.push(P(GEO.cone4, c.legs, x, -0.39, z, 0.06, 0.07, 0.05, null, Math.PI));
    return p;
  }
  // white trousers, slim, with the gear's harness strapped round the thigh
  if (kind === 'tousled') {
    return [
      T(c.legs, 0, -0.21, 0, 0.14, 0.18, THIGH, 0.15, 0.2, { shade: [0.85, 1.05] }),
      P(GEO.box, c.trim, 0, -0.11, 0, 0.17, 0.026, 0.205, null, 0.12),
      P(GEO.box, c.trim, 0, -0.29, 0, 0.158, 0.026, 0.19, null, -0.1),
      P(GEO.box, c.trim, 0, -0.2, 0.093, 0.03, 0.17, 0.012),
    ];
  }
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
  // Ruckus: checked trousers
  if (kind === 'boater') return [T(c.legs, 0, -0.21, 0, 0.15, 0.2, THIGH, 0.16, 0.22, { shade: [0.85, 1.05] }), P(GEO.box, c.check, 0, -0.21, 0, 0.014, THIGH - 0.02, 0.2), P(GEO.box, c.check, 0, -0.14, 0, 0.19, 0.014, 0.206), P(GEO.box, c.check, 0, -0.3, 0, 0.172, 0.014, 0.186)];
  // Bobbin: thin stuffed legs in striped stockings
  if (kind === 'yarn') {
    const p = [T(c.legs, 0, -0.21, 0, 0.115, 0.135, THIGH, 0.12, 0.145)];
    for (const y of [-0.17, -0.27, -0.37]) p.push(P(GEO.box, c.stripe, 0, y, 0, 0.136, 0.05, 0.145));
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
  // a skinny green shank, rags bound round the ankle, and a long bare goblin foot with a claw on each toe
  if (kind === 'goblin') {
    const p = [
      T(c.skin, 0, -0.17, 0, 0.07, 0.09, 0.32, 0.075, 0.095),
      P(GEO.ico, tone(c.skin, 0.9), 0, -0.01, 0.01, 0.1, 0.1, 0.1),
      T(c.boots, 0, -0.33, 0, 0.11, 0.1, 0.1, 0.12, 0.11),
      P(GEO.box, c.skin, 0, -0.4, 0.07, 0.11, 0.07, 0.28, { shade: [0.85, 1.02] }),
      P(GEO.cone4, c.skin, 0, -0.405, 0.27, 0.09, 0.14, 0.06, null, Math.PI / 2),
      P(GEO.box, tone(c.skin, 0.7), 0, -0.432, 0.08, 0.11, 0.014, 0.3),
    ];
    for (const x of [-0.035, 0, 0.035]) p.push(P(GEO.cone4, 0x2a2418, x, -0.4, 0.235 + (x ? 0 : 0.04), 0.022, 0.05, 0.02, null, Math.PI / 2));
    return p;
  }
  // tall leather boots to the knee, the top folded over, a strap and buckle round the shaft
  if (kind === 'tousled') {
    return [
      T(c.boots, 0, -0.2, 0, 0.15, 0.165, 0.36, 0.16, 0.175, { shade: [0.82, 1.1] }),
      P(GEO.box, tone(c.boots, 1.25), 0, -0.035, 0, 0.18, 0.055, 0.19),
      P(GEO.box, c.trim, 0, -0.17, 0, 0.165, 0.03, 0.18),
      P(GEO.box, c.metal, 0, -0.17, 0.092, 0.035, 0.038, 0.01),
      P(GEO.box, c.boots, 0, -0.395, 0.05, 0.155, 0.09, 0.3, { shade: [0.85, 1.05] }),
      P(GEO.box, tone(c.boots, 0.55), 0, -0.432, 0.05, 0.162, 0.026, 0.31),
    ];
  }
  // Coil: a thin shin in tights and a short boot, strapped into the stilt: its cuff round the shin
  // under the knee, a frame down either side, and the plate the boot stands on. The leaf spring
  // and the rubber foot under it are a piece of their own, so they can give (springParts).
  if (kind === 'plume') {
    const m = c.metal;
    return [
      T(tone(c.legs, 0.9), 0, -0.15, 0, 0.095, 0.115, 0.3, 0.105, 0.125),
      T(c.boots, 0, -0.33, 0, 0.12, 0.135, 0.14, 0.14, 0.15),
      P(GEO.box, c.boots, 0, -0.395, 0.05, 0.13, 0.08, 0.26),
      P(GEO.box, c.trim, 0, -0.07, 0, 0.15, 0.07, 0.16),
      P(GEO.box, m, 0, -0.07, 0.083, 0.05, 0.045, 0.02),
      P(GEO.box, m, 0.08, -0.26, 0.02, 0.022, 0.36, 0.03),
      P(GEO.box, m, -0.08, -0.26, 0.02, 0.022, 0.36, 0.03),
      P(GEO.box, m, 0, -0.448, 0.05, 0.17, 0.03, 0.3),
      P(GEO.box, c.trim, 0, -0.37, 0.12, 0.15, 0.03, 0.04),
    ];
  }
  // Ruckus: checked trouser legs down onto white spats over black shoes, and a strap of bells round each ankle
  if (kind === 'boater') {
    const p = [
      T(tone(c.legs, 0.9), 0, -0.13, 0, 0.13, 0.15, 0.26, 0.14, 0.16),
      P(GEO.box, c.check, 0, -0.13, 0, 0.014, 0.24, 0.158),
      T(c.spats || c.trim, 0, -0.28, 0, 0.17, 0.15, 0.16, 0.185, 0.165),
      P(GEO.box, c.boots, 0, -0.395, 0.05, 0.165, 0.09, 0.3),
      P(GEO.box, tone(c.boots, 0.55), 0, -0.432, 0.05, 0.172, 0.026, 0.31),
      P(GEO.box, c.spats || c.trim, 0, -0.362, 0.02, 0.172, 0.04, 0.2),
      P(GEO.box, c.leather, 0, -0.195, 0, 0.16, 0.03, 0.175),
    ];
    for (const [x, z] of [[0.088, 0.02], [-0.088, 0.02], [0, 0.097]]) p.push(P(GEO.ico, c.brass, x, -0.195, z, 0.05, 0.05, 0.05, { glow: 0.4 }));
    return p;
  }
  // striped stockings on down into round-toed shoes with a strap and a button
  if (kind === 'yarn') {
    const p = [T(c.legs, 0, -0.17, 0, 0.1, 0.12, 0.34, 0.11, 0.125)];
    for (const y of [-0.05, -0.15, -0.25]) p.push(P(GEO.box, c.stripe, 0, y, 0, 0.124, 0.05, 0.13));
    p.push(
      P(GEO.box, c.boots, 0, -0.39, 0.03, 0.15, 0.09, 0.22, { shade: [0.85, 1.1] }),
      P(GEO.ico1, c.boots, 0, -0.385, 0.13, 0.17, 0.115, 0.2, { shade: [0.85, 1.15] }),
      P(GEO.box, tone(c.boots, 0.55), 0, -0.432, 0.055, 0.155, 0.026, 0.27),
      P(GEO.box, c.boots, 0, -0.325, 0.035, 0.13, 0.03, 0.05),
      P(GEO.ico, c.accent, 0.068, -0.325, 0.04, 0.035, 0.035, 0.035, { glow: 0.3 }),
    );
    return p;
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
  return p;
}

// a head with no outfit of its own is worn over another's (Dusty's brim over Zip's jacket); a head
// in neither table is dressed as Zip
const BODY = { brim: 'cap' };
// where the cape, scarf or coat-tails hang from (chest space), and what they are
const TAIL_AT = { tousled: [0.185, 0.01, 0.03], cap: [0, 0.55, -0.15], pomp: [0.21, 0.57, -0.19], fringe: [0, 0.06, -0.15], spiky: [0, 0.04, -0.135], scribble: [-0.06, 0.47, -0.16], shaggy: [0, 0.06, -0.15], goblin: [0, 0.64, -0.17], plume: [0, 0.02, -0.15], bob: [0, 0.06, -0.15], yarn: [0, 0.86, -0.12], boater: [-0.2, -0.02, -0.42] };
// how far the tail swings with speed and falls: a short jacket's hem only flips up a little
const TAIL_SWING = { spiky: 0.35, shaggy: 0.45, goblin: 0.8, tousled: 0.75, bob: 0.85, yarn: 0.7, boater: 0.6 };
// how much narrower in the shoulders an outfit is cut (each side, metres)
const SLIM = { spiky: 0.04, scribble: 0.03, goblin: 0.06, tousled: 0.02, plume: 0.05, bob: 0.03, yarn: 0.05 };

function tailParts(c, kind) {
  switch (kind) {
    case 'cap':
    default:
      return [P(GEO.box, c.accent, 0, 0, 0, 0.14, 0.1, 0.1), P(GEO.box, c.accent, 0.06, -0.22, -0.01, 0.1, 0.44, 0.03, { shade: [0.8, 1.05] }), P(GEO.box, tone(c.accent, 0.82), -0.05, -0.17, -0.035, 0.09, 0.34, 0.03)];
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
    case 'goblin': // the long tip of his hood hanging down his back, a bead of bone tied to its end
      return [
        T(c.body, 0, -0.2, -0.015, 0.06, 0.2, 0.38, 0.03, 0.1, { shade: [0.8, 1.05] }),
        P(GEO.box, c.accent, 0, -0.14, -0.05, 0.1, 0.08, 0.012, null, 0, 0, 0.2),
        P(GEO.cone4, c.body, 0, -0.44, -0.015, 0.06, 0.11, 0.03, null, Math.PI),
      ];
    case 'spiky': // the back of the jacket's hem, which lifts a little on the run
      return [T(c.body, 0, -0.08, -0.008, 0.4, 0.4, 0.16, 0.03, 0.035, { shade: [0.75, 1] })];
    case 'tousled': // the two ends of the sash, hanging from its knot at the left hip
      return [
        T(c.sash || c.leather, 0.015, -0.15, -0.012, 0.075, 0.09, 0.3, 0.022, 0.026, { shade: [0.75, 1.05] }),
        T(tone(c.sash || c.leather, 0.85), -0.045, -0.12, -0.004, 0.06, 0.08, 0.24, 0.022, 0.026, { shade: [0.75, 1.05] }),
        P(GEO.box, tone(c.sash || c.leather, 0.7), 0.015, -0.3, -0.012, 0.08, 0.02, 0.024),
      ];
    case 'shaggy': // the back of the open jacket, flapping loose
      return [T(c.body, 0, -0.075, -0.008, 0.46, 0.47, 0.15, 0.03, 0.035, { shade: [0.75, 1] })];
    case 'plume': // two ribbons knotted to the back of her belt, streaming out behind her
      return [
        P(GEO.box, c.accent, 0.03, -0.25, -0.005, 0.05, 0.5, 0.012, { shade: [0.8, 1.05] }, 0, 0, 0.08),
        P(GEO.box, c.body, -0.03, -0.22, -0.005, 0.05, 0.44, 0.012, { shade: [0.8, 1.05] }, 0, 0, -0.08),
        P(GEO.ico, c.trim, 0, 0, 0, 0.07, 0.06, 0.05),
      ];
    case 'boater': // a tin cup for the takings, swinging from the drum on a cord, a coin showing over its rim
      return [
        P(GEO.box, c.leather, 0, -0.1, 0, 0.014, 0.2, 0.014),
        P(GEO.cyl, c.metal, 0, -0.25, 0, 0.11, 0.11, 0.11, { shade: [0.8, 1.15] }),
        P(GEO.cyl, tone(c.metal, 0.45), 0, -0.196, 0, 0.09, 0.006, 0.09),
        P(GEO.cyl, c.brass, 0.012, -0.19, 0.01, 0.05, 0.012, 0.05, { glow: 0.5 }, 0.5),
      ];
    case 'yarn': { // two thick braids of yarn hung from the sides of her head, tied off with a bow, a tuft at the end of each
      const p = [];
      for (const s of [1, -1]) {
        for (let i = 0; i < 6; i++) p.push(P(GEO.ico1, tone(c.hair, i % 2 ? 0.88 : 1.08), s * (0.255 + Math.min(i, 3) * 0.018 + (i % 2 ? 0.012 : -0.012)), -0.04 - i * 0.085, 0.0, 0.125 - i * 0.005, 0.12, 0.125 - i * 0.005, { shade: [0.85, 1.08] }));
        p.push(P(GEO.box, c.accent, s * 0.31, -0.535, 0, 0.1, 0.035, 0.1), P(GEO.cone4, c.hair, s * 0.31, -0.605, 0, 0.12, 0.14, 0.12, { shade: [0.8, 1.05] }));
      }
      return p;
    }
    case 'bob': // the tailcoat's tails, split up the back and hanging to the knee, lined in satin, cut to points
      return [
        T(c.body, 0.068, -0.3, -0.01, 0.13, 0.12, 0.6, 0.03, 0.035, { shade: [0.7, 1.05] }),
        T(c.body, -0.068, -0.3, -0.01, 0.13, 0.12, 0.6, 0.03, 0.035, { shade: [0.7, 1.05] }),
        P(GEO.box, c.trim, 0.068, -0.29, 0.011, 0.11, 0.56, 0.012),
        P(GEO.box, c.trim, -0.068, -0.29, 0.011, 0.11, 0.56, 0.012),
        P(GEO.cone4, c.body, 0.068, -0.63, -0.01, 0.13, 0.08, 0.03, null, Math.PI),
        P(GEO.cone4, c.body, -0.068, -0.63, -0.01, 0.13, 0.08, 0.03, null, Math.PI),
      ];
  }
}

// Coil's stilts: the leaf spring and the rubber foot under it, hung from the back of the stilt's
// cuff (shin space: STILT.at). The spring bows back behind the calf in a long C and comes forward
// again under the boot to the foot, which meets the ground; the figure stands `lift` up on them.
// The piece is squashed toward the cuff as the springs take her weight (STILT.squash), bowing
// out further as it does (STILT.bulge), and the figure drops by as much (STILT: drop).
const STILT = { at: [0, -0.1, -0.07], squash: 0.3, bulge: 0.55, flipVy: 13, flipTime: 0.75 };

function springParts(c) {
  // from the cuff down to the foot: as far below the cuff as the soles are, plus the lift
  const len = 0.44 + (c.lift || 0) + STILT.at[1];
  const top = len - 0.06;
  const pts = [];
  for (let i = 0; i <= 9; i++) {
    const t = i / 9;
    pts.push([0, -top * t, -0.25 * Math.sin(Math.PI * Math.pow(t, 0.85)) + 0.17 * t]);
  }
  const p = [P(GEO.box, c.metal, 0, -0.005, 0.0, 0.085, 0.06, 0.05)];
  for (let i = 0; i < pts.length - 1; i++) p.push(stroke(c.spring, pts[i], pts[i + 1], 0.075, 0.032));
  const fz = pts[pts.length - 1][2] - 0.04;
  p.push(
    P(GEO.box, c.metal, 0, -top + 0.005, fz + 0.03, 0.09, 0.04, 0.08),
    P(GEO.box, c.pad, 0, -len + 0.025, fz, 0.13, 0.05, 0.26, { shade: [0.85, 1.05] }),
    P(GEO.cyl, c.pad, 0, -len + 0.025, fz + 0.13, 0.05, 0.13, 0.05, null, 0, 0, Math.PI / 2),
    P(GEO.box, tone(c.pad, 1.6), 0, -len + 0.003, fz, 0.135, 0.006, 0.27),
  );
  return p;
}

// Natter, Hush's dummy (natter.js moves him): a carved wooden head with painted hair, big eyes, a
// monocle on its chain and a jaw on a hinge, on a little body in a suit and bow tie, his legs
// dangling. Built round his seat (the origin), facing +Z; `head` hangs at NATTER_NECK and `jaw`
// at NATTER_JAW in the head, so each can move. On her arm he sits on her forearm, which is held
// out level in front of her (NATTER_HOLD); out of her hands he is a figure of his own in the world.
const NATTER_NECK = [0, 0.25, 0.005];
const NATTER_JAW = [0, 0.045, -0.03];
const NATTER_SCALE = 1.2;
// her left arm while he sits on it, and where on the forearm he sits (forearm space; held out like
// that, the forearm's +z is up and its -y forward)
const NATTER_HOLD = { armL: 0.42, elbL: 1.18, sprL: 0.12 };
const NATTER_SEAT = [0, -0.22, 0.065];
// Her swap to him (swapped). Where she was, the figure she leaves twirls `twirl` turns, faster and
// faster, drawing in to a thread and then to nothing over `vanish` seconds, and goes up in a puff.
// Where she arrives she spins out of a puff: `turns` turns, fast at first and slowing to a stop
// over `spin` seconds, popping up from `pop` of her size to a little past it and back over `grow`
// seconds, with her free arm flung out (`arm`, a pose) and sparks thrown off as she turns (`sparks`
// a second at first, fewer as she slows). A trail of sparks, one every `step` metres (`trail` at
// most), runs from where she was to her. Its colours are her own: her accent, and her coat lit up.
const SWAP = { vanish: 0.26, twirl: 1.5, spin: 0.5, turns: 1, pop: 0.35, grow: 0.18, arm: { armR: 0.55, sprR: 1.45, elbR: 0.15 }, sparks: 90, step: 1.2, trail: 32 };

function natterParts(c) {
  const wood = c.wood || 0xd9a878;
  const suit = c.suit || 0x2f6a4a;
  const dk = tone(suit, 0.6);
  const paint = c.paint || 0x3a2214;
  const gold = c.monocle || 0xf2c84a;
  const bow = c.bow || 0xc8293f;
  const body = [
    T(suit, 0, 0.12, 0, 0.2, 0.17, 0.22, 0.13, 0.12, { top: tone(suit, 1.15) }),
    P(GEO.box, 0xf4efe6, 0, 0.15, 0.062, 0.06, 0.13, 0.012),
    P(GEO.cone4, bow, 0.026, 0.212, 0.072, 0.035, 0.045, 0.02, null, 0, 0, -Math.PI / 2),
    P(GEO.cone4, bow, -0.026, 0.212, 0.072, 0.035, 0.045, 0.02, null, 0, 0, Math.PI / 2),
    P(GEO.box, bow, 0, 0.212, 0.075, 0.02, 0.022, 0.02),
    P(GEO.box, gold, 0, 0.1, 0.066, 0.02, 0.02, 0.01),
  ];
  for (const s of [1, -1]) {
    body.push(
      // arms hanging limp at his sides, wooden hands
      P(GEO.box, suit, s * 0.115, 0.13, 0, 0.05, 0.15, 0.06, null, 0, 0, s * 0.1),
      P(GEO.box, wood, s * 0.125, 0.04, 0.01, 0.045, 0.05, 0.05),
      // legs over the edge of what he sits on: thighs out in front, shins dangling, big shoes
      P(GEO.box, dk, s * 0.05, 0.02, 0.08, 0.06, 0.05, 0.16),
      P(GEO.box, dk, s * 0.05, -0.08, 0.16, 0.05, 0.18, 0.05),
      P(GEO.box, 0x16141a, s * 0.05, -0.18, 0.18, 0.065, 0.045, 0.1),
    );
  }
  const head = [
    T(wood, 0, 0.11, 0, 0.21, 0.22, 0.17, 0.2, 0.21, { shade: [0.9, 1.06] }),
    // painted hair, parted, a curl standing up at the front
    P(GEO.box, paint, 0, 0.19, -0.01, 0.225, 0.05, 0.22),
    P(GEO.box, paint, 0, 0.13, -0.095, 0.225, 0.12, 0.04),
    P(GEO.box, paint, 0.04, 0.215, 0.07, 0.1, 0.025, 0.1, null, 0.3),
    // the inside of his mouth, seen when the jaw drops
    P(GEO.box, 0x5a1a20, 0, 0.035, 0.07, 0.14, 0.02, 0.07),
    P(GEO.box, tone(wood, 0.92), 0, 0.09, 0.115, 0.03, 0.035, 0.03),
    // the monocle in his right eye, and its chain
    P(GEO.torus, gold, -0.05, 0.12, 0.112, 0.09, 0.09, 0.5, { glow: 0.3 }),
    P(GEO.cyl, 0xcfeaff, -0.05, 0.12, 0.111, 0.07, 0.006, 0.07, { glow: 0.6 }, Math.PI / 2),
    stroke(gold, [-0.09, 0.105, 0.11], [-0.11, 0.0, 0.08], 0.008, 0.008),
  ];
  for (const s of [1, -1]) {
    head.push(
      // big painted eyes under brows arched high, and red cheeks
      P(GEO.box, 0xffffff, s * 0.05, 0.12, 0.103, 0.06, 0.055, 0.012),
      P(GEO.box, 0x1b1e26, s * 0.05, 0.118, 0.11, 0.024, 0.03, 0.006),
      P(GEO.box, paint, s * 0.05, 0.165, 0.106, 0.06, 0.014, 0.008, null, 0, 0, s * 0.25),
      P(GEO.box, 0xe86a6a, s * 0.078, 0.072, 0.1, 0.035, 0.025, 0.01),
    );
  }
  const jaw = [P(GEO.box, wood, 0, -0.022, 0.06, 0.175, 0.05, 0.13, { shade: [0.85, 1.05] })];
  // the slots his jaw runs in, down from the corners of his mouth
  for (const s of [1, -1]) jaw.push(P(GEO.box, tone(wood, 0.5), s * 0.07, -0.015, 0.126, 0.006, 0.05, 0.006));
  return { body, head, jaw };
}

// the left arm of a hero who carries his jacket over that shoulder: folded up, elbow out, fist at the collar
const SLUNG = { armL: 0.9, elbL: 2.75, sprL: 0.25 };
// Megumi's hand sign: where the left fist is held (chest space; the right one is its mirror), with
// the elbows out and down, and the states where he needs his hands and lets it go
const SIGN = { at: [0.045, 0.31, 0.32], pole: [0.55, -1, -0.15] };
const SIGN_FREE = new Set(['MANTLE', 'WALL SLIDE', 'SLIDE', 'SURF']);
// Arms folded across the chest (look.fold). The figure's forearms are too short for its shoulders
// to reach across, so while folded they are drawn `stretch` times as long. `hands` is where each
// fist rests (chest space) and the way its elbow points, [left, right]: the left forearm lies over
// the right, a little higher, each fist out near the other elbow. He lets go in the same states
// as the sign. While folded he stands easy: the chest leans back `lean` and the head tips `tilt`
// toward his right shoulder (radians).
const FOLD = {
  stretch: 1.4,
  lean: 0.08,
  tilt: 0.12,
  hands: [
    { at: [-0.15, 0.26, 0.26], pole: [0.45, -0.9, 0.05] },
    { at: [0.15, 0.21, 0.2], pole: [-0.45, -0.9, 0.05] },
  ],
};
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
// Snik rides Tusk (look.mount). Snik is a goblin `scale` the size of anyone else, with a head
// `head` times too big for him and arms `arm` times too long; his head juts `neck` forward of his
// shoulders and his back is hunched (`hunch`, radians). His hips sit `hips` over the top of the
// saddle. In it his knees go out round the boar's back and his feet hang down its flanks
// (SADDLE), and both hands hold the blowpipe to his lips (PIPE). He turns from the waist to aim
// where the camera looks, as far as `twist` either way, while Tusk faces the way he is going.
const MOUNT = { scale: 0.66, head: 1.28, arm: 1.2, neck: 0.06, hunch: 0.35, hips: 0.055, twist: 1.5 };
const SADDLE = { legL: 0.75, legR: 0.75, kneeL: 1.25, kneeR: 1.25, splay: 0.95 };
// Hog Launch (abilities.js) throws him up off the boar's back: up there he pitches forward to look
// down on the horde, spins round as he spits (`spin`, radians a second) and kicks his legs.
// `buck` is how long Tusk takes to buck him off, and `crash` how long the jolt of his landing back
// in the saddle lasts (s)
const FLY = { pitch: 1.05, spin: 5.5, buck: 0.55, crash: 0.42 };
// Tusk's pose: how far his body pitches (+ is nose down), rises and rolls, his head nods (+ is
// down), his tail lifts, and each leg's upper angle (+ is forward) and fold at the knee or hock, in
// the order front left, front right, hind left, hind right
const HOG_POSE = ['pitch', 'rise', 'roll', 'nod', 'tail', 'u0', 'u1', 'u2', 'u3', 'f0', 'f1', 'f2', 'f3'];
// where each leg's stride starts in the cycle: trotting, the diagonal pairs together; galloping,
// a rolling beat of the hind pair and then the front pair
const TROT = [0, Math.PI, Math.PI, 0];
const GALLOP = [0, 0.55, Math.PI + 0.35, Math.PI + 0.9];
// In Snik & Tusk's other loadout Snik carries Tusk (look.hoist). He walks, the same small goblin as
// in the saddle but with his arms stretched `arm` times as long, holding Tusk up over his head: his
// hands at `hands` (chest space, the left one; the right is its mirror) under Tusk's flanks, elbows
// out, and Tusk's belly resting just over the top of his head, `seat` over the hands (his middle
// is `belly` over that). Tusk turns up there to aim where the camera looks, any way round. Snik
// bends his knees forward `squat` under the weight, hunches a little (`hunch`), and keeps his lean
// within `lean`, so he never tips Tusk off. `kick` is how far a foreleg jerks back when its crossbow shoots
// (radians) and `snap` how fast it comes back (1/s). Hog Toss throws Tusk up out of his hands (FLY's
// times). A halo (gear.js) floats `halo` over his head (head space), which is over Tusk.
const HOIST = { arm: 1.45, hands: [0.38, 1.25, 0.05], seat: -0.04, belly: 0.3, squat: 0.3, hunch: 0.12, lean: [-0.3, 0.45], kick: 0.4, snap: 12, halo: 1.85 };
// Tusk's pose up there (as HOG_POSE): lying flat, his head up, his forelegs straight out in front
// and turned out `splay` either way (radians) with a crossbow in each hoof, pointing `out` either
// way from straight ahead and canted inward `cant`, and his hind legs trailing behind
const HOIST_POSE = { pitch: 0, rise: 0, roll: 0, nod: -0.15, tail: 0.7, u0: 1.6, u1: 1.6, u2: -1.2, u3: -1.2, f0: 0.12, f1: 0.12, f2: 0.55, f3: 0.55 };
const BOW_HOLD = { splay: 0.44, out: 0.44, cant: 0.5 };
const NONE = [0, 0];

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
export const LOWER = -GRIP[1]; // elbow to the middle of the fist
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
 * reach is reached for with the arm straight. `lower` is elbow to fist, for a forearm stretched
 * longer than it is built (FOLD).
 */
export function reach(to, pole, q, lower = LOWER) {
  const d = clamp(to.length(), Math.abs(UPPER - lower) + 0.05, UPPER + lower - 0.001);
  const bend = Math.acos(clamp((d * d - UPPER * UPPER - lower * lower) / (2 * UPPER * lower), -1, 1));
  // the arm's own frame: the elbow's hinge, the line from shoulder to fist, and the side the elbow is on
  const fy = -UPPER - lower * Math.cos(bend);
  const fz = lower * Math.sin(bend);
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
    // set while the figure is acting in a hero film (cine/actor.js: Actor), null in play: joints laid
    // over the pose the movement gives, the way it faces, and what is done to the rig last
    this.act = null;
    this.wisp = 0;
    this.slung = false;
    // Megumi's hand sign: whether the hero holds one, and how far into it the arms are (0..1)
    this.sign = false;
    this.signW = 0;
    // the same for arms folded across the chest (look.fold)
    this.fold = false;
    this.foldW = 0;
    this.slouch = 0;
    // Kai's board: whether the hero carries one, whether the game says he is on his ice, and how
    // far he is from carrying it (0) to riding it (1); past `glide` (m/s) he rides it anyway
    this.carry = false;
    this.glide = 0;
    this.ride = false;
    this.rideW = 0;
    // Aaron's anchor line, while it is bitten in (main.js sets it: player.js `tether`), or null
    this.line = null;
    // Snik and Tusk: whether the hero rides a boar, how high the game says Snik is over the saddle
    // (Hog Launch), and the boar's pose, its gait's phase, which way Snik is turned to aim, his
    // spin up in the air, and the time since the boar bucked him off and since he landed
    this.mount = false;
    this.perch = 0;
    this.hogT = {};
    this.hogP = {};
    for (const k of HOG_POSE) this.hogT[k] = this.hogP[k] = 0;
    this.gait = 0;
    this.backing = false;
    this.aim = 0;
    this.turn = 0;
    this.spin = 0;
    this.flyW = 0;
    this.lastPerch = 0;
    this.buckT = this.crashT = 99;
    // how far his tusks are alight (0..1): they are while he gores (gore.js)
    this.goreW = 0;
    // or Snik carrying Tusk (look.hoist), and the bolts Tusk's crossbows have shot, left and right
    // (weapons.js: Twin Crossbows), and how far each has kicked back
    this.hoist = false;
    this.fired = [0, 0];
    this.kick = [0, 0];
    // the quiff's spring: how far it is lifted (radians, + is up and back) and how fast it is moving
    this.quiffA = 0;
    this.quiffV = 0;
    // Coil's stilts: whether the hero stands on them, how far the springs are squashed (0..1),
    // and her flip on a big launch (seconds into it, or -1), with the rise she had a frame ago
    this.stilts = false;
    this.squash = 0;
    this.flipT = -1;
    this.lastVy = 0;
    // Hush's dummy: whether the hero has one, what the game says of him (natter.js: g.natter, or
    // null for on her arm), how long he still has to chatter on her arm, and his figure out in the
    // world, a group of its own beside the hero's (`loose`, with its head and jaw)
    this.natter = false;
    this.puppet = null;
    // Ruckus's beat, in beats since the run began (beat.js), or -1 when the game has none to give
    this.beat = -1;
    this.chatter = 0;
    this.loose = new THREE.Group();
    this.loose.visible = false;
    this.looseRig = null;
    scene.add(this.loose);
    // and her swap to him (swapped): the figure she left behind, twirling away ({ obj, t, yaw, s },
    // or null), and how long since she arrived where he was, spinning out of it (-1 once she stops);
    // `tall` is the figure's own scale, which the spin pops up to, and `glint` and `smoke` the colours
    // of its sparks
    this.leaving = null;
    this.swapT = -1;
    this.tall = 1;
    this.glint = this.smoke = 0xffffff;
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
    this.dropLeaving(); // before the pieces it shares with the figure go
    this.swapT = -1;
    this.glint = c.accent;
    this.smoke = tone(c.body, 1.6);
    this.skin = skin ? skin.id : '';
    this.wisp = look.wisp || 0;
    this.slung = !!look.slung;
    this.sign = !!look.sign;
    this.fold = !!look.fold;
    this.slouch = look.slouch || 0;
    this.carry = !!look.carry;
    // and the speed past which he is up on it whatever he is doing (his slides stop slowing there)
    this.glide = (ch.base && ch.base.freeSlide) || 0;
    this.lift = look.lift || 0;
    this.rideW = 0;
    this.mount = !!look.mount;
    if (this.mount) this.slouch = MOUNT.hunch;
    this.hoist = !this.mount && !!look.hoist;
    if (this.hoist) this.slouch = HOIST.hunch;
    this.kick[0] = this.kick[1] = 0;
    this.perch = this.lastPerch = this.flyW = this.spin = this.aim = 0;
    this.buckT = this.crashT = 99;
    this.goreW = 0;
    for (const k of HOG_POSE) this.hogT[k] = this.hogP[k] = 0;
    this.stilts = !!look.stilts;
    this.squash = 0;
    this.flipT = -1;
    this.natter = !!look.natter;
    this.chatter = 0;
    const kind = BODY[face] || (TAIL_AT[face] ? face : 'cap');
    const g = this.group;
    this.tall = look.tall || 1;
    g.scale.setScalar(this.tall); // a tall hero (Aaron) is the same figure, scaled from the feet
    for (const grp of [g, this.loose]) {
      while (grp.children.length) {
        const o = grp.children.pop();
        o.traverse((m) => m.geometry && m.geometry.dispose());
      }
    }
    this.loose.visible = false;
    this.looseRig = null;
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
      fore.add(mk(dress('foreArm', () => foreArmParts(c, kind, this.fold), s)));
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
    const needle = kind === 'yarn' ? inFist(dress('needle', () => needleParts(c))) : null;
    if (kind === 'yarn') {
      const cushion = new THREE.Group();
      cushion.position.y = -0.2;
      cushion.add(mk(dress('cushion', () => cushionParts(c))));
      foreL.add(cushion);
    }
    // Ruckus: a mallet in his fist, and on his back the drum, with its beater and the upper cymbal
    // on joints of their own so that they can keep the beat (bandPose)
    const mallet = kind === 'boater' ? inFist(dress('mallet', () => malletParts(c))) : null;
    let band = null;
    if (kind === 'boater') {
      const drum = new THREE.Group();
      drum.position.fromArray(BAND.at);
      drum.add(mk(dress('drum', () => drumParts(c))));
      const beater = new THREE.Group();
      beater.position.fromArray(BAND.pivot);
      beater.add(mk(dress('beater', () => beaterParts(c))));
      const hat = new THREE.Group();
      hat.position.fromArray(BAND.hat);
      hat.add(mk(dress('hihat', () => hatParts(c))));
      drum.add(beater, hat);
      chest.add(drum);
      band = { drum, beater, hat };
    }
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
    // Snik: small, big-headed, long in the arm, the blowpipe at his lips; and the boar under him,
    // or over him, a crossbow in each forehoof
    let pipe = null;
    let hog = null;
    if (this.mount || this.hoist) {
      body.scale.setScalar(MOUNT.scale);
      head.scale.setScalar(MOUNT.head);
      head.position.z = MOUNT.neck;
      armL.scale.setScalar(this.hoist ? HOIST.arm : MOUNT.arm);
      armR.scale.setScalar(this.hoist ? HOIST.arm : MOUNT.arm);
      if (this.mount) {
        pipe = new THREE.Group();
        pipe.add(mk(dress('pipe', () => pipeParts(c))));
        head.add(pipe);
      }
      hog = this.buildHog(c, dress);
      g.add(hog.root);
    }
    // Coil's leaf springs, hung from the back of each stilt's cuff so they can give
    let springL = null;
    let springR = null;
    if (this.stilts) {
      const spring = (shin, s) => {
        const o = new THREE.Group();
        o.position.fromArray(STILT.at);
        o.add(mk(dress('spring', () => springParts(c), s)));
        shin.add(o);
        return o;
      };
      springL = spring(shinL, 1);
      springR = spring(shinR, -1);
    }
    // Hush's dummy on her left forearm, and his double, which goes out into the world when she throws him
    let natter = null;
    if (this.natter) {
      natter = this.buildNatter(c);
      natter.root.position.fromArray(NATTER_SEAT);
      natter.root.rotation.x = Math.PI / 2;
      foreL.add(natter.root);
      this.looseRig = this.buildNatter(c);
      this.loose.add(this.looseRig.root);
    }
    this.rig = { body, chest, head, quiff, tail, armL, armR, foreL, foreR, legL, legR, shinL, shinR, gun, comb, crayon, needle, mallet, band, board, pipe, hog, springL, springR, natter };
    if (band) this.bandPose();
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
    if (this.natter) {
      // and for the dummy: on her arm, held out in front of her, from the first frame
      Object.assign(this.pose, NATTER_HOLD);
      armL.rotation.set(-NATTER_HOLD.armL, 0, NATTER_HOLD.sprL);
      foreL.rotation.x = -NATTER_HOLD.elbL;
    }
    this.tailSwing = TAIL_SWING[kind] || 1;
    // the same for a slouch, a sign and folded arms: standing that way from the first frame
    chest.rotation.x = this.slouch;
    head.rotation.x = -this.slouch * 0.75;
    this.signW = this.sign ? 1 : 0;
    if (this.sign) this.holdSign(1);
    this.foldW = this.fold ? 1 : 0;
    if (this.fold) this.foldArms(1);
    // or Snik holding him up, standing square
    if (this.hoist) {
      Object.assign(this.hogP, HOIST_POSE);
      this.aim = this.spin = 0;
      this.fired[0] = this.fired[1] = 0;
      const q = this.pose;
      for (const k of POSE) q[k] = 0;
      this.braced(q, 'RUN');
      legL.rotation.set(-q.legL, 0, q.splay);
      legR.rotation.set(-q.legR, 0, -q.splay);
      shinL.rotation.x = q.kneeL;
      shinR.rotation.x = q.kneeR;
      this.poseHog();
      this.holdUp();
    }
    // and Snik in the saddle, the boar standing square under him
    if (this.mount) {
      Object.assign(this.pose, SADDLE);
      legL.rotation.set(-SADDLE.legL, 0, SADDLE.splay);
      legR.rotation.set(-SADDLE.legR, 0, -SADDLE.splay);
      shinL.rotation.x = SADDLE.kneeL;
      shinR.rotation.x = SADDLE.kneeR;
      this.poseHog();
      this.seat(0);
    }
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
    for (const p of gearPieces(this.worn, this.kind, this.face, this.held)) {
      // carrying Tusk, Snik's halo floats over the boar, not inside him
      if (this.hoist && p.id === 'halo') p.at = [p.at[0], HOIST.halo, p.at[2]];
      if (this.rig[p.bone]) this.gear.push(this.hang(p));
    }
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
    if ((st === 'SLIDE' || st === 'DASH' || st === 'AIR DASH' || st === 'SURF' || st === 'SWING' || hs > 13 || riding) && hs > 1) want = Math.atan2(-v.x, -v.z);
    // the boar faces the way he is going (Snik turns in the saddle to aim), unless that is back
    // toward the camera, when he backs up instead
    this.backing = false;
    if (this.mount && hs > 1.5) {
      const go = Math.atan2(-v.x, -v.z);
      this.backing = backsUp(st, v.x, v.z, camYaw);
      want = this.backing ? go + Math.PI : go;
    }
    if (pc.mantle) want = Math.atan2(pc.mantle.nx, pc.mantle.nz);
    const act = this.act;
    if (act) want = this.yaw = act.yaw; // an actor faces where it is told, at once
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const was = this.yaw;
    this.yaw += d * (1 - Math.exp(-16 * dt));
    // how fast the figure is turning (rad/s), for the boar to lean into it
    if (dt > 0) this.turn += ((this.yaw - was) / dt - this.turn) * (1 - Math.exp(-8 * dt));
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

    // flying on the anchor line: both blades reach up and ahead toward the anchor, the body stretches
    // out along the way he is going and the legs trail; hanging slow under it, he dangles
    if (st === 'SWING' && this.line) {
      const l = this.line;
      const ax = l.x - x;
      const ay = l.y - (y + 1);
      const az = l.z - z;
      const d = Math.hypot(ax, ay, az) || 1;
      const up = clamp(ay / d, -1, 1);
      const fast = clamp(hs / 18, 0, 1);
      t.lean = 0.15 + fast * 0.75;
      // arms are measured against the chest, which leans with him: the lean goes back in so they
      // point up the line's height in the world
      t.armL = t.armR = clamp(Math.PI / 2 + Math.asin(up) * 0.8 + t.lean - 0.25, 0.6, 2.9);
      t.sprL = t.sprR = 0.28;
      t.elbL = t.elbR = 0.25;
      t.legL = -t.lean * 0.9;
      t.legR = -t.lean * 0.6 + 0.25;
      t.kneeL = 0.25;
      t.kneeR = 0.75;
      t.splay = 0.06;
      t.head = -t.lean * 0.45 - up * 0.15;
    }
    // Coil on her stilts stands, lands and flies her own way
    if (this.stilts) this.stiltPose(t, pc, st, v, hs, dt);
    // whatever the rest of him is doing, that hand does not let go of the jacket
    if (this.slung) Object.assign(t, SLUNG);
    // nor does Hush lower the arm her dummy sits on, while he sits on it
    if (this.natter && (!this.puppet || this.puppet.state === 'arm')) Object.assign(t, NATTER_HOLD);
    // spinning out of a swap to him, her free arm is flung out wide, and comes down as she slows
    if (this.swapT >= 0) {
      const w = 1 - smooth(clamp(this.swapT / SWAP.spin, 0, 1));
      for (const key in SWAP.arm) t[key] = lerp(t[key], SWAP.arm[key], w);
    }
    // nor that arm of the board, unless he is up on it
    if (this.carry) Object.assign(t, riding ? RIDE : CARRY);
    // Snik stays in the saddle whatever the boar is doing, unless he has been thrown out of it
    if (this.mount) this.saddled(t);
    // or under Tusk, braced
    if (this.hoist) this.braced(t, st);
    // in a film, the acting has the last word
    if (act) for (const key in act.pose) t[key] = lerp(t[key], act.pose[key], act.w);
    this.rideW += ((riding ? 1 : 0) - this.rideW) * (1 - Math.exp(-10 * dt));
    const rw = smooth(this.rideW);

    const k = 1 - Math.exp(-(act ? act.rate : 18) * dt);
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
    if (r.springL) {
      // the springs give under her and she sinks with them; on a big launch she flips
      const k = this.squash;
      for (const sp of [r.springL, r.springR]) sp.scale.set(1, 1 - STILT.squash * k, 1 + STILT.bulge * k);
      r.body.position.y -= (0.34 + this.lift) * STILT.squash * k;
      if (this.flipT >= 0) r.body.rotation.x += Math.PI * 2 * smooth(clamp(this.flipT / STILT.flipTime, 0, 1));
    }
    if (this.sign) {
      // the hands stay locked together in front of him, except where he needs them
      const free = SIGN_FREE.has(st) || !!pc.mantle || !!(act && act.hands);
      this.signW += ((free ? 0 : 1) - this.signW) * (1 - Math.exp(-14 * dt));
      if (this.signW > 0.002) this.holdSign(this.signW);
    }
    if (this.fold) {
      // and the arms stay folded, whatever the legs are doing, on the same terms
      const free = SIGN_FREE.has(st) || !!pc.mantle || !!(act && act.hands);
      this.foldW += ((free ? 0 : 1) - this.foldW) * (1 - Math.exp(-14 * dt));
      this.foldArms(this.foldW);
      r.chest.rotation.x -= FOLD.lean * this.foldW;
      r.head.rotation.z = FOLD.tilt * this.foldW;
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
    if (this.swapT >= 0) this.spinOut(dt, x, y, z);
    if (this.leaving) this.twirlAway(dt);
    if (this.intro) this.flourish(dt);
    if (act) act.after(dt);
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
    if (r.hog && this.hoist) this.liftHog(dt, pc, hs, st, v, camYaw);
    else if (r.hog) this.rideHog(dt, pc, hs, st, v, camYaw);
    if (r.natter) this.moveNatter(dt);
    if (r.band) this.bandPose();
    if (this.gear.length || this.extras.length) this.moveGear(dt, hs);
    if (act) act.last(dt);
  }

  /**
   * Ruckus's band keeps the beat: the beater draws back and strikes the drum's skin as one beat
   * falls, the skin jumping under it, and the upper cymbal lifts and claps shut on the next.
   * `beat` is the game's count of beats (beat.js: the band's clock), or below 0 for none, when the
   * band keeps a tempo of its own (the title screen, a picture).
   */
  bandPose() {
    const b = this.rig.band;
    const beats = this.beat >= 0 ? this.beat : this.time / BAND.idle;
    const two = ((beats % 2) + 2) % 2; // 0 as the drum is struck, 1 as the cymbals clap
    b.beater.rotation.x = BAND.swing * Math.pow(Math.sin((Math.PI * two) / 2), 0.7);
    b.drum.scale.setScalar(1 + BAND.thump * Math.exp(-two * 7));
    b.hat.position.y = BAND.hat[1] + BAND.gap * Math.pow(Math.sin((Math.PI * ((two + 1) % 2)) / 2), 0.7);
  }

  /**
   * Coil's pose on her stilts, laid over the one update() has set: long legs close together and
   * arms out for balance in the air, the knees and springs giving as she comes down, crouched over
   * them while she winds them. A launch faster than STILT.flipVy throws her into a front flip.
   */
  stiltPose(t, pc, st, v, hs, dt) {
    const planted = st === 'PLANT';
    const ground = planted || st === 'RUN';
    // standing still (the title screen: in play the stilts never let her) they barely give
    const want = planted ? 0.35 + 0.65 * (pc.wind || 0) : ground ? (hs < 0.5 ? 0.2 : 0.55) : 0;
    this.squash += (want - this.squash) * (1 - Math.exp(-(want > this.squash ? 32 : 14) * dt));
    if (planted) {
      t.legL = t.legR = 0.5;
      t.kneeL = t.kneeR = 0.9;
      t.lean = 0.35;
      t.armL = t.armR = 0.5;
      t.sprL = t.sprR = 0.55;
      t.elbL = t.elbR = 0.9;
      t.head = -0.25;
      t.splay = 0.05;
      t.drop = 0;
    } else if (ground) {
      // standing, her arms hang easy; the harder the springs are taking her, the further out they go
      const go = clamp(hs / 6, 0, 1);
      t.legL = t.legR = 0.12 + this.squash * 0.3;
      t.kneeL = t.kneeR = 0.2 + this.squash * 0.5;
      t.armL = t.armR = 0.12 + 0.1 * go;
      t.sprL = t.sprR = 0.22 + 0.7 * go * this.squash;
      t.elbL = t.elbR = 0.35;
      t.lean = 0.06 + this.squash * 0.15 + clamp(hs / 30, 0, 0.2);
      t.twist = 0;
      t.drop = 0;
    } else if (st === 'AIR' && !pc.slamming && !pc.mantle) {
      const up = clamp(v.y / 9, -1, 1);
      t.legL = 0.2 + Math.max(0, up) * 0.25;
      t.legR = -0.08 + Math.max(0, up) * 0.15;
      t.kneeL = 0.18 + Math.max(0, up) * 0.3;
      t.kneeR = 0.12;
      t.armL = t.armR = 0.15;
      t.sprL = t.sprR = 1.25 - 0.3 * Math.max(0, -up);
      t.elbL = t.elbR = 0.25;
      t.lean = clamp(hs / 30, 0, 0.35);
      t.splay = 0.04;
    }
    // a flip: started by a sudden launch, tucked tight through the middle of it
    if (this.flipT < 0 && st === 'AIR' && v.y > STILT.flipVy && this.lastVy <= STILT.flipVy) this.flipT = 0;
    this.lastVy = v.y;
    if (this.flipT >= 0) {
      this.flipT += dt;
      const k = this.flipT / STILT.flipTime;
      if (k >= 1 || ground) this.flipT = -1;
      else {
        const tuck = Math.sin(Math.PI * k);
        t.legL = lerp(t.legL, 1.5, tuck);
        t.legR = lerp(t.legR, 1.5, tuck);
        t.kneeL = lerp(t.kneeL, 2.1, tuck);
        t.kneeR = lerp(t.kneeR, 2.1, tuck);
        t.armL = lerp(t.armL, 1.2, tuck);
        t.armR = lerp(t.armR, 1.2, tuck);
        t.sprL = lerp(t.sprL, 0.3, tuck);
        t.sprR = lerp(t.sprR, 0.3, tuck);
        t.elbL = lerp(t.elbL, 1.4, tuck);
        t.elbR = lerp(t.elbR, 1.4, tuck);
      }
    }
  }

  /** Natter (natterParts), jointed: { root, head, jaw }. */
  buildNatter(c) {
    const parts = natterParts(c);
    const root = new THREE.Group();
    root.add(this.mesh(parts.body));
    const head = new THREE.Group();
    head.position.fromArray(NATTER_NECK);
    head.add(this.mesh(parts.head));
    const jaw = new THREE.Group();
    jaw.position.fromArray(NATTER_JAW);
    jaw.add(this.mesh(parts.jaw));
    head.add(jaw);
    root.add(head);
    root.scale.setScalar(NATTER_SCALE);
    return { root, head, jaw };
  }

  /**
   * Natter for this frame: on her arm, looking about and now and then saying something; or out in
   * the world where the game says he is (natter.js), tumbling as he flies, sat facing what comes
   * for him or stuck to a wall, his jaw flapping while he talks; or nowhere, while he is broken.
   */
  moveNatter(dt) {
    const r = this.rig;
    const n = this.puppet;
    const state = n ? n.state : 'arm';
    const talk = n ? n.talk || 0 : 0;
    const flap = (on) => (on > 0 ? Math.abs(Math.sin(this.time * 21)) * 0.42 : 0);
    r.natter.root.visible = state === 'arm';
    this.chatter = Math.max(0, this.chatter - dt);
    if (state === 'arm' && Math.random() < dt * 0.25) this.chatter = 0.5 + Math.random() * 0.5;
    r.natter.head.rotation.y = Math.sin(this.time * 0.7) * 0.35;
    r.natter.head.rotation.x = Math.sin(this.time * 1.3) * 0.06;
    r.natter.jaw.rotation.x = flap(Math.max(talk, this.chatter));
    const L = this.looseRig;
    const out = !!L && (state === 'fly' || state === 'set');
    this.loose.visible = out && this.group.visible;
    if (!out) return;
    const lo = this.loose;
    if (state === 'fly') {
      lo.position.set(n.x, n.y - NATTER.SEAT, n.z);
      lo.rotation.set(this.time * 9, n.face, 0, 'YXZ');
    } else if (n.wall) {
      // his back to the wall, legs hanging
      lo.position.set(n.x, n.y - NATTER.SEAT * 0.6, n.z);
      lo.rotation.set(-0.15, n.face, 0, 'YXZ');
    } else {
      lo.position.set(n.x, n.y - NATTER.SEAT, n.z);
      lo.rotation.set(0, n.face, 0, 'YXZ');
    }
    L.head.rotation.y = Math.sin(this.time * 1.9) * 0.25;
    L.jaw.rotation.x = flap(talk);
  }

  /**
   * Hush has just swapped places with Natter (natter.js; main.js calls this on the swap, before the
   * figure next moves), from `from` to `to` (her feet, each { x, y, z }; without them, as in a
   * photo, there are no sparks). The figure as it stands, where she was, is left there to twirl
   * away (twirlAway); a trail of sparks runs from there to her and a puff goes up where she is;
   * she spins out of it over her next updates (spinOut), and Natter, back on her arm, says ta-da.
   */
  swapped(from = null, to = null) {
    if (!this.rig) return;
    if (this.leaving) this.vanish(); // the last one, if she is back so soon, goes up in its puff now
    const obj = this.group.clone(); // the pieces are shared, not copied: nothing to free later
    // a clone reads its turn back from a quaternion, which can give the same turn as other angles
    // (y less than PI, x and z flipped): taken as they are, turning y on would turn it backwards
    obj.rotation.copy(this.group.rotation);
    this.scene.add(obj);
    this.leaving = { obj, t: 0, yaw: obj.rotation.y, s: obj.scale.x };
    this.swapT = 0;
    this.chatter = Math.max(this.chatter, 0.6);
    const fx = this.fx;
    if (!fx || !from || !to) return;
    const s = this.tall;
    // the trail: sparks strung from where she was to where she is, the oldest end going out first
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const n = Math.min(SWAP.trail, Math.ceil(Math.hypot(dx, dy, dz) / SWAP.step));
    for (let i = 0; i <= n; i++) {
      const k = n ? i / n : 1;
      const j = () => (Math.random() - 0.5) * 0.3;
      fx.puff(from.x + dx * k + j(), from.y + dy * k + s + j(), from.z + dz * k + j(), i % 2 ? this.glint : this.smoke, j(), 0.4 + Math.random() * 0.4, j(), 0.15 + 0.35 * k, 0, 0.26);
    }
    // a little smoke where she was, at once (the figure left there goes up in more when it is gone)
    fx.burst(from.x, from.y + s, from.z, this.smoke, 8, 2, 0.3, -1, 0.5, 0.35);
    // and the puff she comes out of: smoke rising, sparks flung out, dust, and a ring at her feet
    fx.burst(to.x, to.y + s, to.z, this.smoke, 16, 3.2, 0.45, -1.5, 0.4, 0.45);
    fx.burst(to.x, to.y + s, to.z, this.glint, 10, 6, 0.4, 6, 2, 0.2);
    fx.dust(to.x, to.y + 0.1, to.z, 8, 2.2, 1, 0.8, 0.5);
    fx.ring(to.x, to.y + 0.1, to.z, 0.3, 2.4, 0.3, this.glint);
  }

  /**
   * A frame of Hush spinning out of a swap, laid over the rest of update(): SWAP.turns turns about
   * her feet, fast at first and slowing to a stop over SWAP.spin seconds, as she pops up from
   * SWAP.pop of her size to a little past it and back, throwing sparks off as she turns.
   */
  spinOut(dt, x, y, z) {
    this.swapT += dt;
    const k = this.swapT / SWAP.spin;
    if (k >= 1) {
      this.swapT = -1;
      this.group.scale.setScalar(this.tall);
      return;
    }
    // (1 - k)³ of the turns still to go: a steady slowing, with no jolt at the end
    this.group.rotation.y -= SWAP.turns * Math.PI * 2 * (1 - k) ** 3;
    // an ease that goes a little past where it is going and comes back
    const u = Math.min(1, this.swapT / SWAP.grow) - 1;
    this.group.scale.setScalar(this.tall * (SWAP.pop + (1 - SWAP.pop) * (1 + 2.7 * u ** 3 + 1.7 * u * u)));
    if (!this.fx || !this.group.visible) return;
    // sparks off her, the way she turns, and fewer as she slows
    const slow = (1 - k) ** 2;
    for (let n = Math.floor(SWAP.sparks * slow * dt + Math.random()); n > 0; n--) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.5 * this.tall;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const fast = 3 + 4 * slow;
      // turning the way rotation.y grows, a point at (cos a, sin a) goes along (sin a, -cos a)
      this.fx.puff(x + ca * r, y + (0.8 + Math.random() * 0.7) * this.tall, z + sa * r, Math.random() < 0.6 ? this.glint : this.smoke, sa * fast + ca * 1.5, 0.8 + Math.random(), -ca * fast + sa * 1.5, 0.35, 2, 0.2);
    }
  }

  /**
   * A frame of the figure Hush left behind on a swap: it twirls the way she spins out, faster and
   * faster, drawing in to a thread and then to nothing over SWAP.vanish seconds, and goes up in a puff.
   */
  twirlAway(dt) {
    const L = this.leaving;
    L.t += dt;
    const k = L.t / SWAP.vanish;
    if (k >= 1) return this.vanish();
    const o = L.obj;
    o.rotation.y = L.yaw + SWAP.twirl * Math.PI * 2 * k * k;
    const thin = L.s * (1 - k) ** 1.5;
    o.scale.set(thin, L.s * (1 - k ** 5), thin);
  }

  /** The figure left twirling on a swap is gone: it goes up in a puff where it stood. */
  vanish() {
    const { obj, s } = this.leaving;
    this.dropLeaving();
    if (!this.fx) return;
    const p = obj.position;
    this.fx.burst(p.x, p.y + s, p.z, this.smoke, 14, 2.6, 0.45, -1.5, 0.5, 0.42);
    this.fx.burst(p.x, p.y + s, p.z, this.glint, 8, 5, 0.35, 6, 2, 0.18);
  }

  /** Take away the figure left twirling on a swap, if it is still there (with no puff). */
  dropLeaving() {
    if (!this.leaving) return;
    this.scene.remove(this.leaving.obj);
    this.leaving = null;
  }

  /**
   * Tusk's pieces (tusk.js), jointed: { root, hide, head, tail, legs: [{ upper, lower, hind }],
   * hot } with the legs front left, front right, hind left, hind right, and `hot` the glow over
   * his tusks while he gores.
   */
  buildHog(c, dress) {
    const piece = (slot, base, s) => this.mesh(dress(slot, base, s));
    const root = new THREE.Group();
    const hide = new THREE.Group();
    hide.position.fromArray(TUSK.HIDE_AT);
    hide.add(piece('hide', () => TUSK.hideParts(c)));
    const head = new THREE.Group();
    head.position.fromArray(TUSK.HEAD_AT);
    head.add(piece('snout', () => TUSK.headParts(c)));
    // the heat in his tusks while he gores (gore.js): unlit and added over them, faded in by heat()
    this.goreMat = this.goreMat || glow({ key: 'hero-gore', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, power: 2.4, fog: 'additive' });
    const hot = new THREE.Mesh(merge(TUSK.goreParts(c.gore), { raw: true }), this.goreMat);
    hot.visible = false;
    head.add(hot);
    this.goreColor = c.gore;
    const tail = new THREE.Group();
    tail.position.fromArray(TUSK.TAIL_AT);
    tail.add(piece('hogTail', () => TUSK.tailParts(c)));
    hide.add(head, tail);
    const legs = [];
    for (const hind of [false, true]) {
      const L = hind ? TUSK.LEGS.hind : TUSK.LEGS.front;
      for (const s of [1, -1]) {
        const upper = new THREE.Group();
        upper.position.set(s * L.at[0], L.at[1], L.at[2]);
        upper.add(piece(hind ? 'hindLeg' : 'foreLeg', () => TUSK.upperLegParts(c, hind, s), s));
        const lower = new THREE.Group();
        lower.position.y = -L.upper;
        lower.add(piece(hind ? 'hindHoof' : 'foreHoof', () => TUSK.lowerLegParts(c, hind), s));
        upper.add(lower);
        hide.add(upper);
        // a foreleg held out in front turns outward after it swings forward
        upper.rotation.order = 'YXZ';
        let bow = null;
        if (this.hoist && !hind) {
          // the crossbow in the hoof, level while the leg is held out (its swing forward undone),
          // pointing BOW_HOLD.out to his side of straight ahead, and canted inward
          bow = new THREE.Group();
          bow.position.set(0, -L.lower + 0.05, 0.03);
          bow.rotation.set(HOIST_POSE.u0 - HOIST_POSE.f0, s * (BOW_HOLD.out - BOW_HOLD.splay), s * BOW_HOLD.cant);
          bow.add(piece('crossbow', () => TUSK.crossbowParts(c), s));
          lower.add(bow);
        }
        legs.push({ upper, lower, hind, bow });
      }
    }
    root.add(hide);
    root.rotation.order = 'YXZ'; // held up, he turns to aim before he tips
    return { root, hide, head, tail, legs, hot };
  }

  /** Snik's own pose in the saddle (or up in the air), laid over the targets `t`. */
  saddled(t) {
    const fw = this.flyW;
    const kick = Math.sin(this.time * 13);
    t.legL = lerp(SADDLE.legL, 0.5 + kick * 0.6, fw);
    t.legR = lerp(SADDLE.legR, 0.5 - kick * 0.6, fw);
    t.kneeL = lerp(SADDLE.kneeL, 0.9 - kick * 0.5, fw);
    t.kneeR = lerp(SADDLE.kneeR, 0.9 + kick * 0.5, fw);
    t.splay = lerp(SADDLE.splay, 0.45, fw);
    t.lean = t.roll = t.drop = t.twist = t.head = 0;
    t.tail = Math.max(t.tail, fw * 1.4);
  }

  /**
   * A frame of Tusk: his gait or whatever else he is doing, from the movement state; the buck
   * that throws Snik up (Hog Launch) and the jolt when he lands; then Snik put in the saddle, or
   * over it as high as the game says, turned to aim and with his hands on his blowpipe.
   */
  rideHog(dt, pc, hs, st, v, camYaw) {
    const t = this.hogT;
    for (const k of HOG_POSE) t[k] = 0;
    // charging (gore.js): his tusks catch fire at once and cool off a little slower
    const goring = hs > GORE.speed && !this.backing;
    this.goreW += ((goring ? 1 : 0) - this.goreW) * (1 - Math.exp(-(goring ? 14 : 5) * dt));
    const run = clamp(hs / 8, 0, 1.3);
    // one stride a turn of the phase: quicker steps than a man's, the legs being shorter
    this.gait += dt * (this.backing ? -1 : 1) * Math.min(hs * 4.2, 11 + hs * 1.1);
    const g = this.gait;
    const leg = (i, u, f) => {
      t['u' + i] = u;
      t['f' + i] = f;
    };
    if (st === 'RUN' || st === 'CROUCH') {
      const gallop = clamp((hs - 6) / 5, 0, 1);
      for (let i = 0; i < 4; i++) {
        const ph = g + lerp(TROT[i], GALLOP[i], gallop);
        const hind = i > 1;
        // the leg swings forward with its knee folded, and plants straight to push back
        leg(i, Math.sin(ph) * (hind ? 0.5 : 0.6) * run, Math.max(0, Math.cos(ph)) * (hind ? 0.9 : 1.2) * run);
      }
      t.rise = (Math.abs(Math.sin(g)) - 0.5) * 0.06 * run;
      t.pitch = Math.sin(g + 0.8) * 0.06 * run;
      t.nod = Math.sin(g * 2 + 1) * 0.05 * run - 0.05 * Math.min(1, run);
      t.tail = Math.min(1, run * 1.6) * 1.9;
      if (st === 'CROUCH') {
        // down low, legs bent under him
        t.rise -= 0.1;
        for (let i = 0; i < 4; i++) {
          t['u' + i] += i > 1 ? 0.3 : -0.25;
          t['f' + i] += i > 1 ? 0.65 : 0.55;
        }
      }
      if (run < 0.08) {
        // standing: he breathes, swishes his tail and every so often tosses his head
        t.rise += Math.sin(this.time * 2.2) * 0.008;
        t.nod -= Math.pow(Math.max(0, Math.sin(this.time * 1.3)), 14) * 0.3;
      }
    } else if (st === 'SLIDE' || st === 'SURF') {
      // skidding on his haunches: hind legs tucked under, forelegs braced out in front, nose up
      leg(0, 0.75, 0);
      leg(1, 0.7, 0.05);
      leg(2, 1.0, 1.6);
      leg(3, 1.05, 1.5);
      t.pitch = -0.3;
      t.rise = -0.1;
      t.nod = -0.15;
      t.tail = 0.6;
      if (st === 'SURF') {
        const n = pc.groundN;
        t.roll = clamp(-(n.x * Math.cos(this.yaw) - n.z * Math.sin(this.yaw)) * 0.6, -0.45, 0.45);
      }
    } else if (st === 'DASH' || st === 'AIR DASH') {
      // a flying leap: stretched out fore and aft
      leg(0, 1.0, 0.15);
      leg(1, 0.9, 0.2);
      leg(2, -0.9, 0.1);
      leg(3, -0.85, 0.15);
      t.nod = -0.12;
      t.tail = 2;
    } else if (st === 'MANTLE' || pc.mantle) {
      // forelegs up on the ledge, hind legs shoving
      leg(0, 1.6, 0.6);
      leg(1, 1.5, 0.7);
      leg(2, -0.3, 0.2);
      leg(3, -0.2, 0.3);
      t.pitch = -0.6;
      t.rise = 0.1;
    } else if (st === 'WALL SLIDE') {
      // scrabbling at the wall
      for (let i = 0; i < 4; i++) leg(i, Math.sin(g * 2 + i * 1.7) * 0.4, 0.5 + Math.cos(g * 2 + i * 1.7) * 0.4);
      const right = -(pc.wallNx * Math.cos(this.yaw) - pc.wallNz * Math.sin(this.yaw)) > 0;
      t.roll = right ? -0.25 : 0.25;
    } else if (pc.slamming) {
      // dropping on his forefeet
      leg(0, -0.15, 0);
      leg(1, -0.2, 0);
      leg(2, 0.35, 0.3);
      leg(3, 0.3, 0.35);
      t.pitch = 0.45;
      t.nod = 0.2;
    } else {
      // in the air: legs tucked up on the way up, reaching for the ground on the way down
      const up = clamp(v.y / 9, -1, 1);
      const rise = Math.max(0, up);
      const fall = Math.max(0, -up);
      leg(0, 0.45 + fall * 0.35, 0.2 + rise * 1.2);
      leg(1, 0.5 + fall * 0.3, 0.25 + rise * 1.1);
      leg(2, rise * 0.5 - fall * 0.55, 0.2 + rise * 1.1);
      leg(3, rise * 0.45 - fall * 0.5, 0.25 + rise * 1.0);
      t.pitch = -rise * 0.2 + fall * 0.12;
      t.tail = 1.4;
    }
    if (!(st === 'SURF' || st === 'WALL SLIDE')) t.roll = clamp(-this.turn * Math.min(hs, 12) * 0.012, -0.3, 0.3);
    // and he puts his head down to charge, tusks first
    t.nod += 0.2 * this.goreW;
    // Hog Launch: up off the saddle, then back down into it
    if (this.perch > 0.02 && this.lastPerch <= 0.02) this.buckT = 0;
    if (this.perch <= 0.02 && this.lastPerch > 0.02) this.crashT = 0;
    this.lastPerch = this.perch;
    this.buckT += dt;
    this.crashT += dt;
    if (this.buckT < FLY.buck) {
      // he bucks: rump up, nose down, hind legs kicked out behind
      const w = Math.sin(Math.PI * (this.buckT / FLY.buck));
      t.pitch += 0.55 * w;
      t.rise += 0.05 * w;
      t.u0 -= 0.3 * w;
      t.u1 -= 0.3 * w;
      t.u2 -= 1.25 * w;
      t.u3 -= 1.15 * w;
      t.f2 -= t.f2 * w;
      t.f3 -= t.f3 * w;
      t.tail += w;
    }
    let jolt = 0;
    if (this.crashT < FLY.crash) {
      // and takes the weight when it comes down: a sag, legs braced out
      const k = this.crashT / FLY.crash;
      jolt = Math.sin(Math.PI * Math.min(1, k * 1.6)) * (1 - k);
      t.rise -= 0.12 * jolt;
      t.u0 += 0.3 * jolt;
      t.u1 += 0.3 * jolt;
      t.u2 -= 0.3 * jolt;
      t.u3 -= 0.3 * jolt;
      t.nod += 0.25 * jolt;
    }
    const k = 1 - Math.exp(-16 * dt);
    for (const key of HOG_POSE) this.hogP[key] = lerp(this.hogP[key], t[key], k);
    this.poseHog();
    this.heat(dt);
    // Snik: up in the air as far as he is thrown, turned to aim, spinning up there
    this.flyW = smooth(clamp(this.perch / 1.2, 0, 1));
    const aim = this.flyW > 0.3 ? 0 : clamp(Math.atan2(Math.sin(camYaw - this.yaw), Math.cos(camYaw - this.yaw)), -MOUNT.twist, MOUNT.twist);
    this.aim += (aim - this.aim) * (1 - Math.exp(-10 * dt));
    if (this.flyW > 0.5) this.spin += dt * FLY.spin * this.flyW;
    else this.spin += (Math.round(this.spin / (Math.PI * 2)) * Math.PI * 2 - this.spin) * (1 - Math.exp(-6 * dt));
    this.seat(jolt, run, st);
  }

  /** Tusk's tusks alight while he gores (gore.js): a flickering glow, and sparks streaming off the points. */
  heat(dt) {
    const h = this.rig.hog;
    const w = this.goreW;
    h.hot.visible = w > 0.02;
    if (!h.hot.visible) return;
    this.goreMat.opacity = w * (0.8 + 0.2 * Math.sin(this.time * 37) * Math.sin(this.time * 23));
    if (!this.fx || !this.group.visible || w < 0.5) return;
    h.head.updateWorldMatrix(true, false);
    for (const s of [1, -1]) {
      if (Math.random() >= dt * 70 * w) continue;
      _v.set(s * TUSK.TIP[0], TUSK.TIP[1], TUSK.TIP[2]).applyMatrix4(h.head.matrixWorld);
      this.fx.puff(_v.x, _v.y, _v.z, this.goreColor, (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8, 0.22, 0, 0.16);
    }
  }

  /** Tusk's pose (hogP) on his joints. */
  poseHog() {
    const h = this.rig.hog;
    const p = this.hogP;
    h.hide.position.set(TUSK.HIDE_AT[0], (this.hoist ? HOIST.belly : TUSK.HIDE_AT[1]) + p.rise, TUSK.HIDE_AT[2]);
    h.hide.rotation.set(p.pitch, 0, p.roll);
    h.head.rotation.set(p.nod, 0, 0);
    // the tail hangs down at rest and lifts up behind him at a run, swishing all the time
    h.tail.rotation.set(0.25 + p.tail, 0, Math.sin(this.time * 8.5) * (0.3 + 0.15 * Math.min(1, p.tail)));
    for (let i = 0; i < 4; i++) {
      const L = h.legs[i];
      L.upper.rotation.x = -p['u' + i];
      if (this.hoist && !L.hind) L.upper.rotation.y = (i ? -1 : 1) * BOW_HOLD.splay;
      // a foreleg folds back at the knee, a hind leg forward at the hock
      L.lower.rotation.x = L.hind ? -p['f' + i] : p['f' + i];
    }
  }

  /**
   * Snik on the saddle where it is this frame, `perch` metres over it, his hands to the blowpipe.
   * `jolt` (0..1) squashes him into the saddle as he lands.
   */
  seat(jolt = 0, run = 0, st = 'RUN') {
    const r = this.rig;
    const h = r.hog;
    const fw = this.flyW;
    const p = this.hogP;
    h.hide.updateMatrix();
    _v.fromArray(TUSK.SEAT).applyMatrix4(h.hide.matrix);
    r.body.position.set(_v.x, _v.y + MOUNT.hips + this.perch, _v.z);
    // he rides with the boar's back, leaning forward into a run and back in a skid; in the air he
    // pitches forward to look down
    const lean = st === 'SLIDE' || st === 'SURF' ? -0.2 : 0.12 * Math.min(1, run);
    r.body.rotation.set(lerp(p.pitch + lean, FLY.pitch, fw), this.spin * fw, p.roll * (1 - fw));
    r.body.scale.set(MOUNT.scale * (1 + 0.1 * jolt), MOUNT.scale * (1 - 0.18 * jolt), MOUNT.scale * (1 + 0.1 * jolt));
    // turned from the waist to aim: most of it in the chest, the rest in the neck
    r.chest.rotation.set(this.slouch, this.aim * 0.65, 0);
    r.head.rotation.set(-this.slouch * 0.75 + fw * 0.35, this.aim * 0.35, 0);
    r.head.updateMatrix();
    for (const s of [1, -1]) {
      const arm = s > 0 ? r.armL : r.armR;
      const fore = s > 0 ? r.foreL : r.foreR;
      onPipe(s > 0 ? PIPE.left : PIPE.right, _ka).applyMatrix4(r.head.matrix).sub(arm.position).divideScalar(MOUNT.arm);
      _pole.set(s * 0.75, -0.6, -0.1).normalize();
      const bend = reach(_ka, _pole, _q);
      arm.quaternion.copy(_q);
      fore.rotation.x = -bend;
    }
  }

  /**
   * Snik's own pose under Tusk (look.hoist), laid over the targets `t`: bent at the knee under the
   * weight, never leaning far enough to tip him off, and skidding on his feet rather than going
   * down on his back to slide. His arms are Tusk's (holdUp).
   */
  braced(t, st) {
    if (st === 'SLIDE' || st === 'SURF') {
      t.legL = 0.7;
      t.kneeL = 0.8;
      t.legR = -0.3;
      t.kneeR = 0.55;
      t.splay = 0.18;
      t.drop = 0.16;
      t.lean = -0.2;
      t.head = 0.1;
      t.twist = 0;
    }
    t.lean = clamp(t.lean, HOIST.lean[0], HOIST.lean[1]);
    t.twist *= 0.4;
    if (st === 'CROUCH') return; // as low as he goes already
    // knees forward over his feet, the shins as they were, so his feet stay flat on the ground
    t.legL += HOIST.squat;
    t.legR += HOIST.squat;
    t.kneeL += HOIST.squat;
    t.kneeR += HOIST.squat;
    t.drop += THIGH * (1 - Math.cos(HOIST.squat));
  }

  /**
   * Tusk's crossbows as the run has them (weapons.js: Twin Crossbows), or null: one that has shot
   * since the last frame kicks his foreleg back, with a puff off its nose.
   */
  loosed(w) {
    const f = (w && w.fired) || NONE;
    for (let i = 0; i < 2; i++) {
      if (f[i] > this.fired[i] && this.hoist) this.kick[i] = 1;
      this.fired[i] = f[i];
    }
  }

  /**
   * A frame of Snik carrying Tusk (look.hoist): Tusk's pose up on Snik's hands (his hind legs
   * paddling along to Snik's stride, a foreleg kicking back as its crossbow shoots, his hind legs
   * flung out when Hog Toss throws him up), turned to aim where the camera looks; then Snik holding
   * him up (holdUp).
   */
  liftHog(dt, pc, hs, st, v, camYaw) {
    const t = this.hogT;
    Object.assign(t, HOIST_POSE);
    const afoot = st === 'RUN' || st === 'CROUCH';
    const run = afoot ? clamp(hs / 7, 0, 1.3) : 0;
    const sw = Math.sin(this.phase);
    // his hind legs paddle along to Snik's stride, and his head bobs with it
    t.u2 += sw * 0.35 * run;
    t.u3 -= sw * 0.35 * run;
    t.f2 += Math.max(0, sw) * 0.5 * run;
    t.f3 += Math.max(0, -sw) * 0.5 * run;
    t.nod += Math.sin(this.phase * 2) * 0.05 * run;
    t.tail += Math.min(1, run) * 0.8;
    if (afoot && run < 0.08) {
      // held still, he swings his hind legs, one and then the other
      t.u2 += Math.sin(this.time * 2.3) * 0.15;
      t.u3 += Math.sin(this.time * 2.3 + 2) * 0.15;
    } else if (!afoot && st !== 'SLIDE' && st !== 'SURF') {
      // off the ground, they stream out behind
      t.u2 -= 0.3;
      t.u3 -= 0.3;
      t.f2 = t.f3 = 0.2;
    }
    // a crossbow that shoots kicks its foreleg back
    const shot = [this.kick[0] === 1, this.kick[1] === 1];
    for (let i = 0; i < 2; i++) {
      t['u' + i] -= HOIST.kick * this.kick[i];
      this.kick[i] *= Math.exp(-HOIST.snap * dt);
    }
    // Hog Toss: up out of Snik's hands, then back down into them
    if (this.perch > 0.02 && this.lastPerch <= 0.02) this.buckT = 0;
    if (this.perch <= 0.02 && this.lastPerch > 0.02) this.crashT = 0;
    this.lastPerch = this.perch;
    this.buckT += dt;
    this.crashT += dt;
    this.flyW = smooth(clamp(this.perch / 1.2, 0, 1));
    const fw = this.flyW;
    // up there, nose down at the horde, his hind legs flung out and his tail up
    t.u2 = lerp(t.u2, -0.6, fw);
    t.u3 = lerp(t.u3, -0.6, fw);
    t.f2 = lerp(t.f2, 0.2, fw);
    t.f3 = lerp(t.f3, 0.2, fw);
    t.tail = lerp(t.tail, 2, fw);
    const k = 1 - Math.exp(-16 * dt);
    for (const key of HOG_POSE) this.hogP[key] = lerp(this.hogP[key], t[key], k);
    this.poseHog();
    // he turns to aim, any way round; up in the air he spins as well, and comes down facing ahead
    const want = Math.atan2(Math.sin(camYaw - this.yaw), Math.cos(camYaw - this.yaw));
    this.aim += Math.atan2(Math.sin(want - this.aim), Math.cos(want - this.aim)) * (1 - Math.exp(-10 * dt));
    if (fw > 0.5) this.spin += dt * FLY.spin * fw;
    else this.spin += (Math.round(this.spin / (Math.PI * 2)) * Math.PI * 2 - this.spin) * (1 - Math.exp(-6 * dt));
    // Snik dips and shoves to throw him, and buckles as he catches him
    const heave = this.buckT < FLY.buck ? Math.sin(Math.PI * (this.buckT / FLY.buck)) : 0;
    let jolt = 0;
    if (this.crashT < FLY.crash) {
      const c = this.crashT / FLY.crash;
      jolt = Math.sin(Math.PI * Math.min(1, c * 1.6)) * (1 - c);
    }
    this.holdUp(jolt, heave);
    // and a puff off the nose of a crossbow that has just shot
    if (!this.fx || !this.group.visible) return;
    for (let i = 0; i < 2; i++) {
      if (!shot[i]) continue;
      const bow = this.rig.hog.legs[i].bow;
      bow.updateWorldMatrix(true, false);
      _v.fromArray(TUSK.MUZZLE).applyMatrix4(bow.matrixWorld);
      this.fx.puff(_v.x, _v.y, _v.z, 0xf2ead8, 0, 0.4, 0, 0.2, 0, 0.15);
    }
  }

  /**
   * Snik holding Tusk up where he is this frame (look.hoist): on his own short legs, squashed as he
   * catches him (`jolt`, 0..1) or dipping to throw him (`heave`, 0..1), his hands under Tusk's
   * belly, or reaching up after him while he is in the air; and Tusk on the hands, `perch` metres
   * over them when thrown, turned to aim.
   */
  holdUp(jolt = 0, heave = 0) {
    const r = this.rig;
    const p = this.pose;
    const S = MOUNT.scale;
    const fw = this.flyW;
    r.body.position.y = (HIP - p.drop - 0.07 * jolt - 0.06 * heave) * S + this.lift;
    r.body.scale.set(S * (1 + 0.08 * jolt), S * (1 - 0.15 * jolt), S * (1 + 0.08 * jolt));
    // he looks up after him while he is up there
    r.head.rotation.x -= 0.7 * fw;
    r.body.updateMatrix();
    r.chest.updateMatrix();
    // the hands: a little lower as the weight comes down on them, shoved up to throw him, and
    // stretched up and apart after him while he is thrown
    const hy = HOIST.hands[1] - 0.1 * jolt + 0.2 * heave;
    for (const s of [1, -1]) {
      const arm = s > 0 ? r.armL : r.armR;
      const fore = s > 0 ? r.foreL : r.foreR;
      _ka.set(s * HOIST.hands[0] * (1 + 0.3 * fw), hy + 0.3 * fw, HOIST.hands[2]).sub(arm.position).divideScalar(HOIST.arm);
      _pole.set(s * 0.9, -0.2, -0.35).normalize();
      const bend = reach(_ka, _pole, _q);
      arm.quaternion.copy(_q);
      fore.rotation.x = -bend;
    }
    // Tusk on them, belly down, tipping a little as Snik leans
    const h = r.hog;
    _v.set(0, hy + HOIST.seat, HOIST.hands[2]).applyMatrix4(r.chest.matrix).applyMatrix4(r.body.matrix);
    h.root.position.set(_v.x, _v.y + this.perch, _v.z);
    h.root.rotation.set(lerp(p.lean * 0.35, FLY.pitch, fw), this.aim + this.spin * fw, p.roll * 0.5 * (1 - fw));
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

  /**
   * Arms folded across the chest (FOLD), laid over the pose already set by `w` (0..1), as holdSign
   * does; the forearms stretch as they fold, and are their own length again at 0.
   */
  foldArms(w) {
    const r = this.rig;
    const breath = Math.sin(this.time * 2.1) * 0.006;
    const k = lerp(1, FOLD.stretch, w);
    for (let i = 0; i < 2; i++) {
      const arm = i ? r.armR : r.armL;
      const fore = i ? r.foreR : r.foreL;
      const f = FOLD.hands[i];
      fore.scale.y = k;
      _ka.set(f.at[0], f.at[1] + breath, f.at[2]).sub(arm.position);
      const bend = reach(_ka, _pole.fromArray(f.pole).normalize(), _q, LOWER * k);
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
