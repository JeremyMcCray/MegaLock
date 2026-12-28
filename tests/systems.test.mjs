// Headless checks for the systems that are plain data and logic: permanent upgrades, hero unlocks,
// weapon evolutions, the stat sheet, key bindings, the practice course, the card tray's queue, the
// shrine circuit, golden statues, crit chance past 100%, the skins and loadouts kept in the save,
// the loadouts themselves, and the weapons and abilities of Shank, Jinwoo, Megumi, Scrawl, Kai and
// Snik & Tusk.
// Run with: npm test

import { META_UPGRADES, metaCost, metaSpent, defaultMeta, normalizeMeta, metaStats, metaPerks, buyUpgrade, refundAll, shardsFor, heroUnlocked, unlockByFeats, buyHero } from '../src/meta.js';
import { CHARACTERS, CHARACTER_BY_ID, TOMES, TOME_BY_ID, PROJECTILE_CARD, ITEMS, RARITIES, LOADOUTS, LOADOUT_WEAPONS, loadoutOf, heroAs, normalizeLoadouts, computeStats, baseStats, xpForLevel } from '../src/data.js';
import { WEAPONS, WEAPON_BY_ID, EVOLUTIONS, EVO_LEVEL, makeWeapon, canEvolve, evolveWeapon, weaponName } from '../src/weapons.js';
import { ABILITIES, makeAbility } from '../src/abilities.js';
import { ACTIONS, Input, defaultBinds, normalizeBinds, isCloseChord } from '../src/input.js';
import { hasIcon } from '../src/icons.js';
import { makePracticeWorld } from '../src/world.js';
import { PlayerController } from '../src/player.js';
import { GAME, MELEE } from '../src/config.js';
import { mulberry32 } from '../src/util.js';
import { Projectiles } from '../src/combat.js';
import { normalizeSkins } from '../src/skins.js';
import { dosed, MOUTH } from '../src/venom.js';
import { GORE, gore, goring, goreRecord } from '../src/gore.js';
import { suite } from '../tools/lib/suite.mjs';

const { check, done } = suite();
const runOf = (id, extra = {}) => ({ character: CHARACTER_BY_ID[id], level: 1, tomes: [], boons: {}, items: [], ...extra });

// ---------------------------------------------------------------- permanent upgrades
{
  const ids = new Set(META_UPGRADES.map((u) => u.id));
  check('upgrade ids are unique', ids.size === META_UPGRADES.length);
  const base = baseStats();
  const badStat = META_UPGRADES.filter((u) => u.stat && !(u.stat in base)).map((u) => u.id);
  check('every stat upgrade names a real stat', !badStat.length, badStat.join(','));
  const perks = metaPerks(defaultMeta());
  const badPerk = META_UPGRADES.filter((u) => !u.stat && !(u.perk in perks)).map((u) => u.id);
  check('every other upgrade names a real perk', !badPerk.length, badPerk.join(','));
  const noIcon = META_UPGRADES.filter((u) => !hasIcon(u.icon)).map((u) => u.id);
  check('every upgrade has an icon', !noIcon.length, noIcon.join(','));

  let rising = true;
  for (const u of META_UPGRADES) for (let l = 1; l < u.max; l++) if (metaCost(u, l) <= metaCost(u, l - 1)) rising = false;
  check('each level costs more than the last', rising);

  const m = defaultMeta();
  check('cannot buy with no shards', !buyUpgrade(m, 'hide') && !m.up.hide);
  m.shards = 1000;
  const hide = META_UPGRADES.find((u) => u.id === 'hide');
  let bought = 0;
  while (buyUpgrade(m, 'hide')) bought++;
  check('upgrade stops at its cap', bought === hide.max && m.up.hide === hide.max, `bought ${bought}`);
  check('shards spent match the price list', m.shards === 1000 - metaSpent(hide, hide.max), `left ${m.shards}`);
  check('unknown upgrade is refused', !buyUpgrade(m, 'nope'));
  check('bought stats reach the stat sheet', computeStats(runOf('shank', { meta: metaStats(m) })).maxHp === computeStats(runOf('shank')).maxHp + hide.per * hide.max);
  buyUpgrade(m, 'reroll');
  check('perks are reported', metaPerks(m).rerolls === 1 && metaPerks(m).revives === 0);
  const before = m.shards;
  const back = refundAll(m);
  check('refund returns every shard', m.shards === 1000 && back === 1000 - before && !Object.keys(m.up).length, `back ${back}`);

  const dirty = normalizeMeta({ shards: -5, earned: 'x', up: { hide: 99, bogus: 3, edge: 2.7 }, heroes: ['dusty', 'nobody', 'zip'] });
  check('a damaged save is cleaned', dirty.shards === 0 && dirty.up.hide === hide.max && dirty.up.edge === 2 && !('bogus' in dirty.up) && dirty.heroes.includes('dusty') && !dirty.heroes.includes('nobody'), JSON.stringify(dirty));
  check('a missing save gives the defaults', JSON.stringify(normalizeMeta(null)) === JSON.stringify(defaultMeta()));

  // the skin each hero wears (skins.js) is kept in the save, one per hero
  const skins = normalizeSkins(JSON.parse('{"zip":"disco","shank":"disco","dusty":"nonsense","nobody":"disco","jinwoo":5,"__proto__":{"megumi":"festival"},"kai":"aloha"}'));
  check('a damaged list of skins keeps only skins their heroes have', JSON.stringify(skins) === '{"zip":"disco","kai":"aloha"}', JSON.stringify(skins));
  check('and a missing or mangled one is an empty list', [null, undefined, 'zip', 3, [], ['disco']].every((v) => JSON.stringify(normalizeSkins(v)) === '{}'));
}

{
  // a skin picked for a hero is kept for that hero (the real Game methods, on a stand-in), and the
  // hero stands on the title screen in it
  const had = globalThis.window;
  globalThis.window = { addEventListener() {} }; // main.js waits for the page before it starts
  const { Game } = await import('../src/main.js');
  globalThis.window = had;
  const g = Object.create(Game.prototype);
  let built = '';
  let saved = 0;
  Object.assign(g, {
    save: { skins: {} },
    persist() {
      saved++;
    },
    model: {
      setCharacter(ch, skin) {
        built = `${ch.id}/${skin}`;
      },
      playIntro() {},
    },
    pc: { reset() {}, teleport() {} },
    titleSpot: { x: 0, y: 0, z: 0 },
  });
  check('a skin picked for a hero is kept for that hero', g.setSkin('zip', 'disco') === true && g.save.skins.zip === 'disco' && saved === 1 && g.skinFor('zip') === 'disco' && g.skinFor('kai') === '');
  check('another hero’s skin, or one there is not, is refused', g.setSkin('zip', 'aloha') === false && g.setSkin('zip', 'nonsense') === false && g.skinFor('zip') === 'disco' && saved === 1);
  g.previewCharacter('zip');
  const shown = built;
  g.setSkin('zip', '');
  g.previewCharacter('zip');
  check('the hero stands on the title screen in it, and in its own look again once that is picked', shown === 'zip/disco' && built === 'zip/' && !('zip' in g.save.skins) && saved === 2, `${shown}, then ${built}`);
  const old = Object.create(Game.prototype);
  old.save = {};
  check('a save from before there were skins wears none', old.skinFor('kai') === '');
}

// ---------------------------------------------------------------- shards
{
  const r = { kills: 400, level: 18, bosses: 1, seconds: 600, stages: 1, won: false };
  const a = shardsFor(r);
  check('a ten minute run pays a sensible amount', a > 40 && a < 200, `${a} shards`);
  check('a longer run never pays less', shardsFor({ ...r, kills: 900, level: 30, seconds: 1200, bosses: 3, stages: 3, won: true }) > a);
  check('the salvage bonus multiplies the payout', shardsFor(r, 1.5) === Math.floor((a / 1) * 1.5) || Math.abs(shardsFor(r, 1.5) - a * 1.5) <= 1);
  check('an instant death pays nothing', shardsFor({ kills: 0, level: 1, bosses: 0, seconds: 0, stages: 0, won: false }) === 0);
}

// ---------------------------------------------------------------- heroes
{
  const m = defaultMeta();
  const locked = CHARACTERS.filter((c) => c.unlock);
  check('one hero starts locked, twelve open', locked.length === 1 && m.heroes.length === 12, `${locked.length} locked, ${m.heroes.length} open`);
  check('locked heroes are locked', locked.every((c) => !heroUnlocked(m, c)) && heroUnlocked(m, CHARACTER_BY_ID.zip));
  check('a hero costs shards', !buyHero(m, CHARACTER_BY_ID.dusty));
  m.shards = CHARACTER_BY_ID.dusty.unlock.cost;
  check('a hero can be bought once', buyHero(m, CHARACTER_BY_ID.dusty) && m.shards === 0 && heroUnlocked(m, CHARACTER_BY_ID.dusty) && !buyHero(m, CHARACTER_BY_ID.dusty));
  check('an open hero cannot be bought', !buyHero(m, CHARACTER_BY_ID.zip));
  const fresh = defaultMeta();
  const none = unlockByFeats(fresh, { runs: 3, bestLevel: 12, bestKills: 300, bosses: 0, wins: 0 });
  check('no deed, no unlock', none.length === 0);
  const got = unlockByFeats(fresh, { runs: 9, bestLevel: 31, bestKills: 900, bosses: 2, wins: 1 }).map((c) => c.id);
  check('a deed unlocks its hero for free', got.join() === 'dusty' && fresh.shards === 0, got.join());
  check('a deed is only announced once', unlockByFeats(fresh, { bestLevel: 99, bosses: 9, wins: 9 }).length === 0);

  const bad = CHARACTERS.filter((c) => !WEAPON_BY_ID[c.weapon] || !ABILITIES[c.ability]).map((c) => c.id);
  check('every hero has a real weapon and ability', !bad.length, bad.join(','));
  const used = new Set(CHARACTERS.map((c) => c.ability));
  check('no two heroes share an ability', used.size === CHARACTERS.length);
  const noIcon = Object.keys(ABILITIES).filter((id) => !hasIcon(id));
  check('every ability has an icon', !noIcon.length, noIcon.join(','));
  const ab = makeAbility('fanfire');
  check('a fresh ability is ready', ab.def === ABILITIES.fanfire && ab.cd === 0 && ab.stat.dealt === 0);
  const stats = CHARACTERS.map((c) => computeStats(runOf(c.id, { level: 40 })));
  check('every hero has a finite stat sheet at level 40', stats.every((s) => Object.values(s).every((v) => typeof v !== 'number' || Number.isFinite(v))));
}

// ---------------------------------------------------------------- loadouts (data.js: LOADOUTS)
{
  const base = baseStats();
  check('every hero has another loadout', CHARACTERS.every((c) => (LOADOUTS[c.id] || []).length >= 1) && Object.keys(LOADOUTS).every((id) => CHARACTER_BY_ID[id]));
  const all = Object.entries(LOADOUTS).flatMap(([hero, list]) => list.map((l) => ({ hero, ...l })));
  const badId = all.filter((l) => !/^[a-z]{1,12}$/.test(l.id) || LOADOUTS[l.hero].filter((o) => o.id === l.id).length > 1);
  check('loadout ids are a few small letters (they ride in challenge codes), one each per hero', !badId.length, badId.map((l) => l.hero + '/' + l.id).join());
  check('every loadout has a title and a blurb', all.every((l) => l.title && l.blurb && !/TODO/.test(l.blurb)));
  const badStat = all.filter((l) => [...Object.keys(l.base || {}), ...Object.keys(l.perLevel || {})].some((k) => !(k in base)));
  check('their stats are real stats', !badStat.length, badStat.map((l) => l.id).join());
  const own = new Set(CHARACTERS.map((c) => c.weapon));
  const badW = all.filter((l) => !WEAPON_BY_ID[l.weapon] || own.has(l.weapon) || all.filter((o) => o.weapon === l.weapon).length > 1);
  check('each starts with a weapon of its own, which no hero and no other loadout starts with', !badW.length && LOADOUT_WEAPONS.size === all.length, badW.map((l) => l.id).join());
  check('a loadout weapon is listed with the weapons, after all the others', WEAPONS.slice(-all.length).every((w) => LOADOUT_WEAPONS.has(w.id)));

  const kai = CHARACTER_BY_ID.kai;
  const tide = heroAs(kai, 'undertow');
  check('a hero in a loadout is the same hero with its weapon, title and blurb', tide.id === 'kai' && tide.look === kai.look && tide.ability === kai.ability && tide.weapon === 'whirlpool' && tide.title === 'Tide Caller' && tide.blurb === loadoutOf('kai', 'undertow').blurb && tide.loadout === 'undertow' && tide.classic === kai);
  check('and the same object every time', heroAs(kai, 'undertow') === tide && Object.isFrozen(tide));
  const bearer = heroAs(CHARACTER_BY_ID.snik, 'bog');
  const rider = CHARACTER_BY_ID.snik;
  check('a loadout can build its hero another way and give it an ability of its own: Snik carries Tusk, and throws him', bearer.look.hoist && !bearer.look.mount && bearer.look.head === rider.look.head && bearer.ability === 'hogtoss' && rider.look.mount && !rider.look.hoist && rider.ability === 'hoglaunch');
  check('its own way, or a loadout it does not have, is the hero itself', heroAs(kai, '') === kai && heroAs(kai, 'wired') === kai && heroAs(kai, undefined) === kai && !kai.loadout);
  // stats are laid over the hero's own, one by one
  const zip = computeStats(runOf('zip'));
  const wired = computeStats({ ...runOf('zip'), character: heroAs(CHARACTER_BY_ID.zip, 'wired') });
  check('a loadout changes only the stats it names', wired.staminaMax === zip.staminaMax && wired.maxHp === zip.maxHp && wired.momentum === 0 && zip.momentum > 0 && wired.overclock > 0 && zip.overclock === 0);
  const bog = computeStats({ ...runOf('snik', { level: 11 }), character: heroAs(CHARACTER_BY_ID.snik, 'bog') });
  const snik = computeStats(runOf('snik', { level: 11 }));
  check('a stat put back to its base value, or to 0 per level, takes away the hero’s own', bog.thorns === 0 && snik.thorns > 0 && bog.duration === 1 && snik.duration > 1 && bog.gore === 0 && snik.gore > 0 && bog.attackSpeed > snik.attackSpeed && bog.maxHp === 130);
  check('every hero in every loadout has a finite stat sheet at level 40', all.every((l) => Object.values(computeStats({ ...runOf(l.hero, { level: 40 }), character: heroAs(CHARACTER_BY_ID[l.hero], l.id) })).every((v) => typeof v !== 'number' || Number.isFinite(v))));

  const saved = normalizeLoadouts(JSON.parse('{"zip":"wired","shank":"wired","dusty":"nonsense","nobody":"wired","jinwoo":5,"__proto__":{"megumi":"binder"},"kai":"undertow"}'));
  check('a damaged list of loadouts keeps only loadouts their heroes have', JSON.stringify(saved) === '{"zip":"wired","kai":"undertow"}', JSON.stringify(saved));
  check('and a missing or mangled one is an empty list', [null, undefined, 'zip', 3, [], ['wired']].every((v) => JSON.stringify(normalizeLoadouts(v)) === '{}'));
}

{
  // a loadout picked for a hero is kept for that hero (the real Game methods, on a stand-in), and
  // the hero stands on the title screen dressed for the weapon it starts with
  const had = globalThis.window;
  globalThis.window = { addEventListener() {} };
  const { Game } = await import('../src/main.js');
  globalThis.window = had;
  const g = Object.create(Game.prototype);
  let built = null;
  let saved = 0;
  Object.assign(g, {
    save: { skins: {}, loadouts: {} },
    persist() {
      saved++;
    },
    model: {
      setCharacter(ch) {
        built = ch;
      },
      playIntro() {},
    },
    pc: { reset() {}, teleport() {} },
    titleSpot: { x: 0, y: 0, z: 0 },
  });
  check('a loadout picked for a hero is kept for that hero', g.setLoadout('kai', 'undertow') === true && g.save.loadouts.kai === 'undertow' && saved === 1 && g.loadoutFor('kai') === 'undertow' && g.loadoutFor('zip') === '');
  check('another hero’s loadout, or one there is not, is refused', g.setLoadout('kai', 'wired') === false && g.setLoadout('kai', 'nonsense') === false && g.loadoutFor('kai') === 'undertow' && saved === 1);
  g.previewCharacter('kai');
  const shown = built;
  g.setLoadout('kai', '');
  g.previewCharacter('kai');
  check('the hero stands on the title screen in it, and its own way again once that is picked', shown.weapon === 'whirlpool' && built === CHARACTER_BY_ID.kai && !('kai' in g.save.loadouts) && saved === 2);
  const old = Object.create(Game.prototype);
  old.save = {};
  check('a save from before there were loadouts plays every hero its own way', old.loadoutFor('kai') === '' && old.heroFor(CHARACTER_BY_ID.kai) === CHARACTER_BY_ID.kai);
}

// ---------------------------------------------------------------- evolutions
{
  const missing = WEAPONS.filter((w) => !EVOLUTIONS[w.id]).map((w) => w.id);
  check('every weapon has an evolution', !missing.length, missing.join(','));
  const noTome = Object.entries(EVOLUTIONS).filter(([, e]) => !TOME_BY_ID[e.tome]).map(([id]) => id);
  check('every evolution names a real tome', !noTome.length, noTome.join(','));
  const noWeapon = Object.keys(EVOLUTIONS).filter((id) => !WEAPON_BY_ID[id]);
  check('every evolution belongs to a real weapon', !noWeapon.length, noWeapon.join(','));
  // a tome evolves one weapon that level-ups deal; a loadout's weapon wants its hero's tome as well
  const tomes = WEAPONS.filter((w) => !LOADOUT_WEAPONS.has(w.id)).map((w) => EVOLUTIONS[w.id].tome);
  check('no two weapons dealt at level-ups want the same tome', new Set(tomes).size === tomes.length);
  const twins = Object.entries(LOADOUTS).flatMap(([hero, list]) => list.filter((l) => EVOLUTIONS[l.weapon].tome !== EVOLUTIONS[CHARACTER_BY_ID[hero].weapon].tome).map((l) => l.weapon));
  check('a loadout’s weapon evolves with the same tome as its hero’s own weapon', !twins.length, twins.join());
  const badKey = [];
  for (const [id, e] of Object.entries(EVOLUTIONS)) for (const k of Object.keys(e.mul || {})) if (!(k in WEAPON_BY_ID[id].base)) badKey.push(`${id}.${k}`);
  check('evolution multipliers touch stats the weapon has', !badKey.length, badKey.join(','));

  const w = makeWeapon(WEAPON_BY_ID.sixgun);
  const have = new Set(['focus']);
  check('a low weapon cannot evolve', !canEvolve(w, have));
  w.level = EVO_LEVEL;
  check('the wrong tome does not evolve it', !canEvolve(w, new Set(['might'])));
  check('level and tome together do', canEvolve(w, have));
  const run = { flags: {} };
  const dmg = w.s.damage, bounces = w.s.bounces || 0;
  check('evolving changes the weapon', evolveWeapon(w, run) && weaponName(w) === 'Deadeye' && w.level === EVO_LEVEL + 1 && Math.abs(w.s.damage - dmg * 1.2) < 1e-9 && w.s.bounces === bounces + 3);
  check('a weapon evolves only once', !canEvolve(w, have) && !evolveWeapon(w, run) && w.level === EVO_LEVEL + 1);
  const frost = makeWeapon(WEAPON_BY_ID.frost);
  evolveWeapon(frost, run);
  check('an evolution can set a run flag', run.flags.shatter === true);
}

// ---------------------------------------------------------------- tomes, items, bindings
{
  const base = baseStats();
  const badTome = TOMES.filter((t) => !(t.stat in base)).map((t) => t.id);
  check('every tome names a real stat', !badTome.length, badTome.join(','));
  const badItem = [];
  for (const it of ITEMS) for (const k in it.stats || {}) if (!(k in base)) badItem.push(`${it.id}.${k}`);
  check('every item names real stats', !badItem.length, badItem.join(','));
  const noIcon = [...TOMES, ...ITEMS, ...WEAPONS].filter((d) => !hasIcon(d.id)).map((d) => d.id);
  check('every weapon, tome and item has an icon', !noIcon.length, noIcon.join(','));
  const s = computeStats(runOf('shank', { items: [{ def: ITEMS.find((i) => i.id === 'battery'), count: 9 }] }));
  check('ability recharge cannot go below 40%', s.abilityCd === 0.4, `${s.abilityCd}`);

  const d = defaultBinds();
  check('the new actions have default keys', d.ability.includes('KeyQ') && d.ability.includes('Mouse2') && d.banish.includes('KeyB'));
  const old = {};
  for (const a of ACTIONS) if (a.id !== 'ability' && a.id !== 'banish') old[a.id] = d[a.id].slice();
  const up = normalizeBinds(old);
  check('an older save gains the new actions', up.ability.includes('KeyQ') && up.banish.includes('KeyB'));
  old.interact = ['KeyQ'];
  const clash = normalizeBinds(old);
  check('a key already bound stays with its action', clash.interact.includes('KeyQ') && !clash.ability.includes('KeyQ'), JSON.stringify(clash.ability));
  const all = Object.entries(normalizeBinds(null)).flatMap(([, v]) => v);
  check('default keys do not collide', new Set(all).size === all.length, all.filter((k, i) => all.indexOf(k) !== i).join(','));

  // the card keys work during play, so they may not double as game keys
  const live = ACTIONS.filter((a) => a.live).map((a) => a.id);
  check('the card keys are live in play', ['pick1', 'pick2', 'pick3', 'reroll', 'skip', 'banish'].every((id) => live.includes(id)) && !live.includes('start'));
  const shared = normalizeBinds({ ...d, ability: ['KeyQ'], pick1: ['KeyQ'], dash: ['KeyR'] });
  check('a saved card key that is also a game key goes back to its default', shared.ability.includes('KeyQ') && shared.pick1.join() === 'Digit1', JSON.stringify(shared.pick1));
  check('a card key whose default the game holds is left unbound', shared.dash.includes('KeyR') && shared.reroll.length === 0, JSON.stringify(shared.reroll));

  // slide + forward must never read as "close the window"
  const ev = (code, mods = {}) => ({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
  check('Ctrl+W, Ctrl+Shift+W and Ctrl+F4 are close chords', isCloseChord(ev('KeyW', { ctrlKey: true })) && isCloseChord(ev('KeyW', { ctrlKey: true, shiftKey: true })) && isCloseChord(ev('F4', { ctrlKey: true })));
  check('W alone, Ctrl+S and Alt+F4 are not', !isCloseChord(ev('KeyW')) && !isCloseChord(ev('KeyS', { ctrlKey: true })) && !isCloseChord(ev('F4', { altKey: true })));
}

// ---------------------------------------------------------------- practice course
{
  const w = makePracticeWorld();
  const pc = new PlayerController(w);
  pc.teleport(w.spawn.x, w.heightAt(w.spawn.x, w.spawn.z), w.spawn.z);
  check('the course has stations and dummies', w.stations.length >= 6 && w.dummies.length >= 4, `${w.stations.length} stations, ${w.dummies.length} dummies`);
  const k = (id) => `[${id}]`;
  check('every station has a title and text', w.stations.every((s) => s.title && typeof s.text(k) === 'string' && s.text(k).length > 10));
  // walk a figure through the course with every input mashed and make sure nothing goes non-finite or falls through
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const inp = { mx: 0, mz: 1, yaw: -Math.PI / 2, jump: false, jumpPressed: false, crouch: false, crouchPressed: false, dashPressed: false, autoHop: false };
  let ok = true, low = 0, far = 0;
  for (let i = 0; i < 120 * 90 && ok; i++) {
    if (i % 30 === 0) {
      inp.mx = Math.round(rnd() * 2 - 1);
      inp.mz = rnd() < 0.8 ? 1 : -1;
      inp.yaw += (rnd() - 0.5) * 0.9;
      inp.jump = rnd() < 0.5;
      inp.crouch = rnd() < 0.3;
    }
    inp.jumpPressed = inp.jump && i % 30 === 0;
    inp.crouchPressed = inp.crouch && i % 30 === 0;
    inp.dashPressed = rnd() < 0.01;
    pc.step(GAME.TICK, inp);
    pc.events.length = 0;
    const p = pc.pos;
    if (!Number.isFinite(p.x + p.y + p.z)) ok = false;
    low = Math.min(low, p.y - w.heightAt(p.x, p.z));
    far = Math.max(far, Math.hypot(p.x, p.z));
  }
  check('90 s of mashed input on the course stays finite', ok);
  check('nothing falls through the course floor', low > -0.6, `lowest ${low.toFixed(2)} m under the ground`);
}

// ---------------------------------------------------------------- held keys across a card screen
{
  // just enough of a page for Input to attach its listeners
  const hub = () => {
    const on = {};
    return { on, addEventListener: (t, f) => (on[t] = on[t] || []).push(f), fire: (t, e = {}) => (on[t] || []).forEach((f) => f({ preventDefault() {}, stopPropagation() {}, ...e })) };
  };
  const win = hub();
  const doc = Object.assign(hub(), { pointerLockElement: null, exitPointerLock() {} });
  const had = { window: globalThis.window, document: globalThis.document };
  globalThis.window = win;
  globalThis.document = doc;
  const canvas = {};
  const inp = new Input(canvas);
  const lock = (on) => {
    doc.pointerLockElement = on ? canvas : null;
    doc.fire('pointerlockchange');
  };
  lock(true);
  win.fire('keydown', { code: 'Space' });
  win.fire('keydown', { code: 'KeyD' });
  check('jump reads as held while playing', inp.down('jump') && inp.take('jump'));
  lock(false); // the shop's card screen releases the mouse
  check('jump and strafe stay held when a card screen opens', inp.down('jump') && inp.down('right'));
  win.fire('keyup', { code: 'KeyD' });
  check('a key let go on the card screen is released', !inp.down('right'));
  inp.clearEdges(); // what play() does on the way back
  lock(true);
  check('jump is still held after the card screen, with no new press', inp.down('jump') && !inp.take('jump'));
  win.fire('blur');
  check('leaving the window releases every key', !inp.down('jump'));
  win.fire('keydown', { code: 'Space', repeat: true });
  check('a key repeat restores the hold without a new press', inp.down('jump') && !inp.take('jump'));
  win.fire('keyup', { code: 'Space' });
  check('releasing jump ends the hold', !inp.down('jump'));

  // rebinding across the two groups: card keys are pressed during play
  const b = new Input(canvas, defaultBinds());
  check('a game action takes a key from a card action', b.bind('ability', -1, 'Digit2') === 'pick2' && b.binds.pick2.length === 0 && b.actionFor('Digit2', 'game') === 'ability' && b.actionFor('Digit2', 'menu') === null);
  check('a card action takes a key from a game action', b.bind('pick1', 0, 'KeyQ') === 'ability' && !b.binds.ability.includes('KeyQ') && b.actionFor('KeyQ', 'menu') === 'pick1' && b.actionFor('KeyQ', 'game') === null);
  check('a menu-only action can share a key with the game', b.bind('start', -1, 'KeyF') === null && b.binds.interact.includes('KeyF') && b.binds.start.includes('KeyF'));

  // raw mouse input: without it Chrome on Windows sometimes reports a jump of a third of the window
  const browser = (answer) => {
    const asked = [];
    const c = {
      requestPointerLock(opts) {
        asked.push(opts && opts.unadjustedMovement ? 'raw' : 'plain');
        return answer(opts);
      },
    };
    return { c, asked };
  };
  const refuse = (name) => Promise.reject(Object.assign(new Error(name), { name }));
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const full = browser(() => Promise.resolve());
  new Input(full.c).lock();
  check('the mouse is locked with raw input', full.asked.join() === 'raw');
  const none = browser((opts) => (opts && opts.unadjustedMovement ? refuse('NotSupportedError') : Promise.resolve()));
  const noRaw = new Input(none.c);
  noRaw.lock();
  await settle();
  noRaw.lock();
  check('without raw input the lock is asked again plainly, and from then on only plainly', none.asked.join() === 'raw,plain,plain' && !noRaw.raw, none.asked.join());
  const esc = browser(() => refuse('SecurityError'));
  const afterEsc = new Input(esc.c);
  afterEsc.lock();
  await settle();
  afterEsc.lock();
  await settle();
  check('a lock refused outright (just after Esc) keeps asking for raw input', esc.asked.join() === 'raw,plain,raw,plain' && afterEsc.raw, esc.asked.join());
  const throws = browser((opts) => {
    if (opts) throw new TypeError('no options here');
  });
  const strict = new Input(throws.c);
  strict.lock();
  await settle();
  check('a browser that throws on the option still gets a plain lock', throws.asked.join() === 'raw,plain' && !strict.raw, throws.asked.join());
  const old = browser(() => undefined);
  let fine = true;
  try {
    new Input(old.c).lock();
    await settle();
  } catch (e) {
    fine = false;
  }
  check('a browser whose lock returns nothing is fine', fine && old.asked.join() === 'raw');
  globalThis.window = had.window;
  globalThis.document = had.document;
}

// ---------------------------------------------------------------- the card tray's queue
{
  // the real Game methods, on a stand-in with no page and no renderer
  const had = globalThis.window;
  globalThis.window = { addEventListener() {} }; // main.js waits for the page before it starts
  const { Game } = await import('../src/main.js');
  globalThis.window = had;
  const g = Object.create(Game.prototype);
  const ch = CHARACTER_BY_ID.shank;
  Object.assign(g, {
    state: 'play',
    rnd: mulberry32(11),
    level: 1,
    xp: 0,
    xpNeed: xpForLevel(1),
    pendingLevels: 0,
    offers: [],
    gold: 0,
    hp: 1,
    shield: 0,
    stats: baseStats(),
    run: runOf('shank', { weapons: [makeWeapon(WEAPON_BY_ID[ch.weapon])], boons: Object.fromEntries(Object.keys(baseStats()).map((k) => [k, 0])), banished: new Set(), rerolls: 1, banishes: 1, flags: {} }),
    pc: { mods: {} },
    audio: { play() {}, xp() {} },
    input: { label: (a) => a },
    ui: { tray: null, opened: 0, openTray(cfg) { this.tray = cfg; this.opened++; }, closeTray() { this.tray = null; }, buildBar() {}, toast() {}, banner() {}, toggleBanish() {} },
  });
  g.applyStats(true);
  const ui = g.ui;

  g.gainXp(g.xpNeed / g.stats.xp + 0.01);
  check('a level gained does not stop play', g.level === 2 && g.pendingLevels === 1 && g.state === 'play' && ui.tray === null);
  g.nextOffer(); // what update() does every frame
  const first = ui.tray;
  check('its cards come up in the tray', first && first.level && first.cards.length === 3 && g.offersWaiting() === 0, first && first.sub);
  g.level += 2;
  g.pendingLevels += 2;
  g.nextOffer();
  check('levels gained meanwhile wait behind the cards on show', ui.tray === first && g.offersWaiting() === 2);
  const held = g.run.weapons.length + g.run.tomes.length + g.run.weapons[0].level;
  first.onPick(0);
  check('taking a card brings on the next set', g.pendingLevels === 2 && ui.tray && ui.tray !== first && ui.tray.sub === 'Level 3' && g.offersWaiting() === 1 && g.run.weapons.length + g.run.tomes.length + g.run.weapons[0].level === held + 1, ui.tray && ui.tray.sub);

  const second = ui.tray;
  second.foot.find((f) => f.action === 'reroll').onClick();
  const third = ui.tray;
  check('a reroll draws fresh cards for the same level', third !== second && g.run.rerolls === 0 && g.pendingLevels === 2 && third.sub === 'Level 3');
  third.foot.find((f) => f.action === 'reroll').onClick();
  check('no rerolls left: the cards stay', ui.tray === third && g.run.rerolls === 0);
  let fourth = third;
  const bi = third.cards.findIndex((_, i) => third.canBanish(i));
  if (bi >= 0) {
    const key = third.cards[bi].banKey;
    third.onBanish(bi);
    fourth = ui.tray;
    check('a banish strikes the card and redraws', fourth !== third && g.run.banishes === 0 && g.run.banished.has(key) && !fourth.cards.some((c) => c.banKey === key) && g.pendingLevels === 2);
  }
  fourth.foot.find((f) => f.action === 'skip').onClick();
  check('a skip pays gold and moves on', g.gold === 15 && g.pendingLevels === 1 && ui.tray && ui.tray.sub === 'Level 4');

  const last = ui.tray;
  const boonsBefore = Object.values(g.run.boons).reduce((a, v) => a + v, 0);
  g.offerBoons();
  g.offerItems('Prize chest', 3, 1);
  check('shrine and chest cards queue behind the set on show', ui.tray === last && g.offers.length === 2 && g.offersWaiting() === 2);
  last.onPick(0);
  check('they come up in the order they arrived', g.pendingLevels === 0 && ui.tray && ui.tray.title === 'SHRINE BOON' && g.offersWaiting() === 1);
  ui.tray.onPick(1);
  check('a boon is taken from the tray', Object.values(g.run.boons).reduce((a, v) => a + v, 0) > boonsBefore && ui.tray && ui.tray.title === 'PRIZE CHEST' && g.offersWaiting() === 0);
  ui.tray.onPick(2);
  check('the tray closes when nothing is left', g.run.items.length === 1 && ui.tray === null && g.offers.length === 0 && g.state === 'play');
  g.offerItems('Prize chest', 3, 1);
  check('a chest opened with the tray empty shows its cards at once', ui.tray && ui.tray.title === 'PRIZE CHEST');
}

// ---------------------------------------------------------------- +1 projectile is a legendary card, not a tome
{
  // no tome gives projectiles: a level-up deals +1 projectile only on a legendary roll, as a card of
  // its own that takes no tome slot
  const had = globalThis.window;
  globalThis.window = { addEventListener() {} };
  const { Game } = await import('../src/main.js');
  globalThis.window = had;
  const legendary = RARITIES[RARITIES.length - 1];
  const full = TOMES.slice(0, GAME.TOME_SLOTS).map((t) => t.id); // every tome slot taken
  const game = (tomes, luck) => {
    const g = Object.create(Game.prototype);
    Object.assign(g, {
      rnd: mulberry32(5),
      level: 10,
      pendingLevels: 0,
      stats: { ...baseStats(), luck },
      run: runOf(CHARACTERS[0].id, { weapons: [makeWeapon(WEAPON_BY_ID[CHARACTERS[0].weapon])], tomes: tomes.map((id) => ({ def: TOME_BY_ID[id], level: 1, value: TOME_BY_ID[id].per })), boons: {}, banished: new Set() }),
    });
    return g;
  };
  const seen = (tomes, luck, n = 6000) => {
    const g = game(tomes, luck);
    const cards = { proj: [], might: 0, n };
    for (let i = 0; i < n; i++)
      for (const c of g.makeOffers()) {
        if (c.title === PROJECTILE_CARD.title) cards.proj.push(c);
        if (c.title === TOME_BY_ID.might.name) cards.might++;
      }
    return cards;
  };
  check('no tome gives projectiles', !TOMES.some((t) => t.stat === 'count') && !TOME_BY_ID.volley);
  const plain = seen(['might'], 0);
  const packed = seen(full, 0);
  const lucky = seen(['might'], 1);
  const all = [...plain.proj, ...packed.proj, ...lucky.proj];
  check('every +1 Projectile card is Legendary', all.length > 0 && all.every((c) => c.rarity === legendary && c.lines[0].startsWith('<b>+1</b>')), `${all.length} cards`);
  check('it comes up far less often than another level of a tome', plain.proj.length * 40 < plain.might, `${plain.proj.length} +1 Projectile vs ${plain.might} Might in ${plain.n} level-ups`);
  check('it still comes up with every tome slot taken', packed.proj.length > 0, `${packed.proj.length} in ${packed.n}`);
  // a loadout's weapon is its hero's alone: never dealt, even to that hero, while the rest are
  const dealt = new Set();
  const g2 = game([], 0);
  for (let i = 0; i < 4000; i++) for (const c of g2.makeOffers()) if (c.kind === 'New weapon') dealt.add(c.title);
  const names = (pred) => WEAPONS.filter(pred).map((w) => w.name);
  check('level-ups deal every weapon but the loadouts’', names((w) => !LOADOUT_WEAPONS.has(w.id) && w.id !== CHARACTERS[0].weapon).every((n) => dealt.has(n)) && names((w) => LOADOUT_WEAPONS.has(w.id)).every((n) => !dealt.has(n)), [...dealt].join(', '));
  check('luck makes it come up more often', lucky.proj.length > plain.proj.length * 5, `${lucky.proj.length} with luck vs ${plain.proj.length} without`);
  const g = game(full, 0);
  const before = computeStats(g.run).count;
  let card = null;
  for (let i = 0; i < 20000 && !card; i++) card = g.makeOffers().find((c) => c.title === PROJECTILE_CARD.title) || null;
  card.apply();
  card.apply();
  check('taking it adds a projectile on every weapon and leaves the tomes alone', computeStats(g.run).count === before + 2 && g.run.tomes.length === GAME.TOME_SLOTS && g.run.tomes.every((t) => t.level === 1), `${before} -> ${computeStats(g.run).count}`);
  check('Stormrod evolves into Tempest with the Tome of Pull', EVOLUTIONS.stormrod.tome === 'pull');
}

// ---------------------------------------------------------------- the shrine circuit
{
  const THREE = await import('three');
  const { Interactables, rollBoons, RALLY, HOOP, SWEEP, rallyPar, rallyFloor } = await import('../src/objects.js');
  const { RARITIES } = await import('../src/data.js');

  check('par is the straight line at the rally speed, plus the grace', Math.abs(rallyPar(140) - (140 / RALLY.SPEED + RALLY.GRACE)) < 1e-9 && rallyPar(0) === RALLY.GRACE);
  let rising = true;
  for (let c = 1; c < 12; c++) if (rallyFloor(c) < rallyFloor(c - 1)) rising = false;
  check('a longer chain never lowers the floor', rising && rallyFloor(0) === 0 && rallyFloor(99) === RALLY.FLOOR[RALLY.FLOOR.length - 1] && rallyFloor(99) < RARITIES.length);

  // the same dice, with and without a chain: the same three stats, never a lower rarity
  let sameStats = true;
  let neverWorse = true;
  let floorHeld = true;
  let better = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const plain = rollBoons(mulberry32(seed), 0, 0);
    const chained = rollBoons(mulberry32(seed), 0, 5);
    for (let i = 0; i < 3; i++) {
      if (plain[i].boon !== chained[i].boon) sameStats = false;
      const a = RARITIES.indexOf(plain[i].rarity);
      const b = RARITIES.indexOf(chained[i].rarity);
      if (b < a) neverWorse = false;
      if (b > a) better++;
      if (chained[i].boon.stat !== 'count' && b < rallyFloor(5)) floorHeld = false;
    }
  }
  check('a chain changes the rarity of a boon and not which boons are offered', sameStats);
  check('a chained shrine never rolls worse than the same dice would plain', neverWorse && better > 300, `${better} of 900 better`);
  check('and never below the floor for its chain', floorHeld);

  // a stand-in game around the real Interactables, with shrines put down by hand
  const shrine = (x, z) => ({ type: 'charge', x, y: 0, z, r: 4.2, t: 0, used: false, uses: 0, mesh: { material: null } });
  const make = (spots) => {
    const g = { pc: { pos: { x: -50, y: 0, z: 0 } }, downed: false, offered: [], toasts: [], banners: [], sounds: [], bursts: 0, audio: { play: (n) => g.sounds.push(n) }, fx: { burst: () => g.bursts++, ring() {} }, input: { label: (a) => a }, ui: { toast: (t) => g.toasts.push(t), banner: (t, sub) => g.banners.push(`${t}: ${sub}`) }, camShake() {}, offerBoons: (c) => g.offered.push(c) };
    const it = new Interactables(g, new THREE.Scene());
    g.objects = it;
    for (const [x, z] of spots) it.list.push(shrine(x, z));
    return { g, it, ra: () => it.rally, at: (x, z = 0, y = 0) => Object.assign(g.pc.pos, { x, y, z }) };
  };
  // run to x in a straight line at a steady speed, in 60 Hz steps
  const run = (T, x, speed) => {
    const p = T.g.pc.pos;
    const dir = Math.sign(x - p.x);
    for (let i = 0; i < 20000 && (x - p.x) * dir > 0; i++) {
      p.x += dir * Math.min(speed / 60, Math.abs(x - p.x));
      T.it.update(1 / 60);
    }
  };

  {
    const T = make([[0, 0], [70, 0], [210, 0], [140, 0]]);
    const [s0, s1, s3, s2] = T.it.list;
    T.it.update(1 / 60);
    check('nothing runs until a shrine is reached', !T.ra().target && T.g.offered.length === 0 && T.it.promptFor(s0) === null);
    T.at(0, 0, RALLY.REACH + 1);
    T.it.update(1 / 60);
    check('far overhead is not through the ring', !s0.used);
    T.at(0, 0, RALLY.REACH - 1);
    T.it.update(1 / 60);
    check('the first shrine pays a plain boon at once, with no standing about', s0.used && T.g.offered.join() === '0' && T.ra().chain === 0);
    check('and starts the clock to the nearest shrine still lit', T.ra().target === s1 && T.ra().t === 0 && Math.abs(T.ra().par - rallyPar(70)) < 1e-9 && T.g.toasts.includes('Rally started'));
    T.at(0);
    run(T, 70, RALLY.SPEED + 4);
    check('a leg made in time raises the chain and the next roll', s1.used && T.ra().chain === 1 && T.g.offered.join() === '0,1' && T.ra().target === s2);
    run(T, 140, RALLY.SPEED + 4);
    run(T, 210, RALLY.SPEED + 4);
    check('every leg in a row raises it again', s2.used && s3.used && T.g.offered.join() === '0,1,2,3');
    check('the last shrine ends the circuit', !T.ra().target && T.ra().chain === 0 && T.it.list.every((o) => o.used));
    check('every shrine in one chain is a perfect rally: a banner and a fanfare, once', T.g.banners.join() === 'PERFECT RALLY: All 4 shrines in one chain.' && T.g.sounds.filter((n) => n === 'fanfare').length === 1);
    T.it.update(5);
    check('with no leg running there is no clock to lose', T.g.toasts.filter((t) => /broken|Too slow/.test(t)).length === 0);
  }
  {
    const T = make([[0, 0], [70, 0], [140, 0], [210, 0]]);
    const [, s1, s2] = T.it.list;
    T.at(0);
    T.it.update(1 / 60);
    run(T, 70, RALLY.SPEED + 4);
    check('(a chain of one)', T.ra().chain === 1 && T.ra().target === s2);
    run(T, 120, 6); // a walk: the clock runs out on the way
    check('too slow breaks the chain and stops the clock', T.ra().chain === 0 && !T.ra().target && !s2.used && T.g.toasts.includes('Chain of 1 broken'));
    run(T, 140, 6);
    check('but the shrine still pays, plain, and starts a new chain', s2.used && T.g.offered.join() === '0,1,0' && T.ra().chain === 0 && !!T.ra().target && s1.used);
    run(T, 210, RALLY.SPEED + 4);
    check('which builds again from there', T.g.offered.join() === '0,1,0,1');
    check('every shrine taken, but not in one chain, is no perfect rally', T.it.list.every((o) => o.used) && T.g.banners.length === 0 && !T.g.sounds.includes('fanfare') && !T.it.party);
  }
  {
    // the hero put straight through each of two shrines: the fireworks after a perfect rally
    const T = make([[0, 0], [30, 0]]);
    T.at(0);
    T.it.update(1 / 60);
    T.at(30);
    T.it.update(1 / 60);
    check('(a perfect rally of two)', T.g.banners.length === 1 && !!T.it.party);
    const before = T.g.bursts;
    T.it.update(SWEEP.FIRST - 0.05);
    check('its fireworks wait for the fanfare\'s chord to land', T.g.bursts === before && !T.g.sounds.includes('firework'));
    for (let i = 0; i < 120; i++) T.it.update(1 / 60);
    check('then go off one by one over the last hoop, and stop', T.g.sounds.filter((n) => n === 'firework').length === SWEEP.SHOTS && T.g.bursts > before && !T.it.party);
    const one = make([[0, 0]]);
    one.at(0);
    one.it.update(1 / 60);
    check('a stage with one shrine has no chain to make, so no perfect rally', one.it.list[0].used && one.g.banners.length === 0);
  }
  {
    // the clock runs to the nearest shrine; reaching another one first is a new start
    const T = make([[0, 0], [0, 40], [90, 0]]);
    const [, near, far] = T.it.list;
    T.at(0);
    T.it.update(1 / 60);
    check('(the clock is on the nearer shrine)', T.ra().target === near);
    T.at(90);
    T.it.update(1 / 60);
    check('a shrine off the leg pays plain and restarts the chain from itself', far.used && T.g.offered.join() === '0,0' && T.ra().chain === 0 && T.ra().target === near && Math.abs(T.ra().par - rallyPar(Math.hypot(90, 40))) < 1e-9);
    T.g.downed = true;
    T.at(0, 40);
    T.it.update(1 / 60);
    check('a downed hero reaches nothing', !near.used);
    T.it.clear();
    check('a new stage starts with no chain and no clock', T.ra().chain === 0 && !T.ra().target && T.it.list.length === 0);
  }
  {
    // the real model: a hoop that turns to face whoever is coming, so there is always a way through
    const T = make([]);
    const fx = { sparks: 0, rings: 0 };
    T.g.fx = { burst: () => fx.sparks++, ring: () => fx.rings++ };
    const s = T.it.add('charge', 10, 2, -5);
    const axis = () => {
      const { yaw } = T.it.hoopAt(s);
      return [Math.sin(yaw), Math.cos(yaw)];
    };
    const faces = (x, z) => {
      T.at(x, z, 2);
      for (let i = 0; i < 90; i++) T.it.update(1 / 60);
      const [ax, az] = axis();
      const d = Math.hypot(x - 10, z + 5);
      return Math.abs((ax * (x - 10) + az * (z + 5)) / d) > 0.999;
    };
    check('a rally shrine is a hoop, floating clear of the ground and no taller than the reach', s.hoop && !!s.float && HOOP.Y - HOOP.R - HOOP.TUBE > 0.3 && HOOP.Y + HOOP.R + HOOP.TUBE < RALLY.REACH);
    check('wide enough to fly through, and no wider than what counts as through it', HOOP.R - HOOP.TUBE > 1.5 && HOOP.R + HOOP.TUBE < s.r);
    check('it turns to face a hero wherever they come from', faces(40, -5) && faces(10, 30) && faces(-20, -40) && faces(10, -50));
    const roll = s.float.rotation.z;
    T.it.rally.target = s;
    T.it.rally.par = 99;
    T.it.update(1 / 60);
    const fast = s.float.rotation.z - roll;
    T.it.rally.target = null;
    T.it.update(1 / 60);
    check('and wheels faster while the clock is running to it', fast > (s.float.rotation.z - roll - fast) * 3);
    const h = T.it.hoopAt(s);
    check('its centre is where the model floats', Math.abs(h.y - (2 + HOOP.Y)) < 0.1);
    const other = T.it.add('charge', 60, 2, -5);
    T.at(10, -5, 2 + HOOP.Y);
    T.it.update(1 / 60);
    check('flown through, it goes off around its rim and the hoop is gone', s.used && !s.float && fx.sparks > 12 && fx.rings === 1 && T.g.offered.length === 1);
    const marks = [];
    T.it.draw({ add: (kind, ...a) => marks.push([kind, ...a]) }, 0);
    check('a hoop the clock is running to is skinned over and haloed; a spent one draws nothing', T.ra().target === other && marks.some((m) => m[0] === 'zdisc' && m[1] === 60 && m[7] === Math.PI / 2) && marks.some((m) => m[0] === 'zring') && marks.every((m) => m[1] === 60));
    const beam = marks.find((m) => m[0] === 'beam');
    check('its beacon starts above the hoop, not through it', beam && beam[2] >= 2 + HOOP.Y + HOOP.R - 0.1);
  }
}

// ---------------------------------------------------------------- Shank, Jinwoo, Megumi, Scrawl, Kai and Snik & Tusk: their weapons and abilities
{
  let ids = 0;
  const foe = (x, z, o = {}) => ({ id: ++ids, x, y: 0, z, r: 0.5, h: 1.6, alive: true, boss: false, elite: false, ...o });
  // a flat field with the hero at its middle looking down -z, and a list of enemies that only record what hits them
  function arena(hero, foes) {
    const near = (x, z, range, filter) => {
      let best = null;
      let bd = range;
      for (const e of foes) {
        const d = Math.hypot(e.x - x, e.z - z);
        if (e.alive && d < bd && (!filter || filter(e))) {
          bd = d;
          best = e;
        }
      }
      return best;
    };
    const g = {
      time: 0,
      level: 1,
      stats: computeStats(runOf(hero)),
      pc: { pos: { x: 0, y: 0, z: 0 } },
      cam: { yaw: 0, pitch: 0 },
      world: { surfaceAt: () => 0, heightAt: () => 0, pointInBox: () => false },
      damageMul: () => 1,
      attackSpeedMul: () => 1,
      camShake() {},
      heal() {},
      audio: { play() {} },
      fx: { bolt() {}, puff() {}, slash() {}, ring() {}, burst() {} },
      hits: [],
      hitEnemy(e, dmg, w, kx = 0, kz = 0, knock = 0) {
        this.hits.push({ e, dmg, w, kx, kz, knock });
        if (w) w.dealt += dmg;
      },
      enemies: {
        boss: null,
        hash: { query: (x, z, r, fn) => foes.forEach((e) => fn(e)) },
        forRadius(x, z, r, fn) {
          for (const e of foes) {
            const d = Math.hypot(e.x - x, e.z - z);
            if (e.alive && d <= r + e.r) fn(e, d);
          }
        },
        nearest: near,
        nearestPriority: near,
      },
    };
    g.proj = new Projectiles(g);
    return g;
  }
  const on = (g, e) => g.hits.filter((h) => h.e === e);
  const spin = (w, g, n, dt = 0.08) => {
    for (let i = 0; i < n; i++) w.def.update(w, g, dt);
  };

  const shank = CHARACTER_BY_ID.shank;
  const jin = CHARACTER_BY_ID.jinwoo;
  check('Shank and Jinwoo are open from the start, each with his own weapon and ability', shank && jin && !shank.unlock && !jin.unlock && shank.weapon === 'shotgun' && shank.ability === 'stickem' && jin.weapon === 'daggers' && jin.ability === 'arise');

  // Heavy Blast
  {
    const close = foe(0, -1.5);
    const far = foe(0, -7.9);
    const behind = foe(0, 3);
    const g = arena('shank', [close, far, behind]);
    const w = makeWeapon(WEAPON_BY_ID.shotgun);
    w.t = 0;
    spin(w, g, 2);
    const a = on(g, close)[0];
    const b = on(g, far)[0];
    check('a blast hits what is in front and nothing behind', g.hits.length === 2 && !!a && !!b && on(g, behind).length === 0, `${g.hits.length} hits`);
    check('it hits hardest up close', a && b && a.dmg === w.s.damage && b.dmg > w.s.damage * 0.35 && b.dmg < w.s.damage * 0.5, a && b ? `${a.dmg} close, ${b.dmg.toFixed(1)} far` : '');
    evolveWeapon(w, { flags: {} });
    g.hits.length = 0;
    w.t = 0;
    spin(w, g, 2);
    check('Street Sweeper hits as hard at the end of its reach', weaponName(w) === 'Street Sweeper' && on(g, far)[0] && on(g, far)[0].dmg === on(g, close)[0].dmg);
    const empty = arena('shank', [foe(0, -40)]);
    const w2 = makeWeapon(WEAPON_BY_ID.shotgun);
    w2.t = 0;
    spin(w2, empty, 4);
    check('no shell is spent with nothing in reach', empty.hits.length === 0 && w2.queue === 0);
    empty.stats.count = 2;
    empty.enemies.nearestPriority = () => foe(0, -2);
    w2.t = 0;
    w2.def.update(w2, empty, 0.01);
    check('extra projectiles are extra shells', w2.queue === 3);
  }

  // Shadow Fang
  {
    const front = foe(0, -2);
    const behind = foe(0, 2);
    const g = arena('jinwoo', [front, behind]);
    const w = makeWeapon(WEAPON_BY_ID.daggers);
    w.t = 0;
    spin(w, g, 4);
    check('a cross-slash is two cuts at what is in front', on(g, front).length === 2 && on(g, behind).length === 0 && on(g, front).every((h) => h.dmg === w.s.damage), `${on(g, front).length} front, ${on(g, behind).length} behind`);
    check('the daggers are quicker and lighter than the cleaver', w.s.cooldown < WEAPON_BY_ID.cleaver.base.cooldown && w.s.damage < WEAPON_BY_ID.cleaver.base.damage);
    g.hits.length = 0;
    g.stats.count = 1;
    w.t = 0;
    spin(w, g, 6);
    check('an extra projectile adds a cross-slash behind', on(g, front).length === 2 && on(g, behind).length === 2);
    g.stats.count = 0;
    evolveWeapon(w, { flags: {} });
    w.t = 0;
    spin(w, g, 4);
    const blades = g.proj.list.filter((p) => p.kind === 'shank');
    check('Umbral Fangs throws a piercing blade with each cut', weaponName(w) === 'Umbral Fangs' && blades.length === 2 && blades.every((p) => p.pierce === Infinity && p.vz < 0));
  }

  // Sticken 'Em
  {
    const ring = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((a) => foe(Math.sin(a) * 12, -Math.cos(a) * 12));
    const g = arena('shank', ring);
    const ab = makeAbility('stickem');
    check('the ability is ready to throw', ab.def.use(g, ab) !== false);
    const thrown = g.proj.list.slice();
    check('six shanks go out, each set to ricochet', thrown.length === 6 && thrown.every((p) => p.kind === 'shank' && p.bounces === 4 && p.weapon === ab.stat));
    for (let i = 0; i < 180; i++) g.proj.update(1 / 60);
    const struck = ring.filter((e) => on(g, e).length > 0).length;
    check('they ricochet on through the crowd', struck === 6 && g.hits.length > 12 && g.hits.length <= 30 && g.proj.list.length === 0 && ab.stat.dealt > 0, `${g.hits.length} hits on ${struck} enemies`);
    const lone = arena('shank', []);
    lone.stats.count = 2;
    ab.def.use(lone, ab);
    check('with nothing in sight they fan out ahead, and extra projectiles are extra shanks', lone.proj.list.length === 8 && lone.proj.list.every((p) => p.vz < 0));
  }

  // Arise
  {
    const prey = foe(10, 4);
    const g = arena('jinwoo', [prey]);
    const ab = makeAbility('arise');
    const run = (secs) => {
      for (let t = 0; t < secs && ab.t > 0; t += 1 / 60) {
        g.time += 1 / 60;
        ab.t -= 1 / 60;
        ab.def.tick(g, ab, 1 / 60);
      }
    };
    ab.def.onKill(g, ab, { x: 6, y: 0, z: 0 });
    ab.def.onKill(g, ab, { x: -6, y: 0, z: 1 });
    ab.def.onKill(g, ab, { x: 90, y: 0, z: 0 }); // too far off to answer the call
    ab.def.use(g, ab);
    const at = (x, z) => ab.shades.some((s) => Math.hypot(s.x - x, s.z - z) < 0.01);
    check('five soldiers rise, first where enemies fell and the rest beside the hero', ab.shades.length === 5 && at(6, 0) && at(-6, 1) && !at(90, 0) && ab.shades.filter((s) => Math.hypot(s.x, s.z) < 3).length === 3);
    check('a fall is used once', ab.graves.length === 1);
    const drawn = [];
    ab.def.draw(g, ab, { add: (kind) => drawn.push(kind) });
    const count = (kind) => drawn.filter((k) => k === kind).length;
    check('each soldier is drawn, body and sword arm, and no blade is flashing yet', count('shade') === 5 && count('shadearm') === 5 && !count('shadeedge'), drawn.join());
    run(3);
    const mine = on(g, prey);
    check('they chase down an enemy and cut it', mine.length > 5 && mine.every((h) => h.w === ab.stat && h.dmg > 0) && ab.shades.some((s) => Math.hypot(s.x - prey.x, s.z - prey.z) < 2.5), `${mine.length} cuts`);
    prey.alive = false;
    run(3);
    check('with nothing left to hunt they fall in beside the hero', ab.shades.every((s) => Math.hypot(s.x, s.z) < 4.5));
    g.pc.pos.x = 200;
    run(1);
    check('a soldier left far behind steps through to the hero', ab.shades.length === 5 && ab.shades.every((s) => Math.hypot(s.x - 200, s.z) < 6));
    run(60);
    check('they are gone when their time is up', ab.shades.length === 0 && ab.t <= 0);
    ab.def.onKill(g, ab, { x: 1, y: 0, z: 1 });
    ab.def.use(g, ab);
    g.world = { ...g.world };
    ab.def.onKill(g, ab, { x: 2, y: 0, z: 2 });
    check('a new stage starts with no soldiers and no old falls', ab.shades.length === 0 && ab.graves.length === 1);

    // the game tells the ability about every kill
    const had = globalThis.window;
    globalThis.window = { addEventListener() {} };
    const { Game } = await import('../src/main.js');
    globalThis.window = had;
    const game = Object.create(Game.prototype);
    Object.assign(game, { practice: true, kills: 0, time: 5, world: {}, ability: makeAbility('arise'), fx: { burst() {} }, audio: { play() {} } });
    game.killEnemy({ alive: true, x: 1, y: 2, z: 3, h: 1, boss: false, remote: false }, null);
    check('a kill in the game is a fall Arise can use', game.kills === 1 && game.ability.graves.length === 1 && game.ability.graves[0].x === 1);
    game.ability = makeAbility('fanfire');
    game.killEnemy({ alive: true, x: 1, y: 2, z: 3, h: 1, boss: false, remote: false }, null);
    check('other heroes keep no such list', game.kills === 2 && !game.ability.graves);
  }

  const meg = CHARACTER_BY_ID.megumi;
  check('Megumi is open from the start, with Divine Dogs and Ten Shadows', meg && !meg.unlock && meg.weapon === 'dogs' && meg.ability === 'tenshadows' && (meg.look.holds || []).includes('dogs'));
  const megStats = computeStats(runOf('megumi', { level: 21 }));
  check('his ability recharges quicker as he levels', Math.abs(megStats.abilityCd - (0.9 - 0.008 * 20)) < 1e-9, megStats.abilityCd.toFixed(3));

  // Divine Dogs
  {
    const run = (w, g, secs) => {
      for (let t = 0; t < secs; t += 1 / 60) w.def.update(w, g, 1 / 60);
    };
    const close = foe(0, -3);
    const far = foe(0, -12);
    const g = arena('megumi', [close, far]);
    const w = makeWeapon(WEAPON_BY_ID.dogs);
    w.t = 0;
    w.def.update(w, g, 1 / 60);
    check('a pair of wolves comes up out of the shadow at the hero’s feet', w.wolves.length === 2 && w.wolves.some((f) => f.pale) && w.wolves.every((f) => Math.hypot(f.x0, f.z0) < 1 && f.e === close), `${w.wolves.length} wolves`);
    check('nothing is bitten before the wolves reach it', g.hits.length === 0);
    let drawn = 0;
    run(w, g, 0.2);
    w.def.draw(w, g, { add: () => drawn++ });
    check('the wolves are drawn on their way', drawn >= 2);
    run(w, g, 0.6);
    const bites = on(g, close);
    check('each wolf bites the nearest enemy once, and leaves the far one alone', bites.length === 2 && bites.every((h) => h.dmg === w.s.damage && h.w === w) && on(g, far).length === 0, `${bites.length} bites, ${on(g, far).length} far`);
    check('then they sink back into the ground', w.wolves.length === 0);
    check('close range: the reach is a few metres', w.def.reach(w, g) <= 7 && w.def.reach(w, g) >= 4);

    const empty = arena('megumi', [foe(0, -20)]);
    const w2 = makeWeapon(WEAPON_BY_ID.dogs);
    w2.t = 0;
    run(w2, empty, 0.5);
    check('with nothing in reach no wolves come out', !w2.wolves.length && empty.hits.length === 0);

    const a = foe(-2, -2);
    const b = foe(3, 1);
    const g3 = arena('megumi', [a, b]);
    g3.stats.count = 1;
    const w3 = makeWeapon(WEAPON_BY_ID.dogs);
    w3.t = 0;
    run(w3, g3, 0.8);
    check('an extra projectile sends a second pair after the next enemy', on(g3, a).length === 2 && on(g3, b).length === 2, `${on(g3, a).length} and ${on(g3, b).length}`);

    // Moonless Pack: the bite tears into what is packed round the one bitten
    const prey = foe(0, -3);
    const by = foe(1.4, -3.6);
    const g4 = arena('megumi', [prey, by]);
    const w4 = makeWeapon(WEAPON_BY_ID.dogs);
    evolveWeapon(w4, { flags: {} });
    w4.t = 0;
    w4.def.update(w4, g4, 1 / 60);
    run(w4, g4, 0.8);
    check('Moonless Pack bites tear into the enemy beside the one bitten', weaponName(w4) === 'Moonless Pack' && on(g4, prey).length >= 2 && on(g4, by).some((h) => Math.abs(h.dmg - w4.s.damage * 0.5) < 1e-9), `${on(g4, prey).length} bites, ${on(g4, by).length} tears`);

    w.t = 0;
    w.def.update(w, g, 1 / 60);
    g.world = { ...g.world };
    w.def.update(w, g, 1 / 60);
    check('a new stage starts with no wolves out', w.wolves.length === 0);
  }

  // Ten Shadows
  {
    // five lines out from the hero, an enemy at 8 m and another at 16 m on each
    const lines = [0, 1, 2, 3, 4].map((i) => (i / 5) * Math.PI * 2 + 0.3);
    const near = lines.map((a) => foe(Math.cos(a) * 8, Math.sin(a) * 8));
    const behind = lines.map((a) => foe(Math.cos(a) * 16, Math.sin(a) * 16));
    const g = arena('megumi', [...near, ...behind]);
    const ab = makeAbility('tenshadows');
    const tick = (secs) => {
      for (let t = 0; t < secs && ab.t > 0; t += 1 / 60) {
        ab.t -= 1 / 60;
        ab.def.tick(g, ab, 1 / 60);
      }
    };
    check('the ability is ready to call its beasts', ab.def.use(g, ab) !== false);
    check('five beasts rise at the hero’s feet: an ox, a wolf and a great owl among them', ab.beasts.length === 5 && ['ox', 'wolf', 'nue'].every((k) => ab.beasts.some((b) => b.kind === k)) && ab.beasts.every((b) => Math.hypot(b.x, b.z) < 2));
    tick(0.3);
    check('nothing is struck while they are still rising', g.hits.length === 0);
    let drawn = 0;
    ab.def.draw(g, ab, { add: () => drawn++ });
    check('the beasts are drawn as they rise', drawn >= 5);
    const start = ab.beasts.map((b) => [b.x, b.z, b.dx, b.dz]);
    tick(0.6);
    const straight = ab.beasts.every((b, i) => Math.abs((b.x - start[i][0]) * start[i][3] - (b.z - start[i][1]) * start[i][2]) < 1e-6);
    check('each charges in a straight line', ab.beasts.length === 5 && straight);
    tick(5);
    const once = [...near, ...behind].every((e) => on(g, e).length === 1);
    check('each runs through both enemies on its line, striking each once', once && g.hits.every((h) => h.w === ab.stat && h.dmg > 0), [...near, ...behind].map((e) => on(g, e).length).join(','));
    check('at the end of the run they sink away', ab.beasts.length === 0 && ab.t <= 0 && ab.stat.dealt > 0);

    const lone = arena('megumi', []);
    lone.stats.count = 2;
    const ab2 = makeAbility('tenshadows');
    ab2.def.use(lone, ab2);
    check('with nothing in sight they charge out ahead, and extra projectiles are extra beasts', ab2.beasts.length === 7 && ab2.beasts.every((b) => b.dz < 0));
    lone.world = { ...lone.world };
    ab2.def.use(lone, ab2);
    check('a new stage starts with only the beasts just called', ab2.beasts.length === 7);
  }

  const scr = CHARACTER_BY_ID.scrawl;
  check('Scrawl is open from the start, with Wax Scrawl and Fight Cloud, the crayon in his hand', scr && !scr.unlock && scr.weapon === 'crayon' && scr.ability === 'scuffle' && (scr.look.holds || []).includes('crayon'));
  const scrStats = computeStats(runOf('scrawl', { level: 21 }));
  check('he learns faster and gets luckier as he levels', Math.abs(scrStats.xp - 1.15) < 1e-9 && Math.abs(scrStats.luck - 0.2) < 1e-9, `xp ${scrStats.xp}, luck ${scrStats.luck.toFixed(3)}`);

  // Wax Scrawl
  {
    const run = (w, g, secs) => {
      for (let t = 0; t < secs; t += 1 / 60) w.def.update(w, g, 1 / 60);
    };
    const target = foe(0, -5);
    const past = foe(0, -6.5);
    const beyond = foe(0, -9.5);
    const aside = foe(4, -6);
    const behind = foe(0, 6);
    const g = arena('scrawl', [target, past, beyond, aside, behind]);
    const w = makeWeapon(WEAPON_BY_ID.crayon);
    w.t = 0;
    w.def.update(w, g, 1 / 60);
    const line = w.strokes[0];
    check('a line of crayon is scribbled from the hand out toward the nearest enemy', w.strokes.length === 1 && Math.hypot(line.pts[0], line.pts[2]) < 1 && line.pts[line.pts.length - 1] < -5, `${w.strokes.length} lines`);
    w.def.update(w, g, 1 / 60);
    check('nothing is cut before the tip of the line reaches it', g.hits.length === 0);
    let drawn = 0;
    w.def.draw(w, g, { add: () => drawn++ });
    check('the line is drawn as it goes', drawn >= 1);
    run(w, g, 0.3);
    check('it cuts the enemy it was aimed at and the one just past it, once each', on(g, target).length === 1 && on(g, past).length === 1 && g.hits.every((h) => h.dmg === w.s.damage && h.w === w), `${on(g, target).length} and ${on(g, past).length}`);
    check('and leaves alone what is beyond its end, off to the side and behind', !on(g, beyond).length && !on(g, aside).length && !on(g, behind).length);
    run(w, g, 0.4);
    check('then it fades away', w.strokes.length === 0);
    check('its reach is middling: about ten metres', w.def.reach(w, g) >= 8 && w.def.reach(w, g) <= 12);

    const empty = arena('scrawl', [foe(0, -20)]);
    const w2 = makeWeapon(WEAPON_BY_ID.crayon);
    w2.t = 0;
    run(w2, empty, 0.5);
    check('with nothing in reach no line is drawn', !w2.strokes.length && empty.hits.length === 0);

    const a = foe(-3, -2);
    const b = foe(4, 3);
    const g3 = arena('scrawl', [a, b]);
    g3.stats.count = 1;
    const w3 = makeWeapon(WEAPON_BY_ID.crayon);
    w3.t = 0;
    w3.def.update(w3, g3, 1 / 60);
    const colours = w3.strokes.map((s) => s.color);
    run(w3, g3, 0.3);
    check('an extra projectile scribbles a second line, in another colour, at the next enemy', colours.length === 2 && colours[0] !== colours[1] && on(g3, a).length === 1 && on(g3, b).length === 1, `${colours.length} lines, ${on(g3, a).length} and ${on(g3, b).length}`);

    // Masterstroke: the line's end bursts into a tangle that cuts what is round it
    const t4 = foe(0, -5);
    const by = foe(0, -9.5);
    const g4 = arena('scrawl', [t4, by]);
    const w4 = makeWeapon(WEAPON_BY_ID.crayon);
    evolveWeapon(w4, { flags: {} });
    w4.t = 0;
    run(w4, g4, 0.3);
    const tangle = w4.strokes.some((s) => s.ball);
    // the end is a little past the enemy aimed at, so that one is caught at the edge of the tangle as well
    const dmgs = (e) => on(g4, e).map((h) => h.dmg / w4.s.damage).sort().map((v) => v.toFixed(2)).join();
    check('Masterstroke lines end in a tangle that cuts the enemy past the end, and the one aimed at again', weaponName(w4) === 'Masterstroke' && tangle && dmgs(by) === '0.60' && dmgs(t4) === '0.60,1.00', `${dmgs(t4)} aimed at, ${dmgs(by)} past the end`);

    w.t = 0;
    w.def.update(w, g, 1 / 60);
    g.world = { ...g.world };
    w.def.update(w, g, 1 / 60);
    check('a new stage starts with no lines on it', w.strokes.length === 0);
  }

  // Fight Cloud
  {
    const play = (g, ab, secs) => {
      for (let t = 0; t < secs && ab.t > 0; t += 1 / 60) {
        ab.t -= 1 / 60;
        ab.def.tick(g, ab, 1 / 60);
      }
    };
    const caught = foe(0, -6);
    const away = foe(10, -6);
    const g = arena('scrawl', [caught, away]);
    const pulls = [];
    const hit = g.hitEnemy;
    g.hitEnemy = function (e, dmg, w, dx, dz) {
      const c = ab.clouds[0];
      pulls.push(dx * (e.x - c.x) + dz * (e.z - c.z));
      return hit.call(this, e, dmg, w);
    };
    const ab = makeAbility('scuffle');
    check('the ability is ready to scribble its cloud', ab.def.use(g, ab) !== false);
    const c = ab.clouds[0];
    check('one cloud starts in among the nearest enemy', ab.clouds.length === 1 && Math.hypot(c.x - caught.x, c.z - caught.z) < 1, ab.clouds.length ? `${Math.hypot(c.x - caught.x, c.z - caught.z).toFixed(2)} m off` : 'none');
    play(g, ab, 0.5);
    let drawn = 0;
    ab.def.draw(g, ab, { add: () => drawn++ });
    check('the cloud is drawn, with arms and legs flailing out of it', drawn >= 15, `${drawn} pieces`);
    play(g, ab, 5);
    check('it pummels what is caught inside it again and again', on(g, caught).length >= 15 && on(g, caught).every((h) => h.w === ab.stat && h.dmg > 0), `${on(g, caught).length} hits`);
    check('and leaves alone what is out of its reach', on(g, away).length === 0);
    check('every blow drags its enemy in toward the middle', pulls.length > 0 && pulls.every((v) => v <= 1e-9));
    check('after 4 s it is gone', ab.clouds.length === 0 && ab.t <= 0 && ab.stat.dealt > 0);

    const lone = foe(0, -22);
    const g2 = arena('scrawl', [lone]);
    const ab2 = makeAbility('scuffle');
    ab2.def.use(g2, ab2);
    const start = { x: ab2.clouds[0].x, z: ab2.clouds[0].z };
    play(g2, ab2, 5);
    check('with nothing close it starts a few metres ahead and tumbles after the nearest enemy', Math.hypot(start.x, start.z + 5) < 0.5 && on(g2, lone).length > 0, `started at ${start.x.toFixed(1)}, ${start.z.toFixed(1)}; ${on(g2, lone).length} hits`);

    const big = arena('scrawl', []);
    big.stats.count = 2;
    const ab3 = makeAbility('scuffle');
    ab3.def.use(big, ab3);
    const plain = makeAbility('scuffle');
    plain.def.use(arena('scrawl', []), plain);
    check('extra projectiles make the cloud bigger', ab3.clouds[0].r > plain.clouds[0].r * 1.2, `${ab3.clouds[0].r.toFixed(2)} against ${plain.clouds[0].r.toFixed(2)}`);
    big.world = { ...big.world };
    ab3.def.use(big, ab3);
    check('a new stage starts with only the cloud just drawn', ab3.clouds.length === 1);
  }

  const kai = CHARACTER_BY_ID.kai;
  check('Kai is open from the start, with Riptide and Cold Snap, and carries his board', kai && !kai.unlock && kai.weapon === 'riptide' && kai.ability === 'coldsnap' && kai.look.carry === true);
  const kaiStats = computeStats(runOf('kai', { level: 21 }));
  check('his hits push harder, and his slides get slicker as he levels', Math.abs(kaiStats.knockback - 1.2) < 1e-9 && Math.abs(kaiStats.slideFriction - 0.8) < 1e-9, `knockback ${kaiStats.knockback}, slide friction ${kaiStats.slideFriction.toFixed(3)}`);

  // Riptide
  {
    const run = (w, g, secs) => {
      for (let t = 0; t < secs; t += 1 / 60) w.def.update(w, g, 1 / 60);
    };
    const cold = { slowT: 0, slowMul: 1 };
    const target = foe(0, -6, cold);
    const down = foe(0.8, -11, { ...cold });
    const beyond = foe(0, -17, { ...cold });
    const aside = foe(4, -6, { ...cold });
    const behind = foe(0, 8, { ...cold });
    const g = arena('kai', [target, down, beyond, aside, behind]);
    const shoves = [];
    const hit = g.hitEnemy;
    g.hitEnemy = function (e, dmg, w, kx, kz, knock) {
      shoves.push({ kx, kz, knock });
      return hit.call(this, e, dmg, w);
    };
    const w = makeWeapon(WEAPON_BY_ID.riptide);
    w.t = 0;
    w.def.update(w, g, 1 / 60);
    const v = w.waves[0];
    check('a wave rises at the hero’s feet and rolls off toward the nearest enemy', w.waves.length === 1 && Math.hypot(v.x0, v.z0) < 1 && v.dz < -0.99, `${w.waves.length} waves`);
    w.def.update(w, g, 1 / 60);
    check('nothing is hit before the wave gets to it', g.hits.length === 0);
    let drawn = 0;
    w.def.draw(w, g, { add: () => drawn++ });
    check('the wave is drawn as it rolls', drawn === 1);
    run(w, g, 0.8);
    check('it hits the enemy it was sent at and the one farther down its line, once each', on(g, target).length === 1 && on(g, down).length === 1 && g.hits.every((h) => h.dmg === w.s.damage && h.w === w), `${on(g, target).length} and ${on(g, down).length}`);
    check('and leaves alone what is past the end of its run, off to the side and behind', !on(g, beyond).length && !on(g, aside).length && !on(g, behind).length);
    check('everything it hits is pushed back the way the wave rolls', shoves.length === 2 && shoves.every((k) => k.kz < -0.99 && k.knock === w.s.knock));
    run(w, g, 0.4);
    check('then it crashes and is gone', w.waves.length === 0);
    check('its reach is middling: about fourteen metres', w.def.reach(w, g) >= 12 && w.def.reach(w, g) <= 16);

    const empty = arena('kai', [foe(0, -30)]);
    const w2 = makeWeapon(WEAPON_BY_ID.riptide);
    w2.t = 0;
    run(w2, empty, 0.5);
    check('with nothing in reach no wave is sent', !w2.waves.length && empty.hits.length === 0);

    const a = foe(-5, -3);
    const b = foe(5, 2);
    const g3 = arena('kai', [a, b]);
    g3.stats.count = 1;
    const w3 = makeWeapon(WEAPON_BY_ID.riptide);
    w3.t = 0;
    run(w3, g3, 0.8);
    check('an extra projectile sends a second wave at the next enemy', on(g3, a).length === 1 && on(g3, b).length === 1, `${on(g3, a).length} and ${on(g3, b).length}`);

    // Rogue Wave: rolls farther, and chills what it hits
    const near = foe(0, -6, { ...cold });
    const far = foe(0, -19, { ...cold });
    const g4 = arena('kai', [near, far]);
    const w4 = makeWeapon(WEAPON_BY_ID.riptide);
    evolveWeapon(w4, { flags: {} });
    w4.t = 0;
    run(w4, g4, 1.2);
    check('a Rogue Wave rolls on past where a plain one breaks, and slows what it hits by half', weaponName(w4) === 'Rogue Wave' && on(g4, near).length === 1 && on(g4, far).length === 1 && near.slowMul === 0.5 && near.slowT > 1, `${on(g4, far).length} far, slowed ${near.slowMul} for ${near.slowT.toFixed(2)} s`);
    const frozen = foe(0, -6, { slowT: 3, slowMul: 0.06 });
    const g5 = arena('kai', [frozen]);
    const w5 = makeWeapon(WEAPON_BY_ID.riptide);
    evolveWeapon(w5, { flags: {} });
    w5.t = 0;
    run(w5, g5, 0.6);
    check('and never eases a harder chill', frozen.slowMul === 0.06 && on(g5, frozen).length === 1);

    w.t = 0;
    w.def.update(w, g, 1 / 60);
    g.world = { ...g.world };
    w.def.update(w, g, 1 / 60);
    check('a new stage starts with no waves rolling', w.waves.length === 0);
  }

  // Cold Snap
  {
    const tick = (g, ab, secs, w) => {
      for (let t = 0; t < secs && ab.t > 0; t += 1 / 60) {
        if (w) w.def.update(w, g, 1 / 60);
        ab.t -= 1 / 60;
        ab.def.tick(g, ab, 1 / 60);
      }
    };
    // the camera looks down -z, so "ahead" is -z
    const ahead = foe(0, -9, { slowT: 0, slowMul: 1 });
    const g = arena('kai', [ahead]);
    g.run = { weapons: [] };
    const ab = makeAbility('coldsnap');
    check('the ability is ready to freeze', ab.def.use(g, ab) !== false);
    check('a frozen wave rushes out ahead, a trail of ice growing behind it', ab.fronts.length === 1 && ab.trails.length === 1 && ab.fronts[0].dz < -0.99);
    tick(g, ab, 1);
    const lead = ab.trails[0];
    check('the ice runs the length of its run, and its crest freezes where it stops', ab.fronts.length === 0 && lead.len > 15 && lead.crest, `${lead.len.toFixed(1)} m`);
    check('it hits and chills the enemy in its way', on(g, ahead).length >= 1 && on(g, ahead)[0].w === ab.stat && ahead.slowT > 0 && ahead.slowMul === 0.5);
    const before = on(g, ahead).length;
    tick(g, ab, 2);
    check('the ice bites what stands on it, again and again', on(g, ahead).length >= before + 4, `${on(g, ahead).length - before} bites in 2 s`);
    let drawn = 0;
    ab.def.draw(g, ab, { add: () => drawn++ });
    check('the ice is drawn, with crystals along it and the frozen crest at its end', drawn >= 10, `${drawn} pieces`);

    // on the ice Kai is faster and his slides barely slow; off it nothing changes
    const mods = () => ({ speed: 1, slideFriction: 1 });
    g.pc.pos = { x: 0.5, y: 0, z: -6 };
    const on1 = mods();
    ab.def.move(g, ab, on1);
    check('on his ice Kai moves faster and slides farther', ab.riding && on1.speed > 1.3 && on1.slideFriction < 0.5, `speed ×${on1.speed}, slide friction ×${on1.slideFriction}`);
    g.pc.pos = { x: 5, y: 0, z: -6 };
    const off = mods();
    ab.def.move(g, ab, off);
    check('off it he moves as he always does', !ab.riding && off.speed === 1 && off.slideFriction === 1);
    g.pc.pos = { x: 0.5, y: 6, z: -6 };
    const high = mods();
    ab.def.move(g, ab, high);
    check('and high over it too', !ab.riding && high.speed === 1);
    g.pc.pos = { x: 0, y: 0, z: 0 };

    // the waves Riptide sends while it lasts freeze as they roll
    const right = foe(7, 0, { slowT: 0, slowMul: 1 });
    const g2 = arena('kai', [right]);
    const w = makeWeapon(WEAPON_BY_ID.riptide);
    g2.run = { weapons: [w] };
    w.t = 0;
    w.def.update(w, g2, 1 / 60);
    const ab2 = makeAbility('coldsnap');
    ab2.def.use(g2, ab2);
    check('a wave already rolling when it is used freezes too', ab2.trails.length === 2 && ab2.trails.some((t) => t.dx > 0.99));
    tick(g2, ab2, 1, w);
    const wake = ab2.trails.find((t) => t.dx > 0.99);
    check('its wake is ice the length of its run', wake && wake.len > 12 && wake.crest, wake ? `${wake.len.toFixed(1)} m` : 'none');
    tick(g2, ab2, 1.5, w);
    check('and so does every wave sent after it', ab2.trails.filter((t) => t.dx > 0.99).length >= 2, `${ab2.trails.length} trails`);
    tick(g2, ab2, 10, w);
    check('after 6 s the ice melts away', ab2.t <= 0 && ab2.trails.length === 0 && ab2.stat.dealt > 0);
    const late = mods();
    g2.pc.pos = { x: 4, y: 0, z: 0 };
    ab2.def.move(g2, ab2, late);
    let left = 0;
    ab2.def.draw(g2, ab2, { add: () => left++ });
    check('and leaves nothing to ride or to see', !ab2.riding && late.speed === 1 && left === 0);

    ab.def.use(g, ab);
    g.world = { ...g.world };
    ab.def.use(g, ab);
    check('a new stage starts with only the ice just made', ab.trails.length === 1);

    // Surfing it: a slide on the ice faster than 17.5 m/s keeps it freezing under Kai, and holds
    // it all from melting, until he drops below that speed
    const surfer = (ground = () => 0, foes = []) => {
      const gs = arena('kai', foes);
      gs.world = { surfaceAt: (x, z) => ground(x, z), heightAt: (x, z) => ground(x, z), pointInBox: () => false };
      gs.run = { weapons: [] };
      const abs = makeAbility('coldsnap');
      abs.def.use(gs, abs);
      tick(gs, abs, 1); // its path, 18 m on ahead (-z)
      const pc = (gs.pc = { pos: { x: 0, y: ground(0, -4), z: -4 }, vel: { x: 0, y: 0, z: -20 }, sliding: false });
      // a frame of the game, in its order: the hero moves, the ice ticks, then says whether he is on it
      const go = (secs, lift = 0) => {
        for (let t = 0; t < secs - 1e-9; t += 1 / 60) {
          pc.pos.x += pc.vel.x / 60;
          pc.pos.z += pc.vel.z / 60;
          pc.pos.y = ground(pc.pos.x, pc.pos.z) + lift;
          if (abs.t > 0) {
            abs.t -= 1 / 60;
            abs.def.tick(gs, abs, 1 / 60);
          }
          abs.def.move(gs, abs, mods());
        }
      };
      // whether there is ice at (x, z), at most 0.3 m from the height of the ground there
      const iced = (x, z) =>
        abs.trails.some((tr) => {
          const ax = x - tr.x0;
          const az = z - tr.z0;
          const a = ax * tr.dx + az * tr.dz;
          return a >= 0 && a <= tr.len && Math.abs(ax * tr.dz - az * tr.dx) <= tr.half && Math.abs(tr.y + (tr.dy || 0) * a - ground(x, z)) < 0.3;
        });
      const length = () => abs.trails.reduce((s, tr) => s + tr.len, 0);
      // the frozen waves drawn this frame
      const waves = () => {
        const out = [];
        abs.def.draw(gs, abs, { add: (k, x, y, z, sx, sy, sz, rx, ry) => k === 'wave' && out.push({ x, y, z, sx, sy, rx, ry }) });
        return out;
      };
      // a wave drawn at the nose of the board: 1.4 m on from him the way he is going, as wide as the ice
      const atNose = () => {
        const p = pc.pos;
        const d = Math.hypot(pc.vel.x, pc.vel.z);
        return waves().some((w) => Math.hypot(w.x - (p.x + (pc.vel.x / d) * 1.4), w.z - (p.z + (pc.vel.z / d) * 1.4)) < 1e-6 && Math.abs(w.sx - 1.4) < 1e-6 && w.sy > 0.5);
      };
      return { gs, abs, pc, go, iced, length, atNose };
    };
    {
      const { abs, pc, go, iced, length, atNose } = surfer();
      go(0.3);
      check('running over the ice, however fast, lays no more of it', abs.trails.length === 1 && !abs.surf && abs.riding);
      check('and there is no wave at the nose of his board', !abs.bow && !atNose());
      pc.sliding = true;
      pc.vel.z = -16;
      go(0.3);
      check('nor does a slide on it slower than 17.5 m/s', abs.trails.length === 1 && !abs.surf && !abs.bow);
      pc.vel.z = -20;
      go(0.3);
      check('a slide on it above 17.5 m/s pushes a frozen wave along at the nose of his board', abs.surf && abs.bow && atNose() && abs.bow.dz < -0.99);
      pc.vel.z = -20;
      go(9); // past where the ice would have melted
      const far = pc.pos.z;
      let gap = 0;
      for (let z = -2; z > far; z -= 2) if (!iced(0.1, z)) gap++;
      check(
        'a slide on it above 17.5 m/s keeps it freezing under Kai, all the way, and none of it melts',
        abs.surf && abs.riding && abs.t > 0.6 && far < -180 && gap === 0 && iced(0, far),
        `${(-far).toFixed(0)} m, ${abs.trails.length} stretches, ${gap} gaps, ${abs.t.toFixed(2)} s held`,
      );
      check('in long straight stretches, a few at a time', abs.trails.length <= 20, `${abs.trails.length} stretches`);
      check('and the wave stays at the nose of his board all the way', atNose());
      pc.sliding = false; // a hop along it
      go(0.3, 1.2);
      check('a hop along it keeps it coming, and the wave with it', abs.surf && iced(0, pc.pos.z) && atNose());
      const before = pc.pos.z;
      go(0.3, 4);
      const air = pc.pos.z;
      const flew = !abs.bow && !atNose();
      go(0.3);
      check('higher than a hop there is none under him, and it picks up again where he comes down', abs.surf && !iced(0, (before + air) / 2) && iced(0, pc.pos.z) && abs.riding);
      check('the wave breaks when he leaves the ice behind, and rises again when he comes down', flew && atNose());
      pc.vel.z = -17;
      go(0.05);
      const laid = length();
      go(0.5);
      check('below 17.5 m/s it stops', !abs.surf && Math.abs(length() - laid) < 1e-9 && !iced(0, pc.pos.z));
      check('and the wave breaks', !abs.bow && !atNose());
      go(2);
      check('and the ice it held melts away', abs.t <= 0 && abs.trails.length === 0);
    }
    {
      // down a hill: 0.3 m down for every metre on
      const { abs, pc, go, iced } = surfer((x, z) => z * 0.3);
      pc.sliding = true;
      go(0.1);
      const n = abs.trails.length;
      go(2);
      const far = pc.pos.z;
      let gap = 0;
      for (let z = -6; z > far; z -= 2) if (!iced(0.1, z)) gap++;
      check('down a slope it lies along the ground, a stretch at a time', abs.surf && abs.riding && gap === 0 && abs.trails.length - n <= 5, `${abs.trails.length - n} stretches over ${(-far - 6).toFixed(0)} m, ${gap} gaps`);
      const b = abs.bow;
      check('and the wave at the nose of his board sits on the slope ahead, leaning down it', b && Math.abs(b.y - b.z * 0.3) < 0.05 && Math.abs(b.dy + 0.3) < 0.05, b ? `${(b.y - b.z * 0.3).toFixed(2)} m off the ground, slope ${b.dy.toFixed(2)}` : 'none');
    }
    {
      // the wave at the nose of his board, through a few enemies ahead: a light one in his path, a
      // heavy one beside it, one just out of his reach but in the wave's, one clear of the wave, and
      // the boss
      const path = foe(0.3, -40, { slowT: 0, slowMul: 1, mass: 1 });
      const heavy = foe(-0.6, -45, { slowT: 0, slowMul: 1, mass: 20, r: 1.15 });
      const side = foe(-1.2, -50, { slowT: 0, slowMul: 1, mass: 1 });
      const clear = foe(4, -55, { slowT: 0, slowMul: 1, mass: 1 });
      const boss = foe(0, -70, { slowT: 0, slowMul: 1, mass: 60, r: 2, boss: true });
      const { gs, abs, pc, go } = surfer(undefined, [path, heavy, side, clear, boss]);
      pc.sliding = true;
      go(4);
      const thrown = (e) => on(gs, e).filter((h) => h.kx || h.kz);
      const [a] = thrown(path);
      const [s] = thrown(side);
      check(
        'it hits and chills each enemy it reaches, once, throwing it on and out to the side it was on',
        abs.surf && thrown(path).length === 1 && thrown(side).length === 1 && a.w === abs.stat && a.kz < 0 && a.kx > 0 && s.kz < 0 && s.kx < 0 && path.slowMul === 0.5 && side.slowT > 0,
        `${thrown(path).length} and ${thrown(side).length} hits`,
      );
      check('and leaves alone what is clear of it', on(gs, clear).length === 0);
      check('what it hits cannot hit back for half a second, as when Tusk gores it; the boss still can', [path, heavy, side].every((e) => e.atkCd === 0.5) && thrown(boss).length === 1 && !boss.atkCd);
      // how far off his line (x = 0) a throw leaves an enemy, once it has carried it all the way, and
      // how far that is out of his reach
      const lands = (e) => {
        const [h] = thrown(e);
        return Math.abs(e.x + (h.kx * h.knock * gs.stats.knockback) / e.mass / MELEE.KNOCK_FADE);
      };
      const clearOf = (e) => lands(e) - (e.r + MELEE.REACH);
      check(
        'it throws what was in his reach half a metre out of it, a brute twenty times heavier as far as a grub',
        Math.abs(clearOf(path) - 0.5) < 1e-9 && Math.abs(clearOf(heavy) - 0.5) < 1e-9,
        `${clearOf(path).toFixed(2)} and ${clearOf(heavy).toFixed(2)} m clear`,
      );
      check('and what was out of it already, half a metre further out', Math.abs(lands(side) - 1.7) < 1e-9, `${lands(side).toFixed(2)} m off his line`);
      check('the boss it only nudges', thrown(boss)[0].knock === 6);
    }
    {
      // an enemy that keeps up with him, just ahead of him in the wave
      const pacer = foe(0, -6, { slowT: 0, slowMul: 1, mass: 1 });
      const { gs, pc, go } = surfer(undefined, [pacer]);
      pc.sliding = true;
      const at = [];
      for (let t = 0; t < 2.5; t += 1 / 60) {
        pacer.z = pc.pos.z - 1.5;
        const n = gs.hits.length;
        go(1 / 60);
        if (gs.hits.slice(n).some((h) => h.e === pacer && (h.kx || h.kz))) at.push(t);
      }
      const gaps = at.slice(1).map((t, i) => t - at[i]);
      check('it hits an enemy that keeps up with it again every 0.6 s, and no more often', at.length >= 3 && gaps.every((d) => Math.abs(d - 0.6) < 0.02), gaps.map((d) => d.toFixed(2)).join(' '));
    }
    {
      // flat, with a 2 m drop 30 m on
      const { abs, pc, go, iced } = surfer((x, z) => (z > -30 ? 0 : -2));
      pc.sliding = true;
      go(2.5);
      const tilted = abs.trails.filter((tr) => tr.dy !== 0).length;
      check('off the edge of a drop it stays level, above it and below', abs.surf && tilted === 0 && iced(0, -29) && iced(0, -31) && iced(0, pc.pos.z), `${tilted} stretches tilted`);
    }
    const others = CHARACTERS.filter((c) => c.id !== 'kai').map((c) => computeStats(runOf(c.id)).freeSlide);
    check('Kai’s slides lose nothing above 17.5 m/s; no one else’s', computeStats(runOf('kai')).freeSlide === 17.5 && others.every((v) => v === 0));
    const caps = CHARACTERS.filter((c) => c.id !== 'kai').map((c) => computeStats(runOf(c.id)).dragStart);
    check('and his soft speed cap starts at 17.6 m/s, everyone else’s at 14', computeStats(runOf('kai')).dragStart === 17.6 && caps.every((v) => v === 14), caps.join(', '));
    const hills = CHARACTERS.filter((c) => c.id !== 'kai').map((c) => computeStats(runOf(c.id)).uphill);
    check('and a hill pulls him back half as hard as anyone else', computeStats(runOf('kai')).uphill === 0.5 && hills.every((v) => v === 1), hills.join(', '));
  }

  const snik = CHARACTER_BY_ID.snik;
  check('Snik & Tusk are open from the start, with Spit Darts and Hog Launch, the blowpipe in his hands and the boar under him', snik && !snik.unlock && snik.weapon === 'blowpipe' && snik.ability === 'hoglaunch' && (snik.look.holds || []).includes('blowpipe') && snik.look.mount === true);
  const snikStats = computeStats(runOf('snik', { level: 21 }));
  check('they are sturdy, prick whatever hits them, and their poison lasts longer as they level', snikStats.maxHp === 120 && snikStats.thorns === 8 && Math.abs(snikStats.duration - 1.2) < 1e-9, `HP ${snikStats.maxHp}, thorns ${snikStats.thorns}, duration ${snikStats.duration.toFixed(3)}`);
  const gorers = CHARACTERS.filter((c) => computeStats(runOf(c.id)).gore > 0).map((c) => c.id);
  check('Tusk gores at a charge, and no other hero does', snikStats.gore === 20 && gorers.join() === 'snik', gorers.join(', '));

  // Spit Darts: a dart flies to each of the nearest enemies and leaves its poison in them
  {
    const step = (w, g, secs) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        w.def.update(w, g, 1 / 60);
        g.proj.update(1 / 60);
      }
    };
    const darts = (g) => {
      const list = [];
      const spawn = g.proj.spawn.bind(g.proj);
      g.proj.spawn = (o) => {
        list.push(o);
        return spawn(o);
      };
      return list;
    };
    const near = [foe(0, -6), foe(3, -7), foe(-4, -8)];
    const far = foe(0, -25);
    const g = arena('snik', [...near, far]);
    const spat = darts(g);
    const w = makeWeapon(WEAPON_BY_ID.blowpipe);
    w.t = 0;
    step(w, g, 0.04);
    check('the darts of a volley are spat one after another', spat.length === 1, `${spat.length} at once`);
    step(w, g, 0.4);
    w.t = 99; // no more volleys
    check('a volley is a dart at each of the three nearest enemies, from Snik’s mouth', spat.length === 3 && spat.every((o) => o.kind === 'dart' && Math.abs(o.y - MOUTH) < 1e-9) && new Set(spat.map((o) => Math.round(Math.atan2(o.vx, o.vz) * 100))).size === 3, `${spat.length} darts`);
    const stings = (e) => on(g, e).filter((h) => h.dmg === w.s.damage).length;
    check('each one stings the enemy it was spat at, once, and nothing out of reach', near.every((e) => stings(e) === 1) && !on(g, far).length, near.map(stings).join(' '));
    check('and leaves a dose of poison in it', near.every((e) => dosed(g, w, e) === 1));
    step(w, g, 3.5);
    const ticks = on(g, near[0]).filter((h) => h.dmg !== w.s.damage);
    check('the poison hurts again every half second for 3 s, then wears off', ticks.length === 6 && ticks.every((h) => Math.abs(h.dmg - w.s.damage * 0.35) < 1e-9 && h.w === w) && dosed(g, w, near[0]) === 0, `${ticks.length} ticks of ${ticks.map((h) => h.dmg.toFixed(2)).join(' ')}`);
    check('its reach is middling: about sixteen metres', w.def.reach(w, g) >= 14 && w.def.reach(w, g) <= 18);

    // doses stack, up to four
    const lone = foe(0, -5);
    const g2 = arena('snik', [lone]);
    const w2 = makeWeapon(WEAPON_BY_ID.blowpipe);
    w2.t = 0;
    step(w2, g2, 0.4);
    check('with one enemy in reach the whole volley goes into it, three doses at once', dosed(g2, w2, lone) === 3, `${dosed(g2, w2, lone)} doses`);
    step(w2, g2, 1.2);
    check('and no more than four stack', dosed(g2, w2, lone) === 4, `${dosed(g2, w2, lone)} doses`);

    const g3 = arena('snik', [foe(0, -5), foe(4, -5), foe(-4, -5), foe(0, -9), foe(5, -9)]);
    g3.stats.count = 2;
    const more = darts(g3);
    const w3 = makeWeapon(WEAPON_BY_ID.blowpipe);
    w3.t = 0;
    step(w3, g3, 0.4);
    check('extra projectiles add darts to the volley', more.length === 5, `${more.length} darts`);

    const empty = arena('snik', [foe(0, -30)]);
    const none = darts(empty);
    const w4 = makeWeapon(WEAPON_BY_ID.blowpipe);
    w4.t = 0;
    step(w4, empty, 0.5);
    check('with nothing in reach no dart is spat', none.length === 0 && empty.hits.length === 0);

    // Blightspitter: whatever dies with poison in it bursts in a cloud that poisons what is round it
    const sick = foe(0, -6);
    const by = foe(1.5, -6.5);
    const off = foe(6, -6);
    const g5 = arena('snik', [sick, by, off]);
    const w5 = makeWeapon(WEAPON_BY_ID.blowpipe);
    evolveWeapon(w5, { flags: {} });
    w5.t = 0;
    w5.def.update(w5, g5, 1 / 60);
    w5.tg = [sick];
    w5.queue = 1;
    step(w5, g5, 0.3);
    w5.t = 99;
    check('Blightspitter', weaponName(w5) === 'Blightspitter' && dosed(g5, w5, sick) >= 1 && dosed(g5, w5, by) === 0);
    sick.alive = false;
    step(w5, g5, 1 / 60);
    check('whatever dies poisoned bursts in a cloud that poisons what is close, and only that', dosed(g5, w5, by) === 1 && dosed(g5, w5, off) === 0);

    g.world = { ...g.world };
    w.def.update(w, g, 1 / 60);
    check('a new stage starts with no poison in anything', near.every((e) => dosed(g, w, e) === 0));
  }

  // Hog Launch: Snik is bucked up into the air, rains darts on everything below, and crashes back down
  {
    const crowd = [];
    for (let i = 0; i < 24; i++) crowd.push(foe(Math.cos(i * 0.9) * (3 + (i % 6) * 1.6), Math.sin(i * 0.9) * (3 + (i % 6) * 1.6)));
    const close = foe(0.5, -1.5);
    const away = foe(30, 0);
    const g = arena('snik', [...crowd, close, away]);
    const knocks = [];
    const hit = g.hitEnemy;
    g.hitEnemy = function (e, dmg, w, kx, kz, knock) {
      if (knock >= 5) knocks.push(e);
      return hit.call(this, e, dmg, w);
    };
    const ab = makeAbility('hoglaunch');
    g.ability = ab;
    check('the ability is ready to launch him', ab.def.use(g, ab) !== false && ab.flying && ab.perch === 0);
    check('and cannot launch him again while he is up', ab.def.use(g, ab) === false);
    let top = 0;
    let spit = null;
    const w = makeWeapon(WEAPON_BY_ID.blowpipe);
    const play = (secs) => {
      for (let t = 0; t < secs && ab.t > 0; t += 1 / 60) {
        ab.t -= 1 / 60;
        ab.def.tick(g, ab, 1 / 60);
        g.proj.update(1 / 60);
        top = Math.max(top, ab.perch);
        if (ab.perch > 3.5 && !spit) {
          // Spit Darts goes on spitting from up there
          const spawn = g.proj.spawn.bind(g.proj);
          g.proj.spawn = (o) => {
            if (o.weapon === w) spit = { y: o.y, perch: ab.perch };
            return spawn(o);
          };
          w.t = 0;
          w.def.update(w, g, 1 / 60);
          g.proj.spawn = spawn;
        }
      }
    };
    play(1);
    let drawn = 0;
    ab.def.draw(g, ab, { add: () => drawn++ });
    check('Tusk bucks him nearly four metres up, and the rain is marked on the ground', top > 3.7 && drawn === 1, `${top.toFixed(2)} m`);
    check('Spit Darts spits from up there too', spit && Math.abs(spit.y - MOUTH - spit.perch) < 1e-9 && spit.perch > 3.5, spit ? `from ${spit.y.toFixed(2)} m` : 'no dart');
    play(3);
    const missed = crowd.filter((e) => !on(g, e).some((h) => h.w === ab.stat));
    check('up there he rains darts on every enemy below, and on nothing out of reach', !missed.length && !on(g, away).length, `${missed.length} of ${crowd.length} missed`);
    check('then he crashes back into the saddle and throws back what is close', !ab.flying && ab.perch === 0 && knocks.includes(close) && !knocks.includes(away), `${knocks.length} thrown back`);
    check('the poison of his rain is still at work after he lands', ab.t > 0 && crowd.some((e) => dosed(g, ab, e) > 0));
    play(6);
    check('and wears off in the end', ab.t <= 0 && crowd.every((e) => dosed(g, ab, e) === 0) && ab.stat.dealt > 0);
    check('he can be launched again', ab.def.use(g, ab) !== false);
  }

  // Tusk's charge: faster than 14 m/s the boar gores whatever is in a lane just ahead of him
  {
    const ahead = foe(0, -1.5);
    const edge = foe(0.95, -1.2); // only its side in the lane
    const far = foe(0, -3.2);
    const behind = foe(0, 1.4);
    const beside = foe(1.8, 0);
    const above = foe(0, -1.2, { y: 2.2 });
    const boss = foe(-0.4, -1.4, { boss: true, r: 1.2, h: 3 });
    const all = [ahead, edge, far, behind, beside, above, boss];
    for (const e of all) e.atkCd = 0;
    const g = arena('snik', all);
    g.goreStat = goreRecord();
    const knocks = new Map();
    const hit = g.hitEnemy;
    g.hitEnemy = function (e, dmg, w, kx, kz, knock) {
      knocks.set(e, { kx, kz, knock });
      return hit.call(this, e, dmg, w);
    };
    g.pc.state = 'RUN';
    const at = (vx, vz, state = 'RUN') => {
      g.pc.vel = { x: vx, y: 0, z: vz };
      g.pc.state = state;
      g.hits.length = 0;
      knocks.clear();
      return gore(g);
    };
    check('running at 13 m/s, or at 14, his tusks do nothing', at(0, -13) === 0 && at(0, -14) === 0 && !g.hits.length);
    at(0, -16);
    const gored = new Set(g.hits.map((h) => h.e));
    check('faster, they gore what is just ahead of him, the boss too, and nothing behind, beside, beyond or over him', gored.size === 3 && gored.has(ahead) && gored.has(edge) && gored.has(boss), all.map((e, i) => (gored.has(e) ? i : '')).join(''));
    const dmg = 20 * (1 + GORE.level) * (16 / 14);
    check('a gore does his gore damage, grown with his level, and more the faster he goes', g.hits.every((h) => Math.abs(h.dmg - dmg) < 1e-9 && h.w === g.goreStat), `${g.hits[0] && g.hits[0].dmg.toFixed(2)} of ${dmg.toFixed(2)}`);
    const k = knocks.get(edge);
    check('the gored are thrown aside, each to its own side of his line', k && k.knock === GORE.knock && k.kx > 0.5 && k.kz < 0 && knocks.get(boss).kx < 0, k ? `${k.kx.toFixed(2)}, ${k.kz.toFixed(2)}` : 'not thrown');
    check('and are too dazed to hit back for a moment, all but the boss', ahead.atkCd === GORE.daze && edge.atkCd === GORE.daze && boss.atkCd === 0);
    check('the same pass does not gore them twice', at(0, -20) === 0);
    g.time += GORE.again + 0.01;
    check('a moment later it can', at(0, -20) === 3);
    g.time += 1;
    check('going back toward the camera on foot, he backs up and his tusks do nothing', at(0, 16) === 0 && !goring(g.pc, g.cam.yaw));
    g.time += 1;
    const turned = at(0, 16, 'AIR');
    check('in the air he turns round, and gores what is behind', turned === 1 && g.hits[0].e === behind && goring(g.pc, g.cam.yaw));
    g.time += 1;
    g.stats = computeStats(runOf('shank'));
    check('a hero without the stat gores nothing at any speed', at(0, -30) === 0);
  }
}

// ---------------------------------------------------------------- golden statues
{
  const THREE = await import('three');
  const { Interactables, STATUE } = await import('../src/objects.js');
  const { STATUE_BUFFS, STATUE_BY_ID, statueBuff } = await import('../src/data.js');
  const { World } = await import('../src/world.js');
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const base = baseStats();

  check('every statue buff names a real stat and has an icon', STATUE_BUFFS.every((b) => b.stat in base && hasIcon(b.icon)) && new Set(STATUE_BUFFS.map((b) => b.id)).size === STATUE_BUFFS.length);
  // a sweep of rolls across [0, 1): every buff turns up, as often as its weight says
  const seen = {};
  const N = 12000;
  for (let i = 0; i < N; i++) {
    const b = statueBuff((i + 0.5) / N);
    seen[b.id] = (seen[b.id] || 0) + 1;
  }
  const weights = STATUE_BUFFS.reduce((n, b) => n + b.weight, 0);
  check('each statue buff turns up as often as its weight says', STATUE_BUFFS.every((b) => Math.abs((seen[b.id] || 0) / N - b.weight / weights) < 0.001), JSON.stringify(seen));
  check('damage, attack speed, move speed and max HP come up twice as often as the rest', ['damage', 'attackSpeed', 'moveSpeed', 'health'].every((id) => STATUE_BY_ID[id].weight === 2 * STATUE_BY_ID.crit.weight));
  check('a roll out of range still finds a buff', [-1, 0, 1, 2, NaN, undefined].every((r) => STATUE_BUFFS.includes(statueBuff(r))));

  // the stat sheet
  const plain = computeStats(runOf('shank', { level: 5 }));
  const got = computeStats(runOf('shank', { level: 5, statues: { damage: 3, attackSpeed: 2, moveSpeed: 1, health: 4, crit: 1, ability: 5, size: 1, xp: 2 } }));
  check('each statue is worth 1% of its stat', near(got.damage, plain.damage + 0.03) && near(got.attackSpeed, plain.attackSpeed + 0.02) && near(got.moveSpeed, plain.moveSpeed + 0.01) && near(got.crit, plain.crit + 0.01) && near(got.size, plain.size + 0.01) && near(got.xp, plain.xp + 0.02) && near(got.abilityCd, plain.abilityCd - 0.05));
  const heart = { def: ITEMS.find((i) => i.id === 'heart'), count: 1 };
  check('max HP statues add a share of max HP, items and tomes counted', near(got.maxHp, plain.maxHp * 1.04) && near(computeStats(runOf('shank', { statues: { health: 2 }, items: [heart] })).maxHp, (120 + 40) * 1.02));
  check('a run with no statues is as it was', computeStats(runOf('shank')).maxHp === 120 && computeStats(runOf('shank', { statues: {} })).maxHp === 120);

  // running into them: a stand-in game around the real Interactables
  const g = { pc: { pos: { x: 0, y: 0, z: 0 } }, downed: false, taken: [], audio: { play() {} }, fx: { burst() {}, ring() {} }, input: { label: (a) => a }, ui: { toast() {} }, takeStatue: (b) => g.taken.push(b.id) };
  const it = new Interactables(g, new THREE.Scene());
  const at = (x, z, y = 0) => {
    Object.assign(g.pc.pos, { x, y, z });
    it.update(1 / 60);
  };
  const low = it.add('statue', 0, 0, 0, { roll: 0.3 });
  const high = it.add('statue', 40, 5, 0, { roll: 0.9 }); // on an arch top, 5 m up
  at(1.7, 0);
  check('a statue a step away is left standing, and asks for no key', !low.used && it.promptFor(low) === null && it.focus !== low && g.taken.length === 0);
  at(STATUE.REACH - 0.2, 0, 0.4);
  check('running into one breaks it for the buff the map rolled', low.used && !low.mesh.parent && g.taken.join() === statueBuff(0.3).id);
  at(0, 0);
  check('and it gives that only once', g.taken.length === 1);
  at(40, 0, 0);
  check('the one on top of an arch is not reached from under it', !high.used);
  g.downed = true;
  at(40, 0, 5);
  check('a downed hero breaks nothing', !high.used);
  g.downed = false;
  it.update(1 / 60);
  check('the one on top is reached on top', high.used && g.taken.join() === [statueBuff(0.3).id, statueBuff(0.9).id].join());
  const loose = it.add('statue', -40, 0, 0);
  at(-40, 0);
  check('one put down with no roll still holds a buff', loose.used && g.taken.length === 3 && !!STATUE_BY_ID[g.taken[2]]);

  // the game's side: the buff counts at once, and the toast says what it was and how much there is
  const had = globalThis.window;
  globalThis.window = { addEventListener() {} };
  const { Game } = await import('../src/main.js');
  globalThis.window = had;
  const game = Object.create(Game.prototype);
  const toasts = [];
  Object.assign(game, { level: 1, run: runOf('shank', { statues: {} }), pc: { mods: {} }, ui: { toast: (t, c, sub) => toasts.push(`${t} | ${sub}`) } });
  game.stats = computeStats(game.run);
  game.hp = 50;
  game.takeStatue(STATUE_BY_ID.health);
  game.takeStatue(STATUE_BY_ID.health);
  game.takeStatue(STATUE_BY_ID.moveSpeed);
  check('a statue raises the stat on the spot, and the health it adds comes filled', game.statuesFound() === 3 && near(game.stats.maxHp, 120 * 1.02) && near(game.pc.mods.speed, 1.01) && near(game.hp, 50 + 120 * 0.02), `hp ${game.hp}`);
  check('its toast says what it gave, and nothing more', toasts[1] === 'Golden statue: +1% max HP | ', toasts[1]);

  // the maps
  const maps = [[7, 0], [977, 1], [31337, 2], [5, 0]].map(([seed, th]) => [new World(seed, th).generate(), new World(seed, th).generate()]);
  const statuesOf = (w) => w.sites.filter((s) => s.type === 'statue');
  check('every map has its golden statues, and a seed always gives the same ones with the same buffs', maps.every(([a, b]) => {
    const sa = statuesOf(a);
    const sb = statuesOf(b);
    return sa.length >= 12 && sa.length === sb.length && sa.every((s, i) => s.x === sb[i].x && s.z === sb[i].z && s.y === sb[i].y && s.roll === sb[i].roll && s.roll >= 0 && s.roll < 1);
  }), maps.map(([a]) => statuesOf(a).length).join(','));
  check('each stands on the ground or a ledge, never in a wall', maps.every(([a]) => statuesOf(a).every((s) => Math.abs(a.surfaceAt(s.x, s.z, s.y + 0.5) - s.y) < 0.05 && !a.pointInBox(s.x, s.y + 0.8, s.z, 0.3))));
  check('some wait on top of the arches', maps.every(([a]) => statuesOf(a).filter((s) => s.y - a.heightAt(s.x, s.z) > 3).length >= 3));
  check('they are spread out', maps.every(([a]) => statuesOf(a).every((s, i, all) => all.every((t, j) => i === j || Math.hypot(s.x - t.x, s.z - t.z) > 8))));
}

// ---------------------------------------------------------------- crit chance past 100% ("overcrit")
{
  // Past 100% a blow crits the crit: every whole 100% is a sure crit, what is left over is the
  // chance of one more, and each crit multiplies the blow by the crit damage again. The real
  // Game's hitEnemy on the shared stand-in game, with the dice fixed so each case is exact.
  const { makeGame } = await import('../tools/lib/headless.mjs');
  const g = await makeGame({ seed: 7 });
  g.startRun('zip');
  g.stats.critDmg = 2.5;
  g.stats.lifesteal = 0;
  const dummy = () => ({ alive: true, hp: 1e12, x: 0, y: 0, z: 0, h: 1, mass: 1, slowT: 0, wardT: 0, kx: 0, kz: 0 });
  const realRandom = Math.random;
  /** One blow of 10 at crit chance `crit` with the die coming up `roll`: what it did and how many times it crit. */
  const blow = (crit, roll) => {
    const e = dummy();
    Math.random = () => roll;
    try {
      const crits = g.hitEnemy(e, 10, null, 0, 0, 0, crit);
      return { dmg: 1e12 - e.hp, crits };
    } finally {
      Math.random = realRandom;
    }
  };
  const is = (b, crits, dmg) => b.crits === crits && Math.abs(b.dmg - dmg) < 1e-6;
  const say = (b) => `${b.crits} crits, ${b.dmg.toFixed(3)} damage`;

  let b = blow(0.5, 0.9);
  check('under 100%, a roll that misses is a plain blow', is(b, 0, 10), say(b));
  b = blow(0.5, 0.1);
  check('and one that lands crits once, for the crit damage', is(b, 1, 25), say(b));
  b = blow(1.15, 0.9);
  check('at 115% every blow crits, even on the worst roll', is(b, 1, 25), say(b));
  b = blow(1.15, 0.1);
  check('and 15% of the time the crit crits too, multiplying again: 10 × 2.5 × 2.5', is(b, 2, 62.5), say(b));
  b = blow(2.15, 0.9);
  check('at 215% every blow crits the crit', is(b, 2, 62.5), say(b));
  b = blow(2.15, 0.1);
  check('and 15% of the time crits that once more: 10 × 2.5³', is(b, 3, 156.25), say(b));
  b = blow(2, 0.999);
  check('at exactly 200% it is always two crits, never a third', is(b, 2, 62.5), say(b));

  // and on real dice, the share of blows at each tier is what the crit chance says
  const tally = (crit, n) => {
    const by = {};
    for (let i = 0; i < n; i++) {
      const c = g.hitEnemy(dummy(), 10, null, 0, 0, 0, crit);
      by[c] = (by[c] || 0) + 1;
    }
    return by;
  };
  const n = 20000;
  const t1 = tally(1.15, n);
  check('over many blows at 115%: none plain, 85% crit once, 15% crit twice', !t1[0] && !t1[3] && Math.abs(t1[2] / n - 0.15) < 0.02, JSON.stringify(t1));
  const t2 = tally(2.15, n);
  check('over many blows at 215%: all crit at least twice, 15% three times', !t2[0] && !t2[1] && !t2[4] && Math.abs(t2[3] / n - 0.15) < 0.02, JSON.stringify(t2));
}

// ---------------------------------------------------------------- the hurt flash
{
  // A blow turns the hero red for a moment. A killing blow turns it on and then ends the run, so the
  // run's own step never runs again to turn it off: the title screen must not keep the hero red.
  // The real Game's hurtPlayer, die, toTitle and sync, on the shared stand-in game.
  const { makeGame, sink, noop } = await import('../tools/lib/headless.mjs');
  const { Game } = await import('../src/main.js');
  const g = await makeGame({ seed: 7 });
  g.startRun('zip');
  g.state = 'play';
  let red = null;
  g.model = sink({ flash: (on) => (red = on) });
  // what sync draws into is not under test
  Object.assign(g, { camera: sink(), builder: sink(), post: { fx: {} }, fx: sink({ batch: sink() }), titleShot: noop, lay: noop, syncGhost: noop });
  g.cam.update = noop;
  g.enemies.draw = g.enemies.render = noop;
  const frame = () => Game.prototype.sync.call(g, 1 / 60);

  g.hp = 1;
  g.hurtPlayer(50, null);
  frame();
  check('a killing blow ends the run with the hero red', g.state === 'dead' && red === true, `state ${g.state}, red ${red}`);
  g.toTitle();
  frame();
  check('and back on the title screen the hero is not red any more', g.state === 'title' && red === false, `state ${g.state}, red ${red}`);
}

done();
