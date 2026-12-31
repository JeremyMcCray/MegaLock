// The grid of heroes the Shorts end on (src/cine/roster.js), as a picture: 1080 by 1920.
//
//   node tools/roster.mjs                      as things are now: shorts/roster.png
//   node tools/roster.mjs jinwoo               as at the end of his Short: shorts/roster-jinwoo.png
//   node tools/roster.mjs --out grid.png       somewhere else
//   node tools/roster.mjs --released kai,zip   as if these were out
//
// Who is out is RELEASED in src/cine/roster.js. Other options: --size 1080 (its width), --ss 1|2.
// It prints where the picture went: open it to look.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHARACTERS } from '../src/data.js';
import { roster, RELEASED } from '../src/cine/roster.js';
import { makeShow } from './lib/filmshot.mjs';
import { writePng } from './lib/raster.mjs';

const args = process.argv.slice(2);
const opt = {};
let own = '';
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else own = args[i];
}
const known = CHARACTERS.map((c) => c.id);
const asked = opt.released ? opt.released.split(',') : [];
for (const id of [...asked, ...(own ? [own] : [])]) {
  if (known.includes(id)) continue;
  console.error(`No hero "${id}". Heroes: ${known.join(' ')}`);
  process.exit(1);
}
const width = +opt.size || 1080;
const out = opt.released ? new Set([...asked, ...(own ? [own] : [])]) : undefined;
const film = { id: own || known[0], name: 'ROSTER', line: '-', tall: true, set: { floor: null }, shots: [], end: roster({ still: true, own: !!own, out }) };
const show = await makeShow('roster', { film, width, height: Math.round((width * 16) / 9) });
show.to(0.2);
const file = opt.out || fileURLToPath(new URL(`../shorts/roster${own ? `-${own}` : ''}.png`, import.meta.url));
console.log(`in colour: ${[...(out || (own ? new Set([...RELEASED.slice(0, RELEASED.indexOf(own) < 0 ? undefined : RELEASED.indexOf(own)), own]) : RELEASED))].join(' ')}`);
console.log(writePng(path.resolve(file), show.draw({ ss: +opt.ss || 2, shadows: false })));
