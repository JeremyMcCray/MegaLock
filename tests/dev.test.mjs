// Headless checks for the dev toolkit's commands (src/dev.js). They run against a stand-in for the
// game that has just the parts the commands touch: no page, no renderer. Run with: npm test

import { DevTools, CHEATS, newCheats, noclipStep } from '../src/dev.js';
import { CHARACTER_BY_ID, TOMES, computeStats } from '../src/data.js';
import { EVOLUTIONS, EVO_LEVEL, canEvolve } from '../src/weapons.js';
import { ENEMY_TYPES } from '../src/enemies.js';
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

function fakeGame(hero = 'rook') {
  const world = makePracticeWorld();
  const pc = new PlayerController(world);
  pc.teleport(world.spawn.x, world.spawn.y, world.spawn.z);
  const g = {
    state: 'play',
    cheats: newCheats(),
    timeScale: 1,
    rnd: mulberry32(5),
    level: 1,
    xpNeed: 9,
    pendingLevels: 0,
    gold: 0,
    hp: 10,
    shield: 0,
    stage: 0,
    stageTime: 0,
    practice: false,
    run: { character: CHARACTER_BY_ID[hero], level: 1, weapons: [], tomes: [], items: [], boons: {}, flags: {} },
    applyStats() {
      this.run.level = this.level;
      this.stats = computeStats(this.run);
    },
    ui: { current: null, buildBar() {}, toast() {} },
    cam: { yaw: 0, pitch: 0 },
    pc,
    world,
    director: { finalSwarm: true },
    objects: { list: [], gate: null },
    enemies: {
      list: [],
      boss: null,
      spawn(type, x, z, o) {
        const e = { type: ENEMY_TYPES[type], x, z, alive: true, boss: false, elite: !!o.elite, affix: o.affix, tag: o.tag, speed: 4, dmg: 4, atkCd: 0, shootCd: 0 };
        this.list.push(e);
        return e;
      },
    },
  };
  g.applyStats();
  return g;
}

// ---------------------------------------------------------------- switches
{
  const g = fakeGame();
  const dev = new DevTools(g);
  check('the toolkit is off without a page asking for it', !dev.on && !dev.open && dev.enable() === false);
  check('every cheat starts off', CHEATS.every((c) => g.cheats[c.id] === false) && Object.keys(g.cheats).length === CHEATS.length);
  check('cheat ids are unique', new Set(CHEATS.map((c) => c.id)).size === CHEATS.length);
  check('a cheat flips on and off', dev.cheat('god') && g.cheats.god === true && dev.cheat('god') && g.cheats.god === false);
  check('a cheat can be set outright', dev.cheat('freeze', true) && dev.cheat('freeze', true) && g.cheats.freeze === true);
  check('an unknown cheat is refused', !dev.cheat('nope') && !('nope' in g.cheats) && dev.ok === false);
  check('cheats alone count as armed', dev.armed() && dev.active().includes('freeze enemies'));
  dev.cheat('freeze', false);
  check('nothing on means not armed', !dev.armed() && dev.active().length === 0);
  check('game speed is set and clamped', dev.speed(0.25) && g.timeScale === 0.25 && dev.speed(999) && g.timeScale === 16);
  check('a changed game speed counts as armed', dev.armed());
  check('a bad game speed is refused', !dev.speed(0) && !dev.speed('fast') && g.timeScale === 16);
  check('frame stepping needs the panel to have stopped the game', !dev.step());
}

// ---------------------------------------------------------------- which runs are kept out of the save
{
  const g = fakeGame();
  const dev = new DevTools(g);
  check('an untouched run counts', !dev.voids(g.run));
  dev.heal();
  check('a command marks the run', g.run.dev === true && g.hp === g.stats.maxHp);
  check('a marked run is kept out of the save', dev.voids(g.run));
  dev.prefs.countRuns = true;
  check('unless dev runs are set to count', !dev.voids(g.run));
  g.state = 'title';
  const before = g.run.weapons.length;
  check('commands refuse on the title screen', !dev.weapon('cleaver') && !dev.spawn('grub') && !dev.levels(1) && g.run.weapons.length === before, dev.msg);
}

// ---------------------------------------------------------------- hero
{
  const g = fakeGame();
  const dev = new DevTools(g);
  check('gold is added', dev.gold(500) && g.gold === 500 && dev.gold(-900) && g.gold === 0);
  check('levels queue their cards for the tray', dev.levels(3) && g.level === 4 && g.pendingLevels === 3 && g.run.level === 4);
  g.stageTime = GAME.STAGE_TIME + 30;
  check('the stage clock can be wound back out of the final swarm', dev.clock(120) && g.stageTime === 120 && g.director.finalSwarm === false);
  g.practice = true;
  check('the practice course has no clock to set', !dev.clock(60) && g.stageTime === 120);
}

// ---------------------------------------------------------------- build
{
  const g = fakeGame();
  const dev = new DevTools(g);
  const run = g.run;
  check('a weapon is added', dev.weapon('sixgun') && run.weapons.length === 1 && run.weapons[0].level === 1);
  check('the same weapon is not added twice', !dev.weapon('sixgun') && run.weapons.length === 1);
  check('an unknown weapon is refused', !dev.weapon('bfg') && !dev.weaponUp('bfg') && !dev.evolve('bfg') && !dev.dropWeapon('bfg'));
  const base = JSON.stringify(run.weapons[0].s);
  check('levelling a weapon changes its numbers', dev.weaponUp('sixgun', 3) && run.weapons[0].level === 4 && JSON.stringify(run.weapons[0].s) !== base);
  check('"ready" brings level and tome', dev.ready('sixgun') && run.weapons[0].level === EVO_LEVEL && canEvolve(run.weapons[0], new Set(run.tomes.map((t) => t.def.id))), dev.msg);
  check('evolving works once', dev.evolve('sixgun') && run.weapons[0].evo === EVOLUTIONS.sixgun && !dev.evolve('sixgun') && !dev.ready('sixgun'));

  for (const id of ['frost', 'halo', 'orbit']) dev.weapon(id);
  check('the weapon slots still apply', run.weapons.length === GAME.WEAPON_SLOTS && !dev.weapon('cleaver') && run.weapons.length === GAME.WEAPON_SLOTS, dev.msg);
  dev.evolve('frost');
  check('removing an evolved weapon takes its run flag with it', run.flags.shatter === true && dev.dropWeapon('frost') && !('shatter' in run.flags) && run.weapons.length === 3);

  const might = TOMES.find((t) => t.id === 'might');
  const dmg = g.stats.damage;
  check('a tome is added at its common value', dev.tome('might') && run.tomes.find((t) => t.def === might).value === might.per && Math.abs(g.stats.damage - dmg - might.per) < 1e-9);
  check('a held tome gains levels', dev.tome('might', 2) && run.tomes.find((t) => t.def === might).level === 3 && Math.abs(g.stats.damage - dmg - might.per * 3) < 1e-9);
  dev.tome('haste');
  dev.tome('reach');
  check('the tome slots still apply', run.tomes.length === GAME.TOME_SLOTS && !dev.tome('swift') && run.tomes.length === GAME.TOME_SLOTS, dev.msg);
  check('"ready" says so when the tome has no slot', !dev.ready('orbit') && run.weapons.find((w) => w.def.id === 'orbit').level === EVO_LEVEL && /no free slot/.test(dev.msg), dev.msg);
  check('a tome is removed', dev.dropTome('haste') && run.tomes.length === 3 && !dev.dropTome('haste'));

  const hp = g.stats.maxHp;
  check('items stack and reach the stat sheet', dev.item('heart') && dev.item('heart', 4) && run.items.length === 1 && run.items[0].count === 5 && g.stats.maxHp === hp + 200);
  check('an unknown item is refused', !dev.item('ring'));
  check('items can be cleared', dev.clearItems() && run.items.length === 0 && g.stats.maxHp === hp);
}

// ---------------------------------------------------------------- enemies
{
  const g = fakeGame();
  const dev = new DevTools(g);
  const en = g.enemies;
  check('enemies are spawned in front of the camera', dev.spawn('grub', 5) && en.list.length === 5 && en.list.every((e) => e.z < g.pc.pos.z), en.list.map((e) => (e.z - g.pc.pos.z).toFixed(0)).join(','));
  check('an unknown enemy is refused', !dev.spawn('dragon', 3) && en.list.length === 5);
  dev.spawn('brute', 2, { elite: true, affix: 'warded' });
  const elites = en.list.filter((e) => e.elite);
  check('elites carry the modifier asked for', elites.length === 2 && elites.every((e) => e.affix === 'warded'));
  dev.spawn('grub', 3, { passive: true });
  const dummies = en.list.filter((e) => e.tag);
  check('dummies stand still and do no harm', dummies.length === 3 && dummies.every((e) => e.speed === 0 && e.dmg === 0 && e.atkCd === Infinity));
  en.list.length = 0;
  check('a type stops at what can be drawn', dev.spawn('brute', 500) && en.list.length === ENEMY_TYPES.brute.cap && !dev.spawn('brute', 1), dev.msg);
  dev.spawn('grub', 1000);
  check('the field stops at the enemy cap', en.list.length === GAME.MAX_ENEMIES && !dev.spawn('skitter', 1), `${en.list.length} up`);
  const far = Math.max(...en.list.map((e) => Math.hypot(e.x, e.z)));
  check('nothing is spawned outside the map', far <= GAME.PLAY_RADIUS, far.toFixed(1));
  check('an unknown power-up or object is refused', !dev.power('nuke') && !dev.place('castle'));
}

// ---------------------------------------------------------------- teleport
{
  const g = fakeGame();
  const dev = new DevTools(g);
  const p = g.pc.pos;
  const w = g.world;
  check('teleport to a point lands on the ground there', dev.tp(20, -10) && p.x === 20 && p.z === -10 && Math.abs(p.y - w.surfaceAt(20, -10) - 0.1) < 1e-6);
  check('a point outside the map is pulled back in', dev.tp(5000, 0) && Math.hypot(p.x, p.z) <= GAME.PLAY_RADIUS);
  check('teleport back to the start', dev.tp('spawn') && p.x === w.spawn.x && p.z === w.spawn.z);
  check('teleport refuses without both numbers', !dev.tp(4) && p.x === w.spawn.x);
  check('teleport to something the map does not have is refused', !dev.tp('chest'));
  g.objects.list.push({ type: 'chest', x: p.x + 2, y: p.y, z: p.z, used: false }, { type: 'chest', x: p.x + 40, y: w.heightAt(p.x + 40, p.z), z: p.z, used: false }, { type: 'chest', x: p.x + 20, y: p.y, z: p.z, used: true });
  const far = g.objects.list[1];
  check('teleport skips the object underfoot and the used one', dev.tp('chest') && Math.hypot(p.x - far.x, p.z - far.z) < 2.5, `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
  // yaw 0 looks down -Z: forward is (-sin yaw, -cos yaw)
  const fx = -Math.sin(g.cam.yaw);
  const fz = -Math.cos(g.cam.yaw);
  const d = Math.hypot(far.x - p.x, far.z - p.z);
  check('and turns the camera to face it', (fx * (far.x - p.x) + fz * (far.z - p.z)) / d > 0.99);
}

// ---------------------------------------------------------------- noclip
{
  const g = fakeGame();
  const dev = new DevTools(g);
  const pc = g.pc;
  const p = pc.pos;
  const inp = { mx: 0, mz: 1, yaw: 0, jump: false, crouch: false, fast: false };
  const at = { x: p.x, y: p.y, z: p.z };
  noclipStep(pc, inp, 0, 0.5, 20);
  check('level flight goes where the camera looks', Math.abs(p.z - (at.z - 10)) < 1e-9 && p.x === at.x && p.y === at.y && pc.vel.z === -20);
  inp.fast = true;
  noclipStep(pc, inp, 0, 0.5, 20);
  check('dash triples the speed', Math.abs(p.z - (at.z - 40)) < 1e-9);
  inp.fast = false;
  const y0 = p.y;
  noclipStep(pc, inp, 0.6, 1, 20);
  check('looking up climbs', Math.abs(p.y - y0 - Math.sin(0.6) * 20) < 1e-9 && Math.abs(pc.hspeed - Math.cos(0.6) * 20) < 1e-9);
  inp.mz = 0;
  inp.jump = true;
  const y1 = p.y;
  noclipStep(pc, inp, 0, 1, 20);
  check('jump rises straight up', Math.abs(p.y - y1 - 20) < 1e-9 && pc.hspeed === 0);
  inp.jump = false;
  inp.mx = 1;
  const x1 = p.x;
  noclipStep(pc, inp, 1.2, 1, 20);
  check('strafing stays level whatever the pitch', Math.abs(p.x - x1 - 20) < 1e-9 && pc.vel.y === 0);
  inp.mx = 0;
  noclipStep(pc, inp, 0, 1, 20);
  check('no input hangs in place', pc.vel.x === 0 && pc.vel.y === 0 && pc.vel.z === 0 && Number.isFinite(p.x + p.y + p.z) && !pc.onGround);
  inp.mx = 1;
  for (let i = 0; i < 60; i++) noclipStep(pc, inp, 0, 1, 60);
  check('flight stops at the edge of the heightfield', p.x === GAME.WORLD_HALF - 1);

  // fly into the ground, then switch off: the hero is put back on top of it, standing still
  dev.tp('spawn');
  dev.cheat('noclip', true);
  p.y = g.world.heightAt(p.x, p.z) - 6;
  pc.vel.x = 30;
  dev.cheat('noclip', false);
  check('leaving noclip underground puts the hero back on the surface', p.y >= g.world.heightAt(p.x, p.z) && pc.vel.x === 0 && pc.prevPos.y === p.y, `${(p.y - g.world.heightAt(p.x, p.z)).toFixed(2)} m above`);
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
