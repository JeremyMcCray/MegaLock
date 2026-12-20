// The hero audit behind `node tools/hero.mjs check` and tests/heroes.test.mjs: is a hero wired in
// everywhere it has to be (data, weapon, ability, icons, model, gear, skins, loadouts), does its
// figure stand on the ground and stay whole in every pose, and does it play (a short bot run, and
// one in each of its other loadouts)?
//
//   import { checkHero } from './lib/herocheck.mjs';
//   const results = await checkHero(CHARACTER_BY_ID.kai);   // [{ area, level: 'pass'|'warn'|'fail', what, fix? }]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { gather, boundsOf, trisOf } from './raster.mjs';
import { POSES, posePlayer } from './subjects.mjs';
import { makeGame, Bot } from './headless.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

const { CHARACTERS, TOME_BY_ID, LOADOUTS, heroAs, baseStats } = await import('../../src/data.js');
const { WEAPON_BY_ID, EVOLUTIONS } = await import('../../src/weapons.js');
const { ABILITIES } = await import('../../src/abilities.js');
const { hasIcon } = await import('../../src/icons.js');
const { GEAR_IDS } = await import('../../src/gear.js');
const { SKINS } = await import('../../src/skins.js');
const { PlayerModel } = await import('../../src/playermodel.js');

// ------------------------------------------------------------------ what the source says (tables that are not exported)

/** Keys of a `const NAME = { ... };` table in a source file. */
export function tableKeys(file, name) {
  const text = src(file);
  const at = text.indexOf(`const ${name} = {`);
  if (at < 0) return null;
  let depth = 0;
  let end = at;
  for (let i = text.indexOf('{', at); i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) {
      end = i;
      break;
    }
  }
  const body = text.slice(text.indexOf('{', at) + 1, end);
  const keys = new Set();
  // top-level keys only: count braces and brackets as we go
  let d = 0;
  let tok = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if ('{[('.includes(ch)) d++;
    else if ('}])'.includes(ch)) d--;
    if (d === 0) {
      tok += ch;
      if (ch === ',' || ch === '\n') tok = '';
      const m = /^\s*([A-Za-z_$][\w$]*)\s*:$/.exec(tok);
      if (m) keys.add(m[1]);
    }
  }
  return keys;
}
export const HEAD_KINDS = () => {
  const tail = tableKeys('src/playermodel.js', 'TAIL_AT') || new Set();
  const body = tableKeys('src/playermodel.js', 'BODY') || new Set();
  return { outfit: tail, alias: body, gearHead: tableKeys('src/gear.js', 'HEAD') || new Set(), gearBack: tableKeys('src/gear.js', 'BACK') || new Set() };
};
/** The art test's triangle budgets: HERO_TRIS (10,000) a hero unless TRIS_OF says otherwise. */
export function budgets() {
  const t = src('tests/art.test.mjs');
  const base = +((/const HERO_TRIS = ([\d_]+)/.exec(t) || [0, '10000'])[1].replace(/_/g, ''));
  const per = {};
  const m = /const TRIS_OF = \{([^}]*)\}/.exec(t);
  if (m) for (const [, k, v] of m[1].matchAll(/(\w+)\s*:\s*([\d_]+)/g)) per[k] = +v.replace(/_/g, '');
  return (id) => per[id] || base;
}

const finite = (m) => m.elements.every(Number.isFinite);

/** Every check of one hero: [{ area, level: 'pass'|'warn'|'fail', what, fix? }]. */
export async function checkHero(ch, opts = {}) {
  const out = [];
  const ok = (area, cond, what, fix, level = 'fail') => out.push({ area, level: cond ? 'pass' : level, what, ...(cond ? {} : { fix }) });
  const base = baseStats();
  const L = ch.look || {};

  // --- data (src/data.js)
  ok('data', /^[a-z][a-z0-9]*$/.test(ch.id), `id "${ch.id}" is lower-case letters and digits`, 'src/data.js: CHARACTERS');
  ok('data', CHARACTERS.filter((c) => c.id === ch.id).length === 1, 'id is used once', 'src/data.js: two heroes share this id');
  ok('data', ch.name && ch.title && ch.blurb && !/TODO/.test(ch.blurb), 'has a name, title and blurb', 'src/data.js: fill in name, title and blurb (the blurb still says TODO?)');
  const badStat = [...Object.keys(ch.base || {}), ...Object.keys(ch.perLevel || {})].filter((k) => !(k in base));
  ok('data', !badStat.length, 'base and perLevel name real stats', `src/data.js: no such stat ${badStat.join(', ')} (baseStats() lists them)`);
  const colours = ['body', 'trim', 'skin', 'legs', 'boots'].filter((k) => typeof L[k] !== 'number');
  ok('data', typeof L.head === 'string' && !colours.length, 'look has a head and the five main colours', `src/data.js look: missing ${[...colours, typeof L.head === 'string' ? '' : 'head'].filter(Boolean).join(', ')}`);
  if (ch.unlock) ok('data', typeof ch.unlock.cost === 'number' && typeof ch.unlock.test === 'function' && ch.unlock.feat, 'unlock has a cost, a feat and its test', 'src/data.js: unlock: { cost, feat, test: (records) => bool }');

  // --- weapon (src/weapons.js, src/gear.js, src/icons.js)
  const w = WEAPON_BY_ID[ch.weapon];
  ok('weapon', !!w, `weapon "${ch.weapon}" exists`, 'src/weapons.js: WEAPONS, or pick an existing weapon id in data.js');
  if (w) {
    ok('weapon', typeof w.update === 'function' && w.base && w.base.damage > 0 && w.base.cooldown > 0 && Array.isArray(w.ups) && w.ups.length, 'has update(), base damage and cooldown, and upgrades', 'src/weapons.js: see Sixgun for the shape');
    ok('weapon', hasIcon(w.id), 'has an icon', 'src/icons.js: ICONS, weapons section', 'fail');
    const evo = EVOLUTIONS[w.id];
    ok('weapon', !!evo, 'has an evolution', 'src/weapons.js: EVOLUTIONS (tome, name, desc, mul/add)', 'warn');
    if (evo) ok('weapon', !!TOME_BY_ID[evo.tome], `its evolution's tome "${evo.tome}" exists`, 'src/data.js: TOMES');
    const held = (L.holds || []).includes(w.id);
    ok('weapon', held || GEAR_IDS.includes(w.id), held ? 'is held in the hands (look.holds)' : 'has gear to wear', 'src/gear.js: BUILD (what the figure wears for it), or list it in look.holds if the model carries it');
  }

  // --- ability (src/abilities.js, src/icons.js)
  const ab = ABILITIES[ch.ability];
  ok('ability', !!ab, `ability "${ch.ability}" exists`, 'src/abilities.js: ABILITIES');
  if (ab) {
    ok('ability', ab.id === ch.ability && ab.name && ab.desc && !/TODO/.test(ab.desc) && ab.cd > 0 && typeof ab.use === 'function', 'has id, name, desc, cd and use()', 'src/abilities.js: see Fan Fire for the shape (the desc still says TODO?)');
    ok('ability', CHARACTERS.filter((c) => c.ability === ch.ability).length === 1, 'no other hero has it', 'tests/systems.test.mjs checks that abilities are not shared');
    ok('ability', hasIcon(ch.ability), 'has an icon', 'src/icons.js: ICONS, hero abilities section');
  }

  // --- the head and outfit (src/playermodel.js, src/gear.js)
  const H = HEAD_KINDS();
  const face = L.head;
  const kind = H.alias.has(face) ? `${face} (dressed as another outfit)` : face;
  ok('model', H.outfit.has(face) || H.alias.has(face), `head "${kind}" has an outfit`, `src/playermodel.js: TAIL_AT (and headParts, torsoParts...). Unknown heads are dressed as 'cap' (Zip)`, 'warn');
  ok('model', H.gearHead.has(face), `head "${face}" has a place for crowns and halos`, 'src/gear.js: HEAD (otherwise they sit as on Zip\'s cap)', 'warn');
  ok('model', H.gearBack.has(face) || H.alias.has(face), `outfit "${face}" says how far back gear on the back sits`, 'src/gear.js: BACK (otherwise -0.25)', 'warn');

  // --- the figure, in each skin (budget, ground, materials)
  const budget = budgets()(ch.id);
  for (const skin of ['', ...(SKINS[ch.id] || []).map((s) => s.id)]) {
    const who = skin ? `${ch.id}/${skin}` : ch.id;
    let pm;
    try {
      pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(ch, skin);
    } catch (e) {
      ok('model', false, `${who} builds`, `${e.message}\n${(e.stack || '').split('\n')[1]}`);
      continue;
    }
    const items = gather(pm.group);
    const tris = Math.round(trisOf(items));
    ok('model', tris <= budget, `${who}: ${tris} of ${budget} triangles`, 'tests/art.test.mjs: HERO_TRIS / TRIS_OF (ask before raising a budget)');
    // measured as tests/art.test.mjs does: the bare figure as built, without its weapon's gear
    // (Zip's Afterburn jets hang below his soles on purpose)
    pm.wear([]);
    const low = boundsOf(gather(pm.group)).min.y;
    ok('model', Math.abs(low) <= 0.02, `${who} stands on the ground (lowest point ${low.toFixed(3)} m)`, 'the soles (or hooves, wheels) should meet y = 0: see photo.mjs --view front --pitch 2');
  }

  // --- every pose, and all the gear at once
  const sizes = boundsOf(gather((() => { const m = new PlayerModel(new THREE.Group()); m.setCharacter(ch); posePlayer(m, 'idle'); return m.group; })())).getSize(new THREE.Vector3());
  const reach = Math.max(sizes.x, sizes.y, sizes.z) * 1.6 + 1;
  const badPose = [];
  for (const pose in POSES) {
    try {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(ch);
      posePlayer(pm, pose, 1.5, {}, true);
      let bad = '';
      pm.group.traverse((o) => {
        if (bad) return;
        if (!finite(o.matrixWorld)) bad = `${o.name || o.type} has a non-number in its matrix`;
        else if (o.isMesh) {
          const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
          if (p.length() > reach) bad = `${o.name || 'a part'} is ${p.length().toFixed(1)} m out`;
        }
      });
      if (bad) badPose.push(`${pose}: ${bad}`);
    } catch (e) {
      badPose.push(`${pose}: threw ${e.message}`);
    }
  }
  ok('model', !badPose.length, `every pose (${Object.keys(POSES).length}) updates cleanly`, badPose.join('; '));
  try {
    const pm = new PlayerModel(new THREE.Group());
    pm.setCharacter(ch);
    pm.wear(GEAR_IDS.map((id) => ({ id, evo: true })));
    posePlayer(pm, 'run');
    const far = pm.gear.filter((p) => {
      const v = new THREE.Vector3().setFromMatrixPosition(p.obj.matrixWorld);
      return !Number.isFinite(v.length()) || v.length() > reach;
    });
    ok('model', !far.length, `all ${GEAR_IDS.length} weapons' gear can be worn at once`, `out of place: ${far.map((p) => p.id).join(', ')}`);
  } catch (e) {
    ok('model', false, 'all gear can be worn at once', `threw ${e.message}`);
  }

  // --- skins (src/skins.js)
  const sk = SKINS[ch.id] || [];
  ok('skins', new Set(sk.map((s) => s.id)).size === sk.length && sk.every((s) => s.id && s.name), sk.length ? `${sk.length} skins, each with an id and a name` : 'no skins (that is fine)', 'src/skins.js');

  // --- loadouts (src/data.js: LOADOUTS): the data, the weapon each starts with, the figure dressed for it
  const los = LOADOUTS[ch.id] || [];
  ok('loadout', los.length > 0, los.length ? `${los.length} other loadout${los.length > 1 ? 's' : ''}: ${los.map((l) => l.id).join(', ')}` : 'no other loadout', 'src/data.js: LOADOUTS (every hero has one; see Kai\'s)', 'warn');
  for (const lo of los) {
    const who = `${ch.id}@${lo.id}`;
    ok('loadout', /^[a-z]{1,12}$/.test(lo.id) && los.filter((l) => l.id === lo.id).length === 1, `${who}: the id is a few small letters, used once`, 'src/data.js: LOADOUTS (it rides in challenge codes: letters only, at most 12)');
    ok('loadout', lo.title && lo.blurb && !/TODO/.test(lo.blurb), `${who}: has a title and a blurb`, 'src/data.js: LOADOUTS');
    const bad = [...Object.keys(lo.base || {}), ...Object.keys(lo.perLevel || {})].filter((k) => !(k in base));
    ok('loadout', !bad.length, `${who}: base and perLevel name real stats`, `src/data.js: no such stat ${bad.join(', ')}`);
    const lw = WEAPON_BY_ID[lo.weapon];
    ok('loadout', !!lw && lo.weapon !== ch.weapon, `${who}: starts with a weapon of its own ("${lo.weapon}")`, 'src/weapons.js: WEAPONS, after the loadout weapons header');
    if (!lw) continue;
    ok('loadout', typeof lw.update === 'function' && lw.base && lw.base.damage > 0 && lw.base.cooldown > 0 && lw.ups && lw.ups.length && hasIcon(lw.id), `${who}: the weapon has update(), damage, cooldown, upgrades and an icon`, 'src/weapons.js and src/icons.js');
    const evo = EVOLUTIONS[lw.id];
    const tome = (EVOLUTIONS[ch.weapon] || {}).tome;
    ok('loadout', !!evo && evo.tome === tome, `${who}: evolves with the ${tome} tome, as ${ch.weapon} does`, `src/weapons.js: EVOLUTIONS.${lw.id} (tome: '${tome}')`);
    const dressed = heroAs(ch, lo.id);
    const inHand = (dressed.look.holds || []).includes(lw.id);
    ok('loadout', inHand || GEAR_IDS.includes(lw.id), inHand ? `${who}: the weapon is in the hands (look.holds)` : `${who}: the weapon has gear to wear`, 'src/gear.js: BUILD, or list it (in the loadout\'s look.holds, if it has a look) if the figure already carries it');
    if (lo.ability) {
      // an ability of its own: as a hero's is, and no one else's
      const la = ABILITIES[lo.ability];
      const mine = [...CHARACTERS.map((c) => c.ability), ...Object.values(LOADOUTS).flat().map((l) => l.ability)].filter((id) => id === lo.ability).length;
      ok('loadout', !!la && la.id === lo.ability && la.name && la.desc && la.cd > 0 && typeof la.use === 'function' && hasIcon(lo.ability) && mine === 1, `${who}: its ability "${lo.ability}" is whole (id, name, desc, cd, use(), an icon) and no one else's`, 'src/abilities.js: ABILITIES and src/icons.js: ICONS');
    }
    if (lo.look) {
      // built another way: the same checks as the hero's own figure, in each skin, and every pose
      for (const skin of ['', ...(SKINS[ch.id] || []).map((s) => s.id)]) {
        const as = skin ? `${who}/${skin}` : who;
        try {
          const pm = new PlayerModel(new THREE.Group());
          pm.setCharacter(dressed, skin);
          const tris = Math.round(trisOf(gather(pm.group)));
          ok('loadout', tris <= budget, `${as}: ${tris} of ${budget} triangles`, 'tests/art.test.mjs: HERO_TRIS / TRIS_OF (ask before raising a budget)');
          pm.wear([]);
          const low = boundsOf(gather(pm.group)).min.y;
          ok('loadout', Math.abs(low) <= 0.02, `${as} stands on the ground (lowest point ${low.toFixed(3)} m)`, 'the soles should meet y = 0: see photo.mjs --view front --pitch 2');
        } catch (e) {
          ok('loadout', false, `${as} builds`, `${e.message}\n${(e.stack || '').split('\n')[1]}`);
        }
      }
      const bent = [];
      for (const pose in POSES) {
        try {
          const pm = new PlayerModel(new THREE.Group());
          pm.setCharacter(dressed);
          posePlayer(pm, pose, 1.5, {}, true);
          pm.group.traverse((o) => {
            if (!bent.includes(pose) && !finite(o.matrixWorld)) bent.push(pose);
          });
        } catch (e) {
          bent.push(`${pose} (threw ${e.message})`);
        }
      }
      ok('loadout', !bent.length, `${who}: every pose (${Object.keys(POSES).length}) updates cleanly`, `broken: ${bent.join(', ')}`);
    }
    try {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(dressed);
      const worn = pm.gear.map((p) => p.id);
      ok('loadout', inHand ? !worn.length : worn.length && worn.every((id) => id === lw.id), `${who}: the figure is dressed for it (${worn.length ? worn[0] : 'nothing worn'})`, 'playermodel.js setCharacter dresses the hero in its weapon (kit)');
    } catch (e) {
      ok('loadout', false, `${who}: the figure builds`, e.message);
    }
  }

  // --- play: the ability on its own, then a bot run
  try {
    const g = await makeGame({ seed: 5, hero: ch.id });
    g.startRun(ch.id);
    const a = g.ability;
    const used = a.def.use(g, a);
    if (used !== false) a.cd = a.def.cd;
    for (let i = 0; i < 600; i++) g.frameStep(1 / 60);
    ok('play', !g.batch.faults.length, 'the ability can be used with no enemies about, and runs its course', g.batch.faults.join('; '));
  } catch (e) {
    ok('play', false, 'the ability can be used with no enemies about', `threw ${e.message}\n${(e.stack || '').split('\n').slice(1, 3).join('\n')}`);
  }
  const g = await makeGame({ seed: 11, hero: ch.id });
  g.startRun(ch.id);
  const r = new Bot(g, { immortal: true }).play(+opts.secs || 40).report();
  ok('play', !r.errors.length, `a ${r.seconds} s bot run throws nothing`, r.errors.map((e) => `${e.t}s ${e.message}\n${e.stack}`).join('\n'));
  ok('play', !r.drawFaults.length, `and draws nothing broken (${r.draws} batch draws)`, r.drawFaults.join('; '));
  const own = r.damage.find((d) => d.id === ch.weapon);
  ok('play', own && own.dealt > 0, `its weapon hits (${own ? own.dealt : 0} damage, ${own ? own.kills : 0} kills)`, 'the starting weapon dealt nothing: see sim for the numbers');
  const abl = r.damage.find((d) => d.id === 'ability');
  ok('play', r.abilityUses > 0, `its ability was used ${r.abilityUses} times (${abl.dealt} damage)`, 'the bot never used it', 'warn');
  // and in each other loadout
  for (const lo of los) {
    if (!WEAPON_BY_ID[lo.weapon]) continue;
    const gl = await makeGame({ seed: 11, hero: ch.id });
    gl.setLoadout(ch.id, lo.id);
    gl.startRun(ch.id);
    const started = gl.run.weapons[0].def.id;
    const rl = new Bot(gl, { immortal: true }).play(+opts.secs || 40).report();
    const mine = rl.damage.find((d) => d.id === lo.weapon);
    ok('play', started === lo.weapon && !rl.errors.length && !rl.drawFaults.length, `${ch.id}@${lo.id}: starts with ${lo.weapon}, and a ${rl.seconds} s bot run throws nothing and draws nothing broken`, [started !== lo.weapon ? `started with ${started}` : '', ...rl.errors.map((e) => `${e.t}s ${e.message}\n${e.stack}`), ...rl.drawFaults].filter(Boolean).join('\n'));
    ok('play', mine && mine.dealt > 0, `${ch.id}@${lo.id}: its weapon hits (${mine ? mine.dealt : 0} damage, ${mine ? mine.kills : 0} kills)`, 'the loadout\'s weapon dealt nothing: see sim for the numbers');
  }
  return out;
}
