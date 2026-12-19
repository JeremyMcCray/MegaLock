// Headless checks for co-op: two games joined in memory play runs together. The games are the
// real thing where it matters here (Game's own methods, the enemies and their director, shots and
// ground zones, pickups, the movement controller, versus.js and coop.js) on stand-ins for the
// page, the renderer, the sound and the props. Run with: npm test

import { Versus, MODES } from '../src/versus.js';
import { loopbackPair } from '../src/net.js';
import { COOP, THREAT, THREAT_DEFAULT } from '../src/config.js';
import { Enemies, Director, BOSSES } from '../src/enemies.js';
import { Projectiles, Zones } from '../src/combat.js';
import { Pickups } from '../src/objects.js';
import { PlayerController } from '../src/player.js';
import { makeTestWorld } from '../src/world.js';
import { HALO } from '../src/ring.js';
import { CHARACTERS, baseStats } from '../src/data.js';
import { defaultMeta, buyUpgrade } from '../src/meta.js';
import { newCheats } from '../src/dev.js';
import { SpatialHash, mulberry32 } from '../src/util.js';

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

// ---------------------------------------------------------------- two stand-in games

const noop = () => {};
/** Takes any call and does nothing: the sound, the particles, the hero model. */
const sink = (own = {}) => new Proxy(own, { get: (t, k) => (k in t ? t[k] : noop) });

function makeGame(name) {
  const g = Object.create(Game.prototype);
  const ui = sink({
    tray: null,
    selected: 'rook',
    current: null,
    banners: [],
    toasts: [],
    ended: null,
    banner(t) {
      this.banners.push(t);
    },
    toast(t) {
      this.toasts.push(t);
    },
    openTray(cfg) {
      this.tray = cfg;
    },
    closeTray() {
      this.tray = null;
    },
    openEnd(win, sub, foot, reward, opts) {
      this.ended = { win, sub, foot, reward, opts: opts || {} };
    },
    openVersus() {
      this.current = 'versus';
    },
  });
  const world = makeTestWorld();
  Object.assign(g, {
    name,
    save: { settings: {}, records: { runs: 0, bestLevel: 0, bestKills: 0, bosses: 0, wins: 0 }, character: 'rook', meta: defaultMeta() },
    settings: { autoHop: true, invertY: false, sens: 1 },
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
    dev: { voids: () => false, on: false },
    ui,
    world,
    ghostModel: null,
    // the page's side of a frame and of a stage
    buildScene: noop,
    previewCharacter: noop,
    sync: noop,
  });
  g.pc = new PlayerController(world);
  // the enemies without their meshes
  g.enemies = Object.assign(Object.create(Enemies.prototype), { g, list: [], pool: [], hash: new SpatialHash(3), count: 0, meshes: {}, boss: null, bossRig: null, scene: null, byId: new Map(), remotes: new Map(), snapN: 0 });
  g.director = new Director(g);
  g.proj = new Projectiles(g);
  g.zones = new Zones(g);
  g.pickups = new Pickups(g);
  g.drops = 0; // gems dropped, counted where they are dropped: a gem near the hero is picked up within a frame
  const dropXp = g.pickups.dropXp.bind(g.pickups);
  g.pickups.dropXp = (...a) => {
    g.drops++;
    dropXp(...a);
  };
  g.objects = {
    gate: null,
    list: [],
    added: [],
    focus: null,
    chestsOpened: 0,
    build(w) {
      const s = w.sites.find((x) => x.type === 'gate');
      this.gate = s ? { type: 'gate', x: s.x, y: s.y, z: s.z, portal: false } : null;
      this.added = [];
    },
    add(type, x, y, z) {
      // on a ring the boss shrine is added when a lap raises it (main.js: raiseShrine)
      this.added.push(type);
      const o = { type, x, y, z, portal: false, mesh: { rotation: { y: 0 } } };
      if (type === 'gate') this.gate = o;
      return o;
    },
    openPortal() {
      if (this.gate) this.gate.portal = true;
    },
    update: noop,
    interact: noop,
    taggedKill: noop,
  };
  g.versus = new Versus(g);
  g.resetRun(CHARACTERS[0]);
  return g;
}

/** Two games, linked. `step` runs a frame of both and carries the messages across. */
function table() {
  const A = makeGame('A');
  const B = makeGame('B');
  const [la, lb] = loopbackPair();
  A.versus.open(la, true);
  B.versus.open(lb, false);
  la.pump();
  const step = (dt = 1 / 60) => {
    A.step(dt);
    B.step(dt);
    la.pump();
  };
  const run = (seconds, dt = 1 / 60) => {
    for (let t = 0; t < seconds - 1e-9; t += dt) step(dt);
  };
  /**
   * Into a co-op run and through the countdown. The heroes cannot be hurt and nothing spawns unless a check asks for it.
   * `halo`: on Halo World's rings; `mode`: another mode of the lobby.
   */
  const start = (halo = false, mode = 'coop') => {
    A.versus.setMode(mode);
    A.versus.setHalo(halo);
    la.pump();
    B.versus.setReady(true);
    la.pump();
    A.versus.setReady(true);
    la.pump();
    for (const g of [A, B]) {
      g.cheats.god = true;
      g.cheats.noSpawn = true;
      g.run.weapons.length = 0; // a check that wants damage done does it by hand
    }
    run(3.2);
  };
  return { A, B, la, step, run, start };
}

const own = (g) => g.enemies.list.filter((e) => e.alive && !e.remote);
const put = (g, x, z) => g.pc.teleport(x, g.world.surfaceAt(x, z) + 0.1, z);
const beside = (g, dx = 0, dz = 0) => ({ x: g.pc.pos.x + dx, z: g.pc.pos.z + dz });
const button = (g, label) => g.ui.ended.foot.find((f) => f.label === label);
/** The host summons the stage boss and it dies at once. */
const fellBoss = (T) => {
  T.A.summonBoss(T.A.objects.gate);
  T.run(0.3);
  T.A.killEnemy(T.A.enemies.boss, null);
  T.la.pump();
};

// ---------------------------------------------------------------- the lobby and the start
{
  check('co-op is a mode of the lobby the 1v1 modes use', MODES.coop && MODES.coop.coop && MODES.race && MODES.war && MODES.coop.name === 'Co-op');
  const T = table();
  const { A, B, la } = T;
  A.save.meta.shards = 100;
  buyUpgrade(A.save.meta, 'hide');
  check('a new lobby starts on co-op', A.versus.mode === 'coop' && B.versus.mode === 'coop');
  B.versus.setMode('race');
  la.pump();
  check('only the host picks the mode', A.versus.mode === 'coop' && B.versus.mode === 'coop');
  check('both lobbies call the other player a partner', A.versus.other === 'partner' && B.versus.mode === 'coop' && B.versus.other === 'partner');
  B.versus.setReady(true);
  la.pump();
  check('the threat is the host\'s to pick as well', !B.versus.setThreat(3) && A.versus.threat === THREAT_DEFAULT && B.versus.threat === THREAT_DEFAULT);
  check('and the host picks it', A.versus.setThreat(3) && (la.pump(), B.versus.threat === 3));
  check('which takes "ready" back, like a change of mode', !B.versus.me.ready && !A.versus.them.ready && A.versus.phase === 'lobby');
  B.versus.setReady(true);
  la.pump();
  A.versus.setReady(true);
  la.pump();
  check('both ready starts the same run for both', A.versus.phase === 'count' && B.versus.phase === 'count' && A.vsMode === 'coop' && B.vsMode === 'coop' && A.coop && !A.duel && A.state === 'play');
  check('at the threat the host picked', A.threat === 3 && B.threat === 3 && A.settings.threat === undefined);
  check('on the same map, with its boss gate', A.world.seed === B.world.seed && !!A.objects.gate && A.objects.gate.x === B.objects.gate.x);
  check('Workshop upgrades count, each player their own', A.stats.maxHp === B.stats.maxHp + 8, `${A.stats.maxHp} and ${B.stats.maxHp}`);
  T.run(1);
  check('the countdown holds both', A.versus.frozen && A.stageTime === 0 && A.enemies.list.length === 0);
  T.run(2.3);
  check('then the run is on', A.versus.phase === 'play' && B.versus.phase === 'play' && A.stageTime > 0);
  T.run(0.5);
  check('each game shows the other hero where they stand', A.versus.ghost.show && B.versus.ghost.show && Math.hypot(A.versus.ghost.x - B.pc.pos.x, A.versus.ghost.z - B.pc.pos.z) < 1);
}

// ---------------------------------------------------------------- one horde on two screens
{
  const T = table();
  const { A, B, la, run } = T;
  T.start();
  check('enemies are tougher and each game raises a share of them', A.director.scale().hp > 1 && Math.abs(A.director.scale().hp / (A.director.scale().hp / COOP.HP) - COOP.HP) < 1e-9 && COOP.SPAWN < 1 && COOP.SPAWN * 2 > 1);
  A.vsMode = null;
  const soloHp = A.director.scale().hp;
  A.vsMode = 'coop';
  check('and tougher than in a run alone', Math.abs(A.director.scale().hp - soloHp * COOP.HP) < 1e-9);

  A.cheats.noSpawn = B.cheats.noSpawn = false;
  run(6);
  const aOwn = own(A).length;
  const bOwn = own(B).length;
  check('each game raises its own horde', aOwn > 5 && bOwn > 5, `${aOwn} and ${bOwn}`);
  check('and shows the partner\'s as well', Math.abs(A.enemies.remotes.size - bOwn) <= 3 && Math.abs(B.enemies.remotes.size - aOwn) <= 3, `A shows ${A.enemies.remotes.size} of ${bOwn}, B shows ${B.enemies.remotes.size} of ${aOwn}`);
  let worst = 0;
  let orphans = 0;
  for (const [rid, m] of A.enemies.remotes) {
    const e = B.enemies.byId.get(rid);
    if (!e || !e.alive) orphans++;
    else worst = Math.max(worst, Math.hypot(e.x - m.x, e.z - m.z));
  }
  check('a mirrored enemy stands where the real one does', orphans <= 2 && worst < 2.5, `${worst.toFixed(2)} m at worst, ${orphans} without an original`);
  check('the director counts only its own', A.enemies.count === own(A).length && A.enemies.list.filter((e) => e.alive).length === own(A).length + A.enemies.remotes.size);
  const mirror = [...A.enemies.remotes.values()][0];
  check('weapons find mirrored enemies like any other', !!mirror && !!A.enemies.nearest(mirror.x, mirror.z, 1) && mirror.remote && mirror.type === B.enemies.byId.get(mirror.rid).type);

  // clear the field: every kill pays both players
  A.cheats.noSpawn = B.cheats.noSpawn = true;
  run(0.3);
  const shownOnA = A.enemies.remotes.size;
  const dropsA = A.drops;
  const killsA = A.kills;
  const bKilled = own(B).length;
  for (const e of own(B)) B.killEnemy(e, null);
  run(0.3);
  check('what the partner kills near you pays you too', A.drops - dropsA >= shownOnA - 2 && A.drops - dropsA <= bKilled && A.enemies.remotes.size === 0, `${A.drops - dropsA} gems for ${bKilled} kills, ${shownOnA} of them shown`);
  check('but the kills are theirs to count', A.kills === killsA && B.kills === bKilled);
  for (const e of own(A)) A.killEnemy(e, null);
  run(0.3);
  check('the field is clear on both screens', A.enemies.list.length === 0 && B.enemies.list.length === 0);

  // ---- hitting the partner's enemies
  A.stats.crit = B.stats.crit = 0;
  let at = beside(B, 9, 0);
  let e = B.enemies.spawn('brute', at.x, at.z);
  run(0.3);
  let m = A.enemies.remotes.get(e.id);
  check('a new enemy shows up on the partner\'s screen within a few frames', !!m && m.type.id === 'brute' && m.maxHp === Math.ceil(e.maxHp));
  const hp0 = e.hp;
  A.hitEnemy(m, 20, null, 1, 0, 6);
  check('a hit shows at once where it was dealt', m.hp <= Math.ceil(hp0) - 20 && m.kx === 0);
  A.versus.coop.flush();
  la.pump();
  check('and reaches the game that runs the enemy, push and all', Math.abs(e.hp - (hp0 - 20)) < 0.011 && e.kx > 0 && e.flash > 0, `${hp0.toFixed(2)} -> ${e.hp.toFixed(2)}`);
  run(0.3);
  check('the two games agree on its health', m.alive && e.hp <= m.hp && m.hp - e.hp < 1.02);

  let before = { a: A.drops, b: B.drops, ka: A.kills, kb: B.kills };
  A.hitEnemy(m, 1e6, null, 0, 0, 0);
  check('a killing blow drops it there and then, and pays', !m.alive && !A.enemies.remotes.has(e.id) && A.drops === before.a + 1 && A.kills === before.ka + 1);
  check('before its own game has even heard', e.alive);
  A.versus.coop.flush();
  la.pump();
  check('which then pays its player as well, and counts no kill', !e.alive && B.drops === before.b + 1 && B.kills === before.kb);
  run(0.4);
  check('and it stays dead on both screens', A.enemies.list.length === 0 && B.enemies.list.length === 0);

  // ---- slows cross over too
  at = beside(B, 9, 0);
  e = B.enemies.spawn('brute', at.x, at.z);
  run(0.3);
  m = A.enemies.remotes.get(e.id);
  m.slowT = 2;
  m.slowMul = 0.06;
  run(0.3);
  check('an enemy slowed on one screen slows on the other', e.slowT > 1 && e.slowMul === 0.06, `slowT ${e.slowT.toFixed(2)}`);
  B.killEnemy(e, null);
  run(0.3);

  // ---- what an enemy is comes across
  at = beside(B, 8, 3);
  e = B.enemies.spawn('grub', at.x, at.z, { elite: true, affix: 'warded' });
  run(0.3);
  m = A.enemies.remotes.get(e.id);
  check('an elite arrives as an elite, modifier and all', !!m && m.elite && m.affix === 'warded' && m.scale === e.scale && m.xp === e.xp && m.wardT === 1);
  const warded = m.hp;
  A.hitEnemy(m, 10, null, 0, 0, 0);
  check('and its ward holds on the partner\'s screen', Math.abs(warded - m.hp - 4) < 1e-9);
  B.killEnemy(e, null);
  at = beside(B, 10, -4);
  e = B.enemies.spawn('lancer', at.x, at.z);
  e.cs = 1;
  e.ct = 0.7;
  e.cx = 0.6;
  e.cz = 0.8;
  run(0.25);
  m = A.enemies.remotes.get(e.id);
  check('a lancer\'s lane is drawn for both players', !!m && e.cs === 1 && m.cs === 1 && Math.hypot(m.cx - e.cx, m.cz - e.cz) < 0.2 && m.ct > 0 && Math.abs(m.ct - e.ct) < 0.2, m && `lane ${m.cx.toFixed(2)}, ${m.cz.toFixed(2)}`);
  B.killEnemy(e, null);
  run(0.3);

  // ---- out of sight
  at = beside(B, 8, 0);
  e = B.enemies.spawn('grub', at.x, at.z);
  run(0.3);
  const home = { x: A.pc.pos.x, z: A.pc.pos.z };
  const away = Math.abs(home.x - 130) < 170 ? home.x - 130 : home.x + 130;
  put(A, away, home.z);
  run(0.5);
  before = { a: A.drops };
  check('enemies far from you are not sent to you', A.enemies.remotes.size === 0 && Math.abs(B.versus.ghost.x - away) < 3);
  B.killEnemy(e, null);
  e = B.enemies.spawn('grub', at.x, at.z);
  run(0.4);
  check('and a kill far from you pays you nothing', A.drops === before.a && A.enemies.remotes.size === 0);
  put(A, home.x, home.z);
  run(0.4);
  check('walk back and they are there again', A.enemies.remotes.has(e.id));
  B.killEnemy(e, null);
  run(0.3);

  // ---- what can hurt you can hurt your partner
  const p = B.pc.pos;
  const shots = A.proj.list.length;
  B.proj.spawn({ kind: 'orb', hostile: true, x: p.x + 20, y: p.y + 1, z: p.z, vx: 0, vy: 0, vz: 1, r: 0.5, damage: 5, life: 3 });
  B.proj.spawn({ kind: 'bullet', x: p.x, y: p.y + 1, z: p.z, vx: 0, vy: 0, vz: 30, r: 0.3, damage: 5, life: 1 });
  la.pump();
  check('an enemy\'s shot flies on both screens', A.proj.list.length === shots + 1 && A.proj.list[shots].hostile && A.proj.list[shots].vz === 1);
  check('and is not sent back again', B.proj.list.filter((s) => s.hostile).length === 1);
  const zones = A.zones.list.length;
  B.zones.spawn({ type: 'telegraph', x: p.x + 30, y: p.y, z: p.z, r: 3.6, life: 1, damage: 5 });
  B.zones.spawn({ type: 'shock', x: p.x + 30, y: p.y, z: p.z, r: 2, speed: 17, maxR: 46, life: 9, damage: 5 });
  B.zones.spawn({ type: 'telegraph', friendly: true, x: p.x + 30, y: p.y, z: p.z, r: 3, life: 1, damage: 5 });
  B.zones.spawn({ type: 'flame', x: p.x + 30, y: p.y, z: p.z, r: 3, life: 1, damage: 5, tick: 0.3 });
  la.pump();
  const got = A.zones.list.slice(zones);
  check('blast circles and shockwaves are there for both', got.length === 2 && got[0].type === 'telegraph' && got[0].r === 3.6 && got[1].type === 'shock' && got[1].speed === 17 && got[1].maxR === 46 && B.zones.list.length === 4);
  run(1.2);

  // a bloat going off next to both heroes, and an enemy that walks into the wrong one
  A.cheats.god = false;
  A.hp = A.stats.maxHp;
  A.shield = 0;
  A.invulnT = A.hurtCd = 0;
  at = beside(B, 1.5, 0);
  e = B.enemies.spawn('bloat', at.x, at.z);
  run(1.2);
  check('a bloat that goes off beside your partner catches you too', !e.alive && A.hp < A.stats.maxHp, `health ${A.hp.toFixed(1)} of ${A.stats.maxHp}`);
  run(1);
  A.hp = A.stats.maxHp;
  A.shield = 0;
  A.invulnT = A.hurtCd = 0;
  e = B.enemies.spawn('grub', at.x, at.z);
  run(1.5);
  check('an enemy hunting your partner still hurts to walk into', A.hp < A.stats.maxHp && e.alive);
  A.cheats.god = true;
  B.killEnemy(e, null);
  run(0.3);
}

// ---------------------------------------------------------------- the boss
{
  const T = table();
  const { A, B, la, run } = T;
  T.start();
  A.stats.crit = B.stats.crit = 0;
  B.summonBoss(B.objects.gate);
  check('the joiner asks; the boss is not theirs to run', !B.enemies.boss && !A.enemies.boss);
  la.pump();
  const boss = A.enemies.boss;
  check('the host\'s game summons it', !!boss && boss.alive && !boss.remote && A.ui.banners.includes(BOSSES[0].name.toUpperCase()));
  check('with health for two', boss && boss.maxHp >= BOSSES[0].hp * COOP.BOSS_HP);
  run(0.3);
  const mb = B.enemies.boss;
  check('and the joiner sees it arrive', !!mb && mb.remote && mb.boss && mb.maxHp === Math.ceil(boss.maxHp) && B.ui.banners.includes(BOSSES[0].name.toUpperCase()) && Math.hypot(mb.x - boss.x, mb.z - boss.z) < 3);
  B.summonBoss(B.objects.gate);
  la.pump();
  check('there is only ever one', A.enemies.list.filter((e) => e.boss).length === 1);

  check('it goes for each player in turn', A.aimAt({ atkIndex: 0 }) === A.pc && A.aimAt({ atkIndex: 1 }) === A.pc && A.aimAt({ atkIndex: 2 }).pos === A.versus.ghost && A.aimAt({ atkIndex: 3 }).vel === A.versus.ghost.vel && A.aimAt({ atkIndex: 4 }) === A.pc);
  A.versus.rival.down = true;
  const spared = A.aimAt({ atkIndex: 2 }) === A.pc;
  A.versus.rival.down = false;
  A.versus.coop.down = true;
  const pressed = A.aimAt({ atkIndex: 0 }).pos === A.versus.ghost;
  A.versus.coop.down = false;
  check('and never for one who is down', spared && pressed);
  // it is a long way off, so it opens with a leap across the stage: the fastest thing a mirror has to follow
  let walk = 0;
  let leap = 0;
  let late = 0;
  let arc = 0;
  let flying = false;
  for (let i = 0; i < 300; i++) {
    T.step();
    const d = Math.hypot(mb.x - boss.x, mb.z - boss.z);
    if (boss.state === 'leap' && flying) {
      leap = Math.max(leap, d);
      arc = Math.max(arc, mb.jumpY);
    } else if (boss.state === 'leap' || mb.state === 'leap') late = Math.max(late, d);
    else walk = Math.max(walk, d);
    flying = mb.state === 'leap';
  }
  check('it fights on the host\'s game and is shown on the joiner\'s', boss.alive && mb.alive && walk < 4 && Math.hypot(mb.x - boss.x, mb.z - boss.z) < 2.5 && mb.state === boss.state, `${walk.toFixed(2)} m apart at worst on foot, now ${Math.hypot(mb.x - boss.x, mb.z - boss.z).toFixed(2)} m`);
  // the jump is sent as a jump, so the picture flies the same arc; it starts up to a tenth of a second late
  check('its leap across the stage is the same leap on both', leap > 0 && leap < 2.5 && arc > 10 && Math.abs(mb.y - boss.y) < 0.5, `${leap.toFixed(2)} m apart in the air, ${late.toFixed(2)} m before the joiner hears of it`);

  const hp0 = boss.hp;
  B.hitEnemy(mb, 100, null, 0, 0, 0);
  B.versus.coop.flush();
  la.pump();
  check('the joiner\'s weapons hurt it', Math.abs(boss.hp - (hp0 - 100)) < 0.011);
  B.hitEnemy(mb, 1e9, null, 0, 0, 0);
  check('a killing blow from the joiner waits for the host\'s word', mb.alive && mb.hp === 1 && B.enemies.boss === mb && B.run.bosses === 0);
  const chests = A.objects.added.length;
  B.versus.coop.flush();
  la.pump();
  check('the host\'s game kills it', !boss.alive && !A.enemies.boss && A.run.bosses === 1 && A.objects.gate.portal && A.objects.added.length === chests + 2);
  check('and the joiner is paid the same', !B.enemies.boss && B.run.bosses === 1 && B.objects.gate.portal && B.objects.added.filter((t) => t === 'chest').length === 2 && B.ui.banners.some((t) => /FALLS/.test(t)));
  run(0.3);
  check('no boss is left on either screen', A.enemies.list.every((e) => !e.boss) && B.enemies.list.every((e) => !e.boss));
}

// ---------------------------------------------------------------- down, up again, and both down
{
  const T = table();
  const { A, B, la, run } = T;
  T.start();
  put(B, A.pc.pos.x + 30, A.pc.pos.z);
  run(0.3);
  A.cheats.god = false;
  A.die();
  check('a hero whose health runs out is down, not out', A.downed && A.state === 'play' && A.hp === 0 && A.versus.phase === 'play' && A.ui.banners.includes('YOU ARE DOWN'));
  run(0.2);
  check('the partner is told', B.versus.rival.down && /partner is down/.test(B.versus.coop.note()) && /You are down/.test(A.versus.coop.note()));
  A.invulnT = A.hurtCd = 0;
  A.hurtPlayer(50, null);
  const at = { x: A.pc.pos.x, z: A.pc.pos.z };
  A.input.down = (a) => a === 'forward';
  A.cheats.noSpawn = false;
  run(1);
  A.input.down = () => false;
  A.cheats.noSpawn = true;
  check('a downed hero cannot move, cannot be hurt, and draws no new enemies', Math.hypot(A.pc.pos.x - at.x, A.pc.pos.z - at.z) < 0.01 && A.hp === 0 && own(A).length === 0);

  run(2);
  check('nothing happens while the partner is away', A.downed && A.versus.coop.revive === 0);
  put(B, at.x + 1, at.z);
  run(1.5);
  check('standing by a fallen partner fills the count on both screens', A.downed && A.versus.coop.revive > 0.3 && A.versus.coop.revive < 0.7 && B.versus.rival.rev > 0.3 && /Getting your partner up: \d+%/.test(B.versus.coop.note()), `${A.versus.coop.revive.toFixed(2)}`);
  put(B, at.x + 30, at.z);
  run(0.6);
  const slipped = A.versus.coop.revive;
  put(B, at.x + 1, at.z);
  run(2.6);
  check('walking off lets it drain, coming back finishes it', slipped > 0 && slipped < 0.5 && !A.downed);
  check('the hero gets up with part of their health and a moment of safety', A.hp >= A.stats.maxHp * COOP.REVIVE_HP && A.hp < A.stats.maxHp * 0.6 && A.invulnT > 0 && A.ui.banners.includes('BACK UP'));
  run(0.2);
  check('and the partner hears of it', !B.versus.rival.down && B.versus.coop.revived === 1 && B.versus.coop.note() === '' && A.versus.coop.downs === 1);

  // both down
  run(1.5);
  A.die();
  run(0.2);
  B.die();
  check('the second hero to fall ends the run', B.state === 'dead' && B.versus.phase === 'over' && !!B.ui.ended && !B.ui.ended.win);
  la.pump();
  check('for both', A.state === 'dead' && A.versus.phase === 'over' && A.ui.ended.opts.title === 'BOTH DOWN' && /Both of you fell/.test(A.ui.ended.sub));
  check('a co-op run is recorded and paid like any other', A.save.records.runs === 1 && B.save.records.runs === 1 && A.ui.ended.reward && !A.ui.ended.reward.dev && A.ui.ended.reward.gain >= 0 && A.save.meta.shards === A.ui.ended.reward.gain);
  check('the end screen says how the partner did', A.ui.ended.opts.rows.some((r) => r[0] === 'Times down' && r[1] === 2) && A.ui.ended.opts.rows.some((r) => r[0] === "Partner's level"));
  check('and offers the lobby', !!button(A, 'Back to lobby') && !!button(A, 'Title'));
  button(A, 'Back to lobby').onClick();
  button(B, 'Back to lobby').onClick();
  la.pump();
  check('where both are again, on the same link', A.versus.phase === 'lobby' && B.versus.phase === 'lobby' && A.versus.them.here && B.versus.them.here && A.vsMode === null && A.ui.current === 'versus');
  const seed = A.versus.seed;
  B.versus.setReady(true);
  la.pump();
  A.versus.setReady(true);
  la.pump();
  check('another run starts fresh', A.versus.phase === 'count' && A.versus.seed !== seed && A.vsMode === 'coop' && !A.downed && A.hp === A.stats.maxHp && A.versus.coop.downs === 0);

  // two heroes falling in the same instant
  const U = table();
  U.start();
  U.A.die();
  U.B.die();
  check('two heroes down at once: each waits', U.A.downed && U.B.downed && U.A.state === 'play');
  U.run(0.3);
  check('until word crosses, and then it is over for both', U.A.state === 'dead' && U.B.state === 'dead' && U.A.versus.phase === 'over' && U.B.versus.phase === 'over');
}

// ---------------------------------------------------------------- the portal, stage after stage
{
  const T = table();
  const { A, B, la, run } = T;
  T.start();
  const seed0 = A.world.seed;
  A.nextStage();
  la.pump();
  fellBoss(T);
  check('the boss down opens the portal for both', A.objects.gate.portal && B.objects.gate.portal && A.versus.round === 0);
  A.nextStage();
  check('one player at the portal waits', A.versus.coop.inPortal && A.versus.coop.leaveT > 0 && A.versus.round === 0 && A.ui.banners.includes('WAITING AT THE PORTAL'));
  la.pump();
  check('the other is told, with a count', B.versus.coop.leaveT > 0 && B.ui.banners.includes('YOUR PARTNER IS AT THE PORTAL') && /Step in to go now/.test(B.versus.coop.note()) && /leaving in \d+ s$/.test(A.versus.coop.note()));
  B.nextStage();
  la.pump();
  check('both in: both go, to the same next stage', A.versus.round === 1 && B.versus.round === 1 && A.stage === 1 && B.stage === 1 && A.world.seed === B.world.seed && A.world.seed !== seed0 && A.run.stages === 1 && B.run.stages === 1);
  check('which starts clean', A.enemies.list.length === 0 && !A.objects.gate.portal && A.versus.coop.leaveT < 0 && !A.versus.coop.inPortal && A.stageTime < 0.1);
  run(0.5);
  check('and they find each other there', A.versus.ghost.show && Math.hypot(A.versus.ghost.x - B.pc.pos.x, A.versus.ghost.z - B.pc.pos.z) < 1);

  // the wait running out, with a partner who is down
  fellBoss(T);
  B.die();
  run(0.2);
  A.nextStage();
  run(COOP.PORTAL_WAIT - 1);
  check('the count runs down', A.versus.round === 1 && B.versus.round === 1 && A.versus.coop.leaveT > 0 && A.versus.coop.leaveT < 1.5);
  run(1.5);
  check('and then both go, ready or not', A.versus.round === 2 && B.versus.round === 2 && A.stage === 2 && B.stage === 2 && A.world.seed === B.world.seed);
  check('a downed hero arrives standing', !B.downed && B.hp > 0);
  run(0.3);

  // the third boss: the run is won, and can go on
  fellBoss(T);
  run(4);
  check('three bosses down wins the run for both', A.state === 'dead' && B.state === 'dead' && A.ui.ended.win && B.ui.ended.win && A.save.records.wins === 1 && B.save.records.wins === 1 && A.run.bosses === 3 && B.run.bosses === 3);
  check('with the lobby on offer next to going on', !!button(A, 'Keep going') && !!button(A, 'Back to lobby') && A.versus.phase === 'play');
  button(A, 'Keep going').onClick();
  A.nextStage();
  run(COOP.PORTAL_WAIT + 0.5);
  check('going on takes the partner along, off their win screen', A.versus.round === 3 && B.versus.round === 3 && B.state === 'play' && A.state === 'play');
  check('into the next loop', A.stage === 0 && A.loop === 1 && B.loop === 1 && A.world.seed === B.world.seed);
}

// ---------------------------------------------------------------- a partner who leaves
{
  // mid fight, with the host's boss on the field
  const T = table();
  const { A, B, la, run } = T;
  T.start();
  A.summonBoss(A.objects.gate);
  const at = beside(A, 8, 0);
  A.enemies.spawn('grub', at.x, at.z);
  run(0.4);
  const mb = B.enemies.boss;
  check('(a boss and an enemy of the host\'s are on the joiner\'s screen)', mb && mb.remote && B.enemies.remotes.size === 2);
  A.toTitle();
  la.pump();
  check('the one left behind plays on alone', B.vsMode === null && B.state === 'play' && B.versus.phase === 'off' && B.ui.toasts.includes('Your partner left.') && !B.coop);
  check('the partner\'s enemies leave with them', B.enemies.remotes.size === 0 && B.enemies.list.filter((e) => e.alive && !e.boss).length === 0);
  check('the boss stays, and is theirs to run now', B.enemies.boss === mb && mb.alive && !mb.remote && mb.state === 'chase');
  const x0 = mb.x;
  B.step(1 / 60);
  for (let i = 0; i < 120; i++) B.step(1 / 60);
  check('and it comes for them', mb.alive && (mb.x !== x0 || mb.state !== 'chase'));
  B.killEnemy(mb, null);
  check('killing it alone still opens the portal', B.run.bosses === 1 && B.objects.gate.portal && !B.enemies.boss);
  B.cheats.god = false;
  B.die();
  check('alone, a death is a death', B.state === 'dead' && B.ui.ended && !B.ui.ended.win && !button(B, 'Back to lobby') && B.save.records.runs === 1);

  // while down
  const U = table();
  U.start();
  U.run(1.5);
  U.B.die();
  U.run(0.2);
  check('(the joiner is down)', U.B.downed && U.B.state === 'play');
  U.A.toTitle();
  U.la.pump();
  check('a downed hero whose partner leaves is out', U.B.state === 'dead' && U.B.vsMode === null && U.B.ui.ended && !U.B.ui.ended.win && U.B.save.records.runs === 1);

  // back to the lobby, link kept
  const V = table();
  V.start();
  V.run(2);
  V.A.pause();
  check('the menu does not stop a co-op run', V.A.state === 'pause' && V.A.simLive());
  V.A.coopQuit();
  check('leaving for the lobby banks the run', V.A.versus.phase === 'lobby' && V.A.vsMode === null && V.A.save.records.runs === 1 && V.A.state === 'title');
  V.la.pump();
  check('the partner plays on, still linked', V.B.vsMode === null && V.B.state === 'play' && V.B.versus.phase === 'over' && !!V.B.versus.link && V.B.ui.toasts.includes('Your partner went back to the lobby.'));
  V.B.pause();
  check('alone, the menu stops the game again', !V.B.simLive());
  V.B.resume();
  V.B.cheats.god = false;
  V.B.die();
  check('and when their run ends the lobby is one press away', V.B.state === 'dead' && !!button(V.B, 'Back to lobby') && !!button(V.B, 'Try again'));
  button(V.B, 'Back to lobby').onClick();
  V.la.pump();
  check('where the partner is waiting', V.B.versus.phase === 'lobby' && V.A.versus.phase === 'lobby' && V.A.versus.them.here && V.B.versus.them.here);
}

// ---------------------------------------------------------------- the threat level of a run for two
{
  // the lobby opens at the level the host plays at alone
  const C = makeGame('A');
  const D = makeGame('B');
  C.settings.threat = 4;
  D.settings.threat = 0;
  const [lc, ld] = loopbackPair();
  C.versus.open(lc, true);
  D.versus.open(ld, false);
  lc.pump();
  check('the lobby opens at the level the host plays at alone', C.versus.threat === 4 && D.versus.threat === 4 && D.settings.threat === 0);

  const T = table();
  const { A, B, la } = T;
  T.start();
  check('a run for two starts on Standard unless the host says otherwise', A.threat === THREAT_DEFAULT && B.threat === THREAT_DEFAULT);
  const hpBefore = B.director.scale().hp;
  check('the host can raise it in the middle of the run', A.threatLock() === '' && A.setThreat(4) && A.threat === 4);
  la.pump();
  check('and the partner\'s game follows, and says so', B.threat === 4 && B.versus.threat === 4 && B.ui.toasts.includes('Threat: ' + THREAT[4].name));
  check('so both hordes are raised at the new level', Math.abs(B.director.scale().hp / hpBefore - THREAT[4].hp) < 0.05 && Math.abs(A.director.scale().hp - B.director.scale().hp) < 1e-6, `×${(B.director.scale().hp / hpBefore).toFixed(2)}`);
  check('the partner cannot change it', B.threatLock().length > 0 && !B.setThreat(0) && (la.pump(), A.threat === 4 && B.threat === 4));
  T.run(1);
  check('and the run pays both for the time at each level', A.threatPay() > 1 && A.threatPay() < THREAT[4].shards && Math.abs(A.threatPay() - B.threatPay()) < 0.05, `×${A.threatPay().toFixed(2)}`);
  // the partner leaves: the level stays, and is the player's own to change
  B.versus.leave();
  la.pump();
  T.A.step(1 / 60);
  check('a player left alone keeps the level and can change it', A.vsMode === null && A.threat === 4 && A.threatLock() === '' && A.setThreat(2) && A.threat === 2 && A.settings.threat === 2);
}

// ---------------------------------------------------------------- the 1v1 modes are not co-op
{
  const T = table();
  const { A, B, la } = T;
  A.settings.threat = 4;
  A.save.meta.shards = 100;
  buyUpgrade(A.save.meta, 'hide');
  A.versus.setMode('war');
  la.pump();
  B.versus.setReady(true);
  la.pump();
  A.versus.setReady(true);
  la.pump();
  T.run(3.3);
  check('a 1v1 match still leaves the Workshop out', A.vsMode === 'war' && A.duel && !A.coop && A.stats.maxHp === B.stats.maxHp);
  check('and is always played on Standard', A.threat === THREAT_DEFAULT && B.threat === THREAT_DEFAULT && A.threatLock().length > 0 && !A.setThreat(4) && A.threat === THREAT_DEFAULT);
  A.cheats.god = B.cheats.god = true;
  const at = beside(B, 6, 0);
  B.enemies.spawn('grub', at.x, at.z);
  B.proj.spawn({ kind: 'orb', hostile: true, x: at.x, y: 5, z: at.z, vx: 0, vy: 0, vz: 1, r: 0.5, damage: 5, life: 3 });
  T.run(0.5);
  check('and each player keeps their own horde to themselves', A.enemies.remotes.size === 0 && A.enemies.list.every((e) => !e.remote) && A.proj.list.every((s) => !s.hostile) && A.director.scale().hp === B.director.scale().hp);
  check('in a stage of their own', !A.downed && A.aimAt({ atkIndex: 2 }) === A.pc);
}

// ---------------------------------------------------------------- co-op on Halo World's rings
{
  const T = table();
  const { A, B, la, run } = T;
  T.start(true);
  const L = HALO.L;
  const w = A.world;
  const x0 = w.spawn.x;
  check('a co-op run can be played on Halo World', A.halo && B.halo && w.ring && B.world.ring && A.coop && A.versus.phase === 'play');
  check('both on the same ring, with no gate to find', w.seed === B.world.seed && !A.objects.gate && !B.objects.gate);
  check('each game counts its own hero\'s lap from the start line', A.haloRun && B.haloRun && A.haloRun.x0 === x0 && B.haloRun.x0 === x0 && !A.haloRun.done && !B.haloRun.done);

  // they went round opposite ways and met on the far side: by their own counts, a whole lap apart
  put(A, x0 + L / 2, 6);
  put(B, x0 - L / 2 + 1.5, 6);
  run(0.6);
  const gA = A.versus.ghost;
  const gB = B.versus.ghost;
  check('a partner a lap away by the count stands beside you', gA.show && Math.hypot(gA.x - (B.pc.pos.x + L), gA.z - B.pc.pos.z) < 1 && Math.abs(gA.x - A.pc.pos.x) < 3, `${(gA.x - A.pc.pos.x).toFixed(1)} m from A`);
  check('on both screens', gB.show && Math.hypot(gB.x - (A.pc.pos.x - L), gB.z - A.pc.pos.z) < 1);
  check('and how far round each is goes across', Math.abs(A.versus.rival.hl - 0.5) < 0.02 && Math.abs(B.versus.rival.hl - 0.5) < 0.02, `${A.versus.rival.hl} and ${B.versus.rival.hl}`);
  B.versus.coop.goDown();
  run(COOP.REVIVE_TIME + 0.4);
  check('and can get you up there', !B.versus.coop.down && A.versus.coop.revived === 1);

  // their enemies, and what those throw, land on this lap
  let at = beside(B, 8, 0);
  const e = B.enemies.spawn('brute', at.x, at.z);
  run(0.3);
  const m = A.enemies.remotes.get(e.id);
  check('a partner\'s enemy shows up by you, not a lap away', !!m && Math.hypot(m.x - (e.x + L), m.z - e.z) < 2.5, m && `${(m.x - A.pc.pos.x).toFixed(1)} m from A`);
  const hp0 = e.hp;
  A.hitEnemy(m, 20, null, 1, 0, 6);
  A.versus.coop.flush();
  la.pump();
  check('a hit on it there reaches its own game', e.hp < hp0 - 19, `${hp0.toFixed(1)} -> ${e.hp.toFixed(1)}`);
  B.killEnemy(e, null);
  run(0.3);
  check('and so does its death', !m.alive && A.enemies.remotes.size === 0);
  at = beside(B, 4, 0);
  B.zones.spawn({ type: 'telegraph', x: at.x, y: B.pc.pos.y, z: at.z, r: 3, damage: 5, life: 1 });
  la.pump();
  const zn = A.zones.list.find((z) => z.echo);
  check('a blast circle comes to the same spot, by you', !!zn && Math.abs(zn.x - (at.x + L)) < 0.05 && Math.abs(zn.z - at.z) < 0.05, zn && `x ${zn.x.toFixed(1)}, A at ${A.pc.pos.x.toFixed(1)}`);
  run(1.2);

  // the joiner comes all the way round first (backwards): the host's game raises the shrine for both
  put(B, x0 - L - 1, 0);
  B.step(1 / 60);
  check('the joiner\'s lap is reported to the host, not raised', B.haloRun.asked && !B.haloRun.done && !B.objects.gate && !A.objects.gate);
  la.pump();
  const ga = A.objects.gate;
  const gb = B.objects.gate;
  check('the host\'s game raises it', A.haloRun.done && A.haloRun.dir === -1 && !!ga);
  check('and the joiner\'s as soon as the host says so', B.haloRun.done && B.haloRun.dir === -1 && !!gb);
  const onRing = (x) => ((x % L) + L) % L;
  check('in the same place in both, past the start line the way the joiner came', ga && gb && Math.abs(onRing(ga.x) - onRing(gb.x)) < 1e-6 && Math.abs(onRing(ga.x) - (L - HALO.GATE_AHEAD)) < 1e-6 && ga.z === gb.z, ga && gb && `${onRing(ga.x).toFixed(1)} and ${onRing(gb.x).toFixed(1)}`);
  check('each on its own hero\'s lap', ga && gb && Math.abs(ga.x - A.pc.pos.x) <= L / 2 && Math.abs(gb.x - B.pc.pos.x) <= L / 2);
  check('and each player is told who came round', A.ui.banners.includes('YOUR PARTNER CIRCLED THE RING') && B.ui.banners.includes('THE RING IS CIRCLED'));
  put(A, x0 + L + 1, 0);
  run(0.3);
  check('a second lap, the other way, raises no second shrine', A.objects.added.filter((t) => t === 'gate').length === 1 && B.objects.added.filter((t) => t === 'gate').length === 1);

  // the boss: summoned by the joiner, run by the host, and seen by the joiner by its own shrine
  B.summonBoss(gb);
  la.pump();
  run(0.3);
  const boss = A.enemies.boss;
  const shown = B.enemies.boss;
  check('the joiner\'s shrine asks the host for the boss', !!boss && !boss.remote && Math.abs(boss.x - (ga.x - 16)) < 4, boss && `${(boss.x - ga.x).toFixed(1)} m from the host's shrine`);
  check('which the joiner sees by its own shrine', !!shown && shown.remote && Math.abs(shown.x - (gb.x - 16)) < 4, shown && `${(shown.x - gb.x).toFixed(1)} m from the joiner's shrine`);
  A.killEnemy(boss, null);
  la.pump();
  check('its fall opens both portals', ga.portal && gb.portal);
  A.versus.coop.portal();
  la.pump();
  B.versus.coop.portal();
  la.pump();
  check('and the portal takes both to the next ring', A.world.ring && B.world.ring && A.world.seed === B.world.seed && A.world.theme.id === 'dunes' && A.versus.round === 1 && B.versus.round === 1);
  check('where the lap starts again, with no shrine', !A.haloRun.done && !B.haloRun.done && !A.haloRun.asked && !B.haloRun.asked && !A.objects.gate && !B.objects.gate);
}

{
  // the joiner came round, and the host left before saying the shrine was up
  const T = table();
  const { B } = T;
  T.start(true);
  put(B, B.world.spawn.x + HALO.L + 1, 0);
  B.step(1 / 60);
  check('(a lap reported)', B.haloRun.asked && !B.objects.gate);
  B.versus.lost('The connection closed.');
  B.step(1 / 60);
  check('the run goes on alone, and the shrine rises there', !B.coop && B.haloRun.done && B.haloRun.dir === 1 && !!B.objects.gate && B.ui.banners.includes('THE RING IS CIRCLED'));
}

{
  const T = table();
  const { A, B } = T;
  T.start(true, 'war');
  check('a Horde War can be played on a ring', A.vsMode === 'war' && A.world.ring && B.world.ring && A.world.seed === B.world.seed);
  check('with no lap to run, as it has no boss', !A.haloRun && !B.haloRun);
  put(A, A.world.spawn.x + HALO.L + 5, 0);
  T.run(0.2);
  check('so going all the way round raises nothing', !A.objects.gate && !A.objects.added.includes('gate'));
}

{
  const T = table();
  const { A, B } = T;
  T.start(true, 'race');
  check('a Seed Race can be played on rings', A.vsMode === 'race' && A.world.ring && B.world.ring && A.world.seed === B.world.seed && A.haloRun && B.haloRun);
  put(A, A.world.spawn.x - HALO.L - 2, 0);
  T.run(0.2);
  check('where each player raises their own shrine', A.haloRun.done && !!A.objects.gate && !B.haloRun.done && !B.objects.gate);
  check('and the rival sees how far round the other is', B.versus.rival.hl === 1 && A.versus.rival.hl >= 0 && A.versus.rival.hl < 0.05);
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
