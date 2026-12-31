// Jinwoo's short: a sum. "1 VS 100", says the first frame, and the hundred are already in the air. He goes
// through ninety-nine of them, with a counter running down, and leaves one: the smallest. Then the
// ninety-nine get up again, on his side, and the sum reads "100 VS 1". The one has brought a white flag.
//
// It goes round: the last sum turned about is the first. The little pink one is there in the first shot too, on the right.

import * as THREE from 'three';
import { glow } from '../../gfx.js';
import { P, GEO } from '../../geo.js';
import { drawShade } from '../../fx.js';
import { DARK, GUARD, LANDED, LEAP, LUNGE, MOONLIT, POWER, STAND, TINT, UPRISING, VIOLET, between, chill, draw, eyes, gaze, lamp, lids, many, thread, twin } from '../films/jinwoo.js';
import { arc, clamp, ease, key, lerp, mulberry32, span, PI } from '../kit.js';
import { mood } from '../looks.js';
import { roster } from '../roster.js';
import { shout } from '../type.js';

const BPM = 150;
const B = 60 / BPM; // one beat (s)
const HELD = 0.1; // how long everything stands still when they burst (s)
const COLD = 0x9fe8ff; // their colour in the lettering, and his
const HIS = 0xb06aff;
const EDGE = 0x07060f;

const NIGHT = mood(MOONLIT, { hemi: { sky: 0x7a96f0, ground: 0x4a4a98, intensity: 1.9 }, fog: { color: 0x2a4aa8, sun: 0x7a9ae0, density: 0.014 }, grade: { saturation: 1.12, vignette: 0.1 }, bloom: { strength: 0.42, threshold: 1.1 } });
const RISEN = mood(UPRISING, { hemi: { sky: 0x8a68e8, ground: 0x3a1c70, intensity: 1.3 }, fog: { color: 0x7a3ad8, sun: 0xa46af0, density: 0.034, max: 0.8 }, grade: { saturation: 1.12, vignette: 0.1 }, bloom: { strength: 0.42, threshold: 1.1 } });

// where the lens stands, what it looks at and how wide it sees: him at the bottom, and all of them coming down on him
const LOW = [[0, 0.9, 6.4], [0, 3.2, 0], 36];

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const facing = (pitch, yaw, roll = 0) => _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));

/** The point `d` metres off that a lens (as LOW) has at (x, y) of the screen, in the lettering's units. */
function through([eye, at, fov], x, y, d) {
  const e = new THREE.Vector3(...eye);
  const f = new THREE.Vector3(...at).sub(e).normalize();
  const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
  const u = new THREE.Vector3().crossVectors(r, f);
  const k = (1.7 * Math.tan((fov * PI) / 360) * d) / 50; // (director.js: a tall film's lens takes in 1.7 times what it says)
  return e.addScaledVector(f, d).addScaledVector(r, x * k).addScaledVector(u, y * k);
}

/** All of the ninety-nine where they hang, `off` of the way further out from him (0: as time stops). */
function hold(s, off) {
  for (const m of s.horde) {
    const [x, y, z] = m.spot;
    m.x = x * (1 + off);
    m.y = Math.max(0, 1.4 + (y - 1.4) * (1 + off * 0.8));
    m.z = z * (1 + off) - off * 2.5;
    [m.yaw, m.pitch, m.roll] = m.turn;
    m.phase = m.still;
  }
}

/** A few of them alone with him, for one cut: [type, x, y, z, yaw, pitch, roll] each. */
function few(s, list) {
  s.prey = list.map(([type, x, y, z, yaw = 0, pitch = 0, roll = 0], i) => {
    const m = s.horde.filter((h) => h.type === type)[i];
    return Object.assign(m, { x, y, z, yaw, pitch, roll, phase: m.still });
  });
  s.only(s.hero, s.prey, s.eyes);
}

/** The sum: one side's number, VS, and the other's. `first` and `last` are their colours; `since`: how long ago each was struck. */
function sum(L, a, b, first, last, since) {
  const y = 31.5;
  const w = b.length > a.length ? [-19.6, -10, 9.8] : [-9.8, 10, 19.6];
  shout(L, a, w[0], y, 12.4, 0xffffff, first, since[0], 0.03);
  shout(L, 'VS', w[1], y - 0.6, 6, 0xffffff, 0xd8d8f0, since[1], 0.03);
  shout(L, b, w[2], y, 12.4, 0xffffff, last, since[2], 0.03);
}

/** How many of them are left, `since` seconds after the number last jumped. */
function left(L, n, since) {
  const k = 1 - n / 100;
  shout(L, String(n), 0, 32.5, 13, 0xffffff, k < 0.5 ? COLD : HIS, since * 1.4, 0.03);
  L.at(0, 21.4, { rot: 0.03, skew: 0.1 }, () => L.text('LEFT', 0, 0, 3.6, 0xffffff, { align: 'center', track: 1.4, line: EDGE, lineW: 0.45 }));
}

/** The sky behind everything, and the moon in it: `r` across, its middle at (x, y) of the screen. `his`: turned his colour. */
function heaven(s, x, y, r, his = false) {
  s.back.fill(his ? 0x1c0850 : 0x0c1660, { to: his ? 0x8a3ee0 : 0x4a78e0 });
  const [glare, top, low] = his ? [0xa050ff, 0xe2a8ff, 0xa24af0] : [0x7fb0ff, 0xd6e8ff, 0x9cc0f8];
  for (let i = 22; i > 0; i--) s.back.circle(x, y, r * (1 + 0.0021 * i * i), glare, { alpha: 0.036 });
  s.back.circle(x, y, r, top, { to: low });
}

export default {
  id: 'jinwoo',
  name: 'JINWOO',
  line: 'EVENS THE ODDS!', // (the grid at the end does not say it: it is for the title of the video)
  tall: true,
  bpm: BPM,
  set: { floor: { color: 0xaebfe6, r: 140 }, look: NIGHT },

  build(s) {
    s.crowds = [];
    s.sky(false);
    const eye = new THREE.ShapeGeometry(new THREE.Shape([[-1, -0.32], [0.1, -0.42], [1, 0.52], [-0.1, 0.24]].map((p) => new THREE.Vector2(...p))));
    s.eyes = many(s, eye, glow({ key: 'jinwooeyes', vertexColors: false, power: 2, fog: false, side: THREE.DoubleSide }), 300);
    const c = new THREE.Color(s.hero.pm.glint);
    s.his = [c.r * 2.4, c.g * 2.4, c.b * 2.4];
    s.wire = { r: c.r * 3.6, g: c.g * 3.6, b: c.b * 3.6 };
    draw(s.hero);
    s.blink = lids(s.hero);
    s.blink(1);
    s.lamp = s.spot({ angle: 0.5, color: 0xdfe6ff, power: 0, beam: 0 });

    // the ninety-nine, strewn over the picture as evenly as can be, but for a gap round him with the moon
    // in it. The nearer the edge of the picture, the nearer the lens: they come down on him like a wave
    const rnd = mulberry32(12);
    const kinds = ['shade', 'lancer', 'shade', 'skitter', 'brute', 'shade', 'lancer', 'shade'];
    const gap = (x, y) => Math.hypot(x / 12.5, (y + 17) / 19);
    const spots = [];
    while (spots.length < 99) {
      let best = null;
      let far = -1;
      for (let i = 0; i < 24; i++) {
        const p = [(rnd() - 0.5) * 62, -34 + rnd() * 88];
        if (gap(...p) < 1) continue;
        const near = Math.min(99, ...spots.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
        if (near > far) [best, far] = [p, near];
      }
      if (best) spots.push(best);
    }
    s.horde = spots.map(([x, y], i) => {
      const d = lerp(15, 7.2, clamp((gap(x, y) - 1) / 2.4, 0, 1)) + rnd() * 1.6;
      const at = through(LOW, x, y, d);
      const type = kinds[i % kinds.length];
      const m = s.mob(type, { color: TINT[type].map((v) => v * 2.3) });
      m.still = m.phase;
      m.on = [x, y];
      m.spot = [at.x, Math.max(0, at.y - m.h * 0.5), at.z];
      m.turn = [Math.atan2(-at.x * 0.8, 5 - at.z), clamp(at.y * 0.07, 0, 0.6) + rnd() * 0.15, (rnd() - 0.5) * 0.5];
      return m;
    });
    for (const t in s.mobs.meshes) chill(s.mobs.meshes[t].geometry, true);
    s.one = s.mob('grub');

    // its flag
    s.flag = s.prop([P(GEO.box, 0x8a5a34, 0, 0.55, 0, 0.05, 1.1, 0.05), P(GEO.ico, 0xffd04a, 0, 1.12, 0, 0.06, 0.06, 0.06)]);
    s.cloth = [0, 1, 2, 3].map(() => s.prop([P(GEO.box, 0xb4b8c8, 0.075, 0, 0, 0.156, 0.42, 0.02)], { ink: false }));

    s.twin = twin(s);
    // his own, ninety-nine of them: ranks going back and up. x, y, z, when each gets up (beats)
    s.army = [];
    for (let row = 0; s.army.length < 99; row++) {
      for (let i = 0; i < 9 && s.army.length < 99; i++) {
        const x = (i - 4) * (0.95 + row * 0.17) + (row % 2 ? 0.45 : 0) + (rnd() - 0.5) * 0.25;
        if (row < 2 && Math.abs(x) < 0.8) continue;
        s.army.push([x, row * 0.8, 1.2 + row * 1.1, row * 0.1 + rnd() * 0.12]);
      }
    }
    const k = s.batch.kinds.shade.mesh;
    s.ranks = many(s, k.geometry.clone(), k.material, 60); // those at the back, whose swords cannot be seen
  },

  always(s) {
    for (const c of s.crowds) c.count = 0;
  },

  shots: [
    // ---------------------------------------------------------------- 0: the sum, and all of them in the air
    {
      beats: 3,
      start(s) {
        s.light(NIGHT);
        s.only(s.hero, s.horde, s.eyes, s.one);
        lamp(s, 5, [2.4, 2.6, 5], [0, 1.4, 0]);
        s.hero.shade(null);
        s.hero.auto = false; // he never runs: he is where he is, and then he is somewhere else
        s.hero.state = 'RUN';
        s.hero.scale = 1;
        s.hero.visible = true;
        s.hero.look(0, 0.05).place(0, 0, 0).pose(STAND, 1, 40).settle();
        s.blink(1);
        Object.assign(s.one, { x: 1, y: 0, z: 0.9, yaw: -0.25, pitch: 0, roll: 0, walk: 0, scale: 0.6, sx: 1, sy: 1, color: null });
        s.cam.shake(0.5);
      },
      cues: [
        [1 * B, (s) => s.cam.shake(0.3)],
        [2 * B, (s) => s.sfx('roar', 0.6, 1.3).cam.shake(0.45)],
      ],
      play(s, t) {
        const b = t / B;
        heaven(s, 0, -4, 24);
        hold(s, 0.42 * (1 - ease.out(span(b, 0, 3))));
        for (const m of s.horde) gaze(s, m, { big: 1.35 });
        s.one.y = 0.25 * Math.abs(Math.sin(b * PI));
        const g = ease.back(span(b, 1.9, 2.3)); // his blades come up
        s.hero.pose(between(STAND, { ...STAND, ...GUARD, sprL: 0.7, sprR: 0.7, armL: 0.35, armR: 0.35 }, g), 1, 30);
        const k = ease.io(span(b, 0, 3));
        s.cam.set([0, lerp(0.95, 0.75, k), lerp(6.1, 5.2, k)], [0, lerp(2.95, 2.65, k), 0], 36, Math.sin(b * 1.4) * 0.015);
        s.cam.hand = 0.6;
        s.speed = 0.35 * span(b, 1.8, 2.6);
        sum(s.ink, '1', '100', HIS, COLD, [t > B ? t - B : 9, 9, t > 2 * B ? t - 2 * B : 9]); // there from the first frame; each number jumps on a beat
      },
    },
    // ---------------------------------------------------------------- 1: time stops. He opens his eyes, and is gone
    {
      beats: 2,
      start(s) {
        s.only(s.hero, s.horde, s.eyes);
        lamp(s, 4.5, [2.2, 2.4, 2.6], [0, 1.55, 0]);
        s.hero.look(0, 0.02).place(0, 0, 0).pose(GUARD, 1, 40).settle();
        s.blink(0);
        hold(s, -0.34);
      },
      cues: [
        [0.8 * B, (s) => {
          s.sfx('edge', 0.8, 0.8);
          s.flash(HIS, 0.22, 0.32);
        }],
        [1.62 * B, (s) => {
          s.hero.visible = false;
          s.sfx('dash', 0.8, 1.1);
          s.fx.burst(0, 1.3, 0, s.hero.pm.glint, 22, 2.6, 0.5, -1, 0.4, 0.3);
        }],
      ],
      play(s, t) {
        const b = t / B;
        heaven(s, 0, 6, 26);
        for (const m of s.horde) gaze(s, m, { big: 1.2 });
        const open = ease.out3(span(b, 0.8, 0.95));
        s.blink(open);
        if (open > 0 && b < 1.62) {
          // the light runs out of his eyes
          for (const side of [1, -1]) {
            const p = s.hero.point('head', [side * 0.085, 0.2, 0.2]);
            const g = 0.5 * arc(span(b, 0.8, 1.6));
            s.batch.add('glint', p.x, p.y, p.z + 0.03, g * 0.7, g * 0.5, g, 0, 0, side * 0.2, s.wire);
          }
        }
        if (b > 1.62) thread(s, [[0, 1.35, 0], [0.9, 3.4, 0.6]], 0.05 * (1 - 0.6 * span(b, 1.7, 2)));
        s.cam.set([lerp(0.1, 0.32, span(b, 0, 2)), 1.44, lerp(2.15, 1.85, ease.io(span(b, 0, 2)))], [0, 1.66, 0], 36);
      },
    },
    // ---------------------------------------------------------------- 2: straight up, through five
    {
      beats: 1,
      start(s) {
        few(s, [['shade', 0.8, -0.3, 0, -0.2, 0.1, 0.25], ['lancer', -0.7, 1.2, 0, 0.5, 0.3, -0.3], ['shade', 0.85, 2.1, 0, -0.3, 0.2, 0.3], ['skitter', -0.8, 3.5, 0, 0.6, 0.4, -0.3], ['shade', 1.05, 3.9, 0, -0.3, 0.3, 0.25]]);
        s.lamp.power = 0;
        s.hero.visible = true;
        s.hero.state = 'AIR';
        s.hero.look().place(0, 0, 0.3).pose(LEAP, 1, 40).settle();
        s.sfx('edge', 0.8, 1);
      },
      play(s, t) {
        const k = ease.out5(span(t, 0, 0.3));
        heaven(s, 0, 4, 25);
        s.hero.pos.set(lerp(-1.4, -0.55, k), lerp(-2, 3.1, k) + t * 0.7, 0.9);
        const path = [[-1.9, -2, 0.7], [0.95, 0.7, 0.7], [-0.9, 1.9, 0.7], [1, 3, 0.7], [s.hero.pos.x, s.hero.pos.y + 0.7, 0.8]];
        thread(s, path, 0.07, ease.out3(span(t, 0, 0.2)));
        for (const m of s.prey) {
          m.flash = t > 0.05 && t < 0.1 ? 0.02 : 0;
          gaze(s, m, { big: 1.2 });
        }
        s.cam.set([0.4 - t, 1.6, 9 - t * 1.8], [0, 3.5, 0], 36, 0.05);
        left(s.ink, Math.round(lerp(100, 81, ease.out(span(t, 0, 0.3)))), t);
      },
    },
    // ---------------------------------------------------------------- 3: from above: down the street of them
    {
      beats: 1,
      start(s) {
        const kinds = ['shade', 'lancer', 'shade', 'brute', 'shade', 'lancer', 'shade', 'shade', 'brute', 'shade', 'lancer', 'shade'];
        few(s, kinds.map((k, i) => [k, (i % 2 ? 1 : -1) * (1.5 + (i % 3) * 0.45), 0.2 + (i % 4) * 0.3, -7 + i * 1.05, i % 2 ? -1.3 : 1.3, 0.3, 0]));
        s.sunFrom(66, 2.4);
        s.hero.state = 'RUN';
        s.hero.look().place(0, -8, 0).pose(LUNGE, 1, 40).settle();
        s.sfx('edge', 0.8, 1.19);
      },
      play(s, t) {
        const k = ease.out5(span(t, 0, 0.32));
        const z = lerp(-9, 2.6, k) + t * 1.2;
        s.hero.pos.set(Math.sin(z * 0.9) * 0.35, 0, z);
        const path = [[0, 1.3, -11]];
        for (let i = 0; i < 12; i++) path.push([(i % 2 ? 1 : -1) * 0.95, 1.3, -7 + i * 0.85]);
        path.push([s.hero.pos.x, 1.3, s.hero.pos.z - 0.2]);
        thread(s, path, 0.075, ease.out3(span(t, 0, 0.24)));
        s.cam.set([0, 11.6 - t * 1.5, 4.6], [0, 0, 0.6], 36, -0.05 + t * 0.1);
        left(s.ink, Math.round(lerp(81, 52, ease.out(span(t, 0, 0.3)))), t);
      },
    },
    // ---------------------------------------------------------------- 4: and one who has not seen him yet
    {
      beats: 1,
      start(s) {
        few(s, [['shade', -0.22, -0.42, 0, 0.12, 0.05, -0.05]]);
        lamp(s, 4.2, [2.4, 3, 2.2], [0.3, 1.8, -0.4]);
        s.hero.state = 'RUN';
        s.hero.place(0.45, -0.5, -0.1).look(-0.3, 0.05, 0.12).pose({ ...STAND, head: 0.12, roll: 0.14 }, 1, 40).settle();
        s.sfx('edge', 0.8, 1.06);
      },
      play(s, t) {
        const k = ease.out5(span(t, 0.03, 0.2));
        heaven(s, 2, 4, 27);
        gaze(s, s.prey[0]);
        s.hero.pos.set(lerp(0, 0.27, k), lerp(-0.5, 0.34, k), -0.55);
        thread(s, [[-3, 0.5, 0.5], [3, 0.98, 0.5]], 0.028, ease.out(span(t, 0.14, 0.26)));
        s.cam.set([0.02 + 0.2 * t, 1.42, 2.25 - t * 0.3], [0.06, 1.62, 0], 38);
        left(s.ink, 51, t);
      },
    },
    // ---------------------------------------------------------------- 5: the rest in one line; blade on blade, and they burst; but for one
    {
      beats: 4,
      start(s) {
        s.only(s.hero, s.horde, s.eyes);
        lamp(s, 4, [2.6, 2.6, 8], [0, 1.2, 2.2]);
        s.hero.look().place(0, 1.6, 0).pose(LANDED, 1, 40).settle();
        s.fell = false;
        hold(s, 0);
        // his line runs back and forth across the picture, over all of them, on a plane just behind him
        const rows = [];
        for (const m of s.horde) if (Math.abs(m.on[0]) < 27) (rows[Math.floor((50 - m.on[1]) / 9)] ||= []).push(m.on);
        s.route = rows.filter(Boolean).flatMap((r, i) => r.sort((a, b) => (a[0] - b[0]) * (i % 2 ? -1 : 1))).map(([x, y]) => through(LOW, x, y - 1, 5.2).toArray());
        s.sfx('land', 0.6).cam.shake(0.25);
        s.fx.dust(0, 0, 1.6, 10, 3, 0.6, 0.8, 0.5);
      },
      cues: [
        [1.5 * B, (s) => {
          s.fell = true;
          for (const m of s.horde) {
            m.visible = false;
            s.fx.burst(m.x, m.y + m.h / 2, m.z, m.still % 1 > 0.5 ? HIS : COLD, 13, 7, 0.75, 9, 2, 0.4);
          }
          s.one.visible = true;
          s.impact(HELD);
          s.sfx('edge', 1, 0.7).cam.shake(0.8);
        }],
        [3 * B - HELD, (s) => s.sfx('pot', 0.4, 1.8)],
      ],
      play(s, t) {
        const b = (t + (s.fell ? HELD : 0)) / B; // the blow held the picture still, but not the music
        heaven(s, 0, lerp(-4, 2, ease.out3(span(b, 1.5, 3))), lerp(24, 27, ease.out3(span(b, 1.5, 3))));
        const click = ease.in(span(b, 1.25, 1.5)) - ease.io(span(b, 1.9, 2.5)); // his blades come together, and part
        s.hero.pose(between(between(LANDED, STAND, ease.io(span(b, 0.4, 1.3))), { ...STAND, ...GUARD }, click), 1, 40);
        s.hero.look(0.95 * ease.io(span(b, 2.7, 3.1)), 0.1 * span(b, 2.7, 3.1)); // over his shoulder
        if (!s.fell) {
          for (const m of s.horde) gaze(s, m, { big: 1.35 });
          const end = thread(s, [through(LOW, -40, 52, 5.2).toArray(), ...s.route], 0.024, ease.io(span(b, 0, 1.1)));
          if (b < 1.1) s.batch.add('glint', ...end, 1, 1, 1, 0, 0, b * 9, s.wire);
        }
        // the one that is left, a little way behind him, landing on its behind
        Object.assign(s.one, { x: 1.15, z: -1.2, y: 1.6 * (1 - span(b, 1.5, 2.4) ** 2), yaw: -0.3, pitch: 0, roll: 0, scale: 0.85, sy: 1 - 0.3 * arc(span(b, 2.4, 2.75)) });
        const k = ease.out3(span(b, 1.5, 3));
        s.cam.set([0, lerp(0.8, 1, k), lerp(6.4, 5.9, k)], [0, lerp(3.2, 2.5, k), 0], 36);
        const n = s.fell ? Math.round(lerp(51, 1, ease.out(span(b, 1.6, 2.7)))) : 51;
        left(s.ink, n, n === 1 ? (b - 2.7) * B : s.fell ? 0.05 + 0.05 * Math.abs(Math.sin(b * 20)) : 9);
      },
    },
    // ---------------------------------------------------------------- 6: it is dark all of a sudden, and there are eyes in it, all the way up
    {
      beats: 3,
      start(s) {
        s.light(DARK);
        s.only(s.one, s.eyes);
        lamp(s, 9, [1.6, 3.4, 3.6], [0, 0.5, 0]);
        Object.assign(s.one, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1, sy: 1 });
        const rnd = mulberry32(8);
        const lens = [[0, 0.75, 3.9], [0, 1.85, 0], 36];
        s.stares = [];
        const taken = [];
        for (let tries = 0; tries < 900 && taken.length < 40; tries++) {
          const p = [(rnd() - 0.5) * 52, -3 + rnd() * 49];
          if (Math.hypot(p[0] / 21, (p[1] - 32) / 7) < 1 || taken.some((q) => Math.hypot((q[0] - p[0]) / 1.5, q[1] - p[1]) < 5.4)) continue;
          taken.push(p);
          s.stares.push([through(lens, ...p, 9 + rnd() * 5), 0.75 + 1.35 * ((p[1] + 3) / 49) + rnd() * 0.12]);
        }
      },
      cues: [[2.25 * B, (s) => s.sfx('shrine', 0.9, 0.6).cam.shake(0.35)]],
      play(s, t) {
        const b = t / B;
        const at = key(b, [[0, 0], [0.12, 0.6, 'out3'], [0.5, 0.6], [0.62, -0.6, 'out3'], [1, -0.6], [1.12, 0, 'out3']]); // one way, the other, and at us
        const shiver = b > 1.2 ? Math.sin(t * 75) * 0.03 * span(b, 1.2, 1.8) : 0;
        Object.assign(s.one, { yaw: at + shiver * 2, x: shiver, sy: 1 - 0.22 * ease.io(span(b, 1.3, 2.4)), sx: 1 + 0.12 * ease.io(span(b, 1.3, 2.4)), pitch: 0 });
        for (const [p, when] of s.stares) eyes(s, _p.copy(p), facing(0.1, 0), 0.3, 0.23, ease.back(span(b, when, when + 0.2)), VIOLET);
        // and at the top of all of them, a very large pair
        eyes(s, _p.copy(through([[0, 0.75, 3.9], [0, 1.85, 0], 36], 0, 33, 12)), facing(0.2, 0), 1.35, 1.5, ease.out3(span(b, 2.25, 2.5)), VIOLET);
        s.cam.set([0, 0.75, 3.9 - 0.25 * ease.io(span(b, 0, 3))], [0, 1.85, 0], 36);
      },
    },
    // ---------------------------------------------------------------- 7: the ninety-nine get up behind him, and the sum the other way about; and his name
    {
      beats: 5,
      start(s) {
        s.light(RISEN);
        s.only(s.hero, s.twin, s.twin.floor, s.one, s.ranks);
        lamp(s, 4.4, [-2.6, 2.4, -5], [0, 1.5, 0]);
        s.hero.state = 'RUN';
        s.hero.look().place(0, 0, PI).pose(POWER, 1, 40).settle();
        Object.assign(s.one, { x: -0.55, y: 0, z: -2.9, yaw: 0.15, pitch: 0, roll: 0, scale: 0.62, sx: 1, sy: 1, color: [2, 1.7, 1.8] });
        s.twin.flat(false);
        Object.assign(s.twin, { x: 0, z: 17, y: -16, yaw: PI, scale: 1.6, armL: -2.5, armR: -2.5, core: 1.7 });
        s.twin.light(0.75);
        s.twin.settle();
        s.sfx('roar', 0.9, 1.5).cam.shake(0.7);
        for (const [x, y, z] of s.army) s.fx.burst(x, y + 0.1, z, 0x9a5cff, 3, 2.4, 1.1, -3, 2.5, 0.2);
      },
      cues: [
        [1 * B, (s) => s.sfx('swing', 0.8, 0.8).cam.shake(0.3)],
        [3 * B, (s) => s.cam.shake(0.5)],
      ],
      play(s, t) {
        const b = t / B;
        heaven(s, 0, 10, 25, true);
        const blade = 1 - ease.back(span(b, 0.8, 1.2)) * 0.94; // up they go
        s.army.forEach(([x, y, z, late], i) => {
          const up = ease.back(span(b, late, late + 0.7));
          if (i < 62) drawShade(s.batch, x, y, z, 0, up, 0, blade, 0, 1.05);
          else s.ranks.put(_m.compose(_p.set(x, y - (1 - up) * 0.6, z), facing(0, 0), _s.set(1.1, 1.1 * Math.max(0.05, up), 1.1)), [1, 1, 1]);
        });
        s.twin.y = lerp(-12, 4.6, ease.out3(span(b, 0, 1.3)));
        const k = ease.out3(span(b, 0, 5));
        s.cam.set([0, lerp(0.5, 0.85, k), lerp(-4.9, -5.9, k)], [0, lerp(1.7, 3.15, ease.out3(span(b, 0, 1.6))), 0], 36);
        s.one.x = -0.55 + Math.sin(t * 80) * 0.012;
        const swap = 3;
        if (b < swap) {
          sum(s.ink, '100', '1', HIS, 0xff8ac0, [0.4, 0.9, 1.4].map((at) => (b - at) * B));
        } else {
          const since = (b - swap) * B;
          shout(s.ink, 'JINWOO', 0, 31.5, 10.6, 0xffffff, HIS, since, 0.04);
          const q = ease.out5(span(since, 0.12, 0.35));
          s.ink.at(0, 21.6, { rot: 0.04, skew: 0.1, sx: q }, (L) => {
            L.rect(-17, -2.1, 34, 5.4, EDGE);
            L.text('NIGHTBLADE', 0, -0.9, 3, 0xe4d0ff, { align: 'center', track: 1.6 });
          });
        }
      },
    },
    // ---------------------------------------------------------------- 8: it has thought this through
    {
      beats: 2,
      start(s) {
        s.light(DARK);
        s.only(s.one, s.eyes, s.flag, s.cloth);
        lamp(s, 8, [1.2, 3.4, 4], [0, 0.6, 0]);
        Object.assign(s.one, { color: null, x: -0.4, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1, sx: 1, sy: 1 });
      },
      cues: [[0.5 * B, (s) => s.sfx('note', 0.9, 1.5).sfx('poof', 0.4, 1.6)]],
      play(s, t) {
        const b = t / B;
        for (const [p] of s.stares) eyes(s, _p.copy(p), facing(0.1, 0), 0.3, 0.23, 1 - arc(span(b, 0.95, 1.2)), VIOLET); // they all blink
        const up = ease.back(span(b, 0.45, 0.8));
        const sway = Math.sin(t * 11) * 0.22;
        const [x, y, z] = [0.24, lerp(-0.9, 0.6, up), 0.5];
        s.flag.position.set(x, y, z);
        s.flag.rotation.set(0, 0, -sway);
        s.flag.scale.setScalar(1.15);
        s.cloth.forEach((c, i) => {
          // a square of cloth in four strips, that ripples from the stick to its edge
          const h = 0.95;
          const run = i * 0.15 * 1.15;
          c.position.set(x + Math.sin(sway) * h + Math.cos(sway) * run, y + Math.cos(sway) * h - Math.sin(sway) * run + Math.sin(t * 16 - i * 0.9) * 0.02 * i, z + Math.sin(t * 16 - i * 0.9) * 0.03 * i);
          c.rotation.set(0, Math.cos(t * 16 - i * 0.9) * -0.16 * i, -sway);
          c.scale.setScalar(1.15);
        });
        Object.assign(s.one, { roll: sway * 0.5, sy: 1 - 0.12 * arc(span(b, 0.4, 0.75)), yaw: 0.1 });
        s.cam.set([0, 0.8, 3.7 - 0.2 * ease.io(span(b, 0, 2))], [0, 1.5, 0], 36);
      },
    },
  ],

  // F minor, and fast: a cowbell with a tune to it over a bass drum that never lets go, but for the two
  // times that it does: when time stops, and when there is one left. The card takes the tune up again, and
  // its last beat runs into the film's first.
  score(m) {
    const [run, stop, cuts, line, dark, rise, flag, card] = [0, 1, 2, 5, 6, 7, 8, 'splash'].map((i) => m.shot(i));
    /** The cowbell: two square notes a fifth apart, cut short, with a knock on the front. */
    const bell = (at, notes, vol = 1) => {
      for (const [up, v] of [[0, 1], [7, 0.7], [-12, 0.35]]) m.seq('square', at, notes, { step: 0.25, vol: vol * v, gate: 0.42, up });
      notes.split(/[\s|]+/).forEach((n, i) => n !== '.' && m.hit('rim', at + i * 0.25, 0.22 * vol, 0.7));
    };
    /** The bass drum's own note, long and falling, with enough edge on it for a phone to play. */
    const low = (at, note, beats, vol = 1) => m.note('sub', at, `${note}1`, beats, vol).note('bass', at, `${note}2`, beats * 0.8, vol * 0.75).note('acid', at, `${note}2`, beats * 0.5, vol * 0.4);
    const TUNE = 'F5 F5 . Ab5 . F5 . C6 . Bb5 . Ab5 F5 . Eb5 .';

    // straight in: no bar of nothing first
    m.hit('impact', run).hit('crash', run, 0.7);
    m.note('braam', run, 'F1', 1.6, 0.8);
    bell(run, 'F5 F5 . Ab5 . F5 . C6 . Bb5 C6 .', 0.9);
    m.drums(run, { kick: 'X..x.x..X.xx', clap: '....X.......', hat: 'x.xxx.xxx.xx', taiko: '....x...x.x.' });
    low(run, 'F', 1);
    low(run + 1.25, 'F', 0.7);
    low(run + 2, 'Ab', 0.9);
    m.riser(run + 1, 2, 0.8).swell(run + 2, 1, 0.9);

    // nothing but his heart; his eyes; and he is off
    m.hit('thump', stop, 1.3).hit('thump', stop + 0.3, 0.9, 0.85).air(stop, 2, 260, 0.8);
    m.note('bell', stop + 0.8, 'F6', 1, 0.6).note('choir', stop + 0.8, 'F3+C4+F4', 1.1, 0.5);
    m.hit('whoosh', stop + 1.3, 1, 1.4).riser(stop + 1, 1, 0.7);

    // three cuts, three blows
    ['F', 'Ab', 'Bb'].forEach((n, i) => {
      const at = cuts + i;
      m.hit('kick', at, 1.2).hit('clap', at, 0.9).hit('slash', at, 1, 1 + i * 0.12).hit('kick', at + 0.5, 0.8).hit('slash', at + 0.12, 0.5, 1.5);
      m.note('stab', at, `${n}4+${n}5`, 0.5, 0.9);
      low(at, n, 0.9);
    });
    bell(cuts, 'F5 F5 . Ab5 Ab5 . F5 Ab5 Bb5 . Ab5 Bb5', 0.9);
    m.drums(cuts, { hat: 'xxxxxxxxxxxx' }, { vol: 0.8 });

    // all the rest in one run, a held breath, and blade on blade
    m.seq('pluck', line, 'F4 Ab4 C5 Eb5 F5 Ab5 C6 Eb6 F6 Ab6 C7', { step: 0.1, vol: 0.8 });
    m.hit('whoosh', line, 0.9, 1.5).hit('thump', line + 1.1, 0.9);
    m.hit('anvil', line + 1.5, 0.9, 1.6).hit('impact', line + 1.5, 1.1).hit('boom', line + 1.5).hit('crash', line + 1.5, 0.9);
    m.note('braam', line + 1.5, 'F1', 1.1, 0.8);
    for (let i = 0; i < 12; i++) m.hit('tick', line + 1.6 + 1.1 * (i / 11) ** 1.5, 0.7, 1.6 - i * 0.06); // the counter running down
    m.hit('pop', line + 2.72, 1).note('pizz', line + 2.72, 'F5', 0.4, 0.8);
    m.note('pizz', line + 3.25, 'C5', 0.4, 0.5);

    // one way, the other way; and a tick for every pair of eyes
    m.note('sub', dark, 'F1', 3, 0.7).air(dark, 3, 200, 0.8);
    m.note('pizz', dark, 'Ab4', 0.4, 0.9).note('pizz', dark + 0.5, 'G4', 0.4, 0.9).note('pizz', dark + 1, 'Gb4', 0.5, 0.9);
    for (let i = 0; i < 16; i++) m.hit('tick', dark + 0.75 + 1.4 * (1 - (1 - i / 15) ** 1.7), 0.5 + i * 0.04, 0.8 + i * 0.06);
    m.note('strings', dark + 1, 'C5+Db5', 1.9, 0.5).riser(dark + 1.2, 1.8, 0.9);
    m.hit('boom', dark + 2.25, 0.9, 1.2).note('bell', dark + 2.25, 'F3+F4', 0.8, 0.8);

    // they get up: everything at once
    m.hit('impact', rise, 1.1).hit('boom', rise).hit('crash', rise);
    m.note('braam', rise, 'F1', 2.6);
    bell(rise, `${TUNE} F5 F5 Ab5 C6`, 1);
    m.drums(rise, { kick: 'X..x..x.X..x..x.X.xx', clap: '....X.......X.......', hat: 'x.xxx.xxx.xxx.xxx.xx' });
    m.seq('choir', rise, 'F3+C4+Ab4 - Db3+Ab3+F4 Eb3+Bb3+G4 F3+C4+Ab4', { step: 1, vol: 0.65 });
    [['F', 0], ['F', 0.75], ['F', 1.5], ['Db', 2], ['Db', 2.75], ['Eb', 3], ['Eb', 3.75], ['F', 4]].forEach(([n, at]) => low(rise + at, n, 0.7, 0.9));
    [0.4, 0.9, 1.4].forEach((at, i) => m.hit('stomp', rise + at, 0.9 + i * 0.1).hit('taiko', rise + at, 0.8)); // 100, VS, 1
    m.hit('impact', rise + 3, 0.7).note('brass', rise + 3, 'Eb4+G4+Bb4', 0.9, 0.8).note('brass', rise + 4, 'F4+Ab4+C5', 0.8, 0.9); // his name

    // the band stops; a very small tune
    m.hit('scratch', flag, 0.7);
    m.note('kazoo', flag + 0.5, 'C5', 0.4, 0.9).note('kazoo', flag + 1, 'Ab4', 0.3, 0.9).note('kazoo', flag + 1.35, 'F4', 0.5, 0.9);
    m.hit('tick', flag + 0.95, 0.6, 0.7).swell(flag + 1, 1, 0.9);

    // the card
    m.hit('impact', card, 0.9).hit('crash', card, 0.6);
    bell(card, `${TUNE} F5 F5 . Ab5 . F5 . C6 . Eb6 . C6 Bb5 . Ab5 G5`, 0.75);
    m.drums(card, { kick: 'X..x..x.X..x..x.', clap: '....X.......X...', hat: 'x.xxx.xxx.xxx.xx' }, { times: 2, vol: 0.85 });
    m.seq('choir', card, 'F3+C4+Ab4 - Db3+Ab3+F4 - F3+C4+Ab4 - Eb3+Bb3+G4 C3+G3+E4', { step: 1, vol: 0.45 });
    ['F', 'F', 'Db', 'Db', 'F', 'F', 'Eb', 'C'].forEach((n, i) => low(card + i, n, 0.8, 0.8));
    m.riser(card + 6, 2, 0.7).swell(card + 7, 1, 0.8);
  },

  end: roster({ len: 8 * B }),
};
