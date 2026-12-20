// Headless checks of every hero and of the toolkit made for working on them (tools/hero.mjs,
// tools/photo.mjs, tools/lib/*). Every hero goes through the same audit as `node tools/hero.mjs check`:
// wired in everywhere (data, weapon, ability, icons, gear, skins), within its triangle budget,
// standing on the ground, whole in every pose and wearing every weapon, and playing a short bot run
// without an error. Then the toolkit itself: pictures, the stand-in game and its bot, and a new
// hero made by the scaffold in a scratch copy of the game. Run with: npm test

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { suite, makeGame, Bot, CHARACTERS } from '../tools/lib/headless.mjs';
import { checkHero } from '../tools/lib/herocheck.mjs';
import { render, gather, encodePng, label } from '../tools/lib/raster.mjs';
import { build, expand, POSES } from '../tools/lib/subjects.mjs';

const { check, done } = suite();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------- every hero
for (const ch of CHARACTERS) {
  const res = await checkHero(ch, { secs: 20 });
  const fails = res.filter((r) => r.level === 'fail');
  const warns = res.filter((r) => r.level === 'warn');
  check(`${ch.name} is wired in, stands, poses and plays (${res.length} checks)`, !fails.length, fails.length ? fails.map((r) => `${r.what}: ${r.fix}`).join('; ') : warns.map((r) => `warn: ${r.what}`).join('; '));
}

// ---------------------------------------------------------------- pictures
{
  const zip = await build('hero:zip', { pose: 'run' });
  const items = gather(zip.root);
  const clear = render(items, { size: 96, bg: 'transparent', ground: false });
  const at = (img, x, y) => [...img.rgba.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4)];
  check('a picture on a transparent background is clear round the edge and solid in the middle', at(clear, 0, 0)[3] === 0 && at(clear, 48, 48)[3] === 255, `${at(clear, 0, 0)} / ${at(clear, 48, 48)}`);
  const white = render(items, { size: 96, bg: 'white', ground: true });
  check('and on white, white round the edge', at(white, 0, 0).join() === '255,255,255,255');
  const png = encodePng(white);
  check('it encodes as a PNG', png.subarray(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 96);
  const before = white.rgba.reduce((n, v, i) => n + (i % 4 === 0 && v < 60 ? 1 : 0), 0);
  label(white, 'ZIP 1', 2, 2, 2);
  const after = white.rgba.reduce((n, v, i) => n + (i % 4 === 0 && v < 60 ? 1 : 0), 0);
  check('a label writes dark letters on it', after > before + 20, `${after - before} dark pixels`);
  check('every group of subjects expands to its members', (await expand('heroes')).length === CHARACTERS.length && (await expand('skins')).length > CHARACTERS.length);
  const bad = [];
  for (const id of ['enemy:brute', 'boss:mossback', 'prop:chest', 'fx:gem', 'gear:sixgun+', 'hero:kai/aloha']) {
    try {
      const s = await build(id);
      if (!gather(s.root).length) bad.push(`${id}: nothing to draw`);
    } catch (e) {
      bad.push(`${id}: ${e.message}`);
    }
  }
  check('one of every kind of subject builds', !bad.length, bad.join('; '));
  // a model taken out of the game must come off the list too, or `photo.mjs fx` and `modelshots.mjs fx` stop on it
  const { Batch } = await import('../src/fx.js');
  const kinds = new Batch(new THREE.Group()).kinds;
  const gone = (await expand('fx')).map((s) => s.slice(3)).filter((id) => !kinds[id]);
  check('every fx subject is a model the game still has', !gone.length, gone.join(', '));
  let refused = '';
  try {
    await build('hero:nobody');
  } catch (e) {
    refused = e.message;
  }
  check('an unknown subject is refused with the list of real ones', /no hero "nobody".*zip/.test(refused), refused);
  check('every pose has a movement state', Object.values(POSES).every((p) => typeof p.state === 'string' && p.about));
}

// ---------------------------------------------------------------- the stand-in game and its bot
{
  const g = await makeGame({ seed: 4 });
  g.startRun('dusty');
  check('the stand-in game starts a run as any hero, locked ones too', g.state === 'play' && g.run.character.id === 'dusty' && g.run.weapons[0].def.id === 'sixgun');
  const bot = new Bot(g).play(60);
  const r = bot.report();
  check('the bot plays it: kills, levels, uses the ability, takes its cards', r.kills > 10 && r.level > 1 && r.abilityUses > 0 && r.cards === r.level - 1 && !g.ui.tray, `${r.kills} kills, level ${r.level}, ${r.abilityUses} uses, ${r.cards} cards`);
  check('and nothing throws or draws a broken shape', !r.errors.length && !r.drawFaults.length && r.draws > 100, JSON.stringify(r.errors[0] || r.drawFaults[0] || ''));

  const frail = await makeGame({ seed: 4 });
  frail.startRun('shank');
  const imm = new Bot(frail, { immortal: true, style: 'still' });
  frail.hp = 1;
  frail.hurtCd = frail.invulnT = 0; // past the start's grace
  frail.hurtPlayer(50, null);
  check('an immortal bot counts a death as a down and plays on', imm.downs === 1 && frail.hp === frail.stats.maxHp && frail.state === 'play' && imm.hurt > 0);
}

// ---------------------------------------------------------------- the scaffold
{
  const dry = spawnSync(process.execPath, [path.join(ROOT, 'tools/hero.mjs'), 'new', 'zed', '--name', 'Zed', '--json'], { encoding: 'utf8' });
  const plan = dry.status === 0 ? JSON.parse(dry.stdout) : null;
  check('the scaffold says where a new hero goes, and writes nothing unasked', plan && !plan.written && plan.places.map((p) => p.file).join() === 'src/data.js,src/abilities.js,src/icons.js' && !fs.readFileSync(path.join(ROOT, 'src/data.js'), 'utf8').includes("id: 'zed'"), dry.stderr);
  check('a new hero goes in before the locked ones', !CHARACTERS.some((c) => c.unlock) || (plan && plan.places[0].where === 'CHARACTERS, before the locked heroes'), plan && plan.places[0].where);
  const taken = spawnSync(process.execPath, [path.join(ROOT, 'tools/hero.mjs'), 'new', 'kai'], { encoding: 'utf8' });
  check('it refuses a hero that exists', taken.status === 1 && /already a hero/.test(taken.stderr));

  // written into a scratch copy of the game, the new hero passes its audit but for its TODOs
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'megalock-scaffold-'));
  try {
    for (const d of ['src', 'tools']) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true, filter: (f) => !f.includes('__pycache__') });
    fs.mkdirSync(path.join(tmp, 'tests'));
    fs.copyFileSync(path.join(ROOT, 'tests/art.test.mjs'), path.join(tmp, 'tests/art.test.mjs'));
    fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(tmp, 'package.json'));
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'junction');
    const made = spawnSync(process.execPath, ['tools/hero.mjs', 'new', 'zed', '--name', 'Zed', '--like', 'dusty', '--weapon', 'mines', '--write'], { cwd: tmp, encoding: 'utf8' });
    const audit = spawnSync(process.execPath, ['tools/hero.mjs', 'check', 'zed', '--json', '--secs', '15'], { cwd: tmp, encoding: 'utf8' });
    const res = audit.stdout ? JSON.parse(audit.stdout).zed : [];
    const fails = res.filter((r) => r.level === 'fail').map((r) => r.what);
    check('a hero made by the scaffold builds, stands, poses and plays; only its TODOs fail', made.status === 0 && res.length > 20 && fails.length === 2 && fails.every((w) => /blurb|desc/.test(w)), made.stderr || audit.stderr || fails.join('; '));
  } finally {
    fs.unlinkSync(path.join(tmp, 'node_modules'));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

done();
