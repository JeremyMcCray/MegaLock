// Kai's short. His drink is warm. He is sitting on the frozen heads of the last horde, a very long way
// up, and the next one has built itself into a tower to get at him. He gives his coconut to the first
// of them to arrive, surfs down the rest, and clicks his fingers: the cold goes up the tower from its
// foot to its tip, where the one with his drink is still, with great care, holding it. It drops. He
// puts a hand out. That is better. And there he sits, on their frozen heads, until it gets warm.

import * as THREE from 'three';
import { P, GEO, lathe } from '../../geo.js';
import { buildGeo } from '../../enemies.js';
import { lit } from '../../gfx.js';
import { frozen, sheet, herd, grin, fresh, crouch, ticks, bar } from '../films/kai.js';
import { key, span, ease, lerp, clamp, arc, PI, TAU, mulberry32 } from '../kit.js';
import { sunAt, mood } from '../looks.js';

const PINK = 0xff4d8d;
const AQUA = 0x35cfd8;
const CREAM = 0xfff2dc;
const NAVY = 0x0a2440;
const BEAT = 60 / 168;
const SNAP = 4 * BEAT; // when his fingers click

/** Noon on a very small island. */
const DAY = mood('dunes', {
  sun: { dir: sunAt(52, 0.75), color: 0xfff0d0, intensity: 4.2 },
  hemi: { sky: 0xc8f0ff, ground: 0xf0c8b0, intensity: 1.7 },
  fill: { color: 0xffe0d0, intensity: 0.8 },
  sky: { top: 0x0a6fae, mid: 0x3fb8dc },
  fog: { color: 0x7fdcec, sun: 0xd8f0e8, density: 0.0007, falloff: 0.004, max: 0.6 },
  clouds: { cover: 0.34, lit: 0xffffff, shade: 0xa8d4ea, glow: 0.2 },
  grade: { saturation: 1.2, vignette: 0.12 },
  bloom: { strength: 0.3, threshold: 1.15 },
});

const hues = (...list) => list.map((h) => new THREE.Color(h));
const _col = new THREE.Color();
const _p = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qt = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const _s2 = new THREE.Vector3();

// ------------------------------------------------------------------ the tower

const STEPS = 160; // up it, for looking things up
const HORDE = [
  { type: 'grub', n: 600 },
  { type: 'skitter', n: 130 },
  { type: 'wisp', n: 130 },
];
const [PLUM, ROSE, DEEP, PALE] = hues(0x3a0f44, 0xd8488c, 0x0a78a4, 0xc4fbff);

/**
 * The horde on one another's shoulders: a tower `long` metres tall with a spreading foot, and a
 * spine that can bend toward +z. Every creature climbs it for ever, slowly over its foot and faster
 * up the narrow part.
 */
class Tower {
  constructor(s) {
    this.herds = HORDE.map(({ type, n }) => ({ live: herd(s, buildGeo(type, 2.6), n, true), ice: herd(s, frozen(buildGeo(type, 2.6)), n, false) }));
    this.meshes = this.herds.flatMap((h) => Object.values(h));
    this.skin = s.prop(sheet(STEPS, 28), { ink: false });
    this.parts = [this.skin, ...this.meshes];
    const rnd = mulberry32(5);
    this.list = [];
    let k = 0;
    HORDE.forEach(({ n }, kind) => {
      for (let i = 0; i < n; i++, k++) {
        // spread evenly over it, and not in rows
        this.list.push({ kind, v: ((k + 0.5) * 0.7548776662) % 1, a: (((k + 0.5) * 0.569840291) % 1) * 2 - 1, size: 0.95 + rnd() * 0.4, turn: (rnd() - 0.5) * 1.1, phase: rnd() * TAU, out: rnd() * 0.3 });
      }
    });
    this.r = new Float32Array(STEPS + 1); // how wide it is at each step
    this.area = new Float32Array(STEPS + 1); // and how much of its skin is under there
    this.py = new Float32Array(STEPS + 1); // where the spine is
    this.pz = new Float32Array(STEPS + 1);
    this.tip = new Float32Array(STEPS + 1); // and how far it leans over
    this.shape({});
  }

  /** Set it up `long` metres tall and `wide` across half its trunk, its spine leaning lean(h) radians at h metres along. */
  shape({ long = 36, wide = 1.6, thin = 1, lean = () => 0 }) {
    this.long = long;
    const h = long / STEPS;
    let [y, z, area] = [0, 0, 0];
    for (let i = 0; i <= STEPS; i++) {
      const up = i * h;
      this.r[i] = (wide * lerp(1, thin, up / long) + 10 * Math.exp(-up / 2.6)) * Math.sqrt(Math.max(0.0001, 1 - span(up, long - 1.8, long) ** 2));
      const a = lean(up);
      this.tip[i] = a;
      this.py[i] = y;
      this.pz[i] = z;
      y += Math.cos(a) * h;
      z += Math.sin(a) * h;
      if (i) area += ((this.r[i] + this.r[i - 1]) / 2) * Math.hypot(h, this.r[i] - this.r[i - 1]);
      this.area[i] = area;
    }
    return this;
  }

  /** The point `up` metres along it and `a` radians round from its front, `lift` off its skin, into `p`; and into `n` which way is out. */
  on(up, a, lift, p, n) {
    const q = clamp(up / this.long, 0, 1) * STEPS;
    const i = Math.min(STEPS - 1, Math.floor(q));
    const f = q - i;
    const r = lerp(this.r[i], this.r[i + 1], f);
    const slope = ((this.r[i] - this.r[i + 1]) * STEPS) / this.long;
    const l = Math.hypot(1, slope);
    const t = lerp(this.tip[i], this.tip[i + 1], f);
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const [ax, az] = [Math.sin(a), Math.cos(a)];
    n.set(ax / l, (-az * s + slope * c) / l, (az * c + slope * s) / l);
    return p.set(ax * r + n.x * lift, lerp(this.py[i], this.py[i + 1], f) - az * r * s + n.y * lift, lerp(this.pz[i], this.pz[i + 1], f) + az * r * c + n.z * lift);
  }

  /**
   * Draw it at time `t`. o: look: the point they all stare at; from, to: the stretch of it (metres
   * along) they are on; round: how far round from the front (radians); climb: how fast; size;
   * cold: how far up it is ice; trail(up, a, p): 1 where it is ice besides; shy: points they keep `gap` off;
   * bright: how light they are, to set them back behind somebody.
   */
  draw(t, { look, from = 0, to = this.long, round = 2, climb = 1, size = 1.1, cold = -9, trail = null, shy = [], gap = 1.6, bright = 1 }) {
    const { area, long } = this;
    const step = (up) => Math.round(clamp(up / long, 0, 1) * STEPS);
    const [a0, a1] = [area[step(from)], area[step(to)]];
    for (const mesh of this.meshes) mesh.count = 0;
    for (const c of this.list) {
      const want = a0 + ((((c.v + (t * climb * 3.4) / (a1 - a0)) % 1) + 1) % 1) * (a1 - a0);
      let [lo, hi] = [0, STEPS];
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (area[mid] > want) hi = mid;
        else lo = mid;
      }
      const up = ((lo + (want - area[lo]) / (area[hi] - area[lo] || 1)) * long) / STEPS;
      const a = c.a * round;
      this.on(up, a, c.out * size, _p, _y);
      if (_p.y < -0.2) continue;
      const room = shy.reduce((k, q) => Math.min(k, span(_p.distanceTo(q), gap * 0.6, gap)), 1);
      if (room < 0.25) continue;
      const edge = cold - up + Math.sin(a * 3 + up * 1.7) * 0.5 + c.out * 2;
      const ice = Math.max(edge > 1 ? 1 : edge > 0 ? 0.5 : 0, trail ? trail(up, a, _p) : 0);
      // lit from above and in front, whatever the sun does; the ice deeper where it is turned away
      const k = clamp(0.5 + _y.y * 0.4 + _y.z * 0.35, 0, 1);
      if (ice >= 1) _col.setRGB(lerp(0.3, 1.1, k * k), lerp(0.6, 1, k), lerp(0.8, 1.02, k));
      else _col.setRGB(lerp(0.75, 1.05, k), lerp(0.6, 1, k), lerp(0.8, 1, k));
      // standing half out from the skin and half up, facing what they stare at
      _y.multiplyScalar(0.55);
      _y.y += 0.45;
      _y.normalize();
      _z.set(look[0], look[1], look[2]).sub(_p).normalize();
      _z.addScaledVector(_y, -_z.dot(_y)).normalize();
      _q.setFromRotationMatrix(_m.makeBasis(_x.crossVectors(_y, _z), _y, _z)).multiply(_qt.setFromAxisAngle(UP, c.turn * 0.6));
      if (ice < 1) _p.addScaledVector(_y, Math.abs(Math.sin(t * 11 + c.phase)) * 0.16 * size);
      const mesh = this.herds[c.kind][ice >= 1 ? 'ice' : 'live'];
      const i = mesh.count++;
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(c.size * size * room)));
      mesh.setColorAt(i, _col.multiplyScalar(bright));
      const st = mesh.geometry.attributes.aState.array;
      st[i * 3] = c.phase + t * 14;
      st[i * 3 + 1] = ice > 0 && ice < 1 ? 1 : 0;
    }
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = mesh.geometry.attributes.aState.needsUpdate = true;
    // what is seen between them
    const { position, normal, color, aGlow } = this.skin.geometry.attributes;
    let v = 0;
    for (let i = 0; i <= STEPS; i++) {
      const up = (i / STEPS) * long;
      for (let j = 0; j <= 28; j++, v++) {
        const a = (j / 28) * TAU - PI;
        this.on(up, a, -0.25, _p, _y);
        position.setXYZ(v, _p.x, Math.max(0.03, _p.y), _p.z);
        normal.setXYZ(v, _y.x, _y.y, _y.z);
        const ice = Math.max(span(cold - up, 0, 1), trail ? trail(up, a, _p) : 0);
        const stripe = 0.5 + 0.5 * Math.sin((up - t * climb * 3) * 1.4 + a * 2);
        _col.lerpColors(ice > 0.5 ? DEEP : PLUM, ice > 0.5 ? PALE : ROSE, stripe * 0.6 + (ice > 0.5 ? 0.3 : 0));
        color.setXYZ(v, _col.r, _col.g, _col.b);
        aGlow.setX(v, lerp(0.1, 0.45, ice));
      }
    }
    for (const at of [position, normal, color, aGlow]) at.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ the rest of the set

/** An island and the sea round it: sand, foam, and water that deepens. */
function island() {
  const g = new THREE.BufferGeometry();
  const rings = [0, 14, 19, 21.5, 22.2, 22.6, 24.5, 25, 25.4, 29, 29.4, 29.8, 36, 48, 48.4, 48.9, 60, 74, 74.4, 75, 110, 200, 850];
  const tones = [0xffe2a8, 0xffdf9e, 0xffe6b4, 0xf0c890, 0xffffff, 0xffffff, 0x7fe8dc, 0xffffff, 0x5fdcd4, 0x35c8cc, 0xc8fff8, 0x2cc0c8, 0x18aabe, 0x0f98b4, 0x7ce4e4, 0x0e90b0, 0x0b82a8, 0x0976a0, 0x4cc4d4, 0x086c98, 0x065e8c, 0x055486, 0x0a6a9c];
  const seg = 120;
  const [pos, col, idx] = [[], [], []];
  rings.forEach((r, i) => {
    _col.set(tones[i]);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * TAU;
      const k = r + (r > 15 && r < 200 ? r * (0.05 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 5 + r * 0.05) + 0.012 * Math.sin(a * 17 + r * 0.3)) : 0);
      pos.push(Math.sin(a) * k, 0.012, Math.cos(a) * k);
      col.push(_col.r, _col.g, _col.b);
      if (i && j) {
        const [p, q] = [i * (seg + 1) + j, (i - 1) * (seg + 1) + j];
        idx.push(q - 1, p - 1, p, q - 1, p, q);
      }
    }
  });
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A palm tree, `tall` metres. */
function palm(tall, lean) {
  const parts = [];
  const at = (k) => [lean * k * k, tall * k, 0];
  for (let i = 0; i < 7; i++) parts.push(bar(i % 2 ? 0x9a6a42 : 0xb07c50, at(i / 7), at((i + 1) / 7), 0.42 - i * 0.03));
  const [x, y] = at(1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const out = (d, up) => [x + Math.cos(a) * d, y + up, Math.sin(a) * d];
    const pts = [[0, 0], [1.3, 0.55], [2.5, 0.2], [3.3, -0.8]].map(([d, up]) => out(d, up));
    for (let j = 0; j < 3; j++) {
      const p = pts[j].map((v, n) => (v + pts[j + 1][n]) / 2);
      const d = Math.hypot(...pts[j].map((v, n) => v - pts[j + 1][n]));
      parts.push(P(GEO.box, [0x2fa864, 0x3cbf6e, 0x59d07c][j], p[0], p[1], p[2], d * 1.05, 0.06, [0.5, 0.75, 0.42][j], null, 0, -a, Math.atan2(pts[j + 1][1] - pts[j][1], d)));
    }
  }
  return parts;
}

/** His coconut, standing on its foot at the origin: a striped straw that leans back to whoever holds it (-z), and a little parasol. `cold`: frosted over, with icicles. */
function coconut(cold) {
  const straw = [];
  for (let i = 0; i < 6; i++) straw.push(bar(i % 2 ? CREAM : PINK, [0, 0.26 + i * 0.05, -0.03 - i * 0.027], [0, 0.31 + i * 0.05, -0.057 - i * 0.027], 0.032));
  const frost = [];
  if (cold) {
    frost.push(P(GEO.cyl12, 0xe6fbff, 0, 0.262, 0, 0.42, 0.05, 0.42, { glow: 0.3 }), P(GEO.oct, 0xffffff, -0.12, 0.35, 0.05, 0.1, 0.12, 0.1, { glow: 0.5 }), P(GEO.oct, 0xd8f8ff, -0.04, 0.35, 0.12, 0.09, 0.1, 0.09, { glow: 0.5 }));
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU;
      const long = 0.1 + 0.09 * ((i * 7) % 5) * 0.4;
      frost.push(P(GEO.cone4, i % 2 ? 0xc9f4ff : 0xffffff, Math.sin(a) * 0.2, 0.25 - long / 2, Math.cos(a) * 0.2, 0.05, long, 0.05, { glow: 0.4 }, PI));
    }
  }
  return [
    P(GEO.ico1, cold ? 0x9a7058 : 0x8a5230, 0, 0.17, 0, 0.42, 0.36, 0.42),
    P(GEO.cyl12, CREAM, 0, 0.29, 0, 0.33, 0.06, 0.33),
    P(GEO.cyl12, 0xe8fbf4, 0, 0.318, 0, 0.26, 0.01, 0.26, { glow: 0.3 }),
    ...straw,
    ...frost,
    bar(0xf0cf98, [0.1, 0.28, 0.04], [0.17, 0.58, 0.07], 0.016),
    P(GEO.cone8, AQUA, 0.17, 0.57, 0.07, 0.34, 0.1, 0.34, { glow: 0.2 }, 0.16, 0, -0.24),
    P(GEO.ico, CREAM, 0.182, 0.625, 0.076, 0.04, 0.04, 0.04),
  ];
}

/** The mound he sits on: the last horde, frozen, with him on top at the origin. */
function heap(s) {
  const mesh = herd(s, frozen(buildGeo('grub', 1.8)), 30, false);
  const rnd = mulberry32(3);
  let i = 0;
  // two rings of them, looking out: [how many, how far out, how far down, size, where the first stands]
  for (const [n, r, y, size, first] of [[5, 0.6, -1.25, 0.62, 1.0], [8, 0.85, -1.95, 0.72, 0.4], [10, 1.4, -2.9, 0.8, 0]]) {
    for (let k = 0; k < n; k++) {
      const a = first + (k / n) * (n === 5 ? 5.4 : TAU);
      _q.setFromEuler(new THREE.Euler(0.3, a + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, 'YXZ'));
      mesh.setMatrixAt(i, _m.compose(_p.set(Math.sin(a) * r, y + rnd() * 0.15, Math.cos(a) * r), _q, _s.setScalar(size * (0.9 + rnd() * 0.25))));
      const l = 0.75 + rnd() * 0.3;
      mesh.setColorAt(i++, _col.setRGB(l, l, 1));
    }
  }
  mesh.count = i;
  const mound = lathe([[1.9, -3.6, 0x075a86, 0.1], [1.3, -2.6, 0x0a6c98, 0.1], [0.8, -1.6, 0x1280ac, 0.1], [0.5, -0.8, 0x2a9cc0, 0.1], [0.42, -0.25, 0x58bcd6, 0.1], [0.34, -0.03, 0xa8e4f0, 0.1], [0, 0, 0xc4f0f8, 0.1]], 16);
  const at = mound.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const k = 1 + 0.13 * Math.sin(Math.atan2(at.getX(i), at.getZ(i)) * 5 + at.getY(i) * 1.7);
    at.setXYZ(i, at.getX(i) * k, at.getY(i), at.getZ(i) * k - 0.26);
  }
  mound.computeVertexNormals();
  return [mesh, s.prop(mound, { ink: false })];
}

// ------------------------------------------------------------------ Kai

const TOP = 37; // how high up he sits
const SIT = { lean: -0.45, drop: 0.5, legL: 1.25, kneeL: 1.15, legR: 1.75, kneeR: 1.85, splay: 0.12, armL: 0.2, elbL: 0.4, twist: 0, head: 0 };
const SIP = [-0.02, -0.5, 0.36]; // the fist under his coconut, with the straw to his lips (from his neck)
const AWAY = [-0.46, 0.36, 0.42]; // and held off to look at (from his waist)
const BEHIND = [0.17, 0.1, -0.2]; // a hand behind his head (his left; from his neck)

/** His board stood on its tail, its middle at (x, y, z) in the world; `k` from 0 to 1 brings it back to where he carries it. */
function park(h, x, y, z, k = 0) {
  h.onPose = ({ board }) => {
    const [p, turn] = [board.position.clone(), board.quaternion.clone()];
    h.pm.group.updateMatrixWorld();
    board.position.copy(h.pm.group.worldToLocal(_p.set(x, y, z))).lerp(p, k).z -= 0.8 * arc(k); // round behind him
    board.rotation.set(-PI / 2 - 0.22, 0, -0.32);
    board.quaternion.slerp(turn, k);
  };
}

/** On the heap with his seat at (0, y, 0), his board stood behind him and his drink in his right hand. */
function lounge(h, y) {
  fresh(h).place(0, 0, 0, y - 0.36);
  h.plant = false;
  h.state = 'RUN';
  park(h, 0.55, y + 0.55, -0.6);
  h.pose(SIT, 1, 40);
  h.hand('L', BEHIND, { space: 'head', pole: [1, 0.3, -0.2] });
  return h.hand('R', SIP, { space: 'head', pole: [-1, -0.5, 0.2] });
}

/** His coconut on top of his right (or left) fist. */
function inHand(s, h, side = 'R', drink = s.coco) {
  const p = h.point(`fore${side}`, [0, -0.29, 0]);
  drink.position.copy(p).y += 0.05;
  drink.position.z += 0.05;
  drink.rotation.set(0, h.yaw, 0);
}

/**
 * The film goes round: the card's last moment and the first shot are one move of the lens, up from
 * the card (0) until the island is seen under him (1). `y` is how high he sits.
 */
const CARD = { pos: [0, 0.75, 4.5], at: [0, 0.3, 0], fov: 27, down: -0.205 };
const HIGH = { pos: [0, 4.0, 4.4], at: [0, -3.3, 0], fov: 55 };
function soar(s, k, y) {
  const [p, q] = [CARD.pos.map((v, i) => lerp(v, HIGH.pos[i], k)), CARD.at.map((v, i) => lerp(v, HIGH.at[i], k))];
  s.cam.set([p[0], p[1] + y, p[2]], [q[0], q[1] + y, q[2]], lerp(CARD.fov, HIGH.fov, k), 0).shift(0, CARD.down * (1 - k));
}
const JOIN = 0.72; // how much of it is on the card

/** A point for a lens at `p` to look at: `yaw` round from straight at the tower, `up` radians over the level. */
const from = (p, yaw, up) => [p[0] + Math.sin(yaw) * Math.cos(up) * 9, p[1] + Math.sin(up) * 9, p[2] - Math.cos(yaw) * Math.cos(up) * 9];

/** His friend standing with its feet at (x, y, z). */
function stand(m, x, y, z, yaw = 0) {
  Object.assign(m, { x, y, z, yaw, pitch: 0, roll: 0, walk: 0, air: false, scale: 0.85, sx: 1, sy: 1, sz: 1, flash: 0 });
}
/** `drink` on its head. */
function onHead(m, drink) {
  drink.position.set(m.x, m.y + 1.16 * m.scale * m.sy, m.z);
  drink.rotation.set(m.pitch * 0.4, m.yaw, m.roll);
}

/** Kai on his board, for a shot that finds him already on his way down. */
function aboard(h) {
  fresh(h).place(0, 0, 0, TOP);
  h.pm.ride = true;
  h.state = 'SURF';
  h.vel.set(0, -12, 9);
  h.pose(crouch(0.5), 1, 40).settle();
}

/** He is `up` metres along the front of the tower, going down: his board `off` it and flat to it, himself standing `back` from it (0 to 1). */
function plunge(s, h, up, off, back) {
  s.tower.on(up, 0, off, h.pos, _y);
  const steep = Math.atan2(_y.z, _y.y); // 0 on the level, a quarter turn on the sheer
  h.pm.group.rotation.order = 'YXZ';
  h.pm.group.rotation.x = steep * (1 - back);
  h.onPose = ({ board }) => board.rotation.set(steep * back, 0, 0);
}

/** The tower as it leans over after him, `k` of the way to hanging over his head. */
const hook = (k) => ({ long: 29, wide: 2.1, thin: 0.45, lean: (u) => k * (1.8 * ease.io(span(u, 3.5, 16)) - 0.2 * span(u, 18, 26)) });

/** Icicles under the bent part of it, as far along as it is ice. */
function icicles(s, cold) {
  const rnd = mulberry32(9);
  for (let i = 0; i < 70; i++) {
    const [up, a, long] = [8 + rnd() * 20, (rnd() - 0.5) * 1.6, 0.5 + rnd() ** 2 * 1.9];
    const grown = ease.out(span(cold - up, 1, 4));
    if (!grown) continue;
    s.tower.on(up, a, 0.5, _p, _y);
    s.batch.add('icicle', _p.x, _p.y, _p.z, 0.3 + long * 0.2, long * grown, 0.3 + long * 0.2, PI, i, 0);
  }
}

/** Where his friend stands: the very end of it. */
function tip(s) {
  s.tower.on(s.tower.long, 0, 0, _s2, _y);
  return { x: _s2.x, y: _s2.y + 0.2, z: _s2.z + 0.8 };
}

/** What his board throws up behind it. */
function spray(s, t, dt, vy, n = 170) {
  const { x, y, z } = s.hero.pos;
  for (let i = ticks(t, dt, n); i > 0; i--)
    s.fx.puff(x + (s.rnd() - 0.5) * 0.7, y + 0.5 + s.rnd() * 0.4, z + s.rnd() * 0.3, s.rnd() < 0.5 ? 0xffffff : 0x9ff0f8, (s.rnd() - 0.5) * 9, vy + s.rnd() * 7, 1 + s.rnd() * 5, 0.5, 14, 0.12 + s.rnd() ** 3 * 0.5);
}

/** Where his board has frozen the tower, when it touched `top` metres up and has come down to `up`. */
const streak = (top, up) => (at, a, p) => (at > up && at < top && Math.abs(p.x) < 0.75 + 0.25 * Math.sin(at * 2.1) + 0.03 * (at - up) && p.z > 0 ? 1 : 0);

/** The set as the first shots have it, `by` metres up: 0, or on the card whatever brings the seat to where the card has it. */
function climbUp(s, by) {
  s.tower.shape({ long: TOP - 1.6 });
  for (const m of [...s.tower.parts, ...s.land]) m.position.y = by;
  for (const m of s.heap) m.position.y = by + TOP;
}
/** And the horde on its way up to him there (for Tower.draw), but clear of his feet. */
const CLIMB = { look: [0, TOP + 2, 3], size: 0.8, round: PI, climb: 1.4, shy: [new THREE.Vector3(0, TOP - 0.7, 0.8), new THREE.Vector3(0.1, TOP - 1.7, 1)], gap: 1.3 };

// ------------------------------------------------------------------ words

/** `text` slammed in, a letter at a time, `t` seconds ago. */
function slam(s, text, t, y, size, color, to, shake) {
  if (t < 0) return;
  s.ink.text(text, 0, y, size, color, {
    align: 'center',
    track: 0.5,
    to,
    line: NAVY,
    lineW: size * 0.09,
    each: (i) => {
      const q = span(t, i * 0.035, i * 0.035 + 0.12);
      return q <= 0 ? null : { scale: lerp(2.2, 1, ease.back(q)), ...shake(i, t) };
    },
  });
}

// ------------------------------------------------------------------ the film

export default {
  id: 'kai',
  name: 'KAI\nFROST',
  line: 'ICE WITH THAT?',
  bpm: 168,
  tall: true,
  set: { floor: null, look: DAY },

  build(s) {
    s.tower = new Tower(s);
    s.heap = heap(s);
    s.isle = s.prop(island(), { mat: lit({ key: 'kaisand', toon: false }) });
    s.palms = [[-16, 2, 7, -1.6], [13, 7, 8.5, 1.8], [11, 13.5, 6, 1.3], [-15, -4, 8, -1.8], [5, -15, 8, 1]].map(([x, z, tall, lean], i) => s.prop(palm(tall, lean), { at: [x, 0, z], yaw: i }));
    s.land = [s.isle, ...s.palms];
    s.coco = s.prop(coconut(false));
    s.iced = s.prop(coconut(true));
    s.icePal = s.prop(frozen(buildGeo('grub')), { ink: false });
    s.fallen = 0; // how far over his hand it still is
    s.lamp = s.spot({ beam: 0 }); // fresh() puts it out: here it is never lit
    // a grin for him, and one for the figure on the card
    s.grins = [s.hero, s.star].map((h) => h.attach('head', s.prop(grin(), { ink: false }), [0.01, 0.085, 0.168]));
    s.pal = s.mob('grub'); // the one who gets there first
    for (const h of [s.hero, s.star]) h.rig.board.scale.set(1.15, 1, 1.35);
  },

  shots: [
    // ---- the perch: a quiet drink, a very long way up
    {
      beats: 3,
      start(s) {
        s.light(DAY);
        s.only(s.hero, s.tower.parts, s.heap, s.land, s.coco);
        climbUp(s, 0);
        lounge(s.hero, TOP).settle();
      },
      play(s, t) {
        soar(s, lerp(JOIN, 1.06, ease.out(span(t, 0, 1.07))), TOP);
        s.tower.draw(t, CLIMB);
      },
      after(s) {
        inHand(s, s.hero);
      },
    },

    // ---- it is warm
    {
      beats: 3,
      start(s) {
        lounge(s.hero, TOP).settle();
      },
      cues: [[0, (s) => s.sfx('steam', 0.35, 1.2)]],
      play(s, t) {
        const h = s.hero;
        const off = ease.io(span(t, 0, 0.22));
        if (off > 0) h.hand('R', AWAY, { pole: [-1, -0.6, 0] });
        h.look(-0.45 * off, 0.12 * off + 0.05, 0.1 * off);
        s.tower.draw(t + 1.1, { ...CLIMB, gap: 1.5 });
        s.sunFrom(30, 0.1);
        s.cam.set([-0.2, TOP + 1.6, 3.6], [0, TOP + 0.6, 0], 38 - t);
        slam(s, 'WARM.', t, 25, 12.5, 0xffd23a, 0xff5a2a, (i, q) => ({ y: Math.sin(q * 7 + i * 0.9) * 0.5, rot: Math.sin(q * 5 + i) * 0.03 }));
      },
      after(s) {
        inHand(s, s.hero);
      },
    },

    // ---- somebody gets to the top, and is given something to hold; and he goes
    {
      beats: 6,
      start(s) {
        s.only(s.hero, s.tower.parts, s.heap, s.land, s.coco, s.pal);
        lounge(s.hero, TOP).hand('R', AWAY, { pole: [-1, -0.6, 0] }).settle();
        stand(s.pal, -0.75, TOP - 3, 0.85, PI);
      },
      cues: [
        [0.08, (s) => s.sfx('poof', 0.5, 1.4)],
        [0.88, (s) => s.sfx('clack', 0.5)],
        [1.38, (s) => s.sfx('slide', 0.5, 1.1)],
      ],
      play(s, t) {
        const h = s.hero;
        const g = s.pal;
        const up = ease.back(span(t, 0.02, 0.26));
        const given = span(t, 0.86, 0.95);
        const [gx, gy, gz] = [-0.92, TOP + lerp(-2.6, -1.0, up), 0.42];
        stand(g, gx, gy, gz, key(t, [[1.0, 1.15], [1.2, 0.2], [1.45, 0.2], [1.6, 0.75], [1.86, 0.75], [1.98, 0.1]]));
        g.roll = (1 - given) * Math.sin(t * 40) * 0.1 * up;
        g.pitch = key(t, [[0, -0.15], [0.86, -0.15], [1.1, -0.3], [1.45, -0.3], [1.6, 0.4], [1.86, 0.4], [1.98, 0]]);
        g.sy = 1 - 0.22 * arc(span(t, 0.86, 1.06));
        // the drink goes over, on to its head
        const over = ease.io(span(t, 0.5, 0.86));
        const at = [gx + 0.02, TOP - 1.0 + 1.16 * 0.85 - 0.02, gz - 0.06];
        if (t < 0.92) h.hand('R', key(over, [[0, [-0.55, TOP + 0.62, 0.62]], [0.5, [-0.75, TOP + 0.6, 0.6]], [1, at]]), { space: 'world', pole: [-1, -0.2, 0], stretch: 1.5 });
        else h.hand('R', null);
        h.look(key(t, [[0.1, 0], [0.3, -0.55], [1.0, -0.55], [1.2, 0]]), key(t, [[0.1, 0.05], [0.3, 0.45], [1.0, 0.4], [1.2, 0.1]]));
        // and he slides off the edge
        const q = Math.max(0, t - 1.36);
        if (t > 1.0) {
          h.hand('L', null);
          h.pose(q > 0 ? { ...SIT, lean: 0.1, legL: 0.5, kneeL: 0.6, legR: 0.3, kneeR: 0.5, armL: 0.3, sprL: 1.2, elbL: 0.2 } : { ...SIT, lean: 0.1 }, 1, 14);
          park(h, 0.55, TOP + 0.55, -0.6, ease.io(span(t, 1.02, 1.3)));
        }
        h.pos.set(0, TOP - 0.36 + 1.4 * q - 13 * q * q, 0.35 * ease.io(span(t, 1.1, 1.36)) + q * 2.4);
        s.tower.draw(t + 2, { ...CLIMB, look: [0, TOP + 1, 1], shy: [...CLIMB.shy, _s2.set(gx, TOP - 0.7, 0.9)], gap: 1.5 });
        s.sunFrom(40, -0.35);
        s.cam.set([-0.5, TOP + 1.1, 3.7], [-0.28, TOP - 0.02, 0], 37);
      },
      after(s, t) {
        if (t < 0.88) inHand(s, s.hero);
        else onHead(s.pal, s.coco);
      },
    },

    // ---- over the edge
    {
      beats: 3,
      start(s) {
        s.only(s.hero, s.tower.parts, s.heap, s.land, s.coco, s.pal);
        aboard(s.hero);
        stand(s.pal, 0, TOP - 0.1, 0.1, 0);
        s.pal.pitch = 0.35;
      },
      cues: [
        [0, (s) => s.sfx('dash', 0.5, 0.8)],
        [0.45, (s) => s.sfx('slide', 0.8, 0.9)],
      ],
      play(s, t, dt) {
        const h = s.hero;
        const up = TOP + 0.9 - 3 * t - 24 * t * t;
        plunge(s, h, Math.min(up, 33), 1.2, 0.35);
        const free = 1 - ease.io(span(t, 0, 0.5));
        h.pos.set(0, up, h.pos.z + 1.7 * free);
        h.pm.group.rotation.x *= 1 - 1.5 * free;
        h.yaw = 0.7 * free;
        h.pose({ ...crouch(0.4), armL: 0.5, sprL: 1.3, armR: -0.2, sprR: 1.3 }, 1, 20);
        s.tower.draw(t + 4, { look: h.pos.toArray(), size: 0.8, round: 2.4, trail: streak(TOP - 8, up), shy: [h.pos], gap: 1.7 });
        if (t > 0.45) spray(s, t, dt, 3);
        s.cam.set([0.5, TOP + 3.8 - t * 1.6, 6.9], [0, TOP - 4.2 - t * 3.8, 1.4], 52);
        s.speed = 0.5;
      },
      after(s) {
        onHead(s.pal, s.coco);
      },
    },

    // ---- down the face of it, hands behind his head
    {
      beats: 3,
      start(s) {
        s.only(s.hero, s.tower.parts, s.land);
        aboard(s.hero);
      },
      cues: [
        [0, (s) => s.sfx('slide', 0.7)],
        [0.5, (s) => s.sfx('slide', 0.6, 1.15)],
      ],
      play(s, t, dt) {
        const h = s.hero;
        const up = 29 - 17 * t;
        plunge(s, h, up, 1.3, 0.45);
        h.pose(crouch(0.45 + 0.1 * Math.sin(t * 9)), 1, 20);
        h.hand('L', BEHIND, { space: 'head', pole: [1, 0.2, 0] });
        h.hand('R', [-BEHIND[0], BEHIND[1], BEHIND[2]], { space: 'head', pole: [-1, 0.2, 0] });
        s.tower.draw(t + 5, { look: [h.pos.x, h.pos.y - 1, h.pos.z + 3], size: 0.8, from: up - 14, to: Math.min(35, up + 16), round: 2.2, trail: streak(40, up) });
        spray(s, t, dt, 8);
        s.sunFrom(22, 0.95);
        s.cam.set([2.0, h.pos.y - 1.5, h.pos.z + 2.5], [0.25, h.pos.y + 0.75, h.pos.z + 0.1], 46, -0.08);
        s.cam.hand = 1.5;
        s.speed = 0.7;
      },
    },

    // ---- off the foot of it, and past
    {
      beats: 2,
      start(s) {
        s.only(s.hero, s.tower.parts, s.land);
        aboard(s.hero);
      },
      cues: [
        [0.33, (s) => s.sfx('dashjump', 0.8)],
        [0.5, (s) => s.sfx('dash', 0.7, 0.8)],
      ],
      play(s, t, dt) {
        const h = s.hero;
        const up = 24 * (1 - ease.out(span(t, -0.06, 0.4)));
        plunge(s, h, up, 1.1, 0.3);
        const on = span(t, 0.33, 0.7);
        h.pos.z += 6 * on;
        h.pos.y = lerp(h.pos.y, 1.5, on);
        h.pm.group.rotation.x -= 0.5 * on;
        h.pose({ ...crouch(0.7), armL: 0.4, sprL: 1.4, armR: 0, sprR: 1.4 }, 1, 20);
        s.tower.draw(t + 6, { look: h.pos.toArray(), size: 0.95, round: 2, trail: streak(40, up) });
        spray(s, t, dt, 5, 300);
        s.cam.set([0.7, 0.25, 16.4], [0, 6.9, 6], 58);
        s.fadeTo = 0xe4fbff;
        s.fade = span(t, 0.56, 0.7) ** 2;
      },
    },

    // ---- it leans over after him to come down on everything; and he clicks his fingers
    {
      beats: 8,
      start(s) {
        s.only(s.hero, s.tower.parts, s.land, s.pal, s.coco);
        fresh(s.hero).place(0, 18, 0.45).settle();
        s.fx.dust(0.6, 0.1, 18.2, 14, 3, 1.4, 1, 0.7);
      },
      cues: [
        [0, (s) => s.sfx('land', 0.5, 0.9)],
        [0.35, (s) => s.sfx('roar', 0.35, 0.8)],
        [SNAP, (s) => {
          s.impact(0.1);
          s.cam.shake(0.8);
          s.sfx('frost', 1);
          s.fx.ring(0, 0.15, 18, 0.4, 16, 0.6, 0xbff0ff, 'zthick');
        }],
        [SNAP + 0.5, (s) => s.sfx('frost', 0.5, 1.3)],
      ],
      play(s, t, dt) {
        const h = s.hero;
        const bend = ease.io(span(t, 0.0, 1.35));
        s.tower.shape(hook(bend));
        const cold = t < SNAP ? -9 : lerp(-2, 30, ease.io(span(t, SNAP, 7 * BEAT)));
        s.tower.draw(Math.min(t, SNAP) + 8, { look: [0, 1, 21], size: 1.05, round: 2, cold, climb: 0.6 });
        const { x, y, z } = tip(s);
        stand(s.pal, x, y, z, 0.4);
        // a hand through his hair, and then up by his ear
        const click = ease.in(span(t, SNAP - 0.09, SNAP));
        h.pose({ legL: 0.08, legR: -0.06, splay: 0.12 });
        h.hand('L', key(t, [[0.15, [0.42, -0.1, 0.1]], [0.4, [0.24, 0.42, 0.16]], [0.7, [0.2, 0.34, -0.12]], [1.0, [0.56, 0.3, 0.2]]]).map((v, i) => v + click * [0.06, -0.1, 0.08][i]), { space: 'head', pole: [1, -0.4, 0] });
        h.look(0.1, 0.02, key(t, [[0.2, 0], [0.45, 0.14], [0.8, 0]]));
        s.cam.set([2.9, 0.25, 20.3], from([2.9, 0.25, 20.3], -0.58, lerp(0.66, 0.8, ease.io(span(t, 0.1, 1.2)))), 72);
        if (t < SNAP) return;
        icicles(s, cold);
        // the cold: over the sand, and up
        const r = Math.min(12, (t - SNAP) * 40);
        s.batch.add('zdisc', 0, 0.03, 18, r, 1, r, 0, 0, 0, 0xe6fbff);
        const p = h.point('foreL', [0, -0.34, 0]);
        const k = arc(span(t, SNAP, SNAP + 0.2)) * 0.9;
        s.batch.add('glint', p.x, p.y, p.z, k, k, k, 0, 0.6, t * 4);
        for (let i = ticks(t, dt, 140); i > 0 && cold < 29; i--) {
          s.tower.on(Math.max(0, cold), (s.rnd() - 0.5) * 3, 0.8, _p, _y);
          s.fx.puff(_p.x, Math.max(0.2, _p.y), _p.z, s.rnd() < 0.5 ? 0xffffff : 0xbff4ff, _y.x * 4, _y.y * 3 + 1, _y.z * 4, 0.6, 3, 0.3 + s.rnd() * 0.5);
        }
      },
      after(s) {
        onHead(s.pal, s.coco);
      },
    },

    // ---- it goes the whole way up, to the very last of them
    {
      beats: 3,
      start(s) {
        s.only(s.tower.meshes, s.pal, s.coco, s.icePal, s.iced, s.land);
        s.icePal.scale.setScalar(0.85);
      },
      cues: [
        [BEAT, (s) => s.sfx('frost', 0.5, 1.8)],
        [0.68, (s) => s.sfx('slide', 0.3, 1.6)],
      ],
      play(s, t) {
        const { x, y, z } = tip(s);
        const got = t > BEAT;
        stand(s.pal, x, y, z, 0);
        s.pal.visible = s.coco.visible = !got;
        s.icePal.visible = s.iced.visible = got;
        s.icePal.position.set(x, y, z);
        s.tower.draw(8, { look: [0, 1, 21], size: 0.9, round: PI, from: 25.5, cold: lerp(24.6, 30.5, span(t, 0, 0.36)), shy: [_s2.set(x, y + 0.7, z)], gap: 2.1, bright: 0.62 });
        s.cam.set([x + 0.7, y + 0.35, z + 3.6], [x, y + 0.85, z], 34);
      },
      after(s, t) {
        onHead(s.pal, s.coco);
        onHead(s.pal, s.iced);
        // it slides, and it goes
        const q = Math.max(0, t - 0.68);
        const slip = ease.in(span(q, 0, 0.16));
        s.iced.position.z += 0.4 * slip;
        s.iced.rotation.x += slip * 0.9 + q * 2;
        s.iced.position.y -= 14 * Math.max(0, q - 0.12) ** 2;
      },
    },

    // ---- and that is better
    {
      beats: 5,
      start(s) {
        s.only(s.hero, s.tower.parts, s.land, s.iced, s.grins[0]);
        fresh(s.hero).place(0, 18, 0.55);
        park(s.hero, -0.75, 0.8, 17.5);
        s.hero.settle();
        s.tower.draw(8, { look: [0, 1, 21], size: 1.05, round: 2, cold: 40 });
      },
      cues: [
        [1.5 * BEAT, (s) => s.sfx('land', 0.5, 1.4)],
        [3 * BEAT, (s) => s.sfx('frost', 0.35, 1.6)],
      ],
      play(s, t) {
        const h = s.hero;
        const c = 1.5 * BEAT;
        const sip = span(t, 2.1 * BEAT, 2.8 * BEAT) * (1 - span(t, 3.8 * BEAT, 4.3 * BEAT));
        if (t < 2.1 * BEAT || t > 4.3 * BEAT) h.hand('L', [0.42, 0.4 - 0.08 * arc(span(t, c, c + 0.2)), 0.4]);
        else h.hand('L', key(ease.io(sip), [[0, [0.42, -0.08, 0.4]], [1, [0.02, -0.5, 0.36]]]), { space: 'head', pole: [1, -0.5, 0.2] });
        const done = ease.io(span(t, 3.8 * BEAT, 4.2 * BEAT));
        h.look(-0.55 * done, 0.05, 0.08 * done);
        s.grins[0].visible = done > 0.5;
        const near = ease.io(span(t, 1.7 * BEAT, 2.8 * BEAT));
        s.cam.set([lerp(0.2, 0.1, near), lerp(0.8, 1.35, near), lerp(21.9, 20.6, near)], [lerp(0, 0.12, near), lerp(1.95, 1.72, near), 18], 40);
        slam(s, 'COLD.', t - 3 * BEAT, 25, 15, 0xffffff, 0x6fe6f4, () => ({}));
        for (let i = 0; i < 3; i++) s.batch.add('zsoft', (i - 1) * 4, 0.03, 17, 7, 1, 7, 0, 0, 0, 0xffffff);
        icicles(s, 40);
        s.fallen = c > t ? 9 * (1 - (t / c) ** 2) : 0;
      },
      after(s) {
        inHand(s, s.hero, 'L', s.iced);
        s.iced.position.y += s.fallen;
      },
    },
  ],

  // Surf, in D dorian, with one tune: up to the D, back through the B natural, and down the steps.
  // At the top of the tower it is a lazy afternoon's version, broken off by the word; what he falls
  // down is a run of the same notes, picked as fast as a hand can from the top of the neck to the
  // bottom; the ice goes back up it; and on the card the band has it whole, and leaves it on a
  // chord that the first bar answers.
  score(m) {
    const [warm, hold, edge, ride, foot, loom, last, cold, card] = [1, 2, 3, 4, 5, 6, 7, 8, 'splash'].map((i) => m.shot(i));
    const picked = (at, line, vol = 0.9) => m.seq('surf', at, line.split(' ').flatMap((n) => (n === '|' ? [] : [n, n === '.' ? n : '<' + n])).join(' '), { step: 0.25, vol, gate: 0.95 });

    // a quiet drink
    m.hit('crash', 0, 0.35);
    m.air(0, 12, 700, 0.3);
    m.drums(0, { shaker: 'xoxoxo', rim: '..x..x' }, { step: 0.5, vol: 0.7 });
    m.seq('pick', 0, 'D2 . . A2 D2 .', { step: 0.5, vol: 0.7 });
    m.seq('pluck', 0, '. F3+C4 . F3+B3 . .', { step: 0.5, vol: 0.5 });
    m.seq('twang', 0, 'A4 - D5 C5 - .', { step: 0.5, vol: 0.6 });

    // it is warm: everything sags
    m.hit('snare', warm, 0.6).hit('kick', warm, 0.8);
    m.seq('stab', warm, 'G#3+D4+F4 - G3+C#4+E4 - F#3+C4+D#4 -', { step: 0.25, vol: 0.9 });
    m.seq('tuba', warm, 'G#2 G2 F#2 F2', { step: 0.5, vol: 0.7 });
    m.drums(warm + 1.5, { tick: 'x.x' }, { step: 0.5 });

    // tiptoe
    m.seq('pizz', hold, 'D3 F3 G#3 . B3 . . .', { step: 0.25, vol: 0.8 });
    m.drums(hold, { shaker: 'xoxoxoxo' }, { step: 0.5, vol: 0.5 });
    m.seq('pizz', hold + 1.5, 'A3 F3', { step: 0.5, vol: 0.6 });
    m.hit('rim', hold + 2.5, 0.9, 0.7).note('bell', hold + 2.5, 'A5', 1.5, 0.4);
    m.seq('pizz', hold + 3, 'D3 . C3 .', { step: 0.25, vol: 0.55 });
    m.drums(hold + 4.25, { snare: 'ooooxxX' }, { step: 0.25, vol: 0.9 });
    m.note('whistle', hold + 5, 'E5', 0.8, 0.35);

    // the drop: down the whole of the neck, with the cuts on the three, three and two
    m.drums(edge, { kick: 'x.ox..x.ox..x.x.', snare: '..x...x...x..xxX', ride: 'xoxoxoxoxoxoxoxo' }, { step: 0.5 });
    for (const at of [edge, ride, foot]) m.hit('crash', at, 0.7);
    picked(edge, 'D6 C6 A5 G5 F5 E5 | D5 C5 A4 G4 F4 E4 | D4 C4 A3 E3', 1);
    m.seq('pick', edge, 'D2 D2 A2 D2 D2 C2 | F2 F2 C3 F2 F2 E2 | G2 G2 A2 A2', { step: 0.5, vol: 0.9 });
    m.seq('organ', edge, '. F3+A3+D4 . F3+A3+D4 . . | . A3+C4+F4 . A3+C4+F4 . . | B3+D4+G4 - C#4+E4+A4 -', { step: 0.5, vol: 0.45, gate: 0.6 });
    m.hit('tom', foot, 1, 1.3).hit('tom', foot + 0.5, 1, 1).hit('tom', foot + 1, 1, 0.8).hit('tom', foot + 1.5, 1.1, 0.65);

    // it leans over, by half steps; and then there is not a sound but one
    m.hit('boom', loom, 0.6);
    m.seq('pick', loom, 'D2 D2 D#2 D#2 E2 F2 F#2', { step: 0.5, vol: 0.9 });
    m.seq('organ', loom, 'D3+F3 - D#3+F#3 - E3+G3 F3+G#3 F#3+A3', { step: 0.5, vol: 0.5 });
    m.drums(loom, { tom: 'o.o.o.oooxoxxx', kick: 'x...x...x.x.x.' }, { step: 0.25, vol: 0.9 });
    m.riser(loom + 0.5, 3, 0.6);
    m.hit('snap', loom + 4, 1.4).hit('impact', loom + 4.25, 1).hit('anvil', loom + 4.25, 0.6, 1.5);

    // the ice goes up
    m.note('sub', loom + 4.25, 'D1', 3, 0.7);
    m.air(loom + 4.25, 4, 2400, 0.35);
    m.seq('musicbox', loom + 4.5, 'D4 E4 F4 A4 B4 C5 D5 E5 F5 A5 B5 C6', { step: 0.25, vol: 0.55 });
    m.seq('bell', loom + 5.5, 'D5 A5 D6 F6 A6', { step: 0.5, vol: 0.25 });

    // to the last of them; and a small thing falls a long way
    m.note('theremin', last, 'A5', 0.9, 0.25);
    m.note('bell', last + 1, 'D7', 1.5, 0.45).hit('rim', last + 1, 0.7, 1.6);
    m.hit('tick', last + 1.9, 1.2);
    ['E6', 'D#6', 'D6', 'C#6', 'C6', 'B5', 'A#5', 'A5', 'G#5', 'G5', 'F#5', 'F5', 'E5', 'D#5', 'D5', 'C#5', 'C5', 'B4', 'A4'].forEach((n, i) => m.note('whistle', last + 2.1 + i * 0.125, n, 0.14, 0.3));

    // caught; tried; approved
    m.hit('stomp', cold + 1.5, 0.7).hit('clap', cold + 1.5, 0.5);
    m.seq('pick', cold + 1.5, 'D2 . . A2 .', { step: 0.5, vol: 0.7 });
    m.drums(cold + 2, { shaker: 'xoxo' }, { step: 0.25, vol: 0.6 });
    m.hit('crash', cold + 3, 0.5).hit('kick', cold + 3, 0.9).hit('anvil', cold + 3, 0.35, 2);
    m.seq('stab', cold + 3, 'F3+C4+E4 - G3+D4+F#4 -', { step: 0.25, vol: 0.9 });
    m.note('bell', cold + 3, 'A6', 1, 0.35).note('bell', cold + 3.5, 'D7', 1, 0.3);
    m.drums(cold + 4, { snare: 'xxxX', tom: 'x.xx' }, { step: 0.25, vol: 0.9 });

    // and the tune
    m.hit('crash', card, 0.9).hit('boom', card, 0.5);
    m.drums(card, { kick: 'x...x.o.', snare: '..xx..x.', ride: 'xoxoxoxo' }, { step: 0.5, times: 2 });
    picked(card, 'A4 A4 D5 C5 C5 A4 B4 G4 | A4 A4 F4 E4 D4 D4 E4 F#4', 1);
    m.seq('pick', card, 'D2 D2 A2 D2 G2 G2 D3 B2 | F2 F2 C3 F2 G2 G2 A2 C#3', { step: 0.5, vol: 0.85 });
    m.seq('organ', card, '. F3+A3+D4 . G3+B3+D4 . A3+C4+F4 . G3+C#4+E4', { step: 1, vol: 0.45, gate: 0.4 });
    m.hit('crash', card + 8, 0.8).hit('kick', card + 8, 1);
    m.note('surf', card + 8, 'F#4+A4+E5', 2.5, 0.75).note('organ', card + 8, 'D3+A3+B3', 2.5, 0.45).note('twang', card + 8, 'D2', 3, 0.9);
    m.note('bell', card + 9.5, 'A6', 1, 0.25);
    // it drops away, and up again to the first bar
    [1.3, 1.1, 0.9, 0.75, 0.6].forEach((p, i) => m.hit('tom', card + 10.75 + i * 0.25, 0.5 + i * 0.08, p));
    m.swell(card + 10.6, 1.4, 0.7);
  },

  splash: {
    len: 12 * BEAT,
    side: 1,
    yaw: 0,
    pose: SIT,
    look3: [0.1, 0, 0.06],
    hands: { L: { at: BEHIND, space: 'head', pole: [1, 0.3, -0.2] }, R: { at: [-0.5, 0.26, 0.44], pole: [-1, -0.8, 0] } },
    drift: 0,
    cam: { fov: CARD.fov, dist: CARD.pos[2], aim: CARD.at[1] + 0.36, up: CARD.pos[1] + 0.36 },
    tall: { hero: CARD.down * 100, tag: -27 },
    colors: { bg: 0x0b80bc, bg2: 0x35d0d8, slab: 0xff5c98, slab2: 0xc91f66, name: 0xffffff, name2: 0x9cf0fa, edge: NAVY, band: NAVY, tag: CREAM },
    start(s, h) {
      const y = h.pos.y + 0.36;
      lounge(h, y);
      climbUp(s, y - TOP);
      s.sunFrom(34, 0.55);
      for (const m of [...s.heap, s.iced]) m.visible = true;
    },
    pattern(L, t, x) {
      // the sun, with a ring of light going out from it
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + t * 0.12;
        L.poly([x + Math.cos(a - 0.1) * 26, -14 + Math.sin(a - 0.1) * 26, x + Math.cos(a) * 90, -14 + Math.sin(a) * 90, x + Math.cos(a + 0.1) * 26, -14 + Math.sin(a + 0.1) * 26], 0xffffff, { alpha: 0.16 });
      }
      L.circle(x, -14, 25, 0xffe27a, { to: 0xffb63a });
    },
    play(s, t, dt, h) {
      // it all drops off the bottom, and the lens goes up to where the film starts
      const q = span(t, 12 * BEAT - 0.5, 12 * BEAT);
      s.grins[1].visible = q <= 0;
      if (q <= 0) return;
      const down = 130 * q * q;
      for (const op of s.back.ops.slice(1)) for (const p of op.pts) for (let i = 1; i < p.length; i += 2) p[i] -= down;
      if (!s.isle.visible) {
        s.light(DAY);
        for (const m of [...s.tower.parts, ...s.land]) m.visible = true;
      }
      const y = h.pos.y + 0.36;
      h.hand('R', SIP, { space: 'head', pole: [-1, -0.5, 0.2] }).look();
      s.tower.draw(t - 12 * BEAT, CLIMB);
      soar(s, JOIN * ease.in(q), y);
    },
    front(F, t) {
      const down = 130 * span(t, 12 * BEAT - 0.5, 12 * BEAT) ** 2;
      for (const op of F.ops) for (const p of op.pts) for (let i = 1; i < p.length; i += 2) p[i] -= down;
    },
    after(s, t, dt, h) {
      inHand(s, h, 'R', s.iced);
    },
  },
};
