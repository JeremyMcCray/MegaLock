// Headless checks for how the horde scales: the threat levels a player picks, the director's
// clock and curves, what a crowd does to the grace after a blow, and what a level pays. The
// director, the enemies and Game's own methods are the real thing, on stand-ins for the page.
// (The host's pick reaching both games of a co-op run is checked in coop.test.mjs.)
// Run with: npm test

import { THREAT, THREAT_DEFAULT, SCALING, HURT, GAME, threatIndex, threatOf, threatText } from '../src/config.js';
import { Enemies, Director } from '../src/enemies.js';
import { baseStats } from '../src/data.js';
import { defaultMeta, shardsFor } from '../src/meta.js';
import { newCheats } from '../src/dev.js';
import { makeTestWorld } from '../src/world.js';
import { SpatialHash } from '../src/util.js';

const hadWindow = globalThis.window;
globalThis.window = { addEventListener() {} }; // main.js waits for the page before it starts
const { Game } = await import('../src/main.js');
globalThis.window = hadWindow;

let failed = 0;
const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failed++;
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const noop = () => {};
const sink = (own = {}) => new Proxy(own, { get: (t, k) => (k in t ? t[k] : noop) });
const LAST = THREAT.length - 1;

/** As much of a game as the director and the enemies read. */
function field(over = {}) {
  const g = { stage: 0, loop: 0, stageTime: 0, runTime: 0, greed: 0, coop: false, threat: THREAT_DEFAULT, stats: baseStats(), cheats: newCheats(), world: makeTestWorld(), ui: sink(), audio: sink(), fx: sink(), ...over };
  g.pc = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } };
  g.enemies = Object.assign(Object.create(Enemies.prototype), { g, list: [], pool: [], hash: new SpatialHash(3), count: 0, meshes: {}, boss: null, bossRig: null, scene: null, byId: new Map(), remotes: new Map(), snapN: 0 });
  g.director = new Director(g);
  return g;
}

/** Run `fn` with the dice fixed, so two spawns can be compared number for number. */
function fixedDice(fn) {
  const had = Math.random;
  Math.random = () => 0.5;
  try {
    return fn();
  } finally {
    Math.random = had;
  }
}

// ---------------------------------------------------------------- the levels
{
  const ids = new Set(THREAT.map((t) => t.id));
  check('five threat levels, each with its own name', THREAT.length === 5 && ids.size === 5 && new Set(THREAT.map((t) => t.name)).size === 5);
  const std = THREAT[THREAT_DEFAULT];
  const keys = ['hp', 'dmg', 'speed', 'count', 'elite', 'ramp', 'shards'];
  check('Standard is the default and changes nothing', std.id === 'standard' && keys.every((k) => std[k] === 1));
  let rising = true;
  let strict = true;
  for (let i = 1; i < THREAT.length; i++) {
    for (const k of keys) if (!(THREAT[i][k] >= THREAT[i - 1][k])) rising = false;
    for (const k of ['hp', 'dmg', 'shards']) if (!(THREAT[i][k] > THREAT[i - 1][k])) strict = false;
  }
  check('nothing gets easier as the level goes up', rising);
  check('every step up is tougher and pays more', strict);
  check('there is a level below Standard, and it pays less', THREAT_DEFAULT > 0 && THREAT[0].hp < 1 && THREAT[0].dmg < 1 && THREAT[0].shards < 1);
  check('a level is cleaned before it is used', threatIndex(undefined) === THREAT_DEFAULT && threatIndex(null) === THREAT_DEFAULT && threatIndex('') === THREAT_DEFAULT && threatIndex('x') === THREAT_DEFAULT && threatIndex(NaN) === THREAT_DEFAULT && threatIndex(-3) === 0 && threatIndex(99) === LAST && threatIndex(2.4) === 2 && threatIndex('3') === 3);
  check('a game that names no level is on Standard', threatOf({}) === std && threatOf(null) === std && threatOf({ threat: LAST }) === THREAT[LAST]);
  const texts = THREAT.map((_, i) => threatText(i));
  check('every level says what it does and what it pays', texts.every((t) => t.length > 20 && /Shards ×/.test(t)) && new Set(texts).size === THREAT.length, texts[LAST]);
}

// ---------------------------------------------------------------- the director's clock
{
  const g = field();
  const d = g.director;
  check('a run starts at the bottom of the curve', d.minutes() === 0 && d.scale().hp === 1 && d.scale().dmg === 1);
  g.stageTime = g.runTime = 300;
  check('the stage clock drives it', near(d.minutes(), 5));
  g.stage = 2;
  g.stageTime = 0;
  g.runTime = 0;
  check('a later stage starts further along', near(d.minutes(), 2 * SCALING.STAGE_STEP));
  g.loop = 1;
  check('and a loop further still', near(d.minutes(), 2 * SCALING.STAGE_STEP + SCALING.LOOP_STEP));

  // time spent in earlier stages is carried
  const slow = field({ stage: 1, stageTime: 0, runTime: 600 });
  const quick = field({ stage: 1, stageTime: 0, runTime: 120 });
  check('a stage starts no lower than a share of the run so far', near(slow.director.minutes(), 10 * SCALING.CARRY) && slow.director.minutes() > SCALING.STAGE_STEP, `${slow.director.minutes()} min`);
  check('a quick run through the stage before starts where it always did', near(quick.director.minutes(), SCALING.STAGE_STEP));
  slow.stageTime = 120;
  slow.runTime = 720;
  check('and the stage clock counts on from there', near(slow.director.minutes(), 10 * SCALING.CARRY + 2));
  let never = true;
  for (let stage = 0; stage < 3; stage++) {
    for (let loop = 0; loop < 3; loop++) {
      for (const before of [0, 90, 400, 1500]) {
        for (const st of [0, 60, 599, 700]) {
          const f = field({ stage, loop, stageTime: st, runTime: before + st });
          if (f.director.minutes() < st / 60 + stage * SCALING.STAGE_STEP + loop * SCALING.LOOP_STEP - 1e-9) never = false;
        }
      }
    }
  }
  check('the carry only ever adds', never);
  const wound = field({ stageTime: 590, runTime: 30 }); // the dev toolkit winds the stage clock on
  check('a stage clock ahead of the run clock is no trouble', near(wound.director.minutes(), 590 / 60));

  // the curves
  const late = field({ stageTime: 600, runTime: 600 });
  const sc = late.director.scale();
  check('health grows with the square of the clock', near(sc.hp, 1 + 10 * SCALING.HP_LIN + 100 * SCALING.HP_SQ));
  check('and so does damage, past what a straight line gave', near(sc.dmg, 1 + 10 * SCALING.DMG_LIN + 100 * SCALING.DMG_SQ) && sc.dmg > 1 + 10 * SCALING.DMG_LIN && SCALING.DMG_SQ > 0);
  const d5 = field({ stageTime: 300, runTime: 300 }).director.scale().dmg;
  const d15 = field({ stage: 2, stageTime: 516, runTime: 516 }).director.scale().dmg;
  check('damage climbs faster late than early', d15 - sc.dmg > sc.dmg - d5, `${d5.toFixed(2)}, ${sc.dmg.toFixed(2)}, ${d15.toFixed(2)}`);
}

// ---------------------------------------------------------------- what a level does to the horde
{
  const at = (threat, over = {}) => field({ threat, stageTime: 240, runTime: 240, ...over });
  const s1 = at(THREAT_DEFAULT);
  const s4 = at(LAST);
  const top = THREAT[LAST];
  check('a higher level runs the clock faster', near(s4.director.minutes(), s1.director.minutes() * top.ramp));
  check('a lower one slower', at(0).director.minutes() < s1.director.minutes());
  const fresh1 = field({ threat: THREAT_DEFAULT }).director.scale();
  const fresh4 = field({ threat: LAST }).director.scale();
  check('health and damage are multiplied by the level', near(fresh4.hp / fresh1.hp, top.hp) && near(fresh4.dmg / fresh1.dmg, top.dmg));
  check('and more than that once the clock has run', s4.director.scale().hp / s1.director.scale().hp > top.hp && s4.director.scale().dmg / s1.director.scale().dmg > top.dmg);
  let ordered = true;
  for (let i = 1; i < THREAT.length; i++) {
    const a = at(i - 1).director.scale();
    const b = at(i).director.scale();
    if (!(b.hp > a.hp && b.dmg > a.dmg)) ordered = false;
  }
  check('every level is tougher than the one below it', ordered);

  // spawned enemies
  const e1 = fixedDice(() => field({ threat: THREAT_DEFAULT }).enemies.spawn('grub', 5, 5));
  const e4 = fixedDice(() => field({ threat: LAST }).enemies.spawn('grub', 5, 5));
  check('an enemy is spawned with the level in its numbers', near(e4.maxHp / e1.maxHp, top.hp) && near(e4.dmg / e1.dmg, top.dmg) && near(e4.speed / e1.speed, top.speed), `hp ${e4.maxHp}, dmg ${e4.dmg}, speed ${e4.speed}`);
  const calm = fixedDice(() => field({ threat: 0 }).enemies.spawn('grub', 5, 5));
  check('Calm makes it weaker and slower', calm.maxHp < e1.maxHp && calm.dmg < e1.dmg && calm.speed < e1.speed);
  const b1 = fixedDice(() => field({ threat: THREAT_DEFAULT }).enemies.spawnBoss(0, 0, 0));
  const b4 = fixedDice(() => field({ threat: LAST }).enemies.spawnBoss(0, 0, 0));
  check('the boss follows the level too', near(b4.maxHp / b1.maxHp, top.hp) && near(b4.dmg / b1.dmg, top.dmg) && near(b4.speed / b1.speed, top.speed));

  // a level changed in the middle of a run
  const g = field({ threat: THREAT_DEFAULT });
  const before = fixedDice(() => g.enemies.spawn('grub', 5, 5));
  const hpBefore = before.maxHp;
  g.threat = LAST;
  const after = fixedDice(() => g.enemies.spawn('grub', 6, 6));
  check('a change of level leaves what is on the field alone', before.maxHp === hpBefore && near(after.maxHp / hpBefore, top.hp));

  // how many, and how often an elite
  const count = (threat) => {
    const f = field({ threat });
    let n = 0;
    f.enemies.spawn = () => {
      n++;
      return {};
    };
    f.director.eliteT = 1e9;
    f.director.swarmT = 1e9;
    for (let i = 0; i < 600; i++) f.director.update(1 / 60); // ten seconds, the stage clock held at zero
    return n;
  };
  const n1 = count(THREAT_DEFAULT);
  const n4 = count(LAST);
  const n0 = count(0);
  check('a higher level raises more of them', n4 > n1 && n1 > n0 && Math.abs(n4 / n1 - top.count) < 0.1, `${n0}, ${n1}, ${n4} in ten seconds`);
  const capOf = (threat) => {
    const f = field({ threat, stageTime: 590, runTime: 590, stage: 2, loop: 3 });
    let n = 0;
    f.enemies.spawn = () => {
      n++;
      return {};
    };
    f.director.eliteT = 1e9;
    f.director.swarmT = 1e9;
    for (let i = 0; i < 6000; i++) f.director.update(1 / 60);
    return n;
  };
  check('but never past what the game can draw', capOf(LAST) <= GAME.MAX_ENEMIES, `${capOf(LAST)} of ${GAME.MAX_ENEMIES}`);
  const eliteGap = (threat) => {
    const f = field({ threat });
    f.enemies.spawn = () => ({});
    f.director.eliteT = 0;
    f.director.update(1 / 60);
    return f.director.eliteT;
  };
  check('and sends elites more often', near(eliteGap(THREAT_DEFAULT) / eliteGap(LAST), top.elite));
}

// ---------------------------------------------------------------- the grace after a blow, and a crowd
{
  const hero = () => {
    const g = Object.create(Game.prototype);
    Object.assign(g, {
      state: 'play',
      vsMode: null,
      practice: false,
      cheats: newCheats(),
      stats: baseStats(),
      hooks: {},
      run: { revives: 0 },
      hp: 100,
      shield: 0,
      invulnT: 0,
      hurtCd: 0,
      hurtMin: 0,
      guardT: 0,
      hurtFlash: 0,
      shieldDelay: 0,
      level: 1,
      pc: { pos: { x: 0, y: 0, z: 0 }, hurtT: 9 },
      cam: { shake: 0 },
      fx: sink(),
      audio: sink(),
      ui: sink(),
    });
    return g;
  };
  /** Let time pass the way update() counts it down. */
  const wait = (g, t) => {
    g.hurtCd -= t;
    g.hurtMin -= t;
  };
  const g = hero();
  g.hurtPlayer(10, null);
  check('a blow lands and buys a moment of grace', g.hp === 90 && near(g.hurtCd, HURT.GRACE));
  wait(g, 0.1);
  g.hurtPlayer(10, null);
  check('a second blow inside it is turned away', g.hp === 90);
  check('but takes some of the grace with it', near(g.hurtCd, HURT.GRACE - 0.1 - HURT.PILE_ON));
  for (let i = 0; i < 40; i++) g.hurtPlayer(10, null);
  check('a crowd cannot wear it below the floor', g.hp === 90 && near(g.hurtCd, HURT.FLOOR - 0.1), `${g.hurtCd.toFixed(3)} s left`);
  wait(g, HURT.FLOOR - 0.1 - 0.01);
  g.hurtPlayer(10, null);
  check('so nothing lands sooner than the floor after the last', g.hp === 90);
  wait(g, 0.02);
  g.hurtPlayer(10, null);
  check('and the next one lands as soon as it is past', g.hp === 80 && near(g.hurtCd, HURT.GRACE));

  // one attacker, striking once a second as enemies do
  const lone = hero();
  let landed = 0;
  for (let t = 0; t < 10; t++) {
    const hp = lone.hp;
    lone.hurtPlayer(5, null);
    if (lone.hp < hp) landed++;
    wait(lone, 1);
  }
  check('a lone enemy hits exactly as often as it did', landed === 10 && HURT.GRACE < 1);

  // swarmed: twenty blows a second for ten seconds
  const swarmed = hero();
  swarmed.hp = 1e6;
  let hits = 0;
  for (let i = 0; i < 200; i++) {
    const hp = swarmed.hp;
    swarmed.hurtPlayer(5, null);
    if (swarmed.hp < hp) hits++;
    wait(swarmed, 0.05);
  }
  const old = Math.ceil(10 / HURT.GRACE);
  check('a crowd lands more blows than one enemy could', hits > old * 1.5 && hits <= Math.ceil(10 / HURT.FLOOR) + 1, `${hits} in ten seconds, ${old} without the pile-on`);

  const safe = hero();
  safe.invulnT = 1;
  safe.hurtCd = 0.5;
  safe.hurtMin = 0.1;
  safe.hurtPlayer(10, null);
  check('a blow at an untouchable hero does not count against the grace', safe.hp === 100 && safe.hurtCd === 0.5);
  const god = hero();
  god.cheats.god = true;
  god.hurtPlayer(10, null);
  check('god mode still takes nothing', god.hp === 100 && god.hurtCd === 0);
}

// ---------------------------------------------------------------- picking a level, and what it pays
{
  const game = (over = {}) => {
    const g = Object.create(Game.prototype);
    const settings = { threat: THREAT_DEFAULT };
    Object.assign(g, {
      state: 'title',
      vsMode: null,
      practice: false,
      threat: THREAT_DEFAULT,
      settings,
      save: { settings, records: { runs: 0, bestLevel: 0, bestKills: 0, bosses: 0, wins: 0 }, meta: defaultMeta() },
      versus: { host: true, setThreat: () => false },
      dev: { voids: () => false },
      run: { bosses: 0, stages: 0, shards: 0, pay: 0 },
      level: 18,
      kills: 400,
      runTime: 0,
      ui: sink({ toasts: [], toast(t) { this.toasts.push(t); } }),
      ...over,
    });
    return g;
  };
  const g = game();
  check('a level picked on the title screen is kept for the next run', g.setThreat(3) && g.threat === 3 && g.settings.threat === 3 && g.threatLock() === '');
  check('a level off the scale is brought onto it', g.setThreat(42) && g.threat === LAST && g.settings.threat === LAST);
  g.state = 'pause';
  check('it can be changed in the middle of a run', g.setThreat(2) && g.threat === 2 && g.settings.threat === 2);
  g.practice = true;
  check('not on the practice course', !g.setThreat(4) && g.threat === 2 && g.threatLock().length > 0);
  g.practice = false;
  g.vsMode = 'race';
  check('and not in a 1v1 match', !g.setThreat(4) && g.threat === 2 && /Standard/.test(g.threatLock()));
  g.vsMode = 'coop';
  g.versus.host = false;
  check('in co-op only the host picks', !g.setThreat(4) && g.threat === 2 && /host/.test(g.threatLock()));
  let asked = -1;
  g.versus = { host: true, setThreat: (i) => ((asked = i), true) };
  check('whose pick goes through the link', g.setThreat(4) && asked === 4 && g.settings.threat === 2);
  g.applyThreat(0, true);
  check('a level the host changed is put in force and said', g.threat === 0 && g.ui.toasts.length === 1 && /Calm/.test(g.ui.toasts[0]));
  g.applyThreat(0, true);
  check('once', g.ui.toasts.length === 1);

  // the payout
  const paid = (threat, pay) => {
    const p = game({ threat, runTime: 600 });
    p.run.pay = pay;
    return p.finishRecords(false).gain;
  };
  const base = shardsFor({ kills: 400, level: 18, bosses: 0, seconds: 600, stages: 0, won: false });
  check('a run on Standard pays what it always did', paid(THREAT_DEFAULT, 600) === base, `${paid(THREAT_DEFAULT, 600)} of ${base}`);
  check('a run on the top level pays its multiple', Math.abs(paid(LAST, 600 * THREAT[LAST].shards) - base * THREAT[LAST].shards) <= 1);
  check('Calm pays less', paid(0, 600 * THREAT[0].shards) < base);
  const half = paid(LAST, 300 * 1 + 300 * THREAT[LAST].shards);
  check('a level raised half way pays for the half it was on', Math.abs(half - base * (1 + THREAT[LAST].shards) / 2) <= 1 && half > base && half < base * THREAT[LAST].shards, `${half} shards`);
  const fresh = game({ threat: LAST });
  check('before the clock has run the level in force is what pays', fresh.threatPay() === THREAT[LAST].shards);
  // the game's own count of it, a frame at a time
  const live = game({ threat: THREAT_DEFAULT });
  const tick = (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      live.runTime += dt;
      live.run.pay += threatOf(live).shards * dt; // what update() adds each frame
    }
  };
  tick(600);
  live.threat = LAST;
  tick(600);
  check('the pay is the time-weighted mean of the levels played', near(live.threatPay(), (1 + THREAT[LAST].shards) / 2, 1e-6));
  // paid once, however often the run is closed
  const twice = game({ threat: 3, runTime: 600 });
  twice.run.pay = 600 * THREAT[3].shards;
  const firstGain = twice.finishRecords(false).gain;
  twice.threat = 0;
  twice.run.pay += 1; // a moment more, at the lowest level
  twice.runTime += 1;
  check('lowering the level never takes back what a run has earned', firstGain > 0 && twice.finishRecords(false).gain === 0 && twice.save.meta.shards === firstGain);
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
