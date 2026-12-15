// Fuzz the movement controller on real generated maps: random inputs for many simulated minutes,
// asserting the invariants that matter (no NaN, never under the terrain, never inside a box,
// never outside the map, speed stays sane). Run with: node tests/fuzz.test.mjs [seeds] [seconds]

import { PlayerController } from '../src/player.js';
import { World } from '../src/world.js';
import { MOVE as M, GAME } from '../src/config.js';
import { mulberry32 } from '../src/util.js';

const SEEDS = +(process.argv[2] || 12);
const SECS = +(process.argv[3] || 240);
const DT = GAME.TICK;
let bad = 0;
const stats = { ticks: 0, maxSpeed: 0, events: {}, states: {} };

for (let seed = 1; seed <= SEEDS; seed++) {
  const w = new World(seed * 977, seed % 3).generate();
  const pc = new PlayerController(w);
  pc.mods.airJumps = 2;
  pc.mods.airDashes = 2;
  pc.mods.staminaMax = 5;
  pc.mods.staminaRegen = 3;
  pc.teleport(w.spawn.x, w.spawn.y + 0.1, w.spawn.z);
  const rnd = mulberry32(seed);
  const inp = { mx: 0, mz: 1, yaw: 0, jump: false, jumpPressed: false, crouch: false, crouchPressed: false, dashPressed: false, autoHop: true };
  let turn = 0;
  const ground = seed % 2 === 1;
  const ticks = Math.round(SECS / DT);
  let fail = null;
  for (let i = 0; i < ticks && !fail; i++) {
    if (i % 24 === 0) {
      // new random intent a few times a second
      inp.mz = rnd() < 0.8 ? 1 : rnd() < 0.5 ? 0 : -1;
      inp.mx = rnd() < 0.5 ? 0 : rnd() < 0.5 ? 1 : -1;
      // odd seeds stay mostly on the ground (run, dash, slide); even seeds live in the air
      inp.jump = rnd() < (ground ? 0.08 : 0.6);
      inp.crouch = rnd() < (ground ? 0.5 : 0.3);
      turn = (rnd() - 0.5) * 6;
    }
    inp.jumpPressed = rnd() < (ground ? 0.006 : 0.03);
    inp.crouchPressed = rnd() < 0.03;
    inp.dashPressed = rnd() < (ground ? 0.012 : 0.02);
    inp.yaw += turn * DT;
    pc.step(DT, inp);
    for (const e of pc.events) stats.events[e.type] = (stats.events[e.type] || 0) + 1;
    pc.events.length = 0;
    stats.ticks++;
    stats.states[pc.state] = (stats.states[pc.state] || 0) + 1;
    const p = pc.pos;
    const v = pc.vel;
    const hs = pc.hspeed;
    if (hs > stats.maxSpeed) stats.maxSpeed = hs;
    const t = (i * DT).toFixed(2);
    if (![p.x, p.y, p.z, v.x, v.y, v.z, pc.stamina].every(Number.isFinite)) fail = `NaN at t=${t}`;
    else if (p.y < w.heightAt(p.x, p.z) - 0.02 && !pc.mantle) fail = `under terrain by ${(w.heightAt(p.x, p.z) - p.y).toFixed(3)} at t=${t} state=${pc.state}`;
    else if (Math.hypot(p.x, p.z) > GAME.PLAY_RADIUS + 0.01) fail = `outside map at t=${t}`;
    else if (hs > 70 || Math.abs(v.y) > 90) fail = `runaway speed ${hs.toFixed(1)} / vy ${v.y.toFixed(1)} at t=${t}`;
    else if (!pc.mantle && !w.isClear(p.x, p.y, p.z, M.RADIUS - 0.03, pc.height - 0.1)) fail = `inside a box at t=${t} state=${pc.state} pos=${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;
    else if (pc.stamina < -1e-6 || pc.stamina > pc.mods.staminaMax + 1e-6) fail = `stamina out of range ${pc.stamina}`;
  }
  if (fail) {
    bad++;
    console.log(`FAIL seed ${seed} (${w.theme.id}): ${fail}`);
  }
}
console.log(`${SEEDS - bad}/${SEEDS} maps clean over ${(stats.ticks * DT / 60).toFixed(0)} simulated minutes, top speed ${stats.maxSpeed.toFixed(1)} m/s`);
console.log('events', JSON.stringify(stats.events));
const tot = stats.ticks;
console.log('time in state', Object.entries(stats.states).map(([k, n]) => `${k} ${(100 * n / tot).toFixed(1)}%`).join(', '));
process.exit(bad ? 1 : 0);
