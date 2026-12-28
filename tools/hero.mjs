// Tools for making and checking heroes, in node (no browser):
//
//   node tools/hero.mjs list                       every hero: weapon, ability, head, health, skins, loadouts, triangles
//   node tools/hero.mjs check [id ...]             is a hero wired in everywhere it has to be, loadouts and all? (default: all)
//   node tools/hero.mjs stats [id ...] [--levels 1,10,30]     the stat sheet, beside the field's average
//   node tools/hero.mjs sim [id ...] [--secs 120] [--seeds 3] [--style kite|stand|still] [--mortal]
//                                                  a bot plays each hero headless: damage, kills, hits taken, errors
//   A hero in one of its other loadouts (src/data.js: LOADOUTS) is id@loadout: sim kai kai@undertow
//   node tools/hero.mjs new <id> --name "Name" [--title T] [--weapon id] [--ability id] [--like hero] [--head kind] [--write]
//                                                  the code for a new hero, and where each piece goes (--write puts it there)
//
// Every command takes --json for a machine-readable answer. check exits 1 if anything fails.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { gather, trisOf } from './lib/raster.mjs';
import { makeGame, Bot } from './lib/headless.mjs';
import { checkHero, HEAD_KINDS } from './lib/herocheck.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// files are read with their line endings as \n (the shared folder checks out CRLF) and written back in their own
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

const { CHARACTERS, LOADOUTS, loadoutOf, heroAs, baseStats, computeStats } = await import('../src/data.js');
const { WEAPON_BY_ID } = await import('../src/weapons.js');
const { ABILITIES } = await import('../src/abilities.js');
const { SKINS } = await import('../src/skins.js');
const { PlayerModel } = await import('../src/playermodel.js');

// ------------------------------------------------------------------ arguments

const argv = process.argv.slice(2);
const cmd = argv.shift();
const opts = {};
const ids = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) opts[k] = true;
    else opts[k] = argv[++i];
  } else ids.push(a);
}
const JSON_OUT = !!opts.json;
const byId = (id) => CHARACTERS.find((c) => c.id === id);
/** The heroes a list names: ids, or id@loadout for a hero in one of its other loadouts (data.js: heroAs). */
function heroes(list) {
  if (!list.length || list.includes('all')) return CHARACTERS;
  const out = [];
  for (const name of list) {
    const [id, lo] = name.split('@');
    const ch = byId(id);
    if (!ch) {
      console.error(`no hero ${id}. There are: ${CHARACTERS.map((c) => c.id).join(', ')}`);
      process.exit(1);
    }
    if (lo !== undefined && !loadoutOf(id, lo)) {
      console.error(`${ch.name} has no loadout "${lo}". ${(LOADOUTS[id] || []).length ? `There is: ${LOADOUTS[id].map((l) => `${id}@${l.id}`).join(', ')}` : 'They have no other loadout.'}`);
      process.exit(1);
    }
    out.push(lo ? heroAs(ch, lo) : ch);
  }
  return out;
}
/** What to call a hero in a table: its id, and the loadout after an @ if it is in one. */
const tag = (c) => (c.loadout ? `${c.id}@${c.loadout}` : c.id);
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

// ------------------------------------------------------------------ list

function trisOfHero(ch, skin = '') {
  const pm = new PlayerModel(new THREE.Group());
  pm.setCharacter(ch, skin);
  return Math.round(trisOf(gather(pm.group)));
}

if (cmd === 'list') {
  const rows = CHARACTERS.map((c) => ({ id: c.id, name: c.name, title: c.title, weapon: c.weapon, ability: c.ability, head: c.look.head, maxHp: computeStats({ character: c, level: 1, tomes: [], boons: {}, items: [] }).maxHp, skins: (SKINS[c.id] || []).map((s) => s.id), loadouts: (LOADOUTS[c.id] || []).map((l) => ({ id: l.id, title: l.title, weapon: l.weapon })), tris: trisOfHero(c), locked: !!c.unlock }));
  if (JSON_OUT) console.log(JSON.stringify(rows, null, 1));
  else {
    console.log(`${pad('id', 9)}${pad('name', 14)}${pad('weapon', 11)}${pad('ability', 12)}${pad('head', 10)}${lpad('hp', 4)}${lpad('tris', 7)}  ${pad('skins', 12)}loadouts (@id: weapon)`);
    for (const r of rows) console.log(`${pad(r.id, 9)}${pad(r.name, 14)}${pad(r.weapon, 11)}${pad(r.ability, 12)}${pad(r.head, 10)}${lpad(r.maxHp, 4)}${lpad(r.tris, 7)}  ${pad(r.skins.join(' '), 12)}${r.loadouts.map((l) => `@${l.id}: ${l.weapon}`).join(', ')}${r.locked ? '  (starts locked)' : ''}`);
  }
  process.exit(0);
}

// ------------------------------------------------------------------ check

if (cmd === 'check') {
  // a hero's audit covers all its loadouts, so kai@undertow is checked as kai
  const list = [...new Set(heroes(ids).map((c) => c.classic || c))];
  const all = {};
  let fails = 0;
  let warns = 0;
  for (const ch of list) {
    const res = await checkHero(ch, { secs: +opts.secs || undefined });
    all[ch.id] = res;
    const f = res.filter((r) => r.level === 'fail').length;
    const w = res.filter((r) => r.level === 'warn').length;
    fails += f;
    warns += w;
    if (JSON_OUT) continue;
    console.log(`\n${ch.id} (${ch.name}): ${res.length - f - w} pass, ${w} warn, ${f} fail`);
    for (const r of res) {
      if (r.level === 'pass' && !opts.verbose) continue;
      console.log(`  ${r.level.toUpperCase().padEnd(5)}${pad(r.area, 8)}${r.what}${r.fix ? `\n${' '.repeat(15)}-> ${r.fix.replace(/\n/g, '\n' + ' '.repeat(18))}` : ''}`);
    }
  }
  if (JSON_OUT) console.log(JSON.stringify(all, null, 1));
  else console.log(`\n${list.length} hero${list.length > 1 ? 'es' : ''}: ${fails} fail, ${warns} warn${opts.verbose ? '' : ' (--verbose lists the passes too)'}`);
  process.exit(fails ? 1 : 0);
}

// ------------------------------------------------------------------ stats

if (cmd === 'stats') {
  const levels = (opts.levels || '1,30').split(',').map(Number);
  const list = heroes(ids);
  const base = baseStats();
  const keys = [...new Set([...CHARACTERS, ...list].flatMap((c) => [...Object.keys(c.base || {}), ...Object.keys(c.perLevel || {})]))].filter((k) => k in base);
  const sheet = (c, level) => computeStats({ character: c, level, tomes: [], boons: {}, items: [] });
  const avg = Object.fromEntries(levels.map((l) => [l, Object.fromEntries(keys.map((k) => [k, CHARACTERS.reduce((a, c) => a + sheet(c, l)[k], 0) / CHARACTERS.length]))]));
  const rows = list.map((c) => ({ id: tag(c), levels: Object.fromEntries(levels.map((l) => [l, Object.fromEntries(keys.map((k) => [k, +sheet(c, l)[k].toFixed(3)]))])) }));
  const col = Math.max(9, ...list.map((c) => tag(c).length + 2));
  if (JSON_OUT) {
    console.log(JSON.stringify({ base: Object.fromEntries(keys.map((k) => [k, base[k]])), average: avg, heroes: rows }, null, 1));
    process.exit(0);
  }
  const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3));
  for (const l of levels) {
    console.log(`\nlevel ${l}: only stats some hero changes; * marks a hero above the field's average, - below`);
    const shown = keys.filter((k) => list.some((c) => Math.abs(sheet(c, l)[k] - base[k]) > 1e-9) || list.length > 3);
    console.log(pad('stat', 14) + lpad('base', 8) + lpad('avg', 8) + list.map((c) => lpad(tag(c), col)).join(''));
    for (const k of shown) {
      const cells = list.map((c) => {
        const v = sheet(c, l)[k];
        const d = v - avg[l][k];
        return lpad(fmt(v) + (Math.abs(d) < 1e-9 * Math.max(1, Math.abs(v)) || Math.abs(d) < 1e-6 ? ' ' : d > 0 ? '*' : '-'), col);
      });
      console.log(pad(k, 14) + lpad(fmt(base[k]), 8) + lpad(fmt(avg[l][k]), 8) + cells.join(''));
    }
  }
  process.exit(0);
}

// ------------------------------------------------------------------ sim

if (cmd === 'sim') {
  const list = heroes(ids);
  const secs = +opts.secs || 120;
  const seeds = Math.max(1, +opts.seeds || 3);
  const style = opts.style || 'kite';
  const rows = [];
  for (const ch of list) {
    const runs = [];
    for (let s = 1; s <= seeds; s++) {
      const g = await makeGame({ seed: s * 13, hero: ch.id, threat: opts.threat === undefined ? undefined : +opts.threat });
      if (ch.loadout) g.setLoadout(ch.id, ch.loadout);
      g.startRun(ch.id);
      runs.push(new Bot(g, { style, immortal: !opts.mortal, seed: s }).play(secs).report());
    }
    const mean = (f) => runs.reduce((a, r) => a + f(r), 0) / runs.length;
    const row = {
      hero: tag(ch),
      runs: runs.length,
      seconds: +mean((r) => r.seconds).toFixed(1),
      dps: Math.round(mean((r) => r.dps)),
      weaponDps: Math.round(mean((r) => (r.damage.find((d) => d.id === ch.weapon) || { dealt: 0 }).dealt / Math.max(1, r.seconds))),
      abilityDps: Math.round(mean((r) => r.damage.find((d) => d.id === 'ability').dealt / Math.max(1, r.seconds))),
      abilityUses: +mean((r) => r.abilityUses).toFixed(1),
      kills: Math.round(mean((r) => r.kills)),
      level: +mean((r) => r.level).toFixed(1),
      hurtPerMin: Math.round(mean((r) => (r.hurt / Math.max(1, r.seconds)) * 60)),
      died: runs.filter((r) => r.ended === 'died').length,
      downs: +mean((r) => r.downs).toFixed(1),
      topSpeed: +mean((r) => r.topSpeed).toFixed(1),
      errors: runs.flatMap((r) => r.errors.map((e) => `${e.t}s ${e.message}`)),
      drawFaults: runs.flatMap((r) => r.drawFaults),
      simMs: Math.round(mean((r) => r.simMs)),
      ...(opts.full ? { detail: runs } : {}),
    };
    rows.push(row);
    if (!JSON_OUT) process.stderr.write(`  ${tag(ch)} done\n`);
  }
  if (JSON_OUT) console.log(JSON.stringify({ secs, seeds, style, immortal: !opts.mortal, rows }, null, 1));
  else {
    console.log(`\n${seeds} run${seeds > 1 ? 's' : ''} a hero, ${secs} s each, bot style ${style}${opts.mortal ? '' : ', immortal (a death refills health and counts as a down; --mortal ends the run)'}; sorted by damage per second`);
    const w9 = Math.max(9, ...rows.map((r) => r.hero.length + 2));
    console.log(`${pad('hero', w9)}${lpad('dps', 6)}${lpad('weapon', 8)}${lpad('ability', 8)}${lpad('uses', 6)}${lpad('kills', 7)}${lpad('level', 7)}${lpad('hurt/min', 10)}${lpad(opts.mortal ? 'died' : 'downs', 7)}${lpad('top m/s', 9)}  problems`);
    for (const r of rows.sort((a, b) => b.dps - a.dps)) console.log(`${pad(r.hero, w9)}${lpad(r.dps, 6)}${lpad(r.weaponDps, 8)}${lpad(r.abilityDps, 8)}${lpad(r.abilityUses, 6)}${lpad(r.kills, 7)}${lpad(r.level, 7)}${lpad(r.hurtPerMin, 10)}${lpad(opts.mortal ? r.died : r.downs, 7)}${lpad(r.topSpeed, 9)}  ${[...r.errors, ...r.drawFaults].slice(0, 2).join('; ') || '-'}`);
    console.log('\nThe bot takes random cards, so weapons it picks up add to dps; weapon is the starting weapon alone.');
    if (style === 'kite') console.log('Kiting keeps the horde at arm’s length, which undersells melee (Aaron’s blades, Shank’s shotgun): compare with --style stand too.');
  }
  process.exit(rows.some((r) => r.errors.length || r.drawFaults.length) ? 1 : 0);
}

// ------------------------------------------------------------------ new

if (cmd === 'new') {
  const id = ids[0];
  const fail = (m) => {
    console.error(`hero new: ${m}`);
    process.exit(1);
  };
  if (!id || !/^[a-z][a-z0-9]*$/.test(id)) fail('give an id: lower-case letters and digits, e.g. node tools/hero.mjs new bramble --name "Bramble"');
  if (byId(id)) fail(`there is already a hero "${id}"`);
  const like = byId(opts.like || 'zip') || fail(`no hero "${opts.like}" to copy the look from`);
  const name = typeof opts.name === 'string' ? opts.name : id[0].toUpperCase() + id.slice(1);
  const title = typeof opts.title === 'string' ? opts.title : 'Wanderer';
  const weapon = typeof opts.weapon === 'string' ? opts.weapon : like.weapon;
  if (!WEAPON_BY_ID[weapon]) fail(`no weapon "${weapon}". There are: ${Object.keys(WEAPON_BY_ID).join(', ')}`);
  const abil = typeof opts.ability === 'string' ? opts.ability : `${id}burst`;
  if (!/^[a-z][a-z0-9]*$/.test(abil)) fail('the ability id is lower-case letters and digits');
  if (ABILITIES[abil]) fail(`ability "${abil}" is already ${CHARACTERS.find((c) => c.ability === abil)?.name || 'taken'}'s: give a new id with --ability`);
  const H = HEAD_KINDS();
  const head = typeof opts.head === 'string' ? opts.head : like.look.head;
  const knownHead = H.outfit.has(head) || H.alias.has(head);

  // the look: the colours of the hero copied from, without what belongs to its kit
  const KIT = ['holds', 'intro', 'mount', 'carry', 'sign', 'slung', 'slouch', 'wisp', 'board', 'crayon', 'rule', 'lift'];
  const look = { ...like.look, head };
  for (const k of KIT) delete look[k];
  if (WEAPON_BY_ID[weapon] && like.look.holds && like.look.holds.includes(weapon) && like.weapon === weapon) look.holds = [weapon];
  const lit = (v) => (typeof v === 'number' ? '0x' + v.toString(16).padStart(6, '0') : JSON.stringify(v).replace(/"/g, "'"));
  const lookText = Object.entries(look).map(([k, v]) => `${k}: ${lit(v)}`).join(', ');
  const accent = look.accent || look.trim || 0xffffff;

  const dataText = `  // ${name}: TODO a line on who they are, and what any unusual \`look\` field means.
  {
    id: '${id}',
    name: '${name.replace(/'/g, '’')}',
    title: '${title.replace(/'/g, '’')}',
    weapon: '${weapon}',
    ability: '${abil}',
    blurb: 'TODO: their angle in a sentence, and what they gain every level.',
    base: { maxHp: 100 },
    perLevel: { damage: 0.006 },
    look: { ${lookText} },
  },
`;
  const abilName = name.split(/[\s&]+/)[0] + ' Burst';
  const abilityText = `  // ------------------------------------------------------------------ ${name}
  ${abil}: {
    id: '${abil}',
    name: '${abilName}',
    cd: 16,
    desc: 'TODO: what it does, as the card says it.',
    // A stand-in so the hero plays: a shockwave round them (nova). Replace it. An ability
    // that lasts sets ab.t (seconds) and gets tick(g, ab, dt) while it runs; draw(g, ab, batch)
    // shows it; onKill(g, ab, e) hears of every kill; move(g, ab, mods) changes how the hero moves.
    use(g, ab) {
      const p = g.pc.pos;
      nova(g, ab, p.x, p.y, p.z, 7, power(g, 35, 5), 10, ${lit(accent)});
      g.camShake(0.3);
      g.audio.play('slam', 0.7);
    },
  },
`;
  const iconText = `  // TODO ${name}'s ability: a placeholder (a ring and a dot) on the 24 x 24 grid
  ${abil}: ring(12, 12, 8, 2.2) + c(12, 12, 3.5),
`;

  // where each piece goes
  const places = [];
  {
    const f = 'src/data.js';
    const t = src(f);
    // the locked heroes come last: a new one goes before the first of them, above the comment on it
    const locked = CHARACTERS.find((c) => c.unlock);
    const idAt = locked ? t.indexOf(`\n    id: '${locked.id}',`) : -1;
    let mark = idAt >= 0 ? t.lastIndexOf('\n  {', idAt) + 1 : -1;
    while (mark > 0) {
      const prev = t.lastIndexOf('\n', mark - 2) + 1;
      if (!t.startsWith('  //', prev)) break;
      mark = prev;
    }
    const at = mark > 0 ? mark : t.indexOf('];\nexport const CHARACTER_BY_ID');
    if (at < 0) fail(`cannot find where CHARACTERS ends in ${f}`);
    places.push({ file: f, at, text: dataText, where: mark > 0 ? 'CHARACTERS, before the locked heroes' : 'the end of CHARACTERS' });
  }
  {
    const f = 'src/abilities.js';
    const t = src(f);
    const start = t.indexOf('export const ABILITIES = {');
    const at = t.indexOf('\n};\n', start) + 1;
    if (start < 0 || at <= 0) fail(`cannot find the end of ABILITIES in ${f}`);
    places.push({ file: f, at, text: abilityText, where: 'the end of ABILITIES' });
  }
  {
    const f = 'src/icons.js';
    const t = src(f);
    const at = t.indexOf('  // ---------------------------------------------------------------- shared');
    if (at < 0) fail(`cannot find the hero abilities section of ${f}`);
    places.push({ file: f, at, text: iconText, where: 'ICONS, the end of the hero abilities' });
  }
  const line = (file, at) => src(file).slice(0, at).split('\n').length;

  const todo = [
    `Look at them: node tools/photo.mjs hero:${id} --view all   and   --pose run,slide,dash`,
    `Check the wiring: node tools/hero.mjs check ${id}`,
    `Fill in every TODO: the blurb, base and perLevel (node tools/hero.mjs stats ${id} compares them), the ability`,
    `Balance: node tools/hero.mjs sim ${id} ${like.id} --secs 180`,
    ...(knownHead ? [] : [`"${head}" is a new head: add it to headParts and TAIL_AT (src/playermodel.js) and HEAD, BACK (src/gear.js)`]),
    weapon === like.weapon && !opts.weapon ? `They use ${like.name}'s weapon (${weapon}). A weapon of their own: WEAPONS + EVOLUTIONS (src/weapons.js), BUILD (src/gear.js), ICONS (src/icons.js)` : '',
    `Another way to play them: an entry in LOADOUTS (src/data.js) with a weapon of its own, which evolves with their weapon's tome (check warns until there is one; see Kai's)`,
    `A cutscene of their own: src/cine/films/${id}.js, listed in films/index.js (src/cine/README.md is the guide; tests/cine.test.mjs fails until there is one)`,
    `tests/systems.test.mjs counts the heroes open from the start (${CHARACTERS.filter((c) => !c.unlock).length} now): add one`,
    'README.md: the hero list under Play; npm run build; npm test',
  ].filter(Boolean);

  if (opts.write) {
    // later insertions first, so earlier offsets stay good (each file has one)
    for (const p of places) {
      const full = path.join(ROOT, p.file);
      const eol = fs.readFileSync(full, 'utf8').includes('\r\n') ? '\r\n' : '\n';
      const t = src(p.file);
      fs.writeFileSync(full, (t.slice(0, p.at) + p.text + t.slice(p.at)).replace(/\n/g, eol));
    }
  }
  if (JSON_OUT) console.log(JSON.stringify({ id, written: !!opts.write, places: places.map((p) => ({ file: p.file, line: line(p.file, p.at), where: p.where, text: p.text })), todo }, null, 1));
  else {
    for (const p of places) console.log(`\n--- ${p.file}:${line(p.file, p.at)} (${p.where})${opts.write ? ', written' : ''}\n${p.text}`);
    if (!opts.write) console.log('Nothing written yet: run again with --write to put these in place.\n');
    console.log('Then:');
    todo.forEach((t, i) => console.log(`  ${i + 1}. ${t}`));
  }
  process.exit(0);
}

console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).slice(0, 13).map((l) => l.slice(3)).join('\n'));
process.exit(cmd ? 1 : 0);
