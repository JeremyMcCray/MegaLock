// Draws the game's models to PNG contact sheets without a browser or a graphics card: a small
// software rasteriser with the game's cel bands and an ink line, so shapes can be judged from node.
// For single pictures on a blank background, poses and turntables, use tools/photo.mjs.
//   node tools/modelshots.mjs [group ...] [--out dir] [--size px] [--yaw deg] [--only id,id] [--rough n] [--gear id,id+|all|all+]
// Groups: heroes skins gear enemies bosses trees scatter props fx (default: all but skins and gear).
// One core, a few seconds. Sheets go to <temp dir>/megalock_models unless --out is given.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { render, gather, frameOf, boundsOf, writePng, sheet as tile } from './lib/raster.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const OUT = opt('out', path.join(os.tmpdir(), 'megalock_models'));
const SIZE = +opt('size', 320);
const YAW = (+opt('yaw', 28) * Math.PI) / 180;
const ROUGH = +opt('rough', 0) || undefined; // enemies: grid coarseness (default: as in play; 1.8 = the Minimal models)
const onlyArg = opt('only', '');
const GEAR = opt('gear', ''); // heroes: weapons to dress them in, e.g. sixgun,stormrod+ (+ is evolved), or 'all'
const ONLY = onlyArg ? onlyArg.split(',') : null;
const groups = args.length ? args : ['heroes', 'enemies', 'bosses', 'trees', 'scatter', 'props', 'fx'];
fs.mkdirSync(OUT, { recursive: true });

// The rasteriser and the PNG writer are shared with tools/photo.mjs (tools/lib/raster.mjs). Here
// they keep the old contact-sheet look: a green backdrop, framed by the half-diagonal of the box.
const raster = (items, size, yaw, pitch = 0.3) => render(items, { size, yaw, pitch, bg: 'green', frame: frameOf(boundsOf(items)) });

const stats = (items) => items.reduce((n, it) => n + (it.geometry.index ? it.geometry.index.count : it.geometry.attributes.position.count) / 3, 0);

/** tiles: [{ name, items, yaw?, pitch? }] -> one sheet, `cols` across, each tile labelled. */
function sheet(file, tiles, cols = 4) {
  const pics = tiles.map((t, i) => {
    const t0 = Date.now();
    const img = raster(t.items, SIZE, t.yaw === undefined ? YAW : t.yaw, t.pitch);
    console.log(`  ${String(i + 1).padStart(2)} ${t.name.padEnd(18)} ${String(Math.round(stats(t.items))).padStart(6)} tris  ${Date.now() - t0} ms`);
    return { img, label: t.name };
  });
  console.log('->', writePng(path.join(OUT, file), tile(pics, cols, '#282828')));
}

// ------------------------------------------------------------------ what to draw

const timed = async (label, fn) => {
  const t0 = Date.now();
  const r = await fn();
  console.log(`${label}: built in ${Date.now() - t0} ms`);
  return r;
};

for (const grp of groups) {
  console.log(grp);
  if (grp === 'heroes') {
    const { PlayerModel } = await import('../src/playermodel.js');
    const { CHARACTERS } = await import('../src/data.js');
    const tiles = [];
    for (const ch of CHARACTERS) {
      if (ONLY && !ONLY.includes(ch.id)) continue;
      const scene = new THREE.Group();
      const pm = await timed(ch.id, async () => {
        const m = new PlayerModel(scene);
        m.setCharacter(ch);
        if (GEAR) {
          const { GEAR_IDS } = await import('../src/gear.js');
          const ids = GEAR === 'all' || GEAR === 'all+' ? GEAR_IDS.map((id) => id + (GEAR === 'all+' ? '+' : '')) : GEAR.split(',');
          m.wear(ids.map((s) => ({ id: s.replace('+', ''), evo: s.endsWith('+') })));
        }
        return m;
      });
      tiles.push({ name: ch.id, items: gather(pm.group), pitch: 0.12 });
      tiles.push({ name: ch.id + ' back', items: gather(pm.group), yaw: Math.PI - 0.6, pitch: 0.2 });
    }
    sheet('heroes.png', tiles, 4);
  } else if (grp === 'skins') {
    // each hero in its own look and then in each of its skins, front and back (--gear dresses them too)
    const { PlayerModel } = await import('../src/playermodel.js');
    const { CHARACTERS } = await import('../src/data.js');
    const { SKINS } = await import('../src/skins.js');
    const { GEAR_IDS } = await import('../src/gear.js');
    const tiles = [];
    for (const ch of CHARACTERS) {
      if (ONLY && !ONLY.includes(ch.id)) continue;
      for (const skin of ['', ...(SKINS[ch.id] || []).map((s) => s.id)]) {
        const m = new PlayerModel(new THREE.Group());
        m.setCharacter(ch, skin);
        if (GEAR) {
          const ids = GEAR === 'all' || GEAR === 'all+' ? GEAR_IDS.map((id) => id + (GEAR === 'all+' ? '+' : '')) : GEAR.split(',');
          m.wear(ids.map((s) => ({ id: s.replace('+', ''), evo: s.endsWith('+') })));
        }
        const name = skin ? `${ch.id}/${skin}` : ch.id;
        tiles.push({ name, items: gather(m.group), pitch: 0.12 });
        tiles.push({ name: name + ' back', items: gather(m.group), yaw: Math.PI - 0.6, pitch: 0.2 });
      }
    }
    sheet('skins.png', tiles, 4);
  } else if (grp === 'gear') {
    // each weapon worn on its own, front and back, plain and evolved; --only picks the heroes to take turns
    const { PlayerModel } = await import('../src/playermodel.js');
    const { CHARACTERS } = await import('../src/data.js');
    const { GEAR_IDS } = await import('../src/gear.js');
    const heroes = CHARACTERS.filter((c) => !ONLY || ONLY.includes(c.id));
    const tiles = [];
    GEAR_IDS.forEach((id, i) => {
      const ch = heroes[i % heroes.length];
      for (const evo of [false, true]) {
        const m = new PlayerModel(new THREE.Group());
        m.setCharacter(ch);
        m.held = [];
        m.wear([{ id, evo }]);
        const name = `${id}${evo ? '+' : ''} ${ch.id}`;
        tiles.push({ name, items: gather(m.group), pitch: 0.12 });
        tiles.push({ name: name + ' back', items: gather(m.group), yaw: Math.PI - 0.6, pitch: 0.2 });
      }
    });
    sheet('gear.png', tiles, 4);
  } else if (grp === 'enemies') {
    const { buildGeo, ENEMY_TYPES } = await import('../src/enemies.js');
    const tiles = [];
    for (const id in ENEMY_TYPES) {
      const g = await timed(id, () => buildGeo(id, ROUGH));
      tiles.push({ name: id, items: [{ geometry: g }] });
      tiles.push({ name: id + ' side', items: [{ geometry: g }], yaw: 1.45, pitch: 0.15 });
    }
    sheet('enemies.png', tiles, 4);
  } else if (grp === 'bosses') {
    const { makeBossRig, BOSSES } = await import('../src/enemies.js');
    const tiles = [];
    for (const def of BOSSES) {
      const rig = await timed(def.id, () => makeBossRig(def));
      tiles.push({ name: def.id, items: gather(rig.group), pitch: 0.1 });
      tiles.push({ name: def.id + ' side', items: gather(rig.group), yaw: 1.3, pitch: 0.15 });
    }
    sheet('bosses.png', tiles, 2);
  } else if (grp === 'trees') {
    const { treeModels, rockModel } = await import('../src/scene.js');
    const { LOOKS } = await import('../src/look.js');
    const { mulberry32 } = await import('../src/util.js');
    const tiles = [];
    for (const id in LOOKS) {
      const rnd = mulberry32(47);
      const models = await timed(id, () => treeModels(LOOKS[id].trees, rnd));
      models.forEach((m, v) => {
        const H = 6;
        const w = 2.6;
        const items = [
          { geometry: m.trunk, matrix: new THREE.Matrix4().makeScale(1, H, 1) },
          { geometry: m.canopy, matrix: new THREE.Matrix4().compose(new THREE.Vector3(m.lean, H, 0), new THREE.Quaternion(), new THREE.Vector3(w, w * 0.95, w)) },
        ];
        tiles.push({ name: `${id} tree ${v}`, items, pitch: 0.1 });
      });
    }
    if (rockModel) tiles.push({ name: 'rock', items: [{ geometry: rockModel(), matrix: new THREE.Matrix4().makeScale(3, 2, 2.4), color: [0.5, 0.5, 0.47] }] });
    sheet('trees.png', tiles, 3);
  } else if (grp === 'scatter') {
    const { scatterModel, padModel } = await import('../src/scene.js');
    const tiles = ['flower', 'fern', 'pebble', 'shrub', 'ember', 'shard'].map((k) => ({ name: k, items: [{ geometry: scatterModel(k), color: k === 'flower' ? [1, 0.5, 0.7] : k === 'pebble' ? [0.5, 0.5, 0.48] : [0.45, 0.7, 0.35] }] }));
    tiles.push({ name: 'pad', items: [{ geometry: padModel() }] });
    for (const t of tiles) console.log(t.name, t.items[0].geometry.index ? t.items[0].geometry.index.count / 3 : t.items[0].geometry.attributes.position.count / 3, 'tris');
    sheet('scatter.png', tiles, 4);
  } else if (grp === 'props') {
    const { geoFor } = await import('../src/objects.js');
    const tiles = [];
    for (const type of ['chest', 'charge', 'magnet', 'greed', 'challenge', 'idol', 'peddler', 'gate', 'pot', 'statue']) {
      const g = await timed(type, () => geoFor(type));
      const items = [{ geometry: g.base }];
      if (g.float) items.push({ geometry: g.float, matrix: new THREE.Matrix4().makeTranslation(0, g.floatY, g.floatZ || 0), unlit: true });
      if (g.runes) items.push({ geometry: g.runes, color: [1, 0.3, 0.37], unlit: true });
      tiles.push({ name: type, items, pitch: 0.2 });
    }
    sheet('props.png', tiles, 3);
  } else if (grp === 'fx') {
    const { Batch } = await import('../src/fx.js');
    const b = await timed('batch', () => new Batch(new THREE.Group()));
    const tiles = [];
    for (const k of ['gem', 'coin', 'power', 'bullet', 'fire', 'axe', 'arrow', 'shank', 'shade', 'wolf', 'wolfpale', 'ox', 'nue', 'wax', 'scuff', 'wave', 'icicle', 'dart', 'disc', 'mine', 'stone', 'seed', 'orb', 'boulder']) {
      const m = b.kinds[k].mesh;
      tiles.push({ name: k, items: [{ geometry: m.geometry, unlit: !!m.material.isMeshBasicMaterial }] });
    }
    sheet('fx.png', tiles, 5);
  }
}
