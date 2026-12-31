// Thumbnails for the Shorts (src/cine/shorts), drawn in node: no browser, no graphics card. Up to three for
// each hero, one in each style, to see which gets the most clicks. A style is the same idea for every
// hero, so that what wins is the style and not the hero.
//
//   node tools/thumbs.mjs                          all of them, into shorts/thumbs
//   node tools/thumbs.mjs kai                      one hero's
//   node tools/thumbs.mjs kai arrow                one of them
//   node tools/thumbs.mjs --sheet all.png          besides, all of them on one sheet
//
//   words   a question in huge letters, over the moment before the answer
//   face    one face, filling it, cut out on a loud flat colour. No words
//   arrow   somebody very small under something very large, and an arrow. No words
//
// Other options: --size 2160 (the width: YouTube asks for 2160 by 3840), --ss 1, --out folder.
//
// Each borrows a shot of the hero's film as it stands at one moment (`of`, `at`), and changes it. Units
// are the lettering's: x -28..28, y -50..50. YouTube may trim the top and the bottom, so everything that
// matters is inside the middle two thirds by three: y -40..40, and x -24..24.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import kai, { TOP, inHand, stand } from '../src/cine/shorts/kai.js';
import snik, { along, sit } from '../src/cine/shorts/snik.js';
import jinwoo from '../src/cine/shorts/jinwoo.js';
import coil from '../src/cine/shorts/coil.js';
import shank, { power } from '../src/cine/shorts/shank.js';
import { lay } from '../src/cine/films/shank.js';
import { lamp } from '../src/cine/films/jinwoo.js';
import { TADA } from '../src/cine/films/coil.js';
import { P, GEO } from '../src/geo.js';
import { PI, TAU } from '../src/cine/kit.js';
import { SPLASH, mood } from '../src/cine/looks.js';
import { shout } from '../src/cine/type.js';
import { makeShow } from './lib/filmshot.mjs';
import { writePng } from './lib/raster.mjs';

const INK = 0x0a0a16;
const RED = 0xff1f2d;

// ------------------------------------------------------------------ what the styles are made of

/** Two lines of huge letters. */
function headline(s, [a, sizeA, colorA, toA], [b, sizeB, colorB, toB], y = 33) {
  shout(s.ink, a, 0, y, sizeA, colorA, toA, 9, 0.04, INK);
  shout(s.ink, b, 0, y - sizeA / 2 - sizeB / 2 - 2.6, sizeB, colorB, toB, 9, 0.04, INK);
}

/** A loud flat colour with rays coming out from (x, y). */
function burst(s, x, y, color, edge, ray) {
  s.back.fill(edge);
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.3) / n) * TAU;
    const w = TAU / n / 4;
    s.back.poly([x, y, x + Math.cos(a - w) * 130, y + Math.sin(a - w) * 130, x + Math.cos(a + w) * 130, y + Math.sin(a + w) * 130], ray);
  }
  for (let i = 26; i > 0; i--) s.back.circle(x, y, 4 + i * 1.9, color, { alpha: 0.075 });
}

/** A fat arrow from one place to another, bent by `bend`. */
function arrow(s, [x0, y0], [x1, y1], bend = 5, w = 4.6) {
  const l = Math.hypot(x1 - x0, y1 - y0);
  const [nx, ny] = [-(y1 - y0) / l, (x1 - x0) / l];
  const mid = [(x0 + x1) / 2 + nx * bend * 2, (y0 + y1) / 2 + ny * bend * 2];
  const at = (k) => [0, 1].map((i) => (1 - k) ** 2 * [x0, y0][i] + 2 * k * (1 - k) * mid[i] + k * k * [x1, y1][i]);
  const head = Math.min(0.55, (w * 1.9) / l); // how much of it is the point
  const [left, right] = [[], []];
  for (let i = 0; i <= 16; i++) {
    const k = (i / 16) * (1 - head);
    const [p, q] = [at(k), at(k + 0.01)];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const h = (w / 2) * (0.55 + 0.45 * (i / 16));
    left.push([p[0] - ((q[1] - p[1]) / d) * h, p[1] + ((q[0] - p[0]) / d) * h]);
    right.push([p[0] + ((q[1] - p[1]) / d) * h, p[1] - ((q[0] - p[0]) / d) * h]);
  }
  const neck = at(1 - head);
  const [dx, dy] = [x1 - neck[0], y1 - neck[1]];
  const d = Math.hypot(dx, dy);
  const wing = (q) => [neck[0] - (dy / d) * w * 1.25 * q, neck[1] + (dx / d) * w * 1.25 * q];
  const pts = [...left, wing(1), [x1, y1], wing(-1), ...right.reverse()].flat();
  s.ink.poly(pts, INK, { line: INK, lineW: 1.9 });
  s.ink.poly(pts, 0xffffff, { line: 0xffffff, lineW: 1.15 });
  s.ink.poly(pts, RED, { to: 0xff5a3c });
}

const BRIGHT = mood(SPLASH, { hemi: { sky: 0xf4f6ff, ground: 0xc8c4d8, intensity: 2.5 }, fill: { color: 0xe0e6ff, intensity: 1.2 }, grade: { saturation: 1.2, vignette: 0 }, bloom: { strength: 0.2, threshold: 1.3 } });
/** Nothing there but who is named, brightly lit, to be cut out. */
function cutout(s, ...cast) {
  s.scenery(false).sky(false).light(BRIGHT);
  s.only(...cast);
}
const STICKER = { w: 0.75, color: 0xffffff };

// ------------------------------------------------------------------ the thumbnails

/** of, at: the shot of the film it borrows (not counting a grid it opens on), and the second of it. start, play, after: over what that shot does. */
const THUMBS = {
  kai: {
    words: {
      of: 1,
      at: 0,
      play(s) {
        // it has seen his drink; and he has seen it
        stand(s.pal, -0.8, TOP - 1.24, 0.62, 0.5);
        Object.assign(s.pal, { pitch: -0.42, scale: 0.9 });
        s.hero.hand('R', [-0.52, 0.16, 0.5], { pole: [-1, -0.6, 0] });
        s.hero.look(-0.5, 0.3, 0.05);
        s.cam.set([-0.6, TOP + 0.7, 3.5], [-0.46, TOP + 0.42, 0], 36).shift(0, -0.12);
        headline(s, ["DON'T", 12.4, 0xffffff, 0xd8f4ff], ['TOUCH', 12.4, 0xffe94a, 0xff7a1a], 34);
      },
      after: (s) => inHand(s, s.hero),
    },
    face: {
      of: 2,
      at: 1.05,
      start(s) {
        cutout(s, s.hero, s.smirk);
        s.hero.rig.board.visible = false;
        // two brows, for this once (the one under his fringe is short, or it would come out through it)
        const brow = (q, w, x, y) => s.hero.attach('head', s.prop([P(GEO.box, 0x4a5570, 0, 0, 0, w, 0.036, 0.05)], { ink: false }), [x, y, 0.2], [0, 0, q * 0.45]);
        if (!s.brows) s.brows = [brow(1, 0.07, 0.06, 0.233), brow(-1, 0.13, -0.09, 0.25)];
        for (const b of s.brows) b.visible = true;
      },
      play(s) {
        burst(s, 0, 4, 0xffd23c, 0xff2f6d, 0xff5a86);
        Object.assign(s.grade, { exposure: BRIGHT.exposure * 0.72, saturation: 1.35 }); // he is pale: any brighter and he goes white
        s.hero.look(0, 0.2, 0.06);
        const n = s.hero.point('head', [0, 0.16, 0]);
        s.cam.set([0, n.y - 0.02, 1.75], [0, n.y - 0.08, 0], 18.5);
        // cold comes off his eyes
        for (const q of [1, -1]) {
          const p = s.hero.point('head', [q * 0.098, 0.19, 0.23]);
          s.batch.add('glint', p.x, p.y, p.z, 0.17, 0.1, 0.17, 0, 0, q * 0.15, { r: 0.2, g: 1.1, b: 1.6 });
        }
      },
    },
    arrow: {
      of: 6,
      at: 1.0,
      play(s) {
        arrow(s, [-21, 21], [-13.5, -8.5], -3, 5.4);
      },
    },
  },
  snik: {
    words: {
      of: 0,
      at: 0.6,
      play(s) {
        headline(s, ['HOW', 12.4, 0xffffff, 0xbfe4ff], ['HIGH?', 12, 0xffe94a, 0xff8a1a], 35);
        s.cam.set([-7.6, 1.9, 1.85], [-0.35, 5.0, 0.05], 57);
      },
    },
    face: {
      of: 4,
      at: 0.6,
      start: (s) => cutout(s, s.hero),
      play(s) {
        burst(s, 0, 4, 0xd2f8ff, 0x0a78ff, 0x3fa4ff);
        const p = s.pair;
        s.hero.pos.set(0, 40, 0);
        s.hero.yaw = 0;
        p.eyes = 'none';
        p.mug('joy', 1, 0.7, 0.35);
        p.face = 'fright';
        p.wide = 0.75;
        p.tusk = { pitch: -0.35, rise: 0, roll: 0.05, nod: 0.42, turn: 0.1, tilt: 0.12, tail: 1.6, u0: 1.75, u1: 1.6, u2: -0.2, u3: -0.35, f0: 0.35, f1: 0.5, f2: 0.6, f3: 0.8 };
        p.snik = { up: 0.05, lean: 0.55, twist: 0.05, look: [0.05, -0.15, 0.08], jaw: 1, R: [-0.5, 0.95, 0.05], poleR: [-1, 0, -0.2], aim: [-0.3, 1, 0], L: [0.5, 0.95, 0.05], poleL: [1, 0, -0.2] };
        s.speed = 0;
        s.cam.set([0.05, 41.4, 3.1], [0.03, 41.28, 0], 25.5);
        s.cam.hand = 0;
      },
    },
    arrow: {
      of: 0,
      at: 0.6,
      play(s) {
        const [x, y] = along(-1.6, 1);
        sit(s, x, y + 3.4, 0.1, { armL: -2.5, armR: -2.5, legL: -1.1, legR: -0.9, scale: 1.9 });
        for (const m of s.crowd) if (m.x < -5) m.visible = false; // they would be in the way
        s.cam.set([-12.5, 1.4, 4], [-2.2, 5.9, 0], 55);
        arrow(s, [21, -12], [5, -24], 4, 5.4);
      },
    },
  },
  jinwoo: {
    words: {
      of: 0,
      at: 0.9,
      play(s) {
        s.one.visible = false; // just him and them
        s.cam.set([0, 0.9, 5.4], [0, 2.75, 0], 36);
        headline(s, ['1 VS', 12.6, 0xffffff, 0xb06aff], ['100', 17, 0xffffff, 0x7fe0ff], 34);
      },
    },
    face: {
      of: 1,
      at: 0.5,
      start: (s) => {
        cutout(s, s.hero);
        s.lamp.power = 0;
      },
      play(s) {
        burst(s, 0, 6, 0xffe14a, 0xff2a3d, 0xff5a3c);
        s.blink(1);
        s.cam.set([0, 1.6, 2.05], [0, 1.655, 0], 22.5);
      },
    },
    arrow: {
      of: 7,
      at: 1.15,
      play(s) {
        // it is coming this way, as fast as it can
        Object.assign(s.one, { x: 0, y: 0.12, z: -2.5, yaw: PI, pitch: 0.05, roll: 0.12, scale: 0.56, sx: 1, sy: 1.05, walk: 0, color: [1.35, 0.95, 1.0] });
        lamp(s, 8, [0.6, 3.2, -7], [0, 0.5, -2.4]);
        s.hero.pos.set(0, 0, 0.6);
        s.cam.set([0, 1.25, -6.3], [0, 2.45, 0], 36);
        arrow(s, [21, -10], [8.5, -25], 4, 5.4);
      },
    },
  },
  coil: {
    words: {
      of: 2,
      at: 1.1,
      shadows: false, // hers would be on his eyes
      start: (s) => s.only(s.hero, s.drops, s.shaft, s.sea, s.head, s.head.face.all, s.fists),
      play(s) {
        // nothing left to stand on; and up he comes under her, with his mouth open
        s.under.on = false;
        s.drops.count = 0; // the shot's own are all over his mouth
        for (const [x, y, z, size, hot] of [[-2.6, 20.2, -1.5, 0.24, 0], [-3.1, 21, -2, 0.16, 1], [-2.1, 19.2, -0.6, 0.2, 1], [2.5, 19.6, -0.8, 0.22, 1], [3.1, 20.7, -2, 0.2, 0], [2.4, 20.5, -1.4, 0.11, 0], [-1.7, 18.5, 1.4, 0.15, 0], [1.5, 18.4, 1.7, 0.13, 1]]) s.drops.put(x, y, z, size, hot);
        const K = 2.7;
        s.head.position.set(0, 20.1, -3.2);
        s.head.rotation.set(-0.12, 0, 0);
        s.head.scale.setScalar(K);
        s.head.face.look(0, 0.75);
        s.head.face.say(1.25, 0.95);
        s.fists.forEach((f, i) => {
          const q = i ? -1 : 1;
          f.position.set(q * 2.7, 18.6, -0.9);
          f.rotation.set(0.2, q * -0.2, q * -0.15);
          f.scale.setScalar(1);
        });
        s.hero.pos.set(0, 20.1, 0);
        s.hero.pose({ ...TADA, legL: 0.7, kneeL: 1.1, legR: 0.05, kneeR: 0.1, sprL: 1.9, sprR: 1.9, armL: 2.7, armR: 2.7, roll: 0.12 }, 1, 300).look(0, 0.1, 0.1);
        s.cam.set([0.2, 22.7, 7.4], [0, 21.75, 0], 34);
        headline(s, ['FLOOR IS', 8.2, 0xffffff, 0xffe2c0], ['LAVA', 14, 0xfff2a0, 0xff5a14], 37);
      },
    },
  },
  shank: {
    words: {
      of: 1,
      at: 0.72,
      play(s) {
        // everybody knows but him; and he does too
        s.cam.set([0.04, 1.8, 4.0], [0, 1.98, 0], 30);
        s.lamp.visible = false; // it would be behind the words
        Object.assign(s.grade, { exposure: 1.5, vignette: 0.1 });
        headline(s, ['BEHIND', 9.6, 0xffffff, 0xd4e2ff], ['YOU', 14, 0xffffff, 0xff4a4a], 35);
      },
    },
    face: {
      of: 5,
      at: 0.1,
      start: (s) => cutout(s, s.hero, s.shiv),
      play(s) {
        burst(s, 0, 4, 0xff5a4a, 0x7a0a1c, 0xb01428);
        power(s, 0, false);
        // what he is called after
        s.shiv.visible = true;
        s.shiv.scale.setScalar(1.5);
        s.hero.vel.set(0, 0, 0);
        s.hero.hand('R', [-0.33, 0.52, 0.42], { pole: [-1, -0.8, 0], stretch: 1.4 });
        s.hero.onPose = (r) => lay(s.shiv, [0.12, 1, 0.05], [0.25, 0, -1], r.chest);
        s.hero.look(0.12, 0.1, -0.06);
        const n = s.hero.point('head', [0, 0.16, 0]);
        s.cam.set([n.x - 0.13, n.y - 0.02, 2.6 + n.z], [n.x - 0.13, n.y + 0.04, n.z], 23);
      },
    },
    arrow: {
      of: 1,
      at: 0.72,
      play(s) {
        s.gang.forEach((m, i) => (m.visible = i === 2));
        Object.assign(s.gang[2], { x: 0, y: -1.2, z: -4.2, scale: 2.5 });
        s.inside.forEach((m, i) => (m.visible = i === 0 || i === 3)); // (the room and the lamp, and not the window)
        Object.assign(s.grade, { exposure: 1.5, vignette: 0.1 });
        s.cam.set([0, 1.5, 5.6], [0, 2.5, 0], 38);
        arrow(s, [21, 0], [8, -15], 4, 5.4);
      },
    },
  },
};
const FILMS = { kai, snik, jinwoo, coil, shank };
export const STYLES = ['words', 'face', 'arrow'];

/** One of them as an image. */
export async function thumb(id, style, o = {}) {
  const film = FILMS[id];
  const { of, at, start, play, after, sticker = style === 'face' ? STICKER : null, shadows = !sticker } = THUMBS[id][style];
  const shot = film.shots[of];
  const still = {
    ...film,
    score: null,
    open: null,
    shots: [
      {
        len: 9,
        start(s) {
          film.shots[0].start(s); // sets up what the others take as they find it
          shot.start(s);
          if (start) start(s);
        },
        play(s, t, dt) {
          shot.play(s, at, dt);
          s.ink.clear();
          if (style === 'face') s.back.clear();
          s.fade = s.speed = s.cam.hand = 0;
          play(s);
        },
        after(s) {
          if (after) after(s);
          else if (shot.after && style !== 'face') shot.after(s, at);
        },
      },
    ],
    end: () => ({ secs: 1, splash: true, play() {} }),
  };
  const width = o.width || 2160;
  const show = await makeShow(`shorts/${id}`, { film: still, width, height: Math.round((width * 16) / 9) });
  show.to(1.4); // long enough for the shot's jolt to die down and everybody to come to rest
  return show.draw({ ss: o.ss || 1, sticker, shadows }); // (so close to a face, shadows are blotches)
}

// ------------------------------------------------------------------ from the command line

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = {};
  const words = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
    else words.push(args[i]);
  }
  const wrong = words.find((w) => !FILMS[w] && !STYLES.includes(w));
  if (wrong) {
    console.error(`No "${wrong}". Heroes: ${Object.keys(FILMS).join(' ')}. Styles: ${STYLES.join(' ')}`);
    process.exit(1);
  }
  const ids = words.filter((w) => FILMS[w]);
  const styles = words.filter((w) => STYLES.includes(w));
  const dir = opt.out || fileURLToPath(new URL('../shorts/thumbs', import.meta.url));
  fs.mkdirSync(dir, { recursive: true });
  const all = [];
  for (const id of ids.length ? ids : Object.keys(FILMS))
    for (const style of styles.length ? styles : STYLES) {
      if (!THUMBS[id][style]) continue; // (not every hero has all three)
      const img = await thumb(id, style, { width: +opt.size || 2160, ss: +opt.ss || 1 });
      all.push(img);
      console.log(writePng(path.resolve(dir, `${id}-${style}.png`), img));
    }
  if (opt.sheet) {
    const cols = styles.length || 3;
    const { w, h } = all[0];
    const G = Math.round(w / 40);
    const W = cols * (w + G) - G;
    const H = Math.ceil(all.length / cols) * (h + G) - G;
    const rgba = Buffer.alloc(W * H * 4, 255);
    all.forEach((img, i) => {
      for (let y = 0; y < h; y++) img.rgba.copy(rgba, ((Math.floor(i / cols) * (h + G) + y) * W + (i % cols) * (w + G)) * 4, y * w * 4, (y + 1) * w * 4);
    });
    console.log(writePng(path.resolve(opt.sheet), { w: W, h: H, rgba }));
  }
}
