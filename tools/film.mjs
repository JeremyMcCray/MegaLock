// The hero films (src/cine/films) without a browser: contact sheets, single frames, and a check.
//
//   node tools/film.mjs zip                          the whole film on one sheet (24 frames)
//   node tools/film.mjs zip --shot 2                 one shot, closer together (0 is the first; 'splash' the card)
//   node tools/film.mjs zip --shot 2 --from 0.4 --to 0.9 --frames 8       a stretch of it
//   node tools/film.mjs zip --at 3.2,5.1             frames at full size, at these seconds of the film
//   node tools/film.mjs zip --shot 2 --at 0.45       ... or of the shot
//   node tools/film.mjs zip --skin <id>              in another skin
//   node tools/film.mjs check zip                    does it hold up? (also: check, for all of them)
//   node tools/film.mjs shorts/kai                   a tall one (src/cine/shorts), and all of the above for it
//
// Other options: --cols 4, --size 384 (a tile's width; 960 for --at), --aspect 1.78 (0.5625 for a tall one), --out file.png, --ss 1|2.
// It prints where the picture went: open it to look. The picture is close to the game's, not the
// same (tools/lib/filmshot.mjs says what is left out). At most five of these run at once, the others wait.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeShow } from './lib/filmshot.mjs';
import { checkFilm } from './lib/filmcheck.mjs';
import { writePng, label } from './lib/raster.mjs';
import { takeSlot } from './lib/slots.mjs';

const args = process.argv.slice(2);
const opt = {};
const words = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[++i] : true;
  else words.push(args[i]);
}
const inside = (dir) =>
  fs
    .readdirSync(fileURLToPath(new URL(`../src/cine/${dir}/`, import.meta.url)))
    .filter((f) => f.endsWith('.js') && f !== 'index.js')
    .map((f) => f.slice(0, -3));
const films = [...inside('films'), ...inside('shorts').map((f) => `shorts/${f}`)];

if (!words.length) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n\n')[0].replace(/^\/\/ ?/gm, ''));
  console.log(`\nFilms: ${films.join(' ')}`);
  process.exit(0);
}

/** Pictures of one size into a sheet, `cols` across, with a thin gap. */
function tile(list, cols) {
  const { w, h } = list[0].img;
  const G = 3;
  const rows = Math.ceil(list.length / cols);
  const W = Math.min(cols, list.length) * (w + G) - G;
  const H = rows * (h + G) - G;
  const rgba = Buffer.alloc(W * H * 4, 255);
  list.forEach(({ img, text }, i) => {
    if (text) label(img, text, 5, 4, w > 700 ? 3 : 2);
    const x0 = (i % cols) * (w + G);
    const y0 = Math.floor(i / cols) * (h + G);
    for (let y = 0; y < h; y++) img.rgba.copy(rgba, ((y0 + y) * W + x0) * 4, y * w * 4, (y + 1) * w * 4);
  });
  return { w: W, h: H, rgba };
}

if (words[0] === 'check') {
  let bad = 0;
  for (const id of words.length > 1 ? words.slice(1) : films) {
    const free = takeSlot();
    const { lines, faults, notes } = await checkFilm(id);
    free(); // or a check of them all would end up waiting for itself
    console.log(`\n${id}`);
    for (const l of lines) console.log(`  ${l}`);
    for (const n of notes) console.log(`  note  ${n}`);
    for (const f of faults) console.log(`  FAIL  ${f}`);
    if (!faults.length) console.log('  passes');
    bad += faults.length;
  }
  process.exit(bad ? 1 : 0);
}

const id = words[0];
if (!films.includes(id)) {
  console.error(`No film for "${id}". Films: ${films.join(' ')}`);
  process.exit(1);
}
takeSlot();
const single = opt.at !== undefined;
const tall = id.startsWith('shorts/');
const size = +opt.size || (tall ? (single ? 720 : 270) : single ? 960 : 384);
const show = await makeShow(id, { width: size, height: Math.round(size / (+opt.aspect || (tall ? 9 / 16 : 16 / 9))), skin: typeof opt.skin === 'string' ? opt.skin : '' });
const { cine } = show;
const last = cine.shots.length - 1;
const { cardAt: card } = cine;
const n = opt.shot === undefined ? -1 : opt.shot === 'splash' ? card : +opt.shot;
if (n > last || Number.isNaN(n) || (n < 0 && opt.shot !== undefined)) {
  console.error(card < 0 ? `${id} has shots 0 (the grid it opens on) to ${last}, and no card` : `${id} has shots 0 to ${last - 1} and 'splash'`);
  process.exit(1);
}
const base = n < 0 ? 0 : cine.starts[n];
const end = n < 0 ? show.length : base + cine.shots[n].secs;
let times;
if (single) times = String(opt.at).split(',').map((v) => base + +v);
else {
  const from = base + (+opt.from || 0);
  const to = Math.min(end, opt.to === undefined ? end : base + +opt.to);
  const count = +opt.frames || (n < 0 ? 24 : 12);
  // from the first frame of the stretch to just before its end
  times = Array.from({ length: count }, (_, i) => from + ((to - from - 0.02) * i) / Math.max(1, count - 1));
}
const pics = [];
for (const t of times.sort((a, b) => a - b)) {
  show.to(Math.max(t, 1e-4));
  if (cine.over) break;
  const at = cine.i === card ? 'splash' : cine.i;
  pics.push({ img: show.draw({ ss: +opt.ss || (single ? 2 : 1) }), text: `${cine.T.toFixed(2)} shot ${at} ${cine.rt.toFixed(2)}` });
}
const dir = path.join(os.tmpdir(), 'megalock-films');
const name = [id, n >= 0 ? `shot${opt.shot}` : '', opt.at ? `at${opt.at}` : '', typeof opt.skin === 'string' ? opt.skin : ''].filter(Boolean).join('-').replace(/[^\w.-]+/g, '_');
const file = typeof opt.out === 'string' ? opt.out : path.join(dir, `${name}.png`);
console.log(`${id}: ${show.length.toFixed(2)} s, ${card < 0 ? `${last + 1} shots, the first of them the grid` : `${last} shots and the card`}. Cuts at ${cine.starts.map((v) => v.toFixed(2)).join(' ')}`);
console.log(writePng(file, tile(pics, single ? Math.min(+opt.cols || 1, pics.length) : +opt.cols || (tall ? 8 : 4))));
