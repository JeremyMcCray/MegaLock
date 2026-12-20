// Seeded runs: a solo run built from a seed the player names, scored, and passed on as a short
// code so that somebody else can play the same seed and try to beat the score. No network: the
// code is text, sent however the two players like. Pure logic (no DOM, no three.js) so it runs
// in node tests.
//
// What a seed fixes is what the match seed fixes in a Seed Race: the maps (the three stages and
// those of every loop after them) and the dice behind every card offer: level-ups, shrine boons,
// chests and shop stock. The horde is not fixed: what spawns where follows the hero.
//
// A seeded run is played level. The Workshop is left out, every hero is open and the threat
// cannot be changed once the run has started. A board is named by seed, hero, loadout and threat,
// so every score on one board came from the same start.
//
// The saved shape is `save.seeded`:
//   { name, last: { seed, hero, loadout, threat } | null, boards: { key: board } }
//   board:  { seed, hero, loadout, threat, at, runs, mine: result | null, rivals: [result + name] }
//   result: { score, level, kills, bosses, secs }
// `loadout` is '' for the hero's own way (data.js: LOADOUTS), and a save from before loadouts has none.
//
// A challenge code is eleven parts joined by hyphens, every number in base 36:
//   ML1-<seed>-<hero>-<threat>-<score>-<level>-<kills>-<bosses>-<seconds>-<name>-<check>
// <hero> is the hero's id, and for a loadout a dot and the loadout's id after it (KAI.UNDERTOW).
// The check is a hash of everything before it. It catches a mistyped or half-copied code. It
// does not stop anybody who reads this file from writing a code for a score they never made.

import { mulberry32, mixSeed, fmtTime } from './util.js';
import { World, THEMES } from './world.js';
import { CHARACTERS, loadoutOf } from './data.js';
import { GAME, THREAT, threatIndex } from './config.js';

export const SEED_MAX = 10; // letters and digits in a seed
export const NAME_MAX = 10; // and in the name a score carries
const SEED_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // a made-up seed has no I, O, 0 or 1: it gets read out and typed in
const BOARDS_KEPT = 40; // the boards touched longest ago are dropped past this
const RIVALS_KEPT = 8; // scores from other players kept on one board
const NO_NAME = 'PLAYER';
const PREFIX = 'ML1';

// What a run is worth. All [TUNED], none of it by play. Nothing here can go down as a run goes on.
export const SCORE = {
  KILL: 10,
  LEVEL: 250, // per level gained
  BOSS: 5000,
  CLOCK: 20, // per second left on the stage timer when its boss falls
  WIN: 10000, // once, for the third boss
};

const heroById = (id) => CHARACTERS.find((c) => c.id === id);
/** The loadout a pick names, if hero `hero` has it, or '' (its own way). */
const loadoutIn = (hero, id) => (loadoutOf(hero, id) ? id : '');
/** Who a pick plays, for the screen: "Kai Frost", or "Kai Frost (Tide Caller)" in a loadout. */
export function pickHero(p) {
  const hero = heroById(p && p.hero) || CHARACTERS[0];
  const lo = loadoutOf(hero.id, p && p.loadout);
  return lo ? `${hero.name} (${lo.title})` : hero.name;
}
const whole = (v) => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);

// ---------------------------------------------------------------- seeds

/** A seed as the game keeps it: capital letters and digits. */
export function cleanSeed(text) {
  return String(text == null ? '' : text).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, SEED_MAX);
}

/** A player's name as a score carries it. */
export function cleanName(text) {
  return String(text == null ? '' : text).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, NAME_MAX);
}

/** A seed nobody has typed: six letters that are hard to mishear. */
export function randomSeed(rnd = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += SEED_LETTERS[Math.floor(rnd() * SEED_LETTERS.length) % SEED_LETTERS.length];
  return s;
}

/** The number behind a seed's letters. */
export function seedNumber(seed) {
  return mixSeed(0x5eed, cleanSeed(seed));
}

/**
 * The state of one seeded run: what it was started with, how many times each kind of dice has
 * been drawn, and the stage clock bonus banked so far. `ladder` is filled in by the game: the
 * scores already on the board, lowest first, for the panel that says which is next.
 */
export function makeSeedRun(cfg) {
  const seed = cleanSeed(cfg && cfg.seed) || randomSeed();
  const hero = cfg && heroById(cfg.hero) ? cfg.hero : CHARACTERS[0].id;
  return { seed, n: seedNumber(seed), hero, loadout: loadoutIn(hero, cfg && cfg.loadout), threat: threatIndex(cfg ? cfg.threat : undefined), draws: {}, bonus: 0, counted: false, ladder: [] };
}

/** Dice for the n-th card offer of a kind. The same seed rolls the same ones. */
export function seedDice(sr, kind) {
  const n = (sr.draws[kind] = (sr.draws[kind] || 0) + 1);
  return mulberry32(mixSeed(sr.n, `${kind}:${n}`));
}

/** The map of the n-th stage of a seeded run (0, 1, 2, then the loops). */
export function seedWorld(sr, n) {
  return new World(1 + (mixSeed(sr.n, 'stage:' + n) % 999983), n % THEMES.length).generate();
}

// ---------------------------------------------------------------- score

/** What killing a boss with this much of the stage clock gone adds to the score. */
export function clockBonus(stageTime) {
  return Math.max(0, Math.ceil(GAME.STAGE_TIME - stageTime)) * SCORE.CLOCK;
}

/** A run's score. `r`: { kills, level, bosses, bonus }, `bonus` being the clock bonuses banked. */
export function scoreOf(r) {
  const bosses = whole(r.bosses);
  return whole(r.kills) * SCORE.KILL + Math.max(0, whole(r.level) - 1) * SCORE.LEVEL + bosses * SCORE.BOSS + whole(r.bonus) + (bosses >= THEMES.length ? SCORE.WIN : 0);
}

/** How the score is made, for the menus. */
export function scoreText() {
  const n = (v) => v.toLocaleString('en-US');
  return `${SCORE.KILL} a kill, ${SCORE.LEVEL} a level, ${n(SCORE.BOSS)} a boss plus ${SCORE.CLOCK} for every second left on the stage timer when it falls, and ${n(SCORE.WIN)} for the third boss.`;
}

// ---------------------------------------------------------------- challenge codes

const b36 = (v) => whole(v).toString(36).toUpperCase();
const checkOf = (body) => (mixSeed(0x4d4c31, body) % 60466176).toString(36).toUpperCase().padStart(5, '0'); // 36^5
const CODE_RE = /ML1-([A-Z0-9]{1,10})-([A-Z]{1,12}(?:\.[A-Z]{1,12})?)-([0-9])-([A-Z0-9]{1,9})-([A-Z0-9]{1,6})-([A-Z0-9]{1,7})-([A-Z0-9]{1,4})-([A-Z0-9]{1,6})-([A-Z0-9]{1,10})-([A-Z0-9]{5})/;

/** `c`: { seed, hero, loadout, threat, score, level, kills, bosses, secs, name }. A score of 0 passes on the seed alone. */
export function encodeChallenge(c) {
  const lo = loadoutIn(c.hero, c.loadout);
  const body = [PREFIX, cleanSeed(c.seed), String(c.hero).toUpperCase() + (lo ? '.' + lo.toUpperCase() : ''), threatIndex(c.threat), b36(c.score), b36(c.level), b36(c.kills), b36(c.bosses), b36(c.secs), cleanName(c.name) || NO_NAME].join('-');
  return `${body}-${checkOf(body)}`;
}

/**
 * Read a challenge code out of whatever it arrived in: the bare code, a chat message around it,
 * a saved challenge file. Small letters, stray spaces and a chat program's long dashes are
 * forgiven. Throws an Error that says what is wrong in words fit for the screen.
 */
export function decodeChallenge(text) {
  const up = String(text == null ? '' : text).toUpperCase().replace(/[‐-―−]/g, '-');
  let found = false;
  // as it stands first; then with the white space out, for a code a program broke across lines
  for (const s of [up, up.replace(/\s+/g, '')]) {
    const m = CODE_RE.exec(s);
    if (!m) continue;
    found = true;
    if (checkOf(m[0].slice(0, -6)) !== m[10]) continue;
    const [who, how = ''] = m[2].toLowerCase().split('.');
    const hero = heroById(who);
    if (!hero) throw new Error(`That code is for a hero this version of the game does not have (${who.toUpperCase()}).`);
    if (how && !loadoutOf(hero.id, how)) throw new Error(`That code is for a loadout of ${hero.name} this version of the game does not have (${how.toUpperCase()}).`);
    if (+m[3] >= THREAT.length) throw new Error('That code names a threat level this version of the game does not have.');
    const num = (i) => parseInt(m[i], 36);
    return { seed: m[1], hero: hero.id, loadout: how, threat: +m[3], score: num(4), level: num(5), kills: num(6), bosses: num(7), secs: num(8), name: m[9] };
  }
  if (found) throw new Error('That code has a mistake in it: at least one character is wrong or missing. Check it against the one you were sent.');
  throw new Error(`That is not a challenge code. One starts with ${PREFIX}- and has eleven parts.`);
}

/** "level 23 · 1,840 kills · 2 bosses · 12:34" */
export function resultText(r) {
  return `level ${r.level} · ${r.kills.toLocaleString('en-US')} kill${r.kills === 1 ? '' : 's'} · ${r.bosses} boss${r.bosses === 1 ? '' : 'es'} · ${fmtTime(r.secs)}`;
}

/** What a saved challenge file holds: the code, and around it what it is and what to do with it. */
export function challengeFile(c) {
  const name = cleanName(c.name) || NO_NAME;
  const what = `seed ${cleanSeed(c.seed)} as ${pickHero(c)}, threat ${THREAT[threatIndex(c.threat)].name}`;
  return [
    'MegaLock challenge',
    '',
    c.score > 0 ? `${name} scored ${whole(c.score).toLocaleString('en-US')} on ${what}` : `${name} sends ${what}`,
    ...(c.score > 0 ? [`(${resultText(c)})`] : []),
    '',
    encodeChallenge(c),
    '',
    'To take it on: start MegaLock, press Seeded run on the title screen, and paste the line above into the box there (or open this file from it).',
    '',
  ].join('\r\n');
}

/** A name for that file. */
export function challengeFileName(c) {
  return `megalock-${cleanSeed(c.seed)}-${cleanName(c.name) || NO_NAME}${c.score > 0 ? '-' + whole(c.score) : ''}.txt`.toLowerCase();
}

// ---------------------------------------------------------------- boards

/** A board's key in the save. A loadout's board is apart from the hero's own; the hero's own keeps the key it had before loadouts. */
export const boardKey = (seed, hero, threat, loadout = '') => `${seed}.${hero}${loadout ? '@' + loadout : ''}.${threat}`;

export function defaultSeeded() {
  return { name: '', last: null, boards: {} };
}

const cleanResult = (r) => (r && typeof r === 'object' ? { score: whole(r.score), level: Math.max(1, whole(r.level)), kills: whole(r.kills), bosses: whole(r.bosses), secs: whole(r.secs) } : null);

/** A pick of seed, hero, loadout and threat made safe to use, or null. */
function cleanPick(p) {
  if (!p || typeof p !== 'object') return null;
  const seed = cleanSeed(p.seed);
  if (!seed || !heroById(p.hero)) return null;
  return { seed, hero: p.hero, loadout: loadoutIn(p.hero, p.loadout), threat: threatIndex(p.threat) };
}

/** A saved seeded block made safe to use: anything damaged, or from a hero or a loadout that is gone, is dropped. */
export function normalizeSeeded(saved) {
  const out = defaultSeeded();
  if (!saved || typeof saved !== 'object') return out;
  out.name = cleanName(saved.name);
  out.last = cleanPick(saved.last);
  if (saved.boards && typeof saved.boards === 'object') {
    for (const b of Object.values(saved.boards)) {
      const pick = cleanPick(b);
      if (!pick || (b.loadout && pick.loadout !== b.loadout)) continue;
      const rivals = (Array.isArray(b.rivals) ? b.rivals : []).map((r) => ({ name: cleanName(r && r.name), ...cleanResult(r) })).filter((r) => r.name && r.score !== undefined);
      rivals.sort((x, y) => y.score - x.score);
      out.boards[boardKey(pick.seed, pick.hero, pick.threat, pick.loadout)] = { ...pick, at: whole(b.at), runs: whole(b.runs), mine: cleanResult(b.mine), rivals: rivals.slice(0, RIVALS_KEPT) };
    }
  }
  prune(out);
  return out;
}

/** The board for a seed, hero, loadout and threat (anything that carries those). `make` adds it when it is not there. */
export function boardFor(store, pick, make = false) {
  const loadout = loadoutIn(pick.hero, pick.loadout);
  const key = boardKey(pick.seed, pick.hero, pick.threat, loadout);
  let b = store.boards[key];
  if (!b && make) b = store.boards[key] = { seed: pick.seed, hero: pick.hero, loadout, threat: pick.threat, at: 0, runs: 0, mine: null, rivals: [] };
  return b || null;
}

function prune(store) {
  const keys = Object.keys(store.boards);
  if (keys.length <= BOARDS_KEPT) return;
  keys.sort((a, b) => store.boards[b].at - store.boards[a].at);
  for (const k of keys.slice(BOARDS_KEPT)) delete store.boards[k];
}

/**
 * Put a run's result on its board. Can be called more than once for one run (the win screen,
 * then a later death): the run is counted once and the board keeps the highest score.
 * Returns { best, before }: whether this is the player's new best there, and the best before it
 * (null when there was none).
 */
export function recordResult(store, sr, result, now = 0) {
  const b = boardFor(store, sr, true);
  b.at = now;
  if (!sr.counted) {
    sr.counted = true;
    b.runs++;
  }
  if (sr.before === undefined) sr.before = b.mine ? b.mine.score : null; // the best when this run first reported
  const best = !b.mine || result.score > b.mine.score;
  if (best) b.mine = cleanResult(result);
  store.last = { seed: sr.seed, hero: sr.hero, loadout: sr.loadout || '', threat: sr.threat };
  prune(store);
  return { best: sr.before === null || result.score > sr.before, before: sr.before };
}

/**
 * Put a score that came in a challenge code on its board. One player has one line on a board:
 * a second code from the same name replaces the first only if it is higher. A code with no score
 * (the seed alone) only makes sure the board is there. Returns the board.
 */
export function addRival(store, c, now = 0) {
  const b = boardFor(store, c, true);
  b.at = now;
  const name = cleanName(c.name) || NO_NAME;
  if (c.score > 0) {
    const have = b.rivals.find((r) => r.name === name);
    if (!have) b.rivals.push({ name, ...cleanResult(c) });
    else if (c.score > have.score) Object.assign(have, cleanResult(c));
    b.rivals.sort((x, y) => y.score - x.score);
    b.rivals.length = Math.min(b.rivals.length, RIVALS_KEPT);
  }
  prune(store);
  return b;
}

/** A board's lines, best first: the rivals and the player's own best (`me: true`). */
export function boardRows(board, myName = '') {
  if (!board) return [];
  const rows = board.rivals.map((r) => ({ ...r, me: false }));
  if (board.mine) rows.push({ name: cleanName(myName) || 'YOU', ...board.mine, me: true });
  return rows.sort((a, b) => b.score - a.score || (a.me ? -1 : 1));
}

/**
 * The scores a run on this board has to climb past, lowest first: every rival, and the player's
 * own best as it stood when the run began. Kept on the run (`sr.ladder`) so the panel can say
 * which is next without sorting a board every frame.
 */
export function ladderOf(board) {
  const rows = boardRows(board).filter((r) => r.score > 0);
  return rows.map((r) => ({ name: r.me ? 'YOUR BEST' : r.name, score: r.score, me: r.me })).reverse();
}

/** The next score on the ladder above `score`, or null when the run is past all of them. */
export function nextRung(ladder, score) {
  for (const r of ladder) if (r.score >= score) return r;
  return null;
}

/** The boards, most recently touched first, for the list of seeds played. */
export function recentBoards(store) {
  return Object.values(store.boards).sort((a, b) => b.at - a.at);
}
