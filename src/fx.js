// Visual effects: an immediate-mode instancing batch, particles, dust, lightning, slashes, rings,
// damage numbers.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GEO, part, merge, lathe, sculpt, ell, cap, taperBox } from './geo.js';
import { SHARED, lit, glow, ink, outline, GLOW_ATTR, hooks, RING_GLSL, bendPoint } from './gfx.js';
import { clamp } from './util.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _side = new THREE.Vector3();

// Ground decals (hazard circles, shockwaves, auras) lie on the terrain rather than cutting
// through it: each vertex is dropped onto the ground when the decal was placed near it.
const DECAL = {
  vertexPars: 'varying vec3 vLoc;\n',
  vertex: /* glsl */ `
vLoc = position;
{
  vec3 wp = (instanceMatrix * vec4(transformed, 1.0)).xyz;
  float gc = groundAt(instanceMatrix[3].xz);
  float onGround = step(abs(instanceMatrix[3].y - gc), 1.3);
  transformed += toLocal(vec3(0.0, (groundAt(wp.xz) + (instanceMatrix[3].y - gc) - wp.y) * onGround, 0.0));
}
`,
  fragmentPars: 'varying vec3 vLoc;\n',
};
const DECAL_FLAT = { vertexPars: 'varying vec3 vLoc;\n', vertex: 'vLoc = position;\n', fragmentPars: 'varying vec3 vLoc;\n' };

// what each decal kind draws inside its unit shape; `k` is its brightness (additive) or opacity
const PATTERNS = {
  // filled hazard: bright rim, ripples running inward
  zdisc: /* glsl */ `
    float r = length(vLoc.xz);
    float rim = smoothstep(0.9, 0.975, r) * (1.0 - smoothstep(0.985, 1.0, r));
    float rip = 0.5 + 0.5 * sin(r * 16.0 + uTime * 3.2);
    float k = (0.3 + 0.38 * r * r) * (0.8 + 0.2 * rip) + rim * 1.3;
    k *= 1.0 - smoothstep(0.985, 1.0, r);`,
  zsoft: /* glsl */ `
    float r = length(vLoc.xz);
    float k = (1.0 - smoothstep(0.15, 1.0, r)) * (0.85 + 0.15 * sin(r * 9.0 - uTime * 2.0));`,
  zring: /* glsl */ `
    float t = clamp((length(vLoc.xz) - 0.86) / 0.14, 0.0, 1.0);
    float sn = sin(t * 3.14159);
    float k = pow(sn, 5.0) * 1.25 + pow(sn, 1.3) * 0.28;`,
  // a charge lane, x across (-1..1) and z along (0..1): the outline of the whole lane
  zlane: /* glsl */ `
    float ax = abs(vLoc.x);
    float side = smoothstep(0.82, 0.92, ax) * (1.0 - smoothstep(0.96, 1.0, ax));
    float ends = smoothstep(0.03, 0.012, vLoc.z) + smoothstep(0.97, 0.988, vLoc.z);
    float k = max(side, min(ends, 1.0) * (1.0 - smoothstep(0.96, 1.0, ax))) * 1.1 + 0.06;`,
  // the part of the lane that has filled in: solid, brighter at its leading edge
  zfill: /* glsl */ `
    float ax = abs(vLoc.x);
    float k = (0.7 + 0.5 * smoothstep(0.75, 1.0, vLoc.z)) * (1.0 - smoothstep(0.88, 0.98, ax));`,
  // a trail of ice, x across (-1..1) and z along (0..1): glassy down the middle, frosted white
  // toward the edges, with glints running along it
  zice: /* glsl */ `
    float ax = abs(vLoc.x);
    float frost = smoothstep(0.45, 0.9, ax);
    float glint = pow(0.5 + 0.5 * sin(vLoc.x * 2.5 - vLoc.z * 46.0 + uTime * 1.6), 14.0);
    float k = (0.55 + frost * 0.55 + glint * 0.4) * (1.0 - smoothstep(0.9, 1.0, ax)) * smoothstep(0.0, 0.015, vLoc.z) * (1.0 - smoothstep(0.985, 1.0, vLoc.z));`,
  // shockwave: hot leading edge, tail fading inward
  zthick: /* glsl */ `
    float t = clamp((length(vLoc.xz) - 0.6) / 0.4, 0.0, 1.0);
    float k = (t * t * 0.9 + smoothstep(0.82, 0.95, t) * 1.2) * (1.0 - smoothstep(0.95, 1.0, t));`,
  dome: /* glsl */ `
    vec3 dn = normalize(vLoc);
    float fr = 1.0 - abs(dot(dn, normalize(cameraPosition - vWPos)));
    float k = 0.1 + pow(fr, 2.2) * 1.1 + smoothstep(0.08, 0.0, vLoc.y) * 0.6;`,
  // crescent: bright outer edge, pointed tips
  slash: /* glsl */ `
    float t = clamp((length(vLoc.xz) - 0.55) / 0.45, 0.0, 1.0);
    float th = abs(atan(vLoc.z, vLoc.x)) / 1.2;
    float k = (t * t * t * 1.6 + smoothstep(0.75, 1.0, t) * 0.8) * (1.0 - th * th) * (1.0 - smoothstep(0.96, 1.0, t));`,
  // light shaft marking something worth walking to
  beam: /* glsl */ `
    vec2 vd = normalize(cameraPosition.xz - vWPos.xz);
    float face = abs(dot(normalize(vLoc.xz), vd));
    float k = (1.0 - vLoc.y) * (1.0 - vLoc.y) * (0.6 + 0.4 * sin(vLoc.y * 9.0 - uTime * 2.5)) * face * face * 0.9;`,
};

function decal(kind, additive, opacity = 1, flat = false) {
  const base = flat ? DECAL_FLAT : DECAL;
  const mat = glow({
    key: 'decal-' + kind,
    vertexColors: false,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    power: additive ? 1.45 : 1.2,
    fog: additive ? 'additive' : true,
    ...hooks(base, {
      albedo: additive ? `float dk;\n{ ${PATTERNS[kind]}\n dk = k; }\n` : `float dk;\n{ ${PATTERNS[kind]}\n dk = k; }\ndiffuseColor.a *= clamp(dk * ${opacity.toFixed(2)}, 0.0, 1.0);\n`,
      post: additive ? `outgoingLight *= dk * ${opacity.toFixed(2)};\n` : 'outgoingLight *= 0.8 + 0.5 * dk;\n',
    }),
  });
  mat.userData.decal = { kind, opacity }; // for the node previews (tools/lib/filmshot.mjs), which cannot run the shader
  return mat;
}

/**
 * Immediate-mode instancing: every frame call begin(), add() for each thing to draw, then end().
 * Projectiles, pickups, zones and orbiters all draw through this, so none of them own meshes.
 */
const _au = new THREE.Vector3();
const _aq = new THREE.Quaternion();
const _ae = new THREE.Euler();
/** A part stretched from point a to point b (its height along the line), `w` wide and `d` deep. */
function along(geo, color, a, b, w, d) {
  _au.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _au.length();
  _ae.setFromQuaternion(_aq.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _au.normalize()));
  return part(geo, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, len, d, _ae.x, _ae.y, _ae.z);
}

export class Batch {
  constructor(scene) {
    this.scene = scene;
    this.kinds = {};
    const solid = lit({ key: 'fxlit', ...GLOW_ATTR });
    const line = ink({ key: 'fx' });
    // unlit and brighter than white, so shots and embers bloom; brightest where they face the lens
    const hot = glow({
      key: 'fxglow',
      power: 2.4,
      vertexPars: 'varying vec3 vFxN;\n',
      vertex: /* glsl */ `{
        vec3 n_ = normal;
        #ifdef USE_INSTANCING
          mat3 im_ = mat3(instanceMatrix);
          n_ = im_ * (n_ / max(vec3(dot(im_[0], im_[0]), dot(im_[1], im_[1]), dot(im_[2], im_[2])), vec3(1e-8)));
        #endif
        vFxN = mat3(modelMatrix) * n_;
      }
`,
      fragmentPars: 'varying vec3 vFxN;\n',
      post: /* glsl */ `{
        float fr_ = 1.0 - abs(dot(normalize(vFxN), normalize(cameraPosition - vWPos)));
        outgoingLight = outgoingLight * (0.5 + 0.8 * fr_) + vec3(1.0, 0.95, 0.85) * pow(1.0 - fr_, 3.0) * 1.2;
      }
`,
    });

    const ringed = (inner) => new THREE.RingGeometry(inner, 1, 44, inner > 0.01 ? 1 : 7).rotateX(-Math.PI / 2);
    const dome = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const beam = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, true).translate(0, 0.5, 0);
    // a ready-made smooth ball: shots and embers are drawn by the hundred, so they are not sculpted
    const ball = (color, rx, ry, rz, level, opt = null) => sculpt([ell(color, 0, 0, 0, rx, ry, rz, { detail: true, ...opt })], { detailLevel: level });

    // Gems are cut stones and stay faceted. Their ink line needs rounded normals to stay closed.
    const gem = merge([part(GEO.oct, 0xffffff, 0, 0, 0, 0.42, 0.62, 0.42, 0, 0, 0, { glow: 0.85, shade: [0.75, 1.25] })]);
    const gemHull = gem.clone();
    for (let i = 0, p = gemHull.attributes.position, n = gemHull.attributes.normal; i < p.count; i++) {
      const l = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) || 1;
      n.setXYZ(i, p.getX(i) / l, p.getY(i) / l, p.getZ(i) / l);
    }
    this.def('gem', gem, solid, 700, false, line, gemHull);
    // a coin stands on its edge and spins
    const gold = 0xffcf3f;
    const pale = 0xfff2a0;
    this.def(
      'coin',
      lathe(
        [
          [0, -0.045, pale, 0.5],
          [0.13, -0.045, pale, 0.5],
          [0.15, -0.03, gold, 0.3],
          [0.2, -0.035, gold, 0.3],
          [0.22, 0, gold, 0.3],
          [0.2, 0.035, gold, 0.3],
          [0.15, 0.03, gold, 0.3],
          [0.13, 0.045, pale, 0.5],
          [0, 0.045, pale, 0.5],
        ],
        14,
      ).rotateX(Math.PI / 2),
      solid,
      300,
      false,
      line,
    );
    this.def(
      'power',
      sculpt(
        [
          ell(0xffffff, 0, 0, 0, 0.33, 0.33, 0.33, { detail: true, glow: 0.9 }),
          part(new THREE.TorusGeometry(0.5, 0.045, 8, 28), 0xffffff, 0, 0, 0, 1, 1, 1, Math.PI / 2, 0, 0, { glow: 1.6 }),
          ell(0x222831, 0, -0.52, 0, 0.25, 0.06, 0.25, { detail: true, level: 1 }),
        ],
        { detailLevel: 2 },
      ),
      solid,
      24,
      true,
      line,
    );
    this.def('bullet', ball(0xfff2a8, 0.08, 0.08, 0.55, 2), hot, 160);
    this.def('fire', ball(0xff8a2a, 0.35, 0.35, 0.35, 2), hot, 80);
    // an arrow of light pointing along +z, flat side up, its middle at the origin: hung over a
    // rally shrine, it points to the shrine the clock will run to from there. Tinted per arrow
    this.def(
      'pointer',
      merge([part(GEO.box, 0xffffff, 0, 0, -0.3, 0.26, 0.12, 0.7), part(GEO.cone4, 0xffffff, 0, 0, 0.3, 0.75, 0.5, 0.2, Math.PI / 2, 0, 0)], { raw: true }),
      hot,
      32,
    );
    // A double-bitted throwing axe: handle along y, blades along x. A blade is thin and sharp,
    // which is exactly what the sculpting grid cannot hold, so it is cut from sheet and bevelled.
    const steel = 0xdde3ea;
    const edge = new THREE.Shape();
    edge.moveTo(0.04, 0.2);
    edge.quadraticCurveTo(0.24, 0.18, 0.4, -0.05);
    edge.quadraticCurveTo(0.56, 0.3, 0.4, 0.65);
    edge.quadraticCurveTo(0.24, 0.42, 0.04, 0.4);
    const blade = (turn) => {
      const cut = new THREE.ExtrudeGeometry(edge, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 1, curveSegments: 7 }).translate(0, 0, -0.01);
      const g = part(cut, steel, 0, 0, 0, 1, 1, 1, 0, turn, 0, { glow: 0.15, top: 0xffffff });
      g.deleteAttribute('normal');
      const smooth = mergeVertices(g, 1e-4);
      smooth.computeVertexNormals();
      return smooth;
    };
    this.def(
      'axe',
      sculpt(
        [
          blade(0),
          blade(Math.PI),
          cap(0x7a5330, 0, -0.5, 0, 0, 0.54, 0, 0.05, 0.045, { detail: true, shade: [0.75, 1.1] }),
          ell(0x8a95a3, 0, 0.3, 0, 0.095, 0.15, 0.085, { detail: true }),
          ell(0x4a3520, 0, -0.52, 0, 0.07, 0.055, 0.07, { detail: true, level: 0 }),
        ],
        { detailLevel: 1 },
      ),
      solid,
      80,
      true,
      line,
    );
    // an arrow flies point first along -z
    this.def(
      'arrow',
      sculpt(
        [
          cap(0xc9a26b, 0, 0, -0.62, 0, 0, 0.66, 0.03, 0.03, { detail: true }),
          cap(0xf2f6fa, 0, 0, -0.6, 0, 0, -0.96, 0.095, 0.012, { detail: true, glow: 0.5 }),
          part(GEO.box, 0xe8ecf2, 0, 0, 0.52, 0.22, 0.02, 0.3, 0, 0, 0, { raw: true }),
          part(GEO.box, 0xe8ecf2, 0, 0, 0.52, 0.02, 0.22, 0.3, 0, 0, 0, { raw: true }),
        ],
        { detailLevel: 0 },
      ),
      solid,
      160,
      false,
      line,
    );
    // a thrown shank flies point first along -z, flat side up; faceted, like the heroes who throw it
    this.def(
      'shank',
      merge(
        [
          part(GEO.cone4, 0xeef2f7, 0, 0, -0.3, 0.13, 0.62, 0.035, -Math.PI / 2, 0, 0, { glow: 0.55 }),
          part(GEO.box, 0xc9a24a, 0, 0, 0.02, 0.2, 0.045, 0.04),
          part(GEO.box, 0x3a2a1e, 0, 0, 0.16, 0.055, 0.04, 0.26),
        ],
        { raw: true },
      ),
      solid,
      120,
    );
    // A shadow soldier (Arise, Shadow Soldiers): a knight of shadow about a hero's height, facing -z,
    // feet at the origin, in a fighting stance (left foot forward). Layered pauldrons swept up into
    // spikes, a crested helm with a pointed visor and two slanted eyes, a glowing crack down the
    // breastplate, and a cape and tabard torn into strips that end in points, as if it were still
    // coming apart into the shadow it rose from. Its right arm and sword are 'shadearm', drawn
    // apart so they can swing (drawShade).
    const dusk = 0x1a1626;
    const dusk2 = 0x2a2440;
    const dusk3 = 0x3b3260;
    const violet = 0xa878ff;
    /** One leg: greave, thigh, knee cop and foot, the foot at (x, z). */
    const leg = (x, z, lean) => [
      part(taperBox(0.13, 0.17, 0.15, 0.19), dusk, x, 0.27, z, 1, 0.46, 1, lean, 0, 0, { shade: [0.7, 1] }),
      part(taperBox(0.16, 0.2, 0.18, 0.22), dusk, x, 0.7, z - lean * 0.2, 1, 0.42, 1, lean * 0.6, 0, 0),
      part(GEO.oct, dusk2, x, 0.5, z - 0.11 - lean * 0.12, 0.13, 0.2, 0.12),
      part(taperBox(0.15, 0.12, 0.28, 0.2), dusk2, x, 0.05, z - 0.06, 1, 0.1, 1),
    ];
    /** A strip of cloth torn to a point: hangs from (x, y, z), `len` long, tipped `tilt` back. */
    const strip = (x, y, z, w, len, tilt, roll = 0) => part(taperBox(0.015, w, 0.012, 0.03), dusk, x, y - len / 2, z, 1, len, 1, tilt, 0, roll, { shade: [0.55, 1] });
    /** A pauldron on side `s` (1 right, -1 left): two plates stepping down the arm, a spike swept back. */
    const pauldron = (s) => [
      part(taperBox(0.3, 0.2, 0.38, 0.3), dusk2, 0.35 * s, 1.55, 0.01, 1, 0.15, 1, 0, 0, -0.42 * s, { shade: [0.8, 1.15] }),
      part(taperBox(0.32, 0.26, 0.4, 0.34), dusk, 0.44 * s, 1.43, 0.01, 1, 0.13, 1, 0, 0, -0.7 * s),
      part(GEO.cone4, dusk3, 0.37 * s, 1.72, 0.06, 0.08, 0.3, 0.08, 0.55, 0, -0.45 * s),
    ];
    this.def(
      'shade',
      merge(
        [
          leg(-0.15, -0.12, 0.12),
          leg(0.15, 0.12, -0.16),
          // faulds, waist and the breastplate, with a keel down its front
          part(taperBox(0.46, 0.4, 0.3, 0.27), dusk2, 0, 0.94, 0, 1, 0.14, 1),
          part(taperBox(0.32, 0.4, 0.23, 0.27), dusk, 0, 1.08, 0, 1, 0.16, 1),
          part(taperBox(0.42, 0.62, 0.28, 0.34), dusk2, 0, 1.33, 0, 1, 0.38, 1, 0, 0, 0, { shade: [0.7, 1.1] }),
          part(GEO.oct, dusk3, 0, 1.33, -0.15, 0.12, 0.42, 0.1),
          // the crack, glowing through the keel
          part(GEO.box, violet, 0, 1.36, -0.2, 0.026, 0.2, 0.02, 0, 0, 0.12, { glow: 2.6 }),
          part(GEO.box, violet, 0.018, 1.22, -0.19, 0.022, 0.12, 0.02, 0, 0, -0.35, { glow: 2.2 }),
          part(GEO.box, violet, -0.035, 1.45, -0.19, 0.02, 0.09, 0.02, 0, 0, 0.6, { glow: 2.2 }),
          // a high collar
          part(taperBox(0.36, 0.28, 0.3, 0.24), dusk, 0, 1.56, 0.01, 1, 0.12, 1),
          pauldron(1),
          pauldron(-1),
          // the left arm, held in guard: upper arm down, forearm forward, fist clenched
          part(taperBox(0.13, 0.15, 0.14, 0.16), dusk, -0.45, 1.24, 0.02, 1, 0.3, 1, 0.15, 0, -0.12),
          part(GEO.oct, dusk2, -0.47, 1.08, 0.04, 0.12, 0.14, 0.13),
          along(taperBox(0.11, 0.15, 0.12, 0.16), dusk2, [-0.46, 1.07, 0.02], [-0.36, 1.03, -0.3], 1, 1),
          part(GEO.box, dusk, -0.35, 1.03, -0.36, 0.12, 0.12, 0.12, 0.2, 0, 0),
          // the helm: a faceted pot with a pointed visor, slanted eyes, cheek guards and a crest
          part(taperBox(0.3, 0.25, 0.32, 0.28), dusk, 0, 1.77, 0.01, 1, 0.3, 1, 0, 0, 0, { shade: [0.75, 1.05] }),
          part(taperBox(0.25, 0.1, 0.28, 0.14), dusk2, 0, 1.96, 0.02, 1, 0.08, 1),
          part(GEO.cone4, dusk2, 0, 1.75, -0.17, 0.27, 0.15, 0.22, -Math.PI / 2, Math.PI / 4, 0),
          part(GEO.box, violet, 0.068, 1.81, -0.165, 0.085, 0.024, 0.03, 0, -0.35, -0.28, { glow: 3 }),
          part(GEO.box, violet, -0.068, 1.81, -0.165, 0.085, 0.024, 0.03, 0, 0.35, 0.28, { glow: 3 }),
          part(taperBox(0.05, 0.08, 0.14, 0.2), dusk, 0.15, 1.66, -0.04, 1, 0.16, 1, 0.2, 0, -0.15),
          part(taperBox(0.05, 0.08, 0.14, 0.2), dusk, -0.15, 1.66, -0.04, 1, 0.16, 1, 0.2, 0, 0.15),
          part(taperBox(0.03, 0.015, 0.4, 0.12), dusk3, 0, 2.08, 0.1, 1, 0.26, 1, 0.55, 0, 0),
          // shadow streaming off the back of the helm like a plume
          part(GEO.cone4, violet, 0, 1.92, 0.3, 0.1, 0.42, 0.06, 1.95, 0, 0, { glow: 1.1 }),
          // a cape torn into five strips, flaring back, and a tabard of three before and behind
          strip(-0.24, 1.5, 0.19, 0.17, 1.15, 0.22, 0.05),
          strip(-0.12, 1.5, 0.2, 0.15, 1.3, 0.2),
          strip(0, 1.5, 0.21, 0.16, 1.4, 0.18),
          strip(0.12, 1.5, 0.2, 0.15, 1.22, 0.2),
          strip(0.24, 1.5, 0.19, 0.17, 1.08, 0.22, -0.05),
          strip(-0.11, 0.95, -0.17, 0.13, 0.5, -0.12),
          strip(0, 0.95, -0.18, 0.14, 0.62, -0.1),
          strip(0.11, 0.95, -0.17, 0.13, 0.44, -0.12),
        ],
        { raw: true },
      ),
      solid,
      64,
      true,
    );
    // The soldier's right arm and sword, hung from the shoulder (the origin): at rest the arm hangs
    // down -y and the sword points ahead along -z from the fist, its edges up and down. A dark blade
    // with glowing edges, a swept guard and a pommel.
    const sword = (w, tipLen, len, col, opt) => [
      part(taperBox(0.026, 0.016, w, w * 0.62), col, 0, -0.66, -0.12 - len / 2, 1, len, 1, -Math.PI / 2, 0, 0, opt),
      part(GEO.cone4, col, 0, -0.66, -0.12 - len - tipLen / 2, 0.026, tipLen, w * 0.62, -Math.PI / 2, 0, 0, opt),
    ];
    this.def(
      'shadearm',
      merge(
        [
          part(taperBox(0.13, 0.15, 0.14, 0.16), dusk, 0, -0.17, 0, 1, 0.34, 1),
          part(GEO.oct, dusk2, 0, -0.34, 0.02, 0.12, 0.14, 0.13),
          part(taperBox(0.15, 0.11, 0.16, 0.12), dusk2, 0, -0.48, 0, 1, 0.26, 1),
          part(GEO.box, dusk, 0, -0.66, 0, 0.12, 0.12, 0.13),
          part(GEO.box, dusk3, 0, -0.66, 0.02, 0.035, 0.035, 0.26),
          part(GEO.oct, dusk3, 0, -0.66, 0.17, 0.07, 0.07, 0.07),
          part(GEO.box, dusk3, 0, -0.66, -0.09, 0.05, 0.3, 0.05),
          part(GEO.cone4, dusk3, 0, -0.5, -0.12, 0.05, 0.1, 0.05, -0.6, 0, 0),
          part(GEO.cone4, dusk3, 0, -0.82, -0.12, 0.05, 0.1, 0.05, Math.PI + 0.6, 0, 0),
          sword(0.13, 0.2, 0.92, 0x2e2850, { shade: [0.9, 1.2] }),
          part(GEO.box, violet, 0, -0.6, -0.58, 0.03, 0.016, 0.92, 0, 0, 0, { glow: 2 }),
          part(GEO.box, violet, 0, -0.72, -0.58, 0.03, 0.016, 0.92, 0, 0, 0, { glow: 2 }),
        ],
        { raw: true },
      ),
      solid,
      64,
      true,
    );
    // The same blade alone, a little fuller, drawn over the sword in light while a critical cut
    // flashes. Additive, so it fades as its colour darkens (drawShade).
    this.def(
      'shadeedge',
      merge(sword(0.19, 0.26, 0.92, 0xffffff), { raw: true }),
      glow({ key: 'fxflash', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, power: 2.4 }),
      48,
    );
    // a four-pointed glint of light (three thin diamonds crossed), for the flash of a critical edge
    this.def(
      'glint',
      merge(
        [
          part(GEO.oct, 0xffffff, 0, 0, 0, 0.09, 1, 0.09),
          part(GEO.oct, 0xffffff, 0, 0, 0, 1, 0.09, 0.09),
          part(GEO.oct, 0xffffff, 0, 0, 0, 0.09, 0.09, 0.6),
        ],
        { raw: true },
      ),
      glow({ key: 'fxglint', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, power: 2.4 }),
      48,
    );
    // Megumi's shadow beasts, faceted like the shadow soldiers and facing -z with their feet at the
    // origin. A wolf (Divine Dogs, and one of the Ten Shadows) leaps with its legs stretched fore
    // and aft and its jaws open; they come as a black one and a pale one.
    const wolf = (fur, dark, eye) =>
      merge(
        [
          part(GEO.box, fur, 0, 0.6, 0.08, 0.3, 0.3, 0.72, 0.08, 0, 0, { shade: [0.75, 1.1] }),
          part(taperBox(0.38, 0.3, 0.36, 0.3), fur, 0, 0.66, -0.3, 1, 0.42, 1, 0.25, 0, 0, { shade: [0.8, 1.1] }),
          part(GEO.box, fur, 0, 0.84, -0.6, 0.27, 0.24, 0.28, -0.1),
          part(taperBox(0.2, 0.13, 0.2, 0.13), dark, 0, 0.8, -0.82, 1, 0.24, 1, -Math.PI / 2 + 0.12),
          part(GEO.box, dark, 0, 0.67, -0.78, 0.15, 0.05, 0.22, -0.45),
          part(GEO.cone4, fur, 0.085, 1.02, -0.55, 0.09, 0.2, 0.07, 0, 0, -0.2),
          part(GEO.cone4, fur, -0.085, 1.02, -0.55, 0.09, 0.2, 0.07, 0, 0, 0.2),
          part(GEO.box, eye, 0.08, 0.88, -0.743, 0.065, 0.03, 0.02, -0.1, 0, -0.25, { glow: 3 }),
          part(GEO.box, eye, -0.08, 0.88, -0.743, 0.065, 0.03, 0.02, -0.1, 0, 0.25, { glow: 3 }),
          part(GEO.cone4, 0xf2f4fa, 0.045, 0.73, -0.9, 0.04, 0.08, 0.04, Math.PI, 0, 0, { glow: 0.6 }),
          part(GEO.cone4, 0xf2f4fa, -0.045, 0.73, -0.9, 0.04, 0.08, 0.04, Math.PI, 0, 0, { glow: 0.6 }),
          part(taperBox(0.11, 0.08), fur, 0.1, 0.36, -0.42, 1, 0.5, 1, 0.75),
          part(taperBox(0.11, 0.08), fur, -0.1, 0.38, -0.36, 1, 0.5, 1, 0.55),
          part(taperBox(0.12, 0.08), fur, 0.1, 0.38, 0.42, 1, 0.5, 1, -0.85),
          part(taperBox(0.12, 0.08), fur, -0.1, 0.4, 0.38, 1, 0.5, 1, -0.65),
          part(GEO.cone4, dark, 0, 0.7, 0.62, 0.13, 0.46, 0.1, Math.PI / 2 - 0.35),
        ],
        { raw: true },
      );
    this.def('wolf', wolf(0x1b2030, 0x0d1018, 0x8fb0ff), solid, 48, true);
    this.def('wolfpale', wolf(0xc9d0de, 0x838ca2, 0x7f9cff), solid, 24, true);
    // an ox with its head down to charge, horns forward
    const hide = 0x161a26;
    const hide2 = 0x252c40;
    const horn = 0xd3ddf7;
    this.def(
      'ox',
      merge(
        [
          part(GEO.box, hide, 0, 0.92, 0.2, 0.74, 0.66, 1.2, 0.06, 0, 0, { shade: [0.7, 1.1] }),
          part(taperBox(0.8, 0.9, 0.7, 0.62), hide2, 0, 0.85, -0.42, 1, 0.82, 1, 0, 0, 0, { shade: [0.7, 1.1] }),
          part(GEO.cone4, hide2, 0, 1.36, -0.32, 0.3, 0.3, 0.42, -0.3),
          part(GEO.cone4, hide2, 0, 1.3, 0.05, 0.24, 0.24, 0.36, -0.5),
          part(GEO.box, hide, 0, 0.74, -0.98, 0.48, 0.44, 0.42, -0.35),
          part(GEO.box, hide2, 0, 0.58, -1.18, 0.36, 0.26, 0.2, -0.35),
          part(GEO.cone4, horn, 0.4, 0.97, -1.02, 0.15, 0.66, 0.15, -0.9, 0, -1.05, { glow: 0.9 }),
          part(GEO.cone4, horn, -0.4, 0.97, -1.02, 0.15, 0.66, 0.15, -0.9, 0, 1.05, { glow: 0.9 }),
          part(GEO.box, 0x8fb0ff, 0.15, 0.8, -1.2, 0.08, 0.04, 0.02, -0.35, 0, -0.2, { glow: 3 }),
          part(GEO.box, 0x8fb0ff, -0.15, 0.8, -1.2, 0.08, 0.04, 0.02, -0.35, 0, 0.2, { glow: 3 }),
          part(taperBox(0.24, 0.18, 0.26, 0.2), hide, 0.25, 0.32, -0.56, 1, 0.66, 1, 0.45),
          part(taperBox(0.24, 0.18, 0.26, 0.2), hide, -0.25, 0.34, -0.42, 1, 0.66, 1, 0.2),
          part(taperBox(0.24, 0.18, 0.26, 0.2), hide, 0.24, 0.34, 0.62, 1, 0.66, 1, -0.5),
          part(taperBox(0.24, 0.18, 0.26, 0.2), hide, -0.24, 0.33, 0.7, 1, 0.66, 1, -0.3),
          part(GEO.cone4, hide2, 0, 0.98, 0.86, 0.09, 0.42, 0.09, Math.PI / 2 + 0.35),
        ],
        { raw: true },
      ),
      solid,
      16,
      true,
    );
    // a great owl of shadow, wings spread, that flies its charge at head height
    const plume = 0x1a1f2e;
    const plume2 = 0x2c3550;
    this.def(
      'nue',
      merge(
        [
          part(GEO.oct, plume, 0, 0, 0.05, 0.5, 0.48, 0.9),
          part(GEO.box, plume, 0, 0.2, -0.4, 0.36, 0.32, 0.32, 0.1),
          part(GEO.cone4, plume2, 0.12, 0.42, -0.36, 0.09, 0.18, 0.08, 0, 0, -0.35),
          part(GEO.cone4, plume2, -0.12, 0.42, -0.36, 0.09, 0.18, 0.08, 0, 0, 0.35),
          part(GEO.cone4, 0xb9c6e8, 0, 0.13, -0.6, 0.09, 0.16, 0.09, -Math.PI / 2 - 0.4, 0, 0, { glow: 0.5 }),
          part(GEO.box, 0x8fb0ff, 0.085, 0.24, -0.563, 0.08, 0.06, 0.02, 0, 0, 0, { glow: 3 }),
          part(GEO.box, 0x8fb0ff, -0.085, 0.24, -0.563, 0.08, 0.06, 0.02, 0, 0, 0, { glow: 3 }),
          part(taperBox(0.5, 0.2, 0.04, 0.03), plume2, 0.62, 0.1, 0.05, 1, 1.1, 1, 0.15, 0, -1.3, { shade: [1.1, 0.7] }),
          part(taperBox(0.5, 0.2, 0.04, 0.03), plume2, -0.62, 0.1, 0.05, 1, 1.1, 1, 0.15, 0, 1.3, { shade: [1.1, 0.7] }),
          part(GEO.cone4, plume, 1.22, 0.27, 0.12, 0.16, 0.42, 0.04, 0, 0, -1.6),
          part(GEO.cone4, plume, -1.22, 0.27, 0.12, 0.16, 0.42, 0.04, 0, 0, 1.6),
          part(taperBox(0.18, 0.4, 0.04, 0.03), plume2, 0, -0.02, 0.62, 1, 0.45, 1, Math.PI / 2 - 0.2),
          part(GEO.cone4, horn, 0.1, -0.28, -0.12, 0.06, 0.16, 0.06, -2.4, 0, 0),
          part(GEO.cone4, horn, -0.1, -0.28, -0.12, 0.06, 0.16, 0.06, -2.4, 0, 0),
        ],
        { raw: true },
      ),
      solid,
      16,
      true,
    );
    // a saw disc, toothed
    const ice = 0x9fe8ff;
    const hub = 0x2c6f8a;
    this.def(
      'disc',
      sculpt(
        [
          lathe(
            [
              [0, -0.07, hub, 0],
              [0.22, -0.065, hub, 0],
              [0.27, -0.04, hub, 0],
              [0.27, -0.04, ice, 0.7],
              [0.56, -0.03, ice, 0.7],
              [0.62, 0, 0xe8fbff, 0.9],
              [0.56, 0.03, ice, 0.7],
              [0.27, 0.04, ice, 0.7],
              [0.27, 0.04, hub, 0],
              [0.22, 0.065, hub, 0],
              [0, 0.07, hub, 0],
            ],
            24,
          ),
          ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = i * 0.7854;
            return cap(0xe8fbff, Math.cos(a) * 0.54, 0, Math.sin(a) * 0.54, Math.cos(a + 0.5) * 0.76, 0, Math.sin(a + 0.5) * 0.76, 0.075, 0.012, { detail: true, glow: 0.9 });
          }),
        ],
        { detailLevel: 0 },
      ),
      solid,
      40,
      false,
      line,
    );
    this.def(
      'mine',
      lathe(
        [
          [0.4, 0, 0x1c1f27, 0],
          [0.44, 0.08, 0x2b2f3a, 0],
          [0.42, 0.18, 0x343946, 0],
          [0.33, 0.25, 0x4a5162, 0],
          [0.2, 0.27, 0x4a5162, 0],
          [0.15, 0.27, 0x4a5162, 0],
          [0.15, 0.27, 0xff3b3b, 2.2],
          [0.13, 0.36, 0xff3b3b, 2.2],
          [0.07, 0.42, 0xff3b3b, 2.2],
          [0, 0.44, 0xff3b3b, 2.2],
        ],
        18,
      ),
      solid,
      80,
      false,
      line,
    );
    const lump = (color, ry, seed, shade) => sculpt([ell(color, 0, 0, 0, 0.5, ry, 0.5, { bump: [0.05, 7, seed], shade })], { cell: 0.1, ao: 0.3 });
    this.def('stone', lump(0x9a9488, 0.45, 3, [0.7, 1.15]), solid, 40, true, line);
    this.def('orb', ball(0xff3f8e, 0.31, 0.31, 0.31, 2), hot, 200);
    this.def('boulder', lump(0x6d665c, 0.5, 8, [0.65, 1.15]), solid, 40, true, line);
    // Scrawl's crayon: one straight stretch of a waxy line, a unit box along z, tinted per stroke
    this.def('wax', merge([part(GEO.box, 0xffffff, 0, 0, 0, 1, 1, 1, 0, 0, 0, { glow: 0.55, shade: [0.85, 1.05] })], { raw: true }), solid, 720);
    // Aaron's anchor line: one straight stretch of the line (a unit box along z, tinted per stretch)
    this.def('cable', merge([part(GEO.box, 0xffffff, 0, 0, 0, 1, 1, 1, 0, 0, 0, { shade: [0.8, 1.05] })], { raw: true }), solid, 48);
    // and its anchor, point first along +z with the point at the origin, so it sits where it bit:
    // a spike, three barbs swept back from behind it, a shaft and the eye the line is tied to
    {
      const steel = 0xc9d2dc;
      const dark = 0x5d6672;
      const p = [
        part(GEO.cone4, steel, 0, 0, -0.02, 0.1, 0.16, 0.1, Math.PI / 2, 0, Math.PI / 4),
        part(GEO.box, dark, 0, 0, -0.13, 0.12, 0.12, 0.08),
        along(GEO.box, dark, [0, 0, -0.16], [0, 0, -0.4], 0.055, 0.055),
        part(GEO.torus, steel, 0, 0, -0.44, 0.13, 0.13, 0.5, 0, Math.PI / 2, 0),
      ];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        p.push(along(GEO.cone4, steel, [c * 0.05, s * 0.05, -0.12], [c * 0.19, s * 0.19, -0.3], 0.06, 0.03));
      }
      this.def('anchor', merge(p, { raw: true }), solid, 4, true, line);
    }
    // a puff of the fight cloud: a lumpy ball of paper with an ink line round it, tinted per puff
    this.def('scuff', lump(0xffffff, 0.46, 5, [0.8, 1.08]), solid, 64, true, line);
    // Snik's poison dart flies point first along -z: a sliver of bone with a glowing green tip and a
    // tuft of red fluff at the back; faceted, like the hero who spits it. Tinted per dart.
    this.def(
      'dart',
      merge(
        [
          part(GEO.cone4, 0x9dff5a, 0, 0, -0.27, 0.05, 0.16, 0.05, -Math.PI / 2, 0, Math.PI / 4, { glow: 1.6 }),
          part(GEO.box, 0xe9dfc4, 0, 0, -0.05, 0.03, 0.03, 0.32),
          part(GEO.box, 0x6f9a3a, 0, 0, -0.17, 0.04, 0.04, 0.05),
          part(GEO.ico, 0xd8453a, 0, 0, 0.14, 0.13, 0.13, 0.17),
          part(GEO.cone4, 0xf08a5a, 0, 0, 0.23, 0.1, 0.12, 0.1, Math.PI / 2, 0, 0),
        ],
        { raw: true },
      ),
      solid,
      480,
    );
    // a bolt from Tusk's crossbows flies point first along -z: a short, thick shaft of dark wood, a
    // heavy square steel head and three stiff red flights; faceted, like the hero who shoots it.
    // Tinted per bolt.
    {
      const flight = (a) => part(GEO.box, 0xc04a32, -Math.sin(a) * 0.045, Math.cos(a) * 0.045, 0.17, 0.012, 0.075, 0.15, 0, 0, a);
      this.def(
        'bolt',
        merge(
          [
            part(GEO.cone4, 0xe4eaf2, 0, 0, -0.33, 0.085, 0.17, 0.085, -Math.PI / 2, 0, Math.PI / 4, { glow: 0.5 }),
            part(GEO.box, 0x8a8f99, 0, 0, -0.225, 0.06, 0.06, 0.05),
            part(GEO.box, 0x6a4428, 0, 0, -0.02, 0.04, 0.04, 0.42),
            flight(0),
            flight((Math.PI * 2) / 3),
            flight((-Math.PI * 2) / 3),
          ],
          { raw: true },
        ),
        solid,
        320,
      );
    }
    // Kai's wave: a curl of water rolling forward (+z) on a flat foot, its back sloping up to a
    // crest that hooks over into a lip of foam hanging down in front of a hollow face; x across
    // (-1..1). It is the same all the way across, so it is sculpted narrow and stretched: the
    // triangles go on the curl and not on its length. Tinted per wave: white leaves it sea blue,
    // and a pale ice blue turns it to a wave frozen where it stood
    const wave = sculpt(
      [
        [0x1d64b4, 0.1, -0.6, 0.3],
        [0x2a86d0, 0.45, -0.35, 0.36],
        [0x49b2e8, 0.85, -0.15, 0.28],
        [0x8fdcf6, 1.2, 0.1, 0.22],
        [0xeefaff, 1.25, 0.42, 0.16, { glow: 0.45 }],
        [0xeefaff, 1.08, 0.64, 0.12, { glow: 0.45 }],
        [0xeefaff, 0.87, 0.72, 0.09, { glow: 0.45 }],
      ]
        .map(([col, y, z, r, o]) => cap(col, -0.2, y, z, 0.2, y, z, r, r, o))
        .concat(cap(0x2a86d0, -1.3, 0.62, 0.42, 1.3, 0.62, 0.42, 0.3, 0.3, { cut: true })),
      { cell: 0.125, k: 0.175, floor: 0, ao: 0.25 },
    );
    wave.computeBoundingBox();
    this.def('wave', wave.scale(1 / wave.boundingBox.max.x, 1, 1), solid, 96, true, line);
    // a crystal of ice standing up from Cold Snap's trails, base at its origin
    this.def(
      'icicle',
      merge(
        [
          part(GEO.oct, 0xc9f1ff, 0, 0.5, 0, 0.42, 1, 0.42, 0, 0, 0, { glow: 0.6, shade: [0.8, 1.15] }),
          part(GEO.oct, 0xeafcff, 0.16, 0.28, 0.05, 0.24, 0.56, 0.24, 0, 0, -0.5, { glow: 0.8 }),
          part(GEO.oct, 0xa9e4ff, -0.12, 0.22, -0.08, 0.2, 0.44, 0.2, 0.3, 0, 0.6, { glow: 0.5 }),
        ],
        { raw: true },
      ),
      solid,
      400,
    );
    // Shadow Mire's thorns: three spikes of shadow standing up out of the pool, lit at the tips,
    // base at the origin and about a metre tall. Faceted, like the shadow beasts
    this.def(
      'thorn',
      merge(
        [
          part(GEO.cone4, 0x161a28, 0, 0.5, 0, 0.2, 1, 0.2, 0, 0, 0, { shade: [0.7, 1.1] }),
          part(GEO.cone4, 0x252c40, 0.16, 0.3, 0.05, 0.14, 0.62, 0.14, 0, 0, -0.45),
          part(GEO.cone4, 0x252c40, -0.12, 0.26, -0.1, 0.12, 0.52, 0.12, 0.35, 0, 0.5),
          part(GEO.cone4, 0x8fb0ff, 0, 0.93, 0, 0.06, 0.15, 0.06, 0, 0, 0, { glow: 2.4 }),
          part(GEO.cone4, 0x8fb0ff, 0.29, 0.53, 0.05, 0.05, 0.1, 0.05, 0, 0, -0.45, { glow: 2 }),
        ],
        { raw: true },
      ),
      solid,
      220,
    );
    // Blast Lances: a steel lance point first along -z, its blasting charge in a can at the back;
    // faceted, like the hero who fires it. Tinted per lance (the charge blinks before it goes)
    {
      const steel = 0xc9d2dc;
      const dark = 0x4d5560;
      this.def(
        'lance',
        merge(
          [
            part(GEO.cone4, steel, 0, 0, -0.62, 0.1, 0.36, 0.1, -Math.PI / 2, Math.PI / 4, 0, { glow: 0.3 }),
            part(GEO.box, dark, 0, 0, -0.38, 0.07, 0.07, 0.14),
            part(GEO.box, steel, 0, 0, -0.06, 0.04, 0.04, 0.52),
            part(GEO.cyl, 0x7a5a3a, 0, 0, 0.26, 0.15, 0.24, 0.15, Math.PI / 2, 0, 0),
            part(GEO.cyl, 0xffb050, 0, 0, 0.26, 0.16, 0.05, 0.16, Math.PI / 2, 0, 0, { glow: 1.6 }),
            part(GEO.cone4, dark, 0, 0, 0.42, 0.1, 0.1, 0.1, Math.PI / 2, Math.PI / 4, 0),
          ],
          { raw: true },
        ),
        solid,
        48,
        true,
      );
    }
    // Dynamite: a red stick along z, a paper band round its middle and the fuse out of its back
    // end (+z), lit; a little over half a metre long
    this.def(
      'dynamite',
      merge(
        [
          part(GEO.cyl, 0xc8322e, 0, 0, 0, 0.13, 0.5, 0.13, Math.PI / 2, 0, 0, { shade: [0.8, 1.1] }),
          part(GEO.cyl, 0xe9dcc0, 0, 0, 0, 0.135, 0.16, 0.135, Math.PI / 2, 0, 0),
          part(GEO.box, 0x2a2a2a, 0, 0.02, 0.29, 0.02, 0.02, 0.1, -0.5, 0, 0),
          part(GEO.ico, 0xffe08a, 0, 0.06, 0.34, 0.06, 0.06, 0.06, 0, 0, 0, { glow: 3 }),
        ],
        { raw: true },
      ),
      solid,
      48,
      true,
    );
    // Coil's juggling club, along y with its middle at the origin: a knob on the end of a thin
    // handle swelling into a bottle-shaped body, white with red bands. Tinted per club (gilded,
    // with Golden Encore)
    {
      const W = 0xf6ead2;
      const R = 0xd8344a;
      this.def(
        'club',
        lathe(
          [
            [0, -0.36, R, 0],
            [0.05, -0.355, R, 0],
            [0.055, -0.33, R, 0],
            [0.025, -0.3, W, 0],
            [0.024, -0.12, W, 0],
            [0.024, -0.12, R, 0],
            [0.03, -0.08, R, 0],
            [0.03, -0.08, W, 0],
            [0.075, 0.06, W, 0],
            [0.095, 0.18, W, 0],
            [0.095, 0.18, R, 0.1],
            [0.09, 0.24, R, 0.1],
            [0.09, 0.24, W, 0],
            [0.075, 0.3, W, 0],
            [0.04, 0.34, R, 0],
            [0, 0.35, R, 0],
          ],
          12,
        ),
        solid,
        60,
        true,
        line,
      );
    }
    // Hush's wisecrack: a puffy speech bubble facing ±z, its tail down to the left, cracked
    // across with a dark split. Drawn with an ink line, like a bubble in a comic
    {
      // the crack: one jagged split from the top right down across it, on both faces
      const crack = [[0.2, 0.17], [0.07, 0.07], [0.12, -0.01], [-0.02, -0.08], [0.01, -0.17]];
      const p = [part(GEO.ico1, 0xfbf8f0, 0, 0, 0, 0.62, 0.46, 0.22, 0, 0, 0, { shade: [0.85, 1.08] }), part(GEO.cone4, 0xfbf8f0, -0.16, -0.26, 0, 0.14, 0.22, 0.1, 0, 0, 0.5)];
      for (const z of [0.112, -0.112]) for (let i = 0; i < crack.length - 1; i++) p.push(along(GEO.box, 0x1b1e26, [crack[i][0], crack[i][1], z], [crack[i + 1][0], crack[i + 1][1], z], 0.024, 0.01));
      const bubble = merge(p, { raw: true });
      this.def('bubble', bubble, solid, 60, false, line);
    }
    // a sharp letter it bursts into: a flat jagged Z with spiked ends, about a hand high, in the
    // plane facing ±z; tinted per letter (the ink it is printed in)
    this.def(
      'letter',
      merge(
        [
          part(GEO.box, 0xffffff, 0, 0.12, 0, 0.22, 0.05, 0.04),
          part(GEO.box, 0xffffff, 0, -0.12, 0, 0.22, 0.05, 0.04),
          part(GEO.box, 0xffffff, 0, 0, 0, 0.05, 0.3, 0.04, 0, 0, -0.78),
          part(GEO.cone4, 0xffffff, 0.15, 0.12, 0, 0.05, 0.1, 0.04, 0, 0, -Math.PI / 2),
          part(GEO.cone4, 0xffffff, -0.15, -0.12, 0, 0.05, 0.1, 0.04, 0, 0, Math.PI / 2),
        ],
        { raw: true },
      ),
      solid,
      400,
    );
    // Bobbin's thread (thread.js, seam.js): one straight stretch of it, a unit box along z that glows
    // enough to follow across the grass. Tinted per stretch
    this.def('thread', merge([part(GEO.box, 0xffffff, 0, 0, 0, 1, 1, 1, 0, 0, 0, { glow: 0.9, shade: [0.85, 1.05] })], { raw: true }), solid, 900);
    // her needle flies point first along -z: a long sliver of steel, its eye at the back
    this.def(
      'needle',
      merge(
        [
          part(GEO.cone4, 0xeef3f8, 0, 0, -0.42, 0.07, 0.4, 0.07, -Math.PI / 2, 0, 0, { glow: 0.8 }),
          part(GEO.box, 0xd3dbe4, 0, 0, 0.02, 0.06, 0.06, 0.5, 0, 0, 0, { glow: 0.4 }),
          part(GEO.torus, 0xd3dbe4, 0, 0, 0.36, 0.13, 0.22, 0.4, Math.PI / 2, 0, 0, { glow: 0.4 }),
        ],
        { raw: true },
      ),
      solid,
      48,
    );
    // and a dressmaker's pin, the same way round: a thin shaft with a round head, tinted per pin
    this.def('pin', merge([part(GEO.box, 0xd3dbe4, 0, 0, -0.06, 0.022, 0.022, 0.34, 0, 0, 0, { glow: 0.4 }), part(GEO.ico, 0xffffff, 0, 0, 0.14, 0.11, 0.11, 0.11, 0, 0, 0, { glow: 0.7 })], { raw: true }), solid, 320);
    // a note of music (Earworm), upright and facing z: a round head leaning on its stem, and a flag
    // off the top of it. Tinted per note
    this.def(
      'note',
      merge(
        [
          part(GEO.ico1, 0xffffff, -0.075, -0.17, 0, 0.27, 0.2, 0.2, 0, 0, 0.45, { glow: 0.9 }),
          part(GEO.box, 0xffffff, 0.035, 0.05, 0, 0.04, 0.44, 0.04, 0, 0, 0, { glow: 0.9 }),
          part(GEO.box, 0xffffff, 0.115, 0.215, 0, 0.19, 0.07, 0.04, 0, 0, -0.5, { glow: 0.9 }),
          part(GEO.box, 0xffffff, 0.1, 0.1, 0, 0.15, 0.055, 0.04, 0, 0, -0.5, { glow: 0.9 }),
        ],
        { raw: true },
      ),
      solid,
      360,
    );
    // one of Ruckus's cymbals, a metre across and lying flat: hammered brass, a raised bell in the
    // middle and a leather strap through it
    this.def(
      'cymbal',
      merge(
        [
          part(GEO.cyl12, 0xe2b23e, 0, 0, 0, 1, 0.035, 1, 0, 0, 0, { glow: 0.45, shade: [0.9, 1.15] }),
          part(GEO.cyl12, 0xf3cf6a, 0, 0.03, 0, 0.62, 0.03, 0.62, 0, 0, 0, { glow: 0.5 }),
          part(GEO.cyl12, 0xffe08a, 0, 0.06, 0, 0.3, 0.06, 0.3, 0, 0, 0, { glow: 0.6 }),
          part(GEO.box, 0x5a3a22, 0, 0.11, 0, 0.07, 0.06, 0.16),
        ],
        { raw: true },
      ),
      solid,
      56,
    );
    // Coil's trampoline, a metre across at its rim and its feet on the origin: a mat striped red
    // and cream on a steel rim, standing on six short legs. Scaled to its size on the ground
    {
      const p = [];
      const n = 12;
      const MAT = 0.3;
      for (let i = 0; i < n; i++) {
        const wedge = new THREE.CylinderGeometry(0.94, 0.94, 0.03, 2, 1, false, (i / n) * Math.PI * 2, (Math.PI * 2) / n);
        p.push(part(wedge, i % 2 ? 0xf6ead2 : 0xd8344a, 0, MAT, 0, 1, 1, 1, 0, 0, 0, { shade: [0.9, 1.05] }));
      }
      p.push(part(new THREE.TorusGeometry(0.97, 0.05, 5, 24), 0xc9d2dc, 0, MAT, 0, 1, 1, 1, Math.PI / 2, 0, 0, { top: 0xeef2f6 }));
      p.push(part(GEO.cyl12, 0x2a2c48, 0, MAT - 0.005, 0, 0.32, 0.035, 0.32));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        p.push(part(GEO.box, 0x8e99ad, Math.cos(a) * 0.93, MAT / 2, Math.sin(a) * 0.93, 0.05, MAT, 0.05));
      }
      this.def('trampoline', merge(p, { raw: true }), solid, 2, true, line);
    }
    // Coil's fire hoop: a ring a metre across in the x-y plane (its axle along z), taped in red and
    // white bands, with flames licking off its rim; it rolls about its axle. Tinted per hoop
    {
      const p = [];
      const bands = 8;
      for (let i = 0; i < bands; i++) p.push(part(new THREE.TorusGeometry(1, 0.06, 5, 4, (Math.PI * 2) / bands), i % 2 ? 0xf6ead2 : 0xd8344a, 0, 0, 0, 1, 1, 1, 0, 0, (i / bands) * Math.PI * 2));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const k = i % 2 ? 0.75 : 1;
        p.push(part(GEO.cone4, i % 2 ? 0xffd04a : 0xff7a1f, Math.cos(a) * (1.06 + 0.1 * k), Math.sin(a) * (1.06 + 0.1 * k), 0, 0.11, 0.26 * k, 0.11, 0, 0, a - Math.PI / 2, { glow: 2 }));
      }
      this.def('hoop', merge(p, { raw: true }), solid, 24, true, line);
    }
    // rings are additive (bright lines); filled discs blend normally, because additive fills wash
    // out to white on sunlit ground
    this.def('zdisc', ringed(0), decal('zdisc', false, 0.62), 300);
    this.def('zring', ringed(0.86), decal('zring', true, 1), 120);
    this.def('zthick', ringed(0.6), decal('zthick', true, 1), 80);
    this.def('zsoft', ringed(0), decal('zsoft', false, 0.42), 96);
    // a strip from z 0 to 1, cut into short segments so it follows the ground along its length
    const lane = () => new THREE.PlaneGeometry(2, 1, 2, 28).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    this.def('zfill', lane(), decal('zfill', false, 0.7), 64);
    this.def('zlane', lane(), decal('zlane', true, 1), 64);
    this.def('zice', lane(), decal('zice', false, 0.8), 48);
    this.def('dome', dome, decal('dome', true, 1, true), 12);
    this.def('slash', new THREE.RingGeometry(0.55, 1, 24, 1, -1.2, 2.4).rotateX(-Math.PI / 2), decal('slash', true, 1.3, true), 48);
    this.def('beam', beam, decal('beam', true, 1, true), 64);
  }

  /** `line`: an ink material, for solid things; `hull` is the geometry the line is drawn from if not `geo`. */
  def(kind, geo, mat, cap, shadow = false, line = null, hull = null) {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.castShadow = shadow;
    mesh.receiveShadow = !!(mat.isMeshLambertMaterial || mat.isMeshToonMaterial);
    if (mat.transparent) mesh.renderOrder = 5;
    mesh.setColorAt(0, _c.set(0xffffff));
    if (line) outline(mesh, line, hull);
    this.scene.add(mesh);
    this.kinds[kind] = { mesh, cap, n: 0 };
  }

  begin() {
    for (const k in this.kinds) this.kinds[k].n = 0;
  }

  add(kind, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, color = 0xffffff) {
    const k = this.kinds[kind];
    if (k.n >= k.cap) return;
    _e.set(rx, ry, rz, 'YXZ');
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
    k.mesh.setMatrixAt(k.n, _m);
    if (typeof color === 'number') _c.set(color);
    else _c.setRGB(color.r, color.g, color.b);
    k.mesh.setColorAt(k.n, _c);
    k.n++;
  }

  end() {
    for (const key in this.kinds) {
      const k = this.kinds[key];
      k.mesh.count = k.n;
      if (k.n) {
        k.mesh.instanceMatrix.needsUpdate = true;
        k.mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}

// ------------------------------------------------------------------ shadow soldiers

/**
 * The turn that points a shadow soldier's sword arm along `arm` (from the shoulder, in the body's
 * frame: facing -z, right +x) with its sword along `blade` (squared up to the arm).
 */
function armTurn(arm, blade) {
  const y = new THREE.Vector3(...arm).normalize().negate();
  const z = new THREE.Vector3(...blade).negate();
  z.addScaledVector(y, -z.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
}
// Where the sword arm hangs from (under the right pauldron), and its turn at the three moments of
// a cut: cocked up over the shoulder with the sword laid back (0), arm thrust ahead with the sword
// sweeping across in front (0.5), and swept down past the left hip (1). It turns the short way
// between them.
const SHADE_SHOULDER = new THREE.Vector3(0.37, 1.43, 0.02);
const SHADE_CUT = [armTurn([0.7, 0.62, 0.12], [-0.35, 0.6, 0.75]), armTurn([-0.05, 0.05, -1], [-1, -0.3, 0]), armTurn([-0.6, -0.45, -0.65], [-0.4, -0.6, 0.6])];
// where on the sword a critical cut glints, from the shoulder in the arm's frame
const SHADE_GLINT = new THREE.Vector3(0, -0.66, -0.82);
const SHADE_VIOLET = new THREE.Color(0xb48aff);
const _sq = new THREE.Quaternion();
const _sb = new THREE.Quaternion();
const _se = new THREE.Euler();
const _sv = new THREE.Vector3();
const _sg = new THREE.Vector3();
const _sc = new THREE.Color();

/**
 * Draw a shadow soldier (Arise, Shadow Soldiers) through `batch`: standing at (x, y, z) facing
 * `yaw`, `rise` of the way up out of the ground (0..1), leaning `lean` radians into its cut, its
 * sword `swing` of the way through it (SHADE_CUT), at `scale`. `flash` (0..1, falling) lights the
 * blade up with a glint on it: the cut was a critical hit.
 */
export function drawShade(batch, x, y, z, yaw, rise, lean, swing, flash = 0, scale = 1) {
  const sy = scale * Math.max(0.05, rise);
  const by = y - (1 - rise) * 0.6 * scale;
  batch.add('shade', x, by, z, scale, sy, scale, lean, yaw, 0);
  _sb.setFromEuler(_se.set(lean, yaw, 0, 'YXZ'));
  _sv.set(SHADE_SHOULDER.x * scale, SHADE_SHOULDER.y * sy, SHADE_SHOULDER.z * scale).applyQuaternion(_sb);
  _sv.x += x;
  _sv.y += by;
  _sv.z += z;
  const u = clamp(swing, 0, 1) * 2;
  const i = Math.min(1, Math.floor(u));
  _sq.slerpQuaternions(SHADE_CUT[i], SHADE_CUT[i + 1], u - i).premultiply(_sb);
  _se.setFromQuaternion(_sq, 'YXZ');
  batch.add('shadearm', _sv.x, _sv.y, _sv.z, scale, scale, scale, _se.x, _se.y, _se.z);
  if (flash <= 0) return;
  // the edge goes white-hot and cools back through violet to nothing
  _sc.copy(SHADE_VIOLET).lerp(_sg.set(1, 1, 1), flash * flash).multiplyScalar(Math.min(1, flash * 1.6));
  batch.add('shadeedge', _sv.x, _sv.y, _sv.z, scale, scale, scale, _se.x, _se.y, _se.z, _sc);
  _sg.copy(SHADE_GLINT).multiplyScalar(scale).applyQuaternion(_sq).add(_sv);
  const gs = scale * 0.8 * Math.sqrt(flash);
  batch.add('glint', _sg.x, _sg.y, _sg.z, gs, gs, gs, 0, yaw + (1 - flash) * 1.4, (1 - flash) * 0.9, _sc.setRGB(flash, flash, flash));
}

const MAXP = 2600;
const MAXD = 420;
const MAXB = 700; // lightning segments on screen at once

// these three draw straight to the screen, so they take the Halo World bend themselves
const SPARK_VERT = /* glsl */ `
attribute vec3 color;
attribute float aSize;
uniform float uPx;
varying vec3 vCol;
${RING_GLSL}
void main() {
  vCol = color;
  vec4 mv = viewMatrix * vec4(ringBend((modelMatrix * vec4(position, 1.0)).xyz), 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPx / max(-mv.z, 0.2), 0.0, 220.0);
}
`;
const SPARK_FRAG = /* glsl */ `
varying vec3 vCol;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, r);
  gl_FragColor = vec4(vCol * (a * a * 1.4 + smoothstep(0.35, 0.0, r) * 1.6), 1.0);
}
`;
const DUST_VERT = /* glsl */ `
attribute vec2 aData;   // size in metres, opacity
uniform float uPx;
varying float vA;
${RING_GLSL}
void main() {
  vA = aData.y;
  vec4 mv = viewMatrix * vec4(ringBend((modelMatrix * vec4(position, 1.0)).xyz), 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aData.x * uPx / max(-mv.z, 0.2), 0.0, 400.0);
}
`;
const DUST_FRAG = /* glsl */ `
uniform vec3 uDust;
varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.25, r) * vA;
  gl_FragColor = vec4(uDust * (0.8 + 0.3 * (0.5 - gl_PointCoord.y)), a);
}
`;
const BOLT_VERT = /* glsl */ `
attribute vec3 color;
attribute vec2 aUv;
varying vec3 vCol;
varying vec2 vU;
${RING_GLSL}
void main() {
  vCol = color;
  vU = aUv;
  gl_Position = projectionMatrix * viewMatrix * vec4(ringBend((modelMatrix * vec4(position, 1.0)).xyz), 1.0);
}
`;
const BOLT_FRAG = /* glsl */ `
varying vec3 vCol;
varying vec2 vU;
void main() {
  float d = abs(vU.x * 2.0 - 1.0);
  float core = smoothstep(0.3, 0.0, d);
  float halo = (1.0 - d) * (1.0 - d);
  gl_FragColor = vec4(vCol * (halo * 0.7 + core * 3.2) + vec3(core * 2.0), 1.0);
}
`;

export class FX {
  constructor(scene, overlayCanvas) {
    this.scene = scene;
    this.batch = new Batch(scene);

    // --- sparks: one additive Points cloud, CPU simulated
    this.pPos = new Float32Array(MAXP * 3);
    this.pCol = new Float32Array(MAXP * 3);
    this.pVel = new Float32Array(MAXP * 3);
    this.pLife = new Float32Array(MAXP);
    this.pMax = new Float32Array(MAXP);
    this.pBase = new Float32Array(MAXP * 3);
    this.pGrav = new Float32Array(MAXP);
    this.pSize = new Float32Array(MAXP);
    this.pSize0 = new Float32Array(MAXP);
    this.pNext = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({ uniforms: { uPx: SHARED.uPx, uRing: SHARED.uRing }, vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    scene.add(this.points);
    for (let i = 0; i < MAXP; i++) this.pPos[i * 3 + 1] = -9999;

    // --- dust: soft puffs that grow and thin out, blended (not added) so they read on bright ground
    this.dPos = new Float32Array(MAXD * 3);
    this.dVel = new Float32Array(MAXD * 3);
    this.dData = new Float32Array(MAXD * 2);
    this.dLife = new Float32Array(MAXD);
    this.dMax = new Float32Array(MAXD);
    this.dSize = new Float32Array(MAXD);
    this.dNext = 0;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(this.dPos, 3));
    dg.setAttribute('aData', new THREE.BufferAttribute(this.dData, 2));
    this.dustU = { uPx: SHARED.uPx, uRing: SHARED.uRing, uDust: { value: new THREE.Color(0.6, 0.55, 0.45) } };
    this.dustPts = new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: this.dustU, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false }));
    this.dustPts.frustumCulled = false;
    this.dustPts.renderOrder = 7;
    scene.add(this.dustPts);
    for (let i = 0; i < MAXD; i++) this.dPos[i * 3 + 1] = -9999;

    // --- lightning: camera-facing ribbons rebuilt each frame from live bolts
    this.bolts = [];
    this.boltPos = new Float32Array(MAXB * 12);
    this.boltCol = new Float32Array(MAXB * 12);
    const uv = new Float32Array(MAXB * 8);
    const idx = new Uint16Array(MAXB * 6);
    for (let i = 0; i < MAXB; i++) {
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.boltPos, 3));
    lg.setAttribute('color', new THREE.BufferAttribute(this.boltCol, 3));
    lg.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    lg.setIndex(new THREE.BufferAttribute(idx, 1));
    this.boltMesh = new THREE.Mesh(lg, new THREE.ShaderMaterial({ uniforms: { uRing: SHARED.uRing }, vertexShader: BOLT_VERT, fragmentShader: BOLT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.boltMesh.frustumCulled = false;
    this.boltMesh.renderOrder = 9;
    scene.add(this.boltMesh);

    this.rings = [];
    this.slashes = [];
    this.numbers = [];
    this.canvas = overlayCanvas;
    this.ctx = overlayCanvas.getContext('2d');
    this.showNumbers = true;
    this._v = new THREE.Vector3();
  }

  /** Dust takes the colour of the stage's soil, dimmed to its light. */
  setLook(look) {
    const k = clamp((look.hemi.intensity * 0.6 + look.sun.intensity * 0.35) / 3.2, 0.3, 1);
    this.dustU.uDust.value.set(look.terrain.dirt).lerp(_c.set(look.fog.color), 0.3).multiplyScalar(1.6 * k);
  }

  burst(x, y, z, color, n = 10, speed = 5, life = 0.5, grav = 9, up = 2, size = 0.3) {
    _c.set(color);
    for (let i = 0; i < n; i++) {
      const k = this.pNext;
      this.pNext = (this.pNext + 1) % MAXP;
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - b * b);
      const s = speed * (0.35 + Math.random() * 0.65);
      this.pPos[k * 3] = x;
      this.pPos[k * 3 + 1] = y;
      this.pPos[k * 3 + 2] = z;
      this.pVel[k * 3] = Math.cos(a) * r * s;
      this.pVel[k * 3 + 1] = b * s + up;
      this.pVel[k * 3 + 2] = Math.sin(a) * r * s;
      this.pBase[k * 3] = _c.r;
      this.pBase[k * 3 + 1] = _c.g;
      this.pBase[k * 3 + 2] = _c.b;
      this.pLife[k] = this.pMax[k] = life * (0.6 + Math.random() * 0.6);
      this.pGrav[k] = grav;
      this.pSize0[k] = size * (0.6 + Math.random() * 0.8);
    }
  }

  /** One drifting particle: trails, embers. */
  puff(x, y, z, color, vx = 0, vy = 0.5, vz = 0, life = 0.4, grav = 0, size = 0.34) {
    const k = this.pNext;
    this.pNext = (this.pNext + 1) % MAXP;
    _c.set(color);
    this.pPos[k * 3] = x;
    this.pPos[k * 3 + 1] = y;
    this.pPos[k * 3 + 2] = z;
    this.pVel[k * 3] = vx;
    this.pVel[k * 3 + 1] = vy;
    this.pVel[k * 3 + 2] = vz;
    this.pBase[k * 3] = _c.r;
    this.pBase[k * 3 + 1] = _c.g;
    this.pBase[k * 3 + 2] = _c.b;
    this.pLife[k] = this.pMax[k] = life;
    this.pGrav[k] = grav;
    this.pSize0[k] = size;
  }

  /** Kicked-up dust: footfalls, landings, slides, wall scrapes. */
  dust(x, y, z, n = 5, spread = 1.2, up = 0.9, size = 0.55, life = 0.55) {
    for (let i = 0; i < n; i++) {
      const k = this.dNext;
      this.dNext = (this.dNext + 1) % MAXD;
      const a = Math.random() * Math.PI * 2;
      const s = spread * (0.3 + Math.random() * 0.7);
      this.dPos[k * 3] = x + Math.cos(a) * 0.15;
      this.dPos[k * 3 + 1] = y + Math.random() * 0.15;
      this.dPos[k * 3 + 2] = z + Math.sin(a) * 0.15;
      this.dVel[k * 3] = Math.cos(a) * s;
      this.dVel[k * 3 + 1] = up * (0.3 + Math.random() * 0.7);
      this.dVel[k * 3 + 2] = Math.sin(a) * s;
      this.dLife[k] = this.dMax[k] = life * (0.7 + Math.random() * 0.6);
      this.dSize[k] = size * (0.7 + Math.random() * 0.6);
    }
  }

  bolt(x0, y0, z0, x1, y1, z1, jag = 0.7, color = 0x9fd0ff, width = 0.34) {
    const pts = [x0, y0, z0];
    const n = Math.max(3, Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 1.5));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const j = i === n ? 0 : jag;
      pts.push(x0 + (x1 - x0) * t + (Math.random() - 0.5) * j * 2, y0 + (y1 - y0) * t + (Math.random() - 0.5) * j, z0 + (z1 - z0) * t + (Math.random() - 0.5) * j * 2);
    }
    _c.set(color);
    this.bolts.push({ pts, life: 0.16, max: 0.16, r: _c.r, g: _c.g, b: _c.b, width });
  }

  ring(x, y, z, r0, r1, life, color, kind = 'zring') {
    this.rings.push({ x, y, z, r0, r1, life, max: life, color, kind });
  }

  /** `tilt` leans the crescent over about the way it faces: two with opposite tilts make a cross. */
  slash(x, y, z, yaw, r, color = 0xffffff, tilt = 0) {
    this.slashes.push({ x, y, z, yaw, r, life: 0.18, max: 0.18, color, tilt });
  }

  number(x, y, z, value, crit = 0, color = null) {
    if (!this.showNumbers) return;
    if (this.numbers.length > 90) this.numbers.shift();
    this.numbers.push({
      x: x + (Math.random() - 0.5) * 0.6,
      y,
      z: z + (Math.random() - 0.5) * 0.6,
      text: typeof value === 'number' ? String(Math.max(1, Math.round(value))) : value,
      crit,
      life: 0.75,
      max: 0.75,
      color,
      drift: (Math.random() - 0.5) * 26,
    });
  }

  update(dt, camera) {
    // sparks
    const pos = this.pPos;
    const col = this.pCol;
    for (let k = 0; k < MAXP; k++) {
      if (this.pLife[k] <= 0) continue;
      const l = (this.pLife[k] -= dt);
      const i = k * 3;
      if (l <= 0) {
        pos[i + 1] = -9999;
        col[i] = col[i + 1] = col[i + 2] = 0;
        this.pSize[k] = 0;
        continue;
      }
      this.pVel[i + 1] -= this.pGrav[k] * dt;
      pos[i] += this.pVel[i] * dt;
      pos[i + 1] += this.pVel[i + 1] * dt;
      pos[i + 2] += this.pVel[i + 2] * dt;
      const f = l / this.pMax[k];
      col[i] = this.pBase[i] * f;
      col[i + 1] = this.pBase[i + 1] * f;
      col[i + 2] = this.pBase[i + 2] * f;
      this.pSize[k] = this.pSize0[k] * (0.45 + 0.55 * f);
    }
    const pa = this.points.geometry.attributes;
    pa.position.needsUpdate = true;
    pa.color.needsUpdate = true;
    pa.aSize.needsUpdate = true;

    // dust
    const dp = this.dPos;
    for (let k = 0; k < MAXD; k++) {
      if (this.dLife[k] <= 0) continue;
      const l = (this.dLife[k] -= dt);
      const i = k * 3;
      if (l <= 0) {
        dp[i + 1] = -9999;
        this.dData[k * 2 + 1] = 0;
        continue;
      }
      const drag = Math.exp(-3.2 * dt);
      this.dVel[i] *= drag;
      this.dVel[i + 1] *= drag;
      this.dVel[i + 2] *= drag;
      dp[i] += this.dVel[i] * dt;
      dp[i + 1] += this.dVel[i + 1] * dt;
      dp[i + 2] += this.dVel[i + 2] * dt;
      const f = l / this.dMax[k];
      this.dData[k * 2] = this.dSize[k] * (1.9 - f);
      this.dData[k * 2 + 1] = 0.4 * f * Math.min(1, (1 - f) * 8);
    }
    this.dustPts.geometry.attributes.position.needsUpdate = true;
    this.dustPts.geometry.attributes.aData.needsUpdate = true;

    // lightning ribbons, turned to face the camera
    let seg = 0;
    const bp = this.boltPos;
    const bc = this.boltCol;
    const cam = camera.position;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      const f = b.life / b.max;
      const k = f * (0.7 + 0.3 * Math.sin(b.life * 190));
      const hw = b.width * 0.5 * (0.5 + 0.5 * f);
      const p = b.pts;
      for (let j = 0; j + 5 < p.length && seg < MAXB; j += 3, seg++) {
        _a.set(p[j], p[j + 1], p[j + 2]);
        _b.set(p[j + 3], p[j + 4], p[j + 5]);
        _side.subVectors(_b, _a).cross(_p.subVectors(cam, _a)).normalize().multiplyScalar(hw);
        const o = seg * 12;
        bp[o] = _a.x - _side.x;
        bp[o + 1] = _a.y - _side.y;
        bp[o + 2] = _a.z - _side.z;
        bp[o + 3] = _a.x + _side.x;
        bp[o + 4] = _a.y + _side.y;
        bp[o + 5] = _a.z + _side.z;
        bp[o + 6] = _b.x - _side.x;
        bp[o + 7] = _b.y - _side.y;
        bp[o + 8] = _b.z - _side.z;
        bp[o + 9] = _b.x + _side.x;
        bp[o + 10] = _b.y + _side.y;
        bp[o + 11] = _b.z + _side.z;
        for (let v = 0; v < 4; v++) {
          bc[o + v * 3] = b.r * k;
          bc[o + v * 3 + 1] = b.g * k;
          bc[o + v * 3 + 2] = b.b * k;
        }
      }
    }
    const bg = this.boltMesh.geometry;
    bg.setDrawRange(0, seg * 6);
    bg.attributes.position.needsUpdate = true;
    bg.attributes.color.needsUpdate = true;

    // rings and slashes go through the batch (caller has already called batch.begin())
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.max;
      const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - t) * (1 - t));
      _c.set(r.color).multiplyScalar(1 - t);
      this.batch.add(r.kind, r.x, r.y, r.z, rad, 1, rad, 0, 0, 0, _c);
    }
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.slashes.splice(i, 1);
        continue;
      }
      const t = 1 - s.life / s.max;
      _c.set(s.color).multiplyScalar((1 - t) * (1 - t) * 1.2 + 0.1);
      const rad = s.r * (0.7 + 0.3 * t);
      // a tilted slash keeps its heading and is drawn leaning; a level one sweeps round as it fades
      if (s.tilt) this.batch.add('slash', s.x, s.y, s.z, rad, 1, rad, s.tilt, s.yaw + Math.PI / 2, 0, _c);
      else this.batch.add('slash', s.x, s.y, s.z, rad, 1, rad, 0, s.yaw + Math.PI / 2 + (t - 0.5) * 1.3, 0, _c);
    }

    this.drawNumbers(dt, camera);
  }

  drawNumbers(dt, camera) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!this.numbers.length) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const v = this._v;
    const scale = h / 900;
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i];
      n.life -= dt;
      if (n.life <= 0) {
        this.numbers.splice(i, 1);
        continue;
      }
      n.y += dt * 1.5;
      bendPoint(v.set(n.x, n.y, n.z)).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const age = 1 - n.life / n.max;
      const sx = (v.x * 0.5 + 0.5) * w + n.drift * age * scale;
      const sy = (-v.y * 0.5 + 0.5) * h;
      // pop in large, settle, then shrink away
      const pop = age < 0.12 ? 0.7 + (age / 0.12) * 0.65 : 1.35 - Math.min(1, (age - 0.12) / 0.12) * 0.35;
      const words = typeof n.text === 'string' && n.text.length > 4;
      const base = words ? 15 : n.crit ? 23 + Math.min(3, n.crit) * 5 : 17;
      const size = base * scale * pop * clamp(n.life / 0.14, 0.5, 1);
      ctx.font = `800 ${size}px "Bahnschrift", "DIN Alternate", system-ui, "Segoe UI", sans-serif`;
      ctx.globalAlpha = clamp(n.life / 0.25, 0, 1);
      ctx.lineWidth = Math.max(2, size * 0.24);
      ctx.strokeStyle = 'rgba(10,12,18,0.92)';
      ctx.strokeText(n.text, sx, sy);
      ctx.fillStyle = n.color || (n.crit > 1 ? '#ff6a3c' : n.crit ? '#ffd84a' : '#ffffff');
      ctx.fillText(n.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
}
