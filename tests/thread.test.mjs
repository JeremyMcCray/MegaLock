// Headless checks of Bobbin, the rag doll, in the whole game. Her thread (thread.js) is paid out
// behind her and comes undone at its old end; crossing it pulls the loop tight on what is inside
// and nothing else. Then Drawstring (abilities.js), which reels her in to the thread's far end;
// Needle & Thread and its seams (weapons.js, seam.js); Dressmaker's Pins; and the Tome of Throngs
// (data.js: CROWD). The numbers come from config.js (THREAD), so the checks follow the tuning. A
// bot never runs rings, so every run here is scripted.
// Run with: npm test   (or on its own: node tests/thread.test.mjs)

import { suite, makeGame } from '../tools/lib/headless.mjs';
import { World } from '../src/world.js';
import { THREAD as T } from '../src/config.js';
import { TOME_BY_ID, CROWD } from '../src/data.js';
import { makeWeapon, evolveWeapon, WEAPON_BY_ID } from '../src/weapons.js';
import { threadOf, threadOut, threadMax, loopDamage, areaOf, inside } from '../src/thread.js';

const { check, done } = suite();
const FRAME = 1 / 60;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

/** A run as `hero` on a flat, empty field, with no horde, no weapon and no crits. */
async function play(hero = 'bobbin') {
  const w = new World(3, 0);
  w.spawn = { x: 0, y: 0, z: 0 };
  const g = await makeGame({ seed: 7, hero });
  g.startRun(hero);
  g.loadStage(0, w);
  g.cheats.noSpawn = true;
  g.cheats.god = true;
  g.run.weapons.length = 0;
  g.stats.crit = 0;
  g.hits = [];
  const hit = g.hitEnemy.bind(g);
  g.hitEnemy = (e, dmg, w2, ...rest) => {
    g.hits.push({ e, dmg, w: w2, knock: rest[2] });
    return hit(e, dmg, w2, ...rest);
  };
  return g;
}
const step = (g, n) => {
  for (let i = 0; i < n; i++) g.frameStep(FRAME);
};
/** An enemy at (x, z) that stands still and takes a great deal of killing. */
const foe = (g, x, z, hp = 1e6) => {
  const e = g.enemies.spawn('grub', x, z);
  e.speed = 0;
  e.hp = e.maxHp = hp;
  return e;
};
/** Moves her along `pts` ([x, z] each) in short strides, a frame each. */
function walk(g, pts) {
  for (const [x, z] of pts) {
    const p = g.pc.pos;
    const n = Math.max(1, Math.ceil(Math.hypot(x - p.x, z - p.z) / 0.3));
    const x0 = p.x;
    const z0 = p.z;
    for (let i = 1; i <= n; i++) {
      p.x = x0 + ((x - x0) * i) / n;
      p.z = z0 + ((z - z0) * i) / n;
      p.y = g.world.surfaceAt(p.x, p.z, p.y + 1);
      g.pc.vel.x = g.pc.vel.z = 0;
      g.frameStep(FRAME);
    }
  }
}
const from = (g, h) => g.hits.filter((x) => x.w === h);

// ---------------------------------------------------------------- geometry
{
  const sq = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }];
  check('a loop knows its ground and what is in it', areaOf(sq) === 16 && inside(sq, 2, 2) && !inside(sq, 5, 2) && !inside(sq, 2, -1));
}

// ---------------------------------------------------------------- the thread
{
  const g = await play();
  const c = g.run.character;
  check('Bobbin is open from the start, with Needle & Thread and Drawstring', !c.unlock && c.weapon === 'needle' && c.ability === 'drawstring' && c.look.holds.includes('needle'));
  step(g, 2);
  walk(g, [[0, -10]]);
  check('her thread is paid out behind her as she goes', Math.abs(threadOut(g) - 10) < 1.5, `${threadOut(g).toFixed(1)} m`);
  walk(g, [[0, -60]]);
  check('it is only so long: the old end comes undone', threadOut(g) <= threadMax(g) + 1e-6 && threadOut(g) > threadMax(g) - 1.5, `${threadOut(g).toFixed(1)} of ${threadMax(g)} m`);
  step(g, Math.ceil((T.LIFE + 0.5) / FRAME));
  check('and standing still, all of it does in time', threadOut(g) === 0, `${threadOut(g).toFixed(1)} m`);
  walk(g, [[0, -72]]);
  g.pc.teleport(30, g.world.heightAt(30, 30), 30);
  step(g, 2);
  check('a teleport cuts it', threadOut(g) === 0);

  const z = await play('zip');
  walk(z, [[0, -10], [10, -10], [10, -3], [-3, -3]]);
  check('nobody else has a thread', !z.thread || threadOut(z) === 0);
}

// ---------------------------------------------------------------- a loop
{
  const g = await play();
  step(g, 2);
  g.cheats.stamina = false;
  const inA = foe(g, 5, -5);
  const inB = foe(g, 3, -7);
  const out = foe(g, 14, -5);
  g.pc.stamina = 1;
  walk(g, [[0, -9], [9, -9], [9, -2]]);
  check('three sides of a square are no loop yet', !g.hits.length);
  const lifted = g.pc.stamina;
  walk(g, [[-2, -2]]);
  const hits = from(g, g.loopStat);
  check('crossing her own line closes it on both enemies inside, once each, and not on the one outside', hits.length === 2 && hits.some((h) => h.e === inA) && hits.some((h) => h.e === inB) && !g.hits.some((h) => h.e === out), `${hits.length} hits`);
  const two = g.stats.thread * (1 + g.level * T.LEVEL) * (1 + T.CROWD);
  check('each is hurt by the loop, a little more for there being two', hits.every((h) => h.dmg >= two - 1e-6 && h.dmg < two * 1.1), `${hits.map((h) => h.dmg.toFixed(2))}, ${two.toFixed(2)} plain`);
  check('what it catches is bound', inA.slowT > 0 && near(inA.slowMul, T.BIND_SLOW) && !(out.slowT > 0));
  check('it gives back part of a stamina bar', g.pc.stamina > lifted + T.STAMINA - 0.01 || g.pc.stamina === g.pc.mods.staminaMax, `${lifted.toFixed(2)} to ${g.pc.stamina.toFixed(2)}`);
  check('and the thread is spent', threadOut(g) < 5, `${threadOut(g).toFixed(1)} m out`);
  const mid = { x: 4.5, z: -5.5 };
  const was = Math.hypot(3 - mid.x, -7 - mid.z);
  step(g, 40);
  check('the ones caught are dragged toward the middle', Math.hypot(inB.x - mid.x, inB.z - mid.z) < was, `${was.toFixed(2)} to ${Math.hypot(inB.x - mid.x, inB.z - mid.z).toFixed(2)} m`);
  check('more enemies make a harder loop, up to a limit', loopDamage(g, 10) > loopDamage(g, 2) && near(loopDamage(g, 500), loopDamage(g, T.CROWD_MAX + 1)));
  check('nothing it drew was broken', !g.batch.faults.length, g.batch.faults.join('; '));

  const b = await play();
  step(b, 2);
  foe(b, 0.5, -6);
  walk(b, [[0, -14], [0.4, -14], [0.4, 0]]);
  check('running back along her own line is no loop', !b.hits.length, `${b.hits.length} hits`);

  const n = await play();
  step(n, 2);
  const e = foe(n, 5, -5);
  walk(n, [[0, -9], [9, -9], [9, -2], [0.1, -2]]);
  check('coming close enough to touch the line closes it too', n.hits.some((h) => h.e === e));

  // killing what is in a loop, on a real pile
  const k = await play();
  step(k, 2);
  for (let i = 0; i < 12; i++) foe(k, 3 + (i % 4), -4 - Math.floor(i / 4), 5);
  walk(k, [[0, -9], [9, -9], [9, -2], [-2, -2]]);
  check('a loop can kill everything in it, and the kills are its own', k.loopStat.kills === 12 && k.kills === 12, `${k.loopStat.kills} kills`);
}

// ---------------------------------------------------------------- Drawstring
{
  const g = await play();
  step(g, 2);
  g.input.edges.add('ability');
  step(g, 1);
  check('Drawstring needs thread out: without it nothing is spent', g.ability.cd <= 0 && !g.ability.reel && g.ability.def.gauge(g).low);
  const e = foe(g, 5, -7);
  const wide = foe(g, 2, -12);
  walk(g, [[0, -10], [10, -10]]);
  const far = { ...threadOf(g).pts[0] };
  g.input.edges.add('ability');
  step(g, 1);
  check('with enough it reels her in, and nothing can touch her', !!g.ability.reel && g.invulnT > 0 && threadOf(g).held && g.ability.cd > 0);
  let n = 0;
  while (g.ability.reel && n++ < 200) step(g, 1);
  const p = g.pc.pos;
  check('to the far end of her thread', Math.hypot(p.x - far.x, p.z - far.z) < 1.6 && n < 60, `${Math.hypot(p.x - far.x, p.z - far.z).toFixed(2)} m off in ${n} frames`);
  const mine = from(g, g.ability.stat);
  check('closing the shape on what is in it, harder than a loop, as the ability’s own damage', mine.length === 1 && mine[0].e === e && mine[0].dmg >= loopDamage(g, 1) * T.REEL_MUL - 1e-6 && !g.hits.some((h) => h.e === wide), `${mine.length} hits`);
  check('and she leaves it running', g.pc.hspeed > T.REEL_EXIT * 0.8, `${g.pc.hspeed.toFixed(1)} m/s`);
  check('the thread is cut, and pays out again', threadOut(g) < 2 && !threadOf(g).held);

  // a wall in the way
  const w = await play();
  step(w, 2);
  walk(w, [[0, -10], [12, -10], [12, -4]]);
  const ray = w.pc.moveAndCollide.bind(w.pc);
  w.pc.moveAndCollide = (dt) => {
    ray(dt);
    if (w.pc.pos.x < 7) w.pc.pos.x = 7; // nothing gets past x = 7
  };
  w.input.edges.add('ability');
  step(w, 1);
  let m = 0;
  while (w.ability.reel && m++ < 200) step(w, 1);
  check('a wall in the way ends it there, not hung up on it', !w.ability.reel && !threadOf(w).held && m < T.REEL_TIME / FRAME + 3 && w.pc.pos.x >= 7 - 1e-6, `${m} frames`);

  // a new stage while she is being reeled in
  const s = await play();
  step(s, 2);
  walk(s, [[0, -10], [12, -10]]);
  s.input.edges.add('ability');
  step(s, 2);
  const fresh = new World(4, 0);
  fresh.spawn = { x: 0, y: 0, z: 0 };
  s.loadStage(1, fresh);
  step(s, 3);
  check('a new stage lets go of it', !s.ability.reel && !threadOf(s).held && threadOf(s).world === s.world && !s.batch.faults.length);
}

// ---------------------------------------------------------------- Needle & Thread
{
  const arm = (g, id, evo = false) => {
    const w = makeWeapon(WEAPON_BY_ID[id]);
    if (evo) evolveWeapon(w, g.run);
    w.t = 0;
    g.run.weapons.push(w);
    return w;
  };
  const g = await play();
  step(g, 2);
  const row = [0, 1, 2, 3, 4, 5].map((i) => foe(g, 0.2 * i, -6 - i * 3));
  const w = arm(g, 'needle');
  step(g, 50);
  const seam = w.seams[0];
  const ids = seam.list.map((l) => l.e);
  check('a needle sews the nearest enemy to the next three', ids.length === 4 && ids.every((e, i) => e === row[i]), `${ids.length} sewn`);
  w.t = 1e9;
  step(g, 30);
  g.hits.length = 0;
  g.hitEnemy(row[1], 100, null, 0, 0, 0);
  const felt = g.hits.filter((h) => h.w === w);
  check('what hurts one hurts the others for a quarter as much, once each', felt.length === 3 && felt.every((h) => near(h.dmg, 25) && h.e !== row[1]), felt.map((h) => h.dmg).join());
  g.hits.length = 0;
  g.hitEnemy(row[5], 100, null, 0, 0, 0);
  check('an enemy not sewn passes nothing on', g.hits.length === 1);
  row[2].hp = 10;
  g.hits.length = 0;
  g.hitEnemy(row[2], 1000, null, 0, 0, 0);
  check('only what it had to lose is passed on', !row[2].alive && g.hits.filter((h) => h.w === w).every((h) => near(h.dmg, 2.5)));
  step(g, Math.ceil(4.5 / FRAME));
  g.hits.length = 0;
  g.hitEnemy(row[1], 100, null, 0, 0, 0);
  check('the thread wears out', g.hits.length === 1 && !w.seams.length, `${w.seams.length} seams left`);

  const h = await play();
  step(h, 2);
  const line = [0, 1, 2, 3, 4, 5, 6].map((i) => foe(h, 0.2 * i, -6 - i * 3));
  const red = arm(h, 'needle', true);
  step(h, 60);
  check('Red String sews two more', red.seams[0].list.length === 6, `${red.seams[0].list.length}`);
  red.t = 1e9;
  step(h, 30);
  line[0].hp = 1;
  h.hits.length = 0;
  h.hitEnemy(line[0], 50, null, 0, 0, 0);
  const cut = h.hits.filter((x) => x.w === red);
  check('and a death in it cuts the rest', cut.length === 5 && cut.every((x) => x.dmg > 5), cut.map((x) => x.dmg.toFixed(1)).join());
  check('nothing it drew was broken', !g.batch.faults.length && !h.batch.faults.length, [...g.batch.faults, ...h.batch.faults].join('; '));

  // -------------------------------------------------------------- Dressmaker's Pins
  const q = await play();
  step(q, 2);
  const big = foe(q, 0, -6);
  const by = foe(q, 1.5, -6.5);
  const pins = arm(q, 'pins');
  step(q, 30);
  check('three pins stick in the nearest enemy', pins.pinned.get(big.id) && pins.pinned.get(big.id).n === 3 && !q.hits.some((x) => x.e === by));
  step(q, 45);
  const top = Math.max(...q.hits.filter((x) => x.e === big).map((x) => x.dmg));
  const small = Math.min(...q.hits.map((x) => x.dmg));
  check('the sixth pulls them all out: five times a pin to it, twice to its neighbour', !pins.pinned.has(big.id) && near(top / small, 5, 0.15) && q.hits.filter((x) => x.e === by).length === 1, `${(top / small).toFixed(2)} times`);
  const v = await play();
  step(v, 2);
  const doll = foe(v, 0, -6);
  const far = foe(v, 0, -13);
  arm(v, 'pins', true);
  step(v, 85);
  check('Voodoo Doll: they fly on into the enemies round it', v.hits.some((x) => x.e === far) && !!doll.alive);
}

// ---------------------------------------------------------------- the Tome of Throngs
{
  const g = await play('zip');
  step(g, 2);
  const tome = TOME_BY_ID.throng;
  const alone = g.damageMul();
  g.stats.crowd = tome.per;
  for (let i = 0; i < 5; i++) foe(g, 2 + i * 0.5, -3);
  foe(g, 0, -(CROWD.R + 6));
  step(g, 20);
  check('Tome of Throngs: more damage for each enemy close by, and only those', near(g.damageMul() / alone, 1 + 5 * tome.per, 1e-3), `×${(g.damageMul() / alone).toFixed(4)}`);
  for (let i = 0; i < 40; i++) foe(g, -3 + (i % 8) * 0.8, 1 + Math.floor(i / 8) * 0.8);
  step(g, 20);
  check('up to a limit', g.crowdN === CROWD.MAX, `${g.crowdN}`);
  g.stats.crowd = 0;
  step(g, 20);
  check('and nothing without it', near(g.damageMul(), alone, 1e-3));
}

done();
