// Shared shading. Every surface in the game is drawn with one of three patched three.js materials:
// lit() (sun in cel bands, sky light, shadows), glow() (unlit, HDR, feeds the bloom) or ink() (the
// dark line around a model: its back faces, pushed outward). All get the same atmosphere: height fog tinted toward the sun, and the big soft terrain shadow that
// scene.js bakes into a "sun ceiling" map. The uniforms in SHARED are shared by reference, so one
// write per frame reaches every material.

import * as THREE from 'three';
import { mulberry32 } from './util.js';

/** sRGB hex -> linear working colour. */
export const col = (h) => new THREE.Color(h);

export const SHARED = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, -0.45).normalize() },
  uFogColor: { value: new THREE.Color(0.6, 0.75, 0.85) },
  uFogSun: { value: new THREE.Color(1, 0.9, 0.7) },
  uFogParams: { value: new THREE.Vector4(0.004, 0.02, 0, 0.92) }, // density, height falloff, base height, max opacity
  uFillDir: { value: new THREE.Vector3(-0.6, 0.3, 0.6).normalize() }, // soft bounce light from opposite the sun
  uFillColor: { value: new THREE.Color(0.3, 0.3, 0.3) },
  uSunCeil: { value: null }, // per map cell: R = height above which the sun clears the terrain, G = ground height
  uCeilMap: { value: new THREE.Vector3(1 / 400, 0.5, 2.5) }, // world xz -> uv scale, offset; penumbra height
  uCeilUV: { value: new THREE.Vector4(1 / 400, 1 / 400, 0.5, 0.5) }, // world xz -> uv of the map cells: scale x, scale z, offset x, offset z
  // Halo World (src/ring.js): centre x (the camera's), radius, circumference, half width of the
  // playable strip. Radius 0 is a flat world. A plain array, not a Vector4, so the copy three
  // makes of every built-in material's uniforms keeps pointing at this one.
  uRing: { value: new Float32Array(4) },
  uNoise: { value: null },
  uCloudSh: { value: new THREE.Vector3(0.4, 0.0035, 0.004) }, // drifting cloud shadows: strength, scale, speed
  uWind: { value: new THREE.Vector3(0.8, 0.6, 1) }, // direction xz, strength
  uPlayer: { value: new THREE.Vector3(0, -999, 0) }, // feet position; grass leans away from it
  uPx: { value: 600 }, // screen pixels covered by one metre at one metre: sizes point sprites
  uNear: { value: new THREE.Vector2(0.8, 2.3) }, // ground cover shrinks away between these distances from the lens
  uInk: { value: 1 }, // how thick the ink outlines are drawn, beside what they are in play
};

// ------------------------------------------------------------------ noise texture

/**
 * 256x256 tileable noise, used by nearly every shader instead of per-pixel hash maths (it
 * mip-maps, so distant ground does not shimmer).
 *   R: big soft blobs   G: finer fbm   B: grain   A: cell edges (0 on a Voronoi border, 1 mid-cell)
 */
function makeNoiseTexture(size = 256) {
  const rnd = mulberry32(90210);
  // gradient noise: value noise at these scales shows its grid as square blotches on the ground
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lattice = (period) => {
    const gx = new Float32Array(period * period);
    const gy = new Float32Array(period * period);
    for (let i = 0; i < gx.length; i++) {
      const a = rnd() * Math.PI * 2;
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    return (u, v) => {
      const x = u * period;
      const y = v * period;
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const x0 = ((ix % period) + period) % period;
      const y0 = ((iy % period) + period) % period;
      const x1 = (x0 + 1) % period;
      const y1 = (y0 + 1) % period;
      const a = gx[y0 * period + x0] * fx + gy[y0 * period + x0] * fy;
      const b = gx[y0 * period + x1] * (fx - 1) + gy[y0 * period + x1] * fy;
      const c = gx[y1 * period + x0] * fx + gy[y1 * period + x0] * (fy - 1);
      const d = gx[y1 * period + x1] * (fx - 1) + gy[y1 * period + x1] * (fy - 1);
      const sx = fade(fx);
      const sy = fade(fy);
      return 0.5 + 0.7 * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
    };
  };
  const fbm = (periods) => {
    const layers = periods.map(lattice);
    return (u, v) => {
      let s = 0;
      let amp = 1;
      let norm = 0;
      for (const l of layers) {
        s += l(u, v) * amp;
        norm += amp;
        amp *= 0.5;
      }
      return s / norm;
    };
  };
  const fR = fbm([4, 8, 16, 32]);
  const fG = fbm([16, 32, 64, 128]);
  const fB = fbm([64, 128, 256]);
  const N = 14; // Voronoi cells per side
  const px = new Float32Array(N * N);
  const py = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    px[i] = 0.15 + rnd() * 0.7;
    py[i] = 0.15 + rnd() * 0.7;
  }
  const cells = (u, v) => {
    const x = u * N;
    const y = v * N;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let f1 = 9;
    let f2 = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = (((cy + j) % N) + N) % N * N + ((((cx + i) % N) + N) % N);
        const d = Math.hypot(cx + i + px[k] - x, cy + j + py[k] - y);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) f2 = d;
      }
    }
    return Math.min(1, (f2 - f1) * 1.6);
  };
  const data = new Uint8Array(size * size * 4);
  const stretch = (v, k) => Math.max(0, Math.min(255, Math.round(((v - 0.5) * k + 0.5) * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const o = (y * size + x) * 4;
      data[o] = stretch(fR(u, v), 2.7);
      data[o + 1] = stretch(fG(u, v), 2.8);
      data[o + 2] = stretch(fB(u, v), 3.0);
      data[o + 3] = Math.round(cells(u, v) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

SHARED.uNoise.value = makeNoiseTexture();

/**
 * Pack a sun-ceiling grid and a ground-height grid (n x m each, n across) into the texture the
 * shaders read. `wrapX`: the grid runs on round the ring (Halo World), so it repeats across.
 */
export function makeCeilTexture(ceil, ground, n, m = n, wrapX = false) {
  const data = new Uint16Array(n * m * 2);
  for (let i = 0; i < n * m; i++) {
    data[i * 2] = THREE.DataUtils.toHalfFloat(ceil[i]);
    data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(ground[i]);
  }
  const t = new THREE.DataTexture(data, n, m, THREE.RGFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = wrapX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

// before a stage is built there is no terrain shadow: a ceiling far below everything
SHARED.uSunCeil.value = makeCeilTexture(new Float32Array(4).fill(-1000), new Float32Array(4).fill(0), 2);

// ------------------------------------------------------------------ the ring (Halo World)

// A Halo World stage is played on a long flat strip whose ends meet (src/ring.js), and drawn bent
// into the ring it stands for. Every vertex of every material goes through ringBend() on its way
// to the screen (and into the shadow map), so the ground rises ahead and behind and meets
// overhead. The bend is centred on the camera and repeats every circumference, so a thing at x and
// the same thing at x + circumference land in the same place, and nothing near the lens moves.
// Physics never sees it: what you can stand on and hit is the flat strip.

/** What the bend is doing now; written by setRing() and ringCentre(), read by the frustum test and bendPoint(). */
export const RING = { on: false, x: 0, R: 0, L: 0, half: 0 };

/** GLSL: the uniform and the bend itself. Goes into three's `common` chunk, so every shader has it. */
export const RING_GLSL = /* glsl */ `
uniform vec4 uRing;
vec3 ringBend(vec3 p) {
  if (uRing.y <= 0.0) return p;
  float dx_ = p.x - uRing.x;
  dx_ -= uRing.z * floor(dx_ / uRing.z + 0.5);
  float th_ = dx_ / uRing.y;
  float r_ = uRing.y - p.y;
  return vec3(uRing.x + r_ * sin(th_), uRing.y - r_ * cos(th_), p.z);
}
`;

// project_vertex as three has it, bent on the way through world space. With the bend off it is
// the stock chunk to the letter.
const RING_PROJECT = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
if ( uRing.y > 0.0 ) {
	vec3 rp_ = ringBend( ( modelMatrix * mvPosition ).xyz ) - cameraPosition;
	mvPosition = vec4( mat3( viewMatrix ) * rp_, 1.0 );
} else {
	mvPosition = modelViewMatrix * mvPosition;
}
gl_Position = projectionMatrix * mvPosition;
`;

{
  const C = THREE.ShaderChunk;
  C.common = C.common + '\n' + RING_GLSL;
  C.project_vertex = RING_PROJECT;
  // shadow lookups and environment maps read the bent position too, so they match the shadow map
  const at = 'worldPosition = modelMatrix * worldPosition;';
  if (!C.worldpos_vertex.includes(at)) console.warn('gfx: shader patch point missing:', at);
  C.worldpos_vertex = C.worldpos_vertex.replace(at, `${at}\n\tworldPosition.xyz = ringBend( worldPosition.xyz );`);
  // three gives each built-in material its own copy of these; the array value is shared by the copies
  for (const k in THREE.ShaderLib) THREE.ShaderLib[k].uniforms.uRing = SHARED.uRing;
}

/** Bend a point on the CPU exactly as ringBend() does on the GPU (in place; returns it). */
export function bendPoint(v) {
  if (!RING.on) return v;
  let dx = v.x - RING.x;
  dx -= RING.L * Math.floor(dx / RING.L + 0.5);
  const th = dx / RING.R;
  const r = RING.R - v.y;
  v.x = RING.x + r * Math.sin(th);
  v.y = RING.R - r * Math.cos(th);
  return v;
}

/** Bend the world into a ring of radius R and circumference L (R 0: flat again). `half`: half the playable strip's width. */
export function setRing(R = 0, L = 0, half = 0) {
  RING.on = R > 0;
  RING.R = R;
  RING.L = L;
  RING.half = half;
  const u = SHARED.uRing.value;
  u[1] = R;
  u[2] = L || 1;
  u[3] = half;
}

/** Centre the bend on the camera; once a frame, before drawing. */
export function ringCentre(x) {
  RING.x = x;
  SHARED.uRing.value[0] = x;
}

// Culling has to agree with the bend: a hill ahead stands overhead on screen, where its flat
// bounding sphere is not. While the ring is on, each sphere's centre is bent before the test; one
// too big to bend as a point (a whole-ring instanced mesh) is always drawn. Only things in a scene
// are bent: the post pipeline's full-screen quads are drawn on their own, by cameras of their own.
{
  const _sph = new THREE.Sphere();
  const flat = THREE.Frustum.prototype.intersectsObject;
  const inScene = (o) => {
    while (o.parent) o = o.parent;
    return !!o.isScene;
  };
  THREE.Frustum.prototype.intersectsObject = function (object) {
    if (!RING.on || !inScene(object)) return flat.call(this, object);
    if (object.boundingSphere !== undefined) {
      if (object.boundingSphere === null) object.computeBoundingSphere();
      _sph.copy(object.boundingSphere).applyMatrix4(object.matrixWorld);
    } else {
      const geo = object.geometry;
      if (geo.boundingSphere === null) geo.computeBoundingSphere();
      _sph.copy(geo.boundingSphere).applyMatrix4(object.matrixWorld);
    }
    if (_sph.radius > RING.R * 0.5) return true;
    bendPoint(_sph.center);
    // bending never stretches a sphere by more than this (the ground dips a few metres below the bend's floor)
    _sph.radius *= 1.05;
    return this.intersectsSphere(_sph);
  };
}

// ------------------------------------------------------------------ GLSL shared by materials and the sky

/** Haze colour for a view direction, and how much of it lies along a ray. Needs cameraPosition. */
export const ATMOS_GLSL = /* glsl */ `
uniform vec3 uFogColor;
uniform vec3 uFogSun;
uniform vec3 uSunDir;
uniform vec4 uFogParams;
vec3 atmosColor(vec3 dir) {
  float s = max(dot(dir, uSunDir), 0.0);
  return mix(uFogColor, uFogSun, pow(s, 5.0));
}
float atmosAmount(vec3 v) {
  float d = length(v);
  float k = uFogParams.y;
  float h0 = clamp(cameraPosition.y - uFogParams.z, -40.0, 600.0);
  float t = clamp(k * v.y, -8.0, 8.0);
  float integ = abs(t) > 0.001 ? (1.0 - exp(-t)) / t : 1.0 - 0.5 * t;
  float od = uFogParams.x * d * exp(-k * h0) * integ;
  return (1.0 - exp(-od)) * uFogParams.w;
}
vec3 atmosFog(vec3 c, vec3 wpos) {
  vec3 v = wpos - cameraPosition;
  return mix(c, atmosColor(normalize(v)), atmosAmount(v));
}
// the same, from the vector between the lens and the point as drawn (vEye: bent on a ring)
vec3 atmosFogV(vec3 c, vec3 v) {
  return mix(c, atmosColor(normalize(v)), atmosAmount(v));
}
`;

/** World xz -> uv of the map-cell textures (the sun ceiling and the ground masks). */
const CEIL_UV_GLSL = /* glsl */ `
uniform vec4 uCeilUV;
vec2 ceilUV(vec2 xz) {
  return xz * uCeilUV.xy + uCeilUV.zw;
}
`;

/**
 * Exact terrain height at a world position, for vertex shaders (same triangles as World.heightAt).
 * On a ring the map runs on round: the cells repeat across, as they do in RingWorld.heightAt.
 */
export const GROUND_GLSL = /* glsl */ `
float groundAt(vec2 xz) {
  vec2 n_ = vec2(textureSize(uSunCeil, 0));
  vec2 g_ = ceilUV(xz) * n_ - 0.5;
  g_.y = clamp(g_.y, 0.0, n_.y - 1.0001);
  if (uRing.y > 0.0) {
    g_.x = mod(g_.x, n_.x);
    if (g_.x >= n_.x) g_.x = 0.0;
  } else g_.x = clamp(g_.x, 0.0, n_.x - 1.0001);
  ivec2 i_ = ivec2(floor(g_));
  vec2 f_ = g_ - vec2(i_);
  int x1_ = i_.x + 1 >= int(n_.x) ? 0 : i_.x + 1;
  float a_ = texelFetch(uSunCeil, i_, 0).g;
  float b_ = texelFetch(uSunCeil, ivec2(x1_, i_.y), 0).g;
  float c_ = texelFetch(uSunCeil, i_ + ivec2(0, 1), 0).g;
  float d_ = texelFetch(uSunCeil, ivec2(x1_, i_.y + 1), 0).g;
  return (f_.x + f_.y <= 1.0) ? a_ + (b_ - a_) * f_.x + (c_ - a_) * f_.y : d_ + (c_ - d_) * (1.0 - f_.x) + (b_ - d_) * (1.0 - f_.y);
}
`;

const VERT_PARS = /* glsl */ `
varying vec3 vWPos;
varying vec3 vEye; // from the lens to the point as drawn (on a ring, bent); use it for distances to the camera
uniform float uTime;
uniform vec3 uWind;
uniform vec3 uPlayer;
uniform vec2 uNear;
uniform float uInk;
uniform sampler2D uNoise;
uniform sampler2D uSunCeil;
uniform vec3 uCeilMap;
${CEIL_UV_GLSL}
${GROUND_GLSL}
// a world-space offset expressed in the space vertices are in before instancing
vec3 toLocal(vec3 w) {
  #ifdef USE_INSTANCING
    return vec3(
      dot(w, instanceMatrix[0].xyz) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz),
      dot(w, instanceMatrix[1].xyz) / dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz),
      dot(w, instanceMatrix[2].xyz) / dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz));
  #else
    return w;
  #endif
}
`;

const VERT_WPOS = /* glsl */ `
{
  vec4 wp_ = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp_ = instanceMatrix * wp_;
  #endif
  vWPos = (modelMatrix * wp_).xyz;
  vEye = ringBend(vWPos) - cameraPosition;
}
`;

const FRAG_PARS = /* glsl */ `
varying vec3 vWPos;
varying vec3 vEye; // from the lens to the point as drawn (on a ring, bent); use it for distances to the camera
uniform float uTime;
uniform sampler2D uNoise;
uniform sampler2D uSunCeil;
uniform vec3 uCeilMap;
uniform vec3 uFillDir;
uniform vec3 uFillColor;
uniform vec3 uCloudSh;
${CEIL_UV_GLSL}
${ATMOS_GLSL}
// 1 in open sun, 0 deep inside the shadow a hill or the crater rim throws; cloud shadows drift over it
float sunVis(vec3 p) {
  float c = texture2D(uSunCeil, ceilUV(p.xz)).r;
  float v = clamp((p.y - c) / uCeilMap.z + 1.12, 0.0, 1.0);
  #ifndef LITE
    float cl = texture2D(uNoise, p.xz * uCloudSh.y + uTime * uCloudSh.z * vec2(1.0, 0.37)).r;
    v *= 1.0 - uCloudSh.x * smoothstep(0.44, 0.7, cl);
  #endif
  return v;
}
// terrain height under a world position (smooth; good for contact shading, not for placement)
float groundH(vec2 xz) {
  return texture2D(uSunCeil, ceilUV(xz)).g;
}
// screen-door noise for dithered fades
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
`;

const LAMBERT_OUT = 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';
const BASIC_OUT = 'vec3 outgoingLight = reflectedLight.indirectDiffuse;';

// Minimal graphics: every patched shader is compiled with LITE defined, and drops its costliest
// detail inside #ifndef LITE blocks. Flipping it recompiles whatever is still alive, and makes
// the noise texture cheap to sample (a software renderer pays dearly for anisotropic filtering).
const PATCHED = [];
const LITE_AWARE = [];
let liteOn = false;
export function setLite(on) {
  on = !!on;
  if (on === liteOn) return;
  liteOn = on;
  for (let i = PATCHED.length - 1; i >= 0; i--) {
    const m = PATCHED[i].deref();
    if (m) m.needsUpdate = true;
    else PATCHED.splice(i, 1);
  }
  for (const m of LITE_AWARE) setDefine(m);
  const n = SHARED.uNoise.value;
  n.anisotropy = on ? 1 : 8;
  n.minFilter = on ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
  n.needsUpdate = true;
}
function setDefine(m) {
  if (liteOn) m.defines.LITE = 1;
  else delete m.defines.LITE;
  m.needsUpdate = true;
}
/** A hand-written ShaderMaterial that has #ifdef LITE blocks of its own (kept for the life of the page). */
export function liteAware(mat) {
  LITE_AWARE.push(mat);
  setDefine(mat);
  return mat;
}

// The cel ramp: where a smooth model would shade gradually from lit to unlit, the sun falls in two
// steps, a terminator and a lighter band on what faces it squarely. Shadow maps, the sky light and
// the fill still apply on top, so the dark side is never flat black.
const TOON_RAMP = /* glsl */ `
vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) {
  float d_ = dot(normal, lightDirection);
  float lo_ = smoothstep(-0.02, 0.10, d_);
  float hi_ = smoothstep(0.50, 0.62, d_);
  return vec3(lo_ * (0.8 + 0.2 * hi_) * 0.95);
}
`;

function rep(src, find, to) {
  if (!src.includes(find)) console.warn('gfx: shader patch point missing:', find);
  return src.replace(find, to);
}

/**
 * Hooks (all optional GLSL strings):
 *   vertexPars / fragmentPars  declarations
 *   vertex      runs after `transformed` exists (object space); may move vertices
 *   vertexEnd   runs after vWPos is known
 *   albedo      may change diffuseColor and add to totalEmissiveRadiance (lit only)
 *   normal      may change `normal` (view space) before lighting (lit only)
 *   light       may change gSun (direct light scale) and gAO (ambient scale)
 *   post        may change outgoingLight
 *   fog: false  leaves the surface out of the haze
 */
function patch(mat, o, key) {
  mat.onBeforeCompile = (sh) => {
    for (const k in SHARED) sh.uniforms[k] = SHARED[k];
    if (o.uniforms) for (const k in o.uniforms) sh.uniforms[k] = o.uniforms[k];
    let v = sh.vertexShader;
    let f = sh.fragmentShader;
    v = rep(v, '#include <common>', `#include <common>\n${VERT_PARS}\n${o.vertexPars || ''}`);
    if (o.vertex) v = rep(v, '#include <begin_vertex>', `#include <begin_vertex>\n${o.vertex}`);
    v = rep(v, '#include <project_vertex>', `#include <project_vertex>\n${VERT_WPOS}\n${o.vertexEnd || ''}`);
    f = rep(f, '#include <common>', `#include <common>\n${FRAG_PARS}\n${o.fragmentPars || ''}`);
    if (mat.isMeshToonMaterial) f = rep(f, '#include <gradientmap_pars_fragment>', TOON_RAMP);
    if (o.albedo) f = rep(f, '#include <color_fragment>', `#include <color_fragment>\n${o.albedo}`);
    if (f.includes(LAMBERT_OUT)) {
      if (o.normal) f = rep(f, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal}`);
      f = f.replace(
        LAMBERT_OUT,
        `float gSun = sunVis(vWPos);
         float gAO = 1.0;
         ${o.light || ''}
         vec3 fill_ = uFillColor * max(dot(normal, normalize((viewMatrix * vec4(uFillDir, 0.0)).xyz)), 0.0) * BRDF_Lambert(diffuseColor.rgb);
         vec3 outgoingLight = reflectedLight.directDiffuse * gSun + (reflectedLight.indirectDiffuse + fill_) * gAO + totalEmissiveRadiance;
         ${o.post || ''}`,
      );
    } else {
      f = rep(f, BASIC_OUT, `${BASIC_OUT}\n${o.post || ''}`);
    }
    // additive surfaces fade out in the haze instead of taking its colour
    const fog = o.fog === false ? '' : o.fog === 'additive' ? 'gl_FragColor.rgb *= 1.0 - atmosAmount(vEye);' : 'gl_FragColor.rgb = atmosFogV(gl_FragColor.rgb, vEye);';
    f = rep(f, '#include <fog_fragment>', fog);
    const lite = liteOn ? '#define LITE\n' : '';
    sh.vertexShader = lite + v;
    sh.fragmentShader = lite + f;
  };
  mat.customProgramCacheKey = () => (liteOn ? key + ':lite' : key);
  if (typeof WeakRef !== 'undefined') PATCHED.push(new WeakRef(mat));
  return mat;
}

let autoKey = 0;

/**
 * Vertex-coloured lit surface. Models are cel shaded: the sun falls on them in bands.
 * `toon: false` gives plain smooth shading instead (the ground, grass and masonry, which are
 * large and gently curved, and would band in stripes). `flat: true` shades each face on its own.
 */
export function lit(o = {}) {
  const mat = new (o.toon === false ? THREE.MeshLambertMaterial : THREE.MeshToonMaterial)({
    vertexColors: o.vertexColors !== false,
    side: o.side || THREE.FrontSide,
    transparent: !!o.transparent,
  });
  mat.flatShading = o.flat === true;
  if (o.color !== undefined) mat.color.set(o.color);
  if (o.depthWrite === false) mat.depthWrite = false;
  return patch(mat, o, o.key || 'lit' + autoKey++);
}

/** Unlit surface whose colour is multiplied past 1.0 so it blooms. */
export function glow(o = {}) {
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: o.vertexColors !== false,
    side: o.side || THREE.FrontSide,
    transparent: !!o.transparent,
    depthWrite: o.depthWrite !== false,
    blending: o.blending || THREE.NormalBlending,
  });
  if (o.color !== undefined) mat.color.set(o.color);
  const power = (o.power === undefined ? 2 : o.power).toFixed(3);
  mat.userData.power = +power; // for the node previews (tools/lib/filmshot.mjs), which cannot run the shader
  mat.userData.hazed = o.fog !== false;
  return patch(mat, { ...o, post: `outgoingLight *= ${power};\n${o.post || ''}` }, o.key || 'glow' + autoKey++);
}

// ------------------------------------------------------------------ ink outlines

/** Ink outlines are drawn on their own camera layer, so the lowest graphics level can leave them out. */
export const INK_LAYER = 1;
const INK = 0x16111c;

/**
 * The line around a model: its back faces, pushed out along their normals and drawn dark. The
 * line keeps about the same width on screen, within limits, so near things are not swallowed by
 * it and far things do not lose it. Needs smooth normals: a flat-faced model gives `normal`, the
 * name of an attribute of its own that holds one direction a corner (declared in vertexPars).
 * o: width (1 = normal), tint (how much of the surface's own colour the line keeps; needs vertex
 * colours), box (true for unit boxes scaled per instance: corners are pushed diagonally so the
 * line is even on every side), behind (metres: the line is drawn as if it were that much further
 * off, so a figure made of many pieces covers the lines between them and keeps only the one round
 * the whole of it), steady (true: this wide whatever SHARED.uInk says), plus the usual vertex and
 * albedo hooks.
 */
export function ink(o = {}) {
  const tint = o.tint === undefined ? 0.5 : o.tint;
  const mat = new THREE.MeshBasicMaterial({ vertexColors: tint > 0, side: THREE.BackSide, color: 0xffffff });
  const w = (o.width === undefined ? 1 : o.width).toFixed(3);
  // Instances may be stretched differently along each axis (trunks, boulders); the push is worked
  // out so that it is the same distance in the world whichever way the surface faces.
  const dir = o.box ? 'sign(position) / sqrt(s2_)' : '(in_ / s2_) / max(length(in_ / sqrt(s2_)), 1e-5)';
  const push = /* glsl */ `
{
  vec4 iw_ = vec4(transformed, 1.0);
  vec3 in_ = normalize(${o.normal || 'normal'});
  vec3 s2_ = vec3(1.0);
  #ifdef USE_INSTANCING
    iw_ = instanceMatrix * iw_;
    s2_ = max(vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)), vec3(1e-8));
  #endif
  float id_ = length(ringBend((modelMatrix * iw_).xyz) - cameraPosition);
  transformed += ${dir} * (clamp(id_ * 0.0042, 0.016, 0.11) * ${w}${o.steady ? '' : ' * uInk'} / max(length(modelMatrix[0].xyz), 1e-4));
}
`;
  const c = new THREE.Color(o.color === undefined ? INK : o.color);
  const dark = `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
  const vertexEnd = o.behind
    ? `{
  vec4 far_ = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - ${o.behind.toFixed(3)}, 1.0);
  gl_Position.z = far_.z / far_.w * gl_Position.w;
}
`
    : '';
  mat.userData.inkW = +w; // for the node previews (tools/lib/filmshot.mjs), which cannot run the shader
  mat.userData.behind = o.behind || 0;
  mat.userData.steady = !!o.steady;
  const albedo = (o.albedo || '') + (tint > 0 ? `diffuseColor.rgb = mix(${dark}, diffuseColor.rgb * 0.22, ${tint.toFixed(2)});\n` : `diffuseColor.rgb = ${dark};\n`);
  return patch(mat, { uniforms: o.uniforms, vertexPars: o.vertexPars, vertex: (o.vertex || '') + push, vertexEnd, fragmentPars: o.fragmentPars, albedo }, 'ink:' + (o.key || autoKey++));
}

/**
 * Give a mesh its ink line: a second mesh of the same geometry (and, for instanced meshes, the
 * same instances), parented to it so it follows, hides and leaves the scene with it. `hull` is a
 * stand-in geometry for a faceted model, whose own normals would tear the line open at every edge.
 */
export function outline(mesh, mat, hull = null) {
  let o;
  const geo = hull || mesh.geometry;
  if (mesh.isInstancedMesh) {
    o = new THREE.InstancedMesh(geo, mat, 0);
    o.instanceMatrix = mesh.instanceMatrix;
    if (mesh.instanceColor) o.instanceColor = mesh.instanceColor;
    Object.defineProperty(o, 'count', { get: () => mesh.count, set() {} });
  } else o = new THREE.Mesh(geo, mat);
  o.layers.set(INK_LAYER);
  o.userData.ink = true;
  o.frustumCulled = mesh.frustumCulled;
  o.matrixAutoUpdate = false;
  mesh.add(o);
  return mesh;
}

// ------------------------------------------------------------------ reusable hook snippets

/** Merge hook sets: strings are concatenated, uniforms are merged, anything else is overwritten. */
export function hooks(...sets) {
  const out = {};
  for (const s of sets) {
    if (!s) continue;
    for (const k in s) {
      if (typeof s[k] === 'string' && typeof out[k] === 'string') out[k] += '\n' + s[k];
      else if (k === 'uniforms') out[k] = { ...(out[k] || {}), ...s[k] };
      else out[k] = s[k];
    }
  }
  return out;
}

/** Parts tagged with a glow weight (eyes, cores, runes) shine with their own vertex colour. See geo.js `part(..., { glow })`. */
export const GLOW_ATTR = {
  vertexPars: 'attribute float aGlow;\nvarying float vGlow;\n',
  vertex: 'vGlow = aGlow;\n',
  fragmentPars: 'varying float vGlow;\n',
  albedo: 'totalEmissiveRadiance += vColor.rgb * vGlow;\n',
};

/** Darkens the ambient light on anything close to the terrain, so props and creatures sit on the ground. */
export const CONTACT = { light: 'gAO *= 0.6 + 0.4 * smoothstep(0.0, 0.85, vWPos.y - groundH(vWPos.xz));\n' };

/**
 * Screen-door fade for anything that gets between the lens and the hero: solid from `far` metres
 * out, gone at `near`. Goes in the `albedo` hook.
 */
export const SEE_THROUGH = (near = 1.2, far = 4.2) => `
{
  float cd_ = length(vEye);
  if (cd_ < ${far.toFixed(2)} && ign(gl_FragCoord.xy) > (cd_ - ${near.toFixed(2)}) / ${(far - near).toFixed(2)}) discard;
}
`;

/** A soft light from the camera's side, so a figure standing in its own shadow is not a silhouette. */
export const HEADLIGHT = (strength = 1.2) => `outgoingLight += BRDF_Lambert(diffuseColor.rgb) * uFillColor * ${strength.toFixed(2)} * max(normal.z, 0.0);\n`;

/** A cool rim on the side facing away from the camera, so figures separate from the ground. */
export const RIM = (strength = 0.5, power = 3.0) => `
{
  float rim_ = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${power.toFixed(2)});
  outgoingLight += rim_ * ${strength.toFixed(3)} * (0.35 + 0.65 * gSun) * mix(uFogColor, vec3(1.0), 0.35) * (0.25 + diffuseColor.rgb);
}
`;

/** Push colours from a look into the shared uniforms. */
export function setAtmosphere(look) {
  const d = SHARED.uSunDir.value.fromArray(look.sun.dir).normalize();
  SHARED.uFogColor.value.set(look.fog.color);
  SHARED.uFogSun.value.set(look.fog.sun);
  SHARED.uFogParams.value.set(look.fog.density, look.fog.falloff, look.fog.base, look.fog.max);
  SHARED.uFillDir.value.set(-d.x, 0.35, -d.z).normalize();
  SHARED.uFillColor.value.set(look.fill.color).multiplyScalar(look.fill.intensity);
  SHARED.uCloudSh.value.set(look.clouds.shadow, 0.0035, look.clouds.speed * 1.2);
}
