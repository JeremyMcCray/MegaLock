// Gameplay clips, rehearsed in node: no browser, no graphics card, a few seconds.
//
// A clip (src/clips/<id>.js; src/clips/kit.js says how one is written) is a described stretch of the
// real game, and tools/clip.py records it as a video. This plays the same script on the stand-in
// game (tools/lib/headless.mjs) first, to find out what happens in it before the graphics card is asked.
//
//   node tools/clip.mjs                           this page, and the clips there are
//   node tools/clip.mjs check <id>                play it: kills, level, damage, blows taken, cut by cut
//   node tools/clip.mjs check <id> --twice        ... twice over, and say whether both came out the same
//   node tools/clip.mjs check <id> --every 0.5    ... and how things stand every half second of it
//   node tools/clip.mjs <id>                      a sheet of diagrams of it, eight moments (a PNG; its path is printed last)
//   node tools/clip.mjs <id> --at 0,1.6,13.9      ... at these seconds          --cols 4   --tile 270
//
// <id> may also be the path of a clip file kept somewhere else (a try-out), for the rehearsal only.
//
// With either:   --hero <id>   --skin <id>   --loadout <id>   --seed <n>   --size 1080x960   --fps 60
// (each instead of the clip's own, as tools/clip.py takes them), and --json for the report as JSON.
//
// `check` fails (exit 1) if the script throws, the hero dies (unless the clip is `undying`), the
// game asks for something to be drawn that cannot be, or lettering sits where YouTube puts its own
// (a 9:16 picture only). It prints, for each cut: its length, the hero's level, kills, damage dealt,
// blows taken and health lost, the lowest health, the enemies alive / in the picture / the share of
// the picture they fill at its first and last frame, and what it wrote on the screen.
//
// The diagrams are not the game's picture: each is the cut's own lens with a dot for every enemy
// (blue once chilled), a blob for whatever the weapons asked to have drawn, a ring for the hero, the
// lettering, and YouTube's keep-clear zones in red. Good for "is the frame full?", "where is the
// hero?", "is the screen clear by the end?". How it LOOKS needs the recorder.
//
// The stand-in has no effects, sound, props or model, so this is a rehearsal and not a proof: the
// game's own dice are rolled the same way here as in the browser, but the browser has the last word.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIPS = path.join(ROOT, 'src', 'clips');

const args = process.argv.slice(2);
const flag = (name, dflt = null) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return dflt;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const has = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};

const clipIds = () =>
  fs
    .readdirSync(CLIPS)
    .filter((f) => f.endsWith('.js') && f !== 'kit.js')
    .map((f) => f.slice(0, -3));

function help() {
  const src = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
  const head = [];
  for (const line of src.split('\n')) {
    if (!line.startsWith('//')) break;
    head.push(line.replace(/^\/\/ ?/, ''));
  }
  console.log(head.join('\n'));
  console.log(`\nClips (src/clips): ${clipIds().join(', ') || 'none yet'}`);
}

const opts = {
  hero: flag('hero'),
  skin: flag('skin'),
  loadout: flag('loadout'),
  seed: flag('seed'),
  fps: +flag('fps', 0) || undefined,
};
const size = (flag('size', '1080x1920') || '').split('x').map(Number);
if (size.length !== 2 || !(size[0] > 0) || !(size[1] > 0)) {
  console.error('--size is WIDTHxHEIGHT, as in --size 1080x960');
  process.exit(2);
}
[opts.w, opts.h] = size;
const twice = has('twice');
const asJson = has('json');
const at = flag('at');
const every = +flag('every', 0);
const cols = +flag('cols', 4);
const tile = +flag('tile', 270);
const out = flag('out');

const checking = args[0] === 'check';
let id = checking ? args[1] : args[0];
if (!id || id === 'help' || id.startsWith('-')) {
  help();
  process.exit(0);
}
let clipFile = path.join(CLIPS, `${id}.js`);
if (id.endsWith('.js') && fs.existsSync(id)) {
  clipFile = path.resolve(id);
  id = path.basename(id, '.js');
} else if (!clipIds().includes(id)) {
  console.error(`No clip "${id}" in src/clips. There are: ${clipIds().join(', ') || 'none yet'}`);
  process.exit(2);
}

const { makeGame } = await import('./lib/headless.mjs');
const { Take, KEEP_CLEAR, hex } = await import(pathToFileURL(path.join(CLIPS, 'kit.js')).href);
const { writePng, label } = await import('./lib/raster.mjs');
const clip = (await import(pathToFileURL(clipFile).href)).default;
if (!clip || typeof clip !== 'object') {
  console.error(`src/clips/${id}.js has no default export: export default { id: '${id}', hero: ..., cuts: [...] }`);
  process.exit(2);
}

// ------------------------------------------------------------------ playing it

/** What a frame of the stand-in game would draw besides the enemies and the hero (headless.mjs: frameStep). */
function draws(g) {
  if (g.state === 'title' || !g.run) return;
  const b = g.batch;
  g.proj.draw(b);
  g.zones.draw(b);
  g.pickups.draw(b);
  for (const w of g.run.weapons) if (w.def.draw) w.def.draw(w, g, b);
  if (g.ability && g.ability.def && g.ability.def.draw) g.ability.def.draw(g, g.ability, b);
}

/** Where a layer's lettering reaches, flashes over the whole picture left out: [x0, y0, x1, y1] or null. */
function inkBox(L) {
  let box = null;
  for (const op of L.ops) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of op.pts) {
      for (let i = 0; i < p.length; i += 2) {
        x0 = Math.min(x0, p[i]);
        x1 = Math.max(x1, p[i]);
        y0 = Math.min(y0, p[i + 1]);
        y1 = Math.max(y1, p[i + 1]);
      }
    }
    if (y1 - y0 > 99) continue; // a flash
    box = box ? [Math.min(box[0], x0), Math.min(box[1], y0), Math.max(box[2], x1), Math.max(box[3], y1)] : [x0, y0, x1, y1];
  }
  return box;
}

/**
 * Play the clip through once. `want`: frame numbers to keep a diagram of. Returns the report, with
 * `zones` (lettering in YouTube's way) and `tiles` added.
 */
async function playOnce(want = null) {
  const g = await makeGame({ seed: 1, theme: clip.stage || 0, hero: opts.hero || clip.hero });
  const tall = Math.abs(opts.w / opts.h - 9 / 16) < 0.01;
  const zones = new Map();
  const tiles = [];
  const trace = [];
  let rec = null;
  const add = g.batch.add;
  g.batch.add = (...a) => {
    if (rec) rec.push(a);
    add(...a);
  };
  let take = null;
  let ink = null;
  take = new Take(g, clip, {
    ...opts,
    draws,
    paint(L) {
      ink = L;
      if (!tall || !take || !take.live) return;
      const box = inkBox(L);
      if (!box) return;
      for (const z of KEEP_CLEAR) {
        if (box[0] < z.box[2] && box[2] > z.box[0] && box[1] < z.box[3] && box[3] > z.box[1] && !zones.has(z.what)) zones.set(z.what, { cut: take.cut.name, t: +take.t.toFixed(2), box: box.map((v) => +v.toFixed(1)) });
      }
    },
  });
  const t0 = performance.now();
  try {
    take.begin();
    for (;;) {
      const n = take.i;
      const keep = want && want.includes(n);
      rec = keep ? [] : null;
      if (!take.step()) break;
      if (keep) tiles.push(diagram(take, g, rec, ink, n));
      if (every > 0 && Math.floor((n + 1) / (every * take.fps)) > Math.floor(n / (every * take.fps))) {
        const c = take.census();
        trace.push(`  ${((n + 1) / take.fps).toFixed(2).padStart(6)} s  ${take.cut.name.padEnd(12)} +${take.t.toFixed(2)}  alive ${String(c.alive).padStart(3)}  in frame ${String(c.seen).padStart(3)} (${Math.round(c.cover * 100)}%)  kills ${String(g.kills).padStart(3)}  hp ${Math.round(g.hp)}`);
      }
    }
  } finally {
    take.end();
  }
  const r = take.report();
  r.zones = [...zones].map(([what, v]) => ({ what, ...v }));
  r.tiles = tiles;
  r.trace = trace;
  r.ms = Math.round(performance.now() - t0);
  r.undying = !!clip.undying;
  return r;
}

function failures(r) {
  const bad = [];
  for (const e of r.errors) bad.push(`error in cut ${e.cut} at ${e.t} s: ${e.message}${e.stack ? '\n' + e.stack : ''}`);
  if (r.died) bad.push(`the hero is ${r.died.state === 'dead' ? 'dead' : `out of play (state "${r.died.state}")`} in cut ${r.died.cut} at ${r.died.t} s`);
  for (const f of r.drawFaults) bad.push(`draw fault: ${f}`);
  for (const z of r.zones) bad.push(`lettering in YouTube's way (${z.what}) in "${z.cut}" at ${z.t} s: it reaches x ${z.box[0]}..${z.box[2]}, y ${z.box[1]}..${z.box[3]}`);
  return bad;
}

function print(r) {
  const pad = (v, n) => String(v).padStart(n);
  console.log(`${r.id}: ${r.hero}${r.loadout ? ' (' + r.loadout + ')' : ''}${r.skin ? ', skin ' + r.skin : ''}, seed ${r.seed}, ${r.size} at ${r.fps} fps, ${r.length} s (${r.frames} frames), ${r.cuts.length} cut${r.cuts.length === 1 ? '' : 's'}`);
  console.log('  cut                   secs  level  kills  damage  blows  hurt   low hp    alive   in frame     cover   says');
  for (const c of r.cuts) {
    const pc = (v) => `${Math.round(v * 100)}%`;
    console.log(
      `  ${String(c.cut).padEnd(2)}${c.name.slice(0, 18).padEnd(18)}${pad(c.len.toFixed(2), 6)}${pad(c.level === c.endLevel ? c.level : `${c.level}>${c.endLevel}`, 7)}${pad(c.kills, 7)}${pad(c.dealt, 8)}${pad(c.hits, 7)}${pad(c.hurt, 6)}${pad(`${c.lowest}/${c.maxHp}`, 9)}${pad(`${c.from.alive}>${c.to.alive}`, 9)}${pad(`${c.from.seen}>${c.to.seen}`, 11)}${pad(`${pc(c.from.cover)}>${pc(c.to.cover)}`, 10)}   ${c.said.join(' / ')}`,
    );
  }
  for (const c of r.cuts) console.log(`  ${String(c.cut).padEnd(2)}${c.name.slice(0, 18).padEnd(18)} ${c.build}${c.downs ? `   (downed ${c.downs} times)` : ''}   [${c.start} > ${c.end}]`);
  const a = r.cuts[0];
  const z = r.cuts[r.cuts.length - 1];
  if (a && z) console.log(`  first frame: ${a.from.seen} enemies in the picture, over ${Math.round(a.from.cover * 100)}% of it. Last frame: ${z.to.seen}, over ${Math.round(z.to.cover * 100)}%.`);
  for (const n of r.notes) console.log(`  note: ${n}`);
  if (r.trace.length) console.log(r.trace.join('\n'));
  console.log(`  played in ${r.ms} ms`);
}

// ------------------------------------------------------------------ diagrams

const TYPE_RGB = { grub: [214, 96, 150], skitter: [240, 200, 80], brute: [190, 70, 60], spitter: [140, 200, 90], wisp: [180, 140, 250], bloat: [250, 140, 60], shade: [90, 70, 130], lancer: [230, 230, 230] };
const _p = new THREE.Vector3();

function blank(w, h, rgb) {
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = rgb[0];
    rgba[i * 4 + 1] = rgb[1];
    rgba[i * 4 + 2] = rgb[2];
    rgba[i * 4 + 3] = 255;
  }
  return { w, h, rgba };
}
function dot(img, X, Y, rgb, a = 1) {
  if (X < 0 || Y < 0 || X >= img.w || Y >= img.h) return;
  const o = (Y * img.w + X) * 4;
  for (let i = 0; i < 3; i++) img.rgba[o + i] = Math.round(img.rgba[o + i] * (1 - a) + rgb[i] * a);
}
function disc(img, cx, cy, r, rgb, a = 1, ring = 0) {
  const R = Math.max(0.8, r);
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) {
    for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= R && (!ring || d >= R - ring)) dot(img, x, y, rgb, a);
    }
  }
}
function box(img, x0, y0, x1, y1, rgb, a = 1) {
  for (let x = Math.round(x0); x <= Math.round(x1); x++) {
    dot(img, x, Math.round(y0), rgb, a);
    dot(img, x, Math.round(y1), rgb, a);
  }
  for (let y = Math.round(y0); y <= Math.round(y1); y++) {
    dot(img, Math.round(x0), y, rgb, a);
    dot(img, Math.round(x1), y, rgb, a);
  }
}
/** Fill polygons (x, y pairs, in pixels), even-odd. */
function fill(img, polys, rgb, a) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of polys) {
    for (let i = 1; i < p.length; i += 2) {
      lo = Math.min(lo, p[i]);
      hi = Math.max(hi, p[i]);
    }
  }
  for (let y = Math.max(0, Math.floor(lo)); y <= Math.min(img.h - 1, Math.ceil(hi)); y++) {
    const xs = [];
    const yy = y + 0.5;
    for (const p of polys) {
      const n = p.length / 2;
      for (let i = 0; i < n; i++) {
        const x0 = p[i * 2];
        const y0 = p[i * 2 + 1];
        const x1 = p[((i + 1) % n) * 2];
        const y1 = p[((i + 1) % n) * 2 + 1];
        if (y0 <= yy === y1 <= yy) continue;
        xs.push(x0 + ((yy - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.round(xs[i])); x < Math.min(img.w, Math.round(xs[i + 1])); x++) dot(img, x, y, rgb, a);
  }
}
const rgbOf = (c) => {
  const v = hex(c);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

/** One moment of the clip, as a diagram through the cut's lens. */
function diagram(take, g, rec, ink, n) {
  const W = tile;
  const H = Math.round((tile * take.h) / take.w);
  const cam = take.camera();
  const low = g.world.theme.low;
  const img = blank(W, H, low.map((v) => Math.round(v * 200)));
  const px = (H / 2 / Math.tan((cam.fov * Math.PI) / 360)) * 1; // pixels a metre is, a metre away
  const see = (x, y, z) => {
    _p.set(x, y, z).project(cam);
    if (_p.z < -1 || _p.z > 1) return null;
    const d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z);
    return [(_p.x * 0.5 + 0.5) * W, (1 - (_p.y * 0.5 + 0.5)) * H, px / Math.max(0.5, d)];
  };
  // what stands on the map near the hero: a tree is its canopy (dark), anything else a grey block
  for (const b of g.world.boxes) {
    const bx = (b.minX + b.maxX) / 2;
    const bz = (b.minZ + b.maxZ) / 2;
    if (Math.hypot(bx - take.hero.x, bz - take.hero.z) > 70) continue;
    const s = see(bx, b.maxY, bz);
    if (!s) continue;
    if (b.canopy) disc(img, s[0], s[1], b.canopy * s[2], [30, 70, 40], 0.8);
    else disc(img, s[0], s[1], (Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2) * s[2], [120, 120, 120], 0.8);
  }
  // what the weapons, shots, zones and pickups asked to have drawn
  for (const a of rec || []) {
    const [, x, y, z, sx, , sz, , ry, , color] = a;
    if (![x, y, z].every(Number.isFinite)) continue;
    const rgb = typeof color === 'number' ? rgbOf(color) : [255, 255, 255];
    const hx = Math.max(Math.abs(sx) || 0.3, 0.15) / 2;
    const hz = Math.max(Math.abs(sz) || 0.3, 0.15) / 2;
    if (Math.max(hx, hz) > 2 * Math.min(hx, hz)) {
      // something long (a wave, a trail of ice, a beam along the ground): its footprint, turned as it is turned
      const c = Math.cos(ry || 0);
      const n = Math.sin(ry || 0);
      const quad = [];
      for (const [u, v] of [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]) {
        const q = see(x + u * c + v * n, y, z - u * n + v * c);
        if (q) quad.push(q[0], q[1]);
      }
      if (quad.length === 8) fill(img, [quad], rgb, 0.45);
      continue;
    }
    const s = see(x, y, z);
    if (!s) continue;
    disc(img, s[0], s[1], Math.min(Math.max(hx, hz) * s[2], W), rgb, 0.45);
  }
  // the enemies, far ones first
  const list = g.enemies.list.filter((e) => e.alive).map((e) => ({ e, s: see(e.x, e.y + e.h * 0.5, e.z) }));
  list.sort((a, b) => (a.s ? a.s[2] : 0) - (b.s ? b.s[2] : 0));
  for (const { e, s } of list) {
    if (!s) continue;
    const rgb = e.slowT > 0 ? [110, 190, 255] : TYPE_RGB[e.type.id] || [200, 200, 200];
    disc(img, s[0], s[1], e.r * s[2], [20, 16, 28], 1);
    disc(img, s[0], s[1], e.r * s[2] - 1, rgb, 1);
  }
  const h = take.hero;
  const hs = see(h.x, h.y + 0.9, h.z);
  if (hs) {
    disc(img, hs[0], hs[1], Math.max(3, 0.6 * hs[2]), [255, 255, 255], 1);
    disc(img, hs[0], hs[1], Math.max(5, 0.6 * hs[2] + 2), [0, 0, 0], 1, 1.5);
  }
  // the lettering, and where YouTube's own goes
  const k = H / 100;
  if (ink) for (const op of ink.ops) fill(img, op.pts.map((p) => p.map((v, i) => (i % 2 ? H / 2 - v * k : W / 2 + v * k))), rgbOf(op.color), op.alpha);
  if (Math.abs(take.w / take.h - 9 / 16) < 0.01) for (const z of KEEP_CLEAR) box(img, Math.max(0, W / 2 + z.box[0] * k), Math.max(0, H / 2 - z.box[3] * k), Math.min(W - 1, W / 2 + z.box[2] * k), Math.min(H - 1, H / 2 - z.box[1] * k), [255, 60, 60], 0.7);
  const c = take.census();
  label(img, `${(n / take.fps).toFixed(2)}s ${take.cut.name}`, 4, 4, 1);
  label(img, `lv ${g.level}  ${c.seen} seen  ${g.kills} kills`, 4, 12, 1);
  return img;
}

function sheetOf(tiles, n) {
  const w = tiles[0].w;
  const h = tiles[0].h;
  const rows = Math.ceil(tiles.length / n);
  const img = blank(Math.min(n, tiles.length) * (w + 4) + 4, rows * (h + 4) + 4, [24, 22, 30]);
  tiles.forEach((t, i) => {
    const ox = 4 + (i % n) * (w + 4);
    const oy = 4 + Math.floor(i / n) * (h + 4);
    for (let y = 0; y < h; y++) t.rgba.copy(img.rgba, ((oy + y) * img.w + ox) * 4, y * w * 4, (y + 1) * w * 4);
  });
  return img;
}

// ------------------------------------------------------------------ go

if (checking) {
  const r = await playOnce();
  const bad = failures(r);
  let same = null;
  if (twice) {
    const again = await playOnce();
    same = r.cuts.every((c, i) => c.start === again.cuts[i].start && c.end === again.cuts[i].end && c.kills === again.cuts[i].kills);
    if (!same) bad.push('played twice, it did not come out the same: ' + r.cuts.map((c, i) => `${c.end}/${again.cuts[i].end}`).join(' '));
  }
  if (asJson) console.log(JSON.stringify({ ...r, tiles: undefined, same, failed: bad }, null, 2));
  else {
    print(r);
    if (same) console.log('  played twice: the same both times');
    if (bad.length) console.log(`\nFAILED\n  ${bad.join('\n  ')}`);
    else console.log('\nok');
  }
  process.exit(bad.length ? 1 : 0);
} else {
  const { lengthOf } = await import(pathToFileURL(path.join(CLIPS, 'kit.js')).href);
  const fps = opts.fps || clip.fps || 60;
  const frames = Math.round(lengthOf(clip) * fps);
  const times = at ? at.split(',').map(Number) : Array.from({ length: 8 }, (_, i) => (i * (frames - 1)) / 7 / fps);
  const want = times.map((t) => Math.max(0, Math.min(frames - 1, Math.round(t * fps))));
  const r = await playOnce(want);
  const bad = failures(r);
  if (!r.tiles.length) {
    console.error('No frames: ' + bad.join('; '));
    process.exit(1);
  }
  if (bad.length) console.log(`Problems (see "check"):\n  ${bad.join('\n  ')}`);
  const file = out || path.join(ROOT, 'shorts', 'clips', `${id}-plan.png`);
  console.log(writePng(file, sheetOf(r.tiles, cols)));
}
