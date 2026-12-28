// Everything that turns World data into three.js objects: terrain, structures, trees, ground
// cover, sky and lights. Collision lives in world.js; nothing here changes where you can stand.

import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { mulberry32, clamp, lerp, smooth, makeNoise, TAU } from './util.js';
import { MOVE as M, GAME } from './config.js';
import { GEO, part, merge, tris, lathe, sculpt, ell, cap, rbox, tube } from './geo.js';
import { SHARED, lit, glow, ink, outline, hooks, GLOW_ATTR, makeCeilTexture, setAtmosphere } from './gfx.js';
import { lookFor } from './look.js';
import { Sky } from './sky.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _n = { x: 0, y: 1, z: 0 };

export const MAX_KICK = 9;
export const KICK_REACH = 11; // metres from a ramp's centre within which the terrain shader looks for it

// ------------------------------------------------------------------ shader pieces

// The patchwork of ground tones. Shared by the terrain and the grass so blades grow out of the
// colour they stand on.
const GROUND_TONE = /* glsl */ `
uniform vec3 uGround[4];
vec4 groundNoise(vec2 p) {
  return vec4(
    texture2D(uNoise, p * 0.0041).r,
    texture2D(uNoise, p * 0.0173 + 0.37).g,
    texture2D(uNoise, p * 0.071 + 0.11).g,
    texture2D(uNoise, p * 0.31).b);
}
vec3 groundTone(float y, vec4 n) {
  vec3 g = mix(uGround[0], uGround[1], smoothstep(0.36, 0.64, n.y));
  g = mix(g, uGround[3], smoothstep(0.5, 0.8, n.x) * 0.8);
  g = mix(g, uGround[2], smoothstep(0.56, 0.82, n.z * 0.65 + n.y * 0.35) * 0.65);
  g = mix(g, uGround[2], smoothstep(9.0, 24.0, y) * 0.3);
  return g * (0.84 + 0.32 * n.w);
}
`;

const HASH = /* glsl */ `
float hash11(float p) { return fract(sin(p * 127.1) * 43758.5453); }
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

const TERRAIN = {
  vertexPars: 'attribute vec4 aMask;\nvarying vec4 vMask;\nvarying vec3 vNrmW;\n',
  vertex: 'vMask = aMask;\nvNrmW = normal;\n',
  fragmentPars: /* glsl */ `
varying vec4 vMask; // packed earth, ambient occlusion, crater wall, near a launch ramp
varying vec3 vNrmW;
uniform vec3 uDirt;
uniform vec3 uRock;
uniform vec3 uRockDark;
uniform vec3 uStrataA;
uniform vec3 uStrataB;
uniform vec3 uMark;
uniform vec2 uRockRange;
uniform vec4 uCrack;
uniform float uRipple;
uniform vec4 uKick[${MAX_KICK}];
uniform vec2 uKickDim[${MAX_KICK}];
${GROUND_TONE}
`,
  albedo: /* glsl */ `
{
  vec2 p = vWPos.xz;
  #ifdef LITE
    float n0 = texture2D(uNoise, p * 0.0173 + 0.37).g;
    vec4 gn = vec4(texture2D(uNoise, p * 0.0041).r, n0, n0, 0.5);
  #else
    vec4 gn = groundNoise(p);
  #endif
  float slope = 1.0 - normalize(vNrmW).y;
  float dist = length(vEye);
  vec3 g = groundTone(vWPos.y, gn);

  // packed earth around structures, along the trails and under the spawn
  float dirtM = smoothstep(0.4, 0.62, vMask.x + (gn.z - 0.5) * 0.5);
  g = mix(g, uDirt * (0.78 + 0.44 * gn.w), dirtM * 0.92);

  // rock wherever it is too steep to hold soil, and all the way up the crater wall
  float rockM = smoothstep(uRockRange.x, uRockRange.y, slope + (gn.z - 0.5) * 0.16);
  rockM = max(rockM, smoothstep(0.2, 0.75, vMask.z + (gn.z - 0.5) * 0.3));
  #ifdef LITE
    // bands by height alone
    vec3 rock = mix(mix(uStrataB, uStrataA, 0.5 + 0.5 * sin(vWPos.y * 0.9 + gn.y * 4.0)), uRock, 0.6);
  #else
    float b1 = texture2D(uNoise, vec2(0.13 + gn.x * 0.06, vWPos.y * 0.019 + gn.y * 0.06)).r;
    float b2 = texture2D(uNoise, vec2(0.71 + gn.y * 0.05, vWPos.y * 0.077)).g;
    vec3 rock = mix(uStrataB, uStrataA, smoothstep(0.34, 0.66, b1));
    rock = mix(rock, uRock, 0.35 + 0.5 * smoothstep(0.3, 0.7, b2));
    vec2 cu = vec2(vWPos.x + vWPos.z, vWPos.y * 1.4) * 0.043;
    float cell = texture2D(uNoise, cu).a;
    rock *= 0.7 + 0.3 * smoothstep(0.0, 0.22, cell);
    rock = mix(rock, uRockDark, smoothstep(0.55, 0.85, texture2D(uNoise, cu * 0.31 + 0.5).g) * 0.55);
    rock *= 0.84 + 0.32 * gn.w;
  #endif
  vec3 alb = mix(g, rock, rockM);

  #ifndef LITE
    // wind ripples in loose sand
    float rp = sin(dot(p, vec2(0.83, 0.56)) * 5.5 + gn.z * 9.0 + gn.y * 14.0);
    alb *= 1.0 + rp * 0.07 * uRipple * (1.0 - rockM) * (1.0 - dirtM) * (1.0 - smoothstep(25.0, 70.0, dist));
  #endif

  // glowing cracks (only stages that have them pay for the lookup)
  if (uCrack.a > 0.001) {
    float cz = texture2D(uNoise, p * 0.0125 + 0.21).a;
    float crackArea = smoothstep(0.5, 0.64, gn.x + (gn.y - 0.5) * 0.35) * (1.0 - dirtM) * (1.0 - rockM);
    float crust = (1.0 - smoothstep(0.0, 0.16, cz)) * crackArea;
    float core = (1.0 - smoothstep(0.0, 0.045, cz)) * crackArea;
    alb *= 1.0 - 0.6 * crust;
    totalEmissiveRadiance += uCrack.rgb * uCrack.a * (core + crust * crust * 0.12) * (0.72 + 0.28 * sin(uTime * 1.3 + gn.y * 22.0));
  }

  // launch ramps: a packed surface with chevrons running up it. The mesh marks the ground around
  // each ramp, so the rest of the map never walks the list.
  if (vMask.w > 0.0) {
    float surfM = 0.0;
    float markM = 0.0;
    for (int i = 0; i < ${MAX_KICK}; i++) {
      vec4 k = uKick[i];
      vec2 d = p - k.xy;
      if (dot(d, d) < ${KICK_REACH * KICK_REACH}.0) {
        vec2 dim = uKickDim[i];
        float u = d.x * k.z + d.y * k.w + dim.x * 0.5;
        float v = -d.x * k.w + d.y * k.z;
        float hw = dim.y * 0.5;
        if (u > 0.0 && u < dim.x && abs(v) < hw) {
          float inside = smoothstep(0.0, 0.9, hw - abs(v)) * smoothstep(0.0, 1.2, u) * smoothstep(0.0, 0.5, dim.x - u);
          float ch = fract((u - abs(v) * 0.6) / 2.6 - uTime * 0.4);
          float chev = smoothstep(0.0, 0.07, ch) * smoothstep(0.4, 0.3, ch) * smoothstep(hw - 0.5, hw - 1.3, abs(v));
          float rail = smoothstep(1.0, 0.75, hw - abs(v)) * smoothstep(0.35, 0.6, hw - abs(v));
          float lip = smoothstep(0.55, 0.3, dim.x - u);
          surfM = max(surfM, inside);
          markM = max(markM, max(chev * 0.85, max(rail * 0.6, lip)) * inside);
        }
      }
    }
    alb = mix(alb, uDirt * (0.62 + 0.3 * gn.w), surfM * 0.85);
    alb = mix(alb, uMark, markM * 0.6);
    totalEmissiveRadiance += uMark * markM * 0.3;
  }

  // where a run begins
  float rs = length(p);
  if (rs < 3.6) {
    float ring = smoothstep(0.07, 0.01, abs(rs - 3.4)) + smoothstep(0.05, 0.01, abs(rs - 3.0)) * 0.7 * step(0.5, fract(atan(p.y, p.x) * 3.8197));
    alb = mix(alb, uMark, clamp(ring, 0.0, 1.0) * 0.3);
  }

  // Halo World: a band of light across the ring where the lap starts and ends, and a fainter line
  // every eighth of the way round, so the far side overhead shows how far there is to go
  if (uRing.y > 0.0) {
    float e8 = uRing.z * 0.125;
    float ex = vWPos.x - e8 * floor(vWPos.x / e8 + 0.5);
    float st = 1.0 - step(e8 * 0.5, abs(vWPos.x - uRing.z * floor(vWPos.x / uRing.z + 0.5)));
    float hw = mix(0.7, 2.4, st);
    float across = smoothstep(uRing.w + 2.0, uRing.w - 1.0, abs(p.y));
    float band = smoothstep(hw, hw * 0.45, abs(ex)) * across;
    float core = smoothstep(hw * 0.35, 0.0, abs(ex)) * across * st;
    alb = mix(alb, uMark * mix(0.9, 0.6, st), band * mix(0.55, 0.75, st));
    // a painted line underfoot, a line of light from far off (and from all the way overhead)
    float far = smoothstep(30.0, 260.0, dist);
    totalEmissiveRadiance += uMark * (band * mix(0.5, 1.2, st) + core * 2.6) * mix(0.06, 1.0, far) * (0.85 + 0.15 * sin(uTime * 2.0 - abs(p.y) * 0.08));
  }

  diffuseColor.rgb = alb;
}
`,
  light: 'gAO *= vMask.y;\n',
};

const STONE = {
  vertexPars: 'attribute float aBox;\nvarying vec3 vBoxN;\nvarying vec3 vBoxP;\nvarying vec3 vBoxS;\nvarying float vBoxR;\n',
  vertex: /* glsl */ `
vBoxS = vec3(instanceMatrix[0][0], instanceMatrix[1][1], instanceMatrix[2][2]);
vBoxP = position * vBoxS;
vBoxN = normal;
vBoxR = aBox;
`,
  fragmentPars: /* glsl */ `
varying vec3 vBoxN;
varying vec3 vBoxP;
varying vec3 vBoxS;
varying float vBoxR;
uniform vec3 uStone;
uniform vec3 uStoneDark;
uniform vec3 uTrim;
uniform vec4 uCover;
uniform vec4 uSeam;
${HASH}
`,
  albedo: /* glsl */ `
float bAbove = vWPos.y - groundH(vWPos.xz);
{
  vec3 n = vBoxN;
  vec3 hs = vBoxS * 0.5;
  float topF = step(0.5, n.y);
  float sideF = 1.0 - abs(n.y);
  float detail = 1.0 - smoothstep(45.0, 110.0, length(vEye));
  float u = abs(n.x) > 0.5 ? vWPos.z : vWPos.x;
  vec2 fc = abs(n.y) > 0.5 ? vWPos.xz : vec2(u, vWPos.y);
  float n1 = texture2D(uNoise, fc * 0.037 + vBoxR).r;
  float n2 = texture2D(uNoise, fc * 0.19 + vBoxR * 3.1).g;
  float n3 = texture2D(uNoise, fc * 0.83).b;

  // masonry courses on the walls
  float rowH = 0.56;
  float row = floor(vWPos.y / rowH);
  float fy = fract(vWPos.y / rowH);
  float bu = u / 1.15 + mod(row, 2.0) * 0.5 + hash11(row) * 0.3;
  float fu = fract(bu);
  float brick = hash21(vec2(floor(bu), row) + floor(vBoxR * 64.0));
  float jd = min(min(fu, 1.0 - fu) * 1.15, min(fy, 1.0 - fy) * rowH);
  float joint = (1.0 - smoothstep(0.008, 0.04, jd)) * sideF * detail;
  // flagstones on top
  float cellT = texture2D(uNoise, vWPos.xz * 0.085 + vBoxR).a;
  float jointT = (1.0 - smoothstep(0.02, 0.1, cellT)) * topF * detail;

  vec3 c = mix(uStone, uStoneDark, smoothstep(0.62, 0.95, brick) * 0.55 * sideF);
  c *= 0.8 + 0.4 * mix(brick, n1, 0.4 + 0.6 * topF);
  c = mix(c, uStoneDark, smoothstep(0.55, 0.8, n1) * 0.35);
  c *= 0.9 + 0.2 * n3;
  // grime toward the ground
  float low = 1.0 - smoothstep(0.0, 2.4, bAbove + (n2 - 0.5) * 1.4);
  c *= 1.0 - 0.3 * low * sideF;
  // cap course
  float dTop = hs.y - vBoxP.y;
  float cap = step(dTop, 0.3) * sideF;
  c = mix(c, uTrim * (0.85 + 0.3 * n2), cap * 0.55);
  float capLine = (1.0 - smoothstep(0.0, 0.035, abs(dTop - 0.3))) * sideF * detail;
  // cover (moss, sand, soot): lies on top, spills over the edge, creeps up from the ground
  float coverTop = smoothstep(0.3, 0.6, n1 * 0.6 + n2 * 0.4 + 0.12) * topF;
  float spill = (1.0 - smoothstep(0.0, 0.5, dTop + (n2 - 0.5) * 0.6)) * sideF;
  float creep = (1.0 - smoothstep(0.1, 1.1, bAbove + (n2 - 0.5) * 1.0)) * sideF;
  float cover = clamp(max(coverTop, max(spill, creep * 0.8)) * uCover.a, 0.0, 1.0);
  c = mix(c, uCover.rgb * (0.8 + 0.4 * n3), cover);
  float j = max(joint, jointT) * (1.0 - cover * 0.8);
  c *= 1.0 - 0.36 * j - 0.3 * capLine;
  // worn edges catch the light
  vec3 dd = hs - abs(vBoxP) + abs(n) * 100.0;
  float e = min(dd.x, min(dd.y, dd.z));
  float wear = (1.0 - smoothstep(0.0, 0.09, e + (n3 - 0.5) * 0.05)) * detail;
  c = mix(c, uTrim, wear * 0.42);
  diffuseColor.rgb *= c;
  // seams that still glow
  float seamM = smoothstep(0.6, 0.78, n1) * smoothstep(0.35, 0.6, n2) * (0.65 + 0.35 * sin(uTime * 1.7 + vBoxR * 40.0 + row));
  totalEmissiveRadiance += uSeam.rgb * uSeam.a * j * seamM;
}
`,
  light: 'gAO *= mix(0.62, 1.0, smoothstep(0.0, 1.7, bAbove)) * mix(1.0, 0.65, step(vBoxN.y, -0.5));\n',
};

const ROCK = {
  vertexPars: 'attribute float aBox;\nvarying vec3 vRockN;\nvarying float vRockR;\n',
  vertex: 'vRockN = normalize(mat3(instanceMatrix) * normal);\nvRockR = aBox;\n',
  fragmentPars: /* glsl */ `
varying vec3 vRockN;
varying float vRockR;
uniform vec3 uRock;
uniform vec3 uRockDark;
uniform vec3 uStrataA;
uniform vec3 uStrataB;
uniform vec4 uCover;
`,
  albedo: /* glsl */ `
float rAbove = vWPos.y - groundH(vWPos.xz);
{
  float rn1 = texture2D(uNoise, vec2(vWPos.x + vWPos.z, vWPos.y) * 0.11 + vRockR).g;
  float rn2 = texture2D(uNoise, vec2(vWPos.x - vWPos.z, vWPos.y * 1.3) * 0.37).b;
  float rb = texture2D(uNoise, vec2(0.3 + vRockR, vWPos.y * 0.09 + rn1 * 0.08)).r;
  vec3 rc = mix(uStrataB, uStrataA, smoothstep(0.35, 0.65, rb));
  rc = mix(rc, uRock, 0.5);
  rc = mix(rc, uRockDark, smoothstep(0.6, 0.9, rn1) * 0.4);
  rc *= 0.78 + 0.44 * rn2;
  float cov = smoothstep(0.5, 0.85, normalize(vRockN).y + (rn1 - 0.5) * 0.5);
  cov = max(cov, 1.0 - smoothstep(0.0, 0.7, rAbove + (rn1 - 0.5) * 0.8));
  rc = mix(rc, uCover.rgb * (0.8 + 0.4 * rn2), cov * uCover.a * 0.9);
  diffuseColor.rgb *= rc;
}
`,
  light: 'gAO *= mix(0.5, 1.0, smoothstep(0.0, 1.2, rAbove));\n',
};

// Trunks bend from the root, canopies ride on top of them and flutter.
const SWAY_PARS = /* glsl */ `
float treeSway(vec2 o) {
  float ph = uTime * 1.1 + o.x * 0.13 + o.y * 0.17;
  return (sin(ph) + 0.5 * sin(ph * 2.3 + 1.7)) * 0.07 * uWind.z;
}
`;
const TRUNK = {
  vertexPars: SWAY_PARS,
  vertex: /* glsl */ `
{
  float sw = treeSway(instanceMatrix[3].xz) * position.y * position.y;
  transformed += toLocal(vec3(uWind.x, 0.0, uWind.y) * sw);
}
`,
  light: 'gAO *= mix(0.55, 1.0, smoothstep(0.0, 1.4, vWPos.y - groundH(vWPos.xz)));\n',
};
const CANOPY = {
  vertexPars: SWAY_PARS,
  vertex: /* glsl */ `
{
  vec2 o = instanceMatrix[3].xz;
  float sw = treeSway(o) * (1.0 + position.y * 0.6);
  float fl = sin(uTime * 3.1 + position.x * 5.0 + position.z * 6.0 + o.x) * 0.035 * uWind.z;
  transformed += toLocal(vec3(uWind.x * sw + fl, fl * 0.5, uWind.y * sw - fl));
}
`,
  albedo: /* glsl */ `
{
  // leaves between the camera and the hero thin out instead of blocking the view
  float cd = length(vEye);
  if (cd < 5.0 && ign(gl_FragCoord.xy) > (cd - 1.2) / 3.8) discard;
}
`,
};

const SCATTER = {
  uniforms: { uScatterFade: { value: new THREE.Vector2(70, 95) } },
  vertexPars: 'attribute vec3 aInstCol;\nattribute float aTint;\nattribute float aSway;\nuniform vec2 uScatterFade;\n',
  vertex: /* glsl */ `
{
  vColor.rgb = mix(vColor.rgb, vColor.rgb * aInstCol, aTint);
  vec3 o = instanceMatrix[3].xyz;
  // far from the camera the piece shrinks into the ground; so does one about to poke the lens
  float cd = length(ringBend(o + vec3(0.0, 0.3, 0.0)) - cameraPosition);
  transformed *= (1.0 - smoothstep(uScatterFade.x, uScatterFade.y, cd)) * smoothstep(uNear.x, uNear.y, cd);
  float ph = uTime * 2.0 + o.x * 0.7 + o.z * 0.9;
  vec3 w = vec3(uWind.x, 0.0, uWind.y) * (sin(ph) * 0.07 + sin(ph * 0.37) * 0.06) * uWind.z;
  vec2 pd = o.xz - uPlayer.xz;
  if (uRing.y > 0.0) pd.x -= uRing.z * floor(pd.x / uRing.z + 0.5); // a lap on, the hero still brushes past
  float pl = length(pd);
  w.xz += pd / max(pl, 0.05) * (1.0 - smoothstep(0.3, 1.2, pl)) * step(abs(o.y - uPlayer.y), 1.6) * 0.4;
  transformed += toLocal(w) * aSway;
}
`,
  light: 'gAO *= mix(0.6, 1.0, smoothstep(0.0, 0.35, vWPos.y - groundH(vWPos.xz)));\n',
};

const GRASS = {
  vertexPars: /* glsl */ `
attribute vec4 aOff;   // tile x, tile z, yaw, size
attribute vec4 aRnd;   // colour pick, brightness, phase, thinning threshold
uniform vec3 uGrassMap;    // tile size, fade start, fade end
uniform vec2 uGrassCenter;
uniform sampler2D uMaskTex;
uniform vec3 uTip[3];
uniform float uClump;
varying vec3 vGCol;
varying float vGTip;
varying vec3 vGNrm;
${GROUND_TONE}
`,
  vertex: /* glsl */ `
{
  float T = uGrassMap.x;
  // each tuft repeats every T metres; draw the copy nearest the camera's focus
  vec2 w = aOff.xy + floor((uGrassCenter - aOff.xy) / T + 0.5) * T;
  // on a ring the patterns are read where the ground's own are: the same lap as the terrain mesh
  vec2 pw = w;
  if (uRing.y > 0.0) pw.x -= uRing.z * floor(pw.x / uRing.z);
  vec2 muv = ceilUV(w);
  vec4 mk = texture2D(uMaskTex, muv);
  float fade = 1.0 - smoothstep(uGrassMap.y, uGrassMap.z, length(w - cameraPosition.xz));
  float cl = texture2D(uNoise, pw * 0.021 + 0.63).g;
  float dens = mk.g * smoothstep(uClump - 0.14, uClump + 0.1, cl);
  float onStrip = uRing.y > 0.0 ? step(abs(w.y), uRing.w - 6.0) : step(length(w), ${(GAME.PLAY_RADIUS - 6).toFixed(1)});
  float keep = step(aRnd.w, dens) * fade * onStrip;
  float gy = groundAt(w);
  vec2 tn = vec2(textureSize(uSunCeil, 0));
  float e = 1.0 / (uCeilUV.x * tn.x);
  float hx = texture2D(uSunCeil, muv + vec2(1.0 / tn.x, 0.0)).g - texture2D(uSunCeil, muv - vec2(1.0 / tn.x, 0.0)).g;
  float hz = texture2D(uSunCeil, muv + vec2(0.0, 1.0 / tn.y)).g - texture2D(uSunCeil, muv - vec2(0.0, 1.0 / tn.y)).g;
  vGNrm = normalize(vec3(-hx, 2.0 * e, -hz));

  float cs = cos(aOff.z);
  float sn = sin(aOff.z);
  float size = aOff.w * keep * smoothstep(uNear.x, uNear.y, length(vec3(w.x, gy + 0.3, w.y) - cameraPosition));
  vec3 lp = vec3(position.x * cs - position.z * sn, position.y, position.x * sn + position.z * cs) * size;
  float tip = position.y;
  float gust = texture2D(uNoise, w * 0.012 - uWind.xy * uTime * 0.03).r;
  float ph = uTime * 2.3 + dot(w, uWind.xy) * 0.4 + aRnd.z * 6.28;
  vec2 bend = uWind.xy * (sin(ph) * 0.07 + (gust - 0.38) * 0.34) * uWind.z;
  vec2 pd = w - uPlayer.xz;
  float pl = length(pd);
  bend += pd / max(pl, 0.05) * (1.0 - smoothstep(0.35, 1.4, pl)) * step(abs(gy - uPlayer.y), 1.6) * 0.6;
  lp.xz += bend * tip * tip * size;
  lp.y -= dot(bend, bend) * tip * tip * size * 0.5;
  transformed = vec3(w.x + lp.x, gy + lp.y - 0.03, w.y + lp.z);

  vec4 gn = groundNoise(pw);
  vec3 gt = groundTone(gy, gn);
  vec3 tipC = aRnd.x < 0.34 ? uTip[0] : (aRnd.x < 0.67 ? uTip[1] : uTip[2]);
  vGCol = mix(gt * 0.9, mix(gt, tipC, 0.62) * (0.92 + 0.2 * aRnd.y), tip);
  vGTip = tip;
}
`,
  vertexEnd: 'vNormal = normalize((viewMatrix * vec4(vGNrm, 0.0)).xyz);\n',
  fragmentPars: 'varying vec3 vGCol;\nvarying float vGTip;\n',
  albedo: 'diffuseColor.rgb = vGCol;\n',
  normal: 'normal = normalize(vNormal);\n',
  light: 'gAO *= mix(0.62, 1.0, vGTip);\ngSun *= mix(0.7, 1.0, vGTip);\n',
};

const PAD_RING = {
  vertexPars: 'attribute float aRing;\nvarying float vFade;\n',
  vertex: /* glsl */ `
{
  float rt = fract(uTime * 0.55 + aRing + instanceMatrix[3].x * 0.13);
  transformed.y += rt * 2.7;
  transformed.xz *= 1.0 - rt * 0.5;
  vFade = (1.0 - rt) * smoothstep(0.0, 0.14, rt);
}
`,
  fragmentPars: 'varying float vFade;\n',
  post: 'outgoingLight *= vFade;\n',
};

const MOTE_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uWind;
uniform vec3 uBox;
uniform vec4 uMote;   // size, rise, drift, viewport scale
varying float vA;
void main() {
  vec3 p = aSeed.xyz * uBox;
  float t = uTime;
  p.xz += uWind.xy * uMote.z * t + vec2(sin(t * 0.43 + aSeed.w * 40.0), cos(t * 0.37 + aSeed.w * 27.0)) * 1.4;
  p.y += uMote.y * t + sin(t * 0.61 + aSeed.w * 51.0) * 0.7;
  // the cloud of motes follows the camera; each one wraps inside it
  vec3 rel = mod(p - cameraPosition + uBox * 0.5, uBox) - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(cameraPosition + rel, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  vec3 edge = 1.0 - smoothstep(vec3(0.34), vec3(0.5), abs(rel) / uBox);
  vA = edge.x * edge.y * edge.z * smoothstep(1.0, 4.0, d) * (0.55 + 0.45 * sin(t * (1.0 + aSeed.w * 2.0) + aSeed.w * 90.0));
  gl_PointSize = max(1.0, uMote.x * (0.6 + aSeed.w) * uMote.w / max(d, 0.5));
}
`;
const MOTE_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, r);
  gl_FragColor = vec4(uColor * a * a * vA, 1.0);
}
`;

// ------------------------------------------------------------------ prop geometry

const shadeHex = (hex, k) => _c.set(hex).multiplyScalar(k).getHex();

/** A leaf blade: a folded strip arcing out along +x and drooping. */
function frond(colorA, colorB, length, droop, width, segs = 4) {
  const pos = [];
  const cols = [];
  const a = new THREE.Color(colorA);
  const b = new THREE.Color(colorB);
  const tc = new THREE.Color();
  const pt = (t) => [length * t * (1 - 0.12 * t), 0.42 * t - (0.42 + droop) * t * t, 0];
  const hw = (t) => (t >= 0.999 ? 0 : width * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.7));
  const push = (v, t) => {
    pos.push(v[0], v[1], v[2]);
    tc.copy(a).lerp(b, t);
    cols.push(tc.r, tc.g, tc.b);
  };
  for (let s = 0; s < segs; s++) {
    const t1 = s / segs;
    const t2 = (s + 1) / segs;
    const p1 = pt(t1);
    const p2 = pt(t2);
    const w1 = hw(t1);
    const w2 = hw(t2);
    for (const side of [1, -1]) {
      const e1 = [p1[0], p1[1] - w1 * 0.45, side * w1];
      const e2 = [p2[0], p2[1] - w2 * 0.45, side * w2];
      push(p1, t1);
      push(e1, t1);
      push(p2, t2);
      push(e1, t1);
      push(e2, t2);
      push(p2, t2);
    }
  }
  return tris(pos, cols);
}

function placed(g, x, y, z, rx, ry, rz, s = 1) {
  _e.set(rx, ry, rz);
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(s, s, s));
  g.applyMatrix4(_m);
  return g;
}

/**
 * Tree models. A trunk is one unit tall (it is stretched to the collision box) with its width in
 * metres; a canopy is about one unit in radius, sitting on the trunk top at its origin.
 * `inked` says whether the canopy is a closed form that can carry an ink line (fronds cannot).
 */
export function treeModels(tr, rnd) {
  const dark = shadeHex(tr.trunk, 0.7);
  const light = shadeHex(tr.trunk, 1.25);
  const out = [];
  // Trunks are sculpted three units tall and then squashed to one, so the grid is fine across
  // the trunk and coarse along it: the same stretch they get when they are placed.
  const TALL = 3;
  const trunkGeo = (parts, cell) => {
    const g = sculpt(parts, { cell, floor: 0, k: 0.1, detailLevel: 0 });
    g.scale(1, 1 / TALL, 1);
    return g;
  };
  const roots = (v, n = 3) => Array.from({ length: n }, (_, i) => cap(dark, 0, 0.35, 0, Math.cos(i * (TAU / n) + v) * 0.6, 0, Math.sin(i * (TAU / n) + v) * 0.6, 0.2, 0.09));
  for (let v = 0; v < 3; v++) {
    let trunk;
    let canopy;
    let lean = 0;
    let inked = false;
    if (tr.kind === 'palm') {
      lean = 0.22 + v * 0.1;
      const pts = [];
      const rad = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        pts.push([lean * t * t, t * TALL * 1.02, 0]);
        rad.push(lerp(0.25, 0.15, t));
      }
      const tp = [...tube(tr.trunk, pts, rad, { top: light, shade: [0.8, 1.05] }), ell(dark, 0, 0.05, 0, 0.4, 0.3, 0.4)];
      // the rings old fronds leave behind
      for (let i = 1; i < 8; i++) {
        const t = i / 8;
        tp.push(rbox(dark, lean * t * t, t * TALL, 0, 0.4, 0.05, 0.4, { paint: true, pad: 0.02 }));
      }
      trunk = trunkGeo(tp, 0.1);
      const cp = [];
      const n = 8 + v;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd.range(-0.2, 0.2);
        const lf = tr.leaves[i % tr.leaves.length];
        cp.push(placed(frond(shadeHex(lf, 0.62), lf, rnd.range(0.95, 1.15), rnd.range(0.45, 0.8), 0.17), 0, 0.02, 0, 0, a, rnd.range(0.05, 0.3)));
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.4;
        const lf = tr.leaves[(i + 1) % tr.leaves.length];
        cp.push(placed(frond(shadeHex(lf, 0.75), shadeHex(lf, 1.15), rnd.range(0.55, 0.72), 0.15, 0.13), 0, 0.05, 0, 0, a, rnd.range(0.55, 0.85)));
      }
      cp.push(ell(shadeHex(tr.trunk, 0.8), 0, -0.02, 0, 0.1, 0.09, 0.1, { detail: true }));
      for (let i = 0; i < 3; i++) cp.push(ell(0x4a3524, Math.cos(i * 2.1) * 0.09, -0.08, Math.sin(i * 2.1) * 0.09, 0.065, 0.07, 0.065, { detail: true }));
      canopy = sculpt(cp, { detailLevel: 1 });
    } else if (tr.kind === 'ember') {
      const tp = [...tube(tr.trunk, [[0, 0, 0], [0.07, TALL * 0.35, -0.04], [-0.05, TALL * 0.7, 0.05], [0, TALL * 1.03, 0]], [0.33, 0.26, 0.22, 0.19], { top: dark, shade: [0.8, 1.1] }), ...roots(v, 4)];
      // embers still alive in the bark
      for (let i = 0; i < 5; i++) {
        const a = rnd() * TAU;
        const y = rnd.range(0.12, 0.85);
        const r = lerp(0.3, 0.2, y);
        tp.push(ell(tr.leaves[i % tr.leaves.length], Math.cos(a) * r, y * TALL, Math.sin(a) * r, 0.05, 0.16, 0.05, { glow: tr.glow * 1.4, detail: true }));
      }
      trunk = trunkGeo(tp, 0.13);
      const branches = [];
      const leaves = [];
      const nb = 4 + (v % 2);
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * TAU + rnd.range(-0.3, 0.3);
        const tilt = rnd.range(0.55, 0.95);
        const len = rnd.range(0.75, 1.1);
        const dx = Math.cos(a) * Math.sin(tilt);
        const dy = Math.cos(tilt);
        const dz = Math.sin(a) * Math.sin(tilt);
        // start a little inside the trunk top so there is no gap; each bough sags, then lifts
        const ex = dx * len;
        const ey = dy * len - 0.12;
        const ez = dz * len;
        branches.push(...tube(tr.trunk, [[0, -0.2, 0], [ex * 0.5, ey * 0.5 - 0.16, ez * 0.5], [ex, ey, ez]], [0.1, 0.075, 0.05], { top: dark }));
        for (let k = 0; k < 2; k++) {
          const a2 = a + rnd.range(-0.9, 0.9);
          const t2 = rnd.range(0.2, 0.7);
          const l2 = rnd.range(0.3, 0.5);
          const fx = Math.cos(a2) * Math.sin(t2);
          const fy = Math.cos(t2);
          const fz = Math.sin(a2) * Math.sin(t2);
          branches.push(cap(dark, ex, ey, ez, ex + fx * l2, ey + fy * l2, ez + fz * l2, 0.05, 0.035));
          for (let j = 0; j < 5; j++) {
            const lf = tr.leaves[Math.floor(rnd() * tr.leaves.length)];
            const s = rnd.range(0.09, 0.17);
            leaves.push(
              part(GEO.oct, lf, ex + fx * l2 + rnd.range(-0.2, 0.2), ey + fy * l2 + rnd.range(-0.12, 0.2), ez + fz * l2 + rnd.range(-0.2, 0.2), s, s * 1.5, s * 0.5, rnd() * 3, rnd() * 3, rnd() * 3, {
                glow: tr.glow * rnd.range(0.7, 1.5),
              }),
            );
          }
        }
      }
      canopy = sculpt([...branches, ...leaves], { cell: 0.06, k: 0.05 });
    } else {
      inked = true;
      trunk = trunkGeo(
        [
          ...tube(tr.trunk, [[0, 0, 0], [0.05, TALL * 0.4, 0.03], [-0.03, TALL * 0.75, -0.02], [0, TALL * 1.03, 0]], [0.36, 0.27, 0.23, 0.2], { top: light, shade: [0.62, 1.05] }),
          ...roots(v),
          ell(dark, 0.21, TALL * (0.42 + v * 0.06), 0.14, 0.09, 0.26, 0.09, { paint: true, pad: 0.03 }),
        ],
        0.13,
      );
      // a crown of rounded clumps, the way a tree is drawn rather than the way one grows
      const L = tr.leaves;
      const cp = [];
      const blob = (color, x, y, z, r, sy, seed) => cp.push(ell(color, x, y, z, r, r * sy, r, { top: shadeHex(color, 1.32), shade: [0.6, 1.1], bump: [0.075, 5.5, seed], kc: 0.07 }));
      blob(L[0], 0, 0.3, 0, 0.78, 0.76, 1 + v);
      const lobes = 4 + (v % 2);
      for (let i = 0; i < lobes; i++) {
        const a = (i / lobes) * TAU + v;
        const d = rnd.range(0.5, 0.62);
        blob(L[(i + 1) % L.length], Math.cos(a) * d, rnd.range(-0.05, 0.2), Math.sin(a) * d, rnd.range(0.42, 0.52), 0.82, 10 + i + v * 7);
      }
      blob(L[3 % L.length], rnd.range(-0.15, 0.15), 0.74, rnd.range(-0.15, 0.15), 0.46, 0.8, 30 + v);
      // boughs reaching down to the trunk
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + v;
        cp.push(cap(tr.trunk, 0, -0.55, 0, Math.cos(a) * 0.36, -0.02, Math.sin(a) * 0.36, 0.09, 0.06, { kc: 0.04 }));
      }
      canopy = sculpt(cp, { cell: 0.18, k: 0.12, ao: 0.6, aoReach: 2.2 });
    }
    out.push({ trunk, canopy, lean, inked });
  }
  return out;
}

/**
 * A boulder inside a unit cube. It is stretched to a collision box, so its faces must stay flush
 * with the cube's: a rounded block with two corners struck off, lumpy, never poking outside.
 */
export function rockModel() {
  const g = sculpt(
    [
      rbox(0xffffff, 0, 0, 0, 0.5, 0.5, 0.5, { round: 0.22, bump: [0.035, 8.5, 3] }),
      rbox(0xffffff, 0.58, 0.56, 0.36, 0.3, 0.3, 0.4, { rot: [0.5, 0.6, 0.3], cut: true, k: 0.05 }),
      rbox(0xffffff, -0.5, 0.6, -0.5, 0.3, 0.26, 0.34, { rot: [-0.4, 0.3, -0.5], cut: true, k: 0.05 }),
    ],
    { cell: 0.085, ao: 0 },
  );
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, clamp(pos.getX(i), -0.5, 0.5), clamp(pos.getY(i), -0.5, 0.5), clamp(pos.getZ(i), -0.5, 0.5));
  g.deleteAttribute('color');
  return g;
}

/**
 * A bounce pad: a stepped disc turned on a lathe, with a lit ring and a glowing dome at its heart.
 * It is wide and flat, which the sculpting grid is poor at, so its profile is drawn directly.
 */
export function padModel() {
  const teal = 0x35e0c8;
  // radius, height, colour, glow; a repeated point makes a hard change of colour
  const prof = [
    [1.78, -0.05, 0x1e222c, 0],
    [1.78, 0.09, 0x2a2e3a, 0],
    [1.72, 0.15, 0x333848, 0],
    [1.54, 0.17, 0x3a4152, 0],
    [1.5, 0.21, 0x454c60, 0],
    [1.3, 0.22, 0x454c60, 0],
    [1.3, 0.22, teal, 1.1],
    [1.0, 0.22, teal, 1.1],
    [1.0, 0.22, 0x10202a, 0],
    [0.94, 0.19, 0x10202a, 0],
    [0.5, 0.2, 0x16303c, 0],
    [0.5, 0.2, 0xffffff, 2.2],
    [0.44, 0.31, 0xffffff, 2.2],
    [0.27, 0.42, 0xffffff, 2.2],
    [0, 0.46, 0xffffff, 2.2],
  ];
  const g = lathe(prof, 32);
  // four studs around the rim
  const studs = [0, 1, 2, 3].map((i) => ell(0x5a6278, Math.cos(i * 1.5708 + 0.785) * 1.62, 0.2, Math.sin(i * 1.5708 + 0.785) * 1.62, 0.2, 0.17, 0.2, { detail: true, shade: [0.75, 1.2] }));
  return sculpt([g, ...studs], { detailLevel: 1 });
}

/**
 * A low rounded lump half sunk in the ground: a squashed, slightly uneven dome with smooth
 * normals. Fifty triangles, because pebbles are scattered by the thousand.
 */
function dome(rx, ry, rz, seed, around = 10, rings = 3) {
  const pos = [];
  const nrm = [];
  const colr = [];
  const idx = [];
  const put = (ux, uy, uz, k) => {
    pos.push(ux * rx * k, uy * ry, uz * rz * k);
    const l = Math.hypot(ux / rx, uy / ry, uz / rz);
    nrm.push(ux / rx / l, uy / ry / l, uz / rz / l);
    const c = 0.66 + 0.44 * Math.max(0, uy);
    colr.push(c, c, c);
  };
  for (let j = 0; j < rings; j++) {
    const el = -0.3 + (j / rings) * (Math.PI / 2 + 0.3);
    for (let i = 0; i < around; i++) {
      const a = (i / around) * TAU + j * 0.3;
      put(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a), 1 + 0.15 * Math.sin(i * 2.4 + seed) * Math.cos(j * 1.7 + seed * 0.7));
    }
  }
  put(0, 1, 0, 1);
  const top = rings * around;
  for (let i = 0; i < around; i++) {
    const n = (i + 1) % around;
    for (let j = 0; j < rings - 1; j++) {
      const l0 = j * around + i;
      const l1 = j * around + n;
      idx.push(l0, l0 + around, l1, l1, l0 + around, l1 + around);
    }
    idx.push(top, (rings - 1) * around + n, (rings - 1) * around + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colr), 3));
  g.setIndex(idx);
  return g;
}

/** Mark a hand-built geometry for the ground-cover shader: how much instance colour it takes, how much it bends. */
function cover(g, tint, sway) {
  const n = g.attributes.position.count;
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1));
  const sw = new Float32Array(n);
  for (let k = 0; k < n; k++) sw[k] = sway * Math.max(0, g.attributes.position.getY(k));
  g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  return g;
}

/**
 * Small ground cover models, one unit tall (or wide), built so colours can be swapped per instance.
 * There are thousands of each on a map, so every one is a few dozen triangles: shapes are cut by
 * hand or dropped in as ready-made balls, not meshed from the grid.
 */
export function scatterModel(kind) {
  const lump = { detail: true, tint: 1 };
  switch (kind) {
    case 'flower': {
      // five petals around a button, on a stalk with a leaf
      const pos = [];
      const cols = [];
      const tri = (a, b, c, ka, kb, kc) => {
        pos.push(...a, ...b, ...c);
        for (const k of [ka, kb, kc]) cols.push(k, k, k);
      };
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        const dir = (r, off, y) => [Math.cos(a + off) * r, 0.86 + y, Math.sin(a + off) * r];
        const base = dir(0.03, 0, 0);
        const tip = dir(0.27, 0, 0.07);
        tri(base, dir(0.17, 0.42, 0.03), tip, 0.72, 1, 1);
        tri(base, tip, dir(0.17, -0.42, 0.03), 0.72, 1, 1);
      }
      const leafG = tris([0, 0.28, 0, 0.26, 0.42, 0.06, 0.12, 0.3, -0.07, 0, 0.28, 0, 0.12, 0.3, 0.09, 0.26, 0.42, 0.06], Array(18).fill(0).map((_, i) => [0.07, 0.3, 0.06][i % 3]));
      return sculpt(
        [
          cover(part(GEO.box, 0x3f8a36, 0, 0.42, 0, 0.045, 0.84, 0.045, 0, 0.6, 0, { raw: true }), 0, 1),
          cover(leafG, 0, 1),
          cover(tris(pos, cols), 1, 1),
          ell(0xffd23a, 0, 0.885, 0, 0.085, 0.05, 0.085, { detail: true, sway: 1 }),
        ],
        { detailLevel: 0 },
      );
    }
    case 'fern': {
      const parts = [];
      for (let i = 0; i < 7; i++) {
        const g = frond(0x2c6e30, 0xffffff, 1, 0.55, 0.13, 3);
        placed(g, 0, 0.02, 0, 0, (i / 7) * TAU + (i % 2) * 0.2, 0.75 - (i % 3) * 0.12);
        parts.push(cover(g, 1, 0.6));
      }
      return merge(parts, { raw: true });
    }
    case 'pebble':
      return cover(dome(0.5, 0.3, 0.4, 4), 1, 0);
    case 'shrub':
      // a low mound of leaf clumps
      return sculpt(
        [
          ell(0xffffff, 0, 0.26, 0, 0.42, 0.3, 0.42, { ...lump, sway: 0.25, shade: [0.6, 1.15], level: 1 }),
          ell(0xffffff, 0.3, 0.2, 0.12, 0.25, 0.2, 0.25, { ...lump, sway: 0.3, shade: [0.62, 1.1] }),
          ell(0xffffff, -0.26, 0.22, 0.2, 0.26, 0.22, 0.24, { ...lump, sway: 0.3, shade: [0.62, 1.1] }),
          ell(0xffffff, -0.05, 0.24, -0.3, 0.27, 0.22, 0.25, { ...lump, sway: 0.3, shade: [0.62, 1.1] }),
          ell(0xffffff, 0.08, 0.5, 0.02, 0.22, 0.17, 0.22, { ...lump, sway: 0.5, shade: [0.9, 1.25] }),
        ],
        { detailLevel: 0 },
      );
    case 'ember': {
      const g = cover(dome(0.5, 0.36, 0.42, 9), 1, 0);
      g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1.6), 1));
      return g;
    }
    case 'shard':
      return merge([
        part(GEO.oct, 0xffffff, 0, 0.42, 0, 0.3, 1.0, 0.26, 0.12, 0.4, 0.1, { tint: 1, shade: [0.6, 1.3] }),
        part(GEO.oct, 0xffffff, 0.2, 0.25, 0.08, 0.22, 0.62, 0.2, -0.3, 1.2, 0.35, { tint: 1, shade: [0.6, 1.2] }),
        part(GEO.oct, 0xffffff, -0.16, 0.2, -0.12, 0.18, 0.5, 0.18, 0.35, 2.2, -0.3, { tint: 1, shade: [0.6, 1.2] }),
      ]);
    default:
      return cover(dome(0.5, 0.3, 0.5, 1), 1, 0);
  }
}

// plants want soil and gentle ground; stones turn up anywhere
export const SCATTER_RULES = {
  flower: { plant: true, minNy: 0.86, sink: 0.02, tilt: 0, squash: [0.85, 1.2] },
  fern: { plant: true, minNy: 0.8, sink: 0.03, tilt: 0.2, squash: [0.8, 1.15] },
  shrub: { plant: true, minNy: 0.8, sink: 0.03, tilt: 0.15, squash: [0.8, 1.2] },
  pebble: { plant: false, minNy: 0.55, sink: 0.05, tilt: 1, squash: [0.6, 1.3] },
  ember: { plant: false, minNy: 0.6, sink: 0.04, tilt: 1, squash: [0.6, 1.3] },
  shard: { plant: false, minNy: 0.6, sink: 0.06, tilt: 0.5, squash: [0.7, 1.4] },
};

function grassTuft() {
  const pos = [];
  const idx = [];
  const blades = 5;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * TAU + b * 0.37;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const off = 0.06 + (b % 2) * 0.07;
    const w = 0.055 + (b % 3) * 0.012;
    const lean = 0.22 + (b % 3) * 0.09;
    const h = 0.7 + ((b * 7) % 5) * 0.075;
    // blade faces sideways to its lean direction
    const v = (along, side, y) => pos.push(ca * (off + along) - sa * side, y, sa * (off + along) + ca * side);
    const o = pos.length / 3;
    v(0, -w, 0);
    v(0, w, 0);
    v(lean * 0.3, -w * 0.75, h * 0.5);
    v(lean * 0.3, w * 0.75, h * 0.5);
    v(lean, 0, h);
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  return { pos, idx };
}

// ------------------------------------------------------------------ the builder

export class SceneBuilder {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.look = null;
    /** Ground cover density, 0..1. Set from the quality setting before build(). */
    this.detail = 1;
    this.sky = new Sky();
    scene.add(this.sky.mesh);
    this.focus = new THREE.Vector2();
    this.makeMaterials();
  }

  makeMaterials() {
    const C = () => ({ value: new THREE.Color() });
    const tu = (this.tu = {
      uGround: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()] },
      uDirt: C(),
      uRock: C(),
      uRockDark: C(),
      uStrataA: C(),
      uStrataB: C(),
      uMark: C(),
      uRockRange: { value: new THREE.Vector2(0.2, 0.4) },
      uCrack: { value: new THREE.Vector4() },
      uRipple: { value: 0 },
      uKick: { value: Array.from({ length: MAX_KICK }, () => new THREE.Vector4(1e5, 1e5, 1, 0)) },
      uKickDim: { value: Array.from({ length: MAX_KICK }, () => new THREE.Vector2(1, 1)) },
    });
    const su = (this.su = {
      uStone: C(),
      uStoneDark: C(),
      uTrim: C(),
      uCover: { value: new THREE.Vector4() },
      uSeam: { value: new THREE.Vector4() },
      uRock: tu.uRock,
      uRockDark: tu.uRockDark,
      uStrataA: tu.uStrataA,
      uStrataB: tu.uStrataB,
    });
    const gu = (this.gu = {
      uGround: tu.uGround,
      uGrassMap: { value: new THREE.Vector3(80, 30, 40) },
      uGrassCenter: { value: this.focus },
      uMaskTex: { value: null },
      uTip: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
      uClump: { value: 0.5 },
    });
    this.mu = {
      uTime: SHARED.uTime,
      uWind: SHARED.uWind,
      uBox: { value: new THREE.Vector3(70, 26, 70) },
      uMote: { value: new THREE.Vector4(0.06, 0.1, 0.5, 600) },
      uColor: { value: new THREE.Color() },
    };
    this.mats = {
      terrain: lit({ key: 'terrain', toon: false, vertexColors: false, uniforms: tu, ...TERRAIN }),
      stone: lit({ key: 'stone', toon: false, vertexColors: false, uniforms: su, ...STONE }),
      rock: lit({ key: 'rock', vertexColors: false, uniforms: su, ...ROCK }),
      trunk: lit({ key: 'trunk', ...hooks(GLOW_ATTR, TRUNK) }),
      canopy: lit({ key: 'canopy', side: THREE.DoubleSide, ...hooks(GLOW_ATTR, CANOPY) }),
      scatter: lit({ key: 'scatter', side: THREE.DoubleSide, ...hooks(GLOW_ATTR, SCATTER) }),
      grass: lit({ key: 'grass', toon: false, vertexColors: false, side: THREE.DoubleSide, uniforms: gu, ...GRASS }),
      pad: lit({ key: 'pad', ...GLOW_ATTR }),
      // ink lines: each follows the same wind as the surface it is drawn around
      inkStone: ink({ key: 'stone', box: true, tint: 0 }),
      inkRock: ink({ key: 'rock', tint: 0, width: 1.15 }),
      inkTrunk: ink({ key: 'trunk', vertexPars: TRUNK.vertexPars, vertex: TRUNK.vertex }),
      inkCanopy: ink({ key: 'canopy', width: 1.2, vertexPars: CANOPY.vertexPars, vertex: CANOPY.vertex, albedo: CANOPY.albedo }),
      inkPad: ink({ key: 'pad' }),
      padRing: glow({ key: 'padring', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, power: 2.4, fog: 'additive', ...PAD_RING }),
      motes: new THREE.ShaderMaterial({
        uniforms: this.mu,
        vertexShader: MOTE_VERT,
        fragmentShader: MOTE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    };
  }

  dispose() {
    if (!this.group) return;
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    this.group = null;
    if (this.ceilTex) this.ceilTex.dispose();
    if (this.maskTex) this.maskTex.dispose();
  }

  /** `look`: another look than the stage's own (the hero films: a stage by night). */
  build(world, look = lookFor(world.theme)) {
    this.dispose();
    this.look = look;
    setAtmosphere(look);
    this.sky.setLook(look);
    this.setUniforms(world, look);
    this.bake(world, look);
    const g = (this.group = new THREE.Group());
    this.scene.add(g);
    g.add(this.terrain(world));
    g.add(this.boxes(world));
    g.add(this.rocks(world));
    this.trees(world, look, g);
    this.pads(world, g);
    this.scatter(world, look, g);
    this.grass(look, g);
    this.motes(look, g);
    return g;
  }

  setUniforms(world, look) {
    const t = look.terrain;
    const tu = this.tu;
    [t.a, t.b, t.c, t.d].forEach((h, i) => tu.uGround.value[i].set(h));
    tu.uDirt.value.set(t.dirt);
    tu.uRock.value.set(t.rock);
    tu.uRockDark.value.set(t.rockDark);
    tu.uStrataA.value.set(t.strataA);
    tu.uStrataB.value.set(t.strataB);
    tu.uMark.value.set(t.mark);
    tu.uRockRange.value.set(t.rockStart, t.rockEnd);
    _c.set(t.crack);
    tu.uCrack.value.set(_c.r, _c.g, _c.b, t.crackGlow);
    tu.uRipple.value = t.ripple;
    for (let i = 0; i < MAX_KICK; i++) {
      const k = world.kickers[i];
      if (k) {
        tu.uKick.value[i].set(k.x, k.z, Math.cos(k.ang), Math.sin(k.ang));
        tu.uKickDim.value[i].set(k.len, k.width);
      } else tu.uKick.value[i].set(1e5, 1e5, 1, 0);
    }
    const s = look.stone;
    const su = this.su;
    su.uStone.value.set(s.base);
    su.uStoneDark.value.set(s.dark);
    su.uTrim.value.set(s.trim);
    _c.set(s.top);
    su.uCover.value.set(_c.r, _c.g, _c.b, s.topAmt);
    _c.set(s.seam);
    su.uSeam.value.set(_c.r, _c.g, _c.b, s.seamGlow);
  }

  // ---------------------------------------------------------------- baked maps

  /** Bilinear read of one of the n x n grids. */
  gridAt(arr, x, z) {
    const w = this.gridWorld;
    const n = w.n;
    const gx = clamp((x + w.half) / w.cell, 0, n - 1.001);
    const gz = clamp((z + w.half) / w.cell, 0, n - 1.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const k = j * n + i;
    return lerp(lerp(arr[k], arr[k + 1], fx), lerp(arr[k + n], arr[k + n + 1], fx), fz);
  }

  /**
   * Work out, per map cell: the height the eye sees (the collision terrain, with the far side of
   * the crater wall turned into a ridge line), how high the sun's shadow reaches, where the soil
   * is bare, and where grass may grow.
   */
  bake(world, look) {
    const n = world.n;
    const c = world.cell;
    const half = world.half;
    const N = n * n;
    this.gridWorld = world;
    const vis = (this.vis = new Float32Array(world.heights));

    // --- crater wall. Inside the playable radius the eye and the feet must agree exactly.
    // Past it the collision surface just keeps climbing; draw a crest and a skyline instead.
    const R0 = GAME.PLAY_RADIUS - 16;
    const SAFE = GAME.PLAY_RADIUS + 0.75;
    const qSafe = (SAFE - R0) ** 2 * 0.22;
    const rimN = makeNoise(world.seed * 17 + 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -half + i * c;
        const z = -half + j * c;
        const r = Math.hypot(x, z);
        if (r <= SAFE) continue;
        const k = j * n + i;
        const q = (r - R0) ** 2 * 0.22;
        const base = vis[k] - q;
        const ux = x / r;
        const uz = z / r;
        const swell = rimN.fbm(ux * 2.1 + 7, uz * 2.1 - 4, 3);
        const teeth = Math.abs(rimN.fbm(ux * 9 + 31, uz * 9 + 12, 2));
        const crest = Math.max(qSafe + 2, 74 + swell * 24 - teeth * 16);
        const rc = R0 + Math.sqrt(crest / 0.22);
        let h = Math.min(q, crest);
        if (r > rc) {
          const out = r - rc;
          const peaks = Math.max(0, rimN.fbm(x / 46 + 3, z / 46 + 9, 3));
          h = crest - out * 0.22 + peaks * 70 * smooth(clamp(out / 34, 0, 1));
        }
        vis[k] = base + h;
      }
    }

    // --- sun ceiling: march from every cell toward the sun and keep the highest thing in the way
    const ceil = new Float32Array(N);
    const sd = look.sun.dir;
    const hl = Math.hypot(sd[0], sd[2]);
    const dx = sd[0] / hl;
    const dz = sd[2] / hl;
    const tanE = sd[1] / hl;
    let maxH = -Infinity;
    for (let k = 0; k < N; k++) if (vis[k] > maxH) maxH = vis[k];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const x = -half + i * c;
        const z = -half + j * c;
        let best = vis[k];
        for (let t = c; ; t += c) {
          const drop = t * tanE;
          if (maxH - drop <= best) break;
          const sx = x + dx * t;
          const sz = z + dz * t;
          if (Math.abs(sx) >= half || Math.abs(sz) >= half) break;
          const h = this.gridAt(vis, sx, sz) - drop;
          if (h > best) best = h;
        }
        ceil[k] = best;
      }
    }
    this.ceil = ceil;
    this.ceilTex = makeCeilTexture(ceil, vis, n);
    SHARED.uSunCeil.value = this.ceilTex;
    SHARED.uCeilMap.value.set(1 / (c * n), (half / c + 0.5) / n, 2.5);
    SHARED.uCeilUV.value.set(1 / (c * n), 1 / (c * n), (half / c + 0.5) / n, (half / c + 0.5) / n);

    // --- bare soil: around masonry, at points of interest, along trails between them
    const dirt = (this.dirt = new Float32Array(N));
    const ao = new Float32Array(N).fill(1);
    const rect = (x0, x1, z0, z1, reach, value, shade) => {
      const i0 = Math.max(0, Math.floor((x0 - reach + half) / c));
      const i1 = Math.min(n - 1, Math.ceil((x1 + reach + half) / c));
      const j0 = Math.max(0, Math.floor((z0 - reach + half) / c));
      const j1 = Math.min(n - 1, Math.ceil((z1 + reach + half) / c));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = -half + i * c;
          const z = -half + j * c;
          const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
          const k = j * n + i;
          const v = value * (1 - smooth(clamp(d / reach, 0, 1)));
          if (v > dirt[k]) dirt[k] = v;
          if (shade) ao[k] = Math.min(ao[k], 1 - shade * (1 - smooth(clamp(d / 3, 0, 1))));
        }
      }
    };
    for (const b of world.boxes) {
      if (b.type === 'trunk') {
        rect(b.minX, b.maxX, b.minZ, b.maxZ, 2.2, 0.3, 0.16);
        continue;
      }
      const tall = b.maxY - (b.minY + (b.type === 'rock' ? 2 : 3));
      if (b.type === 'rock') rect(b.minX, b.maxX, b.minZ, b.maxZ, 2.4, 0.7, 0.2);
      else rect(b.minX, b.maxX, b.minZ, b.maxZ, 4.5, 1, tall > 1 ? 0.3 : 0.12);
    }
    const siteDirt = { gate: 8, charge: 5.5, peddler: 4.5, challenge: 4.5, magnet: 3, greed: 3, idol: 3, chest: 2.4, statue: 1.6 };
    for (const s of world.sites) {
      const r = siteDirt[s.type];
      if (r && !s.high) rect(s.x, s.x, s.z, s.z, r, 0.95, 0);
    }
    for (const p of world.pads) rect(p.x, p.x, p.z, p.z, 3.4, 1, 0);
    rect(0, 0, 0, 0, 6, 0.85, 0);
    // trails: a spanning tree over the landmarks, wobbling as it goes
    const nodes = [{ x: 0, z: 0 }, ...world.sites.filter((s) => ['gate', 'charge', 'peddler', 'challenge'].includes(s.type))];
    const linked = [nodes[0]];
    const rest = nodes.slice(1);
    const trailN = makeNoise(world.seed * 5 + 77);
    while (rest.length) {
      let bi = 0;
      let bf = null;
      let bd = Infinity;
      for (let i = 0; i < rest.length; i++) {
        for (const f of linked) {
          const d = (rest[i].x - f.x) ** 2 + (rest[i].z - f.z) ** 2;
          if (d < bd) {
            bd = d;
            bi = i;
            bf = f;
          }
        }
      }
      const to = rest.splice(bi, 1)[0];
      linked.push(to);
      const len = Math.sqrt(bd);
      const px = -(to.z - bf.z) / len;
      const pz = (to.x - bf.x) / len;
      for (let d = 0; d <= len; d += 1.5) {
        const t = d / len;
        const wob = trailN.fbm(d / 24 + bf.x, bf.z * 0.1, 2) * 7 * Math.sin(Math.PI * t);
        const x = lerp(bf.x, to.x, t) + px * wob;
        const z = lerp(bf.z, to.z, t) + pz * wob;
        rect(x, x, z, z, 2.9, 0.78, 0);
      }
    }

    // --- hollows hold less sky light
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        let sum = 0;
        let cnt = 0;
        for (let dj = -3; dj <= 3; dj += 3) {
          for (let di = -3; di <= 3; di += 3) {
            if (!di && !dj) continue;
            const ii = clamp(i + di, 0, n - 1);
            const jj = clamp(j + dj, 0, n - 1);
            sum += vis[jj * n + ii];
            cnt++;
          }
        }
        ao[k] *= clamp(1 - Math.max(0, sum / cnt - vis[k]) * 0.05, 0.58, 1);
      }
    }

    // --- where grass may grow: soil, not too steep, off the ramps
    const cover = (this.cover = new Float32Array(N));
    const rim = (this.rim = new Float32Array(N));
    const t = look.terrain;
    const nrm = (this.nrm = new Float32Array(N * 3));
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const il = Math.max(i - 1, 0);
        const ir = Math.min(i + 1, n - 1);
        const jd = Math.max(j - 1, 0);
        const ju = Math.min(j + 1, n - 1);
        const nx = (vis[j * n + il] - vis[j * n + ir]) / ((ir - il) * c);
        const nz = (vis[jd * n + i] - vis[ju * n + i]) / ((ju - jd) * c);
        const l = Math.hypot(nx, 1, nz);
        nrm[k * 3] = nx / l;
        nrm[k * 3 + 1] = 1 / l;
        nrm[k * 3 + 2] = nz / l;
        const r = Math.hypot(-half + i * c, -half + j * c);
        rim[k] = smooth(clamp((r - R0 - 1) / 11, 0, 1));
        const steep = smooth(clamp((1 - 1 / l - t.rockStart * 0.75) / (t.rockEnd * 0.9 - t.rockStart * 0.75), 0, 1));
        cover[k] = clamp((1 - smooth(clamp((dirt[k] - 0.25) / 0.35, 0, 1))) * (1 - steep) * (1 - rim[k]), 0, 1);
      }
    }
    for (const kk of world.kickers) {
      const reach = kk.len / 2 + kk.width / 2;
      const ca = Math.cos(kk.ang);
      const sa = Math.sin(kk.ang);
      for (let j = Math.max(0, Math.floor((kk.z - reach + half) / c)); j <= Math.min(n - 1, Math.ceil((kk.z + reach + half) / c)); j++) {
        for (let i = Math.max(0, Math.floor((kk.x - reach + half) / c)); i <= Math.min(n - 1, Math.ceil((kk.x + reach + half) / c)); i++) {
          const x = -half + i * c - kk.x;
          const z = -half + j * c - kk.z;
          const u = x * ca + z * sa + kk.len / 2;
          const v = -x * sa + z * ca;
          if (u > -1.5 && u < kk.len + 1.5 && Math.abs(v) < kk.width / 2 + 1.5) cover[j * n + i] = 0;
        }
      }
    }
    this.ao = ao;

    const md = new Uint8Array(N * 4);
    for (let k = 0; k < N; k++) {
      md[k * 4] = Math.round(dirt[k] * 255);
      md[k * 4 + 1] = Math.round(cover[k] * 255);
      md[k * 4 + 2] = Math.round(ao[k] * 255);
      md[k * 4 + 3] = 255;
    }
    const mt = (this.maskTex = new THREE.DataTexture(md, n, n, THREE.RGBAFormat));
    mt.magFilter = mt.minFilter = THREE.LinearFilter;
    mt.needsUpdate = true;
    this.gu.uMaskTex.value = mt;
  }

  /**
   * A top-down picture of the stage for the HUD minimap: hill-shaded ground with contour lines,
   * trails, masonry, trees, ramps and jump pads. The canvas covers the whole heightfield;
   * +x is right and +z is down, so the HUD only has to rotate and scale it.
   */
  minimapImage(size = 640) {
    const world = this.gridWorld;
    const look = this.look;
    const mm = look.minimap;
    const half = world.half;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    const ground = rgb(mm.ground);
    const high = rgb(mm.high);
    const rock = rgb(mm.rock);
    const trail = rgb(mm.trail);
    const m = (2 * half) / size; // metres per pixel
    const R = GAME.PLAY_RADIUS;

    const H = new Float32Array(size * size);
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j < size; j++) {
      const z = -half + (j + 0.5) * m;
      for (let i = 0; i < size; i++) {
        const x = -half + (i + 0.5) * m;
        const h = (H[j * size + i] = this.gridAt(this.vis, x, z));
        if (x * x + z * z < (R - 20) * (R - 20)) {
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
      }
    }
    const span = Math.max(4, hi - lo);
    // light it from the same side as the sun, so the map's slopes match the ones in view
    const sd = look.sun.dir;
    const sl = Math.hypot(sd[0], sd[2]) || 1;
    const lx = sd[0] / sl;
    const lz = sd[2] / sl;
    const STEP = span > 30 ? 5 : 3; // contour interval, metres
    for (let j = 0; j < size; j++) {
      const z = -half + (j + 0.5) * m;
      const ju = Math.max(j - 1, 0);
      const jd = Math.min(j + 1, size - 1);
      for (let i = 0; i < size; i++) {
        const x = -half + (i + 0.5) * m;
        const k = j * size + i;
        const r = Math.hypot(x, z);
        const o = k * 4;
        if (r > R + 16) {
          d[o + 3] = 0;
          continue;
        }
        const il = Math.max(i - 1, 0);
        const ir = Math.min(i + 1, size - 1);
        const h = H[k];
        const gx = (H[j * size + ir] - H[j * size + il]) / ((ir - il) * m);
        const gz = (H[jd * size + i] - H[ju * size + i]) / ((jd - ju) * m);
        const slope = Math.hypot(gx, gz);
        const t = smooth(clamp((h - lo) / span, 0, 1));
        const steep = smooth(clamp((slope - 0.45) / 0.7, 0, 1));
        const soil = this.gridAt(this.dirt, x, z);
        const path = smooth(clamp((soil - 0.45) / 0.35, 0, 1)) * (1 - steep) * 0.85;
        const wall = smooth(clamp((r - (R - 14)) / 12, 0, 1));
        const shade = clamp(1 - (gx * lx + gz * lz) * 0.62, 0.5, 1.5);
        // a thin line every STEP metres of height; it fades out on flat ground
        const toLine = Math.abs(((h / STEP) % 1 + 1.5) % 1 - 0.5) * STEP;
        const line = (1 - smooth(clamp(toLine / (Math.max(slope, 0.03) * m) - 0.35, 0, 1))) * smooth(clamp(slope / 0.12, 0, 1)) * 0.2;
        const fade = 1 - smooth(clamp((r - R - 2) / 14, 0, 1));
        for (let q = 0; q < 3; q++) {
          let v = lerp(ground[q], high[q], t);
          v = lerp(v, trail[q], path);
          v = lerp(v, rock[q], Math.max(steep * 0.85, wall));
          v *= shade * (1 - line) * (1 - wall * 0.35);
          d[o + q] = clamp(v, 0, 255);
        }
        d[o + 3] = 255 * fade;
      }
    }
    ctx.putImageData(img, 0, 0);

    // --- things that stand on the ground
    const px = (x) => (x + half) / m;
    ctx.lineJoin = 'round';
    for (const kk of world.kickers) {
      ctx.save();
      ctx.translate(px(kk.x), px(kk.z));
      ctx.rotate(kk.ang);
      const L = kk.len / m;
      const W = kk.width / m;
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.fillRect(-L / 2, -W / 2, L, W);
      // chevrons point up the ramp, the way it launches you
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let c2 = -0.25; c2 < 0.3; c2 += 0.25) {
        ctx.moveTo(L * c2 - W * 0.16, -W * 0.3);
        ctx.lineTo(L * c2 + W * 0.16, 0);
        ctx.lineTo(L * c2 - W * 0.16, W * 0.3);
      }
      ctx.stroke();
      ctx.restore();
    }
    const sx = -lx * 1.6;
    const sz = -lz * 1.6;
    for (const b of world.boxes) {
      const x0 = px(b.minX);
      const z0 = px(b.minZ);
      const w = (b.maxX - b.minX) / m;
      const dp = (b.maxZ - b.minZ) / m;
      if (b.type === 'trunk') {
        const cr = ((b.canopy || 2) * 1.05) / m;
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath();
        ctx.arc(x0 + w / 2 + sx, z0 + dp / 2 + sz, cr, 0, TAU);
        ctx.fill();
        ctx.fillStyle = mm.tree;
        ctx.beginPath();
        ctx.arc(x0 + w / 2, z0 + dp / 2, cr, 0, TAU);
        ctx.fill();
        continue;
      }
      const top = b.maxY - this.gridAt(this.vis, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
      const tall = clamp(top / 7, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,.34)';
      ctx.fillRect(x0 + sx * (0.6 + tall), z0 + sz * (0.6 + tall), w, dp);
      if (b.type === 'rock') {
        ctx.fillStyle = mm.rock;
        ctx.beginPath();
        ctx.ellipse(x0 + w / 2, z0 + dp / 2, w / 2, dp / 2, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${0.12 + tall * 0.2})`;
        ctx.fill();
      } else {
        ctx.fillStyle = mm.stone;
        ctx.fillRect(x0, z0, w, dp);
        ctx.fillStyle = `rgba(0,0,0,${0.3 - tall * 0.3})`; // low steps sit darker than towers
        ctx.fillRect(x0, z0, w, dp);
        ctx.strokeStyle = 'rgba(0,0,0,.4)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(x0, z0, w, dp);
      }
    }
    for (const p of world.pads) {
      ctx.fillStyle = 'rgba(8,24,28,.85)';
      ctx.beginPath();
      ctx.arc(px(p.x), px(p.z), 3.1 / m, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4ff0d8';
      ctx.beginPath();
      ctx.arc(px(p.x), px(p.z), 2.1 / m, 0, TAU);
      ctx.fill();
    }
    return cv;
  }

  // ---------------------------------------------------------------- terrain

  terrain(world) {
    const n = world.n;
    const c = world.cell;
    const half = world.half;
    const vis = this.vis;
    const N = n * n;
    const pos = new Float32Array(N * 3);
    const mask = new Float32Array(N * 4);
    // a vertex is "near a ramp" if any pixel of a triangle it belongs to could be on one
    const reach = (KICK_REACH + c * 1.5) ** 2;
    const kicks = world.kickers.slice(0, MAX_KICK);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const x = -half + i * c;
        const z = -half + j * c;
        pos[k * 3] = x;
        pos[k * 3 + 1] = vis[k];
        pos[k * 3 + 2] = z;
        mask[k * 4] = this.dirt[k];
        mask[k * 4 + 1] = this.ao[k];
        mask[k * 4 + 2] = this.rim[k];
        mask[k * 4 + 3] = kicks.some((kk) => (x - kk.x) ** 2 + (z - kk.z) ** 2 < reach) ? 1 : 0;
      }
    }
    // same split as World.heightAt: the diagonal runs from b to c
    const idx = new Uint16Array((n - 1) * (n - 1) * 6);
    let o = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        const b = a + 1;
        const cc = a + n;
        const d = cc + 1;
        idx[o++] = a;
        idx[o++] = cc;
        idx[o++] = b;
        idx[o++] = b;
        idx[o++] = cc;
        idx[o++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3));
    geo.setAttribute('aMask', new THREE.BufferAttribute(mask, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(geo, this.mats.terrain);
    mesh.receiveShadow = true;
    return mesh;
  }

  // ---------------------------------------------------------------- masonry and boulders

  boxes(world) {
    const list = world.boxes.filter((b) => b.type !== 'trunk' && b.type !== 'rock');
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(geo, this.mats.stone, Math.max(1, list.length));
    const rnd = mulberry32(world.seed + 5);
    const seeds = new Float32Array(Math.max(1, list.length));
    list.forEach((b, i) => {
      _m.compose(_p.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2), _q.identity(), _s.set(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ));
      mesh.setMatrixAt(i, _m);
      seeds[i] = rnd();
      mesh.setColorAt(i, _c.setScalar(0.9 + rnd() * 0.2));
    });
    geo.setAttribute('aBox', new THREE.InstancedBufferAttribute(seeds, 1));
    mesh.count = list.length;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return outline(mesh, this.mats.inkStone);
  }

  rocks(world) {
    const list = world.boxes.filter((b) => b.type === 'rock');
    const geo = rockModel();
    const mesh = new THREE.InstancedMesh(geo, this.mats.rock, Math.max(1, list.length));
    const rnd = mulberry32(world.seed + 6);
    const seeds = new Float32Array(Math.max(1, list.length));
    list.forEach((b, i) => {
      // quarter turns keep the footprint an axis-aligned box while hiding the repeated mesh
      const turn = Math.floor(rnd() * 4);
      const sx = b.maxX - b.minX;
      const sz = b.maxZ - b.minZ;
      _q.setFromAxisAngle(_p.set(0, 1, 0), (turn * Math.PI) / 2);
      _m.compose(_p.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2), _q, turn % 2 ? _s.set(sz, b.maxY - b.minY, sx) : _s.set(sx, b.maxY - b.minY, sz));
      mesh.setMatrixAt(i, _m);
      seeds[i] = rnd();
      mesh.setColorAt(i, _c.setScalar(0.85 + rnd() * 0.3));
    });
    geo.setAttribute('aBox', new THREE.InstancedBufferAttribute(seeds, 1));
    mesh.count = list.length;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return outline(mesh, this.mats.inkRock);
  }

  // ---------------------------------------------------------------- trees

  trees(world, look, group) {
    const list = world.boxes.filter((b) => b.type === 'trunk');
    if (!list.length) return;
    const tr = look.trees;
    const models = treeModels(tr, mulberry32(world.seed + 40));
    const rnd = mulberry32(world.seed + 31);
    const pick = list.map(() => Math.floor(rnd() * models.length));
    models.forEach((mdl, v) => {
      const mine = list.filter((_, i) => pick[i] === v);
      if (!mine.length) return;
      const trunks = new THREE.InstancedMesh(mdl.trunk, this.mats.trunk, mine.length);
      const tops = new THREE.InstancedMesh(mdl.canopy, this.mats.canopy, mine.length);
      mine.forEach((b, i) => {
        const x = (b.minX + b.maxX) / 2;
        const z = (b.minZ + b.maxZ) / 2;
        const ground = b.minY + 1;
        const H = b.maxY - ground;
        const w = (b.canopy || 2) * 1.12;
        const yaw = rnd() * TAU;
        _q.setFromAxisAngle(_p.set(0, 1, 0), yaw);
        _m.compose(_p.set(x, ground - 0.15, z), _q, _s.set(1, H + 0.15, 1));
        trunks.setMatrixAt(i, _m);
        trunks.setColorAt(i, _c.setScalar(0.85 + rnd() * 0.3));
        // the crown never hangs low enough to hide the hero from the chase camera
        const sy = tr.kind === 'broadleaf' ? Math.min(w * 0.95, (H - 3.1) / 0.5) : w;
        const lx = mdl.lean * Math.cos(yaw);
        const lz = -mdl.lean * Math.sin(yaw);
        _m.compose(_p.set(x + lx, ground + H, z + lz), _q, _s.set(w, sy, w));
        tops.setMatrixAt(i, _m);
        const k = 0.86 + rnd() * 0.26;
        tops.setColorAt(i, _c.setRGB(k * (0.94 + rnd() * 0.12), k, k * (0.94 + rnd() * 0.12)));
      });
      outline(trunks, this.mats.inkTrunk);
      if (mdl.inked) outline(tops, this.mats.inkCanopy);
      for (const m of [trunks, tops]) {
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
      }
    });
  }

  // ---------------------------------------------------------------- bounce pads

  pads(world, group) {
    if (!world.pads.length) return;
    const teal = 0x35e0c8;
    const base = padModel();
    const ringParts = [];
    for (let i = 0; i < 3; i++) {
      const g = part(GEO.ring, teal, 0, 0.25, 0, 2.6, 2.6, 2.6, Math.PI / 2, 0, 0, { raw: true });
      g.setAttribute('aRing', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i / 3), 1));
      ringParts.push(g);
    }
    const rings = merge(ringParts, { raw: true });
    const a = new THREE.InstancedMesh(base, this.mats.pad, world.pads.length);
    const b = new THREE.InstancedMesh(rings, this.mats.padRing, world.pads.length);
    world.pads.forEach((p, i) => {
      _m.makeTranslation(p.x, p.y, p.z);
      a.setMatrixAt(i, _m);
      b.setMatrixAt(i, _m);
    });
    a.castShadow = true;
    a.receiveShadow = true;
    b.frustumCulled = false;
    group.add(outline(a, this.mats.inkPad), b);
  }

  // ---------------------------------------------------------------- ground cover

  scatter(world, look, group) {
    const dens = makeNoise(world.seed + 500);
    look.scatter.forEach((sc, si) => {
      if (sc.kind === 'grass') return;
      const rule = SCATTER_RULES[sc.kind] || SCATTER_RULES.pebble;
      const want = Math.round(sc.count * this.detail);
      if (want < 1) return;
      const geo = scatterModel(sc.kind);
      const mesh = new THREE.InstancedMesh(geo, this.mats.scatter, want);
      const cols = new Float32Array(want * 3);
      const rnd = mulberry32(world.seed * 31 + si * 977 + 11);
      const palette = sc.color.map((h) => new THREE.Color(h));
      let nPlaced = 0;
      for (let tries = 0; nPlaced < want && tries < want * 14; tries++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * (GAME.PLAY_RADIUS - 7);
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const f = clamp(0.5 + dens.fbm(x / 24 + si * 37, z / 24 - si * 19, 2) * 0.95, 0, 1);
        if (f < sc.clump + (rnd() - 0.5) * 0.16) continue;
        if (d < 3.6) continue;
        world.normalAt(x, z, _n);
        if (_n.y < rule.minNy) continue;
        const soil = this.gridAt(this.dirt, x, z);
        if (rule.plant && (soil > 0.36 || this.gridAt(this.cover, x, z) < 0.5)) continue;
        const y = world.heightAt(x, z);
        if (world.pointInBox(x, y + 0.3, z, 0.3)) continue;
        const size = lerp(sc.size[0], sc.size[1], rnd() * rnd());
        const sq = lerp(rule.squash[0], rule.squash[1], rnd());
        // stones lie along the slope; plants grow nearly straight up
        _e.set(Math.atan2(_n.z, _n.y) * rule.tilt, rnd() * TAU, -Math.atan2(_n.x, _n.y) * rule.tilt, 'XZY');
        _m.compose(_p.set(x, y - rule.sink * size, z), _q.setFromEuler(_e), _s.set(size * (rule.plant ? 1 : sq), size * (rule.plant ? sq : 1), size));
        mesh.setMatrixAt(nPlaced, _m);
        const col = palette[Math.floor(rnd() * palette.length)];
        const k = 0.85 + rnd() * 0.3;
        cols[nPlaced * 3] = col.r * k;
        cols[nPlaced * 3 + 1] = col.g * k;
        cols[nPlaced * 3 + 2] = col.b * k;
        nPlaced++;
      }
      _e.order = 'XYZ';
      mesh.count = nPlaced;
      geo.setAttribute('aInstCol', new THREE.InstancedBufferAttribute(cols, 3));
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    });
  }

  grass(look, group) {
    const sc = look.scatter.find((s) => s.kind === 'grass');
    const count = sc ? Math.round(sc.count * this.detail) : 0;
    if (count < 1) return;
    const T = this.gu.uGrassMap.value.x;
    const tuft = grassTuft();
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tuft.pos), 3));
    geo.setIndex(tuft.idx);
    const up = new Float32Array(tuft.pos.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    const off = new Float32Array(count * 4);
    const rn = new Float32Array(count * 4);
    const rnd = mulberry32(4242);
    for (let i = 0; i < count; i++) {
      off[i * 4] = rnd() * T;
      off[i * 4 + 1] = rnd() * T;
      off[i * 4 + 2] = rnd() * TAU;
      off[i * 4 + 3] = lerp(sc.size[0], sc.size[1], rnd() * rnd()) * 1.0;
      rn[i * 4] = rnd();
      rn[i * 4 + 1] = rnd();
      rn[i * 4 + 2] = rnd();
      rn[i * 4 + 3] = 0.04 + rnd() * 0.92;
    }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rn, 4));
    geo.instanceCount = count;
    sc.color.slice(0, 3).forEach((h, i) => this.gu.uTip.value[i].set(h));
    this.gu.uClump.value = sc.clump;
    const mesh = new THREE.Mesh(geo, this.mats.grass);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  motes(look, group) {
    const mo = look.motes;
    const count = Math.round(mo.count * (0.4 + 0.6 * this.detail));
    if (count < 1) return;
    const seed = new Float32Array(count * 4);
    const rnd = mulberry32(777);
    for (let i = 0; i < seed.length; i++) seed[i] = rnd();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.mu.uColor.value.set(mo.color).multiplyScalar(mo.glow);
    this.mu.uMote.value.set(mo.size, mo.rise, mo.drift, this.mu.uMote.value.w);
    const pts = new THREE.Points(geo, this.mats.motes);
    pts.frustumCulled = false;
    group.add(pts);
  }

  /** Per-frame: ground cover follows the camera's focus, motes need the viewport scale. */
  update(camera, viewHeight) {
    // grass is centred a little ahead of the camera, since nothing behind it is drawn
    const e = camera.matrixWorld.elements;
    const fx = -e[8];
    const fz = -e[10];
    const fl = Math.hypot(fx, fz) || 1;
    this.focus.set(camera.position.x + (fx / fl) * 9, camera.position.z + (fz / fl) * 9);
    SHARED.uPx.value = viewHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.mu.uMote.value.w = SHARED.uPx.value;
  }
}

/** Sun and sky light. The sun casts cascaded shadows fitted to the view each frame. */
export class Lighting {
  constructor(scene) {
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445544, 1.2);
    scene.add(this.hemi);
    this.sun = new SunLight(0xffffff, 3);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.near = 1;
    s.camera.far = 125;
    s.bias = -0.0005;
    s.normalBias = 0.08;
    s.radius = 2.5;
    scene.add(this.sun);
  }
  setLook(look) {
    this.sun.color.set(look.sun.color);
    this.sun.intensity = look.sun.intensity;
    this.sun.position.fromArray(look.sun.dir).normalize();
    this.hemi.color.set(look.hemi.sky);
    this.hemi.groundColor.set(look.hemi.ground);
    this.hemi.intensity = look.hemi.intensity;
  }
  /** 0 off, 1 small maps, 2 full size. */
  setShadows(level) {
    const s = this.sun.shadow;
    const size = level > 1 ? 2048 : 1024;
    this.sun.castShadow = level > 0;
    if (s.mapSize.x !== size) {
      s.mapSize.set(size, size);
      if (s.map) {
        s.map.dispose();
        s.map = null;
      }
    }
  }
}

/** Third-person chase camera with mouse look, wall/terrain avoidance and a speed-based FOV kick. */
export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = -0.22;
    this.dist = 5.2;
    this.curDist = 5.2;
    this.baseFov = 80;
    this.shake = 0;
    this.eyeY = M.EYE;
    this.target = new THREE.Vector3();
  }
  look(dx, dy, sens) {
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, -1.35, 1.2);
  }
  update(dt, px, py, pz, crouch, speed, world) {
    const cam = this.camera;
    this.eyeY = lerp(this.eyeY, crouch ? 1.0 : M.EYE, 1 - Math.exp(-14 * dt));
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const fx = -Math.sin(this.yaw) * cp;
    const fy = sp;
    const fz = -Math.cos(this.yaw) * cp;
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const tx = px + rx * 0.55;
    const ty = py + this.eyeY + 0.35;
    const tz = pz + rz * 0.55;
    // march from the pivot toward the wanted camera spot; stop short of walls and ground
    let d = this.dist;
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const t = (this.dist * i) / steps;
      const x = tx - fx * t;
      const y = ty - fy * t;
      const z = tz - fz * t;
      if (y < world.heightAt(x, z) + 0.35 || world.pointInBox(x, y, z, 0.25)) {
        d = Math.max(0.6, (this.dist * (i - 1)) / steps);
        break;
      }
    }
    this.curDist = d < this.curDist ? d : lerp(this.curDist, d, 1 - Math.exp(-6 * dt));
    const cd = this.curDist;
    let sx = 0;
    let sy = 0;
    if (this.shake > 0.001) {
      sx = (Math.random() - 0.5) * this.shake;
      sy = (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-9 * dt);
    }
    cam.position.set(tx - fx * cd + rx * sx, ty - fy * cd + sy, tz - fz * cd + rz * sx);
    this.target.set(tx + fx * 20, ty + fy * 20, tz + fz * 20);
    cam.lookAt(this.target);
    const wantFov = this.baseFov + clamp((speed - 9) * 1.1, 0, 24);
    if (Math.abs(cam.fov - wantFov) > 0.05) {
      cam.fov = lerp(cam.fov, wantFov, 1 - Math.exp(-5 * dt));
      cam.updateProjectionMatrix();
    }
  }
}
