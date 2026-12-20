// Headless checks of Kai surfing his ice (abilities.js: Cold Snap) in the whole game: sliding on
// it faster than 17.5 m/s, the frozen wave at the nose of his board throws what it reaches out of
// his way, too dazed to hit back, so he rides head on through a crowd unhurt; slower there is no
// wave, and the same crowd hurts him. The game is the real thing (Game's own methods, the enemies,
// their touch, the movement controller) on stand-ins for the page, the renderer and the sound: see
// tools/lib/headless.mjs. The wave's rules on their own are checked in systems.test.mjs.
// Run with: npm test   (or on its own: node tests/surf.test.mjs)

import { suite, makeGame } from '../tools/lib/headless.mjs';
import { World } from '../src/world.js';

const { check, done } = suite();

/**
 * Kai uses Cold Snap and slides at `speed` m/s down -z for three and a half seconds, on flat
 * ground, through a staggered line of eight enemies of `type`, with no weapon. They stand past
 * where Cold Snap's own wave breaks, so only the wave at the nose of his board meets them. What
 * came of it: how long that wave was up, how far off his line each enemy ended, and what he took.
 */
async function surf(speed, type) {
  const w = new World(3, 0);
  w.spawn = { x: 0, y: 0, z: 0 };
  const g = await makeGame({ world: w, hero: 'kai' });
  g.startRun('kai');
  g.cheats.noSpawn = true;
  g.run.weapons.length = 0; // the ice alone
  const foes = [];
  for (let i = 0; i < 8; i++) foes.push(g.enemies.spawn(type, ((i % 3) - 1) * 0.5, -26 - i * 5));
  g.ability.def.use(g, g.ability);
  g.input.keys.add('crouch');
  let hurt = 0;
  let wave = 0;
  for (let t = 0; t < 3.5; t += 1 / 60) {
    g.pc.vel.x = 0;
    g.pc.vel.z = -speed;
    const hp = g.hp;
    g.frameStep(1 / 60);
    hurt += Math.max(0, hp - g.hp);
    if (g.ability.bow) wave += 1 / 60;
  }
  return { wave, off: foes.map((e) => Math.abs(e.x - g.pc.pos.x)), hurt, past: g.pc.pos.z < -66 };
}

{
  const brutes = await surf(20, 'brute');
  check('at 20 m/s on his ice the wave rides at the nose of his board all the way down the line', brutes.past && brutes.wave > 3, `${brutes.wave.toFixed(2)} s`);
  check(
    'he rides head on through a line of brutes unhurt, each thrown out of his way',
    brutes.hurt === 0 && brutes.off.every((x) => x > 1.2),
    `${brutes.hurt.toFixed(1)} hurt, ended ${brutes.off.map((x) => x.toFixed(1)).join(' ')} m off his line`,
  );
  const shades = await surf(20, 'shade');
  check('and through shades flying straight at him', shades.hurt === 0, `${shades.hurt.toFixed(1)} hurt`);
  const slow = await surf(16, 'brute');
  check('at 16 m/s there is no wave, and the brutes get their blows in', slow.wave === 0 && slow.hurt > 0, `${slow.hurt.toFixed(1)} hurt`);
}

done();
