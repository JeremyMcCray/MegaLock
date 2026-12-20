// Headless checks of the art: every model sculpts into sound geometry within its triangle
// budget, and every patched material finds the places in three.js's shaders that it rewrites and
// leaves balanced GLSL behind. This does not compile a shader (that takes a browser); it catches
// the mistakes that can be caught without one. Run with: npm test

import * as THREE from 'three';
import { suite } from '../tools/lib/suite.mjs';

// Note every material as gfx.js patches it. The hook is an ordinary assignment, so it is caught
// by a setter on the prototype; this has to be in place before the game's modules are loaded.
const patched = [];
Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
  configurable: true,
  get() {
    return () => {};
  },
  set(fn) {
    patched.push({ mat: this, fn });
    Object.defineProperty(this, 'onBeforeCompile', { value: fn, writable: true, configurable: true });
  },
});

const { SceneBuilder, treeModels, scatterModel, rockModel, padModel } = await import('../src/scene.js');
const { Batch } = await import('../src/fx.js');
const { Enemies, makeBossRig, buildGeo, BOSSES, ENEMY_TYPES } = await import('../src/enemies.js');
const { PlayerModel, PIPE } = await import('../src/playermodel.js');
const TUSK = await import('../src/tusk.js');
const { goring } = await import('../src/gore.js');
const { GEAR_IDS } = await import('../src/gear.js');
const { WEAPONS, WEAPON_BY_ID, makeWeapon, evolveWeapon, BOWS } = await import('../src/weapons.js');
const { geoFor } = await import('../src/objects.js');
const { CHARACTERS, CHARACTER_BY_ID, LOADOUTS, heroAs } = await import('../src/data.js');
const { SKINS } = await import('../src/skins.js');
const { LOOKS } = await import('../src/look.js');
const { mulberry32 } = await import('../src/util.js');

const { check, done } = suite();

// ---------------------------------------------------------------- geometry

/** What is wrong with a geometry, or '' if nothing is. */
function faults(g) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  if (!p || !p.count) return 'no vertices';
  if (!n) return 'no normals';
  for (const name in g.attributes) {
    const a = g.attributes[name];
    if (a.isInstancedBufferAttribute) continue;
    if (a.count !== p.count) return `${name} has ${a.count} entries for ${p.count} vertices`;
    for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) return `${name} holds a non-number`;
  }
  if (g.index) {
    for (let i = 0; i < g.index.count; i++) if (g.index.getX(i) >= p.count) return 'an index points past the last vertex';
  }
  // normals must be unit length wherever a triangle is actually drawn (a leaf's tip closes to a
  // point, and the sliver there has no direction to face)
  const count = g.index ? g.index.count : p.count;
  const at = (i) => (g.index ? g.index.getX(i) : i);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let flat = 0;
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(p, at(i));
    b.fromBufferAttribute(p, at(i + 1)).sub(a);
    c.fromBufferAttribute(p, at(i + 2)).sub(a);
    if (b.cross(c).lengthSq() < 1e-14) continue;
    for (let k = 0; k < 3; k++) {
      const v = at(i + k);
      if (Math.abs(Math.hypot(n.getX(v), n.getY(v), n.getZ(v)) - 1) > 0.02) flat++;
    }
  }
  if (flat) return `${flat} normals are not unit length`;
  return '';
}
const trisOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** Share of triangles whose winding agrees with their vertex normals (1 = all face outward). */
function outward(g) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const fn = new THREE.Vector3();
  const vn = new THREE.Vector3();
  let good = 0;
  let all = 0;
  const count = g.index ? g.index.count : p.count;
  const at = (i) => (g.index ? g.index.getX(i) : i);
  for (let i = 0; i < count; i += 3) {
    const i0 = at(i);
    const i1 = at(i + 1);
    const i2 = at(i + 2);
    a.fromBufferAttribute(p, i0);
    b.fromBufferAttribute(p, i1);
    c.fromBufferAttribute(p, i2);
    fn.subVectors(b, a).cross(c.sub(a));
    if (fn.lengthSq() < 1e-14) continue;
    vn.fromBufferAttribute(n, i0).add(b.fromBufferAttribute(n, i1)).add(c.fromBufferAttribute(n, i2));
    all++;
    if (fn.dot(vn) > 0) good++;
  }
  return all ? good / all : 1;
}

const scene = new THREE.Scene();

{
  const bad = [];
  const heavy = [];
  let most = 0;
  for (const id in ENEMY_TYPES) {
    for (const rough of [undefined, 1.8]) {
      const g = buildGeo(id, rough);
      const f = faults(g) || (g.attributes.aAnim ? '' : 'no animation weights') || (outward(g) < 0.995 ? `only ${(outward(g) * 100).toFixed(1)}% of faces look outward` : '');
      if (f) bad.push(`${id}${rough ? ' (rough)' : ''}: ${f}`);
      if (!rough) {
        most = Math.max(most, trisOf(g));
        if (trisOf(g) > 2200) heavy.push(`${id} ${trisOf(g)}`);
      }
    }
  }
  check('every creature sculpts into sound geometry, fine and rough', !bad.length, bad.join('; '));
  // hundreds are drawn at once, each one again for its ink line and for every shadow cascade
  check('no creature costs more than 2,200 triangles', !heavy.length, heavy.join(', ') || `heaviest ${most}`);
}

// every hero in its own look ('') and in each of its skins (skins.js)
const LOOKS_OF = (ch) => ['', ...(SKINS[ch.id] || []).map((s) => s.id)];
// A hero's triangles, worn gear and all. At most two heroes are drawn at once, so the budget is a
// tripwire for a runaway mesh, not a frame rate. Snik & Tusk are two figures in one, a goblin and
// the boar he rides, and are given far more room to be detailed in. (The user raised everyone
// else's from 3,000 to 10,000 on 2026-12-18.)
const HERO_TRIS = 10000;
const TRIS_OF = { snik: 50000 };
const budgetOf = (ch) => TRIS_OF[ch.id] || HERO_TRIS;

{
  // the heroes keep the faceted build they always had: no sculpting, no ink line, plain shading
  const bad = [];
  let most = 0;
  let heaviest = '';
  const over = [];
  for (const ch of CHARACTERS) {
    for (const skin of LOOKS_OF(ch)) {
      const who = skin ? `${ch.id}/${skin}` : ch.id;
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(ch, skin);
      let tris = 0;
      let bodies = 0;
      pm.group.traverse((o) => {
        if (!o.isMesh) return;
        if (o.userData.ink) bad.push(`${who}: has an ink line`);
        bodies++;
        tris += trisOf(o.geometry);
        const f = faults(o.geometry);
        if (f) bad.push(`${who}: ${f}`);
      });
      if (bodies < 10) bad.push(`${who}: only ${bodies} parts`);
      if (!pm.mat.isMeshLambertMaterial || !pm.mat.flatShading) bad.push(`${who}: not flat shaded`);
      if (tris > budgetOf(ch)) over.push(`${who} ${tris} of ${budgetOf(ch)}`);
      if (budgetOf(ch) === HERO_TRIS && tris > most) [most, heaviest] = [tris, who];
    }
  }
  check('every hero builds in its faceted style, without sculpting or ink, in every skin', !bad.length, bad.join('; '));
  check('no hero costs more than its triangle budget (10,000; Snik & Tusk 50,000), in any skin', !over.length, over.join('; ') || `heaviest at 10,000: ${heaviest} ${most}`);

  // Shank carries his jacket over his left shoulder and keeps that hand on it, whatever the rest of him does
  const posed = (id, state) => {
    const pm = new PlayerModel(new THREE.Group());
    pm.setCharacter(CHARACTERS.find((c) => c.id === id));
    const built = pm.rig.foreL.rotation.x;
    const pc = { vel: { x: 0, y: 0, z: -7 }, state, mantle: null, slamming: false };
    for (let i = 0; i < 90; i++) pm.update(1 / 60, pc, 0, 0, 0, 0);
    return { built, left: pm.rig.foreL.rotation.x, right: pm.rig.foreR.rotation.x, up: pm.rig.armL.rotation.x };
  };
  const run = posed('shank', 'RUN');
  const dash = posed('shank', 'DASH');
  const other = posed('zip', 'RUN');
  check('Shank is built with his left hand up on his jacket, and it stays there on the run and in a dash', run.built < -2.5 && run.left < -2.5 && dash.left < -2.5 && Math.abs(run.up - dash.up) < 0.01 && run.right > -2, `${run.built.toFixed(2)} built, ${run.left.toFixed(2)} running, ${dash.left.toFixed(2)} dashing`);
  check('the other heroes swing both arms', other.built === 0 && other.left > -2);

  // Megumi keeps his hands locked together in front of his chest, and lets go where he needs them
  {
    const fists = (id, state, speed = 0, frames = 90) => {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(CHARACTERS.find((c) => c.id === id));
      const pc = { vel: { x: 0, y: state === 'AIR' ? 3 : 0, z: -speed }, state, mantle: null, slamming: false, groundN: { x: 0, y: 1, z: 0 }, wallNx: 1, wallNz: 0 };
      for (let i = 0; i < frames; i++) pm.update(1 / 60, pc, 0, 0, 0, Math.PI);
      // facing +Z in the world: the model's own front
      pm.group.rotation.y = 0;
      pm.group.updateMatrixWorld(true);
      const r = pm.rig;
      const at = (fore) => fore.localToWorld(new THREE.Vector3(0, -0.29, 0));
      const chest = r.chest.localToWorld(new THREE.Vector3(0, 0.3, 0));
      const L = at(r.foreL);
      const R = at(r.foreR);
      return { gap: L.distanceTo(R), ahead: Math.min(L.z, R.z) - chest.z, height: (L.y + R.y) / 2 - chest.y, chestTip: r.chest.rotation.x, head: r.head.rotation.x };
    };
    const built = (() => {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(CHARACTERS.find((c) => c.id === 'megumi'));
      pm.group.updateMatrixWorld(true);
      return pm.rig.foreL.localToWorld(new THREE.Vector3(0, -0.29, 0)).distanceTo(pm.rig.foreR.localToWorld(new THREE.Vector3(0, -0.29, 0)));
    })();
    const stand = fists('megumi', 'RUN');
    const run = fists('megumi', 'RUN', 8);
    const air = fists('megumi', 'AIR', 6);
    const slide = fists('megumi', 'SLIDE', 12);
    const mantle = fists('megumi', 'MANTLE');
    const other = fists('zip', 'RUN');
    const together = (f) => f.gap < 0.16 && f.ahead > 0.15 && Math.abs(f.height) < 0.2;
    const fmt = (f) => `gap ${f.gap.toFixed(2)} ahead ${f.ahead.toFixed(2)} up ${f.height.toFixed(2)}`;
    check('Megumi is built with his hands together in the sign', built < 0.16, built.toFixed(3));
    check('he holds the sign in front of his chest standing, on the run and in the air', together(stand) && together(run) && together(air), [stand, run, air].map(fmt).join('; '));
    check('and lets it go to slide and to climb', slide.gap > 0.3 && mantle.gap > 0.3, `${slide.gap.toFixed(2)} sliding, ${mantle.gap.toFixed(2)} climbing`);
    check('he stands slouched, chin pushed forward', stand.chestTip > 0.2 && stand.head < 0, `chest ${stand.chestTip.toFixed(2)}, head ${stand.head.toFixed(2)}`);
    check('the other heroes keep their hands apart and stand straight', other.gap > 0.5 && other.chestTip === 0, fmt(other));
  }

  // Jinwoo as Shadow Hunter has no daggers: his soldiers do the fighting, and he stands with his
  // arms folded, letting go where he needs his hands
  {
    const classic = CHARACTER_BY_ID.jinwoo;
    const hunter = heroAs(classic, 'hunter');
    const arms = (ch, state, speed = 0) => {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(ch);
      const pc = { vel: { x: 0, y: state === 'AIR' ? 3 : 0, z: -speed }, state, mantle: null, slamming: false, groundN: { x: 0, y: 1, z: 0 }, wallNx: 1, wallNz: 0 };
      for (let i = 0; i < 90; i++) pm.update(1 / 60, pc, 0, 0, 0, Math.PI);
      // facing +Z in the world, the model's own front: its left is +X
      pm.group.rotation.y = 0;
      pm.group.updateMatrixWorld(true);
      const r = pm.rig;
      const chest = r.chest.localToWorld(new THREE.Vector3(0, 0.3, 0));
      const L = r.foreL.localToWorld(new THREE.Vector3(0, -0.29, 0));
      const R = r.foreR.localToWorld(new THREE.Vector3(0, -0.29, 0));
      const arm = r.foreR.children[0].geometry;
      arm.computeBoundingBox();
      return { L, R, ahead: Math.min(L.z, R.z) - chest.z, stretch: r.foreL.scale.y, blade: arm.boundingBox.max.z, pm };
    };
    const folded = (a) => a.L.x < -0.05 && a.R.x > 0.05 && a.L.y > a.R.y && a.ahead > 0.1;
    const apart = (a) => a.L.x > 0.2 && a.R.x < -0.2 && Math.abs(a.stretch - 1) < 0.01;
    const fmt = (a) => `left fist x ${a.L.x.toFixed(2)}, right ${a.R.x.toFixed(2)}, ahead ${a.ahead.toFixed(2)}`;
    const stand = arms(hunter, 'RUN');
    const run = arms(hunter, 'RUN', 8);
    const air = arms(hunter, 'AIR', 6);
    const slide = arms(hunter, 'SLIDE', 12);
    const mantle = arms(hunter, 'MANTLE');
    const own = arms(classic, 'RUN');
    check('Shadow Hunter has no dagger in his fists; Jinwoo in his own way does', stand.blade < 0.1 && own.blade > 0.3, `forearm reaches ${stand.blade.toFixed(2)} forward, ${own.blade.toFixed(2)} with the dagger`);
    check('he stands with his arms folded, left over right, and keeps them so on the run and in the air', folded(stand) && folded(run) && folded(air), [stand, run, air].map(fmt).join('; '));
    check('his forearms stretch to reach across while folded', stand.stretch > 1.2, stand.stretch.toFixed(2));
    check('and he lets go to slide and to climb, his forearms their own length again', apart(slide) && apart(mantle), `${fmt(slide)}; ${fmt(mantle)}`);
    check('Jinwoo in his own way keeps his arms apart, his forearms their own length', apart(own), fmt(own));
    stand.pm.wear(['soldiers', 'daggers']);
    own.pm.wear(['daggers']);
    check('daggers picked up in a run are worn in his boots, as he has none in hand', stand.pm.gear.some((p) => p.id === 'daggers') && !own.pm.gear.length);
  }

  // Scrawl carries his crayon in his right fist, tip out in front, and is drawn thin in the limbs
  {
    // every hero stood in the same pose: a moment into a run, turned to face the same way
    const pose = (id) => {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(CHARACTERS.find((c) => c.id === id));
      const pc = { vel: { x: 0, y: 0, z: 0 }, state: 'RUN', mantle: null, slamming: false };
      for (let i = 0; i < 30; i++) pm.update(1 / 60, pc, 0, 0, 0, Math.PI);
      pm.group.rotation.y = 0;
      pm.group.updateMatrixWorld(true);
      return pm;
    };
    const r = pose('scrawl').rig;
    const fist = r.foreR.localToWorld(new THREE.Vector3(0, -0.29, 0));
    const tip = r.crayon.localToWorld(new THREE.Vector3(0, 0, 0.4));
    const width = (o) => new THREE.Box3().setFromObject(o.children[0]).getSize(new THREE.Vector3()).x;
    const others = CHARACTERS.filter((c) => c.id !== 'scrawl').map((c) => pose(c.id));
    const thinnest = Math.min(...others.map((o) => width(o.rig.armL)));
    check('Scrawl holds his crayon in his right fist, its tip out in front of it', r.crayon && r.crayon.parent === r.foreR && tip.z - fist.z > 0.3, r.crayon ? `tip ${(tip.z - fist.z).toFixed(2)} ahead` : 'no crayon');
    check('no one else holds a crayon', others.every((o) => !o.rig.crayon));
    check('his arms are thin lines of ink, half the width of anyone else’s', width(r.armL) < thinnest * 0.7, `${width(r.armL).toFixed(3)} against ${thinnest.toFixed(3)}`);
  }

  // Snik rides Tusk: the boar stands square on all four hooves, trots under him and faces the way
  // he goes (backing up when that is toward the camera); Snik stays in the saddle with both fists
  // on the blowpipe at his lips, turned to aim, until Hog Launch throws him up, and lands back in it
  {
    const snik = CHARACTERS.find((c) => c.id === 'snik');
    const build = () => {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(snik);
      return pm;
    };
    const mover = (state, vx = 0, vz = 0) => ({ vel: { x: vx, y: 0, z: vz }, state, mantle: null, slamming: false, groundN: { x: 0, y: 1, z: 0 }, wallNx: 1, wallNz: 0 });
    const at = (pm, o, x = 0, y = 0, z = 0) => {
      pm.group.updateMatrixWorld(true);
      return o.localToWorld(new THREE.Vector3(x, y, z));
    };
    // how far each fist is from the blowpipe (the line from its mouthpiece to its muzzle)
    const grip = (pm) => {
      const r = pm.rig;
      const a = at(pm, r.head, ...PIPE.at);
      const b = at(pm, r.head, ...PIPE.to);
      const line = new THREE.Line3(a, b);
      const off = (f) => line.closestPointToPoint(at(pm, f, 0, -0.29, 0), true, new THREE.Vector3()).distanceTo(at(pm, f, 0, -0.29, 0));
      return Math.max(off(r.foreL), off(r.foreR));
    };
    const saddle = (pm) => at(pm, pm.rig.hog.hide, ...TUSK.SEAT);
    const hooves = (pm) => pm.rig.hog.legs.map((L) => at(pm, L.lower, 0, -(L.hind ? TUSK.LEGS.hind : TUSK.LEGS.front).lower, 0).y);

    const pm = build();
    const r = pm.rig;
    const other = new PlayerModel(new THREE.Group());
    other.setCharacter(CHARACTERS.find((c) => c.id === 'zip'));
    check('Snik rides a boar, and no one else does', pm.mount && r.hog && r.hog.legs.length === 4 && !other.mount && !other.rig.hog);
    const feet = hooves(pm);
    check('Tusk stands square, all four hooves on the ground', feet.every((y) => Math.abs(y) < 0.01), feet.map((y) => y.toFixed(3)).join(' '));
    const seat = saddle(pm);
    check('Snik sits in the saddle, his hips just over it', Math.abs(at(pm, r.body).y - seat.y - 0.055) < 0.02 && Math.abs(at(pm, r.body).z - seat.z) < 0.02, `${(at(pm, r.body).y - seat.y).toFixed(3)} over it`);
    check('the blowpipe is at his lips, and both fists hold it', r.pipe.parent === r.head && grip(pm) < 0.06, `${grip(pm).toFixed(3)} m off it`);
    const tall = new THREE.Box3().setFromObject(pm.group, true);
    const otherBox = new THREE.Box3().setFromObject(other.group, true);
    check('he is small: his hips are lower than a grown hero’s hips are high over the ground, sat on the boar', at(pm, r.body).y < 1.2 && r.body.scale.x < 0.75, `hips at ${at(pm, r.body).y.toFixed(2)}`);
    check('together they are about as tall as anyone else, and longer', tall.max.y < otherBox.max.y + 0.3 && tall.max.z - tall.min.z > 1.6, `${tall.max.y.toFixed(2)} tall, ${(tall.max.z - tall.min.z).toFixed(2)} long`);

    // trotting: every leg swings, he bobs, and Snik keeps his seat and his grip
    const run = build();
    const swing = [[], [], [], []];
    let off = 0;
    let grips = 0;
    for (let i = 0; i < 90; i++) {
      run.update(1 / 60, mover('RUN', 0, -8), 0, 0, 0, 0);
      run.rig.hog.legs.forEach((L, k) => swing[k].push(L.upper.rotation.x));
      if (i > 20) {
        off = Math.max(off, Math.abs(at(run, run.rig.body).y - saddle(run).y - 0.055));
        grips = Math.max(grips, grip(run));
      }
    }
    const span = swing.map((a) => Math.max(...a) - Math.min(...a));
    check('at a run all four of Tusk’s legs swing', span.every((v) => v > 0.6), span.map((v) => v.toFixed(2)).join(' '));
    check('and Snik stays in the saddle with both fists on the pipe', off < 0.1 && grips < 0.07, `${off.toFixed(3)} out of the saddle, ${grips.toFixed(3)} off the pipe`);

    // the boar faces the way he is going, and Snik turns in the saddle toward where the camera looks
    const side = build();
    for (let i = 0; i < 60; i++) side.update(1 / 60, mover('RUN', 7, 0), 0, 0, 0, 0);
    const facing = Math.atan2(Math.sin(side.yaw + Math.PI / 2), Math.cos(side.yaw + Math.PI / 2));
    check('running sideways, Tusk faces the way he runs and Snik turns in the saddle to the front', Math.abs(facing) < 0.1 && side.rig.chest.rotation.y > 0.5, `yaw ${side.yaw.toFixed(2)}, chest turned ${side.rig.chest.rotation.y.toFixed(2)}`);
    const back = build();
    for (let i = 0; i < 60; i++) back.update(1 / 60, mover('RUN', 0, 6), 0, 0, 0, 0);
    check('going back toward the camera, he backs up rather than turn round', back.backing && Math.abs(back.yaw) < 0.1, `yaw ${back.yaw.toFixed(2)}`);

    // charging (gore.js): faster than 14 m/s his tusks are alight and his head is down, exactly
    // when the game says he gores; the glow is gone again soon after he slows
    const hot = (pm) => pm.rig.hog.hot.visible && pm.goreMat.opacity > 0.5;
    const moves = [
      ['RUN', 0, -8],
      ['RUN', 0, -14],
      ['RUN', 0, -16],
      ['DASH', 0, -20],
      ['SLIDE', 12, -12],
      ['AIR', -18, 0],
      ['RUN', 0, 16],
      ['AIR', 0, 16],
    ];
    const disagree = [];
    let nod = 0;
    for (const [state, vx, vz] of moves) {
      const m = build();
      const mv = mover(state, vx, vz);
      for (let i = 0; i < 40; i++) m.update(1 / 60, mv, 0, 0, 0, 0);
      if (hot(m) !== goring(mv, 0)) disagree.push(`${state} ${vx},${vz}: ${hot(m) ? 'alight' : 'cold'}`);
      if (state === 'RUN' && vz === -16) nod = m.rig.hog.head.rotation.x;
    }
    check('Tusk’s tusks are alight exactly when the game says he gores', !disagree.length, disagree.join('; '));
    const trot = build();
    for (let i = 0; i < 40; i++) trot.update(1 / 60, mover('RUN', 0, -8), 0, 0, 0, 0);
    check('and he puts his head down to charge', nod > trot.rig.hog.head.rotation.x + 0.12, `nod ${nod.toFixed(2)} charging, ${trot.rig.hog.head.rotation.x.toFixed(2)} at a run`);
    const cool = build();
    for (let i = 0; i < 40; i++) cool.update(1 / 60, mover('DASH', 0, -20), 0, 0, 0, 0);
    for (let i = 0; i < 60; i++) cool.update(1 / 60, mover('RUN', 0, -8), 0, 0, 0, 0);
    check('a second after he slows, the glow is gone', !cool.rig.hog.hot.visible, `${cool.goreW.toFixed(3)} left`);

    // Hog Launch: thrown up out of the saddle as high as the game says, nose-down buck under him,
    // and back down into the saddle at the end
    const fly = build();
    const still = mover('RUN');
    for (let i = 0; i < 10; i++) fly.update(1 / 60, still, 0, 0, 0, 0);
    fly.perch = 3.8;
    let buck = 0;
    for (let i = 0; i < 60; i++) {
      fly.update(1 / 60, still, 0, 0, 0, 0);
      buck = Math.max(buck, fly.rig.hog.hide.rotation.x);
    }
    const high = at(fly, fly.rig.body).y - saddle(fly).y;
    check('Hog Launch throws Snik up over the boar, who bucks under him', high > 3.7 && buck > 0.3, `${high.toFixed(2)} m up, a buck of ${buck.toFixed(2)}`);
    const spin0 = fly.spin;
    for (let i = 0; i < 30; i++) fly.update(1 / 60, still, 0, 0, 0, 0);
    check('up there he spins round as he spits, still holding the pipe to his lips', fly.spin - spin0 > 1.5 && grip(fly) < 0.07, `${(fly.spin - spin0).toFixed(2)} rad, ${grip(fly).toFixed(3)} m off the pipe`);
    fly.perch = 0;
    for (let i = 0; i < 60; i++) fly.update(1 / 60, still, 0, 0, 0, 0);
    const turn = Math.atan2(Math.sin(fly.rig.body.rotation.y), Math.cos(fly.rig.body.rotation.y));
    check('and comes back down into the saddle facing forward', Math.abs(at(fly, fly.rig.body).y - saddle(fly).y - 0.055) < 0.03 && Math.abs(turn) < 0.05, `${(at(fly, fly.rig.body).y - saddle(fly).y).toFixed(3)} over it, turned ${turn.toFixed(2)}`);
  }

  // In their other loadout Snik carries Tusk (look.hoist): on his own feet, holding the boar up over
  // his head in both hands, Tusk with a crossbow in each forehoof, turned to aim where the camera
  // looks; a crossbow that shoots kicks back, and Hog Toss throws Tusk up and catches him again
  {
    const bearer = heroAs(CHARACTER_BY_ID.snik, 'bog');
    const build = () => {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(bearer);
      return pm;
    };
    const mover = (state, vx = 0, vz = 0) => ({ vel: { x: vx, y: 0, z: vz }, state, mantle: null, slamming: false, groundN: { x: 0, y: 1, z: 0 }, wallNx: 1, wallNz: 0 });
    const at = (pm, o, x = 0, y = 0, z = 0) => {
      pm.group.updateMatrixWorld(true);
      return o.localToWorld(new THREE.Vector3(x, y, z));
    };
    const belly = (pm) => at(pm, pm.rig.hog.hide, 0, -0.27, 0);
    const fists = (pm) => [pm.rig.foreL, pm.rig.foreR].map((f) => at(pm, f, 0, -0.29, 0));
    const muzzles = (pm) => pm.rig.hog.legs.filter((L) => L.bow).map((L) => at(pm, L.bow, ...TUSK.MUZZLE));
    const pm = build();
    const r = pm.rig;
    const box = new THREE.Box3().setFromObject(pm.group, true);
    const head = new THREE.Box3().setFromObject(r.head, true);
    check('Snik & Tusk’s other loadout carries the boar instead of riding him: no saddle to sit in, no blowpipe', pm.hoist && !pm.mount && r.hog && !r.pipe, `hoist ${pm.hoist}, mount ${pm.mount}`);
    check('Snik stands on his own feet', Math.abs(box.min.y) < 0.02, `lowest point ${box.min.y.toFixed(3)}`);
    const [fl, fr] = fists(pm);
    check('Tusk lies over his head, his belly just clear of it, and both fists are up under him', belly(pm).y > head.max.y - 0.03 && belly(pm).y < head.max.y + 0.12 && [fl, fr].every((f) => f.y > belly(pm).y - 0.1 && Math.abs(f.x) > 0.15 && Math.abs(f.x) < 0.4), `belly ${belly(pm).y.toFixed(2)}, head ${head.max.y.toFixed(2)}, fists ${fl.y.toFixed(2)} ${fr.y.toFixed(2)}`);
    const tall = new THREE.Box3().setFromObject(build().group, true);
    check('together they are no more than a head taller than they are mounted', tall.max.y < 2.5, `${tall.max.y.toFixed(2)} tall`);
    // the crossbows: one in each forehoof, pointing ahead, where the bolts leave from (weapons.js: BOWS)
    const mz = muzzles(pm);
    const near = mz.length === 2 && mz.every((m, i) => Math.abs(m.y - BOWS.up) < 0.08 && Math.abs(Math.abs(m.x) - BOWS.side) < 0.06 && Math.sign(m.x) === (i ? -1 : 1) && Math.abs(m.z - BOWS.ahead) < 0.1);
    check('Tusk holds a crossbow in each forehoof, the bolts on them where the game shoots them from', near, mz.map((m) => `${m.x.toFixed(2)},${m.y.toFixed(2)},${m.z.toFixed(2)}`).join(' '));
    const point = r.hog.legs.filter((L) => L.bow).map((L) => new THREE.Vector3(0, 0, 1).applyQuaternion(L.bow.getWorldQuaternion(new THREE.Quaternion())));
    const out = point.map((d) => (Math.atan2(d.x, d.z) * 180) / Math.PI);
    check('and they point ahead, turned 25° out to either side, level', out.length === 2 && Math.abs(out[0] - 25) < 2 && Math.abs(out[1] + 25) < 2 && point.every((d) => Math.abs(d.y) < 0.03), out.map((a) => a.toFixed(1) + '°').join(' '));
    // he turns to aim: flat out sideways Snik faces the way he runs, and Tusk turns to the camera
    const side = build();
    for (let i = 0; i < 60; i++) side.update(1 / 60, mover('RUN', 16, 0), 0, 0, 0, 0);
    const facing = Math.atan2(Math.sin(side.yaw + Math.PI / 2), Math.cos(side.yaw + Math.PI / 2));
    const aim = side.rig.hog.root.rotation.y;
    const off = Math.atan2(Math.sin(aim - (0 - side.yaw)), Math.cos(aim - (0 - side.yaw)));
    check('flat out sideways, Snik faces the way he runs and Tusk turns on his hands to the front', Math.abs(facing) < 0.1 && Math.abs(off) < 0.1, `yaw ${side.yaw.toFixed(2)}, Tusk ${aim.toFixed(2)}`);
    // and keeps his footing at a run, Tusk up on his hands the while
    const run = build();
    let lift = 0;
    let feet = Infinity;
    for (let i = 0; i < 90; i++) {
      run.update(1 / 60, mover('RUN', 0, -8), 0, 0, 0, 0);
      if (i > 20) {
        lift = Math.max(lift, Math.max(...fists(run).map((f) => Math.abs(f.y - belly(run).y))));
        feet = Math.min(feet, Math.min(at(run, run.rig.shinL, 0, -0.42, 0).y, at(run, run.rig.shinR, 0, -0.42, 0).y));
      }
    }
    check('at a run his hands stay on Tusk and his feet come down on the ground', lift < 0.2 && Math.abs(feet) < 0.1, `fists ${lift.toFixed(3)} off him, lowest foot ${feet.toFixed(3)}`);
    // a crossbow that shoots kicks its foreleg back, the other does not
    const kick = build();
    for (let i = 0; i < 20; i++) kick.update(1 / 60, mover('RUN'), 0, 0, 0, 0);
    kick.loosed({ fired: [1, 0] });
    kick.update(1 / 60, mover('RUN'), 0, 0, 0, 0);
    kick.update(1 / 60, mover('RUN'), 0, 0, 0, 0);
    const [left, right] = kick.rig.hog.legs;
    check('the crossbow that shoots kicks its foreleg back', left.upper.rotation.x > right.upper.rotation.x + 0.05, `${left.upper.rotation.x.toFixed(2)} against ${right.upper.rotation.x.toFixed(2)}`);
    // his tusks never light up: he is not charging anything up there
    const fast = build();
    for (let i = 0; i < 40; i++) fast.update(1 / 60, mover('RUN', 0, -16), 0, 0, 0, 0);
    check('held up, Tusk’s tusks stay cold however fast Snik runs', !fast.rig.hog.hot.visible);
    // Hog Toss: Tusk up as high as the game says, nose down, while Snik reaches after him; then back on his hands
    const toss = build();
    const still = mover('RUN');
    for (let i = 0; i < 10; i++) toss.update(1 / 60, still, 0, 0, 0, 0);
    const rest = belly(toss).y;
    toss.perch = 3.8;
    for (let i = 0; i < 60; i++) toss.update(1 / 60, still, 0, 0, 0, 0);
    const up = toss.rig.hog.root.position.y - fists(toss)[0].y;
    check('Hog Toss throws Tusk up off Snik’s hands, nose down at the horde', up > 3.7 && toss.rig.hog.root.rotation.x > 0.8, `${up.toFixed(2)} m up, nose down ${toss.rig.hog.root.rotation.x.toFixed(2)}`);
    toss.perch = 0;
    for (let i = 0; i < 60; i++) toss.update(1 / 60, still, 0, 0, 0, 0);
    check('and he comes back down onto them', Math.abs(belly(toss).y - rest) < 0.05 && Math.abs(toss.rig.hog.root.rotation.x) < 0.05, `${(belly(toss).y - rest).toFixed(3)} from where he was`);
  }

  // Kai carries his board under his right arm, and rides it on his ice and down the slopes he surfs
  {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const look = (ride, state, speed, frames, mantle = null, skin = '') => {
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(CHARACTERS.find((c) => c.id === 'kai'), skin);
      pm.ride = ride;
      const pc = { vel: { x: 0, y: 0, z: -speed }, state, mantle, slamming: false, groundN: { x: 0, y: 1, z: 0 }, wallNx: 1, wallNz: 0 };
      for (let i = 0; i < frames; i++) pm.update(1 / 60, pc, 0, 0, 0, Math.PI);
      // facing +Z in the world: the model's own front, his right at -X
      pm.group.rotation.y = 0;
      pm.group.updateMatrixWorld(true);
      const r = pm.rig;
      const q = r.board.getWorldQuaternion(new THREE.Quaternion());
      return {
        at: r.board.getWorldPosition(V()),
        along: V(0, 0, 1).applyQuaternion(q),
        up: V(0, 1, 0).applyQuaternion(q),
        grip: r.board.localToWorld(V(0.21, 0, 0.1)).distanceTo(r.foreR.localToWorld(V(0, -0.29, 0))),
        feet: [r.shinL, r.shinR].map((s) => s.localToWorld(V(0, -0.43, 0.05))),
        turn: r.body.rotation.y,
      };
    };
    const tucked = (b) => b.at.x < -0.3 && b.at.y > 0.8 && b.at.y < 1.4 && Math.abs(b.along.z) > 0.95 && b.grip < 0.15;
    const ridden = (b) => b.at.y < 0.15 && Math.hypot(b.at.x, b.at.z) < 0.1 && b.up.y > 0.98 && b.along.z > 0.98 && Math.abs(b.turn) > 1 && b.feet.every((f) => Math.abs(f.x) < 0.21 && Math.abs(f.z) < 0.65 && f.y > 0.05 && f.y < 0.2);
    const fmt = (b) => `board at ${b.at.toArray().map((v) => v.toFixed(2)).join(',')}, hand ${b.grip.toFixed(2)} from its rail, turned ${b.turn.toFixed(2)}`;
    const built = look(false, 'RUN', 0, 0);
    const run = look(false, 'RUN', 8, 60);
    const ride = look(true, 'RUN', 9, 60);
    const surf = look(false, 'SURF', 10, 60);
    const still = look(true, 'RUN', 0, 60);
    const climb = look(true, 'MANTLE', 2, 60, { nx: 0, nz: 1 });
    check('Kai is built with his board under his right arm, his hand at its bottom rail', tucked(built), fmt(built));
    check('and keeps it there on the run', tucked(run), fmt(run));
    check('on his ice he rides it, side-on, both feet on it', ridden(ride), fmt(ride) + ' feet ' + ride.feet.map((f) => f.toArray().map((v) => v.toFixed(2)).join(',')).join(' | '));
    check('and down a slope he surfs, ice or no ice', ridden(surf), fmt(surf));
    check('he tucks it away again to stand still or to climb', tucked(still) && tucked(climb), `${fmt(still)}; ${fmt(climb)}`);
    // past 17.5 m/s (where his slides stop slowing) he is up on it, ice or no ice
    const glide = look(false, 'SLIDE', 18, 60);
    const fly = look(false, 'AIR', 18, 60);
    const dash = look(false, 'RUN', 18, 60);
    const under = look(false, 'RUN', 17, 60);
    check('above 17.5 m/s he rides it anywhere: sliding, in the air, on the run', ridden(glide) && ridden(fly) && ridden(dash), `${fmt(glide)}; ${fmt(fly)}; ${fmt(dash)}`);
    check('and just under it he carries it', tucked(under), fmt(under));
    const other = new PlayerModel(new THREE.Group());
    other.setCharacter(CHARACTERS.find((c) => c.id === 'zip'));
    check('no one else carries a board', !other.rig.board);
    // in his Aloha skin the board is a wooden longboard, carried and ridden the same way: as wide
    // across as the ice, so his hand still finds its rail
    const [tuckedA, riddenA] = [look(false, 'RUN', 8, 60, null, 'aloha'), look(true, 'RUN', 9, 60, null, 'aloha')];
    const kai = new PlayerModel(new THREE.Group());
    kai.setCharacter(CHARACTERS.find((c) => c.id === 'kai'), 'aloha');
    const wide = new THREE.Box3().setFromBufferAttribute(kai.rig.board.children[0].geometry.attributes.position).max.x;
    check('in his Aloha skin he carries and rides a longboard just the same', tucked(tuckedA) && ridden(riddenA) && wide > 0.2 && wide < 0.24, `${fmt(tuckedA)}; ${fmt(riddenA)}; ${wide.toFixed(3)} from its middle to its rail`);
  }

  // Shank's pompadour bounces through a jump the way his jacket does
  {
    const pm = new PlayerModel(new THREE.Group());
    pm.setCharacter(CHARACTERS.find((c) => c.id === 'shank'));
    const q = pm.rig.quiff;
    const pc = { vel: { x: 0, y: 0, z: 0 }, state: 'RUN', mantle: null, slamming: false };
    const step = () => pm.update(1 / 60, pc, 0, 0, 0, 0);
    for (let i = 0; i < 60; i++) step();
    const rest = q.rotation.x;
    let squash = 0;
    let lift = 0;
    let flop = 0;
    pc.state = 'AIR';
    pc.vel.y = 7.7;
    while (pc.vel.y > -7.7) {
      step();
      if (pc.vel.y > 0) squash = Math.max(squash, q.rotation.x); // front of the quiff tipped down
      else lift = Math.max(lift, -q.rotation.x); // tipped up and back
      pc.vel.y -= 20.3 / 60;
    }
    pc.state = 'RUN';
    pc.vel.y = 0;
    for (let i = 0; i < 30; i++) {
      step();
      flop = Math.max(flop, q.rotation.x);
    }
    for (let i = 0; i < 60; i++) step();
    const settled = q.rotation.x;
    check(
      "Shank's quiff squashes on the take-off, lifts in the fall, flops past rest on landing and settles",
      Math.abs(rest) < 0.01 && squash > 0.07 && lift > 0.15 && lift < 0.35 && flop > 0.05 && Math.abs(settled) < 0.02,
      `rest ${rest.toFixed(3)}, squash ${squash.toFixed(2)}, lift ${lift.toFixed(2)}, flop ${flop.toFixed(2)}, settled ${settled.toFixed(3)}`,
    );
    const others = CHARACTERS.filter((c) => c.id !== 'shank').map((c) => {
      const m = new PlayerModel(new THREE.Group());
      m.setCharacter(c);
      return m.rig.quiff;
    });
    check('only Shank has a quiff to bounce', others.every((x) => x === null));
  }

  // Picked on the title screen, Shank puts the sawn-off in his belt, combs his hair and draws again
  {
    // a twin standing beside him, breathing in step, is where his arm has to end up
    const [pm, twin] = [0, 1].map(() => {
      const m = new PlayerModel(new THREE.Group());
      m.setCharacter(CHARACTERS.find((c) => c.id === 'shank'));
      return m;
    });
    const r = pm.rig;
    const pc = { vel: { x: 0, y: 0, z: 0 }, state: 'RUN', mantle: null, slamming: false };
    const step = () => {
      pm.update(1 / 60, pc, 0, 0, 0, 0);
      twin.update(1 / 60, pc, 0, 0, 0, 0);
    };
    for (let i = 0; i < 60; i++) step();
    const left = () => [r.armL.rotation.x, r.armL.rotation.z, r.foreL.rotation.x];
    const leftBefore = left();
    check('a hero picked on the title screen plays its flourish, once at a time', pm.playIntro() === true && pm.playIntro() === false);
    const inv = new THREE.Matrix4();
    const tooth = new THREE.Vector3();
    let stowed = false;
    let combing = 0;
    let onHair = 0;
    let leftMoved = 0;
    let frames = 0;
    while (pm.intro && frames < 600) {
      step();
      frames++;
      if (r.gun.parent === r.chest) stowed = true;
      leftMoved = Math.max(leftMoved, ...left().map((v, i) => Math.abs(v - leftBefore[i])));
      if (!r.comb.visible) continue;
      // the comb's teeth against the side of his hair (head space: it is at x -0.195, from y 0.2 up)
      pm.group.updateMatrixWorld(true);
      inv.copy(r.head.matrixWorld).invert();
      r.comb.localToWorld(tooth.set(0, -0.04, 0.16)).applyMatrix4(inv);
      combing++;
      if (tooth.x > -0.23 && tooth.x < -0.18 && tooth.y > 0.2 && tooth.y < 0.4 && tooth.z > -0.2 && tooth.z < 0.12) onHair++;
    }
    const secs = frames / 60;
    check('the gun goes into his belt and the comb comes out', stowed && combing > 60, `${combing} frames with the comb out`);
    check('the comb runs along the side of his hair', onHair > 50, `${onHair} of ${combing} frames on the hair`);
    check('his left hand keeps hold of the jacket all through it', leftMoved < 1e-6, leftMoved.toExponential(1));
    check(
      'it ends in a few seconds with the gun back in his hand and the comb away',
      secs > 3 && secs < 4.5 && !pm.intro && r.gun.parent === r.foreR && r.gun.position.distanceTo(new THREE.Vector3(0, -0.29, 0)) < 1e-6 && r.gun.quaternion.angleTo(new THREE.Quaternion()) < 1e-6 && !r.comb.visible,
      `${secs.toFixed(2)} s`,
    );
    for (let i = 0; i < 30; i++) step();
    const t = twin.rig;
    check('and stands as he did before it', r.armR.quaternion.angleTo(t.armR.quaternion) < 1e-4 && Math.abs(r.foreR.rotation.x - t.foreR.rotation.x) < 1e-4 && r.chest.quaternion.angleTo(t.chest.quaternion) < 1e-4 && r.head.quaternion.angleTo(t.head.quaternion) < 1e-4 && Math.abs(pm.group.rotation.y - twin.group.rotation.y) < 1e-6);

    // cut short (the run starts), the gun is in his hand again at once
    pm.playIntro();
    for (let i = 0; i < 90; i++) step();
    const midway = r.gun.parent === r.chest && r.comb.visible;
    pm.stopIntro();
    check('a flourish cut short puts the gun back in his hand', midway && !pm.intro && r.gun.parent === r.foreR && !r.comb.visible);
    const others = CHARACTERS.filter((c) => c.id !== 'shank').map((c) => {
      const m = new PlayerModel(new THREE.Group());
      m.setCharacter(c);
      return m.playIntro();
    });
    check('the heroes without one stand as they were', others.every((x) => x === false));
  }
}

{
  // every weapon the hero holds is worn on the figure (gear.js)
  const meshes = (pm) => {
    let n = 0;
    pm.group.traverse((o) => o.isMesh && n++);
    return n;
  };
  const tris = (pm) => {
    let n = 0;
    pm.group.traverse((o) => o.isMesh && (n += trisOf(o.geometry)));
    return n;
  };
  // a loadout's weapon is carried only by its own hero (data.js: LOADOUTS): one already in that
  // hero's hands needs nothing to wear
  const ownerOf = Object.fromEntries(Object.entries(LOADOUTS).flatMap(([hero, list]) => list.map((l) => [l.weapon, heroAs(CHARACTER_BY_ID[hero], l.id)])));
  const inHand = (id) => ownerOf[id] && (ownerOf[id].look.holds || []).includes(id);
  const missing = WEAPONS.filter((w) => !GEAR_IDS.includes(w.id) && !inHand(w.id)).map((w) => w.id);
  check('every weapon has something to wear, but a loadout’s weapon already in its hero’s hands', !missing.length, missing.join(', '));
  check('a loadout’s weapon is not worn by its own hero if it is in hand, and is if not', Object.values(LOADOUTS).flat().every((l) => inHand(l.weapon) !== GEAR_IDS.includes(l.weapon)));
  // dressed for the loadout: the figure on the title screen wears the weapon its loadout starts with
  const wired = new PlayerModel(new THREE.Group());
  wired.setCharacter(heroAs(CHARACTER_BY_ID.zip, 'wired'));
  const slugger = new PlayerModel(new THREE.Group());
  slugger.setCharacter(heroAs(CHARACTER_BY_ID.shank, 'slugger'));
  check('a hero is built wearing the weapon its loadout starts with, unless it is in hand', wired.gear.length && wired.gear.every((p) => p.id === 'livewire') && slugger.gear.length === 0);

  const bad = [];
  let worst = 0;
  let heaviest = '';
  const over = [];
  for (const ch of CHARACTERS) {
    for (const skin of LOOKS_OF(ch)) {
      const who = skin ? `${ch.id}/${skin}` : ch.id;
      const pm = new PlayerModel(new THREE.Group());
      pm.setCharacter(ch, skin);
      pm.wear([]);
      const bare = meshes(pm);
      const base = tris(pm);
      const cost = [];
      for (const id of GEAR_IDS) {
        for (const evo of [false, true]) {
          pm.wear([{ id, evo }]);
          const held = (ch.look.holds || []).includes(id);
          if (!held && meshes(pm) <= bare) bad.push(`${who}: nothing worn for ${id}${evo ? '+' : ''}`);
          pm.group.traverse((o) => {
            if (!o.isMesh) return;
            const f = faults(o.geometry);
            if (f) bad.push(`${who} ${id}: ${f}`);
          });
          if (evo) cost.push(tris(pm) - base);
        }
      }
      // four weapon slots: the four heaviest pieces at once
      cost.sort((a, b) => b - a);
      const all = base + cost[0] + cost[1] + cost[2] + cost[3];
      if (all > budgetOf(ch)) over.push(`${who} ${all} of ${budgetOf(ch)}`);
      if (budgetOf(ch) === HERO_TRIS && all > worst) [worst, heaviest] = [all, who];
    }
  }
  check('every piece of gear builds into sound geometry on every hero, plain and evolved, in every skin', !bad.length, bad.slice(0, 6).join('; '));
  check('a hero wearing its four heaviest evolved weapons stays inside its triangle budget, in any skin', !over.length, over.join('; ') || `heaviest at 10,000: ${heaviest} ${worst}`);

  // dressed from the run's weapon list, and only again when that list changes
  const dusty = new PlayerModel(new THREE.Group());
  dusty.setCharacter(CHARACTERS.find((c) => c.id === 'dusty'));
  const ids = (pm) => [...new Set(pm.gear.map((p) => p.id))].sort().join();
  check('a hero is built wearing the weapon it starts with', ids(dusty) === 'sixgun');
  const run = [makeWeapon(WEAPON_BY_ID.sixgun)];
  check('the run starting with that weapon changes nothing', dusty.wear(run) === false && dusty.wear(run) === false && ids(dusty) === 'sixgun');
  run.push(makeWeapon(WEAPON_BY_ID.stormrod), makeWeapon(WEAPON_BY_ID.afterburn));
  check('taking new weapons puts them on', dusty.wear(run) === true && ids(dusty) === 'afterburn,sixgun,stormrod' && dusty.wear(run) === false);
  const crown = dusty.gear.find((p) => p.id === 'stormrod');
  const jets = dusty.gear.filter((p) => p.id === 'afterburn');
  check('the crown sits on the head and the heel jets ride the shins', crown.obj.parent === dusty.rig.head && jets.length === 2 && jets.some((p) => p.obj.parent === dusty.rig.shinL) && jets.some((p) => p.obj.parent === dusty.rig.shinR));
  const before = tris(dusty);
  evolveWeapon(run[1], { flags: {} });
  check('an evolved weapon is worn in its grander form', dusty.wear(run) === true && tris(dusty) > before);
  check('the title screen shows the starting weapon again', dusty.wear(null) === true && ids(dusty) === 'sixgun');
  // rivals send ids: plain strings, and unknown or hostile ones are left off
  check('a rival’s weapons can be worn from their ids', dusty.wear(['halo', { id: 'mines', evo: true }, { id: 'nonsense' }, { id: '__proto__' }]) === true && ids(dusty) === 'halo,mines');

  // a weapon already in the hero's hands is not worn on the figure as well
  const shank = new PlayerModel(new THREE.Group());
  shank.setCharacter(CHARACTERS.find((c) => c.id === 'shank'));
  shank.wear([makeWeapon(WEAPON_BY_ID.shotgun), makeWeapon(WEAPON_BY_ID.longbow)]);
  check('Shank does not sling a second shotgun on his back', ids(shank) === 'longbow');

  // back pieces stack: the bow over the shotgun over the chakram, each clear of the one under it
  const other = new PlayerModel(new THREE.Group());
  other.setCharacter(CHARACTERS.find((c) => c.id === 'zip'));
  other.wear(['longbow', 'chakram', 'shotgun']);
  const z = (id) => other.gear.find((p) => p.id === id && p.bone === 'chest').obj.position.z;
  check('slung weapons stack outward from the back', z('chakram') > z('shotgun') && z('shotgun') > z('longbow'), `${z('chakram').toFixed(2)} ${z('shotgun').toFixed(2)} ${z('longbow').toFixed(2)}`);

  // some of it moves on its own
  other.wear(['orbit', 'halo']);
  const stones = other.gear.find((p) => p.id === 'orbit').obj;
  const halo = other.gear.find((p) => p.id === 'halo').obj;
  const pc = { vel: { x: 0, y: 0, z: 0 }, state: 'RUN', mantle: null, slamming: false };
  other.update(1 / 60, pc, 0, 0, 0, 0);
  const s0 = stones.rotation.y;
  const h0 = halo.position.y;
  for (let i = 0; i < 20; i++) other.update(1 / 60, pc, 0, 0, 0, 0);
  check('orbit stones circle the waist and the halo bobs', Math.abs(stones.rotation.y - s0) > 0.5 && Math.abs(halo.position.y - h0) > 0.005);

  // heel jets burn harder the faster the hero runs (puffs go through fx.puff)
  let puffs = 0;
  const zip = new PlayerModel(new THREE.Group(), { puff: () => puffs++ });
  zip.setCharacter(CHARACTERS.find((c) => c.id === 'zip'));
  const still = { vel: { x: 0, y: 0, z: 0 }, state: 'RUN', mantle: null, slamming: false };
  for (let i = 0; i < 600; i++) zip.update(1 / 60, still, 0, 0, 0, 0);
  const standing = puffs;
  puffs = 0;
  const fast = { vel: { x: 0, y: 0, z: -14 }, state: 'RUN', mantle: null, slamming: false };
  for (let i = 0; i < 600; i++) zip.update(1 / 60, fast, 0, 0, 0, 0);
  check('the heel jets only burn on the move', standing === 0 && puffs > 60, `${standing} standing, ${puffs} running`);
}

{
  // every hero has a second look to wear: a skin (skins.js). A skin is only a look: what the
  // figure holds and the way it carries itself stay the hero's own
  const hero = (id) => CHARACTERS.find((c) => c.id === id);
  const build = (ch, skin, fx = null) => {
    const pm = new PlayerModel(new THREE.Group(), fx);
    pm.setCharacter(ch, skin);
    return pm;
  };
  // how a figure looks, as numbers: its triangles and the colours they are painted
  const print = (pm) => {
    let n = 0;
    const cols = new Set();
    pm.group.traverse((o) => {
      if (!o.isMesh) return;
      n += trisOf(o.geometry);
      const c = o.geometry.attributes.color;
      for (let i = 0; i < c.count; i += 3) cols.add(`${c.getX(i).toFixed(2)} ${c.getY(i).toFixed(2)} ${c.getZ(i).toFixed(2)}`);
    });
    return { n, cols };
  };
  const same = (a, b) => a.n === b.n && a.cols.size === b.cols.size && [...a.cols].every((k) => b.cols.has(k));
  // what a figure holds and how it carries itself
  const kit = (pm) => [pm.kind, pm.face, ...['gun', 'crayon', 'board', 'quiff', 'comb'].map((k) => !!pm.rig[k]), pm.sign, pm.carry, pm.slung, !!pm.wisp, pm.introId, pm.slouch, pm.held.join(), pm.kit.map((w) => w.id).join()].join('|');

  const missing = CHARACTERS.filter((c) => !(SKINS[c.id] || []).length).map((c) => c.id);
  check('every hero has a skin to wear', !missing.length, missing.join(', '));
  const strays = Object.keys(SKINS).filter((id) => !hero(id));
  check('every skin belongs to a hero there is', !strays.length, strays.join(', '));
  const unnamed = [];
  for (const [id, list] of Object.entries(SKINS)) {
    for (const s of list) if (!/^[a-z0-9]{1,24}$/.test(s.id) || list.filter((o) => o.id === s.id).length > 1 || !s.name || !s.blurb || !s.look || !(s.look.card >= 0)) unnamed.push(`${id}/${s.id}`);
  }
  check('each has an id of its own that can go in a message, a name, a line about it and a colour for its card', !unnamed.length, unnamed.join(', '));

  const alike = [];
  const odd = [];
  const changed = [];
  for (const ch of CHARACTERS) {
    const own = build(ch, '');
    const p0 = print(own);
    // a skin the hero does not have (another hero's, or nothing like one) is its own look
    const other = Object.entries(SKINS).find(([id]) => id !== ch.id)[1][0].id;
    for (const bogus of ['nonsense', other, '__proto__', null]) if (!same(print(build(ch, bogus)), p0)) odd.push(`${ch.id}/${bogus}`);
    for (const s of SKINS[ch.id] || []) {
      const pm = build(ch, s.id);
      const p = print(pm);
      // most of the colours it is painted in are new
      const kept = [...p.cols].filter((k) => p0.cols.has(k)).length / p.cols.size;
      if (kept > 0.5) alike.push(`${ch.id}/${s.id} keeps ${(kept * 100).toFixed(0)}% of its colours`);
      if (kit(pm) !== kit(own)) changed.push(`${ch.id}/${s.id}: ${kit(own)} became ${kit(pm)}`);
    }
  }
  check('a skin changes how the hero looks', !alike.length, alike.join('; '));
  check('a skin the hero does not have is its own look', !odd.length, odd.join(', '));
  check('and no skin changes what the hero holds or the way it carries itself', !changed.length, changed.join('; '));

  // every figure stands on the ground: on its soles, its wheels or the teeth of its sandals
  const floating = [];
  for (const ch of CHARACTERS) {
    for (const skin of LOOKS_OF(ch)) {
      const pm = build(ch, skin);
      pm.wear([]);
      pm.group.updateMatrixWorld(true);
      const low = new THREE.Box3().setFromObject(pm.group, true).min.y;
      if (Math.abs(low) > 0.02) floating.push(`${ch.id}/${skin} ${low.toFixed(3)}`);
    }
  }
  check('every figure stands on the ground, in every skin, wheels and sandals and all', !floating.length, floating.join(', '));
  const run = { vel: { x: 0, y: 0, z: -8 }, state: 'RUN', mantle: null, slamming: false };
  const [sneakers, skates] = [build(hero('zip'), ''), build(hero('zip'), 'disco')];
  for (let i = 0; i < 60; i++) for (const pm of [sneakers, skates]) pm.update(1 / 60, run, 0, 0, 0, 0);
  check('and on the run too: on skates Zip runs a wheel higher than in sneakers', Math.abs(skates.rig.body.position.y - sneakers.rig.body.position.y - skates.lift) < 1e-6 && skates.lift > 0.05);

  // a worn piece can trail: embers drift up off the ember wand, and nothing off a figure wearing nothing
  const still = { vel: { x: 0, y: 0, z: 0 }, state: 'RUN', mantle: null, slamming: false };
  const drift = (worn) => {
    let n = 0;
    const pm = build(hero('zip'), '', { puff: () => n++ });
    pm.wear(worn);
    for (let i = 0; i < 600; i++) pm.update(1 / 60, still, 0, 0, 0, 0);
    return n;
  };
  const embers = drift(['ember']);
  check('embers drift up off the ember wand, and nothing off a figure wearing nothing', embers > 10 && drift([]) === 0, `${embers} embers`);

  // the Prom King's crown rides Shank's quiff, so it bounces with it; Blueprint Scrawl holds a
  // pencil where the crayon was, its point out in front
  const king = build(hero('shank'), 'promking');
  check('the Prom King’s crown rides the quiff', trisOf(king.rig.quiff.children[0].geometry) > trisOf(build(hero('shank'), '').rig.quiff.children[0].geometry) + 50);
  const scrawl = build(hero('scrawl'), 'blueprint');
  const tip = new THREE.Box3().setFromBufferAttribute(scrawl.rig.crayon.children[0].geometry.attributes.position).max.z;
  check('Blueprint Scrawl holds a pencil in his fist, its point out in front', scrawl.rig.crayon.parent === scrawl.rig.foreR && tip > 0.38, `point at ${tip.toFixed(3)}`);
}

{
  const bad = [];
  for (const def of BOSSES) {
    const rig = makeBossRig(def);
    for (const k of ['group', 'torso', 'core', 'mat', 'armL', 'armR', 'legL', 'legR']) if (!rig[k]) bad.push(`${def.id}: no ${k}`);
    rig.group.traverse((o) => {
      if (!o.isMesh || o.userData.ink) return;
      const f = faults(o.geometry);
      if (f) bad.push(`${def.id}: ${f}`);
    });
  }
  check('every boss builds with all its limbs', !bad.length, bad.join('; '));
}

{
  const bad = [];
  let most = 0;
  for (const id in LOOKS) {
    const models = treeModels(LOOKS[id].trees, mulberry32(47));
    models.forEach((m, v) => {
      for (const k of ['trunk', 'canopy']) {
        const f = faults(m[k]);
        if (f) bad.push(`${id} tree ${v} ${k}: ${f}`);
      }
      const b = new THREE.Box3().setFromBufferAttribute(m.trunk.attributes.position);
      if (b.min.y < -0.02 || b.max.y < 0.97 || b.max.y > 1.1) bad.push(`${id} tree ${v}: trunk spans ${b.min.y.toFixed(2)}..${b.max.y.toFixed(2)}, not one unit`);
      most = Math.max(most, trisOf(m.trunk) + trisOf(m.canopy));
    });
  }
  check('every tree builds, with a trunk one unit tall', !bad.length, bad.join('; '));
  check('no tree costs more than 4,500 triangles', most <= 4500, `heaviest ${most}`);

  const rock = rockModel();
  const rb = new THREE.Box3().setFromBufferAttribute(rock.attributes.position);
  const flush = Math.max(...rb.max.toArray(), ...rb.min.toArray().map((v) => -v));
  const reach = Math.min(...rb.max.toArray(), ...rb.min.toArray().map((v) => -v));
  check('the boulder is sound and fills its collision box without leaving it', !faults(rock) && flush <= 0.5 + 1e-6 && reach > 0.46, `${faults(rock)} reach ${reach.toFixed(3)}..${flush.toFixed(3)}`);
  check('the bounce pad is sound and glows', !faults(padModel()) && !!padModel().attributes.aGlow, faults(padModel()));
}

{
  // thousands of each are scattered over a map
  const budget = { flower: 60, fern: 100, pebble: 60, shrub: 180, ember: 60, shard: 30 };
  const bad = [];
  for (const kind in budget) {
    const g = scatterModel(kind);
    const f = faults(g) || (g.attributes.aTint ? '' : 'takes no instance colour') || (trisOf(g) > budget[kind] ? `${trisOf(g)} triangles, over ${budget[kind]}` : '');
    if (f) bad.push(`${kind}: ${f}`);
  }
  check('ground cover is sound, tintable and within its triangle budgets', !bad.length, bad.join('; '));
}

{
  const bad = [];
  for (const type of ['chest', 'charge', 'magnet', 'greed', 'challenge', 'idol', 'peddler', 'gate', 'pot', 'statue']) {
    const g = geoFor(type);
    for (const k of ['base', 'float', 'runes']) {
      if (!g[k]) continue;
      const f = faults(g[k]);
      if (f) bad.push(`${type} ${k}: ${f}`);
    }
    if (!g.base) bad.push(`${type}: no body`);
    else if (outward(g.base) < 0.99) bad.push(`${type}: only ${(outward(g.base) * 100).toFixed(1)}% of faces look outward`);
  }
  check('every prop sculpts into sound geometry', !bad.length, bad.join('; '));
  check('pots are cheap enough to scatter', trisOf(geoFor('pot').base) <= 800, `${trisOf(geoFor('pot').base)} triangles`);
  check('golden statues are no dearer than a chest', trisOf(geoFor('statue').base) <= 5000, `${trisOf(geoFor('statue').base)} triangles`);
  check('the gate keeps its runes as a separate piece', !!geoFor('gate').runes && trisOf(geoFor('gate').runes) > 0);
}

let batch;
{
  batch = new Batch(scene);
  const bad = [];
  const heavy = [];
  for (const kind in batch.kinds) {
    const k = batch.kinds[kind];
    const f = faults(k.mesh.geometry);
    if (f) bad.push(`${kind}: ${f}`);
    // what one costs, and what the most that can be on screen at once cost
    const tris = trisOf(k.mesh.geometry);
    if (tris > 1000 || tris * k.cap > 200000) heavy.push(`${kind} ${tris} x ${k.cap}`);
  }
  check('everything the batch draws is sound geometry', !bad.length, bad.join('; '));
  check('nothing the batch draws is over 1,000 triangles, or 200,000 at its cap', !heavy.length, heavy.join(', '));
  const gem = batch.kinds.gem.mesh;
  const line = gem.children.find((c) => c.userData.ink);
  batch.begin();
  batch.add('gem', 0, 0, 0);
  batch.add('gem', 1, 0, 0);
  batch.end();
  check('an ink line draws as many instances as the mesh it belongs to', !!line && line.count === 2 && line.instanceMatrix === gem.instanceMatrix && line.instanceColor === gem.instanceColor, line ? `${line.count}` : 'no line');
}

// ---------------------------------------------------------------- materials

{
  const builder = new SceneBuilder(scene);
  const enemies = new Enemies({}, scene);
  const kinds = { MeshToonMaterial: 'toon', MeshLambertMaterial: 'lambert', MeshBasicMaterial: 'basic' };
  const missing = [];
  const unbalanced = [];
  const warn = console.warn;
  let toon = 0;
  let ink = 0;
  for (const { mat, fn } of patched) {
    const lib = THREE.ShaderLib[kinds[mat.type]];
    if (!lib) {
      missing.push(`${mat.type}: not a material gfx.js knows how to patch`);
      continue;
    }
    if (mat.isMeshToonMaterial) toon++;
    if (mat.isMeshBasicMaterial && mat.side === THREE.BackSide) ink++;
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    const said = [];
    console.warn = (...a) => said.push(a.join(' '));
    fn(sh);
    console.warn = warn;
    const key = mat.customProgramCacheKey();
    for (const s of said) missing.push(`${key}: ${s}`);
    for (const [stage, src] of [
      ['vertex', sh.vertexShader],
      ['fragment', sh.fragmentShader],
    ]) {
      for (const [open, close] of ['{}', '()', '[]']) {
        const d = src.split(open).length - src.split(close).length;
        if (d) unbalanced.push(`${key} ${stage}: ${Math.abs(d)} unmatched ${d > 0 ? open : close}`);
      }
      if (/\bundefined\b|\bNaN\b|\[object /.test(src)) unbalanced.push(`${key} ${stage}: a value was pasted in as text`);
    }
    if (mat.isMeshToonMaterial && !/vec3 getGradientIrradiance[\s\S]*smoothstep/.test(sh.fragmentShader)) missing.push(`${key}: the cel ramp is not in`);
    if (!('uSunCeil' in sh.uniforms)) missing.push(`${key}: shared uniforms not passed`);
  }
  check('materials were made for the world, the horde, the hero, the props and the effects', patched.length >= 20 && toon >= 8 && ink >= 8, `${patched.length} patched, ${toon} cel shaded, ${ink} ink`);
  check('every patched material finds its places in the three.js shaders', !missing.length, missing.join('; '));
  check('every patched shader is balanced', !unbalanced.length, unbalanced.join('; '));
  check('the ground, masonry and grass are not cel shaded', builder.mats.terrain.isMeshLambertMaterial && builder.mats.stone.isMeshLambertMaterial && builder.mats.grass.isMeshLambertMaterial && builder.mats.trunk.isMeshToonMaterial);

  // the Minimal level swaps every creature, and its ink line, to the rough model and back
  const grub = enemies.meshes.grub;
  const line = grub.children.find((c) => c.userData.ink);
  const fine = grub.geometry;
  enemies.setLite(true);
  const rough = grub.geometry;
  const swapped = rough !== fine && trisOf(rough) < trisOf(fine) * 0.7 && line.geometry === rough && rough.attributes.aState === fine.attributes.aState;
  enemies.setLite(false);
  check('Minimal graphics swaps creatures and their ink lines to rough models, and back', swapped && grub.geometry === fine && line.geometry === fine, `${trisOf(fine)} -> ${trisOf(rough)}`);
}

done();
