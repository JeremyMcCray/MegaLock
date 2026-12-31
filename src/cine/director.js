// The hero films: a short reveal trailer for each hero, played from the Watch button on the title
// screen (../main.js: playFilm). A film is data and a few functions (films/<id>.js); this runs it, on
// the game's own renderer, camera, effects and sound, and puts everything back afterwards.
//
// A film:
//
//   export default {
//     id: 'zip', name: 'ZIP', line: 'DELIVERS!',      the name ('\n' breaks it over two lines) and the line on the card
//     bpm: 150,
//     set: { stage: 'verdant', seed: 7, look: 'night' } or { floor: { color: 0x222222 }, look: 'void' },     (set.js, looks.js)
//     build(s) {},                      once: everyone and everything in the film (s.mob, s.boss, s.actor, s.prop)
//     shots: [{
//       len: 2.4 (seconds) or beats: 4,
//       start(s) {},                    the cut: put everything where this shot begins
//       cues: [[0.8, (s) => {}], ...],  things that happen once, at a time in the shot
//       play(s, t, dt) {},              every frame: move the figures, aim the lens, draw the lettering
//     }, ...],
//     score(m, s) {},                   the music (score.js)
//     splash: { ... },                  the card it ends on (splash.js)
//     end: roster(),                    or another last shot in its place (roster.js, for the tall ones)
//     open: opening({ ... }),           a shot before all the others: the same grid of heroes, to begin on (roster.js).
//                                       It counts as shot 0, and the film then ends on the last of its own, with no card;
//                                       or, with end: closing({ ... }), back on that grid, its last frame the same as its first
//     tall: true,                       made for a phone held upright (shorts/): 9 wide to 16 high, no bars,
//   }                                   no word about skipping, and no dark at either end, as it plays in a loop
//
// Time. A shot lasts `len` seconds of the clock, and the music goes by the clock. What a shot is
// given as `t` is its own time: the same as the clock, until the shot is slowed (s.slow = 0.2) or
// held still for a blow (s.hold(0.08)). So move things by `t`, and slowing the shot slows them all.
// `s.rt` is the shot's time by the clock.
//
// Every frame play() sets things outright from `t`; what it does not set stays as it was. The lens
// goes back to plain (no roll, shift or sway), and s.slow, s.speed, s.fade, the grade and the sun to normal, at each cut.

import * as THREE from 'three';
import { SHARED, RING, setRing, ringCentre, setAtmosphere, lit, ink, outline, hooks, GLOW_ATTR, RIM, HEADLIGHT } from '../gfx.js';
import { SceneBuilder } from '../scene.js';
import { merge } from '../geo.js';
import { CHARACTERS } from '../data.js';
import { Actor, Mobs, Boss, hullOf } from './actor.js';
import { stageWorld, lookOf, levelGround, studioFloor } from './set.js';
import { splashShot } from './splash.js';
import { Layer, paint, measure } from './type.js';
import { Backdrop } from './backdrop.js';
import { Score } from './score.js';
import { mood, sunAt, MOODS } from './looks.js';
import { clamp, lerp, mulberry32, ease, span } from './kit.js';

const STEP = 1 / 30; // the longest step of a film's time taken in one go
const WARM = 3; // frames drawn in the dark first, while the shaders are made
const PLAY_LENS = Math.tan((80 * Math.PI) / 360); // half of what the lens takes in in play, at a metre
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const vec = (p, out) => (Array.isArray(p) ? out.fromArray(p) : p.isVector3 ? out.copy(p) : p.pos ? out.copy(p.pos) : out.set(p.x, p.y, p.z));

// ------------------------------------------------------------------ the lens

/**
 * The film's camera. Aim it every frame in play(): with set() (where it is, what it looks at) or
 * on() (round a figure). It keeps itself above the ground.
 */
class Lens {
  constructor(s) {
    this.s = s;
    this.pos = new THREE.Vector3(0, 1.6, 6);
    this.at = new THREE.Vector3(0, 1.2, 0);
    this.trauma = 0;
    this.plain();
  }

  plain() {
    this.fov = 40;
    this.roll = 0;
    this.sx = this.sy = 0;
    this.hand = 0;
    this.low = 0.18;
  }

  /** At `pos`, looking at `at` ([x, y, z], a Vector3, or a figure), `fov` degrees tall, rolled `roll` radians (+ tips the picture anticlockwise). */
  set(pos, at, fov = this.fov, roll = this.roll) {
    vec(pos, this.pos);
    vec(at, this.at);
    this.fov = fov;
    this.roll = roll;
    return this;
  }

  /**
   * Round a figure (an Actor, Mob or Boss, or a point). o: yaw: where from, against the way it faces
   * (0 its face, PI/2 its left, PI its back, -PI/2 its right); fixed: true takes `yaw` as a heading
   * in the world, so the lens does not swing with the figure; dist; up: how high above its feet the
   * lens is; aim: how high the point looked at is; side: metres that point is moved to the picture's
   * right (so the figure stands left of the middle); fov, roll.
   */
  on(who, o = {}) {
    const p = vec(who, _v);
    const { yaw = 0, dist = 5, up = 1.4, aim = 1.2, side = 0 } = o;
    const h = (o.fixed ? 0 : who.yaw || 0) + yaw;
    const rx = Math.cos(h); // the picture's right, for a lens on heading h looking back
    const rz = -Math.sin(h);
    this.pos.set(p.x + Math.sin(h) * dist, p.y + up, p.z + Math.cos(h) * dist);
    this.at.set(p.x + rx * side, p.y + aim, p.z + rz * side);
    if (o.fov !== undefined) this.fov = o.fov;
    if (o.roll !== undefined) this.roll = o.roll;
    return this;
  }

  /** Slide the whole picture without turning the lens: parts of the screen's width right and height up (0.2 is a fifth). */
  shift(x, y = 0) {
    this.sx = x;
    this.sy = y;
    return this;
  }

  /** A jolt, 0..1: it dies away by itself. A footfall 0.15, a blow 0.4, the end of the world 1. */
  shake(v) {
    this.trauma = Math.min(1, Math.max(this.trauma, v * (this.s.calm ? 0.25 : 1)));
    return this;
  }

  /** Put it on the game's camera. */
  apply(cam, dt, W, H) {
    const s = this.s;
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const T = s.T;
    const k = this.trauma ** 1.6;
    const n = (r, q) => Math.sin(T * r + q) * 0.6 + Math.sin(T * r * 2.3 + q * 3) * 0.4;
    cam.position.copy(this.pos);
    if (!s.flying) cam.position.y = Math.max(cam.position.y, s.ground(cam.position.x, cam.position.z) + this.low);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.at);
    const jx = n(41, 1) * k * 0.05 + n(1.1, 2) * this.hand * 0.012;
    const jy = n(47, 5) * k * 0.05 + n(0.9, 8) * this.hand * 0.012;
    cam.rotateY(jx);
    cam.rotateX(jy);
    cam.rotateZ(this.roll + n(37, 3) * k * 0.05 + n(0.7, 4) * this.hand * 0.006);
    // a narrow window keeps most of the width of the picture, by opening the lens
    const wide = W / H;
    let tan = Math.tan((clamp(this.fov, 4, 130) * Math.PI) / 360);
    if (wide < 1.5) tan *= Math.min(1.7, 1.5 / wide);
    cam.fov = (Math.atan(tan) * 360) / Math.PI;
    cam.setViewOffset(W, H, -this.sx * W, this.sy * H, W, H); // also rebuilds the projection
    cam.updateMatrixWorld();
  }
}

// ------------------------------------------------------------------ a film running

/** Everything one step of SHARED can hold, kept and put back. */
const keep = (v) => (v && v.slice ? v.slice() : v && v.clone && !v.isTexture ? v.clone() : v);
const restore = (u, v) => {
  if (u.value && u.value.set && v && v.slice) u.value.set(v);
  else if (u.value && u.value.copy && v && !v.isTexture && !u.value.isTexture) u.value.copy(v);
  else u.value = v;
};

/**
 * One showing of a film. `stage` is the game, or a stand-in with the same few things (tools/lib/filmshot.mjs):
 * { scene, camera, fx, lighting, post, audio, builder, viewHeight, leaveTitleShot }.
 * Call update(dt) every frame with real seconds, then draw the scene; it returns false once the film
 * is over and everything is back as it was. This object is the `s` a film's functions are given.
 *
 *   s.hero                 the hero (actor.js: Actor)          s.ch     its entry in data.js
 *   s.actor(id, skin)      another figure                      s.mob(type, {x, z, yaw...})   a creature
 *   s.boss(id, {...})      a boss                              s.mobs.list   every creature
 *   s.prop(what, o)        a thing: a geometry, a list of parts (../geo.js), or any Object3D
 *   s.spot(o)              a spotlight with a beam you can see
 *   s.only(a, b, ...)      show these figures and things and hide all the others
 *   s.cam                  the lens                            s.fx, s.batch   the game's effects (../fx.js)
 *   s.ink, s.back          flat artwork in front, and behind (type.js: Layer); cleared every frame
 *   s.flash(color, secs), s.impact(), s.hold(secs), s.slow, s.speed (0..1 streaks), s.fade (0..1), s.fadeTo (its colour)
 *   s.bars                 how tall the letterbox bars are (of 100; 7 unless a film says otherwise, 0 in a tall one)
 *   s.grade                { exposure, saturation, contrast, tint, vignette, bloom, threshold }
 *   s.light(look)          change the light for good (looks.js)     s.sunFrom(up, yaw)   move the sun, for this shot
 *   s.scenery(on)          the stage and its sky, or neither
 *   s.sfx(name, vol, pitch)  one of the game's sounds (../audio.js)     s.hit(id, vol, pitch)  a drum of the score's, now
 *   s.ground(x, z)         how high the ground is              s.rnd()    random numbers, the same every showing
 */
export class Cine {
  constructor(stage, film, { skin = '', onEnd = null, calm = false } = {}) {
    this.stage = stage;
    this.film = film;
    this.onEnd = onEnd;
    this.calm = calm; // the player has asked their system for less motion
    this.ch = CHARACTERS.find((c) => c.id === film.id);
    if (!this.ch) throw new Error(`film: no hero "${film.id}"`);
    this.fx = stage.fx;
    this.batch = stage.fx.batch;
    this.camera = stage.camera;
    this.rnd = mulberry32(4711);
    this.over = false;
    this.leaving = -1;
    this.warm = WARM;
    this.actors = [];
    this.bosses = [];
    this.props = [];
    this.T = this.t = this.rt = 0;
    this.i = -1;
    this.moved = 0; // the film's own time that has gone by this frame
    this.slow = 1;
    this.speed = 0;
    this.fade = 0;
    this.fadeTo = 0x000000;
    this.bars = film.tall ? 0 : 7;
    this.holdT = 0;
    this.flashes = [];
    this.flashLog = []; // when the screen flashed, and which cues have come: for tools/lib/filmcheck.mjs
    this.cueLog = [];
    this.impactT = 0;
    this.flying = false;
    this.ink = new Layer();
    this.back = new Layer();
    this.top = new Layer(); // the bars, flashes and fades
    this.beneath = new Layer(); // a fade goes under the lettering
    this.cam = new Lens(this);

    if (stage.leaveTitleShot) stage.leaveTitleShot();
    this.saveStage();
    try {
      this.root = new THREE.Group();
      stage.scene.add(this.root);
      this.backdrop = new Backdrop(this.back);
      this.root.add(this.backdrop.mesh);
      this.buildSet(film.set || {});
      this.hero = this.actor(film.id, skin);
      this.star = this.actor(film.id, skin); // the figure on the splash card: its own, so that nothing a shot did to the hero shows
      this.star.visible = false;
      this.mobs = new Mobs(this);
      if (film.build) film.build(this);
      this.timeline();
      this.cut(0);
      const r = stage.renderer;
      if (r && r.compile) r.compile(stage.scene, this.camera);
    } catch (e) {
      try {
        this.dispose();
      } catch (_) {
        // half built, it may not come apart cleanly: the first error is the one to hear about
      }
      throw e;
    }
  }

  // ---------------------------------------------------------------- the game's things, borrowed

  saveStage() {
    const { scene, lighting, fx } = this.stage;
    const ours = new Set([lighting.hemi, lighting.sun, fx.points, fx.dustPts, fx.boltMesh, ...Object.values(fx.batch.kinds).map((k) => k.mesh)]);
    this.hidden = scene.children.filter((o) => !ours.has(o) && o.visible);
    for (const o of this.hidden) o.visible = false;
    this.shared = {};
    for (const k in SHARED) this.shared[k] = keep(SHARED[k].value);
    this.ringWas = { ...RING };
    this.near = [this.camera.near, this.camera.far];
    if (RING.on) setRing(0);
    this.camera.far = 900;
    this.wasFx = { ...this.stage.post.fx };
    this.clearFx();
  }

  clearFx() {
    const fx = this.fx;
    for (let i = 0; i < fx.pLife.length; i++) if (fx.pLife[i] > 0) fx.pLife[i] = 1e-6;
    for (let i = 0; i < fx.dLife.length; i++) if (fx.dLife[i] > 0) fx.dLife[i] = 1e-6;
    fx.bolts.length = fx.rings.length = fx.slashes.length = fx.numbers.length = 0;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.strike();
    } finally {
      this.giveBack(); // whatever state the film was in, the game gets its own things back
    }
  }

  /** Take down everything the film put up. */
  strike() {
    if (this.score) this.score.close(0.5);
    this.clearFx();
    this.batch.begin();
    this.batch.end();
    for (const a of [...this.actors, ...this.bosses]) a.dispose();
    if (this.mobs) this.mobs.dispose();
    if (this.backdrop) this.backdrop.dispose();
    if (this.root) {
      this.root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.isInstancedMesh || o.isLight) o.dispose();
      });
      this.root.removeFromParent();
    }
    if (this.site) {
      this.site.dispose();
      this.site.sky.mesh.visible = false;
    }
  }

  /** The game's scene, light, lens and effects as they were. */
  giveBack() {
    const { stage } = this;
    if (this.root) this.root.removeFromParent();
    for (const o of this.hidden) o.visible = true;
    const look = stage.builder && stage.builder.look;
    if (look) {
      stage.lighting.setLook(look);
      stage.post.setLook(look);
      stage.fx.setLook(look);
    }
    for (const k in SHARED) restore(SHARED[k], this.shared[k]);
    const r = this.ringWas;
    if (r.on) {
      setRing(r.R, r.L, r.half);
      ringCentre(r.x);
    }
    Object.assign(stage.post.fx, this.wasFx);
    [this.camera.near, this.camera.far] = this.near;
    this.camera.up.set(0, 1, 0);
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    const { ctx, canvas } = this.fx;
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  // ---------------------------------------------------------------- the set

  buildSet(set) {
    const { stage } = this;
    // one builder of the films' own, kept between showings so its shaders are only made once
    this.site = stage.filmSite || (stage.filmSite = new SceneBuilder(stage.scene));
    this.site.detail = stage.builder ? stage.builder.detail : 1;
    this.site.sky.mesh.visible = true;
    const look = lookOf(set);
    this.world = null;
    if (set.stage) {
      this.world = stageWorld(set);
      this.site.build(this.world, look);
    } else {
      this.site.dispose();
      levelGround();
      if (set.floor !== null) this.floor = this.prop(studioFloor(set.floor || {}), { ink: false });
    }
    SHARED.uNear.value.set(set.near || 0.4, (set.near || 0.4) * 3);
    this.light(look);
  }

  /** Light the set another way: a look (looks.js: mood), or the name of a mood. */
  light(look) {
    if (typeof look === 'string') look = MOODS[look] || mood(look);
    const { lighting, post, fx } = this.stage;
    this.look = look;
    setAtmosphere(look);
    this.site.sky.setLook(look);
    lighting.setLook(look);
    post.setLook(look);
    fx.setLook(look);
    this.regrade();
    return this;
  }

  regrade() {
    const l = this.look;
    this.grade = { exposure: l.exposure, saturation: l.grade.saturation, contrast: l.grade.contrast, tint: l.grade.tint.slice(), vignette: l.grade.vignette, bloom: l.bloom.strength, threshold: l.bloom.threshold };
  }

  /**
   * Bring the sun round for this shot only, `up` degrees high on heading `yaw`, as a crew moves its
   * lamps between set-ups: a face is best lit from ahead of it and to one side. The sun in the sky goes with it.
   */
  sunFrom(up, yaw) {
    const d = sunAt(up, yaw);
    SHARED.uSunDir.value.fromArray(d);
    SHARED.uFillDir.value.set(-d[0], 0.35, -d[2]).normalize();
    this.stage.lighting.sun.position.fromArray(d);
    this.sunMoved = true;
    return this;
  }

  /** The stage, its sky and the studio floor: seen or not. Without them the background is what `back` draws, or black. */
  scenery(on = true) {
    if (this.site.group) this.site.group.visible = on;
    this.site.sky.mesh.visible = on;
    if (this.floor) this.floor.visible = on;
    return this;
  }

  /** The sky alone (off: black, or what `back` draws). */
  sky(on = true) {
    this.site.sky.mesh.visible = on;
    return this;
  }

  /** How high the ground is at (x, z). */
  ground(x, z) {
    return this.world ? this.world.heightAt(x, z) : 0;
  }

  // ---------------------------------------------------------------- the cast

  /** A figure of hero `id` (this film's by default). */
  actor(id = this.film.id, skin = '') {
    const ch = CHARACTERS.find((c) => c.id === id);
    if (!ch) throw new Error(`film: no hero "${id}"`);
    const a = new Actor(this, ch, skin);
    this.actors.push(a);
    return a;
  }

  /** A creature: grub skitter brute spitter wisp bloat shade lancer (../enemies.js: ENEMY_TYPES). */
  mob(type, o = {}) {
    return this.mobs.add(type, o);
  }

  boss(id, o = {}) {
    const b = new Boss(this, id, o);
    this.bosses.push(b);
    return b;
  }

  /**
   * A thing in the scene. `what`: a list of parts (../geo.js: P, T, part), a geometry with vertex
   * colours, or an Object3D made elsewhere. o: { ink: true (the dark line round it), smooth: false
   * (true melts the parts into one rounded skin, as the creatures are; otherwise they keep their
   * edges), mat (another material), at: [x, y, z], yaw, scale }. Returns the mesh: move it with its
   * position, rotation and scale.
   */
  prop(what, o = {}) {
    let mesh = what;
    if (!what.isObject3D) {
      const geo = what.isBufferGeometry ? what : merge(what, o.smooth ? {} : { raw: true });
      mesh = new THREE.Mesh(geo, o.mat || this.mat);
      mesh.castShadow = mesh.receiveShadow = true;
      if (o.ink !== false && !o.mat) outline(mesh, this.line, o.smooth ? null : hullOf(geo));
    }
    mesh.frustumCulled = false;
    if (o.at) mesh.position.fromArray(o.at);
    if (o.yaw) mesh.rotation.y = o.yaw;
    if (o.scale) mesh.scale.setScalar(o.scale);
    this.root.add(mesh);
    this.props.push(mesh);
    return mesh;
  }

  /** The materials of the films' props: a cel-shaded surface in its vertex colours, and its ink line. */
  get mat() {
    return this._mat || (this._mat = lit({ key: 'filmprop', ...hooks(GLOW_ATTR, { post: RIM(0.4, 2.8) + HEADLIGHT(0.8) }) }));
  }
  get line() {
    return this._line || (this._line = ink({ key: 'filmprop', width: 1.1 }));
  }

  /**
   * A spotlight. o: { from: [x, y, z], at: [x, y, z], angle: 0.3 (radians, half the cone), color, power: 60,
   * beam: 0.16 (how plainly the beam itself shows, 0 for none) }. Returns it: change `from`, `at`
   * (Vector3), `power`, `beam`, `color` (a THREE.Color) and `on` when you like.
   */
  spot(o = {}) {
    const l = new THREE.SpotLight(o.color === undefined ? 0xffffff : o.color, 1, 0, o.angle || 0.3, 0.25, 1);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 40, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    cone.frustumCulled = false;
    cone.userData.beam = true;
    const spot = { light: l, cone, from: new THREE.Vector3(0, 8, 0), at: new THREE.Vector3(), power: o.power === undefined ? 60 : o.power, beam: o.beam === undefined ? 0.16 : o.beam, color: l.color, on: o.on !== false };
    if (o.from) spot.from.fromArray(o.from);
    if (o.at) spot.at.fromArray(o.at);
    this.root.add(l, l.target, cone);
    (this.spots || (this.spots = [])).push(spot);
    return spot;
  }

  /** Show these and hide every other figure, creature and prop. */
  only(...list) {
    const on = new Set(list.flat());
    for (const a of [...this.actors, ...this.bosses, ...this.mobs.list]) a.visible = on.has(a);
    for (const p of this.props) if (p !== this.floor) p.visible = on.has(p);
    return this;
  }

  // ---------------------------------------------------------------- on the screen

  /** The whole screen in one colour, dying away over `secs`. */
  flash(color = 0xffffff, secs = 0.25, alpha = 1) {
    this.flashes.push({ color, secs, t: 0, alpha: alpha * (this.calm ? 0.35 : 1) });
    if (alpha > 0.35) this.flashLog.push(this.T);
    return this;
  }

  /** The frame everything lands on: two beats of hard black and white, the second a negative, and a held breath. */
  impact(secs = 0.13) {
    if (!this.calm) this.impactT = this.impactL = secs;
    this.flashLog.push(this.T, this.T);
    return this.hold(secs);
  }

  /** Everything stands still for `secs` of the clock. */
  hold(secs) {
    this.holdT = Math.max(this.holdT, secs);
    return this;
  }

  // ---------------------------------------------------------------- sound

  sfx(name, vol = 1, pitch = 1) {
    if (this.warm <= 0 || this.T > 0) this.stage.audio.play(name, vol, pitch);
    return this;
  }

  /** One of the score's drums, struck now: for a blow whose moment the picture decides. */
  hit(id, vol = 1, pitch = 1) {
    this.score.strikeNow(id, vol, pitch);
    return this;
  }

  // ---------------------------------------------------------------- running it

  timeline() {
    const { film } = this;
    const bpm = film.bpm || 120;
    this.shots = film.shots.map((sh) => ({ ...sh, secs: sh.beats ? (sh.beats * 60) / bpm : sh.len }));
    if (film.open) this.shots.unshift(film.open(this, film));
    if (film.end || film.splash || !film.open) this.shots.push(film.end ? film.end(this, film) : splashShot(this, film));
    this.starts = [];
    let at = 0;
    for (const sh of this.shots) {
      if (!(sh.secs > 0)) throw new Error('film: a shot needs a `len` in seconds or `beats`');
      this.starts.push(at);
      at += sh.secs;
      sh.cues = (sh.cues || []).slice().sort((a, b) => a[0] - b[0]);
    }
    /** How long the film is (s). */
    this.length = at;
    this.score = new Score(bpm, this.starts);
    if (film.score) film.score(this.score, this);
    this.score.ready();
  }

  get shot() {
    return this.shots[this.i];
  }

  /** The number of the card the film ends on, or -1 if it has none. */
  get cardAt() {
    return this.shots[this.shots.length - 1].splash ? this.shots.length - 1 : -1;
  }

  cut(i) {
    this.i = i;
    this.t = this.rt = 0;
    this.cue = 0;
    this.slow = 1;
    this.speed = 0;
    this.fade = 0;
    this.fadeTo = 0x000000;
    this.holdT = 0;
    this.impactT = 0;
    this.cam.plain();
    if (this.sunMoved) this.light(this.look);
    this.sunMoved = false;
    this.regrade();
    if (!this.shot.keepFx) this.clearFx();
    this.flying = !!this.shot.splash;
    if (this.shot.start) this.shot.start(this);
    this.run(0);
  }

  /** `h` seconds of the clock, all within one shot. */
  run(h) {
    let dt = h;
    if (this.holdT > 0) {
      dt = Math.max(0, h - this.holdT);
      this.holdT = Math.max(0, this.holdT - h);
    }
    dt *= Math.max(0, this.slow);
    this.rt += h;
    this.t += dt;
    this.moved += dt;
    this.ink.clear();
    this.back.clear();
    this.batch.begin();
    const { shot, t } = this;
    while (this.cue < shot.cues.length && shot.cues[this.cue][0] <= t + 1e-6) {
      this.cueLog.push(`${this.i}:${this.cue}`);
      shot.cues[this.cue++][1](this);
    }
    if (this.film.always) this.film.always(this, dt);
    if (shot.play) shot.play(this, t, dt);
    for (const a of this.actors) if (a.visible) a.step(dt);
    for (const b of this.bosses) if (b.visible || b.rig.group.visible) b.step(dt);
    this.mobs.step(dt);
    if (shot.after) shot.after(this, t, dt); // for what has to know where the figures' hands ended up
  }

  /** The film on by `dt` real seconds. False when it is over. */
  update(dt) {
    if (this.over) return false;
    this.moved = 0;
    const W = this.fx.canvas ? this.fx.canvas.width : 1600;
    const H = this.fx.canvas ? this.fx.canvas.height : 900;
    this.ink.w = this.back.w = this.top.w = this.beneath.w = (50 * W) / Math.max(1, H);
    let left = dt;
    if (this.warm > 0) {
      this.warm--;
      left = 0;
      if (this.warm === 0) this.score.open(this.stage.audio);
      this.run(0);
    }
    while (left > 1e-7) {
      const room = this.shot.secs - this.rt;
      if (room <= 1e-6) {
        if (this.i + 1 >= this.shots.length) {
          this.finish();
          return false;
        }
        this.cut(this.i + 1);
        continue;
      }
      const h = Math.min(left, STEP, room);
      this.T += h;
      this.run(h);
      left -= h;
    }
    if (this.leaving >= 0) {
      this.leaving += dt;
      if (this.leaving > 0.22) {
        this.finish();
        return false;
      }
    }
    if (this.warm <= 0) this.score.pump(this.T);
    this.show(dt, W, H);
    return true;
  }

  /** Stop here: a quick fade, and out. */
  skip() {
    if (this.leaving < 0 && !this.over) {
      this.leaving = 0;
      this.score.close(0.2);
    }
  }

  finish() {
    if (this.over) return;
    this.over = true;
    this.dispose();
    if (this.onEnd) this.onEnd();
  }

  /** Everything this frame has settled on, put into the scene. */
  show(dt, W, H) {
    const { stage, camera, fx, grade } = this;
    this.cam.apply(camera, dt, W, H);
    this.site.update(camera, stage.viewHeight || 720);
    SHARED.uPlayer.value.copy(this.hero.pos);
    this.mobs.render();
    for (const s of this.spots || []) this.aimSpot(s);
    fx.update(this.moved, camera);
    this.batch.end();

    // the grade; an impact is two hard frames of it
    const g = { ...grade };
    this.impactT = Math.max(0, this.impactT - dt);
    if (this.impactT > 0) {
      g.saturation = 0;
      g.contrast = this.impactT > this.impactL / 2 ? 3.4 : -3;
      g.vignette = 0;
      g.tint = [1, 1, 1];
    }
    this.shown = g;
    this.applyGrade(g);
    this.backdrop.update(stage.post.hdr === false ? { ...grade, saturation: 1, contrast: 1, tint: [1, 1, 1] } : grade);
    const pf = stage.post.fx;
    pf.speed = this.speed;
    pf.hurt = pf.lowHp = pf.fade = 0;

    // the ink lines are made for the wide lens of play: in a long one they would come out thicker
    if (this.film.tall) SHARED.uInk.value = Math.tan((camera.fov * Math.PI) / 360) / PLAY_LENS;
    this.titles(dt);
    if (fx.ctx) for (const layer of this.layers) paint(fx.ctx, layer, W, H);
  }

  /** What is painted over the picture, from the bottom up. */
  get layers() {
    return [this.beneath, this.ink, this.top];
  }

  aimSpot(s) {
    const { light, cone } = s;
    light.position.copy(s.from);
    light.target.position.copy(s.at);
    light.target.updateMatrixWorld();
    const d = _v.subVectors(s.at, s.from).length() || 1;
    light.intensity = s.on ? s.power * d : 0; // as bright on what it is aimed at however far off it hangs
    const r = Math.tan(light.angle) * d;
    cone.visible = s.on && s.beam > 0;
    cone.position.copy(s.from);
    cone.scale.set(r, d, r);
    cone.quaternion.setFromUnitVectors(_w.set(0, -1, 0), _v.divideScalar(d));
    cone.material.color.copy(s.color).multiplyScalar(s.beam);
  }

  applyGrade(g) {
    const { post } = this.stage;
    post.exposure = g.exposure;
    if (!post.finalMat) {
      if (post.renderer) post.renderer.toneMappingExposure = g.exposure;
      return;
    }
    const u = post.finalMat.uniforms;
    u.uExposure.value = g.exposure;
    u.uSaturation.value = g.saturation;
    u.uContrast.value = g.contrast;
    u.uTint.value.fromArray(g.tint);
    u.uVignette.value = g.vignette;
    post.bloomStrength = g.bloom;
    post.downMat.uniforms.uThreshold.value = g.threshold;
  }

  titles(dt) {
    const L = this.top;
    const under = this.beneath;
    L.clear();
    under.clear();
    if (this.fade > 0) under.fill(this.fadeTo, { alpha: clamp(this.fade, 0, 1) });
    // the bars close in as the film starts and draw back for the card
    const want = this.shot.splash ? 0 : this.bars;
    if (this.barH === undefined) this.barH = 0;
    this.barH = this.shot.splash ? 0 : lerp(this.barH, want, 1 - Math.exp(-9 * dt));
    if (this.barH > 0.05) {
      L.rect(-L.w - 1, 50 - this.barH, L.w * 2 + 2, this.barH + 1, 0x000000);
      L.rect(-L.w - 1, -51, L.w * 2 + 2, this.barH + 1, 0x000000);
    }
    this.flashes = this.flashes.filter((f) => f.t < f.secs);
    for (const f of this.flashes) {
      L.fill(f.color, { alpha: f.alpha * (1 - ease.out(f.t / f.secs)) });
      f.t += dt;
    }
    // out of the dark, and back into it
    const left = this.length - this.T;
    const ends = this.film.tall ? 0 : Math.max(1 - span(this.T, 0, 0.3), 1 - span(left, 0, 0.35));
    const dark = Math.max(this.warm > 0 ? 1 : 0, ends, this.leaving >= 0 ? span(this.leaving, 0, 0.2) : 0);
    if (dark > 0) L.fill(0x000000, { alpha: dark });
    if (this.film.tall) return;
    const hint = Math.min(span(this.T, 0.5, 0.9), 1 - span(this.T, 3, 3.6)) * 0.6;
    if (hint > 0) {
      const text = 'ANY KEY TO SKIP';
      L.text(text, L.w - 4 - measure(text, 1.9, 1.4), -47.6, 1.9, 0xffffff, { track: 1.4, alpha: hint });
    }
  }
}
