// Headless checks of Hush, the ventriloquist, and her dummy Natter (natter.js) in the whole game.
// Dash throws him instead of dashing her, for a bar of stamina; Dash again swaps them, free, and
// she arrives still going exactly as she was. While he is out he heckles: what is close to him
// hunts him and hits him instead of her (enemies.js), and he breaks when his health runs out. Then
// Punchline (abilities.js), Wisecrack from his mouth (weapons.js), and a hero with no dummy for
// comparison. The game is the real thing (Game's own methods, the enemies, the movement
// controller) on stand-ins for the page, the renderer and the sound: see tools/lib/headless.mjs.
// The numbers come from config.js (NATTER, MOVE), so the checks follow the tuning. A bot never
// throws him with any purpose, so every run here is scripted.
// Run with: npm test   (or on its own: node tests/natter.test.mjs)

import { suite, makeGame } from '../tools/lib/headless.mjs';
import { World } from '../src/world.js';
import { NATTER as N, MOVE } from '../src/config.js';
import { makeWeapon, WEAPON_BY_ID } from '../src/weapons.js';

const { check, done } = suite();
const FRAME = 1 / 60;
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const f2 = (x) => x.toFixed(2);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** A flat, empty field; `wall` adds a wall 8 m wide and 10 m tall across -z, its face `wall` metres from the middle. */
function field(wall = 0) {
  const w = new World(3, 0);
  w.spawn = { x: 0, y: 0, z: 0 };
  if (wall) w.wall = w.addBox(-4, 4, 0, 10, -wall - 1, -wall);
  return w;
}

/**
 * A run as `hero` on `world`, with no horde, no weapon, no crits and no dodging, so that each
 * number comes out the same every time, stood on the ground facing -z. startRun makes a generated
 * map, so the field is loaded over it as the stage.
 */
async function play(hero = 'hush', world = field()) {
  const g = await makeGame({ seed: 7, hero });
  g.startRun(hero);
  g.loadStage(0, world);
  g.cheats.noSpawn = true;
  g.run.weapons.length = 0;
  g.stats.crit = 0;
  g.stats.evasion = 0;
  step(g, 15); // down onto the ground from the spawn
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

/** Presses Dash for one frame. */
function dash(g) {
  g.input.edges.add('dash');
  g.frameStep(FRAME);
}

/** Throws Natter and waits for him to come down (two seconds at most). Returns whether he did. */
function throwHim(g) {
  dash(g);
  for (let i = 0; i < 120 && g.natter.state === 'fly'; i++) g.frameStep(FRAME);
  return g.natter.state === 'set';
}

/** Natter's middle, as a point. */
const at = (n) => ({ x: n.x, y: n.y, z: n.z });

// ------------------------------------------------------------------ the throw
{
  const g = await play();
  const from = { ...g.pc.pos };
  const stamina = g.pc.stamina;
  dash(g);
  const n = g.natter;
  check('Dash throws Natter off her arm', n.state === 'fly', n.state);
  check(`for a bar of stamina, as a dash costs (${MOVE.DASH_COST})`, near(stamina - g.pc.stamina, MOVE.DASH_COST, 0.02), `${f2(stamina)} -> ${f2(g.pc.stamina)}`);
  const seen = new Set([g.pc.state]);
  let peak = n.y;
  for (let i = 0; i < 120 && n.state === 'fly'; i++) {
    g.frameStep(FRAME);
    seen.add(g.pc.state);
    peak = Math.max(peak, n.y);
  }
  check('and never dashes her: she stays where she stood', !seen.has('DASH') && !seen.has('AIR DASH') && flat(g.pc.pos, from) < 0.05, `${[...seen].join(', ')}; moved ${f2(flat(g.pc.pos, from))} m`);
  const d = flat(n, from);
  check('he sits down where he comes down, ahead of her the way she faces', n.state === 'set' && n.z < from.z - 5 && near(n.x, from.x, 0.05) && near(n.y, N.SEAT, 0.05), `${n.state} at ${f2(n.x)}, ${f2(n.y)}, ${f2(n.z)}`);
  check('thrown from standing on flat ground, he comes down about 12 m away', d >= 10.5 && d <= 13.5, `${f2(d)} m`);

  // and from a jump
  const h = await play();
  h.input.edges.add('jump');
  step(h, 6); // on the way up
  const base = h.pc.pos.y;
  dash(h);
  let high = h.natter.y;
  for (let i = 0; i < 120 && h.natter.state === 'fly'; i++) {
    h.frameStep(FRAME);
    high = Math.max(high, h.natter.y);
  }
  check('thrown from a jump he goes higher', high - base > peak - from.y + 0.5, `${f2(high - base)} m over her feet, against ${f2(peak - from.y)} m from the ground`);

  // where the camera looks, not where the keys go: her speed is added on top (the running throws
  // below), so it is his speed less hers that has to point the camera's way
  const s = await play();
  s.input.keys.add('right'); // strafing across the way the camera faces
  s.input.keys.add('back');
  step(s, 10);
  const sMove = { x: s.pc.vel.x, z: s.pc.vel.z };
  dash(s);
  const rel = { x: s.natter.vx - sMove.x * N.CARRY, z: s.natter.vz - sMove.z * N.CARRY };
  check(
    'strafing and backing off, he is still thrown where the camera looks, her drift on top',
    sMove.x > 2 && sMove.z > 2 && rel.z < -10 && Math.abs(rel.x) < 0.05,
    `she was going ${f2(sMove.x)}, ${f2(sMove.z)} m/s; he left at ${f2(s.natter.vx)}, ${f2(s.natter.vz)}, which is ${f2(rel.x)}, ${f2(rel.z)} on top of hers`,
  );

  // and up or down with it
  const lob = async (pitch) => {
    const q = await play();
    q.cam.pitch = pitch;
    const qFrom = { ...q.pc.pos };
    let top = q.pc.pos.y;
    dash(q);
    for (let i = 0; i < 180 && q.natter.state === 'fly'; i++) {
      q.frameStep(FRAME);
      top = Math.max(top, q.natter.y);
    }
    return { d: flat(q.natter, qFrom), top: top - qFrom.y };
  };
  const down = await lob(-0.7);
  const up = await lob(0.15);
  check('looking up lobs him higher and further; looking down drops him short', up.top > peak - from.y + 1 && up.d > d + 1 && down.d < d - 4, `down ${f2(down.d)} m, level ${f2(d)} m, up ${f2(up.d)} m (${f2(up.top)} m high)`);
}

// ------------------------------------------------------------------ the swap
{
  const g = await play();
  throwHim(g);
  const n = g.natter;
  const was = at(n);
  const stamina = g.pc.stamina;
  dash(g);
  check(
    'Dash again swaps them: she is where he sat, and he is back on her arm',
    n.state === 'arm' && flat(g.pc.pos, was) < 0.05 && near(g.pc.pos.y, was.y - N.SEAT, 0.05),
    `${n.state}; she is ${f2(flat(g.pc.pos, was))} m from where he sat`,
  );
  check('and the swap is free', g.pc.stamina >= stamina, `${f2(stamina)} -> ${f2(g.pc.stamina)}`);
}

{
  // swapped in mid fall, to him in mid flight
  const g = await play();
  lift(g, 0, 10, 0);
  g.pc.vel.x = 3;
  g.pc.vel.y = -5;
  dash(g);
  step(g, 10);
  const v = { ...g.pc.vel };
  const was = at(g.natter);
  dash(g);
  check(
    'swapped while falling, she keeps falling, exactly as fast as she was',
    g.natter.state === 'arm' && flat(g.pc.pos, was) < 0.5 && near(g.pc.vel.x, v.x, 1e-9) && near(g.pc.vel.y, v.y - MOVE.GRAVITY * FRAME, 0.01) && g.pc.state === 'AIR',
    `velocity ${f2(v.x)}, ${f2(v.y)} -> ${f2(g.pc.vel.x)}, ${f2(g.pc.vel.y)}`,
  );
}

{
  // swapped out of a slide
  const g = await play();
  g.cam.yaw = -Math.PI / 2; // he is thrown along +x, where the camera looks
  throwHim(g);
  g.cam.yaw = 0;
  g.pc.vel.z = -(MOVE.SLIDE_MIN_SPEED + 5);
  g.input.keys.add('crouch');
  step(g, 3);
  const v = { ...g.pc.vel };
  const sliding = g.pc.state;
  const was = at(g.natter);
  dash(g);
  check(
    'swapped out of a slide, she arrives sliding, going as she was',
    sliding === 'SLIDE' && g.pc.state === 'SLIDE' && flat(g.pc.pos, was) < 0.5 && near(g.pc.vel.z, v.z, 0.02 * Math.abs(v.z)) && near(g.pc.vel.x, v.x, 0.02),
    `${sliding} -> ${g.pc.state}, ${f2(v.z)} -> ${f2(g.pc.vel.z)} m/s`,
  );
}

{
  // too far apart
  const g = await play();
  throwHim(g);
  g.pc.teleport(g.natter.x, 0, g.natter.z + N.RANGE + 5); // a little over NATTER.RANGE from where he sits
  step(g, 1);
  const from = { ...g.pc.pos };
  const apart = Math.hypot(g.natter.x - from.x, g.natter.y - from.y, g.natter.z - from.z);
  dash(g);
  check(`further apart than NATTER.RANGE (${N.RANGE} m), the swap is refused`, apart > N.RANGE && g.natter.state === 'set' && flat(g.pc.pos, from) < 0.05, `${f2(apart)} m apart, he is ${g.natter.state}`);
}

{
  // thrown at a wall
  const g = await play('hush', field(8));
  throwHim(g);
  const n = g.natter;
  const stuck = n.state === 'set' && !!n.wall && n.wall.box === g.world.wall && n.wall.nz > 0.99 && n.y > 1;
  check('thrown at a wall he sticks to it, facing out, off the ground', stuck, `${n.state}, ${f2(n.y)} m up, wall ${JSON.stringify(n.wall && { nx: n.wall.nx, nz: n.wall.nz })}`);
  const stamina = g.pc.stamina;
  dash(g);
  const up = g.pc.pos.y;
  const events = [];
  const moved = g.moveEvent.bind(g);
  g.moveEvent = (e) => {
    events.push(e.type);
    return moved(e);
  };
  g.input.edges.add('jump');
  g.frameStep(FRAME);
  check(
    'swapped to him there, she is up on the wall, with a fresh wall jump: free, and not her air jump',
    up > 0.5 && events.includes('walljump') && g.pc.airJumpsUsed === 0 && g.pc.stamina >= stamina - 0.001,
    `${f2(up)} m up; ${events.join(', ')}`,
  );
}

{
  // throw, swap, throw, swap, running. Thrown from standing he flies `reach` in `flight` seconds;
  // running, he takes her speed with him (NATTER.CARRY), so over the same flight he goes her speed
  // times `flight` further.
  const one = await play();
  const start = { ...one.pc.pos };
  dash(one);
  let frames = 1; // he flies in the frame he is thrown, too
  for (; frames < 120 && one.natter.state === 'fly'; frames++) one.frameStep(FRAME);
  const reach = flat(one.natter, start);
  const flight = frames * FRAME;

  const g = await play();
  g.input.keys.add('forward');
  step(g, 30); // up to running speed
  const from = { ...g.pc.pos };
  const kept = [];
  const throws = [];
  for (let k = 0; k < 2; k++) {
    const at0 = { ...g.pc.pos };
    const speed = g.pc.hspeed;
    throwHim(g);
    throws.push([flat(g.natter, at0), reach + speed * N.CARRY * flight]);
    const before = g.pc.hspeed;
    dash(g);
    kept.push([before, g.pc.hspeed]);
  }
  const d = flat(g.pc.pos, from);
  check(
    'running, he goes further: as far as from standing, plus her speed over his flight',
    throws.every(([got, want]) => near(got, want, 0.6) && got > reach + 3),
    `${throws.map(([got, want]) => `${f2(got)} m (${f2(want)} wanted)`).join(', ')}; ${f2(reach)} m from standing, in ${f2(flight)} s`,
  );
  check(
    'throw, swap, throw, swap carries her as far as the two throws together',
    near(d, throws[0][0] + throws[1][0], 0.5),
    `${f2(d)} m; the throws went ${throws.map(([got]) => f2(got)).join(' and ')} m`,
  );
  check('and she keeps her running speed through each swap', kept.every(([a, b]) => a > MOVE.RUN_SPEED * 0.9 && near(a, b, 0.1)), kept.map(([a, b]) => `${f2(a)} -> ${f2(b)}`).join(', '));
}

{
  // the air after a throw: from it until she next stands on the ground, the soft speed cap's drag
  // bites only NATTER.AIR_DRAG as hard. High up, going 25 m/s with no keys held, nothing but that
  // drag slows her along the ground, so what she loses over a tenth of a second is all drag.
  const loss = (g) => {
    const from = g.pc.hspeed;
    step(g, 6);
    return from - g.pc.hspeed;
  };
  const fling = (g) => {
    lift(g, g.pc.pos.x, 60, g.pc.pos.z);
    g.pc.vel.z = -25;
  };
  const plain = await play();
  fling(plain);
  plain.frameStep(FRAME);
  const full = loss(plain);

  const g = await play();
  fling(g);
  dash(g); // thrown in mid air
  const light = loss(g);
  const pct = Math.round((1 - N.AIR_DRAG) * 100);
  check(
    `after throwing Natter, the air holds her back ${pct}% less (NATTER.AIR_DRAG ${N.AIR_DRAG})`,
    g.natter.state === 'fly' && full > 0.1 && near(light / full, N.AIR_DRAG, 0.01),
    `lost ${f2(light)} m/s against ${f2(full)} m/s unthrown: ${f2(light / full)} of it`,
  );
  dash(g); // swapped to him while he is still flying
  check('swapped to him in mid air, she still feels less of it', g.natter.state === 'arm' && !g.pc.onGround && g.pc.airDrag === N.AIR_DRAG, `${g.natter.state}, air drag ${g.pc.airDrag}`);
  for (let i = 0; i < 600 && !g.pc.onGround; i++) g.frameStep(FRAME);
  const landed = g.pc.onGround && g.pc.airDrag === 1;
  fling(g);
  g.frameStep(FRAME);
  const again = loss(g);
  check(
    'once she is down on the ground the next time she is in the air feels all of it',
    landed && near(again / full, 1, 0.01),
    `${landed ? 'landed, air drag back to 1' : 'never landed, or air drag still lowered'}; lost ${f2(again)} m/s against ${f2(full)} m/s`,
  );

  const s = await play();
  dash(s); // thrown standing on the ground
  check('thrown standing on the ground, it is over as soon as it starts', s.natter.state === 'fly' && s.pc.onGround && s.pc.airDrag === 1, `on the ground ${s.pc.onGround}, air drag ${s.pc.airDrag}`);
}

// ------------------------------------------------------------------ the heckle
{
  const g = await play();
  throwHim(g);
  const n = g.natter;
  const her = g.pc.pos;
  const by = g.enemies.spawn('grub', n.x + 6, n.z); // within NATTER.HECKLE of him
  const off = g.enemies.spawn('grub', her.x, her.z + 9); // close to her, far from him
  const ds = (e) => [Math.hypot(e.x - n.x, e.z - n.z), Math.hypot(e.x - her.x, e.z - her.z)];
  const [byHim0, byHer0] = ds(by);
  const [offHim0, offHer0] = ds(off);
  step(g, 60);
  const [byHim1, byHer1] = ds(by);
  const [offHim1, offHer1] = ds(off);
  check(
    `with Natter out, a grub within NATTER.HECKLE (${N.HECKLE} m) of him walks to him, not her`,
    byHim0 < N.HECKLE && byHer0 > N.HECKLE && byHim1 < byHim0 - 2 && byHer1 > byHer0 - 2,
    `to him ${f2(byHim0)} -> ${f2(byHim1)} m, to her ${f2(byHer0)} -> ${f2(byHer1)} m`,
  );
  check(
    'and one far from him still comes for her',
    offHim0 > N.HECKLE && offHer1 < offHer0 - 2,
    `to her ${f2(offHer0)} -> ${f2(offHer1)} m, to him ${f2(offHim0)} -> ${f2(offHim1)} m`,
  );
  off.alive = false;
  const hp = g.hp;
  const his = n.hp;
  step(g, 180);
  check('its blows land on Natter, not on her', n.hp < his && g.hp === hp, `his health ${f2(his)} -> ${f2(n.hp)}, hers ${f2(hp)} -> ${f2(g.hp)}`);

  // broken
  n.hp = 0.5;
  for (let i = 0; i < 120 && n.state !== 'broken'; i++) g.frameStep(FRAME);
  check('when his health runs out he breaks', n.state === 'broken');
  step(g, 1);
  const stamina = g.pc.stamina;
  const from = { ...g.pc.pos };
  dash(g);
  check('and while he is broken Dash does nothing: no throw, no dash, no stamina spent', n.state === 'broken' && g.pc.stamina >= stamina && flat(g.pc.pos, from) < 0.05 && g.pc.state !== 'DASH');
  const gap = Math.hypot(by.x - her.x, by.z - her.z);
  step(g, 30);
  check('and the grub that hunted him comes for her instead', g.decoy === null && Math.hypot(by.x - her.x, by.z - her.z) < gap - 1, `${f2(gap)} -> ${f2(Math.hypot(by.x - her.x, by.z - her.z))} m`);
  by.alive = false;
  // he broke 32 frames ago (a frame of waiting, the press of Dash and the 30 since): he stays in
  // pieces until NATTER.BREAK seconds after it, and is mended a moment later
  step(g, Math.round((N.BREAK - 32 * FRAME - 0.25) * 60));
  const still = n.state;
  step(g, Math.round(0.5 * 60));
  check(`NATTER.BREAK (${N.BREAK} s) later he is back on her arm, whole`, still === 'broken' && n.state === 'arm' && n.hp === n.max, `${still} -> ${n.state}, ${f2(n.hp)} of ${f2(n.max)}`);
}

{
  // left behind
  const g = await play();
  throwHim(g);
  g.pc.teleport(g.natter.x, 0, g.natter.z + N.RANGE + 5); // a little over NATTER.RANGE from him
  step(g, Math.round((N.LOST - 0.25) * 60));
  const still = g.natter.state;
  step(g, Math.round(0.4 * 60));
  check(`left further than NATTER.RANGE away for NATTER.LOST (${N.LOST} s), he comes back to her arm on his own`, still === 'set' && g.natter.state === 'arm', `${still} -> ${g.natter.state}`);
}

{
  // a new stage
  const g = await play();
  throwHim(g);
  g.natter.hp = 1;
  g.loadStage(0, field());
  step(g, 1);
  check('a new stage puts him back on her arm, whole', g.natter.state === 'arm' && g.natter.hp === g.natter.max);
}

// ------------------------------------------------------------------ Punchline
{
  const g = await play();
  throwHim(g);
  const n = g.natter;
  const by = [g.enemies.spawn('grub', n.x + 4, n.z, { hpMul: 50 }), g.enemies.spawn('brute', n.x - 5, n.z + 3, { hpMul: 5 })];
  const off = g.enemies.spawn('grub', 0, 9, { hpMul: 50 });
  step(g, 20);
  const hp = by.map((e) => e.hp);
  const offHp = off.hp;
  g.input.edges.add('ability');
  g.frameStep(FRAME);
  check(
    'Punchline with Natter out stuns everything within NATTER.HECKLE of him and hurts it',
    by.every((e, i) => e.stunT > 0 && e.hp < hp[i]),
    by.map((e, i) => `${e.type.id}: ${f2(e.stunT)} s, ${(hp[i] - e.hp).toFixed(1)} damage`).join('; '),
  );
  check('and nothing further off', off.stunT === 0 && off.hp === offHp);
  check('then he is back on her arm', n.state === 'arm', n.state);
  const was = by.map((e) => ({ x: e.x, z: e.z }));
  step(g, 30);
  check('the stunned stand where they are', by.every((e, i) => flat(e, was[i]) < 0.01), by.map((e, i) => f2(flat(e, was[i]))).join(', '));
  // she walks right up to the grub while it is still laughing
  off.alive = false;
  const grub = by[0];
  by[1].alive = false;
  g.pc.teleport(grub.x + 0.8, 0, grub.z);
  const hpBefore = g.hp;
  for (let i = 0; i < 120 && grub.stunT > 0.05; i++) g.frameStep(FRAME);
  const during = hpBefore - g.hp;
  for (let i = 0; i < 90; i++) {
    g.pc.teleport(grub.x + 0.8, 0, grub.z);
    g.frameStep(FRAME);
  }
  const after = hpBefore - g.hp - during;
  check('and do not hit her, even beside them, until the laughter is over', during === 0 && after > 0, `${f2(during)} hurt while it laughed, ${f2(after)} after`);
}

{
  const g = await play();
  throwHim(g);
  g.natter.hp = 0.5;
  g.enemies.spawn('grub', g.natter.x + 1, g.natter.z);
  for (let i = 0; i < 180 && g.natter.state !== 'broken'; i++) g.frameStep(FRAME);
  const cd = g.ability.cd;
  const refused = g.ability.def.use(g, g.ability) === false;
  g.input.edges.add('ability');
  g.frameStep(FRAME);
  check('with Natter broken there is no Punchline: the ability refuses, and its cooldown does not start', g.natter.state === 'broken' && refused && cd <= 0 && g.ability.cd <= 0, `cooldown ${f2(g.ability.cd)}`);
}

// ------------------------------------------------------------------ Wisecrack
{
  const g = await play();
  const w = makeWeapon(WEAPON_BY_ID.wisecrack);
  g.run.weapons.push(w);
  throwHim(g);
  const n = g.natter;
  const e = g.enemies.spawn('grub', n.x + 4, n.z, { hpMul: 50 });
  const from = [];
  const spawn = g.proj.spawn.bind(g.proj);
  g.proj.spawn = (o) => {
    if (o.kind === 'bubble') from.push(Math.hypot(o.x - n.x, o.z - n.z) < 0.5 ? 'him' : 'her');
    return spawn(o);
  };
  step(g, 120);
  check('while Natter is out he flings Wisecrack too, from where he is, at what hunts him', from.includes('him') && e.hp < e.maxHp, `bubbles from ${from.join(', ')}`);
}

// ------------------------------------------------------------------ a hero with no dummy
{
  const g = await play('zip');
  const from = { ...g.pc.pos };
  const stamina = g.pc.stamina;
  dash(g);
  const state = g.pc.state;
  step(g, 30);
  check('Zip, with no dummy, dashes when Dash is pressed', state === 'DASH' && near(stamina - g.pc.stamina, MOVE.DASH_COST, 0.15) && flat(g.pc.pos, from) > 5 && !g.natter, `${state}, ${f2(flat(g.pc.pos, from))} m`);
}

done();
