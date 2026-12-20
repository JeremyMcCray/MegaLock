// Headless checks for Halo World (ring.js, haloscene.js, the ring bend in gfx.js): the map wraps
// round on itself, collision and movement carry on across the start line and lap after lap, the
// edge is the strip's two sides, a lap raises the boss shrine, and the bend puts the far side of
// the ring overhead. The run itself is played on the real Game methods with stand-ins for the page.
// Run with: npm test

import * as THREE from 'three';
import { RingWorld, HALO, lapsOf, gateSiteFor } from '../src/ring.js';
import { World } from '../src/world.js';
import { PlayerController } from '../src/player.js';
import { GAME } from '../src/config.js';
import { SHARED, RING, setRing, ringCentre, bendPoint } from '../src/gfx.js';
import { Enemies, Director } from '../src/enemies.js';
import { Projectiles, Zones } from '../src/combat.js';
import { Pickups, Interactables, rallyPar } from '../src/objects.js';
import { CHARACTERS, baseStats } from '../src/data.js';
import { defaultMeta } from '../src/meta.js';
import { newCheats } from '../src/dev.js';
import { SpatialHash, mulberry32 } from '../src/util.js';
import { SceneBuilder } from '../src/scene.js';
import { buildRing, ringFrame } from '../src/haloscene.js';

const hadWindow = globalThis.window;
globalThis.window = { addEventListener() {} }; // main.js waits for the page before it starts
const { Game } = await import('../src/main.js');
globalThis.window = hadWindow;

let failed = 0;
const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failed++;
}

const L = HALO.L;
const DT = GAME.TICK;
const input = (yaw) => ({ mx: 0, mz: 0, yaw, jump: false, jumpPressed: false, crouch: false, crouchPressed: false, dashPressed: false, autoHop: false });
function run(pc, inp, sec, each) {
  const n = Math.round(sec / DT);
  for (let i = 0; i < n; i++) {
    if (each) each(i);
    pc.step(DT, inp);
    pc.events.length = 0;
  }
}

/** A ring with level ground and nothing on it, for collision tests. */
function bareRing() {
  const w = new RingWorld(5, 0);
  w.heights.fill(0);
  w.spawn = { x: 0, y: 0, z: 0 };
  return w;
}

// ---------------------------------------------------------------- the map wraps

const ring = new RingWorld(4242, 0).generate();
{
  check('the ring is about 2.6 km round, with its axis about 420 m up', Math.abs(L - 2640) < 1 && Math.abs(HALO.R - L / (2 * Math.PI)) < 1e-9, `L ${L}, R ${HALO.R.toFixed(1)}`);
  let worst = 0;
  const rnd = mulberry32(9);
  for (let i = 0; i < 3000; i++) {
    const x = rnd() * L;
    const z = (rnd() - 0.5) * 2 * HALO.ZH;
    const h = ring.heightAt(x, z);
    for (const k of [1, -1, 3, -7]) worst = Math.max(worst, Math.abs(h - ring.heightAt(x + k * L, z)));
  }
  check('the ground is the same a whole lap on, or back', worst < 1e-6, `worst ${worst}`);
  let jump = 0;
  for (let z = -HALO.PLAY_HALF; z <= HALO.PLAY_HALF; z += 0.5) jump = Math.max(jump, Math.abs(ring.heightAt(-0.005, z) - ring.heightAt(0.005, z)));
  check('and it meets itself at the start line without a step', jump < 0.02, `largest step ${jump.toFixed(4)} m`);
  const again = new RingWorld(4242, 0).generate();
  const same = JSON.stringify([again.boxes.map((b) => [b.minX, b.maxZ, b.maxY]), again.sites, again.kickers]) === JSON.stringify([ring.boxes.map((b) => [b.minX, b.maxZ, b.maxY]), ring.sites, ring.kickers]);
  check('a seed builds the same ring every time', same);
  check('a ring is a different map from a crater of the same seed', new World(4242, 0).generate().boxes.length !== ring.boxes.length || ring.ring);
  const inside = ring.sites.every((s) => Math.abs(s.z) < HALO.PLAY_HALF - HALO.RIM && s.x >= -1 && s.x <= L + 1);
  check('everything is put down on the strip, off the rim', inside);
  const clear = ring.boxes.filter((b) => b.type !== 'trunk' && Math.abs(ring.wrapDx((b.minX + b.maxX) / 2)) < HALO.START_CLEAR && !ring.pylons.some((p) => Math.abs(p.z - (b.minZ + b.maxZ) / 2) < 3));
  check('the start line is left clear (but for its two towers)', !clear.length, `${clear.length} boxes on it`);
  check('there are two places for the boss shrine, one each way past the start line', ring.gateSites.length === 2 && Math.abs(ring.gateSites[0].x - HALO.GATE_AHEAD) < 1e-9 && Math.abs(ring.gateSites[1].x - (L - HALO.GATE_AHEAD)) < 1e-9);
  const free = ring.gateSites.every((s) => !ring.pointInBox(s.x, s.y + 1, s.z, 6));
  check('and nothing stands where it will rise', free);
  check('no gate is among the sites: it only rises after a lap', !ring.sites.some((s) => s.type === 'gate'));
  const ramps = ring.kickers.filter((k) => Math.abs(Math.cos(k.ang)) > 0.8).length;
  check('most ramps throw you round the ring', ramps > ring.kickers.length * 0.5, `${ramps} of ${ring.kickers.length}`);
}

// ---------------------------------------------------------------- collision across the start line

{
  const w = bareRing();
  w.addBox(L - 2, L + 2, -1, 3, -2, 2); // a block that straddles the start line
  check('a box across the start line is there on its near side', w.pointInBox(L - 1, 1, 0));
  check('and on its far side', w.pointInBox(1, 1, 0) && w.pointInBox(-1, 1, 0));
  check('three laps on', w.pointInBox(1 + 3 * L, 1, 0));
  check('and two laps back', w.pointInBox(-1 - 2 * L, 1, 0));
  check('but not beside it', !w.pointInBox(5, 1, 0) && !w.pointInBox(L - 5, 1, 0) && !w.pointInBox(1 + 3 * L, 1, 4));
  check('surfaceAt finds its top a lap on', Math.abs(w.surfaceAt(L + 0.5, 0) - 3) < 1e-9);
}

{
  // a wall two laps round: the hero runs into it there, as on the first lap
  const w = bareRing();
  w.addBox(10, 11, -1, 6, -30, 30);
  const pc = new PlayerController(w);
  pc.teleport(2 * L + 2, 0, 0);
  pc.onGround = true;
  const inp = input(-Math.PI / 2);
  inp.mz = 1;
  run(pc, inp, 3);
  check('a wall two laps round stops the hero', Math.abs(pc.pos.x - (2 * L + 10 - 0.4)) < 0.05, `x - 2L = ${(pc.pos.x - 2 * L).toFixed(3)}`);
}

// ---------------------------------------------------------------- running round

{
  // a lane across the start line with nothing standing in it
  let lane = 0;
  for (let z = 0; z < 40; z += 0.5) {
    let open = true;
    for (let x = -70; x <= 70 && open; x += 1) if (ring.pointInBox(x, ring.heightAt(x, z) + 0.9, z, 0.9) || ring.pointInBox(x, ring.heightAt(x, -z) + 0.9, -z, 0.9)) open = false;
    if (open) {
      lane = z;
      break;
    }
  }
  const pc = new PlayerController(ring);
  pc.teleport(L - 60, ring.heightAt(L - 60, lane), lane);
  pc.onGround = true;
  const inp = input(-Math.PI / 2); // facing +x, round the ring
  inp.mz = 1;
  let maxStep = 0;
  let below = 0;
  let px = pc.pos.x;
  run(pc, inp, 16, () => {
    maxStep = Math.max(maxStep, Math.abs(pc.pos.x - px));
    px = pc.pos.x;
    below = Math.max(below, ring.heightAt(pc.pos.x, pc.pos.z) - pc.pos.y);
  });
  check('a hero runs straight over the start line and on', pc.pos.x > L + 40, `x ${pc.pos.x.toFixed(1)} (start line at ${L})`);
  check('without a jump in position', maxStep < 0.2, `largest step ${maxStep.toFixed(3)} m per tick`);
  check('or sinking into the ground', below < 0.05, `${below.toFixed(3)} m under`);
  check('and the lap counts on from there', Math.abs(lapsOf(pc.pos.x, 0) - pc.pos.x / L) < 1e-12 && lapsOf(pc.pos.x, 0) > 1);
}

{
  // the sides of the strip are the edge of the map
  const w = bareRing();
  const pc = new PlayerController(w);
  pc.teleport(300, 0, 50);
  pc.onGround = true;
  const inp = input(Math.PI); // facing +z
  inp.mz = 1;
  run(pc, inp, 5);
  check('the hero cannot leave the ring over its side', pc.pos.z <= HALO.PLAY_HALF + 1e-9 && pc.pos.z > HALO.PLAY_HALF - 0.5, `z ${pc.pos.z.toFixed(3)}`);
  check('and does not slide along it for pushing into it', Math.abs(pc.vel.z) < 1e-9);
  check('the edge is measured across the strip, not from a centre', w.playEdge(5 * L, 10) === HALO.PLAY_HALF - 10 && w.playEdge(-L / 3, -70) < 0);
  const p = { x: 4 * L + 3, z: -90 };
  w.confine(p, null, 6);
  check('confine brings a point back across only', p.z === -(HALO.PLAY_HALF - 6) && p.x === 4 * L + 3);
  const crater = new World(1, 0);
  const q = { x: 300, z: 0 };
  crater.confine(q, null, 1);
  check('a crater keeps its round edge', Math.abs(q.x - (GAME.PLAY_RADIUS - 1)) < 1e-9 && crater.playEdge(0, 0) === GAME.PLAY_RADIUS);
}

// ---------------------------------------------------------------- a run on the ring (the real Game methods)

const noop = () => {};
const sink = (own = {}) => new Proxy(own, { get: (t, k) => (k in t ? t[k] : noop) });

function makeGame() {
  const g = Object.create(Game.prototype);
  const ui = sink({
    banners: [],
    toasts: [],
    banner(t, sub) {
      this.banners.push([t, sub]);
    },
    toast(t) {
      this.toasts.push(t);
    },
  });
  const world = new World(7, 0).generate();
  Object.assign(g, {
    save: { settings: {}, records: { runs: 0, bestLevel: 0, bestKills: 0, bosses: 0, wins: 0 }, character: 'zip', meta: defaultMeta() },
    settings: { autoHop: true, invertY: false, sens: 1, threat: 1 },
    state: 'title',
    noLock: true,
    acc: 0,
    time: 0,
    gfxTime: 0,
    stats: baseStats(),
    cheats: newCheats(),
    timeScale: 1,
    rnd: mulberry32(77),
    audio: sink(),
    fx: sink(),
    model: sink(),
    input: { mdx: 0, mdy: 0, down: () => false, take: () => false, label: (a) => a, clearEdges: noop, lock: noop, unlock: noop },
    cam: { yaw: 0, pitch: 0, shake: 0, look: noop },
    dev: { voids: () => false, on: false },
    versus: sink({ phase: 'off', leave: noop }),
    ui,
    world,
    buildScene: noop,
    previewCharacter: noop,
    sync: noop,
    persist: noop,
  });
  g.pc = new PlayerController(world);
  g.enemies = Object.assign(Object.create(Enemies.prototype), { g, list: [], pool: [], hash: new SpatialHash(3), count: 0, meshes: {}, boss: null, bossRig: null, scene: null, byId: new Map(), remotes: new Map(), snapN: 0 });
  g.enemies.spawnBoss = (x, z) => (g.enemies.boss = { x, z, boss: true, alive: true, def: { name: 'Test boss' } });
  g.director = new Director(g);
  g.proj = new Projectiles(g);
  g.zones = new Zones(g);
  g.pickups = new Pickups(g);
  g.objects = {
    gate: null,
    list: [],
    added: [],
    build() {
      this.gate = null;
      this.list = [];
      this.added = [];
    },
    add(type, x, y, z) {
      const o = { type, x, y, z, mesh: { rotation: { y: 0 } } };
      this.added.push(o);
      this.list.push(o);
      if (type === 'gate') this.gate = o;
      return o;
    },
    clear() {
      this.list = [];
      this.gate = null;
    },
    update: noop,
    interact: noop,
  };
  g.resetRun(CHARACTERS[0]);
  return g;
}

{
  const g = makeGame();
  g.startHalo('zip');
  const w = g.world;
  check('Halo World starts a run on a ring', g.halo && w.ring && w instanceof RingWorld && g.state === 'play');
  check('the hero starts on the start line, facing round the ring', Math.abs(g.pc.pos.x - w.spawn.x) < 1e-9 && Math.abs(g.cam.yaw + Math.PI / 2) < 1e-9);
  check('the lap is counted from there', g.haloRun && g.haloRun.x0 === w.spawn.x && g.haloRun.lap === 0 && !g.haloRun.done);
  check('the stage says what to do', g.ui.banners.some(([, sub]) => /all the way round/.test(sub || '')));
  check('and the minimap has no gate yet', !g.objects.gate);

  g.pc.pos.x = w.spawn.x + 0.6 * L;
  g.haloUpdate();
  check('most of the way round is not a lap', !g.haloRun.done && !g.objects.gate && Math.abs(g.haloRun.lap - 0.6) < 1e-9);
  g.pc.pos.x = w.spawn.x + L - 0.5;
  g.haloUpdate();
  check('nor is half a metre short of the start line', !g.haloRun.done && !g.objects.gate);
  g.pc.pos.x = w.spawn.x + L + 0.5;
  g.haloUpdate();
  const gate = g.objects.gate;
  check('back at the start line, the boss shrine rises', g.haloRun.done && gate && gate.type === 'gate');
  check(`${HALO.GATE_AHEAD} m on past it, the way the hero was going`, gate && Math.abs(gate.x - (w.spawn.x + L + HALO.GATE_AHEAD)) < 1e-6 && gate.z === 0, gate && `x ${gate.x.toFixed(1)}`);
  check('facing back toward the hero', gate && Math.abs(gate.mesh.rotation.y + Math.PI / 2) < 1e-9);
  check('and the stage says so', g.ui.banners.some(([t]) => t === 'THE RING IS CIRCLED'));
  g.pc.pos.x += 5;
  g.haloUpdate();
  g.pc.pos.x += 2 * L;
  g.haloUpdate();
  check('it rises once, however far round the hero goes', g.objects.added.filter((o) => o.type === 'gate').length === 1);

  g.summonBoss(gate);
  const boss = g.enemies.boss;
  check('the boss lands beyond the shrine, on the way round', boss && Math.abs(boss.x - (gate.x + 16)) < 1e-9 && boss.z === gate.z);

  g.restart();
  check('trying again is Halo World again, from the start line', g.halo && g.world.ring && g.haloRun && !g.haloRun.done && !g.objects.gate);

  // the other way round
  g.pc.pos.x = g.world.spawn.x - L - 0.5;
  g.haloUpdate();
  const back = g.objects.gate;
  check('going round backwards counts as well', g.haloRun.done && back && g.haloRun.dir === -1);
  check('and the shrine rises past the start line that way', back && Math.abs(back.x - (g.world.spawn.x - L - HALO.GATE_AHEAD)) < 1e-6 && Math.abs(back.mesh.rotation.y - Math.PI / 2) < 1e-9, back && `x ${back.x.toFixed(1)}`);
  g.summonBoss(back);
  check('with the boss beyond it that way too', Math.abs(g.enemies.boss.x - (back.x - 16)) < 1e-9);
  check('gateSiteFor picks the site on the lap the hero is on', Math.abs(gateSiteFor(g.world, 1, 5 * L + 3).x - (5 * L + HALO.GATE_AHEAD)) < 1e-6);

  g.loadStage(1);
  check('the next stage is the next ring', g.world.ring && g.world.theme.id === 'dunes' && g.haloRun && g.haloRun.lap === 0 && !g.haloRun.done);

  // the director raises the horde round the hero, on the strip, however many laps in
  g.pc.pos.x = 3 * L + 100;
  g.pc.pos.z = 55;
  let off = 0;
  let far = 0;
  for (let i = 0; i < 400; i++) {
    const sp = g.director.spawnPoint();
    if (Math.abs(sp.z) > HALO.PLAY_HALF - 4 + 1e-9) off++;
    far = Math.max(far, Math.hypot(sp.x - g.pc.pos.x, sp.z - g.pc.pos.z));
  }
  check('the horde is raised on the strip, not past its side', !off, `${off} of 400 off it`);
  check('and near the hero, laps from the start', far < 70, `farthest ${far.toFixed(1)} m`);

  g.toTitle();
  check('the title screen goes back to a crater', !g.world.ring && !g.halo && !g.haloRun);
}

{
  // what lies about a lap behind is where the hero meets it again
  const g = makeGame();
  g.startHalo('zip');
  g.state = 'play';
  g.pickups.dropXp(40, g.world.heightAt(40, 0), 0, 5);
  const gem = g.pickups.gems[0];
  gem.rest = true;
  g.pc.pos.x = L + 41;
  g.pc.pos.y = g.world.heightAt(L + 41, 0);
  const xp = g.xp;
  for (let i = 0; i < 60; i++) g.pickups.update(1 / 60);
  check('a gem dropped a lap ago is picked up on the next one', !g.pickups.gems.length && g.xp > xp, `xp ${xp} -> ${g.xp}`);

  const it = Object.create(Interactables.prototype);
  Object.assign(it, { g, list: [{ type: 'chest', x: 30, y: g.world.heightAt(30, 0), z: 0, used: false, t: 0, r: 2.8, cost: true }], pots: [{ x: 60, y: 0, z: 0, i: 0, alive: true }], rally: { target: null, t: 0, chain: 0 }, focus: null, chestsOpened: 0 });
  g.pc.pos.x = 2 * L + 31;
  g.pc.pos.y = g.world.heightAt(31, 0);
  it.update(1 / 60);
  check('a chest two laps back stands where the hero comes round to it', Math.abs(it.list[0].x - (2 * L + 30)) < 1e-9 && it.focus === it.list[0]);
  check('and so do the pots', Math.abs(it.pots[0].x - (2 * L + 60)) < 1e-9);
}

{
  // the rally chain runs on round the ring the way the hero is going, so it never sends them back
  const g = makeGame();
  g.startHalo('zip');
  g.state = 'play';
  const w = g.world;
  const offered = [];
  g.offerBoons = (c) => offered.push(c);
  const it = new Interactables(g, new THREE.Scene());
  const lay = (spots) => {
    it.clear();
    for (const [x, z] of spots) it.list.push({ type: 'charge', x, y: w.heightAt(x, z), z, r: 4.2, t: 0, used: false, uses: 0, mesh: { material: null } });
    return it.list;
  };
  const at = (x, z = 0) => {
    Object.assign(g.pc.pos, { x, y: w.heightAt(x, z), z });
    it.update(1 / 60);
  };
  const ra = () => it.rally;
  const pointers = () => {
    const marks = [];
    it.draw({ add: (kind, ...a) => marks.push([kind, ...a]) }, 0);
    return marks.filter((m) => m[0] === 'pointer');
  };

  // going forward: one shrine just behind the first (the nearest), and two ahead, the nearer of
  // them in a straight line further round than the one off to the side
  let [s0, back, side, line] = lay([[300, 0], [230, 0], [400, 60], [415, 0]]);
  at(0);
  check('(the hero is on the start line, not yet going either way)', ra().dir === 0);
  at(100);
  check('setting off forward turns the chain that way', ra().dir === 1);
  at(300);
  check('the chain runs on round the ring, not back to a nearer shrine behind', s0.used && ra().target === side);
  check('taking the shrines in the order they come round, not the nearest ahead', Math.hypot(line.x - 300, line.z) < Math.hypot(side.x - 300, side.z));
  check('and the clock is timed over the straight line to it', Math.abs(ra().par - rallyPar(Math.hypot(100, 60))) < 1e-9);
  check('every arrow over a hoop points on round the ring', pointers().length === 3 && pointers().every((m) => Math.sin(m[8]) > 0));
  at(400, 60);
  at(415, 0);
  check('(two legs made)', ra().chain === 2 && line.used && ra().target === back);
  check('the shrine left behind is next a lap on, not a step back', Math.abs(ra().toX - (415 + L - 185)) < 1e-6 && Math.abs(ra().par - rallyPar(L - 185)) < 1e-9);
  check('and the HUD and minimap count it ahead, though its nearest copy is behind', ra().toX - g.pc.pos.x > L / 2 && back.x < g.pc.pos.x);
  at(1200, 0);
  at(230 + L, 0);
  check('come round to it again, the leg is made', back.used && offered.join() === '0,1,2,3' && !ra().target);

  // going the other way round, the same layout mirrored
  [s0, back, side, line] = lay([[-300, 0], [-230, 0], [-400, 60], [-415, 0]]);
  at(0);
  at(-100);
  check('setting off the other way turns the chain with them', ra().dir === -1);
  at(-300);
  check('and it runs on round that way', s0.used && ra().target === side);
  check('its arrows point that way too', pointers().length === 3 && pointers().every((m) => Math.sin(m[8]) < 0));

  // a shrine level with the last one, a few steps back across the strip, is beside it, not behind
  [s0, side, line] = lay([[300, 0], [294, -40], [345, 0]]);
  at(100);
  at(300);
  check('a shrine level with the last, a step back across the strip, comes next (not a lap on)', ra().target === side && Math.abs(ra().toX - 294) < 1e-9);

  // before the hero has set off, the chain runs to whichever is nearest
  lay([[-40, 0], [60, 0]]);
  at(0);
  const o = { x: 0, z: 0 };
  check('on the start line, the nearest shrine either way', it.nextRally(o) === it.list[0]);
  at(10);
  check('a few steps forward, the next one forward', it.nextRally(o) === it.list[1]);
  at(-10);
  check('it turns back only once the hero is back past the start line', it.nextRally(o) === it.list[0] && ra().dir === -1);
  at(L + 3);
  check('a lap on, it still runs forward', ra().dir === 1);
}

// ---------------------------------------------------------------- the bend (what the shaders do, on the CPU)

{
  check('every built-in shader bends: the chunks are patched', THREE.ShaderChunk.project_vertex.includes('ringBend') && THREE.ShaderChunk.worldpos_vertex.includes('ringBend') && THREE.ShaderChunk.common.includes('uniform vec4 uRing'));
  check('and the shadow pass reads the same uniform', THREE.ShaderLib.depth.uniforms.uRing === SHARED.uRing && THREE.ShaderLib.lambert.uniforms.uRing === SHARED.uRing);
  const flat = new THREE.Vector3(123, 4, 5);
  setRing(0);
  bendPoint(flat);
  check('a crater is not bent', flat.x === 123 && flat.y === 4 && !RING.on && SHARED.uRing.value[1] === 0);

  setRing(HALO.R, L, HALO.PLAY_HALF);
  ringCentre(5000);
  const here = bendPoint(new THREE.Vector3(5000, 2, 7));
  check('the ground at the camera stays where it is', Math.abs(here.x - 5000) < 1e-9 && Math.abs(here.y - 2) < 1e-9 && here.z === 7);
  const near = bendPoint(new THREE.Vector3(5010, 0, 0));
  check('ten metres ahead it has barely risen', Math.abs(near.y - (HALO.R - HALO.R * Math.cos(10 / HALO.R))) < 1e-9 && near.y < 0.13);
  const top = bendPoint(new THREE.Vector3(5000 + L / 2, 0, 0));
  check('half a lap ahead is straight overhead, two radii up', Math.abs(top.x - 5000) < 1e-6 && Math.abs(top.y - 2 * HALO.R) < 1e-6, `(${top.x.toFixed(2)}, ${top.y.toFixed(2)})`);
  const q1 = bendPoint(new THREE.Vector3(5000 + L / 4, 0, 0));
  check('a quarter of the way round stands level with the axis, a radius ahead', Math.abs(q1.x - (5000 + HALO.R)) < 1e-6 && Math.abs(q1.y - HALO.R) < 1e-6);
  const a = bendPoint(new THREE.Vector3(5300, 3, 1));
  const b = bendPoint(new THREE.Vector3(5300 - 2 * L, 3, 1));
  check('a thing and its copy a lap away are drawn in the same place', a.distanceTo(b) < 1e-6);

  // culling agrees with the bend: a box half a lap ahead is overhead, and a camera looking up sees it
  const cam = new THREE.PerspectiveCamera(80, 1.6, 0.1, 2 * HALO.R + 300);
  cam.position.set(5000, 2, 0);
  cam.lookAt(5000, 100, -0.01);
  cam.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const box = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6));
  new THREE.Scene().add(box);
  box.position.set(5000 + L / 2, 3, 0);
  box.updateMatrixWorld();
  check('a camera looking straight up sees the far side of the ring', frustum.intersectsObject(box));
  setRing(0);
  check('which a flat world would cull', !frustum.intersectsObject(box));
  setRing(HALO.R, L, HALO.PLAY_HALF);
  box.position.set(5000 + 30, 3, 0); // ahead and low: below a camera looking straight up
  box.updateMatrixWorld();
  check('and things out of view are still culled', !frustum.intersectsObject(box));
  // the post pipeline's full-screen passes are drawn outside any scene, by cameras of their own: never bent
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  ortho.updateMatrixWorld();
  const of = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(ortho.projectionMatrix, ortho.matrixWorldInverse));
  ringCentre(5000);
  check('a full-screen pass is never bent out of its own view', of.intersectsObject(quad));
  setRing(0);
}

// ---------------------------------------------------------------- the picture of a ring (no renderer: the scene graph only)

{
  const scene = new THREE.Scene();
  const b = new SceneBuilder(scene);
  b.detail = 0.3;
  const t0 = performance.now();
  buildRing(b, ring);
  const ms = performance.now() - t0;
  const meshes = [];
  b.group.traverse((o) => o.isMesh && meshes.push(o));
  const terrain = meshes.filter((m) => m.material === b.mats.terrain);
  const cells = terrain.reduce((n, m) => n + m.geometry.index.count / 6, 0);
  check('the ring is drawn: its ground in chunks all the way round', terrain.length === HALO.NX / 24 && cells === HALO.NX * (ring.nz - 1), `${terrain.length} chunks, ${cells} cells`);
  let spanLo = Infinity;
  let spanHi = -Infinity;
  for (const m of terrain) {
    m.geometry.computeBoundingBox();
    spanLo = Math.min(spanLo, m.geometry.boundingBox.min.x);
    spanHi = Math.max(spanHi, m.geometry.boundingBox.max.x);
  }
  check('which meet end to end, from the start line round to it again', spanLo === 0 && Math.abs(spanHi - L) < 1e-6);
  const walls = meshes.filter((m) => m.material && m.material.customProgramCacheKey && m.material.customProgramCacheKey() === 'ringwall');
  check('with a wall along each side of every chunk', walls.length === terrain.length);
  const wallTop = Math.max(...walls.map((m) => (m.geometry.computeBoundingBox(), m.geometry.boundingBox.max.y)));
  check('standing well above the rim', wallTop === HALO.WALL_TOP);
  check('and the map textures wrap round the ring', b.ceilTex.wrapS === THREE.RepeatWrapping && b.maskTex.wrapS === THREE.RepeatWrapping && b.ceilTex.image.width === HALO.NX);
  check('the bend is on for it', RING.on && SHARED.uRing.value[1] === Math.fround(HALO.R) && SHARED.uRing.value[2] === L);
  const u = SHARED.uCeilUV.value;
  const cellOf = (x, z) => [(x * u.x + u.z) * HALO.NX - 0.5, (z * u.y + u.w) * ring.nz - 0.5];
  const [ci, cj] = cellOf(25, -HALO.ZH);
  check('world x and z map to the map cells', Math.abs(ci - 10) < 1e-6 && Math.abs(cj) < 1e-6, `${ci}, ${cj}`);
  check('cloud shadows repeat a whole number of times round', Math.abs(((L * SHARED.uCloudSh.value.y) % 1) - 0) < 1e-9 || Math.abs(((L * SHARED.uCloudSh.value.y) % 1) - 1) < 1e-9);
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(L * 2 + 20, 3, 0);
  ringFrame(b, ring, cam);
  const k0 = b.tu.uKick.value[0];
  check('the ramp markings follow the hero round', Math.abs(ring.wrapDx(k0.x - cam.position.x)) < 600);
  const shown = b.ringScatter.filter((m) => m.visible).length;
  check('ground cover far round the ring is not drawn', shown > 0 && shown < b.ringScatter.length / 2, `${shown} of ${b.ringScatter.length}`);
  check('the whole picture builds in reasonable time', ms < 8000, `${ms.toFixed(0)} ms`);
  setRing(0);
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail && !r.ok ? '  (' + r.detail + ')' : r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
