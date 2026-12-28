// Who is in a hero film (director.js): the heroes (Actor), the horde (Mob) and the bosses (Boss).
// All of them are the game's own models. A film puts them where it wants them every frame and tells
// them what to do; nothing here thinks for itself.
//
// Every yaw in a film is a heading: 0 faces +Z, PI/2 faces +X (kit.js: heading, ahead). A figure's
// left is its own left.

import * as THREE from 'three';
import { PlayerModel, reach, LOWER, HIP } from '../playermodel.js';
import { buildGeo, filmMaterials, makeBossRig, ENEMY_TYPES, BOSSES, AFFIXES } from '../enemies.js';
import { lit, glow, ink, outline, hooks, GLOW_ATTR, RIM, HEADLIGHT } from '../gfx.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, TAU } from '../util.js';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const vec = (v, out) => (Array.isArray(v) ? out.fromArray(v) : out.copy(v));

/** A flat unlit colour, for silhouettes and light sources. */
const flats = new Map();
export function flat(color, power = 1) {
  const k = `${color}:${power}`;
  if (!flats.has(k)) flats.set(k, glow({ key: 'filmflat' + power, color, vertexColors: false, power, fog: false }));
  return flats.get(k);
}

/**
 * A faceted model with its corners joined, to draw its ink line from (gfx.js: outline): it has a
 * normal a face, and the line needs one a corner, or it would come apart at the edges.
 */
export function hullOf(geometry) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geometry.attributes.position.clone());
  if (geometry.index) g.setIndex(geometry.index.clone());
  const hull = mergeVertices(g, 1e-3);
  hull.computeVertexNormals();
  return hull;
}

// ------------------------------------------------------------------ heroes

/**
 * A hero (PlayerModel) that acts. Set its fields and it does the rest:
 *
 *   pos, yaw     where its feet are, and where it faces. Moving `pos` makes it run, in step with
 *                how fast it goes: its velocity is read off how far it moved (or set `vel` yourself
 *                with `auto = false`). Use place() to put it somewhere else on a cut.
 *   state        what its body does, as in play: 'RUN' (stands, walks, runs by speed), 'CROUCH',
 *                'SLIDE', 'DASH', 'AIR DASH', 'AIR', 'SURF', 'SWING', 'MANTLE', 'WALL SLIDE',
 *                'PLANT' (Coil). '' (the default) is RUN on the ground and AIR above it.
 *   pose(...)    joints laid over that, each by name:
 *                  armL armR   the arm forward and up (0 hangs, 1.57 straight ahead, 3.1 overhead; - is back)
 *                  sprL sprR   the arm out to the side     elbL elbR   the elbow bent (0 straight, 2.5 folded)
 *                  legL legR   the leg forward (- is back)  kneeL kneeR the knee bent   splay  legs apart
 *                  lean        the body tipped forward     roll  tipped to its right     twist  the chest turned
 *                  drop        the hips lowered (m)        head  the chin up (-) or down tail   what trails behind
 *                Bend the legs of a figure that stands on the ground and its hips come down by
 *                themselves until a foot touches (`plant = false` leaves them to `drop`).
 *   flip, twirl, cart   the whole body turned about the hips (radians): somersault, spin, cartwheel
 *   hand('R', at, o)    puts a fist at a point, elbow and all (see below)
 *   look(yaw, pitch, tilt), lookAt(point)   the head
 *   scale, visible, shade(color)   shade() makes it a flat silhouette; shade(null) puts it back
 *   attach(bone, object, at, rot)  hangs something on a joint: body chest head tail armL armR foreL
 *                foreR legL legR shinL shinR (a fist is at [0, -0.29, 0] of a forearm)
 *   point(bone, at)     where a point on a joint is in the world, for a spark or a camera
 *   onPose = (rig, dt) => {}   last touches to the rig's own groups, every frame
 *   pm           the PlayerModel itself, for what only one hero has (its `ride`, `line`, `puppet`, `beat`...)
 */
export class Actor {
  constructor(s, ch, skin = '') {
    this.s = s;
    this.ch = ch;
    const pm = (this.pm = new PlayerModel(s.root, s.fx));
    // solid right up to the lens, where in play the hero thins out near it
    pm.mat = lit({ key: 'herofilm', toon: false, flat: true, ...hooks(GLOW_ATTR, { post: RIM(0.55, 2.6) + HEADLIGHT(1.2) }) });
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.yaw = 0;
    this.auto = true;
    this.state = '';
    this.slamming = false;
    this.plant = true;
    this.plantW = 0;
    this.flip = this.twirl = this.cart = 0;
    this.scale = 1;
    this.hands = { L: null, R: null };
    this.lookYaw = this.lookPitch = this.lookTilt = 0;
    this.onPose = null;
    this.shaded = null;
    this.pc = { vel: this.vel, state: 'RUN', slamming: false, mantle: null, groundN: { x: 0, y: 1, z: 0 }, wallNx: 1, wallNz: 0, wind: 0 };
    this.act = pm.act = { pose: {}, w: 1, rate: 18, yaw: 0, hands: false, after: (dt) => this.after(dt), last: (dt) => this.last(dt) };
    pm.setCharacter(ch, skin);
    this.tall = pm.tall;
    // how far below the knee the sole of the shoe is, for `plant`; a boar, a pair of stilts, are not stood on that way
    const r = pm.rig;
    this.sole = r.hog || r.springL ? 0 : HIP + pm.lift + r.legL.position.y + r.shinL.position.y;
  }

  get rig() {
    return this.pm.rig;
  }
  get visible() {
    return this.pm.group.visible;
  }
  set visible(on) {
    this.pm.group.visible = this.pm.loose.visible = on;
  }

  /** Put it at (x, z) facing `yaw` for a cut: no run-up is read into the move, and it settles into its pose. */
  place(x, z, yaw = this.yaw, y = this.s.ground(x, z)) {
    this.pos.set(x, y, z);
    this.prev.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.flip = this.twirl = this.cart = 0;
    return this;
  }

  /**
   * The acting pose: `joints` by name (see the class), `w` how much of it (0..1), `rate` how quickly
   * the body gets there (18 is the game's; 40 snaps, 6 drifts). Joints not named do what `state`
   * has them do. pose(null) lets go. `hands: true` in o frees a hero's hands from what they always do (Megumi's sign).
   */
  pose(joints, w = 1, rate = 18, o = {}) {
    this.act.pose = joints || {};
    this.act.w = w;
    this.act.rate = rate;
    this.act.hands = !!o.hands;
    return this;
  }

  /** Let the body come to rest in its pose now, in no film time: call it in a shot's start() after place() and pose(). */
  settle(secs = 0.6) {
    const { fx } = this.pm;
    this.pm.fx = null;
    const auto = this.auto;
    this.auto = false;
    for (let t = 0; t < secs; t += 1 / 60) this.step(1 / 60);
    this.auto = auto;
    this.pm.fx = fx;
    this.prev.copy(this.pos);
    return this;
  }

  /**
   * Put a fist ('L' or 'R') at a point and keep it there: `at` is [x, y, z] in `space` 'chest' (the
   * waist is the origin, the shoulders 0.44 up and 0.35 out, +x its left, +z ahead; the default),
   * 'head' (the neck is the origin) or 'world'. o: { space, pole: the way the elbow points (chest space),
   * w: how much (0..1), stretch: how far the forearm may lengthen to get there (1 is not at all) }.
   * hand('R', null) lets go. A point out of reach is pointed at with a straight arm.
   */
  hand(side, at, o = {}) {
    if (!at) this.hands[side] = null;
    else this.hands[side] = { at: Array.isArray(at) ? at.slice() : at.toArray(), space: o.space || 'chest', pole: o.pole || [side === 'L' ? 0.7 : -0.7, -1, -0.3], w: o.w === undefined ? 1 : o.w, stretch: o.stretch || 1 };
    return this;
  }

  /** Turn the head: yaw (+ to its left), pitch (+ chin down), tilt (+ toward its right shoulder), over what the pose does. */
  look(yaw = 0, pitch = 0, tilt = 0) {
    this.lookYaw = yaw;
    this.lookPitch = pitch;
    this.lookTilt = tilt;
    return this;
  }

  /** Turn the head to a point in the world, as far as a neck goes; `w` is how much. */
  lookAt(p, w = 1) {
    vec(p, _a);
    const x = _a.x - this.pos.x;
    const y = _a.y - (this.pos.y + 1.6 * this.tall * this.scale);
    const z = _a.z - this.pos.z;
    let d = Math.atan2(x, z) - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return this.look(clamp(d, -1.25, 1.25) * w, clamp(-Math.atan2(y, Math.hypot(x, z)), -0.8, 0.7) * w, this.lookTilt);
  }

  /** A flat silhouette in `color` (null: itself again). */
  shade(color, power = 1) {
    if (color === this.shaded) return this;
    this.shaded = color;
    const m = color === null ? null : flat(color, power);
    for (const g of [this.pm.group, this.pm.loose])
      g.traverse((o) => {
        if (!o.isMesh || o.userData.ink) return;
        if (!o.userData.own) o.userData.own = o.material;
        o.material = m || o.userData.own;
      });
    return this;
  }

  /**
   * A thin dark line round the whole figure, for one standing against flat artwork (the splash). It is
   * drawn behind the figure, so that the face, the hair and the clothes stay as clean as on the title
   * screen. `w` is its width.
   */
  outline(w = 0.45) {
    if (this.lined) return this;
    this.lined = true;
    const mat = ink({ key: 'filmhero' + w, tint: 0, width: w, behind: 1.2, steady: true });
    const list = [];
    for (const g of [this.pm.group, this.pm.loose]) g.traverse((o) => o.isMesh && !o.userData.ink && list.push(o));
    for (const o of list) outline(o, mat, hullOf(o.geometry));
    return this;
  }

  attach(bone, obj, at = [0, 0, 0], rot = null) {
    obj.position.fromArray(at);
    if (rot) obj.rotation.set(rot[0], rot[1], rot[2]);
    this.rig[bone].add(obj);
    return obj;
  }

  point(bone, at = [0, 0, 0]) {
    const j = this.rig[bone];
    j.updateWorldMatrix(true, false);
    return new THREE.Vector3().fromArray(at).applyMatrix4(j.matrixWorld);
  }

  /** Called by the director after a shot's play(). */
  step(dt) {
    if (this.auto && dt > 0) {
      this.vel.subVectors(this.pos, this.prev).divideScalar(dt);
      const l = this.vel.length();
      if (l > 60) this.vel.multiplyScalar(60 / l);
    }
    this.prev.copy(this.pos);
    const pc = this.pc;
    pc.state = this.state || (this.pos.y > this.s.ground(this.pos.x, this.pos.z) + 0.25 ? 'AIR' : 'RUN');
    pc.slamming = this.slamming;
    this.act.yaw = this.yaw + Math.PI; // the game's yaw 0 looks down -Z
    this.pm.group.scale.setScalar(this.tall * this.scale);
    this.pm.update(dt, pc, this.pos.x, this.pos.y, this.pos.z, this.yaw + Math.PI);
  }

  /** The hips brought down (or up) so that the lower foot is on the ground, whatever the legs are doing. */
  stand(dt) {
    const { body, legL, legR, shinL, shinR } = this.rig;
    const p = this.act.pose;
    const bent = ['legL', 'legR', 'kneeL', 'kneeR', 'splay', 'lean'].some((k) => p[k] !== undefined);
    const on = this.plant && this.sole > 0 && bent && this.pc.state === 'RUN' && !this.flip && !this.cart && !this.pm.ride;
    this.plantW += ((on ? this.act.w : 0) - this.plantW) * (1 - Math.exp(-this.act.rate * dt));
    if (this.plantW < 0.01) return;
    let low = Infinity;
    for (const [leg, shin] of [[legL, shinL], [legR, shinR]]) {
      for (const z of [-0.09, 0.17]) {
        // the heel and the toe, through the knee, the hip and the lean of the body
        _p.set(0, -this.sole, z).applyEuler(shin.rotation).add(shin.position).applyEuler(leg.rotation).add(leg.position).applyEuler(body.rotation);
        low = Math.min(low, _p.y);
      }
    }
    body.position.y += (-low - body.position.y) * this.plantW;
  }

  /** Over the pose update() has just set (playermodel.js calls it). */
  after(dt) {
    const r = this.rig;
    this.stand(dt);
    r.body.rotation.x += this.flip;
    r.body.rotation.y += this.twirl;
    r.body.rotation.z += this.cart;
    r.head.rotation.y += this.lookYaw;
    r.head.rotation.x += this.lookPitch;
    r.head.rotation.z += this.lookTilt;
    for (const side of ['L', 'R']) {
      const h = this.hands[side];
      const fore = r['fore' + side];
      if (!h) {
        if (this['long' + side]) fore.scale.y = 1;
        this['long' + side] = false;
        continue;
      }
      if (h.w <= 0) continue;
      const arm = r['arm' + side];
      _a.fromArray(h.at);
      if (h.space === 'head') {
        r.head.updateMatrix();
        _a.applyMatrix4(r.head.matrix);
      } else if (h.space === 'world') {
        r.chest.updateWorldMatrix(true, false);
        _a.applyMatrix4(_m.copy(r.chest.matrixWorld).invert());
      }
      _a.sub(arm.position);
      let long = 1;
      if (h.stretch > 1) {
        const want = _a.length() - 0.3; // what the forearm has to cover with the arm straight
        long = clamp(want / LOWER, 1, h.stretch);
      }
      fore.scale.y = 1 + (long - 1) * h.w;
      this['long' + side] = long > 1;
      const bend = reach(_a, _b.fromArray(h.pole).normalize(), _q, LOWER * long);
      arm.quaternion.slerp(_q, h.w);
      fore.rotation.x += (-bend - fore.rotation.x) * h.w;
    }
  }

  last(dt) {
    if (this.onPose) this.onPose(this.rig, dt);
  }

  dispose() {
    this.pm.group.removeFromParent();
    this.pm.loose.removeFromParent();
    for (const g of [this.pm.group, this.pm.loose]) g.traverse((o) => o.geometry && o.geometry.dispose());
  }
}

// ------------------------------------------------------------------ the horde

const CAP = 220; // of one kind in a film

/**
 * One creature. Its fields are its place: x y z, yaw, pitch, roll, scale (and sx sy sz to squash it),
 * visible. `walk` (m/s) moves it along its yaw with its legs going; `phase` is its walk cycle;
 * `flash` (s) lights it up as a hit does; `elite` gives it the gold edge; `color` [r, g, b] tints it
 * (AFFIXES in enemies.js has the elites' tints). `air` is on while it is being thrown.
 */
export class Mob {
  constructor(s, type, o) {
    this.s = s;
    this.type = type;
    this.def = ENEMY_TYPES[type];
    Object.assign(this, { x: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1, sx: 1, sy: 1, sz: 1, visible: true, walk: 0, phase: s.rnd() * TAU, flash: 0, elite: false, color: null, air: false, vx: 0, vy: 0, vz: 0, spin: [0, 0, 0], after: '', ...o });
    if (o.affix) this.color = AFFIXES[o.affix].tint;
    if (o.y === undefined) this.y = s.ground(this.x, this.z) + (this.def.fly ? 1.2 : 0);
    this.h = this.def.h;
  }

  /** Turn to a point, `k` of the way (1: at once). */
  face(x, z, k = 1) {
    const d = Math.atan2(x - this.x, z - this.z) - this.yaw;
    this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * k;
    return this;
  }

  /** Lit up by a hit, with the game's sound for one. */
  hit() {
    this.flash = 0.1;
    this.s.sfx('hit', 0.6);
    return this;
  }

  /**
   * Thrown into the air: velocity in m/s, tumbling. o: { spin: [x, y, z] rad/s (random if left out),
   * grav: 24, land: 'die' (bursts where it comes down; the default), 'lie' (stays there), 'on' (keeps falling) }.
   */
  toss(vx, vy, vz, o = {}) {
    const r = this.s.rnd;
    this.air = true;
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.grav = o.grav === undefined ? 24 : o.grav;
    this.spin = o.spin || [(r() - 0.5) * 16, (r() - 0.5) * 8, (r() - 0.5) * 16];
    this.after = o.land || 'die';
    this.flash = 0.05;
    return this;
  }

  /** Gone in the game's burst. `color` other than the usual pale green, `n` sparks. */
  die(color = 0xd8e6c8, n = 9) {
    if (!this.visible) return this;
    this.visible = false;
    this.air = false;
    this.s.fx.burst(this.x, this.y + this.h * this.scale * 0.5, this.z, color, n, 5.5, 0.45);
    this.s.sfx('kill', 0.5);
    return this;
  }

  /** Its middle, as a point. */
  get mid() {
    return new THREE.Vector3(this.x, this.y + this.h * this.scale * 0.5, this.z);
  }

  step(dt) {
    this.flash = Math.max(0, this.flash - dt);
    if (this.air) {
      this.vy -= this.grav * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.z += this.vz * dt;
      this.pitch += this.spin[0] * dt;
      this.yaw += this.spin[1] * dt;
      this.roll += this.spin[2] * dt;
      const g = this.s.ground(this.x, this.z);
      if (this.after !== 'on' && this.vy < 0 && this.y <= g) {
        this.y = g;
        this.air = false;
        if (this.after === 'die') this.die();
      }
      return;
    }
    if (this.walk) {
      this.x += Math.sin(this.yaw) * this.walk * dt;
      this.z += Math.cos(this.yaw) * this.walk * dt;
      if (!this.def.fly) this.y = this.s.ground(this.x, this.z);
    }
    this.phase += dt * (3 + this.def.speed * (this.walk ? Math.min(2, Math.abs(this.walk) / this.def.speed) : 0.25));
  }
}

/** Every creature in the film, drawn as the game draws its horde. */
export class Mobs {
  constructor(s) {
    this.s = s;
    this.list = [];
    this.meshes = {};
    const { mat, line } = filmMaterials();
    this.mat = mat;
    this.line = line;
  }

  add(type, o = {}) {
    if (!ENEMY_TYPES[type]) throw new Error(`no creature "${type}": ${Object.keys(ENEMY_TYPES).join(' ')}`);
    if (!this.meshes[type]) {
      const geo = buildGeo(type);
      geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3));
      const mesh = new THREE.InstancedMesh(geo, this.mat, CAP);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.setColorAt(0, _c.set(0xffffff));
      outline(mesh, this.line);
      this.s.root.add(mesh);
      this.meshes[type] = mesh;
    }
    const m = new Mob(this.s, type, o);
    this.list.push(m);
    return m;
  }

  step(dt) {
    for (const m of this.list) if (m.visible) m.step(dt);
  }

  render() {
    const n = {};
    for (const t in this.meshes) n[t] = 0;
    for (const e of this.list) {
      if (!e.visible || n[e.type] >= CAP) continue;
      const i = n[e.type]++;
      const mesh = this.meshes[e.type];
      const t = e.def;
      const hop = e.air ? 0 : t.hop ? Math.abs(Math.sin(e.phase * 0.5)) * 0.06 * t.hop * (e.walk ? 1 : 0.15) : t.fly ? Math.sin(e.phase * 0.4) * 0.2 : 0;
      const squash = t.hop ? 1 + Math.sin(e.phase) * 0.06 : 1;
      _q.setFromEuler(_e.set(e.pitch, e.yaw, e.roll, 'YXZ'));
      _s.set(e.scale * e.sx, e.scale * e.sy * squash, e.scale * e.sz);
      _p.set(e.x, e.y + hop, e.z);
      if (e.air) {
        // a thrown creature tumbles about its middle, not its feet
        _a.set(0, e.h * e.scale * 0.5, 0);
        _p.add(_a).sub(_a.applyQuaternion(_q));
      }
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      const c = e.color || (e.elite ? [1.12, 0.98, 0.72] : null);
      mesh.setColorAt(i, c ? _c.setRGB(c[0], c[1], c[2]) : _c.setRGB(1, 1, 1));
      const st = mesh.geometry.attributes.aState.array;
      st[i * 3] = e.phase;
      st[i * 3 + 1] = e.flash > 0 ? 1 : 0;
      st[i * 3 + 2] = e.elite ? 1 : 0;
    }
    for (const t in this.meshes) {
      const m = this.meshes[t];
      m.count = n[t];
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
      m.geometry.attributes.aState.needsUpdate = true;
    }
  }

  dispose() {
    for (const t in this.meshes) {
      const m = this.meshes[t];
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
  }
}

// ------------------------------------------------------------------ bosses

/**
 * One of the three bosses ('mossback', 'dunewarden', 'cinder'), about 6 m tall. Set x y z, yaw,
 * scale, visible, and its joints in radians: armL armR (- raises them: -2.6 is overhead), legL legR,
 * lean (+ forward), twist; they ease there at `rate`. `walk` (0..1) swings its legs by itself. `flash`
 * lights it up, `core` (1) swells the light in its chest.
 */
export class Boss {
  constructor(s, id, o = {}) {
    const def = BOSSES.find((b) => b.id === id);
    if (!def) throw new Error(`no boss "${id}": ${BOSSES.map((b) => b.id).join(' ')}`);
    this.s = s;
    this.def = def;
    this.rig = makeBossRig(def, true);
    s.root.add(this.rig.group);
    Object.assign(this, { x: 0, z: 0, yaw: 0, scale: 1, visible: true, armL: 0, armR: 0, legL: 0, legR: 0, lean: 0, twist: 0, pitch: 0, roll: 0, rate: 14, walk: 0, phase: 0, flash: 0, core: 1, ...o });
    if (o.y === undefined) this.y = s.ground(this.x, this.z);
  }

  /** Where its chest is, as a point. */
  get mid() {
    return new THREE.Vector3(this.x, this.y + 4 * this.scale, this.z);
  }

  step(dt, snap = false) {
    const { rig } = this;
    this.flash = Math.max(0, this.flash - dt);
    this.phase += dt * 4;
    const w = Math.sin(this.phase) * this.walk;
    const g = rig.group;
    g.visible = this.visible;
    g.position.set(this.x, this.y, this.z);
    g.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    g.scale.setScalar(this.scale);
    const k = snap ? 1 : 1 - Math.exp(-this.rate * dt);
    const to = (j, v) => (j.rotation.x += (v - j.rotation.x) * k);
    to(rig.legL, this.legL + w * 0.5);
    to(rig.legR, this.legR - w * 0.5);
    to(rig.armL, this.armL - w * 0.4);
    to(rig.armR, this.armR + w * 0.4);
    to(rig.torso, this.lean);
    rig.torso.rotation.y += (this.twist - rig.torso.rotation.y) * k;
    rig.torso.position.y = 3.3 + Math.abs(w) * 0.12;
    const f = this.flash > 0 ? 1.2 : 0;
    rig.mat.emissive.setRGB(f, f, f);
    rig.core.scale.setScalar((1 + Math.sin(this.phase * 0.7) * 0.12) * this.core);
  }

  /** Into its pose at once, for a cut. */
  settle() {
    this.step(0, true);
    return this;
  }

  dispose() {
    this.rig.group.removeFromParent();
    this.rig.group.traverse((o) => o.geometry && o.geometry.dispose());
  }
}
