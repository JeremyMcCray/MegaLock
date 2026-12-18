// Halo World's stage picture: what SceneBuilder (scene.js) does for a crater, done for a ring
// (ring.js). The map is a strip HALO.L metres round, so every grid here wraps across x; the
// shaders bend it all into the ring (gfx.js: ringBend). The builder's materials, uniforms and
// ground cover are shared; what is the ring's own is here: the baked maps, the terrain in chunks,
// the walls along its edges, props split into sectors (so the ones out of view can be culled), and
// the minimap strip.

import * as THREE from 'three';
import { mulberry32, clamp, lerp, smooth, makeNoise, TAU } from './util.js';
import { SHARED, lit, outline, makeCeilTexture, setAtmosphere, setRing, RING } from './gfx.js';
import { ringLookFor } from './look.js';
import { HALO } from './ring.js';
import { MAX_KICK, KICK_REACH, SCATTER_RULES, scatterModel, treeModels } from './scene.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _n = { x: 0, y: 1, z: 0 };

const CHUNK = 24; // terrain cells round the ring per mesh (60 m)
const SECTORS = 11; // props are split into this many stretches of the ring (240 m each)
const SECTOR_L = HALO.L / SECTORS;
const SCATTER_MORE = 2.2; // ground cover per crater's worth: the strip has about three times the room

// the walls: brushed alloy in panels, seams between them, strips of light under the crown
const WALL = {
  vertexPars: 'varying vec3 vWallN;\n',
  vertex: 'vWallN = normal;\n',
  fragmentPars: 'varying vec3 vWallN;\nuniform vec3 uWallA;\nuniform vec3 uWallB;\nuniform vec3 uWallGlow;\nuniform float uWallTop;\n',
  albedo: /* glsl */ `
{
  vec3 n = normalize(vWallN);
  vec2 q = abs(n.y) > 0.5 ? vWPos.xz : vec2(abs(n.x) > 0.5 ? vWPos.z : vWPos.x, vWPos.y);
  vec2 cell = vec2(12.0, 8.0);
  vec2 id = floor(q / cell);
  vec2 f = fract(q / cell);
  float pn = texture2D(uNoise, id * vec2(0.071, 0.113) + 0.17).g;
  vec3 c = mix(uWallB, uWallA, smoothstep(0.3, 0.7, pn));
  float seam = max(smoothstep(0.03, 0.0, min(f.x, 1.0 - f.x)), smoothstep(0.04, 0.0, min(f.y, 1.0 - f.y)));
  c *= 1.0 - 0.4 * seam;
  c *= 0.97 + 0.06 * texture2D(uNoise, q * 0.09).b;
  // weathering at the foot, where the ground meets it
  c *= 0.72 + 0.28 * smoothstep(26.0, 52.0, vWPos.y);
  float side = 1.0 - step(0.5, abs(n.y));
  float line = smoothstep(0.55, 0.0, abs(vWPos.y - (uWallTop - 10.5))) * side;
  float strip = smoothstep(0.1, 0.0, abs(f.y - 0.5)) * step(0.78, pn) * side * smoothstep(30.0, 40.0, vWPos.y);
  diffuseColor.rgb *= c;
  totalEmissiveRadiance += uWallGlow * (line * 1.8 + strip * 0.7) * (0.85 + 0.15 * sin(uTime * 1.5 + vWPos.x * 0.02));
}
`,
};

let wallMat = null;
const wallU = {
  uWallA: { value: new THREE.Color() },
  uWallB: { value: new THREE.Color() },
  uWallGlow: { value: new THREE.Color() },
  uWallTop: { value: HALO.WALL_TOP },
};

/** Build a ring stage's picture into the builder (in place of SceneBuilder.build). */
export function buildRing(b, world) {
  b.dispose();
  const look = (b.look = ringLookFor(world.theme));
  setAtmosphere(look);
  // cloud shadows repeat a whole number of times round the ring, so they meet themselves at the start line
  const cs = SHARED.uCloudSh.value;
  cs.y = Math.max(1, Math.round(world.L * cs.y)) / world.L;
  b.sky.setLook(look);
  b.setUniforms(world, look);
  bake(b, world, look);
  wallU.uWallA.value.set(look.wall.a);
  wallU.uWallB.value.set(look.wall.b);
  wallU.uWallGlow.value.set(look.wall.glow).multiplyScalar(1.6);
  if (!wallMat) wallMat = lit({ key: 'ringwall', toon: false, uniforms: wallU, ...WALL });
  const g = (b.group = new THREE.Group());
  b.scene.add(g);
  terrain(b, world, g);
  const sectors = sectorsOf(world);
  const treeShapes = treeModels(look.trees, mulberry32(world.seed + 40));
  sectors.forEach((sec, i) => {
    const fw = { seed: world.seed + i * 101, boxes: sec.boxes };
    g.add(b.boxes(fw));
    g.add(b.rocks(fw));
    trees(b, sec.boxes, treeShapes, look, mulberry32(world.seed + 31 + i), g);
  });
  b.pads(world, g);
  b.ringScatter = scatter(b, world, look, g);
  b.grass(look, g);
  b.motes(look, g);
  b.ringKickAt = null;
  setRing(world.R, world.L, HALO.PLAY_HALF);
  return g;
}

/** Each frame, before drawing: the ramp markings nearest the camera, and ground cover only where it can show. */
export function ringFrame(b, world, camera) {
  if (!RING.on || !b.group) return;
  const cx = camera.position.x;
  // the terrain shader marks at most MAX_KICK ramps: give it the nearest (in the map's own lap, as the terrain is)
  if (b.ringKickAt === null || Math.abs(world.wrapDx(cx - b.ringKickAt)) > 12) {
    b.ringKickAt = cx;
    const near = world.kickers
      .map((k) => ({ k, d: Math.abs(world.wrapDx(k.x - cx)) + Math.abs(k.z) * 0.1 }))
      .sort((a, c) => a.d - c.d)
      .slice(0, MAX_KICK);
    const tu = b.tu;
    for (let i = 0; i < MAX_KICK; i++) {
      const k = near[i] && near[i].k;
      if (k) {
        tu.uKick.value[i].set(k.x, k.z, Math.cos(k.ang), Math.sin(k.ang));
        tu.uKickDim.value[i].set(k.len, k.width);
      } else tu.uKick.value[i].set(1e5, 1e5, 1, 0);
    }
  }
  // a stretch of ground cover out past where its pieces have shrunk away is not drawn at all
  for (const m of b.ringScatter || []) m.visible = Math.abs(world.wrapDx(m.userData.mid - cx)) < SECTOR_L / 2 + 110;
}

// ------------------------------------------------------------------ baked maps

/** Bilinear read of one of the map grids at any lap. */
function gridAt(world, arr, x, z) {
  const nx = world.nx;
  const c = world.cell;
  let gx = x / c;
  gx -= nx * Math.floor(gx / nx);
  const gz = clamp((z + world.ZH) / c, 0, world.nz - 1.001);
  let i = Math.floor(gx);
  if (i >= nx) i = 0;
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const i1 = i + 1 === nx ? 0 : i + 1;
  const k = j * nx;
  return lerp(lerp(arr[k + i], arr[k + i1], fx), lerp(arr[k + nx + i], arr[k + nx + i1], fx), fz);
}

/** The middle of the trail that runs all the way round: a wobble that repeats exactly once a lap. */
function trailZ(world, x) {
  const t = (x / world.L) * TAU;
  const ph = (world.seed % 97) * 0.37;
  return Math.sin(t * 3 + ph) * 14 + Math.sin(t * 7 + ph * 2.1) * 7 + Math.sin(t * 17 + ph * 0.6) * 3;
}

/**
 * Per map cell, as SceneBuilder.bake: the height the eye sees, how high the sun's shadow reaches
 * (the walls throw one too), where the soil is bare, where grass may grow. Leaves the same fields
 * on the builder that its own bake does.
 */
function bake(b, world, look) {
  const nx = world.nx;
  const nz = world.nz;
  const c = world.cell;
  const ZH = world.ZH;
  const N = nx * nz;
  const P = HALO.PLAY_HALF;
  const R0 = P - HALO.RIM;
  b.gridWorld = world;
  const vis = (b.vis = new Float32Array(world.heights));

  // --- past the boundary the collision surface keeps climbing: draw a ledge at the foot of the wall
  const SAFE = P + 0.75;
  const ledge = (SAFE - R0) ** 2 * 0.22 + 1.2;
  for (let j = 0; j < nz; j++) {
    const az = Math.abs(-ZH + j * c);
    if (az <= SAFE) continue;
    const q = (az - R0) ** 2 * 0.22;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      vis[k] = vis[k] - q + Math.min(q, ledge);
    }
  }

  // --- sun ceiling: march from every cell toward the sun; the walls stop the march at their top
  const ceil = (b.ceil = new Float32Array(N));
  const sd = look.sun.dir;
  const hl = Math.hypot(sd[0], sd[2]);
  const dx = sd[0] / hl;
  const dz = sd[2] / hl;
  const tanE = sd[1] / hl;
  let maxH = HALO.WALL_TOP;
  for (let k = 0; k < N; k++) if (vis[k] > maxH) maxH = vis[k];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = i * c;
      const z = -ZH + j * c;
      let best = vis[k];
      for (let t = c; ; t += c) {
        const drop = t * tanE;
        if (maxH - drop <= best) break;
        const sz = z + dz * t;
        if (Math.abs(sz) >= HALO.WALL) {
          best = Math.max(best, HALO.WALL_TOP - drop);
          break;
        }
        const h = gridAt(world, vis, x + dx * t, sz) - drop;
        if (h > best) best = h;
      }
      ceil[k] = best;
    }
  }
  b.ceilTex = makeCeilTexture(ceil, vis, nx, nz, true);
  SHARED.uSunCeil.value = b.ceilTex;
  SHARED.uCeilMap.value.set(1 / (c * nx), 0.5 / nx, 2.5);
  SHARED.uCeilUV.value.set(1 / (c * nx), 1 / (c * nz), 0.5 / nx, (ZH / c + 0.5) / nz);

  // --- bare soil: around masonry, at points of interest, along the trail round the ring
  const dirt = (b.dirt = new Float32Array(N));
  const ao = new Float32Array(N).fill(1);
  const rect = (x0, x1, z0, z1, reach, value, shade) => {
    const mx = (x0 + x1) / 2;
    world.cells(mx, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + reach + c, (k, ox, oz) => {
      const x = mx + ox;
      const z = (z0 + z1) / 2 + oz;
      const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
      const v = value * (1 - smooth(clamp(d / reach, 0, 1)));
      if (v > dirt[k]) dirt[k] = v;
      if (shade) ao[k] = Math.min(ao[k], 1 - shade * (1 - smooth(clamp(d / 3, 0, 1))));
    });
  };
  for (const bx of world.boxes) {
    if (bx.type === 'trunk') {
      rect(bx.minX, bx.maxX, bx.minZ, bx.maxZ, 2.2, 0.3, 0.16);
      continue;
    }
    const tall = bx.maxY - (bx.minY + (bx.type === 'rock' ? 2 : 3));
    if (bx.type === 'rock') rect(bx.minX, bx.maxX, bx.minZ, bx.maxZ, 2.4, 0.7, 0.2);
    else rect(bx.minX, bx.maxX, bx.minZ, bx.maxZ, 4.5, 1, tall > 1 ? 0.3 : 0.12);
  }
  const siteDirt = { charge: 5.5, peddler: 4.5, challenge: 4.5, magnet: 3, greed: 3, idol: 3, chest: 2.4, statue: 1.6 };
  for (const s of world.sites) {
    const r = siteDirt[s.type];
    if (r && !s.high) rect(s.x, s.x, s.z, s.z, r, 0.95, 0);
  }
  for (const gs of world.gateSites) rect(gs.x, gs.x, gs.z, gs.z, 8, 0.95, 0);
  for (const p of world.pads) rect(p.x, p.x, p.z, p.z, 3.4, 1, 0);
  // the start line: packed earth right across, under the band of light
  for (let z = -P; z <= P; z += 6) rect(-5, 5, z, z + 6, 2.5, 0.95, 0);
  // the trail round the ring, and short spurs off it to the places worth a detour
  for (let x = 0; x < world.L; x += 1.5) {
    const z = trailZ(world, x);
    rect(x, x, z, z, 2.9, 0.78, 0);
  }
  for (const s of [...world.sites.filter((s) => ['charge', 'peddler', 'challenge'].includes(s.type)), ...world.gateSites]) {
    const z0 = trailZ(world, s.x);
    const n = Math.ceil(Math.abs(s.z - z0) / 1.5);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0;
      rect(s.x + Math.sin(t * Math.PI) * 3, s.x + Math.sin(t * Math.PI) * 3, lerp(z0, s.z, t), lerp(z0, s.z, t), 2.6, 0.72, 0);
    }
  }

  // --- hollows hold less sky light
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let sum = 0;
      let cnt = 0;
      for (let dj = -3; dj <= 3; dj += 3) {
        for (let di = -3; di <= 3; di += 3) {
          if (!di && !dj) continue;
          const jj = clamp(j + dj, 0, nz - 1);
          sum += vis[jj * nx + world.col(i + di)];
          cnt++;
        }
      }
      ao[k] *= clamp(1 - Math.max(0, sum / cnt - vis[k]) * 0.05, 0.58, 1);
    }
  }

  // --- where grass may grow: soil, not too steep, off the ramps, off the rim
  const cover = (b.cover = new Float32Array(N));
  const rim = (b.rim = new Float32Array(N));
  const nrm = (b.nrm = new Float32Array(N * 3));
  const t = look.terrain;
  for (let j = 0; j < nz; j++) {
    const jd = Math.max(j - 1, 0);
    const ju = Math.min(j + 1, nz - 1);
    const az = Math.abs(-ZH + j * c);
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const nxv = (vis[j * nx + world.col(i - 1)] - vis[j * nx + world.col(i + 1)]) / (2 * c);
      const nzv = (vis[jd * nx + i] - vis[ju * nx + i]) / ((ju - jd) * c);
      const l = Math.hypot(nxv, 1, nzv);
      nrm[k * 3] = nxv / l;
      nrm[k * 3 + 1] = 1 / l;
      nrm[k * 3 + 2] = nzv / l;
      rim[k] = smooth(clamp((az - R0 - 1) / 11, 0, 1));
      const steep = smooth(clamp((1 - 1 / l - t.rockStart * 0.75) / (t.rockEnd * 0.9 - t.rockStart * 0.75), 0, 1));
      cover[k] = clamp((1 - smooth(clamp((dirt[k] - 0.25) / 0.35, 0, 1))) * (1 - steep) * (1 - rim[k]), 0, 1);
    }
  }
  for (const kk of world.kickers) {
    const ca = Math.cos(kk.ang);
    const sa = Math.sin(kk.ang);
    world.cells(kk.x, kk.z, kk.len / 2 + kk.width / 2, (k, x, z) => {
      const u = x * ca + z * sa + kk.len / 2;
      const v = -x * sa + z * ca;
      if (u > -1.5 && u < kk.len + 1.5 && Math.abs(v) < kk.width / 2 + 1.5) cover[k] = 0;
    });
  }
  b.ao = ao;

  const md = new Uint8Array(N * 4);
  for (let k = 0; k < N; k++) {
    md[k * 4] = Math.round(dirt[k] * 255);
    md[k * 4 + 1] = Math.round(cover[k] * 255);
    md[k * 4 + 2] = Math.round(ao[k] * 255);
    md[k * 4 + 3] = 255;
  }
  const mt = (b.maskTex = new THREE.DataTexture(md, nx, nz, THREE.RGBAFormat));
  mt.magFilter = mt.minFilter = THREE.LinearFilter;
  mt.wrapS = THREE.RepeatWrapping;
  mt.needsUpdate = true;
  b.gu.uMaskTex.value = mt;
}

// ------------------------------------------------------------------ terrain and walls

/** The ground, in chunks round the ring, each with its stretch of the two walls. */
function terrain(b, world, group) {
  const nx = world.nx;
  const nz = world.nz;
  const c = world.cell;
  const ZH = world.ZH;
  const vis = b.vis;
  const reach = (KICK_REACH + c * 1.5) ** 2;
  const W = CHUNK + 1;
  for (let i0 = 0; i0 < nx; i0 += CHUNK) {
    const pos = new Float32Array(W * nz * 3);
    const nrm = new Float32Array(W * nz * 3);
    const mask = new Float32Array(W * nz * 4);
    const x0 = i0 * c;
    const kicks = world.kickers.filter((kk) => Math.abs(world.wrapDx(kk.x - (x0 + (CHUNK * c) / 2))) < CHUNK * c);
    for (let j = 0; j < nz; j++) {
      for (let ci = 0; ci < W; ci++) {
        const v = j * W + ci;
        const k = j * nx + world.col(i0 + ci);
        const x = (i0 + ci) * c;
        const z = -ZH + j * c;
        pos[v * 3] = x;
        pos[v * 3 + 1] = vis[k];
        pos[v * 3 + 2] = z;
        nrm[v * 3] = b.nrm[k * 3];
        nrm[v * 3 + 1] = b.nrm[k * 3 + 1];
        nrm[v * 3 + 2] = b.nrm[k * 3 + 2];
        mask[v * 4] = b.dirt[k];
        mask[v * 4 + 1] = b.ao[k];
        mask[v * 4 + 2] = b.rim[k];
        mask[v * 4 + 3] = kicks.some((kk) => world.wrapDx(x - kk.x) ** 2 + (z - kk.z) ** 2 < reach) ? 1 : 0;
      }
    }
    // same split as RingWorld.heightAt: the diagonal runs from b to c
    const idx = new Uint16Array(CHUNK * (nz - 1) * 6);
    let o = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let ci = 0; ci < CHUNK; ci++) {
        const a = j * W + ci;
        idx[o++] = a;
        idx[o++] = a + W;
        idx[o++] = a + 1;
        idx[o++] = a + 1;
        idx[o++] = a + W;
        idx[o++] = a + W + 1;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('aMask', new THREE.BufferAttribute(mask, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(geo, b.mats.terrain);
    mesh.receiveShadow = true;
    group.add(mesh);
    group.add(walls(x0, x0 + CHUNK * c));
  }
}

/** Both walls along one stretch of the ring: the face, a crown with a lip, a top, buttresses. */
function walls(x0, x1) {
  const pos = [];
  const nrm = [];
  const col = [];
  const quad = (a, b2, c2, d, n, k) => {
    // wind it so its front faces along n
    const ux = b2[0] - a[0];
    const uy = b2[1] - a[1];
    const uz = b2[2] - a[2];
    const vx = c2[0] - a[0];
    const vy = c2[1] - a[1];
    const vz = c2[2] - a[2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
    const tri = flip ? [a, c2, b2, a, d, c2] : [a, b2, c2, a, c2, d];
    for (const p of tri) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(n[0], n[1], n[2]);
      col.push(k, k, k);
    }
  };
  const W = HALO.WALL;
  const T = HALO.WALL_TOP;
  const foot = 6;
  const lip = 2.5;
  const crown = 8;
  const back = 10;
  for (const s of [-1, 1]) {
    const inN = [0, 0, -s];
    // the face, up to the crown
    quad([x0, foot, s * W], [x1, foot, s * W], [x1, T - crown, s * W], [x0, T - crown, s * W], inN, 1);
    // the crown stands out over it
    const zc = s * (W - lip);
    quad([x0, T - crown, zc], [x1, T - crown, zc], [x1, T, zc], [x0, T, zc], inN, 1.08);
    quad([x0, T - crown, s * W], [x1, T - crown, s * W], [x1, T - crown, zc], [x0, T - crown, zc], [0, -1, 0], 0.55);
    quad([x0, T, zc], [x1, T, zc], [x1, T, s * (W + back)], [x0, T, s * (W + back)], [0, 1, 0], 0.85);
    // buttresses every 30 m
    for (let x = Math.ceil((x0 - 15) / 30) * 30 + 15; x < x1; x += 30) {
      const a = Math.max(x0, x - 2.5);
      const e = Math.min(x1, x + 2.5);
      const zf = s * (W - 3);
      quad([a, foot, zf], [e, foot, zf], [e, T - crown, zf], [a, T - crown, zf], inN, 0.93);
      if (a > x0) quad([a, foot, s * W], [a, foot, zf], [a, T - crown, zf], [a, T - crown, s * W], [-1, 0, 0], 0.8);
      if (e < x1) quad([e, foot, s * W], [e, foot, zf], [e, T - crown, zf], [e, T - crown, s * W], [1, 0, 0], 0.8);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, wallMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ------------------------------------------------------------------ props

/** The map's boxes split into stretches of the ring, by where each one's middle is. */
function sectorsOf(world) {
  const out = Array.from({ length: SECTORS }, () => ({ boxes: [] }));
  for (const bx of world.boxes) {
    let x = (bx.minX + bx.maxX) / 2;
    x -= world.L * Math.floor(x / world.L);
    out[Math.min(SECTORS - 1, Math.floor(x / SECTOR_L))].boxes.push(bx);
  }
  return out;
}

/** SceneBuilder.trees for one stretch, sharing one set of tree shapes. */
function trees(b, boxes, models, look, rnd, group) {
  const list = boxes.filter((bx) => bx.type === 'trunk');
  if (!list.length) return;
  const tr = look.trees;
  const pick = list.map(() => Math.floor(rnd() * models.length));
  models.forEach((mdl, v) => {
    const mine = list.filter((_, i) => pick[i] === v);
    if (!mine.length) return;
    const trunks = new THREE.InstancedMesh(mdl.trunk, b.mats.trunk, mine.length);
    const tops = new THREE.InstancedMesh(mdl.canopy, b.mats.canopy, mine.length);
    mine.forEach((bx, i) => {
      const x = (bx.minX + bx.maxX) / 2;
      const z = (bx.minZ + bx.maxZ) / 2;
      const ground = bx.minY + 1;
      const H = bx.maxY - ground;
      const w = (bx.canopy || 2) * 1.12;
      const yaw = rnd() * TAU;
      _q.setFromAxisAngle(_p.set(0, 1, 0), yaw);
      _m.compose(_p.set(x, ground - 0.15, z), _q, _s.set(1, H + 0.15, 1));
      trunks.setMatrixAt(i, _m);
      trunks.setColorAt(i, _c.setScalar(0.85 + rnd() * 0.3));
      const sy = tr.kind === 'broadleaf' ? Math.min(w * 0.95, (H - 3.1) / 0.5) : w;
      const lx = mdl.lean * Math.cos(yaw);
      const lz = -mdl.lean * Math.sin(yaw);
      _m.compose(_p.set(x + lx, ground + H, z + lz), _q, _s.set(w, sy, w));
      tops.setMatrixAt(i, _m);
      const k = 0.86 + rnd() * 0.26;
      tops.setColorAt(i, _c.setRGB(k * (0.94 + rnd() * 0.12), k, k * (0.94 + rnd() * 0.12)));
    });
    outline(trunks, b.mats.inkTrunk);
    if (mdl.inked) outline(tops, b.mats.inkCanopy);
    for (const m of [trunks, tops]) {
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  });
}

/** SceneBuilder.scatter over the strip, one mesh per kind per stretch of the ring. Returns the meshes. */
function scatter(b, world, look, group) {
  const meshes = [];
  const dens = makeNoise(world.seed + 500);
  const H = HALO.PLAY_HALF - 7;
  look.scatter.forEach((sc, si) => {
    if (sc.kind === 'grass') return;
    const rule = SCATTER_RULES[sc.kind] || SCATTER_RULES.pebble;
    const want = Math.round((sc.count * b.detail * SCATTER_MORE) / SECTORS);
    if (want < 1) return;
    const geo = scatterModel(sc.kind);
    const palette = sc.color.map((h) => new THREE.Color(h));
    for (let sec = 0; sec < SECTORS; sec++) {
      const mesh = new THREE.InstancedMesh(geo, b.mats.scatter, want);
      const cols = new Float32Array(want * 3);
      const rnd = mulberry32(world.seed * 31 + si * 977 + sec * 7919 + 11);
      let placed = 0;
      for (let tries = 0; placed < want && tries < want * 14; tries++) {
        const x = (sec + rnd()) * SECTOR_L;
        const z = (rnd() * 2 - 1) * H;
        const f = clamp(0.5 + dens.fbm(x / 24 + si * 37, z / 24 - si * 19, 2) * 0.95, 0, 1);
        if (f < sc.clump + (rnd() - 0.5) * 0.16) continue;
        if (Math.abs(world.wrapDx(x)) < 5) continue; // the start line stays bare
        world.normalAt(x, z, _n);
        if (_n.y < rule.minNy) continue;
        const soil = gridAt(world, b.dirt, x, z);
        if (rule.plant && (soil > 0.36 || gridAt(world, b.cover, x, z) < 0.5)) continue;
        const y = world.heightAt(x, z);
        if (world.pointInBox(x, y + 0.3, z, 0.3)) continue;
        const size = lerp(sc.size[0], sc.size[1], rnd() * rnd());
        const sq = lerp(rule.squash[0], rule.squash[1], rnd());
        _e.set(Math.atan2(_n.z, _n.y) * rule.tilt, rnd() * TAU, -Math.atan2(_n.x, _n.y) * rule.tilt, 'XZY');
        _m.compose(_p.set(x, y - rule.sink * size, z), _q.setFromEuler(_e), _s.set(size * (rule.plant ? 1 : sq), size * (rule.plant ? sq : 1), size));
        mesh.setMatrixAt(placed, _m);
        const col = palette[Math.floor(rnd() * palette.length)];
        const k = 0.85 + rnd() * 0.3;
        cols[placed * 3] = col.r * k;
        cols[placed * 3 + 1] = col.g * k;
        cols[placed * 3 + 2] = col.b * k;
        placed++;
      }
      _e.order = 'XYZ';
      mesh.count = placed;
      // each stretch has its own colours but shares the shape: the colours ride on the mesh, not the geometry
      const g2 = new THREE.InstancedBufferGeometry();
      for (const name in geo.attributes) g2.setAttribute(name, geo.attributes[name]);
      g2.setIndex(geo.index);
      g2.setAttribute('aInstCol', new THREE.InstancedBufferAttribute(cols, 3));
      mesh.geometry = g2;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.userData.mid = (sec + 0.5) * SECTOR_L;
      group.add(mesh);
      meshes.push(mesh);
    }
  });
  return meshes;
}

// ------------------------------------------------------------------ minimap

/**
 * The minimap's picture of a ring: the whole strip laid out flat, x to the right and z down, at
 * `m` metres a pixel. The HUD draws it once for each lap the view can reach.
 */
export function ringMinimap(b, world, m = 1.5) {
  const look = b.look;
  const mm = look.minimap;
  const L = world.L;
  const ZH = world.ZH;
  const w = Math.round(L / m);
  const h = Math.round((2 * ZH) / m);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) return cv;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const ground = rgb(mm.ground);
  const high = rgb(mm.high);
  const rock = rgb(mm.rock);
  const trail = rgb(mm.trail);
  const sd = look.sun.dir;
  const sl = Math.hypot(sd[0], sd[2]) || 1;
  const lx = sd[0] / sl;
  const lz = sd[2] / sl;
  const P = HALO.PLAY_HALF;
  for (let j = 0; j < h; j++) {
    const z = -ZH + (j + 0.5) * m;
    const wall = smooth(clamp((Math.abs(z) - (P - HALO.RIM)) / HALO.RIM, 0, 1));
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * m;
      const o = (j * w + i) * 4;
      const hh = gridAt(world, b.vis, x, z);
      const gx = (gridAt(world, b.vis, x + m, z) - gridAt(world, b.vis, x - m, z)) / (2 * m);
      const gz = (gridAt(world, b.vis, x, z + m) - gridAt(world, b.vis, x, z - m)) / (2 * m);
      const t = smooth(clamp((hh + 8) / 24, 0, 1));
      const steep = smooth(clamp((Math.hypot(gx, gz) - 0.45) / 0.7, 0, 1));
      const path = smooth(clamp((gridAt(world, b.dirt, x, z) - 0.45) / 0.35, 0, 1)) * (1 - steep) * 0.85;
      const shade = clamp(1 - (gx * lx + gz * lz) * 0.62, 0.5, 1.5);
      const beyond = Math.abs(z) > P + 1;
      for (let q = 0; q < 3; q++) {
        let v = lerp(ground[q], high[q], t);
        v = lerp(v, trail[q], path);
        v = lerp(v, rock[q], Math.max(steep * 0.85, wall));
        v *= shade * (1 - wall * 0.35) * (beyond ? 0.45 : 1);
        d[o + q] = clamp(v, 0, 255);
      }
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const px = (x) => x / m;
  const pz = (z) => (z + ZH) / m;
  for (const bx of world.boxes) {
    const cx = (bx.minX + bx.maxX) / 2;
    const cz = (bx.minZ + bx.maxZ) / 2;
    if (bx.type === 'trunk') {
      ctx.fillStyle = mm.tree;
      ctx.beginPath();
      ctx.arc(px(cx), pz(cz), ((bx.canopy || 2) * 1.05) / m, 0, TAU);
      ctx.fill();
      continue;
    }
    ctx.fillStyle = 'rgba(0,0,0,.34)';
    ctx.fillRect(px(bx.minX) + 1, pz(bx.minZ) + 1, (bx.maxX - bx.minX) / m, (bx.maxZ - bx.minZ) / m);
    ctx.fillStyle = bx.type === 'rock' ? mm.rock : mm.stone;
    ctx.fillRect(px(bx.minX), pz(bx.minZ), (bx.maxX - bx.minX) / m, (bx.maxZ - bx.minZ) / m);
  }
  for (const p of world.pads) {
    ctx.fillStyle = '#4ff0d8';
    ctx.beginPath();
    ctx.arc(px(p.x), pz(p.z), 2.1 / m, 0, TAU);
    ctx.fill();
  }
  // the start line, at both ends of the picture (they are the same place)
  ctx.fillStyle = '#' + new THREE.Color(look.terrain.mark).getHexString();
  for (const x of [0, L]) ctx.fillRect(px(x) - 2, pz(-P), 4, (2 * P) / m);
  return cv;
}
