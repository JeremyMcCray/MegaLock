// Headless checks for the movement controller. Run with: npm test
// Each test drives PlayerController with scripted input on a small hand-built world
// (flat floor, a two-wall chimney at x=0..3.2, a 2 m ledge at x=-20..-14, a slope past x=40).

import { PlayerController } from '../src/player.js';
import { makeTestWorld } from '../src/world.js';
import { MOVE as M, GAME } from '../src/config.js';

const DT = GAME.TICK;
let failed = 0;
const results = [];

function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failed++;
}

function make(x = -8, z = 0, yaw = -Math.PI / 2) {
  // yaw -PI/2 faces +X
  const w = makeTestWorld();
  const pc = new PlayerController(w);
  pc.teleport(x, w.heightAt(x, z), z);
  pc.onGround = true;
  const inp = { mx: 0, mz: 0, yaw, jump: false, jumpPressed: false, crouch: false, crouchPressed: false, dashPressed: false, autoHop: false };
  return { w, pc, inp };
}

/** Run for `sec` seconds. `each(t, tick)` may edit the input before every tick. */
function run(pc, inp, sec, each) {
  const ticks = Math.round(sec / DT);
  for (let i = 0; i < ticks; i++) {
    if (each) each(i * DT, i);
    pc.step(DT, inp);
    inp.jumpPressed = false;
    inp.crouchPressed = false;
    inp.dashPressed = false;
    pc.events.length = 0;
  }
}

// 1. run speed -------------------------------------------------------------
{
  const { pc, inp } = make(-150, 60);
  inp.mz = 1;
  pc.hurtT = 0; // keeps sprint off for the first seconds
  run(pc, inp, 1.5);
  check('run reaches base speed', Math.abs(pc.hspeed - M.RUN_SPEED) < 0.15, `speed ${pc.hspeed.toFixed(2)} m/s`);
  inp.mz = 0;
  run(pc, inp, 0.6);
  check('friction stops the player', pc.hspeed < 0.2, `speed ${pc.hspeed.toFixed(2)} m/s`);
}

// 2. jump apex -------------------------------------------------------------
{
  const { pc, inp } = make(-150, 60);
  inp.jumpPressed = true;
  let apex = 0;
  run(pc, inp, 1.0, () => (apex = Math.max(apex, pc.pos.y)));
  const expect = (M.JUMP_SPEED * M.JUMP_SPEED) / (2 * M.GRAVITY);
  check('jump apex matches v^2/2g', Math.abs(apex - expect) < 0.08, `apex ${apex.toFixed(2)} m, expected ${expect.toFixed(2)} m`);
  check('lands again', pc.onGround, `y ${pc.pos.y.toFixed(2)}`);
}

// 3. ground dash distance ---------------------------------------------------
{
  const { pc, inp } = make(-150, 60);
  const x0 = pc.pos.x;
  inp.dashPressed = true;
  run(pc, inp, M.DASH_TIME);
  const d = pc.pos.x - x0;
  check('ground dash covers ~10 m', Math.abs(d - M.DASH_DIST) < 0.4, `${d.toFixed(2)} m`);
  check('ground dash costs 1 stamina', Math.abs(pc.stamina - (3 - 1 + M.DASH_TIME / M.STAMINA_REGEN)) < 0.05, `stamina ${pc.stamina.toFixed(2)}`);
}

// 4. air dash ----------------------------------------------------------------
{
  const { pc, inp } = make(-150, 60);
  inp.jumpPressed = true;
  run(pc, inp, 0.25);
  const x0 = pc.pos.x;
  inp.dashPressed = true;
  run(pc, inp, M.AIR_DASH_TIME);
  const d = pc.pos.x - x0;
  check('air dash covers ~8 m', Math.abs(d - M.AIR_DASH_DIST) < 0.4, `${d.toFixed(2)} m`);
  const st = pc.stamina;
  inp.dashPressed = true;
  run(pc, inp, 0.05);
  check('only one air dash per airtime', pc.dashT < 0 && pc.stamina >= st, `dashT ${pc.dashT}`);
}

// 5. dash jump window ----------------------------------------------------------
{
  const a = make(-150, 60);
  a.inp.dashPressed = true;
  run(a.pc, a.inp, 0.4);
  a.inp.jumpPressed = true;
  run(a.pc, a.inp, 0.05);
  check('dash jump inside the window sets ~813 hu/s', a.pc.hspeed >= M.DASH_JUMP_SPEED - 0.2 && !a.pc.onGround, `speed ${a.pc.hspeed.toFixed(2)} m/s`);
  check('dash jump costs 2 bars total', a.pc.stamina < 1.2, `stamina ${a.pc.stamina.toFixed(2)}`);

  const b = make(-150, 60);
  b.inp.dashPressed = true;
  run(b.pc, b.inp, 0.1);
  b.inp.jumpPressed = true;
  run(b.pc, b.inp, 0.05);
  run(b.pc, b.inp, 0.3);
  b.inp.jumpPressed = true;
  run(b.pc, b.inp, 0.05);
  check('early jump locks the dash jump out', b.pc.dashT >= 0 && b.pc.onGround, `dashT ${b.pc.dashT.toFixed(2)} onGround ${b.pc.onGround}`);
}

// 5b. a press just before the window is buffered -------------------------------------------
{
  const c = make(-150, 60);
  c.inp.dashPressed = true;
  run(c.pc, c.inp, 0.24);
  c.inp.jumpPressed = true;
  run(c.pc, c.inp, 0.12);
  check('slightly early jump is buffered into a dash jump', c.pc.hspeed >= M.DASH_JUMP_SPEED - 0.2 && !c.pc.onGround, `speed ${c.pc.hspeed.toFixed(2)} m/s`);
}

// 6. bunny hop keeps speed, walking does not -----------------------------------
{
  const hop = make(-150, 60);
  hop.inp.dashPressed = true;
  run(hop.pc, hop.inp, 0.4);
  hop.inp.jumpPressed = true;
  run(hop.pc, hop.inp, 0.02);
  hop.inp.autoHop = true;
  hop.inp.jump = true;
  run(hop.pc, hop.inp, 3.0);
  const walk = make(-150, 60);
  walk.inp.dashPressed = true;
  run(walk.pc, walk.inp, 0.4);
  walk.inp.jumpPressed = true;
  run(walk.pc, walk.inp, 0.02);
  run(walk.pc, walk.inp, 3.0);
  check('bhop chain holds dash-jump speed', hop.pc.hspeed > 15, `after 3 s of hops: ${hop.pc.hspeed.toFixed(2)} m/s`);
  check('landing without hopping bleeds speed', walk.pc.hspeed < 1, `after 3 s on the ground: ${walk.pc.hspeed.toFixed(2)} m/s`);
}

// 7. air strafing gains speed ----------------------------------------------------
{
  const strafe = (turn) => {
    const { pc, inp } = make(-150, 60);
    pc.vel.x = 9;
    pc.vel.y = 15; // long enough airtime that the whole test stays airborne
    pc.onGround = false;
    pc.jumped = true;
    inp.mx = 1; // hold D
    inp.mz = 0;
    const s0 = pc.hspeed;
    run(pc, inp, 1.2, () => {
      // turn the camera right (yaw decreases) in sync with D
      if (turn) inp.yaw -= turn * DT;
    });
    return { gain: pc.hspeed - s0, pc };
  };
  const still = strafe(0);
  const good = strafe(1.6);
  check('air strafe (D + turn right) gains speed', good.gain > 1.0, `+${good.gain.toFixed(2)} m/s in 1.2 s`);
  check('strafe key without turning gains almost nothing', still.gain < 0.3, `+${still.gain.toFixed(2)} m/s`);
  const hd = Math.atan2(good.pc.vel.z, good.pc.vel.x);
  check('air strafe also turns the velocity', Math.abs(hd) > 0.8, `heading changed ${(hd * 57.3).toFixed(0)} deg`);
}

// 8. wall jump -------------------------------------------------------------------
{
  const { pc, inp } = make(-4, 0);
  inp.mz = 1;
  run(pc, inp, 0.3);
  inp.jumpPressed = true;
  run(pc, inp, 0.02);
  run(pc, inp, 0.45); // fly into the wall at x = -0.5
  check('reaches the wall airborne', !pc.onGround && pc.pos.x > -1.0, `x ${pc.pos.x.toFixed(2)} onGround ${pc.onGround}`);
  const st = pc.stamina;
  inp.mz = -1; // input away from the wall
  inp.jumpPressed = true;
  run(pc, inp, 0.02);
  check('wall jump kicks away from the wall', pc.vel.x < -8 && pc.vel.y > 4, `vx ${pc.vel.x.toFixed(1)} vy ${pc.vel.y.toFixed(1)}`);
  check('first wall jump is free', pc.stamina >= st - 0.01, `stamina ${st.toFixed(2)} -> ${pc.stamina.toFixed(2)}`);
  check('air jump is still available after a wall jump', pc.airJumpsUsed === 0, `airJumpsUsed ${pc.airJumpsUsed}`);
}

// 8b. wall jumps keep forward momentum and reach their height -------------------------
{
  // In the air beside the open -X face of the wall at x = -0.5 (its normal points -X).
  // yaw 0 faces -Z, PI faces +Z, PI/2 faces away from the wall, -PI/2 faces into it.
  const beside = (yaw, mz, vz) => {
    const { pc, inp } = make(-0.5 - M.RADIUS - 0.01, 0, yaw);
    pc.teleport(pc.pos.x, 3, 0);
    pc.onGround = false;
    pc.airTime = 1; // long airborne: no coyote ground jump
    pc.jumped = true;
    pc.vel.z = vz;
    pc.recentSpeed = Math.abs(vz);
    inp.mz = mz;
    inp.jumpPressed = true;
    return { pc, inp };
  };
  const after = (yaw, mz) => {
    const { pc, inp } = beside(yaw, mz, -15); // travelling along the wall at 15 m/s
    run(pc, inp, DT);
    return { along: -pc.vel.z, off: -pc.vel.x };
  };
  for (const [what, yaw, mz] of [['a kick with no input', 0, 0], ['a kick steered forward', 0, 1], ['a kick straight away', Math.PI / 2, 1], ['a climb', -Math.PI / 2, 1]]) {
    const r = after(yaw, mz);
    check(`${what} keeps the speed along the wall`, r.along > 14.9 && r.off > 1, `along ${r.along.toFixed(2)} off ${r.off.toFixed(2)} m/s`);
  }
  const back = after(Math.PI, 1);
  check('a kick steered back brakes without reversing a fast run', back.along > 0 && back.along < 10, `along ${back.along.toFixed(2)} m/s`);

  // the jumps set vertical speed outright, so the apex above the jump point is v^2 / 2g
  for (const [what, yaw, vy] of [['climbing', -Math.PI / 2, M.WALL_UP_VY], ['kicking', Math.PI / 2, M.WALL_OUT_VY]]) {
    const { pc, inp } = beside(yaw, 1, 0);
    const y0 = pc.pos.y;
    let top = y0;
    run(pc, inp, 1.2, () => (top = Math.max(top, pc.pos.y)));
    const expect = (vy * vy) / (2 * M.GRAVITY);
    check(`${what} wall jump apex matches v^2/2g`, Math.abs(top - y0 - expect) < 0.08, `apex ${(top - y0).toFixed(2)} m, expected ${expect.toFixed(2)} m`);
  }
}

// 9. chimney climb between two walls -----------------------------------------------
{
  const { pc, inp } = make(1.85, 0);
  inp.mz = 1;
  inp.jumpPressed = true;
  let top = 0;
  let toRight = true;
  run(pc, inp, 3.0, () => {
    top = Math.max(top, pc.pos.y);
    if (!pc.onGround && pc.wallT < 0.02) {
      // touching a wall: turn to face the other one and kick off
      toRight = !toRight;
      inp.yaw = toRight ? -Math.PI / 2 : Math.PI / 2;
      inp.jumpPressed = true;
    }
  });
  check('zig-zag wall jumps climb a chimney', top > 5, `peak height ${top.toFixed(2)} m`);
  check('later wall jumps cost stamina', pc.stamina < 3, `stamina ${pc.stamina.toFixed(2)}`);
}

// 9b. a chimney zig-zag while travelling along it neither loses nor builds speed -----
{
  const { pc, inp } = make(1.85, 0, -Math.PI / 2);
  pc.teleport(1.85, 1, 25);
  pc.onGround = false;
  pc.airTime = 1;
  pc.jumped = true;
  pc.vel.x = 5; // drifting toward the right-hand wall ...
  pc.vel.z = -15; // ... while travelling along the chimney
  pc.recentSpeed = Math.hypot(5, 15);
  inp.mz = 1;
  let toRight = true;
  const speeds = [];
  run(pc, inp, 3.0, () => {
    if (!pc.onGround && pc.wallT < 0.02) {
      speeds.push(-pc.vel.z);
      toRight = !toRight;
      inp.yaw = toRight ? -Math.PI / 2 : Math.PI / 2;
      inp.jumpPressed = true;
    }
  });
  const lo = Math.min(...speeds);
  const hi = Math.max(...speeds);
  check('chimney zig-zag keeps its speed along the chimney', speeds.length >= 5 && lo > 13.5 && hi < 15.5, `${speeds.length} touches, along ${lo.toFixed(1)}-${hi.toFixed(1)} m/s`);
}

// 10. mantle + mantle glide ---------------------------------------------------------
{
  const a = make(-11.5, 0, Math.PI / 2); // facing -X toward the 2 m ledge at x = -14
  a.inp.mz = 1;
  run(a.pc, a.inp, 0.15);
  a.inp.jumpPressed = true;
  let mantled = false;
  run(a.pc, a.inp, 1.4, () => {
    if (a.pc.mantle) mantled = true;
    else if (mantled) a.inp.mz = 0; // climbed: stop walking so we stay on the ledge
  });
  check('mantle triggers on a 2 m ledge', mantled, '');
  check('mantle ends standing on top', a.pc.onGround && Math.abs(a.pc.pos.y - 2) < 0.05 && a.pc.pos.x < -14, `pos ${a.pc.pos.x.toFixed(2)}, ${a.pc.pos.y.toFixed(2)}`);

  const b = make(-11.5, 0, Math.PI / 2);
  b.inp.mz = 1;
  run(b.pc, b.inp, 0.15);
  b.inp.jumpPressed = true;
  let glide = 0;
  run(b.pc, b.inp, 1.4, () => {
    if (b.pc.mantle) b.inp.crouch = true;
    if (b.pc.sliding) glide = Math.max(glide, b.pc.hspeed);
  });
  check('mantle glide slides off the top fast', glide >= M.MANTLE_GLIDE_SPEED - 0.5, `glide speed ${glide.toFixed(2)} m/s`);
}

// 11. slide: flat decay vs downhill gain ---------------------------------------------
{
  const flat = make(-150, 60);
  flat.inp.dashPressed = true;
  flat.inp.crouch = true;
  run(flat.pc, flat.inp, M.DASH_TIME + 0.02);
  const s0 = flat.pc.hspeed;
  const sliding = flat.pc.sliding;
  run(flat.pc, flat.inp, 0.9);
  const sEarly = flat.pc.hspeed;
  run(flat.pc, flat.inp, 1.0);
  const sLate = flat.pc.hspeed;
  check('dash slide carries dash speed', sliding && s0 > 14, `slide starts at ${s0.toFixed(2)} m/s`);
  check('slide friction is low before the penalty', sEarly > s0 * 0.8, `${s0.toFixed(1)} -> ${sEarly.toFixed(1)} m/s after 0.9 s`);
  check('late friction bites after the penalty delay', sLate < sEarly * 0.4, `${sEarly.toFixed(1)} -> ${sLate.toFixed(2)} m/s after 1.9 s`);
  run(flat.pc, flat.inp, 1.0);
  check('late friction ends a flat slide', !flat.pc.sliding, `${flat.pc.hspeed.toFixed(2)} m/s after 2.9 s`);

  const hill = make(45, 60);
  hill.inp.crouch = true;
  hill.inp.crouchPressed = true;
  run(hill.pc, hill.inp, 3.0);
  check('sliding downhill from a standstill builds speed', hill.pc.hspeed > 12, `${hill.pc.hspeed.toFixed(2)} m/s after 3 s on an 18 degree slope`);
  hill.inp.jumpPressed = true;
  run(hill.pc, hill.inp, 0.05);
  check('slide hop keeps the speed', hill.pc.hspeed > 12 && !hill.pc.onGround, `${hill.pc.hspeed.toFixed(2)} m/s`);
}

// 11b. a hero who glides (Kai): a slide faster than his free-slide speed loses nothing -----------
{
  const slide = (speed, free) => {
    const s = make(-150, 60);
    s.pc.mods.freeSlide = free;
    s.pc.vel.x = speed; // the way he faces
    s.inp.crouch = true;
    s.inp.crouchPressed = true;
    run(s.pc, s.inp, 0.05);
    const start = s.pc.hspeed;
    run(s.pc, s.inp, 3);
    return { start, end: s.pc.hspeed, sliding: s.pc.sliding };
  };
  const fast = slide(19, 17.5);
  const slow = slide(16, 17.5);
  const plain = slide(19, 0);
  // what the soft speed cap alone takes over the same 3 s (it holds everyone back over 14 m/s)
  let capped = fast.start;
  for (let t = 0; t < 3 - 1e-9; t += DT) capped -= M.DRAG_K * (capped - M.DRAG_START) ** 2 * DT;
  check(
    'above his free-slide speed a slide on the flat loses nothing to friction, only to the soft speed cap',
    fast.sliding && fast.start > 18.5 && Math.abs(fast.end - capped) < 0.05,
    `${fast.start.toFixed(2)} -> ${fast.end.toFixed(2)} m/s after 3 s; the cap alone: ${capped.toFixed(2)}`,
  );
  check('below it, it slows as anyone’s does', slow.end < 8, `16 -> ${slow.end.toFixed(2)} m/s after 3 s`);
  check('and anyone else’s slide slows from any speed', plain.end < 12, `19 -> ${plain.end.toFixed(2)} m/s after 3 s`);

  // Kai's soft speed cap starts at 17.6 m/s, just over his free slide: on the flat a slide that
  // fast eases back toward 17.6 and never stops (380 m of flat ground along +z here)
  const kai = make(-150, -190);
  kai.pc.mods.freeSlide = 17.5;
  kai.pc.mods.dragStart = 17.6;
  kai.pc.vel.z = 19.5;
  kai.inp.crouch = true;
  kai.inp.crouchPressed = true;
  run(kai.pc, kai.inp, 0.05);
  const k0 = kai.pc.hspeed;
  let low = Infinity;
  run(kai.pc, kai.inp, 15, () => (low = Math.min(low, kai.pc.hspeed)));
  let eased = k0;
  for (let t = 0; t < 15 - 1e-9; t += DT) eased -= M.DRAG_K * Math.max(0, eased - 17.6) ** 2 * DT;
  check(
    'with his soft cap at 17.6 m/s, a slide that fast on the flat never drops under it',
    kai.pc.sliding && low > 17.6 && Math.abs(kai.pc.hspeed - eased) < 0.05,
    `${k0.toFixed(2)} -> ${kai.pc.hspeed.toFixed(2)} m/s after 15 s (${eased.toFixed(2)} expected), lowest ${low.toFixed(2)}`,
  );
}

// 11c. Kai on a hill: half the pull back up it, all of the pull down it ------------------------
// (the test world's slope falls 1 m in 3 along +x past x = 40, so -x is uphill)
{
  const hill = (x, vx, vz, uphill, secs) => {
    const s = make(x, 60);
    s.pc.mods.uphill = uphill;
    s.pc.vel.x = vx;
    s.pc.vel.z = vz;
    s.inp.crouch = true;
    s.inp.crouchPressed = true;
    run(s.pc, s.inp, 0.05);
    const start = s.pc.hspeed;
    const y0 = s.pc.pos.y;
    let top = y0;
    run(s.pc, s.inp, secs, () => (top = Math.max(top, s.pc.pos.y)));
    return { start, end: s.pc.hspeed, vx: s.pc.vel.x, vz: s.pc.vel.z, climb: top - y0 };
  };
  // the slope's own pull, horizontal: g · n.y · n.x for a 1-in-3 slope
  const pull = M.GRAVITY * 0.3;
  const flat = hill(-150, -16, 0, 1, 0.5);
  const up = hill(100, -16, 0, 1, 0.5);
  const kaiUp = hill(100, -16, 0, 0.5, 0.5);
  const lost = (r) => r.start - r.end - (flat.start - flat.end); // what the hill took, over the flat
  check(
    'up a hill a slide of Kai’s loses half what anyone’s does to it',
    Math.abs(lost(up) - pull * 0.5) < 0.2 && Math.abs(lost(kaiUp) - pull * 0.25) < 0.2,
    `hill took ${lost(up).toFixed(2)} m/s from anyone, ${lost(kaiUp).toFixed(2)} from Kai in 0.5 s (${(pull * 0.5).toFixed(2)} and ${(pull * 0.25).toFixed(2)} expected)`,
  );
  const down = hill(60, 16, 0, 1, 0.5);
  const kaiDown = hill(60, 16, 0, 0.5, 0.5);
  check('down it he gains every bit anyone does', kaiDown.end === down.end && down.end > down.start, `${down.start.toFixed(2)} -> ${down.end.toFixed(2)} and ${kaiDown.end.toFixed(2)} m/s`);
  const across = hill(100, 0, 16, 1, 0.5);
  const kaiAcross = hill(100, 0, 16, 0.5, 0.5);
  check('across it, it pulls him round downhill as it does anyone', kaiAcross.vx === across.vx && kaiAcross.vz === across.vz && across.vx > 2, `downhill ${across.vx.toFixed(2)} m/s`);
  const climb = hill(100, -12, 0, 1, 3);
  const kaiClimb = hill(100, -12, 0, 0.5, 3);
  check('so from the same speed he rides almost twice as high up it', kaiClimb.climb > climb.climb * 1.8, `${climb.climb.toFixed(2)} m against ${kaiClimb.climb.toFixed(2)} m`);
}

// 12. down dash + wall slide -----------------------------------------------------------
{
  const { pc, inp } = make(-150, 60);
  pc.vel.y = 14;
  pc.onGround = false;
  pc.jumped = true;
  run(pc, inp, 0.5);
  const st = pc.stamina;
  inp.crouchPressed = true;
  run(pc, inp, 0.05);
  inp.crouchPressed = true;
  run(pc, inp, 0.02);
  check('double-tap crouch down dashes', pc.vel.y < -25, `vy ${pc.vel.y.toFixed(1)}`);
  check('down dash costs half a bar', Math.abs(st - pc.stamina - 0.5) < 0.05, `stamina ${st.toFixed(2)} -> ${pc.stamina.toFixed(2)}`);

  const ws = make(-1.0, 0);
  ws.pc.pos.y = 9;
  ws.pc.onGround = false;
  ws.pc.jumped = true;
  ws.pc.airJumpsUsed = 1;
  ws.inp.mz = 1;
  let maxFall = 0;
  let slid = false;
  run(ws.pc, ws.inp, 1.0, () => {
    maxFall = Math.max(maxFall, -ws.pc.vel.y);
    if (ws.pc.wallSliding) slid = true;
  });
  check('wall slide caps fall speed', slid && maxFall <= M.WALL_SLIDE_FALL + 0.3, `max fall ${maxFall.toFixed(2)} m/s`);
}

// 13. air jump + stamina regen -----------------------------------------------------------
{
  const { pc, inp } = make(-150, 60);
  inp.jumpPressed = true;
  run(pc, inp, 0.3);
  inp.jumpPressed = true;
  run(pc, inp, 0.02);
  check('air jump costs 1 stamina and lifts', pc.vel.y > 7 && pc.stamina < 2.2, `vy ${pc.vel.y.toFixed(1)} stamina ${pc.stamina.toFixed(2)}`);
  inp.jumpPressed = true;
  run(pc, inp, 0.02);
  check('only one air jump per airtime', pc.airJumpsUsed === 1, `airJumpsUsed ${pc.airJumpsUsed}`);
  run(pc, inp, M.STAMINA_REGEN + 0.1);
  check('stamina refills at one bar per STAMINA_REGEN', pc.stamina > 2.95, `stamina ${pc.stamina.toFixed(2)}`);
}

// 13b. air jump keeps momentum -----------------------------------------------------------
{
  // flying at 18 m/s along +X, then air jump with a given input held
  const airJump = (mx, mz) => {
    const { pc, inp } = make(-150, 60);
    pc.pos.y += 6;
    pc.onGround = false;
    pc.jumped = true;
    pc.vel.x = 18;
    inp.mx = mx;
    inp.mz = mz;
    inp.jumpPressed = true;
    run(pc, inp, DT);
    return pc;
  };
  const fwd = airJump(0, 1);
  check('air jump holding forward keeps speed and heading', fwd.hspeed > 17.7 && fwd.vel.x > 17.7, `${fwd.hspeed.toFixed(2)} m/s, vx ${fwd.vel.x.toFixed(2)}`);
  const strafe = airJump(1, 0);
  const turn = (Math.atan2(Math.abs(strafe.vel.z), strafe.vel.x) * 180) / Math.PI;
  check('air jump holding a strafe key keeps speed', strafe.hspeed > 17.7 && strafe.airJumpsUsed === 1, `${strafe.hspeed.toFixed(2)} m/s`);
  check('air jump holding a strafe key only steers a little', turn > 5 && turn < 35, `heading changed ${turn.toFixed(0)} deg`);
  const back = airJump(0, -1);
  check('air jump holding back reverses at full speed', back.hspeed > 17.7 && back.vel.x < -17.7, `vx ${back.vel.x.toFixed(2)}`);
  const none = airJump(0, 0);
  check('air jump with no input keeps speed', none.hspeed > 17.7 && none.vel.x > 17.7, `${none.hspeed.toFixed(2)} m/s`);
}

// 14. jump pad ---------------------------------------------------------------------------
{
  const { w, pc, inp } = make(-150, 60);
  w.pads.push({ x: -146, z: 60, y: 0, r: 1.7 });
  inp.mz = 1;
  let apex = 0;
  run(pc, inp, 2.5, () => (apex = Math.max(apex, pc.pos.y)));
  check('jump pad launches', apex > 5, `apex ${apex.toFixed(2)} m`);
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
