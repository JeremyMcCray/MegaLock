// Draws the game's models to PNG contact sheets without a browser or a graphics card: a small
// software rasteriser with the game's cel bands and an ink line, so shapes can be judged from node.
//   node tools/modelshots.mjs [group ...] [--out dir] [--size px] [--yaw deg] [--only id,id] [--rough n] [--gear id,id+|all|all+]
// Groups: heroes skins gear enemies bosses trees scatter props fx (default: all but skins and gear).
// One core, a few seconds. Sheets go to <temp dir>/megalock_models unless --out is given.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const OUT = opt('out', path.join(os.tmpdir(), 'megalock_models'));
const SIZE = +opt('size', 320);
const YAW = (+opt('yaw', 28) * Math.PI) / 180;
const ROUGH = +opt('rough', 0) || undefined; // enemies: grid coarseness (default: as in play; 1.8 = the Minimal models)
const onlyArg = opt('only', '');
const GEAR = opt('gear', ''); // heroes: weapons to dress them in, e.g. sixgun,stormrod+ (+ is evolved), or 'all'
const ONLY = onlyArg ? onlyArg.split(',') : null;
const groups = args.length ? args : ['heroes', 'enemies', 'bosses', 'trees', 'scatter', 'props', 'fx'];
fs.mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------ png

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const cr = Buffer.alloc(4);
  cr.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, cr]);
}
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ------------------------------------------------------------------ rasteriser

const SUN = new THREE.Vector3(0.5, 0.75, 0.55).normalize();
const enc = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));

/** items: [{ geometry, matrix? }]. Returns an RGB buffer size x size. */
function render(items, size, yaw, pitch = 0.3) {
  const S = size * 2; // supersampled
  const tris = [];
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (const it of items) {
    const g = it.geometry;
    const m = it.matrix || new THREE.Matrix4();
    nm.getNormalMatrix(m);
    const P = g.attributes.position;
    const N = g.attributes.normal;
    const C = g.attributes.color;
    const G = g.attributes.aGlow;
    const tint = it.color || [1, 1, 1];
    const idx = g.index ? g.index.array : null;
    const n = idx ? idx.length : P.count;
    const vert = (i) => {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      box.expandByPoint(v);
      const p = [v.x, v.y, v.z];
      if (N) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      else v.set(0, 1, 0);
      return { p, n: [v.x, v.y, v.z], c: C ? [C.getX(i) * tint[0], C.getY(i) * tint[1], C.getZ(i) * tint[2]] : tint, g: G ? G.getX(i) : it.glow || 0 };
    };
    for (let i = 0; i < n; i += 3) tris.push([vert(idx ? idx[i] : i), vert(idx ? idx[i + 1] : i + 1), vert(idx ? idx[i + 2] : i + 2)]);
  }
  const ctr = box.getCenter(new THREE.Vector3());
  const rad = box.getSize(new THREE.Vector3()).length() / 2 || 1;
  // camera basis: looking at the model's front (+Z) from a little to the side and above
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right);
  const scale = (S * 0.46) / rad;
  const col = new Float32Array(S * S * 3);
  const depth = new Float32Array(S * S).fill(-Infinity);
  const proj = (p) => {
    const x = p[0] - ctr.x;
    const y = p[1] - ctr.y;
    const z = p[2] - ctr.z;
    return [S / 2 + (x * right.x + y * right.y + z * right.z) * scale, S / 2 - (x * up.x + y * up.y + z * up.z) * scale, x * dir.x + y * dir.y + z * dir.z];
  };
  for (const t of tris) {
    const a = proj(t[0].p);
    const b = proj(t[1].p);
    const c = proj(t[2].p);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (area >= 0) continue; // back face (y is flipped on screen)
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const x1 = Math.min(S - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const y1 = Math.min(S - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
        const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = a[2] * w0 + b[2] * w1 + c[2] * w2;
        const id = y * S + x;
        if (z <= depth[id]) continue;
        depth[id] = z;
        let nx = t[0].n[0] * w0 + t[1].n[0] * w1 + t[2].n[0] * w2;
        let ny = t[0].n[1] * w0 + t[1].n[1] * w1 + t[2].n[1] * w2;
        let nz = t[0].n[2] * w0 + t[1].n[2] * w1 + t[2].n[2] * w2;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        // the game's cel ramp (gfx.js), a sky light from above, a rim toward the lens
        const d = nx * SUN.x + ny * SUN.y + nz * SUN.z;
        const sm = (e0, e1, q) => {
          const k = Math.min(1, Math.max(0, (q - e0) / (e1 - e0)));
          return k * k * (3 - 2 * k);
        };
        const sun = sm(-0.02, 0.1, d) * (0.8 + 0.2 * sm(0.5, 0.62, d));
        const sky = 0.42 + 0.2 * ny;
        const rim = Math.pow(1 - Math.max(0, nx * dir.x + ny * dir.y + nz * dir.z), 2.6) * 0.25;
        const gl = t[0].g * w0 + t[1].g * w1 + t[2].g * w2;
        for (let k = 0; k < 3; k++) {
          const base = t[0].c[k] * w0 + t[1].c[k] * w1 + t[2].c[k] * w2;
          col[id * 3 + k] = base * (sun * 0.95 + sky) + rim * (0.25 + base) + base * gl * 0.6;
        }
      }
    }
  }
  // ink: the silhouette and any sharp step in depth
  const out = Buffer.alloc(size * size * 3);
  const bg = [0.36, 0.52, 0.42];
  const R = 3;
  const step = rad * 0.07 * scale;
  const ink = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const id = y * S + x;
      const z = depth[id];
      let e = false;
      for (let k = 0; k < 4 && !e; k++) {
        const xx = x + [R, -R, 0, 0][k];
        const yy = y + [0, 0, R, -R][k];
        if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
        const z2 = depth[yy * S + xx];
        if (z === -Infinity ? z2 !== -Infinity : z2 !== -Infinity && z2 - z > step / scale) e = true;
      }
      ink[id] = e ? 1 : 0;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const id = (y * 2 + sy) * S + x * 2 + sx;
          const hit = depth[id] !== -Infinity;
          for (let k = 0; k < 3; k++) acc[k] += ink[id] ? 0.012 : hit ? col[id * 3 + k] : bg[k] * (0.75 + (0.25 * y) / size);
        }
      }
      for (let k = 0; k < 3; k++) out[(y * size + x) * 3 + k] = enc(acc[k] / 4);
    }
  }
  return out;
}

/** Every mesh under an Object3D, with its world matrix. */
function gather(root) {
  root.updateMatrixWorld(true);
  const items = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.ink) return;
    const c = o.material && o.material.color && !o.material.vertexColors ? [o.material.color.r, o.material.color.g, o.material.color.b] : null;
    items.push({ geometry: o.geometry, matrix: o.matrixWorld.clone(), color: c, glow: o.material && o.material.isMeshBasicMaterial ? 1 : 0 });
  });
  return items;
}

const stats = (items) => items.reduce((n, it) => n + (it.geometry.index ? it.geometry.index.count : it.geometry.attributes.position.count) / 3, 0);

/** tiles: [{ name, items, yaw?, pitch? }] -> one sheet, `cols` across. */
function sheet(file, tiles, cols = 4) {
  const rows = Math.ceil(tiles.length / cols);
  const W = cols * SIZE;
  const H = rows * SIZE;
  const buf = Buffer.alloc(W * H * 3, 40);
  tiles.forEach((t, i) => {
    const t0 = Date.now();
    const img = render(t.items, SIZE, t.yaw === undefined ? YAW : t.yaw, t.pitch);
    const cx = (i % cols) * SIZE;
    const cy = Math.floor(i / cols) * SIZE;
    for (let y = 0; y < SIZE; y++) img.copy(buf, ((cy + y) * W + cx) * 3, y * SIZE * 3, (y + 1) * SIZE * 3);
    console.log(`  ${String(i + 1).padStart(2)} ${t.name.padEnd(18)} ${String(Math.round(stats(t.items))).padStart(6)} tris  ${Date.now() - t0} ms`);
  });
  const p = path.join(OUT, file);
  fs.writeFileSync(p, png(W, H, buf));
  console.log('->', p);
}

// ------------------------------------------------------------------ what to draw

const timed = async (label, fn) => {
  const t0 = Date.now();
  const r = await fn();
  console.log(`${label}: built in ${Date.now() - t0} ms`);
  return r;
};

for (const grp of groups) {
  console.log(grp);
  if (grp === 'heroes') {
    const { PlayerModel } = await import('../src/playermodel.js');
    const { CHARACTERS } = await import('../src/data.js');
    const tiles = [];
    for (const ch of CHARACTERS) {
      if (ONLY && !ONLY.includes(ch.id)) continue;
      const scene = new THREE.Group();
      const pm = await timed(ch.id, async () => {
        const m = new PlayerModel(scene);
        m.setCharacter(ch);
        if (GEAR) {
          const { GEAR_IDS } = await import('../src/gear.js');
          const ids = GEAR === 'all' || GEAR === 'all+' ? GEAR_IDS.map((id) => id + (GEAR === 'all+' ? '+' : '')) : GEAR.split(',');
          m.wear(ids.map((s) => ({ id: s.replace('+', ''), evo: s.endsWith('+') })));
        }
        return m;
      });
      tiles.push({ name: ch.id, items: gather(pm.group), pitch: 0.12 });
      tiles.push({ name: ch.id + ' back', items: gather(pm.group), yaw: Math.PI - 0.6, pitch: 0.2 });
    }
    sheet('heroes.png', tiles, 4);
  } else if (grp === 'skins') {
    // each hero in its own look and then in each of its skins, front and back (--gear dresses them too)
    const { PlayerModel } = await import('../src/playermodel.js');
    const { CHARACTERS } = await import('../src/data.js');
    const { SKINS } = await import('../src/skins.js');
    const { GEAR_IDS } = await import('../src/gear.js');
    const tiles = [];
    for (const ch of CHARACTERS) {
      if (ONLY && !ONLY.includes(ch.id)) continue;
      for (const skin of ['', ...(SKINS[ch.id] || []).map((s) => s.id)]) {
        const m = new PlayerModel(new THREE.Group());
        m.setCharacter(ch, skin);
        if (GEAR) {
          const ids = GEAR === 'all' || GEAR === 'all+' ? GEAR_IDS.map((id) => id + (GEAR === 'all+' ? '+' : '')) : GEAR.split(',');
          m.wear(ids.map((s) => ({ id: s.replace('+', ''), evo: s.endsWith('+') })));
        }
        const name = skin ? `${ch.id}/${skin}` : ch.id;
        tiles.push({ name, items: gather(m.group), pitch: 0.12 });
        tiles.push({ name: name + ' back', items: gather(m.group), yaw: Math.PI - 0.6, pitch: 0.2 });
      }
    }
    sheet('skins.png', tiles, 4);
  } else if (grp === 'gear') {
    // each weapon worn on its own, front and back, plain and evolved; --only picks the heroes to take turns
    const { PlayerModel } = await import('../src/playermodel.js');
    const { CHARACTERS } = await import('../src/data.js');
    const { GEAR_IDS } = await import('../src/gear.js');
    const heroes = CHARACTERS.filter((c) => !ONLY || ONLY.includes(c.id));
    const tiles = [];
    GEAR_IDS.forEach((id, i) => {
      const ch = heroes[i % heroes.length];
      for (const evo of [false, true]) {
        const m = new PlayerModel(new THREE.Group());
        m.setCharacter(ch);
        m.held = [];
        m.wear([{ id, evo }]);
        const name = `${id}${evo ? '+' : ''} ${ch.id}`;
        tiles.push({ name, items: gather(m.group), pitch: 0.12 });
        tiles.push({ name: name + ' back', items: gather(m.group), yaw: Math.PI - 0.6, pitch: 0.2 });
      }
    });
    sheet('gear.png', tiles, 4);
  } else if (grp === 'enemies') {
    const { buildGeo, ENEMY_TYPES } = await import('../src/enemies.js');
    const tiles = [];
    for (const id in ENEMY_TYPES) {
      const g = await timed(id, () => buildGeo(id, ROUGH));
      tiles.push({ name: id, items: [{ geometry: g }] });
      tiles.push({ name: id + ' side', items: [{ geometry: g }], yaw: 1.45, pitch: 0.15 });
    }
    sheet('enemies.png', tiles, 4);
  } else if (grp === 'bosses') {
    const { makeBossRig, BOSSES } = await import('../src/enemies.js');
    const tiles = [];
    for (const def of BOSSES) {
      const rig = await timed(def.id, () => makeBossRig(def));
      tiles.push({ name: def.id, items: gather(rig.group), pitch: 0.1 });
      tiles.push({ name: def.id + ' side', items: gather(rig.group), yaw: 1.3, pitch: 0.15 });
    }
    sheet('bosses.png', tiles, 2);
  } else if (grp === 'trees') {
    const { treeModels, rockModel } = await import('../src/scene.js');
    const { LOOKS } = await import('../src/look.js');
    const { mulberry32 } = await import('../src/util.js');
    const tiles = [];
    for (const id in LOOKS) {
      const rnd = mulberry32(47);
      const models = await timed(id, () => treeModels(LOOKS[id].trees, rnd));
      models.forEach((m, v) => {
        const H = 6;
        const w = 2.6;
        const items = [
          { geometry: m.trunk, matrix: new THREE.Matrix4().makeScale(1, H, 1) },
          { geometry: m.canopy, matrix: new THREE.Matrix4().compose(new THREE.Vector3(m.lean, H, 0), new THREE.Quaternion(), new THREE.Vector3(w, w * 0.95, w)) },
        ];
        tiles.push({ name: `${id} tree ${v}`, items, pitch: 0.1 });
      });
    }
    if (rockModel) tiles.push({ name: 'rock', items: [{ geometry: rockModel(), matrix: new THREE.Matrix4().makeScale(3, 2, 2.4), color: [0.5, 0.5, 0.47] }] });
    sheet('trees.png', tiles, 3);
  } else if (grp === 'scatter') {
    const { scatterModel, padModel } = await import('../src/scene.js');
    const tiles = ['flower', 'fern', 'pebble', 'shrub', 'ember', 'shard'].map((k) => ({ name: k, items: [{ geometry: scatterModel(k), color: k === 'flower' ? [1, 0.5, 0.7] : k === 'pebble' ? [0.5, 0.5, 0.48] : [0.45, 0.7, 0.35] }] }));
    tiles.push({ name: 'pad', items: [{ geometry: padModel() }] });
    for (const t of tiles) console.log(t.name, t.items[0].geometry.index ? t.items[0].geometry.index.count / 3 : t.items[0].geometry.attributes.position.count / 3, 'tris');
    sheet('scatter.png', tiles, 4);
  } else if (grp === 'props') {
    const { geoFor } = await import('../src/objects.js');
    const tiles = [];
    for (const type of ['chest', 'charge', 'magnet', 'greed', 'challenge', 'idol', 'peddler', 'gate', 'pot', 'statue']) {
      const g = await timed(type, () => geoFor(type));
      const items = [{ geometry: g.base }];
      if (g.float) items.push({ geometry: g.float, matrix: new THREE.Matrix4().makeTranslation(0, g.floatY, g.floatZ || 0), glow: 1 });
      if (g.runes) items.push({ geometry: g.runes, color: [1, 0.3, 0.37], glow: 1 });
      tiles.push({ name: type, items, pitch: 0.2 });
    }
    sheet('props.png', tiles, 3);
  } else if (grp === 'fx') {
    const { Batch } = await import('../src/fx.js');
    const b = await timed('batch', () => new Batch(new THREE.Group()));
    const tiles = [];
    for (const k of ['gem', 'coin', 'power', 'bullet', 'fire', 'axe', 'arrow', 'shank', 'shade', 'wolf', 'wolfpale', 'ox', 'nue', 'wax', 'scuff', 'wave', 'icicle', 'dart', 'disc', 'mine', 'stone', 'seed', 'orb', 'boulder']) {
      const m = b.kinds[k].mesh;
      tiles.push({ name: k, items: [{ geometry: m.geometry, glow: m.material.isMeshBasicMaterial ? 1 : 0 }] });
    }
    sheet('fx.png', tiles, 5);
  }
}
