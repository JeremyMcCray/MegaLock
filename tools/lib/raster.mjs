// A small software rasteriser for the game's models, used by tools/photo.mjs and tools/modelshots.mjs.
// No browser and no graphics card: it draws in node on one core, with the game's cel bands, a sky
// light, a rim and the ink line, onto a blank background (a solid colour, or transparent).
//
//   const img = render(gather(model.group), { size: 512, yaw: 0.5, bg: 'white', ground: true });
//   writePng('out.png', img);                       // img = { w, h, rgba }
//   writePng('sheet.png', sheet([{ img, label: 'rook' }, ...], 4));
//
// Coordinates: models are built facing +Z with y up and the feet on y = 0. `yaw` 0 looks at the
// front, PI at the back, PI/2 at the model's left side, -PI/2 at its right. `pitch` lifts the camera.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';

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

/** PNG bytes of an RGBA image. */
export function encodePng({ w, h, rgba }) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function writePng(file, img) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, encodePng(img));
  return path.resolve(file);
}

// ------------------------------------------------------------------ colours

/** 'transparent' | 'white' | 'black' | 'grey' | 'green' (the old contact-sheet green) | '#rrggbb' -> [r,g,b] in 0..1 sRGB, or null. */
export function parseBg(bg) {
  if (bg === null || bg === undefined || bg === 'transparent' || bg === 'none') return null;
  if (Array.isArray(bg)) return bg;
  const named = { white: '#ffffff', black: '#000000', grey: '#808080', gray: '#808080', green: '#5d8a6c', paper: '#f4f1ea' };
  const hex = (named[bg] || bg).replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(hex)) throw new Error(`background "${bg}": use transparent, white, black, grey, green, paper or #rrggbb`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const enc = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));

// ------------------------------------------------------------------ what to draw

/**
 * Every visible mesh under an Object3D, with its world matrix: the `items` render() takes.
 * Ink shells (the outline meshes) are left out: the rasteriser draws its own ink line.
 */
export function gather(root) {
  root.updateMatrixWorld(true);
  const items = [];
  root.traverseVisible((o) => {
    if (!o.isMesh || o.userData.ink) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    // as in three.js, the material's colour multiplies the vertex colours (white leaves them be)
    const c = mat && mat.color ? [mat.color.r, mat.color.g, mat.color.b] : null;
    if (o.isInstancedMesh) {
      const m = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        items.push({ geometry: o.geometry, matrix: o.matrixWorld.clone().multiply(m), color: c, unlit: !!(mat && mat.isMeshBasicMaterial) });
      }
    } else items.push({ geometry: o.geometry, matrix: o.matrixWorld.clone(), color: c, unlit: !!(mat && mat.isMeshBasicMaterial) });
  });
  return items;
}

/** Triangles in a list of items. */
export const trisOf = (items) => items.reduce((n, it) => n + (it.geometry.index ? it.geometry.index.count : it.geometry.attributes.position.count) / 3, 0);

/** The world-space box round a list of items. */
export function boundsOf(items) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const it of items) {
    const P = it.geometry.attributes.position;
    const m = it.matrix || new THREE.Matrix4();
    for (let i = 0; i < P.count; i++) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(m));
  }
  return box;
}

/**
 * The framing render() uses: the centre of a box and a radius round it. With `items`, the radius is
 * the farthest vertex from that centre (a snug fit from every side); without, half the box's
 * diagonal. Share one frame to draw several pictures at one scale.
 */
export function frameOf(box, items = null) {
  const ctr = box.getCenter(new THREE.Vector3());
  let rad = box.getSize(new THREE.Vector3()).length() / 2;
  if (items) {
    let far = 0;
    const v = new THREE.Vector3();
    for (const it of items) {
      const P = it.geometry.attributes.position;
      const m = it.matrix || new THREE.Matrix4();
      for (let i = 0; i < P.count; i++) far = Math.max(far, v.fromBufferAttribute(P, i).applyMatrix4(m).distanceToSquared(ctr));
    }
    rad = Math.sqrt(far);
  }
  return { ctr, rad: rad || 1 };
}

// ------------------------------------------------------------------ the rasteriser

const SUN = new THREE.Vector3(0.5, 0.75, 0.55).normalize();
const sm = (e0, e1, q) => {
  const k = Math.min(1, Math.max(0, (q - e0) / (e1 - e0)));
  return k * k * (3 - 2 * k);
};

/**
 * Draw `items` ([{ geometry, matrix?, color?, glow?, unlit? }]) to an RGBA image. `unlit` items (glow
 * materials) show their colour as it is; `glow` (0..1, or a per-vertex aGlow) brightens lit ones.
 *   size     pixels across and down (default 320)
 *   yaw      radians round the model (0: its front)       pitch  radians above it (default 0.3)
 *   bg       see parseBg (default 'transparent')          ground draw the floor at y = 0 under the model (default false)
 *   frame    { ctr, rad } from frameOf, to share a scale   zoom   >1 comes closer (default 1)
 *   ink      draw the outline (default true)               ss     supersampling, 1..4 (default 2)
 */
export function render(items, o = {}) {
  const size = o.size || 320;
  const yaw = o.yaw || 0;
  const pitch = o.pitch === undefined ? 0.3 : o.pitch;
  const bg = parseBg(o.bg === undefined ? 'transparent' : o.bg);
  const SS = Math.max(1, Math.min(4, o.ss || 2));
  const S = size * SS;
  const tris = [];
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
      const p = [v.x, v.y, v.z];
      if (N) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      else v.set(0, 1, 0);
      return { p, n: [v.x, v.y, v.z], c: C ? [C.getX(i) * tint[0], C.getY(i) * tint[1], C.getZ(i) * tint[2]] : tint, g: G ? G.getX(i) : it.glow || 0 };
    };
    for (let i = 0; i < n; i += 3) {
      const t = [vert(idx ? idx[i] : i), vert(idx ? idx[i + 1] : i + 1), vert(idx ? idx[i + 2] : i + 2)];
      t.unlit = !!it.unlit;
      tris.push(t);
    }
  }
  const { ctr, rad } = o.frame || frameOf(boundsOf(items), items);
  // camera basis: looking at the model from `yaw` round it and `pitch` above
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right);
  const scale = ((S * 0.46) / rad) * (o.zoom || 1);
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
        const sun = sm(-0.02, 0.1, d) * (0.8 + 0.2 * sm(0.5, 0.62, d));
        const sky = 0.42 + 0.2 * ny;
        const rim = Math.pow(1 - Math.max(0, nx * dir.x + ny * dir.y + nz * dir.z), 2.6) * 0.25;
        const gl = t[0].g * w0 + t[1].g * w1 + t[2].g * w2;
        for (let k = 0; k < 3; k++) {
          const base = t[0].c[k] * w0 + t[1].c[k] * w1 + t[2].c[k] * w2;
          // an unlit (glow) material shows its colour as it is; the rest take the light
          col[id * 3 + k] = t.unlit ? base : base * (sun * 0.95 + sky) + rim * (0.25 + base) + base * gl * 0.6;
        }
      }
    }
  }
  // ink: the silhouette and any sharp step in depth
  const R = Math.max(1, Math.round(1.5 * SS));
  const step = rad * 0.07;
  const ink = new Uint8Array(S * S);
  if (o.ink !== false) {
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
          if (z === -Infinity ? z2 !== -Infinity : z2 !== -Infinity && z2 - z > step) e = true;
        }
        ink[id] = e ? 1 : 0;
      }
    }
  }
  // the floor at y = 0: a disc that fades out, darker where the model stands. It is depth tested,
  // so anything sunk into the floor is cut off by it and anything floating shows a gap.
  const floor = o.ground && dir.y > 0.02;
  const floorR = Math.max(0.6, rad * 0.85);
  const gnd = (sx, sy) => {
    const u = (sx - S / 2) / scale;
    const w = -(sy - S / 2) / scale;
    // the point on the view ray through this pixel that lies on y = 0, and its depth along `dir`
    const t = -(ctr.y + right.y * u + up.y * w) / dir.y;
    const gx = ctr.x + right.x * u + up.x * w + dir.x * t;
    const gz = ctr.z + right.z * u + up.z * w + dir.z * t;
    const r = Math.hypot(gx - ctr.x, gz - ctr.z) / floorR;
    if (r >= 1) return null;
    return { t, a: 0.22 * (1 - sm(0.55, 1, r)) + 0.25 * (1 - sm(0, 0.35, Math.hypot(gx, gz) / floorR)) };
  };

  const out = Buffer.alloc(size * size * 4);
  const bgl = bg ? bg.map(lin) : null;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      let cover = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = x * SS + sx;
          const Y = y * SS + sy;
          const id = Y * S + X;
          const hit = depth[id] !== -Infinity;
          const f = floor ? gnd(X + 0.5, Y + 0.5) : null;
          if (ink[id] && !(f && hit && f.t > depth[id])) {
            cover++;
            for (let k = 0; k < 3; k++) acc[k] += 0.012;
          } else if (hit && !(f && f.t > depth[id])) {
            cover++;
            for (let k = 0; k < 3; k++) acc[k] += col[id * 3 + k];
          } else if (f) {
            // the floor: a grey shade over the background (or a dark film on a transparent one)
            if (bgl) {
              for (let k = 0; k < 3; k++) acc[k] += bgl[k] * (1 - f.a) + 0.05 * f.a;
              cover++;
            } else {
              cover += f.a;
              for (let k = 0; k < 3; k++) acc[k] += 0.05 * f.a;
            }
          } else if (bgl) {
            cover++;
            for (let k = 0; k < 3; k++) acc[k] += bgl[k];
          }
        }
      }
      const n = SS * SS;
      const o4 = (y * size + x) * 4;
      if (bgl) {
        for (let k = 0; k < 3; k++) out[o4 + k] = enc(acc[k] / n);
        out[o4 + 3] = 255;
      } else {
        // transparent: colour is the average of what was covered, alpha how much was
        for (let k = 0; k < 3; k++) out[o4 + k] = cover > 0 ? enc(acc[k] / cover) : 0;
        out[o4 + 3] = Math.round((255 * Math.min(n, cover)) / n);
      }
    }
  }
  return { w: size, h: size, rgba: out };
}

// ------------------------------------------------------------------ labels

// A 3 x 5 pixel font: each glyph is five rows, each row a number 0..7 read as three bits.
const FONT = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447', M: '57755',
  N: '65555', O: '25552', P: '65644', Q: '25563', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
  0: '75557', 1: '26227', 2: '71747', 3: '71317', 4: '55711', 5: '74717', 6: '74757', 7: '71222', 8: '75757', 9: '75717',
  ' ': '00000', '.': '00002', ',': '00024', '-': '00700', _: '00007', '/': '11244', '+': '02720', ':': '02020', '(': '24442', ')': '21112',
  '#': '57575', '%': '51245', "'": '22000', '!': '22202', '?': '61202', '&': '25253', '=': '07070', '>': '42124', '<': '12421', '°': '25200',
};

/** Write `text` onto an image at (x, y), dark on a pale halo so it reads on any background. `px` is the size of one font pixel. */
export function label(img, text, x = 6, y = 6, px = 2) {
  const s = String(text).toUpperCase();
  const set = (X, Y, c) => {
    if (X < 0 || Y < 0 || X >= img.w || Y >= img.h) return;
    const o = (Y * img.w + X) * 4;
    img.rgba[o] = img.rgba[o + 1] = img.rgba[o + 2] = c;
    img.rgba[o + 3] = 255;
  };
  const cells = [];
  [...s].forEach((ch, i) => {
    const g = FONT[ch] || FONT['?'];
    for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if ((+g[r] >> (2 - b)) & 1) cells.push([x + (i * 4 + b) * px, y + r * px]);
  });
  // the halo first, then the letters on it
  for (const [cx, cy] of cells) for (let dy = -1; dy <= px; dy++) for (let dx = -1; dx <= px; dx++) set(cx + dx, cy + dy, 250);
  for (const [cx, cy] of cells) for (let dy = 0; dy < px; dy++) for (let dx = 0; dx < px; dx++) set(cx + dx, cy + dy, 24);
  return img;
}

// ------------------------------------------------------------------ sheets

/** Tile images ([{ img, label? }], all one size) into one, `cols` across. `bg` fills the gaps and any empty tile. */
export function sheet(tiles, cols = 4, bg = 'transparent') {
  const T = tiles[0].img.w;
  const rows = Math.ceil(tiles.length / cols);
  const w = Math.min(cols, tiles.length) * T;
  const h = rows * T;
  const rgba = Buffer.alloc(w * h * 4);
  const fill = parseBg(bg);
  if (fill) for (let i = 0; i < w * h; i++) rgba.set([enc(lin(fill[0])), enc(lin(fill[1])), enc(lin(fill[2])), 255], i * 4);
  const out = { w, h, rgba };
  tiles.forEach((t, i) => {
    const cx = (i % cols) * T;
    const cy = Math.floor(i / cols) * T;
    for (let y = 0; y < T; y++) t.img.rgba.copy(rgba, ((cy + y) * w + cx) * 4, y * T * 4, (y + 1) * T * 4);
    if (t.label) label(out, t.label, cx + 6, cy + 6, T >= 256 ? 2 : 1);
  });
  return out;
}

/** Lay an RGBA image over a solid colour (for viewers that show transparency badly). */
export function flatten(img, bg = 'white') {
  const b = parseBg(bg).map((c) => c * 255);
  const rgba = Buffer.alloc(img.rgba.length);
  for (let i = 0; i < img.w * img.h; i++) {
    const a = img.rgba[i * 4 + 3] / 255;
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.round(img.rgba[i * 4 + k] * a + b[k] * (1 - a));
    rgba[i * 4 + 3] = 255;
  }
  return { w: img.w, h: img.h, rgba };
}
