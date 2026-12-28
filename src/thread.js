// Bobbin's thread (data.js: the `thread` stat; config.js: THREAD). Wherever she goes she pays out a
// line of thread behind her, stitched into the ground. Cross it, or come back close enough to touch
// it, and the loop she has drawn pulls tight: everything inside is hurt, dragged to the middle and
// bound for a moment, and the more there is in it the harder it all is hit. A loop that catches
// something gives her back part of a stamina bar, so drawing one pays for the next. The thread is
// spent on the loop, and the old end of it comes undone as she goes: it is only so long.
// Drawstring (abilities.js) closes whatever shape she has drawn so far by reeling her in to its
// far end. Pure logic but for drawThread: the game calls stepThread(g, dt) every frame of a run.

import { THREAD as T, MELEE } from './config.js';
import { clamp } from './util.js';

export const THREAD_COLOR = 0xff3b52;

/** What the loops have done in a run, shaped like a weapon's record so it shows in the damage table. */
export function loopRecord() {
  return { def: { id: 'loop', icon: '∞', name: 'Loops' }, level: 0, dealt: 0, kills: 0, passive: true };
}

/**
 * The thread out in game `g`, for the stage being played (a new stage starts with none):
 * `pts` its points, oldest first, each { x, y (the ground there), z, s (metres of thread paid out
 * by then), t (when) }; `cinches` the loops still pulling tight on screen; `held` while Drawstring
 * is reeling her in, when no more is paid out and none comes undone.
 */
export function threadOf(g) {
  if (!g.thread || g.thread.world !== g.world) g.thread = { world: g.world, pts: [], cinches: [], held: false, loops: 0 };
  return g.thread;
}

/** How long her thread is (m), and how much of it is out. */
export const threadMax = (g) => T.LENGTH * Math.sqrt(g.stats.size);
export function threadOut(g) {
  const { pts } = threadOf(g);
  return pts.length > 1 ? pts[pts.length - 1].s - pts[0].s : 0;
}

/** How much one loop does to each enemy in it when `n` are caught, before crits. */
export function loopDamage(g, n) {
  return g.stats.thread * (1 + g.level * T.LEVEL) * g.damageMul() * (1 + T.CROWD * clamp(n - 1, 0, T.CROWD_MAX));
}

const point = (g, s) => {
  const p = g.pc.pos;
  return { x: p.x, y: g.world.surfaceAt(p.x, p.z, p.y + 0.5), z: p.z, s, t: g.time };
};

/** Cut the thread: what is out is gone, and it starts again from her feet. */
export function cutThread(g) {
  threadOf(g).pts = [point(g, 0)];
}

/** The ground inside a loop (m²). */
export function areaOf(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j].x * poly[i].z - poly[i].x * poly[j].z;
  return Math.abs(a) / 2;
}

/** Is (x, z) inside the loop? */
export function inside(poly, x, z) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) odd = !odd;
  }
  return odd;
}

/** How far (x, z) is from the stretch of thread a-b. */
function offLine(x, z, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const k = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - a.x - dx * k, z - a.z - dz * k);
}

const side = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const crosses = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

/** The loop closed by the stretch from the last point to `to`, or null: the biggest one, if there are several. */
function loopAt(pts, to) {
  const last = pts[pts.length - 1];
  for (let i = 0; i < pts.length - 2; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (to.s - b.s < T.MIN_RUN) return null; // everything from here on is too fresh to be a loop
    if (!crosses(last, to, a, b) && offLine(to.x, to.z, a, b) > T.TOUCH) continue;
    const poly = pts.slice(i + 1);
    poly.push(to);
    if (areaOf(poly) >= T.MIN_AREA) return poly;
  }
  return null;
}

/**
 * Pull the loop `poly` tight: `mul` times the damage, and `pad` metres outside the line still count
 * as in it; `stat` is the record the damage goes down to. Returns how many enemies were caught.
 */
export function pullTight(g, poly, mul = 1, pad = T.PAD, stat = g.loopStat) {
  const th = threadOf(g);
  let cx = 0;
  let cz = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of poly) {
    cx += p.x / poly.length;
    cz += p.z / poly.length;
    lo = Math.min(lo, p.y);
    hi = Math.max(hi, p.y);
  }
  let r = 0;
  for (const p of poly) r = Math.max(r, Math.hypot(p.x - cx, p.z - cz));
  const caught = [];
  g.enemies.forRadius(cx, cz, r + pad, (e) => {
    if (e.y > hi + T.TALL || e.y + e.h < lo - T.TALL) return;
    let is = inside(poly, e.x, e.z);
    for (let i = 0, j = poly.length - 1; !is && i < poly.length; j = i++) is = offLine(e.x, e.z, poly[j], poly[i]) < pad + e.r;
    if (is) caught.push(e);
  });
  const dmg = loopDamage(g, caught.length) * mul;
  const bind = T.BIND * g.stats.duration;
  for (const e of caught) {
    const dx = cx - e.x;
    const dz = cz - e.z;
    const d = Math.hypot(dx, dz);
    if (!e.boss) {
      e.slowMul = e.slowT > 0 ? Math.min(e.slowMul, T.BIND_SLOW) : T.BIND_SLOW;
      e.slowT = Math.max(e.slowT, bind);
    }
    // a knock that carries it most of the way to the middle and no further, however hard she knocks
    const k = d > 0.3 ? 1 / d : 0;
    g.hitEnemy(e, dmg, stat, dx * k, dz * k, (Math.min(d * T.DRAG, T.DRAG_MAX) * MELEE.KNOCK_FADE) / Math.max(1, g.stats.knockback));
  }
  th.cinches.push({ poly, cx, cz, t: 0 });
  if (th.cinches.length > 6) th.cinches.shift();
  const n = caught.length;
  const y = g.world.surfaceAt(cx, cz, hi + 1);
  if (n) {
    th.loops++;
    g.pc.stamina = Math.min(g.pc.mods.staminaMax, g.pc.stamina + T.STAMINA);
    g.fx.burst(cx, y + 0.8, cz, THREAD_COLOR, 10 + Math.min(20, n), 5, 0.45, 5, 2, 0.24);
    g.fx.number(cx, y + 3, cz, `LOOP ×${n}`, 0, '#ff8a98');
    g.camShake(Math.min(0.35, 0.1 + n * 0.015));
    g.audio.play('swing', 0.7, 1.7);
    g.audio.play('slam', Math.min(0.7, 0.25 + n * 0.03), 1.5);
  } else g.audio.play('swing', 0.25, 1.7);
  return n;
}

/** A frame of the thread: pay it out, let the old end come undone, and close a loop. Returns how many a loop caught this frame. */
export function stepThread(g, dt) {
  if (!(g.stats.thread > 0)) return 0;
  const th = threadOf(g);
  for (let i = th.cinches.length - 1; i >= 0; i--) if ((th.cinches[i].t += dt) >= T.CINCH) th.cinches.splice(i, 1);
  if (g.downed) {
    th.pts.length = 0;
    return 0;
  }
  if (th.held) return 0;
  const { pts } = th;
  const old = g.time - T.LIFE * g.stats.duration;
  while (pts.length && pts[0].t < old) pts.shift();
  const last = pts[pts.length - 1];
  if (!last) {
    cutThread(g);
    return 0;
  }
  const p = g.pc.pos;
  const d = Math.hypot(p.x - last.x, p.z - last.z);
  if (d < T.STEP) return 0;
  if (d > T.SNAP) {
    // a teleport, not a stride: the thread is cut
    cutThread(g);
    return 0;
  }
  const to = point(g, last.s + d);
  const poly = loopAt(pts, to);
  if (poly) {
    const n = pullTight(g, poly);
    cutThread(g);
    return n;
  }
  pts.push(to);
  const max = threadMax(g);
  while (to.s - pts[0].s > max) pts.shift();
  return 0;
}

/** One straight stretch of thread from a to b, `th` thick, drawn over the middle `part` of its length (a stitch). */
export function strand(batch, ax, ay, az, bx, by, bz, th, color = THREAD_COLOR, part = 1) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-3) return;
  batch.add('thread', ax + dx / 2, ay + dy / 2, az + dz / 2, th, th, len * part, -Math.asin(clamp(dy / len, -1, 1)), Math.atan2(dx, dz), 0, color);
}

/** The thread on the ground, a row of stitches, and the loops pulling tight. `aim`: show the line Drawstring would reel her in along. */
export function drawThread(g, batch, aim = false) {
  const th = g.thread;
  if (!th || th.world !== g.world) return;
  const { pts } = th;
  const p = g.pc.pos;
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    // thin at the old end, where it is coming undone
    strand(batch, a.x, a.y + 0.09, a.z, b.x, b.y + 0.09, b.z, 0.05 + 0.06 * Math.min(1, i / 8), THREAD_COLOR, 0.68);
  }
  if (n) {
    // the last of it runs up off the ground to the spool on her back
    const l = pts[n - 1];
    strand(batch, l.x, l.y + 0.09, l.z, p.x, p.y + 0.9, p.z, 0.045);
  }
  if (n > 1 && aim) {
    const a = pts[0];
    batch.add('zring', a.x, a.y + 0.12, a.z, 0.7, 1, 0.7, 0, g.time * 2, 0, THREAD_COLOR);
    const d = Math.hypot(p.x - a.x, p.z - a.z);
    const m = Math.min(20, Math.floor(d / 1.6));
    for (let i = 1; i < m; i++) {
      const k = i / m;
      const x = a.x + (p.x - a.x) * k;
      const z = a.z + (p.z - a.z) * k;
      batch.add('thread', x, g.world.surfaceAt(x, z, Math.max(p.y, a.y) + 1) + 0.12, z, 0.06, 0.06, 0.25, 0, Math.atan2(p.x - a.x, p.z - a.z), 0, 0xffc8ce);
    }
  }
  for (const c of th.cinches) {
    // the loop shrinks to its middle, slowly and then all at once, lifting off the ground as it does
    const k = clamp(c.t / T.CINCH, 0, 1);
    const s = 1 - k * k;
    const up = 0.1 + Math.sin(k * Math.PI) * 0.9;
    const q = c.poly;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      strand(batch, c.cx + (q[j].x - c.cx) * s, q[j].y + up, c.cz + (q[j].z - c.cz) * s, c.cx + (q[i].x - c.cx) * s, q[i].y + up, c.cz + (q[i].z - c.cz) * s, 0.13);
    }
  }
}
