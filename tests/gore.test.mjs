// Headless checks of Tusk's charge (gore.js) in the whole game: Snik & Tusk going faster than
// 14 m/s gore whatever is in front of them, throw it aside and come through unhurt; slower, or as
// another hero, a charge does nothing. The game is the real thing (Game's own methods, the enemies,
// their touch, the movement controller) on stand-ins for the page, the renderer and the sound: see
// tools/lib/headless.mjs. The rules on their own, and the glow on the tusks, are checked in
// systems.test.mjs and art.test.mjs.
// Run with: npm test   (or on its own: node tests/gore.test.mjs)

import { suite, makeGame } from '../tools/lib/headless.mjs';
import { World } from '../src/world.js';
import { UI } from '../src/ui.js';

const { check, done } = suite();

/**
 * Hero `hero` held at `speed` m/s down -z for two and a half seconds, on flat ground, through a
 * column of eight enemies of `type` in a staggered line ahead of him, with nothing else to fight
 * with. What came of it: how many died, how many times each was gored, and what he took.
 */
async function charge(hero, speed, type) {
  const w = new World(3, 0);
  w.spawn = { x: 0, y: 0, z: 0 };
  const g = await makeGame({ world: w, hero });
  g.startRun(hero);
  g.cheats.noSpawn = true;
  g.run.weapons.length = 0; // the tusks alone
  const foes = [];
  for (let i = 0; i < 8; i++) foes.push(g.enemies.spawn(type, ((i % 3) - 1) * 0.5, -6 - i * 4));
  const gored = new Map(foes.map((e) => [e, 0]));
  const hit = g.hitEnemy.bind(g);
  g.hitEnemy = (e, dmg, wp, kx, kz, knock) => {
    if (wp === g.goreStat && gored.has(e)) gored.set(e, gored.get(e) + 1);
    return hit(e, dmg, wp, kx, kz, knock);
  };
  let hurt = 0;
  for (let t = 0; t < 2.5; t += 1 / 60) {
    g.pc.vel.x = 0;
    g.pc.vel.z = -speed;
    const hp = g.hp;
    g.frameStep(1 / 60);
    hurt += Math.max(0, hp - g.hp);
  }
  return { g, dead: foes.filter((e) => !e.alive).length, gores: [...gored.values()], hurt, past: g.pc.pos.z < -40 };
}

{
  const grubs = await charge('snik', 18, 'grub');
  check('at 18 m/s Tusk runs through a line of grubs, gores every one dead, and takes no hurt', grubs.past && grubs.dead === 8 && grubs.gores.every((n) => n === 1) && grubs.hurt === 0, `${grubs.dead} dead, gored ${grubs.gores.join(' ')}, ${grubs.hurt.toFixed(1)} hurt`);
  const table = UI.prototype.dmgRows.call({ g: grubs.g });
  check('what the tusks did shows in the damage table at the end of the run', grubs.g.goreStat.kills === 8 && /Tusks <span[^>]*>passive<\/span><\/td><td>\d+ dmg · 100%/.test(table), table.replace(/<[^>]+>/g, ' ').trim());
  const brutes = await charge('snik', 18, 'brute');
  check('a brute is too tough to kill in one, but each is gored once, thrown aside and too dazed to hit him', brutes.past && brutes.dead === 0 && brutes.gores.every((n) => n === 1) && brutes.hurt === 0, `gored ${brutes.gores.join(' ')}, ${brutes.hurt.toFixed(1)} hurt`);
  const slow = await charge('snik', 12, 'grub');
  check('at 12 m/s the tusks do nothing, and the grubs get their bites in', slow.dead === 0 && slow.gores.every((n) => n === 0) && slow.hurt > 0, `${slow.dead} dead, ${slow.hurt.toFixed(1)} hurt`);
  const other = await charge('shank', 18, 'grub');
  check('Shank at 18 m/s gores nothing', other.dead === 0 && other.gores.every((n) => n === 0) && other.g.goreStat.dealt === 0, `${other.dead} dead`);
}

done();
