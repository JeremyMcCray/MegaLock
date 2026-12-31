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
import { roster, opening, closing, ask, places, outBy, PICTURES, RELEASED } from '../src/cine/roster.js';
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

// ---------------------------------------------------------------- the grid the Shorts end on, or open on

{
  const at = places();
  check('the grid has a place for every hero, once', at.length === ids.length && new Set(at.map((c) => c.ch.id)).size === ids.length);
  check('... and a picture', ids.every((id) => PICTURES[id]), `none for ${ids.filter((id) => !PICTURES[id]).join(' ')}`);
  check('... all of them on a phone, clear of the title laid over the bottom', at.every((c) => Math.abs(c.x) + 7.7 < 28 && c.y > -27), at.map((c) => `${c.x},${c.y}`).join(' '));
  check('those listed as out are heroes, none of them twice', RELEASED.every((id) => ids.includes(id)) && new Set(RELEASED).size === RELEASED.length, RELEASED.join(' '));
  check("a film's grid has in colour those that came out before it, and its own", RELEASED.every((id, i) => [...outBy(id)].join() === RELEASED.slice(0, i + 1).join()));
  const next = ids.find((id) => !RELEASED.includes(id));
  if (next) check('... and one not out yet has them all', [...outBy(next)].join() === [...RELEASED, next].join());
  let bad = '';
  for (const id of ids) {
    const film = { id, name: id, line: '-', tall: true, set: { floor: null }, shots: [{ len: 0.1 }], end: roster() };
    try {
      const { cine, step } = await makeShow(id, { film });
      let n = 0;
      while (step(1 / 30)) for (const op of cine.ink.ops) if (!op.pts.every((q) => q.every(Number.isFinite))) n++;
      if (n || !cine.over) bad += ` ${id}: ${n} shapes`;
    } catch (e) {
      bad += ` ${id}: ${e.message}`;
    }
  }
  check('any hero can be the one in the gold frill', !bad, bad);

  // opening on it: a film with a leap to and fro in front of the board, and the question later on
  const leap = (s, t, dt, g) => {
    g.stand(s.hero, 16 * Math.sin(t * 8), -10 + 10 * Math.abs(Math.sin(t * 9)));
    g.dip('zip', 2);
    g.watch(0, 0);
    g.zoom = 1 + 0.14 * Math.sin(t * 7);
  };
  const film = (o = {}, id = 'zip') => ({
    id,
    name: 'Somebody',
    line: '-',
    tall: true,
    set: { floor: null },
    open: opening({ len: 2, play: leap, ...o.open }),
    shots: [{ len: 11, start: (s) => s.hero.place(0, 0, 0), play: (s, t) => (s.cam.set([0, 1.5, 7], [0, 1, 0], 30), o.mute || ask(s, 20, t - (o.wait || 2))) }],
    score: (m) => m.hit('kick', 0),
    ...o.film,
  });
  bad = '';
  for (const id of ids) {
    try {
      const { cine, step } = await makeShow(id, { film: film({ film: { shots: [{ len: 0.1 }] } }, id) });
      const [shot] = cine.shots;
      if (!shot.opening || cine.cardAt !== -1 || cine.shots.length !== 2) bad += ` ${id}: ${cine.shots.length} shots`;
      if (cine.hero.visible === false) bad += ` ${id}: not out of its picture`;
      let n = 0;
      while (step(1 / 30)) for (const op of cine.ink.ops) if (!op.pts.every((q) => q.every(Number.isFinite))) n++;
      if (n || !cine.over) bad += ` ${id}: ${n} shapes`;
    } catch (e) {
      bad += ` ${id}: ${e.message}`;
    }
  }
  check('... and any hero can open a film on it, which then ends with no card', !bad, bad);

  // the board is cut round all the pictures at once: if two ran into each other it would come out with a corner missing
  bad = '';
  for (const id of ids)
    for (const d of [-9, -1, 1, 3, 9]) {
      const show = await makeShow('zip', { film: film({ open: { play: (s, t, dt, g) => g.dip(id, d) } }) });
      show.to(0.1);
      const at = show.cine.shots[0].view();
      for (const a of at) for (const b of at) if (a.row < b.row && Math.abs(a.x - b.x) < (a.w + b.w) / 2 && a.y - b.y < (a.h + b.h) / 2 + 0.1) bad += ` ${id} by ${d}: ${a.id} on ${b.id};`;
    }
  check('... and pictures pushed about never run into one another', !bad, bad.slice(0, 200));

  // with its lock still on in the first frame: grey and shut; then in colour and in the picture; then out of it
  {
    const show = await makeShow('zip', { film: film({ open: { unlock: 0.5, play: (s, t, dt, g) => (leap(s, t, dt, g), (g.free = t > 0.9)) } }) });
    const seen = [0.1, 0.7, 1.2].map((t) => (show.to(t), [show.cine.star.visible, show.cine.hero.visible].join()));
    check('... and one that starts locked up is in its picture until the film lets it out', seen.join(' ') === 'true,false true,false false,true', seen.join(' '));
  }

  const quick = { quick: true, skins: false };
  const faultsOf = async (o) => (await checkFilm('zip', { ...quick, film: film(o) })).faults.join('; ');
  const ok = await faultsOf();
  check('an opening with something going on, and the question after it, passes the check', !ok, ok);
  for (const [what, o, says] of [
    ['a grid that only stands there', { open: { play: undefined } }, /standing still/],
    ['a grid with its hero just stood in front of it', { open: { play: (s, t, dt, g) => g.stand(s.hero, 0, -10) } }, /standing still/],
    ['a grid where it is all over in half a second', { open: { play: (s, t, dt, g) => leap(s, Math.min(t, 0.5), dt, g) } }, /standing still/],
    ['a grid that stays too long', { open: { len: 3.8 } }, /opens on the grid for 3\.80 s/],
    ['a hero too small to find on a phone', { open: { play: (s, t, dt, g) => (leap(s, t, dt, g), g.stand(s.hero, 16 * Math.sin(t * 8), -10, 0.4)) } }, /of the frame's height/],
    ['a hero who is still locked up when people have gone', { open: { unlock: 0.4, play: (s, t, dt, g) => (leap(s, t, dt, g), (g.free = t > 1.5)) } }, /not out of its picture/],
    ['a first frame with some of the heroes out of it', { open: { play: (s, t, dt, g) => (leap(s, t, dt, g), (g.zoom *= 2.4)) } }, /not everybody is in the picture/],
    ['nobody to ask who is next', { mute: true }, /asks who is next/],
    ['the question gone before it can be read', { wait: 10.5 }, /asks who is next/],
    ['the question asked while the grid is still up', { open: { play: (s, t, dt, g) => (leap(s, t, dt, g), ask(s, 30, t)) } }, /hook them first/],
    ['the grid again at the end', { film: { end: roster() } }, /once is enough/],
  ]) {
    const said = await faultsOf(o);
    check(`the check will not have ${what}`, says.test(said), said || 'it passed');
  }

  // and coming home to it, for a film that goes round: `sway` draws all that moves, by the time to the join
  const sway = (s, t, dt, g) => {
    g.zoom = 1 + 0.14 * Math.sin(t * 7);
    if (g.free) g.stand(s.hero, 16 * Math.sin(t * 8), -10 + 10 * Math.abs(Math.sin(t * 9)));
  };
  const round = ({ first, last, ...o } = {}, id = 'zip') =>
    film({ ...o, open: { unlock: 0.4, play: (s, t, dt, g) => ((g.free = t > 0.7), sway(s, t, dt, g)), ...first }, film: { end: closing({ len: 2, play: (s, t, dt, g) => sway(s, t - 2, dt, g), ...last }), ...o.film } }, id);
  bad = '';
  for (const id of ids) {
    try {
      const { cine, step } = await makeShow(id, { film: round({ film: { shots: [{ len: 0.1 }], end: closing({ len: 2, home: 0.4, lock: 0.9 }) } }, id) });
      const home = cine.shots.at(-1);
      if (!home.closing || cine.shots.length !== 3) bad += ` ${id}: ${cine.shots.length} shots`;
      let n = 0;
      let seen = '';
      while (step(1 / 30)) {
        for (const op of cine.ink.ops) if (!op.pts.every((q) => q.every(Number.isFinite))) n++;
        if (cine.shot !== home) continue;
        const now = cine.hero.visible ? 'out ' : 'in ';
        if (!seen.endsWith(now) || !seen) seen += now;
      }
      if (n || !cine.over) bad += ` ${id}: ${n} shapes`;
      if (seen !== 'out in ') bad += ` ${id}: ${seen}`;
    } catch (e) {
      bad += ` ${id}: ${e.message}`;
    }
  }
  check('any hero can come home to the grid at the end, and is back in its picture', !bad, bad);

  // the same with a lock that is picked and hung back up: no flash either time
  {
    const show = await makeShow('zip', { film: round({ first: { quiet: true, rattle: false }, last: { quiet: true } }) });
    let worst = 0;
    for (let t = 0.05; t < show.length; t += 0.05) (show.to(t), (worst = Math.max(worst, show.cine.flashLog.length)));
    check('... with a lock that is picked and hung back up as well', show.cine.over || (show.cine.star.visible && !worst), `${worst} flashes`);
  }

  const goesRound = async (o) => (await checkFilm('zip', { ...quick, film: round(o) })).faults.join('; ');
  const whole = await goesRound();
  check('a film that opens on the grid and comes home to it passes the check', !whole, whole);
  for (const [what, o, says] of [
    ['a last frame that is not the first', { last: { play: (s, t, dt, g) => (g.zoom = 1.3) } }, /last frame is not its first/],
    ['a film that comes home to a grid it never opened on', { film: { open: null } }, /no grid to come home to/],
    ['a homecoming that goes on too long', { last: { len: 3.6, play: (s, t, dt, g) => sway(s, t - 3.6, dt, g) } }, /3\.60 s/],
  ]) {
    const said = await goesRound(o);
    check(`the check will not have ${what}`, says.test(said), said || 'it passed');
  }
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
