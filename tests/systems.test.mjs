// Headless checks for the systems that are plain data and logic: permanent upgrades, hero unlocks,
// weapon evolutions, the stat sheet, key bindings, the practice course and the card tray's queue.
// Run with: npm test

import { META_UPGRADES, metaCost, metaSpent, defaultMeta, normalizeMeta, metaStats, metaPerks, buyUpgrade, refundAll, shardsFor, heroUnlocked, unlockByFeats, buyHero } from '../src/meta.js';
import { CHARACTERS, CHARACTER_BY_ID, TOMES, TOME_BY_ID, ITEMS, computeStats, baseStats, xpForLevel } from '../src/data.js';
import { WEAPONS, WEAPON_BY_ID, EVOLUTIONS, EVO_LEVEL, makeWeapon, canEvolve, evolveWeapon, weaponName } from '../src/weapons.js';
import { ABILITIES, makeAbility } from '../src/abilities.js';
import { ACTIONS, Input, defaultBinds, normalizeBinds, isCloseChord } from '../src/input.js';
import { hasIcon } from '../src/icons.js';
import { makePracticeWorld } from '../src/world.js';
import { PlayerController } from '../src/player.js';
import { GAME } from '../src/config.js';
import { mulberry32 } from '../src/util.js';

let failed = 0;
const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failed++;
}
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
  check('bought stats reach the stat sheet', computeStats(runOf('rook', { meta: metaStats(m) })).maxHp === computeStats(runOf('rook')).maxHp + hide.per * hide.max);
  buyUpgrade(m, 'reroll');
  check('perks are reported', metaPerks(m).rerolls === 1 && metaPerks(m).revives === 0);
  const before = m.shards;
  const back = refundAll(m);
  check('refund returns every shard', m.shards === 1000 && back === 1000 - before && !Object.keys(m.up).length, `back ${back}`);

  const dirty = normalizeMeta({ shards: -5, earned: 'x', up: { hide: 99, bogus: 3, edge: 2.7 }, heroes: ['nyx', 'nobody', 'rook'] });
  check('a damaged save is cleaned', dirty.shards === 0 && dirty.up.hide === hide.max && dirty.up.edge === 2 && !('bogus' in dirty.up) && dirty.heroes.includes('nyx') && !dirty.heroes.includes('nobody'), JSON.stringify(dirty));
  check('a missing save gives the defaults', JSON.stringify(normalizeMeta(null)) === JSON.stringify(defaultMeta()));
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
  check('three heroes start locked, five open', locked.length === 3 && m.heroes.length === 5, `${locked.length} locked, ${m.heroes.length} open`);
  check('locked heroes are locked', locked.every((c) => !heroUnlocked(m, c)) && heroUnlocked(m, CHARACTER_BY_ID.rook));
  check('a hero costs shards', !buyHero(m, CHARACTER_BY_ID.dusty));
  m.shards = CHARACTER_BY_ID.dusty.unlock.cost;
  check('a hero can be bought once', buyHero(m, CHARACTER_BY_ID.dusty) && m.shards === 0 && heroUnlocked(m, CHARACTER_BY_ID.dusty) && !buyHero(m, CHARACTER_BY_ID.dusty));
  check('an open hero cannot be bought', !buyHero(m, CHARACTER_BY_ID.rook));
  const none = unlockByFeats(m, { runs: 3, bestLevel: 12, bestKills: 300, bosses: 0, wins: 0 });
  check('no deed, no unlock', none.length === 0);
  const got = unlockByFeats(m, { runs: 9, bestLevel: 31, bestKills: 900, bosses: 2, wins: 1 }).map((c) => c.id);
  check('deeds unlock the rest for free', got.join() === 'kiln,nyx' && m.shards === 0, got.join());
  check('a deed is only announced once', unlockByFeats(m, { bestLevel: 99, bosses: 9, wins: 9 }).length === 0);

  const bad = CHARACTERS.filter((c) => !WEAPON_BY_ID[c.weapon] || !ABILITIES[c.ability]).map((c) => c.id);
  check('every hero has a real weapon and ability', !bad.length, bad.join(','));
  const used = new Set(CHARACTERS.map((c) => c.ability));
  check('no two heroes share an ability', used.size === CHARACTERS.length);
  const noIcon = Object.keys(ABILITIES).filter((id) => !hasIcon(id));
  check('every ability has an icon', !noIcon.length, noIcon.join(','));
  const ab = makeAbility('blink');
  check('a fresh ability is ready', ab.def === ABILITIES.blink && ab.cd === 0 && ab.stat.dealt === 0);
  const stats = CHARACTERS.map((c) => computeStats(runOf(c.id, { level: 40 })));
  check('every hero has a finite stat sheet at level 40', stats.every((s) => Object.values(s).every((v) => typeof v !== 'number' || Number.isFinite(v))));
}

// ---------------------------------------------------------------- evolutions
{
  const missing = WEAPONS.filter((w) => !EVOLUTIONS[w.id]).map((w) => w.id);
  check('every weapon has an evolution', !missing.length, missing.join(','));
  const noTome = Object.entries(EVOLUTIONS).filter(([, e]) => !TOME_BY_ID[e.tome]).map(([id]) => id);
  check('every evolution names a real tome', !noTome.length, noTome.join(','));
  const noWeapon = Object.keys(EVOLUTIONS).filter((id) => !WEAPON_BY_ID[id]);
  check('every evolution belongs to a real weapon', !noWeapon.length, noWeapon.join(','));
  const tomes = Object.values(EVOLUTIONS).map((e) => e.tome);
  check('no two evolutions want the same tome', new Set(tomes).size === tomes.length);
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
  const s = computeStats(runOf('rook', { items: [{ def: ITEMS.find((i) => i.id === 'battery'), count: 9 }] }));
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
  const ch = CHARACTER_BY_ID.rook;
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
    run: runOf('rook', { weapons: [makeWeapon(WEAPON_BY_ID[ch.weapon])], boons: Object.fromEntries(Object.keys(baseStats()).map((k) => [k, 0])), banished: new Set(), rerolls: 1, banishes: 1, flags: {} }),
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
  check('they come up in the order they arrived', g.pendingLevels === 0 && ui.tray && ui.tray.title === 'SHRINE CHARGED' && g.offersWaiting() === 1);
  ui.tray.onPick(1);
  check('a boon is taken from the tray', Object.values(g.run.boons).reduce((a, v) => a + v, 0) > boonsBefore && ui.tray && ui.tray.title === 'PRIZE CHEST' && g.offersWaiting() === 0);
  ui.tray.onPick(2);
  check('the tray closes when nothing is left', g.run.items.length === 1 && ui.tray === null && g.offers.length === 0 && g.state === 'play');
  g.offerItems('Prize chest', 3, 1);
  check('a chest opened with the tray empty shows its cards at once', ui.tray && ui.tray.title === 'PRIZE CHEST');
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
