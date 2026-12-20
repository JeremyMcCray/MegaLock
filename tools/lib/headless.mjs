// A whole game in node, for tools and tests: the real Game methods, enemies and their director,
// weapons, abilities, shots, ground zones, pickups, the movement controller and a generated map, on
// stand-ins for the page, the renderer, the sound and the props (chests, shrines). Plus a bot that
// plays it, and the check/report helpers every test file uses.
//
//   import { makeGame, Bot, suite } from '../tools/lib/headless.mjs';
//   const g = await makeGame({ seed: 7 });
//   g.startRun('kai');                       // any Game method works
//   const bot = new Bot(g, { style: 'kite' });
//   bot.play(60);                            // a minute of game time: moves, jumps, uses the ability, takes cards
//   console.log(bot.report());               // damage by weapon, kills, damage taken, errors...
//
// Everything the stand-ins are asked to do is recorded: g.ui.toasts, g.ui.banners, g.ui.tray (the
// cards on offer), g.ui.ended (the end screen), and g.draws (what the frame asked the batch to draw).

import * as THREE from 'three';

const hadWindow = globalThis.window;
globalThis.window = { addEventListener() {} }; // main.js waits for the page before it starts
const { Game } = await import('../../src/main.js');
globalThis.window = hadWindow;
const { World } = await import('../../src/world.js');
const { PlayerController } = await import('../../src/player.js');
const { Enemies, Director } = await import('../../src/enemies.js');
const { Projectiles, Zones } = await import('../../src/combat.js');
const { Pickups } = await import('../../src/objects.js');
const { CHARACTERS, baseStats } = await import('../../src/data.js');
const { defaultMeta } = await import('../../src/meta.js');
const { newCheats } = await import('../../src/dev.js');
const { SpatialHash, mulberry32 } = await import('../../src/util.js');

export { Game, CHARACTERS };

export const noop = () => {};
/** Takes any call and does nothing (the sound, the particles, the hero model); `own` methods are kept. */
export const sink = (own = {}) => new Proxy(own, { get: (t, k) => (k in t ? t[k] : noop) });

// the batch's kinds, read once from the real thing (fx.js), so draw calls can be checked by name
let KINDS = null;
async function batchKinds() {
  if (KINDS) return KINDS;
  const { Batch } = await import('../../src/fx.js');
  KINDS = new Set(Object.keys(new Batch(new THREE.Group()).kinds));
  return KINDS;
}

/**
 * A batch that draws nothing and checks every call: the kind must be one the batch has, and every
 * number finite. Problems go to `faults` (at most 20 kept); `count` is how many adds were made.
 */
function checkingBatch(kinds) {
  const b = {
    count: 0,
    byKind: {},
    faults: [],
    begin() {},
    end() {},
    add(kind, ...nums) {
      b.count++;
      b.byKind[kind] = (b.byKind[kind] || 0) + 1;
      if (b.faults.length >= 20) return;
      if (!kinds.has(kind)) b.faults.push(`batch.add('${kind}'): no such kind`);
      const bad = nums.findIndex((n) => n !== undefined && n !== null && typeof n === 'number' && !Number.isFinite(n));
      if (bad >= 0) b.faults.push(`batch.add('${kind}'): argument ${bad + 1} is ${nums[bad]}`);
    },
  };
  return new Proxy(b, { get: (t, k) => (k in t ? t[k] : noop) });
}

/**
 * A stand-in game, on the title screen, with a map generated from `seed`.
 * opts: { seed = 7, theme = 0, hero = 'rook', threat, world, locked } (world: a World to use instead;
 * every hero is unlocked unless `locked`).
 */
export async function makeGame(opts = {}) {
  const seed = opts.seed === undefined ? 7 : opts.seed;
  const kinds = await batchKinds();
  const g = Object.create(Game.prototype);
  const ui = sink({
    tray: null,
    selected: opts.hero || 'rook',
    current: null,
    banners: [],
    toasts: [],
    ended: null,
    banner(t, sub) {
      this.banners.push([t, sub]);
    },
    toast(t, color, sub) {
      this.toasts.push(sub ? `${t}: ${sub}` : t);
    },
    openTray(cfg) {
      this.tray = cfg;
    },
    closeTray() {
      this.tray = null;
    },
    openEnd(win, sub, foot, reward, o) {
      this.ended = { win, sub, foot, reward, opts: o || {} };
    },
  });
  const world = opts.world || new World(seed, opts.theme || 0).generate();
  const keys = new Set(); // what the bot (or a test) holds down
  const edges = new Set(); // what it has just pressed
  Object.assign(g, {
    save: { settings: {}, records: { runs: 0, bestLevel: 0, bestKills: 0, bosses: 0, wins: 0 }, character: opts.hero || 'rook', meta: defaultMeta(), skins: {} },
    settings: { autoHop: true, invertY: false, sens: 1, threat: opts.threat === undefined ? 1 : opts.threat },
    state: 'title',
    noLock: true,
    acc: 0,
    time: 0,
    gfxTime: 0,
    last: 0,
    stats: baseStats(),
    cheats: newCheats(),
    timeScale: 1,
    rnd: mulberry32(seed * 7919 + 1),
    audio: sink(),
    fx: sink(),
    model: sink(),
    input: {
      keys,
      edges,
      mdx: 0,
      mdy: 0,
      down: (a) => keys.has(a),
      take: (a) => edges.delete(a),
      label: (a) => a,
      clearEdges: () => edges.clear(),
      lock: noop,
      unlock: noop,
      labels: () => ({}),
    },
    cam: { yaw: 0, pitch: -0.2, shake: 0, look: noop },
    dev: { voids: () => false, on: false, note: noop },
    versus: sink({ phase: 'off', leave: noop, running: false, frozen: false, safe: false, ghost: { show: false } }),
    ui,
    world,
    buildScene: noop,
    previewCharacter: noop,
    persist: noop,
    leaveTitleShot: noop,
    sync: noop,
  });
  g.pc = new PlayerController(world);
  g.enemies = Object.assign(Object.create(Enemies.prototype), { g, list: [], pool: [], hash: new SpatialHash(3), count: 0, meshes: {}, boss: null, bossRig: null, scene: null, byId: new Map(), remotes: new Map(), snapN: 0 });
  g.enemies.spawnBoss = (x, z) => (g.enemies.boss = { x, z, boss: true, alive: true, def: { name: 'Test boss' } });
  g.director = new Director(g);
  g.proj = new Projectiles(g);
  g.zones = new Zones(g);
  g.pickups = new Pickups(g);
  // the props are not simulated: chests, shrines and the gate are placed and listed, nothing more
  g.objects = {
    gate: null,
    list: [],
    added: [],
    chestsOpened: 0,
    build() {
      this.gate = null;
      this.list = [];
      this.added = [];
    },
    add(type, x, y, z) {
      const o = { type, x, y, z, mesh: { rotation: { y: 0 } } };
      this.added.push(o);
      this.list.push(o);
      if (type === 'gate') this.gate = o;
      return o;
    },
    clear() {
      this.list = [];
      this.gate = null;
    },
    update: noop,
    interact: noop,
    draw: noop,
  };
  /** One frame: the game's own step, then what sync would draw, into a batch that checks each call. */
  g.batch = checkingBatch(kinds);
  g.frameStep = (dt = 1 / 60) => {
    g.step(dt);
    if (g.state === 'title' || !g.run) return;
    const b = g.batch;
    g.proj.draw(b);
    g.zones.draw(b);
    g.pickups.draw(b);
    for (const w of g.run.weapons) if (w.def.draw) w.def.draw(w, g, b);
    if (g.ability && g.ability.def && g.ability.def.draw) g.ability.def.draw(g, g.ability, b);
  };
  // every hero is open (startRun swaps a locked one for the first hero); opts.locked keeps the real unlocks
  if (!opts.locked) g.save.meta.heroes = CHARACTERS.map((c) => c.id);
  g.resetRun(CHARACTERS.find((c) => c.id === (opts.hero || 'rook')) || CHARACTERS[0]);
  return g;
}

// ------------------------------------------------------------------ the bot

/**
 * Plays a stand-in game. Styles:
 *   kite   runs a wide circle round the start, hopping and dashing, as a player kiting the horde would,
 *          and fetches gems when nothing is close (default)
 *   stand  stays put and lets the weapons work (for comparing damage)
 *   still  does nothing at all, not even the ability (for the horde's side of things)
 * opts: { style, ability: true (use it whenever it is ready and something is within 14 m), cards: 'first' | 'random',
 *   immortal: false (a death refills health and counts in `downs` instead of ending the run) }
 */
export class Bot {
  constructor(g, opts = {}) {
    this.g = g;
    this.style = opts.style || 'kite';
    this.useAbility = opts.ability !== false && this.style !== 'still';
    this.cards = opts.cards || 'random';
    this.rnd = mulberry32(opts.seed || 99);
    this.t = 0;
    this.errors = [];
    this.uses = 0;
    this.taken = 0;
    this.hurt = 0;
    this.hits = 0;
    this.deaths = 0;
    this.picked = [];
    this.minHp = Infinity;
    this.frames = 0;
    this.ms = 0;
    this.ended = null;
    this.downs = 0;
    // count damage taken without changing how it is taken
    const hurt = g.hurtPlayer;
    g.hurtPlayer = (dmg, src) => {
      const before = g.hp + (g.shield || 0);
      this.fell = null;
      const r = hurt.call(g, dmg, src);
      // a blow that downed an immortal bot is counted to zero health, not to the refill after it
      const lost = before - Math.max(0, this.fell === null ? g.hp : this.fell) - (g.shield || 0);
      if (lost > 0) {
        this.hurt += lost;
        this.hits++;
      }
      return r;
    };
    // immortal: blows land and are counted as usual, but a death fills the health bar again and is
    // counted in `downs` instead of ending the run (the god cheat would stop the blows themselves)
    if (opts.immortal) {
      g.die = () => {
        this.fell = g.hp;
        this.downs++;
        g.hp = g.stats.maxHp;
      };
    }
  }

  /** Steer, press and pick for one frame. */
  drive(dt) {
    const g = this.g;
    const inp = g.input;
    inp.keys.clear();
    if (g.ui.tray) {
      const cards = g.ui.tray.cards || [];
      const i = this.cards === 'first' ? 0 : Math.floor(this.rnd() * Math.max(1, cards.length));
      const c = cards[i];
      this.picked.push(c ? c.title || c.kind || '?' : '?');
      g.ui.tray.onPick(i);
    }
    if (this.style === 'still') return;
    const p = g.pc.pos;
    if (this.style === 'kite') {
      // a circle of about 22 m round the start, facing along it, drifting back toward it when far off
      const s = g.world.spawn;
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      const r = Math.hypot(dx, dz) || 1;
      const tangent = Math.atan2(dz / r, -dx / r); // yaw that runs anticlockwise round the start
      const pull = Math.max(-0.6, Math.min(0.6, (r - 22) * 0.05));
      g.cam.yaw = tangent - pull;
      // with nothing close, go and fetch the nearest gem lying within 60 m, as a player would (a
      // long-reaching weapon kills well beyond the bot's reach)
      if (!g.enemies.nearest(p.x, p.z, 7)) {
        let best = 3600;
        let gem = null;
        for (const q of g.pickups.gems) {
          const d2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
          if (!q.home && d2 < best) [best, gem] = [d2, q];
        }
        if (gem) g.cam.yaw = Math.atan2(-(gem.x - p.x), -(gem.z - p.z));
      }
      inp.keys.add('forward');
      if (this.rnd() < dt * 1.2) inp.edges.add('jump');
      inp.keys.add('jump');
      if (this.rnd() < dt * 0.25) inp.edges.add('dash');
      if (this.rnd() < dt * 0.15) inp.edges.add('crouch');
    }
    const ab = g.ability;
    // an ability whose gauge says it cannot fire (Aaron out of steam) is left alone, unless a press
    // would let go of what it holds
    const dry = ab && ab.def && ab.def.gauge && ab.def.gauge(g, ab).low && !(ab.def.release && ab.line && !ab.line.back);
    if (this.useAbility && ab && ab.def && ab.cd <= 0 && !dry && g.enemies.nearest(p.x, p.z, 14)) {
      inp.edges.add('ability');
      this.uses++;
    }
  }

  /** Play `secs` of game time at `fps`. Stops early at the end of the run. Errors are caught, kept and the run carries on (up to 10). */
  play(secs, fps = 60) {
    const g = this.g;
    const dt = 1 / fps;
    const t0 = performance.now();
    const n = Math.round(secs * fps);
    for (let i = 0; i < n; i++) {
      if (g.state === 'dead' || g.state === 'won' || g.ui.ended) {
        this.ended = g.ui.ended ? (g.ui.ended.win ? 'won' : 'died') : g.state;
        if (this.ended === 'died') this.deaths++;
        break;
      }
      try {
        this.drive(dt);
        g.frameStep(dt);
      } catch (e) {
        this.errors.push({ t: +this.t.toFixed(2), message: e.message, stack: (e.stack || '').split('\n').slice(1, 6).join('\n') });
        if (this.errors.length >= 10) break;
      }
      this.minHp = Math.min(this.minHp, g.hp);
      this.t += dt;
      this.frames++;
    }
    this.ms += performance.now() - t0;
    return this;
  }

  /** What happened: a plain object, ready for JSON. */
  report() {
    const g = this.g;
    const rows = [...g.run.weapons.map((w) => ({ name: w.evo ? w.evo.name : w.def.name, id: w.def.id, level: w.level, dealt: Math.round(w.dealt), kills: w.kills })), { name: g.ability.stat.def.name || 'ability', id: 'ability', level: '', dealt: Math.round(g.ability.stat.dealt), kills: g.ability.stat.kills }];
    // a hero who gores at a charge (gore.js)
    if (g.stats.gore > 0) rows.push({ name: g.goreStat.def.name, id: 'gore', level: '', dealt: Math.round(g.goreStat.dealt), kills: g.goreStat.kills });
    const dealt = rows.reduce((a, r) => a + r.dealt, 0);
    const nums = g.batch.faults;
    return {
      hero: g.run.character.id,
      seconds: +this.t.toFixed(1),
      ended: this.ended || 'playing',
      downs: this.downs,
      level: g.level,
      kills: g.kills,
      dealt,
      dps: Math.round(dealt / Math.max(1, this.t)),
      damage: rows,
      abilityUses: this.uses,
      hurt: Math.round(this.hurt),
      hits: this.hits,
      hp: Math.round(g.hp),
      maxHp: Math.round(g.stats.maxHp),
      lowestHp: Math.round(this.minHp),
      topSpeed: +g.run.topSpeed.toFixed(1),
      enemiesAlive: g.enemies.list.filter((e) => e.alive).length,
      cards: this.picked.length,
      tomes: g.run.tomes.map((t) => `${t.def.id}:${t.level}`),
      draws: g.batch.count,
      drawFaults: nums,
      errors: this.errors,
      simMs: Math.round(this.ms),
    };
  }
}

// ------------------------------------------------------------------ test helpers

/**
 * The check/report pattern the test files use.
 *   const { check, done } = suite();
 *   check('a thing holds', cond, 'detail shown when it fails, or in brackets when it passes');
 *   done();   // prints PASS/FAIL lines and the count, and exits 1 if anything failed
 */
export function suite() {
  let failed = 0;
  const results = [];
  const check = (name, cond, detail) => {
    results.push({ name, ok: !!cond, detail });
    if (!cond) failed++;
    return !!cond;
  };
  const done = () => {
    for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? '  (' + r.detail + ')' : r.detail ? '  [' + r.detail + ']' : ''}`);
    console.log(`\n${results.length - failed}/${results.length} passed`);
    if (failed) process.exit(1);
  };
  return { check, done, results };
}
