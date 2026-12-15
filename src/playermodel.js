// Procedural low-poly hero: a jointed figure (hips, chest, head, shoulders, elbows, knees, and a
// cape or scarf) built from tapered boxes and posed every frame from the movement state.
// Characters differ by palette, headgear and the kit they carry (CHARACTERS[].look in data.js).

import * as THREE from 'three';
import { GEO, P, T, merge } from './geo.js';
import { lit, hooks, GLOW_ATTR, RIM, HEADLIGHT, SEE_THROUGH } from './gfx.js';
import { clamp, lerp } from './util.js';

const HIP = 0.88; // hip joint height when standing
const THIGH = 0.42;
const _c = new THREE.Color();
const tone = (hex, k) => _c.set(hex).multiplyScalar(k).getHex();

function palette(look) {
  return {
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
    leather: 0x8a5a2b,
    eye: 0x1b1e26,
  };
}

// Everything below is built facing +Z, in metres, around the joint it hangs from.

function pelvisParts(c, kind) {
  const p = [T(c.legs, 0, 0.02, 0, 0.36, 0.42, 0.2, 0.24, 0.27)];
  // tunics and coats flare out over the hips
  if (kind === 'helm' || kind === 'hood' || kind === 'hat') p.push(T(kind === 'helm' ? c.accent : c.bodyDk, 0, 0.01, 0, 0.5, 0.44, 0.16, 0.34, 0.29, { shade: [0.8, 1] }));
  return p;
}

function torsoParts(c, kind) {
  const p = [
    T(c.bodyDk, 0, 0.1, 0, 0.38, 0.43, 0.2, 0.25, 0.28),
    T(c.body, 0, 0.345, 0, 0.43, 0.58, 0.3, 0.28, 0.33, { top: c.bodyLt }),
    P(GEO.box, kind === 'cap' ? 0x3a3f4c : c.trim, 0, 0.015, 0, 0.44, 0.075, 0.3),
    P(GEO.box, 0xe9e2c6, 0, 0.015, 0.152, 0.09, 0.085, 0.02),
    P(GEO.box, tone(c.skin, 0.86), 0, 0.53, 0, 0.15, 0.1, 0.15),
  ];
  switch (kind) {
    case 'helm': // breastplate, crest badge, sword at the hip
      p.push(
        T(c.metal, 0, 0.36, 0.035, 0.36, 0.5, 0.26, 0.24, 0.29, { top: tone(c.metal, 1.15) }),
        P(GEO.oct, c.trim, 0, 0.38, 0.186, 0.13, 0.15, 0.04),
        P(GEO.box, c.trim, 0, 0.498, 0, 0.4, 0.035, 0.3),
        P(GEO.box, 0x4a3524, 0.25, -0.12, -0.1, 0.05, 0.5, 0.07, null, 0.5),
        P(GEO.box, c.trim, 0.25, 0.1, 0.02, 0.07, 0.03, 0.16),
        P(GEO.box, 0x4a3524, 0.25, 0.16, 0.05, 0.045, 0.12, 0.045, null, 0.5),
      );
      break;
    case 'cap': // zip-up jacket, scarf, satchel on a strap
      p.push(
        P(GEO.box, 0xf2efe6, 0, 0.3, 0.158, 0.03, 0.38, 0.02),
        P(GEO.box, c.accent, 0, 0.535, 0, 0.3, 0.1, 0.3),
        P(GEO.box, c.leather, 0, 0.3, 0, 0.07, 0.66, 0.36, null, 0, 0, 0.72),
        P(GEO.box, tone(c.leather, 1.15), -0.26, 0.03, -0.1, 0.14, 0.26, 0.3),
        P(GEO.box, tone(c.leather, 0.8), -0.335, 0.09, -0.1, 0.02, 0.15, 0.31),
        P(GEO.box, 0xf2efe6, -0.25, 0.175, -0.1, 0.08, 0.05, 0.2),
      );
      break;
    case 'antenna': // gauges on the chest, a battery pack on the back
      p.push(
        P(GEO.box, 0x2a2d3a, 0, 0.36, 0.158, 0.27, 0.16, 0.03),
        P(GEO.box, c.trim, -0.05, 0.36, 0.176, 0.11, 0.05, 0.012, { glow: 1.6 }),
        P(GEO.box, 0xff5a4a, 0.08, 0.38, 0.176, 0.04, 0.04, 0.012, { glow: 1.2 }),
        P(GEO.box, c.bodyLt, 0, 0.5, -0.02, 0.4, 0.07, 0.3),
        P(GEO.box, c.metal, 0, 0.33, -0.23, 0.36, 0.36, 0.16, { shade: [0.8, 1.1] }),
        P(GEO.cyl, c.trim, 0.09, 0.35, -0.32, 0.1, 0.28, 0.1, { glow: 1.3 }),
        P(GEO.cyl, c.trim, -0.09, 0.35, -0.32, 0.1, 0.28, 0.1, { glow: 1.3 }),
        P(GEO.torus, 0xd9843a, 0, 0.54, -0.23, 0.22, 0.22, 0.22, null, Math.PI / 2),
      );
      break;
    case 'hood': // cowl, bandolier, quiver over the right shoulder
      p.push(
        T(c.bodyDk, 0, 0.475, 0, 0.64, 0.5, 0.1, 0.38, 0.3),
        P(GEO.box, c.trim, 0, 0.3, 0, 0.07, 0.6, 0.36, null, 0, 0, -0.72),
        P(GEO.cyl, tone(c.trim, 0.85), -0.13, 0.36, -0.25, 0.13, 0.5, 0.13, null, 0, 0, 0.35),
        P(GEO.box, c.accent, -0.25, 0.69, -0.25, 0.03, 0.15, 0.07, null, 0, 0, 0.35),
        P(GEO.box, c.accent, -0.215, 0.67, -0.29, 0.03, 0.15, 0.07, null, 0, 0.8, 0.35),
        P(GEO.box, c.accent, -0.275, 0.66, -0.21, 0.03, 0.15, 0.07, null, 0, -0.6, 0.35),
        P(GEO.box, c.trim, 0.2, 0.0, 0.12, 0.12, 0.12, 0.08),
      );
      break;
    default: // hermit: wrap-over robe, bedroll, a glowing gourd on the belt
      p.push(
        P(GEO.box, c.bodyLt, 0.05, 0.34, 0.158, 0.1, 0.36, 0.02, null, 0, 0, -0.4),
        P(GEO.cyl, 0xc9b28a, 0, 0.42, -0.25, 0.2, 0.52, 0.2, null, 0, 0, Math.PI / 2),
        P(GEO.box, 0x5a4636, 0.14, 0.42, -0.25, 0.04, 0.22, 0.22),
        P(GEO.box, 0x5a4636, -0.14, 0.42, -0.25, 0.04, 0.22, 0.22),
        P(GEO.ico, 0xffe9a0, 0.27, -0.06, 0.07, 0.16, 0.2, 0.16, { glow: 1.5 }),
        P(GEO.box, 0x5a4636, 0.27, 0.06, 0.07, 0.07, 0.05, 0.07),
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
        P(GEO.box, c.accent, 0, 0.48, -0.05, 0.07, 0.13, 0.38, { shade: [0.8, 1.1] }),
        P(GEO.box, c.accent, 0, 0.36, -0.235, 0.07, 0.2, 0.06),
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
        P(GEO.cone4, c.body, 0, 0.44, -0.2, 0.24, 0.3, 0.24, null, -0.9),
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
        P(GEO.box, c.accent, 0, 0.1, 0.168, 0.33, 0.17, 0.04, { shade: [0.8, 1.05] }),
        P(GEO.cone4, c.accent, 0, -0.015, 0.16, 0.2, 0.12, 0.05, null, Math.PI),
        P(GEO.box, c.accent, 0, 0.12, -0.17, 0.12, 0.09, 0.05),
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
    case 'veil': // deep cowl, nothing inside it but two lights
      p.push(
        P(GEO.box, 0x0d0a16, 0, 0.19, 0.03, 0.34, 0.37, 0.31),
        P(GEO.box, c.body, 0, 0.21, -0.14, 0.45, 0.46, 0.14),
        T(c.body, 0, 0.41, -0.01, 0.45, 0.36, 0.12, 0.43, 0.42, { top: c.bodyLt }),
        P(GEO.box, c.bodyDk, 0.2, 0.2, 0.015, 0.05, 0.42, 0.37),
        P(GEO.box, c.bodyDk, -0.2, 0.2, 0.015, 0.05, 0.42, 0.37),
        P(GEO.cone4, c.body, 0, 0.5, -0.17, 0.2, 0.4, 0.2, null, -1.15),
        P(GEO.box, c.trim, 0, 0.355, 0.19, 0.37, 0.035, 0.05),
        P(GEO.box, c.accent, 0, 0.015, 0.02, 0.38, 0.07, 0.36),
        P(GEO.ico, c.accent, 0, 0.015, 0.21, 0.09, 0.09, 0.05, { glow: 1.6 }),
      );
      for (const s of [1, -1]) p.push(P(GEO.box, c.accent, s * 0.085, 0.215, 0.186, 0.085, 0.035, 0.012, { glow: 2.6 }, 0, 0, s * 0.3));
      break;
    default:
      eyes(c.eye);
      p.push(
        P(GEO.cyl12, tone(c.trim, 0.88), 0, 0.37, 0, 0.98, 0.03, 0.98),
        P(GEO.cone8, c.trim, 0, 0.5, 0, 0.74, 0.26, 0.74, { top: tone(c.trim, 1.15) }),
        P(GEO.cyl12, c.bodyDk, 0, 0.395, 0, 0.6, 0.04, 0.6),
        T(c.hair, 0, 0.03, 0.13, 0.1, 0.28, 0.24, 0.06, 0.1),
        P(GEO.box, c.hair, 0.085, 0.262, 0.17, 0.1, 0.035, 0.03),
        P(GEO.box, c.hair, -0.085, 0.262, 0.17, 0.1, 0.035, 0.03),
        P(GEO.box, c.hair, 0, 0.2, -0.13, 0.37, 0.28, 0.1),
        P(GEO.ico, 0x7fbf4a, 0.2, 0.47, 0.12, 0.16, 0.1, 0.16),
        P(GEO.ico, 0x5fa03c, -0.16, 0.5, -0.14, 0.2, 0.1, 0.2),
        P(GEO.box, tone(c.skin, 0.88), 0, 0.15, 0.172, 0.06, 0.07, 0.04),
      );
  }
  return p;
}

// `s` is +1 for the left arm (the model's +X), -1 for the right
function upperArmParts(c, kind, s) {
  const p = [P(GEO.box, c.bodyLt, 0, -0.03, 0, 0.19, 0.15, 0.2), T(c.body, 0, -0.17, 0, 0.125, 0.155, 0.28, 0.13, 0.16)];
  if (kind === 'helm') p.push(T(c.metal, s * 0.03, 0.01, 0, 0.26, 0.2, 0.13, 0.27, 0.22, { top: tone(c.metal, 1.15) }), P(GEO.box, c.trim, s * 0.03, -0.06, 0, 0.27, 0.03, 0.28));
  if (kind === 'antenna') p.push(P(GEO.ico, c.metal, s * 0.02, -0.01, 0, 0.24, 0.22, 0.24));
  return p;
}

function foreArmParts(c, kind) {
  switch (kind) {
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

function thighParts(c) {
  return [T(c.legs, 0, -0.21, 0, 0.15, 0.2, THIGH, 0.16, 0.22, { shade: [0.85, 1.05] })];
}

function shinParts(c, kind) {
  const p = [
    T(tone(c.legs, 0.9), 0, -0.13, 0, 0.13, 0.15, 0.26, 0.14, 0.16),
    T(c.boots, 0, -0.27, 0, 0.16, 0.17, 0.2, 0.18, 0.18),
    P(GEO.box, c.boots, 0, -0.395, 0.05, 0.165, 0.09, 0.3),
    P(GEO.box, tone(c.boots, 0.55), 0, -0.432, 0.05, 0.172, 0.026, 0.31),
    P(GEO.box, kind === 'cap' ? c.accent : c.trim, 0, -0.17, 0, 0.185, 0.045, 0.2),
  ];
  if (kind === 'helm') p.push(P(GEO.box, c.metal, 0, -0.01, 0.075, 0.14, 0.13, 0.05), P(GEO.box, c.metal, 0, -0.2, 0.088, 0.12, 0.2, 0.03));
  if (kind === 'antenna') p.push(P(GEO.box, c.trim, 0, -0.3, 0.092, 0.08, 0.05, 0.012, { glow: 1.2 }));
  return p;
}

// where the cape, scarf or coat-tails hang from (chest space), and what they are
// the newer heroes wear their own heads over one of the existing outfits
const BODY = { brim: 'cap', mask: 'antenna', veil: 'hood' };
const TAIL_AT = { helm: [0, 0.47, -0.175], cap: [0, 0.55, -0.15], antenna: [0, 0.05, -0.145], hood: [0, 0.47, -0.175], hat: [0, 0.47, -0.175] };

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

const POSE = ['lean', 'roll', 'twist', 'drop', 'head', 'armL', 'armR', 'elbL', 'elbR', 'sprL', 'sprR', 'legL', 'legR', 'kneeL', 'kneeR', 'splay', 'tail'];

export class PlayerModel {
  constructor(scene) {
    this.scene = scene;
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
  }

  setCharacter(ch) {
    const c = palette(ch.look);
    const face = ch.look.head;
    const kind = BODY[face] || (TAIL_AT[face] ? face : 'hat');
    const g = this.group;
    while (g.children.length) {
      const o = g.children.pop();
      o.traverse((m) => m.geometry && m.geometry.dispose());
    }
    const mk = (parts) => {
      const m = new THREE.Mesh(merge(parts, { raw: true }), this.mat);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    const body = new THREE.Group(); // pivots at the hips
    body.position.y = HIP;
    body.add(mk(pelvisParts(c, kind)));
    const chest = new THREE.Group(); // pivots at the waist
    chest.position.y = 0.1;
    chest.add(mk(torsoParts(c, kind)));
    const head = new THREE.Group();
    head.position.y = 0.58;
    head.add(mk(headParts(c, face)));
    const tail = new THREE.Group();
    tail.position.fromArray(TAIL_AT[kind]);
    tail.add(mk(tailParts(c, kind)));
    chest.add(head, tail);
    const arm = (s) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.355, 0.44, 0);
      shoulder.add(mk(upperArmParts(c, kind, s)));
      const fore = new THREE.Group();
      fore.position.y = -0.3;
      fore.add(mk(foreArmParts(c, kind)));
      shoulder.add(fore);
      chest.add(shoulder);
      return [shoulder, fore];
    };
    const leg = (s) => {
      const hip = new THREE.Group();
      hip.position.set(s * 0.125, -0.02, 0);
      hip.add(mk(thighParts(c)));
      const shin = new THREE.Group();
      shin.position.y = -THIGH;
      shin.add(mk(shinParts(c, kind)));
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
    this.rig = { body, chest, head, tail, armL, armR, foreL, foreR, legL, legR, shinL, shinR };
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
    let want = camYaw;
    if ((st === 'SLIDE' || st === 'DASH' || st === 'AIR DASH' || st === 'SURF' || hs > 13) && hs > 1) want = Math.atan2(-v.x, -v.z);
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

    const k = 1 - Math.exp(-18 * dt);
    const p = this.pose;
    for (const key of POSE) p[key] = lerp(p[key], t[key], k);
    r.body.rotation.set(p.lean, 0, p.roll);
    r.body.position.y = HIP - p.drop;
    r.chest.rotation.y = p.twist;
    r.head.rotation.set(p.head - p.lean * 0.5, -p.twist * 0.8, 0);
    r.armL.rotation.set(-p.armL, 0, p.sprL);
    r.armR.rotation.set(-p.armR, 0, -p.sprR);
    r.foreL.rotation.x = -p.elbL;
    r.foreR.rotation.x = -p.elbR;
    r.legL.rotation.set(-p.legL - p.lean, 0, p.splay);
    r.legR.rotation.set(-p.legR - p.lean, 0, -p.splay);
    r.shinL.rotation.x = p.kneeL;
    r.shinR.rotation.x = p.kneeR;
    // cloth streams behind with speed and lifts in a fall, but never swings through the back
    r.tail.rotation.x = Math.max(0.05, p.tail + Math.sin(this.time * 9) * 0.05 * clamp(hs / 8, 0, 1.4) - p.lean);
    this.group.position.set(x, y, z);
    this.group.rotation.y = fy + Math.PI; // model is built facing +Z, yaw 0 looks down -Z
  }

  flash(on) {
    this.mat.emissive.setRGB(on ? 0.9 : 0, on ? 0.12 : 0, on ? 0.1 : 0);
  }
}
