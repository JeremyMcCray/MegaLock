// Headless checks for seeded runs: seeds, the dice and maps a seed fixes, the score, challenge
// codes made and read, the boards in the save, and whole seeded runs played on the real Game
// methods by two stand-in games that pass a code from one to the other. No page, no renderer.
// Run with: npm test

import {
  SEED_MAX,
  NAME_MAX,
  SCORE,
  cleanSeed,
  cleanName,
  randomSeed,
  seedNumber,
  makeSeedRun,
  seedDice,
  seedWorld,
  clockBonus,
  scoreOf,
  encodeChallenge,
  decodeChallenge,
  challengeFile,
  challengeFileName,
  resultText,
  boardKey,
  defaultSeeded,
  normalizeSeeded,
  boardFor,
  recordResult,
  addRival,
  boardRows,
  ladderOf,
  nextRung,
  recentBoards,
} from '../src/seeded.js';
import { Versus } from '../src/versus.js';
import { GAME, THREAT } from '../src/config.js';
import { Enemies, Director } from '../src/enemies.js';
import { Projectiles, Zones } from '../src/combat.js';
import { Pickups } from '../src/objects.js';
import { PlayerController } from '../src/player.js';
import { makeTestWorld, THEMES } from '../src/world.js';
import { CHARACTERS, CHARACTER_BY_ID, LOADOUTS, baseStats, computeStats } from '../src/data.js';
import { defaultMeta, buyUpgrade } from '../src/meta.js';
import { newCheats } from '../src/dev.js';
import { SpatialHash, mulberry32 } from '../src/util.js';
import { suite } from '../tools/lib/suite.mjs';

const hadWindow = globalThis.window;
globalThis.window = { addEventListener() {} }; // main.js waits for the page before it starts
const { Game } = await import('../src/main.js');
globalThis.window = hadWindow;

const { check, done } = suite();
const throws = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.message || 'threw';
  }
  return '';
};

// ---------------------------------------------------------------- seeds
{
  check('a seed is capital letters and digits', cleanSeed(' pizza-42! ') === 'PIZZA42' && cleanSeed(null) === '' && cleanSeed('x'.repeat(40)).length === SEED_MAX);
  check('a name is cleaned the same way', cleanName('Jo Ann_7') === 'JOANN7' && cleanName('y'.repeat(40)).length === NAME_MAX);
  const made = randomSeed(mulberry32(5));
  check('a made-up seed is six letters that are hard to mishear', /^[A-HJ-NP-Z2-9]{6}$/.test(made) && cleanSeed(made) === made, made);
  check('the same dice make the same seed', randomSeed(mulberry32(5)) === made && randomSeed(mulberry32(6)) !== made);
  check('a seed is read the same however it is typed', seedNumber('pizza') === seedNumber('PIZZA') && seedNumber(' Piz-za ') === seedNumber('PIZZA'));
  check('another seed is another number', seedNumber('PIZZA') !== seedNumber('PIZZB') && seedNumber('A') !== seedNumber('AA'));
  const sr = makeSeedRun({ seed: 'pizza', hero: 'dusty', threat: 3 });
  check('a seeded run keeps what it was started with', sr.seed === 'PIZZA' && sr.hero === 'dusty' && sr.threat === 3 && sr.bonus === 0);
  const loose = makeSeedRun({ seed: '', hero: 'nobody', threat: 99 });
  check('an empty seed is given one, a bad hero or threat is put right', loose.seed.length === 6 && loose.hero === CHARACTERS[0].id && loose.threat === THREAT.length - 1);
}

// ---------------------------------------------------------------- the dice and maps a seed fixes
{
  const a = makeSeedRun({ seed: 'PIZZA', hero: 'zip', threat: 1 });
  const b = makeSeedRun({ seed: 'pizza', hero: 'zip', threat: 1 });
  const c = makeSeedRun({ seed: 'PASTA', hero: 'zip', threat: 1 });
  const roll = (sr, kind) => {
    const r = seedDice(sr, kind);
    return [r(), r(), r.int(0, 99)].join();
  };
  const a1 = roll(a, 'level2');
  check('the same seed rolls the same dice', a1 === roll(b, 'level2') && roll(a, 'boon') === roll(b, 'boon') && roll(a, 'shop') === roll(b, 'shop'));
  check('another seed rolls others', a1 !== roll(c, 'level2'));
  const again = roll(a, 'level2');
  check('a reroll draws fresh dice, the same for everybody on the seed', again !== a1 && again === roll(b, 'level2'));
  check('each kind of offer has its own dice', roll(makeSeedRun({ seed: 'PIZZA' }), 'boon') !== roll(makeSeedRun({ seed: 'PIZZA' }), 'prize'));
  // the hero and the threat name the board, not the dice
  check('the dice do not depend on the hero or the threat', roll(makeSeedRun({ seed: 'PIZZA', hero: 'dusty', threat: 4 }), 'level2') === a1);

  const wa = seedWorld(a, 0);
  const wb = seedWorld(b, 0);
  const same = wa.seed === wb.seed && wa.sites.length === wb.sites.length && wa.sites.every((s, i) => s.type === wb.sites[i].type && s.x === wb.sites[i].x && s.z === wb.sites[i].z) && wa.heightAt(31, -47) === wb.heightAt(31, -47);
  check('the same seed builds the same map', same, `${wa.sites.length} sites`);
  check('another seed builds another', seedWorld(c, 0).seed !== wa.seed);
  const w1 = seedWorld(a, 1);
  const w2 = seedWorld(a, 2);
  check('the three stages are three themes', new Set([wa.theme, w1.theme, w2.theme]).size === 3 && wa.theme === THEMES[0]);
  const w3 = seedWorld(a, 3);
  check('a loop comes back to the first theme on a new map', w3.theme === wa.theme && w3.seed !== wa.seed);
  check('a seeded map has a boss gate', [wa, w1, w2].every((w) => w.sites.some((s) => s.type === 'gate')));
  // the same streams a Seed Race draws: a match seed and a seeded run are not the same thing by accident
  const v = new Versus({});
  v.seed = a.n;
  const r = v.dice('level2');
  check('a seeded run and a match with the same number roll alike', [r(), r(), r.int(0, 99)].join() === a1);
}

// ---------------------------------------------------------------- the score
{
  check('a second is worth points until the stage timer is out', clockBonus(0) === GAME.STAGE_TIME * SCORE.CLOCK && clockBonus(GAME.STAGE_TIME - 1) === SCORE.CLOCK && clockBonus(GAME.STAGE_TIME) === 0 && clockBonus(GAME.STAGE_TIME + 90) === 0);
  check('a part of a second left still counts', clockBonus(GAME.STAGE_TIME - 0.4) === SCORE.CLOCK);
  check('a fresh run scores nothing', scoreOf({ kills: 0, level: 1, bosses: 0, bonus: 0 }) === 0);
  check('kills, levels, bosses and the clock add up', scoreOf({ kills: 12, level: 4, bosses: 1, bonus: 640 }) === 12 * SCORE.KILL + 3 * SCORE.LEVEL + SCORE.BOSS + 640);
  const two = scoreOf({ kills: 0, level: 1, bosses: THEMES.length - 1, bonus: 0 });
  const three = scoreOf({ kills: 0, level: 1, bosses: THEMES.length, bonus: 0 });
  const four = scoreOf({ kills: 0, level: 1, bosses: THEMES.length + 1, bonus: 0 });
  check('the third boss pays the win, once', three - two === SCORE.BOSS + SCORE.WIN && four - three === SCORE.BOSS);
  let falls = false;
  const rnd = mulberry32(9);
  const run = { kills: 0, level: 1, bosses: 0, bonus: 0 };
  let last = 0;
  for (let i = 0; i < 400; i++) {
    const k = rnd.pick(['kills', 'level', 'bosses', 'bonus']);
    run[k] += k === 'bonus' ? rnd.int(0, 900) : rnd.int(0, 3);
    const s = scoreOf(run);
    if (s < last) falls = true;
    last = s;
  }
  check('a score never goes down as a run goes on', !falls);
  check('a damaged number scores as nothing', scoreOf({ kills: 'x', level: undefined, bosses: -2, bonus: NaN }) === 0);
}

// ---------------------------------------------------------------- challenge codes
{
  const c = { seed: 'PIZZA', hero: 'dusty', loadout: '', threat: 2, score: 48210, level: 23, kills: 1840, bosses: 2, secs: 754, name: 'Keems' };
  const code = encodeChallenge(c);
  const back = decodeChallenge(code);
  check('a code is short and plain', /^ML1(-[A-Z0-9]+){10}$/.test(code) && code.length < 64, code);
  check('a code reads back as what went in', JSON.stringify(back) === JSON.stringify({ ...c, name: 'KEEMS' }), JSON.stringify(back));
  let all = true;
  for (const ch of CHARACTERS) for (let t = 0; t < THREAT.length; t++) {
    const d = decodeChallenge(encodeChallenge({ ...c, hero: ch.id, threat: t }));
    if (d.hero !== ch.id || d.threat !== t) all = false;
  }
  check('every hero and every threat level goes through a code', all);
  const big = { ...c, seed: 'Z'.repeat(SEED_MAX), name: '9'.repeat(NAME_MAX), score: 987654321, level: 999, kills: 2500000, bosses: 400, secs: 360000 };
  check('long seeds and big numbers go through', JSON.stringify(decodeChallenge(encodeChallenge(big))) === JSON.stringify(big));
  const bare = decodeChallenge(encodeChallenge({ seed: 'PIZZA', hero: 'zip', threat: 1, name: '' }));
  check('a code can carry the seed alone', bare.score === 0 && bare.seed === 'PIZZA' && bare.name === 'PLAYER', JSON.stringify(bare));

  check('small letters and spaces around it are forgiven', decodeChallenge(`  ${code.toLowerCase()}\n`).score === c.score);
  check('a code is found in the message it came in', decodeChallenge(`beat this lol: ${code}. good luck`).score === c.score);
  check('a chat program\'s long dashes are forgiven', decodeChallenge(code.replace(/-/g, '–')).score === c.score);
  check('a code broken across lines is put back together', decodeChallenge(code.slice(0, 14) + '\r\n' + code.slice(14)).score === c.score);
  const file = challengeFile(c);
  check('a saved challenge file reads back', JSON.stringify(decodeChallenge(file)) === JSON.stringify(back) && file.includes('KEEMS scored 48,210') && file.includes('Dusty') && file.includes(THREAT[2].name));
  check('the file of a seed alone says so', challengeFile({ ...c, score: 0 }).includes('KEEMS sends seed PIZZA') && decodeChallenge(challengeFile({ ...c, score: 0, level: 1, kills: 0, bosses: 0, secs: 0 })).score === 0);
  check('the file gets a name of its own', challengeFileName(c) === 'megalock-pizza-keems-48210.txt' && challengeFileName({ ...c, score: 0, name: '' }) === 'megalock-pizza-player.txt');
  check('a result is put in words', resultText(c) === 'level 23 · 1,840 kills · 2 bosses · 12:34' && resultText({ level: 2, kills: 1, bosses: 1, secs: 5 }) === 'level 2 · 1 kill · 1 boss · 0:05');

  // every single wrong character is caught
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let slipped = 0;
  let tried = 0;
  for (let i = 4; i < code.length; i++) {
    if (code[i] === '-') continue;
    for (const l of letters) {
      if (l === code[i]) continue;
      tried++;
      if (!throws(() => decodeChallenge(code.slice(0, i) + l + code.slice(i + 1)))) slipped++;
    }
  }
  check('one wrong character anywhere is caught', slipped === 0, `${slipped} of ${tried} slipped through`);
  check('a cut-off code is refused', !!throws(() => decodeChallenge(code.slice(0, -3))) && !!throws(() => decodeChallenge(code.slice(0, 20))));
  const wrong = throws(() => decodeChallenge(code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A')));
  const junk = throws(() => decodeChallenge('hello there'));
  check('a mistake and a stranger are told apart', /mistake/.test(wrong) && /not a challenge code/.test(junk) && !!throws(() => decodeChallenge('')) && !!throws(() => decodeChallenge(null)), `${wrong} | ${junk}`);
  // a code for a hero that is not in this game: right check, unknown hero
  const body = code.split('-');
  check('the code names its parts in order', body[1] === 'PIZZA' && body[2] === 'DUSTY' && body[3] === '2' && body[9] === 'KEEMS');

  // a loadout goes after the hero, with a dot; the hero's own way has none, as codes did before loadouts
  const lo = { ...c, hero: 'kai', loadout: 'undertow', name: 'KEEMS' };
  const loCode = encodeChallenge(lo);
  check('a loadout rides in the hero part of a code', loCode.split('-')[2] === 'KAI.UNDERTOW' && JSON.stringify(decodeChallenge(loCode)) === JSON.stringify(lo), loCode);
  let every = true;
  for (const ch of CHARACTERS) for (const l of LOADOUTS[ch.id] || []) {
    const d = decodeChallenge(encodeChallenge({ ...c, hero: ch.id, loadout: l.id }));
    if (d.hero !== ch.id || d.loadout !== l.id) every = false;
  }
  check('every loadout of every hero goes through a code', every);
  check('a loadout the hero does not have is left out of the code', encodeChallenge({ ...c, hero: 'zip', loadout: 'undertow' }).split('-')[2] === 'ZIP');
  let slips = 0;
  for (let i = 4; i < loCode.length; i++) if (loCode[i] !== '-' && !throws(() => decodeChallenge(loCode.slice(0, i) + (loCode[i] === 'A' ? 'B' : 'A') + loCode.slice(i + 1)))) slips++;
  check('a wrong character in a loadout code is caught too', slips === 0, `${slips} slipped through`);
  check('its file names the loadout', challengeFile(lo).includes('as Kai Frost (Tide Caller)'));
}

// ---------------------------------------------------------------- boards
{
  const store = defaultSeeded();
  const sr = makeSeedRun({ seed: 'PIZZA', hero: 'zip', threat: 1 });
  const res = (score, extra = {}) => ({ score, level: 5, kills: 100, bosses: 0, secs: 200, ...extra });
  check('a seed nobody has played has no board', boardFor(store, sr) === null && boardRows(null).length === 0 && ladderOf(null).length === 0);
  const first = recordResult(store, sr, res(3000), 10);
  const b = boardFor(store, sr);
  check('a first score is a best with nothing before it', first.best && first.before === null && b.mine.score === 3000 && b.runs === 1 && b.at === 10);
  const more = recordResult(store, sr, res(4500), 11);
  check('the same run reporting again is counted once and keeps its higher score', more.best && more.before === null && b.mine.score === 4500 && b.runs === 1);
  const sr2 = makeSeedRun(sr);
  const worse = recordResult(store, sr2, res(2000), 12);
  check('a worse run leaves the best alone', !worse.best && worse.before === 4500 && b.mine.score === 4500 && b.runs === 2);
  const better = recordResult(store, makeSeedRun(sr), res(9000, { level: 12 }), 13);
  check('a better run takes its place', better.best && better.before === 4500 && b.mine.score === 9000 && b.mine.level === 12 && b.runs === 3);
  check('the last seed played is remembered', store.last.seed === 'PIZZA' && store.last.hero === 'zip' && store.last.threat === 1);
  check('hero and threat make another board', boardFor(store, { seed: 'PIZZA', hero: 'dusty', threat: 1 }) === null && boardFor(store, { seed: 'PIZZA', hero: 'zip', threat: 2 }) === null && boardKey('PIZZA', 'zip', 1) !== boardKey('PIZZA', 'zip', 2));
  check('and so does a loadout', boardFor(store, { seed: 'PIZZA', hero: 'zip', loadout: 'wired', threat: 1 }) === null && boardKey('PIZZA', 'zip', 1, 'wired') !== boardKey('PIZZA', 'zip', 1));
  check('the hero’s own way keeps the key its boards had before loadouts', boardKey('PIZZA', 'zip', 1) === 'PIZZA.zip.1' && boardFor(store, { seed: 'PIZZA', hero: 'zip', loadout: '', threat: 1 }) === b && boardFor(store, { seed: 'PIZZA', hero: 'zip', threat: 1 }) === b);
  const wired = recordResult(store, makeSeedRun({ seed: 'PIZZA', hero: 'zip', loadout: 'wired', threat: 1 }), res(700), 13);
  const wb = boardFor(store, { seed: 'PIZZA', hero: 'zip', loadout: 'wired', threat: 1 });
  check('a loadout’s score goes on a board of its own', wired.best && wb && wb !== b && wb.mine.score === 700 && wb.loadout === 'wired' && b.mine.score === 9000 && store.last.loadout === 'wired');
  check('a seeded run in a loadout the hero does not have is played its own way', makeSeedRun({ seed: 'PIZZA', hero: 'zip', loadout: 'undertow' }).loadout === '' && makeSeedRun({ seed: 'PIZZA', hero: 'kai', loadout: 'undertow' }).loadout === 'undertow');
  recordResult(store, sr, res(1), 13); // the last played is the hero's own way again

  addRival(store, { ...sr, ...res(12000), name: 'JO' }, 14);
  addRival(store, { ...sr, ...res(5000), name: 'SAM' }, 15);
  check('a code puts a rival on the board', b.rivals.length === 2 && b.rivals[0].name === 'JO' && b.at === 15);
  addRival(store, { ...sr, ...res(4000), name: 'JO' }, 16);
  check('a lower score from the same player changes nothing', b.rivals.length === 2 && b.rivals[0].score === 12000);
  addRival(store, { ...sr, ...res(15000), name: 'jo' }, 17);
  check('a higher one replaces it', b.rivals.length === 2 && b.rivals[0].score === 15000 && b.rivals[0].name === 'JO');
  addRival(store, { ...sr, score: 0, level: 1, kills: 0, bosses: 0, secs: 0, name: 'MAX' }, 18);
  check('a code with no score adds no line', b.rivals.length === 2);
  const fresh = addRival(store, { seed: 'TACO', hero: 'zip', threat: 0, score: 0, level: 1, kills: 0, bosses: 0, secs: 0, name: 'MAX' }, 19);
  check('but it does open the board', fresh === boardFor(store, { seed: 'TACO', hero: 'zip', threat: 0 }) && fresh.rivals.length === 0 && fresh.mine === null);

  const rows = boardRows(b, 'keems');
  check('the board lists everybody, best first', rows.map((r) => r.name).join() === 'JO,KEEMS,SAM' && rows[1].me && !rows[0].me && rows[1].score === 9000);
  check('with no name the player is YOU', boardRows(b, '').find((r) => r.me).name === 'YOU');
  const ladder = ladderOf(b);
  check('the ladder is the same scores, lowest first', ladder.map((r) => r.score).join() === '5000,9000,15000' && ladder[1].me && ladder[1].name === 'YOUR BEST');
  check('the next rung is the lowest score not yet passed', nextRung(ladder, 0).name === 'SAM' && nextRung(ladder, 5000).name === 'SAM' && nextRung(ladder, 5001).name === 'YOUR BEST' && nextRung(ladder, 9001).name === 'JO' && nextRung(ladder, 15001) === null && nextRung([], 0) === null);

  for (let i = 0; i < 12; i++) addRival(store, { ...sr, ...res(100 + i), name: 'P' + i }, 20);
  check('a board keeps its best few rivals', b.rivals.length === 8 && b.rivals[0].name === 'JO' && b.rivals.every((r) => r.score >= 100 + 6));

  const many = defaultSeeded();
  for (let i = 0; i < 60; i++) recordResult(many, makeSeedRun({ seed: 'S' + i, hero: 'zip', threat: 1 }), res(i), i);
  const kept = recentBoards(many);
  check('old boards make room for new ones', kept.length === 40 && kept[0].seed === 'S59' && kept[39].seed === 'S20' && !boardFor(many, { seed: 'S3', hero: 'zip', threat: 1 }));

  const round = normalizeSeeded(JSON.parse(JSON.stringify(store)));
  check('the boards survive the save', JSON.stringify(round) === JSON.stringify(store));
  const dirty = normalizeSeeded({
    name: 'jo ann!',
    last: { seed: 'ok', hero: 'nobody', threat: 1 },
    boards: {
      junk: 7,
      gone: { seed: 'A', hero: 'nobody', threat: 1, mine: res(5) },
      lost: { seed: 'BB', hero: 'zip', loadout: 'nothing', threat: 99, mine: res(50) },
      odd: { seed: 'b b', hero: 'zip', threat: 99, at: -4, runs: 'x', mine: { score: -5, level: 0, kills: 2.9, bosses: null, secs: 'x' }, rivals: [null, { name: '', score: 5 }, { name: 'al', score: 7.8, level: 3, kills: 1, bosses: 0, secs: 9 }, 'x'] },
    },
  });
  const odd = boardFor(dirty, { seed: 'BB', hero: 'zip', threat: THREAT.length - 1 });
  check('a damaged save is cleaned', dirty.name === 'JOANN' && dirty.last === null && Object.keys(dirty.boards).length === 1 && odd && odd.at === 0 && odd.runs === 0 && odd.mine.score === 0 && odd.mine.level === 1 && odd.mine.kills === 2 && odd.rivals.length === 1 && odd.rivals[0].name === 'AL' && odd.rivals[0].score === 7, JSON.stringify(dirty));
  check('a missing save gives the defaults', JSON.stringify(normalizeSeeded(null)) === JSON.stringify(defaultSeeded()) && JSON.stringify(normalizeSeeded('x')) === JSON.stringify(defaultSeeded()));
}

// ---------------------------------------------------------------- whole runs on the real Game methods

const noop = () => {};
/** Takes any call and does nothing: the sound, the particles, the hero model. */
const sink = (own = {}) => new Proxy(own, { get: (t, k) => (k in t ? t[k] : noop) });

function makeGame(name) {
  const g = Object.create(Game.prototype);
  const ui = sink({
    tray: null,
    selected: 'zip',
    current: null,
    toasts: [],
    ended: null,
    toast(t, c, sub) {
      this.toasts.push([t, sub || '']);
    },
    openTray(cfg) {
      this.tray = cfg;
    },
    closeTray() {
      this.tray = null;
    },
    openEnd(win, sub, foot, reward) {
      this.ended = { win, sub, foot, reward };
    },
    openSeeded() {
      this.current = 'seeded';
    },
  });
  const world = makeTestWorld();
  Object.assign(g, {
    name,
    save: { settings: {}, records: { runs: 0, bestLevel: 0, bestKills: 0, bosses: 0, wins: 0 }, character: 'zip', meta: defaultMeta(), seeded: defaultSeeded() },
    settings: { autoHop: true, invertY: false, sens: 1, threat: 1 },
    state: 'title',
    noLock: true,
    acc: 0,
    time: 0,
    gfxTime: 0,
    stats: baseStats(),
    cheats: newCheats(),
    timeScale: 1,
    rnd: mulberry32(name === 'A' ? 11 : 23),
    audio: sink(),
    fx: sink(),
    model: sink(),
    input: { mdx: 0, mdy: 0, down: () => false, take: () => false, label: (a) => a, clearEdges: noop, lock: noop, unlock: noop },
    cam: { yaw: 0, pitch: 0, shake: 0, look: noop },
    dev: { voids: (run) => !!run.dev, on: false },
    ui,
    world,
    ghostModel: null,
    buildScene: noop,
    previewCharacter: noop,
    sync: noop,
  });
  g.pc = new PlayerController(world);
  g.enemies = Object.assign(Object.create(Enemies.prototype), { g, list: [], pool: [], hash: new SpatialHash(3), count: 0, meshes: {}, boss: null, bossRig: null, scene: null, byId: new Map(), remotes: new Map(), snapN: 0 });
  g.director = new Director(g);
  g.proj = new Projectiles(g);
  g.zones = new Zones(g);
  g.pickups = new Pickups(g);
  g.objects = {
    gate: null,
    list: [],
    focus: null,
    chestsOpened: 0,
    build(w) {
      const s = w.sites.find((x) => x.type === 'gate');
      this.gate = s ? { type: 'gate', x: s.x, y: s.y, z: s.z, portal: false } : null;
    },
    add: () => ({}),
    openPortal: noop,
    update: noop,
    interact: noop,
    taggedKill: noop,
  };
  g.versus = new Versus(g);
  g.resetRun(CHARACTERS[0]);
  return g;
}

/** The titles of the cards a level-up puts in the tray. */
function levelCards(g) {
  g.gainXp(g.xpNeed / g.stats.xp + 0.01);
  g.nextOffer();
  return g.ui.tray.cards.map((c) => `${c.title}|${c.kind}|${c.lines.join('/')}`).join(';');
}
const siteList = (w) => w.sites.map((s) => `${s.type}:${s.x.toFixed(2)}:${s.z.toFixed(2)}`).join(';');

{
  const A = makeGame('A');
  const B = makeGame('B');
  // A has a Workshop full of upgrades and has not unlocked Dusty; B has a bare save
  A.save.meta.shards = 100000;
  for (const id of ['hide', 'edge', 'luck', 'reroll', 'banish', 'stake', 'phoenix']) while (buyUpgrade(A.save.meta, id)) { /* to the cap */ }
  const pick = { seed: 'pizza', hero: 'dusty', threat: 2 };
  A.startSeeded(pick);
  B.startSeeded(pick);

  check('a seeded run starts in play on the seed, hero and threat asked for', A.state === 'play' && A.seeded.seed === 'PIZZA' && A.run.character.id === 'dusty' && A.threat === 2 && A.stage === 0);
  check('a locked hero is open in a seeded run', !A.save.meta.heroes.includes('dusty') && A.run.character === CHARACTER_BY_ID.dusty);
  const bare = computeStats({ character: CHARACTER_BY_ID.dusty, level: 1, tomes: [], boons: {}, items: [] });
  check('the Workshop is left out', A.stats.maxHp === bare.maxHp && A.stats.damage === bare.damage && A.stats.luck === bare.luck && A.run.rerolls === 3 && A.run.banishes === 1 && A.run.revives === 0 && A.gold === 0, `hp ${A.stats.maxHp} vs ${bare.maxHp}`);
  check('both players stand on the same map', A.world !== B.world && A.world.seed === B.world.seed && siteList(A.world) === siteList(B.world) && A.world.seed === seedWorld(makeSeedRun(pick), 0).seed);
  check('the run says what seed it is', A.ui.toasts.some(([t, sub]) => t === 'Seed PIZZA' && /No score on this seed yet/.test(sub)));
  check('the threat cannot be changed in a seeded run', !!A.threatLock() && A.setThreat(0) === false && A.threat === 2 && A.settings.threat === 1);
  check('the pick is remembered for the next visit', A.save.seeded.last.seed === 'PIZZA' && A.save.seeded.last.hero === 'dusty' && A.save.seeded.last.threat === 2);

  const ca = levelCards(A);
  const cb = levelCards(B);
  check('both are offered the same level-up cards', ca === cb && ca.split(';').length === 3, ca);
  A.ui.tray.onPick(0);
  B.ui.tray.onPick(0);
  check('and the same again after the same pick', levelCards(A) === levelCards(B));
  A.ui.tray.foot.find((f) => f.action === 'reroll').onClick();
  const rerolled = A.ui.tray.cards.map((c) => c.title).join();
  B.ui.tray.foot.find((f) => f.action === 'reroll').onClick();
  check('a reroll gives both the same new cards', rerolled === B.ui.tray.cards.map((c) => c.title).join());
  A.ui.tray.onPick(1);
  B.ui.tray.onPick(1);
  const boons = (g) => {
    g.offerBoons();
    const t = g.ui.tray.cards.map((c) => c.title + c.lines.join()).join(';');
    g.ui.tray.onPick(0);
    return t;
  };
  check('the same shrine boons', boons(A) === boons(B));
  const prize = (g) => {
    g.offerItems('Prize chest', 3, 1);
    const t = g.ui.tray.cards.map((c) => c.title).join(';');
    g.ui.tray.onPick(0);
    return t;
  };
  check('the same prize chest', prize(A) === prize(B));

  // the score: kills and levels as they come, the clock when a boss falls
  const lv = A.level;
  A.kills = 40;
  check('the score follows the run', A.seedScore() === 40 * SCORE.KILL + (lv - 1) * SCORE.LEVEL, String(A.seedScore()));
  A.stageTime = 200;
  A.bossDead({ x: 0, y: 0, z: 0, h: 6, def: { name: 'Test boss' } });
  check('a boss pays for itself and for the time left', A.seeded.bonus === (GAME.STAGE_TIME - 200) * SCORE.CLOCK && A.seedScore() === 40 * SCORE.KILL + (lv - 1) * SCORE.LEVEL + SCORE.BOSS + (GAME.STAGE_TIME - 200) * SCORE.CLOCK);
  check('and says so', A.ui.toasts.some(([t]) => t === `+${((GAME.STAGE_TIME - 200) * SCORE.CLOCK).toLocaleString('en-US')} score`));
  B.run.bosses++;
  A.nextStage();
  B.nextStage();
  check('the next stage is the same for both, and another map', A.stage === 1 && A.world.seed === B.world.seed && siteList(A.world) === siteList(B.world) && A.world.seed === seedWorld(A.seeded, 1).seed && A.world.theme === THEMES[1]);
  A.stageTime = GAME.STAGE_TIME + 30;
  A.bossDead({ x: 0, y: 0, z: 0, h: 6, def: { name: 'Test boss' } });
  check('a boss killed after the timer is out pays no clock bonus', A.seeded.bonus === (GAME.STAGE_TIME - 200) * SCORE.CLOCK && A.run.bosses === 2);

  // A dies: the score goes on the board, the run is paid like any other
  A.runTime = 432.7;
  const scoreA = A.seedScore();
  A.die();
  const endA = A.ui.ended;
  const sdA = endA.reward.seeded;
  const boardA = boardFor(A.save.seeded, { seed: 'PIZZA', hero: 'dusty', threat: 2 });
  check('dying ends the run with its score', A.state === 'dead' && !endA.win && sdA.result.score === scoreA && sdA.result.secs === 432 && sdA.result.bosses === 2 && sdA.result.kills === 40);
  check('a first score is a best', sdA.best && sdA.before === null && sdA.beaten.length === 0 && sdA.ahead === null);
  check('it is on the board', boardA && boardA.mine.score === scoreA && boardA.runs === 1);
  check('a seeded run is recorded and paid like any run', A.save.records.runs === 1 && endA.reward.gain > 0 && A.save.meta.shards > 0);
  check('the end screen offers the way back to the board', endA.foot.map((f) => f.label).join() === 'Try again,Seeded runs,Title');

  // the code goes to B, who is still in the run and has to finish it first
  A.save.seeded.name = 'KEEMS';
  const code = encodeChallenge({ ...sdA.challenge, name: A.save.seeded.name });
  B.state = 'pause';
  B.runTime = 60;
  B.toTitle();
  const boardB = boardFor(B.save.seeded, A.seeded);
  check('a run left from the pause menu still goes on the board', B.state === 'title' && B.seeded === null && boardB && boardB.mine && boardB.mine.score === 2 * SCORE.LEVEL + SCORE.BOSS && boardB.runs === 1, boardB && JSON.stringify(boardB.mine));
  check('back on the title screen the threat is free again', B.threatLock() === '' && B.threat === 1);
  const c = decodeChallenge(`here: ${code}`);
  addRival(B.save.seeded, c, 5);
  check('the code carries the score across', c.score === scoreA && c.name === 'KEEMS' && c.seed === 'PIZZA' && c.hero === 'dusty' && c.threat === 2 && boardB.rivals[0].score === scoreA);

  B.startSeeded({ seed: c.seed, hero: c.hero, threat: c.threat });
  check('the next run has the scores to get past', B.seeded.ladder.map((r) => r.name).join() === 'YOUR BEST,KEEMS' && B.ui.toasts.some(([t, sub]) => t === 'Seed PIZZA' && sub.includes(scoreA.toLocaleString('en-US')) && sub.includes('KEEMS')));
  check('and stands on the same map again', B.world.seed === seedWorld(makeSeedRun(pick), 0).seed && B.stage === 0);
  check('its cards are the same as the first time', levelCards(B) === ca);
  B.kills = Math.ceil(scoreA / SCORE.KILL) - 50;
  const short = B.seedScore();
  check('the panel names the next score while behind', short < scoreA && nextRung(B.seeded.ladder, short).name === 'KEEMS');
  B.win(); // the win screen records too
  const sdWin = B.ui.ended.reward.seeded;
  check('short of the rival: said so', sdWin.best && sdWin.before === 2 * SCORE.LEVEL + SCORE.BOSS && sdWin.beaten.length === 0 && sdWin.ahead && sdWin.ahead.name === 'KEEMS');
  // "Keep going", then past the rival, then dead
  B.state = 'play';
  B.kills += 400;
  B.die();
  const sdB = B.ui.ended.reward.seeded;
  check('past the rival: said so', sdB.result.score > scoreA && sdB.best && sdB.before === 2 * SCORE.LEVEL + SCORE.BOSS && sdB.beaten.length === 1 && sdB.beaten[0].name === 'KEEMS' && sdB.ahead === null);
  check('one run that reported twice is one run', boardB.runs === 2 && boardB.mine.score === sdB.result.score && B.save.records.runs === 2);
  check('the board has both, the better first', boardRows(boardB, 'jo').map((r) => r.name).join() === 'JO,KEEMS');
  check('the code B sends back carries B\'s best', decodeChallenge(encodeChallenge({ ...sdB.challenge, name: 'jo' })).score === sdB.result.score);

  // a worse run after it
  B.restart();
  check('trying again is the same seed from the start', B.state === 'play' && B.seeded.seed === 'PIZZA' && B.seeded.bonus === 0 && B.kills === 0 && B.world.seed === seedWorld(makeSeedRun(pick), 0).seed && levelCards(B) === ca);
  check('with the new best on the ladder', B.seeded.ladder.map((r) => r.name).join() === 'KEEMS,YOUR BEST');
  B.die();
  const sdWorse = B.ui.ended.reward.seeded;
  check('a worse run leaves the board alone and the code still carries the best', !sdWorse.best && sdWorse.before === sdB.result.score && boardB.mine.score === sdB.result.score && sdWorse.challenge.score === sdB.result.score && boardB.runs === 3);
  check('and it is still short of the rival it did not pass', sdWorse.ahead && sdWorse.ahead.name === 'KEEMS' && sdWorse.beaten.length === 0);

  // dev tools
  B.restart();
  B.run.dev = true;
  B.kills = 99999;
  B.die();
  check('a run the dev toolkit touched has no score', B.ui.ended.reward.seeded.dev && boardB.mine.score === sdB.result.score && boardB.runs === 3);

  // the end screen's way back
  B.ui.ended.foot.find((f) => f.label === 'Seeded runs').onClick();
  check('"Seeded runs" goes back to the seeded screen', B.state === 'title' && B.ui.current === 'seeded' && B.seeded === null);

  // an ordinary run afterwards is an ordinary run
  A.startRun('zip');
  check('an ordinary run has no seed and rolls its own dice', A.seeded === null && A.dice('level2') === A.rnd && A.threatLock() === '' && A.seedScore() === 0);
  check('and has its Workshop back', A.stats.maxHp > computeStats({ character: CHARACTER_BY_ID.zip, level: 1, tomes: [], boons: {}, items: [] }).maxHp && A.run.revives === 1);
  A.die();
  check('and no score', A.ui.ended.reward.seeded === null && A.ui.ended.foot.map((f) => f.label).join() === 'Try again,Title');
  A.startSeeded({ seed: 'pizza', hero: 'dusty', threat: 2 });
  A.kills = 3;
  A.runTime = 30;
  A.state = 'pause';
  A.restart();
  check('a restart from the pause menu puts the run given up on the board first', boardA.runs === 2 && boardA.mine.score === scoreA && A.state === 'play' && A.kills === 0 && A.seeded.seed === 'PIZZA');
  A.startPractice('zip');
  check('the practice course is not a seeded run', A.seeded === null && A.practice);
  A.restart();
  check('and restarts as the course', A.practice && A.seeded === null);
}

done();
