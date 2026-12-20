// Two players on one link: the lobby, and the match and its modes. In the three 1v1 modes each
// player simulates their own arena; the two games only exchange small messages (a position ten
// times a second, "I killed the boss", "here come six lancers"), so there is no horde to keep in
// step across the wire. Co-op puts both players in one arena; this file runs its lobby, its
// countdown and its link, and coop.js the rest.
//
//   Seed Race  Both players get the same maps and the same card rolls. Killing the stage boss
//              takes the round, dying gives it away. Best of three stages.
//   Horde War  One stage, no boss gate. Kills bank charges, faster while fast or airborne, and
//              the charges are spent on trouble for the other arena. Last one alive wins.
//   High Score Challenge
//              One full run each, on the same maps with the same card rolls: three stages and
//              their bosses, each player at their own pace, portals and all. Scored like a seeded
//              run (seeded.js: scoreOf). A run is over at a death or at the third boss; the higher
//              score takes the match once both are over, or as soon as a run still going passes
//              the final score of one that is not.
//   Co-op      One stage and one horde for both, stage after stage, like a run of your own. The
//              host picks its threat level (config.js: THREAT), in the lobby and during the run.
//
// Any mode can be played on Halo World's rings (ring.js) instead of craters: the host picks the
// world in the lobby, and every map of the match is then a ring built from the match seed. On a
// ring there is no gate to find: a lap raises the boss shrine (main.js: haloUpdate). Each game
// counts its own hero's x on round the ring, so a position heard from the other game is moved by
// whole laps to the copy nearest this game's hero (here for the hero, in enemies.js and coop.js
// for the rest).
//
// What the two games say to each other in a match: `st` ten times a second (position, health,
// level, kills, boss health; on a ring `hl`, how far round the lap is; in a High Score Challenge
// also `sc` the score, `stg` the stage, `bo` the bosses killed and, once the run is over, `fin`:
// 'down' or 'clear'), `out` (a round's outcome), `atk` (a Horde War attack sent), `threat`
// (co-op), `bye`, and coop.js's own.
//
// Pure logic: no page and no three.js here. The link comes from net.js; the screens are in ui.js.

import { mulberry32, mixSeed, clamp, TAU } from './util.js';
import { CHARACTERS } from './data.js';
import { THREAT_DEFAULT, threatIndex } from './config.js';
import { World, THEMES } from './world.js';
import { RingWorld } from './ring.js';
import { scoreOf, clockBonus } from './seeded.js';
import { Coop } from './coop.js';

/** Both sides must speak the same version of the messages below. 6: the lobby says which loadout each plays. */
export const PROTO = 6;

export const MODES = {
  coop: {
    id: 'coop',
    name: 'Co-op',
    coop: true,
    desc: 'One stage, one horde, two heroes. Kills near you pay you both. A fallen hero gets up when the other stands next to them; the run ends when both are down. Find the gate, kill the boss, take the portal together.',
  },
  race: {
    id: 'race',
    name: 'Seed Race',
    need: 2, // rounds to win the match
    desc: 'Same maps, same card rolls. Kill the stage boss before your rival does to take the round; dying gives it away. Best of three stages, and your build carries over.',
  },
  war: {
    id: 'war',
    name: 'Horde War',
    need: 1,
    desc: 'One stage each, no boss gate. Kills bank attack charges, faster while you are fast or in the air. Spend them to send lancers, a warded elite or a volatile pack to your rival. Last one alive wins.',
  },
  score: {
    id: 'score',
    name: 'High Score Challenge',
    need: 1,
    desc: 'One full run each on the same maps with the same card rolls: three stages, three bosses, at your own pace. Kills, levels, bosses and a quick boss kill all score. Your run ends when you fall or the third boss does, and the higher score takes the match.',
  },
};

// ---------------------------------------------------------------- High Score Challenge

/** Stages in a High Score Challenge run: one pass, a boss on each, and the run is complete. */
export const SCORE_STAGES = THEMES.length;

/**
 * Who has a High Score Challenge, from each side's { score, over }. A score only goes up, so a run
 * that is over is beaten the moment the other passes it, whether or not the other run is over yet.
 * Both games run this on the same facts the other way round and so agree: a run's final score is
 * sent exactly, and a score still going is only ever heard late, so never above what it really is.
 * Returns 'me', 'them', 'draw' or null while it is still open.
 */
export function decideScore(mine, theirs) {
  if (mine.over && theirs.over) return mine.score > theirs.score ? 'me' : mine.score < theirs.score ? 'them' : 'draw';
  if (mine.over && theirs.score > mine.score) return 'them';
  if (theirs.over && mine.score > theirs.score) return 'me';
  return null;
}

const num = (v) => Math.round(v).toLocaleString('en-US');

/** How a High Score Challenge run stands, for the panel and the result: `over` is '', 'down' or 'clear'. */
export function runText(over, stage) {
  if (over === 'clear') return 'All three bosses';
  if (over === 'down') return `Fell on stage ${stage + 1}`;
  return `Stage ${stage + 1}, still going`;
}

// ---------------------------------------------------------------- Horde War numbers

export const WAR = {
  CHARGES: 3, // most that can be banked
  COST: 60, // points for one charge at the start of the match...
  COST_PER_MIN: 40, // ...and how much dearer it gets each minute, as kills come faster
  KILL_CAP: 25, // most points one kill is worth (an elite brute would otherwise be a charge by itself)
  WARN: 2.5, // seconds between "incoming" and the spawn
  FAST: 12, // m/s: kills at this speed fill the meter half again as fast
  BLAZE: 18, // m/s: twice as fast
  AIR: 1.5, // and half again on top while off the ground
};

/** What a number of banked charges buys. Index = charges spent. */
export const ATTACKS = [
  null,
  { id: 'lancers', name: 'Lancer pack', desc: 'A pack of lancers charges in.' },
  { id: 'warded', name: 'Warded elite', desc: 'An elite lancer that shrugs off damage until it is half dead.' },
  { id: 'volatile', name: 'Volatile pack', desc: 'Elite skitters that explode where they die.' },
];

/** How much faster the meter fills for a kill made at this speed, on the ground or off it. */
export const styleMul = (hspeed, airborne) => (hspeed >= WAR.BLAZE ? 2 : hspeed >= WAR.FAST ? 1.5 : 1) * (airborne ? WAR.AIR : 1);

/** Points one charge costs `minutes` into the match. */
export const chargeCost = (minutes) => WAR.COST + WAR.COST_PER_MIN * Math.max(0, minutes);

/** Points a kill is worth before the style multiplier. */
export const killPoints = (e) => Math.min(WAR.KILL_CAP, e.xp || 1);

/** What an attack of a tier puts in the arena `minutes` into the match: { type, n, opts }. */
export function attackWave(tier, minutes) {
  const m = Math.max(0, minutes);
  if (tier >= 3) return { type: 'skitter', n: Math.min(8, 4 + Math.floor(m / 2)), opts: { elite: true, affix: 'volatile' } };
  if (tier === 2) return { type: 'lancer', n: Math.min(3, 1 + Math.floor(m / 4)), opts: { elite: true, affix: 'warded' } };
  return { type: 'lancer', n: Math.min(8, 3 + Math.floor(m / 2)), opts: {} };
}

// ---------------------------------------------------------------- shared dice

// mixSeed (util.js) turns the match seed and a label into a stream of its own for every use.
export { mixSeed };

// ---------------------------------------------------------------- who takes a round

/**
 * A round ends with one of two things happening to a player: { kind: 'claim', time } (killed the
 * boss) or { kind: 'down', time } (died), `time` being that player's own stage clock. Both games
 * run this on the same two facts and so agree: a kill beats a death, the earlier kill wins, the
 * later death wins, and a dead heat goes to the host. Returns 'me', 'them' or null.
 */
export function decide(mine, theirs, host) {
  if (!mine && !theirs) return null;
  if (!theirs) return mine.kind === 'claim' ? 'me' : 'them';
  if (!mine) return theirs.kind === 'claim' ? 'them' : 'me';
  if (mine.kind !== theirs.kind) return mine.kind === 'claim' ? 'me' : 'them';
  if (mine.time === theirs.time) return host ? 'me' : 'them';
  const earlier = mine.time < theirs.time ? 'me' : 'them';
  if (mine.kind === 'claim') return earlier;
  return earlier === 'me' ? 'them' : 'me';
}

// ---------------------------------------------------------------- the match

const COUNTDOWN = 3;
const BREAK = 6; // seconds between rounds
const LAST_BREAK = 3; // seconds the deciding blow is shown before the result screen
const SEND_EVERY = 0.1; // seconds between position updates during a match
const PING_EVERY = 1; // and between keep-alives in the lobby
const SILENCE = 12; // seconds without a word before the rival counts as gone
const r2 = (v) => Math.round(v * 100) / 100;
const heroOk = (id) => CHARACTERS.some((c) => c.id === id);
// a skin is only a name here: the model draws one it does not know as the hero's own look (skins.js)
const skinOk = (id) => typeof id === 'string' && /^[a-z0-9]{1,24}$/.test(id);
// and so is a loadout: one this game does not know is shown as the hero's own way (data.js: heroAs)
const loadoutOk = skinOk;

export class Versus {
  constructor(game) {
    this.g = game;
    this.link = null;
    // off: no link. lobby: linked, choosing. count: the 3-2-1 before a round. play: a round is on.
    // done: (High Score Challenge) this player's run is over and the rival's is not, so the match is not decided yet.
    // inter: a round is decided, the next one (or the result) is a few seconds off. over: result screen.
    this.phase = 'off';
    this.host = false;
    this.mode = 'coop'; // a lobby opens on co-op; the host can switch to a 1v1 mode
    this.threat = THREAT_DEFAULT; // the threat level of a co-op run (config.js: THREAT). The host picks it; the 1v1 modes do not use it.
    this.halo = false; // the match is played on Halo World's rings, not on craters. The host picks it, for any mode.
    // each player's hero, the skin they wear it in ('' for its own look) and the loadout they play
    // it in ('' for its own way)
    this.me = { hero: CHARACTERS[0].id, skin: '', loadout: '', ready: false };
    this.them = { hero: CHARACTERS[0].id, skin: '', loadout: '', ready: false, here: false };
    this.seed = 0;
    this.round = 0;
    this.results = []; // per round: 'me' or 'them'; a High Score Challenge can also end in a 'draw'
    this.mine = null; // this round's outcome on each side (see decide)
    this.theirs = null;
    this.t = 0; // countdown and break clock
    this.sendT = 0;
    this.silent = 0;
    this.draws = {};
    this.note = ''; // why the lobby closed, for the connect screen
    // Horde War
    this.meter = 0;
    this.charges = 0;
    this.incoming = [];
    this.sent = 0;
    this.taken = 0;
    this.sweep = null; // a round was just decided: the field is cleared at the top of the next frame
    // High Score Challenge
    this.bosses = 0; // stage bosses killed this run
    this.bonus = 0; // score banked for the stage clock left at each boss kill (seeded.js: clockBonus)
    this.final = null; // { score, how, stage } once this player's run is over; how: 'down' or 'clear'
    this.waiting = false; // the end screen is up, following the rival's run until the match is decided
    this.waitT = 0;
    this.coop = new Coop(this); // the co-op mode's own state (coop.js)
    // the rival as last heard from, and the smoothed figure drawn in the world. In co-op the "rival" is the partner.
    this.rival = this.freshRival();
    this.ghost = { show: false, x: 0, y: 0, z: 0, yaw: 0, state: 'RUN', vel: { x: 0, y: 0, z: 0 }, mantle: null, wallNx: 0, wallNz: 0, groundN: { x: 0, y: 1, z: 0 }, slamming: false, fresh: true };
  }

  freshRival() {
    // score, stage, bosses and over (a High Score Challenge run: '' while it is going, else 'down' or 'clear')
    // gear: the weapons the rival holds, [{ id, evo }], so its figure wears them (null until heard)
    // hl: on a ring, how far round its lap the rival is, 0..1 (1 once its shrine is up); -1 off a ring
    return { hp: 1, lv: 1, kills: 0, boss: -1, gate: -1, charges: 0, time: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, state: 'RUN', age: 0, seen: false, down: false, rev: 0, score: 0, stage: 0, bosses: 0, over: '', gear: null, hl: -1 };
  }

  // ---------------------------------------------------------------- what the game asks

  /** A match is under way: the clock does not stop for a menu. */
  get running() {
    return this.phase === 'count' || this.phase === 'play' || this.phase === 'done' || this.phase === 'inter';
  }

  /** The 3-2-1 before a round: nothing moves. */
  get frozen() {
    return this.phase === 'count';
  }

  /** Between rounds: nothing spawns and nothing hurts. */
  get safe() {
    return this.phase !== 'play';
  }

  get score() {
    let a = 0;
    let b = 0;
    for (const r of this.results) {
      if (r === 'me') a++;
      else if (r === 'them') b++;
    }
    return [a, b];
  }

  get decided() {
    if (this.mode === 'score') return !!this.results[0];
    const [a, b] = this.score;
    const need = MODES[this.mode].need;
    return a >= need || b >= need;
  }

  /** What to call the other player on screen. */
  get other() {
    return this.mode === 'coop' ? 'partner' : 'rival';
  }

  /** Dice for the n-th card offer of a kind. Both players roll the same ones. */
  dice(kind) {
    const n = (this.draws[kind] = (this.draws[kind] || 0) + 1);
    return mulberry32(mixSeed(this.seed, `${kind}:${n}`));
  }

  /** The map of a round, built from the match seed: a crater, or a ring in a Halo World match. In a High Score Challenge, the map of a stage of the run. */
  world(round) {
    const seed = 1 + (mixSeed(this.seed, 'stage:' + round) % 999983);
    // a race and a high score run walk the three stages in order; a war picks one of them by the seed
    const theme = this.mode === 'war' ? mixSeed(this.seed, 'theme') % THEMES.length : round % THEMES.length;
    return (this.halo ? new RingWorld(seed, theme) : new World(seed, theme)).generate();
  }

  /** This player's High Score Challenge score: as it stands while the run is going, as it ended once it is over. */
  runScore() {
    if (this.final) return this.final.score;
    const g = this.g;
    return scoreOf({ kills: g.kills, level: g.level, bosses: this.bosses, bonus: this.bonus });
  }

  // ---------------------------------------------------------------- lobby

  /** Take a link that has just opened. `host` opened the match. */
  open(link, host) {
    this.close();
    this.link = link;
    this.host = host;
    this.phase = 'lobby';
    this.note = '';
    this.me.ready = false;
    this.mode = 'coop'; // every new lobby starts on co-op (a guest is then told the host's pick)
    this.halo = false; // and on craters
    this.me.hero = heroOk(this.g.save && this.g.save.character) ? this.g.save.character : this.me.hero;
    this.me.skin = this.savedSkin(this.me.hero);
    this.me.loadout = this.savedLoadout(this.me.hero);
    this.them = { hero: CHARACTERS[0].id, skin: '', loadout: '', ready: false, here: false };
    // the host's own pick from the title screen is where the lobby starts
    this.threat = host ? threatIndex(this.g.settings ? this.g.settings.threat : undefined) : THREAT_DEFAULT;
    this.silent = 0;
    this.sendT = 0;
    link.onMessage = (m) => this.receive(m);
    link.onClose = () => this.lost('The connection closed.');
    this.send({ t: 'hello', v: PROTO });
    this.sendLobby();
    this.changed();
  }

  send(msg) {
    if (this.link) this.link.send(msg);
  }

  /** `ask` wants the other side's lobby state back: for a player who has just come in from the result screen. */
  sendLobby(ask = false) {
    this.send({ t: 'lobby', hero: this.me.hero, skin: this.me.skin, loadout: this.me.loadout, ready: this.me.ready, mode: this.mode, threat: this.threat, halo: this.halo ? 1 : 0, ask });
  }

  /** The skin this player has picked for hero `id` (main.js: skinFor). */
  savedSkin(id) {
    return this.g.skinFor ? this.g.skinFor(id) : '';
  }

  /** The loadout this player has picked for hero `id` (main.js: loadoutFor). */
  savedLoadout(id) {
    return this.g.loadoutFor ? this.g.loadoutFor(id) : '';
  }

  /** The lobby screen redraws itself from this object whenever something in it moves. */
  changed() {
    if (this.g.ui && this.g.ui.vsChanged) this.g.ui.vsChanged();
  }

  setHero(id) {
    if (this.phase !== 'lobby' || !heroOk(id) || this.me.ready) return;
    this.me.hero = id;
    this.me.skin = this.savedSkin(id);
    this.me.loadout = this.savedLoadout(id);
    this.sendLobby();
    this.changed();
  }

  /** The player has picked another skin for their hero (it is in the save): the other game is told. */
  skinChanged() {
    if (this.phase !== 'lobby' || this.me.ready) return;
    this.me.skin = this.savedSkin(this.me.hero);
    this.sendLobby();
    this.changed();
  }

  /** The same for another loadout. */
  loadoutChanged() {
    if (this.phase !== 'lobby' || this.me.ready) return;
    this.me.loadout = this.savedLoadout(this.me.hero);
    this.sendLobby();
    this.changed();
  }

  /** Only the host picks the mode; changing it takes both players' "ready" back. */
  setMode(id) {
    if (this.phase !== 'lobby' || !this.host || !MODES[id] || this.mode === id) return;
    this.mode = id;
    this.me.ready = false;
    this.them.ready = false;
    this.sendLobby();
    this.changed();
  }

  /** Only the host picks the world, craters or Halo World's rings, for any mode; like the mode, changing it takes both players' "ready" back. */
  setHalo(on) {
    on = !!on;
    if (this.phase !== 'lobby' || !this.host || this.halo === on) return;
    this.halo = on;
    this.me.ready = false;
    this.them.ready = false;
    this.sendLobby();
    this.changed();
  }

  /**
   * Only the host picks the threat a co-op run is played at. In the lobby, changing it takes both
   * players' "ready" back, like the mode. During the run it goes to the partner's game at once.
   * Returns true if it took.
   */
  setThreat(i) {
    i = threatIndex(i);
    if (!this.host) return false;
    if (this.threat === i) return true; // already there
    if (this.phase === 'lobby') {
      this.threat = i;
      this.me.ready = false;
      this.them.ready = false;
      this.sendLobby();
      this.changed();
      return true;
    }
    if (!this.running || this.mode !== 'coop') return false;
    this.threat = i;
    this.send({ t: 'threat', v: i });
    this.g.applyThreat(i);
    return true;
  }

  setReady(on) {
    if (this.phase !== 'lobby') return;
    this.me.ready = !!on;
    this.sendLobby();
    this.changed();
    this.maybeStart();
  }

  maybeStart() {
    if (!this.host || this.phase !== 'lobby' || !this.me.ready || !this.them.ready || !this.them.here) return;
    const seed = (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0;
    this.send({ t: 'start', mode: this.mode, seed, threat: this.threat, halo: this.halo ? 1 : 0 });
    this.begin(this.mode, seed, this.threat, this.halo);
  }

  /** Leave the lobby or the match and drop the link. */
  leave() {
    if (this.phase === 'off') return;
    this.send({ t: 'bye' });
    this.close();
    this.changed();
  }

  close() {
    const link = this.link;
    this.link = null;
    this.phase = 'off';
    this.ghost.show = false;
    this.incoming.length = 0;
    if (link) {
      link.onMessage = link.onClose = null;
      link.close();
    }
  }

  /** The other player is gone: a match in progress is theirs to lose, a co-op run goes on alone, a lobby just closes. */
  lost(why) {
    if (this.phase === 'off') return;
    const wasRunning = this.running;
    this.close();
    this.note = why;
    if (wasRunning && this.mode === 'coop') {
      const wasDown = this.coop.down;
      this.coop.down = false;
      this.g.coopSolo('Your partner left.', wasDown);
    } else if (wasRunning) {
      this.phase = 'over';
      this.g.vsEnd(true, this.summary(true, 'Your rival left the match.'));
    } else this.changed();
  }

  // ---------------------------------------------------------------- messages

  receive(m) {
    if (!m || typeof m !== 'object') return;
    this.silent = 0;
    switch (m.t) {
      case 'hello':
        if (m.v !== PROTO) {
          this.send({ t: 'bye' });
          this.lost('The two games are different versions. Rebuild both and try again.');
          return;
        }
        this.them.here = true;
        this.sendLobby();
        this.changed();
        break;
      case 'lobby':
        // a rival already back in the lobby is heard from the result screen too
        if (this.phase !== 'lobby' && this.phase !== 'over') break;
        this.them.here = true;
        if (heroOk(m.hero)) {
          this.them.hero = m.hero;
          this.them.skin = skinOk(m.skin) ? m.skin : '';
          this.them.loadout = loadoutOk(m.loadout) ? m.loadout : '';
        }
        this.them.ready = !!m.ready;
        if (this.phase !== 'lobby') break;
        if (m.ask) this.sendLobby();
        if (!this.host) {
          // the host's mode, threat and world are the lobby's; a change to any of them takes this player's "ready" back
          const mode = MODES[m.mode] ? m.mode : this.mode;
          const threat = m.threat === undefined ? this.threat : threatIndex(m.threat);
          const halo = m.halo === undefined ? this.halo : !!m.halo;
          if (mode !== this.mode || threat !== this.threat || halo !== this.halo) {
            this.mode = mode;
            this.threat = threat;
            this.halo = halo;
            this.me.ready = false;
            this.sendLobby();
          }
        }
        this.changed();
        this.maybeStart();
        break;
      case 'start':
        if (this.host || this.phase !== 'lobby' || !MODES[m.mode]) break;
        this.begin(m.mode, m.seed >>> 0, m.threat === undefined ? this.threat : m.threat, m.halo === undefined ? this.halo : !!m.halo);
        break;
      case 'threat':
        // the host changed the threat in the middle of a co-op run
        if (this.host || this.mode !== 'coop' || !this.running) break;
        this.threat = threatIndex(m.v);
        this.g.applyThreat(this.threat, true);
        break;
      case 'st':
        this.heard(m);
        break;
      case 'out':
        if (m.r !== this.round || (this.phase !== 'play' && this.phase !== 'inter')) break;
        if (m.kind !== 'claim' && m.kind !== 'down') break;
        this.theirs = { kind: m.kind, time: +m.time || 0 };
        this.resolve();
        break;
      case 'atk':
        if (this.mode !== 'war' || this.phase !== 'play') break;
        this.warn(clamp(Math.round(m.tier) || 1, 1, WAR.CHARGES));
        break;
      case 'bye':
        this.lost(`Your ${this.other} left.`);
        break;
      default:
        if (this.mode === 'coop') this.coop.receive(m);
    }
  }

  heard(m) {
    const r = this.rival;
    const p = m.p || [];
    const v = m.v || [];
    r.x = +p[0] || 0;
    r.y = +p[1] || 0;
    r.z = +p[2] || 0;
    // on a ring the other game's x counts the laps its own hero ran: take it to the copy nearest this hero
    const w = this.g.world;
    if (w && w.ring) r.x = w.near(r.x, this.g.pc.pos.x);
    r.hl = m.hl === undefined ? -1 : clamp(+m.hl || 0, 0, 1);
    r.vx = +v[0] || 0;
    r.vy = +v[1] || 0;
    r.vz = +v[2] || 0;
    r.yaw = +m.yaw || 0;
    r.state = typeof m.ms === 'string' ? m.ms : 'RUN';
    r.hp = clamp(+m.hp || 0, 0, 1);
    r.lv = Math.max(1, Math.round(+m.lv) || 1);
    r.kills = Math.max(0, Math.round(+m.k) || 0);
    r.boss = m.boss === undefined ? -1 : +m.boss;
    r.gate = m.gate === undefined ? -1 : +m.gate;
    r.charges = clamp(Math.round(+m.ch) || 0, 0, WAR.CHARGES);
    r.down = !!m.dn;
    r.rev = clamp(+m.rev || 0, 0, 1);
    if (Array.isArray(m.wp)) r.gear = m.wp.slice(0, 8).filter((s) => typeof s === 'string').map((s) => ({ id: s.replace(/\+$/, ''), evo: s.endsWith('+') }));
    r.time = +m.time || 0;
    r.age = 0;
    r.seen = true;
    if (this.mode !== 'score') return;
    // a run that is over stays over, on the score it ended with
    if (!r.over) r.score = Math.max(r.score, Math.round(+m.sc) || 0);
    r.stage = clamp(Math.round(+m.stg) || 0, 0, SCORE_STAGES - 1);
    r.bosses = clamp(Math.round(+m.bo) || 0, 0, SCORE_STAGES);
    if (!r.over && (m.fin === 'down' || m.fin === 'clear')) {
      r.over = m.fin;
      r.score = Math.max(0, Math.round(+m.sc) || 0);
    }
    this.judge();
  }

  // ---------------------------------------------------------------- match flow

  begin(mode, seed, threat = this.threat, halo = this.halo) {
    this.mode = mode;
    this.threat = threatIndex(threat);
    this.halo = !!halo;
    this.seed = seed >>> 0;
    this.results = [];
    this.draws = {};
    this.meter = 0;
    this.charges = 0;
    this.sent = 0;
    this.taken = 0;
    this.incoming.length = 0;
    this.sweep = null;
    this.bosses = 0;
    this.bonus = 0;
    this.final = null;
    this.waiting = false;
    this.coop.reset();
    this.rival = this.freshRival();
    this.me.ready = false;
    this.them.ready = false;
    this.phase = 'count'; // set before the game starts the run, so the run starts frozen
    this.g.startVersus(this.me.hero, mode);
    this.startRound(0, true);
  }

  startRound(round, first = false) {
    const g = this.g;
    this.round = round;
    this.mine = null;
    this.theirs = null;
    this.phase = 'count';
    this.t = COUNTDOWN;
    this.shown = 0;
    this.ghost.fresh = true;
    this.rival.boss = -1;
    this.rival.gate = -1;
    g.vsStage(round, this.world(round), first);
    const md = MODES[this.mode];
    if (md.coop) g.ui.banner('CO-OP', this.halo ? 'Kills near you pay you both, and a fallen hero gets up when the other stands by them. The first of you all the way round the ring raises the boss shrine.' : 'Stay close: kills near you pay you both, and a fallen hero gets up when the other stands by them.', '#ffffff');
    else if (this.mode === 'score') g.ui.banner('HIGH SCORE CHALLENGE', 'One run each on the same maps. Kill, level up and take the bosses fast: the higher score when both runs are over wins.', '#ffffff');
    else if (this.mode === 'race') g.ui.banner(`ROUND ${round + 1}`, this.halo ? 'Run the ring to raise the boss shrine, then kill the boss. First kill takes the round.' : 'Find the gate, kill the boss. First kill takes the round.', '#ffffff');
    else g.ui.banner(md.name.toUpperCase(), `Outlast your rival. ${g.input.label('send')} sends what you have banked.`, '#ffffff');
  }

  /** Called every frame, in every state, while there is a link. */
  update(dt) {
    if (this.phase === 'off' || !this.link) return;
    const g = this.g;
    // keep-alive and the rival's silence
    this.silent += dt;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      if (this.running) {
        this.sendT = SEND_EVERY;
        this.sendState();
      } else {
        this.sendT = PING_EVERY;
        this.send({ t: 'ping' });
      }
    }
    if (this.silent > SILENCE) {
      this.lost(`Lost contact with your ${this.other}.`);
      return;
    }
    if (!this.running) return;
    if (this.sweep) {
      // not done where the round was decided: that can be the middle of a weapon's sweep through the horde
      const loot = this.sweep.loot;
      this.sweep = null;
      g.vsRoundOver(loot);
    }
    this.moveGhost(dt);

    if (this.phase === 'count') {
      this.t -= dt;
      const n = Math.ceil(this.t);
      if (n !== this.shown && n > 0) {
        this.shown = n;
        g.audio.play('ui', 0.8, 0.8);
      }
      if (this.t <= 0) {
        this.phase = 'play';
        g.ui.banner('GO', '', '#c8ff3e');
        g.audio.play('levelup', 0.7);
      }
    } else if (this.phase === 'play') {
      for (let i = this.incoming.length - 1; i >= 0; i--) {
        const a = this.incoming[i];
        a.t -= dt;
        if (a.t > 0) continue;
        this.incoming.splice(i, 1);
        this.spawnAttack(a.tier);
      }
      if (this.mode === 'coop') this.coop.update(dt); // may end the run or load the next stage
      if (this.mode === 'score') this.judge(); // this player may have just passed a rival whose run is over
    } else if (this.phase === 'done') {
      // the run is over: a few seconds on the moment it ended, then the end screen, following the rival's run
      this.t -= dt;
      this.waitT -= dt;
      if (this.t <= 0 && this.waitT <= 0) {
        const first = !this.waiting;
        this.waiting = true;
        this.waitT = 0.25;
        g.vsWait(this.waitInfo(), first);
      }
    } else if (this.phase === 'inter') {
      this.t -= dt;
      if (this.t <= 0) {
        if (this.decided) this.finish();
        else this.startRound(this.round + 1);
      }
    }
  }

  sendState() {
    const g = this.g;
    const pc = g.pc;
    const boss = g.enemies.boss;
    const gate = g.objects.gate;
    const coop = this.mode === 'coop';
    const msg = {
      t: 'st',
      dn: coop && this.coop.down ? 1 : 0,
      rev: coop ? r2(this.coop.revive) : 0,
      p: [r2(pc.pos.x), r2(pc.pos.y), r2(pc.pos.z)],
      v: [r2(pc.vel.x), r2(pc.vel.y), r2(pc.vel.z)],
      yaw: r2(g.cam.yaw),
      ms: pc.state,
      hp: r2(clamp(g.hp / g.stats.maxHp, 0, 1)),
      lv: g.level,
      k: g.kills,
      boss: boss && boss.alive ? r2(clamp(boss.hp / boss.maxHp, 0, 1)) : -1,
      gate: gate ? Math.round(Math.hypot(gate.x - pc.pos.x, gate.z - pc.pos.z)) : -1,
      ch: this.charges,
      time: r2(g.stageTime),
      // the weapons held, for the figure to wear: an id each, with + once evolved
      wp: g.run && g.run.weapons ? g.run.weapons.map((w) => w.def.id + (w.evo ? '+' : '')) : undefined,
    };
    // on a ring, how far round the lap is (1 once the shrine is up), for the other player's panel
    const hr = g.haloRun;
    if (hr) msg.hl = hr.done ? 1 : r2(clamp(Math.abs(hr.lap), 0, 0.99));
    if (this.mode === 'score') {
      const f = this.final; // a run that is over is sent as it ended
      msg.sc = this.runScore();
      msg.stg = f ? f.stage : g.stage || 0;
      msg.bo = this.bosses;
      if (f) Object.assign(msg, { fin: f.how, lv: f.level, k: f.kills });
    }
    this.send(msg);
    if (coop && this.phase === 'play') this.coop.sendHorde();
  }

  /** The rival's figure follows what was last heard, run forward a little, and eased so it does not jump. */
  moveGhost(dt) {
    const r = this.rival;
    const gh = this.ghost;
    r.age += dt;
    // in a High Score Challenge the two runs move through the stages apart: the rival is drawn only on the same one
    gh.show = r.seen && r.age < 3 && (this.mode !== 'score' || (!r.over && !this.final && r.stage === (this.g.stage || 0)));
    if (!gh.show) return;
    const lead = Math.min(r.age, 0.25);
    const tx = r.x + r.vx * lead;
    const ty = r.y + r.vy * lead;
    const tz = r.z + r.vz * lead;
    const far = Math.hypot(tx - gh.x, ty - gh.y, tz - gh.z) > 30;
    const k = gh.fresh || far ? 1 : 1 - Math.exp(-14 * dt);
    gh.fresh = false;
    gh.x += (tx - gh.x) * k;
    gh.y += (ty - gh.y) * k;
    gh.z += (tz - gh.z) * k;
    gh.yaw = r.yaw;
    gh.state = r.state;
    gh.vel.x = r.vx;
    gh.vel.y = r.vy;
    gh.vel.z = r.vz;
  }

  // ---------------------------------------------------------------- how a round ends

  /** The game's hooks: the stage boss fell, or the hero did. */
  onBossDead() {
    if (this.mode === 'race') this.outcome('claim');
    else if (this.mode === 'score' && this.phase === 'play') {
      // the boss scores, and so does the stage clock it left; the third one completes the run
      const g = this.g;
      this.bosses++;
      const bonus = clockBonus(g.stageTime);
      this.bonus += bonus;
      if (bonus > 0) g.ui.toast(`+${num(bonus)} score`, '#35e0c8', 'For the time left on the stage timer.');
      if (this.bosses >= SCORE_STAGES) this.endRun('clear');
    }
  }

  onDeath() {
    if (this.mode === 'coop') this.coop.goDown();
    else if (this.mode === 'score') this.endRun('down');
    else this.outcome('down');
  }

  // ---------------------------------------------------------------- how a High Score Challenge ends

  /** This player's run is over, by a fall or by the third boss. Its score stands from here. */
  endRun(how) {
    if (this.mode !== 'score' || this.phase !== 'play' || this.final) return;
    const g = this.g;
    this.final = { score: this.runScore(), how, stage: g.stage || 0, level: g.level, kills: g.kills };
    this.phase = 'done';
    this.t = LAST_BREAK;
    this.waitT = 0;
    this.waiting = false;
    this.incoming.length = 0;
    this.sweep = { loot: false };
    this.sendState(); // the rival hears it now, not a tick later
    const r = this.rival;
    const where = !r.seen ? '' : r.over ? ` Your rival's run ended on ${num(r.score)}.` : ` Your rival is still going on ${num(r.score)}.`;
    g.ui.banner(how === 'clear' ? 'RUN COMPLETE' : 'YOU FELL', `Final score ${num(this.final.score)}.${where}`, how === 'clear' ? '#c8ff3e' : '#ff5a5a');
    g.audio.play(how === 'clear' ? 'levelup' : 'roar', 0.8);
    this.judge();
  }

  /** Settle the match if what is known settles it (see decideScore). Runs whenever either score moves on. */
  judge() {
    if (this.mode !== 'score' || (this.phase !== 'play' && this.phase !== 'done')) return;
    const r = this.rival;
    const who = decideScore({ score: this.runScore(), over: !!this.final }, { score: r.score, over: !!r.over });
    if (who) this.settle(who);
  }

  settle(who) {
    const g = this.g;
    const playing = this.phase === 'play';
    this.results[0] = who;
    this.phase = 'inter';
    // a run still going stops on the pass, shown for a few seconds; the moment a run ended is shown out, and the end screen moves on at once
    this.t = playing ? LAST_BREAK : this.waiting ? 0 : Math.max(0, this.t);
    if (!playing) return;
    // only a run still going can pass the other: this player has won
    this.incoming.length = 0;
    this.sweep = { loot: false };
    g.ui.banner('YOU PASSED THEM', `${num(this.runScore())} beats your rival's final ${num(this.rival.score)}.`, '#c8ff3e');
    g.audio.play('levelup', 0.8);
  }

  /** What the end screen shows while this player's run is over and the rival's is not. */
  waitInfo() {
    const r = this.rival;
    const mine = this.final.score;
    const gap = mine - r.score;
    const clear = this.final.how === 'clear';
    const sub = !r.seen
      ? `Your final score is ${num(mine)}. Waiting to hear from your rival.`
      : `Your final score is ${num(mine)}. Your rival is still going on ${num(r.score)}, ${gap > 0 ? `${num(gap)} short of it` : 'level with it'}. They have to pass it before their run ends.`;
    return { title: clear ? 'RUN COMPLETE' : 'YOU FELL', clear, sub, rows: this.scoreRows(), linked: !!this.link, waiting: true };
  }

  /** The two runs side by side, for the end screen. */
  scoreRows() {
    const g = this.g;
    const r = this.rival;
    const mine = this.final || { score: this.runScore(), how: '', stage: g.stage || 0, level: g.level, kills: g.kills };
    return [
      ['Mode', MODES.score.name],
      ['Your score', num(mine.score)],
      ["Rival's score", r.seen ? num(r.score) : '?'],
      ['Your run', runText(mine.how, mine.stage)],
      ["Rival's run", r.seen ? runText(r.over, r.stage) : '?'],
      ['Your level', mine.level],
      ["Rival's level", r.seen ? r.lv : '?'],
      ['Your kills', mine.kills],
      ["Rival's kills", r.seen ? r.kills : '?'],
    ];
  }

  outcome(kind) {
    if (this.phase !== 'play' || this.mine) return;
    this.mine = { kind, time: this.g.stageTime };
    this.send({ t: 'out', r: this.round, kind, time: this.mine.time });
    this.resolve();
  }

  /**
   * Work out who has the round from what is known. Runs when either side's outcome arrives; in the
   * rare case both happen within the wire's delay it runs twice and the second run has the last word.
   */
  resolve() {
    const who = decide(this.mine, this.theirs, this.host);
    if (!who) return;
    const g = this.g;
    this.results[this.round] = who;
    const won = who === 'me';
    if (this.phase === 'play') {
      this.phase = 'inter';
      this.incoming.length = 0;
      this.sweep = { loot: won && !!this.mine && this.mine.kind === 'claim' };
    }
    this.t = this.decided ? LAST_BREAK : BREAK;
    const [a, b] = this.score;
    const how = won
      ? this.mine && this.mine.kind === 'claim'
        ? 'The boss is down.'
        : 'Your rival fell.'
      : this.theirs && this.theirs.kind === 'claim'
        ? 'Your rival killed the boss first.'
        : 'You fell.';
    if (this.mode === 'race') g.ui.banner(won ? 'ROUND WON' : 'ROUND LOST', `${how}  ${a} : ${b}`, won ? '#c8ff3e' : '#ff5a5a');
    else g.ui.banner(won ? 'RIVAL DOWN' : 'OVERRUN', how, won ? '#c8ff3e' : '#ff5a5a');
    g.audio.play(won ? 'levelup' : 'roar', 0.8);
  }

  finish() {
    const [a, b] = this.score;
    const won = a === b ? null : a > b; // null: a draw, which only a High Score Challenge can end in
    this.phase = 'over';
    this.ghost.show = false;
    this.g.vsEnd(won, this.summary(won, ''));
  }

  /** What the result screen shows. `won` is null for a draw. */
  summary(won, why) {
    const g = this.g;
    const r = this.rival;
    const [a, b] = this.score;
    const md = MODES[this.mode];
    if (this.mode === 'score') {
      const mine = this.final ? this.final.score : this.runScore();
      let sub = why;
      if (sub) sub += ` Your score was ${num(mine)}.`;
      else if (won === null) sub = `Both runs ended on ${num(mine)}.`;
      else if (won) sub = this.final ? `Your ${num(mine)} beat your rival's ${num(r.score)}.` : `You passed your rival's final ${num(r.score)} with your run still going.`;
      else sub = r.over ? `Your rival's ${num(r.score)} beat your ${num(mine)}.` : `Your rival passed your final ${num(mine)} with their run still going.`;
      return { sub, rows: this.scoreRows(), linked: !!this.link };
    }
    const rows = [['Mode', md.name]];
    if (this.mode === 'race') rows.push(['Rounds', `${a} : ${b}`]);
    rows.push(['Your level', g.level], ["Rival's level", r.seen ? r.lv : '?'], ['Your kills', g.kills], ["Rival's kills", r.seen ? r.kills : '?']);
    if (this.mode === 'war') rows.push(['Attacks sent', this.sent], ['Attacks taken', this.taken]);
    let sub = why;
    if (!sub) {
      if (this.mode === 'race') sub = won ? `You took the race ${a} to ${b}.` : `Your rival took the race ${b} to ${a}.`;
      else sub = won ? 'Your rival was overrun first.' : 'The horde got to you first.';
    }
    return { sub, rows, linked: !!this.link };
  }

  /** From the result screen back to the lobby, for another match on the same link. */
  again() {
    if (this.phase !== 'over' || !this.link) return false;
    this.phase = 'lobby';
    this.me.ready = false;
    this.sendLobby(true);
    this.changed();
    return true;
  }

  // ---------------------------------------------------------------- Horde War

  /** A kill fills the meter; a full meter is a charge; a fourth charge sends the first three on their way. */
  onKill(e) {
    if (this.mode !== 'war' || this.phase !== 'play') return;
    const g = this.g;
    this.meter += killPoints(e) * styleMul(g.pc.hspeed, !g.pc.onGround);
    const cost = chargeCost(g.stageTime / 60);
    let guard = 8;
    while (this.meter >= cost && guard-- > 0) {
      this.meter -= cost;
      if (this.charges >= WAR.CHARGES) this.sendAttack(true);
      this.charges++;
      g.audio.play('power', 0.5, 1 + this.charges * 0.15);
    }
  }

  /** How full the meter is toward the next charge, 0..1. */
  meterFrac() {
    return clamp(this.meter / chargeCost(this.g.stageTime / 60), 0, 1);
  }

  /** Spend every banked charge on the attack that many buys. */
  sendAttack(auto = false) {
    if (this.mode !== 'war' || this.phase !== 'play' || this.charges <= 0) return false;
    const tier = Math.min(this.charges, WAR.CHARGES);
    this.charges = 0;
    this.sent++;
    this.send({ t: 'atk', tier });
    const g = this.g;
    g.ui.toast(`Sent: ${ATTACKS[tier].name}`, '#35e0c8', auto ? 'Your charges were full, so it went by itself.' : '');
    g.audio.play('dash', 0.7, 1.3);
    return true;
  }

  /** An attack is on its way here. */
  warn(tier) {
    const g = this.g;
    this.incoming.push({ tier, t: WAR.WARN });
    this.taken++;
    g.ui.banner('INCOMING', `${ATTACKS[tier].name}: ${ATTACKS[tier].desc}`, '#ff5a5a');
    g.audio.play('roar', 0.7, 1.2);
  }

  spawnAttack(tier) {
    const g = this.g;
    const wave = attackWave(tier, g.stageTime / 60);
    const sp = g.director.spawnPoint();
    const x = sp.x;
    const z = sp.z;
    for (let i = 0; i < wave.n; i++) {
      const a = (i / wave.n) * TAU;
      const d = wave.n > 1 ? 2.2 : 0;
      g.enemies.spawn(wave.type, x + Math.cos(a) * d, z + Math.sin(a) * d, { ...wave.opts, sent: true });
    }
    g.fx.burst(x, g.world.surfaceAt(x, z) + 1, z, 0xff5a5a, 24, 8, 0.6);
  }
}
