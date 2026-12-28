// What tools/photo.mjs can take a picture of, built from the game's own code, and the poses a hero
// can be put in. A subject is named `kind:id`:
//
//   hero:zip           a hero in its own look          hero:kai/aloha   in a skin (skins.js)
//   hero:zip@wired     dressed for one of its loadouts (data.js: LOADOUTS), skin and all: hero:zip@wired/disco
//   gear:sixgun        a weapon's gear on its own      gear:sixgun+     evolved
//   enemy:brute        boss:mossback                   prop:chest       fx:gem
//
// build() returns { name, root, ground } where root is a three.js Object3D at the origin, facing +Z,
// feet on y = 0. Heroes take { pose, t, gear, set } (see POSES and photo.mjs --help).

import * as THREE from 'three';

/** Hero poses: the movement state and velocity the model is shown, as the game would show it. */
export const POSES = {
  idle: { state: 'RUN', speed: 0, about: 'standing still, breathing' },
  walk: { state: 'RUN', speed: 4, about: 'walking pace' },
  run: { state: 'RUN', speed: 8, about: 'running' },
  sprint: { state: 'RUN', speed: 14, about: 'flat out' },
  crouch: { state: 'CROUCH', speed: 0, about: 'crouched' },
  sneak: { state: 'CROUCH', speed: 3, about: 'crouch walk' },
  slide: { state: 'SLIDE', speed: 12, about: 'a slide' },
  dash: { state: 'DASH', speed: 20, about: 'a ground dash' },
  airdash: { state: 'AIR DASH', speed: 20, about: 'a dash in the air' },
  jump: { state: 'AIR', speed: 6, vy: 6, about: 'going up' },
  fall: { state: 'AIR', speed: 6, vy: -12, about: 'coming down' },
  slam: { state: 'AIR', speed: 0, vy: -25, slamming: true, about: 'a down dash' },
  wallslide: { state: 'WALL SLIDE', speed: 0, vy: -3, about: 'on a wall (the wall is at the model’s left)' },
  mantle: { state: 'AIR', speed: 1, vy: 3, mantle: true, about: 'climbing a ledge in front' },
  surf: { state: 'SURF', speed: 16, about: 'surfing a slope' },
  ride: { state: 'SLIDE', speed: 20, set: { ride: true }, about: 'Kai on his board, Snik on a galloping boar' },
  swing: { state: 'SWING', speed: 16, vy: 2, set: { line: { x: 0, y: 12, z: 9 } }, about: 'flying on an anchor line bitten in up ahead (Aaron)' },
  intro: { state: 'RUN', speed: 0, intro: true, about: 'the title-screen flourish, if the hero has one (use --t for how far in)' },
  swap: { state: 'RUN', speed: 0, swap: true, about: 'Hush spinning out of a swap to Natter (use --t for how far in: it is over by 0.5 s)' },
};

/** A stand-in for the movement controller: just what PlayerModel.update reads. */
function fakePc(p) {
  return {
    vel: { x: 0, y: p.vy || 0, z: p.speed || 0 },
    state: p.state,
    slamming: !!p.slamming,
    mantle: p.mantle ? { nx: 0, nz: 1 } : null,
    groundN: { x: 0, y: 1, z: 0 },
    wallNx: 1,
    wallNz: 0,
  };
}

/**
 * Put a PlayerModel in a pose: run its update for `t` seconds of the pose (default 1.5, long
 * enough for every spring to settle), then turn it back to face +Z at the origin.
 * Returns the model. `step` is called once more per extra frame when animating (see photo.mjs).
 */
export function posePlayer(pm, poseId = 'idle', t = 1.5, set = {}, quiet = false) {
  const p = POSES[poseId];
  if (!p) throw new Error(`no pose "${poseId}": ${Object.keys(POSES).join(', ')}`);
  Object.assign(pm, p.set || {}, set);
  const pc = fakePc(p);
  if (p.intro && !pm.playIntro() && !quiet) console.warn(`  (this hero has no intro; shown idle)`);
  if (p.swap) pm.swapped();
  const dt = 1 / 60;
  const frames = Math.max(1, Math.round(t / dt));
  for (let i = 0; i < frames; i++) pm.update(dt, pc, 0, 0, 0, Math.PI);
  return facing(pm, pc);
}

/** Step an already posed model on by `dt` seconds (for animation strips). */
export function advance(pm, poseId, dt, set = {}) {
  const pc = fakePc(POSES[poseId]);
  Object.assign(pm, POSES[poseId].set || {}, set);
  const n = Math.max(1, Math.round(dt * 60));
  for (let i = 0; i < n; i++) pm.update(dt / n, pc, 0, 0, 0, Math.PI);
  return facing(pm, pc);
}

function facing(pm) {
  // update() turns the group to the hero's yaw (+ PI); take that off so it faces +Z, keeping any
  // extra turn an intro adds
  pm.group.rotation.y -= pm.yaw + Math.PI;
  pm.group.position.set(0, 0, 0);
  pm.group.updateMatrixWorld(true);
  return pm;
}

const listOf = async () => {
  const { CHARACTERS } = await import('../../src/data.js');
  const { SKINS } = await import('../../src/skins.js');
  const { GEAR_IDS } = await import('../../src/gear.js');
  const { ENEMY_TYPES, BOSSES } = await import('../../src/enemies.js');
  return {
    hero: CHARACTERS.map((c) => c.id),
    skin: CHARACTERS.flatMap((c) => (SKINS[c.id] || []).map((s) => `${c.id}/${s.id}`)),
    gear: GEAR_IDS.slice(),
    enemy: Object.keys(ENEMY_TYPES),
    boss: BOSSES.map((b) => b.id),
    prop: PROPS.slice(),
    fx: FX.slice(),
  };
};
export const listSubjects = listOf;

const PROPS = ['chest', 'charge', 'magnet', 'greed', 'challenge', 'idol', 'peddler', 'gate', 'pot', 'statue'];
// the batch's models (fx.js) worth a picture: the flat ground decals (zring, zdisc...) are left out
const FX = ['gem', 'coin', 'power', 'bullet', 'fire', 'pointer', 'axe', 'arrow', 'shank', 'shade', 'shadearm', 'glint', 'wolf', 'wolfpale', 'ox', 'nue', 'wax', 'scuff', 'wave', 'icicle', 'dart', 'anchor', 'cable', 'disc', 'mine', 'stone', 'orb', 'boulder', 'thorn', 'bolt', 'lance', 'dynamite', 'club', 'bubble', 'letter', 'trampoline', 'hoop', 'needle', 'pin', 'thread', 'note', 'cymbal'];

/** Expand a spec that names a group ('heroes', 'skins', 'enemies'...) or 'all:<kind>' into single subjects. */
export async function expand(spec) {
  const L = await listOf();
  const group = { heroes: 'hero', skins: 'skin', gear: 'gear', enemies: 'enemy', bosses: 'boss', props: 'prop', fx: 'fx' }[spec];
  if (group === 'skin') return [...L.hero.map((h) => `hero:${h}`), ...L.skin.map((s) => `hero:${s}`)].sort();
  if (group) return L[group].map((id) => `${group}:${id}`);
  return [spec];
}

/**
 * Build a subject. opts: { pose, t, gear: [ids, + for evolved] | 'all' | 'all+', set: {field: value}, rough }.
 */
export async function build(spec, opts = {}) {
  const at = spec.indexOf(':');
  if (at < 0) throw new Error(`"${spec}": name a subject as kind:id, e.g. hero:zip, enemy:brute (see --list)`);
  const kind = spec.slice(0, at);
  const id = spec.slice(at + 1);
  const L = await listOf();
  const known = (k, v) => {
    if (!L[k].includes(v)) throw new Error(`no ${k} "${v}". There are: ${L[k].join(', ')}`);
  };

  if (kind === 'hero') {
    const { PlayerModel } = await import('../../src/playermodel.js');
    const { CHARACTERS, LOADOUTS, loadoutOf, heroAs } = await import('../../src/data.js');
    const [who, skin = ''] = id.split('/');
    const [hid, lo] = who.split('@');
    known('hero', hid);
    if (skin) known('skin', `${hid}/${skin}`);
    if (lo !== undefined && !loadoutOf(hid, lo)) throw new Error(`no loadout "${lo}" for ${hid}. There are: ${(LOADOUTS[hid] || []).map((l) => `${hid}@${l.id}`).join(', ') || 'none'}`);
    const ch = heroAs(CHARACTERS.find((c) => c.id === hid), lo);
    const pm = new PlayerModel(new THREE.Group());
    pm.setCharacter(ch, skin);
    if (opts.gear && opts.gear.length) pm.wear(await gearList(opts.gear));
    posePlayer(pm, opts.pose || 'idle', opts.t === undefined ? 1.5 : opts.t, opts.set);
    return { name: `${id.replace('@', ' as ')}${opts.pose && opts.pose !== 'idle' ? ' ' + opts.pose : ''}`, root: pm.group, ground: true, model: pm };
  }
  if (kind === 'gear') {
    // the pieces alone, where they hang on Zip (or opts.on), with the figure taken away: parts made to
    // sit inside the body (a belt's loop, a strap) show too. hero:<id> --gear <id> shows it worn.
    const { PlayerModel } = await import('../../src/playermodel.js');
    const { CHARACTERS } = await import('../../src/data.js');
    const evo = id.endsWith('+');
    const gid = id.replace('+', '');
    known('gear', gid);
    const pm = new PlayerModel(new THREE.Group());
    pm.setCharacter(CHARACTERS.find((c) => c.id === (opts.on || 'zip')));
    pm.held = [];
    pm.wear([{ id: gid, evo }]);
    posePlayer(pm, 'idle', 0.2);
    const root = new THREE.Group();
    for (const p of pm.gear) {
      p.obj.updateMatrixWorld(true);
      p.obj.traverseVisible((o) => {
        if (!o.isMesh) return;
        const m = new THREE.Mesh(o.geometry, o.material);
        m.applyMatrix4(o.matrixWorld);
        root.add(m);
      });
    }
    return { name: id, root, ground: false };
  }
  if (kind === 'enemy') {
    const { buildGeo, ENEMY_TYPES } = await import('../../src/enemies.js');
    known('enemy', id);
    const g = buildGeo(id, opts.rough);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
    return { name: id, root, ground: true, def: ENEMY_TYPES[id] };
  }
  if (kind === 'boss') {
    const { makeBossRig, BOSSES } = await import('../../src/enemies.js');
    known('boss', id);
    const rig = makeBossRig(BOSSES.find((b) => b.id === id));
    return { name: id, root: rig.group, ground: true };
  }
  if (kind === 'prop') {
    const { geoFor } = await import('../../src/objects.js');
    known('prop', id);
    const g = geoFor(id);
    const root = new THREE.Group();
    const vc = () => new THREE.MeshLambertMaterial({ vertexColors: true });
    root.add(new THREE.Mesh(g.base, vc()));
    if (g.float) {
      const m = new THREE.Mesh(g.float, new THREE.MeshBasicMaterial({ vertexColors: true }));
      m.position.set(0, g.floatY, g.floatZ || 0);
      root.add(m);
    }
    if (g.runes) root.add(new THREE.Mesh(g.runes, new THREE.MeshBasicMaterial({ color: 0xff4d5e })));
    return { name: id, root, ground: true };
  }
  if (kind === 'fx') {
    const { Batch } = await import('../../src/fx.js');
    known('fx', id);
    const b = new Batch(new THREE.Group());
    const k = b.kinds[id];
    const root = new THREE.Group();
    // the batch colours most of its models per copy (a gem's colour is its value), so one whose own
    // colours are pale on average (or that has none) is shown in a stand-in blue
    const geo = k.mesh.geometry;
    const C = geo.attributes.color;
    const white = !C || C.array.reduce((a, v) => a + v, 0) / C.array.length > 0.7;
    const look = { vertexColors: !!C, color: white ? 0x8fb4e0 : 0xffffff };
    root.add(new THREE.Mesh(geo, k.mesh.material.isMeshBasicMaterial ? new THREE.MeshBasicMaterial(look) : new THREE.MeshLambertMaterial(look)));
    return { name: id, root, ground: false };
  }
  throw new Error(`unknown kind "${kind}": hero, gear, enemy, boss, prop, fx`);
}

async function gearList(gear) {
  const { GEAR_IDS } = await import('../../src/gear.js');
  const ids = gear === 'all' || gear === 'all+' ? GEAR_IDS.map((g) => g + (gear === 'all+' ? '+' : '')) : gear;
  return ids.map((s) => ({ id: s.replace('+', ''), evo: s.endsWith('+') }));
}
