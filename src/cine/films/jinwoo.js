// Jinwoo's film: one of him and a horde of them, by moonlight. Ice blue is theirs and violet is his, and
// the film is one picture turned inside out: it opens on a dark full of ice-blue eyes with one violet
// pair in the middle, and closes on a dark full of violet eyes with one ice-blue pair left.
//
// In between they jump him, and he goes through all of them between two beats of a heart. They burst,
// but their shadows stay on the floor. The biggest of them, their king, comes down behind him, and its
// own great shadow falls over him. Then every shadow there opens violet eyes, the king's last of all,
// and they stand up behind him, under a moon that has turned his colour.

import * as THREE from 'three';
import { glow, SHARED } from '../../gfx.js';
import { P, GEO, part, merge } from '../../geo.js';
import { drawShade } from '../../fx.js';
import { key, span, ease, arc, lerp, mulberry32, PI, TAU } from '../kit.js';
import { mood, sunAt, MOODS } from '../looks.js';

const BPM = 142;
const B = 60 / BPM; // one beat (s)
const HELD = 0.1; // how long everything stands still when they burst (s)
export const ICE = [0.42, 1, 1.5]; // the light of their eyes
export const VIOLET = [0.72, 0.26, 2.3]; // and of everything that is his

export const MOONLIT = mood(MOODS.void, {
  sun: { dir: sunAt(21, PI), color: 0xcfe4ff, intensity: 6 },
  hemi: { sky: 0x262a44, ground: 0x08070e, intensity: 0.22 },
  fill: { color: 0x6a5cae, intensity: 0.3 },
  sky: { top: 0x000000, mid: 0x000000, stars: 0 },
  fog: { color: 0x020309, sun: 0x6a84a6, density: 0.02 },
  terrain: { dirt: 0x8a9cc4 }, // the dust
  grade: { saturation: 0.95, contrast: 1.1, vignette: 0.4 },
  bloom: { strength: 0.6, threshold: 0.9 },
});
export const DARK = mood(MOONLIT, { sun: { intensity: 0 }, hemi: { intensity: 0 }, fill: { intensity: 0 }, fog: { color: 0x000000, sun: 0x000000 } });
export const UPRISING = mood(MOONLIT, { sun: { dir: sunAt(16, 0), color: 0xb48aff, intensity: 5 }, fog: { color: 0x030208, sun: 0x5a35a8, density: 0.008 } });

// where the lens stands, what it looks at and how wide it sees, for the picture the film keeps coming
// back to: him in the middle, all of them round him, the moon behind
const WIDE = [[0, 3.4, 12.5], [0, 1.6, 0], 36];
const NEAR = [[0, 3, 9.8], [0, 1.5, 0], 36]; // closer in, as the film opens and closes
const LOW = [[0, 0.7, 10.4], [0, 2.4, 0], 40]; // from the floor
const BACK = [[0, 3.3, 15.8], [0, 3.1, 0], 41]; // further off, to take in the king
/** The lens, `k` of the way from one of those to another. */
const lens = (s, a, b, k) => s.cam.set(...a.map((v, i) => (i < 2 ? v.map((n, j) => lerp(n, b[i][j], k)) : lerp(v, b[i], k))));

// the horde, a row to a line: how far out they stand, how many, how far round him the row reaches (from the
// moon, each way), how near him they are and how high when time stops, and who is in it
const ROWS = [
  [4.4, 8, 1.8, 2.4, 0.5, ['skitter', 'shade', 'lancer', 'skitter']],
  [7, 10, 1.85, 3.8, 1.9, ['lancer']],
  [10, 12, 1.75, 5.2, 3.6, ['shade', 'lancer', 'brute', 'shade']],
  [13.5, 14, 1.3, 6.6, 5.4, ['shade', 'shade', 'brute']],
];
export const TINT = { shade: [0.26, 0.38, 0.58], skitter: [0.4, 0.42, 0.55], brute: [0.4, 0.46, 0.62], lancer: [0.26, 0.32, 0.44] };
// where their eyes are: height, ahead, apart, size
const EYES = { shade: [1.57, 0.26, 0.14, 0.14], skitter: [0.55, 0.66, 0.12, 0.14], brute: [2.24, 0.62, 0.2, 0.19], lancer: [1.06, 1, 0.25, 0.15] };

/**
 * The last cut of the film, a line right across the screen: [x, y, x, y]. It goes through where his eyes will be
 * on the card, which puts him on the right, or in the middle if the window is narrow.
 */
const lastCut = (L) => {
  const y = L.w < 62 ? 18 : 13 - L.w * 0.163;
  return [-150, y - 52, 150, y + 52];
};

// his poses
export const STAND = { legL: 0.12, kneeL: 0, legR: -0.12, kneeR: 0, splay: 0.14, lean: 0, armL: 0.05, armR: 0.05, sprL: 0.32, sprR: 0.32, elbL: 0.25, elbR: 0.25, head: 0.25, tail: 0 };
export const GUARD = { splay: 0.16, armL: 0.75, armR: 0.75, sprL: -0.48, sprR: -0.48, elbL: 0.5, elbR: 0.5, head: 0.2 }; // blades up before his face
export const LUNGE = { legL: 1.4, kneeL: 1.6, legR: -1, kneeR: 0.3, lean: 0.75, armR: 2, elbR: 0.1, armL: -1.5, sprL: 0.2, elbL: 0, head: -0.6, tail: 1.4 };
export const LEAP = { legL: 1.35, kneeL: 2.1, legR: 0.3, kneeR: 1.5, splay: 0.2, lean: 0.25, armL: 0.5, armR: 0.5, sprL: 1.45, sprR: 1.45, elbL: 0.35, elbR: 0.35, head: 0.35, tail: 1.3 };
export const LANDED = { legL: 1.3, kneeL: 1.8, legR: -0.4, kneeR: 1.6, splay: 0.35, lean: 0.5, armL: -0.5, armR: -0.5, sprL: 1.1, sprR: 1.1, elbL: 0.1, elbR: 0.1, head: 0.1, tail: 0.9 };
export const POWER = { legL: 0.2, legR: -0.25, splay: 0.26, armL: 0.2, armR: 0.2, sprL: 0.6, sprR: 0.6, elbL: 0.5, elbR: 0.5, head: 0.2 };
const POSTER = { legL: 1.4, kneeL: 1.9, legR: 0.1, kneeR: 1.2, splay: 0.6, lean: 0.6, twist: 0.4, armR: 0.35, sprR: 1.65, elbR: 1.5, armL: 1.9, sprL: 1, elbL: 0.3, head: -0.3, tail: 1.2 };
/** `k` of the way from one of them to another. */
export const between = (a, b, k) => Object.fromEntries(Object.keys(a).map((j) => [j, lerp(a[j], b[j], k)]));

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const turned = (pitch, yaw, roll = 0) => _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));

// ------------------------------------------------------------------ lights and flat things

/** Many of one flat bright thing (`cap` at most): `mesh.put(matrix, [r, g, b])` for each, afresh every frame. */
export function many(s, geometry, material, cap) {
  const mesh = s.prop(new THREE.InstancedMesh(geometry, material, cap));
  mesh.setColorAt(0, _c.set(0xffffff));
  mesh.put = (m, rgb) => {
    mesh.setMatrixAt(mesh.count, m);
    mesh.setColorAt(mesh.count++, _c.setRGB(...rgb));
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  };
  s.crowds.push(mesh);
  return mesh;
}

/** A round light: a disc of `core`, its radius 1, and round it a glow that starts as `rim` and dies away over `reach` more. */
export function halo(s, core, rim, reach) {
  const rings = [[0, core], [1, core]];
  for (let i = 0; i <= 40; i++) rings.push([1 + reach * (i / 40) ** 1.6, rim.map((v) => v * (1 - i / 40) ** 2.6)]);
  const n = 96;
  const g = new THREE.RingGeometry(0, 1, n, rings.length - 1);
  const col = [];
  rings.forEach(([r, c], row) => {
    for (let i = 0; i <= n; i++) {
      g.attributes.position.setXY(row * (n + 1) + i, Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r);
      col.push(...c);
    }
  });
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return s.prop(new THREE.Mesh(g, glow({ key: 'jinwoomoon', power: 1, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
}

/** Hang one of those behind the point `at`, its disc `r` degrees across as the lens sees it, `far` off. */
export function hang(light, s, at, r, far = 130) {
  _v.fromArray(at).sub(s.cam.pos).normalize();
  light.position.copy(s.cam.pos).addScaledVector(_v, far);
  light.scale.setScalar(far * Math.tan((r * PI) / 360));
  light.lookAt(s.cam.pos);
}

/** The lamp on his face, for when the moon is behind him: how bright, from where, at what. */
export function lamp(s, power, from, at) {
  s.lamp.power = power;
  s.lamp.from.set(...from);
  s.lamp.at.set(...at);
}

/**
 * The line his blades draw, `w` thick, through every point of `pts`, as far as `k` (0..1) of the way along.
 * Returns the point it has got to.
 */
export function thread(s, pts, w, k = 1) {
  const gap = (i) => Math.hypot(...pts[i].map((v, j) => v - pts[i - 1][j]));
  let left = pts.reduce((sum, _, i) => sum + (i ? gap(i) : 0), 0) * k;
  let end = pts[0];
  for (let i = 1; i < pts.length && left > 0.01; i++) {
    const from = pts[i - 1];
    const long = Math.min(left, gap(i));
    end = from.map((v, j) => lerp(v, pts[i][j], long / gap(i)));
    const [x, y, z] = end.map((v, j) => v - from[j]);
    s.batch.add('thread', ...end.map((v, j) => (v + from[j]) / 2), w, w, long, -Math.asin(y / long), Math.atan2(x, z), 0, s.wire);
    left -= long;
  }
  return end;
}

// ------------------------------------------------------------------ eyes and shadows

/**
 * A pair of eyes at `p`, turned by `q`: each `apart` from the middle, `r` half as wide as one of them (below 0
 * they slant the other way: afraid), `open` 0..1. `flat`: on the floor, in the shadow of whoever's they are.
 */
export function eyes(s, p, q, apart, r, open, rgb, flat = false) {
  if (open < 0.02) return;
  for (const side of [1, -1]) {
    _m.compose(_v.set(side * apart, 0, 0).applyQuaternion(q).add(p), q, _s.set(side * r, Math.abs(r) * open, 1));
    s.eyes.put(flat ? _m.premultiply(press(_n, true)) : _m, rgb);
  }
}

/** The eyes of one of the horde, where its head is. `yaw`: which way they look, if not the way it faces. */
export function gaze(s, m, { open = 1, rgb = ICE, yaw = m.yaw, big = 1, flat = false } = {}) {
  const [h, z, apart, r] = EYES[m.type];
  turned(m.pitch, yaw, m.roll);
  _p.set(0, h + (m.def.fly ? Math.sin(m.phase * 0.4) * 0.2 : 0), z).applyQuaternion(_q).add(_v.set(m.x, m.y, m.z));
  eyes(s, _p, _q, apart * big, r * big, open, rgb, flat);
}

/**
 * What presses a thing flat on the floor, away from the light, as a shadow is. `front`: a little higher than the
 * rest, and with the side that faced away from the light on top, so that a face can be seen in it.
 */
function press(out, front) {
  const d = SHARED.uSunDir.value;
  return out.set(1, -d.x / d.y, 0, 0, 0, front ? -0.002 : 0.02, 0, front ? 0.07 : 0, 0, -d.z / d.y, 1, 0, 0, 0, 0, 1);
}

/** The shadow one of the horde throws, lying there with nobody to throw it. */
function stain(s, m) {
  _n.compose(_p.set(m.x, m.y, m.z), turned(m.pitch, m.yaw, m.roll), _s.setScalar(m.scale));
  s.stains[m.type].put(press(_m, false).multiply(_n), [1, 1, 1]);
}

/**
 * The king's shadow: the same giant again, all one dark colour. It lies on the floor (`flat(true)`) or stands
 * up; `light(k)` lights its crown, its eyes and its heart, and `dark` is what colour the rest of it is.
 */
export function twin(s) {
  const b = s.boss('cinder', { scale: 1.35 });
  const { group, core } = b.rig;
  const mat = glow({ key: 'jinwootwin', power: 1, side: THREE.DoubleSide });
  const body = [];
  group.traverse((o) => {
    if (o.userData.ink) o.visible = false;
    else if (o.isMesh && o !== core) body.push(o);
  });
  for (const o of body) Object.assign(o, { material: mat, castShadow: false });
  core.material = glow({ key: 'jinwooheart', vertexColors: false, power: 1, side: THREE.DoubleSide });
  core.geometry = new THREE.SphereGeometry(0.5, 48, 24);
  b.floor = s.prop(new THREE.Group());
  b.floor.matrixAutoUpdate = false;
  b.floor.add(group);
  b.flat = (on) => {
    if (on) press(b.floor.matrix, true);
    else b.floor.matrix.identity();
    b.floor.matrixWorldNeedsUpdate = true;
  };
  b.light = (k, dark = [0.012, 0.006, 0.022]) => {
    const lit = VIOLET.map((v, i) => dark[i] + v * k);
    core.material.color.setRGB(...lit);
    for (const { geometry } of body) {
      const { color, aGlow } = geometry.attributes;
      for (let i = 0; i < color.count; i++) color.setXYZ(i, ...(aGlow.getX(i) > 2.3 ? lit : dark));
      color.needsUpdate = true;
    }
  };
  return b;
}

// ------------------------------------------------------------------ the horde, and him

/**
 * A creature turned cold: what is redder than it is blue has the two swapped, and is paler. Its lit
 * eyes go out (`blind`): the film gives it its own, that can open and shut (gaze).
 */
export function chill(geometry, blind = false) {
  const { color: c, aGlow } = geometry.attributes;
  for (let i = 0; i < c.count; i++) {
    let [r, g, b] = [c.getX(i), c.getY(i), c.getZ(i)];
    if (r > b) [r, g, b] = [lerp(b, g, 0.45), g, lerp(r, g, 0.3)];
    if (blind && aGlow && aGlow.getX(i) > 2.3) {
      aGlow.setX(i, 0);
      r = g = b = 0;
    }
    c.setXYZ(i, r, g, b);
  }
}

/** All of them in their places round him, `off` metres further out than they end up. */
function ringed(s, off) {
  for (const m of s.horde) {
    const k = 1 + off / Math.hypot(...m.home);
    Object.assign(m, { x: m.home[0] * k, y: 0, z: m.home[1] * k, yaw: Math.atan2(-m.home[0], -m.home[1]), pitch: 0, roll: 0 });
  }
}

/** All of them `k` of the way from their places (0) to where time stops for them in mid-air (1). */
function pounce(s, k) {
  for (const m of s.horde) {
    m.x = lerp(m.home[0], m.leap[0], k);
    m.z = lerp(m.home[1], m.leap[1], k);
    m.y = m.leap[2] * Math.sin((k * PI) / 2);
    m.pitch = m.leap[3] * k - 0.5 * arc(k);
    m.roll = m.leap[4] * k;
    m.phase = m.still;
  }
}

/** One of them alone with him, for one cut: where it hangs, and the note of the tune (score) that the blade rings on. */
function alone(s, type, where, note) {
  s.prey = s.horde.find((m) => m.type === type);
  Object.assign(s.prey, where);
  s.only(s.hero, s.prey, s.eyes, s.moon);
  s.sfx('edge', 0.8, note);
}

/** A blade of light on each of his daggers, long enough to be seen from across the set. `soft`: with a glow round it. */
export function draw(a, soft = false) {
  for (const side of ['L', 'R']) {
    const add = (shape, size, o) => a.attach(`fore${side}`, new THREE.Mesh(merge([part(shape, a.pm.glint, 0, 0, 0, ...size)], { raw: true }), glow(o)), [0, -0.29, 0.52], [PI / 2, 0, 0]);
    add(GEO.cone4, [0.055, 0.8, 0.022], { key: 'jinwooblade', power: 3 });
    for (let i = 1; soft && i < 8; i++) {
      const light = add(GEO.ico1, [0.03 + i * 0.03, 0.9 + i * 0.03, 0.03 + i * 0.03], { key: 'jinwoosoft', power: 0.11, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      light.userData.ink = true; // no line round it
    }
  }
}

/** Eyelids, which his figure has none of: a lid with its lash hung over each eye. Returns blink(open). */
export function lids(a) {
  const { skin, hair } = a.ch.look;
  const list = [0.085, -0.085].map((x) => {
    const lid = new THREE.Mesh(merge([P(GEO.box, skin, 0, -0.042, 0, 0.082, 0.084, 0.012), P(GEO.box, hair, 0, -0.082, 0.003, 0.086, 0.014, 0.014)], { raw: true }), a.pm.mat);
    return a.attach('head', lid, [x, 0.247, 0.181]);
  });
  return (open) => {
    for (const lid of list) {
      lid.visible = open < 0.98;
      lid.scale.y = 1 - open;
    }
  };
}

export default {
  id: 'jinwoo',
  name: 'JINWOO',
  line: 'OUTNUMBERS YOU!',
  bpm: BPM,
  set: { floor: { color: 0xc4d0e2, r: 140 }, look: MOONLIT },

  build(s) {
    s.crowds = [];
    s.sky(false);
    s.moon = halo(s, [0.86, 0.97, 1.05], [0.21, 0.26, 0.37], 4);
    s.hismoon = halo(s, [0.3, 0.11, 0.62], [0.2, 0.055, 0.36], 3.6); // the same, turned his colour
    s.mist = halo(s, [0.03, 0.01, 0.07], [0.03, 0.01, 0.07], 2.4); // a little light among his ranks, to see them against
    const eye = new THREE.ShapeGeometry(new THREE.Shape([[-1, -0.32], [0.1, -0.42], [1, 0.52], [-0.1, 0.24]].map((p) => new THREE.Vector2(...p))));
    s.eyes = many(s, eye, glow({ key: 'jinwooeyes', vertexColors: false, power: 2, fog: false, side: THREE.DoubleSide }), 100);

    // his colour, for his eyes and his line: violet, unless he is wearing another
    const c = new THREE.Color(s.hero.pm.glint);
    s.his = [c.r * 2.4, c.g * 2.4, c.b * 2.4];
    s.wire = { r: c.r * 3.6, g: c.g * 3.6, b: c.b * 3.6 };
    draw(s.hero);
    draw(s.star, true);
    s.blink = lids(s.hero);
    s.blink(1);
    s.lamp = s.spot({ angle: 0.5, color: 0xcfe0ff, power: 0, beam: 0 });

    // the horde: a horseshoe behind and beside him, open toward the lens, with a lane to the moon
    const rnd = mulberry32(5);
    s.horde = [];
    ROWS.forEach(([out, n, reach, near, high, kinds], row) => {
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        const a = PI + side * (lerp(1.7 / out, reach, (Math.floor(i / 2) + 0.4) / (n / 2)) + (rnd() - 0.5) * 0.1);
        const d = out + (rnd() - 0.5) * 1.1;
        const type = kinds[i % kinds.length];
        const m = s.mob(type, { x: Math.sin(a) * d, z: Math.cos(a) * d, color: TINT[type] });
        const l = near + (rnd() - 0.5) * 0.7;
        Object.assign(m, { row, still: m.phase, home: [m.x, m.z] });
        m.leap = [Math.sin(a) * l - side * 0.9, Math.cos(a) * l, high + rnd() * 0.8, 0.5 + rnd() * 0.3, (rnd() - 0.5) * 0.5]; // x, z, y, pitch, roll
        m.wakes = 0.9 + rnd() * 1.4; // the beat its eyes open on
        s.horde.push(m);
      }
    });
    s.horde[3].wakes = 0.55; // the first pair of all
    s.stains = {};
    for (const t in s.mobs.meshes) {
      chill(s.mobs.meshes[t].geometry, true);
      s.stains[t] = many(s, s.mobs.meshes[t].geometry, glow({ key: 'jinwoostain', vertexColors: false, color: 0x030308, power: 1, side: THREE.DoubleSide }), 30);
    }
    s.king = s.boss('cinder', { scale: 1.35 });
    s.king.rig.group.traverse((o) => o.isMesh && o.geometry.attributes.color && !o.userData.ink && chill(o.geometry));
    s.king.rig.core.material.color.set(0x4ac0ff);
    s.twin = twin(s);

    // his own: ranks of them behind him, wider as they go back. x, z, when each gets up (beats), size
    s.army = [];
    for (let row = 0; row < 7; row++) {
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * (1.5 + row * 0.42) + (row % 2 ? 0.8 : 0) + (rnd() - 0.5) * 0.5;
        const z = 0.9 + row * 1.75 + (rnd() - 0.5) * 0.5;
        if (Math.abs(x) > 0.9 + row * 0.1) s.army.push([x, z, row * 0.12 + Math.abs(x) * 0.03 + rnd() * 0.1, 1 + rnd() * 0.12]);
      }
    }
  },

  always(s) {
    for (const c of s.crowds) c.count = 0;
  },

  shots: [
    // ---------------------------------------------------------------- 0: eyes open in the dark, his in the middle; they all turn to him
    {
      beats: 4,
      start(s) {
        s.light(DARK);
        s.only(s.hero, s.eyes);
        ringed(s, 1.2);
        s.hero.shade(0x000000);
        s.hero.pm.fx = null; // no sparks off him in the dark
        s.hero.auto = false; // he never runs: he is where he is, and then he is somewhere else
        s.hero.place(0, 0, 0).pose(STAND, 1, 40).settle();
      },
      play(s, t) {
        const b = t / B;
        const look = span(b, 3.1, 3.25); // from us to him
        for (const m of s.horde) {
          const open = ease.back(span(b, m.wakes, m.wakes + 0.2)) * (1 - arc(span(b, m.wakes + 1.2, m.wakes + 1.4)));
          gaze(s, m, { open, yaw: lerp(Math.atan2(-m.x, 9.8 - m.z), m.yaw, look * 0.7), big: 1.5 });
        }
        eyes(s, _p.set(0, 1.6, 0.3), turned(0, 0), 0.22, 0.2, ease.out(span(b, 2.7, 2.95)), s.his);
        s.cam.set(...NEAR);
      },
    },
    // ---------------------------------------------------------------- 1: the moon comes out; they close in, a step to a drum
    {
      beats: 4,
      start(s) {
        s.light(MOONLIT);
        s.only(s.hero, s.horde, s.eyes, s.moon);
        s.hero.shade(null);
        s.hero.pm.fx = s.fx;
        s.cam.shake(0.4);
      },
      cues: [1, 1.5, 2].map((b) => [b * B, (s) => {
        s.cam.shake(0.22);
        for (const m of s.horde) if (m.row < 2) s.fx.dust(m.x, 0, m.z, 2, 1.2, 0.6, 0.6, 0.4);
      }]),
      play(s, t) {
        const b = t / B;
        const step = [1, 1.5, 2].reduce((n, at) => n + ease.out3(span(b, at - 0.12, at + 0.08)), 0);
        ringed(s, 1.2 - step * 0.4);
        for (const m of s.horde) {
          m.phase = m.still + step * PI;
          gaze(s, m);
        }
        lens(s, NEAR, WIDE, ease.io(span(b, 0, 3.6)));
        s.cam.hand = 0.4;
        hang(s.moon, s, [0, 2.6, -9], 18);
        s.ink.text('OUTNUMBERED', 0, -39.5, Math.min(13.5, s.ink.w * 0.19), 0xffffff, {
          align: 'center', track: 0.6, line: 0x05040c, lineW: 0.8, to: 0xbfe0ff,
          each: (i) => {
            const at = 1 + (i > 2) * 0.5 + (i > 5) * 0.5; // OUT, NUM, BERED
            const q = span(b, at, at + 0.2);
            return q > 0 ? { scale: lerp(1.7, 1, ease.out3(q)) } : null;
          },
        });
      },
    },
    // ---------------------------------------------------------------- 2: he shuts his eyes; they jump; time stops, and he opens them, and is gone
    {
      beats: 4,
      start(s) {
        s.only(s.hero, s.horde, s.eyes, s.moon);
        lamp(s, 4, [3, 2.4, 2.4], [0, 1.5, 0]);
        ringed(s, 0);
        s.hero.place(0, 0, 0).pose(GUARD, 1, 40).settle();
      },
      cues: [
        [2 * B, (s) => s.sfx('roar', 0.5, 1.4).cam.shake(0.3)],
        [3.55 * B, (s) => {
          s.hero.visible = false;
          s.sfx('dash', 0.8, 1.1);
          s.fx.burst(0, 1.3, 0, s.hero.pm.glint, 18, 2.4, 0.5, -1, 0.4, 0.3);
        }],
      ],
      play(s, t) {
        const b = t / B;
        pounce(s, ease.out(span(b, 2, 3)));
        for (const m of s.horde) gaze(s, m);
        s.blink(key(b, [[0.5, 1], [0.75, 0], [3, 0], [3.12, 1, 'out3']]));
        if (b > 3.55) thread(s, [[0, 1.3, 0], [2.6, 1.15, 2.2]], 0.05 * (1 - 0.6 * span(b, 3.6, 4)));
        s.cam.set([0.3 + 0.3 * ease.io(span(b, 3, 4)), 1.42, 2 - b * 0.05], [0, 1.56, 0], 38); // drifting round them, while they hang there
        hang(s.moon, s, [0, 1.62, 0], 34);
      },
    },
    // ---------------------------------------------------------------- 3, 4, 5: between two beats of his heart: past one, over one, and up behind one
    {
      beats: 1,
      start(s) {
        alone(s, 'skitter', { x: -0.8, y: 1.1, z: 0, yaw: 0.9, pitch: -0.35, roll: 0.3 }, 1);
        s.lamp.power = 0;
        s.hero.place(-6, 1.2, PI / 2).look(-1.05, 0.25).pose(LUNGE, 1, 40).settle();
      },
      play(s, t) {
        s.prey.phase = s.prey.still;
        s.hero.pos.set(lerp(-6, 1.35, ease.out5(span(t, 0, 0.3))), 0, 1);
        thread(s, [[-9, 1.35, 1], [s.hero.pos.x - 0.2, 1.35, 1]], 0.05);
        s.cam.set([1.2 * t - 0.25, 0.7, 6 - t * 0.8], [0, 1.4, 0], 36);
        hang(s.moon, s, [0.1, 1.5, 0], 42);
      },
    },
    {
      beats: 1,
      start(s) {
        alone(s, 'brute', { x: 0, y: 0.35, z: -1.2, yaw: 0.12, pitch: 0.42, roll: 0.08 }, 1.19);
        s.hero.state = 'AIR';
        s.hero.look().place(0, 1, 0, 3).pose(LEAP, 1, 40).settle();
      },
      play(s, t) {
        const k = ease.out5(span(t, 0, 0.34));
        s.prey.phase = s.prey.still;
        gaze(s, s.prey, { big: 1.3 });
        s.hero.pos.set(lerp(-1.6, 0.3, k), lerp(0.2, 2.5, k), 0.9);
        thread(s, [[-5, -1.6, 0.6], [-0.95, 0.7, 0.6], [-0.5, 2, 0.6], [s.hero.pos.x - 0.2, s.hero.pos.y + 0.7, 0.7]], 0.05);
        s.cam.set([0.6 - 1.2 * t, 0.4, 7.4 - t * 0.8], [0.1, 2.45, 0], 46);
        hang(s.moon, s, [0.1, 2.9, 0], 44);
      },
    },
    {
      beats: 1,
      start(s) {
        alone(s, 'shade', { x: -0.42, y: 0.1, z: 0, yaw: 0.15, pitch: 0.05, roll: -0.06 }, 1.06);
        s.hero.state = '';
        lamp(s, 2.6, [3, 2.4, 2], [0.4, 1.5, -0.4]);
        s.hero.place(0.45, -0.5, -0.1).look(-0.3, 0.05, 0.12).pose({ ...STAND, head: 0.12, roll: 0.14 }, 1, 40).settle();
      },
      play(s, t) {
        const k = ease.out5(span(t, 0.05, 0.25));
        s.prey.phase = 0;
        gaze(s, s.prey);
        s.hero.pos.set(lerp(-0.2, 0.34, k), lerp(-0.5, 0, k), -0.5);
        thread(s, [[-3, 1.18, 0.5], [3, 1.3, 0.5]], 0.02, ease.out(span(t, 0.14, 0.26)));
        s.cam.set([0.02 + 0.3 * t, 1.5, 1.95 - t * 0.25], [0.04, 1.52, 0], 40);
        hang(s.moon, s, [0.3, 1.6, 0], 40);
      },
    },
    // ---------------------------------------------------------------- 6: all of it, in one line; blade on blade, and they burst; what is left of them; what comes for him
    {
      beats: 8,
      start(s) {
        s.only(s.horde, s.eyes, s.moon, Object.values(s.stains));
        lamp(s, 1.6, [4, 3, 9], [0, 1.2, 3.6]);
        s.hero.look().place(0, 3.6, 0).pose(LANDED, 1, 40).settle();
        s.fell = false;
        // the way his line runs: across each row, and back across the one in front. It is laid over them as the
        // lens sees them, but on a plane just behind him, so that nothing hides it
        ringed(s, 0);
        pounce(s, 1);
        const eye = LOW[0];
        const across = (a, b) => b.row - a.row || (a.home[0] - b.home[0]) * (a.row % 2 ? 1 : -1);
        s.route = s.horde.slice().sort(across).map((m) => [m.x, m.y + m.h * 0.5, m.z].map((v, i) => lerp(eye[i], v, (eye[2] - 3.2) / (eye[2] - m.z))));
      },
      cues: [
        [0.9 * B, (s) => {
          s.hero.visible = true;
          s.sfx('land', 0.6).cam.shake(0.2);
          s.fx.dust(0, 0, 3.6, 10, 3, 0.6, 0.8, 0.5);
        }],
        [3 * B, (s) => {
          s.fell = true;
          for (const m of s.horde) {
            m.visible = false;
            s.fx.burst(m.x, m.y + m.h / 2, m.z, m.row % 2 ? 0xb48aff : 0x9fdcff, 14, 7, 0.6, 9, 2, 0.34);
          }
          s.impact(HELD);
          s.sfx('edge', 1, 0.7).cam.shake(0.6);
        }],
        [6 * B - HELD, (s) => {
          s.sfx('slam', 0.65, 0.6).sfx('roar', 0.6, 0.6).cam.shake(0.9);
          s.fx.dust(0, 0.2, -12, 40, 12, 3, 3, 1.1);
          s.fx.ring(0, 0.1, -13, 2, 17, 0.5, 0x9fdcff, 'zthick');
        }],
      ],
      play(s, t) {
        const b = (t + (s.fell ? HELD : 0)) / B; // the blow held the picture still, but not the music
        const click = ease.in(span(b, 2.75, 3)) - ease.io(span(b, 3.4, 4.2)); // his blades come together, and part
        s.hero.pose(between(between(LANDED, STAND, ease.io(span(b, 1.4, 2.6))), { ...STAND, ...GUARD }, click), 1, 40);
        s.hero.look(0.85 * ease.io(span(b, 6.7, 7.3))); // over his shoulder
        if (!s.fell) {
          pounce(s, 1);
          for (const m of s.horde) gaze(s, m);
          const tip = s.hero.point('foreR', [0, -0.29, 0.9]).toArray();
          const end = thread(s, [[-9, 5, 3.2], ...s.route, tip], 0.026, ease.io(span(b, 0, 0.95)));
          if (b < 0.95) s.batch.add('glint', ...end, 1.2, 1.2, 1.2, 0, 0, b * 9, s.wire);
        } else {
          pounce(s, 1 - ease.out3(span(b, 3.6, 4.5))); // their shadows slide home
          for (const m of s.horde) stain(s, m);
        }
        const land = span(b, 5.75, 6);
        Object.assign(s.king, { visible: land > 0, x: 0, z: -13, y: 16 * (1 - land * land), yaw: 0, armL: -2.5, armR: -2.5 });
        const up = ease.io(span(b, 3.4, 4.6));
        const back = ease.out3(span(b, 6, 6.6));
        if (back) lens(s, WIDE, BACK, back);
        else lens(s, LOW, WIDE, up);
        hang(s.moon, s, [0, lerp(lerp(3.2, 2.6, up), 4.6, back), -9], lerp(lerp(34, 18, up), 34, back));
      },
    },
    // ---------------------------------------------------------------- 7: what the king sees: its shadow falls over him, and they all open their eyes, the king's own shadow last
    {
      beats: 4,
      start(s) {
        s.only(s.hero, s.eyes, s.twin, s.twin.floor, Object.values(s.stains));
        s.sunFrom(16, PI);
        lamp(s, 0, [1.5, 5, -4], [0, 1.4, 3]);
        s.hero.scale = 1.25; // so small in that shadow that he is made a little larger than life
        s.hero.look(0.85).place(0, 3, 0).pose(STAND, 1, 40).settle();
        Object.assign(s.twin, { x: 0, y: 0, yaw: 0, scale: 1.35, armL: -2.5, armR: -2.5 });
        s.twin.light(0, [0.09, 0.115, 0.17]); // as pale as any shadow until it wakes, so that he can be seen in it
      },
      cues: [[2 * B, (s) => {
        s.twin.light(0.75);
        s.sfx('shrine', 0.9, 0.6).cam.shake(0.4);
      }]],
      play(s, t) {
        const b = t / B;
        s.twin.z = lerp(-38, -13.2, ease.io(span(b, 0.3, 1.2)));
        s.twin.flat(true);
        s.twin.core = 2.3 + 0.6 * (1 - ease.out(span(b, 2, 2.6)));
        s.lamp.power = 0.6 * span(b, 1, 1.6);
        const turn = ease.io(span(b, 1, 1.9)); // to face it, looking up
        s.hero.yaw = PI * turn;
        s.hero.look(0.85 * (1 - turn), -0.85 * turn);
        for (const m of s.horde) {
          Object.assign(m, { x: m.home[0] * 1.1, y: 0, z: 2 - m.home[1] * 0.9, yaw: 0, pitch: 0, roll: 0 });
          if (Math.abs(m.x) < 4.6) continue; // under the king's
          stain(s, m);
          const at = 0.5 + m.wakes * 0.6;
          gaze(s, m, { rgb: VIOLET, flat: true, big: 1.35, open: ease.back(span(b, at, at + 0.2)) });
        }
        s.cam.set([0, 5.5, -6], [0, 0.5, 4.5], lerp(41, 37, ease.io(span(b, 1, 4))));
      },
    },
    // ---------------------------------------------------------------- 8: they get up behind him, and level their blades
    {
      beats: 3,
      start(s) {
        s.light(UPRISING);
        s.only(s.hero, s.hismoon, s.mist, s.twin, s.twin.floor);
        lamp(s, 2.2, [-2.4, 2.2, -4.5], [0, 1.6, 0]);
        s.hero.scale = 1;
        s.hero.look().place(0, 0, PI).pose(POWER, 1, 40).settle();
        s.twin.flat(false);
        Object.assign(s.twin, { x: 0, z: 15.5, y: -16, yaw: PI, scale: 1.8, armL: -2.5, armR: -2.5, core: 1.7 });
        s.twin.settle();
        s.sfx('roar', 0.9, 1.5).cam.shake(0.6);
        for (const [x, z] of s.army) s.fx.burst(x, 0.1, z, 0x9a5cff, 3, 2.4, 1.1, -3, 2.5, 0.2);
      },
      cues: [[2 * B, (s) => s.sfx('swing', 0.8, 0.8).cam.shake(0.3)]],
      play(s, t) {
        const b = t / B;
        const blade = 1 - 0.55 * ease.back(span(b, 1.7, 2.05));
        for (const [x, z, late, size] of s.army) drawShade(s.batch, x, 0, z, 0, ease.back(span(b, late, late + 0.8)), 0, blade, 0, size);
        s.twin.y = lerp(-16, -2, ease.out3(span(b, 0, 1.1)));
        const k = ease.out3(span(b, 0, 3));
        s.cam.set([0, lerp(0.4, 0.6, k), lerp(-3.5, -4.6, k)], [0, lerp(1.7, 2.15, k), 0], 46);
        hang(s.hismoon, s, [0, 7.6, 15.5], 42);
        hang(s.mist, s, [0, 1.4, 0], 26, 8);
      },
    },
    // ---------------------------------------------------------------- 9: the first picture again, the other way about; and one more cut
    {
      beats: 2,
      start(s) {
        s.light(DARK);
        s.only(s.eyes);
        s.lamp.power = 0;
        ringed(s, 1.2);
      },
      cues: [[1.7 * B, (s) => s.sfx('edge', 1, 0.8)]],
      play(s, t) {
        const b = t / B;
        for (const m of s.horde) gaze(s, m, { rgb: VIOLET, yaw: lerp(Math.atan2(-m.x, 9.8 - m.z), m.yaw, 0.5), big: 1.5 });
        const look = key(b, [[0.3, 0], [0.36, -0.4], [0.75, -0.4], [0.81, 0.4], [1.2, 0.4], [1.26, 0]]);
        eyes(s, _p.set(look * 0.6, 1.7, 0.3), turned(0, look), 0.5, -0.34, 1.25 * (1 - span(b, 1.5, 1.6)), ICE);
        s.cam.set(...NEAR);
        const [x0, y0, x1, y1] = lastCut(s.ink);
        const cut = span(b, 1.7, 1.8);
        if (cut) s.ink.stroke(x0, y0, lerp(x0, x1, cut), lerp(y0, y1, cut), 1.4, s.hero.pm.glint);
      },
    },
  ],

  // D minor, with a cold E flat in it. The tune is four notes, D F Eb C#, and is left hanging on the last
  // until the card: once on a music box, once in blows, once in brass, and then home to D.
  score(m) {
    const [dark, moon, breath, strike, line, wake, rise, last, card] = [0, 1, 2, 3, 6, 7, 8, 9, 'splash'].map((i) => m.shot(i));
    const heart = (at, vol) => m.hit('thump', at, vol).hit('thump', at + 0.3, vol * 0.7, 0.85);
    /** `n` ticks from one beat to another, quicker and higher as they go: a tick for a pair of eyes. */
    const ticks = (from, to, n) => {
      for (let i = 0; i < n; i++) m.hit('tick', lerp(from, to, 1 - (1 - i / (n - 1)) ** 1.8), 0.5 + (i / n) * 0.6, 0.8 + (i / n) * 0.9);
    };

    // eyes, more and more of them; and then two beats of one heart
    m.air(dark, 4, 220, 0.9).swell(dark + 3, 1, 0.8);
    m.note('sub', dark + 0.2, 'D1', 3.6, 0.6);
    m.note('musicbox', dark + 0.55, 'D6', 1, 0.7);
    m.note('strings', dark + 1.2, 'A5+Bb5', 1.4, 0.3);
    ticks(dark + 0.95, dark + 2.35, 14);
    heart(dark + 2.7, 1.1);
    m.note('bell', dark + 2.7, 'D4', 1, 0.5);
    m.hit('whoosh', dark + 3, 0.5, 1.7);

    // the moon, and three steps
    m.hit('boom', moon).hit('crash', moon, 0.6);
    m.note('braam', moon, 'D1', 1.4, 0.9);
    m.note('strings', moon, 'D3+A3', 4, 0.5);
    ['D3+A3+D4', 'D3+Bb3+D4', 'D3+G#3+C#4'].forEach((chord, i) => {
      const at = moon + 1 + i / 2;
      m.hit('taiko', at, 0.9 + i * 0.1).hit('stomp', at, 0.8).note('stab', at, chord, i < 2 ? 0.4 : 1, 0.9);
    });
    m.drums(moon + 2, { tick: 'x.xxx.xxx.xxxxxx', kick: '..x...x...x.x.x.' }, { step: 0.125, vol: 0.7 });
    m.seq('bass', moon + 2, 'D2 D2 D2 Eb2 D2 D2 F2 E2', { step: 0.25, vol: 0.7, gate: 0.6 });
    m.riser(moon + 2, 2, 0.6);

    // he shuts his eyes: the tune, small; they jump, and the music stops with them
    m.seq('musicbox', breath, 'D5 F5 Eb5 C#5', { step: 0.5, vol: 0.9 });
    heart(breath, 0.8);
    heart(breath + 1, 0.9);
    m.riser(breath + 1.5, 1.5, 0.9).swell(breath + 2, 1, 0.9);
    m.hit('stomp', breath + 2, 0.8).note('strings', breath + 2, 'D4+Eb4+A4', 0.95, 0.8);
    m.hit('thump', breath + 3, 1.2, 0.8).note('bell', breath + 3, 'D6', 1, 0.4);
    m.hit('whoosh', breath + 3.4, 0.9, 1.3).hit('slash', breath + 3.55, 0.7, 1.2);

    // three cuts, a note of the tune to each; the rest of them in one run; and the fourth note, alone
    ['D', 'F', 'Eb'].forEach((n, i) => {
      const at = strike + i;
      m.hit('slash', at, 1, 1 + i * 0.12).hit('kick', at).hit('snap', at, 0.5);
      m.note('stab', at, `${n}4+${n}5`, 0.5).note('bell', at, `${n}5`, 1, 0.5).note('pick', at, `${n}2`, 0.8, 0.9);
    });
    m.seq('pluck', line, 'D4 F4 A4 Bb4 C#5 D5 F5 A5 Bb5 C#6 D6 F6', { step: 0.076, vol: 0.6 });
    m.hit('whoosh', line, 0.8, 1.5).hit('thump', line + 0.95, 0.9);
    m.note('bell', line + 1, 'C#5', 2, 0.7).air(line + 1, 2, 400, 0.6);
    for (const b of [1.5, 2, 2.5]) m.hit('tick', line + b, 0.5);

    // blade on blade, and they burst; wind; what is left of them lies down; and the king
    m.hit('anvil', line + 3, 0.8, 1.6).hit('impact', line + 3).hit('boom', line + 3, 0.9).hit('crash', line + 3, 0.8);
    m.note('braam', line + 3, 'D1', 1.2, 0.8).note('timpani', line + 3, 'D2', 1, 0.8);
    m.air(line + 3.4, 2.8, 320, 1.2).note('choir', line + 3.8, 'D3+A3', 1.9, 0.35);
    m.hit('whoosh', line + 5.6, 0.9, 0.5);
    m.hit('stomp', line + 6, 1.2, 0.7).hit('boom', line + 6).hit('taiko', line + 6, 1, 0.8);
    m.note('braam', line + 6, 'Eb1', 1.7).note('brass', line + 6, 'Eb3+Bb3', 1.2, 0.7);

    // its shadow falls on him; eyes, as at the start; and then the shadow's own
    m.note('sub', wake, 'D1', 2, 0.8).hit('whoosh', wake + 0.3, 1, 0.45);
    ticks(wake + 1, wake + 1.9, 10);
    m.note('strings', wake + 0.8, 'A5+Bb5', 1.1, 0.35);
    m.hit('boom', wake + 2, 0.8, 1.2).note('bell', wake + 2, 'D3+D4', 2, 0.7);
    heart(wake + 2, 1.1);
    heart(wake + 3, 1.2);
    m.seq('choir', wake + 2, 'D3+A3 - Eb3+Bb3 E3+B3 F3+C4 F#3+C#4 G3+D4 .', { step: 0.25, vol: 0.6 });
    m.riser(wake + 2, 1.75);

    // they stand up: the tune in brass, and a dead stop
    m.hit('impact', rise).hit('boom', rise).hit('crash', rise, 0.9);
    m.note('braam', rise, 'D1', 2.6);
    m.seq('brass', rise, 'D4+D5 - F4+F5 Eb4+Eb5 C#4+C#5 -', { step: 0.5, vol: 0.9 });
    m.seq('choir', rise, 'D3+A3+F4 Bb2+F3+D4 A2+E3+C#4', { step: 1, vol: 0.7 });
    m.seq('bass', rise, 'D2 D2 D2 D2 Bb1 Bb1 Bb1 Bb1 A1 A1 A1 A1', { step: 0.25, vol: 0.8, gate: 0.7 });
    m.drums(rise, { kick: 'x..xx.x.x.xx', taiko: 'X.xxX.xxXxxx' });

    // nothing; two looks, a gulp, a blade
    m.hit('tick', last + 0.3, 0.9).hit('tick', last + 0.75, 0.9, 1.2);
    m.hit('thump', last + 1.5, 0.8, 1.3).hit('pop', last + 1.52, 0.4, 0.5);
    m.hit('slash', last + 1.7, 1.1);

    // the card: the tune comes home; one more heartbeat, and the note the film opened on
    m.hit('impact', card).hit('boom', card).hit('crash', card, 0.9);
    m.note('braam', card, 'D1', 2);
    for (const [id, vol] of [['brass', 0.8], ['strings', 0.7]]) m.seq(id, card, 'D5 - - F5 Eb5 - C#5 - | D5 - F5 - Bb5 - A5 C#5 | D5 - -', { step: 0.5, vol });
    m.seq('choir', card, 'D3+A3+F4 - Eb3+Bb3+G4 A2+E3+C#4 | D3+A3+F4 - G2+D3+Bb3 A2+E3+C#4 | D3+A3+F4 -', { step: 1, vol: 0.55 });
    m.seq('bass', card, 'D2 D2 D2 D2 Eb2 Eb2 A1 A1 | D2 D2 D2 D2 G1 G1 A1 A1 | D1 - -', { step: 0.5, vol: 0.8, gate: 0.6 });
    m.drums(card, { kick: 'x...x...x...x.x.', taiko: '..x...x...x..xxx', tick: 'xoxoxoxoxoxoxoxo' }, { times: 2, vol: 0.8 });
    m.hit('boom', card + 8).hit('crash', card + 8, 0.7).hit('taiko', card + 8);
    heart(card + 9, 0.8);
    m.note('musicbox', card + 9.3, 'D6', 1, 0.6);
  },

  // the card: the king's shadow gets up behind him, and there are eyes in all the dark there is
  splash: {
    len: 4.4,
    side: 1,
    yaw: -0.4,
    look3: [0.12, 0.16],
    pose: POSTER,
    cam: { fov: 32, dist: 4.5, aim: 1.25, up: 0.4 },
    look: { hemi: { intensity: 2 }, sun: { intensity: 4.6 } },
    colors: { bg: 0x05030b, bg2: 0x120a2a, slab: 0x7440f0, slab2: 0x3414a0, name: 0xffffff, name2: 0xc4a4ff, edge: 0x040308, band: 0x040308, tag: 0xffffff },
    start(s, hero) {
      hero.pos.x = 0.12; // a little aside, so that the giant's face is over his and not behind it
      s.twin.visible = s.twin.floor.visible = true;
      s.twin.flat(false);
      Object.assign(s.twin, { x: 0, y: 398, z: -7, yaw: 0, scale: 1.1, armL: -2.2, armR: -2.2, core: 1 });
      s.twin.settle();
      s.twin.light(0.42, [0.1, 0.022, 0.2]);
      lamp(s, 7, [2.6, 403, -2.4], [0, 401, 0]); // from behind, along his edge
    },
    play(s, t, dt, hero) {
      s.flashes.length = 0; // no white flash, as a card opens on: the dark stays dark until it comes apart (front)
      hero.pose({ ...POSTER, tail: 1.2 + Math.sin(t * 3) * 0.2 });
      s.twin.y = 398 - 2.5 * (1 - ease.out3(span(t, 0.1, 0.9))) + Math.sin(t * 1.8) * 0.06;
    },
    front(L, t, s) {
      // the dark the last shot ended in comes apart where he cut it: a crack, with his eyes in it, and then all the way
      const k = 0.055 * ease.out(span(t, 0.03, 0.1)) + 0.945 * ease.in(span(t, 0.2, 0.38));
      if (k >= 1) return;
      for (const d of [1, -1]) {
        const [x0, y0, x1, y1] = lastCut(L).map((v, i) => v + d * k * (i % 2 ? 110 : -40));
        L.poly([x0, y0, x1, y1, x1, y1 + d * 200, x0, y0 + d * 200], 0x000000, { fan: true });
        L.stroke(x0, y0, x1, y1, 1.4, s.hero.pm.glint);
      }
    },
    pattern(L, t, x, y) {
      L.circle(x - 1, y + 22, 34, 0xa8d8ff, { to: 0xffffff }); // the moon
      if (!x) return; // a narrow window: he stands in the middle, and there is no dark beside him
      const pair = (px, py, r, open, color, slant = 1) => {
        if (open > 0.02) for (const k of [1, -1]) L.poly([1.35 - 0.85 * slant, -0.3, 1.35, -0.4, 1.35 + 0.85 * slant, 0.6, 1.35 - 0.35 * slant, 0.3].map((v, i) => (i % 2 ? py + v * r * open : px + k * v * r)), color);
      };
      const rnd = mulberry32(11);
      for (let i = 0; i < 46; i++) {
        // over and under the words, and shut for a moment now and then
        const [px, py, r, at] = [(rnd() * 2.1 - 1) * L.w, rnd() * 96 - 48, 1.4 + rnd() * 1.8, 0.1 + rnd() * 0.8];
        if (px < 4 && (py < -24 || py > 26)) pair(px, py, r, ease.back(span(t, at, at + 0.1)) * (1 - arc(span((t + at * 5) % 2.6, 0, 0.16))), 0x9a6cff);
      }
      // and one pair that is not his, until the music's last blow
      pair(-32 + key(t, [[1.7, 0], [1.78, -2], [2.1, -2], [2.18, 2], [2.6, 2], [2.68, 0]]), -39, 3.6, 1.2 * span(t, 1.3, 1.4) * (1 - span(t, 8 * B - 0.06, 8 * B)), 0xbfeaff, -1);
    },
  },
};
