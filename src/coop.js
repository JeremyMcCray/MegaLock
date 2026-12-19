// Co-op: two players in the same stage, against one horde, on the link and lobby the 1v1 modes use.
//
// Nobody's game is in charge of everything. Each game runs the enemies that hunt its own hero, at
// full frame rate and with no delay, so what hits you is what you saw coming. Ten times a second
// it tells the other game where those enemies are, and the other game shows them and lets its
// weapons hit them; the damage is sent back. Three things have one owner, the host's game: the
// stage boss, which goes for each player in turn, the summoning of it and, on Halo World's rings,
// the raising of the boss shrine once either player has come all the way round.
//
// On a ring each game counts its own hero's laps in x (ring.js), so every x heard from the other
// game is moved by whole laps to the copy nearest this game's hero before it is used.
//
// What the two games say to each other, on top of versus.js's `st` (which here also carries `dn`,
// this player is down, and `rev`, how far along their revive is). `r` is the stage counter, so a
// word about the stage just left is not taken for the new one.
//
//   en    { r, n, e, s, b, d }  my enemies near you, new ones described, my boss, ids that died (enemies.js: snapshot)
//   hit   { r, h: [[id, damage, kx, kz, slow seconds, slow factor]] }  what my weapons did to yours
//   hz    { r, k, ... }         something of mine that can hurt you: an enemy shot, a blast circle, a shockwave, a bloat going off
//   gate  { r }                 the joiner asks the host to summon the boss
//   bd    { r }                 the host's boss is dead
//   lap   { r, dir }            a ring is circled: from the joiner, "I came all the way round, going dir";
//                               from the host, "the shrine has risen past the start line on that side"
//   go    { r, now }            I am at the portal to stage r; `now`: we both are, or time is up
//   up    {}                    you got me up
//   wipe  {}                    we are both down: the run is over
//   quit  {}                    I am going back to the lobby; the link stays up
//
// Pure logic: no page and no three.js here. The game's side of it is in main.js (search for
// `coop`), the mirrored enemies are in enemies.js, the lobby and the wire are versus.js and net.js.

import { COOP } from './config.js';
import { clamp } from './util.js';

const HIT_EVERY = 0.05; // seconds between reports of damage done to the partner's enemies
const DEAD_MAX = 600; // deaths remembered between two snapshots
const r2 = (v) => Math.round(v * 100) / 100;
const up2 = (v) => Math.ceil(v * 100) / 100;
const num = (v, lo, hi) => clamp(Number.isFinite(+v) ? +v : 0, lo, hi);

export class Coop {
  constructor(versus) {
    this.v = versus;
    this.g = versus.g;
    this.aim = { pos: null, vel: null };
    this.reset();
  }

  reset() {
    this.down = false; // this player is down, waiting for the partner
    this.revive = 0; // 0..1: how far along the partner is in getting this player up
    this.leaveT = -1; // seconds until both take the portal; below zero while nobody is at it
    this.inPortal = false;
    this.themPortal = false;
    this.hits = new Map(); // what this game's weapons did to the partner's enemies since the last report, by their id
    this.hitT = 0;
    this.dead = []; // this game's own enemies killed since the last snapshot
    this.downs = 0;
    this.revived = 0; // times this player got the partner up
  }

  send(msg) {
    msg.r = this.v.round;
    this.v.send(msg);
  }

  // ---------------------------------------------------------------- every frame of a stage

  update(dt) {
    const g = this.g;
    const v = this.v;
    this.hitT -= dt;
    if (this.hitT <= 0 && this.hits.size) {
      this.hitT = HIT_EVERY;
      this.flush();
    }
    if (this.down) {
      if (v.rival.down) {
        this.wipe(true);
        return;
      }
      // the downed player's game keeps the count: it knows best where its own hero lies
      const gh = v.ghost;
      const p = g.pc.pos;
      const near = gh.show && Math.hypot(gh.x - p.x, gh.z - p.z) < COOP.REVIVE_RADIUS && Math.abs(gh.y - p.y) < 4;
      const before = this.revive;
      this.revive = clamp(this.revive + (near ? dt / COOP.REVIVE_TIME : -dt / (COOP.REVIVE_TIME * 2)), 0, 1);
      if (this.revive >= 1) {
        v.send({ t: 'up' });
        this.getUp('Your partner got you up.');
      } else if ((before === 0) !== (this.revive === 0)) v.sendState(); // the partner's screen shows the count
    }
    if (this.leaveT >= 0) {
      this.leaveT -= dt;
      if (this.leaveT <= 0) {
        v.send({ t: 'go', r: v.round + 1, now: 1 });
        this.advance();
      }
    }
  }

  /** Sent with every position update: this game's enemies, as far as the partner can see them. */
  sendHorde() {
    const v = this.v;
    const r = v.rival;
    if (!r.seen) return;
    const s = this.g.enemies.snapshot(r.x, r.z);
    this.send({ t: 'en', n: s.n, e: s.e, s: s.s, b: s.b, d: this.dead });
    this.dead = [];
  }

  receive(m) {
    const g = this.g;
    const v = this.v;
    if (m.t === 'wipe') {
      if (v.running) this.wipe(false);
      return;
    }
    if (m.t === 'quit') {
      if (!v.running) return;
      v.phase = 'over'; // linked, with no run on: the partner is in the lobby
      v.ghost.show = false;
      const wasDown = this.down;
      this.down = false;
      g.coopSolo('Your partner went back to the lobby.', wasDown);
      v.changed();
      return;
    }
    if (v.phase !== 'play') return;
    if (m.t === 'go') {
      this.partnerAtPortal(m);
      return;
    }
    if (m.t === 'up') {
      this.revived++;
      g.ui.toast('Partner revived', '#c8ff3e');
      return;
    }
    if (m.r !== v.round) return; // about a stage this game has left
    switch (m.t) {
      case 'en':
        g.enemies.applySnapshot(m);
        break;
      case 'hit':
        for (const h of Array.isArray(m.h) ? m.h : []) {
          const e = Array.isArray(h) ? g.enemies.byId.get(h[0]) : null;
          if (!e || !e.alive || e.remote) continue;
          if (h.length > 4) {
            e.slowT = Math.max(e.slowT, num(h[4], 0, 10));
            e.slowMul = num(h[5], 0.05, 1);
          }
          g.partnerHit(e, num(h[1], 0, 1e9), num(h[2], -60, 60), num(h[3], -60, 60));
        }
        break;
      case 'hz':
        this.hazardHere(m);
        break;
      case 'gate': {
        const gate = g.objects.gate;
        if (v.host && gate && !gate.portal && !g.enemies.boss) g.summonBoss(gate);
        break;
      }
      case 'bd':
        if (!v.host) g.coopBossDead();
        break;
      case 'lap': {
        const dir = m.dir < 0 ? -1 : 1;
        const hr = g.haloRun;
        if (!hr) break;
        if (!v.host) g.raiseShrine(dir, !!hr.asked); // the host has raised it
        else if (!hr.done) {
          // the partner came round first: raise it here, where they say, and tell them it is up
          g.raiseShrine(dir, false);
          this.lapped(dir);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- Halo World

  /**
   * This hero came all the way round the ring, going `dir` (+1 or -1). From the host this says the
   * shrine is up; from the joiner it asks the host to raise it, so the two games never raise two.
   */
  lapped(dir) {
    this.send({ t: 'lap', dir });
  }

  // ---------------------------------------------------------------- hitting the partner's enemies

  /** A weapon of this game hurt one of the partner's enemies: tell its own game, in the next report. */
  hit(e, dmg, kx, kz) {
    let h = this.hits.get(e.rid);
    if (!h) this.hits.set(e.rid, (h = { d: 0, x: 0, z: 0, slow: 0, mul: 1 }));
    h.d += dmg;
    h.x += kx;
    h.z += kz;
  }

  /** And one was slowed here (Frost Nova, the grove). */
  slowed(e) {
    this.hit(e, 0, 0, 0);
    const h = this.hits.get(e.rid);
    h.slow = Math.max(h.slow, e.slowT);
    h.mul = e.slowMul;
  }

  flush() {
    const out = [];
    for (const [id, h] of this.hits) {
      // rounded up: the game that owns the enemy must never count less damage than was shown here
      const row = [id, up2(h.d)];
      if (h.x || h.z || h.slow > 0) row.push(r2(h.x), r2(h.z));
      if (h.slow > 0) row.push(r2(h.slow), r2(h.mul));
      out.push(row);
    }
    this.hits.clear();
    this.send({ t: 'hit', h: out });
  }

  /** One of this game's own enemies died: the partner's copy of it pays out too. */
  died(e) {
    if (this.dead.length < DEAD_MAX) this.dead.push(e.id);
  }

  // ---------------------------------------------------------------- things that hurt both players

  /**
   * Something this game's enemies made that can hurt whoever stands in the way. kind 'p': a shot,
   * 'z': a blast circle or shockwave, 'b': a bloat going off. Not sent when the partner is far off.
   */
  hazard(kind, o) {
    const v = this.v;
    const r = v.rival;
    if (v.phase !== 'play' || !r.seen) return;
    if (Math.hypot(o.x - r.x, o.z - r.z) > COOP.SEE + (o.maxR || 0)) return;
    const m = { t: 'hz', k: kind, x: r2(o.x), y: r2(o.y), z: r2(o.z), rad: r2(o.r), d: r2(o.damage) };
    if (kind === 'p') {
      m.vel = [r2(o.vx), r2(o.vy), r2(o.vz)];
      m.life = r2(o.life);
      m.sc = o.scale;
    } else if (kind === 'z') {
      m.ty = o.type;
      m.life = r2(o.life);
      if (o.type === 'shock') {
        m.sp = o.speed;
        m.max = o.maxR;
      }
    }
    this.send(m);
  }

  hazardHere(m) {
    const g = this.g;
    const w = g.world;
    // on a ring, the copy of the spot nearest this hero (a crater is never more than 400 m across)
    const x = w && w.ring ? w.near(num(m.x, -1e7, 1e7), g.pc.pos.x) : num(m.x, -400, 400);
    const y = num(m.y, -100, 400);
    const z = num(m.z, -400, 400);
    const rad = num(m.rad, 0.1, 60);
    const damage = num(m.d, 0, 1e6);
    const life = num(m.life, 0.05, 12);
    if (m.k === 'p') {
      const vel = Array.isArray(m.vel) ? m.vel : [];
      g.proj.spawn({ kind: 'orb', hostile: true, echo: true, x, y, z, vx: num(vel[0], -60, 60), vy: num(vel[1], -60, 60), vz: num(vel[2], -60, 60), r: rad, damage, life, scale: num(m.sc, 0.3, 4) || 1 });
    } else if (m.k === 'z') {
      if (m.ty === 'shock') g.zones.spawn({ type: 'shock', echo: true, x, y, z, r: rad, speed: num(m.sp, 1, 60), maxR: num(m.max, 1, 80), life, damage });
      else g.zones.spawn({ type: 'telegraph', echo: true, x, y, z, r: rad, life, damage });
    } else if (m.k === 'b') {
      const pl = g.pc.pos;
      g.fx.ring(x, y + 0.2, z, 0.5, rad, 0.35, 0xffb03a, 'zthick');
      g.fx.burst(x, y + 0.8, z, 0xffc04a, 24, 9, 0.5);
      g.audio.play('boom', 0.7);
      if (Math.hypot(pl.x - x, pl.z - z) < rad && Math.abs(pl.y - y) < rad) g.hurtPlayer(damage, null);
    }
  }

  // ---------------------------------------------------------------- the boss

  /** The gate was used. The host's game runs the boss, so the joiner asks for it. */
  askBoss() {
    this.send({ t: 'gate' });
  }

  /** The host's boss fell: the joiner's game pays out and opens its portal too. */
  bossDown() {
    if (this.v.host) this.send({ t: 'bd' });
  }

  /** Who the boss goes for: each player for two attacks at a time, and never one who is down. */
  target(e) {
    const v = this.v;
    const gh = v.ghost;
    let them = (Math.floor((e.atkIndex || 0) / 2) & 1) === 1;
    if (!gh.show || v.rival.down) them = false;
    else if (this.down) them = true;
    if (!them) return this.g.pc;
    this.aim.pos = gh;
    this.aim.vel = gh.vel;
    return this.aim;
  }

  // ---------------------------------------------------------------- down and up again

  /** This player's health ran out. With the partner standing it is a wait; with the partner down too it is the end. */
  goDown() {
    const g = this.g;
    const v = this.v;
    if (this.down || v.phase !== 'play') return;
    if (v.rival.down) {
      this.wipe(true);
      return;
    }
    this.down = true;
    this.revive = 0;
    this.downs++;
    g.hp = 0;
    v.sendState();
    g.ui.banner('YOU ARE DOWN', 'Your partner can get you up by standing next to you.', '#ff5a5a');
    g.audio.play('roar', 0.6, 0.7);
  }

  getUp(why) {
    const g = this.g;
    if (!this.down) return;
    this.down = false;
    this.revive = 0;
    g.hp = g.stats.maxHp * COOP.REVIVE_HP;
    g.invulnT = COOP.REVIVE_SAFE;
    g.hurtCd = 0;
    this.v.sendState();
    g.ui.banner('BACK UP', why, '#c8ff3e');
    g.audio.play('levelup', 0.8);
  }

  /** Both players are down. `tell`: this game found out first. */
  wipe(tell) {
    const v = this.v;
    if (v.phase === 'over' || v.phase === 'off') return;
    if (tell) v.send({ t: 'wipe' });
    v.phase = 'over';
    v.ghost.show = false;
    this.g.hp = 0;
    this.g.coopEnd();
  }

  // ---------------------------------------------------------------- the portal

  /** This player stepped into the portal. Both go together: when the other steps in too, or when the wait runs out. */
  portal() {
    const g = this.g;
    const v = this.v;
    if (v.phase !== 'play' || this.inPortal) return;
    this.inPortal = true;
    if (this.themPortal) {
      v.send({ t: 'go', r: v.round + 1, now: 1 });
      this.advance();
      return;
    }
    v.send({ t: 'go', r: v.round + 1 });
    if (this.leaveT < 0) this.leaveT = COOP.PORTAL_WAIT;
    g.ui.banner('WAITING AT THE PORTAL', `You both leave in ${COOP.PORTAL_WAIT} seconds, or as soon as your partner steps in.`, '#b97aff');
  }

  partnerAtPortal(m) {
    const v = this.v;
    if (m.r !== v.round + 1) return;
    this.themPortal = true;
    if (m.now || this.inPortal) {
      if (!m.now) v.send({ t: 'go', r: m.r, now: 1 });
      this.advance();
      return;
    }
    if (this.leaveT < 0) this.leaveT = COOP.PORTAL_WAIT;
    this.g.ui.banner('YOUR PARTNER IS AT THE PORTAL', `You both leave in ${COOP.PORTAL_WAIT} seconds. Step in to go now.`, '#b97aff');
  }

  /** On to the next stage, built from the match seed like the first. A downed player arrives standing. */
  advance() {
    const v = this.v;
    this.leaveT = -1;
    this.inPortal = this.themPortal = false;
    this.hits.clear();
    this.dead = [];
    v.round++;
    v.ghost.fresh = true;
    this.g.coopStage(v.round, v.world(v.round));
    this.getUp('A new stage.');
  }

  // ---------------------------------------------------------------- leaving

  /** Back to the lobby with the link kept. The partner's run goes on alone. */
  quit() {
    const v = this.v;
    if (!v.running) return;
    v.send({ t: 'quit' });
    v.phase = 'over';
    v.ghost.show = false;
    this.down = false;
  }

  // ---------------------------------------------------------------- for the screen

  /** The line under the co-op panel: what needs doing right now, or nothing. */
  note() {
    const r = this.v.rival;
    const pct = (f) => `${Math.round(f * 100)}%`;
    if (this.down) return this.revive > 0 ? `You are down. Your partner is getting you up: ${pct(this.revive)}` : 'You are down. Your partner has to stand next to you.';
    if (r.down) return r.rev > 0 ? `Getting your partner up: ${pct(r.rev)}` : 'Your partner is down. Stand next to them.';
    if (this.leaveT >= 0) return `Portal: leaving in ${Math.max(1, Math.ceil(this.leaveT))} s` + (this.inPortal ? '' : '. Step in to go now.');
    return '';
  }

  /** Extra rows for the end screen. */
  rows() {
    const r = this.v.rival;
    return [
      ["Partner's level", r.seen ? r.lv : '?'],
      ["Partner's kills", r.seen ? r.kills : '?'],
      ['Times down', this.downs],
      ['Revives given', this.revived],
    ];
  }
}
