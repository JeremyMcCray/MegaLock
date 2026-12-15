// Sky dome: gradient, sun, drifting clouds, stars. The horizon band uses the same haze colour
// the fog fades to, so distant ground melts into the sky instead of ending at an edge.

import * as THREE from 'three';
import { SHARED, ATMOS_GLSL, col, liteAware } from './gfx.js';

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position * 400.0 + cameraPosition, 1.0);
  gl_Position = p.xyww; // pinned to the far plane
}
`;

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uDisc;
uniform vec3 uSunCol;
uniform float uSunSize;
uniform vec4 uCloud;      // cover, softness, speed, scale
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uCloudGlow;
uniform float uStars;
${ATMOS_GLSL}

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float cloudField(vec2 uv) {
  float a = texture2D(uNoise, uv).r;
  float b = texture2D(uNoise, uv * 2.63 + vec2(0.31, 0.17)).g;
  float c = texture2D(uNoise, uv * 6.1 + vec2(0.07, 0.59)).g;
  return a * 0.58 + b * 0.3 + c * 0.12;
}

void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float sd = max(dot(d, uSunDir), 0.0);

  // gradient: haze at the horizon, through the mid tone, to the zenith
  vec3 haze = atmosColor(d);
  vec3 c = mix(uMid, uTop, smoothstep(0.08, 0.72, up));
  c = mix(haze, c, smoothstep(0.0, 0.3, up) * 0.96);
  // warm scatter around the sun
  c += uSunCol * (pow(sd, 9.0) * 0.22 + pow(sd, 48.0) * 0.35) * (0.35 + 0.65 * smoothstep(-0.05, 0.2, d.y));

  // stars, only where the sky is dark and clear
  if (uStars > 0.0) {
    vec3 sp = d * 150.0;
    vec3 ip = floor(sp);
    float h = hash3(ip);
    float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
    float star = step(0.992, h) * smoothstep(0.45, 0.05, length(fract(sp) - 0.5)) * tw;
    c += vec3(0.9, 0.85, 1.0) * star * uStars * smoothstep(0.1, 0.5, up) * 1.6;
  }

  // sun disc
  float disc = smoothstep(cos(uSunSize), cos(uSunSize * 0.82), dot(d, uSunDir));
  vec3 sunC = uDisc * disc;

  // clouds on a flat layer far overhead
  float cl = 0.0;
  if (uCloud.x > 0.0 && d.y > 0.01) {
    vec2 uv = d.xz / (d.y + 0.16) * uCloud.w + vec2(uTime * uCloud.z, uTime * uCloud.z * 0.37);
    float n = cloudField(uv);
    float edge = 1.0 - uCloud.x;
    cl = smoothstep(edge - uCloud.y, edge + uCloud.y, n);
    #ifdef LITE
      // thick parts are shaded, thin edges lit
      float lit = clamp(1.25 - cl * 0.7, 0.0, 1.0);
    #else
      // light comes from the sun side: compare with the field a step toward the sun
      vec2 toSun = normalize(uSunDir.xz + vec2(1e-4)) * 0.035;
      float n2 = cloudField(uv + toSun);
      float lit = clamp(0.62 + (n - n2) * 5.0, 0.0, 1.0);
    #endif
    lit = mix(lit, 1.0, pow(sd, 6.0) * 0.6);
    vec3 cc = mix(uCloudShade, uCloudLit, lit);
    cc += uSunCol * uCloudGlow * (pow(sd, 4.0) * 0.5 + 0.12) * (1.0 - cl * 0.6);
    // thin edges catch the sun
    cc += uSunCol * pow(sd, 14.0) * (1.0 - cl) * 1.4;
    float fade = smoothstep(0.01, 0.2, d.y);
    cl *= fade;
    cc = mix(haze, cc, 0.25 + 0.75 * fade);
    sunC *= 1.0 - cl * 0.92;
    c = mix(c, cc, cl * 0.94);
  }
  c += sunC;

  // below the horizon the dome is just haze (the terrain covers nearly all of it)
  c = mix(c, haze, smoothstep(0.0, -0.06, d.y));
  gl_FragColor = vec4(c, 1.0);
}
`;

export class Sky {
  constructor() {
    this.uniforms = {
      uTime: SHARED.uTime,
      uNoise: SHARED.uNoise,
      uSunDir: SHARED.uSunDir,
      uFogColor: SHARED.uFogColor,
      uFogSun: SHARED.uFogSun,
      uFogParams: SHARED.uFogParams,
      uTop: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uDisc: { value: new THREE.Color() },
      uSunCol: { value: new THREE.Color() },
      uSunSize: { value: 0.03 },
      uCloud: { value: new THREE.Vector4(0.5, 0.2, 0.004, 0.15) },
      uCloudLit: { value: new THREE.Color() },
      uCloudShade: { value: new THREE.Color() },
      uCloudGlow: { value: 0 },
      uStars: { value: 0 },
    };
    const mat = liteAware(new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
    }));
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), mat);
    this.mesh.frustumCulled = false;
    // after everything solid, so the dome is only shaded where the sky actually shows
    this.mesh.renderOrder = 1000;
    this.mesh.matrixAutoUpdate = false;
  }

  setLook(look) {
    const u = this.uniforms;
    u.uTop.value.set(look.sky.top);
    u.uMid.value.set(look.sky.mid);
    u.uDisc.value.set(look.sun.disc).multiplyScalar(look.sun.discPower);
    u.uSunCol.value.set(look.sun.color);
    u.uSunSize.value = look.sun.size;
    u.uCloud.value.set(look.clouds.cover, look.clouds.soft, look.clouds.speed, look.clouds.scale);
    u.uCloudLit.value.copy(col(look.clouds.lit)).multiplyScalar(look.clouds.bright || 1);
    u.uCloudShade.value.set(look.clouds.shade);
    u.uCloudGlow.value = look.clouds.glow;
    u.uStars.value = look.sky.stars;
  }
}
