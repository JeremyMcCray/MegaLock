// Start a new test file: tests/<name>.test.mjs, from a template that already runs and passes, using
// the stand-in game and the bot (tools/lib/headless.mjs), and add it to `npm test`.
//
//   node tools/newtest.mjs frostbite                 tests/frostbite.test.mjs, playing Rook
//   node tools/newtest.mjs frostbite --hero kai      playing Kai
//   node tools/newtest.mjs frostbite --no-script     leave package.json alone
//
// Then fill it in and run it: node tests/frostbite.test.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--hero');
const hi = args.indexOf('--hero');
const hero = hi >= 0 ? args[hi + 1] : 'rook';
const fail = (m) => {
  console.error(`newtest: ${m}`);
  process.exit(1);
};
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) fail('give a name: lower-case letters, digits and dashes, e.g. node tools/newtest.mjs frostbite');
const { CHARACTERS } = await import('../src/data.js');
if (!CHARACTERS.some((c) => c.id === hero)) fail(`no hero "${hero}". There are: ${CHARACTERS.map((c) => c.id).join(', ')}`);
const file = path.join(ROOT, 'tests', `${name}.test.mjs`);
if (fs.existsSync(file)) fail(`tests/${name}.test.mjs already exists`);

const text = `// Headless checks of TODO: what this file is about, in a line or two. The game is the real thing
// (Game's own methods, the enemies, weapons, abilities, shots, pickups, the movement controller and a
// generated map) on stand-ins for the page, the renderer and the sound: see tools/lib/headless.mjs.
// Run with: npm test   (or on its own: node tests/${name}.test.mjs)

import { suite, makeGame, Bot } from '../tools/lib/headless.mjs';

const { check, done } = suite();

{
  // a run as ${hero}, on a map made from a seed (the same seed makes the same map)
  const g = await makeGame({ seed: 7 });
  g.startRun('${hero}');
  check('the run starts', g.state === 'play' && g.run.character.id === '${hero}');

  // drive it by hand: hold keys (g.input.keys), press them once (g.input.edges), turn (g.cam.yaw),
  // and step frames. Actions: forward back left right jump crouch dash ability interact.
  const from = { ...g.pc.pos };
  g.input.keys.add('forward');
  for (let i = 0; i < 60; i++) g.frameStep(1 / 60);
  g.input.keys.clear();
  const moved = Math.hypot(g.pc.pos.x - from.x, g.pc.pos.z - from.z);
  check('a second of holding forward moves the hero', moved > 1, \`\${moved.toFixed(1)} m\`);

  // or let the bot play: it kites, hops, fetches gems, uses the ability and takes cards.
  // immortal: a death refills health and is counted (report().downs) instead of ending the run.
  const r = new Bot(g, { immortal: true }).play(30).report();
  check('half a minute of play throws nothing and draws nothing broken', !r.errors.length && !r.drawFaults.length, JSON.stringify(r.errors[0] || r.drawFaults[0] || ''));
  check('and kills something', r.kills > 0, \`\${r.kills} kills, \${r.dealt} damage\`);

  // what else there is to look at: g.run (weapons, tomes, items), g.stats, g.hp, g.level, g.kills,
  // g.enemies.list, g.pickups.gems, g.ability, g.ui.toasts / g.ui.banners / g.ui.tray / g.ui.ended
  // (what the screen would have shown), and r (bot.report(): damage by weapon, hits taken...)
}

done();
`;
fs.writeFileSync(file, text);
console.log(`wrote tests/${name}.test.mjs`);

if (!args.includes('--no-script')) {
  const pj = path.join(ROOT, 'package.json');
  const raw = fs.readFileSync(pj, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const pkg = JSON.parse(raw);
  const cmd = `node tests/${name}.test.mjs`;
  if (!pkg.scripts.test.includes(cmd)) {
    pkg.scripts.test += ` && ${cmd}`;
    fs.writeFileSync(pj, JSON.stringify(pkg, null, 2).replace(/\n/g, eol) + eol);
    console.log('added it to npm test (package.json)');
  }
}
console.log(`run it: node tests/${name}.test.mjs`);
