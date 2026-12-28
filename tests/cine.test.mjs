// The hero films (src/cine), without a browser. Every hero has one, and each is played through at
// a steady frame rate, an uneven one, and in every skin (tools/lib/filmcheck.mjs: errors, length,
// flashes, the hero in view, the music; `node tools/film.mjs check` tries more frame rates). Then the
// films in the whole game: they start from the title screen and nowhere else, a key or a click ends
// them at any moment, one that breaks lets go, and whatever happens the light, the lens, the scene
// and the effects are as they were.
// Run with: npm test   (or on its own: node tests/cine.test.mjs)

import fs from 'node:fs';
import * as THREE from 'three';
import { suite, makeGame, CHARACTERS } from '../tools/lib/headless.mjs';
import { standIn, makeShow } from '../tools/lib/filmshot.mjs';
import { checkFilm } from '../tools/lib/filmcheck.mjs';
import { FILMS } from '../src/cine/films/index.js';
import { SHARED, RING, setRing, ringCentre } from '../src/gfx.js';

const { check, done } = suite();
const ids = CHARACTERS.map((c) => c.id);

// ---------------------------------------------------------------- the films

check('every hero has a film, and every film a hero', ids.every((id) => FILMS[id]) && Object.keys(FILMS).every((id) => ids.includes(id)), `none for ${ids.filter((id) => !FILMS[id]).join(' ')}`);
for (const id in FILMS) check(`${id}: the film is listed under its own hero`, FILMS[id].id === id);
check('no two films close on the same line', new Set(Object.values(FILMS).map((f) => f.line)).size === Object.keys(FILMS).length);
for (const id in FILMS) {
  const { faults, lines } = await checkFilm(id, { quick: true });
  check(`${id}: the film holds up, with smooth frames and uneven, in every skin`, !faults.length, faults.length ? faults.slice(0, 4).join('; ') : lines[0]);
}

// ---------------------------------------------------------------- the tall ones, for YouTube Shorts

const talls = fs.readdirSync(new URL('../src/cine/shorts/', import.meta.url)).map((f) => f.replace(/\.js$/, ''));
const lines = new Set(Object.values(FILMS).map((f) => f.line));
for (const id of talls) {
  const film = (await import(`../src/cine/shorts/${id}.js`)).default;
  check(`shorts/${id}: a tall film of its own hero, with a line of its own`, film.tall && film.id === id && !lines.has(film.line), film.line);
  lines.add(film.line);
  const { faults, lines: table } = await checkFilm(`shorts/${id}`, { quick: true });
  check(`shorts/${id}: it holds up, with smooth frames and uneven, in every skin`, !faults.length, faults.length ? faults.slice(0, 4).join('; ') : table[0]);
  const { cine, step } = await makeShow(`shorts/${id}`, {});
  let dark = 0;
  do dark += cine.top.ops.filter((o) => o.color === 0x000000).length;
  while (step(1 / 10));
  check(`shorts/${id}: no bars, and no dark at either end: it goes round`, !dark, `${dark} times`);
}

// ---------------------------------------------------------------- in the game

/** A stand-in game that can show films: the real scene, light and effects, and a title screen that notes what it shows. */
async function theatre(o = {}) {
  globalThis.window = { matchMedia: () => ({ matches: false }) }; // playFilm asks whether the player wants less motion
  const g = await makeGame(o);
  Object.assign(g, standIn(320, 180), { film: null, screens: [], previews: [] });
  g.audio.unlock = () => {};
  g.ui.show = (id) => g.screens.push(id);
  g.previewCharacter = (id) => g.previews.push(id);
  // something of the game's in the scene, and something it has hidden
  g.scene.add(new THREE.Group(), Object.assign(new THREE.Group(), { visible: false }));
  return g;
}
const plain = (v) => (v && v.isTexture ? v.uuid : v && v.toArray ? v.toArray() : v && v.slice ? Array.from(v) : v);
/** Everything a film borrows, as one string. */
function state(g) {
  const shared = {};
  for (const k in SHARED) if (k !== 'uTime') shared[k] = plain(SHARED[k].value);
  const cam = g.camera;
  return JSON.stringify({
    shared,
    ring: RING,
    scene: g.scene.children.filter((o) => o.visible).map((o) => o.uuid),
    fx: g.post.fx,
    lens: [cam.near, cam.far, cam.up.toArray(), !!(cam.view && cam.view.enabled)],
    left: Object.values(g.fx.batch.kinds).map((k) => k.mesh.count),
    sparks: g.fx.pLife.filter((v) => v > 1e-5).length,
  });
}
const frame = 1 / 60;
const wait = (g, secs) => {
  for (let t = 0; t < secs; t += frame) g.step(frame);
};

{
  const g = await theatre();
  // the first film leaves its sky behind, hidden, for the next one: look at the state after that
  const before = state(g);
  check('a film starts from the title screen', g.playFilm('zip') && g.film && g.state === 'film' && g.screens.at(-1) === 'film');
  check('... and not twice at once', !g.playFilm('zip'));
  let n = 0;
  while (g.film && n++ < 60 * 40) g.step(frame);
  check('it ends by itself, back on the title screen with the chosen hero', g.state === 'title' && g.screens.at(-1) === 'title' && g.previews.at(-1) === 'zip', `${g.state} after ${(n / 60).toFixed(1)} s`);
  check('the light, the lens, the scene and the effects are as they were', state(g) === before);
  check('a run can be started afterwards', (g.startRun('zip'), g.state === 'play'));
  check('no film plays during a run', !g.playFilm('zip') && g.state === 'play');
}
{
  const g = await theatre();
  // as on Halo World, where the ground curves up overhead
  setRing(120, 700, 40);
  ringCentre(30);
  const before = state(g);
  let bad = '';
  let slow = '';
  Object.keys(FILMS).forEach((id, i) => {
    g.playFilm(id);
    wait(g, 0.6 + ((i * 2.37) % 12)); // a different moment in each
    const at = g.film ? g.film.T.toFixed(1) : 'the end';
    g.onKey('KeyX');
    wait(g, 0.4);
    if (g.film || g.state !== 'title') slow += ` ${id} at ${at}`;
    if (state(g) !== before) bad += ` ${id} at ${at}`;
  });
  check('any key ends any film, whenever it comes', !slow, slow);
  check('... and everything is put back, on a ring world as well', !bad, bad);
  setRing(0);
}
{
  const g = await theatre({ locked: true });
  const locked = ids.find((id) => !g.save.meta.heroes.includes(id));
  check('a locked hero has a film to watch too', locked && g.playFilm(locked), locked);
  wait(g, 0.15);
  g.onKey('Space');
  g.skipFilm();
  wait(g, 0.5);
  check('the press that starts a film does not end it', !!g.film);
  for (const k of ['F12', 'PrintScreen', 'AltLeft', 'MetaLeft', 'AudioVolumeUp']) g.onKey(k);
  wait(g, 0.5);
  check('taking a screenshot or turning the sound down does not end it', !!g.film);
  g.skipFilm();
  wait(g, 0.4);
  check('a click does', !g.film && g.state === 'title');
  g.versus.phase = 'lobby';
  check('no film plays while a match is being set up', !g.playFilm('zip'));
}
{
  // a film with a mistake in it must never take the game with it
  const say = console.error;
  const said = [];
  console.error = (e) => said.push(e);
  const real = FILMS.zip;
  const g = await theatre();
  const before = state(g);
  FILMS.zip = { ...real, build() { throw new Error('cannot be built'); } };
  check('a film that cannot be built is not played', !g.playFilm('zip') && g.state === 'title' && !g.film && said.length === 1);
  const same = state(g) === before;
  FILMS.zip = { ...real, shots: [{ len: 2, play(s, t) { if (t > 0.5) throw new Error('trips up'); } }] };
  g.playFilm('zip');
  wait(g, 1);
  check('one that breaks half way returns to the title screen', g.state === 'title' && !g.film && said.length === 2);
  check('... and both put everything back', same && state(g) === before);
  FILMS.zip = real;
  console.error = say;
}

// ---------------------------------------------------------------- less motion

const rough = [];
for (const id in FILMS) {
  const { cine, step } = await makeShow(id, { calm: true });
  let shake = 0;
  let flash = 0;
  let impact = 0;
  while (step(1 / 30)) {
    shake = Math.max(shake, cine.cam.trauma);
    impact = Math.max(impact, cine.impactT);
    for (const f of cine.flashes) flash = Math.max(flash, f.alpha);
  }
  if (shake > 0.26 || flash > 0.36 || impact) rough.push(`${id}: shake ${shake.toFixed(2)}, flash ${flash.toFixed(2)}, impact ${impact}`);
}
check('for a player who has asked for less motion, no film shakes or flashes hard', !rough.length, rough.join('; '));

done();
