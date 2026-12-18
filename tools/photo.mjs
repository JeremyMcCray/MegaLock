// Pictures of the game's models on a blank background, drawn in node: no browser, no graphics card,
// one core, a second or two a picture. Made for an agent (or a person) who wants to look at a hero,
// a pose, a skin, a weapon or a creature without starting the game.
//
//   node tools/photo.mjs hero:rook                         one picture, three-quarter view, white
//   node tools/photo.mjs hero:kai/aloha --view turn:8      eight views round him, in one sheet
//   node tools/photo.mjs hero:snik --pose run,slide,ride   one picture a pose
//   node tools/photo.mjs hero:shank --pose run --frames 8 --every 0.05     an animation strip
//   node tools/photo.mjs heroes --same-scale --view front  every hero side by side at one scale
//   node tools/photo.mjs hero:zip --gear sixgun,halo+ --bg transparent --size 1024 --out zip.png
//
// Run with --help for every option and --list for every subject and pose. The last line it prints
// is the path of what it wrote (with --json, a JSON summary instead).

import os from 'node:os';
import path from 'node:path';
import { render, gather, sheet, writePng, label, boundsOf, frameOf, trisOf } from './lib/raster.mjs';
import { build, expand, listSubjects, POSES, advance } from './lib/subjects.mjs';

const HELP = `node tools/photo.mjs <subject ...> [options]

Subjects  hero:<id>  hero:<id>/<skin>  gear:<weapon>[+]  enemy:<id>  boss:<id>  prop:<id>  fx:<id>
          or a whole group: heroes skins gear enemies bosses props fx         (--list names them all)
          gear: is the pieces alone, inner parts and all; hero:rook --gear riptide+ shows it worn.
          fx: models the game colours per copy (gems, power-ups) are shown in a stand-in blue

  --view v[,v]     front back left right 3q (default) top, an angle in degrees, all (the five
                   named), or turn:N (N views evenly round)
  --pose p[,p]     heroes only: ${Object.keys(POSES).join(' ')}
  --t s            seconds into the pose before the picture (default 1.5; for intro, how far in)
  --frames N       N pictures, --every s apart (default 0.06), after --t: an animation strip
  --gear ids       heroes: weapons worn, e.g. sixgun,halo+ (+ is evolved), all, all+
  --set k=v,...    set fields on the hero model first (e.g. perch=2 for Snik over the saddle)
  --bg colour      white (default) transparent black grey green paper #rrggbb
  --size px        each picture's width and height (default 512; 320 in sheets)
  --pitch deg      camera height (default 17; 75 for top)    --zoom k   closer (>1) or farther
  --same-scale     draw every subject at one scale (to compare sizes)
  --no-ground      leave out the floor disc (it shows whether feet meet y = 0)
  --no-ink         leave out the outline          --no-label   leave the names off
  --cols N         sheet width in pictures         --separate  one file a picture, no sheet
  --rough k        enemies: grid coarseness (1.8 is Minimal graphics)
  --out path       a .png file, or a folder (default <temp>/megalock_photos)
  --json           print a JSON summary: files, subjects, triangles
`;

// ------------------------------------------------------------------ arguments

const argv = process.argv.slice(2);
const flags = new Set();
const opts = {};
const subjects = [];
const VALUED = ['view', 'pose', 't', 'frames', 'every', 'gear', 'set', 'bg', 'size', 'pitch', 'zoom', 'cols', 'rough', 'out', 'on'];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    if (VALUED.includes(k)) opts[k] = argv[++i];
    else flags.add(k);
  } else subjects.push(a);
}
if (flags.has('help') || flags.has('h') || (!subjects.length && !flags.has('list'))) {
  console.log(HELP);
  process.exit(subjects.length || flags.has('help') ? 0 : 1);
}
if (flags.has('list')) {
  const L = await listSubjects();
  for (const k in L) console.log(`${k.padEnd(6)} ${L[k].join(' ')}`);
  console.log(`pose   ${Object.entries(POSES).map(([k, p]) => `${k} (${p.about})`).join(', ')}`);
  process.exit(0);
}

const D = Math.PI / 180;
const NAMED = { front: [0, 17], back: [180, 17], left: [90, 12], right: [-90, 12], '3q': [28, 17], top: [0, 75] };
function views(spec = '3q') {
  const out = [];
  for (const v of spec.split(',')) {
    if (v === 'all') for (const k of ['front', '3q', 'left', 'back', 'right']) out.push({ name: k, yaw: NAMED[k][0] * D, pitch: NAMED[k][1] * D });
    else if (v.startsWith('turn:')) {
      const n = Math.max(1, +v.slice(5) || 8);
      for (let i = 0; i < n; i++) out.push({ name: `${Math.round((360 * i) / n)}°`, yaw: ((360 * i) / n) * D, pitch: 17 * D });
    } else if (NAMED[v]) out.push({ name: v, yaw: NAMED[v][0] * D, pitch: NAMED[v][1] * D });
    else if (Number.isFinite(+v)) out.push({ name: `${v}°`, yaw: +v * D, pitch: 17 * D });
    else throw new Error(`view "${v}": front back left right 3q top all turn:N or degrees`);
  }
  if (opts.pitch !== undefined) for (const o of out) o.pitch = +opts.pitch * D;
  return out;
}
const set = {};
for (const kv of (opts.set || '').split(',').filter(Boolean)) {
  const [k, v] = kv.split('=');
  set[k] = v === 'true' ? true : v === 'false' ? false : Number.isFinite(+v) ? +v : v;
}
const poses = (opts.pose || 'idle').split(',');
const gear = opts.gear ? (opts.gear === 'all' || opts.gear === 'all+' ? opts.gear : opts.gear.split(',')) : null;
const frames = Math.max(1, +opts.frames || 1);
const every = +opts.every || 0.06;
const bg = opts.bg || 'white';

// ------------------------------------------------------------------ the pictures

const list = [];
for (const s of subjects) list.push(...(await expand(s)));
const vs = views(opts.view);
const shots = []; // { tag, items, view, ground }
const t0 = Date.now();
try {
  for (const spec of list) {
    const isHero = spec.startsWith('hero:');
    for (const pose of isHero ? poses : ['idle']) {
      const sub = await build(spec, { pose, t: opts.t === undefined ? undefined : +opts.t, gear, set, rough: opts.rough ? +opts.rough : undefined, on: opts.on });
      for (let f = 0; f < frames; f++) {
        if (f > 0) advance(sub.model, pose, every, set);
        const items = gather(sub.root);
        const tag = sub.name + (frames > 1 ? ` t+${(f * every).toFixed(2)}` : '');
        for (const v of vs) shots.push({ tag: vs.length > 1 ? `${tag} ${v.name}` : tag, file: `${tag} ${vs.length > 1 ? v.name : ''}`, items, view: v, ground: sub.ground, subject: spec });
      }
      if (!isHero) break;
    }
  }
} catch (e) {
  console.error('photo:', e.message);
  process.exit(1);
}

const many = shots.length > 1;
const asSheet = many && !flags.has('separate');
const size = +opts.size || (asSheet ? 320 : 512);
let frame = null;
if (flags.has('same-scale')) {
  const box = boundsOf(shots[0].items);
  for (const s of shots) box.union(boundsOf(s.items));
  frame = frameOf(box);
}

const outArg = opts.out;
const outDir = outArg && !outArg.toLowerCase().endsWith('.png') ? outArg : outArg ? path.dirname(outArg) : path.join(os.tmpdir(), 'megalock_photos');
const slug = (s) => s.replace(/[^a-z0-9+]+/gi, '_').replace(/^_|_$/g, '').toLowerCase();
const written = [];
const pics = shots.map((s) => {
  const img = render(s.items, { size, yaw: s.view.yaw, pitch: s.view.pitch, bg, ground: s.ground && !flags.has('no-ground'), ink: !flags.has('no-ink'), frame, zoom: opts.zoom ? +opts.zoom : 1 });
  return { img, label: flags.has('no-label') ? '' : s.tag, s };
});
if (asSheet) {
  const cols = +opts.cols || (vs.length > 1 && vs.length <= 8 ? vs.length : Math.min(4, Math.ceil(Math.sqrt(pics.length))));
  const name = outArg && outArg.toLowerCase().endsWith('.png') ? outArg : path.join(outDir, `${slug(subjects.join(' '))}_${slug(opts.pose || '')}_${slug(opts.view || '3q')}.png`.replace(/__+/g, '_'));
  written.push(writePng(name, sheet(pics, cols, bg)));
} else {
  for (const p of pics) {
    if (!flags.has('no-label') && !many) label(p.img, p.label, 8, 8, size >= 400 ? 3 : 2);
    const name = outArg && outArg.toLowerCase().endsWith('.png') && !many ? outArg : path.join(outDir, `${slug(p.s.file)}.png`);
    written.push(writePng(name, p.img));
  }
}

const tris = Object.fromEntries([...new Set(shots.map((s) => s.tag.split(' ')[0]))].map((k) => [k, Math.round(trisOf(shots.find((s) => s.tag.split(' ')[0] === k).items))]));
if (flags.has('json')) console.log(JSON.stringify({ files: written, pictures: shots.length, triangles: tris, ms: Date.now() - t0 }, null, 1));
else {
  for (const [k, n] of Object.entries(tris)) console.log(`  ${k.padEnd(24)} ${String(n).padStart(6)} tris`);
  console.log(`${shots.length} picture${many ? 's' : ''} in ${Date.now() - t0} ms`);
  for (const f of written) console.log(f);
}
