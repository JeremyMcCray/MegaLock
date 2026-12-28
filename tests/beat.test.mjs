// Headless checks of Ruckus, the one-man band, in the whole game. His beat (beat.js) runs for the
// whole of a run at the tempo of his own jump, so a hop on flat ground is two beats long; a move
// made on the beat rings out a note and builds Groove, and Groove fades when he stops keeping time.
// Then Drum Solo (abilities.js), Earworm and Cymbals with their evolutions (weapons.js), his
// loadout (data.js: LOADOUTS) and the Tome of Echoes (main.js: echo). The numbers come from
// config.js (BEAT), so the checks follow the tuning. A bot does not keep time, so the runs that
// need the beat kept are scripted.
// Run with: npm test   (or on its own: node tests/beat.test.mjs)

import { suite, makeGame, Bot } from '../tools/lib/headless.mjs';
import { World } from '../src/world.js';
import { BEAT as B, MOVE } from '../src/config.js';
import { TOME_BY_ID, CHARACTERS, computeStats, heroAs } from '../src/data.js';
import { makeWeapon, evolveWeapon, weaponName, WEAPON_BY_ID, EVOLUTIONS } from '../src/weapons.js';
import { bandOf, periodOf, beatNo, judge, heard, noteDamage, noteReach } from '../src/beat.js';

const { check, done } = suite();
const FRAME = 1 / 60;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

/** A run as `hero` on a flat, empty field, with no horde, no weapon and no crits. */
async function play(hero = 'ruckus') {
  const w = new World(3, 0);
  w.spawn = { x: 0, y: 0, z: 0 };
  const g = await makeGame({ seed: 7, hero });
  g.startRun(hero);
  g.loadStage(0, w);
  g.cheats.noSpawn = true;
  g.cheats.god = true;
  g.run.weapons.length = 0;
  g.stats.crit = 0;
  g.foes = [];
  // every blow that lands, and every move the movement controller makes
  g.hits = [];
  const hit = g.hitEnemy.bind(g);
  g.hitEnemy = (e, dmg, w2, ...rest) => {
    g.hits.push({ e, dmg, w: w2, knock: rest[2] || 0, t: g.time });
    return hit(e, dmg, w2, ...rest);
  };
  g.moves = [];
  const move = g.moveEvent.bind(g);
  g.moveEvent = (e) => {
    g.moves.push({ type: e.type, t: g.time });
    return move(e);
  };
  return g;
}
/** Steps `n` frames. The enemies stay where they were put, whatever pushes them. */
const step = (g, n = 1) => {
  for (let i = 0; i < n; i++) {
    for (const f of g.foes) {
      if (!f.e.alive || f.e.id !== f.id) continue;
      f.e.x = f.x;
      f.e.z = f.z;
    }
    g.frameStep(FRAME);
  }
};
/** An enemy at (x, z) that stands still and takes a great deal of killing. */
const foe = (g, x, z, hp = 1e6) => {
  const e = g.enemies.spawn('grub', x, z);
  e.speed = 0;
  e.hp = e.maxHp = hp;
  g.foes.push({ e, id: e.id, x, z });
  return e;
};
/** Steps until a beat (or the point `phase` of the way from one beat to the next) falls within the next frame. */
const toBeat = (g, phase = 0) => {
  const b = bandOf(g);
  for (let i = 0; i < 400; i++) {
    const left = ((((phase - b.clock) % 1) + 1) % 1) * periodOf(g);
    if (left <= FRAME) return;
    step(g);
  }
};
/** Steps until `n` more beats have fallen. */
const beats = (g, n = 1) => {
  const to = beatNo(g) + n;
  for (let i = 0; i < 4000 && beatNo(g) < to; i++) step(g);
};
const on = (g, e, w) => g.hits.filter((h) => h.e === e && (!w || h.w === w));

// ---------------------------------------------------------------- the beat
{
  const g = await play();
  const c = g.run.character;
  check('Ruckus is open from the start, with Earworm and Drum Solo', !c.unlock && c.weapon === 'earworm' && c.ability === 'drumsolo' && c.look.holds.includes('earworm'));
  step(g, 2);
  const T = periodOf(g);
  check('a hop on flat ground is two beats long', near(T * B.HOP, (2 * MOVE.JUMP_SPEED) / MOVE.GRAVITY, 1e-9) && B.HOP === 2, `${T.toFixed(4)} s a beat`);
  check('a move that is not a jump or a dash is not judged', heard(g, 'land') === 0 && bandOf(g).hits === 0 && bandOf(g).misses === 0);

  // hold Jump from the beat: every hop lands on it
  const close = foe(g, 2, 0);
  const far = foe(g, 0, -(noteReach(g) + 4));
  toBeat(g);
  g.input.keys.add('jump');
  step(g, Math.ceil(12 / FRAME));
  const b = bandOf(g);
  const hops = g.moves.filter((m) => m.type === 'jump');
  const gaps = hops.slice(1).map((m, i) => m.t - hops[i].t);
  check('held from the beat, Jump keeps time: every hop is on it', b.misses === 0 && b.hits === hops.length && hops.length >= 14, `${b.hits} on, ${b.misses} off, of ${hops.length} hops`);
  check('each two beats after the last', gaps.every((d) => Math.abs(d - 2 * T) < 0.02), gaps.map((d) => d.toFixed(3)).join(' '));
  check('and the Groove builds to its most and stays there', b.n === B.MAX && b.best === B.MAX, `${b.n}`);
  const notes = on(g, close, g.noteStat);
  check('every one rings out a note that hurts what is close, and nothing further off', notes.length === b.hits && notes.every((h) => near(h.dmg, noteDamage(g)) && h.knock === B.KNOCK) && !on(g, far).length, `${notes.length} notes`);
  check('charged to his Notes in the damage table', g.noteStat.dealt > 0 && g.noteStat.def.name === 'Notes');
  const lvl = g.level;
  const was = noteDamage(g);
  g.level = lvl + 10;
  check('a note hits harder with every level', near(noteDamage(g) / was, (1 + (lvl + 10) * B.LEVEL) / (1 + lvl * B.LEVEL)));
  g.level = lvl;

  // let go: the Groove fades, a stack at a time
  const hits0 = b.hits;
  for (let i = 0; i < 200 && b.hits === hits0; i++) step(g);
  g.input.keys.clear();
  const seen = [];
  for (let i = 0; i < B.HOLD + B.MAX * B.FADE + 2; i++) {
    beats(g);
    seen.push(b.n);
  }
  const drops = seen.map((n, i) => (n < (i ? seen[i - 1] : B.MAX) ? i + 1 : 0)).filter(Boolean);
  check('standing still, the first stack goes after a few beats', drops[0] === B.HOLD || drops[0] === B.HOLD - 1, `beat ${drops[0]} (${seen.join(' ')})`);
  check('then one every couple of beats until it is all gone', drops.length === B.MAX && drops.slice(1).every((d, i) => d - drops[i] === B.FADE) && b.n === 0, drops.join(' '));
}
{
  // out of time, a flat run of hops stays out of time, and costs nothing but the Groove
  const g = await play();
  step(g, 2);
  toBeat(g, 0.5);
  g.input.keys.add('jump');
  step(g, Math.ceil(6 / FRAME));
  const b = bandOf(g);
  check('hops begun between beats all miss: no note, no Groove', b.hits === 0 && b.misses >= 7 && b.n === 0 && g.noteStat.dealt === 0, `${b.misses} off`);
  g.input.keys.clear();
  step(g, 60);

  // a dash is a move too
  toBeat(g);
  const m0 = g.moves.length;
  const miss0 = b.misses;
  g.input.edges.add('dash');
  step(g);
  check('a dash on the beat scores', b.hits === 1 && b.n === 1 && g.moves.slice(m0).some((m) => /dash/.test(m.type)), g.moves.slice(m0).map((m) => m.type).join(' '));
  const m1 = g.moves.length;
  g.input.edges.add('jump');
  step(g);
  const again = g.moves.slice(m1).map((m) => m.type);
  check('a second move on the same beat does not score twice, and is not a miss', again.length > 0 && b.hits === 1 && b.n === 1 && b.misses === miss0, again.join(' '));
  check('the gauge shows his Groove, lit when a move now would be on the beat', near(g.ability.def.gauge(g).k, 1 / B.MAX) && g.ability.def.gauge(g).live === judge(g).on);

  // what Groove is worth: attack speed
  b.n = 0;
  const slow = g.attackSpeedMul();
  const soft = g.damageMul();
  b.n = B.MAX;
  check('each stack of Groove is attack speed', g.stats.groove > 0 && near(g.attackSpeedMul() / slow, 1 + g.stats.groove * B.MAX) && near(g.damageMul(), soft));
  const ch = CHARACTERS.find((c) => c.id === 'ruckus');
  const at = (character, level) => computeStats({ character, level, tomes: [], boons: {}, items: [] });
  check('more of it with every level', near(at(ch, 11).groove - at(ch, 1).groove, 10 * ch.perLevel.groove, 1e-9));
  const lo = heroAs(ch, 'clash');
  check('the Percussionist’s Groove is damage and not speed, and grows the same way', at(lo, 1).groove === 0 && at(lo, 1).swing > 0 && near(at(lo, 11).swing - at(lo, 1).swing, 10 * lo.perLevel.swing, 1e-9) && at(lo, 11).groove === 0);
}
{
  const g = await makeGame({ seed: 7, hero: 'ruckus' });
  check('the loadout is his to pick', g.setLoadout('ruckus', 'clash'));
  g.startRun('ruckus');
  const b = bandOf(g);
  b.n = 0;
  const soft = g.damageMul();
  const slow = g.attackSpeedMul();
  b.n = B.MAX;
  check('a run as the Percussionist starts with Cymbals, and his Groove hits harder', g.run.weapons[0].def.id === 'cymbals' && near(g.damageMul() / soft, 1 + g.stats.swing * B.MAX) && near(g.attackSpeedMul(), slow));
}
{
  // anyone else: the clock runs, and nothing hears it
  const g = await play('dusty');
  step(g, 2);
  foe(g, 2, 0);
  toBeat(g);
  g.input.keys.add('jump');
  step(g, Math.ceil(5 / FRAME));
  const b = bandOf(g);
  check('another hero hops to no beat', b.hits === 0 && b.misses === 0 && b.n === 0 && g.noteStat.dealt === 0 && !g.hits.length && beatNo(g) > 8);
}

// ---------------------------------------------------------------- Drum Solo
{
  const g = await play();
  step(g, 2);
  const b = bandOf(g);
  const close = foe(g, 2, 0);
  const far = foe(g, 0, -(noteReach(g) * B.SOLO_R + 4));
  b.n = 5;
  toBeat(g, 0.5);
  g.input.edges.add('ability');
  step(g);
  const len = B.SOLO * g.stats.duration;
  check('Drum Solo, started off the beat, lasts its plain length', Math.abs(b.solo - len) < 0.05 && g.ability.cd > 0, `${b.solo.toFixed(2)} s`);
  // a dash between beats, in the middle of it
  beats(g, 3);
  toBeat(g, 0.5);
  const miss0 = b.misses;
  g.input.edges.add('dash');
  step(g, 2);
  // (and back to where he stood, beside the enemy the drum is thumping)
  g.pc.teleport(0, 0, 0);
  g.pc.vel.x = g.pc.vel.z = 0;
  check('in it a move rings out a note in time or not, but earns no Groove', on(g, close, g.noteStat).length === 1 && b.misses === miss0 && b.n === 5);
  for (let i = 0; i < 1000 && b.solo > 0; i++) step(g);
  step(g, 2);
  const thumps = on(g, close, g.ability.stat);
  const want = len / periodOf(g);
  check('the drum thumps by itself on every beat, as the ability’s own damage', Math.abs(thumps.length - want) <= 1 && thumps.every((h) => h.dmg === thumps[0].dmg && h.dmg > 0) && !on(g, far).length, `${thumps.length} thumps in ${want.toFixed(1)} beats`);
  const gaps = thumps.slice(1).map((h, i) => h.t - thumps[i].t);
  check('a beat apart', gaps.every((d) => Math.abs(d - periodOf(g)) < 0.02));
  check('and the Groove does not fade while it plays', b.n === 5 && beatNo(g) > B.HOLD + B.FADE);
  beats(g, B.HOLD + 1);
  check('but does again after', b.n === 4, `${b.n}`);

  const s = await play();
  step(s, 2);
  toBeat(s);
  s.input.edges.add('ability');
  step(s);
  check('started on the beat it lasts longer', Math.abs(bandOf(s).solo - (B.SOLO + B.SOLO_ON) * s.stats.duration) < 0.05 && B.SOLO_ON > 0, `${bandOf(s).solo.toFixed(2)} s`);
}

// ---------------------------------------------------------------- Earworm
/** A run with `id` (evolved if `evo`) as the only weapon. */
async function armed(id, evo = false) {
  const g = await play();
  const w = makeWeapon(WEAPON_BY_ID[id]);
  if (evo) evolveWeapon(w, g.run);
  g.run.weapons.push(w);
  return [g, w];
}
/** Steps until the weapon's first blow lands, then stops it firing again. */
const firstBlow = (g, w) => {
  for (let i = 0; i < 300 && !g.hits.length; i++) step(g);
  w.t = 1e9;
};
{
  const [g, w] = await armed('earworm');
  // three in a row, each within passing distance of the next and no further; and one out of earshot
  const a = foe(g, 0, -6);
  const b2 = foe(g, 0, -9);
  const c = foe(g, 0, -12);
  const far = foe(g, 0, -45);
  firstBlow(g, w);
  const first = g.hits[0];
  const len = Math.round(w.s.beats * g.stats.duration);
  check('Earworm plays a note at the nearest enemy, and the tune sticks', first.e === a && first.w === w && first.dmg > 0 && w.songs.length === 1 && w.songs[0].list.length === 1 && w.songs[0].beats === len);
  const start = g.hits.length;
  const who = [];
  for (let i = 0; i < len + 2; i++) {
    const n = g.hits.length;
    beats(g);
    who.push(g.hits.slice(n).map((h) => (h.e === a ? 'a' : h.e === b2 ? 'b' : h.e === c ? 'c' : '?')).sort().join(''));
  }
  check('it hurts on every beat for as long as it lasts', who.slice(0, len).every((s) => s.includes('a')) && who.slice(len).every((s) => !s) && !w.songs.length, who.join(' '));
  check('once a bar everyone who has it passes it on to the nearest who has not', who[B.BAR - 2] === 'a' && who[B.BAR - 1] === 'ab' && who[2 * B.BAR - 2] === 'ab' && who[2 * B.BAR - 1] === 'abc', who.join(' '));
  check('each beat the same as the note, and never out of earshot', g.hits.slice(start).every((h) => h.w === w && near(h.dmg, first.dmg)) && !on(g, far).length);
}
for (const evo of [false, true]) {
  const [g, w] = await armed('earworm', evo);
  const a = foe(g, 0, -6);
  const left = foe(g, -2.5, -6);
  const right = foe(g, 2.5, -6);
  firstBlow(g, w);
  beats(g, B.BAR);
  const name = evo ? 'Chart Topper' : 'Earworm';
  if (evo) check('Earworm evolves with the Tome of Echoes', weaponName(w) === 'Chart Topper' && EVOLUTIONS.earworm.tome === 'echo');
  check(`${name} passes its song to ${evo ? 'two' : 'one'} at a time`, w.songs[0].list.length === (evo ? 3 : 2), `${w.songs[0].list.length} have it`);

  // its carrier dies: the song moves on
  const [g2, w2] = await armed('earworm', evo);
  const a2 = foe(g2, 0, -6);
  const by = foe(g2, 0, -8.5);
  firstBlow(g2, w2);
  const dmg = g2.hits[0].dmg;
  a2.hp = 1;
  beats(g2, 2);
  const s = w2.songs[0];
  check(`${name}: when its carrier dies the song moves on to whoever is nearest`, !a2.alive && s && s.list.length === 1 && s.list[0].e === by && on(g2, by, w2).some((h) => near(h.dmg, dmg)));
  const burst = on(g2, by, w2).filter((h) => h.dmg > dmg * 1.5);
  check(evo ? 'and the carrier goes off in a ring of sound' : 'and nothing more', burst.length === (evo ? 1 : 0), `${burst.length}`);
  void a;
  void left;
  void right;
}

// ---------------------------------------------------------------- Cymbals
for (const evo of [false, true]) {
  const [g, w] = await armed('cymbals', evo);
  step(g, 2);
  const name = evo ? 'Grand Finale' : 'Cymbals';
  // the one they close on, one just behind it, one a little further back and one a long way off
  const t = foe(g, 0, -8);
  const by = foe(g, 0, -10);
  const out = foe(g, 0, -11.6);
  const far = foe(g, 0, -17);
  for (let i = 0; i < 300 && !(w.pairs && w.pairs.length); i++) step(g);
  w.t = 1e9;
  const thrown = g.time;
  const T = periodOf(g);
  step(g, Math.ceil((5 * T) / FRAME));
  const mine = on(g, t, w);
  const crash = mine.find((h) => h.knock > 0);
  const cuts = mine.filter((h) => h.t <= crash.t && h.knock === 0);
  if (evo) check('Cymbals evolve with the Tome of Echoes', weaponName(w) === 'Grand Finale' && EVOLUTIONS.cymbals.tome === 'echo');
  check(`${name}: a pair closes on the nearest enemy and crashes two beats after it was thrown`, !!crash && Math.abs(crash.t - thrown - 2 * T) < 0.04, `${(crash.t - thrown).toFixed(3)} s`);
  check('each cymbal cuts it on the way in, for less than the crash', cuts.length === 2 && cuts.every((h) => h.dmg > crash.dmg * 0.2 && h.dmg < crash.dmg * 0.5));
  const byHits = on(g, by, w);
  check('the crash hurts what is close as hard, and nothing far off', byHits.length >= 1 && near(byHits[0].dmg, crash.dmg) && Math.abs(byHits[0].t - crash.t) < 1e-9 && !on(g, far).length);
  const rings = mine.filter((h) => h.t > crash.t);
  if (!evo) {
    check('and that is all', !rings.length && byHits.length === 1 && !on(g, out).length && !w.pairs.length);
  } else {
    const wide = on(g, out, w);
    check('the crash rings out twice more, a beat apart, for less', rings.length === 2 && rings.every((h) => h.dmg < crash.dmg && h.dmg > crash.dmg * 0.4) && Math.abs(rings[0].t - crash.t - T) < 0.03 && Math.abs(rings[1].t - rings[0].t - T) < 0.03);
    check('and wider: it reaches what the crash did not', wide.length === 2 && wide.every((h) => h.t > crash.t) && byHits.length === 3 && !w.pairs.length, `${wide.length}`);
  }
}

// ---------------------------------------------------------------- the Tome of Echoes
{
  const tome = TOME_BY_ID.echo;
  check('the Tome of Echoes gives the echo stat', !!tome && tome.stat === 'echo' && tome.per > 0);
  const land = async (echo, hp = 1e6) => {
    const g = await play();
    step(g, 2);
    const e = foe(g, 0, -5, hp);
    g.stats.echo = echo;
    const t0 = g.time;
    g.hitEnemy(e, 100, g.noteStat, 0, 0, 0);
    step(g, Math.ceil((4 * periodOf(g)) / FRAME));
    return { g, hits: on(g, e).map((h) => ({ dmg: h.dmg, at: (h.t - t0) / periodOf(g), w: h.w })) };
  };
  const none = await land(0);
  check('without it a blow lands once', none.hits.length === 1);
  const one = await land(1);
  const h1 = one.hits;
  check('with it the blow lands again a beat later, for less, as the same weapon’s', h1.length === 2 && near(h1[1].dmg, 100 * B.ECHO) && Math.abs(h1[1].at - 1) < 0.06 && h1[1].w === one.g.noteStat && B.ECHO < 1, JSON.stringify(h1.map((h) => [h.dmg, +h.at.toFixed(2)])));
  check('and an echo does not echo', h1.length === 2 && !one.g.echoes.length);
  const two = await land(2);
  const h2 = two.hits;
  check('past 100% it lands twice, a beat apart', h2.length === 3 && near(h2[2].dmg, 100 * B.ECHO) && Math.abs(h2[1].at - 1) < 0.06 && Math.abs(h2[2].at - 2) < 0.06, JSON.stringify(h2.map((h) => [h.dmg, +h.at.toFixed(2)])));
  const dead = await land(1, 50);
  check('an echo of the blow that killed is dropped', dead.hits.length === 1 && !dead.g.echoes.length);
}

// ---------------------------------------------------------------- a bot plays him
for (const lo of ['', 'clash']) {
  const g = await makeGame({ seed: 7, hero: 'ruckus' });
  g.setLoadout('ruckus', lo);
  g.startRun('ruckus');
  const r = new Bot(g, { immortal: true }).play(40).report();
  const b = bandOf(g);
  const name = lo ? 'the Percussionist' : 'Ruckus';
  check(`a bot plays ${name} for 40 s: nothing thrown, nothing drawn broken`, !r.errors.length && !r.drawFaults.length, JSON.stringify(r.errors[0] || r.drawFaults[0] || ''));
  check('his weapon hits, and the odd hop lands on the beat by luck', g.run.weapons[0].dealt > 0 && r.kills > 0 && b.hits > 0 && g.noteStat.dealt > 0, `${r.kills} kills, ${b.hits} on the beat, ${b.misses} off`);
}

done();
