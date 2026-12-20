// Hush's dummy, Natter (data.js: the `puppet` stat is his share of her max HP; config.js: NATTER).
// He sits on her left arm until Dash throws him, for a bar of stamina as a dash would cost: where
// the camera looks, up or down with it, higher still from a jump, and with her own speed on top
// (running throws him further, backing off shorter). He sticks to the first wall he
// hits, or sits where he comes down. Dash again, free, puts her where he is, still going as she
// was with a little more (NATTER.BOOST) along the ground where the camera faces, and him back on
// her arm (playermodel.js: `swapped` makes a show of it). From a throw until she next stands on
// the ground she feels only NATTER.AIR_DRAG of the air's drag (player.js: `airDrag`). While he is out he heckles:
// everything within NATTER.HECKLE of him hunts him instead of her (enemies.js reads `g.decoy`)
// and hits him instead of her. When his health runs out he breaks, and he is back on her arm
// NATTER.BREAK seconds later; until then she has no dash. Punchline (abilities.js) and Wisecrack
// (weapons.js) ask where he is. Pure logic: the game calls shift(g) when Dash is pressed and
// stepNatter(g, dt) every frame.
//
// His state is `g.natter`: { state, x, y, z, vx, vy, vz, wall, hp, max, t, lost, talk, face }
//   state  'arm' on her arm, 'fly' thrown, 'set' sat down or stuck to a wall, 'broken' in pieces
//   x y z  his middle, while he is out; `wall` is { nx, nz, box }, the face he is stuck to, or null
//   t      seconds until he is mended, while broken; `lost` how long she has been out of range
//   talk   seconds his jaw still has to flap (a heckle, a yelp); `face` which way he faces (radians,
//          a turn of the model about y: 0 faces +z)

import { NATTER as N, MOVE, HURT } from './config.js';

const _hit = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, box: null };

/** Natter's state for the stage being played; a new stage puts him back on her arm, whole. */
export function natterOf(g) {
  let n = g.natter;
  if (!n) n = g.natter = { state: 'arm', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wall: null, hp: -1, max: 0, t: 0, lost: 0, talk: 0, face: 0, grace: 0, graceMin: 0, world: null };
  n.max = Math.max(1, g.stats.maxHp * (g.stats.puppet || 0));
  if (n.world !== g.world) {
    n.world = g.world;
    n.state = 'arm';
    n.wall = null;
    n.hp = n.max;
  }
  if (n.hp < 0) n.hp = n.max;
  return n;
}

/** Whether he is out heckling: thrown, or sat where he came down. */
export const isOut = (n) => !!n && (n.state === 'fly' || n.state === 'set');

/** Where everything near him hunts instead of the hero (enemies.js), or null when he is not out. */
export function decoyOf(g) {
  if (!(g.stats.puppet > 0)) return null;
  const n = natterOf(g);
  return isOut(n) ? n : null;
}

/** Dash was pressed: throw him, or swap to him. False (and the denied sound) when neither can happen. */
export function shift(g) {
  const n = natterOf(g);
  if (n.state === 'arm') return throwHim(g, n);
  if (n.state === 'broken') {
    g.pc.emit('denied');
    return false;
  }
  return swap(g, n);
}

/**
 * Throw him off her arm where the camera looks, whatever keys are held: the way it faces is his
 * way, and the way it tips up or down tips his arc with it (NATTER.LIFT, NATTER.STEEP). He leaves
 * with her own speed on top (NATTER.CARRY), so running throws him further and backing off shorter.
 */
function throwHim(g, n) {
  const pc = g.pc;
  if (pc.stamina < MOVE.DASH_COST) {
    pc.emit('denied');
    return false;
  }
  pc.stamina -= MOVE.DASH_COST;
  const dx = -Math.sin(g.cam.yaw);
  const dz = -Math.cos(g.cam.yaw);
  const up = Math.min(N.STEEP, (g.cam.pitch || 0) + N.LIFT);
  const along = N.SPEED * Math.cos(up);
  const p = pc.pos;
  n.x = p.x + dx * 0.4;
  n.y = p.y + 1.25;
  n.z = p.z + dz * 0.4;
  n.vx = dx * along + pc.vel.x * N.CARRY;
  n.vz = dz * along + pc.vel.z * N.CARRY;
  n.vy = N.SPEED * Math.sin(up) + (pc.onGround ? 0 : N.UP_AIR + Math.max(0, pc.vel.y) * 0.5);
  n.state = 'fly';
  n.wall = null;
  n.lost = 0;
  n.talk = 0.5;
  n.face = Math.atan2(n.vx, n.vz); // the way he flies, which her speed may bend off the camera's
  pc.airDrag = N.AIR_DRAG; // and the air holds her back less until she is next on the ground
  pc.emit('throw', { dx, dz });
  return true;
}

/**
 * Put her where he is, going as she was plus NATTER.BOOST along the ground where the camera faces,
 * and him back on her arm. On a wall, only the part of that boost along the wall counts, so it
 * never pushes her off the wall she arrives on (nor into it).
 */
function swap(g, n) {
  const pc = g.pc;
  const p = pc.pos;
  const dx = g.world.wrapDx(n.x - p.x);
  const dz = n.z - p.z;
  if (Math.hypot(dx, n.y - p.y, dz) > N.RANGE) {
    pc.emit('denied');
    return false;
  }
  const from = { x: p.x, y: p.y, z: p.z };
  if (n.wall) pc.swapTo(p.x + dx + n.wall.nx * N.WALL, n.y - MOVE.HEIGHT / 2, n.z + n.wall.nz * N.WALL, n.wall);
  else pc.swapTo(p.x + dx, n.y - N.SEAT, n.z);
  let bx = -Math.sin(g.cam.yaw);
  let bz = -Math.cos(g.cam.yaw);
  if (n.wall) {
    const out = bx * n.wall.nx + bz * n.wall.nz;
    bx -= n.wall.nx * out;
    bz -= n.wall.nz * out;
  }
  pc.vel.x += bx * N.BOOST;
  pc.vel.z += bz * N.BOOST;
  home(n);
  pc.emit('swap', from);
  return true;
}

/** Back on her arm. */
function home(n) {
  n.state = 'arm';
  n.wall = null;
  n.lost = 0;
  n.vx = n.vy = n.vz = 0;
}

/** Recall him to her arm from wherever he is (Punchline, or out of range too long). */
export function recall(g) {
  const n = natterOf(g);
  if (!isOut(n)) return false;
  g.fx.burst(n.x, n.y, n.z, 0xf4efe6, 10, 3, 0.35, -2, 1.5, 0.25);
  home(n);
  return true;
}

/** A frame of Natter: his flight, his mending, his heckling face, and his coming back when she is too far off. */
export function stepNatter(g, dt) {
  if (!(g.stats.puppet > 0)) return;
  const n = natterOf(g);
  n.talk = Math.max(0, n.talk - dt);
  n.grace -= dt;
  n.graceMin -= dt;
  if (n.state === 'arm') {
    n.hp = Math.min(n.max, n.hp + n.max * N.MEND * dt);
    return;
  }
  if (n.state === 'broken') {
    n.t -= dt;
    if (n.t <= 0) {
      n.state = 'arm';
      n.hp = n.max;
      g.audio.play('pad', 0.4, 1.4);
    }
    return;
  }
  const w = g.world;
  if (n.state === 'fly') {
    n.vy -= N.GRAVITY * dt;
    const sx = n.vx * dt;
    const sy = n.vy * dt;
    const sz = n.vz * dt;
    const len = Math.hypot(sx, sy, sz);
    if (len > 1e-6 && w.ray(n.x, n.y, n.z, sx / len, sy / len, sz / len, len + N.R, _hit)) {
      if (_hit.ny > 0.6) {
        // came down on it: he sits there
        n.x = _hit.x;
        n.y = _hit.y + N.SEAT;
        n.z = _hit.z;
        n.wall = null;
      } else {
        // a wall: he sticks to it, facing out
        const hl = Math.hypot(_hit.nx, _hit.nz) || 1;
        n.wall = { nx: _hit.nx / hl, nz: _hit.nz / hl, box: _hit.box };
        n.x = _hit.x + n.wall.nx * N.R;
        n.y = _hit.y;
        n.z = _hit.z + n.wall.nz * N.R;
        n.face = Math.atan2(n.wall.nx, n.wall.nz);
      }
      n.state = 'set';
      n.vx = n.vy = n.vz = 0;
      n.talk = 0.6;
      g.fx.dust(n.x, n.y - (n.wall ? 0 : N.SEAT), n.z, 5, 0.8, 0.6, 0.4, 0.4);
      g.audio.play('land', 0.35, 1.5);
    } else {
      n.x += sx;
      n.y += sy;
      n.z += sz;
      // never under the ground, whatever the ray missed
      const floor = w.heightAt(n.x, n.z) + N.SEAT;
      if (n.y < floor && n.vy < 0) {
        n.y = floor;
        n.state = 'set';
        n.vx = n.vy = n.vz = 0;
      }
    }
  }
  // sat out in the open he turns to face whatever is coming for him
  if (n.state === 'set' && !n.wall) {
    const e = g.enemies.nearest(n.x, n.z, N.HECKLE);
    if (e) {
      const want = Math.atan2(e.x - n.x, e.z - n.z);
      const d = Math.atan2(Math.sin(want - n.face), Math.cos(want - n.face));
      n.face += d * Math.min(1, dt * 8);
      if (Math.random() < dt * 1.5) n.talk = Math.max(n.talk, 0.45); // a heckle
    }
  }
  // left too far behind for too long, he hops back to her arm on his own
  const p = g.pc.pos;
  if (Math.hypot(w.wrapDx(n.x - p.x), n.y - p.y, n.z - p.z) > N.RANGE) {
    n.lost += dt;
    if (n.lost >= N.LOST) recall(g);
  } else n.lost = 0;
}

/**
 * Something hits him for `dmg` (a touch, a spit, a blast). A blow buys him the grace a blow buys
 * the hero (config.js: HURT), worn down the same way by a crowd. Breaks him when his health runs out.
 */
export function hurtNatter(g, dmg) {
  const n = natterOf(g);
  if (!isOut(n) || (g.cheats && g.cheats.god)) return false;
  if (n.grace > 0) {
    n.grace = Math.max(n.graceMin, n.grace - HURT.PILE_ON);
    return false;
  }
  n.grace = HURT.GRACE;
  n.graceMin = HURT.FLOOR;
  n.hp -= dmg;
  n.talk = Math.max(n.talk, 0.35);
  g.fx.number(n.x, n.y + 0.7, n.z, dmg, 0, '#ffb08a');
  if (n.hp <= 0) {
    n.hp = 0;
    n.state = 'broken';
    n.t = N.BREAK;
    n.wall = null;
    g.fx.burst(n.x, n.y, n.z, 0xd9a878, 18, 6, 0.6, 14, 3, 0.26);
    g.fx.number(n.x, n.y + 1, n.z, 'NATTER IS DOWN', 0, '#ffb08a');
    g.audio.play('hurt', 0.6, 1.6);
  } else g.audio.play('hit', 0.4, 1.4);
  return true;
}
