// Gameplay clips: a described stretch of the real game, played for the camera. The films in src/cine
// are staged; these are not. A clip starts a real run, arranges it (a seed, a build, a horde), and
// then the game does what it does: its own enemies, weapons, damage, effects and sound.
//
// A clip is one small file in this folder (escalation.js is the one to copy), and this is what runs
// it. The same code runs it in two places:
//
//   node tools/clip.mjs check <id>     on the stand-in game (tools/lib/headless.mjs): no picture, but
//                                      every kill, blow and error, cut by cut, in a few seconds
//   python tools/clip.py <id>          in a real browser on the graphics card: the video, with sound
//
// ------------------------------------------------------------------ a clip
//
//   export default {
//     id: 'escalation',            the file's name, and the video's
//     hero: 'kai',                 skin: '', loadout: ''   (ids from src/data.js and src/skins.js)
//     seed: 7,                     the map and every dice roll. The same seed, the same video.
//     stage: 0,                    0 Verdant Hollow, 1 Sunken Dunes, 2 Ashen Reach
//     threat: 1,                   the game's difficulty level (1 is Standard)
//     numbers: false,              the game's damage numbers (they are many: off unless asked for)
//     hud: false,                  the game's own HUD (the recorder then photographs the page: slower)
//     calm: false,                 true: the lens does not jolt when the game shakes its camera
//     cards: 'first',              level-up cards as they come: 'first' | 'random' | 'hold' | (cards, k) => index
//     undying: false,              true: a killing blow refills the hero's health and is counted, not final
//     powers: true,                false: the power-ups an enemy drops once in a while do not fall (a Blast
//                                  clears the screen, a Frenzy speeds every weapon up), so that nothing but
//                                  the build decides a fight. One in 250 kills drops one: in a clip of a
//                                  thousand kills, leave them in only if you mean to.
//     camera, player:              the lens and the player of any cut that does not say its own (see below)
//     letter(k, T) {},             lettering over the whole clip, on top of each cut's own
//     fps: 60,
//     cuts: [ { ... }, ... ],      the shots, in order. A clip with no cuts is one cut: put the fields below on the clip.
//   };
//
// A cut:
//
//   name: 'level 10',              for the report
//   len: 3,                        seconds on screen
//   warm: 1,                       seconds played first and not shown (no sound either), so that the
//                                  first frame is already a fight. `t` runs from -warm up to 0 in them.
//   seed: 2,                       this cut's dice (default: its number). Two cuts with the same seed,
//                                  set-up and script play out the same: a later cut with `warm` set to an
//                                  earlier one's warm + len carries on exactly where that one stopped.
//   keep: true,                    do not start afresh: carry on from the cut before (same run, same horde).
//                                  With `skip: 4` four seconds go by unseen first (and `warm` after that).
//   setup(k) {},                   arrange things: k.build, k.horde, k.place, k.clock ... (below)
//   play(k, t, dt) {},             every frame, before the game steps: what is held and pressed NOW
//   player: 'stand',               a bot instead of, or as well as, play: 'kite' runs a circle, hops, dashes
//                                  and fetches gems; 'stand' stays put; both use the ability when something
//                                  is within 14 m. (The bot is stiff. Scripted moves look better.)
//   camera: (k, t) => k.above({ dist: 30 }),     where the lens is. Left out, it is the player's own camera.
//   letter(k, t) {},               lettering, drawn on k.ink (src/cine/type.js: Layer, shout). Tall frame:
//                                  x -28..28, y -50..50. Keep out of YouTube's way: nothing under y -30,
//                                  over y 42, or right of x 21 between y -35 and 5. `check` fails if not.
//
// ------------------------------------------------------------------ k, in setup / play / camera / letter
//
//   k.g                            the game (window.MEGALOCK, or the stand-in). Anything goes.
//   k.t, k.T                       seconds into the cut (below 0 while warming up), and into the clip
//   k.at(1.5)                      true on the one frame that second falls in: if (k.at(1.5)) k.press('dash')
//   k.hero                         where the hero is drawn: { x, y, z }
//   k.rnd()                        the cut's own dice, for a script's choices (never Math.random)
//
//   k.build({ weapons, tomes, volley, items, boons, level, holdLevel })
//       The hero's build, made of the level-up cards a run really deals, at their common worth:
//         weapons: { riptide: { count: 2, size: 3, evolve: true }, frost: {} }
//             each number is that many level-ups spent on that line of the weapon's own table
//             (damage, cooldown, size, count, knock ...); a weapon not yet held costs a card;
//             `evolve` needs what the game needs (level 7 and the weapon's tome) and costs one more
//         tomes: { might: 4 }      levels      volley: 2      "+1 Projectile" cards
//         items: { belt: 1 }       from chests, so no level      boons: { damage: 0.12 }  shrine boons, the same
//       The level is worked out from that: 1 + the cards spent (`level` may ask for more, never
//       less). It stays there for the cut unless holdLevel is false (XP is still picked up).
//   k.horde({ n, mix, ring, box, frame, clear, unseen, minutes, elite, seed })
//       Enemies, spawned by the game as its own director spawns them. mix: { grub: 6, brute: 1 }
//       (weights). Where: ring: [4, 22] metres round the hero; or box: [x0, z0, x1, z1], metres from
//       the hero (-Z is up the picture for a lens with no `turn`); or frame: 1.3, which fills the
//       picture the cut opens on and 30% more round it. `clear` metres round the hero are left empty,
//       and with unseen: true so is everything the lens can see (reinforcements walk in; they do not pop up).
//       minutes: how far into the stage they are from (0: 13 HP grubs; 6: three times that; a later
//       stage starts tougher, as in the game). The game itself never has more than 380 at once.
//       The same seed gives the same horde whoever the hero is. Returns them.
//   k.place(x, z, yaw)             stand the hero there (a run starts at 0, 0: flat for 16 m, open for 14)
//   k.clock(minutes)               the stage clock: how tough whatever the game spawns from now on is
//                                  (at 10 the game's own final swarm begins)
//   k.spawns(true)                 let the game's own director bring enemies (off unless asked for)
//   k.tank(hp)                     extra max HP, as a shrine boon, for a hero who must not fall
//   k.again()                      the cut's set-up over again, from scratch, in the middle of a cut: `warm`
//                                  seconds later the game is exactly where the cut's first frame had it.
//                                  For a loop with no join: call it `warm` seconds before the end, while the
//                                  picture is covered (k.flash) or empty, and the last frame runs into the first.
//                                  (k.lap is k.t until then and counts up from -warm after it: a script that
//                                  goes by k.lap does the same things both times. The check prints each cut's
//                                  state at its first and last frame, [start > end]: a loop has the same two.)
//
//   k.hold('forward', 'jump')      held this frame: forward back left right jump crouch dash
//   k.press('ability')             pressed now: jump crouch dash ability interact
//   k.face(yaw, pitch)             where the player's camera looks (yaw 0 is -Z; the hero runs that way)
//   k.faceTo(x, z)                 ... toward a point            k.nearest(range)   the nearest enemy, or null
//   k.runTo(x, z)                  face it and run; true once there
//   k.drive('kite')                one frame of the bot, from a script
//
//   k.above({ dist, tilt, turn, fov, ahead, aim, ease })
//       A lens over the hero: `dist` metres away, `tilt` degrees above the ground (90 is straight
//       down), looking along compass `turn` (radians; 0 looks toward -Z), `fov` degrees tall,
//       aimed `ahead` metres past the hero (which puts him lower in the picture) and `aim` metres up.
//       `ease` is how tightly it follows (8; 0 is rigid).
//   { pos: [x, y, z], at: [x, y, z], fov, roll, shake }     any lens you like, returned from `camera`
//   k.flash(0xffffff, 0.25, 0.9)   a flash over the whole picture, fading: a cut can hide in one
//   k.say('LV 10', { y: 33, size: 8 })     big struck letters (type.js: shout), `since` seconds ago
//   k.census()                     { alive, seen, cover }: enemies living, in the picture, and how much of it they fill
//
// ------------------------------------------------------------------ how it stays the same twice
//
// The game rolls its dice with Math.random. For a clip that is replaced by two seeded streams: one
// for the game itself, and one for everything that is only seen or heard (sparks, sound, the model,
// the props), which the stand-in game does not have. So the node check and the browser roll the same
// dice for the same game, as far as the stand-in goes, and two recordings are the same recording.
// Nothing reads the real clock: the recorder steps the game a frame at a time.

import * as THREE from 'three';
import { CHARACTERS, TOME_BY_ID, ITEM_BY_ID, heroAs, loadoutOf, xpForLevel } from '../data.js';
import { WEAPON_BY_ID, EVOLUTIONS, EVO_LEVEL, makeWeapon, evolveWeapon } from '../weapons.js';
import { ENEMY_TYPES } from '../enemies.js';
import { World } from '../world.js';
import { GAME } from '../config.js';
import { SHARED } from '../gfx.js';
import { mulberry32, mixSeed, clamp, TAU } from '../util.js';
import { Layer, shout } from '../cine/type.js';

const PLAY_LENS = Math.tan((80 * Math.PI) / 360); // half of what the lens takes in in play, at a metre (as cine/director.js)
const PLAY_DIST = 5.2; // how far behind the hero the player's camera sits (scene.js: ChaseCamera)
const RAD = Math.PI / 180;

/** YouTube lays its own things over these parts of a tall picture (src/cine/README.md): [x0, y0, x1, y1], in lettering units. */
export const KEEP_CLEAR = [
  { what: 'the title and channel (lowest fifth)', box: [-29, -51, 29, -30] },
  { what: 'the column of buttons on the right', box: [21, -35, 29, 5] },
  { what: 'the icons along the top', box: [-29, 42, 29, 51] },
];

// ------------------------------------------------------------------ the dice

const REAL_RANDOM = Math.random;
const dice = { sim: mulberry32(1), show: mulberry32(2), depth: 0, on: false };

function rollOn() {
  if (dice.on) return;
  dice.on = true;
  Math.random = () => (dice.depth > 0 ? dice.show() : dice.sim());
}
function rollOff() {
  dice.on = false;
  Math.random = REAL_RANDOM;
}
/** Run `fn` with the dice of what is only seen and heard, so that it takes none of the game's. */
function aside(fn) {
  dice.depth++;
  try {
    return fn();
  } finally {
    dice.depth--;
  }
}
/** Run `fn` with the game's dice swapped for `rnd`, so that what it rolls does not depend on what came before. */
function withDice(rnd, fn) {
  const keep = dice.sim;
  dice.sim = rnd;
  try {
    return fn();
  } finally {
    dice.sim = keep;
  }
}

/**
 * Everything `obj` does from now on rolls the dice of what is only seen and heard. For the parts of
 * the real game that the stand-in does not have (the effects, the sound, the model, the props, the HUD).
 */
function shield(obj) {
  if (!obj || typeof obj !== 'object' || Object.prototype.hasOwnProperty.call(obj, '__clipShield')) return;
  const seen = new Set(['constructor']);
  for (let o = obj; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const key of Object.getOwnPropertyNames(o)) {
      if (seen.has(key)) continue;
      seen.add(key);
      const d = Object.getOwnPropertyDescriptor(o, key);
      if (!d || typeof d.value !== 'function') continue;
      const fn = d.value;
      obj[key] = function (...a) {
        dice.depth++;
        try {
          return fn.apply(this, a);
        } finally {
          dice.depth--;
        }
      };
    }
  }
  Object.defineProperty(obj, '__clipShield', { value: true });
}

// ------------------------------------------------------------------ small things

const hashOf = (h, v) => Math.imul(h ^ (v | 0), 16777619) >>> 0;
const hex = (c) => (c && typeof c === 'object' ? ((clamp(c.r, 0, 1) * 255) << 16) | ((clamp(c.g, 0, 1) * 255) << 8) | (clamp(c.b, 0, 1) * 255) : c | 0);
const _v = new THREE.Vector3();
const _at = new THREE.Vector3();

/** A clip as the kit runs it: every cut with everything it left to the clip filled in. */
export function cutsOf(clip) {
  const list = clip.cuts && clip.cuts.length ? clip.cuts : [clip];
  return list.map((c, i) => ({
    name: c.name || `cut ${i}`,
    len: c.len || 3,
    warm: Math.max(0, c.warm || 0),
    skip: Math.max(0, c.skip || 0),
    keep: !!c.keep && i > 0,
    seed: c.seed === undefined ? i : c.seed,
    setup: c.setup || null,
    play: c.play || null,
    player: c.player === undefined ? clip.player : c.player,
    camera: c.camera === undefined ? clip.camera : c.camera,
    letter: c.letter || null,
  }));
}

/** How long a clip is, in seconds. */
export const lengthOf = (clip) => cutsOf(clip).reduce((n, c) => n + c.len, 0);

// ------------------------------------------------------------------ a clip being played

/**
 * Clip `clip` on game `g`. opts: { fps: 60, w: 1080, h: 1920, hero, skin, loadout, seed (each
 * instead of the clip's own: a versus clip is recorded once a hero), page: true in the browser,
 * paint(layer): put the lettering on the picture, draws(g): what the stand-in game's frame draws,
 * tick(T): the clip's clock, told before each frame is played (the recorder's sound runs on it) }.
 *
 *   const take = new Take(g, clip, opts);
 *   take.begin();                  // the run, the first cut's set-up and warm-up
 *   while (take.step()) { ... }    // one frame each: the game has stepped and is ready to be drawn
 *   take.end();                    // the game's keys, camera and dice are its own again
 *   take.report()                  // what happened, cut by cut
 */
export class Take {
  constructor(g, clip, opts = {}) {
    this.g = g;
    this.clip = clip;
    this.opts = opts;
    this.page = !!opts.page;
    this.fps = opts.fps || clip.fps || 60;
    this.dt = 1 / this.fps;
    this.w = opts.w || 1080;
    this.h = opts.h || 1920;
    this.heroId = opts.hero || clip.hero || 'zip';
    this.skin = opts.skin !== undefined && opts.skin !== null ? opts.skin : clip.skin || '';
    this.loadout = opts.loadout !== undefined && opts.loadout !== null ? opts.loadout : clip.loadout || '';
    this.seed = opts.seed !== undefined && opts.seed !== null ? +opts.seed : clip.seed === undefined ? 7 : clip.seed;
    this.stage = clip.stage || 0;
    const ch = CHARACTERS.find((c) => c.id === this.heroId);
    if (!ch) throw new Error(`clip ${clip.id}: no hero "${this.heroId}". There are: ${CHARACTERS.map((c) => c.id).join(' ')}`);
    if (this.loadout && !loadoutOf(ch.id, this.loadout)) throw new Error(`clip ${clip.id}: ${ch.name} has no loadout "${this.loadout}"`);
    this.character = heroAs(ch, this.loadout);

    this.cuts = cutsOf(clip).map((c) => ({ ...c, frames: Math.max(1, Math.round(c.len * this.fps)), warmFrames: Math.round(c.warm * this.fps), skipFrames: Math.round(c.skip * this.fps) }));
    this.frames = this.cuts.reduce((n, c) => n + c.frames, 0);
    this.length = this.frames / this.fps;

    this.ink = new Layer();
    this.ink.w = (50 * this.w) / this.h;
    this.said = [];
    this.flashes = [];
    this.lens = new THREE.PerspectiveCamera(80, this.w / this.h, 0.1, 900); // where the picture is taken from, kept here too for the stand-in game
    this.follow = null; // the point a lens over the hero follows, eased
    this.hero = { x: 0, y: 0, z: 0 };
    this.spec = null;

    this.lap = 0; // seconds into the cut, or since k.again() less the warm-up
    this.lap0 = 0;
    this.i = 0; // frames shown so far
    this.ci = -1;
    this.fi = 0;
    this.t = 0;
    this.T = 0;
    this.live = false; // this frame is one that is shown
    this.cut = null;
    this.rnd = mulberry32(1);
    this.errors = [];
    this.notes = [];
    this.rows = [];
    this.died = null;
    this.downs = 0;
    this.hurt = 0;
    this.hits = 0;
    this.carry = { run: null, kills: 0, dealt: 0 }; // what the runs before this one did (every fresh cut is a new run)
    this.held = new Set();
    this.pressed = new Set();
    this.undo = [];
  }

  // ---------------------------------------------------------------- start and stop

  begin() {
    const g = this.g;
    rollOn();
    this.undo.push(rollOff);
    this.reseed('begin');
    this.takeKeys();
    this.countBlows();
    if (this.page) {
      // what the stand-in has no part of rolls its own dice (see the top of this file)
      for (const part of [g.fx, g.audio, g.model, g.ui, g.objects, g.cam, g.builder, g.lighting, g.post, g.dev]) shield(part);
      for (const name of ['sync', 'buildScene', 'previewCharacter', 'leaveTitleShot']) {
        const fn = g[name];
        if (typeof fn === 'function') g[name] = (...a) => aside(() => fn.apply(g, a));
      }
      this.takeLens();
    }
    if (this.clip.powers === false) {
      // the dice are still rolled for them, so the rest of the fight is the one it would have been
      const p = g.pickups;
      const own = Object.prototype.hasOwnProperty.call(p, 'dropPower') ? p.dropPower : null;
      p.dropPower = () => {};
      this.undo.push(() => {
        if (own) p.dropPower = own;
        else delete p.dropPower;
      });
    }
    const numbers = g.fx.showNumbers;
    g.fx.showNumbers = !!this.clip.numbers;
    this.undo.push(() => (g.fx.showNumbers = numbers));
    this.world = aside(() => new World(this.seed, this.stage).generate());
    this.startCut(0);
    return this;
  }

  /** On by one frame of the clip. False when there are no more: the frame it has just stepped is the one to draw. */
  step() {
    if (this.i >= this.frames) return false;
    if (this.fi >= this.cut.frames) {
      this.closeRow();
      this.startCut(this.ci + 1);
    }
    this.frame(true);
    this.fi++;
    this.i++;
    if (this.i >= this.frames) this.closeRow();
    return true;
  }

  end() {
    for (const f of this.undo.reverse()) f();
    this.undo = [];
    SHARED.uInk.value = 1;
  }

  reseed(key) {
    const s = mixSeed(this.seed, `${this.clip.id || 'clip'}:${key}`);
    dice.sim = mulberry32(mixSeed(s, 'game'));
    dice.show = mulberry32(mixSeed(s, 'show'));
    this.rnd = mulberry32(mixSeed(s, 'script'));
    this.g.rnd = mulberry32(mixSeed(s, 'cards'));
  }

  // ---------------------------------------------------------------- cuts

  startCut(n) {
    const g = this.g;
    const cut = (this.cut = this.cuts[n]);
    this.ci = n;
    this.fi = 0;
    this.lap0 = 0;
    this.T = this.i / this.fps;
    if (this.opts.tick) this.opts.tick(this.T);
    if (!cut.keep) this.fresh();
    else for (let i = 0; i < cut.skipFrames; i++) this.unseen(-(cut.warm + (cut.skipFrames - i) * this.dt));
    this.arrange();
    for (let i = 0; i < cut.warmFrames; i++) this.unseen(-(cut.warmFrames - i) * this.dt);
    const c = this.census();
    this.row = { cut: n, name: cut.name, len: cut.frames / this.fps, level: g.level, from: c, kills: this.kills(), dealt: this.dealt(), hurt: this.hurt, hits: this.hits, downs: this.downs, lowest: g.hp, start: this.print(), said: new Set(), faults: [] };
  }

  /** The cut's own set-up, with the hero stood at the start and the lens brought to him. */
  arrange() {
    const g = this.g;
    this.t = -this.cut.warm;
    const p = g.pc.pos;
    this.hero = { x: p.x, y: p.y, z: p.z };
    this.follow = null;
    if (this.cut.setup) this.cut.setup(this);
    this.hero = { x: p.x, y: p.y, z: p.z };
    this.follow = null;
  }

  /** A new run, as the title screen's Start would make it, on this clip's map, with this cut's dice. */
  fresh() {
    const g = this.g;
    const cut = this.cut;
    this.reseed(`cut${cut.seed}`);
    if (g.run && this.carry.run === g.run) {
      // the run about to be thrown away: what it did still counts in the report
      this.carry.kills += g.kills;
      this.carry.dealt += this.runDealt();
    }
    g.resetRun(this.character, true); // no Workshop upgrades: whoever records it gets the same hero
    this.carry.run = g.run;
    g.run.dev = true; // nothing of this goes into a save
    g.threat = this.clip.threat === undefined ? 1 : this.clip.threat;
    g.time = 0;
    g.gfxTime = 30; // the wind and the clouds start from the same place too
    g.acc = 0;
    g.model.setCharacter(this.character, this.skin);
    g.run.weapons.push(makeWeapon(WEAPON_BY_ID[this.character.weapon]));
    g.applyStats(true);
    g.leaveTitleShot();
    g.loadStage(this.stage, this.world);
    if (this.page) {
      // the figure keeps its own clocks (its idle sway, its stride), and they had been running since
      // the title screen came up, for however long that was: every cut starts them from nothing
      const m = g.model;
      for (const key of ['time', 'phase', 'turn']) if (typeof m[key] === 'number') m[key] = 0;
      if (typeof m.yaw === 'number') m.yaw = g.cam.yaw;
      if (m.pose && typeof m.pose === 'object') for (const key in m.pose) if (typeof m.pose[key] === 'number') m.pose[key] = 0;
    }
    g.enemies.pool.length = 0; // enemies kept from a cut before would carry what was done to them
    this.evenIds();
    this.reseed(`cut${cut.seed}`); // building the stage rolls dice in a browser that the stand-in does not: start level
    g.cheats.noSpawn = true;
    g.ui.buildBar();
    g.ui.show(null);
    g.play();
    this.clearEffects();
    if (this.clip.undying) {
      g.die = () => {
        this.downs++;
        g.hp = g.stats.maxHp;
      };
    }
    if (this.opts.tidy) this.opts.tidy();
  }

  /** The cut's set-up over again, in the middle of it (see the top of this file). */
  again() {
    this.fresh();
    this.arrange();
    this.t = this.fi / this.fps;
    this.lap0 = this.fi + this.cut.warmFrames;
    this.lap = (this.fi - this.lap0) / this.fps;
  }

  /**
   * A lancer circles to the left or right by whether its number is odd, and the numbers run on for
   * as long as the page lives. Start every cut on an odd one, so that a cut played twice is the same twice.
   */
  evenIds() {
    const g = this.g;
    const p = g.pc.pos;
    withDice(mulberry32(1), () => {
      const e = g.enemies.spawn('grub', p.x, p.z);
      if (e.id % 2) g.enemies.spawn('grub', p.x, p.z);
    });
    g.enemies.clear();
    g.enemies.pool.length = 0;
  }

  /** Sparks, dust and bolts left in the air by the cut before do not belong in this one. */
  clearEffects() {
    const fx = this.g.fx;
    if (!fx || !ArrayBuffer.isView(fx.pLife)) return; // the stand-in has none
    for (let i = 0; i < fx.pLife.length; i++) if (fx.pLife[i] > 0) fx.pLife[i] = 1e-9;
    for (let i = 0; i < fx.dLife.length; i++) if (fx.dLife[i] > 0) fx.dLife[i] = 1e-9;
    for (const list of [fx.bolts, fx.rings, fx.slashes, fx.numbers]) if (Array.isArray(list)) list.length = 0;
  }

  /** A frame that is played and not shown: no sound, no lettering. */
  unseen(t) {
    const a = this.g.audio;
    const vol = a.volume;
    a.volume = 0;
    this.t = t;
    this.frame(false);
    a.volume = vol;
  }

  // ---------------------------------------------------------------- a frame

  frame(live) {
    const g = this.g;
    const cut = this.cut;
    this.live = live;
    if (live) {
      this.t = this.fi / this.fps;
      this.T = this.i / this.fps;
      if (this.opts.tick) this.opts.tick(this.T);
    }
    this.lap = live ? (this.fi - this.lap0) / this.fps : this.t;
    this.held.clear();
    try {
      if (g.state === 'play') {
        this.pickCards();
        if (cut.play) cut.play(this, this.t, this.dt);
        if (cut.player) this.drive(cut.player);
      }
      g.step(this.dt);
      if (this.opts.draws) aside(() => this.opts.draws(g));
    } catch (e) {
      if (this.errors.length < 10) this.errors.push({ cut: this.ci, t: +this.t.toFixed(2), message: e.message, stack: String(e.stack || '').split('\n').slice(1, 5).join('\n') });
    }
    if (g.state !== 'play' && !this.died) this.died = { cut: this.ci, t: +this.t.toFixed(2), state: g.state };
    if (!this.page) {
      const p = g.pc.pos;
      aside(() => this.point(this.lens, p.x, p.y, p.z, this.dt, null));
    }
    this.letter(live);
    if (this.row && live) {
      this.row.lowest = Math.min(this.row.lowest, g.hp);
    }
  }

  letter(live) {
    const L = this.ink;
    L.clear();
    if (live) {
      try {
        if (this.cut.letter) this.cut.letter(this, this.t);
        if (this.clip.letter && this.clip.letter !== this.cut.letter) this.clip.letter(this, this.T);
      } catch (e) {
        if (this.errors.length < 10) this.errors.push({ cut: this.ci, t: +this.t.toFixed(2), message: `lettering: ${e.message}`, stack: '' });
      }
      this.flashes = this.flashes.filter((f) => f.t < f.secs);
      for (const f of this.flashes) {
        L.fill(f.color, { alpha: f.alpha * (1 - f.t / f.secs) ** 2 });
        f.t += this.dt;
      }
    }
    if (this.opts.paint) this.opts.paint(L);
  }

  closeRow() {
    const g = this.g;
    const r = this.row;
    if (!r || r.to) return;
    r.to = this.census();
    r.kills = this.kills() - r.kills;
    r.dealt = Math.round(this.dealt() - r.dealt);
    r.hurt = Math.round(this.hurt - r.hurt);
    r.hits = this.hits - r.hits;
    r.downs = this.downs - r.downs;
    r.lowest = Math.round(r.lowest);
    r.hp = Math.round(g.hp);
    r.maxHp = Math.round(g.stats.maxHp);
    r.endLevel = g.level;
    r.end = this.print();
    r.said = [...r.said];
    r.build = `${g.run.weapons.map((w) => `${w.evo ? w.evo.name : w.def.name} ${w.level}`).join(', ')}${g.run.tomes.length ? ' | ' + g.run.tomes.map((t) => `${t.def.id} ${t.level}`).join(', ') : ''}`;
    this.rows.push(r);
  }

  /** What happened: a plain object, ready for JSON. */
  report() {
    return {
      id: this.clip.id,
      hero: this.character.id,
      loadout: this.loadout,
      skin: this.skin,
      seed: this.seed,
      size: `${this.w}x${this.h}`,
      fps: this.fps,
      frames: this.frames,
      length: +this.length.toFixed(3),
      cuts: this.rows,
      died: this.died,
      errors: this.errors,
      notes: this.notes,
      drawFaults: this.g.batch && this.g.batch.faults ? this.g.batch.faults.slice() : [],
    };
  }

  // ---------------------------------------------------------------- the game's keys, blows and lens, taken over

  takeKeys() {
    const inp = this.g.input;
    const own = {};
    for (const k of ['down', 'take', 'clearEdges']) own[k] = Object.prototype.hasOwnProperty.call(inp, k) ? inp[k] : null;
    inp.down = (a) => this.held.has(a);
    inp.take = (a) => this.pressed.delete(a);
    inp.clearEdges = () => this.pressed.clear();
    this.undo.push(() => {
      for (const k in own) {
        if (own[k]) inp[k] = own[k];
        else delete inp[k];
      }
    });
  }

  /** Count the blows that land on the hero, without changing how they land. */
  countBlows() {
    const g = this.g;
    const had = Object.prototype.hasOwnProperty.call(g, 'hurtPlayer') ? g.hurtPlayer : null;
    const hurt = g.hurtPlayer;
    g.hurtPlayer = (dmg, src) => {
      const before = g.hp + (g.shield || 0);
      const downs = this.downs;
      const r = hurt.call(g, dmg, src);
      const lost = this.downs > downs ? before : before - g.hp - (g.shield || 0);
      if (lost > 0) {
        this.hurt += lost;
        this.hits++;
      }
      return r;
    };
    const die = Object.prototype.hasOwnProperty.call(g, 'die') ? g.die : null;
    this.undo.push(() => {
      if (had) g.hurtPlayer = had;
      else delete g.hurtPlayer;
      if (die) g.die = die;
      else delete g.die;
    });
  }

  /** The real game's camera is moved by ChaseCamera.update (scene.js), from Game.sync: that is where a cut's lens goes in. */
  takeLens() {
    const rig = this.g.cam;
    const take = this;
    const chase = rig.update;
    const own = Object.prototype.hasOwnProperty.call(rig, 'update');
    rig.update = function (dt, px, py, pz, crouch, speed, world) {
      const spec = take.specAt(px, py, pz, dt);
      if (!spec) {
        SHARED.uInk.value = 1;
        return chase.call(this, dt, px, py, pz, crouch, speed, world);
      }
      take.aim(this.camera, spec, dt, this);
      take.lens.copy(this.camera, false);
    };
    this.undo.push(() => {
      if (own) rig.update = chase;
      else delete rig.update;
    });
  }

  /** What the cut's `camera` says for this frame, with the hero drawn at (px, py, pz). null: the player's own camera. */
  specAt(px, py, pz, dt) {
    this.hero = { x: px, y: py, z: pz };
    this.lensDt = dt;
    const c = this.cut ? this.cut.camera : null;
    const spec = typeof c === 'function' ? c(this, Math.max(this.t, 0)) : c || null;
    this.spec = spec;
    return spec;
  }

  /** Point `cam` for this frame: the cut's lens, or (on the stand-in, which has no chase camera) about where the player's would be. */
  point(cam, px, py, pz, dt, rig) {
    const spec = this.specAt(px, py, pz, dt);
    if (spec) return this.aim(cam, spec, dt, rig);
    const g = this.g;
    const yaw = g.cam.yaw || 0;
    const pitch = g.cam.pitch || 0;
    const f = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const pivot = [px + Math.cos(yaw) * 0.55, py + 1.95, pz - Math.sin(yaw) * 0.55];
    return this.aim(cam, { pos: pivot.map((v, i) => v - f[i] * PLAY_DIST), at: pivot.map((v, i) => v + f[i] * 20), fov: g.settings && g.settings.fov ? g.settings.fov : 80, shake: 0 }, dt, null);
  }

  /** Put a lens ({ pos, at, fov, roll, shake }) on a camera. `rig` is the game's chase camera, whose jolts it keeps. */
  aim(cam, s, dt, rig) {
    cam.position.set(s.pos[0], s.pos[1], s.pos[2]);
    cam.up.set(0, 1, 0);
    _at.set(s.at[0], s.at[1], s.at[2]);
    cam.lookAt(_at);
    if (s.roll) cam.rotateZ(s.roll);
    const fov = s.fov || 40;
    if (rig && rig.shake > 0.001) {
      // the game's own jolts (a blow landed, a blast went off), as big in this picture as in the player's
      const k = this.clip.calm ? 0 : rig.shake * (s.shake === undefined ? 0.6 : s.shake) * ((cam.position.distanceTo(_at) * Math.tan(fov * RAD * 0.5)) / (PLAY_DIST * PLAY_LENS));
      cam.translateX((Math.random() - 0.5) * k);
      cam.translateY((Math.random() - 0.5) * k);
      rig.shake *= Math.exp(-9 * dt);
    }
    if (Math.abs(cam.fov - fov) > 1e-6 || Math.abs(cam.aspect - this.w / this.h) > 1e-6) {
      cam.fov = fov;
      cam.aspect = this.w / this.h;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    if (rig) {
      // the ink lines are made for the wide lens of play: through a long one they would come out thicker
      SHARED.uInk.value = Math.tan(fov * RAD * 0.5) / PLAY_LENS;
      if (rig.target) rig.target.copy(_at);
    }
  }

  // ---------------------------------------------------------------- set-up

  build(spec = {}) {
    const g = this.g;
    const run = g.run;
    let cards = 0;
    const evolving = [];
    for (const [id, ups] of Object.entries(spec.weapons || {})) {
      const def = WEAPON_BY_ID[id];
      if (!def) throw new Error(`build: no weapon "${id}"`);
      let w = run.weapons.find((x) => x.def.id === id);
      if (!w) {
        if (run.weapons.length >= GAME.WEAPON_SLOTS) throw new Error(`build: ${def.name} would be a fifth weapon. A run holds ${GAME.WEAPON_SLOTS}.`);
        w = makeWeapon(def);
        run.weapons.push(w);
        cards++;
      }
      for (const [stat, n] of Object.entries(ups || {})) {
        if (stat === 'evolve') {
          if (n) evolving.push(w);
          continue;
        }
        const u = def.ups.find((x) => x.stat === stat);
        if (!u) throw new Error(`build: ${def.name} has no "${stat}" to level. It has: ${def.ups.map((x) => x.stat).join(', ')}`);
        for (let i = 0; i < n; i++) {
          if (u.mul !== undefined) w.s[stat] *= u.mul;
          else w.s[stat] = (w.s[stat] || 0) + u.add;
          w.level++;
          cards++;
        }
      }
    }
    for (const [id, n] of Object.entries(spec.tomes || {})) {
      const def = TOME_BY_ID[id];
      if (!def) throw new Error(`build: no tome "${id}"`);
      let t = run.tomes.find((x) => x.def === def);
      if (!t) {
        if (run.tomes.length >= GAME.TOME_SLOTS) throw new Error(`build: ${def.name} would be a fifth tome. A run holds ${GAME.TOME_SLOTS}.`);
        t = { def, level: 0, value: 0 };
        run.tomes.push(t);
      }
      t.level += n;
      t.value += def.per * n;
      cards += n;
    }
    for (const w of evolving) {
      const evo = EVOLUTIONS[w.def.id];
      if (w.evo) continue;
      if (w.level < EVO_LEVEL) throw new Error(`build: ${w.def.name} is level ${w.level}. It evolves at ${EVO_LEVEL}.`);
      if (!run.tomes.some((t) => t.def.id === evo.tome)) throw new Error(`build: ${w.def.name} evolves with the ${TOME_BY_ID[evo.tome].name} ("${evo.tome}"), which this build does not hold.`);
      evolveWeapon(w, run);
      cards++;
    }
    if (spec.volley) {
      run.boons.count = (run.boons.count || 0) + spec.volley;
      cards += spec.volley;
    }
    for (const [id, n] of Object.entries(spec.items || {})) {
      const def = ITEM_BY_ID[id];
      if (!def) throw new Error(`build: no item "${id}"`);
      const have = run.items.find((x) => x.def === def);
      if (have) have.count += n;
      else run.items.push({ def, count: n });
    }
    for (const [stat, v] of Object.entries(spec.boons || {})) {
      if (!(stat in run.boons)) throw new Error(`build: no boon "${stat}". There are: ${Object.keys(run.boons).join(', ')}`);
      run.boons[stat] += v;
    }
    const spent = (this.spent = (this.spent && this.spentRun === run ? this.spent : 0) + cards);
    this.spentRun = run;
    const level = Math.max(1 + spent, spec.level || 0);
    if (spec.level && spec.level < 1 + spent) throw new Error(`build: that is ${spent} level-up cards, so the hero is level ${1 + spent} at least, not ${spec.level}`);
    g.level = level;
    g.run.level = level;
    g.xp = 0;
    g.xpNeed = spec.holdLevel === false ? xpForLevel(level) : Infinity;
    g.pendingLevels = 0;
    g.applyStats(true);
    g.ui.buildBar();
    return level;
  }

  horde(o = {}) {
    const g = this.g;
    const n = o.n || 100;
    const mix = Object.entries(o.mix || { grub: 1 });
    for (const [type] of mix) if (!ENEMY_TYPES[type]) throw new Error(`horde: no enemy "${type}". There are: ${Object.keys(ENEMY_TYPES).join(' ')}`);
    const total = mix.reduce((s, [, w]) => s + w, 0);
    const rnd = mulberry32(mixSeed(this.seed, `horde${o.seed === undefined ? 1 : o.seed}`));
    const p = g.pc.pos;
    const world = g.world;
    const clear = o.clear === undefined ? 3 : o.clear;
    // where: a ring round the hero, or the picture the cut opens on (and some way out of it)
    let spot;
    if (o.frame) {
      const view = this.groundView();
      const m = o.frame === true ? 1.3 : o.frame;
      spot = () => view((rnd() * 2 - 1) * m, (rnd() * 2 - 1) * m);
    } else if (o.box) {
      const [x0, z0, x1, z1] = o.box;
      spot = () => ({ x: p.x + x0 + (x1 - x0) * rnd(), z: p.z + z0 + (z1 - z0) * rnd() });
    } else {
      const [r0, r1] = o.ring || [5, 22];
      spot = () => {
        const a = rnd() * TAU;
        const r = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * rnd());
        return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
      };
    }
    // unseen: nowhere the lens can see as things stand (or, before a cut has begun, as it opens)
    let lens = null;
    if (o.unseen) {
      lens = new THREE.PerspectiveCamera(80, this.w / this.h, 0.1, 900);
      const t = this.t;
      this.t = Math.max(t, 0);
      aside(() => this.point(lens, p.x, p.y, p.z, 0, null));
      this.t = t;
      if (!this.live) this.follow = null;
    }
    const hidden = (q) => {
      if (!lens) return true;
      _v.set(q.x, world.heightAt(q.x, q.z) + 0.6, q.z).project(lens);
      return Math.abs(_v.x) > 1.15 || Math.abs(_v.y) > 1.1 || _v.z > 1 || _v.z < -1;
    };
    const made = [];
    const clock = g.stageTime;
    if (o.minutes !== undefined) g.stageTime = o.minutes * 60;
    withDice(rnd, () => {
      for (let i = 0; i < n; i++) {
        let at = null;
        for (let tries = 0; tries < (lens ? 40 : 12) && !at; tries++) {
          const q = spot();
          if (!q || Math.hypot(q.x - p.x, q.z - p.z) < clear || Math.hypot(q.x - p.x, q.z - p.z) > 60 || !hidden(q)) continue;
          if (world.playEdge(q.x, q.z) < 4 || world.pointInBox(q.x, world.heightAt(q.x, q.z) + 0.6, q.z, 0.7)) continue;
          at = q;
        }
        let pick = rnd() * total;
        let type = mix[0][0];
        for (const [id, w] of mix) {
          pick -= w;
          if (pick <= 0) {
            type = id;
            break;
          }
        }
        if (!at) continue;
        made.push(g.enemies.spawn(type, at.x, at.z, { elite: o.elite ? rnd() < o.elite : false, affix: o.affix }));
      }
    });
    g.stageTime = clock;
    g.enemies.count = g.enemies.list.length;
    // the game draws no more of a kind than it has room for
    const by = {};
    for (const e of g.enemies.list) if (e.alive && !e.boss) by[e.type.id] = (by[e.type.id] || 0) + 1;
    for (const id in by) if (by[id] > ENEMY_TYPES[id].cap) this.note(`${by[id]} ${id}s are up, and the game draws ${ENEMY_TYPES[id].cap} at most`);
    return made;
  }

  /** (u, v) of the picture the cut opens on (-1..1 each way, v up) to the spot on the ground it shows, or null if it shows sky. */
  groundView() {
    const g = this.g;
    const p = g.pc.pos;
    const cam = new THREE.PerspectiveCamera(80, this.w / this.h, 0.1, 900);
    const t = this.t;
    this.t = 0;
    this.follow = null;
    aside(() => this.point(cam, p.x, p.y, p.z, 0, null));
    this.t = t;
    this.follow = null;
    const y0 = p.y;
    return (u, v) => {
      _v.set(u, v, 0.5).unproject(cam).sub(cam.position);
      if (_v.y > -1e-4) return null;
      const k = (y0 - cam.position.y) / _v.y;
      return { x: cam.position.x + _v.x * k, z: cam.position.z + _v.z * k };
    };
  }

  place(x, z, yaw) {
    const g = this.g;
    g.pc.teleport(x, g.world.surfaceAt(x, z) + 0.1, z);
    g.pc.onGround = true;
    if (yaw !== undefined) g.cam.yaw = yaw;
    this.follow = null;
  }

  clock(minutes) {
    this.g.stageTime = Math.max(0, minutes * 60);
  }

  spawns(on = true) {
    this.g.cheats.noSpawn = !on;
  }

  tank(hp) {
    const g = this.g;
    g.run.boons.maxHp += hp;
    g.applyStats(true);
  }

  note(text) {
    if (!this.notes.includes(text)) this.notes.push(text);
  }

  // ---------------------------------------------------------------- playing

  /** Is this the frame that second `secs` of the cut falls in? */
  at(secs) {
    return Math.floor(secs * this.fps + 1e-6) === Math.round(this.t * this.fps);
  }

  hold(...actions) {
    for (const a of actions) this.held.add(a);
  }

  press(action) {
    this.pressed.add(action);
  }

  face(yaw, pitch) {
    const cam = this.g.cam;
    cam.yaw = yaw;
    if (pitch !== undefined) cam.pitch = pitch;
  }

  faceTo(x, z) {
    const p = this.g.pc.pos;
    this.g.cam.yaw = Math.atan2(-(x - p.x), -(z - p.z));
  }

  runTo(x, z, near = 0.6) {
    const p = this.g.pc.pos;
    if (Math.hypot(x - p.x, z - p.z) <= near) return true;
    this.faceTo(x, z);
    this.hold('forward');
    return false;
  }

  nearest(range = 40) {
    const p = this.g.pc.pos;
    return this.g.enemies.nearest(p.x, p.z, range);
  }

  /** Is the hero's ability ready to use? */
  ready() {
    const ab = this.g.ability;
    return !!(ab && ab.def && ab.cd <= 0);
  }

  pickCards() {
    const g = this.g;
    const tray = g.ui.tray;
    const how = this.clip.cards === undefined ? 'first' : this.clip.cards;
    if (!tray || how === 'hold') return;
    const cards = tray.cards || [];
    let i = 0;
    if (how === 'random') i = Math.floor(this.rnd() * Math.max(1, cards.length));
    else if (typeof how === 'function') i = how(cards, this) | 0;
    if (cards[i]) tray.onPick(i);
  }

  /** One frame of a bot, as tools/lib/headless.mjs's Bot plays (that one cannot run in a browser): 'kite', 'stand' or 'still'. */
  drive(style) {
    const g = this.g;
    if (style === 'still') return;
    const p = g.pc.pos;
    if (style === 'kite') {
      // a circle of about 22 m round the start, facing along it, drifting back toward it when far off
      const s = g.world.spawn;
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      const r = Math.hypot(dx, dz) || 1;
      g.cam.yaw = Math.atan2(dz / r, -dx / r) - clamp((r - 22) * 0.05, -0.6, 0.6);
      // with nothing close, fetch the nearest gem within 60 m
      if (!g.enemies.nearest(p.x, p.z, 7)) {
        let best = 3600;
        let gem = null;
        for (const q of g.pickups.gems) {
          const d2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
          if (!q.home && d2 < best) [best, gem] = [d2, q];
        }
        if (gem) this.faceTo(gem.x, gem.z);
      }
      this.hold('forward', 'jump');
      if (this.rnd() < this.dt * 1.2) this.press('jump');
      if (this.rnd() < this.dt * 0.25) this.press('dash');
      if (this.rnd() < this.dt * 0.15) this.press('crouch');
    }
    const ab = g.ability;
    const dry = ab && ab.def && ab.def.gauge && ab.def.gauge(g, ab).low && !(ab.def.release && ab.line && !ab.line.back);
    if (this.ready() && !dry && g.enemies.nearest(p.x, p.z, 14)) this.press('ability');
  }

  // ---------------------------------------------------------------- the lens and the lettering

  above(o = {}) {
    const { dist = 30, tilt = 60, turn = 0, fov = 40, ahead = 0, aim = 1, ease = 8 } = o;
    const h = this.hero;
    const f = this.follow || (this.follow = { x: h.x, y: h.y, z: h.z, t: this.t });
    if (f.t !== this.t) {
      const k = ease > 0 ? 1 - Math.exp(-ease * (this.lensDt || 0)) : 1;
      f.x += (h.x - f.x) * k;
      f.y += (h.y - f.y) * k;
      f.z += (h.z - f.z) * k;
      f.t = this.t;
    }
    const a = clamp(tilt, 5, 89.5) * RAD;
    const at = [f.x - Math.sin(turn) * ahead, f.y + aim, f.z - Math.cos(turn) * ahead];
    return { pos: [at[0] + Math.sin(turn) * Math.cos(a) * dist, at[1] + Math.sin(a) * dist, at[2] + Math.cos(turn) * Math.cos(a) * dist], at, fov, roll: o.roll || 0, shake: o.shake };
  }

  flash(color = 0xffffff, secs = 0.25, alpha = 0.9) {
    this.flashes.push({ color, secs, alpha, t: 0 });
  }

  /** Big struck letters, their middle at (x, y). o: { x: 0, y: 30, size: 8, color, to, since: seconds since they were struck, rot, edge }. */
  say(text, o = {}) {
    const { x = 0, y = 30, size = 8, color = 0xffffff, to = 0xbfe9ff, since = 9, rot = 0, edge = 0x07060f } = o;
    shout(this.ink, text, x, y, size, color, to, since, rot, edge);
    if (this.row && since >= 0) this.row.said.add(String(text));
  }

  /** The camera the picture is taken with. */
  camera() {
    return this.page && this.g.camera ? this.g.camera : this.lens;
  }

  /** Enemies living, how many of them are in the picture, and the share of the picture (a 9 by 16 grid of it) with one in it. */
  census() {
    const cam = this.camera();
    const cells = new Uint8Array(144);
    let alive = 0;
    let seen = 0;
    for (const e of this.g.enemies.list) {
      if (!e.alive) continue;
      alive++;
      _v.set(e.x, e.y + e.h * 0.5, e.z).project(cam);
      if (Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1 || _v.z < -1 || _v.z > 1) continue;
      seen++;
      cells[Math.min(15, Math.floor((1 - (_v.y * 0.5 + 0.5)) * 16)) * 9 + Math.min(8, Math.floor((_v.x * 0.5 + 0.5) * 9))] = 1;
    }
    let full = 0;
    for (const c of cells) full += c;
    return { alive, seen, cover: +(full / 144).toFixed(2) };
  }

  /** Kills so far in the clip, warm-ups included. */
  kills() {
    return this.carry.kills + this.g.kills;
  }

  /** Damage done so far in the clip, warm-ups included. */
  dealt() {
    return this.carry.dealt + this.runDealt();
  }

  /** All the damage this run has done so far. */
  runDealt() {
    const g = this.g;
    let sum = 0;
    for (const w of g.run.weapons) sum += w.dealt;
    for (const s of [g.ability && g.ability.stat, g.goreStat, g.stompStat, g.loopStat, g.noteStat]) if (s) sum += s.dealt || 0;
    return sum;
  }

  /** A fingerprint of where the game is: the same number, the same game (to the centimetre). */
  print() {
    const g = this.g;
    const p = g.pc.pos;
    let h = 2166136261;
    for (const v of [p.x, p.y, p.z, g.hp]) h = hashOf(h, Math.round(v * 100));
    h = hashOf(h, g.kills);
    let n = 0;
    for (const e of g.enemies.list) {
      if (!e.alive) continue;
      n++;
      h = hashOf(hashOf(hashOf(h, Math.round(e.x * 100)), Math.round(e.z * 100)), Math.round(e.hp * 10));
    }
    return hashOf(h, n).toString(16).padStart(8, '0');
  }
}

export { hex };
