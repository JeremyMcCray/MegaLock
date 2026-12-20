// Headless checks of the loadouts (data.js: LOADOUTS), every hero's other way to play, and of the
// nine weapons they start with. First each weapon on a flat stand-in field whose enemies only record
// what hits them (as in tests/systems.test.mjs), plain and evolved; then the real game (Game's own
// methods on stand-ins for the page, the renderer and the sound: see tools/lib/headless.mjs): every
// kind of run starts a hero in its loadout with the loadout's weapon, and every loadout weapon, plain
// and evolved, plays a bot run without an error.
// Run with: npm test   (or on its own: node tests/loadouts.test.mjs)

import { suite, makeGame, Bot } from '../tools/lib/headless.mjs';
import { CHARACTER_BY_ID, LOADOUTS, RARITIES, computeStats, heroAs } from '../src/data.js';
import { WEAPON_BY_ID, EVOLUTIONS, makeWeapon, evolveWeapon, weaponName, rollWeaponUpgrade, BOWS } from '../src/weapons.js';
import { Projectiles } from '../src/combat.js';
import { dosed } from '../src/venom.js';
import { makeAbility } from '../src/abilities.js';
import { defaultSeeded } from '../src/seeded.js';

const { check, done } = suite();

// ---------------------------------------------------------------- a stand-in field
let ids = 0;
const foe = (x, z, o = {}) => ({ id: ++ids, x, y: 0, z, r: 0.5, h: 1.6, alive: true, boss: false, elite: false, remote: false, mass: 1, kx: 0, kz: 0, slowT: 0, slowMul: 1, speed: 4, ...o });
/**
 * A flat field with hero `hero` (in loadout `lo`) at its middle, and enemies that only record what
 * hits them. `g.crits` is what every blow returns (how many times it crit), or a function that
 * gives that from the crit chance the blow rolls with.
 */
function arena(hero, lo, foes) {
  const near = (x, z, range, filter) => {
    let best = null;
    let bd = range;
    for (const e of foes) {
      const d = Math.hypot(e.x - x, e.z - z);
      if (e.alive && d < bd && (!filter || filter(e))) {
        bd = d;
        best = e;
      }
    }
    return best;
  };
  const character = heroAs(CHARACTER_BY_ID[hero], lo);
  const g = {
    time: 0,
    level: 1,
    stats: computeStats({ character, level: 1, tomes: [], boons: {}, items: [] }),
    pc: { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } },
    cam: { yaw: 0, pitch: 0 },
    world: { surfaceAt: () => 0, heightAt: () => 0, pointInBox: () => false },
    ability: {},
    crits: 0,
    damageMul: () => 1,
    attackSpeedMul: () => 1,
    camShake() {},
    heal() {},
    audio: { play() {} },
    fx: { bolt() {}, puff() {}, slash() {}, ring() {}, burst() {} },
    hits: [],
    hitEnemy(e, dmg, w, kx = 0, kz = 0, knock = 0, crit = this.stats.crit) {
      this.hits.push({ e, dmg, w, kx, kz, knock, crit, t: this.time });
      if (w) w.dealt += dmg;
      return typeof this.crits === 'function' ? this.crits(crit) : this.crits;
    },
    enemies: {
      boss: null,
      hash: { query: (x, z, r, fn) => foes.forEach((e) => fn(e)) },
      forRadius(x, z, r, fn) {
        for (const e of foes) {
          const d = Math.hypot(e.x - x, e.z - z);
          if (e.alive && d <= r + e.r) fn(e, d);
        }
      },
      nearest: near,
      nearestPriority: near,
    },
  };
  g.proj = new Projectiles(g);
  return g;
}
const on = (g, e) => g.hits.filter((h) => h.e === e);
/** `secs` of the weapon and the shots it fired, a frame at a time (`each` runs before every frame). */
function run(w, g, secs, each = null) {
  const dt = 1 / 60;
  for (let t = 0; t < secs - 1e-9; t += dt) {
    if (each) each(dt);
    g.time += dt;
    w.def.update(w, g, dt);
    g.proj.update(dt);
  }
}
/** A weapon, ready to fire, evolved if asked. */
function arm(id, evo = false) {
  const w = makeWeapon(WEAPON_BY_ID[id]);
  if (evo) evolveWeapon(w, { flags: {} });
  w.t = 0;
  return w;
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------- Live Wire (Zip)
{
  const e = foe(3, -3);
  const g = arena('zip', 'wired', [e]);
  const w = arm('livewire');
  run(w, g, 1);
  check('Live Wire: standing still it charges slowly, and has not fired in a second', g.hits.length === 0);
  run(w, g, 2.2);
  check('but it has after three', on(g, e).length === 1 && on(g, e)[0].dmg === w.s.damage, `${g.hits.length} hits`);

  const e2 = foe(3, -3);
  const g2 = arena('zip', 'wired', [e2]);
  const w2 = arm('livewire');
  run(w2, g2, 0.5, (dt) => (g2.pc.pos.x += 15 * dt)); // 7.5 m at 15 m/s
  check('covering ground charges it: 7.5 m at a run fires an arc', on(g2, e2).length >= 1, `${g2.hits.length} hits`);

  // an arc jumps on from the first enemy to the next, losing a fifth each time, twice
  const line = [foe(0, -4), foe(0, -9), foe(0, -14), foe(0, -19)];
  const g3 = arena('zip', 'wired', line);
  const w3 = arm('livewire');
  w3.def.update(w3, g3, 1 / 60); // the first frame sets it up
  w3.charge = 1e9; // as if it had run far enough
  w3.def.update(w3, g3, 1 / 60);
  const d = line.map((x) => (on(g3, x)[0] || { dmg: 0 }).dmg);
  check('an arc hits the nearest enemy, and jumps on to two more, each a fifth weaker', near(d[0], w3.s.damage) && near(d[1], w3.s.damage * 0.8) && near(d[2], w3.s.damage * 0.64) && d[3] === 0, d.map((v) => v.toFixed(1)).join(' '));

  const far = foe(0, -40);
  const list = [far];
  const g4 = arena('zip', 'wired', list);
  const w4 = arm('livewire');
  run(w4, g4, 4);
  const held = w4.charge;
  far.z = -5;
  run(w4, g4, 1 / 60);
  check('with nothing in reach it holds the charge, and fires the moment something comes', g4.hits.length === 1 && held > 5, `held ${held.toFixed(1)} m`);

  // Tesla Stride: arcs that lose nothing, and a crackle all round him
  const pack = [foe(0, -4), foe(0, -9), foe(0, -14), foe(2, 1)];
  const g5 = arena('zip', 'wired', pack);
  const w5 = arm('livewire', true);
  w5.def.update(w5, g5, 1 / 60);
  w5.charge = 1e9;
  w5.def.update(w5, g5, 1 / 60);
  const d5 = pack.slice(0, 3).map((x) => on(g5, x)[0].dmg);
  check('Tesla Stride: its arcs lose nothing as they jump, and it crackles round him', weaponName(w5) === 'Tesla Stride' && d5.every((v) => near(v, w5.s.damage)) && on(g5, pack[3]).some((h) => near(h.dmg, w5.s.damage * 0.5)), d5.join(' '));
}

// ---------------------------------------------------------------- Slug Shot (Shank)
{
  const line = [foe(0, -5), foe(0, -8), foe(0, -11), foe(0, -14)];
  const aside = foe(4, -8);
  const g = arena('shank', 'slugger', [...line, aside]);
  const w = arm('slug');
  run(w, g, 0.6);
  const d = line.map((x) => on(g, x).map((h) => h.dmg));
  check('Slug Shot: one slug goes through every enemy in its line, once each', d.every((x) => x.length === 1) && !on(g, aside).length, d.map((x) => x.length).join());
  check('each one it goes through makes it hit 15% harder', d.every((x, i) => near(x[0], w.s.damage * Math.pow(1.15, i))), d.map((x) => x[0].toFixed(1)).join(' '));
  const g2 = arena('shank', 'slugger', [foe(0, -34)]);
  const w2 = arm('slug');
  run(w2, g2, 0.6);
  check('it reaches about thirty metres', g2.hits.length === 0 && !g2.proj.list.length);

  // Breaching Round: through everything (no more than three times as hard), and a burst where it stops
  const crowd = [];
  for (let i = 0; i < 14; i++) crowd.push(foe(0, -3 - i * 0.9));
  const g3 = arena('shank', 'slugger', crowd);
  const w3 = arm('slug', true);
  let burst = null;
  const breach = w3.def.breach;
  w3.def = { ...w3.def, breach: (ww, gg, at, dmg) => ((burst = { x: at.x, z: at.z }), breach.call(w3.def, ww, gg, at, dmg)) };
  run(w3, g3, 1);
  const first = crowd.map((x) => on(g3, x)[0]);
  const top = Math.max(...first.map((h) => (h ? h.dmg : 0)));
  check('Breaching Round: it goes through a crowd of fourteen, hitting no more than three times as hard', first.every(Boolean) && near(top, w3.s.damage * 3, 1e-3), `${first.filter(Boolean).length} hit, top ${(top / w3.s.damage).toFixed(2)}x`);
  const last = crowd[crowd.length - 1];
  check('and bursts at the last enemy it went through, hurting everything round it', !!burst && Math.hypot(burst.x - last.x, burst.z - last.z) < 0.01 && on(g3, last).length === 2 && on(g3, crowd[crowd.length - 3]).length === 2, burst ? `at z ${burst.z.toFixed(1)}` : 'no burst');
}

// ---------------------------------------------------------------- Shadow Soldiers (Jinwoo)
{
  const a = foe(-3, -6);
  const b = foe(4, -7);
  const g = arena('jinwoo', 'hunter', [a, b]);
  const w = arm('soldiers');
  run(w, g, 0.35);
  check('Shadow Soldiers: a soldier rises at each of the two nearest enemies and cuts it once', on(g, a).length === 1 && on(g, b).length === 1, `${on(g, a).length} and ${on(g, b).length}`);
  const far = w.troop.every((s) => Math.hypot(s.x, s.z) > Math.hypot(s.e.x, s.e.z) + 0.5);
  check('each one stands on the far side of its enemy from the hero, facing it', w.troop.length === 2 && far);
  check('the first cut rolls with the hero’s own crit chance', g.hits.every((h) => h.crit === g.stats.crit), g.hits.map((h) => h.crit).join());
  const batch = [];
  w.def.draw(w, g, { add: (kind) => batch.push(kind) });
  check('and it is drawn while it stands, body and sword arm', batch.filter((k) => k === 'shade').length === 2 && batch.filter((k) => k === 'shadearm').length === 2, batch.join());
  check('a cut that is not a critical hit does not flash', !batch.includes('shadeedge') && w.troop.every((s) => s.flash === 0));
  run(w, g, 0.4);
  check('then it sinks away, and that was its only cut', w.troop.length === 0 && g.hits.length === 2, `${w.troop.length} standing, ${g.hits.length} hits`);

  const solo = foe(0, -8);
  const gs = arena('jinwoo', 'hunter', [solo]);
  gs.stats.count = 1; // three soldiers, one enemy
  const ws = arm('soldiers');
  run(ws, gs, 0.15);
  const turns = ws.troop.map((s) => Math.atan2(s.oz, s.ox));
  const apart = turns.every((t, i) => turns.every((u, j) => i === j || Math.abs(Math.atan2(Math.sin(t - u), Math.cos(t - u))) > 0.8));
  check('with more soldiers than enemies, the rest stand round the same enemy, well apart', ws.troop.length === 3 && apart, turns.map((t) => t.toFixed(2)).join());

  const pack = () => [foe(0, -6), foe(2, -9), foe(-2, -9), foe(0, -12), foe(3, -12), foe(-3, -12), foe(1, -15)];
  /** A field of the pack where Jinwoo calls one soldier at a time, and slowly. */
  const one = (foes, crit, crits) => {
    const g = arena('jinwoo', 'hunter', foes);
    g.stats.count = -1;
    g.stats.crit = crit;
    g.crits = crits;
    g.attackSpeedMul = () => 0.05; // once in 17 s: what follows the first soldier is its chain
    return g;
  };
  const g2 = one(pack(), 0.4, 0);
  const w2 = arm('soldiers');
  run(w2, g2, 1.5);
  check('one that does not crit is not cast again', g2.hits.length === 1, `${g2.hits.length} hits`);

  // a crit for any roll at a chance of 20% or more: 40%, 30%, 22.5% crit, and 16.9% does not
  const g3 = one(pack(), 0.4, (c) => (c >= 0.2 ? 1 : 0));
  const w3 = arm('soldiers');
  run(w3, g3, 1.5);
  const chances = g3.hits.map((h) => h.crit);
  check('one that crits is cast again, and again for as long as it crits', g3.hits.length === 4, `${g3.hits.length} hits`);
  check('each soldier cast again has three quarters of the crit chance of the cut that called it', [0.4, 0.3, 0.225, 0.16875].every((c, i) => near(chances[i], c)), chances.map((c) => c.toFixed(4)).join(', '));
  check('it rises at whatever is closest to what was cut, not the same enemy again', g3.hits.every((h, i) => !i || h.e !== g3.hits[i - 1].e));
  check('and cuts as hard as the first', g3.hits.every((h) => near(h.dmg, w3.s.damage)));

  // a critical cut is seen and heard: the blade flashes with a glint on it, the slash is a cross,
  // and the edge rings out, a whole tone higher for each link of the chain
  const g8 = one(pack(), 0.4, (c) => (c >= 0.2 ? 1 : 0));
  const rings = [];
  let slashes = 0;
  g8.audio = { play: (name, vol, pitch) => name === 'edge' && rings.push(pitch) };
  g8.fx = { ...g8.fx, slash: () => slashes++ };
  const w8 = arm('soldiers');
  run(w8, g8, 0.25);
  const lit = w8.troop.find((s) => s.struck && s.flash > 0);
  const drawn8 = [];
  w8.def.draw(w8, g8, { add: (kind) => drawn8.push(kind) });
  check('a soldier whose cut crits flashes its blade, with a glint on it', !!lit && drawn8.includes('shadeedge') && drawn8.includes('glint'), drawn8.join());
  check('and its slash is a cross', slashes === 2, `${slashes} slashes`);
  run(w8, g8, 1.5);
  check('the flash dies away within a quarter of a second', w8.troop.every((s) => s.flash === 0) && lit.flash === 0);
  check('each crit rings, a whole tone higher down the chain; the cut that does not crit is silent', rings.length === 3 && [0, 2, 4].every((st, i) => near(rings[i], Math.pow(2, st / 12))), rings.map((p) => p.toFixed(3)).join(' '));

  const lone = foe(0, -6);
  const g4 = one([lone], 0.4, (c) => (c >= 0.2 ? 1 : 0));
  const w4 = arm('soldiers');
  run(w4, g4, 1.5);
  check('with nothing else near, it is cast at the same enemy again', on(g4, lone).length === 4, `${on(g4, lone).length} hits`);

  // overcrit: past 100% a blow can crit more than once, but a soldier is cast again only once
  const roll = (c) => Math.floor(c) + (Math.random() < c - Math.floor(c) ? 1 : 0);
  const g5 = one(pack(), 2, roll);
  const w5 = arm('soldiers');
  run(w5, g5, 15);
  const sure = g5.hits.slice(0, 3).every((h) => h.crit >= 1);
  check('at 200% crit chance the chain still ends: 200%, 150% and 112.5% are sure crits, so 4 cuts or more', g5.hits.length >= 4 && w5.troop.length === 0 && sure, `${g5.hits.length} cuts`);

  const c = foe(0, -6);
  const by = foe(0.6, -7.2);
  const g6 = one([c, by], 0.1, 0);
  const w6 = arm('soldiers');
  run(w6, g6, 0.1);
  c.alive = false; // it dies before the soldier cuts
  run(w6, g6, 0.3);
  check('a soldier whose enemy dies before it cuts cuts whatever is closest to it instead', on(g6, by).length === 1 && on(g6, c).length === 0, `${on(g6, by).length}`);

  const mid = foe(0, -6);
  const side = [foe(1.5, -6), foe(-1.5, -6.5)];
  const out = foe(6, -6);
  const g7 = one([mid, ...side, out], 0.1, 0);
  const w7 = arm('soldiers', true);
  run(w7, g7, 0.5);
  check('Shadow Legion: the cut sweeps through everything close round the enemy cut, and no farther', weaponName(w7) === 'Shadow Legion' && on(g7, mid).length === 1 && side.every((e) => on(g7, e).length === 1) && !on(g7, out).length, `${g7.hits.length} hits`);

  // Slashes: an upgrade that has every soldier cut once more before it goes
  const always = Object.assign(() => 0.9999, { chance: () => false }); // always the last upgrade on the list
  const wu = arm('soldiers');
  const [card] = rollWeaponUpgrade(always, wu, RARITIES[RARITIES.length - 1]);
  card.apply(wu.s);
  check('Slashes: a level of Shadow Soldiers can offer one more slash, one whatever the rarity', card.text === 'Slashes +1' && wu.s.slashes === 2, `${card.text}, ${wu.s.slashes}`);

  const twice = foe(0, -6);
  const g9 = one([twice], 0.4, 0);
  const tilts = [];
  g9.fx = { ...g9.fx, slash: (x, y, z, yaw, r, col, tilt) => tilts.push(tilt) };
  const w9 = arm('soldiers');
  w9.s.slashes = 2;
  run(w9, g9, 0.3);
  check('with two slashes a soldier has cut once at 0.3 s, and is still standing', on(g9, twice).length === 1 && w9.troop.length === 1, `${on(g9, twice).length} cuts`);
  const drawn9 = [];
  w9.def.draw(w9, g9, { add: (kind) => drawn9.push(kind) });
  check('and is drawn, body and sword, between its cuts', drawn9.includes('shade') && drawn9.includes('shadearm'), drawn9.join());
  run(w9, g9, 0.6);
  const cuts9 = on(g9, twice);
  check('it cuts the same enemy again a fifth of a second later, then sinks away', cuts9.length === 2 && Math.abs(cuts9[1].t - cuts9[0].t - 0.2) < 0.02 && w9.troop.length === 0, `${cuts9.length} cuts, ${w9.troop.length} standing`);
  check('the first cut goes down and the next comes back up, its slash leaning the other way', tilts.length === 2 && tilts[0] === -tilts[1], tilts.join());

  // a crit for any roll at 35% or more: both cuts of the first soldier crit (40%), and none of the
  // cuts of the soldiers it casts (30%)
  const g10 = one(pack(), 0.4, (c) => (c >= 0.35 ? 1 : 0));
  const w10 = arm('soldiers');
  w10.s.slashes = 2;
  run(w10, g10, 0.45);
  const cast = w10.troop.filter((s) => s.gen === 1);
  const round = (s) => Math.atan2(s.oz, s.ox); // where a soldier stands round its enemy
  const apartBy = cast.length === 2 ? Math.abs(Math.atan2(Math.sin(round(cast[0]) - round(cast[1])), Math.cos(round(cast[0]) - round(cast[1])))) : 0;
  const turned = cast.length === 2 && cast[0].e === cast[1].e && apartBy > 0.8;
  run(w10, g10, 2);
  const firsts = g10.hits.filter((h) => near(h.crit, 0.4));
  const thens = g10.hits.filter((h) => near(h.crit, 0.3));
  check('every cut that crits casts a soldier of its own, not only the first: two crits, two more soldiers, which slash twice too', firsts.length === 2 && thens.length === 4 && g10.hits.length === 6, `${firsts.length} first cuts, ${thens.length} cast cuts, ${g10.hits.length} in all`);
  check('the soldier the second crit casts stands well round from the one the first did', turned, `${cast.length} cast`);

  const c2 = foe(0, -6);
  const by2 = foe(0.6, -7.2);
  const g11 = one([c2, by2], 0.1, 0);
  const w11 = arm('soldiers');
  w11.s.slashes = 2;
  run(w11, g11, 0.3);
  c2.alive = false; // its first cut killed it
  run(w11, g11, 0.6);
  check('one whose enemy dies between its cuts makes the next at whatever is closest to it', on(g11, c2).length === 1 && on(g11, by2).length === 1, `${on(g11, c2).length} and ${on(g11, by2).length}`);
}

// ---------------------------------------------------------------- Shadow Mire (Megumi)
{
  const e = foe(0, -8);
  const by = foe(1.5, -8);
  const out = foe(5, -8);
  const g = arena('megumi', 'binder', [e, by, out]);
  const w = arm('mire');
  run(w, g, 0.1);
  const pool = w.mires[0];
  check('Shadow Mire: a pool opens under the nearest enemy', w.mires.length === 1 && Math.hypot(pool.x - e.x, pool.z - e.z) < 0.01);
  const life = pool.life;
  run(w, g, life);
  check('it cuts what stands in it every 0.4 s while it is open, and nothing outside it', on(g, e).length >= 6 && on(g, e).length <= 7 && on(g, by).length === on(g, e).length && !on(g, out).length, `${on(g, e).length} cuts`);
  check('and slows it by 30%', e.slowMul === 0.7 && e.slowT > 0);
  run(w, g, 0.4);
  check('then it closes and is gone', !w.mires.some((p) => p === pool));

  const f = foe(2, -8);
  const g2 = arena('megumi', 'binder', [foe(0, -8), f]);
  const w2 = arm('mire', true);
  run(w2, g2, 0.6);
  check('Abyssal Mire: what stands in it is dragged toward the middle, and all but stopped', weaponName(w2) === 'Abyssal Mire' && f.kx < -0.5 && Math.abs(f.kz) < 0.1 && f.slowMul === 0.3, `kx ${f.kx.toFixed(2)}, slow ${f.slowMul}`);
}

// ---------------------------------------------------------------- Crayon Circle (Scrawl)
{
  const e = foe(0, -8);
  const inside = foe(1.5, -8);
  const out = foe(6, -8);
  const g = arena('scrawl', 'marker', [e, inside, out]);
  const w = arm('circle');
  run(w, g, 0.3);
  check('Crayon Circle: it is drawn round the nearest enemy, and cuts nothing while it is being drawn', w.circles.length === 1 && g.hits.length === 0 && Math.hypot(w.circles[0].x - e.x, w.circles[0].z - e.z) < 0.01);
  run(w, g, 0.2);
  const cut = on(g, inside)[0];
  check('when it closes it cuts everything inside it once, and pulls it in', on(g, e).length === 1 && on(g, inside).length === 1 && !on(g, out).length && cut.kx < -0.99 && cut.knock === w.s.knock);
  let drawn = 0;
  w.def.draw(w, g, { add: () => drawn++ });
  check('it is drawn as strokes of wax', drawn >= 10);
  const c = w.circles[0];
  run(w, g, 0.6);
  check('then it fades away', !w.circles.includes(c));

  const g2 = arena('scrawl', 'marker', [foe(0, -8)]);
  const w2 = arm('circle', true);
  run(w2, g2, 0.8);
  const two = g2.hits.map((h) => h.dmg / w2.s.damage);
  check('Magic Circle: the star inside cuts again a moment later, for 60%', weaponName(w2) === 'Magic Circle' && two.length === 2 && near(two[0], 1) && near(two[1], 0.6), two.join(' '));
}

// ---------------------------------------------------------------- Whirlpool (Kai)
{
  const e = foe(0, -8);
  const rim = foe(4, -8);
  const g = arena('kai', 'undertow', [e, rim]);
  const w = arm('whirlpool');
  run(w, g, 0.5);
  const v = w.eddies[0];
  check('Whirlpool: it opens under the nearest enemy', w.eddies.length === 1 && Math.hypot(v.x - e.x, v.z - e.z) < 0.01);
  check('and drags what is round it in toward the middle, and round', rim.kx < -0.5 && Math.abs(rim.kz) > 0.1, `kx ${rim.kx.toFixed(2)} kz ${rim.kz.toFixed(2)}`);
  const churn = on(g, e).length;
  run(w, g, v.life);
  const slaps = on(g, e).filter((h) => near(h.dmg, w.s.damage * 2));
  check('it churns what is in it, and slaps down on it once as it closes', churn >= 1 && slaps.length === 1 && on(g, rim).every((h) => h.dmg === w.s.damage || near(h.dmg, w.s.damage * 2)), `${on(g, e).length} hits`);
  run(w, g, 0.5);
  check('then it is gone', !w.eddies.includes(v));
  // a boss counts as nearer than it is, so the pool is put down by hand beside one
  const boss = foe(2, -8, { boss: true });
  const g1 = arena('kai', 'undertow', [boss]);
  const w1 = arm('whirlpool');
  w1.t = 99;
  w1.def.pools(w1, g1).push({ x: 0, y: 0, z: -8, r: 3.3, t: 0, life: 2, tick: 0 });
  run(w1, g1, 0.5);
  check('but it does not drag a boss', boss.kx === 0 && boss.kz === 0 && on(g1, boss).length >= 1);

  const f = foe(1, -8);
  const g2 = arena('kai', 'undertow', [foe(0, -8), f]);
  const w2 = arm('whirlpool', true);
  run(w2, g2, w2.s.duration * g2.stats.duration + 0.4);
  const geyser = on(g2, f).find((h) => near(h.dmg, w2.s.damage * 4));
  check('Maelstrom: it ends in a geyser that throws everything in it away', weaponName(w2) === 'Maelstrom' && geyser && geyser.kx > 0.9 && geyser.knock > w2.s.knock * 2);
}

// ---------------------------------------------------------------- Twin Crossbows (Snik & Tusk)
{
  const e = foe(0, -12);
  const g = arena('snik', 'bog', [e]);
  const w = arm('crossbows');
  const shots = [];
  const spawn = g.proj.spawn.bind(g.proj);
  g.proj.spawn = (o) => (shots.push({ x: o.x, y: o.y, z: o.z, t: g.time, kind: o.kind }), spawn(o));
  run(w, g, 0.5);
  check('Twin Crossbows: Tusk shoots a bolt at the nearest enemy, and it hits', shots.length === 1 && shots[0].kind === 'bolt' && on(g, e).length === 1 && near(on(g, e)[0].dmg, w.s.damage), `${shots.length} bolts, ${on(g, e).length} hits`);
  // facing the enemy (down -Z), Tusk's left is -X
  check('from the crossbow in his left forehoof, up over Snik’s head', near(shots[0].x, -BOWS.side) && near(shots[0].y, BOWS.up) && near(shots[0].z, -BOWS.ahead), `${shots[0].x.toFixed(2)}, ${shots[0].y.toFixed(2)}, ${shots[0].z.toFixed(2)}`);
  run(w, g, 0.4);
  check('then from the one in his right, and so on in turn', shots.length === 2 && near(shots[1].x, BOWS.side) && w.fired[0] === 1 && w.fired[1] === 1, shots.map((s) => s.x.toFixed(2)).join(' '));
  run(w, g, 6);
  const gaps = shots.slice(1).map((s, i) => s.t - shots[i].t);
  check('while there is something to shoot he gets into a rhythm, shooting up to twice as fast', near(gaps[0], w.s.cooldown, 0.05) && near(gaps[gaps.length - 1], w.s.cooldown / 2, 0.05) && w.rhythm === 1, `${gaps[0].toFixed(2)} s between the first two, ${gaps[gaps.length - 1].toFixed(2)} s at the end`);
  e.alive = false;
  run(w, g, 1.5);
  check('with nothing in reach he falls out of it again', w.rhythm === 0, `rhythm ${w.rhythm.toFixed(2)}`);
  const far = foe(0, -24);
  const g2 = arena('snik', 'bog', [far]);
  const w2 = arm('crossbows');
  run(w2, g2, 1);
  check('he shoots out to long range, but not past it', !on(g2, far).length && w2.def.reach(w2, g2) >= 20, `reach ${w2.def.reach(w2, g2).toFixed(1)} m`);
  const two = [foe(0, -8), foe(3, -9)];
  const g3 = arena('snik', 'bog', two);
  g3.stats.count = 1;
  const w3 = arm('crossbows');
  run(w3, g3, 0.3);
  check('an extra projectile shoots a second bolt at the next enemy', two.every((x) => on(g3, x).length === 1) && w3.fired[0] === 1 && w3.fired[1] === 1);
  // Hog Toss throws Tusk up, and he shoots from up there
  const g4 = arena('snik', 'bog', [foe(0, -12)]);
  g4.ability = { toss: 3 };
  let from = 0;
  const spawn4 = g4.proj.spawn.bind(g4.proj);
  g4.proj.spawn = (o) => ((from = o.y), spawn4(o));
  run(arm('crossbows'), g4, 0.1);
  check('thrown up by Hog Toss, he shoots from where he is', near(from, BOWS.up + 3), `from ${from.toFixed(2)} m`);

  // Hog Wild: heavier bolts, and in full rhythm both crossbows shoot at once
  const e5 = foe(0, -12);
  const g5 = arena('snik', 'bog', [e5]);
  const w5 = arm('crossbows', true);
  run(w5, g5, 6);
  const before = on(g5, e5).length;
  const f0 = w5.fired.slice();
  run(w5, g5, 1);
  const each = [w5.fired[0] - f0[0], w5.fired[1] - f0[1]];
  check('Hog Wild: heavier bolts, and in full rhythm both crossbows shoot every time', weaponName(w5) === 'Hog Wild' && w5.s.damage > WEAPON_BY_ID.crossbows.base.damage && each[0] >= 3 && each[0] === each[1] && on(g5, e5).length - before === each[0] * 2, `${each.join(' and ')} bolts in a second`);

  // Hog Toss: Snik throws Tusk up, and Tusk rains poisoned bolts down from up there
  const crowd = [foe(4, -3), foe(-6, 2), foe(1, 8)];
  const away = foe(30, 0);
  const g6 = arena('snik', 'bog', [...crowd, away]);
  const ab = makeAbility('hogtoss');
  g6.ability = ab;
  const rain = [];
  const spawn6 = g6.proj.spawn.bind(g6.proj);
  g6.proj.spawn = (o) => (rain.push({ kind: o.kind, y: o.y, toss: ab.toss }), spawn6(o));
  check('Hog Toss: Snik throws Tusk up', ab.def.use(g6, ab) !== false && ab.flying && ab.def.use(g6, ab) === false);
  let top = 0;
  for (let i = 0; i < 300 && ab.t > 0; i++) {
    ab.t -= 1 / 60;
    ab.def.tick(g6, ab, 1 / 60);
    g6.proj.update(1 / 60);
    top = Math.max(top, ab.toss || 0);
  }
  check('nearly four metres over his hands, and Snik stays where he is (Spit Darts would not spit from up there)', top > 3.7 && !ab.perch, `${top.toFixed(2)} m`);
  check('Tusk rains bolts from his crossbows up there, on every enemy below and nothing out of reach', rain.length > 0 && rain.every((s) => s.kind === 'bolt' && near(s.y, BOWS.up + s.toss, 0.5)) && crowd.every((x) => on(g6, x).length) && !on(g6, away).length, `${rain.length} bolts`);
  check('poisoned, and he comes back down', !ab.flying && ab.toss === 0 && crowd.some((x) => dosed(g6, ab, x) > 0));
}

// ---------------------------------------------------------------- Blast Lances (Aaron Hunter)
{
  const e = foe(0, -12);
  const by = foe(2, -12);
  const out = foe(6, -12);
  const g = arena('aaron', 'siege', [e, by, out]);
  const w = arm('lances');
  run(w, g, 0.3);
  check('Blast Lances: a lance sticks in the nearest enemy, and has not gone off yet', w.stuck.length === 1 && w.stuck[0].e === e && !on(g, by).length);
  e.x = 1; // it moves, and the lance with it
  run(w, g, 1 / 60);
  check('it stays in the enemy as the enemy moves', near(w.stuck[0].x - e.x, w.stuck[0].ox));
  run(w, g, 0.5);
  const blast = on(g, by)[0];
  check('then it blows up, hurting everything round it but not farther off', w.stuck.length === 0 && blast && near(blast.dmg, w.s.damage) && !on(g, out).length);

  const g2 = arena('aaron', 'siege', [foe(0, -12)]);
  g2.pc.vel.x = 20;
  const w2 = arm('lances');
  run(w2, g2, 0.9);
  const big = Math.max(...g2.hits.map((h) => h.dmg));
  check('fired at 20 m/s, it hits twice as hard', near(big, w2.s.damage * 2), `${(big / w2.s.damage).toFixed(2)}x`);

  const path = [foe(0, -5), foe(0.3, -6.5)];
  const beyond = foe(0, -14);
  const g3 = arena('aaron', 'siege', [...path, beyond]);
  const w3 = arm('lances', true);
  run(w3, g3, 0.5);
  check('Thunderhead: it cuts through what is in its way, and blows up at once where it lands, just past its enemy', weaponName(w3) === 'Thunderhead' && path.every((x) => on(g3, x).length === 2) && !on(g3, beyond).length && !w3.stuck.length, [...path, beyond].map((x) => on(g3, x).length).join());
}

// ---------------------------------------------------------------- Dynamite (Dusty)
{
  const e = foe(0, -12, { speed: 4 });
  const g = arena('dusty', 'prospector', [e]);
  const w = arm('dynamite');
  const blasts = [];
  const blast = w.def.blast;
  w.def = { ...w.def, blast: (ww, gg, x, y, z, dmg, small) => (blasts.push({ x, z, t: g.time, small }), blast.call(w.def, ww, gg, x, y, z, dmg, small)) };
  run(w, g, 0.85);
  check('Dynamite: a stick is lobbed, and has not gone off before its fuse is out', blasts.length === 0 && g.hits.length === 0);
  run(w, g, 0.3);
  check('then it goes off, a second after the throw', blasts.length === 1 && blasts[0].t > 0.9 && blasts[0].t < 1.05, blasts.map((b) => b.t.toFixed(2)).join());
  check('in front of the enemy, where it is coming to: nearer the hero than the enemy is', blasts.length && blasts[0].z > e.z + 0.5 && blasts[0].z < 0, blasts.length ? `at z ${blasts[0].z.toFixed(1)}, the enemy at ${e.z}` : '');

  const g2 = arena('dusty', 'prospector', [foe(0, -12)]);
  const w2 = arm('dynamite', true);
  const b2 = [];
  const blast2 = w2.def.blast;
  w2.def = { ...w2.def, blast: (ww, gg, x, y, z, dmg, small) => (b2.push({ small, dmg }), blast2.call(w2.def, ww, gg, x, y, z, dmg, small)) };
  run(w2, g2, 2);
  check('Nitro: every blast scatters four smaller sticks that go off after it, half as hard', weaponName(w2) === 'Nitro' && b2.filter((b) => !b.small).length >= 1 && b2.filter((b) => b.small).length === 4 && b2.filter((b) => b.small).every((b) => near(b.dmg, w2.s.damage * 0.5)), b2.map((b) => (b.small ? 's' : 'B')).join(''));
}

// ---------------------------------------------------------------- the real game
{
  // every kind of run starts a hero in its loadout with the loadout's weapon
  const g = await makeGame({ seed: 7, hero: 'kai' });
  g.setLoadout('kai', 'undertow');
  const starts = [];
  for (const start of [() => g.startRun('kai'), () => g.startHalo('kai'), () => g.startPractice('kai'), () => g.restart()]) {
    start();
    starts.push(`${g.run.character.loadout}:${g.run.weapons[0].def.id}`);
  }
  check('a run, a Halo World run, the practice course and a restart all start Kai in his loadout', starts.every((s) => s === 'undertow:whirlpool'), starts.join(' '));
  check('his stats are the loadout’s', g.stats.duration > 1.19 && g.stats.knockback === 1 && g.stats.freeSlide === 17.5);
  check('and his ability is his own', g.ability.def.id === 'coldsnap');
  g.save.seeded = defaultSeeded();
  g.startSeeded({ seed: 'TIDE', hero: 'kai', loadout: 'undertow', threat: 1 });
  check('a seeded run is played in the loadout it names, and its code carries it', g.run.weapons[0].def.id === 'whirlpool' && g.seeded.loadout === 'undertow' && g.save.seeded.last.loadout === 'undertow');
  g.startSeeded({ seed: 'TIDE', hero: 'kai', threat: 1 });
  check('and in the hero’s own way when it names none, whatever the title screen has picked', g.run.weapons[0].def.id === 'riptide' && g.seeded.loadout === '');
  g.setLoadout('kai', '');
  g.startRun('kai');
  check('back on Classic, he starts with Riptide again', g.run.weapons[0].def.id === 'riptide' && !g.run.character.loadout && g.stats.knockback > 1.19);
}

{
  // every loadout weapon, plain and evolved, plays a bot run without an error and hits
  const bad = [];
  for (const [hero, list] of Object.entries(LOADOUTS)) {
    for (const lo of list) {
      for (const evo of [false, true]) {
        const g = await makeGame({ seed: 21, hero });
        g.setLoadout(hero, lo.id);
        g.startRun(hero);
        const w = g.run.weapons[0];
        if (evo) evolveWeapon(w, g.run);
        const r = new Bot(g, { immortal: true, seed: 3 }).play(20).report();
        const mine = r.damage.find((d) => d.id === lo.weapon);
        const name = `${hero}@${lo.id}${evo ? ' ' + EVOLUTIONS[lo.weapon].name : ''}`;
        if (w.def.id !== lo.weapon) bad.push(`${name}: started with ${w.def.id}`);
        if (r.errors.length) bad.push(`${name}: ${r.errors[0].message} ${r.errors[0].stack.split('\n')[1]}`);
        if (r.drawFaults.length) bad.push(`${name}: ${r.drawFaults[0]}`);
        if (!mine || !(mine.dealt > 0)) bad.push(`${name}: its weapon dealt nothing`);
      }
    }
  }
  check('every loadout weapon, plain and evolved, plays 20 s of a bot run: no error, nothing drawn broken, and it hits', !bad.length, bad.join('; '));
}

{
  // On the title screen, Jinwoo as the Shadow Hunter has a shadow soldier rise and stand guard beside
  // him (main.js: escortFor, weapons.js: showcase). The real previewCharacter and sync, on level
  // stand-in ground, drawing into the batch that checks every call.
  const { Game } = await import('../src/main.js');
  const { sink, noop } = await import('../tools/lib/headless.mjs');
  const g = await makeGame({ seed: 7, hero: 'jinwoo' });
  delete g.previewCharacter;
  delete g.sync;
  const spot = { x: 4, y: 2, z: -3, az: 0.7 };
  let blocked = () => false;
  Object.assign(g, { titleSpot: spot, camera: sink(), builder: sink(), post: { fx: {} }, fx: sink({ batch: g.batch }), titleShot: noop, lay: noop, syncGhost: noop });
  Object.assign(g.world, { surfaceAt: () => spot.y, pointInBox: (x, y, z) => blocked(x, z) });
  g.enemies.draw = g.enemies.render = noop;
  /** `secs` of title-screen frames; what the last of them drew, kind by kind. */
  const frames = (secs) => {
    for (let t = 0; t < secs - 1e-9; t += 1 / 60) {
      g.batch.byKind = {};
      g.sync(1 / 60);
    }
    return g.batch.byKind;
  };
  const shown = (k) => (k.shade || 0) + (k.shadearm || 0);

  g.setLoadout('jinwoo', 'hunter');
  g.previewCharacter('jinwoo');
  const first = frames(0.2);
  check('picked as the Shadow Hunter, a pool of shadow opens beside Jinwoo before anything climbs out of it', first.zsoft === 1 && !shown(first), JSON.stringify(first));
  const up = frames(1.8);
  const s = g.escorts && g.escorts[0];
  check('and a soldier stands in it, sword and all, once a second or so has passed', up.shade === 1 && up.shadearm === 1 && g.escorts.length === 1, JSON.stringify(up));
  const dx = s.x - spot.x;
  const dz = s.z - spot.z;
  const across = dx * Math.cos(spot.az) - dz * Math.sin(spot.az); // + is the camera's right
  const toward = dx * Math.sin(spot.az) + dz * Math.cos(spot.az); // + is toward the camera
  check('it stands at his shoulder on the open side of the frame, toward the menu, a step behind him', across < -1 && across > -1.6 && toward < -0.5 && toward > -1.3 && s.y === spot.y, `across ${across.toFixed(2)}, toward ${toward.toFixed(2)}`);
  const facing = Math.cos(s.yaw - spot.az - Math.PI); // 1: straight at the lens
  const inward = Math.sin(spot.az - s.yaw); // + turned toward the camera's right, where he is
  check('facing the lens, turned a little toward him', facing > 0.9 && inward > 0.1, `${facing.toFixed(3)}, ${inward.toFixed(3)}`);

  g.setSkin('jinwoo', 'daybreak');
  g.previewCharacter('jinwoo', true);
  frames(0.1);
  check('a skin changed, or Jinwoo picked again, keeps the soldier standing: it does not rise again', g.escorts.length === 1 && g.escorts[0] === s && s.t > 2);

  g.setLoadout('jinwoo', '');
  g.previewCharacter('jinwoo');
  const leaving = frames(0.1);
  check('back on Classic, the soldier starts to sink back into the ground', shown(leaving) === 2 && s.out > 0);
  const gone = frames(0.5);
  check('and is gone a moment later', !shown(gone) && !gone.zsoft && g.escorts.length === 0, JSON.stringify(gone));

  g.previewCharacter('zip');
  const zip = frames(1.5);
  check('another hero has no soldier beside it', !shown(zip) && g.escorts.length === 0);

  g.setLoadout('jinwoo', 'hunter');
  g.previewCharacter('jinwoo');
  frames(1.5);
  g.previewCharacter('zip');
  const swap = frames(0.1);
  check('picking another hero sends the soldier away too', shown(swap) === 2 && g.escorts.length === 1 && g.escorts[0].out > 0);
  frames(0.5);

  g.previewCharacter('jinwoo');
  frames(1.5);
  g.state = 'play';
  g.batch.byKind = {};
  g.cam.update = noop;
  Game.prototype.sync.call(g, 1 / 60);
  check('a run started, the soldier is gone from the title screen', g.escorts === null && !shown(g.batch.byKind));
  g.state = 'title';
  g.previewCharacter('jinwoo');
  check('and back on it, a fresh one rises', g.escorts.length === 1 && g.escorts[0].t === 0 && g.escorts[0].out === -1);

  // ground blocked on the open side: the other side
  const left = g.escorts[0];
  blocked = (x, z) => Math.hypot(x - left.x, z - left.z) < 0.5;
  g.escorts = null;
  g.previewCharacter('jinwoo');
  const r = g.escorts[0];
  check('with that ground blocked, it stands at his other shoulder', (r.x - spot.x) * Math.cos(spot.az) - (r.z - spot.z) * Math.sin(spot.az) > 1);
  frames(2);
  check('and nothing it drew was broken (an unknown kind, a number that is not one)', !g.batch.faults.length, g.batch.faults.join('; '));
}

done();
