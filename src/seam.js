// Seams: enemies sewn together by Needle & Thread (weapons.js). Whatever hurts one of them, from any
// weapon, hurts the rest for a share of it, until the thread wears out. An enemy is in one seam at a
// time, the newest. The game calls share() for every blow that lands on a sewn enemy
// (main.js: hitEnemy). A seam is { w (the weapon), part (the share passed on), until (g.time it
// wears out), list: [{ e, id }], snap (what the rest take when one of them dies, or 0) }.

/** Sew enemy `e` into `seam`, which then lasts until `until`. Enemy records are reused, so each is kept with its id. */
export function sew(seam, e, until) {
  e.seam = seam;
  e.seamId = e.id;
  seam.list.push({ e, id: e.id });
  seam.until = until;
}

/** Is entry `l` still alive and in the seam? */
export const sewn = (seam, l) => l.e.alive && l.e.id === l.id && l.e.seam === seam;

/**
 * Enemy `e` has just lost `dealt` health: pass a share of it along the seam. What is passed on
 * never crits, never steals life and is not passed on again.
 */
export function share(g, e, dealt) {
  const seam = e.seam;
  if (!seam || g.sharing || e.seamId !== e.id) return;
  if (g.time > seam.until) {
    e.seam = null;
    return;
  }
  const dmg = dealt * seam.part + (e.alive ? 0 : seam.snap);
  g.sharing = true;
  try {
    for (const l of seam.list) if (l.e !== e && sewn(seam, l)) g.hitEnemy(l.e, dmg, seam.w, 0, 0, 0, 0);
    if (!e.alive && seam.snap) g.fx.burst(e.x, e.y + e.h * 0.5, e.z, 0xff3b52, 8, 5, 0.35, 4, 1.5, 0.22);
  } finally {
    g.sharing = false;
  }
}
