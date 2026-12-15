// Frame pipeline. The scene is drawn into a floating-point, multisampled target in linear light;
// bright pixels are spread into a bloom; one last pass tone maps, grades, vignettes and encodes
// for the screen. Without float render targets it falls back to drawing straight to the canvas.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// 13-tap downsample. The first step also keeps only what is brighter than the threshold and
// weights its taps by inverse brightness so one very hot pixel cannot flicker the whole bloom.
const DOWN = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uFirst;
uniform float uThreshold;
vec3 tap(float x, float y) {
  return min(texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb, vec3(48.0));
}
float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}
vec3 bright(vec3 c) {
  float br = max(c.r, max(c.g, c.b));
  float knee = uThreshold * 0.5;
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  return c * max(soft, br - uThreshold) / max(br, 1e-4);
}
void main() {
  vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0);
  vec3 d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0);
  vec3 g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0);
  vec3 j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
  vec3 o;
  if (uFirst > 0.5) {
    vec3 g0 = (j + k + l + m) * 0.25;
    vec3 g1 = (a + b + d + e) * 0.25;
    vec3 g2 = (b + c + e + f) * 0.25;
    vec3 g3 = (d + e + g + h) * 0.25;
    vec3 g4 = (e + f + h + i) * 0.25;
    float w0 = 0.5 / (1.0 + luma(g0));
    float w1 = 0.125 / (1.0 + luma(g1));
    float w2 = 0.125 / (1.0 + luma(g2));
    float w3 = 0.125 / (1.0 + luma(g3));
    float w4 = 0.125 / (1.0 + luma(g4));
    o = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
    o = bright(o);
  } else {
    o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// 3x3 tent upsample of the smaller level, added to the level being rebuilt.
const UP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform sampler2D tBase;
uniform vec2 uTexel;
uniform float uWeight;
void main() {
  vec2 t = uTexel;
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += (texture2D(tSrc, vUv + vec2(t.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(t.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, t.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  s += texture2D(tSrc, vUv + t).rgb + texture2D(tSrc, vUv - t).rgb + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv + vec2(-t.x, t.y)).rgb;
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + s * (uWeight / 16.0), 1.0);
}
`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uExposure;
uniform float uSaturation;
uniform float uContrast;
uniform vec3 uTint;
uniform float uVignette;
uniform float uSpeed;     // 0..1 streaking toward the screen edge at high speed
uniform float uHurt;      // 0..1 red pulse on taking damage
uniform float uLowHp;     // 0..1 steady red edge when close to dying
uniform vec4 uFlash;      // rgb + amount: full-screen colour kick (level up, dash)
uniform float uFade;      // 0..1 fade to black (stage change)
uniform float uTime;
uniform float uAspect;

// ACES filmic fit (Stephen Hill), the same curve three.js uses
vec3 rrtOdt(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 aces(vec3 c) {
  const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c *= uExposure / 0.6;
  c = inM * c;
  c = rrtOdt(c);
  c = outM * c;
  return clamp(c, 0.0, 1.0);
}
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
void main() {
  vec2 q = vUv - 0.5;
  vec2 qa = vec2(q.x * uAspect, q.y);
  float r = length(qa);
  vec3 c;
  if (uSpeed > 0.004) {
    // radial streaks: only the outer part of the frame, so the middle stays readable
    float amt = uSpeed * smoothstep(0.22, 0.95, r) * 0.06;
    float jit = ign(gl_FragCoord.xy) - 0.5;
    c = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float t = (float(i) + jit) / 6.0;
      vec2 uv = vUv - q * amt * t;
      c += texture2D(tScene, uv).rgb + texture2D(tBloom, uv).rgb * uBloom;
    }
    c /= 6.0;
  } else {
    c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom;
  }
  c = max(c, vec3(0.0));
  c = aces(c);

  // grade in display space
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation * (1.0 - 0.45 * uLowHp));
  c = (c - 0.5) * uContrast + 0.5;
  c *= uTint;
  c = clamp(c, 0.0, 1.0);

  // vignette
  float v = smoothstep(0.35, 1.05, r);
  c *= 1.0 - uVignette * v * v;
  // damage: a red edge that pulses on a hit and stays faintly while health is low
  float edge = smoothstep(0.5, 1.02, r);
  float red = max(uHurt, uLowHp * (0.42 + 0.14 * sin(uTime * 5.0)));
  c = mix(c, vec3(0.8, 0.05, 0.04) * (0.35 + 0.65 * l), red * edge * 0.62);
  c += uFlash.rgb * uFlash.a * (0.35 + 0.65 * edge);
  c *= 1.0 - uFade;

  // sRGB encode + a little noise so smooth sky gradients do not band
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0001)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (ign(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}
`;

const LEVELS = 6;

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    const gl = renderer.getContext();
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.samples = 4;
    this.bloomOn = true;
    this.width = 1;
    this.height = 1;
    this.exposure = 1;
    this.fx = { speed: 0, hurt: 0, lowHp: 0, fade: 0 };
    this.flash = new THREE.Vector4(1, 1, 1, 0);
    if (!this.hdr) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      return;
    }
    renderer.toneMapping = THREE.NoToneMapping;
    this.scene = this.makeTarget(this.samples, true);
    this.mips = [];
    this.ups = [];
    for (let i = 0; i < LEVELS; i++) {
      this.mips.push(this.makeTarget(0, false));
      if (i < LEVELS - 1) this.ups.push(this.makeTarget(0, false));
    }
    const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.downMat = mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uThreshold: { value: 1 } });
    this.upMat = mk(UP, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 } });
    this.finalMat = mk(FINAL, {
      tScene: { value: null },
      tBloom: { value: null },
      uBloom: { value: 0.4 },
      uExposure: { value: 1 },
      uSaturation: { value: 1 },
      uContrast: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uVignette: { value: 0.3 },
      uSpeed: { value: 0 },
      uHurt: { value: 0 },
      uLowHp: { value: 0 },
      uFlash: { value: this.flash },
      uFade: { value: 0 },
      uTime: { value: 0 },
      uAspect: { value: 1 },
    });
    this.quad = new FullScreenQuad(this.downMat);
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.black.needsUpdate = true;
    this.bloomStrength = 0.4;
  }

  makeTarget(samples, depth) {
    const t = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: depth,
      stencilBuffer: false,
      samples,
    });
    t.texture.generateMipmaps = false;
    return t;
  }

  /** samples: MSAA sample count for the scene target (0 turns it off). */
  setQuality(samples, bloom) {
    this.bloomOn = bloom;
    if (!this.hdr || samples === this.samples) return;
    this.samples = samples;
    this.scene.dispose();
    this.scene = this.makeTarget(samples, true);
    this.scene.setSize(this.width, this.height);
  }

  /** Size in device pixels. */
  setSize(w, h) {
    this.width = Math.max(2, Math.floor(w));
    this.height = Math.max(2, Math.floor(h));
    if (!this.hdr) return;
    this.scene.setSize(this.width, this.height);
    let mw = this.width;
    let mh = this.height;
    for (let i = 0; i < LEVELS; i++) {
      mw = Math.max(2, mw >> 1);
      mh = Math.max(2, mh >> 1);
      this.mips[i].setSize(mw, mh);
      if (i < LEVELS - 1) this.ups[i].setSize(mw, mh);
    }
    this.finalMat.uniforms.uAspect.value = this.width / this.height;
  }

  setLook(look) {
    this.exposure = look.exposure;
    if (!this.hdr) {
      this.renderer.toneMappingExposure = look.exposure;
      return;
    }
    const u = this.finalMat.uniforms;
    u.uExposure.value = look.exposure;
    u.uSaturation.value = look.grade.saturation;
    u.uContrast.value = look.grade.contrast;
    u.uTint.value.fromArray(look.grade.tint);
    u.uVignette.value = look.grade.vignette;
    this.bloomStrength = look.bloom.strength;
    this.downMat.uniforms.uThreshold.value = look.bloom.threshold;
  }

  render(scene, camera, time) {
    const r = this.renderer;
    if (!this.hdr) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      return;
    }
    r.setRenderTarget(this.scene);
    r.render(scene, camera);

    const q = this.quad;
    let bloomTex = this.black;
    if (this.bloomOn) {
      // down the chain
      const dm = this.downMat.uniforms;
      q.material = this.downMat;
      let src = this.scene;
      for (let i = 0; i < LEVELS; i++) {
        dm.tSrc.value = src.texture;
        dm.uTexel.value.set(1 / src.width, 1 / src.height);
        dm.uFirst.value = i === 0 ? 1 : 0;
        r.setRenderTarget(this.mips[i]);
        q.render(r);
        src = this.mips[i];
      }
      // and back up, adding each level to the next larger one
      const um = this.upMat.uniforms;
      q.material = this.upMat;
      let small = this.mips[LEVELS - 1];
      for (let i = LEVELS - 2; i >= 0; i--) {
        um.tSrc.value = small.texture;
        um.tBase.value = this.mips[i].texture;
        um.uTexel.value.set(1 / small.width, 1 / small.height);
        um.uWeight.value = 1.0;
        r.setRenderTarget(this.ups[i]);
        q.render(r);
        small = this.ups[i];
      }
      bloomTex = this.ups[0].texture;
    }

    const u = this.finalMat.uniforms;
    u.tScene.value = this.scene.texture;
    u.tBloom.value = bloomTex;
    u.uBloom.value = this.bloomOn ? this.bloomStrength / LEVELS : 0;
    u.uSpeed.value = this.fx.speed;
    u.uHurt.value = this.fx.hurt;
    u.uLowHp.value = this.fx.lowHp;
    u.uFade.value = this.fx.fade;
    u.uTime.value = time;
    q.material = this.finalMat;
    r.setRenderTarget(null);
    q.render(r);
  }
}
