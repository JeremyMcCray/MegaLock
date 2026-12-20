// Headless checks of Coil, the stilt acrobat, in the whole game. Her stilts (player.js: `stilts`)
// bounce her along the ground in low hops whatever the keys say, take away her slide, and plant
// when crouch is held, winding the springs for a launch. Her stomps (stomp.js) hurt what she comes
// down on and throw her back up off it, higher off a taller enemy, with all her speed along the
// ground and her air jump and air dash back, building a chain of damage stacks that the ground
// ends; a bloat goes off under her. Then her Trampoline (abilities.js), her Juggling Clubs
// (weapons.js), and a hero on no stilts for comparison. The game is the real thing (Game's own
// methods, the enemies, the movement controller) on stand-ins for the page, the renderer and the
// sound: see tools/lib/headless.mjs. The numbers come from config.js (STILTS, MOVE), so the checks
// follow the tuning. A bot never plays her like this, so every run here is scripted.
// Run with: npm test   (or on its own: node tests/stilts.test.mjs)

import { suite, makeGame } from '../tools/lib/headless.mjs';
import { World } from '../src/world.js';
import { STILTS as S, MOVE } from '../src/config.js';
import { makeWeapon, WEAPON_BY_ID } from '../src/weapons.js';

const { check, done } = suite();
const FRAME = 1 / 60;
const G = MOVE.GRAVITY;
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const f2 = (x) => x.toFixed(2);
/** How high a body thrown straight up at `vy` m/s rises. */
const rise = (vy) => (vy * vy) / (2 * G);

/**
 * A run as `hero` on a flat, empty field, with no horde, no weapon and no crits, so that each
 * number comes out the same every time. startRun makes a generated map, so the field is loaded
 * over it as the stage.
 */
async function play(hero = 'coil') {
  const w = new World(3, 0);
  w.spawn = { x: 0, y: 0, z: 0 };
  const g = await makeGame({ seed: 7, hero });
  g.startRun(hero);
  g.loadStage(0, w);
  g.cheats.noSpawn = true;
  g.run.weapons.length = 0;
  g.stats.crit = 0;
  return g;
}

function step(g, n) {
  for (let i = 0; i < n; i++) g.frameStep(FRAME);
}

/** Puts her at (x, y, z), at rest and off the ground (a teleport alone leaves her standing if she was). */
function lift(g, x, y, z) {
  g.pc.teleport(x, y, z);
  g.pc.onGround = false;
}

/**
 * Notes what her stilts do in game `g`: `hits`, each stomp (the enemy, the damage before crits,
 * how fast she was falling, the damage multiplier then, whether the enemy was thrown by the
 * trampoline, her stacks before it), and `ups`, the m/s up of every throw upward a stomp or the
 * trampoline gives her.
 */
function watch(g) {
  const hits = [];
  const ups = [];
  const hit = g.hitEnemy.bind(g);
  g.hitEnemy = (e, dmg, w, kx, kz, knock) => {
    if (w === g.stompStat) hits.push({ e, dmg, fall: -g.pc.vel.y, mul: g.damageMul(), tossed: e.tossed, stacks: g.stompStacks });
    return hit(e, dmg, w, kx, kz, knock);
  };
  const bounce = g.pc.bounce.bind(g.pc);
  g.pc.bounce = (vy) => {
    ups.push(vy);
    return bounce(vy);
  };
  return { hits, ups };
}

/** A stomp's damage with its fall speed and the damage multiplier taken out: what is left is the stomp's own size. */
const sizeOf = (h) => h.dmg / (h.mul * Math.min(S.FALL_MAX, Math.max(S.FALL_MIN, h.fall / S.FALL)));

/**
 * An enemy of `type` stood still at (0, -10) (`opts` go to spawn), and Coil let go from rest `h`
 * metres over its top, moving `hs` m/s along +x, from where that brings her down on it.
 */
function drop(g, type, h = 2, hs = 0, opts = {}) {
  const e = g.enemies.spawn(type, 0, -10, opts);
  e.speed = 0;
  step(g, 1); // into the enemies' spatial hash, which is where the stomp looks for it
  const t = Math.sqrt((2 * h) / G);
  lift(g, e.x - hs * t, e.y + e.h + h, e.z);
  g.pc.vel.x = hs;
  return e;
}

// ------------------------------------------------------------------ the stilts on the ground
{
  const g = await play();
  let peak = 0;
  let touches = 0;
  let down = 0;
  let longest = 0;
  let was = false;
  for (let i = 0; i < 240; i++) {
    g.frameStep(FRAME);
    const pc = g.pc;
    peak = Math.max(peak, pc.pos.y);
    if (pc.onGround) {
      down += FRAME;
      longest = Math.max(longest, down);
      if (!was) touches++;
    } else down = 0;
    was = pc.onGround;
  }
  check('with no keys held Coil keeps bouncing: four seconds on flat ground are hop after hop', touches >= 6, `${touches} touches of the ground`);
  check(`each touch lasts about the springs' contact (${S.CONTACT} s) before they throw her off again`, longest > 0 && longest <= S.CONTACT + 2 * FRAME, `longest on the ground ${f2(longest)} s`);
  check(
    'in low hops, about as high as STILTS.HOP throws her and well under an ordinary jump',
    near(peak, rise(S.HOP), 0.1) && peak < 0.5 * rise(MOVE.JUMP_SPEED),
    `peak ${f2(peak)} m, a hop ${f2(rise(S.HOP))} m, a jump ${f2(rise(MOVE.JUMP_SPEED))} m`,
  );
}

{
  // crouch held at speed: a slide for anyone else
  const g = await play();
  step(g, 30);
  const fast = MOVE.SLIDE_MIN_SPEED + 3;
  g.pc.vel.x = 0;
  g.pc.vel.z = -fast;
  g.input.keys.add('crouch');
  const seen = new Set();
  let stopped = -1;
  let planted = 0;
  let half = -1;
  for (let i = 0; i < 90; i++) {
    g.frameStep(FRAME);
    seen.add(g.pc.state);
    if (stopped < 0 && g.pc.hspeed < 0.05) stopped = (i + 1) * FRAME;
    if (g.pc.state === 'PLANT') planted += FRAME;
    if (half < 0 && planted >= S.WIND / 2) half = g.pc.wind;
  }
  check(`Coil cannot slide: crouch held at ${fast.toFixed(1)} m/s on the ground never makes a slide`, !seen.has('SLIDE') && !g.pc.sliding, [...seen].join(', '));
  check('it plants the stilts instead, and she stops short, within a second', g.pc.state === 'PLANT' && stopped >= 0 && stopped <= 1, `stopped after ${f2(stopped)} s`);
  check(`planted, the springs wind up over STILTS.WIND (${S.WIND} s): half way after half of it, all the way after it`, near(half, 0.5, 0.05) && g.pc.wind === 1, `${f2(half)} after ${S.WIND / 2} s, ${f2(g.pc.wind)} after ${f2(planted)} s`);

  // fully wound, a jump launches her
  const from = g.pc.pos.y;
  g.input.edges.add('jump');
  g.frameStep(FRAME);
  const slack = g.pc.wind;
  let peak = g.pc.pos.y;
  for (let i = 0; i < 120; i++) {
    g.frameStep(FRAME);
    peak = Math.max(peak, g.pc.pos.y);
  }
  check(
    `a jump out of fully wound springs launches her as high as a bounce pad throws anyone (${MOVE.PAD_VY} m/s)`,
    near(peak - from, rise(MOVE.PAD_VY), 0.08 * rise(MOVE.PAD_VY)),
    `${f2(peak - from)} m, a pad ${f2(rise(MOVE.PAD_VY))} m`,
  );
  check('and lets go of the springs', slack === 0, `wound ${f2(slack)} after it`);
}

{
  // planted, and a jump pressed before the springs have wound
  const g = await play();
  g.input.keys.add('crouch');
  for (let i = 0; i < 120 && g.pc.state !== 'PLANT'; i++) g.frameStep(FRAME);
  const wind = g.pc.wind;
  const from = g.pc.pos.y;
  g.input.edges.add('jump');
  let peak = from;
  for (let i = 0; i < 90; i++) {
    g.frameStep(FRAME);
    peak = Math.max(peak, g.pc.pos.y);
  }
  check(
    'with the springs not yet wound, the same jump is an ordinary one',
    wind < 0.05 && near(peak - from, rise(MOVE.JUMP_SPEED), 0.1 * rise(MOVE.JUMP_SPEED)),
    `wound ${f2(wind)}, ${f2(peak - from)} m, a jump ${f2(rise(MOVE.JUMP_SPEED))} m`,
  );
}

{
  // the ground is the slow part: let go at 20 m/s along it, no keys
  const g = await play();
  step(g, 20);
  g.pc.vel.x = 0;
  g.pc.vel.z = -20;
  const speeds = []; // her speed as each touch of the ground throws her off it
  let was = g.pc.onGround;
  for (let i = 0; i < 400 && speeds.length < 6; i++) {
    g.frameStep(FRAME);
    if (was && !g.pc.onGround) speeds.push(g.pc.hspeed);
    was = g.pc.onGround;
  }
  check('each touch of the ground costs her speed', speeds.length === 6 && speeds.every((s, i) => i === 0 || s < speeds[i - 1]), speeds.map(f2).join(' '));
  check(`let go at 20 m/s along the ground, she is down to run speed (${MOVE.RUN_SPEED} m/s) within four touches`, speeds.slice(0, 4).some((s) => s < MOVE.RUN_SPEED), speeds.map(f2).join(' '));
}

// ------------------------------------------------------------------ stomps
const on = {};
for (const type of ['grub', 'brute', 'skitter']) {
  const g = await play();
  g.cheats.god = true; // the blows she takes coming down are checked on their own, further on
  const seen = watch(g);
  const e = drop(g, type, 2, 4, { hpMul: 50 });
  g.pc.airJumpsUsed = 1; // as though both were spent on the way up
  g.pc.airDashesUsed = 1;
  let before = 0;
  let after = null;
  for (let i = 0; i < 60 && !after; i++) {
    before = g.pc.hspeed;
    g.frameStep(FRAME);
    if (seen.hits.length) after = { hs: g.pc.hspeed, jumps: g.pc.airJumpsUsed, dashes: g.pc.airDashesUsed, stacks: g.stompStacks, chain: g.stompChain };
  }
  on[type] = { g, e, seen, before, after: after || {} };
}
{
  const all = Object.values(on);
  check(
    'coming down on a grub, a brute and a skitter is a stomp: each is hurt, and the damage table puts it down to the stomps',
    all.every((r) => r.seen.hits.length === 1 && r.g.stompStat.dealt > 0 && near(r.e.maxHp - r.e.hp, r.g.stompStat.dealt, 1e-6)),
    all.map((r) => `${r.e.type.id} ${(r.e.maxHp - r.e.hp).toFixed(1)}`).join(', '),
  );
  const up = (t) => on[t].seen.ups[0] || 0;
  check(
    'she is thrown up off each, higher off a taller one: a brute is a tall springboard, a skitter barely lifts her',
    up('brute') > up('grub') && up('grub') > up('skitter') && up('brute') > MOVE.JUMP_SPEED && up('skitter') < MOVE.JUMP_SPEED,
    `brute ${f2(up('brute'))}, grub ${f2(up('grub'))}, skitter ${f2(up('skitter'))} m/s up; a jump ${MOVE.JUMP_SPEED}`,
  );
  check('and keeps all her speed along the ground', all.every((r) => near(r.after.hs, r.before, 0.02)), all.map((r) => `${f2(r.before)} -> ${f2(r.after.hs)}`).join(', '));
  check('and has her air jump and air dash back', all.every((r) => r.after.jumps === 0 && r.after.dashes === 0));
  check('each stomp starts a chain: one stomp, one stack', all.every((r) => r.after.stacks === 1 && r.after.chain === 1), all.map((r) => r.after.stacks).join(' '));
}

{
  // the faster she falls, the harder she stomps
  const hit = async (h) => {
    const g = await play();
    g.cheats.god = true;
    const seen = watch(g);
    drop(g, 'brute', h, 0, { hpMul: 50 });
    for (let i = 0; i < 90 && !seen.hits.length; i++) g.frameStep(FRAME);
    return seen.hits[0] || { dmg: 0, fall: 0 };
  };
  const low = await hit(1.5);
  const high = await hit(6);
  check(
    'a stomp hurts more the faster she was falling: from four times the height, about twice the fall and twice the damage',
    high.dmg > 1.5 * low.dmg && near(high.dmg / low.dmg, high.fall / low.fall, 0.05),
    `${low.dmg.toFixed(1)} at ${f2(low.fall)} m/s, ${high.dmg.toFixed(1)} at ${f2(high.fall)} m/s`,
  );
}

{
  // stomp after stomp on one brute, then off it onto the ground
  const g = await play();
  g.cheats.god = true;
  const seen = watch(g);
  drop(g, 'brute', 2, 0, { hpMul: 200 });
  const stacks = [];
  const gain = []; // what the stacks do to her damage: damageMul with them over damageMul without
  let n = 0;
  for (let i = 0; i < 60 * 24 && seen.hits.length < S.STACKS + 1; i++) {
    g.frameStep(FRAME);
    if (seen.hits.length > n) {
      n = seen.hits.length;
      const k = g.stompStacks;
      stacks.push(k);
      const withThem = g.damageMul();
      g.stompStacks = 0;
      gain.push(withThem / g.damageMul());
      g.stompStacks = k;
    }
  }
  const want = Array.from({ length: S.STACKS + 1 }, (_, i) => Math.min(S.STACKS, i + 1));
  check(`stomp after stomp on a brute builds the chain: a stack a stomp, up to ${S.STACKS}`, stacks.join() === want.join(), stacks.join(' '));
  const ups = seen.ups.slice(0, S.STACKS);
  check(
    `each bounce of the chain is a little higher than the one before (${S.CHAIN * 100}% of the first a stomp)`,
    ups.length === S.STACKS && ups.every((u, i) => i === 0 || near(u, ups[0] * (1 + S.CHAIN * i), 1e-6)),
    ups.map(f2).join(' '),
  );
  check(
    `each stack adds ${S.STACK_DMG * 100}% to the damage of everything she does`,
    gain.length === stacks.length && gain.every((m, i) => near(m, 1 + stacks[i] * S.STACK_DMG, 1e-9)),
    gain.map((m) => m.toFixed(2)).join(' '),
  );
  // off to one side, onto the ground
  g.pc.vel.x = 6;
  for (let i = 0; i < 300 && !g.pc.onGround; i++) g.frameStep(FRAME);
  check('the stilts touching the ground end the chain and its stacks', g.pc.onGround && g.stompStacks === 0 && g.stompChain === 0, `${g.stompStacks} stacks on the ground`);
}

{
  // a stomp is not a blow: the same chain on a brute, with her taking what lands
  const g = await play();
  g.stats.maxHp = g.hp = 1000;
  const e = drop(g, 'brute', 2, 0, { hpMul: 200 });
  const blows = [];
  const hurt = g.hurtPlayer.bind(g);
  g.hurtPlayer = (dmg, src) => {
    const hp = g.hp;
    const r = hurt(dmg, src);
    if (src === e && g.hp < hp) blows.push(f2(g.pc.pos.y - (e.y + e.h)));
    return r;
  };
  step(g, 60 * 8);
  check(
    'coming down on an enemy is a stomp, not a blow: eight seconds of stomps on a brute, and it never lands one on her',
    g.stompStat.dealt > 0 && blows.length === 0,
    `${blows.length} blows, her feet ${blows.join(', ')} m over its top each time`,
  );
}

{
  // the flyers are a ladder: one hunting her hovers under her feet, where anyone else has it at the chest
  const hover = async (hero) => {
    const g = await play(hero);
    g.stats.maxHp = g.hp = 1000;
    const e = g.enemies.spawn('wisp', 6, 0);
    let blows = 0;
    const hurt = g.hurtPlayer.bind(g);
    g.hurtPlayer = (dmg, src) => {
      const hp = g.hp;
      const r = hurt(dmg, src);
      if (src === e && g.hp < hp) blows++;
      return r;
    };
    for (let i = 0; i < 180; i++) {
      lift(g, 0, 6, 0); // held 6 m up, as though at the top of a bounce
      g.frameStep(FRAME);
    }
    return { e, feet: g.pc.pos.y, blows };
  };
  const coil = await hover('coil');
  const zip = await hover('zip');
  check(
    `a wisp hunting Coil hovers STILTS.UNDER (${S.UNDER} m) under her feet, a step to stomp up; one hunting Zip is at her chest`,
    near(coil.e.y + coil.e.h, coil.feet - S.UNDER, 0.05) && zip.e.y > zip.feet,
    `its top ${f2(coil.feet - coil.e.y - coil.e.h)} m under Coil's feet; its middle ${f2(zip.e.y - zip.feet)} m over Zip's`,
  );
  check('and that step does not hit her while it waits under her feet', coil.blows === 0, `${coil.blows} blows in three seconds (Zip took ${zip.blows} from hers)`);
}

{
  // a bloat goes off under her
  const g = await play();
  const seen = watch(g);
  const e = drop(g, 'bloat', 1.5, 3);
  const blast = e.dmg;
  // what the blows on her take off, counted as they land (what the bloat drops may heal her straight after)
  let lost = 0;
  const hurt = g.hurtPlayer.bind(g);
  g.hurtPlayer = (dmg, src) => {
    const hp = g.hp;
    const r = hurt(dmg, src);
    lost += hp - g.hp;
    return r;
  };
  let before = 0;
  for (let i = 0; i < 60 && e.alive; i++) {
    before = g.pc.hspeed;
    g.frameStep(FRAME);
  }
  check('stomping a bloat sets it off under her: it dies, and the damage table puts it down to the stomps', !e.alive && g.stompStat.kills === 1);
  check(`she takes her share of the blast (STILTS.BLOAT_HURT, ${S.BLOAT_HURT} of it)`, near(lost, blast * S.BLOAT_HURT, 0.01 * blast), `${lost.toFixed(1)} of ${blast.toFixed(1)}`);
  check(
    `and it throws her up at STILTS.BLOAT_VY (${S.BLOAT_VY} m/s), higher than any springboard, and on the way she was going`,
    near(seen.ups[0], S.BLOAT_VY * g.pc.mods.jump, 1e-6) && S.BLOAT_VY > S.BOUNCE + S.BOUNCE_PER_M * 2.8 && near(g.pc.hspeed - before, S.BLOAT_PUSH, 0.05),
    `${f2(seen.ups[0] || 0)} m/s up, ${f2(before)} -> ${f2(g.pc.hspeed)} m/s along`,
  );
}

// ------------------------------------------------------------------ Trampoline
{
  const g = await play();
  step(g, 10);
  g.input.edges.add('ability');
  step(g, 1);
  const pad = g.ability.pad;
  check('Trampoline puts a trampoline down under her', !!pad && Math.hypot(pad.x, pad.z) < 0.5 && g.ability.cd > 0);
  // she stands planted off to one side, and a grub walks across the trampoline on its way to her
  g.pc.teleport(pad.x + 10, 0, pad.z);
  g.input.keys.add('crouch');
  const e = g.enemies.spawn('grub', pad.x - 6, pad.z);
  let thrown = false;
  let top = 0;
  for (let i = 0; i < 150; i++) {
    g.frameStep(FRAME);
    top = Math.max(top, e.y - pad.y);
    if (e.tossed && e.vy > 0) thrown = true;
  }
  check('a grub that walks onto it is thrown into the air', thrown && top > 1, `up to ${f2(top)} m`);
}

{
  // a grub sat on the trampoline, thrown up each time it comes down, and Coil let fall onto it
  const g = await play();
  g.cheats.god = true;
  const seen = watch(g);
  step(g, 10);
  g.input.edges.add('ability');
  step(g, 1);
  const e = g.enemies.spawn('grub', 0, 0, { hpMul: 50 });
  e.speed = 0;
  lift(g, 0, 9, 0);
  let tossed = null;
  let stacks = 0;
  for (let i = 0; i < 60 * 6 && !tossed; i++) {
    const n = seen.hits.length;
    g.frameStep(FRAME);
    if (seen.hits.length > n && seen.hits[n].tossed) {
      tossed = seen.hits[n];
      stacks = g.stompStacks;
    }
  }
  // the same stomp on a grub nothing has thrown, from the stomps above
  const still = on.grub.seen.hits[0];
  check(
    'a stomp on an enemy the trampoline has thrown counts double: twice the damage',
    !!tossed && near(sizeOf(tossed) / sizeOf(still), 2, 1e-6),
    tossed ? `${tossed.dmg.toFixed(1)} at ${f2(tossed.fall)} m/s, against ${still.dmg.toFixed(1)} at ${f2(still.fall)} m/s on one standing` : 'no stomp on a thrown grub in six seconds',
  );
  check('and two stacks', !!tossed && stacks === Math.min(S.STACKS, tossed.stacks + 2), tossed ? `${tossed.stacks} -> ${stacks}` : '');
}

{
  // part way through a chain, she comes down on the trampoline itself
  const g = await play();
  const seen = watch(g);
  step(g, 10);
  g.input.edges.add('ability');
  step(g, 1);
  g.stompChain = 3; // as though three stomps into a chain
  g.stompStacks = 3;
  lift(g, 0, 2, 0);
  for (let i = 0; i < 60 && !seen.ups.length; i++) g.frameStep(FRAME);
  check(
    'landing on the trampoline throws her up, higher than a jump, and leaves her chain as it was',
    seen.ups.length === 1 && seen.ups[0] > MOVE.JUMP_SPEED && g.stompStacks === 3 && g.stompChain === 3,
    `${f2(seen.ups[0] || 0)} m/s up, ${g.stompStacks} stacks`,
  );
  lift(g, 12, 1, 0); // off it, over the ground
  for (let i = 0; i < 60 && !g.pc.onGround; i++) g.frameStep(FRAME);
  check('where the ground beside it ends the chain', g.pc.onGround && g.stompStacks === 0);
}

// ------------------------------------------------------------------ Juggling Clubs
{
  // one club thrown at a row of six grubs 3 m apart, stood still: it should come down on the
  // nearest and bounce on from head to head along the row
  const clubs = async (air) => {
    const g = await play();
    g.cheats.god = true;
    const w = makeWeapon(WEAPON_BY_ID.clubs);
    g.run.weapons.push(w);
    for (let i = 0; i < 6; i++) g.enemies.spawn('grub', 0, -6 - 3 * i, { hpMul: 50 }).speed = 0;
    const struck = [];
    const hit = g.hitEnemy.bind(g);
    g.hitEnemy = (e, dmg, wp, kx, kz, knock) => {
      if (wp === w) struck.push(e.id);
      return hit(e, dmg, wp, kx, kz, knock);
    };
    if (!air) g.input.keys.add('crouch'); // planted: on the ground the whole time
    for (let i = 0; i < 180; i++) {
      if (air) lift(g, 0, 4, 0); // held in the air the whole time
      g.frameStep(FRAME);
      if (w.t > 0.5) w.t = Infinity; // one throw only: once it has thrown, its clock is stopped
    }
    return { bounces: Math.round(w.s.bounces), struck };
  };
  const ground = await clubs(false);
  const air = await clubs(true);
  const b = ground.bounces;
  check(
    `Juggling Clubs: a club thrown from the ground strikes ${1 + b} times (it bounces ${b} times), and once more thrown from the air`,
    ground.struck.length === 1 + b && air.struck.length === 2 + b,
    `${ground.struck.length} strikes from the ground, ${air.struck.length} from the air`,
  );
  const ids = (r) => new Set(r.struck).size;
  check(
    'each strike is on a different enemy: it bounces from head to head',
    ids(ground) === ground.struck.length && ids(air) === air.struck.length,
    `from the ground ${ids(ground)} enemies struck in ${ground.struck.length} strikes, from the air ${ids(air)} in ${air.struck.length}`,
  );
}

// ------------------------------------------------------------------ a hero on no stilts
{
  const g = await play('zip');
  step(g, 15);
  g.pc.vel.z = -(MOVE.SLIDE_MIN_SPEED + 3);
  g.input.keys.add('crouch');
  step(g, 3);
  check('Zip, on no stilts, slides when crouch is held at speed', g.pc.state === 'SLIDE' && !g.pc.mods.stilts, g.pc.state);
}
{
  const g = await play('zip');
  g.cheats.god = true;
  const seen = watch(g);
  const e = drop(g, 'brute', 2, 0, { hpMul: 50 });
  let up = 0;
  for (let i = 0; i < 60; i++) {
    g.frameStep(FRAME);
    up = Math.max(up, g.pc.vel.y);
  }
  check('and coming down on a brute does nothing to it: no stomp and no bounce', seen.hits.length === 0 && g.stompStat.dealt === 0 && e.hp === e.maxHp && up < 0.01, `${f2(up)} m/s up`);
}

done();
