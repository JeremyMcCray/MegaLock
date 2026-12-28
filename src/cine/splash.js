// The card every hero film ends on (director.js): the hero frozen in a pose against flat colour, the
// name slammed in a letter at a time, and the line under it. A film gives it a pose, a lens, colours
// and a pattern; the rest is here, so that thirteen films close in the same hand.
//
//   splash: {
//     len: 4.6,                    seconds
//     side: 1,                     the hero stands right (1) or left (-1) of the middle; the words take the other side
//     yaw: -0.4,                   how far the hero is turned from facing the lens (+ to its left)
//     state, pose, look3,          what it does (actor.js); look3: [yaw, pitch, tilt] of its head; `from` is the pose it snaps out of
//     hands: { L: [x, y, z], R: { at: [x, y, z], space, pole... } },     where its fists are (actor.js: hand)
//     cam: { fov: 30, dist: 5.4, aim: 1.15, up: 0.7, roll: 0 },   aim: the height the lens looks at; up: the height it looks from
//     colors: { bg, bg2, slab, slab2, pattern, name, name2, edge, band, tag },
//     pattern: 'rays' | 'dots' | 'stripes' | 'bolts' | 'checks' | 'rings' | 'none', or (L, t, x, y) => {}
//     size: 27, tilt: 0.055,       the lettering's height (made smaller to fit) and slope
//     line: 0.45,                  how wide the thin dark line round the hero is (actor.js: outline)
//     tall: { name: 39, hero: -15, tag: -26 },   in a tall film (director.js): how high the top of the name, the middle of the
//                                  hero (the point `aim` looks at) and the line are, of -50 to 50. The name fills the width
//     look: {},                    laid over the light (looks.js: SPLASH)
//     start(s, hero) {},           once, before the first frame: props, `hero.pm.ride = true`...
//     play(s, t, dt, hero) {},     every frame, after the engine has placed it
//     after(s, t, dt, hero) {},    ... and again once its body is posed: to put something in its hand
//     back(L, t, s) {}, front(L, t, s) {},   more artwork behind the hero, and in front of everything
//   }

import { clamp, ease, span, lerp, TAU, mulberry32 } from './kit.js';
import { measure } from './type.js';
import { mood, SPLASH } from './looks.js';
import { SHARED } from '../gfx.js';

const NAME_AT = 0.32; // when the first letter lands, and how far apart they are
const COLORS = { bg: 0xffc21a, bg2: 0xff8a1a, slab: 0xe8432a, slab2: 0xb8201e, pattern: 0xffffff, name: 0xffffff, name2: 0xffe9a8, edge: 0x1a1024, band: 0x1a1024, tag: 0xffffff };

/** Flat patterns for behind the hero; (x, y) is where the hero stands on the screen. */
const PATTERNS = {
  none() {},
  rays(L, t, x, y, c) {
    const n = 15;
    const far = L.w * 2 + 80;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + t * 0.09;
      const h = (TAU / n) * 0.25;
      L.poly([x, y, x + Math.cos(a - h) * far, y + Math.sin(a - h) * far, x + Math.cos(a + h) * far, y + Math.sin(a + h) * far], c, { alpha: 0.2, fan: true });
    }
  },
  dots(L, t, x, y, c) {
    // a halftone: dots that swell toward one corner, and drift
    const d = 7.4;
    const off = (t * 2.2) % d;
    const cols = Math.ceil((L.w * 2) / d) + 2;
    for (let j = -1; j < 16; j++) {
      for (let i = -1; i < cols; i++) {
        const px = -L.w + (i + (j % 2 ? 0.5 : 0)) * d + off;
        const py = -50 + j * d - off * 0.5;
        const k = clamp(((px * Math.sign(x || 1)) / L.w) * 0.5 + 0.5 - (py / 50) * 0.28, 0, 1);
        if (k > 0.12) L.circle(px, py, d * 0.56 * k, c, { alpha: 0.24 });
      }
    }
  },
  stripes(L, t, x, y, c) {
    const d = 13;
    const off = (t * 7) % (d * 2);
    for (let i = -14; i < 26; i++) {
      const px = -L.w + i * d * 2 + off - 40;
      L.poly([px, -51, px + d, -51, px + d + 62, 51, px + 62, 51], c, { alpha: 0.16, fan: true });
    }
  },
  bolts(L, t, x, y, c) {
    const rnd = mulberry32(3 + Math.floor(t * 7));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + rnd() * 0.4;
      let px = x + Math.cos(a) * 14;
      let py = y + Math.sin(a) * 14;
      let w = 3.4;
      for (let k = 0; k < 6; k++) {
        const qx = px + Math.cos(a + (rnd() - 0.5) * 1.5) * 19;
        const qy = py + Math.sin(a + (rnd() - 0.5) * 1.5) * 19;
        L.stroke(px, py, qx, qy, w, c, { alpha: 0.55, w1: w * 0.75 });
        px = qx;
        py = qy;
        w *= 0.75;
      }
    }
  },
  checks(L, t, x, y, c) {
    const d = 12;
    const off = (t * 5) % (d * 2);
    for (let j = -1; j < 10; j++) for (let i = -2; i < Math.ceil((L.w * 2) / d) + 2; i++) if ((i + j) % 2 === 0) L.rect(-L.w + i * d + off - d, -50 + j * d - off * 0.5, d, d, c, { alpha: 0.13 });
  },
  rings(L, t, x, y, c) {
    for (let i = 0; i < 8; i++) {
      const r = ((i * 22 + t * 16) % 176) + 4;
      L.ring(x, y, r + 6, r, c, { alpha: 0.26 * clamp((176 - r) / 60, 0, 1) });
    }
  },
};
export const PATTERN_IDS = Object.keys(PATTERNS);

/** The splash as the film's last shot. */
export function splashShot(s, film) {
  const o = film.splash || {};
  const c = { ...COLORS, ...o.colors };
  const side = o.side === undefined ? 1 : Math.sign(o.side);
  const lens = { fov: 30, dist: 5.4, aim: 1.15, up: 0.7, roll: 0, ...o.cam };
  const lines = film.name.toUpperCase().split('\n');
  const letters = lines.join('').replace(/\s/g, '').length;
  const gap = Math.min(0.06, 0.55 / Math.max(1, letters));
  const nameDone = NAME_AT + gap * letters + 0.12;
  const tagAt = nameDone + 0.1;
  const len = o.len || 4.6;
  const hero = s.star;
  const tall = film.tall ? { name: 39, hero: -15, tag: -26, ...o.tall } : null;
  const FACE = 0; // the lens is on this heading from the hero
  let landed = 0;

  return {
    secs: len,
    splash: true,
    start() {
      s.scenery(false);
      s.light(o.look ? mood(SPLASH, o.look) : SPLASH);
      s.sunFrom(38, FACE - side * 0.75); // from the side the words are on, which is the way the hero looks
      s.only(hero);
      s.bars = 0;
      s.speed = 0;
      landed = 0;
      // the lines round the props and creatures are made for the wide lens of play; this long one would
      // show them three times as thick. (The hero's has its own width: actor.js, outline.)
      SHARED.uInk.value = Math.tan((lens.fov * Math.PI) / 360) / Math.tan((80 * Math.PI) / 360);
      // high above the set: nothing of it is in the picture, and no hill's shadow falls up here
      hero.place(0, 0, FACE + (o.yaw === undefined ? -0.35 : o.yaw), 400);
      hero.auto = false;
      hero.state = o.state || 'RUN';
      if (o.start) o.start(s, hero);
      hero.outline(o.line);
      hero.pose(o.from || o.pose || {}, 1, 40, { hands: o.freeHands });
      hero.settle(0.5);
      hero.pose(o.pose || {}, 1, o.rate || 26, { hands: o.freeHands });
      if (o.hands) for (const k in o.hands) Array.isArray(o.hands[k]) ? hero.hand(k, o.hands[k]) : hero.hand(k, o.hands[k].at, o.hands[k]);
      if (o.look3) hero.look(...o.look3);
      s.flash(0xffffff, 0.34);
      s.cam.shake(0.5);
    },
    play(_, t, dt) {
      const L = s.back;
      const F = s.ink;
      const narrow = L.w < 62;
      const wide = clamp(L.w / 89, 0.6, 1.25);
      const hx = narrow ? 0 : side * L.w * 0.47;
      const hy = tall ? tall.hero : narrow ? 12 : 0;

      // ---- the lens: it has just stopped, and creeps in
      const k = ease.expo(span(t, 0, 0.5));
      const creep = t * 0.012;
      const dist = lens.dist * (lerp(1.55, 1, k) - creep) * (narrow && !tall ? 1.35 : 1);
      const a = FACE + (o.drift === undefined ? 0.05 : o.drift) * (t - 1.5) * 0.4;
      const y = hero.pos.y;
      s.cam.set([Math.sin(a) * dist, y + lens.up, Math.cos(a) * dist], [0, y + lens.aim, 0], lens.fov, lens.roll + lerp(-0.12 * side, 0, k));
      s.cam.shift(hx / L.w / 2, hy / 100);

      // ---- behind the hero: two tones on a slant, the name again as a ghost, the pattern
      L.fill(c.bg, { to: c.bg2 });
      L.at(0, 8, { rot: 0.055 * side, skew: 0.18 }, () => {
        const w = measure(lines[0], 62, 0.6) + 26;
        const x0 = -((t * 9) % w) - L.w - 10;
        for (let i = 0; i < 6 && x0 + i * w < L.w + 30; i++) L.text(lines[0], x0 + i * w, 4, 62, c.slab, { track: 0.6, alpha: 0.26 });
        const l2 = lines[1] || lines[0];
        const w2 = measure(l2, 62, 0.6) + 26;
        const x2 = -w2 + ((t * 9) % w2) - L.w - 10;
        for (let i = 0; i < 7 && x2 + i * w2 < L.w + 30; i++) L.text(l2, x2 + i * w2, -72, 62, c.slab, { track: 0.6, alpha: 0.26 });
      });
      const sl = ease.out5(span(t, 0, 0.42)); // the slab sweeps in from the hero's side
      const x0 = narrow ? -L.w * 1.4 : side * (L.w * 0.02) + (1 - sl) * side * L.w * 1.4;
      const x1 = narrow ? L.w * 1.4 : side * L.w * 1.5;
      const slant = 17 * (narrow ? 0 : 1);
      const slab = [x0 - slant * side, -52, x0 + slant * side, 52, x1, 52, x1, -52];
      if (!narrow) L.poly([slab[0] - side * 3.4, -52, slab[2] - side * 3.4, 52, slab[4], 52, slab[6], -52], c.edge, { fan: true });
      if (tall) {
        // it comes up from below, and stops under the name
        const y = lerp(-60, tall.name - 28, sl);
        L.poly([-L.w - 2, y - 6 * side, L.w + 2, y + 6 * side, L.w + 2, -52, -L.w - 2, -52], c.edge, { fan: true });
        L.poly([-L.w - 2, y - 6 * side - 2, L.w + 2, y + 6 * side - 2, L.w + 2, -52, -L.w - 2, -52], c.slab, { to: c.slab2, fan: true });
      } else L.poly(slab, c.slab, { to: c.slab2, fan: true });
      if (typeof o.pattern === 'function') o.pattern(L, t, hx, hy);
      else (PATTERNS[o.pattern || 'rays'] || PATTERNS.rays)(L, t, hx, hy + 6, c.pattern);
      if (o.back) o.back(L, t, s);

      // ---- a flat silhouette for the first instant, then the hero
      hero.shade(t < 0.09 ? c.edge : null);
      hero.scale = lerp(1.1, 1, ease.out3(span(t, 0.09, 0.4)));

      // ---- the words
      const room = L.w * (narrow ? 1.8 : 0.97);
      let size = tall ? 19 : (o.size || 27) * wide * (narrow && lines.length > 1 ? 0.66 : 1); // two lines leave less of the hero showing
      for (const l of lines) size = Math.min(size, (size * room) / measure(l, size, 0.5));
      const cx = narrow ? 0 : -side * L.w * 0.47;
      const lead = size * 1.12;
      const line = film.line.toUpperCase();
      let ts = tall ? 7.5 : 9.6 * wide; // the line's height
      ts = Math.min(ts, (ts * (tall ? 40 : room * (narrow ? 0.9 : 0.93))) / measure(line, ts, 0.7)); // (a phone's buttons lie over the right edge)
      const y0 = -(lines.length - 1) * lead - size * 0.2; // where the band under the name hangs from
      let base = (narrow ? -30 : 4) + ((lines.length - 1) * lead) / 2 - size * 0.32;
      base = Math.max(base, -42 - (y0 - ts - 8.6)); // never off the bottom
      if (tall) base = tall.name - size * 1.17 - 4.4 * wide - 2.2;
      const tilt = o.tilt === undefined ? 0.055 : o.tilt;
      F.at(cx, base, { rot: tilt, skew: 0.16 }, () => {
        let n = 0;
        lines.forEach((l, row) => {
          const from = n;
          const at = (i) => NAME_AT + (from + i) * gap;
          const seen = l.split('').map((ch, i) => i - l.slice(0, i).replace(/[^ ]/g, '').length); // a space takes no time
          const fall = (i) => {
            const q = span(t, at(seen[i]) - 0.1, at(seen[i]));
            if (q <= 0) return null;
            const hit = span(t, at(seen[i]), at(seen[i]) + 0.22);
            return { scale: q < 1 ? lerp(tall ? 1.9 : 2.7, 0.94, ease.in(q)) : lerp(0.94, 1, ease.back(hit)), rot: (1 - q) * 0.24 * (i % 2 ? 1 : -1) };
          };
          const type = { align: 'center', track: 0.5, each: fall };
          F.at(size * 0.055, -size * 0.075 - row * lead, {}, () => F.text(l, 0, 0, size, c.edge, { ...type, line: c.edge, lineW: size * 0.075 }));
          F.at(0, -row * lead, {}, () => F.text(l, 0, 0, size, c.name, { ...type, to: c.name2, line: c.edge, lineW: size * 0.06 }));
          n += l.replace(/\s/g, '').length;
        });
        // who that is, over the name
        const q = ease.out5(span(t, tagAt + 0.18, tagAt + 0.5));
        const title = (film.title || s.ch.title || '').toUpperCase();
        const chip = 4.4 * wide;
        if (q > 0 && title) {
          const w = measure(title, chip, 1.6) + 7;
          F.at(-(1 - q) * 14 * side, size * 1.17, {}, () => {
            F.rect(-w / 2, -2.2, w, chip + 4.4, c.band, { alpha: q });
            F.text(title, 0, 0, chip, c.name2, { align: 'center', track: 1.6, alpha: q });
          });
        }
        // the line under it, on a band that shoots in from the edge
        const b = ease.out5(span(t, tagAt, tagAt + 0.3));
        if (b > 0) {
          const w = measure(line, ts, 0.7) + 14;
          const drop = tall ? tall.tag - base : y0 - ts - 5;
          const slide = (1 - b) * L.w * 2.2 * -side - (tall ? drop * (0.16 - tilt) + 1.5 : 0); // so far under the name, its slope would carry the line off to one side
          F.at(slide, drop, {}, () => {
            F.poly([-w / 2, -3.6, w / 2, -3.6, w / 2, ts + 3.6, -w / 2, ts + 3.6], c.band, { fan: true });
            F.rect(-w / 2, -3.6, w, 1.1, c.name2);
            F.text(line, 0, 0, ts, c.tag, { align: 'center', track: 0.7, each: (i) => ({ y: -5 * (1 - span(t, tagAt + 0.12 + i * 0.012, tagAt + 0.4 + i * 0.012)) ** 2 }) });
          });
        }
      });
      // each letter lands with a knock
      while (landed < letters && t >= NAME_AT + landed * gap) {
        landed++;
        s.cam.shake(0.12);
        s.hit('stomp', 0.34, 1 + landed * 0.03);
      }
      if (landed === letters && t >= tagAt) {
        landed++;
        s.hit('whoosh', 0.5, 1.3);
      }

      if (o.play) o.play(s, t, dt, hero);
      if (o.front) o.front(F, t, s);
    },
    after(_, t, dt) {
      if (o.after) o.after(s, t, dt, hero);
    },
  };
}
