// Headless checks of Aaron Hunter: his anchor line (the rope in the movement controller, the steam
// that Dash vents on it, the anchor shot where the crosshair points and let go of with a second
// press, the steam tank), the ray the anchor is aimed with, and his Twin Blades. The game is the
// real thing (Game's own methods, the enemies, weapons, abilities, the movement controller) on
// stand-ins for the page, the renderer and the sound: see tools/lib/headless.mjs.
// Run with: npm test   (or on its own: node tests/anchor.test.mjs)

import { suite, makeGame, Bot } from '../tools/lib/headless.mjs';
import { World } from '../src/world.js';
import { RingWorld, HALO } from '../src/ring.js';
import { PlayerController } from '../src/player.js';
import { TETHER as T, MOVE } from '../src/config.js';
import { CHARACTER_BY_ID, computeStats } from '../src/data.js';
import { EVOLUTIONS } from '../src/weapons.js';

const { check, done } = suite();
const TICK = 1 / 120;
const near = (a, b, eps) => Math.abs(a - b) <= eps;

/** A flat field, and a tower `ahead` metres down -z from the middle: 8 m wide, 20 m tall. */
function field(ahead = 30) {
  const w = new World(3, 0);
  w.spawn = { x: 0, y: 0, z: 0 };
  w.tower = w.addBox(-4, 4, 0, 20, -ahead - 4, -ahead);
  return w;
}
const still = () => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, jumpPressed: false, crouch: false, crouchPressed: false, dash: false, dashPressed: false, autoHop: false });

// ------------------------------------------------------------------ the hero
{
  const a = CHARACTER_BY_ID.aaron;
  check('Aaron Hunter is open from the start, with Twin Blades in his hands and the Anchor Line', a && !a.unlock && a.weapon === 'blades' && a.ability === 'anchor' && (a.look.holds || []).includes('blades'));
  const st = computeStats({ character: a, level: 21, tomes: [], boons: {}, items: [] });
  check('he steers better in the air, and speed adds more to his damage as he levels', st.airAccel === 1.2 && near(st.momentum, 0.008, 1e-9), `airAccel ${st.airAccel}, momentum ${st.momentum}`);
  check('Twin Blades evolve into Whirlwind with the Tome of Wards', EVOLUTIONS.blades && EVOLUTIONS.blades.tome === 'ward' && EVOLUTIONS.blades.name === 'Whirlwind');
}

// ------------------------------------------------------------------ the ray the anchor is aimed with
{
  const w = field(30);
  const o = {};
  check('a ray along the ground meets the tower face on, its normal facing back', w.ray(0, 5, 0, 0, 0, -1, 60, o) && near(o.t, 30, 1e-6) && o.nz === 1 && o.box === w.tower, JSON.stringify(o));
  check('a ray down meets the ground under it', w.ray(10, 8, 10, 0, -1, 0, 60, o) && near(o.y, 0, 0.01) && o.box === null && o.ny > 0.99);
  check('a ray onto the roof meets the top', w.ray(0, 30, -32, 0, -1, 0, 60, o) && near(o.y, 20, 1e-6) && o.ny === 1 && o.box === w.tower);
  check('a ray into the sky meets nothing', !w.ray(0, 2, 0, 0, 1, 0, 60, o));
  check('nor one that runs out of reach first', !w.ray(0, 5, 0, 0, 0, -1, 25, o));
  const r = new RingWorld(4, 0).generate();
  // past the edge of play the rim is drawn as a ledge at the foot of the wall, lower than it collides
  const x = HALO.L * 5 + 7;
  const ledge = r.shownHeightAt(x, HALO.WALL - 1);
  check('round the ring, a ray over the rim meets the wall above the ledge at its foot', r.ray(x, ledge + 4, 0, 0, 0, 1, 90, o) && near(o.z, HALO.WALL, 1e-6) && o.nz === -1, JSON.stringify(o));
  check('and a ray down past the edge meets the ledge as drawn, not the rim it collides with', r.ray(x, 90, HALO.WALL - 1, 0, -1, 0, 90, o) && near(o.y, ledge, 0.05) && ledge < r.heightAt(x, HALO.WALL - 1) - 5, `${o.y} ${ledge}`);
  check('and a ray down meets the ground on any lap', r.ray(HALO.L * 3 + 50, 60, 5, 0, -1, 0, 90, o) && near(o.y, r.heightAt(HALO.L * 3 + 50, 5), 0.01));
}

// ------------------------------------------------------------------ the rope, in the movement controller
{
  const w = field(30);
  const pc = new PlayerController(w);
  pc.teleport(0, 0, 0);
  pc.onGround = true;
  const tank = { steam: T.STEAM };
  // the tower top edge, 30 m ahead and 20 m up
  pc.hook(0, 20, -30, tank);
  check('a line bitten in high up yanks the hero off the ground, toward it', !pc.onGround && pc.vel.y > 0 && pc.vel.z < 0 && pc.state === 'SWING');
  let worst = 0;
  for (let i = 0; i < 120 * 6; i++) {
    pc.step(TICK, still());
    worst = Math.max(worst, pc.tether.d - pc.tether.len);
  }
  check('it winds in to its shortest and holds him there', near(pc.tether.len, T.MIN, 1e-9) && near(pc.tether.d, T.MIN, 0.15), `length ${pc.tether.len}, distance ${pc.tether.d.toFixed(2)}`);
  check('and is never stretched far past its length', worst < T.REEL * T.SNAP + 0.3, `${worst.toFixed(2)} m`);
  check('stamina is untouched', pc.stamina === pc.mods.staminaMax);

  // swinging: hung below the anchor on a line wound all the way in, with speed across it, he keeps
  // to its length and swings
  const s = new PlayerController(new World(3, 0));
  s.teleport(0, 0, 0);
  s.hook(0, 12 + T.AT, 0, { steam: 0 });
  s.onGround = false;
  s.pos.y = 12 - T.MIN; // straight down
  s.tether.len = T.MIN;
  s.vel.x = s.vel.y = s.vel.z = 0;
  s.vel.x = 5;
  let far = 0;
  let maxY = -1;
  for (let i = 0; i < 120 * 2; i++) {
    s.step(TICK, still());
    far = Math.max(far, Math.abs(s.tether.d - s.tether.len));
    maxY = Math.max(maxY, s.pos.y);
  }
  // 5 m/s at the bottom swings him up about v²/2g = 0.6 m
  const rise = maxY - (12 - T.MIN);
  check('a hero swinging on the line keeps to its length and rises at the ends of the swing', far < 0.1 && rise > 0.5 && rise < 0.7, `off by ${far.toFixed(2)} m, up ${rise.toFixed(2)} m`);
  check('the swing dies away a little at a time', (() => { for (let i = 0; i < 120 * 20; i++) s.step(TICK, still()); return Math.hypot(s.vel.x, s.vel.y, s.vel.z) < 4.5; })(), `${Math.hypot(s.vel.x, s.vel.y, s.vel.z).toFixed(2)} m/s after 20 s`);

  // the line takes in its own slack: 5 m from the anchor on a line 8 m long, it is 5 m long at
  // once (less what it winds in that tick), not 8 m less a tick's winding
  const h = new PlayerController(new World(3, 0));
  h.teleport(0, 0, 0);
  h.hook(0, 12 + T.AT, 0, { steam: 0 });
  h.onGround = false;
  h.pos.y = h.prevPos.y = 7; // 5 m under the anchor
  h.tether.len = 8;
  h.vel.x = h.vel.y = h.vel.z = 0;
  h.step(TICK, still());
  check('the line takes in its own slack: it is never longer than he is from the anchor', near(h.tether.len, 5 - T.REEL * TICK, 0.01), `${h.tether.len.toFixed(2)} m`);
  h.events.length = 0;
  h.airTime = 1; // in the air a while (just placed, coyote time would make it a ground jump)
  h.step(TICK, { ...still(), jump: true, jumpPressed: true });
  check('on the line Jump still jumps (his air jump)', h.airJumpsUsed === 1 && h.events.some((e) => e.type === 'airjump'));

  // winding in a fast swing speeds it up, but only so far
  const q = new PlayerController(new World(3, 0));
  q.teleport(0, 20, 0);
  q.hook(0, 20 + T.AT, -12, { steam: 0 });
  q.onGround = false;
  q.vel.x = 22;
  q.vel.y = q.vel.z = 0;
  let top = 0;
  for (let i = 0; i < 120 * 3; i++) {
    q.step(TICK, still());
    top = Math.max(top, Math.hypot(q.vel.x, q.vel.y, q.vel.z));
  }
  check('a swing wound in short is never faster than the line allows', top <= T.MAX_SPEED + 1e-6 && top > 24, `${top.toFixed(1)} m/s`);

  // a rope only pulls: running at the anchor is not slowed
  const r = new PlayerController(new World(3, 0));
  r.teleport(0, 0, 0);
  r.onGround = true;
  r.hook(0, T.AT, -20, { steam: 0 });
  r.vel.z = -14;
  r.step(TICK, still());
  check('a slack line does not hold the hero back', r.vel.z < -13);
}

// ------------------------------------------------------------------ steam, vented with Dash on the line
{
  const pc = new PlayerController(new World(3, 0));
  pc.teleport(0, 10, 0);
  pc.onGround = false;
  const tank = { steam: T.STEAM };
  pc.hook(0, 10 + T.AT, -30, tank);
  pc.vel.x = pc.vel.y = pc.vel.z = 0;
  pc.events.length = 0;
  const inp = still();
  inp.mx = 1; // steer right, which for yaw 0 is +x
  inp.dash = inp.dashPressed = true;
  pc.step(TICK, inp);
  check('Dash on the line vents a burst of steam instead of dashing', pc.dashT < 0 && pc.stamina === pc.mods.staminaMax && near(tank.steam, T.STEAM - T.BURST_COST, 1e-9) && pc.events.some((e) => e.type === 'vent'), `steam ${tank.steam}`);
  check('the burst drives him the way he steers', pc.vel.x > T.BURST * 0.9, `vx ${pc.vel.x.toFixed(2)}`);
  inp.dashPressed = false;
  const before = tank.steam;
  for (let i = 0; i < 60; i++) pc.step(TICK, inp); // half a second, Dash held
  check('held, it becomes a jet that burns steam by the second', pc.venting && tank.steam < before - T.JET_COST * (0.5 - T.JET_DELAY) * 0.9 && pc.vel.x > T.BURST + 3, `steam ${tank.steam.toFixed(1)}, vx ${pc.vel.x.toFixed(1)}`);
  inp.dash = false;
  pc.step(TICK, inp);
  check('and stops when let go', !pc.venting);
  tank.steam = 3;
  pc.events.length = 0;
  const v0 = pc.vel.x;
  inp.dash = inp.dashPressed = true;
  pc.step(TICK, inp);
  check('with the tank nearly empty a press is refused', pc.events.some((e) => e.type === 'denied') && tank.steam === 3 && Math.abs(pc.vel.x - v0) < 1);
  const kept = { ...pc.vel };
  check('letting go keeps the speed', pc.unhook() && !pc.tether && pc.vel.x === kept.x && pc.state !== 'SWING');
  inp.dashPressed = true;
  pc.step(TICK, inp);
  check('off the line, Dash is a dash again', pc.dashT >= 0 && pc.stamina < pc.mods.staminaMax);
  pc.hook(0, 20, 0, tank);
  pc.teleport(5, 5, 5);
  check('a teleport takes the line off', pc.tether === null);
}

// ------------------------------------------------------------------ the ability in a run
{
  const g = await makeGame({ seed: 7 });
  g.startRun('aaron');
  const w = field(30);
  g.loadStage(0, w);
  g.cheats.noSpawn = true;
  g.cheats.god = true;
  const ab = g.ability;
  const step = (n) => {
    for (let i = 0; i < n; i++) g.frameStep(1 / 60);
  };
  step(5);
  check('the HUD has a steam bar, full', ab.def.gauge(g, ab).k === 1 && !ab.def.gauge(g, ab).live);
  // aim at the tower face, 10 m up it
  g.cam.yaw = 0;
  g.cam.pitch = Math.atan2(10 - (MOVE.EYE + 0.35), 30);
  g.input.edges.add('ability');
  step(1);
  check('a press fires the anchor, paying for it with steam', ab.line && !ab.line.bit && near(ab.tank.steam, T.STEAM - T.SHOT, 0.5) && near(ab.cd, ab.def.cd, 0.05), `steam ${ab.tank.steam}`);
  step(16);
  const l = ab.line;
  check('it bites into the tower where the crosshair was', g.pc.tether && l.bit && near(l.z, -30 + 0.05, 0.01) && near(l.y, 10, 0.6) && near(l.x, 0.55, 0.3), l && `${l.x.toFixed(2)} ${l.y.toFixed(2)} ${l.z.toFixed(2)}`);
  step(60);
  check('the line winds him in toward it, off the ground', !g.pc.onGround && g.pc.pos.z < -8 && g.pc.state === 'SWING', `z ${g.pc.pos.z.toFixed(1)}`);
  const steamOn = ab.tank.steam;
  step(60);
  check('on the line the steam does not refill', ab.tank.steam <= steamOn + 1e-9);
  check('and the bar glows', ab.def.gauge(g, ab).live);
  // a second press lets go, though the cooldown is long over or not
  ab.cd = 1;
  g.input.edges.add('ability');
  step(1);
  check('a second press lets go of the line, cooldown or not', !g.pc.tether && ab.line && ab.line.back && near(ab.cd, 1, 0.05));
  step(60);
  check('and the anchor is wound back into the gear', ab.line === null && ab.t <= 0);
  const s0 = ab.tank.steam;
  step(60);
  check('off the line the steam refills', near(ab.tank.steam, Math.min(T.STEAM, s0 + T.REFILL), 0.3), `${s0.toFixed(1)} -> ${ab.tank.steam.toFixed(1)}`);

  // into the sky: nothing to bite
  ab.cd = 0;
  g.pc.teleport(0, 0, 0);
  g.cam.pitch = 1.1;
  g.input.edges.add('ability');
  step(40);
  check('shot into the open sky it bites nothing and comes back', !g.pc.tether && (ab.line === null || ab.line.back));
  step(60);

  // out of steam
  ab.cd = 0;
  ab.tank.steam = T.SHOT - 1;
  g.cam.pitch = 0.2;
  g.input.edges.add('ability');
  step(1);
  check('with too little steam a press does nothing', !ab.line && ab.cd <= 0 && ab.def.gauge(g, ab).low);
  ab.def.onKill(g, ab, { boss: false, elite: true });
  check('kills put steam back', near(ab.tank.steam, T.SHOT - 1 + 4 * T.KILL, 0.2));

  // the anchor spears what it passes, and flying fast past enemies on the line cuts them
  ab.tank.steam = T.STEAM;
  ab.cd = 0;
  g.pc.teleport(0, 0, 0);
  g.cheats.freeze = true;
  const e = g.enemies.spawn('brute', 0, -15);
  const hp = e.hp;
  g.cam.pitch = Math.atan2(2.2 - (MOVE.EYE + 0.35), 30);
  g.input.edges.add('ability');
  step(20);
  check('the anchor spears an enemy on its way out', e.hp < hp && ab.stat.dealt > 0, `${hp} -> ${e.hp}`);
  const cut0 = ab.stat.dealt;
  step(90);
  check('and flying past enemies on the line cuts them', ab.stat.dealt > cut0, `${cut0.toFixed(0)} -> ${ab.stat.dealt.toFixed(0)}`);
  g.cheats.freeze = false;

  // a new stage, and going down, take the line off
  g.input.edges.add('ability');
  step(1);
  ab.cd = 0;
  g.pc.teleport(0, 0, 0);
  g.cam.pitch = Math.atan2(10 - (MOVE.EYE + 0.35), 30);
  g.input.edges.add('ability');
  step(30);
  check('(on the line again)', !!g.pc.tether);
  g.loadStage(0, field(30));
  step(2);
  check('a new stage starts with no line out', !g.pc.tether && !ab.line);
  ab.cd = 0;
  g.input.edges.add('ability');
  step(30);
  // (co-op: down until the partner comes)
  Object.defineProperty(g, 'downed', { value: true, configurable: true });
  step(2);
  check('going down lets go of the line', !g.pc.tether && (!ab.line || ab.line.back));
  delete g.downed;
}

// ------------------------------------------------------------------ Twin Blades hit harder at speed
{
  const g = await makeGame({ seed: 7 });
  g.startRun('aaron');
  g.loadStage(0, field(60));
  g.cheats.noSpawn = true;
  g.cheats.god = true;
  g.cheats.freeze = true;
  const w = g.run.weapons[0];
  w.t = 1e9; // it does not cut on its own
  g.stats.crit = 0; // and no cut is a critical hit, which would double it
  const cut = (speed) => {
    g.enemies.clear();
    const e = g.enemies.spawn('brute', 0, -2);
    g.frameStep(1 / 60); // the enemies are found through a grid made each frame
    e.hp = e.maxHp = 1e6;
    g.pc.vel.x = 0;
    g.pc.vel.y = 0;
    g.pc.vel.z = -speed;
    const before = e.hp;
    w.def.cut(w, g, 0);
    return before - e.hp;
  };
  const slow = cut(0);
  const fast = cut(20);
  check('a cut at 20 m/s hits twice as hard as one standing still', slow > 0 && near(fast / slow, 2, 0.15), `${slow.toFixed(1)} and ${fast.toFixed(1)}`);
}

// ------------------------------------------------------------------ the bot plays him
{
  const g = await makeGame({ seed: 11 });
  g.startRun('aaron');
  const r = new Bot(g, { immortal: true }).play(60).report();
  check('a minute of play throws nothing and draws nothing broken', !r.errors.length && !r.drawFaults.length, JSON.stringify(r.errors[0] || r.drawFaults[0] || ''));
  const blades = r.damage.find((d) => d.id === 'blades');
  check('his blades and his line both do damage', blades && blades.dealt > 0 && r.damage.find((d) => d.id === 'ability').dealt > 0, JSON.stringify(r.damage));
}

done();
