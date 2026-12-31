// Every hero in a grid, for a YouTube Short (shorts/). Heroes whose Short is out are in colour. The
// others are grey behind a padlock you can see through. The film's own hero has a gold frill round its
// picture. A Short ends on it, or opens on it, or opens on it and comes home to it.
//
// The card it ends on, and "who's next?". The film's hero starts locked like the others: its lock bursts,
// and the frill springs out. Then a marker ticks from one locked hero to another, and the film goes round
// before it has settled.
//
//   end: roster(),               in a tall film, instead of `splash` (director.js)
//   end: roster({ len: 3.2 }),   seconds it is up
//
// The shot it opens on. A grid that only stands there is a title card, and people flick past those, so this
// one is a set: the lock has just gone, the picture is empty, and the hero is out in front of the board,
// where the film can have it do what it likes to the thing (opening(), below).
//
//   open: opening({ len: 2, start(s, g) {}, play(s, t, dt, g) {} }),
//
// And the shot that comes home to it. The hero gets back into its picture, the lock drops shut on it, and the
// last frame of the film is the first one again, so that nobody can see where it goes round (closing(), at the end).
//
//   end: closing({ len: 2, home: 0.4, lock: 0.8, play(s, t, dt, g) {} }),
//
// `node tools/roster.mjs` makes the grid as a picture.

import * as THREE from 'three';
import { CHARACTERS } from '../data.js';
import { glow } from '../gfx.js';
import { Backdrop } from './backdrop.js';
import { arc, clamp, ease, lerp, mix, mulberry32, span, wob, PI } from './kit.js';
import { mood, SPLASH } from './looks.js';
import { Layer, measure } from './type.js';

/**
 * The heroes whose Short is out, in the order they came out: add each one as it is posted. A film
 * shows in colour those that came before its own, so an old one made again still comes out right.
 */
export const RELEASED = ['kai', 'snik', 'jinwoo'];

/** What the card says. */
const ASK = "WHO'S NEXT?";
const HOW = 'COMMENT THE NEXT TRAILER!';

// each hero's picture: bg, bg2: the colours behind it (top, bottom); aim: how far over its neck the middle of the
// picture is (m); zoom; yaw: how far it is turned; look: its head [yaw, pitch, tilt]; pose, hands (actor.js); x: a nudge to one side (m)
export const PICTURES = {
  zip: { bg: 0x35d6cf, bg2: 0x117a9a },
  shank: { bg: 0xffc23a, bg2: 0xd8452a },
  jinwoo: { bg: 0xb06aff, bg2: 0x3a1696 },
  megumi: { bg: 0x7f9cff, bg2: 0x2a3a9c },
  scrawl: { bg: 0xffe27a, bg2: 0xff9a3a },
  kai: { bg: 0xff7fa8, bg2: 0xff5a4a },
  snik: { bg: 0xffb63a, bg2: 0xe0561e, zoom: 0.56, aim: -0.3 },
  aaron: { bg: 0x7fd0f0, bg2: 0x2f7fb8 },
  coil: { bg: 0xffd84a, bg2: 0xe88a1a },
  hush: { bg: 0xe0486a, bg2: 0x5a1238 },
  bobbin: { bg: 0xa8c0ff, bg2: 0x4a58c0 },
  ruckus: { bg: 0x8fe08a, bg2: 0x2a8a6a },
  dusty: { bg: 0xffa04a, bg2: 0x8a3a6a },
};
const PLAIN = { aim: 0.12, zoom: 0.84, yaw: 0.3, look: [-0.12, 0, 0], x: 0 };

// the layout, in the lettering's units (type.js): 100 to the height, (0, 0) in the middle
const ROWS = [2, 3, 3, 3, 2];
const W = 15.4; // a picture's width and height, and how far it is from one to the next
const H = 10.3;
const DX = 16.6;
const DY = 11.2;
const TOP = 19.9; // the middle of the first row
const STRIP = 2.9; // the band a name is on
const LEAN = 0.1; // how far everything slants
const ROOM = 1.5; // how far the others stand back from the frill
const CLEAR = 0.3; // the least there is between two rows when somebody has pushed a picture about (opening(): g.dip)

const UNIT = 0.1; // metres to one of those units, at the front row
const FOV = 10;
const DEEP = 3; // each row stands this much further off than the one under it (m), so that no one's legs hang into the picture below
const FAR = (50 * UNIT) / (1.7 * Math.tan((FOV * PI) / 360)); // where the lens is (director.js: Lens.apply opens it 1.7 times)
const HIGH = 400;

const LIGHT = mood(SPLASH, { hemi: { intensity: 1.9 }, sun: { intensity: 4.4 } });
const NIGHT = 0x0b0d1c;
const GOLD = [0xfff3b0, 0xffd04a, 0xf0a01c, 0xa85a08];

/** Which heroes are in colour in the film of hero `own` (with none: as things are now). */
export function outBy(own) {
  const i = RELEASED.indexOf(own);
  return new Set(own ? [...(i < 0 ? RELEASED : RELEASED.slice(0, i)), own] : RELEASED);
}

/** Every hero's place in the grid: { ch, x, y, row }. */
export function places() {
  const list = [];
  let i = 0;
  ROWS.forEach((n, row) => {
    for (let k = 0; k < n && i < CHARACTERS.length; k++) list.push({ ch: CHARACTERS[i++], x: (k - (n - 1) / 2) * DX, y: TOP - row * DY, row });
  });
  if (i < CHARACTERS.length) throw new Error(`roster: ${CHARACTERS.length} heroes and room for ${i}: change ROWS`);
  return list;
}

/** A slanted box round (x, y), `grow` units larger on every side. */
const box = (x, y, w, h, grow = 0) => {
  const a = w / 2 + grow;
  const b = h / 2 + grow;
  const s = b * LEAN;
  return [x - a - s, y - b, x + a - s, y - b, x + a + s, y + b, x - a + s, y + b];
};

/** The hero's own colours, or shades of grey with nothing alight. */
function tint(actor, grey) {
  for (const g of [actor.pm.group, actor.pm.loose])
    g.traverse((o) => {
      const { color, aGlow } = (o.isMesh && o.geometry.attributes) || {};
      if (!color) return;
      const was = o.userData.hues || (o.userData.hues = { color: color.array.slice(), glow: aGlow && aGlow.array.slice() });
      if (grey) {
        for (let i = 0; i < color.count; i++) {
          const l = 0.035 + 0.75 * (0.3 * color.getX(i) + 0.59 * color.getY(i) + 0.11 * color.getZ(i));
          color.setXYZ(i, l * 0.94, l * 0.98, l * 1.12);
        }
        if (aGlow) aGlow.array.fill(0);
      } else {
        color.array.set(was.color);
        if (aGlow) aGlow.array.set(was.glow);
      }
      color.needsUpdate = true;
      if (aGlow) aGlow.needsUpdate = true;
    });
}

/** What is behind a hero in its picture. */
function panel(s) {
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  const mesh = s.prop(new THREE.Mesh(g, glow({ key: 'rosterpanel', power: 1, fog: false })));
  const c = new THREE.Color();
  mesh.paint = (top, bottom) => {
    for (let i = 0; i < 4; i++) {
      c.set(i < 2 ? top : bottom);
      g.attributes.color.setXYZ(i, c.r, c.g, c.b);
    }
    g.attributes.color.needsUpdate = true;
  };
  return mesh;
}

/** A padlock `size` high round (0, 0), for L.at. `open`: how far its bow has sprung. */
function padlock(L, size, alpha, open = 0) {
  const k = size / 10;
  const bow = [];
  const inner = [];
  for (let i = 0; i <= 14; i++) {
    const a = PI * (i / 14);
    bow.push(Math.cos(a) * 3.1 * k, (1.9 + Math.sin(a) * 3.1) * k);
    inner.push(Math.cos(a) * 1.75 * k, (1.9 + Math.sin(a) * 1.75) * k);
  }
  const shape = [3.1 * k, 0.6 * k, ...bow, -3.1 * k, 0.6 * k, -1.75 * k, 0.6 * k];
  for (let i = inner.length - 2; i >= 0; i -= 2) shape.push(inner[i], inner[i + 1]);
  shape.push(1.75 * k, 0.6 * k);
  const line = { line: NIGHT, lineW: 0.32 };
  L.at(open * 1.2 * k, open * 2.4 * k, { rot: -open * 0.5 }, () => L.poly(shape, 0xe8edf8, { alpha, ...line }));
  const [a, b, c] = [4.2 * k, 1.1 * k, 5 * k];
  // the keyhole goes right through
  const hole = [];
  for (let i = 0; i <= 12; i++) {
    const q = -0.9 + (i / 12) * (PI + 1.8);
    hole.push(Math.cos(q) * 1.05 * k, -1.5 * k + Math.sin(q) * 1.05 * k);
  }
  hole.push(-0.95 * k, -3.6 * k, 0.95 * k, -3.6 * k);
  L.shape([[-a + b, -c, a - b, -c, a, -c + b, a, 0.6 * k - b, a - b, 0.6 * k, -a + b, 0.6 * k, -a, 0.6 * k - b, -a, -c + b], hole], 0xf4f7ff, { alpha, to: 0xb8c2da, ...line });
}

/** The gold frill round the hero's own picture: `k` (0..1) of the way out, `t` moves the light on it. */
function frill(L, x, y, w, h, k, t) {
  if (k <= 0) return;
  const out = 1.15 * k;
  const p = box(x, y, w, h, 0.55);
  const at = [];
  for (let e = 0; e < 4; e++) {
    const [x0, y0, x1, y1] = [p[e * 2], p[e * 2 + 1], p[(e * 2 + 2) % 8], p[(e * 2 + 3) % 8]];
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 1.75);
    for (let i = 0; i < n; i++) at.push([lerp(x0, x1, i / n), lerp(y0, y1, i / n), !i]);
  }
  // a dark edge, a ruffle of round folds in two golds, and a bead at the root of each fold
  for (const [px, py, corner] of at) L.circle(px, py, out * (corner ? 1.75 : 1.3) + 0.35, NIGHT);
  at.forEach(([px, py, corner], i) => {
    const shine = Math.max(0, Math.sin(t * 5 - (i / at.length) * PI * 4)) ** 6;
    L.circle(px, py, out * (corner ? 1.75 : 1.3), mix(i % 2 ? GOLD[1] : GOLD[2], 0xffffff, shine * 0.8));
    L.circle(px, py, out * (corner ? 1.05 : 0.72), mix(i % 2 ? GOLD[2] : GOLD[3], GOLD[0], shine));
  });
  L.shape([box(x, y, w, h, 0.95 * k), box(x, y, w, h, -0.1)], GOLD[2], { to: GOLD[0], line: NIGHT, lineW: 0.16 });
  L.shape([box(x, y, w, h, 0.5 * k), box(x, y, w, h, 0.22 * k)], GOLD[3]);
  for (const [px, py, corner] of at) if (corner) L.star(px, py, 1.5 * out, 0.62 * out, 4, 0xffffff, { turn: t * 1.2, line: GOLD[3], lineW: 0.16 });
}

/** The lock on the hero's own picture, going (`at`: when it bursts): it flies off in pieces, and light comes from behind it. */
function burstOf(L, c, t, at) {
  const q = span(t, at, at + 0.55);
  if (q < 1) {
    L.at(c.x, c.y + 1.5 + q * 5 - q * q * 26, { rot: q * 2.4, scale: 1 + q * 0.6 }, () => padlock(L, 8.4, 0.95 * (1 - q * q), 1));
    const r = mulberry32(5);
    for (let i = 0; i < 18; i++) {
      const a = r() * PI * 2;
      const d = (4 + r() * 16) * ease.out3(q);
      L.star(c.x + Math.cos(a) * d * 1.2, c.y + Math.sin(a) * d, (0.6 + r() * 1.1) * (1 - q), 0.3 * (1 - q), 4, i % 3 ? GOLD[1] : 0xffffff, { turn: a });
    }
  }
  L.poly(box(c.x, c.y, c.w, c.h), 0xffffff, { alpha: 0.9 * (1 - ease.out(span(t, at, at + 0.22))), fan: true });
}

/** The same without a sound, for one who has picked it: `since` seconds ago its bow sprang, and it hangs there a moment and drops. */
function dropOf(L, c, since) {
  const fall = Math.max(0, since - 0.12);
  if (fall < 0.7) L.at(c.x, c.y + STRIP * 0.46 - 130 * fall * fall, { rot: -fall * 1.8 }, () => padlock(L, LOCK, 0.95, ease.out(span(since, 0, 0.07))));
}

/** Everyone in the grid of hero `own` (or nobody's), with those in `out` in colour: what the card and the opening are both made of. */
function gridOf(s, film, own, out) {
  const cells = places();
  cells.forEach((c, at) => {
    c.at = at;
    c.id = c.ch.id;
    c.own = c.id === own;
    c.home = [c.x, c.y];
    c.pic = { ...PLAIN, ...PICTURES[c.id] };
    c.locked = !out.has(c.id);
    c.actor = c.id === film.id ? s.star : s.actor(c.id);
    c.actor.pm.fx = null; // no smoke and sparks: they are for the hero's own film
    c.panel = panel(s);
    c.name = c.ch.name.toUpperCase();
  });
  const mine = cells.find((c) => c.own);

  /** The hero of a cell put where its picture is. */
  const stand = (c, big) => {
    const back = (ROWS.length - 1 - c.row) * DEEP;
    const k = ((FAR + back) / FAR) * UNIT;
    const { pic, actor, panel: p } = c;
    const z = (k / UNIT) * pic.zoom * big;
    actor.scale = z;
    actor.pos.set(c.x * k + pic.x * z, HIGH + (c.y + STRIP * 0.5) * k - (c.neck + pic.aim) * z, -back);
    const gap = c.own ? 1.2 : 1.4 + (c.at % 2) * 0.1; // (the hero's own is larger, and in front of those beside it)
    const q = k + (gap / FAR) * UNIT;
    p.position.set(c.x * q, HIGH + c.y * q, -back - gap);
    p.scale.set((DX + 0.4) * q * big, (H + 0.6) * q * big, 1);
  };

  /** Pictures pushed down take those under them along: the board is cut in one piece, and holes that ran into each other would spoil it. */
  const shove = () => {
    for (const c of cells) if (c.dip) c.y -= Math.max(c.dip, CLEAR - (DY - H)); // (one springing back stops short of the row over it)
    for (const c of cells)
      for (const q of cells) if (q.row === c.row + 1 && Math.abs(q.x - c.x) < (q.w + c.w) / 2 + 2) q.y = Math.min(q.y, c.y - (c.h + q.h) / 2 - CLEAR);
  };

  return {
    cells,
    mine,
    stand,

    /** The cut to it. `burst`: the hero's own lock has already gone. `more`: whoever else is in the shot. */
    start(burst, ...more) {
      s.scenery(false);
      s.light(LIGHT);
      s.sunFrom(34, 0.7);
      s.only(cells.map((c) => c.actor), cells.map((c) => c.panel), ...more);
      s.bars = 0;
      s.speed = 0;
      for (const c of cells) {
        const a = c.actor;
        a.place(0, 0, c.pic.yaw, HIGH);
        a.auto = false;
        a.state = 'RUN';
        a.outline(0.16);
        a.pose(c.pic.pose || {}, 1, 40, { hands: !!c.pic.hands });
        for (const k in c.pic.hands) Array.isArray(c.pic.hands[k]) ? a.hand(k, c.pic.hands[k]) : a.hand(k, c.pic.hands[k].at, c.pic.hands[k]);
        a.look(...c.pic.look);
        a.scale = 1;
        a.settle(0.5);
        a.rig.head.updateWorldMatrix(true, false);
        c.neck = a.rig.head.matrixWorld.elements[13] - HIGH;
        stand(c, 1);
        a.prev.copy(a.pos);
        const grey = c.locked || (c.own && !burst);
        tint(a, grey);
        grey ? c.panel.paint(0x5c6484, 0x2c3150) : c.panel.paint(c.pic.bg, c.pic.bg2);
      }
      s.cam.trauma = 0; // a shaken lens would move the pictures and not the board they are in: play() moves both
    },

    /** Everyone in their places, the hero's own picture `pop` (0..1, and a little over) of the way out: the others make room for the frill. */
    arrange(pop) {
      const grow = 1 + 0.07 * pop;
      for (const c of cells) {
        c.x = c.home[0] + (mine && c.row === mine.row ? Math.sign(c.home[0] - mine.home[0]) * ROOM * 0.55 * pop : 0);
        c.y = c.home[1] + (mine ? Math.sign(mine.row - c.row) * ROOM * pop : 0);
        c.w = W * (c.own ? grow : 1);
        c.h = H * (c.own ? grow : 1);
      }
      if (cells.some((c) => c.dip)) shove();
      for (const c of cells) stand(c, c.own ? grow : 1);
    },

    /** The board itself on layer `L`, with a hole for each picture; `drift` moves the stripes on it. It goes up and down as far as `high`. */
    board(L, w, drift, high = 58) {
      const far = [-w - 8, -high, w + 8, -high, w + 8, high, -w - 8, high];
      L.shape([far, ...cells.map((c) => box(c.x, c.y, c.w, c.h))], 0x2b1766, { to: 0x101436 });
      const seam = (y0, y1) => {
        for (let i = -7; i < 8; i++) {
          const x = i * 9 + (drift % 9);
          L.poly([x, y0, x + 4.5, y0, x + 4.5 + (y1 - y0) * 0.35, y1, x + (y1 - y0) * 0.35, y1], 0xffffff, { alpha: 0.05, fan: true });
        }
      };
      seam(TOP + DY / 2, high);
      seam(-high, TOP - (ROWS.length - 0.5) * DY - 2);
    },

    /** What is over one picture: grey and a lock, or a coloured edge; and the name. o: { chosen: the marker is on it, jolt: how far the lock is turned, size: how big the lock is, plain: how plainly it is seen, open: how far its bow has sprung }. */
    cell(L, c, locked, { chosen = false, jolt = 0, size: lock = 6.6, plain = chosen ? 0.8 : 0.44, open = 0 } = {}) {
      const hue = c.own ? GOLD[1] : locked ? 0x59607e : mix(c.pic.bg, 0xffffff, 0.25);
      const window = box(c.x, c.y, c.w, c.h);
      if (locked) L.poly(window, NIGHT, { alpha: chosen ? 0.05 : 0.3, fan: true });
      const sy = c.y - c.h / 2;
      const strip = STRIP * (c.h / H);
      const lx = (y) => (y - c.y) * LEAN;
      const band = [c.x - c.w / 2 + lx(sy), sy, c.x + c.w / 2 + lx(sy), sy, c.x + c.w / 2 + lx(sy + strip), sy + strip, c.x - c.w / 2 + lx(sy + strip), sy + strip];
      L.poly(band, c.own && !locked ? 0x3a1696 : NIGHT, { alpha: locked ? 0.86 : 0.94, fan: true });
      L.shape([box(c.x, c.y, c.w, c.h, 0.26), box(c.x, c.y, c.w, c.h, -0.16)], chosen ? 0xffffff : hue);
      if (locked) L.at(c.x, c.y + strip * 0.46, { rot: jolt }, () => padlock(L, lock, plain, open));
      const size = Math.min(2 * (c.h / H), ((c.w - 1.6) / measure(c.name, 10, 0.5)) * 10);
      L.text(c.name, c.x + lx(sy + strip / 2), sy + (strip - size) / 2 + 0.05, size, c.own && !locked ? GOLD[0] : locked && !chosen ? 0xc8cfe4 : 0xffffff, { align: 'center', track: 0.5 });
    },
  };
}

/** What to do about it, on a gold ribbon with its middle at (0, y): it comes in from the left, `k` (0..1) of the way. */
function ribbon(L, text, y, k) {
  L.at((1 - k) * -70, y, { rot: 0.03, skew: 0.12 }, () => {
    const size = 2.45;
    const w = measure(text, size, 0.55) + 4;
    L.rect(-w / 2 + 0.35, -2.75, w, 4.9, NIGHT);
    L.rect(-w / 2, -2.3, w, 4.9, GOLD[2], { to: GOLD[1] });
    L.text(text, 0, -size / 2 + 0.15, size, NIGHT, { align: 'center', track: 0.55 });
  });
}

/** The card. o: { len: seconds, still: true for a picture of it once everything has come to rest, out: ids in colour (outBy) }. */
export function roster(o = {}) {
  return (s, film) => {
    const own = o.still && !o.own ? '' : film.id;
    const len = o.len || 3.2;
    const grid = gridOf(s, film, own, o.out || outBy(own));
    const { cells, mine } = grid;
    const shut = cells.filter((c) => c.locked);

    // where the marker goes, and when: quick at first, then slower and slower
    const hops = [];
    if (!o.still && shut.length > 1) {
      const rnd = mulberry32(film.id.length * 97 + film.id.charCodeAt(0));
      const beat = s.score ? s.score.beat : 60 / (film.bpm || 120);
      let last = null;
      for (let at = 1.2, i = 0; at < len - 0.12; i++) {
        let c;
        do c = shut[Math.floor(rnd() * shut.length)];
        while (c === last);
        hops.push([at, (last = c)]);
        at += beat * (i < 4 ? 0.25 : i < 8 ? 0.5 : 1);
      }
    }
    const BURST = 0.4; // when the lock goes
    let done = 0;
    let burst = false;

    return {
      secs: len,
      splash: true,
      roster: true,
      start() {
        done = 0;
        burst = !!o.still;
        grid.start(burst);
      },
      play(_, time) {
        const t = o.still ? 60 : time;
        const L = s.ink;
        if (mine && !burst && t >= BURST) {
          burst = true;
          tint(mine.actor, false);
          mine.panel.paint(mine.pic.bg, mine.pic.bg2);
          s.sfx('chest', 0.9, 1.2).hit('anvil', 0.8, 1.5).hit('crash', 0.6, 1.2);
        }

        // ---- the lens; at the very end it falls toward the hero's own picture, into the film's first frame
        const dive = o.still || !mine ? 0 : ease.in3(span(t, len - 0.24, len));
        const zoom = 1 + dive * 0.9;
        const jolt = o.still ? 0 : 0.8 * Math.exp(-t * 9) + (t < BURST ? 0 : 1.1 * Math.exp((BURST - t) * 9));
        const [ox, oy] = [mine ? mine.x * (1 - zoom) : 0, mine ? mine.y * (1 - zoom) : 0].map((v, i) => v + jolt * Math.sin(t * (41 + i * 6) + 1 + i * 4));
        aim(s, zoom, ox, oy);

        grid.arrange(mine ? ease.back(span(t, BURST, BURST + 0.26)) : 0);
        const now = hops.filter(([at]) => at <= t).length;
        while (done < now) {
          s.hit('tick', 1.1, 0.9 + 0.05 * (done % 4));
          s.hit('snap', 0.3, 1.4);
          done++;
        }
        const mark = now ? hops[now - 1] : null;

        L.at(ox, oy, { scale: zoom }, () => {
          grid.board(L, L.w, o.still ? 0 : t * 5);
          const cell = (c) => {
            const chosen = !!mark && mark[1] === c;
            const since = mark && chosen ? t - mark[0] : 9;
            grid.cell(L, c, c.locked || (c.own && !burst), {
              chosen,
              jolt: c.own ? wob(t, 11) * 0.22 * span(t, 0.08, 0.3) : Math.sin(since * 38) * 0.3 * Math.exp(-since * 9),
              size: 6.6 * (1 + (c.own ? 0.25 * span(t, 0.1, BURST) : 0.22 * arc(span(since, 0, 0.16)))),
            });
          };
          for (const c of cells) if (!c.own) cell(c);
          if (mark) {
            // the marker: a white frame that bounces as it lands
            const [at, c] = mark;
            const g = 0.45 + 0.9 * (1 - ease.out3(span(t, at, at + 0.14)));
            L.shape([box(c.x, c.y, W, H, g + 0.75), box(c.x, c.y, W, H, g)], 0xffffff, { line: NIGHT, lineW: 0.3 });
          }
          if (mine) {
            if (burst) frill(L, mine.x, mine.y, mine.w, mine.h, o.still ? 1 : ease.back(span(t, BURST, BURST + 0.3)), o.still ? 0.9 : t);
            cell(mine);
            if (burst && !o.still) burstOf(L, mine, t, BURST);
          }

          // ---- the game's name, under it all (a phone lays the video's title over it)
          L.at(0, -40.5, { rot: 0.03, skew: 0.12 }, () => {
            const size = 4.4;
            const w = measure('MEGALOCK', size, 0.8);
            L.at(-w / 2 - 1.2, 2.3, { scale: 1 }, () => padlock(L, 5.4, 0.9));
            L.text('MEGALOCK', 2.4, 0, size, 0xffffff, { align: 'center', track: 0.8, to: 0xb9a6ff, line: NIGHT, lineW: 0.45 });
          });

          // ---- the question, and what to do about it
          const type = { align: 'center', track: 0.5 };
          const q = o.still ? 1 : ease.back(span(t, 0.02, 0.24));
          const beat = o.still ? 0 : Math.max(0, Math.sin(t * PI * 2 * ((film.bpm || 120) / 120))) ** 4;
          if (q > 0)
            L.at(0, 36.8, { scale: lerp(1.12, 1, q) * (1 + beat * 0.03), rot: 0.03, skew: 0.12 }, () => {
              const size = 5.7;
              L.text(ASK, 0.35, -size / 2 - 0.5, size, NIGHT, { ...type, line: NIGHT, lineW: 0.75 });
              L.text(ASK, 0, -size / 2, size, 0xffffff, { ...type, to: 0xd8c8ff, line: NIGHT, lineW: 0.6 });
            });
          const b = o.still ? 1 : ease.out5(span(t, 0.14, 0.42));
          if (b > 0) ribbon(L, HOW, 30.2, b);
        });
      },
    };
  };
}

/** The lens on the grid, `zoom` times as close, with the picture moved (ox, oy) units. */
function aim(s, zoom, ox, oy) {
  const lens = (Math.atan(Math.tan((FOV * PI) / 360) / zoom) * 360) / PI;
  s.cam.set([0, HIGH, FAR], [0, HIGH, 0], lens, 0);
  s.cam.shift(ox / s.ink.w / 2, oy / 100);
}

// ------------------------------------------------------------------ the grid to open on

const NEAR = 1.3; // how far in front of the pictures the board stands (m), clear of anything they hold out
const FRONT = 3; // and how far in front of them whoever is out of theirs is

/**
 * Flat artwork that stands in the scene, where s.ink is always in front of everyone and s.back always
 * behind: a layer (type.js) cut into a mesh, `unit` metres to one of its units.
 */
class Hoarding extends Backdrop {
  constructor(layer, unit) {
    super(layer);
    this.unit = unit;
    this.mesh.material.dispose();
    this.mesh.material = glow({ key: 'rosterboard', power: 1, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh.renderOrder = -1; // before the sparks and the other things that can be seen through
    delete this.mesh.userData.layer;
  }

  bind() {
    const g = this.mesh.geometry;
    g.dispose();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const hue = new THREE.BufferAttribute(this.col, 4);
    g.setAttribute('color', hue); // what its material reads
    g.setAttribute('aColor', hue); // and what update() knows it by
  }

  vert(x, y, c, a) {
    // in the scene colours are mixed as light is, which makes a thin white thicker and a thin black thinner than on the page
    const k = a < 1 ? Math.sqrt(Math.min(1, Math.max(c[0], c[1], c[2]))) : 0;
    super.vert(x * this.unit * this.layer.w, y * this.unit * 50, c, a < 1 ? lerp(1 - (1 - a) ** 2.2, a ** 1.9, k) : 1);
  }

  /** This frame's shapes, seen through the grade the film has now. */
  update(s) {
    const was = this.n;
    super.update(s.stage.post.hdr === false ? { ...s.grade, saturation: 1, contrast: 1, tint: [1, 1, 1] } : s.grade);
    this.pos.fill(0, this.n * 3, Math.max(this.n, was) * 3);
    this.mesh.visible = true;
  }
}

const DRIFT = 5; // how fast the stripes on the board go by
const LOCK = 6.6 * 1.15; // how big the lock is on the hero's own picture
const boards = new WeakMap(); // the board of each showing of a film: the shot it opens on and the one it comes home to share it

/** The grid stood up as a set, for opening() and closing(): the board, everyone in it, and `g`, which is what a film is given to work it with. */
function boardOf(s, film, out) {
  if (boards.has(s)) return boards.get(s);
  const grid = gridOf(s, film, film.id, out || outBy(film.id));
  const { cells, mine } = grid;
  const layer = new Layer();
  const wall = new Hoarding(layer, ((FAR - NEAR) / FAR) * UNIT);
  s.prop(wall.mesh).position.set(0, HIGH, NEAR);
  let eyes = null;
  const g = {
    free: false,
    zoom: 1,
    x: 0,
    y: 0,
    cell: (id) => cells.find((c) => c.id === id),
    stand(who, x, y, k = 1) {
      const u = ((FAR - FRONT) / FAR) * UNIT;
      who.scale = k;
      who.pos.set(x * u, HIGH + y * u, FRONT);
    },
    spot(x, y, near = 0) {
      const z = lerp(FRONT, FAR, near);
      const unit = ((FAR - z) / FAR) * UNIT;
      return { at: [x * unit, HIGH + y * unit, z], unit };
    },
    dip(id, d) {
      g.cell(id).dip = d;
    },
    watch(x, y) {
      eyes = [x, y];
    },
    turn(id, yaw, pitch = 0) {
      g.cell(id).turn = [yaw, pitch];
    },
    over: (L, fn) => L.at(g.x, g.y, { scale: g.zoom }, fn),
  };
  const board = {
    grid,
    layer,
    mine,
    g,
    /** Where everybody's picture is on the screen now: for tools/lib/filmcheck.mjs. */
    view: () => cells.map((c) => ({ id: c.id, row: c.row, x: c.x * g.zoom + g.x, y: c.y * g.zoom + g.y, w: c.w * g.zoom, h: c.h * g.zoom })),
    level() {
      for (const c of cells) c.dip = c.turn = 0;
    },
    /** The cut to it. `lit`: the hero's own picture is in colour. `free`: and the hero is out of it. */
    start(lit, free, others) {
      board.level();
      Object.assign(g, { free, zoom: 1, x: 0, y: 0 });
      eyes = null;
      grid.start(lit, s.hero, wall.mesh, others);
    },
    /** The hero's own picture put in colour, or back to grey. */
    paint(lit) {
      tint(mine.actor, !lit);
      lit ? mine.panel.paint(mine.pic.bg, mine.pic.bg2) : mine.panel.paint(0x5c6484, 0x2c3150);
    },
    place(pop) {
      grid.arrange(pop);
      mine.actor.visible = !g.free;
      s.hero.visible = g.free;
      for (const c of cells) {
        const [yaw, pitch, tilt] = c.pic.look;
        const [dx, dy] = eyes ? [eyes[0] - c.x, eyes[1] - c.y] : [0, 0];
        if (c.turn) c.actor.look(yaw + c.turn[0], pitch + c.turn[1], tilt);
        else c.actor.look(yaw + clamp(dx * 0.04, -0.75, 0.75), pitch - clamp(dy * 0.03, -0.4, 0.5), tilt);
      }
    },
    /** The board drawn, `t` seconds from where the film goes round, with `own(L)` for the hero's own picture. `jolt`: how hard it has been shaken, in units. */
    draw(t, pop, jolt, own) {
      aim(s, g.zoom, g.x + jolt * Math.sin(t * 41 + 1), g.y + jolt * Math.sin(t * 47 + 5));
      board.place(pop);
      layer.w = s.ink.w;
      layer.clear();
      grid.board(layer, layer.w, t * DRIFT, 130); // (the lens may climb)
      for (const c of cells) if (!c.own) grid.cell(layer, c, c.locked);
      own(layer);
      wall.update(s);
    },
  };
  boards.set(s, board);
  return board;
}

/**
 * The shot a film opens on: the grid. o: { len: seconds, unlock: when the hero's lock bursts (s), rattle: false for a lock
 * that hangs still until then, quiet: true for one that is picked (it springs open and drops, with no flash and no noise), with: [props and creatures of the film's own], out: ids in colour (outBy), start(s, g),
 * play(s, t, dt, g), cues: as any shot's }.
 *
 * With `unlock`, the hero starts grey and locked up like the others. The lock rattles and bursts, a gold frill
 * springs out, and there the hero is in colour, until the film sets `g.free`: then its picture is empty, and s.hero
 * is out in front of the board. Without, all that has just happened and s.hero is out from the first frame.
 * The rest is the film's to say, in play(), with `g`:
 *
 *   g.free                 whether the hero is out of its picture yet
 *   g.cell(id)             a hero's picture: { x, y, w, h } on the board now, in the lettering's units (of a hundredth of
 *                          the screen's height), its middle at (x, y)
 *   g.stand(who, x, y, k)  put a figure in front of the board, its feet at (x, y), `k` times as large as life (1 is 24 units for a tall hero)
 *   g.spot(x, y, near)     a place in front of the board, for a prop: { at: [x, y, z] in the scene, unit: metres to one of
 *                          the board's units there }. `near` is how far it is on the way to the lens: 0 where a hero stands, 1 at the glass
 *   g.dip(id, d)           push a picture `d` units down, for this frame, and those under it if they are in its way
 *   g.watch(x, y)          everybody turns their head to look there
 *   g.turn(id, yaw, pitch) but for this one, for this frame, who turns it as you say
 *   g.zoom, g.x, g.y       how close the lens is (1: all of it is in the picture), and where the picture is moved to
 *   g.over(L, fn)          draw on layer `L` in the board's own units, wherever the lens is: for what is in front of the hero
 *
 * It says what the film is about in a few large words (the film's to draw, on s.ink, from the first frame), and
 * does not ask who is next: the film does that later on, with ask().
 */
export function opening(o = {}) {
  return (s, film) => {
    const board = boardOf(s, film, o.out);
    const { grid, mine, g } = board;
    const at = o.unlock === undefined ? -0.13 : o.unlock; // when the lock goes
    const early = at < 0; // before the film began
    let burst = true;
    const pop = (t) => (early ? 1 : ease.back(span(t, at, at + 0.26)));
    return {
      secs: o.len || 2,
      opening: true,
      cues: o.cues,
      view: board.view,
      start() {
        burst = early;
        board.start(burst, early, o.with || []);
        board.place(pop(9)); // (so that g.cell says where they come to rest)
        if (o.start) o.start(s, g);
        board.place(pop(0));
      },
      play(_, t, dt) {
        board.level();
        if (!burst && t >= at) {
          burst = true;
          board.paint(true);
          if (o.quiet) s.sfx('latch', 0.7, 1.5);
          else s.sfx('chest', 0.9, 1.2).hit('anvil', 0.8, 1.5).hit('crash', 0.6, 1.2);
        }
        if (o.play) o.play(s, t, dt, g);
        board.draw(t, pop(t), early || !burst || o.quiet ? 0 : 1.1 * Math.exp((at - t) * 9), (L) => {
          if (burst) frill(L, mine.x, mine.y, mine.w, mine.h, early ? 1 : ease.back(span(t, at, at + 0.3)), t);
          // the lock on it shakes, harder and harder, and swells
          const strain = early || o.rattle === false ? 0 : span(t, 0, at);
          grid.cell(L, mine, !burst, { jolt: o.rattle === false ? 0 : Math.sin(t * 62) * lerp(0.12, 0.34, strain), size: LOCK + 6.6 * 0.4 * strain });
          if (burst) o.quiet ? dropOf(L, mine, t - at) : burstOf(L, mine, t, at);
        });
      },
    };
  };
}

/**
 * The shot that comes home to the grid a film opened on (opening(), with `unlock`), so that its last frame is its
 * first. o: { len: seconds, home: when the hero is back in its picture (s), lock: when the lock drops shut on it (s),
 * quiet: true for a hero who hangs the lock back up and shuts it, with, start(s, g), play(s, t, dt, g), cues: as for
 * opening(), and the same `g` }.
 *
 * Until `home` the picture is empty and s.hero is out in front of the board, for the film to put back. Then the hero
 * is in it, in colour; a lock comes down, the gold frill folds away, and it is as grey as it was. By the end the
 * film's own things have to be where they are in the first frame: g.zoom, g.x and g.y, where everybody looks, the
 * words. The way to be sure of that is one function that draws them, `t` seconds from the join: the opening calls it
 * with `t` and this with `t - len`. (tools/lib/filmcheck.mjs lays the two frames one on the other.)
 */
export function closing(o = {}) {
  return (s, film) => {
    const board = boardOf(s, film, o.out);
    const { grid, mine, g } = board;
    const { len = 2, home = 0.4, lock = 0.9 } = o;
    let shut = false;
    return {
      secs: len,
      closing: true,
      cues: o.cues,
      view: board.view,
      start() {
        shut = false;
        board.start(true, true, o.with || []);
        board.place(1);
        if (o.start) o.start(s, g);
        board.place(1);
      },
      play(_, t, dt) {
        board.level();
        g.free = t < home;
        if (!shut && t >= lock) {
          shut = true;
          board.paint(false);
          if (o.quiet) s.sfx('latch', 0.9, 1.2);
          else s.sfx('latch', 1, 0.8).hit('anvil', 0.9, 0.8).hit('stomp', 0.8);
        }
        if (o.play) o.play(s, t, dt, g);
        const since = t - lock;
        const out = 1 - ease.io(span(since, 0, 0.2)); // how far out the frill still is
        board.draw(t - len, out, shut && !o.quiet ? 0.9 * Math.exp(-since * 9) : 0, (L) => {
          if (out > 0) frill(L, mine.x, mine.y, mine.w, mine.h, out, t);
          const settle = ease.out(span(since, 0, 0.3));
          grid.cell(L, mine, shut, { jolt: (o.quiet ? 0.1 : 0.3) * Math.sin(since * 34) * Math.exp(-Math.max(0, since) * 8), size: lerp(o.quiet ? LOCK : 9.6, LOCK, settle), plain: lerp(0.95, 0.44, settle), open: 1 - span(since, 0, 0.05) });
          const fall = span(since, -0.2, 0);
          if (o.quiet) {
            if (!shut && t >= home) L.at(mine.x, mine.y + STRIP * 0.46, { rot: 0.35 * Math.cos((t - home) * 13) * Math.exp((home - t) * 5) }, () => padlock(L, LOCK, 0.95, 1));
          } else if (!shut && fall > 0) L.at(mine.x, mine.y + 1.4 + 48 * (1 - ease.in(fall)), { rot: 0.5 * (1 - fall) }, () => padlock(L, 9.6, 0.95, 1));
        });
      },
    };
  };
}

/**
 * Ask who is next, in a film that has opened on the grid and so has no card to do it: the same gold ribbon,
 * its middle at `y`, over whatever is going on. Call it every frame, `since` seconds after it is to come in.
 */
export function ask(s, y, since, text = HOW) {
  if (since < 0) return;
  s.asked = [Math.min(s.T, s.asked ? s.asked[0] : s.T), s.T]; // from when to when: for tools/lib/filmcheck.mjs
  ribbon(s.ink, text, y, ease.out5(span(since, 0, 0.28)));
}
