// The films' lettering and flat artwork. Letters are polygons cut here, not a font file, so they
// look the same on every machine and in the node previews (tools/film.mjs), and can be moved one by
// one. A Layer collects flat shapes for one frame; it is drawn either on the page's overlay canvas
// (in front of everything) or as a mesh behind the figures (director.js: `s.ink` and `s.back`).
//
// A layer's space: (0, 0) is the middle of the screen, y goes up, and the screen is 100 units tall
// whatever its shape. `L.w` is half its width, so x runs from -L.w to L.w (about 89 at 16:9).

// Capitals on a 10-high grid: [advance width, outline, holes...]; each outline is x,y pairs.
const G = {
  A: [6.8, [0, 0, 0, 7.6, 1.8, 10, 5, 10, 6.8, 7.6, 6.8, 0, 4.4, 0, 4.4, 2.6, 2.4, 2.6, 2.4, 0], [2.4, 4.8, 4.4, 4.8, 4.4, 7.1, 3.8, 7.8, 3, 7.8, 2.4, 7.1]],
  B: [6.8, [0, 0, 0, 10, 5.2, 10, 6.6, 8.7, 6.6, 6.2, 5.7, 5.15, 6.8, 4.1, 6.8, 1.4, 5.4, 0], [2.4, 6.1, 4.2, 6.1, 4.2, 7.9, 2.4, 7.9], [2.4, 2.1, 4.4, 2.1, 4.4, 4.1, 2.4, 4.1]],
  C: [6.6, [1.5, 0, 0, 1.5, 0, 8.5, 1.5, 10, 5.1, 10, 6.6, 8.5, 6.6, 6.5, 4.2, 6.5, 4.2, 7.8, 2.4, 7.8, 2.4, 2.2, 4.2, 2.2, 4.2, 3.5, 6.6, 3.5, 6.6, 1.5, 5.1, 0]],
  D: [6.8, [0, 0, 0, 10, 4.9, 10, 6.8, 8.1, 6.8, 1.9, 4.9, 0], [2.4, 2.2, 3.8, 2.2, 4.4, 2.8, 4.4, 7.2, 3.8, 7.8, 2.4, 7.8]],
  E: [6, [0, 0, 0, 10, 6, 10, 6, 7.8, 2.4, 7.8, 2.4, 6.1, 5.4, 6.1, 5.4, 4, 2.4, 4, 2.4, 2.2, 6, 2.2, 6, 0]],
  F: [6, [0, 0, 0, 10, 6, 10, 6, 7.8, 2.4, 7.8, 2.4, 5.9, 5.4, 5.9, 5.4, 3.7, 2.4, 3.7, 2.4, 0]],
  G: [6.8, [1.5, 0, 0, 1.5, 0, 8.5, 1.5, 10, 5.3, 10, 6.8, 8.5, 6.8, 6.8, 4.4, 6.8, 4.4, 7.8, 2.4, 7.8, 2.4, 2.2, 4.4, 2.2, 4.4, 3.5, 3.4, 3.5, 3.4, 5.5, 6.8, 5.5, 6.8, 1.5, 5.3, 0]],
  H: [6.8, [0, 0, 0, 10, 2.4, 10, 2.4, 6.1, 4.4, 6.1, 4.4, 10, 6.8, 10, 6.8, 0, 4.4, 0, 4.4, 3.9, 2.4, 3.9, 2.4, 0]],
  I: [2.4, [0, 0, 0, 10, 2.4, 10, 2.4, 0]],
  J: [6, [1.5, 0, 0, 1.5, 0, 3.7, 2.3, 3.7, 2.3, 2.2, 3.6, 2.2, 3.6, 10, 6, 10, 6, 1.5, 4.5, 0]],
  K: [7.1, [0, 0, 0, 10, 2.4, 10, 2.4, 6.7, 4.3, 10, 7, 10, 4.3, 5.2, 7.1, 0, 4.4, 0, 2.4, 3.8, 2.4, 0]],
  L: [5.8, [0, 0, 0, 10, 2.4, 10, 2.4, 2.2, 5.8, 2.2, 5.8, 0]],
  M: [8.6, [0, 0, 0, 10, 2.5, 10, 4.3, 6.5, 6.1, 10, 8.6, 10, 8.6, 0, 6.2, 0, 6.2, 5.4, 4.9, 2.9, 3.7, 2.9, 2.4, 5.4, 2.4, 0]],
  N: [7, [0, 0, 0, 10, 2.3, 10, 4.6, 5.1, 4.6, 10, 7, 10, 7, 0, 4.7, 0, 2.4, 4.9, 2.4, 0]],
  O: [6.8, [1.5, 0, 0, 1.5, 0, 8.5, 1.5, 10, 5.3, 10, 6.8, 8.5, 6.8, 1.5, 5.3, 0], [2.4, 2.8, 3, 2.2, 3.8, 2.2, 4.4, 2.8, 4.4, 7.2, 3.8, 7.8, 3, 7.8, 2.4, 7.2]],
  P: [6.8, [0, 0, 0, 10, 5.3, 10, 6.8, 8.5, 6.8, 5, 5.3, 3.5, 2.4, 3.5, 2.4, 0], [2.4, 5.6, 4, 5.6, 4.4, 6, 4.4, 7.5, 4, 7.9, 2.4, 7.9]],
  Q: [7, [1.5, 0, 0, 1.5, 0, 8.5, 1.5, 10, 5.3, 10, 6.8, 8.5, 6.8, 2, 7.4, 0.6, 5.8, -1, 4.9, 0], [2.4, 2.8, 3, 2.2, 3.8, 2.2, 4.4, 2.8, 4.4, 7.2, 3.8, 7.8, 3, 7.8, 2.4, 7.2]],
  R: [7, [0, 0, 0, 10, 5.3, 10, 6.8, 8.5, 6.8, 5.6, 5.6, 4.4, 7, 0, 4.5, 0, 3.3, 3.9, 2.4, 3.9, 2.4, 0], [2.4, 5.9, 4, 5.9, 4.4, 6.3, 4.4, 7.5, 4, 7.9, 2.4, 7.9]],
  S: [6.6, [0, 1.4, 1.4, 0, 5.2, 0, 6.6, 1.4, 6.6, 4.7, 5.2, 6.1, 2.4, 6.1, 2.4, 7.8, 4.2, 7.8, 4.2, 6.9, 6.5, 6.9, 6.5, 8.6, 5.1, 10, 1.4, 10, 0, 8.6, 0, 5.3, 1.4, 3.9, 4.2, 3.9, 4.2, 2.2, 2.3, 2.2, 2.3, 3.1, 0, 3.1]],
  T: [6.6, [2.1, 0, 2.1, 7.8, 0, 7.8, 0, 10, 6.6, 10, 6.6, 7.8, 4.5, 7.8, 4.5, 0]],
  U: [6.8, [1.5, 0, 0, 1.5, 0, 10, 2.4, 10, 2.4, 2.2, 4.4, 2.2, 4.4, 10, 6.8, 10, 6.8, 1.5, 5.3, 0]],
  V: [7.2, [2.3, 0, 0, 10, 2.5, 10, 3.6, 4, 4.7, 10, 7.2, 10, 4.9, 0]],
  W: [10, [1.5, 0, 0, 10, 2.4, 10, 3.1, 4.6, 4.1, 8.2, 5.9, 8.2, 6.9, 4.6, 7.6, 10, 10, 10, 8.5, 0, 6, 0, 5, 3.8, 4, 0]],
  X: [7.2, [0, 0, 2.2, 5.1, 0.1, 10, 2.7, 10, 3.6, 7.4, 4.5, 10, 7.1, 10, 5, 5.1, 7.2, 0, 4.6, 0, 3.6, 2.7, 2.6, 0]],
  Y: [7, [2.3, 0, 2.3, 3.9, 0, 10, 2.6, 10, 3.5, 6.6, 4.4, 10, 7, 10, 4.7, 3.9, 4.7, 0]],
  Z: [6.4, [0, 0, 0, 2.1, 3.6, 7.8, 0.2, 7.8, 0.2, 10, 6.4, 10, 6.4, 7.9, 2.8, 2.2, 6.4, 2.2, 6.4, 0]],
  0: [6.8, [1.5, 0, 0, 1.5, 0, 8.5, 1.5, 10, 5.3, 10, 6.8, 8.5, 6.8, 1.5, 5.3, 0], [2.4, 2.2, 4.4, 2.2, 4.4, 7.8, 2.4, 7.8]],
  1: [4, [1.6, 0, 1.6, 7.4, 0, 6.8, 0, 9, 2.2, 10, 4, 10, 4, 0]],
  2: [6.6, [0, 0, 0, 2.6, 4.2, 6.4, 4.2, 7.8, 2.4, 7.8, 2.4, 6.7, 0, 6.7, 0, 8.6, 1.4, 10, 5.2, 10, 6.6, 8.6, 6.6, 5.6, 2.9, 2.2, 6.6, 2.2, 6.6, 0]],
  3: [6.6, [0, 1.4, 1.4, 0, 5.2, 0, 6.6, 1.4, 6.6, 4.2, 5.7, 5.1, 6.5, 6, 6.5, 8.6, 5.1, 10, 1.4, 10, 0, 8.6, 0, 7, 2.3, 7, 2.3, 7.8, 4.1, 7.8, 4.1, 6.1, 2, 6.1, 2, 4.1, 4.2, 4.1, 4.2, 2.2, 2.3, 2.2, 2.3, 3, 0, 3]],
  4: [7, [3.9, 0, 3.9, 2, 0, 2, 0, 4.2, 3, 10, 5.5, 10, 2.6, 4.2, 3.9, 4.2, 3.9, 6, 6.2, 6, 6.2, 4.2, 7, 4.2, 7, 2, 6.2, 2, 6.2, 0]],
  5: [6.6, [0, 1.4, 1.4, 0, 5.2, 0, 6.6, 1.4, 6.6, 5, 5.2, 6.4, 2.4, 6.4, 2.4, 7.8, 6.2, 7.8, 6.2, 10, 0, 10, 0, 4.3, 4.2, 4.3, 4.2, 2.2, 2.3, 2.2, 2.3, 3, 0, 3]],
  6: [6.6, [1.4, 0, 0, 1.4, 0, 8.6, 1.4, 10, 5.1, 10, 6.5, 8.6, 6.5, 7, 4.2, 7, 4.2, 7.8, 2.4, 7.8, 2.4, 6.2, 5.2, 6.2, 6.6, 4.8, 6.6, 1.4, 5.2, 0], [2.4, 2.1, 4.2, 2.1, 4.2, 4.1, 2.4, 4.1]],
  7: [6.4, [1.4, 0, 3.8, 7.8, 0, 7.8, 0, 10, 6.4, 10, 6.4, 8, 3.9, 0]],
  8: [6.6, [1.4, 0, 0, 1.4, 0, 4.2, 0.9, 5.1, 0.1, 6, 0.1, 8.6, 1.5, 10, 5.1, 10, 6.5, 8.6, 6.5, 6, 5.7, 5.1, 6.6, 4.2, 6.6, 1.4, 5.2, 0], [2.4, 2.1, 4.2, 2.1, 4.2, 4.1, 2.4, 4.1], [2.4, 6.1, 4.2, 6.1, 4.2, 7.9, 2.4, 7.9]],
  9: [6.6, [5.2, 10, 6.6, 8.6, 6.6, 1.4, 5.2, 0, 1.5, 0, 0.1, 1.4, 0.1, 3, 2.4, 3, 2.4, 2.2, 4.2, 2.2, 4.2, 3.8, 1.4, 3.8, 0, 5.2, 0, 8.6, 1.4, 10], [4.2, 7.9, 2.4, 7.9, 2.4, 5.9, 4.2, 5.9]],
  '&': [7.8, [1.5, 0, 0, 1.5, 0, 4.1, 1.1, 5.2, 0.5, 6.1, 0.5, 8.6, 1.9, 10, 4.5, 10, 5.8, 8.7, 5.8, 6.7, 4.4, 5.3, 5.2, 4.2, 5.2, 5.1, 7.4, 5.1, 7.4, 3.7, 6.4, 2.4, 7.8, 0, 5.2, 0, 4.7, 0.7, 4, 0], [2.7, 6.7, 3.6, 6.7, 3.6, 8.1, 2.7, 8.1], [2.3, 2.1, 3.7, 2.1, 2.3, 4]],
  '!': [2.6, [0.4, 3.2, 0, 10, 2.6, 10, 2.2, 3.2], [0.1, 0, 0.1, 2.2, 2.5, 2.2, 2.5, 0]],
  '?': [6.2, [1.8, 3, 1.8, 5.2, 3.8, 6.4, 3.8, 7.8, 2.3, 7.8, 2.3, 6.8, 0, 6.8, 0, 8.6, 1.4, 10, 4.8, 10, 6.2, 8.6, 6.2, 5.6, 4.2, 4.3, 4.2, 3], [1.8, 0, 1.8, 2.2, 4.2, 2.2, 4.2, 0]],
  "'": [2, [0.2, 6.6, 0, 10, 2, 10, 1.5, 6.6]],
  '"': [4.6, [0.2, 6.6, 0, 10, 2, 10, 1.5, 6.6], [2.8, 6.6, 2.6, 10, 4.6, 10, 4.1, 6.6]],
  '.': [2.4, [0, 0, 0, 2.3, 2.4, 2.3, 2.4, 0]],
  ',': [2.4, [0, -1.6, 0.5, 0, 0, 0, 0, 2.3, 2.4, 2.3, 2.4, 0, 1.4, -1.6]],
  ':': [2.4, [0, 0.8, 0, 3.1, 2.4, 3.1, 2.4, 0.8], [0, 5.6, 0, 7.9, 2.4, 7.9, 2.4, 5.6]],
  '-': [4.4, [0, 3.9, 0, 6.1, 4.4, 6.1, 4.4, 3.9]],
  '+': [6, [1.9, 1.9, 1.9, 4, 0, 4, 0, 6.1, 1.9, 6.1, 1.9, 8.2, 4.1, 8.2, 4.1, 6.1, 6, 6.1, 6, 4, 4.1, 4, 4.1, 1.9]],
  '/': [5.4, [0, 0, 3.1, 10, 5.4, 10, 2.3, 0]],
  '*': [5, [1.8, 4.4, 1.8, 6, 0.4, 5.2, -0.4, 6.7, 1, 7.4, -0.4, 8.1, 0.4, 9.6, 1.8, 8.8, 1.8, 10.4, 3.4, 10.4, 3.4, 8.8, 4.8, 9.6, 5.6, 8.1, 4.2, 7.4, 5.6, 6.7, 4.8, 5.2, 3.4, 6, 3.4, 4.4]],
  ' ': [3.4],
};
const GAP = 0.95; // between letters

/** The letters the films can write (small letters are written as capitals). */
export const LETTERS = Object.keys(G).join('');

/** How wide `text` is, set `size` units high. */
export function measure(text, size = 10, track = 0) {
  let w = 0;
  for (const ch of String(text).toUpperCase()) w += (G[ch] || G['?'])[0] + GAP + track;
  return (Math.max(0, w - GAP - track) * size) / 10;
}

/**
 * `text` as shapes: one entry a letter, { ch, i, n, x, w, contours: [[x, y, ...], ...] }, laid out
 * from x = 0 on a baseline at y = 0, `size` units high. A film that wants letters of its own (to
 * scatter them, stand them up as meshes) starts here.
 */
export function letters(text, size = 10, track = 0) {
  const k = size / 10;
  const chars = [...String(text).toUpperCase()];
  const out = [];
  let x = 0;
  chars.forEach((ch, i) => {
    const g = G[ch] || G['?'];
    out.push({ ch, i, n: chars.length, x: x * k, w: g[0] * k, contours: g.slice(1).map((c) => c.map((v, j) => (j % 2 ? v * k : (v + x) * k))) });
    x += g[0] + GAP + track;
  });
  return out;
}

/**
 * Flat shapes for one frame, in the order they are painted. Colours are 0xrrggbb. Every shape takes
 * the same last argument, `o`: { alpha: 1, line: a colour to outline it in, lineW: how wide (units,
 * drawn outside the shape), to: a second colour it fades to, from bottom to top (in `s.back`, from top to bottom) }.
 */
export class Layer {
  constructor() {
    this.ops = [];
    this.w = 89;
    this.m = [1, 0, 0, 1, 0, 0]; // where shapes are put: x' = a x + c y + e, y' = b x + d y + f
    this.stack = [];
  }

  clear() {
    this.ops.length = 0;
    this.m = [1, 0, 0, 1, 0, 0];
    this.stack.length = 0;
  }

  /**
   * Draw what `fn` draws moved to (x, y), turned `rot` radians (+ is anticlockwise), scaled by `sx`
   * and `sy` and slanted `skew` (0.2 leans like an italic).
   */
  at(x, y, o, fn) {
    if (typeof o === 'function') [fn, o] = [o, {}];
    const { rot = 0, scale = 1, sx = scale, sy = scale, skew = 0 } = o || {};
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const n = [c * sx, s * sx, (c * skew - s) * sy, (s * skew + c) * sy, x, y];
    const m = this.m;
    this.stack.push(m);
    this.m = [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    fn(this);
    this.m = this.stack.pop();
    return this;
  }

  /** A shape from its outline and any holes: [[x, y, x, y, ...], ...]. */
  shape(contours, color, o = {}) {
    const alpha = o.alpha === undefined ? 1 : o.alpha;
    if (alpha <= 0.003) return this;
    const [a, b, c, d, e, f] = this.m;
    const k = Math.sqrt(Math.abs(a * d - b * c));
    const pts = contours.map((q) => {
      const out = new Array(q.length);
      for (let i = 0; i < q.length; i += 2) {
        out[i] = a * q[i] + c * q[i + 1] + e;
        out[i + 1] = b * q[i] + d * q[i + 1] + f;
      }
      return out;
    });
    // `fan`: known to be convex, so it can be cut into triangles without looking (director.js: Backdrop)
    this.ops.push({ pts, color, to: o.to === undefined ? null : o.to, alpha: Math.min(1, alpha), line: o.line === undefined ? null : o.line, lineW: (o.lineW || 0) * k, fan: !!o.fan });
    return this;
  }

  /** A polygon: x, y pairs. */
  poly(pts, color, o) {
    return this.shape([pts], color, o);
  }

  /** A rectangle from its bottom left corner. */
  rect(x, y, w, h, color, o) {
    return this.shape([[x, y, x + w, y, x + w, y + h, x, y + h]], color, { ...o, fan: true });
  }

  /** The whole screen. */
  fill(color, o) {
    return this.rect(-this.w - 1, -51, this.w * 2 + 2, 102, color, o);
  }

  circle(x, y, r, color, o) {
    return this.shape([ringOf(x, y, r)], color, { ...o, fan: true });
  }

  /** A band between two radii. */
  ring(x, y, r, inner, color, o) {
    return this.shape([ringOf(x, y, r), ringOf(x, y, inner)], color, o);
  }

  /** A star with `n` points. */
  star(x, y, r, inner, n, color, o = {}) {
    const p = [];
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2 + (o.turn || 0) + Math.PI / 2;
      const q = i % 2 ? inner : r;
      p.push(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    return this.shape([p], color, o);
  }

  /** A straight stroke `w` wide, narrowing to `w1` at its far end. */
  stroke(x0, y0, x1, y1, w, color, o = {}) {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / l) * 0.5;
    const ny = ((x1 - x0) / l) * 0.5;
    const e = o.w1 === undefined ? w : o.w1;
    return this.shape([[x0 + nx * w, y0 + ny * w, x1 + nx * e, y1 + ny * e, x1 - nx * e, y1 - ny * e, x0 - nx * w, y0 - ny * w]], color, { ...o, fan: true });
  }

  /**
   * Lettering, its baseline at y, `size` units high. o also takes: align ('left' (default),
   * 'center', 'right'), track (extra space between letters, in tenths of the height), and
   * `each(i, n)`, called for every letter, which can return { x, y, rot, scale, alpha, color } to
   * move it from its place (rot and scale about its middle) or null to leave it out.
   * Returns how wide it is.
   */
  text(str, x, y, size, color, o = {}) {
    const w = measure(str, size, o.track);
    const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
    // every outline goes down before any face, so a letter's line never cuts into the one before it
    const set = letters(str, size, o.track).filter((l) => l.contours.length);
    const put = (l, draw) => {
      const e = o.each ? o.each(l.i, l.n) : {};
      if (!e) return;
      const cx = l.x + l.w / 2;
      const cy = size / 2;
      const local = l.contours.map((c) => c.map((v, j) => (j % 2 ? v - cy : v - cx)));
      this.at(x0 + cx + (e.x || 0), y + cy + (e.y || 0), { rot: e.rot || 0, scale: e.scale === undefined ? 1 : e.scale }, () => draw(local, e));
    };
    const alphaOf = (e) => (o.alpha === undefined ? 1 : o.alpha) * (e.alpha === undefined ? 1 : e.alpha);
    if (o.lineW) for (const l of set) put(l, (c, e) => this.shape(c, o.line, { alpha: alphaOf(e), line: o.line, lineW: o.lineW }));
    for (const l of set) put(l, (c, e) => this.shape(c, e.color === undefined ? color : e.color, { alpha: alphaOf(e), to: o.to }));
    return w;
  }

  /**
   * Speed lines: thin wedges pointing in at (x, y) from the edge of the screen, leaving a clear
   * middle `clear` units across. Give a new `seed` every few frames to make them flicker.
   */
  rays(x, y, n, color, o = {}) {
    let s = (o.seed || 1) * 7919;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const far = this.w + 60;
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd()) / n) * Math.PI * 2;
      const r = (o.clear || 30) * (0.8 + rnd() * 0.9);
      const w = (o.width || 2.4) * (0.3 + rnd());
      const c = Math.cos(a);
      const q = Math.sin(a);
      this.shape([[x + c * r, y + q * r, x + c * far - q * w, y + q * far + c * w, x + c * far + q * w, y + q * far - c * w]], color, o);
    }
    return this;
  }
}

function ringOf(x, y, r) {
  const n = Math.max(10, Math.min(56, Math.round(8 + r * 1.6)));
  const p = [];
  for (let i = 0; i < n; i++) p.push(x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r);
  return p;
}

const css = (c, a) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

/**
 * Big letters struck on to layer `L`, their middle at (x, y), `since` seconds ago: they land large and
 * settle. (Before that, nothing.) `to`: the colour they fade to; `edge`: the one round them.
 */
export function shout(L, text, x, y, size, color, to, since = 9, rot = 0, edge = 0x07060f) {
  if (since < 0) return;
  const k = 1 + 0.22 * (1 - Math.min(1, since / 0.16)) ** 3;
  L.at(x, y, { scale: k, rot, skew: 0.1 }, () => {
    L.text(text, size * 0.05, -size / 2 - size * 0.07, size, edge, { align: 'center', track: 0.4, line: edge, lineW: size * 0.1 });
    L.text(text, 0, -size / 2, size, color, { align: 'center', track: 0.4, to, line: edge, lineW: size * 0.075 });
  });
}

/** 30000 -> '30,000' */
export const commas = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');

/** Paint a layer on a 2D canvas context `w` x `h` pixels. */
export function paint(ctx, layer, w, h) {
  const k = h / 100;
  for (const op of layer.ops) {
    ctx.beginPath();
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of op.pts) {
      for (let i = 0; i < p.length; i += 2) {
        const x = w / 2 + p[i] * k;
        const y = h / 2 - p[i + 1] * k;
        if (y < lo) lo = y;
        if (y > hi) hi = y;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
    }
    if (op.line !== null && op.lineW > 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = op.lineW * 2 * k;
      ctx.strokeStyle = css(op.line, op.alpha);
      ctx.stroke();
    }
    if (op.to !== null) {
      const g = ctx.createLinearGradient(0, hi, 0, lo);
      g.addColorStop(0, css(op.color, op.alpha));
      g.addColorStop(1, css(op.to, op.alpha));
      ctx.fillStyle = g;
    } else ctx.fillStyle = css(op.color, op.alpha);
    ctx.fill('evenodd');
  }
}
