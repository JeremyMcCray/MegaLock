// Does a hero film hold up? (tools/film.mjs check, tests/cine.test.mjs). Plays it through at
// several frame rates and looks at every frame: errors, numbers that are not numbers, where the
// hero is in the picture, how long it is, how often it flashes, what it asks to be played.

import fs from 'node:fs';
import * as THREE from 'three';
import { makeShow } from './filmshot.mjs';
import { SKINS } from '../../src/skins.js';

const AUDIO = fs.readFileSync(new URL('../../src/audio.js', import.meta.url), 'utf8');
/** Every sound audio.play() knows. */
export const SOUNDS = new Set([...AUDIO.slice(AUDIO.indexOf('const DEFS'), AUDIO.indexOf('export class')).matchAll(/^ {2}([a-z]+): [[{]/gm)].map((m) => m[1]));
/** The skins hero `id` has, besides its own look. */
export const skinsOf = (id) => ((SKINS && SKINS[id]) || []).map((s) => s.id);

/** Limits a film keeps to. Seconds, and flashes in any one second (more than three can hurt some people). */
export const LIMITS = { min: 11, max: 21, splash: [3.6, 6], flashes: 3 };

const _v = new THREE.Vector3();
/** Where a figure is on the screen: { x0, x1, y0, y1 } in halves of the screen (-1..1 is in view), null if it is behind the lens or hidden. */
export function onScreen(cine, a) {
  if (!a.visible) return null;
  const cam = cine.camera;
  cam.updateMatrixWorld(true);
  a.pm.group.updateMatrixWorld(true);
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const [joint, r] of [['body', 0.25], ['chest', 0.3], ['head', 0.35], ['foreL', 0.2], ['foreR', 0.2], ['shinL', 0.25], ['shinR', 0.25]]) {
    const j = a.rig[joint];
    if (!j) continue;
    _v.setFromMatrixPosition(j.matrixWorld);
    const d = _v.distanceTo(cam.position);
    _v.project(cam);
    if (_v.z > 1) continue; // behind the lens
    const ry = r / (d * Math.tan((cam.fov * Math.PI) / 360));
    const rx = ry / cam.aspect;
    b.x0 = Math.min(b.x0, _v.x - rx);
    b.x1 = Math.max(b.x1, _v.x + rx);
    b.y0 = Math.min(b.y0, _v.y - ry);
    b.y1 = Math.max(b.y1, _v.y + ry);
  }
  return b.x0 === Infinity ? null : b;
}
const seen = (b) => b && b.x1 > -1 && b.x0 < 1 && b.y1 > -1 && b.y0 < 1;

/** What the director calls its own on `s`, which a film must not use for things of its own... */
const TAKEN = await (async () => {
  const { cine } = await makeShow('zip', { film: { id: 'zip', name: 'Zip', line: '-', set: { floor: null }, shots: [{ len: 1 }] } });
  return new Set([...Object.keys(cine), ...Object.getOwnPropertyNames(Object.getPrototypeOf(cine))]);
})();
/** ... and what it leaves for a film to set. */
const YOURS = new Set(['slow', 'speed', 'fade', 'fadeTo', 'bars', 'barH', 'grade', 'flying']);

/** The first number in the film's state that is not one, or ''. */
function wrong(cine) {
  const bad = (o, ...ks) => ks.find((k) => !Number.isFinite(o[k]));
  const c = cine.camera;
  if (bad(c.position, 'x', 'y', 'z') || !Number.isFinite(c.quaternion.x + c.quaternion.w) || !Number.isFinite(c.fov)) return 'the lens';
  for (const a of cine.actors) {
    if (bad(a.pos, 'x', 'y', 'z') || !Number.isFinite(a.yaw)) return `${a.ch.name}'s place`;
    for (const k in a.rig) {
      const j = a.rig[k];
      if (j && j.isObject3D && (bad(j.position, 'x', 'y', 'z') || !Number.isFinite(j.quaternion.x + j.quaternion.w) || bad(j.scale, 'x', 'y', 'z'))) return `${a.ch.name}'s ${k}`;
    }
  }
  for (const m of cine.mobs.list) if (bad(m, 'x', 'y', 'z', 'yaw', 'pitch', 'roll', 'scale', 'phase')) return `a ${m.type}'s ${bad(m, 'x', 'y', 'z', 'yaw', 'pitch', 'roll', 'scale', 'phase')}`;
  for (const b of cine.bosses) if (bad(b, 'x', 'y', 'z', 'yaw', 'scale', 'armL', 'armR', 'lean', 'twist')) return `the boss's ${bad(b, 'x', 'y', 'z', 'yaw', 'scale', 'armL', 'armR', 'lean', 'twist')}`;
  for (const p of cine.props) if (bad(p.position, 'x', 'y', 'z') || bad(p.scale, 'x', 'y', 'z')) return 'a prop';
  for (const L of cine.layers.concat(cine.back)) for (const op of L.ops) if (!op.pts.every((q) => q.every(Number.isFinite)) || !Number.isFinite(op.alpha)) return 'the lettering';
  return '';
}

/** Play film `id` (or `o.film`) through. `o.quick` leaves out the steady 30 and 144 frames a second. Returns { lines (a table, for people), faults, notes }. */
export async function checkFilm(id, o = {}) {
  const lines = [];
  const notes = [];
  const faults = [];
  const fault = (s) => faults.length < 40 && !faults.includes(s) && faults.push(s);
  const play = async (dt, skin, each) => {
    let show;
    try {
      show = await makeShow(id, { skin, film: o.film });
    } catch (e) {
      fault(`does not start${skin ? ` in the skin ${skin}` : ''}: ${e.stack.split('\n').slice(0, 3).join(' ')}`);
      return null;
    }
    const { cine } = show;
    try {
      for (let i = 0; i < 4000 && !cine.over; i++) {
        const more = show.step(typeof dt === 'function' ? dt(i) : dt);
        if (!more) break;
        const w = wrong(cine);
        if (w) {
          fault(`shot ${cine.i} at ${cine.t.toFixed(2)} s: ${w} is not a number`);
          break;
        }
        if (each) each(show);
      }
    } catch (e) {
      fault(`shot ${cine.i} at ${cine.t.toFixed(2)} s (${typeof dt === 'number' ? Math.round(1 / dt) : 'uneven'} frames a second): ${e.stack.split('\n').slice(0, 3).join(' ')}`);
      cine.finish();
    }
    return show;
  };

  // at 60 frames a second, looking closely
  const rows = [];
  let count = 0;
  let cpu = 0;
  let frames = 0;
  let t0 = performance.now();
  const main = await play(1 / 60, '', ({ cine }) => {
    cpu += performance.now() - t0;
    frames++;
    const r = rows[cine.i] || (rows[cine.i] = { n: 0, seen: 0, tall: 0, off: 0, tris: 0, low: 0 });
    r.n++;
    const star = cine.shot.splash ? cine.star : cine.hero;
    const b = onScreen(cine, star);
    if (seen(b)) {
      r.seen++;
      r.tall = Math.max(r.tall, (b.y1 - b.y0) / 2);
      if (b.x0 < -1.02 || b.x1 > 1.02) r.off++;
    }
    if (!cine.flying && cine.cam.pos.y < cine.ground(cine.cam.pos.x, cine.cam.pos.z) + 0.02) r.low++;
    if (r.n % 12 === 1) {
      let tris = 0;
      cine.root.traverseVisible((q) => {
        if (!q.isMesh || !q.geometry.attributes.position) return;
        tris += ((q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) / 3) * (q.isInstancedMesh ? q.count : 1);
      });
      r.tris = Math.max(r.tris, tris);
    }
    count = cine.mobs.list.length;
    t0 = performance.now();
  });
  if (!main) return { lines, faults, notes };
  const { cine, game, film } = main;
  const hits = cine.flashLog.slice();

  lines.push(`${film.name.replace('\n', ' ')} / ${film.line} / ${film.title || cine.ch.title}: ${cine.length.toFixed(2)} s, ${cine.shots.length - 1} shots, ${film.bpm || 120} bpm, ${count} creatures, ${cine.score.notes.length} notes`);
  lines.push('shot  starts  lasts  hero in view  tallest  triangles (film only)');
  cine.shots.forEach((sh, i) => {
    const r = rows[i];
    if (!r) return fault(`shot ${i} was never reached`);
    lines.push(`${(sh.splash ? 'card' : String(i)).padEnd(6)}${cine.starts[i].toFixed(2).padStart(6)}${sh.secs.toFixed(2).padStart(7)}${`${Math.round((100 * r.seen) / r.n)}%`.padStart(14)}${`${Math.round(r.tall * 100)}%`.padStart(9)}${String(Math.round(r.tris)).padStart(11)}`);
    if (r.low) notes.push(`shot ${i}: the lens is asked to go under the ground in ${r.low} frames (it is held above it)`);
    if (r.tris > 900000) fault(`shot ${i}: ${Math.round(r.tris)} triangles is too many for slower machines (keep under 900,000)`);
    if (sh.splash && r.seen < r.n * 0.98) fault('the hero is not in the picture on the card');
    if (sh.splash && r.tall < (film.tall ? 0.28 : 0.5)) fault('the hero is too small on the card');
  });
  const inView = rows.slice(0, -1).reduce((n, r) => n + r.seen, 0) / Math.max(1, rows.slice(0, -1).reduce((n, r) => n + r.n, 0));
  if (inView < 0.4) fault(`the hero is in the picture for only ${Math.round(inView * 100)}% of the film before the card`);

  if (cine.length < LIMITS.min || cine.length > LIMITS.max) fault(`${cine.length.toFixed(1)} s long: films run ${LIMITS.min} to ${LIMITS.max} s`);
  const card = cine.shots[cine.shots.length - 1].secs;
  if (card < LIMITS.splash[0] || card > LIMITS.splash[1]) fault(`the card is up for ${card} s: ${LIMITS.splash[0]} to ${LIMITS.splash[1]} s gives time to read it`);
  hits.sort((a, b) => a - b);
  for (let i = 0; i + LIMITS.flashes < hits.length; i++) if (hits[i + LIMITS.flashes] - hits[i] < 1) fault(`more than ${LIMITS.flashes} flashes within a second, at ${hits[i].toFixed(2)} s: that can hurt people who are sensitive to it`);

  const code = o.film ? '' : fs.readFileSync(new URL(`../../src/cine/${id.includes('/') ? id : `films/${id}`}.js`, import.meta.url), 'utf8');
  for (const [, name] of code.matchAll(/(?<![\w.])s\.(\w+) = /g)) if (TAKEN.has(name) && !YOURS.has(name)) fault(`s.${name} = ...: the director keeps something of its own under that name (director.js: Cine); call it something else`);
  for (const [name] of game.sounds) if (!SOUNDS.has(name)) fault(`s.sfx('${name}'): the game has no such sound (${[...SOUNDS].join(' ')})`);
  if (film.name.toUpperCase().replace(/[^A-Z]/g, '').length < 3) fault('no name');
  if (!film.line) fault('no line under the name');
  if (!cine.score.notes.length) fault('no music');
  const late = cine.score.notes.filter((n) => n.t > cine.length);
  if (late.length) notes.push(`${late.length} notes start after the film has ended, the first at ${late[0].t.toFixed(2)} s`);
  const early = cine.score.notes.filter((n) => n.t < 0);
  if (early.length) fault(`${early.length} notes start before the film does`);
  // how many voices sound at once: past about forty the sound may stutter
  const ev = [];
  for (const n of cine.score.notes) ev.push([n.t, 1], [n.t + Math.max(0.3, n.dur), -1]);
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let v = 0;
  let most = 0;
  for (const [, d] of ev) most = Math.max(most, (v += d));
  lines.push(`music: at most ${most} voices at once; ${(cpu / Math.max(1, frames)).toFixed(2)} ms a frame to run`);
  if (most > 48) fault(`${most} notes sound at once: keep it under 48`);
  if (cpu / frames > 5) fault(`${(cpu / frames).toFixed(1)} ms a frame to run, before any drawing: keep it under 5`);

  // at other frame rates, and with the frames uneven, it must end the same way
  const uneven = [(i) => (i % 9 === 0 ? 0.05 : 0.011), 'uneven'];
  for (const [dt, name] of o.quick ? [uneven] : [[1 / 30, '30'], [1 / 144, '144'], uneven]) {
    const show = await play(dt, '');
    if (show && !faults.length && show.cine.cueLog.join() !== cine.cueLog.join()) fault(`at ${name} frames a second not all the cues came, or not in the same order`);
  }
  // in each of the hero's skins
  for (const skin of o.skins === false ? [] : skinsOf(film.id)) await play(1 / 20, skin);
  return { lines, faults, notes };
}
