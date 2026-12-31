// Frames of a hero film (src/cine) drawn in node, with no browser and no graphics card: the real
// film, stepped by the real director, on a stand-in for the game's renderer. Used by tools/film.mjs
// and tests/cine.test.mjs.
//
//   const show = await makeShow('zip', { width: 640, height: 360 });
//   show.to(3.2);                       run the film up to 3.2 s
//   writePng('out.png', show.draw());   and draw that frame
//
// draw() is a stand-in for the shaders in gfx.js, fx.js, sky.js and post.js: the same light, cel
// bands, haze, shadows, ink, glows, bloom and grade, worked out per pixel on one core. Blades of
// grass, drifting motes, the masonry's courses and wind in the trees are left out; ground, stone
// and rock take their main tones only. Everything placed, posed, framed or lettered is exact.

import * as THREE from 'three';
import { Cine } from '../../src/cine/director.js';
import { FX } from '../../src/fx.js';
import { Lighting } from '../../src/scene.js';
import { SHARED } from '../../src/gfx.js';

const sm = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ the film on a stand-in game

/** A 2D context and canvas that take any call and draw nothing: the layers are painted here instead. */
function blankCanvas(w, h) {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => ((t[k] = v), true) });
  return { width: w, height: h, getContext: () => ctx };
}

/** What Cine needs of the game (director.js). `sounds` lists what the film asked to be played. */
export function standIn(w = 640, h = 360) {
  const scene = new THREE.Scene();
  const fx = new FX(scene, blankCanvas(w, h));
  const sounds = [];
  return {
    scene,
    camera: new THREE.PerspectiveCamera(80, w / h, 0.1, 900),
    fx,
    lighting: new Lighting(scene),
    post: { hdr: true, fx: { speed: 0, hurt: 0, lowHp: 0, fade: 0 }, setLook() {} },
    audio: { play: (name, vol, pitch) => sounds.push([name, vol, pitch]), ctx: null },
    builder: null,
    viewHeight: h,
    sounds,
  };
}

/** The film of hero `id` (or `shorts/<id>`, a tall one), ready to be stepped and drawn. o: { width, height, skin, film (one not in films/index.js), calm }. */
export async function makeShow(id, o = {}) {
  const film = o.film || (await import(`../../src/cine/${id.includes('/') ? id : `films/${id}`}.js`)).default;
  const width = o.width || (film.tall ? 360 : 640);
  const height = o.height || (film.tall ? 640 : 360);
  const game = o.game || standIn(width, height);
  // the effects scatter their sparks with Math.random: seed it, so a frame comes out the same twice
  let s = 12345;
  const random = Math.random;
  const seeded = (fn) => {
    Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    try {
      return fn();
    } finally {
      Math.random = random;
    }
  };
  const cine = seeded(() => new Cine(game, film, { skin: o.skin || '', calm: o.calm }));
  for (let i = 0; i < 4 && cine.warm > 0; i++) seeded(() => cine.update(0));
  return {
    cine,
    game,
    film,
    length: cine.length,
    /** On by one frame of `dt`. False once the film is over. */
    step: (dt = 1 / 30) => seeded(() => cine.update(dt)),
    /** Run it up to `T` seconds. */
    to(T, dt = 1 / 30) {
      while (!cine.over && cine.T < T - 1e-6) this.step(Math.min(dt, T - cine.T));
      return this;
    },
    draw: (q) => seeded(() => drawFilm(cine, width, height, q)),
  };
}

// ------------------------------------------------------------------ the picture

const NOISE = SHARED.uNoise.value.image;
/** The game's noise texture at (u, v), channel c, 0..1. */
function noise(u, v, c) {
  const n = NOISE.width;
  let x = u * n - 0.5;
  let y = v * n - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  x -= x0;
  y -= y0;
  const m = n - 1;
  const at = (i, j) => NOISE.data[((j & m) * n + (i & m)) * 4 + c];
  return ((at(x0, y0) * (1 - x) + at(x0 + 1, y0) * x) * (1 - y) + (at(x0, y0 + 1) * (1 - x) + at(x0 + 1, y0 + 1) * x) * y) / 255;
}
const keyOf = (m) => (m.customProgramCacheKey ? String(m.customProgramCacheKey()) : '');
const instanced = (o) => o.isInstancedMesh;

// how a pixel is to be lit: which of the game's materials it came from
const KIND = { EMPTY: 0, TOON: 1, SMOOTH: 2, UNLIT: 3, INK: 4 };

/** `sticker`: { w, color }: what stands in front of flat artwork gets an even edge `w` hundredths of the height wide, and a shadow, as if cut out and stuck on (thumbs.mjs). */
export function drawFilm(cine, W, H, { ss = 1, shadows = true, sticker = null } = {}) {
  const w = Math.round(W * ss);
  const h = Math.round(H * ss);
  const N = w * h;
  const { scene, camera, fx, lighting } = cine.stage;
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const cam = camera.position;
  const VP = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const time = cine.T;

  // the buffers a pixel's surface is written to first, and lit from afterwards
  const depth = new Float32Array(N).fill(Infinity); // clip w: metres along the lens
  const kind = new Uint8Array(N);
  const bare = new Uint8Array(N); // 1: left out of the haze
  const alb = new Float32Array(N * 3);
  const nor = new Float32Array(N * 3);
  const emi = new Float32Array(N * 3);
  const rimK = new Float32Array(N); // strength of the rim light, and of the light from the lens
  const headK = new Float32Array(N);

  // ---------------------------------------------------------------- what is there
  const solid = [];
  const clear = [];
  scene.traverseVisible((o) => {
    if (o.isPoints || !o.isMesh || !o.geometry.attributes.position) return;
    if (o.userData.layer || o === fx.boltMesh || o === (cine.site && cine.site.sky.mesh)) return;
    if (o.isInstancedMesh && !o.count) return;
    const m = o.material;
    const key = keyOf(m);
    if (key.startsWith('grass') || key.startsWith('padring')) return;
    if (m.transparent) clear.push(o);
    else solid.push(o);
  });

  // ---------------------------------------------------------------- drawing triangles
  let P = new Float32Array(4 * 4096); // clip x, y, w and nothing
  let Q = new Float32Array(3 * 4096); // world
  let M = new Float32Array(3 * 4096); // normals
  const room = (n) => {
    if (P.length < n * 4) {
      P = new Float32Array(n * 4);
      Q = new Float32Array(n * 3);
      M = new Float32Array(n * 3);
    }
  };
  const e = VP.elements;
  const _m = new THREE.Matrix4();
  const _i = new THREE.Matrix4();
  const _n3 = new THREE.Matrix3();
  const _col = new THREE.Color();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(VP);
  const ball = new THREE.Sphere();

  /** Every copy of a mesh: calls fn(matrix, index) for those that may be in view. */
  const copies = (o, fn, all = false) => {
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const n = instanced(o) ? o.count : 1;
    for (let k = 0; k < n; k++) {
      if (instanced(o)) {
        o.getMatrixAt(k, _i);
        _m.multiplyMatrices(o.matrixWorld, _i);
      } else _m.copy(o.matrixWorld);
      if (!Number.isFinite(_m.elements[0] + _m.elements[13])) continue;
      ball.copy(g.boundingSphere).applyMatrix4(_m);
      ball.radius *= 1.1;
      if (!all && !frustum.intersectsSphere(ball)) continue;
      if (Math.hypot(ball.center.x - cam.x, ball.center.z - cam.z) > 60 && ball.radius < 0.6) continue; // pebbles far off
      fn(_m, k);
    }
  };

  /** Put a mesh's corners through its matrix, the ink line's pushed out along its normals. */
  const place = (g, m, push = 0, box = false) => {
    const A = g.attributes.position;
    const B = g.attributes.normal;
    const n = A.count;
    room(n);
    const me = m.elements;
    const pa = A.array;
    const st = A.isInterleavedBufferAttribute ? 0 : 3;
    _n3.getNormalMatrix(m);
    const ne = _n3.elements;
    for (let i = 0; i < n; i++) {
      let x = st ? pa[i * 3] : A.getX(i);
      let y = st ? pa[i * 3 + 1] : A.getY(i);
      let z = st ? pa[i * 3 + 2] : A.getZ(i);
      let a = 0;
      let b = 1;
      let c = 0;
      if (B) {
        a = B.array[i * 3];
        b = B.array[i * 3 + 1];
        c = B.array[i * 3 + 2];
        if (box) {
          a = Math.sign(x);
          b = Math.sign(y);
          c = Math.sign(z);
        }
        const nx = ne[0] * a + ne[3] * b + ne[6] * c;
        const ny = ne[1] * a + ne[4] * b + ne[7] * c;
        const nz = ne[2] * a + ne[5] * b + ne[8] * c;
        const l = Math.hypot(nx, ny, nz) || 1;
        a = nx / l;
        b = ny / l;
        c = nz / l;
      }
      M[i * 3] = a;
      M[i * 3 + 1] = b;
      M[i * 3 + 2] = c;
      let X = me[0] * x + me[4] * y + me[8] * z + me[12];
      let Y = me[1] * x + me[5] * y + me[9] * z + me[13];
      let Z = me[2] * x + me[6] * y + me[10] * z + me[14];
      if (push) {
        const d = Math.hypot(X - cam.x, Y - cam.y, Z - cam.z);
        const t = clamp(d * 0.0042, 0.016, 0.11) * push;
        X += a * t;
        Y += b * t;
        Z += c * t;
      }
      Q[i * 3] = X;
      Q[i * 3 + 1] = Y;
      Q[i * 3 + 2] = Z;
      const W4 = e[3] * X + e[7] * Y + e[11] * Z + e[15];
      P[i * 4] = e[0] * X + e[4] * Y + e[8] * Z + e[12];
      P[i * 4 + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13];
      P[i * 4 + 2] = W4;
    }
  };

  const NEAR = 0.1;
  /**
   * Fill a triangle given its corners in clip space. side: 1 front faces, -1 back faces, 0 both.
   * put(id, k0, k1, k2, w, front) is called for each pixel nearer than what is there, with how much of each corner it is.
   */
  const triangle = (ia, ib, ic, side, put, test = true) => {
    const wa = P[ia * 4 + 2];
    const wb = P[ib * 4 + 2];
    const wc = P[ic * 4 + 2];
    if (wa < NEAR && wb < NEAR && wc < NEAR) return;
    if (wa >= NEAR && wb >= NEAR && wc >= NEAR) {
      return scan(P[ia * 4], P[ia * 4 + 1], wa, 1, 0, 0, P[ib * 4], P[ib * 4 + 1], wb, 0, 1, 0, P[ic * 4], P[ic * 4 + 1], wc, 0, 0, 1, side, put, test);
    }
    // cut off what is behind the lens
    const v = [
      [P[ia * 4], P[ia * 4 + 1], wa, 1, 0, 0],
      [P[ib * 4], P[ib * 4 + 1], wb, 0, 1, 0],
      [P[ic * 4], P[ic * 4 + 1], wc, 0, 0, 1],
    ];
    const out = [];
    for (let i = 0; i < 3; i++) {
      const p = v[i];
      const q = v[(i + 1) % 3];
      if (p[2] >= NEAR) out.push(p);
      if (p[2] >= NEAR !== q[2] >= NEAR) {
        const k = (NEAR - p[2]) / (q[2] - p[2]);
        out.push(p.map((x, j) => x + (q[j] - x) * k));
      }
    }
    for (let i = 1; i + 1 < out.length; i++) scan(...out[0], ...out[i], ...out[i + 1], side, put, test);
  };
  let behind = 0; // metres further off than it is, for the depth test (gfx.js: ink)
  const scan = (ax, ay, aw, a0, a1, a2, bx, by, bw, b0, b1, b2, cx, cy, cw, c0, c1, c2, side, put, test) => {
    ax = (ax / aw * 0.5 + 0.5) * w;
    ay = (0.5 - ay / aw * 0.5) * h;
    bx = (bx / bw * 0.5 + 0.5) * w;
    by = (0.5 - by / bw * 0.5) * h;
    cx = (cx / cw * 0.5 + 0.5) * w;
    cy = (0.5 - cy / cw * 0.5) * h;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); // < 0 is anticlockwise as seen: a front face
    if (area === 0 || (side > 0 && area > 0) || (side < 0 && area < 0)) return;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (y0 > y1) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    if (x0 > x1) return;
    const inv = 1 / area;
    const ia = 1 / aw;
    const ib = 1 / bw;
    const ic = 1 / cw;
    // how much of a and b a pixel is, stepped along the row
    const da = (by - cy) * inv;
    const db = (cy - ay) * inv;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      const px = x0 + 0.5;
      let ka = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv;
      let kb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv;
      let id = y * w + x0;
      for (let x = x0; x <= x1; x++, id++, ka += da, kb += db) {
        const kc = 1 - ka - kb;
        if (ka < 0 || kb < 0 || kc < 0) continue;
        const z = 1 / (ka * ia + kb * ib + kc * ic);
        if (test && z + behind >= depth[id]) continue;
        const qa = ka * ia * z;
        const qb = kb * ib * z;
        const qc = kc * ic * z;
        put(id, qa * a0 + qb * b0 + qc * c0, qa * a1 + qb * b1 + qc * c1, qa * a2 + qb * b2 + qc * c2, z, area < 0);
      }
    }
  };

  // ---------------------------------------------------------------- the ground's own colours
  const site = cine.site;
  const lin = (u) => [u.value.r, u.value.g, u.value.b];
  const tu = site && site.tu;
  const su = site && site.su;
  const groundTone = (x, y, z, ny, out) => {
    const g = tu.uGround.value;
    const n0 = noise(x * 0.0041, z * 0.0041, 0);
    const n1 = noise(x * 0.0173 + 0.37, z * 0.0173 + 0.37, 1);
    const n2 = noise(x * 0.071 + 0.11, z * 0.071 + 0.11, 1);
    const n3 = noise(x * 0.31, z * 0.31, 2);
    const k1 = sm(0.36, 0.64, n1);
    const k3 = sm(0.5, 0.8, n0) * 0.8;
    const k2 = sm(0.56, 0.82, n2 * 0.65 + n1 * 0.35) * 0.65;
    const rock = sm(tu.uRockRange.value.x, tu.uRockRange.value.y, 1 - ny + (n2 - 0.5) * 0.08);
    const dirt = site.gridWorld ? sm(0.3, 0.75, site.gridAt(site.dirt, clamp(x, -199, 199), clamp(z, -199, 199)) + (n2 - 0.5) * 0.5) : 0;
    const rk = lin(tu.uRock);
    const face = rock > 0 ? 0.6 + 0.8 * noise((x + z) * 0.013, y * 0.03, 0) * (0.7 + 0.6 * noise((x - z) * 0.05, y * 0.11, 1)) : 1; // cliffs: marked along their height
    const dk = lin(tu.uDirt);
    const grass = cine.stage.builder === null ? 0.78 : 1; // blades standing on it darken the ground between them
    const cs = ['r', 'g', 'b'];
    for (let i = 0; i < 3; i++) {
      const q = cs[i];
      let v = g[0][q] + (g[1][q] - g[0][q]) * k1;
      v += (g[3][q] - v) * k3;
      v += (g[2][q] - v) * k2;
      v *= (0.84 + 0.32 * n3) * grass;
      v += (dk[i] * (0.8 + 0.4 * n3) - v) * dirt * 0.85;
      v += (rk[i] * face - v) * rock;
      out[i] = v;
    }
  };

  // ---------------------------------------------------------------- the solid things
  const tone = [0, 0, 0];
  const surface = (o) => {
    const mat = o.material;
    const g = o.geometry;
    const key = keyOf(mat);
    const ink = !!o.userData.ink;
    const idx = g.index ? g.index.array : null;
    const A = g.attributes;
    const C = mat.vertexColors && A.color ? A.color : null;
    const G = A.aGlow || null;
    const count = idx ? idx.length : A.position.count;
    const flat = !!mat.flatShading;
    const unlit = !!mat.isMeshBasicMaterial;
    const power = mat.userData.power || 1;
    const side = mat.side === THREE.DoubleSide ? 0 : mat.side === THREE.BackSide ? -1 : 1;
    const plain = !ink && unlit && !mat.userData.hazed ? 1 : 0; // glow({ fog: false }), or a material the game has not patched
    const what = ink ? KIND.INK : unlit ? KIND.UNLIT : mat.isMeshToonMaterial ? KIND.TOON : KIND.SMOOTH;
    const base = mat.color || { r: 1, g: 1, b: 1 };
    const own = mat.emissive || { r: 0, g: 0, b: 0 };
    const hero = key.startsWith('herofilm') || key.startsWith('filmprop');
    const terrain = key.startsWith('terrain');
    const stone = key.startsWith('stone') || key.startsWith('rock');
    const isBox = key === 'ink:stone' || key === 'ink:stone:lite';
    behind = (ink && mat.userData.behind) || 0;
    copies(o, (m, k) => {
      place(g, m, ink ? (mat.userData.inkW ?? 1) * (mat.userData.steady ? 1 : SHARED.uInk.value) : 0, isBox);
      let ir = base.r;
      let ig = base.g;
      let ib = base.b;
      if (instanced(o) && o.instanceColor) {
        o.getColorAt(k, _col);
        ir *= _col.r;
        ig *= _col.g;
        ib *= _col.b;
      }
      if (A.aInstCol) {
        ir *= A.aInstCol.getX(k);
        ig *= A.aInstCol.getY(k);
        ib *= A.aInstCol.getZ(k);
      }
      const st = A.aState && instanced(o) ? A.aState : null;
      const lit = st && st.getY(k) > 0 ? 1 : 0; // struck: drawn white
      const gold = st && st.getZ(k) > 0;
      if (stone) {
        const s = key.startsWith('rock') ? su.uRock : su.uStone;
        const v = lin(s);
        ir *= v[0];
        ig *= v[1];
        ib *= v[2];
      }
      const cov = stone ? su.uCover.value : null;
      for (let i = 0; i < count; i += 3) {
        const a = idx ? idx[i] : i;
        const b = idx ? idx[i + 1] : i + 1;
        const c = idx ? idx[i + 2] : i + 2;
        let fx0 = 0;
        let fy0 = 0;
        let fz0 = 0;
        if (flat || !A.normal) {
          const ux = Q[b * 3] - Q[a * 3];
          const uy = Q[b * 3 + 1] - Q[a * 3 + 1];
          const uz = Q[b * 3 + 2] - Q[a * 3 + 2];
          const vx = Q[c * 3] - Q[a * 3];
          const vy = Q[c * 3 + 1] - Q[a * 3 + 1];
          const vz = Q[c * 3 + 2] - Q[a * 3 + 2];
          fx0 = uy * vz - uz * vy;
          fy0 = uz * vx - ux * vz;
          fz0 = ux * vy - uy * vx;
          const l = Math.hypot(fx0, fy0, fz0) || 1;
          fx0 /= l;
          fy0 /= l;
          fz0 /= l;
        }
        triangle(a, b, c, side, (id, k0, k1, k2, z, front) => {
          depth[id] = z + behind;
          kind[id] = what;
          bare[id] = plain;
          const j = id * 3;
          let r = ir;
          let gg = ig;
          let bb = ib;
          if (C) {
            r *= C.getX(a) * k0 + C.getX(b) * k1 + C.getX(c) * k2;
            gg *= C.getY(a) * k0 + C.getY(b) * k1 + C.getY(c) * k2;
            bb *= C.getZ(a) * k0 + C.getZ(b) * k1 + C.getZ(c) * k2;
          }
          if (what === KIND.INK) {
            // the line keeps a little of the surface's colour (gfx.js: ink)
            const t = C ? 0.5 : 0;
            alb[j] = 0.0080 * (1 - t) + r * 0.22 * t;
            alb[j + 1] = 0.0056 * (1 - t) + gg * 0.22 * t;
            alb[j + 2] = 0.0116 * (1 - t) + bb * 0.22 * t;
            return;
          }
          let nx = fx0;
          let ny = fy0;
          let nz = fz0;
          if (!flat && A.normal) {
            nx = M[a * 3] * k0 + M[b * 3] * k1 + M[c * 3] * k2;
            ny = M[a * 3 + 1] * k0 + M[b * 3 + 1] * k1 + M[c * 3 + 1] * k2;
            nz = M[a * 3 + 2] * k0 + M[b * 3 + 2] * k1 + M[c * 3 + 2] * k2;
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l;
            ny /= l;
            nz /= l;
          }
          if (!front && side === 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          if (terrain) {
            groundTone(Q[a * 3] * k0 + Q[b * 3] * k1 + Q[c * 3] * k2, Q[a * 3 + 1] * k0 + Q[b * 3 + 1] * k1 + Q[c * 3 + 1] * k2, Q[a * 3 + 2] * k0 + Q[b * 3 + 2] * k1 + Q[c * 3 + 2] * k2, ny, tone);
            [r, gg, bb] = tone;
          } else if (stone && ny > 0.5) {
            const t = cov.w * 0.8;
            r += (cov.x - r) * t;
            gg += (cov.y - gg) * t;
            bb += (cov.z - bb) * t;
          }
          alb[j] = r;
          alb[j + 1] = gg;
          alb[j + 2] = bb;
          nor[j] = nx;
          nor[j + 1] = ny;
          nor[j + 2] = nz;
          if (unlit) {
            emi[j] = r * power;
            emi[j + 1] = gg * power;
            emi[j + 2] = bb * power;
            return;
          }
          const gl = G ? G.getX(a) * k0 + G.getX(b) * k1 + G.getX(c) * k2 : 0;
          emi[j] = r * gl + own.r * r + lit * 1.4;
          emi[j + 1] = gg * gl + own.g * gg + lit * 1.4;
          emi[j + 2] = bb * gl + own.b * bb + lit * 1.4;
          if (gold) {
            const f = Math.pow(1 - Math.abs(nx * (cam.x - Q[a * 3]) + ny * (cam.y - Q[a * 3 + 1]) + nz * (cam.z - Q[a * 3 + 2])) / (z || 1), 2);
            emi[j] += Math.max(0, f) * 1.1;
            emi[j + 1] += Math.max(0, f) * 0.7;
            emi[j + 2] += Math.max(0, f) * 0.15;
          }
          rimK[id] = hero ? 0.5 : terrain || stone ? 0 : 0.35;
          headK[id] = hero ? 1.1 : terrain || stone ? 0 : 0.6;
        });
      }
    });
  };
  for (const o of solid) surface(o);
  behind = 0;

  // ---------------------------------------------------------------- the sun's shadow
  const sun = SHARED.uSunDir.value;
  const sunL = lighting.sun;
  const SM = 1024;
  let shade = null;
  let SB = null;
  if (shadows && sunL.castShadow && sunL.intensity > 0.4) {
    // one map over the ground in front of the lens
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    let near = Infinity;
    for (let i = 0; i < N; i += 7) if (depth[i] < near) near = depth[i];
    const reach = clamp((Number.isFinite(near) ? near : 6) * 2.2, 7, 26);
    const mid = cam.clone().addScaledVector(fwd, reach * 0.85);
    const zx = Math.abs(sun.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(zx, sun).normalize();
    const up = new THREE.Vector3().crossVectors(sun, right);
    SB = { right, up, mid, k: SM / 2 / reach, reach };
    shade = new Float32Array(SM * SM).fill(-Infinity);
    const to = (i) => {
      const x = Q[i * 3] - mid.x;
      const y = Q[i * 3 + 1] - mid.y;
      const z = Q[i * 3 + 2] - mid.z;
      return [SM / 2 + (x * right.x + y * right.y + z * right.z) * SB.k, SM / 2 + (x * up.x + y * up.y + z * up.z) * SB.k, x * sun.x + y * sun.y + z * sun.z];
    };
    for (const o of solid) {
      if (!o.castShadow || o.userData.ink) continue;
      const g = o.geometry;
      const idx = g.index ? g.index.array : null;
      const count = idx ? idx.length : g.attributes.position.count;
      copies(
        o,
        (m) => {
          const dx = ball.center.x - mid.x;
          const dy = ball.center.y - mid.y;
          const dz = ball.center.z - mid.z;
          if (Math.abs(dx * right.x + dy * right.y + dz * right.z) > reach + ball.radius || Math.abs(dx * up.x + dy * up.y + dz * up.z) > reach + ball.radius) return;
          place(g, m);
          for (let i = 0; i < count; i += 3) {
            const [ax, ay, az] = to(idx ? idx[i] : i);
            const [bx, by, bz] = to(idx ? idx[i + 1] : i + 1);
            const [cx, cy, cz] = to(idx ? idx[i + 2] : i + 2);
            const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            if (Math.abs(area) < 1e-6) continue;
            const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
            const x1 = Math.min(SM - 1, Math.ceil(Math.max(ax, bx, cx)));
            const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
            const y1 = Math.min(SM - 1, Math.ceil(Math.max(ay, by, cy)));
            for (let y = y0; y <= y1; y++) {
              for (let x = x0; x <= x1; x++) {
                const ka = ((bx - x - 0.5) * (cy - y - 0.5) - (by - y - 0.5) * (cx - x - 0.5)) / area;
                const kb = ((cx - x - 0.5) * (ay - y - 0.5) - (cy - y - 0.5) * (ax - x - 0.5)) / area;
                const kc = 1 - ka - kb;
                if (ka < 0 || kb < 0 || kc < 0) continue;
                const d = az * ka + bz * kb + cz * kc;
                if (d > shade[y * SM + x]) shade[y * SM + x] = d;
              }
            }
          }
        },
        true,
      );
    }
  }
  const inShade = (x, y, z, nx, ny, nz) => {
    if (!shade) return 1;
    x += nx * 0.05 - SB.mid.x;
    y += ny * 0.05 - SB.mid.y;
    z += nz * 0.05 - SB.mid.z;
    const u = SM / 2 + (x * SB.right.x + y * SB.right.y + z * SB.right.z) * SB.k;
    const v = SM / 2 + (x * SB.up.x + y * SB.up.y + z * SB.up.z) * SB.k;
    const d = x * sun.x + y * sun.y + z * sun.z + 0.03;
    let s = 0;
    for (const [i, j] of [[0, 0], [1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]]) {
      const a = Math.floor(u + i);
      const b = Math.floor(v + j);
      if (a < 0 || b < 0 || a >= SM || b >= SM || shade[b * SM + a] <= d) s++;
    }
    return s / 5;
  };

  // ---------------------------------------------------------------- light, haze, sky
  const hdr = new Float32Array(N * 3);
  const PI = Math.PI;
  const fogC = SHARED.uFogColor.value;
  const fogS = SHARED.uFogSun.value;
  const fp = SHARED.uFogParams.value;
  const fillD = SHARED.uFillDir.value;
  const fillC = SHARED.uFillColor.value;
  const sunC = sunL.color.clone().multiplyScalar(sunL.intensity);
  const hs = lighting.hemi.color.clone().multiplyScalar(lighting.hemi.intensity);
  const hg = lighting.hemi.groundColor.clone().multiplyScalar(lighting.hemi.intensity);
  const fog = (y) => fp.x * Math.exp(-fp.y * clamp(cam.y - fp.z, -40, 600)) * (Math.abs(clamp(fp.y * y, -8, 8)) > 0.001 ? (1 - Math.exp(-clamp(fp.y * y, -8, 8))) / clamp(fp.y * y, -8, 8) : 1);
  const haze = (dx, dy, dz) => {
    const s = Math.pow(Math.max(0, dx * sun.x + dy * sun.y + dz * sun.z), 5);
    return [fogC.r + (fogS.r - fogC.r) * s, fogC.g + (fogS.g - fogC.g) * s, fogC.b + (fogS.b - fogC.b) * s];
  };
  const lamps = (cine.spots || []).filter((s) => s.on).map((s) => ({ s, d: new THREE.Vector3().subVectors(s.from, s.at).normalize(), c0: Math.cos(s.light.angle), c1: Math.cos(s.light.angle * (1 - s.light.penumbra)) }));
  const skyOn = site && site.sky.mesh.visible;
  const su2 = skyOn ? site.sky.uniforms : null;
  const lens = new THREE.Matrix4().copy(camera.projectionMatrixInverse);
  const le = lens.elements;
  const we = camera.matrixWorld.elements;
  const backdrop = cine.back.ops.length > 0;
  const hash = (x, y, z) => {
    const f = (v) => v - Math.floor(v);
    const a = f(x * 0.3183099 + 0.71) * 17;
    const b = f(y * 0.3183099 + 0.113) * 17;
    const c = f(z * 0.3183099 + 0.419) * 17;
    return f(a * b * c * (a + b + c));
  };
  const skyAt = (dx, dy, dz) => {
    const up = Math.max(0, dy);
    const sd = Math.max(0, dx * sun.x + dy * sun.y + dz * sun.z);
    const hz = haze(dx, dy, dz);
    const u = su2;
    const k1 = sm(0.08, 0.72, up);
    const k2 = sm(0, 0.3, up) * 0.96;
    const sc = (Math.pow(sd, 9) * 0.22 + Math.pow(sd, 48) * 0.35) * (0.35 + 0.65 * sm(-0.05, 0.2, dy));
    const cs = ['r', 'g', 'b'];
    let star = 0;
    if (u.uStars.value > 0) {
      const x = dx * 150;
      const y = dy * 150;
      const z = dz * 150;
      const q = hash(Math.floor(x), Math.floor(y), Math.floor(z));
      if (q > 0.992) star = sm(0.45, 0.05, Math.hypot(x - Math.floor(x) - 0.5, y - Math.floor(y) - 0.5, z - Math.floor(z) - 0.5)) * u.uStars.value * sm(0.1, 0.5, up) * 1.6;
    }
    let disc = sm(Math.cos(u.uSunSize.value), Math.cos(u.uSunSize.value * 0.82), dx * sun.x + dy * sun.y + dz * sun.z);
    let cl = 0;
    let lit = 0;
    const cv = u.uCloud.value;
    if (cv.x > 0 && dy > 0.01) {
      const px = (dx / (dy + 0.16)) * cv.w + time * cv.z;
      const pz = (dz / (dy + 0.16)) * cv.w + time * cv.z * 0.37;
      const field = (a, b) => noise(a, b, 0) * 0.58 + noise(a * 2.63 + 0.31, b * 2.63 + 0.17, 1) * 0.3 + noise(a * 6.1 + 0.07, b * 6.1 + 0.59, 1) * 0.12;
      const n = field(px, pz);
      cl = sm(1 - cv.x - cv.y, 1 - cv.x + cv.y, n);
      const l = Math.hypot(sun.x, sun.z) || 1;
      lit = clamp(0.62 + (n - field(px + (sun.x / l) * 0.035, pz + (sun.z / l) * 0.035)) * 5, 0, 1);
      cl *= sm(0.01, 0.2, dy);
      disc *= 1 - cl * 0.92;
    }
    return cs.map((q, i) => {
      let c = u.uMid.value[q] + (u.uTop.value[q] - u.uMid.value[q]) * k1;
      c = hz[i] + (c - hz[i]) * k2 + u.uSunCol.value[q] * sc + star;
      if (cl > 0) {
        const cc = u.uCloudShade.value[q] + (u.uCloudLit.value[q] - u.uCloudShade.value[q]) * lit + u.uSunCol.value[q] * u.uCloudGlow.value * (Math.pow(sd, 4) * 0.5 + 0.12) * (1 - cl * 0.6);
        c += (cc - c) * cl * 0.94;
      }
      c += u.uDisc.value[q] * disc;
      return c + (hz[i] - c) * sm(0, -0.06, dy);
    });
  };

  const viewZ = [we[8], we[9], we[10]];
  for (let y = 0; y < h; y++) {
    const ny = 1 - ((y + 0.5) / h) * 2;
    for (let x = 0; x < w; x++) {
      const nx = ((x + 0.5) / w) * 2 - 1;
      const id = y * w + x;
      const j = id * 3;
      // the ray through this pixel, in the world, one metre along the lens
      const vx = le[0] * nx + le[8] * 0 + le[12];
      const vy = le[5] * ny + le[13];
      const rx = we[0] * vx + we[4] * vy - we[8];
      const ry = we[1] * vx + we[5] * vy - we[9];
      const rz = we[2] * vx + we[6] * vy - we[10];
      const z = depth[id];
      if (z === Infinity) {
        if (skyOn && !backdrop) {
          const l = Math.hypot(rx, ry, rz);
          const c = skyAt(rx / l, ry / l, rz / l);
          hdr[j] = c[0];
          hdr[j + 1] = c[1];
          hdr[j + 2] = c[2];
        }
        continue;
      }
      const ex = rx * z;
      const ey = ry * z;
      const ez = rz * z;
      const X = cam.x + ex;
      const Y = cam.y + ey;
      const Z = cam.z + ez;
      const l = Math.hypot(ex, ey, ez) || 1;
      let r;
      let g;
      let b;
      const kd = kind[id];
      if (kd === KIND.UNLIT) {
        r = emi[j];
        g = emi[j + 1];
        b = emi[j + 2];
      } else if (kd === KIND.INK) {
        r = alb[j];
        g = alb[j + 1];
        b = alb[j + 2];
      } else {
        const ax = nor[j];
        const ay = nor[j + 1];
        const az = nor[j + 2];
        const dl = ax * sun.x + ay * sun.y + az * sun.z;
        let s = kd === KIND.TOON ? sm(-0.02, 0.1, dl) * (0.8 + 0.2 * sm(0.5, 0.62, dl)) * 0.95 : Math.max(0, dl);
        let vis = 1;
        if (site && site.ceil && cine.world) vis = clamp((Y - site.gridAt(site.ceil, clamp(X, -199, 199), clamp(Z, -199, 199))) / 2.5 + 1.12, 0, 1);
        if (s > 0) s *= inShade(X, Y, Z, ax, ay, az) * vis;
        const up = 0.5 * ay + 0.5;
        const fl = Math.max(0, ax * fillD.x + ay * fillD.y + az * fillD.z);
        const head = headK[id] * Math.max(0, ax * viewZ[0] + ay * viewZ[1] + az * viewZ[2]);
        let lr = 0;
        let lg = 0;
        let lb = 0;
        for (const q of lamps) {
          const px = q.s.from.x - X;
          const py = q.s.from.y - Y;
          const pz = q.s.from.z - Z;
          const pd = Math.hypot(px, py, pz) || 1;
          const cs = (px * q.d.x + py * q.d.y + pz * q.d.z) / pd;
          const cone = sm(q.c0, q.c1, cs);
          if (cone <= 0) continue;
          const dn = (ax * px + ay * py + az * pz) / pd;
          const f = ((kd === KIND.TOON ? sm(-0.02, 0.1, dn) * (0.8 + 0.2 * sm(0.5, 0.62, dn)) * 0.95 : Math.max(0, dn)) * cone * q.s.light.intensity) / pd;
          lr += q.s.color.r * f;
          lg += q.s.color.g * f;
          lb += q.s.color.b * f;
        }
        const ao = cine.world && kd !== KIND.SMOOTH ? 0.6 + 0.4 * sm(0, 0.85, Y - cine.ground(X, Z)) : 1;
        r = (alb[j] / PI) * (sunC.r * s + lr + (hg.r + (hs.r - hg.r) * up + fillC.r * fl) * ao + fillC.r * head) + emi[j];
        g = (alb[j + 1] / PI) * (sunC.g * s + lg + (hg.g + (hs.g - hg.g) * up + fillC.g * fl) * ao + fillC.g * head) + emi[j + 1];
        b = (alb[j + 2] / PI) * (sunC.b * s + lb + (hg.b + (hs.b - hg.b) * up + fillC.b * fl) * ao + fillC.b * head) + emi[j + 2];
        if (rimK[id]) {
          const f = Math.pow(1 - clamp(-(ax * ex + ay * ey + az * ez) / l, 0, 1), 2.6) * rimK[id] * (0.35 + 0.65 * vis);
          r += f * (fogC.r * 0.65 + 0.35) * (0.25 + alb[j]);
          g += f * (fogC.g * 0.65 + 0.35) * (0.25 + alb[j + 1]);
          b += f * (fogC.b * 0.65 + 0.35) * (0.25 + alb[j + 2]);
        }
      }
      const f = bare[id] ? 0 : (1 - Math.exp(-l * fog(ey))) * fp.w;
      const hz = haze(ex / l, ey / l, ez / l);
      hdr[j] = r + (hz[0] - r) * f;
      hdr[j + 1] = g + (hz[1] - g) * f;
      hdr[j + 2] = b + (hz[2] - b) * f;
    }
  }

  // ---------------------------------------------------------------- what is seen through: decals, beams, glows
  for (const o of clear) {
    const mat = o.material;
    const g = o.geometry;
    const A = g.attributes;
    const idx = g.index ? g.index.array : null;
    const count = idx ? idx.length : A.position.count;
    const dec = mat.userData.decal;
    const add = mat.blending === THREE.AdditiveBlending;
    const power = mat.userData.power || 1;
    const C = mat.vertexColors && A.color ? A.color : null;
    copies(o, (m, k) => {
      const flatOnGround = dec && dec.kind[0] === 'z';
      place(g, m);
      if (flatOnGround && cine.world) {
        // laid on the ground (fx.js: DECAL)
        const gx = cine.ground(m.elements[12], m.elements[14]);
        if (Math.abs(m.elements[13] - gx) < 1.3) {
          for (let i = 0; i < A.position.count; i++) {
            const X = Q[i * 3];
            const Z = Q[i * 3 + 2];
            const Y = cine.ground(X, Z) + (m.elements[13] - gx);
            P[i * 4] = e[0] * X + e[4] * Y + e[8] * Z + e[12];
            P[i * 4 + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13];
            P[i * 4 + 2] = e[3] * X + e[7] * Y + e[11] * Z + e[15];
          }
        }
      }
      _col.set(0xffffff);
      if (instanced(o) && o.instanceColor) o.getColorAt(k, _col);
      const r = _col.r * mat.color.r * power;
      const gg = _col.g * mat.color.g * power;
      const b = _col.b * mat.color.b * power;
      for (let i = 0; i < count; i += 3) {
        const a = idx ? idx[i] : i;
        const bb = idx ? idx[i + 1] : i + 1;
        const c = idx ? idx[i + 2] : i + 2;
        triangle(a, bb, c, mat.side === THREE.DoubleSide ? 0 : 1, (id, k0, k1, k2) => {
          let kk = 1;
          if (dec) {
            const lx = A.position.getX(a) * k0 + A.position.getX(bb) * k1 + A.position.getX(c) * k2;
            const ly = A.position.getY(a) * k0 + A.position.getY(bb) * k1 + A.position.getY(c) * k2;
            const lz = A.position.getZ(a) * k0 + A.position.getZ(bb) * k1 + A.position.getZ(c) * k2;
            kk = pattern(dec.kind, lx, ly, lz, time);
          }
          const j = id * 3;
          const cr = C ? C.getX(a) * k0 + C.getX(bb) * k1 + C.getX(c) * k2 : 1;
          const cg = C ? C.getY(a) * k0 + C.getY(bb) * k1 + C.getY(c) * k2 : 1;
          const cb = C ? C.getZ(a) * k0 + C.getZ(bb) * k1 + C.getZ(c) * k2 : 1;
          if (add) {
            const q = kk * (dec ? dec.opacity : 1);
            hdr[j] += r * cr * q;
            hdr[j + 1] += gg * cg * q;
            hdr[j + 2] += b * cb * q;
          } else {
            const own = C && C.itemSize === 4 ? C.getW(a) * k0 + C.getW(bb) * k1 + C.getW(c) * k2 : 1; // see-through corner by corner
            const q = clamp(kk * (dec ? dec.opacity : mat.opacity) * own, 0, 1);
            const s = dec ? 0.8 + 0.5 * kk : 1;
            hdr[j] += (r * cr * s - hdr[j]) * q;
            hdr[j + 1] += (gg * cg * s - hdr[j + 1]) * q;
            hdr[j + 2] += (b * cb * s - hdr[j + 2]) * q;
          }
        });
      }
    });
  }

  // ---------------------------------------------------------------- sparks, dust, lightning
  const uPx = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
  const sprite = (x, y, z, size, fn) => {
    const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (cw < 0.12) return;
    const sx = (((e[0] * x + e[4] * y + e[8] * z + e[12]) / cw) * 0.5 + 0.5) * w;
    const sy = (0.5 - ((e[1] * x + e[5] * y + e[9] * z + e[13]) / cw) * 0.5) * h;
    const R = Math.min(h * 0.25, (size * uPx) / cw) / 2;
    if (R < 0.3 || sx < -R || sy < -R || sx > w + R || sy > h + R) return;
    for (let py = Math.max(0, Math.floor(sy - R)); py <= Math.min(h - 1, Math.ceil(sy + R)); py++) {
      for (let px = Math.max(0, Math.floor(sx - R)); px <= Math.min(w - 1, Math.ceil(sx + R)); px++) {
        const id = py * w + px;
        if (depth[id] < cw) continue;
        const r = Math.hypot(px + 0.5 - sx, py + 0.5 - sy) / R;
        if (r < 1) fn(id * 3, r, (py + 0.5 - sy) / R);
      }
    }
  };
  const dustC = fx.dustU.uDust.value;
  for (let i = 0; i < fx.dLife.length; i++) {
    if (fx.dLife[i] <= 0) continue;
    const al = fx.dData[i * 2 + 1];
    sprite(fx.dPos[i * 3], fx.dPos[i * 3 + 1], fx.dPos[i * 3 + 2], fx.dData[i * 2], (j, r, v) => {
      const a = sm(1, 0.25, r) * al;
      const s = 0.8 - 0.15 * v;
      hdr[j] += (dustC.r * s - hdr[j]) * a;
      hdr[j + 1] += (dustC.g * s - hdr[j + 1]) * a;
      hdr[j + 2] += (dustC.b * s - hdr[j + 2]) * a;
    });
  }
  for (let i = 0; i < fx.pLife.length; i++) {
    if (fx.pLife[i] <= 0) continue;
    sprite(fx.pPos[i * 3], fx.pPos[i * 3 + 1], fx.pPos[i * 3 + 2], fx.pSize[i], (j, r) => {
      const a = sm(1, 0, r);
      const s = a * a * 1.4 + sm(0.35, 0, r) * 1.6;
      hdr[j] += fx.pCol[i * 3] * s;
      hdr[j + 1] += fx.pCol[i * 3 + 1] * s;
      hdr[j + 2] += fx.pCol[i * 3 + 2] * s;
    });
  }
  const segs = fx.boltMesh.geometry.drawRange.count / 6;
  for (let q = 0; q < segs && Number.isFinite(segs); q++) {
    room(4);
    for (let i = 0; i < 4; i++) {
      const X = fx.boltPos[q * 12 + i * 3];
      const Y = fx.boltPos[q * 12 + i * 3 + 1];
      const Z = fx.boltPos[q * 12 + i * 3 + 2];
      P[i * 4] = e[0] * X + e[4] * Y + e[8] * Z + e[12];
      P[i * 4 + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13];
      P[i * 4 + 2] = e[3] * X + e[7] * Y + e[11] * Z + e[15];
    }
    const U = [0, 1, 0, 1];
    for (const [a, b, c] of [[0, 1, 2], [1, 3, 2]])
      triangle(a, b, c, 0, (id, k0, k1, k2) => {
        const u = 1 - Math.abs((U[a] * k0 + U[b] * k1 + U[c] * k2) * 2 - 1);
        const s = Math.pow(u, 2) * 1.2 + sm(0.7, 1, u) * 3;
        const j = id * 3;
        hdr[j] += fx.boltCol[q * 12] * s;
        hdr[j + 1] += fx.boltCol[q * 12 + 1] * s;
        hdr[j + 2] += fx.boltCol[q * 12 + 2] * s;
      });
  }

  // ---------------------------------------------------------------- bloom, tone map, grade
  const G = cine.shown;
  bloom(hdr, w, h, G.threshold, G.bloom);
  const out = new Float32Array(N * 3); // display light, 0..1, linear
  const wide = w / h;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 3;
      const c = aces(hdr[j], hdr[j + 1], hdr[j + 2], G.exposure);
      const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      const r = Math.hypot(((x + 0.5) / w - 0.5) * wide, (y + 0.5) / h - 0.5);
      const v = sm(0.35, 1.05, r);
      for (let i = 0; i < 3; i++) out[j + i] = clamp(((l + (c[i] - l) * G.saturation - 0.5) * G.contrast + 0.5) * G.tint[i], 0, 1) * (1 - G.vignette * v * v);
    }
  }
  // flat artwork behind the figures: painted as itself, wherever nothing solid is
  const img = new Float32Array(N * 3);
  for (let i = 0; i < N * 3; i++) img[i] = enc(out[i]);
  if (backdrop) paintOps(img, w, h, cine.back.ops, (id) => depth[id] === Infinity);
  if (sticker) stick(img, w, h, (id) => depth[id] !== Infinity, sticker);
  for (const layer of cine.layers) paintOps(img, w, h, layer.ops, null);

  // down to size
  const rgba = Buffer.alloc(W * H * 4);
  const step = ss;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o4 = (y * W + x) * 4;
      for (let i = 0; i < 3; i++) {
        let s = 0;
        let n = 0;
        for (let b = Math.floor(y * step); b < Math.max(Math.floor(y * step) + 1, Math.floor((y + 1) * step)); b++)
          for (let a = Math.floor(x * step); a < Math.max(Math.floor(x * step) + 1, Math.floor((x + 1) * step)); a++) {
            s += img[(b * w + a) * 3 + i];
            n++;
          }
        rgba[o4 + i] = Math.round((255 * s) / n);
      }
      rgba[o4 + 3] = 255;
    }
  }
  return { w: W, h: H, rgba, depth };
}

const enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** ../../src/post.js: aces() */
function aces(r, g, b, exposure) {
  const k = exposure / 0.6;
  r *= k;
  g *= k;
  b *= k;
  const f = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const x = f(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const y = f(0.076 * r + 0.90834 * g + 0.01566 * b);
  const z = f(0.0284 * r + 0.13383 * g + 0.83777 * b);
  return [clamp(1.60475 * x - 0.53108 * y - 0.07367 * z, 0, 1), clamp(-0.10208 * x + 1.10813 * y - 0.00605 * z, 0, 1), clamp(-0.00327 * x - 0.07276 * y + 1.07602 * z, 0, 1)];
}

/** An even edge round everything `solid`, and the shadow of the lot on what is behind (drawFilm: sticker). */
function stick(img, w, h, solid, { w: wide = 1, color = 0xffffff }) {
  // how far every pixel is from the nearest solid one: down the picture, and back up it
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = solid(i) ? 0 : 1e6;
  const near = (i, j, by) => (d[j] + by < d[i] ? (d[i] = d[j] + by) : 0);
  for (const s of [1, -1]) {
    for (let q = 0; q < h; q++) {
      const y = s > 0 ? q : h - 1 - q;
      for (let r = 0; r < w; r++) {
        const x = s > 0 ? r : w - 1 - r;
        const i = y * w + x;
        if (x - s >= 0 && x - s < w) near(i, i - s, 1);
        if (y - s < 0 || y - s >= h) continue;
        near(i, i - s * w, 1);
        if (x > 0) near(i, i - s * w - 1, Math.SQRT2);
        if (x < w - 1) near(i, i - s * w + 1, Math.SQRT2);
      }
    }
  }
  const R = (wide * h) / 100;
  const [dx, dy] = [Math.round(R * 0.7), Math.round(R * 1.1)];
  const rgb = [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      const edge = clamp(R - d[i] + 0.5, 0, 1);
      const under = x >= dx && y >= dy ? clamp((R - d[i - dy * w - dx]) / (R * 0.5) + 1, 0, 1) * 0.42 : 0;
      for (let c = 0; c < 3; c++) img[i * 3 + c] = img[i * 3 + c] * (1 - under) * (1 - edge) + rgb[c] * edge;
    }
  }
}

/** Bright light spilling over: a wide blur of what is over the threshold, added back. */
function bloom(hdr, w, h, threshold, strength) {
  if (strength <= 0) return;
  const q = 4;
  const bw = Math.ceil(w / q);
  const bh = Math.ceil(h / q);
  const small = new Float32Array(bw * bh * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 3;
      const br = Math.max(hdr[j], hdr[j + 1], hdr[j + 2]);
      if (br <= threshold * 0.5) continue;
      const knee = threshold * 0.5;
      let s = clamp(br - threshold + knee, 0, 2 * knee);
      s = (s * s) / (4 * knee + 1e-4);
      const k = (Math.min(48, Math.max(s, br - threshold)) / br / (q * q)) * (1 / (1 + 0.12 * br));
      const b = (Math.floor(y / q) * bw + Math.floor(x / q)) * 3;
      small[b] += hdr[j] * k;
      small[b + 1] += hdr[j + 1] * k;
      small[b + 2] += hdr[j + 2] * k;
    }
  }
  const sum = new Float32Array(small.length);
  let src = small;
  for (const R of [1, 3, 8].map((v) => Math.max(1, Math.round((v * h) / 360)))) {
    src = blur(src, bw, bh, R);
    for (let i = 0; i < sum.length; i++) sum[i] += src[i];
  }
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + 0.5) / q - 0.5, 0, bh - 1.001);
    const y0 = Math.floor(fy);
    for (let x = 0; x < w; x++) {
      const fx = clamp((x + 0.5) / q - 0.5, 0, bw - 1.001);
      const x0 = Math.floor(fx);
      const a = fx - x0;
      const b = fy - y0;
      const j = (y * w + x) * 3;
      for (let i = 0; i < 3; i++) {
        const p = (y0 * bw + x0) * 3 + i;
        const down = y0 + 1 < bh ? bw * 3 : 0;
        const s = (sum[p] * (1 - a) + sum[p + 3] * a) * (1 - b) + (sum[p + down] * (1 - a) + sum[p + down + 3] * a) * b;
        hdr[j + i] += s * strength * 0.55;
      }
    }
  }
}
function blur(src, w, h, R) {
  let a = src;
  for (let pass = 0; pass < 2; pass++) {
    for (const [n, m, sn, sm2] of [[w, h, 3, w * 3], [h, w, w * 3, 3]]) {
      const out = new Float32Array(a.length);
      for (let j = 0; j < m; j++) {
        for (let i = 0; i < 3; i++) {
          let s = 0;
          const at = (k) => a[j * sm2 + clamp(k, 0, n - 1) * sn + i];
          for (let k = -R; k <= R; k++) s += at(k);
          for (let k = 0; k < n; k++) {
            out[j * sm2 + k * sn + i] = s / (2 * R + 1);
            s += at(k + R + 1) - at(k - R);
          }
        }
      }
      a = out;
    }
  }
  return a;
}

/** What each decal draws in its unit shape: fx.js's PATTERNS, in JavaScript. */
function pattern(kind, x, y, z, t) {
  const r = Math.hypot(x, z);
  if (kind === 'zdisc') return ((0.3 + 0.38 * r * r) * (0.8 + 0.2 * (0.5 + 0.5 * Math.sin(r * 16 + t * 3.2))) + sm(0.9, 0.975, r) * (1 - sm(0.985, 1, r)) * 1.3) * (1 - sm(0.985, 1, r));
  if (kind === 'zsoft') return (1 - sm(0.15, 1, r)) * (0.85 + 0.15 * Math.sin(r * 9 - t * 2));
  if (kind === 'zring') {
    const s = Math.max(0, Math.sin(clamp((r - 0.86) / 0.14, 0, 1) * 3.14159));
    return s ** 5 * 1.25 + s ** 1.3 * 0.28;
  }
  if (kind === 'zthick') {
    const k = clamp((r - 0.6) / 0.4, 0, 1);
    return (k * k * 0.9 + sm(0.82, 0.95, k) * 1.2) * (1 - sm(0.95, 1, k));
  }
  if (kind === 'slash') {
    const k = clamp((r - 0.55) / 0.45, 0, 1);
    const th = Math.abs(Math.atan2(z, x)) / 1.2;
    return Math.max(0, (k * k * k * 1.6 + sm(0.75, 1, k) * 0.8) * (1 - th * th) * (1 - sm(0.96, 1, k)));
  }
  if (kind === 'beam') return (1 - y) * (1 - y) * (0.6 + 0.4 * Math.sin(y * 9 - t * 2.5)) * 0.5;
  if (kind === 'dome') return 0.3 + sm(0.08, 0, y) * 0.6;
  const ax = Math.abs(x);
  if (kind === 'zlane') return Math.max(sm(0.82, 0.92, ax) * (1 - sm(0.96, 1, ax)), Math.min(1, sm(0.03, 0.012, z) + sm(0.97, 0.988, z)) * (1 - sm(0.96, 1, ax))) * 1.1 + 0.06;
  if (kind === 'zfill') return (0.7 + 0.5 * sm(0.75, 1, z)) * (1 - sm(0.88, 0.98, ax));
  if (kind === 'zice') return (0.55 + sm(0.45, 0.9, ax) * 0.55 + (0.5 + 0.5 * Math.sin(x * 2.5 - z * 46 + t * 1.6)) ** 14 * 0.4) * (1 - sm(0.9, 1, ax)) * sm(0, 0.015, z) * (1 - sm(0.985, 1, z));
  return 0.5;
}

// ------------------------------------------------------------------ flat artwork (src/cine/type.js), as the canvas paints it

function paintOps(img, w, h, ops, where) {
  const k = h / 100;
  const SUB = 3; // rows cut in three; along the row the cover is exact
  const cover = new Float32Array(w);
  const fill = (rows, y0, y1, color, to, alpha, lo, hi) => {
    const c = [16, 8, 0].map((s) => ((color >> s) & 255) / 255);
    const d = to === null ? null : [16, 8, 0].map((s) => ((to >> s) & 255) / 255);
    for (let y = y0; y <= y1; y++) {
      cover.fill(0);
      let a = w;
      let b = -1;
      for (let q = 0; q < SUB; q++) {
        for (const [x0, x1] of rows(y + (q + 0.5) / SUB)) {
          const s = Math.max(0, x0);
          const t = Math.min(w, x1);
          if (t <= s) continue;
          const i0 = Math.floor(s);
          const i1 = Math.min(w - 1, Math.floor(t));
          a = Math.min(a, i0);
          b = Math.max(b, i1);
          if (i0 === i1) cover[i0] += (t - s) / SUB;
          else {
            cover[i0] += (i0 + 1 - s) / SUB;
            for (let i = i0 + 1; i < i1; i++) cover[i] += 1 / SUB;
            cover[i1] += (t - i1) / SUB;
          }
        }
      }
      const g = d ? clamp((y + 0.5 - lo) / Math.max(1e-6, hi - lo), 0, 1) : 0;
      for (let x = a; x <= b; x++) {
        const id = y * w + x;
        if (cover[x] <= 0 || (where && !where(id))) continue;
        const v = Math.min(1, cover[x]) * alpha;
        for (let i = 0; i < 3; i++) img[id * 3 + i] += ((d ? c[i] + (d[i] - c[i]) * g : c[i]) - img[id * 3 + i]) * v;
      }
    }
  };
  for (const op of ops) {
    const pts = op.pts.map((p) => {
      const o = new Float64Array(p.length);
      for (let i = 0; i < p.length; i += 2) {
        o[i] = w / 2 + p[i] * k;
        o[i + 1] = h / 2 - p[i + 1] * k;
      }
      return o;
    });
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) for (let i = 1; i < p.length; i += 2) (lo = Math.min(lo, p[i])), (hi = Math.max(hi, p[i]));
    if (!Number.isFinite(lo + hi)) continue;
    if (op.line !== null && op.lineW > 0) {
      const R = op.lineW * k;
      const segs = [];
      for (const p of pts) for (let i = 0; i < p.length; i += 2) segs.push([p[i], p[i + 1], p[(i + 2) % p.length], p[(i + 3) % p.length]]);
      const rows = (y) => {
        const list = [];
        for (const [x0, y0, x1, y1] of segs) {
          if (y < Math.min(y0, y1) - R || y > Math.max(y0, y1) + R) continue;
          // a pill round the edge: its two round ends and the straight between
          let a = Infinity;
          let b = -Infinity;
          for (const [px, py] of [[x0, y0], [x1, y1]]) {
            const s = R * R - (y - py) ** 2;
            if (s > 0) {
              a = Math.min(a, px - Math.sqrt(s));
              b = Math.max(b, px + Math.sqrt(s));
            }
          }
          const l = Math.hypot(x1 - x0, y1 - y0);
          if (l > 1e-6) {
            const nx = (-(y1 - y0) / l) * R;
            const ny = ((x1 - x0) / l) * R;
            const quad = [x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny];
            for (let i = 0; i < 8; i += 2) {
              const ay = quad[i + 1];
              const by = quad[(i + 3) % 8];
              if (ay > y === by > y) continue;
              const x = quad[i] + ((quad[(i + 2) % 8] - quad[i]) * (y - ay)) / (by - ay);
              a = Math.min(a, x);
              b = Math.max(b, x);
            }
          }
          if (b > a) list.push([a, b]);
        }
        list.sort((p, q) => p[0] - q[0]);
        const out = [];
        for (const s of list) {
          const last = out[out.length - 1];
          if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
          else out.push(s.slice());
        }
        return out;
      };
      fill(rows, Math.max(0, Math.floor(lo - R)), Math.min(h - 1, Math.ceil(hi + R)), op.line, null, op.alpha, 0, 1);
    }
    const xs = [];
    const rows = (y) => {
      xs.length = 0;
      for (const p of pts) {
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const a = p[i + 1];
          const b = p[j + 1];
          if (a > y !== b > y) xs.push(p[i] + ((p[j] - p[i]) * (y - a)) / (b - a));
        }
      }
      xs.sort((a, b) => a - b);
      const out = [];
      for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
      return out;
    };
    fill(rows, Math.max(0, Math.floor(lo)), Math.min(h - 1, Math.ceil(hi)), op.color, op.to, op.alpha, lo, hi);
  }
}
